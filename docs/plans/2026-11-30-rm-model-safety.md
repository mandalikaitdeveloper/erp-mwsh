# Plan: RM safety for Model FG

Date: 2026-11-30 · Branch: `bugfix/rm-model-safety-line` (flow §2.0, escalated bugfix) · Tier: Full
Modules: [forecast/rm-model-safety](../modules/forecast/rm-model-safety/README.md)

## Change brief

- With FG Forecast active, a Model FG keeps its safety inside Forecast M1. RM screens then show
  Safety Stock 0, and Net Stock equals Stok fisik ([README → Problem and impact](../modules/forecast/rm-model-safety/README.md#problem-and-impact)).
- The change moves the safety part S of a Model M1 row into the BOM safety line, inside
  `loadBomProjection` ([flow.md](../modules/forecast/rm-model-safety/flow.md)). S uses `Prisma.Decimal`.
  Rules: BR1–BR11.
- Every read through the projection follows: Forecast RM list, detail, planning report, reports,
  sort, Recommendation, Komposisi bahan, Recipe reports, materials, the anchor preview, and the
  PS1 paired line ([api.md](../modules/forecast/rm-model-safety/api.md)).
- BR11 (Q15): the Forecast RM list and detail convert the RM safety through the existing BOM guard,
  so an extreme value answers 400 instead of an imprecise number.
- Five texts change ([ui.md → Texts](../modules/forecast/rm-model-safety/ui.md#texts-br10)), and one
  comment in `packages/shared/src/forecast/recipe/recipe.schema.ts`.
- A golden fixture set guards the projection values (T13, Q16).
- No Prisma schema, no `@erp/shared` schema change, no new endpoint, no permission key. Inspected
  models: `Forecast`, `FGSafetyStock`, `ForecastSetting`, `FinishGood` ([data.md](../modules/forecast/rm-model-safety/data.md)).
  No contract lock: the approved plan commit is the hand-off SHA (flow §6.2 step 1).
- Non-goals: Forecast FG values, stored rows, a new safety formula, PERCENTAGE, FG Forecast
  inactive, Others, FG read as anchor members, `RM_ENGINE`, the sort horizon gap, the unguarded
  monthly need (README Open questions).

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs). Solo mode:
one holder holds every position.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | kujangga | T1–T3 | Ready stop passed (2026-11-30); `self-review SA` row | ARC (kujangga) |
| ARC | kujangga | T4–T5, T15–T16 | DESIGN loop closed by the user (Q14), PLAN review `APPROVED`, start bundle approved, `self-review ARC` row, hand-off SHA = approved plan commit. Records: module docs `implemented`, PRD row `qa`, Postman | BE, FE (kujangga); after T15: QA (kujangga) |
| BE | kujangga | T6–T11 | `be` tasks in the ledger, affected tests, golden check, and API type check green, security evidence, CODE `be` review `APPROVED`, merged into `<branch>` | ARC (kujangga) for records |
| FE | kujangga | T12–T14 | `fe` task in the ledger, affected tests and web type check green, security evidence, CODE `fe` review `APPROVED`, merged into `<branch>` | ARC (kujangga) for records |
| QA | kujangga | T17–T20 | CODE branch review `APPROVED`, QA report with every case PASS, no open high or medium finding; the user's black box signature waits for the end stop | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2 (flow §1 principle 8). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/forecast/rm-model-safety/README.md`, `docs/modules/forecast/rm-model-safety/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-11-30 (commit `be6a4ec67`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, every rejecting rule has a negative AC, every screen element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off: design commit, next ARC (kujangga). SA stops | T2 |
| T4 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, every endpoint in `api.md` has a consumer or a legacy note | T3 |
| T5 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off SHA = the approved plan commit (no contract lock). Next BE and FE (kujangga). ARC stops until T11 and T14 | T4 |
| T6 | be | BE | service | `apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts`, `packages/shared/src/forecast/recipe/recipe.schema.ts` (comment at `:58-59` only), `apps/api/src/test/forecast/recipe/recipe-bom.shared.test.ts`, `apps/api/src/test/forecast/recipe/recipe-bom.paired-gross.test.ts`, `apps/api/src/test/forecast/recipe/recipe-bom.service.test.ts`, `apps/api/src/test/forecast/recipe/materials.service.test.ts`, `apps/api/src/test/forecast/rm/rm-planning.source.test.ts`, `apps/api/src/test/golden/rm-model-safety.json` (new), `apps/api/src/test/golden/rm-model-safety.golden.test.ts` (new), `apps/api/src/test/arch/golden-fixtures.arch.test.ts` (folder list assertion at `:261` only; amendment, see ledger) | `backend-dev-flow`, `backend-database`, `backend-testing` | A04, A05, D07, D09, T01, T03, T05, T06, T09, T13 | RED first, before the code change, output kept in the ledger, for the changed behavior only: the golden runner and the projection cases AC1, AC3, AC4 (Final 50 and 0), AC6, AC7, AC9 d, AC14, AC17 a b c, AC18 a b d e, read through `pairedGrossFgIds` for the pre-allocation M1 read (N2); and the five known old expectations (N1). AC8 (−50 and −100), AC9 a b, AC10 a, and AC18 c are regression controls: green before and after. Then GREEN: `bun run --cwd apps/api test src/test/forecast/recipe/recipe-bom.shared.test.ts src/test/forecast/recipe/recipe-bom.paired-gross.test.ts src/test/forecast/recipe/recipe-bom.service.test.ts src/test/forecast/recipe/materials.service.test.ts src/test/forecast/rm/rm-planning.source.test.ts src/test/golden/rm-model-safety.golden.test.ts`; `bun run --cwd apps/api check:arch` (golden tags, N8); `bun run --cwd packages/shared gate`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck`; after the task commit, `bun run check:golden` on that SHA (it reads committed files only); T09 manual check in the ledger: one `fGSafetyStock.findMany` per call for 1 FG and for 3 FG (N3) | T5 |
| T7 | be | BE | service | `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts`, `apps/api/src/test/forecast/rm/rm-planning.read.test.ts`, `apps/api/src/test/forecast/rm/rm-planning.paired-stock.test.ts`, `apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts` | `backend-dev-flow`, `backend-endpoint`, `backend-testing` | A04, D07, H06, T01, T02, T03, T05, T06 | BR11 guard test-first: `GET /forecast/rm` and `GET /forecast/rm/:rm_slug` with the AC18 b inputs answer 400 and its message; fails first. RM wire values per clause, each naming its value before T6: AC1, AC2, AC3, AC4 (Final 50 and 0), AC6, AC7, AC8 (−50 and −100), AC9 d, AC10 b, AC14, AC16, AC17 a, AC18 c. L009 mutation check per behavior for the wire tests (N6). `bun run --cwd apps/api test src/test/forecast/rm/rm-planning.read.test.ts src/test/forecast/rm/rm-planning.paired-stock.test.ts src/test/forecast/rm/rm-forecast.routes.test.ts`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | tests | `apps/api/src/test/forecast/rm/rm-planning.anchor.test.ts`, `apps/api/src/test/forecast/rm/anchor-group/anchor-group.routes.test.ts` | `backend-testing` | T01, T02, T04, T05, T06 | Anchor cases with the group helpers of `rm-planning.anchor.test.ts` (N5): AC9 c (RM M member read and Komposisi bahan of FG Y), AC15 (anchor RM `planning.safety_stock` 160; preview `anchor.stock_unit_need` 440 in `anchor-group.routes.test.ts`), AC19 b (three pages, no TESTER group filter), AC18 b on a non-member FG of an anchor RM (400 with the prefix "Grup anchor <nama>: "), and AC18 d on the same anchor RM list and detail (400 without a prefix). Each names its value before T6. L009 mutation check (N6). `bun run --cwd apps/api test src/test/forecast/rm/rm-planning.anchor.test.ts src/test/forecast/rm/anchor-group/anchor-group.routes.test.ts`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | tests | `apps/api/src/test/forecast/rm/rm-planning.report.test.ts`, `apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts`, `apps/api/src/test/forecast/recipe/recipe-bom.service.test.ts`, `apps/api/src/test/forecast/recipe/recipe.routes.test.ts`, `apps/api/src/test/forecast/recipe/materials.service.test.ts`, `apps/api/src/test/forecast/recipe/materials.routes.test.ts`, `apps/api/src/test/forecast/recipe/recipe-bom.utils.test.ts`, `apps/api/src/test/forecast/forecast.safety-addition.test.ts` | `backend-testing`, `export-csv`, `print-report` | T01, T02, T04, T05, T06 | Other readers on the AC1 fixture, each naming its value before T6: AC19 a (detail, planning report, and `sortBy=need_produce` with `sortOrder=desc`: RM S with a fixed FG_BOM need 500 comes before RM R 440); RM CSV and print with the Safety Stock column 160; legacy `GET /forecast/rm/export` default mode `FINAL_FORECAST` M1 440, `NEED_PURCHASE` −560, `RECOMMENDATION_QUANTITY`; AC5 (recipe list `calculation.forecast` 220, `calculation.safety_stock` 80, ingredient 440 and 160; Recipe CSV and print `bom-safety-stock` 80; materials allocations, totals, `total_requirement` 1,160, `stock_gap` −160); AC18 b through `app.request` on `GET /forecast/recipe` and `GET /forecast/recipe/materials/:rm_slug` (400 and its message), plus a unit test that `bomValueToAmount` rejects a value above the safe integer in `apps/api/src/test/forecast/recipe/recipe-bom.utils.test.ts` (N6); AC11 (Forecast FG unchanged). AB1: rerun the existing `forecast.routes.test.ts` PATCH `/safety-ratio` cases and `packages/shared` `forecast.schema.test.ts` bound cases (N7). L009 mutation check (N6). `bun run --cwd apps/api test src/test/forecast/rm/rm-planning.report.test.ts src/test/forecast/rm/rm-forecast.routes.test.ts src/test/forecast/recipe/ src/test/forecast/forecast.safety-addition.test.ts src/test/forecast/forecast.routes.test.ts`; `cd packages/shared && bun test src/forecast/forecast.schema.test.ts`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` | T8 |
| T10 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` green; security evidence file `docs/reviews/2026-11-30-rm-model-safety-be-security.md`; the orchestrator writes ledger row `self-review BE`. No full gate here | T9 |
| T11 | be | BE | hand-off | – | none (hand-off) | – | Track branch `bugfix/rm-model-safety-line-be` CODE `be` review `APPROVED`, merged into `<branch>`; next ARC (kujangga). BE stops | T10 |
| T12 | fe | FE | ui | `apps/web/src/features/forecast/rm/components/columns.tsx`, `apps/web/src/features/forecast/rm/components/recommendation-columns.tsx`, `apps/web/src/features/forecast/components/columns.tsx`, `apps/web/src/features/forecast/recipe/bom-safety-text.ts`, `apps/web/src/features/forecast/recipe/components/recipe-bom-columns.tsx`, `apps/web/src/features/forecast/recipe/materials/components/material-summary.tsx`, `apps/web/src/test/forecast/rm/components/columns.test.tsx`, `apps/web/src/test/forecast/rm/components/recommendation-columns.test.tsx`, `apps/web/src/test/forecast/rm/components/work-order-dialog.test.tsx`, `apps/web/src/test/forecast/components/columns.test.tsx`, `apps/web/src/test/forecast/recipe/components/columns.test.tsx`, `apps/web/src/test/forecast/recipe/materials/materials-detail.test.tsx`, `apps/web/src/test/forecast/recipe/bom-safety-text.test.ts` (new), `apps/web/src/features/forecast/components/forecast-safety-hints.ts` (new, CODE fe r1 C7), `apps/web/src/features/forecast/rm/components/rm-safety-hint.ts` (new, CODE fe r1 C8), `apps/web/src/test/forecast/keyboard.ts` (new, shared tab helper), `apps/web/src/test/forecast/rm/components/index.test.tsx` (CODE fe r2 C1) | `frontend-dev-flow`, `frontend-design`, `frontend-ui`, `frontend-testing` | DS-W01, DS-W02, FU01, FU05, FT05, FA10 | AC13 fails first: each test focuses the existing help trigger with the keyboard, then asserts every AC13 statement of its text in the rendered hint and that "tidak ditambahkan lagi" and "tidak menambahkannya lagi" are gone (T1, T2, T3, T5). T4: render `recipeBomColumns` and assert the caption text and its `whitespace-normal` class. Coverage controls, green before and after because the web renders server values: AC5 render: `materials-detail.test.tsx` with `total_requirement` 1,160 and `stock_gap` −160 shows "Stok tidak cukup". AC12 render: `work-order-dialog.test.tsx` opens with 600 for a stored Work Order and with `recommendation_quantity` 160 without one, and shows Net Stock 840. `bun run --cwd apps/web test:ui src/test/forecast/rm/components/columns.test.tsx src/test/forecast/rm/components/recommendation-columns.test.tsx src/test/forecast/rm/components/work-order-dialog.test.tsx src/test/forecast/components/columns.test.tsx src/test/forecast/recipe/components/columns.test.tsx src/test/forecast/recipe/materials/materials-detail.test.tsx`; `bun run --cwd apps/web test:logic src/test/forecast/recipe/bom-safety-text.test.ts`; `bun run --cwd apps/web typecheck`; check each `ui.md` Elements row and permission matrix line against the components (L230); visual: `/forecast/rm`, `/forecast`, `/forecast/recipe` at a narrow viewport for the T4 caption, `/forecast/recipe/materials/$rm_slug` | T5 |
| T13 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; security evidence file `docs/reviews/2026-11-30-rm-model-safety-fe-security.md`; the orchestrator writes ledger row `self-review FE`. No full gate here | T12 |
| T14 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `bugfix/rm-model-safety-line-fe` CODE `fe` review `APPROVED`, merged into `<branch>`; next ARC (kujangga). FE stops | T13 |
| T15 | docs | ARC | docs | `docs/modules/forecast/rm-model-safety/`, `docs/modules/forecast/fg-safety-stock/README.md`, `docs/modules/forecast/fg-safety-stock/flow.md`, `docs/modules/forecast/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Every `planned` item of the change is `implemented`; fg-safety-stock BR8a, AC5, and `flow.md` (Model safety line, `:15`, `:44-49`) state the new rule; PRD row `qa`, `Next: QA`; Postman descriptions of the Recipe, materials, and Forecast RM reads name the Model safety source and the BR11 400, then `bun run --cwd apps/api postman:validate`; links resolve. Committed before the CODE branch review | T11, T14 |
| T16 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off: records commit, next QA (kujangga). ARC stops | T15 |
| T17 | qa | QA | black box | `docs/qa/2026-11-30-rm-model-safety.md` → Black box | `frontend-testing`, `backend-testing` | – | Per `docs/qa/README.md` → Black box: one case per AC1–AC19 clause on the screens of `ui.md`, with the AC12 FINALIZED and Work Order case; every row PASS | T16 |
| T18 | qa | QA | white box | `docs/qa/2026-11-30-rm-model-safety.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | Per `docs/qa/README.md` → White box: one row per BR1–BR11 with `path:line` and its test; security evidence files PASS; CODE branch review `APPROVED` | T16 |
| T19 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | The orchestrator writes ledger row `self-review QA`: every AC has a black box case, every BR has a white box row, every finding has a status | T17, T18 |
| T20 | qa | QA | hand-off | `docs/qa/2026-11-30-rm-model-safety.md` → Sign-off | none (hand-off) | – | QA report with the agent result and the user's black box signature `PENDING`; `branch-finish` takes it to the end stop, where the user signs (flow §5). QA stops | T19 |

Notes (only decisions a skill template cannot show):
- N1: Known old expectations that T6 changes in the same commit, with the fixture defaults
  `model_used` `LINEAR_REGRESSION` and `is_actionable` false (`apps/api/prisma/schema.prisma:542`, `:551`):
  `recipe-bom.shared.test.ts:205-215` (Model safety line 0), `recipe-bom.service.test.ts:111-134`
  (FG and RM safety 0/0 → 8/2), `recipe-bom.shared.test.ts:121-140` (FG GENERAL, Model, not actionable,
  Safety FC 8: safety line 0 → 8), `materials.service.test.ts:142-158` (safety 0 → 2, total 45 → 47,
  `stock_gap` −30 → −32),
  `rm-planning.source.test.ts:121-123` (0 → 18; the fixture is not actionable, so the Safety FC 9 × 2
  applies). Capture each RED before the code change.
- N2: `recipe-bom.shared.ts:148-157` builds the PS1 paired gross from the same `grossForecast` array.
  T6 changes that array once, before `allocateBomForecast` and the paired copy, so both read the
  M1 read (README BR7). The projection tests pass `pairedGrossFgIds` to read the unrounded M1 read
  (AC17 a 9.5). FG in `grossFgIds` keep their gross M1 (BR8).
- N3: `recipe-bom.shared.ts:112-118` selects only `safety_stock_quantity`. It turns it into a number at
  `:118`; T6 keeps it a `Prisma.Decimal` until the BR4 rounding and the BR11 guard (AC18 e). T6 adds
  `safety_stock_ratio` and `additional_ratio` to the same `findMany` (D09). The BR1 predicate is
  `model_used !== "PERCENTAGE"`, as at `:165`. S is a `Prisma.Decimal`; the safety line uses
  `ROUND_HALF_UP` (README SOP D07). ERP has no statement-count helper (T09), so the batch check is a
  manual review recorded in the ledger.
- N4: L217: AC5 and AC12 get web render tests in T12. AC1–AC4, AC6–AC11, and AC14–AC19 show server
  fields that the web renders unchanged (FA10); the existing column tests cover the mapping, and QA
  black box checks the screens (T17).
- N5: `createTesterGroup` and its cleanup hooks are local to `rm-planning.anchor.test.ts`
  (`:57-58`, `:81-108`). T8 writes AC9 c, AC15, and AC19 b there. AC19 b lists without the default
  TESTER group of `testerQuery` (`:111-113`) and narrows the list to the three fixture RM by their
  code with `search`.
- N6: L009 for tests written after the code: break the code once per behavior, run the task's tests,
  see the matching test fail, restore the line. Mutations: drop the BR3 subtraction (M1 read cases),
  replace the BR4 safety line with 0 (safety cases), pass no member set (anchor cases), and bypass
  each overflow guard alone: the safety-line guard in `loadBomProjection` (AC18 d e, T6), the RM read
  guard (AC18 b regular, T7), the anchor source guard (AC18 b anchor, T8, `rm-planning.source.shared.ts:332-337`),
  the Recipe conversion guard (`recipe/recipe.service.ts:67`, T9), and the materials guards (T9). The
  materials allocation guard (`recipe/materials/materials.service.ts:105`) cannot fail alone through
  the API: the total adds every allocation, all values are at least 0, so the total guard (`:109-110`)
  fires for the same input with the same message, and so does the safety total in `bomTotalsToWire`
  (`lib/planning/recipe-bom.utils.ts:138`, called at `materials.service.ts:127`). The materials mutation
  bypasses all three together and must turn the AC18 b HTTP 400 test red; the `bomValueToAmount` unit test proves the allocation helper alone. Record the failing
  test of each mutation in the ledger. Never commit a mutation.
- N7: AB1 needs no new test: `apps/api/src/test/forecast/forecast.routes.test.ts:53` and `:277-295`
  (the permission matrix case for PATCH `/safety-ratio`), `:876-935` (activity log) and `packages/shared/src/forecast/forecast.schema.test.ts:232-241` (bound
  999.99 and 1000) prove it. T9 reruns both.
- N8: The golden set needs active cases with the tags `boundary`, `missing_data`, `rounding`, and
  `large_value` (`apps/api/src/test/arch/golden-fixtures.arch.test.ts:10`, `:97-101`). Map them as README
  SOP T13 says: boundary AC4 and AC17 b, missing_data AC18 c, rounding AC17 a and c, large_value AC18 b.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| be | claude:opus (main executor, solo) | `bugfix/rm-model-safety-line-be` | `apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts`, `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts`, `apps/api/src/lib/planning/recipe-bom.utils.ts` (Decimal precision and the guard compare only; CODE be r1 amendment), `packages/shared/src/forecast/recipe/recipe.schema.ts` (comment only), the test files of T6–T9, `apps/api/src/test/forecast/rm/rm-model-safety.fixture.ts` (new, CODE be r1 BB5), `apps/api/src/test/golden/rm-model-safety.json`, `apps/api/src/test/golden/rm-model-safety.golden.test.ts`, `apps/api/src/test/arch/golden-fixtures.arch.test.ts` (folder list assertion only), `docs/reviews/2026-11-30-rm-model-safety-be-security.md` | `apps/web/`, `apps/api/prisma/`, other `apps/api/src/` and `packages/` files, the plan |
| fe | claude:sonnet | `bugfix/rm-model-safety-line-fe` | the source files and test files of T12, the two new hint files of the CODE fe r1 amendment, `docs/reviews/2026-11-30-rm-model-safety-fe-security.md` | `apps/api/`, `packages/`, other `apps/web/src/` files, the plan |
| docs | the orchestrator session (ARC) | `bugfix/rm-model-safety-line`, after the tracks merge | `docs/modules/forecast/`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `docs/reviews/2026-11-30-rm-model-safety-design-*.md`, `-plan-*.md`, `-code-*.md`, and the plan with its ledger | `apps/*/src/`, `packages/` |
| qa | QA holder (kujangga) | `bugfix/rm-model-safety-line`, after the records commit | `docs/qa/2026-11-30-rm-model-safety.md`, `docs/reviews/2026-11-30-rm-model-safety-qa-*.md` | `apps/`, `packages/`, `docs/modules/`, the plan |

The orchestrator is the only ledger writer (flow §7); workers and QA report their rows to it. Two
§6.3 files are touched, each with one owner: `packages/shared/src/forecast/recipe/recipe.schema.ts`
(comment only) belongs to `be`; `docs/prd/README.md` belongs to `docs`. No `app.routes.ts`,
`routeTree.gen.ts`, `permission-scopes.ts`, schema, enum, or registry change.

## Execution Context

- Execution mode: `1` (Full execution; user, start bundle 2026-11-30)
- Transport: `orca` (Orca 1.4.283; every worker and reviewer through `worker-start`)
- Orchestrator: `claude:opus-5-5` (this session)
- Doc author: `claude:opus-5-5` (this session)
- Doc reviewer: `codex:gpt-6.2-sol`, effort `high`
- Main executor (contract, or the only track; solo: may also run `be`): `claude:opus` (no contract track; runs `be`)
- Parallel executors: `be = claude:opus (main executor); fe = claude:sonnet`
- Code reviewer: `codex:gpt-6.2-sol`, effort `high`; fallback `agy:gemini-4-neon-high`, effort `high`
- Review cap: `5` per stage (Full)
- Finish: `stop before push` (the PR later needs the CI label `golden-fixture-approved`, T13)
- GitHub tracking: `no`
- Team mode: `solo`
- Positions: `SA=kujangga; ARC=kujangga; BE=kujangga; FE=kujangga; QA=kujangga`
- QA report: `docs/qa/2026-11-30-rm-model-safety.md` (black box AC1–AC19, white box BR1–BR11)
- Contract SHA: `n/a` (no contract change; hand-off SHA = the approved plan commit)
- Fork SHA (track worktrees start here): `cc963c0da`
- Base commit: `248b98294` (origin/main at branch start)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): be = worktree `../mackerel-be` on `bugfix/rm-model-safety-line-be`, dev `flamboyan_rms_be`, test `flamboyan_rms_be_test` (Postgres 127.0.0.1:55440), Redis 127.0.0.1:6380 index 9 (dbsize 0 at assignment, L105), no API or Vite port (tests only); fe = worktree `../mackerel-fe` on `bugfix/rm-model-safety-line-fe`, Vitest only, no database or Redis. One owner per slot; the orchestrator reuses the be slot in O7 only after the be track settles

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
| review-PLAN | r1 | codex:gpt-6.2-sol high | `7fe4afce0` | Orca `worker-start`, dispatch `ctx_166a911056c6` | REVISE, 13 medium open | `docs/reviews/2026-11-30-rm-model-safety-plan-r1.md`: all 15 accepted; P10 and P11 by user decisions Q15 and Q16 |
| review-PLAN | r2 | codex:gpt-6.2-sol high | `2b46a3f5f` | Orca `worker-start`, dispatch `ctx_300c8fc38ebe`, delta `7fe4afce0..2b46a3f5f` | REVISE, 6 medium open | `docs/reviews/2026-11-30-rm-model-safety-plan-r2.md`: all 9 accepted |
| review-PLAN | r3 | codex:gpt-6.2-sol high | `302c9dcbc` | Orca `worker-start`, dispatch `ctx_46844c7aafe5`, delta `2b46a3f5f..302c9dcbc` | REVISE, 3 medium open | `docs/reviews/2026-11-30-rm-model-safety-plan-r3.md`: all 3 accepted |
| review-PLAN | r4 | codex:gpt-6.2-sol high | `a589c4423` | Orca `worker-start`, dispatch `ctx_5342cd13c5eb`, delta `302c9dcbc..a589c4423` | REVISE, 2 medium open | `docs/reviews/2026-11-30-rm-model-safety-plan-r4.md`: P25 accepted; P26 accepted in part, the separate API failure rejected with evidence |
| review-PLAN | r5 (cap) | codex:gpt-6.2-sol high | `68d3c952c` | Orca `worker-start`, dispatch `ctx_fde9aa2bfa14`, delta `a589c4423..68d3c952c` | REVISE, 1 medium open; the P26 rejection accepted by the reviewer | `docs/reviews/2026-11-30-rm-model-safety-plan-r5.md`: both accepted and fixed; next: one `fix-only` round r6 |
| review-PLAN | r6 (fix-only) | codex:gpt-6.2-sol high | `dfdb740eb` | Orca `worker-start`, dispatch `ctx_57086981eb94`, delta `68d3c952c..dfdb740eb` | APPROVED, 0 high or medium open; P29 low accepted | `docs/reviews/2026-11-30-rm-model-safety-plan-r6.md` |
| start bundle | – | user | `43167f3f0` | AskUserQuestion | approved: module docs, plan, 3 ASSUMPTION rows; mode 1; code reviewer effort high, fallback high | user answer 2026-11-30, after the scope question (FG Forecast active and a Model M1 row only) |
| smoke | worker | claude:opus (Claude 2.1.332, Orca 1.4.283) | `cc963c0da` | Orca `worker-start` probe in a throwaway worktree, dispatch `ctx_128288a3b3a5` + follow-up `ctx_3883a97057e9` | pass | file, `bun --version` 1.4.5, `git status`, `pg_isready` 127.0.0.1:55440, two commits, `worker_done`; Redis 6380 PONG on the follow-up (the first try lacked `node_modules` in the probe worktree, an orchestrator setup slip) |
| smoke | worker | claude:sonnet (Claude 2.1.332, Orca 1.4.283) | `cc963c0da` | Orca `worker-start` probe, dispatch `ctx_354d24260bd7` | pass for the fe role | file, `bun --version`, `git status`, `pg_isready`, two commits, `worker_done`, clean tree; Redis step not reached (no `node_modules` in the probe worktree); fe runs Vitest only |
| smoke | reviewer | agy:gemini-4-neon-high (AGY 1.5.18, Orca 1.4.283) | `cc963c0da` | Orca `worker-start` read-only probe in `mackerel-review`, dispatch `ctx_92643e005f4d` | pass | `worker_done` with SHA cc963c0da, empty `git status`, no file change |
| env | be | orchestrator | `cc963c0da` | `createdb -T template0` x2; `prisma migrate deploy` on dev and test; `prisma generate`; `bun run build` | 0 | `flamboyan_rms_be`, `flamboyan_rms_be_test` on 127.0.0.1:55440; Redis 6380 index 9 dbsize 0 |
| baseline | be | orchestrator | `cc963c0da` | `bun run --cwd apps/api gate`; `bun run --cwd apps/api test src/test/forecast/ src/test/golden/` | 0, 0 | gate green; 1782 pass, 0 fail, 109 files |
| baseline | fe | orchestrator | `cc963c0da` | `bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui src/test/forecast` | 0, 0 | 460 files 4103 tests; 70 files 699 tests |
| launch | T6 | claude:opus | `cc963c0da` → pending | Orca `worker-start` in `mackerel-be`, dispatch `ctx_4050adedb30f` | running | spec: T6 only (L215) |
| launch | T12–T13 | claude:sonnet | `cc963c0da` → pending | Orca `worker-start` in `mackerel-fe`, dispatch `ctx_0905291b847e` | running | spec: T12, then the security checkpoint |
| amendment | T6 | orchestrator | `6102fc5f7` | worker question `msg_a287f39f5014` | allowed | The exact folder list at `apps/api/src/test/arch/golden-fixtures.arch.test.ts:261` must name the new golden set (Q16). The plan missed this exact-list assertion (L148). T6 Files and be ownership gain that one assertion |
| task | T12 | claude:sonnet | `cc963c0da` → `d3e8dd586` | `test:ui` 6 files; `test:logic` bom-safety-text; `apps/web` typecheck, gate; `test:ui src/test/forecast`; verify-greps | RED 5 + 3 fail → GREEN 117 + 4 pass; 0 on every check | worker report `ctx_0905291b847e`; orchestrator rerun of `test:logic` bom-safety-text 4/4; scope check: 14 files, all owned; transcript has no forbidden command; visual checks PENDING → T17 (browser needs the user yes). Note: the worker read the track files directly instead of loading `feature-context-load` in full |
| self-review FE | T13 | claude:sonnet | `d3e8dd586` → `e0f60b8a5` | `frontend-security-review`; `check:security` (base 248b98294) | PASS, 0 findings | `docs/reviews/2026-11-30-rm-model-safety-fe-security.md` (b67110791, e0f60b8a5); no continuation needed; fe track settled |
| launch | review-CODE fe r1 | codex:gpt-6.2-sol high | `e0f60b8a5` | Orca `worker-start` in `mackerel-review`, dispatch `ctx_ebc6891753f4` | running | diff `cc963c0da..e0f60b8a5` |
| review-CODE fe | r1 | codex:gpt-6.2-sol high | `e0f60b8a5` | Orca `worker-start`, dispatch `ctx_ebc6891753f4`, diff `cc963c0da..e0f60b8a5` | REVISE, 7 medium open | `docs/reviews/2026-11-30-rm-model-safety-code-fe-r1.md`: C1–C4, C6–C9 accepted; C5 rejected as a fix (pre-existing at the fork), accepted as a doc fix; ui.md T6 and the C1 note, plan amendment for two hint files |
| task | T6 | claude:opus | `cc963c0da` → `8f48a95c6` | baseline 5 files; RED 6 files; GREEN 6 files; L009 M1–M5; `check:arch`; `packages/shared` gate; `apps/api` typecheck; `check:conventions`; `check:golden` after the commit | baseline 0 (60 pass); RED 1 (34 fail, 63 pass); GREEN 0 (97 pass); mutations 1 each; 0 on every check | worker report `ctx_4050adedb30f` (logs `/tmp/rm-model-safety/`); orchestrator rerun: golden + projection 57 pass; scope check: 10 files, all owned (arch list per the T6 amendment); transcript clean; golden set 15 cases, tags boundary, missing_data, rounding, large_value; T09 manual: one `fGSafetyStock.findMany` per call for 1 and 3 FG |
| task | T12 fix r1 | claude:sonnet | `e0f60b8a5` → `726572394` | `apps/web` gate; `test:ui src/test/forecast`; `test:logic` bom-safety-text; verify-greps; `check:security --base 248b98294` | 0 on every check (711 UI tests) | worker report `ctx_ff5b84ce4992`: c764aa806 fixes C1–C4, C6–C8; 726572394 fixes C9. RED: old T6 text and a tabIndex −1 mutation fail. `@testing-library/user-event` is not a dependency, so C3 uses a local `tabTo()`; four copies → author-side DRY follow-up (amendment: `apps/web/src/test/forecast/keyboard.ts`) |
| task | T12 DRY | claude:sonnet | `726572394` → `506e62c91` | `test:ui` 4 files; `apps/web` gate; verify-greps | 0 (92 tests); 0; 0 | `ctx_318efb7b74c3`: `tabTo()` moved to `apps/web/src/test/forecast/keyboard.ts`; F005 warning is in `integration-client-form.schema.ts`, outside this change |
| review-CODE fe | r2 | codex:gpt-6.2-sol high | `506e62c91` | Orca `worker-start`, dispatch `ctx_16da182ee83e`, delta `e0f60b8a5..506e62c91` | REVISE, 2 medium open | `docs/reviews/2026-11-30-rm-model-safety-code-fe-r2.md`: all 6 accepted; T6 text rescoped in ui.md and AC13; fix dispatch `ctx_9e9273cc1704` |
| task | T7 | claude:opus | `8f48a95c6` → `ed58f5a77` | RED/GREEN 3 files; `apps/api` typecheck; L009 x4 | RED 1 (2 fail: AC18 b list, detail 200 ≠ 400); GREEN 0 (151 pass); typecheck 0 after a fix of two new test lines; mutations 1 each | worker report `ctx_6a026a5df018`; orchestrator rerun 151 pass; scope: 4 files, code change = the two guarded conversions at `rm-forecast.read.shared.ts:680`, `:854`; transcript clean |
| task | T12 fix r2 | claude:sonnet | `506e62c91` → `fb47b176f` | `apps/web` gate; `test:ui src/test/forecast`; `test:logic` bom-safety-text; verify-greps; `check:security` | 0 on every check (712 UI tests) | `ctx_9e9273cc1704`: ec9ef871a (C1–C4, C6), fb47b176f (evidence re-review); RED: old T6 text fails; scope: 9 files, all owned |
| review-CODE fe | r3 | codex:gpt-6.2-sol high | `fb47b176f` | Orca `worker-start`, dispatch `ctx_a8d47f7950d9`, delta `506e62c91..fb47b176f` | REVISE, 1 medium open | `docs/reviews/2026-11-30-rm-model-safety-code-fe-r3.md`: both accepted; ui.md T6 "FG Model biasa"; follow-up `ctx_3ebd987d6bee` |
| task | T12 fix r3 | claude:sonnet | `fb47b176f` → `8fa8da3c9` | `test:ui src/test/forecast`; `apps/web` gate; verify-greps; `check:security` | 0 (712 UI tests) | `ctx_3ebd987d6bee`: 6f29ec09e (C2 "FG Model biasa", C7 stub cleanup), 8fa8da3c9 (evidence) |
| review-CODE fe | r4 | codex:gpt-6.2-sol high | `8fa8da3c9` | Orca `worker-start`, dispatch `ctx_031b0907a780`, delta `fb47b176f..8fa8da3c9` | APPROVED, 0 open | `docs/reviews/2026-11-30-rm-model-safety-code-fe-r4.md`; fe code review gate closed |
| task | T8 | claude:opus | `ed58f5a77` → `23e092dbf` | 2 test files; `apps/api` typecheck; L009 x5 | 0 (94 pass, baseline 88); 0; mutations 1 each | worker report `ctx_4f7cd4cb1752`; orchestrator rerun 94 pass; scope: 2 test files; transcript clean; AC9 c, AC15 RM and preview, AC19 b, AC18 b anchor (prefix), AC18 d anchor (no prefix) |
| task | T9 | claude:opus | `23e092dbf` → `dc29a14f3` | T9 test set; `packages/shared` forecast.schema test; `apps/api` typecheck (NODE_OPTIONS form); L009 A–E | 0 (468 pass, baseline 451); 0 (73 pass); 0; mutations 1 each | worker report `ctx_a66b05a68a06` (`/tmp/rm-model-safety/t9-report.md`); orchestrator rerun 236 pass on the recipe folder + report test; scope: 8 test files, no product file; transcript clean; materials guards mutated together (N6) and `bomValueToAmount` unit alone |
| amendment | T6–T10 | orchestrator | – | plan text | – | The plain `bun run --cwd apps/api typecheck` runs out of heap on this host (L067); T6–T10 Verification now names the `NODE_OPTIONS=--max-old-space-size=8192` form, as the workers ran it |
| self-review BE | T10 | claude:opus | `dc29a14f3` → `bf5ca763d` | `backend-security-review` on `cc963c0da..dc29a14f3`; `bun run check:security -- --base 248b98294 --head HEAD` twice | pass: 0 high, 0 medium, 1 low (SEC-1 recorded risk) | `docs/reviews/2026-11-30-rm-model-safety-be-security.md` (30c54e2bc, bf5ca763d); 17 test files 454 pass; scan PASS (44 files); SEC-1 accepted as recorded risk (BR11, Q15), README Open questions; no continuation needed |
| launch | review-CODE be r1 | codex:gpt-6.2-sol high | `bf5ca763d` | Orca `worker-start` x3 slices (rule 8: at most 10 files each): A `ctx_aac843324b9b`, B1 `ctx_c520a5f347ec`, B2 `ctx_b893fca95cb9` | running | diff `cc963c0da..bf5ca763d` split A (product, golden, projection tests, evidence), B1 (RM tests), B2 (Recipe and materials tests) |
| review-CODE be | r1 | codex:gpt-6.2-sol high | `bf5ca763d` | Orca `worker-start` x3 slices: A `ctx_aac843324b9b`, B1 `ctx_c520a5f347ec`, B2 `ctx_b893fca95cb9` | REVISE on A, B1, B2: 8 medium, 8 low | `docs/reviews/2026-11-30-rm-model-safety-code-be-r1.md`: all accepted; BC2 corrects plan note N6; amendment: be may write `lib/planning/recipe-bom.utils.ts` (precision, guard) and a shared RM test fixture; README SOP D07 and data.md updated; fixes in two launches (numeric, then tests, L215) |
| fix | CODE be r1 fix-1 | claude:opus | `bf5ca763d` → `0ecfacd9c` | RED/GREEN 6 files; forecast + prodev + golden scopes; typecheck; `check:arch`; shared gate; `check:golden` | RED 1 (10 fail); GREEN 0 (184 pass); scopes 0 (2130 pass); 0 on every check | `ctx_9c5c921f7ee1`: BA1/BB1 precision-40 S, BA2 BOM product precision, BB2 guard before `toNumber`, BA5 comment; orchestrator rerun 100 pass; deviation: tests run as `NODE_ENV=test bun test --serial` (same `.env.test` slot); BB2 fixture with Final M1 0 so the recommendation guard does not hide the guard under test (lesson candidate) |
| hand-off FE | T14 | integration (Codex) | `8fa8da3c9` → `738c2cb89` | `git merge-base --is-ancestor 8fa8da3c9 HEAD` | 0 | Verified FE r4 head as the second merge parent. Integrated web source matches that head. |
| evidence | CODE be r1 fix-1 | claude:opus-5-5 | `bf5ca763d` → `0ecfacd9c` | Six scoped files RED/GREEN, forecast/Prodev/golden, API typecheck twice, architecture, shared gate, golden check | 1 RED, 0 GREEN and checks | Builder message `msg_991210580941`. RED 174 pass / 10 fail, BB2 separate RED 0/1. GREEN 184/0, broad 2130/0 in 118 files, architecture 74/0, shared 2079/0. BB2 isolated the guard with Final M1 0. The builder moved the test helper `thrownBy` to module scope. |
| launch | CODE be r1 fix-2 | Codex | `0ecfacd9c` → `42097aa73` | Orca dispatch `ctx_df198be69d5f` | succeeded | User assigned the remaining test work to Codex. Builder message `msg_3d48d66fcd8e`. BE slot released. |
| task | CODE be r1 test fixes | Codex | `0ecfacd9c` → `fe62ac6fc` | Ten touched test files, six L009 mutations | 327 pass / 0 fail, six expected exits 1 | BA3 Others 300→220, BB3 HTTP report 440→600, BC1 FG Total Demand 580→650, BC2 material 400→200 and total guard missing throw, BA4 1→0.5. Builder reversed all six. BB4/BC4/BC5 assertions and BB5 shared fixture verified. |
| verify | CODE be r1 fix-2 | Codex | `fe62ac6fc` → `42097aa73` | Forecast/golden tests, API typecheck, scoped materials, architecture, golden check | 0 final | 1872/0 forecast/golden, 74/0 architecture. Typecheck exited 2 on inferred boolean, then 0 after the literal fix. Materials 21/0 after correction. Product and contract matched `0ecfacd9c`. |
| security | T10 re-review | Codex | `fe62ac6fc` → `42097aa73` | `bun run check:security -- --base 248b98294 --head HEAD` on both commits | 0 twice | BA6/BC3 corrected the guard history for accepted risk SEC-1. Both scans passed with 46 changed files and one scope. |
| review-CODE be | r2 | agy:gemini-4-neon-high high | `bf5ca763d` → `42097aa73` | Read-only Orca dispatch `ctx_acb4102d257c` | APPROVED | [Full verdict](../reviews/2026-11-30-rm-model-safety-code-be-r2.md). Gemini verified all 16 prior findings, affected callers and HTTP wiring. Test and gate counts came from Claude and Codex. One new low documentation finding, F1. |
| hand-off BE | T11 | integration (Codex) | `bf83f0bc9` + `42097aa73` → `12c9b5da8` | `git merge --no-ff --no-edit bugfix/rm-model-safety-line-be` | 0 | Clean merge with the default subject. Backend and shared source match the approved BE head. Both reviewed tracks are ancestors. Next position ARC. |
| disposition | F1 | integration (Codex) | `12c9b5da8` | Security scans at `fe62ac6fc` and `42097aa73` with base `248b98294` | 0 twice | Accepted and fixed the security scope, numeric/test range, attribution and source references. Both historical scans returned 46 changed files and one scope. |
