import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/database.types";
import { describeReadError, describeWriteError } from "@/lib/db/errors";
import type { BillingState, BillingStatus, Plan } from "@/lib/billing";

export type DbResult<T> = { data: T; error: null } | { data: null; error: string };

const STATES: readonly BillingState[] = ["beta", "subscribed", "launch_window", "ended", "needs_plan", "none"];

function asState(s: string | null | undefined): BillingState {
  return STATES.includes(s as BillingState) ? (s as BillingState) : "none";
}

function asPlan(s: string | null | undefined): Plan | null {
  return s === "monthly" || s === "annual" ? s : null;
}

// numeric(12,2) arrives as a JS number from PostgREST; display only, so
// fix it to two places as a string and never do arithmetic on it.
function asAmount(n: number | string | null | undefined): string | null {
  if (n === null || n === undefined) return null;
  return typeof n === "number" ? n.toFixed(2) : n;
}

/**
 * The caller's billing state, from billing_status() (migration 85): the
 * access state THE rule decides, the launch window, the latest
 * subscription. Cached per request.
 */
export const getBillingStatus = cache(async (): Promise<DbResult<BillingStatus>> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("billing_status").maybeSingle();
  if (error) {
    return { data: null, error: describeReadError(error, "billing") };
  }
  if (!data) {
    return { data: null, error: "Your session's expired. Log in again to pick up where you left off." };
  }
  // RETURNS TABLE columns come back typed non-null; most are nullable.
  const row = data as unknown as Record<string, unknown>;
  const str = (k: string) => (row[k] === null || row[k] === undefined ? null : String(row[k]));
  return {
    data: {
      state: asState(str("state")),
      liveAt: str("live_at"),
      windowEndsAt: str("window_ends_at"),
      plan: asPlan(str("plan")),
      status: str("status"),
      amount: asAmount(row.amount as number | string | null),
      trialEnd: str("trial_end"),
      currentPeriodEnd: str("current_period_end"),
      cancelScheduled: row.cancel_at_period_end === true,
      cancelAt: str("cancel_at"),
      paymentFailed: row.payment_failed === true,
      missedPaymentAmount: asAmount(row.missed_payment_amount as number | string | null),
      missedPaymentDue: str("missed_payment_due"),
      stripeSubscriptionId: str("stripe_subscription_id"),
      stripeCustomerId: str("stripe_customer_id"),
      endedAt: str("ended_at"),
      deletionOn: str("deletion_on"),
    },
    error: null,
  };
});

/**
 * The consent given on /billing/enroll, against the Checkout Session it
 * opens (ruling 4). Written as the user, before they're sent to Stripe.
 */
export async function recordCheckoutConsent(input: {
  checkoutSessionId: string;
  plan: Plan;
  wordingVersion: string;
  wording: string;
  shown: Json;
}): Promise<DbResult<null>> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("record_checkout_consent", {
    p_checkout_session_id: input.checkoutSessionId,
    p_plan: input.plan,
    p_wording_version: input.wordingVersion,
    p_wording: input.wording,
    p_shown: input.shown,
  });
  if (error) {
    return { data: null, error: describeWriteError(error, "billing") };
  }
  return { data: null, error: null };
}
