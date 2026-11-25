# Purchase — PO month and PO number edit — Data

Status: planned (docs/plans/2026-11-25-po-number-edit.md)

## Model

```mermaid
erDiagram
    purchase_orders ||--o{ purchase_order_numbers : "every number ever given"
    purchase_orders ||--o{ purchase_order_changes : "AMENDED rows"
    purchase_document_sequences }o..o{ purchase_orders : "PO-YYYYMM sequence"
```

## Models

| Model | Change | Fields (names only; `schema.prisma` is the source) |
|---|---|---|
| `PurchaseOrderNumber` (new, `purchase_order_numbers`) | New registry of every PO number ever given | `po_number` (primary key, same length as `purchase_orders.po_number`), `po_id` (FK → `purchase_orders`, `onDelete: Restrict`), `assigned_at`, `assigned_by`, `retired_at` (null = current), `retired_by`; partial unique index on `po_id` `WHERE retired_at IS NULL`; unique on (`po_id`, `po_number`) for the FK below |
| `PurchaseOrder` | Composite FK (`id`, `po_number`) → `purchase_order_numbers` (`po_id`, `po_number`), nullable side skips the check | `po_number` stays `@unique`; it is the current number. The FK makes the database refuse a `po_number` that the registry has not given to this PO |
| `PurchaseOrderChange` | None (JSON content only) | The `AMENDED` row `before`/`after` JSON carries `po_date` and `po_number` when they change |
| `PurchaseDocumentSequence` | None | A manual number raises `next_value` to at least `NNNN + 1` of its month (BR10) |

## Enums

No change. The number edit reuses `PurchaseOrderChangeType.AMENDED`.

## Normalization

One registry table holds current and retired numbers. Its primary key is the database constraint
for "a number is given once, ever" (BR10, BR11, D13). The partial unique index is the constraint
for "a PO has one current number". `purchase_orders.po_number` stays as the read copy of the
current number, so the list, search, sort, QC, forecast, and print reads do not change. The
before and after values with the reason stay in `purchase_order_changes`, the existing amend audit.

## Reference check

- Every write of a PO number inserts its registry row in the same transaction: the allocation at
  `ORDERED` (approve, publish) and the change action. A second insert of a used number fails on the
  primary key (P2002 → 409 "Nomor PO sudah dipakai").
- The composite FK makes the database refuse a `po_number` that is not a registry number of the
  same PO. Write order: registry row first, then `purchase_orders.po_number`. That the PO points to
  its current row (not a retired one) is a service rule of the one internal helper, with a test
  after each path. No trigger: the repo has none.
- Readers by id (QC, forecast, tracking, print) follow the new number with no change.
- Before the migration, grep `purchase_order_numbers` and `po_number` in `scripts/`, seeds, and test
  fixtures (L137). `apps/api/src/test/setup.ts` `resetDatabase()` needs the new table before
  `purchase_orders` in its delete order. Fixtures that set `po_number` directly must also insert
  the registry row, or use the shared helper.

## Migration

1. Create the table, the primary key, the partial unique index, the unique pair, and the FK to
   `purchase_orders`.
2. Backfill: insert one current row per `purchase_orders` row with a non-null `po_number`
   (`assigned_at` = `ordered_at` or `updated_at`, `assigned_by` = `ordered_by` or `'migration'`).
   Insert only; no existing row changes.
3. After the backfill, add the composite FK from `purchase_orders` (`id`, `po_number`). Model it as
   a Prisma composite relation (`fields: [id, po_number]`, `references: [po_id, po_number]`), so a
   later `migrate diff` keeps it and does not drop it. The contract-lock task checks the generated
   SQL and the order (table, backfill, FK) in the migration file. Rehearse on a clone of production first; production runs
   only `migrate deploy`.

## Delete strategy (D11)

`purchase_order_numbers`: never delete. A numbered PO is never deleted, so `Restrict` does not block
a flow. A DRAFT never has a number, so the draft hard delete is not affected.

## Data rules

| Rule | Where |
|---|---|
| A number is given once, ever (BR10, BR11) | registry primary key + service check |
| One current number per PO | partial unique index `WHERE retired_at IS NULL` |
| A manual number moves the sequence (BR10) | `UPDATE ... SET next_value = GREATEST(next_value, NNNN + 1)` in the same transaction; insert the row when the month has none |
| The PO date rule (BR2, BR3) | service, from the shared rule function |
