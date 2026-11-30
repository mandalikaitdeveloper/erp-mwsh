# Forecast — RM safety for Model FG

Status: planned (`docs/plans/2026-11-30-rm-model-safety.md`); discovery Ready 2026-11-30
Owner modules: backend `apps/api/src/modules/application/forecast/` (Recipe BOM projection, RM planning), frontend `apps/web/src/features/forecast/` (help texts)
Base path: `/api/app/forecast`
Plans: [2026-11-30-rm-model-safety](../../../plans/2026-11-30-rm-model-safety.md)
Files: [ui](ui.md) · [api](api.md) · [data](data.md) · [flow](flow.md)

## Purpose

A Model forecast keeps its FC Safety inside Forecast M1. RM screens therefore show Safety Stock 0
for RM that only Model FG use. This change moves the safety part of a Model M1 row into the RM
Safety Stock line, so that it shows and reduces Net Stock. Forecast FG does not change.

## Problem and impact

- Problem: with FG Forecast active, Forecast RM shows Safety Stock 0 for an RM whose FG all use
  Model. Example: GODDESS (WFO-GOD) and ODYSSEY (MFO-ODY), period 11/2026, group FFO. Forecast FG
  shows Safety Stock FC 70 and 37 for Model FG in the same period. Komposisi bahan shows
  Safety Stock × BOM 0. The planner reads this as a missing buffer.
- Cause: BR8a of [fg-safety-stock](../fg-safety-stock/README.md) gives a non-Others FG with a
  MODEL M1 row a safety line of 0, because M1 holds its FC Safety. The buffer is in Needs Buy M1,
  not in the Safety Stock column. Net Stock = Stok fisik − Safety Stock therefore equals Stok fisik.
- Second cause: the safety is inside M1 only when M1 is the first month of the run
  (`is_actionable`). When the opened period starts later than the run, M1 holds no safety and
  the safety line is still 0. Then the buffer is lost.
- Who: RM planners (PPIC, purchasing) on Forecast RM, Recommendation, Komposisi bahan, and materials.
- Outcome: the Model safety shows in the RM Safety Stock column and reduces Net Stock. Stok fisik
  stays the real stock. The safety counts once.
- Success signal: for a Model FG, RM Safety Stock = safety part of M1 × recipe. The sum of
  the RM monthly need and the RM Safety Stock equals the value before the change (AC1).
- Non-goals: a new safety formula (the user chose the Model FC Safety after the best-practice
  check), Forecast FG screen values, stored forecast rows, PERCENTAGE FG, FG Forecast inactive
  (BR8b), Others FG, anchor group members, `RM_ENGINE` RM.
- Affected data: read only. `forecasts` (`base_forecast`, `final_forecast`, `is_actionable`,
  `model_used`) and `fg_safety_stocks` (`safety_stock_quantity`, `safety_stock_ratio`,
  `additional_ratio`). No write path changes.

## Codebase findings

- Exists. A MODEL run stores Final M1 = Base × (1 + (% safety sistem + % safety manual + Manual
  Ratio) ÷ 100) for the first month of the run only (`apps/api/src/modules/application/forecast/internal/forecast.run.shared.ts:209`,
  `apps/api/src/lib/planning/forecast.formula.utils.ts:66-88`). Later months get the Manual Ratio only.
- Exists. Safety FC Model = Z × MAE × √(lead time ÷ 30) (`forecast.formula.utils.ts:32-36`).
  The run writes the same Safety FC into `fg_safety_stocks` for every month of the run
  (`forecast.run.shared.ts:595-611`). % safety manual is stored only on the first month.
- Exists. A planner can set Final M1 as an absolute value (`internal/forecast.mutation.shared.ts:391-393`,
  route `PATCH /manual-update`, `forecast:adjust`). % safety manual has its own route
  (`PATCH /safety-ratio`, `forecast:adjust`, bound −100 to 999.99,
  `packages/shared/src/forecast/forecast.schema.ts:41`).
- Affected. `loadBomProjection` gives the safety line 0 when the M1 row is not PERCENTAGE. It does
  not check `is_actionable` (`recipe/recipe-bom.shared.ts:163-172`). It reads only
  `safety_stock_quantity` from `fg_safety_stocks` (`recipe-bom.shared.ts:112-115`).
- Affected. `loadBomProjection` callers: RM planning and Recommendation
  (`rm/internal/rm-planning.source.shared.ts:123`), Recipe BOM / Komposisi bahan
  (`recipe/recipe.service.ts:136`, `:278`), materials (`recipe/materials/materials.service.ts:75`),
  anchor groups (`rm/anchor-group/anchor-group.service.ts:181`).
- Not affected. The anchor group preview passes every paired FG as a member
  (`anchor-group.service.ts:181-187`), so BR1 excludes it. The recipe detail and the recipe
  exports do not read the projection (`recipe/recipe.service.ts:150-157`, `recipe/recipe-export.service.ts`).
- Not affected. The Forecast FG mapper has its own MODEL rule for Total Demand
  (`internal/forecast.mapper.utils.ts:185`). It stays, because Forecast FG does not change (BR7).
- Inventory (L259). Help texts that name Model and safety: `components/columns.tsx:223-401`
  (Forecast FG), `rm/components/columns.tsx:242`, `rm/components/recommendation-columns.tsx:189`.
  Only the three of BR10 become false. The others describe Forecast FG and stay true.
- Affected. A PS1 paired FG also returns the gross forecast for its paired line, and the safety
  line stays shared (`recipe-bom.shared.ts:156-158`, paired-fg-stock PS4a).
- Exists. RM mode `FG_BOM` takes Safety Stock from the projection
  (`rm/internal/rm-forecast.read.shared.ts:676-679`). Net Stock = stock − Safety Stock,
  Total Demand = Total Fc + Safety Stock (`rm/internal/rm-planning.read.shared.ts:213-219`).
  The values are computed on every read; Work Orders do not read the safety
  (`rm/internal/rm-work-order.shared.ts`).
- Affected. Help texts that state the old rule: `apps/web/src/features/forecast/rm/components/columns.tsx:242`,
  `apps/web/src/features/forecast/components/columns.tsx:360`,
  `apps/web/src/features/forecast/rm/components/recommendation-columns.tsx:189`. `feature-design`
  runs the case-insensitive inventory of the rest (L259).
- Not affected. Forecast FG keeps Total Demand = Total Fc for a MODEL M1 row (fg-safety-stock BR7).
  Anchor members take the group % safety (`rm-planning.source.shared.ts:128-136`).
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
| RM planner | Read Forecast RM, Recommendation, Recipe BOM, materials | `forecast:rm:read`, `forecast:recipe:read` | all | implemented (unchanged) |
| Forecast adjuster | Set Final M1 or % safety manual of a Model FG | `forecast:adjust` | all | implemented (unchanged) |

No permission key changes. A system position passes every permission check.

## Scope

In scope:
- The BOM projection for a regular FG with a MODEL M1 row while FG Forecast is active: M1
  without its safety part, and the safety line.
- Every caller of the projection: Forecast RM, Recommendation, Komposisi bahan, materials,
  anchor group non-members in RM planning, the PS1 paired line. The anchor group preview reads
  members only, so its values stay.
- Help texts that state the old rule.

Out of scope:
- Forecast FG values and stored rows (user, 2026-11-30).
- A new safety formula, including the Window Safety Stock average (user, 2026-11-30).
- PERCENTAGE FG (BR8a), FG Forecast inactive (BR8b), Others FG, anchor group members,
  `RM_ENGINE` RM.
- The 1.25 MAE factor and the RM supplier lead time in the Model Safety FC (see Open questions).

## Business rules

Terms: S = safety part of M1. % sistem = `fg_safety_stocks.safety_stock_ratio`. % manual =
`fg_safety_stocks.additional_ratio`. Safety FC = `fg_safety_stocks.safety_stock_quantity`. All
read for the M1 period (the start month of the opened period).

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | Scope: BR2–BR5 apply to a regular (non-Others) FG, not an anchor group member, whose M1 row is MODEL, while FG Forecast is active. | User, 2026-11-30 (Q4, Q6) | BOM projection | planned |
| BR2 | When the M1 row is the first month of its run (`is_actionable`), S = max(0, Base M1 × (% sistem + % manual) ÷ 100). Otherwise S = 0. | User, 2026-11-30 (Q3, Q7); `forecast.formula.utils.ts:66-88` | BOM projection | planned |
| BR3 | The projection reads M1 as max(0, stored Final M1 − S). This also holds for an absolute Final M1 set by a planner. M2–Mn do not change. | User, 2026-11-30 (Q3, Q8) | BOM projection | planned |
| BR4 | Safety line = ROUND(S) in whole FG units when the M1 row is the first month of its run. Otherwise safety line = ROUND(Safety FC). The safety line keeps its full value when Final M1 is smaller than S. | User, 2026-11-30 (Q2, Q10, Q11) | BOM projection | planned |
| BR5 | The FG opening stock does not reduce the safety line, as for a PERCENTAGE FG. | User, 2026-11-30 (Q9); `recipe-bom.shared.ts:171` | BOM projection | planned |
| BR6 | RM Safety Stock = Σ safety line × recipe (fg-safety-stock BR8c). Net Stock = Stok fisik − Safety Stock. Stok fisik is the real stock and does not change. | `rm-planning.read.shared.ts:213-216`; user, 2026-11-30 | RM planning | implemented (unchanged) |
| BR7 | Every caller of the projection uses BR2–BR5: Forecast RM, Recommendation, Komposisi bahan, materials, anchor group non-members, and the PS1 paired line. Forecast FG and stored rows do not change. | User, 2026-11-30 (Q6) | BOM projection | planned |
| BR8 | These stay as they are: PERCENTAGE FG (BR8a), FG Forecast inactive (BR8b), Others FG (0), anchor group members (group % safety), `RM_ENGINE` RM (BR11). | User, 2026-11-30 (Q4); fg-safety-stock | BOM projection | implemented (unchanged) |
| BR9 | The values are live on read, also for a FINALIZED period. Existing Work Orders do not change. | ASSUMPTION (see Clarifications); fg-safety-stock BR6 | RM planning | planned |
| BR10 | Help texts on Forecast RM, Recommendation, and Forecast FG state that the Model safety counts in the RM Safety Stock, not in the RM M1 need. | Follows from Q2 and Q3 | web | planned |

BR3 changes only the gross M1. The FG opening stock allocation then runs over the new gross months,
so a net month after M1 can also change when the FG has stock (AC14).

BR4 to BR7 replace the second sentence of fg-safety-stock BR8a ("A non-Others FG with a MODEL M1
row gives 0") and the "A MODEL row gives 0" part of its AC5. Both rows now link here.

## Acceptance criteria

Common data for AC1–AC5: FG X, regular, FG Forecast active, period 11/2026. M1 row MODEL and the
first month of its run. Base M1 200, Safety FC 70, % sistem 35, % manual 5, Manual Ratio 10. Stored
Final M1 = 200 × (1 + 50 ÷ 100) = 300. M2 90, M3 95, M4 95. FG opening stock 0. RM R uses 2 per FG X
and no other FG. Stok fisik of RM R 1,000.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR2, BR3, BR4, BR7 | Given the common data, when Forecast RM is read, then S = 80, RM R need = 440, 180, 190, 190 and Safety Stock = 160. Before: 600, 180, 190, 190 and 0. Both sums are 1,160. | `/forecast/rm` | API test (planned) |
| AC2 | BR6 | Given AC1, then RM R Net Stock = 840 and the sub-line shows Stok fisik 1,000. Before: Net Stock 1,000. | `/forecast/rm` | API test (planned) |
| AC3 | BR3 | Given the common data and a planner Final M1 of 400, then the M1 read = 320 and the safety line = 80. | `/forecast/rm` | API test (planned) |
| AC4 | BR3, BR4 | Given the common data and a planner Final M1 of 50, then the M1 read = 0 and the safety line stays 80 (not 50). | `/forecast/rm` | API test (planned) |
| AC5 | BR7 | Given the common data, when Komposisi bahan of FG X is read, then Needs Buy 11/26 for RM R = 440 and Safety Stock × BOM = 160. Materials of RM R shows the same FG X row. | `/forecast/recipe` | API test (planned) |
| AC6 | BR2, BR4 | Given a run that started 10/2026 and the period 11/2026, M1 row MODEL not first of its run, Base 150, Manual Ratio 0, stored Final 150, Safety FC 70. Then S = 0, the M1 read = 150, and the safety line = 70. | `/forecast/rm` | API test (planned) |
| AC7 | BR5 | Given FG Y with opening stock 1,000, Base M1 200, % sistem 35, % manual 0, Manual Ratio 0 (Final M1 270), M2–M4 100, recipe 1. Then the net need is 0 in every month and Safety Stock = 70. Before: Safety Stock 0. | `/forecast/rm` | API test (planned) |
| AC8 | BR2 | Given FG Z with Base M1 200, % sistem 35, % manual −50, Manual Ratio 0 (Final M1 170). Then S = 0, the M1 read = 170, and the safety line = 0 (never negative). | `/forecast/rm` | API test (planned) |
| AC9 | BR1, BR8 | Given a PERCENTAGE FG with FC Safety 150, an Others FG, and an anchor group member with a MODEL M1 row. Then the safety lines are 150, 0, and the group % safety, and their M1 reads do not change. | `/forecast/rm` | API test (planned); existing `recipe/recipe-bom.shared.test.ts` |
| AC10 | BR1, BR8 | Given FG Forecast inactive and the FG X data, then the safety line follows BR8b and M1 is not reduced. | `/forecast/rm` | API test (planned) |
| AC11 | BR7 | Given the common data, when Forecast FG is read, then M1, Safety Stock FC 70, Total Demand, and Need Produce of FG X do not change, and no stored row changes. | `/forecast` | API test (planned) |
| AC12 | BR9 | Given AC1 on a FINALIZED period with an existing Work Order of RM R, then the read shows Safety Stock 160 and the Work Order quantities do not change. | `/forecast/rm` | QA black box |
| AC13 | BR10 | Given the help texts on Forecast RM, Recommendation, and Forecast FG, then none says that the Model safety is left out of the RM Safety Stock. | `/forecast/rm`, `/forecast` | UI test (planned); visual |
| AC14 | BR3, BR5 | Given the common data with FG opening stock 250, then RM R need = 0, 120, 190, 190 and Safety Stock = 160. Before: 100, 180, 190, 190 and 0. Both sums are 660. | `/forecast/rm` | API test (planned) |

QA scope: report needed: black box AC1–AC14, white box BR1–BR10.

## Abuse cases

The change raises or lowers RM purchase quantities. It adds no input.

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Inflated % safety manual | A `forecast:adjust` actor sets % manual to 999.99 to raise the RM purchase | Accepted within the bound by design. The route checks the key and the bound, and writes the activity log | S01, S02, H02 | Existing `PATCH /safety-ratio` route tests; `feature-plan` names them | implemented (unchanged) |
| AB2 | Negative safety | % manual set to −100 to cut the M1 read below the stored Final | S never drops below 0; the M1 read never exceeds the stored Final; the safety line is never negative | BR2, BR3 | AC8 | planned |
| AB3 | Final cut to drop the buffer | A planner sets Final M1 to 0 to remove the RM safety | The M1 read is 0 and the safety line keeps the full S | BR4 | AC4 | planned |
| AB4 | Cross-scope read | Not applicable: forecasts and recipes have no warehouse, outlet, or client scope | — | S09 | N/A | N/A |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| H06 | No request or response shape change. Only values change ([api.md](api.md)) | The fields already carry the safety line and the monthly need |
| — | The rule lives in `loadBomProjection`, not in the shared `buildForecastResponse` ([flow.md](flow.md)) | One place for every RM caller. Forecast FG must not change (BR7) |
| D07 | S and the safety line use float arithmetic and half-up `Math.round`, as the projection does today | D07 exception for recipe BOM and forecast formulas (ADR 0016) |
| D01 | No migration and no stored value ([data.md](data.md)) | The projection is computed on every read |
| D09 | The `fg_safety_stocks` read selects two more columns in the same query | No extra query per FG (no N+1) |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | User screenshots 2026-11-30; `recipe-bom.shared.ts:163-172` |
| C2 | Actors, permissions, scope | Clear | No key change; existing keys above |
| C3 | Scope and non-goals | Clear | User, 2026-11-30 (Q4, Q6) |
| C4 | Rules and examples | Clear | BR1–BR10, AC1–AC14; numbers checked against BR2–BR5 and the stock allocation |
| C5 | Data, lifecycle, delete strategy | N/A | Read-only change; no schema, no stored value |
| C6 | States and transitions | Clear | BR9 (ASSUMPTION, shown at the Ready stop) |
| C7 | UX flow and list mode | Clear | No new screen or list; help texts only (BR10) |
| C8 | Edge, failure, and abuse cases | Clear | AC3, AC4, AC6, AC8; AB1–AB4 |
| C9 | Integrations and background work | N/A | The BullMQ run and its stored rows do not change |
| C10 | Non-functional, privacy, compliance | Clear | The projection already reads `fg_safety_stocks` per FG; two more columns, same query count |
| C11 | Impact on modules and the contract | Clear | `forecast` only; callers listed above; no `@erp/shared` change expected [Likely], `feature-design` confirms |
| C12 | Terminology | Clear | Existing UI terms: Safety Stock, Safety Stock FC, % Safety, Manual Ratio, Final Forecast, Net Stock, Stok fisik |
| C13 | Completion signal | Clear | AC1–AC11 and AC14 as API tests, AC13 as a UI test, AC12 by QA |

## Clarifications

### Session 2026-11-30

- Q1: Is the 0 a bug? → A: analysis showed it is BR8a by design, plus the `is_actionable` gap. The user asked for a rule change.
- Q2: Which rule for RM safety? → A: first "100% of the 3-month average sales". After the best-practice check, the user chose: Safety FC Model moves to the RM Safety Stock column (user).
- Q3: Where does the Model safety in M1 go? → A: out of M1, for the RM side only; Forecast FG does not change (user).
- Q4: Which FG? → A: Model FG only, FG Forecast active (user).
- Q5: Window Safety Stock? → A: not used; the Model Safety FC does not use the window (follows from Q2).
- Q6: Which screens? → A: every caller of the projection (user).
- Q7: % safety manual? → A: system and manual both move, so the total stays (user).
- Q8: Absolute Final M1 by a planner? → A: Final − safety part (user).
- Q9: FG opening stock against the safety line? → A: no offset, as PERCENTAGE (user).
- Q10: M1 row not the first month of its run? → A: safety line = Safety FC of that month (user).
- Q11: Final M1 below the safety part? → A: the safety line keeps the full value (user).
- ASSUMPTION: values are live on read, also for a FINALIZED period; existing Work Orders do not change (BR9). Default from fg-safety-stock BR6 and the live RM read; the start bundle shows it.
- ASSUMPTION: a negative sum of % sistem and % manual stays inside M1 (S = 0), so the total stays (BR2, AC8). Follows from Q7.
- ASSUMPTION: the safety line rounds half up to whole FG units, as BR8a. The M1 read is not rounded, as the gross forecast today. The sum can differ by less than 0.5 FG unit per FG.

## Ready

Ready: 2026-11-30, user (solo). The Definition of Ready holds; the user accepted the three ASSUMPTION rows at the Ready stop.

Next: SA (`ui.md` requirements for the help texts of BR10, `feature-design` step 6 part A).

## Open questions

- An anchor group member with a MODEL M1 row keeps FC Safety inside M1 and also gets the group %
  safety. This change keeps that behavior (BR8). — owner: user, blocks: nothing; a separate change.
- The Model Safety FC uses Z × MAE without the 1.25 factor (√(π/2)), and the FG lead time, not
  the RM supplier lead time. — owner: user, blocks: nothing; a separate change.
