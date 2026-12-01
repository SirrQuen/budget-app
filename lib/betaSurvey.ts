// The day-21 beta survey (docs/Founding-Gardeners.md, section 4; migration
// 84). Five questions, shown once, as a quiet line on the dashboard that
// opens in place -- never a modal. Pure: the questions, their stored codes
// and the one validation rule, shared by the form and the server action.
//
// The codes are the database's lists too: migration 84 checks each column
// against them, and lib/betaSurvey.test.ts reads them back out of the
// migration and compares. Change both together.

export const SURVEY_TEXT_MAX = 500;

export type SurveyOption = { code: string; label: string };

export const USEFULNESS_OPTIONS: readonly SurveyOption[] = [
  { code: "1", label: "1" },
  { code: "2", label: "2" },
  { code: "3", label: "3" },
  { code: "4", label: "4" },
  { code: "5", label: "5" },
];

export const MOST_USED_OPTIONS: readonly SurveyOption[] = [
  { code: "used_safe_to_spend", label: "Safe to spend" },
  { code: "used_logging", label: "Logging what I spend and earn" },
  { code: "used_budgets", label: "Budgets" },
  { code: "used_goals", label: "Goals" },
  { code: "used_bills", label: "Bills and recurring payments" },
  { code: "used_import", label: "Importing my bank's files" },
  { code: "used_charts", label: "Charts and trends" },
  { code: "used_other", label: "Something else" },
];

export const WOULD_PAY_OPTIONS: readonly SurveyOption[] = [
  { code: "pay_yes", label: "Yes" },
  { code: "pay_no", label: "No" },
  { code: "pay_maybe", label: "Maybe" },
];

export const SURVEY_COPY = {
  usefulness: "How useful has Sorrel been so far?",
  usefulnessHint: "1 is not useful yet, 5 is very useful.",
  mostUsed: "What do you use most?",
  confusing: "What was confusing or annoying?",
  missing: "What's missing that would make you use it every week?",
  textHint: "Optional. Please leave out account numbers and other sensitive details.",
  wouldPay: "Would you pay for Sorrel at launch?",
} as const;

export type SurveyAnswers = {
  usefulness: string;
  most_used: string;
  confusing: string;
  missing: string;
  would_pay: string;
};

export const EMPTY_SURVEY_ANSWERS: SurveyAnswers = {
  usefulness: "",
  most_used: "",
  confusing: "",
  missing: "",
  would_pay: "",
};

export type SurveyField = keyof SurveyAnswers;
export type SurveyErrors = Partial<Record<SurveyField, string>>;

export type SurveySubmission = {
  usefulness: number;
  most_used: string;
  confusing: string | null;
  missing: string | null;
  would_pay: string;
};

export type SurveyValidation = { ok: true; survey: SurveySubmission } | { ok: false; errors: SurveyErrors };

const on = (options: readonly SurveyOption[], value: string) => options.some((o) => o.code === value);

/** Three picks required; the two text answers optional, trimmed, at most 500 characters. */
export function validateSurvey(answers: SurveyAnswers): SurveyValidation {
  const errors: SurveyErrors = {};
  if (!on(USEFULNESS_OPTIONS, answers.usefulness)) errors.usefulness = "Pick a number from 1 to 5.";
  if (!on(MOST_USED_OPTIONS, answers.most_used)) errors.most_used = "Pick the one you use most.";
  const confusing = answers.confusing.trim();
  const missing = answers.missing.trim();
  if (confusing.length > SURVEY_TEXT_MAX) errors.confusing = `Keep it to ${SURVEY_TEXT_MAX} characters.`;
  if (missing.length > SURVEY_TEXT_MAX) errors.missing = `Keep it to ${SURVEY_TEXT_MAX} characters.`;
  if (!on(WOULD_PAY_OPTIONS, answers.would_pay)) errors.would_pay = "Pick an answer.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    survey: {
      usefulness: Number(answers.usefulness),
      most_used: answers.most_used,
      confusing: confusing === "" ? null : confusing,
      missing: missing === "" ? null : missing,
      would_pay: answers.would_pay,
    },
  };
}

/** Reads the form's fields, and only those. */
export function surveyAnswersFromFormData(formData: FormData): SurveyAnswers {
  const text = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  return {
    usefulness: text("usefulness"),
    most_used: text("most_used"),
    confusing: text("confusing"),
    missing: text("missing"),
    would_pay: text("would_pay"),
  };
}

/** submit_beta_survey()'s answer, as the app reads it. */
export type SurveyOutcome = { kind: "founding"; place: number } | { kind: "qualified" } | { kind: "recorded" };

export function parseSurveyOutcome(raw: string): SurveyOutcome | null {
  const founding = /^founding:(\d{1,2})$/.exec(raw);
  if (founding) {
    const place = Number(founding[1]);
    return place >= 1 && place <= 50 ? { kind: "founding", place } : null;
  }
  if (raw === "qualified") return { kind: "qualified" };
  if (raw === "recorded") return { kind: "recorded" };
  return null;
}

/** What the line says once it's answered. Facts, no exclamation marks. */
export function surveyThanks(outcome: SurveyOutcome): string {
  switch (outcome.kind) {
    case "founding":
      return `Thank you. You're Founding gardener #${outcome.place}. Your $15 gift card will reach your email within 14 days, and your mark is on Your Sorrel.`;
    case "qualified":
      return "Thank you. All 50 Founding places were taken before your answers arrived, and what you told us still shapes what Sorrel does next.";
    case "recorded":
      return "Thank you. What you told us shapes what Sorrel does next.";
  }
}
