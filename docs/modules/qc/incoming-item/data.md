# QC Incoming item names — Data

## Model

```mermaid
erDiagram
    QCIncoming ||--o{ QCIncomingItem : contains
    PurchaseOrderItem ||--o{ QCIncomingItem : supplies
    RawMaterial ||--o{ PurchaseOrderItem : identifies
    QCIncomingItem ||--o{ QCLot : splits
```

## Models

| Existing model | Data and constraints | Status |
|---|---|---|
| `QCIncoming` | Slug identifies the row. The number labels its link and popover. The status and PO support list filters. | implemented |
| `QCIncomingItem` | Unique Incoming and PO item pair. The composite PO item relation includes PO and RM. | implemented |
| `PurchaseOrderItem` | The name snapshot supplies the display name. | implemented |
| `RawMaterial` | The related name supplies the fallback for an empty snapshot. | implemented |
| `QCLot` | Existing quantities and counts only. A lot never adds another name. | implemented |

## Data rules

- Planned read (BR1, BR5): use the Incoming items already selected for the current page. Select the two name sources through the PO item.
- Order items by `created_at` then `id` ascending, like the detail. Use the same snapshot fallback as detail.
- Retain separate items with equal display names. Exclude other items on the PO, even when the PO has several arrivals.
- Keep the full ordered names for the popover. Its count uses the array length. The page total still counts Incoming records.
- Preserve the existing header, balance and coverage sources in `incoming-read.shared.ts`. Use nested selection without per-row queries.
- There is no new table, column, index, data invariant, persisted display state or migration.

## Delete strategy (D11)

This read creates and deletes no records. Keep the existing Incoming history, PO references, lot correction rules and RM soft deletion.
Use the saved name even if the master name changes. No cleanup or retention job changes.
