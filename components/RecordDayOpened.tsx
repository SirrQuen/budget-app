"use client";

import { useEffect, useRef } from "react";
import { foundingLive } from "@/lib/founding";

// The effect behind components/DayOpened.tsx, with the day and the write
// passed in so it can be tested without a server (components/
// RecordDayOpened.test.tsx). After the page is on screen, never a render;
// once per day per mount; nothing at all before the Founding 50 starts
// (foundingLive, lib/founding.ts) -- a tab left open across that midnight
// starts recording when `today` moves on to the day.
export function RecordDayOpened({ today, record }: { today: string; record: () => Promise<void> }) {
  const recorded = useRef<string | null>(null);

  useEffect(() => {
    if (!foundingLive(today)) return;
    if (recorded.current === today) return;
    recorded.current = today;
    // A failed record (offline, deploy mid-flight) waits for the next load.
    record().catch((error: unknown) => {
      console.warn("[activity] couldn't record today; retrying next load:", error);
    });
  }, [today, record]);

  return null;
}
