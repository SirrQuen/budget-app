import "server-only";
import type Stripe from "stripe";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { centsToDollarsString } from "@/lib/billing";
import { amountCentsOf, idOf, periodEnd, planOf, stripe } from "@/lib/stripe";

// How Sorrel learns what happened (docs/Payments.md section 6).
//
// - Verifies Stripe's signature on the raw body with STRIPE_WEBHOOK_SECRET;
//   anything unsigned or forged is refused (400).
// - Records each event id first (billing_begin_event): one already
//   processed is acknowledged and skipped, so Stripe's retries are harmless.
// - Does the work in the same request, and only through the SECURITY
//   DEFINER billing_* functions (migration 85).
//
// SUPABASE_SECRET_KEY is used HERE AND NOWHERE ELSE (ruling 1, the one
// exception to "never use the service role key in application code"). It
// can only execute billing_* functions: service_role holds no privilege on
// any billing table. Server-only: no NEXT_PUBLIC_ prefix, and this file
// imports "server-only".
//
// Excluded from the proxy's matcher (proxy.ts): Stripe has no session, and
// a redirect to /login would lose the event.

type Admin = ReturnType<typeof admin>;

function admin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("SUPABASE_SECRET_KEY is not set");
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function iso(seconds: number | null | undefined): string | null {
  return typeof seconds === "number" ? new Date(seconds * 1000).toISOString() : null;
}

// Generated RPC types widen nullable arguments to non-null; the functions
// take SQL NULL for every timestamp that's absent.
type SyncArgs = Database["public"]["Functions"]["billing_sync_subscription"]["Args"];

async function rpc(promise: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<string> {
  const { data, error } = await promise;
  if (error) throw new Error(error.message);
  return data === null || data === undefined ? "" : String(data);
}

async function syncSubscription(db: Admin, sub: Stripe.Subscription, eventCreated: number): Promise<string> {
  const metaUser = sub.metadata?.userid;
  const args = {
    p_userid: metaUser && UUID.test(metaUser) ? metaUser : null,
    p_customer_id: idOf(sub.customer),
    p_subscription_id: sub.id,
    p_status: sub.status,
    p_plan: planOf(sub),
    p_amount: centsToDollarsString(amountCentsOf(sub)),
    p_trial_end: iso(sub.trial_end),
    p_current_period_end: iso(periodEnd(sub)),
    p_cancel_at_period_end: sub.cancel_at_period_end,
    p_cancel_at: iso(sub.cancel_at),
    p_canceled_at: iso(sub.canceled_at),
    p_ended_at: iso(sub.ended_at),
    p_event_created: iso(eventCreated),
  } as unknown as SyncArgs;
  return rpc(db.rpc("billing_sync_subscription", args));
}

function invoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
  return idOf(invoice.parent?.subscription_details?.subscription ?? null);
}

async function handle(db: Admin, event: Stripe.Event): Promise<string> {
  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object;
      if (session.mode !== "subscription") return "ignored: not a subscription checkout";
      const userid = session.client_reference_id;
      const customer = idOf(session.customer);
      if (!userid || !UUID.test(userid) || !customer) return "ignored: no user or customer";
      const linked = await rpc(db.rpc("billing_link_customer", { p_userid: userid, p_customer_id: customer }));
      if (linked === "no_user") return "no_user";
      const subId = idOf(session.subscription);
      if (!subId) return linked;
      // The subscription as it stands now, so the account has access the
      // moment they land on "You're all set", whatever order events arrive.
      const sub = await stripe().subscriptions.retrieve(subId);
      return `${linked}; ${await syncSubscription(db, sub, event.created)}`;
    }

    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.trial_will_end":
      return syncSubscription(db, event.data.object, event.created);

    case "invoice.paid":
    case "invoice.payment_failed": {
      const invoice = event.data.object;
      const subId = invoiceSubscriptionId(invoice);
      if (!subId) return "ignored: not a subscription invoice";
      // A failure also records which payment was missed: the invoice's
      // amount due (exact dollars, never a float) and when it was raised
      // (migration 89), for "Your $6.99 payment on January 19 didn't go
      // through" in Settings.
      return rpc(
        db.rpc("billing_invoice_event", {
          p_subscription_id: subId,
          p_paid: event.type === "invoice.paid",
          p_event_created: iso(event.created)!,
          p_amount_due: centsToDollarsString(invoice.amount_due) as unknown as number,
          p_invoice_created: iso(invoice.created)!,
        }),
      );
    }

    // Stripe sends the annual renewal reminder (section 2, step 10).
    case "invoice.upcoming":
      return "ignored: Stripe sends renewal reminders";

    case "charge.dispute.created": {
      const dispute = event.data.object;
      return rpc(
        db.rpc("billing_dispute_alert", {
          p_dispute_id: dispute.id,
          p_amount: centsToDollarsString(dispute.amount) as unknown as number,
        }),
      );
    }

    default:
      return `ignored: ${event.type}`;
  }
}

export async function POST(request: Request): Promise<Response> {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    console.error("[stripe:webhook] STRIPE_WEBHOOK_SECRET is not set");
    return new Response("Not configured", { status: 500 });
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return new Response("Missing signature", { status: 400 });
  }

  // The raw body, byte for byte: the signature is over it.
  const body = await request.text();
  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(body, signature, secret);
  } catch {
    return new Response("Invalid signature", { status: 400 });
  }

  let db: Admin;
  try {
    db = admin();
  } catch (error) {
    console.error("[stripe:webhook] no database client:", (error as Error).message);
    return new Response("Not configured", { status: 500 });
  }

  try {
    const claim = await rpc(
      db.rpc("billing_begin_event", { p_id: event.id, p_type: event.type, p_created: iso(event.created)! }),
    );
    if (claim === "done") {
      return Response.json({ received: true, duplicate: true });
    }
    const outcome = await handle(db, event);
    await rpc(db.rpc("billing_finish_event", { p_id: event.id, p_outcome: outcome }));
    return Response.json({ received: true, outcome });
  } catch (error) {
    // Not finished: Stripe retries, and the retry does it again (every
    // write is idempotent). Ids and types only in the log.
    console.error(`[stripe:webhook] ${event.type} ${event.id} failed:`, (error as Error).message);
    return new Response("Failed", { status: 500 });
  }
}
