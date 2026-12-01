# PO number format per PO category — Data

Status: planned (plan pending)

One new model for the sequences of the new formats. Two derived columns on the number registry,
with one guard trigger. No stored `po_number` changes (BR15). `schema.prisma` and the migration
SQL are the source of the column types.

## Model

```mermaid
erDiagram
    purchase_orders ||--o{ purchase_order_numbers : "every number ever given"
    purchase_order_number_sequences }o..o{ purchase_order_numbers : "prefix and sequence period"
    purchase_document_sequences }o..o{ purchase_receipts : "RCV-YYYYMM sequence, unchanged"
```

## Changes

| Object | Change | Rule | Status |
|---|---|---|---|
| `PurchaseOrderNumberSequence` (new, `purchase_order_number_sequences`) | One row per number prefix and sequence period: `prefix` (3 letters), `period_key` (`YYYYMMDD` for `POI` and `POL`, `YYYY` for a fragrance prefix), `last_value` (the last automatic value; 0 before the first), `updated_at`. Primary key (`prefix`, `period_key`). Named CHECKs: `last_value` from 0 to 999; `prefix` is 3 uppercase letters; `period_key` is 4 or 8 digits | BR3–BR6 | planned |
| `purchase_order_numbers.series_key`, `series_value` (new, nullable) | The prefix and sequence period of a number, and its sequence value. Example: `POL20260930005-A` → `POL:20260930`, 5; `FOM22092026-026` → `FOM:2026`, 26. Null for a number with no series form (`PO-202611-000124`, `ALK120260506`, `PRO2026051801`). Named CHECK: both null or both set. A trigger writes them; the application never writes them | BR5, BR10, BR14 | planned |
| Function `purchase_po_number_series_key(text)` and `purchase_po_number_series_value(text)` | New `IMMUTABLE` SQL functions, so the rule exists once for the trigger, the backfill, and the index. General form: 3 uppercase letters, 8 digits, 3 digits, optional `-` and one uppercase letter. Fragrance form: 3 uppercase letters, `DDMMYYYY`, `-`, 3 digits | BR3, BR4, BR5 | planned |
| Trigger `purchase_order_numbers_series_guard` | `BEFORE INSERT` on `purchase_order_numbers`. It fills the two columns. For a number with a series form and no letter suffix, it takes `pg_advisory_xact_lock(<new namespace>, hashtext(series key and value))`, then raises `unique_violation` (23505) when a row of another `po_id` has the same `series_key` and `series_value` | BR5, BR14, D13, D14 | planned |
| Index on `purchase_order_numbers (series_key, series_value)` | B-tree, not unique. It serves the guard lookup and the free-value search | BR5 | planned |
| Backfill | In the same migration: set `series_key` and `series_value` of every registry row from the two functions. It writes only the new columns. No trigger fires on this update | BR15, AC36 | planned |
| `purchase_document_sequences` | No change. It keeps the Purchase receipt sequence. Its `PO` rows stay as history; nothing reads or writes them after the release | BR16 | unchanged |
| `purchase_orders.po_number_sort`, function `purchase_po_number_sort_key` | No change. A new number is its own sort key (ASSUMPTION A4) | BR16 | unchanged |
| Trigger `purchase_orders_number_registry`, trigger `purchase_order_numbers_equivalent_check` | No change | — | unchanged |

Column widths do not change: `po_number` and the registry key are `VarChar(20)`; the new numbers
have 14 and 15 characters.

## Invariants

| Invariant | Where it holds | Reason |
|---|---|---|
| An automatic value is from 1 to 999 | Service, and the CHECK on `last_value` | BR5, BR6; the CHECK stops a direct SQL write (D13) |
| One PO per sequence value of a prefix and sequence period, for every number given after the release | Service check under the lock of the sequence row (D14), and the guard trigger with its advisory lock (D13, L321) | Not a unique index: one PO may hold one value in two numbers (a fragrance date change, BR10), and two legacy POs share one value (`POL20260930005-A`, `-B`). The trigger checks only an insert without a suffix, so a legacy row never fails |
| A legacy number with a letter suffix holds its base value | The series functions give it the key and value of its base number | BR5, AC38: the guard and the free-value search both see the value as held |
| A number text is single-use | Existing primary key of `purchase_order_numbers` | Unchanged |
| The series columns match `po_number` | Trigger above; CHECK "both null or both set" | Every writer of the registry passes the trigger, test fixtures included (L137) |
| The form of a number that the ERP gives | Service only (shared build function) | No CHECK on `purchase_orders.po_number`: the column holds legacy forms (BR16) |

Lock order of every number write (D14, L061): the PO row, then the one sequence row of the target
prefix and sequence period, then the advisory locks inside the registry insert. The two registry
triggers fire in name order (`..._equivalent_check`, then `..._series_guard`), so every writer
takes them in one order. A write takes one sequence row only, so two writes cannot wait on each
other.

## Normalization

The new sequences get their own table. Their key is a text prefix and a period of a day or a
year. `purchase_document_sequences` has an enum document type and a month key, and it still
serves the Purchase receipt number. A shared table would need a nullable or overloaded key.

The series key and value are derived from `po_number`. They are stored, not computed at read
time, because the guard and the free-value search need an index, and the rule must hold for
every writer (the pattern of `po_number_sort`).

## Reference check

- Writers of the number tables outside the services (L137): `apps/api/src/test/setup.ts`
  (`resetDatabase`) and `apps/api/scripts/reset-purchase-v15.ts` clear the sequence table; both
  must clear the new table too. 18 test files write `po_number` directly, in the forms
  `PO-YYYYMM-NNNN`, `PO-YYYYMM-NNNNNN`, `POI...`, and free text such as `PO-FRM-DRILL`; none
  gives two POs one series value, so the guard does not change them.
- Tests that expect `PO-YYYYMM-NNNNNN` from approve, submit, or amend change with the generator
  (the plan lists them).
- CHECK constraints (L261): `purchase_document_sequences_next_value_check` stays; this change
  does not touch its table.
- Readers by id (`qc`, `forecast/rm`, tracking, print) follow a new number with no change.

## Migration

One migration, in this order:

1. Create `purchase_order_number_sequences` with its primary key and CHECKs.
2. Create the two series functions.
3. Add `series_key` and `series_value` to `purchase_order_numbers`, with the CHECK and the index.
4. Backfill the two columns of every existing registry row.
5. Create the guard trigger function and the trigger, after the backfill.

No sequence row is created for old data. The first automatic number of a prefix and sequence
period starts from `last_value` 0 and skips every held value (BR5, AC9, AC38). Rehearse the
migration on a clone of production first; production runs only `migrate deploy`.

## Delete strategy (D11)

`purchase_order_number_sequences`: never deleted by the application (a counter). The registry
columns follow their row; the registry strategy does not change
([po-number-edit/data.md](../po-number-edit/data.md)).
