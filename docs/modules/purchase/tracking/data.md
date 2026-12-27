# Purchase Order Tracking Data

Status: implemented. [Approved plan](../../../plans/2026-11-18-purchase-order-tracking.md).

## Relations

```mermaid
erDiagram
  PurchaseOrder ||--o{ PurchaseOrderItem : contains
  PurchaseOrder ||--o{ PurchaseTrackingShipment : ships
  PurchaseOrder ||--o{ PurchaseTrackingChange : audits
  PurchaseOrderItem ||--o| PurchaseTrackingProduction : tracks
  PurchaseTrackingShipment ||--|{ PurchaseTrackingShipmentItem : allocates
  PurchaseOrderItem ||--o{ PurchaseTrackingShipmentItem : references
```

## Ownership and records

| Record | Owns | Invariants |
| --- | --- | --- |
| PO and PO Item | Supplier, category, lifecycle status, payment state, item snapshot, unit and ordered quantity | Read existing records. Net ordered quantity equals ordered quantity minus cancelled quantity. |
| `PurchaseTrackingProduction` | One production record per PO Item, stage, dates and blocker note | Unique PO Item foreign key. Store calendar dates and a revision. Record the last update from the committed change. |
| `PurchaseTrackingShipment` | One physical shipment for one PO, transport method, reference, shipping confirmation date, ETA and actual arrival | Keep a unique slug and a revision. A shipping confirmation date marks the shipment as shipped. Treat an optional reference as descriptive. |
| `PurchaseTrackingShipmentItem` | One PO Item and its shipped or planned quantity in a shipment | One item entry per shipment. Require positive decimal quantity. Use composite foreign keys to keep both references within the same PO. |
| `PurchaseTrackingChange` | Append-only mutation journal and command replay result | Write one row per command. Store the target, operation, audit identity, time, reason, before and after values. Scope the unique command key to the PO and effective actor. Hash the action, target and normalized body. |

Foreign keys restrict deletion of referenced PO data. Retain current tracking records and their changes. A shipment line-set correction may replace its current allocation rows after recording the previous allocation set in the same transaction. Preserve shipment identity and the before and after values. The first release provides no purge or delete workflow.

## Read calculations

- Use decimal arithmetic with the PO Item unit. Sum only confirmed shipment allocations when calculating shipped quantities. An unconfirmed shipment contributes zero.
- Calculate remaining to ship as the positive difference between net ordered and confirmed shipped quantities. Calculate excess as the positive difference in the other direction.
- For an active PO without a shipment record, show zero shipped and the net ordered quantity remaining. For a history PO without a shipment record, mark shipment quantities unavailable. Show available production, PO and receipt facts.
- Use supplier coverage for physically received quantity and the remaining supplier obligation. Read the existing coverage path for corrections, reversals and settled missing quantities.
- Display payment state from the PO. Use calendar days in Asia/Jakarta for overdue, with `jakartaDay` from `purchase/internal/purchase-order.shared.ts:749`.
- For active POs, flag follow-up for overdue arrival or a production blocker. Show a missing ETA separately. History shows recorded facts and the quantity flags of [lot-inspection](../../qc/lot-inspection/README.md) (BR28–BR31).
- Keep the unit on each quantity. Scope first, then group totals by unit. Index the PO history and shipment list access paths and use stable paging.

## Change 2026-12-14 (implemented: production batches)

Plan: [2026-12-14-purchase-production-batch](../../../plans/2026-12-14-purchase-production-batch.md) (PB-BR1 to PB-BR12).

### Approach

| Option | Cost | Risk | Reversible |
| --- | --- | --- | --- |
| A. Add a batch table. The production row stays as the item level summary, written by the service in the same transaction. | One table, one data migration, no change for the 16 readers of production | The summary and the batches can drift: one writer (the batch command) and a test keep them equal | Yes: drop the table, the summary row stays valid |
| B. Replace the production row by batches and derive the item level everywhere. | Every reader changes (lists, timeline, payment start) | High: 16 consumers and the production DB | No |

Recommendation: A. The first slice then changes only the writers and the shipment gate.

### Records

| Record | Owns | Invariants |
| --- | --- | --- |
| `PurchaseTrackingProductionBatch` (`purchase_tracking_production_batches`) | One slice of one PO Item: `batch_no`, `quantity`, `stage`, `production_days`, planned and actual start and finish, `check_required`, `blocker_note`, `revision`, audit fields, a unique `slug` | Unique `[po_item_id, batch_no]`. CHECK `quantity > 0`, `revision >= 1`, days between 1 and 999, the planned and actual dates coherent, and `planned_finish_date = planned_start_date + production_days` when days are set (same rules as `purchase_tracking_productions`, migration `20261120130000_purchase_order_tracking`). Composite FK `[po_item_id, po_id]` to the PO Item, `ON DELETE RESTRICT`. |
| `PurchaseTrackingProduction` (summary) | Item level view: start = earliest batch start, planned finish = latest batch ETA, actual finish = latest batch ATA only when the finished quantity equals the net quantity, stage derived, `check_required` = any batch, `revision` bumped on each batch command | Written only inside the batch command transaction. A PO Item without a batch keeps its row (legacy rows get batch 1 by the migration). |

The sum of `quantity` of the batches of one PO Item is at most the net ordered quantity (ordered minus cancelled) at every batch write. A trigger on the batch table enforces it (D13); the service checks it first under the PO row lock to return a field message (D11 to D14). A PO amendment that lowers the net quantity below the sum changes no batch (the trigger runs only on batch writes); the next batch write of that item is refused until the sum fits (PB-AC13). The shipment cap (finished quantity) is checked in the service under the PO row lock, like BR31 today.

### Migration (PB-BR6)

One migration, `migrate deploy` only (never a reset). Steps: create the table, its constraints, and the trigger; insert one batch 1 for each row of `purchase_tracking_productions` whose PO Item has a net ordered quantity above 0, with `quantity` = that net quantity, and copy stage, days, dates, `check_required`, `blocker_note`, and `revision` (a row whose net quantity is 0 gets no batch; `INSERT ... SELECT ... WHERE NOT EXISTS` makes a second run add nothing); the production row stays. The change journal CHECKs (`target`, `operation`) are extended in the same migration. The test `apps/api/src/test/migration/purchase-production-batches.migration.test.ts` checks the row counts, a copied sample row, a zero net row, a second run, and the trigger. Before the design adds a CHECK, grep the migrations for CHECKs on the columns (L261).

### Read calculations (delta)

- `finished_qty` of an item = the sum of `quantity` of batches with an actual finish. `shippable_qty` (BR31) becomes the BR31 room minus the quantity not finished yet, `max(0, net - finished_qty)`, never below 0 (PB-BR3). A QC shortage follow-up keeps working: with every batch finished nothing is held back. The web eligibility of `Kirim` reads `shippable_qty` above 0.
- Item status (PB-BR5): `Selesai` when `finished_qty` = net quantity; an open batch drives late or nearest; all batches finished with `unallocated_qty` above 0 leaves the item without an ATA, so BR21 (date based, on the latest ETA) decides the status; the card shows the unallocated quantity. The item ETA is the latest batch ETA; the item ATA is the latest batch ATA, set only when `finished_qty` = net quantity.
- `unallocated_qty` = net ordered quantity minus the sum of batch quantities.

## Change 2026-12-27 (PU4 tracking-simplify; planned (docs/plans/2026-12-28-purchase-tracking-delivery.md))

Design: [tracking-simplify data.md](../tracking-simplify/data.md). Changed items of this file:

| Item | Change | Status |
|---|---|---|
| New record `PurchaseTrackingPoEta` (`purchase_tracking_po_etas`) | One row per PO: first ETA (frozen) and latest PO ETA, with a version. Backfilled from `AMENDED` rows. | planned (docs/plans/2026-12-28-purchase-tracking-delivery.md) |
| `PurchaseTrackingChange` | Target CHECK adds `PO_ETA`. | planned (docs/plans/2026-12-28-purchase-tracking-delivery.md) |
| `PurchaseTrackingShipment.reference` | Trigram index for the PO list search. | planned (docs/plans/2026-12-28-purchase-tracking-delivery.md) |
| Read calculations | Tracking status, indicators, latest ETA (earliest of the open shipment ETAs and the latest PO ETA while Belum dikirim > 0), and QC quantities, all derived on read. The follow-up flag `OVERDUE_ARRIVAL` keeps its meaning; the new `OVERDUE` indicator uses the latest ETA. | planned (docs/plans/2026-12-28-purchase-tracking-delivery.md) |
