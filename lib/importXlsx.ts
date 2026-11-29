// Reading an Excel workbook (.xlsx) for import: the checks and conversions,
// pure, so every rule is tested without a browser (lib/importXlsx.test.ts).
// docs/Goals-and-Import.md, Part C, is the spec.
//
// One import path: an .xlsx is turned into exactly the Records the CSV
// reader produces (string cells, the spreadsheet's row N at index N-1,
// blank rows kept so row numbers hold), and everything after that is the
// CSV import's own code. Nothing here reads money as a float: a numeric
// cell arrives as Excel's raw text and is rounded to cents in decimal.
//
// The file is read on the device. Nothing here sends, stores or logs it.
//
// This module has NO heavy imports: the page imports it for its messages
// and checks. The unzip and the library live in lib/readXlsx.ts, loaded
// only by the import page's Web Worker.

import { MAX_IMPORT_BYTES, type ReadResult, type Records, type UnreadableRow } from "@/lib/importCsv";

/** The import's file limit, the same for CSV and Excel. */
export const MAX_XLSX_BYTES = MAX_IMPORT_BYTES;
/** Summed uncompressed size of the workbook's XML parts, from the zip directory. */
export const MAX_XLSX_XML_BYTES = 50 * 1024 * 1024;
export const MAX_XLSX_ENTRIES = 1000;
/** Cell references beyond these are refused before the library runs. */
export const MAX_XLSX_ROW = 10_000;
export const MAX_XLSX_COLUMN = 100;
/** The Web Worker is stopped after this. */
export const XLSX_TIMEOUT_MS = 20_000;

export const XLSX_MESSAGES = {
  unreadable:
    "Sorrel can't read this file. It may be an older .xls file or password-protected. Save it as an Excel Workbook (.xlsx) without a password, or as CSV.",
  tooLarge: "That file is larger than 5 MB. Split it into smaller files and import them one at a time.",
  expands:
    "This workbook unpacks to more than 50 MB, far more than a bank export needs. Copy just the transactions into a new workbook, or save it as CSV, and try again.",
  tooManyParts:
    "This workbook holds more parts than Sorrel reads. Copy just the transactions into a new workbook, or save it as CSV, and try again.",
  outOfRange:
    "This sheet has cells beyond row 10,000 or column 100. Copy just the transactions into a new sheet, or save it as CSV, and try again.",
  uncalculated: "This file has formulas Excel hasn't calculated yet. Open it in Excel, save it, and try again.",
  noSheets: "That workbook has no sheets with rows to import.",
  timeout:
    "Reading this file took longer than 20 seconds, so Sorrel stopped. Save it as CSV, or split it into smaller files, and try again.",
} as const;

/** The "couldn't be read" reason for a row holding an Excel error (#REF!, #DIV/0!...). */
export const CELL_ERROR_REASON = "Excel error in this cell";

// ---------------------------------------------------------------------
// What kind of file is this?
// ---------------------------------------------------------------------

export type FileKind = "xlsx" | "ole" | "zip-other" | "text" | "unknown";

const OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

/**
 * A first look at the bytes. An .xlsx is a zip ("PK\3\4"). An old .xls and a
 * password-protected .xlsx are both OLE compound files: they can't be told
 * apart without reading the container, and the answer is the same for both.
 */
export function sniffFile(head: Uint8Array): FileKind {
  if (head.length >= 4 && head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04) return "xlsx";
  if (head.length >= 8 && OLE_MAGIC.every((b, i) => head[i] === b)) return "ole";
  if (head.length >= 2 && head[0] === 0x50 && head[1] === 0x4b) return "zip-other";
  if (head.length === 0) return "unknown";
  // Text: no NUL in the first bytes (a UTF-16 file has them; it isn't a CSV we read either).
  for (let i = 0; i < Math.min(head.length, 512); i++) if (head[i] === 0) return "unknown";
  return "text";
}

// ---------------------------------------------------------------------
// The zip directory, read before anything is decompressed
// ---------------------------------------------------------------------

export type ZipEntry = { name: string; method: number; compressedSize: number; size: number; encrypted: boolean };

export type ZipScan =
  | { ok: true; entries: ZipEntry[] }
  | { ok: false; error: (typeof XLSX_MESSAGES)[keyof typeof XLSX_MESSAGES] };

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 0x1000000;

const EOCD = 0x06054b50;
const ZIP64_LOCATOR = 0x07064b50;
const CENTRAL = 0x02014b50;

const isXmlPart = (name: string) => /\.(xml|rels)$/i.test(name);

/**
 * The zip's central directory, checked against the limits before a byte is
 * inflated: entry count, ZIP64 (refused outright -- no bank export needs it,
 * and it's where unzip libraries have looped forever), encryption, and the
 * summed uncompressed size of the XML parts. Every read is bounds-checked; a
 * directory that doesn't add up is "can't read this file", never a guess.
 */
export function scanZipDirectory(bytes: Uint8Array): ZipScan {
  const unreadable = { ok: false as const, error: XLSX_MESSAGES.unreadable };
  if (bytes.length < 22) return unreadable;

  // The end record is in the last 22 + 65,535 (comment) bytes.
  let eocd = -1;
  const stop = Math.max(0, bytes.length - 22 - 0xffff);
  for (let i = bytes.length - 22; i >= stop; i--) {
    if (u32(bytes, i) === EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return unreadable;
  if (eocd >= 20 && u32(bytes, eocd - 20) === ZIP64_LOCATOR) return { ok: false, error: XLSX_MESSAGES.unreadable };

  const total = u16(bytes, eocd + 10);
  const dirSize = u32(bytes, eocd + 12);
  const dirOffset = u32(bytes, eocd + 16);
  if (total === 0xffff || dirSize === 0xffffffff || dirOffset === 0xffffffff) return unreadable;
  if (total > MAX_XLSX_ENTRIES) return { ok: false, error: XLSX_MESSAGES.tooManyParts };
  if (dirOffset + dirSize > eocd) return unreadable;

  const entries: ZipEntry[] = [];
  let xmlBytes = 0;
  let o = dirOffset;
  for (let n = 0; n < total; n++) {
    if (o + 46 > eocd || u32(bytes, o) !== CENTRAL) return unreadable;
    const flags = u16(bytes, o + 8);
    const method = u16(bytes, o + 10);
    const compressedSize = u32(bytes, o + 20);
    const size = u32(bytes, o + 24);
    const nameLen = u16(bytes, o + 28);
    const extraLen = u16(bytes, o + 30);
    const commentLen = u16(bytes, o + 32);
    const localOffset = u32(bytes, o + 42);
    if (compressedSize === 0xffffffff || size === 0xffffffff || localOffset === 0xffffffff) return unreadable;
    if (o + 46 + nameLen > eocd || localOffset + compressedSize > dirOffset) return unreadable;
    let name = "";
    for (let i = 0; i < nameLen; i++) name += String.fromCharCode(bytes[o + 46 + i]);
    const entry = { name, method, compressedSize, size, encrypted: (flags & 1) === 1 };
    entries.push(entry);
    if (isXmlPart(name)) {
      xmlBytes += size;
      if (xmlBytes > MAX_XLSX_XML_BYTES) return { ok: false, error: XLSX_MESSAGES.expands };
    }
    o += 46 + nameLen + extraLen + commentLen;
  }
  if (entries.some((e) => e.encrypted && isXmlPart(e.name))) return unreadable;
  return { ok: true, entries };
}

// ---------------------------------------------------------------------
// The workbook: sheets, their files, the date system
// ---------------------------------------------------------------------

const decodeXmlText = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, "&");

function attrs(tag: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of tag.matchAll(/([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) out.set(m[1], decodeXmlText(m[3] ?? m[4] ?? ""));
  return out;
}

/** An attribute by local name, whatever its prefix (`r:id`, `x:id`). */
function attrLocal(a: Map<string, string>, local: string): string | undefined {
  for (const [k, v] of a) if (k === local || k.endsWith(`:${local}`)) return v;
  return undefined;
}

export type WorkbookSheet = { name: string; relationId: string };

export function parseWorkbook(xml: string): { sheets: WorkbookSheet[]; date1904: boolean } {
  const sheets: WorkbookSheet[] = [];
  for (const m of xml.matchAll(/<(?:\w+:)?sheet\b[^>]*>/g)) {
    const a = attrs(m[0]);
    const name = a.get("name");
    const relationId = attrLocal(a, "id");
    const state = a.get("state");
    // Hidden sheets aren't offered: nobody chooses a sheet they can't see in Excel.
    if (name && relationId && state !== "hidden" && state !== "veryHidden") sheets.push({ name, relationId });
  }
  const pr = /<(?:\w+:)?workbookPr\b[^>]*>/.exec(xml);
  const d = pr ? attrs(pr[0]).get("date1904") : undefined;
  return { sheets, date1904: d === "1" || d === "true" };
}

export type WorkbookRels = { sheets: Map<string, string>; sharedStrings: string | null; styles: string | null };

/** Where each part lives, resolved the way the library resolves it. */
export function parseWorkbookRels(xml: string): WorkbookRels {
  const out: WorkbookRels = { sheets: new Map(), sharedStrings: null, styles: null };
  const resolve = (t: string) => (t.startsWith("/") ? t.slice(1) : `xl/${t}`);
  for (const m of xml.matchAll(/<(?:\w+:)?Relationship\b[^>]*>/g)) {
    const a = attrs(m[0]);
    const id = a.get("Id");
    const type = a.get("Type") ?? "";
    const target = a.get("Target");
    if (!id || !target || a.get("TargetMode") === "External") continue;
    const kind = type.slice(type.lastIndexOf("/") + 1);
    if (kind === "worksheet") out.sheets.set(id, resolve(target));
    else if (kind === "sharedStrings") out.sharedStrings = resolve(target);
    else if (kind === "styles") out.styles = resolve(target);
  }
  return out;
}

// ---------------------------------------------------------------------
// One sheet, scanned before the library reads it
// ---------------------------------------------------------------------

export type SheetScan =
  | { ok: false; error: (typeof XLSX_MESSAGES)["outOfRange"] | (typeof XLSX_MESSAGES)["uncalculated"]; rowCount: number }
  | {
      ok: true;
      /** Rows holding at least one value. */
      rowCount: number;
      /** Spreadsheet row numbers holding an Excel error cell (t="e"). */
      errorRows: number[];
    };

function columnNumber(letters: string): number {
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

/**
 * Every cell reference is checked against row 10,000 and column 100, so a
 * tiny file naming cell XFD1048576 is refused here instead of the library
 * padding out a million rows. A formula with no saved value refuses the
 * file (Sorrel never calculates one); an error cell marks its row.
 */
export function scanSheet(xml: string, opts: { checkLimits: boolean } = { checkLimits: true }): SheetScan {
  const valueRows = new Set<number>();
  const errorRows = new Set<number>();
  let uncalculated = false;
  let row = 0;

  // Rows and cells in document order. A cell without its own reference
  // takes the next column; a row without one, the next row.
  const re = /<(?:\w+:)?row\b([^>]*?)(\/?)>|<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g;
  let col = 0;
  for (let m = re.exec(xml); m !== null; m = re.exec(xml)) {
    if (m[1] !== undefined) {
      const r = /\br\s*=\s*"(\d+)"/.exec(m[1]);
      row = r ? Number(r[1]) : row + 1;
      col = 0;
      if (opts.checkLimits && row > MAX_XLSX_ROW) return { ok: false, error: XLSX_MESSAGES.outOfRange, rowCount: valueRows.size };
      continue;
    }
    const a = m[3] ?? "";
    const ref = /\br\s*=\s*"([A-Z]+)(\d+)"/.exec(a);
    if (ref) {
      col = columnNumber(ref[1]);
      row = Number(ref[2]);
    } else {
      col += 1;
    }
    if (opts.checkLimits && (row > MAX_XLSX_ROW || col > MAX_XLSX_COLUMN)) {
      return { ok: false, error: XLSX_MESSAGES.outOfRange, rowCount: valueRows.size };
    }
    const inner = m[4] ?? "";
    const hasValue = /<(?:\w+:)?v\b/.test(inner);
    if (/<(?:\w+:)?f\b/.test(inner) && !hasValue) uncalculated = true;
    if (/\bt\s*=\s*"e"/.test(a)) errorRows.add(row);
    if (/<(?:\w+:)?v\b[^>]*>[^<]|<(?:\w+:)?is\b/.test(inner)) valueRows.add(row);
  }
  if (uncalculated) return { ok: false, error: XLSX_MESSAGES.uncalculated, rowCount: valueRows.size };
  return { ok: true, rowCount: valueRows.size, errorRows: [...errorRows].sort((x, y) => x - y) };
}

// ---------------------------------------------------------------------
// Cells to text
// ---------------------------------------------------------------------

/** A numeric cell's raw text, kept apart from text cells (parseNumber returns one). */
export class ExcelNumber {
  constructor(readonly raw: string) {}
}

const pow10 = (n: number) => BigInt(`1${"0".repeat(n)}`);
const ZERO = BigInt(0);
const ONE = BigInt(1);
const TWO = BigInt(2);
const HUNDRED = BigInt(100);

/**
 * Excel's stored number text ("12.300000000000001", "-5.75", "1E-3") to
 * text rounded to cents, in decimal -- never through a float. Whole numbers
 * stay whole ("1234", so a reference number isn't "1234.00"); anything else
 * gets two places ("12.30"). Half a cent rounds away from zero. Text that
 * isn't a number Excel writes comes back unchanged.
 */
export function excelNumberText(raw: string): string {
  const m = /^([+-])?(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(raw.trim());
  if (!m || (m[2] === "" && (m[3] ?? "") === "")) return raw;
  const negative = m[1] === "-";
  const frac = m[3] ?? "";
  const exp = Number(m[4] ?? "0");
  if (!Number.isSafeInteger(exp) || Math.abs(exp) > 400) return raw;
  const digits = BigInt(`${m[2]}${frac}` || "0");
  // value = digits * 10^(exp - frac.length); cents = value * 100.
  const shift = exp - frac.length + 2;
  let cents: bigint;
  if (shift >= 0) {
    cents = digits * pow10(shift);
  } else {
    const div = pow10(-shift);
    const q = digits / div;
    cents = (digits % div) * TWO >= div ? q + ONE : q;
  }
  const whole = cents / HUNDRED;
  const part = cents % HUNDRED;
  const text = part === ZERO ? whole.toString() : `${whole.toString()}.${part.toString().padStart(2, "0")}`;
  return negative && cents !== ZERO ? `-${text}` : text;
}

/**
 * A date-formatted cell, already converted by the library with the
 * workbook's date system, to the ISO date text the CSV path reads. The
 * library builds it from a UTC timestamp, so the UTC calendar day is the
 * cell's day; a time of day is dropped.
 */
export function excelDateText(d: Date): string {
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getUTCFullYear();
  return `${String(y).padStart(4, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

export function cellText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v;
  if (v instanceof ExcelNumber) return excelNumberText(v.raw);
  if (v instanceof Date) return excelDateText(v);
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  // A plain number can't happen with parseNumber set; refuse to float-format it.
  return "";
}

/** The library's rows to Records: every cell a string, row N at index N-1. */
export function toRecords(rows: readonly (readonly unknown[])[]): string[][] {
  return rows.map((r) => r.map(cellText));
}

// ---------------------------------------------------------------------
// After the shared read: rows with an Excel error
// ---------------------------------------------------------------------

/**
 * Rows holding an Excel error cell are listed under "couldn't be read",
 * by spreadsheet row number, whatever the CSV read made of them -- a
 * blank-looking row of #REF! included. Only rows below the header count.
 */
export function applyCellErrors(read: ReadResult, errorRows: readonly number[], headerRow: number): ReadResult {
  const errors = new Set(errorRows.filter((r) => r > headerRow));
  if (errors.size === 0) return read;
  const listed = new Map<number, UnreadableRow>();
  for (const u of read.unreadable) listed.set(u.row, u);
  for (const r of read.rows) {
    if (errors.has(r.row)) listed.set(r.row, { row: r.row, rawDate: r.rawDate, rawAmount: r.rawAmount, reason: CELL_ERROR_REASON });
  }
  for (const row of errors) {
    const was = listed.get(row);
    listed.set(row, { row, rawDate: was?.rawDate ?? "", rawAmount: was?.rawAmount ?? "", reason: CELL_ERROR_REASON });
  }
  return {
    rows: read.rows.filter((r) => !errors.has(r.row)),
    unreadable: [...listed.values()].sort((a, b) => a.row - b.row),
    zeroSkipped: read.zeroSkipped,
  };
}

// ---------------------------------------------------------------------
// What the Web Worker hands back
// ---------------------------------------------------------------------

export type XlsxSheetInfo = { name: string; rowCount: number };

export type XlsxResult =
  | { ok: false; error: string }
  | {
      ok: true;
      sheets: XlsxSheetInfo[];
      /** Index into `sheets` of the sheet read. */
      sheetIndex: number;
      records: Records;
      errorRows: number[];
    };

export type XlsxRequest = { bytes: ArrayBuffer; sheet: number | null };
