// Writes the Excel import's test workbooks to a folder, for a browser check
// of the import page (docs/Goals-and-Import.md, Part C). Every byte comes
// from lib/xlsxFixture.ts -- nothing downloaded.
//
//   npx tsx scripts/make-xlsx-fixtures.ts <out-dir>
//
// Descriptions start "ZZ" so test rows are easy to find and undo.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildXlsx, oleFile, serial1900 } from "@/lib/xlsxFixture";

const out = process.argv[2];
if (!out) {
  console.error("usage: tsx scripts/make-xlsx-fixtures.ts <out-dir>");
  process.exit(1);
}
mkdirSync(out, { recursive: true });

const write = (name: string, bytes: Uint8Array) => {
  writeFileSync(join(out, name), bytes);
  console.log(join(out, name));
};

const d = (iso: string) => ({ date: serial1900(iso) });

write(
  "zz-small.xlsx",
  buildXlsx({
    sheets: [
      {
        name: "Activity",
        rows: [
          ["ZZ test bank · account activity"],
          [],
          ["Date", "Description", "Amount"],
          [d("2026-11-20"), "ZZ Coffee", -4.5],
          [d("2026-11-21"), "ZZ Groceries", { num: "-23.100000000000001" }],
          [d("2026-11-22"), "ZZ Refund", "(3.00)"],
          [d("2026-11-23"), "ZZ Broken cell", { error: "#REF!" }],
        ],
      },
      { name: "Notes", rows: [["Nothing", "here"]] },
    ],
  }),
);
write("zz-uncalculated.xlsx", buildXlsx({ sheets: [{ name: "S", rows: [["Date", "Description", "Amount"], [d("2026-11-20"), "ZZ", { formula: "1+1" }]] }] }));
write("zz-old.xls", oleFile("xls"));
write("zz-renamed-xls.xlsx", oleFile("xls"));
write("zz-is-really-excel.csv", buildXlsx({ sheets: [{ name: "S", rows: [["Date", "Description", "Amount"], [d("2026-11-20"), "ZZ", -1]] }] }));
writeFileSync(join(out, "zz-title.csv"), "ZZ test bank activity\nDate,Description,Amount\n2026-11-20,ZZ CSV coffee,-4.50\n");
console.log(join(out, "zz-title.csv"));
