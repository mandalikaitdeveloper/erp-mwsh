# Payment per term — data

Status: implemented ([plan](../../../plans/2027-01-02-po-payment-term.md))
One migration on two existing tables. Both new columns are nullable. No backfill: no stored row changes (BR10).

```mermaid
erDiagram
  purchase_orders ||--o{ purchase_order_payment_terms : "has terms"
  purchase_orders ||--o{ purchase_order_payments : "has payments"
  purchase_order_payments |o--o| purchase_order_payment_terms : "created (created_by_payment_id)"
  purchase_order_payment_terms |o--o{ purchase_order_payments : "legacy pin (legacy_term_id, existing)"
```

## Changes

| Table | Column or object | Type | Meaning | Rule |
|---|---|---|---|---|
| – | enum `PurchaseOrderPaymentRemainderChoice` | `KEEP`, `MOVE` | The remainder choice | BR5 |
| `purchase_order_payments` | `remainder_choice` | `PurchaseOrderPaymentRemainderChoice`, nullable | The stored choice. The service writes it for every new MANUAL payment. `null` on rows from before the release and on LEGACY rows | BR7, BR10 |
| `purchase_order_payment_terms` | `created_by_payment_id` | text, nullable, unique | The payment that created the term (BR6); `null` on a planned term | BR6, BR8 |
| `purchase_order_payment_terms` | FK `created_by_payment_id` → `purchase_order_payments(id)` | `ON DELETE RESTRICT` | A payment is never deleted (append-only) | BR8 |
| `purchase_order_payments` | CHECK `purchase_order_payments_remainder_choice_check` | `source = 'MANUAL' OR remainder_choice IS NULL` | A LEGACY row has no choice | BR7 |

The payment target (BR7) is the existing column `purchase_order_payments.first_term_slug`: at record time the first term that
the payment touches is the earliest open term, which is the target (BR2). No new target column.

The due date of a created term is the existing `purchase_order_payment_terms.due_date`. A created term has
`planned_amount = 0` and `planned_amount_idr = 0`: it is not part of the plan. Its `amount` and `amount_idr` come from the
allocation.

## Invariants

| Invariant | Enforced by | Rule |
|---|---|---|
| A term has at most one creating payment, and a payment creates at most one term | UNIQUE on `created_by_payment_id` | BR6 |
| A created term at rest has `amount > 0` | Service: the replay deletes a created term with allocated amount 0 (`flow.md` → Cancel) | BR8 |
| Σ active payments ≤ Σ term amounts | Existing deferred trigger `purchase_order_payments_total_guard` (`20261211150000_po_payment_guard`) | BR3 |
| Term contract (`percent_of_total` in (0, 100], `amount ≥ 0`, paid state) | Existing CHECKs `purchase_order_payment_terms_contract_check` and `_paid_amount_check` | – |
| `(po_id, sort_order)` unique | Existing UNIQUE; a new term takes `max(sort_order) + 1` under the PO row lock | BR6 |

The existing CHECKs accept the insert of a created term: `amount = 0`, `paid_amount = 0`, `status = UNPAID`, and a placeholder
`percent_of_total = 0.01` pass them. The replay in the same transaction writes the real values.

## Delete strategy (D11)

| Row | Strategy | Rule |
|---|---|---|
| Payment | Never deleted; a cancel sets `CANCELLED` (existing) | termin-tracking BR10 |
| Created term | Hard delete by the replay when no active payment fills it. A term with an active document blocks the cancel (422) | BR8 |
| Planned term | Unchanged: only the approval and `Ubah PO` write the plan | Non-goal 2 |

## Migration

One migration `<ts>_po_payment_term_choice`:

1. `CREATE TYPE "PurchaseOrderPaymentRemainderChoice" AS ENUM ('KEEP', 'MOVE')`.
2. `ALTER TABLE purchase_order_payments ADD COLUMN remainder_choice ...` (nullable, no default).
3. `ALTER TABLE purchase_order_payment_terms ADD COLUMN created_by_payment_id TEXT` (nullable), the unique index, and the FK.
4. The CHECK of the table above, by hand in the SQL (`--create-only`).

The migration is data-preserving: it adds nullable columns and a CHECK that every existing row passes (all rows have
`remainder_choice = NULL`). It runs with `migrate deploy` only.

## Test data

The new FK restricts a payment delete while a term points to it (L290). The test cleanup deletes payments before the PO
(`apps/api/src/test/setup.ts:94`, `apps/api/src/test/purchase/po/payment/payment.fixture.ts:91`,
`apps/api/src/test/purchase/payment/payment.fixture.ts:165`). The cleanup clears `created_by_payment_id` or deletes the
created terms first. The plan lists every such delete.
