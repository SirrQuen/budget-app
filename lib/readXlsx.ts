// Reading an .xlsx into Records: the pre-scan, then read-excel-file.
// Runs in the import page's Web Worker (app/(app)/import/xlsx.worker.ts)
// and in the tests; never in the main bundle. The checks and conversions
// it calls are in lib/importXlsx.ts.
//
// Order, so a hostile file fails before it costs anything:
//   1. size (the caller already checked; checked again here);
//   2. the zip DIRECTORY -- entries, ZIP64, encryption, summed XML size --
//      before a byte is inflated;
//   3. inflate only the parts Sorrel reads (workbook, its relationships,
//      shared strings, styles, the sheets). Macros, external links,
//      drawings and embedded objects are never decompressed;
//   4. scan the chosen sheet's XML: cell references, uncalculated
//      formulas, error cells;
//   5. hand the library a NEW zip, stored (not compressed), holding only
//      those parts -- so it can never meet anything else, and never starts
//      a worker of its own to inflate a large part.

import { unzipSync, zipSync, type Unzipped } from "fflate";
import {
  ExcelNumber,
  MAX_XLSX_BYTES,
  XLSX_MESSAGES,
  parseWorkbook,
  parseWorkbookRels,
  scanSheet,
  scanZipDirectory,
  sniffFile,
  toRecords,
  type XlsxResult,
  type XlsxSheetInfo,
} from "@/lib/importXlsx";

const WORKBOOK = "xl/workbook.xml";
const WORKBOOK_RELS = "xl/_rels/workbook.xml.rels";
const CONTENT_TYPES = "[Content_Types].xml";

const fail = (error: string): XlsxResult => ({ ok: false, error });

export async function readXlsx(bytes: Uint8Array, sheet: number | null): Promise<XlsxResult> {
  try {
    if (bytes.length > MAX_XLSX_BYTES) return fail(XLSX_MESSAGES.tooLarge);
    if (sniffFile(bytes.subarray(0, 512)) !== "xlsx") return fail(XLSX_MESSAGES.unreadable);

    const dir = scanZipDirectory(bytes);
    if (!dir.ok) return fail(dir.error);
    const names = new Set(dir.entries.map((e) => e.name));
    if (!names.has(WORKBOOK) || !names.has(WORKBOOK_RELS)) return fail(XLSX_MESSAGES.unreadable);

    const text = new TextDecoder("utf-8");
    const first = unzipSync(bytes, { filter: (f) => f.name === WORKBOOK || f.name === WORKBOOK_RELS });
    const workbookXml = text.decode(first[WORKBOOK]);
    const workbook = parseWorkbook(workbookXml);
    const rels = parseWorkbookRels(text.decode(first[WORKBOOK_RELS]));

    const sheetPaths = workbook.sheets.map((s) => rels.sheets.get(s.relationId) ?? null);
    const wanted = new Set<string>();
    for (const p of sheetPaths) if (p && names.has(p)) wanted.add(p);
    if (rels.sharedStrings && names.has(rels.sharedStrings)) wanted.add(rels.sharedStrings);
    if (rels.styles && names.has(rels.styles)) wanted.add(rels.styles);
    const parts: Unzipped = wanted.size > 0 ? unzipSync(bytes, { filter: (f) => wanted.has(f.name) }) : {};

    // Every sheet's row count, for the choice; limits are checked on the chosen one.
    const sheets: XlsxSheetInfo[] = [];
    const scans = workbook.sheets.map((s, i) => {
      const path = sheetPaths[i];
      const xml = path && parts[path] ? text.decode(parts[path]) : "";
      const scan = scanSheet(xml, { checkLimits: false });
      sheets.push({ name: s.name, rowCount: scan.rowCount });
      return xml;
    });
    if (sheets.length === 0) return fail(XLSX_MESSAGES.noSheets);

    const index = sheet ?? sheets.findIndex((s) => s.rowCount > 0);
    if (index < 0) return fail(XLSX_MESSAGES.noSheets);
    if (index >= sheets.length) return fail(XLSX_MESSAGES.unreadable);
    const sheetPath = sheetPaths[index];
    if (!sheetPath || !parts[sheetPath]) return fail(XLSX_MESSAGES.unreadable);

    const scan = scanSheet(scans[index]);
    if (!scan.ok) return fail(scan.error);
    if (sheets[index].rowCount === 0) {
      return { ok: true, sheets, sheetIndex: index, records: [], errorRows: [] };
    }

    // The library reads date1904 only as "1"; the spec also allows "true".
    const normalizedWorkbook = workbook.date1904
      ? workbookXml.replace(/(<(?:\w+:)?workbookPr\b[^>]*\bdate1904\s*=\s*)("[^"]*"|'[^']*')/, '$1"1"')
      : workbookXml;

    const enc = new TextEncoder();
    const minimal: Record<string, [Uint8Array, { level: 0 }]> = {
      [WORKBOOK]: [enc.encode(normalizedWorkbook), { level: 0 }],
      [WORKBOOK_RELS]: [first[WORKBOOK_RELS], { level: 0 }],
      [sheetPath]: [parts[sheetPath], { level: 0 }],
    };
    if (names.has(CONTENT_TYPES)) minimal[CONTENT_TYPES] = [enc.encode("<Types/>"), { level: 0 }];
    if (rels.sharedStrings && parts[rels.sharedStrings]) minimal[rels.sharedStrings] = [parts[rels.sharedStrings], { level: 0 }];
    if (rels.styles && parts[rels.styles]) minimal[rels.styles] = [parts[rels.styles], { level: 0 }];
    const stored = zipSync(minimal);

    const { readSheet } = await import("read-excel-file/universal");
    const rows = await readSheet<ExcelNumber>(
      stored.buffer.slice(stored.byteOffset, stored.byteOffset + stored.byteLength) as ArrayBuffer,
      workbook.sheets[index].name,
      { trim: false, parseNumber: (s: string) => new ExcelNumber(s) },
    );
    return { ok: true, sheets, sheetIndex: index, records: toRecords(rows as unknown[][]), errorRows: scan.errorRows };
  } catch {
    // Never the file's content in a message or a log: the error may quote it.
    return fail(XLSX_MESSAGES.unreadable);
  }
}
