# Forecast Method Scope

Status: implemented on the feature branch (`feature/forecast-fg-model-label`, PR #347). Docs: [UI](ui.md), [API](api.md), [flow](flow.md), [data](data.md)
Owner modules: backend `apps/api/src/modules/application/forecast/`, contract `packages/shared/src/forecast/`, frontend `apps/web/src/features/forecast/`
Base path: `/api/app/forecast`
Plans: [2026-11-17-forecast-method-scope](../../../plans/2026-11-17-forecast-method-scope.md)

## Purpose

Forecast Settings has one calculation method: Model or Percentage. Some settings and safety
additions apply to both methods today, but the user expects them only for Percentage. This
change scopes each setting and safety addition to its method, and shows the Model label for
every Model calculation.

## Problem and impact

- Problem: In Model, the Forecast FG M1 still adds Safety Stock Toko and Gudang (fg-safety-stock BR10).
  The Settings page shows Percentage inputs in Model. The user reads them as unused and sees no effect.
- Problem: The Model label of PR #347 shows on Forecast FG only when FG Forecast is active.
  It shows on Forecast RM only when FG Forecast is inactive. The user expects it for every Model calculation.
- Actors: Forecast admin (`forecast:settings`), planners who read Forecast FG, Forecast RM, Recommendation, and Recipe BOM.
- Outcome: In Model, the Forecast FG and BOM numbers use only the Model formula (SS = Z × MAE). The Settings page shows only the inputs of the selected method.
- Success signal: A change of Safety Stock Gudang % changes no Forecast FG, BOM, or RM value of an FG whose M1 row is not PERCENTAGE. An FG Others never gets Toko, Gudang, or safety. Settings in Model hides the Percentage inputs.
- Non-goals: A new safety formula for Model. A change to the Percentage engine. A change to stored forecasts.
- Affected: Forecast FG read and print, Forecast Others, Recipe BOM, Forecast RM (`FG_BOM`), Forecast Settings screen, Model label (model-label BR1–BR3).

## Codebase findings

- Exists. Toko + Gudang are added to M1 on every read, with no method check:
  `forecast.read.shared.ts:471`, `forecast.mapper.utils.ts:79-105`, `recipe-bom.shared.ts:136`.
  The rule is fg-safety-stock BR10 (designed 2026-11-10, commit `70adc086a`).
- Exists. BR7 already reads the M1 row `model_used` to decide where FC Safety goes (`forecast.mapper.utils.ts`).
- Exists. Percentage can be chosen only when FG Forecast is active (`engine-settings-section.tsx:140`). FG inactive always means Model.
- Exists. The Model FG run does not read `sales_history_months` or `safety_window_months`.
  Only the Percentage run reads them (`forecast.run.shared.ts:731`, `forecast.percentage.engine.ts:128`).
- Affected. `safety_window_months` is read in Model too:
  Others safety reserve (`forecast.mutation.shared.ts:77-102`, `:508`),
  BOM safety line when FG is inactive (BR8b, `recipe-bom.shared.ts:51-52`),
  and RM Safety Stock when FG is inactive (`rm-forecast.read.shared.ts:561` → `rm-forecast.mapper.utils.ts:76-79`).
- Affected. The RM run writes Safety Stock 0 when FG is inactive (`rm-forecast.run.shared.ts:160`).
  The RM safety then comes only from the mean RM usage of the window.
- Affected. `sales_history_months` is read in Model too:
  the default ACT months of the FG and RM print and CSV (fg-safety-stock BR16, `forecast.service.ts:226`, `rm-forecast.service.ts:533`),
  and the sales months that a Prodev Projection copies (`prodev.fg.shared.ts:13-16`).
- Exists. Others FG are not run by an engine (`forecast.run.shared.ts:738` selects `is_others: false`).
  Others forecasts are manual (`updateManualForecast`). Others have no MAE.
- Exists. The Model label gate is `canShowForecastModel` (`packages/shared/src/forecast/model-label.ts:11`).
- Practice: Statistical safety stock is Z × σ × √LT. σ comes from the forecast error. σ ≈ 1.25 × MAE.
  Sources: [Rework](https://resources.rework.com/libraries/manufacturing-growth/safety-stock-calculation),
  [Arkieva](https://blog.arkieva.com/forecast-accuracy-safety-stocks/),
  [demandplanning.net](https://demandplanning.net/?p=4662).
  The ERP Model formula Z × MAE × √(LT/30) follows this shape without the 1.25 factor. This change keeps the formula.
- Recommendation. Gate Toko and Gudang on the method. Gate the Model label on the method only. Hide the Percentage settings in Model.
  Keep the window where Model still needs it, or replace it by a decided rule.

## Scope

In scope:
- The Model label gate for Forecast FG and Forecast RM (replaces model-label BR1 and BR3).
- Safety Stock Toko and Gudang per method for regular FG (replaces fg-safety-stock BR10).
- No safety for FG Others: no Toko, no Gudang, no % Safety reserve, in calculations and on screen.
- The Forecast Settings inputs per method and FG Forecast state.

Out of scope:
- RM Others safety (`rm-forecast.mapper.utils.ts:76`). The user named only FG Others.
- Anchor groups, the Grup Anchor settings tab, and the Kertas Tester Recommendation tab (user, scope check 2026-11-17).
- A Model engine run for FG Others. Others stay manual.
- A delete of stored settings or stored `safety_percentage` values.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | Show the Model label on Forecast FG and Forecast RM when the configured method is Model. FG Forecast active or inactive does not matter. Forecast Others and the existing RM source rule (model-label A2) stay as they are. | User, 2026-11-17 | shared gate, FG and RM list and print | implemented |
| BR2 | Hide the Model label when the configured method is Percentage. | User; model-label BR2 | shared gate | implemented |
| BR3 | A regular FG gets Safety Stock Toko and Gudang in Forecast M1 only when its M1 row has `model_used` PERCENTAGE. Any other M1 row, or no M1 row, gets neither in M1. Since 2026-12-04 every other PERCENTAGE month gets them too ([fg-safety-stock](../fg-safety-stock/README.md) BR24). | User, Q1 and Q3 2026-11-17 (replaces fg-safety-stock BR10) | FG read, BOM, print | implemented |
| BR4 | An FG Others gets no Safety Stock Toko, no Safety Stock Gudang, and no % Safety reserve, in both methods. This covers the FG read, the print, and the BOM safety line (fg-safety-stock BR8a and BR8b, the 25 % fallback included). | User, Q5 and Q9 2026-11-17 | FG read, Others mutations, BOM | implemented |
| BR5 | The Forecast Others screen and print hide the Safety Stock, Toko, and Gudang values and the % Safety action. Stored `safety_percentage` values stay. | User, Q9 2026-11-17 | Others screen and print | implemented |
| BR6 | When FG Forecast is inactive, the BOM safety line of a regular FG (fg-safety-stock BR8b) and the RM Safety Stock keep the window formula. | User, Q2 2026-11-17 | BOM, RM read | implemented |
| BR7 | Forecast Settings shows inputs by state. Percentage: all inputs. Model with FG Forecast active: hide Riwayat Penjualan, Window Safety Stock, Target Layanan Safety Stock Outlet, and Safety Stock Gudang. Model with FG Forecast inactive: show only Window Safety Stock of these four. | User, answer 5, Q2, Q4 2026-11-17 | Settings screen | implemented |
| BR8 | Riwayat Penjualan is hidden in Model. Prodev and the default ACT months of print and CSV keep reading the stored value. | User, Q4 2026-11-17 | Settings screen | implemented |
| BR9 | A hidden input keeps its stored value when the admin saves Settings or switches the method. | Derived from BR7 and BR8; fg-safety-stock BR17 history | Settings screen and service | implemented |

## Acceptance criteria

Common data for AC4–AC6: stored gross M1 1,000; Sales M−1 800; Gudang 20 % (ROUND(800 × 20 ÷ 100) = 160); Toko 50.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given Model and FG Forecast inactive, and an FG with LINEAR_REGRESSION for 4 months, when the planner opens Forecast FG or prints it, then one `Model · Regresi linear` shows on the row | Forecast FG and PDF | implemented |
| AC2 | BR1 | Given Model and FG Forecast active, and a Master RM row whose months are HOLT_WINTERS, when the planner opens Master RM or prints it, then one `Model · Holt-Winters` shows | Forecast RM and PDF | implemented |
| AC3 | BR1 | Given Model and FG Forecast active, and a Recommendation row with source `FG_BOM`, when the planner opens Recommendation, then no Model label shows | Recommendation | implemented |
| AC4 | BR2 | Given Percentage, when the planner opens or prints Forecast FG or Forecast RM, then no Model label shows | Forecast FG, RM, PDF | implemented |
| AC5 | BR3 | Given a regular FG whose M1 row is LINEAR_REGRESSION and the common data, when the planner opens Forecast FG, then M1 gross is 1,000 and no `+Toko` or `+Gudang` note shows | Forecast FG | implemented |
| AC6 | BR3 | Given a regular FG whose M1 row is PERCENTAGE and the common data, when the planner opens Forecast FG, then M1 gross is 1,000 + 50 + 160 = 1,210 | Forecast FG | implemented |
| AC7 | BR3 | Given the AC5 FG and Safety Stock Gudang changed from 20 % to 50 %, when the planner reloads Forecast FG, then M1 gross stays 1,000 | Forecast FG | implemented |
| AC8 | BR4 | Given an FG Others with % Safety 20, manual M1 500, and the common Sales, Toko, and Gudang, in Percentage, when the planner opens Forecast Others, then M1 gross is 500 and the safety value is 0 | Forecast Others | implemented |
| AC9 | BR4 | Given FG Forecast inactive and an FG Others with % Safety 0 and issuance, when the planner opens the Recipe BOM, then the BOM safety line of that FG is 0 (not the 25 % fallback) | Recipe BOM | implemented |
| AC10 | BR5 | Given any method, when the planner opens or prints Forecast Others, then no Safety Stock, Toko, or Gudang value and no % Safety action shows | Forecast Others and PDF | implemented |
| AC11 | BR6 | Given FG Forecast inactive, Window 4, and an RM with mean usage 120 over 4 months, when the planner opens Master RM, then its Safety Stock is 120, as today | Forecast RM | implemented |
| AC12 | BR7 | Given Model and FG Forecast active, when the admin opens Forecast Settings, then Riwayat Penjualan, Window Safety Stock, Target Layanan Safety Stock Outlet, and Safety Stock Gudang are hidden | Forecast Settings | implemented |
| AC13 | BR7 | Given Model and FG Forecast inactive, when the admin opens Forecast Settings, then Window Safety Stock shows and the other three stay hidden | Forecast Settings | implemented |
| AC14 | BR7 | Given Percentage, when the admin opens Forecast Settings, then all four inputs show | Forecast Settings | implemented |
| AC15 | BR8, BR9 | Given Riwayat Penjualan 6 and Model, when the admin saves Settings and a planner creates a Prodev Projection, then the stored value stays 6 and the Projection copies 6 months | Forecast Settings, Prodev | implemented |
| AC16 | BR3 | Given FG Forecast active, a regular FG that is not an anchor group member, opening stock 0, and the common data, when the planner opens the Recipe BOM, then the FG projection M1 forecast is 1,210 for a PERCENTAGE M1 row and 1,000 for a LINEAR_REGRESSION M1 row | Recipe BOM | implemented |
| AC17 | BR3 | Given the AC5 and AC6 FGs and the configured method Percentage, when the planner prints Forecast FG with SS TOKO and SS GUDANG, then the PERCENTAGE row shows 50 and 160 and the LINEAR_REGRESSION row shows 0 and 0 | Forecast FG PDF | implemented |

QA scope: report needed: black box AC1–AC17, white box BR1–BR9.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Hidden input write | A user without `forecast:settings` sends a Settings PUT with a hidden input | 403; nothing changes | S01 | existing `settings.routes.test.ts` | implemented |
| AB2 | Safety on Others by direct call | A client calls the Others % Safety endpoint while the action is hidden | The stored value can change, but BR4 keeps the Others safety at 0 in every read | BR4 | `forecast.routes.test.ts` (AB2 route test) | implemented |

## Coverage

| # | Status | Evidence |
|---|---|---|
| C1 | Clear | Problem and impact |
| C2 | Clear | Existing `forecast:settings` and read keys; no new key |
| C3 | Clear | Scope; RM Others and an Others engine run are out |
| C4 | Clear | BR1–BR9 with AC1–AC17 |
| C5 | N/A | No new data; stored forecasts and settings stay |
| C6 | N/A | No status change |
| C7 | Clear | Settings states (BR7), Others screen (BR5); list modes unchanged |
| C8 | Clear | Finalized and older M1 rows follow `model_used` (BR3); AB1–AB2 |
| C9 | N/A | No job or integration change |
| C10 | Clear | Read-time change only; no export cap change |
| C11 | Clear | Findings list the callers; fg-safety-stock BR8a, BR8b, BR10 and model-label BR1, BR3 change |
| C12 | Clear | Terms from fg-safety-stock and model-label |
| C13 | Clear | AC1–AC17 |

## Clarifications

### Session 2026-11-17

- Q: Toko and Gudang in Model? → A: Remove. Only Percentage uses them.
- Q: Others safety in Model? → A: Others follow the formula of the method (Model: SS = Z × MAE). Replaced by Q1, Q5, and Q9.
- Q: FG inactive? → A: FG gives only sales. The sales go to RM through the BOM, and the RM run makes the forecast. See Q2 for the window-based RM and BOM safety.
  Replaced 2026-11-30 by [issuance-mode](../issuance-mode/README.md) BR8: the RM run reads RM Issuance plus the BOM.
- Q: Settings inputs in Model? → A: Hide them; Percentage still uses them (BR7).
- Q2: RM and BOM safety when FG is inactive? → A: Keep the window formula (BR6).
- Q3: What decides Toko and Gudang? → A: The M1 row `model_used` (BR3).
- Q4: Riwayat Penjualan in Model? → A: Hide it; Prodev and print keep the stored value (BR8).
- Q1: Others safety in Model? → A: The user asked why Others have no MAE. Answer: the Model and Percentage runs select only
  `is_others: false` (`forecast.run.shared.ts:738`, `:1021`, `:1029`). Others rows are manual and store `absolute_error: 0`
  and `mape: null` (`forecast.mutation.shared.ts:145-156`).
- Q1 (second): Others have no issuance and are overridden by hand. → A: Use % Safety × the manual M1 forecast. Replaced by Q5 and Q9.
- Q5: Toko and Gudang for FG Others? → A: FG Others need no safety stock; the planner sets the value by hand (BR4).
- Q6–Q8: Others safety method, period, and rounding? → A: Skipped; BR4 makes them void.
- Q9: How far does "Others without safety" go? → A: Hide safety stock, Toko, and Gudang on Others (BR5).
  Interpretation for the Ready stop: the calculation also drops them (BR4). Else hidden values still raise M1 and the BOM line.
- Finding: Others rows store `model_used` LINEAR_REGRESSION by default (`schema.prisma:464`), so BR3 reads only regular FG.

### Design session 2026-11-17

- D1: How are Others safety values set to 0? → A: "Hide saja": reads treat them as 0; stored values stay.
- D2: Others % Safety PATCH endpoint? → A: Keep it; the stored value has no effect.
- D3: Toko and Gudang report columns of Forecast FG in Model? → A: Omit them when the configured method is Model.
- D4: Others report requests that name safety columns? → A: Omit them from the options; an old request gets 0.

### Scope check 2026-11-17 (after the start bundle)

- Q: Hide the Grup Anchor settings tab and the Kertas Tester Recommendation tab in Model? → A: No. Keep both, and keep the anchor groups active, in both methods (anchor-group BR7, BR11 stay). No change to this design or the plan.

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| H06 | No wire schema change; values change only | D2, D4; old clients keep working |
| D11 | No delete of stored settings or Others safety data | D1 "hide dulu"; the rule can be reversed |
| FA01 | The API decides Toko, Gudang, and Others safety; the web only hides elements | `<Can>` and UI hiding are UX only |

## Ready

Ready: 2026-11-17, user. BR4 covers the calculation and the screen (Q9 interpretation, confirmed at the Ready stop).

Next: SA (`ui.md` requirements).
