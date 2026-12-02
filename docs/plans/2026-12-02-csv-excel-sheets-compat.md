# Plan: CSV import compatibility for Excel and Google Sheets

Date: 2026-12-02 · Branch: `bugfix/csv-excel-sheets-compat` (flow §2.0) · Tier: Full (escalated from Bug, user 2026-12-02) · Job: bugfix
Modules: platform (`apps/api/src/lib/csv.ts`, `apps/api/src/lib/get.file.ts`, `packages/shared/src/lib/sanitize-number.ts`) and the import screens of suppliers, inventory, warehouse, and forecast

## Discovery

### Problem and impact

- Problem: a CSV file saved by Microsoft Excel fails or imports wrong values, while the same data
  exported from Google Sheets imports correctly.
- Who: every user who imports master or stock data from a CSV file (suppliers, fragrance
  suppliers, FG, RM, FG issuance, RM issuance, stock opname count, FG recipe).
- Outcome: a CSV file from Excel (any common save option) and from Google Sheets gives the same
  import result for the same data.
- Success signal: the same rows, saved from Excel with the Indonesian regional setting and from
  Google Sheets, give an identical import preview on every import screen.
- Non-goals: `.xlsx` import, JSON uploads (outlet sales), CSV export format, and the Google Sheets
  sync (`sheet-sync`).
- Affected data: supplier and fragrance supplier master, FG and RM master (with stock fields),
  FG and RM issuance quantities, stock opname counted quantities, FG recipe quantities.

### Codebase findings

Exists:
- `apps/api/src/lib/csv.ts:6` `ParseCSV`: csv-parse with the default delimiter `,` only, `bom: true`,
  UTF-16LE detection by BOM, UTF-8 otherwise.
- `apps/api/src/lib/get.file.ts:6` `ALLOWED_CSV_MIME`: `text/csv`, `application/csv`, `text/plain`,
  `application/octet-stream`. Every CSV upload goes through `GetUploadedFile`.
- `packages/shared/src/lib/sanitize-number.ts:5` `sanitizeNumber` removes every comma and every
  space, then reads `.` as the decimal mark. Used by the import schemas of FG
  (`packages/shared/src/inventory/fg/import/import.schema.ts:51`), RM
  (`packages/shared/src/inventory/rm/import/import.schema.ts:49`), FG issuance
  (`packages/shared/src/inventory/issuance/fg/import/import.schema.ts:19`), and RM issuance
  (`packages/shared/src/inventory/issuance/rm/import/import.schema.ts:14`).
- `packages/shared/src/lib/ambiguous-number.ts:12` `isAmbiguousNumberText`: no production caller.
- FG recipe import has its own parser (`apps/api/src/modules/application/forecast/recipe/import/import-parse.shared.ts:26`)
  and a dot-only quantity regex (`packages/shared/src/forecast/recipe/import/import.schema.ts:42`).
- Stock opname count: dot-only quantity regex (`apps/api/src/modules/application/warehouse/stock-opname/count/count-csv.utils.ts:64`).
- The supplier, fragrance supplier, FG, and RM previews call `ParseCSV` without a `try`
  (`apps/api/src/modules/application/inventory/fg/import/import.service.ts:21`); a csv-parse error
  reaches `errorHandler` as a 500.
- Import screens check only the `.csv` extension on the client
  (`apps/web/src/features/inventory/rm/import/components/index.tsx:73`). The FG upload shows
  "Format: CSV (Max 10MB)" (`apps/web/src/features/inventory/fg/import/components/sections/upload-section.tsx:56`).
  No screen states the delimiter or the number rule.
- CSV exports write raw numbers with a dot decimal and no thousands separator (no
  `toLocaleString` or `Intl.NumberFormat` in the export paths).

Probe (`/tmp/csv-compat/probe.ts`, 2026-12-02, against the real `ParseCSV` and `sanitizeNumber`):

| Input | Result now |
|---|---|
| Google Sheets: UTF-8, `,`, CRLF | correct |
| Excel "CSV UTF-8": BOM, `,` | correct |
| Excel, Indonesian regional setting: `;`, decimal `1,5` | `Invalid Record Length` (500), or "Header wajib … tidak ditemukan" |
| Excel "CSV (Comma delimited)": Windows-1252 | `Ñ` becomes `�` |
| Excel for Mac: CR line ends | correct |
| `sanitizeNumber("1,5")` | `15` (silent, ten times too big) |
| `sanitizeNumber("1.500,25")` | `1.50025` (silent) |
| `sanitizeNumber("10,000")` | `10000` |

Practice:
- Practice: Excel writes CSV with the Windows list separator. Where the decimal symbol is a comma,
  the list separator is a semicolon. Source: Microsoft Support, "Import or export text (.txt or
  .csv) files", <https://support.microsoft.com/office/import-or-export-text-txt-or-csv-files-5250ac4c-663c-47ce-937b-339e391393ba> (read 2026-12-02).
- Practice: on Windows with Excel installed, the registry maps `.csv` to `application/vnd.ms-excel`,
  and Chrome, Edge, and Firefox send that type for a `.csv` upload. Sources: Chromium issue 139105,
  <https://groups.google.com/a/chromium.org/g/chromium-bugs/c/-jnVNx-p6jA>; Mozilla bug 1801755,
  <https://bugzilla.mozilla.org/show_bug.cgi?id=1801755>; E. Lawrence, "Be skeptical of
  client-reported MIME Content-Types", <https://textslashplain.com/2018/07/26/be-skeptical-of-client-reported-mime-content-types/>.
- Practice: Excel "CSV UTF-8 (Comma delimited)" writes UTF-8 with a BOM; the plain "CSV (Comma
  delimited)" option writes the ANSI code page (Windows-1252 on Western and Indonesian Windows).
  Sources: Ablebits, "How to convert Excel files to CSV", <https://www.ablebits.com/office-addins-blog/convert-excel-csv/>;
  Microsoft Q&A, <https://learn.microsoft.com/en-us/answers/a/11400786>. [Likely]: no official
  Microsoft page states the code page.
- Practice: RFC 4180 defines the comma as the field separator; a semicolon file is outside the
  RFC, so the parser must detect it. Source: <https://www.rfc-editor.org/rfc/rfc4180>.
- Library: csv-parse takes one `delimiter` (or a list that splits on each of them); `TextDecoder`
  with `fatal: true` throws on invalid UTF-8, and Bun decodes `windows-1252` (probe 2026-12-02).
  Source: <https://csv.js.org/parse/options/delimiter/>, <https://developer.mozilla.org/en-US/docs/Web/API/TextDecoder/fatal>.

Recommendation: fix the parser once in `src/lib/csv.ts` (delimiter and encoding), widen the MIME
allowlist in `get.file.ts`, change the number rule once in `sanitizeNumber`, move FG recipe and
stock opname count onto the same rules, and add one shared note to the import screens.

### Business rules

| ID | Rule | Source |
|---|---|---|
| BR1 | An import CSV may separate columns with a comma (`,`) or a semicolon (`;`). The header row sets the separator for the whole file. | User 2026-12-02 |
| BR2 | An import CSV may be UTF-8 (with or without BOM), UTF-16LE with BOM, or Windows-1252. A file that is not valid UTF-8 and has no UTF-16 BOM is read as Windows-1252. | User 2026-12-02 |
| BR3 | A `.csv` upload is accepted with the MIME type `application/vnd.ms-excel` too. | Practice (MIME), finding `get.file.ts:6` |
| BR4 | In a numeric cell, both `,` and `.` are the decimal mark. A number has no thousands separator: ten thousand is `10000`. Spaces at the start and the end of a cell are removed. | User 2026-12-02 |
| BR5 | A numeric cell with more than one separator (`1.500,25`, `10,000.5`, `1.000.000`) or with a space inside (`1 000`) is refused with a row error that states BR4. | User 2026-12-02 (Q1, Q2) |
| BR8 | A numeric cell is ambiguous when its integer part has 1–3 digits and does not start with `0`, followed by one separator and exactly 3 digits (`1,500`, `10.000`, `-999,999`). An ambiguous cell is refused with a row error that names both readings. `0,125` and `1000,500` are not ambiguous. | User 2026-12-02 (Q5) |
| BR9 | A file that starts with the ZIP signature (`PK\x03\x04`, an `.xlsx` file) is refused with 400 "File Excel (.xlsx) tidak didukung. Simpan sebagai CSV." | User 2026-12-02 (Q4) |
| BR6 | Every CSV import screen shows one shared info Alert with the CSV rules (BR1, BR4, BR8, BR9) in the upload area, visible before a file is chosen. | User 2026-12-02 (Q3) |
| BR7 | A malformed CSV (unequal column count, unclosed quote) is refused with 400 and a message, never 500. | Finding `fg/import/import.service.ts:21` |

### Acceptance criteria

| ID | BR | Given / When / Then |
|---|---|---|
| AC1 | BR1 | Given a FG import file `CODE;NAME;GENDER;SIZE` with one row `A001;Kopi;UNISEX;100`, when the user uploads it, then the preview shows 1 valid row with CODE `A001` and SIZE 100. |
| AC2 | BR1 | Given the same data with `,` separators, when the user uploads it, then the preview equals AC1. |
| AC3 | BR1 | Given a `;` file whose NAME cell is `Kopi, Susu` without quotes, when the user uploads it, then NAME is `Kopi, Susu` (the comma stays text). |
| AC4 | BR2 | Given a Windows-1252 file with the NAME `Kopi Ñ` (byte `0xD1`), when the user uploads it, then NAME is `Kopi Ñ`. |
| AC5 | BR2 | Given a UTF-8 file with BOM and the NAME `Kopi Ñ`, when the user uploads it, then NAME is `Kopi Ñ` and the first header is `CODE` (no BOM in it). |
| AC6 | BR3 | Given a `.csv` file sent with the type `application/vnd.ms-excel`, when the user uploads it, then the server accepts the file. |
| AC7 | BR3 | Given a `.pdf` file sent with the type `application/pdf`, when the user uploads it, then the server refuses it with 400 "Format file tidak valid. Hanya .csv yang diterima". |
| AC8 | BR4 | Given an RM issuance row with QTY `1,5`, when the user uploads it, then the preview QTY is 1.5. |
| AC9 | BR4 | Given an RM issuance row with QTY `1.5`, when the user uploads it, then the preview QTY is 1.5. |
| AC10 | BR4 | Given an RM row with PRICE `10000`, when the user uploads it, then PRICE is 10000. |
| AC11 | BR8 | Given an RM row with PRICE `10.000`, when the user uploads it, then the row is invalid with a message that names `10000` and `10`. |
| AC11b | BR8 | Given an RM issuance row with QTY `1,500`, when the user uploads it, then the row is invalid as ambiguous. |
| AC11c | BR4 | Given an RM issuance row with QTY `1000,500`, when the user uploads it, then QTY is 1000.5. |
| AC12b | BR5 | Given an RM row with MOQ `1 000`, when the user uploads it, then the row is invalid with a message that names BR4. |
| AC12c | BR4 | Given an RM issuance row with QTY ` 2,5 ` (spaces around), when the user uploads it, then QTY is 2.5. |
| AC17 | BR9 | Given an `.xlsx` file renamed to `stock.csv`, when the user uploads it to any import, then the server answers 400 "File Excel (.xlsx) tidak didukung. Simpan sebagai CSV." |
| AC12 | BR5 | Given an RM issuance row with QTY `1.500,25`, when the user uploads it, then the row is invalid with a message that names BR4. |
| AC13 | BR4 | Given a stock opname count row with counted_qty `2,5` for an RM item, when the user uploads it, then the counted quantity is 2.5. |
| AC14 | BR4 | Given an FG recipe row with QUANTITY `0,125`, when the user uploads it, then the quantity is 0.125. |
| AC15 | BR6 | Given any of the 8 import screens, when the user opens the upload step, then the info Alert "Aturan file CSV" is visible before a file is chosen. |
| AC16 | BR7 | Given a supplier import file with a row that has more columns than the header, when the user uploads it, then the server answers 400 with a message, not 500. |

### Abuse cases

| ID | Misuse | Expected |
|---|---|---|
| AB1 | A file with `,` and `;` in the header, crafted to split columns another way | The header separator count decides; a tie picks `,`; required headers still gate the file (BR1, BR7) |
| AB2 | A binary or `.xlsx` file renamed to `.csv`, sent as `application/vnd.ms-excel` | `.xlsx` gets the BR9 message; other binary data never crashes decoding and the header check refuses it with 400 |
| AB3 | A number with two separators, an inner space, or a 3-digit group to slip a wrong amount past review | Refused per row (BR5, BR8) |
| AB4 | A file larger than 10 MB or a record larger than 100 KiB after transcoding | The existing limits refuse it (`get.file.ts:5`, `csv.ts:4`) |

### Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | User 2026-12-02, probe |
| C2 | Actors, permissions, scope | N/A | No permission change; each import keeps its `requirePerm` |
| C3 | Scope and non-goals | Clear | Problem and impact |
| C4 | Rules and examples | Clear | User 2026-12-02 (Q1, Q2, Q5) |
| C5 | Data, lifecycle, delete strategy | N/A | No new entity |
| C6 | States and transitions | N/A | Import states unchanged |
| C7 | UX flow and list mode | Clear | Q3: shared info Alert; no list screen added |
| C8 | Edge, failure, and abuse cases | Clear | Q4, AB1–AB4 |
| C9 | Integrations and background work | Clear | Workers read the parsed preview; no queue change |
| C10 | Non-functional, privacy, compliance | Clear | Limits unchanged (`get.file.ts:5`, `csv.ts:4`) |
| C11 | Impact on modules and the contract | Clear | `sanitizeNumber` changes 4 shared import schemas; FG recipe schema regex; no wire shape change; English thousands input (`10,000`) is refused from now on (BR8) |
| C12 | Terminology | Clear | No new domain term |
| C13 | Completion signal | Clear | AC1–AC17 as tests; AC15 as a component test |

### Clarifications

#### Session 2026-12-02

- Q: Which symptom did the user see? → A: the Sheets file uses `,` and the Excel file uses `;`.
- Q: How does the ERP read `1,5` and `1.500`? → A: `,` and `.` are both decimal marks; no thousands separator (10 ribu = `10000`); always show the rule clearly on the import screen.
- Q: Non-UTF-8 Excel file? → A: fall back to Windows-1252.
- Q: Tier? → A: Full, one branch, pipeline over Orca.
- Q5: A cell with exactly 3 digits after one separator? → A: refuse as ambiguous (BR8).
- Q1: A cell with more than one separator? → A: refuse per row (BR5).
- Q2: A cell with an inner space? → A: refuse per row (BR5).
- Q4: An `.xlsx` file renamed to `.csv`? → A: a specific 400 message (BR9).
- Q3: How does the rule note show? → A: one shared info Alert in the upload area of every import screen (BR6).

### Ready

Ready: 2026-12-02, user (solo; SA = Mikael Aditya N). Next: SA (ui requirements), then ARC.
