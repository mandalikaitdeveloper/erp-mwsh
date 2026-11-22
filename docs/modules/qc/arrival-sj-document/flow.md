# QC Incoming — arrival with Surat Jalan document — Flows

## Status lifecycle

`QCIncomingStatus` does not change. This table shows what each status allows for files.

```mermaid
stateDiagram-v2
    [*] --> AWAITING_RECEIPT: Tandai Tiba with SJ file
    AWAITING_RECEIPT --> QUANTITY_CHECK: Terima Fisik
    AWAITING_RECEIPT --> CANCELLED: Batalkan
    QUANTITY_CHECK --> QUALITY_CHECK: Hitung
    QUALITY_CHECK --> INSPECTION_COMPLETED: Keputusan
```

| Status | Add a file | Delete a file | Rule | Status |
|---|---|---|---|---|
| `AWAITING_RECEIPT` | yes | yes, with a reason, unless it is the last active Surat Jalan file | BR6 | implemented |
| `QUANTITY_CHECK`, `QUALITY_CHECK`, `INSPECTION_COMPLETED` | yes | no | BR7 | implemented |
| `CANCELLED` | no | no | BR7; ASSUMPTION A6 in `README.md` | implemented |

## Main flow — arrival with files

```mermaid
sequenceDiagram
    actor U as Purchase staff
    participant W as apps/web
    participant A as apps/api (purchase/tracking)
    participant Q as qc/incoming/internal
    participant S as S3 storage
    participant D as Postgres
    U->>W: open Tandai Tiba, choose the SJ file, save
    W->>W: check the count, type, and size of the files
    W->>A: POST .../shipments/:shipmentSlug/arrival (multipart)
    A->>A: validate payload, require sj_files, check counts and sizes
    A->>D: check permission and PO category
    A->>Q: read files, check content, compute SHA-256
    A->>D: look for an idempotency replay (hash with the files); a replay answers here
    A->>D: read shipment without a lock: not arrived, revision
    A->>S: put each file
    A->>D: one transaction, lock PO and shipment, check room, create arrival, items, attachments, audit events, set arrived_on
    alt transaction fails
        A->>S: delete the stored files
        A-->>W: error, no arrival, shipment not arrived
    else success
        A-->>W: 201 shipment with qc_incoming
    end
```

Notes:
- The files go to storage before the transaction, as the present upload does
  (`attachment.service.ts`, `upload`). A failed transaction deletes them. A failed storage call
  stops before any database write. So no arrival exists without its files (BR2).
- A replay of the same key and the same content returns the first response and stores no file.
  The replay lookup runs before the shipment check, so a retry after a success is not refused as
  already arrived (S11, L227).
- A replay that loses the race inside the transaction also deletes its stored files.
- The shipment check before the storage takes no lock. A shipment that changes after it is caught
  by the check under the shipment lock in the transaction; the stored files are then deleted.
- A delete of stored files is best effort. A failed delete is logged with the object key, and the
  answer does not change.
- A QC cancel before the receive reopens the shipment (receipt flow D1). The cancelled arrival
  keeps its files. The next `Tandai Tiba` of that shipment is a new request with new files (AC16).

## Delete flow

The delete locks the owner arrival, as today. Under that lock, for owner `INCOMING`:

1. Any status other than `AWAITING_RECEIPT` → refuse (`QC_ATTACHMENT_LOCKED`).
2. The file is `SURAT_JALAN` and no other active `SURAT_JALAN` file exists → refuse
   (`QC_SJ_DOCUMENT_REQUIRED`).
3. Otherwise delete as today.

The upload locks the same row. Status `CANCELLED` → refuse (`QC_ATTACHMENT_LOCKED`). The screen
already hides both actions on a cancelled arrival (`incoming-detail.tsx:73`); the server now
agrees with it.

The receive takes the same arrival lock. So a delete and a receive run one after the other
(AB4), and two deletes of the last two Surat Jalan files run one after the other (AB3).

## Jobs and cross-module calls

No job: at most 5 files in one request (J02 does not apply).

Cross-module call (A02): `purchase/tracking/tracking.service.ts` calls primitives of
`qc/incoming/internal/` for the file checks, the storage, and the attachment rows, as it already
calls `createArrivalIncoming`. It imports no QC service file.
