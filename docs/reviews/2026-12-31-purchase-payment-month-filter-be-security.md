# Backend security review: Purchase Payment month filter (T6)

Plan: `docs/plans/2026-12-31-purchase-payment-month-filter.md`. Self-review by the builder (BE). It never closes the CODE gate.

Scope: apps/api/src/modules/application/purchase/payment, packages/shared/src/purchase/payment, range a18225ca5..5e78a88cb
Skill: backend-security-review
Findings: none
Remediation: none needed
Re-review: no fixes were needed
Status: PASS

## Routes reviewed: 5 (no route file changed)

`GET /summary`, `/terms`, `/payments`, `/forecast`, and `/suppliers` keep `requirePerm(purchase:payment:read)`, `requireAnyPerm`
of the three category read keys, and `validate("query", …, 400)`. BR25–BR28 each have a named service test.

### Coverage (owasp.md)
- Idempotency: n/a: five reads, no write
- Race conditions: not found: each read runs in one read-only RepeatableRead snapshot, so `total` agrees with its rows
- N+1: not found: the statement count test covers the three month reads at 3 and 40 PO; no new query was added
- A01 Access control / API1 / API5 / API7: not found: the month narrows rows after the category scope; the test "a month never widens the category scope" covers `/summary`, `/terms`, and `/payments`; no outbound URL
- A02 Misconfiguration / API8: n/a: no configuration change
- A03 Supply chain: n/a: no dependency change
- A04 Cryptography: n/a: no secret or token
- A05 Injection: not found: `paidMonthSql` binds the first day through `Prisma.sql`; the schema accepts only `YYYY-MM` in 2000-01 to 2100-12
- A06 Insecure design / API6: not found: the cards of a month count only the terms of that month (BR26), so a card and its list agree
- A07 Authentication / API2: n/a: unchanged; the 401 test covers every read
- A08 Data integrity: n/a: no stored data changes
- A09 Logging and alerting: n/a: reads write no log (BR16)
- A10 Exceptional conditions: not found: `0000-01`, month 13, and year 1999 answer 400 before the SQL cast; route tests cover them
- API3 Object properties: not found: the response schemas do not change; the strict query refuses a month on a read that does not use it
- API4 Resource consumption: not found: the filters only reduce rows; `take` stays at most 100 and the list window stays 10,000 rows
- API9 Inventory: n/a: no new route
- API10 Third-party APIs: n/a: none

## Abuse-case walk

No mutating endpoint is in scope.
