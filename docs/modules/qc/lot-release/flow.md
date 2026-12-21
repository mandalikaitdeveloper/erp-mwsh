# Gudang QC, Penyerahan, and QC documents (S3) — Flow

Status of every item in this file: implemented ([plan](../../../plans/2026-12-16-qc-lot-quality-release.md)). The stock per step is in [data.md](data.md#stock-per-step).

## Way of a lot

```mermaid
flowchart TB
  arrive["Terima Fisik"] --> hold["Gudang QC, belum diputuskan"]
  hold --> count["Hitung Kuantitas"]
  count --> decide{"Keputusan Kualitas"}
  decide -->|"GOOD"| release["RELEASE, GOOD di Gudang QC"]
  decide -->|"REJECT"| reject["Gudang Reject QC"]
  decide -->|"HOLD"| held["HOLD, BA HOLD"]
  held -->|"BA diunggah, sortir"| decide2{"Sortir atau tolak"}
  decide2 -->|"GOOD"| release
  decide2 -->|"REJECT"| reject
  release -->|"sampel, pinjaman"| issue["Goods Issue"]
  release -->|"Penyerahan, lalu Terima oleh gudang"| target["Gudang RM atau FG"]
  target -->|"Batalkan Penyerahan"| release
```

The states of the decision are in [lot-inspection](../lot-inspection/flow.md#lot-lifecycle). A lot can have GOOD and REJECT at the same time. Its status is then RELEASE
(BR6). REJECT has no next step in this change.

## Hand over

```mermaid
sequenceDiagram
  participant W as Web
  participant A as API
  participant D as PostgreSQL
  W->>A: POST penyerahan, lots, versions, quantities, idempotency key
  A->>A: validate the shape, look for a replay
  A->>D: BEGIN, lock the Incomings, then the lots, in id order
  A->>A: check the PO category, versions, status, one warehouse, net quantity
  alt a rule refuses
    A-->>W: error with the line, nothing is saved
  else saved
    A->>D: document number, document, lines
    A->>D: GOOD out of Gudang QC, GOOD into the RM or FG warehouse
    A->>D: lot quantities, audit event
    A->>D: COMMIT
    A-->>W: 201 with the document
  end
```

- The lock order is PO → Incoming → lot → document number → warehouse → stock, as in [lot-inspection](../lot-inspection/flow.md#locks-and-replays).
  A `Penyerahan` takes no PO lock, because the PO does not change.
- A Goods Issue, a correction, and a second `Penyerahan` of the same lot wait for the lot lock. They then read the new balance (AB2, AB6, AB8).
- All lots of one `Penyerahan` are in the same Gudang QC. The Incoming keeps its version, because only its lots change.
- The destination must be active and `STANDARD` at the save. Otherwise the answer is 409 `WAREHOUSE_ARCHIVED` or 400 `WAREHOUSE_STOCK_ROLE_INVALID`.
- The reversal locks the document, then the same rows. It posts the stored FG back for an FG line (BR19).
- The status of the Incoming does not change. It is complete when every lot is decided, as today.

## Corrections with a `Penyerahan`

Each correction of a lot (receive, count, decision) first checks that the handed over quantity is 0 (BR20). The present check of a decision correction compares only the GOOD balance
(`incoming.service.ts:1713`). With two decisions it would let one of them through.

A reversal removes only this refusal. The other ones stay: samples block the correction of their decision, and an active decision blocks the
correction of the count. QC works back in that order (AC21).

## Release step

One script moves the lots of BR5. It is not a migration and not a job. The operator runs it after the deploy.

1. Without an option it only reads: the lots that would move, the lots that stay (BR22), and old GOOD lots in Gudang QC
   without a destination.
2. With the option to apply, it moves each lot in its own transaction, under the locks of a decision. It reads the decision again under the lock.
3. For each lot: GOOD out of the destination, HOLD into Gudang QC, `stock_place` to Gudang QC, and an audit event. For an FG destination, the FG
   of the receipt leaves, and the RM arrives. The stock movement of the receipt item names this FG. The PO does not change.
4. A lot stays in the direct flow when its warehouse holds too little, or when its RM now has another paired FG than the one of the receipt (BR22).
   The audit event stores this result too. A lot with such an event is final, so a later run never moves it (AC24, AC26).
5. A lot in a warehouse under stock opname is only listed, without an event. A run after the stock opname takes it.

A lot that QC decides before the script runs stays in the direct flow.

- A deleted FG, another role of Gudang QC, or any other refusal of the application also makes a lot wait, without an event. A later run takes it.
- A lot that was counted as 0 has no stock to move, so only its place changes.
- The ledger keeps each later month at 0 or above. A lower balance in a later month therefore keeps a lot too.

### Paired FG of a lot in the direct flow

Today each posting of such a lot reads the present pair, all through one helper (`directTargets`,
`apps/api/src/modules/application/qc/internal/direct-stock.shared.ts:22`). From this change on:

| Posting | FG |
|---|---|
| New: count, decision, Goods Issue | The FG of the receipt, from the stock movement of the receipt item |
| Back: correction of a count or a decision, loan return, reversal of a Goods Issue or a return | The FG that the source posting used |

The source names its FG in this order:

1. From this change on, each posting stores its FG per lot on its audit event. A posting back reads it there.
2. An older source has no such value. Its posting group has the stock movements, but not the lot of each one. With one FG in that warehouse, this FG
   is used (AC28).
3. With two or more FGs, the FG of the receipt is used only while it is still the present pair, as today. Otherwise the answer is 409
   `FG_PAIR_INVALID`, and nothing is posted (AC29). The difference then waits for the stock opname of that warehouse.

- The count, the decision, and the return store their posting group. A Goods Issue has it on its audit event `ISSUE_POSTED`.
- Known limit: a pair that changed and changed back before the release leaves no trace. The result is then the same as today.
- A deleted FG is refused with `FG_PAIR_INVALID`, as today. The user restores that FG first. The check runs again after the
  posting locked the FG, so a delete at the same time is refused too.

## Deploy

1. Deploy together with the quality slice of lot-inspection (README → Codebase findings, W4).
2. Stop the API, run the migrations, then start the new API and the web app. New `Terima Fisik` go to Gudang QC from here on. An old API that
   still runs cannot save a `Terima Fisik` after the migration: it knows no `stock_place`, so the save fails as a whole.
   Count the lots with `allocated_good_qty` above 0 before this step. A draft of the old handover reserved that GOOD, and a `Penyerahan` cannot
   take it. The user decides what happens with those reservations.
3. An administrator gives the three new keys to the roles.
4. Read the output of the release step with the user. Then apply it.

## Cross-module calls

| Caller | Calls | Why |
|---|---|---|
| `qc/penyerahan` | `postStockEntries`, `lockStockWarehouse` (`apps/api/src/lib/stock-ledger.ts`) | BR17, BR19 |
| `qc/penyerahan` | `resolvePairedFgs` (`qc/internal/fg-pair.shared.ts`) | The paired FG of a Kertas Tester |
| `forecast` | stock rows of the QC warehouses | BR4, BR21 |

No background job, no queue, and no notification.
