# Security Review — purchase-ready-wo-endpoint-removal, ERP backend track (T8)

Scope: apps/api (`modules/application/purchase/po/candidates/` route, controller, deleted `ready.service.ts`; tests `src/test/purchase/po/candidates/`) and `packages/shared/src/purchase/po/candidates/`. Also read: every route of `candidates.route.ts`.
Skill: backend-security-review
Reviewed range: `98c307ce1..HEAD` (T7 commit `27f280de0`, T6 commit `edeae2c9e`)
Reviewer: Claude Code (claude-sonnet-5-5), building session (self-review; the CODE review gate is another model family)
Findings: none (one informational note, no rule ID: the Postman item "List Ready Work Orders" still points at the removed path; plan task T11 removes it)
Remediation: not needed
Re-review: orchestrator scan on 389548f22: security-quality: PASS (32 changed files, 2 security scope(s)). CODE track review r1 APPROVED.
Status: PASS

## Review of the requested areas

1. Authorization (S01, S05): the change removes one route (`GET /ready`, `requireAnyPerm` on three read keys). It adds no route and changes no key. All 21 registrations left in `candidates.route.ts` still start with `requirePerm`. A grep for a `.get|.post|.put|.delete` line without `requirePerm` returns none.
2. Removed code: `ready.service.ts` held the only reader of the category-scope filter for `/ready`. Its deletion removes a read path; no other file imports it (grep `ready.service`, `listReadyHandler`, `listReadyWorkOrders` → no hit).
3. Wire contract: the shared Zod schemas, DTOs, and page/take helpers of `/ready` are deleted. `grep -rn ReadyWorkOrder apps packages scripts` → no hit. The web typecheck and `check:parity` pass.
4. Removed path behavior: AC35 asserts `404` and `code: "NOT_FOUND"` for a token with the Lokal read key. The path no longer exposes data, so a stale client gets no partial result.
5. OpenAPI (S24): `docs/integration/openapi.v1.json` has no `candidates/ready` entry.
6. No migration, no dependency change, no config change, no new env variable.

## Coverage (owasp.md)

- Idempotency: n/a, a read-only route is removed; no write path changes.
- Race conditions: n/a, no write path changes.
- N+1: not found. The removal deletes a read service; the per-category list service is untouched.
- A01 Access control / API1 / API5: not found. Every remaining route keeps `requirePerm`. AC35 proves the removed path is 404.
- A02 Misconfiguration / API8: n/a. No config change.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a.
- A05 Injection: n/a. No query added; the deleted service is the only SQL removed.
- A06 Insecure design / API6: n/a. No business flow changes.
- A07 Authentication / API2: n/a. Middleware order unchanged.
- A08 Data integrity: n/a. No write.
- A09 Logging and alerting: n/a. No mutation touched.
- A10 Exceptional conditions: not found. The removed path falls through to the app `NOT_FOUND` handler (AC35).
- API3 Object properties: n/a. Remaining DTOs unchanged.
- API4 Resource consumption: not found. One paginated read endpoint is removed.
- API7 SSRF: n/a.
- API9 Inventory: found, informational. The Postman item for the removed path remains until T11.
- API10 Third-party APIs: n/a.

## Checked, no issue

- Authorization: 21 remaining registrations gated; the removed route had no write effect.
- SQL and N+1: no raw SQL added; one raw SQL reader deleted.
- Fraud and integrity: no stock, money, or status path touched.

## Abuse-case walk

No mutating endpoint is added or changed. Questions 1–7: n/a for this change.

Outcome: succeeded
