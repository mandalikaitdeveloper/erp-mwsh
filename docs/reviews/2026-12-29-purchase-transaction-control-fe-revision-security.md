# Frontend Security Review — PU3 transaction control, track fe-revision (T54–T58)

Scope: apps/web/src/features/purchase/po, apps/web/src/test/purchase/po, range 9b05ef0511..HEAD
Skill: frontend-security-review
Findings: 1 (nit, FD05: two `fetchQuery` calls in `revision.queries.test.ts`)
Remediation: fixed in `bcb199ba2d` (`queryClient.query`); `verify-greps.ts` has no hit after the fix
Re-review: the FD05 fix is in `bcb199ba2d`; the CODE review r1 fix `43016ab4f3` adds one UI test and no product code; the CODE review r1 fix 2 `3f2d7000ad` refuses a repeated item in the Split A/B form lines (form check only, the contract already refuses it); the scan output is in "Scan output" below (security-quality: PASS (45 changed files, 1 security scope(s)))
Status: PASS

## Entry points reviewed: 6

1. Ubah PO sheet (T55) → `useActionPurchaseOrderCommand` (`amend`) → `po.service` → `PATCH /purchase/po/:slug/amend` with `split_lines`, `split_charges`, `terms_b`, `reason` (permission `:amend`; verify after merge).
2. Batalkan Sisa → Ajukan Pembatalan (T56) → same hook (`cancel`) → `PATCH /purchase/po/:slug/cancel` with `idempotency_key` (permission `:order`; verify after merge).
3. Setujui Revisi dialog (T58) → `useActionRevisionApprove` → `revision.service.approveRevision` → `POST /purchase/po/:slug/revisions/:revision_slug/approve`, multipart `document`, `document_b`, `idempotency_key` (permission `:approve`; verify after merge).
4. Kembalikan Revisi dialog (T58) → `useActionRevisionReturn` → `returnRevision` → `POST …/return` with `reason`, `idempotency_key` (permission `:approve`; verify after merge).
5. Tarik Revisi dialog (T58) → `useActionRevisionWithdraw` → `withdrawRevision` → `POST …/withdraw` with `reason`, `idempotency_key` (permission `:amend` or `:order` by type; verify after merge).
6. Revision reads (T54, T57): `listRevisions`, `getRevision` → `GET …/revisions`, `GET …/revisions/:revision_slug` (read key; verify after merge). The compare panel and "Cetak Usulan" write nothing.

## Checked, no issue

- Authorization (FS01): no new route or sidebar entry in the range. No permission key is a raw string. The dialogs hide the decide actions with `viewer_can_decide` false and under act-as (AB1); both are UX hints. The backend `requirePerm`, the separation-of-duties check, and the key scope are the authority (verify after merge). Wiring of the banner, the header buttons, and the dialogs into the PO detail is not in this range.
- Tokens and session (FS02): no Web Storage, no token in a URL or query key, no server-side store write. Added lines hold no `localStorage`, `sessionStorage`, `console.*`, or `.stack`.
- Transport (FS07, FS08): every call goes through `apiFetch` in `revision.service.ts` and `po.service.ts`. No own `fetch`. `explainTooLarge` rethrows every error except 413 unchanged.
- Env (FS05): no `import.meta.env` in the added lines.
- Rendering (FS03): no `dangerouslySetInnerHTML`, `eval`, or `href` from user data. The guard text of a 409 (`details.message`), the reason, the requester name, and the compare values render as React text. "Cetak Usulan" uses `printProposedPurchaseOrder`, which escapes every value (basis review, L595). The proposed model comes from the server.
- Redirects (FS04): no navigation change.
- Errors (FS06): dialogs show backend `ApiClientError.message`, the guard `details.message` after a Zod parse, or a fixed Indonesian text. No object dump.
- Client trust (FF05, FS09): the file check (type, size) and the outcome hint of the Ubah PO sheet (`predictAmendOutcome`) are UX only. No status, owner, role, or total goes to the API as an authority. The summary totals of the approve dialog are display only, read from the server compare rows. Hidden or disabled controls protect nothing.
- Idempotency (FS10, FS12): the three revision commands take one key per attempt from `useCommandKey` through `useCommandOutcome`. The key includes a file identity, so the same `File` objects keep the key through a resend and another pick gets a new key (test: refused file → new key). A lost answer keeps the dialog open with "Kirim Ulang" and "Periksa Data"; close during an uncertain outcome asks `ConfirmDialog`. `throwOnUnknownOutcome` is on for approve, return, and withdraw. `REVISION_COMMAND_POST_REPLAY_CODES` is empty on purpose: the commands have no `expected_version`.
- Personal data in URL (FS11): revision slugs only.
- Uploads (FS09 §9): the file input is hidden and triggered by a `Button` (`FileDropzone`). The upload goes through the service as `formData`. The client file name is never a path or key. The server re-validates size, MIME, and magic bytes (basis review).
- HTTP N+1 (FD06): no call per row or in a loop. The revision list is one call per PO; the compare read is one call per opened row.
- Dependencies: no package change.

## Coverage (owasp.md)

- Access control: UI gating only; backend authority (verify after merge).
- Injection and XSS: React text everywhere; print escaping from the basis review.
- Idempotency and race conditions: one key per attempt, file identity in the key (FS10, FS12); the uncertain state keeps the key and payload.
- N+1: none (HTTP).
- Sensitive data: nothing stored or logged. A signed document is sent only as a multipart part of the decision.

## Verification run

- `bun run --cwd apps/web test:logic src/test/purchase/po`: 111 files, 1490 tests passed.
- `bun run --cwd apps/web test:ui src/test/purchase/po`: 118 files, 1567 tests passed.
- `bun run --cwd apps/web typecheck:heap`: no error output.
- `bun scripts/base-branch.ts --fetch --require`: `refs/remotes/origin/staging`. `verify-greps.ts`: first run 2 hits (FD05, fixed in `bcb199ba2d`); after the fix no hit (6a-6i, 4758 added lines).
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`: conventions, arch, typecheck, logic 660 files, 8359 tests passed.
- `bun run check:parity` (no `--strict`; the be routes are not on this branch): 0 error, 0 warn.

## Scan output

Command: `bun run check:security -- --base 9b05ef0511 --head HEAD`.

```
security-quality: PASS (45 changed files, 1 security scope(s))
```
