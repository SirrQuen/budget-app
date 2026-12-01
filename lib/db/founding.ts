import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { describeReadError, logDbError } from "@/lib/db/errors";
import type { DbResult } from "@/lib/db/dashboard";
import type { FoundingStatus } from "@/lib/founding";
import { parseSurveyOutcome, type SurveyOutcome, type SurveySubmission } from "@/lib/betaSurvey";

// The Founding 50 (migration 84). Three calls, all through SECURITY DEFINER
// functions scoped to auth.uid():
//   recordDayOpened()     the day's activity row -- from a client effect
//                         (components/DayOpened.tsx), never a render
//   getFoundingStatus()   read-only: Your Sorrel, the survey line, the
//                         hummingbird
//   submitBetaSurvey()    the survey, and the Founding 50 place if earned

/** Today's "opened Sorrel" row. At most one per day; a repeat does nothing. */
export async function recordDayOpened(): Promise<{ ok: boolean }> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("record_day_opened");
  if (error) {
    logDbError("[db:activity] record_day_opened failed:", error);
    return { ok: false };
  }
  return { ok: true };
}

/** founding_status()'s one row; null data when there's no signed-in account. cache()d per request. */
export const getFoundingStatus = cache(async (): Promise<DbResult<FoundingStatus | null>> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("founding_status");
  if (error) return { data: null, error: describeReadError(error, "Founding 50 details") };
  const row = data?.[0];
  if (!row) return { data: null, error: null };
  return {
    data: {
      place: row.place ?? null,
      earnedAt: row.earned_at ?? null,
      windowStart: row.window_start,
      surveyOpensOn: row.survey_opens_on,
      daysOpened: row.days_opened ?? 0,
      surveyAnswered: row.survey_answered === true,
      placesLeft: row.places_left ?? 0,
      joinedWeekday: row.joined_weekday,
      inviteCode: row.invite_code,
    },
    error: null,
  };
});

export type SubmitSurveyResult =
  | { ok: true; outcome: SurveyOutcome }
  | { ok: false; reason: "not-open" | "already-answered" | "failed" };

/** One survey per person; a qualifier takes the next place if one is left. */
export async function submitBetaSurvey(survey: SurveySubmission): Promise<SubmitSurveyResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("submit_beta_survey", {
    p_usefulness: survey.usefulness,
    p_most_used: survey.most_used,
    p_confusing: survey.confusing ?? "",
    p_missing: survey.missing ?? "",
    p_would_pay: survey.would_pay,
  });
  if (error) {
    if (error.code === "P0001" && error.message === "survey_not_open") return { ok: false, reason: "not-open" };
    if (error.code === "P0001" && error.message === "survey_already_answered") {
      return { ok: false, reason: "already-answered" };
    }
    // Logged by code only: a constraint error's detail repeats the typed answers.
    console.error(`[db:survey] submit_beta_survey failed: ${error.code}`);
    return { ok: false, reason: "failed" };
  }
  const outcome = typeof data === "string" ? parseSurveyOutcome(data) : null;
  if (!outcome) {
    console.error(`[db:survey] submit_beta_survey returned an unknown answer`);
    return { ok: false, reason: "failed" };
  }
  return { ok: true, outcome };
}
