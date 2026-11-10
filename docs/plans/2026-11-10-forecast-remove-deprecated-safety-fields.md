# Plan: remove the deprecated RM safety fields

Date: 2026-11-10 · Branch: `refactor/forecast-remove-deprecated-safety-fields` (flow §2.0) · Tier: Standard
Modules: [forecast / fg-safety-stock](../modules/forecast/fg-safety-stock/README.md) · Issue: #229

## Change brief

PR #227 put Safety Stock Toko and Gudang inside Forecast M1. The RM, planning, Recipe BOM, and
materials contracts kept two optional fields as deprecated values: `safety_stock_outlet` (always 0)
and `total_safety_stock` (always equal to `safety_stock`). The report keys `safety_stock_outlet`,
`total_safety_stock`, `bom-safety-stock-outlet`, and `bom-total-safety-stock` stayed valid too. This
plan removes all of them in one branch, with every consumer (H06).

Design note:

- **Approach.** Remove the fields from `@erp/shared`, then from the API producers, then from the web.
  No value that a screen shows changes: each screen already shows one Safety Stock.
- **Not removed.** `ResponseForecastSchema.safety_stock_outlet` (Forecast FG, Safety Stock Toko) and
  the FG report column `safety_stock_outlet` are active. They stay.
- **Permissions:** none. **Data change:** none; no Prisma model changes (inspected:
  `ForecastSetting`, `FGSafetyStock`; neither holds these fields).
- **Contract change (H06, breaking for an explicit old key).** A report request that names a removed
  key gets 422 (RM report POST, Recipe report POST) or 400 (RM export query). User decision
  2026-11-10: the web drops an old key before the request. Finding: the web already does this.
  `visibleRmPlanningColumns` (`apps/web/src/features/forecast/rm/planning-report.ts`) keeps only ids
  that pass `RmPlanningColumnSchema`, and `buildRecipeReportRequest` builds its list from
  `FG_RECIPE_TABLE_REPORT_COLUMN_KEYS`. A test locks both (T3).
- **Codebase findings.** Producers: `apps/api/src/lib/planning/recipe-bom.utils.ts`,
  `forecast/recipe/recipe.service.ts`, `recipe/materials/materials.service.ts`,
  `rm/internal/rm-planning.{source,read,report}.shared.ts`, `rm/internal/rm-forecast.mapper.utils.ts`,
  `rm/rm-forecast.service.ts`. The RM mapper always sets `total_safety_stock`, so the web check
  `total_safety_stock === undefined` never picks `effective_safety_stock` for a real response; the
  shown value is `planning.safety_stock`, else `safety_stock`. The web keeps that value (N1).
- **Non-goals.** No formula change. No change to legacy docs in `apps/api/docs/application/` (history).

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | shared contract | `packages/shared/src/forecast/rm/rm-forecast.schema.ts`, `rm/rm-planning.schema.ts`, `recipe/recipe.schema.ts`, `recipe/materials/materials.schema.ts`, and their `*.schema.test.ts` | `backend-endpoint` | H01, H02, H06 | `cd packages/shared && bun test src/forecast` (a test that a removed column key is rejected fails first); `bun run --cwd packages/shared gate` | – |
| T2 | be | service | `apps/api/src/lib/planning/recipe-bom.utils.ts`, `apps/api/src/modules/application/forecast/recipe/recipe.service.ts`, `recipe/materials/materials.service.ts`, `rm/internal/rm-planning.{source,read,report}.shared.ts`, `rm/internal/rm-forecast.mapper.utils.ts`, `rm/rm-forecast.service.ts`, `apps/api/src/test/forecast/` | `backend-endpoint`, `backend-testing`, `export-csv`, `print-report` | A04, G01, H06, T01 | `bun run --cwd apps/api test src/test/forecast` (a test that a report request with a removed key returns 422 or 400 fails first); `bun run --cwd apps/api typecheck:heap` | T1 |
| T3 | fe | api-client, ui | `apps/web/src/features/forecast/rm/planning-report.ts`, `rm/components/columns.tsx`, `recipe/use.recipe-report.ts`, `apps/web/src/test/forecast/` | `frontend-api-client`, `frontend-ui`, `frontend-testing`, `export-csv`, `print-report` | FT02, FD01, FA02 | `bun run --cwd apps/web test:logic src/test/forecast` (a test that an old stored column id is dropped before the request); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui` | T1 |
| T4 | docs | docs | `docs/modules/forecast/fg-safety-stock/{README,api}.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (only if it names a removed key), `docs/testing/forecast-fg-safety-stock-fe-uit.md` (U-15 Pass, issue #232), this plan's ledger | `module-documentation` | – | links resolve; `bun run --cwd apps/api postman:validate`; runs before the CODE review | T2, T3 |

Notes:

- N1: the web Safety Stock cell and the report value `recipe_safety_stock_avg` become
  `planning.safety_stock ?? safety_stock`. Fixtures that relied on a missing `total_safety_stock`
  to show `effective_safety_stock` change with the code.
- N2: `BomFgProjection.safety_stock_outlet` (internal, `recipe-bom.utils.ts`) goes with the wire fields;
  the anchor path that set it to 0 (`rm-planning.source.shared.ts`) no longer needs it.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:claude-fable-5-2 (this session) | `refactor/forecast-remove-deprecated-safety-fields` | `packages/shared/src/forecast/` | `apps/` |
| be | claude:claude-fable-5-2 (this session) | same branch, after T1 | `apps/api/src/lib/planning/`, `apps/api/src/modules/application/forecast/`, `apps/api/src/test/forecast/` | `apps/web/`, `packages/` |
| fe | claude:claude-fable-5-2 (this session) | same branch, after T1 | `apps/web/src/features/forecast/`, `apps/web/src/test/forecast/` | `apps/api/`, `packages/` |
| docs | plan owner (this session) | same branch, after T2 and T3 | `docs/modules/forecast/fg-safety-stock/`, Postman collection, `docs/testing/forecast-fg-safety-stock-fe-uit.md`, `docs/reviews/`, the ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: 1 (Full execution, user approval 2026-11-10)
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:claude-fable-5-2`
- Doc reviewer: `none` (user chose the CODE review only, 2026-11-10)
- Main executor (contract + be): `claude:claude-fable-5-2`
- Parallel executors: `none`
- Code reviewer: `codex:gpt-6-luna`, effort high
- Review cap: 2
- Finish: push + PR
- GitHub tracking: existing issue #229, milestone "Forecast FG safety stock" (no new issue)
- Team mode: `solo`
- Contract SHA: `n/a` (inline, one branch)
- Fork SHA: `n/a`
- Base commit: `c36416ee` (`bugfix/forecast-model-total-demand`, PR #239; the branch is stacked on it)
- Environment per track: main checkout; test database `flamboyan_test`, `REDIS_DB` of `apps/api/.env.test`; no dev server

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
