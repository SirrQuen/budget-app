"use client";

import { useEffect, useState } from "react";
import { DayNightMark } from "@/components/DayNightMark";
import { SceneBanner } from "@/components/SceneBanner";
import { useToday } from "@/components/TodayProvider";
import { Visitor } from "@/components/Visitor";
import { hummingbirdVisits } from "@/lib/founding";
import { markStateAt, msUntilNextMarkBoundary, type MarkState, type Season, type TimeBand } from "@/lib/timeOfDay";
import { visitorFor } from "@/lib/visitors";
import { YourSorrelLink } from "./YourSorrelLink";

// The dashboard's own banner: the scene, the greeting, "Your Sorrel", and the
// roselle on the near hill with the visitor perched on it. useToday() so a tab
// left open past midnight moves its date (and the visitor's stamp) on.
//
// The visitor is the band's -- or, for a Founding 50 member on the weekday
// they joined, the hummingbird, while the roselle is open (7:00-16:59,
// lib/founding.ts). The roselle's hours aren't the bands', so this keeps
// its own timer to the next 7:00 or 19:00 (the same as DayNightMark's) and
// the visitor is keyed on who it is: at 7:00 a songbird gives way to the
// hummingbird without a reload.
export function DashboardBanner({
  timeZone,
  band,
  greetings,
  season,
  plantState,
  foundingWeekday = null,
}: {
  timeZone: string | null;
  band: TimeBand;
  greetings: Record<TimeBand, string>;
  season: Season;
  plantState: MarkState;
  /** A Founding 50 member's weekday (0 Sunday), the day they joined; null for everyone else. */
  foundingWeekday?: number | null;
}) {
  const today = useToday();
  const [mark, setMark] = useState<MarkState>(plantState);

  useEffect(() => {
    if (foundingWeekday === null) return;
    let timer: ReturnType<typeof setTimeout>;
    const arm = () => {
      timer = setTimeout(() => {
        setMark(markStateAt(timeZone, new Date()));
        arm();
      }, msUntilNextMarkBoundary(timeZone, new Date()));
    };
    arm();
    return () => clearTimeout(timer);
  }, [timeZone, foundingWeekday]);

  return (
    <SceneBanner
      timeZone={timeZone}
      initialBand={band}
      greetings={greetings}
      today={today}
      pill={<YourSorrelLink season={season} />}
      perch={(live) => {
        const kind = visitorFor(live, hummingbirdVisits(foundingWeekday, today, live, mark));
        return (
          <>
            <DayNightMark timeZone={timeZone} initialState={plantState} />
            {/* A new band, or a new visitor, is a new arrival. */}
            <Visitor key={`${live}:${kind}`} band={live} today={today} kind={kind} />
          </>
        );
      }}
    />
  );
}
