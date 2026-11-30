# Item stock

Status: discovery, round 2 (no plan yet). Not Ready.
Owner modules (proposed, Q2 decided: `warehouse`): backend `apps/api/src/modules/application/warehouse/item-stock/`, contract `packages/shared/src/warehouse/item-stock/`, frontend `apps/web/src/features/warehouse/item-stock/`. The stock ledger stays in `apps/api/src/lib/stock-ledger.ts`.
Base path (proposed): `/api/app/warehouse/item-stock` (`/fg` and `/rm` per type). Web route (proposed): `/warehouse/item-stock/fg` and `/warehouse/item-stock/rm`.
Plans: none.
Parent: [item module README](../../item/README.md), [slices-todo](../../item/slices-todo.md) §6 "S7 — Stock, stock ledger, and warehouse", §8 D3, D6, D7, D11, D13.
Neighbors: [transfer](../transfer/README.md), [stock opname](../stock-opname/README.md), [ux-flow](../ux-flow/README.md), [access scope](../access-scope/README.md).
Position: SA (requirements only). D3 and D11 are `ARC` choices (Open questions for ARC).
History: round 1 wrote this file as `docs/modules/item/stock/README.md`. The user chose the module `warehouse` (Q2), so `git mv` moved it here on 2026-11-30.

## Purpose

An item has its own id and no link to `finish_goods` or `raw_materials` (item README, Clarifications 2026-11-27, round 3). Stock is still kept per FG or RM. This module defines how the stock of an item is kept, changed, and read.

Item stock is transactional data. About 11 files write stock and about 14 files read it. The user chose one item-based layer over the old tables (Q1). The layer reads and writes the rows of `fg_stocks` and `rm_stocks`. There is one number and no copy. The old tables hold the data until the last slice.

The user chose "recipe first, stock discovery in parallel" (S3a on `feature/item-recipe`). RM Recommendation on items (S3b) needs item stock. S3b moves in its own slice and reads through this layer (Q4).

## Problem and impact

- **Problem.** Stock of FG and RM is kept in two tables (`fg_stocks`, `rm_stocks`) and is keyed by `fg_id` or `rm_id`. A sold good that is bought has two records and two balances (77 pairs). The item master (S1, S1b, S2, S2B) has no stock. RM Recommendation, PO, QC, transfer, and opname cannot move to items without it.
- **Who has it.** Warehouse staff and heads (count, transfer, adjust), Inventory Control, planners (RM Recommendation, Forecast), Purchase and QC staff, outlet and POS integration clients, and the editors who maintain items.
- **Outcome.** The core stock paths of this slice (adjust, transfer, opname, reject, carry, the stock tab, the stock screens) take an item. Later slices move the other paths to the same layer. After the last slice, the old FG and RM stock tables are not needed.
- **Success signal.** An editor adjusts, transfers, counts, and rejects the stock of an item. Each of the five core paths and each core screen shows one number per stock, also when the same stock changes on an old FG or RM screen (BR21). Every old stock test passes (AC23). S3b can read through the layer.
- **Non-goals.** Release to production before the last slice (BR22). Stock valuation or cost: the stock tables have no cost column (`schema.prisma:1393-1435`). Outlet stock opname (opname README → Problem and impact). Organization or tenant isolation (AGENTS.md → Open decisions). General items ("Barang Umum", item README Clarifications 2026-11-26). A cut-over, a freeze, a copy of balances, and an opening balance (Q1). QC, PO, outlet, integration, and forecast paths (Q4).
- **Affected modules and data.** In this slice: `warehouse` (transfer, stock opname, stock tab, role check, carry job, new item stock), `inventory` (FG and RM stock screens, reject, condition documents; they stay and keep working), `lib/stock-ledger.ts`. Later slices: `purchase` (receipt reversal), `qc`, `forecast`, `outlet`, `integration`. Tables: `fg_stocks`, `rm_stocks`, `stock_movements`, `stock_condition_documents`, `stock_opname_items`, `stock_transfer_items`, `warehouses`.

### Weak points of the request

The status word shows what the round 1 answers did to each point.

1. **Stock cannot stand beside the old stock.** Answered by Q1: one storage, so no copy. The evidence stays: 19 ledger call sites in 9 files, 2 files that write balances without the ledger, and 14 reader files (Codebase findings → Writers, Readers). 85 API test files touch the stock tables. [Certain]
2. **The slice has no production value alone.** Production gets the item master only after the last slice (item README:179). Q1 and Q4 keep the cost down: the old screens stay, and later slices call the layer. [Likely]
3. **Items have no link to the old tables, but the layer needs a map.** SKU is the key (item README BR3, T6). The map is not one to one. 8 FG codes equal the barcode of a different RM, and 5 of them hold stock on both sides. 77 pairs become one item. Open: round 2, Q1 and Q2. [Certain, development data]
4. **A cut-over is not one slice.** Not applicable after Q1: there is no cut-over and no freeze.
5. **A new item has no old record, so it cannot hold stock.** `fg_stocks.fg_id` and `rm_stocks.rm_id` are foreign keys to `finish_goods` and `raw_materials` (`schema.prisma:1405`, `:1427`). Under Q1 the layer writes these rows. An item with no old record has no row to write. A new good needs its old FG or RM record first, until the last slice (ASSUMPTION A4; Q2 of round 2). [Certain]
6. **S0.2 does not cover all core files.** Q1 needs one path to the stock tables. S0.2 names 9 files (`slices-todo.md:132-135`) and omits `inventory/fg/stock`, `inventory/rm/stock`, `inventory/fg/stock/reject`, and `purchase/po/receipt` (Codebase findings → S0.2). [Certain]
7. **The data is from the development database.** It holds no transfer, no opname document, no condition document, no HOLD, no REJECT, and no outlet stock. Movements start on 2026-10-08. Production counts can differ. Slices-todo S1 plans a read-only production recount script; it is not built. [Certain]
8. **The research has limits.** The sources are vendor documents and practitioner posts, read as search result summaries. No source says that mainstream ERP stores one balance row per month. The monthly rows are a local choice (user decision, 2026-11-13). [Guessing]

## Codebase findings

Round 1: `feature/item-stock` at `a3a895b09` (staging), 2026-11-30. Round 2: same day, same branch. `codegraph init` ran in this worktree.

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

Through `postStockEntries` (19 call sites, 9 files). The column "Slice" shows where the path moves (Q4).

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

### S0.2 is a prerequisite of Q1 (partly)

- Exists: slices-todo S0.2 "Stock table helper" is open (`[ ]`, `slices-todo.md:132-135`). It moves the direct SQL on `fg_stocks`, `rm_stocks`, and `stock_movements` behind `lib/stock-ledger.ts`. Nine files are named: `transfer/carry/carry.service.ts`, `transfer/transfer.service.ts`, `stock-opname/count/*`, `warehouse/stock/stock.service.ts`, `warehouse/warehouse.service.ts`, `forecast/internal/forecast.stock.shared.ts`, `outlet/stock/stock.service.ts`, `integration/outlet-stock/outlet-stock.service.ts`, `integration/stock-document/stock-document.service.ts`.
- The code confirms S0.2 is not done: each of these files still holds the table names (Readers and Writers tables).
- Finding: Q1 option 1 needs one item-addressed path to the stock tables. The core files need S0.2 first: `carry.service.ts`, `transfer.service.ts`, `stock-opname/count/*`, `warehouse/stock/stock.service.ts`, `warehouse.service.ts`. S0.2 is behavior neutral. It can ship alone.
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

### Practice

Each source below was read as a search result summary on 2026-11-30. No page was read in full. Treat each as a pointer.

- Practice: SAP loads opening stock as the migration object "Material inventory balance", by plant, storage location, and batch. The migration cockpit can simulate the load first. Source: SAP Community, "How to load material inventory balance with SAP S/4HANA data migration cockpit", <https://blogs.sap.com/2020/10/08/how-to-load-material-inventory-balance-with-sap-s-4hana-data-migration-cockpit/>. Not used after Q1; kept as the reason for the choice.
- Practice: Odoo sets initial stock with an inventory adjustment per stock location. Validation creates the stock moves. Source: Odoo 13.0 documentation, "Set your Initial Stock", <https://www.odoo.com/documentation/13.0/applications/inventory_and_mrp/inventory/overview/process/initial_stock.html> (version 13.0; menu names differ in newer versions). Not used after Q1.
- Practice: Business Central posts opening inventory as positive adjustments in the item journal, with the location. The cutover date is set first. Source: Microsoft Learn, "Create journal opening balances", <https://learn.microsoft.com/en-us/training/modules/migrate-data-dynamics-365-business-central/4a-opening-balances>. Not used after Q1.
- Practice: ERPNext posts opening stock through Stock Reconciliation. The ledger entry stores the new balance. Loading stock twice, as a document and as an opening journal, counts it twice. Sources: ERPNext documentation, "Opening Stock", <https://docs.frappe.io/erpnext/user/manual/en/stock/opening-stock>; "Accounting migration overview", <https://docs.frappe.io/erpnext/accounting-migration-overview>. The double count warning applies to the pairs (round 2, Q1).
- Practice: a perpetual system records every movement and compares the book balance with the physical count. Counts still find shrinkage. Source: AccountingTools, "The difference between the periodic and perpetual inventory systems", <https://www.accountingtools.com/articles/what-is-the-difference-between-the-periodic-and-perpetual-in.html>.
- Practice: a big bang cutover freezes the legacy system and makes it read-only. A parallel run keeps both live and costs about twice as much. Guides advise against a cutover across a month end. Sources (practitioner posts, idea only): Rocketlane, "Data migration strategy: how to choose big bang, phased or parallel", <https://www.rocketlane.com/blogs/data-migration-strategy>; "Data Migration & Cutover", <https://ferdinebi.github.io/software-engineering-with-ai/deployment-launch/data-migration-cutover/>. Not used after Q1.
- Practice: a dual write leaves two stores that disagree when one write fails. The divergence is silent. Teams that keep it add a background reconciliation. Source (practitioner post, idea only): Auth0, "Handling the dual write problem in distributed systems", <https://auth0.com/blog/handling-the-dual-write-problem-in-distributed-systems/>. Q1 avoids it: there is one storage.
- Practice: expand, migrate, contract. With many clients of one interface, "branch by abstraction" narrows the change: clients call one abstraction, and the implementation swaps later. Source: Martin Fowler, "Parallel Change", <https://www.martinfowler.com/bliki/ParallelChange.html>. Slices-todo §1 rule 2 already uses it. This is the basis of Q1.
- Practice: a product with stock moves cannot be deleted; the system advises to archive it. Source: Odoo forum, "Unable to delete product due to stock move constraints", <https://www.odoo.com/forum/help-1/unable-to-delete-product-due-to-stock-move-constraints-in-odoo-281285> (search result summary; cited in `docs/modules/item/issuance/README.md:49`).
- Practice: one balance row per item, location, and month. [Guessing] No source found. ERPNext keeps a running "quantity after transaction" per ledger entry. The monthly rows follow the user decision of 2026-11-13.

### Recommendation

The user decided Q1 (option 1) and Q4 (option 1). The decision is an item-addressed layer over the old tables (branch by abstraction). The core writers and readers call the layer with an item. Storage stays in `fg_stocks` and `rm_stocks` until the last slice. The last slice changes the keys from `fg_id` and `rm_id` to `item_id` (contract step).

The layer needs: a map from an item to its old record or records (round 2, Q2), a rule for an item with two old records (round 2, Q1), S0.2 for the core files, and the first task of the slice for the four files that S0.2 omits.

For the round 2 questions, the recommended defaults are: one item reads the FG record at an FG Warehouse and the RM record at an RM or QC Warehouse (this follows Q3); the item keeps an explicit old code for its map; the 40 RM rows stay old history; and every core writer takes an item while the old screens keep writing the same rows.

## Actors and permissions

Keys follow the module `warehouse` (Q2). The names below are proposals (ASSUMPTION A3). The grant is a data migration: each role that holds an old key gets the matching new key at the same action, as item README BR15 did.

| Actor | Can | Permission key | Level | Scope (S05) | Status |
|---|---|---|---|---|---|
| Inventory user | Read FG item stock lists and summaries | `warehouse:item-stock:fg:read` (proposed; old `inventory:fg-stock:read`) | view | all warehouses and outlets | proposed |
| Inventory user | Adjust FG item stock | `warehouse:item-stock:fg:write` (old `inventory:fg-stock:write`) | manage | all warehouses and outlets | proposed |
| Inventory user | Reject FG item stock and reverse it | `warehouse:item-stock:fg:reject`, `warehouse:item-stock:fg:reverse-reject` | full | all locations | proposed |
| Inventory user | Read RM item stock lists and summaries | `warehouse:item-stock:rm:read` (old `inventory:rm-stock:read`) | view | all warehouses | proposed |
| Inventory user | Adjust RM item stock | `warehouse:item-stock:rm:write` (old `inventory:rm-stock:write`) | manage | all warehouses | proposed |
| Warehouse staff | Read stock of a Warehouse (the tab) | `warehouse:stock:read` with `warehouse:read:<slug>` scope (ADR 0008) | view | own Warehouse or all | exists |
| Warehouse staff and head | Transfer stock | `warehouse:transfer:*` (8 keys, `permissions.ts:139-146`) | per key | per Warehouse side | exists |
| Warehouse staff and head | Count and approve stock opname | `warehouse:opname:read`, `:write`, `:approve`, `:tolerance` | per key | per Warehouse | exists |
| System job | Carry "Dalam Perjalanan" to the new month | none (worker) | - | system Warehouse | exists |
| Outlet user, integration client, forecast user, QC staff | Keep their keys and paths until their slice | `outlet:stock:read`, `integration:*`, `forecast:*`, `qc:*` | - | unchanged | exists |

Dependencies as the old keys: a write or reject key needs the read key of its type (`permission-dependencies.ts:57-68`). The registry, the level table, and the dependency table each need a line per new key (`permission-levels.ts` fails its test without one). The old keys stay valid for the old screens.

A system position passes every permission check. Do not use it to show a 403 or a hidden control.

## Scope

In scope (Q1, Q4, 2026-11-30):
- The item layer: read stock by item, location, condition, and month; post a signed delta by item; lock by item.
- The five core writers: adjust (FG and RM), FG reject and its reversal, transfer (send, receive, return, loss), opname (snapshot and posting), and the carry job.
- The core readers: the stock tab of a Warehouse, the stock screens (list and summary per type), the transfer picker, the opname snapshot, the role check, and the delete guard of items (BR19).
- The rule of an FG item with "Rencanakan Pembelian" (Q3).
- The map from an item to its old record (round 2, Q1 and Q2).
- S0.2 for the core files, and the four files that S0.2 omits.

Out of scope:
- Release to production before the last slice (BR22).
- A cut-over, a freeze, a copy of balances, a dual write, and an opening balance (Q1).
- QC incoming, issue, handover, and the PO receipt reversal (S4); outlet (S10); integration (S11); forecast and RM Recommendation readers (S3b, S8). They keep their code and call the layer when they move (BR26).
- Stock valuation and cost.
- A change of the exact-month rule (user decision 2026-11-13; ARC may still pick the row structure).

## Business rules

Rows BR1–BR20 and BR23–BR24 carry an old behavior of the code (L327). BR21, BR22, and BR25–BR26 are transition rules. A "proposed" row waits for confirmation.

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | Stock is kept per item, location, condition, and month. A location is a Warehouse or an outlet. | `schema.prisma:1393-1435`; rm-stock README BR1 | DB unique key | carried |
| BR2 | The conditions are GOOD, HOLD, and REJECT. An FG item never holds HOLD, except an FG item with "Rencanakan Pembelian" at a QC Warehouse. | user Q3 2026-11-30; `stock-ledger.ts:123-125`; CHECK `fg_stocks_condition_check` | service + CHECK | decided (Q3) |
| BR3 | The quantity of every FG item is a whole number, also with "Rencanakan Pembelian". An RM item holds at most 2 decimals. | user Q3 2026-11-30; `stock-ledger.ts:128-130`; opname item CHECKs | service + CHECK | decided (Q3) |
| BR4 | Every stock change is one posting through the ledger: a signed delta, one movement row with qty before and after, a reason, and the actor. No writer sets a balance directly. | `stock-ledger.ts:270-332`; opname README | service | carried |
| BR5 | A posting never makes a balance negative in the current or any later month. Only FG GOOD in an integration stock document may go negative. | `stock-ledger.ts:140-146` | service + CHECK | carried |
| BR6 | A posting in a month without a row opens that month at the latest earlier balance. Every later month moves by the same delta. | `stock-ledger.ts:262-269` | service | carried |
| BR7 | Every stock read uses the rows of its own month. A month without a row reads 0 and shows "Belum SO bulan ini" with the last balance. | user, 2026-11-13; rm-stock README BR9, BR10 | read | carried |
| BR8 | A Warehouse with an active stock opname refuses every other posting. | `stock-ledger.ts:187-207`; opname README BR9 | service | carried |
| BR9 | A posting that carries an idempotency key stores it. The same key and payload return the first result. The same key with another payload is refused. | `stock-ledger.ts:380-434` (S11) | DB unique + service | carried |
| BR10 | Operational stock is GOOD outside QC_INCOMING Warehouses. HOLD and REJECT are not operational. HOLD and GOOD at a QC Warehouse show as "Di QC". | `forecast.stock.shared.ts:31-36`, `:95-100` | read | carried; the forecast reader moves in S3b and S8 |
| BR11 | Stock between Send and Receive sits in "Dalam Perjalanan" and counts as stock in the Forecast. A daily job writes its month row, with no movement. | ADR 0009 decisions 2, 5, 6 | service + job | carried |
| BR12 | A transfer moves stock between Warehouses of the same type, along a "Dipasok dari" route. A transfer of an FG item with "Rencanakan Pembelian" between an RM Warehouse and an FG Warehouse is allowed. | `transfer.shared.ts:226`, `:259`; transfer README; user Q3 (one item in every Warehouse type) | service | carried; second sentence ASSUMPTION A1 |
| BR13 | A stock opname snapshots the GOOD balance of every live item of the Warehouse at "Mulai hitung", counts blind, and posts the difference through the ledger after approval. Which items belong to a Warehouse type follows BR27. | `count.service.ts:44-71`; opname README Purpose | service | carried |
| BR14 | Manual adjust posts GOOD IN or OUT at a Warehouse that may hold the item, or at an FG outlet. It refuses a QC Warehouse and a month older than 6 months. | `fg/stock/stock.service.ts:227`, `:498`; `rm/stock/stock.service.ts:243`, `:501`; opname README → Codebase findings | service | carried |
| BR15 | FG reject moves GOOD to REJECT with a condition document. A reversal restores it once. | `reject.service.ts:265`, `:327`; `schema.prisma:1503` (`reversal_of_id` unique) | service + DB | carried |
| BR16 | A PO receipt goes to HOLD at the QC Warehouse. A quality decision moves HOLD to GOOD or REJECT. A handover moves GOOD to the destination Warehouse. | `incoming.service.ts:828`, `:1504`; `handover.service.ts:727` | service | moves in S4 (user Q4) |
| BR17 | An integration client posts FG documents at its outlets. The Integration API reads outlet FG stock by SKU and keeps its wire shape. | `stock-document.service.ts:200`; item README BR18 | service | moves in S11 (user Q4) |
| BR18 | A Warehouse role cannot change after any stock row or movement exists, including stock written through the item layer. | `warehouse.service.ts:84-100` | service | carried |
| BR19 | An item with stock history cannot be deleted permanently. Clean Trash skips it. The FK to the item is Restrict, not Cascade. | `fg.service.ts:741-753`; `item-trash.shared.ts:66`; Odoo practice | service + FK | proposed (ASSUMPTION A5) |
| BR20 | Each core reader (stock tab, stock screens, transfer picker, opname snapshot) reads stock through the item layer by the exact month and the same condition rules. The other readers keep their code until their slice. | `forecast.stock.shared.ts`; BR7, BR10; user Q4 | read | decided (Q4) |
| BR21 | Storage stays in `fg_stocks` and `rm_stocks` until the last slice. The item layer and the old code read and write the same rows. So there is one number per stock, no copy, no freeze, and no reconciliation. | user Q1 2026-11-30; L026; dual-write practice | design of the layer | decided (Q1) |
| BR22 | The stock slice does not change production behavior. Production keeps the old FG and RM stock until the last slice. | item README:179 (Rollout); user, request of 2026-11-30 | release | decided |
| BR23 | Each stock change writes the activity log. | AGENTS.md → Backend rules | controller | carried |
| BR24 | A user reads the stock of a Warehouse only inside the access scope of the role. | ADR 0008; `docs/product-context.md` (Warehouse access scope) | route + service | carried |
| BR25 | The layer finds the old record of an item by an explicit map. An item with no old record holds no stock, and a posting for it is refused. A new good needs its old FG or RM record first. | user Q1 (storage stays); `schema.prisma:1405`, `:1427` (FK) | service | proposed (ASSUMPTION A4); map rule in round 2, Q2 |
| BR26 | The layer offers the functions that later slices call: post by item, read by item and month, lock by item. This slice does not change the code of S3b, S4, S8, S10, and S11. | user Q4 2026-11-30 | lib | decided (Q4) |
| BR27 | Which items a Warehouse may hold depends on the Warehouse type: an FG Warehouse holds FG items; an RM Warehouse and a QC Warehouse hold RM items and FG items with "Rencanakan Pembelian". Whether an RM item may sit in an FG Warehouse is round 2, Q3. | user Q3 2026-11-30; `transfer.shared.ts:226`; `rm/stock/stock.service.ts:243` | service | decided for FG items (Q3); RM item open |

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given FG item `GOR-30` with GOOD 10 at `gfg-sby` and GOOD 4 at `gfg-cbb` in 2026-11, when an editor opens its stock, then two location rows show 10 and 4, and the total is 14 | Stock list | route test |
| AC2 | BR2 | Given FG item `GOR-30` without "Rencanakan Pembelian", when a posting puts 5 in HOLD, then the answer is 400 `STOCK_CONDITION_INVALID` and no balance changes | - | service test |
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
| AC14 | BR12 | Given RM item `FO-AAA`, when a transfer goes from `grm-prd` to `gfg-sby`, then it is refused because the Warehouse type differs. Given `gfg-cbb` is not supplied from `gfg-sby`, then a transfer between them answers 400 `STOCK_TRANSFER_ROUTE_INVALID` | Transfer form | service test |
| AC15 | BR13 | Given `gfg-sby` with item A in 2026-11 at 12 and item B only in 2026-10 at 7, when "Mulai hitung" runs, then the snapshot is 12 and 7. When B is counted 9, then the approved posting is IN 2. A trashed item is not in the snapshot | Opname detail | service test |
| AC16 | BR14 | Given a posting date 7 months back, when an adjust posts, then it is refused. An adjust at `gudang-qc` is refused. An RM item adjust at an FG Warehouse is refused (until round 2, Q3 says otherwise) | Adjust dialog | service test |
| AC17 | BR15 | Given FG GOOD 10, when 4 are rejected, then GOOD is 6 and REJECT is 4 with one condition document. A reversal returns 10 and 0. A second reversal of the same document is refused | Reject dialog | service test |
| AC18 | BR16 | Given the QC and PO paths of S4, when the stock slice ships, then their code and tests do not change (they call the old ledger entry as before) | - | S4 tests unchanged |
| AC19 | BR17 | Given outlet `OUT-01` with FG `GOR-30` GOOD 12, when an integration client reads the outlet stock, then the answer shows 12, and the response fields equal the baseline | - | integration test (unchanged) |
| AC20 | BR18 | Given `gfg-sby` with stock history written through the item layer, when its role changes from STANDARD to QC_INCOMING, then the answer is 400 `WAREHOUSE_STOCK_ROLE_LOCKED` | Warehouse form | service test |
| AC21 | BR19 | Given item `X-01` in Trash with one movement, when Clean Trash runs, then the item stays and the skipped count is 1. A permanent delete of it is refused. Item `X-02` without history is deleted | Item list | route test |
| AC22 | BR20, BR21 | Given item `GOR-30` with GOOD 10 at `gfg-sby`, when IN 5 posts through the item layer, then the Warehouse stock tab and the item stock list both show 15 | Stock tab, stock list | cross-module test |
| AC23 | BR22 | Given the stock slice on staging, when the 85 existing stock test files run, then they pass. Each changed expectation is listed in the plan | - | full API test run |
| AC24 | BR23 | Given an adjust, when it posts, then one activity log row exists | - | route test |
| AC25 | BR24 | Given a user with `warehouse:read:gfg-sby` only, when they read the stock of `grm-prd`, then the answer is 404 and `grm-prd` is not in their list | Warehouse detail | route test |
| AC26 | BR25 | Given the 8 SKU collisions (for example `A10M-GOR` as FG and as RM atomizer), when each good has an item, then each item maps to one old record and no stock moves to the wrong good | - | map test (rule in round 2, Q2) |
| AC27 | BR2, BR3, BR12, BR27 | Given FG item `KTB-OTB` with "Rencanakan Pembelian", when GOOD 12 posts at `gfg-sby`, GOOD 5 at `grm-prd`, and HOLD 3 at `gudang-qc`, then all three posts succeed and the GOOD total is 17. When IN 2.5 posts at `grm-prd`, then it is refused for its decimals. When HOLD posts at `gfg-sby`, then it is refused with 400 `STOCK_CONDITION_INVALID` | Stock list | service test |
| AC28 | BR21 | Given FG `GOR-30` with GOOD 10 at `gfg-sby` and an item for it, when the old FG stock screen adjusts IN 5 on the same FG and Warehouse, then the item stock shows 15 and no second balance exists | Old and new stock list | cross-module test |
| AC29 | BR25 | Given item `NEW-01` with no old FG or RM record, when an adjust posts for it, then it is refused with a clear message and no row exists | Adjust dialog | service test |
| AC30 | BR1, BR21 | Given the pair `GS15-B` with RM 747 at `grm-kdn` and `grm-prd` and FG 280 at four FG Warehouses in 2026-11, when the item stock opens, then the item total follows the answer to round 2, Q1 (option 1 gives 1,027) | Stock list | service test (pending round 2, Q1) |

QA scope: black box AC1–AC30 once the answers fix AC26 and AC30; white box BR1–BR27. `feature-plan` copies this line into `Execution Context`.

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
| AB7 | Wrong old record | An item whose SKU matches two old records (the 8 collisions, or a pair) reads or posts to the wrong one | Never: each item reads and writes its mapped record only | BR25 | map test | planned, rule in round 2, Q2 |
| AB8 | Wrong type | An RM item posts to an FG Warehouse; an FG item without "Rencanakan Pembelian" posts to HOLD or to an RM Warehouse | Refused (RM item in an FG Warehouse follows round 2, Q3) | BR2, BR27 | service test | planned |
| AB9 | Carry repeat | The carry job runs twice, or parallel to a posting | One row per key; no lost update | J03, BR11 | job test | planned |
| AB10 | Formula in export | An item name starts with `=` in a stock CSV export or print | The export escapes it | export-csv | export test | planned (if the stock screens export, round 2, Q5) |

## SOP decisions

None yet. D3 and D11 go to `ARC` (Open questions for ARC).

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user Q1 and Q4 2026-11-30; Problem and impact (success signal) |
| C2 | Actors, permissions, scope | Partial | Existing keys (`permissions.ts:52-63`, `:134-146`, `:158`). New keys proposed (A3), not confirmed |
| C3 | Scope and non-goals | Clear | user Q1, Q3, Q4 2026-11-30; Scope |
| C4 | Rules and examples | Partial | BR1–BR27 with AC1–AC30. AC26 and AC30 wait for round 2, Q1 and Q2 |
| C5 | Data, lifecycle, delete strategy | Partial | Storage stays (Q1). BR19 proposed (A5). Pair balances (round 2, Q1) and the 40 RM rows (round 2, Q3) open. D11 is for ARC |
| C6 | States and transitions | Clear | Opname, transfer, QC, and condition document states stay as they are (their module docs) |
| C7 | UX flow and list mode | Missing | Old screens and menu found (Codebase findings). The new screens, menu entries, and list mode need the user (round 2, Q5; AGENTS.md → Open decisions) |
| C8 | Edge, failure, and abuse cases | Partial | AB1–AB10. AB7 waits for round 2, Q2 |
| C9 | Integrations and background work | Partial | Carry job (`carry.service.ts`) is core. The path of each writer waits for round 2, Q4. Failure of a moved writer is a plan item |
| C10 | Non-functional, privacy, compliance | Partial | Development volume known (Data). Production volume Missing. No personal data |
| C11 | Impact on modules and the contract | Partial | Writers, readers, and slices listed. The `@erp/shared` contract waits for round 2, Q1, Q2, and Q4 |
| C12 | Terminology | Partial | "item stock", "stok item", and "kode lama" are new. `docs/product-context.md` gets them in design |
| C13 | Completion signal | Partial | AC list exists; AC26 and AC30 wait for round 2 |

## Clarifications

### Session 2026-11-30

Round 1 (answers of the user, 2026-11-30):

- Q1 (transition model) → A: option 1, "Ledger berbasis item di atas tabel lama (branch by abstraction)". Item stock is read and written through one item-based layer. Storage stays `fg_stocks` and `rm_stocks` (SKU map) until the last slice. One number, no freeze. Not a cut-over, not a read-only bridge, not a dual write (user). Applied: Purpose, Problem and impact, Scope, BR21, BR25, BR26, AC22, AC28, AC29, weak points 1 and 4, Recommendation, S0.2 finding.
- Q2 (location) → A: option 1, module `warehouse`. The requirement doc moved to `docs/modules/warehouse/item-stock/` (user). Applied: header, links, Actors and permissions (proposed keys), Codebase findings (menu and route facts), Open questions for ARC.
- Q3 (FG item "Rencanakan Pembelian") → A: option 1. It may hold stock in FG, RM, and QC warehouses; the quantity is an integer; HOLD only at a QC Warehouse (user). Applied: BR2, BR3, BR12, BR27, AC2, AC27, AB8.
- Q4 (scope) → A: option 1, core only: ledger, balance, adjust, transfer, opname, reject, the stock tab, and the stock screens. QC and PO (S4), outlet (S10), integration (S11), and forecast (S3b, S8) move in their own slices (user). Applied: Scope, Writers and Readers (column "Slice"), BR16, BR17, BR20, BR26, AC18, AC19.
- Q5 (opening balance) → N/A. Q1 keeps the old storage and its balances. No first balance is entered, so no opening balance exists. AB9 of round 1 (opening balance replay) is removed, and the AB rows after it are renumbered (AB9 carry repeat, AB10 export).

ASSUMPTION rows (defaults that apply until the user answers; the start bundle shows them):

- ASSUMPTION A1: a transfer of an FG item with "Rencanakan Pembelian" between an RM Warehouse and an FG Warehouse is allowed (D7). It follows Q3: one item in every Warehouse type. Applied: BR12.
- ASSUMPTION A2: the stock condition document list (`inventory/stock-condition`) moves with FG reject, because it lists the reject documents. It is a core stock screen.
- ASSUMPTION A3: the permission keys of item stock are `warehouse:item-stock:fg:{read,write,reject,reverse-reject}` and `warehouse:item-stock:rm:{read,write}`, with levels view, manage, full, full, view, manage. A data migration grants each role the new key at the same action as its old key.
- ASSUMPTION A4: an item with no old FG or RM record holds no stock. A new good needs its old record first, until the last slice. It follows from Q1 and the FK on `fg_stocks.fg_id` and `rm_stocks.rm_id`. Applied: BR25, AC29.
- ASSUMPTION A5: BR19 (an item with stock history is never deleted permanently) follows the FG precedent and the Odoo practice.

## Round 2 questions (waiting for the user)

**Q1 — Pasangan: Saat 77 pasangan FG dan RM menjadi satu item, record lama mana yang menyimpan stok item, dan apa yang terjadi pada saldo sisi lainnya?**
Kenapa penting: satu item memetakan ke dua record lama. Salah aturan berarti stok terhitung ganda (L026) atau hilang dari layar. Data: 27 pasangan punya saldo tak-nol di dua sisi pada suatu bulan. Pada 2026-11 hanya 2 pasangan yang punya keduanya, dan lokasinya berbeda (`GS15-B`: RM 747 di `grm-kdn` dan `grm-prd`, FG 280 di empat gudang FG; `GS15-W`: RM 1,462 dan FG 271). 8 pasangan punya saldo RM dan FG di lokasi dan bulan yang sama (semua di `gfg-sby`, 2026-08 atau 2026-09): `KTB-GOR` RM 82,100 dan FG 84,832; `KTB-OTB` RM 165,740 dan FG 84,465; `BUK-M` RM 8,660 dan FG 10,390; `KEM-KAR` RM 21,000 dan FG 12,983. Tidak ada baris RM-nya yang punya baris lebih baru.
1. Dua record, dipilih menurut jenis gudang (rekomendasi) — di gudang FG item membaca dan menulis record FG; di gudang RM dan gudang QC memakai record RM. Total item = jumlah semua lokasi. Baris RM di gudang yang hanya bertipe FG tidak dibaca item (tetap sebagai histori lama). `GS15-B` = 747 + 280 = 1,027. `KTB-OTB` 2026-11 = FG 15,600; RM 165,740 di `gfg-sby` bulan Agustus tidak ikut. Cocok dengan jawaban Q3 (HOLD hanya di gudang QC, dan `fg_stocks` melarang HOLD). [`warehouse-destination.ts:12-13`, `schema.prisma:1393-1413`, CHECK `fg_stocks_condition_check`] [Kemungkinan Besar]
2. Jumlahkan kedua record di setiap lokasi — item di satu lokasi = baris FG + baris RM. `KTB-OTB` `gfg-sby` 2026-08 menjadi 165,740 + 84,465 = 250,205, hampir tiga kali stok FG. Hitung ganda untuk 8 pasangan. [ERPNext, "Accounting migration overview": muat stok dua kali menghitungnya dua kali, <https://docs.frappe.io/erpnext/accounting-migration-overview>]
3. Hanya record FG; saldo RM tiap pasangan dipindah ke FG dengan adjust sebelum item dipakai — satu record per item. Tetapi record FG tidak boleh HOLD, jadi stok QC dari item yang dibeli tidak punya tempat tanpa mengubah skema. Anda harus memindah saldo RM dari 37 pasangan yang punya baris RM. [`fg_stocks_condition_check`; slices-todo D3]

**Q2 — Peta SKU: Bagaimana peta item ke record lama menyelesaikan 8 SKU yang bentrok, dan item yang belum punya record lama?**
Kenapa penting: tanpa peta yang benar, stok satu barang terbaca atau tertulis ke barang lain. 7 dari 8 bentrokan adalah dua barang berbeda: FG parfum `A10M-GOR` (8,822) dan atomizer RM dengan barcode yang sama (321), yang dipakai satu baris resep. `PB15-HS` bernama sama di FG (806) dan RM (35,150), RM-nya ada di 22 baris resep, dan tidak berpasangan. Item README sudah menetapkan SKU unik di semua item, jadi satu sisi wajib SKU baru. Juga: `fg_stocks.fg_id` dan `rm_stocks.rm_id` adalah FK, jadi item tanpa record lama tidak punya baris untuk ditulis (asumsi A4).
1. Item menyimpan "kode lama" sendiri (rekomendasi) — kode FG atau barcode RM yang dipetakan. Sisi RM dari tujuh bentrokan A10M memakai SKU baru dan kode lama `A10M-GOR`; `PB15-HS` tetap dua item kecuali Anda memasangkannya di data lama lebih dulu. Item tanpa kode lama tidak punya stok sampai record lama ada. Satu kode lama menemukan kedua record sebuah pasangan (kode FG sama dengan barcode RM pada semua pasangan). [item README:42, BR3; `slices-todo.md:114`]
2. Perbaiki kode lama dulu — ganti nama 8 barcode RM lama supaya SKU selalu sama dengan kode lama, peta cukup SKU. Barcode RM disalin ke baris PO (`rm_code_snapshot`), menjadi kunci tab Google Sheets RM, dan satu barcode ada di kode (`FO-ALK`); mengganti nama menyentuh semuanya. [`slices-todo.md:112-114`]
3. Blokir 8 barang itu — item dengan kode bentrok tidak punya stok sampai data lama diperbaiki; peta cukup SKU. Tidak ada kerja tambahan, tetapi 8 barang itu (5 punya stok di dua sisi) tidak bisa dipakai di layar stok item. [Menebak]

**Q3 — Baris RM di gudang FG: Apakah 40 baris RM di gudang FG itu data salah atau praktik nyata, dan bolehkah item RM disimpan di gudang bertipe FG?**
Kenapa penting: ini menentukan aturan tipe gudang untuk item RM (BR27), apakah opname gudang FG ikut menghitung item RM, dan nasib 40 baris itu. Data: 40 baris, 40 RM, satu baris per RM (37 di 2026-08, 2 di 2026-09, 1 di 2026-07), 39 di `gfg-sby`. Tidak ada yang punya baris lebih baru di lokasi itu, tidak ada yang punya movement, dan 33 juga punya stok di gudang RM pada bulan yang sama. 32 adalah bahan (atomizer, `GB-2` botol 2ML 15,000, box, stiker, `SPRY-SMFK` 20,000), 8 adalah RM berpasangan. Semuanya berasal dari impor CSV stok yang sudah dihapus. Opname gudang FG tidak menghitungnya, dan adjust RM menolak gudang tanpa tipe RAW_MATERIAL.
1. Data lama dari impor, bukan praktik (rekomendasi) — item RM hanya di gudang RM dan QC; item FG sesuai Q3. 40 baris tetap di tabel lama sebagai histori dan tidak dibaca item. Tidak ada posting RM baru ke gudang FG. [tidak ada baris lebih baru, tidak ada movement; `rm/stock/stock.service.ts:243`, `:501`; `transfer.shared.ts:226`] [Kemungkinan Besar]
2. Praktik nyata: item RM boleh di gudang mana pun — aturan tipe untuk RM dilonggarkan; opname gudang FG ikut mendaftar item RM; adjust dan transfer RM ke gudang FG dibuka. Perlu aturan baru di opname dan transfer. [`count.service.ts:44-71`]
3. Praktik nyata hanya di gudang tertentu — Anda menandai gudang FG mana yang boleh menyimpan item RM (setelan baru di Gudang). Cakupan bertambah satu setelan dan satu layar. [Menebak]

**Q4 — Jalur penulis: Penulis inti mana yang lewat lapisan item selama transisi, dan bagaimana layar FG dan RM lama menulis stok yang sama?**
Kenapa penting: Q1 membuat satu penyimpanan, jadi tulis lewat layar lama tidak membuat angka berbeda. Yang terbuka adalah berapa banyak kode lama yang berubah, dan dokumen mana yang memegang item. Penulis inti: adjust (FG, RM), reject FG, transfer, opname, dan job carry. Dokumen transfer menyimpan `rm_id` atau `fg_id` dengan FK ke tabel lama (`schema.prisma:1597-1627`), dan baris opname dan dokumen kondisi menyimpan `entity_id` tanpa FK. Data dev punya 0 dokumen transfer dan opname; jumlah produksi tidak diketahui (Missing).
1. Semua penulis inti menerima item dan lewat lapisan item; layar lama tetap hidup (rekomendasi) — layar stok FG dan RM lama dan key lama terus menulis baris yang sama dengan id lama, tanpa peta (baris yang sama terbaca item). Dokumen baru (transfer, opname, reject) memegang item; dokumen yang sudah ada tetap memegang id lama dan tetap terbaca. S0.2 untuk file inti dan empat file yang S0.2 lewatkan masuk tugas pertama. [Fowler, "Parallel Change", <https://www.martinfowler.com/bliki/ParallelChange.html>; BR21]
2. Hanya adjust dan baca di slice ini — transfer, opname, reject, dan carry tetap memakai id lama sampai slice berikutnya. Slice lebih kecil, tetapi barang item belum bisa ditransfer, dihitung, atau di-reject lewat item, dan Q4 (cakupan inti) berubah. [Q4 ronde 1]
3. Penulis lama juga memanggil lapisan yang sama dengan id lama — satu jalur kode untuk semua penulis inti dan layar lama (S0.2 penuh untuk file inti). Tidak ada kode ganda, tetapi lebih banyak file lama yang berubah dan 85 file uji perlu diperiksa. [slices-todo S0.2; 85 file uji stok]

**Q5 — Layar stok item: Berapa layar dan entri menu yang ditambah di grup "Gudang", dan apa mode daftarnya?**
Kenapa penting: C7 (alur UX dan mode daftar) masih Missing. Aturan repo menyuruh bertanya mode daftar per layar. Layar lama: "Stok FG", "Summary Stok FG", "Stok RM", "Summary Stok RM", semuanya berhalaman (`DataTable` dengan `page`); grup "Gudang" berisi "Daftar Gudang", "Transfer Stok", "Stock Opname" (`sidebar.config.ts:129-152`, `:395-436`). Usulan nama (menunggu konfirmasi): rute `/warehouse/item-stock/fg` dan `/warehouse/item-stock/rm`; entri baru "Stok FG Item" dan "Stok RM Item" di samping entri lama, dan memakai nama lama di slice terakhir (item README T7).
1. Empat layar seperti hari ini, berhalaman (rekomendasi) — "Stok FG Item", "Summary Stok FG Item", "Stok RM Item", "Summary Stok RM Item" di grup "Gudang". Alur sama dengan layar lama (item README BR12), mode berhalaman dengan batas jendela ADR 0013. Tab stok di Detail Gudang beralih ke item. [item README BR12, BR16; `docs/architecture/0013-list-offset-window.md`]
2. Dua layar, ringkasan sebagai tab — "Stok FG Item" dan "Stok RM Item", masing-masing dengan tab Daftar dan Ringkasan, berhalaman. Menu lebih pendek, alur beda dari layar lama. [`frontend-design`: tab untuk tampilan setara] [Menebak]
3. Satu layar "Stok Item" dengan tab tipe FG dan RM, mode infinite dengan virtual — satu entri menu, daftar panjang per gudang (1,464 sampai 2,678 baris per gudang di dev). Layar baru yang berbeda dari kebiasaan pengguna. [Data dev] [Menebak]

## Ready

Not Ready. The Definition of Ready does not hold: Q1–Q5 of round 2 are open, and C2, C4, C5, C7–C13 are not Clear.

## Open questions

- Round 2 Q1 pair stock rule — owner: user, blocks: BR1, AC30, C4, C5.
- Round 2 Q2 SKU map — owner: user, blocks: BR25, AC26, AB7, C4.
- Round 2 Q3 RM rows in FG Warehouses and the type rule for RM items — owner: user, blocks: BR27, AC16, AB8, C5.
- Round 2 Q4 writer path — owner: user, blocks: C9, C11, the plan tasks.
- Round 2 Q5 screens, menu, list mode — owner: user, blocks: C7, AB10.
- Production counts (stock rows, movements, pairs with stock, RM in FG Warehouses, outlet stock rows, transfer and opname documents) — owner: user, blocks: C10. Development data cannot answer them.
- ASSUMPTION A1–A5 need the user's confirmation at Ready (Clarifications).

## Open questions for ARC

- D3: decided for the transition (Q1): `fg_stocks` and `rm_stocks` stay. The end shape (one `item_stocks` table, or `item_id` on the two tables) is for the last slice.
- D11: `entity_id` in `stock_movements`, `stock_condition_documents`, and `stock_opname_items` has no FK (`schema.prisma:1437-1522`, `:3719-3739`). For the transition, keep the old ids and map by the item map. The end shape is for the last slice.
- Where the item layer lives. `lib/` never imports `src/modules/`, and a feature never imports another feature service (A08, `docs/conventions/discovery.md` §4). Transfer and opname call the layer, so it cannot sit inside `warehouse/item-stock`. Options: a function set in `lib/` that takes `tx`, or a `warehouse/internal` shared file as `transfer.shared.ts` does.
- The map storage: a field for the old code on `items`, and its unique rules (round 2, Q2). Which migration adds it, and the item screens, import, and export that then change (S1, S2B).
- The table choice per Warehouse type for a pair (round 2, Q1): `fg_stocks` at an FG Warehouse, `rm_stocks` at an RM or QC Warehouse. A Warehouse with both types resolves to RM (`warehouse-destination.ts:12-13`).
- The integer rule of Q3 against the RM record: `rm_stocks.qty` is `Decimal(18,2)`, and an old RM screen can write decimals to the RM record of a pair. The layer shows the stored value. Decide whether the old RM screen must refuse decimals for a pair.
- Row structure: one row per item, location, condition, and month (BR1, BR7), or a running balance per ledger entry. The exact-month rule is a business rule; the structure is not. For the last slice.
- FK from the stock rows to `items` at the last slice: `Restrict`, not `Cascade` (BR19). Today both stock tables cascade (`schema.prisma:1405`, `:1427`).
- The ledger locks the item parent row `FOR UPDATE` at lock level 3 (`stock-ledger.ts:55-67`, `TABLES` `:48-51`). Define the lock for an item that maps to one or two old records (L346): the lock order must stay one order for both records of a pair.
- New documents hold the item (round 2, Q4 option 1): `stock_transfer_items` needs an item column, and the exactly-one-of CHECK changes (`schema.prisma:1597-1627`). Opname lines and condition documents hold `entity_id`. Old documents keep old ids.
- `MovementEntityType` (FG, RM) and the movement rows: the movement of an item write keeps the old record id and type (storage stays).
- Route segment `item-stock` is a new static sibling of `/warehouse/$slug`; add it to the active-menu exclusion (`sidebar.config.ts:681-683`) and check the warehouse slug rule.
- The retention job of `items` (D11 in the item README) must skip an item with stock history (BR19).
- The carry job passes (`PASSES`, `carry.service.ts:17-18`) for items, and the system "Dalam Perjalanan" rows.
- Test fixtures: 85 API test files create stock rows by `fg_id` or `rm_id`; they stay valid under Q1.
- Permission keys (A3): add the six keys to `permissions.ts`, `permission-levels.ts`, and `permission-dependencies.ts`, and write the grant migration (L243).
