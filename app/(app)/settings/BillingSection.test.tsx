import { test, before } from "node:test";
import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import type { BillingStatus } from "@/lib/billing";

// Settings -> Billing, rendered. ManageBillingButton imports a Server
// Action whose data layer imports "server-only" -- stubbed as in
// ConfirmationQueue.test.
type Next<A, R> = (arg: A, context: unknown) => R;
type HookResult = { url?: string; format?: string; source?: string; shortCircuit?: boolean };
const { registerHooks } = nodeModule as unknown as {
  registerHooks(hooks: {
    resolve(specifier: string, context: unknown, nextResolve: Next<string, HookResult>): HookResult;
    load(url: string, context: unknown, nextLoad: Next<string, HookResult>): HookResult;
  }): void;
};
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: "stub:server-only", shortCircuit: true };
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "stub:server-only") return { format: "commonjs", source: "", shortCircuit: true };
    return nextLoad(url, context);
  },
});

let React: typeof import("react");
let renderToStaticMarkup: typeof import("react-dom/server").renderToStaticMarkup;
let BillingSection: typeof import("./BillingSection").BillingSection;

before(async () => {
  React = await import("react");
  ({ renderToStaticMarkup } = await import("react-dom/server"));
  ({ BillingSection } = await import("./BillingSection"));
});

const text = (html: string) =>
  html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&apos;/g, "'").replace(/\s+/g, " ").trim();

const ACTIVE: BillingStatus = {
  state: "subscribed",
  liveAt: "2026-12-06T02:23:09Z",
  windowEndsAt: null,
  plan: "monthly",
  status: "active",
  amount: "6.99",
  trialEnd: "2026-12-20T03:53:33Z",
  currentPeriodEnd: "2027-01-20T03:53:33Z",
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

// #23 (ruled 2026-12-06): seen on sorrel-dev, past_due showed "Next
// payment: $6.99 on February 19" while January's $6.99 was unpaid.
test("during retries: the missed payment, Update card, then 'Sorrel will try again' -- never the next period", () => {
  const html = renderToStaticMarkup(
    <BillingSection
      status={{
        ...ACTIVE,
        status: "past_due",
        paymentFailed: true,
        currentPeriodEnd: "2027-02-20T03:53:33Z",
        missedPaymentAmount: "6.99",
        missedPaymentDue: "2027-01-20T03:53:33Z",
      }}
      timeZone="America/New_York"
    />,
  );
  const t = text(html);
  assert.match(
    t,
    /Your \$6\.99 payment on January 19, 2027 didn't go through\. Update card Sorrel will try again\./,
  );
  assert.doesNotMatch(t, /Next payment/);
  assert.doesNotMatch(t, /February/);
  // Neutral ink: no status or red classes anywhere in the section.
  assert.doesNotMatch(html, /text-(red|danger|error|serious|warning)|bg-(red|danger|error|serious|warning)/);
});

test("when nothing failed: the next payment, Manage billing, no retry line", () => {
  const t = text(renderToStaticMarkup(<BillingSection status={ACTIVE} timeZone="America/New_York" />));
  assert.match(t, /Next payment \$6\.99 on January 19, 2027/);
  assert.match(t, /Manage billing/);
  assert.doesNotMatch(t, /try again/);
});

// Before launch nothing shows (ruled 2026-12-08): the pre-launch promise
// and its 12-month line wait for the launch email, gated with the terms.
test("in the beta: no billing section at all", () => {
  const html = renderToStaticMarkup(
    <BillingSection
      status={{ ...ACTIVE, state: "beta", liveAt: null, plan: null, status: null, stripeCustomerId: null }}
      timeZone="America/New_York"
    />,
  );
  assert.equal(html, "");
  const t = text(html);
  assert.doesNotMatch(t, /12 months/);
  assert.doesNotMatch(t, /Manage billing|Next payment|Plan monthly/);
  assert.doesNotMatch(renderToStaticMarkup(<BillingSection status={{ ...ACTIVE, state: "beta" }} timeZone={null} />), /<a |<button/);
});

const FOUNDING: BillingStatus = {
  ...ACTIVE,
  founding: true,
  foundingScheduled: true,
  discountPaymentsTotal: 6,
  discountPaymentsRemaining: 4,
  discountEndsAt: "2027-09-07T15:00:00Z",
  nextPaymentAt: "2027-07-07T15:00:00Z",
  nextPaymentAmount: "3.49",
  referralMonthsEarned: 2,
};

test("a founding member: founding payments left, referral months, the next payment past free months, Cancel", () => {
  const t = text(renderToStaticMarkup(<BillingSection status={FOUNDING} timeZone="America/New_York" />));
  assert.match(t, /Next payment \$3\.49 on July 7, 2027/);
  assert.match(t, /4 of 6 payments left at the founding price, then the regular price from September 7, 2027/);
  assert.match(t, /Referral months 2 months earned/);
  assert.match(t, /Manage billing/);
  assert.match(t, /Cancel subscription/);
});

test("a founding member who cancelled: Undo, never a second Cancel", () => {
  const t = text(
    renderToStaticMarkup(
      <BillingSection
        status={{ ...FOUNDING, cancelScheduled: true, cancelAt: "2027-05-07T15:00:00Z" }}
        timeZone="America/New_York"
      />,
    ),
  );
  assert.match(t, /Undo cancel/);
  assert.doesNotMatch(t, /Cancel subscription/);
});

test("not founding: the portal cancels, so no Sorrel cancel button", () => {
  const t = text(renderToStaticMarkup(<BillingSection status={ACTIVE} timeZone="America/New_York" />));
  assert.doesNotMatch(t, /Cancel subscription|Undo cancel|Founding 50|Referral months/);
});
