# Frontend Security Review — PU3 transaction control, track fe-approval-doc (T48–T51)

Scope: apps/web/src/features/purchase/po (approve and submit dialogs, signed-document, approval inbox, bulk submit, detail sections), range 9b05ef0511..HEAD
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: the fixes d8e7580f3b (test only) and 5f991f165d (bulk result text of SIGNED_DOCUMENT_REQUIRED, display only) add no entry point, request, or stored value; the scan output is in "Scan output" below (security-quality: PASS (62 changed files, 1 security scope(s)))
Status: PASS

## Entry points reviewed: 7

1. Approve dialog → `useActionPurchaseOrderCommand` (`approve`) → `po.service.approvePurchaseOrder` → `POST /purchase/po/:slug/approve`, multipart `document` (`:approve`; backend `requirePerm` per api.md — verify after merge).
2. Submit dialog, publish branch → same hook (`submit`) → `POST /purchase/po/:slug/submit`, multipart with `document` only when the saved setting is off (BR6; verify after merge).
3. Signed document card "Lihat" → `useActionSignedDocumentView` → `signed-document.service.download` → `GET /purchase/po/:slug/signed-documents/:document_slug/download` (read key; verify after merge).
4. Riwayat Dokumen panel → `useSignedDocuments` → `GET /purchase/po/:slug/signed-documents` (read key; verify after merge).
5. Approval progress section → `useApprovalProgress` → `GET /purchase/po/:slug/approval-progress` (read key; verify after merge).
6. Approval inbox (T51) → `usePurchaseOrderApprovalQuery` → `GET /purchase/po/approvals?kind` (`:approve`; verify after merge).
7. Bulk submit result and toolbar hint (T51) → existing `POST /purchase/po/bulk-submit`; the hint reads the saved policy only.

## Checked, no issue

- Authorization (FS01): no new route, screen, or sidebar entry. The inbox keeps its `beforeLoad` guard and the row links check the read key. No permission key is typed as a raw string. The backend is the authority (verify after merge).
- Tokens and session (FS02): no Web Storage, no token in a URL or query key, no server-side store write in the range.
- Transport (FS07, FS08): every call goes through `apiFetch` in a service. No own `fetch`. Responses of the signed-document reads are parsed by the shared schemas.
- Env (FS05): no new `VITE_*` value.
- Rendering (FS03): no `dangerouslySetInnerHTML`, `eval`, or `href` from user data. The document name, uploader, supplier, and requester render as React text. The presigned download URL passes `isSafeFileUrl` (https only; http only on an http page) before `tab.location.href` takes it. The tab opens inside the click with `opener = null`, and it closes on a refused read.
- Redirects (FS04): no `next` or navigation from a search value. The `#revisi` hash is a fixed literal.
- Errors (FS06): no `error.stack`, no `console.*` in the added lines. A 403 on approve shows a fixed Indonesian text.
- Client trust (FF05, FS09): the dropzone type and size check is UX only; the server re-validates size, MIME, and magic bytes. The bulk hint and the result text are display only: the server decides each draft. `kind` is a search filter, never an authority.
- Idempotency (FS10, FS12): approve and submit keep one key per attempt through the command slot. The file identity is part of the key fingerprint, so a resend of the same `File` reuses the key and another pick gets a new one. The new post-replay codes (`PO_REVISION_PENDING`, `PO_REVISION_LIMIT`) unlock the form only after a replay. The dialog drops the file on close, on a changed PO, and on reopen.
- Personal data in URL (FS11): the `kind` filter holds an enum value only; the document name never goes to a URL or key.
- HTTP N+1 (FD06): no call per row or in a loop. The progress read is one call per PO; the history read waits for the panel to open.
- Uploads and downloads: the file name is displayed only, never used as a path or key. The upload is multipart through the service.
- Dependencies: no package change.

## Coverage (owasp.md)

- Access control: no new UI layer needed; backend authority (verify after merge).
- Injection and XSS: React text everywhere; the download URL is protocol checked.
- Idempotency and race conditions: one key per attempt; uncertain state keeps key and payload.
- N+1: none (HTTP).
- Sensitive data: nothing stored or logged. The signed document leaves the browser only as the multipart part of the decision.

## Verification run

- `bun run --cwd apps/web test:logic src/test/purchase/po src/test/components/ui`: 110 files, 1405 tests passed, 6 skipped.
- `bun run --cwd apps/web test:ui src/test/purchase/po src/test/components/ui`: 126 files, 1646 tests passed.
- `bun run --cwd apps/web typecheck:heap`: exit 0.
- `bun scripts/base-branch.ts --fetch --require`: `refs/remotes/origin/staging`. `verify-greps.ts`: no hit (6a-6i, 3313 added lines).
- `bun run --cwd apps/web gate` (8 GB heap): exit 0; conventions 0 error, 7 warnings in files outside this range; arch 13 tests; logic 659 files, 8274 tests passed, 6 skipped.
- `bun run check:parity`: 0 error, 0 warn.

## Scan output

Command: `bun run check:security -- --base 9b05ef0511 --head HEAD`.

```
security-quality: PASS (62 changed files, 1 security scope(s))
```
