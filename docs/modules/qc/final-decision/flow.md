# QC final decision (S4) — flow

Status: implemented.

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
save answers 409 `FG_PAIR_INVALID`.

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
4. Lock the lots and both warehouses. Read the paired FG again.
5. Post the received quantities: RM out of Gudang QC, and RM or paired FG into the warehouse.
6. On each lot: release the reservation, lower GOOD, and raise `handed_over_qty` by the received quantity.
7. Write the receiver, the reason, the audit event, and the answer with the key.

## Change the supplier batch (BR41–BR47, planned)

`PATCH /qc/incoming/:slug/supplier-batches`, planned (docs/plans/2026-12-19-qc-supplier-batch.md):

1. The route checks `qc:incoming:receive` and the strict body. The service checks the PO category `read` and `receive` keys
   before any read of lots, and replays a stored answer of the same key (S11).
2. One transaction locks the Incoming, then every lot of the items in the request, sorted by id. This order is a part of
   "PO, Incoming, lot" above, so it cannot deadlock with a count or a decision (D14). No stock and no PO coverage change, so the
   PO is not locked.
3. Per line: the lot belongs to the Incoming (404), the lot is open (400 `QC_STATE_INVALID`, I15), and the stored batch equals
   `expected_supplier_batch` (409 `STALE_VERSION`). A line with the stored value is skipped.
4. The new batches of all locked lots of each item are compared. A repeat answers 422 at its line (I12). The unique index
   catches a write that skipped this check.
5. The service writes `qc_lots.supplier_batch` without a new `version`, one `qc_lot_batch_changes` row and one audit event
   `LOT_BATCH_CHANGED` per changed lot, and one activity log entry. It answers the Incoming detail.

The final decision and `REJECT_LOT` keep their lock order. Under the lot lock, before any posting, a lot without a batch answers
422 `QC_SUPPLIER_BATCH_REQUIRED` (I16). A batch change and a final decision of one lot wait for each other on the lot lock: the
first one wins, and the second sees its result (closed lot, or the new batch).
