# Plan: RM safety for Model FG

Date: 2026-11-30 · Branch: `bugfix/rm-model-safety-line` (flow §2.0, escalated bugfix) · Tier: Full
Modules: [forecast/rm-model-safety](../modules/forecast/rm-model-safety/README.md)

## Change brief

- With FG Forecast active, a Model FG keeps its safety inside Forecast M1. RM screens then show
  Safety Stock 0, and Net Stock equals Stok fisik ([README → Problem and impact](../modules/forecast/rm-model-safety/README.md#problem-and-impact)).
- The change moves the safety part S of a Model M1 row into the BOM safety line, inside
  `loadBomProjection` only ([flow.md](../modules/forecast/rm-model-safety/flow.md)). Rules: BR1–BR10.
- Every projection caller follows: Forecast RM, Recommendation, Komposisi bahan, materials, and the
  PS1 paired line ([api.md](../modules/forecast/rm-model-safety/api.md)).
- Three help texts change ([ui.md → Help texts](../modules/forecast/rm-model-safety/ui.md#help-texts-br10)).
- No Prisma schema, no `@erp/shared` change, no new endpoint, no permission key. Inspected models:
  `Forecast`, `FGSafetyStock`, `ForecastSetting` ([data.md](../modules/forecast/rm-model-safety/data.md)).
  No contract lock: the approved plan commit is the hand-off SHA (flow §6.2 step 1).
- Non-goals: Forecast FG values, stored rows, a new safety formula, PERCENTAGE, FG Forecast
  inactive, Others, anchor members, `RM_ENGINE`.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs). Solo mode:
one holder holds every position.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | kujangga | T1–T3 | Ready stop passed (2026-11-30); `self-review SA` row | ARC (kujangga) |
| ARC | kujangga | T4–T5, T13–T14 | Start bundle approved, `self-review ARC` row, hand-off SHA = approved plan commit. Records: module docs `implemented`, PRD row `qa` | BE, FE (kujangga); after T13: QA (kujangga) |
| BE | kujangga | T6–T9 | `be` tasks in the ledger, affected tests and API type check green, security evidence, CODE `be` review `APPROVED`, merged into `<branch>` | ARC (kujangga) for records |
| FE | kujangga | T10–T12 | `fe` task in the ledger, affected tests and web type check green, security evidence, CODE `fe` review `APPROVED`, merged into `<branch>` | ARC (kujangga) for records |
| QA | kujangga | T15–T18 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2 (flow §1 principle 8). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/forecast/rm-model-safety/README.md`, `docs/modules/forecast/rm-model-safety/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-11-30 (commit `be6a4ec67`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, every rejecting rule has a negative AC, every screen element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off: commit `38b87be51` (design), next ARC (kujangga). SA stops | T2 |
| T4 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, every endpoint in `api.md` has a consumer | T3 |
| T5 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off SHA = the approved plan commit (no contract lock). Next BE and FE (kujangga). ARC stops until T9 and T12 | T4 |
| T6 | be | BE | service | `apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts`, `apps/api/src/test/forecast/recipe/recipe-bom.shared.test.ts`, `apps/api/src/test/forecast/recipe/recipe-bom.paired-gross.test.ts` | `backend-dev-flow`, `backend-database`, `backend-testing` | A04, A05, D07, D09, T01, T03, T05, T06 | `bun run --cwd apps/api test src/test/forecast/recipe/recipe-bom.shared.test.ts` fails first on the new AC1, AC3, AC4, AC6, AC7, AC8, AC14 cases and the changed MODEL case (was 0), then passes; AC9, AC10 cases pass; `bun run --cwd apps/api test src/test/forecast/recipe/recipe-bom.paired-gross.test.ts` (PS1 paired line uses the M1 read, see N2); `bun run --cwd apps/api typecheck` | T5 |
| T7 | be | BE | tests | `apps/api/src/test/forecast/rm/rm-planning.source.test.ts`, `apps/api/src/test/forecast/rm/rm-planning.read.test.ts`, `apps/api/src/test/forecast/rm/rm-planning.paired-stock.test.ts`, `apps/api/src/test/forecast/recipe/recipe-bom.service.test.ts`, `apps/api/src/test/forecast/recipe/materials.service.test.ts`, `apps/api/src/test/forecast/forecast.safety-addition.test.ts` | `backend-testing` | T01, T04, T05, T06 | Caller tests, each written to fail on the parent of T6 and pass on T6: RM planning AC1 (need, Safety Stock, Total Demand) and AC2 (Net Stock, Stok fisik) in `rm-planning.read.test.ts`; Komposisi bahan and materials AC5; Forecast FG AC11 unchanged; update `rm-planning.source.test.ts:121-123` (MODEL was 0, see N1). `bun run --cwd apps/api test src/test/forecast/rm/ src/test/forecast/recipe/ src/test/forecast/forecast.safety-addition.test.ts`; `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; security evidence file `docs/reviews/2026-11-30-rm-model-safety-be-security.md`; ledger row `self-review BE`. No full gate here | T7 |
| T9 | be | BE | hand-off | – | none (hand-off) | – | Track branch `bugfix/rm-model-safety-line-be` CODE `be` review `APPROVED`, merged into `<branch>`; next ARC (kujangga). BE stops | T8 |
| T10 | fe | FE | ui | `apps/web/src/features/forecast/rm/components/columns.tsx`, `apps/web/src/features/forecast/rm/components/recommendation-columns.tsx`, `apps/web/src/features/forecast/components/columns.tsx`, `apps/web/src/test/forecast/rm/components/columns.test.tsx`, `apps/web/src/test/forecast/rm/components/recommendation-columns.test.tsx`, `apps/web/src/test/forecast/components/columns.test.tsx` | `frontend-dev-flow`, `frontend-design`, `frontend-ui`, `frontend-testing` | DS-W01, DS-W02, FU01, FT05 | AC13: each test asserts the new help text and that the old statement is gone; fails first. `bun run --cwd apps/web test:ui src/test/forecast/rm/components/columns.test.tsx src/test/forecast/rm/components/recommendation-columns.test.tsx src/test/forecast/components/columns.test.tsx`; `bun run --cwd apps/web typecheck`; check each `ui.md` Elements row and permission matrix line against the three components (L230); visual: `/forecast/rm` and `/forecast` help texts | T5 |
| T11 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; security evidence file `docs/reviews/2026-11-30-rm-model-safety-fe-security.md`; ledger row `self-review FE`. No full gate here | T10 |
| T12 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `bugfix/rm-model-safety-line-fe` CODE `fe` review `APPROVED`, merged into `<branch>`; next ARC (kujangga). FE stops | T11 |
| T13 | docs | ARC | docs | `docs/modules/forecast/rm-model-safety/`, `docs/modules/forecast/fg-safety-stock/README.md`, `docs/modules/forecast/README.md`, `docs/prd/README.md` | `module-documentation` | – | Every `planned` item of the change is `implemented`; BR8a and AC5 rows of fg-safety-stock drop "planned"; PRD row `qa`, `Next: QA`; links resolve. No Postman change: no endpoint or shape change (api.md). Committed before the CODE branch review | T9, T12 |
| T14 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off: records commit, next QA (kujangga). ARC stops | T13 |
| T15 | qa | QA | black box | `docs/qa/2026-11-30-rm-model-safety.md` → Black box | `frontend-testing`, `backend-testing` | – | Per `docs/qa/README.md` → Black box: one case per AC1–AC14 on `/forecast/rm`, `/forecast/recipe`, `/forecast/recipe/materials`, `/forecast`, with the AC12 FINALIZED and Work Order case; every row PASS | T14 |
| T16 | qa | QA | white box | `docs/qa/2026-11-30-rm-model-safety.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | Per `docs/qa/README.md` → White box: one row per BR1–BR10 with `path:line` and its test; security evidence files PASS; CODE branch review `APPROVED` | T14 |
| T17 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a black box case, every BR has a white box row, every finding has a status | T15, T16 |
| T18 | qa | QA | hand-off | `docs/qa/2026-11-30-rm-model-safety.md` → Sign-off | none (hand-off) | – | QA sign-off (the user signs the black box part in solo mode), then `branch-finish`; end stop. QA stops | T17 |

Notes (only decisions a skill template cannot show):
- N1: `apps/api/src/test/forecast/rm/rm-planning.source.test.ts:121-123` asserts safety 0 for a
  `LINEAR_REGRESSION` M1 row. Its fixture has `safety_stock_ratio` 0 and quantity 9. The new value
  depends on the fixture's `is_actionable` (BR2, BR4): 0 when actionable (S = 0), else 9 × 2 = 18.
  T7 sets `is_actionable` explicitly and asserts that value. The old comment changes with it.
- N2: `recipe-bom.shared.ts:148-157` builds the PS1 paired gross from the same `grossForecast` array.
  T6 changes that array once, before `allocateBomForecast` and the paired copy, so both read the
  M1 read (README BR7). Anchor members (`grossFgIds`) keep their gross M1 (BR8).
- N3: `recipe-bom.shared.ts:112-115` selects only `safety_stock_quantity`. T6 adds
  `safety_stock_ratio` and `additional_ratio` to the same `findMany` (D09: no extra query).
- N4: L217 (a UI test per screen AC) does not add web tests for AC1–AC12 and AC14. The web code
  renders these DTO fields unchanged; the existing column tests cover the mapping. QA black box
  checks the screens (T15).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| be | claude:opus (main executor, solo) | `bugfix/rm-model-safety-line-be` | `apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts`, `apps/api/src/test/forecast/`, `docs/reviews/2026-11-30-rm-model-safety-be-security.md` | `apps/web/`, `packages/`, `apps/api/prisma/`, other `apps/api/src/` files |
| fe | claude:sonnet | `bugfix/rm-model-safety-line-fe` | the three component files and three test files of T10, `docs/reviews/2026-11-30-rm-model-safety-fe-security.md` | `apps/api/`, `packages/`, other `apps/web/src/` files |
| docs | plan owner (ARC, orchestrator session) | `bugfix/rm-model-safety-line`, after the tracks merge | `docs/modules/forecast/`, `docs/prd/README.md`, the plan's ledger, `docs/reviews/` review records | `apps/*/src/`, `packages/` |
| qa | QA holder (kujangga) | `bugfix/rm-model-safety-line`, after the records commit | `docs/qa/2026-11-30-rm-model-safety.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

No §6.3 shared file is touched: no `app.routes.ts`, `routeTree.gen.ts`, `permission-scopes.ts`,
schema, or registry change.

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
- QA report: `docs/qa/2026-11-30-rm-model-safety.md` (black box AC1–AC14, white box BR1–BR10)
- Contract SHA: `n/a` (no contract change; hand-off SHA = the approved plan commit)
- Fork SHA (track worktrees start here): `PENDING`
- Base commit: `PENDING`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): `PENDING`

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus-5-5 | `be6a4ec67` | `feature-design` step 6 part A | pass | Every BR has an AC; AC2/AC4/AC8 cover the rejecting and boundary cases; every `ui.md` Elements row names its data and endpoint |
| smoke | reviewer | codex:gpt-6.2-sol (Codex 0.172.0, Orca 1.4.283) | `38b87be51` | Orca `worker-start` read-only probe in `mackerel-review` | pass | `worker_done` with `git rev-parse` 38b87be51 and empty `git status`, exit 0; no file change in either worktree |
