# Frontend security evidence — remove the deprecated RM safety fields (issue #229), track fe

Skill: frontend-security-review
Scope: apps/web (`git diff c36416ee..HEAD` on `refactor/forecast-remove-deprecated-safety-fields`): `apps/web/src/features/forecast/rm/planning-report.ts`, `rm/components/columns.tsx`, `recipe/use.recipe-report.ts`.
Findings: none
Remediation: not needed
Re-review: 2026-11-10 on the same diff: the report column list still passes `RmPlanningColumnSchema` before a request, so an old stored column id is dropped on the client (test "drops the removed Safety Stock column ids before the export request"). The Safety Stock cell shows the API value.
Status: PASS

### Coverage (owasp.md)

- Idempotency: n/a. No submission.
- Race conditions: n/a. No new request.
- N+1: n/a. No request added.
- A01 Access control / API1 / API5 / API7: n/a. No guard, route, or permission change.
- A02 Misconfiguration / API8: n/a. A03 Supply chain: n/a. A04 Cryptography: n/a.
- A05 Injection: not found. The print code still escapes cell text; two label entries are removed.
- A06 Insecure design / API6: n/a. A07 Authentication / API2: n/a.
- A08 Data integrity: not found. The client computes no safety value; it reads `planning.safety_stock`, else `effective_safety_stock`, both from the API.
- A09 Logging and alerting: n/a. A10 Exceptional conditions: not found. An unknown column id is filtered, not sent.
- API3 Object properties: n/a. API4 Resource consumption: n/a. API9 Inventory: n/a. API10 Third-party APIs: n/a.
