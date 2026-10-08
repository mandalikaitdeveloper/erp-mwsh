# Outlet Upload (Sales/BARDAT) — Frontend Integration (BE→FE contract)

> Backend-owned contract for the frontend track. Source of truth:
> [`./README.md`](./README.md) and `packages/shared/src/outlet/upload/upload.schema.ts`.
> **Base path:** `/api/app/outlet`. **Auth:** Bearer + `requireActive` handled by `apiFetch`.

## A. Endpoints

| Action | Method + path |
| ------ | ------------- |
| Preview (upload file) | `POST /sales/upload/preview` · `POST /bardat/upload/preview`, multipart field `file` |
| Get preview + invalid | `GET /{kind}/upload/preview/:upload_id?page&take` |
| Execute (commit) | `POST /{kind}/upload/execute`, JSON `{ upload_id }` |

`kind` maps to the segment (`sales` | `bardat`) and to the permission key
(`outlet:sales:upload` | `outlet:bardat:upload`). System roles bypass; non-system
roles require the exact key.

## B. Shared schemas (import directly — no local mirror)

```ts
import {
  OutletUploadRowSchema,
  RequestOutletUploadSchema,
  ParamOutletUploadSchema,
  QueryOutletUploadSchema,
  ResponseOutletUploadPreviewSchema,
  ResponseOutletUploadInvalidSchema,
  ResponseOutletUploadDetailSchema,
  ResponseOutletUploadSchema,
  OUTLET_UPLOAD_MAX_FILE_BYTES,
  OUTLET_UPLOAD_MAX_ROWS,
  OUTLET_UPLOAD_PREVIEW_TTL_SECONDS,
} from "@erp/shared/outlet/upload/upload.schema";
```

- Parse every untrusted API response with the matching `Response*Schema.safeParse`
  before returning; a failed parse maps to `ApiClientError(502, ...)`.
- `expires_at` / `saved_at` are `Date` (`zDate`); JSON wire values are ISO strings.
- `GET` detail reuses the canonical `{ items, total, page, take, query }` shape.
- Use `QueryOutletUploadSchema` in `validateSearch`; the FE service uses raw
  `string` for `upload_id` (Param schemas are BE-route-only).

## C. Suggested service surface (`features/outlet/upload/upload.service.ts`)

```ts
export const preview = (kind, file: File): Promise<ResponseOutletUploadPreviewDTO>;
export const getPreview = (kind, uploadId: string, query: QueryOutletUploadDTO): Promise<ResponseOutletUploadDetailDTO>;
export const execute = (kind, uploadId: string): Promise<ResponseOutletUploadDTO>;
```

- `preview` uses `apiFetch(formData)` with field `file`; no CSRF, no new auth store.
- Query key family `['outlet-upload', kind, 'preview', uploadId, query]`; no polling.
- On successful execute, remove the consumed preview query; do not invalidate
  unrelated master/Forecast queries.

## D. UI state contract

- `expires_at` is authoritative; a countdown must not invent server validity.
- Save button enabled only for a valid, unsaved, unexpired preview.
- A changed file clears the preview and result.
- 409 → direct the user to preview again; 404/expiry → save disabled; failure never
  shows success; double submit disabled while the mutation is pending.
- Render `original_filename`, `outlet_code`, `product_code`, `date` and `reasons`
  as React text (no HTML injection). Store nothing in `localStorage`/`sessionStorage`.

## E. Notes

- `original_filename` is display-only; the server decides the storage path.
- Preview never writes the active file; only `execute` commits.
- Empty `OUTLET_JSON_STORAGE_DIR` makes backend upload operations fail with a
  storage configuration error (surfaced as a normal API error to the client).
