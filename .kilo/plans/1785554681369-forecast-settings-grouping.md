# Forecast Settings and FG Grouping Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the audited `/forecast/settings` configuration workspace for MODEL-safe global settings, explicit FG grouping, bootstrap suggestions, ACUAN/EDAR, and annual growth without changing Forecast Run.

**Architecture:** Shared Zod contracts in `@erp/shared` are the BE/FE fork point. Backend owns one `forecast/settings` Hono boundary and transactional services; frontend mirrors it under `features/forecast/settings`. Explicit group aggregates are authoritative; a pure reference-derived function previews only eligible ungrouped FG records.

**Tech Stack:** Bun, TypeScript, Zod, Prisma/PostgreSQL, Hono, TanStack Start/Query/Router, React 19, Shadcn/Tailwind, Bun test, RTL.

---

## Constraints

- Approved design: `docs/superpowers/specs/2026-08-01-forecast-settings-grouping-design.md`.
- Read: `AGENTS.md`, `CLAUDE.md`, `.claude/CLAUDE.md`, `docs/conventions/sop-design-rules.md`, and `docs/conventions/frontend-sop-design-rules.md`.
- Active branch: `feature/forecast-settings-grouping`; preserve unrelated worktree changes.
- Use `rtk` for commands and Bun for package/test commands.
- Task 1 is the only BE/FE fork point. After its commit, backend Tasks 2–8 and frontend Tasks 9–12 run in parallel; frontend does not wait for migration or backend code.
- Backend order remains database → shared schema → service → controller/routes → testing. Every code task must load its required skill before editing.
- No `any`, lazy `unknown`, unsafe casts, raw `c.json`, static service classes, repository layer, or unsafe SQL.
- Every mutation logs activity; multi-table writes plus history use one transaction; every route has explicit `requirePerm`.
- `ForecastSetting.forecast_method` remains `MODEL`; `PERCENTAGE` is in the final enum but disabled and rejected by this release's update schema.
- Do not modify Forecast Run, queue workers, `Forecast`, or `FGSafetyStock` calculations.
- FG eligibility is `ACTIVE` or `FAVOURITE`, `deleted_at IS NULL`.
- ACUAN is nullable; `null` means uninitialized and `0` is intentional. ACUAN/EDAR member values are `0..100`; totals not equal to 100 are warnings.
- Growth values are `-100..999.99`; `0` is valid and `value:null` clears a stored month back to missing. Years are `2000..2100`.
- Pagination defaults `page=1`, `take=25`, maximum `100`; search trims to max 100 and whitespace-only becomes absent.
- Audit has no update/delete API and orders by `(created_at DESC, id DESC)`.

## Locked File Map

**Shared:** `packages/shared/src/enums.ts`; new `packages/shared/src/forecast/settings/{settings,group,percentage,history}.schema.ts` and `index.ts`; `packages/shared/src/forecast/forecast.schema.ts`; `packages/shared/src/index.ts`; `packages/shared/src/rbac/permissions.ts` and tests.

**Backend:** `apps/api/prisma/schema.prisma` plus one migration; new `apps/api/src/modules/application/forecast/settings/{settings.schema,settings.service,settings.controller,settings.route}.ts`; new `internal/{settings.global,settings.group,settings.bootstrap,settings.percentage,settings.history,settings.diagnostics,settings.types}.ts`; mount change in `forecast.route.ts`; removal of old settings facade from Forecast; Inventory FG request/import/service files to remove legacy EDAR writes; backend tests under `apps/api/src/test/forecast/settings/`.

**Frontend:** new `apps/web/src/features/forecast/settings/{settings.service,settings.queries,use.settings}.ts`; components `settings-page`, `settings-sidebar`, `global-settings-panel`, `group-workspace`, `group-list`, `group-member-editor`, `group-member-card`, `bootstrap-preview-dialog`, `group-diagnostics`, `percentage-grid`, `history-panel`; route `apps/web/src/app/(application)/forecast/settings.tsx`; sidebar config; old Forecast settings data/page and Inventory FG EDAR inputs; tests under `apps/web/src/test/forecast/settings/`.

**Docs:** backend scope docs and Postman are Task 8. This plan itself is saved at `.kilo/plans/1785554681369-forecast-settings-grouping.md` per project plan-path policy.

---

### Task 1: Shared Contracts and RBAC

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `frontend-type-safety`, `rbac-permissions`

**Files:** shared files above plus `packages/shared/src/forecast/settings/settings.schema.test.ts` and permission tests.

- [ ] Write failing tests for MODEL acceptance/PERCENTAGE rejection, windows `1..12`, ACUAN/EDAR `0..100`, nullable role/ACUAN, annual values `0` vs `null`, duplicate months, year bounds, pagination max, normalized search, and `forecast:acuan-manage`/`forecast:edar-manage` keys.
- [ ] Run: `rtk test bun test packages/shared/src/forecast/settings/settings.schema.test.ts packages/shared/src/rbac/permissions.test.ts`. Expected: FAIL because modules/keys are absent.
- [ ] Add `FORECAST_METHOD`, `FORECAST_ROLE`, and diagnostic/entity/action enums. Define canonical Request/Response/Query/Param pairs for settings, group, percentage, and history. Use `z.input` for request/query/param DTOs and `z.infer` for responses. Compose bootstrap/confirm fields without `RequestCreate*` or `RequestUpdate*` exports.
- [ ] Add `forecast.acuanManage` = `forecast:acuan-manage` and `forecast.edarManage` = `forecast:edar-manage`; export settings contracts through `@erp/shared`.
- [ ] Run the focused shared tests; expected PASS.
- [ ] Commit only shared/RBAC files: `rtk git add packages/shared/src && rtk git commit -m "feat(forecast): define settings contracts"`.

### Task 2: Prisma Models and Migration

**REQUIRED SKILL:** `backend-database`, `backend-type-safety`, `backend-testing`

**Files:** `apps/api/prisma/schema.prisma`, one migration, `apps/api/src/test/forecast/settings/settings.migration.test.ts`.

- [ ] Write a failing preservation test proving existing EDAR survives, ACUAN/group fields are null, and singleton defaults are MODEL/3/4.
- [ ] Run the focused migration test; expected compile/schema failure.
- [ ] Add `ForecastMethod`, `ForecastRole`, `ForecastGroup`, `ForecastPercentage`, and immutable `ForecastConfigHistory`. Add nullable ACUAN; group/member/mirror fields; named `ForecastParamMirror` self-relation with inverse `mirror_targets` and `onDelete: SetNull`; version and actor fields.
- [ ] Add indexes for group name/is_others/updated time, param group/role/mirror/composite lookup, unique `(year,month)`, and history `(created_at,id)`, entity, group, actor filters. Preserve existing models and default `MODEL`.
- [ ] Run from `apps/api`: `rtk prisma migrate dev --name forecast_settings_grouping`, `rtk prisma generate`, `rtk prisma validate`, then `rtk test bun test src/test/forecast/settings/settings.migration.test.ts`. Expected: all PASS.
- [ ] Commit: `rtk git add apps/api/prisma apps/api/src/test/forecast/settings/settings.migration.test.ts && rtk git commit -m "feat(forecast): add settings grouping data model"`.

### Task 3: Centralize EDAR Write Authority

**REQUIRED SKILL:** `backend-schema-dto`, `backend-service`, `backend-import-pipeline`, `backend-testing`, `backend-type-safety`, `rbac-permissions`

**Files:** `packages/shared/src/inventory/fg/fg.schema.ts`, shared FG import schema, Inventory FG service/import worker/bulk files, related tests.

- [ ] Add failing tests proving Inventory FG update/import preserves existing EDAR, create defaults EDAR to `0`, and legacy request/import payloads no longer expose EDAR writes.
- [ ] Run `rtk test bun test src/test/inventory/fg` from `apps/api`; expected FAIL.
- [ ] Remove `distribution_percentage` from Inventory FG write schema, import headers/row DTO, worker payload, and bulk upsert update values. Keep response read field. In bulk SQL update only safety/z-value/lead-time; never set EDAR on conflict.
- [ ] Remove corresponding frontend edit/import inputs later in Task 12; retain read-only display if needed.
- [ ] Run backend Inventory FG tests; expected PASS.
- [ ] Commit: `rtk git add packages/shared/src/inventory/fg apps/api/src/modules/application/inventory/fg apps/api/src/test/inventory/fg && rtk git commit -m "fix(forecast): centralize edar write authority"`.

### Task 4: Pure Bootstrap and Diagnostics

**REQUIRED SKILL:** `backend-service`, `backend-testing`, `backend-type-safety`, `test-driven-development`

**Files:** new `settings.types.ts`, `settings.bootstrap.ts`, `settings.diagnostics.ts`, and pure tests.

- [ ] Write table-driven failing tests for normalized `HAMPERS` names, group-by-name only, others slugs, atomizer, EDP/Parfum sizes `100/110/120`, size `2` mirrors, independent fallback, deterministic source priority `100→110→120→FG code`, ambiguity warnings, totals, missing role/source, inactive FG, and cycles.
- [ ] Run focused tests; expected missing-module failure.
- [ ] Implement pure `normalizeForecastGroupName`, `suggestForecastGroups`, and `diagnoseForecastGroup` with concrete DTO-compatible input/output. No Prisma calls or IDs embedded in code. Use a visited Set for cycle detection.
- [ ] Run focused tests; expected PASS.
- [ ] Commit: `rtk git add apps/api/src/modules/application/forecast/settings/internal apps/api/src/test/forecast/settings && rtk git commit -m "feat(forecast): add grouping suggestion engine"`.

### Task 5: Backend Settings Services

**REQUIRED SKILL:** `backend-service`, `backend-testing`, `backend-type-safety`, `rbac-permissions`, `test-driven-development`

**Files:** new settings schema re-export, public service, internal global/group/percentage/history helpers, service tests.

- [ ] Write failing service tests for singleton race/defaults, group list/detail/create/update/delete, aggregate version conflict, duplicate membership race, mirror self/cross-group/cycle errors, warning-only partial setup, group deletion retention, bootstrap preview no-write, confirm stale race, growth zero/null/no-op/rollback, immutable history and pagination.
- [ ] Run focused service tests; expected missing exports.
- [ ] Implement functional public exports `getGlobalSettings`, `updateGlobalSettings`, `listGroups`, `getGroup`, `createGroup`, `updateGroup`, `deleteGroup`, `listFgOptions`, `previewBootstrap`, `confirmBootstrap`, `getPercentages`, `updatePercentages`, and `listHistory`. Only this public service imports Prisma; internal units receive client/transaction types.
- [ ] Compare persisted/requested diffs before writes. Require settings permission for structure, ACUAN permission for ACUAN diffs, EDAR permission for EDAR diffs. Reject unauthorized mixed payloads wholly with 403. Use version-guarded `updateMany`; map P2002/P2025/races to documented 400/404/409.
- [ ] Use one transaction for domain writes, activity-relevant snapshots, and history. Preview does no writes. Growth null deletes the row; equal values produce no history. Order history `(created_at desc,id desc)`.
- [ ] Run focused service tests; expected PASS.
- [ ] Commit: `rtk git add apps/api/src/modules/application/forecast/settings apps/api/src/test/forecast/settings && rtk git commit -m "feat(forecast): implement settings services"`.

### Task 6: Backend Controllers, Routes, and Mount

**REQUIRED SKILL:** `backend-controller-routes`, `backend-testing`, `backend-type-safety`, `rbac-permissions`, `test-driven-development`

**Files:** new settings controller/route, `forecast.route.ts`, old Forecast controller/service/db facade files, route tests.

- [ ] Write failing integration tests for every endpoint: 401, 403 with `is_system:false`, exact permission success, shared response parsing, status codes, read-only settings, mixed-field denial, preview no-write, and stale confirm 409.
- [ ] Run route tests; expected 404/missing route failure.
- [ ] Implement thin handlers using `getValidated`, typed `RequestUser`, one service call, `logActivity` on mutations, and `sendSuccess(c,data,status)`. Validate every JSON/query/param input.
- [ ] Register static bootstrap paths before `/:id`; gate each route explicitly. Default-export `settingsRoute`; mount once with `forecastRoute.route("/settings", settingsRoute)`. Remove direct settings handlers and `forecast.settings.shared` only after callers migrate; leave non-settings Forecast routes unchanged.
- [ ] Run `rtk test bun test src/test/forecast/settings src/test/forecast` and `rtk tsc --noEmit` from `apps/api`; expected PASS and existing Run remains MODEL.
- [ ] Commit: `rtk git add apps/api/src/modules/application/forecast apps/api/src/test/forecast && rtk git commit -m "feat(forecast): expose settings workspace routes"`.

### Task 7: Backend Security Review and Regression Fixes

**REQUIRED SKILL:** `backend-security-review`, `backend-code-review`, `backend-testing`, `backend-type-safety`, `rbac-permissions`

**Files:** only backend/settings/Inventory FG files and tests touched by confirmed findings.

- [ ] Audit every route for explicit permission, IDOR, cross-group mirror injection, stale bootstrap revalidation, atomic mixed-field authorization, EDAR bypass, history exposure, and no unsafe SQL.
- [ ] For each confirmed defect, add a failing regression test before the smallest fix; do not amend prior commits.
- [ ] Run `rtk test bun test src/test/forecast/settings src/test/forecast src/test/inventory/fg && rtk tsc --noEmit` from `apps/api`; expected PASS.
- [ ] Commit review fixes when needed: `rtk git add apps/api packages/shared/src/inventory/fg && rtk git commit -m "fix(forecast): harden settings authorization"`.

### Task 8: Backend Scope Docs and Postman

**REQUIRED SKILL:** `module-documentation`, `backend-controller-routes`

**Files:** create `apps/api/docs/application/forecast/settings/{README.md,frontend-integration.md}`; modify `apps/api/docs/DATABASE.md` and Postman collection.

- [ ] Document implemented source-derived Zod shapes, endpoint/status/permission matrix, errors, Prisma/indexes, Mermaid flow, test commands, pagination, zero/null growth, 409 behavior, and BE/FE fork.
- [ ] Document FE service/query contract without JSX or local schema mirrors.
- [ ] Upsert all Settings endpoints under Forecast → Settings without rewriting existing collection folders.
- [ ] Run `rtk test bun run postman:validate` from `apps/api`; expected PASS.
- [ ] Commit: `rtk git add apps/api/docs && rtk git commit -m "docs(forecast): document settings contracts"`.

### Task 9: Frontend Settings Data Layer

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-testing`, `frontend-type-safety`, `test-driven-development`

**Files:** new `features/forecast/settings/{settings.service,settings.queries,use.settings}.ts` and frontend data tests.

- [ ] Write failing tests for exact `/forecast/settings` paths, encoded IDs, query keys `global/groups/group/fgOptions/percentages/history`, invalidation, and explicit `useMutation<ResponseDTO,ApiClientError,RequestDTO>` generics.
- [ ] Run focused web tests; expected missing-module failure.
- [ ] Implement functional `apiFetch` services with shared DTOs, query-option factories shared by loader/hooks, read/form/action/table/query-wrapper hook split, and invalidation limited to affected settings keys.
- [ ] Run from `apps/web`: `rtk test bun test src/test/forecast/settings && rtk bun run typecheck`; expected PASS.
- [ ] Commit: `rtk git add apps/web/src/features/forecast/settings apps/web/src/test/forecast/settings && rtk git commit -m "feat(web): add forecast settings data layer"`.

### Task 10: Global and Growth UI

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-testing`, `frontend-type-safety`, `rbac-permissions`, `test-driven-development`

**Files:** `settings-sidebar.tsx`, `global-settings-panel.tsx`, `percentage-grid.tsx`, component tests.

- [ ] Write failing tests for MODEL active/PERCENTAGE disabled, windows 1–12, read-only visibility, annual 12-slot order, four-column desktop/one-two-column mobile semantics, explicit 0, missing/null clear, and optional reason.
- [ ] Implement controlled global form with shared schema; never submit PERCENTAGE. Implement annual grid with string input state so blank→null and `"0"`→0. Gate writes with `<Can>`.
- [ ] Run focused component tests; expected PASS.
- [ ] Commit: `rtk git add apps/web/src/features/forecast/settings/components apps/web/src/test/forecast/settings && rtk git commit -m "feat(web): build forecast global growth settings"`.

### Task 11: FG Workspace and Bootstrap Review UI

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-testing`, `frontend-type-safety`, `rbac-permissions`, `component-refactoring`, `test-driven-development`

**Files:** group workspace/list/editor/card/diagnostics/bootstrap dialog components and tests.

- [ ] Write failing tests for loading/error/empty, selection, FG search, role-dependent same-group mirror options, aggregate dirty/save, warning-not-blocking, structural errors, 409 preserving edits, field permissions, raw UUID absence, no-write preview, stale confirm, desktop table, and mobile cards.
- [ ] Implement local aggregate draft with version, code/name labels, role/mirror/ACUAN/EDAR controls, readiness totals, optional reason, and independent `<Can>` gates. Desktop is list-left/editor-right; mobile uses stacked member cards without horizontal editing scroll.
- [ ] Implement editable preview/confirm dialog; confirmation sends reviewed candidates and handles 409 with refresh prompt.
- [ ] Run focused workspace tests; expected PASS and each component under 400 lines.
- [ ] Commit: `rtk git add apps/web/src/features/forecast/settings/components apps/web/src/test/forecast/settings && rtk git commit -m "feat(web): build forecast grouping workspace"`.

### Task 12: Route, Sidebar, Audit, and Legacy UI Cutover

**REQUIRED SKILL:** `frontend-dev-flow`, `frontend-query-hooks`, `frontend-ui-design`, `frontend-testing`, `frontend-type-safety`, `rbac-permissions`, `test-driven-development`

**Files:** new `history-panel.tsx` and `settings-page.tsx`; route; sidebar; old Forecast settings files; Inventory FG UI; route/RBAC tests.

- [ ] Write failing tests for validated `section=global|groups|growth|history`, invalid fallback, loader using settings query factory, route/sidebar read permission, read-only/mutation permission matrix, audit filters/pagination/inline expand, and existing Forecast list regression.
- [ ] Implement one `/forecast/settings` workspace with local sidebar, inline audit before/after expansion, panel-level loading/errors, and URL search state. Read guard/sidebar use `forecast:read`; writes use settings/acuan/edar permissions.
- [ ] Remove old settings service/query/hook/page only after new imports migrate. Remove Inventory FG EDAR edit/import controls and point users to Settings; retain read-only display if desired.
- [ ] Run `rtk test bun test src/test/forecast/settings src/test/forecast src/test/layout/sidebar.permissions.test.ts` and `rtk bun run typecheck` from `apps/web`; expected PASS.
- [ ] Commit: `rtk git add apps/web/src/app apps/web/src/components/layout/sidebar.config.ts apps/web/src/features/forecast apps/web/src/features/inventory/fg apps/web/src/test && rtk git commit -m "feat(web): assemble forecast settings workspace"`.

### Task 13: Contract Cleanup and Integration Verification

**REQUIRED SKILL:** `backend-testing`, `frontend-testing`, `backend-type-safety`, `frontend-type-safety`

**Files:** stale shared/BE/FE imports and tests only.

- [ ] Search: `rtk grep "RequestForecastSettingSchema|useForecastSetting|useFormForecastSettings|getSettingResponse|forecast.settings.shared" packages apps`. Expected: no old parent-feature consumers.
- [ ] Remove legacy settings schema pair/exports after confirming all consumers use `@erp/shared/forecast/settings`.
- [ ] Add/execute real route response parse tests for every Settings response using shared `safeParse`; verify nullable dates/snapshots and pagination envelopes.
- [ ] Run shared, backend, and frontend targeted suites plus typechecks. Expected: PASS.
- [ ] Commit: `rtk git add packages/shared/src/forecast apps/api/src/modules/application/forecast apps/web/src/features/forecast apps/api/src/test/forecast apps/web/src/test/forecast && rtk git commit -m "refactor(forecast): complete settings boundary migration"`.

### Task 14: Final Review and Verification

**REQUIRED SKILL:** `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `verification-before-completion`, `finishing-a-development-branch`

**Files:** only review fixes.

- [ ] Review all commits since `main` against the approved spec, not only the last diff. Confirm no RM/percentage-engine/Run result scope.
- [ ] Run backend security review for authorization, IDOR, mirror injection, transaction/history, EDAR bypass, and SQL. Run frontend security review for route/control gates, unsafe snapshot rendering, token storage, and redirects.
- [ ] Fix confirmed findings TDD-first with new commits; never amend.
- [ ] Run from root: `rtk test bun run check` and `rtk test bun run gate`; expected PASS.
- [ ] Verify: `rtk git status --short --branch`, `rtk git diff main...HEAD --stat`, `rtk git log --oneline main..HEAD`. Unrelated pre-existing worktree changes must remain untouched.
- [ ] Use `finishing-a-development-branch` for integration options. This repository has no local `dev`; do not target another protected branch without explicit approval.

## Self-Review

- Spec coverage maps global settings, MODEL guard, explicit groups, bootstrap, roles, `is_others`, ACUAN/EDAR authority, diagnostics, growth zero/null, audit, API/RBAC, responsive UI, tests, docs, security, and rollout to Tasks 1–14.
- No placeholder implementation markers remain; every task has paths, TDD action, command, expected result, and commit.
- Shared names are consistent: `ForecastSetting`, `ForecastGroup`, `ForecastPercentage`, `ForecastConfigHistory`, member identity `fg_slug`, and growth clear `value:null`.
- The plan excludes percentage calculation, Run mutation, RM grouping, compare, manual seed, and new file import/export.
