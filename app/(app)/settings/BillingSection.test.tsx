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
