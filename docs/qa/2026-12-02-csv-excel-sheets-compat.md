# QA: CSV import from Excel and Google Sheets

Date: 2026-12-02 · Branch: `bugfix/csv-excel-sheets-compat` · Plan: [2026-12-02-csv-excel-sheets-compat](../plans/2026-12-02-csv-excel-sheets-compat.md)
Modules: platform change, [ADR 0024](../architecture/0024-csv-import-excel-sheets.md); delta in [stock opname Count CSV](../modules/warehouse/stock-opname/api.md)
Head commit: `26eb6284c` (code; this report and its records follow) · Team mode: solo · QA holder: Mikael Aditya N
Result: PASS · Sign-off: Mikael Aditya N, 2026-12-02 (black box, end stop)

## Environment

- API: `http://localhost:3000`, started from this branch (`apps/api/src/server.ts`). Web: `http://localhost:3001` (`vite dev`), same branch.
- Database: `flamboyan_csvcompat_qa`, a disposable copy (`pg_dump`) of the local development database `flamboyan`, made on 2026-12-02. Never the development or the production database. Redis: index 1 on port 6379 (from `apps/api/.env`). Only the preview cache of each upload was written there; no case clicked Execute, so no import job ran and no table row changed.
- Account: `qa-csv@local.test` (role of the system position Developer), created in the copy only for this run. The password stays in a local file outside the repo; it does not appear here.
- Tools: the Orca browser (Orca 1.4.285) in the user's right pane, driven by an Orca worker `claude:haiku` (dispatches `ctx_127ed82d22e0`, `ctx_d31f88ee5b2e`), screenshots checked by the orchestrator `claude:claude-opus-5-5`; preview only, no Execute click.
- Sample files: written by a script with the exact bytes of the two tools (the user did not supply real files): Excel with the Indonesian regional setting = `;` separator, Windows-1252, CRLF, the displayed value (`1,5`, `10.000`); Google Sheets = `,` separator, UTF-8 without BOM, CRLF. First bytes (hex):
  - `excel-rm.csv`: `424152434f44453b4d4154455249414c204e414d453b...` (`BARCODE;MATERIAL NAME;...`)
  - `excel-supplier.csv`: `4e414d450d0a4b6f706920436166e920d10d0a` (`é` = `e9`, `Ñ` = `d1`, Windows-1252)
  - `sheets-rm.csv`: `424152434f44452c4d4154455249414c204e414d452c...` (`BARCODE,MATERIAL NAME,...`)
  - `excel-saved-as-xlsx.csv`: `504b0304...` (ZIP header of an `.xlsx`)
- Evidence (local, gitignored, `docs/qa/README.md` rule, L208): `.design-board/qa/csv-excel-sheets-compat/` holds the screenshots, the worker report `REPORT.md`, the two worker specs (`live-qa-spec.md`, `live-qa2-spec.md`), and the sample files.
- Data note: in this database the RM issuance import is disabled ("RM Issuance nonaktif karena FG Forecast aktif", issuance mode, `r1-rm-issuance-disabled.png`). The live numeric cases ran on the RM master import, which uses the same `sanitizeNumber` rule. The RM issuance numeric cases run as HTTP route tests (rows BB-A*).

## Black box

Live rows (BB-L) ran in the browser. Automated rows (BB-A) ran through the HTTP routes (`app.request`, real Postgres and Redis) in the baseline `backend-verify` at `7888e9d68` (8,795 pass) and the UI suite (3,210 pass).

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB-L1 | AC15 | main | Open `/inventory/rm/import` | Info box "Aturan file CSV" with five rules above "Pilih File", before a file is chosen | Shown, five rules verbatim | PASS | `bb1-rules.png` |
| BB-L2 | AC1, AC8 | main | Upload `excel-rm.csv` (`;`, Windows-1252) | Preview, no "Format CSV tidak valid"; DP120V1-W valid with MOQ 1.5 and PRICE 10000 | "3 BARIS, 1 VALID, 2 INVALID"; DP120V1-W valid, MOQ "1,5", HARGA "10.000" (UI number format of 10000) | PASS | `bb2-excel-preview.png` |
| BB-L3 | AC11 | negative | Same file, row A10M-MAS with PRICE `10.000` | Invalid: "Angka '10.000' ambigu. Tulis 10000 atau 10." | Exact text | PASS | `bb2-excel-preview.png` |
| BB-L4 | AC12b | negative | Same file, row A10M-UNS with MOQ `1 000` | Invalid with the BR4 message | "Angka '1 000' tidak valid. Pakai koma atau titik untuk desimal, tanpa pemisah ribuan (contoh: 10000 atau 1,5)." | PASS | `bb2-excel-preview.png` |
| BB-L5 | AC2, AC9, AC10 | main | "Ganti File", upload `sheets-rm.csv` (`,`, UTF-8) | All three rows valid; MOQ 1.5, PRICE 10000, MOQ 1000 | "3 BARIS, 3 VALID"; worker snapshot: MOQ "1,5", HARGA "10.000", MOQ "1.000" (UI format) | PASS | `bb3-sheets-preview.png`, `REPORT.md` |
| BB-L6 | AC17 | negative | Upload `excel-saved-as-xlsx.csv` | Error "File Excel (.xlsx) tidak didukung. Simpan sebagai CSV.", no preview | Toast "Terjadi kesalahan" with that exact text; page stays on step 1 (rerun by the orchestrator) | PASS | `bb4-xlsx-error-orchestrator.png` |
| BB-L7 | AC4, AC15 | main | Open `/suppliers/import`, upload `excel-supplier.csv` (Windows-1252) | Rules box visible; NAME "Kopi Café Ñ" intact | Rules box shown; "1 BARIS, 1 VALID", NAMA SUPPLIER "Kopi Café Ñ" | PASS | `bb5-supplier-rules.png`, `bb5-supplier-preview.png` |
| BB-A1 | AC3 | boundary | FG preview, `;` file, unquoted NAME `Kopi, Susu` | NAME stays "Kopi, Susu" | As expected | PASS | `apps/api/src/test/inventory/fg/import/import.csv-compat.route.test.ts` → "AC3: a comma inside an unquoted NAME cell of a semicolon file stays text" |
| BB-A2 | AC5 | main | UTF-8 file with BOM | First header `CODE`, NAME "Kopi Ñ" | As expected | PASS | `apps/api/src/test/lib/csv.test.ts` → "reads a UTF-8 file with BOM and leaves no BOM in the first header" |
| BB-A3 | AC6 | main | `.csv` part sent as `application/vnd.ms-excel` | Accepted | Accepted; note: Bun 1.4.5 sets the type from the extension (ADR 0024 Context) | PASS | `apps/api/src/test/lib/get.file.test.ts` → "accepts a .csv sent as application/vnd.ms-excel and returns its bytes (AC6)" |
| BB-A4 | AC7 | negative | `.pdf` as `application/pdf` | 400 "Format file tidak valid. Hanya .csv yang diterima" | As expected | PASS | `get.file.test.ts` → "refuses a .pdf sent as application/pdf with the current 400 text (AC7)" |
| BB-A5 | AC8, AC9 | main | RM issuance preview, QTY `1,5` and `1.5` | 1.5 | As expected | PASS | `apps/api/src/test/inventory/issuance/rm/import/import.csv-compat.routes.test.ts` → "AC8", "AC9" |
| BB-A6 | AC11b, AC11c | negative, boundary | RM issuance QTY `1,500`; QTY `1000,500` | Ambiguous; 1000.5 | As expected | PASS | same file → "AC11b", "AC11c" |
| BB-A7 | AC12, AC12c | negative, boundary | RM issuance QTY `1.500,25`; QTY ` 2,5 ` | Invalid with the BR4 message; 2.5 | As expected | PASS | same file → "AC12", "AC12c" |
| BB-A8 | AC13 | main | Stock opname count, RM `2,5` in a `;` file | 2.5 | As expected | PASS | `apps/api/src/test/warehouse/stock-opname/count.service.test.ts` → "reads a comma decimal in an RM count: 2,5 in a semicolon file is 2.5 (AC13)" |
| BB-A9 | AC14 | main | FG recipe `;` file, QUANTITY `0,125` | 0.125 | As expected | PASS | `apps/api/src/test/forecast/recipe/import/import.preview.test.ts` (T9 cases) |
| BB-A10 | AC15 | main | The other six import screens (FG, fragrance, FG issuance, RM issuance, stock opname dialog, recipe) | "Aturan file CSV" before a file is chosen | Rendered in each | PASS | `apps/web/src/test/**/csv-rules.test.tsx`, issuance and stock opname component tests (T14) |
| BB-A11 | AC16 | negative | Supplier preview, a row longer than the header | 400, not 500 | 400 `INVALID_CSV_FORMAT` | PASS | `apps/api/src/test/suppliers/import/import.csv-compat.route.test.ts` → "AC16" |
| BB-A12 | – (S06) | boundary | Supplier, fragrance, FG, RM preview with a multipart body above 10 MB + 1 MiB | 413 "Ukuran multipart melebihi batas 10 MB" | As expected | PASS | route tests of T11 F-01 |
| BB-A13 | – | permission | Import routes | Unchanged guards (`requirePerm` of each import) | Neighbor 401/403 route tests green in the baseline | PASS | baseline `backend-verify` 8,795 pass |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1, AC1–AC3 | `apps/api/src/lib/csv.ts:33` `DetectCsvDelimiter` | `;` count > `,` count → `;`; tie or fewer → `,`; quotes and multiline header | `apps/api/src/test/lib/csv.test.ts` → "reads a semicolon header…", "picks the comma when the header has one comma and one semicolon", "keeps a quoted multiline header cell in one header record" | PASS | |
| WB2 | BR2, AC4, AC5 | `apps/api/src/lib/csv.ts:16` `DecodeCsv` | UTF-16LE BOM; UTF-8 fatal ok; fallback Windows-1252 | `csv.test.ts` → "decodes UTF-16LE with BOM…", "reads a Windows-1252 byte 0xD1 as Ñ", "reads a UTF-8 file with BOM…" | PASS | |
| WB3 | BR7, AC16 | `apps/api/src/lib/csv.ts:86` | `CsvError` → 400 `INVALID_CSV_FORMAT`; other errors rethrown | `csv.test.ts` → "refuses a row with more columns than the header as a 400 error", "refuses a Windows-1252 record of 40,000 euro signs as a 400 error" | PASS | Record limit counts UTF-8 bytes (ADR 0024 §1) |
| WB4 | BR7 (row numbers) | `apps/api/src/lib/csv.ts:55` `TrackCsvSourceRows`; recipe parser | Blank lines, CRLF, quoted multiline cells | `csv.test.ts` TrackCsvSourceRows test; `import.preview.test.ts` row_number tests | PASS | Pre-existing recipe row-number bug fixed (be review r1 S1-F1) |
| WB5 | BR3, AC6, AC7 | `apps/api/src/lib/get.file.ts:12` | MIME in list → continue; else 400 | `get.file.test.ts` → AC6, AC7 | PASS | |
| WB6 | BR9, AC17 | `apps/api/src/lib/get.file.ts:45`, `:46` | ZIP or OLE2 signature → 400 `XLSX_NOT_SUPPORTED` | `get.file.test.ts` → AC17, "refuses a legacy .xls…(T11 F-02)" | PASS | |
| WB7 | BR4, BR5, BR8 | `packages/shared/src/lib/csv-number.ts:14` `parseCsvNumber` | empty; invalid (two separators, inner space, letters, non-finite); ambiguous (1–3 digit integer not starting with 0 + 3 decimals); `-0` → 0 | `packages/shared/src/lib/csv-number.test.ts` (37 assertions incl. edge cases of contract review r1) | PASS | |
| WB8 | BR5, BR8 | `packages/shared/src/lib/sanitize-number.ts:15` | refusal → one issue + `z.NEVER`, also on optional columns; number input passes | `sanitize-number.test.ts`; FG, RM, FG issuance, RM issuance `import.schema.test.ts` | PASS | Optional columns no longer default bad text to 0 |
| WB9 | BR4, AC13 | `apps/api/src/modules/application/warehouse/stock-opname/count/count-csv.utils.ts` `parseCountedQty` | empty → old message; refusal → §6 message; number → FG/RM schema | `count.service.test.ts` (T9 cases) | PASS | |
| WB10 | BR4, AC14 | `packages/shared/src/forecast/recipe/import/import.schema.ts` QUANTITY | `parseCsvNumber` then 6-decimal and range checks | `import.schema.test.ts` (recipe) | PASS | |
| WB11 | BR6, AC15 | `apps/web/src/components/import/csv-rules-alert.tsx` + 8 upload areas (ADR 0024 §7 table) | static text, info tokens | `apps/web/src/test/components/import/csv-rules-alert.test.tsx` + one case per screen | PASS | |
| WB12 | S06 | the four `import.route.ts` preview routes (supplier, fragrance, FG, RM); recipe under `recipe.route.ts` | `bodyLimit` before `GetUploadedFile` | 413 route tests (T11 F-01) | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be (with the contract) | `docs/reviews/2026-12-02-csv-compat-be-security.md` | 0 (F-01 medium fixed; F-02 fixed; F-03, F-04 low accepted) | PASS |
| fe | `docs/reviews/2026-12-02-csv-compat-fe-security.md` | 0 | PASS |

`bun run check:security` at `7888e9d68`: `security-quality: PASS (64 changed files, 2 security scope(s))`.

CODE review (another model family): codex:gpt-6-luna medium for contract (r2 APPROVED), be (r2 APPROVED), and whole branch (r1 APPROVED, `docs/reviews/2026-12-02-csv-compat-code-branch-r1.md`); claude:claude-opus-5-5 for fe (r2 APPROVED).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | BB-L1 (data) | RM issuance import is disabled while FG Forecast is active; not a defect of this change | – | not a defect |
| Q2 | low | ADR 0024 Consequences | A value with exactly 3 decimals and an integer part 1–999 (`1.125`) is refused as ambiguous, also from an ERP export; 0 such recipe quantities in the development data | SA | accepted (user rule BR8) |
| Q3 | low | be security F-03 | The row message echoes the whole cell | BE | accepted risk |
| Q4 | low | be security F-04 | FG and RM master numeric fields have no upper bound (pre-existing) | BE | follow-up issue at the finish |
| Q5 | low | fe review L1 | The shadcn `Alert` has `role="alert"`, so a screen reader announces the static rules | FE | accepted risk |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael Aditya N (solo; prepared by claude:claude-opus-5-5), 2026-12-02. Black box sign-off (solo mode): Mikael Aditya N, 2026-12-02 (end stop answer "Ya").
