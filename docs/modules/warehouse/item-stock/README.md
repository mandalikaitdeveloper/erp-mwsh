# Item stock

Status: discovery, round 3 (no plan yet). Not Ready.
Owner modules (proposed; the module `warehouse` is decided, round 1, Q2): backend `apps/api/src/modules/application/warehouse/item-stock/`, contract `packages/shared/src/warehouse/item-stock/`, frontend `apps/web/src/features/warehouse/item-stock/`. The stock ledger stays in `apps/api/src/lib/stock-ledger.ts`.
Base path (proposed): `/api/app/warehouse/item-stock` (`/fg` and `/rm` per type). Web route (proposed): `/warehouse/item-stock/fg` and `/warehouse/item-stock/rm`.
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
3. **Items have no link to the old tables, but the layer needs a map.** The map is not one to one by SKU. 8 FG codes equal the barcode of a different RM, and 5 of them hold stock on both sides. 77 pairs become one item. Answered by round 2, Q2 (the item stores its old code, BR25) and Q1 (the sum, BR28). The write side stays open: round 3, Q1. [Certain, development data]
4. **A cut-over is not one slice.** Not applicable after round 1, Q1: there is no cut-over and no freeze.
5. **A new item has no old record, so it cannot hold stock.** `fg_stocks.fg_id` and `rm_stocks.rm_id` are foreign keys to `finish_goods` and `raw_materials` (`schema.prisma:1405`, `:1427`). Under round 1, Q1 the layer writes these rows. An item with no old record has no row to write. A new good needs its old FG or RM record and its old code first, until the last slice (ASSUMPTION A4, BR25). [Certain]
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

**Transfer rules that the answers touch (round 3, Q3).** Transfer README BR1 (one entity type per document) has the source "user (first answer); ASSUMPTION A1". BR3 (Warehouse type must match) has the source "user Q4" of that module (`docs/modules/warehouse/transfer/README.md:277-279`). Round 2, Q3 replaces BR3. BR1 is open.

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
| Transfer: Warehouse type must match the entity | `transfer.shared.ts:226`, `:248-252`; picker `transfer.service.ts:176` | RM lines need RAW_MATERIAL, FG lines need FINISH_GOODS | The type check goes. STANDARD role, live Warehouse, and the supply route stay (`transfer.shared.ts:259`) | BR12 |
| Transfer: one entity type per document | transfer README BR1 (`user (first answer); ASSUMPTION A1`); `schema.prisma:1561` | RM lines only, or FG lines only | Open: round 3, Q3 | BR12, AC33 |
| Opname snapshot | `count.service.ts:47`, `:61` | Lists every live FG if the Warehouse has FINISH_GOODS, every live RM if it has RAW_MATERIAL | Open: round 3, Q2 | BR13, AC34 |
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

For round 3, the recommended defaults are: a posting for a pair uses the record of the Warehouse type, and HOLD uses the RM record (BR29); a stock opname lists the items of the Warehouse types plus every other item with a nonzero balance there; and a transfer may mix FG and RM items.

## Actors and permissions

Keys follow the module `warehouse` (round 1, Q2). The names below are proposals (ASSUMPTION A3). The grant is a data migration: each role that holds an old key gets the matching new key at the same action, as item README BR15 did.

| Actor | Can | Permission key | Level | Scope (S05) | Status |
|---|---|---|---|---|---|
| Inventory user | Read FG item stock lists and summaries | `warehouse:item-stock:fg:read` (proposed; old `inventory:fg-stock:read`) | view | all warehouses and outlets | proposed |
| Inventory user | Adjust FG item stock | `warehouse:item-stock:fg:write` (old `inventory:fg-stock:write`) | manage | all warehouses and outlets | proposed |
| Inventory user | Reject FG item stock and reverse it | `warehouse:item-stock:fg:reject`, `warehouse:item-stock:fg:reverse-reject` | full | all locations | proposed |
| Inventory user | Read RM item stock lists and summaries | `warehouse:item-stock:rm:read` (old `inventory:rm-stock:read`) | view | all warehouses | proposed |
| Inventory user | Adjust RM item stock | `warehouse:item-stock:rm:write` (old `inventory:rm-stock:write`) | manage | all warehouses | proposed |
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

Out of scope:
- Release to production before the last slice (BR22).
- A cut-over, a freeze, a copy of balances, a dual write, and an opening balance (round 1, Q1).
- QC incoming, issue, handover, and the PO receipt reversal (S4); outlet (S10); integration (S11); forecast and RM Recommendation readers (S3b, S8). They keep their code and call the layer when they move (BR26).
- Any change of the old FG and RM stock screens, their keys, and their type checks (BR30).
- Stock valuation and cost.
- A change of the exact-month rule (user decision 2026-11-13; ARC may still pick the row structure).

## Business rules

Rows carry an old behavior of the code (L327) unless the status says "decided" or "proposed". A "proposed" row waits for the user (round 3).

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
| BR11 | Stock between Send and Receive sits in "Dalam Perjalanan" and counts as stock in the Forecast. A daily job writes its month row, with no movement. | ADR 0009 decisions 2, 5, 6 | service + job | carried |
| BR12 | A transfer moves stock between two live STANDARD Warehouses along a "Dipasok dari" route. The Warehouse type does not limit the items. Whether one transfer may mix FG and RM items follows round 3, Q3. | `transfer.shared.ts:259`; user round 2, Q1 and Q3 | service | decided; mixing proposed |
| BR13 | A stock opname snapshots the GOOD balance of the items of one Warehouse at "Mulai hitung", counts blind, and posts the difference through the ledger after approval. Which items are listed follows round 3, Q2. | `count.service.ts:44-71`; opname README Purpose | service | carried; list proposed |
| BR14 | Manual adjust posts GOOD IN or OUT at any live STANDARD Warehouse, or at an FG outlet. It refuses a QC Warehouse and a month older than 6 months. | `fg/stock/stock.service.ts:227`, `:498`; `rm/stock/stock.service.ts:243`, `:501`; opname README → Codebase findings; user round 2, Q3 | service | decided |
| BR15 | FG reject moves GOOD to REJECT with a condition document at any live Warehouse except a QC Warehouse, or at an outlet. A reversal restores it once. Reject is for FG items only, as today. | `reject.service.ts:102`, `:111-113`, `:265`, `:327`; `schema.prisma:1503` | service + DB | carried; place widened (A3) |
| BR16 | A PO receipt goes to HOLD at the QC Warehouse. A quality decision moves HOLD to GOOD or REJECT. A handover moves GOOD to the destination Warehouse. | `incoming.service.ts:828`, `:1504`; `handover.service.ts:727` | service | moves in S4 (user round 1, Q4) |
| BR17 | An integration client posts FG documents at its outlets. The Integration API reads outlet FG stock by SKU and keeps its wire shape. | `stock-document.service.ts:200`; item README BR18 | service | moves in S11 (user round 1, Q4) |
| BR18 | A Warehouse role cannot change after any stock row or movement exists, including stock written through the item layer. | `warehouse.service.ts:84-100` | service | carried |
| BR19 | An item with stock history cannot be deleted permanently. Clean Trash skips it. The FK to the item is Restrict, not Cascade. | `fg.service.ts:741-753`; `item-trash.shared.ts:66`; Odoo practice | service + FK | proposed (A5) |
| BR20 | Each core reader (stock tab, stock screens, transfer picker, opname snapshot) reads stock through the item layer by the exact month and the same condition rules. The other readers keep their code until their slice. | `forecast.stock.shared.ts`; BR7, BR10; user round 1, Q4 | read | decided |
| BR21 | Storage stays in `fg_stocks` and `rm_stocks` until the last slice. The item layer and the old code read and write the same rows. So there is one number per stock, no copy, no freeze, and no reconciliation. | user round 1, Q1; L026; dual-write practice | design of the layer | decided |
| BR22 | The stock slice does not change production behavior. Production keeps the old FG and RM stock until the last slice. | item README:179 (Rollout); user, request of 2026-11-30 | release | decided |
| BR23 | Each stock change writes the activity log. | AGENTS.md → Backend rules | controller | carried |
| BR24 | A user reads the stock of a Warehouse only inside the access scope of the role. | ADR 0008; `docs/product-context.md` (Warehouse access scope) | route + service | carried |
| BR25 | Each item stores its own old code ("kode lama"): the old FG code or the old RM barcode. An FG item finds its FG record by the code and its RM record by the pair link of that FG. An RM item finds its RM record by the code. An old record maps to at most one item. An item without an old code holds no stock until the last slice, and a posting for it is refused. | user round 2, Q2 (option 1); item README:42, BR3; `schema.prisma:1405`, `:1427` (FK) | service + DB | decided; pair-link and uniqueness details A9 |
| BR26 | The layer offers the functions that later slices call: post by item, read by item and month, lock by item. This slice does not change the code of S3b, S4, S8, S10, and S11. | user round 1, Q4 | lib | decided |
| BR27 | Any item may hold stock in any live STANDARD Warehouse, FG or RM, in an FG, an RM, or both-type Warehouse. The Warehouse type does not limit the items in the item layer. | user round 2, Q1 and Q3 (replaces round 1, Q3 "FG bought in FG, RM, QC") | service | decided |
| BR28 | The stock of an item at a location, condition, and month is the sum of its old records there (the FG record plus the paired RM record). Two records at one location and month add up. | user round 2, Q1 ("bisa warehouse manapun dan ditambah"; reading shown to the user, no objection) | read | decided |
| BR29 | A new posting for an item with two old records uses one record. At an FG-type Warehouse it uses the FG record. At every other Warehouse it uses the RM record. HOLD always uses the RM record. An item with one old record always uses it. The OUT of a posting is limited by the balance of the chosen record, or draws on the other record when round 3, Q1 option 2 applies. | `warehouse-destination.ts:10-13` (a both-type Warehouse is RM); CHECK `fg_stocks_condition_check` | service | proposed (round 3, Q1) |
| BR30 | The old FG and RM stock screens and their keys stay live. They write the same rows with old ids, and keep their own type checks. | user round 2, Q4 (option 1); A8 | route | decided |
| BR31 | A new transfer, opname, and condition document holds the item. A document created before this slice keeps its old ids, stays readable, and keeps working. | user round 2, Q4 (option 1) | service + DB | decided |
| BR32 | The Warehouse type keeps its other jobs: outlet supply, the QC Warehouse rule, and the list filters. It no longer limits which items a Warehouse holds. | user round 2, Q3; `outlet-supply.service.ts:64`; `warehouses_qc_incoming_type_check` | service | proposed (A6) |
| BR33 | Item stock has two screens, one for FG items and one for RM items, each with the tabs "Daftar" and "Ringkasan". Both lists are paged with the list window of ADR 0013. Their menu entries sit in the group "Gudang" beside the old entries. The old names return in the last slice. The stock tab of Detail Gudang shows items of both types. | user round 2, Q5 (option 2); round 1, Q4 (the stock tab is core) | UI | decided; names proposed (A7) |

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given FG item `GOR-30` with GOOD 10 at `gfg-sby` and GOOD 4 at `gfg-cbb` in 2026-11, when an editor opens its stock, then two location rows show 10 and 4, and the total is 14 | Stock list | route test |
| AC2 | BR2 | Given FG item `GOR-30` with no RM record, when a posting puts 5 in HOLD at `gudang-qc`, then it is refused and no balance changes. Given RM item `FO-AAA`, when QC posts HOLD 5 at `gudang-qc`, then the RM record holds HOLD 5 | - | service test |
| AC3 | BR3 | Given RM item `FO-AAA` and FG item `GOR-30`, when IN 2.50 posts for each, then the RM balance rises by 2.50 and the FG posting is refused for its decimals | - | service test |
| AC4 | BR4 | Given RM item `FO-AAA` with GOOD 10 at `grm-prd`, when IN 5 posts with reason "Adjust", then the balance is 15 and one movement has type IN, qty 5, qty before 10, qty after 15, and the actor | - | service test |
| AC5 | BR5 | Given GOOD 10 in 2026-11 and 4 in 2026-12, when OUT 6 posts in 2026-11, then it is refused with `STOCK_INSUFFICIENT` because 2026-12 would be -2; 2026-11 stays 10 and 2026-12 stays 4 | - | service test |
| AC6 | BR5 | Given GOOD 10, when OUT 11 posts, then it is refused with `STOCK_INSUFFICIENT`. Given an outlet FG balance 3, when an integration sale document posts 5, then the balance is -2 | - | service test |
| AC7 | BR6 | Given GOOD 10 in 2026-11 and no 2026-12 row, when IN 5 posts in 2026-12, then 2026-12 is 15 and 2026-11 is 10. When IN 3 then posts in 2026-11, then 2026-11 is 13 and 2026-12 is 18 | - | service test |
| AC8 | BR7 | Given an October row of 6 and no November row, when the November stock list opens, then it shows 0 and "Belum SO bulan ini" with the last balance 6 | Stock list | route + UI test |
| AC9 | BR8 | Given an opname in COUNTING at `gfg-sby`, when an adjust posts at `gfg-sby`, then the answer is 409 `STOCK_WAREHOUSE_FROZEN`. The same adjust at `gfg-cbb` succeeds | - | service test |
| AC10 | BR9 | Given one idempotency key, when the same adjust is sent twice, then one movement exists and the second answer equals the first. When the second request has another qty, then it is refused | - | service + race test |
| AC11 | BR10 | Given item `FO-AAA` with GOOD 8 at `grm-prd`, GOOD 5 and HOLD 3 at `gudang-qc`, when the Forecast reads it, then operational stock is 8 and "Di QC" is 8 | RM Recommendation | read test (S3b) |
| AC12 | BR11 | Given GOOD 10 at `grm-prd`, when a transfer of 6 is sent, then `grm-prd` is 4, "Dalam Perjalanan" is 6, and the Forecast stock is 10. When `grm-kdn` receives 6, then transit is 0 and `grm-kdn` is +6 | Transfer detail | service test |
| AC13 | BR11 | Given 6 in "Dalam Perjalanan" in 2026-11 and no 2026-12 row, when the carry job runs in 2026-12, then 2026-12 holds 6 and no movement is written. A second run changes nothing | - | job test |
| AC14 | BR12 | Given RM item `FO-AAA` with GOOD 10 at `grm-prd`, when a transfer of 4 goes from `grm-prd` to `gfg-sby` (an FG-type Warehouse), then it is accepted. Given `gfg-cbb` is not supplied from `gfg-sby`, then a transfer between them answers 400 `STOCK_TRANSFER_ROUTE_INVALID` | Transfer form | service test |
| AC15 | BR13 | Given `gfg-sby` with item A in 2026-11 at 12 and item B only in 2026-10 at 7, when "Mulai hitung" runs, then the snapshot is 12 and 7. When B is counted 9, then the approved posting is IN 2. A trashed item is not in the snapshot | Opname detail | service test |
| AC16 | BR14 | Given a posting date 7 months back, when an adjust posts, then it is refused. An adjust at `gudang-qc` is refused. Given RM item `GB-2`, when an adjust IN 100 posts at `gfg-sby` through the item layer, then it succeeds | Adjust dialog | service test |
| AC17 | BR15 | Given FG GOOD 10 at `gfg-sby`, when 4 are rejected, then GOOD is 6 and REJECT is 4 with one condition document. A reversal returns 10 and 0. A second reversal of the same document is refused. A reject at `gudang-qc` is refused | Reject dialog | service test |
| AC18 | BR16 | Given the QC and PO paths of S4, when the stock slice ships, then their code and tests do not change (they call the old ledger entry as before) | - | S4 tests unchanged |
| AC19 | BR17 | Given outlet `OUT-01` with FG `GOR-30` GOOD 12, when an integration client reads the outlet stock, then the answer shows 12, and the response fields equal the baseline | - | integration test (unchanged) |
| AC20 | BR18 | Given `gfg-sby` with stock history written through the item layer, when its role changes from STANDARD to QC_INCOMING, then the answer is 400 `WAREHOUSE_STOCK_ROLE_LOCKED` | Warehouse form | service test |
| AC21 | BR19 | Given item `X-01` in Trash with one movement, when Clean Trash runs, then the item stays and the skipped count is 1. A permanent delete of it is refused. Item `X-02` without history is deleted | Item list | route test |
| AC22 | BR20, BR21 | Given item `GOR-30` with GOOD 10 at `gfg-sby`, when IN 5 posts through the item layer, then the Warehouse stock tab and the item stock list both show 15 | Stock tab, stock list | cross-module test |
| AC23 | BR22 | Given the stock slice on staging, when the 85 existing stock test files run, then they pass. Each changed expectation is listed in the plan | - | full API test run |
| AC24 | BR23 | Given an adjust, when it posts, then one activity log row exists | - | route test |
| AC25 | BR24 | Given a user with `warehouse:read:gfg-sby` only, when they read the stock of `grm-prd`, then the answer is 404 and `grm-prd` is not in their list | Warehouse detail | route test |
| AC26 | BR25 | Given FG item `A10M-GOR` (old code `A10M-GOR`) and RM item `ATM-A10M-GOR` (old code `A10M-GOR`), when each reads 2026-11 stock, then the FG item shows 8,822 and the RM item shows 321. The FG item does not read the unpaired RM barcode `A10M-GOR` | Stock list | map test |
| AC27 | BR27, BR3 | Given FG item `KTB-OTB` with "Rencanakan Pembelian", when GOOD 12 posts at `gfg-sby` and GOOD 5 at `grm-prd`, then both succeed and the GOOD total is 17. When IN 2.5 posts at `grm-prd`, then it is refused for its decimals | Stock list | service test |
| AC28 | BR21, BR30 | Given FG `GOR-30` with GOOD 10 at `gfg-sby` and an item for it, when the old FG stock screen adjusts IN 5 on the same FG and Warehouse, then the item stock shows 15 and no second balance exists | Old and new stock list | cross-module test |
| AC29 | BR25 | Given item `NEW-01` with no old code, when an adjust posts for it, then it is refused with a clear message and no row exists | Adjust dialog | service test |
| AC30 | BR28 | Given pair `KTB-OTB` with RM 165,740 and FG 84,465 at `gfg-sby` in 2026-08, when its item stock opens for 2026-08, then `gfg-sby` shows 250,205. For 2026-11 it shows FG 11,800 at `gfg-sby` and 3,800 at `gfg-cbb`, total 15,600. Given pair `GS15-B` in 2026-11, then the total is 747 + 280 = 1,027 | Stock list | service test |
| AC31 | BR29 | Given pair `GS15-B` with FG 201 at `gfg-cbb` and RM 78 at `grm-prd`, when OUT 10 posts at `gfg-cbb` and OUT 10 at `grm-prd`, then the FG record is 191 at `gfg-cbb`, the RM record is 68 at `grm-prd`, and the item total is 1,007. When HOLD 3 posts at `gudang-qc`, then the RM record holds HOLD 3 | Adjust dialog | service test (pending round 3, Q1 for the OUT limit) |
| AC32 | BR29 | Given `KTB-OTB` at `gfg-sby` in 2026-08 with FG 84,465 and RM 165,740, when OUT 200,000 posts there, then option 1 refuses it with `STOCK_INSUFFICIENT` (the FG record holds 84,465), and option 2 draws FG 84,465 and RM 115,535, leaving RM 50,205 | Adjust dialog | service test (pending round 3, Q1) |
| AC33 | BR12 | Given a transfer with FG item A (5) and RM item B (12.50), when it is saved, then option 1 of round 3, Q3 accepts both lines, and option 2 refuses it because the types differ | Transfer form | service test (pending round 3, Q3) |
| AC34 | BR13 | Given `gfg-sby` with RM item `PB10M-BL` at GOOD 500 in 2026-11 and RM item `PB10M-GG` at 0, when "Mulai hitung" runs, then option 1 of round 3, Q2 lists `PB10M-BL` with system qty 500 and does not list `PB10M-GG` (unless its type is counted) | Opname detail | service test (pending round 3, Q2) |
| AC35 | BR25 | Given an FG item whose old FG has a paired RM, when its stock opens, then both records are read (FG by code, RM by the pair link). Given two items that claim one old record, then the second save is refused | Item form | service + route test |
| AC36 | BR33, BR27 | Given the Detail Gudang stock tab of `gfg-sby`, when it opens, then it shows FG items and RM items (both tabs), with no 422 for an RM item. Given the FG item stock screen with 30 rows and 25 per page, then page 2 shows 5 rows and the tabs "Daftar" and "Ringkasan" exist | Stock tab, item stock screens | route + UI test |
| AC37 | BR30 | Given RM item `GB-2`, when the old RM adjust screen adjusts it at `gfg-sby`, then it is refused as today. The same adjust through the item layer succeeds (AC16) | Old RM stock screen | route test |
| AC38 | BR31 | Given a transfer created before the slice (lines with `fg_id`), when it is received after the slice, then it posts to the old FG record as before. A new transfer holds the item | Transfer detail | service test |

QA scope: black box AC1–AC38 once round 3 fixes AC31–AC34; white box BR1–BR33. `feature-plan` copies this line into `Execution Context`.

## Abuse cases

The module touches stock, so the section is required.

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Oversell race | 20 parallel OUT 1 against FG GOOD 1 | One success, 19 `STOCK_INSUFFICIENT`, balance 0, one movement | D12–D14, BR5 | race test | planned |
| AB2 | Double submit | The same adjust key sent twice, in sequence and in parallel | One movement; the second answer equals the first | S11, BR9 | race test | planned |
| AB3 | Tampered quantity | Delta 0, NaN, 3 decimals on an RM, 2,147,483,648 on an FG | Refused; no balance changes | S10, BR3 | service test | planned |
| AB4 | Cross-scope read | A user reads the stock of a Warehouse outside the scope | 404; not in the list | S09, BR24 | route test | planned |
| AB5 | Freeze bypass | A transfer receive or an adjust through the item layer, or through the old screen, at a frozen Warehouse | 409 `STOCK_WAREHOUSE_FROZEN` for each path | BR8 | service tests | planned |
| AB6 | Delete versus posting | Clean Trash runs while a posting writes the same item | The posting commits and the item stays, or the delete commits and the posting fails. Never a stock row without its item | BR19, D14 | race test | planned |
| AB7 | Wrong old record | An item reads or posts to a record of another good (the 8 collisions, an unpaired RM with the same barcode, a pair) | Never: each item reads and writes its mapped records only | BR25 | map test | planned |
| AB8 | HOLD without an RM record | A posting puts HOLD on an item that has no RM record, or on an FG record | Refused; no balance changes | BR2, BR29 | service test | planned |
| AB9 | Carry repeat | The carry job runs twice, or parallel to a posting | One row per key; no lost update | J03, BR11 | job test | planned |
| AB10 | Formula in export | An item name starts with `=` in a stock CSV export or print | The export escapes it | export-csv | export test | planned (if the stock screens export) |
| AB11 | Map hijack | An editor with `item:fg:write` sets the old code of an item to the code of another good, to read or move its stock | Refused: one old record maps to one item, and the old code does not change once the item has stock history | BR25, S01 | route test | planned (A9) |
| AB12 | Two records, one overdraw | Two parallel OUT postings on a pair at one location, one on each record | The balance of each record never goes below 0; the lock order covers both records | D12–D14, BR29 | race test | planned |

## SOP decisions

None yet. D3 and D11 go to `ARC` (Open questions for ARC).

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user round 1, Q1 and Q4; Problem and impact (success signal) |
| C2 | Actors, permissions, scope | Partial | Existing keys (`permissions.ts:52-63`, `:134-146`, `:158`). Six new keys proposed (A3); the user confirms in round 3, Q4 |
| C3 | Scope and non-goals | Clear | user round 1 and round 2; Scope |
| C4 | Rules and examples | Partial | BR1–BR33 with AC1–AC38. BR12, BR13, BR29 and AC31–AC34 wait for round 3, Q1–Q3 |
| C5 | Data, lifecycle, delete strategy | Partial | Storage stays (round 1, Q1); the map and old codes decided (round 2, Q2); the sum rule decided (round 2, Q1). BR29 and BR19 wait for round 3 (Q1, Q4). D11 is for ARC |
| C6 | States and transitions | Clear | Opname, transfer, QC, and condition document states stay as they are (their module docs) |
| C7 | UX flow and list mode | Clear | user round 2, Q5 (two screens, tabs, paged, menu in "Gudang"); stock tab decided (round 1, Q4); empty and error states follow `docs/DESIGN.md` and are written in `ui.md` |
| C8 | Edge, failure, and abuse cases | Partial | AB1–AB12. AB12 and AC32 wait for round 3, Q1 |
| C9 | Integrations and background work | Clear | Carry job is core and writes through the layer (round 2, Q4); QC, outlet, integration, and forecast keep their paths (round 1, Q4); the job retry rule stays (J03) |
| C10 | Non-functional, privacy, compliance | Partial | Development volume known (Data). Production volume Missing (A10 covers it); no personal data |
| C11 | Impact on modules and the contract | Partial | Writers, readers, slices, and the effect table listed. The new contract (routes, DTOs) is design; the open list is in "Open questions for ARC". Clear after round 3 |
| C12 | Terminology | Partial | "item stock", "stok item", and "kode lama" are new. Names of the screens proposed (A7). `docs/product-context.md` gets them in design |
| C13 | Completion signal | Partial | AC list exists; AC31–AC34 wait for round 3 |

## Clarifications

### Session 2026-11-30

Round 1 (answers of the user, 2026-11-30):

- Q1 (transition model) → A: option 1, "Ledger berbasis item di atas tabel lama (branch by abstraction)". Item stock is read and written through one item-based layer. Storage stays `fg_stocks` and `rm_stocks` (SKU map) until the last slice. One number, no freeze. Not a cut-over, not a read-only bridge, not a dual write (user). Applied: Purpose, Problem and impact, Scope, BR21, BR25, BR26, AC22, AC28, AC29, weak points 1 and 4, Recommendation, S0.2 finding.
- Q2 (location) → A: option 1, module `warehouse`. The requirement doc moved to `docs/modules/warehouse/item-stock/` (user). Applied: header, links, Actors and permissions (proposed keys), Codebase findings (menu and route facts), Open questions for ARC.
- Q3 (FG item "Rencanakan Pembelian") → A: option 1. It may hold stock in FG, RM, and QC warehouses; the quantity is an integer; HOLD only at a QC Warehouse (user). **Replaced in round 2, Q3:** any item type may sit in any warehouse. The integer rule of FG items stays (BR3). The HOLD rule is now BR2.
- Q4 (scope) → A: option 1, core only: ledger, balance, adjust, transfer, opname, reject, the stock tab, and the stock screens. QC and PO (S4), outlet (S10), integration (S11), and forecast (S3b, S8) move in their own slices (user). Applied: Scope, Writers and Readers (column "Slice"), BR16, BR17, BR20, BR26, AC18, AC19.
- Q5 (opening balance) → N/A. Q1 keeps the old storage and its balances. No first balance is entered, so no opening balance exists.

Round 2 (answers of the user, 2026-11-30):

- Q1 (pairs: which record holds the item stock) → A: "iya kerena sekarang melalui items jadi bisa warehouse manapun dan ditambah" (user). Reading shown to the user with data, no objection: an item may hold stock in any warehouse, and the item stock is the sum of all its old records (the FG record and the paired RM record), also when both sit at the same location and month. Applied: BR1 context, BR27, BR28, AC30, Codebase findings (data note), weak point 3. The 2026-08 and 2026-09 overlap of 8 pairs stays a known data note (a possible double entry, [Guessing]); it is not a rule. Example: `KTB-OTB` at `gfg-sby` in 2026-08 shows 165,740 + 84,465 = 250,205. The month 2026-11 has no overlap at one location (`GS15-B` and `GS15-W` sit at different locations). Write side: BR29, proposed in round 3, Q1.
- Q2 (8 SKU collisions) → A: option 1. The item stores its own "kode lama". The RM side of each `A10M-*` collision gets a new SKU and the old code `A10M-xxx`. `PB15-HS` stays two items unless the user pairs them in the old data first. An item without an old code holds no stock until the last slice. One old code finds both records of a pair (user). Applied: BR25, AC26, AC29, AC35, AB7, AB11, Open questions for ARC. Refinement from the code, for confirmation (A9): an FG item finds its RM record by the pair link, not by code equality, because 8 unpaired RM barcodes equal an FG code.
- Q3 (40 RM rows in FG warehouses) → A: option 2, "Praktik nyata, boleh di mana saja". An RM item may hold stock in any warehouse. With Q1, any item type may sit in any warehouse. This replaces round 1, Q3 ("FG bought in FG, RM, QC"). The integer quantity of FG items stays (user). Applied: BR2, BR12, BR13, BR14, BR15, BR27, BR32, BR33, AC2, AC14, AC16, AC17, AC27, AC36, the table "Effect of any item in any warehouse". The 40 rows become valid history, and the opname question (round 3, Q2) follows.
- Q4 (writers) → A: option 1. Every core writer (adjust, transfer, opname, reject, carry) accepts items and writes through the item layer. The old screens and old keys stay live and write the same rows with old ids. New documents hold the item. Old documents keep old ids. S0.2 for the core files plus the four missed files is the first task (user). Applied: BR30, BR31, AC28, AC37, AC38, Recommendation, ARC list.
- Q5 (screens) → A: option 2. Two screens, one for FG items and one for RM items, each with the tabs "Daftar" and "Ringkasan". The lists are paged (ADR 0013 window). The menu entries sit in the group "Gudang" beside the old entries. The old names return in the last slice (user). Applied: BR33, AC36, C7.

ASSUMPTION rows (defaults that apply until the user answers; the start bundle shows them). Round 3, Q4 asks the user to confirm A2–A10 in one answer.

- ASSUMPTION A1 (absorbed): a transfer of an FG item between an RM Warehouse and an FG Warehouse is allowed. Round 2, Q3 decided it: BR12, BR27.
- ASSUMPTION A2: the stock condition document list (`inventory/stock-condition`) moves with FG reject, because it lists the reject documents. It is a core stock screen.
- ASSUMPTION A3: the permission keys of item stock are `warehouse:item-stock:fg:{read,write,reject,reverse-reject}` and `warehouse:item-stock:rm:{read,write}`, with levels view, manage, full, full, view, manage. Reject exists for FG items only. A data migration grants each role the new key at the same action as its old key.
- ASSUMPTION A4: an item with no old code holds no stock until the last slice. A new good needs its old FG or RM record and its old code first. It follows from round 1, Q1 and round 2, Q2, and the FK on `fg_stocks.fg_id` and `rm_stocks.rm_id`. Applied: BR25, AC29.
- ASSUMPTION A5: BR19 (an item with stock history is never deleted permanently) follows the FG precedent and the Odoo practice.
- ASSUMPTION A6: the Warehouse type stays and keeps its other jobs (outlet supply, the QC Warehouse rule, list filters). It no longer limits which items a Warehouse holds. Applied: BR32.
- ASSUMPTION A7: the routes are `/warehouse/item-stock/fg` and `/warehouse/item-stock/rm`. The menu entries are "Stok FG Item" and "Stok RM Item" in the group "Gudang". The old names ("Stok FG", "Stok RM") return in the last slice. The Detail Gudang stock tab shows items of both types in this slice.
- ASSUMPTION A8: the old FG and RM screens keep their type checks (BR30). The item layer is open (BR27). So a row can exist that the old screens cannot create. Applied: AC37.
- ASSUMPTION A9: the map rules of BR25: an FG item finds its RM record by the pair link; an old record maps to at most one item; the old code of an item cannot change once the item has stock history.
- ASSUMPTION A10: the volume of production equals the development scale until the read-only production recount runs before the release (slices-todo S1). Transfer, opname, and condition documents may exist in production, so the old-id path of BR31 stays.

## Round 3 questions (waiting for the user)

**Q1 — Target tulis pasangan: Saat item punya dua record lama, record mana yang dipakai posting baru di sebuah gudang, dan bagaimana OUT yang melebihi saldo record itu?**
Kenapa penting: pembacaan menjumlahkan kedua record (BR28), tetapi satu posting hanya menulis satu baris. Tanpa aturan, OUT di lokasi yang punya dua record bisa ditolak padahal jumlah item cukup, atau menulis ke record yang salah. Hari ini 8 pasangan tumpang di satu lokasi dan bulan (semua di `gfg-sby`, 2026-08 atau 2026-09); bulan 2026-11 tidak ada tumpang. `fg_stocks` melarang HOLD, jadi HOLD tidak bisa ke record FG.
1. Record menurut jenis gudang; OUT dibatasi saldo record itu (rekomendasi) — di gudang bertipe FG pakai record FG, di gudang lain (RM, QC, dua tipe) pakai record RM, HOLD selalu record RM. OUT 200,000 di `gfg-sby` 2026-08 untuk `KTB-OTB` (FG 84,465 + RM 165,740 = 250,205) ditolak `STOCK_INSUFFICIENT`, dan pesan menyebut saldo record. Aturan sederhana, satu record per posting, kunci urut tetap. Kasus tumpang hanya di histori. [`lib/warehouse-destination.ts:10-13` (gudang dua tipe dianggap RM); CHECK `fg_stocks_condition_check`; sama dengan `postStockEntries` yang menolak saldo di bawah 0, `stock-ledger.ts:140-146`] [Kemungkinan Besar]
2. Record menurut jenis gudang; OUT berlebih mengambil dari record lain — OUT 200,000 di contoh itu mengambil FG 84,465 dan RM 115,535 (sisa RM 50,205), dua baris movement dalam satu posting. Cocok dengan angka jumlah di layar. Posting menyentuh dua record dan dua kunci. [BR28; `stock-ledger.ts:270-332`]
3. Selalu record FG untuk pasangan, kecuali HOLD yang ke record RM — satu aturan tanpa melihat gudang. OUT di gudang RM atas stok yang hanya ada di record RM (mis. `GS15-B` RM 78 di `grm-prd`) ditolak karena saldo FG di lokasi itu 0, padahal stok item ada. 747 RM `GS15-B` tidak bisa dikeluarkan lewat item. [Data: `GS15-B` RM 747 di `grm-kdn` dan `grm-prd`] [Menebak]

**Q2 — Cakupan opname: Item mana yang didaftar opname sebuah gudang, sekarang bahwa item mana pun boleh di gudang mana pun?**
Kenapa penting: snapshot opname hari ini mendaftar semua FG hidup bila gudang bertipe FG dan semua RM hidup bila bertipe RM (`count.service.ts:47`, `:61`). Jika item mana pun boleh di mana saja, 40 baris RM di `gfg-sby` tidak pernah terhitung lagi, dan daftar hitung bisa jadi 825 item. Data 2026-11: item dengan saldo tak-nol per gudang 141 sampai 185 FG di gudang FG dan 212 sampai 285 RM di gudang RM; item hidup 374 FG dan 451 RM.
1. Item bertipe gudang ditambah item lain yang bersaldo tak-nol di sana (rekomendasi) — daftar hari ini tetap, ditambah otomatis tiap item lain yang punya saldo GOOD tak-nol di gudang itu. Item di luar tipe dengan saldo nol tidak muncul; kelebihan fisiknya dicatat dengan adjust IN. Tidak ada daftar 825 baris. `AC34`. [`count.service.ts:44-71`; data 2026-11]
2. Semua item hidup, FG dan RM, di setiap gudang — satu aturan, tanpa pengecualian. Lembar hitung `gfg-bali` naik dari 374 ke 825 baris dengan 451 RM bersaldo 0, dan gudang RM dari 451 ke 825. Staf menghitung baris nol. [Data: 374 FG, 451 RM hidup]
3. Staf memilih jenis item di "Mulai hitung" — satu pilihan "FG", "RM", atau "Keduanya" per opname, bawaan dari tipe gudang. Item di luar pilihan tidak terhitung dan saldonya tidak berubah. Perlu satu setelan baru di dokumen opname. [Menebak]

**Q3 — Campuran di transfer: Bolehkah satu dokumen transfer berisi item FG dan item RM sekaligus?**
Kenapa penting: aturan hari ini "satu transfer = satu tipe entity" (`StockTransfer.entity_type`, `schema.prisma:1561`) berasal dari jawaban awal dan asumsi A1 di dokumen transfer, bukan dari angka atau aturan data. Dengan item, baris transfer memegang item, dan cek tipe gudang sudah hilang (BR12). Ini mengubah satu dokumen untuk satu truk, satu daftar kemas, satu persetujuan.
1. Boleh campur (rekomendasi) — dokumen baru boleh berisi baris item FG dan RM. `entity_type` tidak dipakai lagi pada dokumen baru, dan dokumen lama tetap. Satu daftar kemas per pengiriman. `AC33`. [transfer README BR1: `user (first answer); ASSUMPTION A1`; jawaban ronde 2 Q1 dan Q3]
2. Satu tipe per dokumen tetap — staf membuat dua transfer untuk kiriman campuran. Tidak ada perubahan pada alur persetujuan dan cetak. Dua dokumen untuk satu truk. [transfer README BR1]
3. Campur hanya untuk item FG yang punya "Rencanakan Pembelian" dengan item RM — pengecualian sempit untuk pasangan yang dikirim bersama bahan. Aturan lebih rumit untuk diuji dan dijelaskan. [Menebak]

**Q4 — Konfirmasi asumsi: Apakah default A2–A10 (daftar di bawah) berlaku?**
Kenapa penting: sembilan default ini mengisi celah yang tidak ada jawaban user. Tanpa konfirmasi, mulai bundel (start bundle) menampilkannya sebagai ASSUMPTION. Ringkasan:
A2 daftar dokumen kondisi stok ikut reject; A3 enam key baru (`warehouse:item-stock:fg:{read,write,reject,reverse-reject}`, `warehouse:item-stock:rm:{read,write}`), hibah dari key lama lewat migrasi data, reject hanya item FG; A4 item tanpa kode lama tidak punya stok sampai slice terakhir; A5 item dengan histori stok tidak dihapus permanen; A6 tipe gudang tetap dipakai untuk pasokan outlet, aturan Gudang QC, dan filter daftar, tetapi tidak membatasi item; A7 rute `/warehouse/item-stock/fg` dan `/rm`, menu "Stok FG Item" dan "Stok RM Item" di grup "Gudang", tab stok Detail Gudang beralih ke item (nama lama kembali di slice terakhir); A8 layar lama tetap memakai cek tipe gudangnya, lapisan item terbuka; A9 aturan peta (record RM dicari lewat tautan pasangan, satu record lama untuk satu item, kode lama tidak berubah setelah ada histori stok); A10 volume produksi dianggap sama dengan dev sampai skrip hitung ulang produksi dijalankan sebelum rilis, dan dokumen transfer/opname produksi mungkin ada.
1. Terima semua A2–A10 (rekomendasi) — semuanya mengikuti jawaban Anda atau preseden kode (A3 pola BR15 item README, A5 pola `fg.service.ts:741-753`, A9 dari 8 barcode RM yang sama dengan kode FG). Setelah ini Ready bisa dijalankan bila Q1–Q3 terjawab. [jawaban ronde 1 dan 2; item README BR15]
2. Terima semua kecuali yang Anda sebut — tulis nomor asumsi yang diubah dan isinya; saya terapkan di BR dan AC terkait. [-]
3. Bahas satu per satu di ronde 4 — Ready tertunda satu ronde lagi. [-]

## Ready

Not Ready. After round 3 the Definition of Ready holds if Q1–Q4 are answered, A2–A10 become confirmed or ASSUMPTION rows, and C2, C4, C5, C8, C11, C12, C13 are set to Clear (C10 stays Partial under A10, which the "cukup" rule allows as an ASSUMPTION row).

## Open questions

- Round 3 Q1 write target for a pair item — owner: user, blocks: BR29, AC31, AC32, AB12, C4, C5, C8.
- Round 3 Q2 opname item list — owner: user, blocks: BR13, AC34, C4.
- Round 3 Q3 mixed transfer — owner: user, blocks: BR12, AC33, C4.
- Round 3 Q4 confirmation of A2–A10 — owner: user, blocks: C2, C11, C12.
- Production counts (stock rows, movements, pairs with stock, RM in FG Warehouses, outlet stock rows, transfer and opname documents) — owner: user, blocks: C10. Covered by A10 until the recount runs.

## Open questions for ARC

- D3: decided for the transition (round 1, Q1): `fg_stocks` and `rm_stocks` stay. The end shape (one `item_stocks` table, or `item_id` on the two tables) is for the last slice.
- D11: `entity_id` in `stock_movements`, `stock_condition_documents`, and `stock_opname_items` has no FK (`schema.prisma:1437-1522`, `:3719-3739`). For the transition, keep the old ids and map by the item map. The end shape is for the last slice. New condition documents and opname lines hold the item (BR31): decide the column.
- Where the item layer lives. `lib/` never imports `src/modules/`, and a feature never imports another feature service (A08, `docs/conventions/discovery.md` §4). Transfer and opname call the layer, so it cannot sit inside `warehouse/item-stock`. Options: a function set in `lib/` that takes `tx`, or a `warehouse/internal` shared file as `transfer.shared.ts` does.
- The map storage (BR25): a field for the old code on `items`, unique per old record, immutable once the item has stock history (A9), and the pair link lookup for the RM record. Which migration adds it, and the item screens, import, export, and print that then change (S1, S2B).
- The record rule of BR29 as code: the table per Warehouse type (`fg_stocks` at an FG-type Warehouse, `rm_stocks` elsewhere, HOLD always `rm_stocks`), and the lock order over two records of one item (L346; `stock-ledger.ts:55-67`, `TABLES` `:48-51`).
- The sum read of BR28: a read over both records per location, condition, and month, in one query per page (D09). The same rule for the stock tab, the screens, the transfer picker, and the opname snapshot.
- The integer rule of BR3 against the RM record: `rm_stocks.qty` is `Decimal(18,2)`, and an old RM screen can write decimals to the RM record of a pair (BR30). The layer shows the stored value. Decide whether the old RM screen must refuse decimals for a pair.
- Row structure: one row per item, location, condition, and month (BR1, BR7), or a running balance per ledger entry. The exact-month rule is a business rule; the structure is not. For the last slice.
- FK from the stock rows to `items` at the last slice: `Restrict`, not `Cascade` (BR19). Today both stock tables cascade (`schema.prisma:1405`, `:1427`).
- New documents hold the item (BR31): `stock_transfer_items` needs an item column, and the exactly-one-of CHECK changes (`schema.prisma:1597-1627`). `StockTransfer.entity_type` follows round 3, Q3. Old documents keep old ids and stay readable.
- Note for S4: QC incoming and handover still read the Warehouse type for the destination kind and the QC rule (`warehouse-destination.ts:10-13`, `incoming.service.ts:419-422`, `handover.service.ts:274-281`). S4 decides how they use the type once any item may sit anywhere.
- `MovementEntityType` (FG, RM) and the movement rows: the movement of an item write keeps the old record id and type (storage stays).
- Route segment `item-stock` is a new static sibling of `/warehouse/$slug`; add it to the active-menu exclusion (`sidebar.config.ts:681-683`) and check the warehouse slug rule.
- The retention job of `items` (D11 in the item README) must skip an item with stock history (BR19).
- The carry job passes (`PASSES`, `carry.service.ts:17-18`) for items, and the system "Dalam Perjalanan" rows.
- The old screens (BR30) list stock by the location filters of their own type checks (`rm/stock/stock.service.ts:243`); they may not offer an FG-type Warehouse as a location for RM rows. Decide whether the old location filters change (A8 says no).
- Test fixtures: 85 API test files create stock rows by `fg_id` or `rm_id`; they stay valid under the layer.
- Permission keys (A3): add the six keys to `permissions.ts`, `permission-levels.ts`, and `permission-dependencies.ts`, and write the grant migration (L243).
