# Frontend security review — PO approval inbox

Scope: apps/web/src/features/purchase/po/components, apps/web/src/app/(application)/purchase/po/approvals
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: Checked the desktop and card paths at 730007a1a4 with and without category read access. security-quality: PASS (6 changed files, 1 security scope(s)) Empty guidance at f50ad5a20 passed the inbox and browser checks. security-quality: PASS (100 changed files, 1 security scope(s))
Status: PASS

The inbox uses `usePurchaseOrderApprovalQuery` and `listApprovals` for one paged GET.
The sidebar and route require any PO approval key. The API uses `requireAnyPerm(...approvePermissions)` at `po.route.ts:80`.
Both layouts check the category read permission before linking to detail. The API checks read access at `po.route.ts:100`.
The tests use synthetic permissions. Browser checks use local fixtures without a live authentication service.

### Coverage (owasp.md)

- Idempotency: n/a. No submission, write or replay.
- Race conditions: n/a. Resizing changes presentation only. No double submit or lost write response.
- N+1: not found. Rows read the same page response. The resize test checks one list call.
- A01 Access control / API1 / API5 / API7: not found. Verified route, menu and links. Tenant isolation is n/a under S09.
- A02 Misconfiguration / API8: n/a. No environment or transport changes.
- A03 Supply chain: n/a. No dependency changes.
- A04 Cryptography: n/a. No changes to credentials or token handling.
- A05 Injection: not found. React renders names as text. Links use a fixed route and slug parameter.
- A06 Insecure design / API6: not found. The inbox shows no decision controls.
- A07 Authentication / API2: n/a. Existing session and refresh logic remain unchanged.
- A08 Data integrity: not found. Totals come from the server. Only column preferences persist locally.
- A09 Logging and alerting: not found. No added logging or account identifiers in navigation.
- A10 Exceptional conditions: not found. The retry state hides stale rows and internal error text.
- API3 Object properties: not found. Cards use existing inbox fields.
- API4 Resource consumption: not found. The same page size and search debounce apply across layouts.
- API9 Inventory: n/a. No new endpoint.
- API10 Third-party APIs: n/a. No external calls.

## 2026-12-30 — empty queue guidance

The unfiltered state uses static text inside the existing status region. The change adds no links, buttons, requests or permission checks.
The filtered state keeps its previous text. Local Chromium verified both states without writing PO data.
