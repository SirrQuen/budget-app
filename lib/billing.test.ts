import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  LAUNCH_WINDOW_DAYS,
  billingLine,
  endedHeading,
  billingRedirect,
  centsToDollarsString,
  checkoutTrial,
  consentWording,
  deletionWithSubscriptionText,
  formatCalendarDate,
  formatCents,
  formatDollarsString,
  formatInstantDate,
  hasAccess,
  payLines,
  parseStart,
  chooseStart,
  withStart,
  startLabel,
  startSummary,
  TRIAL_DAYS,
  TRIAL_USED_LINE,
  reachableWithoutAccess,
  type BillingState,
  type BillingStatus,
  type PlanPreview,
} from "./billing";

// Parity: the launch window, stated twice. SQL can't import TypeScript.
const MIGRATIONS = join(process.cwd(), "supabase", "migrations");
const file = readdirSync(MIGRATIONS).find((f) => /_85_billing\.sql$/.test(f));
const sql = file ? readFileSync(join(MIGRATIONS, file), "utf8") : "";

test("LAUNCH_WINDOW_DAYS is billing_launch_window_days() in migration 85", () => {
  const m = sql.match(/function public\.billing_launch_window_days\(\)[\s\S]*?select (\d+);/);
  assert.ok(m, "billing_launch_window_days() found");
  assert.equal(Number(m[1]), LAUNCH_WINDOW_DAYS);
});

test("the access states the app knows are the ones SQL returns", () => {
  const body = sql.slice(sql.indexOf("create function public.billing_access_state"));
  const returned = new Set([...body.slice(0, body.indexOf("$$;")).matchAll(/return '([a-z_]+)'/g)].map((m) => m[1]));
  assert.deepEqual([...returned].sort(), ["beta", "ended", "launch_window", "needs_plan", "none", "subscribed"]);
  // has_access() and the guard trigger allow exactly these three.
  for (const s of returned) {
    assert.equal(hasAccess(s as BillingState), ["beta", "subscribed", "launch_window"].includes(s), s);
  }
  assert.match(sql, /in \('beta', 'subscribed', 'launch_window'\)/);
});

test("an ended account reaches only the ended page, choosing a plan, all set and the export", () => {
  for (const path of ["/billing/ended", "/billing/enroll", "/billing/welcome", "/settings/export/all"]) {
    assert.equal(billingRedirect("ended", path), null, path);
  }
  for (const path of [
    "/dashboard",
    "/transactions",
    "/settings",
    "/settings/export",
    "/accounts/123",
    "/import",
    "/billing/anything-else",
  ]) {
    assert.equal(billingRedirect("ended", path), "/billing/ended", path);
  }
});

test("a new account with no plan is sent to choose one, never to 'ended'", () => {
  assert.equal(billingRedirect("needs_plan", "/dashboard"), "/billing/enroll");
  assert.equal(billingRedirect("needs_plan", "/billing/ended"), "/billing/enroll");
  assert.equal(billingRedirect("needs_plan", "/billing/enroll"), null);
  assert.equal(billingRedirect("needs_plan", "/billing/welcome"), null);
  assert.equal(billingRedirect("needs_plan", "/settings/export/all"), null);
});

test("with access nothing is redirected, except the ended page, which has nothing to say", () => {
  for (const s of ["beta", "subscribed", "launch_window"] as BillingState[]) {
    assert.equal(billingRedirect(s, "/dashboard"), null);
    assert.equal(billingRedirect(s, "/billing/enroll"), null);
    assert.equal(billingRedirect(s, "/billing/ended"), "/dashboard");
  }
  assert.equal(reachableWithoutAccess("/billing/ended/"), false, "exact paths only");
});

test("cents to numeric dollars is exact, with no float on the way", () => {
  assert.equal(centsToDollarsString(699), "6.99");
  assert.equal(centsToDollarsString(7000), "70.00");
  assert.equal(centsToDollarsString(5), "0.05");
  assert.equal(centsToDollarsString(0), "0.00");
  assert.equal(centsToDollarsString(123456789), "1234567.89");
  assert.throws(() => centsToDollarsString(6.5));
  assert.throws(() => centsToDollarsString(-1));
  assert.equal(formatCents(699), "$6.99");
  assert.equal(formatCents(700000), "$7,000.00");
  assert.equal(formatDollarsString("6.99"), "$6.99");
  assert.equal(formatDollarsString("70"), "$70.00");
});

test("an instant is shown as the user's calendar day, an unknown zone as UTC", () => {
  // 2027-03-05 03:00 UTC is still March 4 in New York.
  const t = Date.UTC(2027, 2, 5, 3, 0, 0) / 1000;
  assert.equal(formatInstantDate(t, "America/New_York"), "March 4, 2027");
  assert.equal(formatInstantDate(t, "UTC"), "March 5, 2027");
  assert.equal(formatInstantDate(t, "Not/AZone"), "March 5, 2027");
  assert.equal(formatInstantDate(t, null), "March 5, 2027");
  assert.equal(formatCalendarDate("2027-12-05"), "December 5, 2027");
});

const TRIAL: PlanPreview = {
  plan: "monthly",
  amountCents: 699,
  firstChargeAt: Date.UTC(2026, 11, 19, 18, 0, 0) / 1000,
  trialDays: 31,
};

test("the consent names the amount and the day of the first charge", () => {
  assert.equal(
    consentWording(TRIAL, "America/Chicago"),
    "I agree that Sorrel will charge my card $6.99 on December 19, 2026 and then $6.99 / month until I cancel. I've read the Terms of Service.",
  );
  assert.equal(
    consentWording({ ...TRIAL, plan: "annual", amountCents: 7000, trialDays: 0 }, "UTC"),
    "I agree that Sorrel will charge my card $70.00 today and then $70.00 / year until I cancel. I've read the Terms of Service.",
  );
  assert.deepEqual(payLines(TRIAL, "UTC"), ["Today: $0", "31 free days, until December 19, 2026", "Then $6.99 / month"]);
  // Never an exclamation mark beside a figure (CLAUDE.md "Voice").
  assert.doesNotMatch(consentWording(TRIAL, "UTC") + payLines(TRIAL, "UTC").join(" "), /!/);
});

// --- Trial or pay now (section 12) ---

const NOW_MONTHLY: PlanPreview = {
  plan: "monthly",
  amountCents: 699,
  firstChargeAt: Date.UTC(2026, 11, 5, 18, 0, 0) / 1000,
  trialDays: 0,
};

test("a start is only ever trial or now", () => {
  assert.equal(parseStart("trial"), "trial");
  assert.equal(parseStart("now"), "now");
  for (const v of ["", "Trial", "free", undefined, null, ["now"], 1]) assert.equal(parseStart(v), null, String(v));
});

test("the trial is selected by default; a link can preselect either; a used trial leaves only now", () => {
  assert.equal(chooseStart(null, true), "trial");
  assert.equal(chooseStart("now", true), "now");
  assert.equal(chooseStart("trial", true), "trial");
  assert.equal(chooseStart(null, false), "now");
  assert.equal(chooseStart("trial", false), "now");
});

test("the regular trial is 31 days (2026-12-08; was 14)", () => {
  assert.equal(TRIAL_DAYS, 31);
});

test("the trial moves the first charge 31 days on from the same Stripe figure", () => {
  assert.deepEqual(withStart(NOW_MONTHLY, "now"), NOW_MONTHLY);
  const trial = withStart(NOW_MONTHLY, "trial");
  assert.equal(trial.amountCents, 699);
  assert.equal(trial.trialDays, TRIAL_DAYS);
  assert.equal(trial.firstChargeAt - NOW_MONTHLY.firstChargeAt, TRIAL_DAYS * 86_400);
  assert.throws(() => withStart(trial, "trial"));
});

test("each option says what it costs today and when the next charge is", () => {
  assert.equal(startLabel("trial"), "Try it free for 31 days");
  assert.equal(startLabel("now"), "Subscribe now");
  assert.equal(
    startSummary(withStart(NOW_MONTHLY, "trial"), "UTC"),
    "$0 today. Then $6.99 / month from January 5, 2027. Card needed; cancel any time before January 5, 2027 and you won't be charged.",
  );
  assert.equal(startSummary(NOW_MONTHLY, "UTC"), "$6.99 today, then monthly. No free trial.");
  assert.equal(
    startSummary({ ...NOW_MONTHLY, plan: "annual", amountCents: 7000 }, "UTC"),
    "$70.00 today, then yearly. No free trial.",
  );
  // "Subscribe now" agrees to a charge today, and its figures say so.
  assert.match(consentWording(NOW_MONTHLY, "UTC"), /\$6\.99 today/);
  assert.deepEqual(payLines(NOW_MONTHLY, "UTC"), ["Today: $6.99", "Then $6.99 / month"]);
  assert.doesNotMatch(startSummary(NOW_MONTHLY, "UTC") + startSummary(withStart(NOW_MONTHLY, "trial"), "UTC") + TRIAL_USED_LINE, /!/);
});

// --- One trial length everywhere: the screen, Checkout, Stripe's date ---
//
// The enrollment screen names a date (withStart: TRIAL_DAYS * 86 400 s on);
// Checkout is created with trial_period_days (checkoutTrial); Stripe sets
// trial_end that many whole days from the subscription's creation, and
// "You're all set" and the enrollment email show that trial_end. A trial is
// days, never "a month", so a sign-up on the 28th-31st never lands on a short
// month's last day or slides a month further.

const DAY = 86_400;

/** "March 3, 2027": the calendar day `days` after y-m-d, by calendar arithmetic alone. */
function calendarPlus(y: number, m: number, d: number, days: number): string {
  return formatCalendarDate(new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10));
}

const MONTH_END_SIGNUPS: [number, number, number][] = [
  [2026, 12, 28], [2026, 12, 29], [2026, 12, 30], [2026, 12, 31],
  [2027, 1, 28], [2027, 1, 29], [2027, 1, 30], [2027, 1, 31],
  [2027, 2, 28], [2028, 2, 28], [2028, 2, 29],
  [2027, 3, 28], [2027, 3, 31], [2027, 4, 30], [2027, 8, 31],
];

test("a sign-up on the 28th-31st: the screen, Checkout and Stripe's first charge agree on 31 days", () => {
  for (const zone of ["UTC", "America/Chicago"]) {
    for (const [y, m, d] of MONTH_END_SIGNUPS) {
      // 18:00 UTC: the same calendar day in UTC and in Chicago, CST or CDT.
      const signUp = Date.UTC(y, m - 1, d, 18, 0, 0) / 1000;
      const expected = calendarPlus(y, m, d, 31);
      const label = `${zone} ${y}-${m}-${d}`;

      // The enrollment screen.
      const shown = withStart({ ...NOW_MONTHLY, firstChargeAt: signUp }, "trial");
      assert.equal(shown.trialDays, 31, label);
      assert.equal(startLabel("trial"), "Try it free for 31 days");
      assert.equal(payLines(shown, zone)[1], `31 free days, until ${expected}`, label);
      assert.match(startSummary(shown, zone), new RegExp(`from ${expected}\\.`), label);
      assert.match(consentWording(shown, zone), new RegExp(`\\$6\\.99 on ${expected} `), label);

      // Checkout: the same days, and nothing for "Subscribe now".
      const checkout = checkoutTrial(shown);
      assert.equal(checkout.trial_period_days, 31, label);
      assert.equal(checkout.trial_settings?.end_behavior.missing_payment_method, "cancel");
      assert.deepEqual(checkoutTrial(NOW_MONTHLY), {});

      // Stripe's trial_end, Checkout finished ten minutes later: the day the
      // welcome page and the email show is the day the screen named.
      const created = signUp + 600;
      const trialEnd = created + checkout.trial_period_days! * DAY;
      assert.equal(formatInstantDate(trialEnd, zone), expected, label);
    }
  }
  // Spot checks, independent of calendarPlus.
  const at = (y: number, m: number, d: number) =>
    payLines(withStart({ ...NOW_MONTHLY, firstChargeAt: Date.UTC(y, m - 1, d, 18) / 1000 }, "trial"), "UTC")[1];
  assert.equal(at(2027, 1, 31), "31 free days, until March 3, 2027");
  assert.equal(at(2028, 1, 31), "31 free days, until March 2, 2028");
  assert.equal(at(2028, 2, 29), "31 free days, until March 31, 2028");
  assert.equal(at(2026, 12, 31), "31 free days, until January 31, 2027");
});

test("Checkout finished after midnight charges a day later than the screen said, never earlier", () => {
  // 23:55 UTC on January 31; Checkout finished at 00:05 on February 1.
  const signUp = Date.UTC(2027, 0, 31, 23, 55) / 1000;
  const shown = withStart({ ...NOW_MONTHLY, firstChargeAt: signUp }, "trial");
  assert.equal(formatInstantDate(shown.firstChargeAt, "UTC"), "March 3, 2027");
  const trialEnd = signUp + 600 + checkoutTrial(shown).trial_period_days! * DAY;
  assert.equal(formatInstantDate(trialEnd, "UTC"), "March 4, 2027");
});

test("Sorrel's 14-day reminder applies to the regular trial (billing_daily_run, latest migration)", () => {
  const defining = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .filter((f) => /create (or replace )?function public\.billing_daily_run/.test(readFileSync(join(MIGRATIONS, f), "utf8")));
  const text = readFileSync(join(MIGRATIONS, defining[defining.length - 1]), "utf8");
  const body = text.slice(text.search(/create (or replace )?function public\.billing_daily_run/));
  const fn = body.slice(0, body.indexOf("$$;"));
  const longer = fn.match(/s\.created_at > interval '(\d+) days'/);
  const before = fn.match(/v_sub\.first_at\) - v_today <= (\d+) then/);
  assert.ok(longer && before, "the first-payment reminder found");
  // Sent for a free period longer than this: the 31-day trial is one.
  assert.ok(TRIAL_DAYS > Number(longer[1]), `TRIAL_DAYS ${TRIAL_DAYS} > ${longer[1]}`);
  // 14 days before the first charge, after sign-up, ahead of Stripe's 7.
  assert.equal(Number(before[1]), 14);
  assert.ok(TRIAL_DAYS > 14);
});

const BASE: BillingStatus = {
  state: "subscribed",
  liveAt: "2027-01-05T14:00:00Z",
  windowEndsAt: null,
  plan: "monthly",
  status: "active",
  amount: "6.99",
  trialEnd: null,
  currentPeriodEnd: "2027-03-05T14:00:00Z",
  cancelScheduled: false,
  cancelAt: null,
  paymentFailed: false,
  missedPaymentAmount: null,
  missedPaymentDue: null,
  stripeSubscriptionId: "sub_1",
  stripeCustomerId: "cus_1",
  endedAt: null,
  deletionOn: null,
  foundingOffer: "not_member",
  foundingOfferEndsAt: null,
  founding: false,
  foundingScheduled: false,
  forfeitedAt: null,
  discountPaymentsTotal: null,
  discountPaymentsRemaining: null,
  discountEndsAt: null,
  discountLastPaymentAt: null,
  nextPaymentAt: null,
  nextPaymentAmount: null,
  referralMonthsEarned: 0,
  referralMonthsPending: 0,
};

test("the calm line: a failed card first, then a scheduled end, then the launch window", () => {
  assert.equal(billingLine(BASE, "UTC"), null);
  assert.equal(
    billingLine({ ...BASE, status: "past_due", paymentFailed: true }, "UTC")?.text,
    "Your last payment didn't go through.",
  );
  assert.equal(
    billingLine({ ...BASE, cancelScheduled: true, cancelAt: "2027-03-05T14:00:00Z" }, "UTC")?.text,
    "Your subscription ends on March 5, 2027. You can undo this until then.",
  );
  assert.equal(
    billingLine(
      { ...BASE, state: "launch_window", plan: null, status: null, windowEndsAt: "2027-02-04T14:00:00Z" },
      "UTC",
    )?.text,
    "Choose a plan by February 4, 2027 to keep using Sorrel.",
  );
  assert.equal(billingLine({ ...BASE, state: "beta" }, "UTC"), null);
  // No alarm words, no red-flag vocabulary (CLAUDE.md "Never discourage").
  for (const line of [
    billingLine({ ...BASE, paymentFailed: true }, "UTC"),
    billingLine({ ...BASE, cancelScheduled: true, cancelAt: "2027-03-05T14:00:00Z" }, "UTC"),
  ]) {
    assert.doesNotMatch(line!.text, /overdue|failed|warning|urgent|!/i);
  }
});

test("during retries the line names the missed payment, not the next one (#23, migration 89)", () => {
  // Raised 03:53 UTC on January 20: the evening of the 19th in New York.
  const pastDue: BillingStatus = {
    ...BASE,
    status: "past_due",
    paymentFailed: true,
    currentPeriodEnd: "2027-02-20T03:53:33Z",
    missedPaymentAmount: "6.99",
    missedPaymentDue: "2027-01-20T03:53:33Z",
  };
  const line = billingLine(pastDue, "America/New_York");
  assert.deepEqual(line, {
    kind: "payment_failed",
    text: "Your $6.99 payment on January 19, 2027 didn't go through.",
    after: "Sorrel will try again.",
  });
  // Never the next period's date.
  assert.doesNotMatch(line!.text + line!.kind, /February/);
  assert.equal(billingLine(pastDue, "UTC")?.text, "Your $6.99 payment on January 20, 2027 didn't go through.");
  assert.doesNotMatch(line!.text, /overdue|failed|warning|urgent|!/i);
});

test("the ended page: free access for someone who never subscribed, else the subscription", () => {
  assert.equal(endedHeading({ status: null }), "Your free access to Sorrel has ended.");
  assert.equal(endedHeading({ status: "canceled" }), "Your Sorrel subscription has ended.");
  assert.equal(endedHeading(null), "Your Sorrel subscription has ended.");
});

test("deleting with a subscription running explains the choice (section 7)", () => {
  assert.equal(
    deletionWithSubscriptionText(BASE, "UTC"),
    "You've paid through March 5, 2027. Deleting your account now ends your access immediately, with no refund. To keep using Sorrel until March 5, 2027, cancel your subscription instead and delete your account later.",
  );
  assert.match(
    deletionWithSubscriptionText({ ...BASE, status: "trialing", trialEnd: "2027-01-19T14:00:00Z" }, "UTC")!,
    /^Your free trial runs until January 19, 2027\. .*you won't be charged/,
  );
  assert.equal(deletionWithSubscriptionText({ ...BASE, status: "canceled" }, "UTC"), null);
  assert.equal(deletionWithSubscriptionText(null, "UTC"), null);
});

// --- Build B: the Founding 50 and referrals (migration 90) -----------------

import * as B from "@/lib/billing";

const m90 = readFileSync(
  join(MIGRATIONS, readdirSync(MIGRATIONS).find((f) => f.includes("_90_founding_and_referrals"))!),
  "utf8",
);
const at = (iso: string) => Date.parse(iso) / 1000;
const isoOf = (s: number) => new Date(s * 1000).toISOString().replace(".000Z", "Z");

test("founding payments: the same numbers as founding_claims_payments_check", () => {
  const m = /founding_claims_payments_check check \(discount_payments = case plan when 'monthly' then (\d+) else (\d+) end\)/.exec(m90);
  assert.ok(m, "constraint not found in migration 90");
  assert.equal(B.FOUNDING_DISCOUNT_PAYMENTS.monthly, Number(m[1]));
  assert.equal(B.FOUNDING_DISCOUNT_PAYMENTS.annual, Number(m[2]));
});

test("referral months: 2 for the first, 1 for the second, none after -- as the referrals check says", () => {
  assert.match(m90, /reward_months = case rank when 1 then 2 when 2 then 1 else 0 end/);
  assert.match(B.REFERRAL_SIGNUP_HINT, /2 if you're their first friend, 1 if you're their second/);
});

test("addMonthsUTC keeps the day and time, clamped to the month's end (the 29th-31st)", () => {
  assert.equal(isoOf(B.addMonthsUTC(at("2027-01-31T03:00:00Z"), 1)), "2027-02-28T03:00:00Z");
  assert.equal(isoOf(B.addMonthsUTC(at("2028-01-31T03:00:00Z"), 1)), "2028-02-29T03:00:00Z");
  assert.equal(isoOf(B.addMonthsUTC(at("2027-01-30T03:00:00Z"), 1)), "2027-02-28T03:00:00Z");
  assert.equal(isoOf(B.addMonthsUTC(at("2027-03-31T03:00:00Z"), 1)), "2027-04-30T03:00:00Z");
  assert.equal(isoOf(B.addMonthsUTC(at("2026-12-07T10:20:30Z"), 3)), "2027-03-07T10:20:30Z");
  assert.equal(isoOf(B.addMonthsUTC(at("2026-12-07T10:20:30Z"), 12)), "2027-12-07T10:20:30Z");
});

test("monthsBetween: whole months within a day, else null", () => {
  const s = at("2026-12-07T10:00:00Z");
  assert.equal(B.monthsBetween(s, B.addMonthsUTC(s, 6)), 6);
  assert.equal(B.monthsBetween(s, B.addMonthsUTC(s, 6) + 3600), 6);
  assert.equal(B.monthsBetween(s, s), 0);
  assert.equal(B.monthsBetween(s, s + 10 * 86_400), null);
  assert.equal(B.monthsBetween(s, s - 1), null);
});

test("foundingPhases: 3 free months, 6 at the coupon (monthly) or 1 year (annual), then one regular period", () => {
  assert.deepEqual(B.foundingPhases("monthly"), [
    { kind: "free", months: 3, trial: true, discounted: false },
    { kind: "founding", months: 6, trial: false, discounted: true },
    { kind: "regular", months: 1, trial: false, discounted: false },
  ]);
  assert.deepEqual(
    B.foundingPhases("annual").map((p) => p.months),
    [3, 12, 12],
  );
});

test("encodePhases / decodePhases round-trip, and refuse anything else", () => {
  const phases = B.foundingPhases("monthly");
  assert.deepEqual(B.decodePhases(B.encodePhases(phases)), phases);
  assert.deepEqual(B.decodePhases(""), []);
  assert.equal(B.decodePhases(undefined), null);
  assert.equal(B.decodePhases("free.3.1"), null);
  assert.equal(B.decodePhases("bogus.3.1.0"), null);
  assert.equal(B.decodePhases("free.0.1.0"), null);
  assert.ok(B.encodePhases([...phases, ...phases]).length < 500);
});

// The current founding phase: 6 months at the coupon, 2 already paid.
const start = at("2027-03-07T10:00:00Z");
const founding: B.CurrentPhase = { kind: "founding", months: 6, trial: false, discounted: true, start, end: B.addMonthsUTC(start, 6) };
const periodEnds = B.addMonthsUTC(start, 2);
const regular = { kind: "regular" as const, months: 1, trial: false, discounted: false };

test("a reward mid-discount: free months at the period's end, then the 4 founding payments left, unchanged", () => {
  const plan = B.phasesWithFreeMonths(founding, [regular], periodEnds, 2);
  assert.equal(plan.currentEnd, periodEnds);
  assert.deepEqual(
    plan.after.map((p) => [p.kind, p.months, p.trial, p.discounted]),
    [
      ["reward", 2, true, false],
      ["founding", 4, false, true],
      ["regular", 1, false, false],
    ],
  );
});

test("a reward during the free months goes after them; on the last period nothing is left over", () => {
  const free: B.CurrentPhase = { kind: "free", months: 3, trial: true, discounted: false, start, end: B.addMonthsUTC(start, 3) };
  assert.deepEqual(
    B.phasesWithFreeMonths(free, [founding, regular], free.end, 1).after.map((p) => p.kind),
    ["reward", "founding", "regular"],
  );
  assert.deepEqual(
    B.phasesWithFreeMonths(founding, [regular], founding.end, 1).after.map((p) => p.kind),
    ["reward", "regular"],
  );
});

test("cancel keeps what was still to come, so an undo restores it exactly", () => {
  const plan = B.phasesForCancel(founding, [regular], periodEnds);
  assert.equal(plan.currentEnd, periodEnds);
  const restored = B.decodePhases(B.encodePhases(plan.pending));
  assert.deepEqual(
    restored?.map((p) => [p.kind, p.months, p.discounted]),
    [
      ["founding", 4, true],
      ["regular", 1, false],
    ],
  );
});

test("the founding enrollment lines, from Stripe's figures", () => {
  const p = B.foundingPreview("monthly", 349, 699, at("2026-12-07T15:00:00Z"));
  assert.equal(isoOf(p.firstChargeAt), "2027-03-07T15:00:00Z");
  assert.equal(isoOf(p.discountEndsAt), "2027-09-07T15:00:00Z");
  assert.deepEqual(B.foundingPayLines(p, "America/New_York"), [
    "Today: $0",
    "3 free months, until March 7, 2027",
    "Then $3.49 / month for your next 6 payments, until September 2027",
    "Then $6.99 / month",
  ]);
  const a = B.foundingPreview("annual", 3500, 7000, at("2026-12-07T15:00:00Z"));
  assert.deepEqual(B.foundingPayLines(a, "America/New_York").slice(2), [
    "Then $35.00 for your first year (charged March 7, 2027)",
    "Then $70.00 / year",
  ]);
  assert.match(B.foundingConsentWording(p, "America/New_York"), /^I agree that Sorrel will charge my card \$3\.49 on March 7, 2027 .*Founding 50 terms and Terms of Service\.$/);
  for (const line of [...B.foundingPayLines(p, null), B.foundingCancelLine(p, null)]) {
    assert.doesNotMatch(line, /!/, "no exclamation marks beside a figure");
  }
});

test("Settings lines: founding payments left, referral months, the next payment past free months", () => {
  const s = {
    founding: true,
    forfeitedAt: null,
    plan: "monthly" as const,
    discountPaymentsTotal: 6,
    discountPaymentsRemaining: 4,
    discountEndsAt: "2027-09-07T15:00:00Z",
  };
  assert.equal(
    B.foundingPaymentsLine(s, "America/New_York"),
    "4 of 6 payments left at the founding price, then the regular price from September 7, 2027",
  );
  assert.equal(B.foundingPaymentsLine({ ...s, forfeitedAt: "2027-05-01T00:00:00Z" }, null), null);
  assert.equal(B.foundingPaymentsLine({ ...s, discountPaymentsRemaining: 0 }, null), "Your founding-price payments are complete");
  assert.equal(B.referralMonthsLine({ referralMonthsEarned: 0, referralMonthsPending: 0 }), null);
  assert.equal(B.referralMonthsLine({ referralMonthsEarned: 2, referralMonthsPending: 1 }), "2 months earned · 1 on its way");
  assert.deepEqual(
    B.nextPayment({
      status: "active",
      trialEnd: null,
      currentPeriodEnd: "2027-05-07T15:00:00Z",
      amount: "6.99",
      nextPaymentAt: "2027-07-07T15:00:00Z",
      nextPaymentAmount: "3.49",
    }),
    { at: "2027-07-07T15:00:00Z", amount: "3.49" },
  );
});

test("a friend's code: spaces out, upper case, empty is none", () => {
  assert.equal(B.normaliseReferralCode(" roselle-ab 12 "), "ROSELLE-AB12");
  assert.equal(B.normaliseReferralCode("   "), null);
  assert.equal(B.normaliseReferralCode(undefined), null);
});

test("the pre-launch promise is Matt's wording, word for word", () => {
  assert.equal(
    B.PRE_LAUNCH_PROMISE,
    "When Sorrel launches, your account and everything in it stay exactly as they are. Choose a plan within 30 days to keep using it. If you don't, we'll keep your data for 12 months so it's here if you come back.",
  );
});
