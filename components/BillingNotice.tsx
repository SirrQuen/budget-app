import Link from "next/link";
import { getBillingStatus } from "@/lib/db/billing";
import { getTimeZone } from "@/lib/db/settings";
import { billingLine } from "@/lib/billing";

const INLINE_LINK =
  "rounded font-medium text-action underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 focus-visible:ring-offset-surface";

// The dashboard's calm billing line (docs/Payments.md sections 4, 7, 8):
// choose a plan by the end of the launch window, a card that didn't go
// through, or a subscription set to end. Neutral ink, no badge, no modal.
// Nothing at all before billing is live, or when the read fails.
export async function BillingNotice() {
  const [status, timeZone] = await Promise.all([getBillingStatus(), getTimeZone()]);
  const line = billingLine(status.data, timeZone);
  if (!line) return null;

  const action =
    line.kind === "launch_window" ? (
      <Link href="/billing/enroll" className={INLINE_LINK}>
        Choose a plan
      </Link>
    ) : (
      <Link href="/settings#billing" className={INLINE_LINK}>
        {line.kind === "payment_failed" ? "Update card" : "Billing"}
      </Link>
    );

  return (
    <p className="rounded-2xl border border-hairline bg-surface px-4 py-3 text-sm text-ink">
      {line.text} {line.kind === "payment_failed" ? `${line.after} ` : null}
      {action}
    </p>
  );
}
