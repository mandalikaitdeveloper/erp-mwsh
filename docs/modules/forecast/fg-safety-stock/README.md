# Forecast — FG safety stock

Status: implemented (2026-11-10, inline build without a plan; see Implementation record)
Owner modules: backend `apps/api/src/modules/application/forecast/` (Forecast FG read, settings, recipe BOM, RM planning), contract `packages/shared/src/forecast/`, frontend `apps/web/src/features/forecast/` (Forecast FG, Others, settings, recipe, RM)
Base path: `/api/app/forecast`
Files: [data](data.md) · [flow](flow.md) · [api](api.md) · [ui](ui.md)

## Purpose

The PPIC planner wants Forecast M1 of each FG to hold the stock that the stores and the warehouse
must keep. Safety Stock Toko exists today, but it is display only on Forecast FG and it reaches RM
as a separate line. This feature adds **Safety Stock Gudang**, moves Toko and Gudang into Forecast
M1 before the stock allocation, and makes the Sales History easier to read: a display filter and
month-over-month (MoM) percentages. The Safety Stock column then holds FC Safety only. With FG
Forecast active, RM gets its safety from that same number through the BOM. With FG Forecast
inactive, the BOM safety is the FG issuance mean of the Window Safety Stock months (D11). Every
help text states the formula that the code runs (R5).

## Codebase findings

- Exists: Forecast M1 gross = stored `final_forecast` (MODEL) or `base_forecast` (PERCENTAGE), else a preview from the ratios; then `allocateStock` gives `final_forecast`, `need_produce`, surplus, and covered-until (`apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts:55-85,156-158`; `apps/api/src/lib/planning/forecast.stock-allocation.utils.ts:22`).
- Exists: the MODEL gross M1 holds FC Safety. The run stores M1 `final_forecast` = base × (1 + (system safety ratio + manual safety ratio + month manual ratio) ÷ 100), and system safety ratio = FC Safety ÷ base M1 × 100. So base × system ratio ÷ 100 = FC Safety (`internal/forecast.run.shared.ts:186-188,447-456`; `apps/api/src/lib/planning/forecast.formula.utils.ts:38-44,57-79`).
- Exists: `total_demand` = `total_forecast` + `safety_stock` (FC Safety, `FGSafetyStock.safety_stock_quantity`) (`forecast.mapper.utils.ts:132-162`).
- Exists: FC Safety lives in `fg_safety_stocks`, one row per FG, month, and year. The FG read uses the row of M1 of the opened period; no row gives 0 (`forecast.mapper.utils.ts:113-115,132-134`; `internal/forecast.read.shared.ts:371-396`). Writers: the MODEL run (`forecast.run.shared.ts:593-608`), the PERCENTAGE run (`:575-590`), and the Others manual edit and safety percentage update (`internal/forecast.mutation.shared.ts:319-369,538-570`).
- Exists: FC Safety formulas. MODEL = Z-value × MAE × lead time factor; factor = √(lead time ÷ 30) when lead time is on, else 1; MAE = engine MAE, or |engine M1 − Sales M−1| when it is 0 (`forecast.formula.utils.ts:18-36`; `forecast.run.shared.ts:180-188`). The manual safety ratio does not change the quantity (`forecast.mutation.shared.ts:640-657`). PERCENTAGE = mean of the net forecast (after the opening stock at run time) of M1 to M`safety_window_months` × FG `safety_percentage` ÷ 100 (`forecast.percentage.engine.ts:128,233-243`). Others = mean issuance of the `safety_window_months` months before the period × percentage ÷ 100 (`forecast.mutation.shared.ts:77-103,538-548`).
- Exists: Safety Stock Toko = `loadForecastOutletSafetyStock`, the Outlet Sales file of M−1 of the period anchor (`shiftMonth(year, month, -1)`), Z from `forecast_settings.outlet_service_level` (`internal/forecast.outlet-safety-stock.shared.ts:16-40`). The FG read passes it as `safety_stock_outlet` for the regular and the Others tab (`internal/forecast.read.shared.ts:339,407,489,497`).
- Exists: Safety Stock Toko reaches RM. `loadBomProjection` puts it in `safety_stock_outlet` (`forecast/recipe/recipe-bom.shared.ts:74,115`). `convertFgAllocation` converts it through the recipe lines as its own line and adds it to `total_safety_stock` (`apps/api/src/lib/planning/recipe-bom.utils.ts:84-95`). RM planning adds it to the planning safety (`forecast/rm/internal/rm-planning.source.shared.ts:148`, `rm-planning.read.shared.ts:163-201`).
- Exists: the BOM safety line is `calculateBomSafety` = ROUND(sum of the last 3 issuance months ÷ 3 × FG `safety_percentage` ÷ 100). Percentage 0 gives 25% for Others and 0 for a regular FG (`recipe-bom.utils.ts:160-164`). The 3 months are fixed: the input is the last 3 of the 4 history months that end at M−1 (`recipe-bom.shared.ts:28,42-43,109-111`). Its only caller is `loadBomProjection`. The BOM path passes an empty safety map to `buildForecastResponse`, so it never reads `fg_safety_stocks` (`recipe-bom.shared.ts:88-95`).
- Exists: no BOM caller reads `fg_forecast_active`, so the fixed-3 safety runs in both modes (`recipe/recipe.service.ts:145,287`; `materials.service.ts:75`; `rm-planning.source.shared.ts:113`).
- Exists: RM mode. A regular RM uses `FG_BOM` when `fg_forecast_active` is true or the RM is in a valid anchor group; else `RM_ENGINE`. Others RM always use `RM_ENGINE` (`rm/internal/rm-forecast.read.shared.ts:632` list, `:696-697` detail). Valid anchor groups apply in both modes (`rm-planning.source.shared.ts:73`). So today the fixed-3 safety reaches every regular RM when FG Forecast is active, and only anchor group RM when it is inactive. Recipe BOM and materials show it in both modes.
- Exists: the RM screen shows the "Safety Stok" column (`FG_BOM` help) only with FG Forecast active. Inactive, it shows "Safety Stok (Avg {window}Bln)" for every row, anchor group RM included (`apps/web/src/features/forecast/rm/components/columns.tsx:218-238,305-320`).
- Exists: `safety_window_months` (Window Safety Stock) is 1–12, default 4 (`packages/shared/src/forecast/settings/settings.schema.ts:15`; `schema.prisma:506`).
- Exists: a valid anchor group lets no other FG recipe use a member RM (`rm/anchor-group/anchor-group.read.shared.ts:57-59`). So only the member FG line reaches a member RM.
- Exists: `loadBomProjection` callers: Recipe BOM (`recipe/recipe.service.ts:145,287`), materials (`recipe/materials/materials.service.ts:75`), RM planning (`rm/internal/rm-planning.source.shared.ts:113`), and the anchor group preview (`rm/anchor-group/anchor-group.service.ts:181`, which reads the forecast months only).
- Exists: the BOM path reads `gross_forecast` of the FG read and allocates opening FG stock; anchor group members keep the gross (`recipe-bom.shared.ts:88-98`). Member FG safety is replaced by the group percentage and their outlet safety is 0 (anchor-group BR14, `rm-planning.source.shared.ts:118-127`). The anchor RM safety adds the BOM safety line of non-member FG recipe lines on the anchor RM (anchor-group BR9, `rm-planning.source.shared.ts:304-312`).
- Exists: Sales History = `fg_issuances` of the N months that end at M−1; N = `forecast_settings.sales_history_months` (1–12, default 3) (`forecast.read.shared.ts:118-121,179-203`; `apps/api/prisma/schema.prisma:505`). The PERCENTAGE run uses the same N (`internal/forecast.run.shared.ts:731-734`). The MODEL run uses a fixed 14 months that end at M−1 (`forecast.run.shared.ts:54,999,1039-1041`). The contract caps `sales_history` at 12 (`packages/shared/src/forecast/forecast.schema.ts:139`).
- Exists: the stored `forecasts.need_produce` is written at run and frozen at finalize without any outlet safety (`internal/forecast.mutation.shared.ts:692-721`). Only the `sortBy=need_produce` order reads it. That order is grouped: forecast group keys first, then the value (`forecast.read.shared.ts:62-74,266-292`).
- Exists: the Toko map covers every product code of the M−1 Outlet Sales file. The read loads it once per request, after the page cut (`forecast.outlet-safety-stock.shared.ts:16-40`; `forecast.read.shared.ts:339`).
- Exists: Forecast FG list is paged, `take` 25 in the URL (`apps/web/src/features/forecast/use.forecast.ts:95,106`). With FG Forecast inactive it shows only code, name, Sales History, and MAPE (`components/columns.tsx:134-170`).
- Exists: reports. The FG `safety_stock` column is "TOTAL SAFETY STOCK" = FC + Toko; CSV writes the sum, print writes `formatSafetyStockBreakdown` "total (FC x + Toko y)"; the `safety_stock_outlet` column id writes nothing (`packages/shared/src/forecast/forecast-report.ts:26-28,50-53`). Print copies the breakdown (`apps/web/src/features/forecast/components/forecast-print.ts:243`). The report history months come from the settings (`forecast/forecast.service.ts:224`).
- Exists: header help texts ("?") and labels of Forecast FG differ from the code in five places; see [ui.md](ui.md#help-text-popovers) → Code differences (`apps/web/src/features/forecast/components/columns.tsx:210-213,315-318,355-358`).
- Affected (D1, D10): RM fields `safety_stock_outlet` and `total_safety_stock` on `ResponseForecastRmSchema`, the planning schema, the recipe BOM schema, and the materials schema; all are optional (`packages/shared/src/forecast/rm/rm-forecast.schema.ts:129-130`, `rm/rm-planning.schema.ts:25,91-92`, `recipe/recipe.schema.ts:56-57,64-65`, `recipe/materials/materials.schema.ts:38-39,60-61`). Consumers: [api.md](api.md#consumers-of-the-removed-rm-fields).
- Exists: settings contract and form. `outlet_service_level` is an option field (`packages/shared/src/forecast/settings/settings.schema.ts:7-8,17`; `settings/components/operational-settings-section.tsx:51-58`). PUT needs `forecast:settings`; GET accepts `forecast:read` or `forecast:rm:read` (`settings/settings.route.ts:37-43`). Each save writes a history snapshot (`settings.service.ts:186-205`; `history-snapshot-diff.tsx:55`).
- Reuse: a per-browser preference is a feature module with a versioned key and a Zod `safeParse` (`apps/web/src/features/outlet/safety-stock/safety-stock-preferences.ts:5-31`, `purchase/po/po-view-mode.ts:4-36`); hook `apps/web/src/hooks/use-local-storage.ts:4`. Jotai is not the pattern for it (FT07).
- Not affected: Prodev forecasts. No Prodev code calls `buildForecastResponse`, `loadBomProjection`, or `loadForecastOutletSafetyStock`. The RM engine run and the RM Others list (direct issuance) do not read the FG projection (`rm/internal/rm-forecast.read.shared.ts:354,498`).
- Not found: a MoM or percent-change helper in `apps/web/src`, `packages/shared/src`, or `apps/api/src/lib`.
- Recommendation: add Toko and Gudang inside `buildForecastResponse`, before `allocateStock`, so the FG list, the detail, the reports, and the BOM path read one value. `gross_forecast` M1 then includes them. One pure function computes Gudang. Remove the separate Toko line in `convertFgAllocation`. The BOM path reads `fg_forecast_active` and `safety_window_months` from the settings row that it loads for p. FG Forecast active: it reads the M1 `fg_safety_stocks` row in its existing batch. Inactive: `calculateBomSafety` takes N from the settings in place of the fixed 3. Return 13 Sales History months; the web filters them. Reason: one place per value prevents a double count (L026).

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Forecast user | Read Forecast FG and Others with Toko and Gudang in M1; use the display filter and MoM | `forecast:read` | all | planned |
| Forecast admin | Set the Safety Stock Gudang percentage | `forecast:settings` | all | planned |
| RM planner | Read RM Forecast, Recommendation, Recipe BOM, and materials with one Safety Stock (BOM safety line per mode × BOM, BR8) | `forecast:rm:read`, `forecast:recipe:read` | all | planned |

No new permission key. A system position passes every permission check. Do not use it to show a
403 or a hidden control.

## Scope

In scope:
- Safety Stock Gudang and its percentage in Forecast Settings.
- Toko and Gudang added to Forecast M1 before the stock allocation, in the FG read and the BOM path.
- Removal of the SS Outlet line and the Total Safety Stock column from RM planning, Recipe BOM, materials, and their reports (D1, D10).
- The BOM safety line per FG Forecast mode: active = FC Safety (D7, BR8a); inactive = FG issuance mean of the Window Safety Stock months (D11, BR8b). The fixed 3 months leaves the code.
- Safety Stock column of Forecast FG = FC Safety only, and help texts that state the code formulas (R5).
- `sortBy=need_produce` by the shown Need Produce (D9).
- Sales History display filter, the calculation-months label, and MoM chips on Forecast FG and Others.

Out of scope:
- A new formula for Safety Stock Toko or for FC Safety (BR19).
- A snapshot of the percentage at finalize (user decision D3).
- A display filter or MoM on RM screens.
- A Forecast Settings field that picks the BOM safety source (user decision D11).
- A change of the 25% Others fallback with FG Forecast inactive (BR8b).

## Business rules

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| BR1 | Safety Stock Gudang = ROUND(Sales M−1 × p ÷ 100), half up, in whole FG units. p is `forecast_settings` Safety Stock Gudang percentage: 0 (Nonaktif), 10, 20, 30, 40, 50, 60, or 70. p = 0 gives 0. | pure function + shared schema + DB CHECK | planned |
| BR2 | Sales M−1 = the FG issuance (`fg_issuances`, the Sales History source) of the month before M1 of the opened Forecast period. Example: the period starts in December → Sales of November. It is the last Sales History month. No issuance gives 0. The period decides M−1, not the wall clock. User decision D2. | service | planned |
| BR3 | Safety Stock Toko keeps its formula and source (Outlet Sales file of M−1). | service | implemented |
| BR4 | Forecast M1 gross = stored gross M1 + Safety Stock Toko + Safety Stock Gudang. M2–Mn do not change. The stock allocation runs after the addition. Need Produce = max(0, Forecast M1 gross − opening FG stock). | mapper | planned |
| BR5 | Toko and Gudang are computed on every read and never stored. `base_forecast`, `final_forecast`, `need_produce` (`forecasts` and `fg_safety_stocks`), FC Safety, and every snapshot keep values without them. The engines and the write paths never read a response value. | service | planned |
| BR6 | BR4 applies to every period, FINALIZED included. A change of p, of the M−1 issuance, or of the M−1 Outlet Sales file changes the shown M1, Total Fc, Total Demand, and Need Produce of a finalized period at once, with no run. User decision D3. | service | planned |
| BR7 | The Safety Stock column of Forecast FG shows FC Safety (`safety_stock`) only (R5). FC Safety does not change (BR19) and stays outside M1. Total Demand = Total Fc + FC Safety. Toko and Gudang are inside Total Fc, so they count once. | mapper + UI | planned |
| BR8 | RM in `FG_BOM`, Recipe BOM, and materials: month need = Σ FG net month forecast (after BR4) × recipe line. Safety = Σ BOM safety line of the FG × recipe line. `forecast_settings.fg_forecast_active` picks the BOM safety line: BR8a (active) or BR8b (inactive). No Forecast Settings field picks it. The fixed 3-month mean leaves the code. The SS Outlet line is removed. RM shows one Safety Stock and no Total Safety Stock (D10). User decisions D1, D7, D11. | BOM path | planned |
| BR8a | FG Forecast active: BOM safety line = FC Safety, the `fg_safety_stocks` row of the FG for M1 of the BOM period. It is the same row that the Forecast FG screen shows. An FG without that row gives 0. Others FG get their FC Safety; percentage 0 gives 0 (no 25% fallback). User decision D7. | BOM path | planned |
| BR8b | FG Forecast inactive: BOM safety line = ROUND(sum of FG issuance of the N months that end at M−1 of the BOM period ÷ N × FG safety percentage ÷ 100). N = `safety_window_months` (Window Safety Stock, 1–12). A month without issuance counts as 0. Percentage 0 gives 0 for a regular FG and 25% for Others (today's fallback, kept). It shows on Recipe BOM, materials, and anchor group RM; a regular RM uses `RM_ENGINE` (BR11). User decision D11. | BOM path | planned |
| BR9 | Anchor group members get no Toko and no Gudang in RM planning and in the group preview, so anchor-group BR7 and BR14 keep their results. Member safety keeps the group percentage (anchor-group BR14). Non-member FG follow BR8; see Open questions for the anchor RM. User decision D8. | RM planning source | planned |
| BR10 | BR1–BR8 apply to every FG of the Forecast FG read: regular and Others (`is_others`), MODEL and PERCENTAGE. Prodev forecasts and `NEW_LAUNCHING` FG do not use this read and do not change. | service | planned |
| BR11 | With FG Forecast inactive, a regular RM outside a valid anchor group uses `RM_ENGINE`. It gets no Toko, no Gudang, and no BOM safety line. Recipe BOM, materials, and anchor group RM keep the BOM path (BR8b, BR9). The FG list keeps its audit columns; BR13–BR15 still apply. | service + UI | planned |
| BR12 | `sortBy=need_produce` orders by the shown Need Produce (BR4), inside the existing forecast group order. The stored `need_produce` column is not read for the order. The page is cut after the order. Design: [flow.md](flow.md#need-produce-sort). User decision D9. | service | planned |
| BR13 | The Sales History display filter has 3, 6, and 12 months, default 3. The browser keeps it in localStorage; an invalid value gives 3. It changes only the shown months. It never changes a calculation, an API query, or a stored value. The header shows the months that the calculation reads: PERCENTAGE `sales_history_months`, MODEL 14 months (fixed in the run), Others the Window Safety Stock months. | web | planned |
| BR14 | The FG read returns 13 Sales History months (M−13 to M−1) for every FG, for any setting. The engine window and the BOM history keep their own month counts. | service | planned |
| BR15 | MoM of month m = (Sales m − Sales m−1) ÷ Sales m−1 × 100, one decimal. Sales m−1 ≤ 0 shows "—". A rise shows "▲ +x,x%" in the success token. A fall shows "▼ −x,x%" in the destructive token. Zero shows "0,0%" muted. One shared pure function computes it. | shared helper + web | planned |
| BR16 | CSV and print of Forecast FG and Others show the Sales History months of the display filter. The Safety Stock column holds FC Safety only. Toko and Gudang have their own columns, labeled as parts of M1. `formatSafetyStockBreakdown` is removed. RM, Recipe BOM, and materials reports show one Safety Stock column (D10). Columns: [api.md](api.md#report-columns). | report + web | planned |
| BR17 | Only `forecast:settings` changes p. Each change writes the activity log and a settings history snapshot with the old and the new p. | route + service | planned |
| BR18 | Help texts ("?" popovers, tooltips, inline labels) and report labels state the formula that the code runs. Each formula has one owner rule; ui.md names that rule beside each text. A change of a formula changes its rule and its texts in the same branch. Texts: [ui.md](ui.md#help-text-popovers). | UI + report | planned |
| BR19 | FC Safety keeps its formulas. MODEL = Z-value × MAE × lead time factor; it does not use the Window Safety Stock. PERCENTAGE = mean net forecast of M1 to M`safety_window_months` at run time × FG safety percentage ÷ 100. Others = mean issuance of the `safety_window_months` months before the period × safety percentage ÷ 100. The write path stores it in `fg_safety_stocks`. Toko and Gudang never enter it. | engines + mutation | implemented |

## Acceptance criteria

Common data for AC1–AC5: method PERCENTAGE; period starts November 2026; stored gross M1 1,000
and M2 900; Sales M−1 (Oktober 2026) 800; p 20; Toko 120; FC Safety of the M1 row 200 (Window
Safety Stock 4); recipe line 0,05 per pcs without size; issuance Juli 350, Agustus 700, September
750, Oktober 800; FG `safety_percentage` 20. FG Forecast is active unless the AC says inactive.

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Opening stock 500. Then Gudang = 160, M1 gross = 1,280, M1 final = 780, Need Produce = 780, M2 final = 900, Total Fc = 1,680, Safety Stock = 200, Total Demand = 1,880. The stored `need_produce` and `final_forecast` do not change. | service test |
| AC2 | Opening stock 2,000 (larger than M1). Then M1 final = 0, Need Produce = 0, M2 final = 180, surplus = 720, covered until M1. With p 0 and without Toko (old rule): M2 final 0, surplus 1,000, covered until M2. | service test |
| AC3 | AC1 in RM, FG Forecast active (BR8a). Then RM M1 = floor(780 × 0,05) = 39, M2 = 45, Safety Stock = floor(200 × 0,05) = 10. No SS Outlet and no Total Safety Stock. Old rule: M1 25, Safety Stock floor(150 × 0,05) = 7 (`calculateBomSafety`: mean 750 × 20%), SS Outlet 6, Total Safety Stock 13. M1 plus safety grows from 38 to 49: Gudang 160 × 0,05 = 8, plus safety 10 − 7 = 3. | service test |
| AC4 | AC2 in RM. Then RM M1 = 0, M2 = floor(180 × 0,05) = 9, Safety Stock = 10 (old rule: 0, 0, and 7). | service test |
| AC5 | Sales M−1 805, p 30. Then Gudang = 242 (241,5 rounds up). p Nonaktif gives Gudang 0. No issuance in M−1 gives 0. | unit test |
| AC6 | A FINALIZED period with p 20. When p changes to 30. Then the next read shows M1 gross +80; no forecast row changes; the settings history shows 20 → 30 with the actor. | service + route test |
| AC7 | An anchor group member FG with Toko 50 and p 20. Then its member RM need and the anchor need equal the values before this feature. | service test |
| AC8 | An Others FG with the AC1 data. Then the Others read returns the AC1 values. A Prodev projection need does not change. | service test |
| AC9 | FG Forecast inactive and an `RM_ENGINE` RM. Then its RM read equals the read before this feature. | service test |
| AC10 | Method PERCENTAGE, settings `sales_history_months` 6, no stored filter. Then 3 Sales History cells and the label "Perhitungan memakai 6 bln (Riwayat Penjualan) · tampil 3 bln" show. Method MODEL: the label is "Perhitungan Model memakai 14 bln · tampil 3 bln". Pick 12: 12 cells; reload keeps 12; no new API request. Stored value "99": 3 cells. | UI test |
| AC11 | Sales Juli 0, Agustus 400, September 380, Oktober 380, filter 3. Then the cells are Agustus, September, Oktober. Agustus shows "—" (Juli is 0 and not shown). September shows "▼ −5,0%". Oktober shows "0,0%". | UI + unit test |
| AC12 | AC1 data. Then the M1 cell shows "780" and, without hover, the text "termasuk Toko 120 + Gudang 160". The header reads "Safety Stock FC" and the cell shows "200" with no second line. With Toko and Gudang both 0, the M1 extra text is hidden. | UI test |
| AC13 | Settings form shows Nonaktif, 10%–70%. After deploy the value is Nonaktif. PUT with 35 → 422. A user without `forecast:settings` → 403. | route + UI test |
| AC14 | AC1 data. Then CSV and print show the same Sales History months, M1, Need Produce, and Total Demand as the screen, and the columns SAFETY STOCK FC 200, SS TOKO (DI M1) 120, SS GUDANG (DI M1) 160. RM, Recipe BOM, and materials reports show one Safety Stock column (10 in AC3), with no SS Outlet and no Total Safety Stock. An RM report request with the column `total_safety_stock` → 422. | route + UI test |
| AC15 | Every text in [ui.md](ui.md#help-text-popovers) → Help text renders as written, with its placeholders filled. PERCENTAGE with Window Safety Stock 4: the Safety Stock FC formula reads "Safety Stock FC = rata-rata Forecast setelah stok M1–M4 × %Safety FG ÷ 100". MODEL: it reads "Safety Stock FC = Z-value × MAE × Faktor Lead Time", and the description says that Model does not use the Window Safety Stock. | UI test |
| AC16 | An Others FG with `safety_percentage` 0, issuance 400 per month, no `fg_safety_stocks` row for M1, and recipe line 0,05. FG Forecast active: its RM Safety Stock part = 0 (old rule: 25% × 400 = 100 → 5). A regular FG without the row also gives 0. FG Forecast inactive, Window Safety Stock 4: the 25% fallback stays, ROUND(1.600 ÷ 4 × 25 ÷ 100) = 100 → 5 on Recipe BOM and materials. | service test |
| AC17 | FG A, B, and C in one forecast group, opening stock 0, stored `need_produce` 500, 400, 300; Toko + Gudang 0, 0, 300. `sortBy=need_produce`, `sortOrder=desc`, `take` 2. Then page 1 = C (600), A (500) and page 2 = B (400). The query count is the same for 3 FG and for 300 FG. | service test |
| AC18 | AC1 data, FG Forecast inactive, Window Safety Stock 4 (BR8b). Then the BOM safety line = ROUND((350 + 700 + 750 + 800) ÷ 4 × 20 ÷ 100) = 130. The Recipe BOM and materials Safety Stock = floor(130 × 0,05) = 6. Old rule (fixed 3 months): ROUND(2.250 ÷ 3 × 20 ÷ 100) = 150 → 7. Window Safety Stock 3 gives 150 → 7. No issuance in Juli: ROUND(2.250 ÷ 4 × 20 ÷ 100) = 113 → 5. A regular RM outside an anchor group reads neither number (AC9). | service test |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Tampered percentage | PUT settings with 35, 100, −10, or "20" | 422; the DB CHECK also rejects a value outside the list | S10, H02, D13 | route test | planned |
| AB2 | Change without the key | PUT settings without `forecast:settings` | 403; the value stays | S01 | route test | planned |
| AB3 | Silent change of a finalized period | An actor with `forecast:settings` raises p to grow Need Produce of a finalized period | Accepted by design (D3). The activity log and the settings history name the actor, the old p, and the new p | S02, BR6, BR17 | route test | planned |
| AB4 | Cross-scope read | Not applicable: settings and forecasts belong to no warehouse, outlet, or client scope | — | S09 | N/A | planned |
| AB5 | Tampered localStorage | A script stores 999 or markup as the filter value | The parse fails, the filter shows 3, nothing goes to the API, React renders text only | FT03, FS03 | logic test | planned |
| AB6 | Double count by a write path | A write path stores a response M1 that holds Toko and Gudang | Stored rows stay without them after a read, a manual update, and a finalize | BR5 | service test | planned |
| AB7 | Overflow by legal inputs | A very large Sales M−1 × 70% through the recipe | The BOM magnitude guard returns 400; no partial response | BR8 | service test | planned |
| AB8 | Expensive sort | Repeated `sortBy=need_produce` requests on a large period | The candidate set has a bound; above it → 400 with no partial page. The query count does not grow with the FG count | D09, D10, BR12 | service test | planned |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| H06 | Additive FG fields for Gudang and its percentage and for the M1 addition. `sales_history` may hold 13 months. `gross_forecast` M1 includes Toko and Gudang. RM, recipe, and materials responses stop sending the optional `safety_stock_outlet` and `total_safety_stock`. The RM report column keys `safety_stock_outlet` and `total_safety_stock` are removed. `apps/web` changes in the same branch. See [api.md](api.md) | D1 and D10 remove them; only `apps/web` consumes these responses |
| D01, D13 | One migration adds the percentage column to `forecast_settings`, default 0, with a named CHECK on the allowed values. No backfill | Data-preserving (D4) |
| D09 | The read loads p once per request. Sales M−1 comes from the issuance query that already runs. The BOM path reads `fg_forecast_active` and N from the same settings row. Active: it loads the M1 `fg_safety_stocks` rows in one batch query. Inactive: the existing issuance query covers the N months. The `need_produce` sort uses a fixed number of batch queries for all candidates | No N+1 |
| J02 | n/a: no job | Read-time computation |
| D10, FD04 | Forecast FG and Others lists stay paged (`take` 25). The display filter is not list state and stays out of the URL. The `need_produce` sort computes the order for all candidates up to a bound, then cuts the page | User asked for localStorage (R1); the sort follows the shown value (D9) |
| FT07, FT03 | The filter uses a feature preference module with a versioned key and `safeParse`, not jotai | Repo pattern for a per-browser preference |
| FS02 | Only the display filter goes to Web Storage. It is not auth data | Tokens never go to Web Storage |
| S01 | Reuse `forecast:read`, `forecast:settings`, `forecast:rm:read`, `forecast:recipe:read` | The settings route already gates PUT |
| FU02, DS-A05 | MoM uses `success`, `destructive`, and `muted-foreground` tokens with a sign and an arrow | Color is not the only signal |

## Decisions

User answers of 2026-11-10 (question batch through the orchestrator):

- D1: Toko and Gudang reach RM only through Forecast M1 × BOM. The SS Outlet × BOM line is removed. RM = (Forecast M1 with Toko and Gudang) × BOM + BOM safety line × BOM (BR8).
- D2: Sales M−1 is the month before M1 of the Forecast period, the same anchor as Safety Stock Toko. Source: FG issuance, not the Outlet Sales file (BR2). Confirmed by the user on 2026-11-10: it follows the opened Forecast period, not the wall-clock month (period starts December → Sales of November).
- D3: Toko and Gudang are computed live and added to gross M1 before the stock allocation. Stored `base_forecast` does not change. Finalized forecasts change too (BR5, BR6).
- D4: options Nonaktif (0) and 10–70 in steps of 10; Nonaktif after deploy; one column with default 0 ([data.md](data.md)).
- D5 (orchestrator default): display filter 3, 6, 12 months, default 3, per browser, display only (BR13, BR14).
- D6 (orchestrator default): MoM formula, "—" for a previous month of 0, one extra month from the API, tokens with a sign and an arrow (BR14, BR15).

User requirement and answers of 2026-11-10 (second batch):

- R5: the Safety Stock column of Forecast FG shows FC Safety only. Every "?" text states the formula that the code runs (BR7, BR18).
- D7: RM safety = FC Safety of Forecast FG × BOM. It replaces the "BOM safety line × BOM" term of D1. The FC Safety formulas do not change (BR8a, BR19). Amended by D11: D7 holds with FG Forecast active only. `calculateBomSafety` stays for FG Forecast inactive, with N months in place of the fixed 3.
- D8: anchor group members get no Toko and no Gudang in RM (BR9).
- D9: the `need_produce` sort follows the shown Need Produce, in this branch (BR12).
- D10: RM screens, Recipe BOM, materials, CSV, and print show one column "Safety Stock". SS Outlet and Total Safety Stock are removed (BR8, BR16).

User answer of 2026-11-10 (third batch; it refines D7 and adds no setting):

- D11: `forecast_settings.fg_forecast_active` picks the source of the BOM safety line. Active: FC Safety of Forecast FG × recipe line (D7, BR8a). Inactive: mean FG issuance of the last N months × FG safety percentage × recipe line, N = `safety_window_months` (BR8b). The fixed 3 months leaves the code in both modes. The user dropped a Forecast Settings field for this choice.

## Implementation record (2026-11-10)

The user chose an urgent inline build: one session, no plan, no DESIGN or PLAN review loop after
round 1 ([review](../../../reviews/2026-11-10-forecast-fg-safety-stock-design-r1.md)). This record
closes the open items below and lists where the code differs from the earlier text of these docs.
Where this record and an earlier section disagree, this record is correct.

User decisions that close the open items:

- UD12 (anchor RM): the safety of non-member FG recipe lines on an anchor RM follows the mode like
  every other RM (BR8a active, BR8b inactive). Member numbers do not change.
- UD13 (MODEL): fixed in this branch. A MODEL forecast holds FC Safety inside Forecast M1, so with
  FG Forecast active the BOM safety line of that FG is 0. Rule in code: the FG is not Others and its
  M1 forecast row is not PERCENTAGE (`forecast/recipe/recipe-bom.shared.ts`). PERCENTAGE and Others
  keep FC Safety apart from M1 and use the FC Safety line. Forecast FG Total Demand for MODEL still
  adds FC Safety to a Total Fc that holds it: not changed here, follow-up.
- UD14 (Others, percentage 0): FG Forecast active gives RM safety 0 without an FC Safety row; the
  25% fallback stays only with FG Forecast inactive.
- UD15 (help text source): Recipe BOM and materials responses carry `safety_source`
  (`FORECAST` or `AVG_SALES`) and `safety_window_months`. No permission change.

Differences from the earlier text:

- Contract fields `safety_stock_outlet` and `total_safety_stock` on the RM, planning, Recipe BOM,
  and materials responses, and their report column keys, are NOT removed. They stay optional and
  deprecated: the outlet line is always 0 and the total equals `safety_stock`. The screens, the
  Recipe report request, and the default exports no longer show them. A request that names the old
  report keys still gets 200, not 422. Removal of the dead fields is a follow-up.
- Forecast FG report columns: `safety_stock` = "SAFETY STOCK FC"; `safety_stock_outlet` =
  "SS TOKO (DI M1)"; new `safety_stock_warehouse` = "SS GUDANG (DI M1)". The web adds the two M1
  columns after Safety Stock FC in CSV and print.
- Sales History months: the screen list and detail return 13 months. Reports and exports keep the
  `sales_history_months` of Forecast Settings; they do not follow the display filter (BR16 text).
- The M1 note on screen reads "+Toko x" and "+Gudang y" under the M1 cell, with the legend
  "M1 sudah termasuk Safety Stock Toko + Gudang" in the Forecast header.
- The calculation label reads "Perhitungan memakai rata-rata N bln (Pengaturan Forecast)"; MODEL
  reads "Perhitungan Model memakai histori 14 bln".
- With FG Forecast inactive, an `RM_ENGINE` RM gets no Safety Stock Toko: its former outlet line is
  0 and nothing replaces it (BR11).
- Month field `safety_addition` is optional in the contract; an absent value reads as 0.

Tests that hold the numbers: `apps/api/src/test/forecast/forecast.mapper.test.ts` (AC1, AC2, AC5),
`forecast.safety-addition.test.ts` (list, detail, finalized period, 13 months, sort),
`recipe/recipe-bom.shared.test.ts` (BR8a, BR8b, MODEL, Others, anchor members),
`rm/rm-planning.read.test.ts` (Toko counted once in RM), `settings/settings.routes.test.ts` (AB1,
AB2, history), `apps/web/src/test/forecast/sales-history-view.test.ts` (BR13, BR15, AB5), and
`components/columns.test.tsx` (AC11, AC12).

Shared Forecast FG horizon (user request 2026-11-10, branch `feature/forecast-fg-safety-followup`):

- The horizon of the Forecast FG page is one shared value for every viewer, like the horizons of
  the RM Recommendation page. It lives in `forecast_settings.fg_horizon_months` (1–12, default 4, CHECK).
  The page no longer reads a `horizon` of its URL.
- New permission key `forecast:horizon-settings` (depends on `forecast:read`). A holder changes the
  horizon in place on the Forecast FG page (auto-save); every other viewer sees the select disabled.
  The migration grants the key to every role that holds `forecast:adjust`.
- Endpoint `PUT /api/app/forecast/settings/horizon` (`forecast:horizon-settings`), body
  `fg_horizon_months`. It writes the activity log. `GET /api/app/forecast/settings` returns the value.
  The global settings form (`PUT /api/app/forecast/settings`, `forecast:settings`) never writes it.
- Not changed: Forecast Others keeps its own horizon in the URL; reports and exports send the horizon of
  the screen; the run dialog keeps its own horizon field.
- ASSUMPTION: the grant goes to holders of `forecast:adjust` (the Recommendation migration used
  `forecast:rm:adjust` the same way). A role with `forecast:read` only can no longer change the horizon.
- Tests: `settings/settings.routes.test.ts` ("Forecast FG horizon: own key, shared value, 1–12, …"),
  `migration/forecast-fg-horizon-setting.test.ts`, web `use.forecast.test.tsx`,
  `settings/use.settings.test.tsx`, `settings/settings.service.test.ts`, `components/forecast-list.test.tsx`.

RM Sales History months (user request 2026-11-10, same branch):

- Forecast RM and Recommendation RM showed the `sales_history_months` of Forecast Settings (1 month
  in the user's data). They now show the months of the Forecast FG display filter: the same
  per-browser preference (`forecast.sales-history.view.v1`), changed only on the Forecast FG page.
- `GET /api/app/forecast/rm` and `GET /api/app/forecast/rm/:rm_slug` return 13 Sales History months
  on the screen read. RM reports and exports keep the Forecast Settings months. Contract:
  `sales_history` maximum 12 → 13 on `ResponseForecastRmSchema`.
- The RM screens have no select and no MoM chips; the header says where the months are set.

Reports follow the display filter (user decision 2026-11-10, closes the first question of issue #231):

- CSV and print of Forecast FG, Forecast Others, Forecast RM, and Recommendation RM show the Sales
  History months that the screen shows. The web sends the display filter as the optional
  `sales_history_view` (1–12) in the report request and in the export query. Without the field a
  report keeps the `sales_history_months` of Forecast Settings, so an older client is not broken.
- The field changes only the Sales History columns of a report. It never changes a calculation.
- This replaces the earlier lines of this record that say reports keep the settings months.

Review and visual check (2026-11-10, after the merge of PR #227):

- CODE review of `f6966ba4` by Codex `gpt-6-luna`: APPROVED on three slices, no finding
  ([record](../../../reviews/2026-11-10-forecast-fg-safety-stock-code-branch-r1.md)).
- Browser check on a copy of the local development database, system account, 1680×1000 and
  2300×900: Forecast FG (filter, label, MoM, M1 note and tooltip, filter kept after reload),
  Forecast Settings (Safety Stock Gudang field), Recommendation RM and Recipe BOM (one Safety Stock
  column). Result: pass after two fixes on `feature/forecast-fg-safety-followup`: the Sales History
  column was about twice its old width, and the Recipe BOM Safety Stock showed decimals with a
  clipped caption. Forecast Others: not checked, the data set has no Others FG.

Release note (deploy-time number changes):

- Need Produce of every FG with Safety Stock Toko above 0 rises at deploy (Toko moves into M1).
  Safety Stock Gudang starts at Nonaktif and changes nothing until a percentage is saved.
- FG Forecast active: every `FG_BOM` RM Safety Stock changes (FC Safety × BOM in place of the
  3-month issuance mean); a MODEL FG gives 0; an Others FG with percentage 0 loses the 25% fallback.
- FG Forecast inactive: Recipe BOM, materials, and anchor RM Safety Stock use N =
  `safety_window_months` in place of 3 months; `RM_ENGINE` RM lose the outlet line.

## Open questions

Closed on 2026-11-10 by the Implementation record above: the three "Open" items and every item
marked "owner: user" (the user accepted the listed defaults). The list stays as the design history.

- Risk: D4 holds for Gudang only. The Toko move (R3, D1) changes Need Produce and RM need at deploy for every FG with Toko above 0. — owner: user, blocks: release note.
- Risk (D7, FG Forecast active): every `FG_BOM` RM, Recipe BOM, and materials Safety Stock changes at deploy, from the 3-month issuance mean × percentage to FC Safety × BOM. Others FG with percentage 0 lose the 25% fallback and give 0 (AC16). An FG without an M1 `fg_safety_stocks` row (no run for the period) gives 0. Net Stock, Recommendation, and Work Order suggestions move with it. — owner: user, blocks: release note.
- Risk (D11, FG Forecast inactive): with N = 4 (the default Window Safety Stock), the Recipe BOM, materials, and anchor group RM Safety Stock change at deploy. The mean reads 4 months in place of 3 (AC18: 7 → 6). N = 3 keeps today's numbers. After deploy, a change of the Window Safety Stock changes these numbers at the next read, with no run. — owner: user, blocks: release note.
- Open (D7, MODEL): the MODEL gross M1 already holds FC Safety through the system safety ratio (`forecast.run.shared.ts:447-456`; `forecast.formula.utils.ts:38-44,65-79`). M1 × BOM reaches RM (`recipe-bom.shared.ts:96-98`), and D7 adds FC Safety × BOM as the safety. So MODEL counts FC Safety twice in RM. Forecast FG does the same today: Total Demand = Total Fc + FC Safety (`forecast.mapper.utils.ts:70-71,162`). Options: accept it; give MODEL an RM safety of 0; or take the system ratio out of M1. Not decided. The user's deployment runs PERCENTAGE. This applies to FG Forecast active only: with FG Forecast inactive, the BOM safety line is the issuance mean (BR8b) and holds no FC Safety. — owner: user, blocks: the MODEL part of the BOM task.
- Open (D7, D11, anchor RM): valid anchor groups apply in both modes (`rm-planning.source.shared.ts:73`). Member numbers do not change in either mode. Member safety is the group percentage (anchor-group BR14), and no other FG recipe uses a member RM (`anchor-group.read.shared.ts:57-59`). The anchor RM safety adds the BOM safety line of non-member FG recipe lines on the anchor RM (`rm-planning.source.shared.ts:312`; anchor-group BR9). Example: one non-member FG with the AC1 data and a line 0,05 on the anchor RM. Today, both modes: floor(150 × 0,05) = 7. If the line follows the mode: active floor(200 × 0,05) = 10 (BR8a); inactive floor(130 × 0,05) = 6 (BR8b). Options: the line follows the mode, or it uses BR8b in both modes (6). Not decided. After the answer, anchor-group BR14 ("Non-member FG keep their BOM safety and outlet safety") needs new text. — owner: user, blocks: the anchor part of the BOM task.
- Open (D11, help text source): Recipe BOM and materials need the mode and N to show R1 and R6 ([ui.md](ui.md#rm-recipe-bom-and-materials-1)). They do not read the settings today. GET settings accepts `forecast:read` or `forecast:rm:read`, not `forecast:recipe:read` (`settings/settings.route.ts:37-43`). Options: an additive response field with the mode and N that the read used (recommended: the text matches the number, no permission change); or `forecast:recipe:read` on GET settings. Not decided. — owner: user, blocks: the contract lock of the recipe and materials responses.
- ASSUMPTION (D7): MODEL keeps its FC Safety formula (BR19). — owner: user.
- ASSUMPTION (D11): BR8b divides by N; a month without issuance counts as 0; rounding stays as today (ROUND per FG, floor per recipe line). — owner: user.
- ASSUMPTION (D11): the Recipe BOM history columns keep their 4 months; only the BR8b mean reads N months (BR14). — owner: user.
- ASSUMPTION (D9): the candidate bound of the sort is 50,000 rows, the same cap as the reports; above it → 400. — owner: user.
- ASSUMPTION (BR13): the MODEL label shows the fixed 14 months; the Others label shows the Window Safety Stock months. — owner: user.
- ASSUMPTION (R5): the Safety Stock FC cell has no Toko and Gudang line; the M1 cell shows them. — owner: user.
- ASSUMPTION (D5): the filter has 3, 6, and 12 months, default 3, per browser, display only. — owner: user.
- ASSUMPTION (D6): MoM formula, "—" for a previous month of 0, and one extra month from the API. — owner: user.
- ASSUMPTION (BR10): Others FG get Toko and Gudang like regular FG. — owner: user.
- ASSUMPTION (BR16): CSV and print show no MoM. — owner: user.
