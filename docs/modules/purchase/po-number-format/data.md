# PO number format per PO category — Data

Status: implemented ([plan](../../../plans/2026-12-02-po-number-format.md))

One new model for the sequences of the new formats. Two derived columns on the number registry,
with one guard trigger. No stored `po_number` changes (BR15). `schema.prisma` and the migration
SQL are the source of the column types.

## Model

```mermaid
erDiagram
    purchase_orders ||--o{ purchase_order_numbers : "every number ever given"
    purchase_order_number_sequences }o..o{ purchase_order_numbers : "series key and value"
    purchase_orders ||--o{ purchase_order_decision_requests : "replay per idempotency key"
    purchase_document_sequences }o..o{ purchase_receipts : "RCV-YYYYMM sequence, unchanged"
```

## Number grammar

One grammar for the SQL functions, the backfill, and the shared TypeScript parser. One example
table tests both (AC54).

| Form | Pattern | Series key | Sequence value |
|---|---|---|---|
| General | 3 uppercase letters, a valid calendar date `YYYYMMDD`, 3 digits `001`–`999`, then optionally `-` and one uppercase letter | `<prefix>:<YYYYMMDD>` | the 3 digits |
| Fragrance | 3 uppercase letters, a valid calendar date `DDMMYYYY`, `-`, 3 digits `001`–`999` | `<prefix>:<YYYY>` | the 3 digits |
| Any other text | — | none | none |

A value `000` or a date that does not exist (`31022026`) gives no series. The general form
accepts any 3 uppercase letters, so a legacy `PRO20260827001` is in series `PRO:20260827`. The ERP
issues general-format numbers only with `POI` and `POL`, so a daily series of another prefix holds
only legacy values. A fragrance prefix may be any allowed 3 letters, `PRO` included; its yearly
series key (`PRO:2026`) never equals a daily key (`PRO:20260827`). A series key always starts with
its prefix, so two prefixes never share a series.

## Changes

| Object | Change | Rule | Status |
|---|---|---|---|
| `PurchaseOrderNumberSequence` (new, `purchase_order_number_sequences`) | One row per series key: `prefix` (3 letters), `period_key` (`YYYYMMDD` for `POI` and `POL`, `YYYY` for a fragrance prefix), `last_value` (the last automatic value; 0 before the first), `updated_at`. Primary key (`prefix`, `period_key`). Named CHECKs: `last_value` from 0 to 999; `prefix` is 3 uppercase letters; `period_key` is 4 or 8 digits | BR3–BR6 | implemented |
| `purchase_order_numbers.series_key`, `series_value` (new, nullable) | The series key and the sequence value of the number, from the grammar above. Named CHECK: both null or both set | BR5, BR10, BR14 | implemented |
| Functions `purchase_po_number_series_key(text)` and `purchase_po_number_series_value(text)` | New `IMMUTABLE` SQL functions of the grammar, used by the trigger, the backfill, and the guard lookup | BR3, BR4, BR5 | implemented |
| Trigger `purchase_order_numbers_series_guard` | `BEFORE INSERT OR UPDATE` on `purchase_order_numbers`. It always sets `series_key` and `series_value` from `po_number`; a value that a writer sends is ignored. An update that changes `po_number` or `po_id` is refused: the identity of a registry row is fixed (the application only retires rows). On an insert with a series, it first locks the owner PO row with `FOR KEY SHARE` (the lock that the FK check takes anyway), then takes `pg_advisory_xact_lock(<new namespace>, hashtext(series key and value))`, then raises `unique_violation` (23505) with the message `Nomor PO sudah dipakai: <number>` when a row of another `po_id` has the same `series_key` and `series_value`. A suffix number is checked like any other | BR5, BR14, D13, D14 | implemented |
| Function `purchase_order_numbers_equivalent_check()` (existing, from `20261126111219_po_number_six_digits`) | Redefined with `CREATE OR REPLACE`: its first statement locks the owner PO row `FOR KEY SHARE`, before its advisory lock. The rest stays. Its trigger fires before the series guard (name order), so without this its advisory lock would come before the owner lock (DESIGN r3 F1) | D14 | implemented |
| Trigger `purchase_order_numbers_delete_guard` | `BEFORE DELETE` on `purchase_order_numbers`. It refuses the delete while the owner PO row still exists. A cascade from a deleted PO passes, because the owner row is already gone when the cascade runs | BR14, BR16, D13 | implemented |
| Index on `purchase_order_numbers (series_key, series_value)` | B-tree, not unique. It serves the guard lookup and the free-value search | BR5 | implemented |
| Backfill | In the same migration, before the trigger exists: set `series_key` and `series_value` of every registry row from the two functions. It writes only the new columns | BR15, AC36 | implemented |
| `purchase_order_decision_requests` | No schema change. The change action stores its replay here with the scope `po:<po id>:amend:<actor id>` (82 characters with UUID ids; the column holds 100) | BR17 | implemented |
| `purchase_document_sequences` | No change. It keeps the Purchase receipt sequence. Its `PO` rows stay as history; nothing reads or writes them after the release | BR16 | unchanged |
| `purchase_orders.po_number_sort`, function `purchase_po_number_sort_key` | No change. A new number is its own sort key (ASSUMPTION A4) | BR16 | unchanged |
| Trigger `purchase_orders_number_registry`, trigger `purchase_order_numbers_equivalent_check` | No change | — | unchanged |

Column widths do not change: `po_number` and the registry key are `VarChar(20)`; the new numbers
have 14 and 15 characters.

## Invariants

| Invariant | Where it holds | Reason |
|---|---|---|
| An automatic value is from 1 to 999 | Service, and the CHECK on `last_value` | BR5, BR6; the CHECK stops a direct SQL write (D13) |
| Every value from 1 to `last_value` of a series is held | The automatic search takes the lowest free value above `last_value`; the guards refuse an identity change and a direct delete of a registry row; a registry row lives as long as its PO | So BR6 can search only above `last_value`. Boundary: a direct SQL delete of a numbered PO deletes its registry rows (`ON DELETE CASCADE`, [po-number-edit](../po-number-edit/data.md) D11, user decision O6). Its texts and values are then free: the automatic search does not reuse a value below `last_value`, but a manual value may take one. The application deletes only drafts, which have no number |
| One PO per sequence value of a series, for every number written after the release | Service check under the lock of the sequence row (D14), and the guard trigger with its advisory lock (D13, L321) | Not a unique index: one PO may hold one value in two numbers (BR10), and legacy pairs share one value (`POL20260930005-A`, `-B`). The backfill is not checked, so a legacy pair stays |
| A legacy number with a letter suffix holds its base value | The grammar gives it the key and value of its base number | BR5, AC38 |
| A number text is single-use | Existing primary key of `purchase_order_numbers` | po-number-edit BR11; also stops a manual number that rebuilds a retired number of the same PO (BR14) |
| The series columns match `po_number` | The trigger sets them on every insert and update, and refuses an identity change; the CHECK "both null or both set" | Every writer of the registry passes the trigger, test fixtures included (L137); a direct update cannot hide a value (AB11) |
| The form of a number that the ERP gives | Service only (shared build function) | No CHECK on `purchase_orders.po_number`: the column holds legacy forms (BR16) |
| One effect per change action key | Existing unique (`idempotency_scope`, `idempotency_key`) of `purchase_order_decision_requests`, written in the amend transaction | BR17, S11 |

## Locks

Rule (D14, L061): the sequence row of the target series is the last row lock of a number write.
After it come only the locks inside the registry insert: the owner PO row `FOR KEY SHARE` (the
transaction already holds that row `FOR UPDATE`), then the advisory lock of
`purchase_order_numbers_equivalent_check`, then the advisory lock of the series guard. Both
registry triggers take the owner row first. A write takes one sequence row only.

| Path | Locks, in order |
|---|---|
| Submit | Shared policy lock (`approval.service.ts:129`); PO and supplier `FOR UPDATE OF po, supplier` (`purchase-order.shared.ts:611-620`); PO lines; RM rows in id order (`po.service.ts:1196-1201`); allocated work order rows (`lockWorkOrders`); the sequence row; registry locks |
| Approve | PO and supplier; PO lines; RM rows in id order; allocated work order rows; the sequence row; registry locks (`approval.service.ts:277-297`) |
| Change action | PO and supplier; PO lines (`amend.service.ts:46`); when the PO date moves to another month and the PO source is not `MANUAL`: RM rows of the new month in id order (`amend.service.ts:70-75`, `po.service.ts:1333-1349`); when a line quantity changes: allocated work order rows (`amend.service.ts:183`); when a price syncs to the master: `supplier_materials` rows (`amend.service.ts:211-218`); the sequence row; registry locks |
| Direct SQL insert of a registry row | Owner PO row `FOR KEY SHARE` (first statement of both registry triggers); the advisory lock of each trigger |

So an amend and an approval that share a work order cannot wait on each other in a cycle (AB10).
A direct SQL insert for a PO that an amend holds waits on the PO row before it takes any advisory
lock, so it cannot hold an advisory lock that the amend needs (AB12).

A missing sequence row is created with `INSERT ... ON CONFLICT DO NOTHING`, then read with
`SELECT ... FOR UPDATE`: the pattern of `lockPurchaseDocumentSequences`
(`purchase/internal/purchase-order.shared.ts:695-716`). Two first approvals of one series then
queue on one row.

## Conflicts from the guard

The guard raises 23505 with the text "Nomor PO sudah dipakai". The existing predicate
`isNumberTakenError` matches that text (`purchase-order.shared.ts:806-816`), so every writer maps
it to 409 `PURCHASE_ORDER_NUMBER_TAKEN`. Inside the service, the sequence lock serializes the
writers, so the guard fires only for a direct SQL writer. The field of the 409 is the sequence
field for a manual value, and none for an automatic number ([api.md](api.md)).

## Normalization

The new sequences get their own table. Their key is a text prefix and a period of a day or a
year. `purchase_document_sequences` has an enum document type and a month key, and it still
serves the Purchase receipt number. A shared table would need a nullable or overloaded key.

The series key and value are derived from `po_number`. They are stored, not computed at read
time, because the guard and the free-value search need an index, and the rule must hold for
every writer (the pattern of `po_number_sort`).

The change action reuses the replay table of approve and submit. Its key and response shape are
the same: a PO, a scope string, and the PO detail response.

## Reference check

- Writers of the number tables outside the services (L137): `apps/api/src/test/setup.ts`
  (`resetDatabase`) and `apps/api/scripts/reset-purchase-v15.ts` clear the sequence table; both
  must clear the new table too. 18 test files write `po_number` directly, in the forms
  `PO-YYYYMM-NNNN`, `PO-YYYYMM-NNNNNN`, `POI...`, and free text such as `PO-FRM-DRILL`. A test that
  gives two POs one series value (two `POI...` numbers with one date and value) fails on the
  guard; the plan lists the files to check.
- Tests that expect `PO-YYYYMM-NNNNNN` from approve, submit, or amend, and amend tests without an
  `idempotency_key`, change with this design (the plan lists them).
- Direct deletes of registry rows (L290): `apps/api/src/test/setup.ts:67` deletes them before the
  POs; it must delete the POs and let the cascade remove the rows. `po.approval.test.ts:270`
  deletes one row of a live PO in `finally`; the test must delete that PO instead.
  `purchase-order-numbers.migration.test.ts:110-116` runs the backfill of
  `20261125050202_purchase_order_numbers` again on the fully migrated schema (CI runs
  `migrate deploy` first, `.github/workflows/sop-gate.yml:331-336`). Its `DELETE` runs while the
  owner POs exist, and its backfill inserts every numbered PO again, also legacy pairs that share a
  series value. So the test disables the delete guard and the series guard inside its own
  rolled-back transaction (`ALTER TABLE ... DISABLE TRIGGER`) before that `DELETE`, and the
  rollback restores both.
- CHECK constraints (L261): `purchase_document_sequences_next_value_check` stays; this change
  does not touch its table.
- Readers by id (`qc`, `forecast/rm`, tracking, print) follow a new number with no change.

## Migration

One migration, in this order:

1. Create `purchase_order_number_sequences` with its primary key and CHECKs.
2. Create the two series functions.
3. Add `series_key` and `series_value` to `purchase_order_numbers`, with the CHECK and the index.
4. Backfill the two columns of every existing registry row.
5. Replace the function `purchase_order_numbers_equivalent_check()` so that it locks the owner PO
   row first; its trigger stays.
6. Create the series guard and the delete guard, with their functions, after the backfill.

No sequence row is created for old data. The first automatic number of a series starts from
`last_value` 0 and skips every held value (BR5, AC9, AC38). Rehearse the migration on a clone of
production first; production runs only `migrate deploy`.

## Delete strategy (D11)

`purchase_order_number_sequences`: never deleted by the application (a counter). The registry
columns follow their row; the registry strategy does not change
([po-number-edit/data.md](../po-number-edit/data.md)). Replay rows follow their PO (existing
`onDelete: Cascade`).
