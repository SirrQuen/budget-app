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
  trialDays: 14,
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
  assert.deepEqual(payLines(TRIAL, "UTC"), ["Today: $0", "14 free days, until December 19, 2026", "Then $6.99 / month"]);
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

test("the trial moves the first charge 14 days on from the same Stripe figure", () => {
  assert.deepEqual(withStart(NOW_MONTHLY, "now"), NOW_MONTHLY);
  const trial = withStart(NOW_MONTHLY, "trial");
  assert.equal(trial.amountCents, 699);
  assert.equal(trial.trialDays, TRIAL_DAYS);
  assert.equal(trial.firstChargeAt - NOW_MONTHLY.firstChargeAt, TRIAL_DAYS * 86_400);
  assert.throws(() => withStart(trial, "trial"));
});

test("each option says what it costs today and when the next charge is", () => {
  assert.equal(startLabel("trial"), "Try it free for 14 days");
  assert.equal(startLabel("now"), "Subscribe now");
  assert.equal(
    startSummary(withStart(NOW_MONTHLY, "trial"), "UTC"),
    "$0 today. Then $6.99 / month from December 19, 2026. Card needed; cancel any time before December 19, 2026 and you won't be charged.",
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
