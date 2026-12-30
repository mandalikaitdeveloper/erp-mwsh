# Purchasing review corrections · Frontend security

Scope: apps/web/src/features/purchase, apps/web/src/components/ui/table, apps/web/src/hooks/use-narrow-viewport.ts
Skill: frontend-security-review
Findings: F3 obscured the warning for a failed background read. F4 confused an invalid page with an empty inbox.
Remediation: Show retry below the header. Distinguish an expired page from no approvals.
Re-review: security-quality: PASS (167 changed files, 1 security scope(s))
Status: PASS

### Coverage (owasp.md)

- Idempotency — The editor and shipment commands retain their existing keys and submit locks.
- Race conditions — The header no longer scrolls on pointer press. Retry only requests draft data.
- N+1 — No new requests or database queries.
- A01 Access control / API1 / API5 / API7 — No changes to guards, sidebar, API permissions or server fetches.
  Draft editing keeps the category guard. Shipment fields keep the disabled fieldset, receipt restrictions and tracking write gate.
- A02 Misconfiguration / API8 — No changes to environment or runtime configuration.
- A03 Supply chain — No dependencies changed.
- A04 Cryptography — Session handling and token storage stay unchanged.
- A05 Injection — React renders all fields as text. No new HTML or URL construction.
- A06 Insecure design / API6 — No new write path. The review used read-only PO requests.
- A07 Authentication / API2 — A 401, 403 or 404 still removes cached editable data from the screen.
- A08 Data integrity — Column preferences affect visibility only. The server provides net totals. Client display sums never enter commands.
- A09 Logging and alerting — No new logs or sensitive storage. Filter state stays in the existing component.
- A10 Exceptional conditions — Chromium confirmed retry access after an HTTP 429 on desktop and mobile.
- API3 Object properties — Unchanged shared DTOs and shipment payload builders.
- API4 Resource consumption — Existing pagination and upload limits remain in place.
- API9 Inventory — No endpoint changes.
- API10 Third-party APIs — No new integration.

## Follow-up

The shared pager calls the existing page callback with a valid previous page after the list shrinks.
Header measurement and mouse compatibility listeners only control focus and scroll. The component removes its listeners on cleanup.
The changes introduce no new authorization, storage, API or command paths.
