# Plan: FAVOURITE FG in RM planning

Date: 2026-11-05 · Branch: `bugfix/favourite-rm-planning` (flow §2.0) · Tier: Standard
Modules: [forecast](../modules/forecast/README.md)

## Change brief

RM planning counts only `ACTIVE` FG. Forecast FG counts `ACTIVE` and `FAVOURITE`
(`FORECAST_ELIGIBLE_FG_STATUSES`, `forecast/internal/forecast.types.shared.ts:3`). An RM that only a
FAVOURITE FG uses is missing from Forecast RM in active mode and with a group filter. Its need is
0, so no Work Order exists and the RM never reaches PO "Kebutuhan dari WO".

User decision (2026-11-05): FAVOURITE behaves like ACTIVE in every RM planning path.
`NEW_LAUNCHING` stays excluded. A future module "Prodev" will plan New Launching FG with its own
forecast; Purchasing keeps one PO flow. This plan records that decision and does not build Prodev.

Design note:
- Approach: one eligibility source. `BOM_ELIGIBLE_FG_STATUSES` takes the value of
  `FORECAST_ELIGIBLE_FG_STATUSES`, and the three hard-coded `ACTIVE` predicates in RM planning use
  it (see N1).
- Permissions: none. Data change: none (no migration). Contract change: none (`@erp/shared`
  unchanged). Frontend: none.
- Codebase findings (`docs/conventions/discovery.md` §5):
  - `recipe/recipe-bom.shared.ts:25` `BOM_ELIGIBLE_FG_STATUSES = ["ACTIVE"]`. Used by
    `loadBomProjection` (`:47`), `recipe/materials/materials.service.ts:54`,
    `rm/internal/rm-planning.source.shared.ts:88`, `rm/internal/rm-planning.scope.shared.ts:250`.
  - Hard-coded `ACTIVE`: `rm/internal/rm-planning.scope.shared.ts:133` (`LATEST_DEMAND_JOIN`,
    default order), `rm/internal/rm-forecast.bom.shared.ts:22` (`fetchBomSalesMap`, RM history
    and RM_ENGINE input), `rm/anchor-group/anchor-group.read.shared.ts:251` (`fgActive`, BR11).
  - Not affected: PO candidates (`purchase/po/candidates/candidates.service.ts:298-317`), Work
    Order save (`rm/rm-forecast.service.ts:234`), Open PO per RM
    (`rm/internal/rm-forecast.read.shared.ts:777`). None reads FG status.
  - The rule came from `5290b5f8` (2026-10-06) and `d76e8b4d` (2026-10-07). The recipe README and
    anchor-group BR11/AC6 state it.
  - L055: `apps/api/src/test/forecast/recipe/recipe-bom.shared.test.ts:214` asserts that a
    FAVOURITE FG has no projection. T1 owns and inverts it. No test outside `forecast` uses
    these symbols (`builder.bom.test.ts` uses its own BOM helper).
- Non-goals: Prodev; any NEW_LAUNCHING behavior; Recipes BOM browsing (`recipeWhereSql`
  already shows FAVOURITE); a freeze of the live Recommendation of a FINALIZED period (see N2).

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | service | `apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts`, `apps/api/src/test/forecast/recipe/recipe-bom.shared.test.ts`, `apps/api/src/test/forecast/recipe/materials.service.test.ts`, `apps/api/src/test/forecast/rm/rm-planning.source.test.ts` | `backend-dev-flow`, `backend-testing` | A04, A05, T01 | `bun run --cwd apps/api test src/test/forecast/recipe/recipe-bom.shared.test.ts src/test/forecast/recipe/materials.service.test.ts src/test/forecast/rm/rm-planning.source.test.ts` fails first on: FAVOURITE FG has a BOM projection; FAVOURITE recipe counts in Materials; FAVOURITE recipe counts in RM planning source. Guards (pass before and after, see N3): for each of `loadBomProjection`, Materials, and RM planning source, one case each for PENDING, DISCONTINUE, NEW_LAUNCHING stays excluded. Then passes | – |
| T2 | be | service | `apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts`, `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.bom.shared.ts`, `apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.read.shared.ts`, `apps/api/src/test/forecast/rm/rm-planning.scope.test.ts`, `apps/api/src/test/forecast/rm/rm-forecast.bom.shared.test.ts`, `apps/api/src/test/forecast/rm/rm-planning.anchor.test.ts`, `apps/api/src/test/forecast/rm/rm-forecast.work-order.service.test.ts` | `backend-dev-flow`, `backend-database`, `backend-testing` | A04, A05, D04, T01 | `bun run --cwd apps/api test src/test/forecast/rm/rm-planning.scope.test.ts src/test/forecast/rm/rm-forecast.bom.shared.test.ts src/test/forecast/rm/rm-planning.anchor.test.ts src/test/forecast/rm/rm-forecast.work-order.service.test.ts` fails first on: RM used only by a FAVOURITE FG is listed in active mode and with a group filter; default order counts FAVOURITE issuance; `fetchBomSalesMap` counts FAVOURITE issuance; a group with one FAVOURITE member FG keeps its anchor eligible (BR11). Guards (pass before and after, see N3): for each of scope listing, default order, `fetchBomSalesMap`, and anchor eligibility, one case each for PENDING, DISCONTINUE, NEW_LAUNCHING stays excluded; Work Order save on a FINALIZED period with FAVOURITE need answers 409 `RM_PERIOD_FINALIZED` (N2). Then passes; then `bun run --cwd apps/api test src/test/forecast/` | T1 |
| T3 | docs | docs | `docs/modules/forecast/README.md`, `docs/modules/forecast/anchor-group/README.md`, `docs/modules/forecast/anchor-group/flow.md`, `apps/api/docs/application/forecast/recipe/README.md`, `apps/api/docs/application/forecast/recipe/frontend-integration.md`, `docs/prd/README.md` | `module-documentation` | – | Read each location in N4 and confirm its expected text. Then `rg -n -w "ACTIVE" docs/modules/forecast apps/api/docs/application/forecast/recipe`: every hit that gates BOM or RM planning names FAVOURITE too, or is listed in N4 as unrelated. Runs before the last CODE review | T2 |

No Prisma schema change. Inspected models: `FinishGood.status` (`FGStatus`, `schema.prisma:340-346`),
`FGRecipeItem`, `RMWorkOrder`. No `@erp/shared` change, so there is no contract task.

Notes (only decisions a skill template cannot show):
- N1: One source. `BOM_ELIGIBLE_FG_STATUSES` keeps its name and takes the value of
  `FORECAST_ELIGIBLE_FG_STATUSES`, so its four callers change no code. The three hard-coded
  predicates use the same constant. `rm-forecast.bom.shared.ts` imports it from
  `forecast/internal/forecast.types.shared.ts`, not from `recipe/`, to keep the RM engine free of
  the recipe module. The `fgActive` field keeps its name (wider rename is out of scope); its
  meaning becomes "member FG is planning-eligible".
- N2: Effect on stored data. `fetchBomSalesMap` feeds RM history and the RM_ENGINE run, so the
  next RM run of an open period can produce a higher need. Existing Work Orders do not change; a
  user re-saves them from Recommendation.
  FINALIZED period, what stays frozen: the stored `rm_forecasts` rows (no run rewrites them) and
  every Work Order write (`assertWorkOrderPeriodOpen`, `rm/internal/rm-work-order.shared.ts:29-43`).
  What does not: in `FG_BOM` mode the Recommendation is computed on read from
  `loadRmPlanningSource` for every period (`rm/internal/rm-forecast.read.shared.ts:526,566`;
  `rm/internal/rm-planning.read.shared.ts:160-172` only marks `locked`). This is today's
  behavior: an FG that changes status already changes it. After this change a FINALIZED period
  can show a higher Recommendation for an RM of a FAVOURITE FG, but its Work Order stays locked.
  T2 adds one guard: a Work Order save on a FINALIZED period that now has FAVOURITE need still
  answers 409 `RM_PERIOD_FINALIZED`. T3 records this read behavior in the recipe README (N4).
- N3: The excluded statuses already fail today, so their cases cannot fail first. They are
  regression guards against a wider constant (for example "every status except DISCONTINUE").
  Each guard is a separate assertion, so a failure names the status and the gate.
  Fixtures: T2 replaces the `fgActive?: boolean` option of `seedBom`
  (`apps/api/src/test/forecast/rm/rm-forecast.bom.shared.test.ts:9-13`) with an FG status option
  (default `ACTIVE`; existing `fgActive: false` cases become `PENDING`). T1 widens the `status`
  option of `createFG` in `apps/api/src/test/forecast/recipe/recipe-bom.shared.test.ts:38` and
  `apps/api/src/test/forecast/recipe/materials.service.test.ts:43` from
  `"ACTIVE" | "FAVOURITE" | "PENDING"` to every `FGStatus` value. `createFg` in
  `rm-planning.source.test.ts:32` already takes all five. T2 does the same for any FG helper in
  its listed test files that cannot set every `FGStatus` value.
- N4: T3 locations and the expected text after the change.

  | Location | Expected text |
  |---|---|
  | `docs/modules/forecast/anchor-group/README.md:22` | Active mode keeps RM in a recipe of an ACTIVE or FAVOURITE FG |
  | `docs/modules/forecast/anchor-group/README.md:82` (BR11) | Anchor eligible when one member FG is ACTIVE or FAVOURITE |
  | `docs/modules/forecast/anchor-group/README.md:103` (AC6) | "one ACTIVE or FAVOURITE member FG" |
  | `docs/modules/forecast/anchor-group/flow.md:64-65` | Recipe line in an ACTIVE or FAVOURITE FG; anchor with one ACTIVE or FAVOURITE member FG |
  | `apps/api/docs/application/forecast/recipe/README.md:11-14` | BOM calculations and RM/Recommendation source use ACTIVE and FAVOURITE (the Forecast FG statuses); NEW_LAUNCHING stays excluded until Prodev |
  | `apps/api/docs/application/forecast/recipe/README.md:11-14` (same paragraph) | A FINALIZED period keeps its stored rows and Work Order lock; its FG_BOM Recommendation is read live (N2) |
  | `apps/api/docs/application/forecast/recipe/README.md:565` | "BOM uses ACTIVE and FAVOURITE FG" |
  | `apps/api/docs/application/forecast/recipe/frontend-integration.md:24`, `:608` | ACTIVE and FAVOURITE FG contribute |
  | `docs/modules/forecast/README.md` | A decision line: NEW_LAUNCHING FG is outside Forecast and RM planning until the Prodev module; Purchasing keeps one PO flow |
  | `docs/prd/README.md` | A Prodev row (New Launching FG planning, separate forecast, one PO flow) with status `idea` |

  Unrelated `ACTIVE` hits that stay: `fg_forecast_active` setting text, account or supplier
  status, and lines that already say ACTIVE/FAVOURITE.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| be | claude:opus-5.5 (this session) | `bugfix/favourite-rm-planning` | `apps/api/src/modules/application/forecast/`, `apps/api/src/test/forecast/` | `apps/web/`, `packages/`, `apps/api/prisma/` |
| docs | plan owner (this session) | `bugfix/favourite-rm-planning`, after T2 | `docs/modules/forecast/`, `apps/api/docs/application/forecast/recipe/`, `docs/prd/README.md`, `docs/reviews/`, this plan's ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `1 = Full execution` (user, 2026-11-05)
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:opus-5.5`
- Doc reviewer: `codex:gpt-6-luna` effort `medium`
- Main executor (contract + be): `claude:opus-5.5` (this session)
- Parallel executors (fe, be-<module>, or `none`): `none`
- Code reviewer: `codex:gpt-6-luna` effort `high`
- Review cap: `5`
- Finish: `stop before push`
- GitHub tracking: `yes`
- Team mode: `solo`
- Contract SHA: `n/a`
- Fork SHA (track worktrees start here): `n/a`
- Base commit: `829b3f7f`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): be: `flamboyan`, `flamboyan_test`, `REDIS_DB` 2 (dev 1), no server ports (tests only)

## GitHub

Filled by `github-tracking` after the approval.

- Milestone: #7
- Issues: be #207 (one issue for the Standard tier: T1, T2, and T3)
- Branch cleanup: ask after merge (`delete_branch_on_merge` is off, `POLICY.md:41`); a `keep` choice is a ledger `cleanup` row

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| baseline | be | claude:opus-5.5 | `829b3f7f` → `829b3f7f` | `bun run --cwd apps/api test:setup` (9 pending test-DB migrations), then `bun run --cwd apps/api test` on the 7 T1/T2 test files | 0 | 88 pass, 0 fail; first run 53 fail on P2021 `qc_attachments` missing in `flamboyan_test` (environment); no lesson: test DB lag after pull is covered by AGENTS.md Local setup |
| T1 | be | claude:opus-5.5 | `829b3f7f` → `fcdad261` | `bun run --cwd apps/api test src/test/forecast/recipe/recipe-bom.shared.test.ts src/test/forecast/recipe/materials.service.test.ts src/test/forecast/rm/rm-planning.source.test.ts` | RED 1, GREEN 0 | RED: 37 pass, 4 fail (FAVOURITE projection, Materials, source, legacy FAVOURITE assertion inverted); 9 status guards pass before and after (N3). GREEN: 41 pass, 0 fail; no lesson |
| T2 | be | claude:opus-5.5 | `fcdad261` → `<this commit>` | `bun run --cwd apps/api test src/test/forecast/rm/rm-planning.scope.test.ts src/test/forecast/rm/rm-forecast.bom.shared.test.ts src/test/forecast/rm/rm-planning.anchor.test.ts src/test/forecast/rm/rm-forecast.work-order.service.test.ts`; `bun run --cwd apps/api test src/test/forecast/`; `bun run --cwd apps/api typecheck` | RED 1, GREEN 0, 0, 0 | RED: 72 pass, 4 fail (`fetchBomSalesMap` FAVOURITE, BR11 anchor in both modes, default order). The FAVOURITE-only scope case already passed after T1 (`rm-planning.scope.shared.ts:251` reads `BOM_ELIGIBLE_FG_STATUSES`). First RED run hit P2000 (supplier `code` VarChar(15)); fixture code shortened. GREEN: 76 pass, 0 fail; forecast suite 1221 pass, 0 fail; tsc exit 0; no lesson (one-step fixture slip) |
| security | be | claude:opus-5.5 | `87e43a4b` → `6d82d9b1` | `backend-security-review` on `829b3f7f..87e43a4b`; `bun run check:security` | 0 | `docs/reviews/2026-11-05-favourite-rm-planning-be-security.md`: no finding, Status PASS; check:security PASS (18 changed files, 1 scope); no lesson |
| T3 | docs | claude:opus-5.5 | `6d82d9b1` → `67614d21` | read each N4 location; `rg -n -w "ACTIVE" docs/modules/forecast apps/api/docs/application/forecast/recipe`; extra `rg` over `apps/api/docs/application/forecast/rm`, forecast README, buffer docs | 0 | every N4 location holds the expected text; the 2 remaining `ACTIVE` hits wrap to `FAVOURITE` on the next line; no stale rule elsewhere; link to the plan resolves; no lesson |
| review-fix | be | claude:opus-5.5 | `bcb02d3f` → `31a665d2` | `bun run --cwd apps/api test src/test/forecast/rm/rm-forecast.work-order.service.test.ts`; mutation run with `BOM_ELIGIBLE_FG_STATUSES = ["ACTIVE"]` (reverted); `bun run --cwd apps/api typecheck` | 0, mutation 1, 0 | code review r1 F1 (low) fixed: test creates the FG Forecast and asserts RM need 50 before the 409; 8 pass, 0 fail; mutation fails the test (L009); tsc exit 0; no lesson |
| code-review | branch | codex:gpt-6-luna high | `3a448160` → `627758b4` | `.agents/prompt-review.md` stage CODE, r1 full diff `829b3f7f..3a448160`, r2 scope-limited `3a448160..627758b4` | 0 | r1 APPROVED with F1 low (fixed `31a665d2`); r2 APPROVED, no findings; `docs/reviews/2026-11-05-favourite-rm-planning-code-branch-r1.md`, `-r2.md`; no lesson |
| ledger-fix | T2 | claude:opus-5.5 | `87e43a4b` | – | – | The T2 row reads `<this commit>` for its out commit; the T2 out commit is `87e43a4b` |
| merge | branch | claude:opus-5.5 | `f9c0df16` → `aef0a221` | `git merge --no-ff --no-edit origin/main` (hotfix #208, `501d681d`) | 0 | no shared file; `diff <(git diff af59b4c9 f9c0df16) <(git diff origin/main HEAD)` empty: the PR diff is unchanged, so the CODE approval at `627758b4` still covers it |
| verify | branch | claude:opus-5.5 | `aef0a221` | `SEED_TARGET_DB=flamboyan_test bun .agents/skills/backend-verify/scripts/backend-verify.ts` (all default steps); arch without env files (`bun --env-file=/dev/null`, `ARCH_ONLY=1`); `bun run --cwd apps/api test:migration` | 0, 0, 0 | bun, prisma, migrate (dev + test up to date), conventions (0 error, 0 warn), arch (23 pass), typecheck, shared (1019 pass), test (4518 pass, 0 fail), parity (0 error), web, security (PASS, 2 scopes); arch no-env 23 pass; migration 180 pass, 0 fail, 3 skip (pre-existing `purchase-index-plans.test.ts:296,319,353`, untouched) |
| finish | branch | claude:opus-5.5 | `aef0a221` | `lessons.ts check`; records check | 0 | lessons ok (7 active); Postman: n/a (no endpoint change); UIT: N/A — no user-facing UI change (list contents change, no screen, route, or form change); `check-commit-msg` 16 ok, 4 subjects over 72 chars (warning); Lessons: L009 (applied after code review r1 F1); no new lesson |
