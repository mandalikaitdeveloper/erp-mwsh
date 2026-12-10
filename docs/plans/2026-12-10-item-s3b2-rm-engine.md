# Plan: item slice S3b-2 — RM Recommendation on items (RM_ENGINE mode)

Date: 2026-12-10 · Branch: `feature/item-s3b2-rm-engine` (flow §2.0) · Tier: Full
Modules: [forecast rm-items](../modules/forecast/rm-items/README.md) ([ui](../modules/forecast/rm-items/ui.md),
[api](../modules/forecast/rm-items/api.md), [data](../modules/forecast/rm-items/data.md),
[flow](../modules/forecast/rm-items/flow.md)), [ADR 0029](../architecture/0029-item-key-on-legacy-tables.md),
previous slice [S3b-1 plan](2026-12-09-item-s3b1-rm-recommendation.md) (PR #856, merged 2026-12-09)

## Change brief

S3b-2 moves the RM_ENGINE mode (FG Forecast inactive) of RM Recommendation onto items (README BR22–BR27,
AC27–AC33). The run plans RM items and FG items with "Rencanakan Pembelian" from item issuance and the FG item
issuance × the item recipe (BR23, BR24), and writes item-keyed `rm_forecasts`, `rm_safety_stocks`, and model
decisions (BR22). Master RM and Sementara read those item rows in RM_ENGINE mode instead of the S3b-1 empty table and
Alert (BR3, AC32). The write endpoints (manual update, safety ratio, safety %, reset, bulk reset) already take
`item_id` on the wire since S3b-1, but their services still write old RM rows: S3b-2 moves them to item rows (BR25,
AC29). With FG Forecast active the run answers 409 (BR22, AC33; new, see N1). No Prisma change: the S3b-1 migration
`20261209120000_rm_planning_item_key` already gives `raw_material_forecast_params`, `rm_forecasts`,
`rm_forecast_model_decisions`, and `rm_safety_stocks` their `item_id` uniques (`schema.prisma:2655,2675,2719,2751`;
flow §6.2 step 1). The contract change is one response field (N3). Non-goals: PO and QC (S4), Prodev and
Discontinue (S9), the S12 script, a z value editor (BR25). Legacy RM helpers with callers outside
`forecast/rm` stay (N2). Rollout: drain `RM_FORECAST_RUN` before deploy (README → Rollout).

Codebase findings (2026-12-10, origin/staging `9e74fa0b5`): `run.service.ts:29-34,64` refuses every run
(`RM_ENGINE_NOT_ON_ITEMS`); `run/queue/run.worker.ts:18-26` refuses a queued job; `runRmForecast`
(`internal/rm-forecast.run.shared.ts:806-993`) has no production caller and still reads `rawMaterial`, `rm_stocks`,
`supplierMaterial`, and writes `ON CONFLICT ("rm_id", …)` (`:528,682,742`). `rm-forecast.service.ts:158-218` maps
`item_id` to `rm_slug`, and `rm-forecast.mutation.shared.ts:175-543` and `rm-forecast.reset.shared.ts:232-334` look
up `rawMaterial` by slug. `getForecastRm` (`rm-forecast.read.shared.ts:176`) returns an empty page with FG Forecast
inactive; `buildItemRows` (`:52-156`) hard-codes `mode: "FG_BOM"`, no buffer, and no usage history. Item helpers
that exist: `lockWritableItem(s)`, `findExcludedOthersItemIds` (`rm-write-eligibility.shared.ts:57-108`),
`buildForecastItemKeyWhere`, `lockResetItemForecasts` (`rm-forecast.reset.shared.ts:141-187`),
`loadLiveStockOfItems` (`forecast/internal/forecast.stock.shared.ts:71`), `loadRmForecastBufferContext`
(`buffer/buffer.read.shared.ts:20`, no caller), `fetchPlannedItems` (`rm-planning.item-scope.shared.ts:45`),
`loadItemSalesHistory` (`forecast/internal/forecast.run.shared.ts:673-689`, pattern for item issuance). Web:
Alerts at `features/forecast/rm/components/index.tsx:244-249` and `forecast-rm-tmp-list.tsx:226-231`; service calls
already send `item_id` (`rm.service.ts:107-171`).

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA. One holder holds every position
(mikaeladityan.99@gmail.com); the orchestrator session asks the boundary question at each hand-off.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | mikaeladityan.99@gmail.com | T1–T3 | Ready stop passed (2026-12-09); 2026-12-10 clarifications recorded in README | ARC |
| ARC | mikaeladityan.99@gmail.com | T4–T7, T19–T20 | Start bundle approved, `self-review ARC` row, contract SHA (T5) with the shared gate green and app type errors only in the N3 callers. After both tracks: records (T19) | BE, FE; after T19: QA |
| BE | mikaeladityan.99@gmail.com | T8–T15 | `be` tasks in the ledger, affected tests and API type check green, security evidence file, CODE review `be` APPROVED, merged into `feature/item-s3b2-rm-engine` | ARC for records |
| FE | mikaeladityan.99@gmail.com | T16–T18 | `fe` task in the ledger, affected tests and web type check green, security evidence file, CODE review `fe` APPROVED, merged into `feature/item-s3b2-rm-engine` | ARC for records |
| QA | mikaeladityan.99@gmail.com | T21–T24 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2, in the QA holder's session (flow §1 principle 8). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/forecast/rm-items/README.md` (BR22–BR27, AC27–AC33), `ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-12-09 (README `## Ready`); done before this plan | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied by ARC from the SA hand-off note in README `## Ready` | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in README `## Ready` (2026-12-09), next ARC. SA stops | T2 |
| T4 | docs | ARC | docs | `docs/modules/forecast/rm-items/README.md` (BR22, BR25, AC33, Clarifications 2026-12-10), `api.md` (run rows, error `RM_RUN_FG_FORECAST_ACTIVE`, contract row), `flow.md` (run diagram) | `feature-design`, `module-documentation` | – | Design delta commit before this plan (N1); PLAN review reads it with the plan | T3 |
| T5 | contract | ARC | shared contract | `packages/shared/src/forecast/rm/rm-forecast.schema.ts` (`ResponseForecastRmRunSchema`: `skipped_rms` → `skipped_items`), `packages/shared/src/forecast/rm/rm-forecast.schema.test.ts` | `backend-endpoint`, `backend-testing` | H01, H06, H07 | One contract-lock commit (L111, L522: no path under `apps/api/src/`). `cd packages/shared && bun test src/forecast/rm/rm-forecast.schema.test.ts` (the `skipped_items` case fails first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` with errors only in the N3 callers (L247) | T6 |
| T6 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, `plan-checks.md` greps (N2, N3), every BR22–BR27 and AC27–AC33 maps to a Verification (N6) | T4 |
| T7 | contract | ARC | hand-off | – | none (hand-off) | – | Hand-off message: contract SHA, N3 caller list with type errors, next BE and FE. ARC stops until the T15 and T18 hand-offs | T5, T6 |
| T8 | be | BE | service | `apps/api/src/modules/application/forecast/rm/internal/rm-usage.shared.ts`, `internal/rm-forecast.issuance.shared.ts`, `internal/rm-forecast.bom.shared.ts` (item usage beside the legacy functions, N2), `internal/rm-forecast.run.shared.ts` (N3 caller fix only: `skipped_items`), `apps/api/src/test/forecast/rm/rm-usage.item.test.ts` (new), `apps/api/src/test/forecast/rm/rm-forecast.run.shared.test.ts` and `rm-forecast.run.service.test.ts` (N3 assertions only) | `backend-dev-flow`, `backend-database`, `backend-testing` | A04, D03, D05, D07 | `bun run --cwd apps/api test src/test/forecast/rm/rm-usage.item.test.ts` fails first: AC27 (R1 usage 2026-11 = 40 + 10 + 20 × 2 = 90), AC28 (flagged FG C usage = 15 + 5 = 20), recipe unit conversion, channel sum, Trash and unplanned items excluded; then green; `bun run --cwd apps/api typecheck` green (N3 closed on api) | T7 |
| T9 | be | BE | service | `internal/rm-forecast.run.shared.ts` (item selection, parameters, live stock, lead time from `item_suppliers`, previous models, chunk SQL `ON CONFLICT` on `item_id`, `skipped_items` as SKUs), `internal/rm-forecast.db.shared.ts`, `internal/rm-forecast.types.shared.ts`, `apps/api/src/test/forecast/rm/rm-forecast.run.shared.test.ts`, `rm-forecast.run.lookup-count.test.ts`, `apps/api/src/test/arch/rm-item-readers.arch.test.ts` (engine files into `READERS`) | `backend-database`, `backend-testing` | A04, D03, D05, D07, D09, T09 | `bun run --cwd apps/api test src/test/forecast/rm/rm-forecast.run.shared.test.ts` fails first on items: AC27 end to end (R1 row 2026-11 usage 90), AC28, AC30 (Others item O1 gets no computed row), AC31 (FINALIZED item row unchanged), BR22 (FG item without "Rencanakan Pembelian", Trash item, and old RM rows untouched), BR25 (z value of the row, default without a row); `rm-forecast.run.lookup-count.test.ts` (no N+1, query count per chunk); `bun run --cwd apps/api test src/test/arch/rm-item-readers.arch.test.ts`; `bun run --cwd apps/api typecheck` | T8 |
| T10 | be | BE | jobs, endpoint | `apps/api/src/modules/application/forecast/rm/run/run.service.ts`, `run/run.controller.ts`, `run/run.schema.ts`, `run/queue/run.worker.ts`, `run/queue/run.queue.ts`, `rm-forecast.service.ts` (run wrapper), `apps/api/src/test/forecast/rm/rm-forecast.run.route.test.ts` (replaces `rm-forecast.run.refusal.test.ts`, which is deleted), `rm-forecast.run.service.test.ts`, `apps/api/src/test/lib/activity-logger.act-as.test.ts` (N5: RM run worker actor, RM run enqueue) | `backend-jobs`, `backend-endpoint`, `backend-auth`, `backend-testing` | J01, J02, J03, J04, J05, J06, S01, S02, E01 | `bun run --cwd apps/api test src/test/forecast/rm/rm-forecast.run.route.test.ts` fails first: 401, 403 without `forecast:rm:run`, 404 unknown or Trash `item_id`, 422 non-UUID `item_id`, AC33 (409 `RM_RUN_FG_FORECAST_ACTIVE`, queue empty), 202 with job id; worker: progress, activity log with the actor, lock released in `finally` and on the final attempt, worker refuses without a write when FG Forecast turned active after enqueue (held-lock race, N4, L381, L475); `bun run --cwd apps/api test src/test/lib/activity-logger.act-as.test.ts`; `bun run --cwd apps/api typecheck` | T9 |
| T11 | be | BE | service, endpoint | `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts` (drop the `rm_slug` mapping), `internal/rm-forecast.mutation.shared.ts`, `internal/rm-forecast.reset.shared.ts`, `internal/rm-write-eligibility.shared.ts`, `apps/api/src/test/forecast/rm/rm-forecast.mutation.shared.test.ts`, `rm-write-eligibility.test.ts`, `rm-write-eligibility.race.test.ts`, `rm-forecast.routes.test.ts`, `apps/api/src/test/lib/activity-logger.act-as.test.ts` (N5: RM reset, RM bulk reset) | `backend-endpoint`, `backend-database`, `backend-testing` | A04, A05, D03, D05, E01, S02 | `bun run --cwd apps/api test src/test/forecast/rm/rm-forecast.mutation.shared.test.ts` fails first: manual update and safety ratio write the item `rm_forecasts` row (ADJUSTED), AC29 (safety % 10 → one parameter row with R1 `item_id`; second save updates the same row), BR25 z value read-only (a `/safety-percentage` body with an extra `z_value` saves the safety % and leaves `z_value` of the row unchanged; route and service case), reset and bulk reset touch item rows only (old RM row of the same month unchanged, BR3), FINALIZED item row → 409, 404 unknown `item_id`; `rm-write-eligibility.race.test.ts` held-lock race per write path with a mode gate (L381); `rm-forecast.routes.test.ts` 401, 403, 404, 422; `bun run --cwd apps/api test src/test/lib/activity-logger.act-as.test.ts`; `bun run --cwd apps/api typecheck` | T10 |
| T12 | be | BE | service | `internal/rm-forecast.read.shared.ts` (RM_ENGINE page and detail), `internal/rm-planning.read.shared.ts`, `internal/rm-forecast.mapper.utils.ts`, `apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts`, `rm-forecast.routes.test.ts` (inactive-mode read), `rm-planning.source.test.ts`, `rm-issuance-order.test.ts` (N5, rewritten on items) | `backend-database`, `backend-testing` | A04, D03, D05, D07 | `bun run --cwd apps/api test src/test/forecast/rm/rm-forecast.read.shared.test.ts` fails first: AC32 (old RM X row and item R1 row for 2027-01 → only R1, totals count only R1), RM_ENGINE row shows `monthly_data` and `effective_safety_stock` of the item rows, usage history from item issuance, Sementara (`temporary_view`) reads the same rows, detail read 200 (no 404 in RM_ENGINE); `rm-issuance-order.test.ts` 11 inactive-mode order cases (issuance-mode BR8–BR10, BR12–BR15); `rm-planning.source.test.ts`; `bun run --cwd apps/api typecheck` | T11 |
| T13 | be | BE | service | `apps/api/src/modules/application/forecast/rm/buffer/buffer.read.shared.ts`, `internal/rm-planning.scope.shared.ts`, `internal/rm-planning.buffer.legacy.shared.ts` (only when a caller moves; N2), `apps/api/src/test/forecast/rm/buffer/buffer.apply.test.ts`, `buffer/buffer.sort.test.ts`, `buffer/buffer.finalize.test.ts` (N5, rewritten on items) | `backend-database`, `backend-testing` | A04, D03, D07 | `bun run --cwd apps/api test src/test/forecast/rm/buffer/` fails first on items: BR26 buffer apply AA1, AA3, AA4 (read side and full cycle), BA4, AA7–AA9, BA6 horizon 1, BA7, BA9, AB8, F1 search `%` and `_`; sort BA10, AA10, AA13 regular and Others, Others pagination, no active buffer order, the .5 case SQL vs mapper, AA10 cells and legacy CSV row; `bun run --cwd apps/api test src/test/warehouse/transfer/transfer.cross-module.test.ts` stays green; `bun run --cwd apps/api typecheck` | T12 |
| T14 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; security evidence file `docs/reviews/2026-12-10-item-s3b2-rm-engine-be-security.md`; ledger row `self-review BE`. No full gate here | T13 |
| T15 | be | BE | hand-off | – | none (hand-off) | – | Track branch `feature/item-s3b2-rm-engine-be` → CODE review `be` (codex) APPROVED → merged; next ARC for records. BE stops | T14 |
| T16 | fe | FE | ui, tests | `apps/web/src/features/forecast/rm/components/index.tsx`, `forecast-rm-tmp-list.tsx`, `run-dialog.tsx` (result `skipped_items`), `apps/web/src/test/forecast/rm/components/item-identity.test.tsx`, `index.test.tsx`, `run-dialog.test.tsx`, `forecast-rm-tmp-list.test.tsx`, `apps/web/src/test/forecast/rm/use.rm.test.tsx` (N3) | `frontend-dev-flow`, `frontend-ui`, `frontend-testing` | FT02, FT08, DS-M01 | `bun run --cwd apps/web test:ui src/test/forecast/rm/components/item-identity.test.tsx` fails first (no Alert with FG Forecast inactive; Run visible; RM_ENGINE item row renders SKU, the `FG`/`RM` chip, month values, and "Safety" from the item rows, AC32 on screen, L217); `test:ui` `index.test.tsx`, `run-dialog.test.tsx` (skipped SKUs listed), `forecast-rm-tmp-list.test.tsx`; `bun run --cwd apps/web test:logic src/test/forecast/rm/use.rm.test.tsx`; `bun run --cwd apps/web typecheck`; `bun scripts/check-parity.ts --strict`; each `ui.md` Elements row and permission matrix line marked S3b-2 checked against the component (L230); visual: `/forecast/rm` and Sementara with FG Forecast inactive | T7 |
| T17 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; security evidence file `docs/reviews/2026-12-10-item-s3b2-rm-engine-fe-security.md`; ledger row `self-review FE`. No full gate here | T16 |
| T18 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/item-s3b2-rm-engine-fe` → CODE review `fe` (codex) APPROVED → merged; next ARC for records. FE stops | T17 |
| T19 | docs | ARC | docs | `docs/modules/forecast/rm-items/` (S3b-2 rows `implemented`, `staging` gap for RM_ENGINE removed, `ui.md` Alert row removed), `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (run result `skipped_items`, 409 example), `docs/modules/item/slices-todo.md` (S3b-2 row) | `module-documentation` | – | Links resolve; S3b-2 rows `implemented`; PRD row `qa`, `Next: QA`; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T15, T18 |
| T20 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off message: records commit, next QA. ARC stops | T19 |
| T21 | qa | QA | black box | `docs/qa/2026-12-10-item-s3b2-rm-engine.md` → Black box | `frontend-testing`, `backend-testing` | – | Per `docs/qa/README.md` → Black box testing: one BB case per AC27–AC33 with negative, boundary, and permission cases; live browser QA of `/forecast/rm` and Sementara in RM_ENGINE mode; every row PASS | T20 |
| T22 | qa | QA | white box | `docs/qa/2026-12-10-item-s3b2-rm-engine.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | Per `docs/qa/README.md` → White box testing: one WB row per BR22–BR27 with `path:line` and its test; security evidence files PASS; CODE branch review `APPROVED` | T20 |
| T23 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR has a WB row, every finding has a status; QA final review round `APPROVED` (`.agents/prompt-review.md` → Team mode) | T21, T22 |
| T24 | qa | QA | hand-off | `docs/qa/2026-12-10-item-s3b2-rm-engine.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish` (push + draft PR to `staging` + CI check), end stop to the user. QA stops | T23 |

T5 is the contract lock: one task and one commit. No Prisma change; the inspected models are in the change
brief (flow §6.2 step 1). The `be` track runs one large task per launch (L215): T8; T9; T10; T11; T12; T13.

Notes (only decisions a skill template cannot show):
- N1 (design delta, T4, 2026-12-10). `api.md` and `flow.md` said "FG Forecast active → 409 as today"; on `main`
  the run also ran in FG mode (`fc032c5c9^:apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts:150,204`).
  ARC decision, asked in the start bundle: on items the run answers 409 `RM_RUN_FG_FORECAST_ACTIVE` with FG Forecast
  active (BR22, AC33). BR25 said S3b-2 edits the z value; `main` has no z value writer, so it stays read-only
  (BR25). README → Clarifications → Session 2026-12-10.
- N2 (legacy helpers stay). `fetchBomSalesMap`, `fetchDirectIssuanceMap`, `resolveRmUsageMap`,
  `fetchBomEligibleRmIds`, `findExcludedOthersRmIds`, `loadOperationalRmStock`, and `bufferedNeedProduceSql` have
  callers outside the RM engine: `forecast/discontinue/discontinue.service.ts`,
  `forecast/discontinue/material/material.service.ts`, `inventory/rm/stock/stock.service.ts`,
  `forecast/internal/forecast.stock.shared.ts`, and the tests `forecast/discontinue/discontinue.fixtures.ts`,
  `forecast/forecast.stock.shared.test.ts`, `inventory/fg/builder/builder.bom.test.ts`,
  `qc/handover/handover.receive.test.ts`, `qc/incoming/incoming.decision.test.ts`,
  `warehouse/transfer/transfer.cross-module.test.ts`, `forecast/stock-condition-availability.test.ts`. T8–T13 write
  the item versions beside them (S8 pattern, `flow.md` → Legacy helpers) and change none of these callers. A legacy
  function is removed only when the RM engine was its last caller (`codegraph callers` before the removal).
- N3 (contract callers). T5 renames `ResponseForecastRmRunSchema.skipped_rms`
  (`packages/shared/src/forecast/rm/rm-forecast.schema.ts:232`) to `skipped_items` (`api.md` → Contract changes;
  L516: `processed_rm_count`, `skipped_rm_count`, and the progress fields keep their names). Expected type errors
  after the lock: api `internal/rm-forecast.run.shared.ts:427,992`, `src/test/forecast/rm/rm-forecast.run.service.test.ts:123`,
  `rm-forecast.run.shared.test.ts:404` (T8 fixes them; the `result.skipped_rms` assertions at `:617,1228,1448,1480,1481,1500`
  move in T8); web `src/test/forecast/rm/components/run-dialog.test.tsx:88`, `src/test/forecast/rm/use.rm.test.tsx:110` (T16).
- N4 (run mode gate). The route checks `fg_forecast_active` before the lock and the enqueue (AC33). The worker
  reads the setting again after it takes the run lock and refuses without a write when FG Forecast is active. T10
  tests both: the route case, and a held-lock race that flips the setting while a job waits (L381, L475).
- N5 (S3b-1 restore list, from S3b-1 plan N6). Source `git show 707b0ae79:<path>`; copies in
  `/tmp/item-s3b2-rm-engine/s3b2-restore/`. The copies use `rm_slug` and the removed `fetchRmPlanningScope`, so each
  is rewritten on items, not copied back. Map: `buffer/buffer.apply.test.ts`, `buffer.sort.test.ts`,
  `buffer.finalize.test.ts` (AA4 full cycle) → T13; `rm-issuance-order.test.ts` (11 inactive-mode order cases) → T12;
  `src/test/lib/activity-logger.act-as.test.ts`: RM run worker actor and RM run enqueue → T10, RM reset by RM and RM
  bulk reset → T11. Each rule those tests proved is named in the T10–T13 Verification (L234).
- N6 (coverage). BR22 → T9, T10; BR23 → T8; BR24 → T8; BR25 → T9 (read), T11 (write, AC29); BR26 → T9 (AC30), T13;
  BR27 → T9 (AC31); BR3 in RM_ENGINE → T11, T12 (AC32), T16 (screen). AC27 → T8, T9; AC28 → T8, T9; AC29 → T11;
  AC30 → T9; AC31 → T9; AC32 → T12, T16; AC33 → T10.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC holder; executor claude:sonnet | `feature/item-s3b2-rm-engine` | `packages/shared/src/forecast/rm/` (no route, no path under `apps/api/src/`, L522). Team mode: ARC keeps these after the lock | `apps/web/`, `apps/api/src/` |
| be | BE holder; executor claude:sonnet | `feature/item-s3b2-rm-engine-be` | `apps/api/src/modules/application/forecast/rm/`, `apps/api/src/modules/application/forecast/recipe/recipe-bom.item.shared.ts` (T9 only: export the line-unit ratio step, ARC 2026-12-10), `apps/api/src/test/forecast/rm/`, `apps/api/src/test/arch/rm-item-readers.arch.test.ts`, `apps/api/src/test/lib/activity-logger.act-as.test.ts`, `docs/reviews/2026-12-10-item-s3b2-rm-engine-be-security.md` | `apps/web/`, `packages/`, every N2 caller outside `forecast/rm` |
| fe | FE holder; executor claude:sonnet | `feature/item-s3b2-rm-engine-fe` | `apps/web/src/features/forecast/rm/`, `apps/web/src/test/forecast/rm/`, `docs/reviews/2026-12-10-item-s3b2-rm-engine-fe-security.md` | `apps/api/`, `packages/` |
| docs | ARC (orchestrator session) | `feature/item-s3b2-rm-engine`, after the tracks merge | `docs/modules/forecast/rm-items/`, `docs/prd/README.md`, Postman collection, `docs/modules/item/slices-todo.md`, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | QA holder (new session) | `feature/item-s3b2-rm-engine`, after the records commit | `docs/qa/2026-12-10-item-s3b2-rm-engine.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; user, start bundle 2026-12-10)
- Transport: `orca` (workers through `orca worker-start`; codex reviewers through the CLI, read-only)
- Orchestrator: `claude:opus-5.5` (this session)
- Doc author: `claude:opus-5.5` (this session)
- Doc reviewer: `codex:gpt-6-luna` medium (CLI); fallback `codex:gpt-6.1-terra` high
- Main executor (contract): `claude:sonnet` (Orca worker, `--max-budget-usd 15`)
- Parallel executors: `be = claude:sonnet; fe = claude:sonnet` (Orca workers, `--max-budget-usd 15` each)
- Per-position fields: `SA executor = claude:opus-5.5 (2026-12-09); Contract executor = claude:sonnet; be run shape = pipeline; fe run shape = pipeline; Code reviewer (branch) = codex:gpt-6-luna medium; QA final reviewer = codex:gpt-6-luna medium`
- Code reviewer: `codex:gpt-6-luna` medium (CLI, read-only); fallback `codex:gpt-6.1-terra` high
- Review cap: 3
- Finish: push + draft PR to `staging` + CI check
- GitHub tracking: `yes`
- Team mode: `team` (`docs/team.md` at origin/staging)
- Positions: `SA=mikaeladityan.99@gmail.com; ARC=mikaeladityan.99@gmail.com; BE=mikaeladityan.99@gmail.com; FE=mikaeladityan.99@gmail.com; QA=mikaeladityan.99@gmail.com`
- QA report: `docs/qa/2026-12-10-item-s3b2-rm-engine.md` (README QA scope: S3b-2 black box AC27–AC33, white box BR22–BR27)
- Contract SHA: `7462be55d`
- Fork SHA (track worktrees start here): `48310b0e8` (worktrees `item-s3b-rm-recommendation-be`, `-fe` under `~/orca/workspaces/ERP-FLAMBOYAN/`)
- Base commit: `9e74fa0b5` (origin/staging at branch creation)
- Environment per track (O3, 2026-12-10): contract/feature worktree `item-s3b-rm-recommendation`: dev `flamboyan_s3b2_contract`, test `flamboyan_s3b2_contract_test`, Redis 6382 (no persistence) DB 0 dev / DB 1 test, API port 3310 (owner: contract executor, then the orchestrator in O7). be worktree `item-s3b-rm-recommendation-be` (O5): dev `flamboyan_s3b2_be`, test `flamboyan_s3b2_be_test`, Redis 6382 DB 3 dev / DB 2 test, API port 3311 (owner: be executor). fe worktree (O5): no DB, no Redis; Vitest only. Parallel full suite (O7): test Redis 6380, worker index = worker id. Each index checked with `dbsize` = 0 before use (L105)

## GitHub

- Milestone: #74
- Phase issues: SA #858 (closed at the SA hand-off), ARC #859, BE #860, FE #861, QA #862
- Issues: contract #863, be #864, fe #865, docs #866 (T1–T4 ticked), qa #867
- Branch cleanup: ask after merge (`delete_branch_on_merge` off, `POLICY.md`); a `keep` choice is a ledger `cleanup` row

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus-5.5 | – | copied from README `## Ready` SA hand-off (2026-12-09) | – | PASS: every answer of the 2026-12-09 sessions is in a BR, AC, or `ui.md`; ASSUMPTION rows A1–A3; each AC is a black-box case; every screen has a Screen flow node and an Elements table |
| design delta | T4 | claude:opus-5.5 | `9e74fa0b5` → design commit | codebase check of origin/staging (Explore subagent, read-only) | – | N1: BR22 409, BR25 z value read-only, AC33 added, api.md refusal row `implemented (S3b-1)` |
| review PLAN r1 | – | codex:gpt-6-luna medium | `35d2cd2f5` | `codex exec -s read-only` | 0 | REVISE: F1 medium (BR25 z value read-only had no Verification) accepted, fixed in T11; `docs/reviews/2026-12-10-item-s3b2-rm-engine-plan-r1.md` |
| review PLAN r2 | – | codex:gpt-6-luna medium | `1ad893cf2` | `codex exec -s read-only`, delta round | 0 | APPROVED, no findings; `docs/reviews/2026-12-10-item-s3b2-rm-engine-plan-r2.md` |
| self-review ARC | – | claude:opus-5.5 | `1ad893cf2` | `feature-plan` checklist; `plan-checks.md` greps (`skipped_rms`, Alert text, legacy helper callers: N2, N3); `check:workflow`, `check:plan-gate` | 0 | PASS: every task has Owner, REQUIRED SKILL, Rules, Verification; groups in hand-off order with self-review and hand-off rows; BR22–BR27 and AC27–AC33 mapped (N6); no path in two tracks; lock has no `apps/api/src/` path (L522); PRD row `designed`, `Next: USER`; board `.design-board/item-s3b2.html` |
| start bundle | – | user | `82941c0f5` | AskUserQuestion | – | Approved docs (delta `798ce9997`) and plan; mode 1; executors contract, be, fe = claude:sonnet; N1 confirmed: 409 with FG Forecast active |
| readiness O3 | – | claude:opus-5.5 | `00768a99a` | `createdb` ×4, `redis-server --port 6382`, `.env`/`.env.test` → s3b2 contract DBs, `prisma migrate deploy` (dev, test), `prisma generate`, `bun run build` | 0 | Smoke rows: claude:sonnet orca worker pass 2026-12-05 (Claude 2.1.332, same CLI); codex gpt-6-luna CLI read-only ran PLAN r1, r2 in this session with a clean `git status`. Orca 1.4.300 |
| launch | T5 | claude:sonnet (orca) | `1ae2a6537` → `7462be55d` | dispatch `ctx_1697fc83e3e7`, spec `spec-T5.md`; schema test RED → GREEN; `packages/shared gate`; `check:parity`; api and web `typecheck` | 1→0; 0; 0; api 2, web 0 | succeeded: schema test 49 pass (orchestrator reran: 49 pass), shared gate 3072 pass. Api type errors only in N3 callers: `rm-forecast.run.shared.ts:427,992`, `rm-forecast.run.shared.test.ts:617,1228,1448,1480,1481,1500` (T8). Web typecheck 0: the N3 web fixtures are untyped mocks; T16 still renames them. Transcript: no forbidden command |
| hand-off ARC | T7 | claude:opus-5.5 | `7462be55d` → hand-off commit | PRD row `contract-locked`, `Next: BE, FE`; GitHub #860, #861 comments | – | Contract SHA `7462be55d`; N3 caller list handed to BE (T8) and FE (T16) |
| boundary | – | user | `48310b0e8` | AskUserQuestion | – | 1 = be and fe in parallel |
| fan-out O5 | – | claude:opus-5.5 | `48310b0e8` | `git worktree add` ×2, `bun install`, be env (DB `flamboyan_s3b2_be`, test `_be_test`, Redis 6382 DB 3/2, port 3311, migrate deploy ×2, prisma generate), fe api build (N3 errors only, `dist/rpc.d.ts` emitted), fe web typecheck | 0 | launches: be T8 `ctx_5ec92a99e252` (`spec-be1.md`), fe T16+T17 security `ctx_6fbc0c0f5d41` (`spec-fe1.md`) |
| launch | T8 | claude:sonnet (orca) | `48310b0e8` → `58b8735dd` (be) | dispatch `ctx_5ec92a99e252`, `spec-be1.md`; `rm-usage.item.test.ts` RED → GREEN; `test src/test/forecast/rm/`; api typecheck; `check:parity` | 1→0; 0; 0; 0 | succeeded: 7 usage tests (AC27 = 90, AC28 = 20, unit conversion, FG size, line and channel sum, exclusions), folder 530 pass 0 fail; N3 api callers closed. Orchestrator reran the usage test: 7 pass. New API: `loadItemUsageMap`, `itemUsageTotal` (`rm-usage.shared.ts`), `fetchItemIssuanceMap`, `fetchItemBomUsageMap`. Open: the line-unit ratio step duplicates `forecast/recipe/recipe-bom.item.shared.ts` (DRY) → T9 spec |
| launch | T16, T17 security | claude:sonnet (orca) | `48310b0e8` → `a13b8f352`, `b607f932b`, `7e0d5a7fc` (fe) | dispatch `ctx_6fbc0c0f5d41`, `spec-fe1.md`; item-identity RED → GREEN; test:ui 4 files; test:logic `use.rm.test.tsx`; web gate; verify-greps; `check-parity --strict`; ui.md S3b-2 rows | 1→0; 0; 0; 0; 0; 0 | checkpoint: Alert removed (Master, Sementara), run dialog lists `skipped_items` and stays open until "Tutup" when items were skipped (plan T16 "skipped SKUs listed"; ui.md note in T19), gate 6276 tests; orchestrator reran item-identity + run-dialog: 16 pass. Worker edited two files with python instead of Edit (spec deviation, no effect on the result) |
| security disposition | T17 | claude:opus-5.5 | `7e0d5a7fc` (fe) | `docs/reviews/2026-12-10-item-s3b2-rm-engine-fe-security.md` | – | N1 (nit, `key={sku}`) rejected: `Item.sku` is `@unique` (`schema.prisma`, model Item), one entry per item. Note `columns.tsx:360` (Safety prefers `planning.safety_stock`) → T12 spec. No accepted fix, final fe checks ran green at `a13b8f352`, later commits are docs only → track settled without a continuation launch |
| decision | T9 | claude:opus-5.5 | `58b8735dd` (be) | ownership amendment | – | DRY (AGENTS.md Coding guideline 3): T8 copied the recipe line unit ratio step of `forecast/recipe/recipe-bom.item.shared.ts:80-95`; T9 exports it there and reuses it. be may write that file for this export only |
| decision | T9 | claude:opus-5.5 | `58b8735dd` (be) | worker question `msg_5424b6c58c3f` | A | Delete two cases outside the be write set that call the removed RM-keyed engine: `test/forecast/stock-condition-availability.test.ts:76` (RM run stock from `rm_stocks`; replaced by BR8, ID4) and `test/inventory/fg/builder/builder.bom.test.ts:71` (paired RM planned; removed by ID5). Ownership amended for these two deletions only; `rm-forecast.run.service.test.ts:85` stays with T10 |
| review CODE fe r1 | – | codex:gpt-6-luna medium | `7e0d5a7fc` (fe) | `codex exec -s read-only` | 0 | REVISE: F1 medium (security evidence SHA, ledger rows not visible in the fe worktree) rejected with evidence; F2 low (`key={sku}`) rejected (`Item.sku` `@unique`); `docs/reviews/2026-12-10-item-s3b2-rm-engine-code-fe-r1.md` |
| review CODE fe r2 | – | codex:gpt-6-luna medium | `7e0d5a7fc` (fe) | `codex exec -s read-only`, dispositions round | 0 | APPROVED: F1 and F2 closed; `docs/reviews/2026-12-10-item-s3b2-rm-engine-code-fe-r2.md` |
| self-review FE | T17 | claude:opus-5.5 | `7e0d5a7fc` (fe) | `frontend-security-review` evidence file; affected tests and web gate green at `a13b8f352` | – | PASS: security `Status: PASS`, no open finding; CODE review fe APPROVED (r2) |
| launch | T9 | claude:sonnet (orca) | `58b8735dd` → `75c09fac3`, `95812ca1e` (be) | dispatch `ctx_45b9440ffc63`, `spec-be2.md`; run.shared RED (missing export) → GREEN; lookup-count; arch; `rm/`; `recipe/`; api typecheck; api gate; `check:parity` | 1→0; 0; 0; 1 (T10 case); 0; 0; 0; 0 | succeeded: engine on items (`findEligibleItemsForRun`, `ON CONFLICT` on item keys, `skipped_items` SKUs); FG branch removed, engine refuses 409 `RM_RUN_FG_FORECAST_ACTIVE` with FG Forecast active (message differs from api.md → T10); RM_ENGINE safety stays 0 as on `main` (`fc032c5c9^:…/rm-forecast.run.shared.ts:204`); DRY ratio step exported from `recipe-bom.item.shared.ts` (recipe 108 pass). L234 map in the worker report (`/tmp/item-s3b2-rm-engine/check-t9done.json`). Orchestrator reran: `rm/` 526 pass, 1 fail (`rm-forecast.run.service.test.ts:85`, T10 by plan N4); recipe, arch, two outside files 117 pass; typecheck 0. Deviations: SKILL.md files not read in full; python edits; extra seed in `stock-condition-availability.test.ts` second case (accepted: it replaces the row the deleted case created). Orchestrator error: its first rerun shared the be test slot with the live worker (403→401 flake); rerun alone was clean |
| launch | T10 | claude:sonnet (orca) | `95812ca1e` → `94cbf6a05` (be) | dispatch `ctx_fc21eb16738d`, `spec-be3.md`; route test RED → GREEN; run.service; act-as; `rm/`; api gate; `check:parity` | 1→0; 0; 0; 0; 0; 0 | succeeded: refusal removed; one code and message constant (api.md:88) for route, engine, worker; route 409 before lock and enqueue (AC33), 404 unknown, Trash, unflagged FG, Others; worker body restored (progress, `logActivityFor`, lock release); N4 held-lock race proves the worker refusal with no write. Route test 10 cases (401, 403, 422, 404 ×3, AC33, 202 global, 409 second global, 202 RM and FG). L234: refusal test → route test; `run.service.test.ts:85` → N4 race; AC16 anchor cases moved to `rm-forecast.routes.test.ts`. Orchestrator reran `rm/` + act-as alone: 557 pass, 0 fail. Open for the security checkpoint: the `run()` mode read is `FOR SHARE` in autocommit, so a settings save during a run is not blocked; worker and act-as RED not run separately (worker statement) |
| decision | T11 | claude:opus-5.5 | `94cbf6a05` (be) | worker question `msg_796eaffce319` | yes | Rewrite the one case of `test/forecast/stock-condition-availability.test.ts` that calls `updateManualRmForecast` and `updateSafetyRatioRm` with `rm_slug` onto an RM item; stock rule per BR8 and ID4; ownership amended for that case only |
| launch | T11 | claude:sonnet (orca) | `94cbf6a05` → `bfd352d75` (be) | dispatch `ctx_963fa1b1370c`, `spec-be4.md`; mutation.shared RED (18 assertion fails) → GREEN; eligibility + race; routes; act-as; `rm/`; api typecheck; api gate; `check:parity` | 1→0; 0; 0; 0; 0; 0; 0; 0 | succeeded: manual update, safety ratio, safety % (AC29, BR25 z value read-only with a break-restore check), reset, bulk reset write item rows only (old RM row unchanged, BR3); every T11 write path has a mode gate and a held-lock race case. Legacy removed with no caller left: `lockResetRmForecasts`, `excludedRmIdsOfForecastRows`, `buildForecastRmKeyWhere`, `buildSafetyStockRmResetWhere`; kept with callers: `loadOperationalRmStock`, `assertRmIdWritable`. `stock-condition-availability.test.ts` case rewritten (approved): BR8 live GOOD incl. QC = 70, need 130 (old rule 50/150). Orchestrator reran alone: race + eligibility 5×29 pass; `rm/` + act-as + stock-condition + work-order-source 590 pass, 0 fail. Open: api.md:47 lists 404 for `/bulk-reset` but unknown ids are counted in `skipped_count` (200, unchanged from `main`) → T19 docs fix; `propagateOthersBaseForward` awaits per period in a loop (≤11, pre-existing) → CODE review. Deviations: one test file rewritten with a heredoc; a test command piped to `tail`; no `codegraph init` in the worktree |
| launch | T12 | claude:sonnet (orca) | `bfd352d75` → `7ae97f1ee` (be) | dispatch `ctx_af45b663df56`, `spec-be5.md`; read.shared RED (9 assertion fails) → GREEN; issuance-order; source + routes; `rm/`; api gate; `check:parity` | 1→0; 0; 0; 0; 0; 0 | succeeded: RM_ENGINE page and detail read item rows (S3b-1 empty list and 404 removed); AC32 (only R1, totals R1); `monthly_data` from item rows; usage history 80 = 40 issuance + 40 BOM (issuance-mode BR8, BR10); safety = window average 20, Others × 50% = 10 (issuance-mode BR9) in `planning.safety_stock` and `effective_safety_stock` (web `columns.tsx:360` needs no change); Sementara equals the normal row; default order by usage; `rm-issuance-order.test.ts` restored as 11 item cases with break checks. Orchestrator reran `rm/` + act-as + stock-condition: 609 pass, 0 fail. Buffer and `need_produce` with buffer stay for T13. Deviations: heredoc, python, perl file edits (third launch in a row; lesson candidate) |
| launch | T13 | claude:sonnet (orca) | `7ae97f1ee` → `380b81acc` (be) | dispatch `ctx_d95e4b84a865`, `spec-be6.md`; buffer.apply RED (8 assertion fails) → GREEN; `rm/buffer/`; transfer.cross-module; `rm/`; api gate; `check:parity` | 1→0; 0; 0; 0; 0; 0 | succeeded: buffer on RM_ENGINE item reads (BA3, BA4, BA6, BA7, BA9), `sortBy=need_produce` by the buffered value (BA10, `bufferedItemNeedProduceSql`), legacy `bufferedNeedProduceSql` unchanged (N2); `buffer.apply`, `buffer.sort`, `buffer.finalize` restored on items with three break checks. No case for BA2 anchor and AA6 (anchor groups removed, BR12). Orchestrator reran `rm/`, act-as, stock-condition, transfer.cross-module, builder.bom, `recipe/`, `arch/`: 876 pass, 0 fail. Deviation: SKILL.md read after the code |
