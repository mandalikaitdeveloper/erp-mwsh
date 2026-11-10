# Forecast — FG safety stock — API

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/forecast/`)
and the route files in `apps/api/src/modules/application/forecast/`. This file names endpoints,
permissions, and contract changes. It does not copy Zod fields. Error envelope:
`apps/api/docs/ERROR_HANDLING.md`. No endpoint is added or removed.

## Changed endpoints

| Method | Path | Change | Permission | Success | Status |
|---|---|---|---|---|---|
| GET | `/api/app/forecast` (regular and `is_others=true`) | Row: Gudang, its percentage, M1 addition; M1 `gross_forecast`, `final_forecast`, `total_forecast`, `total_demand`, `need_produce` follow BR4; 13 Sales History months. `sortBy=need_produce` orders by the shown Need Produce (BR12); above the candidate bound → 400 | `forecast:read` | 200 | planned (plan path: PENDING) |
| GET | `/api/app/forecast/:fg_slug` | Same row change as the list | `forecast:read` | 200 | planned (plan path: PENDING) |
| GET | `/api/app/forecast/export` | CSV values follow BR4 and the FG report columns below | `forecast:read` | 200 | planned (plan path: PENDING) |
| POST | `/api/app/forecast/report/print`, `/report/csv`, `/others/report/print`, `/others/report/csv` | Values follow BR4; columns per BR16 (below); Sales History months come from the request columns | `forecast:read` | 200 | planned (plan path: PENDING) |
| GET | `/api/app/forecast/settings` | Returns the Safety Stock Gudang percentage | `forecast:read` or `forecast:rm:read` | 200 | planned (plan path: PENDING) |
| PUT | `/api/app/forecast/settings` | Accepts the percentage: 0, 10, 20, 30, 40, 50, 60, 70; another value → 422 | `forecast:settings` | 200 | planned (plan path: PENDING) |
| GET | `/api/app/forecast/rm`, `/api/app/forecast/rm/:rm_slug` | `FG_BOM` month need includes Toko and Gudang through M1; `FG_BOM` `safety_stock` = BOM safety line × BOM, per mode (BR8a active, BR8b inactive for anchor group RM); `RM_ENGINE` unchanged (BR11); no `safety_stock_outlet`, no `total_safety_stock` | `forecast:rm:read` | 200 | planned (plan path: PENDING) |
| GET, POST | `/api/app/forecast/rm/export`, `/rm/report/print`, `/rm/report/csv`, `/rm/planning/report` | One Safety Stock column; a request with `safety_stock_outlet` or `total_safety_stock` → 422; values follow BR8 | `forecast:rm:read` | 200 | planned (plan path: PENDING) |
| GET | `/api/app/forecast/recipe`, `/recipe/:fg_slug`, `/recipe/materials/:rm_slug` | BOM forecast follows BR4; `safety_stock` = BOM safety line × BOM, per mode (BR8a, BR8b); no `safety_stock_outlet`, no `total_safety_stock` (also not in the materials totals) | `forecast:recipe:read` | 200 | planned (plan path: PENDING) |
| GET, POST | `/api/app/forecast/recipe/export/csv`, `/recipe/export/print`, `/recipe/report/print`, `/recipe/report/csv` | One Safety Stock column | `forecast:recipe:read` | 200 | planned (plan path: PENDING) |
| GET | `/api/app/forecast/rm/anchor-groups/...` preview | Member numbers unchanged: members get no Toko and no Gudang (BR9). The preview reads the forecast months only | unchanged | 200 | implemented |

The field names below are proposals. The contract lock fixes them in `@erp/shared`.

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-10 | `ResponseForecastSchema`: new `safety_stock_warehouse` (Gudang, whole units) and `safety_stock_warehouse_percentage` (p used by the read) | no, additive | PENDING |
| 2026-11-10 | Forecast month: new `safety_addition` (Toko + Gudang inside `gross_forecast`; 0 outside M1) | no, additive | PENDING |
| 2026-11-10 | `gross_forecast` of M1 includes Toko and Gudang. `export_mode=PURE` exports this value | no shape change; value meaning changes | PENDING |
| 2026-11-10 | `safety_stock` on the FG row = FC Safety only; `safety_stock_outlet` keeps its value and is now part of M1 | no | PENDING |
| 2026-11-10 | `sales_history` maximum 12 → 13 months (M−13 to M−1) | no, wider | PENDING |
| 2026-11-10 | Settings request and response: new percentage field. The request default is 0, so an old body stays valid | no, additive | PENDING |
| 2026-11-10 | Settings history snapshot: new optional percentage field; a missing value reads as 0 | no, additive | PENDING |
| 2026-11-10 | RM row, planning row, recipe BOM, materials row and totals: `safety_stock` = BOM safety line × BOM. FG Forecast active: FC Safety (D7). Inactive: issuance mean of N months in place of 3 (D11). Which read uses which mode: [flow.md](flow.md#bom-safety-source-per-mode) | yes for meaning; no shape change; same branch | PENDING |
| 2026-11-10 | RM row, planning row, recipe BOM, materials row and totals: the optional `safety_stock_outlet` and `total_safety_stock` are removed (D1, D10) | yes; a parse stays valid, every consumer below changes in the same branch | PENDING |
| 2026-11-10 | `RmPlanningColumnSchema` and the RM report column list: `safety_stock_outlet` and `total_safety_stock` removed; a request with them → 422 | yes; `apps/web` stops sending them in the same branch | PENDING |
| 2026-11-10 | FG report columns: see Report columns | no, additive column | PENDING |

## Report columns

FG report (`packages/shared/src/forecast/forecast-report.ts`), Forecast FG and Others, CSV and print:

| Column id | Label | Value now | Value before |
|---|---|---|---|
| `safety_stock` | SAFETY STOCK FC | FC Safety (BR7, BR19). CSV and print show the number only | "TOTAL SAFETY STOCK": CSV FC + Toko; print `formatSafetyStockBreakdown` "total (FC x + Toko y)" |
| `safety_stock_outlet` | SS TOKO (DI M1) | Toko, a part of M1 (BR4) | no column |
| `safety_stock_warehouse` (new) | SS GUDANG (DI M1) | Gudang, a part of M1 (BR1, BR4) | — |
| `total_demand` | JML FC | Total Fc + FC Safety; PURE: gross total + FC Safety | same formula; Toko was not in it |
| `forecast-values` | FC <month> | final forecast; M1 after BR4. PURE: gross, M1 with Toko and Gudang | M1 without Toko and Gudang |

`formatSafetyStockBreakdown` is removed. The web print (`forecast-print.ts:243`) shows the FC
Safety number. The web column id map (`components/index.tsx:128`) stops mapping
`safety_stock_outlet` to `safety_stock`.

RM, Recipe BOM, and materials reports: one `safety_stock` column, label "Safety Stock", value
of the response (BR8a or BR8b). The keys `safety_stock_outlet` and `total_safety_stock` are removed.

## Consumers of the removed RM fields

Change all of them in the same branch (H06). A stored column preference with an old key must be
filtered before a report request, or the request gets 422.

| Layer | Consumer |
|---|---|
| API | `lib/planning/recipe-bom.utils.ts:44-58,79-97,99-154` (`BomFgProjection`, `convertFgAllocation`, totals), `recipe/recipe.service.ts:37-76,297`, `recipe/materials/materials.service.ts:105-126` (total need uses the safety total), `rm/internal/rm-planning.source.shared.ts:126,148,236,284,322`, `rm/internal/rm-planning.read.shared.ts:163-201`, `rm/internal/rm-forecast.mapper.utils.ts:166-167` (`RM_ENGINE`), `rm/internal/rm-planning.report.shared.ts:16,61-62,93-94`, `rm/rm-forecast.service.ts:511,529` |
| Shared | `forecast/rm/rm-forecast.schema.ts:129-130`, `rm/rm-planning.schema.ts:25,91-92`, `recipe/recipe.schema.ts:56-57,64-65`, `recipe/materials/materials.schema.ts:38-39,60-61` |
| Web | `rm/components/columns.tsx:225-250,317`, `rm/components/recommendation-columns.tsx:175-176`, `rm/planning-report.ts:32,57-59,101,137`, `recipe/components/recipe-bom-columns.tsx:44-48`, `recipe/components/recipe-material-details.tsx:24-25`, `recipe/materials/components/material-allocations.tsx:29-35` |

`rm/components/columns.tsx:317` and `rm/planning-report.ts:57` use `total_safety_stock === undefined`
to detect the `RM_ENGINE` row. That check needs another signal after the removal.

The Integration API (`/api/integration/v1`) exposes none of these fields. The Postman
collection gets the settings field and the response examples in the plan.
