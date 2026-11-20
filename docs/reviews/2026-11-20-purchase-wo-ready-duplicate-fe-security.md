# Frontend security evidence — purchase-wo-ready-duplicate

Skill: frontend-security-review
Scope: apps/web/src/features/purchase/po, apps/web/src/app/(application)/purchase/po
Findings: none
Remediation: not needed
Re-review: `bun run check:security -- --base 59d5e22160df6ea3dde4cacea68cbb98c40407ad --head HEAD` → `security-quality: PASS (19 changed files, 1 security scope(s))` at 5bd2894f6, same line before the evidence record commit; no finding, so no source change followed
Status: PASS

## Frontend Security Review — remove WO Siap Dibeli

The change deletes UI and code (`ReadyWorkOrderSection`, `useReadyWorkOrders`, `candidatesQueries.ready`, `listReadyWorkOrders`, `readyWorkOrderQuery`) and the URL keys `wo_search` and `wo_page`. It adds one section wrapper in `components/index.tsx` and `parsePurchaseOrderListSearch` in `po-list.schema.ts`. It adds no request, mutation, permission key, storage, or redirect.

Entry points reviewed: 3

- `/purchase/po` route: `validateSearch` now drops `wo_search` and `wo_page`, then runs the unchanged strict schema. Unknown keys still throw (`po-list.schema.ts`). `beforeLoad` guards are unchanged.
- `PurchaseOrderListPage`: the candidate cards render inside one `<section>` with a static id and label. The card permission checks and the category scope (`readableCategories`) are unchanged.
- Candidate card add to draft, approve, correction, print: unchanged code.

### Coverage (owasp.md)
- Idempotency: n/a: no mutation added; the add-to-draft key lifecycle is unchanged.
- Race conditions: n/a: no new write.
- N+1: not found: one candidate query per category in scope; the removed ready query reduces calls.
- A01 Access control / API1 / API5 / API7: not found: a removed read path (`GET /candidates/ready`) has no new consumer; the backend `requirePerm` stays the boundary.
- A02 Misconfiguration / API8: n/a: no config, env, or header change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: no token or crypto code touched.
- A05 Injection: not found: no `dangerouslySetInnerHTML`; the legacy-key filter copies own entries of a plain object into the strict Zod schema; ids and labels are static strings.
- A06 Insecure design / API6: n/a: approval and correction keep their server rules.
- A07 Authentication / API2: n/a: no session or token code touched.
- A08 Data integrity: not found: the client sends no total, status, or owner as an authority.
- A09 Logging and alerting: n/a: no logging added.
- A10 Exceptional conditions: not found: an old URL no longer throws on `wo_search` or `wo_page`; a bad value of another key still throws as before.
- API3 Object properties: n/a: no DTO change.
- API4 Resource consumption: not found: the removed ready query lowers page requests.
- API9 Inventory: n/a: no new endpoint. `GET /candidates/ready` stays on the API with no web consumer; a follow-up issue decides its removal.
- API10 Third-party APIs: n/a.

### Checked, no issue
- Authorization: route guard, `<Can>`, and per-category read checks unchanged.
- Tokens: no Web Storage, no server-side store writes.
- Integrity: no authority fields in requests; no personal data in URLs.
- Rendering: no `dangerouslySetInnerHTML`.

Final scan (frontend-verify, HEAD 9a85f1ba9): `security-quality: PASS (21 changed files, 1 security scope(s))`.
