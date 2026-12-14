# QC Attachment — Evidence Files of Incoming, Goods Issue, and Handover

> 2026-12-14: the QC handover (Penyerahan RM) was removed from the code ([plan](../../../../../../docs/plans/2026-12-14-remove-qc-handover.md)). Text below about the handover is history. The tables stay dormant until a later cleanup.

## 0. Meta

- Base: `/api/app/qc/attachment`. Source: `src/modules/application/qc/attachment/`.
- Contract: `packages/shared/src/qc/attachment/attachment.schema.ts`. The BE file `attachment.schema.ts` re-exports it.
- Mount: `qc/qc.route.ts` mounts `/attachment`.
- Tests: `src/test/qc/attachment/` (service, routes).
- Prisma models: `QCAttachment`, `QCAuditEvent`, and the owner tables `QCIncoming`, `QCIssue`, `QCHandover`.
- Related scopes: [Incoming](../incoming/README.md), [Goods Issue](../issue/README.md), [handover](../handover/README.md).

A QC attachment is an optional evidence file of exactly one owner document. The owner comes from the path: `owner_type` (`INCOMING`, `ISSUE`, `HANDOVER`) and `owner_slug`.
An upload or a delete adds 1 to the owner version. It never changes a quantity, a revision, or an approval. A delete is a tombstone.

## 1. Scope and features

| Feature | Endpoint |
| --- | --- |
| Upload one file to an owner | `POST /:owner_type/:owner_slug` (multipart) |
| Get a download URL | `GET /:owner_type/:owner_slug/:attachment_slug/download` |
| Delete an attachment (tombstone) | `DELETE /:owner_type/:owner_slug/:attachment_slug` |

The owner detail (`GET /qc/incoming/:slug`, `GET /qc/issue/:slug`, `GET /qc/handover/:slug`) lists the attachments. There is no separate list endpoint.

Out of scope:

- A required attachment. No QC action needs a file.
- A rename or a replacement. Delete the file and upload a new one.
- A hard delete of the metadata. The S3 object follows the retention policy.

## 2. Architecture and flow

| Layer | File |
| --- | --- |
| Route | `attachment.route.ts`: `requireAnyPerm` of the access level, `validate("param")`, then `requireOwnerPerm` (the key of the validated owner type), then `bodyLimit` on upload |
| Controller | `attachment.controller.ts`: parses the multipart fields with the shared schema. Upload returns 201 new and 200 replay. Download and delete return 200. |
| Service | `attachment.service.ts`: `upload`, `download`, `remove` |
| File check | `src/lib/document-file.ts`: `assertDocumentFile` (size, MIME, magic bytes) |
| Storage | `src/lib/s3.ts`: `putObject`, `deleteObject`, `presignUrl` |

```mermaid
sequenceDiagram
    participant C as Client
    participant S as attachment.service.upload
    participant S3 as S3
    participant DB as PostgreSQL
    C->>S: owner_type, owner_slug, file, title, expected_version, idempotency_key
    S->>DB: owner, owner key, category read key of every PO
    S->>DB: replay by (owner_type, idempotency_key)
    S->>S: assertDocumentFile, active count < 30
    S->>S3: putObject (outside the owner lock)
    S->>DB: transaction: lock owner FOR UPDATE, replay, version, count, insert, owner version + 1, audit event with result
    alt replay inside the lock, or failure
        S->>S3: deleteObject of this request
    end
    S-->>C: 201 new, 200 replay
```

## 3. DTO / schema (SSOT)

Source: `packages/shared/src/qc/attachment/attachment.schema.ts` (verbatim).

```ts
import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";
import { QCAttachmentOwnerTypeEnumSchema } from "../../enums.js";
import {
  DOCUMENT_ATTACHMENT_MAX_ACTIVE,
  DOCUMENT_ATTACHMENT_MAX_BYTES,
  DOCUMENT_ATTACHMENT_MIME_TYPES,
} from "../../inventory/document-attachment/document-attachment.schema.js";
import { StockReasonSchema, StockSlugSchema } from "../../inventory/stock-condition/stock-condition.schema.js";

// Same limits as the term-document and stock document attachments (contract §10).
export const QC_ATTACHMENT_MAX_BYTES = DOCUMENT_ATTACHMENT_MAX_BYTES;
export const QC_ATTACHMENT_MAX_ACTIVE = DOCUMENT_ATTACHMENT_MAX_ACTIVE;
export const QC_ATTACHMENT_MIME_TYPES = DOCUMENT_ATTACHMENT_MIME_TYPES;

// Base request for upload (multipart: title, expected_version, idempotency_key) and
// delete (JSON: expected_version, idempotency_key, reason). Routes pick and require fields.
// The owner comes from the path (owner_type + owner_slug); the request has no owner id.
// expected_version is the version of the owner document; it accepts a multipart string.
export const RequestQCAttachmentSchema = z.strictObject({
  title: z.string().trim().min(1, "Judul lampiran wajib diisi").max(120, "Judul maksimal 120 karakter").optional(),
  expected_version: zQueryNumber.pipe(z.number().int("Versi harus bilangan bulat").positive("Versi harus > 0")),
  idempotency_key: z.uuid("Idempotency key harus UUID"),
  reason: StockReasonSchema.optional(),
});
export type RequestQCAttachmentDTO = z.input<typeof RequestQCAttachmentSchema>;

// The internal file_key never goes on the wire. owner_version is the new owner version on mutation responses.
export const ResponseQCAttachmentSchema = z.strictObject({
  slug: z.string(),
  owner_type: QCAttachmentOwnerTypeEnumSchema,
  title: z.string(),
  original_name: z.string(),
  mime_type: z.enum(QC_ATTACHMENT_MIME_TYPES),
  size_bytes: z.number().int().positive().max(QC_ATTACHMENT_MAX_BYTES),
  uploaded_by: z.string(),
  created_at: zDate,
  deleted_at: zDate.nullable(),
  owner_version: z.number().int().positive().optional(),
});
export type ResponseQCAttachmentDTO = z.infer<typeof ResponseQCAttachmentSchema>;

export const ResponseQCAttachmentDownloadSchema = z.strictObject({
  url: z.url(),
  expires_at: zDate,
});
export type ResponseQCAttachmentDownloadDTO = z.infer<typeof ResponseQCAttachmentDownloadSchema>;

// Routes: /qc/attachment/:owner_type/:owner_slug and /qc/attachment/:owner_type/:owner_slug/:attachment_slug(/download).
export const ParamQCAttachmentSchema = z.object({
  owner_type: QCAttachmentOwnerTypeEnumSchema,
  owner_slug: StockSlugSchema,
  attachment_slug: StockSlugSchema.optional(),
});
export type ParamQCAttachmentDTO = z.infer<typeof ParamQCAttachmentSchema>;
```

The limits come from the document attachment contract: `QC_ATTACHMENT_MAX_BYTES = 50 * 1024 * 1024` (50 MiB), `QC_ATTACHMENT_MAX_ACTIVE = 30`, and the MIME types `application/pdf`, `image/jpeg`, `image/png`, `image/webp`.

### 3.1 Route request schemas

| Route | Schema | Required fields |
| --- | --- | --- |
| `POST /:owner_type/:owner_slug` | Multipart. `RequestQCAttachmentSchema.pick({ title, expected_version, idempotency_key }).required({ title })` | `file` (one file), `title`, `expected_version` (text), `idempotency_key` |
| `DELETE /:owner_type/:owner_slug/:attachment_slug` | JSON. `RequestQCAttachmentSchema.pick({ expected_version, idempotency_key, reason }).required({ reason })` | `expected_version` (number), `idempotency_key`, `reason` |

The request objects are strict. An extra field, for example an owner id, returns 422. `expected_version` is the current version of the owner document.

### 3.2 Response fields

| Field | Meaning |
| --- | --- |
| `slug` | `qcat-<uuid>` |
| `owner_type` | `INCOMING`, `ISSUE`, or `HANDOVER` |
| `title`, `original_name` | Trimmed title (max 120) and the file name (max 255 characters) |
| `mime_type`, `size_bytes` | Detected MIME type and the file size |
| `uploaded_by`, `created_at` | Actor email and time |
| `deleted_at` | `null` for an active file |
| `owner_version` | Upload and delete responses only. The new version of the owner document. |

The internal `file_key` never goes on the wire. Download returns `{ url, expires_at }`.

## 4. Routing

| Method | Path | Route permission | Service permission | Success | Main errors |
| --- | --- | --- | --- | --- | --- |
| POST | `/:owner_type/:owner_slug` | one of `qc:incoming:create`, `qc:issue:write`, `qc:handover:write`, then the write key of `owner_type` | write key of the owner + category read key of every PO of the owner | 201 new, 200 replay, `ResponseQCAttachmentDTO` | 400, 401, 403, 404, 409, 413, 422 |
| GET | `/:owner_type/:owner_slug/:attachment_slug/download` | one of `qc:incoming:read`, `qc:issue:read`, `qc:handover:read`, then the read key of `owner_type` | read key of the owner + category read key | 200 `ResponseQCAttachmentDownloadDTO` | 401, 403, 404, 422 |
| DELETE | `/:owner_type/:owner_slug/:attachment_slug` | write keys as upload | write key of the owner + category read key | 200 `ResponseQCAttachmentDTO` (tombstone, new or replay) | 401, 403, 404, 409, 422 |

Owner keys:

| `owner_type` | Read key | Write key |
| --- | --- | --- |
| `INCOMING` | `qc:incoming:read` | `qc:incoming:create` |
| `ISSUE` | `qc:issue:read` | `qc:issue:write` |
| `HANDOVER` | `qc:handover:read` | `qc:handover:write` |

Rules:

- A system position (`is_system`) passes every permission check.
- The owner key check runs before the body limit and before the owner lookup. The service check stays the authority.
- Upload: the route `bodyLimit` is 50 MiB + 1 MiB. The service checks the exact size, the declared MIME, and the magic bytes.
- Upload stores the object in S3 before the owner lock. If the transaction fails, or the request is a replay inside the lock, the service deletes the new object.
- Upload: at most 30 active attachments per owner. The service checks the count before S3 and again under the lock.
- Download returns a presigned URL with `Content-Disposition: inline; filename*=UTF-8''<original name>`. The time to live is `S3_PRESIGNED_TTL_SEC`.
- A deleted attachment returns 404 on download. A second delete with a new key and the current version also returns 404.
- An attachment of a `CANCELLED` owner can still be uploaded through the API. The UI hides the upload for a cancelled Incoming.

### 4.1 Idempotency

| Operation | Unique key | Hash fields |
| --- | --- | --- |
| Upload | `qc_attachments (owner_type, idempotency_key)` | `owner_type`, `owner_slug`, trimmed `title`, `expected_version`, `original_name`, declared `mime_type`, `size_bytes`, SHA-256 of the content |
| Delete | `qc_attachments (owner_type, delete_idempotency_key)` | `owner_type`, `owner_slug`, `attachment_slug`, `expected_version`, trimmed `reason` |

- The key scope is the owner type, not the actor. The same key from another actor on the same owner type is a replay or a conflict.
- The replay check runs before the version check. A replay returns the first response from the audit event payload (`ATTACHMENT_ADDED` or `ATTACHMENT_DELETED`).
- The same key with another payload returns 409 `IDEMPOTENCY_CONFLICT`. A delete key that another attachment already used also returns 409 `IDEMPOTENCY_CONFLICT`.

## 5. Database and index

Models: see `apps/api/docs/DATABASE.md` §QC Incoming.

- `qc_attachments`: `slug @unique`, `file_key @unique`, `@@unique([owner_type, idempotency_key])`, `@@unique([owner_type, delete_idempotency_key])`. Indexes `(incoming_id, deleted_at)`, `(issue_id, deleted_at)`, `(handover_id, deleted_at)`.
- CHECK constraints: `size_bytes BETWEEN 1 AND 52428800`; exactly the owner column of `owner_type` is set; a deleted row has `deleted_by` and `delete_reason`.
- Foreign keys to the owner tables use `ON DELETE RESTRICT`.

## 6. Error catalog

| HTTP | Code | Message | Trigger |
| --- | --- | --- | --- |
| 400 | `DOCUMENT_FILE_INVALID` | `File harus PDF, JPEG, PNG, atau WebP dan isinya sesuai format` | Empty file, other type, or content that does not match the MIME |
| 400 | `DOCUMENT_LIMIT_REACHED` | `Maksimal 30 lampiran aktif per dokumen` | 30 active attachments already |
| 401 | `UNAUTHORIZED` | `Bearer token required`, `Invalid or expired access token`, `Account not found` | Authentication failure |
| 403 | `FORBIDDEN` | `One permission required: <keys>`, `Permission required: <key>` | No key of the access level, no key of the owner type, or no category read key |
| 404 | `QC_DOCUMENT_NOT_FOUND` | `Dokumen pemilik lampiran tidak ditemukan` | Unknown owner |
| 404 | `QC_DOCUMENT_NOT_FOUND` | `Lampiran tidak ditemukan` | Unknown attachment, an attachment of another owner, or a deleted attachment |
| 409 | `IDEMPOTENCY_CONFLICT` | `Idempotency key sudah dipakai untuk payload lain` | Same key with another payload |
| 409 | `STALE_VERSION` | `Versi dokumen sudah berubah, muat ulang data` | `expected_version` is not the owner version |
| 413 | `DOCUMENT_FILE_TOO_LARGE` | `Ukuran file maksimal 50 MB` | Body or file larger than the limit |
| 422 | `VALIDATION_ERROR` | `Validasi gagal`, `File lampiran wajib diisi`, `Kirim satu file per unggahan`, `Data lampiran tidak valid` | Param or JSON schema failure, no file, more than one file, or multipart fields not valid |

The error body is `{ success: false, error, message, code, requestId }`. A `VALIDATION_ERROR` also has `details`.

## 7. Testing

| File | Scope |
| --- | --- |
| `packages/shared/src/qc/attachment/attachment.schema.test.ts` | Limits, request, response, param |
| `src/test/qc/attachment/attachment.service.test.ts` | Upload (QC-23, QC-24), download and delete (QC-24) |
| `src/test/qc/attachment/attachment.routes.test.ts` | 401, 403, 422, 201 then 200 with `safeParse` of the shared schema, owner key before the body limit (SEC-QC-04), delete key order (CR-6) |

Run from `apps/api` on the assigned test slot: `bun test --serial src/test/qc/attachment`.
The tests replace `putObject`, `deleteObject`, and `presignUrl` with spies. They do not call S3.

## 8. Add-feature checklist

1. Change `attachment.schema.ts` in `packages/shared` first, with a schema test.
2. Write the failing service or route test, then change the service.
3. Keep the S3 write outside the owner lock and delete the object on a failure or a replay.
4. Keep the owner permission and the category read check in the service.
5. Update this README, `frontend-integration.md`, the UIT document, and the Postman folder `QC → Attachment`.
6. Run `bun run typecheck` and the affected tests on the assigned test slot.

## 9. Cross-references

- FE contract: [frontend-integration.md](./frontend-integration.md).
- Owners: [Incoming](../incoming/README.md), [Goods Issue](../issue/README.md), [handover](../handover/README.md).
- Document file check: [FG stock reject](../../inventory/fg/stock/reject/README.md) uses the same `assertDocumentFile`.
- Database: [../../../DATABASE.md](../../../DATABASE.md).
- Global: [ERROR_HANDLING](../../../ERROR_HANDLING.md), [AUTH](../../../AUTH.md).
- UIT: [QC Incoming FE UIT](../../../../../../docs/testing/qc-incoming-fe-uit.md).
