# Frontend security review: Purchase Payment month filter (T9)

Plan: `docs/plans/2026-12-31-purchase-payment-month-filter.md`. Self-review by the builder (FE). It never closes the CODE gate.

Scope: apps/web/src/features/purchase/payment, apps/web/src/app/(application)/purchase/payment, range a18225ca5..d1bf187a2
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: the CODE review r1 fixes in `d1bf187a2` change only the picker state and the draft; no security scope changes
Status: PASS

## Entry points reviewed: 3 reads (no route, service, or hook file changed)

- `payment-page.tsx` → `usePaymentSummary` → `GET /api/app/purchase/payment/summary` (`due_month`)
- `payment-page.tsx` → `usePaymentTermsFeed` → `GET /api/app/purchase/payment/terms` (`due_month`)
- `payment-page.tsx` → `usePaymentPaymentsFeed` → `GET /api/app/purchase/payment/payments` (`paid_month`)

Every backend route keeps `requirePerm(purchase:payment:read)` and one category read key.

### Coverage (owasp.md)
- Idempotency: n/a: the change adds no mutation
- Race conditions: not found: the month is part of the URL and of each query key, so an old answer never fills a new month
- N+1: not found: one summary read and one list read per filter state; no request per row
- A01 Access control / API1 / API5 / API7: not found: the route guard `requirePaymentAccess` is unchanged; the server scopes the categories
- A02 Misconfiguration / API8: n/a: no environment or header change
- A03 Supply chain: n/a: no dependency change
- A04 Cryptography: n/a: no token or secret
- A05 Injection: not found: the month label is text from a fixed name list; no HTML rendering
- A06 Insecure design / API6: not found: the note names the terms that the cards count (AC40)
- A07 Authentication / API2: n/a: session code is unchanged
- A08 Data integrity: n/a: read only
- A09 Logging and alerting: n/a: no log call
- A10 Exceptional conditions: not found: the URL parser drops a bad month, so no read sends it (AC45)
- API3 Object properties: n/a: no response field changes
- API4 Resource consumption: not found: the infinite list mode and its `take` are unchanged
- API9 Inventory: n/a: no new route
- API10 Third-party APIs: n/a: none

## Checked, no issue

- URL data (FS11): the URL gains only `due_month` and `paid_month`, both `YYYY-MM`.
- Web Storage and token (FS02): not touched.
- Redirects, print, uploads, exports: not touched.
