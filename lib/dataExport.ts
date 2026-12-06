// "Download my data" (docs/Payments.md section 11, ruling 7): a ZIP with one
// CSV per table and a README.txt. Pure, so it's tested without a database
// (lib/dataExport.test.ts). The reads live in lib/db/dataExport.ts; the
// download in app/(app)/settings/export/all/route.ts.
//
// transactions.csv is the transactions-only export, byte for byte
// (lib/transactionExport.ts, which owns its format). The other files follow
// its rules: UTF-8 with a byte-order mark, CRLF, RFC 4180 quoting, blank for
// null, exact numeric text for money, and the formula-injection guard on
// text a person can write.
//
// Every column of an exported table is here or in OMITTED_COLUMNS, and every
// table in the schema is exported or named as left out in the test -- so a
// new column or table fails the test until someone decides.

import { strToU8, zipSync, type Zippable } from "fflate";
import { buildTransactionsCsv, guardFormula, quoteField, type ExportRow } from "@/lib/transactionExport";

type Kind =
  /** Ids, dates, timestamps, numbers, booleans, fixed codes: as stored. */
  | "raw"
  /** Anything a person can write: formula-guarded. */
  | "text"
  /** numeric (money, share counts), read as text so it never passes through a float. */
  | "money"
  /** A text array, joined with ";". */
  | "list";

type StoredColumn = { header: string; column: string; kind: Kind };
/** A readable name beside an id, taken from another file's rows. */
type NameColumn = { header: string; nameOf: { table: TableName; idHeader: string; column: string } };

/** The sign-in email: it lives with sign-in, not in a table of ours. */
type EmailColumn = { header: string; signInEmail: true };

export type ColumnSpec = StoredColumn | NameColumn | EmailColumn;

export type TableName =
  | "profiles"
  | "accounts"
  | "category_groups"
  | "categories"
  | "budgets"
  | "goals"
  | "goal_contributions"
  | "recurring_transactions"
  | "investments"
  | "settings";

export type TableSpec = { table: TableName; file: string; columns: ColumnSpec[] };

const col = (kind: Kind) => (header: string, column: string = header): StoredColumn => ({ header, column, kind });
const raw = col("raw");
const text = col("text");
const money = col("money");
const list = col("list");
const nameOf = (header: string, table: TableName, idHeader: string, column: string): NameColumn => ({
  header,
  nameOf: { table, idHeader, column },
});

const accountName = (header: string, idHeader: string) => nameOf(header, "accounts", idHeader, "account_name");
const categoryName = nameOf("category", "categories", "category_id", "category_name");
const goalName = nameOf("goal", "goals", "goal_id", "goal_name");

export const TABLE_SPECS: readonly TableSpec[] = [
  {
    table: "profiles",
    file: "profile.csv",
    columns: [
      { header: "email", signInEmail: true },
      text("first_name"),
      text("last_name"),
      text("preferred_name"),
      text("username"),
      text("phone"),
      raw("invite_code"),
      raw("lastlogin"),
      raw("created_at"),
      raw("updated_at"),
    ],
  },
  {
    table: "accounts",
    file: "accounts.csv",
    columns: [
      raw("id"),
      text("account_name"),
      raw("account_type"),
      text("institution"),
      money("opening_balance"),
      raw("opening_date"),
      raw("opening_set_at"),
      raw("is_active"),
      text("color"),
      text("account_icon"),
      raw("created_at"),
      raw("updated_at"),
    ],
  },
  {
    table: "category_groups",
    file: "category_groups.csv",
    columns: [raw("id"), text("name"), raw("sort_order"), raw("created_at")],
  },
  {
    table: "categories",
    file: "categories.csv",
    columns: [
      raw("id"),
      raw("group_id", "groupid"),
      nameOf("group", "category_groups", "group_id", "name"),
      text("category_name"),
      raw("category_type"),
      text("role"),
      raw("is_active"),
      text("color"),
      text("icon"),
      raw("created_at"),
    ],
  },
  {
    table: "budgets",
    file: "budgets.csv",
    columns: [
      raw("id"),
      raw("category_id", "categoryid"),
      categoryName,
      raw("budget_month"),
      money("budget_amount"),
      raw("not_budgeted"),
      raw("created_at"),
    ],
  },
  {
    table: "goals",
    file: "goals.csv",
    columns: [
      raw("id"),
      text("goal_name"),
      raw("goal_type"),
      raw("tracking_method"),
      money("target_amount"),
      raw("target_date"),
      money("starting_balance"),
      money("monthly_contribution"),
      raw("status"),
      raw("is_active"),
      raw("account_id", "accountid"),
      accountName("account", "account_id"),
      raw("linked_at"),
      raw("funding_schedule_id", "funding_recurringid"),
      raw("completed_at"),
      raw("created_at"),
      raw("updated_at"),
    ],
  },
  {
    table: "goal_contributions",
    file: "goal_contributions.csv",
    columns: [
      raw("id"),
      raw("goal_id", "goalid"),
      goalName,
      raw("date"),
      money("amount"),
      text("funding_method"),
      raw("transaction_id", "transactionid"),
      raw("created_at"),
    ],
  },
  {
    table: "recurring_transactions",
    file: "recurring_schedules.csv",
    columns: [
      raw("id"),
      text("description"),
      raw("account_id", "accountid"),
      accountName("account", "account_id"),
      raw("to_account_id", "to_accountid"),
      accountName("to_account", "to_account_id"),
      raw("category_id", "categoryid"),
      categoryName,
      raw("goal_id", "goalid"),
      goalName,
      money("amount"),
      raw("amount_is_variable"),
      money("next_amount"),
      raw("next_amount_confirmed_at"),
      raw("frequency"),
      raw("interval_count"),
      raw("start_date"),
      raw("next_due_date"),
      raw("end_date"),
      raw("occurrence_limit"),
      raw("date_tolerance_days"),
      raw("non_business_day_rule"),
      raw("business_day_offset"),
      raw("statement_day"),
      raw("requires_confirmation"),
      raw("is_active"),
      raw("created_at"),
    ],
  },
  {
    table: "investments",
    file: "investments.csv",
    columns: [
      raw("id"),
      raw("account_id", "accountid"),
      accountName("account", "account_id"),
      text("ticker"),
      raw("asset_type"),
      money("shares"),
      money("average_cost"),
      money("current_price"),
      raw("created_at"),
    ],
  },
  {
    table: "settings",
    file: "settings.csv",
    columns: [
      raw("id"),
      text("timezone"),
      text("currency"),
      text("date_format"),
      raw("week_start"),
      text("theme"),
      text("safe_to_spend_window"),
      money("safe_to_spend_cushion"),
      raw("default_budget_month"),
      raw("notifications_enabled"),
      list("dashboard_order"),
      list("dashboard_hidden"),
      raw("created_at"),
      raw("updated_at"),
    ],
  },
];

// userid (and profiles.id) is the account's internal id, the same on every row.
// next_run_date is the schedule's internal cursor and never reaches the user
// (CLAUDE.md "Raw vs adjusted date"); next_due_date is the date.
export const OMITTED_COLUMNS: Record<TableName, readonly string[]> = {
  profiles: ["id"],
  accounts: ["userid"],
  category_groups: ["userid"],
  categories: ["userid"],
  budgets: ["userid"],
  goals: ["userid"],
  goal_contributions: ["userid"],
  recurring_transactions: ["userid", "next_run_date"],
  investments: ["userid"],
  settings: ["userid"],
};

export function isStored(column: ColumnSpec): column is StoredColumn {
  return "column" in column;
}

/** The PostgREST select list for a table: money cast to text on the way out. */
export function selectList(spec: TableSpec): string {
  return spec.columns
    .filter(isStored)
    .map((c) => (c.kind === "money" ? `${c.column}:${c.column}::text` : c.column))
    .join(", ");
}

/** One row as read: keyed by database column name. */
export type StoredRow = Record<string, unknown>;
export type TableRows = Record<TableName, StoredRow[]>;

const BOM = "﻿";
const EOL = "\r\n";

function cell(kind: Kind, value: unknown): string {
  if (value === null || value === undefined) return "";
  if (kind === "list") return quoteField(guardFormula((value as string[]).join(";")));
  if (kind === "text") return quoteField(guardFormula(String(value)));
  return quoteField(String(value));
}

export function buildTableCsv(spec: TableSpec, tables: TableRows, email: string): string {
  const names = new Map<ColumnSpec, Map<unknown, unknown>>();
  for (const c of spec.columns) {
    if (!("nameOf" in c)) continue;
    names.set(c, new Map(tables[c.nameOf.table].map((r) => [r.id, r[c.nameOf.column]])));
  }
  const idColumn = (header: string) => spec.columns.filter(isStored).find((c) => c.header === header)!.column;

  const lines = [spec.columns.map((c) => c.header).join(",")];
  for (const row of tables[spec.table]) {
    lines.push(
      spec.columns
        .map((c) => {
          if (isStored(c)) return cell(c.kind, row[c.column]);
          if ("signInEmail" in c) return cell("text", email);
          return cell("text", names.get(c)!.get(row[idColumn(c.nameOf.idHeader)]));
        })
        .join(","),
    );
  }
  return BOM + lines.join(EOL) + EOL;
}

export function buildReadme(today: string): string {
  return (
    BOM +
    `Your Sorrel data, downloaded ${today}.

Each .csv file opens in Excel, Numbers or Google Sheets. A file with only
its first row means you have nothing of that kind yet.

THE FILES

profile.csv
  Your sign-in email, your names and your invite code.

transactions.csv
  Every transaction. "amount" is always positive; "type" says whether it's
  Income or Expense. A transfer is two rows that share transfer_group_id.
  counts_despite_balance_date and balance_date_answered_at are your answer
  to "was it already included in that balance?", where you were asked.

accounts.csv
  Your accounts, archived ones included (is_active false). opening_balance,
  opening_date and opening_set_at are the balance anchor: the balance you
  last gave Sorrel, the date it was for, and when you set it. This isn't
  today's balance. Cards and loans that you owe on are negative.

category_groups.csv
  The groups your categories sit in.

categories.csv
  Your categories, switched-off ones included.

budgets.csv
  One row for each month you set an amount. A budget carries into later
  months until you change it, so months without a row aren't missing.
  not_budgeted true means you stopped budgeting that category from then on.

goals.csv
  Your savings and payoff goals, archived ones included.

goal_contributions.csv
  Money put toward goals. transaction_id matches a row in transactions.csv
  where the contribution came from one.

recurring_schedules.csv
  Your recurring schedules, paused and ended ones included. A schedule with
  a to_account is a transfer; otherwise its category says whether it's
  income or spending. next_due_date is the next date it's expected.
  next_amount is a card statement amount you entered for it.

investments.csv
  Investment holdings: ticker, shares, average cost and current price.

settings.csv
  Your preferences, such as time zone, theme and dashboard layout.

READING THE FILES

- Dates are YEAR-MONTH-DAY. Times ending in +00:00 or Z are UTC.
- A blank cell means nothing was set.
- Columns ending in _id link rows between files.
- Text starting with = + - @ or an apostrophe has one extra apostrophe in
  front, so a spreadsheet won't run it as a formula.

NOT IN THIS DOWNLOAD

Records Sorrel keeps to work, such as your import history, your answers to
"is this the same bill?", the days you opened Sorrel and your subscription's
billing record (your invoices are in Settings > Billing > Manage billing),
and anything else not listed above. Email hello@mysorrel.com and we'll send it.
`.replace(/\n/g, EOL)
  );
}

/** Every file in the ZIP, by name. */
export function dataExportFiles(
  today: string,
  email: string,
  transactions: ExportRow[],
  tables: TableRows,
): Record<string, string> {
  return {
    "README.txt": buildReadme(today),
    "transactions.csv": buildTransactionsCsv(transactions),
    ...Object.fromEntries(TABLE_SPECS.map((spec) => [spec.file, buildTableCsv(spec, tables, email)])),
  };
}

export function buildDataZip(
  today: string,
  email: string,
  transactions: ExportRow[],
  tables: TableRows,
): Uint8Array<ArrayBuffer> {
  // The files are stamped with the user's day, never the server's clock.
  const [year, month, day] = today.split("-").map(Number);
  const mtime = new Date(year, month - 1, day, 12);
  const entries: Zippable = Object.fromEntries(
    Object.entries(dataExportFiles(today, email, transactions, tables)).map(([name, content]) => [name, strToU8(content)]),
  );
  return new Uint8Array(zipSync(entries, { mtime }));
}

export function dataExportFileName(today: string): string {
  return `sorrel-data-${today}.zip`;
}
