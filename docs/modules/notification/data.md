# Notification (bell) — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/`.

## Model

```mermaid
erDiagram
    ACCOUNT ||--o{ NOTIFICATION : "receives"
    PURCHASE_ORDER ||--o{ NOTIFICATION : "is about"
    PURCHASE_ORDER_PAYMENT |o--o{ NOTIFICATION : "is caused by (PO_PAYMENT_RECORDED)"
    QC_COUNT |o--o{ NOTIFICATION : "is caused by (QC_COUNT_DIFFERENCE)"
    PURCHASE_RECEIPT |o--o{ NOTIFICATION : "is caused by (QC_RECEIVE_DIFFERENCE)"
    NOTIFICATION {
        string slug
        string type
        string category
        datetime read_at
        datetime created_at
    }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `Notification` (`notifications`), new | One notification for one account (BR31) | `slug` unique; FK `account_id` → `accounts` `Cascade`; FK `po_id` → `purchase_orders` `Restrict`; FK `payment_id` → `purchase_order_payments` `Restrict`; FK `count_id` → `qc_counts` `Restrict`; composite FK `(receipt_id, po_id)` → `purchase_receipts(id, po_id)` `Restrict` (AB5 of [receive-quantity-difference](../qc/receive-quantity-difference/README.md)); `@@unique([account_id, payment_id, type])`, `@@unique([account_id, count_id])`, `@@unique([account_id, receipt_id])`; CHECK `category IN ('FRAGRANCE', 'IMPORT', 'LOCAL')`; CHECK `notifications_source_check`: exactly the source column of the `type` is set | `@@index([account_id, created_at(sort: Desc), id(sort: Desc)])` (list); partial index `(account_id, category) WHERE read_at IS NULL` in the migration SQL (count); `@@index([count_id])`, `@@index([receipt_id, po_id])` | implemented |

Each notification has exactly one source, the one of its `type`; the other two are null (`notifications_source_check`).

Columns: `id`, `slug`, `account_id`, `type`, `po_id`, `payment_id` (nullable), `count_id` (nullable, lot-inspection),
`receipt_id` (nullable, [receive-quantity-difference](../qc/receive-quantity-difference/README.md)), `category` (VarChar 20), `read_at` (nullable), `created_at`. No `updated_at`: the only change is `read_at`.

`category` is the PO category at fan-out time. A PO has no category column; it comes from the supplier
(`derivePurchaseOrderCategory`, `purchase/internal/purchase-order.shared.ts:132`). The snapshot lets the `me` read filter
by category without a join to `suppliers` (BR32). The fan-out also uses it to pick the recipients, so both use one value.

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `NotificationType` | `NotificationType` in `packages/shared/src/enums.ts` | `PO_PAYMENT_RECORDED`, `QC_COUNT_DIFFERENCE` (lot-inspection), `QC_RECEIVE_DIFFERENCE` ([receive-quantity-difference](../qc/receive-quantity-difference/README.md)) | implemented |

A Prisma enum, not a VarChar with a CHECK list: a new event adds an enum value in its own migration, and parity checks
both lists (L546: a CHECK list is invisible in `schema.prisma`). `category` stays a VarChar with a CHECK because no
Prisma enum for the PO category exists; the shared list is `PurchaseOrderCategory` (`packages/shared/src/enums.ts:89`).

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `Notification` | `id`, `slug`, `(account_id, payment_id, type)`, `(account_id, count_id)`, `(account_id, receipt_id)` | `po_id` repeats `payment.po_id`: stored so the list reads the PO number without a second hop and the FK keeps the PO. `category` is a snapshot (reason above). The message text is not stored: it comes from `type` | 3NF with two stored derived values |

## Delete strategy (D11)

| Model | Strategy | Retention | Reason |
|---|---|---|---|
| `Notification` | never deleted by the app (A6); `Cascade` from `accounts` | kept with the account | An inbox has no meaning without its account. No module deletes accounts; tests do |

`Restrict` to `purchase_orders`, `purchase_order_payments`, `qc_counts`, and `purchase_receipts`: the app never deletes them. Test cleanup does. These
files delete payments and must delete notifications first (L290):

- `apps/api/src/test/setup.ts` (global reset: count notifications before `qCCount`, receipt notifications before
  `purchaseReceipt.deleteMany()`, the rest before `purchaseOrderPayment.deleteMany`)
- `apps/api/src/test/purchase/po/payment/payment.fixture.ts`, `po-discount.fixture.ts`, `term-document/term-document.fixture.ts`
- `apps/api/src/test/purchase/po/po.routes.test.ts`, `po.service.test.ts`, `po.supplier-payable.test.ts`, `amend/amend.service.test.ts`

The contract task greps `purchaseOrderPayment.delete` and `purchaseOrder.delete` again at lock time; other test files
that delete PO rows reach a notification only when they record a payment through the service.

## Data rules

- One notification per account and source: the payment (with its type), the count, or the receipt. A replayed QC
  receive request reaches no fan-out ([receive-quantity-difference](../qc/receive-quantity-difference/README.md) BR6).
- One notification per account, payment, and type: the unique key. A repeated fan-out answers P2002, which the
  helper avoids with `createMany({ skipDuplicates: true })`.
- `read_at` moves only from null to a time. Mark read uses `updateMany` with `where: { id, read_at: null }`; a repeat
  changes nothing (no check-then-act race).
- The migration adds no row for old payments: the bell starts empty (no backfill).

## Delta — payment term reminders (PU5)

Status: planned (`docs/plans/2026-12-28-purchase-payment.md`). Full design: [purchase/payment data.md](../purchase/payment/data.md).

| Item | Change | Status |
|---|---|---|
| Enum `NotificationType` | + `PO_PAYMENT_TERM_REMINDER`, in its own migration before the CHECK that names it | planned (`docs/plans/2026-12-28-purchase-payment.md`) |
| Column `reminder_id` | nullable TEXT; composite FK `(reminder_id, po_id)` → `purchase_order_payment_reminders(id, po_id)` `Restrict`; `@@unique([account_id, reminder_id])`; `@@index([reminder_id, po_id])` | planned (`docs/plans/2026-12-28-purchase-payment.md`) |
| CHECK `notifications_source_check` | widened, same name: every existing branch adds `"reminder_id" IS NULL`; new branch for `PO_PAYMENT_TERM_REMINDER` with `reminder_id` set and the other three sources null | planned (`docs/plans/2026-12-28-purchase-payment.md`) |
| Model diagram | `PURCHASE_ORDER_PAYMENT_REMINDER \|o--o{ NOTIFICATION : "is caused by (PO_PAYMENT_TERM_REMINDER)"` | planned (`docs/plans/2026-12-28-purchase-payment.md`) |
| Test cleanup (L290) | `apps/api/src/test/setup.ts` deletes reminder notifications, then `purchaseOrderPaymentReminder`, before `purchaseOrder.deleteMany` | planned (`docs/plans/2026-12-28-purchase-payment.md`) |
| Old rows | keep `reminder_id` null; no backfill of reminders for past due dates | planned (`docs/plans/2026-12-28-purchase-payment.md`) |
