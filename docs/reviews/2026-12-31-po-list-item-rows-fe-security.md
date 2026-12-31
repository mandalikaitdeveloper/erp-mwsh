# Frontend security review — PO list item rows

Scope: apps/web/src/features/purchase/po/components, apps/web/src/test/purchase/po/components
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: Checked 2a1275b71, d94b423a0, and e8d4d073e against the PO list, dialog, and detail item table. security-quality: PASS (10 changed files, 1 security scope(s))
Status: PASS

Entry point reviewed: PO list table → `PurchaseOrderItemsToggle` → `PurchaseOrderItemsRow` → `usePurchaseOrderDetail` → `po.service.ts` `detail` → `GET /api/app/purchase/po/:slug` (existing route, purchase read key of the category).
The change replaces the item dialog with a panel below the row in three tabs. Both use the same hook and request.
The panel also shows the manual quantity, its reason, the charges, and the totals. The dialog shows the same fields. The browser computes no total.

### Coverage (owasp.md)

- Idempotency: n/a. The panel only reads and holds no write control.
- Race conditions: n/a. No command. Each row reads its own query key.
- N+1: no finding. A closed row sends no request. One user click sends one detail request, and the query cache serves the next open.
- A01 Access control / API1 / API5: no finding. The button keeps the read guard of the category. The server checks the same key.
- A02 Misconfiguration / API8: n/a. No configuration change.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No credentials or keys.
- A05 Injection: no finding. React escapes the item names, notes, and charge labels. No HTML or URL is built from them.
- A06 Insecure design / API6: n/a. No business flow change.
- A07 Authentication / API2: n/a. No session or storage access.
- A08 Data integrity: n/a. No write.
- A09 Logging and alerting: n/a. No logging.
- A10 Exceptional conditions: no finding. A failed request shows a generic message with "Coba lagi".
- API3 Object properties: no finding. The panel shows fewer fields than the dialog it replaces.
- API4 Resource consumption: no finding. The list still loads in pages. Expandable rows turn off row virtualization, as in the recipe list.
- API7 SSRF: n/a. No URL input.
- API9 Inventory: n/a. No endpoint change.
- API10 Third-party APIs: n/a. No external service.
