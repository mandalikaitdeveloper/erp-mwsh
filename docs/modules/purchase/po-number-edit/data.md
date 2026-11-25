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
| `PurchaseOrderNumber` (new, `purchase_order_numbers`) | New registry of every PO number ever given | `po_number` (primary key, same length as `purchase_orders.po_number`), `po_id` (FK → `purchase_orders`, `onDelete: Restrict`), `current_po_id` (equals `po_id` while current, null when retired), `assigned_at`, `assigned_by`, `retired_at` (null = current), `retired_by`; unique on `current_po_id` (one current number per PO; nulls do not collide); unique on (`current_po_id`, `po_number`) as the FK target; named CHECKs: `(retired_at IS NULL) = (current_po_id IS NOT NULL)` and `current_po_id IS NULL OR current_po_id = po_id`; index on `po_id` |
| `PurchaseOrder` | Composite FK (`id`, `po_number`) → `purchase_order_numbers` (`current_po_id`, `po_number`); a null `po_number` skips the check (`MATCH SIMPLE`) | `po_number` stays `@unique`; it is the current number. The FK makes the database refuse a `po_number` that is not the current registry number of this PO, so a retired number cannot come back (design r2 F1) |
| `PurchaseOrderChange` | None (JSON content only) | The `AMENDED` row `before`/`after` JSON carries `po_date` and `po_number` when they change |
| `PurchaseDocumentSequence` | None | A manual number raises `next_value` to at least `NNNN + 1` of its month (BR10) |

## Enums

No change. The number edit reuses `PurchaseOrderChangeType.AMENDED`.

## Normalization

One registry table holds current and retired numbers. Its primary key is the database constraint
for "a number is given once, ever" (BR10, BR11, D13). The unique `current_po_id` is the
constraint for "a PO has one current number"; the CHECKs tie it to `retired_at` and `po_id`. `purchase_orders.po_number` stays as the read copy of the
current number, so the list, search, sort, QC, forecast, and print reads do not change. The
before and after values with the reason stay in `purchase_order_changes`, the existing amend audit.

## Reference check

- Every write of a PO number inserts its registry row in the same transaction: the allocation at
  `ORDERED` (approve, publish) and the change action. A second insert of a used number fails on the
  primary key (P2002 → 409 "Nomor PO sudah dipakai").
- The composite FK makes the database refuse a `po_number` that is not the current registry number
  of the same PO. No trigger is needed; plain constraints keep the rule visible in `schema.prisma`.
- Write order at `ORDERED`: insert the current registry row, then set `purchase_orders.po_number`.
- Write order at a number change, one transaction: (1) set `purchase_orders.po_number` to null,
  (2) retire the old registry row (`retired_at`, `retired_by`, `current_po_id` = null), (3) insert the
  new current row, (4) set `purchase_orders.po_number` to the new number. Each statement passes the
  FK, the unique `current_po_id`, and the CHECKs at once; no deferred constraint is needed.
- Readers by id (QC, forecast, tracking, print) follow the new number with no change.
- Before the migration, grep `purchase_order_numbers` and `po_number` in `scripts/`, seeds, and test
  fixtures (L137). `apps/api/src/test/setup.ts` `resetDatabase()` needs the new table before
  `purchase_orders` in its delete order. The two FKs restrict each other, so the reset runs:
  `purchase_orders.po_number` to null (`updateMany`), then `purchaseOrderNumber.deleteMany()`, then the
  existing PO deletes (design r2 F5). Fixtures that set `po_number` directly must also insert the
  registry row, or use the shared helper.

## Migration

1. Create the table, the primary key, the unique `current_po_id`, the unique pair, the two named
   CHECKs, and the FK to `purchase_orders`.
2. Backfill: insert one current row per `purchase_orders` row with a non-null `po_number`
   (`current_po_id` = `id`, `assigned_at` = `ordered_at` or `updated_at`, `assigned_by` =
   `ordered_by` or `'migration'`).
   Insert only; no existing row changes.
3. After the backfill, add the composite FK from `purchase_orders` (`id`, `po_number`). Model it as
   a Prisma composite relation (`fields: [id, po_number]`, `references: [current_po_id, po_number]`), so a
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
| One current number per PO | unique `current_po_id` + CHECKs |
| A PO shows only its current number | composite FK to (`current_po_id`, `po_number`) |
| A manual number moves the sequence (BR10) | `UPDATE ... SET next_value = GREATEST(next_value, NNNN + 1)` in the same transaction; insert the row when the month has none |
| The PO date rule (BR2, BR3) | service, from the shared rule function |
