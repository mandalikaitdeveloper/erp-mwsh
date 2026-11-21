# Frontend security evidence — arrival-sj-document

Skill: frontend-security-review
Scope: apps/web/src/features/qc/incoming, apps/web/src/features/qc/attachment, apps/web/src/features/qc/components/qc-labels.ts (diff 9fb78626f..c40054693, tasks T12–T15 of the `fe` track)
Findings: none open. Three notes below (N-1 to N-3) carry a proposed fix each; none is a security defect of the frontend code.
Remediation: not needed for a finding. Proposed fixes for the notes: see each note. The continuation launch decides which note to apply.
Re-review: O7 baseline on the merged branch (2026-11-21, after the records commit `36a5c90c2`): `bun run check:security -- --base ee56c6dbd98c3d25e00cd5b3ff54f5cfe17a93c7 --head HEAD` → `security-quality: PASS (80 changed files, 2 security scope(s))`. After the CODE branch r1 fix `de4511f09` (upload replay before the cancelled guard; `src/test/qc/attachment/` 30 pass) the same command on `a6dee621c` → `security-quality: PASS (82 changed files, 2 security scope(s))`; on the finish commit: `security-quality: PASS (84 changed files, 2 security scope(s))` (two more record files, no source change). Earlier re-review lines follow.
Earlier re-review: CODE r2 fix dispatch (F4 `<Can allOf>` on Tambah Lampiran and Hapus; F5 file selection helper moved to `qc-file-selection.ts`) ran no re-review and no `check:security` (the brief forbids it); O7 runs the scan on the final commit. Checks run on 7c89d9589: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` → 0 error, 2 warn in untouched files, 3020 logic tests passed; `test:ui src/test/qc` → 71 passed; po-detail → 52 passed; verify-greps → no hit (1613 added lines); `check:parity` → 0 error, 0 warn. Earlier: CODE r1 fix dispatch (F1 category read key on attachment add, delete, and download; F2 selection id for the single-file upload key; F3 Lampiran columns) ran no re-review and no `check:security` (the brief forbids it); O7 runs the scan on the final commit. Checks run on dad4d9766 (gate → 0 error, 2 warn in untouched files, 3019 logic tests passed; `test:ui src/test/qc` → 68 passed; po-detail → 52 passed; verify-greps → no hit (1529 added lines); `check:parity` → 0 error, 0 warn). Earlier checks run on c40054693: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` → 0 error, 2 warn (both in files this change did not touch), 3018 logic tests passed; `bun run --cwd apps/web test:ui src/test/qc` → 63 passed; `bun run --cwd apps/web test:ui src/test/purchase/po/components/po-detail.test.tsx` → 52 passed; `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` → no hit (1283 added lines); `bun run check:parity` → 0 error, 0 warn.
Status: PASS

## Frontend Security Review — arrival with Surat Jalan document (fe track)

The change turns `POST /qc/incoming` into one multipart request (payload + `sj_files` + `packing_list_files`), adds `document_type` to the attachment upload, shows a `Tipe` column, hides `Hapus` after the receive, and disables `Hapus` on the only Surat Jalan row. It adds no route, permission key, storage, redirect, `VITE_*` value, or dependency.

Entry points reviewed: 4

- `IncomingCreateDialog` → `useIncomingCreate` → `incoming.service.create` → `POST /qc/incoming` (`qc:incoming:create` + PO category key). Route side: verify after merge (the `be` route is not in this worktree).
- `AttachmentUploadDialog` → `useAttachmentUpload` → `attachment.service.upload` → `POST /qc/attachment/INCOMING/:owner_slug` (owner write key). Route side: verify after merge.
- `AttachmentDeleteDialog` → `useAttachmentDelete` → `attachment.service.remove` → `DELETE /qc/attachment/INCOMING/:owner_slug/:attachment_slug`. Route side: verify after merge.
- `AttachmentList` (display, download): the download path is unchanged.

### 🔴 Must fix
none

### 🟡 Should fix
none

### Notes (not findings)

N-1. **Server is the authority for three UI rules (FS01, FS09). Verify after merge.**
Risk: the Surat Jalan file required at create, the delete lock after the receive, and the last-Surat-Jalan guard are UX only in `incoming-create-dialog.tsx` and `attachment-list.tsx`. A forged request skips them.
Proposed fix: no frontend change. At the merge, the CODE review reads the real routes and checks that `QC_SJ_DOCUMENT_REQUIRED` (create without `sj_files`; delete of the last Surat Jalan file) and `QC_ATTACHMENT_LOCKED` (delete after the receive) are enforced in the service, as `api.md` states.

N-2. **A file error without a path shows on the dialog, not in the area of the file (`incoming-create-dialog.tsx`, `pathMapper`).**
Risk: not a security risk. `ui.md` → Forms says a file type or size error goes to the area of that file. The API codes `DOCUMENT_FILE_INVALID` and `DOCUMENT_FILE_TOO_LARGE` carry no file part. The dialog maps `details` paths that start with `sj_files` or `packing_list_files` to their area. Without such a path the message goes to the dialog error (`QCFormError`).
Proposed fix: ask `be` to return `details[].path = ["sj_files", <index>]` (or `packing_list_files`) for a file error. The frontend mapper needs no change. If `be` declines, record the dialog-level message as the accepted behavior in `ui.md`.

N-3. **`crypto.randomUUID()` runs when a file is chosen (`incoming-forms.ts`, `selectArrivalFile`).**
Risk: the browser exposes `randomUUID` only in a secure context (HTTPS or localhost). On plain `http://<LAN host>` the call throws when the officer chooses a file. The idempotency tracker (`qc-mutation.ts`) already needs the same API at submit, so the app requirement does not change; the failure only moves to an earlier step.
Proposed fix: none for now. If a LAN HTTP deployment exists, replace both call sites with one shared helper in `src/lib/` that falls back to `crypto.getRandomValues`.

### Coverage (owasp.md)
- Idempotency: not found: the create key lives in the multipart payload; the hook owns it; each chosen file has a random selection id, so a file added, removed, or chosen again makes a new key, and a retry of the same selection keeps the key (`use.incoming.test.tsx`, N5 cases). The upload key changes with the file, title, and `document_type`. A disabled button is not the guard; the server hash covers the file content (verify after merge).
- Race conditions: n/a: no new client write path beyond the two mutations above; the server owns the lock order (N6 of the plan). A stale `incoming.status` in the list gives a 409 `QC_ATTACHMENT_LOCKED`; `useQCMutation` reloads the owner and the dialog shows the ui.md wording.
- N+1: not found: one `apiFetch` call per create or upload (`incoming.service.test.ts` asserts the exact call list); no call per file or per row.
- A01 Access control / API1 / API5 / API7: not found: no new route or key; `<Can>` and the `canDelete` rules keep their place and the backend `requirePerm` stays the boundary (N-1). No user-supplied URL is fetched.
- A02 Misconfiguration / API8: n/a: no config, env, or header change.
- A03 Supply chain: n/a: no `package.json` or lockfile change; `zod` was already a dependency.
- A04 Cryptography: not found: `randomUUID` is used for selection ids only; no secret or token code touched (N-3 for the secure-context note).
- A05 Injection: not found: file names render as React text and in `aria-label` attributes (escaped by React); no `dangerouslySetInnerHTML`; the payload is `JSON.stringify` of typed values; no HTML or print builder added.
- A06 Insecure design / API6: not found: the client sends no owner, status, total, or actor. `document_type` is the officer's classification; the server validates it and the guards (N-1). The selection id never goes on the wire (`incoming.service.test.ts`).
- A07 Authentication / API2: n/a: no session, token, or refresh code touched; the 401 refresh path in `apiFetch` is unchanged for `formData` calls.
- A08 Data integrity: not found: client checks (5 files, 50 MB, 100 MB, type) are UX only and the server checks the same limits again (`api.md`); the payload carries `expected_po_version` as before.
- A09 Logging and alerting: n/a: no `console.*` and no logging added.
- A10 Exceptional conditions: not found: errors show `ApiClientError.message` or the fixed Indonesian wording of `ui.md`; no stack or body dump; a 413 with an HTML body is handled by `apiFetch` as before.
- API3 Object properties: not found: the strict shared schemas parse every response (`parseQCResponse`, 502 on a leaked field); the create payload carries only the shared create fields.
- API4 Resource consumption: not found: the dialog refuses a sixth file, a file over 50 MB, and a total over 100 MB before the request. It keeps `File` references in the form and reads no file into memory. The server `bodyLimit` is the real cap (verify after merge).
- API9 Inventory: n/a: no new endpoint on the web side; the multipart create is in `api.md` (Contract changes).
- API10 Third-party APIs: n/a: the signed download URL path is unchanged (`useAttachmentDownload` keeps its protocol check).

### ✅ Checked, no issue
- Authorization: no new screen; the arrival create stays inside the PO detail under the existing gate; `Hapus` and `Tambah Lampiran` keep `qc:incoming:create`; `AttachmentList` fails closed for an INCOMING list without a status.
- Tokens: no Web Storage, no server-side store writes, no token in a URL or a log.
- Integrity: no authority fields in requests; one idempotency key lifecycle per dialog open; no personal data in URLs or query keys.
- Rendering: no `dangerouslySetInnerHTML`, no `eval`, no external link built from user data.
- Uploads: the file input stays hidden behind a `Button` (DS-N03); the client file name is only displayed, never used as a path or key; type and size checks are UX only.
