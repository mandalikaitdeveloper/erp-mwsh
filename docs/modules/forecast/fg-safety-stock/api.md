# Forecast — FG safety stock — API

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/forecast/`)
and the route files in `apps/api/src/modules/application/forecast/`. This file names endpoints,
permissions, and contract changes. It does not copy Zod fields. Error envelope:
`apps/api/docs/ERROR_HANDLING.md`. No endpoint is added or removed.

## Changed endpoints

| Method | Path | Change | Permission | Success | Status |
|---|---|---|---|---|---|
| GET | `/api/app/forecast` (regular and `is_others=true`) | Row: Gudang, its percentage, M1 addition; M1 `gross_forecast`, `final_forecast`, `total_forecast`, `total_demand`, `need_produce` follow BR4; 13 Sales History months | `forecast:read` | 200 | planned (plan path: PENDING) |
| GET | `/api/app/forecast/:fg_slug` | Same row change as the list | `forecast:read` | 200 | planned (plan path: PENDING) |
| GET | `/api/app/forecast/export` | CSV values follow BR4 | `forecast:read` | 200 | planned (plan path: PENDING) |
| POST | `/api/app/forecast/report/print`, `/report/csv`, `/others/report/print`, `/others/report/csv` | Values follow BR4; safety columns per BR16; Sales History months come from the request columns | `forecast:read` | 200 | planned (plan path: PENDING) |
| GET | `/api/app/forecast/settings` | Returns the Safety Stock Gudang percentage | `forecast:read` or `forecast:rm:read` | 200 | planned (plan path: PENDING) |
| PUT | `/api/app/forecast/settings` | Accepts the percentage: 0, 10, 20, 30, 40, 50, 60, 70; another value → 422 | `forecast:settings` | 200 | planned (plan path: PENDING) |
| GET | `/api/app/forecast/rm`, `/api/app/forecast/rm/:rm_slug` | `FG_BOM` month need includes Toko and Gudang through M1 (BR8); no `safety_stock_outlet`; `total_safety_stock` = BOM safety line | `forecast:rm:read` | 200 | planned (plan path: PENDING) |
| GET, POST | `/api/app/forecast/rm/export`, `/rm/report/print`, `/rm/report/csv`, `/rm/planning/report` | No SS Outlet column; values follow BR8 | `forecast:rm:read` | 200 | planned (plan path: PENDING) |
| GET | `/api/app/forecast/recipe`, `/recipe/:fg_slug`, `/recipe/materials/:rm_slug` | BOM forecast follows BR4; no `safety_stock_outlet`; `total_safety_stock` = BOM safety line | `forecast:recipe:read` | 200 | planned (plan path: PENDING) |
| GET, POST | `/api/app/forecast/recipe/export/csv`, `/recipe/export/print`, `/recipe/report/print`, `/recipe/report/csv` | No SS Outlet column | `forecast:recipe:read` | 200 | planned (plan path: PENDING) |
| GET | `/api/app/forecast/rm/anchor-groups/...` preview | Unchanged: members get no Toko and no Gudang (BR9) | unchanged | 200 | implemented |

The field names below are proposals. The contract lock fixes them in `@erp/shared`.

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-10 | `ResponseForecastSchema`: new `safety_stock_warehouse` (Gudang, whole units) and `safety_stock_warehouse_percentage` (p used by the read) | no, additive | PENDING |
| 2026-11-10 | Forecast month: new `safety_addition` (Toko + Gudang inside `gross_forecast`; 0 outside M1) | no, additive | PENDING |
| 2026-11-10 | `gross_forecast` of M1 includes Toko and Gudang. `export_mode=PURE` exports this value | no shape change; value meaning changes | PENDING |
| 2026-11-10 | `safety_stock_outlet` on the FG row keeps its value; it is now part of M1 | no | PENDING |
| 2026-11-10 | `sales_history` maximum 12 → 13 months (M−13 to M−1) | no, wider | PENDING |
| 2026-11-10 | Settings request and response: new percentage field. The request default is 0, so an old body stays valid | no, additive | PENDING |
| 2026-11-10 | Settings history snapshot: new optional percentage field; a missing value reads as 0 | no, additive | PENDING |
| 2026-11-10 | RM row, planning row, recipe BOM, materials: the optional `safety_stock_outlet` is no longer sent | yes for meaning; the parse stays valid. `apps/web` drops its columns in the same branch | PENDING |
| 2026-11-10 | RM row, planning row, recipe BOM, materials: `total_safety_stock` = BOM safety line only | yes for meaning; same branch | PENDING |
| 2026-11-10 | `RmPlanningColumnSchema` and the RM report column list: `safety_stock_outlet` removed; a request with it → 422 | yes; `apps/web` stops sending it in the same branch | PENDING |
| 2026-11-10 | FG report: `safety_stock` column label "SAFETY STOCK FC"; `safety_stock_outlet` and a new Gudang column show the M1 parts (BR16) | no, additive column | PENDING |

The Integration API (`/api/integration/v1`) exposes none of these fields. The Postman
collection gets the settings field and the response examples in the plan.
