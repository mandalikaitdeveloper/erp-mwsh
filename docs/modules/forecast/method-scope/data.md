# Forecast Method Scope Data

Status: implemented on the feature branch ([plan](../../../plans/2026-11-17-forecast-method-scope.md)).

No Prisma model, column, constraint, or migration changes.

- `ForecastSetting` keeps every field. Hidden inputs keep their stored values (BR9).
- `Forecast.model_used` of the M1 row decides the Toko and Gudang addition of a regular FG (BR3).
  Others rows store the schema default `LINEAR_REGRESSION` (`schema.prisma:464`); BR4 uses `FinishGood.is_others` instead.
- `FinishGoodForecastParam.safety_percentage` and the `FGSafetyStock` rows of Others stay stored. Reads ignore them (BR4, D1).
- Toko and Gudang stay computed on read and never stored (fg-safety-stock BR5).
