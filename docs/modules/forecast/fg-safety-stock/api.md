# Forecast — FG safety stock — API

The source of truth is `@erp/shared` (`packages/shared/src/forecast/`) and the route files in
`apps/api/src/modules/application/forecast/`. This file names endpoints, permissions, and contract
changes. It does not copy Zod fields. Error envelope: `apps/api/docs/ERROR_HANDLING.md`. Postman:
folder "Forecast → FG safety stock".

## Endpoints

One endpoint is new. The others exist and change their values or fields.

| Method | Path | Purpose or change | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| PUT | `/api/app/forecast/settings/horizon` | New. Set the shared Forecast FG horizon; writes the activity log | `forecast:horizon-settings` | 200 | 401, 403, 422 | implemented |
| GET | `/api/app/forecast/settings` | Returns the Safety Stock Gudang scope settings and the shared horizon (active contract: [percentage-settings api](../percentage-settings/api.md)) | `forecast:read` or `forecast:rm:read` | 200 | 401, 403 | implemented |
| PUT | `/api/app/forecast/settings` | Accepts the scope settings (`warehouse_safety`, required since 2026-12-05); never writes the horizon | `forecast:settings` | 200 | 401, 403, 422 | implemented |
| GET | `/api/app/forecast` (regular and `is_others=true`) | Every PERCENTAGE month with Toko and Gudang (BR24); Gudang fields; 13 Sales History months; the Need Produce sort | `forecast:read` | 200 | 400, 401, 403, 422 | implemented |
| GET | `/api/app/forecast/:fg_slug` | The same row change as the list | `forecast:read` | 200 | 401, 403, 404, 422 | implemented |
| GET | `/api/app/forecast/export` | CSV with the M1 values and the report columns below | `forecast:read` | 200 | 400, 401, 403, 422 | implemented |
| POST | `/api/app/forecast/report/print`, `/report/csv`, `/others/report/print`, `/others/report/csv` | Report columns below; Sales History months per BR16 | `forecast:read` | 200 | 400, 401, 403, 409, 413, 422 | implemented |
| GET | `/api/app/forecast/rm`, `/api/app/forecast/rm/:rm_slug` | `FG_BOM` need includes Toko and Gudang through M1; safety per BR8a or BR8b; 13 Sales History months | `forecast:rm:read` | 200 | 400 (list query), 401, 403, 404, 422 (detail) | implemented |
| GET, POST | `/api/app/forecast/rm/export`, `/rm/report/print`, `/rm/report/csv` | One default Safety Stock column; Sales History months per BR16 | `forecast:rm:read` | 200 | 400, 401, 403, 409; POST also 413, 422 | implemented |
| GET | `/api/app/forecast/recipe` (with a period), `/recipe/materials/:rm_slug` | BOM forecast follows M1; safety per BR8a or BR8b; the BOM calculation and the materials response name the safety source | `forecast:recipe:read` | 200 | 401, 403, 404, 422 | implemented |
| POST | `/api/app/forecast/recipe/report/print`, `/recipe/report/csv` | `bom-safety-stock` follows BR8a or BR8b. It is the only safety column; a request that names `bom-safety-stock-outlet` or `bom-total-safety-stock` gets 422 | `forecast:recipe:read` | 200 | 400, 401, 403, 409, 413, 422 | implemented |
| GET | `/api/app/forecast/recipe/export/csv`, `/recipe/export/print` | No change: these exports hold recipe lines and no safety column | `forecast:recipe:read` | 200 | 401, 403, 422 | implemented |

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 422 | `VALIDATION_ERROR` | A removed report column key (see Contract changes); a percentage outside 0, 10–70; a horizon outside 1–12; an extra field in the horizon body; `sales_history_view` outside 1–12; any other query, param, or report body that fails its schema. Exception: the RM list and the RM export query return 400 | implemented |
| 413 | `PAYLOAD_TOO_LARGE` | A report body (`POST …/report/print`, `…/report/csv`) above 16 MiB | implemented |
| 403 | `FORBIDDEN` | The horizon PUT without `forecast:horizon-settings`, also with `forecast:settings` alone | implemented |
| 400 | `VALIDATION_ERROR` | A query of `GET /api/app/forecast/rm` or `/rm/export` that fails its schema (`validate(..., 400)` in `rm-forecast.route.ts`) | implemented |
| 400 | `BAD_REQUEST` | `sortBy=need_produce` with more than 50,000 candidates: "Data terlalu besar. Persempit filter; maksimal 50.000 baris." | implemented |

## Contract changes

Until 2026-12-05 every change was additive. On 2026-12-05 the global percentage was replaced by the scope settings, a breaking request change; the active contract is [percentage-settings api](../percentage-settings/api.md). The rows below are history.

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-10 | Settings request and response: `warehouse_safety_stock_percentage`. The request default is 0, so an old body stays valid | no | none (inline build) |
| 2026-11-10 | Settings response: `fg_horizon_months`. New request schema for the horizon PUT (strict) | no | none |
| 2026-11-10 | Settings history snapshot: optional percentage; a missing value reads as 0 | no | none |
| 2026-11-10 | `ResponseForecastSchema`: `safety_stock_warehouse`, `safety_stock_warehouse_percentage`; month `safety_addition` (optional; absent reads as 0) | no | none |
| 2026-11-10 | `gross_forecast` of M1 includes Toko and Gudang. `safety_stock` on the FG row is FC Safety only | value meaning | none |
| 2026-11-10 | `sales_history` maximum 12 → 13 on the FG and the RM response | no, wider | none |
| 2026-11-10 | FG and RM query and report query: optional `sales_history_view` (1–12) | no | none |
| 2026-11-10 | Recipe BOM and materials responses: optional `safety_source` (`FORECAST` or `AVG_SALES`) and `safety_window_months` | no | none |
| 2026-11-10 | RM, planning, Recipe BOM, and materials: `safety_stock` follows BR8a or BR8b | value meaning | none |
| 2026-11-10 | Removed from the RM, planning, Recipe BOM, and materials responses: `safety_stock_outlet` and `total_safety_stock`. Removed report keys: `safety_stock_outlet`, `total_safety_stock` (RM), `bom-safety-stock-outlet`, `bom-total-safety-stock` (Recipe). A request that names one gets 422 (report POST) or 400 (RM export query). The web drops an old id before the request. The FG field `safety_stock_outlet` (Safety Stock Toko) stays | yes, for an explicit old key (issue #229) | `docs/plans/2026-11-10-forecast-remove-deprecated-safety-fields.md` |
| 2026-11-10 | New permission key `forecast:horizon-settings` in `packages/shared/src/rbac/` | no | none |
| 2026-12-04 | Month `safety_addition` and `gross_forecast` hold Toko and Gudang in every PERCENTAGE month, not only M1 (BR24). `safety_stock_outlet` and `safety_stock_warehouse` are above 0 when any window month is PERCENTAGE. No schema change. FG report labels `SS TOKO (DI M1)` and `SS GUDANG (DI M1)` become `SS TOKO (PER BULAN)` and `SS GUDANG (PER BULAN)` | value meaning | `docs/plans/2026-12-04-forecast-safety-all-months.md` |

## Report columns

FG report (`packages/shared/src/forecast/forecast-report.ts`), Forecast FG and Others, CSV and print:

| Column id | Label | Value |
|---|---|---|
| `safety_stock` | SAFETY STOCK FC | FC Safety only |
| `safety_stock_outlet` | SS TOKO (PER BULAN) | Toko, a part of every PERCENTAGE month |
| `safety_stock_warehouse` | SS GUDANG (PER BULAN) | Gudang, a part of every PERCENTAGE month |
| `sales-history` | ACT <month> | The months of `sales_history_view`, else of `sales_history_months` |
| `forecast-values` | FC <month> | Final forecast; every PERCENTAGE month after the addition. PURE: gross |

The web adds the Toko and Gudang columns after Safety Stock FC (`withSafetyAdditionColumns`).

RM, Recommendation, Recipe BOM, and materials reports: one Safety Stock column (`safety_stock`,
`bom-safety-stock`). No outlet key and no total key exists for these reports.
