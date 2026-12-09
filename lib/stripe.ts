import "server-only";
import Stripe from "stripe";
import {
  FOUNDING_COUPON,
  PLAN_INTERVAL_MONTHS,
  PRICE_LOOKUP_KEY,
  TRIAL_DAYS,
  addMonthsUTC,
  decodePhases,
  encodePhases,
  foundingPhases,
  foundingPreview,
  monthsBetween,
  phasesForCancel,
  phasesWithFreeMonths,
  type CurrentPhase,
  type FoundingPreview,
  type PhaseKind,
  type PhaseSpec,
  type Plan,
  type PlanPreview,
} from "@/lib/billing";

// The Stripe client. STRIPE_SECRET_KEY is server-only: this module imports
// "server-only", so a Client Component that reaches it fails the build.
// Created lazily, so a build without the key still compiles.

let client: Stripe | null = null;

export function stripe(): Stripe {
  if (client) return client;
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) {
    throw new Error("STRIPE_SECRET_KEY is not set");
  }
  client = new Stripe(key, { appInfo: { name: "Sorrel" } });
  return client;
}

export class BillingUnavailableError extends Error {}

/** The active price for a plan, by its lookup key (Payments.md section 2). */
export async function priceFor(plan: Plan): Promise<Stripe.Price> {
  const prices = await stripe().prices.list({
    lookup_keys: [PRICE_LOOKUP_KEY[plan]],
    active: true,
    limit: 1,
  });
  const price = prices.data[0];
  if (!price || price.unit_amount === null) {
    throw new BillingUnavailableError(`No active price with lookup key ${PRICE_LOOKUP_KEY[plan]}`);
  }
  return price;
}

/**
 * One free trial per person (ruling 8): any Stripe customer with this email
 * that ever had a subscription means no trial now -- with a trial or
 * without one, since choosing "Subscribe now" uses the trial up too
 * (section 12), so nobody can cancel and come back for one. A subscription
 * that never started (incomplete_expired: its first payment never went
 * through) doesn't count. Stripe customers are never deleted, so this holds
 * after an account is deleted, with Sorrel storing nothing.
 */
export async function trialEligible(email: string): Promise<boolean> {
  const safe = email.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const customers = await stripe().customers.search({ query: `email:'${safe}'`, limit: 20 });
  for (const customer of customers.data) {
    const subs = await stripe().subscriptions.list({ customer: customer.id, status: "all", limit: 100 });
    if (subs.data.some((s) => s.status !== "incomplete_expired")) return false;
  }
  return true;
}

/**
 * Stripe's own figure for a plan's first paid invoice, and when it is
 * charged. The amount is Stripe's preview of the subscription without a
 * trial -- the invoice the trial's end produces; the date is the trial's
 * end, which Stripe sets at TRIAL_DAYS days from checkout (ruling 5 allows
 * dates calculated from the preview).
 */
export async function previewPlan(
  plan: Plan,
  opts: { customerId: string | null; trial: boolean; now?: number },
): Promise<PlanPreview> {
  const price = await priceFor(plan);
  const invoice = await stripe().invoices.createPreview({
    ...(opts.customerId ? { customer: opts.customerId } : { customer_details: {} }),
    subscription_details: { items: [{ price: price.id, quantity: 1 }] },
  });
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  const trialDays = opts.trial ? TRIAL_DAYS : 0;
  return {
    plan,
    amountCents: invoice.amount_due,
    firstChargeAt: now + trialDays * 86_400,
    trialDays,
  };
}

/**
 * The Stripe subscription's current period end. Since API version
 * 2025-03-31 it lives on each item, not the subscription: the earliest.
 */
export function periodEnd(sub: Stripe.Subscription): number | null {
  const ends = sub.items.data.map((i) => i.current_period_end).filter((n): n is number => typeof n === "number");
  return ends.length ? Math.min(...ends) : null;
}

export function planOf(sub: Stripe.Subscription): Plan {
  const interval = sub.items.data[0]?.price?.recurring?.interval;
  return interval === "year" ? "annual" : "monthly";
}

export function amountCentsOf(sub: Stripe.Subscription): number {
  return sub.items.data.reduce((sum, i) => sum + (i.price?.unit_amount ?? 0) * (i.quantity ?? 1), 0);
}

export function idOf(ref: string | { id: string } | null | undefined): string | null {
  if (!ref) return null;
  return typeof ref === "string" ? ref : ref.id;
}

// --- The Founding 50 (Payments.md section 3; Build B) -----------------------

/**
 * Stripe's figure for one founding_half payment on a plan: a preview of the
 * plan's invoice with the coupon. Never computed by hand (section 4).
 */
export async function previewDiscountedCents(plan: Plan, customerId: string | null = null): Promise<number> {
  const price = await priceFor(plan);
  const invoice = await stripe().invoices.createPreview({
    ...(customerId ? { customer: customerId } : { customer_details: {} }),
    subscription_details: { items: [{ price: price.id, quantity: 1 }] },
    discounts: [{ coupon: FOUNDING_COUPON }],
  });
  return invoice.amount_due;
}

/** The enrollment screen's founding figures for one plan, from Stripe's two amounts. */
export async function previewFounding(plan: Plan, customerId: string | null, now?: number): Promise<FoundingPreview> {
  const [price, discounted] = await Promise.all([priceFor(plan), previewDiscountedCents(plan, customerId)]);
  return foundingPreview(plan, discounted, price.unit_amount!, now ?? Math.floor(Date.now() / 1000));
}

/** Metadata every founding phase carries, so the subscription carries it too. */
function phaseMetadata(spec: PhaseSpec, userid: string, extra: Record<string, string> = {}): Record<string, string> {
  return { userid, sorrel_phase: spec.kind, ...extra };
}

function phaseParams(
  spec: PhaseSpec,
  priceId: string,
  userid: string,
  extra: Record<string, string> = {},
): Stripe.SubscriptionScheduleUpdateParams.Phase {
  return {
    items: [{ price: priceId, quantity: 1 }],
    duration: { interval: "month", interval_count: spec.months },
    ...(spec.trial ? { trial: true } : {}),
    ...(spec.discounted ? { discounts: [{ coupon: FOUNDING_COUPON }] } : {}),
    metadata: phaseMetadata(spec, userid, extra),
  };
}

/**
 * The 3-phase founding schedule (section 3.1, ruling 4): created on the
 * server, after the webhook has checked the offer again, on the card the
 * setup-mode Checkout collected. Idempotent per Checkout Session: a retried
 * event gets the same schedule back.
 */
export async function createFoundingSchedule(input: {
  customerId: string;
  plan: Plan;
  userid: string;
  sessionId: string;
}): Promise<Stripe.SubscriptionSchedule> {
  const price = await priceFor(input.plan);
  return stripe().subscriptionSchedules.create(
    {
      customer: input.customerId,
      start_date: "now",
      end_behavior: "release",
      phases: foundingPhases(input.plan).map(
        (spec) => phaseParams(spec, price.id, input.userid) as Stripe.SubscriptionScheduleCreateParams.Phase,
      ),
      metadata: { userid: input.userid, sorrel_session: input.sessionId, sorrel_plan: input.plan },
    },
    { idempotencyKey: `sorrel-founding-${input.sessionId}` },
  );
}

/** The founding schedule a setup-mode Checkout Session produced, if it exists yet. */
export async function foundingScheduleFor(customerId: string, sessionId: string): Promise<Stripe.SubscriptionSchedule | null> {
  const list = await stripe().subscriptionSchedules.list({ customer: customerId, limit: 20 });
  return list.data.find((s) => s.metadata?.sorrel_session === sessionId) ?? null;
}

function phaseKind(phase: Stripe.SubscriptionSchedule.Phase): PhaseKind {
  const k = phase.metadata?.sorrel_phase;
  if (k === "free" || k === "founding" || k === "regular" || k === "reward") return k;
  if (phase.trial_end) return "reward";
  return phase.discounts?.length ? "founding" : "regular";
}

function specOf(phase: Stripe.SubscriptionSchedule.Phase): PhaseSpec {
  const months = monthsBetween(phase.start_date, phase.end_date);
  if (months === null || months < 1) {
    throw new Error(`schedule phase ${phase.start_date}-${phase.end_date} isn't a whole number of months`);
  }
  return {
    kind: phaseKind(phase),
    months,
    trial: Boolean(phase.trial_end),
    discounted: (phase.discounts?.length ?? 0) > 0,
  };
}

function priceOf(phase: Stripe.SubscriptionSchedule.Phase): string {
  const p = phase.items[0]?.price;
  if (!p) throw new Error("schedule phase has no price");
  return typeof p === "string" ? p : p.id;
}

/**
 * Where the current period ends: the trial's end while trialing (a free
 * phase), else the period's end. Free months are added from here.
 */
export function periodBase(sub: Stripe.Subscription): number {
  const base = sub.status === "trialing" && sub.trial_end ? sub.trial_end : periodEnd(sub);
  if (!base) throw new Error(`subscription ${sub.id} has no current period end`);
  return base;
}

/** The phase in effect at `at`, and its index. */
function phaseAt(schedule: Stripe.SubscriptionSchedule, at: number): number {
  return schedule.phases.findIndex((p) => p.start_date <= at + 60 && at + 60 < p.end_date);
}

/** The schedule's current phase, as Sorrel reads it. */
function currentPhase(schedule: Stripe.SubscriptionSchedule): { index: number; phase: Stripe.SubscriptionSchedule.Phase; spec: CurrentPhase } {
  const start = schedule.current_phase?.start_date;
  const index = schedule.phases.findIndex((p) => p.start_date === start);
  if (index < 0) throw new Error(`schedule ${schedule.id} has no current phase`);
  const phase = schedule.phases[index];
  return { index, phase, spec: { ...specOf(phase), start: phase.start_date, end: phase.end_date } };
}

/** The current phase, ended at `end`, as an update keeps it. */
function keepCurrent(phase: Stripe.SubscriptionSchedule.Phase, end: number): Stripe.SubscriptionScheduleUpdateParams.Phase {
  return {
    items: phase.items.map((i) => ({ price: typeof i.price === "string" ? i.price : i.price.id, quantity: i.quantity ?? 1 })),
    start_date: phase.start_date,
    end_date: end,
    ...(phase.trial_end ? { trial_end: Math.min(phase.trial_end, end) } : {}),
    ...(phase.discounts?.length
      ? { discounts: phase.discounts.map((d) => ({ coupon: typeof d.coupon === "string" ? d.coupon : d.coupon!.id })) }
      : {}),
    metadata: phase.metadata ?? {},
  };
}

export class NoLiveSubscriptionError extends Error {}

/**
 * Referral months (section 3.2): `months` free from the end of the current
 * period. The next payment moves `months` later; nothing is charged,
 * credited or prorated, and no founding payment is used up.
 *
 * - On a founding schedule: a free phase is inserted where the current
 *   period ends, and the rest follows unchanged (proved on a test clock
 *   2026-12-07: 5 x $3.49, 2 free months, the 6th $3.49, then $6.99).
 * - On a plain subscription: trial_end moves to the period's end plus the
 *   months, proration none -- portal-safe, so a portal cancel and undo
 *   keeps them (ruled 2026-12-07).
 *
 * Recorded on the Stripe object itself (the phase's metadata, or the
 * subscription's) in the same call, so a retry that finds it already there
 * changes nothing: the months are added once. Returns the next payment,
 * as Stripe set it.
 */
export async function applyFreeMonths(subscriptionId: string, months: number, rewardId: number): Promise<number> {
  const marker = `sorrel_reward_${rewardId}`;
  const sub = await stripe().subscriptions.retrieve(subscriptionId);
  if (!["trialing", "active", "past_due"].includes(sub.status)) {
    throw new NoLiveSubscriptionError(`subscription ${subscriptionId} is ${sub.status}`);
  }
  const userid = sub.metadata?.userid ?? "";

  const scheduleId = idOf(sub.schedule);
  if (scheduleId) {
    const schedule = await stripe().subscriptionSchedules.retrieve(scheduleId);
    const done = schedule.phases.find((p) => p.metadata?.sorrel_reward === String(rewardId));
    if (done) return done.end_date;
    const base = periodBase(sub);
    const { index, phase, spec } = currentPhase(schedule);
    const later = schedule.phases.slice(index + 1).map(specOf);
    const plan = phasesWithFreeMonths(spec, later, base, months);
    const price = priceOf(phase);
    const updated = await stripe().subscriptionSchedules.update(schedule.id, {
      proration_behavior: "none",
      phases: [
        keepCurrent(phase, plan.currentEnd),
        ...plan.after.map((p) =>
          phaseParams(p, price, userid, p.kind === "reward" ? { sorrel_reward: String(rewardId) } : {}),
        ),
      ],
    });
    // Stripe's own date for the end of the free months: the next payment.
    const reward = updated.phases.find((p) => p.metadata?.sorrel_reward === String(rewardId));
    if (!reward) throw new Error(`schedule ${schedule.id} lost reward ${rewardId}`);
    return reward.end_date;
  }

  if (sub.metadata?.[marker]) {
    return sub.trial_end ?? periodBase(sub);
  }
  const updated = await stripe().subscriptions.update(subscriptionId, {
    trial_end: addMonthsUTC(periodBase(sub), months),
    proration_behavior: "none",
    metadata: { [marker]: String(months) },
  });
  if (!updated.trial_end) throw new Error(`subscription ${subscriptionId} has no trial end after the reward`);
  return updated.trial_end;
}

/**
 * Sorrel's own cancel for a founding schedule (ruled 2026-12-07): the
 * portal's cancel releases the schedule, and its undo then charges $6.99,
 * losing the founding payments. Here the schedule ends with the current
 * period (end_behavior cancel), and what was still to come is kept in its
 * metadata so an undo restores it exactly. Returns when access ends.
 */
export async function cancelFoundingSchedule(sub: Stripe.Subscription): Promise<number> {
  const scheduleId = idOf(sub.schedule);
  if (!scheduleId) throw new Error("not a founding schedule");
  const schedule = await stripe().subscriptionSchedules.retrieve(scheduleId);
  if (schedule.end_behavior === "cancel") return schedule.phases[schedule.phases.length - 1].end_date;
  const base = periodBase(sub);
  const { index, phase, spec } = currentPhase(schedule);
  const later = schedule.phases.slice(index + 1).map(specOf);
  const plan = phasesForCancel(spec, later, base);
  await stripe().subscriptionSchedules.update(schedule.id, {
    end_behavior: "cancel",
    proration_behavior: "none",
    phases: [keepCurrent(phase, plan.currentEnd)],
    metadata: {
      sorrel_pending_phases: encodePhases(plan.pending),
      sorrel_pending_price: priceOf(phase),
    },
  });
  await nudge(sub.id);
  return plan.currentEnd;
}

/** Undo: the phases that were still to come, back exactly as they were. */
export async function undoFoundingCancel(sub: Stripe.Subscription): Promise<void> {
  const scheduleId = idOf(sub.schedule);
  if (!scheduleId) throw new Error("not a founding schedule");
  const schedule = await stripe().subscriptionSchedules.retrieve(scheduleId);
  if (schedule.end_behavior !== "cancel") return;
  const pending = decodePhases(schedule.metadata?.sorrel_pending_phases);
  const price = schedule.metadata?.sorrel_pending_price;
  if (pending === null || !price) throw new Error(`schedule ${schedule.id} has no phases to restore`);
  const { phase } = currentPhase(schedule);
  const userid = sub.metadata?.userid ?? "";
  await stripe().subscriptionSchedules.update(schedule.id, {
    end_behavior: "release",
    proration_behavior: "none",
    phases: [keepCurrent(phase, phase.end_date), ...pending.map((p) => phaseParams(p, price, userid))],
    metadata: { sorrel_pending_phases: "", sorrel_pending_price: "" },
  });
  await nudge(sub.id);
}

/**
 * A schedule change doesn't touch the subscription, so Stripe sends no
 * customer.subscription.updated. A metadata stamp does, and the webhook
 * then syncs the subscription with its schedule (Payments.md step 16 uses
 * the same way to fire a fresh event).
 */
async function nudge(subscriptionId: string): Promise<void> {
  await stripe().subscriptions.update(subscriptionId, {
    metadata: { sorrel_synced_at: String(Math.floor(Date.now() / 1000)) },
  });
}

/** What Sorrel stores beside the subscription (billing_subscription_details). */
export type SubscriptionDetails = {
  scheduleId: string | null;
  /** When access ends if the schedule is set to cancel (Sorrel's own cancel). */
  scheduleCancelAt: number | null;
  nextPaymentAt: number | null;
  nextPaymentCents: number | null;
  discountEndsAt: number | null;
  discountLastAt: number | null;
};

/**
 * The next charge past any free months, Stripe's figure for it, and a
 * founding schedule's discount dates. Reads the schedule; previews the
 * discounted amount only when the next payment is a founding one.
 */
export async function subscriptionDetails(
  sub: Stripe.Subscription,
  schedule?: Stripe.SubscriptionSchedule | null,
): Promise<SubscriptionDetails> {
  const scheduleId = idOf(sub.schedule);
  const sched =
    schedule !== undefined ? schedule : scheduleId ? await stripe().subscriptionSchedules.retrieve(scheduleId) : null;
  const plan = planOf(sub);
  let when: number | null = sub.status === "trialing" && sub.trial_end ? sub.trial_end : periodEnd(sub);
  let discounted = false;
  let scheduleCancelAt: number | null = null;
  let discountEndsAt: number | null = null;
  let discountLastAt: number | null = null;

  if (sched && sched.status !== "released" && sched.status !== "canceled" && sched.status !== "completed") {
    if (sched.end_behavior === "cancel" && sched.phases.length) {
      scheduleCancelAt = sched.phases[sched.phases.length - 1].end_date;
    }
    if (when !== null) {
      let i = phaseAt(sched, when);
      // Past every free phase: the first one that charges.
      while (i >= 0 && i < sched.phases.length && sched.phases[i].trial_end) {
        when = sched.phases[i].end_date;
        i += 1;
      }
      if (i < 0 || i >= sched.phases.length) {
        // Past the schedule's last phase: Sorrel's cancel ends the
        // subscription there (nothing more is charged); a release carries
        // on at the regular price. Seen on a test clock 2026-12-07: a
        // cancelled schedule otherwise showed "$6.99 on" its end date.
        if (sched.end_behavior === "cancel") when = null;
      } else {
        discounted = (sched.phases[i].discounts?.length ?? 0) > 0;
      }
    }
    const lastDiscounted = [...sched.phases].reverse().find((p) => (p.discounts?.length ?? 0) > 0);
    // While it's set to end, no regular price follows the discount.
    if (lastDiscounted && sched.end_behavior !== "cancel") {
      discountEndsAt = lastDiscounted.end_date;
      const months = monthsBetween(lastDiscounted.start_date, lastDiscounted.end_date) ?? PLAN_INTERVAL_MONTHS[plan];
      discountLastAt = addMonthsUTC(lastDiscounted.start_date, Math.max(months - PLAN_INTERVAL_MONTHS[plan], 0));
    }
  }

  const nextPaymentCents =
    when === null ? null : discounted ? await previewDiscountedCents(plan, idOf(sub.customer)) : amountCentsOf(sub);
  return {
    scheduleId: sched && sched.status !== "released" ? sched.id : null,
    scheduleCancelAt,
    nextPaymentAt: when,
    nextPaymentCents,
    discountEndsAt,
    discountLastAt,
  };
}

/**
 * The portal for a founding member whose schedule is still running: cards
 * and invoices only. Its cancel would release the schedule (see
 * cancelFoundingSchedule), so cancelling is Sorrel's own button. Found by
 * its metadata, made once per Stripe mode from the default configuration's
 * business profile.
 */
let foundingPortal: string | null = null;

export async function foundingPortalConfiguration(): Promise<string> {
  if (foundingPortal) return foundingPortal;
  const list = await stripe().billingPortal.configurations.list({ active: true, limit: 100 });
  const found = list.data.find((c) => c.metadata?.sorrel === "founding-no-cancel");
  if (found) {
    foundingPortal = found.id;
    return found.id;
  }
  const base = list.data.find((c) => c.is_default);
  const created = await stripe().billingPortal.configurations.create({
    name: "Sorrel: Founding 50 (cancel in Sorrel)",
    business_profile: {
      privacy_policy_url: base?.business_profile.privacy_policy_url ?? undefined,
      terms_of_service_url: base?.business_profile.terms_of_service_url ?? undefined,
    },
    features: {
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: { enabled: false },
      subscription_update: { enabled: false },
      subscription_pause: { enabled: false },
    },
    metadata: { sorrel: "founding-no-cancel" },
  });
  foundingPortal = created.id;
  return created.id;
}
