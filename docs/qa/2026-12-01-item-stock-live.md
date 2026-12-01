# QA: item stock live balance

Date: 2026-12-01 · Branch: `feature/live-stock` · Plan: [2026-12-01-item-stock-live](../plans/2026-12-01-item-stock-live.md)
Modules: [item stock live balance](../modules/warehouse/item-stock-live/README.md) (delta of [item stock](../modules/warehouse/item-stock/README.md)); ADR [0023](../architecture/0023-live-stock-quantity-model.md)
Head commit: `eb586e3b5` · Team mode: team · QA holder: Mikael
Result: PASS · Sign-off: pending (QA holder and user black box)

## Environment

- API: `http://localhost:3010` (`bun src/server.ts`, branch `feature/live-stock`) · Web: `http://localhost:3011` (`vite dev`) · Database: `flamboyan_live_stock_qa`, a `pg_dump` clone of the local development database `flamboyan`, migrated with `20261201110538_item_stock_live` (never the production database). Redis 6380 index 10.
- Data: the clone had no item and no item stock row. QA created 4 items (`QA-GOR-30`, `QA-KTB-50`, `QA-FO-AAA`, `QA-BTL-30`) and 10 adjusts through the API, then moved three `QA-FO-AAA` movements at `grm-prd` to 2026-10-15, 2026-11-20, and 2026-12-01 (the AC8 data) with one SQL update in the clone only (scripts `/tmp/live-stock/qa/seed.ts`, `seed2.ts`, `backdate.sql`).
- Accounts: Super Admin (system position) of the clone, with a one-time login credential set in the clone only; its value is not recorded anywhere in the repository. A system position passes every permission check, so the permission cases rely on the route tests (L054).
- Tools: Orca browser (split pane), page measurement in same-origin iframes at 390 px and 1280 px (L221), Bun `fetch` script `/tmp/live-stock/qa/bb-api.ts`.

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC24, BR21 | main | Open `/warehouse/item-stock/fg` Daftar in a 390 px frame | Search at full width with its placeholder, "Filter" visible, nothing past the card edge | Search 58–356 px inside the panel 29–357 px, "Filter" on the next line, page has no horizontal overflow; only the table cells scroll inside the table | PASS | screenshot `d7d5bff4…-screenshot.png`; measurement JSON in the plan ledger |
| BB2 | AC24, BR21 | main | Open Ringkasan RM 2026-11 to 2026-12 in a 1280 px frame | Search and one fixed-width month range in one row | One row: search, range picker "Nov 2026 - Des 2026" | PASS | screenshot `f7ff7e0f…-screenshot.png` |
| BB3 | AC24 | main | Open Daftar at the pane width (745 px) | Same filter row, toolbar with CSV and Print PDF | As expected | PASS | screenshot `9006e954…-screenshot.png` |
| BB4 | AC6, BR5 | main | Daftar FG after adjusts IN 12, IN 8, OUT 3 | `QA-GOR-30` Cibubur 8, Pusat SBY 9; no month picker; no "Belum SO bulan ini" | As expected | PASS | screenshot `9006e954…` |
| BB5 | AC8, BR7 | main | Ringkasan RM 2026-11 to 2026-12 | `QA-FO-AAA` all Warehouses: Saldo Awal 10, Masuk 8,5 (IN 6 at grm-prd + IN 2,5 at grm-kdn), Keluar 4, Saldo Akhir 14,5, Tersedia 14,5 | As expected | PASS | screenshot `f7ff7e0f…` |
| BB6 | AC14, BR9 | main | Ringkasan columns | SKU, Nama, Saldo Awal, Masuk, Keluar, Saldo Akhir, Tersedia | As expected | PASS | iframe read of the headers |
| BB7 | AC19, BR16 | main | Kartu Stok of `QA-FO-AAA`, `grm-prd`, GOOD, 2026-11 to 2026-12 | Saldo awal 10 · Masuk 6 · Keluar 4 · Saldo akhir 12; rows 20 Nov Keluar 4 Saldo 6, 01 Des Masuk 6 Saldo 12 | As expected (times shown in WIB) | PASS | screenshot `e83311cf…-screenshot.png` |
| BB8 | AC22, BR18 | main | Kartu Stok without `location_slug` | Default Warehouse is the first by name with a balance; choice lists the Warehouses with a balance row | 200, `location=grm-kdn`, `locations=grm-kdn,grm-prd` | PASS | `/tmp/live-stock/qa/bb-api.txt` |
| BB9 | AC22, BR18 | negative | Kartu Stok with `location_slug=grm-manukan` (no balance row) | 404 `STOCK_LOCATION_NOT_FOUND` | 404 `STOCK_LOCATION_NOT_FOUND` "Gudang tidak ditemukan" | PASS | `bb-api.txt` |
| BB10 | AB4 | negative | RM card route with an FG item id | 404 `STOCK_ITEM_NOT_FOUND` | as expected | PASS | `bb-api.txt` |
| BB11 | AC21, AB5 | boundary | Ringkasan range of 13 months; card `take=101` | 422 | 422 `VALIDATION_ERROR` both | PASS | `bb-api.txt` |
| BB12 | AC4, AB3, BR4 | negative | Adjust body with `period_month` | 422, nothing posts | 422 `VALIDATION_ERROR` | PASS | `bb-api.txt` |
| BB13 | AC3, BR3 | negative | Adjust OUT 20 on GOOD 9 | 400 `STOCK_INSUFFICIENT` "Saldo GOOD di gudang ini 9. Jumlah 20 melebihi saldo itu." | as expected | PASS | `bb-api.txt` |
| BB14 | security F1 | boundary | Ringkasan `period_month=0000-01` | 422 | 422 | PASS | `bb-api.txt` |
| BB15 | – | permission | Card read without a token | 401 | 401 `UNAUTHORIZED` | PASS | `bb-api.txt`; 403 per key: `stock.card.test.ts` (route test, L054) |
| BB16 | AC7, BR5 | main | Detail Gudang `grm-prd`, tab Stok, Item RM | Live balance 12 for `QA-FO-AAA`, no month picker, table toolbar "Item RM (2)" with column settings, SKU link | As expected | PASS | screenshot `84b4a052…-screenshot.png` |
| BB17 | BR4 | main | Open Adjust on an RM row | Fields Lokasi, Mode, Qty, Alasan; no Bulan | As expected | PASS | screenshot `7185afbb…-screenshot.png` |
| BB18 | AC23, BR20 | main | Sidebar and page title | "Stok Finish Goods", "Stok Raw Material" | First run: h1 as expected, breadcrumb "ERP" (QA-F1). Rerun after the fix `9d98ccee1`: breadcrumb "ERP › Stok Finish Goods" | PASS (after QA-F1) | screenshots `9006e954…`, `f7ff7e0f…`; snapshot after the fix |
| BB19 | AC1, AC2, AC5, AC9–AC13, AC15–AC18, AC20, AC25 | automated | Covered by the route, service, migration, and UI tests of the white box rows | – | all PASS in the baseline below | PASS | `/tmp/live-stock/verify/` |

Baseline on `805285047` (this session; after the QA fix, `eb586e3b5`: `apps/web gate` 5047 pass, `test:ui` item-stock and layout 226 pass): `check:bun` 0; `prisma validate` 0; `apps/api gate` 0; `packages/shared gate` 2500 pass; full API suite 9956 pass, 2 fail (`production/recipe/recipe.report.test.ts` AB7 "count within the statement timeout", a timing test under parallel load; the file passes 19 of 19 alone; this branch changes nothing under `production/`); `test:migration` 529 pass; `check-parity --strict` 0 error; `apps/web gate` 5047 pass; `test:ui` 3863 pass; web build 0; `verify-greps` no hit; `check:security` PASS (131 files).

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1, BR2 | `apps/api/src/lib/item-stock-ledger.ts` `postItemStockEntries` | one live row per key; insert when missing, update otherwise; one movement per entry in the same transaction | `apps/api/src/test/lib/item-stock-ledger.test.ts` (AC1, AC2, Data rules 2) | PASS | |
| WB2 | BR3 | same, step 4 | `after < 0` → `STOCK_INSUFFICIENT`, no write | `item-stock-ledger.test.ts` (AC3); `stock.adjust.race.test.ts` (AB1) | PASS | CHECK `item_stock_balances_qty_check` backstop |
| WB3 | BR4 | `packages/shared/src/warehouse/item-stock/stock/stock.schema.ts` adjust body; `created_at` default `clock_timestamp()` | strict body refuses `period_month`; no date field in any request schema | `stock.schema.test.ts` (BR19 key check); `stock.adjust.routes.test.ts` (AC4); `item-stock-ledger.test.ts` (AC5, N4) | PASS | |
| WB4 | BR5 | `stock-read.shared.ts` Daftar; `tab/tab.service.ts` | reads live rows, no month predicate; `READ_TX` snapshot | `stock.list.test.ts` (AC6); `tab.test.ts` (AC7) | PASS | |
| WB5 | BR6 | `stock-read.shared.ts` as-of reader | sum of signed movements before T, per key | `stock.summary.test.ts` (AC9, AC10, AC11) | PASS | |
| WB6 | BR7, BR15 | `stock.service.ts` `summary`, `readSummaryRows` | opening, netted movements per posting group and item, closing (live for the current month); identity assert | `stock.summary.test.ts` (AC8, AC14, AC18, AC25 race) | PASS | AC25 fails under ReadCommitted (mutation check) |
| WB7 | BR8 | `prisma/migrations/20261201110538_item_stock_live/migration.sql` | DO-block check, then delete older months, then the schema change | `migration/item-stock-live.migration.test.ts` (AC12, AC13) | PASS | rehearsal on a staging clone: Rollout R1 |
| WB8 | BR9, BR10 | `stock-read.shared.ts` `available_txt` | GOOD at `STANDARD` Warehouses only | `stock.summary.test.ts` (BR9) | PASS | ADR 0023 decision 4 |
| WB9 | BR11, BR19 | ADR 0023 decisions 3 and 6; parent README BR11 | documents | T19 `rg` checks (plan ledger) | PASS | |
| WB10 | BR12 | `stock-write.shared.ts` `findAdjustReplay`; ledger `findReplays` | same key and hash → replay; other hash → 409 | `stock.adjust.routes.test.ts` (AC15, held-lock races a and b) | PASS | |
| WB11 | BR13 | `stock.service.ts` `reportDaftar`, `reportRingkasan` | set-based statements, cap first | `stock.report.test.ts` (AC16); `stock.report.cost.test.ts` (fixed statement count) | PASS | 50,000 items: Ringkasan 1,094 ms, Daftar 901 ms |
| WB12 | BR14 | `git diff 81744a049..HEAD` on the old stock paths | empty | T11 AC17 check; full API suite | PASS | |
| WB13 | BR16, BR17 | `stock.service.ts` `card`; `stock-read.shared.ts` card readers | running balance = opening + window sum over the range, paged after the window | `stock.card.test.ts` (AC19, AC20, AC21) | PASS | |
| WB14 | BR18 | `stock.route.ts` card route | `requirePerm` read key of the type; no Warehouse scope | `stock.card.test.ts` (AC22, AB4, 401, 403) | PASS | |
| WB15 | BR20 | `sidebar.config.ts:159,165`; `stock-state.ts` `stockTitleOf` | labels | `sidebar-nav.test.tsx`, `warehouse-sidebar.test.ts` (AC23) | PASS | breadcrumb fixed (QA-F1); `stock-list-title.test.tsx` |
| WB16 | BR21 | `stock-filter-dialog.tsx` filter row; `use.month-range.ts`; picker `w-56` | fixed-width picker, search `sm:max-w-md`, wrap | `stock-list.test.tsx` (AC24 structure); browser BB1–BB3 | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-01-item-stock-live-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-12-01-item-stock-live-fe-security.md` | 0 | PASS |

CODE review (another model family): `codex:gpt-6-luna` high. be track APPROVED in round 2 (`docs/reviews/2026-12-01-item-stock-live-code-be-r2.md`); fe track APPROVED in round 3 (`docs/reviews/2026-12-01-item-stock-live-code-fe-r3.md`); branch records APPROVED in round 2 (`docs/reviews/2026-12-01-item-stock-live-code-branch-r2.md`).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| QA-F1 | low | BB18 | The topbar breadcrumb shows "ERP" on the two item stock screens: `stock-list-screen.tsx` does not call `usePageTitle` (S7a gap; the Kartu Stok page and the other Warehouse screens set it) | FE | fixed in `9d98ccee1` (CODE review APPROVED: `docs/reviews/2026-12-01-item-stock-live-code-qa-fix-r1.md`); merged `eb586e3b5` |
| QA-F3 | low (outside this change) | baseline | `production/recipe/recipe.report.test.ts` AB7 timing tests fail under the full parallel suite and pass alone | recipe module owner | open outside this change: follow-up issue at finish |

## Rollout

- R1 (user, server owner): before the merge to `staging`, run the migration `20261201110538_item_stock_live` on a clone of the staging database and keep the row counts of `item_stock_balances` and `item_stock_movements` before and after. The migration stops with an exception and changes nothing when a key's latest month row differs from the sum of its movements (AC13). Production holds no item stock rows: the S7a migration is not on `main`. This session has no staging access, and the local development clone had no item stock rows, so the rehearsal here proved the schema change only.
- R2 (security I5): an adjust retry that crosses the deploy with a key stored under the old request hash answers 409 IDEMPOTENCY_CONFLICT; it never posts twice.

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open (QA-F1 low fixed; QA-F3 low outside this change).
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: pending (Mikael). Black box sign-off: pending (user). Rollout R1 runs before the merge to `staging`.
