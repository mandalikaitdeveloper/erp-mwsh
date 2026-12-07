# Forecast — FG safety stock

Status: implemented (2026-11-10); Toko and Gudang in every PERCENTAGE month implemented 2026-12-04 (`docs/plans/2026-12-04-forecast-safety-all-months.md`); run horizon on the table implemented 2026-11-17 (`docs/plans/2026-11-17-forecast-run-horizon-display.md`)
Owner modules: backend `apps/api/src/modules/application/forecast/` (Forecast FG read, settings, recipe BOM, RM planning), contract `packages/shared/src/forecast/`, frontend `apps/web/src/features/forecast/` (Forecast FG, Others, settings, recipe, RM)
Base path: `/api/app/forecast`
Files: [data](data.md) · [flow](flow.md) · [api](api.md) · [ui](ui.md)

## Problem and impact (change 2026-12-04)

Problem: Safety Stock Toko and Gudang go only into Forecast M1. After a run of n months, M2–Mn have
no buffer, so the stores and the warehouse plan the buffer for one month only. Who: the forecast
user and the RM planner. Outcome: every PERCENTAGE month of a regular FG holds the same Toko and
Gudang as M1, in Forecast FG, Recipe BOM, materials, Forecast RM, and Recommendation. Success
signal: AC23–AC28 pass. Non-goals: a new formula for Toko or Gudang; a stored value; a change of
the MODEL or Others rules; a change of Need Produce (it stays the M1 final). Affected: Forecast FG
read, the BOM projection, RM planning, the Forecast FG month cell.

## Purpose

Forecast M1 of each FG holds the stock that the stores and the warehouse must keep. Safety Stock
Toko and the new Safety Stock Gudang go into Forecast M1 before the stock allocation. The RM safety
comes from the FC Safety of Forecast FG. The Sales History has a display filter and
month-over-month (MoM) percentages. The Forecast FG horizon is one shared value with its own
permission. A viewer can show another horizon on the own page through the URL; a global run sets it.

## Codebase findings

- `buildForecastResponse` builds gross M1, the stock allocation, and Need Produce for the list, the detail, the reports, and the BOM path (`apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts`; `apps/api/src/lib/planning/forecast.stock-allocation.utils.ts`).
- Safety Stock Toko comes from the Outlet Sales file of M−1 (`internal/forecast.outlet-safety-stock.shared.ts`). It is not in SQL.
- `loadBomProjection` gives the FG projection to Recipe BOM, materials, RM planning, and the anchor groups (`forecast/recipe/recipe-bom.shared.ts`).
- RM mode: `FG_BOM` when FG Forecast is active or the RM is in a valid anchor group; else `RM_ENGINE` (`forecast/rm/internal/rm-forecast.read.shared.ts`).
- A MODEL run stores `final_forecast` of the actionable month with the safety ratio inside it (`internal/forecast.run.shared.ts`, `resolveFinalForecast`). PERCENTAGE and Others keep FC Safety outside M1.
- Reuse: a per-browser preference is a feature module with a versioned key and a Zod parse (`apps/web/src/features/outlet/safety-stock/safety-stock-preferences.ts`).
- Reuse: a shared setting with its own key and an always-stale query (`RmRecommendationSetting`, `forecast:rm:horizon-settings`, `apps/web/src/features/forecast/rm/rm.queries.ts`).
- The table horizon comes only from the shared setting (`apps/web/src/features/forecast/use.forecast.ts:79-81`). The Run dialog has its own horizon, default 12 (`components/run-dialog.tsx:61`). After a run of 5 months the table still shows the shared horizon (bug report 2026-11-17).
- `QueryForecastSchema` already accepts `horizon` 1–12 in the URL (`packages/shared/src/forecast/forecast.schema.ts:61`). `normalizeForecastQuery` fills `horizon: 4` when the URL has none (`apps/web/src/features/forecast/forecast.queries.ts:26`), so a missing value and 4 look the same.
- The route loader starts the list with the shared horizon and does not wait for it (`apps/web/src/app/(application)/forecast/index.tsx:13-23`, plan `docs/plans/2026-12-07-list-search-loading.md` BR5). A cached horizon answers at once and the settings re-read runs in the background; only a visit without cached settings waits for the settings. Reports and CSV read `horizon` from the table query (`use.forecast-report.ts:12`).
- The run completion is known in `useForecastRunStatus` (`use.forecast.ts`) and in the dialog's auto-close effect (`run-dialog.tsx:79-86`).
- Practice: keep shareable view state (filters, period) in the URL search params, not in component state (TanStack Router guide "Search Params", https://tanstack.com/router/latest/docs/framework/react/guide/search-params). The page already keeps the start period there.
- Change 2026-12-04: `buildForecastResponse` adds the addition only at window index 0 (`internal/forecast.mapper.utils.ts:120`). `resolveFgSafetyAddition` decides it from the M1 row only (`:73-82`). The BOM projection calls the same helper (`recipe/recipe-bom.shared.ts:169-171`).
- Change 2026-12-04: Need Produce is the M1 final only (`apps/api/src/lib/planning/forecast.stock-allocation.utils.ts:39`). An addition in M2–Mn raises the final of M2–Mn, Total Fc, Total Demand, and the RM need of M2–Mn, not Need Produce.
- Change 2026-12-04: one run stores one `model_used` per FG for every month of its horizon (`internal/forecast.run.shared.ts:118-216`). Mixed models in one window come only from separate runs.
- Change 2026-12-04: the month cell shows "+Toko" and "+Gudang" when `safety_addition` > 0 (`apps/web/src/features/forecast/components/forecast-month-cell.tsx:47-55`). The comment there says M1 only.
- Practice: MRP nets safety stock once: the first period subtracts it from available stock, and later periods carry the projected balance (University of Houston MRP notes, https://www.bauer.uh.edu/egardner/3301H%20Operations%20Management/OM%20Text/4MRP-1.pdf). Other texts apply it as a floor per period, which also holds the buffer once (CPIM study guide, https://open-exam-prep.com/study-guides/cpim/mrp-capacity/material-requirements-planning). BR24 adds the buffer to every month, which counts it once per month. The user chose it with this known (Clarifications 2026-12-04).
- Not affected: Prodev forecasts and the RM Others list do not read the FG projection.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Forecast user | Read Forecast FG and Others; use the display filter | `forecast:read` | all | implemented |
| Forecast admin | Set the Safety Stock Gudang percentage | `forecast:settings` | all | implemented |
| Horizon manager | Set the shared Forecast FG horizon | `forecast:horizon-settings` (needs `forecast:read`) | all | implemented |
| RM planner | Read Forecast RM, Recommendation, Recipe BOM, and materials | `forecast:rm:read`, `forecast:recipe:read` | all | implemented |

A system position passes every permission check. Do not use it to show a 403 or a disabled control.

## Scope

In scope: Safety Stock Gudang; Toko and Gudang in Forecast M1; the RM safety source per mode;
one Safety Stock column on RM screens; the Sales History display filter and MoM; reports that
follow the display filter; the shared Forecast FG horizon.

Out of scope: a new formula for Safety Stock Toko or FC Safety; a snapshot of the percentage at
finalize; MoM on RM screens and in reports; a shared horizon for Forecast Others.

## Business rules

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| BR1 | Safety Stock Gudang = ROUND(Sales M−1 × p ÷ 100), half up, whole FG units. p is 0 (Nonaktif), 10, 20, 30, 40, 50, 60, or 70. | `warehouseSafetyStock`; shared schema; DB CHECK | implemented |
| BR2 | Sales M−1 = the FG issuance of the month before M1 of the opened period. The period decides it, not the wall clock. No issuance gives 0. | read service | implemented |
| BR3 | Safety Stock Toko does not change: per outlet and FG, ROUND(sample SD of the weekly Outlet Sales of M−1 × Z), summed over the valid outlets. Z comes from `outlet_service_level`. | `forecast.outlet-safety-stock.shared.ts` | implemented |
| BR4 | Forecast M1 gross = stored gross M1 + Toko + Gudang. A negative stored gross M1 starts from 0 when the addition is above 0. The stock allocation runs after the addition. The gross of M2–Mn gets no addition; their final values can change, because M1 uses more of the opening stock (AC2). | mapper | implemented; M2–Mn part replaced by BR24 (2026-12-04) |
| BR5 | Toko and Gudang are computed on every read and never stored. | mapper; read service | implemented |
| BR6 | BR4 applies to every period, FINALIZED included. A change of p shows at once, with no run. | read service | implemented |
| BR7 | The FG `safety_stock` is FC Safety only. Toko and Gudang count once, inside Total Fc. Total Demand = Total Fc + FC Safety for PERCENTAGE and a period without an M1 row. A regular FG whose M1 row is MODEL has FC Safety inside M1, so its Total Demand = Total Fc (user decision 2026-11-10, issue #230). A PURE report adds the same FC Safety part to the gross total. An Others FG has FC Safety 0, so its Total Demand = Total Fc ([method-scope](../method-scope/README.md) BR4). | mapper, `forecast-report.ts` | implemented |
| BR8a | With FG Forecast active, a regular Model FG follows [rm-model-safety BR1–BR5](../rm-model-safety/README.md#business-rules). Its first run month supplies rounded S. Later months supply rounded Safety FC. A missing safety row gives 0. Others contributes 0. Anchor member reads use group safety. Other eligible FG use rounded Safety FC for M1. | BOM projection | implemented |
| BR8b | FG Forecast inactive: BOM safety line = ROUND(mean issuance of the last N months × FG safety percentage). N = Window Safety Stock. An Others FG gets 0 ([method-scope](../method-scope/README.md) BR4). | BOM projection | implemented |
| BR8c | The BOM projection has no separate outlet line. RM Safety Stock = BOM safety line × recipe. | BOM projection | implemented |
| BR9 | An anchor group member FG gets no Toko and no Gudang in the BOM projection. A non-member FG on an anchor RM follows BR8a or BR8b. | BOM projection | implemented |
| BR10 | Replaced by [method-scope](../method-scope/README.md) BR3 and BR4: a regular FG gets Toko and Gudang only with a PERCENTAGE M1 row; an Others FG gets none. | read service | implemented |
| BR11 | An `RM_ENGINE` RM does not read Forecast FG M1. It gets no Toko and no Gudang. | RM read | implemented |
| BR12 | `sortBy=need_produce` orders by the shown Need Produce. More than 50,000 candidates gives 400 before any load. | read service | implemented |
| BR13 | The Sales History display filter has 3, 6, and 12 months, default 3, per browser. Forecast FG, Others, Forecast RM, and Recommendation read it. Only Forecast FG and Others change it. | web | implemented |
| BR14 | The screen reads of Forecast FG and Forecast RM return 13 Sales History months (M−13 to M−1). | read services | implemented |
| BR15 | MoM = (Sales m − Sales m−1) ÷ Sales m−1 × 100, one decimal. A previous month of 0 or less shows "—". | web helper | implemented |
| BR16 | CSV and print show the Sales History months of the screen when the request names `sales_history_view`. Without it they use `sales_history_months`. | report services | implemented |
| BR17 | Only `forecast:settings` changes p. Each change writes the activity log and a settings history row. | route; service | implemented |
| BR18 | The shared Forecast FG horizon (1–12, default 4) is the table horizon of a viewer whose URL has no `horizon`. A `horizon` of the URL (1–12) sets the table, CSV, and print months for that viewer only. It never changes the shared value. (Changed 2026-11-17; before: the page never read a URL horizon.) | service; DB CHECK; web | implemented (`docs/plans/2026-11-17-forecast-run-horizon-display.md`) |
| BR19 | Only `forecast:horizon-settings` changes the horizon. The change writes the activity log. The global settings form never writes it. | route; service | implemented |
| BR21 | A global run (submitted without an FG) that completes while the Forecast FG page is open sets the URL `horizon`, `start_month`, and `start_year` to the submitted values, page 1, once per run. This holds also when the dialog was closed or its polling failed and recovered. A per-FG run, a failed run, and a run that completes after the user left the page change none of them. | web | implemented (`docs/plans/2026-11-17-forecast-run-horizon-display.md`) |
| BR22 | The Run dialog fills Horizon with the horizon that the table shows (BR18), not 12. | web | implemented (`docs/plans/2026-11-17-forecast-run-horizon-display.md`) |
| BR23 | The Horizon select shows the table horizon. A holder of `forecast:horizon-settings` who picks a value saves the shared horizon (BR19) and removes the URL `horizon`. The sidebar menu opens the page without a URL horizon. | web | implemented (`docs/plans/2026-11-17-forecast-run-horizon-display.md`) |
| BR24 | Each month of the opened window whose forecast row is PERCENTAGE, for a regular FG, gets gross = stored gross + Toko + Gudang. Toko and Gudang are the M1 values of BR1–BR3 (Sales M−1 and the Outlet Sales file of the month before M1). A month without a row or with a MODEL row gets 0. An FG Others gets 0 in every month. A negative stored gross starts from 0 when the addition is above 0. The stock allocation runs after the addition. | mapper; read service | implemented (`docs/plans/2026-12-04-forecast-safety-all-months.md`) Months limited by [percentage-settings](../percentage-settings/README.md) BR6 (application months per Top 6 / Lainnya scope, 2026-12-05). |
| BR25 | BR5 and BR6 hold for every month: the addition is live on read, never stored. A change of p shows in every month at once, FINALIZED included. | mapper; read service | implemented (`docs/plans/2026-12-04-forecast-safety-all-months.md`) |
| BR26 | The BOM projection uses the BR24 gross for every month. Recipe BOM, materials, Forecast RM, and Recommendation of an `FG_BOM` RM read it. An anchor member gets none in any month (BR9). An `RM_ENGINE` RM gets none (BR11). The BOM safety line does not change (BR8a–BR8c). | BOM projection | implemented (`docs/plans/2026-12-04-forecast-safety-all-months.md`) |
| BR27 | Every month cell with an addition above 0 shows "+Toko" and "+Gudang", with no hover (AC12 applies per month). Total Fc counts the addition of every month; Total Demand follows BR7. | web; mapper | implemented (`docs/plans/2026-12-04-forecast-safety-all-months.md`) |
| BR20 | RM, Recommendation, Recipe BOM, and materials show one Safety Stock column. No default report column list names the outlet or the total. | web; report services | implemented |

## Acceptance criteria

Common data for AC1–AC2: stored gross M1 1,000 and M2 900 (PERCENTAGE); Sales M−1 800; p 20; Toko
120; FC Safety 150.

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Opening stock 500. Then Gudang 160, M1 gross 1,280, M1 final 780, Need Produce 780, Total Fc 1,680, Total Demand 1,830. Stored rows do not change. | `forecast.mapper.test.ts` → "adds Toko and Gudang to gross M1…" |
| AC2 | Opening stock 2,000. Then M1 final 0, M2 final 180, surplus 720. Without the addition: M2 final 0, surplus 1,000. | `forecast.mapper.test.ts` → "opening stock larger than M1…" |
| AC3 | Sales M−1 805, p 30. Then Gudang 242. A January period reads December of the previous year. | `forecast.mapper.test.ts`; `forecast.safety-addition.test.ts` → "a January period…" |
| AC4 | A FINALIZED period, p 20 → 30. Then the next read shows Gudang 160 → 240; no forecast row changes. | `forecast.safety-addition.test.ts` → "a FINALIZED period…" |
| AC5 | With FG Forecast active, a PERCENTAGE M1 row with FC Safety 150 contributes 150. Others contributes 0. A regular Model FG contributes 80 in AC1 and 70 in AC6. | `recipe/recipe-bom.shared.test.ts` covers PERCENTAGE, Others, AC1 and AC6. See [RM safety acceptance criteria](../rm-model-safety/README.md#acceptance-criteria). |
| AC6 | FG Forecast inactive, issuance 650, 700, 750, 800, 20%. Then N = 4 gives 145 and N = 3 gives 150. | `recipe/recipe-bom.shared.test.ts` → "FG Forecast inactive…" |
| AC7 | FG M1 100, Toko 3, stock 150, recipe 2. Then FG forecast 0 and 53, RM need 0 and 106, RM safety 18, no outlet value. | `rm/rm-planning.read.test.ts` → "Outlet SS goes into Forecast M1…" |
| AC8 | An anchor member with Toko and Gudang. Then its projection equals the projection without them. | `recipe/recipe-bom.shared.test.ts` → "…anchor group members get none"; `rm/anchor-group/anchor-group.read.test.ts` → AC4e |
| AC9 | Stored `need_produce` says LOW > HIGH; the shown values say the opposite. Then the sort follows the shown values. 50,001 candidates give 400. | `forecast.safety-addition.test.ts` (2 sort tests) |
| AC10 | No stored filter. Then 3 months show. Pick 6: 6 months show after a reload. A stored "99" gives 3. | `sales-history-view.test.ts`; browser check |
| AC11 | Sales 0, 400, 380, 380, filter 3. Then MoM shows "—", "▼ −5,0%", "0,0%". | `components/columns.test.tsx` → "shows the last months of the display filter…" |
| AC12 | M1 with Toko 120 and Gudang 160. Then "+Toko 120" and "+Gudang 160" show under the M1 cell, and under every other month with an addition (BR27), with no hover. The Safety Stock FC cell shows FC Safety only. | `components/columns.test.tsx` → "Safety Stock column shows FC Safety only…" |
| AC13 | PUT settings with p 35 → 422; without `forecast:settings` → 403; an old body keeps p 0. | `settings/settings.routes.test.ts` → "Safety Stock Gudang percentage…" |
| AC14 | A report with `sales_history_view` 6 while the setting is 3. Then 6 ACT columns. Without the field: 3. | `forecast.safety-addition.test.ts` → "reports and exports show the months…"; `rm/rm-forecast.routes.test.ts` |
| AC15 | Horizon 4 → 6 by a holder of the key. Then every reader without a URL `horizon` gets 6; the activity log names 6; `forecast:settings` alone gets 403. | `settings/settings.routes.test.ts` → "Forecast FG horizon…" |
| AC16 | `/forecast?horizon=9` with a shared horizon of 4. Then 9 months load for this viewer, with no horizon PUT. `/forecast` without `horizon` loads 4 months. A URL `horizon=4` with a shared 4 stays 4 after another user saves 6. | `use.forecast.test.tsx` → "uses the URL horizon of this viewer…", "keeps a URL horizon equal to the old shared value…"; `forecast-route-loader.test.ts` (3 loader tests); browser check (QA report) |
| AC18 | Shared horizon 4, table from January 2027. A global run with start March 2027 and horizon 3 completes. Then the URL has `horizon=3&start_month=3&start_year=2027&page=1`, the table shows March–May 2027, and no horizon PUT is sent. | `run-dialog.test.tsx` → "a completed global run reports its horizon…"; `use.forecast.test.tsx` → "applyRunView writes…"; `forecast-list.test.tsx` → "the Run dialog gets the table horizon…"; browser check (QA report) |
| AC19 | Shared horizon 4. A per-FG run with horizon 3 completes, or a global run with horizon 3 fails. Then the table keeps 4 months and its start period. | `run-dialog.test.tsx` → "a per-FG run and a failed global run do not change the table" |
| AC20 | The URL has `horizon=3`. The Run dialog opens with Horizon 3. Without a URL horizon and with a shared horizon of 4, it opens with 4. | `run-dialog.test.tsx` → "fills Horizon with the horizon the table shows" |
| AC21 | The URL has `horizon=3`, shared horizon 4. A holder picks 6. Then one horizon PUT with 6 is sent, the URL loses `horizon`, and the table shows 6 months. Without the key the select is disabled and shows 3. | `use.forecast.test.tsx` → "clearHorizon removes only the URL horizon…"; `forecast-list.test.tsx` → "a saved Horizon pick removes the URL horizon…", "a holder can save the URL horizon itself…", "a holder can re-pick a URL horizon equal to the shared one…" |
| AC22 | A global run with horizon 3. Its status polling fails, the user closes the dialog, and a later poll returns `completed` while the page is open. Then the URL gets `horizon=3` once; a second `completed` poll of the same job changes nothing. If the user left `/forecast` before completion, returning shows the previous view. | `run-dialog.test.tsx` → "a closed dialog whose polling recovers reports once…" |
| AC23 | AC1 data, PERCENTAGE rows M1 and M2, opening stock 500. Then gross M1 1,280 and M2 1,180; final M1 780 and M2 1,180; Need Produce 780; Total Fc 1,960; Total Demand 2,110. Both months show "+Toko 120" and "+Gudang 160". Before: M2 gross 900, Total Fc 1,680. | BR24, BR27 |
| AC24 | AC2 data (opening stock 2,000), PERCENTAGE M1 and M2. Then M1 final 0, M2 final 460, surplus 720, covered until M1. Before: M2 final 180. | BR24 |
| AC25 | Negative: M1 PERCENTAGE, M2 has no row, M3 is MODEL (separate run). Then only M1 gets 280; M2 and M3 gross stay as stored. An FG Others with PERCENTAGE rows gets 0 in every month. | BR24 |
| AC26 | A FINALIZED period with PERCENTAGE M1–M3, p 20 → 30, Sales M−1 800. Then Gudang 160 → 240 in all three months on the next read; no forecast row changes. | BR25 |
| AC27 | AC7 data with FG M2 100 (PERCENTAGE): gross 103 and 103, stock 150, recipe 2. Then FG forecast 0 and 56, RM need 0 and 112, RM safety 18. Before: 53 and 106. | BR26 |
| AC28 | Negative: an anchor member with Toko and Gudang and PERCENTAGE M1–M3. Then its projection equals the projection without them in every month. An `RM_ENGINE` RM shows no change. | BR26 |
| AC29 | Mixed window from separate runs: M1 MODEL with stored final 1,000, M2 PERCENTAGE with stored gross 900, Toko 120, Gudang 160, opening stock 500. Then gross M1 1,000 and M2 1,180; final M1 500 and M2 1,180; Need Produce 500; Total Fc 1,680; Total Demand 1,680 (MODEL M1, BR7). `safety_stock_outlet` 120 and `safety_stock_warehouse` 160; only M2 shows the note. The Need Produce sort uses 500 (no addition, the M1 row is MODEL). | BR24, BR27 |
| AC30 | The window starts at run month 2 (January 2027) of a run that started in December 2026. December 2026 issuance 900, p 20, no Outlet Sales file for December. Then Gudang = ROUND(900 × 20 ÷ 100) = 180, Toko 0; stored gross January 900 and February 950 with stock 0 give gross 1,080 and 1,130. The Recipe BOM projection of the same window uses 1,080 and 1,130. | BR2, BR24, BR26 |
| AC17 | An RM report without `columns`. Then one Safety Stock column. | `rm/rm-planning.read.test.ts` → "a report without `columns`…" |

Test paths start at `apps/api/src/test/forecast/` (API) and `apps/web/src/test/forecast/` (web).

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Tampered percentage | PUT settings with 35, 80, −10, 5, or "20" | 422; the DB CHECK rejects a direct write | S10, H02, D13 | `settings.routes.test.ts` → "Safety Stock Gudang percentage…" | implemented |
| AB2 | Change without the key | PUT settings without `forecast:settings`; PUT horizon without `forecast:horizon-settings` | 403; the value stays | S01 | `settings.routes.test.ts` (both tests) | implemented |
| AB3 | Change of a finalized period | A settings actor raises p to grow Need Produce of a finalized period | Accepted by design (BR6). The settings history names the actor and both values | S02, BR17 | `settings.routes.test.ts` | implemented |
| AB4 | Cross-scope read | Not applicable: forecasts and settings have no warehouse, outlet, or client scope | — | S09 | N/A | implemented |
| AB5 | Tampered preference | A script stores 999 or markup as the display filter | The value reads as 3; nothing reaches the API unvalidated | FT03, FS03 | `sales-history-view.test.ts` → "falls back to 3…" | implemented |
| AB6 | Tampered horizon | PUT horizon with 0, 13, 2.5, "6", null, or an extra field | 422; the DB CHECK rejects 13 | S10, H02, D13 | `settings.routes.test.ts` → "Forecast FG horizon…" | implemented |
| AB7 | Horizon through the URL | A link with `?horizon=12`, or with 0, 13, or "x" | 12 shows for that viewer only; the shared value stays (no PUT). Values outside 1–12 fail the route search validation of `QueryForecastSchema`, as before | BR18 | `use.forecast.test.tsx`; `forecast.queries.test.ts`; `forecast-route-loader.test.ts` → "validateSearch keeps no default horizon…" | implemented |
| AB8 | Unbounded sort | `sortBy=need_produce` on a very large period | 400 above 50,000 candidates, before any load | D09, D10 | `forecast.safety-addition.test.ts` | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| H06 | Additive FG and settings fields. The RM, planning, Recipe BOM, and materials fields `safety_stock_outlet` and `total_safety_stock`, and their report keys, are removed with every consumer in one branch; see [api.md](api.md) | They held 0 and a copy of `safety_stock` since PR #227 (issue #229) |
| D01, D13 | Two additive migrations with named CHECKs; no backfill | Data-preserving |
| D09, D10 | The Need Produce sort loads candidates in batches of 1,000, with a 50,000 bound | Toko comes from a file, not SQL |
| S01 | A new key `forecast:horizon-settings` with its own endpoint | The horizon manager needs no `forecast:settings` |
| FD04 | Forecast FG and Others stay paged. The display filter is not URL state | User request: localStorage |
| FT07, FT03 | The display filter is a feature preference module with a versioned key, not jotai | Repo pattern |
| FD05 | The Forecast Settings query is always stale | A shared value must not wait 15 minutes |
| FD04 | The run horizon is the URL `horizon` of `/forecast`; `normalizeForecastQuery` writes no default horizon (implemented 2026-11-17) | User answer: per viewer, survives a reload; a missing value must differ from 4 |
| FA04, FT06 | The Run dialog calls an `onRunCompleted` prop with the submitted values; the page writes the URL through its table state (implemented 2026-11-17) | The page owns the URL state; the dialog stays a component |
| FT05 | Exception: one effect in the Run dialog reports a completed global run to the page, once per submission (a ref holds `jobId` + the mutation `submittedAt`, because every global run reuses the job id `forecast-run-global`). The run hook drops the cached status of that job id before it polls. It syncs an external job state into the router URL; the same shape exists at `use.forecast.ts:196-200` (invalidate on a terminal state) (implemented 2026-11-17) | A polled BullMQ job state has no event handler; FT05 lists no accepted effect for it |

## Decisions

User decisions of 2026-11-10: Toko and Gudang reach RM only through Forecast M1 × BOM. Sales M−1
follows the Forecast period. The addition is live on read. The percentage starts at Nonaktif. The
RM safety follows the FG Forecast mode (BR8a, BR8b). Anchor members get no addition. The sort
follows the shown value. RM screens show one Safety Stock column. A MODEL FG counts FC Safety once.
Reports follow the display filter. The Forecast FG horizon is shared, with its own key.

Decided 2026-11-10 (user): Total Demand of a MODEL FG is Total Fc (issue #230, BR7). With FG Forecast
inactive, an `RM_ENGINE` RM gets no Safety Stock Toko and no Safety Stock Gudang (issue #231, BR11).
Issue #231 question 1 is BR16 (PR #236).

## Coverage

Change of 2026-11-17 (run horizon on the table, BR18, BR21–BR23).

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | User 2026-11-17: after a run of 5 months the table must show 5 months at once |
| C2 | Actors, permissions, scope | Clear | Run: `forecast:run`; shared save: `forecast:horizon-settings` (BR19, unchanged). No new key |
| C3 | Scope and non-goals | Clear | Frontend only. Out: a reset button, per-FG run, Forecast Others, a backend change |
| C4 | Rules and examples | Clear | BR18, BR21–BR23 with AC15, AC16, AC18–AC22 |
| C5 | Data, lifecycle, delete strategy | N/A | No stored data; the URL holds the view state |
| C6 | States and transitions | Clear | Only a `completed` run changes the view (BR21) |
| C7 | UX flow and list mode | Clear | Paged list unchanged (FD04); user answers 2026-11-17 |
| C8 | Edge, failure, and abuse cases | Clear | AC19, AC22, AB7 |
| C9 | Integrations and background work | Clear | The BullMQ run is unchanged; the page reads its status only |
| C10 | Non-functional, privacy, compliance | N/A | No personal data; CSV follows the shown months as today |
| C11 | Impact on modules and the contract | Clear | No `@erp/shared` change; `apps/web/src/features/forecast/` only |
| C12 | Terminology | Clear | Horizon, Run Forecast, Periode Mulai exist in the UI |
| C13 | Completion signal | Clear | AC15, AC16, AC18–AC22 as web tests; one browser check |

## Clarifications

### Session 2026-12-04

- Q: How do Toko and Gudang reach M2–Mn? → A: the same as M1, added to the gross of each month; this also changes the BOM and the RM Recommendation. The agent showed the MRP risk first (the buffer counts once per month). Example: M1 1,000, M2 900, M3 900, buffer 280, stock 500 → total final 2,580 before and 3,140 after. The user chose "add in full each month".
- Q: What is the Gudang base of M2–Mn, which have no actual Sales M−1? → A: the value of Forecast M1 (the same Gudang quantity).
- Q: Toko of M2–Mn? → A: the same value as M1.
- Q: When is it computed? → A: on a run of n months, M1–Mn all hold Toko and Gudang. Recorded as live on read for the months of the window (BR25), because a run of n months gives rows for M1–Mn.
- Q: Which months get it? → A: each month with a PERCENTAGE row of a regular FG (BR24).
- ASSUMPTION: "M1" stays the first month of the opened window, as today; a window that starts after the run start takes Toko and Gudang from the month before that start (AC30). — owner: user.
- ASSUMPTION: the Gudang percentage p and Toko are not split per month; reports and CSV show the per-month final with the addition, and add no new column. — owner: user.

### Session 2026-11-17

- Q: After a run, should the table follow the run horizon for every user or for the runner only? → A: only for the user who ran it; other users see no change.
- Q: Where does the run horizon live? → A: the URL `?horizon=` (survives a reload; a copied link carries it).
- Q: How does the user return to the shared horizon? → A: keep it simple, no new control. The sidebar menu opens the page without `horizon`; a key holder who picks a value saves it (BR23).
- Q: Does a per-FG run change the table? → A: no, only the global run (BR21).
- Q: Default horizon of the Run dialog? → A: the horizon the table shows (BR22).
- Q: Does the table start period follow the run? → A: yes (BR21).
- ASSUMPTION: the Run dialog start period default stays the current month (unchanged). — owner: user.
- ASSUMPTION: a disabled Horizon select that shows a URL value of 3, while the shared value is 4, needs no extra label. — owner: user.

## Ready

Change 2026-12-04 (Toko and Gudang in M2–Mn, BR24–BR27): Ready: 2026-12-04, user (solo). Implemented by `docs/plans/2026-12-04-forecast-safety-all-months.md`; next QA.


Ready: 2026-11-17, user (solo). Change: run horizon on the table (BR18, BR21–BR23).

Next: SA (`ui.md` delta, `feature-design` step 6 part A).

## Open questions

- A Safety Stock Toko value above 0 on Forecast Others was not seen in a browser: no Outlet Sales file in the checked data (issue #232, UIT U-15). Accepted with the UIT skip (user decision 2026-11-10, UIT document → Skipped cases). — owner: user.
- ASSUMPTION: the migration grants `forecast:horizon-settings` to roles with `forecast:adjust`. — owner: user.
- ASSUMPTION: a MODEL FG keeps its FC Safety formula; MODEL does not use Window Safety Stock. — owner: user.

## Build record

Built inline on 2026-11-10 without a plan, on the user's instruction (PRs #227, #233, #234, #236).
Audit, reviews, verification, and the release note:
[`docs/reviews/2026-11-10-forecast-fg-safety-sop-audit.md`](../../../reviews/2026-11-10-forecast-fg-safety-sop-audit.md).
