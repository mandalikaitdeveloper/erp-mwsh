# FG Stock Reject — Frontend Integration

Shared contracts, imported directly (no local wire mirror):

- `@erp/shared/inventory/fg/stock/reject/reject.schema`
- `@erp/shared/inventory/document-attachment/document-attachment.schema`

Permissions: `PERMISSIONS.inventory.fgStockRead`, `fgStockReject`, `fgStockReverseReject` from `@erp/shared/rbac/permissions`.

Permission dependency (browser UIT, 17 October 2026): the reject dialog loads the `LOKASI` options with `GET /warehouse` and `GET /outlet` (`useRejectFGLocationOptions` in `use.reject.ts`). These endpoints require `warehouse:read` and `outlet:read`.

- A user with `fgStockReject` but without `warehouse:read` and `outlet:read` gets 403 on both lookups. The `LOKASI` list is empty, so the user cannot create a reject.
- Give a rejecter position `warehouse:read` and `outlet:read` together with `fgStockReject`.
- The FG and RM adjust dialogs use the same lookups. Automatic permission dependencies are tracked in issue #111.

FE source status in this document: FE worktree branch `feature/qc-incoming-po-fe`, commit `7caee011`, folder `apps/web/src/features/inventory/fg/stock/reject/`.
The FE track is under review. If the FE code changes, check this document again.

| Export | Use |
| --- | --- |
| `RequestRejectFGSchema`, `RequestRejectFGDTO` | Create form resolver and create body. Reverse uses `expected_version`, `idempotency_key`, `reason`. |
| `ResponseRejectFGSchema`, `ResponseRejectFGDTO` | Create, reverse, detail, and list items |
| `QueryRejectFGSchema`, `QueryRejectFGDTO`, `REJECT_FG_SORT_KEYS` | List query |
| `ParamRejectFGSchema`, `ParamRejectFGDTO` | `:slug` |
| `RequestDocumentAttachmentSchema`, `ResponseDocumentAttachmentSchema`, `ResponseDocumentAttachmentDownloadSchema`, `ParamDocumentAttachmentSchema` | Attachments |
| `DOCUMENT_ATTACHMENT_MAX_BYTES`, `DOCUMENT_ATTACHMENT_MAX_ACTIVE`, `DOCUMENT_ATTACHMENT_MIME_TYPES` | 50 MiB, 30 active files, PDF/JPEG/PNG/WebP |

Field rules, route schemas, and errors are in [README.md](./README.md) §3, §4, and §6.

## Endpoints

| API | Permission | Status codes | FE service function |
| --- | --- | --- | --- |
| `GET /inventory/fg/stock/rejects` | read + reject | 200, 401, 403, 422 | `list(params)` |
| `POST /inventory/fg/stock/rejects` | reject | 201, 200 (replay), 400, 401, 403, 404, 409, 422 | `create(body)` |
| `GET /inventory/fg/stock/rejects/:slug` | read + reject | 200, 401, 403, 404, 422 | `detail(slug)` |
| `POST /inventory/fg/stock/rejects/:slug/reverse` | reverse-reject | 201, 200 (replay), 400, 401, 403, 404, 409, 422 | `reverse(slug, body)` |
| `POST /inventory/fg/stock/rejects/:slug/attachments` | reject | 201, 200 (replay), 400, 401, 403, 404, 409, 413, 422 | `uploadAttachment(slug, formData)` |
| `GET /inventory/fg/stock/rejects/:slug/attachments/:attachment_slug/download` | read + reject | 200, 401, 403, 404, 422 | `downloadAttachment(slug, attachmentSlug)` |
| `DELETE /inventory/fg/stock/rejects/:slug/attachments/:attachment_slug` | reverse-reject | 200, 401, 403, 404, 409, 422 | `deleteAttachment(slug, attachmentSlug, body)` |

Response dates are ISO strings on the wire. `zDate` changes them to `Date`.

## Service (`reject.service.ts`)

- Functional exports that call `apiFetch` on `BASE = "/inventory/fg/stock/rejects"`. Path segments use `encodeURIComponent`.
- Each function parses the body with the shared schema. If the body is not valid, it throws `ApiClientError(502, "Respons dokumen reject FG tidak valid. Coba lagi.")`.
- `list` parses `{ items: ResponseRejectFGSchema[], total, page, take, query: QueryRejectFGSchema }` (a local wrapper of shared schemas).
- `uploadAttachment` sends `FormData`. `deleteAttachment` sends JSON `{ expected_version, idempotency_key, reason }`.

The API requires `reason` on delete. The `deleteAttachment` body type of the service and the hook also requires `reason`.

## Query keys (`reject.queries.ts`)

| Factory | Query key |
| --- | --- |
| `rejectQueries.list(params)` | `["inventory.fg.stock.reject", params]` |
| `rejectQueries.detail(slug)` | `["inventory.fg.stock.reject", slug]` |

## Hooks (`use.reject.ts`)

| Hook | Kind | Behavior |
| --- | --- | --- |
| `useRejectFG(params?, slug?)` | READ | List when only `params` is set, detail when only `slug` is set. The other query uses `skipToken`. |
| `useFormRejectFG()` | WRITE | `create` mutation. On success: notification, then `invalidateAllFGStockCaches`. |
| `useActionRejectFG(open?)` | ACTION | `reverse`, `uploadAttachment`, `deleteAttachment`, `reverseIdempotencyKey`, `resetReverseIdempotencyKey`. |
| `useRejectFGLocationOptions(locationType?)` | Options | FG warehouses from `warehouseQueries.fgOptions()` and outlets from `outletQueries.list({ take: 100 })`. The value is the slug. |
| `useRejectFGQuery(params)` | QueryWrapper | `{ data: items, meta, ...useRejectFG(params) }` |

There is no TableState hook. The history dialog keeps its search and page in local state.

Reverse idempotency in `useActionRejectFG(open)`:

- The hook makes a new key when `open` changes to `true`.
- A retry of the same `slug`, `expected_version`, and `reason` sends the same key. The API then returns 200 with the first reversal.
- A changed payload gets a new key before the request.
- After success, the hook makes a new key.

Cache invalidation:

- Create and reverse call `invalidateAllFGStockCaches`. It invalidates `inventory.fg.stock.reject`, `inventory.fg.stock`, `inventory.fg.stock.summary`, `["inventory", "fg", "stock", "summary"]`, `inventory-fg-stock`, outlet stock, and the forecast roots.
- Upload and delete invalidate `inventory.fg.stock.reject` only. An attachment does not change a balance.

## Components that use the hooks

| Component | Gate | Content |
| --- | --- | --- |
| FG stock page `Riwayat Reject` button | `<Can allOf={[fgStockRead, fgStockReject]}>` | Opens `FGRejectHistoryDialog` |
| FG stock table `Reject` row button | `<Can perm={fgStockReject}>` | Opens `FGRejectDialog` with the FG and its `good_qty` |
| `FGRejectDialog` | — | Form: `TIPE LOKASI`, `LOKASI`, `TANGGAL KEJADIAN`, `JUMLAH REJECT`, `ALASAN REJECT`, `CATATAN (OPSIONAL)`, optional file. Submit `Simpan Reject`. |
| `FGRejectHistoryDialog` | — | Search, 10 rows per page, columns `No. Dokumen`, `Finish Good`, `Lokasi`, `Qty`, `Status`, `Tanggal`, `Aksi` |
| `FGRejectDetailDialog` | `Balik Dokumen (Reverse)` in `<Can perm={fgStockReverseReject}>` | Document fields, balance labels, attachments with `Unduh`, reverse confirmation with a required reason |

Notes on the current UI:

- The create dialog uploads the selected file after the create succeeds. The upload sends the original file and the version from the create response. `title` is the first 120 characters of the file name, and `idempotency_key` is a new UUID.
- If the upload fails, the document stays. The page shows `Dokumen reject berhasil disimpan, namun file lampiran gagal diunggah`.
- The detail dialog has no upload control and no delete control. `deleteAttachment` has no UI consumer.
- `Unduh` opens the presigned URL in a new tab only for an `http:` or `https:` URL (`getSafeDownloadUrl`).
- `validateRejectAttachment` refuses a file larger than 50 MiB. It accepts a file when the MIME or the extension is in the allowlist. The API checks the content.
- `isRejectReversable` shows the reverse action only for a `POSTED` `RECLASSIFY` document without `reversed_by` and `reversal_of`.
- The history search placeholder is `Cari nomor dokumen / kode / nama produk...`. The API searches the document number prefix and the FG code or name (README §4).
- The default `occurred_on` is today in Asia/Jakarta (`Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" })`). The API checks the date in Asia/Jakarta too.

## Flows

```mermaid
sequenceDiagram
    participant U as User
    participant D as FGRejectDialog
    participant API as /inventory/fg/stock/rejects
    U->>D: open (new idempotency_key)
    U->>D: submit
    D->>API: POST / (body + key)
    API-->>D: 201 document (version 1)
    opt file selected
        D->>API: POST /:slug/attachments (file, title, expected_version=1, new key)
        API-->>D: 201 attachment
    end
    D->>D: invalidate FG stock caches, open detail
```

```mermaid
sequenceDiagram
    participant U as User
    participant V as FGRejectDetailDialog
    participant API as /inventory/fg/stock/rejects/:slug/reverse
    U->>V: Balik Dokumen (Reverse), reason
    V->>API: expected_version = detail.version, key from useActionRejectFG
    alt 201 or 200 replay
        API-->>V: reversal document
        V->>V: close, invalidate FG stock caches
    else 409 STALE_VERSION or STOCK_DOCUMENT_REVERSED
        API-->>V: error message shown in the dialog
    end
```

## Edge cases

- The `expected_version` of reverse, upload, and delete must be the current document version. An upload or a delete adds 1. Load the detail again after a 409 `STALE_VERSION`.
- The `title` of an upload has at most 120 characters. A longer file name used as `title` returns 422.
- A second reverse returns 409 `STOCK_DOCUMENT_REVERSED`. A reverse of a reversal document returns 400 `STOCK_DOCUMENT_STATE_INVALID`.
- A warehouse with `stock_role = QC_INCOMING` returns 400 `WAREHOUSE_STOCK_ROLE_INVALID`.
- The location options include at most 100 outlets.
- `balances` shows the posting period only, not the later months.

## UIT

Manual and browser checks: [inventory stock condition FE UIT](../../../../../../../../docs/testing/inventory-stock-condition-fe-uit.md).
