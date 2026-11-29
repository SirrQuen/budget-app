// Builds small .xlsx files in code, for the import tests
// (lib/importXlsx.test.ts) and the browser check
// (scripts/make-xlsx-fixtures.ts). No binary fixtures from the internet:
// every byte of every test workbook is written here, by fflate.
//
// Test-only. Nothing in the app imports it.

import { zipSync } from "fflate";

/**
 * A cell, as Excel would store it:
 * - a string: a shared string;
 * - a number: a General-format number, stored as String(n);
 * - { num }: a number stored with exactly this raw text ("12.300000000000001");
 * - { date }: an Excel serial with a date format (style 1, numFmtId 14);
 * - { iso }: an Excel serial with a custom "yyyy-mm-dd" format (style 3);
 * - { paren }: a number with the "#,##0.00;(#,##0.00)" format (style 2);
 * - { formula, cached }: a formula with its saved value, or none;
 * - { error }: an error cell (#REF!, #DIV/0!);
 * - { inline }: an inline string;
 * - null: no cell.
 */
export type FixtureCell =
  | string
  | number
  | null
  | { num: string }
  | { date: number }
  | { iso: number }
  | { paren: number }
  | { formula: string; cached?: string | number }
  | { error: string }
  | { inline: string };

export type FixtureSheet = {
  name: string;
  rows?: FixtureCell[][];
  /** The first row's number (the rows before it simply don't exist). */
  startRow?: number;
  /** Replace the whole <sheetData> with this XML. */
  sheetData?: string;
  hidden?: boolean;
};

export type FixtureWorkbook = {
  sheets: FixtureSheet[];
  date1904?: boolean | "true";
  /** Extra parts, e.g. a VBA project, to show they're never read. */
  extra?: Record<string, Uint8Array>;
  /** Deflate level for the parts (default 6). */
  level?: 0 | 1 | 6 | 9;
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function columnLetters(n: number): string {
  let s = "";
  for (let c = n; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + ((c - 1) % 26)) + s;
  return s;
}

export function buildXlsx(wb: FixtureWorkbook): Uint8Array {
  const strings: string[] = [];
  const stringIndex = new Map<string, number>();
  const shared = (s: string) => {
    let i = stringIndex.get(s);
    if (i === undefined) {
      i = strings.length;
      strings.push(s);
      stringIndex.set(s, i);
    }
    return i;
  };

  const sheetXml = wb.sheets.map((sheet) => {
    if (sheet.sheetData !== undefined) {
      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${sheet.sheetData}</worksheet>`;
    }
    const start = sheet.startRow ?? 1;
    const rows = (sheet.rows ?? [])
      .map((cells, i) => {
        const r = start + i;
        const body = cells
          .map((cell, j) => {
            const ref = `${columnLetters(j + 1)}${r}`;
            if (cell === null) return "";
            if (typeof cell === "string") return `<c r="${ref}" t="s"><v>${shared(cell)}</v></c>`;
            if (typeof cell === "number") return `<c r="${ref}"><v>${String(cell)}</v></c>`;
            if ("num" in cell) return `<c r="${ref}"><v>${cell.num}</v></c>`;
            if ("date" in cell) return `<c r="${ref}" s="1"><v>${cell.date}</v></c>`;
            if ("iso" in cell) return `<c r="${ref}" s="3"><v>${cell.iso}</v></c>`;
            if ("paren" in cell) return `<c r="${ref}" s="2"><v>${cell.paren}</v></c>`;
            if ("formula" in cell) {
              const cached = cell.cached === undefined ? "" : `<v>${esc(String(cell.cached))}</v>`;
              const t = typeof cell.cached === "string" ? ' t="str"' : "";
              return `<c r="${ref}"${t}><f>${esc(cell.formula)}</f>${cached}</c>`;
            }
            if ("error" in cell) return `<c r="${ref}" t="e"><v>${esc(cell.error)}</v></c>`;
            return `<c r="${ref}" t="inlineStr"><is><t>${esc(cell.inline)}</t></is></c>`;
          })
          .join("");
        return `<row r="${r}">${body}</row>`;
      })
      .join("");
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`;
  });

  const date1904 = wb.date1904 === true ? ' date1904="1"' : wb.date1904 === "true" ? ' date1904="true"' : "";
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><workbookPr${date1904}/><sheets>${wb.sheets
    .map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}"${s.hidden ? ' state="hidden"' : ""} r:id="rId${i + 1}"/>`)
    .join("")}</sheets></workbook>`;

  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const n = wb.sheets.length;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${wb.sheets
    .map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
    .join("")}<Relationship Id="rId${n + 1}" Type="${rel}/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rId${n + 2}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`;

  const sst = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strings.length}" uniqueCount="${strings.length}">${strings
    .map((s) => `<si><t xml:space="preserve">${esc(s)}</t></si>`)
    .join("")}</sst>`;

  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00;(#,##0.00)"/><numFmt numFmtId="165" formatCode="yyyy-mm-dd"/></numFmts><cellStyleXfs count="1"><xf numFmtId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" xfId="0"/><xf numFmtId="14" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`;

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/></Types>`;
  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`;

  const enc = new TextEncoder();
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": enc.encode(contentTypes),
    "_rels/.rels": enc.encode(rootRels),
    "xl/workbook.xml": enc.encode(workbook),
    "xl/_rels/workbook.xml.rels": enc.encode(rels),
    "xl/sharedStrings.xml": enc.encode(sst),
    "xl/styles.xml": enc.encode(styles),
    ...Object.fromEntries(sheetXml.map((x, i) => [`xl/worksheets/sheet${i + 1}.xml`, enc.encode(x)])),
    ...(wb.extra ?? {}),
  };
  return zipSync(files, { level: wb.level ?? 6 });
}

/**
 * The first bytes of an OLE compound file -- what an old .xls and a
 * password-protected .xlsx both are -- followed by filler, and the stream
 * names an encrypted workbook carries. Not a working file of either kind:
 * the reader refuses on the signature, as it must for both.
 */
export function oleFile(kind: "xls" | "encrypted"): Uint8Array {
  const out = new Uint8Array(4096);
  out.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 0);
  const name = kind === "xls" ? "Workbook" : "EncryptedPackage";
  for (let i = 0; i < name.length; i++) out[1024 + i * 2] = name.charCodeAt(i);
  return out;
}

/** Overwrite the central directory's uncompressed size of one entry: a zip that lies. */
export function lieAboutSize(zip: Uint8Array, entryName: string, size: number): Uint8Array {
  const out = zip.slice();
  for (let o = 0; o + 46 < out.length; o++) {
    if (out[o] !== 0x50 || out[o + 1] !== 0x4b || out[o + 2] !== 0x01 || out[o + 3] !== 0x02) continue;
    const nameLen = out[o + 28] | (out[o + 29] << 8);
    const name = new TextDecoder().decode(out.subarray(o + 46, o + 46 + nameLen));
    if (name !== entryName) continue;
    new DataView(out.buffer, out.byteOffset).setUint32(o + 24, size, true);
    return out;
  }
  throw new Error(`no entry ${entryName}`);
}

/** Excel's 1900-system serial for an ISO date (valid after 1900-03-01). */
export function serial1900(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000 + 25_569;
}

/** The 1904 system counts from 1904-01-01: 1,462 days fewer. */
export function serial1904(iso: string): number {
  return serial1900(iso) - 1462;
}
