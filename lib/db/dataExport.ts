import "server-only";
import { createClient } from "@/lib/supabase/server";
import { describeReadError, type DbError } from "@/lib/db/errors";
import { selectList, TABLE_SPECS, type StoredRow, type TableRows, type TableSpec } from "@/lib/dataExport";

export type DbResult<T> = { data: T; error: null } | { data: null; error: string };

// The reads behind "Download my data" (lib/dataExport.ts), transactions
// aside -- those come from exportTransactions(), as the transactions-only
// export does. The signed-in person's own client, so RLS scopes every read,
// and reads only.
//
// Paged and counted for the same reason as exportTransactions(): PostgREST
// caps an unranged read at max-rows and says nothing, so a file that's short
// is an error, never a download that silently misses rows.
const PAGE_SIZE = 1000;

type Page = { data: StoredRow[] | null; error: DbError | null; count: number | null };
type Reader = {
  from(table: string): {
    select(
      columns: string,
      options?: { count: "exact" },
    ): { order(column: string): { range(from: number, to: number): PromiseLike<Page> } };
  };
};

async function readTable(supabase: Reader, spec: TableSpec): Promise<DbResult<StoredRow[]>> {
  const rows: StoredRow[] = [];
  let expected: number | null = null;

  for (;;) {
    const { data, error, count } = await supabase
      .from(spec.table)
      .select(selectList(spec), rows.length === 0 ? { count: "exact" } : undefined)
      .order("id")
      .range(rows.length, rows.length + PAGE_SIZE - 1);

    if (error || !data) {
      return { data: null, error: describeReadError(error ?? { message: "no rows returned" }, "data") };
    }
    if (expected === null) expected = count ?? 0;
    rows.push(...data);
    if (data.length === 0 || rows.length >= expected) break;
  }

  if (rows.length !== expected) {
    console.error(`[export] read ${rows.length} of ${expected} rows from ${spec.table}`);
    return { data: null, error: "Your data changed while the export was being made. Try again." };
  }
  return { data: rows, error: null };
}

export async function exportTables(): Promise<DbResult<TableRows>> {
  // The table name and select list are built from TABLE_SPECS at run time,
  // which the generated types can't follow.
  const supabase = (await createClient()) as unknown as Reader;

  const results = await Promise.all(TABLE_SPECS.map((spec) => readTable(supabase, spec)));
  const tables = {} as TableRows;
  for (const [i, result] of results.entries()) {
    if (result.error !== null) return { data: null, error: result.error };
    tables[TABLE_SPECS[i].table] = result.data;
  }
  return { data: tables, error: null };
}
