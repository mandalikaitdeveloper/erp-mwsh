# Forecast — RM safety for Model FG — API

Status: planned (`docs/plans/2026-11-30-rm-model-safety.md`)

Paths use the `/api/app` prefix. No request schema, response schema, status code, or permission
changes (H06: no shape change). Every endpoint below exists (`implemented`). Its values change for
an RM or FG of BR1 (`planned`). `@erp/shared` keeps its schemas; one comment changes (data.md).

## Endpoints whose values change

| Method | Path | Consumer | Permission | Fields whose value changes | Status |
|---|---|---|---|---|---|
| GET | `/forecast/rm` | Master RM, Recommendation, Work Order dialog | `forecast:rm:read` | `safety_stock`, `effective_safety_stock`, `planning.safety_stock`, `planning.monthly[].source_need` and `effective_need`, `planning.total_need`, `planning.total_need_two_months`, `planning.recommendation_quantity`, `recommendation_quantity`, `monthly_data[]` (`base_forecast`, `final_forecast`, `need_buy`), `total_forecast`, `total_demand`, `need_produce`, `net_stock`, `available_stock` (`rm/internal/rm-planning.read.shared.ts:197-247`) | planned |
| GET | `/forecast/rm?sortBy=need_produce` | Master RM and Recommendation sort | `forecast:rm:read` | the row order follows the new `need_produce` (`rm/internal/rm-planning.scope.shared.ts:303-339`) | planned |
| GET | `/forecast/rm/:rm_slug` | No web consumer found (`apps/web/src/features/forecast/rm/rm.service.ts` has no call); API clients | `forecast:rm:read` | the same fields as the list (`rm/internal/rm-forecast.read.shared.ts:817-851`) | planned |
| GET | `/forecast/rm/planning/report` | Bulk horizon material dialog (`apps/web/src/features/forecast/rm/planning.service.ts:45`) | `forecast:rm:read` | the list values it reads (`rm/rm-forecast.service.ts:125-129`) | planned |
| POST | `/forecast/rm/report/csv`, `/forecast/rm/report/print` | Forecast RM CSV and Print PDF | `forecast:rm:read` | the selected columns, with the list values | planned |
| GET | `/forecast/recipe` | Recipe BOM, Komposisi bahan | `forecast:recipe:read` | `calculation.safety_stock`; `calculation.ingredients[].monthly` (M1, and later months when the FG has opening stock); `calculation.ingredients[].safety_stock` | planned |
| POST | `/forecast/recipe/report/csv`, `/forecast/recipe/report/print` | Recipe CSV and Print PDF | `forecast:recipe:read` | the FG safety in the `bom-safety-stock` column when selected (`recipe/recipe.service.ts:265-291`) | planned |
| GET | `/forecast/recipe/materials/:rm_slug` | Materials | `forecast:recipe:read` | `allocations[].monthly`, `allocations[].safety_stock`, `totals`, `total_requirement`, `stock_gap` (`recipe/materials/materials.service.ts:109-127`) | planned |
| GET | `/forecast/rm/anchor-groups/:id/preview` | Anchor group preview dialog on `/forecast/settings` | `forecast:read` or `forecast:rm:read` | the non-member part of `anchor.stock_unit_need` and of the anchor safety (`rm/anchor-group/anchor-group.service.ts:171-177`) | planned |

## Endpoints that keep their values

| Method | Path | Consumer | Permission | Reason | Status |
|---|---|---|---|---|---|
| GET | `/forecast` | Forecast FG | `forecast:read` | Forecast FG is out of scope (BR7, AC11) | implemented (unchanged) |
| GET | `/forecast/rm/export` | Legacy read; only `rm.service.ts:72-74` defines a call, and no RM component uses it | `forecast:rm:read` | Its default rows have no Safety Stock column (`rm/rm-forecast.service.ts:87-114`). A selected column follows the list values | implemented (unchanged shape) |

Error cases and status codes do not change. The existing BOM guard can now answer 400 for an
extreme safety line (data.md, AC18). See [acceptance criteria](README.md#acceptance-criteria).
