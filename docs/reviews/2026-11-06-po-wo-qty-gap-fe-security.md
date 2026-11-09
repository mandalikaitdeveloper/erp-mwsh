# Frontend security evidence — PO quantity below the Work Order, Work Order PO gap marker

Skill: frontend-security-review
Scope: apps/web/src/features/purchase/po/components/form (`po-form-payload.ts`, `po.form.schema.ts`, `po-line-editor.tsx`), apps/web/src/features/forecast/rm/components (`recommendation-columns.tsx`, `work-order-po-gap.ts`)
Reviewed: `git diff 029170dd..HEAD` on `feature/po-wo-qty-gap-fe` (T3, T4); reviewer: Claude Code (the builder; the CODE review follows)
Findings: none
Remediation: not needed
Re-review: not needed (no finding); `bun run check:security` result is in the ledger row `security`
Status: PASS

## Frontend Security Review — PO quantity below the Work Order, Work Order PO gap marker

Entry points reviewed: 2, both existing; no new route, service, hook, mutation, or API call:

| Entry | Hook → service | Backend route + key |
|---|---|---|
| PO draft form, `toPurchaseOrderRequest` (T3) | existing PO create/update hooks → existing service (unchanged) | existing PO create/update routes with `requirePerm` (unchanged). Verify after merge: the server still enforces `ordered = manual + Σ allocated` (`po.service.ts:953`) |
| Forecast RM recommendation table, Open PO cell (T4) | existing RM list query (unchanged); reads the optional `work_order_po_gaps` field | existing Forecast RM read routes (unchanged); no new permission key |

### 🔴 Must fix

None.

### 🟡 Should fix

None.

### Coverage (owasp.md)

- Authorization: no new screen, action, or permission key. The cut is a payload change in an existing form; the backend `requirePerm` stays the authority. The Open PO cell click handler and its disabled state are unchanged.
- Client trust and integrity: the client cuts the allocation and sets `manual_qty` to 0, but the server re-validates `ordered = manual + Σ allocated` and the allocation limits (FF05). The Work Order rows are not sent or changed. The gap marker is display only and carries no authority.
- Idempotency and double submit: n/a: no new mutation and no new `idempotency_key` use. The existing submit flow is unchanged.
- HTTP N+1: none. No API call added; the marker reads a field of the existing list response (FD06).
- Rendering: the hint and the marker render values as React text; no `dangerouslySetInnerHTML`, no `title` attribute (shadcn `Tooltip`), no `eval`. The tooltip and aria-label text come from numbers formatted by `formatRmQuantity`.
- Tokens, storage, redirects, env: no `localStorage`, `sessionStorage`, `import.meta.env`, `fetch`, `navigate`, or URL change in the diff (grep on added lines, no match).
- Errors: no new error path or `console.*`.
- Uploads, downloads, dependencies: n/a; no package change, so `bun audit` is not needed.

### ✅ Checked, no issue

- Authorization: no new screen or key; backend authority unchanged.
- Tokens: no Web Storage, no server-side store writes.
- Integrity: no authority fields added to a request; quantities computed in cents, no float drift; no personal data in URLs.
- Rendering: no raw HTML; the contract type comes from `@erp/shared` (`ResponseForecastRmDTO`), with no local copy of the wire shape.

Re-review (T7): the Work Order cut hint now formats its number with `formatQuantity` from `@/lib/utils`. Presentation only; no new finding.
