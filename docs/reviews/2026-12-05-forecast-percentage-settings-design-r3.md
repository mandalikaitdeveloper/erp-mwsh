# DESIGN review r3 — forecast-percentage-settings

- Reviewed commit: 74f393cdf (delta dbee46834..74f393cdf)
- Reviewer: Codex CLI 0.172.0 on Orca 1.4.290, model gpt-6.2-sol, effort high, three parallel slices
- Slice A: README.md + r1/r2 records (dispatch ctx_228ccaa04d39); Slice B: api.md + data.md (ctx_1501e114da47); Slice C: flow.md + ui.md (ctx_c28137e21f05)
- `git status --short` empty in every review worktree before and after.
- Author: Claude Code (claude-opus-5-5), positions SA and ARC

Verdict: REVISE (A: REVISE, B: REVISE, C: REVISE)

### Slice A — README.md, r1 and r2 records (dispatch ctx_228ccaa04d39, worktree ../Forecast-Big-6-review-a)

Verdict: REVISE
Summary: AC24 has the right monthly numbers but does not fix the legacy export variant and the FC Safety value. AC28 does not guarantee two recorded changes, and the AC29 order can pass on group priority alone. (translated from the Indonesian reply)

- A1 medium BR8, fg-safety-stock BR7 README.md:138 — `GET /forecast/export` without `export_columns` gives one row per month with no total or FC Safety column (`forecast.service.ts:114-132`); the AC8 fixture has no positive FC Safety, so "counts once" can pass with 0. Fix: name `export_columns` for the total checks; FC Safety 150; TOTAL FORECAST 4,840/4,340, SAFETY STOCK FC 150, JML FC 4,990/4,490.
- A2 low BR13 README.md:131 — The reverse case fixes no M1 method and no positive candidate addition. Fix: M1 PERCENTAGE, a non-anchor projection, candidate addition 280 if treated as regular; actual 0 in the detail and the projection.
- A7 low discovery §5 README.md:46 — The COALESCE at `forecast.read.shared.ts:310-320` feeds only the period status; the frozen FG set uses snapshot equality (`:192-207`); the detail fallback checks `is_others: false` (`:528-538`) and passes false to the resolver (`:597`). Fix: separate period status from membership and addition; mark the BR13 COALESCE as planned for every reader.
- A9 medium BR10, D14, T07 README.md:126 — Two identical payloads give at most one history row; equal to the defaults, zero. Fix: two different payloads, both different from the defaults; two 200, one row, exactly two SETTINGS history rows, chain default → x → y in API order, stored y.
- A10 medium BR9 README.md:127 — The SQL orders by group and group sales before Need Produce (`forecast.read.shared.ts:87-118`, `:371`); Top 6 comes first even when the sort uses raw 500 for both. Fix: a pair with equal earlier keys where the addition reverses the base Need Produce order; explicit `sortOrder=desc`.

### Slice B — api.md, data.md (dispatch ctx_1501e114da47, worktree ../Forecast-Big-6-review-b)

Verdict: REVISE
Summary: B1, B2, B4, and B5 are closed. The contract fallback, the first-row creation, the history order, and the derived endpoint inventory still need fixes. Every finding is in the delta of 74f393cdf. (translated from the Indonesian reply)

- B3 medium H07, L212 api.md:56 — Phase 1 keeps the old percentage as a required response field (`settings.schema.ts:62-69`). A fallback to default p 0 fills the form with a value that differs from the BR3 backfill (p 20); a save to the phase-2 API then writes 0 to both percentages. Fix: while the scope object is absent, use the old response percentage for both scopes; take only the sales window and the application months from the defaults.
- B6 medium D14, BR10 data.md:72 — A raw INSERT with defaults fails on an empty table: `updated_at` is `TIMESTAMP(3) NOT NULL` without a default (`20260724102552_add_forecast_module/migration.sql:70`); Prisma fills it through `@updatedAt` (`schema.prisma:610`) on the upsert (`settings.service.ts:156`). Fix: the INSERT sets `id = 1` and `updated_at` explicitly before `SELECT … FOR UPDATE`.
- B7 low BR8 api.md:21 — Missing RM readers: `GET /forecast/rm/:rm_slug`, `GET /forecast/rm/export`, `GET /forecast/rm/planning/report` (`forecast:rm:read`, `rm-forecast.route.ts:223-231`, `:264-272`); the detail reads `loadRmPlanningSource` (`rm-forecast.read.shared.ts:718-738`); export and planning report use `getForecastRm` (`rm-forecast.service.ts:88-102`, `:126-130`, `rm-planning.report.shared.ts:44`). Fix: add them.
- B8 medium D14, BR10 data.md:73 — "created_at after the lock" names no time source; CURRENT_TIMESTAMP and SQL `now()` are the transaction start time, so a transaction that started first but locked second writes an earlier timestamp. Fix: one monotonic source under the lock, for example `clock_timestamp()` clamped to at least the previous SETTINGS timestamp; `id DESC` breaks ties; AC20 tests the API order.
- B9 low BR8 api.md:18 — `GET /forecast/recipe/:fg_slug` maps only the recipe (`recipe.service.ts:150-156`); the recipe reports take only the BOM safety stock from the projection (`recipe.service.ts:277-291`); Toko and Gudang go into the monthly forecast, the safety stock is separate (`recipe-bom.shared.ts:170-193`, `:199-213`). Fix: remove the recipe detail and the recipe reports from the changed readers, or name the changed field and AC.

### Slice C — flow.md, ui.md (dispatch ctx_c28137e21f05, worktree ../Forecast-Big-6-review-c)

Verdict: REVISE
Summary: The delta adds the effective classification, live group lookup, and shared RM context. The sort still needs a join that preserves all candidates, the BOM budget understates its fan-out, and the history needs a guaranteed write order.

- C1 low BR13 flow.md:41 — The current list does not use the COALESCE: frozen membership compares the snapshot directly (`forecast.read.shared.ts:192-207`); the COALESCE at `:317` serves the period-state count; the mapper takes the tab flag (`:500-502`). Fix: describe the current membership filter separately; the revised list mapper gates with `effectiveIsOthers`.
- C2 medium BR1, BR8, BR9 flow.md:47 — The sort join is not specified as LEFT JOIN; an FG can lack `forecast_param` (`schema.prisma:483`); an inner join drops it and the page query sorts it as 0 (`:360-371`). Fix: LEFT JOIN, nullable group id; an AC29 variant with an FG without a parameter row sorted by its Lainnya value.
- C3 medium D09 flow.md:75 — `loadBomProjection` still reads `fg_forecast_active` and `safety_window_months` through `loadBomSafetyMode` per call (`recipe-bom.shared.ts:46-55`, `:103`); the context lacks them. Fix: read the BOM mode fields with the request settings; pass the mode; count every settings read.
- C4 medium D09, S22 flow.md:89 — The preview's first call uses the recipes of the group's RMs (`anchor-group.service.ts:169-186`), which can include unrelated FG (`rm-planning.source.shared.ts:87-104`, `:119-127`). Fix: up to 12 × (linked FG of call 1 + member FG of call 2); for the RM request, sum linked FG across sort and page batches, anchor-expanded recipes included.
- C5 medium BR10, T07 flow.md:114 — A timestamp sampled after the lock is not guaranteed monotonic; `now()` is the transaction start. Fix: a monotonic write-order key allocated under the lock; keep `created_at` for display; AC20 in API order.
- C6 low BR8 ui.md:134 — `GET /forecast/recipe/:fg_slug` maps without calculation (`recipe.service.ts:150-156`); the list fills calculation (`:132-141`); materials `totals.monthly` (`materials.schema.ts:57-67`) and RM `planning` (`rm-forecast.schema.ts:175`). Fix: name `calculation.forecast` and `calculation.ingredients[].monthly` for the recipe list; materials `totals.monthly`; RM `planning.monthly[].effective_need` and `planning.recommendation_quantity`.

## Dispositions

All 16 findings are accepted. Fixes are in the commit after 74f393cdf.

| ID | Disposition |
| --- | --- |
| A1 | Accepted. AC24 sets FC Safety 150, names the report columns (`forecast-values`, `total_forecast`, `safety_stock`, `total_demand`; `forecast-values` added in r4) and `export_columns`, and states TOTAL FORECAST, SAFETY STOCK FC, and JML FC per mode (PURE 4,840/150/4,990; DISPLAY 4,340/150/4,490, `forecast-report.ts:48-55`); the default export gives monthly rows only. |
| A2 | Accepted. The reverse case fixes a PERCENTAGE M1, a candidate addition of 280, and actual 0 in the detail and a non-anchor projection. |
| A7 | Accepted. Same fix as C1: the finding and BR13 separate today's membership filter and period-state COALESCE from the planned reader rule. |
| A9 | Accepted. AC28 uses two different non-default payloads and asserts exactly two history rows in API order. |
| A10 | Accepted. The scope belongs to the group and the sort orders by group first, so AC29 now uses two FG of the same group whose addition reverses the base order, with explicit `sortOrder=desc`. Same fix covers C2's variant. |
| B3 | Accepted. In the lock window, the FE fallback takes the old percentage for both scopes and only the window and months from the defaults. |
| B6 | Accepted. The singleton insert sets `id` and `updated_at` explicitly. |
| B7 | Accepted. `GET /forecast/rm/:rm_slug`, `GET /forecast/rm/export`, and `GET /forecast/rm/planning/report` added to api.md and ui.md. |
| B8 | Accepted with C5: the history list orders by the autoincrement `id`, allocated under the row lock; no timestamp source is needed. |
| B9 | Accepted. The recipe detail and the recipe reports are removed from the changed readers, with the evidence in api.md. |
| C1 | Accepted. flow.md describes today's membership filter separately and adds the list mapper row. |
| C2 | Accepted. The sort uses `LEFT JOIN finish_good_forecast_params`; a null group id is Lainnya; AC29 has the variant without a param row. |
| C3 | Accepted. The context settings read includes `fg_forecast_active` and `safety_window_months` and derives the BOM safety mode; no settings read per BOM call. |
| C4 | Accepted. The budget sums linked FG across sort and page batches with anchor-expanded recipes, and bounds the preview by the linked FG of call 1 plus the member FG of call 2. |
| C5 | Accepted. Same fix as B8. |
| C6 | Accepted. ui.md names `calculation.forecast`, `calculation.ingredients[].monthly`, `totals.monthly`, `planning.monthly[].effective_need`, and `planning.recommendation_quantity`. |

## Candidate lessons

- A scope that belongs to a group cannot be tested by a cross-group sort; the order keys before Need Produce hide a wrong value (A10).
- A raw SQL insert on a Prisma `@updatedAt` column needs the value; the column has no DB default (B6).
