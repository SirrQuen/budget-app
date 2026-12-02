"use client";

import { useToday } from "@/components/TodayProvider";
import { RecordDayOpened } from "@/components/RecordDayOpened";
import { recordDayOpenedAction } from "@/lib/actions/founding";

// "Opened Sorrel today" (migration 84, user_activity_days). The
// TodayProvider pattern: an effect, after the page is on screen, never a
// render (components/RecordDayOpened.tsx). The database keeps one row per
// day whatever happens here, and takes the day from its own clock in the
// user's zone, so a repeat or a stale tab can't add or invent one; before
// the programme starts it keeps none, as this keeps from asking. Mounted
// by AppShell, so only signed-in pages run it.
export function DayOpened() {
  return <RecordDayOpened today={useToday()} record={recordDayOpenedAction} />;
}
