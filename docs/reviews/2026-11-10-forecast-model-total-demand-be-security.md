# Backend security evidence — Forecast FG Total Demand for MODEL (issue #230), track be

Skill: backend-security-review
Scope: apps/api, packages/shared (`git diff main..HEAD` on `bugfix/forecast-model-total-demand`): `apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts` (`buildForecastResponse`, `total_demand`), `internal/forecast.read.shared.ts` (the list passes `is_others`), `packages/shared/src/forecast/forecast-report.ts` (PURE `total_demand`).
Tier: Bug, job `bugfix`. Reviewer of this gate: the building session (claude:claude-fable-5-2), 2026-11-10.

Routes reviewed: no route changed. The value feeds `GET /api/app/forecast`, `/forecast/:fg_slug`, `/forecast/export`, and the FG report POST routes, all behind `forecast:read`.

Findings:
- None. One response value changes for a MODEL row (`total_demand` = `total_forecast`). No input, query, permission, write, or response field is added. `is_others` comes from the validated query, as before.

Remediation: none needed.
Re-review: 2026-11-10 on the same diff after the tests passed: the mapper, the two callers of `buildForecastResponse`, and the report value re-read.

### Coverage (owasp.md)
- Idempotency: n/a: read-only paths.
- Race conditions: n/a: no write.
- N+1: not found: no query added or changed.
- A01 Access control / API1 / API5 / API7: not found: the routes and their keys do not change.
- A02 Misconfiguration / API8: n/a. A03 Supply chain: n/a. A04 Cryptography: n/a.
- A05 Injection: not found: no SQL, no new input.
- A06 Insecure design / API6: n/a. A07 Authentication / API2: n/a.
- A08 Data integrity: not found: a derived read value; stored rows do not change; Need Produce does not read it.
- A09 Logging and alerting: n/a: no mutation.
- A10 Exceptional conditions: not found: a period without an M1 row keeps the old sum.
- API3 Object properties: not found: no field added.
- API4 Resource consumption: not found: unchanged.
- API9 Inventory: n/a. API10 Third-party APIs: n/a.

Status: PASS
