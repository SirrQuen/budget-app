// Excel import (docs/Goals-and-Import.md, Part C). Every workbook here is
// built in code by lib/xlsxFixture.ts -- no binary fixtures.

import { test } from "node:test";
import assert from "node:assert/strict";
import Papa from "papaparse";
import { zipSync } from "fflate";
import {
  CELL_ERROR_REASON,
  MAX_XLSX_BYTES,
  XLSX_MESSAGES,
  applyCellErrors,
  excelDateText,
  excelNumberText,
  scanSheet,
  scanZipDirectory,
  sniffFile,
  type XlsxResult,
} from "./importXlsx";
import { readXlsx } from "./readXlsx";
import {
  countDataRecords,
  findHeaderRow,
  headerCandidates,
  readRows,
  withHeaderAt,
  type ColumnMap,
  type Records,
} from "./importCsv";
import { buildXlsx, lieAboutSize, oleFile, serial1900, serial1904, type FixtureCell } from "./xlsxFixture";

const TODAY = "2026-11-29";
const MAP: ColumnMap = { date: 0, description: 1, amount: { kind: "signed", column: 2 }, category: null, notes: null };

function ok(r: XlsxResult) {
  assert.equal(r.ok, true, r.ok ? "" : r.error);
  if (!r.ok) throw new Error("unreachable");
  return r;
}

async function read(rows: FixtureCell[][], opts: { date1904?: boolean | "true" } = {}) {
  return ok(await readXlsx(buildXlsx({ sheets: [{ name: "Sheet1", rows }], date1904: opts.date1904 }), null));
}

const csv = (text: string): Records => Papa.parse(text, { skipEmptyLines: false }).data;

// ---- numbers and dates --------------------------------------------

test("numbers: Excel's raw text to cents, in decimal, never a float", () => {
  assert.equal(excelNumberText("12.300000000000001"), "12.30");
  assert.equal(excelNumberText("12.299999999999999"), "12.30");
  assert.equal(excelNumberText("-5.75"), "-5.75");
  assert.equal(excelNumberText("1234"), "1234");
  assert.equal(excelNumberText("0.005"), "0.01"); // half a cent rounds away from zero
  assert.equal(excelNumberText("-0.005"), "-0.01");
  assert.equal(excelNumberText("-0.004"), "0");
  assert.equal(excelNumberText("1E-3"), "0");
  assert.equal(excelNumberText("1.5E+3"), "1500");
  assert.equal(excelNumberText("1.2345678901234E+2"), "123.46");
  assert.equal(excelNumberText("not a number"), "not a number");
});

test("dates: the library's UTC timestamp to the ISO text the CSV path reads", () => {
  assert.equal(excelDateText(new Date(Date.UTC(2026, 10, 3))), "2026-11-03");
  assert.equal(excelDateText(new Date(Date.UTC(2026, 10, 3, 18, 30))), "2026-11-03"); // a time of day is dropped
  assert.equal(excelDateText(new Date(NaN)), "");
});

test("1900 and 1904 date systems read the same day", async () => {
  const a = await read([["Date", "Description", "Amount"], [{ date: serial1900("2026-11-03") }, "A", 1]]);
  const b = await read([["Date", "Description", "Amount"], [{ date: serial1904("2026-11-03") }, "A", 1]], { date1904: true });
  // date1904="true" is valid OOXML; the library itself only reads "1".
  const c = await read([["Date", "Description", "Amount"], [{ date: serial1904("2026-11-03") }, "A", 1]], { date1904: "true" });
  for (const r of [a, b, c]) assert.equal(r.records[1][0], "2026-11-03");
});

test("date-formatted numbers become ISO dates; text dates pass through unchanged", async () => {
  const r = await read([
    ["Date", "Description", "Amount"],
    [{ date: serial1900("2026-11-03") }, "Built-in date format", 1],
    [{ iso: serial1900("2026-11-04") }, "Custom yyyy-mm-dd", 1],
    ["03/11/2026", "Text date", 1],
    [46000, "Plain number, General format", 1],
  ]);
  assert.deepEqual(
    r.records.slice(1).map((x) => x[0]),
    ["2026-11-03", "2026-11-04", "03/11/2026", "46000"],
  );
});

test("amounts: numbers, text and negatives in parentheses, with float leftovers rounded", async () => {
  const r = await read([
    ["Date", "Description", "Amount"],
    ["2026-11-01", "Number", -5.75],
    ["2026-11-02", "Float leftovers", { num: "12.300000000000001" }],
    ["2026-11-03", "Text amount", "$1,234.56"],
    ["2026-11-04", "Text parentheses", "(12.00)"],
    ["2026-11-05", "Number shown in parentheses", { paren: -12 }],
  ]);
  const rows = readRows(r.records, MAP, "negative", { today: TODAY, order: null });
  assert.deepEqual(rows.unreadable, []);
  assert.deepEqual(
    rows.rows.map((x) => [x.cents, x.type]),
    [
      [575, "Expense"],
      [1230, "Income"],
      [123456, "Income"],
      [1200, "Expense"],
      [1200, "Expense"],
    ],
  );
});

// ---- formulas and errors ------------------------------------------

test("a formula with a saved value is read as that value", async () => {
  const r = await read([["Date", "Description", "Amount"], ["2026-11-01", { formula: '"Coffee"&" shop"', cached: "Coffee shop" }, { formula: "2*3", cached: 6 }]]);
  assert.deepEqual(r.records[1], ["2026-11-01", "Coffee shop", "6"]);
});

test("a formula with no saved value refuses the file", async () => {
  const res = await readXlsx(buildXlsx({ sheets: [{ name: "S", rows: [["Date", "Description", "Amount"], ["2026-11-01", "A", { formula: "B1*2" }]] }] }), null);
  assert.deepEqual(res, { ok: false, error: XLSX_MESSAGES.uncalculated });
  assert.equal(XLSX_MESSAGES.uncalculated, "This file has formulas Excel hasn't calculated yet. Open it in Excel, save it, and try again.");
});

test("an error cell lists its row under couldn't be read, by spreadsheet row number", async () => {
  const r = await read([
    ["Date", "Description", "Amount"],
    ["2026-11-01", "Fine", -1],
    ["2026-11-02", "Broken", { error: "#REF!" }],
    [{ error: "#DIV/0!" }, { error: "#N/A" }, { error: "#REF!" }], // all errors: blank to the CSV read
  ]);
  assert.deepEqual(r.errorRows, [3, 4]);
  const out = applyCellErrors(readRows(r.records, MAP, "negative", { today: TODAY, order: null }), r.errorRows, 1);
  assert.deepEqual(out.rows.map((x) => x.row), [2]);
  assert.deepEqual(
    out.unreadable.map((u) => [u.row, u.reason]),
    [
      [3, CELL_ERROR_REASON],
      [4, CELL_ERROR_REASON],
    ],
  );
});

// ---- sheets --------------------------------------------------------

test("two sheets: names and row counts, the first with data chosen, another on request", async () => {
  const wb = buildXlsx({
    sheets: [
      { name: "Notes", rows: [] },
      { name: "Checking", rows: [["Date", "Description", "Amount"], ["2026-11-01", "A", 1], ["2026-11-02", "B", 2]] },
      { name: "Savings & more", rows: [["Date", "Description", "Amount"], ["2026-11-03", "C", 3]] },
      { name: "Hidden", rows: [["x", "y"]], hidden: true },
    ],
  });
  const first = ok(await readXlsx(wb, null));
  assert.deepEqual(first.sheets, [
    { name: "Notes", rowCount: 0 },
    { name: "Checking", rowCount: 3 },
    { name: "Savings & more", rowCount: 2 },
  ]);
  assert.equal(first.sheetIndex, 1);
  assert.equal(first.records[1][1], "A");
  const third = ok(await readXlsx(wb, 2));
  assert.equal(third.sheetIndex, 2);
  assert.deepEqual(third.records[1], ["2026-11-03", "C", "3"]);
});

test("an empty sheet: chosen, it has no records; a workbook of only empty sheets is refused", async () => {
  const wb = buildXlsx({ sheets: [{ name: "Data", rows: [["Date", "Amount"], ["2026-11-01", 1]] }, { name: "Empty", rows: [] }] });
  const empty = ok(await readXlsx(wb, 1));
  assert.deepEqual(empty.records, []);
  assert.equal(findHeaderRow(empty.records), null);
  const none = await readXlsx(buildXlsx({ sheets: [{ name: "Empty", rows: [] }] }), null);
  assert.deepEqual(none, { ok: false, error: XLSX_MESSAGES.noSheets });
});

test("blank rows are kept, so every record is its spreadsheet row", async () => {
  const r = ok(
    await readXlsx(buildXlsx({ sheets: [{ name: "S", startRow: 3, rows: [["Date", "Description", "Amount"], [], ["2026-11-01", "A", 1]] }] }), null),
  );
  assert.equal(r.records.length, 5);
  assert.deepEqual(r.records[0], ["", "", ""]);
  assert.deepEqual(r.records[2], ["Date", "Description", "Amount"]);
  assert.deepEqual(r.records[4], ["2026-11-01", "A", "1"]);
});

test("merged-looking data is not filled down", async () => {
  const r = await read([["Date", "Description", "Amount"], ["2026-11-01", "A", -1], [null, "B", -2]]);
  assert.deepEqual(r.records[2], ["", "B", "-2"]);
  const out = readRows(r.records, MAP, "negative", { today: TODAY, order: null });
  assert.deepEqual(out.unreadable.map((u) => [u.row, u.reason]), [[3, "Date missing"]]);
});

test("macros and embedded objects are never read", async () => {
  const wb = buildXlsx({
    sheets: [{ name: "S", rows: [["Date", "Amount"], ["2026-11-01", 1]] }],
    extra: { "xl/vbaProject.bin": new Uint8Array(2000).fill(7), "xl/embeddings/oleObject1.bin": new Uint8Array(100) },
  });
  assert.deepEqual(ok(await readXlsx(wb, null)).records, [["Date", "Amount"], ["2026-11-01", "1"]]);
});

// ---- refusals ------------------------------------------------------

test("an old .xls renamed .xlsx, and a password-protected workbook, are refused with the same message", async () => {
  assert.equal(sniffFile(oleFile("xls")), "ole");
  assert.deepEqual(await readXlsx(oleFile("xls"), null), { ok: false, error: XLSX_MESSAGES.unreadable });
  assert.deepEqual(await readXlsx(oleFile("encrypted"), null), { ok: false, error: XLSX_MESSAGES.unreadable });
  assert.equal(
    XLSX_MESSAGES.unreadable,
    "Sorrel can't read this file. It may be an older .xls file or password-protected. Save it as an Excel Workbook (.xlsx) without a password, or as CSV.",
  );
});

test("a zip that isn't a workbook, and garbage, are refused", async () => {
  const notWorkbook = zipSync({ "readme.txt": new TextEncoder().encode("hello") });
  assert.deepEqual(await readXlsx(notWorkbook, null), { ok: false, error: XLSX_MESSAGES.unreadable });
  assert.deepEqual(await readXlsx(new TextEncoder().encode("Date,Amount\n"), null), { ok: false, error: XLSX_MESSAGES.unreadable });
  const truncated = buildXlsx({ sheets: [{ name: "S", rows: [["a", "b"]] }] }).slice(0, 200);
  assert.deepEqual(await readXlsx(truncated, null), { ok: false, error: XLSX_MESSAGES.unreadable });
});

test("a file over 5 MB is refused before anything is read", async () => {
  const big = new Uint8Array(MAX_XLSX_BYTES + 1);
  big.set([0x50, 0x4b, 0x03, 0x04]);
  assert.deepEqual(await readXlsx(big, null), { ok: false, error: XLSX_MESSAGES.tooLarge });
});

test("a zip bomb by size is refused from the directory, before inflating", async () => {
  const bomb = buildXlsx({
    sheets: [{ name: "S", rows: [["a", "b"]] }],
    extra: { "xl/worksheets/padding.xml": new Uint8Array(51 * 1024 * 1024).fill(0x20) },
    level: 1,
  });
  assert.ok(bomb.length < 1024 * 1024, "the bomb itself is small");
  const scan = scanZipDirectory(bomb);
  assert.deepEqual(scan, { ok: false, error: XLSX_MESSAGES.expands });
  const started = Date.now();
  assert.deepEqual(await readXlsx(bomb, null), { ok: false, error: XLSX_MESSAGES.expands });
  assert.ok(Date.now() - started < 1000);
});

test("a directory that understates a part's size fails politely, never past its stated size", async () => {
  const honest = buildXlsx({ sheets: [{ name: "S", rows: Array.from({ length: 200 }, (_, i) => [`2026-11-01`, `Row ${i}`, i]) }] });
  const lying = lieAboutSize(honest, "xl/worksheets/sheet1.xml", 64);
  const res = await readXlsx(lying, null);
  assert.equal(res.ok, false);
});

test("more than 1,000 parts is refused", async () => {
  const files: Record<string, Uint8Array> = {};
  for (let i = 0; i < 1001; i++) files[`x/${i}.txt`] = new Uint8Array(1);
  assert.deepEqual(scanZipDirectory(zipSync(files, { level: 0 })), { ok: false, error: XLSX_MESSAGES.tooManyParts });
});

test("ZIP64 is refused", () => {
  const zip = buildXlsx({ sheets: [{ name: "S", rows: [["a", "b"]] }] });
  // Mark the end record's entry count as ZIP64's 0xFFFF.
  const out = zip.slice();
  for (let i = out.length - 22; i >= 0; i--) {
    if (out[i] === 0x50 && out[i + 1] === 0x4b && out[i + 2] === 0x05 && out[i + 3] === 0x06) {
      out[i + 10] = 0xff;
      out[i + 11] = 0xff;
      break;
    }
  }
  assert.deepEqual(scanZipDirectory(out), { ok: false, error: XLSX_MESSAGES.unreadable });
});

test("a cell at row 1,048,576 is refused fast, without padding a million rows", async () => {
  const wb = buildXlsx({
    sheets: [{ name: "S", sheetData: '<sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Date</t></is></c><c r="B1" t="inlineStr"><is><t>Amount</t></is></c></row><row r="1048576"><c r="A1048576"><v>1</v></c></row></sheetData>' }],
  });
  const started = Date.now();
  assert.deepEqual(await readXlsx(wb, null), { ok: false, error: XLSX_MESSAGES.outOfRange });
  assert.ok(Date.now() - started < 1000);
});

test("cell references: row 10,000 and column 100 are the limits", () => {
  const cell = (ref: string) => `<sheetData><row><c r="${ref}"><v>1</v></c></row></sheetData>`;
  const error = (xml: string) => {
    const s = scanSheet(xml);
    return s.ok ? null : s.error;
  };
  assert.equal(error(cell("CV10000")), null); // CV is column 100
  assert.equal(error(cell("CW1")), XLSX_MESSAGES.outOfRange);
  assert.equal(error(cell("A10001")), XLSX_MESSAGES.outOfRange);
  assert.equal(error('<sheetData><row r="10001"/></sheetData>'), XLSX_MESSAGES.outOfRange);
});

// ---- the header step, shared with CSV ------------------------------

test("a title row above the header: the header is found and row numbers hold", async () => {
  const r = await read([["Checking account activity"], [], ["Date", "Description", "Amount"], ["2026-11-01", "STARBUCKS", -5.75]]);
  const h = findHeaderRow(r.records);
  assert.equal(h, 2);
  const view = withHeaderAt(r.records, h!);
  assert.deepEqual(view[0], ["Date", "Description", "Amount"]);
  assert.equal(countDataRecords(view), 1);
  const out = readRows(view, MAP, "negative", { today: TODAY, order: null });
  assert.deepEqual(out.rows.map((x) => [x.row, x.cents]), [[4, 575]]);
});

test("a two-cell title is taken as the header until the person picks the real one", async () => {
  const r = await read([["Statement", "Checking"], ["Date", "Description", "Amount"], ["2026-11-01", "A", -1]]);
  assert.equal(findHeaderRow(r.records), 0);
  assert.deepEqual(
    headerCandidates(r.records).map((c) => c.row),
    [1, 2, 3],
  );
  const view = withHeaderAt(r.records, 1);
  const out = readRows(view, MAP, "negative", { today: TODAY, order: null });
  assert.deepEqual(out.rows.map((x) => x.row), [3]);
  assert.deepEqual(out.unreadable, []);
});

test("CSV: a title line above the header now works (it used to be refused)", () => {
  const records = csv("Account activity for Checking\nDate,Description,Amount\n2026-11-01,STARBUCKS,-5.75\n");
  const h = findHeaderRow(records);
  assert.equal(h, 1);
  const out = readRows(withHeaderAt(records, h!), MAP, "negative", { today: TODAY, order: null });
  assert.deepEqual(out.rows.map((x) => [x.row, x.description, x.cents]), [[3, "STARBUCKS", 575]]);
});

test("CSV: a plain file is unchanged by the header step", () => {
  const records = csv("Date,Description,Amount\n2026-11-01,A,-1\n\n2026-11-02,B,2\n");
  assert.equal(findHeaderRow(records), 0);
  assert.equal(withHeaderAt(records, 0), records);
  assert.equal(findHeaderRow(csv("Only one column\nx\n")), null);
});

// ---- parity --------------------------------------------------------

test("parity: the same data as CSV and as .xlsx gives identical preview rows", async () => {
  const data: [string, string, number, string][] = [
    ["2026-11-01", "STARBUCKS 1234", -5.75, "Coffee"],
    ["2026-11-02", "PAYROLL", 2000, ""],
    ["2026-11-03", "RENT", -1850, "Rent"],
    ["2026-11-04", "Refund, partial", 12.3, ""],
    ["2026-11-05", "Zero", 0, ""],
  ];
  const map: ColumnMap = { ...MAP, notes: 3 };
  const fromCsv = csv(
    ["Date,Description,Amount,Notes", ...data.map(([d, desc, a, n]) => `${d},"${desc}",${excelNumberText(String(a))},${n}`)].join("\n") + "\n",
  );
  const fromXlsx = await read([
    ["Date", "Description", "Amount", "Notes"],
    ...data.map(([d, desc, a, n]): FixtureCell[] => [{ date: serial1900(d) }, desc, a, n === "" ? null : n]),
  ]);
  const a = readRows(fromCsv, map, "negative", { today: TODAY, order: null });
  const b = readRows(fromXlsx.records, map, "negative", { today: TODAY, order: null });
  assert.equal(a.rows.length, 4);
  assert.deepEqual(b, a);
});
