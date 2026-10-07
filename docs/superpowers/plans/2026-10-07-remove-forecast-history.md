# Remove Forecast History Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: `executing-plans`. Execute inline in this session; no delegation is requested.

**Goal:** Remove Forecast History from the database, backend, shared contract, and frontend while preserving the independently approved stock allocation/BOM, RM recommendations, and sidebar improvements.

**Architecture:** Selectively restore History changes against `1927ba60`; retain unrelated changes from the same commits. Restore the preceding Forecast finalization/read behavior. Retain the already-applied historical migration and append a migration dropping only the three History tables; do not rewrite Prisma's migration ledger.

**Tech Stack:** Bun, Prisma/PostgreSQL, Hono, shared Zod, React/TanStack Start.

## Approved scope and execution context

- User explicitly authorized complete removal including stored History data, and required preserving stock allocation/BOM/sidebar changes.
- Base: `f939733d`; restore reference: `1927ba60`.
- Branch: `bugfix/remove-forecast-history`.
- Execution mode: `FULL EXECUTION` (user selected `1`).
- Executor: root, inline in the current workspace.
- Existing working tree was clean before this plan.
- Read-only database inspection: development `localhost:5432/flamboyan`, Redis 1; History migration applied, all three History tables empty. Test `localhost:5432/flamboyan_test`, Redis 2; History migration/tables absent.
- No production database connection has been inspected or authorized as a separate deployment.

## Preservation boundaries

Keep current content of these files, including their regression coverage:

- `apps/api/src/modules/application/forecast/internal/forecast.stock-allocation.utils.ts`
- `apps/api/src/modules/application/forecast/recipe/recipe-bom.utils.ts`
- `apps/api/src/test/forecast/forecast.mapper.test.ts`
- `apps/api/src/test/forecast/forecast.percentage.engine.test.ts`
- `apps/api/src/test/forecast/forecast.stock-allocation.test.ts`
- `apps/api/src/test/forecast/rm/rm-planning.read.test.ts`
- `apps/api/src/test/migration/purchase-database-contract.test.ts`
- `apps/api/src/test/migration/purchase-index-plans.test.ts`
- Allocation design/plan/review files introduced or updated alongside History.

Preserve selectively in mixed files:

- `apps/web/src/components/layout/sidebar.config.ts`: preserve dynamic `Rekomendasi` parent title; remove only History navigation/active-path registration.
- `apps/web/src/test/forecast/rm/components/columns.test.tsx`: preserve corrected `planningColumns` fixtures and Master RM separation regression; remove History-only read-only test/setup.
- `apps/web/src/test/layout/sidebar-nav.test.tsx`: preserve unrelated sidebar coverage.
- `apps/web/src/test/layout/sidebar.permissions.test.ts`: preserve the `Rekomendasi` title assertion when FG mode is active; remove only the archive-access case.
- `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts` and `rm-forecast.run.shared.ts`: preserve `supplier: { deleted_at: null }` in preferred-supplier lookups; remove only History integration.
- `CHANGELOG.md`: preserve allocation/RM/sidebar entries; replace History claims with removal entry.
- `packages/shared/src/forecast/rm/rm-forecast.schema.ts`: preserve canonical RM list response if required by restored consumers; remove History fields/imports.
- `apps/api/prisma/migrations/20261006140000_forecast_history/migration.sql`: preserve byte-for-byte as applied migration history.

## Task 1: Remove persistence models and add forward cleanup migration
**REQUIRED SKILL:** `backend-database`, `backend-testing`, `backend-type-safety`.
**Owner:** root.

- [ ] Inspect the three Prisma models and dependent relations; record non-History table baselines before applying DDL.
- [ ] Add a migration regression in `apps/api/src/test/migration/forecast-history-removal.test.ts`: initialize an isolated schema using the original History migration, insert archive/header/gate fixtures, apply removal, assert all three relations absent and existing Forecast/RMForecast tables and rows preserved. Run RED before creating the removal migration, then GREEN.
- [ ] Remove the three History models from `apps/api/prisma/schema.prisma` and History-only reset calls from `apps/api/src/test/setup.ts`.
- [ ] Create `apps/api/prisma/migrations/20261007120000_remove_forecast_history/migration.sql`:

```sql
BEGIN;
DROP TABLE IF EXISTS "forecast_archive_rows";
DROP TABLE IF EXISTS "forecast_archives";
DROP TABLE IF EXISTS "forecast_period_gates";
COMMIT;
```

- [ ] Preserve old migration; remove obsolete module migration test after replacing its lifecycle coverage.
- [ ] Validate explicit development/test targets, back up before database runners, generate Prisma client, and apply only validated pending migrations after inspecting their list. Do not run a database reset.

**Verification:** Prisma validate/generate; migration RED/GREEN on the test database; read-only relation and non-History row-count comparison after development cleanup. Root exclusively owns `flamboyan_test` / Redis 2 during runners and restores its backup after tests, then reapplies cleanup migration if needed.

## Task 2: Restore shared contract and backend Forecast behavior
**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`.
**Owner:** root.

- [ ] Delete `packages/shared/src/forecast/history/` and `apps/api/src/modules/application/forecast/history/`.
- [ ] Restore History-only changes in shared Forecast schemas, existing Forecast/RM services/controllers/routes and their internal readers/writers/reset/run/report helpers from `1927ba60`, observing preservation boundaries above.
- [ ] Restore existing behavior tests from the same ref; delete `apps/api/src/test/forecast/history/` after retaining meaningful existing finalized-period tests.
- [ ] Remove only History registration, context, capture, transaction gate, and report integration. Retain preexisting FINALIZED protections and independent allocation logic.

**Verification:** shared tests/typecheck; focused Forecast finalize/service/routes, stock allocation, recipe/BOM and RM planning tests against isolated test targets; API conventions/architecture/typecheck. Compare preserved files byte-for-byte with `f939733d`.

## Task 3: Remove frontend History and restore Forecast pages
**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`, `rbac-permissions`.
**Owner:** root.

- [ ] Delete `apps/web/src/features/forecast/history/`, `apps/web/src/features/forecast/lib/forecast-history-cache.ts`, and `apps/web/src/app/(application)/forecast/history.tsx`.
- [ ] Restore History-only changes to Forecast/FG Others/RM services, hooks, components, reports, route loader, router session hook, and generated route tree from `1927ba60`.
- [ ] Remove History-only sidebar item and tests; preserve unrelated sidebar behavior and RM layout/report/column corrections.
- [ ] Remove obsolete History tests; restore existing finalized-period behavior tests while retaining mixed-file regressions identified above.
- [ ] Remove obsolete History parity exception from `scripts/parity/allowlist.ts`.

**Verification:** focused Forecast/sidebar logic and existing component tests; web conventions/architecture/typecheck/build; search for remaining History imports/routes/model use. Browser verification only if separately requested under frontend-testing skill.

## Task 4: Documentation cleanup and final review
**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `verification-before-completion`.
**Owner:** root.

- [ ] Remove superseded History-only API docs/spec/plan/review files and restore mixed documentation to the retained behavior. Git retains the previous design history.
- [ ] Update changelog and write one concise removal/security evidence report under `docs/superpowers/reviews/`.
- [ ] Review removal of routes and History-only permission/cache wiring; existing Forecast permissions remain.
- [ ] Run affected package gates once the source stabilizes; record unavailable checks honestly and preserve prior valid evidence for unchanged scopes.
- [ ] Verify no History module/runtime references remain; allow only historical migration, cleanup migration/test, and this removal record.
- [ ] Verify development/test schema has no History tables and protected allocation/BOM/sidebar changes remain.

**Verification:** `git diff --check`, focused reference scan, preservation diff, package gates and security evidence. No commit/push/deployment is implied by local cleanup.

## Preparation evidence

- Shared Forecast baseline: `bun test src/forecast/` from `packages/shared` — 239 pass, 0 fail.
- Prior source review baseline: web History logic suite — 24 pass, 0 fail; no source changes since that run.
- Read-only database inspection confirmed empty History tables in development and no History tables in test; no database mutations performed.
- Root owns the exclusive `flamboyan_test` / Redis 2 test slot for this execution. No worker runners are dispatched.
