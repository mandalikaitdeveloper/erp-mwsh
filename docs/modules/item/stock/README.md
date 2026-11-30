# Item stock

Status: discovery, round 1 (no plan yet). Not Ready.
Owner modules: backend and frontend location is an open question (Q2). The stock ledger stays in `apps/api/src/lib/stock-ledger.ts`. Contract `packages/shared/src/` (folder follows Q2).
Base path: not decided (follows Q2).
Plans: none.
Parent: [item module README](../README.md), [slices-todo](../slices-todo.md) §6 "S7 — Stock, stock ledger, and warehouse", §8 D3, D6, D7, D11, D13.
Position: SA (requirements only). D3 and D11 are `ARC` choices (Open questions for ARC).
Folder note: this folder can move after the answer to Q2, as the S3a recipe folder did.

## Purpose

An item has its own id and no link to `finish_goods` or `raw_materials` (item README, Clarifications 2026-11-27, round 3). Stock is still kept per FG or RM. This module defines how the stock of an item is kept, changed, and read.

Item stock is transactional data. About 11 files write stock and about 14 files read it. A copy of the stock beside the old stock goes stale when an old writer posts. So the first question is the transition model (Q1).

The user chose "recipe first, stock discovery in parallel" (S3a on `feature/item-recipe`). RM Recommendation on items (S3b) needs item stock.

## Problem and impact

- **Problem.** Stock of FG and RM is kept in two tables (`fg_stocks`, `rm_stocks`) and is keyed by `fg_id` or `rm_id`. A sold good that is bought has two records and two balances (77 pairs). The item master (S1, S1b, S2, S2B) has no stock. RM Recommendation, PO, QC, transfer, and opname cannot move to items without it.
- **Who has it.** Warehouse staff and heads (count, transfer, adjust), Inventory Control, planners (RM Recommendation, Forecast), Purchase and QC staff, outlet and POS integration clients, and the editors who maintain items.
- **Outcome.** One stock per item, location, condition, and month. Every writer and reader of this stock uses the item. The old FG and RM stock tables are not needed after the last slice.
- **Success signal.** Not final. It depends on Q1 and Q4. Proposed: S3b reads item stock, and each moved reader and writer shows one number per stock (BR21).
- **Non-goals.** Release to production before the last slice (BR22). Stock valuation or cost: the stock tables have no cost column (`schema.prisma:1393-1435`). Outlet stock opname (opname README → Problem and impact). Organization or tenant isolation (AGENTS.md → Open decisions). General items ("Barang Umum", item README Clarifications 2026-11-26).
- **Affected modules and data.** `warehouse` (transfer, stock opname, stock tab, role check, carry job), `inventory` (FG and RM stock, reject, condition), `purchase` (receipt reversal), `qc` (incoming, issue, handover), `forecast` (FG, RM, Recommendation), `outlet`, `integration` (stock document, outlet stock), `lib/stock-ledger.ts`. Tables: `fg_stocks`, `rm_stocks`, `stock_movements`, `stock_condition_documents`, `stock_opname_items`, `stock_transfer_items`, `warehouses`.

### Weak points of the request

1. **Stock cannot stand beside the old stock.** The user knows this risk and chose to continue. New evidence: 19 ledger call sites in 9 files, 2 files that write balances without the ledger, and 14 reader files (Codebase findings → Writers, Readers). 85 API test files touch the stock tables. An item stock without a moved writer is test data from the first day. [Certain]
2. **The slice has no production value alone.** Production gets the item master only after the last slice (item README:179). The only named consumer is S3b, and S3b needs a read, not new writers. A read-only path (Q1 option 3) is cheaper. This path leaves real item stock to later slices. [Likely]
3. **Items have no link to the old tables, but every model needs a map.** SKU is the key (item README BR3, T6). The map is not one to one. 8 FG codes equal the barcode of a different RM, and 5 of them hold stock on both sides. 77 pairs become one item, and 27 pairs hold stock on both sides. [Certain, development data]
4. **A cut-over (model C) is not one slice.** PO, QC lot, and receipt rows carry `rm_id` in composite keys (slices-todo §4.2, S4). Integration stock documents post by FG code (S11). Outlet reads FG stock (S10). Old stock can freeze only when all of them post to items. So C needs S4, S10, S11 and parts of S3 and S8. [Likely]
5. **The data is from the development database.** It holds no transfer, no opname document, no condition document, no HOLD, no REJECT, and no outlet stock. Movements start on 2026-10-08. Production counts can differ. Slices-todo S1 plans a read-only production recount script; it is not built. [Certain]
6. **The research has limits.** The sources are vendor documents and practitioner posts, read as search result summaries. No source says that mainstream ERP stores one balance row per month. The monthly rows are a local choice (user decision, 2026-11-13). [Guessing]

## Codebase findings

Discovery on `feature/item-stock` at `a3a895b09` (staging), 2026-11-30. `codegraph init` ran in this worktree.

### Exists: the stock tables

- `FGStock` (`fg_stocks`): `fg_id`, `location_id`, `stock_condition`, `period_month`, `qty Int`, `qty_before`. Unique `(fg_id, location_id, stock_condition, period_month)`. The relation to `finish_goods` is `onDelete: Cascade` (`schema.prisma:1393-1413`, Cascade at `:1405`).
- `RMStock` (`rm_stocks`): the same, with `qty Decimal(18,2)` and `onDelete: Cascade` (`schema.prisma:1415-1435`).
- `StockMovement` (`stock_movements`): `entity_type` (FG or RM), `entity_id` (no FK), `location_id`, `period_month`, `type` (IN, OUT, CORRECTION), `qty`, `qty_before`, `qty_after`, `reason`, `posting_group_id`, `idempotency_scope`, `idempotency_key`, `created_by` (`schema.prisma:1437-1477`).
- `StockConditionDocument`: `entity_type`, `entity_id` (no FK), from and to condition, reversal link (`schema.prisma:1479-1522`).
- `StockOpnameItem`: `entity_type`, `entity_id` (no FK), `system_qty`, `counted_qty` (`schema.prisma:3719-3739`).
- `StockTransferItem`: `rm_id` or `fg_id`, exactly one (CHECK `stock_transfer_items_entity_check`), counters per line (`schema.prisma:1597-1627`).
- `Warehouse`: `type` list (FINISH_GOODS, RAW_MATERIAL), `stock_role` (STANDARD, QC_INCOMING, IN_TRANSIT) (`schema.prisma:826-872`). A location can also be an outlet (`stock-ledger.ts:90-103`).
- CHECK constraints (read from the development database; `schema.prisma` does not show them, L261): `fg_stocks_condition_check` (no HOLD), `fg_stocks_qty_nonnegative_check` (negative only for GOOD), `rm_stocks_qty_nonnegative_check`, `stock_movements_fg_condition_check`, `stock_condition_documents_fg_condition_check` and `_fg_qty_integer_check`, `stock_opname_items_system_qty_check` and `_counted_qty_check` (FG whole, RM 2 decimals), `stock_transfer_items_condition_check` (no HOLD), `warehouses_in_transit_type_check`, `warehouses_qc_incoming_type_check`.
- Triggers on these tables: none, except the pair triggers `fg_rm_pair_invariant_fg` and `_rm` on `finish_goods` and `raw_materials` (S5).
- Item model: `Item` has `type`, `sku`, `unit_id`, `plan_purchase` (FG only), `min_stock` (RM only). It has no stock relation (`schema.prisma:3773-3813`). `Item` issuance uses a `Restrict` FK, so an item with issuance cannot be deleted (`item-trash.shared.ts:66`).

### Exists: the ledger (`apps/api/src/lib/stock-ledger.ts`)

- `postStockEntries` posts signed deltas in the caller's transaction. It opens a month without a row at the latest earlier balance and moves every later month by the same delta (`:262-332`).
- It refuses a balance below 0 in the current and every later month. FG GOOD may go negative only when the caller passes `negativeBalance: "allow"` (`:140-146`).
- FG refuses HOLD (`:123-125`). FG allows 0 decimals and RM allows 2 (`:128-130`). FG balance stays in 32-bit range (`:135-143`).
- `assertWarehouseNotFrozen` refuses every posting to a Warehouse with an active opname, except the opname's own (`:187-207`).
- Lock order: domain locks, Warehouse `FOR SHARE`, item parent row `FOR UPDATE`, balance rows (`:55-67`). `TABLES` maps FG and RM to `fg_stocks` + `finish_goods` and `rm_stocks` + `raw_materials` (`:48-51`).
- `openStockPeriods` opens GOOD month rows without a movement (`:341-376`).

### Writers (module → path:line → what it does to stock)

Through `postStockEntries` (19 call sites, 9 files):

| Module | Path:line | What it does |
|---|---|---|
| inventory FG | `inventory/fg/stock/stock.service.ts:537` | Manual adjust of FG GOOD at a FINISH_GOODS Warehouse or an outlet (type check `:227`, `:498`) |
| inventory FG | `inventory/fg/stock/reject/reject.service.ts:265`, `:327` | Reject (GOOD to REJECT) and its reversal, with a condition document |
| inventory RM | `inventory/rm/stock/stock.service.ts:523` | Manual adjust of RM GOOD at a RAW_MATERIAL Warehouse (type check `:243`, `:501`) |
| warehouse transfer | `warehouse/transfer/internal/transfer.shared.ts:552` | Send (source out, "Dalam Perjalanan" in), receive, return, loss. Type rule `:226`, supply route `:259` |
| warehouse opname | `warehouse/stock-opname/decision/decision.service.ts:61` | Posts the count difference of one Warehouse |
| qc incoming | `qc/incoming/incoming.service.ts:828` | Receive: PO quantity to HOLD at the QC Warehouse |
| qc incoming | `incoming.service.ts:1109`, `:1170`, `:1320`, `:1412`, `:1504` | Count posting, receive and count corrections, quality decision (HOLD to GOOD or REJECT) |
| qc issue | `qc/issue/issue.service.ts:389`, `:476`, `:565`, `:624` | Goods Issue, loan return and settlement, and their reversals |
| qc handover | `qc/handover/handover.service.ts:727`, `:806` | Receive and reverse. An FG destination posts the paired FG of the lot RM (`internal/fg-pair.shared.ts:11-49`) |
| integration | `integration/stock-document/stock-document.service.ts:200` | POS stock documents for FG at outlets; negative GOOD allowed |

Direct writes without the ledger (2 files):

| Module | Path:line | What it does |
|---|---|---|
| purchase receipt | `purchase/po/receipt/receipt.service.ts:412-436`, `:454` | Reversal of an old receipt writes `rm_stocks` and a CORRECTION movement. A new receipt is refused (`:193-206`, QC Incoming is required) |
| warehouse transfer | `warehouse/transfer/carry/carry.service.ts:61-75`, `:110-125` | Daily job: copies the open "Dalam Perjalanan" balance into the new month; writes no movement |

Seed and benchmark scripts also write stock (`apps/api/prisma/seed.ts`, `apps/api/scripts/benchmark/*`). The FG and RM stock CSV import is removed (commit `79ae8a3cc`); only opname sets a balance now.

### Readers (module → path:line → what it reads)

| Module | Path:line | What it reads |
|---|---|---|
| forecast | `forecast/internal/forecast.stock.shared.ts:11-29` | FG GOOD stock of the exact month, all locations |
| forecast | `forecast.stock.shared.ts:37-57`, `:64-93`, `:99-116`, `:125-157` | RM operational stock (GOOD outside QC_INCOMING), last stock, "Di QC", Kertas Tester lots |
| forecast | `forecast/internal/forecast.mutation.shared.ts:529` | FG stock per month for "needs production" |
| forecast RM | `forecast/rm/internal/rm-planning.scope.shared.ts:48` | RM stock for the buffered need |
| forecast RM | `forecast/rm/internal/rm-planning.paired-stock.shared.ts:44-57` | Paired FG stock added to RM planning stock (F1–F3) |
| outlet | `outlet/stock/stock.service.ts:68`, `:139` | FG stock per outlet |
| integration | `integration/outlet-stock/outlet-stock.service.ts:41`, `:55`, `:86` | FG stock per outlet by FG code |
| warehouse | `warehouse/stock/stock.service.ts:31-37` | Stock tab of a Warehouse, FG and RM |
| warehouse | `warehouse/transfer/transfer.service.ts:176-199` | Stock picker of a transfer |
| warehouse | `warehouse/stock-opname/count/count.service.ts:44-71` | Opname snapshot: every live FG or RM of the Warehouse type |
| warehouse | `warehouse/warehouse.service.ts:84-100` | Role change check: any stock row or movement locks the role |
| inventory | `inventory/fg/stock/stock.service.ts:75`, `:251`, `:294`, `:393`; `inventory/rm/stock/stock.service.ts:197`, `:262`, `:306`, `:398` | FG and RM stock lists and summaries |
| inventory | `inventory/fg/fg.service.ts:741-753` | Clean Trash skips an FG with a movement |
| purchase | `purchase/po/receipt/receipt.service.ts:309-319` | Reversal reads the balance |

No stock table read: `warehouse/my-tasks` (counts transfers and opnames only), `qc/internal/qc.shared.ts`, `qc/incoming/internal/incoming-arrival.shared.ts` (they import `lockStockWarehouse` only). The web app has about 200 files that mention stock; the main ones are `features/inventory/{fg,rm}/stock`, `features/warehouse/{stock,transfer,stock-opname}`, `features/outlet/stock`, and `features/forecast/rm`.

### Exists: rules that carry over (L327)

- The exact-month rule: every stock read uses the rows of its own month. The warehouse counts at the start of every month (user decision 2026-11-13; `docs/modules/inventory/rm-stock/README.md` Purpose, BR1, BR9, BR10).
- Opname replaced the CSV import as the way to set a balance. The import kept no count document and no second check (`docs/modules/warehouse/stock-opname/README.md` → Problem and impact).
- "Dalam Perjalanan" holds stock in transit and counts as stock in the Forecast (ADR 0009 decisions 1–6).
- QC Incoming: a PO receipt goes to HOLD at the QC Warehouse. A handover moves GOOD to an RM Warehouse, or to the paired FG at an FG Warehouse ("Kertas Tester", `handover.service.ts:722-735`).
- A Warehouse type decides the type of good that it holds: FG adjust needs FINISH_GOODS, RM adjust needs RAW_MATERIAL, a transfer needs the same type on both sides (`transfer.shared.ts:226`). `warehouseDestinationKind` picks RM for a Warehouse with both types (`lib/warehouse-destination.ts:12-13`).

### Not found

- No item stock table, no item reference in any stock table, and no item in the ledger (`TABLES`, `stock-ledger.ts:48-51`).
- No ADR for a stock ledger. ADR 0009 covers in-transit stock only.
- No stock table with a month-end balance job other than the "Dalam Perjalanan" carry.
- No path in the ERP that lets a user create a stock row for an item. Items have no stock screen.

### Data (development database `flamboyan`, read-only, 2026-11-30; not production)

- Rows: `fg_stocks` 5,224 (295 FG, 4 locations, months 2026-04 to 2026-11); `rm_stocks` 5,327 (387 RM, 4 locations, same months). All rows are GOOD. No negative balance. No RM balance with decimals.
- Active master rows: 374 FG, 451 RM, 77 pairs. The development database has no `items` table.
- Rows per month (FG, RM): 2026-10 679 and 744; 2026-11 743 and 524. Zero-quantity rows: 1,429 FG and 1,848 RM.
- November 2026 holes: 56 RM have an October row and no November row.
- Warehouses: FG `gfg-bali` 517 rows, `gfg-bdg` 1,594, `gfg-cbb` 1,649, `gfg-sby` 1,464; RM `grm-kdn` 2,609 and `grm-prd` 2,678; `grm-manukan`, `gudang-qc` (QC_INCOMING), `dalam-perjalanan` (IN_TRANSIT) 0 rows; `manukan` is deleted. 33 outlets hold 0 stock rows.
- `stock_movements`: 2,984 rows, created 2026-10-08 to 2026-11-12. FG IN 676, OUT 660; RM IN 778, OUT 870. All GOOD. Reasons: "Stock Opname Oktober 2026" 1,462, "Stock Opname November 2026" 1,175, "adjust so" 346, "tes" 1.
- Documents: `stock_condition_documents`, `stock_opnames`, `stock_opname_items`, `stock_transfers`, `stock_transfer_items` all hold 0 rows.
- Pairs: 39 of 77 paired FG have stock rows; 37 paired RM have stock rows; 27 pairs have a nonzero balance on both sides.
- RM stock in FG Warehouses: 40 rows, 40 RM (37 in 2026-08, 2 in 2026-09, 1 in 2026-07; 39 at `gfg-sby`, 1 at `gfg-bdg`). 8 of the 40 are paired RM, and each of the 8 also has FG stock at the same Warehouse and month. Example: `KTB-OTB` has RM 165,740 and FG 84,465 at `gfg-sby` in 2026-08. A sum counts such a good twice (L026).
- SKU collisions: 8 FG codes equal the barcode of a different, not paired RM (item README counted 7 on 2026-11-27): `A10M-CHA`, `A10M-GOR`, `A10M-HOL`, `A10M-HOL-EX`, `A10M-NO1`, `A10M-ONL`, `A10M-UNS`, `PB15-HS`. 7 have FG stock; 5 have nonzero stock on both sides (`A10M-GOR`, `A10M-HOL`, `A10M-NO1`, `A10M-ONL`, `PB15-HS`).
- Tests: 85 API test files reference the stock tables, `stockMovement`, or `postStockEntries`.

### Practice

Each source below was read as a search result summary on 2026-11-30. No page was read in full. Treat each as a pointer.

- Practice: SAP loads opening stock as the migration object "Material inventory balance", by plant, storage location, and batch. The migration cockpit can simulate the load first. Source: SAP Community, "How to load material inventory balance with SAP S/4HANA data migration cockpit", <https://blogs.sap.com/2020/10/08/how-to-load-material-inventory-balance-with-sap-s-4hana-data-migration-cockpit/>.
- Practice: Odoo sets initial stock with an inventory adjustment per stock location. Validation creates the stock moves. Source: Odoo 13.0 documentation, "Set your Initial Stock", <https://www.odoo.com/documentation/13.0/applications/inventory_and_mrp/inventory/overview/process/initial_stock.html> (version 13.0; menu names differ in newer versions).
- Practice: Business Central posts opening inventory as positive adjustments in the item journal, with the location. The cutover date is set first. Source: Microsoft Learn, "Create journal opening balances", <https://learn.microsoft.com/en-us/training/modules/migrate-data-dynamics-365-business-central/4a-opening-balances>.
- Practice: ERPNext posts opening stock through Stock Reconciliation. The ledger entry stores the new balance. Loading stock twice, as a document and as an opening journal, counts it twice. Sources: ERPNext documentation, "Opening Stock", <https://docs.frappe.io/erpnext/user/manual/en/stock/opening-stock>; "Accounting migration overview", <https://docs.frappe.io/erpnext/accounting-migration-overview>.
- Practice: a perpetual system records every movement and compares the book balance with the physical count. Counts still find shrinkage. Source: AccountingTools, "The difference between the periodic and perpetual inventory systems", <https://www.accountingtools.com/articles/what-is-the-difference-between-the-periodic-and-perpetual-in.html>.
- Practice: a big bang cutover freezes the legacy system and makes it read-only. A parallel run keeps both live and costs about twice as much. Guides advise against a cutover across a month end. Sources (practitioner posts, idea only): Rocketlane, "Data migration strategy: how to choose big bang, phased or parallel", <https://www.rocketlane.com/blogs/data-migration-strategy>; "Data Migration & Cutover", <https://ferdinebi.github.io/software-engineering-with-ai/deployment-launch/data-migration-cutover/>.
- Practice: a dual write leaves two stores that disagree when one write fails. The divergence is silent. Teams that keep it add a background reconciliation. Source (practitioner post, idea only): Auth0, "Handling the dual write problem in distributed systems", <https://auth0.com/blog/handling-the-dual-write-problem-in-distributed-systems/>.
- Practice: expand, migrate, contract. With many clients of one interface, "branch by abstraction" narrows the change: clients call one abstraction, and the implementation swaps later. Source: Martin Fowler, "Parallel Change", <https://www.martinfowler.com/bliki/ParallelChange.html>. Slices-todo §1 rule 2 already uses it.
- Practice: a product with stock moves cannot be deleted; the system advises to archive it. Source: Odoo forum, "Unable to delete product due to stock move constraints", <https://www.odoo.com/forum/help-1/unable-to-delete-product-due-to-stock-move-constraints-in-odoo-281285> (search result summary; cited in `docs/modules/item/issuance/README.md:49`).
- Practice: one balance row per item, location, and month. [Guessing] No source found. ERPNext keeps a running "quantity after transaction" per ledger entry. The monthly rows follow the user decision of 2026-11-13.

### Recommendation

Recommend Q1 option 1: an item-addressed ledger over the old tables (branch by abstraction). Writers and readers call the ledger with an item. Storage stays in `fg_stocks` and `rm_stocks` until the last slice. Then the keys change from `fg_id` and `rm_id` to `item_id` (contract step). Reasons:

- It keeps one number per stock, so no stale copy and no reconciliation (BR21).
- It needs no freeze: the old screens keep working because they share the storage.
- Slices-todo already plans its first step, S0.2 "Stock table helper" (`slices-todo.md:132-135`, not done).
- It needs a runtime SKU map, not a foreign key, so the decision "no link to `finish_goods`" holds.

The cost: every moved good needs an item (coverage check), the 8 SKU collisions and the 77 pairs need a rule, and 9 files that write and about 14 files that read change. [Likely] The user decides (Q1).

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Inventory user | Read FG stock lists | `inventory:fg-stock:read` | all warehouses and outlets | exists |
| Inventory user | Adjust FG stock | `inventory:fg-stock:write` | all warehouses and outlets | exists |
| Inventory user | Reject FG stock and reverse it | `inventory:fg-stock:reject`, `inventory:fg-stock:reverse-reject` | all locations | exists |
| Inventory user | Read and adjust RM stock | `inventory:rm-stock:read`, `inventory:rm-stock:write` | all warehouses | exists |
| Inventory user | Read stock condition documents | `inventory:stock-condition:read` | all | exists |
| Warehouse staff | Read stock of a Warehouse | `warehouse:stock:read` (with `warehouse:read:<slug>` scope, ADR 0008) | own Warehouse or all | exists |
| Warehouse staff and head | Transfer stock | `warehouse:transfer:*` (8 keys, `permissions.ts:139-146`) | per Warehouse side | exists |
| Warehouse staff and head | Count and approve stock opname | `warehouse:opname:read`, `:write`, `:approve`, `:tolerance` | per Warehouse | exists |
| Outlet user | Read FG stock per outlet | `outlet:stock:read` | outlets | exists |
| Integration client | Post stock documents, read outlet stock | scopes `integration:stock:write`, `integration:outlet-stock:read` | its outlets | exists |
| System job | Carry "Dalam Perjalanan" to the new month | none (worker) | system Warehouse | exists |
| Any of the above for item stock | New or changed keys | Missing | - | Missing until Q2 (L243) |

A system position passes every permission check. Do not use it to show a 403 or a hidden control.

## Scope

Proposed scope, pending Q1 and Q4:

In scope:
- The rules of BR1–BR24 for the stock of an item.
- The writers and readers that Q4 puts in this slice.
- The rule for an FG item with "Rencanakan Pembelian" (Q3).
- The first balance of an item (Q5), if Q1 needs one.

Out of scope:
- Release to production before the last slice (BR22).
- Stock valuation and cost.
- Outlet stock opname.
- A change of the exact-month rule (user decision 2026-11-13; ARC may still pick the row structure).
- Writers and readers that Q4 leaves to their own slice (S3, S4, S8, S10, S11).

## Business rules

Rows BR1–BR20 and BR23–BR24 carry an old behavior of the code (L327). Rows BR21–BR22 are transition rules. A "proposed" row waits for a user answer.

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | Stock is kept per item, location, condition, and month. A location is a Warehouse or an outlet. | `schema.prisma:1393-1435`; rm-stock README BR1 | DB unique key | carried |
| BR2 | The conditions are GOOD, HOLD, and REJECT. An FG item never holds HOLD. A buyable FG item follows Q3. | `stock-ledger.ts:123-125`; CHECK `fg_stocks_condition_check` | service + CHECK | carried; Q3 |
| BR3 | An FG item holds whole numbers. An RM item holds at most 2 decimals. A buyable FG item follows Q3. | `stock-ledger.ts:128-130`; opname item CHECKs | service + CHECK | carried; Q3 |
| BR4 | Every stock change is one posting through the ledger: a signed delta, one movement row with qty before and after, a reason, and the actor. No writer sets a balance directly. | `stock-ledger.ts:270-332`; opname README | service | carried |
| BR5 | A posting never makes a balance negative in the current or any later month. Only FG GOOD in an integration stock document may go negative. | `stock-ledger.ts:140-146` | service + CHECK | carried |
| BR6 | A posting in a month without a row opens that month at the latest earlier balance. Every later month moves by the same delta. | `stock-ledger.ts:262-269` | service | carried |
| BR7 | Every stock read uses the rows of its own month. A month without a row reads 0 and shows "Belum SO bulan ini" with the last balance. | user, 2026-11-13; rm-stock README BR9, BR10 | read | carried |
| BR8 | A Warehouse with an active stock opname refuses every other posting. | `stock-ledger.ts:187-207`; opname README BR9 | service | carried |
| BR9 | A posting that carries an idempotency key stores it. The same key and payload return the first result. The same key with another payload is refused. | `stock-ledger.ts:380-434` (S11) | DB unique + service | carried |
| BR10 | Operational stock is GOOD outside QC_INCOMING Warehouses. HOLD and REJECT are not operational. HOLD and GOOD at a QC Warehouse show as "Di QC". | `forecast.stock.shared.ts:31-36`, `:95-100` | read | carried |
| BR11 | Stock between Send and Receive sits in "Dalam Perjalanan" and counts as stock in the Forecast. A daily job writes its month row, with no movement. | ADR 0009 decisions 2, 5, 6 | service + job | carried |
| BR12 | A transfer moves stock between Warehouses of the same type, along a "Dipasok dari" route. | `transfer.shared.ts:226`, `:259`; transfer README | service | carried; Q3 for D7 |
| BR13 | A stock opname snapshots the GOOD balance of every live item of the Warehouse type at "Mulai hitung", counts blind, and posts the difference through the ledger after approval. | `count.service.ts:44-71`; opname README Purpose | service | carried |
| BR14 | Manual adjust posts GOOD IN or OUT at a Warehouse of the item type or at an FG outlet. It refuses a QC Warehouse and a month older than 6 months. | `fg/stock/stock.service.ts:227`, `:498`; `rm/stock/stock.service.ts:243`, `:501`; opname README → Codebase findings | service | carried |
| BR15 | FG reject moves GOOD to REJECT with a condition document. A reversal restores it once. | `reject.service.ts:265`, `:327`; `schema.prisma:1503` (`reversal_of_id` unique) | service + DB | carried |
| BR16 | A PO receipt goes to HOLD at the QC Warehouse. A quality decision moves HOLD to GOOD or REJECT. A handover moves GOOD to the destination Warehouse. A buyable FG item follows Q3. | `incoming.service.ts:828`, `:1504`; `handover.service.ts:727` | service | carried; Q3 |
| BR17 | An integration client posts FG documents at its outlets. The Integration API reads outlet FG stock by SKU and keeps its wire shape. | `stock-document.service.ts:200`; item README BR18 | service | carried |
| BR18 | A Warehouse role cannot change after any stock row or movement exists, including item stock. | `warehouse.service.ts:84-100` | service | carried |
| BR19 | An item with stock history cannot be deleted permanently. Clean Trash skips it. The FK to the item is Restrict, not Cascade. | `fg.service.ts:741-753`; `item-trash.shared.ts:66`; Odoo practice | service + FK | proposed (default from precedent) |
| BR20 | Each reader (Forecast, RM Recommendation, outlet stock, Warehouse stock tab, transfer picker, opname snapshot) reads stock by the exact month and the same condition rules. | `forecast.stock.shared.ts`; BR7, BR10 | read | carried |
| BR21 | During the transition, one number is the truth for each stock. Two numbers for the same stock never feed one screen or one plan. | user risk note; L026; dual-write practice | design of Q1 | proposed |
| BR22 | The stock slice does not change production behavior. Production keeps the old FG and RM stock until the last slice. | item README:179 (Rollout); user, request of 2026-11-30 | release | proposed |
| BR23 | Each stock change writes the activity log. | AGENTS.md → Backend rules | controller | carried |
| BR24 | A user reads the stock of a Warehouse only inside the access scope of the role. | ADR 0008; `docs/product-context.md` (Warehouse access scope) | route + service | carried |

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given FG item `GOR-30` with GOOD 10 at `gfg-sby` and GOOD 4 at `gfg-cbb` in 2026-11, when an editor opens its stock, then two location rows show 10 and 4, and the total is 14 | Stock list | route test |
| AC2 | BR2 | Given FG item `GOR-30`, when a posting puts 5 in HOLD, then the answer is 400 `STOCK_CONDITION_INVALID` and no balance changes | - | service test |
| AC3 | BR3 | Given RM item `FO-AAA` and FG item `GOR-30`, when IN 2.50 posts for each, then the RM balance rises by 2.50 and the FG posting is refused for its decimals | - | service test |
| AC4 | BR4 | Given RM item `FO-AAA` with GOOD 10 at `grm-prd`, when IN 5 posts with reason "Adjust", then the balance is 15 and one movement has type IN, qty 5, qty before 10, qty after 15, and the actor | - | service test |
| AC5 | BR5 | Given GOOD 10 in 2026-11 and 4 in 2026-12, when OUT 6 posts in 2026-11, then it is refused with `STOCK_INSUFFICIENT` because 2026-12 would be -2; 2026-11 stays 10 and 2026-12 stays 4 | - | service test |
| AC6 | BR5 | Given GOOD 10, when OUT 11 posts, then it is refused with `STOCK_INSUFFICIENT`. Given an outlet FG balance 3, when an integration sale document posts 5, then the balance is -2 | - | service test |
| AC7 | BR6 | Given GOOD 10 in 2026-11 and no 2026-12 row, when IN 5 posts in 2026-12, then 2026-12 is 15 and 2026-11 is 10. When IN 3 then posts in 2026-11, then 2026-11 is 13 and 2026-12 is 18 | - | service test |
| AC8 | BR7 | Given an October row of 6 and no November row, when the November stock list opens, then it shows 0 and "Belum SO bulan ini" with the last balance 6 | Stock list | route + UI test |
| AC9 | BR8 | Given an opname in COUNTING at `gfg-sby`, when an adjust posts at `gfg-sby`, then the answer is 409 `STOCK_WAREHOUSE_FROZEN`. The same adjust at `gfg-cbb` succeeds | - | service test |
| AC10 | BR9 | Given one idempotency key, when the same adjust is sent twice, then one movement exists and the second answer equals the first. When the second request has another qty, then it is refused | - | service + race test |
| AC11 | BR10 | Given item `FO-AAA` with GOOD 8 at `grm-prd`, GOOD 5 and HOLD 3 at `gudang-qc`, when the Forecast reads it, then operational stock is 8 and "Di QC" is 8 | RM Recommendation | read test |
| AC12 | BR11 | Given GOOD 10 at `grm-prd`, when a transfer of 6 is sent, then `grm-prd` is 4, "Dalam Perjalanan" is 6, and the Forecast stock is 10. When `grm-kdn` receives 6, then transit is 0 and `grm-kdn` is +6 | Transfer detail | service test |
| AC13 | BR11 | Given 6 in "Dalam Perjalanan" in 2026-11 and no 2026-12 row, when the carry job runs in 2026-12, then 2026-12 holds 6 and no movement is written. A second run changes nothing | - | job test |
| AC14 | BR12 | Given RM item `FO-AAA`, when a transfer goes from `grm-prd` to `gfg-sby`, then it is refused because the Warehouse type differs. Given `gfg-cbb` is not supplied from `gfg-sby`, then a transfer between them answers 400 `STOCK_TRANSFER_ROUTE_INVALID` | Transfer form | service test |
| AC15 | BR13 | Given `gfg-sby` with item A in 2026-11 at 12 and item B only in 2026-10 at 7, when "Mulai hitung" runs, then the snapshot is 12 and 7. When B is counted 9, then the approved posting is IN 2. A trashed item is not in the snapshot | Opname detail | service test |
| AC16 | BR14 | Given a posting date 7 months back, when an adjust posts, then it is refused. An adjust at `gudang-qc` is refused. An RM item adjust at an FG Warehouse is refused | Adjust dialog | service test |
| AC17 | BR15 | Given FG GOOD 10, when 4 are rejected, then GOOD is 6 and REJECT is 4 with one condition document. A reversal returns 10 and 0. A second reversal of the same document is refused | Reject dialog | service test |
| AC18 | BR16 | Given a PO receipt of 100 of RM item `FO-AAA`, when received, then `gudang-qc` HOLD is 100. After the decision GOOD 90 and REJECT 10, HOLD is 0. A handover of 90 moves GOOD from `gudang-qc` to `grm-prd`. A handover of 95 is refused | QC screens | service test |
| AC19 | BR17 | Given outlet `OUT-01` with item `GOR-30` GOOD 12, when an integration client reads the outlet stock, then the answer shows 12, and the response fields equal the baseline | - | integration test |
| AC20 | BR18 | Given `gfg-sby` with item stock history, when its role changes from STANDARD to QC_INCOMING, then the answer is 400 `WAREHOUSE_STOCK_ROLE_LOCKED` | Warehouse form | service test |
| AC21 | BR19 | Given item `X-01` in Trash with one movement, when Clean Trash runs, then the item stays and the skipped count is 1. A permanent delete of it is refused. Item `X-02` without history is deleted | Item list | route test |
| AC22 | BR20, BR21 | Given item `GOR-30` with GOOD 10, when IN 5 posts through a moved writer, then the Warehouse stock tab and the Forecast stock read both show 15 | Stock tab, Forecast | cross-module test |
| AC23 | BR22 | Given the stock slice on staging, when the 85 existing stock test files run, then they pass. Each changed expectation is listed as a decision of Q1 | - | full API test run |
| AC24 | BR23 | Given an adjust, when it posts, then one activity log row exists | - | route test |
| AC25 | BR24 | Given a user with `warehouse:read:gfg-sby` only, when they read the stock of `grm-prd`, then the answer is 404 and `grm-prd` is not in their list | Warehouse detail | route test |
| AC26 | BR1, BR21 | Given the 8 SKU collisions (for example `A10M-GOR` as FG and as RM), when each good has an item, then each item maps to one set of stock rows and no stock moves to the wrong good | - | migration or map test (follows Q1) |
| AC27 | BR2, BR3, BR12, BR16 | Given FG item `KTB-OTB` with "Rencanakan Pembelian", when it is bought, received, and moved, then the result follows the answer to Q3 | QC, Transfer | pending Q3 |

QA scope: black box AC1–AC27 once the answers fix AC26 and AC27; white box BR1–BR24. `feature-plan` copies this line into `Execution Context`.

## Abuse cases

The module touches stock, so the section is required.

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Oversell race | 20 parallel OUT 1 against FG GOOD 1 | One success, 19 `STOCK_INSUFFICIENT`, balance 0, one movement | D12–D14, BR5 | race test | planned |
| AB2 | Double submit | The same adjust key sent twice, in sequence and in parallel | One movement; the second answer equals the first | S11, BR9 | race test | planned |
| AB3 | Tampered quantity | Delta 0, NaN, 3 decimals on an RM, 2,147,483,648 on an FG | Refused; no balance changes | S10, BR3 | service test | planned |
| AB4 | Cross-scope read | A user reads the stock of a Warehouse outside the scope | 404; not in the list | S09, BR24 | route test | planned |
| AB5 | Freeze bypass | A transfer receive, handover, or QC posting at a frozen Warehouse | 409 `STOCK_WAREHOUSE_FROZEN` for each path | BR8 | service tests | planned |
| AB6 | Delete versus posting | Clean Trash runs while a posting writes the same item | The posting commits and the item stays, or the delete commits and the posting fails. Never a stock row without its item | BR19, D14 | race test | planned |
| AB7 | Number drift | An old writer posts after the transition began | The reconciliation check shows 0 differences for each moved reader (follows Q1) | BR21 | reconciliation test | planned, pending Q1 |
| AB8 | Wrong type | An RM item posts to an FG Warehouse; an FG item posts to HOLD | Refused (unless Q3 allows it) | BR2, BR12 | service test | planned |
| AB9 | Opening balance replay | The first-balance step runs twice (Q5) | The second run adds 0 | S11 | service test | planned, pending Q5 |
| AB10 | Carry repeat | The carry job runs twice, or parallel to a posting | One row per key; no lost update | J03, BR11 | job test | planned |
| AB11 | Formula in export | An item name starts with `=` in a stock CSV export or print | The export escapes it | export-csv | export test | planned, pending Q4 |

## SOP decisions

None yet. D3 and D11 go to `ARC` (Open questions for ARC).

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Partial | Problem Clear (Problem and impact). The success signal waits for Q1 and Q4 |
| C2 | Actors, permissions, scope | Partial | Existing keys listed (`permissions.ts:52-63`, `:134-146`, `:158`). Keys for item stock wait for Q2 (L243) |
| C3 | Scope and non-goals | Partial | Non-goals Clear. In-scope writers and readers wait for Q4 |
| C4 | Rules and examples | Partial | BR1–BR24 with AC1–AC27. AC26 and AC27 wait for Q1 and Q3 |
| C5 | Data, lifecycle, delete strategy | Partial | BR19 from `fg.service.ts:741-753`. History of old movements and D11 wait for Q1 and ARC |
| C6 | States and transitions | Clear | Opname, transfer, QC, and condition document states stay as they are (their module docs) |
| C7 | UX flow and list mode | Missing | No screen is designed. List mode per screen is an open decision (AGENTS.md → Open decisions). It follows Q2 and Q4 |
| C8 | Edge, failure, and abuse cases | Partial | AB1–AB11. AB7 and AB9 wait for Q1 and Q5 |
| C9 | Integrations and background work | Partial | Carry job (`carry.service.ts`), integration stock documents, and the Integration API are listed. Failure behavior of a moved writer waits for Q4 |
| C10 | Non-functional, privacy, compliance | Partial | Development volume known (Data). Production volume Missing (recount script not built). No personal data |
| C11 | Impact on modules and the contract | Partial | Writers and readers listed. The `@erp/shared` contract change waits for Q1 and Q2 |
| C12 | Terminology | Partial | "item stock", "stok item" and the opening balance term are new. `docs/product-context.md` gets them in design |
| C13 | Completion signal | Partial | AC list exists; the done signal waits for Q1 and Q4 |

## Clarifications

### Session 2026-11-30

(No answers yet. Round 1 is below.)

## Round 1 questions (waiting for the user)

**Q1 — Transisi: Bagaimana stok item berjalan berdampingan dengan stok FG dan RM lama?**
Kenapa penting: jawaban ini menentukan ukuran slice, urutan slice, dan apakah ada dua angka stok yang bisa berbeda.
1. Ledger berbasis item di atas tabel lama (rekomendasi) — penulis dan pembaca memanggil ledger dengan item. Penyimpanan tetap `fg_stocks` dan `rm_stocks` sampai slice terakhir. Satu angka, tanpa freeze. Perlu peta SKU dan S0.2. [Fowler, "Parallel Change", <https://www.martinfowler.com/bliki/ParallelChange.html>; `slices-todo.md:132-135`]
2. Cut-over dengan saldo awal (model C) — stok item baru, saldo awal dihitung, stok lama dibekukan. Perlu freeze semua penulis lama. Tidak bisa rilis sebelum S4, S10, S11 ikut pindah. [SAP, Odoo, Business Central, ERPNext memuat saldo awal pada tanggal cut-over; Rocketlane: freeze lalu read-only]
3. Jembatan baca (model A) — stok item dibaca dari `fg_stocks` dan `rm_stocks` lewat SKU. Tidak ada penulis baru. Cukup untuk S3b. Bukan stok item sungguhan. 8 SKU bentrok dan 77 pasangan perlu aturan. [Data: 5 SKU bentrok punya stok di dua sisi]
4. Tulis ganda (model B) — setiap penulis lama juga menulis stok item. Dua angka bisa berbeda saat satu tulisan gagal. Perlu rekonsiliasi terus-menerus. [Auth0, "Handling the dual write problem", <https://auth0.com/blog/handling-the-dual-write-problem-in-distributed-systems/>; sumber praktisi]

**Q2 — Lokasi: Di modul mana stok item tinggal?**
Kenapa penting: modul menentukan folder backend, kontrak `@erp/shared`, folder web, menu, dan key izin. Resep S3a pindah ke modul sendiri karena alasan yang sama.
1. `warehouse` (rekomendasi) — transfer, opname, job carry, tab stok, dan cek role sudah ada di `warehouse`. Hanya adjust dan reject ada di `inventory`. Item README menyebut modul FG dan RM dihapus di akhir, dan layar stok lama ada di `inventory/fg/stock` dan `inventory/rm/stock`. [`transfer.shared.ts:552`, `decision.service.ts:61`, `carry.service.ts:110-125`, `warehouse/stock/stock.service.ts:31-37`; item README Purpose] [Kemungkinan Besar]
2. `inventory` — nama modul layar "Stok FG" dan "Stok RM" dan key `inventory:*-stock:*` hari ini. Folder `fg` dan `rm` di dalamnya dihapus di akhir, jadi modul ini berubah bentuk lagi. [`permissions.ts:52-63`]
3. `item` (`item/stock`) — dekat master item, pola `item/issuance` dan `item/purchase`. Tetapi item adalah data master dan stok adalah transaksi. Pada S3a Anda memilih modul terpisah untuk resep. [item README Purpose; keputusan S3a]
4. Modul baru dengan nama lain — Anda sebut namanya.

**Q3 — Aturan FG item "Rencanakan Pembelian": Di gudang apa FG item yang dibeli boleh menyimpan stok, dan dengan presisi apa?**
Kenapa penting: ini memutuskan D6, D7, dan D13, dan apakah FG item boleh memakai HOLD di Gudang QC. Hari ini barang ini ada dua kali: sebagai RM di gudang RM dan QC, dan sebagai FG di gudang FG.
1. Gudang FG, RM, dan QC; angka bulat (rekomendasi) — satu item, stok di semua jenis gudang, HOLD hanya di Gudang QC. Angka bulat cukup: 0 dari 5,327 baris `rm_stocks` punya desimal, dan kolom FG sudah bilangan bulat. [Data pengembangan; `stock-ledger.ts:128-130`] [Menebak untuk produksi]
2. Gudang FG, RM, dan QC; sampai 2 desimal — RM tetap boleh desimal, tetapi FG item butuh kolom desimal dan ubah CHECK FG. Aman bila produksi punya pembelian pecahan. [`schema.prisma:1393-1413`, `stock_condition_documents_fg_qty_integer_check`]
3. Hanya gudang FG; pembelian masuk lewat serah terima QC seperti Kertas Tester hari ini — tidak ada stok FG item di gudang RM. Transfer dari gudang RM ke gudang FG tetap tidak ada. 40 baris RM di gudang FG hari ini (8 pasangan) perlu keputusan sendiri. [`handover.service.ts:722-735`, `fg-pair.shared.ts:11-49`]

**Q4 — Cakupan: Penulis dan pembaca stok mana yang masuk slice stok ini?**
Kenapa penting: tanpa batas, slice ini menyentuh 11 file penulis dan sekitar 14 file pembaca. Slices-todo sudah menaruh PO dan QC di S4, outlet di S10, integrasi di S11, forecast di S3 dan S8.
1. Inti: ledger, saldo, adjust, transfer, opname, reject, tab stok, dan layar stok; QC dan PO (S4), outlet (S10), integrasi (S11), forecast (S3, S8) tetap di slice masing-masing dan memakai ledger baru saat pindah (rekomendasi) — tiap slice punya satu modul; S3b memakai pembaca forecast yang pindah di S3. [`slices-todo.md:262-273`, `:325-327`]
2. Semua dalam satu slice — semua penulis dan pembaca pindah bersama. Satu rilis ke `staging`, tetapi sekitar 85 file uji berubah dan satu PR sangat besar. [85 file uji stok]
3. Hanya baca — hanya tampilan dan pembaca stok untuk S3b; semua penulis tetap lama sampai slice berikutnya. [Q1 opsi 3]

**Q5 — Saldo awal: Bagaimana stok pertama sebuah item masuk, bila Q1 memilih cut-over (atau di langkah kontrak terakhir)?**
Kenapa penting: ini menentukan apakah ada fitur baru (impor saldo) dan siapa yang bisa mengisi saldo tanpa pemeriksaan kedua. Jawab hanya bila Q1 = opsi 2; pada opsi 1 saldo pertama adalah saldo lama.
1. Stock opname awal bulan pada item (rekomendasi) — sesuai kebiasaan hitung awal bulan. Ada dokumen hitung, penghitung, dan persetujuan. Snapshot opname perlu dibangun ulang untuk item. [Keputusan Anda 2026-11-13; opname README; Odoo dan ERPNext: saldo awal lewat penghitungan, `count.service.ts:44-71`]
2. Muat sekali dari saldo lama lewat SKU, dengan simulasi dulu — skrip satu kali, bukan fitur. Butuh peta SKU lengkap. [SAP migration cockpit mendukung simulasi sebelum muat]
3. Impor CSV saldo awal per gudang — impor CSV stok sudah dihapus karena mengatur saldo tanpa pemeriksaan kedua; membuat ulang membuka celah yang sama. [commit `79ae8a3cc`; opname README → Problem and impact; Business Central: jurnal item positif]

## Ready

Not Ready. The Definition of Ready does not hold: Q1–Q5 are open, and C1–C5, C7–C13 are not Clear.

## Open questions

- Q1 transition model — owner: user, blocks: scope, slice order, AC26, AB7.
- Q2 location — owner: user, blocks: folders, permission keys (L243), menu, C2, C7.
- Q3 buyable FG item rule — owner: user, blocks: BR2, BR3, BR12, BR16, AC27.
- Q4 scope split — owner: user, blocks: C3, C9, plan tasks.
- Q5 first balance — owner: user, blocks: AB9. Needs an answer only if Q1 is option 2.
- Production counts (stock rows, movements, pairs with stock, RM in FG Warehouses, outlet stock rows) — owner: user, blocks: C10. Development data cannot answer them.
- The 40 RM balances in FG Warehouses (2026-07 to 2026-09) — owner: user, blocks: the type rule of BR12 and the opening state under Q1 options 1 and 3. Is it a data error or a real practice?

## Open questions for ARC

- D3: one `item_stocks` table, or `item_id` on `fg_stocks` and `rm_stocks`. Q1 option 1 keeps the old tables until the last slice.
- D11: `entity_id` in `stock_movements`, `stock_condition_documents`, and `stock_opname_items` has no FK (`schema.prisma:1437-1522`, `:3719-3739`). Rewrite it, keep the old ids, or map by SKU.
- Row structure: one row per item, location, condition, and month (BR1, BR7), or a running balance per ledger entry. The exact-month rule is a business rule; the structure is not.
- FK from the stock rows to `items`: `Restrict`, not `Cascade` (BR19). Today both stock tables cascade (`schema.prisma:1405`, `:1427`).
- The ledger locks the item parent row `FOR UPDATE` at lock level 3 (`stock-ledger.ts:55-67`, `TABLES` `:48-51`). Define the lock on `items`, and check each other writer of `items` (L346).
- Quantity type: `fg_stocks.qty` is `Int` and `rm_stocks.qty` is `Decimal(18,2)`. Port the CHECKs and the FG 32-bit guard (`stock-ledger.ts:135-143`) per item type, and for Q3.
- `MovementEntityType` (FG, RM) and the exactly-one-of CHECK on `stock_transfer_items`: their fate when the key is `item_id`.
- The map from item to old record when the SKU differs: 8 collisions, 77 pairs, and the 40 RM rows in FG Warehouses.
- The retention job of `items` (D11 in the item README) must skip an item with stock history (BR19).
- The carry job passes (`PASSES`, `carry.service.ts:17-18`) for items, and the system "Dalam Perjalanan" rows.
- Test fixtures: 85 API test files create stock rows by `fg_id` or `rm_id`.
- Permission keys for item stock, after Q2, with their RBAC levels (L243).
