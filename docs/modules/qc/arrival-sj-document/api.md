# QC Incoming — arrival with Surat Jalan document — API

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/qc/`) and
the route files in `apps/api/src/modules/application/qc/`. This file lists only the endpoints
that this change touches. Error envelope and codes: `apps/api/docs/ERROR_HANDLING.md`.

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| POST | `/api/app/qc/incoming` | Create an arrival with its files in one multipart request. Consumer: `Catat Kedatangan` dialog | `qc:incoming:create` + PO category receive key | 201 | 400, 401, 403, 404, 409, 413 | implemented (changed: JSON → multipart) |
| POST | `/api/app/qc/attachment/:owner_type/:owner_slug` | Upload one file. New field `document_type`. Consumer: `Tambah Lampiran` dialog | owner write key | 201 | 400, 401, 403, 404, 409, 413 | implemented (changed) |
| DELETE | `/api/app/qc/attachment/:owner_type/:owner_slug/:attachment_slug` | Delete one file with a reason. New guards for owner `INCOMING`. Consumer: `Hapus Lampiran` dialog | owner write key | 200 | 400, 401, 403, 404, 409 | implemented (changed) |
| GET | `/api/app/qc/incoming/:slug` | Detail. Each attachment now has `document_type`. Consumer: section `Lampiran` | `qc:incoming:read` | 200 | 401, 403, 404 | implemented (changed, additive) |

## Create request (multipart)

- Part `payload`: one JSON text with the present create fields (`po_slug`,
  `expected_po_version`, `idempotency_key`, `sj_number`, `sj_date`, `qc_warehouse_slug`,
  `notes`, `items`). The shared create schema validates it.
- Parts `sj_files`: 1 to 5 files of type `SURAT_JALAN`.
- Parts `packing_list_files`: 0 to 4 files of type `PACKING_LIST`.
- `sj_files` and `packing_list_files` together hold at most 5 files.
- Each file is at most 50 MB. The files of one request are at most 100 MB in total.
- The route sets `bodyLimit` to 100 MiB plus 1 MiB of multipart overhead, before the body is
  parsed (S06, S22). The service checks the exact file sizes again. A request over the limit
  gets 413 and stores nothing.
- The server sets the title: `Surat Jalan <sj_number>` or `Packing List <sj_number>`.
- `idempotency_key` is now required (S11). The request hash covers the payload and the SHA-256
  of each file.
- The response is the present arrival DTO, with its `attachments`.
- Order of work (security findings SF1, SF2): the PO category check and a cheap PO version and
  status read run before the files are hashed or stored. A forbidden or stale request stores nothing.

## Upload request

- New multipart field `document_type`: `SURAT_JALAN`, `PACKING_LIST`, or `OTHER`.
- Owner `INCOMING`: the field is required.
- Owner `ISSUE` or `HANDOVER`: the field is optional; only `OTHER` is accepted.

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 400 | `QC_SJ_DOCUMENT_REQUIRED` | The create request has no `sj_files` part. `details` path: `["sj_files"]` | implemented |
| 400 | `QC_SJ_DOCUMENT_REQUIRED` | A delete would leave an `AWAITING_RECEIPT` arrival that has a Surat Jalan file without one | implemented |
| 400 | `DOCUMENT_LIMIT_REACHED` | More than 5 files in one create request | implemented |
| 400 | `VALIDATION_ERROR` | `document_type` is missing for `INCOMING`, outside the enum, or not `OTHER` for another owner | implemented |
| 400 | existing file codes | The content is not PDF, JPEG, PNG, or WebP (`assertDocumentFile`). On the create, `details` path names the part and the index of the file, for example `["sj_files", 0]` | implemented |
| 409 | `QC_ATTACHMENT_LOCKED` | A delete on an arrival in any status other than `AWAITING_RECEIPT`; an upload on a `CANCELLED` arrival | implemented |
| 409 | `IDEMPOTENCY_CONFLICT` | The same key with another payload or another file content | implemented |
| 413 | `DOCUMENT_FILE_TOO_LARGE` | One file over 50 MB, or the files of one create request over 100 MB in total | implemented |

The present errors of the create (PO version, remainder, warehouse) do not change.

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-20 | `POST /qc/incoming` takes multipart with files; the JSON body is removed | yes — one consumer (`incoming-create-dialog.tsx`), updated in the same change | [plan](../../../plans/2026-11-20-arrival-sj-document.md) |
| 2026-11-20 | `document_type` on the attachment response and the upload request | response: additive. Request: required for `INCOMING`; one consumer (`attachment-upload-dialog.tsx`), updated in the same change | [plan](../../../plans/2026-11-20-arrival-sj-document.md) |
| 2026-11-20 | Delete guards for `INCOMING` attachments | behavior change, no shape change | [plan](../../../plans/2026-11-20-arrival-sj-document.md) |

The integration API (`modules/integration/`) has no arrival create endpoint, so it has no change.
