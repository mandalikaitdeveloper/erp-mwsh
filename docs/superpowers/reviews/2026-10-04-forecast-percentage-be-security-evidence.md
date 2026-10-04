# Forecast Percentage BE — Security Evidence

Date: 2026-10-04
Branch: `feature/forecast-percentages`; base/PR target: `main`.
Specification commit: `11e65ac7`. Implementation commits: `a59ee11f`, `ced6373a`.

Skill: backend-security-review
Scope: backend (`apps/api/src/**`, `packages/shared/src/**`)
Findings: No security findings in the reviewed production diff.
Remediation: No security fix required. Authorization, permissions, parameterized
SQL and validation are unchanged; the new result marker is rejected as a run
model, and the dev repair script is dry-run by default with a backup taken.
Re-review: 2026-10-04 — BE percentage engine, runner, guard and shared contract
re-inspected; changed-file scanner reported 0 findings; typecheck and 612
forecast tests PASS.
Status: PASS

## Context

New pure engine `forecast.percentage.engine.ts` (no Prisma, no HTTP), the
PERCENTAGE branch in `forecast.run.shared.ts`, the manual-edit guard in
`forecast.mutation.shared.ts`, shared contract changes (`FORECAST_RUN_MODEL`,
settings activation rule, optional `skipped_details`), and the seed/repair path.

## Review

- Authorization unchanged: no new route or permission key. The run path keeps its
  existing run/manage gates; the manual-edit rejection is an additional 409 inside
  the already-authorized adjust handler.
- Input validation: requests still validate through the shared schema; `PERCENTAGE`
  is rejected as a run model, so it cannot drive the statistical engine.
- Raw SQL: no new interpolated SQL. The branch uses typed Prisma reads and the
  existing parameterized upsert.
- Data exposure: only an additive optional `skipped_details` (FG code + reason).
- Destructive operation: repair script is dry-run by default, requires `--apply`,
  is idempotent, only touches fixture-scale rows, and a backup was taken first.

## Limits

Code inspection plus test evidence; no penetration testing. Runtime authorization
behaviour is covered by existing route suites.
