# Frontend security evidence — purchase-po-list-layout

Skill: frontend-security-review
Scope: apps/web/src/features/purchase/po, apps/web/src/app/(application)/purchase

Entry points reviewed: 5

- `/purchase/po` route `beforeLoad` → `requirePurchaseOrderListCategory` → `requireAnyPurchaseOrderCapability(read)`, then `requirePurchaseOrderCapability(category, read)` or a redirect to the first readable category → `GET /purchase/po` (`requirePerm` per category, unchanged).
- `/purchase/po` loader → `poQueries.feed` only on document tabs; the Kebutuhan WO tab loads nothing.
- `PurchaseOrderListPage` → `PurchaseOrderCandidatesCard` → `GET /purchase/po/candidates/{bucket}` (category PO read, unchanged).
- `/purchase/candidates/{fragrance,general-import,general-local}` → redirect to `/purchase/po` with a fixed category.
- `PurchaseOrderWizardPage` leave → `navigate` to `/purchase/po` with `{ category, status: "DRAFT" }`.

Findings: none

Remediation: not needed

Checked, no issue:

- Authorization (FS01): the route guard still checks category read before the redirect and for a category in the URL. A category from the URL is an enum from `@erp/shared`. The backend `requirePerm` and the category scope are unchanged. The UI no longer sends a list query without a category, so the API never combines categories for this screen. The "Buat PO" menu still needs the draft capability; "Buat PO Manual" never picks a category the user cannot draft in.
- Redirects (FS04): every new redirect and navigate target is the fixed path `/purchase/po`. The search comes from the strict list schema; no user value becomes a path.
- Tokens and session (FS02, FA07): no token, storage, or store write changed.
- Rendering (FS03): no `dangerouslySetInnerHTML`, no new print HTML, no user-built `href`.
- Errors (FS06): no new error rendering or `console` call.
- Integrity (FS09–FS12): no mutation changed. No authority field, no idempotency key, and no personal data in the URL.
- Dependencies: none added.

### Coverage (owasp.md)
- Idempotency: n/a: the change adds no mutation; existing mutations are unchanged.
- Race conditions: n/a: no write path changed.
- N+1: not found: checked the page renders one candidate card (one request) instead of one per category; no API call per row.
- A01 Access control / API1 / API5 / API7: not found: checked the route guard order (read capability before redirect) and the unchanged backend `requirePerm`.
- A02 Misconfiguration / API8: n/a: no config or env change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a.
- A05 Injection: not found: no HTML rendering or URL building from user data.
- A06 Insecure design / API6: not found: the category default is UX; the backend scopes every list.
- A07 Authentication / API2: n/a: no session or token change.
- A08 Data integrity: n/a: no write.
- A09 Logging and alerting: n/a.
- A10 Exceptional conditions: not found: no readable category keeps the existing 403 from `requireAnyPurchaseOrderCapability`.
- API3 Object properties: n/a: no response or request field change.
- API4 Resource consumption: not found: fewer requests (one WO card; no PO feed on the Kebutuhan WO tab).
- API9 Inventory: n/a: no endpoint change.
- API10 Third-party APIs: n/a.

Re-review: `bun run check:security -- --base 5ce609929 --head HEAD` → security-quality: PASS (21 changed files, 1 security scope(s))
Re-review after CODE r1 fix 36ed2a0f7 (legacy candidate redirects also clear `scope`; same fixed target `/purchase/po`, no new finding): `bun run check:security -- --base 5ce609929 --head HEAD` → security-quality: PASS (22 changed files, 1 security scope(s))

Re-review T4 (2c92b9c77, filter bar layout by codex:gpt-6.1-terra): presentation classes, the Filter dialog count and reset (supplier and payment status only; the period is kept), no new request field, no storage, no HTML rendering, no redirect. No finding. Scan: `bun run check:security -- --base 5ce609929 --head HEAD` → security-quality: PASS (32 changed files, 1 security scope(s))

Status: PASS
