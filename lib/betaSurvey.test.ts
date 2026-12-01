import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  EMPTY_SURVEY_ANSWERS,
  MOST_USED_OPTIONS,
  WOULD_PAY_OPTIONS,
  parseSurveyOutcome,
  surveyAnswersFromFormData,
  surveyThanks,
  validateSurvey,
  type SurveyAnswers,
} from "./betaSurvey";

// Parity with migration 84's check constraints, read out of the file.
const MIGRATIONS = join(process.cwd(), "supabase", "migrations");
const file = readdirSync(MIGRATIONS).find((f) => /_84_founding_50\.sql$/.test(f));
const sql = file ? readFileSync(join(MIGRATIONS, file), "utf8") : "";

function sqlCodes(column: string): string[] {
  const m = new RegExp(`check \\(${column} in \\(([^)]*)\\)\\)`).exec(sql);
  assert.ok(m, `no check constraint for ${column} in migration 84`);
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
}

test("most_used: the database's list is exactly this one", () => {
  assert.deepEqual(sqlCodes("most_used"), MOST_USED_OPTIONS.map((o) => o.code));
});

test("would_pay: the database's list is exactly this one", () => {
  assert.deepEqual(sqlCodes("would_pay"), WOULD_PAY_OPTIONS.map((o) => o.code));
});

test("usefulness is 1 to 5 in both", () => {
  assert.match(sql, /check \(usefulness between 1 and 5\)/);
});

test("the text answers are capped at 500 in both", () => {
  assert.match(sql, /char_length\(confusing\) between 1 and 500/);
  assert.match(sql, /char_length\(missing\) between 1 and 500/);
});

const COMPLETE: SurveyAnswers = {
  usefulness: "4",
  most_used: "used_safe_to_spend",
  confusing: "  The import preview  ",
  missing: "",
  would_pay: "pay_maybe",
};

test("a complete survey passes, trimmed; empty text is none", () => {
  const r = validateSurvey(COMPLETE);
  assert.ok(r.ok);
  assert.deepEqual(r.survey, {
    usefulness: 4,
    most_used: "used_safe_to_spend",
    confusing: "The import preview",
    missing: null,
    would_pay: "pay_maybe",
  });
});

test("the three picks are required; the text answers aren't", () => {
  const r = validateSurvey(EMPTY_SURVEY_ANSWERS);
  assert.ok(!r.ok);
  assert.deepEqual(Object.keys(r.errors).sort(), ["most_used", "usefulness", "would_pay"]);
});

test("a code off the list, or a number out of range, is refused", () => {
  assert.ok(!validateSurvey({ ...COMPLETE, usefulness: "6" }).ok);
  assert.ok(!validateSurvey({ ...COMPLETE, most_used: "used_crypto" }).ok);
  assert.ok(!validateSurvey({ ...COMPLETE, would_pay: "pay_yes_please" }).ok);
});

test("a text answer over 500 characters is refused", () => {
  const r = validateSurvey({ ...COMPLETE, missing: "x".repeat(501) });
  assert.ok(!r.ok);
  assert.deepEqual(Object.keys(r.errors), ["missing"]);
});

test("form data: only the survey's fields", () => {
  const form = new FormData();
  form.set("usefulness", "5");
  form.set("most_used", "used_goals");
  form.set("would_pay", "pay_yes");
  form.set("place", "1");
  assert.deepEqual(Object.keys(surveyAnswersFromFormData(form)).sort(), Object.keys(EMPTY_SURVEY_ANSWERS).sort());
});

test("the function's answers, read", () => {
  assert.deepEqual(parseSurveyOutcome("founding:12"), { kind: "founding", place: 12 });
  assert.deepEqual(parseSurveyOutcome("qualified"), { kind: "qualified" });
  assert.deepEqual(parseSurveyOutcome("recorded"), { kind: "recorded" });
  assert.equal(parseSurveyOutcome("founding:51"), null);
  assert.equal(parseSurveyOutcome("founding:0"), null);
  assert.equal(parseSurveyOutcome("anything"), null);
});

test("the thank-yous name facts and never use an exclamation mark", () => {
  for (const outcome of [{ kind: "founding", place: 12 }, { kind: "qualified" }, { kind: "recorded" }] as const) {
    assert.doesNotMatch(surveyThanks(outcome), /!/);
  }
  assert.match(surveyThanks({ kind: "founding", place: 12 }), /#12/);
});
