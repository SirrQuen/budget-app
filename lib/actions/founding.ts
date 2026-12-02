"use server";

import { recordDayOpened, submitBetaSurvey } from "@/lib/db/founding";
import { getToday } from "@/lib/db/settings";
import { foundingLive } from "@/lib/founding";
import {
  surveyAnswersFromFormData,
  surveyThanks,
  validateSurvey,
  type SurveyErrors,
  type SurveyOutcome,
} from "@/lib/betaSurvey";

// "Opened Sorrel today" (migration 84). Called by components/DayOpened.tsx
// from an effect -- the user opening the app is the action -- never during a
// render. The day is the database's current_date, the user's day inside a
// request (migration 40), never one the browser sends: nobody can count a
// day by naming it. Nothing is revalidated: nothing on screen reads it.
// Before the programme starts it writes nothing (foundingLive); the
// database refuses the same days on its own (record_day_opened()).
export async function recordDayOpenedAction(): Promise<void> {
  if (!foundingLive(await getToday())) return;
  await recordDayOpened();
}

export type SurveyActionState =
  | { done: { outcome: SurveyOutcome; message: string }; error?: undefined; errors?: undefined }
  | { done?: undefined; errors?: SurveyErrors; error?: string }
  | undefined;

// The day-21 survey. Submitting it is the one write that grants a Founding
// 50 place (submit_beta_survey(), migration 84). The rule is enforced here
// and again by the database; the form's own check is a convenience.
export async function submitBetaSurveyAction(_prev: SurveyActionState, formData: FormData): Promise<SurveyActionState> {
  if (!foundingLive(await getToday())) {
    return { error: "The survey opens on day 21. It'll be here then." };
  }
  const result = validateSurvey(surveyAnswersFromFormData(formData));
  if (!result.ok) return { errors: result.errors };

  const saved = await submitBetaSurvey(result.survey);
  if (!saved.ok) {
    if (saved.reason === "already-answered") {
      return { error: "We already have your answers. Thank you." };
    }
    if (saved.reason === "not-open") {
      return { error: "The survey opens on day 21. It'll be here then." };
    }
    return { error: "Sorrel couldn't save your answers just now. Try again in a moment." };
  }

  // No revalidation: the line keeps its thank-you until the next visit,
  // when it's gone. Your Sorrel reads fresh each time it opens.
  return { done: { outcome: saved.outcome, message: surveyThanks(saved.outcome) } };
}
