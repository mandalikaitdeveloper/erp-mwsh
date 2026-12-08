# Plan: item slice S8 — Forecast FG on items

Date: 2026-12-08 · Branch: `feature/item-s8-forecast-fg` (flow §2.0) · Tier: Full
Modules: [forecast fg-items](../modules/forecast/fg-items/README.md) ([ui](../modules/forecast/fg-items/ui.md),
[api](../modules/forecast/fg-items/api.md), [data](../modules/forecast/fg-items/data.md),
[flow](../modules/forecast/fg-items/flow.md)), [ADR 0029](../architecture/0029-item-key-on-legacy-tables.md)

## Change brief

The FG Forecast moves from `finish_goods` to FG items in place (README BR1–BR18). The forecast tables
`forecasts`, `finish_good_forecast_params`, and `fg_safety_stocks` get `item_id` and `item_type`; old FG rows stay
with `fg_id` (BR4, ADR 0029). The run reads item issuance and the live item stock at Warehouses (BR2, BR3). Every
S8 reader filters `item_id IS NOT NULL` (BR5, `flow.md` → Readers and writers). Settings, Sales Analytics, the
Others tab, and the integration `forecast-groups` read FG items (BR7–BR11, BR14). The FG item Builder gets a
"Forecast" step, list column, filter, and import columns (BR12). The old FG master loses its forecast fields
(BR13). The old `/forecast/recipe` screens and API go (BR16). The contract names an FG item by `item_id` (BR18).
Task T7 saves the S0.1 wire baseline of `forecast-groups` before any change (BR15).
Non-goals: BOM projection on the item recipe (S3b), Forecast Discontinue and Prodev seed (S9), RM planning, the
S12 script, any FG or RM master table change. Intended differences: README ID1–ID6.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA. One holder holds every position
(mikaeladityan.99@gmail.com); the orchestrator session asks the boundary question at each hand-off.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | mikaeladityan.99@gmail.com | T1–T3 | Ready stop passed (2026-12-08); SA hand-off note in README `## Ready` | ARC |
| ARC | mikaeladityan.99@gmail.com | T4–T6, T28–T29 | Start bundle approved, `self-review ARC` row, contract SHA (T4) with the shared gate green and app type errors only in the N2 callers. Records: module docs `implemented`, PRD row, Postman | BE, FE; after T28: QA |
| BE | mikaeladityan.99@gmail.com | T7–T19 | `be` tasks in the ledger, affected tests and API type check green, security evidence, track merged into the branch | ARC for records |
| FE | mikaeladityan.99@gmail.com | T20–T27 | `fe` tasks in the ledger, affected tests and web type check green, security evidence, track merged into the branch | ARC for records |
| QA | mikaeladityan.99@gmail.com | T30–T33 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2, in the QA
holder's session. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/forecast/fg-items/README.md`, `docs/modules/forecast/fg-items/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-12-08 (`ca1403c54`); BR12, BR13 reopened by design answers, confirmed in the start bundle | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from the SA hand-off note (README `## Ready`) | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | SA hand-off note at `a952e7ef1`; next ARC. SA stops | T2 |
| T7 | be | BE | tests | `apps/api/src/test/integration/forecast-group.baseline.test.ts`, `apps/api/src/test/integration/baseline/forecast-groups.shape.json` | `backend-testing` | T01, H06 | Runs on the base code before T4: `bun run --cwd apps/api test src/test/integration/forecast-group.baseline.test.ts` green; the JSON holds status, sorted keys, type and null per field of the page, a GROUP section, an UNGROUPED section, a member, and the 401 and 422 envelopes (S0.1 inputs, `slices-todo.md` → S0.1); `bun run --cwd apps/api typecheck` green (AC21, BR15) | T3 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_forecast_item_key/migration.sql`, `apps/api/src/test/migration/forecast-item-key.migration.test.ts`, `apps/api/src/test/migration/forecast-database-contract.test.ts`; `packages/shared/src/forecast/forecast.schema.ts` (+ `.test.ts`), `packages/shared/src/forecast/settings/{group,fg-option,bootstrap,history}.schema.ts` (+ tests; `fg-option` → `item-option`), `packages/shared/src/forecast/settings/index.ts`, `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.ts` (+ test), `packages/shared/src/item/item.schema.ts` (+ test), `packages/shared/src/item/import/import.schema.ts` (+ test), `packages/shared/src/inventory/fg/fg.schema.ts` (+ test), `packages/shared/src/inventory/fg/grouping/`, `packages/shared/src/inventory/fg/builder/`, `packages/shared/src/inventory/fg/import/` | `backend-database`, `backend-endpoint`, `backend-testing` | D01, D11, D13, H01, H06, H07 | One contract-lock commit (L111), two phases (`orchestrator` O4): schema → `migrate dev --create-only` by the orchestrator → SQL reviewed per N1 (no `DROP` of data, no row write). From `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration` (AC6 test fails first: counts and values kept, `item_id` NULL; CHECK and FK refuse an RM item and a row with both keys). Then `cd packages/shared && bun test src/forecast src/item src/inventory/fg` (fail first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` with errors only in the N2 files (L115, L247). Rehearsal on a clone of the dev DB with the dev row counts (data.md → Migration) | T5, T7 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, `references/plan-checks.md` greps, every endpoint in `api.md` has a consumer in `ui.md` or the integration | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Hand-off: contract SHA, the N2 caller list with type errors, next BE and FE. ARC stops until T19 and T27 | T4, T5 |
| T8 | be | BE | service | legacy readers per N2 part A: `forecast/recipe/recipe-bom.shared.ts`, `forecast/rm/internal/*.ts`, `forecast/rm/anchor-group/*.ts`, `prodev/**/*.ts`, `inventory/fg/fg.service.ts`, `inventory/fg/sheet/sheet.utils.ts`, `inventory/rm/rm.service.ts`; tests under `apps/api/src/test/{forecast/rm,prodev,inventory}` only where a fixture now needs `fg_id` non-null narrowing | `backend-dev-flow`, `backend-testing` | A02, D03 | Narrow `fg_id` to old rows (`fg_id: { not: null }` or `item_id: null`) without behavior change (N3); `bun run --cwd apps/api test src/test/forecast/rm src/test/prodev src/test/inventory/fg` green; API type check shows no error in these files | T6 |
| T9 | be | BE | service | `forecast/internal/forecast.{run,stock,safety-scope,outlet-safety-stock,types,db,mapper,period-lock}.shared.ts` (item variants beside the N3 legacy exports), `forecast/run/**`, `apps/api/src/test/forecast/{forecast.run*,forecast.stock*,prodev-seed,forecast.safety-addition}.test.ts`, `apps/api/src/test/forecast/fixtures/item-forecast.fixture.ts` | `backend-database`, `backend-jobs`, `backend-testing` | D03, D09, D12, J02, T07 | Tests fail first: AC1 (ACTIVE only), AC2 (100), AC3 (80), AC4 (0), AC5 (14), AC11 (FINALIZED kept), AC13 (SKU match), and a run that leaves an old `fg_id` row unchanged (BR5). `bun run --cwd apps/api test src/test/forecast/forecast.run.worker.test.ts src/test/forecast/forecast.stock.shared.test.ts` green; one held-lock race test on the period lock stays green (L381); API type check shows no error in these files | T8 |
| T10 | be | BE | endpoint | `forecast/forecast.{route,controller,service,schema}.ts`, `forecast/internal/forecast.{read,mutation,reset}.shared.ts`, `forecast/forecast.percentage.engine.ts`, `apps/api/src/test/forecast/{forecast.routes,forecast.service,forecast.finalized-freeze,forecast.percentage.service}.test.ts`, `apps/api/src/test/reports/forecast-reports.service.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing`, `export-csv`, `print-report` | A01, S01, S02, D05, T03 | Tests fail first: AC7 (only item rows and totals), AC12 (403 without `forecast:run`), AC15 Others tab, AC19d (`/reset/:item_id`, 404 unknown id), BR17 member order on item categories, top 6 and percentage settings unchanged on items (BR8). `bun run --cwd apps/api test src/test/forecast/forecast.routes.test.ts src/test/forecast/forecast.service.test.ts src/test/reports` green; API type check shows no error in these files | T9 |
| T11 | be | BE | endpoint | `forecast/settings/settings.{route,controller,service,schema}.ts`, `apps/api/src/lib/planning/settings.bootstrap.engine.ts`, `apps/api/src/test/forecast/settings/*.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | D12, D14, S01, A05 | Tests fail first: AC8 (add FG item, count 1), AC9 (RM item → 422), AC10 (old members not counted), AC15 bootstrap Others by `is_others`, `/item-options` lists live ACTIVE FG items, history reads an old snapshot and a new one. `bun run --cwd apps/api test src/test/forecast/settings` green; API type check shows no error in these files | T9 |
| T12 | be | BE | endpoint | `forecast/sales-analytics/*.ts`, `apps/api/src/test/forecast/sales-analytics/*` | `backend-endpoint`, `backend-testing`, `export-csv`, `print-report` | D05, D09 | Tests fail first: AC14 (120), AC19c (Hampers by item category). `bun run --cwd apps/api test src/test/forecast/sales-analytics` green; API type check shows no error in these files | T8 |
| T13 | be | BE | endpoint | `item/fg/fg.{route,controller,schema}.ts`, `item/shared/*.ts` (FG write and read), `item/import/**`, `apps/api/src/modules/application/item/shared/item-forecast.shared.ts` (new), `apps/api/src/test/item/**` | `backend-endpoint`, `backend-auth`, `backend-testing`, `import-pipeline` | S01, S02, S11, D12, A05 | Tests fail first: AC16 (save with group → member), AC17 (403 with only `item:fg:write`; save without forecast fields 201), AC18 (unknown group → preview row error), AC19b (defaults 1.65, 30, 0), list filter `forecast_group_id` incl. `none`, group version 409, permanent delete of an item with forecast rows refused (data.md, L290). `bun run --cwd apps/api test src/test/item` green; API type check shows no error in these files | T11 |
| T14 | be | BE | endpoint | `inventory/fg/**` (forecast fields out of service, builder, import), `inventory/shared/fg-group.shared.ts`, `apps/api/src/test/inventory/fg/**` | `backend-endpoint`, `backend-testing` | A02, T03 | Tests fail first: AC19 (a body with `forecast_group` or `z_value` changes no parameter row). Tests of the removed group fields are replaced; list each removed test and the rule it proved in the ledger (L234). `bun run --cwd apps/api test src/test/inventory/fg` green; API type check shows no error in these files | T8 |
| T15 | be | BE | endpoint | `apps/api/src/modules/integration/forecast-group/forecast-group.service.ts`, `apps/api/src/test/integration/forecast-group.{routes,service}.test.ts`, `apps/api/src/test/integration/forecast-group.fixture.ts` | `backend-endpoint`, `backend-testing` | H06, S01, D09 | Tests fail first: AC20 (code = SKU, slug from name), AC20b (`-2` suffix in SKU order), AC20c (old member not read). T7 baseline stays green unchanged (AC21). `bun run --cwd apps/api test src/test/integration` green; `bun run --cwd apps/api test src/test/integration/openapi.test.ts` green; API type check shows no error in these files | T11 |
| T16 | be | BE | endpoint | remove `forecast/recipe/{recipe.route,recipe.controller,recipe.service,recipe.schema,recipe-export.service,recipe-read.shared}.ts`, `forecast/recipe/import/**`, `forecast/recipe/materials/**`; the mount in `forecast.route.ts`; `apps/api/src/worker.ts` (FG recipe import worker); `apps/api/src/config/queue.ts` (`RECIPE_IMPORT`, see N4); tests under `apps/api/src/test/forecast/recipe/**` except `recipe-bom.*` | `backend-endpoint`, `backend-jobs`, `backend-testing` | A01, J01 | Test fails first: AC22 (`GET /api/app/forecast/recipe` → 404). `recipe-bom.shared.ts` and its tests stay green (`bun run --cwd apps/api test src/test/forecast/recipe/recipe-bom.shared.test.ts`). Each removed test file is listed with the rule it proved (L234). `bun run --cwd apps/api typecheck` green | T10 |
| T17 | be | BE | tests | `apps/api/src/test/arch/forecast-item-readers.arch.test.ts` | `backend-testing` | A02 | Test fails first if a file of `flow.md` → Readers and writers imports `loadOpeningFgStock`, `FG_SELECT`, or `FORECAST_ELIGIBLE_FG_STATUSES`, or reads `fg_issuances` / `fg_stocks` (AB3). `bun run --cwd apps/api test src/test/arch/forecast-item-readers.arch.test.ts` green | T9, T10, T11, T12, T15 |
| T18 | be | BE | self-review | – | `backend-security-review` | – | `bun run --cwd apps/api typecheck` green; `bun run --cwd apps/api test src/test/forecast src/test/item src/test/integration src/test/inventory/fg src/test/prodev` green; security evidence file `docs/reviews/2026-12-08-item-s8-forecast-fg-be-security.md`; ledger row `self-review BE` | T13, T14, T16, T17 |
| T19 | be | BE | hand-off | – | none (hand-off) | – | Track branch `feature/item-s8-forecast-fg-be` merged into the branch after its CODE track review (codex); next ARC for records. BE stops | T18 |
| T20 | fe | FE | api-client | `apps/web/src/features/forecast/{forecast.service,forecast.queries,use.forecast,use.forecast-export,use.forecast-report,use.sales-history-view}.ts`, `apps/web/src/features/forecast/{others,settings,sales-analytics}/*.{service,queries}.ts`, `use.*.ts`, `apps/web/src/test/forecast/**` (logic) | `frontend-api-client`, `frontend-testing` | FA02, FT02, FQ07 | `item_id` in every request and path (BR18); exact call assertions. `bun run --cwd apps/web test:logic src/test/forecast` (fails first) green; web type check shows no error in these files. List loading modes unchanged (`ui.md` → List loading mode) | T6 |
| T21 | fe | FE | ui | `apps/web/src/features/forecast/components/**`, `apps/web/src/features/forecast/others/components/**`, `apps/web/src/features/forecast/sales-analytics/components/**`, `apps/web/src/test/forecast/**` (ui) | `frontend-ui`, `frontend-testing` | DS-G02, DS-W01, FU08 | UI tests fail first: column "SKU" first, "Nama" label, search placeholder "Cari SKU atau nama…", category filter lists item categories, Sales Analytics "Produk" column (AC7, AC14, AC15 screens). `bun run --cwd apps/web test:ui src/test/forecast` green; visual: `/forecast`, `/forecast/others`, `/forecast/sales-analytics` | T20 |
| T22 | fe | FE | ui | `apps/web/src/features/forecast/settings/**`, `apps/web/src/test/forecast/settings/**` | `frontend-ui`, `frontend-forms`, `frontend-testing` | FF02, FU04 | Tests fail first: member picker calls `/item-options`, member card shows SKU and name, history row renders an old snapshot (FG code) and a new one (SKU) (AC8, AC10). `bun run --cwd apps/web test:ui src/test/forecast/settings` and `test:logic` green; visual: `/forecast/settings` | T20 |
| T23 | fe | FE | form | `apps/web/src/features/item/**` (Builder step "Forecast", list column and filter, import template and preview), `apps/web/src/test/item/**` | `frontend-forms`, `frontend-ui`, `frontend-auth`, `frontend-testing`, `import-pipeline` | FF02, FF05, FA03, DS-F04 | Tests fail first: step hidden without `forecast:read` + `forecast:settings` and no forecast fields sent (AC17), defaults 1,65 / 30 / 0 (AC19b), group 409 maps to the group field, list column and filter `forecast_group_id`, import template has the 4 optional columns (AC18). `bun run --cwd apps/web test:logic src/test/item` and `test:ui src/test/item` green; visual: Builder step and list | T20 |
| T24 | fe | FE | ui | `apps/web/src/features/inventory/fg/**` (forecast group and parameter fields, columns, chip, builder step, import columns out), `apps/web/src/test/inventory/fg/**` | `frontend-ui`, `frontend-forms`, `frontend-testing` | FF02, DS-W01 | UI test fails first: create and edit forms show no "Forecast Grouping" or "Parameter Perencanaan" (AC19). Removed tests listed with their rule (L234). `bun run --cwd apps/web test:ui src/test/inventory/fg` green; visual: `/inventory/fg` | T6 |
| T25 | fe | FE | route | remove `apps/web/src/app/(application)/forecast/recipe.tsx`, `apps/web/src/app/(application)/forecast/recipe/**`, `apps/web/src/features/forecast/recipe/**`; `apps/web/src/components/layout/sidebar.config.ts` (entry "Resep (BOM) (Lama)"), `apps/web/src/components/layout/navigation-target.ts`, `apps/web/src/features/forecast/rm/components/recommendation-columns.tsx` (materials link, see N5), `apps/web/src/features/outlet/upload/use.upload.ts` (`recipeKeys`), `apps/web/src/routeTree.gen.ts`; tests `apps/web/src/test/forecast/recipe/**`, `apps/web/src/test/reports/recipe-report.test.tsx`, `apps/web/src/test/forecast/forecast-list-loaders.test.ts`, `apps/web/src/test/outlet/safety-stock/upload-invalidation.test.tsx` | `frontend-route`, `frontend-testing` | FR01, FA01 | Test fails first: sidebar has no recipe entry (AC22). Removed tests listed with their rule (L234). `bun run --cwd apps/web test:logic` and `test:ui` for the touched folders green; `bun run --cwd apps/web build` green (routes changed) | T6 |
| T26 | fe | FE | self-review | – | `frontend-security-review` | – | `bun run --cwd apps/web typecheck` green; each `ui.md` Elements row and permission matrix line checked against its component (L230); `bun run check:parity` (warnings only); security evidence file `docs/reviews/2026-12-08-item-s8-forecast-fg-fe-security.md`; ledger row `self-review FE` | T21, T22, T23, T24, T25 |
| T27 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/item-s8-forecast-fg-fe` merged into the branch after its CODE track review (codex); next ARC for records. FE stops | T26 |
| T28 | docs | ARC | docs | `docs/modules/forecast/fg-items/`, `docs/modules/forecast/README.md`, `docs/architecture/0029-item-key-on-legacy-tables.md` (Accepted), `docs/architecture/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `docs/integration/openapi.v1.json` (only if `openapi.test.ts` reports drift) | `module-documentation` | – | Links resolve; status `implemented`; PRD row `qa`, `Next: QA`; `bun run --cwd apps/api postman:validate`; `bun scripts/check-parity.ts --strict`; committed before the CODE branch review | T19, T27 |
| T29 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA. ARC stops | T28 |
| T30 | qa | QA | black box | `docs/qa/2026-12-08-item-s8-forecast-fg.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC1–AC22 (with AC19b–AC19d, AC20b, AC20c), with negative and permission cases; live browser on a QA database with FG items, issuance, and stock; every row PASS | T29 |
| T31 | qa | QA | white box | `docs/qa/2026-12-08-item-s8-forecast-fg.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR18 with `path:line` and its test; security evidence files PASS; CODE branch review `APPROVED` | T29 |
| T32 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` (codex) | T30, T31 |
| T33 | qa | QA | hand-off | `docs/qa/2026-12-08-item-s8-forecast-fg.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish` (push + draft PR to `staging` + CI check), end stop to the user | T32 |

T4 is the contract lock: one commit for the migration and the shared schemas (L111). Execution order of the
first tasks: T3 → T7 (baseline on the base code) → T4 (lock; `Depends` = T5, T7). The baseline holds the old wire.

Notes:
- N1 (migration SQL, `data.md` → Migration). `finish_good_forecast_params`: `ADD COLUMN id SERIAL`, drop the PK on
  `fg_id`, add the PK on `id`, add the unique on `fg_id`, drop `NOT NULL` on `fg_id`. `forecasts`, `fg_safety_stocks`:
  drop `NOT NULL` on `fg_id`. All three: add `item_id VARCHAR(36)`, `item_type "ItemType"`, FK `(item_id, item_type)`
  → `items (id, type)` `ON DELETE RESTRICT ON UPDATE RESTRICT`, unique `item_id` (params) or `(item_id, month, year)`,
  CHECKs `num_nonnulls(fg_id, item_id) = 1`, `(item_id IS NULL) = (item_type IS NULL)`, `item_type IS NULL OR
  item_type = 'FG'`. The three CHECKs are hand-written SQL (D13); `forecast-database-contract.test.ts` gets the new
  constraint names (L148). No `UPDATE`, `INSERT`, or `DELETE`.
- N2 (lock callers, L115). The lock makes `fg_id` nullable and renames the forecast DTO fields (BR18). Expected type
  errors after T4, each fixed by its track: part A (legacy readers, T8) `forecast/recipe/recipe-bom.shared.ts`,
  `forecast/rm/**`, `prodev/**`, `inventory/fg/fg.service.ts`, `inventory/fg/sheet/sheet.utils.ts`,
  `inventory/rm/rm.service.ts`; part B (moved readers, T9–T16) the files of `flow.md` → Readers and writers,
  `item/**`, `inventory/fg/**`, `inventory/shared/fg-group.shared.ts`, `forecast/recipe/**`; part C (web, T20–T25)
  `features/forecast/**`, `features/item/**`, `features/inventory/fg/**`. Any error outside these lists fails T4. As built (T4, `da1ec83ff`): 943 errors in 130 files; two files outside the lists, assigned here: `apps/api/prisma/seed-data/forecast-groups.ts` (group member `fg_slug`) → T11 (be; ARC grants the write), and `apps/web/src/features/inventory/forecast-parameter-payload.ts` with `apps/web/src/test/inventory/forecast-parameter-payload.test.ts` (old FG fields; the RM forms keep using it) → T24 (fe). The FG item import forecast column is `FORECAST LEAD TIME` (`LEAD TIME` is the S2B supplier column).
- N3 (legacy helpers, `flow.md` → Legacy helpers). `loadOpeningFgStock` (`forecast.stock.shared.ts:6-28`),
  `FG_SELECT` and `FORECAST_ELIGIBLE_FG_STATUSES` (`forecast.types.shared.ts:3`) stay with their behavior for
  `recipe-bom.shared.ts` and RM planning. Their queries on the forecast tables add `item_id: null` (old rows only).
  T9 adds item helpers beside them; T17 forbids the legacy ones in S8 readers.
- N4 (recipe import queue). `QUEUES.RECIPE_IMPORT` stays in `config/queue.ts` until S12 if any test or script still
  names it; T16 removes only the worker registration and the producer. Grep `RECIPE_IMPORT` first.
- N5 (RM materials link). `recommendation-columns.tsx:179` links to `/forecast/recipe/materials/$rm_slug`. T25
  removes the link (plain text); the RM screen stops in S8 anyway (README weak point 1).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC (contract executor) | `feature/item-s8-forecast-fg` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/forecast-item-key.migration.test.ts`, `apps/api/src/test/migration/forecast-database-contract.test.ts`, `packages/shared/src/forecast/`, `packages/shared/src/item/`, `packages/shared/src/inventory/fg/` (team mode: ARC keeps these after the lock) | `apps/web/`, `apps/api/src/modules/` |
| be | BE (be executor) | `feature/item-s8-forecast-fg-be` | `apps/api/src/modules/application/{forecast,item,inventory,prodev}/`, `apps/api/src/modules/integration/forecast-group/`, `apps/api/src/lib/planning/settings.bootstrap.engine.ts`, `apps/api/prisma/seed-data/forecast-groups.ts` (N2 grant), `apps/api/src/worker.ts`, `apps/api/src/config/queue.ts`, `apps/api/src/test/{forecast,item,inventory,prodev,integration,reports,arch}/` (T7 in the feature worktree before T4) | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe | FE (fe executor) | `feature/item-s8-forecast-fg-fe` | `apps/web/src/features/{forecast,item,inventory/fg}/`, `apps/web/src/features/outlet/upload/use.upload.ts`, `apps/web/src/features/inventory/forecast-parameter-payload.ts` (N2), `apps/web/src/app/(application)/{forecast,item}/`, `apps/web/src/components/layout/{sidebar.config,navigation-target}.ts`, `apps/web/src/test/{forecast,item,inventory/fg,reports,outlet/safety-stock}/`, `apps/web/src/test/inventory/forecast-parameter-payload.test.ts`, `apps/web/src/routeTree.gen.ts` | `apps/api/`, `packages/` |
| docs | ARC (orchestrator session) | `feature/item-s8-forecast-fg`, after the tracks merge | `docs/modules/forecast/`, `docs/architecture/`, `docs/prd/README.md`, Postman collection, `docs/integration/openapi.v1.json`, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | QA | `feature/item-s8-forecast-fg`, after the records commit | `docs/qa/2026-12-08-item-s8-forecast-fg.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; start bundle approved by the user 2026-12-08, with the BR12 and BR13 Ready confirmation)
- Transport: `orca`
- Orchestrator: `claude:opus-5.5` (this session)
- Doc author: `claude:opus-5.5`
- Doc reviewer: `codex:gpt-6-luna` effort medium
- Main executor (contract): `claude:sonnet` (user, start bundle 2026-12-08)
- Parallel executors: `be = claude:sonnet; fe = claude:sonnet` (chosen by the user at `start-feature` step 4, 2026-12-08). No task starts before the start bundle approves the plan and records the execution mode (flow §5)
- Per-position fields: `SA executor = claude:opus-5.5; Contract executor = claude:sonnet; be run shape = pipeline worker; fe run shape = pipeline worker; Code reviewer (branch) = codex:gpt-6-luna medium; QA final reviewer = codex:gpt-6-luna medium`
- Code reviewer: `codex:gpt-6-luna` effort medium
- Review cap: 3
- Finish: push + draft PR + CI check
- GitHub tracking: yes
- Team mode: team
- Positions: `SA=mikaeladityan.99@gmail.com; ARC=mikaeladityan.99@gmail.com; BE=mikaeladityan.99@gmail.com; FE=mikaeladityan.99@gmail.com; QA=mikaeladityan.99@gmail.com`
- QA report: `docs/qa/2026-12-08-item-s8-forecast-fg.md` (black box AC1–AC22 with AC19b–AC19d, AC20b, AC20c; white box BR1–BR18)
- Contract SHA: `da1ec83ff`
- Fork SHA (track worktrees start here): `PENDING`
- Base commit: `PENDING`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): `PENDING` (O3)

## GitHub

- Milestone: #71
- Phase issues: SA #820, ARC #821, BE #822, FE #823, QA #824
- Issues: contract #825, be #826, fe #827, docs #828, qa #829
- Branch cleanup: ask after merge (repo setting off, `POLICY.md`); a `keep` choice is a ledger `cleanup` row

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus-5.5 | ca1403c54 → a952e7ef1 | SA checklist (`feature-design` step 6 part A) | 0 | PASS: every answer in a BR or AC; ASSUMPTION A1; AC black-box testable; every screen has a flow node, Elements table, and matrix cells (README `## Ready`) |
| design-review r1 | – | codex:gpt-6-luna medium | a952e7ef1 | Orca run_eaab10d133cc ctx_3bfeb9952a40 | 0 | REVISE: F1, F2 accepted, fixed in 5dd14a164 (`docs/reviews/2026-12-08-item-s8-forecast-fg-design-r1.md`) |
| design-review r2 | – | codex:gpt-6-luna medium | 5dd14a164 | Orca run_eaab10d133cc ctx_d547b493a00a | 0 | APPROVED (`docs/reviews/2026-12-08-item-s8-forecast-fg-design-r2.md`) |
| self-review ARC | – | claude:opus-5.5 | 545255232 → plan commit | `feature-plan` checklist + `references/plan-checks.md` greps | 0 | PASS: every task has Owner, skill, rules, Verification; groups in hand-off order; no path in two tracks; every AC and BR maps to a Verification; constraint-name test listed (L148); removed tests listed per rule (L234) |
| plan-review r1 | – | codex:gpt-6-luna medium | 71b85942a | Orca run_eaab10d133cc ctx_78b0a478482b | 0 | REVISE: F1 rejected with evidence, F2 clarified in bbf0eabc9 (`docs/reviews/2026-12-08-item-s8-forecast-fg-plan-r1.md`) |
| plan-review r2 | – | codex:gpt-6-luna medium | bbf0eabc9 | Orca run_eaab10d133cc ctx_2c2c926ae477 | 0 | APPROVED (`docs/reviews/2026-12-08-item-s8-forecast-fg-plan-r2.md`) |
| build | T7 | claude:sonnet | 5efb5c4f8 → 5b1e1fa08 | `bun run --cwd apps/api test src/test/integration/forecast-group.baseline.test.ts` (orchestrator rerun) | 0 | 3 pass, 17 expects; RED by renaming member `slug` → `slug_x`; API typecheck green with NODE_OPTIONS (L067). Spec deviation: one `sed -i` on the test file (result checked). Also the sonnet-on-orca smoke test: PASS |
| build | T4 | claude:sonnet | 58c554986 → da1ec83ff | phase A schema; orchestrator `prisma migrate diff` → `20261208120000_forecast_item_key` (drift removed: 4 hand-written partial indexes + backup table + fg_id type change); phase B; orchestrator reruns: `bun run --cwd packages/shared gate`, `bun run test:migration src/test/migration/forecast-item-key.migration.test.ts`, psql counts | 0 | shared 3108 pass; migration 786 pass; rehearsal on dev clone: forecasts 3472 (all fg_id, item_id NULL), params 374, safety 2437 unchanged; typecheck 943 errors in 130 N2 files + 2 assigned (N2 as built). Question answered: `FORECAST LEAD TIME` |
| build | T8 | claude:sonnet | 0942b7d90 → 7fae55853 | orchestrator rerun: `bun run --cwd apps/api test src/test/forecast/rm src/test/forecast/recipe/recipe-bom.shared.test.ts` | 1 | 643 tests; 8 fails are all module-load errors from `settings.schema.ts` (fg-option.schema, T11) and `fg.route.ts` (grouping.schema, T14); AB3 legacy test added. Carry-over: T14 fg.service.ts (17 errors, 4 import/export tests), T11 prodev.role.utils cast, T10 recipe-bom.shared.test.ts:205 |
| build | T20–T22 | claude:sonnet | 0942b7d90 → a7982e99f | worker: `test:logic src/test/forecast`, `test:ui src/test/forecast`, conventions, arch | 0 | logic 864 pass, ui 800 pass; RED per group recorded; visual evidence deferred to QA (API red); deviation: python string replace for bulk test renames. Findings: item option lacked stored percentages (design gap, contract fix 1), report labels KODE/NAMA FG (contract fix 1), ui.md `category_slugs` → `category_slug` (doc fixed) |
| contract-fix 1 | – | claude:sonnet | 0942b7d90 → 1b7d61ba3 | `bun run --cwd packages/shared gate`; `bun run check:parity` | 0 | item option stored percentages (design gap found by FE T22) and report labels SKU/NAMA; 3109 pass |
