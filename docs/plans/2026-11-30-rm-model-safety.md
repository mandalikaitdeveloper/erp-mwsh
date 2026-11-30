# Plan: RM safety for Model FG

Date: 2026-11-30 · Branch: `bugfix/rm-model-safety-line` (flow §2.0, escalated bugfix) · Tier: Full
Modules: [forecast/rm-model-safety](../modules/forecast/rm-model-safety/README.md)

## Change brief

- With FG Forecast active, a Model FG keeps its safety inside Forecast M1. RM screens then show
  Safety Stock 0, and Net Stock equals Stok fisik ([README → Problem and impact](../modules/forecast/rm-model-safety/README.md#problem-and-impact)).
- The change moves the safety part S of a Model M1 row into the BOM safety line, inside
  `loadBomProjection` only ([flow.md](../modules/forecast/rm-model-safety/flow.md)). Rules: BR1–BR10.
- Every read through the projection follows: Forecast RM list, detail, planning report, reports,
  sort, Recommendation, Komposisi bahan, Recipe reports, materials, the anchor preview, and the
  PS1 paired line ([api.md](../modules/forecast/rm-model-safety/api.md)).
- Five texts change ([ui.md → Texts](../modules/forecast/rm-model-safety/ui.md#texts-br10)), and one
  comment in `packages/shared/src/forecast/recipe/recipe.schema.ts`.
- No Prisma schema, no `@erp/shared` schema change, no new endpoint, no permission key. Inspected
  models: `Forecast`, `FGSafetyStock`, `ForecastSetting`, `FinishGood` ([data.md](../modules/forecast/rm-model-safety/data.md)).
  No contract lock: the approved plan commit is the hand-off SHA (flow §6.2 step 1).
- Non-goals: Forecast FG values, stored rows, a new safety formula, PERCENTAGE, FG Forecast
  inactive, Others, FG read as anchor members, `RM_ENGINE`.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs). Solo mode:
one holder holds every position.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | kujangga | T1–T3 | Ready stop passed (2026-11-30); `self-review SA` row | ARC (kujangga) |
| ARC | kujangga | T4–T5, T14–T15 | DESIGN and PLAN reviews `APPROVED`, start bundle approved, `self-review ARC` row, hand-off SHA = approved plan commit. Records: module docs `implemented`, PRD row `qa` | BE, FE (kujangga); after T14: QA (kujangga) |
| BE | kujangga | T6–T10 | `be` tasks in the ledger, affected tests and API type check green, security evidence, CODE `be` review `APPROVED`, merged into `<branch>` | ARC (kujangga) for records |
| FE | kujangga | T11–T13 | `fe` task in the ledger, affected tests and web type check green, security evidence, CODE `fe` review `APPROVED`, merged into `<branch>` | ARC (kujangga) for records |
| QA | kujangga | T16–T19 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2 (flow §1 principle 8). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/forecast/rm-model-safety/README.md`, `docs/modules/forecast/rm-model-safety/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-11-30 (commit `be6a4ec67`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, every rejecting rule has a negative AC, every screen element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off: design commit, next ARC (kujangga). SA stops | T2 |
| T4 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, every endpoint in `api.md` has a consumer or a legacy note | T3 |
| T5 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off SHA = the approved plan commit (no contract lock). Next BE and FE (kujangga). ARC stops until T10 and T13 | T4 |
| T6 | be | BE | service | `apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts`, `packages/shared/src/forecast/recipe/recipe.schema.ts` (comment at `:58-59` only), `apps/api/src/test/forecast/recipe/recipe-bom.shared.test.ts`, `apps/api/src/test/forecast/recipe/recipe-bom.paired-gross.test.ts` | `backend-dev-flow`, `backend-database`, `backend-testing` | A04, A05, D07, D09, T01, T03, T05, T06 | Projection tests fail first, then pass: AC1, AC3, AC4 (Final 50 and 0), AC6, AC8 (−50 and −100), AC9 a b d, AC10 a, AC17, AC18 a and c, and the Model case at `recipe-bom.shared.test.ts:205-215` (was 0). `bun run --cwd apps/api test src/test/forecast/recipe/recipe-bom.shared.test.ts src/test/forecast/recipe/recipe-bom.paired-gross.test.ts` (paired line, N2); `bun run --cwd packages/shared gate`; `bun run --cwd apps/api typecheck` | T5 |
| T7 | be | BE | tests | `apps/api/src/test/forecast/rm/rm-planning.read.test.ts`, `apps/api/src/test/forecast/rm/rm-planning.source.test.ts`, `apps/api/src/test/forecast/rm/rm-planning.paired-stock.test.ts` | `backend-testing` | T01, T04, T05, T06 | RM planning wire values; each expectation names its value before T6: AC1, AC2, AC7, AC9 c (N5), AC10 b, AC14, AC16, AC18 c (RM R); update `rm-planning.source.test.ts:121-123` (N1). `bun run --cwd apps/api test src/test/forecast/rm/rm-planning.read.test.ts src/test/forecast/rm/rm-planning.source.test.ts src/test/forecast/rm/rm-planning.paired-stock.test.ts`; `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | tests | `apps/api/src/test/forecast/recipe/recipe-bom.service.test.ts`, `apps/api/src/test/forecast/recipe/recipe.routes.test.ts`, `apps/api/src/test/forecast/recipe/materials.service.test.ts`, `apps/api/src/test/forecast/rm/anchor-group/anchor-group.routes.test.ts`, `apps/api/src/test/forecast/rm/rm-planning.anchor.test.ts`, `apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts`, `apps/api/src/test/forecast/forecast.safety-addition.test.ts` | `backend-testing` | T01, T02, T04, T05, T06 | Other readers; each expectation names its value before T6: AC5 (`calculation.forecast`, `calculation.safety_stock`, ingredients, Recipe report `bom-safety-stock`, materials allocations, totals, `total_requirement`, `stock_gap`), AC15 (preview `anchor.stock_unit_need`; anchor RM `planning.safety_stock`), AC18 b (400 on the recipe and materials reads), AC19 a and b (detail, planning report, sort pages with `take` 1), AC11 (Forecast FG unchanged). `bun run --cwd apps/api test src/test/forecast/recipe/ src/test/forecast/rm/anchor-group/anchor-group.routes.test.ts src/test/forecast/rm/rm-planning.anchor.test.ts src/test/forecast/rm/rm-forecast.routes.test.ts src/test/forecast/forecast.safety-addition.test.ts`; `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; security evidence file `docs/reviews/2026-11-30-rm-model-safety-be-security.md`; ledger row `self-review BE`. No full gate here | T8 |
| T10 | be | BE | hand-off | – | none (hand-off) | – | Track branch `bugfix/rm-model-safety-line-be` CODE `be` review `APPROVED`, merged into `<branch>`; next ARC (kujangga). BE stops | T9 |
| T11 | fe | FE | ui | `apps/web/src/features/forecast/rm/components/columns.tsx`, `apps/web/src/features/forecast/rm/components/recommendation-columns.tsx`, `apps/web/src/features/forecast/components/columns.tsx`, `apps/web/src/features/forecast/recipe/bom-safety-text.ts`, `apps/web/src/features/forecast/recipe/components/recipe-bom-columns.tsx`, `apps/web/src/features/forecast/recipe/materials/components/material-summary.tsx`, `apps/web/src/test/forecast/rm/components/columns.test.tsx`, `apps/web/src/test/forecast/rm/components/recommendation-columns.test.tsx`, `apps/web/src/test/forecast/components/columns.test.tsx`, `apps/web/src/test/forecast/recipe/components/columns.test.tsx`, `apps/web/src/test/forecast/recipe/materials/materials-detail.test.tsx`, `apps/web/src/test/forecast/recipe/bom-safety-text.test.ts` (new) | `frontend-dev-flow`, `frontend-design`, `frontend-ui`, `frontend-testing` | DS-W01, DS-W02, FU01, FU05, FT05, FA10 | AC13 for T1–T5 of `ui.md`: each test opens the existing help trigger, asserts every AC13 statement of its text in the rendered output, and asserts that "tidak ditambahkan lagi" and "tidak menambahkannya lagi" are gone; fails first. T4 also asserts the caption wraps. `bun run --cwd apps/web test:ui src/test/forecast/rm/components/columns.test.tsx src/test/forecast/rm/components/recommendation-columns.test.tsx src/test/forecast/components/columns.test.tsx src/test/forecast/recipe/components/columns.test.tsx src/test/forecast/recipe/materials/materials-detail.test.tsx`; `bun run --cwd apps/web test:logic src/test/forecast/recipe/bom-safety-text.test.ts`; `bun run --cwd apps/web typecheck`; check each `ui.md` Elements row and permission matrix line against the components (L230); visual: `/forecast/rm`, `/forecast`, `/forecast/recipe`, `/forecast/recipe/materials/$rm_slug` | T5 |
| T12 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; security evidence file `docs/reviews/2026-11-30-rm-model-safety-fe-security.md`; ledger row `self-review FE`. No full gate here | T11 |
| T13 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `bugfix/rm-model-safety-line-fe` CODE `fe` review `APPROVED`, merged into `<branch>`; next ARC (kujangga). FE stops | T12 |
| T14 | docs | ARC | docs | `docs/modules/forecast/rm-model-safety/`, `docs/modules/forecast/fg-safety-stock/README.md`, `docs/modules/forecast/README.md`, `docs/prd/README.md` | `module-documentation` | – | Every `planned` item of the change is `implemented`; BR8a and AC5 rows of fg-safety-stock drop "planned" and name the changed Model test; PRD row `qa`, `Next: QA`; links resolve. No Postman change: no endpoint or shape change (api.md). Committed before the CODE branch review | T10, T13 |
| T15 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off: records commit, next QA (kujangga). ARC stops | T14 |
| T16 | qa | QA | black box | `docs/qa/2026-11-30-rm-model-safety.md` → Black box | `frontend-testing`, `backend-testing` | – | Per `docs/qa/README.md` → Black box: one case per AC1–AC19 on the screens of `ui.md`, with the AC12 FINALIZED and Work Order case; every row PASS | T15 |
| T17 | qa | QA | white box | `docs/qa/2026-11-30-rm-model-safety.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | Per `docs/qa/README.md` → White box: one row per BR1–BR10 with `path:line` and its test; security evidence files PASS; CODE branch review `APPROVED` | T15 |
| T18 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a black box case, every BR has a white box row, every finding has a status | T16, T17 |
| T19 | qa | QA | hand-off | `docs/qa/2026-11-30-rm-model-safety.md` → Sign-off | none (hand-off) | – | QA sign-off (the user signs the black box part in solo mode), then `branch-finish`; end stop. QA stops | T18 |

Notes (only decisions a skill template cannot show):
- N1: `apps/api/src/test/forecast/rm/rm-planning.source.test.ts:121-123` asserts safety 0 for a
  `LINEAR_REGRESSION` M1 row. Its fixture has `safety_stock_ratio` 0 and quantity 9. The new value
  depends on the fixture's `is_actionable` (BR2, BR4): 0 when actionable (S = 0), else 9 × 2 = 18.
  T7 sets `is_actionable` explicitly and asserts that value. The old comment changes with it.
- N2: `recipe-bom.shared.ts:148-157` builds the PS1 paired gross from the same `grossForecast` array.
  T6 changes that array once, before `allocateBomForecast` and the paired copy, so both read the
  M1 read (README BR7). FG in `grossFgIds` keep their gross M1 (BR8).
- N3: `recipe-bom.shared.ts:112-118` selects only `safety_stock_quantity`. T6 adds
  `safety_stock_ratio` and `additional_ratio` to the same `findMany` (D09: no extra query). The
  BR1 predicate is `model_used !== "PERCENTAGE"`, as at `:165` (README Codebase findings).
- N4: L217 (a UI test per screen AC) adds no web test for AC1–AC12 and AC14–AC19. The web renders
  these server fields unchanged (FA10); the existing column tests cover the mapping. QA black box
  checks the screens (T16).
- N5: AC9 c needs a valid anchor group fixture. Reuse the group helpers of
  `apps/api/src/test/forecast/rm/rm-planning.anchor.test.ts`; do not build a new helper.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| be | claude:opus (main executor, solo) | `bugfix/rm-model-safety-line-be` | `apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts`, `packages/shared/src/forecast/recipe/recipe.schema.ts` (comment only), the test files of T6–T8, `docs/reviews/2026-11-30-rm-model-safety-be-security.md` | `apps/web/`, `apps/api/prisma/`, other `apps/api/src/` and `packages/` files |
| fe | claude:sonnet | `bugfix/rm-model-safety-line-fe` | the six source files and six test files of T11, `docs/reviews/2026-11-30-rm-model-safety-fe-security.md` | `apps/api/`, `packages/`, other `apps/web/src/` files |
| docs | plan owner (ARC, orchestrator session) | `bugfix/rm-model-safety-line`, after the tracks merge | `docs/modules/forecast/`, `docs/prd/README.md`, the plan's ledger, `docs/reviews/` review records | `apps/*/src/`, `packages/` |
| qa | QA holder (kujangga) | `bugfix/rm-model-safety-line`, after the records commit | `docs/qa/2026-11-30-rm-model-safety.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

No §6.3 shared file is touched: no `app.routes.ts`, `routeTree.gen.ts`, `permission-scopes.ts`,
schema, enum, or registry change. The one `packages/shared` edit is a comment.

## Execution Context

- Execution mode: `PENDING`
- Transport: `orca` (Orca 1.4.283; every worker and reviewer through `worker-start`)
- Orchestrator: `claude:opus-5-5` (this session)
- Doc author: `claude:opus-5-5` (this session)
- Doc reviewer: `codex:gpt-6.2-sol`, effort `high`
- Main executor (contract, or the only track; solo: may also run `be`): `claude:opus` (no contract track; runs `be`)
- Parallel executors: `be = claude:opus (main executor); fe = claude:sonnet`
- Code reviewer: `codex:gpt-6.2-sol`, effort `PENDING`; fallback `agy:gemini-4-neon-high`, effort `PENDING`
- Review cap: `5` per stage (Full)
- Finish: `stop before push`
- GitHub tracking: `no`
- Team mode: `solo`
- Positions: `SA=kujangga; ARC=kujangga; BE=kujangga; FE=kujangga; QA=kujangga`
- QA report: `docs/qa/2026-11-30-rm-model-safety.md` (black box AC1–AC19, white box BR1–BR10)
- Contract SHA: `n/a` (no contract change; hand-off SHA = the approved plan commit)
- Fork SHA (track worktrees start here): `PENDING`
- Base commit: `PENDING`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): `PENDING`

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus-5-5 | `be6a4ec67` | `feature-design` step 6 part A | pass | Every BR has an AC; AC2, AC4, AC8 cover the rejecting and boundary cases; every `ui.md` Elements row names its data and endpoint |
| smoke | reviewer | codex:gpt-6.2-sol (Codex 0.172.0, Orca 1.4.283) | `38b87be51` | Orca `worker-start` read-only probe in `mackerel-review` | pass | `worker_done` with `git rev-parse` 38b87be51 and empty `git status`, exit 0; no file change in either worktree |
| review-DESIGN | r1 | codex:gpt-6.2-sol high | `38b87be51` | Orca `worker-start`, dispatch `ctx_f5d73c5ddcc0` | REVISE, 1 high + 10 medium open | `docs/reviews/2026-11-30-rm-model-safety-design-r1.md`: all 15 accepted; F2 by user decision Q12 |
| review-DESIGN | r2 | codex:gpt-6.2-sol high | `8d7428727` | Orca `worker-start`, dispatch `ctx_59333111b8a7`, delta `38b87be51..8d7428727` | REVISE, 9 medium open | `docs/reviews/2026-11-30-rm-model-safety-design-r2.md`: all 12 accepted |
| review-DESIGN | r3 | codex:gpt-6.2-sol high | `0668c7f5b` | Orca `worker-start`, dispatch `ctx_dc5847874734`, delta `8d7428727..0668c7f5b` | REVISE, 5 medium open | `docs/reviews/2026-11-30-rm-model-safety-design-r3.md`: all 9 accepted |
| review-DESIGN | r4 | codex:gpt-6.2-sol high | `1da738780` | Orca `worker-start`, dispatch `ctx_ac9b49fb2a78`, delta `0668c7f5b..1da738780` | REVISE, 3 medium open | `docs/reviews/2026-11-30-rm-model-safety-design-r4.md`: all 4 accepted |
| review-DESIGN | r5 (cap) | codex:gpt-6.2-sol high | `f4b0e4a7f` | Orca `worker-start`, dispatch `ctx_07c974555fe6`, delta `1da738780..f4b0e4a7f` | REVISE, 2 medium open | `docs/reviews/2026-11-30-rm-model-safety-design-r5.md`: all 4 accepted and fixed; next: one `fix-only` round r6 (review-loop step 7) |
| review-DESIGN | r6 (fix-only) | codex:gpt-6.2-sol high | `67c4b74b4` | Orca `worker-start`, dispatch `ctx_e6b7df0dcb55`, delta `f4b0e4a7f..67c4b74b4` | REVISE, 2 medium open (help texts T1–T3) | `docs/reviews/2026-11-30-rm-model-safety-design-r6.md`; stopped for the user decision (flow §5) |
| decision | review-DESIGN | user | `d8fdb2467` | AskUserQuestion | short tooltips + one round r7 | README Clarifications Q13 |
| review-DESIGN | r7 (fix-only, user-authorized) | codex:gpt-6.2-sol high | `474f36c90` | Orca `worker-start`, dispatch `ctx_840b09b2f531`, delta `67c4b74b4..474f36c90` | REVISE, 2 medium open | `docs/reviews/2026-11-30-rm-model-safety-design-r7.md`: all 3 accepted, fixed with the reviewer's wording |
| decision | review-DESIGN | user | `e952185cc` | AskUserQuestion | DESIGN loop closed; the r7 wording fixes go to PLAN review r1 | README Clarifications Q14 |
| self-review ARC | T4 | claude:opus-5-5 | `e952185cc` | `feature-plan` checklist | pass after 2 fixes | Every task has Owner, REQUIRED SKILL, Rules, Verification; groups end with self-review and hand-off; every AC1–AC19 clause and BR1–BR10 maps to a task (added AC18 c RM to T7); no shared path between tracks; no §6.3 file; Execution mode and code reviewer effort `PENDING` |
