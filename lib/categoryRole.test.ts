import { test } from "node:test";
import assert from "node:assert/strict";
import { CATEGORY_ROLE_OPTIONS, parseCategoryRole } from "./categoryRole";

test("an expense category takes interest, fees or neither", () => {
  assert.deepEqual(parseCategoryRole("interest", "Expense"), { role: "interest" });
  assert.deepEqual(parseCategoryRole("fees", "Expense"), { role: "fees" });
  assert.deepEqual(parseCategoryRole("", "Expense"), { role: null });
  assert.deepEqual(parseCategoryRole(null, "Expense"), { role: null });
});

test("an income category never takes a role, whatever was sent", () => {
  assert.deepEqual(parseCategoryRole("interest", "Income"), { role: null });
});

test("anything off the list is refused", () => {
  assert.ok("error" in parseCategoryRole("rent", "Expense"));
});

test("the form offers exactly three choices, Neither last", () => {
  assert.deepEqual(
    CATEGORY_ROLE_OPTIONS.map((o) => o.label),
    ["Interest charges", "Fees", "Neither"],
  );
});
