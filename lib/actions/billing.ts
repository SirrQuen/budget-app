"use server";

import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth/dal";
import { getBillingStatus, recordCheckoutConsent } from "@/lib/db/billing";
import { getTimeZone } from "@/lib/db/settings";
import {
  CONSENT_WORDING_VERSION,
  ENROLL_PATH,
  PLANS,
  TRIAL_USED_LINE,
  consentWording,
  isLiveSubscription,
  parseStart,
  payLines,
  type Plan,
} from "@/lib/billing";
import { forgetAskedStart } from "@/lib/billingStart";
import { BillingUnavailableError, previewPlan, priceFor, stripe, trialEligible } from "@/lib/stripe";

export type CheckoutState = { error?: string } | undefined;

const STRIPE_DOWN =
  "We couldn't reach our payment provider just now. Nothing was charged. Try again in a moment.";

function siteUrl(): string {
  const url = process.env.SITE_URL;
  if (!url) throw new Error("SITE_URL is not set");
  return url.replace(/\/$/, "");
}

/**
 * "Continue to secure payment" on /billing/enroll (Payments.md section 4).
 * Subscription-mode Checkout, card required, the Terms of Service checkbox
 * required, and the start the person chose (section 12): a 14-day trial,
 * only for someone who has never subscribed (ruling 8), or paying today.
 * client_reference_id and the subscription's metadata carry the user id,
 * set HERE, on the server -- never by email matching. The consent is
 * recorded before the person is sent to Stripe (ruling 4).
 */
export async function startCheckoutAction(_prev: CheckoutState, formData: FormData): Promise<CheckoutState> {
  const user = await getUser();
  if (!user) redirect("/login");

  const plan = String(formData.get("plan") ?? "") as Plan;
  if (!PLANS.includes(plan)) {
    return { error: "Choose monthly or annual." };
  }
  // The checkbox starts unticked; the button is disabled until it's ticked.
  // Checked again here: a Server Action is a public endpoint.
  const start = parseStart(formData.get("start"));
  if (!start) {
    return { error: "Choose a free trial or subscribing now." };
  }
  if (formData.get("consent") !== "on") {
    return { error: "Tick the box to agree before you continue." };
  }
  const wordingShown = String(formData.get("wording") ?? "");

  const statusResult = await getBillingStatus();
  const status = statusResult.data;
  if (!status) return { error: statusResult.error ?? "We couldn't load your plan." };
  if (status.state === "beta") {
    return { error: "Subscriptions aren't open yet. Sorrel stays free until then." };
  }
  if (status.state === "subscribed" || isLiveSubscription(status.status)) {
    return { error: "You already have a subscription. You can manage it in Settings → Billing." };
  }
  if (!user.email) {
    return { error: "Your account has no email address, which Stripe needs for receipts." };
  }

  const timeZone = await getTimeZone();
  const customerId = status.stripeCustomerId;

  let url: string;
  try {
    // The trial is the person's choice (section 12), and only theirs to
    // make once: a used trial -- or an earlier "Subscribe now" -- refuses
    // it here too, since the page may be older than that subscription.
    if (start === "trial" && !(await trialEligible(user.email))) {
      return { error: `${TRIAL_USED_LINE} Check the figures and agree again.` };
    }
    const trial = start === "trial";
    const preview = await previewPlan(plan, { customerId, trial });
    const wording = consentWording(preview, timeZone);
    // The figures moved since the page was drawn (a price change, or the
    // date rolled over): what they agreed to isn't what they'd be charged.
    if (wording !== wordingShown) {
      return { error: "The figures changed while this page was open. Check them and agree again." };
    }

    const price = await priceFor(plan);
    const site = siteUrl();
    const session = await stripe().checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price: price.id, quantity: 1 }],
      client_reference_id: user.id,
      ...(customerId ? { customer: customerId } : { customer_email: user.email }),
      payment_method_collection: "always",
      consent_collection: { terms_of_service: "required" },
      subscription_data: {
        metadata: { userid: user.id },
        ...(trial
          ? {
              // Whole days, counted from when the subscription is created.
              // An exact trial_end computed at preview time leaves a few
              // seconds under 14 days by the time Checkout renders, and
              // Stripe shows "13 days free" beside our "14 free days"
              // (seen 2026-12-05). This way the first charge is never
              // earlier than the day the screen named -- at most a day
              // later, if Checkout is finished after midnight.
              trial_period_days: preview.trialDays,
              trial_settings: { end_behavior: { missing_payment_method: "cancel" } },
            }
          : {}),
      },
      metadata: { userid: user.id },
      success_url: `${site}/billing/welcome?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${site}${ENROLL_PATH}`,
    });
    if (!session.url) throw new Error("Checkout Session has no URL");

    const consent = await recordCheckoutConsent({
      checkoutSessionId: session.id,
      plan,
      wordingVersion: CONSENT_WORDING_VERSION,
      wording,
      shown: {
        amount_cents: preview.amountCents,
        first_charge_at: new Date(preview.firstChargeAt * 1000).toISOString(),
        trial_days: preview.trialDays,
        start,
        time_zone: timeZone,
        lines: payLines(preview, timeZone),
      },
    });
    if (consent.error) {
      // No record of consent, no checkout.
      await stripe().checkout.sessions.expire(session.id).catch(() => undefined);
      return { error: "We couldn't save your agreement just now. Nothing was charged. Try again in a moment." };
    }
    url = session.url;
  } catch (error) {
    console.error("[billing] checkout failed:", (error as Error).message);
    if (error instanceof BillingUnavailableError) {
      return { error: "Plans aren't available just now. Nothing was charged. Try again later." };
    }
    return { error: STRIPE_DOWN };
  }

  // A link's preselection has done its job once Checkout opens.
  await forgetAskedStart();

  // Outside the try: redirect() throws NEXT_REDIRECT.
  redirect(url);
}

export type PortalState = { error?: string } | undefined;

/** "Manage billing" and "Cancel subscription instead": Stripe's customer portal. */
export async function openPortalAction(): Promise<PortalState> {
  const statusResult = await getBillingStatus();
  if (!statusResult.data) return { error: statusResult.error ?? "We couldn't load your plan." };
  const customer = statusResult.data.stripeCustomerId;
  if (!customer) {
    return { error: "There's no subscription to manage yet." };
  }
  let url: string;
  try {
    const session = await stripe().billingPortal.sessions.create({
      customer,
      return_url: `${siteUrl()}/settings#billing`,
    });
    url = session.url;
  } catch (error) {
    console.error("[billing] portal failed:", (error as Error).message);
    return { error: "We couldn't open billing just now. Try again in a moment." };
  }
  redirect(url);
}
