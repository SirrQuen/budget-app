import Link from "next/link";
import { requireUser } from "@/lib/auth/dal";
import { getBillingStatus } from "@/lib/db/billing";
import { getTimeZone } from "@/lib/db/settings";
import {
  PLANS,
  STARTS,
  cancelLine,
  chooseStart,
  consentWording,
  foundingCancelLine,
  foundingClosedLine,
  foundingConsentWording,
  foundingOfferOpen,
  foundingPayLines,
  isLiveSubscription,
  parseStart,
  payLines,
  startSummary,
  withStart,
  type Plan,
  type Start,
} from "@/lib/billing";
import { getAskedStart } from "@/lib/billingStart";
import { BillingUnavailableError, previewFounding, previewPlan, trialEligible } from "@/lib/stripe";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { buttonClass } from "@/components/ui/Button";
import { EnrollForm, type EnrollOption } from "./EnrollForm";
import { FoundingEnrollForm, type FoundingOption } from "./FoundingEnrollForm";

export const metadata = { title: "Choose a plan · Sorrel" };

// Choose a plan (docs/Payments.md section 4, regular users), and how to
// start: the free trial or paying today (section 12). Every amount is
// Stripe's own preview; the date of the first charge is the trial's end, or
// today (ruling 5). Reads only: Stripe previews create nothing, and the
// cookie is read, never set. ?start= on this page (a marketing link to a
// signed-in person) wins over the one carried through signup.
export default async function EnrollPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const asked = parseStart((await searchParams).start) ?? (await getAskedStart());
  const [statusResult, timeZone] = await Promise.all([getBillingStatus(), getTimeZone()]);
  const status = statusResult.data;
  if (!status) {
    return <ErrorMessage severity="critical" message={statusResult.error ?? "We couldn't load your plan."} />;
  }

  if (status.state === "beta") {
    return (
      <>
        <h1 className="text-2xl font-semibold text-ink">Subscriptions aren&rsquo;t open yet</h1>
        <p className="mt-3 text-sm text-ink-secondary">Sorrel stays free for you until then.</p>
        <Link href="/dashboard" className={buttonClass("primary", "mt-6")}>
          Back to Sorrel
        </Link>
      </>
    );
  }

  if (status.state === "subscribed" || isLiveSubscription(status.status)) {
    return (
      <>
        <h1 className="text-2xl font-semibold text-ink">You&rsquo;re subscribed</h1>
        <p className="mt-3 text-sm text-ink-secondary">Your plan and payments are in Settings → Billing.</p>
        <Link href="/settings#billing" className={buttonClass("primary", "mt-6")}>
          Go to Billing
        </Link>
      </>
    );
  }

  // A Founding 50 member inside the claim window (section 3.1): the
  // founding schedule, nothing else to choose but the plan. The offer is
  // THE SQL rule's answer (billing_founding_offer); the action and the
  // webhook check it again.
  if (foundingOfferOpen(status)) {
    let founding: FoundingOption[];
    try {
      const previews = await Promise.all(PLANS.map((plan: Plan) => previewFounding(plan, status.stripeCustomerId)));
      founding = previews.map((p) => ({
        plan: p.plan,
        regularCents: p.regularCents,
        lines: foundingPayLines(p, timeZone),
        cancelLine: foundingCancelLine(p, timeZone),
        wording: foundingConsentWording(p, timeZone),
      }));
    } catch (error) {
      console.error("[billing] founding preview failed:", (error as Error).message);
      return (
        <ErrorMessage
          severity="critical"
          message={
            error instanceof BillingUnavailableError
              ? "Plans aren't available just now. Try again later."
              : "We couldn't reach our payment provider just now. Refresh the page to try again."
          }
        />
      );
    }
    return (
      <>
        <h1 className="text-2xl font-semibold text-ink">Claim your Founding 50 subscription</h1>
        <FoundingEnrollForm options={founding} />
      </>
    );
  }

  let options: EnrollOption[];
  let starts: Start[];
  try {
    const trialAvailable = user.email ? await trialEligible(user.email) : false;
    starts = trialAvailable ? [...STARTS] : ["now"];
    // One Stripe preview per plan, charged now; the trial's figures are
    // the same preview with the first charge TRIAL_DAYS on (withStart).
    const previews = await Promise.all(
      PLANS.map((plan: Plan) => previewPlan(plan, { customerId: status.stripeCustomerId, trial: false })),
    );
    options = previews.map((base) => ({
      plan: base.plan,
      amountCents: base.amountCents,
      starts: Object.fromEntries(
        starts.map((start) => {
          const preview = withStart(base, start);
          return [
            start,
            {
              summary: startSummary(preview, timeZone),
              lines: payLines(preview, timeZone),
              cancelLine: cancelLine(preview, timeZone),
              wording: consentWording(preview, timeZone),
            },
          ];
        }),
      ) as EnrollOption["starts"],
    }));
  } catch (error) {
    console.error("[billing] enroll preview failed:", (error as Error).message);
    return (
      <ErrorMessage
        severity="critical"
        message={
          error instanceof BillingUnavailableError
            ? "Plans aren't available just now. Try again later."
            : "We couldn't reach our payment provider just now. Refresh the page to try again."
        }
      />
    );
  }

  const heading =
    status.state === "ended"
      ? "Choose a plan to come back to Sorrel"
      : "Choose your Sorrel plan";

  return (
    <>
      <h1 className="text-2xl font-semibold text-ink">{heading}</h1>
      {foundingClosedLine(status, timeZone) ? (
        <p className="mt-3 text-sm text-ink-secondary">{foundingClosedLine(status, timeZone)}</p>
      ) : null}
      <EnrollForm
        options={options}
        starts={starts}
        initialStart={chooseStart(asked, starts.includes("trial"))}
      />
    </>
  );
}
