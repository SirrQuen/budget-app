"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { syncTimeZoneAction } from "@/lib/actions/settings";

// The billing pages (choose a plan, "You're all set", ended) name days the
// person agrees to and is charged on. They render outside the app shell,
// so TodayProvider never reports the browser's zone there, and a new
// account's settings.timezone is still null -- UTC. Seen on sorrel-dev
// 2026-12-05: a trial ending on the evening of December 19 in New York
// was shown, and agreed to, as "December 20".
//
// So nothing is shown until the stored zone is the browser's: the zone is
// reported (report_time_zone(), migration 86 -- the one write allowed
// without access), the page refreshes with it, then the page appears. A
// report that fails shows the page anyway, on the stored zone, rather
// than leave the person stuck.
export function BillingTimeZone({
  timeZone,
  children,
}: {
  /** settings.timezone, or null when it hasn't been reported yet (UTC). */
  timeZone: string | null;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [browserZone, setBrowserZone] = useState<string | null>(null);
  const [reportSettled, setReportSettled] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const reported = useRef(false);

  useEffect(() => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the browser's zone is only knowable after mount
    setBrowserZone(zone);
    if (zone === (timeZone ?? "UTC") || reported.current) {
      return;
    }
    reported.current = true;
    syncTimeZoneAction(zone)
      .catch((error: unknown) => {
        console.warn(`[timezone] couldn't report ${zone} on a billing page:`, error);
      })
      .finally(() => {
        setReportSettled(true);
        startRefresh(() => router.refresh());
      });
  }, [timeZone, router]);

  const matches = browserZone !== null && browserZone === (timeZone ?? "UTC");
  const gaveUp = reportSettled && !refreshing;

  if (matches || gaveUp) {
    return <>{children}</>;
  }

  return (
    <p className="text-sm text-ink-secondary" role="status" aria-live="polite">
      One moment&hellip;
    </p>
  );
}
