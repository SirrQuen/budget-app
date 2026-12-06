import Link from "next/link";
import { requireUser } from "@/lib/auth/dal";
import { getBillingStatus } from "@/lib/db/billing";
import { getTimeZone } from "@/lib/db/settings";
import { PLANS, cancelLine, consentWording, isLiveSubscription, payLines, type Plan } from "@/lib/billing";
import { BillingUnavailableError, previewPlan, trialEligible } from "@/lib/stripe";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { buttonClass } from "@/components/ui/Button";
import { EnrollForm, type EnrollOption } from "./EnrollForm";

export const metadata = { title: "Choose a plan · Sorrel" };

// Choose a plan (docs/Payments.md section 4, regular users). Every amount
// is Stripe's own preview; the date of the first charge is the trial's end
// (ruling 5). Reads only: Stripe previews create nothing.
export default async function EnrollPage() {
  const user = await requireUser();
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

  let options: EnrollOption[];
  try {
    const trial = user.email ? await trialEligible(user.email) : false;
    const previews = await Promise.all(
      PLANS.map((plan: Plan) => previewPlan(plan, { customerId: status.stripeCustomerId, trial })),
    );
    options = previews.map((preview) => ({
      plan: preview.plan,
      amountCents: preview.amountCents,
      lines: payLines(preview, timeZone),
      cancelLine: cancelLine(preview, timeZone),
      wording: consentWording(preview, timeZone),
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
      <EnrollForm options={options} />
    </>
  );
}
