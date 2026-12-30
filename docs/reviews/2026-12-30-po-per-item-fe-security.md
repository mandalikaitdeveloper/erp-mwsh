# Frontend security review — Purchase order items

Scope: apps/web/src/features/purchase/po/components, apps/web/src/test/purchase/po/components
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: Verified category access on the table and cards at 0b9b6bccb1. security-quality: PASS (12 changed files, 1 security scope(s))
Status: PASS

The sidebar and list route retain the purchase category grants. The route calls `requirePurchaseOrderListCategory`.
The table and cards check the PO category before rendering the number link and the detail link.
The list still uses `usePurchaseOrderLinesInfinite` and the PO service.
The API checks read permissions for lines and detail at `po.route.ts:86,94`.
The service limits results to readable categories at `po.service.ts:1045–1050`.
The Prodev route keeps its read check. The lookup uses the existing line batches.

### Coverage (owasp.md)

- Idempotency: n/a. No write control or retry command changed.
- Race conditions: no finding. One feed supplies either the table or the cards. Chromium loaded 62 items across a resize.
- N+1: no finding. Each page uses one line request and one batched Prodev lookup.
- A01 Access control / API1 / API5 / API7: no finding. Tests cover both layouts without category read access.
- A02 Misconfiguration / API8: n/a. No transport or environment changes.
- A03 Supply chain: n/a. No dependencies changed.
- A04 Cryptography: n/a. No credential changes.
- A05 Injection: no finding. React escapes supplier names, notes and item text. Links use fixed routes with slug parameters.
- A06 Insecure design / API6: no finding. The status selector only changes the existing filter.
- A07 Authentication / API2: n/a. Session and refresh handling did not change.
- A08 Data integrity: no finding. The response supplies quantities, dates, prices and totals. The UI formats them for display.
- A09 Logging and alerting: no finding. No new logs or sensitive URL parameters.
- A10 Exceptional conditions: no finding. The existing error and retry control remains in place.
- API3 Object properties: no finding. The cards display existing line fields.
- API4 Resource consumption: no finding. The layout retains the page size and one active load observer.
- API9 Inventory: n/a. No new endpoint.
- API10 Third-party APIs: n/a. No new integration.
