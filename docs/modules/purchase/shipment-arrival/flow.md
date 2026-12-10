# Purchase — Shipment arrival in one form — Flows

Status: implemented (`docs/plans/2026-12-11-qc-arrival-single-form.md`, branch `feature/qc-arrival-single-form`)

## Shipment states

There is no status column. The state comes from the data.

```mermaid
stateDiagram-v2
  [*] --> Rencana: save without documents, no ship date
  Rencana --> Dikirim: save with ship date
  Rencana --> DiQC: save with ≥1 document (ship date + destination required)
  Dikirim --> DiQC: save with ≥1 document
  DiQC --> DiQC: edit (syncs incoming; date change needs Catatan)
  DiQC --> Tiba: Terima Fisik (arrived_on = received_on)
  Tiba --> Tiba: edit Metode, Referensi, Catatan only
```

| State | Data | Open (overdue) | Visible in QC |
|---|---|---|---|
| Rencana | no `shipped_on`, no incoming | yes | no |
| Dikirim | `shipped_on`, no incoming | yes | no |
| Di QC ("Dalam Perjalanan") | incoming `AWAITING_RECEIPT` | yes | yes |
| Tiba | `arrived_on` set, incoming received | no | yes |

QC `Batal` does not exist for an incoming with a shipment, so no transition leaves Di QC
backwards (BR10).

## Save with documents

```mermaid
sequenceDiagram
  actor P as Purchasing
  participant T as PO Tracking (shipment save)
  participant A as qc/incoming/internal (arrival helpers)
  participant S as Object storage
  participant DB as Postgres
  P->>T: POST/PATCH shipment (payload + files)
  T->>T: file counts, keys, PO category receive grant
  T->>A: read and hash files
  T->>DB: replay lookup (po, actor, key)
  T->>S: store new files
  T->>DB: tx: lock PO → shipment → incoming
  T->>A: room check (BR13), destinations, create or sync incoming, attachments
  T->>DB: shipment fields, items, change row (note)
  DB-->>T: commit (I1, I2, I3)
  T-->>S: on refusal: delete stored objects
```

The sync (BR5) replaces the incoming items, `sj_qty`, `allocated_qty`, the destinations, and
the SJ fields from the shipment, while the incoming is `AWAITING_RECEIPT` under its row lock.

## Receive

`Terima Fisik` keeps its flow (arrival-document part B). In its transaction it also:
1. refuses `received_on < shipment.shipped_on` (BR15);
2. sets `shipment.arrived_on = received_on` (BR16).

## Lock order

Every write that touches a shipment with an incoming takes its row locks in one order, inside
one transaction, before any check that decides the write:

| Write | Locks (`FOR UPDATE`, in order) | Re-checked after the locks |
|---|---|---|
| Shipment create or edit (`purchase/tracking`) | PO → shipment → incoming (when linked) | PO status, shipment `revision`, incoming status `AWAITING_RECEIPT`, room (BR13) |
| `Terima Fisik` (`qc/incoming` receive) | PO → shipment (when linked, new) → incoming | incoming status and `version`, PO `version`, ship date (BR15) |
| QC `PATCH` and cancel | PO → shipment (when linked) → incoming (the cancel keeps its present order; the `PATCH` adds the shipment lock) | `tracking_shipment_id` read again from the locked incoming row; not null → 409 before any write (BR8, BR10) |
| Count, decision, correction (unchanged) | PO → incoming → lots | unchanged |
| PO remark | PO | remark `version` |

Today the receive locks PO → incoming (`incoming.service.ts:959-961`) and the cancel locks
PO → shipment → incoming (`incoming.service.ts:872-876`). The receive adds the shipment lock
between the two, because it now writes `arrived_on`. The PO lock comes first in every path, so
the shipment edit and `Terima Fisik` of one PO run one after the other. The second one sees the
result of the first: an edit after the receive gets 409 (BR6, X3). The sync of an edit
increments the incoming `version`, so a receive sent with the version read before the edit gets
409 `STALE_VERSION`, and the warehouse reloads the new quantities. File storage happens before the transaction; no lock is held
during the upload.

No path changes `tracking_shipment_id` after this release: the cancel that unlinked it is
refused for linked incomings (BR10), so the link read under the lock stays true for the whole
transaction.

## Cross-module calls

| Caller | Callee | What | Change |
|---|---|---|---|
| `purchase/tracking` service | `qc/incoming/internal/incoming-arrival*.shared.ts` | create and sync the incoming, file checks, storage, lock | new sync function; arrival entry removed |
| `purchase/tracking` service | `qc/attachment` data (read) | documents of the shipment DTO | new read |
| `qc/incoming` receive | `purchase_tracking_shipments` (write `arrived_on`) | ATA | new write, in the QC arrival helper that already owns `reopenArrivalShipment` |
| `qc/incoming` patch and cancel | – | refuse `tracking_shipment_id` | new guard; `reopenArrivalShipment` becomes unused and is removed |

The forecast and the PO coverage keep their reads (arrival-document BR16, BR21).

## Changed earlier rules

| Earlier rule | New state |
|---|---|
| receipt-flow BR2, BR13 (`Tandai Tiba` creates the incoming, needs the arrival date) | replaced by BR2, BR3, BR16 |
| arrival-document BR1, BR2, BR12 (documents and destination at `Tandai Tiba`) | moved to the shipment save (BR1, BR3) |
| tracking BR10 (arrival as a Purchasing milestone) | replaced by BR16 (ATA from `Terima Fisik`) |
| tracking change `reason` field on shipments | renamed `note` in the request (BR12) |
