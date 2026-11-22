# QC Incoming — arrival with Surat Jalan document — API

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/qc/`,
`packages/shared/src/purchase/tracking/`) and the route files in
`apps/api/src/modules/application/qc/` and `apps/api/src/modules/application/purchase/tracking/`. This file lists only the endpoints
that this change touches. Error envelope and codes: `apps/api/docs/ERROR_HANDLING.md`.

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| POST | `/api/app/purchase/tracking/:poSlug/shipments/:shipmentSlug/arrival` | Mark a shipment arrived with its files in one multipart request. Consumer: `Tandai Tiba` dialog | `purchase:tracking:read` + `purchase:tracking:write` (route); `qc:incoming:create` + PO category receive key (service) | 201, 200 on a replay | 400, 401, 403, 404, 409, 413, 422 | implemented (changed: JSON → multipart) |
| POST | `/api/app/qc/incoming` | Refuses every create with 409 `ARRIVAL_VIA_TRACKING` (receipt flow BR12). The multipart create of this module is withdrawn | `qc:incoming:create` | – | 401, 403, 409, 422 | implemented (receipt flow) |
| POST | `/api/app/qc/attachment/:owner_type/:owner_slug` | Upload one file. New field `document_type`. Consumer: `Tambah Lampiran` dialog | owner write key | 201, 200 on a replay | 400, 401, 403, 404, 409, 413, 422 | implemented (changed) |
| DELETE | `/api/app/qc/attachment/:owner_type/:owner_slug/:attachment_slug` | Delete one file with a reason. New guards for owner `INCOMING`. Consumer: `Hapus Lampiran` dialog | owner write key | 200 | 400, 401, 403, 404, 409 | implemented (changed) |
| GET | `/api/app/qc/incoming/:slug` | Detail. Each attachment now has `document_type`. Consumer: section `Lampiran` | `qc:incoming:read` | 200 | 401, 403, 404 | implemented (changed, additive) |

## Arrival request (multipart)

The base contract of the command is in the receipt flow [api.md](../../purchase/receipt-flow/api.md).
This module changes only the request encoding and adds the files.

- Part `payload`: one JSON text with the present arrival fields (`idempotency_key`,
  `expected_revision`, `arrived_on`, `qc_warehouse_slug`, `sj_number`, `sj_date`, `notes`).
  `RequestPurchaseTrackingArrivalSchema` validates it. An invalid field answers 422, as today.
- Parts `sj_files`: 1 to 5 files of type `SURAT_JALAN`.
- Parts `packing_list_files`: 0 to 4 files of type `PACKING_LIST`.
- `sj_files` and `packing_list_files` together hold at most 5 files.
- Each file is at most 50 MB. The files of one request are at most 100 MB in total.
- A part with another name answers 422. A JSON body answers 400 (AC17).
- The `payload` part is at most 16 KiB; a longer one answers 422 before it is parsed (security
  finding RW-SF1).
- The route sets `bodyLimit` to 100 MiB plus 1 MiB of multipart overhead, before the body is
  parsed (S06, S22). It replaces the JSON `limitBody()` of the route. The service checks the exact
  file sizes again. A request over the limit gets 413 and stores nothing.
- The server sets the title: `Surat Jalan <sj_number>` or `Packing List <sj_number>`.
- The request hash of the command covers the payload and the SHA-256 of each file (S11).
- The response does not change: the shipment with `qc_incoming`. The files show on
  `GET /api/app/qc/incoming/:slug`.
- Order of work (security findings SF1, SF2; S11):
  1. Check the file counts and sizes from the request.
  2. Check the permission and the PO category. A forbidden request reads no file. The controller
     runs this check before it parses the body, so a forbidden request is not buffered.
  3. Read and hash the files.
  4. Take a short Redis lock on the PO, the actor, and the key (90 s, released at the end). A
     second identical request waits here for at most 10 s; when the lock is still held it answers
     409 `ARRIVAL_IN_PROGRESS`. A Redis outage does not stop the command: the transaction stays
     the authority.
  5. Look for a replay of the key. An identical replay returns the first response here, also when
     the shipment has arrived since. It stores nothing.
  6. Read the shipment without a row lock (`arrived_on`, `revision`). A request that is stale or
     already arrived at this read stores nothing.
  7. Store the files.
  8. Run the transaction.
- The transaction stays the authority: it locks the PO and the shipment, looks for the replay
  again, and checks `arrived_on` and `revision` again (D12, D14). When the shipment changes between
  step 6 and the transaction, the files are in storage for a short time. The transaction refuses
  the request, and the command then deletes those objects. No attachment row and no arrival exist
  for them.
- The delete of stored objects is best effort, as in the present upload (`attachment.service.ts`,
  `upload`). A failed delete does not change the answer. The server logs a warning with the object
  key (`orphan QC attachment object`). The object then stays in storage without a row; no job
  removes it (accepted low risk, README → Clarifications).
- The new `QCIncoming` gets `sj_document_required` = `true`. The deferred constraint trigger of
  [data.md](data.md) then holds for it.

## Upload request

- New multipart field `document_type`: `SURAT_JALAN`, `PACKING_LIST`, or `OTHER`.
- Owner `INCOMING`: the field is required.
- Owner `ISSUE` or `HANDOVER`: the field is optional; only `OTHER` is accepted.

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 400 | `QC_SJ_DOCUMENT_REQUIRED` | The arrival request has no `sj_files` part. `details` path: `["sj_files"]` | implemented |
| 400 | `QC_SJ_DOCUMENT_REQUIRED` | A delete would leave an `AWAITING_RECEIPT` arrival that has a Surat Jalan file without one | implemented |
| 400 | `DOCUMENT_LIMIT_REACHED` | More than 5 files in one arrival request | implemented |
| 400 | `VALIDATION_ERROR` | `document_type` is missing for `INCOMING`, outside the enum, or not `OTHER` for another owner | implemented |
| 400 | existing file codes | The content is not PDF, JPEG, PNG, or WebP (`assertDocumentFile`). On the arrival, `details` path names the part and the index of the file, for example `["sj_files", 0]` | implemented |
| 400 | `VALIDATION_ERROR` | The arrival request is not `multipart/form-data`, its multipart body is broken, or the `payload` part is missing or not JSON | implemented |
| 422 | `VALIDATION_ERROR` | The arrival request has an unknown part, an invalid `payload` field, or a `payload` part over 16 KiB (`details` path `["payload"]`) | implemented |
| 409 | `ARRIVAL_IN_PROGRESS` | An identical arrival request (same actor and key) still runs after a wait of 10 s. The client retries with the same key | implemented |
| 409 | `QC_ATTACHMENT_LOCKED` | A delete on an arrival in any status other than `AWAITING_RECEIPT`; an upload on a `CANCELLED` arrival | implemented |
| 409 | `IDEMPOTENCY_CONFLICT` (upload), the idempotency conflict code of the Tracking command (arrival) | The same key with another payload or another file content | implemented |
| 413 | `DOCUMENT_FILE_TOO_LARGE` | One file over 50 MB, or the files of one arrival request over 100 MB in total | implemented |

The present errors of the arrival command (revision, already arrived, arrival room, QC warehouse) do
not change.

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-20 | `POST /qc/incoming` takes multipart with files; the JSON body is removed | yes — one consumer (`incoming-create-dialog.tsx`), updated in the same change | [plan](../../../plans/2026-11-20-arrival-sj-document.md) |
| 2026-11-20 | `document_type` on the attachment response and the upload request | response: additive. Request: required for `INCOMING`; one consumer (`attachment-upload-dialog.tsx`), updated in the same change | [plan](../../../plans/2026-11-20-arrival-sj-document.md) |
| 2026-11-20 | Delete guards for `INCOMING` attachments | behavior change, no shape change | [plan](../../../plans/2026-11-20-arrival-sj-document.md) |
| 2026-11-22 | The multipart create on `POST /qc/incoming` is withdrawn: the receipt flow closed that route (409 `ARRIVAL_VIA_TRACKING`) | no — the route never shipped as multipart | [plan](../../../plans/2026-11-20-arrival-sj-document.md) |
| 2026-11-22 | `POST /api/app/purchase/tracking/:poSlug/shipments/:shipmentSlug/arrival` takes multipart with files; the JSON body is removed | yes — one consumer (`tracking-arrival-dialog.tsx`), updated in the same change. An open browser tab with the old bundle gets 400 and must reload | [plan](../../../plans/2026-11-20-arrival-sj-document.md) |

The integration API (`modules/integration/`) has no arrival endpoint, so it has no change.
