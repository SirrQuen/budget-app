import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  BETA_FIELD_ORDER,
  FOUNDING_BETA_FIELDS,
  BETA_QUESTIONS,
  BETA_SECTIONS,
  EMPTY_BETA_ANSWERS,
  betaAnswersFromFormData,
  betaFirstName,
  betaSectionComplete,
  betaSections,
  normaliseInviteCode,
  validateBetaApplication,
  type BetaAnswers,
  type BetaChoiceField,
} from "./betaApplication";

// From the Founding 50's start (foundingLive true): every question asked.
const validateLive = (answers: BetaAnswers) => validateBetaApplication(answers, true);

const COMPLETE: BetaAnswers = {
  full_name: "  Ann Lee ",
  email: " Ann.Lee@Example.com ",
  age_range: "age_25_34",
  describes: "describes_household",
  experience: "experience_some",
  money_methods: ["method_paper", "method_spreadsheet", "method_paper"],
  challenge: "challenge_bills",
  want: "want_safe_to_spend",
  availability: "available_yes",
  comfortable: "comfortable_yes",
  frequency: "frequency_daily",
  reason: "reason_try_early",
  heard_from: "heard_reddit",
  invite_code: "",
  consent: true,
};

// ---------------------------------------------------------------------
// Parity with the database: its check constraints are the same lists,
// code for code (migration 75; heard_from from 84). SQL can't import
// TypeScript, so this reads the constraints out of the migration files --
// the newest file that states a column's constraint is the one in force.
// ---------------------------------------------------------------------
const MIGRATIONS = join(process.cwd(), "supabase", "migrations");
const migrationFiles = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
const migrations = migrationFiles.map((f) => readFileSync(join(MIGRATIONS, f), "utf8")).reverse();

function sqlCodes(column: BetaChoiceField): string[] {
  const pattern =
    column === "money_methods"
      ? /money_methods <@ array\[([^\]]*)\]/
      : new RegExp(`check \\(${column} in \\(([^)]*)\\)\\)`);
  const match = migrations.map((sql) => pattern.exec(sql)).find((m) => m !== null);
  assert.ok(match, `no check constraint for ${column} in any migration`);
  return [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

test("migrations 75 and 84 are on disk", () => {
  assert.ok(migrationFiles.some((f) => /_75_beta_applications\.sql$/.test(f)));
  assert.ok(migrationFiles.some((f) => /_84_founding_50\.sql$/.test(f)));
});

for (const question of Object.values(BETA_QUESTIONS)) {
  test(`${question.name}: the database's list is exactly this one`, () => {
    assert.deepEqual(
      sqlCodes(question.name),
      question.options.map((o) => o.code),
    );
  });
}

test("every code is unique across the form, so a stored value names one answer", () => {
  const all = Object.values(BETA_QUESTIONS).flatMap((q) => q.options.map((o) => o.code));
  assert.equal(new Set(all).size, all.length);
});

test("every question ends with Other, and Other is a code -- never a text box", () => {
  for (const name of ["describes", "money_methods", "challenge", "want", "reason", "heard_from"] as const) {
    const last = BETA_QUESTIONS[name].options.at(-1)!;
    assert.equal(last.label, "Other", name);
    assert.match(last.code, /_other$/, name);
  }
});

test("the form's sections cover every field exactly once", () => {
  const fields = BETA_SECTIONS.flatMap((s) => s.fields);
  assert.equal(new Set(fields).size, fields.length);
  assert.deepEqual(
    [...fields].sort(),
    ["consent", "email", "full_name", "invite_code", ...Object.keys(BETA_QUESTIONS)].sort(),
  );
  assert.deepEqual(BETA_FIELD_ORDER, fields);
});

// ---------------------------------------------------------------------
// The rule
// ---------------------------------------------------------------------
test("a complete application passes, normalised", () => {
  const result = validateLive(COMPLETE);
  assert.ok(result.ok);
  assert.equal(result.application.full_name, "Ann Lee");
  assert.equal(result.application.email, "ann.lee@example.com");
  // Repeats dropped, first-seen order kept.
  assert.deepEqual(result.application.money_methods, ["method_paper", "method_spreadsheet"]);
});

test("an empty form names every field but the optional invite code", () => {
  const result = validateLive(EMPTY_BETA_ANSWERS);
  assert.ok(!result.ok);
  assert.deepEqual(
    Object.keys(result.errors).sort(),
    BETA_FIELD_ORDER.filter((f) => f !== "invite_code").sort(),
  );
});

test("where you heard is required", () => {
  const result = validateLive({ ...COMPLETE, heard_from: "" });
  assert.ok(!result.ok);
  assert.deepEqual(Object.keys(result.errors), ["heard_from"]);
});

test("a friend's code: kept normalised, never an error, only with 'A friend invited me'", () => {
  const friend = validateLive({ ...COMPLETE, heard_from: "heard_friend", invite_code: " roselle-7kq2 " });
  assert.ok(friend.ok);
  assert.equal(friend.application.invite_code, "ROSELLE-7KQ2");

  // Anything at all is accepted: the application never says whether a code exists.
  const odd = validateLive({ ...COMPLETE, heard_from: "heard_friend", invite_code: "not a code!" });
  assert.ok(odd.ok);
  assert.equal(odd.application.invite_code, "NOTACODE!");

  const blank = validateLive({ ...COMPLETE, heard_from: "heard_friend", invite_code: "   " });
  assert.ok(blank.ok);
  assert.equal(blank.application.invite_code, null);

  // Typed, then the answer changed away from "a friend": not kept.
  const other = validateLive({ ...COMPLETE, heard_from: "heard_search", invite_code: "ROSELLE-7KQ2" });
  assert.ok(other.ok);
  assert.equal(other.application.invite_code, null);
});

test("normaliseInviteCode: spaces out, upper case, at most 40 characters", () => {
  assert.equal(normaliseInviteCode("ros elle-7kq2"), "ROSELLE-7KQ2");
  assert.equal(normaliseInviteCode(""), null);
  assert.equal(normaliseInviteCode("x".repeat(60))?.length, 40);
});

test("a code that isn't on the list is refused, as the database would", () => {
  const result = validateLive({ ...COMPLETE, age_range: "age_12_17" });
  assert.ok(!result.ok);
  assert.deepEqual(Object.keys(result.errors), ["age_range"]);

  const many = validateLive({ ...COMPLETE, money_methods: ["method_paper", "crypto"] });
  assert.ok(!many.ok);
  assert.deepEqual(Object.keys(many.errors), ["money_methods"]);

  // A code from another question is still not on this one's list.
  const crossed = validateLive({ ...COMPLETE, want: "challenge_debt" });
  assert.ok(!crossed.ok);
});

test("name: required, trimmed, at most 100 characters", () => {
  assert.ok(!validateLive({ ...COMPLETE, full_name: "   " }).ok);
  assert.ok(validateLive({ ...COMPLETE, full_name: "x".repeat(100) }).ok);
  assert.ok(!validateLive({ ...COMPLETE, full_name: "x".repeat(101) }).ok);
});

test("email: the waitlist's rule", () => {
  assert.ok(!validateLive({ ...COMPLETE, email: "ann@" }).ok);
  assert.ok(!validateLive({ ...COMPLETE, email: "" }).ok);
});

test("consent must be given", () => {
  const result = validateLive({ ...COMPLETE, consent: false });
  assert.ok(!result.ok);
  assert.deepEqual(Object.keys(result.errors), ["consent"]);
});

test("a section is complete only when all its fields are answered", () => {
  const [about, budgeting] = BETA_SECTIONS;
  const partial = { ...EMPTY_BETA_ANSWERS, full_name: "Ann", email: "ann@example.com", age_range: "age_18_24" };
  assert.equal(betaSectionComplete(about, partial, true), false);
  assert.equal(betaSectionComplete(about, { ...partial, describes: "describes_other" }, true), true);
  assert.equal(betaSectionComplete(budgeting, partial, true), false);
  for (const section of BETA_SECTIONS) assert.equal(betaSectionComplete(section, COMPLETE, true), true);
});

test("form data: only the form's fields are read, the honeypot isn't an answer", () => {
  const form = new FormData();
  form.set("full_name", "Ann Lee");
  form.set("email", "ann@example.com");
  form.append("money_methods", "method_app");
  form.append("money_methods", "method_other");
  form.set("consent", "yes");
  form.set("heard_from", "heard_friend");
  form.set("invite_code", "ROSELLE-7KQ2");
  form.set("website", "spam.example");
  form.set("is_admin", "true");
  const answers = betaAnswersFromFormData(form);
  assert.deepEqual(answers.money_methods, ["method_app", "method_other"]);
  assert.equal(answers.consent, true);
  assert.equal(answers.heard_from, "heard_friend");
  assert.equal(answers.invite_code, "ROSELLE-7KQ2");
  assert.deepEqual(Object.keys(answers).sort(), Object.keys(EMPTY_BETA_ANSWERS).sort());
});

test("consent is only the box's own value", () => {
  const form = new FormData();
  form.set("consent", "on");
  assert.equal(betaAnswersFromFormData(form).consent, false);
});

test("the thank-you uses the first word of the name", () => {
  assert.equal(betaFirstName("  Ann   Marie Lee "), "Ann");
  assert.equal(betaFirstName("Cher"), "Cher");
});

// ---------------------------------------------------------------------
// Before the Founding 50 starts (foundingLive false): /beta asks neither
// where you heard nor a friend's code, and keeps neither if sent.
// ---------------------------------------------------------------------
test("before the programme starts, the form has no where-you-heard or invite-code question", () => {
  const before = betaSections(false).flatMap((s) => s.fields);
  for (const f of FOUNDING_BETA_FIELDS) assert.ok(!before.includes(f), f);
  assert.deepEqual(
    before,
    BETA_FIELD_ORDER.filter((f) => f !== "heard_from" && f !== "invite_code"),
  );
  assert.equal(betaSections(false).length, BETA_SECTIONS.length, "the four sections stay");
  // From the start, every question.
  assert.deepEqual(betaSections(true), BETA_SECTIONS);
});

test("before the programme starts, where-you-heard isn't required and neither answer is kept", () => {
  const blank = validateBetaApplication({ ...COMPLETE, heard_from: "", invite_code: "" }, false);
  assert.ok(blank.ok);
  assert.equal(blank.application.heard_from, null);
  assert.equal(blank.application.invite_code, null);

  const sent = validateBetaApplication({ ...COMPLETE, heard_from: "heard_friend", invite_code: "ROSELLE-7KQ2" }, false);
  assert.ok(sent.ok);
  assert.equal(sent.application.heard_from, null);
  assert.equal(sent.application.invite_code, null);

  const empty = validateBetaApplication(EMPTY_BETA_ANSWERS, false);
  assert.ok(!empty.ok);
  assert.ok(!("heard_from" in empty.errors) && !("invite_code" in empty.errors));
  for (const section of betaSections(false)) {
    assert.equal(betaSectionComplete(section, { ...COMPLETE, heard_from: "" }, false), true, section.title);
  }
});
