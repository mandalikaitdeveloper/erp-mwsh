# QC final decision (S4) — flow

Status: implemented.

## States of a lot

```mermaid
stateDiagram-v2
  [*] --> COUNT: Terima Fisik
  COUNT --> COUNT: Cek ulang (at most 3)
  COUNT --> COUNT_HOLD: Hold
  COUNT_HOLD --> QUALITY: signed BA, then Release
  COUNT --> QUALITY: Release
  QUALITY --> QUALITY: Cek ulang (at most 3)
  QUALITY --> QUALITY_HOLD: Hold
  QUALITY_HOLD --> FINAL: signed BA, then Release
  QUALITY_HOLD --> DONE: signed BA, then reject the whole lot
  QUALITY --> FINAL: Release
  FINAL --> DONE: Keputusan Akhir
```

A correction takes the lot back one step. It needs the later steps reversed first (lot-release BR20).

## Save the final decision

Lock order: PO, Incoming, lot, document numbers, warehouses, paired FG, RM, balances. The FG comes before the RM, because a reversal
of a `Penyerahan` locks them in that order (D14). A pair of RM and FG that changed before the locks answers 409 `FG_PAIR_INVALID`.

1. Check the permission, the PO category, and the replay of the key.
2. Lock the rows. Check the versions and that the stage is `FINAL`.
3. Compute Good and Reject kualitas from the stored check.
4. Check the samples against Good (BR18).
5. Post GOOD and REJECT, write the `DECIDED` row with a link to the sample, and make the reject follow-up.
6. Post one Goods Issue per sample.
7. When Total Good is above 0, the stock is in Gudang QC, and a destination is chosen or stored: post one `Penyerahan` of Total Good.
8. Store the answer with the key.

Any refusal rolls back every step (AC19). A lot without a chosen or stored destination stays on the `Penyerahan` list.
