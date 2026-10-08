# Module: Outlet Upload (Sales & BARDAT JSON)

## 0. Meta

|              |                                                                     |
| ------------ | ------------------------------------------------------------------- |
| **Base path** | `/api/app/outlet` (`/sales/upload/*`, `/bardat/upload/*`)          |
| **Source**   | `src/modules/application/outlet/upload/`                            |
| **Tests**    | `src/test/outlet/upload/`, `src/test/lib/atomic-json-file.test.ts`  |
| **Contract** | `packages/shared/src/outlet/upload/upload.schema.ts` (canonical)    |
| **Storage**  | `apps/api/src/lib/atomic-json-file.ts` (generic file primitive)     |
| **Spec**     | `docs/superpowers/specs/2026-10-08-outlet-json-upload-design.md`    |
| **Plan**     | `docs/superpowers/plans/2026-10-08-outlet-json-upload.md`           |
| **Sub-modules** | `upload/` under the flat `outlet/` master module                 |

Uploads a monthly Sales or BARDAT JSON file, validates rows against the Outlet and
FinishGood masters, previews summary/invalid rows, then atomically replaces one
`<kind>/YYYY-MM.json` file on persistent local VPS storage. **No raw rows are
written to PostgreSQL** and **no migration or new model exists** — the DB is used
only for auth, batch master matching and the existing activity log. Redis holds
the owner-bound preview session and the short-lived commit lease.

## 1. Scope

| Method | Path                                             | Input                    | Output |
| ------ | ------------------------------------------------ | ------------------------ | ------ |
| POST   | `/sales/upload/preview`                          | multipart field `file`   | Preview, 201 |
| POST   | `/bardat/upload/preview`                         | multipart field `file`   | Preview, 201 |
| GET    | `/sales/upload/preview/:upload_id`               | query `page`, `take`     | Preview + invalid page, 200 |
| GET    | `/bardat/upload/preview/:upload_id`              | query `page`, `take`     | Preview + invalid page, 200 |
| POST   | `/sales/upload/execute`                          | JSON `{ upload_id }`     | Result, 200 |
| POST   | `/bardat/upload/execute`                         | JSON `{ upload_id }`     | Result, 200 |

Read-only grids are now documented separately in [Outlet View](../view/README.md).
Upload itself remains unchanged. Out of upload scope: edit/delete, BARDAT cycle, safety stock,
Forecast integration, CSV/XLSX import, S3, version history, deployments, master
Outlet changes.

## 2. Architecture & flow

```
POST /preview  → prepareUpload
                   ├─ boundary: multipart, .json, MIME, <=10 MiB
                   ├─ JSON parse + non-empty root array + <=50.000 rows
                   ├─ structural row validation (shared OutletUploadRowSchema)
                   ├─ period detection from every valid calendar date (0 or >1 month → 400)
                   ├─ batch master lookup (Outlet + FinishGood, deleted_at: null)
                   ├─ merge duplicate outlet×product×date by quantity sum
                   └─ sha256 of the compact active bytes
                 → owner-bound Redis session `outlet:json:preview:<upload_id>`, TTL 1800s
GET  /preview  → session (404 on missing/foreign owner/kind) + paginated invalid rows
POST /execute  → session lease → period lease → filesystem mutex
                   ├─ reload session, return existing receipt if already committed
                   ├─ read current file revision
                   ├─ recovery: file already equals sanitized output hash → receipt only
                   ├─ stale revision or changed master → 409
                   ├─ temp (exclusive) → write → fsync → close → assert lease → atomic rename
                   └─ minimal replay receipt in Redis (bulky rows dropped)
```

Active file bytes are a compact, deterministic array ordered by
`outlet_code`, `product_code`, `date`. `revision` is the SHA-256 of those bytes.

## 3. Contract (shared SSOT)

Canonical: `packages/shared/src/outlet/upload/upload.schema.ts`; BE re-exports it
from `upload/upload.schema.ts`. Highlights:

- `OutletUploadRowSchema` — `{ outlet_code, product_code, date, quantity }`;
  plain object strips legacy extras; strict finite quantity >= 0; trimmed
  `max 50` / `max 100` codes; strict `YYYY-MM-DD` calendar date 2000–2100.
- `RequestOutletUploadSchema` — `{ upload_id: uuid }` (execute).
- `ParamOutletUploadSchema` — `{ upload_id: uuid }` (GET).
- `QueryOutletUploadSchema` — `page` (default 1), `take` (default 25, max 100).
- `ResponseOutletUploadPreviewSchema` — `upload_id, kind, month, year, expires_at,
  original_filename (display only), replaces_existing, current_revision (64-hex|null),
  summary { total_rows, valid_rows, invalid_rows, stored_rows, outlet_count,
  product_count, total_quantity }`.
- `ResponseOutletUploadInvalidSchema` — `row_number` (1-based source index),
  optional sanitized `outlet_code`/`product_code`/`date`, `reasons[]`.
- `ResponseOutletUploadDetailSchema` — `{ preview, invalid: PaginatedResponse-shape }`.
- `ResponseOutletUploadSchema` — `upload_id, kind, month, year, stored_rows,
  invalid_rows, replaced, revision, saved_at`.

Limits (`upload.schema.ts`): `OUTLET_UPLOAD_MAX_FILE_BYTES = 10 MiB`,
`OUTLET_UPLOAD_MAX_ROWS = 50_000`, `OUTLET_UPLOAD_PREVIEW_TTL_SECONDS = 1800`.

## 4. Permissions

Registry (`packages/shared/src/rbac/permissions.ts`), under `CATALOG.outlet`:

| Leaf            | Key                    | Used by                         |
| --------------- | ---------------------- | ------------------------------- |
| `salesUpload`   | `outlet:sales:upload`  | all `/sales/upload/*` endpoints |
| `bardatUpload`  | `outlet:bardat:upload` | all `/bardat/upload/*` endpoints |

System roles bypass key checks; non-system roles are not auto-granted. The master
`/outlet` module keeps `outlet:read` unchanged.

## 5. Status matrix

| Status | Condition |
| ------ | --------- |
| 401/403 | Missing auth / missing kind permission |
| 400 | Non-multipart, missing file, non-`.json` extension/MIME, malformed JSON, non-array/empty root, mixed period, no valid date/row, non-finite aggregate |
| 404 | Session missing/expired or foreign owner/kind |
| 409 | Period/session busy, stale preview revision, master changed after preview |
| 413 | Multipart body, file size or row limit exceeded |
| 422 | Invalid execute/query/param against shared schema |
| 5xx | Redis/storage unavailable (generic message, no host/path) |

## 6. Storage configuration

- `OUTLET_JSON_STORAGE_DIR` — absolute path on a persistent volume **outside** the
  deployment/source/static tree (e.g. `/var/lib/erp/outlet-json`). Empty disables
  the feature; operations reject with a clear storage configuration error.
- Server-generated layout: `<root>/sales/YYYY-MM.json`, `<root>/bardat/YYYY-MM.json`;
  locks at `<root>/.locks/<KIND>-YYYY-MM.lock`. The original filename never
  becomes a path and the root is never served by the web server.
- Single VPS with a shared disk only. Backup this directory with the application
  database. Power-loss durability is not claimed beyond ordinary write/flush.

## 7. Testing

`src/test/outlet/upload/` covers structural validation, preview sessions,
safe execute/concurrency/receipt recovery, and the protected routes;
`src/test/lib/atomic-json-file.test.ts` covers hash/atomic replace/mutex/temp
cleanup with real temporary directories. Backend tests use the real isolated
test PostgreSQL database and Redis DB 2 from `.env.test`.
