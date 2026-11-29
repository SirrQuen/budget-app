import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/database.types";
import { describeReadError, describeWriteError, sessionUserId } from "@/lib/db/errors";
import { buildSearchOr, escapeLike, MAX_SEARCH_LENGTH } from "@/lib/transactionFilters";
import { NO_ANCHOR_ANSWER, type AnchorAnswerColumns, type AnchorPreview } from "@/lib/anchorAnswer";
import type { ExportRow } from "@/lib/transactionExport";
import type { FlowRow } from "@/lib/flowSummary";
import { RECENT_DAYS, type RecentRow } from "@/lib/logAgain";
import { addDaysISO } from "@/lib/date";
import type { CardLine } from "@/lib/cardBreakdown";

type TransactionRow = Database["public"]["Tables"]["transactions"]["Row"];
type TransactionInsert = Database["public"]["Tables"]["transactions"]["Insert"];
type TransactionUpdate = Database["public"]["Tables"]["transactions"]["Update"];

export type TransactionType = "Income" | "Expense";

export type TransactionWithRelations = TransactionRow & {
  category_name: string | null;
  category_color: string | null;
  account_name: string | null;
  /** The goal this row is for (goalid, migration 69), named for the delete confirmation. */
  goal_name: string | null;
};

// The edit page's read: the row plus whether it counts toward its
// account's balance, answered in SQL (counts_toward_balance, migration 48).
export type TransactionForEdit = TransactionWithRelations & {
  counts_toward_balance: boolean | null;
};

export type DbResult<T> = { data: T; error: null } | { data: null; error: string };

export const TRANSACTIONS_PAGE_SIZE = 50;

export type ListTransactionsOptions = {
  dateFrom?: string;
  dateTo?: string;
  categoryid?: string;
  accountid?: string;
  transaction_type?: TransactionType;
  /** Only rows that belong to a transfer group. */
  transfersOnly?: boolean;
  /** Only rows that don't belong to a transfer group. */
  excludeTransfers?: boolean;
  /**
   * Free-text search: description, notes, category name, account name, or an
   * exact amount. Composes with every other filter. Server-side.
   */
  q?: string;
  /**
   * Only the rows behind one line of a followed card's breakdown
   * (card_goal_line_transactions(), migration 83). The other filters
   * narrow it.
   */
  cardLine?: { goalId: string; line: CardLine };
  /** 1-indexed. Defaults to 1. */
  page?: number;
};

export type TransactionsPage = {
  transactions: TransactionWithRelations[];
  totalCount: number;
  /**
   * Set when PostgREST's `max-rows` ceiling truncated the read: the list can
   * only reach the most recent `transactionsShown` of `transactionsTotal`
   * rows, and the older ones aren't available here. null in the normal case,
   * where the whole matching history came back.
   */
  truncation: { transactionsShown: number; transactionsTotal: number } | null;
};

// categoryid has FK relationships to several relations (categories, plus a
// couple of reporting views) -- naming "categories"/"accounts" explicitly
// picks the base-table relationship, not the views.
const TRANSACTION_SELECT =
  "*, category:categories(category_name, color), account:accounts(account_name), goal:goals!transactions_goalid_fkey(goal_name)";

type RawTransactionRow = TransactionRow & {
  category: { category_name: string; color: string | null } | null;
  account: { account_name: string } | null;
  goal: { goal_name: string } | null;
};

function flatten(row: RawTransactionRow): TransactionWithRelations {
  const { category, account, goal, ...rest } = row;
  return {
    ...rest,
    category_name: category?.category_name ?? null,
    category_color: category?.color ?? null,
    account_name: account?.account_name ?? null,
    goal_name: goal?.goal_name ?? null,
  };
}

type UnitKeyRow = {
  id: string;
  transaction_date: string;
  created_at: string;
  transfer_group_id: string | null;
};

// A transfer is two rows sharing transfer_group_id, but must count and page
// as one unit -- otherwise totalCount double-counts every transfer, and
// row-based range() pagination can split a transfer's two legs across a
// page boundary. This groups by coalesce(transfer_group_id, id), in the
// same order the page renders, and returns each unit's row ids.
function groupIntoUnits(rows: UnitKeyRow[]): { unitKeys: string[]; idsByUnit: Map<string, string[]> } {
  const unitKeys: string[] = [];
  const idsByUnit = new Map<string, string[]>();
  for (const row of rows) {
    const unitKey = row.transfer_group_id ?? row.id;
    let ids = idsByUnit.get(unitKey);
    if (!ids) {
      ids = [];
      idsByUnit.set(unitKey, ids);
      unitKeys.push(unitKey);
    }
    ids.push(row.id);
  }
  return { unitKeys, idsByUnit };
}

/** The filters a transaction read can carry -- the list's, and the export's. */
export type TransactionFilterOptions = Pick<
  ListTransactionsOptions,
  | "dateFrom"
  | "dateTo"
  | "categoryid"
  | "accountid"
  | "transaction_type"
  | "transfersOnly"
  | "excludeTransfers"
  | "q"
  | "cardLine"
>;

function transactionsSelect(
  supabase: Awaited<ReturnType<typeof createClient>>,
  columns: string,
  count?: "exact",
) {
  return supabase.from("transactions").select(columns, count ? { count } : undefined);
}

/**
 * THE filter query: `select(columns)` on transactions with every filter
 * applied -- account, category, type, date range, text. The list and the CSV
 * export both read through it, so what the export holds is exactly what the
 * list's filters select; there is no second implementation to drift. The
 * caller adds order and range. Errors come back as text, never thrown.
 */
async function selectFiltered(
  supabase: Awaited<ReturnType<typeof createClient>>,
  opts: TransactionFilterOptions,
  columns: string,
  count?: "exact",
) {
  // A card line's rows come from the breakdown's own classifier, as
  // transactions rows, so every filter below applies to them unchanged.
  let query = opts.cardLine
    ? (supabase
        .rpc("card_goal_line_transactions", { p_goal_id: opts.cardLine.goalId, p_line: opts.cardLine.line }, count ? { count } : undefined)
        .select(columns) as unknown as ReturnType<typeof transactionsSelect>)
    : transactionsSelect(supabase, columns, count);

  if (opts.dateFrom) {
    query = query.gte("transaction_date", opts.dateFrom);
  }
  if (opts.dateTo) {
    query = query.lte("transaction_date", opts.dateTo);
  }
  if (opts.categoryid) {
    query = query.eq("categoryid", opts.categoryid);
  }
  if (opts.accountid) {
    query = query.eq("accountid", opts.accountid);
  }
  if (opts.transaction_type) {
    query = query.eq("transaction_type", opts.transaction_type);
  }
  const q = opts.q?.trim().slice(0, MAX_SEARCH_LENGTH);
  if (q) {
    // Category and account names live in other tables: find which ones
    // matched, then filter this table by their ids alongside its own
    // columns. Both lookups are RLS-scoped to the person's own rows.
    const pattern = `%${escapeLike(q)}%`;
    const [categoriesRes, accountsRes] = await Promise.all([
      supabase.from("categories").select("id").ilike("category_name", pattern),
      supabase.from("accounts").select("id").ilike("account_name", pattern),
    ]);
    if (categoriesRes.error) {
      return { query: null, error: describeReadError(categoriesRes.error, "transactions") };
    }
    if (accountsRes.error) {
      return { query: null, error: describeReadError(accountsRes.error, "transactions") };
    }
    query = query.or(
      buildSearchOr(
        q,
        categoriesRes.data.map((c) => c.id),
        accountsRes.data.map((a) => a.id),
      ),
    );
  }
  if (opts.transfersOnly) {
    query = query.not("transfer_group_id", "is", null);
  }
  if (opts.excludeTransfers) {
    query = query.is("transfer_group_id", null);
  }
  return { query, error: null };
}

// Filters live in the caller's URL search params (see the transactions
// page), not component state -- this stays a plain data-layer read with no
// notion of "current" filters, so every filtered view is a linkable,
// server-rendered URL.
export async function listTransactions(
  opts: ListTransactionsOptions = {},
): Promise<DbResult<TransactionsPage>> {
  const supabase = await createClient();

  const page = opts.page && opts.page > 0 ? opts.page : 1;

  // Pass 1: just enough columns to determine unit order and grouping for
  // every row matching the filters -- not the full page's worth of data,
  // since a transfer's pair might sit outside whatever raw range() would've
  // covered. PostgREST's own count is a raw-row count, so it can't answer
  // "how many units" either; counting is done in JS below instead.
  // count:"exact" is a raw-row count (a transfer is two rows). Compared
  // against keyRows.length -- also raw rows -- it's how truncation is
  // detected below, with no magic threshold: whatever the project's
  // max-rows ceiling is, keyRows.length lands exactly on it and count runs
  // past it.
  const filtered = await selectFiltered(
    supabase,
    opts,
    "id, transaction_date, created_at, transfer_group_id",
    "exact",
  );
  if (filtered.error !== null) return { data: null, error: filtered.error };
  const keyQuery = filtered.query
    .order("transaction_date", { ascending: false })
    .order("created_at", { ascending: false });

  const {
    data: keyRows,
    error: keyError,
    count: rawRowCount,
  } = await keyQuery.returns<UnitKeyRow[]>();
  if (keyError) {
    return { data: null, error: describeReadError(keyError, "transactions") };
  }

  // PostgREST caps a range-less result at the project's max-rows setting and
  // returns 206, not an error -- so without this check a heavy user would
  // page through a partial history behind a confidently wrong total, with
  // nothing saying rows were missing. keyRows is newest-first, so what's
  // dropped is the oldest. Hand the caller the numbers for an honest banner
  // rather than blanking the page or lying in the footer.
  const truncation =
    rawRowCount !== null && keyRows.length < rawRowCount
      ? { transactionsShown: keyRows.length, transactionsTotal: rawRowCount }
      : null;

  const { unitKeys, idsByUnit } = groupIntoUnits(keyRows);
  // Exact when the whole history came back; when truncated, the count of
  // units actually reachable through pagination (every one still resolves).
  const totalCount = unitKeys.length;

  const from = (page - 1) * TRANSACTIONS_PAGE_SIZE;
  const pageUnitKeys = unitKeys.slice(from, from + TRANSACTIONS_PAGE_SIZE);
  const pageIds = pageUnitKeys.flatMap((key) => idsByUnit.get(key)!);

  // A filter on account, category or text can match only ONE leg of a
  // transfer (the Expense leg sits on the source account, the Income leg on
  // the destination). A transfer is one thing with two legs, so a unit on
  // this page brings both -- the list shows "Checking -> Visa", never half.
  const transferGroupIds = new Set(
    keyRows.flatMap((r) => (r.transfer_group_id ? [r.transfer_group_id] : [])),
  );
  const pageGroupIds = pageUnitKeys.filter((key) => transferGroupIds.has(key));
  if (pageGroupIds.length > 0) {
    const { data: legRows, error: legError } = await supabase
      .from("transactions")
      .select("id")
      .in("transfer_group_id", pageGroupIds);
    if (legError) {
      return { data: null, error: describeReadError(legError, "transactions") };
    }
    const have = new Set(pageIds);
    for (const leg of legRows) if (!have.has(leg.id)) pageIds.push(leg.id);
  }

  // Past the last page (a stale bookmark, or rows deleted since) -- nothing
  // to fetch, but still a real totalCount rather than a DB error.
  if (pageIds.length === 0) {
    return { data: { transactions: [], totalCount, truncation }, error: null };
  }

  // Pass 2: full data for exactly the rows this page needs -- both legs of
  // every transfer unit on it, one row for everything else.
  const { data, error } = await supabase
    .from("transactions")
    .select(TRANSACTION_SELECT)
    .in("id", pageIds)
    .order("transaction_date", { ascending: false })
    .order("created_at", { ascending: false })
    .returns<RawTransactionRow[]>();

  if (error) {
    return { data: null, error: describeReadError(error, "transactions") };
  }

  return { data: { transactions: data.map(flatten), totalCount, truncation }, error: null };
}

const FLOW_PAGE_SIZE = 1000;

/**
 * Every row a filter set selects, amounts and categories only -- what a flow
 * drill-down's summary adds up (lib/flowSummary.ts). Read through
 * selectFiltered(), the list's own query, and paged to the end, so a total
 * never stops at the project's row ceiling: a short read is an error, never
 * a smaller figure.
 */
export async function listFlowRows(opts: TransactionFilterOptions): Promise<DbResult<FlowRow[]>> {
  const supabase = await createClient();
  const rows: FlowRow[] = [];
  let expected: number | null = null;

  for (;;) {
    const filtered = await selectFiltered(
      supabase,
      opts,
      "amount, categoryid, category:categories(category_name)",
      rows.length === 0 ? "exact" : undefined,
    );
    if (filtered.error !== null) return { data: null, error: filtered.error };
    const { data, error, count } = await filtered.query
      .order("id", { ascending: true })
      .range(rows.length, rows.length + FLOW_PAGE_SIZE - 1)
      .returns<{ amount: number; categoryid: string | null; category: { category_name: string } | null }[]>();

    if (error) {
      return { data: null, error: describeReadError(error, "transactions") };
    }
    if (expected === null) expected = count ?? 0;
    for (const r of data) {
      rows.push({ amount: r.amount, categoryid: r.categoryid, categoryName: r.category?.category_name ?? null });
    }
    if (data.length === 0 || rows.length >= expected) break;
  }

  if (rows.length !== expected) {
    console.error(`[flow] read ${rows.length} of ${expected} transactions`);
    return { data: null, error: "Your transactions changed while we were adding them up. Refresh the page." };
  }
  return { data: rows, error: null };
}

// head:true means no rows come back over the wire -- just the count, cheap
// enough to call after every create to check for the first-transaction
// milestone.
export async function getTransactionCount(): Promise<DbResult<number>> {
  const supabase = await createClient();

  const { count, error } = await supabase
    .from("transactions")
    .select("id", { count: "exact", head: true });

  if (error) {
    return { data: null, error: describeReadError(error, "transactions") };
  }

  return { data: count ?? 0, error: null };
}

// When the newest OTHER transaction was created (every row except `excludeIds`,
// the ones just saved), or null when there is none. Read-only: it answers
// "was there anything created today before this?" for the save's response
// (lib/firstToday.ts) -- the answer is derived, never stored.
export async function getLatestCreatedAtExcluding(excludeIds: string[]): Promise<DbResult<string | null>> {
  const supabase = await createClient();

  let query = supabase.from("transactions").select("created_at").order("created_at", { ascending: false }).limit(1);
  if (excludeIds.length > 0) query = query.not("id", "in", `(${excludeIds.join(",")})`);
  const { data, error } = await query.maybeSingle();

  if (error) {
    return { data: null, error: describeReadError(error, "transactions") };
  }

  return { data: data?.created_at ?? null, error: null };
}

// null means there's no such transaction for this user: a bad id, a row
// deleted in another tab, or another user's row (RLS hides it). Absence is
// legitimate here, so .maybeSingle() -- an error is a real load failure.
export async function getTransaction(
  id: string,
): Promise<DbResult<TransactionForEdit | null>> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("transactions")
    .select(`${TRANSACTION_SELECT}, counts_toward_balance`)
    .eq("id", id)
    .maybeSingle()
    .returns<(RawTransactionRow & { counts_toward_balance: boolean | null }) | null>();

  if (error) {
    return { data: null, error: describeReadError(error, "transaction") };
  }

  return {
    data: data ? { ...flatten(data), counts_toward_balance: data.counts_toward_balance } : null,
    error: null,
  };
}

export type CreateTransactionInput = Omit<
  TransactionInsert,
  "userid" | "id" | "created_at" | "updated_at"
> & {
  categoryid: string;
  transaction_type: TransactionType;
};

export async function createTransaction(
  input: CreateTransactionInput,
): Promise<DbResult<TransactionRow>> {
  const supabase = await createClient();

  const session = sessionUserId(await supabase.auth.getClaims(), "transaction");
  if (session.userid === null) {
    return { data: null, error: session.error };
  }
  const { userid } = session;

  // Pre-check so a mismatched category/type pair gets a readable error
  // instead of the DB trigger's raw errcode 23514 exception. The trigger
  // (enforce_category_type) still enforces this at the DB layer regardless.
  const { data: category, error: categoryError } = await supabase
    .from("categories")
    .select("category_type")
    .eq("id", input.categoryid)
    .single();

  if (categoryError) {
    return { data: null, error: describeWriteError(categoryError, "transaction") };
  }

  if (category.category_type !== input.transaction_type) {
    return {
      data: null,
      error: `Category is ${category.category_type} but transaction is ${input.transaction_type}.`,
    };
  }

  const { data, error } = await supabase
    .from("transactions")
    .insert({ ...input, userid })
    .select()
    .single();

  if (error) {
    // 23505 on transactions_userid_idempotency_key_key means this exact
    // idempotency_key was already inserted -- a retry of a request that
    // already succeeded, not a new transaction. Return the original row
    // instead of surfacing a "duplicate" error the user didn't cause.
    if (error.code === "23505" && input.idempotency_key) {
      const { data: existing, error: existingError } = await supabase
        .from("transactions")
        .select()
        .eq("userid", userid)
        .eq("idempotency_key", input.idempotency_key)
        .single();

      if (existingError) {
        return { data: null, error: describeWriteError(existingError, "transaction") };
      }
      return { data: existing, error: null };
    }

    return { data: null, error: describeWriteError(error, "transaction") };
  }

  return { data, error: null };
}

export type UpdateTransactionPatch = Omit<
  TransactionUpdate,
  "id" | "userid" | "created_at" | "updated_at"
>;

export async function updateTransaction(
  id: string,
  patch: UpdateTransactionPatch,
): Promise<DbResult<TransactionRow>> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("transactions")
    .update(patch)
    .eq("id", id)
    .select()
    .single();

  if (error) {
    return { data: null, error: describeWriteError(error, "transaction") };
  }

  return { data, error: null };
}

export async function deleteTransaction(id: string): Promise<DbResult<{ id: string }>> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("transactions")
    .delete()
    .eq("id", id)
    .select("id")
    .single();

  if (error) {
    return { data: null, error: describeWriteError(error, "transaction") };
  }

  return { data, error: null };
}

export type MerchantCategorySuggestion = {
  categoryid: string;
  category_name: string;
  color: string | null;
};

type MerchantMatchRow = {
  categoryid: string;
  category: { category_name: string; color: string | null } | null;
};

// Postgres's default LIKE/ILIKE escape character is backslash -- without
// escaping, a merchant string containing literal "%" or "_" would corrupt
// the wildcard pattern instead of matching those characters literally.
function escapeLikePattern(value: string): string {
  return value.replace(/[%_\\]/g, (c) => `\\${c}`);
}

// Looks at this user's own past transactions only -- RLS scopes both
// queries, no manual userid filter needed. Searches merchant and
// description separately (merchant is optional on the full form, so older
// rows may only carry the text in description) and picks whichever
// category shows up most often across the two, most recent history first.
export async function suggestCategoryForMerchant(
  merchant: string,
  transactionType: TransactionType,
): Promise<DbResult<MerchantCategorySuggestion | null>> {
  const supabase = await createClient();

  const trimmed = merchant.trim();
  if (!trimmed) {
    return { data: null, error: null };
  }

  const pattern = `%${escapeLikePattern(trimmed)}%`;
  const select = "categoryid, category:categories(category_name, color)";

  const [byMerchant, byDescription] = await Promise.all([
    supabase
      .from("transactions")
      .select(select)
      .eq("transaction_type", transactionType)
      .ilike("merchant", pattern)
      .order("transaction_date", { ascending: false })
      .limit(50)
      .returns<MerchantMatchRow[]>(),
    supabase
      .from("transactions")
      .select(select)
      .eq("transaction_type", transactionType)
      .ilike("description", pattern)
      .order("transaction_date", { ascending: false })
      .limit(50)
      .returns<MerchantMatchRow[]>(),
  ]);

  if (byMerchant.error) {
    return { data: null, error: describeReadError(byMerchant.error, "transactions") };
  }
  if (byDescription.error) {
    return { data: null, error: describeReadError(byDescription.error, "transactions") };
  }

  const counts = new Map<string, { count: number; category_name: string; color: string | null }>();
  for (const row of [...byMerchant.data, ...byDescription.data]) {
    if (!row.category) continue;
    const existing = counts.get(row.categoryid);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(row.categoryid, {
        count: 1,
        category_name: row.category.category_name,
        color: row.category.color,
      });
    }
  }

  let best: (MerchantCategorySuggestion & { count: number }) | null = null;
  for (const [categoryid, entry] of counts) {
    if (!best || entry.count > best.count) {
      best = { categoryid, count: entry.count, category_name: entry.category_name, color: entry.color };
    }
  }

  return {
    data: best ? { categoryid: best.categoryid, category_name: best.category_name, color: best.color } : null,
    error: null,
  };
}

export type CreateTransferInput = {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  date: string;
  description: string;
  notes?: string | null;
  /** Each leg's pre-anchor answer (migration 62) -- two accounts, two anchors. */
  fromAnchorAnswer?: AnchorAnswerColumns;
  toAnchorAnswer?: AnchorAnswerColumns;
  /**
   * The goal this transfer is for (migration 69). Rides on the Expense leg
   * only -- the database refuses it on the Income leg
   * (transactions_goal_expense_only).
   */
  goalid?: string | null;
  // Rides on the outgoing leg only: the unique index is (userid,
  // idempotency_key), so both legs can't carry it. One leg is enough -- the
  // two are inserted in one statement, so if that leg exists, so does the
  // transfer.
  idempotency_key?: string | null;
};

// A transfer is two legs sharing a transfer_group_id: an Expense on the
// source account, an Income on the destination, no category on either.
// Inserted together in a single call so a failure can't leave a half-transfer
// -- two separate inserts would risk exactly that.
export async function createTransfer(
  input: CreateTransferInput,
): Promise<DbResult<TransactionRow[]>> {
  if (input.fromAccountId === input.toAccountId) {
    return { data: null, error: "Choose two different accounts for a transfer." };
  }

  const supabase = await createClient();

  const session = sessionUserId(await supabase.auth.getClaims(), "transaction");
  if (session.userid === null) {
    return { data: null, error: session.error };
  }
  const { userid } = session;

  const transfer_group_id = crypto.randomUUID();

  const legOut: TransactionInsert = {
    userid,
    accountid: input.fromAccountId,
    categoryid: null,
    amount: input.amount,
    transaction_type: "Expense",
    transaction_date: input.date,
    description: input.description,
    notes: input.notes ?? null,
    transfer_group_id,
    idempotency_key: input.idempotency_key ?? null,
    goalid: input.goalid ?? null,
    ...(input.fromAnchorAnswer ?? NO_ANCHOR_ANSWER),
  };

  const legIn: TransactionInsert = {
    userid,
    accountid: input.toAccountId,
    categoryid: null,
    amount: input.amount,
    transaction_type: "Income",
    transaction_date: input.date,
    description: input.description,
    notes: input.notes ?? null,
    transfer_group_id,
    ...(input.toAnchorAnswer ?? NO_ANCHOR_ANSWER),
  };

  const { data, error } = await supabase
    .from("transactions")
    .insert([legOut, legIn])
    .select();

  if (error) {
    // Same as createTransaction: a retry of a transfer that already landed.
    // Return its two legs rather than a duplicate error.
    if (error.code === "23505" && input.idempotency_key) {
      const { data: existingOut, error: outError } = await supabase
        .from("transactions")
        .select("transfer_group_id")
        .eq("userid", userid)
        .eq("idempotency_key", input.idempotency_key)
        .single();

      if (outError) {
        return { data: null, error: describeWriteError(outError, "transfer") };
      }
      if (existingOut.transfer_group_id === null) {
        // The key belongs to a plain transaction. Keys are minted per
        // submission, so this is a client bug, not a user's retry.
        return {
          data: null,
          error: describeWriteError(
            { message: "idempotency key matched a non-transfer row" },
            "transfer",
          ),
        };
      }

      const { data: legs, error: legsError } = await supabase
        .from("transactions")
        .select()
        .eq("transfer_group_id", existingOut.transfer_group_id);

      if (legsError) {
        return { data: null, error: describeWriteError(legsError, "transfer") };
      }
      return { data: legs, error: null };
    }

    return { data: null, error: describeWriteError(error, "transfer") };
  }

  return { data, error: null };
}

export type UpdateTransferInput = {
  transferGroupId: string;
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  date: string;
  description: string;
  notes: string | null;
  /** "This and future occurrences": also set the schedule's amount. */
  updateSchedule: boolean;
  /** Each leg's pre-anchor answer (migration 62), following its account. */
  fromAnchorAnswer: AnchorAnswerColumns;
  toAnchorAnswer: AnchorAnswerColumns;
  /** The goal (null = none), written on the Expense leg (migration 69). */
  goalid: string | null;
};

// The ONLY write path for an existing transfer: update_transfer()
// (migration 59) writes both legs in one call, so they can't disagree --
// two client updates could leave legs that don't net to zero. Any other
// update of a leg is refused by trg_transactions_transfer_pair. Swapping
// from and to swaps the direction.
export async function updateTransfer(input: UpdateTransferInput): Promise<DbResult<null>> {
  const supabase = await createClient();

  const { error } = await supabase.rpc("update_transfer", {
    p_transfer_group_id: input.transferGroupId,
    p_from_accountid: input.fromAccountId,
    p_to_accountid: input.toAccountId,
    p_amount: input.amount,
    p_transaction_date: input.date,
    p_description: input.description,
    p_notes: input.notes ?? undefined,
    p_update_schedule: input.updateSchedule,
    p_from_counts_despite_anchor: input.fromAnchorAnswer.counts_despite_anchor ?? undefined,
    p_from_anchor_answer_set_at: input.fromAnchorAnswer.anchor_answer_set_at ?? undefined,
    p_to_counts_despite_anchor: input.toAnchorAnswer.counts_despite_anchor ?? undefined,
    p_to_anchor_answer_set_at: input.toAnchorAnswer.anchor_answer_set_at ?? undefined,
    // The editor always sends the goal it shows, so it's always written.
    p_set_goal: true,
    p_goalid: input.goalid ?? undefined,
  });

  if (error) {
    if (error.code === "P0002") {
      return { data: null, error: "That transfer or one of its accounts isn't there anymore." };
    }
    return { data: null, error: describeWriteError(error, "transfer") };
  }
  return { data: null, error: null };
}

export type ScheduleSummary = {
  id: string;
  description: string;
  amountIsVariable: boolean;
  /** The goal the schedule feeds (recurring_transactions.goalid, migration 82), with its name; null when none. */
  goal: { id: string; name: string } | null;
};

// The schedule a confirmed transaction came from, for the edit-scope
// question (lib/recurringEditScope.ts). null when there's no recurringid or
// the schedule has since been deleted (recurringid is ON DELETE SET NULL,
// so normally the former).
export async function getScheduleSummary(recurringid: string | null): Promise<DbResult<ScheduleSummary | null>> {
  if (recurringid === null) return { data: null, error: null };
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("recurring_transactions")
    .select("id, description, amount_is_variable, goalid, goal:goals!recurring_transactions_goalid_fkey(goal_name)")
    .eq("id", recurringid)
    .maybeSingle();

  if (error) {
    return { data: null, error: describeReadError(error, "transaction") };
  }
  return {
    data: data
      ? {
          id: data.id,
          description: data.description,
          amountIsVariable: data.amount_is_variable,
          goal:
            data.goalid !== null
              ? { id: data.goalid, name: (data.goal as unknown as { goal_name: string } | null)?.goal_name ?? "its goal" }
              : null,
        }
      : null,
    error: null,
  };
}

export type TransferForEdit = {
  transferGroupId: string;
  /**
   * The Expense leg -- money leaves this account. It carries the goal, if
   * any. Each leg's own date: a transfer an import joined to an existing
   * entry keeps both banks' days (migration 76), so they can differ.
   */
  fromLeg: { id: string; accountId: string; date: string; anchorAnswer: AnchorAnswerColumns };
  /** The goal this transfer is for (on the Expense leg, migration 69). */
  goalid: string | null;
  /** The Income leg -- money lands here. */
  toLeg: { id: string; accountId: string; date: string; anchorAnswer: AnchorAnswerColumns };
  amount: number;
  /** The date the editor shows: the Expense leg's. Saving puts both legs on it. */
  date: string;
  description: string;
  notes: string | null;
  /** The schedule both legs were confirmed from, when it still exists. */
  schedule: ScheduleSummary | null;
};

// Both legs as one transfer, for the transfer editor. null when the group
// isn't the caller's or isn't a whole pair -- nothing to edit.
export async function getTransferForEdit(groupId: string): Promise<DbResult<TransferForEdit | null>> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("transactions")
    .select(
      "id, accountid, transaction_type, amount, transaction_date, description, notes, recurringid, counts_despite_anchor, anchor_answer_set_at, goalid",
    )
    .eq("transfer_group_id", groupId);

  if (error) {
    return { data: null, error: describeReadError(error, "transfer") };
  }

  const fromLeg = data.find((l) => l.transaction_type === "Expense");
  const toLeg = data.find((l) => l.transaction_type === "Income");
  if (data.length !== 2 || !fromLeg || !toLeg) {
    return { data: null, error: null };
  }

  const scheduleResult = await getScheduleSummary(fromLeg.recurringid);
  if (scheduleResult.error !== null) {
    return { data: null, error: scheduleResult.error };
  }
  const schedule = scheduleResult.data;

  return {
    data: {
      transferGroupId: groupId,
      fromLeg: { id: fromLeg.id, accountId: fromLeg.accountid, date: fromLeg.transaction_date, anchorAnswer: legAnswer(fromLeg) },
      goalid: fromLeg.goalid,
      toLeg: { id: toLeg.id, accountId: toLeg.accountid, date: toLeg.transaction_date, anchorAnswer: legAnswer(toLeg) },
      amount: Number(fromLeg.amount),
      date: fromLeg.transaction_date,
      description: fromLeg.description,
      notes: fromLeg.notes,
      schedule,
    },
    error: null,
  };
}

// Bulk delete for the list's selection bar -- one statement covering plain
// transaction ids and whole transfer groups together (never a loop of
// individual deletes). transferGroupIds expands to both legs automatically,
// same as deleteTransfer. RLS still scopes every row to auth.uid() regardless
// of this filter, so a malformed id can only ever fail to match, never widen
// the delete beyond the caller's own rows.
export async function bulkDeleteTransactions(
  transactionIds: string[],
  transferGroupIds: string[],
): Promise<DbResult<{ id: string }[]>> {
  if (transactionIds.length === 0 && transferGroupIds.length === 0) {
    return { data: [], error: null };
  }

  const supabase = await createClient();

  const filters: string[] = [];
  if (transactionIds.length > 0) {
    filters.push(`id.in.(${transactionIds.join(",")})`);
  }
  if (transferGroupIds.length > 0) {
    filters.push(`transfer_group_id.in.(${transferGroupIds.join(",")})`);
  }

  const { data, error } = await supabase
    .from("transactions")
    .delete()
    .or(filters.join(","))
    .select("id");

  if (error) {
    return { data: null, error: describeWriteError(error, "transaction") };
  }

  return { data, error: null };
}

// One statement targeting the whole group -- never delete a single leg.
export async function deleteTransfer(groupId: string): Promise<DbResult<{ id: string }[]>> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("transactions")
    .delete()
    .eq("transfer_group_id", groupId)
    .select("id");

  if (error) {
    return { data: null, error: describeWriteError(error, "transfer") };
  }

  return { data, error: null };
}

// Quick-add's account prefill -- the account behind whichever transaction
// was logged most recently, not necessarily most recently created.
export async function getMostRecentTransactionAccountId(): Promise<DbResult<string | null>> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("transactions")
    .select("accountid")
    .order("transaction_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    return { data: null, error: describeReadError(error, "transactions") };
  }

  return { data: data?.accountid ?? null, error: null };
}

// Quick add's "Recent" strip (docs/Log-Again-and-Goal-Links.md): the
// single (non-transfer) transactions of the last RECENT_DAYS days, newest
// first, up to today -- a future-dated entry hasn't happened yet. The
// distinct-combination pick happens in recentCombinations(), which also
// drops archived accounts and categories. Derived on read: no table.
export async function listRecentTransactions(today: string): Promise<DbResult<RecentRow[]>> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("transactions")
    .select("description, amount, transaction_type, categoryid, accountid")
    .is("transfer_group_id", null)
    .gte("transaction_date", addDaysISO(today, -RECENT_DAYS))
    .lte("transaction_date", today)
    .order("transaction_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(300);

  if (error) {
    return { data: null, error: describeReadError(error, "transactions") };
  }

  return {
    data: data.map((r) => ({
      description: r.description,
      amount: Number(r.amount),
      transaction_type: r.transaction_type as "Income" | "Expense",
      categoryid: r.categoryid as string,
      accountid: r.accountid,
    })),
    error: null,
  };
}

// The pre-anchor question's facts for an account and a date the person is
// still choosing (balance_anchor_preview, migration 62): whether the date
// rule alone counts it -- false means ask -- and the anchor it would be
// asked about. transactionId names the transaction being edited (its own
// recorded time decides); null means a new one, recorded now. data is
// null when the account isn't visible.
export async function balanceAnchorPreview(
  accountId: string,
  transactionDate: string,
  transactionId: string | null,
): Promise<DbResult<AnchorPreview | null>> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .rpc("balance_anchor_preview", {
      p_accountid: accountId,
      p_transaction_date: transactionDate,
      p_transaction_id: transactionId ?? undefined,
    })
    .maybeSingle();

  if (error) {
    return { data: null, error: describeReadError(error, "transaction") };
  }
  if (!data) {
    return { data: null, error: null };
  }

  return {
    data: {
      countsByDate: data.counts_by_date,
      anchorBalance: Number(data.anchor_balance),
      anchorDate: data.anchor_date,
      anchorSetAt: data.anchor_set_at,
      accountType: data.account_type,
    },
    error: null,
  };
}

// The transactions the given filters select (none = every one), for the CSV
// export (lib/transactionExport.ts), oldest first. A read only -- the export writes nothing.
//
// PostgREST caps an unranged read at the project's max-rows and answers 206
// rather than an error, so one select would quietly drop the oldest rows of
// a long history. This pages with range() and advances by what each page
// actually returned, so it's right whatever max-rows is set to. The total
// from the first page is checked at the end: a file that's short (or long,
// if rows were added in another tab mid-export) is an error, never a
// download that silently misses rows.
//
// amount comes as text (amount::text): the exact numeric(12,2) value,
// never through a JavaScript number.
const EXPORT_PAGE_SIZE = 1000;

const EXPORT_SELECT =
  "id, created_at, transaction_date, accountid, transaction_type, categoryid, description, amount_text:amount::text, notes, merchant, payment_method, transfer_group_id, is_estimated, counts_despite_anchor, anchor_answer_set_at, category:categories(category_name), account:accounts(account_name)";

type RawExportRow = Omit<ExportRow, "amount" | "account_name" | "category_name"> & {
  created_at: string;
  amount_text: string;
  category: { category_name: string } | null;
  account: { account_name: string } | null;
};

export async function exportTransactions(opts: TransactionFilterOptions = {}): Promise<DbResult<ExportRow[]>> {
  const supabase = await createClient();

  const rows: ExportRow[] = [];
  const sortKeys = new Map<string, string>();
  let expected: number | null = null;

  for (;;) {
    // Counted once, on the first page. Read through selectFiltered(): the
    // same filter query as the list, so the file holds what the list shows.
    const filtered = await selectFiltered(
      supabase,
      opts,
      EXPORT_SELECT,
      rows.length === 0 ? "exact" : undefined,
    );
    if (filtered.error !== null) return { data: null, error: filtered.error };
    const { data, error, count } = await filtered.query
      .order("transaction_date", { ascending: true })
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(rows.length, rows.length + EXPORT_PAGE_SIZE - 1)
      .returns<RawExportRow[]>();

    if (error) {
      return { data: null, error: describeReadError(error, "transactions") };
    }
    if (expected === null) expected = count ?? 0;
    if (data.length === 0) break;

    for (const { amount_text, category, account, created_at, ...rest } of data) {
      sortKeys.set(rest.id, created_at);
      rows.push({
        ...rest,
        amount: amount_text,
        account_name: account?.account_name ?? null,
        category_name: category?.category_name ?? null,
      });
    }
    if (rows.length >= expected) break;
  }

  if (rows.length !== expected) {
    console.error(`[export] read ${rows.length} of ${expected} transactions`);
    return {
      data: null,
      error: "Your transactions changed while the export was being made. Try again.",
    };
  }

  // A filter on account, category or text can match only ONE leg of a
  // transfer. A transfer is one thing with two legs (the list brings both),
  // so the file carries both too -- a half transfer would import as a
  // one-sided movement of money. With no filters every leg already matched
  // and nothing is added.
  const have = new Set(rows.map((r) => r.id));
  const groups = [...new Set(rows.flatMap((r) => (r.transfer_group_id ? [r.transfer_group_id] : [])))];
  let added = false;
  for (let i = 0; i < groups.length; i += 100) {
    const { data, error } = await supabase
      .from("transactions")
      .select(EXPORT_SELECT)
      .in("transfer_group_id", groups.slice(i, i + 100))
      .returns<RawExportRow[]>();
    if (error) return { data: null, error: describeReadError(error, "transactions") };
    for (const { amount_text, category, account, created_at, ...rest } of data) {
      if (have.has(rest.id)) continue;
      have.add(rest.id);
      added = true;
      sortKeys.set(rest.id, created_at);
      rows.push({
        ...rest,
        amount: amount_text,
        account_name: account?.account_name ?? null,
        category_name: category?.category_name ?? null,
      });
    }
  }
  if (added) {
    const at = (id: string) => Date.parse(sortKeys.get(id) ?? "");
    rows.sort(
      (x, y) =>
        x.transaction_date.localeCompare(y.transaction_date) || at(x.id) - at(y.id) || x.id.localeCompare(y.id),
    );
  }

  return { data: rows, error: null };
}

function legAnswer(leg:{ counts_despite_anchor: boolean | null; anchor_answer_set_at: string | null }): AnchorAnswerColumns {
  return { counts_despite_anchor: leg.counts_despite_anchor, anchor_answer_set_at: leg.anchor_answer_set_at };
}
