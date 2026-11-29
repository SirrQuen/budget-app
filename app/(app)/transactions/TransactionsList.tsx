"use client";

import Link from "next/link";
import { useLayoutEffect, useState, useTransition } from "react";
import type { TransactionType, TransactionWithRelations } from "@/lib/db/transactions";
import { bulkDeleteTransactionsAction } from "@/lib/actions/transactions";
import { EmptyState } from "@/components/ui/EmptyState";
import { TransferIcon, TrashIcon } from "@/components/ui/icons";
import { SearchLeafIllustration, SproutIllustration } from "@/components/ui/EmptyIllustrations";
import { logAgainPrefill } from "@/lib/logAgain";
import type { SavedSummary } from "@/lib/savedSummary";
import { SaveToast, useSaveToast } from "@/components/ui/SaveToast";
import { FullFormOverlay } from "@/components/quick-add/FullFormOverlay";
import { buttonClass } from "@/components/ui/Button";
import { formatCurrency, formatDate, formatDayMonthShort } from "@/lib/format";
import { useToday } from "@/components/TodayProvider";
import { DATED_AHEAD_STORAGE_KEY, isDatedAhead, readRemembered, settleRows } from "@/lib/datedAhead";
import { Amount } from "@/components/ui/Amount";
import { AccountLink } from "@/components/AccountLink";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DeleteTransactionButton } from "./DeleteTransactionButton";
import { bulkOriginWarning, type TransferOrigin } from "@/lib/turnIntoTransfer";
import { MakeRecurringButton } from "./MakeRecurringButton";
import { LogAgainButton } from "./LogAgainButton";
import type { TransactionAccountOption } from "./AddTransactionForm";
import type { FollowedGoal, GoalOption } from "@/lib/db/goals";
import { useOptimisticTransactions, type PendingTransaction } from "@/components/quick-add/OptimisticTransactionsContext";
import { categoryColorVar } from "@/lib/categoryOptions";
import type { CategoryWithGroup } from "@/lib/db/categories";
import { callAction } from "@/components/useActionForm";
import {
  activeFlowScope,
  buildListHref,
  inFlowScope,
  parseSearchAmount,
  type Flow,
  type TransactionFilters,
} from "@/lib/transactionFilters";

const checkboxClassName =
  "h-4 w-4 cursor-pointer rounded border-hairline bg-surface-raised accent-action outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 focus-visible:ring-offset-surface";

// The Amount column pins to the scroll container's right edge. When the table
// fits (most desktop widths) sticky never engages and nothing changes. When it
// overflows (narrow windows, 200% zoom), amounts stay in view and Category /
// Account scroll under them instead of pushing them off-screen. The cell needs
// an opaque ground, and `group-hover` keeps it in step with the row's hover.
const AMOUNT_CELL =
  "sticky right-0 bg-surface transition-colors duration-150 group-hover:bg-surface-raised";

// A quick-add ghost only belongs on this exact filtered/paginated view if it
// would actually match the filters producing the real list underneath it --
// otherwise it'd show up somewhere the real row never will. Text search
// matches what a ghost carries (description, category, account, amount); a
// term that only the saved row's notes would match drops the ghost, and the
// real row appears once it saves.
function matchesFilters(tx: PendingTransaction, filters: TransactionFilters, today: string) {
  // A card line's rows are decided by its card's breakdown (migration 83);
  // a ghost can't know, so it waits for the real row.
  if (filters.goal) return false;
  const scope = activeFlowScope(filters, today);
  if (scope && !inFlowScope({ ...tx, transfer_group_id: null }, scope)) return false;
  if (filters.categoryid && tx.categoryid !== filters.categoryid) return false;
  if (filters.accountid && tx.accountid !== filters.accountid) return false;
  if (filters.type && tx.transaction_type !== filters.type) return false;
  if (filters.dateFrom && tx.transaction_date < filters.dateFrom) return false;
  if (filters.dateTo && tx.transaction_date > filters.dateTo) return false;
  if (filters.q) {
    const needle = filters.q.toLowerCase();
    const haystack = [tx.description, tx.category_name ?? "", tx.account_name ?? ""];
    const amount = parseSearchAmount(filters.q);
    const textMatch = haystack.some((h) => h.toLowerCase().includes(needle));
    const amountMatch = amount !== null && Number(amount) === tx.amount;
    if (!textMatch && !amountMatch) return false;
  }
  return true;
}

// A transfer is two rows sharing transfer_group_id -- the raw legs are what
// the server paginates and counts, but showing both would read as the same
// money moving twice (once as income, once as spending). This collapses
// each group into one merged row before render.
type TransferDisplayRow = {
  kind: "transfer";
  transferGroupId: string;
  id: string;
  transaction_date: string;
  description: string;
  amount: number;
  fromAccountName: string | null;
  toAccountName: string | null;
  // For "Make this recurring" (prefilling RecurringForm's From/To pickers,
  // which need ids, not display names) and for hiding that action on a leg
  // a recurring transfer already generated. Both legs of one transfer share
  // the same recurringid, so either one is representative.
  recurringid: string | null;
  fromAccountId: string | null;
  toAccountId: string | null;
  /** Both legs share one amount, so either leg's is_estimated speaks for the pair. */
  isEstimated: boolean;
  /** The goal the transfer is for -- carried on the Expense leg (migration 69). */
  goalid: string | null;
  goalName: string | null;
};

// is_estimated: no person supplied this amount -- a one-tap confirm of a
// variable schedule, or a row the removed catch-up posted (CLAUDE.md
// "is_estimated"). Marked so someone reconciling against their bank knows
// which figures to check. Editing the amount clears it
// (trg_transactions_amount_supplied). Neutral ink: housekeeping, not a fault.
function ApproximateTag() {
  return (
    <span className="ml-2 rounded-full bg-surface-raised px-2 py-0.5 text-xs font-medium text-ink-muted">
      Approximate
    </span>
  );
}

// A transaction dated after today isn't in its balance yet (migration 65).
// The chip names the date it starts counting -- "15 Nov", never
// "Scheduled" and never "Pending", which means something specific on a
// card. Neutral ink, a dashed edge to match the row's.
function DatedAheadChip({ date }: { date: string }) {
  return (
    <span className="ml-2 inline-flex rounded-full border border-dashed border-ink-muted px-2 py-0.5 text-xs font-medium tabular-nums text-ink-secondary">
      <span className="sr-only">Counts toward the balance from </span>
      {formatDayMonthShort(date)}
    </span>
  );
}

// Rows this browser showed dated ahead that have since reached their date
// -- each settles once (lib/datedAhead.ts). Layout effect, so a settling
// row never paints a frame fully settled before its animation starts.
// Storage is a per-viewer nicety: unavailable, nothing animates.
function useSettlingRows(items: { key: string; date: string }[], today: string): ReadonlySet<string> {
  const [settling, setSettling] = useState<ReadonlySet<string>>(() => new Set());
  const signature = items.map((i) => `${i.key}@${i.date}`).join("|");
  useLayoutEffect(() => {
    const rows = signature === ""
      ? []
      : signature.split("|").map((part) => {
          const at = part.lastIndexOf("@");
          return { key: part.slice(0, at), datedAhead: isDatedAhead(part.slice(at + 1), today) };
        });
    let remembered: string[] = [];
    try {
      remembered = readRemembered(window.localStorage.getItem(DATED_AHEAD_STORAGE_KEY));
    } catch {
      return;
    }
    const { settling: now, remember } = settleRows(remembered, rows);
    try {
      window.localStorage.setItem(DATED_AHEAD_STORAGE_KEY, JSON.stringify(remember));
    } catch {
      // Not remembered: it may settle again next visit. Harmless.
    }
    // Synchronising with an external store (localStorage), before paint:
    // read-then-render is the point, and it runs only when the rows or
    // the day change.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (now.length > 0) setSettling((prev) => new Set([...prev, ...now]));
  }, [signature, today]);
  return settling;
}

/** Ghosted while dated ahead; settling once on its date; otherwise the usual entrance. */
function rowStateClass(datedAhead: boolean, settling: boolean): string {
  if (datedAhead) return "row-dated-ahead";
  if (settling) return "row-settling";
  return "motion-safe:animate-[row-in_600ms_ease-out]";
}

type SingleDisplayRow = { kind: "single"; tx: TransactionWithRelations };

type DisplayRow = TransferDisplayRow | SingleDisplayRow;

// Both legs are inserted in the same statement and normally land on the same
// page, but they also carry identical transaction_date/created_at -- ties
// PostgREST's range-based pagination doesn't guarantee stay together across
// a page boundary. If a leg's pair isn't in this page's data, the missing
// side falls back to "…" rather than guessing a direction.
function buildDisplayRows(transactions: TransactionWithRelations[]): DisplayRow[] {
  const rows: DisplayRow[] = [];
  const seenGroups = new Set<string>();

  for (const tx of transactions) {
    if (!tx.transfer_group_id) {
      rows.push({ kind: "single", tx });
      continue;
    }
    if (seenGroups.has(tx.transfer_group_id)) continue;
    seenGroups.add(tx.transfer_group_id);

    const legs = transactions.filter((t) => t.transfer_group_id === tx.transfer_group_id);
    const fromLeg = legs.find((t) => t.transaction_type === "Expense");
    const toLeg = legs.find((t) => t.transaction_type === "Income");

    rows.push({
      kind: "transfer",
      transferGroupId: tx.transfer_group_id,
      id: tx.id,
      transaction_date: tx.transaction_date,
      description: tx.description,
      amount: Number(tx.amount),
      fromAccountName: fromLeg?.account_name ?? null,
      toAccountName: toLeg?.account_name ?? null,
      recurringid: tx.recurringid,
      isEstimated: tx.is_estimated,
      fromAccountId: fromLeg?.accountid ?? null,
      toAccountId: toLeg?.accountid ?? null,
      goalid: fromLeg?.goalid ?? null,
      goalName: fromLeg?.goal_name ?? null,
    });
  }

  return rows;
}

// What the selection bar and bulk delete need from a display row -- a stable
// key for the checkbox/shift-click order, the magnitude to add to the
// confirmation total, and either the raw id (single) or the transfer group id
// (transfer, so both legs go together).
type SelectionInfo =
  | { key: string; amount: number; transactionId: string; transferGroupId: null; forGoal: boolean }
  | { key: string; amount: number; transactionId: null; transferGroupId: string; forGoal: boolean };

function selectionInfoFor(row: DisplayRow): SelectionInfo {
  if (row.kind === "transfer") {
    return {
      key: `transfer:${row.transferGroupId}`,
      amount: row.amount,
      transactionId: null,
      transferGroupId: row.transferGroupId,
      forGoal: row.goalid !== null,
    };
  }
  return {
    key: `tx:${row.tx.id}`,
    amount: Number(row.tx.amount),
    transactionId: row.tx.id,
    transferGroupId: null,
    forGoal: row.tx.goalid !== null,
  };
}

export function TransactionsList({
  transactions,
  totalCount,
  page,
  totalPages,
  pageSize,
  filters,
  basePath,
  lockedAccountId,
  hasFilters,
  budgetDrill,
  flowEmpty,
  canLog,
  accounts,
  incomeCategories,
  expenseCategories,
  goals,
  followedGoals = [],
  deleteNotes = {},
  deleteOrigins = {},
}: {
  transactions: TransactionWithRelations[];
  totalCount: number;
  page: number;
  totalPages: number;
  pageSize: number;
  /** The filters in the URL (parseTransactionFilters). */
  filters: TransactionFilters;
  /** The page this list sits on -- "/transactions" or "/accounts/<id>". Links keep to it. */
  basePath: string;
  /** Set on an account page: the account is the page, so it's not a filter to clear. */
  lockedAccountId?: string;
  hasFilters: boolean;
  /** Set when the filters are one budget's drill-down: names what's empty. */
  budgetDrill?: { categoryName: string; monthLabel: string };
  /** Set when a tile's drill-down has nothing in its period at all. */
  flowEmpty?: { flow: Flow; phrase: string };
  /** False when there's no active account yet -- the add-transaction form
   * isn't shown above, so the empty state has to point at /accounts. */
  canLog: boolean;
  /** For "Make this recurring" -- same shape RecurringForm's own picker needs. */
  accounts: TransactionAccountOption[];
  incomeCategories: CategoryWithGroup[];
  expenseCategories: CategoryWithGroup[];
  /** For "Make this recurring" on a transfer -- "Is this for a goal?". */
  goals: GoalOption[];
  /** Goals that follow a card, for Log again's note beside the Goal field. */
  followedGoals?: FollowedGoal[];
  /**
   * What deleting a row does to a "same bill" answer, keyed by transfer
   * group or id (sameBillDeleteNotes, lib/sameBill.ts). Said in the delete
   * confirmation, single or bulk, before anything goes.
   */
  deleteNotes?: Record<string, string>;
  /**
   * Transfers made from an entry or joined by an import, by transfer group
   * (migration 80): their delete names both entries and offers "Separate
   * them instead".
   */
  deleteOrigins?: Record<string, TransferOrigin>;
}) {
  const { pending } = useOptimisticTransactions();
  // The empty state's "Add" opens the full form from here, with the data this
  // list already has -- it never depends on the quick-add bar being mounted.
  const [addOpen, setAddOpen] = useState(false);
  const [toast, showToast] = useSaveToast();
  const [addFrom, setAddFrom] = useState<SavedSummary | null>(null);

  // Selection state -- keyed by selectionInfoFor's key, not raw ids, so a
  // transfer's single checkbox tracks as one entry regardless of how many
  // legs deleting it will actually remove. Reset only happens implicitly:
  // a filter/page change re-renders this component with a new `transactions`
  // prop from the server, which remounts nothing but leaves stale keys
  // harmless since selectionInfoFor is recomputed fresh from the new rows
  // and stale keys just won't match anything rendered.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [lastCheckedIndex, setLastCheckedIndex] = useState<number | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [bulkError, setBulkError] = useState<string>();
  const [isBulkDeleting, startBulkDelete] = useTransition();

  // The account page's own account is part of the page: a ghost for it
  // matches without the URL carrying an accountid.
  const effectiveFilters = lockedAccountId ? { ...filters, accountid: lockedAccountId } : filters;
  // "Nothing matches "coffee" in Checking": named only when one account is the scope.
  const scopeAccountName = accounts.find((a) => a.id === (lockedAccountId ?? filters.accountid))?.account_name ?? null;
  const listHref = (overrides: Parameters<typeof buildListHref>[2] = {}) =>
    buildListHref(basePath, filters, overrides);

  // Ghosts only ever belong on page 1 (newest-first) -- a row that hasn't
  // been saved yet has no real position on page 2+.
  const today = useToday();
  const ghosts = page === 1 ? pending.filter((tx) => matchesFilters(tx, effectiveFilters, today)) : [];

  // Computed unconditionally (before the empty-state early returns below) so
  // the hooks above stay unconditional too -- this is just array shaping,
  // cheap even when the page ends up rendering an EmptyState instead.
  const displayRows = buildDisplayRows(transactions);
  const selectionInfos = displayRows.map(selectionInfoFor);
  const settling = useSettlingRows(
    displayRows.map((row, i) => ({
      key: selectionInfos[i].key,
      date: row.kind === "transfer" ? row.transaction_date : row.tx.transaction_date,
    })),
    today,
  );
  const selectableKeys = selectionInfos.map((info) => info.key);

  const allSelected = selectableKeys.length > 0 && selectableKeys.every((key) => selected.has(key));
  const someSelected = selected.size > 0 && !allSelected;

  const selectedInfos = selectionInfos.filter((info) => selected.has(info.key));
  // Summed in integer cents, not JS floats -- amount is exact numeric, and
  // this total is shown back to the user, so it has to match to the cent.
  const selectedTotal =
    selectedInfos.reduce((cents, info) => cents + Math.round(info.amount * 100), 0) / 100;
  const selectedTransferCount = selectedInfos.filter((info) => info.transferGroupId !== null).length;
  const selectedForGoal = selectedInfos.filter((info) => info.forGoal).length;
  const selectedForecastNotes = selectedInfos
    .map((info) => deleteNotes[info.transferGroupId ?? info.transactionId!])
    .filter((note): note is string => note !== undefined);
  // Bulk delete can't separate (queued): it warns when the selection holds
  // transfers made from entries or joined by an import (migration 80).
  const selectedOriginWarning = bulkOriginWarning(
    selectedInfos.filter((info) => info.transferGroupId !== null && deleteOrigins[info.transferGroupId] !== undefined).length,
  );
  // An import-joined transfer's separated side needs a category of its own.
  const separateCategoryOptions = [...incomeCategories, ...expenseCategories].map((c) => ({
    id: c.id,
    name: c.category_name,
    type: c.category_type as TransactionType,
  }));

  function toggleAll(checked: boolean) {
    setSelected(checked ? new Set(selectableKeys) : new Set());
  }

  // onClick, not onChange -- a checkbox's `.checked` is already updated to
  // its new value by the time the click event fires (before change), and
  // onClick is the one that carries shiftKey. Shift-click applies that same
  // new value across the whole range since the last row clicked, matching
  // the familiar Gmail-style multi-select.
  function handleRowCheckboxClick(e: React.MouseEvent<HTMLInputElement>, index: number, key: string) {
    const checked = e.currentTarget.checked;
    setSelected((prev) => {
      const next = new Set(prev);
      if (e.shiftKey && lastCheckedIndex !== null) {
        const [start, end] = [lastCheckedIndex, index].sort((a, b) => a - b);
        for (let i = start; i <= end; i++) {
          const rowKey = selectableKeys[i];
          if (checked) next.add(rowKey);
          else next.delete(rowKey);
        }
      } else if (checked) {
        next.add(key);
      } else {
        next.delete(key);
      }
      return next;
    });
    setLastCheckedIndex(index);
  }

  function handleBulkDelete() {
    const transactionIds = selectedInfos
      .filter((info): info is Extract<SelectionInfo, { transactionId: string }> => info.transactionId !== null)
      .map((info) => info.transactionId);
    const transferGroupIds = selectedInfos
      .filter((info): info is Extract<SelectionInfo, { transferGroupId: string }> => info.transferGroupId !== null)
      .map((info) => info.transferGroupId);

    startBulkDelete(async () => {
      const result = await callAction(() => bulkDeleteTransactionsAction(transactionIds, transferGroupIds));
      if (result?.error) {
        setBulkError(result.error);
        return;
      }
      setSelected(new Set());
      setLastCheckedIndex(null);
      setConfirmOpen(false);
      setBulkError(undefined);
    });
  }

  // The full form an empty state's "Add" opens, and the toast its save leaves.
  const addOverlay = (
    <>
      {addOpen ? (
        <FullFormOverlay
          accounts={accounts.filter((a) => a.is_active)}
          incomeCategories={incomeCategories}
          expenseCategories={expenseCategories}
          goals={goals}
          followedGoals={followedGoals}
          prefill={
            addFrom
              ? logAgainPrefill(addFrom.source, {
                  accountIds: new Set(accounts.filter((a) => a.is_active).map((a) => a.id)),
                  incomeCategoryIds: new Set(incomeCategories.map((c) => c.id)),
                  expenseCategoryIds: new Set(expenseCategories.map((c) => c.id)),
                  goalIds: new Set(goals.map((g) => g.id)),
                })
              : lockedAccountId
                ? { accountid: lockedAccountId }
                : flowEmpty?.flow === "income"
                  ? { transaction_type: "Income" }
                  : undefined
          }
          onClose={() => setAddOpen(false)}
          onSaved={(_note, _bill, _money, saved) => {
            showToast(saved ?? null);
            setAddOpen(false);
          }}
        />
      ) : null}
      <div className="pointer-events-none fixed inset-x-4 bottom-6 z-50 flex flex-col items-center gap-2">
        <SaveToast summary={toast} onLogAgain={(summary) => {
            showToast(null);
            setAddFrom(summary);
            setAddOpen(true);
          }} />
      </div>
    </>
  );

  if (transactions.length === 0 && ghosts.length === 0 && page > 1 && totalCount > 0) {
    return (
      <EmptyState
        icon={<SearchLeafIllustration />}
        heading="You've gone past the last page"
        message={`These filters only match ${totalCount} transaction${totalCount === 1 ? "" : "s"}.`}
        action={
          <Link
            href={listHref({ page: "1" })}
            className="rounded text-sm font-medium text-action transition-colors duration-150 hover:text-action-hover hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
          >
            Back to page 1
          </Link>
        }
      />
    );
  }

  if (transactions.length === 0 && ghosts.length === 0) {
    if (flowEmpty) {
      const income = flowEmpty.flow === "income";
      const linkClass =
        "inline-flex min-h-11 items-center rounded text-sm font-medium text-action transition-colors duration-150 hover:text-action-hover hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 focus-visible:ring-offset-surface";
      const label = income ? "Log income" : "Log a transaction";
      return (
        <>
          <EmptyState
            icon={<SproutIllustration />}
            heading={income ? `No income logged yet ${flowEmpty.phrase}.` : `Nothing spent yet ${flowEmpty.phrase}.`}
            action={
              canLog ? (
                <button
                  type="button"
                  onClick={() => {
                    setAddFrom(null);
                    setAddOpen(true);
                  }}
                  className={linkClass}
                >
                  {label}
                </button>
              ) : (
                <Link href="/accounts" className={linkClass}>
                  Add an account
                </Link>
              )
            }
          />
          {addOverlay}
        </>
      );
    }

    if (hasFilters) {
      return (
        <EmptyState
          icon={<SearchLeafIllustration />}
          heading={
            budgetDrill
              ? `Nothing in ${budgetDrill.categoryName} for ${budgetDrill.monthLabel}`
              : filters.q
                ? `Nothing matches "${filters.q}"${scopeAccountName ? ` in ${scopeAccountName}` : ""}`
                : "Nothing matches these filters"
          }
          message={
            budgetDrill
              ? "Nothing has been spent here this month."
              : filters.q
                ? "Try another word, or clear the filters."
                : "Try a wider date range, or clear a filter to see more."
          }
          action={
            <Link
              href={basePath}
              className="rounded text-sm font-medium text-action transition-colors duration-150 hover:text-action-hover hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              Clear filters
            </Link>
          }
        />
      );
    }

    if (!canLog) {
      return (
        <EmptyState
          icon={<SproutIllustration />}
          heading="This is where it all shows up"
          message="Add an account first, then log a transaction against it and this list starts filling in."
          action={
            <Link
              href="/accounts"
              className="rounded text-sm font-medium text-action transition-colors duration-150 hover:text-action-hover hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              Add an account
            </Link>
          }
        />
      );
    }

    return (
      <>
      <EmptyState
        icon={<SproutIllustration />}
        heading="Nothing logged yet"
        message="Add your first one, or import a file from your bank."
        action={
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setAddFrom(null);
                setAddOpen(true);
              }}
              className={buttonClass("primary")}
            >
              Add
            </button>
            <Link
              href={lockedAccountId ? `/import?account=${lockedAccountId}` : "/import?from=transactions"}
              className="inline-flex min-h-11 items-center justify-center rounded-full border border-hairline bg-surface-raised px-4 py-2 text-sm font-semibold text-ink transition-colors duration-150 hover:bg-page focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              Import
            </Link>
          </div>
        }
      />
      {addOverlay}
      </>
    );
  }

  return (
    <>
      {selected.size > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hairline bg-surface-raised px-4 py-3">
          <p className="text-sm font-medium text-ink">
            {selected.size} selected
          </p>
          <div className="flex items-center gap-3">
            {bulkError ? <span className="text-sm text-critical">{bulkError}</span> : null}
            <button
              type="button"
              onClick={() => {
                setSelected(new Set());
                setLastCheckedIndex(null);
                setBulkError(undefined);
              }}
              className="rounded text-sm font-medium text-ink-secondary transition-colors duration-150 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 focus-visible:ring-offset-surface-raised"
            >
              Clear
            </button>
            <Button
              type="button"
              variant="critical"
              onClick={() => setConfirmOpen(true)}
              className="inline-flex items-center gap-1.5"
            >
              <TrashIcon className="h-4 w-4" />
              Delete
            </Button>
          </div>
        </div>
      ) : null}

      {/* `relative` contains the sr-only <th> spans: sr-only is
          position:absolute, and with no positioned ancestor they escape this
          scroll container and land ~700px out, dragging the page into a
          horizontal scroll on mobile. */}
      <div className="relative overflow-x-auto rounded-2xl border border-hairline bg-surface">
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-hairline text-left text-xs font-medium uppercase tracking-wide text-ink-muted">
              <th className="w-10 px-4 py-3">
                <input
                  type="checkbox"
                  aria-label="Select all visible transactions"
                  checked={allSelected}
                  ref={(el) => {
                    if (el) el.indeterminate = someSelected;
                  }}
                  onChange={(e) => toggleAll(e.target.checked)}
                  className={checkboxClassName}
                />
              </th>
              <th className="px-4 py-3 font-medium">Date</th>
              <th className="px-4 py-3 font-medium">Description</th>
              <th className="px-4 py-3 font-medium">Category</th>
              <th className="px-4 py-3 font-medium">Account</th>
              <th className={`px-4 py-3 text-right font-medium ${AMOUNT_CELL}`}>Amount</th>
              <th className="px-4 py-3">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {ghosts.map((tx) => {
              const isError = tx.status === "error";
              return (
                <tr
                  key={tx.clientId}
                  aria-busy={tx.status === "pending"}
                  className={
                    isError
                      ? "motion-safe:animate-[row-out_400ms_ease-in_800ms_forwards] bg-critical/10"
                      : "motion-safe:animate-[row-pending-pulse_1.4s_ease-in-out_infinite] opacity-60"
                  }
                >
                  <td className="px-4 py-3" />
                  <td className="whitespace-nowrap px-4 py-3 text-ink-secondary">
                    {formatDate(tx.transaction_date)}
                  </td>
                  <td className="px-4 py-3 text-ink">{tx.description}</td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-2 text-ink-secondary">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: categoryColorVar(tx.category_color) }}
                        aria-hidden="true"
                      />
                      {tx.category_name ?? "Uncategorized"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-ink-secondary">{tx.account_name ?? "—"}</td>
                  <td className={`px-4 py-3 text-right ${AMOUNT_CELL}`}>
                    <Amount amount={tx.amount} type={tx.transaction_type} column />
                  </td>
                  <td className={`px-4 py-3 text-right text-xs ${isError ? "text-ink-secondary" : "text-ink-muted"}`}>
                    {isError ? "Couldn't save" : "Saving…"}
                  </td>
                </tr>
              );
            })}
            {displayRows.map((row, index) => {
              const { key } = selectionInfos[index];
              const isSelected = selected.has(key);
              const datedAhead = isDatedAhead(
                row.kind === "transfer" ? row.transaction_date : row.tx.transaction_date,
                today,
              );
              const stateClass = rowStateClass(datedAhead, settling.has(key));
              const checkbox = (
                <td className="row-rail px-4 py-3">
                  <input
                    type="checkbox"
                    aria-label={`Select transaction: ${row.kind === "transfer" ? row.description : row.tx.description}`}
                    checked={isSelected}
                    onChange={() => {}}
                    onClick={(e) => handleRowCheckboxClick(e, index, key)}
                    className={checkboxClassName}
                  />
                </td>
              );

              if (row.kind === "transfer") {
                return (
                  <tr
                    key={`transfer-${row.transferGroupId}`}
                    className={`group transition-colors duration-150 hover:bg-surface-raised ${stateClass}`}
                  >
                    {checkbox}
                    <td className="whitespace-nowrap px-4 py-3 text-ink-secondary">
                      {formatDate(row.transaction_date)}
                    </td>
                    <td className="px-4 py-3 text-ink">
                      {row.description}
                      {datedAhead ? <DatedAheadChip date={row.transaction_date} /> : null}
                      {row.isEstimated ? <ApproximateTag /> : null}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-2 text-ink-secondary">
                        <TransferIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        Transfer
                      </span>
                    </td>
                    <td className="px-4 py-3 text-ink-secondary">
                      <span className="inline-flex flex-wrap items-center gap-x-1.5">
                        {row.fromAccountId ? (
                          <AccountLink accountId={row.fromAccountId} className="text-ink-secondary">
                            {row.fromAccountName ?? "…"}
                          </AccountLink>
                        ) : (
                          (row.fromAccountName ?? "…")
                        )}
                        <span aria-hidden="true">→</span>
                        <span className="sr-only">to</span>
                        {row.toAccountId ? (
                          <AccountLink accountId={row.toAccountId} className="text-ink-secondary">
                            {row.toAccountName ?? "…"}
                          </AccountLink>
                        ) : (
                          (row.toAccountName ?? "…")
                        )}
                      </span>
                    </td>
                    <td className={`px-4 py-3 text-right ${AMOUNT_CELL}`}>
                      <span className="font-medium tabular-nums text-ink">{formatCurrency(row.amount)}</span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
                        {/* Already-generated legs (recurringid set) don't
                            offer this -- making a recurring row recurring
                            again is meaningless. Also needs both legs' own
                            account ids, not just their display names, which
                            can be missing if the pair split across a page
                            boundary (see buildDisplayRows). */}
                        {row.recurringid === null && row.fromAccountId && row.toAccountId ? (
                          <MakeRecurringButton
                            prefill={{
                              description: row.description,
                              amount: row.amount,
                              kind: "Transfer",
                              categoryid: null,
                              accountid: row.fromAccountId,
                              to_accountid: row.toAccountId,
                              sourceTransactionId: row.id,
                              sourceDate: row.transaction_date,
                            }}
                            incomeCategories={incomeCategories}
                            expenseCategories={expenseCategories}
                            accounts={accounts}
                            goals={goals}
                          />
                        ) : null}
                        {row.fromAccountId && row.toAccountId ? (
                          <LogAgainButton
                            source={{
                              kind: "transfer",
                              description: row.description,
                              amount: row.amount,
                              fromAccountId: row.fromAccountId,
                              toAccountId: row.toAccountId,
                              goalid: row.goalid,
                            }}
                            accounts={accounts}
                            incomeCategories={incomeCategories}
                            expenseCategories={expenseCategories}
                            goals={goals}
                            followedGoals={followedGoals}
                          />
                        ) : null}
                        <Link
                          href={`/transactions/${row.id}/edit`}
                          className="inline-flex min-h-11 items-center justify-end rounded text-sm font-medium text-ink-secondary transition-colors duration-150 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                        >
                          Edit
                        </Link>
                        <DeleteTransactionButton
                          id={row.id}
                          description={row.description}
                          amount={row.amount}
                          transactionType="Expense"
                          transactionDate={row.transaction_date}
                          transferGroupId={row.transferGroupId}
                          forecastNote={deleteNotes[row.transferGroupId]}
                          goalName={row.goalName}
                          origin={deleteOrigins[row.transferGroupId]}
                          categoryOptions={separateCategoryOptions}
                          redirectToList={false}
                        />
                      </div>
                    </td>
                  </tr>
                );
              }

              const tx = row.tx;
              return (
                <tr
                  key={tx.id}
                  className={`group transition-colors duration-150 hover:bg-surface-raised ${stateClass}`}
                >
                  {checkbox}
                  <td className="whitespace-nowrap px-4 py-3 text-ink-secondary">
                    {formatDate(tx.transaction_date)}
                  </td>
                  <td className="px-4 py-3 text-ink">
                    {tx.description}
                    {datedAhead ? <DatedAheadChip date={tx.transaction_date} /> : null}
                    {tx.is_estimated ? <ApproximateTag /> : null}
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-2 text-ink-secondary">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: categoryColorVar(tx.category_color) }}
                        aria-hidden="true"
                      />
                      {tx.category_name ?? "Uncategorized"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-ink-secondary">
                    {tx.account_name ? (
                      <AccountLink accountId={tx.accountid} className="text-ink-secondary">
                        {tx.account_name}
                      </AccountLink>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className={`px-4 py-3 text-right ${AMOUNT_CELL}`}>
                    <Amount amount={Number(tx.amount)} type={tx.transaction_type as TransactionType} column />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
                      {/* Not on a row a schedule already generated
                          (recurringid set) -- making a recurring
                          transaction recurring again is meaningless. */}
                      {tx.recurringid === null ? (
                        <MakeRecurringButton
                          prefill={{
                            description: tx.description,
                            amount: Number(tx.amount),
                            kind: tx.transaction_type as "Income" | "Expense",
                            categoryid: tx.categoryid,
                            accountid: tx.accountid,
                            to_accountid: null,
                            sourceTransactionId: tx.id,
                            sourceDate: tx.transaction_date,
                          }}
                          incomeCategories={incomeCategories}
                          expenseCategories={expenseCategories}
                          accounts={accounts}
                          goals={goals}
                        />
                      ) : null}
                      {/* A non-transfer always has a category
                          (transactions_category_required); the guard is
                          for the type, not a case that occurs. */}
                      {tx.categoryid ? (
                        <LogAgainButton
                          source={{
                            kind: "single",
                            description: tx.description,
                            amount: Number(tx.amount),
                            transaction_type: tx.transaction_type as "Income" | "Expense",
                            categoryid: tx.categoryid,
                            accountid: tx.accountid,
                            goalid: tx.goalid,
                          }}
                          accounts={accounts}
                          incomeCategories={incomeCategories}
                          expenseCategories={expenseCategories}
                          goals={goals}
                          followedGoals={followedGoals}
                        />
                      ) : null}
                      <Link
                        href={`/transactions/${tx.id}/edit`}
                        className="inline-flex min-h-11 items-center justify-end rounded text-sm font-medium text-ink-secondary transition-colors duration-150 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
                      >
                        Edit
                      </Link>
                      <DeleteTransactionButton
                        id={tx.id}
                        description={tx.description}
                        amount={tx.amount}
                        transactionType={tx.transaction_type as TransactionType}
                        transactionDate={tx.transaction_date}
                        transferGroupId={tx.transfer_group_id}
                        forecastNote={deleteNotes[tx.transfer_group_id ?? tx.id]}
                        goalName={tx.goal_name}
                        origin={tx.transfer_group_id ? deleteOrigins[tx.transfer_group_id] : undefined}
                        categoryOptions={separateCategoryOptions}
                        redirectToList={false}
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title={`Delete ${selected.size} transaction${selected.size === 1 ? "" : "s"} totalling ${formatCurrency(selectedTotal)}?`}
        description={`${
          selectedTransferCount === 0
            ? "This can't be undone -- these transactions will be permanently removed."
            : `This can't be undone -- these transactions will be permanently removed. ${
                selectedTransferCount === 1
                  ? "1 of these is a transfer"
                  : `${selectedTransferCount} of these are transfers`
              }, and ${selectedTransferCount === 1 ? "its matching leg" : "their matching legs"} will also be deleted.`
        }${selectedForecastNotes.map((note) => ` ${note}`).join("")}${
          selectedForGoal === 0
            ? ""
            : selectedForGoal === 1
              ? " 1 of these counts toward a goal, and comes off it."
              : ` ${selectedForGoal} of these count toward goals, and come off them.`
        }${selectedOriginWarning ? ` ${selectedOriginWarning}` : ""}`}
        confirmLabel={isBulkDeleting ? "Deleting…" : "Delete"}
        confirmIcon={<TrashIcon className="h-4 w-4" />}
        cancelLabel="Cancel"
        tone="critical"
        onConfirm={handleBulkDelete}
        onCancel={() => setConfirmOpen(false)}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-ink-secondary">
        <p>
          Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, totalCount)} of {totalCount}
        </p>
        <div className="flex items-center gap-3">
          {/* The inactive end stays readable: plain ink-muted (4.70:1 light,
              5.46:1 dark), no opacity -- opacity-50 took it to 1.96:1. It is
              marked a disabled link so it reads as unavailable, not as text. */}
          {page > 1 ? (
            <Link
              href={listHref({ page: String(page - 1) })}
              className="rounded font-medium text-ink-secondary transition-colors duration-150 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 focus-visible:ring-offset-page"
            >
              Previous
            </Link>
          ) : (
            <span role="link" aria-disabled="true" className="font-medium text-ink-muted">Previous</span>
          )}
          <span className="text-ink-muted">
            Page {page} of {totalPages}
          </span>
          {page < totalPages ? (
            <Link
              href={listHref({ page: String(page + 1) })}
              className="rounded font-medium text-ink-secondary transition-colors duration-150 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2 focus-visible:ring-offset-page"
            >
              Next
            </Link>
          ) : (
            <span role="link" aria-disabled="true" className="font-medium text-ink-muted">Next</span>
          )}
        </div>
      </div>
    </>
  );
}
