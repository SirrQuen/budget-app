import { formatCurrency, formatDateShort } from "@/lib/format";

// "Where it stands" for a debt goal that follows a card (migration 83;
// docs/Goals-and-Import.md, Part B and its rulings). Every figure here is
// v_card_goal_breakdown's, made in SQL from the rows the card's balance
// counts. This file only decides which lines show and how they read --
// it never adds a figure up. Pure: no database, no React.

/** The lines a card's breakdown is made of -- v_card_goal_lines.line. */
export type CardLine = "payments" | "charges" | "interest" | "fees" | "advances" | "credits";

export const CARD_LINES: readonly CardLine[] = ["payments", "charges", "interest", "fees", "advances", "credits"];

export function parseCardLine(value: unknown): CardLine | null {
  return typeof value === "string" && (CARD_LINES as readonly string[]).includes(value) ? (value as CardLine) : null;
}

export const CARD_LINE_LABELS: Record<CardLine, string> = {
  payments: "Payments",
  charges: "New charges",
  interest: "Interest charges",
  fees: "Fees",
  advances: "Cash advances and balance transfers",
  credits: "Credits and refunds",
};

export type CardBreakdown = {
  goalId: string;
  /** The link day, the user's calendar day ("YYYY-MM-DD"). */
  linkDay: string;
  startedAt: number;
  payments: number;
  charges: number;
  interest: number;
  fees: number;
  advances: number;
  credits: number;
  owesNow: number;
  /** Earlier entries and balance updates: whatever keeps the sum exact. */
  remainder: number;
  /** How far the card is above where it started, else 0. */
  addedSinceStart: number;
  hasInterestCategory: boolean;
  hasFeesCategory: boolean;
};

export type BreakdownRow =
  | { kind: "start"; label: string; amount: string }
  | { kind: "line"; line: CardLine; label: string; amount: string }
  | { kind: "remainder"; label: string; amount: string; note: string }
  | { kind: "total"; label: string; amount: string };

export const REMAINDER_LABEL = "Earlier entries and balance updates";
export const REMAINDER_NOTE = "Changes to entries from before you started, or a balance you updated.";
export const INTEREST_PROMPT = "Mark a category as interest charges to see interest separately.";

// Payments and credits take the balance down; everything else puts it up.
const TAKES_DOWN: ReadonlySet<CardLine> = new Set(["payments", "credits"]);

function signed(amount: number, down: boolean): string {
  // Nothing moved: no sign, so "$0.00" never reads as a direction.
  if (amount === 0) return formatCurrency(0);
  return `${down ? "−" : "+"}${formatCurrency(Math.abs(amount))}`;
}

/** What the card owes, as the total line reads it: a credit is "−$25". */
function owedAmount(owes: number): string {
  return owes < 0 ? `−${formatCurrency(Math.abs(owes))}` : formatCurrency(owes);
}

/**
 * The breakdown's rows, in order. Payments and New charges always show;
 * Interest and Fees when a category carries the role (or they hold
 * something); advances, credits and the remainder only when non-zero.
 */
export function breakdownRows(b: CardBreakdown): BreakdownRow[] {
  const rows: BreakdownRow[] = [
    { kind: "start", label: `Started on ${formatDateShort(b.linkDay)}`, amount: formatCurrency(b.startedAt) },
  ];
  const shows: Record<CardLine, boolean> = {
    payments: true,
    charges: true,
    interest: b.hasInterestCategory || b.interest !== 0,
    fees: b.hasFeesCategory || b.fees !== 0,
    advances: b.advances !== 0,
    credits: b.credits !== 0,
  };
  for (const line of CARD_LINES) {
    if (!shows[line]) continue;
    rows.push({ kind: "line", line, label: CARD_LINE_LABELS[line], amount: signed(b[line], TAKES_DOWN.has(line)) });
  }
  if (b.remainder !== 0) {
    rows.push({ kind: "remainder", label: REMAINDER_LABEL, amount: signed(b.remainder, b.remainder < 0), note: REMAINDER_NOTE });
  }
  rows.push({ kind: "total", label: "Owes now", amount: owedAmount(b.owesNow) });
  return rows;
}

/** The small link under the breakdown when interest can't be told apart. */
export function showsInterestPrompt(b: CardBreakdown): boolean {
  return !b.hasInterestCategory && b.interest === 0;
}

/**
 * The goal card's lines for a followed card. `paidOff` is
 * v_goal_progress.is_paid_off; while it holds, the card shows "Paid off"
 * (with its date) instead of a figure, and `figure` is null. Neutral,
 * never a warning: a card above where it started reads as a plain fact.
 */
export function cardSummary(b: CardBreakdown, paidOff: boolean): { figure: string | null; detail: string } {
  const since = formatDateShort(b.linkDay);
  if (paidOff) {
    return {
      figure: null,
      detail:
        b.owesNow < 0
          ? `The card shows a ${formatCurrency(Math.abs(b.owesNow))} credit.`
          : `${formatCurrency(b.payments)} paid since ${since}`,
    };
  }
  if (b.addedSinceStart > 0) {
    return {
      figure: `Owes ${formatCurrency(b.owesNow)}`,
      detail: `New charges have added ${formatCurrency(b.addedSinceStart)} since ${since}. Payments so far: ${formatCurrency(b.payments)}.`,
    };
  }
  return { figure: `Owes ${formatCurrency(b.owesNow)}`, detail: `${formatCurrency(b.payments)} paid since ${since}` };
}

/** The Transactions link for one line: exactly its rows (card_goal_line_transactions). */
export function cardLineHref(goalId: string, line: CardLine): string {
  return `/transactions?goal=${encodeURIComponent(goalId)}&line=${line}`;
}
