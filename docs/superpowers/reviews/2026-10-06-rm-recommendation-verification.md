# Forecast RM Recommendation — Verification Report

Plan: `docs/superpowers/plans/2026-10-06-rm-recommendation.md`
Spec: `docs/superpowers/specs/2026-10-06-rm-recommendation-design.md`
Branch: `feature/rm-recommendation` (base/PR target `main`).
Execution mode: `1 = FULL EXECUTION`.
Executor: OpenCode (database, shared contract, backend Tasks 1–7). Codex owns FE.

Base commit at execution start: `29bf32bd`.

## Task 0 — Baseline and execution setup

| Check | Command | Result |
| --- | --- | --- |
| Runtime | `bun --version` | `1.3.10` — **deviation** from pinned `bun@1.3.14` in root `package.json`. Baseline suites pass under 1.3.10; recorded, no install/lockfile change. |
| Working tree | `git status --short` | Clean at start. |
| Workflow | `bun run check:workflow` | PENDING (run in final gates). |
| API RM baseline | `NODE_ENV=test bun test --serial --timeout 60000 src/test/forecast/rm/` (from `apps/api`) | **131 pass / 0 fail**, 321 expect calls, 9 files. |
| Shared RM baseline | `bun test src/forecast/rm/` (from `packages/shared`) | **23 pass / 0 fail**, 69 expect calls. |
| Test DB | `postgresql://…@127.0.0.1:5432/flamboyan_test`, user from `apps/api/.env.test` | Live; `pg_isready` OK. |
| Test Redis | `REDIS_DB=1` | Live; `PONG`. |

Environment notes:

- `apps/api/.env.test` selects DB user `mikaeladityan` for `flamboyan_test`; the repo `test:setup` script example uses `Flamboyan`. The validated local test URL for this machine is the `.env.test` one and is passed explicitly to Prisma children.
- Migration tests run with the `MIGRATION_ONLY` preload (no shared DB/Redis reset). No existing migration test uses the Prisma client; all use isolated schemas via `pg`. The new override migration test follows that same isolated-schema harness (plan's Prisma-client snippet intent is preserved: uniqueness, defaults, and CHECK constraints verified against the migration SQL).
- Settings fixtures that affect mode (`ForecastSetting.fg_forecast_active`) must be set/restored explicitly per test, never assumed from a global default.

## Task 1 — Planning persistence and migration

| Step | Command | Result |
| --- | --- | --- |
| RED | `bun test src/test/migration/rm-recommendation.test.ts` | 0 pass / 1 fail — `ENOENT` migration.sql. |
| Schema | `bunx prisma validate` | valid. |
| Generate | `bunx prisma generate` | Prisma Client 7.9.1 generated. |
| Apply | `bunx prisma migrate deploy` (explicit `flamboyan_test` URL) | `20261006090000_rm_recommendation_planning` applied. |
| GREEN | `bun test src/test/migration/rm-recommendation.test.ts` | **7 pass / 0 fail**, 13 expect calls. |
| Regression | `NODE_ENV=test bun test --serial --timeout 60000 src/test/forecast/rm/` | **131 pass / 0 fail**. |
| Drift | `prisma migrate diff --from-config-datasource --to-schema` | No drift for `rm_need_overrides` / `hidden_at` / new indexes (pre-existing unrelated drift only). |

Delivered: `RMNeedOverride` model (unique `rm_id,month,year`; index `year,month`; cascade delete; CHECK month 1–12, year 2000–2100, quantity ≥ 0), `RMWorkOrder.hidden_at` + index `(year, month, hidden_at, rm_id)`, migration `20261006090000_rm_recommendation_planning`, and `resetDatabase()` clearing `rMNeedOverride`.

Database-gate commit: `67782d58` (lefthook pre-commit ran api `check`, web `check`+typecheck, parity: 0 error).

## Task 2 — Shared planning contract

Delivered in `packages/shared/src/forecast/rm/`:

- `rm-forecast.numeric.ts` — `Decimal18x2Schema` moved out of `rm-forecast.schema.ts` (breaks the would-be import cycle).
- `rm-planning.schema.ts` — `RmPlanningGroupSchema`, `RmPlanningVisibilitySchema`, `RmPlanningColumnSchema`, `RequestRmPlanningSchema`, `ParamRmPlanningSchema`, `QueryRmPlanningSchema`, `ResponseRmPlanningSchema` (each with its `*DTO`), plus `RmPlanningQueryFields` shared field map.
- `rm-forecast.schema.ts` — `QueryForecastRmSchema` now mixes in `RmPlanningQueryFields` (via a plain field map, **not** `.extend()`/`.merge()`, so the schema file stays base-only); `ResponseForecastRmSchema.planning` is optional.
- `rm-planning.schema.test.ts` + additions to `rm-forecast.schema.test.ts`.
- API `rm-forecast.schema.ts` re-exports the planning schema/DTO pair.

Contract design note: the plan's literal `.extend(QueryRmPlanningSchema.shape)` in the schema file would violate the backend-schema-dto Iron Law (no schema-derivative methods in a schema file). Replaced with a shared `RmPlanningQueryFields` map spread into both base schemas — same single source, no exported derivative. R005-compliant.

| Check | Command | Result |
| --- | --- | --- |
| Shared tests | `bun test src/forecast/rm/` | **40 pass / 0 fail** (was 23; +17 planning/back-compat). |
| Shared gate | `bun run check` (R005+R009+tsc) | 0 error, 0 warn. |
| API regression | `NODE_ENV=test bun test --serial --timeout 60000 src/test/forecast/rm/` | **131 pass / 0 fail**. |

Contract commit: `b5c751d5` (lefthook ran api build+check, web check+typecheck, shared check, parity: 0 error).

## Task 3 — Pure planning overlay and supplier resolver

`apps/api/src/modules/application/forecast/rm/internal/rm-planning.utils.ts`:

- `calculatePlanning(source, overrides, horizon, safety, stock, openPo)` → `{ effective, totalNeed, twoMonths, recommendation }` using `Prisma.Decimal`; override 0 wins, two-month comparison fixed at first two months, recommendation clamped at 0, safety added once.
- `resolvePlanningGroup(preferred)` → `FFO | FP_IMPORT | FP_LOCAL | null`; requires exactly one valid preferred supplier.

| Check | Command | Result |
| --- | --- | --- |
| RED | `NODE_ENV=test bun test --serial src/test/forecast/rm/rm-planning.utils.test.ts` | module missing. |
| GREEN | same | **9 pass / 0 fail**, 20 expect calls. |

## Task 4 — FG source projection and mode-safe reads

New: `internal/rm-planning.source.shared.ts` (`loadRmPlanningSource`), `internal/rm-planning.read.shared.ts` (`fetchPlanningOverrideMap`, `fetchPlanningFinalizedKeys`, `applyRmPlanning`). Modified `internal/rm-forecast.db.shared.ts` (FG projection + `rMNeedOverride` capabilities) and `internal/rm-forecast.read.shared.ts` (list/detail overlay, read window `max(horizon,2)`, detail no longer requires an RMForecast row in active mode).

Behavior: regular RM gets an optional `planning` object; active (`fg_forecast_active=true`) derives monthly/Safety from FG BOM via Recipes helpers; nonactive keeps the independent engine source. Top-level `total_need`, `effective_safety_stock`, `net_stock`, `available_stock`, `recommendation_quantity` align to effective planning values; active also overrides `monthly_data` source/effective. `is_others` keeps the untouched engine mapper.

Mode-isolation note: the existing open-PO read fixtures exercise the engine path, so `rm-forecast.read.shared.test.ts` now pins `fg_forecast_active=false` and restores the prior value (plan Task 4: "explicitly set mode in old engine fixtures").

| Check | Command | Result |
| --- | --- | --- |
| Source test | `NODE_ENV=test bun test --serial src/test/forecast/rm/rm-planning.source.test.ts` | **7 pass / 0 fail**. |
| Read test | `NODE_ENV=test bun test --serial src/test/forecast/rm/rm-planning.read.test.ts` | **5 pass / 0 fail**. |
| Full RM | `NODE_ENV=test bun test --serial --timeout 60000 src/test/forecast/rm/` | **152 pass / 0 fail**. |
| Typecheck | `NODE_OPTIONS=--max-old-space-size=4096 bun run typecheck` | clean (default heap OOMs). |

Acceptance #2 verified: FG `[100,100]` + opening stock `150` ⇒ pre-conversion `[0,50]` ⇒ material `[0,100]`; FG safety `9` ⇒ RM safety `18`; stock deducted once (top-level `net_stock`).

## Task 5 — Supplier/visibility scope and authoritative sorting

New: `internal/rm-planning.scope.shared.ts` (`fetchRmPlanningScope`, `fetchPlanningGroupMap`). `getForecastRm` now resolves the regular-RM page through one parameterized SQL scope (preferred-supplier CTE, work-order visibility CTE, search/group/visibility/status filters) *before* ordering/pagination; `is_others` keeps the legacy branches.

- Group classification: `COUNT(*) = 1` over valid (`is_preferred = true AND deleted_at IS NULL`) preferred suppliers; missing/invalid ⇒ NULL ⇒ All only.
- Visibility: `VISIBLE` = no WO or `hidden_at IS NULL`; `HIDDEN` = `hidden_at IS NOT NULL`; absent ⇒ ALL. Scoped by the selected period's `(year, month)`.
- Sorting: `code`, `need_produce`, default `updated_at`; stable `id` tie-breaker. Active `need_produce` resolves the FG-BOM anchor source in one batched `loadRmPlanningSource` call (constant query count, not per-row).
- The RM list response now carries the resolved `planning.group`/`supplier_priority_valid`.

DB reality note: a partial unique index `supplier_materials_one_preferred_per_rm` prevents persisting two preferred suppliers, so the "multiple preferred" invalid case is covered by the pure `resolvePlanningGroup` unit test; the integration fixture simulates the invalid case via a soft-deleted preferred supplier.

| Check | Command | Result |
| --- | --- | --- |
| Scope test | `NODE_ENV=test bun test --serial src/test/forecast/rm/rm-planning.scope.test.ts` | **5 pass / 0 fail**. |
| Full RM | `NODE_ENV=test bun test --serial --timeout 60000 src/test/forecast/rm/` | **157 pass / 0 fail**. |
| Typecheck | `NODE_OPTIONS=--max-old-space-size=4096 bun run typecheck` | clean. |
| EXPLAIN | `EXPLAIN SELECT rm_id, BOOL_OR(hidden_at IS NOT NULL) FROM rm_work_orders WHERE year=… AND month=… GROUP BY rm_id` | index `rm_work_orders_year_month_hidden_at_rm_id_idx` present; tiny table ⇒ Seq Scan (expected), query shape index-compatible. |

Acceptance #7/#9 (scope portion): groups exclusive, invalid never leaks, Dec hide does not hide Jan, totals reflect the full filtered set across pages.

## Task 6 — Planning mutations with finalized guard

New: `internal/rm-planning.mutation.shared.ts` (`setPlanningHorizon`, `savePlanningOverride`, `resetPlanningOverride`, `setPlanningVisibility`) + service facade in `rm-forecast.service.ts`. Added `isPrismaSerializationError` (P2034/P2028) to `lib/prisma-errors.ts` and `ForecastRmPlanningMutationDb` capability.

- Horizon: one transaction; locks selected regular RMs ordered by id; `createMany({ skipDuplicates })` + `updateMany` (no awaited upsert loop).
- Override/reset: RM row lock → RMForecast `FOR UPDATE` → FINALIZED guard, inside Serializable; P2002/P2034 → `ConflictError`. Reset is idempotent and deletes only the override.
- Visibility: locks selected Work Orders for the exact period, then `updateMany` sets only `hidden_at`/`updated_by`; missing WO untouched (no implicit WO).
- Missing/deleted RM or any Others RM fails the whole request; no partial writes.

| Check | Command | Result |
| --- | --- | --- |
| Mutation test | `NODE_ENV=test bun test --serial src/test/forecast/rm/rm-planning.mutation.test.ts` | **8 pass / 0 fail**. |
| Full RM | `NODE_ENV=test bun test --serial --timeout 60000 src/test/forecast/rm/` | **165 pass / 0 fail**, 416 expect calls. |
| Typecheck | `NODE_OPTIONS=--max-old-space-size=4096 bun run typecheck` | clean. |

Acceptance #5/#8/#9 (mutation portion): override zero distinct, reset restores, finalized writes fail, bulk horizon atomic (unknown RM → no partial writes), hide preserves quantity/status/approval, period-scoped hide.

## Task 7 — Routes, reports, backend review

New: `internal/rm-planning.report.shared.ts` (`getRmPlanningReport`, `buildRmPlanningTableCsv`, `DEFAULT_RM_PLANNING_COLUMNS`). Modified `rm-forecast.controller.ts` (5 planning handlers + report), `rm-forecast.route.ts` (5 static routes before `/:rm_slug`, explicit 400 validation, list/export/report query 400), `rm-forecast.service.ts` (`exportCsv` table branch + `planningReport`).

Contract endpoints added: `PATCH /planning/horizon`, `PUT /planning/override`, `DELETE /planning/override/:rm_slug`, `PATCH /planning/visibility`, `GET /planning/report`; `GET /export?export_mode=table&export_columns=…&selected_rm_slugs=…` CSV path; legacy `/export` unchanged.

| Check | Command | Result |
| --- | --- | --- |
| Route test | `NODE_ENV=test bun test --serial --timeout 60000 src/test/forecast/rm/rm-forecast.routes.test.ts` | **81 pass / 0 fail** (auth matrix + behavior incl. 400/404/409/401/403). |
| Report test | `NODE_ENV=test bun test --serial src/test/forecast/rm/rm-planning.report.test.ts` | **6 pass / 0 fail** (selection, stale 400, backend planning values, CSV order/expansion/injection/escaping). |
| Full RM | `NODE_ENV=test bun test --serial --timeout 60000 src/test/forecast/rm/` | **190 pass / 0 fail**, 456 expect calls. |
| Conventions | `bun run check` | 0 error, 0 warn. |
| Arch | `bun run check:arch` (ARCH_ONLY) | 21 pass / 0 fail. |
| Typecheck | `NODE_OPTIONS=--max-old-space-size=4096 bun run typecheck` | clean. |

Not automated (documented): the 50,000-row export cap path (requires >50k fixtures) — the guard is a plain `total > 50_000` check and fails before any partial report.

Security review: `docs/superpowers/reviews/2026-10-06-rm-recommendation-be-security-evidence.md` — PASS, no findings.

### Code review (backend-code-review fixed gate)

Findings: 0 critical, 1 suggestion, 2 nits.

- Suggestion (applied): `fetchRmPlanningScope` now SQL-paginates `code`/default/`need_produce` (non-active) with a `COUNT(*)` + `LIMIT/OFFSET`; only active `need_produce` keeps the batched global JS sort. Removed the in-memory full-set materialization for ordinary list requests.
- Nit 1 (applied): renamed the read window `windowPeriods` → `readPeriods`.
- Nit 2 (applied): merged duplicate schema imports in `rm-planning.report.shared.ts`.
- Re-verified: 190 RM tests pass, conventions 0 error, arch 21 pass, typecheck clean.

## Final BE gates (Tasks 1–7)

| Gate | Command | Result |
| --- | --- | --- |
| Full API suite | `NODE_ENV=test bun test --serial --timeout 60000 <all non-migration test dirs>` | **2714 pass / 0 fail**, 8100 expect calls, 205 files, exit 0. |
| Shared gate | `bun run gate` (from `packages/shared`) | conventions 0 error; tsc clean; **507 pass / 0 fail**. |
| RM integration | `NODE_ENV=test bun test --serial --timeout 60000 src/test/forecast/rm/` | **190 pass / 0 fail**, 456 expect calls, 15 files. |
| Migration | `bun test src/test/migration/rm-recommendation.test.ts` | 7 pass / 0 fail. |
| Conventions | `bun run check:conventions` | 0 error, 0 warn. |
| Architecture | `NODE_ENV=test ARCH_ONLY=1 bun test src/test/arch/` | 21 pass / 0 fail. |
| Typecheck | `NODE_OPTIONS=--max-old-space-size=4096 bun run typecheck` | clean. |
| Build | `NODE_OPTIONS=--max-old-space-size=4096 bun run build` | exit 0. |
| Workflow | `bun run check:workflow` | 0 error. |
| Parity | `bun run check:parity` | 0 error, 0 warn. |
| Security | `bun run check:security` | PASS, 0 findings. |
| Diff hygiene | `git diff --check` | clean. |

Scope boundary: this report covers the backend track (plan Tasks 1–7) only. Frontend (Tasks 8–11), integration (12), documentation (13), and whole-branch delivery (14) remain owned by their assigned executors; API endpoints/contracts are ready for the FE track against the fixed shared-contract commit `b5c751d5`.

Runner note: the repo `apps/api` `test` script uses `--path-ignore-patterns '**/migration/**'`, which is unsupported by the installed Bun `1.3.10` (pinned runtime is `1.3.14`). The full suite above was therefore run by passing all non-migration test directories explicitly; migration tests ran separately (`bun test src/test/migration/rm-recommendation.test.ts`, 7 pass).

## Deviations from the plan (recorded)

1. **Bun 1.3.10 vs pinned 1.3.14.** Baseline is green; proceeding under the installed runtime per `testing-policy.md` bounded execution. Revisit only if a version-specific failure appears.
2. **Migration test harness.** Implemented with the repository's isolated-schema `pg` harness rather than the plan's illustrative `prisma.rMNeedOverride` snippet, matching every existing `src/test/migration/*.test.ts`.
