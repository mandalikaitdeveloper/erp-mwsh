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

Lock order: PO, Incoming, lot, document numbers, warehouses, paired FG, RM, balances. The FG comes before the RM, because a reversal
of a `Penyerahan` locks them in that order (D14). A pair of RM and FG that changed before the locks answers 409 `FG_PAIR_INVALID`.

1. Check the permission, the PO category, and the replay of the key.
2. Lock the rows. Check the versions, the count, and the quality Release (BR28).
3. Compute Good and Reject kualitas from the stored check.
4. Check the samples against Good (BR18).
5. Post GOOD and REJECT, write the `DECIDED` row with a link to the sample, and make the reject follow-up.
6. Post one Goods Issue per sample.
7. When Total Good is above 0, the stock is in Gudang QC, and a destination is chosen or stored: post one `Penyerahan` of Total Good.
8. Store the answer with the key.

Any refusal rolls back every step (AC19). A lot without a chosen or stored destination stays on the `Penyerahan` list.
