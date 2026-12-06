# PLAN review r1 — forecast-percentage-settings

- Reviewed commit: bfcc5e44a (whole plan)
- Reviewer: AGY 1.5.24 on Orca 1.4.290, model gemini-4-neon-high (family google), two parallel slices (Codex weekly limit until 2026-12-11)
- Slice A: Change brief, Per position, T1–T13, N1–N6, ownership contract and be (dispatch ctx_38192bb4139f)
- Slice B: T14–T32, N7, ownership fe, docs, qa, Execution Context, GitHub (dispatch ctx_36062e6af118)
- `git status --short` empty in both review worktrees before and after.
- Author: Claude Code (claude-opus-5-5), position ARC

Verdict: REVISE (A: REVISE, B: REVISE)

### Slice A — Change brief, Per position, T1–T13, N1–N6, ownership contract and be (dispatch ctx_38192bb4139f, worktree ../Forecast-Big-6-review-a)

Verdict: REVISE
Summary: Three high findings break standalone task Verification (typecheck and tests) in T7, T8, and T10 due to cross-task signature changes and a missed caller of `loadBomProjection`; four medium findings cover a missed `SelectedFG` literal fixture (L121), the protected golden-fixture gate on `rm-model-safety.golden.test.ts` (T13/L320), an unmapped AC3 year-rollover clause (L268), and `getForecastRmDetail` omitted from the RM single-settings-read budget.

- A1 high (Task rules, Verification) plan:51 — T7 changes `warehouseSafetyStock` to (sum, count, p); `forecast.mapper.utils.ts:64` still calls the 2-argument form until T8, and `forecast.mapper.test.ts:205-206` reaches it through `resolveSafetyAddition`. T7 typecheck and tests fail. Fix: a transitional call in T7, a transitional signature until T8, or merge T7 into T8.
- A2 high (Verification, plan-checks callers) plan:52, 90-98 — T8 changes `resolveFgSafetyAddition` (callers `recipe-bom.shared.ts:172` in T10, `forecast.read.shared.ts:265` in T9) and `loadForecastOutletSafetyStock` (callers `recipe-bom.shared.ts:138`, `rm-forecast.read.shared.ts:410` in T10). T8 typecheck fails. Fix: adapt the call sites in T8, or keep backward-compatible forms until T9/T10 migrate them.
- A3 high (rule 4, L229) plan:54, 102-108 — `forecast.safety-addition.test.ts:507` calls `loadBomProjection(prisma, [fg.id], NOV_PERIOD, new Map(), undefined, new Set([fg.id]))`; replacing the 4th parameter breaks T10 typecheck; the file is not in T10. Fix: add it to T10 and N5.
- A4 medium (L121) plan:52 — Adding `is_others` to `FG_SELECT` makes it required on `SelectedFG`; `forecast.run.shared.test.ts:75`, `:128` build literals without it. Fix: add that test to T8, or select `{ ...FG_SELECT, is_others: true }` locally.
- A5 medium (T13, ADR 0019, L320) plan:54, 104-108 — `rm-model-safety.golden.test.ts` is in T10; any change under `apps/api/src/test/golden/` needs the `golden-fixture-approved` label (`scripts/check-golden-fixtures.ts:40-50`, `:77-79`, `:120`). Fix: avoid the edit (keep the 4th argument compatible, add the context elsewhere), or add T13, `bun run check:golden`, and the label to the plan.
- A6 medium (L007, L268) plan:51-52 — AC3 clause 4 (January with N 3 reads October–December) and AC1 through `getForecast` are not mapped. Fix: add them to T8 in `forecast.safety-addition.test.ts` (extend the January test at `:185-218`).
- A7 medium (D09) plan:54, 102-108 — `getForecastRmDetail` (`rm-forecast.read.shared.ts:614-617`, `:722`) still reads the settings 3 times. Fix: add it to N5 and T10.
- A8 low plan:18 — api.md Phase 3 says one ARC task; the plan splits it across T19, T21, T24 (right for team mode). Fix: note the split and update api.md in the records task.
- A9 low (L268) plan:52-53 — AC24's `GET /forecast/export` without `export_columns`, the detail parity, and a report history-trimming test when W > `sales_history_months` are not named. Fix: name them in T8/T9.

### Slice B — T14–T32, N7, ownership fe, docs, qa, Execution Context, GitHub (dispatch ctx_36062e6af118)

Verdict: REVISE
Summary: Slice B maps BR11/BR12/BR14/AC14/AC15/AC25/AB3, ui.md Elements/Copy, and web test:logic vs test:ui globs accurately, and places T19 after T13/T18 and T21/T24 after T20. Three blockers: three API test files that omit warehouse_safety are missing from T21 and N7, T19 omits prisma migrate deploy/generate and calls test:migration without --cwd apps/api, and T21/T24 are parallel siblings on one checkout.

- B1 high (L121, L115, flow §6.2 step 4) plan:63, 65, 113-117 — T19 makes `warehouse_safety` required; `forecast.service.test.ts:2187-2188`, `rm/rm-forecast.read.shared.test.ts:1147-1149`, `settings/settings.service.test.ts:136-334` call `updateGlobalSettings` without it, and `settings.routes.test.ts` sends PUT bodies without it; N7 and T21 miss them. Fix: add them to T21 and N7.
- B2 high (flow §6.2 step 1, D01) plan:63 — T19 runs `bun run test:migration` without `--cwd apps/api` and lists no `migrate deploy`, `migrate status`, or `prisma generate`; the API typecheck then reads stale Prisma types. Fix: the T4 migration sequence in T19.
- B3 medium (flow §6.1) plan:65-70, 124-125, 150 — T21 and T24 both depend only on T20 and run on one checkout; the T21 database is unclear. Fix: separate worktrees, or serialize (T24 after T23) and name the database.
- B4 low plan:58-59, 68 — T14 moves `settingValues`, but `global-settings-panel.tsx` is in T15 only, and its `useForm` default `warehouse_safety_stock_percentage: 0` (`:144`) is not named. Fix: say T15 imports it and replaces the default.
- B5 low (flow §7) plan:69 — T25 does not update the FE security evidence, unlike T22. Fix: add it.
- B6 low plan:71 — api.md Phase 3 says one ARC task; T27 does not reconcile it. Fix: note it in T27.

## Dispositions

All 15 findings are accepted. Fixes are in the next commit.

| ID | Disposition |
| --- | --- |
| A1 | Accepted. T7 also updates the one caller (`forecast.mapper.utils.ts:64`) to `(sales, sales > 0 ? 1 : 0, p)`, so T7 type-checks and keeps today's values (N2). |
| A2 | Accepted. T8 adds `resolveScopedSafetyAddition` for the list and the detail and keeps `resolveFgSafetyAddition` (returning `applicationMonths: Infinity`) for the sort and the BOM; `loadForecastOutletSafetyStock` takes an optional service level in T8 and a required one in T10. T10 deletes the transitional forms and its Verification greps for them (N2, N3). |
| A3 | Accepted. `forecast.safety-addition.test.ts` added to T10 and N5. |
| A4 | Accepted. T8 reads `is_others` with a local select; `forecast.types.shared.ts` leaves T8 (N4). |
| A5 | Accepted. `loadBomProjection` keeps its 4th argument and gets `safetyContext?` as the last parameter; the golden runner is not edited; T10 adds rule T13 and `git diff --exit-code <fork sha> -- apps/api/src/test/golden`; the be ownership row forbids `apps/api/src/test/golden/`. |
| A6 | Accepted. T8 maps AC1 through `getForecast` and the AC3 January clause with N 3. |
| A7 | Accepted. N5 and T10 add `getForecastRmDetail`. |
| A8 | Accepted with B6. The change brief notes the team-mode split; T27 updates api.md. |
| A9 | Accepted. T8 names the detail parity; T9 names both export forms and the history-trimming case. |
| B1 | Accepted. T21 and N7 list the three test files and the route bodies. |
| B2 | Accepted. T19 runs the full migration sequence and `bun run --cwd apps/api test:migration`. |
| B3 | Accepted. T24 depends on T23 (one writer per checkout); T21 runs on the branch with the contract databases. |
| B4 | Accepted. T15 names the import and the `useForm` default. |
| B5 | Accepted. T25 updates the FE security evidence. |
| B6 | Accepted with A8. |

## Candidate lessons

- A plan that changes a shared helper signature in one task and its callers in later tasks breaks every intermediate type check; plan transitional forms with a named removal task (A1, A2).
- A new optional parameter in the middle of a signature edits every caller, golden runners included; append it last (A5).
