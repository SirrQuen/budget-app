Sent:      2026-11-29
Migration: none
Merge:     f59dff7 (excel-import, fast-forward; no merge commit)
Deployed:  2026-11-29

---

**Draft. DEPLOY-DAY, announced by the dashboard's What's new card (the
"excel-import" line, lib/whatsNew.ts), not before deploy. No number
moves: import only adds rows a person confirms, through the same preview,
balance rule and one-shot insert as CSV. The privacy policy's import
sentence now says "a file (CSV or Excel)" (Last updated November 29,
2026): a correction, none of the three triggers, so no policy email
(ruled 2026-11-29). No processor, bank connection or deletion change; no
cookie or on-device key (the file type defaults to CSV each time). One
CSV change: a file with a title line above the column names now imports
instead of being refused. Named by its draft date until it's sent; rename
to the date it goes out (README). Matt sends it; never Claude.**

Import now reads Excel files (.xlsx) as well as CSV.

On the import screen, choose Excel (.xlsx) as the file type, then pick
your file. If the workbook has more than one sheet, Sorrel asks which one.
Everything after that is the import you know: check the columns, see what
it does to your balance, and nothing is saved until you press Import. The
file is read on your device and never uploaded.

If there's a title line above your column names, Sorrel now skips it and
says which row it's using as the header. You can pick a different row if
it guessed wrong. That works for CSV files too.

Sorrel reads the values Excel last saved. If a file has formulas Excel
hasn't calculated yet, open it in Excel, save it, and try again. Older
.xls files and password-protected workbooks can't be read: save them as
an Excel Workbook (.xlsx) without a password, or as CSV.
