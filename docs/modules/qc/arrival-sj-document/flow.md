# QC Incoming — arrival with Surat Jalan document — Flows

## Status lifecycle

`QCIncomingStatus` does not change. This table shows what each status allows for files.

```mermaid
stateDiagram-v2
    [*] --> AWAITING_RECEIPT: Catat Kedatangan with SJ file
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

## Main flow — create with files

```mermaid
sequenceDiagram
    actor U as Purchase staff
    participant W as apps/web
    participant A as apps/api
    participant S as S3 storage
    participant D as Postgres
    U->>W: fill the form, choose the SJ file, save
    W->>W: check the count, type, and size of the files
    W->>A: POST /api/app/qc/incoming (multipart)
    A->>A: validate payload, require sj_files, check file content, compute request hash
    A->>D: look for an idempotency replay
    A->>S: put each file
    A->>D: one transaction, lock PO, check remainder, create arrival, items, attachments, audit events
    alt transaction fails
        A->>S: delete the stored files
        A-->>W: error, no arrival
    else success
        A-->>W: 201 arrival with attachments
    end
```

Notes:
- The files go to storage before the transaction, as the present upload does
  (`attachment.service.ts`, `upload`). A failed transaction deletes them. A failed storage call
  stops before any database write. So no arrival exists without its files (BR2).
- A replay of the same key and the same content returns the first arrival and stores no file.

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

None. The create stays a direct call: at most 5 files in one request (J02 does not apply).
The Purchase module only opens the dialog; it calls no new QC service.
