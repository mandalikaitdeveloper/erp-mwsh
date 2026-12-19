> History note (S12b, 2026-12-18): this file uses terms of the old FG and RM masters ("Daftar Produk", "Daftar RM", RM barcode, FG code, paired RM). S12 removes those masters. Read each hit of these terms as history. Items replace them (`docs/modules/item/`).

# Forecast — RM safety for Model FG

Status: implemented on `bugfix/rm-model-safety-line`; discovery Ready 2026-11-30
Owner modules: backend `apps/api/src/modules/application/forecast/` (Recipe BOM projection, RM planning), frontend `apps/web/src/features/forecast/` (help texts)
Base path: `/api/app/forecast`
Plans: [2026-11-30-rm-model-safety](../../../plans/2026-11-30-rm-model-safety.md)
Files: [ui](ui.md) · [api](api.md) · [data](data.md) · [flow](flow.md)

## Purpose

With FG Forecast active, the BOM projection separates safety from the first month of a regular Model FG.
RM planning converts this safety through the recipe and deducts it from planning stock.
Forecast FG continues to read the stored forecast.

## Problem and impact

The problem and its two causes below describe the behavior at the track fork (`cc963c0da`).

- Problem: with FG Forecast active, Forecast RM shows Safety Stock 0 for an RM whose FG all use
  Model. Example: GODDESS (WFO-GOD) and ODYSSEY (MFO-ODY), period 11/2026, group FFO. Forecast FG
  shows Safety Stock FC 70 and 37 for Model FG in the same period. Komposisi bahan shows
  Safety Stock × BOM 0. The planner reads this as a missing buffer.
- Cause: BR8a of [fg-safety-stock](../fg-safety-stock/README.md) gives a non-Others FG with a
  Model M1 row a safety line of 0, because M1 holds its FC Safety. The buffer is in Needs Buy M1,
  not in the Safety Stock column. Net Stock = Stok fisik − Safety Stock therefore equals Stok fisik.
- Second cause: the safety is inside M1 only when M1 is the first month of the run
  (`is_actionable`). When the opened period starts later than the run, M1 holds no safety and
  the safety line is still 0. Then the buffer is lost.
- Who: RM planners (PPIC, purchasing) on Forecast RM, Recommendation, Komposisi bahan, and materials.
- Outcome: the Model safety shows in the RM Safety Stock column and reduces Net Stock. The stock
  itself does not change. The safety counts once.
- Success signal: in AC1 and AC14, the sum of the RM need and the RM Safety Stock equals the value
  before the change. The total can change in these cases: M1 not the first month of its run
  (AC6, the safety comes back), FG stock above the demand (AC7), a Final M1 below S (AC4),
  rounding (AC17), a legacy negative Final (AC18), and an RM need override, which wins over the
  source need (`rm/internal/rm-planning.utils.ts:16`).
- Non-goals: a new safety formula (the user chose the Model FC Safety after the best-practice
  check), Forecast FG screen values, stored forecast rows, PERCENTAGE FG, FG Forecast inactive
  (BR8b), Others FG, FG read as anchor group members, `RM_ENGINE` RM.
- Affected data: read only. `forecasts` (`base_forecast`, `final_forecast`, `is_actionable`,
  `model_used`) and `fg_safety_stocks` (`safety_stock_quantity`, `safety_stock_ratio`,
  `additional_ratio`). No write path changes.

## Codebase findings

Discovery recorded these observations and source locations before implementation. [Flow](flow.md) describes the integrated behavior.

- Exists. `model_used` stores a concrete model (`LINEAR_REGRESSION`, `HOLT_WINTERS`, … `AUTO`) or
  `PERCENTAGE` (`packages/shared/src/enums.ts:33-44`). `MODEL` is a method of the settings, not a
  stored value (`enums.ts:60`). A Model row is a row whose `model_used` is not `PERCENTAGE`, as in
  `recipe/recipe-bom.shared.ts:165` and `internal/forecast.mapper.utils.ts:185`.
- Exists. A Model run marks only the first month of the run as `is_actionable`
  (`internal/forecast.run.shared.ts:209-218`). It builds the stored Final with
  `resolveFinalForecast` (`forecast.run.shared.ts:452-460`, stored at `:496-511`). For the first
  month, Final = max(0, Base × (1 + (% sistem + % manual + Manual Ratio) ÷ 100)); later months get
  the Manual Ratio only (`lib/planning/forecast.formula.utils.ts:66-88`).
- Exists. Safety FC Model = Z × MAE × lead time factor; the factor is 1 when lead time is off
  (`forecast.formula.utils.ts:27-36`). The run writes the same Safety FC into `fg_safety_stocks` for
  every month row it writes (`forecast.run.shared.ts:564-573`, `:595-611`). % manual is set only on
  the first month.
- Exists. A planner sets Final M1 as an absolute value through `PATCH /forecast/manual-update`
  (`forecast.route.ts:51-65`, `internal/forecast.mutation.shared.ts:391-393`). % manual has
  `PATCH /forecast/safety-ratio` (`forecast.route.ts:66-76`), bound −100 to 999.99
  (`packages/shared/src/forecast/forecast.schema.ts:41`). Both need `forecast:adjust`. A forecast
  row can exist without an `fg_safety_stocks` row (`forecast.mutation.shared.ts:594-616`).
- Affected. `loadBomProjection` gives the safety line 0 when the M1 row is not PERCENTAGE. It does
  not check `is_actionable` (`recipe/recipe-bom.shared.ts:163-172`). It reads only
  `safety_stock_quantity`, in one query for all FG of the call (`recipe-bom.shared.ts:112-118`).
- Affected. The PS1 paired line reads the gross forecast from the same array as the net path
  (`recipe-bom.shared.ts:148-157`). Its FG stock moves to the RM as planning stock
  (`rm/internal/rm-planning.paired-stock.shared.ts:54`, `:60-69`).
- Affected callers of `loadBomProjection`:
  - RM planning source (`rm/internal/rm-planning.source.shared.ts:123`). It feeds the Forecast RM
    list, the detail `GET /forecast/rm/:rm_slug` (`rm/internal/rm-forecast.read.shared.ts:817-851`),
    the planning report (`rm/rm-forecast.service.ts:125-129`, `rm/internal/rm-planning.report.shared.ts:26-45`),
    and the `need_produce` sort (`rm/internal/rm-planning.scope.shared.ts:303-339`).
  - Recipe list and Recipe reports (`recipe/recipe.service.ts:136`, `:278`).
  - Materials (`recipe/materials/materials.service.ts:75`, totals and stock gap at `:109-127`).
  - Anchor preview, two paths: the planning source (`rm/anchor-group/anchor-group.service.ts:171-177`)
    and a direct member read (`:181-187`). The planning source adds the non-member need to the anchor
    need (`rm-planning.source.shared.ts:324-332`).
- Exists. Anchor membership is per read: the caller passes `grossFgIds`. RM planning passes the
  members of the valid groups that the requested RM touch (`rm-planning.source.shared.ts:80-85`,
  `:119-125`). The anchor preview passes all its members. Recipe and materials pass none. A member
  FG gets the gross forecast and the group % safety on every line of that read (`:126-136`). The
  group % safety is ROUND(mean gross forecast over the member cover horizon × % ÷ 100) (`:198-209`).
  A member RM uses paired FG stock × recipe multiplier as planning stock (`:267-275`).
- Exists. A group is valid only when each member FG recipe holds its member RM and no other RM
  than the anchor RM; the anchor line is optional (`rm/anchor-group/anchor-group.read.shared.ts:50-55`).
  `loadValidAnchorGroups` drops an invalid group (`:249-253`); the preview answers 409 for one
  (`rm/anchor-group/anchor-group.service.ts:165-167`). So in RM planning a member FG has no line
  outside its group, and every read that reaches a member line loads the group.
- Exists. The `need_produce` sort reads the candidates in batches of at most 1,000, with horizon 2,
  before pagination (`rm/internal/rm-planning.scope.shared.ts:315-320`, `:338-339`). The page values
  come from a second read of the page RM with the request horizon
  (`rm/internal/rm-forecast.read.shared.ts:511-514`, `:600-610`). For each RM that both reads hold,
  both load the same group (`anchor-group.read.shared.ts:226-230`). An anchor need counts the Prodev
  supply of its member RM finished inside the horizon (`rm-planning.source.shared.ts:231-239`,
  `:277-289`), so a sort value can differ from the shown need. This exists today.
- Exists. An anchor RM drops the recipe lines from member FG to the anchor (`rm-planning.source.shared.ts:84-85`,
  `:104`). It adds the member safety that stock, Di QC, and Open PO, adjusted for Prodev reservations and finished supply, do not cover,
  divided by yield and converted to stock units (`rm/anchor-group/anchor-group.calc.utils.ts:43`,
  `:52`; `rm-planning.source.shared.ts:277-289`, `:330-332`).
- Exists. The BOM guard runs where Recipe and materials turn a converted value into a number:
  Recipe through `convertBomAmount` (`recipe/recipe.service.ts:63-67`), materials through
  `bomPeriodToAmount` and `bomValueToAmount` (`recipe/materials/materials.service.ts:99-105`,
  `lib/planning/recipe-bom.utils.ts:66-74`). A regular RM in RM planning calls `toNumber` without the
  guard (`rm-forecast.read.shared.ts:676-679`). Only an anchor RM is guarded
  (`rm/internal/rm-planning.read.shared.ts:178-184`). BR11 adds the guard for the
  safety line of a regular RM (also at the detail, `:849-852`).
- Exists. The Recommendation opens the Work Order dialog only for `forecast:rm:workorder-write`
  (`apps/web/src/features/forecast/rm/components/recommendation-columns.tsx:246-251`).
- Exists. RM mode is `FG_BOM` when FG Forecast is active or the RM is in a valid anchor group;
  otherwise `RM_ENGINE` (`rm/internal/rm-forecast.read.shared.ts:657-679`). In `FG_BOM`,
  `total_forecast` sums the effective need, Total Demand = `total_forecast` + Safety Stock,
  Net Stock = planning stock − Safety Stock, and `need_produce` = effective M1
  (`rm/internal/rm-planning.read.shared.ts:197-247`).
- Exists. Work Order quantities are stored (`rm-forecast.read.shared.ts:773-776`). The Work Order
  dialog fills a new quantity from `recommendation_quantity` (`apps/web/src/features/forecast/rm/components/work-order-dialog.tsx:62-63`).
- Exists. `allocateBomForecast` rounds each net month (`lib/planning/recipe-bom.utils.ts:142-143`).
  A BOM value above `Number.MAX_SAFE_INTEGER` gives 400 "Hasil perhitungan BOM melebihi batas angka
  yang didukung" (`recipe-bom.utils.ts:9`, `:24-25`).
- Not affected. The recipe detail (`recipe/recipe.service.ts:150-157`) and the legacy recipe export
  (`recipe/recipe-export.service.ts:92-111`) do not read the projection. The Forecast FG mapper
  keeps its own Model rule (`forecast.mapper.utils.ts:185`).
- Inventory (L259). Texts that state the old rule: `apps/web/src/features/forecast/rm/components/columns.tsx:242`,
  `rm/components/recommendation-columns.tsx:189`, `components/columns.tsx:360`,
  `recipe/bom-safety-text.ts:9-19` (used by `recipe/components/recipe-bom-columns.tsx:59` and
  `recipe/materials/components/material-summary.tsx:37`), and the comment at
  `packages/shared/src/forecast/recipe/recipe.schema.ts:58-59`. The other Forecast FG texts
  (`components/columns.tsx:223-401`) describe Forecast FG and stay true.
- Practice: safety stock sizes against demand or forecast-error variability, lead time, and a
  service level: SS = Z × σ × √LT ([Wikipedia](https://en.wikipedia.org/wiki/Safety_stock),
  [NetSuite](https://www.netsuite.com/portal/resource/articles/inventory-management/safety-stock.shtml),
  [SPS Commerce](https://www.spscommerce.com/community/articles/how-to-calculate-safety-stock-formulas-and-methods-that-fit-your-data)).
- Practice: with a forecast, use the forecast error, not the demand deviation
  ([Arkieva](https://arkieva.com/blog/forecast-accuracy-safety-stocks/),
  [demandplanning.net](https://demandplanning.net/?p=4662),
  [OpEx Society](https://opexsociety.org/body-of-knowledge/safety-stock-include-demand-forecast/)).
  The Model Safety FC follows this pattern.
- Practice: in MRP, buffer demand variability at the finished good and pass it down the BOM.
  Component safety stock covers supply risk
  ([MIT OCW](https://ocw.mit.edu/courses/2-854-introduction-to-manufacturing-systems-fall-2016/4eec617bb52d64f4ea1bed6d9905bc00_MIT2_854F16_MatrialRequire.pdf),
  [TechTarget](https://www.techtarget.com/enterprise-software/tip/How-manufacturers-can-use-an-MRP-system-to-reduce-inventory?amp=1)).
  No primary APICS source was found [Likely].
- Practice: an average-usage buffer (DDMRP red zone) still scales with lead time and variability
  ([Microsoft](https://learn.microsoft.com/en-us/dynamics365/supply-chain/master-planning/planning-optimization/ddmrp-buffer-profile-and-levels)).
  A flat 100% of 3-month average sales ignores both. The user rejected it after this check.
- Recommendation: keep the Model FC Safety as the source. Move the safety part of M1 into the
  safety line inside `loadBomProjection`, so every caller gets the same numbers.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| RM planner | Read Forecast RM, Recommendation, the RM detail and planning report | `forecast:rm:read` | all | implemented (unchanged) |
| Recipe reader | Read Recipe BOM, Komposisi bahan, materials, Recipe reports | `forecast:recipe:read` | all | implemented (unchanged) |
| Anchor preview reader | Read the anchor group preview | `forecast:read` or `forecast:rm:read` (API); the Settings screen guards `forecast:read` | all | implemented (unchanged) |
| Forecast adjuster | Set Final M1 or % manual of a Model FG | `forecast:adjust` | all | implemented (unchanged) |

No permission key changes. A system position passes every permission check.

## Scope

In scope:
- The BOM projection for an FG of BR1: the M1 read and the safety line.
- Every read of BR7.
- The texts of BR10.

Out of scope:
- Forecast FG values and stored rows (user, 2026-11-30).
- A new safety formula, including the Window Safety Stock average (user, 2026-11-30).
- PERCENTAGE FG (BR8a), FG Forecast inactive (BR8b), Others FG, FG read as anchor members,
  `RM_ENGINE` RM.
- The 1.25 MAE factor and the RM supplier lead time in the Model Safety FC (see Open questions).

## Business rules

Terms: S = safety part of M1. % sistem = `fg_safety_stocks.safety_stock_ratio`. % manual =
`fg_safety_stocks.additional_ratio`. Safety FC = `fg_safety_stocks.safety_stock_quantity`. All
read for the M1 period (the start month of the opened period). A Model row has `model_used` other
than `PERCENTAGE`.

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | BR2–BR5 apply to an FG that is not Others, has a Model M1 row, and is not read as an anchor member, while FG Forecast is active. A read treats an FG as a member when its caller passes the FG in `grossFgIds`. | User, 2026-11-30 (Q4, Q6, Q12) | BOM projection | implemented |
| BR2 | When the M1 row is the first month of its run (`is_actionable`), S = max(0, Base M1 × (% sistem + % manual) ÷ 100). Otherwise, or without an `fg_safety_stocks` row, S = 0. | User, 2026-11-30 (Q3, Q7); `forecast.formula.utils.ts:66-88` | BOM projection | implemented |
| BR3 | The projection reads M1 as max(0, stored Final M1 − S), also for an absolute Final M1 set by a planner. The gross M2–Mn stay. The FG stock allocation then runs on the new gross months. | User, 2026-11-30 (Q3, Q8) | BOM projection | implemented |
| BR4 | Safety line = ROUND(S) in whole FG units when the M1 row is the first month of its run. Otherwise it is ROUND(Safety FC), and 0 without an `fg_safety_stocks` row. It keeps its full value when Final M1 is smaller than S. | User, 2026-11-30 (Q2, Q10, Q11) | BOM projection | implemented |
| BR5 | The FG opening stock does not reduce the safety line, as for a PERCENTAGE FG. | User, 2026-11-30 (Q9); `recipe-bom.shared.ts:202-208` | BOM projection | implemented |
| BR6 | RM Safety Stock = Σ safety line × recipe (fg-safety-stock BR8c). Net Stock = planning stock − Safety Stock. The planning stock is Stok fisik for a regular RM. A PS1 RM uses RM stock + paired FG stock. An anchor member RM uses paired FG stock × recipe multiplier. The stock does not change. | `rm-planning.read.shared.ts:213-216`; `rm-planning.paired-stock.shared.ts:60-69`; `rm-planning.source.shared.ts:267-275` | RM planning | implemented (unchanged) |
| BR7 | Every read through the projection follows BR2–BR5. These are the Forecast RM list, detail, planning report, CSV and print, the `need_produce` sort, Recommendation and its Work Order dialog, Komposisi bahan, the Recipe reports, materials, the anchor preview, and the PS1 paired line. Each read uses its own member set (Q12): RM planning reads a member FG as a member, while Recipe and materials read it as a regular FG (AC9 c). Forecast FG and stored rows do not change. | User, 2026-11-30 (Q6, Q12) | BOM projection | implemented |
| BR8 | These stay as they are: PERCENTAGE FG (BR8a), FG Forecast inactive (BR8b), Others FG (0), FG read as anchor members (gross M1, group % safety), `RM_ENGINE` RM (fg-safety-stock BR11). | User, 2026-11-30 (Q4, Q12); fg-safety-stock | BOM projection | implemented (unchanged) |
| BR9 | The values are live on read, also for a FINALIZED period. Stored Work Order quantities do not change. | ASSUMPTION (see Clarifications); fg-safety-stock BR6 | RM planning | implemented |
| BR10 | The texts of Master RM, Recommendation, Forecast FG, the Recipe BOM caption, and the materials summary state the source of the Model safety from BR2 and BR4. | Follows from Q2 and Q3 | web | implemented |
| BR11 | A rounded safety line, from S or from Safety FC, or a converted safety line × recipe, above `Number.MAX_SAFE_INTEGER` answers 400 "Hasil perhitungan BOM melebihi batas angka yang didukung". This holds on Recipe, materials, and the Forecast RM list and detail. Only a converted overflow in a Forecast RM read of an anchor RM starts with "Grup anchor <nama>: " (`rm/internal/rm-planning.source.shared.ts:184-190`). A rounded safety line above the bound has no prefix on any read. | User, 2026-11-30 (Q15); `lib/planning/recipe-bom.utils.ts:30-35` | RM read, BOM conversion | implemented |

BR4 to BR7 change fg-safety-stock BR8a for a Model M1 row. Its row and its AC5 link here.

## Acceptance criteria

Each AC names its layer. "Projection" is the `loadBomProjection` result per FG, in FG units.
"RM" is the RM wire value of `GET /forecast/rm` (`planning.monthly[].source_need`,
`planning.safety_stock`, `net_stock`). Common data for AC1–AC5, AC11, AC12, AC14–AC16, AC19:

FG X: regular, FG Forecast active, period 11/2026. M1 row `model_used` `LINEAR_REGRESSION`, first
month of its run. Base M1 200, Safety FC 70, % sistem 35, % manual 5, Manual Ratio 10. Stored Final
M1 = 200 × (1 + 50 ÷ 100) = 300. M2 90, M3 95, M4 95. FG opening stock 0. RM R uses 2 per FG X and
no other FG. Stok fisik of RM R 1,000.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR2, BR3, BR4, BR7 | Given the common data. Projection: S = 80, M1 read 220, safety line 80. RM R: need 440, 180, 190, 190 and Safety Stock 160. Before: 600, 180, 190, 190 and 0. Both sums are 1,160. | `/forecast/rm` | API test (implemented) |
| AC2 | BR6 | Given AC1. RM R: Net Stock 840, `current_stock` 1,000, Total Demand 1,160 (before 1,160), `need_produce` 440 (before 600). Before: Net Stock 1,000. | `/forecast/rm` | API test (implemented) |
| AC3 | BR3 | Given the common data and a planner Final M1 of 400. Projection: M1 read 320, safety line 80. RM R: need M1 640, Safety Stock 160. Before: 800 and 0. | `/forecast/rm` | API test (implemented) |
| AC4 | BR3, BR4 | Given the common data and a planner Final M1 of 50, then of 0. Projection: M1 read 0 and safety line 80 in both cases. RM R: need M1 0, Safety Stock 160; the sum is 720. Before with Final 50: need M1 100, Safety Stock 0, sum 660. | `/forecast/rm` | API test (implemented) |
| AC5 | BR7 | Given the common data, horizon 4. Recipe BOM of FG X: `calculation.forecast` M1 220 (before 300), `calculation.safety_stock` 80 (before 0). Komposisi bahan: ingredient RM R `monthly` M1 440 (before 600) and `safety_stock` 160 (before 0). `/forecast/recipe/materials/$rm_slug` of RM R: allocation FG X `monthly` M1 440, `safety_stock` 160, `totals` with both, `total_requirement` 1,160, `stock_gap` −160, status "Stok tidak cukup" (all three as before). A Recipe report with the `bom-safety-stock` column shows 80 for FG X. | `/forecast/recipe`, `/forecast/recipe/materials/$rm_slug` | API test (implemented) |
| AC6 | BR2, BR4 | Given a run that started 10/2026 and the period 11/2026. M1 row Model, not first of its run, Base 150, Manual Ratio 0, stored Final 150, Safety FC 70, recipe 2. Projection: S = 0, M1 read 150, safety line 70. RM R: need M1 300, Safety Stock 140. Before: 300 and 0. | `/forecast/rm` | API test (implemented) |
| AC7 | BR5 | Given FG Y: opening stock 1,000, Base M1 200, % sistem 35, % manual 0, Manual Ratio 0 (Final M1 270), M2–M4 100, recipe 1. RM: need 0 in every month and Safety Stock 70. Before: Safety Stock 0. | `/forecast/rm` | API test (implemented) |
| AC8 | BR2 | Given FG Z: Base M1 200, % sistem 35, Manual Ratio 0, recipe 1. With % manual −50 (Final 170) and with −100 (Final 70). Projection: S = 0, M1 read equals Final, safety line 0, in both cases. RM: unchanged. | `/forecast/rm` | API test (implemented) |
| AC9 | BR1, BR8 | a) A PERCENTAGE FG with FC Safety 150: safety line 150, M1 unchanged. b) An Others FG with a Model M1 row and an FC Safety row: safety line 0, M1 unchanged. c) FG Y of AC7 with stock 0 is the paired FG of member RM M in valid group G with anchor RM A. FG Y's recipe holds only RM M (multiplier 1) and RM A. Member horizon 1, group safety 10%. Forecast RM read of RM M: the projection keeps FG Y's gross M1 270 and gives safety line ROUND(270 × 10 ÷ 100) = 27, both as before; RM M keeps its member values, and the existing `rm-planning.anchor.test.ts` cases stay green. Komposisi bahan of FG Y: M1 read 200, safety line 70 (before 270 and 0). d) Global method PERCENTAGE with the FG X data: AC1 values. | `/forecast/rm`, `/forecast/recipe` | API test (implemented); existing `recipe/recipe-bom.shared.test.ts` for a) and b) |
| AC10 | BR8 | a) FG Forecast inactive, the FG X data, issuance 650, 700, 750, 800, % Safety FG 20, window 4. Projection: safety line 145 (BR8b), M1 read 300 (not reduced). b) FG Forecast inactive, RM R outside any group: mode `RM_ENGINE`; Safety Stock and need equal the values before. | `/forecast/recipe`, `/forecast/rm` | API test (implemented) |
| AC11 | BR7 | Given the common data, Forecast FG of FG X: M1 300, Safety Stock FC 70, Total Demand 580, Need Produce 300, all unchanged. No stored row changes. | `/forecast` | API test (implemented) |
| AC12 | BR9 | Given AC1 with FG X rows `FINALIZED` and RM R rows `FINALIZED` for 11/2026, horizon 4, Open PO 0, Di QC 0, no Prodev supply, and a reader with `forecast:rm:workorder-write`. RM R: Safety Stock 160, need M1 440, `recommendation_quantity` 160 (also 160 before, because the total stays). With a stored Work Order of quantity 600, the dialog opens with 600. Without one, it opens with 160 and shows Net Stock 840. | `/forecast/rm` | QA black box |
| AC13 | BR10 | T2, T3, T5, and T6 open through their existing help trigger, reached with the Tab key; T4 shows in the cell; T1 is checked at the column, because no route shows Master RM while FG Forecast is active (ui.md). They state: T1 and T2: the formula is labeled "Kontribusi resep"; the rule applies with FG Forecast active to a Model FG other than Others that the read does not count as an anchor member; the safety part is Base M1 times the sum of % Safety sistem and % Safety manual, at least 0, on the first month of the run, and 0 without a Safety Stock FC row; the M1 need uses Final M1 minus that part, at least 0; the rounded part is the safety FG; a later month uses Safety Stock FC; every other case keeps its existing rule; an anchor RM also adds the remaining member safety after stock and supply cover, in stock units. T3: the same scope and part, 0 without a row; the M1 need uses FG Final M1 minus the part, at least 0, and the rounded part is the safety FG; the RM value can differ from this column; a later month uses this column; every other case keeps its existing rule; Model gets no Toko and Gudang. T6: the FC formula holds for a Percentage M1 row; a regular Model FG on the first month of its run with a Safety Stock FC row uses the safety part, at least 0; a later month uses Safety Stock FC; other cases keep their rule. T4 and T5: the Model case on the first month of its run, that FG Others give 0, and in T5 that the rounded safety FG is converted with BOM. No text says "tidak ditambahkan lagi" or "tidak menambahkannya lagi". | `/forecast/rm`, `/forecast`, `/forecast/recipe`, `/forecast/recipe/materials/$rm_slug` | UI and logic tests (implemented). Browser QA BB16 passed on 2026-12-01. The column test checks T1 (`apps/web/src/test/forecast/rm/components/columns.test.tsx:403`) |
| AC14 | BR3, BR5 | Given the common data with FG opening stock 250. RM R: need 0, 120, 190, 190 and Safety Stock 160. Before: 100, 180, 190, 190 and 0. Both sums are 660. | `/forecast/rm` | API test (implemented) |
| AC15 | BR7 | Given the common data, RM R is the anchor RM of valid group G, FG X is not a member, and the member FG of G have no forecast rows in any month of the cover horizon 11/2026–2/2027, so the members add no need and no safety. The anchor preview: `anchor.stock_unit_need` M1 440 (before 600). `GET /forecast/rm` of RM R: `planning.safety_stock` 160 (before 0). | `/forecast/settings` (anchor preview), `/forecast/rm` | API test (implemented) |
| AC16 | BR6, BR7 | Given the common data with FG opening stock 250, PS1 on, paired RM Q (1 per FG, RM stock 100) and RM R. RM Q: need 220, 90, 95, 95 (before 300, 90, 95, 95), Safety Stock 80 (before 0), planning stock 350 shown as RM 100 + FG 250, Net Stock 270 (before 350). RM R: AC14 values. | `/forecast/rm` | API test (implemented) |
| AC17 | BR3, BR4 | Given FG F: Base 10, % sistem 5, % manual 0, a planner Final M1 of 10, stock 0, recipe 1. Projection: S = 0.5, M1 read 9.5, net M1 ROUND(9.5) = 10, safety line ROUND(0.5) = 1. RM: need M1 10, Safety Stock 1, sum 11. Before: 10 and 0, sum 10. b) Base 125, % sistem 0.04, % manual 0.36, Final 125.5: S = 0.5 exactly in Decimal, M1 read 125, safety line 1. A float product gives 0.49999… and a safety line of 0. c) M1 not the first month of its run, Safety FC 4,503,599,627,370,495.49: safety line 4,503,599,627,370,495. A number conversion before rounding gives 4,503,599,627,370,495.5 and then …496. | `/forecast/rm` | API test (implemented) |
| AC18 | BR2, BR3, BR4, BR11 | a) A legacy Final M1 of −5, Base 100, % sistem 35, % manual 0: M1 read 0, safety line 35. Before: 0 and 0. b) Base 1,000, % sistem 35, % manual 999.99, Final 1, recipe 999,999,999,999: S = 10,349.9, safety line 10,350, converted 10,349,999,999,989,650. `GET /forecast/recipe`, `GET /forecast/recipe/materials/:rm_slug`, `GET /forecast/rm`, and `GET /forecast/rm/:rm_slug` answer 400 "Hasil perhitungan BOM melebihi batas angka yang didukung" (BR11). The same input on a non-member FG of an anchor RM answers 400 with the prefix "Grup anchor <nama>: ". c) The common data without an `fg_safety_stocks` row: S = 0, M1 read 300, safety line 0; RM R: need M1 600, Safety Stock 0, as before. d) Base 900,719,925,474,099.50, % sistem 35, % manual 965: S = 9,007,199,254,740,995, above the safe integer, so the projection answers 400 before any number conversion, without a prefix, also for a non-member FG of an anchor RM. e) The AC6 shape, M1 not the first month of its run, with Safety FC 9,007,199,254,740,992.00 and recipe 0.1: the rounded safety line is above the safe integer, so the read answers 400, although the product 900,719,925,474,099.2 is below it. | `/forecast/recipe`, `/forecast/recipe/materials/$rm_slug`, `/forecast/rm` | API test (implemented) |
| AC19 | BR7 | a) Given AC1 and RM S with an unchanged `need_produce` 500. `GET /forecast/rm/:rm_slug` and `GET /forecast/rm/planning/report` give RM R the AC1 and AC2 values. `sortBy=need_produce` with `sortOrder=desc` lists RM S before RM R; before, RM R (600) came first. b) Given the AC9 c fixture with yield 2 and anchor conversion 1, no supply and no override, RM T with need 230, FG Forecast active, `sortBy=need_produce`, `sortOrder=desc`, `take` 1. Page 1: RM M with need 270 and `planning.safety_stock` 27. Page 2: RM T 230. Page 3: RM A 135. | `/forecast/rm` | API test (implemented) |

QA scope: report needed: black box AC1–AC19, white box BR1–BR11.

## Abuse cases

The change raises or lowers RM purchase quantities. It adds no input.

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Inflated % safety manual | A `forecast:adjust` actor sets % manual to 999.99 to raise the RM purchase | Accepted within the bound by design. The route checks the key and the bound, and writes the activity log | S01, S02, H02 | Existing `PATCH /forecast/safety-ratio` route tests; the plan names them | implemented (unchanged) |
| AB2 | Negative safety | % manual −100 with % sistem 35, so the sum of the two is not positive, to push the M1 read below the stored Final | S stays 0; the M1 read equals max(0, Final); the safety line is never negative. With a positive sum, S follows BR2 | BR2, BR3 | AC8 (input −100) | implemented |
| AB3 | Final cut to drop the buffer | A planner sets Final M1 to 0 | The M1 read is 0 and the safety line keeps the full S | BR4 | AC4 (input 0) | implemented |
| AB4 | Cross-scope read | Not applicable: forecasts and recipes have no warehouse, outlet, or client scope | — | S09 | N/A | N/A |
| AB5 | Number overflow | Extreme % manual and recipe quantity make the safety line × recipe exceed the safe integer | Every read of BR11 answers 400. No imprecise number reaches Net Stock or the recommendation | D07, BR11 | AC18 b) | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| H06 | No request or response shape change. Only values change ([api.md](api.md)). One error case is new on the Forecast RM reads: 400 of BR11 | The fields already carry the safety line and the monthly need; the 400 already exists on Recipe, materials, and anchor RM |
| — | The rule lives in `loadBomProjection`, not in the shared `buildForecastResponse` ([flow.md](flow.md)) | One place for every RM caller. Forecast FG must not change (BR7) |
| D07 | S is computed with a module-local `Prisma.Decimal` clone of precision 40, enough for every column range; the global Decimal setting stays. The safety line rounds S with `ROUND_HALF_UP`. The BOM product keeps every digit until its floor, and the BOM guard compares the Decimal magnitude with the bound before any number conversion (CODE review be r1 BA1, BA2, BB2). The rounded safety line passes the BOM guard before it becomes a number, so the BOM product starts from an exact integer (AC18 d). The M1 read is Final M1 − S, at least 0, turned into a number for the gross months. The net months keep `allocateBomForecast` and the existing BOM conversion | A float product can miss a half-up boundary (AC17 b, PLAN review r1 P1). The rest stays in the D07 exception for recipe BOM (ADR 0016) |
| T13 | Golden fixture set for the projection: cases AC1, AC3, AC4, AC6, AC7, AC8, AC14, AC17 a b c, AC18 a b c. Tags of the arch test: boundary AC4 and AC17 b, missing_data AC18 c, rounding AC17 a and c, large_value AC18 b (safety line 10,350 before conversion). Approver: user, 2026-11-30, reason "rm-model-safety" (Q16) | The calculation changes the RM purchase recommendation; ADR 0019 |
| D09 | The existing `fg_safety_stocks` batch query selects two more columns | One query for all FG of a call; no extra query per FG |
| FA10 | This change adds no client computation: the web shows the server safety and need values. Existing client values stay as they are (Open questions) | "× BOM" in a label names the server formula, not a client step |
| D01 | Not applicable: no schema change and no migration ([data.md](data.md)) | The projection is computed on every read |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | User screenshots 2026-11-30; `recipe-bom.shared.ts:163-172` |
| C2 | Actors, permissions, scope | Clear | No key change; existing keys above |
| C3 | Scope and non-goals | Clear | User, 2026-11-30 (Q4, Q6, Q12) |
| C4 | Rules and examples | Clear | BR1–BR11, AC1–AC19; numbers checked against BR2–BR5, the stock allocation, and the rounding |
| C5 | Data, lifecycle, delete strategy | N/A | Read-only change; no schema, no stored value |
| C6 | States and transitions | Clear | BR9 (ASSUMPTION, shown at the Ready stop); AC12 fixes the statuses |
| C7 | UX flow and list mode | Clear | No new screen or list; texts only (BR10) |
| C8 | Edge, failure, and abuse cases | Clear | AC3, AC4, AC6, AC8, AC17 a b, AC18 a b c; AB1–AB5 |
| C9 | Integrations and background work | N/A | The BullMQ run and its stored rows do not change |
| C10 | Non-functional, privacy, compliance | Clear | One `fg_safety_stocks` query for all FG of a call, two more columns |
| C11 | Impact on modules and the contract | Clear | `forecast` only; one comment in `packages/shared/src/forecast/recipe/recipe.schema.ts`; no schema change |
| C12 | Terminology | Clear | Existing UI terms: Safety Stock, Safety Stock FC, % Safety, Manual Ratio, Final Forecast, Net Stock, Stok fisik |
| C13 | Completion signal | Clear | AC1–AC11 and AC14–AC19 as API tests, AC13 as UI tests, AC12 by QA |

## Clarifications

### Session 2026-11-30

- Q1: Is the 0 a bug? → A: analysis showed it is BR8a by design, plus the `is_actionable` gap. The user asked for a rule change.
- Q2: Which rule for RM safety? → A: first "100% of the 3-month average sales". After the best-practice check, the user chose: Safety FC Model moves to the RM Safety Stock column (user).
- Q3: Where does the Model safety in M1 go? → A: out of M1, for the RM side only; Forecast FG does not change (user).
- Q4: Which FG? → A: Model FG only, FG Forecast active (user).
- Q5: Window Safety Stock? → A: not used; the Model Safety FC does not use the window (follows from Q2).
- Q6: Which screens? → A: every caller of the projection (user).
- Q7: % safety manual? → A: system and manual both move (user).
- Q8: Absolute Final M1 by a planner? → A: Final − safety part (user).
- Q9: FG opening stock against the safety line? → A: no offset, as PERCENTAGE (user).
- Q10: M1 row not the first month of its run? → A: safety line = Safety FC of that month (user).
- Q11: Final M1 below the safety part? → A: the safety line keeps the full value (user).
- Q12 (DESIGN review r1, F2): anchor membership global or per read? → A: per read, the member set the caller passes, as for Toko and Gudang today (user).
- Q13 (DESIGN review r6, F11 and F30 on help texts): exhaustive or short tooltips? → A: short. T1–T3 state the changed case with its scope and say the other cases keep their rule; one more review round (user).
- Q14 (DESIGN review r7): another DESIGN round or move to PLAN? → A: move to PLAN; PLAN review r1 also checks the r7 wording fixes (user).
- Q15 (PLAN review r1, P10): the regular RM read has no overflow guard for the new safety line. → A: add the guard; an extreme value answers 400, as on Recipe and the anchor RM (user). BR11.
- Q16 (PLAN review r1, P11): golden fixture set from the AC examples? → A: yes; approver user, 2026-11-30, reason "rm-model-safety" (user).
- ASSUMPTION: values are live on read, also for a FINALIZED period; stored Work Order quantities do not change (BR9). Default from fg-safety-stock BR6 and the live RM read; the start bundle shows it.
- ASSUMPTION: a negative sum of % sistem and % manual stays inside M1 (S = 0), so that sum is not moved (BR2, AC8). Follows from Q7.
- ASSUMPTION: the safety line rounds half up to whole FG units, as BR8a. S and the M1 read are not rounded; the net months keep their rounding. Rounding can change the total (AC17).

## Ready

Ready: 2026-11-30, user (solo). The Definition of Ready holds; the user accepted the three ASSUMPTION rows at the Ready stop.

SA handed the approved design to ARC. Both reviewed tracks are integrated. QA follows the whole-branch CODE review.

## Open questions

- An FG read as an anchor member keeps FC Safety inside M1 and also gets the group % safety. This
  change keeps that behavior (BR8). — owner: user, blocks: nothing; a separate change.
- The Model Safety FC uses Z × MAE without the 1.25 factor (√(π/2)), and the FG lead time, not
  the RM supplier lead time. — owner: user, blocks: nothing; a separate change.
- The regular RM read converts the monthly need with `toNumber` without the BOM guard
  (`rm-forecast.read.shared.ts:660-670`). BR11 guards the new safety line only. The monthly need
  keeps today's behavior. — owner: user, blocks: nothing; a separate change.
- The `need_produce` sort reads with horizon 2, the page with the request horizon. An anchor RM
  whose member RM has Prodev supply finished inside one horizon but not the other can show a need
  that differs from its sort value. This exists today and this change keeps it. — owner: user, blocks: nothing; a separate change.
- Two existing client computations predate this change and stay: Master RM computes Need Purchase
  from the M1 final or base forecast minus `current_stock` (`apps/web/src/features/forecast/rm/components/columns.tsx:293` at the fork, `:294` after T12),
  and Recommendation derives the monthly shortage status from the cumulative need and `net_stock`
  (`rm/recommendation-state.ts:12-29`). FA10 asks for server values. — owner: user, blocks: nothing;
  a separate change (CODE review fe r1, C5).
- SEC-1 (be security review, low, recorded risk): a recipe line with a quantity near 10^12 on a FG
  with a safety line of about 9,008 or more makes every Forecast RM read that holds that RM answer
  400 for every planner, and the message names no RM. This follows BR11 (Q15). Options for a separate
  change: lower the recipe quantity bound, or name the RM code in the 400. — owner: user, blocks: nothing.
