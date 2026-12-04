# Forecast Method Scope API

Status: implemented on the feature branch ([plan](../../../plans/2026-11-17-forecast-method-scope.md)).

Paths use the /api/app prefix. No endpoint, permission key, request schema, or response schema changes.
The change alters values only. Every response keeps its current `@erp/shared` shape (H06).

| Method | Path | Consumer | Permission | Value change |
| --- | --- | --- | --- | --- |
| GET | /forecast/settings | Settings, FG, Others, RM | `forecast:read` or `forecast:rm:read` | none |
| PUT | /forecast/settings | Settings | `forecast:settings` | none; hidden inputs arrive with their stored values (BR9) |
| GET | /forecast, /forecast/:fg_slug | Forecast FG and Others | `forecast:read` | Regular FG: `safety_stock_outlet` and `safety_stock_warehouse` are 0 unless a window month row is PERCENTAGE; a month `safety_addition` is 0 unless that month row is PERCENTAGE (BR3; fg-safety-stock BR24). Others: those three and `safety_stock` are 0, `safety_percentage` is 0, and `safety_stock_summary` is null (BR4; be security L1). `sortBy=need_produce` orders by the same values |
| POST | /forecast/report/print, /forecast/report/csv | Forecast FG report | `forecast:read` | Same values as the list. With the configured method Model, the default columns omit `safety_stock_outlet` and `safety_stock_warehouse` (D3). A request that names them gets their values |
| POST | /forecast/others/report/print, /forecast/others/report/csv | Forecast Others report | `forecast:read` | The default columns omit `safety_percentage`, `safety_stock`, `safety_stock_outlet`, and `safety_stock_warehouse`. A request that names them, or `safety_stock_ratio`, gets 0 (D4) |
| PATCH | /forecast/others/safety-percentage | none (the web caller was removed) | `forecast:adjust` | none; the stored value has no effect on any read (D2, BR4) |
| GET | /forecast/rm, /forecast/rm/:rm_slug | Forecast RM | `forecast:rm:read` | `FG_BOM` rows follow the BOM values below. `RM_ENGINE` rows do not change |
| POST | /forecast/rm/report/print | Forecast RM report | `forecast:rm:read` | Model label gate per BR1 |
| GET | /forecast/recipe, /forecast/recipe/materials/:rm_slug | Recipe BOM | `forecast:recipe:read` | Toko and Gudang per BR3. The safety line of an Others FG is 0 in both FG Forecast states (BR4) |
| POST | /forecast/recipe/report/print, /forecast/recipe/report/csv | Recipe BOM report | `forecast:recipe:read` | Same values as the read |

The shared helper `canShowForecastModel` drops its `kind` argument. It is a library function, not a wire schema.
See [acceptance criteria](README.md#acceptance-criteria).
