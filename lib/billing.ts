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

/** Regular users' free trial (decision 1, 2026-12-02). */
export const TRIAL_DAYS = 14;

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
};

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

/** How a regular user starts: the 14-day trial, or paying today. */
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
