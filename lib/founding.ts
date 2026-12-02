import { addDaysISO, parseLocalDate } from "@/lib/date";
import type { MarkState, TimeBand } from "@/lib/timeOfDay";

// The Founding 50 (docs/Founding-Gardeners.md, migration 84). Pure: what the
// Your Sorrel card, the dashboard's survey line and the hummingbird show,
// from founding_status()'s one row. The database decides everything that
// counts -- days opened, the window, the place -- and this only reads it.

/**
 * The day the programme started: the deploy date of migration 84's branch.
 * A window starts at greatest(the account's creation day, this). The SAME
 * date as founding_programme_start() in migration 84; lib/founding.test.ts
 * reads it from there. Change both together.
 */
export const PROGRAMME_START = "2026-12-05";

/**
 * THE gate. Before PROGRAMME_START nothing of the Founding 50 exists for
 * anyone: no day recorded, no survey line, no card, no invite code, no
 * hummingbird, no where-you-heard or invite-code question on /beta, and
 * /privacy shows the policy before it. `today` is the viewer's day --
 * getToday() on the server, useToday() in a Client Component: the user's
 * zone when signed in, UTC for a visitor with none, exactly what
 * current_date is in a request (migration 40). The database applies the
 * same rule to its writes against founding_programme_start() (migration 84).
 * Never compare to PROGRAMME_START anywhere else.
 */
export function foundingLive(today: string): boolean {
  return today >= PROGRAMME_START;
}

/** Days in the window, the account's first day (or PROGRAMME_START) included. */
export const WINDOW_DAYS = 21;
/** Days opened, inside the window, that qualify. */
export const QUALIFYING_DAYS = 10;
/** Places in the Founding 50. */
export const FOUNDING_PLACES = 50;

/** founding_status()'s row (migration 84). */
export type FoundingStatus = {
  place: number | null;
  earnedAt: string | null;
  windowStart: string;
  surveyOpensOn: string;
  daysOpened: number;
  surveyAnswered: boolean;
  placesLeft: number;
  /** 0 Sunday .. 6 Saturday: the weekday the account was created, in the user's zone. */
  joinedWeekday: number;
  inviteCode: string;
};

export type FoundingCard =
  | { kind: "member"; place: number; earnedOn: string }
  | { kind: "progress"; daysOpened: number; surveyOpensOn: string; surveyOpen: boolean }
  | null;

/**
 * The Your Sorrel card:
 * - a member: their place and the day it was earned;
 * - a tester who can still qualify (places left, not answered, and either
 *   the window is still running or they already have their 10 days): the
 *   progress line;
 * - anyone else: nothing. A window that ran out short is never shown as a
 *   count of missed days.
 */
export function foundingCard(status: FoundingStatus | null, today: string, earnedOn: string | null): FoundingCard {
  if (!status) return null;
  if (status.place !== null && earnedOn !== null) {
    return { kind: "member", place: status.place, earnedOn };
  }
  if (status.surveyAnswered || status.placesLeft <= 0) return null;
  const windowRunning = today <= status.surveyOpensOn;
  const reached = status.daysOpened >= QUALIFYING_DAYS;
  if (!windowRunning && !reached) return null;
  return {
    kind: "progress",
    daysOpened: status.daysOpened,
    surveyOpensOn: status.surveyOpensOn,
    surveyOpen: today >= status.surveyOpensOn,
  };
}

/** The progress line's first half: "6 of 10 days so far", then "12 days in" once there. */
export function progressDays(daysOpened: number): string {
  if (daysOpened >= QUALIFYING_DAYS) return `${daysOpened} days in`;
  return `${daysOpened} of ${QUALIFYING_DAYS} days so far`;
}

/** The dashboard's survey line shows from day 21 until it's answered. */
export function surveyLineVisible(status: FoundingStatus | null, today: string): boolean {
  return status !== null && !status.surveyAnswered && today >= status.surveyOpensOn;
}

/** The window's last day, from its first: day 21. */
export function surveyOpensOn(windowStart: string): string {
  return addDaysISO(windowStart, WINDOW_DAYS - 1);
}

// --- The hummingbird ----------------------------------------------------------

/** 0 Sunday .. 6 Saturday, for a calendar day "YYYY-MM-DD". */
export function weekdayOf(dateISO: string): number {
  return parseLocalDate(dateISO).getDay();
}

/**
 * Whether the hummingbird visits instead of the usual visitor: a Founding 50
 * member (foundingWeekday not null), on the weekday their account was
 * created, in the morning or afternoon band, while the roselle is open.
 * That is 7:00-16:59 in the user's zone (ruled 2026-12-01): never the
 * evening, never the night.
 */
export function hummingbirdVisits(
  foundingWeekday: number | null,
  today: string,
  band: TimeBand,
  mark: MarkState,
): boolean {
  if (foundingWeekday === null) return false;
  if (band !== "morning" && band !== "afternoon") return false;
  if (mark !== "open") return false;
  return weekdayOf(today) === foundingWeekday;
}
