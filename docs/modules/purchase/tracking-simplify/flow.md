# Purchase — PO Tracking simplify (PU4) — Flow

Status: designed (DESIGN review pending). Rules: [README](README.md). Endpoints: [api.md](api.md).

## Tracking status (derived, BR2)

The tracking status is not stored. The server derives it on each read from the PO status, the
shipments, the production batches, the lots, and the REJECT follow-ups. The diagram shows how the
derived value moves when the facts change. No command sets it (AB3).

```mermaid
stateDiagram-v2
  [*] --> ORDERED: PO approved (ORDERED)
  ORDERED --> WAITING_SHIPMENT: a batch finished, not shipped
  WAITING_SHIPMENT --> IN_TRANSIT: shipment saved (shipped)
  ORDERED --> IN_TRANSIT: shipment saved (shipped)
  IN_TRANSIT --> PARTIALLY_RECEIVED: Terima Fisik, open > 0
  IN_TRANSIT --> FULLY_RECEIVED: Terima Fisik, open = 0
  PARTIALLY_RECEIVED --> FULLY_RECEIVED: last Terima Fisik, open = 0
  FULLY_RECEIVED --> PARTIALLY_RECEIVED: REJECT follow-up REPLACE (open rises)
  FULLY_RECEIVED --> COMPLETED: no undecided or HOLD lot, no PENDING follow-up
  COMPLETED --> FULLY_RECEIVED: a correction reopens a lot decision
  ORDERED --> CANCELLED: PO cancelled
  COMPLETED --> [*]
  CANCELLED --> [*]
```

| Status (wire) | Label | List tab | Derived when (first match wins, BR2) |
|---|---|---|---|
| `CANCELLED` | Dibatalkan | `Riwayat` | PO `CANCELLED` |
| `COMPLETED` | Selesai | `Riwayat` | PO `RECEIVED` and BR3 holds |
| `FULLY_RECEIVED` | Diterima Seluruhnya | `PO Terbuka` | PO `RECEIVED` |
| `PARTIALLY_RECEIVED` | Diterima Sebagian | `PO Terbuka` | PO `PARTIALLY_RECEIVED` |
| `IN_TRANSIT` | Dalam Perjalanan | `PO Terbuka` | a shipped shipment with `arrived_on` null |
| `WAITING_SHIPMENT` | Menunggu Pengiriman | `PO Terbuka` | finished batch quantity above shipped quantity for some item |
| `ORDERED` | Ordered | `PO Terbuka` | otherwise |

`COMPLETED → FULLY_RECEIVED`: a QC correction that sets a lot back to undecided or HOLD reopens it. The
derived value follows the facts; no PU4 code runs for it. [Likely] QC corrections can do this
(`QCIncomingCorrection`); the plan confirms it in a service test.

## ETA revision (PUT `/:poSlug/eta`)

```mermaid
sequenceDiagram
  actor P as Purchasing
  participant W as Web (Ubah ETA panel)
  participant R as tracking.route
  participant S as tracking.service (executeCommand)
  participant H as purchase/internal/purchase-order-eta.shared
  participant DB as PostgreSQL
  P->>W: ETA PO baru + Alasan, Simpan
  W->>R: PUT /:poSlug/eta {idempotency_key, expected_version, eta_date, reason}
  R->>R: authenticate, requirePerm(write, read), validate(json)
  R->>S: revisePoEta(poSlug, body, actor)
  S->>DB: lock PO row, scope check (404 outside scope)
  S->>DB: replay check (po_id, actor_id, key) → stored response or 409
  S->>S: BR22 state check → 409 ETA_NOT_REVISABLE; reason rule → 422
  S->>H: upsertPoEta(tx, po, eta_date, expected_version)
  H->>DB: insert or update purchase_tracking_po_etas (version guard → 409 STALE_VERSION)
  S->>DB: insert purchase_tracking_changes (target PO_ETA)
  S-->>R: { eta }
  R->>R: logActivity, sendSuccess
  R-->>W: 200
  W->>W: toast "ETA PO diubah.", refetch detail and ETA history
```

`expected_delivery_date` and the PO print never change here (BR20, AB7).

## Shipment save with Packing List (BR10, BR11)

The existing flow of shipment-arrival (`flow.md`) stays. One check is added before any file is stored:

1. Count the active Packing List files: stored (not deleted) + new `packing_list_files`.
2. When the shipment has no `Terima Fisik` and the count is 0 → 422 at `documents`. Nothing is
   stored; no S3 object is written. This pre-check runs without a lock (fast refusal).
3. Else continue as today: store the files, then in the transaction lock the PO row (and the
   incoming, existing order) and count again. A parallel delete that removed the last Packing List
   makes the recount 0 → 422, the transaction rolls back, and the stored S3 objects are removed by the
   existing cleanup of a failed shipment save (L233). The trigger branch of data.md step 5 guards the
   delete side.
4. Create or update the QC incoming and write the journal row, as today.
5. A change of the ship date or the transit days writes the journal row as today. Its `note` is the
   reason of the shipment ETA revision; the ETA history reads it (BR8).

## Packing List delete (BR11)

The QC attachment delete (`qc/attachment/attachment.service.ts:339-342`) counts the last document
under the incoming lock. For an incoming linked to a tracking shipment and in `AWAITING_RECEIPT`, it
counts active `PACKING_LIST` files only; a delete that leaves 0 is refused with 422. Other incomings
keep the present rule. The DB function `qc_arrival_delivery_note_document_check` (trigger
`qc_arrival_delivery_note_document_attachment`) gets the same rule in its attachment path as the last guard (data.md → Migration shape, step 5).

## Approval and amend (ETA row)

| Step | Module | Call |
|---|---|---|
| PO approved → `ORDERED` | Purchase PO approval | `ensurePoEta(tx, po)` after the status update (`approval.service.ts:84`), same transaction |
| Amend changes `expected_delivery_date` | Purchase PO amend | `upsertPoEtaFromAmend(tx, po, nextEta)` in the amend transaction (`amend.service.ts:474-476`) |
| PU3 PO revision (future) | Purchase PO (PU3) | must call the same helper (README → Dependencies) |

The helper lives in `purchase/internal/`, a recorded `internal/` folder of ADR 0030 (A01). A new file
in that folder is not a new folder, so gate N1 needs no new baseline entry. No feature imports another
feature's service (A02).

## Cross-module calls

| From | To | Kind | Data |
|---|---|---|---|
| Tracking reads | QC lots, attachments, incomings; reject follow-ups; coverage (`src/lib/purchase-coverage/`) | read in the request snapshot | quantities, file types, follow-up status (BR16) |
| Tracking reads | `purchase_order_changes` (amend rows) | read | ETA before and after, reason (BR21) |
| PO approval, PO amend | `purchase/internal/purchase-order-eta.shared.ts` | write in the caller's transaction | ETA row |
| QC attachment delete | tracking shipment link (existing relation `qc_incomings.tracking_shipment_id`) | read in the QC transaction | Packing List rule (BR11) |

QC data, coverage, and the PO status rule are never written by PU4 (BR16, user Q1, Q5).

## Jobs

None. No queue, no repeatable job, no sheet sync. All values are derived on read.
