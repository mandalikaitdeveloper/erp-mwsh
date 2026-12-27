# Purchase — Purchase Payment (slice PU5) — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/`. This file shows the
model and the decisions, not every column type. Status of every new item: planned (`docs/plans/2026-12-28-purchase-payment.md`).

The term status is not stored (README BR3, BR16). The page reads existing tables: `purchase_orders`,
`purchase_order_payment_terms`, `purchase_order_payments`, `purchase_order_payment_term_documents`, `suppliers`. PU5
adds one event table for reminders, one source column on `notifications`, and invoice and replay columns on term
documents.

## Model

```mermaid
erDiagram
    PURCHASE_ORDER ||--o{ PURCHASE_ORDER_PAYMENT_TERM : "has (existing)"
    PURCHASE_ORDER ||--o{ PURCHASE_ORDER_PAYMENT : "has (existing)"
    PURCHASE_ORDER ||--o{ PURCHASE_ORDER_PAYMENT_TERM_DOCUMENT : "has (existing, term_slug)"
    PURCHASE_ORDER ||--o{ PURCHASE_ORDER_PAYMENT_REMINDER : "is reminded (new)"
    PURCHASE_ORDER_PAYMENT_REMINDER ||--o{ NOTIFICATION : "fans out to (new reminder_id)"
    ACCOUNT ||--o{ NOTIFICATION : "receives (existing)"
    PURCHASE_ORDER_PAYMENT_REMINDER {
        uuid id PK
        string po_id FK
        string term_slug
        int term_number
        date due_date
        int offset_days
        decimal remaining_amount
        string currency
        boolean missing_invoice
        string category
        datetime created_at
    }
    PURCHASE_ORDER_PAYMENT_TERM_DOCUMENT {
        string invoice_number "new, nullable"
        date invoice_date "new, nullable"
        uuid idempotency_key "new, nullable"
        string request_hash "new, nullable"
    }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `PurchaseOrderPaymentReminder` (`purchase_order_payment_reminders`), new | One reminder event: one term, one due date, one stage (BR12, BR13). The job writes it once; the bell rows point at it | FK `po_id` → `purchase_orders` `Restrict`; `@@unique([po_id, term_slug, due_date, offset_days])` (BR13, AC14, AB3); `@@unique([id, po_id])` (target of the composite FK below); CHECKs in the migration SQL (Data rules) | the unique keys | planned (`docs/plans/2026-12-28-purchase-payment.md`) |
| `Notification` (`notifications`), changed | New source column `reminder_id` for type `PO_PAYMENT_TERM_REMINDER` | composite FK `(reminder_id, po_id)` → `purchase_order_payment_reminders(id, po_id)` `Restrict` (the reminder belongs to the PO of the row, as `notifications_receipt_po_id_fkey`); `@@unique([account_id, reminder_id])` (BR13); CHECK `notifications_source_check` widened | `@@index([reminder_id, po_id])` | planned (`docs/plans/2026-12-28-purchase-payment.md`) |
| `PurchaseOrderPaymentTermDocument` (`purchase_order_payment_term_documents`), changed | Invoice number and date on `SUPPLIER_INVOICE` (BR11); replay identity of the upload (S11, D1) | new columns `invoice_number` VarChar(100)?, `invoice_date` Date?, `idempotency_key` Uuid?, `request_hash` VarChar(64)?; `@@unique([po_id, uploaded_by, idempotency_key])`; CHECKs in the migration SQL (Data rules) | existing `(po_id, term_slug, deleted_at)` serves the invoice lookup | planned (`docs/plans/2026-12-28-purchase-payment.md`) |
| `Role` (`roles`), data only | Grant `purchase:payment:read` to the roles that pay now (D4) | – | – | planned (`docs/plans/2026-12-28-purchase-payment.md`) |

Columns of `purchase_order_payment_reminders`: `id` (uuid), `po_id`, `term_slug` VarChar(255), `term_number` Int,
`due_date` Date, `offset_days` Int, `remaining_amount` Decimal(18,2), `currency` `SupplierCurrency`, `missing_invoice`
Boolean, `category` VarChar(20), `created_at`. No `slug`: no URL addresses a reminder; the notification row has its own
slug. No `updated_at`: the row never changes.

`term_slug` has no FK. The amend deletes term rows and creates them again (`amend.service.ts:573`); a kept term keeps
its slug. The term documents use the same rule (`schema.prisma:2459`).

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `NotificationType` (changed) | `NotificationType` in `packages/shared/src/enums.ts` | + `PO_PAYMENT_TERM_REMINDER` | planned (`docs/plans/2026-12-28-purchase-payment.md`) |
| none (derived only) | `PurchasePaymentTermStatus` in `packages/shared/src/purchase/payment/` | `NOT_SCHEDULED`, `SCHEDULED`, `UPCOMING`, `DUE_TODAY`, `OVERDUE`, `PAID` | planned (`docs/plans/2026-12-28-purchase-payment.md`) |

`bun run check:parity` fails when the two `NotificationType` lists differ. `PurchasePaymentTermStatus` is not a Prisma
enum: no column stores it (BR3).

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `PurchaseOrderPaymentReminder` | `id`; `(po_id, term_slug, due_date, offset_days)` | `term_number`, `remaining_amount`, `currency`, `missing_invoice`, `category` are snapshots at job time. Reason: the bell shows what the job saw (BR21), and a later payment or amend must not rewrite a sent message. `category` also picks the recipients and filters the read, as `notifications.category` | 3NF with named snapshots |
| `Notification` (changed) | as before + `(account_id, reminder_id)` | `po_id` repeats `reminder.po_id`; the composite FK keeps them equal | unchanged |
| `PurchaseOrderPaymentTermDocument` (changed) | as before + `(po_id, uploaded_by, idempotency_key)` | `invoice_number` and `invoice_date` depend on the document row only (one invoice per file) | 3NF |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `PurchaseOrderPaymentReminder` | never deleted by the app | kept with the PO (no retention job, as notifications) | It is the identity behind BR13: a deleted row would let the job send the stage again |
| `Notification` | unchanged: never deleted by the app; `Cascade` from `accounts` | – | notification data.md → Delete strategy |
| `PurchaseOrderPaymentTermDocument` | unchanged: soft delete with a reason | – | termin-tracking; a deleted invoice no longer counts (AC10) |

`Restrict` from reminders to `purchase_orders` and from notifications to reminders: the app never deletes PO. Test
cleanup must delete in this order: notifications, then reminders, then PO (L290). Files to change at the contract lock:

- `apps/api/src/test/setup.ts` (global reset: reminder notifications and reminders before `purchaseOrder.deleteMany`)
- the new reminder job and route tests and their fixture

Other test files that delete PO rows (about 70, `grep -rln "purchaseOrder.deleteMany"` under `apps/api/src/test`) never
run the job, so they create no reminder. The contract task greps again at lock time.

## Migration shape

Production data is never reset; every step is data-preserving (`migrate deploy` only). Timestamps must sort after the
newest migration on the base branch (now `20261230000100_recommendation_approval`) and after the slots of the parallel
slices (PU1 `20261230000200`, `20261230000300`; PU4 `20261231040000`). Folder names from the plan:

1. `20261231050000_purchase_payment_reminder_type`: `ALTER TYPE "NotificationType" ADD VALUE 'PO_PAYMENT_TERM_REMINDER';` alone.
   PostgreSQL cannot use a new enum value in the transaction that adds it, so the CHECK that names it comes next
   (pattern: `20261222090000_qc_receive_notification_type` then `20261222090100_qc_receive_notification`).
2. `20261231050100_purchase_payment_reminder`:
   - `CREATE TABLE "purchase_order_payment_reminders"` with the FK, the unique keys, and the CHECKs below.
   - `ALTER TABLE "notifications" ADD COLUMN "reminder_id" TEXT` (nullable; old rows stay null), the index, the unique
     key, and the composite FK.
   - Drop and add `notifications_source_check` with the same name (widened CHECK below).
   - `ALTER TABLE "purchase_order_payment_term_documents"` adds the four nullable columns, the unique key, and the CHECKs
     below. Old rows keep null in every new column (A4).
3. `20261231050200_purchase_payment_read_key` (data only, D4): add `purchase:payment:read` to each role that holds
   `purchase:po:fragrance:pay`, `purchase:po:import:pay`, or `purchase:po:local:pay` and lacks the key. Safe to run twice;
   it removes no key (pattern: `20261222130100_qc_category_scope_keys`).

Rehearse the three steps on a clone of a production dump before the release (production-db rule). Count the roles and
active accounts that step 3 reaches, and record the count in the QA report (L552).

## CHECKs that change (grep of `apps/api/prisma/migrations`)

| CHECK | Defined in | Change |
|---|---|---|
| `notifications_source_check` | `20261222090100_qc_receive_notification/migration.sql:22-27` | widen: each existing branch adds `"reminder_id" IS NULL`; new branch `("type" = 'PO_PAYMENT_TERM_REMINDER' AND "reminder_id" IS NOT NULL AND "payment_id" IS NULL AND "count_id" IS NULL AND "receipt_id" IS NULL)`. Same name, so tests that list it keep passing |
| term document table | `20261015100000_po_term_documents/migration.sql` has no CHECK | only new CHECKs (below); nothing to widen |

## Data rules

Reminders (`purchase_order_payment_reminders`):

- `@@unique([po_id, term_slug, due_date, offset_days])`: one event per term, due date, and stage (BR13). A due date that
  the amend changes gives a new key, so the stages start again (AC15). The job inserts with `ON CONFLICT DO NOTHING`.
- `purchase_order_payment_reminders_offset_check`: `"offset_days" IN (-7, -3, -1, 0) OR ("offset_days" >= 1 AND ("offset_days" - 1) % 7 = 0)`.
  It accepts every stage the job can write: H-7, H-3, H-1, H, and H+1, H+8, H+15, … (BR12, L458).
- `purchase_order_payment_reminders_remaining_check`: `"remaining_amount" > 0`. The job writes only terms with
  remaining above 0 (BR12, AC13, AC22).
- `purchase_order_payment_reminders_term_number_check`: `"term_number" >= 1`. No upper bound: legacy PO may hold more
  terms than the current 20-term contract limit (L458).
- `purchase_order_payment_reminders_category_check`: `"category" IN ('FRAGRANCE', 'IMPORT', 'LOCAL')` (as notifications).
- `currency` uses the Prisma enum `SupplierCurrency`; `missing_invoice` is NOT NULL.

Notifications:

- `@@unique([account_id, reminder_id])`: one row per recipient and reminder event (BR13). The batch fan-out uses
  `createMany({ skipDuplicates: true })` as `notifyAccounts`.
- `notifications_source_check` (widened, above): a reminder row has `reminder_id` and no other source.

Term documents:

- `purchase_order_payment_term_documents_invoice_pair_check`: `("invoice_number" IS NULL) = ("invoice_date" IS NULL)`.
- `purchase_order_payment_term_documents_invoice_type_check`: `"document_type" = 'SUPPLIER_INVOICE' OR ("invoice_number" IS NULL AND "invoice_date" IS NULL)` (BR11: no invoice fields on other types).
- `purchase_order_payment_term_documents_invoice_number_check`: `"invoice_number" IS NULL OR length(btrim("invoice_number")) > 0`.
- `purchase_order_payment_term_documents_invoice_date_check`: `"invoice_date" IS NULL OR "invoice_date" >= DATE '2000-01-01'`.
  "Not after today" is a service check under `jakartaDay` (a CHECK cannot use a moving day).
- `purchase_order_payment_term_documents_idempotency_pair_check`: `("idempotency_key" IS NULL) = ("request_hash" IS NULL)`.
  Independent of the document type: every new upload of any type has both (S11); old rows have neither.
- `purchase_order_payment_term_documents_invoice_required_check` (keyed on the type):
  `NOT ("document_type" = 'SUPPLIER_INVOICE' AND "idempotency_key" IS NOT NULL) OR ("invoice_number" IS NOT NULL AND "invoice_date" IS NOT NULL)`.
  The requirement applies only to `SUPPLIER_INVOICE` rows (BR11). A `PAYMENT_PROOF` or `OTHER` row with a key passes,
  and `invoice_type_check` keeps its invoice fields null. Inside `SUPPLIER_INVOICE`, the key tells a new row from an old
  one: an old row (null key) stays valid without invoice fields (A4, L223: the flag column scopes the rule for old
  rows). A CHECK on the type alone would fail the migration on old invoice rows. `NOT VALID` would not help: the soft
  delete of an old invoice (an `UPDATE` of `deleted_at`, AC10) re-checks the row and fails.

| Row | `document_type` | key | invoice fields | Result |
|---|---|---|---|---|
| new invoice | `SUPPLIER_INVOICE` | set | set | valid |
| new invoice without fields | `SUPPLIER_INVOICE` | set | null | rejected (`invoice_required_check`) |
| new proof or other | `PAYMENT_PROOF`, `OTHER` | set | null | valid |
| new proof with fields | `PAYMENT_PROOF`, `OTHER` | set | set | rejected (`invoice_type_check`) |
| old invoice (A4) | `SUPPLIER_INVOICE` | null | null | valid |
| key without hash | any | set | – | rejected (`idempotency_pair_check`) |
- `@@unique([po_id, uploaded_by, idempotency_key])`: one row per actor and key on a PO; NULL keys of old rows do not
  collide (S11). `uploaded_by` holds the actor email, as `purchase_order_payments.created_by` in its unique key
  (`schema.prisma:2443`).

Reads:

- Missing Invoice (BR9): no row with `po_id`, `term_slug` = the term, `document_type = 'SUPPLIER_INVOICE'`,
  `deleted_at IS NULL`. An old row without invoice fields counts (A4).
- The service compares columns (`amount > paid_amount`) and joins PO without terms, so the reads use tagged
  `Prisma.sql` templates, never `$queryRawUnsafe` (D04). Sort and filter values come from enums only.
- Volume is not measured here (development data not read). The plan runs `EXPLAIN ANALYZE` of `/summary` and `/terms`
  on a production-size clone and adds an index only when a scan shows it.
