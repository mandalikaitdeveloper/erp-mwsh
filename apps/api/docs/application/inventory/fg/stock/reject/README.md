# FG Stock Reject — GOOD to REJECT per Location

## 0. Meta

- Base: `/api/app/inventory/fg/stock/rejects`. Source: `src/modules/application/inventory/fg/stock/reject/`.
- Contract: `packages/shared/src/inventory/fg/stock/reject/reject.schema.ts` and `packages/shared/src/inventory/document-attachment/document-attachment.schema.ts`. The BE file `reject.schema.ts` re-exports both.
- Mount: `fg/stock/stock.route.ts` mounts `/rejects` after `/import` and before the dynamic stock paths.
- Tests: `src/test/inventory/fg/stock/reject/` (service, routes), `src/test/inventory/document-attachment/document-file.test.ts`.
- Prisma models: `StockConditionDocument`, `StockDocumentAttachment`, `FGStock`, `StockMovement`.
- Related scope: [stock condition](../../../stock-condition/README.md).

A reject moves an FG qty from `GOOD` to `REJECT` at one warehouse or outlet. The qty stays at the same location.
A reversal moves the full qty back from `REJECT` to `GOOD`. Each document can have up to 30 active attachments.

## 1. Scope and features

| Feature | Endpoint |
| --- | --- |
| List reject and reversal documents | `GET /` |
| Create a reject | `POST /` |
| Detail of one document | `GET /:slug` |
| Reverse a reject | `POST /:slug/reverse` |
| Upload an attachment | `POST /:slug/attachments` (multipart) |
| Get a download URL | `GET /:slug/attachments/:attachment_slug/download` |
| Delete an attachment (tombstone) | `DELETE /:slug/attachments/:attachment_slug` |

Out of scope:

- `HOLD` for FG. The FG condition set is `GOOD` and `REJECT` only.
- A partial reversal. The reversal always uses the full qty of the original document.
- A reversal of a reversal document.
- Physical transfer, disposal, or a return to supplier.
- A delete of a document. Documents stay for audit.

## 2. Architecture and flow

| Layer | File |
| --- | --- |
| Route | `reject.route.ts`: `requirePerm` on each route, `validate` for json/query/param, `bodyLimit` on upload |
| Controller | `reject.controller.ts`: 201 for a new document or attachment, 200 for a replay, a read, or a delete; `logActivity` only for a new write |
| Service | `reject.service.ts`: `create`, `reverse`, `list`, `detail`, `uploadAttachment`, `getAttachmentDownload`, `removeAttachment` |
| Ledger | `src/lib/stock-ledger.ts`: `postStockEntries`, `lockStockWarehouse`, `stockRequestHash` |
| File check | `src/lib/document-file.ts`: `assertDocumentFile` (size, MIME, magic bytes) |
| Storage | `src/lib/s3.ts`: `putObject`, `deleteObject`, `presignUrl` |

```mermaid
sequenceDiagram
    participant C as Client
    participant R as POST /rejects
    participant S as reject.service.create
    participant DB as PostgreSQL
    C->>R: body + idempotency_key
    R->>S: validated body, actor
    S->>DB: find replay (scope FG_STOCK_REJECT:actor, key)
    alt same key, same hash
        S-->>R: first document, replayed=true
        R-->>C: 200
    else same key, other hash
        S-->>R: 409 IDEMPOTENCY_CONFLICT
    else new key
        S->>DB: transaction: document number lock, replay check, warehouse lock, document insert
        S->>DB: postStockEntries GOOD -qty, REJECT +qty (same location, same period)
        S-->>R: new document, replayed=false
        R-->>C: 201 + activity log
    end
```

```mermaid
sequenceDiagram
    participant C as Client
    participant R as POST /rejects/:slug/reverse
    participant S as reject.service.reverse
    participant DB as PostgreSQL
    C->>R: expected_version, idempotency_key, reason
    R->>S: slug, body, actor
    S->>DB: find replay (scope FG_STOCK_REJECT_REVERSE:actor, key)
    S->>DB: transaction: lock original FOR UPDATE, check operation, version, status
    S->>DB: insert REVERSAL document (REJECT -> GOOD, full qty, today Asia/Jakarta)
    S->>DB: postStockEntries REJECT -qty, GOOD +qty
    S->>DB: original status REVERSED, version + 1
    R-->>C: 201 (200 for a replay)
```

## 3. DTO / schema (SSOT)

Source: `packages/shared/src/inventory/fg/stock/reject/reject.schema.ts` (verbatim).

```ts
import { z } from "zod";
import { zDate, zQueryNumber } from "../../../../lib/boundary.js";
import {
  ConditionDocumentOperationEnumSchema,
  ConditionDocumentStatusEnumSchema,
  MOVEMENT_LOCATION_TYPE,
} from "../../../../enums.js";
import {
  FGStockNonnegativeQuantitySchema,
  FGStockQuantitySchema,
  StockBusinessDateSchema,
  StockConditionDocumentReferenceSchema,
  StockConditionLocationSchema,
  StockNotesSchema,
  StockReasonSchema,
  StockSlugSchema,
} from "../../../stock-condition/stock-condition.schema.js";
import { ResponseDocumentAttachmentSchema } from "../../../document-attachment/document-attachment.schema.js";

// ─── Request: base for create (POST /rejects) and reverse (POST /rejects/:slug/reverse) ──
// Server sets GOOD -> REJECT, the actor, and the status; the strict object rejects those fields.
export const RequestRejectFGSchema = z.strictObject({
  fg_slug: StockSlugSchema,
  location_type: z.enum(MOVEMENT_LOCATION_TYPE, { error: "Tipe lokasi harus WAREHOUSE atau OUTLET" }),
  location_slug: StockSlugSchema,
  occurred_on: StockBusinessDateSchema,
  qty: FGStockQuantitySchema,
  reason: StockReasonSchema,
  notes: StockNotesSchema.optional(),
  idempotency_key: z.uuid("Idempotency key harus UUID"),
  expected_version: z.number().int("Versi harus bilangan bulat").positive("Versi harus > 0").optional(),
});
export type RequestRejectFGDTO = z.input<typeof RequestRejectFGSchema>;

// ─── Response: reject or reversal document ─────────────────────────────
const fgBalance = z.object({ before: FGStockNonnegativeQuantitySchema, after: FGStockNonnegativeQuantitySchema });

export const ResponseRejectFGSchema = z.object({
  slug: z.string(),
  document_number: z.string(),
  version: z.number().int().positive(),
  status: ConditionDocumentStatusEnumSchema,
  operation: ConditionDocumentOperationEnumSchema,
  fg: z.object({ slug: z.string(), code: z.string(), name: z.string() }),
  location: StockConditionLocationSchema,
  occurred_on: StockBusinessDateSchema,
  qty: FGStockQuantitySchema,
  reason: z.string(),
  notes: z.string().nullable(),
  balances: z.object({ good: fgBalance, reject: fgBalance }),
  posting_group_id: z.uuid(),
  created_by: z.string(),
  created_at: zDate,
  reversal_of: StockConditionDocumentReferenceSchema.nullable(),
  reversed_by: StockConditionDocumentReferenceSchema.nullable(),
  attachments: z.array(ResponseDocumentAttachmentSchema),
});
export type ResponseRejectFGDTO = z.infer<typeof ResponseRejectFGSchema>;

// ─── Query / Param ──────────────────────────────────────────────────────
export const REJECT_FG_SORT_KEYS = ["created_at", "occurred_on", "document_number"] as const;

export const QueryRejectFGSchema = z.object({
  search: z.string().trim().max(100, "Pencarian maksimal 100 karakter").transform((value) => value || undefined).optional(),
  status: ConditionDocumentStatusEnumSchema.optional(),
  fg_slug: StockSlugSchema.optional(),
  location_type: z.enum(MOVEMENT_LOCATION_TYPE).optional(),
  location_slug: StockSlugSchema.optional(),
  date_from: StockBusinessDateSchema.optional(),
  date_to: StockBusinessDateSchema.optional(),
  page: zQueryNumber.pipe(z.number().int().min(1, "Halaman minimal 1")).default(1),
  take: zQueryNumber.pipe(z.number().int().min(1, "Jumlah per halaman minimal 1").max(100, "Jumlah per halaman maksimal 100")).default(25),
  sortBy: z.enum(REJECT_FG_SORT_KEYS).default("created_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
export type QueryRejectFGDTO = z.infer<typeof QueryRejectFGSchema>;

export const ParamRejectFGSchema = z.object({
  slug: StockSlugSchema,
});
export type ParamRejectFGDTO = z.infer<typeof ParamRejectFGSchema>;
```

Source: `packages/shared/src/inventory/document-attachment/document-attachment.schema.ts` (verbatim).

```ts
import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";
import {
  PURCHASE_TERM_DOCUMENT_MAX_ACTIVE,
  PURCHASE_TERM_DOCUMENT_MAX_BYTES,
  PURCHASE_TERM_DOCUMENT_MIME_TYPES,
} from "../../purchase/po/term-document/term-document.schema.js";
import { StockReasonSchema, StockSlugSchema } from "../stock-condition/stock-condition.schema.js";

// Same limits as the term-document attachments (contract §10).
export const DOCUMENT_ATTACHMENT_MAX_BYTES = PURCHASE_TERM_DOCUMENT_MAX_BYTES;
export const DOCUMENT_ATTACHMENT_MAX_ACTIVE = PURCHASE_TERM_DOCUMENT_MAX_ACTIVE;
export const DOCUMENT_ATTACHMENT_MIME_TYPES = PURCHASE_TERM_DOCUMENT_MIME_TYPES;

// Base request for upload (multipart: title, expected_version, idempotency_key) and
// delete (JSON: expected_version, idempotency_key, reason). Routes pick and require fields.
// expected_version accepts a multipart string through the shared boundary helper.
export const RequestDocumentAttachmentSchema = z.strictObject({
  title: z.string().trim().min(1, "Judul lampiran wajib diisi").max(120, "Judul maksimal 120 karakter").optional(),
  expected_version: zQueryNumber.pipe(z.number().int("Versi harus bilangan bulat").positive("Versi harus > 0")),
  idempotency_key: z.uuid("Idempotency key harus UUID"),
  reason: StockReasonSchema.optional(),
});
export type RequestDocumentAttachmentDTO = z.input<typeof RequestDocumentAttachmentSchema>;

export const ResponseDocumentAttachmentSchema = z.strictObject({
  slug: z.string(),
  title: z.string(),
  original_name: z.string(),
  mime_type: z.enum(DOCUMENT_ATTACHMENT_MIME_TYPES),
  size_bytes: z.number().int().positive().max(DOCUMENT_ATTACHMENT_MAX_BYTES),
  uploaded_by: z.string(),
  created_at: zDate,
  deleted_at: zDate.nullable(),
});
export type ResponseDocumentAttachmentDTO = z.infer<typeof ResponseDocumentAttachmentSchema>;

export const ResponseDocumentAttachmentDownloadSchema = z.strictObject({
  url: z.url(),
  expires_at: zDate,
});
export type ResponseDocumentAttachmentDownloadDTO = z.infer<typeof ResponseDocumentAttachmentDownloadSchema>;

export const ParamDocumentAttachmentSchema = z.object({
  slug: StockSlugSchema,
  attachment_slug: StockSlugSchema,
});
export type ParamDocumentAttachmentDTO = z.infer<typeof ParamDocumentAttachmentSchema>;
```

The limits come from the PO term-document contract: `DOCUMENT_ATTACHMENT_MAX_BYTES = 50 * 1024 * 1024` (50 MiB), `DOCUMENT_ATTACHMENT_MAX_ACTIVE = 30`, and the MIME types `application/pdf`, `image/jpeg`, `image/png`, `image/webp`.

### 3.1 Route request schemas

The routes pick fields from the shared base schemas (`reject.route.ts`, `reject.controller.ts`):

| Route | Schema | Required fields |
| --- | --- | --- |
| `POST /` | `RequestRejectFGSchema.omit({ expected_version: true })` | `fg_slug`, `location_type`, `location_slug`, `occurred_on`, `qty`, `reason`, `idempotency_key`. `notes` is optional. |
| `POST /:slug/reverse` | `RequestRejectFGSchema.pick({ expected_version, idempotency_key, reason }).required({ expected_version })` | `expected_version`, `idempotency_key`, `reason` |
| `POST /:slug/attachments` | Multipart. `RequestDocumentAttachmentSchema.pick({ title, expected_version, idempotency_key }).required({ title })` | `file`, `title`, `expected_version` (text), `idempotency_key` |
| `DELETE /:slug/attachments/:attachment_slug` | `RequestDocumentAttachmentSchema.pick({ expected_version, idempotency_key, reason }).required({ reason })` | `expected_version` (number), `idempotency_key`, `reason` |

All request objects are strict. An unknown field, for example `from_condition`, returns 422.

### 3.2 Response fields

| Field | Meaning |
| --- | --- |
| `slug`, `document_number` | `scd-<uuid>`. `RJF-YYYYMM-NNNNN` for a reject, `RJR-YYYYMM-NNNNN` for a reversal. |
| `version` | Starts at 1. A reversal, an upload, or an attachment delete adds 1 to the document version. |
| `status` | `POSTED`, or `REVERSED` after a reversal. A reversal document stays `POSTED`. |
| `operation` | `RECLASSIFY` for a reject, `REVERSAL` for a reversal. |
| `fg` | `{ slug, code, name }` of the FG. |
| `location` | `{ type, slug, name }`. `type` is `WAREHOUSE` or `OUTLET`. |
| `occurred_on` | Business date. A reversal uses the date of the reversal (today in Asia/Jakarta). |
| `qty` | Integer > 0. |
| `balances.good`, `balances.reject` | `{ before, after }` of the posting period at that location. |
| `reversal_of`, `reversed_by` | Link between the reject and its reversal. |
| `attachments[]` | All attachments in upload order, including deleted ones (`deleted_at` is not `null`). |
| `created_by`, `created_at` | Actor email and time. |

## 4. Routing

| Method | Path | Permission | Success | Main errors |
| --- | --- | --- | --- | --- |
| GET | `/` | `inventory:fg-stock:read` and `inventory:fg-stock:reject` | 200 `PaginatedResponse<ResponseRejectFGDTO, QueryRejectFGDTO>` | 401, 403, 422 |
| POST | `/` | `inventory:fg-stock:reject` | 201 new, 200 replay, `ResponseRejectFGDTO` | 400, 401, 403, 404, 409, 422 |
| GET | `/:slug` | `inventory:fg-stock:read` and `inventory:fg-stock:reject` | 200 `ResponseRejectFGDTO` | 401, 403, 404, 422 |
| POST | `/:slug/reverse` | `inventory:fg-stock:reverse-reject` | 201 new, 200 replay, `ResponseRejectFGDTO` (the reversal document) | 400, 401, 403, 404, 409, 422 |
| POST | `/:slug/attachments` | `inventory:fg-stock:reject` | 201 new, 200 replay, `ResponseDocumentAttachmentDTO` | 400, 401, 403, 404, 409, 413, 422 |
| GET | `/:slug/attachments/:attachment_slug/download` | `inventory:fg-stock:read` and `inventory:fg-stock:reject` | 200 `ResponseDocumentAttachmentDownloadDTO` | 401, 403, 404, 422 |
| DELETE | `/:slug/attachments/:attachment_slug` | `inventory:fg-stock:reverse-reject` | 200 `ResponseDocumentAttachmentDTO` (tombstone) | 401, 403, 404, 409, 422 |

Rules:

- A system position (`is_system`) passes every permission check.
- `outlet:stock:read` and `inventory:fg-stock:write` do not give access to these routes.
- The idempotency scope is per actor: `FG_STOCK_REJECT:<account id>` and `FG_STOCK_REJECT_REVERSE:<account id>`. The same key from another actor is a new request.
- The replay check runs before the date, version, and balance checks. A retry after a version change still returns the first result.
- `occurred_on` must not be after today and must be in the correction window (current month and 6 months back), both in Asia/Jakarta.
- A warehouse location must have the type `FINISH_GOODS`, must not be in the trash, and must not be `QC_INCOMING`. An outlet must not be in the trash. The outlet is found by `slug`.
- List `search` matches the start of `document_number`, or the FG `code` or `name` (contains, case-insensitive, first 500 FG).
- Upload: the route `bodyLimit` is 50 MiB + 1 MiB. The service checks the exact file size, the declared MIME, and the magic bytes.
- Upload stores the object in S3 first, outside the document lock. If the transaction fails or the request is a replay, the service deletes the new object.
- Download returns a presigned URL with `Content-Disposition: inline; filename*=UTF-8''<original name>`. The time to live is `S3_PRESIGNED_TTL_SEC` (default 3600 s).
- Delete is a tombstone. The metadata stays. A deleted attachment returns 404 on download. A second delete with a new key and the current version also returns 404.

## 5. Database and index

Models: see `apps/api/docs/DATABASE.md` §Stock Condition.

- `stock_condition_documents`: `slug @unique`, `document_number @unique`, `posting_group_id @unique`, `reversal_of_id @unique`, `@@unique([idempotency_scope, idempotency_key])`.
- Indexes used by the list: `(entity_type, entity_id)`, `(location_id, created_at)`, `(status, created_at)`, `created_at`, `occurred_on`, `(entity_type, occurred_on)`.
- CHECK constraints: `version > 0`, `qty > 0`, `from_condition <> to_condition`, FG without `HOLD`, FG qty is an integer, and `operation = REVERSAL` exactly when `reversal_of_id` is set.
- `stock_document_attachments`: `slug @unique`, `file_key @unique`, `@@unique([document_id, idempotency_key])`, `@@unique([document_id, delete_idempotency_key])`, `@@index([document_id, deleted_at])`, CHECK `size_bytes BETWEEN 1 AND 52428800`.
- The document number uses a monthly sequence per prefix. A transaction advisory lock on the prefix and month serializes the number.

## 6. Error catalog

| HTTP | Code | Message | Trigger |
| --- | --- | --- | --- |
| 400 | `STOCK_DATE_INVALID` | `Tanggal tidak boleh melewati hari ini` | `occurred_on` after today (Asia/Jakarta) |
| 400 | `BAD_REQUEST` | `Bulan di luar jangkauan koreksi (maks 6 bulan ke belakang, tidak boleh bulan depan)` | `occurred_on` outside the correction window |
| 400 | `WAREHOUSE_STOCK_ROLE_INVALID` | `Gudang QC_INCOMING tidak menyimpan stok FG` | Warehouse with `stock_role = QC_INCOMING` |
| 400 | `STOCK_INSUFFICIENT` | `Saldo kondisi stok tidak mencukupi` | `GOOD` (create) or `REJECT` (reverse) is too low now or in a later month |
| 400 | `STOCK_DOCUMENT_STATE_INVALID` | `Dokumen pembalik tidak dapat dibalik lagi` | Reverse of a `REVERSAL` document |
| 400 | `DOCUMENT_FILE_INVALID` | `File harus PDF, JPEG, PNG, atau WebP dan isinya sesuai format` | Empty file, other type, or content that does not match the MIME |
| 400 | `DOCUMENT_LIMIT_REACHED` | `Maksimal 30 lampiran aktif per dokumen` | 30 active attachments already |
| 401 | `UNAUTHORIZED` | `Bearer token required`, `Invalid or expired access token`, `Account not found` | Authentication failure |
| 403 | `FORBIDDEN` | `Permission required: <key>` | Missing permission key, or account not `ACTIVE` |
| 404 | `STOCK_ITEM_NOT_FOUND` | `FG tidak ditemukan` | Unknown or deleted FG |
| 404 | `STOCK_LOCATION_NOT_FOUND` | `Lokasi tidak ditemukan` | Unknown, deleted, or non-FG warehouse, or unknown outlet |
| 404 | `STOCK_DOCUMENT_NOT_FOUND` | `Dokumen reject FG tidak ditemukan` or `Lampiran tidak ditemukan` | Unknown document, or unknown or deleted attachment |
| 409 | `IDEMPOTENCY_CONFLICT` | `Idempotency key sudah dipakai untuk payload lain` | Same key with another payload (create, reverse, upload, delete) |
| 409 | `STALE_VERSION` | `Versi dokumen sudah berubah, muat ulang data` | `expected_version` is not the current version |
| 409 | `STOCK_DOCUMENT_REVERSED` | `Dokumen reject sudah dibalik` | Second reverse with a new key |
| 409 | `STOCK_POSTING_CONFLICT` | `Posting stok bentrok, coba lagi` or `Saldo stok berubah bersamaan, coba lagi` | Concurrent posting on the same balance row |
| 413 | `DOCUMENT_FILE_TOO_LARGE` | `Ukuran file maksimal 50 MB` | Body or file larger than the limit |
| 422 | `VALIDATION_ERROR` | `Validasi gagal`, `File lampiran wajib diisi`, `Kirim satu file per unggahan`, `Data lampiran tidak valid` | Schema failure, no file, more than one file, or multipart fields not valid |

The error body is `{ success: false, error, message, code, requestId }`. A `VALIDATION_ERROR` also has `details`.

## 7. Testing

| File | Scope |
| --- | --- |
| `packages/shared/src/inventory/fg/stock/reject/reject.schema.test.ts` | Request, response, query and param, permission registry |
| `packages/shared/src/inventory/document-attachment/document-attachment.schema.test.ts` | Limits, request, response, param |
| `src/test/inventory/fg/stock/reject/reject.service.test.ts` | `create`, `reverse`, `list`, attachments, Asia/Jakarta business date, concurrent identical requests |
| `src/test/inventory/fg/stock/reject/reject.routes.test.ts` | 401, 403, 201/200 with `safeParse` of the shared schema, reverse, attachments |
| `src/test/inventory/document-attachment/document-file.test.ts` | `detectDocumentFile`, `assertDocumentFile` |

Run from `apps/api` with the explicit test-slot environment: `bun test --serial src/test/inventory/fg/stock/reject src/test/inventory/document-attachment`.
The route test replaces `putObject`, `deleteObject`, and `presignUrl` with spies. It does not call S3.

## 8. Add-feature checklist

1. Change `reject.schema.ts` or `document-attachment.schema.ts` in `packages/shared` first, with a schema test.
2. Write the failing service or route test, then change the service.
3. Keep each stock change in `postStockEntries` inside the document transaction.
4. Keep the replay check before the date, version, and balance checks.
5. Update this README, `frontend-integration.md`, the UIT document, and the Postman folder `Inventory → FG → Stock → Reject`.
6. Run `bun run typecheck` and the affected tests on the assigned test slot.

## 9. Cross-references

- FE contract: [frontend-integration.md](./frontend-integration.md).
- Stock condition: [../../../stock-condition/README.md](../../../stock-condition/README.md).
- FG stock (older scope document): [../README.md](../README.md).
- Database: [../../../../../DATABASE.md](../../../../../DATABASE.md).
- Global: [ERROR_HANDLING](../../../../../ERROR_HANDLING.md), [AUTH](../../../../../AUTH.md).
- UIT: [inventory stock condition FE UIT](../../../../../../../../docs/testing/inventory-stock-condition-fe-uit.md).
