// Billing, Build A (docs/Payments.md sections 4-8; the Phase 1 rulings in
// section 11 override them). Pure: no Stripe, no database. What the proxy
// does with an access state, what each screen says, and the consent
// wording. THE access rule itself is SQL -- billing_access_state()
// (migration 85) -- and is never restated here: the app reads its answer
// through billing_status().

/** billing_access_state()'s answers (migration 85). */
export type BillingState = "beta" | "subscribed" | "launch_window" | "ended" | "needs_plan" | "none";

export type Plan = "monthly" | "annual";

export const PLANS: readonly Plan[] = ["monthly", "annual"];

/** The Stripe price lookup keys (Payments.md section 2, step 7). */
export const PRICE_LOOKUP_KEY: Record<Plan, string> = {
  monthly: "sorrel_monthly",
  annual: "sorrel_annual",
};

/**
 * Regular users' free trial (decision 1, 2026-12-02; 31 days, was 14, from
 * 2026-12-08). Long enough that Sorrel's own first-payment reminder, 14
 * days before, applies to it as well as Stripe's 7-day one: the daily job
 * sends it for any free period over 15 days (billing_daily_run(),
 * migration 90; lib/billing.test.ts checks the two agree).
 */
export const TRIAL_DAYS = 31;

/**
 * Days of full access every existing account gets from live_at (section 1).
 * The SAME number as billing_launch_window_days() in migration 85;
 * lib/billing.test.ts reads it from there.
 */
export const LAUNCH_WINDOW_DAYS = 30;

/** billing_status()'s row (migration 85), as the app uses it. */
export type BillingStatus = {
  state: BillingState;
  liveAt: string | null;
  windowEndsAt: string | null;
  plan: Plan | null;
  status: string | null;
  /** Dollars, as a decimal string from numeric(12,2) -- display only. */
  amount: string | null;
  trialEnd: string | null;
  currentPeriodEnd: string | null;
  cancelScheduled: boolean;
  cancelAt: string | null;
  paymentFailed: boolean;
  /** The unpaid invoice's amount due, dollars as a decimal string (migration 89). */
  missedPaymentAmount: string | null;
  /** When the unpaid invoice was raised: the payment that was missed. */
  missedPaymentDue: string | null;
  stripeSubscriptionId: string | null;
  stripeCustomerId: string | null;
  endedAt: string | null;
  deletionOn: string | null;
  // --- Build B (migration 90) ---
  /** billing_founding_offer(): THE founding-offer rule's answer. */
  foundingOffer: FoundingOffer;
  /** When the claim window closes (live_at + 30 days); null before launch. */
  foundingOfferEndsAt: string | null;
  /** The subscription is the user's founding one. */
  founding: boolean;
  /** Its founding schedule is still attached: cancel and undo are Sorrel's own. */
  foundingScheduled: boolean;
  forfeitedAt: string | null;
  /** Founding-price payments in all (6 monthly, 1 annual) and still to make. */
  discountPaymentsTotal: number | null;
  discountPaymentsRemaining: number | null;
  /** When the first regular-price payment is due. */
  discountEndsAt: string | null;
  discountLastPaymentAt: string | null;
  /** The next charge past any free months, and Stripe's figure for it. */
  nextPaymentAt: string | null;
  nextPaymentAmount: string | null;
  referralMonthsEarned: number;
  referralMonthsPending: number;
};

/** billing_founding_offer()'s answers (migration 90). */
export type FoundingOffer =
  | "eligible"
  | "not_live"
  | "not_member"
  | "claimed"
  | "window_closed"
  | "subscribed";

export function hasAccess(state: BillingState): boolean {
  return state === "beta" || state === "subscribed" || state === "launch_window";
}

/** Billing is live on this project: live_at is set and has passed. */
export function billingLive(status: Pick<BillingStatus, "state">): boolean {
  return status.state !== "beta";
}

/** A subscription that is still running (it can be cancelled, it can charge). */
export function isLiveSubscription(status: string | null): boolean {
  return (
    status === "trialing" ||
    status === "active" ||
    status === "past_due" ||
    status === "unpaid" ||
    status === "incomplete" ||
    status === "paused"
  );
}

// --- The proxy --------------------------------------------------------------

export const ENDED_PATH = "/billing/ended";
export const ENROLL_PATH = "/billing/enroll";
export const WELCOME_PATH = "/billing/welcome";
/** "Download my data": the export stays reachable whatever the state. */
export const EXPORT_PATH = "/settings/export/all";

/**
 * The paths an account without access can still reach: the ended page
 * (resubscribe, export, delete -- its delete and sign-out actions post to
 * it), choosing a plan and its "You're all set" page, and the full export.
 * Everything else under the app is refused.
 */
export function reachableWithoutAccess(pathname: string): boolean {
  return (
    pathname === ENDED_PATH ||
    pathname === ENROLL_PATH ||
    pathname === WELCOME_PATH ||
    pathname === EXPORT_PATH
  );
}

/**
 * Where the proxy sends a signed-in request, or null to let it through.
 * - Ended: everything but the reachable paths goes to the ended page.
 * - Needs a plan (new since launch, never subscribed): to choose one.
 * - With access: the ended page has nothing to say, so the dashboard.
 *   Enroll and welcome stay open (enroll refuses a second subscription).
 */
export function billingRedirect(state: BillingState, pathname: string): string | null {
  if (state === "ended") {
    return reachableWithoutAccess(pathname) ? null : ENDED_PATH;
  }
  if (state === "needs_plan") {
    if (reachableWithoutAccess(pathname) && pathname !== ENDED_PATH) return null;
    return ENROLL_PATH;
  }
  if (hasAccess(state) && pathname === ENDED_PATH) {
    return "/dashboard";
  }
  return null;
}

// --- Money and dates ---------------------------------------------------------

/**
 * Stripe's integer cents as a numeric(12,2) dollars string, exactly --
 * no float on the way ("699" -> "6.99").
 */
export function centsToDollarsString(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents < 0) {
    throw new RangeError(`centsToDollarsString: not a whole, non-negative number of cents: ${cents}`);
  }
  const whole = Math.floor(cents / 100);
  const rest = cents % 100;
  return `${whole}.${String(rest).padStart(2, "0")}`;
}

/** "$6.99" from cents, for display. */
export function formatCents(cents: number): string {
  const s = centsToDollarsString(cents);
  const [whole, frac] = s.split(".");
  return `$${Number(whole).toLocaleString("en-US")}.${frac}`;
}

/** "$6.99" from a numeric(12,2) dollars string, for display. */
export function formatDollarsString(amount: string): string {
  const [whole, frac = "00"] = amount.split(".");
  return `$${Number(whole).toLocaleString("en-US")}.${frac.padEnd(2, "0").slice(0, 2)}`;
}

function zoneOrUtc(timeZone: string | null): string {
  if (!timeZone) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return timeZone;
  } catch {
    return "UTC";
  }
}

/** "March 5, 2027": an instant as a calendar day in the user's zone. */
export function formatInstantDate(instant: string | number | Date, timeZone: string | null): string {
  const d = instant instanceof Date ? instant : new Date(typeof instant === "number" ? instant * 1000 : instant);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: zoneOrUtc(timeZone),
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(d);
}

/** "March 5, 2027" for a bare calendar date "2027-03-05" (no zone involved). */
export function formatCalendarDate(dateISO: string): string {
  const [y, m, day] = dateISO.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", day: "numeric", year: "numeric" }).format(
    new Date(Date.UTC(y, m - 1, day)),
  );
}

export function perPeriod(plan: Plan): string {
  return plan === "annual" ? "year" : "month";
}

// --- The enrollment screen (section 4) ---------------------------------------

/** What /billing/enroll shows for one plan, from Stripe's preview. */
export type PlanPreview = {
  plan: Plan;
  /** Cents per period, from Stripe's preview of the first paid invoice. */
  amountCents: number;
  /** Unix seconds: when the first charge happens (the trial's end, or now). */
  firstChargeAt: number;
  trialDays: number;
};

/**
 * The consent wording's version. Bump it whenever consentWording() changes:
 * billing_consents records the version beside the words.
 */
export const CONSENT_WORDING_VERSION = "2026-12-05.1";

/** The consent sentence beside the unticked checkbox, exactly as shown and recorded. */
export function consentWording(preview: PlanPreview, timeZone: string | null): string {
  const amount = formatCents(preview.amountCents);
  const when = formatInstantDate(preview.firstChargeAt, timeZone);
  if (preview.trialDays > 0) {
    return `I agree that Sorrel will charge my card ${amount} on ${when} and then ${amount} / ${perPeriod(preview.plan)} until I cancel. I've read the Terms of Service.`;
  }
  return `I agree that Sorrel will charge my card ${amount} today and then ${amount} / ${perPeriod(preview.plan)} until I cancel. I've read the Terms of Service.`;
}

/** The "What you'll pay" lines (section 4, regular variant). */
export function payLines(preview: PlanPreview, timeZone: string | null): string[] {
  const amount = formatCents(preview.amountCents);
  const when = formatInstantDate(preview.firstChargeAt, timeZone);
  const per = perPeriod(preview.plan);
  if (preview.trialDays > 0) {
    return [`Today: $0`, `${preview.trialDays} free days, until ${when}`, `Then ${amount} / ${per}`];
  }
  return [`Today: ${amount}`, `Then ${amount} / ${per}`];
}

/** The line under the figures (section 4). */
export function cancelLine(preview: PlanPreview, timeZone: string | null): string {
  if (preview.trialDays > 0) {
    const when = formatInstantDate(preview.firstChargeAt, timeZone);
    return `We'll email you before your first payment. Cancel any time before ${when} in Settings → Billing and you won't be charged.`;
  }
  return "Cancel any time in Settings → Billing. You keep full access until the end of what you've paid for.";
}

// --- Trial or pay now (section 12) ------------------------------------------

/** How a regular user starts: the TRIAL_DAYS free trial, or paying today. */
export type Start = "trial" | "now";

export const STARTS: readonly Start[] = ["trial", "now"];

/** A `start` from a link, a cookie or a form: "trial" or "now", else null. */
export function parseStart(value: unknown): Start | null {
  return value === "trial" || value === "now" ? value : null;
}

/**
 * Which option the screen selects: the one a link asked for, else the
 * trial (selected by default). Someone who has had a trial -- or who
 * subscribed straight away before -- can only start now.
 */
export function chooseStart(asked: Start | null, trialAvailable: boolean): Start {
  if (!trialAvailable) return "now";
  return asked ?? "trial";
}

/** The line shown instead of the choice when the trial has been used. */
export const TRIAL_USED_LINE = "You've already had a free trial, so your subscription starts today.";

/**
 * A plan's preview for one start, from its no-trial preview (Stripe's
 * figure, charged now). The trial moves the first charge TRIAL_DAYS days
 * on, exactly as previewPlan() does.
 */
export function withStart(preview: PlanPreview, start: Start): PlanPreview {
  if (preview.trialDays !== 0) {
    throw new Error("withStart: expects the no-trial preview");
  }
  if (start === "now") return preview;
  return { ...preview, firstChargeAt: preview.firstChargeAt + TRIAL_DAYS * 86_400, trialDays: TRIAL_DAYS };
}

/**
 * The trial part of Checkout's subscription_data for the preview the person
 * agreed to: nothing for "Subscribe now". Whole days, counted by Stripe from
 * when the subscription is created. An exact trial_end computed at preview
 * time leaves a few seconds under the full days by the time Checkout
 * renders, and Stripe then shows a day fewer than the screen did (seen
 * 2026-12-05, "13 days free" beside "14 free days"). This way the first
 * charge is never earlier than the day the screen named -- at most a day
 * later, if Checkout is finished after midnight.
 */
export function checkoutTrial(preview: PlanPreview): {
  trial_period_days?: number;
  trial_settings?: { end_behavior: { missing_payment_method: "cancel" } };
} {
  if (preview.trialDays === 0) return {};
  return {
    trial_period_days: preview.trialDays,
    trial_settings: { end_behavior: { missing_payment_method: "cancel" } },
  };
}

/** The option's label (section 12). */
export function startLabel(start: Start): string {
  return start === "trial" ? `Try it free for ${TRIAL_DAYS} days` : "Subscribe now";
}

/** The option's description, for the plan picked (section 12). */
export function startSummary(preview: PlanPreview, timeZone: string | null): string {
  const amount = formatCents(preview.amountCents);
  if (preview.trialDays > 0) {
    const when = formatInstantDate(preview.firstChargeAt, timeZone);
    return `$0 today. Then ${amount} / ${perPeriod(preview.plan)} from ${when}. Card needed; cancel any time before ${when} and you won't be charged.`;
  }
  return `${amount} today, then ${preview.plan === "annual" ? "yearly" : "monthly"}. No free trial.`;
}

// --- The calm lines (sections 7 and 8) --------------------------------------

export type BillingLine =
  | { kind: "launch_window"; text: string }
  | { kind: "payment_failed"; text: string; after: string }
  | { kind: "cancel_scheduled"; text: string }
  | null;

/**
 * The one billing line the app shows, if any: neutral ink, never red, never
 * a modal. A failed card first (it has an action), then a scheduled end,
 * then the launch window.
 */
export function billingLine(status: BillingStatus | null, timeZone: string | null): BillingLine {
  if (!status) return null;
  if (status.state === "subscribed" && status.paymentFailed) {
    // The payment that was missed, never the next period's (ruled
    // 2026-12-06): during retries the period has already moved on.
    const text =
      status.missedPaymentAmount && status.missedPaymentDue
        ? `Your ${formatDollarsString(status.missedPaymentAmount)} payment on ${formatInstantDate(status.missedPaymentDue, timeZone)} didn't go through.`
        : "Your last payment didn't go through.";
    return { kind: "payment_failed", text, after: "Sorrel will try again." };
  }
  if (status.state === "subscribed" && status.cancelScheduled && status.cancelAt) {
    return {
      kind: "cancel_scheduled",
      text: `Your subscription ends on ${formatInstantDate(status.cancelAt, timeZone)}. You can undo this until then.`,
    };
  }
  if (status.state === "launch_window" && status.windowEndsAt) {
    return {
      kind: "launch_window",
      text: `Choose a plan by ${formatInstantDate(status.windowEndsAt, timeZone)} to keep using Sorrel.`,
    };
  }
  return null;
}

/**
 * The ended page's heading, and its tab title without the full stop: an
 * account that never subscribed lost its free access (the launch window),
 * not a subscription. One source, so the two never disagree (seen on
 * sorrel-dev 2026-12-06: heading "free access", tab "subscription").
 */
export function endedHeading(status: Pick<BillingStatus, "status"> | null): string {
  const neverSubscribed = status !== null && status.status === null;
  return neverSubscribed ? "Your free access to Sorrel has ended." : "Your Sorrel subscription has ended.";
}

/**
 * The deletion confirmation's paragraph when a subscription is running
 * (section 7). Null when there's nothing to cancel.
 */
export function deletionWithSubscriptionText(status: BillingStatus | null, timeZone: string | null): string | null {
  if (!status || !isLiveSubscription(status.status)) return null;
  if (status.status !== "trialing" && status.status !== "active") {
    return "Deleting your account now cancels your subscription first, so you won't be charged again. To keep using Sorrel, update your card in Billing instead.";
  }
  const end = status.status === "trialing" ? status.trialEnd : status.currentPeriodEnd;
  if (!end) {
    return "Deleting your account now cancels your subscription and ends your access immediately, with no refund.";
  }
  const date = formatInstantDate(end, timeZone);
  if (status.status === "trialing") {
    return `Your free trial runs until ${date}. Deleting your account now ends it immediately; you won't be charged. To keep using Sorrel until ${date}, cancel your subscription instead and delete your account later.`;
  }
  return `You've paid through ${date}. Deleting your account now ends your access immediately, with no refund. To keep using Sorrel until ${date}, cancel your subscription instead and delete your account later.`;
}

// --- The Founding 50 (section 3, Build B) -----------------------------------

/** The one coupon (section 2, step 8): 50% off, forever; phase 2 limits it. */
export const FOUNDING_COUPON = "founding_half";

/** Phase 1: the free months (section 3.1). */
export const FOUNDING_FREE_MONTHS = 3;

/**
 * Phase 2: how many payments carry the coupon. The SAME numbers as the
 * founding_claims_payments_check constraint in migration 90;
 * lib/billing.test.ts reads them from there.
 */
export const FOUNDING_DISCOUNT_PAYMENTS: Record<Plan, number> = { monthly: 6, annual: 1 };

/** Months in one billing period. */
export const PLAN_INTERVAL_MONTHS: Record<Plan, number> = { monthly: 1, annual: 12 };

/** Where the Founding 50 terms are published (section 4). */
export const FOUNDING_TERMS_PATH = "/beta/terms";

/** The founding offer is the person's to take: shown and accepted. */
export function foundingOfferOpen(status: Pick<BillingStatus, "foundingOffer"> | null): boolean {
  return status?.foundingOffer === "eligible";
}

/**
 * Unix seconds plus whole calendar months, in UTC, keeping the time of day
 * and the day of the month -- clamped to the month's last day (January 31
 * + 1 month = February 28). How Stripe counts a phase's months (ruling 5:
 * later dates may be calculated; a test-clock run checks them against
 * Stripe's own, including the 29th-31st).
 */
export function addMonthsUTC(seconds: number, months: number): number {
  const d = new Date(seconds * 1000);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return (
    Date.UTC(y, m, Math.min(d.getUTCDate(), lastDay), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()) / 1000
  );
}

/**
 * Whole months from start to end, when end is start plus some months (to
 * within a day, which absorbs a phase boundary Stripe rounded); else null.
 */
export function monthsBetween(start: number, end: number): number | null {
  if (end < start) return null;
  for (let k = 0; k <= 120; k++) {
    const at = addMonthsUTC(start, k);
    if (Math.abs(at - end) <= 86_400) return k;
    if (at > end) return null;
  }
  return null;
}

/** "September 2027": an instant's month in the user's zone. */
export function formatInstantMonth(instant: string | number | Date, timeZone: string | null): string {
  const d = instant instanceof Date ? instant : new Date(typeof instant === "number" ? instant * 1000 : instant);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: zoneOrUtc(timeZone),
    month: "long",
    year: "numeric",
  }).format(d);
}

/** What /billing/enroll shows a Founding 50 member for one plan. */
export type FoundingPreview = {
  plan: Plan;
  /** Stripe's figure for a founding_half payment, in cents. */
  discountedCents: number;
  /** The plan's regular price, in cents. */
  regularCents: number;
  /** Unix seconds: the first charge, when the free months end. */
  firstChargeAt: number;
  /** Unix seconds: the first regular-price payment. */
  discountEndsAt: number;
  discountPayments: number;
};

/**
 * The founding figures from Stripe's two amounts and the moment the
 * schedule would start: FOUNDING_FREE_MONTHS free, then the discounted
 * payments, then the regular price (section 3.1).
 */
export function foundingPreview(plan: Plan, discountedCents: number, regularCents: number, now: number): FoundingPreview {
  const firstChargeAt = addMonthsUTC(now, FOUNDING_FREE_MONTHS);
  const discountPayments = FOUNDING_DISCOUNT_PAYMENTS[plan];
  return {
    plan,
    discountedCents,
    regularCents,
    firstChargeAt,
    discountEndsAt: addMonthsUTC(firstChargeAt, discountPayments * PLAN_INTERVAL_MONTHS[plan]),
    discountPayments,
  };
}

/** The "What you'll pay" lines for a Founding 50 member (section 4). */
export function foundingPayLines(p: FoundingPreview, timeZone: string | null): string[] {
  const first = formatInstantDate(p.firstChargeAt, timeZone);
  const discounted = formatCents(p.discountedCents);
  const regular = formatCents(p.regularCents);
  if (p.plan === "annual") {
    return [
      "Today: $0",
      `${FOUNDING_FREE_MONTHS} free months, until ${first}`,
      `Then ${discounted} for your first year (charged ${first})`,
      `Then ${regular} / year`,
    ];
  }
  return [
    "Today: $0",
    `${FOUNDING_FREE_MONTHS} free months, until ${first}`,
    `Then ${discounted} / month for your next ${p.discountPayments} payments, until ${formatInstantMonth(p.discountEndsAt, timeZone)}`,
    `Then ${regular} / month`,
  ];
}

/** The line under the founding figures (section 4). */
export function foundingCancelLine(p: FoundingPreview, timeZone: string | null): string {
  const first = formatInstantDate(p.firstChargeAt, timeZone);
  return `We'll email you at least 7 days before your first payment. Cancel any time before ${first} in Settings → Billing and you won't be charged.`;
}

/**
 * The founding consent wording's version. Bump it whenever
 * foundingConsentWording() changes: billing_consents records it.
 */
export const FOUNDING_CONSENT_WORDING_VERSION = "2026-12-07.founding.1";

/** The founding consent sentence, exactly as shown and recorded (section 4). */
export function foundingConsentWording(p: FoundingPreview, timeZone: string | null): string {
  return `I agree that Sorrel will charge my card ${formatCents(p.discountedCents)} on ${formatInstantDate(p.firstChargeAt, timeZone)} and then as shown above until I cancel. I've read the Founding 50 terms and Terms of Service.`;
}

/** The founding offer, closed: said once, quietly, above the regular plans. */
export function foundingClosedLine(status: Pick<BillingStatus, "foundingOffer" | "foundingOfferEndsAt">, timeZone: string | null): string | null {
  if (status.foundingOffer !== "window_closed" || !status.foundingOfferEndsAt) return null;
  return `Your Founding 50 offer was open until ${formatInstantDate(status.foundingOfferEndsAt, timeZone)}. These are the regular plans.`;
}

// --- The schedule's phases (pure) --------------------------------------------

/**
 * One phase of a founding schedule, in months: what it is, whether it's
 * free (a trial phase) and whether it carries founding_half. Stripe's phase
 * metadata `sorrel_phase` carries the kind.
 */
export type PhaseKind = "free" | "founding" | "regular" | "reward";

export type PhaseSpec = { kind: PhaseKind; months: number; trial: boolean; discounted: boolean };

/** The three phases (section 3.1); the last runs one period, then the schedule releases. */
export function foundingPhases(plan: Plan): PhaseSpec[] {
  return [
    { kind: "free", months: FOUNDING_FREE_MONTHS, trial: true, discounted: false },
    {
      kind: "founding",
      months: FOUNDING_DISCOUNT_PAYMENTS[plan] * PLAN_INTERVAL_MONTHS[plan],
      trial: false,
      discounted: true,
    },
    { kind: "regular", months: PLAN_INTERVAL_MONTHS[plan], trial: false, discounted: false },
  ];
}

const KINDS: readonly PhaseKind[] = ["free", "founding", "regular", "reward"];

/** Phases as one short string, for the schedule's metadata (500 characters at most). */
export function encodePhases(phases: PhaseSpec[]): string {
  return phases.map((p) => `${p.kind}.${p.months}.${p.trial ? 1 : 0}.${p.discounted ? 1 : 0}`).join(",");
}

export function decodePhases(value: string | null | undefined): PhaseSpec[] | null {
  if (value === null || value === undefined) return null;
  if (value === "") return [];
  const out: PhaseSpec[] = [];
  for (const part of value.split(",")) {
    const m = /^([a-z]+)\.(\d{1,3})\.([01])\.([01])$/.exec(part);
    if (!m || !KINDS.includes(m[1] as PhaseKind) || Number(m[2]) < 1) return null;
    out.push({ kind: m[1] as PhaseKind, months: Number(m[2]), trial: m[3] === "1", discounted: m[4] === "1" });
  }
  return out;
}

/**
 * The phase in effect now, split where the current period ends (`base`):
 * the part from base to the phase's end, if any, still to come.
 */
export type CurrentPhase = PhaseSpec & { start: number; end: number };

export function remainderOf(current: CurrentPhase, base: number): PhaseSpec | null {
  if (base >= current.end - 86_400) return null;
  const months = monthsBetween(base, current.end);
  if (months === null || months < 1) {
    throw new Error("remainderOf: the phase doesn't end a whole number of months after the period");
  }
  return { ...current, months };
}

/**
 * Referral months on a schedule (section 3.2): the current phase ends where
 * the current period ends; then `months` free; then whatever was still to
 * come, unchanged -- so no founding payment is used up, and the next payment
 * moves `months` later. Nothing is charged, credited or prorated: the split
 * falls on a period boundary.
 */
export function phasesWithFreeMonths(current: CurrentPhase, later: PhaseSpec[], base: number, months: number): {
  currentEnd: number;
  after: PhaseSpec[];
} {
  const rest = remainderOf(current, base);
  return {
    currentEnd: base,
    after: [{ kind: "reward", months, trial: true, discounted: false }, ...(rest ? [rest] : []), ...later],
  };
}

/**
 * Sorrel's own cancel of a founding schedule (ruled 2026-12-07): it ends
 * when the current period ends; what was still to come is kept, encoded, so
 * an undo restores it exactly.
 */
export function phasesForCancel(current: CurrentPhase, later: PhaseSpec[], base: number): {
  currentEnd: number;
  pending: PhaseSpec[];
} {
  const rest = remainderOf(current, base);
  return { currentEnd: base, pending: [...(rest ? [rest] : []), ...later] };
}

// --- Settings → Billing, Build B --------------------------------------------

/** "4 of 6 payments left" -- the founding price, while it lasts. */
export function foundingPaymentsLine(
  status: Pick<BillingStatus, "founding" | "forfeitedAt" | "plan" | "discountPaymentsTotal" | "discountPaymentsRemaining" | "discountEndsAt">,
  timeZone: string | null,
): string | null {
  if (!status.founding || status.forfeitedAt || status.discountPaymentsRemaining === null) return null;
  const left = status.discountPaymentsRemaining;
  if (left <= 0) return "Your founding-price payments are complete";
  if (status.plan === "annual") return "Your first paid year is at the founding price";
  const total = status.discountPaymentsTotal ?? left;
  const until = status.discountEndsAt ? `, then the regular price from ${formatInstantDate(status.discountEndsAt, timeZone)}` : "";
  return `${left} of ${total} payments left at the founding price${until}`;
}

/** "2 earned · 1 on its way" -- referral months (section 4). */
export function referralMonthsLine(status: Pick<BillingStatus, "referralMonthsEarned" | "referralMonthsPending">): string | null {
  const earned = status.referralMonthsEarned;
  const pending = status.referralMonthsPending;
  if (earned <= 0 && pending <= 0) return null;
  const parts: string[] = [];
  if (earned > 0) parts.push(`${earned} ${earned === 1 ? "month" : "months"} earned`);
  if (pending > 0) parts.push(`${pending} on ${pending === 1 ? "its" : "their"} way`);
  return parts.join(" · ");
}

/** The next payment Settings shows: past any free months, Stripe's figure. */
export function nextPayment(
  status: Pick<BillingStatus, "status" | "trialEnd" | "currentPeriodEnd" | "amount" | "nextPaymentAt" | "nextPaymentAmount">,
): { at: string; amount: string | null } | null {
  const at = status.nextPaymentAt ?? (status.status === "trialing" ? status.trialEnd : status.currentPeriodEnd);
  if (!at) return null;
  return { at, amount: status.nextPaymentAmount ?? status.amount };
}

/**
 * What launch means for an account that exists today (ruled 2026-12-07):
 * word for word in the launch email and the master terms. Gated on go-live
 * with the terms (ruled 2026-12-08): the app doesn't show it before
 * live_at; lib/legal.test.ts checks the terms carry it.
 */
export const PRE_LAUNCH_PROMISE =
  "When Sorrel launches, your account and everything in it stay exactly as they are. Choose a plan within 30 days to keep using it. If you don't, we'll keep your data for 12 months so it's here if you come back.";

// --- Referrals at signup (section 3.2) --------------------------------------

/** What the referred friend sees beside the code field at signup. */
export const REFERRAL_SIGNUP_HINT =
  "Your friend's code gives you free months after your third paid month: 2 if you're their first friend, 1 if you're their second.";

/**
 * A friend's code as typed: spaces out, upper case, at most 40 characters;
 * empty is none. The same rule as normalise_invite_code() (migration 90) and
 * lib/betaApplication.ts.
 */
export function normaliseReferralCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.replace(/\s+/g, "").toUpperCase().slice(0, 40);
  return code === "" ? null : code;
}
