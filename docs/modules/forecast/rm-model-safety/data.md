# Forecast — RM safety for Model FG — Data

Status: planned (`docs/plans/2026-11-30-rm-model-safety.md`)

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

The `fg_safety_stocks` query stays one batch for all FG of a call (`recipe/recipe-bom.shared.ts:112-118`).
It selects two more columns.

## Derived values

The formulas of S, the M1 read, and the safety line are README BR2–BR4. S is computed with a module-local `Prisma.Decimal` clone of precision 40 (the default 20 digits rounds 9,007,199,254,740,991.499954 to …991.5), so a half-up
boundary such as 0.5 stays exact (AC17 b). S and the M1 read stay unrounded. The safety line rounds S
with `ROUND_HALF_UP` to whole FG units, then passes the BOM guard before it becomes a number. The Safety FC of a later month stays a `Prisma.Decimal` until the same rounding and guard (today `recipe/recipe-bom.shared.ts:118` turns it into a number first, AC17 c, AC18 e). A safety line above the safe integer answers 400 (AC18 d); below it, the number is an exact integer, so `decimalProduct` (`lib/planning/recipe-bom.utils.ts:14-20`) starts exact. The net months keep the rounding of
`allocateBomForecast` (`lib/planning/recipe-bom.utils.ts:142-143`), and the recipe conversion keeps
its own rounding.

## Data states

- A forecast row without an `fg_safety_stocks` row can exist: a run writes safety rows only for the
  rows it writes (`internal/forecast.run.shared.ts:564-573`, `:595-611`), and a manual edit can meet
  a row without one (`internal/forecast.mutation.shared.ts:594-616`). Then S = 0 and the safety
  line is 0 (BR2, BR4).
- A legacy row can hold a negative Final. The M1 read is then 0, as the allocation already clamps
  it today (`recipe-bom.shared.ts:148-150`, AC18).

## Invariants

No new database invariant. The read keeps three numeric invariants, checked by tests (AC8, AC18):
S ≥ 0, 0 ≤ M1 read ≤ max(0, stored Final M1), safety line ≥ 0.

The existing BOM guard answers 400 "Hasil perhitungan BOM melebihi batas angka yang didukung" when
a converted value exceeds `Number.MAX_SAFE_INTEGER` (`lib/planning/recipe-bom.utils.ts:9`, `:24-25`).
The guard runs in the Recipe and materials conversion (`convertBomAmount`, `bomPeriodToAmount`,
`bomValueToAmount`) and for an anchor RM in RM planning (`rm/internal/rm-planning.read.shared.ts:178-184`).
The guard compares the Decimal magnitude with the bound before `toNumber`, so 9,007,199,254,740,991.01 answers 400 (`lib/planning/recipe-bom.utils.ts:22-28`). A regular RM read converted with `toNumber` before T7 (`rm/internal/rm-forecast.read.shared.ts:676-679`, `:849-852`).
BR11 converts its safety line through the same guard.
With the safety line, the guard can now fire for a Recipe, materials, or Forecast RM read that passed before.
Example: Base 1,000, % sistem 35, % manual 999.99, recipe 999,999,999,999 (AC18 b). Both inputs pass their schemas
(`packages/shared/src/forecast/forecast.schema.ts:41`, `packages/shared/src/forecast/recipe/recipe.schema.ts:8-15`).

## Shared comment

`packages/shared/src/forecast/recipe/recipe.schema.ts:58-59` describes `safety_source: FORECAST` as
"FC Safety of Forecast FG". The comment changes to name the Model case of BR2–BR4. The schema does
not change.
