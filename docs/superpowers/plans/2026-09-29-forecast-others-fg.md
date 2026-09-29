# Forecast Others Beralih ke Finish Good Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task after the user approves the plan and selects execution mode and executor. Steps use checkboxes for tracking.

**Goal:** Pindahkan `/forecast/others` dari RM Others menjadi halaman FG Others berbasis `FinishGood.is_others`, dengan forecast manual, propagasi 11 bulan, dan safety reserve terpisah dari forecast.

**Architecture:** Tanpa perubahan Prisma/migrasi. Perluas kontrak Forecast kanonis di `@erp/shared`, lalu checkpoint kontrak. Backend memperluas read/mutation FG dan tetap mengecualikan FG Others dari list reguler serta auto-run. Frontend mempertahankan URL/UX halaman Others tetapi beralih ke service, DTO, query, dan izin Forecast FG. Dokumentasikan kontrak dan alur UI sesuai SOP modul.

**Tech Stack:** Bun, Hono, Prisma 7, PostgreSQL, Zod (`@erp/shared`), TanStack Start/React 19/Query/Table, Vitest, `bun test`, Postman collection.

**Spec:** `docs/superpowers/specs/2026-09-29-forecast-others-fg-design.md`

## Execution Context

- Execution mode: FULL EXECUTION (user confirmed on 2026-09-29).
- Executor: Inline in this session; delegation is unavailable unless explicitly authorized by the user and current instructions.
- Worktree: Not used; user explicitly requested continuing on the current branch.
- Working directory: `/Users/mandalika/Documents/ERP-FLAMBOYAN`
- Branch: `feature/forecast-member-order`; base/PR target: `main`.
- Commit, push, and PR: user requested commit/push, then explicitly requested a PR to `main` on 2026-09-29. After all review/security gates and fresh verification, commit scoped changes, push only this feature branch, then open a PR with base `main`. Never push directly to `main`.
- Do not stage or modify unrelated user changes. Current worktree had only the new approved spec untracked when this plan was authored.

## File map

| Area | Files | Responsibility |
|---|---|---|
| Shared contract | `packages/shared/src/forecast/forecast.schema.ts`, `packages/shared/src/forecast/forecast.schema.test.ts` | Optional `is_others` query filter; expose FG `safety_percentage`; strict validation and compatibility tests. |
| API schema export | `apps/api/src/modules/application/forecast/forecast.schema.ts` | Preserve canonical re-export pattern; no duplicate schema definitions. |
| API read | `apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts`, `forecast.types.shared.ts`, `forecast.mapper.utils.ts` | Filter eligible FG Others when requested, retain regular default exclusion, select safety percentage and the direct FG issuance history needed by safety-window calculations. |
| API mutation/service | `apps/api/src/modules/application/forecast/internal/forecast.mutation.shared.ts`, `apps/api/src/modules/application/forecast/forecast.service.ts` | Manual Others upsert, 11-month DRAFT propagation, safety reserve calculations, parameter update and atomic recomputation. |
| API route layer | `apps/api/src/modules/application/forecast/forecast.controller.ts`, `forecast.route.ts` | FG permission gates, validation, `logActivity`, status/error mapping, FG-only Others safety endpoint. |
| API tests | `apps/api/src/test/forecast/forecast.service.test.ts`, `forecast.routes.test.ts`, `forecast.run.shared.test.ts` | Read filter, safety math, manual creation/propagation/immutable states, permissions, auto-run exclusion and response-schema contract. Add a focused test file only if existing suites cannot isolate a behavior cleanly. |
| FE route/query/service | `apps/web/src/app/(application)/forecast/others.tsx`, `apps/web/src/features/forecast/others/others.queries.ts`, `use.others.ts`, and Forecast-owned service/query files under `apps/web/src/features/forecast/` | Use canonical FG DTO/service with `is_others=true`, correct cache invalidation, FG adjustment/finalize permissions. |
| FE presentation | `apps/web/src/features/forecast/others/components/index.tsx`, `columns.tsx`, `base-forecast-dialog.tsx`, `safety-percentage-popover.tsx`, `apps/web/src/features/forecast/components/forecast-print.ts` | Retain Others planner workflow while removing RM-only fields and adapting FG print/CSV-facing UI. |
| Navigation/auth tests | Sidebar configuration containing the Others entry; `apps/web/src/test/forecast/rbac.test.ts` | Require Forecast FG read, retain existing permission keys, verify route/sidebar/actions. |
| FE tests | `apps/web/src/test/forecast/others/others.queries.test.ts`, `use.others.test.tsx`, component tests, `apps/web/src/test/forecast/components/forecast-print.test.ts`, `forecast.service.test.ts`, `forecast.queries.test.ts`, `use.forecast.test.tsx` | Query flag, mutation contracts/cache invalidation, edited safety %, FG DTO display, print and UI states. |
| Module docs | `apps/api/docs/application/forecast/others/README.md`, `frontend-integration.md` | Exact endpoint/schema/auth/error contract and frontend integration guidance. |
| API consumer artifacts | `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `docs/testing/forecast-others-fe-uit.md` | Add Others FG requests to existing collection and browser/UI verification checklist. |
| Planning/review evidence | This plan and review evidence under `docs/superpowers/reviews/` if requested by a fixed gate | Record task state, checkpoints, review outcomes, and commit evidence. |

## Global constraints and SOP compliance

- Read and follow `.agents/prompt-execution.md` and `docs/ai-development-flow.md` before implementation. Keep this current branch and do not create/use a worktree.
- No Prisma schema, migration, seed, or backfill change. Validate the existing `FinishGood.is_others`, `FinishGoodForecastParam.safety_percentage`, forecast, and `FGSafetyStock` relations; record Prisma validation/no-migration evidence.
- `packages/shared` remains the only wire-schema source. Extend base Forecast Request/Query/Response schemas only, use `zQueryBool`, and do not introduce route-specific schema mirrors or derived exports.
- Shared contract is the fork point: test and commit the shared schema before backend/frontend consumers. The BE and FE tracks may then proceed independently, but execution remains on this same branch and changes are serialized unless executor policy explicitly supports safe parallel edits.
- All DB reads/writes stay in Forecast service/internal service helpers. Mutations that update Forecast and FGSafetyStock/forecast params use one transaction, are safe against finalized periods, and handlers log activity.
- `is_others` omitted/false preserves normal FG list behavior. `true` returns only eligible, non-deleted FG Others. Keep both auto-run paths excluded and prove it with tests. No RM behavior is changed.
- Safety reserve is `(average direct FG issuance over prior N months × safety_percentage) / 100`, where N is `ForecastSetting.safety_window_months`. Keep manual forecast value unchanged; actionable `need_produce = max(0, final_forecast + safety_reserve - current_stock)`. Propagated DRAFT rows are non-actionable with `need_produce = 0`; FINALIZED rows are not changed by forecast or safety edits.
- Percentage edits update the existing FG parameter and recompute reserve/need for that FG's non-finalized Others periods atomically. The endpoint must reject non-Others targets and require `forecast:fg:adjust`.
- Use existing permission keys only: `forecast:fg:read`, `forecast:fg:adjust`, `forecast:fg:finalize`. FE route, actions and navigation must enforce the matching gates.
- Use real existing `apps/api/.env.test` Postgres/Redis setup through `apps/api/src/test/preload.ts`; do not create a test DB/cache, mock Prisma/Redis, or inline override `DATABASE_URL`/Redis variables. If local service access is sandbox-blocked, request approved escalation for the exact test command.
- Apply `docs/conventions/testing-policy.md`: TDD for shared/API/FE logic; visual/browser verification for UI. Use Bun only. Do not delete or create caches as a workaround.
- API CSV export stays compliant with `backend-export-csv`: CSV default, existing header compatibility for endpoint consumers, UTF-8 BOM + CRLF, row cap, proper escaping, and `is_others` query semantics. Preserve regular FG export behavior.
- Keep FE type-safe and layered (route → query factory → hook/component; service remains below query/hooks), import DTOs directly from `@erp/shared`, and avoid RM service imports. Components should remain within the project advisory size.
- Follow the approved spec's Backend SOP Compliance and Frontend SOP Compliance tables. Full/step execution never waives mandatory security or code-review checkpoints; pause and report findings before making review-requested changes.
- Preserve unrelated worktree changes. Before commit, stage only task-owned paths and inspect staged diff. Commit and push only after security/review approvals and fresh verification.

## Dependencies and checkpoints

1. Prerequisite audit and baseline → 2. Shared contract checkpoint.
3. After contract checkpoint, backend and frontend consumers may proceed without depending on each other's in-progress code. Backend service/route sequence and frontend service/query/UI sequence stay ordered within their tracks.
4. Documentation and Postman are updated alongside the endpoint contract and validated against implementation.
5. Backend/frontend security reviews → user checkpoint for any findings → backend/frontend code reviews → user checkpoint for any findings.
6. Complete gates/browser test → final verification → scoped commit → push current feature branch.

## Tasks

### TASK 1: Establish context, baseline, and no-database-change gate

**Required skills:** `using-superpowers`, `start-feature`, `feature-context-load`, `backend-dev-flow`, `frontend-dev-flow`, `backend-database`, `backend-testing`, `frontend-testing`, `executing-plans`

**Files:** Inspect `apps/api/prisma/schema.prisma`, shared and API Forecast schemas, FG Forecast read/mutation/service/routes/tests, existing Others FE files, sidebar config, and `docs/conventions/testing-policy.md`. No production-code edits in this task.

**Verification:** Prisma schema validation and existing shared/API/FE focused baseline tests. Record exact commands/results here before implementation. No migration or new database/test cache is created.

- [x] Confirm approved spec, current branch, clean/unrelated worktree state, and explicit execution mode/executor. Read execution prompt and all applicable full layer skills before their tasks. Current branch is `feature/forecast-member-order`; mode FULL EXECUTION, executor inline, and user explicitly said “FULL EXECUTION”. Only this spec and plan were untracked; no pre-existing user edits were present.
- [x] Verified existing `FinishGood.is_others`, `FinishGoodForecastParam.safety_percentage`, `FGIssuance`, `Forecast`, `FGSafetyStock`, and `ForecastSetting.safety_window_months` in `apps/api/prisma/schema.prisma`; no schema/migration changes are needed. `cd apps/api && bunx prisma validate` → valid.
- [x] Baseline shared: `cd packages/shared && bun test src/forecast/forecast.schema.test.ts` → 41 pass, 0 fail.
- [x] Baseline API: `cd apps/api && NODE_ENV=test bun test --serial src/test/forecast/forecast.service.test.ts src/test/forecast/forecast.routes.test.ts src/test/forecast/forecast.run.shared.test.ts` → after approved local-service access using existing `.env.test`, 177 pass, 0 fail. Initial sandbox-only attempt failed to connect to existing localhost PG/Redis (`ECONNREFUSED`); no DB/cache was created or cleared.
- [x] Baseline FE: `cd apps/web && bunx vitest run src/test/forecast/others/others.queries.test.ts src/test/forecast/others/use.others.test.tsx src/test/forecast/others/components/columns.test.ts src/test/forecast/others/components/safety-percentage-popover.test.tsx src/test/forecast/components/forecast-print.test.ts src/test/forecast/forecast.service.test.ts src/test/forecast/forecast.queries.test.ts src/test/forecast/use.forecast.test.tsx src/test/forecast/rbac.test.ts` → 70 pass, 0 fail across 9 files.

### TASK 2: Shared Forecast contract and contract checkpoint

**Required skills:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `backend-testing`, `test-driven-development`

**Files:** `packages/shared/src/forecast/forecast.schema.ts`, `packages/shared/src/forecast/forecast.schema.test.ts`, `apps/api/src/modules/application/forecast/internal/forecast.types.shared.ts`, `forecast.mapper.utils.ts`, `apps/api/src/test/forecast/forecast.service.test.ts`; API schema re-export only if needed.

**Verification:** `cd packages/shared && bun test src/forecast/forecast.schema.test.ts && bun run check`; focused API service response test and `cd apps/api && bun run typecheck` prove FG response mapping includes the new field before checkpoint.

- [ ] Add optional `is_others: zQueryBool` query filter; omitted/false keeps existing regular list contract.
- [ ] Add `safety_percentage` to canonical FG request/response schemas with strict numeric validation and existing bounds appropriate to `FinishGoodForecastParam`.
- [ ] Add schema tests for query true/false/omitted and malformed values, safety percentage bounds, and response DTO shape.
- [ ] Add a service test first proving the FG response exposes persisted safety percentage (zero when unset); verify RED before implementing selection/mapping in `FG_SELECT` and `buildForecastResponse`.
- [ ] Complete the minimal response mapping so API typecheck is green before committing this contract checkpoint.
- [ ] Commit only shared contract-owned files as `feat(forecast): extend FG Others contract`; note commit hash here. No empty commit if BE re-export needs no change.

### TASK 3: Backend FG Others read, mapping, and CSV filter

**Required skills:** `backend-service`, `backend-type-safety`, `backend-testing`, `backend-export-csv`, `test-driven-development`

**Files:** `apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts`, `forecast.types.shared.ts`, `forecast.mapper.utils.ts`, `forecast.service.ts`, API schema re-export if required; `apps/api/src/test/forecast/forecast.service.test.ts`, `forecast.routes.test.ts`.

**Verification:** Focused service/routes tests and API typecheck. Assert regular list and export behavior remains unchanged and `is_others=true` yields only eligible FG Others; query/count/sort/pagination and returned safety percentage agree.

- [ ] Add tests first for `is_others` omitted/false/true, soft-deleted/inactive policy, regular/Others isolation, counts, sort and pagination.
- [ ] Extend reader predicates without weakening regular FG filters; inspect every ID query branch (including status/sort branches) and exported CSV query.
- [ ] Select/hydrate `safety_percentage` with zero when unset; load direct FG issuance history and `safety_window_months` only where necessary for Others safety calculations.
- [ ] Preserve regular Forecast FG DTO values and ensure CSV output still satisfies BOM/CRLF/row-cap/export contract.
- [ ] Run `cd apps/api && NODE_ENV=test bun test --serial src/test/forecast/forecast.service.test.ts src/test/forecast/forecast.routes.test.ts` and `bun run typecheck`.

### TASK 4: Backend manual forecast, safety reserve, and parameter mutation

**Required skills:** `backend-service`, `backend-type-safety`, `backend-testing`, `test-driven-development`

**Files:** `apps/api/src/modules/application/forecast/internal/forecast.mutation.shared.ts`, `forecast.service.ts`, existing API test suites, and narrowly scoped internal test file only if needed.

**Verification:** Tests cover direct-issuance safety windows including year boundary, zero history/percentage, current FG stock, manual create/update without auto-run, exact 11-month propagation, repeated edit, DRAFT/ADJUSTED/FINALIZED guards, and transaction rollback/atomicity.

- [ ] Write failing service tests for a FG Others manual update where no forecast row exists; require an ADJUSTED actionable row and input-preserving base/final forecast.
- [ ] Implement prior-N-month direct FG issuance average from `ForecastSetting.safety_window_months`, then reserve quantity and `need_produce = max(0, final_forecast + reserve - current_stock)`. Do not use BOM sales, MAE/Z ratio, or alter `final_forecast`.
- [ ] Persist/update `FGSafetyStock` with reserve quantity and zero system ratio in the same transaction as Forecast changes.
- [ ] Propagate the input base value to exactly 11 following months as DRAFT, `need_produce=0`; do not overwrite ADJUSTED/FINALIZED rows. Repeated edits update only still-DRAFT propagated rows.
- [ ] Add transactional safety-percentage update/recompute for non-finalized Others periods; keep FINALIZED periods unchanged. Validate target `FinishGood.is_others` in service and preserve FG regular behavior.
- [ ] Run focused API service tests and typecheck. Review transaction predicate/locking against concurrent finalization/edit behavior; add tests for race-safe invariants supported by the existing architecture.

### TASK 5: Backend endpoint, authorization, activity log, and API docs

**Required skills:** `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `rbac-permissions`, `module-documentation`

**Files:** `apps/api/src/modules/application/forecast/forecast.controller.ts`, `forecast.route.ts`, `forecast.service.ts`, `apps/api/src/test/forecast/forecast.routes.test.ts`, `apps/api/docs/application/forecast/others/README.md`, `frontend-integration.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`.

**Verification:** Authenticated route integration tests prove valid FG Others update, invalid regular FG target, 401/403 for a non-system principal, validation/status mapping, activity event, and response `safeParse` against canonical shared schema. Validate Postman JSON and module doc integration-ready gate.

- [ ] Add the FG `% Safety` update endpoint with `requirePerm(forecast:fg:adjust)`, strict shared validation, `sendSuccess`, established error mapping, and `logActivity`.
- [ ] Confirm all existing FG mutation routes retain explicit permissions; do not introduce a permission key or RM route change.
- [ ] Add route-level tests with `is_system: false` for denied permission and ensure regular-FG IDs cannot use Others endpoint.
- [ ] Document exact query, response, mutation endpoint, permissions, error/status codes, and sample response from shared contract. Keep docs limited to Forecast Others FG; do not alter RM docs.
- [ ] Add/update Postman requests in the existing collection and validate JSON plus the module-doc response-schema test evidence.
- [ ] Run focused route tests, API check/gate subset, and `git diff --check`.

### TASK 6: Frontend service, query contract, and RBAC transition

**Required skills:** `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`, `rbac-permissions`, `test-driven-development`

**Files:** `apps/web/src/features/forecast/others/others.queries.ts`, `use.others.ts`, Forecast-owned service/query modules under `apps/web/src/features/forecast/`, `apps/web/src/app/(application)/forecast/others.tsx`, sidebar config, FE service/query/hook/RBAC tests.

**Verification:** Focused FE tests prove `is_others=true` is always supplied for Others, FG service/DTO is used, manual/safety/finalize payloads are canonical, cache invalidation covers Others and relevant FG query keys, and route/nav/actions require the correct FG permissions.

- [ ] Add failing tests for Others query filters and cache behavior before changing the RM wiring.
- [ ] Replace RM service/DTO imports with existing FG Forecast service and shared `QueryForecastDTO`/`RequestForecastDTO`/`ResponseForecastDTO`; route all reads through `is_others=true`.
- [ ] Provide the Others safety-percentage action through the new FG endpoint; invalidate Others and affected Forecast FG query namespaces after successful writes.
- [ ] Switch route permission, navigation visibility and action gates to existing FG read/adjust/finalize permissions. Do not modify the RM page/catalog.
- [ ] Ensure API/form boundaries convert inputs to strict numbers and retain explicit `useMutation<ResponseDTO, ApiClientError, RequestDTO>` generics with `useForm*`/`useAction*` naming.
- [ ] Run focused FE logic tests and `cd apps/web && bun run typecheck`.

### TASK 7: Frontend Others presentation, print/export, and UI verification

**Required skills:** `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`, `webapp-testing`

**Files:** `apps/web/src/features/forecast/others/components/index.tsx`, `columns.tsx`, `base-forecast-dialog.tsx`, `safety-percentage-popover.tsx`, `apps/web/src/features/forecast/components/forecast-print.ts`, related FE presentation tests, `docs/testing/forecast-others-fe-uit.md`.

**Verification:** Relevant Vitest tests plus local browser verification of the Others page at desktop and narrow viewport: loading/empty/error, FG identity/columns, manual edit and propagation feedback, safety editor, permissions, pagination/search/status/period, print and CSV.

- [ ] Remove RM-only supplier/MOQ/work-order/open-PO display and print fields; use FG identifiers and applicable Forecast FG information.
- [ ] Preserve manual base forecast editing, safety percentage editor, status/finalization, search/filter/sort/pagination, print and CSV behaviors where supported by FG endpoint.
- [ ] Verify empty/loading/error and denied-permission states; ensure no RM data or regular FG appears in Others.
- [ ] Add UIT checklist covering keyboard labels/focus, responsive layout, print output and browser console/network errors.
- [ ] Run focused tests including `bunx vitest run src/test/forecast/others/others.queries.test.ts src/test/forecast/others/use.others.test.tsx src/test/forecast/others/components/columns.test.ts src/test/forecast/others/components/safety-percentage-popover.test.tsx src/test/forecast/components/forecast-print.test.ts src/test/forecast/forecast.service.test.ts src/test/forecast/forecast.queries.test.ts src/test/forecast/use.forecast.test.tsx src/test/forecast/rbac.test.ts` from `apps/web`; run `bun run test:ui` and complete browser checklist.

### TASK 8: Auto-run regression and full package gates

**Required skills:** `backend-testing`, `frontend-testing`, `verification-before-completion`

**Files:** Existing `apps/api/src/test/forecast/forecast.run.shared.test.ts` and relevant shared/API/FE tests only.

**Verification:** `packages/shared`, `apps/api`, and `apps/web` gates pass; regular Forecast FG and batch/targeted auto-run exclusion remain explicitly tested; web build succeeds.

- [ ] Add/update regression tests proving regular FG list default and both auto-run modes exclude FG Others.
- [ ] Run focused backend suite: `cd apps/api && NODE_ENV=test bun test --serial src/test/forecast/forecast.service.test.ts src/test/forecast/forecast.routes.test.ts src/test/forecast/forecast.run.shared.test.ts`.
- [ ] Run shared gate: `cd packages/shared && bun run gate`.
- [ ] Run API gate: `cd apps/api && bun run gate`.
- [ ] Run FE gate/UI suite: `cd apps/web && bun run gate && bun run test:ui && bun run build`.
- [ ] Run root `bun run check:security` and applicable parity/workflow checks from the repository workflow. Record output and triage only task-related failures.

### TASK 9: Security and code-review gates (mandatory pause points)

**Required skills:** `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `requesting-code-review`, `receiving-code-review`

**Files:** All task-owned changes; review evidence under `docs/superpowers/reviews/` only if required by the review workflow.

**Verification:** Backend and frontend security reviews plus code reviews have no unresolved critical/high findings. Any material finding is reported for user direction before fixes; after approved fixes, rerun impacted tests and repeat review as the workflow requires.

- [ ] Run API security review and FE security review independently; stop at their user-approval checkpoint if findings require changes.
- [ ] Run backend and frontend focused code reviews after tests are green; stop and report findings before applying suggestions.
- [ ] Request a whole-change review using `requesting-code-review`; process feedback with `receiving-code-review` and record dispositions/evidence.
- [ ] Re-run impacted tests and package gates after every accepted fix; do not self-approve review gates.

### TASK 10: Fresh final verification, commit, and push

**Required skills:** `verification-before-completion`, `finishing-a-development-branch`

**Files:** All approved task-owned implementation, tests and docs; plan/spec status updates.

**Verification:** Fresh required gates/tests after review fixes, clean staged-diff inspection, successful commit, successful push to `origin feature/forecast-member-order` (unless the configured upstream has a different explicit current-branch remote, in which case verify before pushing), and a PR opened with base `main`.

- [ ] Inspect `git status --short --branch`, `git diff --check`, full unstaged/staged diffs, and confirm no unrelated path is staged.
- [ ] Run the verification set again after the last code/review change; report exact pass/fail results without treating environmental connection errors as test failures.
- [ ] Commit scoped implementation and docs with a descriptive Forecast Others FG message; update this plan checkboxes/evidence and spec status.
- [ ] Verify current branch and remote/upstream, then push only this feature branch. Confirm pushed commit hash and clean/pending status; do not push `main`.
- [ ] Create a PR from `feature/forecast-member-order` to `main` after push, using the verified behavior and test results in the description. Confirm PR URL and base/head before reporting.

## Final self-review checklist

- [ ] Every implementation task lists required skills, owned files, and concrete verification.
- [ ] Shared contract is checkpointed before consumers; no DB migration task exists.
- [ ] Formula, propagation, finalized-row protection, and FG-only scope match approved spec.
- [ ] Security and code-review gates have explicit pause points; no plan step authorizes bypassing user approval.
- [ ] Commit/push scope is current feature branch only and preserves unrelated work.
