# Frontend security evidence — purchase-wo-candidate-card

Skill: frontend-security-review
Scope: apps/web/src/features/purchase, apps/web/src/app/(application)/purchase, apps/web/src/features/integration-client (T2)
Findings: none
Remediation: not needed
Re-review: `bun run check:security -- --base 6f96ef7b431efb91161f7ee6d2c96f51807c1ba1 --head HEAD` → `security-quality: PASS (9 changed files, 1 security scope(s))`; final commit d69642ffb (branch-finish): `security-quality: PASS (10 changed files, 1 security scope(s))`; after T2 (33fd194ac): `security-quality: PASS (13 changed files, 1 security scope(s))`; final (T2 review and verify records): `security-quality: PASS (14 changed files, 1 security scope(s))`
Status: PASS

## Frontend Security Review — Purchase WO candidate card

Entry points reviewed: 5

- `/purchase/po` route → `requireAnyPurchaseOrderCapability(store, "read")`, plus the category check when the URL names one (`app/(application)/purchase/po/index.tsx:17-21`). Unchanged.
- `PurchaseOrderListPage` → `PurchaseOrderCandidatesCard` per readable category → `candidatesQueries.list` → `listCandidateByCategory` → `GET /purchase/po/candidates/{fragrance|general/local|general/import}` with `requirePerm(purchase:po:<category>:read)` (`candidates.route.ts`).
- Card approve and correction → `CandidateWorkOrderPanel` → `<Can perm={poPermission(scope, "candidate-approve" | "candidate-correction")}>` → `POST .../work-order/approve`, `PUT`/`DELETE .../correction` with the same keys on the backend route. Unchanged code, now rendered again.
- Card add to draft → `createPerm={poPermission(category, "write")}` → `useActionAddRmCandidateToPo` (one `idempotency_key` per dialog open) → `POST .../add-to-draft` with `requirePerm(purchase:po:<category>:write)`. Unchanged.
- Card print → `printCandidates` → `candidates-print.ts` passes every value through `escapeHtml` (23 uses). Unchanged.

### Coverage (owasp.md)
- Idempotency: not found: checked add-to-draft keeps one key per dialog open (`use.candidates.ts`); this change adds no mutation.
- Race conditions: n/a: no new write; the WO version and allocation checks stay on the server.
- N+1: not found: HTTP calls are one candidate query per category in scope (at most 3), never per row (FD06).
- A01 Access control / API1 / API5 / API7: not found: cards render only for categories the viewer can read (`index.tsx`, `readableCategories`); the card and the list check `has(readPerm)` again; the backend `requirePerm` per category route is the boundary.
- A02 Misconfiguration / API8: n/a: no config, env, or header change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: no token or crypto code touched.
- A05 Injection: not found: no `dangerouslySetInnerHTML`; print HTML escapes values; the URL carries only `wo_month`, `wo_year`, `wo_page`, `category`.
- A06 Insecure design / API6: n/a: approval and correction keep their server rules (BR1, BR21).
- A07 Authentication / API2: n/a: no session or token code touched.
- A08 Data integrity: not found: the client sends no total, status, or owner as an authority.
- A09 Logging and alerting: n/a: no logging added.
- A10 Exceptional conditions: not found: each card keeps its loading, empty, and error-with-retry states.
- API3 Object properties: n/a: response DTOs come from `@erp/shared` unchanged.
- API4 Resource consumption: not found: each candidate query is capped at 500 rows on the server (`MAX_CANDIDATES`).
- API9 Inventory: n/a: no new endpoint.
- API10 Third-party APIs: n/a.

### ✅ Checked, no issue
- Authorization: route guard unchanged; `<Can>` on approve and correction; read check per card; keys match the backend `requirePerm`.
- Tokens: no Web Storage, no server-side store writes.
- Integrity: no authority fields in requests; `idempotency_key` lifecycle unchanged; no personal data in URLs.
- Rendering: no `dangerouslySetInnerHTML`; the print builder escapes values.

## T2 — outlet integration docs text (commit 33fd194ac)

Changed production source: `apps/web/src/features/integration-client/integration-docs.content.ts` adds two plain strings to `ENDPOINT_PURPOSE` (`listOutlets`, `getOutlet`). The docs panel renders them as React text (`components/integration-docs.tsx:176`), not as HTML. The other two files are tests.

- Findings: none.
- Checked: no `dangerouslySetInnerHTML`, `href`, `src`, or redirect from the new text; no permission, token, storage, request, or `VITE_*` change; the docs panel gating and the backend `integration:outlet:read` scope are unchanged.
- OWASP coverage: every row stays as above; A05 Injection not found (static text, React escapes it); all other rows n/a for a text-only change.
