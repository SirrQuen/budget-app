import Link from "next/link";
import {
  breakdownRows,
  cardLineHref,
  INTEREST_PROMPT,
  showsInterestPrompt,
  type CardBreakdown,
} from "@/lib/cardBreakdown";

const LINK =
  "rounded text-ink-secondary underline decoration-hairline underline-offset-4 transition-colors duration-150 hover:text-ink hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 focus-visible:ring-offset-surface";

// "Where it stands" for a goal that follows a card (migration 83). Every
// figure is v_card_goal_breakdown's; this only lays it out. Each line but
// the remainder opens Transactions on exactly its rows, so the list adds
// up to the line. Neutral ink throughout: no line is good or bad news.
export function WhereItStands({ breakdown, id }: { breakdown: CardBreakdown; id: string }) {
  const rows = breakdownRows(breakdown);
  return (
    <div id={id} className="flex flex-col gap-2 rounded-xl border border-hairline bg-surface-raised p-3 text-sm">
      <dl className="flex flex-col">
        {rows.map((row) => {
          const isTotal = row.kind === "total";
          return (
            <div
              key={row.kind === "line" ? row.line : row.kind}
              className={`flex flex-col gap-0.5 py-1.5 ${isTotal ? "mt-1 border-t border-hairline pt-2.5" : ""}`}
            >
              <div className="flex items-baseline justify-between gap-3">
                <dt className={isTotal ? "font-semibold text-ink" : "text-ink-secondary"}>
                  {row.kind === "line" ? (
                    <Link href={cardLineHref(breakdown.goalId, row.line)} className={LINK}>
                      {row.label}
                    </Link>
                  ) : (
                    row.label
                  )}
                </dt>
                <dd className={`shrink-0 tabular-nums ${isTotal ? "font-semibold text-ink" : "text-ink"}`}>
                  {row.amount}
                </dd>
              </div>
              {row.kind === "remainder" ? <p className="text-xs text-ink-muted">{row.note}</p> : null}
            </div>
          );
        })}
      </dl>
      {showsInterestPrompt(breakdown) ? (
        <Link href="/categories" className={`self-start text-xs ${LINK}`}>
          {INTEREST_PROMPT}
        </Link>
      ) : null}
    </div>
  );
}
