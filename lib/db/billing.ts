import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/database.types";
import { describeReadError, describeWriteError } from "@/lib/db/errors";
import type { BillingState, BillingStatus, FoundingOffer, Plan } from "@/lib/billing";

export type DbResult<T> = { data: T; error: null } | { data: null; error: string };

const STATES: readonly BillingState[] = ["beta", "subscribed", "launch_window", "ended", "needs_plan", "none"];

function asState(s: string | null | undefined): BillingState {
  return STATES.includes(s as BillingState) ? (s as BillingState) : "none";
}

const OFFERS: readonly FoundingOffer[] = ["eligible", "not_live", "not_member", "claimed", "window_closed", "subscribed"];

function asOffer(s: string | null | undefined): FoundingOffer {
  return OFFERS.includes(s as FoundingOffer) ? (s as FoundingOffer) : "not_member";
}

function asCount(n: unknown): number | null {
  return typeof n === "number" ? n : n === null || n === undefined ? null : Number(n);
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
      foundingOffer: asOffer(str("founding_offer")),
      foundingOfferEndsAt: str("founding_offer_ends_at"),
      founding: row.founding === true,
      foundingScheduled: row.founding_scheduled === true,
      forfeitedAt: str("forfeited_at"),
      discountPaymentsTotal: asCount(row.discount_payments_total),
      discountPaymentsRemaining: asCount(row.discount_payments_remaining),
      discountEndsAt: str("discount_ends_at"),
      discountLastPaymentAt: str("discount_last_payment_at"),
      nextPaymentAt: str("next_payment_at"),
      nextPaymentAmount: asAmount(row.next_payment_amount as number | string | null),
      referralMonthsEarned: asCount(row.referral_months_earned) ?? 0,
      referralMonthsPending: asCount(row.referral_months_pending) ?? 0,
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

/**
 * Whether billing is live on this project (billing_live(), migration 90).
 * Readable signed out: the signup form asks for a friend's invite code only
 * once it is. False when it can't be read -- the field is optional, and
 * no code is ever recorded before launch anyway.
 */
export async function getBillingLive(): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("billing_live");
  if (error) {
    console.error("[billing] billing_live failed:", error.message);
    return false;
  }
  return data === true;
}
