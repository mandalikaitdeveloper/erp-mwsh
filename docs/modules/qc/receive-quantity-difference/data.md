# QC receive with a quantity difference — Data

Status: implemented. Delta on `qc_incoming_items` and `notifications` ([notification data](../../notification/data.md)). No
change to purchase receipts or QC lots.

## Model — delta

```mermaid
erDiagram
    PURCHASE_RECEIPT ||--o{ NOTIFICATION : "(receipt_id, po_id), QC_RECEIVE_DIFFERENCE"
    PURCHASE_RECEIPT ||--o| QC_INCOMING : "(receipt_id, po_id), unique"
    QC_INCOMING ||--|{ QC_INCOMING_ITEM : "receive_reference_qty"
    PURCHASE_RECEIPT ||--|{ PURCHASE_RECEIPT_ITEM : "qty per PO item"
```

| Prisma model (table) | Change | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `QCIncomingItem` (`qc_incoming_items`) | new column `receive_reference_qty Decimal? @db.Decimal(18, 2)`: the reference of BR1 at the receive | CHECK `receive_reference_qty IS NULL OR receive_reference_qty >= 0` | – | implemented |
| `Notification` (`notifications`) | new column `receipt_id String?` (the type of `purchase_receipts.id`) | composite FK `(receipt_id, po_id)` → `purchase_receipts(id, po_id)` `Restrict`, map `notifications_receipt_po_id_fkey` (precedent `qc_incomings_receipt_po_id_fkey`, `schema.prisma:3331`); `@@unique([account_id, receipt_id])` | `@@index([receipt_id, po_id])` | implemented |

`receive_reference_qty` is null on rows from before this change and on rows of an Incoming that is not received yet. The receive writes it in the statement that
sets `allocated_qty` to 0 (`incoming.receive.service.ts:309-318`), for every Incoming item, received or absent. The value
is the reference the receive checked: `delivery_note_qty` with a shipment, else `allocated_qty` before the reset.

The composite FK keeps the receipt of a notification on the PO of the notification (D13, AB5). `purchase_receipts` already
has the unique `(id, po_id)` (`schema.prisma:2456`).

## Enums — delta

| Prisma enum | `@erp/shared` export | New value | Status |
|---|---|---|---|
| `NotificationType` | `NotificationType` in `packages/shared/src/enums.ts` | `QC_RECEIVE_DIFFERENCE` | implemented |

The value goes in its own migration. PostgreSQL refuses a new enum value in the transaction that uses it (precedent
`20261216074707_qc_count_notification_type`).

## Constraints (migration SQL)

`notifications_source_check` (`apps/api/prisma/migrations/20261216074827_qc_lot_count/migration.sql:97-100`) is dropped and
added again with the same name and three branches. Each type has exactly its own source:

| `type` | `payment_id` | `count_id` | `receipt_id` |
|---|---|---|---|
| `PO_PAYMENT_RECORDED` | not null | null | null |
| `QC_COUNT_DIFFERENCE` | null | not null | null |
| `QC_RECEIVE_DIFFERENCE` | null | null | not null |

Old rows have `receipt_id` null, so they pass the new check. The name stays, so
`apps/api/src/test/migration/qc-lot-count.migration.test.ts:187` keeps its list.

## Read

The difference is derived when the list or mark read is read. It is not stored per notification. A receipt is a posted
record (S13), an Incoming has at most one receipt (`qc_incomings.receipt_id` unique), and `receive_reference_qty` is
written once, so the derived rows never change.

- Reference per Incoming item: `receive_reference_qty`.
- Received per Incoming item: the sum of `purchase_receipt_items.qty` of the receipt for its `po_item_id`.
- A differing item: received ≠ reference. An item with reference > 0 and no receipt item is absent (BR8).
- Shipment: `shipment_slug`, transport, and reference from `qc_incomings.tracking_shipment` (current values).
- Item name and unit: as the count difference (`apps/api/src/modules/application/me/notification/notification.service.ts:57-63`).

One `findMany` with a nested select reads the page (no N+1, D09). Mark read reads one row with the same select.

## Delete strategy (D11)

Unchanged: notifications are never deleted by the product. The `Restrict` FK keeps a receipt with notifications.
`apps/api/src/test/setup.ts` deletes the receipt notifications before `purchaseReceipt.deleteMany()` (`:65`), as it does
for the count notifications (`:57-58`, L290). The tests that delete receipts by filter
(`apps/api/src/test/forecast/rm/*.test.ts`) create receipts without the QC receive path, so they write no notification.

## Unchanged invariants

- `qc_incoming_items` CHECK `received_qty >= 0` and `qc_lots` CHECK `received_qty > 0` have no upper limit. No CHECK and no
  trigger holds the 110% limit; only `classifyOverReceipt` does
  (`apps/api/src/modules/application/purchase/internal/purchase.coverage.utils.ts:56-63`), and the QC receive is its only caller.
- The schema bounds of a quantity stay: 0,01 to 1.000.000.000 with 2 decimals (`packages/shared/src/purchase/po/po.schema.ts:26-28`),
  and whole numbers for FG (`incoming.receive.service.ts:218-222`).
- The purchase tracking flags read the received quantity (lot-inspection BR28–BR30). A receipt above 110% of the net order
  now shows "Kelebihan lebih dari 10%".
