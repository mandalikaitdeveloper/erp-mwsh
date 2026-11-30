# Item stock

Status: discovery REOPENED on 2026-11-30 (user: the item master is a fresh start). The Ready line of the earlier model is void. Not Ready; the orchestrator runs the Ready stop again. No plan yet.
Owner modules (proposed; the module `warehouse` is decided, round 1, Q2): backend `apps/api/src/modules/application/warehouse/item-stock/`, contract `packages/shared/src/warehouse/item-stock/`, frontend `apps/web/src/features/warehouse/item-stock/`. Item stock has its own tables and its own ledger code (BR21).
Base path: `/api/app/warehouse/item-stock` (`/fg` and `/rm` per type). Web route: `/warehouse/item-stock/fg` and `/warehouse/item-stock/rm`.
Plans: none.
Parent: [item module README](../../item/README.md), [slices-todo](../../item/slices-todo.md) §6 "S7 — Stock, stock ledger, and warehouse" (its expand text no longer applies, Clarifications → Reopen).
Neighbors: [transfer](../transfer/README.md), [stock opname](../stock-opname/README.md), [ux-flow](../ux-flow/README.md), [access scope](../access-scope/README.md).
Position: SA (requirements only). The storage shape is for `ARC` (Open questions for ARC).
History: round 1 wrote this file as `docs/modules/item/stock/README.md`; `git mv` moved it here (round 1, Q2). Rounds 1–3 and the design answers built a model that kept the stock in the old tables and mapped items to old records. The user dropped that model on 2026-11-30 (Clarifications → Reopen). This version replaces it.

## Purpose

An item has its own id and no link to `finish_goods` or `raw_materials`. The user enters every FG and RM again as an item, so the old FG and RM records have no relation to items when the item master is finished (user, 2026-11-30). Item stock follows the same rule. It has its own storage and its own ledger, and it starts empty. It has no link to `fg_stocks`, `rm_stocks`, or `stock_movements` of the old records, no old code, no pair rule, and no SKU map.

Stock enters item stock only through item flows and the user's manual input: adjust, reject, and later transfer and opname on items. The old writers (PO receipt, QC, old transfer, old opname, outlet, integration) keep writing the old stock until their own slices move to items. Item stock on staging does not move with them (BR39). Production is not affected: it receives the item master only after the last slice (`docs/modules/item/README.md:179`, `:210`), and the user enters stock fresh then.

The user chose "recipe first, stock discovery in parallel" (S3a on `feature/item-recipe`). RM Recommendation on items (S3b) needs item stock; S3b reads it in its own slice.

## Slices

Tier: Full. The change adds a module surface under `warehouse`, new tables and a ledger, a new contract in `@erp/shared` used by both apps, stock and data integrity, and cross-module behavior (`docs/ai-development-flow.md` §2).

The user chose "S7-0 + S7a + S7b" at the Ready stop (2026-11-30). The reopen changes the cut. The proposal below replaces it; the orchestrator shows it at the next Ready stop. One requirement document serves all parts. A row of S7c carries "S7c" in its status or "Covered by" column.

S7-0 (the helper that moves the old stock SQL behind `lib/stock-ledger.ts`, S0.2 of slices-todo) is dropped. It existed so that an item layer could address the old stock tables. Item stock does not touch them now, and the old files stay unchanged, so the helper has no purpose here. The old files change in one place only: the role check of a Warehouse also looks at item stock (BR18).

| Part | Scope | Needs | Rows |
|---|---|---|---|
| S7a | Item stock storage and ledger (post, read by month, lock by item), the two screens with "Daftar" and "Ringkasan" and their CSV and Print PDF, the stock tab of Detail Gudang, adjust (side panel), the permission keys and the grant, the menu, the role lock, the delete guard of items | nothing | BR1–BR7, BR9, BR10, BR14, BR18–BR24, BR26, BR27, BR30, BR32, BR33, BR35, BR36, BR38–BR40; AC1–AC8, AC10, AC16, AC18–AC25, AC27, AC36, AC37, AC39, AC41 (adjust), AC49–AC55, AC59–AC63; AB1–AB4, AB6, AB8, AB10, AB13–AB15 |
| S7b | FG reject: the reject side panel, the pages "Riwayat Reject" and the reject document, the condition documents that hold the item | S7a | BR15, BR31 (condition document), BR37; AC17, AC41 (reject), AC56–AC58 |
| S7c (later) | Transfer, opname, and carry on items: the in-transit Warehouse, the freeze of a Warehouse during an opname, the item picker, the opname list. A small discovery runs first (it also decides how the first balance enters if Q1 picks the opname) | S7a (S7b is not needed) | BR8, BR11, BR12, BR13, BR31 (transfer, opname); AC9, AC12–AC15, AC33, AC34; AB5, AB9 |

Order: S7a, then S7b and S7c (separate folders, two worktrees). BR16 (QC), BR17 (outlet and integration), and the readers of S3b, S8, S10 move in their own slices and are in no part. Production gets nothing before the last slice (BR22).

## Problem and impact

- **Problem.** The item master (S1, S1b, S2, S2B) has no stock. RM Recommendation (S3b), PO and QC (S4), transfer, and opname cannot move to items without it. The old stock is keyed by `fg_id` and `rm_id`, and the user will not carry it over: items are entered again, and the old FG and RM go away.
- **Who has it.** Warehouse staff and heads (count, transfer, adjust), Inventory Control, planners (RM Recommendation, Forecast), Purchase and QC staff, and the editors who maintain items.
- **Outcome.** The Warehouse staff can adjust and reject the stock of any item at any Warehouse, read it by month, and export it. The stock is one number per item, location, condition, and month, in storage that belongs to items only. Later slices post to the same storage when they move.
- **Success signal.** An editor creates an item, adjusts its stock in two Warehouses, and sees the Daftar, the Ringkasan, and the Detail Gudang tab show the same numbers. A CSV and a Print PDF of both tabs match the screen. The old stock tests pass without a change (AC23), and an old stock write never changes an item balance (AC22).
- **Non-goals.** A link, a map, a sum, or a copy between item stock and the old stock (BR21, BR39). An old code on items (the user rejected it). Release to production before the last slice (BR22). Stock valuation or cost: the old stock tables have no cost column (`schema.prisma:1393-1435`). Outlet stock, until S10 and S11 (Q2). Organization or tenant isolation (AGENTS.md → Open decisions). General items ("Barang Umum", item README Clarifications 2026-11-26). QC, PO, outlet, integration, and forecast paths (round 1, Q4).
- **Affected modules and data.** In S7a and S7b: `warehouse` (new item stock, the role check of a Warehouse), `item` (the delete guard of items, the retention job), the permission registry and roles (new keys), the sidebar. New tables for item stock. Later: `purchase`, `qc`, `forecast`, `outlet`, `integration`, and S7c.

### Weak points of the request

1. **Two stocks exist side by side until the last slice.** The old writers keep posting to the old stock. Item stock on staging is manual input and test data until each writer moves. S3b, which reads item stock, sees only what the user entered until S4 moves PO and QC. The user accepts this (reopen). [Certain]
2. **The first balance needs a path.** The fresh start empties item stock. The dev master has 374 FG and 451 RM, and about 1,122 item and Warehouse pairs hold a balance in 2026-11 (141 to 285 items in each of six Warehouses). An adjust per pair is a lot of manual work. Q1 asks how the first stock enters. [Certain, development data]
3. **The S1 docs still name the SKU as the mapping key.** `docs/modules/item/README.md` (BR3, T6, A6) and `slices-todo.md` say SKU = old FG code or RM barcode, "the later mapping key". The user dropped that idea on 2026-11-30. Those files are not changed here; this is an open item for ARC and the plan. [Certain]
4. **Outlets.** The old FG adjust and reject accept an outlet, and 33 outlets exist in the dev data. Outlet stock is S10 and S11. Q2 asks whether outlets are item stock locations now. [Certain]
5. **The data is from the development database.** It holds no transfer, no opname document, and no HOLD or REJECT stock. Production volume is unknown, and the user enters it fresh. [Certain]
6. **The research has limits.** The sources are vendor documents and practitioner posts, read as search result summaries. No source says that mainstream ERP stores one balance row per month. The monthly rows are a local choice (user decision, 2026-11-13). [Guessing]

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
- The stock CSV import was removed because it set a balance with no count document and no second check (commit `79ae8a3cc`; opname README → Problem and impact). → Q1 weighs it.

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

The four opening-stock sources agree on the shape: the first stock is a posted document or a counted adjustment per location, never a silent overwrite of a balance. Q1 uses this.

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

For Q1 (the first stock): adjust IN per item and Warehouse with the reason "Saldo awal", and let the first item opname (S7c) set the counted balances. This adds no new feature in S7a. The four opening-stock sources use a posted adjustment or a count, and the repo removed a direct balance import for lack of a second check.

For Q2 (outlets): Warehouses only until S10 and S11. The outlet stock is POS-managed (BR17), and 33 outlets would add 33 columns to the list.

## Actors and permissions

Keys follow the module `warehouse` (round 1, Q2) and the names accepted in round 3, Q4 (A3). The grant is a data migration: each role that holds an old key gets the matching new key at the same action, as item README BR15 did.

| Actor | Can | Permission key | Level | Scope (S05) | Status |
|---|---|---|---|---|---|
| Inventory user | Read FG item stock (Daftar, Ringkasan, reports) | `warehouse:item-stock:fg:read` (old `inventory:fg-stock:read`) | view | all Warehouses | decided |
| Inventory user | Adjust FG item stock | `warehouse:item-stock:fg:write` (old `inventory:fg-stock:write`) | manage | all Warehouses | decided |
| Inventory user | Reject FG item stock and reverse it | `warehouse:item-stock:fg:reject`, `warehouse:item-stock:fg:reverse-reject` | full | all Warehouses | decided |
| Inventory user | Read RM item stock (Daftar, Ringkasan, reports) | `warehouse:item-stock:rm:read` (old `inventory:rm-stock:read`) | view | all Warehouses | decided |
| Inventory user | Adjust RM item stock | `warehouse:item-stock:rm:write` (old `inventory:rm-stock:write`) | manage | all Warehouses | decided |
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
- The role lock and the delete guard of items, and the retention job skip (S7a).
- FG reject with its two pages (S7b).
- Transfer, opname, and carry on items (S7c, later, with its own small discovery).

Out of scope:
- Any link, map, sum, or copy between item stock and the old stock, and any old code on items.
- Release to production before the last slice (BR22).
- Changes to the old stock screens, keys, writers, and readers (BR30), except the role check (BR18).
- QC incoming, issue, handover, and the PO receipt reversal (S4); outlet and integration (S10, S11); forecast and RM Recommendation readers (S3b, S8). They move in their own slices (BR26).
- Outlets as item stock locations (Q2 recommends this).
- Stock valuation and cost.
- A change of the exact-month rule (user decision 2026-11-13; ARC may still pick the row structure).

## Business rules

Rows carry an old behavior of the code (L327) unless the status says "decided" or "pending". Removed rows are listed after the table.

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | Item stock is kept per item, location, condition, and month. A location is a Warehouse. Outlets follow Q2. | old model (`schema.prisma:1393-1435`); rm-stock README BR1; user, reopen 2026-11-30 | DB unique key | carried; outlets pending (Q2) |
| BR2 | The conditions are GOOD, HOLD, and REJECT. Adjust writes GOOD. Reject moves GOOD to REJECT. Only QC writes HOLD (S4), so no item holds HOLD before S4. Any item type may hold any condition. | old CHECKs (old tables); QC README; S4 | service | decided |
| BR3 | The quantity of an FG item is a whole number. The quantity of an RM item has at most 2 decimals. | user round 1, Q3 (precision part, kept); `stock-ledger.ts:128-130` | service + CHECK | decided |
| BR4 | Every item stock change is one posting through the item ledger: a signed delta, one movement row with qty before and after, a reason, and the actor. No writer sets a balance directly. | `stock-ledger.ts:270-332`; opname README | service | carried |
| BR5 | A posting never makes a balance negative in the current or any later month. This slice has no exception. | `stock-ledger.ts:140-146` | service + CHECK | carried |
| BR6 | A posting in a month without a row opens that month at the latest earlier balance. Every later month moves by the same delta. | `stock-ledger.ts:262-269` | service | carried |
| BR7 | Every item stock read uses the rows of its own month. A month without a row reads 0 and shows "Belum SO bulan ini" with the last balance. | user, 2026-11-13; rm-stock README BR9, BR10 | read | carried |
| BR8 | A Warehouse with an active item stock opname refuses every other item posting. | `stock-ledger.ts:187-207`; opname README BR9 | service | carried; S7c |
| BR9 | A posting that carries an idempotency key stores it. The same key and payload return the first result. The same key with another payload is refused. | `stock-ledger.ts:380-434` (S11) | DB unique + service | carried |
| BR10 | "Tersedia" is the GOOD balance at Warehouses other than the QC Warehouse. HOLD and REJECT are not available. The Forecast reads this in S3b and S8, not here. | `forecast.stock.shared.ts:31-36` | read | carried |
| BR11 | Item stock between Send and Receive sits in "Dalam Perjalanan" and counts as stock. A daily job writes its month row, with no movement. | ADR 0009 decisions 2, 5, 6 | service + job | carried; S7c |
| BR12 | A transfer document holds items of one type: FG items only, or RM items only. A truck with both needs two documents. It moves stock between two live STANDARD Warehouses along a "Dipasok dari" route. The Warehouse type does not have to match the document type. | transfer README BR1; `transfer.shared.ts:259`; user round 2, Q3; user round 3, Q3 | service | decided; S7c |
| BR13 | An item stock opname lists the items of the Warehouse type, plus any other item with a nonzero balance there. It snapshots the GOOD balance at "Mulai hitung", counts blind, and posts the difference through the ledger after approval. The surplus of an item with a zero balance, outside the list, is recorded by an adjust IN. | `count.service.ts:44-71`; opname README Purpose; user round 3, Q2 | service | decided; S7c |
| BR14 | Manual adjust posts GOOD IN or OUT for a live item at any live STANDARD Warehouse. It refuses the QC Warehouse, the system "Dalam Perjalanan" Warehouse, and a month older than the 6 months before the current month. | `fg/stock/stock.service.ts:227`, `:498`; `rm/stock/stock.service.ts:243`, `:501`; opname README → Codebase findings; user round 2, Q3 | service | decided |
| BR15 | FG reject moves GOOD to REJECT with a condition document at any live Warehouse except the QC Warehouse. A reversal restores it once. Reject is for FG items only, as today. | `reject.service.ts:102`, `:111-113`, `:265`, `:327`; `schema.prisma:1503` (`reversal_of_id` unique) | service + DB | carried |
| BR16 | A PO receipt goes to HOLD at the QC Warehouse. A quality decision moves HOLD to GOOD or REJECT. A handover moves GOOD to the destination Warehouse. | `incoming.service.ts:828`, `:1504`; `handover.service.ts:727` | service | moves in S4 (user round 1, Q4) |
| BR17 | An integration client posts FG documents at its outlets. The Integration API reads outlet FG stock. | `stock-document.service.ts:200`; item README BR18 | service | moves in S11 |
| BR18 | A Warehouse role cannot change after any stock row or movement exists, including item stock. | `warehouse.service.ts:84-100` | service | carried |
| BR19 | An item with stock history cannot be deleted permanently. Clean Trash skips it. The FK from the item stock rows to the item is Restrict. The retention job of items skips an item with stock history. | `fg.service.ts:741-753`; `item-trash.shared.ts:66`; Odoo practice | service + FK | carried (user round 3, Q4, A5) |
| BR20 | The stock tab and the two stock screens read item stock by the exact month. The other readers (the transfer picker and the opname snapshot in S7c, the Forecast in S3b and S8) read it when their slice moves. | `forecast.stock.shared.ts`; BR7; user round 1, Q4 | read | decided |
| BR21 | Item stock has its own storage and its own ledger. It has no link to `fg_stocks`, `rm_stocks`, `stock_movements`, `finish_goods`, or `raw_materials`, and no old code, pair rule, sum, or SKU map. The two stocks never meet. | user, reopen 2026-11-30 ("FG dan RM lama sudah tidak ada hubungannya") | design | decided |
| BR22 | The stock slice does not change production behavior. Production keeps the old FG and RM stock until the last slice, then receives the item master with an empty item stock. | item README:179, :210; user, request of 2026-11-30 | release | decided |
| BR23 | Each item stock change writes the activity log. | AGENTS.md → Backend rules | controller | carried |
| BR24 | A user reads the stock of a Warehouse only inside the access scope of the role. | ADR 0008; `docs/product-context.md` (Warehouse access scope) | route + service | carried |
| BR26 | The item ledger offers the functions that later slices call: post by item, read by item and month, lock by item. This slice does not change the code of S3b, S4, S8, S10, and S11. | user round 1, Q4 | lib | decided |
| BR27 | Any item may hold stock at any live STANDARD Warehouse, whatever the Warehouse type. The Warehouse type does not limit the items. | user round 2, Q3 | service | decided |
| BR30 | The old FG and RM stock screens, their keys, and their writers stay live and unchanged. They write the old stock only. Item stock never reads or writes it. | user round 2, Q4; BR21 | route | decided |
| BR31 | An item document (the reject condition document, and in S7c the transfer and the opname) holds the item. It is independent of the old documents. | user round 2, Q4; BR21 | service + DB | decided |
| BR32 | The Warehouse type keeps its other jobs: outlet supply, the QC Warehouse rule, and the list filters. It no longer limits which items a Warehouse holds. | user round 3, Q4, A6; `outlet-supply.service.ts:64`; `warehouses_qc_incoming_type_check` | service | decided |
| BR33 | Item stock has two screens, one for FG items and one for RM items, each with the tabs "Daftar" and "Ringkasan". Both lists are paged with the list window of ADR 0013. Their menu entries sit in the group "Gudang" beside the old entries. The old names return in the last slice. The stock tab of Detail Gudang shows items of both types. | user round 2, Q5; round 1, Q4; round 3, Q4, A7 | UI | decided |
| BR35 | The item stock lists show every live item of the screen type, also an item with no stock. An item with no stock shows 0. | `inventory/fg/stock/stock.service.ts:236-290` (the old list shows every FG); user, design Q2 (reopened: no old code, so no "Belum dipetakan") | API + UI | decided |
| BR36 | The Daftar tab and the Ringkasan tab each have two direct buttons, "CSV" and "Print PDF". Each exports every row that matches the search, the filters, and the month or the month range, with the visible columns in table order. A report is refused above 50,000 rows. A CSV cell that starts with a formula character is escaped. Each report writes the activity log, needs the read key of the screen type, and has a rate limit. | user, design Q3 (option 2) and A13 ("Ya, Ringkasan juga", user 2026-11-30); export-csv skill (S18) | report endpoints + UI | decided |
| BR37 | FG reject documents have two pages. The button "Riwayat Reject" in the header of the FG screen opens the list at `/warehouse/item-stock/fg/reject`. A row opens the document page at `/warehouse/item-stock/fg/reject/$slug`: the document data, the balance change of GOOD and REJECT, the reversal links, the attachments (download), and the action "Balik Dokumen" (reason required, with a confirmation). The reject form stays a side panel. The old UI has no attachment delete; the page adds none. | user, design Q4 (option 1); old behavior of `reject-history-dialog.tsx` and `reject-detail.tsx` (L327); `reject.route.ts:33-65` | UI + route | decided; S7b |
| BR38 | Item stock starts empty. Stock enters only through item flows (adjust, reject, and in S7c transfer and opname) and the user's manual input. How the first stock enters follows Q1. | user, reopen 2026-11-30 ("Nanti saya input baru dengan ITEMS") | design | decided; the entry path pending (Q1) |
| BR39 | An old writer (PO receipt, QC, old transfer, old opname, outlet, integration, old adjust) changes only the old stock. Until its slice moves to items, item stock does not follow it, and no reconciliation exists. | user, reopen 2026-11-30; BR21 | design | decided (a non-goal: no sync) |
| BR40 | A trashed item is hidden from the item stock lists and the stock tab. Its rows stay, and a restore shows them again. | `warehouse/stock/stock.service.ts:31-37` (the old tab hides a trashed item) | read | carried |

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
| AC8 | BR7 | Given an October row of 6 and no November row, when the November stock list opens, then it shows 0 and "Belum SO bulan ini" with the last balance 6 | `/warehouse/item-stock/{fg,rm}` Daftar | route + UI test |
| AC9 | BR8 | Given an item opname in COUNTING at `gfg-sby`, when an adjust posts at `gfg-sby`, then the answer is 409 `STOCK_WAREHOUSE_FROZEN`. The same adjust at `gfg-cbb` succeeds | - | service test (S7c) |
| AC10 | BR9 | Given one idempotency key, when the same adjust is sent twice, then one movement exists and the second answer equals the first. When the second request has another qty, then it is refused | - | service + race test |
| AC12 | BR11 | Given GOOD 10 at `grm-prd`, when a transfer of 6 is sent, then `grm-prd` is 4 and "Dalam Perjalanan" is 6. When `grm-kdn` receives 6, then transit is 0 and `grm-kdn` is +6 | `/warehouse/transfer/$slug` | service test (S7c) |
| AC13 | BR11 | Given 6 in "Dalam Perjalanan" in 2026-11 and no 2026-12 row, when the carry job runs in 2026-12, then 2026-12 holds 6 and no movement is written. A second run changes nothing | - | job test (S7c) |
| AC14 | BR12 | Given a transfer document of type RM and RM item `FO-AAA` with GOOD 10 at `grm-prd`, when 4 go from `grm-prd` to `gfg-sby` (an FG-type Warehouse), then it is accepted. Given `gfg-cbb` is not supplied from `gfg-sby`, then a transfer between them answers 400 `STOCK_TRANSFER_ROUTE_INVALID` | `/warehouse/transfer/new` | service test (S7c) |
| AC15 | BR13 | Given `gfg-sby` with item A at 12 in 2026-11 and item B only in 2026-10 at 7, when "Mulai hitung" runs, then the snapshot is 12 and 7. When B is counted 9, then the approved posting is IN 2. A trashed item is not in the snapshot | `/warehouse/stock-opname/$slug` | service test (S7c) |
| AC16 | BR14 | Given a posting date 7 months back, when an adjust posts, then it is refused. An adjust at `gudang-qc` is refused. Given RM item `GB-2`, when IN 100 posts at `gfg-sby`, then it succeeds | Adjust side panel (`/warehouse/item-stock/{fg,rm}`) | service test |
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

QA scope: black box AC1–AC63 (removed numbers are not reused); white box BR1–BR40 (removed numbers are not reused). AC41 is a QA black box case only: `rateLimiter` skips every request under `NODE_ENV=test` (L190). `feature-plan` copies this line into `Execution Context`.

Removed on reopen: AC11 (moves to S3b), AC26, AC28, AC29, AC30, AC31, AC32, AC35, AC38, AC40, AC42–AC48 (the old code, the map, the pill, and the filter "Pemetaan").

## Abuse cases

The module touches stock, so the section is required.

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Oversell race | 20 parallel OUT 1 against GOOD 1 | One success, 19 `STOCK_INSUFFICIENT`, balance 0, one movement | D12–D14, BR5 | race test | planned |
| AB2 | Double submit | The same adjust key sent twice, in sequence and in parallel | One movement; the second answer equals the first | S11, BR9 | race test | planned |
| AB3 | Tampered quantity | Delta 0, NaN, 3 decimals on an RM, a huge number on an FG | Refused; no balance changes | S10, BR3 | service test | planned |
| AB4 | Cross-scope read | A user reads the stock of a Warehouse outside the scope | 404; not in the list | S09, BR24 | route test | planned |
| AB5 | Freeze bypass | A transfer receive or an adjust at a Warehouse in an item opname | 409 `STOCK_WAREHOUSE_FROZEN` for each path | BR8 | service tests | planned; S7c |
| AB6 | Delete versus posting | Clean Trash runs while a posting writes the same item | The posting commits and the item stays, or the delete commits and the posting fails. Never a stock row without its item | BR19, D14 | race test | planned |
| AB8 | HOLD by adjust | An adjust or reject request names HOLD, or a client sends a condition field the contract does not know | Refused with a validation error; no balance changes | BR2 | service test | planned |
| AB9 | Carry repeat | The carry job runs twice, or parallel to a posting | One row per key; no lost update | J03, BR11 | job test | planned; S7c |
| AB10 | Formula in export | An item name starts with `=`, `+`, `-`, or `@` in the stock CSV of Daftar or Ringkasan | The CSV escapes the cell | BR36, export-csv | export test | planned |
| AB13 | Report bypass | A user without the read key of the type, or a body that names ids or columns outside the screen, calls a report endpoint | 403 without the key. A strict body refuses unknown fields with 422. The server picks the columns it allows | BR36, S01, S10 | route test | planned |
| AB14 | Oversize and flood | A filter that matches more than 50,000 rows, or one user that sends reports without pause | 400 over the cap with no file. 429 over the rate limit | BR36, S18, S06 | service test, QA black box | planned |
| AB15 | Old stock spoof | A client posts item stock with an old FG or RM id, or reads old stock through an item route | Refused: the item routes accept item ids only, and read item stock tables only | BR21, S10 | route test | planned |

Removed on reopen: AB7 (wrong old record), AB11 (map hijack), AB12 (two records, one overdraw).

## SOP decisions

None yet. The storage shape of item stock goes to `ARC` (Open questions for ARC).

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user, reopen 2026-11-30; Problem and impact (problem, actors, outcome, success signal) |
| C2 | Actors, permissions, scope | Clear | Existing keys (`permissions.ts:52-63`, `:134-146`). Six new keys, levels, and grant: user round 3, Q4 (A3). Row scope: ADR 0008 (BR24) |
| C3 | Scope and non-goals | Clear | user, reopen 2026-11-30; rounds 1–3; Scope; Slices. Outlets pending (Q2) |
| C4 | Rules and examples | Clear | BR1–BR40 (removed rows listed), each with at least one of AC1–AC63 (check in "Definition of Ready check"); outlets and the first entry pending (Q1, Q2) |
| C5 | Data, lifecycle, delete strategy | Partial | New tables, no link to old data (BR21); the delete guard (BR19); trash (BR40). The first-entry path waits for Q1; the table shape is for ARC |
| C6 | States and transitions | Clear | Opname, transfer, QC, and condition document states stay as they are (their module docs) |
| C7 | UX flow and list mode | Clear | user round 2, Q5; round 1, Q4; design Q2–Q4; the screens, states, and messages are in `ui.md` |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB15 (removed rows listed); AC5, AC6, AC22, AC37 |
| C9 | Integrations and background work | Clear | The carry job is S7c; QC, outlet, integration, and forecast keep their paths (BR16, BR17, BR39); the retention job skips items with stock history (BR19) |
| C10 | Non-functional, privacy, compliance | Clear | Development scale (Data); production starts fresh (user, reopen); export cap 50,000 (S18, BR36); no personal data |
| C11 | Impact on modules and the contract | Clear | Writers, readers, slices, and the table "Effect of any item in any warehouse". Contract: routes under `/api/app/warehouse/item-stock`, DTOs in `packages/shared/src/warehouse/item-stock/`, six keys, two report endpoints per type, the reject routes |
| C12 | Terminology | Clear | "stok item" and the screen names "Stok FG Item" and "Stok RM Item" are approved (user round 3, Q4, A7); "Saldo awal" is the reason text of Q1 |
| C13 | Completion signal | Clear | AC1–AC63 (removed rows listed); each is an automated test, a UI test, or a QA black box case (AC41, AC54) |

C5 is Partial until Q1 is answered. The coverage rule for Ready allows "cukup" with an ASSUMPTION row (Definition of Ready check).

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
| Round 1, Q5: no opening balance | Re-opened as Q1 below (a fresh start needs a first entry) |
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

ASSUMPTION rows: none open. Q1 and Q2 below are questions; an unanswered question becomes an ASSUMPTION row with its recommended default on "cukup".

## Round 4 questions (waiting for the user)

**Q1 — Saldo awal: Bagaimana stok pertama sebuah item masuk setelah stok item mulai dari nol?**
Kenapa penting: stok item kosong, dan data dev menunjukkan sekitar 1.122 pasangan item dan gudang yang punya saldo di 2026-11 (141 sampai 285 item di masing-masing dari enam gudang). Jawaban ini menentukan apakah S7a punya fitur impor, dan urutan S7b dan S7c. Repo menghapus impor CSV stok lama karena impor itu mengatur saldo tanpa dokumen hitung dan tanpa pemeriksaan kedua.
1. Adjust IN per item dan gudang dengan alasan "Saldo awal"; opname item pertama (S7c) mengatur saldo hitungan (rekomendasi) — tidak ada fitur baru di S7a. Opname memberi dokumen hitung, penghitung, dan persetujuan. Pekerjaan awal banyak sampai S7c jadi. [opname README → Problem and impact; Odoo "Set your Initial Stock", Business Central item journal, ERPNext Stock Reconciliation: saldo awal lewat penyesuaian atau hitungan yang diposting] [Kemungkinan Besar]
2. Tambah impor CSV "Saldo Awal" per gudang sebagai bagian S7d — satu berkas mengisi banyak item, diposting sebagai IN lewat ledger (bukan menimpa saldo), dengan pratinjau dan kunci idempoten per berkas. Pekerjaan BE dan FE bertambah satu bagian. [Odoo: ekspor, isi, impor, validasi; SAP migration cockpit mendukung simulasi sebelum muat]
3. Opname dulu: bangun S7c tepat setelah S7a dan tunda reject (S7b) — saldo awal masuk lewat opname per gudang yang menghitung semua item. Urutan slice berubah; reject datang terakhir. [keputusan user 2026-11-13: hitung stok tiap awal bulan; opname README] [Menebak]

**Q2 — Outlet: Apakah outlet menjadi lokasi stok item di S7a dan S7b?**
Kenapa penting: adjust dan reject FG lama menerima outlet, dan 33 outlet ada di data dev. Stok outlet dikelola POS (S11, S10 membaca). Outlet menambah kolom lokasi di daftar dan satu aturan "outlet dikelola client integrasi" di adjust dan reject.
1. Tidak: hanya gudang sampai S10 dan S11 (rekomendasi) — layar lebih ringkas, panel Reject tanpa pilihan jenis lokasi, dan stok outlet masuk saat slice outlet dan integrasi berpindah ke item. [BR17; `stock-ledger.ts:77-103`; item README T6] [Kemungkinan Besar]
2. Ya: adjust dan reject FG di outlet seperti layar lama — tambah kolom outlet, pilihan jenis lokasi di panel Reject, dan penolakan untuk outlet yang dikelola client integrasi. [`inventory/fg/stock/stock.service.ts:227`, `reject.service.ts:102`; `integrationManagedLocationError`, `stock-ledger.ts:81`]

## Definition of Ready check

`feature-discovery/references/coverage.md` §4, checked on 2026-11-30 after the reopen.

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | `Problem and impact` names the problem, the actors, the outcome, and the success signal | Pass | Problem and impact |
| 2 | Every coverage category is `Clear` or `N/A` (or "cukup" with `ASSUMPTION` rows) | Fail until Q1 is answered | C5 is Partial. On "cukup", Q1 becomes ASSUMPTION A14 with the default of option 1 |
| 3 | Every `BRn` has at least one `ACn` and passes §2 | Pass | BR1 AC1; BR2 AC2; BR3 AC3; BR4 AC4; BR5 AC5, AC6; BR6 AC7; BR7 AC8; BR8 AC9; BR9 AC10; BR10 AC62; BR11 AC12, AC13; BR12 AC14, AC33; BR13 AC15, AC34; BR14 AC16; BR15 AC17; BR16 AC18; BR17 AC19; BR18 AC20; BR19 AC21; BR20 AC1, AC36; BR21 AC22, AC59; BR22 AC23; BR23 AC24; BR24 AC25; BR26 AC18, AC19; BR27 AC27; BR30 AC22, AC37; BR31 AC17, AC15; BR32 AC39; BR33 AC36, AC63; BR35 AC60; BR36 AC49–AC55, AC61; BR37 AC56–AC58; BR38 AC59; BR39 AC22; BR40 AC60 |
| 4 | Every question is answered or is an `ASSUMPTION` row | Fail until Q1 and Q2 are answered | Rounds 1–3 and the design Q1–Q4 are answered. Q1 and Q2 of round 4 are open |
| 5 | Each `Practice:` default has a source, or the question said `[Guessing]` | Pass, with a note | Every `Practice:` line has a URL; sources read as summaries. The one line without a source (month rows) is [Guessing] |
| 6 | Stock, money, or posted documents → the `Abuse cases` rows exist | Pass | AB1–AB15 (AB4 cross-scope, AC41 and AC54 for 429) |
| 7 | No rule assumes an organization boundary or isolation between deployments (S09) | Pass | No BR names an organization or tenant |
| 8 | The feature fits the tier; if not, the split is proposed | Pass, with a proposal | Tier Full. The split S7a, S7b, S7c is in "Slices" (S7-0 dropped) |

Result: the Definition of Ready holds once Q1 and Q2 are answered (or the user says "cukup"). The orchestrator runs the Ready stop again.

## Ready

Not signed. The Ready line of 2026-11-30 and the SA hand-off note held for the earlier model and are void. The orchestrator runs the Ready stop again after Q1 and Q2.

## Open items

- The S1 docs still name the SKU as the mapping key: `docs/modules/item/README.md` (BR3, T6, A6, Clarifications 2026-11-27) and `docs/modules/item/slices-todo.md` (S1 expand text, §4 to §8, S0.2, D1, D2, D3, D11, D14) say "SKU = old FG code or RM barcode" and "the later mapping key". The user dropped the mapping key idea on 2026-11-30. These files are not changed here. Owner: ARC and the plan.
- The slices S3b, S4, S8, S10, S11 were planned to map history through the SKU (item README T6). They now read and post item stock only, with no history map. Owner: ARC and the plan.
- `docs/modules/item/purchase/README.md` and `docs/modules/item/issuance/README.md` mention the SKU as the mapping key. Same owner.

## Open questions for ARC

- The storage of item stock: the balance rows (per item, location, condition, and month, or a running balance per ledger entry), the movement table, the condition document and attachment tables, and the idempotency columns. D3 and D11 of slices-todo are decided by the user: own storage, no polymorphic `entity_id`. The exact-month rule is a business rule (BR7); the row structure is not.
- Keys and checks of the new tables: the FK from the stock rows to `items` is `Restrict` (BR19), the unique key, and the CHECKs: no balance below 0, FG items whole numbers (the composite key `@@unique([id, type])` of `items` can enforce the item type, `schema.prisma:3804`), and the condition values. No CHECK ties a row to a Warehouse type (BR27).
- The ledger code: copy the algorithm of `lib/stock-ledger.ts` into a new file, or generalize the old one. BR30 keeps the old files unchanged, so a new file is the safe default. `lib/` never imports `src/modules/` (A08), and transfer and opname (S7c) call the ledger, so it cannot sit inside one feature.
- The lock order of the item ledger: domain locks, Warehouse `FOR SHARE`, the `items` row `FOR UPDATE`, balance rows (L346; `stock-ledger.ts:55-67`). Check every other writer of `items` (item edit, trash, import) for the new lock.
- The role check of a Warehouse (`warehouse.service.ts:84-100`) also looks at the item stock tables (BR18). This is the one change to old code.
- The item delete guard and the retention job (BR19): the Restrict FK maps to a 409 as `ITEM_HAS_ISSUANCE` does (`item-trash.shared.ts:66`); the retention job of `items` skips an item with stock history.
- Report endpoints (BR36): `POST /report/csv` and `POST /report/print` per item type for Daftar and for Ringkasan, before `/:slug`. Strict body with the filter fields only, the columns the server allows, `REPORT_MAX_ROWS` 50,000, UTF-8 BOM, CRLF, formula escape, `logActivity`, and the rate limit values (AB13, AB14). Per `export-csv`, a new report schema makes this Full.
- Reject pages (BR37): the list and document routes under `warehouse/item-stock/fg/reject`, the read and reject keys required together (as `reject.route.ts:39-41`), the attachment upload after create, the attachment delete route (no UI), and the status words "Terposting" and "Dibalik" for POSTED and REVERSED.
- The lookup `locations` (Filter dialog, Adjust panel, Reject panel). Outlets follow Q2.
- Dependency (orchestrator, 2026-11-30): S7a uses the filter dialog, `ListReportToolbar`, and the quantity side panel of `feature/item-ui-revisions`, which are not merged into `staging`. S7a waits for that merge or reuses the existing components.
- Route segment `item-stock` is a new static sibling of `/warehouse/$slug`; add it to the active-menu exclusion (`sidebar.config.ts:681-683`) and check the warehouse slug rule.
- Permission keys (A3): add the six keys to `permissions.ts`, `permission-levels.ts`, and `permission-dependencies.ts`, and write the grant migration (L243).
- Note for S4: QC incoming and handover still read the Warehouse type for the destination kind and the QC rule (`warehouse-destination.ts:10-13`, `incoming.service.ts:419-422`, `handover.service.ts:274-281`). S4 decides how they use the type once any item may sit anywhere, and writes HOLD to item stock.
- S7c, for its own discovery: in-transit stock and the carry job on the new tables, the opname freeze (`stock_opnames` is an old table; the item opname needs its own document tables or a shared one), the transfer documents that hold the item (the exactly-one-of CHECK of `stock_transfer_items` does not carry over), and how the first balance enters if Q1 picks the opname.
- The retention and stale-row topics of the old model (the 40 old RM rows in FG Warehouses, the production recount script) no longer apply: the old stock is not read.
