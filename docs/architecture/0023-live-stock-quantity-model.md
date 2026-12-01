# 0023 Live stock balance and the stock quantity model

Status: Accepted (2026-12-01, start bundle of `docs/plans/2026-12-01-item-stock-live.md`; built on branch `feature/live-stock`).
Module docs: `docs/modules/warehouse/item-stock-live/`.

## Context

Item stock keeps one balance row per item, Warehouse, condition, and month
(`apps/api/prisma/schema.prisma` → `ItemStockBalance`, migration `20261130215634_item_stock_s7a`). A posting opens a
month at the latest earlier balance and moves every later month by the same delta
(`apps/api/src/lib/item-stock-ledger.ts:274-294`). Every read uses the rows of its exact month, and a month without a
row reads 0 with "Belum SO bulan ini" (`docs/modules/warehouse/item-stock/README.md` BR7). The month key came from the
need to answer "what was the stock in May" (`docs/superpowers/specs/2026-07-20-fg-rm-stock-monthly-history-design.md:9-19`)
and from the monthly count at the start of each month (user decision 2026-11-13).

The user wants one live stock number per item and location, the stock opname documents as the count history, and one
model for the stock that later modules (production, production planning, transfer, QC) can reserve
(`docs/modules/warehouse/item-stock-live/README.md` → Problem and impact).

Practice:

- Odoo keeps one `stock.quant` per product and location with `quantity` and `reserved_quantity`, and
  `available_quantity = quantity - reserved_quantity`. It computes a past stock from the current quant and the later
  moves (<https://raw.githubusercontent.com/odoo/odoo/17.0/addons/stock/models/stock_quant.py>,
  <https://raw.githubusercontent.com/odoo/odoo/17.0/addons/stock/models/product.py>).
- ERPNext keeps one `Bin` per item and warehouse, updated by every stock transaction. Its Stock Balance report is
  opening plus in minus out from the ledger. "Closing Stock Balance" stores the opening only to make the report faster
  (<https://docs.frappe.io/erpnext/closing-stock-balance>).
- Dynamics 365: `Available physical = Physical inventory - Physical reserved`. An inventory close blocks postings
  dated before the close (<https://learn.microsoft.com/en-us/dynamics365/supply-chain/inventory/inventory-on-hand-list>,
  <https://learn.microsoft.com/en-us/dynamics365/supply-chain/cost-management/inventory-close>).
- SAP S/4HANA computes the stock from the material documents; quality inspection and blocked are stock types, not
  usable stock (<https://learning.sap.com/courses/inventory-management-and-physical-inventory-in-sap-s-4hana/performing-transfer-postings>). [Likely]
- ISA 501 (SA 501 in Indonesia) accepts a perpetual record with counts during the year when the record is adjusted
  and the cut-off is clear (<https://www.frc.org.uk/docs/5853/html>, A9–A11).

## Decision

1. **Live balance.** Item stock keeps one balance row per item, Warehouse, and condition, with no month key. The row is
   the stored sum of the ledger of its key, written in the same transaction as each movement by the one writer
   `lib/item-stock-ledger.ts`.
2. **Ledger as history.** The movement table is the history. The balance of a key at time T is the sum of the signed
   movements with `created_at < T`. `created_at` is the posting time, set by the database with `clock_timestamp()` after
   the balance lock, so the order of `(created_at, id)` per key is the order of the postings.
3. **No back-dated posting, no period lock.** A request never sets the time of a movement. A past month therefore never
   changes after it ends. A flow that needs a back-dated posting must first build a period lock ("stok dikunci sampai
   tanggal") with a permission for exceptions and the activity log, as Dynamics 365 and ERPNext do.
4. **Quantity model.** These names hold for every stock read and write that moves to this model:
   - **On hand** (fisik): the balance per condition. Every condition counts: GOOD, HOLD, REJECT.
   - **Reserved** (dipesan): the quantity that a document has promised and not yet moved. It is a column of the
     balance row, `reserved_qty`, with `0 <= reserved_qty <= qty`, GOOD only. A reservation never moves stock.
   - **Available** (tersedia): GOOD on hand at a Warehouse with `stock_role = 'STANDARD'`, minus reserved. HOLD, REJECT,
     the QC Warehouse, and the in-transit Warehouse are never available.
   - A posting that takes stock out checks against available when the document did not reserve it, and against on hand
     when the document consumes its own reservation in the same transaction.
5. **Reserved comes with its first writer.** This change adds no reserved column. The first reserving flow (item
   transfer approval or a production order) adds `reserved_qty`, its CHECKs, its reserve and release postings, and their
   tests. Until then reserved is 0 and available is GOOD on hand at STANDARD Warehouses.
6. **Count history.** A stock opname on items (S7c) freezes the Warehouse at "Mulai hitung", stores the system quantity
   and the cut-off time, and posts the difference as movements that name the opname document. No month opening, no
   carry job.
7. **Snapshot.** No snapshot table now. When a report from the ledger becomes too slow, a monthly closing table may store
   the balance per key at the end of each month as a cache. The ledger stays the source; a cache row that differs from
   the ledger is rebuilt from it.
8. **Scope.** Item stock only. The old FG and RM stock (`fg_stocks`, `rm_stocks`, `stock_movements`) keeps its month
   model until each module moves to items.

## Consequences

- A posting locks one row per key instead of every later month row. The month-opening code and the later-month checks
  leave `item-stock-ledger.ts`.
- The screens lose the month picker. Ringkasan becomes a movement report (opening, in, out, closing, available), and a
  Kartu Stok shows the running balance of one key (module README BR7, BR16).
- A Ringkasan or a Kartu Stok of an old range sums more movements as the history grows. The snapshot of decision 7 is
  the planned answer. The plan measures it on the benchmark data (ADR 0014).
- L238 ("name what writes the balance row of a stock location in each new month") no longer applies to item stock.
- The S7b reject, the S7c transfer and opname, and the S7d import design their dates by decision 3.
- The two stock models live side by side until the last item slice: old stock by month, item stock live.

## Alternatives

- **Keep the month rows and add a live view.** Rejected: two sources of the same number, and the month opening stays.
- **Monthly snapshot as the source of history.** Rejected for now: a back-dated or late posting makes it wrong, and it
  needs a closing job. Kept as a cache option (decision 7).
- **Reserved column now.** Rejected by the user (module README Clarifications, round 1, Q3): no writer exists yet.
