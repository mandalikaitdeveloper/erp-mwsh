# Plan: apply the RM forecast buffer to the Forecast RM M1–Mn

Date: 2026-11-04 · Branch: `feature/forecast-buffer` (flow §2.0; user chose the PR #195 branch) · Tier: Full
Modules: [forecast/buffer → apply.md](../modules/forecast/buffer/apply.md) (approved 2026-11-03, DESIGN r2 APPROVED; BA10 added 2026-11-04 by user decision)
Previous plan on this branch: [2026-11-03-forecast-buffer](2026-11-03-forecast-buffer.md) (CRUD, implemented)

## Change brief

While FG Forecast is inactive, every monthly final forecast of an `RM_ENGINE` RM includes the
active buffer at read time ([apply.md → Business rules](../modules/forecast/buffer/apply.md#business-rules)).
Total Need, the Recommendation, `need_produce`, the `need_produce` sort, the reports, and the
CSV follow. Finalized months read a snapshot taken at finalize. The Forecast RM month cell shows
a buffer marker and a popover; the "Buffer aktif" chip hides while FG Forecast is active.

Non-goals: no engine change (stored `base_forecast`, `final_forecast`, MAPE stay); no buffer in
`FG_BOM` mode or for anchor group RM; no safety stock change; no new CSV column.

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T9 | contract | migration | `apps/api/prisma/schema.prisma` (`RMForecast.buffer_percentage_snapshot Decimal? @db.Decimal(5, 2)`), `apps/api/prisma/migrations/<ts>_rm_forecast_buffer_snapshot/migration.sql` (column + CHECK `rm_forecasts_buffer_percentage_snapshot_check`), `apps/api/src/test/migration/rm-forecast-buffer.test.ts` (extend) | `backend-database` | D01, D07, D13 | Two phases (`orchestrator` O4; ONE `--create-only` call, L072): schema edit → main session `migrate dev --create-only` → worker adds the CHECK, applies, compares `_prisma_migrations.checksum` with `shasum -a 256` of the file. From `apps/api`: `env DATABASE_URL=<contract dev> bunx prisma migrate deploy`; `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test> bunx prisma migrate deploy`; `bun run test:migration` (new cases fail first: column nullable Decimal(5,2), CHECK rejects 0 and accepts null) | – |
| T10 | contract | shared contract | `packages/shared/src/forecast/rm/rm-forecast.schema.ts` (row `forecast_buffer` nullable object `{ name: string \| null, percentage: number }` optional; month `buffer_percentage` number nullable optional, `buffer_quantity` number optional), `packages/shared/src/forecast/rm/rm-forecast.schema.test.ts`, `packages/shared/src/forecast/rm/buffer.schema.ts` (pure `applyRmForecastBuffer(final, base, percentage)` → `{ final, buffer_quantity }`, N1) + `buffer.schema.test.ts` | `backend-endpoint`, `backend-testing` | H01, H06 (L034: no `.strict()` response) | `bun run --cwd packages/shared test` (fails first: old responses without the new fields still parse; new fields parse; BA3 table: 1,200/1,000/10 → 1,300/100; base 0 → unchanged/0; rounding half up); `bun run --cwd packages/shared gate`; `bun run check:parity` | T9 |
| T11 | be | service (read) | `apps/api/src/modules/application/forecast/rm/buffer/buffer.read.shared.ts` (new: `loadRmForecastBufferContext(db, fgForecastActive)`, `resolveMonthBufferPercentage`), `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts`, `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts` (list + detail: context once per request, mapper resolver, `sourceMonthly` over all `readMonths`), `apps/api/src/test/forecast/rm/buffer/buffer.apply.test.ts`, `apps/api/src/test/forecast/rm/rm-forecast.mapper.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | A04, D09, H06, T01, T09 | `bun run --cwd apps/api test src/test/forecast/rm/buffer/ src/test/forecast/rm/rm-forecast.mapper.test.ts src/test/forecast/rm/rm-forecast.read.shared.test.ts src/test/forecast/rm/rm-planning.read.test.ts` (fail first: AA1, AA2, AA3, AA4 read side, AA6, AA7, AA8, AA9, BA9 preview month, BA6 horizon 1 with M2 buffered in `sourceMonthly`, AB8 999.99%; one buffer query per request, N2) | T10 |
| T12 | be | service (finalize) | `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mutation.shared.ts` (finalize sets, unfinalize clears the snapshot, N3), `apps/api/src/test/forecast/rm/rm-forecast.mutation.shared.test.ts` | `backend-database`, `backend-testing` | D03, D12, D14, T07 | `bun run --cwd apps/api test src/test/forecast/rm/rm-forecast.mutation.shared.test.ts src/test/forecast/rm/buffer/` (fail first: AA5; AA4 full cycle; AB6; AB7 held-lock race: buffer activation waits on finalize, snapshot equals the buffer read inside the finalize transaction, guard removed once) | T11 |
| T13 | be | scope SQL (sort) | `apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts` (`persisted_need` → buffered expression when FG Forecast is inactive, N4), `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts` (Others `sortBy=need_produce` branches, N4), `apps/api/src/test/forecast/rm/rm-planning.scope.test.ts`, `apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts` | `backend-database`, `backend-endpoint`, `backend-testing` | D04, D05, D09, T02 | `bun run --cwd apps/api test src/test/forecast/rm/rm-planning.scope.test.ts src/test/forecast/rm/rm-forecast.routes.test.ts src/test/forecast/rm/buffer/` (fail first: AA13 regular and Others; AA10 report and CSV cells equal list values; no buffer → order equals today); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` | T12 |
| T14 | fe | ui (month cell) | `apps/web/src/features/forecast/rm/components/forecast-month-cell.tsx`, `apps/web/src/test/forecast/rm/components/forecast-month-cell.test.tsx` | `frontend-ui`, `frontend-testing` | DS-N01–N04, FU04, FT02 | `bun run --cwd apps/web test:ui src/test/forecast/rm/components/forecast-month-cell.test.tsx` (fail first: AA11 marker "B +10%" only when `buffer_quantity > 0`; popover text "Forecast 1.200 + Buffer 10% (100) = 1.300" from API fields; no buffer → cell unchanged; additional-ratio marker still shown); visual: `/forecast/rm` | T10 |
| T15 | fe | ui (chip, settings info) | `apps/web/src/features/forecast/rm/components/buffer-chip.tsx` or `index.tsx` (hide while `fg_forecast_active`), `apps/web/src/features/forecast/settings/components/buffer-section.tsx` (info text), `apps/web/src/test/forecast/rm/components/buffer-chip.test.tsx`, `apps/web/src/test/forecast/rm/components/index.test.tsx`, `apps/web/src/test/forecast/settings/components/buffer-section.test.tsx` | `frontend-ui`, `frontend-testing` | FS01, FU04 | `bun run --cwd apps/web test:ui src/test/forecast/rm/components/buffer-chip.test.tsx src/test/forecast/rm/components/index.test.tsx src/test/forecast/settings/components/buffer-section.test.tsx` (fail first: AA12 chip hidden with FG active, shown with FG inactive; settings info "Buffer hanya berlaku saat Forecast FG non-aktif."); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` | T10 |
| T16 | docs | docs | `docs/modules/forecast/buffer/` (apply.md, data.md, api.md, ui.md statuses `implemented`, plan path), `docs/modules/forecast/README.md`, `docs/prd/README.md`, `apps/api/docs/application/forecast/rm/README.md` (one paragraph: buffer on reads, link to apply.md), `docs/testing/forecast-buffer-fe-uit.md` (U-01 text, new cases for AA11–AA13) | `module-documentation` | – | Links resolve; statuses `implemented`; `git diff --check`; no new endpoint, so no Postman change (record "Postman: no change" in the ledger); runs after the merge, before the whole-branch CODE review | T13, T15 |

Notes:
- N1: One pure function in `@erp/shared` (`applyRmForecastBuffer`) computes the buffered final and `buffer_quantity` with the same rounding as `roundForecastQuantity` (`apps/api/src/modules/application/forecast/internal/forecast.formula.utils.ts`: `Math.round`, non-finite → 0). The backend uses it in the mapper and in `sourceMonthly`; the frontend does not compute buffers (it reads the API fields). The shared test fixes the rounding table so the two places cannot drift.
- N2: `loadRmForecastBufferContext` runs one query for the active buffer, and only when `fg_forecast_active` is false; with FG Forecast active it returns "no buffer" without a query. The snapshot comes with the already-loaded `rm_forecasts` rows (add `buffer_percentage_snapshot` to their select; no extra query). Anchor group membership already comes from `loadRmPlanningSource` (`sourceEntry.anchor`) and the detail's `inValidGroup`; reuse them. Apply order per month: resolve pct (FINALIZED → snapshot, else active) → `applyRmForecastBuffer` on the stored row (never on a buffered value) → mapper totals → `sourceMonthly` → `applyRmPlanning`.
- N3: Lock order for finalize (L061): finalize keeps its `rm_forecasts … FOR UPDATE`, then reads the active buffer with `SELECT … FROM rm_forecast_buffers WHERE is_active FOR SHARE` inside the same transaction, then one `UPDATE … SET status = 'FINALIZED', buffer_percentage_snapshot = <pct or NULL>`. Buffer activation (`buffer.service.ts` update/create with `is_active`) takes no `rm_forecasts` lock, so no cycle exists. Grep every writer of `rm_forecasts.status` before the change and list them in the report.
- N4: Sort SQL. The buffered need of the anchor month: `GREATEST(0, ROUND(rmf.final_forecast + rmf.base_forecast * pct / 100) - stock)` when `rmf.is_actionable`, else 0; `pct` = `rmf.buffer_percentage_snapshot` when `rmf.status = 'FINALIZED'`, else the active buffer percentage passed in as a parameter (`NULL` → stored `need_produce`). `stock` joins the same operational stock as `loadOperationalRmStock` (GOOD, anchor month, not `QC_INCOMING`). Tagged templates only (D04). With FG Forecast active or no active buffer the SQL is unchanged. Check `ROUND` half-up on numeric equals `Math.round` for the positive values used (the shared test in T10 and one route test cover a .5 case).
- N5: The `fe` track starts from the contract SHA (T10). T14 and T15 read only `@erp/shared` fields and the existing settings query; they do not wait for T11–T13.
- N6: Recheck at O7: the CRUD tests from plan 2026-11-03 still pass (the settings info text changes in T15).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:sonnet | `feature/forecast-buffer-apply-contract` (`../ERP-FLAMBOYAN-fbap-contract`) | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/rm-forecast-buffer.test.ts`, `packages/shared/src/forecast/rm/` | `apps/web/`, `apps/api/src/modules/` |
| be | claude:sonnet | `feature/forecast-buffer-apply-be` (`../ERP-FLAMBOYAN-fbap-be`) | `apps/api/src/modules/application/forecast/rm/buffer/`, `apps/api/src/modules/application/forecast/rm/internal/`, `apps/api/src/test/forecast/rm/` | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe | claude:sonnet | `feature/forecast-buffer-apply-fe` (`../ERP-FLAMBOYAN-fbap-fe`) | `apps/web/src/features/forecast/rm/components/forecast-month-cell.tsx`, `buffer-chip.tsx`, `index.tsx`, `apps/web/src/features/forecast/settings/components/buffer-section.tsx`, `apps/web/src/test/forecast/` | `apps/api/`, `packages/` |
| docs | orchestrator (this session) | `feature/forecast-buffer`, after the merge | `docs/modules/forecast/`, `docs/prd/README.md`, `apps/api/docs/application/forecast/rm/README.md`, `docs/testing/forecast-buffer-fe-uit.md`, this plan's ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `1` (Full execution; user 2026-11-04)
- Transport: `cli`
- Orchestrator: `claude-code:claude-opus-5-5` (this session)
- Doc author: `claude-code:claude-opus-5-5`
- Doc reviewer: `agy:gemini-3.8-flash-high` (effort high, `--mode plan`)
- Main executor (contract + be): `claude:sonnet`
- Parallel executors: `fe = claude:sonnet`
- Code reviewer: `agy:gemini-3.8-flash-high` (effort high, `--mode plan`); the whole-branch CODE review covers `b926b4b8..HEAD` again (CRUD + apply), user decision 2026-11-03
- Review cap: 5 per stage (Full)
- Cost cap per Claude worker launch: USD 15
- Finish: push to PR #195 + CI check (user 2026-11-03)
- GitHub tracking: no
- Team mode: solo
- Contract SHA: `36047c34` (T9 `9d24930c`, `0eef4c89`; T10 `1c688ecc`; mapper fixture fix `36047c34`; fast-forward of `feature/forecast-buffer`)
- Fork SHA: `PENDING`
- Base commit: `01eae32c` (PR #195 head before this plan); branch base `b926b4b8`
- Environment per track:

  | Owner | Worktree | Dev database | Test database | `REDIS_DB` (test) | Command scope |
  |---|---|---|---|---|---|
  | contract | `../ERP-FLAMBOYAN-fbap-contract` | `flamboyan_fbap_contract` | `flamboyan_fbap_contract_test` | 3 | `test:migration`, shared gate |
  | be | `../ERP-FLAMBOYAN-fbap-be` | `flamboyan_fbap_be` | `flamboyan_fbap_be_test` | 4 | `apps/api` tests under `src/test/forecast/rm/`, api gate |
  | fe | `../ERP-FLAMBOYAN-fbap-fe` | none | none | none | Vitest only |
  | orchestrator (O7) | main checkout | none (remote `.env`: no Prisma there) | reuses the be slot after be settles | 4 | baseline verify |

  URLs carry no query string (L071).

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| review-DESIGN-r1 | – | agy:gemini-3.8-flash-high | `f7bdf012` → `ba0bae25` | `agy --mode plan --effort high` | REVISE, 2 high + 2 medium → fixed | `docs/reviews/2026-11-03-forecast-buffer-apply-design-r1.md` |
| review-DESIGN-r2 | – | agy:gemini-3.8-flash-high | `ba0bae25` | `agy --mode plan --effort high` | APPROVED, 0 open | `docs/reviews/2026-11-03-forecast-buffer-apply-design-r2.md` |
| design | BA10 | claude-code:claude-opus-5-5 | `28946057` → `083c43bc` | user decision 2026-11-04 (sort follows the buffered need) | – | apply.md BA10, AA13; reviewed with this plan |
| review-PLAN-r1 | – | agy:gemini-3.8-flash-high | `f7ad26b3` | `agy --mode plan --effort high` | APPROVED, 0 open | `docs/reviews/2026-11-04-forecast-buffer-apply-plan-r1.md` |
| launch | T9 phase A | claude:sonnet | `c3a4b491` → uncommitted schema | `apply-contract-a.spec` | checkpoint (schema edited) | `/tmp/forecast-buffer/apply-contract-a.out` |
| task | T9 create-only | claude-code:claude-opus-5-5 | – | `env DATABASE_URL=<contract dev> bunx prisma migrate dev --create-only --name rm_forecast_buffer_snapshot` (once, L072) | 0; SQL = one ADD COLUMN, no DROP | `20261104034921_rm_forecast_buffer_snapshot` |
| launch | T9 phase B, T10 | claude:sonnet | `c3a4b491` → `1c688ecc` | `apply-contract-b.spec` | checkpoint: api typecheck TS2741 in `rm-forecast.mapper.test.ts` fixtures (new required field) | `/tmp/forecast-buffer/apply-contract-b.out` |
| task | T9 | claude:sonnet | `c3a4b491` → `9d24930c`, `0eef4c89` | `bun run test:migration` | 0 (180 pass, 3 skip); RED `column … does not exist` | `apps/api/src/test/migration/rm-forecast-buffer.test.ts` |
| task | T10 | claude:sonnet | `0eef4c89` → `1c688ecc` | `bun run --cwd packages/shared gate` | 0 (1014 pass); RED `forecast_buffer` stripped | `packages/shared/src/forecast/rm/*.test.ts` |
| launch | contract fix | claude:sonnet | `1c688ecc` → `36047c34` | `apply-contract-fix.spec` (add `buffer_percentage_snapshot: null` to mapper fixtures) | 0; typecheck 0, mapper test 11 pass | `/tmp/forecast-buffer/apply-contract-fix.out`; no lesson (expected fallout of a new required Prisma field; the plan should have listed the fixture file) |
| verify | contract lock | claude-code:claude-opus-5-5 | `36047c34` | `_prisma_migrations.checksum` vs `shasum -a 256` (dev, test); shared gate; `check:parity`; api and web `typecheck:heap` | equal `a8070b37…` both; 1014 pass; 0 error; 0; 0 | this session |
| launch | T11, T12, T13, security | claude:sonnet | `2eba6209` → `e010a608` | `apply-be.spec` | checkpoint (security PASS, 2 should-fix F1, F2) | worker report (scratch lost on session restart) |
| launch | T14, T15, security | claude:sonnet | `2eba6209` → `01482626` | `apply-fe.spec` | checkpoint (security PASS, no findings) | worker report |
| task | T11 | claude:sonnet | `2eba6209` → `640e380e` | T11 verification set | 0 (94 pass); RED by disabling the loader: 8 of 14 fail (code before test, L009) | `apps/api/src/test/forecast/rm/buffer/buffer.apply.test.ts` |
| task | T12 | claude:sonnet | `640e380e` → `e2031c9d` | T12 verification set | 0 (72 pass); RED 5 of 7; AB7 fails without the guard (snapshot 10, not 25) | `buffer.finalize.test.ts` |
| task | T13 | claude:sonnet | `e2031c9d` → `af0f9d70`, `bc262f3a` | T13 verification set | 0 (170 pass); RED by forcing the stored value: 3 fail incl. the .5 SQL-vs-JS case | `buffer.sort.test.ts` |
| task | T14 | claude:sonnet | `2eba6209` → `5df6c30e` | `test:ui …/forecast-month-cell.test.tsx` | 0 (8 pass); RED marker not found | `forecast-month-cell.test.tsx` |
| task | T15 | claude:sonnet | `5df6c30e` → `8d191d01` | `test:ui buffer-chip, index, buffer-section` | 0 (46 pass); RED chip shown with FG active | `index.test.tsx` |
| security | fe | claude:sonnet | `8d191d01` → `01482626`, `cdd0d933` | frontend-security-review; O1 spacing fix | PASS, 0 open | `docs/reviews/2026-11-04-forecast-buffer-apply-fe-security.md` |
| security | be | claude:sonnet | `e010a608` → `ada73130` | backend-security-review; F1 escapeLike, F2 LATERAL stock sum, O2 AA6 list + detail | PASS, 0 open; `escapeLike` now in 3 places (shared helper = follow-up) | `docs/reviews/2026-11-04-forecast-buffer-apply-be-security.md` |
| verify | be settle | claude-code:claude-opus-5-5 | `ada73130` | rerun `bun run --cwd apps/api test src/test/forecast/rm/` (be slot); EXPLAIN with `enable_seqscan=off` | 0 (481 pass); index scan on `rm_stocks` | this session (empty test DB; not measured on real-size data) |
| verify | fe settle | claude-code:claude-opus-5-5 | `cdd0d933` | rerun `test:ui forecast-month-cell, index` | 0 (29 pass) | this session |
| task | O7 merge | claude-code:claude-opus-5-5 | → `fd2cd4ee`, `3f53fadb` | `git merge --no-ff` be, fe | 0, no conflict | – |
| task | T16 | claude-code:claude-opus-5-5 | `3f53fadb` → `8ec4dc06`, `4319d1b1` | `git diff --check`; Postman: no change (no new endpoint) | 0 | apply.md, data/api/ui.md, RM README, UIT U-14…U-17 |
| verify | O7 baseline | claude-code:claude-opus-5-5 | `4319d1b1` | `check:bun`; `prisma validate`; migrate status (be dev, be test); api build; api gate (8192); full `apps/api test` (be slot); web gate (8192); web `test:ui`; web build; `check:security`; `check-parity --strict`; `check:workflow`; `lessons.ts check` | 0 each: api 4462 pass; web logic 2121, ui 1344; conventions 1 pre-existing warn (`purchase/po/components/index.tsx`); security PASS (91 files) | this session; first web gate run after the session restart failed only because `/tmp/forecast-buffer` was gone (no log path), rerun green |
| review-CODE-r1 | branch slice api | agy:gemini-3.8-flash-high | `e98a6003` | `agy --mode plan --effort high` | APPROVED, 0 open | `docs/reviews/2026-11-04-forecast-buffer-code-branch-r1-api.md` |
| review-CODE-r1 | branch slice data | agy:gemini-3.8-flash-high | `e98a6003` | `agy --mode plan --effort high` | APPROVED, 0 open | `docs/reviews/2026-11-04-forecast-buffer-code-branch-r1-data.md` |
| review-CODE-r1 | branch slice fe | agy:gemini-3.8-flash-high | `e98a6003` | `agy --mode plan --effort high` | APPROVED, 0 open | `docs/reviews/2026-11-04-forecast-buffer-code-branch-r1-fe.md` |
| task | merge main | claude-code:claude-opus-5-5 | `d6773fcb` → `0c729e53` | `git merge --no-ff origin/main` (PR #195 was `dirty`) | conflict in `docs/lessons/README.md` only: lesson ids renumbered L070→L071, L071→L072 (main added an unrelated L070) | `lessons.ts check` ok (72) |
| verify | merge | claude-code:claude-opus-5-5 | `0c729e53` | api gate (8192); web gate (8192); `check:security`; `check-parity --strict`; `check:workflow` | 0 each; web logic 2121; security PASS (118 files); full API suite not rerun (main's 12 PO files do not overlap; CI `backend-integration` covers it) | this session |
| review-DESIGN-r1 | workflow docs | agy:gemini-3.8-flash-high (`--sandbox`) | `0c729e53` | `agy --mode plan --sandbox --effort high` | APPROVED, 0 high/medium; 3 low fixed | `docs/reviews/2026-11-04-forecast-buffer-workflow-design-r1.md` |
