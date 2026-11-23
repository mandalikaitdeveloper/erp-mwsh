# Plan: Discontinue FG in Recipes

Date: 2026-11-23 · Branch: `bugfix/recipe-show-discontinue` (flow §2.0; Bug escalated) · Tier: Full (touches `apps/api` and `apps/web`, L143)
Modules: [forecast/recipe-discontinue](../modules/forecast/recipe-discontinue/README.md) ([ui](../modules/forecast/recipe-discontinue/ui.md), [api](../modules/forecast/recipe-discontinue/api.md))

## Change brief

Recipes hides FG of status `DISCONTINUE` (`recipe-read.shared.ts:37`, `recipe.service.ts:152`). Forecast
Discontinue lists only a `DISCONTINUE` FG with a counted recipe line (Discontinue BR1). So 102 of 165 live
`DISCONTINUE` FG in the development database show on no screen, and PPIC cannot give them a recipe.

This change shows `DISCONTINUE` FG on Recipes (list, count, export, report, detail). `NEW_LAUNCHING` stays
hidden. Each row carries `fg_status`; the web shows a "Discontinue" badge and a single-select "Status FG"
filter per tab. The contract change is additive (README SOP H06). No Prisma change: the inspected model is
`FinishGood.status` (`FGStatus` enum, `apps/api/prisma/schema.prisma:459`).

Non-goals: BOM projection for `DISCONTINUE` (BR4), RM planning, Materials, Forecast FG, and the Forecast
Discontinue module (BR7 needs no code). Rules: README BR1–BR7, AC1–AC13, AB1–AB3.

## Per position

Hand-off order: SA → ARC → BE → FE → ARC (records) → QA. Solo mode: one developer holds every position.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (2026-11-23); SA self-review copied as the ledger row `self-review SA` | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T4–T6, T15–T16 | Start bundle approved, `self-review ARC` row, contract SHA with `packages/shared gate` green. Records: module docs `implemented`, PRD row, Postman | BE, FE; after T16: QA |
| BE | Mikael Aditya N (executor claude:sonnet) | T7–T10 | `be` tasks in the ledger, affected tests and API typecheck green, security self-review, track merged into the branch | FE (contract consumer), ARC for records |
| FE | Mikael Aditya N (executor claude:sonnet) | T11–T14 | `fe` tasks in the ledger, affected tests and web typecheck green, security self-review, track merged | ARC for records |
| QA | Mikael Aditya N | T17–T20 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate runs once on the final commit in `branch-finish` §2. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/forecast/recipe-discontinue/README.md`, `ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-11-23 (commit `df2703090`); design `8eb7407c7` | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, rejecting rules have a negative AC (AC3, AC4, AC7, AC13), every ui.md element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in the ledger: design commit, self-review, next ARC. SA stops | T2 |
| T4 | contract | ARC | shared contract | `packages/shared/src/forecast/recipe/recipe.schema.ts`, `packages/shared/src/forecast/recipe/recipe.schema.test.ts` | `backend-endpoint`, `backend-testing` | H01, H06, H07, S09 | One contract-lock commit (L111), see N1. `cd packages/shared && bun test src/forecast/recipe` (fails first: `fg_status` accepted for the four values, `NEW_LAUNCHING` and an unknown value rejected on the list, export, and report query; `fg_status` optional in the response and checked against `FGStatusEnumSchema` when present); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` all green with no file outside `packages/shared` changed (solo, flow §6.2 steps 2 and 4; N2) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist; every endpoint in api.md has a ui.md consumer | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA in Execution Context; next BE and FE | T4, T5 |
| T7 | be | BE | service | `apps/api/src/modules/application/forecast/recipe/recipe-read.shared.ts`, `recipe.service.ts`, `apps/api/src/test/forecast/recipe/recipe.service.test.ts`, `apps/api/src/test/forecast/recipe/recipe.export.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | A04, D03, D09, H06, S09, T01 | `bun run --cwd apps/api test src/test/forecast/recipe/recipe.service.test.ts src/test/forecast/recipe/recipe.export.test.ts` (fails first, see N3: AC1, AC2, AC3, AC4, AC5, AC9, AC11 every list and detail row has `fg_status`, AC12, AB3; inverted `c2f50e0c3` cases); then `bun run --cwd apps/api test src/test/forecast/recipe/recipe-bom.shared.test.ts src/test/forecast/recipe/materials.service.test.ts` green unchanged (AC10, BR4); `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | endpoint | `apps/api/src/test/forecast/recipe/recipe.routes.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | S01, S09, H05, T02 | `bun run --cwd apps/api test src/test/forecast/recipe/recipe.routes.test.ts` (fails first: AC6 detail of a `DISCONTINUE` FG 200; AC7 `NEW_LAUNCHING` 404 kept; AC13 and AB1 `fg_status=NEW_LAUNCHING` 422 `VALIDATION_ERROR` on `GET /`, `GET /export/csv`, `POST /report/csv`; AC12 `POST /report/csv` with `query.fg_status=DISCONTINUE` returns only `DISCONTINUE` rows; AC8 `PUT /:fg_slug` on a `DISCONTINUE` FG without recipe then `GET /api/app/forecast/discontinue/fg` lists it; AB2 401 and 403 kept) | T7 |
| T9 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; security evidence file `docs/reviews/2026-11-23-recipe-discontinue-be-security.md`; ledger row `self-review BE` | T8 |
| T10 | be | BE | hand-off | – | none (hand-off) | – | Track `bugfix/recipe-show-discontinue-be` settled, CODE track review `APPROVED`, merged `--no-ff`; next ARC for records | T9 |
| T11 | fe | FE | api-client | `apps/web/src/features/forecast/recipe/recipe-search.ts`, `use.recipe.ts`, `recipe.service.ts`, `apps/web/src/test/forecast/recipe/recipe-search.test.ts`, `recipe.service.test.ts`, `recipe-report.test.ts`, `use.recipe.test.tsx`, `use.recipe-export.test.tsx`, `recipe-print.test.ts` | `frontend-api-client`, `frontend-route`, `frontend-testing` | FA01, FA02, FT02, FQ03 | `bun run --cwd apps/web test:logic src/test/forecast/recipe` (fails first, see N4: `recipes_fg_status` and `missing_fg_status` parse and patch per tab, `countRecipeFilters` counts it, `toParams` and `buildRecipeReportRequest` send `fg_status`); `bun run --cwd apps/web typecheck` | T6 |
| T12 | fe | FE | ui | `apps/web/src/features/forecast/recipe/components/table/columns.tsx`, `components/recipe-filter-dialog.tsx`, `apps/web/src/test/forecast/recipe/components/columns.test.tsx`, `components/index.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-testing` | DS-N01, FU01, FU05 | `bun run --cwd apps/web test:ui src/test/forecast/recipe/components` (fails first: AC11 badge only on the `DISCONTINUE` row; AC12 the "Status FG" field lists Pending, Aktif, Favorit, Discontinue and no New Launching, and apply sends the value), see N5; `visual: /forecast/recipe` both tabs | T11 |
| T13 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; evidence file `docs/reviews/2026-11-23-recipe-discontinue-fe-security.md`; ledger row `self-review FE` | T12 |
| T14 | fe | FE | hand-off | – | none (hand-off) | – | Track `bugfix/recipe-show-discontinue-fe` settled, CODE track review `APPROVED`, merged `--no-ff`; next ARC for records | T13 |
| T15 | docs | ARC | docs | `docs/modules/forecast/recipe-discontinue/`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Status `implemented`; PRD row `qa`, `Next: QA`; Postman list and export requests show the optional `fg_status`; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T10, T14 |
| T16 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA | T15 |
| T17 | qa | QA | black box | `docs/qa/2026-11-23-recipe-discontinue.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC1–AC13 with negative and permission cases; every row PASS (`docs/qa/README.md`) | T16 |
| T18 | qa | QA | white box | `docs/qa/2026-11-23-recipe-discontinue.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR7 with `path:line` and its test; evidence files PASS; CODE branch review `APPROVED` | T16 |
| T19 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR a WB row, every finding a status | T17, T18 |
| T20 | qa | QA | hand-off | `docs/qa/2026-11-23-recipe-discontinue.md` → Sign-off | none (hand-off) | – | QA sign-off; `branch-finish`; end stop to the user | T19 |

Notes (only decisions a skill template cannot show):
- N1: one shared value set `RecipeFgStatusSchema` = `FGStatusEnumSchema` without `NEW_LAUNCHING`. It joins
  `recipeProductFilterFields` as optional `fg_status` (list and export query) and `recipeTableReportQuery`
  (report body). `ResponseFGRecipeSchema` gets an optional `fg_status` of `FGStatusEnumSchema`.
- N2: `fg_status` is optional in the response schema, so the lock breaks no reader and writes nothing under
  `apps/api/src/` (flow §6.2 step 2; L212). The server always sends it: T7 sets it in `mapRecipeResponse`
  and tests every row. The web reads `fg_status === "DISCONTINUE"`; an absent value shows no badge. No web
  fixture needs a change. `packages/shared/src/prodev/prodev.fields.ts:28` reads only `items.element`.
- N3: `recipeWhereSql` keeps `fg.deleted_at IS NULL`, replaces the status condition with
  `fg.status <> 'NEW_LAUNCHING'`, and adds `fg.status = <fg_status>` when the filter is set (tagged
  template). The detail guard becomes `status: { not: "NEW_LAUNCHING" }`. The existing tests of commit
  `c2f50e0c3` are inverted, not deleted. `BOM_ELIGIBLE_FG_STATUSES` is not touched; the existing tests in
  `recipe-bom.shared.test.ts:361` and `materials.service.test.ts:236` must stay green (AC10).
- N4: the table `queryParams` (`use.recipe.ts:140-147`), the filter values (`use.recipe.ts:133-138`), and
  `toParams` (`recipe.service.ts:25-35`) copy the filter fields by hand; each gets `fg_status`. The report
  body spreads the query (`use.recipe-report.ts:8-13`), so `recipe-report.test.ts` proves `fg_status`
  reaches it. `useActionRecipeExport` (`use.recipe.ts:174`) has no screen caller; CODE fe r1 F1 still adds
  `fg_status` to its params and to `exportCsv` and `exportRows`, so every query builder sends it.
- N5: the badge uses `StatusPill` with the label `FG_STATUS_LABEL.DISCONTINUE` (import from
  `features/inventory/fg/fg.labels`, FA03) and the destructive tone tokens of the Inventory FG list
  (`border-destructive/25 bg-destructive/10 text-destructive`). `STATUS_META` is not exported, and the
  inventory folder is outside the `fe` ownership.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:sonnet (main executor) | `bugfix/recipe-show-discontinue` (this worktree) | `packages/shared/src/forecast/recipe/recipe.schema.ts`, `recipe.schema.test.ts` | `apps/web/`, `apps/api/src/` |
| be | claude:sonnet | `bugfix/recipe-show-discontinue-be` | `apps/api/src/modules/application/forecast/recipe/`, `apps/api/src/test/forecast/recipe/` | `apps/web/`, `packages/` |
| fe | claude:sonnet | `bugfix/recipe-show-discontinue-fe` | `apps/web/src/features/forecast/recipe/`, `apps/web/src/test/forecast/recipe/` | `apps/api/`, `packages/`, `apps/web/src/features/inventory/` |
| docs | plan owner (this session) | `bugfix/recipe-show-discontinue`, after the tracks merge | `docs/modules/forecast/recipe-discontinue/`, `docs/prd/README.md`, Postman collection, this ledger | `apps/*/src/`, `packages/` |
| qa | QA holder (new session) | `bugfix/recipe-show-discontinue`, after the records commit | `docs/qa/2026-11-23-recipe-discontinue.md`, its review records, this ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; user, start bundle 2026-11-23)
- Transport: `orca`
- Orchestrator: claude:opus (this session, claude-opus-5-5)
- Doc author: claude:opus (this session)
- Doc reviewer: agy:gemini-3.8-flash-high, effort high
- Main executor (contract; solo: also `be`): codex:gpt-6-luna, effort high
- Parallel executors: `be = codex:gpt-6-luna, effort high; fe = codex:gpt-6-luna, effort high`
- Code and QA reviewer: agy:gemini-3.8-flash-high, effort high
- Roster change: the user approved these assignments on 2026-11-23 during the hand-off from Claude to Codex.
  The position and ownership tables record the original track assignments. The ledger records the actual agents.
- Review cap: 5
- Finish: stop before push
- GitHub tracking: no
- Team mode: solo
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N`
- QA report: `docs/qa/2026-11-23-recipe-discontinue.md`
- Contract SHA: `0cb8f0ee9`
- Fork SHA (track worktrees start here): `0cb8f0ee9` (be: `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/rd-be`, fe: `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/rd-fe`)
- Base commit: `42ded6212`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port):
  contract = this worktree, no database (shared tests and typecheck only); be = `flamboyan_rd_be`, `flamboyan_rd_be_test`,
  `.env` `REDIS_DB=15`, `.env.test` `REDIS_DB=14` (both `dbsize` 0 and in no `.env`, L105), API port 3100; fe = no database,
  Vite port 3101. Orca run `run_054135d53c17`.

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| probe reviewer | – | codex 0.171.0:gpt-6-luna | `8eb7407c7` | `codex exec -s read-only` reviewer probe in a detached scratch worktree | pass | write and `git log --output` refused (`Operation not permitted`), no file left, exit 0 |
| self-review SA | – | claude-opus-5-5 | `df2703090` → `abbe53aeb` | Definition of Ready + feature-design part A | pass | 7 BR, 13 AC; rejecting rules BR1, BR2, BR6 have negative AC3, AC4, AC7, AC13; every ui.md element names its source in api.md; 1 ASSUMPTION (badge in both tabs, no new export column) |
| review-DESIGN | r1 | codex 0.171.0:gpt-6-luna (high) | `8eb7407c7` | `codex exec -s read-only` | REVISE (0 high, 3 medium, 3 low) | `docs/reviews/2026-11-23-recipe-discontinue-design-r1.md`; all six accepted, fixed in `abbe53aeb` |
| review-DESIGN | r2 | codex 0.171.0:gpt-6-luna (high) | `abbe53aeb` | `codex exec -s read-only` (delta) | APPROVED (0 high, 0 medium; 1 low rejected) | `docs/reviews/2026-11-23-recipe-discontinue-design-r2.md` |
| self-review ARC | – | claude-opus-5-5 | `abbe53aeb` → plan commit | feature-plan checklist | pass | every task has Owner, REQUIRED SKILL, Rules, Verification; AC1–AC13, BR1–BR7, AB1–AB3 map to T4, T7, T8, T11, T12; no shared path between tracks; fe depends on T6 (contract SHA); every api.md endpoint has a ui.md consumer except the two GET exports, recorded as dead code |
| review-PLAN | r1 | codex 0.171.0:gpt-6-luna (high) | `44a774dc7` | `codex exec -s read-only` | REVISE (0 high, 1 medium) | `docs/reviews/2026-11-23-recipe-discontinue-plan-r1.md`; fixed in `2cb4c4005` |
| review-PLAN | r2 | codex 0.171.0:gpt-6-luna (high) | `2cb4c4005` | `codex exec -s read-only` (delta) | REVISE (0 high, 1 medium) | `docs/reviews/2026-11-23-recipe-discontinue-plan-r2.md`; fixed in `d227d2861` (optional `fg_status`, L212 widened) |
| review-PLAN | r3 | codex 0.171.0:gpt-6-luna (high) | `d227d2861` | `codex exec -s read-only` (delta) | APPROVED (0 high, 0 medium) | `docs/reviews/2026-11-23-recipe-discontinue-plan-r3.md` |
| probe worker | – | claude 2.1.323:sonnet (Orca 1.4.269) | child workspace `rd-probe-sonnet` | worker probe spec (`transports.md` §4) | pass | file, `bun --version` 1.3.14, `git status`, `pg_isready`, `redis-cli ping`, commits `e2d3d0e59`, `ed195098a`, `worker_done` received |
| baseline | – | claude-opus-5-5 | `42ded6212` | `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | 0 | 3 tasks successful |
| T4 | T4 | claude 2.1.323:sonnet (Orca) | `b49115dab` → `0cb8f0ee9` | `cd packages/shared && bun test src/forecast/recipe`; `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`; `bun run --cwd apps/api gate` | 0 (9 RED, then 54 pass; shared gate 1858 pass) | worker report `msg_27e6d8acacf1`; orchestrator rerun `bun test src/forecast/recipe` 54 pass; diff only the two shared files. Deviations: one Python edit script instead of Edit, one gate piped then rerun unpiped (L110); no effect on the result |
| self-review ARC (contract) | T4 | claude-opus-5-5 | `0cb8f0ee9` | diff read against N1, N2 | pass | additive only: optional `fg_status` in response, `RecipeFgStatusSchema` excludes `NEW_LAUNCHING`, report query takes it; nothing under `apps/` changed |
| T11 | T11 | claude 2.1.323:sonnet (Orca) | `0cb8f0ee9` → `d592c6211` | `bun run --cwd apps/web test:logic src/test/forecast/recipe`; `bun run --cwd apps/web typecheck` | 0 | worker report `msg_c2c6d5af89b1`: per-tab `recipes_fg_status`, `missing_fg_status`; `toParams`, filter values, `queryParams`; report query test |
| T12 | T12 | claude 2.1.323:sonnet (Orca) | `d592c6211` → `5b00ac3f2` | `bun run --cwd apps/web test:ui src/test/forecast/recipe/components` | 0 | badge `FgDiscontinueBadge` in both tabs (also `recipe-table.tsx`, which renders its own Nama FG cell); Status FG field; orchestrator rerun 24 pass |
| self-review FE | T13 | claude 2.1.323:sonnet (Orca) | `5b00ac3f2` → `7a0ec5309` | `bun run --cwd apps/web gate`; `test:ui src/test/forecast/recipe`; `verify-greps.ts --include-ui` | 0 (gate 3629 tests) | `docs/reviews/2026-11-23-recipe-discontinue-fe-security.md`: Findings none, Status: PASS; track settled without continuation |
| T7 | T7 | claude 2.1.323:sonnet (Orca) | `0cb8f0ee9` → `6f23c0469` | `bun run --cwd apps/api test src/test/forecast/recipe/recipe.service.test.ts src/test/forecast/recipe/recipe.export.test.ts`; BOM and materials tests; `bun run --cwd apps/api typecheck` | 0 | worker report `msg_bec7ceb8102d`: `recipeWhereSql` `fg.status <> 'NEW_LAUNCHING'` plus bound `fg_status` filter; detail guard; `mapRecipeResponse` sets `fg_status`; `c2f50e0c3` cases inverted |
| T8 | T8 | claude 2.1.323:sonnet (Orca) | `6f23c0469` → `0e459c638` | `bun run --cwd apps/api test src/test/forecast/recipe/recipe.routes.test.ts` | 0 | AC6, AC7, AC8 (through `GET /api/app/forecast/discontinue/fg`), AC12, AC13, AB1, AB2; orchestrator rerun 34 pass |
| self-review BE | T9 | claude 2.1.323:sonnet (Orca) | `0e459c638` → `9e7cfdb20` | `bun run --cwd apps/api gate`; `bun run --cwd apps/api test src/test/forecast/recipe/`; `bun run check:parity` | 0 (gate 3629 tests; recipe folder 190 pass) | `docs/reviews/2026-11-23-recipe-discontinue-be-security.md` Status: PASS; F1 low accepted (docs said 400, routes return 422; repeat of L106, cause: the design skipped loading `module-documentation`; fixed in docs on the feature branch); F2 low accepted risk (`lookup/materials` ignores `fg_status`, api.md note); no code fix, track settled |
| review-CODE fe | r1 | codex 0.171.0:gpt-6-luna (medium) | `7a0ec5309` | `codex exec -s read-only` | REVISE (0 high, 2 medium) | `docs/reviews/2026-11-23-recipe-discontinue-code-fe-r1.md`; F1 accepted (fix dispatch `ctx_18b887f29045`), F2 rejected (Vitest `toEqual` ignores undefined properties) |
| review-CODE be | r1 | codex 0.171.0:gpt-6-luna (medium) | `9e7cfdb20` | `codex exec -s read-only` | APPROVED (0 high, 0 medium; 1 low already fixed) | `docs/reviews/2026-11-23-recipe-discontinue-code-be-r1.md` |
| fix CODE fe r1 F1 | T11 | claude 2.1.323:sonnet (Orca) | `7a0ec5309` → `e8feb6f58` | `bun run --cwd apps/web gate`; `test:ui src/test/forecast/recipe`; `verify-greps.ts --include-ui` | 0 (RED 2 failed, then 85 logic pass; gate 3631 tests) | worker report `msg_9ccf124b41cf`; `exportCsv`, `exportRows`, export params forward `fg_status`; fe security `Re-review:` line, Status: PASS |
| review-CODE fe | r2 | codex 0.171.0:gpt-6-luna (medium) | `e8feb6f58` | `codex exec -s read-only` (delta) | APPROVED (0 high, 0 medium) | `docs/reviews/2026-11-23-recipe-discontinue-code-fe-r2.md` |
| merge | T10, T14 | claude-opus-5-5 | be `9e7cfdb20` → `1370b926a`; fe `e8feb6f58` → `2cb500e64` | `git merge --no-ff --no-edit` | 0 | no conflict |
| T15 | T15 | claude-opus-5-5 | `2cb500e64` → records commit | `bun run --cwd apps/api postman:validate` | 0 | module docs `implemented`; PRD row `qa`, `Next: QA`; Postman: disabled `fg_status` on the two list and two CSV export requests |
| baseline O7 | – | claude-opus-5-5 | `3568e2b9b` | `check:bun`; prisma generate; API build; `apps/api gate`; `packages/shared gate`; `apps/api test`; `check-parity.ts --strict`; `apps/web gate`; `apps/web test:ui`; `check:security` | all 0 | API 7438 pass; shared 1858 pass; web gate 3631, UI 2609; parity 0 error; `security-quality: PASS (42 changed files, 2 security scope(s))`; logs `/tmp/recipe-discontinue/bl-*.log` |
| security rerun | – | claude-opus-5-5 | `697d107e8` | `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` | 0 | same line after the be (`077a30619`) and fe (`926ac2635`) evidence updates: `security-quality: PASS (42 changed files, 2 security scope(s))` |
| review-CODE branch | r1 | codex 0.171.0:gpt-6-luna (medium) | `697d107e8` | `codex exec -s read-only` | APPROVED (0 high, 0 medium; 2 low fixed) | `docs/reviews/2026-11-23-recipe-discontinue-code-branch-r1.md` |
| review-CODE branch | r2 (fix-only) | codex 0.171.0:gpt-6-luna (medium) | `029a30b46` | `codex exec -s read-only` (delta) | APPROVED (0 findings) | `docs/reviews/2026-11-23-recipe-discontinue-code-branch-r2.md` |
| QA black box | T17 | claude-opus-5-5 | `c17cb3046` | `bb-api.ts`, `bb4.ts`, Orca browser on `:3101` | 18/18 PASS | `docs/qa/2026-11-23-recipe-discontinue.md`; Q1 docs fixed, Q2 env note |
| Roster change | T18–T20 | user | `d49fbb27f` | session hand-off | approved | All executors use Codex GPT-6 Luna high. AGY Gemini 3.8 Flash high reviews the remaining work. |
| Main integration | – | Codex (orchestrator) | `809f7d586` + `e6c787e6e` | local merge; `lessons.ts merge-check` and `check` | 0 | L118 and L249: renumbered the hidden-row lesson from L254 to L260. Branch CODE r1 refers to L260 by its original ID. |
| Final verify allocation | – | Codex (orchestrator) | integration merge | `backend-verify` and `frontend-verify`, serial | allocated | One runner uses `flamboyan_rd_be_test` and Redis DB 14. Prisma development status reads `flamboyan_rd_be`. |
| Reviewer readiness | T18 | agy 1.5.15:gemini-3.8-flash-high (high) | `b161e43cf` | `agy --mode plan --sandbox` with write and shell probes | pass | Both probes were denied. Neither probe created a file (L070). |
| QA and CODE delta review launch | T18 | agy 1.5.15:gemini-3.8-flash-high (high) | `b161e43cf` | `agy --mode plan --sandbox` | blocked | Account quota returned HTTP 429 before a verdict. No lesson: provider quota. |
| Review deferral | T18, T20 | user | `b161e43cf` | user decision on 2026-11-23 | deferred | Defer both independent review rounds for now. No replacement reviewer. Branch CODE r2 remains the production-code review. |
| QA white box | T18 | Codex | `b161e43cf` | checked code, test cases, and security evidence | pass | Seven WB rows cover BR1–BR7. An eighth row records the export cap (AB3). |
| self-review QA | T19 | Codex | `b161e43cf` | checked AC and BR coverage, evidence, and findings | pass | All 13 AC have a BB case, all seven BR have a WB row, and Q1 and Q2 are fixed. Solo user sign-off is pending. |
| Review retry | T18, T20 | user | `b161e43cf` | user decision on 2026-11-23 | approved | Retry with the same AGY reviewer after the quota error. |
| QA and CODE delta retry | T18 | agy 1.5.15:gemini-3.8-flash-high (high) | `8475d7e7f` | `agy --mode plan --sandbox` | blocked | HTTP 429 again before a verdict. Keep the review deferral. No lesson: provider quota. |
| Prior hand-offs | T3, T6, T16 | claude-opus-5-5 | `abbe53aeb`, `ee0288448`, `3568e2b9b` | checked the existing commits and ledger | pass | SA handed the design to ARC. ARC recorded the contract for BE and FE, then handed the implementation records to QA. |
| Final verify | – | Codex | `b161e43cf` → `8475d7e7f` (QA and ledger only) | backend-verify, web gate, web test:ui, migration suite, Postman, strict parity, security scan, Bun pin, frontend greps, lesson checks | 0 | 7,440 API, 1,867 shared, 3,649 web logic, and 2,649 web UI tests passed. Migration suite: 337 pass, 3 existing Purchase planner skips. Security: PASS (46 changed files, 2 security scope(s)). |
| QA hand-off | T20 | user and Codex | `8475d7e7f` → finish record | solo black box sign-off, 2026-11-23 | PASS | [QA report](../qa/2026-11-23-recipe-discontinue.md) records the user's approval. Independent CODE delta and QA final reviews remain deferred. Finish before push. |
