# QC final decision (S4) — data

Status: implemented; change 2026-12-19 (supplier batch): implemented (docs/plans/2026-12-19-qc-supplier-batch.md); change 2026-12-19 (BA number and defect photos): implemented (docs/plans/2026-12-19-qc-ba-number-photos.md); change 2026-12-21 (back-merge on items, item ledger delta below): implemented ([plan](../../../plans/2026-12-21-back-merge-qc-final-decision.md)); change 2026-12-21 (internal batch number): implemented (docs/plans/2026-12-21-qc-receipt-batch-per-row.md); change 2026-12-22 (automatic SJ number): implemented (docs/plans/2026-12-22-qc-auto-sj.md). Base tables: [lot-inspection data](../lot-inspection/data.md), [lot-release data](../lot-release/data.md).

The text below is the #995 design from `main`. On `staging` it reads RM and FG where the next section says items. Read "Item ledger delta (back-merge 2026-12-21)" first: it wins where the two differ.

## Changes

| Table or enum | Change | Rule |
|---|---|---|
| `QCCountOutcome` | new enum: `RECHECK`, `HOLD`, `RELEASED` | BR4 |
| `qc_counts.outcome` | `QCCountOutcome`, required, default `RELEASED`. Every present count is a Release | BR4 |
| `qc_decisions.ba_number` | text, unique, only with `HOLD` (lot-inspection BR51). A new value has the form `BA-QC-KUA-YY-MM-DD-NNN`, an older one `BAH-YYYYMM-NNNNN` (BR48, BR49; no migration) | BR48 |
| `qc_counts.ba_number` | text, unique, only with `HOLD`. A new value has the form `BA-QC-KTS-YY-MM-DD-NNN`, an older one `BAK-YYYYMM-NNNNN` (BR48, BR49; no migration, the column holds 30 characters) | BR7 |
| `QCDecisionResult` | new values `RECHECK` and `RELEASED`. `DECIDED` is the final decision | BR12, BR14 |
| `QCAttachmentOwnerType` | new value `COUNT` | BR7 |
| `qc_attachments.count_id` | foreign key to `qc_counts`, with an index on (`count_id`, `deleted_at`) | BR7 |
| `qc_lot_box_lines` | new table: the boxes of the Packing List per lot (`position`, `box_content_qty`, `box_count`), with a foreign key to `qc_lots`. A lot from before the release has no row | BR22 |
| `QCHandoverStatus` | new value `SENT` | BR37 |
| `qc_handover_items.received_qty` | new, null until the receipt. The lines of posted documents get their `qty` | BR38 |
| `qc_handovers.difference_reason` | new, up to 500 characters | BR38 |
| `qc_lots.allocated_good_qty` | in use again: the GOOD of documents that wait | BR37 |
| `qc_lot_batch_changes` | implemented: new table, one row per batch change: `slug` (unique), `lot_id` (foreign key to `qc_lots`, Restrict; the Incoming comes through the lot), `old_value` (text up to 100, nullable), `new_value` (text up to 100), `changed_by`, `changed_by_id`, `changed_at`. Delete strategy: never (history, D11) | BR45 |
| `qc_lots` (`incoming_item_id`, `supplier_batch`) | implemented: new unique index `qc_lots_item_supplier_batch_key`, without `WHERE`; NULL values are distinct (I12) | BR47 |
| `qc_lots` | implemented: trigger `qc_lots_closed_batch_guard` before an update of `supplier_batch` (I15); CHECK `qc_lots_supplier_batch_check` (I17) | BR42, BR44 |
| `qc_incomings.internal_batch_number` | implemented 2026-12-21: text up to 100, nullable, unique index `qc_incomings_internal_batch_number_key` (NULL values distinct); the pattern CHECK of I17; set once (I19). Old rows stay NULL | BR57, BR59 |
| `qc_lots.supplier_batch_internal` | implemented 2026-12-21: boolean, required, default false. Old rows get false, so no old lot gets the mark (L223) | BR60 |
| `qc_lot_batch_changes.old_internal`, `new_internal` | implemented 2026-12-21: boolean, required, default false: the mark of the old and the new value. Old rows get false | BR60, BR62 |
| `qc_incomings.delivery_note_number_internal` | implemented (docs/plans/2026-12-22-qc-auto-sj.md): boolean, required, default false. Old rows get false, so no old SJ number gets the mark (L223) | BR67, BR69 |

## Invariants

| ID | Invariant | Where |
|---|---|---|
| I1 | A `RECHECK` or `HOLD` count has `delta_qty` 0 and no posting group. Only `HOLD` has a `ba_number` | CHECKs `qc_counts_quantity_check`, `qc_counts_posting_check`, and `qc_counts_outcome_check` |
| I2 | A `RECHECK` or `RELEASED` decision has no quantity, no posting group, no held quantity, and no BA number | CHECK `qc_decisions_quantity_check` |
| I3 | Only a count or a decision owns `BERITA_ACARA` files, and it owns no other type | CHECKs of `qc_attachments` |
| I4 | `counted_at` is set only by a `RELEASED` count | service, under the lot lock |
| I5 | At most 3 `RECHECK` rows per lot and per check, without the corrected ones | service, under the lot lock |
| I6 | A line of `qc_lot_box_lines` has a position, contents, and at least one box. It never changes after the save | CHECK `qc_lot_box_lines_values_check`, trigger `qc_lot_box_lines_frozen_guard` |
| I7 | The lines of a lot add up to its `received_qty` | `@erp/shared` request schema; `received_qty` never changes |
| I8 | An arrival past the receive has an active `PACKING_LIST` file. An older arrival that never had one keeps the Surat Jalan rule | service, under the row lock; function `qc_arrival_delivery_note_document_check` at commit, for a row with `delivery_note_document_required` = true (BR15 names). The receive always sets it |
| I9 | A `SENT` document has a sender, and no receipt and no posting | CHECK `qc_handovers_sent_check` |
| I10 | A received quantity is from 0 to the sent quantity | CHECK `qc_handover_items_received_qty_check` |
| I11 | The sender is never the receiver. The person who released the lot is checked in the service | CHECK `qc_handovers_receiver_check`, service |
| I12 | Two lots of one item never have the same supplier batch. Closed lots count too. Lots without a batch do not count | unique index `qc_lots_item_supplier_batch_key` on (`incoming_item_id`, `supplier_batch`): PostgreSQL treats NULL values as distinct, so it needs no `WHERE`, and `schema.prisma` shows it as `@@unique`. The service checks it first under the lot locks, for the field message |
| I13 | A batch change row has another new value than its old value. The old value is NULL or a batch value of I17; the new value is a batch value of I17 | CHECK `qc_lot_batch_changes_values_check`: the pattern of I17 on both columns, and `new_value IS DISTINCT FROM old_value` |
| I14 | A batch change row never changes and is never deleted | trigger `qc_lot_batch_changes_frozen_guard` on its own function of the same name, with the behavior of I6 |
| I15 | The batch of a closed lot does not change. A lot is open while `qc_lots.hold_qty` > 0. A final decision, a `REJECT_LOT`, and a receipt correction set it to 0 (`incoming-receive-correction.shared.ts:91`). An older lot with a part decision and an undecided rest (BR13) stays open | trigger `qc_lots_closed_batch_guard`: an update that changes `supplier_batch` of a row whose old `hold_qty` is 0 raises a check violation. The service checks it first under the lot lock, for the message; the shared `isLotBatchOpen` gives the same answer to the web |
| I16 | A final decision or a `REJECT_LOT` needs a supplier batch on the lot | service, under the lot lock, before any posting |
| I17 | The stored supplier batch is NULL, or 1 to 100 characters that start and end with a character that is not whitespace. Whitespace is the set that JavaScript `trim` removes (ECMAScript WhiteSpace and LineTerminator): space, tab, line breaks, U+00A0, and the other Unicode spaces. Whitespace inside the value is valid. The receipt stores the trimmed batch of the request, or NULL when the request gives none. A swap sets the changed lots to NULL for a moment inside its transaction | CHECK `qc_lots_supplier_batch_check` (`supplier_batch IS NULL OR supplier_batch ~ '^[^\t\n\v\f\r    -     　﻿](.*[^\t\n\v\f\r    -     　﻿])?$'`); `VARCHAR(100)` bounds the length. The shared field schema trims the same set first, so a valid request never meets the CHECK |
| I18 | An internal batch number belongs to one Incoming | unique index `qc_incomings_internal_batch_number_key`. The service checks it first under an advisory lock on the number, after the Incoming lock, for the field message (BR59) |
| I19 | The internal number of an Incoming is set once: NULL to a value. It never changes and never goes back to NULL. When it is set, no lot of the Incoming without the mark has that text as its batch | trigger `qc_incomings_internal_batch_guard` before an update of `internal_batch_number`: it refuses a change of a set value, and on NULL to a value it reads the lots of the Incoming for that text. The update holds the row lock of the Incoming, so a lot write that reads the Incoming `FOR SHARE` (I20) waits for it |
| I20 | A lot with `supplier_batch_internal` has a batch, and that batch equals `internal_batch_number` of its Incoming. A lot without the mark never has a batch equal to that number | CHECK `qc_lots_internal_batch_check` (`NOT supplier_batch_internal OR supplier_batch IS NOT NULL`); trigger `qc_lots_internal_batch_guard` before an insert or an update of `supplier_batch`, `supplier_batch_internal`, or `incoming_id`, which reads the Incoming row `FOR SHARE`; an update of `incoming_id` is refused. The service sets the Incoming number before it writes the lots, and refuses a number equal to a supplier batch of the Incoming (ASSUMPTION 3) |
| I21 | A batch change row with `old_internal` has an old value. A row never has both marks, because an Incoming has one number (I19). A marked value equals the number of the Incoming of the lot | CHECK `qc_lot_batch_changes_internal_check` (`(NOT old_internal OR old_value IS NOT NULL) AND NOT (old_internal AND new_internal)`); trigger `qc_lot_batch_changes_internal_guard` before an insert, which reads the Incoming through the lot. Old rows have both marks false |
| I22 | `delivery_note_number_internal` is true only for a receipt that used "Tidak ada nomor SJ". Then the SJ number equals `internal_batch_number`, the SJ date is set, and the receipt exists. Equal texts without the mark prove nothing: an older receipt could store them, and its SJ number stays fixed | implemented (docs/plans/2026-12-22-qc-auto-sj.md): CHECK `qc_incomings_internal_delivery_note_check` (`NOT delivery_note_number_internal OR (delivery_note_number IS NOT NULL AND delivery_note_date IS NOT NULL AND internal_batch_number IS NOT NULL AND receipt_id IS NOT NULL AND delivery_note_number = internal_batch_number)`). A waiting row has no receipt, so it never commits the mark; a cancelled one keeps its receipt after a full correction |
| I23 | Before the receipt, the SJ number and date can change. After it, they change once: from the mark to a number without the mark that differs from the internal number, with a date. The new number follows the text rule of I17: 1 to 100 characters, no whitespace at the ends. A cancelled Incoming never changes them. The mark never becomes true after the receipt | implemented (docs/plans/2026-12-22-qc-auto-sj.md): trigger `qc_incomings_delivery_note_guard` before an update of `delivery_note_number`, `delivery_note_date`, or `delivery_note_number_internal` that changes one of them. It reads the old status, so the receive writes the SJ data while the status is still `AWAITING_RECEIPT`, as today, and the mark with the receipt and the status. The service checks first, under the Incoming lock, for the message |

I8 replaces I1 and I3 of [arrival-document](../arrival-document/data.md). `qc_counts.opened_box_reason` stays for older counts; a new count leaves it empty.

`actual_qty` of a `RECHECK` or `HOLD` count keeps what QC counted. `qc_counts_reason_check` already accepts it.

## Normalization (change 2026-12-19)

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `QCLotBatchChange` (`qc_lot_batch_changes`), implemented | `id`, `slug` | `lot_id`, `old_value`, `new_value`, `changed_by`, `changed_by_id`, and `changed_at` depend on the row only. The Incoming comes through `lot_id`, so the row stores no `incoming_id`. `changed_by` (email) and `changed_by_id` are a snapshot of the account at the change, as `QCAuditEvent.actor_email`; a later rename of the account does not change the history | BCNF |

## Normalization (change 2026-12-21)

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `QCIncoming` (`qc_incomings`), `internal_batch_number` | `id`, `slug`, `incoming_number`, `internal_batch_number` (a candidate key when not NULL) | the number is a fact of the Incoming: one per Incoming (BR57), one Incoming per number (BR59). Storing it on each lot only would repeat it and could not hold "one per Incoming" | BCNF |
| `QCLot` (`qc_lots`), `supplier_batch_internal` | `id`, `slug`, `lot_code` | the mark depends on the lot: two lots of one Incoming can differ (a supplier batch and the internal number). `supplier_batch` repeats the Incoming number on a marked lot on purpose: the batch reads, the unique index I12, the batch gate I16, and the prints keep one column. I20 keeps the copy equal | 3NF with a guarded copy |

## Normalization (change 2026-12-22)

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `QCIncoming` (`qc_incomings`), `delivery_note_number_internal` | `id`, `slug`, `incoming_number` | the mark says how the receipt got its number. Equal texts do not decide it (I22), so it is a fact of the row | 3NF with a guarded copy: `delivery_note_number` repeats the internal number while the mark is true |

## Calculation rules

Pure functions in `packages/shared/src/qc/incoming/final-decision-calculation.ts`, with scaled integers (D07):

- Reject kuantitas = max(0, received − counted).
- Good = undecided quantity − Reject kualitas. The undecided quantity is the counted quantity, so Reject kuantitas is already out.
- Total Good = Good − samples. Total Reject = Reject kuantitas + Reject kualitas + samples.
- Reject kualitas = the sample defects + the sorted defects that no decision rejected yet. A Cek ulang and a corrected decision do not count.

`lotSteps(lot)` gives the state of each step: `count` and `quality` are `OPEN`, `HOLD`, or `DONE`; `final` is `WAITING`, `READY`, or `DONE` (BR28).

## Migrations

1. `<ts>_qc_check_outcome_enum_values`: the new enum values, alone (PostgreSQL cannot use them in the same transaction).
2. `<ts>_qc_check_outcome`: the enum, the columns, the index, the keys, and the CHECKs. It changes no row and removes no row.
3. `20261217100000_qc_lot_box_lines`: the table of BR22 with its key, CHECK, and trigger. It changes no row.
4. `20261217120000_qc_receive_packing_list` (on `staging`: `20261221090800`): drops the CHECK `qc_incomings_sj_after_receipt_check` and changes the function of I8. It
   changes no row. A rollback fails while a received arrival has no SJ number, because the old CHECK refuses that row.
5. `20261217140000_qc_handover_sent_status`: the enum value `SENT`, alone.
6. `20261217140100_qc_handover_receipt`: the two columns and the CHECKs I9 to I11. It fills `received_qty` of the posted documents.
   It fails when an old document has the same sender and receiver; the production dump of 2026-12-16 has none. Before a rollback of
   the API, receive or reverse every `SENT` document, because the old API does not know that status.
7. `20261219090000_qc_lot_batch_changes` (implemented): the table with its key, slug, index on (`lot_id`, `changed_at`), CHECK, and trigger; the
   unique index of I12; the trigger of I15; the CHECK of I17. Before the CHECK, it counts the lots whose batch breaks the pattern
   of I17 and fails when the count is not 0; the copy of production on 2026-12-19 has none. It adds no enum value: the audit event of a batch change is `INCOMING_UPDATED`. It changes no row. It fails when
   two lots of one item have the same batch; the copy of production on 2026-12-19 has no batch at all. It is forward-only: a
   rollback of the API keeps the table and the index, and the older API does not read them. Never drop the table after a batch
   change exists, because its rows are the history of BR45 (I14).
8. `<ts>_qc_internal_batch` (implemented 2026-12-21): the column `qc_incomings.internal_batch_number` with its unique index, CHECK, and
   trigger (I18, I19); `qc_lots.supplier_batch_internal` with its CHECK and trigger (I20); the two columns of `qc_lot_batch_changes`
   with their CHECK and trigger (I21). Defaults give every old row false or NULL, so it changes no meaning of a row. It adds no enum
   value. It is forward-only: an older API ignores the columns. An older API that changes the batch of a marked lot fails closed: its
   first write sets the batch to NULL and keeps the mark, so I20 refuses it, and nothing changes. An older API that sets an unmarked lot
   to the text of the Incoming number is refused by I20 too. A rollback of the API therefore blocks these two batch changes only; every
   other change and every other command works. The audit event of an internal number
   stays `INCOMING_UPDATED` (batch change) or the receive event.
9. `20261222230000_qc_internal_sj` (implemented (docs/plans/2026-12-22-qc-auto-sj.md)): the column `qc_incomings.delivery_note_number_internal` with the CHECK of I22 and the
   trigger of I23. The default gives every old row false, so it changes no meaning of a row. It is forward-only. After a rollback of the API,
   the older API ignores the column: it receives goods with a real number as before, and it has no writer of the SJ data after the receipt.
   Its screens show an internal number without the mark. The CHECK `qc_incomings_sj_after_receipt_check` is gone since migration 4.

## Item ledger delta (back-merge 2026-12-21)

Status: implemented ([plan](../../../plans/2026-12-21-back-merge-qc-final-decision.md), branch `feature/qc-back-merge-items`; BR1–BR16). The #995 tables, columns, CHECKs, and invariants above stay as `main` has them (BR9). This section lists only what differs on `staging`.

### Stock identity and ledger

| Topic | `main` (#995) | `staging` after the back-merge | Rule |
|---|---|---|---|
| Stock identity | RM and FG rows, `rm_stocks` and `fg_stocks` | Items: `items`, the item stock balances, and the item stock movements. A lot names its item (`qc_lots.item_id`, `item_type`) | BR2 |
| Ledger calls | `postStockEntries`, `lockStockWarehouse` in `lib/stock-ledger.ts` (deleted on `staging`) | Adapter `postQcLotStock` and `postQcReceiptRows` in `qc/internal/qc-item-stock.shared.ts`, on `lib/item-stock-ledger.ts` | BR2, D3 |
| Quantity unit | The RM or FG unit | The PO line unit in the lot. The adapter converts each delta to the item unit with the frozen factor of the PO line | S4-2b item unit |
| FG pair | A Kertas Tester lot posts to its paired FG | No pair. A lot posts its own item. A Penyerahan to an FG warehouse posts the item of the lot, and `qc_handover_items.fg_id` stays NULL | BR13 |
| Lot place | `qc_lots.stock_place` | Same column. The item stock is the balance; every write that moves lot stock sets `stock_place` in the same transaction | BR7 |

Adapter rules (design → Item ledger adapter):

- `postQcLotStock` takes entries keyed by lot (`lot_id`, `warehouse_id`, `stock_condition`, `delta` in the line unit). It reads the item and the factor of each lot in one statement. It sums the entries of one ledger key (item, warehouse, condition), drops a zero sum, and posts ONE posting group per document action (D4).
- `postQcReceiptRows` posts ONE group per receipt row and sums nothing, because `purchase_receipt_items.item_stock_movement_id` is unique per row (R3). Only the receive uses it.
- Lock order: the caller locks the document, the incoming, and the lots (id order). The adapter then locks the warehouses in id order and the items in sorted order, then posts. It never locks a document, an incoming, or a lot.
- The adapter passes the idempotency context of the caller to the ledger unchanged. It adds no key. It maps `STOCK_INSUFFICIENT` to the direct-stock short message.
- A warehouse under stock opname refuses the post with 409 `STOCK_WAREHOUSE_FROZEN`. The release step keeps its preflight read of frozen warehouses.

Movements per action (item ledger, item unit):

| Action | Movement |
|---|---|
| Receive (`Terima Fisik`) | HOLD + at Gudang QC, one group per receipt row. A lot received 10 in a line with factor 1000 gives HOLD +10000 and GOOD 0 (AC6) |
| Final decision | Gudang QC: HOLD −(good + reject), GOOD +, REJECT +. A DIRECT lot: GOOD → REJECT at the destination |
| Goods Issue, loan return, reversals | GOOD or HOLD − (and the opposite for a return or a reversal) at Gudang QC or the destination |
| Penyerahan send | No movement. It reserves the quantity in `qc_lots.allocated_good_qty` |
| Penyerahan receive | GOOD − of the item at Gudang QC and GOOD + of the same item at the destination, for the received quantity |
| Penyerahan reversal | The opposite of the receive |
| Release step (DIRECT lot back to Gudang QC) | GOOD − at the destination, HOLD + at Gudang QC (AC12) |

### Planning stock (BR16)

The planning stock of an item (RM planning, RM Open PO, discontinue) is its GOOD plus its HOLD in a QC Warehouse. REJECT does not count. HOLD outside a QC Warehouse does not count. The source is `PLANNING_STOCK_CONDITION` in `forecast/internal/forecast.stock.shared.ts`. Reason: a receipt posts HOLD in Gudang QC until the decision, so without HOLD the planning sees received goods as missing (AC14). See [rm-items](../../forecast/rm-items/README.md) BR8 and [discontinue-items](../../forecast/discontinue-items/README.md) ID2.

### Names of the delivery note objects (BR15)

The QC objects of the English names are renamed by `20261221100200_qc_delivery_note_names`. Every value is kept. Wire fields follow with no alias. UI text stays Indonesian ("Surat Jalan", "SJ").

| Object | Old | New |
|---|---|---|
| `qc_incomings` columns | `delivery_note_number`, `delivery_note_date`, `delivery_note_document_required` | `delivery_note_number`, `delivery_note_date`, `delivery_note_document_required` |
| `qc_incoming_items` column | `delivery_note_qty` | `delivery_note_qty` |
| `qc_counts` column | `matches_delivery_note` | `matches_delivery_note` |
| `QCAttachmentDocumentType` value | `DELIVERY_NOTE` | `DELIVERY_NOTE` |
| Function and its three constraint triggers | `qc_arrival_sj_document_check`, `qc_arrival_sj_document_*` | `qc_arrival_delivery_note_document_check`, `qc_arrival_delivery_note_document_*` |
| Indexes | `qc_incomings_delivery_note_date_idx`, `qc_incomings_delivery_note_number_trgm_idx` | `qc_incomings_delivery_note_date_idx`, `qc_incomings_delivery_note_number_trgm_idx` |

The three constraint triggers are dropped and created again, because `ALTER TRIGGER ... RENAME` keeps the old name in `pg_constraint`. The CHECK `qc_incomings_sj_after_receipt_check` and the named NOT NULL constraints are renamed only when they exist (PostgreSQL 18). Exception: a result stored with an idempotency key before this change keeps its `sj_*` keys in JSON. `qc/incoming/internal/incoming-stored-result.shared.ts` reads those keys and returns them under the new names; a replay stays the first result (S11).

### Migrations on `staging` (BR3, BR6, BR8, BR10–BR12, BR15)

The 12 #995 migrations get new names and run after `20261218120000_remove_legacy_permission_keys`, in their original order. Their SQL is not edited (BR9). Production has not applied them (user Q1).

| Main name | `staging` name |
|---|---|
| `20261216074707_qc_count_notification_type` | `20261221090000_qc_count_notification_type` |
| `20261216074827_qc_lot_count` | `20261221090100_qc_lot_count` |
| `20261216094034_qc_lot_quality_enum_values` | `20261221090200_qc_lot_quality_enum_values` |
| `20261216094251_qc_lot_quality` | `20261221090300_qc_lot_quality` |
| `20261216133617_qc_lot_stock_place_required` | `20261221090400_qc_lot_stock_place_required` |
| `20261217090000_qc_check_outcome_enum_values` | `20261221090500_qc_check_outcome_enum_values` |
| `20261217090100_qc_check_outcome` | `20261221090600_qc_check_outcome` |
| `20261217100000_qc_lot_box_lines` | `20261221090700_qc_lot_box_lines` |
| `20261217120000_qc_receive_packing_list` | `20261221090800_qc_receive_packing_list` |
| `20261217140000_qc_handover_sent_status` | `20261221090900_qc_handover_sent_status` |
| `20261217140100_qc_handover_receipt` | `20261221091000_qc_handover_receipt` |
| `20261219090000_qc_lot_batch_changes` | `20261221091100_qc_lot_batch_changes` |

Three new migrations follow the twelve:

1. `20261221100000_qc_penyerahan_to_handovers` (data, hand-written). It moves each non-DRAFT line of the staging `qc_penyerahan` into its own `qc_handovers` document with one `qc_handover_items` row (BR6, BR10). Then it drops `qc_penyerahan_lines`, `qc_penyerahan`, and the enum `QCPenyerahanStatus`.
   - Number: the old number for the first line by `created_at`, then `<number>-2`, `<number>-3`.
   - Status: POSTED → `RECEIVED`, REVERSED → `REVERSED`. `received_qty` = `qty`. `surrendered_by` = the submitter. `received_at` = `submitted_at`. `received_by_id` is NULL and `received_by_name` is "Penyerahan lama (langsung diterima)". `fg_id` is NULL (BR13).
   - Posting groups: `receive_posting_group_id` = the line's `posting_group_id`; `reverse_posting_group_id` = the line's `reverse_posting_group_id`. The item stock movements of the moved rows stay linked.
   - A DRAFT is not moved (no number, no destination, no quantity, no stock effect). The migration prints a notice with the count it drops.
   - Prechecks (each `RAISE EXCEPTION` names its rule): every line lot exists with the line's QC warehouse; every non-DRAFT line has `qty` > 0 and a posting group; every REVERSED line has a reverse group; no target number exists in `qc_handovers`; no line group is already a group of `qc_handovers`.
   - Audit rows (BR12): `PENYERAHAN_POSTED` → `HANDOVER_RECEIVED` and `PENYERAHAN_REVERSED` → `HANDOVER_REVERSED`. Each row matches its line by posting group, gets `handover_id`, `source_type`, `source_id` of the new document, and `incoming_id` NULL (`qc_audit_events_owner_check` allows one owner). A row that matches no line raises.
   - No extra `stock_place` update (BR11): a handed-over lot already has `handed_over_qty` above 0, and the #995 backfill marks it `QC_WAREHOUSE` (AC8).
2. `20261221100100_qc_audit_event_type_main_values` rebuilds `QCAuditEventType` without `PENYERAHAN_POSTED` and `PENYERAHAN_REVERSED`. It runs after step 1, because no row may hold a removed value. `ISSUE_RELEASED` and `ISSUE_RELEASE_REVERSED` stay (A1).
3. `20261221100200_qc_delivery_note_names`: the rename of BR15 above.

Enum sets after the migrations: `QCAuditEventType` is the `main` set plus `ISSUE_RELEASED` and `ISSUE_RELEASE_REVERSED`; `QCPenyerahanStatus` does not exist; the other QC enums are the `main` sets.

The S4-2c schema (`qc_issue_releases`, `qc_issue_items.released_qty`, the two audit kinds) stays dormant. No migration drops it (A1). The wire schemas and the permission key of the release are removed. The columns of `20261215100000_qc_item_flow_penyerahan` outside `qc_penyerahan` stay (BR4): `purchase_receipt_items.item_stock_movement_id`, `qc_issue_items.posting_group_id` and `reverse_posting_group_id`, `qc_loan_settlements.posting_group_id`.

### Frozen legacy tables

`qc_handover_items` is live again. It is not on the frozen list of `frozen-legacy-tables.arch.test.ts`, and [item release data §5](../../item/release/data.md#5-frozen-legacy-tables-s12b-br14-assumption-a3) carries a correction note. The #995 code names no other frozen table.

### One-off scripts per environment

- `bun run --cwd apps/api qc:hold-backfill` (BR14): moves the GOOD of an undecided lot in Gudang QC to HOLD, in the lot counters and in the item ledger, one transaction per lot (AC10).
- `bun run --cwd apps/api release:qc-lots [--apply]` (lot-release BR5, AC12): moves a received DIRECT lot from its destination to HOLD in Gudang QC.
- Order and output: see "Rollout note" in the [plan](../../../plans/2026-12-21-back-merge-qc-final-decision.md#rollout-note).
