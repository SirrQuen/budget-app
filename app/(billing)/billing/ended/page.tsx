import Link from "next/link";
import { requireUser } from "@/lib/auth/dal";
import { getBillingStatus } from "@/lib/db/billing";
import { getAccountDeletionSummary } from "@/lib/db/profile";
import { getTimeZone } from "@/lib/db/settings";
import type { Metadata } from "next";
import { ENROLL_PATH, EXPORT_PATH, deletionWithSubscriptionText, endedHeading, formatCalendarDate } from "@/lib/billing";
import { buttonClass } from "@/components/ui/Button";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { DeleteAccountSection } from "@/app/(app)/settings/DeleteAccountSection";

// The tab says what the heading says (getBillingStatus is cached per request).
export async function generateMetadata(): Promise<Metadata> {
  const status = await getBillingStatus();
  return { title: `${endedHeading(status.data).replace(/\.$/, "")} · Sorrel` };
}

// "Your subscription has ended" (docs/Payments.md section 7): the only page
// an ended account reaches. Choose a plan, download the data, or delete the
// account -- the same export and the same deletion as Settings. The proxy
// sends everyone else away from here.
export default async function EndedPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser();
  const exportFailed = (await searchParams).export === "failed";
  const [status, summary, timeZone] = await Promise.all([
    getBillingStatus(),
    getAccountDeletionSummary(),
    getTimeZone(),
  ]);

  const keptUntil = status.data?.deletionOn ? formatCalendarDate(status.data.deletionOn) : null;

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="text-2xl font-semibold text-ink">
          {endedHeading(status.data)}
        </h1>
        <p className="mt-3 text-sm text-ink-secondary">
          {keptUntil
            ? `Everything you added is still here, kept until ${keptUntil}. We'll email you before then.`
            : "Everything you added is still here. We'll email you before we delete anything."}
        </p>
      </div>

      {exportFailed ? (
        <ErrorMessage
          severity="critical"
          message="We couldn't make your export just now. Your data is fine. Try the button again."
        />
      ) : null}

      <div className="flex flex-wrap gap-3">
        <Link href={ENROLL_PATH} className={buttonClass("primary")}>
          Choose a plan
        </Link>
        {/* A plain link: the export is a GET that only reads. */}
        <a href={`${EXPORT_PATH}?from=ended`} className={buttonClass("secondary")}>
          Download my data
        </a>
      </div>

      <DeleteAccountSection
        summary={summary.data}
        subscriptionNotice={deletionWithSubscriptionText(status.data, timeZone)}
      />
    </div>
  );
}
