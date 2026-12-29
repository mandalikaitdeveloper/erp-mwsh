# Frontend Security Review — PU3 transaction control, track fe-approval-doc, basis (T17–T20)

Scope: apps/web/src/components/ui/file-dropzone.tsx, apps/web/src/features/purchase/po, apps/web/src/features/forecast/recommendation, apps/web/src/features/me/notification, apps/web/src/hooks/use-command-key.ts, range 288e29fe4f..HEAD
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: no fixes were needed; the scan output is in "Scan output" below (security-quality: PASS (32 changed files, 1 security scope(s)))
Status: PASS

## Entry points reviewed: 5

1. Approve dialog (T48, later) → `useActionPurchaseOrderCommand` (`approve`) → `po.service.approvePurchaseOrder` → `POST /purchase/po/:slug/approve`, multipart with `document` (permission: `:approve` of the category; backend `requirePerm` per api.md — verify after merge).
2. Submit dialog → same hook (`submit`) → `po.service.submitPurchaseOrder` → `POST /purchase/po/:slug/submit`, JSON or multipart (BR6; verify after merge).
3. Cancel dialog → same hook (`cancel`) → `po.service.cancelPurchaseOrder` → `PATCH /purchase/po/:slug/cancel` with `idempotency_key` (BR23; verify after merge).
4. `FileDropzone` (shared) → used by the term document dropzone and, later, the approve dialog. No request of its own.
5. PO print (`po-print.ts`): `printPurchaseOrder`, `printProposedPurchaseOrder` → print host. No request.

## Checked, no issue

- Authorization (FS01): no new screen, route, or sidebar entry in the range. No permission key is typed as a raw string. The backend is the authority (verify after merge).
- Tokens and session (FS02): no Web Storage, no token in URL or query key, no server-side store write.
- Transport (FS07, FS08): every call goes through `apiFetch` in `po.service.ts`. No own `fetch`. The 413 text helper `explainTooLarge` rethrows every other error unchanged.
- Env (FS05): the print reads the same public `VITE_PO_PRINT_*` values as before; no new `VITE_*` value.
- Rendering (FS03): no `dangerouslySetInnerHTML`, `eval`, or `href` from user data. The print builder escapes every value, also numbers (L595); a test covers the proposed print with HTML in notes, item name, supplier, quantity, price, and percent. The history, timeline, and bell texts render as React text.
- `FilePreview` (dropzone): an object URL of the local file the user picked, revoked on change and unmount. It is shown in an `<img>` or a PDF `<iframe>` by the client MIME type. The URL is same-origin `blob:` and never leaves the browser. The file name is only displayed (React text and an `aria-label`), never used as a path or key. Accepted: no `sandbox` on the PDF iframe, because the built-in PDF viewer needs it and the file is the user's own.
- Redirects (FS04): no navigation change.
- Errors (FS06): no `error.stack`, no `console.*` in the added lines.
- Client trust (FF05, FS09): the validation of the dropzone (type, size) is UX only; the code comment says the server re-validates size, MIME, and magic bytes. No status, owner, or total goes to the API as an authority. The proposed print reads the server `proposed` model and writes nothing.
- Idempotency (FS10, FS12): every command takes its key from the hook, one per attempt. `use-command-key` now includes a file identity in the payload text: the same `File` object keeps the key through a resend, another pick of a file (also the same name and size) gets a new key. The key stays while the outcome is uncertain. `throwOnUnknownOutcome` stays on for approve, submit, and cancel.
- Personal data in URL (FS11): the new `kind` filter holds an enum value only.
- HTTP N+1 (FD06): no call per row or in a loop; `getApprovalProgress` is one call per PO.
- Dependencies: no package change (`zod` was already a dependency).

## Coverage (owasp.md)

- Access control: no new UI layer needed in this range; backend authority (verify after merge).
- Injection and XSS: print escaping tested; React text elsewhere.
- Idempotency and race conditions: one key per attempt; the file identity keeps the key stable on a resend (FS10, FS12).
- N+1: none (HTTP).
- Sensitive data: nothing stored or logged. A signed document is sent only as a multipart part of the decision.

## Verification run

- `bun run --cwd apps/web test:logic src/test/purchase/po src/test/forecast/recommendation src/test/me/notification src/test/components/ui`: 116 files, 1626 tests passed.
- `bun run --cwd apps/web test:ui` (same four folders): 134 files, 2069 tests passed.
- `bun run --cwd apps/web typecheck:heap`: exit 0.
- `bun scripts/base-branch.ts --fetch --require`: `refs/remotes/origin/staging`. `verify-greps.ts`: no hit (6a-6i, 1296 added lines; no `fetchQuery` in new tests, FD05).
- `bun run --cwd apps/web gate` (8 GB heap): exit 0; conventions 0 error, warnings only in files outside this range; logic 656 files, 8251 tests passed.

## Scan output

Command: `bun run check:security -- --base 288e29fe4f --head HEAD`.

```
security-quality: PASS (32 changed files, 1 security scope(s))
```
