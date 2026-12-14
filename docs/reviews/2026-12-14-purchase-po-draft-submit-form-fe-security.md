# Frontend security review: purchase PO draft without charges, financials form at submit

Scope: apps/web/src/features/purchase/po (components/form, components/actions, po-detail, po-detail-actions, po-draft-requirements, po-wizard-search, po.service, use.po)
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: all checklist items below checked on the committed diff. `bun run check:security -- --base 0f476e92f --head HEAD` → `security-quality: PASS (38 changed files, 1 security scope(s))`.
Status: PASS

## Entry points reviewed: 3

1. PO detail "Kelola Biaya dan Termin" and "Ajukan Persetujuan" → `PoFinancialsSheet` → `useFormPurchaseOrder().updateFinancials` → `po.service.updateDraftFinancials` → `PATCH /api/app/purchase/po/:slug/financials` (`requirePerm` of the category write key, `po.route.ts:103`; the route, schema, and service are unchanged).
2. PO detail "Ajukan Persetujuan" → recap `SubmitFinancialsRecap` (read-only) → `submitPurchaseOrder` (unchanged command slot and idempotency).
3. Wizard `/purchase/po/new` and `/purchase/po/$slug/edit` → `PurchaseOrderEditor` (a step removed) → `POST` and `PUT` (unchanged), and `validateSearch` of `step`.

## Checked, no issue

- **Authorization (FS01).** The sheet renders only for a `DRAFT` PO and `canEdit` (the draft capability keys of the category). The menu item has the same gate. The server still checks the write key on the PATCH. A buyer without the keys gets the recap only, and the server refuses a PATCH from them.
- **Tokens and session (FS02).** No storage, no token in a URL or a query key. No new persistence.
- **Transport (FS07, FS08, FD03).** The call goes through `apiFetch` in the service. No new `fetch`. 401, 403, and 429 handling is unchanged.
- **Rendering (FS03).** No `dangerouslySetInnerHTML`, no print builder change. The recap prints the labels of charges as React text.
- **Redirects (FS04).** No new redirect. The `step` search value is an enum. An old `charges` value maps to `supplier` before the enum check.
- **Errors (FS06).** The sheet shows server text through `handleApiFormError` or a fixed Indonesian message. No stack, no object dump.
- **Client trust and integrity (FS09, FS10, FS11, FS12).** The body holds charges, terms, flags, and `expected_version`. It has no owner, status, or computed total. The shared request schema has no `idempotency_key`, so FS10 does not apply. The call sets absolute values, so a repeat with the same values is safe. A lost answer (`ApiOutcomeUnknownError`) is checked by a refetch before the flow goes on (BR8). A stale version (409) blocks the save until the buyer reloads. The submit keeps the existing idempotent command slot.
- **Data loss on a stale reload (BR10).** The wizard sends the saved charges and terms again in a PUT. After a stale reload the saved values win, so "Pakai perubahan saya" cannot restore old charges over another buyer's save. A test proves it (AC16).
- **URLs (FS11).** No name, phone, email, or address in a URL or search param.
- **Uploads and downloads.** None.
- **Env and dependencies.** No `VITE_*` value, no new package.
- **HTTP N+1 (FD06).** The sheet sends one PATCH. The recap reads the PO that is already loaded.
