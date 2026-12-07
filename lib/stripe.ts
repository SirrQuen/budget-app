import "server-only";
import Stripe from "stripe";
import { PRICE_LOOKUP_KEY, TRIAL_DAYS, type Plan, type PlanPreview } from "@/lib/billing";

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
