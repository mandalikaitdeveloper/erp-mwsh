# QA: item purchase columns in CSV and print (S2B)

Date: 2026-11-29 · Branch: `feature/item-purchase-csv` · Plan: [2026-11-29-item-purchase-csv](../plans/2026-11-29-item-purchase-csv.md)
Modules: [item → purchase-csv](../modules/item/purchase-csv/README.md)
Head commit: `0607925d1` (the last code commit). The full suites ran on `cd5436573`; `6c5892309` and `0607925d1` change only two API test files and a test fixture, and those tests ran again on `0607925d1` (28 pass). The report commit and later commits change only `docs/qa/`, `docs/reviews/`, and the plan ledger · Team mode: team · QA holder: Mikael
Result: PASS · Sign-off: Mikael (QA, agent-run under the QA position), 2026-11-29 — the user signs at the end stop

## Environment

- API: `localhost:3000` · Web: `localhost:3001` (worktree `item-purchase-csv`) · Database: `flamboyan_itempc_contract` (local, seeded; never production)
- Automated suites: test databases `flamboyan_itempc_contract_test` and `flamboyan_itempc_be_test` (clones `_w1`–`_w4` for the full suite), Redis 6380 indexes 1–4, 13, 15
- Accounts per role: Developer (system position) for the live run; route tests use tokens per permission set (no item key, item read only, item write with and without `supplier:read` and `supplier:fragrance:read`)
- Tools: Orca browser 1.4.279 (split pane), curl, bun test, Vitest; live screenshots in `/tmp/item-s2b/qa/` (01-rm-preview, 02-rm-import-done, 03-rm-picker, 04-fg-preview, 05-rm-utama-moved, 06-rm-utama-tooltip), QA files `rm-import-1.csv`, `fg-import-1.csv`, `rm-export.csv`

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | Given a slice 1 RM file with 8 columns and a row for `BTL-30`, when the preview runs, then it shows no header error and `BTL-30` is "update"; after execute, the supplier rows of `BTL-30` are unchanged | as the AC | automated: slice 1 RM file (8 columns) previews BTL-30 as update; live: the QA RM file previewed with the new columns | PASS | `apps/api/src/test/item/import/import.purchase-preview.test.ts` → AC1 |
| BB2 | AC2 | negative | Given an RM file with the header `PLAN PURCHASE`, when the preview runs, then the file is refused with "Header 'PLAN PURCHASE' tidak dikenal untuk item RM" | as the AC | automated: 400 "Header 'PLAN PURCHASE' tidak dikenal untuk item RM" | PASS | `apps/api/src/test/item/import/import.purchase-preview.test.ts` → AC2, AB4 |
| BB3 | AC3 | main | Given `BTL-30` with `KJ-01` preferred (2500.5 IDR) and `CBB-01` (2400 IDR), when a row `BTL-30` has `SUPPLIER` = `CBB-01`, `PRICE` = 2600, then after execute `BTL-30` has 2 rows: `CBB-01` preferred at 2600 and `KJ-01` not preferred at 2500.5 | as the AC | automated: CBB-01 preferred at 2600, KJ-01 kept at 2500.5 | PASS | `apps/api/src/test/item/import/import.purchase-worker.test.ts` → AC3 |
| BB4 | AC4 | main | Given `BTL-30` with the 2 rows of AC3, when a row `BTL-30` has every supplier cell blank and a new `NAME`, then after execute the name changes and the 2 rows and the preferred mark do not | as the AC | automated: blank supplier cells change only the name | PASS | `apps/api/src/test/item/import/import.purchase-worker.test.ts` → AC4 |
| BB5 | AC5 | main | Given no item `BTL-50`, when a row `BTL-50` has `SUPPLIER` = `KJ-01`, `PRICE` = 3000, then after execute `BTL-50` exists with 1 row, `KJ-01`, preferred, 3000 IDR | as the AC | automated; live: QA-BTL-30 created with KJ-01 preferred 2500.5 IDR, MOQ 1000, lead time 14 (DB query) | PASS | `apps/api/src/test/item/import/import.purchase-worker.test.ts` → AC5; live 02-rm-import-done |
| BB6 | AC6 | negative | Given a row with `SUPPLIER` = `ZZ-99` (no such code) and a row with `SUPPLIER` = `OLD-01`, when the preview runs, then the first row has the error 'Supplier code "ZZ-99" tidak ditemukan' and the second "Supplier sudah dihapus, restore dulu via halaman Supplier" | as the AC | automated; live: QA-BTL-31 'Supplier code "ZZ-99" tidak ditemukan' in the preview | PASS | `apps/api/src/test/item/import/import.purchase-preview.test.ts` → AC6; live 01-rm-preview |
| BB7 | AC7 | main | Given a row `BTL-30` with `SUPPLIER` = `KJ-01` and `SUPPLIER NAME` = "Nama Lain", when execute runs, then the row links to `KJ-01` and the supplier name stays "PT Kaca Jaya" | as the AC | automated; live: SUPPLIER NAME 'Nama Lain' ignored, supplier name stays PT Kaca Jaya | PASS | `apps/api/src/test/item/import/import.purchase-worker.test.ts` → AC7 |
| BB8 | AC8 | negative | Given rows with `SUPPLIER` = `KJ-01` and: `PRICE` blank; `PRICE` = 12.34567; `PRICE` = 100 and `LEAD TIME` = 0; `PRICE` = "2.500,5"; and a row with `PRICE` = 100 and `SUPPLIER` blank; when the preview runs, then each of the 5 rows is a row error; the fourth has "Gunakan titik untuk desimal, tanpa pemisah ribuan" | as the AC | automated: 5 row errors incl. 'PRICE: Gunakan titik untuk desimal, tanpa pemisah ribuan'; live: QA-BTL-32 '2.500,5' and QA-BTL-35 'Kolom pembelian butuh SUPPLIER' | PASS | `apps/api/src/test/item/import/import.purchase-preview.test.ts` → AC8; `packages/shared/src/item/import/import.schema.test.ts`; live 01-rm-preview |
| BB9 | AC9 | boundary | Given `FO-AAA` with an `AP-01` row in CNY and an editor with `supplier:fragrance:read`, when rows add `KJ-01` to `LBL-01` and update `AP-01` on `FO-AAA`, both with `CURRENCY` blank, then the new `LBL-01` row has IDR and the `FO-AAA` row keeps CNY | as the AC | automated: new row IDR from the supplier, existing CNY row kept | PASS | `apps/api/src/test/item/import/import.purchase-worker.test.ts` → AC9 |
| BB10 | AC10 | boundary | Given `BTL-30` with 5 supplier rows, when a row adds a sixth supplier, then it is a row error "Maksimal 5 supplier per item"; a row with one of the 5 suppliers updates that row | as the AC | automated: sixth supplier refused with 'Maksimal 5 supplier per item'; a known supplier updates | PASS | `apps/api/src/test/item/import/import.purchase-preview.test.ts` → AC10; `apps/api/src/test/item/import/import.purchase-worker.test.ts` → AC10 |
| BB11 | AC11 | negative | Given `GOR-30` with the setting off, when a row `GOR-30` has `SUPPLIER` = `KJ-01` and `PLAN PURCHASE` blank, then it is a row error; with `PLAN PURCHASE` = `TRUE`, then after execute the setting is on and `KJ-01` is the preferred row | as the AC | automated; live: QA-GOR-31 'Rencanakan Pembelian harus Ya untuk menyimpan supplier', QA-GOR-30 TRUE + KJ-01 preferred | PASS | `apps/api/src/test/item/import/import.purchase-worker.test.ts` → AC11; live 04-fg-preview |
| BB12 | AC12 | negative | Given `GOR-30` with the setting on and 1 supplier row, when a row `GOR-30` has `PLAN PURCHASE` = `FALSE`, then it is a row error and the item keeps the setting and the row | as the AC | automated: FALSE with a stored row is a row error; item unchanged | PASS | `apps/api/src/test/item/import/import.purchase-preview.test.ts` → AC12 |
| BB13 | AC13 | main | Given no item `GOR-50`, when a row `GOR-50` has `PLAN PURCHASE` blank and no supplier, then after execute `GOR-50` has the setting off | as the AC | automated; live: QA-GOR-32 created with the setting off (DB query) | PASS | `apps/api/src/test/item/import/import.purchase-worker.test.ts` → AC13 |
| BB14 | AC14 | permission | Given an actor with `item:rm:write` and without `supplier:fragrance:read`, when rows are `BTL-30` with `SUPPLIER` = `AP-01`, `FO-AAA` (has an `AP-01` row) with `SUPPLIER` = `KJ-01`, and `FO-BBB` (has an `AP-01` row) with blank supplier cells and a new `NAME`, then the first two are row errors and the third updates the name | as the AC | automated: without supplier:fragrance:read, BTL-30/AP-01 and FO-AAA/KJ-01 refused, FO-BBB name updates | PASS | `apps/api/src/test/item/import/import.purchase-preview.test.ts` → AC14; `apps/api/src/test/item/import/import.purchase-worker.test.ts` → AC14 and AB2 |
| BB15 | AC15 | permission | Given that actor's preview of a row `LBL-01` with `SUPPLIER` = `KJ-01`, when `LBL-01` gets an `AP-01` row from the side panel before execute, then the worker fails that row with the fragrance error and writes no supplier row for it | as the AC | automated: fragrance row added before execute fails in the worker; no row written | PASS | `apps/api/src/test/item/import/import.purchase-worker.test.ts` → AC15 |
| BB16 | AC16 | negative | Given `BTL-30`, when a supplier edit sends 2 rows without a preferred row, or 1 row without it, then the API refuses it with "Pilih satu supplier utama" | as the AC | automated: PUT and POST (RM, FG) 422 'Pilih satu supplier utama'; contract refine | PASS | `apps/api/src/test/item/purchase/item-supplier.write.test.ts` → AC16; `packages/shared/src/item/item-supplier.schema.test.ts` |
| BB17 | AC17 | main | Given the RM side panel with no supplier row, when the editor adds a row, then it is marked "Utama"; given 3 rows with row 2 "Utama", when the editor removes row 2, then row 1 is "Utama" | as the AC | automated; live: first card Utama and disabled, Utama moves to card 2, removing it gives Utama back to card 1, tooltip shown | PASS | `apps/web/src/test/item/item-supplier-form.test.ts`; `apps/web/src/test/item/ui/item-supplier-card.test.tsx`; live 05-rm-utama-moved, 06-rm-utama-tooltip |
| BB18 | AC18 | main | Given item A with rows id 10 and id 11 and no preferred row, item B with a preferred row, and item C without rows, when the data migration runs, then row 10 is preferred, item B is unchanged, and item C has no row | as the AC | automated: oldest row marked; other items unchanged; trigger refuses a commit without preferred | PASS | `apps/api/src/test/migration/item-supplier-one-preferred.migration.test.ts` → AC18 |
| BB19 | AC19 | main | Given `BTL-30` with preferred `KJ-01` (2500.5 IDR, MOQ 1000, lead time 14) and `LBL-01` without rows, when an editor with `supplier:read` exports the RM CSV, then `BTL-30` has `KJ-01`, "PT Kaca Jaya", 2500.5, IDR, 1000, 14 and `LBL-01` has blank supplier cells | as the AC | automated; live export: QA-BTL-30 KJ-01, PT Kaca Jaya, 2500.5, IDR, 1000, 14; QA-LBL-01 blank | PASS | `apps/api/src/test/item/purchase/item-purchase-report.test.ts` → AC19; live rm-export.csv |
| BB20 | AC20 | permission | Given `FO-AAA` with preferred `AP-01`, when an actor without `supplier:fragrance:read` exports and imports the file, then the `FO-AAA` supplier cells are blank and the `AP-01` row is unchanged after the import | as the AC | automated: generalOnly actor sees blank AP-01 cells; re-import keeps AP-01 | PASS | `apps/api/src/test/item/purchase/item-purchase-report.test.ts` → AC20 |
| BB21 | AC21 | main | Given 3 RM items and 2 FG items with supplier rows and the setting, when an editor exports each type and imports each file in Update mode, then the preview has no row error, and after execute the supplier rows, prices, currencies, MOQ, lead times, preferred marks, and settings are equal to the state before | as the AC | automated: 3 RM + 2 FG round trip equal; live: export of 4 QA items previews 4 update, 0 error | PASS | `apps/api/src/test/item/purchase/item-purchase-report.test.ts` → AC21; live rm-export.csv |
| BB22 | AC22 | main | Given the FG item list, when the editor opens the column picker, then it lists "Rencanakan Pembelian", "Kode Supplier", "Nama Supplier", "Harga", "Mata Uang", "MOQ", and "Lead Time"; a print with only "Kode Supplier" and "Harga" holds those 2 columns, and "Others" shows "Ya" or "Tidak" | as the AC | automated; live: picker lists 14 RM columns in CSV order, all on; print HTML 'Ya'/'Tidak' asserted (the native print dialog blocks browser automation) | PASS | `apps/web/src/test/item/ui/item-list.fg.test.tsx, item-list.rm.test.tsx`; `apps/web/src/test/item/report/item-print.test.ts`; `apps/api/src/test/item/purchase/item-purchase-report.test.ts` → AC22; live 03-rm-picker |
| BB23 | AC23 | boundary | Given a supplier name "=HYPERLINK(\"x\")" and a supplier code "-AB1" on preferred rows, when the RM CSV is exported, then no cell starts with `=` or `-`, and an import of the file links the item to "-AB1" | as the AC | automated; live: '=HYPERLINK("x")' and '-AB1' export with the text marker; re-import links -AB1 | PASS | `apps/api/src/test/item/purchase/item-purchase-report.test.ts` → AC23; live rm-export.csv |
| BB24 | AC24 | boundary | Given a stored description that starts with LF (written directly to the database; the form and the import trim text), when the CSV is exported, then the cell does not start with an unescaped LF, and the import reads the description back trimmed, as every import text cell | as the AC | automated: leading LF neutralized; import reads the description trimmed | PASS | `apps/api/src/test/item/purchase/item-purchase-report.test.ts` → AC24 |
| BB25 | AC25 | main | Given `BTL-30` live, when a Skip mode row `BTL-30` has `SUPPLIER` = `CBB-01` and a row `BTL-60` (new) has `SUPPLIER` = `KJ-01`, then `BTL-30` is "dilewati" with its rows unchanged and `BTL-60` gets `KJ-01` preferred | as the AC | automated: skip mode leaves BTL-30, creates BTL-60 with KJ-01 | PASS | `apps/api/src/test/item/import/import.purchase-worker.test.ts` → AC25 |
| BB26 | AC26 | main | Given an import of 3 rows with supplier cells, when execute runs, then the activity log has one row for the import | as the AC | automated: one activity row per execute | PASS | `apps/api/src/test/item/import/import.routes.test.ts` → AC26 |
| BB27 | AC27 | boundary | Given an editor opens `BTL-30` at version 3, when an import updates `BTL-30` and then the editor saves a supplier edit with version 3, then the save is refused with 409 `STALE_VERSION`, and `BTL-30` has one preferred row and at most 5 rows | as the AC | automated: side panel save at version 3 after an import answers 409 STALE_VERSION; one preferred row | PASS | `apps/api/src/test/item/import/import.purchase-worker.test.ts` → AC27, AB3 |
| BB28 | AC28 | main | Given the change, when the suites of the old RM import, RM Recommendation, PO, QC, and supplier run, then they pass without a change | as the AC | automated: full API suite 9014 pass (old RM import, RM Recommendation, PO, QC, supplier unchanged) | PASS | O7 baseline backend-verify (plan ledger) |

States: the preview error rows, the empty supplier cell ("—"), the completed-with-failures progress message, and the disabled "Utama" toggle with its Tooltip were seen live. The load-failed Alert and the empty list states are unchanged from slice 1.

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `packages/shared/src/item/import/import.schema.ts:9` | new optional columns; RM refuses PLAN PURCHASE (.strict) | AC1, AC2 | PASS | |
| WB2 | BR2 | `apps/api/src/modules/application/item/import/bulk/bulk.upsert.ts:58` | one preferred row per CSV row | AC3 | PASS | |
| WB3 | BR3 | `apps/api/src/modules/application/item/import/import-purchase.shared.ts:39` | unknown / trashed code → row error; upper-case compare | AC6, AC7, `kj-01` worker test | PASS | |
| WB4 | BR4 | `apps/api/src/modules/application/item/import/bulk/bulk.purchase.shared.ts:64` | clear old mark, upsert file supplier preferred; blank keeps rows | AC3, AC4, AC5 | PASS | |
| WB5 | BR5 | `packages/shared/src/item/import/import.schema.ts:122; packages/shared/src/item/import/import.schema.ts:87` | PRICE required, comma refused, cells without SUPPLIER refused; currency COALESCE | AC8, AC9, AB5 | PASS | |
| WB6 | BR6 | `apps/api/src/modules/application/item/import/import-purchase.shared.ts:39` | sixth supplier → row error, known supplier passes | AC10 | PASS | |
| WB7 | BR7 | `packages/shared/src/item/import/import.schema.ts:132; apps/api/src/modules/application/item/import/bulk/bulk.upsert.ts:211` | setting after the row; FALSE with rows refused; blank keeps | AC11, AC12, AC13 | PASS | |
| WB8 | BR8 | `apps/api/src/modules/application/item/import/import-purchase.shared.ts:39; apps/api/src/modules/application/item/import/import-status.shared.ts:40` | fragrance refused without the key, preview and worker; stored access parsed, fail closed | AC14, AC15, AB2 | PASS | |
| WB9 | BR9 | `packages/shared/src/item/item-supplier.schema.ts:39; apps/api/src/modules/application/item/shared/item.shared.ts:294; apps/api/src/lib/prisma-errors.ts:86` | contract refine; trigger mapped to 422; migration | AC16, AC17, AC18 | PASS | |
| WB10 | BR10 | `apps/api/src/modules/application/item/shared/item-report.shared.ts:57; apps/api/src/modules/application/item/shared/item-report.shared.ts:46` | readable preferred row only; blank otherwise | AC19, AC20, AC21, AB7 | PASS | |
| WB11 | BR11 | `packages/shared/src/item/item.schema.ts:16; apps/web/src/features/item/components/item-report-columns.ts:19` | report keys and picker labels in CSV order | AC22 | PASS | |
| WB12 | BR12 | `packages/shared/src/item/import/import.schema.ts:24; apps/api/src/modules/application/item/shared/item-report.shared.ts:169` | marker on code and name; LF and full-width formula characters | AC23, AC24, AB1 | PASS | |
| WB13 | BR13 | `apps/api/src/modules/application/item/import/bulk/bulk.upsert.ts:131` | skip mode skips existing SKUs with purchase cells | AC25 | PASS | |
| WB14 | BR14 | `apps/api/src/modules/application/item/import/import.controller.ts:31` | one activity row per execute | AC26 | PASS | |
| WB15 | BR15 | `apps/api/src/modules/application/item/import/bulk/bulk.purchase.shared.ts:25; apps/api/src/modules/application/item/shared/item-supplier.shared.ts:193` | suppliers FOR SHARE → items FOR UPDATE; version + 1 | AC27, AB3, N9 race | PASS | |
| WB16 | BR16 | `apps/api (no other module changed)` | old RM import and other suites unchanged | AC28 (full suite) | PASS | |
| WB17 | AB1–AB7 | see the BR rows | AB1 marker and LF; AB2 fragrance; AB3 lock race; AB4 RM header; AB5 money bounds and comma; AB6 fixed message text; AB7 hidden supplier blank | AC23, AC14/AC15, AC27, AC2, AC8, AB6 preview test, AB7 report test | PASS | AB6 is an accepted low risk (README) |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-29-item-purchase-csv-be-security.md` | 0 (L1 accepted, L2–L6 fixed) | PASS |
| fe | `docs/reviews/2026-11-29-item-purchase-csv-fe-security.md` | 0 | PASS |

`check:security` on the merge base with `origin/staging`: `security-quality: PASS (73 changed files, 2 security scope(s))` (O7 baseline).

CODE review (another model family): `codex:gpt-6-luna` medium. Track fe r2 APPROVED (`docs/reviews/2026-11-29-item-purchase-csv-code-fe-r2.md`); track be r1 APPROVED (`-code-be-r1.md`); whole branch r2 APPROVED on `6bcddd26d` (`-code-branch-r1.md`, r2 in the plan ledger).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | T13 review | AC14 held `FO-AAA` on two rows (BR24 duplicate SKU) | SA | fixed in `08ac63071` |
| Q2 | low | T8 review | supplier code compared case-sensitively while the master stores upper case | BE | fixed in `671559c16` |
| Q3 | low | be security L2–L6 | echo length, export select, full-width formula, access parse, POST test | BE, ARC | fixed in `8204ad26e`, `31c96866e` |
| Q4 | medium | CODE branch r1 | no export statement-count test (D09/T09) | BE | fixed in `6c5892309`, `0607925d1` |
| Q5 | low | live QA | the native print dialog blocks browser automation; print HTML asserted by tests instead | QA | accepted (evidence by test) |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael (QA, agent-run), 2026-11-29. The user signs at the end stop.
