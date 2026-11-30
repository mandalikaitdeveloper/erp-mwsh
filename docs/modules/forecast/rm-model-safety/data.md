# Forecast — RM safety for Model FG — Data

Status: implemented on `bugfix/rm-model-safety-line`

No schema change, no migration, no stored value, no backfill. The change reads existing columns
for the M1 period (the start month and year of the opened period).

| Model (table) | Column | Use |
|---|---|---|
| `Forecast` (`forecasts`) | `model_used` | BR1: a Model row has a value other than `PERCENTAGE` (`packages/shared/src/enums.ts:33-44`) |
| `Forecast` (`forecasts`) | `is_actionable` | BR2, BR4: the first month of its run |
| `Forecast` (`forecasts`) | `base_forecast` | BR2: Base M1 |
| `Forecast` (`forecasts`) | `final_forecast` | BR3: stored Final M1, formula or planner value |
| `FGSafetyStock` (`fg_safety_stocks`) | `safety_stock_ratio` | BR2: % sistem |
| `FGSafetyStock` (`fg_safety_stocks`) | `additional_ratio` | BR2: % manual |
| `FGSafetyStock` (`fg_safety_stocks`) | `safety_stock_quantity` | BR4: Safety FC when M1 is not the first month of its run |
| `FinishGood` (`finish_goods`) | `is_others` | BR1: Others FG are out |
| `ForecastSetting` (`forecast_settings`) | `fg_forecast_active` | BR1: FG Forecast active only |

The `fg_safety_stocks` query stays one batch for all FG of a call (`recipe/recipe-bom.shared.ts:139-146`).
It selects two more columns.

## Derived values

A module-local precision-40 Decimal computes S and the M1 read under BR2–BR4 (`recipe/recipe-bom.shared.ts:69-87`).
The projection subtracts unrounded S from Final M1 before converting the gross month to a number.
It rounds the safety line half up to whole FG units and checks its magnitude before conversion.
A later month applies the same rounding and guard to its stored Safety FC (AC17 c, AC18 e).
The BOM uses precision 40 for the product before each line's floor (`lib/planning/recipe-bom.utils.ts:16-44`).
Opening FG stock applies only to demand. The net months retain their existing rounding (`recipe-bom.utils.ts:149-150`).

## Data states

- A forecast row without an `fg_safety_stocks` row can exist: a run writes safety rows only for the
  rows it writes (`internal/forecast.run.shared.ts:564-573`, `:595-611`), and a manual edit can meet
  a row without one (`internal/forecast.mutation.shared.ts:594-616`). Then S = 0 and the safety
  line is 0 (BR2, BR4).
- A legacy row can hold a negative Final. The M1 read is then 0, as the allocation already clamps
  it today (`recipe-bom.shared.ts:181-192`, AC18).

## Invariants

No new database invariant. The read keeps three numeric invariants, checked by tests (AC8, AC18):
S ≥ 0, 0 ≤ M1 read ≤ max(0, stored Final M1), safety line ≥ 0.

The existing BOM guard answers 400 "Hasil perhitungan BOM melebihi batas angka yang didukung" when
a converted value exceeds `Number.MAX_SAFE_INTEGER` (`lib/planning/recipe-bom.utils.ts:30-35`).
The guard runs in the Recipe and materials conversion (`convertBomAmount`, `bomPeriodToAmount`,
`bomValueToAmount`) and for an anchor RM in RM planning (`rm/internal/rm-planning.read.shared.ts:178-184`).
The guard compares the Decimal magnitude with the bound before `toNumber`, so 9,007,199,254,740,991.01 answers 400 (`lib/planning/recipe-bom.utils.ts:30-35`).
The regular RM list and detail use the same guard (`rm/internal/rm-forecast.read.shared.ts:680`, `:854`).
With the safety line, the guard can now fire for a Recipe, materials, or Forecast RM read that passed before.
Example: Base 1,000, % sistem 35, % manual 999.99, recipe 999,999,999,999 (AC18 b). Both inputs pass their schemas
(`packages/shared/src/forecast/forecast.schema.ts:41`, `packages/shared/src/forecast/recipe/recipe.schema.ts:8-15`).

## Shared comment

`packages/shared/src/forecast/recipe/recipe.schema.ts:58-61` documents the Model safety source, later months and missing rows.
The existing `safety_source` enum identifies the active forecast or the issuance average.
