# Frontend Security Review — PO list tab "Terbuka" shows items only

Scope: apps/web/src/features/purchase/po/ (po-view-mode, components/index, po-infinite-lists, po-list-card, po-list-table), apps/web/src/app/(application)/purchase/po/index.tsx
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: not needed; no finding
Status: PASS

## Checked

- Authorization (FS01): the route guard `requirePurchaseOrderListCategory` and the permission checks of the row links do not change.
  The item feed is the existing `GET /purchase/po/lines` call; the API stays the authority.
- Tokens and storage (FS02): the stored value is still only the view choice "po" or "item". "Terbuka" ignores it.
- Requests (FS09, FS10, FS11): no new call, no mutation, and no new URL key.
- Rendering and redirects (FS03, FS04): no HTML builder and no redirect changes.

### Coverage (owasp.md)

- Idempotency: n/a: read-only change
- Race conditions: n/a: read-only change
- N+1: not found: checked the item feed; one request per page, and one source lookup per page as before
- A01 Access control / API1 / API5 / API7: not found: checked the route guard and the row link permissions
- A02 Misconfiguration / API8: n/a: no config change
- A03 Supply chain: n/a: no dependency change
- A04 Cryptography: n/a
- A05 Injection: not found: checked the changed markup; React escapes all values
- A06 Insecure design / API6: not found: the view rule is display only
- A07 Authentication / API2: n/a: no session change
- A08 Data integrity: n/a: read-only change
- A09 Logging and alerting: n/a
- A10 Exceptional conditions: not found: the item list keeps its loading, error, and empty states
- API3 Object properties: not found: no new response field on screen
- API4 Resource consumption: not found: the loader starts no unused document feed on "Terbuka"
- API9 Inventory: not found: `estimated_completion_date` has no screen now; `termin-tracking/api.md` records it
- API10 Third-party APIs: n/a
