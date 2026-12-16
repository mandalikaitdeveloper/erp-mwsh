# Gudang QC, Penyerahan, and QC documents (S3) — Flow

Status of every item in this file: planned (no plan yet). The stock per step is in [data.md](data.md#stock-per-step).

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
  release -->|"Penyerahan, jumlah bersih"| target["Gudang RM atau FG"]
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

- The lock order stays PO → Incoming → lot → warehouse → stock. A `Penyerahan` takes no PO lock, because the PO does not change.
- A Goods Issue, a correction, and a second `Penyerahan` of the same lot wait for the lot lock. They then read the new balance (AB2, AB6, AB8).
- The reversal locks the document, then the same rows. It posts the stored FG back for an FG line (BR19).
- The status of the Incoming does not change. It is complete when every lot is decided, as today.

## Corrections with a `Penyerahan`

Each correction of a lot (receive, count, decision) first checks that the handed over quantity is 0 (BR20). The present check of a decision correction compares only the GOOD balance
(`incoming.service.ts:1713`). With two decisions it would let one of them through.

## Release step

One script moves the lots of BR5. It is not a migration and not a job. The operator runs it once, after the deploy.

1. Without an option it only reads: the lots that would move, the lots with too little stock (BR22), and old GOOD lots in Gudang QC
   without a destination.
2. With the option to apply, it moves each lot in its own transaction, under the locks of a decision. It reads the decision again under the lock.
3. For each lot: GOOD out of the destination, HOLD into Gudang QC, `stock_place` to Gudang QC, and an audit event. For an FG destination, the paired FG
   leaves, and the RM arrives. The PO does not change.
4. A lot with too little stock, or in a warehouse under stock opname, is skipped and listed. A second run takes only the lots that are still in their
   destination (AC23, AC24).

A lot that QC decides before the script runs stays in the direct flow.

## Deploy

1. Deploy together with the quality slice of lot-inspection (README → Codebase findings, W4).
2. Run the migrations, then restart the API and the web app. New `Terima Fisik` go to Gudang QC from here on.
3. An administrator gives the three new keys to the roles.
4. Read the output of the release step with the user. Then apply it.

## Cross-module calls

| Caller | Calls | Why |
|---|---|---|
| `qc/penyerahan` | `postStockEntries`, `lockStockWarehouse` (`apps/api/src/lib/stock-ledger.ts`) | BR17, BR19 |
| `qc/penyerahan` | `resolvePairedFgs` (`qc/internal/fg-pair.shared.ts`) | The paired FG of a Kertas Tester |
| `forecast` | stock rows of the QC warehouses | BR4, BR21 |

No background job, no queue, and no notification.
