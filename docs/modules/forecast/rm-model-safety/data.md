# Forecast — RM safety for Model FG — Data

Status: planned (`docs/plans/2026-11-30-rm-model-safety.md`)

No schema change, no migration, no stored value, no backfill. The change reads existing columns
for the M1 period (the start month and year of the opened period).

| Model (table) | Column | Use |
|---|---|---|
| `Forecast` (`forecasts`) | `model_used` | BR1: `MODEL` rows only (not `PERCENTAGE`) |
| `Forecast` (`forecasts`) | `is_actionable` | BR2, BR4: the first month of its run |
| `Forecast` (`forecasts`) | `base_forecast` | BR2: Base M1 |
| `Forecast` (`forecasts`) | `final_forecast` | BR3: stored Final M1, formula or planner value |
| `FGSafetyStock` (`fg_safety_stocks`) | `safety_stock_ratio` | BR2: % sistem |
| `FGSafetyStock` (`fg_safety_stocks`) | `additional_ratio` | BR2: % manual |
| `FGSafetyStock` (`fg_safety_stocks`) | `safety_stock_quantity` | BR4: Safety FC when M1 is not the first month of its run |
| `FinishGood` (`finish_goods`) | `is_others` | BR1: regular FG only |
| `ForecastSetting` (`forecast_settings`) | `fg_forecast_active` | BR1: FG Forecast active only |

## Derived values

The formulas of S, the M1 read, and the safety line are README BR2–BR4. Only S and the M1 read
stay unrounded. The safety line rounds half up to whole FG units.

A missing `fg_safety_stocks` row gives S = 0 and a safety line of 0. A MODEL run writes one row
for every month of the run (`internal/forecast.run.shared.ts:595-611`), so a missing row means
no run, as today.

## Invariants

No new database invariant. The read keeps three numeric invariants, checked by tests (AC8, AB2):
S ≥ 0, M1 read ≤ stored Final M1, safety line ≥ 0.
