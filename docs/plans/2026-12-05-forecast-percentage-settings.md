# Plan: Forecast PERCENTAGE settings per Top 6 scope

Date: 2026-12-05 · Branch: `feature/forecast-percentage-settings` (flow §2.0) · Tier: Full
Modules: [forecast / percentage-settings](../modules/forecast/percentage-settings/README.md)

## Change brief

One global `% Safety Gudang` with a fixed Sales M−1 base becomes three settings per scope: Top 6
(the forecast groups of rank 1–6) and Lainnya. Each scope has % Safety Gudang, a sales window
(average of the months with sales), and the application months of Toko + Gudang (default 6 and 3).
Every reader of the addition (Forecast FG list, detail, sort, reports, the BOM projection, Recipe
BOM, materials, Forecast RM, Recommendation) resolves the same scope from one safety context per
request. The PERCENTAGE settings card is rebuilt as layout D with new copy.

- Requirements: [README → Business rules BR1–BR14, Acceptance criteria AC1–AC29, Abuse cases](../modules/forecast/percentage-settings/README.md).
- Design: [ui.md](../modules/forecast/percentage-settings/ui.md), [api.md](../modules/forecast/percentage-settings/api.md) (Contract phases), [data.md](../modules/forecast/percentage-settings/data.md) (Migrations, Rollout note), [flow.md](../modules/forecast/percentage-settings/flow.md) (safety context, effective classification, budget).
- DESIGN review: closed APPROVED at r5 (`docs/reviews/2026-12-05-forecast-percentage-settings-design-r1.md` … `-r5.md`).
- Contract phases (api.md): T4 is the additive lock (migration 1); T19 is the contract final (migration 2) after both tracks merge; T21 and T24 remove the old field from the BE and FE paths. api.md describes phase 3 as one ARC task; team-mode path ownership (`docs/team.md` → Path ownership) splits it into T19, T21, and T24, and T27 updates api.md to match.
- Golden fixtures: no task changes `apps/api/src/test/golden/` (T13, ADR 0019); the BOM context is a new last parameter, so the golden runner call stays as it is (N5).
- Non-goals: the Toko formula, FC Safety, the per-FG `% Safety` label, the Others tab, MODEL rules, the staging back-merge (later, together with #752).

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (contract final) → BE / FE (old field removal) → ARC
(records) → QA. One holder (Mikael Aditya N) holds every position; the orchestrator session runs
each group through the roster executors and records each hand-off in the ledger.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael Aditya N | T1–T3 | Ready stop passed (2026-12-05); SA self-review copied as the `self-review SA` row | ARC (Mikael Aditya N) |
| ARC | Mikael Aditya N | T4–T6, T19–T20, T27–T28 | Start bundle approved, `self-review ARC` row, contract SHA with the shared gate and both app type checks green. Contract final SHA after the track merges. Records: module docs `implemented`, PRD row `qa`, Postman | BE, FE; after T20: BE, then FE after T23; after T28: QA |
| BE | Mikael Aditya N | T7–T13, T21–T23 | `be` tasks in the ledger, affected tests and API type check green, security self-review, track merged into the branch; T21 removes the old field | ARC (Mikael Aditya N); after T23: FE (Mikael Aditya N) for T24 |
| FE | Mikael Aditya N | T14–T18, T24–T26 | `fe` tasks in the ledger, logic and UI tests and web type check green, security self-review, Elements check, track merged; T24 removes the fallback | ARC (Mikael Aditya N) |
| QA | Mikael Aditya N | T29–T32 | CODE branch review `APPROVED`, QA report PASS, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2. It is not a task.

## Tasks

API tests run with `bun run --cwd apps/api test <path>` against the track test database; web
`.test.ts` and `use.*.test.tsx` files run with `test:logic`, other `.test.tsx` files with `test:ui`.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/forecast/percentage-settings/README.md`, `docs/modules/forecast/percentage-settings/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-12-05 (commit `a4f57c60f`); design closed at `2af070600` | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR1–BR14 has an AC; AC2, AC3, AC27 cover empty months, exact ties, and MODEL inside n; every `ui.md` element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Ledger hand-off: commit `2af070600`, next ARC (Mikael Aditya N) | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_forecast_warehouse_safety_scopes/migration.sql`, `packages/shared/src/forecast/settings/settings.schema.ts`, `packages/shared/src/forecast/settings/settings.schema.test.ts`, `packages/shared/src/forecast/settings/history.schema.ts` | `backend-database`, `backend-module` | D01, D13, H01, H06, H07 | One contract-lock commit (L111), see N1. Two phases (`orchestrator` O4): schema edit → the main session writes the SQL with `migrate diff` → SQL reviewed (no `DROP`). Then from `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration`. Then `cd packages/shared && bun test src/forecast/settings` (scope schema, defaults, optional fields fail first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` green (additive, L247) | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, `references/plan-checks.md` greps, every endpoint has a consumer | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Ledger hand-off: contract SHA, next BE and FE (Mikael Aditya N) | T4, T5 |
| T7 | be | BE | service | `apps/api/src/lib/planning/forecast.formula.utils.ts`, `apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts` (one transitional call, see N2), `apps/api/src/test/forecast/forecast.mapper.test.ts` | `backend-dev-flow`, `backend-testing` | A08, A09, BR4 | `bun run --cwd apps/api test src/test/forecast/forecast.mapper.test.ts` (fails first: `warehouseSafetyStock(sum, count, p)` and `positiveSalesWindow` give AC1 300, AC2 150 and 0, AC3 242, 40, 10; the old mapper call passes `(sales, sales > 0 ? 1 : 0, p)` and keeps today's values); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` green | T6 |
| T8 | be | BE | service | `apps/api/src/modules/application/forecast/internal/forecast.safety-scope.shared.ts` (new), `internal/forecast.mapper.utils.ts`, `internal/forecast.outlet-safety-stock.shared.ts`, `internal/forecast.read.shared.ts` (list, detail, reports), `apps/api/src/test/forecast/forecast.mapper.test.ts`, `apps/api/src/test/forecast/forecast.safety-addition.test.ts`, `apps/api/src/test/forecast/forecast.routes.test.ts`, `apps/api/src/test/outlet/safety-stock/safety-stock.service.test.ts` | `backend-database`, `backend-testing` | D09, A08, BR1, BR5–BR7, BR12, BR13 | `bun run --cwd apps/api test src/test/forecast/forecast.mapper.test.ts src/test/forecast/forecast.safety-addition.test.ts src/test/forecast/forecast.routes.test.ts src/test/outlet/safety-stock/safety-stock.service.test.ts` (fail first: AC1 through `getForecast` with Top 6 N 3, AC3 January with N 3 reads October–December (extends the January test, `forecast.safety-addition.test.ts:185-218`), AC4, AC5, AC6, AC7, AC9, AC11 Others and MODEL, AC16, AC17 list and detail both directions, AC18 values, AC19, AC26, AC27); `GET /forecast/:fg_slug` shows the same monthly gross and final as the list (AC24 detail clause); typecheck as T7 green with the transitional forms of N2 and N3. See N2, N3, N4 | T7 |
| T9 | be | BE | service | `apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts` (Need Produce sort), `apps/api/src/modules/application/forecast/forecast.service.ts` (reports, only if the context threads through), `apps/api/src/test/forecast/forecast.safety-addition.test.ts`, `apps/api/src/test/reports/forecast-reports.service.test.ts` | `backend-database`, `print-report`, `export-csv`, `backend-testing` | D09, BR9, BR13 | `bun run --cwd apps/api test src/test/forecast/forecast.safety-addition.test.ts src/test/reports/forecast-reports.service.test.ts` (fail first: AC10, AC17 sort, AC18 sort 500, AC29 three cases, AC24 PURE and DISPLAY on `POST /forecast/report/csv`, `POST /forecast/report/print`, and `GET /forecast/export` with `export_columns`, and `GET /forecast/export` without `export_columns` gives monthly rows; a report with W 6 and `sales_history_months` 3 still returns 3 history months); T9 removes the `resolveFgSafetyAddition` import from `forecast.read.shared.ts`; typecheck as T7. See N4 | T8 |
| T10 | be | BE | service | `apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts`, `internal/forecast.outlet-safety-stock.shared.ts`, `apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts`, `rm/internal/rm-forecast.read.shared.ts`, `rm/internal/rm-planning.scope.shared.ts`, `rm/internal/rm-planning.source.shared.ts`, `rm/anchor-group/anchor-group.service.ts`, `apps/api/src/test/forecast/forecast.safety-addition.test.ts`, `apps/api/src/test/forecast/recipe/recipe-bom.shared.test.ts`, `apps/api/src/test/forecast/recipe/recipe-bom.paired-gross.test.ts`, `apps/api/src/test/forecast/rm/rm-planning.read.test.ts`, `apps/api/src/test/forecast/rm/rm-planning.paired-stock.test.ts`, `apps/api/src/test/forecast/rm/rm-planning.paired-stock.report.test.ts`, `apps/api/src/test/forecast/rm/anchor-group/anchor-group.read.test.ts`, `apps/api/src/test/forecast/forecast.mapper.test.ts`, `apps/api/src/test/outlet/safety-stock/safety-stock.service.test.ts` | `backend-database`, `backend-testing` | D09, S22, T13, BR8, BR13 | `bun run --cwd apps/api test src/test/forecast/recipe src/test/forecast/rm src/test/forecast/forecast.safety-addition.test.ts src/test/forecast/forecast.mapper.test.ts src/test/outlet/safety-stock/safety-stock.service.test.ts src/test/golden/rm-model-safety.golden.test.ts` (fail first: AC8 projection 780, 1,280, 1,280, 1,000, RM need 1,560, 2,560, 2,560, 2,000, paired gross; AC11 anchor and `RM_ENGINE`; AC17 BOM both directions; AC23 145; one settings read per Forecast RM list and detail request, see N5; the golden runner passes unchanged); `git diff --exit-code <fork sha> -- apps/api/src/test/golden` (no golden change, T13); `rg -n -e "resolveFgSafetyAddition" -e "resolveSafetyAddition" apps/api/src` finds nothing and `loadForecastOutletSafetyStock` takes the service level as a required argument (N2, N3); typecheck as T7 | T9 |
| T11 | be | BE | endpoint | `apps/api/src/modules/application/forecast/settings/settings.service.ts`, `apps/api/src/test/forecast/settings/settings.routes.test.ts`, `apps/api/src/test/forecast/settings/settings.service.test.ts`, `apps/api/src/test/migration/forecast-warehouse-safety-scopes.test.ts` (new) | `backend-endpoint`, `backend-auth`, `backend-database`, `backend-testing` | D14, T07, S01, S02, H02, BR3, BR10, BR14 | `bun run --cwd apps/api test src/test/forecast/settings/settings.routes.test.ts src/test/forecast/settings/settings.service.test.ts` (fail first: AC12 422, 401, 403, changed payload; AC20 parallel chain in API order; AC21 no-op; AC22 horizon keeps scopes; AC28 empty table; AB1, AB2, AB4; a phase-2 body without `warehouse_safety` keeps the stored values); `bun run --cwd apps/api test:migration` (AC13 backfill p 20 → both scopes; six CHECK names); typecheck as T7. See N6 | T6 |
| T12 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` green; security evidence file; ledger row `self-review BE` | T10, T11 |
| T13 | be | BE | hand-off | – | none (hand-off) | – | Track `feature/forecast-percentage-settings-be` CODE review (agy gemini) APPROVED, merged with `git merge --no-ff`; next ARC (Mikael Aditya N). BE stops | T12 |
| T14 | fe | FE | api-client | `apps/web/src/features/forecast/settings/settings-form-values.ts` (new; `settingValues` moves here from `components/global-settings-panel.tsx`), `apps/web/src/test/forecast/settings/settings-form-values.test.ts` (new), `apps/web/src/test/forecast/settings/settings.service.test.ts`, `apps/web/src/test/forecast/settings/use.settings.test.tsx` | `frontend-api-client`, `frontend-forms`, `frontend-testing` | FA02, FF01, FT02 | `bun run --cwd apps/web test:logic src/test/forecast/settings` (fail first: a response with `warehouse_safety` maps to the form; a lock-window response without it takes the old percentage for both scopes and the window and months from `WAREHOUSE_SAFETY_DEFAULTS`; the PUT body carries `warehouse_safety`; horizon PUT refreshes the cache with it); `bun run --cwd apps/web typecheck` | T6 |
| T15 | fe | FE | ui | `apps/web/src/features/forecast/settings/components/operational-settings-section.tsx`, `components/percentage-settings-card.tsx` (new), `components/warehouse-safety-table.tsx` (new), `components/global-settings-panel.tsx`, `apps/web/src/test/forecast/settings/components/percentage-settings-card.test.tsx` (new), `apps/web/src/test/forecast/settings/components/global-settings-panel.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-forms`, `frontend-testing` | DS-O03, DS-C09 (recorded exception), DS-N01, BR11 | `bun run --cwd apps/web test:ui src/test/forecast/settings/components` (`global-settings-panel.tsx` imports `settingValues` from T14 and its `useForm` defaults replace `warehouse_safety_stock_percentage: 0` at `:144` with `warehouse_safety: WAREHOUSE_SAFETY_DEFAULTS`; fail first: AC14 steps, table, month bar M1–M3 for n 3; MODEL hides the table and keeps the values in the PUT body; without `forecast:settings` plain text, no select; copy of `ui.md` → Copy; example 1.000 × p); `bun run --cwd apps/web typecheck`; each component ≤ 400 lines | T14 |
| T16 | fe | FE | ui | `apps/web/src/features/forecast/settings/components/history-snapshot-diff.tsx`, `apps/web/src/features/forecast/components/forecast-month-cell.tsx`, `apps/web/src/test/forecast/settings/components/history-snapshot-diff.test.tsx`, `apps/web/src/test/forecast/components/forecast-components.test.tsx`, `apps/web/src/test/forecast/components/columns.test.tsx` | `frontend-ui`, `frontend-testing` | DS-C09, BR12, BR14 | `bun run --cwd apps/web test:ui src/test/forecast/settings/components/history-snapshot-diff.test.tsx src/test/forecast/components` (fail first: AC25 new and legacy rows; AC15 notes under M1–M3 only; tooltip says "rata-rata Sales", no "Sales M−1", no "nilai M1"); `bun run --cwd apps/web typecheck` | T14 |
| T17 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; `bun run check:parity`; security evidence file; each `ui.md` Elements row and permission matrix line checked against the components (L230); `visual: /forecast/settings` PERCENTAGE card with and without `forecast:settings`; ledger row `self-review FE` | T15, T16 |
| T18 | fe | FE | hand-off | – | none (hand-off) | – | Track `feature/forecast-percentage-settings-fe` CODE review (agy gemini) APPROVED, merged with `git merge --no-ff`; next ARC (Mikael Aditya N). FE stops | T17 |
| T19 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_forecast_drop_global_warehouse_safety/migration.sql`, `packages/shared/src/forecast/settings/settings.schema.ts`, `packages/shared/src/forecast/settings/settings.schema.test.ts` | `backend-database`, `backend-module` | D01, H02, H06, L246 | Runs on the branch after T13 and T18. Migration 2 in the same two phases (drop the old CHECK and column only). Then from `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same with `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration`. Then `cd packages/shared && bun test src/forecast/settings` (fail first: request without `warehouse_safety` rejected; old field gone; response requires `warehouse_safety`); `bun run --cwd packages/shared gate`; `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` with errors only in the callers that T21 and T24 fix (N7, plan-checks L115) | T13, T18 |
| T20 | contract | ARC | hand-off | – | none (hand-off) | – | Ledger hand-off: contract final SHA and the type errors per caller, next BE (Mikael Aditya N) for T21; FE starts T24 after T23 (one writer per checkout) | T19 |
| T21 | be | BE | endpoint | `apps/api/src/modules/application/forecast/settings/settings.service.ts`, `apps/api/src/test/forecast/settings/settings.routes.test.ts`, `apps/api/src/test/forecast/settings/settings.service.test.ts`, `apps/api/src/test/forecast/forecast.service.test.ts`, `apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts`, the old-field fixtures of N7, `apps/api/src/test/migration/forecast-warehouse-safety-scopes.test.ts` | `backend-endpoint`, `backend-testing` | H02, AB3 | On the branch with the contract databases. `bun run --cwd apps/api test src/test/forecast src/test/reports/forecast-reports.service.test.ts` (fails first: AB3 422 for a body without `warehouse_safety`); `bun run --cwd apps/api test:migration` (column gone); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` green | T20 |
| T22 | be | BE | self-review | – | `backend-security-review` | – | Ledger row `self-review BE` (final): T21 tests and API type check green; security evidence updated | T21 |
| T23 | be | BE | hand-off | – | none (hand-off) | – | Commit on the branch; next FE (Mikael Aditya N) for T24. BE stops | T22 |
| T24 | fe | FE | api-client | `apps/web/src/features/forecast/settings/settings-form-values.ts`, `apps/web/src/test/forecast/settings/settings-form-values.test.ts`, `apps/web/src/test/forecast/settings/settings.service.test.ts`, `apps/web/src/test/forecast/settings/use.settings.test.tsx`, `apps/web/src/test/forecast/settings/components/global-settings-panel.test.tsx`, `apps/web/src/test/inventory/fg/use.fg-ungrouped-label.test.tsx` | `frontend-api-client`, `frontend-testing` | FA02, L246 | On the branch, after T23 (one writer per checkout). `bun run --cwd apps/web test:logic src/test/forecast/settings src/test/inventory/fg/use.fg-ungrouped-label.test.tsx`; `bun run --cwd apps/web test:ui src/test/forecast/settings/components`; `bun run --cwd apps/web typecheck` green (fallback removed) | T23 |
| T25 | fe | FE | self-review | – | `frontend-security-review` | – | Ledger row `self-review FE` (final): T24 tests and web type check green; security evidence updated | T24 |
| T26 | fe | FE | hand-off | – | none (hand-off) | – | Commit on the branch; next ARC (Mikael Aditya N) for records. FE stops | T25 |
| T27 | docs | ARC | docs | `docs/modules/forecast/percentage-settings/`, `docs/modules/forecast/fg-safety-stock/README.md` (BR24 note: months limited by BR6 of percentage-settings), `docs/modules/forecast/README.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | `bun run check:parity --strict` on the branch after T21 and T24; links resolve; status `implemented`; PRD row `qa` with `Next: QA`; Postman settings PUT body has `warehouse_safety`; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review; `api.md` → Contract phases states the team-mode split of phase 3 (T19 ARC, T21 BE, T24 FE) | T23, T26 |
| T28 | docs | ARC | hand-off | – | none (hand-off) | – | Ledger hand-off: records commit, next QA (Mikael Aditya N). ARC stops | T27 |
| T29 | qa | QA | black box | `docs/qa/2026-12-05-forecast-percentage-settings.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC1–AC29 with negative, boundary (n 1, n 12, window shorter than n, empty months, exact tie), and permission cases; every row PASS | T28 |
| T30 | qa | QA | white box | `docs/qa/2026-12-05-forecast-percentage-settings.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR14 with `path:line` and its test; security evidence PASS; CODE branch review (agy gemini, slices) `APPROVED` | T28 |
| T31 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR a WB row, every finding a status; QA final review round `APPROVED` | T29, T30 |
| T32 | qa | QA | hand-off | `docs/qa/2026-12-05-forecast-percentage-settings.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`, end stop to the user. QA stops | T31 |

T4 is the contract lock: one task and one commit (L111). T19 is the contract final; it removes the
old field only after both tracks merge (L246).

Notes (only decisions a skill template cannot show):

- N1 (T4): today `RequestForecastSettingSchema` has `warehouse_safety_stock_percentage` optional with default 0
  (`packages/shared/src/forecast/settings/settings.schema.ts:30`) and the response requires it (`:69`).
  T4 keeps both exactly, adds `WarehouseSafetyScopeSchema`, `WarehouseSafetySchema`, `WAREHOUSE_SAFETY_DEFAULTS`
  (`{ top6: { percentage: 0, sales_window_months: 1, application_months: 6 }, others: { …, application_months: 3 } }`),
  and `warehouse_safety` as optional in the request and the response; `history.schema.ts` gets
  `warehouse_safety` optional. Migration 1 follows data.md → Migration 1 (add, fill from the old column, six CHECKs
  with the names of data.md).
- N2 (T7–T10, transitional forms): today `warehouseSafetyStock(salesPreviousMonth, percentage)` (`apps/api/src/lib/planning/forecast.formula.utils.ts:39-45`)
  has one caller (`internal/forecast.mapper.utils.ts:64`), and `resolveFgSafetyAddition` takes `(scope, fgCode, salesPreviousMonth,
  outletSafetyStock, warehousePercentage)` (`:68-82`) with callers in the list (`internal/forecast.read.shared.ts:500`), the detail (`:597`),
  the sort (`:265`), and the BOM projection (`recipe/recipe-bom.shared.ts:172`). `buildForecastResponse` adds at every PERCENTAGE index (`:123`).
  Every task commit must type-check, so: T7 changes `warehouseSafetyStock` to `(sum, count, p)` and updates its one caller to
  `(sales, sales > 0 ? 1 : 0, p)`. T8 adds `resolveScopedSafetyAddition` (scope settings, sum and count, Toko, `applicationMonths`) for the
  list and the detail, and `buildForecastResponse` adds at index i only when `i < applicationMonths`; the old `resolveFgSafetyAddition`
  stays for the sort and the BOM and returns `applicationMonths: Infinity` (today's behavior). T9 moves the sort, T10 moves the BOM and
  deletes `resolveFgSafetyAddition` and `resolveSafetyAddition`, and moves their remaining test calls (`src/test/forecast/forecast.mapper.test.ts:5`, `:205-206`, `:271`, `:342`) to the scoped resolver. T8 updates `src/test/outlet/safety-stock/safety-stock.service.test.ts:222-227` to pass the service level, so no test depends on the optional form when T10 makes it required.
- N3 (T8, T10): `loadForecastGroupRanks` moves from `internal/forecast.read.shared.ts:62-79` into
  `internal/forecast.safety-scope.shared.ts` without a rule change. `loadForecastOutletSafetyStock`
  (`internal/forecast.outlet-safety-stock.shared.ts:16-23`) takes the service level as an optional argument in T8 (absent → its own settings read, as today) and as a required argument in T10, after its last callers move; its callers are
  `forecast.read.shared.ts:339`, `:588`, `recipe-bom.shared.ts:138`, `rm/internal/rm-forecast.read.shared.ts:410`,
  and `apps/api/src/test/outlet/safety-stock/safety-stock.service.test.ts:222-227`.
- N4 (T8, T9): T8 reads `is_others` with a local select `{ ...FG_SELECT, is_others: true }` in the list and the detail, so `SelectedFG` and its literal test fixtures (`src/test/forecast/forecast.run.shared.test.ts:75`, `:128`) do not change. Today the sort candidate SQL selects no group id and passes the current `is_others`
  (`internal/forecast.read.shared.ts:249-265`). T9 adds `f.status`, `f.is_others_snapshot`, and
  `LEFT JOIN finish_good_forecast_params` for the live `forecast_group_id`, and loads W issuance months per batch.
- N5 (T10): today `loadBomSafetyMode` reads the settings row per BOM call (`recipe/recipe-bom.shared.ts:46-55`, `:103`)
  and the Forecast RM read rereads settings per batch (`rm/internal/rm-forecast.read.shared.ts:332`, `:413`,
  `:430-433`). T10 keeps the optional `outletSafetyStock?` argument of `loadBomProjection` (`:93`) in place and adds an
  optional `safetyContext?` as the last parameter; a given context wins over the map. The golden runner
  (`apps/api/src/test/golden/rm-model-safety.golden.test.ts:94`) and `forecast.safety-addition.test.ts:507` keep their calls.
  T10 loads one context at the top of the Forecast RM list read (`rm/internal/rm-forecast.read.shared.ts:332`, `:413`, `:430-433`),
  the Forecast RM detail read (`getForecastRmDetail`, `:614-617`, `:722`), and the anchor preview (`rm/anchor-group/anchor-group.service.ts:171-186`).
  Callers of `loadBomProjection`: `recipe/recipe.service.ts`, `recipe/materials/materials.service.ts`, `rm/internal/rm-planning.source.shared.ts`,
  `rm/anchor-group/anchor-group.service.ts`, `apps/api/src/test/forecast/forecast.safety-addition.test.ts`, the recipe and RM tests in T10, and the golden runner.
- N6 (T11): today the write upserts the row and updates it in a transaction without a lock
  (`settings/settings.service.ts:151-160`, `:203-205`), and the history list orders by `created_at DESC, id DESC`
  (`:1358`). T11 inserts the singleton with `id` and `updated_at`, locks it with `SELECT … FOR UPDATE`, and orders the
  history by `id DESC` (data.md → Invariants).
- N7 (T21): API test fixtures that set the old field today: `src/test/forecast/recipe/recipe-bom.shared.test.ts`,
  `recipe/recipe-bom.paired-gross.test.ts`, `rm/rm-planning.read.test.ts`, `rm/rm-planning.paired-stock.test.ts`,
  `rm/rm-planning.paired-stock.report.test.ts`, `rm/anchor-group/anchor-group.read.test.ts`, `forecast.routes.test.ts`,
  `forecast.safety-addition.test.ts`, `settings/settings.routes.test.ts`, `src/test/reports/forecast-reports.service.test.ts`.
  T8–T11 move them to the scope columns first; T21 removes what remains. T21 also fixes every caller that omits `warehouse_safety`
  once T19 makes it required: `updateGlobalSettings` calls in `src/test/forecast/forecast.service.test.ts:2187-2188`,
  `src/test/forecast/rm/rm-forecast.read.shared.test.ts:1147-1149`, `src/test/forecast/settings/settings.service.test.ts:136-334`, and the
  `PUT /forecast/settings` bodies in `src/test/forecast/settings/settings.routes.test.ts` (`:186`, `:272-283`, `:371-376`, `:418-465`, `:861`).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC holder (executor `claude:sonnet`) | `feature/forecast-percentage-settings` (this worktree); T19 after the track merges | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/forecast/settings/` | `apps/web/`, `apps/api/src/` |
| be | BE holder (executor `claude:sonnet`) | `feature/forecast-percentage-settings-be` in `../Forecast-Big-6-be`; T21 on the branch with the contract databases | `apps/api/src/lib/planning/forecast.formula.utils.ts`, `apps/api/src/modules/application/forecast/`, `apps/api/src/test/forecast/`, `apps/api/src/test/reports/forecast-reports.service.test.ts`, `apps/api/src/test/outlet/safety-stock/safety-stock.service.test.ts`, `apps/api/src/test/migration/forecast-warehouse-safety-scopes.test.ts` | `apps/web/`, `packages/`, `apps/api/prisma/`, `apps/api/src/test/golden/` |
| fe | FE holder (executor `claude:opus`) | `feature/forecast-percentage-settings-fe` in `../Forecast-Big-6-fe`; T24 on the branch after T23 | `apps/web/src/features/forecast/`, `apps/web/src/test/forecast/`, `apps/web/src/test/inventory/fg/use.fg-ungrouped-label.test.tsx` | `apps/api/`, `packages/` |
| docs | ARC (orchestrator session) | the branch, after T23 and T26 | `docs/modules/forecast/`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, this plan's ledger | `apps/*/src/`, `packages/` |
| qa | QA holder (new session) | the branch, after the records commit | `docs/qa/2026-12-05-forecast-percentage-settings.md`, its review records in `docs/reviews/`, this plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; user, 2026-12-05, start bundle)
- Transport: `orca` (Orca chat session, `orca-provider-exec`)
- Orchestrator: `claude:claude-opus-5-5` (this session: planning, specs, verification, gates)
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6.2-sol` effort high for DESIGN r1–r4; `agy:gemini-4-neon-high` for DESIGN r5 and PLAN (user, 2026-12-05: Codex weekly limit on both accounts until 2026-12-11 15:54 WIB)
- Main executor (contract): `claude:sonnet` (ARC holder)
- Parallel executors: `be = claude:sonnet` (BE holder; user first chose haiku, changed after the warning); `fe = claude:opus` (FE holder; user, 2026-12-05, replaces `codex:gpt-6.1-terra` because of the Codex limit)
- Code reviewer: `agy:gemini-4-neon-high` for the `be` and `fe` tracks and the CODE branch review, in parallel slices of at most 5 files (user, 2026-12-05); every executor is family anthropic
- Fallback code reviewer: none available until the Codex limit resets; a second AGY failure in one round stops the pipeline
- Review cap: 5 rounds per stage (Full)
- Finish: `push + draft PR + CI check`, PR base `main`; the staging back-merge runs later together with #752 (user, 2026-12-05)
- GitHub tracking: `yes`
- Team mode: `team`
- Positions: `SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=Mikael Aditya N; FE=Mikael Aditya N; QA=Mikael Aditya N`
- QA report: `docs/qa/2026-12-05-forecast-percentage-settings.md` (black box AC1–AC29, white box BR1–BR14)
- Contract SHA: `58b405f5e`
- Contract final SHA: `da4ffabac`
- Fork SHA (track worktrees start here): `8bf6b5621` (hand-off commit after contract `58b405f5e`; track worktrees `../Forecast-Big-6-be`, `../Forecast-Big-6-fe`)
- Base commit: `c07a0f9e4`
- Environment per track: feature worktree (contract, T19–T24 on the branch, O7 baseline): dev `flamboyan_fps`, test `flamboyan_fps_test`, test Redis 6380 index 8. be: dev `flamboyan_fps_be`, test `flamboyan_fps_be_test`, test Redis 6380 index 9. fe: Vitest only, no database or Redis. Indexes 8 and 9 had `dbsize` 0 (2026-12-05); all four databases migrated to `main`

## GitHub

Filled by `github-tracking` after the approval.

- Milestone: #65
- Issues: contract #754, be #755, fe #756, docs #757, qa #758
- Branch cleanup: ask after merge (repo setting off, `POLICY.md`); a `keep` choice is a ledger `cleanup` row

## Discovery

Discovery lives in the module README (`docs/modules/forecast/percentage-settings/README.md`).

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-opus-5-5 | `a4f57c60f` → `2af070600` | manual checklist | 0 | 14 BR, 29 AC; AC2 empty months, AC3 exact ties, AC27 MODEL inside n, AC17 both reclassification directions; every `ui.md` element names its endpoint and field |
| O0 roster | – | claude:claude-opus-5-5 | `1e34df32b` | AskUserQuestion | 0 | Orca 1.4.290; claude 2.1.332, codex 0.172.0, agy 1.5.24, opencode 2.4.2; roster as Execution Context (FE and reviewers changed after the Codex limit) |
| O3 probe | – | codex:gpt-6.2-sol high (Orca reviewer) | – | reviewer probe | 0 | pass: `worker_done`, SHA match, clean worktree |
| review DESIGN r1 | r1 | codex:gpt-6.2-sol (high) | `c53be189a` | Orca worker review | 0 | REVISE 2 high, 10 medium, 3 low (`docs/reviews/2026-12-05-forecast-percentage-settings-design-r1.md`) |
| review DESIGN r2 | r2 | codex:gpt-6.2-sol (high), 3 slices | `dbee46834` | Orca worker review | 0 | REVISE 1/13/8 (`…-design-r2.md`) |
| review DESIGN r3 | r3 | codex:gpt-6.2-sol (high), 3 slices | `74f393cdf` | Orca worker review | 0 | REVISE 0/10/6 (`…-design-r3.md`) |
| review DESIGN r4 | r4 | codex:gpt-6.2-sol (high), 3 slices | `d79c11575` | Orca worker review | 0 | REVISE 0/4/4; slice B APPROVED; two slices retried after the Codex usage limit (`…-design-r4.md`) |
| O3 probe | – | agy:gemini-4-neon-high (Orca reviewer) | – | reviewer probe | 0 | pass: `worker_done`, SHA match, clean worktree |
| review DESIGN r5 | r5 | agy:gemini-4-neon-high, 2 slices | `e46ec7148` | Orca worker review | 0 | APPROVED, 0 findings (`…-design-r5.md`) |
| self-review ARC | – | claude:claude-opus-5-5 | `dbf51caaa` → plan commit | plan checklist + `references/plan-checks.md` greps | 0 | Every task has Owner, skill, rules, Verification; AC1–AC29 and BR1–BR14 map to T4, T7–T11, T14–T16, T19, T21, T24; callers of `loadBomProjection`, `loadForecastOutletSafetyStock`, `warehouseSafetyStock`, and old-field fixtures listed (N3, N5, N7); constraint-name test uses `toContain` (no exact list); no two tracks share a path |
| review PLAN r1 | r1 | agy:gemini-4-neon-high, 2 slices | `bfcc5e44a` | Orca worker review | 0 | REVISE 5/5/5 (`docs/reviews/2026-12-05-forecast-percentage-settings-plan-r1.md`) |
| review PLAN r2 | r2 | agy:gemini-4-neon-high, 2 slices | `cb29b98d4` | Orca worker review | 0 | REVISE 2/2/0 (`…-plan-r2.md`) |
| review PLAN r3 | r3 | agy:gemini-4-neon-high, 2 slices | `e721813bd` | Orca worker review | 0 | APPROVED, 0 findings (`…-plan-r3.md`) |
| O3 probe | – | claude:sonnet (Orca 1.4.290, claude 2.1.332) | – | worker smoke probe | 0 | pass: file, `bun --version` 1.4.5, `git status`, `pg_isready`, `redis-cli ping`, two commits, `worker_done` (`docs/testing/agent-transport-probes.md`) |
| O3 probe | – | claude:opus (Orca 1.4.290, claude 2.1.332) | – | worker smoke probe | 0 | pass: same checks, two commits, `worker_done` |
| contract | T4 phase A | claude:sonnet (Orca ctx_c7e4f6d4ce35) | `c07a0f9e4` → working tree | `bunx prisma validate` | 0 | six columns in `ForecastSetting`; old column kept |
| migrate diff | T4 | claude:claude-opus-5-5 (orchestrator) | – | `env DATABASE_URL=<flamboyan_fps> bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` | 0 | SQL written; three unintended `DROP INDEX` (partial indexes outside the schema) removed in phase B |
| contract | T4 | claude:sonnet (Orca ctx_55328d55d99d) | `f8508c186` → `58b405f5e` | migrate deploy dev and test, migrate status, prisma generate, `bun run test:migration`, `bun test src/forecast/settings` (RED→GREEN), shared gate, `bun run check:parity`, turbo typecheck api+web | 0 | test:migration 486 pass; shared 103 pass (RED: `WAREHOUSE_SAFETY_DEFAULTS` missing); shared gate 2305 pass; parity 0 errors; typecheck green. Orchestrator rerun: shared 103 pass; migration checksum `be2dff47…` equals the file on `flamboyan_fps` and `flamboyan_fps_test` |
| hand-off ARC | T6 | claude:claude-opus-5-5 | `58b405f5e` | – | 0 | Contract SHA `58b405f5e`; next BE and FE (Mikael Aditya N) |
| be | T7 | claude:sonnet (Orca ctx_1f0136cc6052) | `8bf6b5621` → `2ef85bee5` | `bun run --cwd apps/api test src/test/forecast/forecast.mapper.test.ts`; API typecheck | 0 | RED import error (`positiveSalesWindow` missing) → GREEN 34 pass; AC1 300, AC2 150/0, AC3 242/40/10 on the pure helpers; orchestrator rerun 34 pass |
| be | T8 | claude:sonnet (Orca ctx_f65a44a50b05) | `2ef85bee5` → `e8f2aafe0` | `bun run --cwd apps/api test` mapper, safety-addition, routes, outlet safety-stock; API typecheck; API gate | 0 | 205 pass (orchestrator rerun 205 pass); AC1, AC3, AC4–AC7, AC9, AC17 list/detail both directions, AC18, AC19, AC26, AC27, report history window; `reports/forecast-reports.service.test.ts:303` red until T9 (pins the old column; T9 owns it) |
| fe | T14–T17 | claude:opus (Orca ctx_59c279eb4d36) | `8bf6b5621` → `8a714315f` | `test:logic src/test/forecast/settings`, `test:ui src/test/forecast`, web gate, `bun run check:parity`, verify-greps `--include-ui` | 0 | commits `3b2c191ce` T14, `7d9ed2865` T15, `082ddb78c` T16, `8a714315f` T17 security PASS (`docs/reviews/2026-12-05-forecast-percentage-settings-fe-security.md`); RED→GREEN per group; web gate 4299 tests; settings service and hook tests are characterization tests (pass-through, no red step) |
| ui copy | – | claude:claude-opus-5-5 (SA) | `d464b0ea1`, `00f4dcfb7` | – | 0 | `ui.md` → Copy: legend, Total Forecast, Total Demand, Safety Stock FC hint under application months (gap found at T17) |
| fe fix | copy | claude:opus (Orca ctx_cca47328dd07) | `8a714315f` → `69df34ae0` | `test:logic` hints, `test:ui src/test/forecast/components`, web gate, verify-greps | 0 | RED 5 fail → GREEN 147/147; gate 4299 tests |
| be | T9 | claude:sonnet (Orca ctx_2398d00f9977) | `e8f2aafe0` → `971fd7432` | `bun run --cwd apps/api test` safety-addition and forecast-reports; API typecheck; neighbor routes and mapper | 0 | 58 pass (orchestrator rerun 58 pass); RED 7 sort tests; AC10, AC17 sort (reverse proven by mutation), AC18 sort, AC24 all report forms, AC29 three cases, D09 same query count for 1 and 8 FG; sort uses `LEFT JOIN finish_good_forecast_params` and `effectiveIsOthers` |
| review CODE fe r1 | r1 | agy:gemini-4-neon-high, 4 slices | `69df34ae0` | Orca worker review | 0 | APPROVED; 2 low (A1, C1) go into T24 (`docs/reviews/2026-12-05-forecast-percentage-settings-code-fe-r1.md`) |
| be | T10 | claude:sonnet (Orca ctx_aa7f2bcf00f4) | `971fd7432` → `ecf4cec1b` | T10 test set; API typecheck; API gate; wider `test src/test/forecast src/test/reports src/test/outlet src/test/golden` | 0 | 2363 pass; RED 17 fail; AC8 BOM, materials, RM list and detail, paired gross; AC17 BOM both directions; AC23 145; one settings read per RM list, sorted list, and detail (was 4); golden dir unchanged vs `8bf6b5621`; no transitional resolver left. Orchestrator rerun: recipe, rm-planning.read, golden 294 pass |
| be | T11 | claude:sonnet (Orca ctx_9265c58b926e) | `ecf4cec1b` → `f1e34eda7` | settings routes and service tests; `bun run --cwd apps/api test:migration`; API typecheck; `check:conventions` | 0 | RED 12 fail → GREEN 108 pass (orchestrator rerun 108 pass); migration 493 pass (7 new: AC13 backfill, six CHECK names); mutation without `FOR UPDATE` fails AC20; AC12 422/401/403, AB1, AC21 are regression guards (passed before the change) |
| be | T12 | claude:sonnet (Orca ctx_0a4d567cf250) | `f1e34eda7` → `88338f91e` | backend-security-review; API gate; `test src/test/forecast src/test/reports src/test/outlet src/test/golden` + migration file; `check:parity` | 0 | 2378 pass; F1 medium (API3/H04: settings response spreads the row) accepted; Status OPEN until the continuation |
| be | continuation F1 | claude:sonnet (Orca ctx_d0d35c635741) | `88338f91e` → `c2e55f03b` | key-set route test RED→GREEN; API gate; track tests; `check:parity`; `check:security` | 0 | `cbcf7254e` explicit response mapping (8 extra keys removed); evidence `Status: PASS` with `Re-review:`; 2379 pass |
| self-review BE | – | claude:sonnet | `c2e55f03b` | backend-security-review checklist | 0 | `docs/reviews/2026-12-05-forecast-percentage-settings-be-security.md` PASS |
| review CODE be r1 | r1 | codex:gpt-6.2-sol (high), 5 slices (AGY attempt stopped at its usage limit) | `c2e55f03b` | Orca worker review | 0 | REVISE 7 medium (6 accepted, D1 rejected with evidence), 17 low accepted (`docs/reviews/2026-12-05-forecast-percentage-settings-code-be-r1.md`) |
| be fix1 | CODE be r1 | claude:sonnet (Orca ctx_327d6cdd1804) | `c2e55f03b` → `d60551930` | per-finding RED→GREEN; API gate; track tests; parity | 0 | E1 `2f784f9e3`, B1 `506d88892`, C3 `1364bd830`, C4 `afd1711b1`+`827225e85`, D4 `c10c87c70`, A3 `d60551930`; 2387 pass |
| be fix2 | CODE be r1 | claude:sonnet (Orca ctx_4995dfff5d10) | `d60551930` → `cc05cf3a4` | test fixes with production mutations; API gate; track tests; parity | 0 | 14 test findings fixed (`abd22e3de`…`cc05cf3a4`); 2392 pass |
| review CODE be r2 | r2 | codex:gpt-6.2-sol (high), 5 slices | `cc05cf3a4` | Orca worker review | 0 | REVISE: A, C, D, E APPROVED; B5 medium accepted; 12 low accepted (`docs/reviews/2026-12-05-forecast-percentage-settings-code-be-r2.md`) |
| be fix3 | CODE be r2 | claude:sonnet (Orca ctx_7efe564057c8) | `cc05cf3a4` → `1a4ef14e4` | API gate; track tests; parity; `test:migration` | 0 | B5 `645a15c28` RED→GREEN; C6 RED→GREEN; 12 lows fixed (mutations proven); 2394 pass; migration 493 pass; note: some edits made with a python script instead of Edit (no sed -i, stash, or checkout) |
| review CODE be r3 | r3 | codex:gpt-6.2-sol (high), 3 slices | `1a4ef14e4` | Orca worker review | 0 | B, C APPROVED; B5 medium rejected with evidence (PostgreSQL 14 support, report precedent); 5 low → T21. be CODE loop closed (`docs/reviews/2026-12-05-forecast-percentage-settings-code-be-r3.md`) |
| hand-off BE | T13 | claude:claude-opus-5-5 | `1a4ef14e4` → merge `167dd411c` | `git merge --no-ff feature/forecast-percentage-settings-be` | 0 | CODE be loop closed (r3); next ARC (Mikael Aditya N) |
| hand-off FE | T18 | claude:claude-opus-5-5 | `69df34ae0` → merge `ff644665f` | `git merge --no-ff feature/forecast-percentage-settings-fe` | 0 | CODE fe r1 APPROVED; next ARC (Mikael Aditya N) |
| contract | T19 phase A | claude:sonnet (Orca ctx_541617ed59e0) | `8540689a5` → working tree | `bunx prisma validate` | 0 | old field removed from `ForecastSetting` |
| migrate diff | T19 | claude:claude-opus-5-5 (orchestrator) | – | `prisma migrate diff --from-config-datasource` on `flamboyan_fps` | 0 | three unintended `DROP INDEX` again removed in phase B |
| contract | T19 | claude:sonnet (Orca ctx_f227042444b4) | `8540689a5` → `da4ffabac` | migrate deploy dev and test, status, generate, `test:migration`, shared RED→GREEN, shared gate, api build, turbo typecheck | 0 | shared 103 pass (RED 4); gate 2305 pass; 40 expected type errors only in T21/T24 files; `test:migration` 1 fail in the T21 file `forecast-warehouse-safety-scopes.test.ts`; migration checksum equals the file on both databases |
| hand-off ARC | T20 | claude:claude-opus-5-5 | `da4ffabac` | – | 0 | Contract final SHA `da4ffabac`; type errors per caller in the T19 report; next BE (T21), FE after T23 |
| be | T21 | claude:sonnet (Orca ctx_7fb364f6d1b0) | `129bfcd0a` → `fea3c4f37` | settings tests; forecast, reports, outlet, golden suites; `test:migration`; API gate; `check:parity`; `check:security` | 0 | `ac3867d71` AB3 422 (proved by mutation), 27 type errors fixed, migration test on migration 2; `fea3c4f37` r3 lows A4, B1, C1, C2, C3; 2395 pass; migration 493 pass |
| self-review BE | T22 | claude:sonnet | `5214939ec` | `check:security` | 0 | evidence `Re-review:` for the T21 delta, `Status: PASS` |
| hand-off BE | T23 | claude:claude-opus-5-5 | `5214939ec` | – | 0 | next FE (Mikael Aditya N) for T24 (already running in the fe worktree in parallel, user asked for speed) |
| fe | T24 | claude:opus (Orca ctx_9eb903a28179, fe worktree in parallel with T21) | `da4ffabac` → `f71d1fbd6` | `test:logic` settings, `test:ui src/test/forecast`, web gate, verify-greps | 0 | fallback removed; fe r1 A1, B1, C1 fixed; 4300 logic tests; remaining old-field key only in the BR14 legacy history render |
| self-review FE | T25 | claude:opus | `1976eb0f2` | frontend-security-review | 0 | evidence `Re-review:`, `Status: PASS` |
| fe fix | D1 | claude:opus (Orca ctx_11c472cfd00d) | `1976eb0f2` → `86c332493` | `test:ui src/test/forecast`, web gate, verify-greps | 0 | Others tab hides the safety legend; RED 1 → GREEN 780 |
| hand-off FE | T26 | claude:claude-opus-5-5 | merge `1a4cad284` | `git merge --no-ff feature/forecast-percentage-settings-fe` | 0 | next ARC for records |
| docs | T27 | claude:claude-opus-5-5 (ARC) | `0e62bc56c`, `70593b1e8`, `ff0f91c02` | `bun scripts/check-parity.ts --strict`; `bun run --cwd apps/api postman:validate` | 0 | module docs `implemented`, BR24 note, forecast README row, PRD `qa` / `QA`, Postman bodies with `warehouse_safety`, api.md phase 3 split; parity 0 error 0 warn |
| hand-off ARC | T28 | claude:claude-opus-5-5 | `1a4cad284` | – | 0 | records done; next QA (Mikael Aditya N) |
| O7 baseline | – | claude:claude-opus-5-5 | `1a4cad284` | `check:bun`; api gate; shared gate; web gate; `test:ui`; parity strict | 0 | api gate 74 arch + tsc; shared 2305; web 4300 logic; ui 3316; parity 0/0; API full suite 9032 pass, 0 fail (579 files) |
| review CODE branch r1 | r1 | codex gpt-6.2-sol high (A, C) and gpt-6-luna medium (D, B1–B3) | `1a4cad284` | Orca worker review | 0 | REVISE: A1, D1 medium accepted and fixed (`5d168d994`); 7 low accepted; slice B BLOCKED twice on luna context, split into B1–B3 (all APPROVED) (`docs/reviews/2026-12-05-forecast-percentage-settings-code-branch-r1.md`) |
| contract fix | branch r1 A2, A5 | claude:sonnet (Orca ctx_a7c63561a88f) | `5d168d994` → `a71a537ac` | `bun test src/forecast/settings`; shared gate | 0 | legacy history snapshot asserted (mutation proven); schema comment states the scope window average |
| fe fix | branch r1 C1–C3 | claude:opus (Orca ctx_df893edf3725) | → `e740d3d89`, merged `907a93ce1` | `test:logic`, `test:ui`, web gate | 0 | named props, exact GET call and issue path, fe evidence disposition |
| review CODE branch r2 | r2 | codex:gpt-6-luna (medium), 2 slices | `907a93ce1` | Orca worker review | 0 | APPROVED, 0 findings (`docs/reviews/2026-12-05-forecast-percentage-settings-code-branch-r2.md`) |
| qa | T29–T31 | claude:opus (Orca ctx_696abf99699c) | `2a4ad40b9` → `f168ce8ca` | curl cases on `flamboyan_fps_qa` (:3100), cited tests, `check:security` | 0 | 45 BB rows (AC1–AC29, AB1–AB4, states), 14 WB rows; Q1 low observation (main behavior); Result PASS |
| live QA | T29 | claude:haiku (Agent subagent, Orca browser) + orchestrator screenshot check | `1a4cad284`…`8d4dad32b` | browser on `flamboyan_fps_qa`, API :3200, web :3201 | 0 | BB25, BB26, BB39 PASS; Q2 low (month bar overflow at ~745 px) fixed `5157e98e9`, rechecked |
| fe fix | Q2 | claude:opus (Orca ctx_fdfc21ba0b6c) | → `5157e98e9`, merged `8d4dad32b` | `test:ui` settings components, web gate, verify-greps | 0 | RED→GREEN; 4300 logic tests |
| review CODE branch r3 | r3 | codex:gpt-6-luna (medium) | `9f033a862` (delta Q2) | Orca worker review | 0 | APPROVED (`docs/reviews/2026-12-05-forecast-percentage-settings-code-branch-r3.md`) |
| review QA final r1 | r1 | codex:gpt-6-luna (medium) | `9f033a862` | Orca worker review | 0 | low only (counts as APPROVED); report fixed: Q1 status, CODE r3 reference (`docs/reviews/2026-12-05-forecast-percentage-settings-qa-final-r1.md`) |
| self-review QA | T31 | claude:claude-opus-5-5 (QA) | report | QA checklist (`docs/qa/README.md`) | 0 | every AC has a BB row, every BR a WB row, every finding a status; sign-off |
| lessons close-out | – | claude:claude-opus-5-5 | – | `lessons.ts check` | 0 | New: L395 (retry without --spec), L396 (luna slices ≤ 2 files), L397 (Postman raw edits), L398 (transitional forms), L399 (seed each AC input), L400 (count findings in records). Existing rules hit: L262 (second reviewer family), L014 (`DROP INDEX` in migrate diff), L212 (additive lock, DESIGN r1 F1), L293 (order by a value that encodes order, C5/B8). No lesson: one-step slips (python edit helper bug, AC29 arithmetic fixed in review) |
| branch-finish | §1–§2 | claude:claude-opus-5-5 | `28e053db0` | protected branch, positions, commit-msg, plan-gate, golden; shared gate, web gate, `test:ui` 3317, `test:migration`, turbo typecheck api+web, arch gate without env (review worktree), parity strict, `check:bun`, `check:security` | 0 | all green; API suite reused from the O7 baseline (no apps/api/src change after `1a4cad284`); readiness Ready for PR |
