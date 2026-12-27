# Payment by amount, Open PO estimate, PO Tracking and PO Delivery — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/`.

## Model

```mermaid
erDiagram
    PURCHASE_ORDER ||--o{ PURCHASE_ORDER_PAYMENT_TERM : "plans"
    PURCHASE_ORDER ||--o{ PURCHASE_ORDER_PAYMENT : "is paid by"
    PURCHASE_ORDER_PAYMENT_TERM o|--o{ PURCHASE_ORDER_PAYMENT : "legacy pin"
    PURCHASE_ORDER_PAYMENT_TERM {
        decimal planned_amount
        decimal amount
        decimal paid_amount
        string status
    }
    PURCHASE_ORDER_PAYMENT {
        string slug
        decimal amount
        date paid_on
        string status
        string source
        uuid idempotency_key
    }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `PurchaseOrderPayment` (`purchase_order_payments`), new | One supplier payment of a PO, append-only (BR1, BR10) | FK `po_id` → `purchase_orders` `Restrict`; FK `legacy_term_id` → `purchase_order_payment_terms` `Restrict`, nullable; `slug` unique; `@@unique([po_id, created_by, idempotency_key])`; CHECK `amount > 0`, `amount_idr >= 0`; CHECK `status = 'ACTIVE'` ⇔ `cancelled_at`, `cancelled_by`, `cancel_note` all null; CHECK `source = 'LEGACY'` ⇔ `legacy_term_id IS NOT NULL` ⇔ `idempotency_key IS NULL` | `@@index([po_id, status, paid_on, created_at])` | implemented |
| `PurchaseOrderPaymentTerm` (`purchase_order_payment_terms`), changed | The term plan and its current allocation result | New columns `planned_amount`, `planned_amount_idr`, `paid_amount`, `paid_amount_idr`. New CHECK `0 <= paid_amount <= amount`, `planned_amount >= 0`, and `(status = 'PAID' AND paid_amount = amount) OR (status = 'UNPAID' AND (paid_amount < amount OR (amount = 0 AND paid_amount = 0)))` (an old term of amount 0 stays valid, L548). It adds to the existing `purchase_order_payment_terms_contract_check` (`percent_of_total > 0`, `status = 'PAID'` ⇔ `paid_at` and `paid_by` set); both hold together | unchanged | implemented |
| `PurchaseOrder` (`purchase_orders`), unchanged columns | `payment_status` is now set from amounts (BR9) | - | - | implemented |

Columns of `PurchaseOrderPayment`: `id`, `slug`, `po_id`, `amount`, `amount_idr`, `paid_on` (date),
`note` (≤ 500), `status`, `source`, `legacy_term_id`, `idempotency_key`, `request_hash`,
`created_by`, `created_at`, `cancel_note` (≤ 500), `cancelled_by`, `cancelled_at`, and since Amendment 1
`first_term_slug` (the first term the payment touched at create time; read by the record replay, S11),
`cancel_idempotency_key` (uuid) and `cancel_request_hash`: both null on an active row, both set on a row cancelled after the
amendment; a row cancelled before it keeps them null.

Amendment 1 guard (D13): a deferred constraint trigger on `purchase_order_payments` (insert and update) takes the PO row lock and
refuses the commit when Σ `amount` of the `ACTIVE` payments of the PO exceeds Σ `amount` of its terms (BR3, BE-SEC-03).

Meaning of the term columns:

| Column | Meaning |
|---|---|
| `planned_amount` | The amount of the term from the approved plan, or from the last amend. The allocation starts from it |
| `amount` | The current amount after the allocation: a closed term holds its paid amount; the next term holds the moved remainder (BR6) |
| `paid_amount` | The part of `amount` that active payments cover |
| `status`, `paid_at`, `paid_by` | `PAID` when `paid_amount = amount`. A closed term takes `paid_at` = `created_at` and `paid_by` = `created_by` of the payment that closed it; an open term has both null. A legacy term keeps its old values, which its pinned payment carries |
| `percent_of_total` | Display only: the share of the current `amount` in the term total, `round2(amount / Σ amount × 100)`, minimum `0.01` for the existing CHECK. The plan weight is `planned_amount`, not the percent. The allocation never makes a term amount 0: a closed term holds its paid amount (> 0), and a moved remainder only raises a later term. A term planned at 0 starts closed and takes no money |

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `PurchaseOrderPaymentRecordStatus` (new) | `PURCHASE_ORDER_PAYMENT_RECORD_STATUS` in `packages/shared/src/enums.ts` | `ACTIVE`, `CANCELLED` | implemented |
| `PurchaseOrderPaymentSource` (new) | `PURCHASE_ORDER_PAYMENT_SOURCE` in `packages/shared/src/enums.ts` | `MANUAL`, `LEGACY` | implemented |
| `PurchaseOrderChangeType` (changed) | existing | adds `PAYMENT_RECORDED`, `PAYMENT_CANCELLED`; keeps the old values for history | implemented |

A new Postgres enum value cannot be used in the transaction that adds it. The backfill writes no
change rows, so the migration can add the values and backfill in one file.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `PurchaseOrderPayment` | `id`, `slug`, `(po_id, created_by, idempotency_key)` | Every column depends on the payment. `amount_idr` is a stored derived value: `round2(amount × PO exchange_rate)`; stored because the rate of an old PO must not change a recorded payment | BCNF |
| `PurchaseOrderPaymentTerm` | `id`, `slug`, `(po_id, sort_order)` | `amount`, `paid_amount`, `status`, `percent_of_total` are stored results of the allocation over the payments of the PO. Stored because the list filter, the print, tracking, and the amend read them on every request; every write recomputes them in the PO lock (`flow.md#allocation`) | 3NF with stored derived values |

## Migration and backfill (production data is kept)

One migration, data-preserving, no row deleted:

1. Create the payment table and the enum values.
2. Add the four term columns with default 0.
3. Set `planned_amount = amount`, `planned_amount_idr = amount_idr` on every term.
4. Set `paid_amount = amount`, `paid_amount_idr = amount_idr` on every `PAID` term.
5. Insert one `LEGACY` payment per `PAID` term with amount above 0 (a `PAID` term of amount 0 gets no payment, L548): `amount`, `amount_idr`, `paid_on` = the date of
   `paid_at` in `Asia/Jakarta`, `created_by = paid_by`, `created_at = paid_at`, `legacy_term_id` =
   the term (BR12).
6. Add the new CHECK constraints.

Term amounts, `paid_at`, `paid_by`, and `purchase_orders.payment_status` do not change (AC13).

The migration test recomputes `payment_status` by amount (`flow.md#payment-status-br9`) for every PO and expects zero differences: each legacy payment equals its whole term, so the count rule and the amount rule agree on old rows.

Rollout check before deploy, on a production clone (L322): count PO with a `PAID` term after an
`UNPAID` term, and PO whose term sum differs from `supplier_payable_amount` (development: 0 and 1).
The legacy pin keeps both cases stable (`flow.md#allocation`).

## Other writers and fixtures of the term table

A new column and a new CHECK reach every writer of `purchase_order_payment_terms` (L137):

| Writer | Change in S1 |
|---|---|
| `createChargesAndPaymentTerms` (`apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts:904`): draft create, draft replace, approval | writes `planned_amount` = `amount` and `planned_amount_idr` = `amount_idr`, paid 0 |
| Amend term recreation (`apps/api/src/modules/application/purchase/po/amend/amend.service.ts:435`) | same; then the allocation runs (`flow.md#amend-interaction-br13`) |
| `payment-term.service.ts:27`, `:72` (pay, unpay) | removed |
| Test fixtures that set `status: "PAID"` directly: `po.service.test.ts:2303`, `:2929`, `amend/amend.discount.test.ts:75`, `candidates/buckets.routes.test.ts:361`, and the other files under `apps/api/src/test/purchase/` that write `PAID` | set `paid_amount` = `amount` too, or record the payment through one shared fixture helper |
| `apps/api/src/test/migration/purchase-database-contract.test.ts` | adds the new CHECK cases |

## Delete strategy (D11)

| Model | Strategy | Retention | Reason |
|---|---|---|---|
| `PurchaseOrderPayment` | never deleted; cancel sets `CANCELLED` with a note (S13, S17) | kept with the PO | money audit |
| `PurchaseOrderPaymentTerm` | unchanged: recreated only on draft edit and approval, before any payment | - | existing |

## Slices S2 and S3 (planned)

One contract lock serves S2 and S3 (user 2026-12-11). Its migration changes two tracking tables and one CHECK list.
No new table. Slice S4 has its own table: [notification/data.md](../../notification/data.md).

### Models (S2, S3)

| Prisma model (table) | Change | Key constraints | Status |
|---|---|---|---|
| `PurchaseTrackingProduction` (`purchase_tracking_productions`) | New `production_days Int?` (BR17) and `check_required Boolean @default(false)` (BR30) | CHECK `production_days IS NULL OR production_days BETWEEN 1 AND 999`; CHECK `production_days IS NULL OR (planned_start_date IS NOT NULL AND planned_finish_date = planned_start_date + production_days)`. Both accept every old row: the backfill sets days only where the coherence holds (L548). The existing CHECKs stay (`planned_dates_coherent`, `actual_dates_coherent`, `migrations/20261120130000_purchase_order_tracking/migration.sql:135-139`) | implemented (S2) |
| `PurchaseTrackingShipment` (`purchase_tracking_shipments`) | New `transit_days Int?` (BR26) | CHECK `transit_days IS NULL OR transit_days BETWEEN 0 AND 365`; CHECK `transit_days IS NULL OR (shipped_on IS NOT NULL AND eta_date = shipped_on + transit_days)`. Old rows keep `transit_days` null unless the backfill fits (no CHECK guards `eta_date >= shipped_on` today, so a negative gap exists in principle) | implemented (S3) |
| `PurchaseTrackingChange` (`purchase_tracking_changes`) | `operation` gains `AUTO_START` | Replace CHECK `purchase_tracking_changes_operation_valid` (`migrations/20261120130100_purchase_tracking_change_checks/migration.sql:5`) with `operation IN ('SET', 'CREATE', 'UPDATE', 'AUTO_START')` (L546) | implemented (S2) |
| `SupplierMaterial` (`supplier_materials`) | Read only: `lead_time` for BR14 | Unique `(supplier_id, raw_material_id)` serves the lookup | unchanged |

Meaning of the production columns after S2:

| Column | Meaning |
|---|---|
| `planned_start_date` | The production start (BR17 "start date"; workbook `PROD START DATE`). BR15 sets it to the payment date |
| `production_days` | The production lead time in days. BR15 sets it from BR16 or leaves it null |
| `planned_finish_date` | The production ETA = `planned_start_date + production_days` when both exist (BR18). A row from before the release with `production_days` null keeps its stored value (BR19) |
| `actual_start_date` | The day production really started. BR15 sets it to the payment date. BR16 reads it |
| `actual_finish_date` | The production ATA (BR18). BR16 reads it |
| `check_required` | True after BR15 started the row; false after the next production save by Purchasing (BR30) |

### Historical production days (BR16)

The source rows: production rows with `actual_start_date` and `actual_finish_date` both set, whose PO has the same
`supplier_id` and whose PO item has the same `rm_id` as the item to start. The value: `round_half_up(avg(actual_finish_date − actual_start_date))`
in days. A result below 1 or above 999 gives null (the CHECK range). One grouped query per auto-start, over the RM ids of the PO.

### Migration and backfill (production data is kept)

One migration file, data-preserving, no row deleted or changed except the new columns:

1. Add `production_days`, `check_required` (default false), `transit_days`.
2. Backfill BR19: `production_days = planned_finish_date − planned_start_date` where both exist and the difference is
   1–999. Other rows keep null and keep their dates (AC23).
3. Backfill BR27: `transit_days = eta_date − shipped_on` where both exist and the difference is 0–365. Other rows keep
   null and keep `eta_date` (AC32).
4. Add the CHECK constraints above. Replace the operation CHECK.

Backfill policy per legacy shape (the new CHECKs accept every one, because they test only rows with days set):

| Legacy row | `production_days` / `transit_days` after backfill | Dates |
|---|---|---|
| both dates, gap in range (1–999 / 0–365) | the gap | unchanged |
| both dates, gap 0 (production only) | null | unchanged |
| both dates, gap above the range (above 999 / above 365) | null | unchanged |
| both dates, negative gap (shipments only; the production CHECK forbids it) | null | unchanged |
| one date or none | null | unchanged |

The migration test (`apps/api/src/test/migration/`) has one case per row of this table that can exist in that table
(AC23, AC32): every row for shipments; every row except the negative gap for production rows, because
`planned_dates_coherent` already forbids it. It checks that each row still passes every CHECK after step 4.

Rollout check before deploy, on a production clone (L322): count production rows and shipments per backfill outcome
(days set, null by range, null by a missing date). The development database has 0 rows of both (README → Codebase findings).

### Other writers and fixtures (L137)

| Writer | Change |
|---|---|
| `runSetProduction` (`tracking.service.ts:521`) | writes `production_days`, computes `planned_finish_date`, sets `check_required = false` |
| BR15 auto-start (new, `purchase/internal/`) | creates or updates rows; sets `check_required = true` |
| `runCreateShipment`, `runUpdateShipment` (`tracking.service.ts:812`, `:921`) | write `transit_days`, compute `eta_date` |
| `apps/api/src/test/purchase/tracking/tracking.fixture.ts`, `tracking.read.snapshot.test.ts`, `apps/api/src/test/migration/purchase-tracking.test.ts`, `apps/api/src/test/qc/incoming/incoming.direct.fixture.ts` | fixtures that insert production rows or shipments with a finish date or ETA keep the coherence CHECK: set days null, or set the dates to match |

### Delete strategy (S2, S3)

Unchanged: tracking rows are never deleted (tracking `data.md`). The auto-start writes no delete.

## Amendment PU5 (planned (`docs/plans/2026-12-28-purchase-payment.md`))

Owner of the design: [purchase/payment data.md](../payment/data.md). Table `purchase_order_payment_term_documents`
gets four nullable columns: `invoice_number` VarChar(100), `invoice_date` Date, `idempotency_key` Uuid, `request_hash`
VarChar(64). New `@@unique([po_id, uploaded_by, idempotency_key])` and six named CHECKs (invoice pair, invoice only on
`SUPPLIER_INVOICE`, non-blank number, date from 2000-01-01, key and hash pair for every type, and invoice number and date
required on a `SUPPLIER_INVOICE` row saved with a key). A `PAYMENT_PROOF` or `OTHER` upload with a key and without
invoice fields is valid. Old rows keep null in every new column and still count as an invoice (payment A4). Exact CHECK
text and a row-by-row table: payment data.md → Data rules → Term documents. The term table and the payment table do
not change.
