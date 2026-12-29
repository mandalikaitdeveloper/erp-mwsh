# Frontend Security Review — PU3 transaction control, track fe-return-revise (T61–T63)

Scope: apps/web/src/features/purchase/po/work-order-return, apps/web/src/features/forecast/recommendation, apps/web/src/features/forecast/rm, apps/web/src/features/forecast/discontinue, apps/web/src/features/me/notification, range 9b05ef0511..HEAD
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: after the CODE review r1 fix 88008829e2 (the preview refetch keeps Kembalikan disabled); no security finding; the scan output is in "Scan output" below (security-quality: PASS (29 changed files, 1 security scope(s)))
Status: PASS

## Entry points reviewed: 4

1. Kembalikan WO ke PPIC dialog (T61) → `useActionWorkOrderReturn` → `work-order-return.service.returnWorkOrders` → `POST /purchase/po/:slug/work-order-returns` (permission `:delete` of the category; backend `requirePerm` per api.md — verify after merge). The dialog has no mount yet (T76).
2. The same dialog → `useWorkOrderReturnPreview` → `previewWorkOrderReturn` → `POST /purchase/po/:slug/work-order-returns/preview` (read-only; `:delete`; verify after merge).
3. Mulai Revisi dialog, Status PO cell, result counts, WO edit error text (T62) → existing hooks and services; no new request.
4. Bell rows `RECOMMENDATION_WO_RETURNED` and `DRAFT_PO_ADJUSTED` (T63) → `useActionNotificationRead` (existing) → navigation only (self-service; the API lists only the rows of the token).

## Checked, no issue

- Authorization (FS01): no new route or sidebar entry. The bell gate adds `PERMISSIONS.forecastRm.submit` (a registry key, no raw string); it is UX only and the API lists only the rows of the token. The `:delete` gate of the new dialog belongs to its mount (T76); the backend is the authority (verify after merge).
- Tokens and session (FS02): no Web Storage, no token in a URL, log, or query key, no server-side store write.
- Transport (FS07, FS08): every call goes through `apiFetch` in `work-order-return.service.ts`. The slug is passed through `encodeURIComponent`. No own `fetch`.
- Env (FS05): no `VITE_*` value.
- Rendering (FS03): no `dangerouslySetInnerHTML`, `eval`, or `href` from user data. WO ids, item names, reasons, actor names, PO numbers, and the 409 `po_numbers` render as React text. The 409 details are parsed with a shared schema; a bad shape drops the numbers.
- Redirects (FS04): the bell targets are fixed route paths with typed params and search from the response (slug, ids, month, year, enum group). No user string goes to `navigate` as a URL. The delete redirect is the fixed `/purchase/po?tab=draft`.
- Errors (FS06): no `error.stack`, no `console.*` in the added lines. A failure shows the backend message or a generic Indonesian text.
- Client trust (FS09, FF05): the body holds the version the dialog read, the sorted WO ids, and the trimmed reason. No status, owner, or total goes to the API. The form schema is a `pick` of the shared request, so the client check is UX only and the server validates the same body.
- Idempotency and outcome (FS10, FS12): one key per dialog open from the attempt slot. A resend sends the first body and key. Only `STALE_PURCHASE_ORDER_VERSION`, `WORK_ORDER_RETURN_INVALID_STATUS`, and `PO_ACTION_BLOCKED` unlock the dialog after a resend. `throwOnUnknownOutcome` is on, the identity is read at each send, and a deleted draft is marked gone, not read again.
- Personal data in URL (FS11): the bell and delete targets hold ids, slugs, month, year, and enums only.
- Destructive action (FF08): the one destructive action sits behind a preview and a `warning` Alert when the draft is deleted (DS-M07); a close with unsent input asks for confirmation.
- HTTP N+1 (FD06): the preview is one debounced call per input (300 ms, last answer kept); no call per row.
- Dependencies: no package change.

## Coverage (owasp.md)

- Access control: backend authority, mount gate at T76 (verify after merge).
- Injection and XSS: React text only; no HTML builder in the range.
- Idempotency and race conditions: one key per dialog open, kept while uncertain (FS10, FS12).
- N+1: none (HTTP).
- Sensitive data: the reason and actor name show only to holders of the screen; nothing stored or logged.

## Verification run

- `bun run --cwd apps/web test:logic src/test/purchase/po/work-order-return src/test/forecast src/test/me/notification`: exit 0, 98 files, 1117 tests passed.
- `bun run --cwd apps/web test:ui` (same folders): exit 0, 85 files, 1389 tests passed.
- `bun run --cwd apps/web typecheck:heap`: exit 0.
- `bun scripts/base-branch.ts --fetch --require`: `refs/remotes/origin/staging`. `verify-greps.ts`: exit 0, no hit (6a-6i, 2748 added lines).
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`: exit 0; conventions 0 error, 7 warnings in files outside this range; logic 659 files, 8279 tests passed.
- `bun run check:parity` (no `--strict`; the be routes are not on this branch): exit 0, 0 error, 0 warn.

## Scan output

Command: `bun run check:security -- --base 9b05ef0511 --head HEAD`.

```
security-quality: PASS (29 changed files, 1 security scope(s))
```
