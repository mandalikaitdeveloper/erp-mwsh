# QA: item stock opening import "Saldo Awal" (S7d)

Date: 2026-12-02 · Branch: `feature/item-stock-opening-import` · Plan: [2026-12-02-item-stock-opening-import](../plans/2026-12-02-item-stock-opening-import.md)
Modules: [item stock](../modules/warehouse/item-stock/README.md) (S7d rows); [item stock live balance](../modules/warehouse/item-stock-live/README.md) (context only)
Head commit: `69e08be33` · Team mode: team · QA holder: Mikael
Result: PASS · Sign-off: Mikael, 2026-12-02 (end stop)
Gate: QA final review r2 pending

<!-- Head commit: the last code commit that QA tested. The report commit is always a later commit (L384). -->

Scope: the S7d rows only. Black box AC64–AC76 and AC84–AC95 (AC77 is superseded by AC65 and AC84). White box BR41–BR47 and abuse cases AB16–AB19. AC75 is a QA black box case only (L190).

Result note: the QA test result is PASS, and no high or medium test finding is open. QA final review: r1 REVISE (Q1, this text), recorded in `docs/reviews/2026-12-02-item-stock-opening-import-qa-final-r1.md`; r2 runs on the fix commit. The user confirms the sign-off at the end stop.

## Environment

- API: `http://localhost:3100` · Web: `http://localhost:3101` (Vite, `VITE_API_URL` pointed at the QA API) · Database: `flamboyan_s7d_qa` (a QA clone; never the production database)
- Accounts per role: one QA account with the write keys of FG and RM (a system position, so permission cases rely on route tests, L054). A read-only account and a second user were not created in the browser. The credential files are in `/tmp/item-stock-s7d/qa/` and are not copied here.
- Tools: Orca embedded browser, split pane, with page widths 390 px, 745 px, and 1280 px. Bun scripts `/tmp/item-stock-s7d/qa/ac72-73-api.ts` and `/tmp/item-stock-s7d/qa/ac75-429.ts`, run again by QA on 2026-12-02.
- Second run: a visible live browser QA, cases L1–L7 (all PASS), in `/tmp/item-stock-s7d/qa/live-report.md`. Screenshots are `/tmp/item-stock-s7d/qa/shots/live-*.png`.
- QA database side effects: C4 posted 2 stock rows at `gfg-sby` (Pusat SBY). L3 posted 2 stock rows at `gfg-bdg` (Gudang Bandung).
- Evidence location: `/tmp/item-stock-s7d/qa/`. `docs/qa/README.md` asks for `.design-board/qa/<topic>/`, because `/tmp` is cleared on restart (L208). Copy the evidence to a durable folder before any restart.

### Browser run key

- Browser report: `/tmp/item-stock-s7d/qa/browser-report.md` (cases C1–C11, recheck R1 and R2).
- Screenshots: `/tmp/item-stock-s7d/qa/shots/` (for example `C4-result.png`, `C5-errors.png`, `C9-rm-semicolon.png`, `R1-390.png`, `R1-745.png`).
- C5 ruling: the browser report row shows FAIL. The orchestrator ruled C5 PASS. BR42 says a SKU that starts with a formula character is unknown, so "SKU tidak dikenal." is the specified text. The row is PASS in this report.

## Black box

Each row covers one AC. "Browser" means QA ran the case in the browser or with a script. "Automated" means the named test proves the expected clause. The Evidence column names the test file and the test title, or the browser case.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC64 | main | FG import page, press "Unduh Template" | File `template-saldo-awal-fg.csv`, header `SKU,QTY`, live FG items with empty QTY | Download started with no error toast (browser C3). File content checked by test only | PASS | Browser C3. `apps/api/src/test/warehouse/item-stock/import/import.template.test.ts` → "lists the live items of the type with an empty QTY, no Trash item and no item of the other type" (line 20) |
| BB2 | AC85 | main | Open menu "Lainnya" on Daftar at 1280 px | Group "Kelola Data" holds "Import Saldo Awal", opens `/warehouse/item-stock/fg/import` | As expected (browser C1) | PASS | Browser C1; live L1 (`live-L1-menu.png`). `apps/web/src/test/warehouse/item-stock/stock/stock-import-entry.test.tsx` → "shows the group Kelola Data with a link to the import page for the write key" (line 164), "shows no import item for a user with only the read key" (line 176) |
| BB3 | AC65 | main | Upload `GOR-30,12` `KTB-OTB,8` `NEW-1,` for `gfg-sby`, preview, execute | 2 valid, 1 skipped; result 2 posted, 1 skipped, 0 failed; Daftar shows 12 and 8 | Preview "2 valid, 1 dilewati, 0 error"; result "Saldo awal selesai. 2 diposting, 1 dilewati, 0 gagal."; Daftar 12 and 8 (browser C4) | PASS | Browser C4 (`C4-preview.png`, `C4-result.png`, `C4-daftar.png`); live L3 on Gudang Bandung with the same counts (`live-L3-preview.png`, `live-L3-result.png`, `live-L3-daftar.png`). `import.worker.test.ts` → "posts IN GOOD 12 and 8 with the reason, qty before 0, and the import id as posting group (AC65)" (line 71) |
| BB4 | AC66 | negative | FG file with unknown SKU, RM item, duplicate SKU, formula cell | Each bad row has its own error; duplicates are both errors | ZZZ-9 "SKU tidak dikenal."; FO-AAA "SKU bukan item FG."; GOR-30 duplicate on both rows; formula row "SKU tidak dikenal." (ruling, see C5) | PASS | Browser C5 (`C5-errors.png`); live L5 at Pusat SBY with the same counts, 7 errors (`live-L5-errors.png`). `import.preview.test.ts` → "AC66: unknown SKU, RM item, Trash item, a SKU twice, and a formula cell each get their own row error" (line 66) |
| BB5 | AC67 | boundary | FG `2.5`; RM `2.505`; `1e3`, `+5`, `2 5` on both screens | FG decimal is an error; RM 3 decimals is an error; the others are errors | FG `2.5` and `1.000` as "bilangan bulat" errors (C5). RM "Jumlah RM paling banyak 2 angka di belakang pemisah." (C9) | PASS | Browser C5, C9. `import.preview.test.ts` → "AC67: RM 2.50 is valid and 2.505 is an error; 1e3, +5, and '2 5' are errors on the RM screen too" (line 153) |
| BB6 | AC68 | negative | FG file on a Warehouse where the item already has stock | Row error "Item sudah punya stok di gudang ini. Pakai Adjust." | As expected for GOR-30 at Cibubur (browser C6) | PASS | Browser C6 (`C6-cbb-stock.png`). `import.preview.test.ts` → "AC68: a balance, a live row 0 with two movements, and REJECT only each make the row an error" (line 231) |
| BB7 | AC69 | race | Preview, then an adjust IN 5 for GOR-30, then execute | GOR-30 skipped with reason; others post; GOR-30 stays 5 | Not run in the browser | PASS | Automated. `apps/api/src/test/warehouse/item-stock/import/import.race.test.ts` → "the worker skips GOR-30 with the reason, posts KTB-OTB, and GOR-30 stays at 5" (line 154) |
| BB8 | AC70 | main | 501 valid rows; execute twice; worker stops after chunk 1 and retries | One job; no row posts twice; 501 posted, 0 skipped, 0 failed | Part 3 run in the browser (live L4): the same file again is refused. Parts 1 and 2 not run in the browser | PASS | Browser L4 (`live-L4-duplicate.png`). Automated. `import.execute.test.ts` → "AC70: a second execute of one import id answers the stored state and the queue holds one job" (line 71). `import.worker.retry.test.ts` → "501 rows: the worker stops after chunk 1, the retry gives 501 posted, 0 skipped, 0 failed (AC70 part 2)" (line 58) |
| BB9 | AC71 | negative | Header `SKU,QTY,NOTE` in FG file | 400, names the extra column | "Header harus SKU dan QTY ... Kolom tidak dikenal: NOTE." (browser C7) | PASS | Browser C7 (`C7-extra-col.png`). `apps/api/src/test/warehouse/item-stock/import/import.routes.test.ts` → "the header SKU,QTY,NOTE answers 400 IMPORT_HEADER_INVALID and names NOTE" (line 298) |
| BB10 | AC72 | permission | Call the five endpoints with no token; call with an unknown `import_id`; read-only user calls FG endpoints | 401 with no token; 404 for unknown or foreign id; 403 for a missing write key | Script run by QA: 401 `UNAUTHORIZED` on all five endpoints; 404 `IMPORT_NOT_FOUND` for reload and status. The 403 cases were not run in the browser | PASS | `/tmp/item-stock-s7d/qa/ac72-73-api.run2.out`. Route test `import.routes.test.ts` → "401 without a token" and "403 with the read key only" (lines 95–103); "a second user gets 404 for the preview, the status, and the execute of the first user's import_id" (line 381) |
| BB11 | AC73 | negative | Preview for a QC Warehouse, an in-transit Warehouse, a Warehouse with no such slug; preview for `gfg-sby` | 400 `STOCK_LOCATION_INVALID` for QC, in-transit, and a Trash Warehouse; 404 for an unknown slug; 200 for an accepted Warehouse | Script run by QA: `gudang-qc` 400, `dalam-perjalanan` 400, `manukan` 400 `STOCK_LOCATION_INVALID`, `no-such-warehouse` 404 `STOCK_LOCATION_NOT_FOUND`, `gfg-sby` 200. The Trash Warehouse and the 409 under a held lock were not run by QA | PASS | `/tmp/item-stock-s7d/qa/ac72-73-api.run2.out`. Route test `import.routes.test.ts` → "400 STOCK_LOCATION_INVALID for a QC, an in-transit, and a trashed Warehouse" (line 365). `import.execute.test.ts` → "AC73: a second import of the same Warehouse and type answers 409 while the first one holds the lock" (line 130) |
| BB12 | AC74 | main | Preview and execute, then read the activity log | One log row for each write; none for template, reload, status | Not run in the browser | PASS | Automated. `import.routes.test.ts` → "AC74: the preview and the execute write one activity log row each; the template, the reload, and the status write none" (line 469) |
| BB13 | AC75 | boundary | 11 previews in one minute; 1 execute in the same window; 31 template calls; 121 status calls; 1 reload in the status window | 429 on the 11th preview, on the execute, on the 31st template, on the 121st status, and on the reload | Run by QA on 2026-12-02 (see the AC75 table below). API answers 429 `RATE_LIMIT_EXCEEDED` with `retry-after: 60` in each case. The Indonesian screen text was not seen in the browser | PASS | `/tmp/item-stock-s7d/qa/ac75-429.run2.out`. Screen text: automated, `apps/web/src/test/warehouse/item-stock/import/import-page.test.tsx` → "shows the status rate limit with a retry inside the alert" (line 151), "shows the rate limit toast" (line 260), "shows the 429 of a preview reload with a retry inside the alert" (line 357). `import.queries.test.ts` → "stops on an answer of 429" (line 98) |
| BB14 | AC76 | main | Walk the wizard on FG at 390 px and 1280 px; reload with `import_id` in the URL | Steps "1. Unggah" to "4. Hasil"; "Jalankan Import" disabled with no valid row; reload loads the preview; result sentence and "Kembali ke Daftar" | Four steps shown (C2). Button disabled with no valid row (C5). Reload loads the same preview (C11). Result sentence and back link (C4) | PASS | Browser C2, C4, C5, C11 (`C2-390.png`, `C2-1280.png`, `C11-reload-preview.png`). `import-page.test.tsx` → "shows all four wizard steps" (line 104) |
| BB15 | AC84 | main | Kartu Stok of `GOR-30` at `gfg-sby`, GOOD, 2026-12; Ringkasan for 2026-12 and 2026-11 | Saldo awal 0, row "Impor saldo awal", Masuk 12, Saldo 12; 2026-11 shows zeros | Not run in the browser (C4 checked Daftar only) | PASS | Automated. `apps/api/src/test/warehouse/item-stock/import/import.e2e.test.ts` → "the Kartu Stok of GOR-30 shows Saldo awal 0 and one row Impor saldo awal, Masuk 12, Saldo 12" (line 181); "the Ringkasan of this month shows 0, 12, 0, 12 and the month before shows zeros: no back-dating" (line 192) |
| BB16 | AC86 | race | Preview, then `KTB-OTB` goes to Trash before execute; then `gfg-sby` goes to Trash before execute | Trashed item row fails with "Item ada di Sampah."; trashed Warehouse fails every row with "Gudang tidak dapat dipakai." | Not run in the browser | PASS | Automated. `import.worker.test.ts` → "an item in Trash fails its row with its own text and the other rows post (AC86)" (line 161); "a Warehouse in Trash fails every row with the Warehouse text and posts nothing (AC86)" (line 173). `import.race.test.ts` → "the chunk waits for the held FOR UPDATE, then fails its rows with the Warehouse text and posts nothing" (line 222) |
| BB17 | AC87 | boundary | Template with 10,001 live items; with 10,000 | 400 and no file; 10,000 rows | Not run in the browser | PASS | Automated. `import.template.test.ts` → "10,001 live items answer IMPORT_TEMPLATE_TOO_LARGE and make no file" (line 79). `import.routes.test.ts` → "AC87: 10,001 live items answer 400 IMPORT_TEMPLATE_TOO_LARGE and send no file" (line 130) |
| BB18 | AC88 | boundary | RM file with `FO-AAA,"1,000"`, `FO-BBB,"2,5"`, `FO-EEE,"1.000,5"`; FG file with `1.000`, `"2,5"` | Valid values read as stated; ambiguous values are errors with the cause named | RM semicolon file: FO-AAA valid 2,5, FO-BBB error, FO-CCC valid 0,5 (C9). FG error rows for `2.5` and `1.000` (C5) | PASS | Browser C5, C9. `import.preview.test.ts` → "AC88: a comma file with quoted decimal cells" (line 170); "AC88: an unquoted comma decimal in a comma file refuses the whole file and stores no preview" (line 204) |
| BB19 | AC89 | race | Preview of 505 rows; `gfg-sby` goes to Trash after chunk 1 | 500 posted, 1 skipped, 4 failed; `rows[]` holds the 4 failed rows | Not run in the browser | PASS | Automated. `import.worker.retry.test.ts` → "the Warehouse goes to Trash after chunk 1: 500 posted, 1 skipped, 4 failed, rows[] holds the 4 failed rows" (line 137) |
| BB20 | AC90 | main | RM file in Windows-1252 with `FO-AAA;2,5` and `Ñ-9;1` | FO-AAA valid 2.5; `Ñ-9` error with the correct character | FO-AAA valid; CAFÉ-1 shown correctly; "SKU tidak dikenal." (C10) | PASS | Browser C10 (`C10-rm-win1252.png`); live L7b (`live-L7-rm-win1252.png`). The live run shows the preview with 1 valid and 1 error, but does not confirm the Gudang Kandangan selection on screen. `apps/api/src/test/lib/csv.test.ts` → "reads Windows-1252 when the bytes are not valid UTF-8 (the byte 0xD1 is Ñ)" (line 103); "reads UTF-16 LE with a BOM and drops the BOM" (line 89) |
| BB21 | AC91 | negative | Renamed `.xlsx` file uploaded to the preview | 400 `XLSX_NOT_SUPPORTED` with "File Excel (.xlsx) tidak didukung. Simpan sebagai CSV." | Message shown in step 1 (C8) | PASS | Browser C8 (`C8-xlsx.png`); live L6 (`live-L6-xlsx.png`). `import.routes.test.ts` → "400 for an .xlsx file" (line 207). `apps/api/src/test/lib/get.file.test.ts` → "a CSV that starts with a partial OLE2 signature passes the byte check" (line 81) |
| BB22 | AC92 | main | Valid CSV sent with type `application/vnd.ms-excel` to the S7d preview | 200 with the preview | Not run in the browser (Chrome on Windows not available) | PASS | Automated. `import.routes.test.ts` → "AC92: a valid .csv that Chrome on Windows sends as application/vnd.ms-excel answers 200 with the preview" (line 263). `get.file.test.ts` → "accepts application/vnd.ms-excel for a real CSV when excelCompat is true" (line 55) |
| BB23 | AC93 | boundary | RM semicolon file with `"FO-AAA";"2,5"` and `FO-BBB;3`; header `"SKU,A,B,C";QTY` | Both rows valid; header refused with the column named | Browser file `ac93-rm-semicolon.csv` (RM, Produksi): FO-AAA valid 2,5, FO-BBB error for `1,000` (more than 2 digits), FO-CCC valid 0,5 (C9). The two AC93 example rows (`"FO-AAA";"2,5"`, `FO-BBB;3`) are not in this browser file; the test proves them. Live L7a shows the same result | PASS | Browser C9 (`C9-rm-semicolon.png`); live L7a (`live-L7-rm-semicolon.png`). `import.preview.test.ts` → "AC93: a comma inside a quoted cell does not change the semicolon delimiter" (line 422); "AC93: three commas inside quotes and one semicolon outside give a semicolon file and name the column SKU,A,B,C" (line 431) |
| BB24 | AC94 | main | Import page step 1 at 390 px and 1280 px before a file is chosen | Info Alert "Aturan file CSV" with five lines above the help text; no button; no horizontal overflow | Alert with five lines (C2). 390 px scrollWidth 390, equal to the viewport | PASS | Browser C2 (`C2-390.png`, `C2-1280.png`); live L2 (`live-L2-rules.png`, five list items above the GUDANG select). `apps/web/src/test/components/import/csv-rules-alert.test.tsx` → "shows the CSV rules in order without actions" (line 6). `import-page.test.tsx` → "shows CSV rules before choosing a file on the %s page" (line 111) |
| BB25 | AC95 | boundary | `parseCsvNumber` with `1,5`, `1.5`, `1000,500`, `1,500`, `1.500,25`, `.5`, `5.`, 400 digits | Values per AC95; `1,500` is ambiguous; 400 digits is invalid | Not run in the browser | PASS | Automated. `packages/shared/src/lib/csv-number.test.ts` → "refuses 400 digits because the value is not finite" (line 111); "refuses 1,500" (line 117). `packages/shared/src/warehouse/item-stock/import/import-qty.test.ts` → "%s is 0.5 (a cell that starts with the separator)" (line 97) |
| BB26 | AB16 | negative | Same file again after stock exists at the Warehouse | Every row refused by BR43; no balance changes | Live L4 on Gudang Bandung after a success: 0 valid, 2 errors "Item sudah punya stok di gudang ini. Pakai Adjust.", NEW-1 "Dilewati", "Jalankan Import" disabled | PASS | Browser L4 (`live-L4-duplicate.png`). Automated. `import.e2e.test.ts` → "the preview of the same file refuses every row of an item with stock, and the execute has nothing to post" (line 207). `import.preview.test.ts` → "AB16: the same file again after the stock exists is refused row by row, the balance stays" (line 286) |
| BB27 | AB17 | race | Two parallel identical executes; two imports for one Warehouse and type | One job; second import 409 | Not run in the browser | PASS | Automated. `import.race.test.ts` → "two parallel identical executes answer 202 with one state and leave one job in the queue" (line 119); "two parallel executes of two import ids for one Warehouse and type: one 202, one 409 IMPORT_IN_PROGRESS" (line 132). `import.execute.test.ts` → "AB17: two parallel identical executes answer the same state and add one job" (line 82) |
| BB28 | AB18 | negative | Hostile files: `.xlsx` renamed, 10,001 rows, unquoted comma decimal, `SKU|QTY` header, huge quantity | 400 or 413 before any write | Browser C5 (formula row, huge-quantity text), C7 (extra column), C8 (`.xlsx`) as above | PASS | Browser C5, C7, C8. `import.limits.test.ts` → "10,001 data rows answer 413 at the cap" (line 88); `import.preview.test.ts` → "a header split by a vertical bar, and a header with both delimiters, answer IMPORT_HEADER_INVALID" (line 340); `csv.test.ts` → "rejects a record larger than the parser safety limit" (line 194) |
| BB29 | AB19 | permission | Read-only key or the other type's write key calls an import endpoint; a foreign `import_id` | 403 for the key; 404 for a foreign id | 401 without token (BB10). Other 403 and 404 cases not run in the browser | PASS | Automated. `import.routes.test.ts` → "403 with the write key of the other type" (line 103) and "an import_id of one type answers 404 on the routes of the other type" (line 398) |

### Browser cases C1–C11 and recheck R1–R2

| Case | AC | Result | Note |
|---|---|---|---|
| C1 | AC85 | PASS | Menu entry (BB2) |
| C2 | AC94, AC76 | PASS | Step 1, Alert, 390 px and 1280 px |
| C3 | AC64 | PASS | Template download (BB1) |
| C4 | AC65, AC76 | PASS | Preview, execute, result, Daftar (BB3) |
| C5 | AC66, AC67, AC76, AC88 | PASS (ruling) | Browser report row shows FAIL; orchestrator ruled PASS under BR42 (see Browser run key) |
| C6 | AC68 | PASS | Cibubur stock error (BB6) |
| C7 | AC71 | PASS | Extra column (BB9) |
| C8 | AC91 | PASS | `.xlsx` (BB21) |
| C9 | AC93, AC88 | PASS | RM semicolon file, Produksi (BB23) |
| C10 | AC90 | PASS | RM Windows-1252, Kandangan (BB20) |
| C11 | AC76 | PASS | Reload keeps `import_id` (BB14) |
| R1 | BR21 scope, QA-F1 | PASS | Preview card and Kolom inside the card at 390, 745, and 1280 px (`R1-390.png`, `R1-745.png`, `R1-1280.png`) |
| R2 | QA-F1 | PASS | RM file at the same widths (`R2-390.png`, `R2-745.png`, `R2-1280.png`) |

### AC75 run table (QA, 2026-12-02)

| Call | Requests | Codes observed | First 429 |
|---|---|---|---|
| Preview | 11 | 200 × 10, 429 × 1 | request 11 |
| Execute, same window (shared budget with preview) | 1 | 429 × 1 | request 1 |
| Template | 31 | 200 × 30, 429 × 1 | request 31 |
| Status poll | 121 | 404 × 120, 429 × 1 | request 121 |
| Preview reload, same window as status | 1 | 429 × 1 | request 1 |

The 404 answers on status are expected. The test `import_id` does not exist. The 429 body is `RATE_LIMIT_EXCEEDED`, message "Too many requests", with `retry-after: 60`. The first run of the script is in `/tmp/item-stock-s7d/qa/ac75-429.out`. QA ran it again before this report.

## White box

Each row names the code location and the test that proves the rule. Paths are relative to the repo root.

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR41 | `apps/web/src/features/warehouse/item-stock/stock/components/import-entry-link.tsx:18`, `:20`; `apps/api/src/modules/application/warehouse/item-stock/import/import.service.ts:70-74` | Entry link on both screens; template lists live items of one type, cap at line 71 | `stock-import-entry.test.tsx` → "shows the group Kelola Data with a link to the import page for the write key"; `import.template.test.ts` → "10,001 live items answer IMPORT_TEMPLATE_TOO_LARGE and make no file" | PASS | GOOD only: `import.worker.test.ts` → "posts IN GOOD 12 and 8 with the reason, qty before 0, and the import id as posting group (AC65)" |
| WB2 | BR42 | `packages/shared/src/warehouse/item-stock/import/import-qty.ts:33` (`parseItemStockImportQty`), `:60` (`integerDigitsAboveMax`) | Causes in check order: SIGN, NOT_NUMBER, MULTI_SEPARATOR, FG_WHOLE, RM_SCALE, ZERO, TOO_LARGE | `import-qty.test.ts` → "FG: whole digits only" (line 22); "RM: dot or comma decimal, at most 2 digits (AC67, AC88)" (line 27); "a 400-digit cell is TOO_LARGE on both types, never NOT_NUMBER" (line 120) | PASS | Both sides of the FG and RM conditions have a test |
| WB3 | BR42 | `apps/api/src/modules/application/warehouse/item-stock/import/import.service.ts:140-160` (row rules and texts), `:152` (qty parse) | Unknown SKU, other type, Trash item, duplicate SKU, formula cell | `import.preview.test.ts` → "AC66: unknown SKU, RM item, Trash item, a SKU twice, and a formula cell each get their own row error" (line 66); "SOP 33: a bad SKU with an empty QTY is an error, not a skip" (line 94) | PASS | |
| WB4 | BR43 | `apps/api/src/modules/application/warehouse/item-stock/import/import-preview.shared.ts:45` (balances), `:47` (movements); check again at execute in `import-chunk.shared.ts` step (e) | Any balance row or movement at the Warehouse refuses the row | `import.preview.test.ts` → "BR43: a movement counts as stock even when no balance row is left" (line 243); "BR43: a balance row counts as stock even when no movement is left" (line 253). `import.worker.test.ts` → "an item that gained stock after the preview is a skip, counted as skipped, and its balance stays (AC69, BR43)" (line 201) | PASS | A repeat attempt counts posted rows as posted: `import.worker.test.ts` → "a repeat attempt counts the rows of the first attempt as posted, not as skipped by BR43 (N3, S7d-1)" (line 226) |
| WB5 | BR44 | `import-chunk.shared.ts:22` (reason "Impor saldo awal"), `:149` (`postItemStockEntries` call); ledger `apps/api/src/lib/item-stock-ledger.ts:133` | One IN GOOD per valid row; posting group = `import_id`; per-row key | `import.chunk.test.ts` → "the request hash binds the import, the type, the Warehouse, and the fingerprint" (line 49); "every row of a chunk carries its own key and the one hash of the import" (line 99). `import.schema.test.ts` (packages/shared) → "the body is strict: no month, date, type, or other field (BR44, A21)" (line 105) | PASS | Time is the posting time: `import.worker.test.ts` line 71 and N9 |
| WB6 | BR45 | `import-chunk.shared.ts:110` (`lockItemStockWarehouse`), `:111` (STANDARD and not trashed); lock `apps/api/src/lib/item-stock-ledger.ts:75-83` (`FOR SHARE`); preview check `import.service.ts:189-195` | QC, in-transit, Trash, non-STANDARD refused at preview, and rechecked at each chunk | `import.worker.test.ts` → "a Warehouse that is not STANDARD fails every row with the Warehouse text (BR45)" (line 189); "the Warehouse check comes before the BR43 query" (line 246). `import.execute.test.ts` → "AC73: a held lock of another import id answers 409 and creates no status and no job" (line 118). `import.race.test.ts` → "the chunk waits for the held FOR UPDATE, then fails its rows with the Warehouse text" (line 222) | PASS | One run per Warehouse and type: `import.execute.test.ts` line 130 |
| WB7 | BR46 | `apps/api/src/modules/application/warehouse/item-stock/import/import.route.ts:47-57` (limits, `bodyLimit` at line 35 onward); `apps/api/src/lib/csv.ts:74` (`DecodeCsv`), `:91` (`DetectCsvDelimiter`); `import.service.ts:105-113`; `apps/api/src/lib/get.file.ts:23-27`, `:53`, `:60-64` (`excelCompat`); `import.controller.ts:30` | Decode, delimiter from header, upload gate, 5 MiB and 10,000 rows | `csv.test.ts` → "returns the semicolon for a semicolon header" (line 122); "a tie reads as a comma file" (line 130); `import.limits.test.ts` → "a file of 5 MiB of comma lines answers 413 and builds no preview" (line 45). `get.file.test.ts` → "the default refuses application/vnd.ms-excel with 400 as before" (line 109) | PASS | Default `excelCompat` is false, so other imports keep their behavior: `get.file.test.ts` line 109 and 128 |
| WB8 | BR47 | `import.route.ts:47-57` (`requirePerm` with the write key of the type; `limitTemplate`, `limitImport`, `limitStatus` at lines 20–28) | Write key only; owner-scoped reads | `import.routes.test.ts` → "403 with the read key only" (line 99); "a second user gets 404 for the preview, the status, and the execute of the first user's import_id" (line 381). `import.status.test.ts` → "AC72: a foreign owner, an unknown id, and the other item type answer 404" (line 90) | PASS | Rate limits: AC75 run above (BB13) |
| WB9 | AB16 | `import-preview.shared.ts:45-47`, `import-chunk.shared.ts` step (e) | Same logic as WB4 | `import.preview.test.ts` → "AB16: the same file again after the stock exists is refused row by row, the balance stays" (line 286) | PASS | |
| WB10 | AB17 | `import.service.ts` execute (lock, status, job id = `import_id`); worker retry in `queue/item-stock-import.worker.ts` | One effect per row; second parallel execute 409 | `import.execute.test.ts` → "AB17: two parallel identical executes answer the same state and add one job" (line 82). `import.race.test.ts` → "two parallel executes of two import ids for one Warehouse and type: one 202, one 409 IMPORT_IN_PROGRESS" (line 132). `import.worker.retry.test.ts` → "a retry after a forced error after chunk 2 adds no movement and keeps 500 posted, 1 skipped, 4 failed" (line 161) | PASS | |
| WB11 | AB18 | `apps/api/src/lib/csv.ts:30` (`ParseCSV` with record cap), `:74`; `import.service.ts` | Record cap, decode that never throws, header rules | `csv.test.ts` → "stops reading at the record above the cap and does not visit the rest of the file" (line 17); "never throws for invalid UTF-8, a lone UTF-8 lead byte, or random bytes" (line 109). `import.preview.test.ts` → "a record above 100 KiB after the decode answers 400 IMPORT_FILE_INVALID" (line 461) | PASS | Browser C5, C7, C8 cover the user-visible texts |
| WB12 | AB19 | `import.route.ts:47-57` | Key per type; 404 for foreign and other-type ids | `import.routes.test.ts` → "403 with the write key of the other type" (line 103); "an import_id of one type answers 404 on the routes of the other type" (line 398) | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-02-item-stock-opening-import-be-security.md` (`Status: PASS`, line 160) | 0 | PASS |
| fe | `docs/reviews/2026-12-02-item-stock-opening-import-fe-security.md` (`Status: PASS`, line 39) | 0 | PASS |

CODE review records (all closed APPROVED, each with the reviewer named in the record):

| Record | Scope | Final verdict |
|---|---|---|
| `docs/reviews/2026-12-02-item-stock-opening-import-code-be-r1.md`, `-be-r2.md` | BE track | APPROVED at `629ccffbf` (r1 REVISE closed in r2) |
| `docs/reviews/2026-12-02-item-stock-opening-import-code-fe-r1.md`, `-fe-r2.md` | FE track | APPROVED at `f1f2869fc`; one low fixed in `8c0dc3804` |
| `docs/reviews/2026-12-02-item-stock-opening-import-code-branch-r1.md` | Records delta | APPROVED; two lows fixed in `a252f7182` |
| `docs/reviews/2026-12-02-item-stock-opening-import-code-csvbe-r1.md`, `-csvbe2-r1.md` | ADR 0024 BE addendum | APPROVED |
| `docs/reviews/2026-12-02-item-stock-opening-import-code-csvfe-r1.md` | ADR 0024 FE addendum | REVISE in round 1; APPROVED in round 2 |
| `docs/reviews/2026-12-02-item-stock-opening-import-code-qafe-r1.md` | QA fix (QA-F1) | APPROVED; two lows fixed in `4a5023904` |

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| QA-F1 | medium | BB14, R1 | On the preview step, the preview table and the "Aturan file CSV" Alert ran past the card at about 745 px. The Kolom button and the Alert edge left the card. | FE | fixed in `22b64cc36` and `4a5023904` (CODE review APPROVED: `docs/reviews/2026-12-02-item-stock-opening-import-code-qafe-r1.md`). Rechecked PASS at 390, 745, and 1280 px (R1, R2) |
| QA-F2 | none | BB24 (observed) | The "Unggah file lain" text looked faded in a screenshot. | – | No defect. The faded look is the hover colour of the control. Closed without a change |
| QA-F3 | none | BB4 (C5) | Browser report row C5 shows FAIL for the formula row, because its text is the generic unknown-SKU text. | – | Not a defect. The orchestrator ruled PASS: BR42 makes a SKU that starts with a formula character unknown. Closed |
| QA-F4 | none | BB13 | The 429 body in English ("Too many requests") differs from the Indonesian screen text. | – | Not a defect. The API sends a generic code. The web feature maps 429 to `IMPORT_RATE_LIMIT_MESSAGE` (`apps/web/src/features/warehouse/item-stock/import/import-view.ts:5`). Screen text covered by UI tests only |

No high or medium finding is open.

## Automated baseline

| Check | Result | Log |
|---|---|---|
| `check:bun` (Bun 1.4.5) | exit 0 | `/tmp/item-stock-s7d/verify/01-bun.txt` |
| `prisma validate` | exit 0 | `/tmp/item-stock-s7d/verify/02-prisma.txt` |
| `apps/api` gate (conventions, arch, typecheck) | exit 0 | `/tmp/item-stock-s7d/verify/03-api-gate.txt` |
| `packages/shared` gate | 2643 pass, 0 fail, 143 files, exit 0 | `/tmp/item-stock-s7d/verify/04-shared-gate.txt` |
| `apps/api` build | exit 0 | `/tmp/item-stock-s7d/verify/05-api-build.txt` |
| API test suite (serial) | 10,242 tests in 663 files, 0 fail, exit 0 | `/tmp/item-stock-s7d/verify/11-api-test.txt` |
| `check-parity --strict` | 0 error, 0 warn | `/tmp/item-stock-s7d/verify/09-parity.txt` |
| `check:security` | PASS, 109 changed files | `/tmp/item-stock-s7d/verify/10-security.txt` |
| `apps/web` gate, run again at HEAD `69e08be33` | 537 files, 5137 pass, exit 0 | `/tmp/item-stock-s7d/qa/web-gate.head.out` |
| `apps/web` test:ui, run again at HEAD `69e08be33` | 369 files, 3945 pass, exit 0 | `/tmp/item-stock-s7d/qa/web-ui.head.out` |
| `apps/web` build, run again at HEAD `69e08be33` | exit 0 | `/tmp/item-stock-s7d/qa/web-build.head.out` |

The web checks ran before the QA-F1 fix in the first baseline. QA ran them again at HEAD, so the fix is covered. The API and shared baseline ran before the fix commits. The fix commits change only `apps/web` files, so the API and shared results still hold at HEAD.

## Sign-off

- [x] Every BB and WB row is PASS. Rows marked "Automated" rely on the named test. Rows marked "Browser" or "Browser C" rely on the browser or script run.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence. The credential files are referenced by path only.

QA sign-off: Mikael (QA holder), 2026-12-02. QA final review: r1 REVISE (Q1, this text), recorded in `docs/reviews/2026-12-02-item-stock-opening-import-qa-final-r1.md`; r2 runs on the fix commit.
Sign-off: Mikael (QA), 2026-12-02. The user confirmed at the end stop ("Ya, sign-off + PR"), after QA final review r2 APPROVED (`docs/reviews/2026-12-02-item-stock-opening-import-qa-final-r2.md`).
