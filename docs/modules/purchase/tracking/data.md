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
- For active POs, flag follow-up for overdue arrival, a production blocker or excess shipped quantity. Show a missing ETA separately. History shows recorded facts and the quantity discrepancy.
- Keep the unit on each quantity. Scope first, then group totals by unit. Index the PO history and shipment list access paths and use stable paging.
