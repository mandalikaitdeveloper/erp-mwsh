# Item stock live balance

Status: implemented on branch `feature/live-stock` (records 2026-12-01; QA pending). Ready on 2026-12-01 (SA). Designed on 2026-12-01 (ARC): [ui](ui.md), [data](data.md), [api](api.md), [flow](flow.md), [ADR 0023](../../../architecture/0023-live-stock-quantity-model.md). DESIGN review APPROVED on 2026-12-01 (round 3, `879cc6adc`). Plan: [2026-12-01-item-stock-live](../../../plans/2026-12-01-item-stock-live.md), approved by the user in the start bundle on 2026-12-01.
Owner modules: backend `apps/api/src/modules/application/warehouse/stock/` (planned; was `.../warehouse/item-stock/`) and `apps/api/src/lib/item-stock-ledger.ts`, contract `packages/shared/src/warehouse/stock/` (planned; was `.../warehouse/item-stock/`), frontend `apps/web/src/features/warehouse/stock/` (planned; was `.../warehouse/item-stock/`).
Base path: `/api/app/warehouse/stock` (planned; was `/api/app/warehouse/item-stock`, "unchanged" by this change). Changed on 2026-12-08 by the stock module refactor ([plan](../../../plans/2026-12-08-stock-module-refactor.md)): read `item-stock` in a path of this folder as `stock`.
Plans: none yet. Branch `feature/live-stock`. GitHub milestone #56.
Parent: [item stock](../item-stock/README.md). This change replaces the month model of item stock (item stock BR1, BR6, BR7, BR14, BR20, BR44). `feature-design` writes the delta into the parent docs.
Neighbors: [stock opname](../stock-opname/README.md), [transfer](../transfer/README.md), ADR 0009 (in-transit Warehouse).

## Purpose

Item stock keeps one balance row per item, Warehouse, condition, and month. The user does not need a stock number per month to run the Warehouse. The user needs one clear live number. This change keeps one live balance per item, Warehouse, and condition. The movement ledger keeps the history, and the stock opname documents keep the count history.

## Problem and impact

- **Problem.** The month key makes the live stock unclear. A month without a row reads 0 and shows "Belum SO bulan ini" (item stock BR7). A posting in a past month moves every later month (item stock BR6). The planned in-transit stock needs a daily carry job only to write its month row (ADR 0009, `carry.service.ts:6-7`). Later modules (production, production planning, transfer, QC) need a stock number that separates the physical stock from the stock that is already promised.
- **Who has it.** Warehouse staff and heads (adjust, count, transfer), Inventory Control, planners, and the later production and QC users.
- **Outcome.** Each item has one live balance per Warehouse and condition. The stock screens show that balance with no month choice. A past month is read from the ledger: Ringkasan is a stock movement report for a month range, and the Kartu Stok shows the movements of one item with the running balance. The model of the stock quantities (on hand, reserved, available) is fixed in an ADR, so the later modules use one rule.
- **Success signal.** An adjust changes the live balance at once, and the Daftar, the Detail Gudang tab, and the Saldo Akhir of the current month in Ringkasan show the same number. In Ringkasan, Saldo Awal + Masuk − Keluar = Saldo Akhir for every row. A past range does not change when a later posting happens. The last running balance of the Kartu Stok equals the Daftar.
- **Non-goals.**
  - The old FG and RM stock (`fg_stocks`, `rm_stocks`, `stock_movements`), its ledger, screens, opname, carry job, and readers. They stay unchanged (user, round 1, Q1).
  - A reserved quantity column and a reserve or release flow. The ADR fixes the model now; the column comes with the first reserving flow (user, round 1, Q3).
  - Stock opname on items (S7c). It stays a separate slice after this change, and it uses the live model (user, round 2, Q8).
  - Back-dated postings (user, round 1, Q4).
  - Stock valuation or cost.
  - Outlet stock (item stock follow-up 1).
  - Removing the old menu entries "Stok FG", "Summary Stok FG", "Stok RM", and "Summary Stok RM". The user plans to deprecate and remove them later (user, 2026-12-01: "nantinya untuk menu lama ini akan kita hilangkan dan deprecated"). They stay unchanged here (BR14).
  - Organization or tenant isolation (`AGENTS.md` → Open decisions).
- **Affected modules and data.** `warehouse/item-stock` (storage, ledger, reads, adjust, reports, the new Kartu Stok read), `lib/item-stock-ledger.ts`, the `@erp/shared` item stock contract, the web item stock screens and the Detail Gudang tab "Stok". The planned S7b (reject), S7c (transfer, opname), and S7d (import "Saldo Awal") requirements change in the parent README. Data: `item_stock_balances`, `item_stock_movements` on staging only. Item stock is not in production (item stock BR22).

### Weak points of the request

1. **Two stocks exist.** The old FG and RM stock is in production. It has 19 `postStockEntries` call sites, the Forecast, QC, outlet, and integration readers, and 85 API test files (item stock README → Codebase findings). Item stock replaces it when each module moves to items. A change to the old stock is work that the item master removes later. The user chose item stock only (round 1, Q1). [Certain]
2. **Reserved has no consumer yet.** No production order exists (`docs/product-context.md` → Target domains). The transfer chose "no reservation" (`docs/modules/warehouse/transfer/README.md:287`). A reserved column with no writer is a speculative feature. The user chose the ADR now and the column later (round 1, Q3). [Certain]
3. **"SO as the opening stock of each month" changes its meaning.** With a live balance, an opname posts the difference (counted minus system). After the posting, the live balance equals the count. The opname document keeps the cut-off: the system quantity at "Mulai hitung", the count, and the difference (`count.service.ts:45-69`, `decision.service.ts:40-64`). Item stock has no opname yet (S7c). [Certain]
4. **Back-dated postings conflict with a ledger history.** A movement dated in the past changes the past balance after the fact. ERPNext repairs this with a repost of later entries. The user chose the posting time only (round 1, Q4). [Likely]
5. **The staging history before the migration is approximate.** In the month model, a back-dated adjust stored the `qty_after` of its own month, and the later months moved too. A ledger read of a past month can then differ from the old month row. Item stock is on staging only, with QA data. [Likely] (ASSUMPTION A1)

## Codebase findings

Discovery on `feature/live-stock` at `1b53ef7c9` (staging), 2026-12-01. No CodeGraph index in this worktree; files read directly.

### Exists (before this change)

The rows below record the code at discovery (`1b53ef7c9`, before this change). They are history, not the current design.
After the change (`feature/live-stock`, records 2026-12-01): `item_stock_balances` holds one live row per item, Warehouse, and
condition with no `period_month` (migration `20261201110538_item_stock_live`); `item_stock_movements` has no `period_month`
and `created_at` defaults to `clock_timestamp()`; `postItemStockEntries` updates the live row; Daftar and the tab read the
live rows; Ringkasan and the Kartu Stok read the ledger in one read-only RepeatableRead transaction; the adjust body has no
month. The current design is in [data.md](data.md), [api.md](api.md), and [flow.md](flow.md).


- `ItemStockBalance` (`item_stock_balances`): `item_id`, `item_type`, `warehouse_id`, `stock_condition`, `period_month`, `qty Decimal(18,2)`. Unique `(item_id, warehouse_id, stock_condition, period_month)`. Indexes `(period_month, item_id)`, `(warehouse_id, period_month)`. FK to `items` and `warehouses` with `Restrict` (`apps/api/prisma/schema.prisma:3938-3956`).
- `ItemStockMovement` (`item_stock_movements`): `period_month`, `movement_type`, `qty`, `qty_before`, `qty_after`, `reason`, `actor`, `posting_group_id`, idempotency columns, `created_at`. Indexes `(item_id, created_at)`, `(warehouse_id, created_at)`, `(created_at)` (`schema.prisma:3961-3990`). Migration `20261130215634_item_stock_s7a`.
- `postItemStockEntries` copies the old algorithm: it opens a month at the latest earlier balance and moves every later month by the same delta (`apps/api/src/lib/item-stock-ledger.ts:5-8`, `:274-294`). It is the only writer of the two tables (`item-stock-writer.arch.test.ts`).
- Reads by exact month: Daftar list, last balance ("Belum SO bulan ini"), and the Ringkasan month range (`warehouse/item-stock/stock/stock-read.shared.ts:44`, `:151-163`, `:215-226`).
- Adjust takes `period_month` in a strict body and allows the current month and the 6 months before it (`packages/shared/src/warehouse/item-stock/stock/stock.schema.ts:21`, `:95-103`; `stock-write.shared.ts:39-42`). `validate(...)` answers 422 by default (`apps/api/src/lib/validator.ts:10`).
- The response holds `last_balance` for "Belum SO bulan ini" and the `period_month` of the view (`stock.schema.ts` → `ResponseItemStockItemSchema`, `ResponseItemStockSchema`).
- Month pickers on the web: `stock-daftar.tsx:92`, `stock-ringkasan.tsx:26`, `:50`, `stock-adjust-form.tsx:14`, `item-stock/tab/components/tab-section.tsx:64-71`.
- "Tersedia" is computed on read: GOOD at Warehouses other than the QC Warehouse (item stock BR10; `stock-read.shared.ts:217`).
- No reserved, committed, or allocated stock exists. The only allocation counter is per QC lot (`QCLot.allocated_good_qty`, `schema.prisma:3206`).
- In-transit stock is a system Warehouse with `stock_role` `IN_TRANSIT` (ADR 0009).
- The old opname freezes the Warehouse at "Mulai hitung" (`stock-ledger.ts:187-207`), snapshots `system_qty` (`count.service.ts:45-69`), and posts the difference after approval (`decision.service.ts:40-64`).
- The month key came from the spec of 2026-07-20, to answer "what was the stock in May" (`docs/superpowers/specs/2026-07-20-fg-rm-stock-monthly-history-design.md:9-19`). The exact-month read came from the user decision of 2026-11-13 (`docs/modules/inventory/rm-stock/README.md:10-14`).

### Affected

- Item stock storage, ledger, reads, adjust, reports, and their tests (S7a, status `qa`).
- The planned S7b, S7c, S7d rows of the parent README: the reject back-date (item stock BR14 window), the carry job of S7c (item stock BR11), the import month fixed at the preview (item stock BR44, AC77).

### Not found

- No production data for item stock (item stock BR22).
- No other branch works on item stock now (`git branch -r`, 2026-12-01: only `feature/item-master`).
- No ADR for the stock quantity model.

### Practice

The research read the official docs where it could. SAP pages answered 403 or 404; SAP claims are [Likely].

- Practice: Odoo keeps one `stock.quant` per product and location with `quantity` and `reserved_quantity`; `available_quantity = quantity - reserved_quantity`. Source: <https://raw.githubusercontent.com/odoo/odoo/17.0/addons/stock/models/stock_quant.py>. [Certain]
- Practice: Odoo computes the stock at a past date from the current quant and the done moves after that date. No period balance table exists. Source: <https://raw.githubusercontent.com/odoo/odoo/17.0/addons/stock/models/product.py>. [Certain]
- Practice: ERPNext keeps one `Bin` per item and warehouse, updated by every stock transaction; the Stock Ledger Entry is the history. Source: <https://docs.frappe.io/erpnext/item-dashboard-stock-does-not-match-the-stock-ledger-or-stock-balance-report>. [Certain]
- Practice: ERPNext computes the Stock Balance report as opening plus in minus out from the ledger. "Closing Stock Balance" stores the opening only to make the report faster. Sources: <https://docs.frappe.io/erpnext/closing-stock-balance>, <https://docs.frappe.io/erpnext/stock-closing-entry>. [Certain]
- Practice: Dynamics 365 shows `Available physical = Physical inventory - Physical reserved`. Source: <https://learn.microsoft.com/en-us/dynamics365/supply-chain/inventory/inventory-on-hand-list>. [Certain]
- Practice: ERPNext reserves stock from a Sales Order, a Pick List, or a Work Order; reserved stock cannot be used by other transactions. Source: <https://docs.frappe.io/erpnext/user/manual/en/stock-reservation>. [Certain]
- Practice: Dynamics 365 inventory status "blocking" counts as physical stock but cannot be used for production, sales, or transfer. Source: <https://learn.microsoft.com/en-us/dynamics365/supply-chain/inventory/inventory-statuses>. [Certain]
- Practice: SAP S/4HANA computes the unrestricted stock from the material documents (`MATDOC`) on the fly; the stock types are unrestricted use, quality inspection, and blocked. Sources: <https://learning.sap.com/courses/inventory-management-and-physical-inventory-in-sap-s-4hana/performing-transfer-postings>, <https://cloud.tencent.com/developer/article/1075986>. [Likely]
- Practice: Odoo, ERPNext, and Dynamics 365 hold in-transit stock in a transit location or warehouse. Sources: <https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/inventory/warehouses_storage/replenishment/resupply_warehouses.html>, <https://docs.frappe.io/erpnext/how-to-manage-material-transfers-and-goods-in-transit>, <https://learn.microsoft.com/en-us/training/modules/configure-inventory-management-dyn365-supply-chain-mgmt/transfer-orders>. [Certain]
- Practice: a physical count stores the book quantity at count time and posts the difference as an adjustment. Sources: Odoo <https://www.odoo.com/documentation/17.0/applications/inventory_and_mrp/inventory/warehouses_storage/inventory_management/count_products.html>, ERPNext <https://docs.frappe.io/erpnext/user/manual/en/stock-reconciliation>. [Certain]
- Practice: PSAK 202 (formerly PSAK 14) follows IAS 2. IAS 2 sets the cost and the disclosure per period; it does not require a quantity balance per period. Sources: <https://www.ifrs.org/issued-standards/list-of-standards/ias-2-inventories/>, <https://web.iaiglobal.or.id/assets/files/file_publikasi/Komparasi%20Perubahan%20Penomoran%20PSAK%20ISAK%20SAK%20Indonesia_FINAL.pdf>. [Likely]
- Practice: PostgreSQL `SELECT ... FOR UPDATE` blocks other writers of the row until the transaction ends; take locks in a consistent order to avoid deadlocks. Source: <https://www.postgresql.org/docs/current/explicit-locking.html>. [Certain]

### Recommendation

Keep one live balance row per item, Warehouse, and condition, written in the same transaction as its movement. Read a past balance from the movement `qty_after`. Fix the quantity model in an ADR now, and add the reserved column with its first writer. This matches Odoo, ERPNext, and Dynamics 365, and it removes the month opening, the later-month propagation, and the planned carry job.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | Item stock keeps one live balance per item, Warehouse, and condition. The balance has no month key. | user, round 1, Q1; Odoo `stock.quant`, ERPNext `Bin` | DB unique key | implemented |
| BR2 | Every item stock change is one posting through the item ledger: a signed delta and one movement row with qty before, qty after, reason, actor, and posting time. The balance row and the movement are written in one transaction. No writer sets a balance directly. | item stock BR4; `item-stock-ledger.ts:5-8` | service | implemented |
| BR3 | A posting never makes a balance negative. | item stock BR5 | service + CHECK | implemented |
| BR4 | The time of a movement is the posting time on the server. A request cannot choose a month or a date. | user, round 1, Q4 | contract + service | implemented |
| BR5 | The Daftar of both item stock screens and the tab "Stok" of Detail Gudang show the live balance. They have no month picker. The text "Belum SO bulan ini" and the last balance are removed. | user, round 2, Q7 | API + UI | implemented |
| BR6 | The balance at a past point in time is the sum of the signed movements of the key before that point. A key with no movement before that point reads 0. Month boundaries use Asia/Jakarta. | user, round 1, Q2; Odoo `product.py`; ERPNext Stock Balance | read | implemented |
| BR7 | Ringkasan is a stock movement report for a month range of at most 12 months. One row per item: "Saldo Awal", "Masuk", "Keluar", "Saldo Akhir", and "Tersedia". "Saldo Awal" is the balance at the start of the first month (BR6). "Saldo Akhir" is the balance at the end of the last month; the current month uses the live balance. Each row holds Saldo Awal + Masuk − Keluar = Saldo Akhir. | user, round 3, Q6; ERPNext Stock Balance; SAP MB5B | read | implemented |
| BR8 | The migration sets each live balance to the balance row of the latest month of its item, Warehouse, and condition. Every movement stays. The migration stops when a live balance differs from the sum of the signed movements of its key. | user, round 2, Q5 | migration | implemented |
| BR9 | The stock quantity model is fixed in an ADR: on hand is the balance per condition; reserved is the quantity promised to a document; available is the GOOD on hand at a STANDARD Warehouse minus reserved. HOLD, REJECT, the QC Warehouse, and the in-transit Warehouse are not available. | user, round 1, Q3; Odoo, Dynamics 365, ERPNext | ADR | implemented |
| BR10 | The reserved column and the reserve and release flow come with the first reserving flow (item transfer or production). Until then, reserved is 0 and available is the GOOD on hand of BR9. | user, round 1, Q3; transfer README:287 | ADR | implemented |
| BR11 | The stock opname on items (S7c) uses the live model: it freezes the Warehouse at "Mulai hitung", stores the system quantity and the time of the cut-off, posts the difference after approval as a movement that names the opname document, and keeps the document as the count history. It needs no month opening and no carry job. | user, round 2, Q8 and Q6; opname README; `count.service.ts:45-69`; ISA 501 A5, A8, A11 (<https://www.frc.org.uk/docs/5853/html>) | S7c design | planned (S7c) |
| BR12 | The idempotency of a posting stays: the same key and payload return the first result; the same key with another payload is refused. | item stock BR9 | DB unique + service | carried |
| BR13 | The Daftar CSV and Print PDF export the live balance. The Ringkasan CSV and Print PDF export the movement report of BR7 for its range. The other report rules stay (item stock BR36). | item stock BR36; BR5, BR7 | report endpoints | implemented |
| BR14 | The old FG and RM stock, its ledger, screens, opname, carry job, and readers do not change. | user, round 1, Q1; item stock BR30 | design | decided |
| BR15 | In Ringkasan, "Masuk" is the sum of the positive movements in the range and "Keluar" the sum of the negative movements, over all conditions. A condition change of one posting (GOOD to REJECT) adds nothing to Masuk or Keluar, because the physical stock does not change. "Tersedia" is the available stock of BR9 at the end of the range. | user, round 3, Q6; item stock BR10 | read | implemented |
| BR16 | The Kartu Stok of an item shows its movements at one Warehouse and one condition in a date range, oldest first. Above the rows it shows "Saldo awal", the balance at the start of the range (BR6), on every page. Each movement row shows the posting time, the type, the reason, Masuk or Keluar, and the running balance (`qty_after`). It opens from a row of the Daftar. | user, round 3, Q7 (Kartu Stok); kartu stok practice (jurnal.id, ERPNext Stock Ledger) | API + UI | implemented |
| BR17 | The Kartu Stok list is paged, with the list window of ADR 0013. The date range defaults to the current month and is at most 12 months. | user, round 3, list mode; ASSUMPTION A4 | contract + UI | implemented |
| BR18 | The Kartu Stok needs the read key of the item type, like Daftar and Ringkasan, and covers every Warehouse. The Warehouse choice lists the live Warehouses that hold a balance row of the item. A Warehouse without such a row answers 404. | user, design D4; `docs/modules/warehouse/item-stock/api.md:17-19`; `docs/product-context.md` (Warehouse access scope does not cover stock monitoring) | route + service | implemented |
| BR19 | No period lock is built. The ADR states that a flow which needs a back-dated posting must first build a period lock ("stok dikunci sampai tanggal"), because a back-dated posting changes a reported month. | user, round 3, period lock; D365 inventory close; ERPNext "Stock Frozen Upto" | ADR | implemented |
| BR20 | The menu entries and page titles of the item stock screens become "Stok Finish Goods" and "Stok Raw Material", in the group "Gudang". Each screen shows the stock of all Warehouses. | user, 2026-12-01 (after Ready) | UI | implemented |
| BR21 | The filter row of Daftar and Ringkasan keeps the search box and the "Filter" button visible at every width. A month range picker has a fixed width; it never fills the row. The row follows the item list filter row. | user, 2026-12-01 (screenshot); `item-filter-row.tsx:12-31`; L388 | UI | implemented |

## Acceptance criteria

Draft. Each row names its rule.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR2 | Given RM item `FO-AAA` with GOOD 10 at `grm-prd`, when an adjust IN 5 posts, then the one balance row of `FO-AAA`, `grm-prd`, GOOD holds 15, and one movement has qty 5, qty before 10, qty after 15 | Adjust panel `/warehouse/item-stock/rm` | service test |
| AC2 | BR1 | Given no balance row for FG item `GOR-30` at `gfg-sby`, when an adjust IN 12 posts, then one balance row with 12 exists, and a second IN 3 updates the same row to 15 | Adjust panel `/warehouse/item-stock/fg` | service test |
| AC3 | BR3 | Given GOOD 12 for `GOR-30` at `gfg-sby`, when an adjust OUT 20 posts, then it is refused with `STOCK_INSUFFICIENT` "Saldo GOOD di gudang ini 12. Jumlah 20 melebihi saldo itu.", and the balance stays 12 | Adjust panel | service test |
| AC4 | BR4 | Given the adjust body with a field `period_month`, when it is sent, then the API answers 422 and nothing posts | N/A (API contract) | route test |
| AC5 | BR4 | Given the database time T1 read just before an adjust and T2 read just after it, when the adjust posts, then the movement `created_at` is at or after T1 and at or before T2, and no request field changes it | N/A (API contract) | service test |
| AC6 | BR5 | Given `FO-AAA` with GOOD 15 at `grm-prd`, when the Daftar opens, then it shows 15 with no month picker and no "Belum SO bulan ini" text | `/warehouse/item-stock/rm` Daftar | route + UI test |
| AC7 | BR5 | Given the same item, when the tab "Stok" of Detail Gudang `grm-prd` opens, then it shows 15 with no month picker | `/warehouse/grm-prd` tab Stok | route + UI test |
| AC8 | BR6, BR7 | Given movements of `FO-AAA` at `grm-prd` GOOD: IN 10 on 2026-10-15, OUT 4 on 2026-11-20, IN 6 on 2026-12-01, when the Ringkasan opens for 2026-11 to 2026-12 on 2026-12-01, then the row shows Saldo Awal 10, Masuk 6, Keluar 4, Saldo Akhir 12, Tersedia 12 | `/warehouse/item-stock/rm` Ringkasan | route test |
| AC9 | BR6, BR7 | Given the movements of AC8, when the Ringkasan opens for 2026-10 to 2026-11, then the row shows Saldo Awal 0, Masuk 10, Keluar 4, Saldo Akhir 6. When an OUT 2 posts on 2026-12-02, the same range still shows Saldo Akhir 6 | `/warehouse/item-stock/rm` Ringkasan | route test |
| AC10 | BR6, BR7 | Given a live RM item with no movement, when the Ringkasan opens for 2026-10 to 2026-11, then its row shows 0 in every column | Ringkasan | route test |
| AC11 | BR6 | Given an IN 5 posted on 2026-11-30 23:30 Asia/Jakarta (16:30 UTC), when the Ringkasan opens for 2026-11 to 2026-11, then the 5 is in Masuk; for 2026-12 to 2026-12 it is in Saldo Awal | Ringkasan | service test |
| AC12 | BR8 | Given staging rows for `FO-AAA`, `grm-prd`, GOOD: 2026-10 = 10 and 2026-11 = 6, and the movements IN 10 and OUT 4, when the migration runs, then one balance row with 6 remains and every movement stays | N/A (migration) | migration test |
| AC13 | BR8 | Given a latest month row of 6 and movements that sum to 7, when the migration runs, then it stops with an error that names the key and changes nothing | N/A (migration) | migration test |
| AC14 | BR9, BR10, BR15 | Given `FO-AAA` with GOOD 8 and REJECT 3 at `grm-prd` and no other stock, when the Ringkasan of the current month opens, then Saldo Akhir shows 11 and Tersedia shows 8 | Ringkasan | route test |
| AC15 | BR12 | Given an adjust that posted with key K, when the same body with key K is sent again, then the first result returns and the balance moves once. The same key with another qty answers 409 `IDEMPOTENCY_CONFLICT` | Adjust panel | service test |
| AC16 | BR13 | Given the Daftar with 3 items that match "GOR", when "CSV" is pressed, then the file holds the live balances of those 3 rows and no month value | `/warehouse/item-stock/fg` Daftar | route + UI test |
| AC17 | BR14 | Given the old FG and RM stock test suites, when they run after this change, then they pass with no change | N/A (old stock tests) | existing tests |
| AC18 | BR15 | Given FG item `GOR-30` with GOOD 10 at `gfg-sby` on 2026-12-01, when one posting moves 2 from GOOD to REJECT on 2026-12-02, then the Ringkasan of 2026-12 shows Saldo Awal 10, Masuk 0, Keluar 0, Saldo Akhir 10, Tersedia 8 | Ringkasan | service test |
| AC19 | BR16 | Given the movements of AC8, when the Kartu Stok of `FO-AAA` opens for `grm-prd`, GOOD, 2026-11-01 to 2026-12-31, then it shows Saldo awal 10, then a row of 2026-11-20 with Keluar 4 and Saldo 6, then a row of 2026-12-01 with Masuk 6 and Saldo 12 | Kartu Stok from the Daftar row | route + UI test |
| AC20 | BR16 | Given an item with no movement at `grm-prd`, when its Kartu Stok opens, then it shows Saldo awal 0 and the empty text of the design | Kartu Stok | UI test |
| AC21 | BR17 | Given 30 movements in the range, when the Kartu Stok opens, then page 1 shows Saldo awal and the 25 oldest movements, and page 2 shows Saldo awal and the last 5. A range of 13 months answers 422 | Kartu Stok | route test |
| AC22 | BR18 | Given FG item `GOR-30` with balance rows at `gfg-sby` and `gfg-cbb` only, and a user with `warehouse:item-stock:fg:read` and a Warehouse scope of `gfg-sby` only, when the Kartu Stok opens, then the Warehouse choice lists `gfg-cbb` and `gfg-sby`, and `gfg-cbb` loads. A request for `grm-prd` answers 404. A user without `fg:read` gets 403 | Kartu Stok | route test |
| AC23 | BR20 | Given a user with `warehouse:item-stock:fg:read`, when the sidebar group "Gudang" opens, then it shows "Stok Finish Goods", and the page `/warehouse/item-stock/fg` has the title "Stok Finish Goods". The RM screen shows "Stok Raw Material" | sidebar, `/warehouse/item-stock/{fg,rm}` | UI test |
| AC24 | BR21 | Given a window of 1280 px and of 390 px, when the Daftar and the Ringkasan open, then the search box shows its placeholder at full input width, the "Filter" button is visible, and no control runs past the card edge | `/warehouse/item-stock/{fg,rm}` | browser check (screenshot) |
| AC25 | BR7 | Given `FO-AAA` with GOOD 10 at `grm-prd` and the Ringkasan of the current month in progress, when an IN 5 commits between its statements, then the row shows either Saldo Awal 10, Masuk 0, Saldo Akhir 10 or Saldo Awal 10, Masuk 5, Saldo Akhir 15, never a mix | `/warehouse/item-stock/rm` Ringkasan | service test (held-lock race) |

QA scope: report needed: black box AC1–AC25, white box BR1–BR21. BR11 (S7c) and BR19 (ADR) have no example in this change. The plan checks them: T4 (no date field in any request schema) and T19 (the parent BR11 row and ADR 0023).

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Oversell race | 20 parallel OUT 1 adjusts on a GOOD balance of 5 | 5 succeed, 15 answer `STOCK_INSUFFICIENT`; the balance ends at 0 and never goes below 0 | BR3, D12–D14 | race test | implemented |
| AB2 | Double submit | The same adjust sent twice, or in parallel | One movement; the second gets the first result | BR12, S11 | service test | implemented |
| AB3 | Back-date attempt | The client sends `period_month` or a date in the adjust body | 422; nothing posts | BR4 | route test | implemented |
| AB4 | Cross-scope read | A user without the Warehouse scope reads the tab "Stok" of that Warehouse; a user without the read key of the type reads a Kartu Stok; an RM route asks for an FG item | tab: 404 as today; Kartu Stok: 403 without the key, 404 `STOCK_ITEM_NOT_FOUND` for the other type | item stock BR24, AB15; BR18; S09 | route test | implemented |
| AB5 | Unbounded read | The client asks the Kartu Stok or the Ringkasan for a range above 12 months, or a page size above 100 | 422; no query runs | BR7, BR17, S18 | route test | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D09 | Every read and the ledger stay set-based: a fixed statement count per request, no query per row | `flow.md` → Reads; parent D09 |
| D05 | Sort keys of Ringkasan stay the enum `sku`, `name`; the Kartu Stok has one fixed order `created_at, id` | no user value reaches SQL |
| D11 | Balances and movements are never deleted. The migration deletes the older month rows once, on staging data only | `data.md` → Delete strategy |
| D12–D14 | One live row per key under the unique key; the posting locks it `FOR UPDATE` after the Warehouse and item locks; a parallel first insert fails the unique key | `flow.md` → Ledger, Lock order |
| S11 | The adjust keeps its stored key; the request hash loses the month | parent BR9; `flow.md` → Adjust |
| S18 | Ranges at most 12 months, `take` at most 100, list window 10,000, report cap 50,000 | AB5; parent BR36 |
| H06 | Breaking contract change, one consumer in the same branch after the contract lock | `api.md` → Contract compatibility |
| S01 | No new permission key; the Kartu Stok uses the read key of the type | BR18 |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user request 2026-12-01; round 1 |
| C2 | Actors, permissions, scope | Clear | no new key; item stock keys and BR24 stay |
| C3 | Scope and non-goals | Clear | round 1 Q1, Q3; round 2 Q8 |
| C4 | Rules and examples | Clear | BR1–BR21 with AC1–AC25; round 3; after-Ready changes; DESIGN review r1 (AC25) |
| C5 | Data, lifecycle, delete strategy | Clear | BR1, BR8; item stock BR19, BR48 stay |
| C6 | States and transitions | N/A | no document state changes in this change |
| C7 | UX flow and list mode | Clear | round 2 Q7; round 3 (Kartu Stok paged); Daftar and Ringkasan stay paged (item stock BR33) |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB5; AC11, AC13, AC21 |
| C9 | Integrations and background work | N/A | no job in item stock; the S7c carry job is no longer needed (BR11) |
| C10 | Non-functional, privacy, compliance | Clear | ranges at most 12 months (AB5); PSAK 202 needs no quantity per period; ISA 501 count evidence in S7c (BR11) |
| C11 | Impact on modules and the contract | Clear | Codebase findings → Affected |
| C12 | Terminology | Clear | "Kartu Stok", "Saldo Awal", "Masuk", "Keluar", "Saldo Akhir" (user, round 3); "on hand" and "reserved" reach no screen in this change (BR10) |
| C13 | Completion signal | Clear | AC1–AC25 |

## Clarifications

### Session 2026-12-01

- Q1 Scope: which stock becomes live? → A: item stock only; the old FG and RM stock stays (user).
- Q2 History: how does a screen read the past stock? → A: compute it from the ledger (user).
- Q3 Stock quantities: when to build on hand, reserved, available? → A: ADR now, the reserved column later with its first consumer (user).
- Q4 Movement date: back-date the adjust? → A: always the posting time; the month choice of adjust is removed (user).
- Q5 Staging data: → A: take the balance of the latest month; movements stay (user).
- Q7 Daftar and tab "Stok": → A: remove the month picker; show the live balance (user).
- Q8 Item stock opname (S7c): → A: a separate slice after this change (user).
- Q6 Ringkasan and history (first ask): the user proposed the opname cut-off as the history and leaned to "two layers": Ringkasan from the ledger, and the opname documents as the cut-off history per Warehouse. The user asked for research on the business standard first.
- Research (2026-12-01): the ledger as the source and the count document as cut-off evidence match practice (ISA 501). The standard period report is a roll-forward (ERPNext Stock Balance, SAP MB5B), and a stock card shows the running balance (jurnal.id, ERPNext Stock Ledger). A period lock stops back-dated postings (D365 inventory close, ERPNext "Stock Frozen Upto").
- Q6 Ringkasan content: → A: a movement report for a month range: Saldo Awal, Masuk, Keluar, Saldo Akhir, Tersedia (user).
- Q9 Kartu Stok: → A: in this job (user).
- Q10 Period lock: → A: not now; the ADR states the rule for a later back-dated flow (user).
- Q11 Kartu Stok list mode: → A: paged (user).

### Session 2026-12-01, after Ready

- The user showed the S7a Daftar on staging: the month picker filled the filter row, the search shrank to its icon, and "Filter" was off screen. The user asked to fix it in this job → BR21, AC24, lesson L388. Cause: `MonthPicker` has `w-full` (`month-picker.tsx:50`), and `stock-daftar.tsx:92` and `stock-ringkasan.tsx:91` set no width.
- Q12 Menu labels: → A: "Stok Finish Goods" and "Stok Raw Material", the stock of all Warehouses (user) → BR20.
- Q13 Old menus "Stok FG", "Summary Stok FG", "Stok RM", "Summary Stok RM": → A: deprecated and removed later, not in this job (user).

### Session 2026-12-01, design (SA, `feature-design` step 2)

- D1 Kartu Stok as a page or a side panel? → A: its own page, `/warehouse/item-stock/{fg,rm}/$itemId/kartu-stok` (user).
- D2 How does the Daftar row open the Kartu Stok? → A: the SKU is a link; the row actions stay (user).
- D3 Does the tab "Stok" of Detail Gudang open the Kartu Stok? → A: yes, the SKU is a link for a user with the read key of the item type (user).
- D5 (ARC, technical): BR6 and BR8 read the history as the sum of the signed movements, not the last `qty_after`. A back-dated adjust of the month model stored the `qty_after` of its own month, so the last `qty_after` can differ from the latest balance on staging. The sum is the same for every new movement. No user-visible rule changes; ASSUMPTION A1 still holds.
- D4 (ARC, reopens BR18): the first BR18 restated item stock BR24 with the wrong scope. The item stock routes cover every Warehouse; only the tab uses the Warehouse scope (`item-stock/api.md:17-19`). Which rule does the Kartu Stok follow? → A: the same as Daftar: the read key of the type, every Warehouse (user). BR18, AC22, and AB4 changed. L360 already holds this rule.

- Records 2026-12-01 (ARC): the user decided that the Kondisi select of the Kartu Stok always offers GOOD, REJECT, and HOLD (the card response has no held flag; HOLD is written from S4). The rollout note of security I5: an adjust retry that crosses the deploy with a key stored under the old request hash answers 409 IDEMPOTENCY_CONFLICT; it never posts twice. The migration rehearsal on a clone of the staging database stays open for the QA sign-off (flow.md → Migration and rollout 2); the local development database had no item stock rows.
- ASSUMPTION A2: Ringkasan covers all conditions and all Warehouses of the screen, with the search only, as today → no Lokasi or Kondisi filter is added.
- ASSUMPTION A3: the Kartu Stok shows one Warehouse and one condition at a time; it opens with the first Warehouse of the item that has a balance and the condition GOOD.
- ASSUMPTION A4: the Kartu Stok date range defaults to the current month and is at most 12 months, like Ringkasan; it has no CSV or Print PDF in this change.
- ASSUMPTION A1: the staging history before the migration is QA data; a ledger read of a past month may differ from the old month row where a back-dated adjust posted → accepted; the start bundle shows it.

## Ready

Ready: 2026-12-01, user (Mikael, SA) — the Definition of Ready holds (`feature-discovery` step 7). The user accepted ASSUMPTION A1–A4. After Ready the user added BR20 and BR21 (Session 2026-12-01, after Ready).

### SA hand-off (2026-12-01)

- Output: this README and [ui.md](ui.md) (Screen flow, Screens, Screen design decisions, Elements, Permission matrix, list mode, URL state, States, Messages).
- Self-review (`feature-design` step 6 part A): PASS. ARC reopened BR18 later (D4). Every user answer of rounds 1–3, the after-Ready changes, and D1–D3 appears in the docs. Every BR has an AC, except BR11 (S7c) and BR19 (ADR), which the DESIGN review checks. Every AC with a rejection has a negative case (AC3, AC4, AC13, AC21, AC22). Every screen element names its data source. No permission matrix cell is empty. The Screen design decisions table comes before the Elements tables (L326).
- SA executor: claude:opus-5-5 (this session).
- Open for ARC:
  1. Fix the data names and endpoint paths that `ui.md` proposes (Ringkasan `opening_qty`, `in_qty`, `out_qty`, `closing_qty`, `available_qty`; the Kartu Stok `GET …/:itemId/card`).
  2. Decide how Ringkasan excludes a condition change (BR15): by `posting_group_id`, or by a movement kind.
  3. Decide the index for the as-of read (BR6) and the Kartu Stok paging (BR17), and whether `period_month` leaves `item_stock_movements`.
  4. Write the ADR of the stock quantity model (BR9, BR10, BR19), and the delta of the parent README rows BR1, BR6, BR7, BR11, BR14, BR20, BR36, BR44, AC77.
  5. Plan the guard of L388: the filter row rule in `frontend-ui`.

Next: ARC.

## Open questions

- Indonesian UI terms for on hand and reserved — owner: user, blocks: the first screen that shows reserved (not this change).
