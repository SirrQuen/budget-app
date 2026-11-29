import { test } from "node:test";
import assert from "node:assert/strict";
import {
  breakdownRows,
  cardLineHref,
  cardSummary,
  parseCardLine,
  showsInterestPrompt,
  REMAINDER_NOTE,
  type CardBreakdown,
} from "./cardBreakdown";

const base: CardBreakdown = {
  goalId: "g1",
  linkDay: "2026-10-01",
  startedAt: 3000,
  payments: 1200,
  charges: 350,
  interest: 0,
  fees: 0,
  advances: 0,
  credits: 0,
  owesNow: 2150,
  remainder: 0,
  addedSinceStart: 0,
  hasInterestCategory: false,
  hasFeesCategory: false,
};

const labels = (b: CardBreakdown) => breakdownRows(b).map((r) => r.label);

test("the minimum breakdown: start, payments, new charges, owes now", () => {
  assert.deepEqual(labels(base), ["Started on Oct 1", "Payments", "New charges", "Owes now"]);
  const rows = breakdownRows(base);
  assert.equal(rows[0].amount, "$3,000.00");
  assert.equal(rows[1].amount, "−$1,200.00");
  assert.equal(rows[2].amount, "+$350.00");
  assert.equal(rows[3].amount, "$2,150.00");
});

test("interest and fees show when a category carries the role, even at $0", () => {
  assert.deepEqual(labels({ ...base, hasInterestCategory: true, hasFeesCategory: true }), [
    "Started on Oct 1",
    "Payments",
    "New charges",
    "Interest charges",
    "Fees",
    "Owes now",
  ]);
  assert.equal(showsInterestPrompt({ ...base, hasInterestCategory: true }), false);
});

test("with no interest category, the line hides and the prompt shows", () => {
  assert.equal(labels(base).includes("Interest charges"), false);
  assert.equal(showsInterestPrompt(base), true);
  // An archived interest category's charges still show.
  assert.equal(labels({ ...base, interest: 12 }).includes("Interest charges"), true);
  assert.equal(showsInterestPrompt({ ...base, interest: 12 }), false);
});

test("advances, credits and the remainder show only when non-zero, in order", () => {
  const rows = breakdownRows({ ...base, advances: 60, credits: 75, remainder: -150 });
  assert.deepEqual(
    rows.map((r) => r.label),
    [
      "Started on Oct 1",
      "Payments",
      "New charges",
      "Cash advances and balance transfers",
      "Credits and refunds",
      "Earlier entries and balance updates",
      "Owes now",
    ],
  );
  assert.equal(rows[3].amount, "+$60.00");
  assert.equal(rows[4].amount, "−$75.00");
  const remainder = rows[5];
  assert.equal(remainder.kind, "remainder");
  assert.equal(remainder.amount, "−$150.00");
  assert.equal(remainder.kind === "remainder" ? remainder.note : "", REMAINDER_NOTE);
  assert.equal(breakdownRows({ ...base, remainder: 70 })[3].amount, "+$70.00");
});

test("a line with nothing in it carries no sign", () => {
  const rows = breakdownRows({ ...base, payments: 0, charges: 0, hasInterestCategory: true });
  assert.deepEqual(rows.slice(1, 4).map((r) => r.amount), ["$0.00", "$0.00", "$0.00"]);
});

test("a credit balance totals as a negative owed figure", () => {
  assert.equal(breakdownRows({ ...base, owesNow: -25 }).at(-1)?.amount, "−$25.00");
});

test("the card: owes, and payments since the start", () => {
  assert.deepEqual(cardSummary({ ...base, owesNow: 2198 }, false), {
    figure: "Owes $2,198.00",
    detail: "$1,200.00 paid since Oct 1",
  });
});

test("the card above where it started reads as a fact", () => {
  assert.deepEqual(cardSummary({ ...base, payments: 600, owesNow: 3310, addedSinceStart: 310 }, false), {
    figure: "Owes $3,310.00",
    detail: "New charges have added $310.00 since Oct 1. Payments so far: $600.00.",
  });
});

test("paid off: with a credit, and without", () => {
  assert.deepEqual(cardSummary({ ...base, owesNow: -25 }, true), {
    figure: null,
    detail: "The card shows a $25.00 credit.",
  });
  assert.deepEqual(cardSummary({ ...base, owesNow: 0 }, true), {
    figure: null,
    detail: "$1,200.00 paid since Oct 1",
  });
});

test("line parsing and links", () => {
  assert.equal(parseCardLine("payments"), "payments");
  assert.equal(parseCardLine("remainder"), null);
  assert.equal(parseCardLine(undefined), null);
  assert.equal(cardLineHref("g1", "fees"), "/transactions?goal=g1&line=fees");
});
