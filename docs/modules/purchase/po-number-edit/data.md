# Purchase — PO month and PO number edit — Data

Status: implemented on the feature branch ([plan](../../../plans/2026-11-25-po-number-edit.md)).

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
| `PurchaseOrderNumber` (new, `purchase_order_numbers`) | New registry of every PO number ever given | `po_number` (primary key, same length as `purchase_orders.po_number`), `po_id` (FK → `purchase_orders`, `onDelete: Cascade`, user decision O6), `current_po_id` (equals `po_id` while current, null when retired), `assigned_at`, `assigned_by`, `retired_at` (null = current), `retired_by`; unique on `current_po_id` (one current number per PO; nulls do not collide); named CHECKs `(retired_at IS NULL) = (current_po_id IS NOT NULL)` and `current_po_id IS NULL OR current_po_id = po_id`; index on `po_id` |
| `PurchaseOrder` | Trigger only (no column change) | `po_number` stays `@unique`, the current number. The trigger below keeps the registry in step with it |
| `PurchaseOrderChange` | None (JSON content only) | The `AMENDED` row `before`/`after` JSON carries `po_date` and `po_number` when they change |
| `PurchaseDocumentSequence` | None | A manual number raises `next_value` to at least `NNNN + 1` of its month (BR10) |

## Trigger `purchase_orders_number_registry` (migration SQL, plan note)

`AFTER INSERT OR UPDATE OF po_number ON purchase_orders FOR EACH ROW`, only when the number
changes (`OLD.po_number IS DISTINCT FROM NEW.po_number`, or an insert with a non-null number):

1. When the old number is not null: set `retired_at` = `NOW() AT TIME ZONE 'UTC'`, `retired_by` =
   `NEW.updated_by`, and `current_po_id` = null on its registry row.
2. When the new number is not null: insert its registry row as current: `po_number` =
   `NEW.po_number`, `po_id` = `current_po_id` = `NEW.id`, `assigned_at` =
   `NOW() AT TIME ZONE 'UTC'`, `assigned_by` = `NEW.updated_by`.

The actor source is `purchase_orders.updated_by`. It is NOT NULL, and every writer sets it in the
same statement: approve and publish (`approval.service.ts:74-75`, the actor email), the change
action (amend sets `updated_by`), and a direct insert (a fixture sets `created_by` and
`updated_by`). The time uses the convention of `purchase_document_sequences`
(`purchase-order.shared.ts:695`). `assigned_at` and `assigned_by` are NOT NULL with no database
default, so a writer that bypasses the trigger fails instead of storing an unknown actor. A number that the registry already holds, current or retired, fails on the primary
   key (SQLSTATE `23505`) and rolls back the whole write.

Why a trigger: every writer of `po_number` gets the invariant with no change. This covers the
allocation at `ORDERED`, the change action, and the 19 test files that create numbered POs
directly (plan finding). The precedent is `20261124092525_session_revocation_time`. The rule "a
number is given once, ever" is the registry primary key (D13). The trigger only routes each write
through that key.

## Enums

No change. The number edit reuses `PurchaseOrderChangeType.AMENDED`.

## Normalization

One registry table holds current and retired numbers. Its primary key is the database constraint
for "a number is given once, ever" (BR10, BR11, D13). The unique `current_po_id` with the CHECKs
is the constraint for "a PO has one current number". `purchase_orders.po_number` stays as the read
copy of the current number, so the list, search, sort, QC, forecast, and print reads do not
change. The before and after values with the reason stay in `purchase_order_changes`, the
existing amend audit.

## Reference check

- The service still checks a manual number against the registry before the write, to return a
  field error. The trigger and the primary key are the last guard (`23505` → 409 "Nomor PO sudah
  dipakai"). The plan task checks how Prisma surfaces a `23505` raised inside a trigger.
- A test sets a PO number back to one of its retired numbers and expects the database to refuse
  it (design r2 F1).
- Readers by id (QC, forecast, tracking, print) follow the new number with no change.
- `apps/api/src/test/setup.ts` `resetDatabase()` keeps the line that deletes `purchaseOrderNumber`
  rows before `purchaseOrder` rows (design r2 F5). With `Cascade` it is no longer required, and no
  other test cleanup or `apps/api/scripts/reset-purchase-v15.ts` needs a change.

## Migration

1. Create the table, the primary key, the unique `current_po_id`, the two named CHECKs, the index,
   and the FK to `purchase_orders`.
2. Backfill: insert one current row per `purchase_orders` row with a non-null `po_number`
   (`current_po_id` = `id`, `assigned_at` = `ordered_at` or `updated_at`, `assigned_by` =
   `ordered_by` or `'migration'`). Insert only; no existing row changes. Rehearse on a clone of
   production first; production runs only `migrate deploy`.
3. Create the trigger function and the trigger after the backfill.

## Delete strategy (D11)

`purchase_order_numbers`: the application never deletes a row. The FK `po_id` is `ON DELETE CASCADE`
(user decision 2026-11-25, O6): the application deletes only drafts (`deleted-draft.service.ts:158`),
and a draft has no number, so no registry row is lost through the application. Only a direct SQL
delete of a numbered PO, or the dev reset script `reset-purchase-v15.ts` (which also resets the
sequences), removes its numbers; then those numbers can be given again. The first choice was
`Restrict`; it made 50 test files and the dev reset script fail on every PO delete (be track
checkpoint, O6).

## Data rules

| Rule | Where |
|---|---|
| A number is given once, ever (BR10, BR11) | registry primary key + service check |
| One current number per PO | unique `current_po_id` + CHECKs |
| Every number write goes through the registry | trigger `purchase_orders_number_registry` |
| A manual number moves the sequence (BR10) | `UPDATE ... SET next_value = GREATEST(next_value, NNNN + 1)` in the same transaction; insert the row when the month has none |
| The PO date rule (BR2, BR3) | service, from the shared rule function |
