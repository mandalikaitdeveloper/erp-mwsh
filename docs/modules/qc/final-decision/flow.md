# QC final decision (S4) — flow

Status: implemented; item ledger delta (back-merge 2026-12-21): implemented ([plan](../../../plans/2026-12-21-back-merge-qc-final-decision.md)).

On `staging` the stock steps below post on the item ledger. Read RM and FG in them as the item of the lot, and see "Item ledger delta" at the end of this file. The state diagrams do not change.

## States of a lot

```mermaid
stateDiagram-v2
  [*] --> Checks: Terima Fisik
  state Checks {
    [*] --> CountOpen
    CountOpen --> CountOpen: Cek ulang (at most 3)
    CountOpen --> CountHold: Hold
    CountHold --> CountDone: Release with a reason
    CountHold --> CountOpen: Cek lagi
    CountOpen --> CountDone: Release
    --
    [*] --> QualityOpen
    QualityOpen --> QualityOpen: Cek ulang (at most 3)
    QualityOpen --> QualityHold: Hold
    QualityHold --> QualityDone: Release with a reason
    QualityHold --> QualityOpen: Cek lagi
    QualityOpen --> QualityDone: Release
  }
  Checks --> Ready: both checks done
  Checks --> Decided: counted, on Hold, then reject the whole lot
  Ready --> Decided: Keputusan Akhir
```

The state stays Hold until the new check of "Cek lagi" is saved (BR34). The two checks run in any order (BR28). A quality check moves no stock, so a Koreksi Hitung stays possible until a decision posts GOOD or
REJECT. A receive correction still needs the lot without an active check of the quality. The plan of the first quality check stays stored
when a later count gives another quantity. Each save changes the version of the Incoming: a second user who saves at the same time gets
409 `STALE_VERSION`, keeps the entries, and saves again on the fresh data.

A correction takes the lot back one step. It needs the later steps reversed first (lot-release BR20).

## Save the final decision

Lock order: PO, Incoming, lot, document numbers, warehouses, RM, balances (D14). An FG warehouse needs an active paired FG, else the
save answers 409 `FG_PAIR_INVALID`. (On `staging`: PO, Incoming, lots, document numbers, warehouses, items; no FG pair, so `FG_PAIR_INVALID` does not exist, BR13.)

1. Check the permission, the PO category, and the replay of the key.
2. Lock the rows. Check the versions, the count, and the quality Release (BR28).
3. Compute Good and Reject kualitas from the stored check.
4. Check the samples against Good (BR18).
5. Post GOOD and REJECT, write the `DECIDED` row with a link to the sample, and make the reject follow-up.
6. Post one Goods Issue per sample.
7. When Total Good is above 0, the stock is in Gudang QC, and a destination is chosen or stored: send one `Penyerahan` of Total Good.
   It moves no stock. It reserves the quantity in `allocated_good_qty` (BR37).
8. Store the answer with the key.

Any refusal rolls back every step (AC19). A lot without a chosen or stored destination stays on the `Penyerahan` list.

## Receive a Penyerahan (BR37–BR40)

```mermaid
stateDiagram-v2
  [*] --> SENT: final decision, or Serahkan
  SENT --> RECEIVED: Terima, something arrived
  SENT --> REJECTED: Terima with 0 on every line
  SENT --> CANCELLED: Batalkan Penyerahan
  RECEIVED --> REVERSED: Batalkan Penyerahan
```

Lock order: document, Incoming, lots, warehouses, balances. A reversal uses the same order, so the first of the two wins (AB15).

1. Check the permission, the warehouse of the actor, and the replay of the key.
2. Lock the document. Check the status, the version, and the sender (BR39).
3. Check each line: every line once, at most the sent quantity, whole numbers for an FG warehouse, and a reason for a difference.
4. Lock the lots and both warehouses. Read the paired FG again. (On `staging`: lock the lots, then both warehouses, then the items; no paired FG to read.)
5. Post the received quantities: RM out of Gudang QC, and RM or paired FG into the warehouse. (On `staging`: GOOD of the lot's item out of Gudang QC and GOOD of the same item into the destination, one posting group per document action, BR2, BR13.)
6. On each lot: release the reservation, lower GOOD, and raise `handed_over_qty` by the received quantity.
7. Write the receiver, the reason, the audit event, and the answer with the key.

## Change the supplier batch (BR41–BR47, implemented)

`PATCH /qc/incoming/:slug/supplier-batches`, implemented (docs/plans/2026-12-19-qc-supplier-batch.md):

1. The route has `incomingBodyLimit`, `validate("json")` with the strict body, and `requirePerm` `qc:incoming:receive`. The
   service returns a stored answer of the same key before any lock (S11), and checks the PO category `receive` key for it. The
   key scope is the operation `QC_INCOMING_SUPPLIER_BATCH` and the account; the hash covers the path slug and the validated lines
   with their expected values, as the final decision does (`incoming.final-decision.service.ts:75-79`).
2. One transaction locks the Incoming (`lockIncoming`). Under that lock it looks up the key again (`findQcReplay`, as
   `lockDecidableLot` at `internal/incoming-lock.shared.ts:77`): a concurrent identical request that committed first makes a
   replay, not a 409. Then it checks the PO category `read` and `receive` keys and that the Incoming is received.
3. It finds the requested lots by slug inside the Incoming (404 for another lot), then the ids of every lot of their items, in two
   reads. It locks all of them by id with `lockItemLots` (`internal/qc.shared.ts:331`); `lockIncomingLots` does not fit, because it
   needs a lot version per line. This order is a part of "PO, Incoming, lot" above, so it cannot deadlock with a count or a
   decision (D14). No stock and no PO coverage change, so the PO is not locked.
4. Per line: the lot belongs to the Incoming (404), the lot is open (`hold_qty` > 0, else 400 `QC_STATE_INVALID`, I15), and the
   stored batch equals `expected_supplier_batch` (409 `STALE_VERSION`). Only the requested lots get these checks. A line with the
   stored value is skipped. No changed line answers 400 `QC_SUPPLIER_BATCH_UNCHANGED`.
5. The batches after the change of all locked lots of each item are compared, closed lots too. A repeat answers 400
   `QC_SUPPLIER_BATCH_DUPLICATE` at `lots[i].supplier_batch` (I12). The raw write of step 6 gives the same answer.
6. Two writes set the batches, so a swap of two batches cannot hit the unique index: one `updateMany` sets the changed lots to
   `null`, then one tagged-template `UPDATE … FROM unnest(…)` sets the new values. One `createMany` adds a
   `qc_lot_batch_changes` row per changed lot. One audit event `INCOMING_UPDATED` with `source_type` `QC_SUPPLIER_BATCH`, the
   payload `kind: "SUPPLIER_BATCH"`, and the changed lots holds the key; `storeResult` stores the first answer on it. The Incoming
   timeline leaves these events out, so the stored answers do not grow with each change (S22). No `version` changes. The writes are a fixed
   number of queries for up to 200 lines (D09).
7. The raw write of step 6 maps a unique violation of `qc_lots_item_supplier_batch_key` to `QC_SUPPLIER_BATCH_DUPLICATE`. It
   checks both driver shapes: P2002, and P2010 with SQLSTATE 23505 (`apps/api/src/lib/prisma-errors.ts:51`). This command
   settles with a narrower replay rule: only a unique violation of the audit key (`idempotency_scope`, `idempotency_key`) looks
   for a stored answer. Any other unique violation, such as a slug, propagates as an error. The other QC commands keep
   `isConcurrentUniqueViolation`.
8. The handler writes one activity log entry after a first save, not after a replay (`incoming.controller.ts:44`, S02).

A corrected final decision gives the undecided quantity back, so the lot opens again (BR44).

The final decision and `REJECT_LOT` keep their lock order. After `lockDecidableLot`, before any posting, a lot without a batch
answers 422 `QC_SUPPLIER_BATCH_REQUIRED` (I16). The server gives it only after its replay check, under the locks, so the web
treats it as a refusal, not as an unknown result. A batch change and a final decision of one lot wait for each other on the
Incoming lock: the first one wins, and the second sees its result (closed lot, or the new batch).

The batch belongs to the physical lot (BR47). A document of the lot, such as a `Penyerahan` print, shows the batch that the lot
has now (`apps/api/src/modules/application/qc/penyerahan/penyerahan.service.ts:275`). For an older lot with a part decision (BR13), a later batch therefore shows on the earlier
document too; the history row keeps the old value.

## Item ledger delta (back-merge 2026-12-21)

Status: implemented. Data side: [data.md](data.md#item-ledger-delta-back-merge-2026-12-21).

### Posting through the adapter (BR2, D3, D4)

Every QC action that moves stock calls `postQcLotStock` (or `postQcReceiptRows` for the receive) in `qc/internal/qc-item-stock.shared.ts`. Steps of the adapter:

1. Read the item, the item type, and the frozen line factor of each lot in one statement.
2. Convert each delta from the PO line unit to the item unit.
3. Sum the entries of one ledger key (item, warehouse, condition) and drop a zero sum. The receive keeps one group per receipt row and sums nothing (R3).
4. Lock the warehouses in id order, then the items in sorted order. The ledger refuses a warehouse under stock opname with 409 `STOCK_WAREHOUSE_FROZEN` and a shortage with `STOCK_INSUFFICIENT`.
5. Post the posting group. The caller stores the group id. The two receive paths differ:
   - Incoming receipt (`incoming.receive.service.ts`, `postQcReceiptRows`): one posting group and one movement per receipt row. The row stores the movement in `purchase_receipt_items.item_stock_movement_id`. The `INCOMING_RECEIVED` audit event of the row stores the group in `posting_group_id`.
   - Penyerahan receive (`handover.shared.ts`, `postReceipt`): one posting group per document action, shared by all lines. The document stores it in `qc_handovers.receive_posting_group_id`. A document with no arrived quantity stores null.

The caller locks the document, the incoming, and the lots before step 4 (lock order N2). A race of two actions on one lot is decided by these locks, not by the ledger.

### Receive a Penyerahan on items

```mermaid
sequenceDiagram
  participant W as Destination warehouse
  participant H as qc_handovers (SENT)
  participant L as qc_lots
  participant S as Item ledger
  W->>H: Terima (quantities, reason for a difference)
  H->>L: lock document, incoming, lots
  L->>S: GOOD - of the item at Gudang QC
  L->>S: GOOD + of the same item at the destination
  S-->>H: posting group (receive_posting_group_id)
  H->>L: release reservation, lower GOOD, raise handed_over_qty
```

- A send moves no stock. It reserves the quantity in `allocated_good_qty` (AC1).
- A receive of less than the sent quantity leaves the rest as free GOOD in Gudang QC (AC2).
- A reversal posts the opposite movements of the receive in one group. No old stock table row changes (AC4). A frozen warehouse answers 409 `STOCK_WAREHOUSE_FROZEN`.
- A Kertas Tester lot has no FG pair. The Penyerahan to an FG destination posts the lot's own item (BR13).

### Release step (DIRECT lot back to Gudang QC)

A received DIRECT lot keeps its GOOD at the destination. `release:qc-lots` moves it: GOOD − at the destination and HOLD + at Gudang QC, then sets `stock_place` to `QC_WAREHOUSE` and writes `LOT_PLACE_DECIDED` (AC12). A lot whose destination has less GOOD than the lot is KEPT. A lot in a warehouse under opname is WAITING and a later run takes it.

### Removed S4-2c exits (BR5)

`POST /qc/issue/:slug/release`, its reversal, the return without a stock move, and the settlement REJECT exit answer 404 (AC11). A Goods Issue still refuses REJECT as a source: `main` refuses it too (BR9; `issue.service.ts`).

### Data migration of old Penyerahan (BR6, BR10, BR12)

One migration (`20261221100000_qc_penyerahan_to_handovers`) turns each posted or reversed line of the staging `qc_penyerahan` into one `qc_handovers` document with `RECEIVED` or `REVERSED`, moves the audit rows by posting group, and drops the old tables. The HOLD move of undecided lots (BR14) runs after it as a script, not as SQL. Order per environment: [Rollout note](../../../plans/2026-12-21-back-merge-qc-final-decision.md#rollout-note).
## Internal batch number (BR54–BR62, implemented 2026-12-21)

Plan: docs/plans/2026-12-21-qc-receipt-batch-per-row.md.

Receive (`POST /qc/incoming/:slug/receive`), in the existing transaction (lock order PO, shipment, Incoming,
`incoming.receive.service.ts:154-158`), after the replay look-up, the status check, both version checks, and `assertReceivablePo`
(`:159-164`), and before the shipment arrival write (`:166`) and the number sequences. A stale PO or Incoming version therefore answers
409 `STALE_VERSION` before any number check (AB28):

1. The shared schema has already refused the forms of AC87. The service refuses a number equal to a `supplier_batch` row of the same
   request (the shared schema does it first).
2. With `internal_batch_number`: `pg_advisory_xact_lock(hashtext('qc-internal-batch:' || number))`, then one read of
   `qc_incomings` for that number. Another Incoming answers 400 `QC_INTERNAL_BATCH_TAKEN` before any write (BR59). The advisory lock comes
   after the Incoming lock and before the number sequences, so the lock order "PO, Incoming, lot, numbers" stays. This follows the QC
   number order, not the D14 "first statement" form; see README → SOP decisions "Number check".
3. The service sets `qc_incomings.internal_batch_number`, then creates the lots: a marked row gets `supplier_batch` = the number and
   `supplier_batch_internal` = true (I20 reads the Incoming row of step 3).
4. A unique violation of `qc_incomings_internal_batch_number_key` maps to `QC_INTERNAL_BATCH_TAKEN` (P2002, and P2010 with SQLSTATE
   23505, `apps/api/src/lib/prisma-errors.ts:51`). A replay of the same key answers the first result, also after another Incoming took
   the next number (AB31).

Suggestion (`GET /qc/incoming/:slug/internal-batch-suggestion`): no lock and no write. It reads the Incoming, the PO supplier
`source`, and one aggregate over `qc_incomings.internal_batch_number`: the highest numeric suffix of the values that match
`^<head>[0-9]+$`, read as `numeric` (api.md); a next value longer than 100 characters gives `number: null`. It does not reuse `nextInSequence`, whose order by length and text and `Number()` parse
break on a typed suffix (`internal/qc.shared.ts:168-178`). An Incoming with a number returns it with `stored: true`.

Batch change (`PATCH /qc/incoming/:slug/supplier-batches`): the steps of "Change the supplier batch" stay. Inside step 4:

- A marked line on a lot without a batch takes the Incoming number. When the Incoming has none, the advisory lock and the read of the
  receive step 2 run first. Then one read of all lots of the Incoming, every item and closed lots too, refuses a number equal to a
  supplier batch (api.md). Then the Incoming row gets the number before the lot writes (I19, I20).
- Step 3 also locks the lots of the Incoming that the number check reads, by id with `lockItemLots`, in the same id order.
- Step 6 keeps two writes. The first sets `supplier_batch` NULL and `supplier_batch_internal` false on every changed lot. The second sets
  both final values together. A supplier batch on a marked lot therefore clears the mark (BR62), and I20 holds after each write.
- Each history row stores `old_internal` and `new_internal` from the values before the first write.
- Before the step 4 shortcut for a line with the stored value, a typed batch equal to the Incoming number (stored or new) answers
  `QC_SUPPLIER_BATCH_DUPLICATE` at `lots[i].supplier_batch`.
- Step 5 compares the batches after the change with the Incoming number included, so a marked line on a lot of an item that already has
  the number answers `QC_SUPPLIER_BATCH_DUPLICATE` at `lots[i].supplier_batch_absent` (ASSUMPTION 4).
- The request hash adds the number and each line mark only when present (api.md → Replay).

## SJ number of goods without a Surat Jalan (BR63–BR71)

implemented (docs/plans/2026-12-22-qc-auto-sj.md).

```mermaid
stateDiagram-v2
  [*] --> Empty: shipment saved without an SJ number
  [*] --> Entered: shipment saved with an SJ number
  Empty --> Entered: edit before the receipt
  Entered --> Empty: edit before the receipt
  Empty --> Real: Terima Fisik with an SJ number
  Entered --> Real: Terima Fisik
  Empty --> Internal: Terima Fisik, Tidak ada nomor SJ
  Internal --> Real: Ubah Terima Fisik, once
```

Receive: the steps of "Internal batch number" stay. After the version checks and before the number check, the service refuses the mark on an
Incoming that stores an SJ number. After `storeInternalBatch`, the final SJ number and date follow api.md. The count of `DELIVERY_NOTE` files
runs with and without the mark (BR66). The first update writes the number, the date, and
`delivery_note_document_required`, as today. The last update of the Incoming (`incoming.receive.service.ts:401`) writes the mark with the receipt and the
new status (I22, I23).

Replacement, in the transaction of "Change the supplier batch", after its step 2 (Incoming lock, replay look-up, keys, status):

1. The checks of api.md run in their order, on the locked row. The internal number and the mark come from the read of step 2. The Incoming
   lock is the guard: two replacements wait for each other, and the second one answers 409 (AB35).
2. With `lots`, the checks and the writes of the lots run (steps 3 to 7, without the event and `storeResult`). Without `lots`, no lot is locked.
3. With `sj`, one update writes `delivery_note_number`, `delivery_note_date`, and the mark false. It touches no lot and not `internal_batch_number` (BR70, I19).
4. The events come after every write: the keyed `INCOMING_UPDATED` event, one per request, with `lots: []` when only the SJ number changed;
   and with `sj`, a second `INCOMING_UPDATED` event without a key, with `source_type` `QC_SJ_NUMBER` and the payload `from`, `from_date`, `to`,
   `to_date`. The timeline reads the second one (BR71). An Incoming has at most one, so the stored answers do not grow (S22).
5. `storeResult` runs once, last, for every payload. So a replay returns the saved SJ number, date, history, and lots.
6. The activity log entry of the handler names the old and the new number. When both do not fit in 255 characters with the act-as prefix, the entry
   points to the Riwayat, which keeps both in full.

The writers of the SJ data before the receipt are the shipment form of PO Tracking (`internal/incoming-arrival.shared.ts:437`) and
`PATCH /qc/incoming/:slug` for an Incoming without a shipment (`incoming.service.ts:344`). Both refuse a received Incoming, so they never
meet an internal number.
