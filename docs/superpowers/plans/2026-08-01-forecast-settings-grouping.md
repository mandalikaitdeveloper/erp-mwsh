# Forecast Settings and FG Grouping Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended) or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the audited `/forecast/settings` configuration workspace for MODEL-safe global settings, explicit FG grouping, bootstrap suggestions, ACUAN/EDAR, annual growth, and immutable configuration history without changing Forecast Run.

**Architecture:** `packages/shared/src/forecast/settings/` is the only BE/FE wire-contract source. After the shared contract commit, backend and frontend proceed as independent tracks: backend owns Prisma transactions and Hono routes, while frontend owns SSR-safe services, query factories, hooks, and the responsive workspace. Explicit `ForecastGroup` aggregates are authoritative; bootstrap is a pure suggestion function followed by a transactional, race-safe confirmation.

**Tech Stack:** Bun, TypeScript, Zod, Prisma 7, PostgreSQL, Hono, Redis/BullMQ-compatible project infrastructure, TanStack Start/Query/Router, React 19, Shadcn/Tailwind, Bun test, RTL, ts-morph convention checks.

---

## Required Context

Read before implementation or plan execution:

- `AGENTS.md`
- `CLAUDE.md`
- `.claude/CLAUDE.md`
- `docs/superpowers/specs/2026-08-01-forecast-settings-grouping-design.md`
- `docs/conventions/sop-design-rules.md`
- `docs/conventions/frontend-sop-design-rules.md`
- `docs/conventions/architecture-tests.md`
- `docs/conventions/check-conventions.md`
- `docs/conventions/frontend-architecture-tests.md`
- `docs/conventions/frontend-check-conventions.md`
- Relevant skills listed under each task before editing that task's files.

The approved design spec is the behavioral source of truth. This plan is the implementation sequence and must not introduce fields, URLs, permissions, or behavior outside that spec.

## Worktree And Git Constraints

- Active branch must remain `feature/forecast-settings-implementation`.
- The repository has unrelated modified files and untracked agent files. Do not reset, checkout, stash, or stage them.
- Do not use `.kilo/plans/`; this plan is maintained at `docs/superpowers/plans/2026-08-01-forecast-settings-grouping.md`.
- Do not amend commit `3dc4812`; any correction is a new commit.
- Task 0 audits the already-created shared commit as transitional global-settings compatibility only. It must not declare speculative group/bootstrap/history contracts final or open the BE/FE fork before Database Task 1 and canonical Schema Task 2.
- Use Bun and the repository's `rtk` command prefix exactly as documented by `.claude/CLAUDE.md`.
- Do not change Forecast calculation, `Forecast` result rows, `FGSafetyStock`, run routes, queue workers, or percentage calculation behavior.
- `ForecastSetting.forecast_method` has enum values `MODEL | PERCENTAGE`, but this release accepts only `MODEL` in mutation input. `PERCENTAGE` remains visible-but-disabled in the UI.
- EDAR remains `distribution_percentage`; ACUAN is nullable `reference_distribution_percentage`. Inventory FG create, update, and import continue writing `%EDAR` and `%SAFETY` under `inventory:fg:write`; Forecast Settings is an additional EDAR writer gated by `forecast:edar-manage`.
- Every backend route has explicit `requirePerm`; every mutation logs activity; every cross-table mutation and history write uses one transaction.
- Backend settings uses only the canonical feature-root files `settings.schema.ts`, `settings.service.ts`, `settings.controller.ts`, `settings.route.ts`, `settings.bootstrap.engine.ts`, and `settings.diagnostics.engine.ts`; no `internal/` directory, repository layer, or split internal service units are permitted.
- No `any`, lazy `unknown`, unsafe casts, raw `c.json`, static service classes, repository layer, or unsafe SQL.

## Fork Point And Parallel Tracks

Task 2A is the effective BE/FE contract fork point. Task 2's committed contract is superseded until the `0..200` correction is committed.

```text
Task 1 Prisma model committed
        │
        └── Task 2 shared contracts committed
                 │
                 └── Task 2A percentage bounds correction committed (fork point)
                 ├── Backend track: Tasks 3–8
                 └── Frontend track: Tasks 9–12
```

Task 1 (Prisma data model) runs first to lock relational structure, nullable/default semantics, and indexes. Task 2 defines the shared contracts, and blocking Task 2A corrects their percentage bounds to `0..200`. Frontend does not wait for backend services, controllers, or routes, but neither backend nor frontend Tasks 3–12 may start from the superseded Task 2 contract alone. After Task 2A, backend tasks remain sequential inside the backend track: database → schema → service → controller/routes → tests/security/docs. Frontend tasks remain sequential inside the frontend track: service → query/hooks → UI → route/cutover.

## Final Verification Commands

Run only after all implementation tasks and review fixes:

```bash
rtk test bun run check
rtk test bun run gate
rtk git status --short --branch
rtk git diff origin/main...HEAD --stat
rtk git log --oneline origin/main..HEAD
```

Expected: repository checks and gate pass; the final status shows only intentional feature changes plus pre-existing unrelated worktree changes; no unrelated file is staged.

---

### Task 0: Audit And Quarantine The Existing Shared Commit

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `frontend-type-safety`, `rbac-permissions`, `backend-code-review`

**Files:**
- Read: `3dc4812` and all files changed by that commit.
- Modify only if confirmed by review: `packages/shared/src/enums.ts`, `packages/shared/src/index.ts`, `packages/shared/src/rbac/permissions.ts`, `packages/shared/src/rbac/permissions.test.ts`, `packages/shared/src/forecast/settings/*.ts`.
- Test: `packages/shared/src/forecast/settings/settings.schema.test.ts`, `packages/shared/src/rbac/permissions.test.ts`.

- [x] **Step 1: Record current state without touching unrelated changes.**

Run:

```bash
rtk git status --short --branch
rtk git show --stat --oneline 3dc4812
rtk git show --format=fuller --name-only 3dc4812
```

Expected: branch `feature/forecast-settings-implementation`; unrelated changes remain visible and untouched; only the committed shared files are candidates for this audit.

- [x] **Step 2: Classify transitional versus speculative contracts.**

For each file under `packages/shared/src/forecast/settings/`, verify:

```text
Request<F>Schema + Request<F>DTO uses z.input
Response<F>Schema + Response<F>DTO uses z.infer
Query<F>Schema + Query<F>DTO uses z.input
Param<F>Schema + Param<F>DTO uses z.input when a route param exists
No RequestCreate*, RequestUpdate*, ResponseList*, or local FE mirror exports
```

Verify the already-consumed global Request/Response pair follows these rules and preserves the current public GET/PUT migration. Mark group/bootstrap/percentage/history contracts as provisional: do not let frontend/backend implementation consume them until Task 1 generates the model and Task 2 replaces/finalizes them. Move any derived action composition to consumers. Do not delete the legacy Forecast facade until all consumers migrate in Task 13.

- [x] **Step 3: Lock only current global-settings compatibility.**

The focused tests must assert:

```ts
expect(RequestForecastSettingSchema.safeParse({
  forecast_method: "MODEL",
  use_lead_time: true,
  sales_history_months: 1,
  safety_window_months: 12,
}).success).toBe(true);
expect(RequestForecastSettingSchema.safeParse({
  forecast_method: "PERCENTAGE",
  use_lead_time: true,
  sales_history_months: 3,
  safety_window_months: 4,
}).success).toBe(false);
```

Also preserve the new permission registry keys. Full ACUAN/EDAR/growth/group/bootstrap/history tests belong to Task 2 after Prisma semantics are generated; Task 0 must not bless provisional schemas merely because they compile.

- [x] **Step 4: Run the red/green focused contract checks.**

Run:

```bash
rtk test bun test packages/shared/src/forecast/settings/settings.schema.test.ts packages/shared/src/rbac/permissions.test.ts
rtk tsc --noEmit
```

Expected: current global compatibility and permission tests pass and shared TypeScript has no errors. This is not the BE/FE fork gate.

- [x] **Step 5: Commit corrections separately.**

Stage only the reviewed shared/RBAC files:

```bash
rtk git add packages/shared/src/enums.ts packages/shared/src/index.ts packages/shared/src/rbac/permissions.ts packages/shared/src/rbac/permissions.test.ts packages/shared/src/forecast/settings
rtk git commit -m "fix(forecast): preserve settings contract compatibility"
```

If no correction is needed, do not create an empty commit; record the audit result in the execution handoff.

### Task 1: Forecast Settings Database Model And Migration

**Completed:** `688b8a9 feat(forecast): add settings grouping data model`

**REQUIRED SKILL:** `backend-database`, `backend-type-safety`, `backend-testing`

**Files:**
- Modify: `apps/api/prisma/schema.prisma`.
- Create: one migration under `apps/api/prisma/migrations/` generated by Prisma.
- Create: `apps/api/src/test/forecast/settings/settings.migration.test.ts`.

- [x] **Step 1: Choose an honest migration verification mode.**

If the repository has a pre-target-migration harness, apply prior migrations to a temporary test database, seed existing `FinishGoodForecastParam`/`ForecastSetting`, apply the target migration, then assert EDAR/safety/z-value/lead-time survive, new ACUAN/group fields are null, and singleton defaults are MODEL/3/4. If no such harness exists, name the test `settings.schema-compatibility.test.ts`, verify defaults/nullability against the migrated real test DB, and inspect generated migration SQL for additive-only operations; do not call it a preservation test.

- [x] **Step 2: Add the Prisma enums and models.**

Add `ForecastMethod`, `ForecastRole`, `ForecastHistoryEntity`, and `ForecastHistoryAction` with the exact spec/shared values. Use the project's `@@map("snake_case")` convention for every new model and field-level `@db.Decimal` / `@db.VarChar` / `@db.SmallInt` annotations to match existing precision patterns.

**`ForecastSetting`** — extend existing singleton with:
- `forecast_method ForecastMethod @default(MODEL)`
- `sales_history_months Int @default(3)`
- `safety_window_months Int @default(4)`
- Retain `use_lead_time`, `updated_by`, `updated_at`
- `@@map("forecast_settings")` already exists.

**`ForecastGroup`** — new model:
- `id String @id @default(uuid())`
- `name String @db.VarChar(100)`
- `name_key String @unique @db.VarChar(100)` — normalized, case-insensitive group key
- `is_others Boolean @default(false)`
- `version Int @default(1)` — optimistic concurrency
- `created_by String? @db.VarChar(100)`, `updated_by String? @db.VarChar(100)`
- `created_at DateTime @default(now())`, `updated_at DateTime @updatedAt`
- Relation: `members FinishGoodForecastParam[]`
- `@@map("forecast_groups")`

**`ForecastPercentage`** — new model, one record per `(year, month)`:
- `id Int @id @default(autoincrement())`
- `year Int @db.SmallInt`
- `month Int @db.SmallInt`
- `value Decimal @db.Decimal(7, 2)` — percentage points, `0` is valid
- `updated_by String? @db.VarChar(100)`
- `created_at DateTime @default(now())`, `updated_at DateTime @updatedAt`
- `@@unique([year, month])`
- `@@map("forecast_percentages")`

**`ForecastConfigHistory`** — new immutable model:
- `id Int @id @default(autoincrement())`
- `entity_type ForecastHistoryEntity` — value-matched to shared
- `entity_id String? @db.VarChar(36)` — nullable UUID
- `action ForecastHistoryAction` — value-matched to shared
- `before Json?` — nullable validated JSON snapshot
- `after Json?` — nullable validated JSON snapshot
- `group_id String? @db.VarChar(36)` — denormalized for efficient group filtering
- `actor_email String @db.VarChar(100)`
- `reason String? @db.VarChar(500)`
- `created_at DateTime @default(now())`
- `@@map("forecast_config_histories")`

**`FinishGoodForecastParam`** — extend existing model with:
- `reference_distribution_percentage Decimal? @db.Decimal(5, 2)` — ACUAN; `null` = uninitialized, `0` = intentional
- `forecast_group_id String? @db.VarChar(36)`
- `forecast_role ForecastRole?` — nullable enum
- `mirror_source_fg_id String? @db.VarChar(36)` — self-relation FK
- Relation to `ForecastGroup` with `onDelete: SetNull` (deleting group clears group_id, role, and mirror_source_fg_id must be cleared manually in service)
- Named self-relation `ForecastParamMirror`: `fg FinishGood @relation(...)` + `mirror_source FinishGoodForecastParam? @relation("ForecastParamMirror", fields: [mirror_source_fg_id], references: [fg_id], onDelete: SetNull)` + `mirror_targets FinishGoodForecastParam[] @relation("ForecastParamMirror")`
- Group relation: `forecast_group ForecastGroup? @relation(fields: [forecast_group_id], references: [id], onDelete: SetNull)`

- [x] **Step 3: Add every query-supporting index.**

Refer to the spec endpoint query patterns and add:

| Model | Index | Purpose |
|---|---|---|
| `ForecastGroup` | `@unique` on `name_key` | Normalized-name lookup (implicit from `@unique`) |
| `ForecastGroup` | `@@index([is_others, updated_at])` | `is_others` filtering + recent-first ordering |
| `FinishGoodForecastParam` | `@@index([forecast_group_id])` | Group member list (FK) |
| `FinishGoodForecastParam` | `@@index([forecast_role])` | Role-based filtering |
| `FinishGoodForecastParam` | `@@index([mirror_source_fg_id])` | Mirror source lookup (self-FK) |
| `FinishGoodForecastParam` | `@@index([forecast_group_id, forecast_role])` | Composite for group member + readiness queries |
| `ForecastPercentage` | `@@unique([year, month])` already covers year filtering; add `@@index([year, month])` if query plan needs it |
| `ForecastConfigHistory` | `@@index([created_at])` | Time-ordered pagination |
| `ForecastConfigHistory` | `@@index([entity_type, created_at])` | Entity-filtered time ordering |
| `ForecastConfigHistory` | `@@index([group_id, created_at])` | Group-filtered history |
| `ForecastConfigHistory` | `@@index([actor_email, created_at])` | Actor-filtered history |

**No new GIN trigram index needed.** `FinishGood` already has `finish_goods_name_trgm` and `finish_goods_code_trgm` indexes from prior migrations — the `fg-options` search endpoint (`/forecast/settings/fg-options`) reuses those existing indexes. Do not add indexes without a query consumer.

- [x] **Step 4: Generate and validate the migration.**

From `apps/api` run:

```bash
rtk prisma migrate dev --name forecast_settings_grouping
rtk prisma generate
rtk prisma validate
rtk test bun test src/test/forecast/settings/settings.migration.test.ts
# or settings.schema-compatibility.test.ts when no pre/post harness exists
```

Expected: migration succeeds and generated client validates. A true harness proves pre-existing rows survive; compatibility mode proves defaults/nullability plus additive SQL and explicitly records that limitation. Existing Forecast rows are never rewritten into groups.

- [x] **Step 5: Commit database changes only.**

```bash
rtk git add apps/api/prisma apps/api/src/test/forecast/settings/settings.migration.test.ts
rtk git commit -m "feat(forecast): add settings grouping data model"
```

---

### Task 2: Canonical Shared Contracts And Permission Registry (Fork Point)

**Completed:** `b34a767 feat(forecast): finalize settings contracts and permissions`. Fork gate reverified with 17 focused tests passing and zero TypeScript errors.

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `frontend-type-safety`, `rbac-permissions`

**Files:**
- Modify: `packages/shared/src/enums.ts`, `packages/shared/src/rbac/permissions.ts`, `packages/shared/src/index.ts`.
- Create/modify: `packages/shared/src/forecast/settings/settings.schema.ts`.
- Create/modify: `packages/shared/src/forecast/settings/group.schema.ts`.
- Create: `packages/shared/src/forecast/settings/fg-option.schema.ts`.
- Create: `packages/shared/src/forecast/settings/bootstrap.schema.ts`.
- Create/modify: `packages/shared/src/forecast/settings/percentage.schema.ts`.
- Create/modify: `packages/shared/src/forecast/settings/history.schema.ts`.
- Create/modify: `packages/shared/src/forecast/settings/index.ts`.
- Test: `packages/shared/src/forecast/settings/settings.schema.test.ts`, `packages/shared/src/rbac/permissions.test.ts`.

- [x] **Step 1: Define canonical enums in `@erp/shared`.**

Export value-matched arrays and schemas for:

```ts
FORECAST_METHOD = ["MODEL", "PERCENTAGE"]
FORECAST_ROLE = ["ANCHOR", "MIRROR", "FULL_ATOM", "INDEPENDENT"]
FORECAST_DIAGNOSTIC_CODE = [
  "MISSING_ROLE", "MISSING_MIRROR_SOURCE", "INVALID_MIRROR_SOURCE", "NO_ANCHOR",
  "EDAR_TOTAL_NOT_100", "ACUAN_TOTAL_NOT_100", "FG_NOT_ELIGIBLE", "AMBIGUOUS_SUGGESTION",
]
FORECAST_DIAGNOSTIC_SEVERITY = ["WARNING"]
FORECAST_HISTORY_ENTITY = ["SETTINGS", "GROUP", "PERCENTAGE", "BOOTSTRAP"]
FORECAST_HISTORY_ACTION = ["CREATE", "UPDATE", "DELETE", "CONFIRM"]
```

Use the existing enum naming style in `packages/shared/src/enums.ts`; do not import Prisma into shared.

- [x] **Step 2: Define only the canonical pairs used by each route.**

`settings.schema.ts` exposes Request + Response only. The request accepts only `forecast_method: "MODEL"`, while the response accepts both enum values. Windows are integer `1..12`; global settings has no dead Query or Param pair.

`group.schema.ts` exposes Request + detail Response + summary Response + Query + Param. Request member identity is `fg_slug`; detail response members add nullable `fg_code`, `fg_name`, and `is_forecast_eligible`. ACUAN is `number | null`, EDAR is `number`, both bounded `0..200`; diagnostics use stable enum codes and `WARNING` severity with optional `fg_slug`/`field`. Group and param IDs use `z.guid()`. Group summary contains id/name/is_others/version/member_count/warning_count/totals/updated_at and does not contain members. Reference generated Prisma types for nullable/default semantics without importing Prisma into shared. Do not export create/update derivatives.

`fg-option.schema.ts` exposes Query + Response. Query normalizes whitespace-only search to absent and defaults page/take to `1/25` with maximum `100`; response exposes `fg_slug`, nullable `fg_code`, `fg_name`, and eligible `FGStatusEnumSchema`.

`bootstrap.schema.ts` exposes preview Request + preview Response plus `RequestForecastBootstrapCandidateSchema`/DTO as the reusable non-persisted candidate base used by BE and FE. Candidates never include persisted ID/version/timestamps. Preview search normalizes whitespace-only to absent. Confirm response is `{ groups: ResponseForecastGroupDTO[], diagnostics: ResponseForecastDiagnosticDTO[] }`; the route composes confirm inline with `z.object({ groups: z.array(RequestForecastBootstrapCandidateSchema).min(1), reason: z.string().trim().max(500).optional() })`, and the service takes `{ groups: RequestForecastBootstrapCandidateDTO[]; reason?: string }` inline.

`percentage.schema.ts` must expose the response slot pair and the base request pair. Request values are `{ month: 1..12, value: number | null }`; duplicate months are rejected with `superRefine`; null means delete/missing and zero remains valid.

`history.schema.ts` exposes Response + Query and typed discriminated snapshots for `SETTINGS`, `GROUP`, `PERCENTAGE`, and `BOOTSTRAP`; member state is nested in GROUP and no MEMBER entity is exported. Bootstrap snapshots wrap ordered groups in an object/array-capable typed variant rather than `z.record`. Query has entity/action/UUID group/actor/date-range/page/take and no ambiguous search field. Dates are `YYYY-MM-DD` UTC, reject start after end, and use inclusive calendar-day semantics in service.

- [x] **Step 3: Compose action payloads only at consumers.**

At route/service consumers use runtime and type composition:

```ts
RequestForecastGroupSchema.omit({ version: true })
RequestForecastGroupSchema.required({ version: true })

data: Omit<RequestForecastGroupDTO, "version">
data: RequestForecastGroupDTO & Required<Pick<RequestForecastGroupDTO, "version">>
```

Do not export these as shared `RequestCreate*` or `RequestUpdate*` schemas/types.

- [x] **Step 4: Register permissions and exports.**

Add `PERMISSIONS.forecast.acuanManage = "forecast:acuan-manage"` and `PERMISSIONS.forecast.edarManage = "forecast:edar-manage"`. Preserve every existing permission test and export settings contracts through the package entrypoint and direct subpaths.

- [x] **Step 5: Run shared convention and contract checks.**

Run:

```bash
rtk test bun test packages/shared/src/forecast/settings/settings.schema.test.ts packages/shared/src/rbac/permissions.test.ts
rtk tsc --noEmit
```

Expected: focused tests cover every endpoint contract including create/update runtime variants, FG options, non-persisted bootstrap candidates/confirm, typed snapshots, diagnostic optional fields, UUIDs, date ordering, pagination, and permissions; existing permission tests remain intact and TypeScript has no errors. R005 currently scans backend module schema files, so this shared contract matrix is a blocking manual/focused-test gate rather than relying on R005 alone.

- [x] **Step 6: Commit the BE/FE fork point.**

```bash
rtk git add packages/shared/src
rtk git commit -m "feat(forecast): define settings contracts"
```

Do not dispatch backend Tasks 3–8 or frontend Tasks 9–12 yet. Task 2A below is a blocking correction to the committed shared contract. Neither track may add a local wire-schema mirror.

### Task 2A: Correct Percentage Bounds Before Backend Execution

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `frontend-type-safety`, `backend-testing`

**Blocking correction:** Task 2's committed `0..100` contract is superseded by the approved `0..200` range. Tasks 3–12 must consume the corrected shared contract commit, not `b34a767` alone.

**Files:**
- Modify: `packages/shared/src/forecast/settings/group.schema.ts`.
- Modify: `packages/shared/src/forecast/settings/history.schema.ts`.
- Modify: `packages/shared/src/inventory/fg/fg.schema.ts`.
- Modify: `packages/shared/src/inventory/fg/import/import.schema.ts`.
- Test: `packages/shared/src/forecast/settings/settings.schema.test.ts`.
- Test: `packages/shared/src/inventory/fg/fg.schema.test.ts`.

- [x] **Step 1: Write failing boundary tests.**

Assert that Forecast Settings ACUAN/EDAR and Inventory FG CRUD/import EDAR/SAFETY accept `0`, `100`, `125`, and `200`, while rejecting `-0.01` and `200.01`. Parse typed GROUP/BOOTSTRAP history snapshots containing `200` to prove audit serialization uses the same range.

- [x] **Step 2: Verify RED against the committed contract.**

```bash
rtk test bun test packages/shared/src/forecast/settings/settings.schema.test.ts packages/shared/src/inventory/fg/fg.schema.test.ts
```

Expected: tests using `125` or `200` fail because the current schemas still cap percentage fields at `100`.

- [x] **Step 3: Raise only percentage bounds to `200`.**

Change the `.max(100)` constraints for `reference_distribution_percentage`, `distribution_percentage`, and Inventory FG `safety_percentage` to `.max(200)` in the listed shared schemas. Do not alter search/name/pagination fields whose `max(100)` is a length or page-size bound. Preserve ACUAN nullable semantics and CRUD/import null/default behavior.

- [x] **Step 4: Run the corrected fork gate.**

```bash
rtk test bun test packages/shared/src/forecast/settings/settings.schema.test.ts packages/shared/src/inventory/fg/fg.schema.test.ts packages/shared/src/rbac/permissions.test.ts
rtk tsc --noEmit
```

Expected: all focused contract tests pass and TypeScript reports zero errors.

- [x] **Step 5: Commit the corrected shared fork point.**

```bash
rtk git add packages/shared/src/forecast/settings packages/shared/src/inventory/fg packages/shared/src/rbac/permissions.test.ts
rtk git commit -m "fix(forecast): expand percentage configuration bounds"
```

---

## Backend Track

### Task 3: Preserve Inventory FG EDAR And SAFETY Writes

**REQUIRED SKILL:** `backend-schema-dto`, `backend-service`, `backend-import-pipeline`, `backend-testing`, `backend-type-safety`, `rbac-permissions`

**Files:**
- Verify: `packages/shared/src/inventory/fg/fg.schema.ts` and `packages/shared/src/inventory/fg/import/import.schema.ts`.
- Verify: `apps/api/src/modules/application/inventory/fg/fg.service.ts`.
- Verify: `apps/api/src/modules/application/inventory/fg/import/import.service.ts`.
- Verify: `apps/api/src/modules/application/inventory/fg/import/queue/import.worker.ts`.
- Verify: `apps/api/src/modules/application/inventory/fg/import/bulk/bulk.upsert.ts`.
- Test: `packages/shared/src/inventory/fg/fg.schema.test.ts` and existing Inventory FG service/import tests.

- [x] **Step 1: Add regression tests for the retained write contract.**

Assert that `RequestFGSchema` accepts `distribution_percentage` and `safety_percentage` in `0..200`; create persists submitted EDAR and SAFETY; partial update changes only fields explicitly supplied; omitted/`undefined` fields retain their stored values; explicit `null` resets only that field to `0`; and the response still exposes both values.

- [x] **Step 2: Add import regression coverage.**

Assert that `FGImportRowSchema` accepts `DISTRIBUTION` and `SAFETY` in `0..200`, preview maps both into the cached row, import create persists both submitted values, and mode `update` overwrites both existing values. Lock the existing import behavior explicitly: a missing/blank percentage defaults to `0`, including mode `update`. Keep CSV/export/sheet headers round-trip compatible.

- [x] **Step 3: Verify authorization boundaries.**

Inventory FG CRUD and import remain gated by `inventory:fg:write`; they do not require `forecast:edar-manage`. Forecast Settings changes to EDAR still require `forecast:edar-manage`. Treat both as intentional authorized writers, not as a bypass. Add route tests proving an Inventory FG writer can submit EDAR and SAFETY while a token without `inventory:fg:write` receives `403` with no persisted change.

- [x] **Step 4: Run Inventory FG tests and typecheck.**

```bash
rtk test bun test src/test/inventory/fg
rtk tsc --noEmit
```

Expected: CRUD and import tests prove both EDAR and SAFETY remain writable; response/export/sheet compatibility remains green; TypeScript has no errors.

- [x] **Step 5: Commit the compatibility lock.**

```bash
rtk git add packages/shared/src/inventory/fg apps/api/src/test/inventory/fg
rtk git commit -m "test(forecast): preserve inventory fg percentage writes"
```

### Task 4: Pure Bootstrap Suggestion And Diagnostics

**Completed:** `a71047b feat(forecast): add grouping suggestion engine`; focused pure tests, TypeScript, conventions, and architecture checks pass.

**REQUIRED SKILL:** `backend-testing`, `backend-type-safety`, `test-driven-development`

**Files:**
- Create: `apps/api/src/modules/application/forecast/settings/settings.bootstrap.engine.ts`.
- Create: `apps/api/src/modules/application/forecast/settings/settings.diagnostics.engine.ts`.
- Test: `apps/api/src/test/forecast/settings/settings.bootstrap.test.ts`, `settings.diagnostics.test.ts`.

- [x] **Step 1: Write table-driven pure tests.**

Cover uppercase trimmed names, one leading `HAMPERS` removal, grouping by normalized name only, others slugs, atomizer, EDP/Parfum anchor sizes `100/110/120`, size `2` mirrors, deterministic source priority `100 → 110 → 120 → lowest FG code`, independent fallback, ambiguity warnings, existing ACUAN preservation, null-ACUAN suggestion from active EDAR, `0`/`125`/`200` percentage values, totals, missing role/source, inactive FG, and mirror cycles.

- [x] **Step 2: Implement typed pure inputs and outputs.**

`settings.bootstrap.engine.ts` defines its minimal classification metadata as a non-exported type and returns `ResponseForecastBootstrapDTO`. `settings.diagnostics.engine.ts` accepts shared group/member DTO-compatible state and returns `ResponseForecastDiagnosticDTO[]`. Both import role, candidate, and diagnostic types from `@erp/shared`, perform no Prisma calls, and do not receive `fg_id`, deleted state, status, or persisted membership state. Both files live directly in the feature root. The `.engine.ts` suffix is required by architecture rule N1.

- [x] **Step 3: Run pure tests and typecheck.**

```bash
rtk test bun test src/test/forecast/settings/settings.bootstrap.test.ts src/test/forecast/settings/settings.diagnostics.test.ts
rtk tsc --noEmit
```

Expected: all pure tests pass with no database dependency.

- [x] **Step 4: Commit pure grouping logic.**

```bash
rtk git add apps/api/src/modules/application/forecast/settings apps/api/src/test/forecast/settings
rtk git commit -m "feat(forecast): add grouping suggestion engine"
```

### Task 5: Backend Settings Services And Transactions

**REQUIRED SKILL:** `backend-schema-dto`, `backend-service`, `backend-testing`, `backend-type-safety`, `rbac-permissions`, `test-driven-development`

**Files:**
- Create: `apps/api/src/modules/application/forecast/settings/settings.schema.ts` as a shared re-export only.
- Create: `apps/api/src/modules/application/forecast/settings/settings.service.ts`.
- Modify: `apps/api/src/modules/application/forecast/settings/settings.service.ts` for global settings, groups, percentages, history, bootstrap confirmation, and typed DB helpers kept in the same service file unless a canonical `.shared.ts` helper is proven necessary.
- Test: service tests under `apps/api/src/test/forecast/settings/`.

- [x] **Step 1: Write failing real-database service tests.**

Use real PostgreSQL, unique fixture prefixes, and scoped cleanup; never mock `config/prisma`. Cover singleton persisted defaults/full-field update/first-write race, group summary list/detail/create/update/delete, normalized-name collision, expected-version conflict, duplicate membership race, mirror self/cross-group/cycle errors, warning-only incomplete setup, first grouping copies active EDAR into only null ACUAN, existing ACUAN including `0` survives delete/regroup/bootstrap, settings-only first grouping with null ACUAN fails atomically, settings+ACUAN succeeds, deletion retention of EDAR/ACUAN/safety/z-value/lead-time, no-write bootstrap preview, batched candidate confirmation, stale confirmation, growth zero/null/no-op/rollback, immutable typed history, UTC date filtering, and pagination.

- [x] **Step 2: Define functional public service exports.**

Export functional functions with explicit DTO return types:

```text
getGlobalSettings
updateGlobalSettings
listGroups
getGroup
createGroup
updateGroup
deleteGroup
listFgOptions
previewBootstrap
confirmBootstrap
getPercentages
updatePercentages
listHistory
```

Only `settings.service.ts` imports the Prisma singleton and contains database/business orchestration. It may define non-exported metadata and generated Prisma payload types locally. Use `settings.shared.ts` only if a database-only type is genuinely reused by more than one canonical service consumer; never duplicate a wire DTO. Pure bootstrap/diagnostics engines, schema, controller, and route never query DB.

Use these exact inline signature rules:

```ts
createGroup(
  data: Omit<RequestForecastGroupDTO, "version">,
  permissions: ForecastSettingsPermissions,
  actorEmail: string,
): Promise<ResponseForecastGroupDTO>

updateGroup(
  id: string,
  data: RequestForecastGroupDTO & Required<Pick<RequestForecastGroupDTO, "version">>,
  permissions: ForecastSettingsPermissions,
  actorEmail: string,
): Promise<ResponseForecastGroupDTO>
```

`ForecastSettingsPermissions` is a concrete internal type with `canManageStructure`, `canManageAcuan`, and `canManageEdar`. `settings.service.ts` owns the Prisma singleton; injected internal service units may query typed DB/transaction clients because they remain in the service layer. Pure bootstrap/diagnostics, schema, controller, and route files never query DB.

- [x] **Step 3: Implement aggregate authorization from persisted diffs.**

Compare stored and submitted group/member fields before writing. On create/confirm compare ACUAN/EDAR to each member's existing `FinishGoodForecastParam`, not synthetic null/zero. Resolve effective ACUAN as `existing reference_distribution_percentage ?? existing distribution_percentage` before authorization and persistence. The automatic null-to-EDAR copy is an ACUAN write and requires `forecast:acuan-manage`; without it, reject the entire create/confirm before mutation. Preserve every non-null existing ACUAN, including `0`, unless an authorized explicit ACUAN edit changes it. Structure, role, mirror, membership, name, and `is_others` require `forecast:settings`; later ACUAN changes require `forecast:acuan-manage`; EDAR changes require `forecast:edar-manage`. Reject mixed unauthorized payloads wholly with `ForbiddenError` before mutation; never silently strip fields.

- [x] **Step 4: Implement transactions and race handling.**

Use one transaction for domain writes and `ForecastConfigHistory`; controller ActivityLog remains outside and after service success. Aggregate update ordering is fixed: load aggregate + all submitted FG params in transaction; validate version/eligibility/membership/mirrors; resolve null ACUAN from active EDAR; compute permission diff including that automatic write; execute version-guarded group `updateMany` and require `count === 1`; detach removed members; conditionally attach submitted members only where `forecast_group_id` is null or already this group and require the expected count; update remaining member fields; re-read; diagnose; append exactly one typed history row; commit. Preview performs no writes and only suggests EDAR as ACUAN for null values. Bootstrap confirm collects all slugs, performs one relation-aware query, validates with maps, and never awaits Prisma inside a candidate/member loop.

Map errors by operation/constraint: normalized `name_key` P2002 → 400; conditional member-attachment count mismatch → 409; failed version guard/stale bootstrap → 409; disappeared requested resource/P2025 → 404; singleton first-write preserves complete-request retry; percentage `(year,month)` races leave one row and final complete value. Do not apply one generic status to every P2002.

- [x] **Step 5: Implement growth and audit semantics.**

Return exactly 12 ordered slots from GET and PUT. `value: 0` is stored and returned as zero; `value: null` deletes a row. Equal values produce no domain history. History has no update/delete export/API, validates the discriminated snapshot before persistence/serialization, stores optional reason without fabrication, and orders `(created_at DESC, id DESC)`. Groups order `(updated_at DESC, id DESC)`, FG options use deterministic code-null-last then slug order, and percentages order month ascending.

`listGroups`, `listFgOptions`, and `listHistory` use `GetPagination` and return `{ items, total, page, take, query }`. Global update persists method/lead-time/history-window/safety-window and writes one domain history row atomically; tests perform a separate GET and DB read to prevent hardcoded defaults from passing.

- [x] **Step 6: Run service tests and static gates.**

```bash
rtk test bun test src/test/forecast/settings
rtk test bun test src/test/forecast/forecast.service.test.ts
rtk tsc --noEmit
rtk test bun run check:conventions
rtk test bun run check:arch
```

Expected: settings service tests and existing Forecast service tests pass; architecture/convention checks report zero errors and warnings.

- [x] **Step 7: Commit backend services.**

```bash
rtk git add apps/api/src/modules/application/forecast/settings apps/api/src/test/forecast/settings
rtk git commit -m "feat(forecast): implement settings services"
```

### Task 6: Backend Controllers, Routes, And Mount

**REQUIRED SKILL:** `backend-controller-routes`, `backend-testing`, `backend-type-safety`, `rbac-permissions`, `test-driven-development`

**Files:**
- Create: `apps/api/src/modules/application/forecast/settings/settings.controller.ts`.
- Create: `apps/api/src/modules/application/forecast/settings/settings.route.ts`.
- Modify: `apps/api/src/modules/application/forecast/forecast.route.ts`.
- Modify/remove only after migration: old settings handlers in `forecast.controller.ts` and `forecast.service.ts`.
- Test: `apps/api/src/test/forecast/settings/settings.routes.test.ts` and existing Forecast route tests.

- [x] **Step 1: Write failing route integration tests.**

Use `app.request()` with `TEST_SUPERADMIN_ID`/`TEST_STAFF_ID`. Mint system, read-only, settings+read, ACUAN+read, EDAR+read, exact mixed, and no-permission `is_system:false` tokens. For every endpoint assert 401, relevant 403, 422 validation, exact success status, and canonical response parsing. Field-sensitive tests assert persisted state before/after whole-payload denial. Paginated tests assert envelope then parse each item; do not create list schemas.

- [x] **Step 2: Implement thin typed handlers.**

Each handler reads only route-validated JSON/query/param via `getValidated`, derives actor email from typed `RequestUser`, calls one functional service operation, calls `logActivity` after successful mutation, and returns named `sendSuccess(c, data, explicitStatus)`. Controllers never import Prisma or duplicate Zod/domain validation.

Create/update/confirm handlers derive and pass:

```ts
const user = c.get("user") as RequestUser;
const permissions = {
  canManageStructure: user.is_system || hasPerm(c, "forecast:settings"),
  canManageAcuan: user.is_system || hasPerm(c, "forecast:acuan-manage"),
  canManageEdar: user.is_system || hasPerm(c, "forecast:edar-manage"),
};
```

Activity actions are fixed: global/group/growth update = `UPDATE`; group create = `CREATE`; group delete = `DELETE`; bootstrap confirm = `CREATE` with created-group count. Successful no-op PUT still records request ActivityLog but no domain history.

- [x] **Step 3: Register routes with explicit permissions and safe ordering.**

Default-export `settingsRoute`; mount exactly once with `forecastRoute.route("/settings", settingsRoute)`. Import all shared contracts through local `./settings.schema.js`, whose only content is re-exports of settings/group/fg-option/bootstrap/percentage/history shared modules. Preserve public URLs and remove old handlers only after callers migrate.

Register this explicit route matrix; bootstrap static paths precede `/groups/:id`:

```text
GET    /                         requirePerm(forecast:read)       no payload
PUT    /                         requirePerm(forecast:settings)   RequestForecastSettingSchema
GET    /groups                   requirePerm(forecast:read)       QueryForecastGroupSchema
POST   /groups                   requirePerm(forecast:settings)   RequestForecastGroupSchema.omit({ version: true })
POST   /groups/bootstrap-preview requirePerm(forecast:read)       RequestForecastBootstrapSchema
POST   /groups/bootstrap-confirm requirePerm(forecast:settings)   inline candidate-array + reason schema
GET    /groups/:id               requirePerm(forecast:read)       ParamForecastGroupSchema
PUT    /groups/:id               requireAnyPerm(settings,acuan,edar) Param + RequestForecastGroupSchema.required({ version: true })
DELETE /groups/:id               requirePerm(forecast:settings)   ParamForecastGroupSchema
GET    /fg-options               requirePerm(forecast:read)       QueryForecastFgOptionSchema
GET    /percentages              requirePerm(forecast:read)       QueryForecastPercentageSchema
PUT    /percentages              requirePerm(forecast:settings)   RequestForecastPercentageSchema
GET    /history                 requirePerm(forecast:read)       QueryForecastHistorySchema
```

Every endpoint has explicit permission middleware; none relies only on parent authentication. Group create/confirm still require structure permission at route level and service checks additional ACUAN/EDAR diffs. Group update uses existing `requireAnyPerm` and service diff authorization.

- [x] **Step 4: Run backend route and regression checks.**

```bash
rtk test bun test src/test/forecast/settings src/test/forecast
rtk tsc --noEmit
```

Expected: route tests pass, old Forecast Run remains MODEL, and representative global/group/growth/bootstrap mutations prove `Forecast` and `FGSafetyStock` counts/rows unchanged.

- [x] **Step 5: Commit routes and mount.**

```bash
rtk git add apps/api/src/modules/application/forecast apps/api/src/test/forecast
rtk git commit -m "feat(forecast): expose settings workspace routes"
```

### Task 7: Backend Security Review And Regression Fixes

**REQUIRED SKILL:** `backend-security-review`, `backend-code-review`, `backend-testing`, `backend-type-safety`, `rbac-permissions`

**Files:** only confirmed backend settings/Inventory FG files and regression tests.

**Completed:** `750d9ec fix(forecast): batched bootstrap confirm and duplicate-key regression`. Audit found no new authorization defects; required race/security outcomes covered and passing (468 backend tests, conventions 0/0, arch 16 pass, tsc clean).

- [x] **Step 1: Audit authorization and data boundaries.**

Verify every route uses explicit `requirePerm`/`requireAnyPerm`; `is_system:false` fixtures prove 403; controller permission context cannot overstate token capabilities; service persisted-diff authorization rejects mixed payloads atomically; FG eligibility/deleted state is revalidated; UUID/slug identities resist IDOR; mirror sources cannot cross groups; bootstrap confirmation revalidates all candidates in transaction; Inventory FG EDAR/SAFETY writes require `inventory:fg:write` while Forecast Settings EDAR writes require `forecast:edar-manage`; snapshots exclude unrelated/sensitive fields; all search/sort/date inputs are bounded/allowlisted; and no unsafe SQL/N+1 query pattern is introduced.

- [x] **Step 2: Add a failing regression test for each confirmed defect, then apply the smallest fix.**

Do not amend previous commits. Keep fixes limited to the confirmed finding and preserve unrelated worktree changes.

- [x] **Step 3: Run the complete backend targeted gate.**

```bash
rtk test bun test src/test/forecast/settings src/test/forecast src/test/inventory/fg
rtk tsc --noEmit
rtk test bun run check:conventions
rtk test bun run check:arch
```

Required race/security outcomes before this task passes:

```text
normalized-name concurrent create: one success + one 400
same-FG concurrent membership: one success + one 409
same-version concurrent update: one success + one 409
stale bootstrap confirm: 409 + zero partial groups/history
mixed unauthorized fields: 403 + no structure/ACUAN/EDAR/version/history changes
system user: bypass succeeds
representative settings mutations: Forecast and FGSafetyStock unchanged
```

- [x] **Step 4: Commit only confirmed review fixes.**

```bash
rtk git add apps/api packages/shared/src/inventory/fg
rtk git commit -m "fix(forecast): harden settings authorization"
```

### Task 8: Backend Scope Documentation And Postman

**Status:** SKIPPED by decision (2026-08-04). Monorepo: BE/FE wire contract already lives in `packages/shared` (single source), and design/implementation docs exist in `docs/superpowers/specs|plans`. No `apps/api/docs/application/forecast/settings/*` or Postman update is created; `postman:validate` remains unused for this feature.

**REQUIRED SKILL:** `module-documentation`, `backend-controller-routes`

**Files:**
- Create: `apps/api/docs/application/forecast/settings/README.md`.
- Create: `apps/api/docs/application/forecast/settings/frontend-integration.md`.
- Modify: `apps/api/docs/DATABASE.md`.
- Modify: `apps/api/docs/postman/erp-flamboyan.postman_collection.json`.

- [ ] **Step 1: Derive docs from implemented source.**

Document the actual shared Zod source, DTOs, endpoint/status/permission matrix, error mappings, transaction/history rules, Prisma models/indexes, Mermaid flow, pagination, `0` versus null growth, 409 semantics, and test commands. Do not invent fields that are absent from source.

- [ ] **Step 2: Document frontend integration without mirrors or JSX.**

Document service paths, query keys, mutation invalidation, response parsing, permission gates, loader use, and `ApiClientError` behavior. State that frontend imports `@erp/shared` directly.

- [ ] **Step 3: Update Postman without rewriting unrelated folders.**

Upsert all Settings endpoints under Forecast → Settings, including auth/permission variables and representative request bodies generated from actual schemas.

- [ ] **Step 4: Validate docs and commit.**

```bash
rtk test bun run postman:validate
rtk git add apps/api/docs
rtk git commit -m "docs(forecast): document settings contracts"
```

---

## Frontend Track

### Task 9: Frontend Settings Service, Queries, And Hooks

**REQUIRED SKILL:** `frontend-dev-flow`, `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-testing`, `frontend-type-safety`, `test-driven-development`

**Files:**
- Create: `apps/web/src/features/forecast/settings/settings.service.ts`.
- Create: `apps/web/src/features/forecast/settings/settings.queries.ts`.
- Create: `apps/web/src/features/forecast/settings/use.settings.ts`.
- Test: `apps/web/src/test/forecast/settings/settings.service.test.ts`, `settings.queries.test.ts`, `use.settings.test.tsx`.

- [x] **Step 1: Write failing data-layer tests.**

Assert exact `/forecast/settings` paths, URL encoding for group IDs, query keys `global`, `groups`, `group`, `fgOptions`, `percentages`, and `history`, affected-key invalidation, shared DTO use, and explicit mutation generics:

```ts
useMutation<ResponseForecastGroupDTO, ApiClientError, RequestForecastGroupDTO>
```

- [x] **Step 2: Implement SSR-safe functional services.**

Use `apiFetch`, import shared schemas/DTOs directly, declare explicit `Promise<ResponseDTO>` return types, and keep params as raw strings/numbers in the service. Parse API response payloads with shared response schemas at the boundary.

- [x] **Step 3: Implement query factories and hook split.**

Use one query-options factory for route loaders and hooks. Split hooks into read queries, `useFormSettings*` mutations, `useActionSettings*` bootstrap actions, table state, and query wrappers. Invalidate only affected settings keys after mutation.

- [x] **Step 4: Run frontend data checks and commit.**

```bash
rtk test bun test src/test/forecast/settings
rtk bun run typecheck
rtk git add apps/web/src/features/forecast/settings apps/web/src/test/forecast/settings
rtk git commit -m "feat(web): add forecast settings data layer"
```

### Task 10: Global Settings And Growth UI

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-testing`, `frontend-type-safety`, `rbac-permissions`, `test-driven-development`

**Files:**
- Create/modify components under `apps/web/src/features/forecast/settings/components/`: `settings-sidebar.tsx`, `global-settings-panel.tsx`, `percentage-grid.tsx`.
- Test: matching files under `apps/web/src/test/forecast/settings/`.

- [x] **Step 1: Write failing component tests.**

Cover MODEL active/PERCENTAGE disabled, windows `1..12`, read-only visibility, annual twelve-slot order, four-column desktop and one/two-column mobile class semantics, explicit `0`, blank-to-null clearing, optional reason, and independent `<Can>` gates.

- [x] **Step 2: Implement controlled global form.**

Use shared request schema and never submit `PERCENTAGE`. Show the disabled engine explanation. Keep lead-time, history window, and safety window in one explicit Save action. Gate writes with `forecast:settings` while allowing `forecast:read` users to inspect the panel.

- [x] **Step 3: Implement the annual growth grid.**

Keep string input state so empty input serializes to `null` and the string `"0"` serializes to numeric zero. Render exactly January through December and preserve local edits on mutation errors.

- [x] **Step 4: Run UI tests and commit.**

```bash
rtk test bun test src/test/forecast/settings
rtk bun run typecheck
rtk git add apps/web/src/features/forecast/settings/components apps/web/src/test/forecast/settings
rtk git commit -m "feat(web): build forecast global growth settings"
```

### Task 11: FG Group Workspace And Bootstrap Review UI

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-testing`, `frontend-type-safety`, `rbac-permissions`, `component-refactoring`, `test-driven-development`

**Files:**
- Create components under `apps/web/src/features/forecast/settings/components/`: `group-workspace.tsx`, `group-list.tsx`, `group-member-editor.tsx`, `group-member-card.tsx`, `bootstrap-preview-dialog.tsx`, `group-diagnostics.tsx`.
- Test: matching files under `apps/web/src/test/forecast/settings/`.

- [x] **Step 1: Write failing workspace tests.**

Cover loading/error/empty states, group selection, FG search, role-dependent same-group mirror choices, local aggregate dirty/save state, warnings that do not block save, structural errors, 409 edit preservation, field permissions, absence of raw UUID labels, no-write preview, stale confirm, desktop editor layout, and mobile stacked cards.

- [x] **Step 2: Implement local aggregate draft and responsive editor.**

Use `version` and a complete member draft. Display code/name labels, role, conditional mirror source, ACUAN, EDAR, SAFETY, totals, diagnostics, optional reason, and remove action. Gate structure/ACUAN/EDAR controls independently; SAFETY is gated by `forecast:settings`. Keep components under 400 lines and do not use a horizontally scrolling editing table on mobile.

- [x] **Step 3: Implement bootstrap preview and confirmation.**

Preview is read-only until the user edits candidates. Confirmation sends reviewed candidates, handles 409 without discarding edits, and asks for a fresh preview. Do not expose database UUIDs as labels.

- [x] **Step 4: Run workspace tests and commit.**

```bash
rtk test bun test src/test/forecast/settings
rtk bun run typecheck
rtk git add apps/web/src/features/forecast/settings/components apps/web/src/test/forecast/settings
rtk git commit -m "feat(web): build forecast grouping workspace"
```

### Task 12: Route, Sidebar, Audit, And Legacy UI Cutover

**REQUIRED SKILL:** `frontend-dev-flow`, `frontend-query-hooks`, `frontend-ui-design`, `frontend-testing`, `frontend-type-safety`, `rbac-permissions`, `test-driven-development`

**Files:**
- Create/modify: `apps/web/src/features/forecast/settings/components/settings-page.tsx`, `history-panel.tsx`.
- Modify: `apps/web/src/app/(application)/forecast/settings.tsx`.
- Modify: `apps/web/src/components/layout/sidebar.config.ts`.
- Remove only after imports migrate: old Forecast settings service/query/hook/page files.
- Verify: Inventory FG UI/import files retain `%EDAR` and `%SAFETY` write controls and import columns.
- Test: `apps/web/src/test/forecast/settings/`, `src/test/forecast/`, `src/test/layout/sidebar.permissions.test.ts`.

- [x] **Step 1: Write failing route/sidebar/audit tests.**

Cover validated `section=global|groups|growth|history`, invalid fallback, loader use of the settings query factory, route/sidebar `forecast:read`, read-only/mutation permission matrix, server pagination/filtering, inline audit before/after expansion, and existing Forecast list regression.

- [x] **Step 2: Implement the single workspace route.**

Use `createFileRoute`, loader prefetch through the shared query factory, `requirePermission(...forecast.read)`, local sidebar navigation, panel-level loading/errors, URL search state, and background-refetch behavior that preserves current content/dialog state.

- [x] **Step 3: Implement audit history and sidebar gates.**

Render readable field diffs with inline-expanded details, filters, pagination, and nullable reason handling. Gate sidebar visibility on `forecast:read`; gate write controls with settings/ACUAN/EDAR permissions.

- [x] **Step 4: Preserve Inventory FG percentage writes during legacy settings cutover.**

Delete old Forecast settings data-layer imports only after all new imports migrate. Keep Inventory FG create/edit `%EDAR` and `%SAFETY` controls plus import `DISTRIBUTION`/`SAFETY` columns operational. Forecast Settings adds a second EDAR editing workflow and must not remove or disable the Inventory FG workflow.

- [x] **Step 5: Run frontend integration checks and commit.**

```bash
rtk test bun test src/test/forecast/settings src/test/forecast src/test/layout/sidebar.permissions.test.ts
rtk bun run typecheck
rtk git add apps/web/src/app apps/web/src/components/layout/sidebar.config.ts apps/web/src/features/forecast apps/web/src/features/inventory/fg apps/web/src/test
rtk git commit -m "feat(web): assemble forecast settings workspace"
```

### Task 13: Contract Cleanup And Cross-Layer Response Verification

**REQUIRED SKILL:** `backend-testing`, `frontend-testing`, `backend-type-safety`, `frontend-type-safety`

**Files:** stale imports and tests only after all consumers migrate.

- [x] **Step 1: Search for old contracts and parent-feature settings consumers.**

Run:

```bash
rtk grep "RequestForecastSettingSchema|useForecastSetting|useFormForecastSettings|getSettingResponse|forecast.settings.shared" packages apps
```

Expected: no obsolete parent-feature consumers remain. Do not delete a symbol still used by an existing Forecast route.

- [x] **Step 2: Remove only dead legacy exports and files.**

Delete the old settings schema pair/facade only after backend and frontend imports use `@erp/shared/forecast/settings` and route tests prove public URLs remain unchanged.

- [x] **Step 3: Add shared response parse tests.**

For every Settings endpoint, parse the response data with the corresponding shared response schema, including nullable dates, nullable snapshots, paginated envelopes, twelve growth slots, and diagnostic arrays.

- [x] **Step 4: Run all targeted suites and typechecks.**

```bash
rtk test bun test packages/shared/src/forecast packages/shared/src/rbac
rtk test bun test apps/api/src/test/forecast/settings apps/api/src/test/forecast apps/api/src/test/inventory/fg
(cd apps/web && rtk test bunx vitest run src/test/forecast/settings src/test/forecast src/test/layout/sidebar.permissions.test.ts)
rtk tsc --noEmit
```

- [x] **Step 5: Commit cleanup.**

Completed by `0232be2 refactor(forecast): complete settings boundary migration`.

```bash
rtk git add packages/shared/src/forecast apps/api/src/modules/application/forecast apps/web/src/features/forecast apps/api/src/test/forecast apps/web/src/test/forecast
rtk git commit -m "refactor(forecast): complete settings boundary migration"
```

### Task 14: Final Security, Code Review, And Verification

**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `requesting-code-review`, `verification-before-completion`, `finishing-a-development-branch`

**Files:** only confirmed review fixes.

- [x] **Step 1: Review the entire branch against the approved spec.**

Inspect all commits since the branch base, not only the last diff. Confirm no RM grouping, percentage calculation engine, Forecast Run mutation, compare, manual seed, or settings file import/export was introduced.

- [x] **Step 2: Run backend and frontend security reviews.**

Check explicit permissions, IDOR, cross-group mirror injection, stale bootstrap races, transaction/history atomicity, the intentional dual EDAR write authorities (`inventory:fg:write` and `forecast:edar-manage`), snapshot exposure, frontend route/control gates, unsafe rendering, token handling, and redirects.

- [x] **Step 3: Fix confirmed findings TDD-first.**

Add a failing regression test before each smallest fix. Commit fixes separately; never amend previous commits.

- [x] **Step 4: Run final repository verification.**

Fresh verification on 2026-08-05 used Turbo `--force`: `check` and `gate` completed 4/4 tasks with zero cached tasks. Targeted shared, backend, and frontend suites also passed from their package contexts.

```bash
rtk test bun run check
rtk test bun run gate
rtk git status --short --branch
rtk git diff origin/main...HEAD --stat
rtk git log --oneline origin/main..HEAD
```

Expected: all gates pass, intended feature files are complete, and unrelated pre-existing worktree changes remain untouched.

- [ ] **Step 5: Use `finishing-a-development-branch`.**

Present integration options for this branch. The repository has no local `dev` branch, so do not merge, push, or target another protected branch without explicit approval.

---

## Backend SOP Compliance

| Rule (ID) | Applies? | How this plan satisfies it |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | Wire contracts are created under `packages/shared/src/forecast/settings/`; `apps/api/.../settings.schema.ts` only re-exports them. |
| Schema 4-pair + Iron Law (R005) | Yes | Each shared domain exposes canonical base pairs; create/update action composition remains inline at consumers and no derived RequestCreate/RequestUpdate exports are planned. |
| Mutation handler `logActivity` (R002) | Yes | Task 6 requires every POST/PUT/DELETE handler to log fail-safe request activity after service success; this is distinct from transactional domain history. |
| ≥2 mutations → `$transaction` (R003) | Yes | Group aggregate, bootstrap confirmation, group deletion, global/growth writes plus `ForecastConfigHistory` are explicitly transactional in Task 5. |
| Single mutation try/catch (R007) | Yes | Task 5 requires project Prisma error helpers for P2002/P2025 on singleton and isolated mutations. |
| `ApiResponse`, not `c.json` (R004) | Yes | Task 6 requires the named `sendSuccess(c, data, status)` export with explicit statuses and forbids raw JSON handlers. |
| Route default export (R006) | Yes | Task 6 creates default-exported `settings.route.ts` and mounts it once. |
| DB isolation — only service touches Prisma (D1) | Yes | Task 5 makes only the functional `settings.service.ts` the singleton Prisma owner; pure engines, schema, controller, and route never access Prisma. |
| Layer direction/naming/cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | Task file paths use canonical `settings.{schema,service,controller,route}.ts` plus root-level N1-approved `settings.*.engine.ts` pure units; no `internal/` directory, repository layer, cross-feature service import, or upward import is allowed. |
| Index design | Yes | Task 1 Step 3 enumerates every index per model with purpose annotation; existing GIN trigram indexes on `FinishGood` are confirmed sufficient for `fg-options` search. |
| Raw SQL safety | Yes | Group summary aggregation and guarded bulk persistence use typed Prisma tagged SQL, `Prisma.join`, fixed identifiers, parameterized values, row-count guards, and transaction boundaries; unsafe SQL APIs and string interpolation remain forbidden. |
| HTTP status codes | Yes | Task 5/6 lock 200 reads/updates, 201 creates/confirm, constraint-aware 400 normalized-name duplicates, 401 auth, 403 permission, 404 missing, 409 membership/version/stale races, and 422 validation. |
| Type safety — no `any`, `Record<string, any>`, bare `Function` (R001) | Yes | Every task requires concrete DTOs, typed transaction clients, explicit raw rows if needed, and no unsafe casts. |
| Testing — unit + integration | Yes | Tasks 4–7 require pure, real-database service/race, and `app.request()` route tests. |
| Import pipeline | N/A | This feature is DB preview/confirm, not uploaded-file processing or BullMQ import work. |
| Export CSV | N/A | No Settings export endpoint is in scope. |

## Frontend SOP Compliance

| Rule (ID) | Applies? | How this plan satisfies it |
|---|---|---|
| Type safety — no `any`, `as any`, `Record<string, any>`, bare `Function` (F001) | Yes | Tasks 9–12 require concrete shared DTOs, typed event handlers, no unsafe external-data casts, and no index-signature escape hatches. |
| Return type `unknown` — use specific DTO (F006) | Yes | Functional services and hooks declare response DTO/paginated response return types and parse API boundaries with Zod. |
| Mutation-hook naming (F002) | Yes | Form mutations use `useFormSettings*`; bootstrap preview/confirm actions use `useActionSettings*`. |
| Component ≤400 lines (F003, advisory) | Yes | Task 11 splits workspace/list/editor/card/diagnostics/bootstrap components and requires each component remain under 400 lines. |
| `useMutation` explicit generic (F004) | Yes | Task 9 requires `<ResponseDTO, ApiClientError, RequestDTO>` on every mutation. |
| No schema mirror — import from `@erp/shared` (F005) | Yes | Tasks 9–12 prohibit local wire schemas and require direct shared schema/enum imports. |
| No cross-feature `.service.ts` import (FS1) | Yes | All Settings transport remains in `features/forecast/settings/settings.service.ts`. |
| Layer direction (FL1-FL3) | Yes | Task 9 establishes shared DTO → service → queries → hooks; Tasks 10–12 routes/components consume lower layers and never reverse-import UI or services across features. |
| Leaf-prefix naming (FN1) | Yes | Settings files use `settings.service.ts`, `settings.queries.ts`, `use.settings.ts` in the `settings` leaf folder. |

## Spec Coverage Self-Review

- Global MODEL-only settings, disabled PERCENTAGE, windows, and lead-time behavior: Tasks 1, 2, 5, 10, 12.
- Explicit FG aggregate, membership, roles, mirrors, diagnostics, deletion retention, and optimistic versioning: Tasks 1, 2, 4, 5, 11.
- Existing FinishGood search and eligibility: Tasks 4, 5, 6, 11.
- Bootstrap pure suggestions, preview-only behavior, reviewed confirmation, and stale race handling: Tasks 4, 5, 6, 11.
- ACUAN nullable versus zero and dual EDAR write authority: Tasks 1, 2, 3, 5, 10, 11, 12.
- Annual growth zero/null, twelve slots, bounds, no-op, and atomic history: Tasks 1, 2, 5, 10.
- Immutable audit, filters, pagination, snapshots, reason, and inline UI detail: Tasks 1, 2, 5, 6, 8, 12, 13.
- BE/FE permissions, read-only users, field-sensitive gates, 401/403 tests: Tasks 2, 5, 6, 7, 10–12.
- Responsive sidebar/editor/cards/grid/audit workspace: Tasks 10–12.
- Existing Forecast Run and result persistence remain unchanged: Global constraints, Tasks 6, 7, 13, 14.
- Backend/frontend SOP sections, docs, Postman, security, final repository gates: Tasks 7, 8, 13, 14.

No task contains a placeholder implementation step. Every code-writing task names exact files, tests, commands, expected outcomes, and commit boundaries.
