# Frontend Security Review — purchase draft flexibility, track fe-marks (T54)

Scope: apps/web/src/features/purchase/po/components, apps/web/src/features/forecast/rm/components (changed files d98af10130..HEAD)
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: Checklist 1–10 read against the diff d98af10130..HEAD (T52, T52 follow-up, T53). `typecheck:heap` exit 0; `check:conventions` 0 error (7 warn, none in this track); `test:logic` and `test:ui` of `src/test/purchase/po` and `src/test/forecast/rm` green (1640 and 1708 tests). Scan output: see the section "Scan output" below.
Status: PASS

## Entry points reviewed: 3 (all read-only, no mutation, no new service call)

- PO detail → `PoSupplierChangesSection`, `PoHistorySection`, `PoDetailHeader` (periods) → data of the existing detail query → `GET` PO detail and history (keys of the existing PO read; no new key, no new route).
- PO approval inbox → `PurchaseOrderApprovalTable` badge "Supplier diubah" → existing approvals list; the link keeps the `poPermission(category, "read")` check.
- Forecast RM → `WorkOrderUnboughtChip` in the Open PO column → existing recommendation read (`work_order_unbought`).

## Checked, no issue

- Authorization (FS01): no new screen, route, or write control. The link in the approval table is still gated by `has(poPermission(..., "read"))`. The backend `requirePerm` is the boundary (verify after the be merge for the history and detail fields).
- Tokens and session (FS02, FA07): no token, no Web Storage, no `jotaiStore` use in the new files.
- Transport (FS07, FS08, FD03): no new `apiFetch`, no `fetch`, no refresh logic.
- Env (FS05): no `import.meta.env` use.
- Rendering (FS03): no `dangerouslySetInnerHTML`, no `eval`, no print builder. Supplier names, notes, item names, draft labels, and the history JSON values render as React text nodes (escaped). `readJson` results go only to string interpolation inside JSX text; no `href` or `src` is built from them.
- Redirects (FS04): no `navigate` or `window.location` use.
- Errors (FS06): no `error.stack`, no `console.*`.
- Client trust (FF05, FS09–FS12): no mutation, no `idempotency_key`, no total sent as authority. The periods and the unbought marks are display text computed from response fields. No personal data in a URL; the only link is `/purchase/po/$slug`.
- Uploads and downloads: none.
- Dependencies: no package change, so `check:audit` does not apply.

### Coverage (owasp.md)

- Access control: UI layers unchanged; backend owns the key (verify after merge).
- Injection and XSS: React text rendering only; no HTML sink.
- Idempotency and race conditions: N/A, no write in this track's change.
- N+1: no HTTP call per row or in a loop; every component reads props.
- Sensitive data: only supplier name, item name, price, note, and actor name already in the PO read. Fallback `change.actor` is the actor identifier of the wire and shows only when `actor_name` is null.
- Error leakage: none.

## Scan output

Command: `bun run check:security -- --base a26f39deb5bc26eab7ca456b938604705b4c914b --head HEAD` (exit 0), after `git fetch origin main staging`; base branch `origin/staging`.

```
security-quality: PASS (132 changed files, 2 security scope(s))
```
