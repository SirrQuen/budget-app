"use client";

import { useEffect, useRef } from "react";
import { useToday } from "@/components/TodayProvider";
import { recordDayOpenedAction } from "@/lib/actions/founding";

// "Opened Sorrel today" (migration 84, user_activity_days). The
// TodayProvider pattern: an effect, after the page is on screen, never a
// render. Once per day per mount -- a tab left open past midnight records
// the new day when useToday() moves on. The database keeps one row per day
// whatever happens here, and takes the day from its own clock in the user's
// zone, so a repeat or a stale tab can't add or invent one. Mounted by
// AppShell, so only signed-in pages run it.
export function DayOpened() {
  const today = useToday();
  const recorded = useRef<string | null>(null);

  useEffect(() => {
    if (recorded.current === today) return;
    recorded.current = today;
    // A failed record (offline, deploy mid-flight) waits for the next load.
    recordDayOpenedAction().catch((error: unknown) => {
      console.warn("[activity] couldn't record today; retrying next load:", error);
    });
  }, [today]);

  return null;
}
