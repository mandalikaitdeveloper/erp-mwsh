# FG Forecast Percentage Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` or `subagent-driven-development` after plan approval and explicit execution-mode selection. Track progress with the checkboxes below. This plan describes implementation work; it intentionally does not include complete implementation code, as requested by the owner.

**Goal:** Implement the approved FG Percentage calculation, repair seed-derived percentages and roles in the dev database, and preserve existing MODEL and RM behaviour.

**Architecture:** Calculate gross demand through separate Main Bottle and Vial pools, then allocate opening FG stock chronologically per SKU. Add an FG-only Percentage branch to the existing runner and preserve shared transaction/finalization protection. Complete the database and shared-contract gates before backend/frontend consumers.

**Tech Stack:** Bun, Prisma 7/PostgreSQL, Hono, BullMQ/Redis, shared Zod, TanStack Start/Query, React, Vitest.

---

## Execution Context

- Execution mode: `FULL EXECUTION` (owner chose `1` on 2026-10-04).
- Initial backend executor: `opencode`; frontend and approved review remediation: `Codex`. Frontend is implemented; browser verification remains explicitly declined.
- Branch: `feature/forecast-percentages`; base/PR target: `main`.
- Approved specification: `docs/superpowers/specs/2026-10-04-forecast-percentage-engine-design.md`, commit `11e65ac7`.
- Existing role commits: `d2db1ef0` (rename), `cabbbf1a` (bootstrap from FG code).
- Worktree/isolation: owner-approved continuation in the existing branch/workspace; preserve unrelated changes.
- Database gate evidence and shared-contract commit: record after Tasks 1–2; consumers cannot start before both gates pass.
- No implementation, database repair or additional commit is authorized by plan authoring alone.

### Approved review remediation — 2026-10-05

Owner approved all review fixes (`oke fixed`, then `continue`). Required skills:
`receiving-code-review`, `systematic-debugging`, BE/FE service/type-safety/testing,
`backend-export-csv`, `module-documentation`, security/code review and
`verification-before-completion`. Execution remains FULL. At 09:07 WIB on
2026-10-05 the owner authorized committing all uncommitted changes, pushing the
branch, opening a PR to `main`, and waiting for CI.

- [x] Fix Percentage net interpretation in table/print/CSV; preserve MODEL/RM/Others.
- [x] Make repair parameters/assignments/verification atomic, ownership-scoped,
  current-status aware, fully previewed and idempotent; real-DB rollback tests.
- [x] Restore whole-group ACUAN diagnostics with list/detail parity.
- [x] Persist null Percentage accuracy error and explain inactive MODEL fallback.
- [x] Lock complete Percentage pool and persist all SQL chunks in one SERIALIZABLE
  transaction; race conflicts return rerun explanation, 501-FG rollback tested.
- [x] Refresh run settings on dialog open; prevent stale/error submission.
- [x] Bind Growth drafts to loaded year; explicit edited blanks save null.
- [x] Add missing Percentage contract docs and local Postman examples.
- [x] Add destructive-test DB/Redis isolation guard after the launcher env incident.
- [x] Record final quality-gate results and unresolved environment prerequisites in
  `docs/superpowers/reviews/2026-10-05-forecast-percentage-remediation.md`.
- [ ] Browser verification: owner declined; remains unverified.

Incident: full-suite launcher initially inherited development env. Process stopped;
owner approved restoring the verified 2026-10-04 23:31 backup after snapshotting
the impacted state. Restore recovered 198 FG, 335 RM, 3 accounts and 360 forecasts.
The restored backup predates the Percentage enum migration; development migration
and repair application are not claimed complete. Redis cache/session data was
flushed and is outside the PostgreSQL backup. See remediation evidence.

Verification: direct scoped API tests (26/26), settings integration (32/32), shared
suite (416/416), FE suite (232 files/1578 tests) passed. Full API rerun starts its
launcher with `NODE_ENV=test` and validates DB/Redis before any reset. Bun 1.3.10
does not support the package script's ignore flag; equivalent suite uses explicit
test paths excluding migration, with migration verified separately.

Final isolated full API result: 2506/2506 PASS across 187 files; unchanged
architecture timeout passed after serializing heavy checks. API/FE builds and
FE check/typecheck PASS. Migration suite: 13 PASS, 2 pre-existing Purchase suite
discovery errors from the configured local role not matching their allowlist;
Percentage enum migration PASS. No ignored env or safety allowlist changed.
Final API typecheck also PASS after guard refinement with 6144 MB heap.

## Owner Corrections — Authoritative Implementation Checklist

These decisions supersede earlier explanations in the conversation. Do not reopen them or accidentally implement an earlier draft.

| Topic | Required behaviour |
|---|---|
| Membership | Explicit Forecast Group and stored role select the calculation. Runtime calculations never infer membership/role from category, type, size, name or code. |
| Main Bottle | Sum eligible Main Bottle historical averages in the group, apply monthly growth, distribute by each member's EDAR. |
| Vial | Its own independent pool: sum eligible Vial historical averages, apply growth, distribute by Vial EDAR. No Main Bottle prerequisite. |
| Atomizer | Receives the grown Main Bottle pool **before EDAR distribution** (option A). Its own sales never supply either pool. |
| Single | Own historical average and compounded monthly growth. Ungrouped FGs are calculated individually. |
| Growth chain | Generate the entire gross horizon first; M2 uses M1's grown pool, M3 uses M2's, and so forth. Stock-adjusted final numbers never feed back into this chain. |
| `base_forecast` | Gross demand **after EDAR distribution**; maps the legacy `net_forecast`/API `gross_forecast` value into the existing FG column. |
| `final_forecast` | Gross minus stock allocated chronologically per FG. Carry unused opening stock into later months. Never restart stock deduction each month. |
| Need Produce | M1 equals already-net `final_forecast`; do not subtract stock again. Later row `need_produce` stays 0 under the existing actionable-month contract. |
| Stock | Existing `FGStock` for the start month, summed by FG across locations. Owner confirmed this is opening Stock Opname. Do not port the legacy latest-snapshot warehouse query. |
| Status | All new rows `DRAFT`; preserve existing `FINALIZED` write protection. Calculate allocation over the complete horizon before skipping finalized writes. |
| Safety | Separate reserve from net final demand using each month's forward window of `min(safety_window_months, remaining produced months)`. No uplift into final. |
| Accuracy | No statistical engine, MAE, MAPE, AUTO selection or threshold evaluation. `absolute_error`/`mape` null; mandatory safety MAE column 0. |
| Activation | Percentage only when FG Forecast is active and configured method is Percentage. Invalid stored inactive/Percentage combination falls back to MODEL with an explanatory message. |
| MODEL/RM | Preserve existing computation, manual edits, safety and RM data sources. RM never selects Percentage from FG settings. |
| Manual edits | Reject manual final/ratio and additional-safety edits on persisted Percentage rows with the approved 409 message. Finalize/reset still work. |
| EDAR | Each eligible Main Bottle set and each eligible Vial set totals 100%, separately. Atomizer/Single do not count. Engine does not normalize EDAR or invent equal shares. |
| Other legacy differences | Growth 0 is flat; missing M1 growth skips, later missing growth truncates. No Hampers mirroring or ACUAN engine. |

## Existing Work and Ownership

- Uncommitted diagnostic work belongs to this task: `settings.diagnostics.engine.ts`, `settings.service.ts`, and `settings.diagnostics.test.ts`. Inspect and test it; do not assume its verification is complete.
- Other existing edits include Percentage configuration activation and FG lifecycle changes. Inspect current `git status`/diff before each shared-file edit and stage only intended hunks.
- Dev role rename was already applied and marked resolved. The original backup is recorded in spec §10.3. Reinspect database state and take a fresh backup before repair.
- Do not execute full `prisma/seed.ts` against dev: it also modifies unrelated master/recipe data. Run the narrowly scoped repair only.
- The pending FG lifecycle migration is separate user work. Do not apply, stage or overwrite it implicitly.

## Global Constraints and Delivery Order

1. Tasks 0 → 1 → 2 are sequential; database verification and the tested shared contract commit precede consumers.
2. After Task 2, backend Tasks 3–6 and frontend Task 7 have disjoint ownership and may proceed concurrently under the selected executor. Shared files have a single owner.
3. Task 8 seed/repair code and Task 9 diagnostics can form separate consumer units; serialize changes in shared settings files.
4. Task 10 dev repair waits for tested seed/repair logic and relevant database gates. Task 11 integrates all tracks.
5. Tests use the real isolated test DB/Redis under `.env.test`; never redirect tests to dev. Test commands that reset the test DB run serially, never concurrently.
6. Services own DB access; pure engine contains no Prisma/HTTP. Preserve typed parameterized SQL, bounded transactions and existing permissions/activity logging.
7. Existing tests, quality gates and hooks remain enabled. Review findings are checkpointed according to the selected execution mode.
8. Commits are coherent task units. Inspect status, diff and recent log before each commit; do not push or create a PR without permission.

## File and Responsibility Map

| Files | Responsibility |
|---|---|
| `apps/api/prisma/schema.prisma`; new enum migration | Persist result marker `PERCENTAGE` without changing statistical models. |
| `packages/shared/src/enums.ts`; FG/RM/settings schemas | Result enum versus allowed run models, activation validation, optional skip details. |
| New `apps/api/src/modules/application/forecast/forecast.percentage.engine.ts` | Pure gross pools, stock allocation and per-period safety result. |
| `forecast/internal/forecast.run.shared.ts`, `forecast.types.shared.ts`, `forecast.db.shared.ts` | Method dispatch, bulk loading and existing transactional persistence. |
| `forecast/internal/forecast.mutation.shared.ts` | Row-based edit rejection for Percentage only. |
| FG settings/run/table components; RM run dialog | Activation/form behaviour, Percentage display and statistical option filtering. |
| New `apps/api/prisma/seed-data/forecast-percentages.ts` | Typed fraction-to-percentage-point conversion shared by seed and repair. |
| New `apps/api/scripts/repair-forecast-percentage-data.ts` | Narrow dry-run/apply entry for seed-derived dev data, no unrelated reseeding. |

Paths in the task sections below are repository-relative.

### Task 0: Baseline and contract documentation
**REQUIRED SKILL:** `feature-context-load`, `module-documentation`, `verification-before-completion`.

**Owner:** coordinator. **Dependencies:** plan approved; explicit mode and executor recorded.

- [ ] Inspect current status, spec and relevant neighbours; record the production-source baseline and distinguish existing diagnostic edits from unrelated user work.
- [ ] Record focused pre-change MODEL/RM fixtures with expected numeric outputs, excluding timestamps/generated IDs from comparisons. Percentage settings deliberately change FG dispatch, so compare MODEL with MODEL, and RM under both FG method settings.
- [ ] Create `apps/api/docs/application/forecast/percentage/README.md` and `frontend-integration.md` describing approved changes to existing endpoints; create `docs/testing/forecast-percentage-fe-uit.md` as the browser checklist.
- [ ] Capture existing permissions/status contracts: FG enqueue/run status, settings PUT, manual-update and safety-ratio. Keep their permission keys and activity calls.

**Verification:** inspect documents against existing routes; `git diff --check`. Baseline from `apps/api`: `bun test --serial --timeout 60000 src/test/forecast/forecast.run.shared.test.ts src/test/forecast/rm/rm-forecast.run.shared.test.ts`. Investigate any failure before implementation.

### Task 1: Database prerequisite — result enum
**REQUIRED SKILL:** `backend-database`, `backend-type-safety`, `backend-testing`.

**Files:** `apps/api/prisma/schema.prisma`; create a new migration `add_forecast_percentage_model`; test `apps/api/src/test/migration/forecast-percentage-model.test.ts`.

- [ ] Add a migration test asserting existing enum values remain and `PERCENTAGE` is added, with existing FG/RM rows preserved.
- [ ] Add only the enum result marker. No changes to RM columns/defaults, eligibility enums or indexes; current group/month indexes serve the new queries.
- [ ] Generate Prisma client and verify migration in the isolated test database. Record pending unrelated migration handling rather than blindly deploying all pending dev migrations.
- [ ] Commit the database unit and record evidence in this plan.

**Verification:** from `apps/api`, `bunx prisma validate`, `bunx prisma generate`, `bun test --serial src/test/migration/forecast-percentage-model.test.ts`; root `bun run check:parity` after the shared enum aligns in Task 2. Arrange a coherent database/shared commit if hooks require parity at every commit.

### Task 2: Shared contract gate
**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `backend-testing`.

**Files:** `packages/shared/src/enums.ts`, `forecast/forecast.schema.ts`, `forecast/rm/rm-forecast.schema.ts`, `forecast/settings/settings.schema.ts`; corresponding existing shared tests.

- [ ] Add RED cases: response accepts `PERCENTAGE`; FG/RM run-request `model_used` rejects it; inactive FG plus Percentage settings fails on `forecast_method`; active Percentage succeeds.
- [ ] Add Percentage to the persisted/response enum. Define a canonical statistical-model subset and paired schema/type for request consumers; reuse it in FG/RM request fields and frontend option lists. Do not widen `ForecastModelKey` used by the statistical engine.
- [ ] Add optional `skipped_details` with typed reason validation covering existing and Percentage reasons. Existing responses without it still parse.
- [ ] Keep the response envelope, query fields, settings history and permissions compatible. No local frontend wire mirrors.
- [ ] Run shared gates, commit the contract and record the SHA for both consumers.

**Verification:** from `packages/shared`, `bun run check` and `bun test`; root `bun run check:parity`. Dependent API consumers must typecheck after enum expansion; request types must never send the result marker into the statistical engine.

### Task 3: Pure Percentage engine
**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`.

**Files:** create `apps/api/src/modules/application/forecast/forecast.percentage.engine.ts` and `apps/api/src/test/forecast/forecast.percentage.engine.test.ts`.

- [ ] Define typed inputs: eligible members (FG/group IDs, role, EDAR, historical average, opening stock, safety percentage), chronological periods/growth, safety window. Output rows include gross base, net final, gross trend, M1 need, per-period safety and skip reason.
- [ ] Write failing tests for separate pools and Atomizer derivation using the spec worked example; use a deliberately unrelated Atomizer historical average to prove it never supplies the pool.
- [ ] Test gross chaining and per-SKU stock consumption: gross `1000/1400/1200`, opening stock `2000` → final `0/400/1200`. Also test unsorted input periods, stock larger than horizon demand, negative opening stock clamped to zero, and stock never reducing future gross pools.
- [ ] Implement the approved two-pass calculation: first full gross series, then chronological allocation per FG. Do not round intermediate pools or normalize EDAR.
- [ ] Test Single, ungrouped FG, grouped missing role, empty Main Bottle source for Atomizer, Vial-only group, multiple Atomizers, missing growth and configured zero. Zero/no-history skip uses the initial source; growth -100 still produces legitimate zero rows rather than retroactively skipping.
- [ ] Test forward net-final safety windows including short tails; no MAE/MAPE calls or values.

**Verification:** from `apps/api`, `bun test --serial src/test/forecast/forecast.percentage.engine.test.ts`; compare the exact arithmetic with spec §4. Commit the engine unit.

### Task 4: FG runner dispatch and loading
**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`.

**Files:** `apps/api/src/modules/application/forecast/internal/forecast.run.shared.ts`, `forecast.types.shared.ts`, `forecast.db.shared.ts`; create `apps/api/src/test/forecast/forecast.percentage.service.test.ts`.

- [ ] RED: settings select Percentage only when FG active; invalid stored inactive/Percentage combination follows existing MODEL calculations with an explanatory message.
- [ ] Read method/settings once, preserve MODEL's existing selection/loading path and 14-month history, and dispatch Percentage before statistical candidate calculation.
- [ ] Load group/role/EDAR data for Percentage with typed Prisma projections; bulk-load the `N` issuance periods and start-month stock. Read monthly growth through the typed DB delegate. No per-FG DB query loop.
- [ ] A targeted Percentage run resolves the FG's group, loads all eligible non-Others members, and writes the entire group; ungrouped FG runs alone. Missing/ineligible target retains the existing 404 behaviour.
- [ ] Missing M1 growth returns an explanatory zero-write result with skip details. Truncated later horizons leave subsequent existing result rows untouched.
- [ ] Keep existing BullMQ queue/worker, polling contracts, locking and activity boundaries; do not add an import pipeline or new endpoint.

**Verification:** from `apps/api`, `bun test --serial --timeout 60000 src/test/forecast/forecast.percentage.service.test.ts src/test/forecast/forecast.run.service.test.ts src/test/forecast/forecast.run.worker.test.ts`.

### Task 5: Persist net results and per-period safety without MODEL drift
**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`.

**Files:** existing FG `forecast.run.shared.ts`; existing `forecast.run.shared.test.ts`; new Percentage service tests from Task 4.

- [ ] RED integration assertions for gross base, net final, M1 need equal to net final, all DRAFT, result marker, null metrics and separate safety rows.
- [ ] Extend only FG batch typing with optional precomputed final and per-period Percentage safety data; keep MODEL batch values unchanged and statistical model keys narrow.
- [ ] In `processRunChunk`, choose Percentage persistence by its result marker. Use calculated final directly, store zero manual ratios and use final for M1 need; do not call the stock-subtraction helper again.
- [ ] Percentage safety uses the row's own forward window. Preserve MODEL's per-FG safety seed path.
- [ ] Clear stale additional-safety ratios when replacing a MODEL draft with Percentage, including the existing safety upsert update branch; preserve MODEL upsert semantics otherwise.
- [ ] Retain row locks, transaction timeout, affected-row filtering and `FINALIZED` guard. Allocation includes every generated period, but finalized forecast/safety rows remain untouched on write.
- [ ] Test more than one write chunk, per-SKU stock independence, rerun determinism, MODEL→Percentage→MODEL draft replacement, and finalized-row preservation.

**Verification:** focused service tests plus existing FG run/shared/service suites. Commit Tasks 4–5 as one coherent integration unit if the runner cannot operate between them.

### Task 6: Mutation guards and existing route contracts
**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`.

**Files:** `apps/api/src/modules/application/forecast/internal/forecast.mutation.shared.ts`; existing FG route/run/settings route tests; `forecast.percentage.service.test.ts`.

- [ ] RED: direct final edit, manual ratio and additional safety return 409 for a Percentage row, with no writes. MODEL and Others mutations retain their existing outcomes.
- [ ] Include `model_used` in the locked row projection and apply the approved guard against that stored row, not the current global method. Existing Percentage rows remain protected after settings switch.
- [ ] Verify existing run-request validation yields 422 for `model_used: PERCENTAGE`, settings invalid inactive combination yields 422, permitted async enqueue remains 202, and existing 401/403 coverage still passes.
- [ ] Verify finalize/reset operate on Percentage rows using existing paths and permissions.

**Verification:** from `apps/api`, `bun test --serial --timeout 60000 src/test/forecast/forecast.routes.test.ts src/test/forecast/settings/settings.routes.test.ts src/test/forecast/forecast.percentage.service.test.ts`. Commit the guard unit.

### Task 7: Frontend consumer track
**REQUIRED SKILL:** `frontend-schema-dto`, `frontend-query-hooks`, `frontend-ui-design`, `frontend-type-safety`, `frontend-testing`.

**Files:** FG `components/run-dialog.tsx`, `components/forecast-month-cell.tsx`, `components/columns.tsx`, `components/safety-ratio-state.ts`; settings `global-settings-panel.tsx`, `engine-settings-section.tsx`; RM `components/run-dialog.tsx`; their existing tests under `apps/web/src/test/forecast/`.

- [x] Import statistical model options from the shared subset in both FG/RM dialogs. Never offer `PERCENTAGE` as a run model.
- [x] Use existing settings query/hook to determine FG method, hide statistical choices and omit `model_used` from Percentage submissions. Keep MODEL payloads unchanged.
- [x] Explain that per-FG Percentage run recalculates the group and may replace non-final drafts; display Percentage result labels and gross/net tooltip meanings.
- [x] Disable Percentage selection when FG inactive, expose the validation error, and replace the obsolete toggle helper text. Do not silently switch methods or change RM's toggle behaviour.
- [x] Disable edit controls on persisted Percentage rows, including additional safety; leave MODEL and Others interaction unchanged. Backend remains authoritative.
- [x] Render optional skip details from the shared contract. Missing details on existing MODEL/RM responses remain compatible.
- [x] Update existing behavioral tests. Full FE suite: 231 files / 1566 tests PASS; check/typecheck/build PASS; security and code reviews found no issues. Owner approved security at 22:55 WIB and code review at 23:14 WIB.
- [ ] Browser evidence for active/inactive settings, MODEL/Percentage dialogs, gross/net cells, read-only permissions, loading/error states and responsive/keyboard navigation — explicitly skipped by owner at 22:53 WIB; matrix retained in the UIT report.

**FE handoff:** Implementation and automated verification complete; browser evidence is not claimed. Owner authorized using the workspace shared contract at 22:45 WIB while the backend track remained active. Evidence: `docs/testing/forecast-percentage-fe-uit.md` and `docs/superpowers/reviews/2026-10-04-forecast-percentage-fe-security-evidence.md`. No FE commit/push performed by this executor.

**Verification:** from `apps/web`, `bun run test src/test/forecast/`, `bun run check`, `bun run build`; UIT evidence in `docs/testing/forecast-percentage-fe-uit.md`. No FE wire schema copies or transport changes unless tests show a real mapping need.

### Task 8: Fix seed scale through a reusable typed conversion
**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`.

**Files:** create `apps/api/prisma/seed-data/forecast-percentages.ts`; modify `apps/api/prisma/seed.ts`; create `apps/api/src/test/forecast/settings/forecast-percentages.seed.test.ts`.

- [ ] RED unit tests: legacy fractions EDAR `0.6`→60, ACUAN `0.35`→35, safety `1.25`→125, zero and nullable ACUAN preserved, non-eligible seed EDAR zeroed.
- [ ] Parse fixture data with typed validation; centralize conversion without mutating `fg.json` or scaling already-point input from ordinary API paths.
- [ ] Use converted values for FG parameter writes and the bootstrap seed input. Preserve unrelated master/recipe seed behaviour.
- [ ] Test all actual fixture Main Bottle/Vial sets: eligible totals exactly 100% in integer basis points; inactive members EDAR 0. Keep the role-from-code seed tests.

**Verification:** from `apps/api`, `bun test --serial src/test/forecast/settings/forecast-percentages.seed.test.ts src/test/forecast/settings/forecast-groups.seed.test.ts src/test/forecast/settings/settings.bootstrap.test.ts`.

### Task 9: Finish the existing per-role EDAR diagnostic changes
**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`.

**Files:** `settings/settings.diagnostics.engine.ts`, `settings/settings.service.ts`, `src/test/forecast/settings/settings.diagnostics.test.ts`, `settings.service.test.ts`.

- [ ] Review the three retained working-tree diffs; use them as unfinished work rather than restarting or trusting old evidence.
- [ ] Cover 60/40 Main Bottle and 70/30 Vial as two valid 100% pools; invalid totals name the failing role; non-eligible/Atomizer/Single shares do not count.
- [ ] Align SQL warning counts with detail diagnostics and update intentional old tests that summed different roles together. Preserve ACUAN diagnostics because ACUAN calculation is outside scope.
- [ ] Keep save-time incomplete configuration permissive. No automatic normalization or status-triggered balancing is introduced; corrected seed/dev sets meet 100% and subsequent invalid edits retain explicit diagnostics.
- [ ] Document that aggregate group totals may legitimately be 200%; they are not the basis of EDAR readiness checks.

**Verification:** from `apps/api`, `bun test --serial --timeout 60000 src/test/forecast/settings/settings.diagnostics.test.ts src/test/forecast/settings/settings.service.test.ts src/test/forecast/settings/settings.routes.test.ts`. Commit the diagnostic unit only after list/detail parity passes.

### Task 10: Narrow repair script and dev application
**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`, `verification-before-completion`.

**Files:** create `apps/api/scripts/repair-forecast-percentage-data.ts`; create real-DB test `apps/api/src/test/forecast/settings/forecast-percentages.repair.test.ts`; `apps/api/README.md` for commands.

- [ ] Separate typed repair logic from CLI entry so tests call it with the real test client. Dry-run is default; `--apply` is explicit. Never import the full seed entry.
- [ ] Restrict repairs to fixture codes and seed-managed assignments. For each percentage field independently, convert only if its DB value still equals the original fraction; preserve user-edited/already-converted fields and non-fixture FGs. Restrict zeroing inactive EDAR to those scoped rows.
- [ ] Apply parameter conversion and forecast-group seed assignment in one transaction using existing `buildForecastGroupSeedPlans`/`applyForecastGroupSeedPlans`; preserve user-owned groups, status, growth configuration and existing forecast results.
- [ ] Include before/after report, exact-point comparison, changed counts and per-role eligible totals. Test repeated apply makes no changes, partial conversion, user-edited value, user-owned group and rollback on verification failure.
- [ ] Before dev application, reinspect `.env` target and pending migrations; take a fresh custom-format `pg_dump`, verify it with `pg_restore --list`, then run dry-run and inspect report.
- [ ] Execute the approved repair on dev only after tests pass. Verify expected Main Bottle/Vial/Atomizer/Single roles, converted seed fields, eligible role totals of 100%, inactive seed EDAR 0, untouched non-fixture/user-edited rows and unchanged FG/RM forecast results. Record fresh counts rather than assuming earlier 168/30 counts still hold.

**Verification:** from `apps/api`, `bun test --serial src/test/forecast/settings/forecast-percentages.repair.test.ts`; then `bun scripts/repair-forecast-percentage-data.ts` and `bun scripts/repair-forecast-percentage-data.ts --apply` against inspected dev configuration. Persist a before/after report, backup path and idempotence result. No new env variable required.

### Task 11: Integration, regression and documentation closure
**REQUIRED SKILL:** `backend-testing`, `frontend-testing`, `module-documentation`, `verification-before-completion`.

**Files:** existing FG/RM run/shared/service/route tests, spec/plan, root `CHANGELOG.md`, percentage API docs, global Postman collection, UIT report.

- [ ] Run captured MODEL fixtures through unchanged MODEL mode and compare numeric results with Task 0; assert RM results remain identical under MODEL/Percentage FG settings. Explicitly exclude timestamps/IDs, not business fields.
- [ ] Validate a real completed worker response, FG list/detail and serialized Percentage rows with shared schemas; confirm no metric/uplift/double stock deduction and per-period safety writes.
- [ ] Exercise both manual guards, activation and finalize/reset end to end. No Prisma mocks; narrow engine call spy only if needed and restore it immediately.
- [ ] Update API docs/Postman for existing endpoints, result enum, optional skip details, settings 422 and row-edit 409. Mark matching documentation tasks complete; record reviews separately.
- [ ] Complete changed-file backend/frontend security reviews, then code-quality and whole-change review; stop at required review checkpoints. Record base/spec/contract SHAs and inspected working-tree scope.
- [ ] Run required final gates serially enough to avoid the previously observed memory/architecture-test contention. Do not bypass hooks or lower timeouts to hide failures.

**Final commands:** root `bun run check:parity`, `bun run check:security`, `git diff --check`; shared `bun run check` and `bun test`; API `bun run typecheck`, `bun run check`, `bun run test`, `bun run test:migration`, `bun run build`; web `bun run typecheck`, `bun run check`, `bun run test`, `bun run build`. If API typecheck hits the documented heap limit, rerun via `NODE_OPTIONS=--max-old-space-size=6144 bun run typecheck` and report the resource issue accurately. Browser evidence remains mandatory for affected screens.

## SOP Compliance and Skill Ownership

| Rule | Applicability and implementation obligation |
|---|---|
| Shared schemas/base pairs (R005/CS1) | Task 2 owns canonical enums/DTOs; backend re-exports; consumer picks remain inline. |
| Strict schemas/no coercion (R009/F007) | Task 2 strict JSON contracts; Task 7 numeric form boundary; no wire mirrors. |
| Service-only DB access (D1) | Tasks 4–6 services/internal service helpers access typed DB; Task 3 is pure. |
| Transactions and SQL (R003/R007) | Task 5 retains locking and parametrized upserts; Task 10 repair is one transaction with scoped rows and rollback verification. |
| Logging/response/routes (R002/R004/R006) | Task 6 preserves existing handlers, logging, named `sendSuccess` and route middleware; no new route registration. |
| Layers/naming/cycles (L1–L3/N1/N2/B1/C1/C2/S1) | New pure engine colocated with forecast engine, no repository layer/cross-feature service import. |
| Index design | Task 1 inspects existing group/period/FG indexes; enum addition adds no query column. |
| HTTP errors | Task 6 covers existing 401/403/404, contract 422 and approved mutation 409. |
| Backend type safety (R001/R008) | All BE tasks require generated types, typed raw rows and explicit result types; no `any` or unchecked JSON casts. |
| Backend testing | Tasks 0–6 and 8–11 meaningful RED/GREEN and real Postgres/Redis route/service coverage. |
| Import pipeline | N/A: no import endpoint; existing run queue remains and is regression-tested. |
| Export CSV | No new export endpoint or CSV format. Task 11 checks existing generic FG export parses/stores correct gross/net values; load `backend-export-csv` if exporter changes are needed. |
| FE type safety (F001/F006) | Task 7 uses shared DTOs and narrowed errors, no escapes. |
| Hook naming/generics (F002/F004) | Task 7 reuses settings factories and run mutation hooks; keep explicit response/error/request types. |
| Component size (F003 advisory) | Existing small leaf components only; load `component-refactoring` if a touched file exceeds 400 lines. |
| FE schema mirrors/layers/naming (F005/FS1/FL1–FL3/FN1) | Shared imports, settings hook reuse, no cross-feature service import, existing leaf paths. |
| UI verification | Task 7/11 existing behavior tests plus browser/keyboard/responsive evidence; semantic tokens and shadcn primitives. |
| Permissions | No key or permission-rule change. Preserve existing guards; load `rbac-permissions` if a permission boundary needs modification, rather than treating UI as authorization. |
| Security/review | Task 11 loads `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review`, `requesting-code-review`; review fixes use `receiving-code-review`. |

## Self-review and Execution Handoff

- Formula/field mapping, separate Vial pool, Atomizer source, gross chaining and repeated stock allocation: Tasks 3–5.
- Active FG restriction, no metrics, group targeted runs and empty/truncated horizons: Tasks 2–4, 6–7.
- Persisted-row guards, DRAFT/finalization and per-period net safety: Tasks 5–6.
- MODEL/RM compatibility, enum isolation and permission retention: Tasks 0–2, 6–7, 11.
- Seed scaling, dev correction and per-role EDAR readiness: Tasks 8–10.
- Documentation, browser verification and quality gates: Tasks 0, 7, 10–11.
- Explicit incomplete state: implementation/verification checkboxes are pending; previous interrupted work is not marked complete.

After the owner approves this plan, ask: **Execution mode? 1 = FULL EXECUTION, 2 = STEP-BY-STEP.** Record the answer, then resolve executor/worktree preference. Do not infer either choice from earlier commit permissions or from “Continue”.
