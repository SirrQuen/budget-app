import "server-only";
import { buildDataZip, dataExportFileName } from "@/lib/dataExport";
import { getAccount } from "@/lib/db/accounts";
import { listCategories } from "@/lib/db/categories";
import { exportTables } from "@/lib/db/dataExport";
import { getToday } from "@/lib/db/settings";
import { exportTransactions } from "@/lib/db/transactions";
import { buildTransactionsCsv, exportFileName, type ExportScope } from "@/lib/transactionExport";
import { listReadOptions, type TransactionFilters } from "@/lib/transactionFilters";

/**
 * THE transaction download. Settings > "Download transactions only" is this with
 * no filters; the Transactions screen's Export is this with the list's
 * filters. One read (exportTransactions -> the list's filter query), one file
 * builder (BOM, CRLF, formula-injection guard), one set of headers -- so a
 * filtered file can never be built a different way from the full one.
 *
 * A read only: RLS scopes it to the signed-in person and nothing is written.
 * Returns null when the read failed; the caller sends the person back with
 * its own message rather than downloading an error page or a file that's
 * missing rows.
 */
export async function transactionsCsvResponse(filters: Partial<TransactionFilters> = {}): Promise<Response | null> {
  // listReadOptions: the list's own reading of its filters, a tile's flow
  // scope included.
  const today = await getToday();
  const options = listReadOptions(filters, today);
  const rowsPromise = exportTransactions(options);

  // The filters name the file. Names, not ids; a name that can't be read
  // just leaves that part out of the filename, never fails the download.
  const [rows, account, categories] = await Promise.all([
    rowsPromise,
    filters.accountid ? getAccount(filters.accountid) : null,
    filters.categoryid ? listCategories() : null,
  ]);
  if (rows.error !== null) return null;

  const scope: ExportScope = {
    accountName: account && account.error === null ? account.data.account_name : null,
    categoryName:
      categories && categories.error === null
        ? (categories.data.find((c) => c.id === filters.categoryid)?.category_name ?? null)
        : null,
    type: options.transaction_type ?? "",
    dateFrom: options.dateFrom,
    dateTo: options.dateTo,
    q: filters.q,
    filtered: Boolean(
      filters.accountid || filters.categoryid || filters.type || filters.dateFrom || filters.dateTo || filters.q || filters.flow,
    ),
  };

  return download(buildTransactionsCsv(rows.data), "text/csv; charset=utf-8", exportFileName(today, scope));
}

function download(body: BodyInit, contentType: string, fileName: string): Response {
  return new Response(body, {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${fileName}"`,
      // Financial records: never kept by a browser or proxy cache.
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/**
 * "Download my data": every table as its own CSV, in one ZIP made in memory
 * and kept nowhere (lib/dataExport.ts). Reads only, RLS-scoped. Null when
 * any read failed -- never a ZIP that's missing a file or rows.
 */
export async function dataZipResponse(email: string): Promise<Response | null> {
  const [today, transactions, tables] = await Promise.all([getToday(), exportTransactions(), exportTables()]);
  if (transactions.error !== null || tables.error !== null) return null;
  return download(buildDataZip(today, email, transactions.data, tables.data), "application/zip", dataExportFileName(today));
}
