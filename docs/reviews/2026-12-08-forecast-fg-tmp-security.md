# Security evidence — forecast-fg-tmp

Skill: backend-security-review, frontend-security-review
Scope: packages/shared/src/forecast (query flag), apps/api/src/modules/application/forecast/internal (read path, group order), apps/web/src/features/forecast (forecast-tmp-list, use.forecast-tmp), apps/web/src/app/(application)/forecast/tmp.tsx, sidebar; commits 422f1bdab, 4c9433166, 3c47cf04f
Findings: none
Remediation: not needed
Re-review: `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` after this file is committed.
Status: PASS

## Backend Security Review

Entry points reviewed: 4, all existing routes with their existing `requirePerm`.
- `GET /forecast` (list), `GET /forecast/export`, `POST /forecast/report/print`, `POST /forecast/report/csv`.
  The new optional `exclude_store_safety` flag is parsed by `zQueryBool` (list, export) and `z.boolean()` in the strict report query.

### Coverage
- A01 / API1 / API5: not found. No route, permission key, or scope changed. The flag reads the same rows the caller can already read.
- A05 Injection: not found. The Main Bottle filter is a static `Prisma.sql` fragment; no user value enters it.
- A08 Data integrity / S10–S14: not found. The flag changes only the read projection. Stored forecasts, Need Produce, and safety rows are not written (test asserts the stored rows).
- N+1 / resource limits: not found. No query per row added; the existing 50,000 row caps still apply (tests pass).
- A09 / A10: n/a: no log or error path changed.

## Frontend Security Review

- `/forecast/tmp` has `beforeLoad: requirePermission(forecast.read)`, the same as `/forecast/`. The backend `requirePerm` stays the authority.
- The sidebar item uses `perm: PERMISSIONS.forecast.read`.
- No Web Storage, no `innerHTML`, no new dependency, no `VITE_*` change. Requests go through `apiFetch` with the shared schema.
- Run, Finalize, and edit actions on the copy call the same guarded endpoints as Forecast FG.

## Phase 2 — Safety boost and Recommendation Sementara

Re-reviewed by backend-security-review and frontend-security-review on the phase 2 diff (Tasks 5–10).

- The flag is renamed to `temporary_view` (`zQueryBool` in the FG and RM list queries, `z.boolean()` in the strict report queries, and the RM detail `pick`).
- RM entry points use their existing guards: `GET /forecast/rm`, `GET /forecast/rm/export`, `GET /forecast/rm/:rm_slug`, `GET /forecast/rm/planning/report`, `POST /forecast/rm/report/print|csv` (`forecast:rm:read`). No route or permission key was added.
- A08 / S10–S14: not found. The boost (stored Safety Stock FC + `avg_forecast`) and the Toko and Gudang removal exist on read only. Tests assert that the stored `fg_safety_stocks` rows do not change.
- A05: not found. No SQL changed in phase 2. The role check is an in-memory set.
- N+1: not found. `avg_forecast` joins the existing `fGSafetyStock.findMany`; ranks come from the context that the request already loads.
- Frontend: `/forecast/rm-tmp` has `beforeLoad: requirePermission(forecastRm.read)`. The copy has no Finalize, Unfinalize, or sign-off. Writers that stay (work order, overrides, resets) call the same guarded endpoints, and `unitLocked` still reads the real sign-off stage.
