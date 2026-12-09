import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as nodeModule from "node:module";
import { createClient } from "@supabase/supabase-js";
import { unzipSync } from "fflate";
import { OMITTED_COLUMNS, TABLE_SPECS, isStored, selectList } from "@/lib/dataExport";
import { EXPORT_COLUMNS } from "@/lib/transactionExport";

// "Download my data", end to end: the real reads and the real supabase-js
// client against a stand-in for PostgREST that answers each request with
// only the rows of whoever's token it carries, as RLS does. What this pins
// is the app's half -- every read goes out as the signed-in person, nothing
// writes, and the ZIP holds what came back. That the DATABASE returns only
// that person's rows, for each of these tables, is
// docs/rls-isolation-test.sql, section "1 reads".

// "server-only" is a marker only Next's bundler resolves, and the server
// client needs request cookies: both are stood in for here.
type Next<A, R> = (arg: A, context: unknown) => R;
type HookResult = { url?: string; format?: string; source?: string; shortCircuit?: boolean };
const { registerHooks } = nodeModule as unknown as {
  registerHooks(hooks: {
    resolve(specifier: string, context: unknown, nextResolve: Next<string, HookResult>): HookResult;
    load(url: string, context: unknown, nextLoad: Next<string, HookResult>): HookResult;
  }): void;
};
const STUBS: Record<string, [string, string]> = {
  "server-only": ["stub:server-only", ""],
  "@/lib/supabase/server": ["stub:supabase-server", "exports.createClient = async () => globalThis.__exportTestClient();"],
};
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier in STUBS) return { url: STUBS[specifier][0], shortCircuit: true };
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    const stub = Object.values(STUBS).find(([u]) => u === url);
    if (stub) return { format: "commonjs", source: stub[1], shortCircuit: true };
    return nextLoad(url, context);
  },
});

type Row = Record<string, unknown>;
type Database = Record<string, Row[]>;

const TABLES = ["transactions", ...TABLE_SPECS.map((s) => s.table)];

/** One of everything for a person, every value carrying their tag. */
function person(tag: string): Database {
  const id = (what: string) => `${tag}-${what}`;
  const db: Database = {};
  for (const spec of TABLE_SPECS) {
    const row: Row = { userid: tag };
    for (const c of spec.columns.filter(isStored)) {
      row[c.column] = c.kind === "list" ? [`${tag}-one`, `${tag}-two`] : c.kind === "money" ? "1850.00" : id(`${spec.table}.${c.column}`);
    }
    db[spec.table] = [{ ...row, id: id(spec.table) }];
  }
  Object.assign(db.investments[0], { accountid: id("accounts"), shares: "12.500000" });
  Object.assign(db.categories[0], { groupid: id("category_groups"), category_name: id("Rent") });
  Object.assign(db.budgets[0], { categoryid: id("categories") });
  Object.assign(db.goals[0], { accountid: id("accounts"), goal_name: id("Japan") });
  Object.assign(db.goal_contributions[0], { goalid: id("goals") });
  Object.assign(db.recurring_transactions[0], {
    accountid: id("accounts"),
    to_accountid: null,
    categoryid: id("categories"),
    goalid: null,
    next_run_date: "2099-01-01",
  });
  Object.assign(db.accounts[0], { account_name: id("Checking"), opening_balance: "-500.00", institution: "=HYPERLINK(1)" });
  Object.assign(db.settings[0], { timezone: "America/New_York" });
  db.transactions = [
    {
      userid: tag,
      id: id("transaction"),
      created_at: "2026-11-01T10:00:00+00:00",
      transaction_date: "2026-11-01",
      accountid: id("accounts"),
      transaction_type: "Expense",
      categoryid: id("categories"),
      description: id("November rent"),
      amount: "1850.00",
      notes: null,
      merchant: null,
      payment_method: null,
      transfer_group_id: null,
      is_estimated: false,
      counts_despite_anchor: null,
      anchor_answer_set_at: null,
    },
  ];
  return db;
}

const EMPTY: Database = Object.fromEntries(TABLES.map((t) => [t, []]));

function merge(...people: Database[]): Database {
  return Object.fromEntries(TABLES.map((t) => [t, people.flatMap((p) => p[t])]));
}

let database: Database;
let signedIn: string;
let maxRows: number;
let failing: string | null;
let requests: { method: string; table: string; query: URLSearchParams; token: string }[];

/** PostgREST as far as these reads use it: GET, select, order, offset/limit, exact count, own rows only. */
const postgrest: typeof fetch = async (input, init) => {
  const url = new URL(String(input));
  const headers = new Headers(init?.headers);
  const method = init?.method ?? "GET";
  const table = url.pathname.replace("/rest/v1/", "");
  const token = (headers.get("authorization") ?? "").replace("Bearer ", "");
  requests.push({ method, table, query: url.searchParams, token });
  if (table === failing) {
    return Response.json({ code: "42501", message: "permission denied" }, { status: 403 });
  }

  const own = database[table].filter((r) => r.userid === token);
  const offset = Number(url.searchParams.get("offset") ?? 0);
  const limit = Math.min(Number(url.searchParams.get("limit") ?? maxRows), maxRows);
  // "alias:column::text", "alias:table(column)" and bare columns.
  const select = (url.searchParams.get("select") ?? "").split(",").map((s) => s.trim());
  const rows = own.slice(offset, offset + limit).map((row) =>
    Object.fromEntries(
      select.map((part) => {
        const embed = part.match(/^(\w+):(\w+)\((\w+)\)$/);
        if (embed) {
          const [, alias, from, column] = embed;
          const key = alias === "category" ? "categoryid" : "accountid";
          const found = database[from].find((r) => r.userid === token && r.id === row[key]);
          return [alias, found ? { [column]: found[column] } : null];
        }
        const [alias, column = alias] = part.replace("::text", "").split(":");
        return [alias, row[column] ?? null];
      }),
    ),
  );
  return new Response(JSON.stringify(rows), {
    headers: { "content-type": "application/json", "content-range": `${offset}-${offset + rows.length}/${own.length}` },
  });
};

(globalThis as unknown as { __exportTestClient: () => unknown }).__exportTestClient = () =>
  createClient("http://supabase.test", "test-publishable-key", {
    global: { fetch: postgrest, headers: { Authorization: `Bearer ${signedIn}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

let dataZipResponse: typeof import("@/lib/exportResponse").dataZipResponse;
let transactionsCsvResponse: typeof import("@/lib/exportResponse").transactionsCsvResponse;

before(async () => {
  ({ dataZipResponse, transactionsCsvResponse } = await import("@/lib/exportResponse"));
});

beforeEach(() => {
  database = merge(person("alice"), person("mallory"));
  signedIn = "alice";
  maxRows = 1000;
  failing = null;
  requests = [];
});

// Keeping the byte-order mark, which a plain decode drops.
const decode = (bytes: Uint8Array) => new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);

async function download(): Promise<{ response: Response; files: Record<string, string> }> {
  const response = await dataZipResponse(`${signedIn}-email@example.test`);
  assert.ok(response, "the export succeeded");
  const entries = unzipSync(new Uint8Array(await response.arrayBuffer()));
  return { response, files: Object.fromEntries(Object.entries(entries).map(([n, b]) => [n, decode(b)])) };
}

const lines = (csv: string) => csv.slice(1).split("\r\n").slice(0, -1);

const HEADERS: Record<string, string> = {
  "profile.csv":
    "email,first_name,last_name,preferred_name,username,phone,invite_code,lastlogin,created_at,updated_at",
  "investments.csv": "id,account_id,account,ticker,asset_type,shares,average_cost,current_price,created_at",
  "transactions.csv": EXPORT_COLUMNS.join(","),
  "accounts.csv":
    "id,account_name,account_type,institution,opening_balance,opening_date,opening_set_at,is_active,color,account_icon,created_at,updated_at",
  "category_groups.csv": "id,name,sort_order,created_at",
  "categories.csv": "id,group_id,group,category_name,category_type,role,is_active,color,icon,created_at",
  "budgets.csv": "id,category_id,category,budget_month,budget_amount,not_budgeted,created_at",
  "goals.csv":
    "id,goal_name,goal_type,tracking_method,target_amount,target_date,starting_balance,monthly_contribution,status,is_active,account_id,account,linked_at,funding_schedule_id,completed_at,created_at,updated_at",
  "goal_contributions.csv": "id,goal_id,goal,date,amount,funding_method,transaction_id,created_at",
  "recurring_schedules.csv":
    "id,description,account_id,account,to_account_id,to_account,category_id,category,goal_id,goal,amount,amount_is_variable,next_amount,next_amount_confirmed_at,frequency,interval_count,start_date,next_due_date,end_date,occurrence_limit,date_tolerance_days,non_business_day_rule,business_day_offset,statement_day,requires_confirmation,is_active,created_at",
  "settings.csv":
    "id,timezone,currency,date_format,week_start,theme,safe_to_spend_window,safe_to_spend_cushion,default_budget_month,notifications_enabled,dashboard_order,dashboard_hidden,created_at,updated_at",
};

test("the ZIP holds a README and every table's file, and nothing else", async () => {
  const { response, files } = await download();
  assert.deepEqual(Object.keys(files).sort(), ["README.txt", ...Object.keys(HEADERS)].sort());
  for (const name of Object.keys(HEADERS)) assert.ok(files["README.txt"].includes(name), `README explains ${name}`);
  assert.equal(response.headers.get("content-type"), "application/zip");
  assert.match(response.headers.get("content-disposition")!, /^attachment; filename="sorrel-data-\d{4}-\d{2}-\d{2}\.zip"$/);
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("each file has its header row, a byte-order mark and the person's row", async () => {
  const { files } = await download();
  for (const [name, header] of Object.entries(HEADERS)) {
    assert.equal(files[name].charCodeAt(0), 0xfeff, name);
    const [first, ...rows] = lines(files[name]);
    assert.equal(first, header, name);
    assert.equal(rows.length, 1, name);
    assert.ok(rows[0].includes("alice-"), name);
  }
});

test("names sit beside ids, money is the exact text, and typed text is formula-guarded", async () => {
  const { files } = await download();
  const row = (name: string) => lines(files[name])[1];
  assert.ok(row("accounts.csv").includes(",'=HYPERLINK(1),-500.00,"), "guarded text, unguarded negative balance");
  assert.ok(row("categories.csv").includes("alice-category_groups,alice-category_groups.name,alice-Rent"));
  assert.ok(row("budgets.csv").includes("alice-categories,alice-Rent,"));
  assert.ok(row("goal_contributions.csv").includes("alice-goals,alice-Japan,"));
  assert.ok(row("recurring_schedules.csv").includes("alice-accounts,alice-Checking,,,alice-categories,alice-Rent,,,1850.00,"));
  assert.ok(row("settings.csv").includes("alice-one;alice-two"));
  assert.ok(row("profile.csv").startsWith("alice-email@example.test,alice-profiles.first_name,"));
  assert.ok(row("investments.csv").includes("alice-accounts,alice-Checking,"));
  assert.ok(row("investments.csv").includes(",12.500000,1850.00,1850.00,"));
  assert.ok(!files["recurring_schedules.csv"].includes("2099-01-01"), "the schedule's cursor isn't exported");
});

test("transactions.csv is the transactions-only export, byte for byte", async () => {
  const { files } = await download();
  const alone = await transactionsCsvResponse();
  assert.ok(alone);
  assert.equal(files["transactions.csv"], decode(new Uint8Array(await alone.arrayBuffer())));
});

test("a person with empty tables gets every file, header row only", async () => {
  database = merge(EMPTY, person("mallory"));
  const { files } = await download();
  for (const [name, header] of Object.entries(HEADERS)) {
    assert.deepEqual(lines(files[name]), [header], name);
  }
  assert.ok(files["README.txt"].length > 0);
});

test("another person's rows are never included", async () => {
  const { files } = await download();
  for (const [name, content] of Object.entries(files)) assert.ok(!content.includes("mallory"), name);
});

test("every read is the signed-in person's own, and nothing writes", async () => {
  await download();
  assert.deepEqual([...new Set(requests.map((r) => r.table))].sort(), [...TABLES].sort());
  for (const r of requests) {
    assert.equal(r.token, "alice", r.table);
    assert.ok(r.method === "GET" || r.method === "HEAD", `${r.method} ${r.table}`);
    // RLS scopes the rows; a userid filter would suggest it doesn't.
    assert.ok(!r.query.has("userid"), r.table);
  }
});

test("a table longer than the server's row cap comes through whole", async () => {
  database.budgets = Array.from({ length: 7 }, (_, i) => ({ ...database.budgets[0], id: `alice-budget-${i}` }));
  maxRows = 3;
  const { files } = await download();
  assert.equal(lines(files["budgets.csv"]).length, 8);
});

test("a failed read makes no ZIP at all", async (t) => {
  t.mock.method(console, "error", () => {});
  for (const table of TABLES) {
    failing = table;
    assert.equal(await dataZipResponse("alice-email@example.test"), null, table);
  }
});

// ---------------------------------------------------------------------
// "Complete" stays true as the schema changes
// ---------------------------------------------------------------------

/** Table -> column names, from the generated types. */
function schemaTables(): Map<string, string[]> {
  const source = readFileSync(join(process.cwd(), "lib/database.types.ts"), "utf8").replace(/\r\n/g, "\n");
  const block = source.slice(source.indexOf("    Tables: {"), source.indexOf("    Views: {"));
  const tables = new Map<string, string[]>();
  for (const m of block.matchAll(/^ {6}(\w+): \{\n {8}Row: \{\n([\s\S]*?)\n {8}\}/gm)) {
    tables.set(m[1], [...m[2].matchAll(/^ {10}(\w+):/gm)].map((c) => c[1]));
  }
  return tables;
}

// Not in the download (ruling 7 names what is, plus the profile and investments). A new table fails the test
// below until it's exported or added here.
const NOT_EXPORTED = [
  "bank_holidays",
  "beta_applications",
  "beta_survey_responses",
  // Billing (migration 85): Stripe holds the record; invoices are in the
  // portal. Named in the README's "not in this download".
  "billing_consents",
  "billing_customers",
  "billing_emails",
  "billing_invoices",
  "billing_launch",
  // Build B (migration 90): billing records too -- the claim, the invoices
  // Stripe already lists, and referrals (whose other side is someone
  // else's account).
  "founding_claims",
  "founding_members",
  "founding_places",
  "import_pairings",
  "imports",
  "notifications",
  "referral_rewards",
  "referrals",
  "same_bill_answers",
  "signup_alert_log",
  "signup_alerts",
  "stripe_events",
  "subscriptions",
  "transfer_conversions",
  "user_activity_days",
  "waitlist",
];

test("every table in the schema is exported or named as left out", () => {
  assert.deepEqual([...schemaTables().keys()].sort(), [...TABLES, ...NOT_EXPORTED].sort());
});

test("every column of an exported table is exported or omitted on purpose", () => {
  const schema = schemaTables();
  for (const spec of TABLE_SPECS) {
    const handled = [...spec.columns.filter(isStored).map((c) => c.column), ...OMITTED_COLUMNS[spec.table]];
    assert.deepEqual(handled.sort(), [...schema.get(spec.table)!].sort(), spec.table);
    assert.ok(!selectList(spec).includes("userid"));
  }
});
