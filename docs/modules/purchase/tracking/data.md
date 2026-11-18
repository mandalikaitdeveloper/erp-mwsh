# Purchase Order Tracking Data

Status: planned.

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
| PO and PO Item | Supplier, category, lifecycle status, payment state, item snapshot, unit and ordered quantity | Read existing records. Include cancelled quantity in the net ordered quantity. |
| `PurchaseTrackingProduction` | One production record per PO Item, stage, dates and blocker note | Unique PO Item foreign key. Store calendar dates and a revision. Record the last update from the committed change. |
| `PurchaseTrackingShipment` | One physical shipment for one PO, transport method, reference, shipping confirmation date, ETA and actual arrival | Keep a unique slug and a revision. A shipping confirmation date marks the shipment as shipped. Treat an optional reference as descriptive. |
| `PurchaseTrackingShipmentItem` | One PO Item and its shipped or planned quantity in a shipment | One item entry per shipment. Require positive decimal quantity. Use composite foreign keys to keep both references within the same PO. |
| `PurchaseTrackingChange` | Append-only mutation journal and command replay result | Record the PO, child reference, operation, actor, time, reason, before and after values, command key and request hash. Enforce one command key per PO. |

Foreign keys restrict deletion of referenced PO data. Retain current tracking records and their changes. A shipment line-set correction may replace its current allocation rows after recording the previous allocation set in the same transaction. Preserve shipment identity and the before and after values. The first release provides no purge or delete workflow.

## Read calculations

- Use decimal arithmetic with the PO Item unit. Sum only confirmed shipment allocations when calculating shipped quantities. An unconfirmed shipment contributes zero.
- Once shipment data is recorded, calculate remaining to ship as the positive difference between net ordered and confirmed shipped quantities. Calculate excess as the positive difference in the other direction.
- Keep unavailable shipment quantities explicit for legacy rows with no shipment facts. Show PO quantities and receipt coverage from their available sources.
- Use supplier coverage for physically received quantity and the remaining supplier obligation. Read the existing coverage path for corrections, reversals and settled missing quantities.
- Display payment state from the PO. Keep the selected ETA and actual arrival on the shipment. Use the ERP business calendar for overdue dates.
- Flag follow-up for an overdue shipment, a current production blocker or a net over-shipment. Show a missing ETA separately on the shipment.
- Keep the unit on each quantity. Scope first, then group totals by unit. Index the PO history and shipment list access paths and use stable paging.
