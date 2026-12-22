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

- Implemented read (BR1, BR5): use the Incoming items already selected for the current page. Select the item slug alongside its PO item ID.
- Order items by `created_at` then `id` ascending, like the detail. Use the same snapshot fallback as detail.
- Retain separate items with equal display names. Exclude other items on the PO, even when the PO has several arrivals.
- Keep the full ordered names for the popover. Its count uses the array length. The page total still counts Incoming records.
- Preserve the existing header, balance and coverage sources in `incoming-read.shared.ts`. Keep the existing coverage query unchanged.
- There is no new table, column, index, data invariant, persisted display state or migration.

## Page cost (ADR 0026, L132)

Collect distinct PO item IDs from the authorized page. Reuse the ID extraction in `coverageFor` without changing detail reads.
Skip empty pages. Run one additional tagged Prisma query with a single bound text array using `ANY` on the PO item ID.
Join the RM for the fallback. Return each ID and its resolved name to the mapper. Never accept client IDs for this query.
Index names by PO item ID. Walk each ordered Incoming item once to pair its slug with its name. Never skip a missing mapping silently.
Avoid composite filters per PO item. Check the page, count and name query plans at take 500 with multiple items per Incoming.
Record query counts, timings and payload size. Compare to the original list read.

## Delete strategy (D11)

This read creates and deletes no records. Keep the existing Incoming history, PO references, lot correction rules and RM soft deletion.
Use the saved name even if the master name changes. No cleanup or retention job changes.
