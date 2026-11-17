# Plan: Forecast Method Scope

Date: 2026-11-17 · Status: approved for execution (user, start bundle 2026-11-17) · Branch: `feature/forecast-fg-model-label` (PR #347) · Tier: Full
Modules: [Forecast Method Scope](../modules/forecast/method-scope/README.md), deltas in [fg-safety-stock](../modules/forecast/fg-safety-stock/README.md) and [model-label](../modules/forecast/model-label/README.md)

## Change brief

The Model label shows for every Model calculation on Forecast FG and Forecast RM (BR1, BR2).
Safety Stock Toko and Gudang go into M1 only for a regular FG whose M1 row is PERCENTAGE (BR3).
An FG Others gets no Toko, no Gudang, and no % Safety reserve, on screen and in every read (BR4, BR5).
Forecast Settings shows only the inputs of the selected method and FG Forecast state (BR7–BR9).
Window keeps its RM and BOM role when FG Forecast is inactive (BR6).
No Prisma, wire schema, endpoint, or permission change ([API](../modules/forecast/method-scope/api.md), [data](../modules/forecast/method-scope/data.md)).
The contract lock changes only the shared helper `canShowForecastModel` and its four callers. Inspected models: `ForecastSetting`, `Forecast`, `FinishGoodForecastParam` (unchanged).
Non-goals: RM Others safety, an engine run for FG Others, a delete of stored settings or Others safety data.
See [rules and examples](../modules/forecast/method-scope/README.md#business-rules), [UI](../modules/forecast/method-scope/ui.md), and [flow](../modules/forecast/method-scope/flow.md).

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA. Solo: one developer holds every position.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | solo | T1–T3 | Ready stop passed (fa16a695c); self-review recorded | ARC |
| ARC | solo | T4–T6, T18–T19 | Start bundle approved, contract SHA with the shared gate green and app type errors only at the N1 caller lines. Records: module docs `implemented`, PRD row | BE, FE; after T19: QA |
| BE | solo | T7–T11 | FG read, BOM, and report tasks in the ledger, affected tests and API type check green, security self-review | ARC |
| FE | solo | T12–T17 | Settings, Forecast FG, Others, and RM label tasks in the ledger, affected tests and web type check green, security self-review | ARC |
| QA | solo | T20–T23 | CODE branch review `APPROVED`, QA report PASS, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/forecast/method-scope/README.md`, `ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded at fa16a695c (done before this plan) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, AC2–AC17 compute against their rule, every screen element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note: design commit 5a6ce9e9c, next ARC (solo) | T2 |
| T4 | contract | ARC | shared contract | `packages/shared/src/forecast/model-label.ts`, `packages/shared/src/forecast/model-label.test.ts` | `backend-dev-flow`, `backend-testing` | H01, H07, T01 | `cd packages/shared && bun test src/forecast/model-label.test.ts` fails first on the BR1 cases (Model + FG inactive → true for FG; Model + FG active → true for RM), then passes; `bun run --cwd packages/shared gate`; `bun run --cwd apps/api typecheck` and `bun run --cwd apps/web typecheck` fail only at the four caller lines of N1. One commit | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, BR1–BR9 and AC1–AC17 mapped below | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA recorded in Execution Context; next BE and FE (solo) | T4, T5 |
| T7 | be | BE | service | N1 caller lines in `apps/api/src/modules/application/forecast/forecast.service.ts` and `rm/rm-forecast.service.ts`; `apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts`, `internal/forecast.read.shared.ts`, `apps/api/src/test/forecast/forecast.safety-addition.test.ts`, `apps/api/src/test/forecast/forecast.mapper.test.ts` | `backend-dev-flow`, `backend-database`, `backend-testing` | A04, D09, T01, T09 | `bun run --cwd apps/api test src/test/forecast/forecast.safety-addition.test.ts src/test/forecast/forecast.mapper.test.ts` fails first on AC5, AC7, AC8 (list and `GET /forecast/:fg_slug` detail of an FG Others), and the sort case (N2), then passes; AC6 stays green; `bun run --cwd apps/api typecheck` green | T6 |
| T8 | be | BE | service | `apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts`, `apps/api/src/test/forecast/recipe/recipe-bom.shared.test.ts`, `apps/api/src/test/forecast/rm/rm-planning.read.test.ts` | `backend-dev-flow`, `backend-testing` | A04, T01 | `bun run --cwd apps/api test src/test/forecast/recipe/recipe-bom.shared.test.ts src/test/forecast/rm/rm-planning.read.test.ts` fails first on AC9 and AC16 (LINEAR_REGRESSION row 1,000), then passes; AC11 and the anchor member case (fg-safety-stock BR9) stay green | T7 |
| T9 | be | BE | endpoint | `apps/api/src/modules/application/forecast/forecast.service.ts`, `apps/api/src/test/reports/forecast-reports.service.test.ts`, `apps/api/src/test/reports/forecast-reports.routes.test.ts`, `apps/api/src/test/forecast/rm/rm-planning.anchor.test.ts` | `backend-endpoint`, `backend-testing`, `print-report`, `export-csv` | H06, S01, S18, T01, T02 | `bun run --cwd apps/api test src/test/reports/forecast-reports.service.test.ts src/test/reports/forecast-reports.routes.test.ts src/test/forecast/rm/rm-planning.anchor.test.ts` fails first on AC1–AC4 print cases, AC17, D3 default columns (Model omits SS TOKO and SS GUDANG), and D4 (Others default omits safety columns; an old request gets 0), then passes | T8 |
| T10 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; security evidence file `docs/reviews/2026-11-17-forecast-method-scope-be-security.md`; ledger row `self-review BE` | T9 |
| T11 | be | BE | hand-off | – | none (hand-off) | – | Track branch `feature/forecast-fg-model-label-be` settled after its CODE review loop; next ARC (solo) | T10 |
| T12 | fe | FE | ui, form | `apps/web/src/features/forecast/settings/components/operational-settings-section.tsx`, `global-settings-panel.tsx`, `apps/web/src/test/forecast/settings/components/global-settings-panel.test.tsx` | `frontend-dev-flow`, `frontend-forms`, `frontend-ui`, `frontend-testing` | FF01, FU08, DS-O, DS-W | `bun run --cwd apps/web test:ui src/test/forecast/settings/components/global-settings-panel.test.tsx` fails first on AC12, AC13, AC14, and AC15 (a hidden input keeps its value in the PUT body), then passes | T6 |
| T13 | fe | FE | ui | `apps/web/src/features/forecast/others/components/columns.tsx`, `others/components/index.tsx`, `apps/web/src/test/forecast/others/components/index.test.tsx` | `frontend-dev-flow`, `frontend-ui`, `frontend-testing`, `print-report` | FU09, DS-G, DS-O | `bun run --cwd apps/web test:ui src/test/forecast/others/components/index.test.tsx` fails first on AC10 (no %Safety, Safety Stock FC, `+Toko`, `+Gudang`; report options omit them; Total Demand hint "Total Demand = Total Fc"), then passes | T6 |
| T14 | fe | FE | ui | `apps/web/src/features/forecast/components/index.tsx` (with its N1 caller line), `apps/web/src/test/forecast/components/forecast-list.test.tsx`, `apps/web/src/test/forecast/components/index.test.tsx` | `frontend-dev-flow`, `frontend-ui`, `frontend-testing`, `print-report` | FU09, DS-G | `bun run --cwd apps/web test:ui src/test/forecast/components/forecast-list.test.tsx src/test/forecast/components/index.test.tsx` fails first on AC1 (FG inactive + Model shows the label), AC4, and D3 (Model omits SS TOKO and SS GUDANG from report options and default columns), then passes | T6 |
| T15 | fe | FE | ui | N1 caller line in `apps/web/src/features/forecast/rm/components/index.tsx`; `apps/web/src/test/forecast/rm/components/index.test.tsx`, `apps/web/src/test/forecast/rm/components/columns.test.tsx`, `apps/web/src/test/forecast/rm/components/recommendation-columns.test.tsx` | `frontend-testing` | FT02 | `bun run --cwd apps/web test:ui src/test/forecast/rm/components` fails first on AC2 (FG active + Model shows the Master RM label) and AC3 stays green, then passes; `bun run --cwd apps/web typecheck`; `bun run check:parity` | T6 |
| T16 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; security evidence file `docs/reviews/2026-11-17-forecast-method-scope-fe-security.md`; ledger row `self-review FE` | T12, T13, T14, T15 |
| T17 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/forecast-fg-model-label-fe` settled after its CODE review loop; next ARC (solo) | T16 |
| T18 | docs | ARC | docs | `docs/modules/forecast/method-scope/`, `docs/modules/forecast/fg-safety-stock/README.md`, `docs/modules/forecast/model-label/`, `docs/modules/forecast/README.md`, `docs/prd/README.md` | `module-documentation` | – | Links resolve; method-scope status `implemented`; fg-safety-stock BR7, BR8a, BR8b, BR10 and model-label BR1, BR3 rewritten as current rules; Postman unchanged (no endpoint change; `bun run --cwd apps/api postman:validate`) | T11, T17 |
| T19 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA (solo) | T18 |
| T20 | qa | QA | black box | `docs/qa/2026-11-17-forecast-method-scope.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC1–AC17 with negative and permission cases (AB1, AB2); every row PASS | T19 |
| T21 | qa | QA | white box | `docs/qa/2026-11-17-forecast-method-scope.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR9 with `path:line` and its test; both security evidence files PASS; CODE branch review `APPROVED` | T19 |
| T22 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T20, T21 |
| T23 | qa | QA | hand-off | `docs/qa/2026-11-17-forecast-method-scope.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`; end stop to the user | T22 |

Notes:
- N1: T4 drops the `kind` argument: `canShowForecastModel(settings)` returns true for MODEL only. The four callers keep their Others and `RM_ENGINE` checks. T4 writes only `packages/shared`; the app type checks then fail only at the four caller lines. The owning track fixes them in its task: T7 (both API services), T14 (`components/index.tsx`), T15 (`rm/components/index.tsx`). The web type check is green after T14 and T15. The label tests that assert the old FG-active rule belong to T9, T14, and T15.
- N2: One decision function for the Toko and Gudang addition lives in `forecast.mapper.utils.ts` (FG Others → none; else M1 row `model_used` PERCENTAGE → add). The list, the detail, the `need_produce` sort query (`forecast.read.shared.ts:225-244`), and the BOM projection call it. The sort query already reads `model_used`; it adds `is_others`. A test sorts two FGs whose order flips only when the addition is wrong.
- N3: Others safety is 0 on read in `buildForecastResponse` and in the BOM safety line. No mutation, no stored-row change (D1). The Others PATCH endpoint stays (D2).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | Main executor | `feature/forecast-fg-model-label` | `packages/shared/src/forecast/model-label.ts`, `model-label.test.ts` | `apps/`, every other path |
| be | `be` executor | `feature/forecast-fg-model-label-be` | `apps/api/src/modules/application/forecast/`, `apps/api/src/test/forecast/`, `apps/api/src/test/reports/forecast-reports.*.test.ts`, `apps/api/src/test/outlet/safety-stock/safety-stock.service.test.ts` (added at the O7 baseline: it asserts the Forecast FG Toko value), `docs/reviews/2026-11-17-forecast-method-scope-be-security.md` | `apps/web/`, `packages/` |
| fe | `fe` executor | `feature/forecast-fg-model-label-fe` | `apps/web/src/features/forecast/`, `apps/web/src/test/forecast/`, `docs/reviews/2026-11-17-forecast-method-scope-fe-security.md` | `apps/api/`, `packages/` |
| docs | orchestrator (ARC) | `feature/forecast-fg-model-label`, after the tracks merge | `docs/modules/forecast/`, `docs/prd/README.md`, this plan's ledger | `apps/*/src/`, `packages/` |
| qa | orchestrator session as QA (solo) | `feature/forecast-fg-model-label`, after the records commit | `docs/qa/2026-11-17-forecast-method-scope.md`, its review records, this plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: 1 (Full execution; user, 2026-11-17 start bundle)
- Transport: `orca` (reviewers: `cli` read-only)
- Orchestrator: `claude:opus-5.5` (this session)
- Doc author: `claude:opus-5.5`
- Doc reviewer: `codex:gpt-6-luna` effort high
- Main executor (contract): `claude:sonnet-5.5`
- Parallel executors: `be = claude:sonnet-5.5; fe = claude:sonnet-5.5`
- Code reviewer: `codex:gpt-6-luna` effort high
- Review cap: 5 per stage (Full)
- Finish: stop before push
- GitHub tracking: no
- Team mode: solo
- Positions: `SA=solo; ARC=solo; BE=solo; FE=solo; QA=solo` (michael@mandalikaperfume.co.id)
- QA report: `docs/qa/2026-11-17-forecast-method-scope.md`
- Contract SHA: `a0b1bb92a`
- Fork SHA (track worktrees start here): `a0b1bb92a`
- Base commit: `7aa32a216` (branch head before the contract lock)
- Environment per track (O3, 2026-11-17; `redis-cli -n <n> dbsize` = 0 before assignment, L105):

  | Owner | Development database | Test database | `REDIS_DB` (.env / .env.test) | Command scope |
  |---|---|---|---|---|
  | be | `flamboyan_methodscope_be` | `flamboyan_methodscope_be_test` | 7 / 6 | `bun run --cwd apps/api test <paths>` in the `be` worktree |
  | contract | – | – | – | `packages/shared` tests and type checks only |
  | fe | – | – | – | Vitest and the web type check only |
  | orchestrator (O7) | reuses the `be` slot after the `be` track settles | | | baseline verify |

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus-5.5 | fa16a695c | discovery checklist | 0 | 9 BR, 17 AC (AC16–AC17 added in DESIGN r1), every AC number computed against its BR; Ready by user 2026-11-17 |
| review DESIGN r1–r3 | – | codex:gpt-6-luna high | 2eefdfac4 → eff6b879b | `codex exec -s read-only` | 0 | r1 REVISE (4 medium, fixed), r2 REVISE (1 medium, fixed), r3 APPROVED; `docs/reviews/2026-11-17-forecast-method-scope-design-r{1,2,3}.md` |
| self-review ARC | T5 | claude:opus-5.5 | 5a6ce9e9c | `feature-plan` checklist | 0 | AC1–AC17 and BR1–BR9 map to T4, T7–T9, T12–T15 Verifications (AC15 Prodev part: unchanged read, QA black box); the four N1 caller lines belong to `be` (T7) and `fe` (T14, T15); no two tracks write one path |
| review PLAN r1–r3 | – | codex:gpt-6-luna high | 57247a9ec → a4a4543df | `codex exec -s read-only` | 0 | r1 REVISE (3 medium, fixed), r2 REVISE (1 medium, fixed), r3 APPROVED; `docs/reviews/2026-11-17-forecast-method-scope-plan-r{1,2,3}.md` |
| O3 smoke | – | claude:sonnet (Claude 2.1.311, Orca 1.4.261) | 6735d0082 → probe branch fcd1124f8, ef01e1f7d (deleted) | worker probe spec, `orca orchestration worker-start --worktree path:/private/tmp/method-scope/probe-wt` | 0 | **pass**: `worker_done` sent, both commits, `bun --version` 1.3.14, `pg_isready` and `redis-cli ping` 0, tree clean. `path:/tmp/...` gave `selector_not_found`; the real path `/private/tmp/...` worked |
| O3 env | – | claude:opus-5.5 | – | `createdb flamboyan_methodscope_be`, `createdb flamboyan_methodscope_be_test`, `redis-cli -n 6/7 dbsize` | 0 | databases created; Redis 6 and 7 empty |
| T4 contract | T4 | claude:sonnet-5.5 (orca, dispatch ctx_de714d2c84b5) | 09cdbfd44 → a0b1bb92a | `bun test src/forecast/model-label.test.ts`; `bun run --cwd packages/shared gate`; api and web typecheck | 1 → 0; 0; 2 (expected: only the four N1 caller lines) | RED → GREEN reported; orchestrator rerun 4 pass; diff 2 files in packages/shared |
| scope check | – | claude:opus-5.5 | – | user question after the start bundle | – | Hide Grup Anchor and Kertas Tester in Model? User: keep both in both methods. Recorded in method-scope README Clarifications and Out of scope; no design or plan change |
| O5 fan-out | T7–T10 | claude:sonnet-5.5 (orca, dispatch ctx_d2494f2794f0) | a0b1bb92a → – | worker-start `feature/forecast-fg-model-label-be` | – | launched; slot flamboyan_methodscope_be_test, REDIS_DB 6 |
| O5 fan-out | T12–T16 | claude:sonnet-5.5 (orca, dispatch ctx_ad62fe6c9fb8) | a0b1bb92a → – | worker-start `feature/forecast-fg-model-label-fe` | – | launched; no database |
| fe checkpoint | T12–T16 | claude:sonnet-5.5 (ctx_ad62fe6c9fb8) | a0b1bb92a → 5a2871ef8 | web gate; `test:ui src/test/forecast`; verify-greps; check:parity; check:security | 0 (reported) | 6 commits; security PASS, 0 findings, 3 observations. Orchestrator check: commits present, tree clean, the name-cell label only in the FG-inactive column set (`columns.tsx:147-171`). Accepted: obs. 3 dead-code removal; name-cell label placement (record in ui.md at T18) |
| fe continuation | T16 | claude:sonnet-5.5 (ctx_66cb453d04b1) | 5a2871ef8 → – | dead-code removal + final track checks | – | dispatched |
| fe continuation | T16 | claude:sonnet-5.5 (ctx_66cb453d04b1) | 5a2871ef8 → eaa9bc58a | web gate; `test:ui src/test/forecast`; verify-greps; check:parity; check:security | 0 (reported) | Removed the unused Others %Safety popover, hook, service function, and their tests (69949d321); backend PATCH kept (D2). Orchestrator rerun: `test:ui src/test/forecast/others` + settings panel test 46 pass; no reference left. Track settled |
| review CODE fe r1 | – | codex:gpt-6-luna high | eaa9bc58a | `codex exec -s read-only`, slices A (source) and B (tests) | – | launched |
| be checkpoint | T7–T10 | claude:sonnet-5.5 (ctx_d2494f2794f0) | a0b1bb92a → df7d48aaa | api gate; `test src/test/forecast src/test/reports`; check:parity | 0 (reported) | 5 commits, 1,571 tests; security PASS, 0 high/medium, L1 and L2 low. Orchestrator check: c28df0400 strengthens AC4e (adds the non-PERCENTAGE case), not a weakening. Accepted: L1 (Others `safety_stock_summary` null, `safety_percentage` 0, report safety columns 0), L2 (AB2 route test) |
| be continuation | T10 | claude:sonnet-5.5 (ctx_dc4642c284c9) | df7d48aaa → – | L1, L2 + final track checks | – | dispatched |
| review CODE fe r1–r2 | – | codex:gpt-6-luna high | eaa9bc58a → 1014a714d | `codex exec -s read-only` | 0 | r1: slice A APPROVED, slice B REVISE (FT01 reason comment, fixed in 1014a714d by ctx_3649469285eb); r2 APPROVED; `docs/reviews/2026-11-17-forecast-method-scope-code-fe-r{1,2}.md` |
| self-review FE / hand-off | T16, T17 | claude:opus-5.5 (solo FE holder) | 1014a714d | security evidence PASS; CODE fe APPROVED | 0 | FE track settled at 1014a714d; next ARC records after the be track |
| be continuation | T10 | claude:sonnet-5.5 (ctx_dc4642c284c9) | df7d48aaa → 5b0c98e7b | api gate; `test src/test/forecast src/test/reports`; check:parity | 0 (reported) | L1 and L2 fixed test-first (16929e50a); a Gudang setting leak from the new route test fixed with a finally restore; 1,572 tests. Orchestrator rerun: safety-addition + routes tests 112 pass. Track settled |
| review CODE be r1 | – | codex:gpt-6-luna high | 5b0c98e7b | `codex exec -s read-only`, slices A (source) and B (tests) | – | launched |
| review CODE be r1 | – | codex:gpt-6-luna high | 5b0c98e7b | `codex exec -s read-only`, slices A and B | 0 | both APPROVED, no findings; `docs/reviews/2026-11-17-forecast-method-scope-code-be-r1.md` |
| self-review BE / hand-off | T10, T11 | claude:opus-5.5 (solo BE holder) | 5b0c98e7b | security evidence PASS (L1, L2 fixed); CODE be APPROVED | 0 | BE track settled at 5b0c98e7b; next ARC records |
| O7 merge | – | claude:opus-5.5 | 3b397eeb8 → 2596b5083 | `git merge --no-ff` be, then fe | 0 | no conflict |
| records | T18 | claude:opus-5.5 (ARC) | 2596b5083 → (this commit) | `bun run --cwd apps/api postman:validate`; `git diff --check`; link check | 0 | method-scope docs `implemented`; ui.md name-cell label (FG inactive) and removed popover; api.md L1 values; fg-safety-stock BR7, BR8a, BR8b, BR10 and model-label BR1, BR3 current; forecast README row; PRD `implemented` (solo); Postman unchanged |
| hand-off | T19 | claude:opus-5.5 (ARC) | records commit | – | – | next QA (solo) after the O7 baseline and the CODE branch review |
| O7 baseline | – | claude:opus-5.5 | a6945bda0 | check:bun, api build, api gate, shared gate, api test, parity --strict, web gate, web test:ui, web build, check:security | 0 except api test 1 | api test: 5729 tests, 1 fail `safety-stock.service.test.ts:164` (Toko expected 2, got 0): the fixture FG has no M1 row, so BR3 gives 0. Plan gap: test outside the be ownership (L055 class). Ownership amended; fix dispatch to be. Others: web 2695 logic + UI pass, parity 0 error, security PASS (92 files) |
| be fix (O7) | – | claude:sonnet-5.5 (ctx_166ec7c3d834) | 5b0c98e7b → de4c83ba2 | `test src/test/outlet/safety-stock`; `test forecast.safety-addition`; api typecheck | 0 | PERCENTAGE M1 fixture + LINEAR_REGRESSION negative case (RED: expected 2, got 0). Merged into the branch; orchestrator rerun 49 pass. The worker piped one test run by mistake (L110), then reran it unpiped |
| review CODE branch r1 | – | codex:gpt-6-luna high | a4a3aa52e | `codex exec -s read-only`, slices A (backend + docs), B (web + ui.md), C (tests) | – | launched with a full API test rerun |
| review CODE branch r1 | – | codex:gpt-6-luna high | a4a3aa52e | slices A, B, C | 0 | A REVISE (F1 medium → accepted as low), B REVISE (F1 medium rejected with `forecast.service.ts:130-133`; F2 low accepted risk), C APPROVED (F1 low docs, fixed); full API test rerun 5730 pass |
| be fix (branch r1) | – | claude:sonnet-5.5 (ctx_598381135b75, ctx_0c7625082402) | 5783d54d5 → 8b6da9542 | safety-addition + mapper tests; api typecheck | 0 | Others read no stored ratio in monthly_data and top-level add_ss_ratio (RED → GREEN each); merged at 8e7580eb0; orchestrator rerun 92 pass, typecheck 0 |
| review CODE branch r2 | – | codex:gpt-6-luna high | 8e7580eb0 | delta round | 0 | APPROVED; `docs/reviews/2026-11-17-forecast-method-scope-code-branch-r{1,2}.md` |
| be evidence update | – | claude:sonnet-5.5 (ctx_0fbe7a0f0b86) | a25b51eab → 01728dd16 | backend-security-review on de4c83ba2, c8bf152e3, 8b6da9542; check:security | 0 | no new finding; merged at b88dfdab8; scan: security-quality: PASS (95 changed files, 2 security scope(s)) |
| QA black box + white box | T20, T21 | claude:opus-5.5 (QA, solo) | b88dfdab8 | QA report from template | – | BB1–BB20 PASS (6 cases need the user's visual check), WB1–WB12 PASS, Q1–Q4 closed or accepted |
| self-review QA | T22 | claude:opus-5.5 | b88dfdab8 | docs/qa/README.md checklist | 0 | every AC has a BB case, every BR has a WB row, every finding has a status |
| QA final review r1 | T22 | codex:gpt-6-luna high | 136a9b7f8 | `codex exec -s read-only` | 0 | APPROVED; F1 low (WB path:line) fixed in the QA report; `docs/reviews/2026-11-17-forecast-method-scope-qa-final-r1.md` |
| lessons close-out | – | claude:opus-5.5 | – | `lessons.ts check` | 0 | O7 baseline fail → L174; O3 Orca `/tmp` selector → L175; CODE branch r1 A/F1 → L176; worker piped test → L110 (existing); DESIGN r1–r2, PLAN r1–r2, FE r1 FT01, branch r1 C/F1 → no lesson (one-step doc or comment slips); branch r1 B/F1 → no lesson (rejected with evidence). Fold due: 18 active lessons |
| final verify (branch-finish §2) | – | claude:opus-5.5 | b8b614796 | `backend-verify` (all steps); rerun `--only parity,web,security`; `bun run --cwd apps/api test` | 1 → 0; 0; 0 | Run 1: bun, prisma, migrate, conventions (0 error, 1 warn), arch 23 pass, typecheck, shared 1350 pass; test 5731 pass, 1 fail `master/exchange-rate/worker.test.ts:81` (50 ms abort timing, outside this change, load average 6–7 from another repo's suite); that file alone 3/3 pass. Parity, web, security PASS. Full API rerun on b8b614796: 5732 pass, 0 fail. Web gate, test:ui, and build reused from the O7 baseline (no apps/web change since a6945bda0). No lesson for the flake: pre-existing timing test, follow-up issue |
| fe fix (Q3) | – | claude:sonnet-5.5 (ctx_ccdb92d017ed) | f306f1e7d | `orca orchestration worker-start --model sonnet-5.5` | 1 | The worker stopped after 8 s: the CLI refused the model id `sonnet-5.5` and sent no `worker_done`. Dispatch stopped and its terminal closed → L177 |
| fe fix (Q3) | – | claude:sonnet-5.5 (ctx_7b0575368e73, `--model sonnet`) | f306f1e7d → 77d917c8d | `test:ui index.test.tsx`; web gate; verify-greps; check:security | 0 | User asked to fix the accepted risk Q3 (branch r1 B/F2). RED: "report actions wait for the Forecast Settings (D3)" failed at line 340 (`expected false to be true`); fix `3f1c64103` disables CSV and Print PDF while Settings is undefined; evidence `77d917c8d` (fe security Re-review, no finding). Transcript checked (L166): no own reviewer, no checkout, no piped gate. Merged at 6b8e9a094; orchestrator rerun 33 pass |
| review CODE branch r3 | – | codex:gpt-6-luna high | 6b8e9a094 | `codex exec -s read-only`, delta f306f1e7d..6b8e9a094 | 0 | APPROVED, no finding; `docs/reviews/2026-11-17-forecast-method-scope-code-branch-r3.md` |
| verify (Q3) | – | claude:opus-5.5 | 6b8e9a094 | web gate; web test:ui; verify-greps --include-ui; parity --strict; check:bun; check:security | 0 | web gate 2695 logic tests; test:ui 1854 tests (224 files); verify-greps no hit (591 added lines); parity 0 error; security-quality: PASS (101 changed files, 2 security scopes). Web build not rerun: no route, config, or dependency change. Backend evidence of b8b614796 kept: no apps/api or packages change since |
| QA update (Q3) | – | claude:opus-5.5 (QA, solo) | 6b8e9a094 | QA report edit | – | Q3 fixed in `3f1c64103`; WB12 adds the new test; head commit and security line current. Lesson L177 |
| QA final review r2 | – | codex:gpt-6-luna high | 599c04dfc | `codex exec -s read-only`, delta round | 0 | APPROVED, no finding; `docs/reviews/2026-11-17-forecast-method-scope-qa-final-r2.md` |
| black box sign-off | – | user (solo) | eebb9e664 | end stop | – | User answered "OK": QA report Result PASS; BB1, BB2, BB11, BB13–BB15 checked by the user |
