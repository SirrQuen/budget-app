import Link from "next/link";
import { buttonClass } from "@/components/ui/Button";
import {
  ENROLL_PATH,
  billingLine,
  formatDollarsString,
  formatInstantDate,
  perPeriod,
  type BillingStatus,
} from "@/lib/billing";
import { ManageBillingButton } from "./ManageBillingButton";

const STATUS_LABEL: Record<string, string> = {
  trialing: "Free trial",
  active: "Active",
  past_due: "Active, payment pending",
};

// Settings → Billing (docs/Payments.md section 4): the plan, the next
// payment, and "Manage billing" for Stripe's portal. Founding discount
// payments and referral months arrive with Build B. Hidden while billing
// isn't live. Neutral ink throughout: a failed payment is a line with an
// action, never red (section 8).
export function BillingSection({ status, timeZone }: { status: BillingStatus | null; timeZone: string | null }) {
  if (!status || status.state === "beta") return null;

  const line = billingLine(status, timeZone);
  const subscribed = status.state === "subscribed" && status.plan !== null;
  const nextAt = status.status === "trialing" ? status.trialEnd : status.currentPeriodEnd;
  // While a payment is being retried, the missed payment is what's due:
  // the next period's payment isn't shown (ruled 2026-12-06).
  const failed = line?.kind === "payment_failed" ? line : null;

  return (
    <section
      id="billing"
      aria-labelledby="billing-heading"
      className="scroll-mt-6 rounded-2xl border border-hairline bg-surface p-5"
    >
      <h2 id="billing-heading" className="text-base font-semibold text-ink">
        Billing
      </h2>

      {subscribed ? (
        <dl className="mt-3 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
          <dt className="text-ink-secondary">Plan</dt>
          <dd className="text-ink">
            {status.plan === "annual" ? "Annual" : "Monthly"}
            {status.amount ? ` · ${formatDollarsString(status.amount)} / ${perPeriod(status.plan!)}` : ""}
          </dd>
          <dt className="text-ink-secondary">Status</dt>
          <dd className="text-ink">{STATUS_LABEL[status.status ?? ""] ?? "Active"}</dd>
          {nextAt && !status.cancelScheduled && !failed ? (
            <>
              <dt className="text-ink-secondary">Next payment</dt>
              <dd className="text-ink">
                {status.amount ? `${formatDollarsString(status.amount)} on ` : ""}
                {formatInstantDate(nextAt, timeZone)}
              </dd>
            </>
          ) : null}
        </dl>
      ) : (
        <p className="mt-1 max-w-prose text-sm text-ink-secondary">You don&rsquo;t have a subscription yet.</p>
      )}

      {line ? <p className="mt-3 max-w-prose text-sm text-ink">{line.text}</p> : null}

      <div className="mt-4 flex flex-wrap gap-3">
        {status.stripeCustomerId ? (
          <ManageBillingButton label={failed ? "Update card" : "Manage billing"} />
        ) : null}
        {!subscribed ? (
          <Link href={ENROLL_PATH} className={buttonClass(status.stripeCustomerId ? "secondary" : "primary")}>
            Choose a plan
          </Link>
        ) : null}
      </div>

      {failed ? <p className="mt-3 max-w-prose text-sm text-ink">{failed.after}</p> : null}
    </section>
  );
}
