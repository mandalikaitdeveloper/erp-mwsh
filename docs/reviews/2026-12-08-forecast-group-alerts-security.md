# Security evidence — forecast-group-alerts

Skill: backend-security-review, frontend-security-review
Scope: packages/shared/src/forecast/settings (member percentage bound), apps/api/src/test/forecast/settings (route test), apps/web/src/features/forecast/settings/components (alerts hidden, input bound); commits 9dbf4ff9f, ed20ef8e6, 666a69914, 7843cf004 (ACUAN bound check, UI-only)
Findings: none
Remediation: not needed
Re-review: `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` after this file is committed.
Status: PASS

## Backend Security Review

Entry points reviewed: 5, all existing routes with their existing `requirePerm`.
- `GET /forecast/settings/groups/:id`, `POST /forecast/settings/groups`, `PUT /forecast/settings/groups/:id`,
  `GET /forecast/settings/fg-options`, `POST /forecast/settings/groups/bootstrap-confirm`.
- The only change is the upper bound of the member percentages: 200 → 999.99 (`FORECAST_MEMBER_PERCENTAGE_MAX`).

### Coverage
- A01 / API1 / API5: not found. No route, permission key, or scope changed. The field checks
  (`canManageAcuan`, `canManageEdar`, `canManageStructure` for Safety) in `validateMembers` and
  `hasStructureDiff` are unchanged.
- A04 / input validation: not found. `min(0)` stays. 999.99 is the `Decimal(5,2)` limit of
  `finish_good_forecast_params`, so a valid request cannot overflow the column (no 500 path). The
  Forecast Others route already accepts the same range for the same column.
- A08 Data integrity / S10–S14: not found. The optimistic-concurrency guards (version, expected
  values in the bulk `UPDATE`) are unchanged. The new route test writes and reads 999.99.
- A05 Injection, N+1, A09, A10: n/a. No query, log, or error path changed.

## Frontend Security Review

- The change removes UI only: the diagnostics panel, the warning badge, and the "Tidak eligible" label.
  The API still returns `diagnostics` and `warning_count`; no data is hidden from an authorized user
  that the API did not already send.
- The input bound reads the shared constant. The backend `validate(...)` stays the authority.
- No Web Storage, no `innerHTML`, no new dependency, no `VITE_*` change, no route or guard change.

## Scan

`bun run check:security` → `security-quality: PASS (16 changed files, 1 security scope(s))` at 666a69914; after the F1 fix: `security-quality: PASS (21 changed files, 1 security scope(s))`.
