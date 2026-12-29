# Frontend security review — Purchase order list

Scope: apps/web/src/features/purchase/po/components, apps/web/src/test/purchase/po/components
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: Checked identifier rendering and link targets at 48f45574b3. security-quality: PASS (17 changed files, 1 security scope(s))
Status: PASS

The menu and route require a readable category. The route calls `requirePurchaseOrderListCategory`.
The document list calls `usePurchaseOrderInfinite`, `poQueries.feed` and `poService.list`.
The API guards the list, lines and detail endpoints with `requireAnyPerm(...readPermissions)`.
Both presentations check the category read capability before rendering the identifier link, item dialog and detail chevron.
The table and cards reuse the detail formatter for the PO number or slug. Both fields already belong to the list response.
The existing draft capability controls creation. Selection, submission and merge use existing permission checks.

### Coverage (owasp.md)

- Idempotency: unchanged. The change adds no submission path or retry. Existing dialogs own submission keys and uncertain responses.
- Race conditions: no new write state. The query still owns selection scope. The shared selection survives a layout change.
- N+1: no new requests. The toolbar reads the first page total. The item dialog still fetches only on demand.
- A01 Access control / API1 / API5 / API7: no grant changes. The backend remains authoritative. No new tenant boundary.
- A02 Misconfiguration / API8: no transport or environment changes.
- A03 Supply chain: no dependency changes.
- A04 Cryptography: no token or credential changes.
- A05 Injection: React renders supplier names as text. A fixed route receives the PO slug.
- A06 Insecure design / API6: no new operations. Existing bulk actions keep their eligibility checks.
- A07 Authentication / API2: unchanged session and refresh handling.
- A08 Data integrity: server totals and quantities remain authoritative. Only table preferences use local storage.
- A09 Logging and alerting: no new logs or sensitive URL parameters.
- A10 Exceptional conditions: the error state retains retry and hides stale counts.
- API3 Object properties: the list reuses existing PO fields.
- API4 Resource consumption: the page size remains 25. Column and card changes add no fetches.
- API9 Inventory: no endpoint changes.
- API10 Third-party APIs: no external services.
