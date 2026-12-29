# Frontend Security Review — PU2 draft flexibility, track fe-split (Pisah Draft)

Scope: apps/web/src/features/purchase/po/split, apps/web/src/app/(application)/purchase/po/$slug/split.tsx (read for the chain), range d98af10130..HEAD
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: no fixes were needed; the scan output is in "Scan output" below (PASS)
Status: PASS

## Entry points reviewed: 2

1. Route `/purchase/po/$slug/split` → `SplitPage` → `DraftActionFrame` → `SplitBody` → `useSplitPreview` → `split.service.previewSplit` → `POST /purchase/po/:slug/split/preview` (permission: PO write of the category; backend `requirePerm` per api.md — verify after merge).
2. Same page → `useActionSplitDraft` (`useCommandOutcome`) → `split.service.splitDraft` → `POST /purchase/po/:slug/split` (same key; verify after merge).

Files of the range (d98af10130..HEAD): `split-body.tsx`, `split-line-table.tsx`, `split-page.tsx`, `split-result.tsx`, `split-form.schema.ts`, and their two tests.

## Checked, no issue

- Authorization (FS01): route `beforeLoad` uses `requireAnyPurchaseOrderCapability`; `DraftActionFrame` checks `poPermission(category, "write")` and hides the body; no raw permission string. These layers are UX only; the backend is the authority. No new sidebar entry.
- Tokens and session (FS02): no Web Storage, no token in URL or query key. No server-side store write.
- Transport (FS07, FS08): all calls go through `apiFetch` in `split.service.ts`. No own `fetch`, no per-component refresh. `encodeURIComponent` on the slug.
- Env (FS05): no `import.meta.env` use.
- Rendering (FS03): no `dangerouslySetInnerHTML`, no `eval`, no `href`/`src` from user data. Item names and the reason render as React text.
- Redirects (FS04): the only navigation is to `/purchase/po/$slug` with the slug of the server response. No user-supplied target.
- Errors (FS06): refusals show `draftActionAlertOf` text or `ApiClientError.message`. No `error.stack`, no `console.*`.
- Client trust (FF05, FS09): the request carries `expected_version`, `kind`, `reason`, `parts`, `keep` only. Totals, owner, status, and permissions are not sent. The "Sisa" and the preview are display only; the server decides.
- Idempotency (FS10, FS12): the key comes from the outcome layer (one per page open). `submit` and `resend` go through `useCommandOutcome`; the form is a disabled `fieldset` while saving or uncertain. A resend sends the first body. The post-replay code list is explicit. `busy` guard in `submit` stops a second send; the backend check is the real guard.
- Personal data in URL (FS11): the search holds `kind` only (strict enum).
- HTTP N+1 (FD06): one preview call per settled input (300 ms, last answer kept); no call per row.
- Dependencies: no package change.
- ONE_ACTIVE_PO_PER_MONTH (ARC note, commit 79784c7650): the split code does not emit or read this cause's `details`. `po-blocker-text.ts` (fe-basis) maps only the code to a label. No change needed.

## Coverage (owasp.md)

- Access control: UI layers present, backend authority (verify after merge).
- Injection and XSS: none; React text escaping only.
- Idempotency and race conditions: one key per page open; uncertain state keeps key and payload (FS12).
- N+1: none (HTTP).
- Sensitive data: none stored or logged.

## Verification run

- `bun run --cwd apps/web test:logic src/test/purchase/po`: 106 files, 1323 tests passed.
- `bun run --cwd apps/web test:ui src/test/purchase/po`: 105 files, 1362 tests passed.
- `bun run --cwd apps/web typecheck:heap`: exit 0.
- `bun run --cwd apps/web check:conventions`: 0 error, 7 warn (all in files outside this range).

## Scan output

Command: `bun run check:security -- --base a26f39deb5bc26eab7ca456b938604705b4c914b --head HEAD` (after `git fetch origin main staging`; PR base `origin/staging`; run on commit cf1bd54518).

```
security-quality: PASS (123 changed files, 2 security scope(s))
```
