# Purchase — PO month and PO number edit — Data

Status: planned (docs/plans/2026-11-25-po-number-edit.md)

## Model

```mermaid
erDiagram
    purchase_orders ||--o{ purchase_order_retired_numbers : "retired numbers"
    purchase_orders ||--o{ purchase_order_changes : "AMENDED rows"
    purchase_document_sequences }o..o{ purchase_orders : "PO-YYYYMM sequence"
```

## Models

| Model | Change | Fields (names only; `schema.prisma` is the source) |
|---|---|---|
| `PurchaseOrderRetiredNumber` (new, `purchase_order_retired_numbers`) | New | `po_number` (primary key, same length as `purchase_orders.po_number`), `po_id` (FK → `purchase_orders`, `onDelete: Restrict`), `retired_at`, `retired_by`; index on `po_id` |
| `PurchaseOrder` | None | `po_number` stays `@unique`; `po_date` unchanged |
| `PurchaseOrderChange` | None (JSON content only) | The `AMENDED` row `before`/`after` JSON carries `po_date` and `po_number` when they change |
| `PurchaseDocumentSequence` | None | A manual number raises `next_value` to at least `NNNN + 1` of its month (BR10) |

## Enums

No change. The number edit reuses `PurchaseOrderChangeType.AMENDED`.

## Normalization

The retired number is its own table, not a JSON field, because the integration lookup and the
uniqueness check read it by value (BR10, BR11). The before and after values with the reason stay
in `purchase_order_changes`, the existing audit of amend.

## Reference check

- `po_number` of `purchase_orders` and `po_number` of `purchase_order_retired_numbers` must never
  hold the same value. One database constraint cannot span two tables. The service keeps it: every
  write of a number takes the row lock of the sequence of that number's month first (see
  `flow.md`), then checks both tables.
- Readers by id (QC, forecast, tracking, print) follow the new number with no change.
- Before the migration, grep `purchase_order_retired_numbers` and `po_number` in `scripts/`,
  seeds, and test fixtures (L137). `apps/api/src/test/setup.ts` `resetDatabase()` needs the new
  table before `purchase_orders` in its delete order.

## Delete strategy (D11)

`purchase_order_retired_numbers`: never delete. A numbered PO is never deleted, so `Restrict`
does not block a flow. A DRAFT never has a number, so the draft hard delete is not affected.

## Data rules

| Rule | Where |
|---|---|
| A retired number is never reused (BR11) | service check under the month sequence lock + primary key |
| A manual number moves the sequence (BR10) | `UPDATE ... SET next_value = GREATEST(next_value, NNNN + 1)` in the same transaction; insert the row when the month has none |
| The PO date rule (BR2, BR3) | service, from the shared rule function |
| The migration adds only a table | No backfill; no existing row changes (production data stays) |
