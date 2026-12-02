# Item stock

Changed on 2026-12-02 for S7d on the live model (branch `feature/item-stock-opening-import`): rows BR41–BR47, AC64–AC71, AC75, AC77, AB16–AB19, and A17 carry the change (AC70 and AC75 changed again by design review r2). AC84–AC89 are new. See "Weak points of S7d on the live model" and "Clarifications → Session 2026-12-02 (S7d on the live model)". `ARC` rewrote the S7d parts of `data.md`, `api.md`, and `flow.md` for the live model in `1db2211a6`; they are the current design for the import (`flow.md` → Import (S7d), `api.md` → Import messages). The S7a month text of those files stays for the other parts, as the banner below says.

Changed on 2026-12-01 by [item stock live balance](../item-stock-live/README.md) (branch `feature/live-stock`): one live balance with no month key (ADR 0023). Rows BR1, BR6, BR7, BR11, BR14, BR20, BR33, BR36, BR44, AC8, AC16, and AC77 carry the change; `data.md`, `api.md`, `flow.md`, and `ui.md` of this folder keep the S7a text for the month model, and the item-stock-live files are the current design for those parts.

Status: Ready on 2026-11-30 (SA, after the reopen and the Ready stop re-run). Designed on 2026-11-30 by ARC for S7a, S7b, and S7d (`data.md`, `api.md`, `flow.md`, SOP decisions below). S7c is not designed. S7a is implemented on branch `feature/item-stock` (records written 2026-12-01, status `qa`). S7b and S7d rows stay planned.
Owner modules (proposed; the module `warehouse` is decided, round 1, Q2): backend `apps/api/src/modules/application/warehouse/item-stock/`, contract `packages/shared/src/warehouse/item-stock/`, frontend `apps/web/src/features/warehouse/item-stock/`. Item stock has its own tables and its own ledger code (BR21).
Base path: `/api/app/warehouse/item-stock` (`/fg` and `/rm` per type). Web route: `/warehouse/item-stock/fg` and `/warehouse/item-stock/rm`.
Plans: [S7a](../../../plans/2026-11-30-item-stock-s7a.md) (implemented, waiting for QA). S7d: [plan](../../../plans/2026-12-02-item-stock-opening-import.md) (approved 2026-12-02). S7b gets its own plan.
Parent: [item module README](../../item/README.md), [slices-todo](../../item/slices-todo.md) §6 "S7 — Stock, stock ledger, and warehouse" (its expand text no longer applies, Clarifications → Reopen).
Neighbors: [transfer](../transfer/README.md), [stock opname](../stock-opname/README.md), [ux-flow](../ux-flow/README.md), [access scope](../access-scope/README.md).
Position: SA wrote the requirements (this file and `ui.md`). ARC wrote the technical design: [data](data.md), [api](api.md), [flow](flow.md), and the SOP decisions below. Next: QA of S7a (`docs/qa/2026-11-30-item-stock-s7a.md`).
History: round 1 wrote this file as `docs/modules/item/stock/README.md`; `git mv` moved it here (round 1, Q2). Rounds 1–3 and the design answers built a model that kept the stock in the old tables and mapped items to old records. The user dropped that model on 2026-11-30 (Clarifications → Reopen). This version replaces it.

## Purpose

An item has its own id and no link to `finish_goods` or `raw_materials`. The user enters every FG and RM again as an item, so the old FG and RM records have no relation to items when the item master is finished (user, 2026-11-30). Item stock follows the same rule. It has its own storage and its own ledger, and it starts empty. It has no link to `fg_stocks`, `rm_stocks`, or `stock_movements` of the old records, no old code, no pair rule, and no SKU map.

Stock enters item stock only through item flows and the user's manual input: adjust, the opening-balance import "Saldo Awal", reject, and later transfer and opname on items. The old writers (PO receipt, QC, old transfer, old opname, outlet, integration) keep writing the old stock until their own slices move to items. Item stock on staging does not move with them (BR39). Production is not affected: it receives the item master only after the last slice (`docs/modules/item/README.md:179`, `:210`), and the user enters stock fresh then.

The user chose "recipe first, stock discovery in parallel" (S3a on `feature/item-recipe`). RM Recommendation on items (S3b) needs item stock; S3b reads it in its own slice.

## Slices

Tier: Full. The change adds a module surface under `warehouse`, new tables and a ledger, a new contract in `@erp/shared` used by both apps, an import pipeline, stock and data integrity, and cross-module behavior (`docs/ai-development-flow.md` §2).

The user chose "S7-0 + S7a + S7b" at the Ready stop (2026-11-30) and then reopened the model. Round 4 added the import "Saldo Awal" as a new part, S7d (user, round 4, Q1). The cut below replaces the earlier ones. One requirement document serves all parts. A row of S7c carries "S7c" in its status or "Covered by" column, and a row of S7d carries "S7d".

S7-0 (the helper that moves the old stock SQL behind `lib/stock-ledger.ts`, S0.2 of slices-todo) is dropped. It existed so that an item layer could address the old stock tables. Item stock does not touch them now, and the old files stay unchanged. The old Warehouse code changes in three places only: the role check also looks at item stock (BR18), Clean Trash of Warehouses keeps a Warehouse with item stock history (BR48), and the slug `item-stock` is reserved. The old stock files do not change.

| Part | Scope | Needs | Rows |
|---|---|---|---|
| S7a | Item stock storage and ledger (post, read by month, lock by item), the two screens with "Daftar" and "Ringkasan" and their CSV and Print PDF, the stock tab of Detail Gudang, adjust (side panel), the permission keys and the grant, the menu, the role lock, the delete guard of items and of Warehouses (Clean Trash of Warehouses) | nothing | BR1–BR7, BR9, BR10, BR14, BR18–BR24, BR26, BR27, BR30, BR32, BR33, BR35, BR36, BR38–BR40, BR48; AC1–AC8, AC10, AC16, AC18–AC25, AC27, AC36, AC37, AC39, AC41 (adjust), AC49–AC55, AC59–AC63, AC78–AC83; AB1–AB4, AB6, AB8, AB10, AB13–AB15, AB20 |
| S7b | FG reject: the reject side panel, the pages "Riwayat Reject" and the reject document, the condition documents that hold the item | S7a | BR15, BR31 (condition document), BR37; AC17, AC41 (reject), AC56–AC58 |
| S7d | The import "Saldo Awal" per item type and Warehouse: the wizard page (4 steps), the template, preview with row errors, execute in a worker, result. Re-checked on the live model (2026-12-02, "Clarifications → Session 2026-12-02") | S7a, item stock live (merged into `staging`, #652) | BR41–BR47; AC64–AC77, AC84–AC89; AB16–AB19 |
| S7c (later) | Transfer, opname, and carry on items: the in-transit Warehouse, the freeze of a Warehouse during an opname, the item picker, the opname list. A small discovery runs first | S7a (S7b and S7d are not needed) | BR8, BR11, BR12, BR13, BR31 (transfer, opname); AC9, AC12–AC15, AC33, AC34; AB5, AB9 |

Order: S7a, then S7b and S7d (separate folders, two worktrees), and S7c later. This job holds S7a, S7b, and S7d. BR16 (QC), BR17 (outlet and integration), and the readers of S3b, S8, S10 move in their own slices and are in no part. Production gets nothing before the last slice (BR22).

## Follow-ups

Two planned follow-ups. They are not non-goals: each gets its own discovery before its slice.

1. **Item stock in outlets.** The user: "Sebenernya Outlet ini nanti juga ada hubungannya tapi sekarang skip dulu" (round 4, Q2). Item stock has Warehouses only now (BR1). The follow-up decides how an outlet holds item stock and how it relates to POS and the integration API: the outlet stock view and the Integration API read (S10, S11), the integration stock documents (`integration/stock-document/stock-document.service.ts:200`, FG GOOD may go negative there), the "outlet managed by an integration client" refusal of the old adjust and reject (`stock-ledger.ts:77-103`), and the 33 outlets of the development data.
2. **Stock opname on items (S7c, with transfer and carry).** The user: "kita bahas nanti" for opname (Ready stop), and "kasih catatan juga seperti opname bahwa follow up terkait stock outlet dan stock opname" (round 4, Q2). The follow-up covers the item opname document, the list rule of BR13, the freeze of a Warehouse (BR8), the in-transit Warehouse and the carry job (BR11), and the transfer documents (BR12). The first balance no longer depends on it: the import "Saldo Awal" (S7d) enters it.

## Problem and impact

- **Problem.** The item master (S1, S1b, S2, S2B) has no stock. RM Recommendation (S3b), PO and QC (S4), transfer, and opname cannot move to items without it. The old stock is keyed by `fg_id` and `rm_id`, and the user will not carry it over: items are entered again, and the old FG and RM go away.
- **Who has it.** Warehouse staff and heads (count, transfer, adjust), Inventory Control, planners (RM Recommendation, Forecast), Purchase and QC staff, and the editors who maintain items.
- **Outcome.** The Warehouse staff can adjust and reject the stock of any item at any Warehouse, read it by month, and export it. The stock is one number per item, location, condition, and month, in storage that belongs to items only. Later slices post to the same storage when they move.
- **Success signal.** An editor creates an item, adjusts its stock in two Warehouses, and sees the Daftar, the Ringkasan, and the Detail Gudang tab show the same numbers. A CSV and a Print PDF of both tabs match the screen. The old stock tests pass without a change (AC23), and an old stock write never changes an item balance (AC22).
- **Non-goals.** A link, a map, a sum, or a copy between item stock and the old stock (BR21, BR39). An old code on items (the user rejected it). Release to production before the last slice (BR22). Stock valuation or cost: the old stock tables have no cost column (`schema.prisma:1393-1435`). Outlet stock for now (planned follow-up 1, user round 4, Q2). Organization or tenant isolation (AGENTS.md → Open decisions). General items ("Barang Umum", item README Clarifications 2026-11-26). QC, PO, outlet, integration, and forecast paths (round 1, Q4).
- **Affected modules and data.** In S7a, S7b, and S7d: `warehouse` (new item stock, the opening-balance import, the role check of a Warehouse), `item` (the delete guard of items, the retention job), the permission registry and roles (new keys), the sidebar. New tables for item stock. Later: `purchase`, `qc`, `forecast`, `outlet`, `integration`, and S7c.

### Weak points of the request

1. **Two stocks exist side by side until the last slice.** The old writers keep posting to the old stock. Item stock on staging is manual input and test data until each writer moves. S3b, which reads item stock, sees only what the user entered until S4 moves PO and QC. The user accepts this (reopen). [Certain]
2. **The first balance needs a path.** The fresh start empties item stock. The dev master has 374 FG and 451 RM, and about 1,122 item and Warehouse pairs hold a balance in 2026-11 (141 to 285 items in each of six Warehouses). An adjust per pair is a lot of manual work. The user chose an opening-balance CSV import per Warehouse (S7d, round 4, Q1). [Certain, development data]
3. **The S1 docs still name the SKU as the mapping key.** `docs/modules/item/README.md` (BR3, T6, A6) and `slices-todo.md` say SKU = old FG code or RM barcode, "the later mapping key". The user dropped that idea on 2026-11-30. Those files are not changed here; this is an open item for ARC and the plan. [Certain]
4. **Outlets.** The old FG adjust and reject accept an outlet, and 33 outlets exist in the dev data. The user skipped outlets for now: item stock has Warehouses only (BR1). The relation of outlet stock to POS and integration (S10, S11) is a planned follow-up (Follow-ups). [Certain]
5. **The data is from the development database.** It holds no transfer, no opname document, and no HOLD or REJECT stock. Production volume is unknown, and the user enters it fresh. [Certain]
6. **The research has limits.** The sources are vendor documents and practitioner posts, read as search result summaries. No source says that mainstream ERP stores one balance row per month. The monthly rows are a local choice (user decision, 2026-11-13). [Guessing]

### Weak points of S7d on the live model (2026-12-02)

The S7d rows predate [item stock live](../item-stock-live/README.md) (PR #652, `d178e31a6`). Each point below has its evidence. Paths are in this worktree. Scratch copy: `/tmp/item-stock-s7d/weak-points.md`.

1. **S7d-1: a retry counts earlier rows as skipped.** `flow.md:205` runs the BR43 query before the key lookup. After a committed chunk, the retry finds the movements of the first attempt as "item has stock". The result would show them as skipped, not posted. BR43 and AC70 now say "counts as posted". `ARC` fixes the order. [Certain]
2. **S7d-2: one request hash per ledger call.** The design stores a hash of `(item_id, qty)` per row (`flow.md:206`, `api.md:121`). The ledger takes one `request_hash` per call (`item-stock-ledger.ts:30`, compared at `:228`, written at `:366`). A chunk of 500 rows cannot carry 500 hashes. `ARC` picks one hash per import. [Certain]
3. **S7d-3: a dead month field.** The preview response and the stored preview carry `period_month` (`api.md:107`, `flow.md:177`, `:203`). The live model removes it (item stock live `flow.md:124-125`). BR46 now forbids it. [Certain]
4. **S7d-4: one term, three meanings.** The reason "Saldo awal", the Kartu Stok line "Saldo awal", and the Ringkasan column "Saldo Awal" (item stock live `ui.md:47`, `:50`, `:51`). A22 renames the reason (user answer). [Certain]
5. **S7d-5: the opening shows as "Masuk".** The import posts at the posting time (ADR 0023 decision 3). The month of the import shows the stock as "Masuk", and a past month shows 0 (AC84). A user who loads stock "as of 30 November" gets no November balance. A21 records this. A back-dated opening needs a period lock first (ADR 0023 decision 3). [Certain]
6. **S7d-6: Ringkasan nets per posting group and item.** The import uses one posting group for all rows (item stock live `flow.md:61-63`). No conflict: each item has one IN in the group, because a repeated SKU is an error (BR42) and the unique key `(posting_group_id, item_id, warehouse_id, stock_condition)` holds (item stock live `flow.md:32-33`). Verified. [Certain]
7. **S7d-7: no AC for the entry point.** The Daftar toolbar passes no `manageData` (`stock-daftar.tsx:50-63`). The "Lainnya" button shows only below `xl` and holds the reload (`list-report-toolbar.tsx:131-133`, parent `ui.md:417`). The slot for the import link exists (`list-report-toolbar.tsx:145-150`, used at `item-list-screen.tsx:248`). AC85 covers it. [Certain]
8. **S7d-8: the template has no cap and no rate limit.** `api.md:40` lists no 429. The issuance template has `limitReports` (`issuance/import/import.route.ts:25`). A template with more than 10,000 live items cannot be imported whole (BR46). A20 and AC87 cover it. [Likely]
9. **S7d-9: header strictness.** BR41 said "exact, upper case". The issuance import trims and compares in upper case (`issuance/import/import.schema.ts:51`). A19 follows the issuance import. [Likely]
10. **S7d-10: a trashed item fails a whole chunk.** The ledger throws `STOCK_ITEM_NOT_FOUND` for one trashed or other-type item (`item-stock-ledger.ts:190-206`). Only `flow.md:205` handles it, in design. BR42 and AC86 now state the rule. [Certain]
11. **S7d-11: the ledger does not check the Warehouse role.** It checks a missing or trashed Warehouse only (`item-stock-ledger.ts:192-201`). Adjust checks STANDARD in the service (`stock.service.ts:424-425`). The worker must do the same (BR45). [Certain]
12. **S7d-12: S7c freeze.** The S7c freeze check will sit in `postItemStockEntries` and refuse a whole chunk (item stock live `flow.md:123`). BR45 already says "from S7c". Note for S7c only. [Likely]
13. **S7d-13: the status poll has no limit set.** `api.md:155` names reads (60 per minute) and import preview and execute (10 per minute). A poll of one request per second reaches 60 per minute. BR47 says the poll must stay under its limit. `ARC` sets it. [Likely]
14. **S7d-14: QTY text format.** Indonesian spreadsheets write "2,5" and "1.000" (AC67 had no case for them). The user chose the dot and the comma as the decimal separator (A23). "1.000" and "1,000" must never read as 1 or 1000, so BR42 checks the raw text. AC88 covers them. [Certain, user answer]
17. **S7d-17: an unquoted comma decimal breaks the file (resolved by the user answer A24: the file may use a semicolon delimiter).** `ParseCSV` refuses a record with more cells than the header (`apps/api/src/lib/csv.ts:9-12`; SA ran it: `B,2,5` throws `CSV_RECORD_INCONSISTENT_FIELDS_LENGTH`, `A,"2,5"` parses). The item import maps it to 400 "Format CSV tidak valid" (`item/import/import.service.ts:46-48`). The answer is safe (no silent wrong value) but the whole file fails. The help text of step 1 and AC88 cover it. The delimiter detection (header line, BR46) is new work: `ParseCSV` has a fixed comma delimiter, so `ARC` decides where it lives (S7d-18). [Certain]
18. **S7d-18: where the delimiter is detected.** `ParseCSV(buffer, onRecord)` has no delimiter option (`apps/api/src/lib/csv.ts:6-12`). Other imports call it with the comma. Either `ParseCSV` gets an optional `delimiter` argument (a shared lib change that the other imports ignore), or the import service reads the first line and passes the delimiter. For `ARC`. [Certain]
15. **S7d-15: AC64 quoted "374 live FG items".** The number came from the old master. The development database has no item rows (orchestrator brief; this worktree has no `apps/api/.env`, so SA did not query it). AC64 now names its items in the Given. [Likely]
16. **S7d-16: no conflict found.** The write key depends on the read key (`permission-dependencies.ts:127`), so the Warehouse lookup (`read`, `stock.route.ts:60`) works for the import page. The Redis lock level 0 and the Warehouse and item locks are unchanged by the live model (item stock live `flow.md:35-40`). [Certain]

## Codebase findings

Discovery on `feature/item-stock` at `a3a895b09` (staging), 2026-11-30, reopened the same day. `codegraph init` ran in this worktree.

The tables and the ledger below are the OLD stock. Item stock does not use them. They are the model that the new storage copies in behavior (L327), and the writers and readers that stay on the old stock until their slice moves.

### Exists: the stock tables

- `FGStock` (`fg_stocks`): `fg_id`, `location_id`, `stock_condition`, `period_month`, `qty Int`, `qty_before`. Unique `(fg_id, location_id, stock_condition, period_month)`. The relation to `finish_goods` is `onDelete: Cascade` (`schema.prisma:1393-1413`, Cascade at `:1405`).
- `RMStock` (`rm_stocks`): the same, with `qty Decimal(18,2)` and `onDelete: Cascade` (`schema.prisma:1415-1435`).
- `StockMovement` (`stock_movements`): `entity_type` (FG or RM), `entity_id` (no FK), `location_id`, `period_month`, `type` (IN, OUT, CORRECTION), `qty`, `qty_before`, `qty_after`, `reason`, `posting_group_id`, `idempotency_scope`, `idempotency_key`, `created_by` (`schema.prisma:1437-1477`).
- `StockConditionDocument`: `entity_type`, `entity_id` (no FK), from and to condition, reversal link (`schema.prisma:1479-1522`).
- `StockOpnameItem`: `entity_type`, `entity_id` (no FK), `system_qty`, `counted_qty` (`schema.prisma:3719-3739`).
- `StockTransferItem`: `rm_id` or `fg_id`, exactly one (CHECK `stock_transfer_items_entity_check`), counters per line (`schema.prisma:1597-1627`). Both columns are foreign keys with `Restrict`.
- `Warehouse`: `type` list (FINISH_GOODS, RAW_MATERIAL), `stock_role` (STANDARD, QC_INCOMING, IN_TRANSIT) (`schema.prisma:826-872`). A location can also be an outlet (`stock-ledger.ts:90-103`).
- CHECK constraints (read from the development database; `schema.prisma` does not show them, L261): `fg_stocks_condition_check` (no HOLD), `fg_stocks_qty_nonnegative_check` (negative only for GOOD), `rm_stocks_qty_nonnegative_check`, `stock_movements_fg_condition_check`, `stock_condition_documents_fg_condition_check` and `_fg_qty_integer_check`, `stock_opname_items_system_qty_check` and `_counted_qty_check` (FG whole, RM 2 decimals), `stock_transfer_items_condition_check` (no HOLD), `warehouses_in_transit_type_check`, `warehouses_qc_incoming_type_check`.
- Triggers on these tables: none, except the pair triggers `fg_rm_pair_invariant_fg` and `_rm` on `finish_goods` and `raw_materials` (S5).
- Item model: `Item` has `type`, `sku`, `unit_id`, `plan_purchase` (FG only), `min_stock` (RM only). It has no stock relation (`schema.prisma:3773-3813`). Item stock adds its own relation to `items` (BR21). `Item` issuance uses a `Restrict` FK, so an item with issuance cannot be deleted (`item-trash.shared.ts:66`).

### Exists: the ledger (`apps/api/src/lib/stock-ledger.ts`)

- `postStockEntries` posts signed deltas in the caller's transaction. It opens a month without a row at the latest earlier balance and moves every later month by the same delta (`:262-332`).
- It refuses a balance below 0 in the current and every later month. FG GOOD may go negative only when the caller passes `negativeBalance: "allow"` (`:140-146`).
- FG refuses HOLD (`:123-125`). FG allows 0 decimals and RM allows 2 (`:128-130`). FG balance stays in 32-bit range (`:135-143`).
- `assertWarehouseNotFrozen` refuses every posting to a Warehouse with an active opname, except the opname's own (`:187-207`).
- Lock order: domain locks, Warehouse `FOR SHARE`, item parent row `FOR UPDATE`, balance rows (`:55-67`). `TABLES` maps FG and RM to `fg_stocks` + `finish_goods` and `rm_stocks` + `raw_materials` (`:48-51`).
- `openStockPeriods` opens GOOD month rows without a movement (`:341-376`).

### Writers (module → path:line → what it does to stock)

Through `postStockEntries` (19 call sites, 9 files). The column "Slice" names the slice that builds the same business action for items. The old path itself stays on the old stock and does not change (BR30, BR39); "S4", "S10", and "S11" are the slices of the modules that move on their own.

| Module | Path:line | What it does | Slice |
|---|---|---|---|
| inventory FG | `inventory/fg/stock/stock.service.ts:537` | Manual adjust of FG GOOD at a FINISH_GOODS Warehouse or an outlet (type check `:227`, `:498`) | S7a |
| inventory FG | `inventory/fg/stock/reject/reject.service.ts:265`, `:327` | Reject (GOOD to REJECT) and its reversal, with a condition document | S7b |
| inventory RM | `inventory/rm/stock/stock.service.ts:523` | Manual adjust of RM GOOD at a RAW_MATERIAL Warehouse (type check `:243`, `:501`) | S7a |
| warehouse transfer | `warehouse/transfer/internal/transfer.shared.ts:552` | Send (source out, "Dalam Perjalanan" in), receive, return, loss. Type rule `:226`, supply route `:259` | S7c |
| warehouse opname | `warehouse/stock-opname/decision/decision.service.ts:61` | Posts the count difference of one Warehouse | S7c |
| qc incoming | `qc/incoming/incoming.service.ts:828` | Receive: PO quantity to HOLD at the QC Warehouse | S4 |
| qc incoming | `incoming.service.ts:1109`, `:1170`, `:1320`, `:1412`, `:1504` | Count posting, receive and count corrections, quality decision (HOLD to GOOD or REJECT) | S4 |
| qc issue | `qc/issue/issue.service.ts:389`, `:476`, `:565`, `:624` | Goods Issue, loan return and settlement, and their reversals | S4 |
| qc handover | `qc/handover/handover.service.ts:727`, `:806` | Receive and reverse. An FG destination posts the paired FG of the lot RM (`internal/fg-pair.shared.ts:11-49`) | S4 |
| integration | `integration/stock-document/stock-document.service.ts:200` | POS stock documents for FG at outlets; negative GOOD allowed | S11 |

Direct writes without the ledger (2 files):

| Module | Path:line | What it does | Slice |
|---|---|---|---|
| purchase receipt | `purchase/po/receipt/receipt.service.ts:412-436`, `:454` | Reversal of an old receipt writes `rm_stocks` and a CORRECTION movement. A new receipt is refused (`:193-206`, QC Incoming is required) | S4 |
| warehouse transfer | `warehouse/transfer/carry/carry.service.ts:61-75`, `:110-125` | Daily job: copies the open "Dalam Perjalanan" balance into the new month; writes no movement | S7c |

Seed and benchmark scripts also write stock (`apps/api/prisma/seed.ts`, `apps/api/scripts/benchmark/*`). The FG and RM stock CSV import is removed (commit `79ae8a3cc`); only opname sets a balance now.

### Readers (module → path:line → what it reads)

| Module | Path:line | What it reads | Slice |
|---|---|---|---|
| forecast | `forecast/internal/forecast.stock.shared.ts:11-29` | FG GOOD stock of the exact month, all locations | S8 |
| forecast | `forecast.stock.shared.ts:37-57`, `:64-93`, `:99-116`, `:125-157` | RM operational stock (GOOD outside QC_INCOMING), last stock, "Di QC", Kertas Tester lots | S3b |
| forecast | `forecast/internal/forecast.mutation.shared.ts:529` | FG stock per month for "needs production" | S8 |
| forecast RM | `forecast/rm/internal/rm-planning.scope.shared.ts:48` | RM stock for the buffered need | S3b |
| forecast RM | `forecast/rm/internal/rm-planning.paired-stock.shared.ts:44-57` | Paired FG stock added to RM planning stock (F1–F3) | S3b |
| outlet | `outlet/stock/stock.service.ts:68`, `:139` | FG stock per outlet | S10 |
| integration | `integration/outlet-stock/outlet-stock.service.ts:41`, `:55`, `:86` | FG stock per outlet by FG code | S11 |
| warehouse | `warehouse/stock/stock.service.ts:31-37` | Stock tab of a Warehouse, FG and RM | S7a |
| warehouse | `warehouse/transfer/transfer.service.ts:176-199` | Stock picker of a transfer | S7c |
| warehouse | `warehouse/stock-opname/count/count.service.ts:44-71` | Opname snapshot: every live FG or RM of the Warehouse type | S7c |
| warehouse | `warehouse/warehouse.service.ts:84-100` | Role change check: any stock row or movement locks the role | S7a |
| inventory | `inventory/fg/stock/stock.service.ts:75`, `:251`, `:294`, `:393`; `inventory/rm/stock/stock.service.ts:197`, `:262`, `:306`, `:398` | FG and RM stock lists and summaries (the stock screens) | old screens stay (BR30) |
| inventory | `inventory/fg/fg.service.ts:741-753` | Clean Trash skips an FG with a movement | S7a (the item delete guard copies it, BR19) |
| purchase | `purchase/po/receipt/receipt.service.ts:309-319` | Reversal reads the balance | S4 |

No stock table read: `warehouse/my-tasks` (counts transfers and opnames only), `qc/internal/qc.shared.ts`, `qc/incoming/internal/incoming-arrival.shared.ts` (they import `lockStockWarehouse` only). The web app has about 200 files that mention stock; the main ones are `features/inventory/{fg,rm}/stock`, `features/warehouse/{stock,transfer,stock-opname}`, `features/outlet/stock`, and `features/forecast/rm`.

### Exists: screens, menu, list mode

- The old stock screens are `/inventory/fg/stock`, `/inventory/fg/stock/summary`, `/inventory/rm/stock`, and `/inventory/rm/stock/summary`. The menu names are "Stok FG", "Summary Stok FG", "Stok RM", and "Summary Stok RM" under the groups "Finish Goods" and "Bahan Baku (RM)" (`sidebar.config.ts:395-436`).
- The lists use `DataTable` with a `page` search value, so they are paged (`inventory/fg/stock/components/index.tsx:161`, `inventory/rm/stock/components/index.tsx:132`, `warehouse/stock/components/stock-section.tsx:162`).
- The menu group "Gudang" holds "Daftar Gudang", "Transfer Stok", and "Stock Opname" (`sidebar.config.ts:129-152`). The new menu entries of this module go there.
- A static route under `/warehouse` needs an exclusion in the active-menu rule (`sidebar.config.ts:681-683`, L060): `item-stock` joins `transfer` and `stock-opname`.
- Exists: the old FG and RM stock screens, their keys (`inventory:fg-stock:*`, `inventory:rm-stock:*`), and their dependencies stay valid (`permission-dependencies.ts:57-68`, `permission-levels.ts:80-91`).


### Old behaviors that item stock repeats (L327)

Each old behavior from the code below becomes a rule (BR) in item stock, moves to a later slice, or is a non-goal.

- The exact-month rule: every stock read uses the rows of its own month. The warehouse counts at the start of every month (user decision 2026-11-13; `docs/modules/inventory/rm-stock/README.md` Purpose, BR1, BR9, BR10). → BR7.
- The ledger: one posting function, signed delta, a movement row with qty before and after, month opening at the latest earlier balance, no balance below 0 in the current and later months, idempotency keys (`stock-ledger.ts:262-332`, `:380-434`). → BR4, BR5, BR6, BR9.
- Quantities: FG whole numbers, RM two decimals (`stock-ledger.ts:128-130`; opname item CHECKs). → BR3 (the FG rule is the user's, round 1, Q3).
- Manual adjust: GOOD IN or OUT, one step, no approval, within the current month and the 6 months before it, a QC Warehouse refused (opname README → Codebase findings; `fg/stock/stock.service.ts:227`, `:498`; `rm/stock/stock.service.ts:243`, `:501`). → BR14.
- FG reject: GOOD to REJECT with a condition document, one reversal, attachments (`reject.service.ts:265`, `:327`; `reject.route.ts:33-65`). → BR15, BR37.
- A Warehouse role cannot change after any stock row or movement exists (`warehouse.service.ts:84-100`). → BR18.
- A trashed FG or RM with a movement is not cleaned (`fg.service.ts:741-753`); the item issuance Restrict FK blocks the delete of an item (`item-trash.shared.ts:66`). → BR19.
- The old stock lists hide a trashed item (`warehouse/stock/stock.service.ts:31-37`). → BR40.
- The old FG list shows every FG, with or without stock (`inventory/fg/stock/stock.service.ts:236-290`). → BR35.
- In-transit stock, the carry job, the opname freeze, the transfer rules, and the opname list (ADR 0009, `transfer.shared.ts`, `count.service.ts`). → S7c (BR8, BR11, BR12, BR13).
- PO receipt, QC, handover, outlet, integration, and forecast posting and reading. → their own slices (BR16, BR17, BR20).
- The stock CSV import was removed because it set a balance with no count document and no second check (commit `79ae8a3cc`; opname README → Problem and impact). → BR43 (S7d): the opening-balance import refuses a row when the item already has stock at the Warehouse.

### Not found

- No item stock table, no item reference in any stock table, and no item in the ledger (`TABLES`, `stock-ledger.ts:48-51`). Item stock starts as new code and new tables.
- No ADR for a stock ledger. ADR 0009 covers in-transit stock only.
- No path to enter stock for an item. Items have no stock screen.
- No count of production rows. The user owns the production database and its deploys; production starts fresh (reopen).

### Data (development database `flamboyan`, read-only, 2026-11-30; not production)

The numbers show scale only. Item stock starts empty and does not read them.

- The old master: 374 live FG and 451 live RM. The fresh item master will differ. The development database has no `items` table.
- Balances in 2026-11 (GOOD rows, items with a nonzero balance per Warehouse): `gfg-bali` FG 141, `gfg-bdg` FG 138, `gfg-cbb` FG 185, `gfg-sby` FG 161, `grm-kdn` RM 212, `grm-prd` RM 285. The total is 1,122 item and Warehouse pairs. A fresh start with a manual adjust per pair is this many entries.
- Warehouses: 4 FG, 2 RM with stock, `gudang-qc` (QC_INCOMING), `dalam-perjalanan` (IN_TRANSIT), and 33 outlets that hold no stock rows in development. The screens list only live STANDARD Warehouses.
- The old stock moved with the monthly count: 2,984 movements since 2026-10-08, named "Stock Opname ..." (2,637) and "adjust so" (346). The opname feature replaced the CSV import (opname README).
- Tests: 85 API test files reference the old stock tables. They stay unchanged (AC23).

### Practice

Each source below was read as a search result summary on 2026-11-30. No page was read in full. Treat each as a pointer.

- Practice: SAP loads opening stock as the migration object "Material inventory balance", by plant, storage location, and batch. The migration cockpit can simulate the load first. Source: SAP Community, "How to load material inventory balance with SAP S/4HANA data migration cockpit", <https://blogs.sap.com/2020/10/08/how-to-load-material-inventory-balance-with-sap-s-4hana-data-migration-cockpit/>.
- Practice: Odoo sets initial stock with an inventory adjustment per stock location. Validation creates the stock moves. A community answer exports the lines to CSV, edits the counted quantities, imports them, and validates. Source: Odoo 13.0 documentation, "Set your Initial Stock", <https://www.odoo.com/documentation/13.0/applications/inventory_and_mrp/inventory/overview/process/initial_stock.html> (version 13.0; menu names differ in newer versions).
- Practice: Business Central posts opening inventory as positive adjustments in the item journal, with the location. The cutover date is set first. Source: Microsoft Learn, "Create journal opening balances", <https://learn.microsoft.com/en-us/training/modules/migrate-data-dynamics-365-business-central/4a-opening-balances>.
- Practice: ERPNext posts opening stock through Stock Reconciliation. The ledger entry stores the new balance. Loading stock twice, as a document and as an opening journal, counts it twice. Sources: ERPNext documentation, "Opening Stock", <https://docs.frappe.io/erpnext/user/manual/en/stock/opening-stock>; "Accounting migration overview", <https://docs.frappe.io/erpnext/accounting-migration-overview>.
- Practice: a perpetual system records every movement and compares the book balance with the physical count. Counts still find shrinkage. Source: AccountingTools, "The difference between the periodic and perpetual inventory systems", <https://www.accountingtools.com/articles/what-is-the-difference-between-the-periodic-and-perpetual-in.html>.
- Practice: replace a legacy part with a new one beside it, move callers one by one, then remove the old part. Source: Martin Fowler, "Strangler Fig Application", <https://martinfowler.com/bliki/StranglerFigApplication.html> (a known reference; cited in `docs/modules/item/README.md:43`, not re-read in this session). The fresh item master with its own stock follows it: the old stock stays until each module moves.
- Practice: a product with stock moves cannot be deleted; the system advises to archive it. Source: Odoo forum, "Unable to delete product due to stock move constraints", <https://www.odoo.com/forum/help-1/unable-to-delete-product-due-to-stock-move-constraints-in-odoo-281285> (search result summary; cited in `docs/modules/item/issuance/README.md:49`). → BR19.
- Practice: one balance row per item, location, and month. [Guessing] No source found. ERPNext keeps a running "quantity after transaction" per ledger entry. The monthly rows follow the user decision of 2026-11-13.

The four opening-stock sources agree on the shape: the first stock is a posted document or a counted adjustment per location, never a silent overwrite of a balance. S7d (BR41–BR47) follows this.

### Effect of "any item in any warehouse" on the new storage

The user answered that any item type may hold stock in any warehouse (round 2, Q3). Item stock has no per-type table, so most old checks have no counterpart.

| Check | Old path | Item stock |
|---|---|---|
| Adjust: Warehouse type must match the item type | `fg/stock/stock.service.ts:227`, `:498`; `rm/stock/stock.service.ts:243`, `:501` | No type check. Any live STANDARD Warehouse. The QC Warehouse and the system "Dalam Perjalanan" Warehouse are refused (BR14) |
| FG reject: FINISH_GOODS Warehouse | `reject.service.ts:102`, `:111-113` | Any live Warehouse except the QC Warehouse (BR15) |
| Stock tab refuses an item type that the Warehouse type does not hold | `warehouse/stock/stock.service.ts:75-80` | The tab shows both item types in every Warehouse (BR33) |
| Transfer: Warehouse type must match the document type, and one item type per document | `transfer.shared.ts:226`, `:248-252`; transfer README BR1, BR3 | S7c: the Warehouse type no longer has to match; one item type per document stays (round 3, Q3). `StockTransfer.entity_type` stays for old documents; the new document holds its own type |
| Opname lists every live item of the Warehouse type | `count.service.ts:47`, `:61` | S7c: the items of the Warehouse type plus any other item with a nonzero balance (round 3, Q2) |
| QC and handover destination by Warehouse type | `lib/warehouse-destination.ts:10-13`; `incoming.service.ts:419-422`; `handover.service.ts:274-281` | Unchanged in this slice (S4). Note for S4 |
| CHECKs of the old tables (no HOLD for FG, FG whole numbers) | development database | Stay on the old tables. The new tables get their own checks (ARC): FG items whole numbers, never a balance below 0 |
| CHECK or trigger that ties a stock row to a Warehouse type | the 22 CHECKs and 2 triggers of the old tables | None found; the new tables add none |
| Warehouse type jobs (outlet supply, QC rule, list filters) | `outlet-supply.service.ts:64`; `outlet.service.ts:93`; `integration/warehouse/warehouse.service.ts:57`; `warehouse.service.ts:249` | Unchanged (BR32) |
| Warehouse role lock | `warehouse.service.ts:84-100` | The check also looks at item stock (BR18) |

### Recommendation

Build item stock as new tables and new ledger code that repeat the behavior of the old ledger (the BR list above) and read nothing from the old stock. Leave every old stock file unchanged, except the role check of a Warehouse (BR18). Reasons: the user starts the item master fresh and drops the old records; an unchanged old stock keeps production safe (BR22); and the old ledger code has no item parameter, so a copy of its algorithm is cheaper than a shared layer (ARC decides whether to share code).

The first stock (user, round 4, Q1): an opening-balance CSV import "Saldo Awal" per Warehouse (S7d). It posts IN through the item ledger, never overwrites a balance, and refuses an item that already has stock at the Warehouse (BR43). The four opening-stock sources use a posted document or a counted adjustment; the repo removed the old direct balance import for lack of a second check. Adjust (S7a) stays for single corrections.

Outlets (user, round 4, Q2): Warehouses only for now. Outlet stock and the stock opname on items are planned follow-ups (Follow-ups).

## Actors and permissions

Keys follow the module `warehouse` (round 1, Q2) and the names accepted in round 3, Q4 (A3). The grant is a data migration: each role that holds an old key gets the matching new key at the same action, as item README BR15 did.

| Actor | Can | Permission key | Level | Scope (S05) | Status |
|---|---|---|---|---|---|
| Inventory user | Read FG item stock (Daftar, Ringkasan, reports) | `warehouse:item-stock:fg:read` (old `inventory:fg-stock:read`) | view | all Warehouses | decided |
| Inventory user | Adjust FG item stock, import "Saldo Awal" of FG items | `warehouse:item-stock:fg:write` (old `inventory:fg-stock:write`) | manage | all Warehouses | decided; import accepted answer A15 |
| Inventory user | Reject FG item stock and reverse it | `warehouse:item-stock:fg:reject`, `warehouse:item-stock:fg:reverse-reject` | full | all Warehouses | decided |
| Inventory user | Read RM item stock (Daftar, Ringkasan, reports) | `warehouse:item-stock:rm:read` (old `inventory:rm-stock:read`) | view | all Warehouses | decided |
| Inventory user | Adjust RM item stock, import "Saldo Awal" of RM items | `warehouse:item-stock:rm:write` (old `inventory:rm-stock:write`) | manage | all Warehouses | decided; import accepted answer A15 |
| Warehouse staff | Read stock of a Warehouse (the tab, now items) | `warehouse:stock:read` with `warehouse:read:<slug>` scope (ADR 0008) | view | own Warehouse or all | exists |
| Warehouse staff and head | Transfer stock, count stock (S7c) | `warehouse:transfer:*`, `warehouse:opname:*` | per key | per Warehouse | exists |
| Outlet user, integration client, forecast user, QC staff | Keep their keys and paths | `outlet:stock:read`, `integration:*`, `forecast:*`, `qc:*` | - | unchanged | exists |

Dependencies as the old keys: a write or reject key needs the read key of its type (`permission-dependencies.ts:57-68`). The registry, the level table, and the dependency table each need a line per new key (`permission-levels.ts` fails its test without one). The old keys stay valid for the old screens. The reject keys exist for FG only, as today.

A system position passes every permission check. Do not use it to show a 403 or a hidden control.

## Scope

In scope (user, 2026-11-30):
- Item stock storage and its ledger: post a signed delta by item, read by month, lock by item.
- Two screens (FG items, RM items), each with "Daftar" and "Ringkasan", and CSV and Print PDF on both tabs (S7a).
- The stock tab of Detail Gudang, now showing items (S7a).
- Adjust, as a side panel (S7a).
- The role lock, the delete guard of items, the retention job skip, and the delete guard of Warehouses (S7a).
- FG reject with its two pages (S7b).
- The opening-balance import "Saldo Awal" per item type and Warehouse, with its wizard (S7d).
- Transfer, opname, and carry on items (S7c, later, with its own small discovery; Follow-ups).

Out of scope:
- Any link, map, sum, or copy between item stock and the old stock, and any old code on items.
- Release to production before the last slice (BR22).
- Changes to the old stock screens, keys, writers, and readers (BR30). The Warehouse code changes only for BR18 and BR48.
- QC incoming, issue, handover, and the PO receipt reversal (S4); outlet and integration (S10, S11); forecast and RM Recommendation readers (S3b, S8). They move in their own slices (BR26).
- Outlets as item stock locations (planned follow-up 1, user round 4, Q2).
- Stock valuation and cost.
- A change of the exact-month rule (user decision 2026-11-13; ARC may still pick the row structure).

## Business rules

Rows carry an old behavior of the code (L327) unless the status says "decided" or "pending". Removed rows are listed after the table.

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | Item stock is kept per item, location, and condition: one live balance with no month key. A location is a Warehouse. Outlets are not item stock locations for now (planned follow-up 1). | [item stock live](../item-stock-live/README.md) BR1; old model (`schema.prisma:1393-1435`); rm-stock README BR1; user, reopen 2026-11-30 | DB unique key | changed by item-stock-live (2026-12-01); outlets skipped (user round 4, Q2) |
| BR2 | The conditions are GOOD, HOLD, and REJECT. Adjust writes GOOD. Reject moves GOOD to REJECT. Only QC writes HOLD (S4), so no item holds HOLD before S4. Any item type may hold any condition. | old CHECKs (old tables); QC README; S4 | service | decided |
| BR3 | The quantity of an FG item is a whole number. The quantity of an RM item has at most 2 decimals. | user round 1, Q3 (precision part, kept); `stock-ledger.ts:128-130` | service + CHECK | decided |
| BR4 | Every item stock change is one posting through the item ledger: a signed delta, one movement row with qty before and after, a reason, and the actor. No writer sets a balance directly. | `stock-ledger.ts:270-332`; opname README | service | carried |
| BR5 | A posting never makes a balance negative in the current or any later month. This slice has no exception. | `stock-ledger.ts:140-146` | service + CHECK | carried |
| BR6 | A posting changes the one live balance of its key. A past balance is the sum of the signed movements of the key before that point (Asia/Jakarta months). | [item stock live](../item-stock-live/README.md) BR6; `stock-ledger.ts:262-269` | service | changed by item-stock-live (2026-12-01) |
| BR7 | Daftar and the tab "Stok" show the live balance; Ringkasan is a movement report of a month range (Saldo Awal, Masuk, Keluar, Saldo Akhir, Tersedia). No screen shows "Belum SO bulan ini". | [item stock live](../item-stock-live/README.md) BR5, BR7; user, 2026-11-13; rm-stock README BR9, BR10 | read | changed by item-stock-live (2026-12-01) |
| BR8 | A Warehouse with an active item stock opname refuses every other item posting. | `stock-ledger.ts:187-207`; opname README BR9 | service | carried; S7c |
| BR9 | A posting that carries an idempotency key stores it. The same key and payload return the first result. The same key with another payload is refused. | `stock-ledger.ts:380-434` (S11) | DB unique + service | carried |
| BR10 | "Tersedia" is the GOOD balance at Warehouses other than the QC Warehouse. HOLD and REJECT are not available. The Forecast reads this in S3b and S8, not here. | `forecast.stock.shared.ts:31-36` | read | carried |
| BR11 | Item stock between Send and Receive sits in "Dalam Perjalanan" and counts as stock. With the live balance (ADR 0023), no month row and no carry job exist. The item stock opname (S7c) freezes the Warehouse at "Mulai hitung", stores the system quantity and the cut-off time, and posts the difference as movements that name the opname document. | [item stock live](../item-stock-live/README.md) BR11; ADR 0009 decisions 2, 5, 6 | service + job | changed by item-stock-live (2026-12-01); S7c |
| BR12 | A transfer document holds items of one type: FG items only, or RM items only. A truck with both needs two documents. It moves stock between two live STANDARD Warehouses along a "Dipasok dari" route. The Warehouse type does not have to match the document type. | transfer README BR1; `transfer.shared.ts:259`; user round 2, Q3; user round 3, Q3 | service | decided; S7c |
| BR13 | An item stock opname lists the items of the Warehouse type, plus any other item with a nonzero balance there. It snapshots the GOOD balance at "Mulai hitung", counts blind, and posts the difference through the ledger after approval. The surplus of an item with a zero balance, outside the list, is recorded by an adjust IN. | `count.service.ts:44-71`; opname README Purpose; user round 3, Q2 | service | decided; S7c |
| BR14 | Manual adjust posts GOOD IN or OUT for a live item at any live STANDARD Warehouse, at the posting time. It refuses the QC Warehouse and the system "Dalam Perjalanan" Warehouse. The request has no month or date. | [item stock live](../item-stock-live/README.md) BR4; `fg/stock/stock.service.ts:227`, `:498`; `rm/stock/stock.service.ts:243`, `:501`; opname README → Codebase findings; user round 2, Q3 | service | changed by item-stock-live (2026-12-01) |
| BR15 | FG reject moves GOOD to REJECT with a condition document at any live Warehouse except the QC Warehouse. A reversal restores it once. Reject is for FG items only, as today. | `reject.service.ts:102`, `:111-113`, `:265`, `:327`; `schema.prisma:1503` (`reversal_of_id` unique) | service + DB | carried |
| BR16 | A PO receipt goes to HOLD at the QC Warehouse. A quality decision moves HOLD to GOOD or REJECT. A handover moves GOOD to the destination Warehouse. | `incoming.service.ts:828`, `:1504`; `handover.service.ts:727` | service | moves in S4 (user round 1, Q4) |
| BR17 | An integration client posts FG documents at its outlets. The Integration API reads outlet FG stock. | `stock-document.service.ts:200`; item README BR18 | service | moves in S11 |
| BR18 | A Warehouse role cannot change after any stock row or movement exists, including item stock. | `warehouse.service.ts:84-100` | service | carried |
| BR19 | An item with stock history cannot be deleted permanently. Clean Trash skips it. The FK from the item stock rows to the item is Restrict. The retention job of items skips an item with stock history. The reasons that keep an item in Trash share one fixed order, for the refusal of a permanent delete and for the skip count of Clean Trash: issuance, stock, recipe, component (the recipe module BR26 owns the last two). The delete reads the reasons under the Trash row lock, so the 409 `ITEM_HAS_STOCK` comes from that read. The Restrict FK stays as the backstop (`item-trash.shared.ts` `refuseIfReferenced`, `cleanItemTrashIn`). | `fg.service.ts:741-753`; `item-trash.shared.ts`; Odoo practice | service + FK | carried (user round 3, Q4, A5); implemented (S7a, T14) |
| BR20 | The stock tab and the two stock screens read the live balance; Ringkasan and the Kartu Stok read the ledger. The other readers (S3b, S7c, S8) read the live balance when their slice moves. | [item stock live](../item-stock-live/README.md) BR5–BR7, BR16; `forecast.stock.shared.ts`; BR7; user round 1, Q4 | read | changed by item-stock-live (2026-12-01) |
| BR21 | Item stock has its own storage and its own ledger. It has no link to `fg_stocks`, `rm_stocks`, `stock_movements`, `finish_goods`, or `raw_materials`, and no old code, pair rule, sum, or SKU map. The two stocks never meet. | user, reopen 2026-11-30 ("FG dan RM lama sudah tidak ada hubungannya") | design | decided |
| BR22 | The stock slice does not change production behavior. Production keeps the old FG and RM stock until the last slice, then receives the item master with an empty item stock. | item README:179, :210; user, request of 2026-11-30 | release | decided |
| BR23 | Each item stock change writes the activity log. | AGENTS.md → Backend rules | controller | carried |
| BR24 | A user reads the stock of a Warehouse only inside the access scope of the role. | ADR 0008; `docs/product-context.md` (Warehouse access scope) | route + service | carried |
| BR26 | The item ledger offers the functions that later slices call: post by item, read by item and month, lock by item. This slice does not change the code of S3b, S4, S8, S10, and S11. | user round 1, Q4 | lib | decided |
| BR27 | Any item may hold stock at any live STANDARD Warehouse, whatever the Warehouse type. The Warehouse type does not limit the items. | user round 2, Q3 | service | decided |
| BR30 | The old FG and RM stock screens, their keys, and their writers stay live and unchanged. They write the old stock only. Item stock never reads or writes it. | user round 2, Q4; BR21 | route | decided |
| BR31 | An item document (the reject condition document, and in S7c the transfer and the opname) holds the item. It is independent of the old documents. | user round 2, Q4; BR21 | service + DB | decided |
| BR32 | The Warehouse type keeps its other jobs: outlet supply, the QC Warehouse rule, and the list filters. It no longer limits which items a Warehouse holds. | user round 3, Q4, A6; `outlet-supply.service.ts:64`; `warehouses_qc_incoming_type_check` | service | decided |
| BR33 | Item stock has two screens, one for FG items and one for RM items, each with the tabs "Daftar" and "Ringkasan". Both lists are paged with the list window of ADR 0013. Their menu entries "Stok Finish Goods" and "Stok Raw Material" sit in the group "Gudang" beside the old entries (item-stock-live BR20). The stock tab of Detail Gudang shows items of both types. | user round 2, Q5; round 1, Q4; round 3, Q4, A7 | UI | decided |
| BR35 | The item stock lists show every live item of the screen type, also an item with no stock. An item with no stock shows 0. | `inventory/fg/stock/stock.service.ts:236-290` (the old list shows every FG); user, design Q2 (reopened: no old code, so no "Belum dipetakan") | API + UI | decided |
| BR36 | The Daftar tab and the Ringkasan tab each have two direct buttons, "CSV" and "Print PDF". The Daftar report exports the live balance; the Ringkasan report exports the movement report of its range. Each report covers every row that matches the search and the filters, with the visible columns in table order. A report is refused above 50,000 rows. A CSV cell that starts with a formula character is escaped. Each report writes the activity log, needs the read key of the screen type, and has a rate limit. | [item stock live](../item-stock-live/README.md) BR13; user, design Q3 (option 2) and A13 ("Ya, Ringkasan juga", user 2026-11-30); export-csv skill (S18) | report endpoints + UI | changed by item-stock-live (2026-12-01) |
| BR37 | FG reject documents have two pages. The button "Riwayat Reject" in the header of the FG screen opens the list at `/warehouse/item-stock/fg/reject`. A row opens the document page at `/warehouse/item-stock/fg/reject/$slug`: the document data, the balance change of GOOD and REJECT, the reversal links, the attachments (download), and the action "Balik Dokumen" (reason required, with a confirmation). The reject form stays a side panel. The old UI has no attachment delete; the page adds none. | user, design Q4 (option 1); old behavior of `reject-history-dialog.tsx` and `reject-detail.tsx` (L327); `reject.route.ts:33-65` | UI + route | decided; S7b |
| BR38 | Item stock starts empty. Stock enters only through item flows (adjust, the opening-balance import, reject, and in S7c transfer and opname) and the user's manual input. The first stock enters by the import "Saldo Awal" (BR41–BR47) or by adjust. | user, reopen 2026-11-30 ("Nanti saya input baru dengan ITEMS"); user, round 4, Q1 | design | decided |
| BR39 | An old writer (PO receipt, QC, old transfer, old opname, outlet, integration, old adjust) changes only the old stock. Until its slice moves to items, item stock does not follow it, and no reconciliation exists. | user, reopen 2026-11-30; BR21 | design | decided (a non-goal: no sync) |
| BR40 | A trashed item is hidden from the item stock lists and the stock tab. Its rows stay, and a restore shows them again. | `warehouse/stock/stock.service.ts:31-37` (the old tab hides a trashed item) | read | carried |
| BR41 | S7d adds the import "Saldo Awal" per item type and per Warehouse. One CSV file has the columns SKU and QTY. The header is compared after a trim and in upper case (A19). It loads into one live STANDARD Warehouse that the user picks on the first step. The file posts GOOD only. REJECT stock enters through the reject flow (S7b). The template has every live SKU of the type with an empty QTY, at most 10,000 rows; above that the template answers 400 (A20). The entry point is the item "Import Saldo Awal" in the menu "Lainnya" of the Daftar tab and the Ringkasan tab, for a user with the write key of the type. | user, round 4, Q1 (option 2); issuance import template precedent (issuance README BR8; `issuance/import/import.schema.ts:51`); A16; A19; A20; `list-report-toolbar.tsx:145-150` (slot `manageData`) | contract + service + UI | changed for S7d on the live model (2026-12-02); shape accepted answer A16 (S7d); A19, A20 are ASSUMPTION rows |
| BR42 | A row is an error when its SKU is unknown, belongs to the other item type, belongs to a trashed item, or appears on two or more rows (every such row is an error). QTY follows BR3 and is above 0; zero, negative, and non-numeric are errors. QTY is read from the raw text (A23, user answer): digits with at most one separator, and the separator is a dot or a comma. No thousands separator exists. A cell with two or more separators ("1.000,5", "1,000.5", "1.000.000") is an error. The decimal limit is checked on the raw text before the number conversion: FG accepts no separator at all, and RM accepts at most 2 digits after the separator. So "1.000" and "1,000" are errors on both screens and never read as 1. An exponent, a sign, a space inside the number, or a formula start character is an error. The row error names the cause. A row with an empty QTY is skipped without error. A SKU that starts with a formula character is unknown (item BR4), so it never runs. The worker checks each item again before it posts: an item that went to Trash after the preview becomes a failed row, and the other rows still post. | item README BR4, BR10, BR24; issuance README BR9; `item-stock-ledger.ts:174` (a delta is never zero), `:190-206` (the ledger refuses a whole chunk for one trashed item); A23 (user, 2026-12-02, round 1, Q2, with the conditions of the orchestrator) | import preview and worker | changed for S7d on the live model (2026-12-02); A23 is a user answer |
| BR43 | A row is refused when the item already has a live balance row, or any movement, at that Warehouse in any condition (GOOD, HOLD, REJECT). A balance of 0 with movements counts as stock. An opening balance never overwrites a balance and never adds to one: a later correction uses Adjust. Execute checks again under lock and skips a row that gained stock after the preview. A row that an earlier attempt of the same import already posted is not skipped: it counts as posted. | commit `79ae8a3cc` (the old stock import was removed); opname README → Problem and impact (a balance set with no second check); ERPNext "Accounting migration overview" (a double load counts twice); A14; `flow.md:205` (the BR43 query runs before the key lookup, weak point S7d-1) | import preview and worker | changed for S7d on the live model (2026-12-02); accepted answer A14 (S7d) |
| BR44 | Each valid row posts one IN of GOOD through the item ledger (BR4) at the posting time of the worker, with the reason "Impor saldo awal" (A22). No request, file, or preview field sets a date or a month. All movements of one import share one posting group, the `import_id`, and each key (item, Warehouse, GOOD) appears once in it, because a repeated SKU is an error (BR42). The import is idempotent at two levels: the execute of one `import_id` runs once (the Redis status and the job id), and each row movement stores a key derived from `import_id` and the item, so a worker retry posts nothing twice. The movements show as "Masuk" in Ringkasan and as a row in the Kartu Stok, in the month of the posting (A21). | [item stock live](../item-stock-live/README.md) BR2, BR4, BR15, BR16; ADR 0023 decision 3; BR4, BR9; `item-stock-ledger.ts:133-161`, `:212-234` (replay by key), `:329-392` (`created_at` default); A21; A22 | worker + ledger | changed for S7d on the live model (2026-12-02); A21 is an ASSUMPTION row; A22 is a user answer |
| BR45 | The import refuses a Warehouse that is the QC Warehouse, the system "Dalam Perjalanan" Warehouse, or in Trash. One execute runs at a time per Warehouse and item type (Redis lock). The worker checks the Warehouse again before each chunk: the ledger does not check the Warehouse role, so the worker does. From S7c, a Warehouse with an active item opname refuses the import (BR8). | BR14; import-pipeline skill (Redis lock); BR8; `item-stock-ledger.ts:192-201` (the ledger checks only a missing or trashed Warehouse); `stock.service.ts:424-425` (adjust checks STANDARD in the service) | service | changed for S7d on the live model (2026-12-02) |
| BR46 | The import is the pipeline preview → execute → status. It accepts CSV only, a body of at most 5 MiB checked before parsing, and at most 10,000 data rows. The column delimiter is a comma or a semicolon (A24): the header line sets it ("SKU,QTY" means comma, "SKU;QTY" means semicolon, after the trim and upper case of A19), and one file uses one delimiter. A header that is neither gives 400. The template is comma-delimited. In a comma file, a comma decimal needs quotes ("2,5"); an unquoted one adds a cell, and the parser refuses the whole file with 400 "Format CSV tidak valid". The headers SKU and QTY are required and no other column is allowed. Preview keeps the result per owner. Execute runs in a worker, posts the valid rows, and leaves the error rows. The result counts rows posted, skipped, and failed, with a reason per row. The preview holds no month or date field. | item README S06 (`docs/modules/item/api.md:19`: 5 MiB, 10,000 rows); import-pipeline skill; item README BR10 (valid rows run, error rows stay); A18; A24 (user, Q3); `api.md:107`, `flow.md:177`, `:203` (the old preview stores a month, weak point S7d-3); `apps/api/src/lib/csv.ts:9-12` (`ParseCSV` has a comma delimiter and refuses a longer record) | import service + worker | changed for S7d on the live model (2026-12-02); accepted answer A18 (S7d); A24 is a user answer |
| BR47 | Template, preview, execute, and status need `warehouse:item-stock:{fg,rm}:write` of the screen type. No new key. Only the owner reads a preview or a status; a foreign `import_id` answers 404. Preview and execute write the activity log. The template, the preview, and the execute have a rate limit. The status read has a read limit that a poll of one request per second stays under. | item README → Codebase findings ("Import runs under `write`", `docs/modules/item/README.md:36`); issuance README line 41 (activity log); `issuance/import/import.route.ts:25` (the template has `limitReports`); `api.md:155` (the status limit is not set, weak point S7d-13); S01; A15 | route + controller | changed for S7d on the live model (2026-12-02); accepted answer A15 (S7d) |
| BR48 | A Warehouse with item stock history (any balance row or any movement) is never deleted permanently. It can still go to Trash and be restored. Clean Trash of Warehouses deletes the trashed Warehouses without that history and keeps the others in Trash; its answer reports how many it kept. A delete that reaches the database for such a Warehouse is refused by the foreign key and answers 409 `WAREHOUSE_HAS_ITEM_STOCK` with the message "Gudang punya riwayat stok item". A Warehouse without item stock history deletes as before, and the old stock does not count. | user, 2026-11-30 ("Ya, lindungi gudang"); BR19 (the same principle for items); `warehouse.service.ts:625-690` (Clean Trash); the Restrict foreign keys of the new tables | service + FK | decided (S7a) |

Removed on reopen (2026-11-30), with the reason:
- BR25 (the old code and the map), BR28 (the sum of two old records), BR29 (the posting target by Warehouse type), and BR34 (the field "Kode Lama"): there are no old records to map or add.
- BR21 (the layer over the old tables): rewritten as "own storage".
- BR35 (the pill "Belum dipetakan" and the filter "Pemetaan"): rewritten as "show every item".
- BR2, BR3, BR14, BR15, BR19, BR20, BR30, BR31, BR36: rewritten for the new storage.
- BR8, BR11, BR12, BR13: kept and marked S7c.
- Assumptions A9 (map rules), A11 (opname balance of a pair), A12 (unknown old code), A13 (the Ringkasan export, now answered yes), and A10 (production volume and the recount script): removed. A2–A8 are listed under Clarifications.

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given FG item `GOR-30` with GOOD 10 at `gfg-sby` and GOOD 4 at `gfg-cbb` in 2026-11 (both entered by adjust), when an editor opens its stock, then two location rows show 10 and 4, and the total is 14 | `/warehouse/item-stock/{fg,rm}` Daftar | route test |
| AC2 | BR2 | Given item `GOR-30`, when an adjust or a reject request names the condition HOLD, then it is refused and no balance changes. Given an adjust, then the posted condition is GOOD. Given a reject, then GOOD falls and REJECT rises | Adjust side panel (`/warehouse/item-stock/{fg,rm}`) | service test |
| AC3 | BR3 | Given RM item `FO-AAA` and FG item `GOR-30`, when IN 2.50 posts for each, then the RM balance rises by 2.50 and the FG posting is refused for its decimals | Adjust side panel (`/warehouse/item-stock/{fg,rm}`) | service test |
| AC4 | BR4 | Given RM item `FO-AAA` with GOOD 10 at `grm-prd`, when IN 5 posts with reason "Adjust", then the balance is 15 and one movement has type IN, qty 5, qty before 10, qty after 15, and the actor | Adjust side panel (`/warehouse/item-stock/{fg,rm}`) | service test |
| AC5 | BR5 | Given GOOD 10 in 2026-11 and 4 in 2026-12, when OUT 6 posts in 2026-11, then it is refused with `STOCK_INSUFFICIENT` because 2026-12 would be -2. 2026-11 stays 10 and 2026-12 stays 4 | Adjust side panel (`/warehouse/item-stock/{fg,rm}`) | service test |
| AC6 | BR5 | Given GOOD 10, when OUT 11 posts, then it is refused with `STOCK_INSUFFICIENT` and the balance stays 10. No posting makes a balance negative in this slice | Adjust side panel (`/warehouse/item-stock/{fg,rm}`) | service test |
| AC7 | BR6 | Given GOOD 10 in 2026-11 and no 2026-12 row, when IN 5 posts in 2026-12, then 2026-12 is 15 and 2026-11 is 10. When IN 3 then posts in 2026-11, then 2026-11 is 13 and 2026-12 is 18 | - | service test |
| AC8 | BR7 | Given an October movement IN 6 and no later movement, when the Daftar opens in November, then it shows 6 (the live balance; item-stock-live AC6). Superseded: the month row and "Belum SO bulan ini" no longer exist | `/warehouse/item-stock/{fg,rm}` Daftar | route + UI test |
| AC9 | BR8 | Given an item opname in COUNTING at `gfg-sby`, when an adjust posts at `gfg-sby`, then the answer is 409 `STOCK_WAREHOUSE_FROZEN`. The same adjust at `gfg-cbb` succeeds | - | service test (S7c) |
| AC10 | BR9 | Given one idempotency key, when the same adjust is sent twice, then one movement exists and the second answer equals the first. When the second request has another qty, then it is refused | - | service + race test |
| AC12 | BR11 | Given GOOD 10 at `grm-prd`, when a transfer of 6 is sent, then `grm-prd` is 4 and "Dalam Perjalanan" is 6. When `grm-kdn` receives 6, then transit is 0 and `grm-kdn` is +6 | `/warehouse/transfer/$slug` | service test (S7c) |
| AC13 | BR11 | Given 6 in "Dalam Perjalanan" in 2026-11 and no 2026-12 row, when the carry job runs in 2026-12, then 2026-12 holds 6 and no movement is written. A second run changes nothing | - | job test (S7c) |
| AC14 | BR12 | Given a transfer document of type RM and RM item `FO-AAA` with GOOD 10 at `grm-prd`, when 4 go from `grm-prd` to `gfg-sby` (an FG-type Warehouse), then it is accepted. Given `gfg-cbb` is not supplied from `gfg-sby`, then a transfer between them answers 400 `STOCK_TRANSFER_ROUTE_INVALID` | `/warehouse/transfer/new` | service test (S7c) |
| AC15 | BR13 | Given `gfg-sby` with item A at 12 in 2026-11 and item B only in 2026-10 at 7, when "Mulai hitung" runs, then the snapshot is 12 and 7. When B is counted 9, then the approved posting is IN 2. A trashed item is not in the snapshot | `/warehouse/stock-opname/$slug` | service test (S7c) |
| AC16 | BR14 | Given an adjust body with `period_month`, when it is sent, then it answers 422 (item-stock-live AC4). An adjust at `gudang-qc` is refused. Given RM item `GB-2`, when IN 100 posts at `gfg-sby`, then it succeeds | Adjust side panel (`/warehouse/item-stock/{fg,rm}`) | service test |
| AC17 | BR15 | Given FG GOOD 10 at `gfg-sby`, when 4 are rejected, then GOOD is 6 and REJECT is 4 with one condition document. A reversal returns 10 and 0. A second reversal of the same document is refused. A reject at `gudang-qc` is refused | Reject side panel (`/warehouse/item-stock/fg`) | service test |
| AC18 | BR16 | Given the QC and PO paths of S4, when the stock slice ships, then their code and tests do not change (they post to the old stock as before) | - | S4 tests unchanged |
| AC19 | BR17 | Given outlet `OUT-01` with old FG stock 12, when an integration client reads the outlet stock, then the answer shows 12, and the response fields equal the baseline | - | integration test (unchanged) |
| AC20 | BR18 | Given `gfg-sby` with an item stock row, when its role changes from STANDARD to QC_INCOMING, then the answer is 400 `WAREHOUSE_STOCK_ROLE_LOCKED` | `/warehouse` form | service test |
| AC21 | BR19 | Given item `X-01` in Trash with one stock movement, when Clean Trash runs, then the item stays and the skipped count is 1. A permanent delete of it is refused. Item `X-02` without history is deleted. The retention job does not archive `X-01` | `/item/{fg,rm}` Sampah | route + job test |
| AC22 | BR21, BR30, BR39 | Given item `GOR-30` with GOOD 10 at `gfg-sby` and the old FG `GOR-30` with old stock 7 at `gfg-sby`, when IN 5 posts through the old FG stock screen, then the old stock is 12 and the item stock stays 10. When IN 3 posts through item adjust, then the item stock is 13 and the old stock stays 12. A PO receipt or a QC posting does not change the item stock either | `/inventory/fg/stock`, `/warehouse/item-stock/fg` Daftar | cross-module test |
| AC23 | BR22, BR30 | Given the stock slice on staging, when the 85 existing old stock test files run, then they pass without a change | - | full API test run |
| AC24 | BR23 | Given an adjust, when it posts, then one activity log row exists | - | route test |
| AC25 | BR24 | Given a user with `warehouse:read:gfg-sby` only, when they read the stock of `grm-prd`, then the answer is 404 and `grm-prd` is not in their list | `/warehouse/$slug` | route test |
| AC27 | BR27, BR3 | Given FG item `KTB-OTB` and RM item `FO-AAA`, when GOOD 12 posts for `KTB-OTB` at `gfg-sby` and at `grm-prd`, and GOOD 5 for `FO-AAA` at `gfg-sby`, then all three succeed (any item in any Warehouse). When IN 2.5 posts for `KTB-OTB`, then it is refused for its decimals | `/warehouse/item-stock/{fg,rm}` Daftar | service test |
| AC33 | BR12 | Given a transfer document of type RM, when a line with FG item `GOR-30` is added, then it is refused with a message that names the document type. The status code follows the existing transfer validation (L292, design). A truck with FG item A and RM item `FO-AAA` needs two documents | `/warehouse/transfer/new` | service test (S7c) |
| AC34 | BR13 | Given `gfg-sby` (FG-type) with RM item `PB10M-BL` at GOOD 500 in 2026-11 and RM item `PB10M-GG` at 0, when "Mulai hitung" runs, then the snapshot lists every live FG item, and lists `PB10M-BL` with system qty 500, and does not list `PB10M-GG`. Staff find 20 of `PB10M-GG`: they record them with an adjust IN 20 after the opname | `/warehouse/stock-opname/$slug` | service test (S7c) |
| AC36 | BR33, BR27 | Given the Detail Gudang stock tab of `gfg-sby`, when it opens, then it shows FG items and RM items (both tabs), with no 422 for an RM item. Given the FG item stock screen with 30 rows and 25 per page, then page 2 shows 5 rows and the tabs "Daftar" and "Ringkasan" exist | `/warehouse/$slug` tab Stok, `/warehouse/item-stock/{fg,rm}` | route + UI test |
| AC37 | BR30, BR27 | Given RM item `GB-2` and the old RM `GB-2`, when the old RM adjust screen adjusts it at `gfg-sby`, then it is refused as today (the old type check). The same adjust through item adjust succeeds, and the old stock stays as it was | `/inventory/rm/stock`, `/warehouse/item-stock/rm` | route test |
| AC39 | BR32 | Given an RM-type Warehouse `grm-prd`, when an outlet is supplied from it, then the request is refused as today (`outlet-supply.service.ts:64`). Given `gudang-qc`, then QC Incoming still needs the RAW_MATERIAL type (`warehouses_qc_incoming_type_check`). The Warehouse list filter by type still works | `/warehouse`, `/outlet` | route test |
| AC41 | BR14, BR15 | Given one user and the item adjust route, when the user sends requests above the rate limit of the route, then the answer is 429. The same for the reject route (S7b) | - | QA black box |
| AC49 | BR36 | Given 3 items that match the search "GOR" in 2026-11, when "CSV" is pressed on Daftar, then the file holds those 3 rows with the visible columns in table order, raw numbers, a UTF-8 BOM, and CRLF line ends. A month, a filter, or a hidden column that differs gives a different file | `/warehouse/item-stock/fg` Daftar | route + UI test |
| AC50 | BR36 | Given the same view, when "Print PDF" is pressed on Daftar, then the print window shows the same 3 rows with the visible columns | `/warehouse/item-stock/fg` Daftar | route + UI test |
| AC51 | BR36 | Given a view that matches 50,001 rows, when a report runs, then the answer is 400 with "Data terlalu besar. Persempit filter; maksimal 50.000 baris." and no file. With 50,000 rows the report succeeds | `/warehouse/item-stock/fg` Daftar | service test |
| AC52 | BR36 | Given an item named `=SUM(A1)`, when "CSV" runs on Daftar or Ringkasan, then its cell starts with an escape character, so a spreadsheet does not run it | `/warehouse/item-stock/fg` Daftar | export test |
| AC53 | BR36 | Given a user with only `warehouse:item-stock:rm:read`, when the user calls the FG report endpoints, then the answer is 403. Given a user with the FG read key, when a report runs, then one activity log row exists | - | route test |
| AC54 | BR36 | Given one user and a report endpoint, when the user sends requests above its rate limit, then the answer is 429 and the screen shows "Terlalu banyak permintaan laporan. Tunggu sebentar, lalu coba lagi." | `/warehouse/item-stock/fg` Daftar | QA black box |
| AC55 | BR36 | Given the Ringkasan tab with the range 2026-10 to 2026-11 and the search "GOR", when "CSV" is pressed, then the file holds the 3 matching rows with the columns SKU, Nama, and the month columns shown, in table order | `/warehouse/item-stock/fg` Ringkasan | route + UI test |
| AC56 | BR37 | Given FG documents `RJ-0001` and `RJ-0002`, when a user with the FG read key and the FG reject key presses "Riwayat Reject" in the FG screen header, then the list opens at `/warehouse/item-stock/fg/reject` with both rows. Search "0002" shows one row. A user without the reject key sees no button and gets 403 on the route | `/warehouse/item-stock/fg/reject` | route + UI test |
| AC57 | BR37, BR15 | Given FG GOOD 10 at `gfg-sby`, when the user saves the reject form with qty 4, then the toast confirms, the page of the new document opens, and it shows GOOD 10 → 6 and REJECT 0 → 4. A row of the list opens the same page. The page shows the attachments with a download action | `/warehouse/item-stock/fg/reject/$slug` | route + UI test |
| AC58 | BR37, BR15 | Given a posted document, when a user with the reverse key presses "Balik Dokumen", enters a reason, and confirms, then GOOD returns to 10 and REJECT to 0, and the page shows the link to the reversal document. Without a reason the confirmation shows a field error. A user without the reverse key sees no button, and the API answers 403. A document that is already reversed, and a reversal document, show no "Balik Dokumen" (`reject-guards.ts:91-92`) | `/warehouse/item-stock/fg/reject/$slug` | route + UI test |
| AC59 | BR38, BR21 | Given a staging database with old stock rows and live items, when the item stock screens open for the first time, then every item shows 0 and the item stock tables hold no row. The old stock tables are unchanged | `/warehouse/item-stock/{fg,rm}` Daftar | migration + route test |
| AC60 | BR35 | Given live FG items `GOR-30` (GOOD 12 at `gfg-sby`) and `NEW-01` (no stock), when the Daftar opens, then both rows show. `GOR-30` shows 12 and `NEW-01` shows 0, and `NEW-01` has the action "Adjust Stok". A trashed item shows in neither row set (BR40) | `/warehouse/item-stock/fg` Daftar | route + UI test |
| AC61 | BR36 | Given the Ringkasan tab, when "Print PDF" is pressed, then the print window shows the same rows and the month columns of the screen | `/warehouse/item-stock/fg` Ringkasan | route + UI test |
| AC62 | BR10 | Given RM item `FO-AAA` with GOOD 8 and REJECT 3 at `grm-prd` in 2026-11, when the Ringkasan opens, then the month cell shows Fisik 11, Tersedia 8, Good 8, and Reject 3. A GOOD balance at the QC Warehouse would not count in Tersedia (it exists only after S4) | `/warehouse/item-stock/rm` Ringkasan | route + UI test |
| AC63 | BR33, BR1 | Given FG item `GOR-30` with GOOD 10 at `gfg-sby` and GOOD 4 at `gfg-cbb`, and FG item `ABC-10` with REJECT 2 at `gfg-cbb` (2026-11), when the Filter dialog applies Lokasi `gfg-sby` and "Terapkan", then only `GOR-30` shows with 10 and the URL holds `location_slug`. When Kondisi REJECT applies alone, then only `ABC-10` shows. "Reset Semua" clears both and the page returns to 1 | `/warehouse/item-stock/fg` Daftar | route + UI test |
| AC64 | BR41 | Changed for S7d on the live model (2026-12-02). Given live FG items `GOR-30`, `KTB-OTB`, and `NEW-1`, a trashed FG item `X-01`, and a live RM item `FO-AAA`, when the user opens "Import Saldo Awal" on the FG screen and presses "Unduh Template", then the file has the header `SKU,QTY` and 3 rows with an empty QTY: `GOR-30`, `KTB-OTB`, and `NEW-1`. `X-01` and `FO-AAA` are not in it. The file holds no formula cell | `/warehouse/item-stock/fg/import` | route + UI test (S7d) |
| AC65 | BR41, BR42, BR44 | Changed for S7d on the live model (2026-12-02). Given live FG items `GOR-30`, `KTB-OTB`, and `NEW-1` with no stock, and a file with rows `GOR-30,12`, `KTB-OTB,8`, `NEW-1,` for Warehouse `gfg-sby`, when the preview runs, then 2 rows are valid and `NEW-1` is skipped (empty QTY). When the user executes, then IN GOOD 12 and IN GOOD 8 post at `gfg-sby` with the reason "Impor saldo awal" and qty before 0. Each movement `created_at` is the posting time of the worker, after the execute request. The result shows 2 posted, 1 skipped, 0 failed. The Daftar shows 12 and 8, and `NEW-1` shows 0 | `/warehouse/item-stock/fg/import` | route + job test (S7d) |
| AC66 | BR42 | Given a file for the FG screen with rows `ZZZ-9,5` (unknown SKU), `FO-AAA,5` (an RM item), `X-01,5` (an item in Trash), `GOR-30,5` on rows 2 and 5, and `=SUM(A1),5`, when the preview runs, then each of these rows has its own row error, both `GOR-30` rows are errors, and the other rows stay valid. Execute posts no error row | `/warehouse/item-stock/fg/import` | import test (S7d) |
| AC67 | BR42, BR3 | Changed for S7d on the live model (2026-12-02). Given the same screens, when `GOR-30` has QTY 2.5 on the FG screen, then the row is an error. QTY 0, -3, and `abc` are errors. On the RM screen, `FO-AAA` with 2.50 is valid and with 2.505 is an error. QTY `1e3`, `+5`, and `2 5` (a space inside) are errors on both screens. The separator cases are in AC88 | `/warehouse/item-stock/{fg,rm}/import` | import test (S7d) |
| AC68 | BR43 | Changed for S7d on the live model (2026-12-02). Given `GOR-30` with GOOD 10 at `gfg-sby` (from an adjust), `KTB-OTB` with an IN 5 and an OUT 5 at `gfg-sby` (live row 0, two movements), and `ABC-10` with REJECT 2 only at `gfg-sby`, when the preview runs for `gfg-sby`, then the three rows are errors with "Item sudah punya stok di gudang ini. Pakai Adjust." For `gfg-cbb`, where `GOR-30` has no stock, the same row is valid | `/warehouse/item-stock/fg/import` | import test (S7d) |
| AC69 | BR43 | Given a valid preview for `gfg-sby`, when an adjust IN 5 for `GOR-30` posts at `gfg-sby` before the execute, then the execute skips the `GOR-30` row with the reason "Item sudah punya stok di gudang ini", posts the other rows, and `GOR-30` stays at 5 | `/warehouse/item-stock/fg/import` | race test (S7d) |
| AC70 | BR44, BR43 | Changed for S7d on the live model (2026-12-02). Given a preview of 501 valid rows for `gfg-sby` (two chunks of 500 and 1), when the same `import_id` executes twice, then one job runs and each balance is posted once. The second `POST execute` of the same `import_id` answers 202 with the stored state (`QUEUED`, `RUNNING`, or `DONE`, as the first execute left it), and the queue holds one job for that `import_id` (design review r2, F1; route + job test). When the worker stops after the first chunk and the job retries, then no row posts twice, and the result shows 501 posted, 0 skipped, 0 failed (the 500 rows of the first attempt count as posted, not skipped). When the same file is uploaded again after a success, then every row is refused by BR43 and no balance changes | - | job + race test (S7d) |
| AC71 | BR46 | Given a file of 5 MiB plus 1 byte, when it is uploaded, then the answer is 413 before parsing. A file of 10,001 data rows answers 413. A `.xlsx` file answers 400. The header `SKU,QTY,NOTE` answers 400 and names `NOTE`. A header without `QTY` answers 400. The header ` sku , qty ` is accepted (trim, upper case; A19). The header `SKU;QTY` is accepted as a semicolon file (A24, BR46). The header `SKU|QTY` and the header `SKU,QTY;NOTE` answer 400. A file whose header is `SKU;QTY` and whose row is `GOR-30,12` has one cell in that row, so the parser refuses the whole file: 400 "Format CSV tidak valid". Changed for S7d on the live model (2026-12-02) | `/warehouse/item-stock/fg/import` | route test (S7d) |
| AC72 | BR47 | Given a user with only `warehouse:item-stock:fg:read`, when the user calls the template, preview, execute, or status endpoint of FG, then each answers 403 and the entry button is hidden. A user with only `rm:write` calling the FG endpoints gets 403. A second user who asks for the preview or the status of the first user's `import_id` gets 404 | - | route test (S7d) |
| AC73 | BR45 | Given `gudang-qc`, `dalam-perjalanan`, and a Warehouse in Trash, when a user picks the Warehouse on the first step, then none is offered. A request that names one answers 400. Given two executes for `gfg-sby` and FG at the same time, then the second answers 409 while the lock is held | `/warehouse/item-stock/fg/import` | route + race test (S7d) |
| AC74 | BR47 | Given a preview and an execute, when each runs, then each writes one activity log row | - | route test (S7d) |
| AC75 | BR47 | Given one user and the template, preview, or execute endpoint, when the user sends requests above the rate limit (template: 30 per minute; preview and execute: 10 per minute, one shared budget), then the answer is 429 and the screen shows "Terlalu banyak permintaan impor. Tunggu sebentar, lalu coba lagi." Given the same user and the status read or the preview reload, when the user sends more than 120 requests in one minute (`api.md` → Behavior rules → Rate limits: 120 per minute per account, its own budget), then the 121st answers 429, the poll stops (FS08), and the screen shows the same text with a retry. The 429 on the status says nothing about the job: the next read after the window shows its state. Changed for S7d on the live model (2026-12-02; design review r2, F1) | `/warehouse/item-stock/fg/import` | QA black box (S7d) |
| AC76 | BR46 | Given the import page, when the user walks the wizard, then it shows the steps "1. Unggah", "2. Pratinjau", "3. Jalankan", and "4. Hasil". "Jalankan Import" is disabled while no row is valid. A page reload with `import_id` in the URL loads the preview again. The result step shows "Saldo awal selesai. 2 diposting, 1 dilewati, 0 gagal." and "Kembali ke Daftar" | `/warehouse/item-stock/fg/import` | UI test (S7d) |
| AC77 | BR44 | Superseded by item-stock-live BR4: the import rows post at the posting time; no month is fixed at the preview. Changed for S7d on the live model (2026-12-02): AC65 and AC84 replace it. The number is not reused | - | service test (S7d) |
| AC88 | BR42, BR3 | New for S7d on the live model (2026-12-02), from the user answer A23. Given live RM items `FO-AAA`, `FO-BBB`, `FO-CCC`, `FO-DDD`, `FO-EEE`, `FO-FFF`, `FO-GGG` and FG item `GOR-30` with no stock, when the preview runs for an RM file with the cells (quoted where they hold a comma) `FO-AAA,"1,000"`, `FO-BBB,"2,5"`, `FO-CCC,"2,50"`, `FO-DDD,2.5`, `FO-EEE,"1.000,5"`, `FO-FFF,"1,000.5"`, `FO-GGG,1.000.000`, then `FO-BBB`, `FO-CCC`, and `FO-DDD` are valid with QTY 2.5, and `FO-AAA`, `FO-EEE`, `FO-FFF`, and `FO-GGG` are errors that name the cause (3 digits after the separator, or more than one separator). On the FG screen, `GOR-30` with `1.000`, `"1,000"`, or `"2,5"` is an error ("FG: bilangan bulat, tanpa pemisah"), and `1000` is valid. No row ever reads `1.000` as 1. A file that holds `FO-BBB,2,5` with no quotes makes a row with 3 cells, so the parser refuses the whole file: 400 "Format CSV tidak valid" and no preview. Semicolon case (A24): given the header `SKU;QTY` and the rows `FO-BBB;2,5`, `FO-AAA;1,000`, and `FO-EEE;1.000,5`, then `FO-BBB` is valid with QTY 2.5 (no quotes needed), and `FO-AAA` and `FO-EEE` are errors as in the comma file | `/warehouse/item-stock/{fg,rm}/import` | import test (S7d) |
| AC84 | BR44 | New for S7d on the live model (2026-12-02). Given the execute of AC65 on 2026-12-02, when the Kartu Stok of `GOR-30` opens for `gfg-sby`, GOOD, 2026-12, then it shows Saldo awal 0 and one row with Keterangan "Impor saldo awal", Masuk 12, and Saldo 12. When the Ringkasan opens for 2026-12, then the row of `GOR-30` shows Saldo Awal 0, Masuk 12, Keluar 0, Saldo Akhir 12. When it opens for 2026-11, then the row shows 0 in every column: the import is not back-dated | `/warehouse/item-stock/fg/$itemId/kartu-stok`, `/warehouse/item-stock/fg` Ringkasan | route test (S7d) |
| AC85 | BR41 | New for S7d on the live model (2026-12-02). Given a user with `warehouse:item-stock:fg:write` on the FG screen at 1280 px, when the user opens the menu "Lainnya", then the group "Kelola Data" holds "Import Saldo Awal" and it opens `/warehouse/item-stock/fg/import`. The same holds on the Ringkasan tab. A user with only `fg:read` sees no import item and the route answers 403. The item is not on the Kartu Stok page or the tab "Stok" of Detail Gudang | `/warehouse/item-stock/fg` Daftar, Ringkasan | UI test (S7d) |
| AC86 | BR42, BR45, BR44 | New for S7d on the live model (2026-12-02). Given a valid preview of `GOR-30,12`, `KTB-OTB,8`, and `NEW-1,5` for `gfg-sby`, when `KTB-OTB` goes to Trash before the execute, then the execute posts `GOR-30` and `NEW-1`, the row of `KTB-OTB` is failed with "Item ada di Sampah.", and the result shows 2 posted, 0 skipped, 1 failed. When `gfg-sby` goes to Trash before the execute, then no row posts and every row is failed with "Gudang tidak dapat dipakai." | `/warehouse/item-stock/fg/import` | job + race test (S7d) |
| AC89 | BR45, BR44, BR46 | New for S7d on the live model (2026-12-02; design review r2, F2). Given a preview for `gfg-sby` of 505 data rows: 502 valid rows (`GOR-001` to `GOR-502`, each QTY 1), 1 row with an empty QTY, and 2 rows with an unknown SKU, when the execute runs and `gfg-sby` goes to Trash after the first chunk of 500 rows committed, then the 500 rows of chunk 1 stay posted (500 movements with the `import_id` as posting group) and the 2 rows of chunk 2 fail with "Gudang tidak dapat dipakai." The result shows 500 posted, 1 skipped, 4 failed (2 preview errors and 2 chunk 2 rows). Check: 500 + 1 + 4 = 505 = total. `rows[]` holds the 4 failed rows with their messages, and the empty-QTY row has no reason, so it is not in `rows[]`. When the job then retries (a forced transient error after chunk 2), then the retry adds no movement (still 500), the 500 rows of chunk 1 count as posted again through their keys, and the counts stay 500 posted, 1 skipped, 4 failed | `/warehouse/item-stock/fg/import` | job test (S7d) |
| AC87 | BR41 | New for S7d on the live model (2026-12-02). Given 10,001 live FG items, when the user presses "Unduh Template", then the answer is 400 and no file is made. Given 10,000 live FG items, then the file has 10,000 rows | `/warehouse/item-stock/fg/import` | route test (S7d) |
| AC78 | BR48 | Given trashed Warehouses `lama-a` (no item stock history) and `lama-b` (item `GOR-30` had IN 5 and OUT 5 there, balance 0, two movements), when a user with `warehouse:delete` and all-Warehouse access runs Clean Trash, then `lama-a` is deleted and `lama-b` stays in Trash. The answer is `deleted` 1 and `skipped` 1. The item stock rows of `lama-b` are unchanged | `/warehouse` Sampah | route + service test |
| AC79 | BR48 | Given one trashed Warehouse `lama-b` with item stock history and no other, when Clean Trash runs, then the answer is 200 with `deleted` 0 and `skipped` 1 (not the 400 "Tidak ada gudang di trash"), and `lama-b` can be restored. Given no trashed Warehouse at all, then the answer is the same 400 as before | `/warehouse` Sampah | route test |
| AC80 | BR48 | Given an active Warehouse `gfg-sby` with item stock history, when a user moves it to Trash and restores it, then both calls succeed as before and the item stock rows stay unchanged. While it is in Trash, the stock tab and every posting refuse it | `/warehouse` | route test |
| AC81 | BR48 | Given a Warehouse with an item stock row, when a delete reaches the database (the service guard query is bypassed in the test, and a direct `DELETE FROM warehouses` runs in the migration test), then the foreign key refuses it and no row is deleted. The service maps the error to 409 `WAREHOUSE_HAS_ITEM_STOCK` with the message "Gudang punya riwayat stok item" and not to the generic `WAREHOUSE_REFERENCED` | - | migration + service test |
| AC82 | BR48, BR30 | Given a trashed Warehouse that has old FG stock rows but no item stock history, when Clean Trash runs, then it is deleted as before (the old stock has no guard). Given a trashed Warehouse that an outlet, a QC document, or a transfer names, then Clean Trash answers the same 409 as before, and a protected Warehouse in the same batch does not change that answer. Given a protected Warehouse that an outlet also names, then it is skipped and the batch goes on | `/warehouse` Sampah | route test |
| AC83 | BR48 | Given the Sampah list with one deletable and one protected Warehouse, when the user confirms "Kosongkan Sampah", then the toast reads "1 gudang dihapus permanen. 1 gudang tetap di Sampah karena punya riwayat stok item." With `skipped` 0, the toast reads "1 gudang dihapus permanen" as before. The confirmation text says that a Warehouse with item stock history stays in Sampah | `/warehouse` Sampah | UI test |

QA scope: black box AC1–AC89 (removed numbers are not reused); white box BR1–BR48 (removed numbers are not reused). AC75 is a QA black box case only, like AC41 and AC54. AC41 is a QA black box case only: `rateLimiter` skips every request under `NODE_ENV=test` (L190). `feature-plan` copies this line into `Execution Context`.

Removed on reopen: AC11 (moves to S3b), AC26, AC28, AC29, AC30, AC31, AC32, AC35, AC38, AC40, AC42–AC48 (the old code, the map, the pill, and the filter "Pemetaan").

## Abuse cases

The module touches stock, so the section is required.

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Oversell race | 20 parallel OUT 1 against GOOD 1 | One success, 19 `STOCK_INSUFFICIENT`, balance 0, one movement | D12–D14, BR5 | race test | implemented (S7a) |
| AB2 | Double submit | The same adjust key sent twice, in sequence and in parallel | One movement; the second answer equals the first | S11, BR9 | race test | implemented (S7a) |
| AB3 | Tampered quantity | Delta 0, NaN, 3 decimals on an RM, a huge number on an FG | Refused; no balance changes | S10, BR3 | service test | implemented (S7a) |
| AB4 | Cross-scope read | A user reads the stock of a Warehouse outside the scope | 404; not in the list | S09, BR24 | route test | implemented (S7a) |
| AB5 | Freeze bypass | A transfer receive or an adjust at a Warehouse in an item opname | 409 `STOCK_WAREHOUSE_FROZEN` for each path | BR8 | service tests | planned; S7c |
| AB6 | Delete versus posting | Clean Trash runs while a posting writes the same item | The posting commits and the item stays, or the delete commits and the posting fails. Never a stock row without its item | BR19, D14 | race test | implemented (S7a) |
| AB8 | HOLD by adjust | An adjust or reject request names HOLD, or a client sends a condition field the contract does not know | Refused with a validation error; no balance changes | BR2 | service test | implemented (S7a) |
| AB9 | Carry repeat | The carry job runs twice, or parallel to a posting | One row per key; no lost update | J03, BR11 | job test | planned; S7c |
| AB10 | Formula in export | An item name starts with `=`, `+`, `-`, or `@` in the stock CSV of Daftar or Ringkasan | The CSV escapes the cell | BR36, export-csv | export test | implemented (S7a) |
| AB13 | Report bypass | A user without the read key of the type, or a body that names ids or columns outside the screen, calls a report endpoint | 403 without the key. A strict body refuses unknown fields with 422. The server picks the columns it allows | BR36, S01, S10 | route test | implemented (S7a) |
| AB14 | Oversize and flood | A filter that matches more than 50,000 rows, or one user that sends reports without pause | 400 over the cap with no file. 429 over the rate limit | BR36, S18, S06 | service test, QA black box | implemented (S7a) |
| AB15 | Old stock spoof | A client posts item stock with an old FG or RM id, or reads old stock through an item route | Refused: the item routes accept item ids only, and read item stock tables only | BR21, S10 | route test | implemented (S7a) |
| AB16 | Opening balance overwrite | A file for a Warehouse that already holds stock tries to set or raise balances | Every row of an item with a live balance row or a movement there, in any condition, is refused. No balance changes. Adjust is the only way to correct. Changed for S7d on the live model (2026-12-02) | BR43, S11 | import test | planned (S7d) |
| AB17 | Double or parallel import | The same `import_id` executes twice, two imports for one Warehouse and type run in parallel, or a worker retries a half-done job | One effect per row. The second parallel execute answers 409. A retry posts no row twice, and the rows of the first attempt count as posted. Changed for S7d on the live model (2026-12-02) | BR43, BR44, BR45, S11, D14 | race test | planned (S7d) |
| AB18 | Hostile file | A non-CSV file, a file over 5 MiB or 10,000 rows, a header with an extra column, a SKU or QTY cell that starts with `=`, `+`, `-`, or `@`, a QTY such as `1.000`, `1,000`, or `1.000,5`, an unquoted `2,5` that adds a cell in a comma file, a header with another delimiter such as `SKU|QTY`, a row with the wrong number of cells for the file delimiter, or a file with a huge quantity | 400 or 413 before any write. A formula cell is a row error and runs nowhere. A quantity above the range of BR3, with more than one separator, or with a separator that BR42 refuses is a row error. An unquoted comma that adds a cell, or a row with the wrong number of cells for the delimiter, makes the parser refuse the whole file (400 "Format CSV tidak valid"). A header with a delimiter other than a comma or a semicolon answers 400. Changed for S7d on the live model (2026-12-02) | BR42, BR46, S06 | import test | planned (S7d) |
| AB19 | Import by the wrong user | A user without the write key, or with the key of the other type, calls an import endpoint, or asks for the preview of another user | 403 for the key. 404 for a foreign `import_id` (S09). A trashed, QC, or in-transit Warehouse is refused | BR45, BR47, S01, S09 | route test | planned (S7d) |
| AB20 | Clean Trash versus restore or posting | Clean Trash runs while the same Warehouse is restored, or while a posting to it starts; or a request calls Clean Trash with a protected Warehouse in Trash | One side wins. A restore that commits first removes the Warehouse from the batch. A posting never writes into a Warehouse in Trash. A protected Warehouse is never deleted. Never an item stock row without its Warehouse | BR48, D14 | race test (held lock) | implemented (S7a) |

Removed on reopen: AB7 (wrong old record), AB11 (map hijack), AB12 (two records, one overdraw).

## SOP decisions

ARC, 2026-11-30, for S7a, S7b, and S7d. ARC changed the S7d rows on 2026-12-02 for the live model (each says "changed for S7d on the live model (2026-12-02)") and added rows 26–33. Each row names the rule IDs: `BRn` of this file and the rule IDs of
`backend-dev-flow/references/rules.md`. The details are in `data.md`, `api.md`, and `flow.md`.

| # | Decision | Rule IDs | Where |
|---|---|---|---|
| 1 | Own tables. One balance table and one movement table serve both item types. Each row holds `item_type`, and a composite foreign key `(item_id, item_type)` → `items(id, type)` pins it. No table per type and no polymorphic `entity_id`. | BR1, BR21, BR27; D13; slices-todo D3 | `data.md` → Models |
| 2 | One balance row per item, Warehouse, condition, and month. The posting that opens a month writes its row at the latest earlier balance. No job writes month rows in S7a, S7b, or S7d. Changed for S7d on the live model (2026-12-02): item stock live has no month row (ADR 0023), so the import posts to the one live row of its key and no code opens a month. | BR6, BR7, BR20; L238 | `flow.md` → Item ledger; [item stock live](../item-stock-live/flow.md) |
| 3 | `qty` is `Decimal(18,2)` for both types, with a CHECK that an FG row holds whole numbers. This differs from D07 ("whole-unit FG stock is `Int`"): one table cannot hold `Int` for one type. The old tables use `Int` for FG. The risk is a reader that treats an FG quantity as fractional; the CHECK and the shared schemas (whole number for FG) guard it. | BR3; D07 (exception), D13, S12 | `data.md` → Data rules 2 |
| 4 | A movement row has type `IN` or `OUT`, qty, qty before and after, reason, actor, and posting group. A CHECK ties the arithmetic. A correction is a new movement. No `CORRECTION` type in S7a, S7b, or S7d. | BR4; S13; D13 | `data.md` → Data rules 5 |
| 5 | Every foreign key is `Restrict`: item, Warehouse, document, attachment. The old FG foreign key cascades; item stock never does. | BR19; D11, D13; L290 | `data.md` → Delete strategy |
| 6 | The FG reject uses a condition document table that copies the old structure with foreign keys and no source columns. It has its own number prefixes `IRJ` and `IRR` (two new `StockDocumentSequenceType` values). The reversal flips `status` and `version` of the original in the reversal transaction. This is the one update of a posted document, carried from the old behavior; the movements never change. | BR15, BR37; S11, D12; S13 (exception) | `data.md` → Models; `flow.md` → Status lifecycle |
| 7 | An attachment has no delete route and no tombstone columns. Upload follows `lib/document-file.ts` and cleans the S3 object when the row insert fails. | BR37; S19 | `api.md` → Behavior rules |
| 8 | Idempotency is stored with each write: adjust on its movement, reject and reverse on the document, import on each row movement (`UUIDv5(ITEM_STOCK_IMPORT_KEY_NAMESPACE, import_id + ":" + item_id)`, scope `ITEM_STOCK_IMPORT`, and one `request_hash` per import: the SHA-256 of `["item-stock-import", import_id, item_type, warehouse_id, fingerprint]`, because the ledger takes one hash per call; the execute itself is idempotent by `import_id`, with no stored key), attachment on its row (`idempotency_key` and `request_hash`). Changed for S7d on the live model (2026-12-02): the hash is per import, not per row, and it binds a content fingerprint of the preview (S7d-2, row 27, design review r1 F1). Scope, key, and `request_hash` are set together (CHECK) with a unique key. | BR9, BR44; S11, T08; L245, L226 | `api.md` → Behavior rules; `data.md` → Data rules 6, 7, Import state |
| 9 | The ledger is a new file `lib/item-stock-ledger.ts` that repeats the algorithm of `lib/stock-ledger.ts`. The old file does not change. `lib/` imports no module. | BR26, BR30; A02, A08 | `flow.md` → Item ledger |
| 10 | Lock order: Redis import lock, document row, Warehouse `FOR SHARE`, `items` rows `FOR UPDATE` (one sorted statement), balance rows in key order. `deleted_at` is read after the lock. No cycle with any existing writer. | BR5, BR9; D14; L346, L354, L233 | `flow.md` → Lock order |
| 11 | No database trigger. The plan adds an archunit test: only `lib/item-stock-ledger.ts` writes `item_stock_balances` and `item_stock_movements`. Reason: the test reset deletes rows with scoped `deleteMany`, which a trigger would block. | BR4; D08, S13 | `flow.md` → Item ledger |
| 12 | The role check of a Warehouse also reads item stock history, under the role change lock. | BR18 | `flow.md` → Changes to old code |
| 13 | An item with stock history cannot be deleted permanently (409 `ITEM_HAS_STOCK`). Clean Trash skips it and counts it. The retention job skips it. | BR19; E03, D11 | `flow.md` → Changes to old code |
| 14 | Six keys `warehouse:item-stock:{fg:read, fg:write, fg:reject, fg:reverse-reject, rm:read, rm:write}`, levels view, manage, full, full, view, manage, dependencies as the old keys. The Role editor gets a scope "Gudang — Stok Item" above the catch-all `warehouse` scope. The grant migration copies each old key to its new key. | A3, BR1; S01; L202, L224 | `api.md` → keys; `flow.md` → Changes to old code |
| 15 | Routes per type (`/fg`, `/rm`), each with its own keys. The Detail Gudang tab moves to a new path `GET /api/app/warehouse/:slug/item-stock` with the old key `warehouse:stock:read`, so the old `GET /:slug/stock` route and its tests stay unchanged. The last slice removes the old route. | BR20, BR24, BR30, BR33; AC23 | `api.md` → Endpoints |
| 16 | The reports use a strict body (`query`, `columns`), no selection and no `scope`. The CSV serializer and `escapeCell` move from the item module to `lib/table-report.ts`, because item stock is the second user. | BR36; S18, S15; AGENTS.md Coding guidelines 3 | `api.md` → Request rules |
| 17 | A Warehouse with item stock history cannot be deleted permanently. Clean Trash keeps it in Trash and reports `skipped`; the Restrict foreign key refuses any other delete with 409 `WAREHOUSE_HAS_ITEM_STOCK` ("Gudang punya riwayat stok item"). The old stock has no such guard (its column has no foreign key). Decided by the user on 2026-11-30 as BR48. | BR48, BR19 (same principle); D11, D13, D14; E03 | `data.md` → Data rules 9; `flow.md` → Clean Trash of Warehouses; `api.md` |
| 18 | The reject pages and the reject list read `reject` and `read` keys together. The status words "Terposting" and "Dibalik" are UI labels for `POSTED` and `REVERSED`. | BR37 | `api.md` → Endpoints |
| 19 | The import has no table, no column, no index, and no migration. Preview and status live in Redis for one hour, like the item import, with no month in either. The effect stays in Postgres as movements with `posting_group_id = import_id`, posted at the posting time of the worker. The worker posts chunks of 500 rows, one transaction per chunk, with a Redis lock per Warehouse and type (a limit of one import at a time, not the guard of correctness). Queue `QUEUES.ITEM_STOCK_IMPORT`, `jobId = import_id`, 3 attempts with exponential backoff of 5 s, the job kept 1 h (a deviation from J05, `flow.md` → Import → Queue). Changed for S7d on the live model (2026-12-02). | BR41–BR47; J03, J04, J05, J10, D09, D03, D13 | `flow.md` → Import; `data.md` → Import state |
| 20 | The import uses the `write` keys: `warehouse:item-stock:fg:write` and `warehouse:item-stock:rm:write` (`permissions.ts:152`, `:156`, checked 2026-12-02). No `import` key is added (A15). Rechecked for S7d on the live model (2026-12-02): unchanged. | BR47; S01 | `api.md` → Endpoints |
| 21 | The reason of an import row is the fixed text "Impor saldo awal" (A22, user answer). It was "Saldo awal" in the design of 2026-11-30. Preview and execute each write one activity log row: the preview row names the type, the Warehouse slug, and the three counts, and the execute row names the type, the Warehouse slug, and the `import_id`. No row holds a SKU or a quantity. The template, the reload, and the status write no row. Changed for S7d on the live model (2026-12-02). | BR44, BR47; S02, S03 | `api.md` → Behavior rules |
| 22 | Rate limits per account: list reads 60 per minute; reports 30 per minute per account and per IP; adjust, reject, reverse 30 per minute. Import, changed for S7d on the live model (2026-12-02): the template 30 per minute per account and per IP; preview and execute 10 per minute in one budget; the status read and the preview reload 120 per minute in their own budget, twice the poll of one request per second (S7d-13). | BR36, BR47; S15, S22 | `api.md` → Behavior rules |
| 23 | The segment `item-stock` is a static sibling of `/warehouse/:slug`. It is reserved as a Warehouse slug. It is added to the active-menu exclusion of "Daftar Gudang". | BR33 | `flow.md` → Changes to old code |
| 24 | One migration file per slice (S7a, S7b, S7d adds none). It adds tables and rows only, changes no old row, and deletes nothing. Rechecked for S7d on the live model (2026-12-02): the live schema already holds every constraint and column the import needs (`data.md` → Import state), so S7d adds no migration. | BR22, BR38 | `flow.md` → Rollout |
| 25 | S7a waits for the merge of `feature/item-ui-revisions` into `staging`, or builds on the existing components. `feature-plan` records the choice. | - (orchestrator, 2026-11-30) | `flow.md` → Rollout |
| 26 | Added for S7d on the live model (2026-12-02): the retry looks up the row keys first and runs the BR43 query only for the rows that have no movement of this import. Excluding the posting group from the BR43 query is not enough, because the BR43 query also reads the balance rows that the first attempt wrote. A retry then counts the rows of the first attempt as posted (S7d-1). Changed by design review r2 (F2, AC89): the key lookup, with the `request_hash` check, also runs before the Warehouse check, for every row of the chunk. A row with a stored movement of this import and an equal hash is posted whatever the Warehouse state is now. The first lookup takes no lock, because a stored movement is never changed or deleted (the ledger only inserts, `item-stock-writer.arch.test.ts`, D11); it repeats under the Warehouse and item locks before BR43. | BR43, BR44; S11, J03, D14; AC70 | `flow.md` → Import → Retry order |
| 27 | Added for S7d on the live model (2026-12-02), changed by design review r1 (F1): one `request_hash` per import, not per chunk and not per row, and it binds a content fingerprint. The fingerprint is the SHA-256 of the sorted JSON tuples `[item_id, qty text]` of every valid preview row, computed at the preview and stored with it. `request_hash` = SHA-256 of `["item-stock-import", import_id, item_type, warehouse_id, fingerprint]`. The worker recomputes the fingerprint at each attempt (a difference is unrecoverable), and counts a stored row as posted only when its hash equals this hash (another hash is `IDEMPOTENCY_CONFLICT`, unrecoverable). Reason: the ledger compares only `request_hash` for a stored key, so a hash without row content replays a changed QTY as idempotent. A per-chunk hash is not stable across a retry, and a per-row hash needs a ledger change in live code (S7d-2). | BR44; S11, T08, L226, L267 | `data.md` → Import state; `flow.md` → Import → Request hash |
| 28 | Added for S7d on the live model (2026-12-02): the column delimiter is an optional `delimiter` argument of `ParseCSV` plus one function `DetectCsvDelimiter` in `apps/api/src/lib/csv.ts`, with the allowed list passed by the import service. The service does not sniff the header: `csv.ts` owns the BOM and UTF-16 rule, and `src/lib/` imports no module (S7d-18). | BR46, A24; A08 | `flow.md` → Import → Delimiter |
| 29 | Added for S7d on the live model (2026-12-02): the raw-text QTY rule is one function, `parseItemStockImportQty`, in `packages/shared/src/warehouse/item-stock/import/import-qty.ts`. The preview calls it and the worker meets it through the stored-entry schema. It replaces `sanitizeNumber`, which deletes commas and reads "2,5" as 25. The limit is `ITEM_STOCK_QTY_MAX`, the limit of adjust. | BR42, BR3, A23; H01, H02, D07 | `flow.md` → Import → QTY text |
| 30 | Added for S7d on the live model (2026-12-02): the result counts every data row of the file once: `posted`, `skipped` (empty QTY, or a BR43 skip in the worker), or `failed` (a preview error, or a state failure in the worker). So `posted + skipped + failed = total`, and a file with 5 error rows never reads "0 gagal". | BR46; E04 | `api.md` → Response shapes |
| 31 | Added for S7d on the live model (2026-12-02): the worker reads the Warehouse role and each item under the chunk locks before it posts, because the ledger does not check the Warehouse role, and it refuses a whole chunk for one trashed item (`item-stock-ledger.ts:192-206`). The worker turns each such item into a failed row before it posts, and it checks only the rows that have no stored movement of this import: the key lookup runs first (SOP 26, AC89). The loop never ends early, so a row that an earlier attempt posted is not failed when the Warehouse went to Trash between two attempts. The execute checks neither, so a Warehouse or an item that went to Trash after the preview shows as failed rows (AC86). The Redis lock limits one import per Warehouse and type, and the DB locks and keys guard correctness. | BR42, BR43, BR45; D14, L142, L354, L356 | `flow.md` → Import → Lock, Chunk |
| 32 | Added for S7d on the live model (2026-12-02): the execute answers 202 with `{ import_id, state }` for the first call and for every repeat. The status read and the preview reload are owner-only and answer 404 for a foreign, expired, or other-type `import_id`. | BR44, BR47; S05, S09, J03; L358 | `api.md` → Endpoints |
| 33 | Added for S7d on the live model (2026-12-02): the SKU checks (unknown, other type, Trash, repeated) run for every row before the empty-QTY skip, so a row with a bad SKU and an empty QTY is an error and not a skip. BR42 lists the SKU conditions without an exception for an empty QTY, and A16 skips a row with an empty QTY that has a valid SKU. | BR42, A16 | `flow.md` → Import → Steps |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user, reopen 2026-11-30; Problem and impact (problem, actors, outcome, success signal) |
| C2 | Actors, permissions, scope | Clear | Existing keys (`permissions.ts:52-63`, `:134-146`). Six new keys, levels, and grant: user round 3, Q4 (A3). Row scope: ADR 0008 (BR24) |
| C3 | Scope and non-goals | Clear | user, reopen 2026-11-30; rounds 1–4; Scope; Slices; Follow-ups (outlet stock and opname, user round 4, Q2) |
| C4 | Rules and examples | Clear | BR1–BR48 (removed rows listed), each with at least one of AC1–AC83 (check in "Definition of Ready check"); the defaults of S7d (A14–A18) are accepted answers; no ASSUMPTION row is open |
| C5 | Data, lifecycle, delete strategy | Clear | New tables, no link to old data (BR21); the delete guards of items and Warehouses (BR19, BR48); trash (BR40); the first entry by the import "Saldo Awal" or adjust (BR38, BR41–BR44, user round 4, Q1). The table shape is for ARC |
| C6 | States and transitions | Clear | Opname, transfer, QC, and condition document states stay as they are (their module docs) |
| C7 | UX flow and list mode | Clear | user round 2, Q5; round 1, Q4; design Q2–Q4; the screens, states, and messages are in `ui.md` |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB15 (removed rows listed); AC5, AC6, AC22, AC37 |
| C9 | Integrations and background work | Clear | The carry job is S7c; QC, outlet, integration, and forecast keep their paths (BR16, BR17, BR39); the retention job skips items with stock history (BR19) |
| C10 | Non-functional, privacy, compliance | Clear | Development scale (Data); production starts fresh (user, reopen); export cap 50,000 (S18, BR36); no personal data |
| C11 | Impact on modules and the contract | Clear | Writers, readers, slices, and the table "Effect of any item in any warehouse". Contract: routes under `/api/app/warehouse/item-stock`, DTOs in `packages/shared/src/warehouse/item-stock/`, six keys, two report endpoints per type, the reject routes |
| C12 | Terminology | Clear | "stok item" and the screen names "Stok FG Item" and "Stok RM Item" are approved (user round 3, Q4, A7); "Saldo Awal" (the import and its reason text) comes from the user (round 4, Q1); the import words of the wizard follow the item import page |
| C13 | Completion signal | Clear | AC1–AC83 (removed rows listed); each is an automated test, a UI test, or a QA black box case (AC41, AC54, AC75) |

All 13 categories are Clear. The defaults of S7d (A14–A18) were accepted by the user at the Ready stop (Clarifications).

### Coverage of S7d on the live model (2026-12-02)

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Purpose; Problem and impact weak point 2; S7d weak points 1–16 |
| C2 | Actors, permissions, scope | Clear | BR47; A15; `permission-dependencies.ts:127`; AC72, AC85 |
| C3 | Scope and non-goals | Clear | Slices (S7d row); A21 (no back-dated opening, ADR 0023 decision 3); BR45 (S7c freeze) |
| C4 | Rules and examples | Clear | BR41–BR47 with AC64–AC77 and AC84–AC89 (BR41 AC64, AC85, AC87; BR42 AC66, AC67, AC86, AC88; BR43 AC68, AC69, AC70; BR44 AC65, AC70, AC84, AC89; BR45 AC73, AC86, AC89; BR46 AC71, AC76, AC89; BR47 AC72, AC74, AC75). Every rule that rejects has a negative AC |
| C5 | Data, lifecycle, delete strategy | Clear | The import has no table (SOP 19). Movements are never deleted (item stock live SOP D11). The table shape is for `ARC` |
| C6 | States and transitions | Clear | The import state `QUEUED`, `RUNNING`, `DONE`, `FAILED` (`flow.md:29`) |
| C7 | UX flow and list mode | Clear | The wizard (4 steps), the entry point "Lainnya", the format help text, the states, and the messages are in `ui.md` (changed for S7d on the live model, 2026-12-02; "Import page" sections). The list mode of the preview table is the item import mode (up to 10,000 rows in one response, `ui.md` → List loading mode); `ARC` confirms its paging |
| C8 | Edge, failure, and abuse cases | Clear | AB16–AB19; AC69, AC70, AC86, AC89 |
| C9 | Integrations and background work | Clear | BullMQ worker and Redis lock (SOP 19); retry rule BR43, AC70; failure of a chunk (`flow.md:207`) |
| C10 | Non-functional, privacy, compliance | Clear | 5 MiB, 10,000 rows (BR46, S06); template cap A20; rate limits BR47; activity log without SKU or quantity (SOP 21) |
| C11 | Impact on modules and the contract | Clear | Weak points S7d-2, S7d-3 (contract changes for `ARC`); item stock live API and Ringkasan unchanged (S7d-6) |
| C12 | Terminology | Clear | A22: the reason is "Impor saldo awal" and the menu name stays "Import Saldo Awal" (user, 2026-12-02, round 1, Q1) |
| C13 | Completion signal | Clear | AC64–AC77, AC84–AC89; AC75 is QA black box only (it now covers the template, preview, execute, and status limits) |

All 13 categories of S7d are Clear. A19–A21 are ASSUMPTION rows that the user accepted at the Ready stop (Clarifications → Session 2026-12-02). A22, A23, and A24 are user answers.

## Clarifications

### Reopen 2026-11-30

The user reopened the transition model. Quotes (user, 2026-11-30):

- On the unknown old code (A12): "Ha kenapa harus ada kode lama si? Kenapa harus banget? anda melihat kode FG/RM lama itu nantinya juga saya hapus dan jadi ke items"
- On "remove Kode Lama, map by SKU": "Apa sih kenapa harus anda selalu bilang lam lama ini apa? Nanti saya input baru dengan ITEMS jadi FG dan RM lama sudah tidak ada hubungannya kalau Items ini sudah selesai"

New fact: the item master is a fresh start. The user enters all data again through items. Item stock has no relation to the old FG and RM records or the old stock tables. New model (orchestrator, shown to the user, no objection):

1. Item stock has its own storage (item-based balance rows and an item-based ledger), empty at the start. Stock enters only through item flows and the user's manual input.
2. No link to `fg_stocks`, `rm_stocks`, or `stock_movements` of the old records. No Kode Lama, no pair rule, no sum of two records, no SKU map.
3. During the transition the old writers keep writing the old stock until their own slices move to items, so item stock on staging does not move with them (BR39, a non-goal). Production is not affected: it receives the item master only after the last slice (`docs/modules/item/README.md:179`, `:210`), when the user enters stock fresh (BR22).
4. Kept where still meaningful: any item in any warehouse (round 2, Q3, BR27); integer quantity for FG items (round 1, Q3, BR3); the module `warehouse` (round 1, Q2); two screens with "Daftar" and "Ringkasan", paged (round 2, Q5, BR33); CSV and Print PDF on Daftar (design Q3) and on Ringkasan (A13, "Ya, Ringkasan juga", BR36); reject on two pages (design Q4, BR37); one item type per transfer document (round 3, Q3, BR12, S7c). Design Q2 becomes: show every item, with no pill and no filter "Pemetaan" (BR35).
5. Split: S7-0 is dropped; the parts are re-cut (Slices).

Applied: Purpose, Problem and impact, Scope, Slices, the whole BR, AC, and AB lists, Coverage, `ui.md`. The S1 docs wording is an open item for ARC (Open items).

Earlier answers and their status after the reopen:

| Answer (user, 2026-11-30) | Status |
|---|---|
| Round 1, Q1: an item layer over the old tables | Replaced: own storage (BR21) |
| Round 1, Q2: module `warehouse` | Kept |
| Round 1, Q3: integer quantity for an FG item (the "FG bought in FG, RM, QC" part) | Precision kept (BR3). The warehouse part was replaced by round 2, Q3 |
| Round 1, Q4: core scope; QC, PO, outlet, integration, forecast in their own slices | Kept (BR16, BR17, BR20, BR26) |
| Round 1, Q5: no opening balance | Re-opened and answered in round 4, Q1: the import "Saldo Awal" (S7d) |
| Round 2, Q1: the sum of the old records, any warehouse | The sum is replaced; "any warehouse" kept (BR27) |
| Round 2, Q2: the old code | Replaced: no old code |
| Round 2, Q3: any item type in any warehouse | Kept (BR27) |
| Round 2, Q4: every core writer through the item layer; old screens and keys stay live | Kept as BR30, BR31; the layer is own storage |
| Round 2, Q5: two screens, "Daftar" and "Ringkasan", paged | Kept (BR33) |
| Round 3, Q1: the posting target by Warehouse type | Replaced: no two records |
| Round 3, Q2: the opname list | Kept (BR13, S7c) |
| Round 3, Q3: one item type per transfer document | Kept (BR12, S7c) |
| Round 3, Q4: A2–A10 accepted | A2 (the condition document list moves with reject), A3 (six keys), A5 (the delete guard), A6 (the Warehouse type keeps its jobs), A7 (routes and menu names) kept; A4, A9, A10 removed |
| Ready stop: split S7-0 + S7a + S7b; A11 to S7c | Replaced by the new split (Slices). A11 removed |
| Design Q1: "Kode Lama" filled by hand | Removed |
| Design Q2: show every item, "Belum dipetakan", filter "Pemetaan" | Rewritten: show every item (BR35) |
| Design Q3: CSV and Print PDF on Daftar | Kept; Ringkasan added (BR36, A13) |
| Design Q4: reject on two pages | Kept (BR37) |

Accepted answers still in force (formerly round 3, Q4): A2 (the stock condition document list of `inventory/stock-condition` moves with FG reject: it lists the reject documents), A3 (the six keys `warehouse:item-stock:fg:{read,write,reject,reverse-reject}` and `warehouse:item-stock:rm:{read,write}`, levels view, manage, full, full, view, manage, granted from the old keys), A5 (an item with stock history is never deleted permanently), A6 (the Warehouse type keeps its other jobs and does not limit items), A7 (routes `/warehouse/item-stock/fg` and `/rm`, menu "Stok FG Item" and "Stok RM Item" in "Gudang", the old names return in the last slice).

Plan note for ARC (orchestrator, 2026-11-30): S7a uses components of `feature/item-ui-revisions` (the filter dialog, `ListReportToolbar`, the quantity side panel). They are not merged into `staging` yet. S7a waits for that merge or reuses the existing components.

Ready stop re-run (user, 2026-11-30): "Ya, terima A14–A18". The Ready stop is passed. A14–A18 are accepted answers, not ASSUMPTION rows. The boundary question SA → ARC was answered earlier: "1 = Lanjutkan ke scope ARC" (user). ARC roster (user): doc author `claude:sonnet`, doc reviewer `codex:gpt-6-luna` (effort high).

Round 4 (answers of the user, 2026-11-30):

- Q1 (the first stock) → A: option 2, "Import CSV 'Saldo Awal' (S7d baru)". A new part S7d: an import CSV "Saldo Awal" per Warehouse. Many items in one file, with a preview, posted as IN through the item ledger, idempotent per file (user). Applied: Slices (S7d), BR41–BR47, AC64–AC77, AB16–AB19, the wizard in `ui.md`, accepted answer A14–A18.
- Q2 (outlets) → A: "Sebenernya Outlet ini nanti juga ada hubungannya tapi sekarang skip dulu, kasih catatan juga seperti opname bahwa follow up terkait stock outlet dan stock opname" (user). Outlets are not item stock locations in S7a, S7b, and S7d (Warehouses only). Two planned follow-ups, not non-goals: item stock in outlets, and the stock opname on items (S7c). Applied: BR1, Follow-ups, Scope, weak point 4, `ui.md` (no outlet field in the Reject panel).

Warehouse guard (user, 2026-11-30, on ARC proposal 1): "BR48: a Warehouse with item stock history (any balance row or movement) cannot be permanently deleted; Clean Trash skips it; Hapus Permanen answers 409 'Gudang punya riwayat stok item'" → "Ya, lindungi gudang". The Warehouse can still move to Trash (soft delete). Applied: BR48, AC78–AC83, AB20, Slices (S7a), Scope, `api.md`, `flow.md`, `data.md`, `ui.md`. Finding of ARC while applying it: the Warehouse module has no per-row permanent delete. `DELETE /api/app/warehouse/:slug` is the soft delete, and the only permanent delete is `DELETE /api/app/warehouse/clean` ("Kosongkan Sampah"). So "Hapus Permanen answers 409" has no route to attach to. The design keeps the user's rule in two parts: Clean Trash skips the protected Warehouse (AC78, AC79, AC83), and a delete that still reaches the foreign key answers 409 `WAREHOUSE_HAS_ITEM_STOCK` with the user's message (AC81). A per-row permanent delete of a Warehouse is not added. Also recorded (ARC, no user question: they keep the user-visible behavior): D07 (FG quantity as Decimal with an integer CHECK in one table) and S13 (the reversal updates the status and the version of the original document, the old behavior), both in SOP decisions 3 and 6.

Accepted answers A14–A18 (defaults that the SA chose from the sources and the repo's import pattern, shown at the Ready stop and accepted by the user, "Ya, terima A14–A18", 2026-11-30). They belong to S7d.

- A14 (accepted): a row is refused when the item already has any balance row or any movement at that Warehouse (any month, any condition; for S7d on the live model, 2026-12-02: no month, see BR43). The opening balance never overwrites and never adds. Source: the old stock CSV import was removed because it set balances with no second check (commit `79ae8a3cc`; opname README → Problem and impact); ERPNext warns that a double load counts a balance twice. Applied: BR43, AC68, AC69, AB16.
- A15 (accepted): the import steps need the write key of the type (`warehouse:item-stock:{fg,rm}:write`), with no new key. Source: the item import runs under `write` (`docs/modules/item/README.md:36`) and the six keys of A3 are accepted. The item issuance import has its own `import` key (`docs/modules/item/issuance/README.md:61`); this default does not add one because an opening balance posts stock as adjust does. The preview needs write too, unlike the item import preview (`item:{type}:read`), because the file posts stock. Applied: BR47, AC72, AB19.
- A16 (accepted): one file loads one Warehouse of one item type, the Warehouse is picked on the first step, the columns are SKU and QTY, and the file posts GOOD only. The template has every live SKU of the type with an empty QTY, and a row with an empty QTY is skipped. Source: the issuance import chooses its period and channel on step 1 and its template lists every eligible SKU (issuance README BR8); the old stock import had one column per Warehouse and was removed. Applied: BR41, BR42, AC64, AC65.
- A17 (accepted; superseded for S7d on the live model, 2026-12-02): the IN rows post in the current Asia/Jakarta month, fixed at the preview. There is no month choice. Source: adjust accepts the current month and the 6 months before it (BR14), and an opening balance is entered now. Applied: BR44, AC77. Now: the rows post at the posting time of the worker, with no month at the preview (item stock live BR4, ADR 0023 decision 3; BR44, AC65, AC84).
- A18 (accepted): the limits are 5 MiB checked before parsing and 10,000 data rows, and execute posts the valid rows and leaves the error rows. Source: the item import (`docs/modules/item/api.md:19`, S06; item README BR10). Applied: BR46, AC71.

### Session 2026-12-02 (S7d on the live model)

SA re-checked every S7d row (BR41–BR47, AC64–AC77, AB16–AB19) against [item stock live](../item-stock-live/README.md), ADR 0023, and the code at `d178e31a6`. The findings are in "Problem and impact → Weak points of S7d on the live model". The questions of the session reached the user through the orchestrator. The items that SA did not ask are ASSUMPTION rows (A19–A21), shown at the Ready stop and accepted there.

- Q1 (the reason text of an import movement) → A: "'Impor saldo awal' (Recommended)" (user, 2026-12-02, round 1). The reason text of every import movement is "Impor saldo awal". The menu name stays "Import Saldo Awal" (A22).
- Q2 (the QTY number format) → A: "kom juga desimal saja deh supaya mudah jadi nantinya user supaya tidak salah kita kasih deskripsi yang cukup jelas ya" (user, 2026-12-02, round 1). QTY accepts the dot and the comma as the decimal separator, and the import page shows a clear description of the number format (A23). The orchestrator closed the ambiguity with these conditions, recorded as part of the answer: at most one separator in a cell, and no thousands separator; the decimal limit is checked on the raw text before the number conversion (FG accepts no separator, RM at most 2 digits after it), so "1.000" and "1,000" are errors on both screens and never become 1; an exponent, a sign, a space inside the number, and a formula start character stay errors; step 1 "Unggah" shows a short Indonesian format help text and the row error names the cause (the exact wording goes in `ui.md`). Applied: BR42, AC67, AC88, AB18.
- Q3 (the CSV delimiter, asked by the orchestrator from weak point S7d-17) → A: "Koma atau titik koma (Recommended)" (user, 2026-12-02, Ready stop). The file accepts a comma or a semicolon as the column delimiter. The header line sets it ("SKU,QTY" or "SKU;QTY", after A19), and one file uses one delimiter. An Excel file saved with Indonesian regional settings ("SKU;QTY", "GOR-30;2,5") is accepted as it is. The template stays comma-delimited. In a comma file, a comma decimal needs quotes ("2,5"); an unquoted one adds a cell, and the file answers 400 "Format CSV tidak valid" (A24). Applied: BR46, AC71, AC88, AB18, weak points S7d-17 and S7d-18.
- Ready stop (user, 2026-12-02): "ya". The user accepted A19, A20, and A21.
- A19 (ASSUMPTION, accepted by the user at the Ready stop): the header is compared after a trim and in upper case, as the issuance import does (`issuance/import/import.schema.ts:51`). Applied: BR41, AC71.
- A20 (ASSUMPTION, accepted by the user at the Ready stop): the template holds at most 10,000 rows (the import cap, BR46). With more live items, the template answers 400 with no file. Applied: BR41, AC87.
- A21 (ASSUMPTION, accepted by the user at the Ready stop): the opening shows as "Masuk" of the month of the import. A past month stays 0. No back-dated opening (ADR 0023 decision 3, item stock live round 1, Q4). Applied: BR44, AC84.
- A22 (user answer, Q1): the reason of an import movement is "Impor saldo awal". The feature name "Import Saldo Awal" and the toast "Saldo awal selesai." stay. Source: user; item stock live `ui.md:47`, `:50`, `:51` (the term "Saldo awal" already means the balance at the start of a range). Applied: BR44, AC65, AC84. Replaces the fixed text of SOP decision 21 and the hint at `ui.md:161`.
- A23 (user answer, Q2): see Q2. Applied: BR42, AC67, AC88, AB18, weak points S7d-14 and S7d-17.
- A24 (user answer, Q3): see Q3. Applied: BR46, AC71, AC88, AB18.
- Superseded: A17 (month fixed at the preview) and AC77. Kept: A14, A15, A16, A18 (accepted 2026-11-30).
- Removed numbers: none. AC84–AC89 are new (AC89 from design review r2, F2).

## Definition of Ready check

`feature-discovery/references/coverage.md` §4, checked on 2026-11-30 after round 4. The S7d re-check of 2026-12-02 follows in "Ready".

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | `Problem and impact` names the problem, the actors, the outcome, and the success signal | Pass | Problem and impact |
| 2 | Every coverage category is `Clear` or `N/A` (or "cukup" with `ASSUMPTION` rows) | Pass | Coverage: 13 Clear |
| 3 | Every `BRn` has at least one `ACn` and passes §2 | Pass | BR1 AC1; BR2 AC2; BR3 AC3; BR4 AC4; BR5 AC5, AC6; BR6 AC7; BR7 AC8; BR8 AC9; BR9 AC10; BR10 AC62; BR11 AC12, AC13; BR12 AC14, AC33; BR13 AC15, AC34; BR14 AC16; BR15 AC17; BR16 AC18; BR17 AC19; BR18 AC20; BR19 AC21; BR20 AC1, AC36; BR21 AC22, AC59; BR22 AC23; BR23 AC24; BR24 AC25; BR26 AC18, AC19; BR27 AC27; BR30 AC22, AC37; BR31 AC17, AC15; BR32 AC39; BR33 AC36, AC63; BR35 AC60; BR36 AC49–AC55, AC61; BR37 AC56–AC58; BR38 AC59, AC65; BR39 AC22; BR40 AC60; BR41 AC64, AC65; BR42 AC65–AC67; BR43 AC68, AC69; BR44 AC65, AC70, AC77; BR45 AC73; BR46 AC71, AC76; BR47 AC72, AC74, AC75; BR48 AC78–AC83 |
| 4 | Every question is answered or is an `ASSUMPTION` row | Pass | Rounds 1–4 and the design Q1–Q4 are answered. The S7d defaults A14–A18 are accepted answers (user, Ready stop re-run) |
| 5 | Each `Practice:` default has a source, or the question said `[Guessing]` | Pass, with a note | Every `Practice:` line has a URL; sources read as summaries. The one line without a source (month rows) is [Guessing] |
| 6 | Stock, money, or posted documents → the `Abuse cases` rows exist | Pass | AB1–AB20 (AB4 cross-scope, AB16–AB19 for the import, AB20 for the Warehouse guard, AC41, AC54, and AC75 for 429) |
| 7 | No rule assumes an organization boundary or isolation between deployments (S09) | Pass | No BR names an organization or tenant |
| 8 | The feature fits the tier; if not, the split is proposed | Pass | Tier Full. The split S7a, S7b, S7d, S7c is in "Slices" |

Result: the Definition of Ready holds, with no open ASSUMPTION row (A14–A18 accepted by the user at the Ready stop re-run, 2026-11-30).

## Ready

Ready: 2026-11-30, Mikael (SA) — the Definition of Ready holds (`feature-discovery` step 7). The user answered "Ya, terima A14–A18" at the Ready stop re-run, after the reopen of the model (Clarifications → Reopen 2026-11-30). The Ready line of the earlier model and its hand-off note are void; this one replaces them. The split is S7a, S7b, S7d (this job) and S7c later (Slices). No ASSUMPTION row is open.
Next: ARC

### Ready, S7d on the live model (2026-12-02)

Ready: 2026-12-02, user (S7d on the live model)

The user answered "ya" at the Ready stop and accepted A19, A20, and A21. Summary of the stop: S7d on the live model, 7 rules (BR41–BR47), 18 examples (AC64–AC76 and AC84–AC88, with AC88 as the number-format and delimiter case; AC77 is superseded), 3 ASSUMPTION (A19–A21). The Definition of Ready holds for the S7d delta: every BR has an AC (Coverage of S7d, C4), every rule that rejects has a negative AC, every question is a user answer (A22, A23, A24) or an accepted ASSUMPTION, all 13 categories are Clear, and the Abuse cases rows AB16–AB19 exist. The rows A14–A18 of 2026-11-30 stay as marked (A17 superseded). The earlier Ready line of 2026-11-30 and its hand-off note stay for S7a, S7b, and the other rows.
Next: ARC (the SA hand-off note is in `/tmp/item-stock-s7d/sa-handoff.md`; `ARC` copies it into the plan).

### SA hand-off note (2026-11-30)

SA executor: claude:sonnet (Orca worker).

Self-review, part A (`feature-design` step 6), run on the README and `ui.md` after round 4:
- Every user answer appears in the docs: the reopen quotes, rounds 1–4, the design answers, and the Ready stop re-run are in Clarifications, and each entry names the rows it changed. Pass.
- No rule or term is invented: BR34–BR37 and BR41–BR47 trace to a user answer or to an accepted default (A14–A18, accepted). The UI words "Minus", "Terposting", and "Dibalik" and the Indonesian texts in `ui.md` → Messages are SA proposals for the design review. Pass, with those proposals.
- Each acceptance criterion can be tested or checked as a QA black-box case: AC1–AC83 (removed numbers are not reused). AC41, AC54, and AC75 are QA black box only (L190). Pass.
- Each screen has a Screen flow entry and an `Elements` table: the two item stock screens (Daftar, Ringkasan), the Filter dialog, the Adjust and Reject panels, Riwayat Reject, the document page, the Detail Gudang tab, and the import wizard. No permission matrix cell is empty (13 actions × 7 roles). Pass.
- `ui.md` has the Screen design decisions table before the first `Elements` table (L326). Pass.
- README AC rows name their screen (route, panel, or `-`). Pass.

Open questions for `ARC`: the section "Open questions for ARC" below holds the full list. The main groups are: the storage shape of item stock (balance rows, movements, condition documents, idempotency), the keys and checks of the new tables, the item ledger code and its lock order with the `items` row, the role check of a Warehouse, the delete guard and the retention job, the report endpoints (BR36), the reject pages (BR37), the import "Saldo Awal" (BR41–BR47: contract, queue, worker, idempotency key, the batched balance check), the permission keys and the grant migration, the route segment and the active-menu exclusion, and the dependency on `feature/item-ui-revisions` (not merged into `staging`: the plan waits for that merge or reuses the existing components). Items for the plan, not for ARC: the S1 docs that still name the SKU as the mapping key (Open items).

## Open items

- The S1 docs still name the SKU as the mapping key: `docs/modules/item/README.md` (BR3, T6, A6, Clarifications 2026-11-27) and `docs/modules/item/slices-todo.md` (S1 expand text, §4 to §8, S0.2, D1, D2, D3, D11, D14) say "SKU = old FG code or RM barcode" and "the later mapping key". The user dropped the mapping key idea on 2026-11-30. These files are not changed here. Owner: ARC and the plan.
- The slices S3b, S4, S8, S10, S11 were planned to map history through the SKU (item README T6). They now read and post item stock only, with no history map. Owner: ARC and the plan.
- `docs/modules/item/purchase/README.md` and `docs/modules/item/issuance/README.md` mention the SKU as the mapping key. Same owner.

## Open questions for ARC (answered)

ARC answered every question on 2026-11-30. No question went to the user: each answer follows a rule, a precedent in the
code, or an accepted answer, and none changes what the user sees, except row 17 of SOP decisions. The user decided that one as BR48 (Clarifications → Warehouse guard).

| Question (SA, 2026-11-30) | Answer | Where |
|---|---|---|
| The storage of item stock: balance rows, movements, condition documents, idempotency columns | Four tables: `item_stock_balances` (one row per item, Warehouse, condition, month), `item_stock_movements`, `item_stock_condition_documents`, `item_stock_document_attachments`. Idempotency columns on the movement and on the document | `data.md`; SOP 1, 2, 4, 6, 8 |
| Keys and checks of the new tables | Restrict foreign keys, composite `(item_id, item_type)` key, the unique keys, and the CHECKs (qty ≥ 0, FG whole, movement arithmetic, idempotency all or none, document shape). No CHECK ties a row to a Warehouse type | `data.md` → Data rules; SOP 3, 5 |
| The ledger code: copy or generalize | A new file `lib/item-stock-ledger.ts`; the old ledger does not change | `flow.md` → Item ledger; SOP 9 |
| The lock order and the other writers of `items` | Warehouse `FOR SHARE`, `items` `FOR UPDATE`, balances. The table lists every writer of `items` and `warehouses`. No cycle | `flow.md` → Lock order; SOP 10 |
| The role check of a Warehouse | The check also reads item stock under the role change lock | `flow.md` → Changes to old code; SOP 12 |
| The delete guard and the retention job | Restrict FK; 409 `ITEM_HAS_STOCK` (told apart from `ITEM_HAS_ISSUANCE`); retention query skips such an item. A Warehouse gets the same guard, BR48 (SOP 17) | `flow.md`; SOP 13, 17 |
| Report endpoints (BR36) | Four `POST` routes per type, strict body without selection, 50,000 cap, shared CSV serializer in `lib/table-report.ts`, `logActivity`, rate limit 30 per minute per account and IP | `api.md`; SOP 16, 22 |
| Reject pages (BR37) | Routes under `/fg/reject`, read and reject keys together, attachment upload after the create, no delete route, labels "Terposting" and "Dibalik" | `api.md`; SOP 7, 18 |
| The `locations` lookup | `GET /{T}/locations`: live STANDARD Warehouses, not QC, not in transit, not in Trash | `api.md` |
| The import contract, queue, and Redis keys | `import.schema.ts` constants, `QUEUES.ITEM_STOCK_IMPORT`, three Redis keys, chunks of 500, lock per Warehouse and type | `flow.md` → Import; `data.md` → Import state; SOP 19 |
| The idempotency of the import | Execute: idempotent by `import_id` (Redis status and `jobId`), no stored key. Row movement: `UUIDv5(ITEM_STOCK_IMPORT_KEY_NAMESPACE, import_id + ":" + item_id)`, scope `ITEM_STOCK_IMPORT`; `posting_group_id = import_id` with a unique key | `flow.md` → Import; SOP 8 |
| The batched BR43 check | One query per preview and one per chunk (`balances UNION movements` by item ids and Warehouse); the chunk query runs under the Warehouse and item locks | `flow.md` → Import |
| `write` or `import` keys (A15) | `write`; no new key | SOP 20 |
| The reason text and the activity log | "Saldo awal" (changed for S7d on the live model, 2026-12-02: "Impor saldo awal", A22); one log row for the preview and one for the execute, with counts only | SOP 21 |
| Dependency on `feature/item-ui-revisions` | Recorded; S7a waits or reuses components; the backend tasks may start first | `flow.md` → Rollout; SOP 25 |
| Route segment, reserved slug, active-menu exclusion | `item-stock` is reserved and excluded from "Daftar Gudang" | `flow.md`; SOP 23 |
| Permission keys and the grant migration | Registry, levels, dependencies, Role editor scope, grant by `array_append` | `flow.md`; SOP 14 |
| Note for S4 | Kept: QC writes HOLD to item stock through the ledger and adds the source columns to the condition document | `flow.md` → Notes |
| S7c discovery notes | Kept in `flow.md` → Notes for S7c, S4, S3b | `flow.md` |
| The retention topics of the old model | Not applicable (the old stock is not read) | - |

## ARC design check (feature-design step 6, part B)

Run on 2026-11-30 on the whole folder.

- [x] Permission keys, delete strategy, and contract compatibility are decided (SOP 5, 13, 14, 17; `api.md` → Contract changes: additive, no breaking change).
- [x] `data.md` names the database constraint of each new invariant (Data rules 1–10). The tables are new, so no flag column is needed (L223).
- [x] Each permission key and status name agrees in every file of the folder (L224). Keys: `warehouse:item-stock:{fg,rm}:{read,write}`, `…:fg:reject`, `…:fg:reverse-reject`. Statuses: `POSTED`, `REVERSED` (document); `QUEUED`, `RUNNING`, `DONE`, `FAILED` (import).
- [x] Consumer rule: every data name in the `Elements` tables of `ui.md` has a source in `api.md` (Response shapes). The stock tab row uses `sku` and `item_id` (the old tab used `code`), and `ui.md` names the new tab path and the Daftar row fields of `api.md`.
- [x] SOP decisions lists every choice with its rule IDs (25 rows).
- [x] L267: no screen of this module signs off on a view, so no fingerprint is needed (`flow.md` → L-rule results).
- [x] Each cited rule ID was read in its row and each clause is covered (`flow.md` → L-rule results, L226).
- [x] The lock of each check before a side effect is stated; the attachment upload has a cleanup and a planned test (`flow.md` → Checks before a side effect, L233).
- [x] The design part of the `module-documentation` checklist passes. The open point of the first run (the proposal BR48) is decided by the user and applied (2026-11-30, Clarifications → Warehouse guard).

Re-run on 2026-11-30 after BR48 (user: "Ya, lindungi gudang"), on the touched lines only:

- Part A: the user answer is in Clarifications → Warehouse guard. BR48 traces to it and to BR19. AC78–AC83 each can be tested or checked as a QA black-box case (AC83 is a UI test). The screen `/warehouse` Sampah has its Screen entry and an `Elements` table in `ui.md`; no permission matrix cell is empty. No ASSUMPTION row was added. Pass.
- Part B: keys `warehouse:read`, `warehouse:delete`, `warehouse:update`, `warehouse:restore` exist in `permissions.ts`, and no new key is added (L224: grep in the folder agrees). The error code `WAREHOUSE_HAS_ITEM_STOCK` and the fields `deleted` and `skipped` agree in README, `api.md`, `flow.md`, `data.md`, and `ui.md`. Consumer rule: every data name of the new `Elements` table has a source in `api.md` → Changed Warehouse endpoints. SOP row 17 lists BR48 and the rule IDs. L226: D11 (delete strategy per table: `data.md` → Delete strategy), D13 (the foreign key and the named constraints), D14 (the lock of the check is the `FOR UPDATE` of Clean Trash; `flow.md` → Clean Trash of Warehouses), E03 (the foreign key error maps to a business error; the read of step 2 runs under the lock and the foreign key stays the backstop). L233: the check "a trashed Warehouse has item stock history" has its lock in `flow.md` → Checks before a side effect. L346: the restore writer and Clean Trash are in the writers table. Pass.

## Open questions for ARC, S7d on the live model (answered 2026-12-02)

ARC answered the ten questions of the SA hand-off (`/tmp/item-stock-s7d/sa-handoff.md`). No question went to the user: each answer follows a rule, a precedent in the code, or an accepted answer, and none changes a BR or an AC. The weak point ids are those of "Weak points of S7d on the live model".

| # | Question (SA, 2026-12-02) | Answer | Where |
|---|---|---|---|
| 1 | S7d-1: the BR43 query runs before the key lookup, so a retry counts the first attempt as skipped | Look up the row keys first. Excluding the posting group from the BR43 query does not work, because the BR43 query also reads the balance rows of the first attempt | `flow.md` → Import → Retry order, Steps; SOP 26 |
| 2 | S7d-2: the ledger takes one `request_hash` per call | One hash per import: SHA-256 of `["item-stock-import", import_id, item_type, warehouse_id, fingerprint]`, with the fingerprint of the sorted JSON tuples `[item_id, qty text]` of the valid rows (design review r1 F1) | `data.md` → Import state; `api.md` → Behavior rules; SOP 27 |
| 3 | S7d-3: dead `period_month` | Removed from the preview response and the stored preview; the contract changes row says so | `api.md` → Response shapes, Contract changes; `data.md` → Import state |
| 4 | S7d-13: the status poll limit and the template limit | Status and preview reload 120 per minute in their own budget. Template 30 per minute per account and per IP. Preview and execute 10 per minute | `api.md` → Behavior rules → Rate limits; SOP 22 |
| 5 | S7d-18: where the delimiter is detected | An optional `delimiter` argument on `ParseCSV` and one function `DetectCsvDelimiter`, both in `lib/csv.ts` | `flow.md` → Import → Delimiter; SOP 28 |
| 6 | A22: the reason "Impor saldo awal" in SOP 21 and in the Adjust hint | Done in SOP 21. The Adjust hint is an S7d consequence of A22, so `ui.md` row "Alasan" changed | README SOP 21; `ui.md` → Adjust side panel |
| 7 | A20: the code and message of the template cap | 400 `IMPORT_TEMPLATE_TOO_LARGE`, message "Template tidak bisa dibuat: item aktif lebih dari 10.000." The count runs before any row is read | `api.md` → Request rules, Import messages |
| 8 | S7d-10, S7d-11: the worker re-checks | The worker reads the Warehouse (`deleted_at`, `stock_role`) with `FOR SHARE` and each item with `FOR UPDATE` in every chunk, before it posts | `flow.md` → Import → Steps (Chunk b, c); SOP 31 |
| 9 | The paging of the preview table | Virtualized, one table, no pagination (user, 2026-12-02: "Virtualisasi") | `ui.md` → List loading mode |
| 10 | A23: where the raw-text QTY check lives | One function `parseItemStockImportQty` in `packages/shared/src/warehouse/item-stock/import/import-qty.ts` | `flow.md` → Import → QTY text; SOP 29 |

## ARC design check, S7d on the live model (feature-design step 6, part B, 2026-12-02)

Run on the whole folder after the S7d edits. The full result is in `/tmp/item-stock-s7d/arc-design-selfreview.md`.

- [x] Permission keys, delete strategy, and contract compatibility are decided: the write keys of the type (no new key, SOP 20), no new table so no delete strategy changes (D11), and no breaking change because no import code exists (`api.md` → Contract changes, H06).
- [x] `data.md` names the constraint of each invariant the import uses. S7d adds no invariant, so it adds no constraint and no flag column (L223); `data.md` → Import state lists the existing ones.
- [x] Each permission key and status name agrees in every file (L224): `warehouse:item-stock:{fg,rm}:write` for the import; `QUEUED`, `RUNNING`, `DONE`, `FAILED`.
- [x] Consumer rule: every import endpoint names its consumer, and every data name of the import `Elements` table has a source in `api.md` → Response shapes. The status gained `failed_reason` for the States row "a failed job shows its reason".
- [x] SOP decisions lists every S7d choice with its rule IDs (rows 8, 19–22, 24, 26–33).
- [x] L267: no screen of the import signs off on a view. The execute posts the entries of an immutable preview, and the worker checks the state again.
- [x] Each cited rule row was read and each clause is covered (`flow.md` → L-rule results of the S7d import). Two named deviations: S01 puts a preview and a status under `read`, and A15 (accepted) sets `write`; S18 writes a log row for a report export, and the template, like the issuance template, writes none (A04, BR47 names the preview and the execute only).
- [x] The lock of each check before a side effect is stated (`flow.md` → Checks before a side effect).
- [x] When the design restates an existing rule, the path and line are quoted and the polarity is checked (L360: `stock.service.ts:425`, `item-stock-ledger.ts:205`).
- [x] The design part of the `module-documentation` checklist passes. Open points for the owners: `SA` adds Messages for `failed_reason`, for the header text with a column name, and for the empty-QTY skip (`api.md` → Import messages). Line 3 of this file said that `data.md`, `api.md`, and `flow.md` hold the old S7d text; SA updated it on 2026-12-02 (done). The Messages of `ui.md` now hold the texts for `failed_reason`, the header text with a column name, and the empty-QTY skip (done, SA 2026-12-02).

Re-run on 2026-12-02 after DESIGN review r1 (`docs/reviews/2026-12-02-item-stock-opening-import-design-r1.md`), on the touched lines: F1 (the request hash binds a content fingerprint, SOP 27, `data.md`, `flow.md`, `api.md`), the split of `IMPORT_FILE_INVALID` into `IMPORT_FILE_INVALID` and `IMPORT_FILE_EMPTY`, and the wording rule for "Qty" and "Jumlah" (`api.md` → Import messages; SA applied it in `ui.md`, ARC aligned `api.md` and `flow.md`). Part B: pass. The result is appended to `/tmp/item-stock-s7d/arc-design-selfreview.md`.
