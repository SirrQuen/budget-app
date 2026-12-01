import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  PROGRAMME_START,
  QUALIFYING_DAYS,
  foundingCard,
  hummingbirdVisits,
  progressDays,
  surveyLineVisible,
  surveyOpensOn,
  weekdayOf,
  type FoundingStatus,
} from "./founding";
import { markStateForHour, timeBand, wallClockInZone } from "./timeOfDay";

// ---------------------------------------------------------------------
// Parity: one programme start, stated twice. SQL can't import TypeScript,
// so this reads founding_programme_start() out of migration 84.
// ---------------------------------------------------------------------
const MIGRATIONS = join(process.cwd(), "supabase", "migrations");
const file = readdirSync(MIGRATIONS).find((f) => /_84_founding_50\.sql$/.test(f));
const sql = file ? readFileSync(join(MIGRATIONS, file), "utf8") : "";

test("PROGRAMME_START is founding_programme_start()'s date", () => {
  const m = /create function public\.founding_programme_start\(\)[\s\S]*?select date '(\d{4}-\d{2}-\d{2})'/.exec(sql);
  assert.ok(m, "founding_programme_start() not found in migration 84");
  assert.equal(m[1], PROGRAMME_START);
});

test("the SQL window is 21 days and the bar is 10, as here", () => {
  // day 21 = start + 20, in the survey's gate and the status; days counted between start and start + 20.
  assert.match(sql, /current_date < v_start \+ 20/);
  assert.match(sql, /d\.day between p_start and p_start \+ 20/);
  assert.match(sql, /v_qualified := v_days >= 10;/);
  assert.equal(QUALIFYING_DAYS, 10);
  assert.equal(surveyOpensOn("2026-12-08"), "2026-12-28");
});

// ---------------------------------------------------------------------
// The card
// ---------------------------------------------------------------------
const BASE: FoundingStatus = {
  place: null,
  earnedAt: null,
  windowStart: "2026-12-08",
  surveyOpensOn: "2026-12-28",
  daysOpened: 6,
  surveyAnswered: false,
  placesLeft: 40,
  joinedWeekday: 2,
  inviteCode: "ROSELLE-7KQ2",
};

test("a member sees their place and the day it was earned", () => {
  const card = foundingCard({ ...BASE, place: 12, earnedAt: "2026-12-28T15:00:00Z", surveyAnswered: true }, "2027-01-02", "2026-12-28");
  assert.deepEqual(card, { kind: "member", place: 12, earnedOn: "2026-12-28" });
});

test("a tester in the window sees their progress", () => {
  assert.deepEqual(foundingCard(BASE, "2026-12-15", null), {
    kind: "progress",
    daysOpened: 6,
    surveyOpensOn: "2026-12-28",
    surveyOpen: false,
  });
});

test("on day 21 the survey is open", () => {
  const card = foundingCard({ ...BASE, daysOpened: 11 }, "2026-12-28", null);
  assert.equal(card?.kind, "progress");
  assert.equal(card?.kind === "progress" && card.surveyOpen, true);
});

test("a window that ran out short shows nothing -- never a count of missed days", () => {
  assert.equal(foundingCard({ ...BASE, daysOpened: 6 }, "2026-12-29", null), null);
});

test("ten days reached: still shown after day 21 until the survey is answered", () => {
  assert.equal(foundingCard({ ...BASE, daysOpened: 10 }, "2027-01-10", null)?.kind, "progress");
  assert.equal(foundingCard({ ...BASE, daysOpened: 10, surveyAnswered: true }, "2027-01-10", null), null);
});

test("no places left: no progress line", () => {
  assert.equal(foundingCard({ ...BASE, placesLeft: 0 }, "2026-12-15", null), null);
});

test("no status (unreadable): no card", () => {
  assert.equal(foundingCard(null, "2026-12-15", null), null);
});

test("the progress words", () => {
  assert.equal(progressDays(0), "0 of 10 days so far");
  assert.equal(progressDays(6), "6 of 10 days so far");
  assert.equal(progressDays(10), "10 days in");
  assert.equal(progressDays(14), "14 days in");
});

test("the survey line: from day 21 until answered, for qualifiers and everyone else alike", () => {
  assert.equal(surveyLineVisible(BASE, "2026-12-27"), false);
  assert.equal(surveyLineVisible(BASE, "2026-12-28"), true);
  assert.equal(surveyLineVisible({ ...BASE, daysOpened: 2 }, "2027-02-01"), true);
  assert.equal(surveyLineVisible({ ...BASE, surveyAnswered: true }, "2026-12-28"), false);
  assert.equal(surveyLineVisible(null, "2026-12-28"), false);
});

// ---------------------------------------------------------------------
// The hummingbird
// ---------------------------------------------------------------------
test("weekdayOf reads the calendar day, never a UTC instant", () => {
  assert.equal(weekdayOf("2026-12-01"), 2); // a Tuesday
  assert.equal(weekdayOf("2026-12-06"), 0); // a Sunday
});

test("it visits a member on their weekday, morning or afternoon, while the roselle is open", () => {
  const tue = "2026-12-01";
  assert.equal(hummingbirdVisits(2, tue, "morning", "open"), true);
  assert.equal(hummingbirdVisits(2, tue, "afternoon", "open"), true);
  // Not a member, another weekday, the evening or night, the roselle folded.
  assert.equal(hummingbirdVisits(null, tue, "morning", "open"), false);
  assert.equal(hummingbirdVisits(3, tue, "morning", "open"), false);
  assert.equal(hummingbirdVisits(2, tue, "evening", "open"), false);
  assert.equal(hummingbirdVisits(2, tue, "night", "folded"), false);
  assert.equal(hummingbirdVisits(2, tue, "morning", "folded"), false);
});

test("its hours are 7:00-16:59 in the user's zone, at every boundary, in two zones", () => {
  const at = (zone: string, iso: string) => {
    const { hour } = wallClockInZone(zone, new Date(iso));
    return hummingbirdVisits(2, "2026-12-01", timeBand(hour), markStateForHour(hour));
  };
  // America/New_York is UTC-5 in December.
  assert.equal(at("America/New_York", "2026-12-01T11:59:00Z"), false); // 6:59
  assert.equal(at("America/New_York", "2026-12-01T12:00:00Z"), true); // 7:00
  assert.equal(at("America/New_York", "2026-12-01T21:59:00Z"), true); // 16:59
  assert.equal(at("America/New_York", "2026-12-01T22:00:00Z"), false); // 17:00, evening though open
  // Asia/Tokyo is UTC+9.
  assert.equal(at("Asia/Tokyo", "2026-11-30T21:59:00Z"), false); // 6:59
  assert.equal(at("Asia/Tokyo", "2026-11-30T22:00:00Z"), true); // 7:00
  assert.equal(at("Asia/Tokyo", "2026-12-01T07:59:00Z"), true); // 16:59
  assert.equal(at("Asia/Tokyo", "2026-12-01T08:00:00Z"), false); // 17:00
});
