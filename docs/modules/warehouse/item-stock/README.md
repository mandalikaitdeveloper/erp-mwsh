# Item stock

Status: ready (2026-11-30); split in S7-0, S7a, S7b (this job) and S7c (later), see Slices. No plan yet.
Owner modules (the module `warehouse` is decided, round 1, Q2; the names are accepted, round 3, Q4): backend `apps/api/src/modules/application/warehouse/item-stock/`, contract `packages/shared/src/warehouse/item-stock/`, frontend `apps/web/src/features/warehouse/item-stock/`. The stock ledger stays in `apps/api/src/lib/stock-ledger.ts`.
Base path: `/api/app/warehouse/item-stock` (`/fg` and `/rm` per type). Web route: `/warehouse/item-stock/fg` and `/warehouse/item-stock/rm`.
Plans: none.
Parent: [item module README](../../item/README.md), [slices-todo](../../item/slices-todo.md) §6 "S7 — Stock, stock ledger, and warehouse", §8 D3, D6, D7, D11, D13.
Neighbors: [transfer](../transfer/README.md), [stock opname](../stock-opname/README.md), [ux-flow](../ux-flow/README.md), [access scope](../access-scope/README.md).
Position: SA (requirements only). D3 and D11 are `ARC` choices (Open questions for ARC).
History: round 1 wrote this file as `docs/modules/item/stock/README.md`. The user chose the module `warehouse` (round 1, Q2), so `git mv` moved it here on 2026-11-30.

## Purpose

An item has its own id and no link to `finish_goods` or `raw_materials` (item README, Clarifications 2026-11-27, round 3). Stock is still kept per FG or RM. This module defines how the stock of an item is kept, changed, and read.

Item stock is transactional data. About 11 files write stock and about 14 files read it. The user chose one item-based layer over the old tables (round 1, Q1). The layer reads and writes the rows of `fg_stocks` and `rm_stocks`. There is one number and no copy. The old tables hold the data until the last slice.

An item may hold stock in any warehouse, FG or RM. The stock of an item is the sum of its old records (round 2, Q1 and Q3). Each item stores its own old code, so the layer finds its old records (round 2, Q2).

The user chose "recipe first, stock discovery in parallel" (S3a on `feature/item-recipe`). RM Recommendation on items (S3b) needs item stock. S3b moves in its own slice and reads through this layer (round 1, Q4).

## Slices

Tier: Full. The change adds a module surface under `warehouse`, a new contract in `@erp/shared` used by both apps, a Prisma change (old code on `items`, item column on new documents), stock and data integrity, and cross-module behavior (`docs/ai-development-flow.md` §2).

The user split the work at the Ready stop (2026-11-30, "S7-0 + S7a + S7b"). This job holds S7-0, S7a, and S7b, in this order, as three PRs into `staging`. S7c comes later with its own small discovery. One requirement document serves all parts. A row of S7c carries "S7c" in its status or "Covered by" column.

| Part | Scope | Needs | Rows |
|---|---|---|---|
| S7-0 | S0.2: the direct SQL on the stock tables of the core files moves behind `lib/stock-ledger.ts`, and the four files that S0.2 omits join it. No behavior change; it can ship alone. It has no screen | nothing | AC23 (all 85 stock test files pass unchanged) |
| S7a | Layer, map, and reads: the item layer (read the sum, post by item, lock by item), the old code on items and its rules, the two item stock screens with "Daftar" and "Ringkasan", the stock tab of Detail Gudang, the permission keys and the grant, the menu, the role lock and the delete guard. S3b can read through it | S7-0 | BR1–BR10, BR18–BR22, BR24–BR28, BR30, BR32–BR36; AC1–AC11, AC18–AC23, AC25–AC30, AC35, AC36, AC39, AC42–AC55; AB4, AB6, AB7, AB10, AB11, AB13, AB14 |
| S7b | Item adjust and reject: the adjust dialog and the reject dialogs on the item screens, the record rule BR29, the condition documents that hold the item | S7a | BR14, BR15, BR23 (adjust, reject), BR29, BR31 (condition document), BR37; AC16, AC17, AC24, AC31, AC32, AC37, AC41, AC56–AC58; AB1, AB2, AB3, AB5 (adjust), AB8, AB12 |
| S7c (later) | Transfer, opname, and carry on items: new transfer and opname documents hold the item, the item picker, the opname list and balance, the carry job. A11 (the opname balance of a pair item) stays open and belongs here. A small discovery runs first | S7a (S7b is not needed) | BR11, BR12, BR13, BR23 (transfer, opname), BR31 (transfer, opname); AC12–AC15, AC33, AC34, AC38, AC40; AB5 (transfer), AB9; A11 |

Order: S7-0, then S7a, then S7b. S7c may run beside S7b after S7a (separate folders, two worktrees). BR16 (QC), BR17 (integration), and the readers of S3b, S8, S10 move in their own slices and are in no part. Production gets nothing before the last slice (BR22).

## Problem and impact

- **Problem.** Stock of FG and RM is kept in two tables (`fg_stocks`, `rm_stocks`) and is keyed by `fg_id` or `rm_id`. A sold good that is bought has two records and two balances (77 pairs). The item master (S1, S1b, S2, S2B) has no stock. RM Recommendation, PO, QC, transfer, and opname cannot move to items without it.
- **Who has it.** Warehouse staff and heads (count, transfer, adjust), Inventory Control, planners (RM Recommendation, Forecast), Purchase and QC staff, outlet and POS integration clients, and the editors who maintain items.
- **Outcome.** The core stock paths of this slice (adjust, transfer, opname, reject, carry, the stock tab, the stock screens) take an item. Later slices move the other paths to the same layer. After the last slice, the old FG and RM stock tables are not needed.
- **Success signal.** An editor adjusts, transfers, counts, and rejects the stock of an item. Each of the five core paths and each core screen shows one number per stock, also when the same stock changes on an old FG or RM screen (BR21). Every old stock test passes (AC23). S3b can read through the layer.
- **Non-goals.** Release to production before the last slice (BR22). Stock valuation or cost: the stock tables have no cost column (`schema.prisma:1393-1435`). Outlet stock opname (opname README → Problem and impact). Organization or tenant isolation (AGENTS.md → Open decisions). General items ("Barang Umum", item README Clarifications 2026-11-26). A cut-over, a freeze, a copy of balances, and an opening balance (round 1, Q1). QC, PO, outlet, integration, and forecast paths (round 1, Q4).
- **Affected modules and data.** In this slice: `warehouse` (transfer, stock opname, stock tab, role check, carry job, new item stock), `inventory` (FG and RM stock screens, reject, condition documents; they stay and keep working), `lib/stock-ledger.ts`. Later slices: `purchase` (receipt reversal), `qc`, `forecast`, `outlet`, `integration`. Tables: `fg_stocks`, `rm_stocks`, `stock_movements`, `stock_condition_documents`, `stock_opname_items`, `stock_transfer_items`, `warehouses`.

### Weak points of the request

The status words show what the round 1 and round 2 answers did to each point.

1. **Stock cannot stand beside the old stock.** Answered by round 1, Q1: one storage, so no copy. The evidence stays: 19 ledger call sites in 9 files, 2 files that write balances without the ledger, and 14 reader files (Codebase findings → Writers, Readers). 85 API test files touch the stock tables. [Certain]
2. **The slice has no production value alone.** Production gets the item master only after the last slice (item README:179). Round 1, Q1 and Q4 keep the cost down: the old screens stay, and later slices call the layer. [Likely]
3. **Items have no link to the old tables, but the layer needs a map.** The map is not one to one by SKU. 8 FG codes equal the barcode of a different RM, and 5 of them hold stock on both sides. 77 pairs become one item. Answered by round 2, Q2 (the item stores its old code, BR25) and Q1 (the sum, BR28). The write side is answered by round 3, Q1 (BR29). [Certain, development data]
4. **A cut-over is not one slice.** Not applicable after round 1, Q1: there is no cut-over and no freeze.
5. **A new item has no old record, so it cannot hold stock.** `fg_stocks.fg_id` and `rm_stocks.rm_id` are foreign keys to `finish_goods` and `raw_materials` (`schema.prisma:1405`, `:1427`). Under round 1, Q1 the layer writes these rows. An item with no old record has no row to write. A new good needs its old FG or RM record and its old code first, until the last slice (accepted answer A4, BR25). [Certain]
6. **S0.2 does not cover all core files.** Round 1, Q1 needs one path to the stock tables. S0.2 names 9 files (`slices-todo.md:132-135`) and omits `inventory/fg/stock`, `inventory/rm/stock`, `inventory/fg/stock/reject`, and `purchase/po/receipt` (Codebase findings → S0.2). [Certain]
7. **The data is from the development database.** It holds no transfer, no opname document, no condition document, no HOLD, no REJECT, and no outlet stock. Movements start on 2026-10-08. Production counts can differ. Slices-todo S1 plans a read-only production recount script; it is not built. [Certain]
8. **The research has limits.** The sources are vendor documents and practitioner posts, read as search result summaries. No source says that mainstream ERP stores one balance row per month. The monthly rows are a local choice (user decision, 2026-11-13). [Guessing]

## Codebase findings

Round 1: `feature/item-stock` at `a3a895b09` (staging), 2026-11-30. Rounds 2 and 3: same day, same branch. `codegraph init` ran in this worktree.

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
- Item model: `Item` has `type`, `sku`, `unit_id`, `plan_purchase` (FG only), `min_stock` (RM only). It has no stock relation and no field for an old code (`schema.prisma:3773-3813`). `Item` issuance uses a `Restrict` FK, so an item with issuance cannot be deleted (`item-trash.shared.ts:66`).

### Exists: the ledger (`apps/api/src/lib/stock-ledger.ts`)

- `postStockEntries` posts signed deltas in the caller's transaction. It opens a month without a row at the latest earlier balance and moves every later month by the same delta (`:262-332`).
- It refuses a balance below 0 in the current and every later month. FG GOOD may go negative only when the caller passes `negativeBalance: "allow"` (`:140-146`).
- FG refuses HOLD (`:123-125`). FG allows 0 decimals and RM allows 2 (`:128-130`). FG balance stays in 32-bit range (`:135-143`).
- `assertWarehouseNotFrozen` refuses every posting to a Warehouse with an active opname, except the opname's own (`:187-207`).
- Lock order: domain locks, Warehouse `FOR SHARE`, item parent row `FOR UPDATE`, balance rows (`:55-67`). `TABLES` maps FG and RM to `fg_stocks` + `finish_goods` and `rm_stocks` + `raw_materials` (`:48-51`).
- `openStockPeriods` opens GOOD month rows without a movement (`:341-376`).

### Writers (module → path:line → what it does to stock)

Through `postStockEntries` (19 call sites, 9 files). The column "Slice" shows where the path moves (round 1, Q4).

| Module | Path:line | What it does | Slice |
|---|---|---|---|
| inventory FG | `inventory/fg/stock/stock.service.ts:537` | Manual adjust of FG GOOD at a FINISH_GOODS Warehouse or an outlet (type check `:227`, `:498`) | core |
| inventory FG | `inventory/fg/stock/reject/reject.service.ts:265`, `:327` | Reject (GOOD to REJECT) and its reversal, with a condition document | core |
| inventory RM | `inventory/rm/stock/stock.service.ts:523` | Manual adjust of RM GOOD at a RAW_MATERIAL Warehouse (type check `:243`, `:501`) | core |
| warehouse transfer | `warehouse/transfer/internal/transfer.shared.ts:552` | Send (source out, "Dalam Perjalanan" in), receive, return, loss. Type rule `:226`, supply route `:259` | core |
| warehouse opname | `warehouse/stock-opname/decision/decision.service.ts:61` | Posts the count difference of one Warehouse | core |
| qc incoming | `qc/incoming/incoming.service.ts:828` | Receive: PO quantity to HOLD at the QC Warehouse | S4 |
| qc incoming | `incoming.service.ts:1109`, `:1170`, `:1320`, `:1412`, `:1504` | Count posting, receive and count corrections, quality decision (HOLD to GOOD or REJECT) | S4 |
| qc issue | `qc/issue/issue.service.ts:389`, `:476`, `:565`, `:624` | Goods Issue, loan return and settlement, and their reversals | S4 |
| qc handover | `qc/handover/handover.service.ts:727`, `:806` | Receive and reverse. An FG destination posts the paired FG of the lot RM (`internal/fg-pair.shared.ts:11-49`) | S4 |
| integration | `integration/stock-document/stock-document.service.ts:200` | POS stock documents for FG at outlets; negative GOOD allowed | S11 |

Direct writes without the ledger (2 files):

| Module | Path:line | What it does | Slice |
|---|---|---|---|
| purchase receipt | `purchase/po/receipt/receipt.service.ts:412-436`, `:454` | Reversal of an old receipt writes `rm_stocks` and a CORRECTION movement. A new receipt is refused (`:193-206`, QC Incoming is required) | S4 |
| warehouse transfer | `warehouse/transfer/carry/carry.service.ts:61-75`, `:110-125` | Daily job: copies the open "Dalam Perjalanan" balance into the new month; writes no movement | core |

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
| warehouse | `warehouse/stock/stock.service.ts:31-37` | Stock tab of a Warehouse, FG and RM | core |
| warehouse | `warehouse/transfer/transfer.service.ts:176-199` | Stock picker of a transfer | core |
| warehouse | `warehouse/stock-opname/count/count.service.ts:44-71` | Opname snapshot: every live FG or RM of the Warehouse type | core |
| warehouse | `warehouse/warehouse.service.ts:84-100` | Role change check: any stock row or movement locks the role | core |
| inventory | `inventory/fg/stock/stock.service.ts:75`, `:251`, `:294`, `:393`; `inventory/rm/stock/stock.service.ts:197`, `:262`, `:306`, `:398` | FG and RM stock lists and summaries (the stock screens) | core |
| inventory | `inventory/fg/fg.service.ts:741-753` | Clean Trash skips an FG with a movement | with item delete (BR19) |
| purchase | `purchase/po/receipt/receipt.service.ts:309-319` | Reversal reads the balance | S4 |

No stock table read: `warehouse/my-tasks` (counts transfers and opnames only), `qc/internal/qc.shared.ts`, `qc/incoming/internal/incoming-arrival.shared.ts` (they import `lockStockWarehouse` only). The web app has about 200 files that mention stock; the main ones are `features/inventory/{fg,rm}/stock`, `features/warehouse/{stock,transfer,stock-opname}`, `features/outlet/stock`, and `features/forecast/rm`.

### S0.2 is a prerequisite of round 1, Q1 (partly)

- Exists: slices-todo S0.2 "Stock table helper" is open (`[ ]`, `slices-todo.md:132-135`). It moves the direct SQL on `fg_stocks`, `rm_stocks`, and `stock_movements` behind `lib/stock-ledger.ts`. Nine files are named: `transfer/carry/carry.service.ts`, `transfer/transfer.service.ts`, `stock-opname/count/*`, `warehouse/stock/stock.service.ts`, `warehouse/warehouse.service.ts`, `forecast/internal/forecast.stock.shared.ts`, `outlet/stock/stock.service.ts`, `integration/outlet-stock/outlet-stock.service.ts`, `integration/stock-document/stock-document.service.ts`.
- The code confirms S0.2 is not done: each of these files still holds the table names (Readers and Writers tables).
- Finding: round 1, Q1 option 1 needs one item-addressed path to the stock tables. The core files need S0.2 first: `carry.service.ts`, `transfer.service.ts`, `stock-opname/count/*`, `warehouse/stock/stock.service.ts`, `warehouse.service.ts`. S0.2 is behavior neutral. It can ship alone.
- Gap: S0.2 omits four core files that hold raw SQL on the stock tables: `inventory/fg/stock/stock.service.ts`, `inventory/rm/stock/stock.service.ts`, `inventory/fg/stock/reject/reject.service.ts:129`, and `purchase/po/receipt/receipt.service.ts:309-436` (S4). Add them to S0.2, or cover them in the first task of this slice.
- The other S0.2 files (`forecast.stock.shared.ts`, `outlet/stock`, `integration/*`) belong to the slices that move them (S3b, S8, S10, S11). Each of those slices carries its own part of S0.2.

### Exists: screens, menu, list mode

- The old stock screens are `/inventory/fg/stock`, `/inventory/fg/stock/summary`, `/inventory/rm/stock`, and `/inventory/rm/stock/summary`. The menu names are "Stok FG", "Summary Stok FG", "Stok RM", and "Summary Stok RM" under the groups "Finish Goods" and "Bahan Baku (RM)" (`sidebar.config.ts:395-436`).
- The lists use `DataTable` with a `page` search value, so they are paged (`inventory/fg/stock/components/index.tsx:161`, `inventory/rm/stock/components/index.tsx:132`, `warehouse/stock/components/stock-section.tsx:162`).
- The menu group "Gudang" holds "Daftar Gudang", "Transfer Stok", and "Stock Opname" (`sidebar.config.ts:129-152`). The new menu entries of this module go there.
- A static route under `/warehouse` needs an exclusion in the active-menu rule (`sidebar.config.ts:681-683`, L060): `item-stock` joins `transfer` and `stock-opname`.
- Exists: the old FG and RM stock screens, their keys (`inventory:fg-stock:*`, `inventory:rm-stock:*`), and their dependencies stay valid (`permission-dependencies.ts:57-68`, `permission-levels.ts:80-91`).

### Exists: rules that carry over (L327)

- The exact-month rule: every stock read uses the rows of its own month. The warehouse counts at the start of every month (user decision 2026-11-13; `docs/modules/inventory/rm-stock/README.md` Purpose, BR1, BR9, BR10).
- Opname replaced the CSV import as the way to set a balance. The import kept no count document and no second check (`docs/modules/warehouse/stock-opname/README.md` → Problem and impact).
- "Dalam Perjalanan" holds stock in transit and counts as stock in the Forecast (ADR 0009 decisions 1–6).
- QC Incoming: a PO receipt goes to HOLD at the QC Warehouse. A handover moves GOOD to an RM Warehouse, or to the paired FG at an FG Warehouse ("Kertas Tester", `handover.service.ts:722-735`).
- A Warehouse type decides the type of good that it holds: FG adjust needs FINISH_GOODS, RM adjust needs RAW_MATERIAL, a transfer needs the same type on both sides (`transfer.shared.ts:226`). `warehouseDestinationKind` picks RM for a Warehouse with both types (`lib/warehouse-destination.ts:12-13`).
- A PO of a paired RM may go to an FG warehouse (`docs/modules/forecast/paired-fg-stock/README.md` → Codebase findings). Today a PO needs QC Incoming first.

### Not found

- No item stock table, no item reference in any stock table, and no item in the ledger (`TABLES`, `stock-ledger.ts:48-51`).
- No field on `Item` for the code of the old FG or RM record.
- No ADR for a stock ledger. ADR 0009 covers in-transit stock only.
- No stock table with a month-end balance job other than the "Dalam Perjalanan" carry.
- No path in the ERP that lets a user create a stock row for an item. Items have no stock screen.
- No count of production rows for stock, documents, or movements. The user owns the production database and its deploys.
- Whether the opname and transfer features run in production: their migrations are on `main` and `staging` (`git branch -r --contains` of `20261122160000_stock_opname` and `20261122150100_stock_transfers`). The deploy state of production is not known to this discovery.

### Data (development database `flamboyan`, read-only, 2026-11-30; not production)

- Rows: `fg_stocks` 5,224 (295 FG, 4 locations, months 2026-04 to 2026-11); `rm_stocks` 5,327 (387 RM, 4 locations, same months). All rows are GOOD. No negative balance. No RM balance with decimals.
- Active master rows: 374 FG, 451 RM, 77 pairs. The development database has no `items` table.
- Rows per month (FG, RM): 2026-10 679 and 744; 2026-11 743 and 524. Zero-quantity rows: 1,429 FG and 1,848 RM.
- November 2026 holes: 56 RM have an October row and no November row.
- Warehouses: FG `gfg-bali` 517 rows, `gfg-bdg` 1,594, `gfg-cbb` 1,649, `gfg-sby` 1,464; RM `grm-kdn` 2,609 and `grm-prd` 2,678; `grm-manukan`, `gudang-qc` (QC_INCOMING), `dalam-perjalanan` (IN_TRANSIT) 0 rows; `manukan` is deleted. 33 outlets hold 0 stock rows.
- `stock_movements`: 2,984 rows, created 2026-10-08 to 2026-11-12. FG IN 676, OUT 660; RM IN 778, OUT 870. All GOOD. Reasons: "Stock Opname Oktober 2026" 1,462, "Stock Opname November 2026" 1,175, "adjust so" 346, "tes" 1.
- Documents: `stock_condition_documents`, `stock_opnames`, `stock_opname_items`, `stock_transfers`, `stock_transfer_items` all hold 0 rows.
- Tests: 85 API test files reference the stock tables, `stockMovement`, or `postStockEntries`.

**The 77 pairs (round 2, Q1).**
- 77 live pairs. The recipe of each pair joins the paired RM to its own FG with quantity 1 (paired-fg-stock README → Codebase findings; context, not re-run).
- 27 pairs have a nonzero GOOD row on both sides in some month.
- In 2026-11, 2 pairs hold stock on both sides, at different locations. `GS15-B`: RM 747 (`grm-kdn` 669, `grm-prd` 78) and FG 280 (`gfg-bali` 1, `gfg-bdg` 29, `gfg-cbb` 201, `gfg-sby` 49). `GS15-W`: RM 1,462 and FG 271. A sum by location does not double count them: item total 1,027 and 1,733.
- 8 pairs hold nonzero RM and FG stock at the same location and in the same month. All are `KTB-*`, `BUK-*`, and `KEM-KAR`, at `gfg-sby`, in 2026-08 or 2026-09. The two numbers are close for some: `KTB-GOR` RM 82,100 and FG 84,832; `KTB-HOL` RM 82,100 and FG 81,600; `KTB-NO1` RM 82,645 and FG 83,095. They differ for `KTB-OTB`: RM 165,740 and FG 84,465 (sum 250,205). `BUK-M`: RM 8,660 and FG 10,390. `KEM-KAR` (2026-09): RM 21,000 and FG 12,983. [Guessing] The close pairs can be one stock entered on both sides.
- None of those 8 RM rows has a later row at the same location. In 2026-11 only 4 pairs have a nonzero RM row. 30 pairs have a nonzero FG row.
- 5 FG have the setting `count_fg_stock_in_rm_planning` on (F1–F3). 4 of them hold stock on both sides: `BUK-L`, `BUK-M`, `BUK-S`, `KEM-KAR`. With one item, the planning stock of an item is one sum. The rule F1–F3 is S3b (D14).

**The 8 SKU collisions (round 2, Q2).** 8 FG codes equal the barcode of a different, not paired RM (item README counted 7 on 2026-11-27).

| SKU | FG | RM | FG stock 2026-11 | RM stock 2026-11 | RM in recipe lines |
|---|---|---|---|---|---|
| `A10M-CHA` | CHAMPION | ATOMIZER 10ML MAGNET MANDALIKA CHAMPION | 0 | no row | 1 |
| `A10M-GOR` | GORGEOUS TUBEROSE | ATOMIZER 10ML MAGNET MANDALIKA GORGEOUS … | 8,822 | 321 | 1 |
| `A10M-HOL` | HOLY SWEET | ATOMIZER 10ML MAGNET MANDALIKA HOLY SWEET | 6,065 | 1,516 | 1 |
| `A10M-HOL-EX` | HOLY SWEET ELIXIR | ATOMIZER 10ML MAGNET MANDALIKA HOLY SWEET … | 0 (2026-10) | 0 (2026-10) | 1 |
| `A10M-NO1` | NO1 | ATOMIZER 10ML MAGNET MANDALIKA NO1 | 2,575 | 26 | 1 |
| `A10M-ONL` | ONLY THE BRAVE | ATOMIZER 10ML MAGNET MANDALIKA ONLY THE … | 4,368 | 3,191 | 1 |
| `A10M-UNS` | UNSTOPPABLE | ATOMIZER 10ML MAGNET MANDALIKA UNSTOPPABLE | 3,786 | no row | 1 |
| `PB15-HS` | BOX HEAD SPRAYER | BOX HEAD SPRAYER | 806 | 35,150 | 22 |

- Seven are different goods: a perfume FG and the atomizer that its recipe uses. `PB15-HS` has the same name on both sides but is not paired. 5 collisions have nonzero stock on both sides: `A10M-GOR`, `A10M-HOL`, `A10M-NO1`, `A10M-ONL`, `PB15-HS`.
- The old RM barcode is copied into PO lines (`rm_code_snapshot`, `slices-todo.md:87`), keys the RM Google Sheets tab, and appears as a hard-coded barcode in code (`slices-todo.md:112-114`). A rename of an old barcode reaches all of them.

**RM stock in FG Warehouses (round 2, Q3).**
- 40 rows, 40 RM, one row each: 37 in 2026-08, 2 in 2026-09, 1 in 2026-07. 39 at `gfg-sby` and 1 at `gfg-bdg`. 1 row has quantity 0.
- None has a later row at the same location. None has a movement. None of the 40 rows affects a 2026-11 read, because every read uses the exact month (BR7).
- 33 of the 40 RM also hold nonzero stock in an RM Warehouse in the same month. 8 of the 40 are paired RM.
- The other 32 are materials, not paired RM: atomizers (`A10M-DB`, `A10M-HOL`, `A10M-ONL`), `BOTOL 2ML` (`GB-2`, 15,000), boxes (`PB10M-BL`, `-GG`, `-GP`), stickers (`SP120E-NO1`, `-ONL`), `SPRY-SMFK` (20,000), `FO-MRF` (0.00).
- The opname of a FINISH_GOODS-only Warehouse lists FG only (`count.service.ts:44-71`), so these rows are never counted again. RM adjust refuses a Warehouse without the RAW_MATERIAL type (`rm/stock/stock.service.ts:243`, `:501`).
- All 40 rows date from the time of the stock CSV import, which is removed.

**Items per Warehouse in 2026-11 (round 3, Q2).** GOOD rows of the month, items with a nonzero balance and items with any row: `gfg-bali` FG 141 and 174; `gfg-bdg` FG 138 and 165; `gfg-cbb` FG 185 and 215; `gfg-sby` FG 161 and 189; `grm-kdn` RM 212 and 236; `grm-prd` RM 285 and 288. Live items: 374 FG and 451 RM, so 825 in total. Today an opname of an FG Warehouse lists all 374 live FG and an opname of an RM Warehouse lists all 451 live RM (`count.service.ts:44-71`).

**Transfer rules that the answers touch (round 3, Q3).** Transfer README BR1 (one entity type per document) has the source "user (first answer); ASSUMPTION A1". BR3 (Warehouse type must match) has the source "user Q4" of that module (`docs/modules/warehouse/transfer/README.md:277-279`). Round 2, Q3 replaces BR3: the Warehouse type no longer has to match the document type. Round 3, Q3 keeps BR1: one item type per document. Code that enforces both today: `transfer.shared.ts:248-252` (type of the Warehouse) and `StockTransfer.entity_type` (`schema.prisma:1561`). No other doc or code states a different rule for the new case.

### Practice

Each source below was read as a search result summary on 2026-11-30. No page was read in full. Treat each as a pointer.

- Practice: SAP loads opening stock as the migration object "Material inventory balance", by plant, storage location, and batch. The migration cockpit can simulate the load first. Source: SAP Community, "How to load material inventory balance with SAP S/4HANA data migration cockpit", <https://blogs.sap.com/2020/10/08/how-to-load-material-inventory-balance-with-sap-s-4hana-data-migration-cockpit/>. Not used after round 1, Q1; kept as the reason for the choice.
- Practice: Odoo sets initial stock with an inventory adjustment per stock location. Validation creates the stock moves. Source: Odoo 13.0 documentation, "Set your Initial Stock", <https://www.odoo.com/documentation/13.0/applications/inventory_and_mrp/inventory/overview/process/initial_stock.html> (version 13.0; menu names differ in newer versions). Not used after round 1, Q1.
- Practice: Business Central posts opening inventory as positive adjustments in the item journal, with the location. The cutover date is set first. Source: Microsoft Learn, "Create journal opening balances", <https://learn.microsoft.com/en-us/training/modules/migrate-data-dynamics-365-business-central/4a-opening-balances>. Not used after round 1, Q1.
- Practice: ERPNext posts opening stock through Stock Reconciliation. The ledger entry stores the new balance. Loading stock twice, as a document and as an opening journal, counts it twice. Sources: ERPNext documentation, "Opening Stock", <https://docs.frappe.io/erpnext/user/manual/en/stock/opening-stock>; "Accounting migration overview", <https://docs.frappe.io/erpnext/accounting-migration-overview>. The double count warning applies to the pairs (round 2, Q1).
- Practice: a perpetual system records every movement and compares the book balance with the physical count. Counts still find shrinkage. Source: AccountingTools, "The difference between the periodic and perpetual inventory systems", <https://www.accountingtools.com/articles/what-is-the-difference-between-the-periodic-and-perpetual-in.html>.
- Practice: a big bang cutover freezes the legacy system and makes it read-only. A parallel run keeps both live and costs about twice as much. Guides advise against a cutover across a month end. Sources (practitioner posts, idea only): Rocketlane, "Data migration strategy: how to choose big bang, phased or parallel", <https://www.rocketlane.com/blogs/data-migration-strategy>; "Data Migration & Cutover", <https://ferdinebi.github.io/software-engineering-with-ai/deployment-launch/data-migration-cutover/>. Not used after round 1, Q1.
- Practice: a dual write leaves two stores that disagree when one write fails. The divergence is silent. Teams that keep it add a background reconciliation. Source (practitioner post, idea only): Auth0, "Handling the dual write problem in distributed systems", <https://auth0.com/blog/handling-the-dual-write-problem-in-distributed-systems/>. Round 1, Q1 avoids it: there is one storage.
- Practice: expand, migrate, contract. With many clients of one interface, "branch by abstraction" narrows the change: clients call one abstraction, and the implementation swaps later. Source: Martin Fowler, "Parallel Change", <https://www.martinfowler.com/bliki/ParallelChange.html>. Slices-todo §1 rule 2 already uses it. This is the basis of round 1, Q1.
- Practice: a product with stock moves cannot be deleted; the system advises to archive it. Source: Odoo forum, "Unable to delete product due to stock move constraints", <https://www.odoo.com/forum/help-1/unable-to-delete-product-due-to-stock-move-constraints-in-odoo-281285> (search result summary; cited in `docs/modules/item/issuance/README.md:49`).
- Practice: one balance row per item, location, and month. [Guessing] No source found. ERPNext keeps a running "quantity after transaction" per ledger entry. The monthly rows follow the user decision of 2026-11-13.


### Effect of "any item in any warehouse" (round 2, Q1 and Q3)

The user answered that any item type may hold stock in any warehouse. Each existing check below changes, stays, or goes to the open list.

| Check | Path:line | Today | After this slice | Row |
|---|---|---|---|---|
| Transfer: Warehouse type must match the entity | `transfer.shared.ts:226`, `:248-252`; picker `transfer.service.ts:176` | RM lines need RAW_MATERIAL, FG lines need FINISH_GOODS | The Warehouse type no longer has to match the document type: an RM document may use an FG-type Warehouse, and the reverse. STANDARD role, live Warehouse, and the supply route stay (`transfer.shared.ts:259`). Today's code (`:248-252`) and transfer README BR3 say the opposite; the user's round 2 answers replace both | BR12 |
| Transfer: one entity type per document | transfer README BR1 (`user (first answer); ASSUMPTION A1`); `schema.prisma:1561` | RM lines only, or FG lines only | Stays (round 3, Q3). The document keeps its type; a line with an item of the other type is refused. A truck with FG and RM items needs two documents. The item picker lists items of the document type with stock at the source, whatever its Warehouse type | BR12, AC33 |
| Opname snapshot | `count.service.ts:47`, `:61` | Lists every live FG if the Warehouse has FINISH_GOODS, every live RM if it has RAW_MATERIAL | The items of the Warehouse type, plus any other item with a nonzero balance there (round 3, Q2). The balance is the one of the record that BR29 picks (A11) | BR13, AC34, AC40 |
| FG adjust | `fg/stock/stock.service.ts:227`, `:498` | FINISH_GOODS Warehouse or outlet | Item layer: any live STANDARD Warehouse, or an FG outlet. The old screen keeps its check (A8) | BR14 |
| RM adjust | `rm/stock/stock.service.ts:243`, `:501` | RAW_MATERIAL Warehouse | Item layer: any live STANDARD Warehouse. The old screen keeps its check (A8) | BR14, AC16 |
| FG reject | `reject.service.ts:102`, `:111-113` | FINISH_GOODS Warehouse or outlet; QC_INCOMING refused | Item layer: any live Warehouse except QC_INCOMING, or an outlet | BR15 |
| Stock tab of a Warehouse | `warehouse/stock/stock.service.ts:75-80` | Refuses an item type that the Warehouse type does not hold (422) | Shows both item types in every Warehouse | BR33, AC36 |
| QC and handover destination | `lib/warehouse-destination.ts:10-13`; `incoming.service.ts:419-422`; `handover.service.ts:274-281` | Warehouse type picks RM or FG destination; QC needs RAW_MATERIAL | Unchanged in this slice (S4, user round 1, Q4). Note for S4 (Open questions for ARC) | BR16, BR32 |
| CHECK `fg_stocks_condition_check` | development database | No HOLD in `fg_stocks` | Stays. HOLD lives only in the RM record (BR2, BR29) | BR2 |
| CHECK `stock_condition_documents_fg_condition_check`, `_fg_qty_integer_check`; `stock_opname_items_*_check` | development database | FG: no HOLD, whole numbers; RM: 2 decimals | Stay. They follow the record kind, and match the integer rule for an FG item (BR3) | BR3 |
| CHECK `warehouses_qc_incoming_type_check`, `warehouses_in_transit_type_check` | development database | QC needs RAW_MATERIAL; in-transit has no type | Stay (S4) | BR32 |
| CHECK `stock_transfer_items_entity_check` | development database | Exactly one of `rm_id`, `fg_id` | New documents hold the item: ARC changes it | BR31, ARC |
| Any CHECK or trigger that ties a stock row to a Warehouse type | the 22 CHECKs and 2 triggers listed above | None found | Nothing to remove | - |
| Warehouse type jobs that stay | `outlet-supply.service.ts:64`; `outlet.service.ts:93`; `integration/warehouse/warehouse.service.ts:57`; `warehouse.service.ts:249` | FG Warehouses supply outlets; list filters | Unchanged (A6) | BR32 |
| Forecast readers | `forecast.stock.shared.ts:11-29`, `:37-57` | Sum every non-QC location, no type filter | Unchanged. An RM item at an FG Warehouse counts in RM stock | BR20 |
| Warehouse role lock | `warehouse.service.ts:84-100` | Any stock row locks the role | Unchanged | BR18 |

### Recommendation

The user decided Q1 and Q4 (round 1) and Q1–Q5 (round 2). The design is one item-addressed layer over the old tables (branch by abstraction), with these rules:

- An item may hold stock in any Warehouse. The item stock is the sum of its old records (BR1, BR28).
- Each item stores its own old code. The map finds the records through the item type and the pair link, not through code equality alone (BR25).
- Every core writer takes an item. The old screens and keys stay and write the same rows (BR30). New documents hold the item (BR31).
- The first task of the plan is S0.2 for the core files and the four files that S0.2 omits.

The user decided the rest in round 3: a posting for a pair uses the record of the Warehouse type, and HOLD uses the RM record (BR29, round 3, Q1); a stock opname lists the items of the Warehouse types plus every other item with a nonzero balance there (BR13, round 3, Q2); and a transfer document keeps one item type (BR12, round 3, Q3, not the recommended option). The user accepted A2–A10 as answers (round 3, Q4).

One consequence needs the user's eye at the Ready stop (A11). The item total is shown as a sum, but a posting is limited to one record. A stale RM row at an FG Warehouse would then block the opname of a pair. A11 makes the opname use the same record as the posting.

## Actors and permissions

Keys follow the module `warehouse` (round 1, Q2). The names below are accepted (round 3, Q4, A3). The grant is a data migration: each role that holds an old key gets the matching new key at the same action, as item README BR15 did.

| Actor | Can | Permission key | Level | Scope (S05) | Status |
|---|---|---|---|---|---|
| Inventory user | Read FG item stock lists and summaries | `warehouse:item-stock:fg:read` (old `inventory:fg-stock:read`) | view | all warehouses and outlets | decided |
| Inventory user | Adjust FG item stock | `warehouse:item-stock:fg:write` (old `inventory:fg-stock:write`) | manage | all warehouses and outlets | decided |
| Inventory user | Reject FG item stock and reverse it | `warehouse:item-stock:fg:reject`, `warehouse:item-stock:fg:reverse-reject` | full | all locations | decided |
| Inventory user | Read RM item stock lists and summaries | `warehouse:item-stock:rm:read` (old `inventory:rm-stock:read`) | view | all warehouses | decided |
| Inventory user | Adjust RM item stock | `warehouse:item-stock:rm:write` (old `inventory:rm-stock:write`) | manage | all warehouses | decided |
| Warehouse staff | Read stock of a Warehouse (the tab, now items) | `warehouse:stock:read` with `warehouse:read:<slug>` scope (ADR 0008) | view | own Warehouse or all | exists |
| Warehouse staff and head | Transfer stock | `warehouse:transfer:*` (8 keys, `permissions.ts:139-146`) | per key | per Warehouse side | exists |
| Warehouse staff and head | Count and approve stock opname | `warehouse:opname:read`, `:write`, `:approve`, `:tolerance` | per key | per Warehouse | exists |
| Item editor | Set the old code of an item | `item:fg:write`, `item:rm:write` (exist) | manage | global master data | exists; the rule of BR25 limits it |
| System job | Carry "Dalam Perjalanan" to the new month | none (worker) | - | system Warehouse | exists |
| Outlet user, integration client, forecast user, QC staff | Keep their keys and paths until their slice | `outlet:stock:read`, `integration:*`, `forecast:*`, `qc:*` | - | unchanged | exists |

Dependencies as the old keys: a write or reject key needs the read key of its type (`permission-dependencies.ts:57-68`). The registry, the level table, and the dependency table each need a line per new key (`permission-levels.ts` fails its test without one). The old keys stay valid for the old screens. The reject keys exist for FG only, as today (A3).

A system position passes every permission check. Do not use it to show a 403 or a hidden control.

## Scope

In scope (user, 2026-11-30):
- The item layer: read stock by item, location, condition, and month (the sum of the old records); post a signed delta by item; lock by item.
- The five core writers: adjust (FG and RM), FG reject and its reversal, transfer (send, receive, return, loss), opname (snapshot and posting), and the carry job.
- The core readers: the stock tab of a Warehouse, the two item stock screens, the transfer picker, the opname snapshot, the role check, and the delete guard of items (BR19).
- Any item in any Warehouse (round 2, Q1 and Q3).
- The old code of an item and the map to its old records (round 2, Q2).
- S0.2 for the core files, and the four files that S0.2 omits.
- The field "Kode Lama" on the item screens (FG Builder, RM side panel, item list column, item import and export columns), and its rules (BR34, S7a).
- The "Pemetaan" filter and the CSV and Print PDF buttons of the Daftar tab (BR35, BR36, S7a).
- The two pages of FG reject, "Riwayat Reject" and the document page (BR37, S7b).

Out of scope:
- Release to production before the last slice (BR22).
- A cut-over, a freeze, a copy of balances, a dual write, and an opening balance (round 1, Q1).
- QC incoming, issue, handover, and the PO receipt reversal (S4); outlet (S10); integration (S11); forecast and RM Recommendation readers (S3b, S8). They keep their code and call the layer when they move (BR26).
- Any change of the old FG and RM stock screens, their keys, and their type checks (BR30).
- Stock valuation and cost.
- A change of the exact-month rule (user decision 2026-11-13; ARC may still pick the row structure).

## Business rules

Rows carry an old behavior of the code (L327) unless the status says "decided". Every row is carried or decided by the user (rounds 1–3), except BR13 (the record of the opname balance, A11).

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | Stock is kept per item, location, condition, and month. A location is a Warehouse or an outlet. | `schema.prisma:1393-1435`; rm-stock README BR1 | DB unique key | carried |
| BR2 | HOLD is stored only in an RM record. QC creates HOLD at a QC Warehouse (S4). An FG record never holds HOLD. An item without an RM record cannot hold HOLD. | `stock-ledger.ts:123-125`; CHECK `fg_stocks_condition_check`; user round 2, Q3 | service + CHECK | carried; decided (round 2, Q3) |
| BR3 | The quantity of every FG item is a whole number, also an FG item with "Rencanakan Pembelian" and also in the RM record. An RM item holds at most 2 decimals. | user round 1, Q3 (precision part, kept); `stock-ledger.ts:128-130`; opname item CHECKs | service + CHECK | decided |
| BR4 | Every stock change is one posting through the ledger: a signed delta, one movement row with qty before and after, a reason, and the actor. No writer sets a balance directly. | `stock-ledger.ts:270-332`; opname README | service | carried |
| BR5 | A posting never makes a balance negative in the current or any later month. Only FG GOOD in an integration stock document may go negative. | `stock-ledger.ts:140-146` | service + CHECK | carried |
| BR6 | A posting in a month without a row opens that month at the latest earlier balance. Every later month moves by the same delta. | `stock-ledger.ts:262-269` | service | carried |
| BR7 | Every stock read uses the rows of its own month. A month without a row reads 0 and shows "Belum SO bulan ini" with the last balance. | user, 2026-11-13; rm-stock README BR9, BR10 | read | carried |
| BR8 | A Warehouse with an active stock opname refuses every other posting. | `stock-ledger.ts:187-207`; opname README BR9 | service | carried |
| BR9 | A posting that carries an idempotency key stores it. The same key and payload return the first result. The same key with another payload is refused. | `stock-ledger.ts:380-434` (S11) | DB unique + service | carried |
| BR10 | Operational stock is GOOD outside QC_INCOMING Warehouses. HOLD and REJECT are not operational. HOLD and GOOD at a QC Warehouse show as "Di QC". | `forecast.stock.shared.ts:31-36`, `:95-100` | read | carried; the forecast reader moves in S3b and S8 |
| BR11 | Stock between Send and Receive sits in "Dalam Perjalanan" and counts as stock in the Forecast. A daily job writes its month row, with no movement. | ADR 0009 decisions 2, 5, 6 | service + job | carried ; S7c |
| BR12 | A transfer document holds items of one type: FG items only, or RM items only. A truck with both needs two documents. It moves stock between two live STANDARD Warehouses along a "Dipasok dari" route. The Warehouse type does not have to match the document type. | transfer README BR1; `transfer.shared.ts:259`; user round 2, Q1 and Q3; user round 3, Q3 (option 2, not the recommended one) | service | decided ; S7c |
| BR13 | A stock opname lists the items of the Warehouse type, plus any other item with a nonzero balance there. It snapshots the GOOD balance at "Mulai hitung", counts blind, and posts the difference through the ledger after approval. The balance of an item with two old records is the balance of the record that BR29 picks at that Warehouse. The physical surplus of an item with a zero balance, outside the list, is recorded by an adjust IN. | `count.service.ts:44-71`; opname README Purpose; user round 3, Q2 (option 1); A11 for the record of the balance | service | decided; the record of the balance is ASSUMPTION A11 ; S7c |
| BR14 | Manual adjust posts GOOD IN or OUT at any live STANDARD Warehouse, or at an FG outlet. It refuses a QC Warehouse and a month older than 6 months. | `fg/stock/stock.service.ts:227`, `:498`; `rm/stock/stock.service.ts:243`, `:501`; opname README → Codebase findings; user round 2, Q3 | service | decided |
| BR15 | FG reject moves GOOD to REJECT with a condition document at any live Warehouse except a QC Warehouse, or at an outlet. A reversal restores it once. Reject is for FG items only, as today. | `reject.service.ts:102`, `:111-113`, `:265`, `:327`; `schema.prisma:1503` | service + DB | carried; place widened (user, round 3, Q4, A3) |
| BR16 | A PO receipt goes to HOLD at the QC Warehouse. A quality decision moves HOLD to GOOD or REJECT. A handover moves GOOD to the destination Warehouse. | `incoming.service.ts:828`, `:1504`; `handover.service.ts:727` | service | moves in S4 (user round 1, Q4) |
| BR17 | An integration client posts FG documents at its outlets. The Integration API reads outlet FG stock by SKU and keeps its wire shape. | `stock-document.service.ts:200`; item README BR18 | service | moves in S11 (user round 1, Q4) |
| BR18 | A Warehouse role cannot change after any stock row or movement exists, including stock written through the item layer. | `warehouse.service.ts:84-100` | service | carried |
| BR19 | An item with stock history cannot be deleted permanently. Clean Trash skips it. The FK to the item is Restrict, not Cascade. | `fg.service.ts:741-753`; `item-trash.shared.ts:66`; Odoo practice | service + FK | decided (user, round 3, Q4, A5) |
| BR20 | Each core reader (stock tab, stock screens, transfer picker, opname snapshot) reads stock through the item layer by the exact month and the same condition rules. The other readers keep their code until their slice. | `forecast.stock.shared.ts`; BR7, BR10; user round 1, Q4 | read | decided |
| BR21 | Storage stays in `fg_stocks` and `rm_stocks` until the last slice. The item layer and the old code read and write the same rows. So there is one number per stock, no copy, no freeze, and no reconciliation. | user round 1, Q1; L026; dual-write practice | design of the layer | decided |
| BR22 | The stock slice does not change production behavior. Production keeps the old FG and RM stock until the last slice. | item README:179 (Rollout); user, request of 2026-11-30 | release | decided |
| BR23 | Each stock change writes the activity log. | AGENTS.md → Backend rules | controller | carried |
| BR24 | A user reads the stock of a Warehouse only inside the access scope of the role. | ADR 0008; `docs/product-context.md` (Warehouse access scope) | route + service | carried |
| BR25 | Each item stores its own old code ("kode lama"): the old FG code or the old RM barcode. An FG item finds its FG record by the code and its RM record by the pair link of that FG. An RM item finds its RM record by the code. An old record maps to at most one item. An item without an old code holds no stock until the last slice, and a posting for it is refused. | user round 2, Q2 (option 1); item README:42, BR3; `schema.prisma:1405`, `:1427` (FK) | service + DB | decided; pair-link, uniqueness, and immutability (user, round 3, Q4, A9) |
| BR26 | The layer offers the functions that later slices call: post by item, read by item and month, lock by item. This slice does not change the code of S3b, S4, S8, S10, and S11. | user round 1, Q4 | lib | decided |
| BR27 | Any item may hold stock in any live STANDARD Warehouse, FG or RM, in an FG, an RM, or both-type Warehouse. The Warehouse type does not limit the items in the item layer. | user round 2, Q1 and Q3 (replaces round 1, Q3 "FG bought in FG, RM, QC") | service | decided |
| BR28 | The stock of an item at a location, condition, and month is the sum of its old records there (the FG record plus the paired RM record). Two records at one location and month add up. | user round 2, Q1 ("bisa warehouse manapun dan ditambah"; reading shown to the user, no objection) | read | decided |
| BR29 | A new posting for an item with two old records uses one record. At an FG-type Warehouse it uses the FG record. At every other Warehouse it uses the RM record. HOLD always uses the RM record. An item with one old record always uses it. The OUT of a posting is limited by the balance of the chosen record. It never draws on the other record. The item total (the sum of both records, BR28) is shown, but one posting cannot use it as one balance. A refused OUT names the balance of the record that limits it. | `warehouse-destination.ts:10-13` (a both-type Warehouse is RM); CHECK `fg_stocks_condition_check` | service | decided (user, round 3, Q1) |
| BR30 | The old FG and RM stock screens and their keys stay live. They write the same rows with old ids, and keep their own type checks. | user round 2, Q4 (option 1); A8 | route | decided |
| BR31 | A new transfer, opname, and condition document holds the item. A document created before this slice keeps its old ids, stays readable, and keeps working. | user round 2, Q4 (option 1) | service + DB | decided; condition document in S7b, transfer and opname in S7c |
| BR32 | The Warehouse type keeps its other jobs: outlet supply, the QC Warehouse rule, and the list filters. It no longer limits which items a Warehouse holds. | user round 2, Q3; `outlet-supply.service.ts:64`; `warehouses_qc_incoming_type_check` | service | decided (user, round 3, Q4, A6) |
| BR33 | Item stock has two screens, one for FG items and one for RM items, each with the tabs "Daftar" and "Ringkasan". Both lists are paged with the list window of ADR 0013. Their menu entries sit in the group "Gudang" beside the old entries. The old names return in the last slice. The stock tab of Detail Gudang shows items of both types. | user round 2, Q5 (option 2); round 1, Q4 (the stock tab is core) | UI | decided; names and routes accepted (user, round 3, Q4, A7) |
| BR34 | The old code ("Kode Lama") of an item starts empty. The editor fills it by hand: in the FG Builder (step Identitas), in the RM side panel, or by the optional CSV column KODE LAMA of the item import. The system never fills it from the SKU, never fills it in a migration, and has no bulk action for it. The old code must be the code of an old FG (FG item) or the barcode of an old RM (RM item); an unknown code is refused. One old record maps to at most one item. After the item has stock history, the field is read-only. The CSV export and print of items carry the column. | user, design Q1 2026-11-30 ("Intinya semua nanti akan saya isi manual kembali"); BR25; A9 | contract + service + form | decided (S7a) |
| BR35 | The item stock lists show every live item of the screen type. An item without an old code shows the pill "Belum dipetakan", "—" in the stock cells, and no action menu. The Filter dialog has a "Pemetaan" filter (Semua, Dipetakan, Belum dipetakan). A "Belum dipetakan" result with no row shows its own message. | user, design Q2 (option 1); BR25; `inventory/fg/stock/stock.service.ts:236-290` (the old list shows every FG) | API + UI | decided (S7a) |
| BR36 | The Daftar tab of each item stock screen has two direct buttons, "CSV" and "Print PDF". Each exports every row that matches the search, the filters, and the month, with the visible columns in table order. A report is refused above 50,000 rows. A CSV cell that starts with a formula character is escaped. Each report writes the activity log, needs the read key of the screen type, and has a rate limit. The Ringkasan tab has no export. | user, design Q3 (option 2, not the recommended one); export-csv skill (S18); board text of Q3 ("daftar", "bulan yang sama") | report endpoints + UI | decided (S7a); Ringkasan confirmed by ARC |
| BR37 | FG reject documents have two pages. The button "Riwayat Reject" in the header of the FG screen opens the list at `/warehouse/item-stock/fg/reject`. A row opens the document page at `/warehouse/item-stock/fg/reject/$slug`: the document data, the balance change of GOOD and REJECT, the reversal links, the attachments (download), and the action "Balik Dokumen" (reason required, with a confirmation). The reject form stays a side panel. The old UI has no attachment delete; the page adds none. | user, design Q4 (option 1); old behavior of `reject-history-dialog.tsx` and `reject-detail.tsx` (L327); `reject.route.ts:33-65` | UI + route | decided (S7b) |

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given FG item `GOR-30` with GOOD 10 at `gfg-sby` and GOOD 4 at `gfg-cbb` in 2026-11, when an editor opens its stock, then two location rows show 10 and 4, and the total is 14 | `/warehouse/item-stock/{fg,rm}` Daftar | route test |
| AC2 | BR2 | Given FG item `GOR-30` with no RM record, when a posting puts 5 in HOLD at `gudang-qc`, then it is refused and no balance changes. Given RM item `FO-AAA`, when QC posts HOLD 5 at `gudang-qc`, then the RM record holds HOLD 5 | - | service test |
| AC3 | BR3 | Given RM item `FO-AAA` and FG item `GOR-30`, when IN 2.50 posts for each, then the RM balance rises by 2.50 and the FG posting is refused for its decimals | - | service test |
| AC4 | BR4 | Given RM item `FO-AAA` with GOOD 10 at `grm-prd`, when IN 5 posts with reason "Adjust", then the balance is 15 and one movement has type IN, qty 5, qty before 10, qty after 15, and the actor | - | service test |
| AC5 | BR5 | Given GOOD 10 in 2026-11 and 4 in 2026-12, when OUT 6 posts in 2026-11, then it is refused with `STOCK_INSUFFICIENT` because 2026-12 would be -2; 2026-11 stays 10 and 2026-12 stays 4 | - | service test |
| AC6 | BR5 | Given GOOD 10, when OUT 11 posts, then it is refused with `STOCK_INSUFFICIENT`. Given an outlet FG balance 3, when an integration sale document posts 5, then the balance is -2 | - | service test |
| AC7 | BR6 | Given GOOD 10 in 2026-11 and no 2026-12 row, when IN 5 posts in 2026-12, then 2026-12 is 15 and 2026-11 is 10. When IN 3 then posts in 2026-11, then 2026-11 is 13 and 2026-12 is 18 | - | service test |
| AC8 | BR7 | Given an October row of 6 and no November row, when the November stock list opens, then it shows 0 and "Belum SO bulan ini" with the last balance 6 | `/warehouse/item-stock/{fg,rm}` Daftar | route + UI test |
| AC9 | BR8 | Given an opname in COUNTING at `gfg-sby`, when an adjust posts at `gfg-sby`, then the answer is 409 `STOCK_WAREHOUSE_FROZEN`. The same adjust at `gfg-cbb` succeeds | - | service test |
| AC10 | BR9 | Given one idempotency key, when the same adjust is sent twice, then one movement exists and the second answer equals the first. When the second request has another qty, then it is refused | - | service + race test |
| AC11 | BR10 | Given item `FO-AAA` with GOOD 8 at `grm-prd`, GOOD 5 and HOLD 3 at `gudang-qc`, when the Forecast reads it, then operational stock is 8 and "Di QC" is 8 | `/forecast/rm` (S3b) | read test (S3b) |
| AC12 | BR11 | Given GOOD 10 at `grm-prd`, when a transfer of 6 is sent, then `grm-prd` is 4, "Dalam Perjalanan" is 6, and the Forecast stock is 10. When `grm-kdn` receives 6, then transit is 0 and `grm-kdn` is +6 | `/warehouse/transfer/$slug` | service test (S7c) |
| AC13 | BR11 | Given 6 in "Dalam Perjalanan" in 2026-11 and no 2026-12 row, when the carry job runs in 2026-12, then 2026-12 holds 6 and no movement is written. A second run changes nothing | - | job test (S7c) |
| AC14 | BR12 | Given RM item `FO-AAA` with GOOD 10 at `grm-prd`, when a transfer of 4 goes from `grm-prd` to `gfg-sby` (an FG-type Warehouse), then it is accepted. Given `gfg-cbb` is not supplied from `gfg-sby`, then a transfer between them answers 400 `STOCK_TRANSFER_ROUTE_INVALID` | `/warehouse/transfer/new` | service test (S7c) |
| AC15 | BR13 | Given `gfg-sby` with item A in 2026-11 at 12 and item B only in 2026-10 at 7, when "Mulai hitung" runs, then the snapshot is 12 and 7. When B is counted 9, then the approved posting is IN 2. A trashed item is not in the snapshot | `/warehouse/stock-opname/$slug` | service test (S7c) |
| AC16 | BR14 | Given a posting date 7 months back, when an adjust posts, then it is refused. An adjust at `gudang-qc` is refused. Given RM item `GB-2`, when an adjust IN 100 posts at `gfg-sby` through the item layer, then it succeeds | Adjust side panel (`/warehouse/item-stock/{fg,rm}`) | service test |
| AC17 | BR15 | Given FG GOOD 10 at `gfg-sby`, when 4 are rejected, then GOOD is 6 and REJECT is 4 with one condition document. A reversal returns 10 and 0. A second reversal of the same document is refused. A reject at `gudang-qc` is refused | Reject side panel (`/warehouse/item-stock/fg`) | service test |
| AC18 | BR16 | Given the QC and PO paths of S4, when the stock slice ships, then their code and tests do not change (they call the old ledger entry as before) | - | S4 tests unchanged |
| AC19 | BR17 | Given outlet `OUT-01` with FG `GOR-30` GOOD 12, when an integration client reads the outlet stock, then the answer shows 12, and the response fields equal the baseline | - | integration test (unchanged) |
| AC20 | BR18 | Given `gfg-sby` with stock history written through the item layer, when its role changes from STANDARD to QC_INCOMING, then the answer is 400 `WAREHOUSE_STOCK_ROLE_LOCKED` | `/warehouse` form | service test |
| AC21 | BR19 | Given item `X-01` in Trash with one movement, when Clean Trash runs, then the item stays and the skipped count is 1. A permanent delete of it is refused. Item `X-02` without history is deleted | `/item/{fg,rm}` Sampah | route test |
| AC22 | BR20, BR21 | Given item `GOR-30` with GOOD 10 at `gfg-sby`, when IN 5 posts through the item layer, then the Warehouse stock tab and the item stock list both show 15 | `/warehouse/$slug` tab Stok, `/warehouse/item-stock/{fg,rm}` Daftar | cross-module test |
| AC23 | BR22 | Given the stock slice on staging, when the 85 existing stock test files run, then they pass. Each changed expectation is listed in the plan | - | full API test run |
| AC24 | BR23 | Given an adjust, when it posts, then one activity log row exists | - | route test |
| AC25 | BR24 | Given a user with `warehouse:read:gfg-sby` only, when they read the stock of `grm-prd`, then the answer is 404 and `grm-prd` is not in their list | `/warehouse/$slug` | route test |
| AC26 | BR25 | Given FG item `A10M-GOR` (old code `A10M-GOR`) and RM item `ATM-A10M-GOR` (old code `A10M-GOR`), when each reads 2026-11 stock, then the FG item shows 8,822 and the RM item shows 321. The FG item does not read the unpaired RM barcode `A10M-GOR` | `/warehouse/item-stock/{fg,rm}` Daftar | map test |
| AC27 | BR27, BR3 | Given FG item `KTB-OTB` with "Rencanakan Pembelian", when GOOD 12 posts at `gfg-sby` and GOOD 5 at `grm-prd`, then both succeed and the GOOD total is 17. When IN 2.5 posts at `grm-prd`, then it is refused for its decimals | `/warehouse/item-stock/{fg,rm}` Daftar | service test |
| AC28 | BR21, BR30 | Given FG `GOR-30` with GOOD 10 at `gfg-sby` and an item for it, when the old FG stock screen adjusts IN 5 on the same FG and Warehouse, then the item stock shows 15 and no second balance exists | `/inventory/{fg,rm}/stock`, `/warehouse/item-stock/{fg,rm}` Daftar | cross-module test |
| AC29 | BR25 | Given item `NEW-01` with no old code, when an adjust posts for it, then it is refused with a clear message and no row exists | Adjust side panel (`/warehouse/item-stock/{fg,rm}`) | service test |
| AC30 | BR28 | Given pair `KTB-OTB` with RM 165,740 and FG 84,465 at `gfg-sby` in 2026-08, when its item stock opens for 2026-08, then `gfg-sby` shows 250,205. For 2026-11 it shows FG 11,800 at `gfg-sby` and 3,800 at `gfg-cbb`, total 15,600. Given pair `GS15-B` in 2026-11, then the total is 747 + 280 = 1,027 | `/warehouse/item-stock/{fg,rm}` Daftar | service test |
| AC31 | BR29 | Given pair `GS15-B` with FG 201 at `gfg-cbb` and RM 78 at `grm-prd`, when OUT 10 posts at `gfg-cbb` and OUT 10 at `grm-prd`, then the FG record is 191 at `gfg-cbb`, the RM record is 68 at `grm-prd`, and the item total is 1,007. When HOLD 3 posts at `gudang-qc`, then the RM record holds HOLD 3 | Adjust side panel (`/warehouse/item-stock/{fg,rm}`) | service test |
| AC32 | BR28, BR29 | Given `KTB-OTB` at `gfg-sby` in 2026-08 with FG 84,465 and RM 165,740, when the stock list opens, then it shows the item total 250,205. When OUT 200,000 posts at `gfg-sby` (an FG-type Warehouse), then it is refused with `STOCK_INSUFFICIENT` because the FG record holds 84,465. The total 250,205 is shown but one posting cannot use it. No balance changes and no record is drawn on. A posting of OUT 84,465 succeeds and leaves FG 0 and RM 165,740. The refusal message names the limiting balance. Proposal for `ui.md` (Indonesian): "Saldo record FG di gudang ini 84.465. Jumlah 200.000 melebihi saldo itu. Total item di gudang ini 250.205 (FG 84.465, RM 165.740), tetapi satu transaksi memakai satu record." The adjust dialog also shows the balance of the record that the posting uses | Adjust side panel (`/warehouse/item-stock/{fg,rm}`) | service test + UI test |
| AC33 | BR12 | Given a transfer document of type RM, when a line with FG item `GOR-30` is added, then it is refused with a message that names the document type; the status code follows the existing transfer validation (L292, design). Given FG items A (5) and B (3) in a document of type FG from `grm-prd` to `gfg-sby`, then both lines are accepted although `grm-prd` is an RM-type Warehouse. A truck with FG item A and RM item `FO-AAA` needs two documents | `/warehouse/transfer/new` | service test (S7c) |
| AC34 | BR13 | Given `gfg-sby` (FG-type) with RM item `PB10M-BL` at GOOD 500 in 2026-11 and RM item `PB10M-GG` at 0, when "Mulai hitung" runs, then the snapshot lists every live FG item, and lists `PB10M-BL` with system qty 500, and does not list `PB10M-GG`. When staff find 20 of `PB10M-GG` on the shelf, then they record them with an adjust IN 20 after the opname, not in the opname | `/warehouse/stock-opname/$slug` | service test (S7c) |
| AC40 | BR13, BR29 | Given pair `KTB-OTB` with FG 11,800 at `gfg-sby` in 2026-11 and a stale RM row of 165,740 at `gfg-sby` in 2026-08, when an opname of `gfg-sby` starts for 2026-12, then the system qty of `KTB-OTB` is 11,800 (the FG record, A11), not 177,540. When 11,800 are counted, then the difference is 0 and the posting does not refuse. Given RM item `GB-2` with one RM record (15,000 at `gfg-sby` in 2026-08), then its system qty is 15,000 and a count of 0 posts OUT 15,000 on the RM record | `/warehouse/stock-opname/$slug` | service test (S7c) |
| AC39 | BR32 | Given an RM-type Warehouse `grm-prd`, when an outlet is supplied from it, then the request is refused as today (`outlet-supply.service.ts:64`). Given `gudang-qc`, then QC Incoming still needs the RAW_MATERIAL type (`warehouses_qc_incoming_type_check`). The Warehouse list filter by type still works | `/warehouse`, `/outlet` | route test |
| AC41 | BR14, BR15 | Given one user and the item adjust route, when the user sends requests above the rate limit of the route, then the answer is 429. The same for the reject route | - | QA black box |
| AC42 | BR34 | Given the FG Builder step Identitas, when an editor creates item `GOR-30`, then "Kode Lama" is empty and is not filled from the SKU. The item saves without it, and the FG item stock list shows it as "Belum dipetakan" | FG Builder (`/item/fg`) | route + UI test |
| AC43 | BR34 | Given FG item `GOR-30` and an old FG with code `GOR-30`, when the editor enters old code `GOR-30` and saves, then the item maps to that old FG and its stock shows in the list. When the editor enters `NOPE-99`, which no old FG has, then the save is refused with a field error. For an RM item the code is checked against old RM barcodes | FG Builder (`/item/fg`), RM side panel (`/item/rm`) | service + UI test |
| AC44 | BR34, BR25 | Given item `GOR-30` mapped to old code `GOR-30`, when another FG item saves the old code `GOR-30`, then the save is refused with a field error and no map changes. For a pair, the one old code maps the FG record and the paired RM record of that FG | FG Builder (`/item/fg`) | service test |
| AC45 | BR34, BR25 | Given item `GOR-30` with stock history, when an editor sends another old code, then the API refuses it and the screen shows the field read-only with a hint. An item without stock history can still change the code | FG Builder (`/item/fg`), RM side panel (`/item/rm`) | service + UI test |
| AC46 | BR34 | Given an item import file with the column KODE LAMA, when rows `GOR-30` (KODE LAMA `GOR-30`), `FO-NEW` (empty), and `BAD-1` (unknown code) run the preview, then row 1 maps, row 2 stays unmapped, and row 3 is a row error. An item export file has the column and imports again without edits | `/item/{fg,rm}/import` | import + export test |
| AC47 | BR35 | Given FG item `GOR-30` (old code set, GOOD 12 at `gfg-sby` in 2026-11) and FG item `NEW-01` (no old code), when the Daftar tab opens, then both rows show. `GOR-30` shows 12. `NEW-01` shows the pill "Belum dipetakan", "—" in the stock cells, and no action menu | `/warehouse/item-stock/fg` Daftar | route + UI test |
| AC48 | BR35 | Given the same items, when the Filter dialog applies "Pemetaan" = "Belum dipetakan", then only `NEW-01` shows and the URL holds the filter. When every item is mapped, then the table shows "Semua item sudah dipetakan." | `/warehouse/item-stock/fg` Filter dialog | route + UI test |
| AC49 | BR36 | Given 3 items that match the search "GOR" in 2026-11, when "CSV" is pressed, then the file holds those 3 rows with the visible columns in table order, raw numbers, a UTF-8 BOM, and CRLF line ends. A month, a filter, or a hidden column that differs gives a different file | `/warehouse/item-stock/fg` Daftar | route + UI test |
| AC50 | BR36 | Given the same view, when "Print PDF" is pressed, then the print window shows the same 3 rows with the visible columns | `/warehouse/item-stock/fg` Daftar | route + UI test |
| AC51 | BR36 | Given a view that matches 50,001 rows, when a report runs, then the answer is 400 with "Data terlalu besar. Persempit filter; maksimal 50.000 baris." and no file. With 50,000 rows the report succeeds | `/warehouse/item-stock/fg` Daftar | service test |
| AC52 | BR36 | Given an item named `=SUM(A1)`, when "CSV" runs, then its cell starts with an escape character, so a spreadsheet does not run it | `/warehouse/item-stock/fg` Daftar | export test |
| AC53 | BR36 | Given a user with only `warehouse:item-stock:rm:read`, when the user calls the FG report endpoints, then the answer is 403. Given a user with the FG read key, when a report runs, then one activity log row exists | - | route test |
| AC54 | BR36 | Given one user and a report endpoint, when the user sends requests above its rate limit, then the answer is 429 and the screen shows "Terlalu banyak permintaan laporan. Tunggu sebentar, lalu coba lagi." | `/warehouse/item-stock/fg` Daftar | QA black box |
| AC55 | BR36 | Given the Ringkasan tab, when it opens, then it shows no "CSV" and no "Print PDF" button | `/warehouse/item-stock/fg` Ringkasan | UI test |
| AC56 | BR37 | Given FG documents `RJ-0001` and `RJ-0002`, when a user with the FG read key and the FG reject key presses "Riwayat Reject" in the FG screen header, then the list opens at `/warehouse/item-stock/fg/reject` with both rows. Search "0002" shows one row. A user without the reject key sees no button and gets 403 on the route | `/warehouse/item-stock/fg/reject` | route + UI test |
| AC57 | BR37, BR15 | Given FG GOOD 10 at `gfg-sby`, when the user saves the reject form with qty 4, then the toast confirms, the page of the new document opens, and it shows GOOD 10 → 6 and REJECT 0 → 4. A row of the list opens the same page. The page shows the attachments with a download action | `/warehouse/item-stock/fg/reject/$slug` | route + UI test |
| AC58 | BR37, BR15 | Given a posted document, when a user with the reverse key presses "Balik Dokumen", enters a reason, and confirms, then GOOD returns to 10 and REJECT to 0, and the page shows the link to the reversal document. Without a reason the confirmation shows a field error. A user without the reverse key sees no button, and the API answers 403. A document that is already reversed, and a reversal document, show no "Balik Dokumen" (`reject-guards.ts:91-92`) | `/warehouse/item-stock/fg/reject/$slug` | route + UI test |
| AC35 | BR25 | Given an FG item whose old FG has a paired RM, when its stock opens, then both records are read (FG by code, RM by the pair link). Given two items that claim one old record, then the second save is refused | FG Builder (`/item/fg`), RM side panel (`/item/rm`) | service + route test |
| AC36 | BR33, BR27 | Given the Detail Gudang stock tab of `gfg-sby`, when it opens, then it shows FG items and RM items (both tabs), with no 422 for an RM item. Given the FG item stock screen with 30 rows and 25 per page, then page 2 shows 5 rows and the tabs "Daftar" and "Ringkasan" exist | `/warehouse/$slug` tab Stok, `/warehouse/item-stock/{fg,rm}` | route + UI test |
| AC37 | BR30 | Given RM item `GB-2`, when the old RM adjust screen adjusts it at `gfg-sby`, then it is refused as today. The same adjust through the item layer succeeds (AC16) | `/inventory/rm/stock` | route test |
| AC38 | BR31 | Given a transfer created before the slice (lines with `fg_id`), when it is received after the slice, then it posts to the old FG record as before. A new transfer holds the item | `/warehouse/transfer/$slug` | service test (S7c) |

QA scope: black box AC1–AC41; white box BR1–BR33. AC41 is a QA black box case only: `rateLimiter` skips every request under `NODE_ENV=test` (L190). `feature-plan` copies this line into `Execution Context`.

## Abuse cases

The module touches stock, so the section is required.

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Oversell race | 20 parallel OUT 1 against FG GOOD 1 | One success, 19 `STOCK_INSUFFICIENT`, balance 0, one movement | D12–D14, BR5 | race test | planned |
| AB2 | Double submit | The same adjust key sent twice, in sequence and in parallel | One movement; the second answer equals the first | S11, BR9 | race test | planned |
| AB3 | Tampered quantity | Delta 0, NaN, 3 decimals on an RM, 2,147,483,648 on an FG | Refused; no balance changes | S10, BR3 | service test | planned |
| AB4 | Cross-scope read | A user reads the stock of a Warehouse outside the scope | 404; not in the list | S09, BR24 | route test | planned |
| AB5 | Freeze bypass | A transfer receive or an adjust through the item layer, or through the old screen, at a frozen Warehouse | 409 `STOCK_WAREHOUSE_FROZEN` for each path | BR8 | service tests | planned; adjust in S7b, transfer receive in S7c |
| AB6 | Delete versus posting | Clean Trash runs while a posting writes the same item | The posting commits and the item stays, or the delete commits and the posting fails. Never a stock row without its item | BR19, D14 | race test | planned |
| AB7 | Wrong old record | An item reads or posts to a record of another good (the 8 collisions, an unpaired RM with the same barcode, a pair) | Never: each item reads and writes its mapped records only | BR25 | map test | planned |
| AB8 | HOLD without an RM record | A posting puts HOLD on an item that has no RM record, or on an FG record | Refused; no balance changes | BR2, BR29 | service test | planned |
| AB9 | Carry repeat | The carry job runs twice, or parallel to a posting | One row per key; no lost update | J03, BR11 | job test | planned (S7c) |
| AB10 | Formula in export | An item name starts with `=`, `+`, `-`, or `@` in the stock CSV | The CSV escapes the cell | BR36, export-csv | export test | planned (S7a) |
| AB11 | Map hijack | An editor with `item:fg:write` sets the old code of an item to the code of another good, to read or move its stock | Refused: one old record maps to one item, and the old code does not change once the item has stock history | BR25, S01 | route test | planned |
| AB12 | Two records, one overdraw | Two parallel OUT postings on a pair at one location, one on each record | The balance of each record never goes below 0; the lock order covers both records | D12–D14, BR29 | race test | planned |
| AB13 | Report bypass | A user without the read key of the type, or a body that names ids or columns outside the screen, calls a report endpoint | 403 without the key. A strict body refuses unknown fields with 422. The server picks the columns it allows | BR36, S01, S10 | route test | planned (S7a) |
| AB14 | Oversize and flood | A filter that matches more than 50,000 rows, or one user that sends reports without pause | 400 over the cap with no file. 429 over the rate limit | BR36, S18, S06 | service test, QA black box | planned (S7a) |

## SOP decisions

None yet. D3 and D11 go to `ARC` (Open questions for ARC).

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user round 1, Q1 and Q4; Problem and impact (problem, actors, outcome, success signal) |
| C2 | Actors, permissions, scope | Clear | Existing keys (`permissions.ts:52-63`, `:134-146`, `:158`). Six new keys, their levels, and their grant: user round 3, Q4 (A3). Row scope: ADR 0008 (BR24) |
| C3 | Scope and non-goals | Clear | user rounds 1–3; Scope; Tier and slices |
| C4 | Rules and examples | Clear | BR1–BR37, each with at least one of AC1–AC58 (check in "Definition of Ready check", extended for BR34–BR37 below it); one ASSUMPTION row (A11, S7c) |
| C5 | Data, lifecycle, delete strategy | Clear | Storage stays (user round 1, Q1); the old code and the map (round 2, Q2); the sum (round 2, Q1); the record rule (round 3, Q1); the delete guard (round 3, Q4, A5). The end shape of the tables is D3 and D11 for ARC at the last slice |
| C6 | States and transitions | Clear | Opname, transfer, QC, and condition document states stay as they are (their module docs) |
| C7 | UX flow and list mode | Clear | user round 2, Q5 (two screens, tabs "Daftar" and "Ringkasan", paged, menu in "Gudang"); stock tab (round 1, Q4); names and routes (round 3, Q4, A7); design Q2 (every item shows, "Belum dipetakan", Filter "Pemetaan") and Q4 (reject pages); the screens, states, and messages are in `ui.md` |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB12; AC32 (refusal of one record), AC40 (stale RM row) |
| C9 | Integrations and background work | Clear | The carry job writes through the layer (round 2, Q4); QC, outlet, integration, and forecast keep their paths (round 1, Q4); the retry and lock rules of the job stay (J03) |
| C10 | Non-functional, privacy, compliance | Clear | Development volume (Data). Production volume: accepted answer "production volume = development scale until the recount script runs" (user round 3, Q4, A10). The recount script is an open item for ARC and the plan. No personal data. Export cap 50,000 follows S18 |
| C11 | Impact on modules and the contract | Clear | Writers, readers, slices, and the table "Effect of any item in any warehouse". Contract changes: routes under `/api/app/warehouse/item-stock`, DTOs in `packages/shared/src/warehouse/item-stock/`, six permission keys, the old code field on `items` with its item import, export, and print column, two report endpoints per item type (CSV and print), the reject list and document routes, the item column on new transfer, opname, and condition documents |
| C12 | Terminology | Clear | "stok item", "kode lama", and the screen names "Stok FG Item" and "Stok RM Item" are approved (user round 3, Q4, A7). `docs/product-context.md` gets them in design |
| C13 | Completion signal | Clear | AC1–AC41; each is an automated test, a UI test, or a QA black box case (AC41) |

## Clarifications

### Session 2026-11-30

Round 1 (answers of the user, 2026-11-30):

- Q1 (transition model) → A: option 1, "Ledger berbasis item di atas tabel lama (branch by abstraction)". Item stock is read and written through one item-based layer. Storage stays `fg_stocks` and `rm_stocks` (SKU map) until the last slice. One number, no freeze. Not a cut-over, not a read-only bridge, not a dual write (user). Applied: Purpose, Problem and impact, Scope, BR21, BR25, BR26, AC22, AC28, AC29, weak points 1 and 4, Recommendation, S0.2 finding.
- Q2 (location) → A: option 1, module `warehouse`. The requirement doc moved to `docs/modules/warehouse/item-stock/` (user). Applied: header, links, Actors and permissions (keys), Codebase findings (menu and route facts), Open questions for ARC.
- Q3 (FG item "Rencanakan Pembelian") → A: option 1. It may hold stock in FG, RM, and QC warehouses; the quantity is an integer; HOLD only at a QC Warehouse (user). **Replaced in round 2, Q3:** any item type may sit in any warehouse. The integer rule of FG items stays (BR3). The HOLD rule is now BR2.
- Q4 (scope) → A: option 1, core only: ledger, balance, adjust, transfer, opname, reject, the stock tab, and the stock screens. QC and PO (S4), outlet (S10), integration (S11), and forecast (S3b, S8) move in their own slices (user). Applied: Scope, Writers and Readers (column "Slice"), BR16, BR17, BR20, BR26, AC18, AC19.
- Q5 (opening balance) → N/A. Q1 keeps the old storage and its balances. No first balance is entered, so no opening balance exists.

Round 2 (answers of the user, 2026-11-30):

- Q1 (pairs: which record holds the item stock) → A: "iya kerena sekarang melalui items jadi bisa warehouse manapun dan ditambah" (user). Reading shown to the user with data, no objection: an item may hold stock in any warehouse, and the item stock is the sum of all its old records (the FG record and the paired RM record), also when both sit at the same location and month. Applied: BR1 context, BR27, BR28, AC30, Codebase findings (data note), weak point 3. The 2026-08 and 2026-09 overlap of 8 pairs stays a known data note (a possible double entry, [Guessing]); it is not a rule. Example: `KTB-OTB` at `gfg-sby` in 2026-08 shows 165,740 + 84,465 = 250,205. The month 2026-11 has no overlap at one location (`GS15-B` and `GS15-W` sit at different locations). Write side: BR29, decided in round 3, Q1.
- Q2 (8 SKU collisions) → A: option 1. The item stores its own "kode lama". The RM side of each `A10M-*` collision gets a new SKU and the old code `A10M-xxx`. `PB15-HS` stays two items unless the user pairs them in the old data first. An item without an old code holds no stock until the last slice. One old code finds both records of a pair (user). Applied: BR25, AC26, AC29, AC35, AB7, AB11, Open questions for ARC. Refinement from the code, for confirmation (A9): an FG item finds its RM record by the pair link, not by code equality, because 8 unpaired RM barcodes equal an FG code.
- Q3 (40 RM rows in FG warehouses) → A: option 2, "Praktik nyata, boleh di mana saja". An RM item may hold stock in any warehouse. With Q1, any item type may sit in any warehouse. This replaces round 1, Q3 ("FG bought in FG, RM, QC"). The integer quantity of FG items stays (user). Applied: BR2, BR12, BR13, BR14, BR15, BR27, BR32, BR33, AC2, AC14, AC16, AC17, AC27, AC36, the table "Effect of any item in any warehouse". The 40 rows become valid history, and the opname question (round 3, Q2) follows.
- Q4 (writers) → A: option 1. Every core writer (adjust, transfer, opname, reject, carry) accepts items and writes through the item layer. The old screens and old keys stay live and write the same rows with old ids. New documents hold the item. Old documents keep old ids. S0.2 for the core files plus the four missed files is the first task (user). Applied: BR30, BR31, AC28, AC37, AC38, Recommendation, ARC list.
- Q5 (screens) → A: option 2. Two screens, one for FG items and one for RM items, each with the tabs "Daftar" and "Ringkasan". The lists are paged (ADR 0013 window). The menu entries sit in the group "Gudang" beside the old entries. The old names return in the last slice (user). Applied: BR33, AC36, C7.


Round 3 (answers of the user, 2026-11-30):

- Q1 (write target of a pair) → A: option 1. The posting target follows the Warehouse type. An FG-type Warehouse uses the FG record. Any other Warehouse uses the RM record. HOLD always uses the RM record. An OUT is limited to the balance of that one record. `KTB-OTB` OUT 200,000 at `gfg-sby` in 2026-08 is refused with `STOCK_INSUFFICIENT` because the FG record holds 84,465 (user). Applied: BR29, AC31, AC32 (the item total 250,205 is shown but one posting cannot use it; the message that names the limiting balance), AB12, Recommendation.
- Q2 (opname list) → A: option 1. An opname lists the items of the Warehouse type, plus any other item with a nonzero balance there. The physical surplus of a zero-balance item is recorded by an adjust IN (user). Applied: BR13, AC34, AC40, the effect table.
- Q3 (mixed transfer) → A: option 2, not the recommended option. One item type per transfer document stays (transfer README BR1). A truck with FG and RM items needs two documents (user). Applied: BR12, AC33, the effect table (two transfer rows), the transfer notes in Data. The Warehouse type no longer has to match the document type: the user's round 2 answers replace transfer README BR3 and the check in `transfer.shared.ts:248-252`. No other doc or code states a different rule for the new case. `StockTransfer.entity_type` stays, so the exactly-one-of CHECK is the only transfer CHECK that changes (ARC).
- Q4 (confirmation) → A: "Terima semua". A2–A10 are accepted as answers. No ASSUMPTION row of round 2 is left (user). Applied: the statuses of BR15, BR19, BR25, BR32, BR33, the actor table, C2, C10, C12. A10 closes C10 as an accepted answer; the recount script is an open item for ARC and the plan.

Accepted answers of round 3, Q4 (formerly ASSUMPTION A2–A10; A1 was absorbed by BR12 and BR27):

- A2: the stock condition document list (`inventory/stock-condition`) moves with FG reject, because it lists the reject documents. It is a core stock screen.
- A3: the permission keys of item stock are `warehouse:item-stock:fg:{read,write,reject,reverse-reject}` and `warehouse:item-stock:rm:{read,write}`, with levels view, manage, full, full, view, manage. Reject exists for FG items only. A data migration grants each role the new key at the same action as its old key.
- A4: an item with no old code holds no stock until the last slice. A new good needs its old FG or RM record and its old code first (BR25, AC29).
- A5: an item with stock history is never deleted permanently (BR19).
- A6: the Warehouse type stays and keeps its other jobs (outlet supply, the QC Warehouse rule, list filters). It no longer limits which items a Warehouse holds (BR32).
- A7: the routes are `/warehouse/item-stock/fg` and `/warehouse/item-stock/rm`. The menu entries are "Stok FG Item" and "Stok RM Item" in the group "Gudang". The old names return in the last slice. The Detail Gudang stock tab shows items of both types in this slice.
- A8: the old FG and RM screens keep their type checks (BR30). The item layer is open (BR27). So a row can exist that the old screens cannot create (AC37).
- A9: an FG item finds its RM record by the pair link, not by code equality. An old record maps to at most one item. The old code of an item cannot change once the item has stock history (BR25, AB11).
- A10: production volume equals the development scale until the read-only production recount script runs before the release (slices-todo S1). Transfer, opname, and condition documents may exist in production, so the old-id path of BR31 stays.

ASSUMPTION row (new after round 3; it follows from round 3, Q1 and Q2). At the Ready stop the user moved it to S7c (see "Ready stop" below); it stays open:

- ASSUMPTION A11: the opname balance of an item with two old records is the balance of the record that BR29 picks at that Warehouse, not the sum of both records. Reason: the posting of the opname difference is limited to that record (BR29). With the sum, the opname of `gfg-sby` for 2026-12 would show `KTB-OTB` at 11,800 (FG, 2026-11) + 165,740 (RM, a stale row of 2026-08) = 177,540. A count of 11,800 would then post OUT 165,740 on the FG record and be refused, and no screen could post the RM record at an FG-type Warehouse. The snapshot reads the latest row at or before the count month per record (`count.service.ts:52-56`, `:66-70`). Default: the record of BR29. Applied: BR13, AC40.

Ready stop (user, 2026-11-30):

- "Ready untuk masuk design?" → A: "Ya" (user). Applied: `## Ready` (signed), status line.
- A11 (the opname balance of a pair item) → A: "kenapa tidak kita bahas stock scopes dulu saja, untuk SO kita bahas nanti" (user). A11 stays open and belongs to S7c (opname). It is not part of this job. Applied: Slices (S7c row), the S7c mark on BR13 and AC40, `## Ready`.
- Split → A: "S7-0 + S7a + S7b" (user). This job holds S7-0, then S7a, then S7b, as three PRs into `staging`. S7c (transfer, opname, carry, A11) comes later with its own small discovery. Applied: Slices, the S7c marks on BR11, BR12, BR13, AC12–AC15, AC33, AC34, AC38, AC40, AB9.
- GitHub tracking → A: "ya" (user). The orchestrator creates the milestone and the phase issues.
- The orchestrator added the PRD row (`ready`, Next SA) in `docs/prd/README.md`. This document does not touch it.

Design answers (user, 2026-11-30, questions on the board `item-stock-ui`, `feature-design` step 2). They add rows after the Ready stop; the user directed each of them:

- Design Q1 (how "Kode Lama" is filled) → A: "Intinya semua nanti akan saya isi manual kembali jadi anda tidak perlu bingung" (user). Reading, applied as option 2 "Isi manual": the field is empty on create. The editor fills it per item (FG Builder, RM side panel) or by the optional CSV column KODE LAMA. There is no migration fill, no prefill from the SKU, and no bulk action. Applied: BR34, AC42–AC46, the field in `ui.md`.
- Design Q2 (items without an old code on the stock screen) → A: option 1. Every live item shows. An item without an old code shows the pill "Belum dipetakan", "—" in the stock cells, and no action menu. The Filter dialog has a "Pemetaan" filter, and the filter has its own empty message (user). Applied: BR35, AC47, AC48.
- Design Q3 (export on the item stock list) → A: option 2, not the recommended option. "CSV" and "Print PDF" are direct buttons on the list (the pattern of `feature/item-ui-revisions`). They export the shown columns, the filters, and the month. They need two new report endpoints, the 50,000-row cap (S18), formula escape, the activity log, and a rate limit (user). This reopens AB10 and makes it an S7a rule. Applied: BR36, AC49–AC55, AB10 (rewritten), AB13, AB14. The board text says "daftar" and "bulan yang sama", so the Ringkasan tab (a month range) has no export (AC55); ARC confirms (Open questions for ARC).
- Design Q4 (reject documents) → A: option 1. Two pages for FG reject in S7b. "Riwayat Reject" in the header of the FG screen opens the list at `/warehouse/item-stock/fg/reject`. A row opens the document page at `/warehouse/item-stock/fg/reject/$slug` with attachments and "Balik Dokumen". The reject form stays a side panel (user). Applied: BR37, AC56–AC58.
- Plan note for ARC (orchestrator, 2026-11-30): S7a uses components of `feature/item-ui-revisions` (the filter dialog, `ListReportToolbar`, the quantity side panel). They are not merged into `staging` yet. S7a waits for that merge or reuses the existing components.
- ASSUMPTION A12 (SA, from the design answers): an unknown old code is refused on save (a field error) and on import (a row error). It follows from A4 and BR25: a code with no old record has nothing to map. Applied: BR34, AC43, AC46.
- ASSUMPTION A13 (SA, from the design answers): the Ringkasan tab has no export, because the board text of design Q3 says "daftar" and "bulan yang sama" and Ringkasan uses a month range. The Riwayat Reject list is paged like the two stock tabs. Applied: BR36, AC55, `ui.md`. `ARC` confirms both.
- Rows added after Ready: BR34–BR37, AC42–AC58, AB13, AB14, and the rewrite of AB10. The Ready line stays; the start bundle shows these rows.

## Definition of Ready check

`feature-discovery/references/coverage.md` §4, checked on 2026-11-30 after round 3.

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | `Problem and impact` names the problem, the actors, the outcome, and the success signal | Pass | Problem and impact: problem, who has it, outcome, success signal, non-goals, affected modules |
| 2 | Every coverage category is `Clear` or `N/A` (or "cukup" with `ASSUMPTION` rows) | Pass | Coverage: 13 Clear, 0 Partial, 0 Missing, 0 N/A. C10 is Clear by accepted answer A10 |
| 3 | Every `BRn` has at least one `ACn` and passes §2 | Pass, with a note | BR1 AC1; BR2 AC2; BR3 AC3; BR4 AC4; BR5 AC5, AC6; BR6 AC7; BR7 AC8; BR8 AC9; BR9 AC10; BR10 AC11; BR11 AC12, AC13; BR12 AC14, AC33; BR13 AC15, AC34, AC40; BR14 AC16; BR15 AC17; BR16 AC18; BR17 AC19; BR18 AC20; BR19 AC21; BR20 AC22; BR21 AC22, AC28; BR22 AC23; BR23 AC24; BR24 AC25; BR25 AC26, AC29, AC35; BR26 AC18, AC19; BR27 AC14, AC16, AC27; BR28 AC30, AC32; BR29 AC31, AC32; BR30 AC28, AC37; BR31 AC38; BR32 AC39; BR33 AC36. Note on §2 "singular": BR13, BR25, and BR29 hold more than one sentence; each sentence has its own example. `feature-design` may split the rows |
| 4 | Every question is answered or is an `ASSUMPTION` row | Pass | Round 1 Q1–Q5, round 2 Q1–Q5, round 3 Q1–Q4 answered. One ASSUMPTION row: A11 |
| 5 | Each `Practice:` default has a source, or the question said `[Guessing]` | Pass, with a note | Every `Practice:` line has a URL. The sources were read as search result summaries, not in full. The one line without a source (month rows) is marked [Guessing] and is not a default of a question |
| 6 | Stock, money, or posted documents → the `Abuse cases` rows exist | Pass | AB1–AB12, with AB4 (cross-scope read) and the 429 case in AC41 |
| 7 | No rule assumes an organization boundary or isolation between deployments (S09) | Pass | No BR names an organization or tenant; the module follows ADR 0008 Warehouse scope only |
| 8 | The feature fits the tier; if not, the split or higher tier is proposed now | Pass, with a proposal | Tier Full. The 33 rules are many; the split S7-0, S7a, S7b, S7c is in "Tier and slices" |

Result: the Definition of Ready holds. At the Ready stop the user chose the split S7-0, S7a, S7b (S7c later) and moved A11 to S7c.

Check of the rows added by the design answers (2026-11-30): BR34 AC42–AC46; BR35 AC47, AC48; BR36 AC49–AC55 and AB10, AB13, AB14; BR37 AC56–AC58. Every new rule has a positive and a negative example, and each new AC names its screen.

## Ready

Ready: 2026-11-30, Mikael (SA) — the Definition of Ready holds (`feature-discovery` step 7). The user answered "Ya" at the Ready stop. The split is S7-0, S7a, S7b in this job, and S7c later (Slices).
Next: ARC — the `ui.md` requirements for S7a and S7b are written (2026-11-30). `ARC` writes `api.md`, `data.md`, `flow.md`, the `SOP decisions`, and the plan.

ASSUMPTION rows: A11 (the opname balance of a pair item) stays open. The user moved it to S7c (opname), so it is not part of S7-0, S7a, or S7b. A12 and A13 come from the design answers (Clarifications); they belong to S7a. The start bundle shows all three.

### SA hand-off note (2026-11-30)

SA executor: claude:sonnet (Orca worker).

Self-review, part A (`feature-design` step 6):
- Every user answer appears in the docs: rounds 1–3, the Ready stop, and design Q1–Q4 are in Clarifications with their quotes, and each one names the rows it changed. Pass.
- No rule or term is invented: the rules added after Ready (BR34–BR37) trace to a user answer. Three items come from the SA and are ASSUMPTION rows (A12, A13) or named proposals: the UI words "Minus", "Terposting", and "Dibalik", and the Indonesian texts in `ui.md` → Messages. Pass, with those proposals for the design review.
- Each AC can be tested or checked in a QA black-box case: AC1–AC58; AC54 is QA black box only (L190). Pass.
- Each screen has a Screen flow entry and an `Elements` table: the two item stock screens (Daftar, Ringkasan), the Filter dialog, the Adjust and Reject panels, Riwayat Reject, the document page, the Detail Gudang tab, and the touched item screens. No permission matrix cell is empty (13 actions × 8 roles). Pass.
- `ui.md` has the Screen design decisions table before the first `Elements` table (L326). Pass.
- README AC rows name their screen (route, panel, or `-`). Pass.

Rows added after the Ready stop by the user's design answers: BR34–BR37, AC42–AC58, AB13, AB14, the rewrite of AB10, and A12 and A13. The Ready line stays. The start bundle shows them.

Open questions for `ARC`: the section below holds the full list. The ones that came from the screens:
- Report endpoints (BR36): two per item type, their route order before `/:slug`, the rate limit values, the strict body (AB13), and the columns the server allows. The Ringkasan tab has no export (A13); confirm.
- The reject pages (BR37): the keys (read and reject together, as the old routes), the list and document routes, the attachment upload on create, and the status words "Terposting" and "Dibalik".
- The lookups the screens need: `locations` (Filter dialog, Adjust panel) and `balance` (the record balance in the Adjust panel, AC32).
- The contract of `mapped` and the `mapping` filter (BR35), computed by the server.
- "Kode Lama" on the item contract (BR34): the new field, its check against the old tables, its lock once stock history exists, the item import template, export, and print column. This changes the item module (S1, S2B).
- Dependency: S7a uses components of `feature/item-ui-revisions` (filter dialog, `ListReportToolbar`, quantity side panel) that are not merged into `staging` yet. S7a waits for that merge or reuses the existing components.

## Open items

- Read-only production recount script (slices-todo S1): stock rows, movements, pairs with stock, RM rows in FG-type Warehouses, outlet stock rows, transfer, opname, and condition documents. Owner: ARC and the plan. A10 covers the gap until it runs.
- The 40 stale RM rows at FG-type Warehouses. The 32 RM-only rows join the first opname of `gfg-sby` or `gfg-bdg` (BR13, Q2) and are counted. The 8 rows of pairs stay as history: no screen posts them (the item layer uses the FG record at an FG-type Warehouse, and the old RM adjust refuses an FG-type Warehouse). They show only in the sum of 2026-07 to 2026-09. Decide in the plan whether the recount script lists them for a one-time cleanup.

## Open questions for ARC

- D3: decided for the transition (round 1, Q1): `fg_stocks` and `rm_stocks` stay. The end shape (one `item_stocks` table, or `item_id` on the two tables) is for the last slice.
- D11: `entity_id` in `stock_movements`, `stock_condition_documents`, and `stock_opname_items` has no FK (`schema.prisma:1437-1522`, `:3719-3739`). For the transition, keep the old ids and map by the item map. The end shape is for the last slice. New condition documents and opname lines hold the item (BR31): decide the column.
- Where the item layer lives. `lib/` never imports `src/modules/`, and a feature never imports another feature service (A08, `docs/conventions/discovery.md` §4). Transfer and opname call the layer, so it cannot sit inside `warehouse/item-stock`. Options: a function set in `lib/` that takes `tx`, or a `warehouse/internal` shared file as `transfer.shared.ts` does.
- The map storage (BR25): a field for the old code on `items`, unique per old record, immutable once the item has stock history (A9), and the pair link lookup for the RM record. Which migration adds it, and the item screens, import, export, and print that then change (S1, S2B).
- The record rule of BR29 as code: the table per Warehouse type (`fg_stocks` at an FG-type Warehouse, `rm_stocks` elsewhere, HOLD always `rm_stocks`), a Warehouse with both types resolves to RM (`warehouse-destination.ts:10-13`), and the lock order over the two records of one item (L346; `stock-ledger.ts:55-67`, `TABLES` `:48-51`). An OUT never draws on the other record. AB12 tests two parallel postings.
- The sum read of BR28: a read over both records per location, condition, and month, in one query per page (D09). The same read for the stock tab, the screens, and the transfer picker. The opname snapshot reads one record (A11).
- The opname list of BR13: the Warehouse type items plus every other item with a nonzero latest balance at that Warehouse, in one statement per type (D09, `count.service.ts:44-71`).
- The integer rule of BR3 against the RM record: `rm_stocks.qty` is `Decimal(18,2)`, and an old RM screen can write decimals to the RM record of a pair (BR30). The layer shows the stored value. Decide whether the old RM screen must refuse decimals for a pair.
- Row structure: one row per item, location, condition, and month (BR1, BR7), or a running balance per ledger entry. The exact-month rule is a business rule; the structure is not. For the last slice.
- FK from the stock rows to `items` at the last slice: `Restrict`, not `Cascade` (BR19). Today both stock tables cascade (`schema.prisma:1405`, `:1427`).
- New documents hold the item (BR31): `stock_transfer_items` needs an item column, and the exactly-one-of CHECK changes (`schema.prisma:1597-1627`). `StockTransfer.entity_type` stays (round 3, Q3), so the document type and the line item type must agree. Old documents keep old ids and stay readable.
- Note for S4: QC incoming and handover still read the Warehouse type for the destination kind and the QC rule (`warehouse-destination.ts:10-13`, `incoming.service.ts:419-422`, `handover.service.ts:274-281`). S4 decides how they use the type once any item may sit anywhere.
- `MovementEntityType` (FG, RM) and the movement rows: the movement of an item write keeps the old record id and type (storage stays).
- Route segment `item-stock` is a new static sibling of `/warehouse/$slug`; add it to the active-menu exclusion (`sidebar.config.ts:681-683`) and check the warehouse slug rule.
- The retention job of `items` (D11 in the item README) must skip an item with stock history (BR19).
- The carry job passes (`PASSES`, `carry.service.ts:17-18`) for items, and the system "Dalam Perjalanan" rows.
- The old screens (BR30) list stock by the location filters of their own type checks (`rm/stock/stock.service.ts:243`); they may not offer an FG-type Warehouse as a location for RM rows. A8 says the old screens do not change.
- The refusal message of BR29 and the adjust dialog show the balance of the posting record (AC32). The Indonesian text is a proposal for `ui.md`.
- Test fixtures: 85 API test files create stock rows by `fg_id` or `rm_id`; they stay valid under the layer.
- Permission keys (A3): add the six keys to `permissions.ts`, `permission-levels.ts`, and `permission-dependencies.ts`, and write the grant migration (L243).
- The recount script and the stale RM rows (Open items).
- Report endpoints (BR36): `POST /report/csv` and `POST /report/print` per item type, before `/:slug`. Strict body with the filter fields only, the columns the server allows, `REPORT_MAX_ROWS` 50,000, UTF-8 BOM, CRLF, formula escape, `logActivity`, and the rate limit values (AB13, AB14). Per `export-csv`, this is a new endpoint and a new shared report schema, so it is Full.
- The Ringkasan tab has no export (A13, BR36). Confirm, or add the endpoints in a later slice.
- Reject pages (BR37): the list and document routes under `warehouse/item-stock/fg/reject`, the read and reject keys required together (as `reject.route.ts:39-41`), the attachment upload after create, the attachment delete route (no UI, BR37), and the status words "Terposting" and "Dibalik" for POSTED and REVERSED.
- Lookups of the screens: `locations` (Filter dialog, Adjust panel, Reject panel) and `balance` (the record balance and the item total in the Adjust panel, AC32).
- The contract of `mapped` and of the `mapping` filter (BR35): the server computes "Belum dipetakan" from the old code.
- "Kode Lama" on the item contract (BR34, A9, A12): the field `old_code`, the check against `finish_goods.code` and `raw_materials.barcode`, the uniqueness per old record, the lock once stock history exists (L346), the item import template, export, and print column. It changes the item module (S1, S2B) and its `ui.md` (README AC42–AC46).
- Dependency (orchestrator, 2026-11-30): S7a uses the filter dialog, `ListReportToolbar`, and the quantity side panel of `feature/item-ui-revisions`, which are not merged into `staging`. S7a waits for that merge or reuses the existing components.
- The item list link of the pill "Belum dipetakan" opens `/item/{fg,rm}?search=<SKU>`. Check that the item list route reads `search` from the URL.
- Scope of the Detail Gudang tab (BR24): the tab keeps the Warehouse scope of ADR 0008; the new source is the sum of the old records (BR28).
