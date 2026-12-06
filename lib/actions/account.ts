"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { deleteOwnAccount } from "@/lib/db/profile";
import { getBillingStatus } from "@/lib/db/billing";
import { stripe } from "@/lib/stripe";

export type DeleteAccountState = { error?: string } | undefined;

// The typed confirmation the UI enforces. Checked again here: a Server
// Action is a public endpoint, so the client-side gate is UX, not security.
const CONFIRM_PHRASE = "DELETE";

// Statuses Stripe can still charge, or retry, from.
const CANCELLABLE = new Set(["trialing", "active", "past_due", "unpaid", "incomplete", "paused"]);

/**
 * Before any data goes (docs/Payments.md section 7, ruling 9): every
 * subscription the customer still has is cancelled IMMEDIATELY -- no
 * proration, no refund, no final invoice -- then every open invoice is
 * voided, so Stripe's retries stop. A deleted person is never charged or
 * chased again. Stripe is asked directly rather than Sorrel's copy, so a
 * subscription the webhook hasn't reported yet is caught too.
 *
 * Throws if any step fails: the caller then deletes nothing.
 */
async function endStripeBilling(customerId: string): Promise<void> {
  const subs = await stripe().subscriptions.list({ customer: customerId, status: "all", limit: 100 });
  for (const sub of subs.data) {
    if (!CANCELLABLE.has(sub.status)) continue;
    await stripe().subscriptions.cancel(sub.id, { invoice_now: false, prorate: false });
  }
  for await (const invoice of stripe().invoices.list({ customer: customerId, status: "open", limit: 100 })) {
    await stripe().invoices.voidInvoice(invoice.id);
  }
}

export async function deleteAccountAction(
  _prevState: DeleteAccountState,
  formData: FormData,
): Promise<DeleteAccountState> {
  const confirmation = String(formData.get("confirmation") ?? "").trim();

  if (confirmation !== CONFIRM_PHRASE) {
    return { error: `Type ${CONFIRM_PHRASE} to confirm.` };
  }

  // Which Stripe customer, if any. A failed read stops here: deleting
  // without knowing whether a subscription is running could leave one
  // charging a person who no longer exists.
  const billingResult = await getBillingStatus();
  const billing = billingResult.data;
  if (!billing) {
    return {
      error: "We couldn't check your subscription just now. Nothing was removed — please try again.",
    };
  }

  if (billing.stripeCustomerId) {
    try {
      await endStripeBilling(billing.stripeCustomerId);
    } catch (error) {
      console.error("[account] Stripe cancel before deletion failed:", (error as Error).message);
      return {
        error:
          "We couldn't cancel your subscription with our payment provider, so nothing was deleted. Please try again in a moment.",
      };
    }
  }

  const result = await deleteOwnAccount();

  if (result.error) {
    return {
      error:
        billing.stripeCustomerId
          ? "Your subscription is cancelled, but we couldn't delete your account just now. Nothing else was removed — please try again."
          : "We couldn't delete your account just now. Nothing was removed — please try again.",
    };
  }

  // The auth.users row (and its sessions) are gone; the JWT in the cookie is
  // now orphaned. Clear it locally rather than calling the server endpoint,
  // which would just 401.
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });

  // Every authenticated route's cached render assumed a signed-in user.
  revalidatePath("/", "layout");

  // redirect() throws NEXT_REDIRECT -- must be outside any try/catch.
  redirect("/account-deleted");
}
