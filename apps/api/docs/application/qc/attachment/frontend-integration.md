# QC Attachment — Frontend Integration

> 2026-12-14: the QC handover (Penyerahan RM) was removed from the code ([plan](../../../../../../docs/plans/2026-12-14-remove-qc-handover.md)). Text below about the handover is history. The tables stay dormant until a later cleanup.

Shared contract, imported directly (no local wire mirror): `@erp/shared/qc/attachment/attachment.schema`.

Permissions: the attachment uses the owner keys. Upload and delete need `qc:incoming:create`, `qc:issue:write`, or `qc:handover:write` for the owner type. Download needs the read key of the owner type.
The API also needs the Purchase category read key of every PO of the owner.

FE source status in this document: branch `feature/qc-incoming-po`, commit `1bb76e39`, folder `apps/web/src/features/qc/attachment/`.

| Export | Use |
| --- | --- |
| `RequestQCAttachmentSchema`, `RequestQCAttachmentDTO` | Upload fields and delete body |
| `ResponseQCAttachmentSchema`, `ResponseQCAttachmentDTO` | Upload and delete responses, `attachments[]` on owner details |
| `ResponseQCAttachmentDownloadSchema`, `ResponseQCAttachmentDownloadDTO` | `{ url, expires_at }` |
| `ParamQCAttachmentSchema` | `:owner_type`, `:owner_slug`, `:attachment_slug` |
| `QC_ATTACHMENT_MAX_BYTES`, `QC_ATTACHMENT_MAX_ACTIVE`, `QC_ATTACHMENT_MIME_TYPES` | 50 MiB, 30 active files, PDF/JPEG/PNG/WebP |

Enum from `@erp/shared/enums`: `QCAttachmentOwnerType`.
Field rules and errors are in [README.md](./README.md) §3, §4, and §6.

## Endpoints

| API | Permission | Status codes | FE service function |
| --- | --- | --- | --- |
| `POST /qc/attachment/:owner_type/:owner_slug` | owner write key | 201, 200 (replay), 400, 401, 403, 404, 409, 413, 422 | `upload(ownerType, ownerSlug, data)` |
| `GET /qc/attachment/:owner_type/:owner_slug/:attachment_slug/download` | owner read key | 200, 401, 403, 404, 422 | `download(ownerType, ownerSlug, attachmentSlug)` |
| `DELETE /qc/attachment/:owner_type/:owner_slug/:attachment_slug` | owner write key | 200, 401, 403, 404, 409, 422 | `remove(ownerType, ownerSlug, attachmentSlug, body)` |

## Service (`attachment.service.ts`)

- Functional exports on `BASE = "/qc/attachment"`. Each path segment after the base uses `encodeURIComponent`.
- `upload` sends `FormData` with `file`, `title` (trimmed, first 120 characters), `expected_version` (text), and `idempotency_key`.
- `remove` sends JSON `{ expected_version, idempotency_key, reason }`.
- Each function parses the body with the shared schema through `parseQCResponse`. If the body is not valid, it throws `ApiClientError(502, "Respons lampiran QC tidak valid. Coba lagi.")`.

## Hooks (`use.attachment.ts`)

| Hook | Kind | Behavior |
| --- | --- | --- |
| `useAttachmentUpload(ownerType, ownerSlug)` | WRITE (`useQCMutation`) | Variables `{ file, title, expected_version }`. A retry of the same file keeps the first key. |
| `useAttachmentDelete(ownerType, ownerSlug)` | ACTION (`useQCMutation`) | Variables `{ attachment_slug, expected_version, reason }` |
| `useAttachmentDownload(ownerType, ownerSlug)` | ACTION (`useMutation`) | Gets the URL and accepts it only for `https:`, or `http:` on an `http:` page. Else it throws `ApiClientError(502, "Tautan unduhan lampiran tidak aman.")`. |

Upload and delete invalidate, and reload on 409, the owner keys:

| `ownerType` | Keys |
| --- | --- |
| `INCOMING` | `["qc.incoming", "list"]`, `["qc.incoming", "detail", slug]` |
| `ISSUE` | `["qc.issue", "list"]`, `["qc.issue", "detail", slug]` |
| `HANDOVER` | `["qc.handover", "list"]`, `["qc.handover", "detail", slug]` |

A download changes no data, so it refreshes no cache. There are no attachment query keys. The owner detail carries `attachments[]`.

## Helpers (`qc-attachment-files.ts`)

- `QC_ATTACHMENT_ACCEPT`: the accept list of the dropzone (the MIME types).
- `validateQCAttachmentFile(file)`: client check only. It refuses an empty file, a file above 50 MiB, and a MIME type outside the list. The API checks the content again.
- `defaultQCAttachmentTitle(fileName)`: the file name without the extension, trimmed, first 120 characters.
- `formatFileSize(bytes)`: `B`, `KB`, or `MB` in the `id-ID` format.

## Components that use the hooks

| Component | Content |
| --- | --- |
| `AttachmentList` | Active attachments. Columns `Judul`, `Ukuran`, `Tipe File`, `Aksi` (download and delete). |
| `AttachmentUploadDialog` | `AttachmentDropzone`, title, upload with the current owner version |
| `AttachmentDeleteDialog` | Required reason, delete with the current owner version |

The owner details open these components: Incoming (`qc:incoming:create`, not `CANCELLED`), Goods Issue (`qc:issue:write`), and handover (`qc:handover:write`).

## Flows

```mermaid
sequenceDiagram
    participant U as User
    participant D as AttachmentUploadDialog
    participant API as /qc/attachment/:owner_type/:owner_slug
    U->>D: choose file, title
    D->>D: validateQCAttachmentFile
    D->>API: POST multipart (expected_version = owner version)
    alt 201 or 200 replay
        API-->>D: attachment with owner_version
        D->>D: invalidate owner list and detail
    else 409 STALE_VERSION
        API-->>D: error; hook reloads the owner detail
    end
```

## Edge cases

- `expected_version` is the version of the owner document. Each upload or delete adds 1, so a second action needs the new version.
- An attachment change does not change the handover revision and does not reset approvals.
- A title longer than 120 characters returns 422. The service cuts the title to 120 characters before the request.
- A deleted attachment stays in the owner detail with `deleted_at`. The list shows only active files.

## UIT

Manual and browser checks: [QC Incoming FE UIT](../../../../../../docs/testing/qc-incoming-fe-uit.md).
