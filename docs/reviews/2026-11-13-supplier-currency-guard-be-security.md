# Security Review — Supplier material currency guard

Scope: apps/api Prisma schema, guard migration, seed, and affected test fixtures; diff ed4813a5..b9a2e1a5.
Skill: backend-security-review
Findings: none. No high or medium finding remains.
Remediation: none needed.
Re-review: inspected migration SQL, seed create/update semantics, fixture currencies, historical migration isolation, and guard tests.
Status: PASS

Routes reviewed: 0. No route, controller, service, wire contract, authentication, or permission registration changed.

## Checked

- The new migration drops only the named fill trigger and its function.
- One explicit transaction and a five-second local lock timeout bound the DDL change.
- The original migration remains unchanged. Stored prices and currencies remain unchanged.
- The existing NOT NULL constraint rejects omitted and null currency, including conflict upserts.
- Rejected upserts leave the existing price and currency unchanged, as the real database tests demonstrate.
- Explicit insert and upsert currencies can differ from the supplier default.
- Seed creates use the fetched supplier currency. Seed updates preserve stored link currency.
- Fixture writers send their existing supplier currency or the already defined fixture currency.
- Additional supplier lookups remain only in ID-only fixture setup and generic test helpers. Existing supplier objects are reused where available.
- No new production query, external request, user input, secret, or log field was introduced.
- Deployment requires completed rollout. Old writers cannot resume after the guard is deployed.

## Verification evidence

- Before implementation: 4 guard test failures. Generated Prisma inputs rejected missing fixture currencies.
- Guard and historical migration tests: 14 pass, 0 fail.
- Complete migration suite: 246 pass, 3 existing skip, 0 fail.
- Complete serial API suite: 5375 pass, 0 fail across 399 files.
- Prisma validate and typecheck pass. Both isolated database statuses are current; schema diff is empty.
- Conventions: 0 error, 1 existing R007 warning in forecast settings.
- Parity: 0 error, 0 warn.
- Databases: flamboyan_supplier_currency_guard and flamboyan_supplier_currency_guard_test. Redis: 11 and 12.

### Coverage (owasp.md)

- Idempotency: n/a; no posting endpoint or repeated business effect added.
- Race conditions: not found; NOT NULL enforces the invariant atomically, including conflict inserts.
- N+1: not found in production changes; the seed reuses its existing batched supplier read and loop.
- A01 Access control / API1 / API5 / API7: n/a; no route, authorization, scope, or URL-fetch change.
- A02 Misconfiguration / API8: not found; no runtime configuration change; local test targets remain gitignored.
- A03 Supply chain: not found; frozen installation succeeded and dependencies and lockfile are unchanged.
- A04 Cryptography: n/a; no credential or cryptographic change.
- A05 Injection: not found; migration identifiers are constants and seed uses Prisma inputs.
- A06 Insecure design / API6: not found; missing currency fails instead of silently replacing link currency.
- A07 Authentication / API2: n/a; no authentication change.
- A08 Data integrity: not found; migration preserves values, explicit writes remain valid, missing writes fail.
- A09 Logging and alerting: n/a; no logging or alerting change.
- A10 Exceptional conditions: not found; failed inserts roll back and migration lock timeout is transaction-local.
- API3 Object properties: n/a; no wire property or assignment boundary change.
- API4 Resource consumption: not found; DDL lock waiting is bounded at five seconds. Run deployment while imports are idle.
- API9 Inventory: n/a; no endpoint addition or removal.
- API10 Third-party APIs: n/a; no third-party request change.

## Abuse-case walk

No mutating endpoint changed. Database abuse cases: missing currency, explicit null, and omitted-currency conflict upsert are rejected.
The existing link remains unchanged after rejection. Real database tests cover these cases.

## Gate

Security checklist passed. Inline execution waits for the user's go-ahead before the independent CODE review.
CODE review and final backend verification remain pending. No production deployment or push occurred.

## Low-finding remediation re-check

The user authorized all low-finding fixes after CODE round 1.
Wrapper tests now refuse an unreplaced transaction boundary before SQL execution (L152).
The transition test also preserves an explicit USD link belonging to an IDR supplier.
A mutation that re-backfills link currencies fails that assertion.
Existing supplier objects replace redundant fixture reads; bulk fixtures use their known seeded currencies.
ID-only fixture helpers name their supplier lookup before building the create input.
The blocked migration recovery sequence passed on a separate disposable database clone.
No production source, migration SQL, endpoint, permission, or wire contract changed during remediation.
No new high or medium security finding was found.

Final follow-up: whole-line wrapper validation rejects unsupported transaction starts before execution.
The migration suite passes 250 tests, with 3 existing skips and no failure. No new security finding.
