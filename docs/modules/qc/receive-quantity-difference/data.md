# QC receive with a quantity difference — Data

Status: planned. Delta on `notifications` ([notification data](../../notification/data.md)). No change to purchase receipts,
QC Incoming items, or QC lots.

## Model — delta

```mermaid
erDiagram
    PURCHASE_RECEIPT ||--o{ NOTIFICATION : "is caused by (QC_RECEIVE_DIFFERENCE)"
    PURCHASE_RECEIPT ||--o| QC_INCOMING : "receipt_id (unique)"
    QC_INCOMING ||--|{ QC_INCOMING_ITEM : "reference: sj_qty or allocated_qty"
    PURCHASE_RECEIPT ||--|{ PURCHASE_RECEIPT_ITEM : "qty per PO item"
```

| Prisma model (table) | Change | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `Notification` (`notifications`) | new column `receipt_id String?` (the type of `purchase_receipts.id`) | FK `receipt_id` → `purchase_receipts` `Restrict`; `@@unique([account_id, receipt_id])` | `@@index([receipt_id])` | planned |

The new source follows the count source (`count_id`): one row per account and source, and a replayed save writes nothing.

## Enums — delta

| Prisma enum | `@erp/shared` export | New value | Status |
|---|---|---|---|
| `NotificationType` | `NotificationType` in `packages/shared/src/enums.ts` | `QC_RECEIVE_DIFFERENCE` | planned |

The value goes in its own migration. PostgreSQL refuses a new enum value in the transaction that uses it (precedent
`20261216074707_qc_count_notification_type`).

## Constraints (migration SQL)

`notifications_source_check` (`apps/api/prisma/migrations/20261216074827_qc_lot_count/migration.sql:97-100`) is dropped and
added again with three branches. Each type has exactly its own source:

| `type` | `payment_id` | `count_id` | `receipt_id` |
|---|---|---|---|
| `PO_PAYMENT_RECORDED` | not null | null | null |
| `QC_COUNT_DIFFERENCE` | null | not null | null |
| `QC_RECEIVE_DIFFERENCE` | null | null | not null |

Old rows have `receipt_id` null, so they pass the new check.

## Read

The difference is derived when the list is read. It is not stored. A receipt is a posted record (S13), and an Incoming
has at most one receipt (`qc_incomings.receipt_id` unique), so the derived rows never change.

- Reference per Incoming item: `sj_qty` when the Incoming has a shipment, else `allocated_qty` (BR1, as the receive).
- Received per Incoming item: the sum of `purchase_receipt_items.qty` of the receipt for its `po_item_id`.
- A differing item: received ≠ reference. An item with reference > 0 and no receipt item is absent (BR8).
- Item name and unit: as the count difference (`apps/api/src/modules/application/me/notification/notification.service.ts:57-63`).

One `findMany` with a nested select reads the page (no N+1, D09).

## Delete strategy (D11)

Unchanged: notifications are never deleted by the product. The `Restrict` FK keeps a receipt with notifications.
`apps/api/src/test/setup.ts` deletes the receipt notifications before `purchaseReceipt.deleteMany()` (`:65`), as it does
for the count notifications (`:57-58`, L290). The tests that delete receipts by filter
(`apps/api/src/test/forecast/rm/*.test.ts`) create receipts without the QC receive path, so they write no notification.

## Unchanged invariants

- `qc_incoming_items` CHECK `received_qty >= 0` and `qc_lots` CHECK `received_qty > 0` have no upper limit. No CHECK and no
  trigger holds the 110% limit; only `classifyOverReceipt` does
  (`apps/api/src/modules/application/purchase/internal/purchase.coverage.utils.ts:56-63`), and the QC receive is its only caller.
- The purchase tracking flags read the received quantity (lot-inspection BR28–BR30). A receipt above 110% of the net order
  now shows "Kelebihan lebih dari 10%".
