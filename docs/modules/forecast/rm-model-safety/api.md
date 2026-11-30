# Forecast — RM safety for Model FG — API

Status: planned (`docs/plans/2026-11-30-rm-model-safety.md`)

Paths use the `/api/app` prefix. No request schema, response schema, status code, or permission
changes (H06: no shape change). Every endpoint below exists (`implemented`). Its values change for
an RM or FG of BR1 (`planned`). `@erp/shared` keeps its schemas; one comment changes (data.md).

## Endpoints whose values change

| Method | Path | Consumer | Permission | Fields whose value changes | Status |
|---|---|---|---|---|---|
| GET | `/forecast/rm` | Master RM, Recommendation, Work Order dialog | `forecast:rm:read` | `safety_stock`, `effective_safety_stock`, `planning.safety_stock`, `planning.monthly[].source_need` and `effective_need`, `planning.total_need`, `planning.total_need_two_months`, `planning.recommendation_quantity`, `planning.anchor.coverage_months` (anchor rows), top-level `total_need`, `recommendation_quantity`, `monthly_data[]` (`base_forecast`, `final_forecast`, `need_buy`), `total_forecast`, `total_demand`, `need_produce`, `net_stock`, `available_stock` (`rm/internal/rm-planning.read.shared.ts:86-98`, `:197-247`) | planned |
| GET | `/forecast/rm?sortBy=need_produce` | Master RM and Recommendation sort | `forecast:rm:read` | the row order follows the new `need_produce`, read in candidate batches of at most 1,000 with horizon 2 before pagination (`rm/internal/rm-planning.scope.shared.ts:315-320`, `:338-339`). The page shows the need of the request horizon; an anchor RM whose member RM has Prodev supply finished inside one horizon but not the other can differ from its sort value, as today (README Open questions) | planned |
| GET | `/forecast/rm/:rm_slug` | No web consumer found (`apps/web/src/features/forecast/rm/rm.service.ts` has no call); API clients | `forecast:rm:read` | the same fields as the list (`rm/internal/rm-forecast.read.shared.ts:817-851`) | planned |
| GET | `/forecast/rm/planning/report` | Bulk horizon material dialog (`apps/web/src/features/forecast/rm/planning.service.ts:45`) | `forecast:rm:read` | the list values it reads (`rm/rm-forecast.service.ts:125-129`) | planned |
| GET | `/forecast/rm/export` | Legacy read; `rm.service.ts:72-74` defines a call, and no RM component uses it | `forecast:rm:read` | Default mode: `BASE_FORECAST`, `FINAL_FORECAST`, `NEED_BUY` per month, `NEED_PURCHASE`, and `RECOMMENDATION_QUANTITY`, from the list read (`rm/rm-forecast.service.ts:98-112`). `NEED_PURCHASE` = M1 final − `current_stock`, computed once per RM and copied to every month row. AC1: M1 600 → 440, `NEED_PURCHASE` −400 → −560. Table mode: the selected columns | planned |
| POST | `/forecast/rm/report/csv`, `/forecast/rm/report/print` | Forecast RM CSV and Print PDF | `forecast:rm:read` | the selected columns, with the list values | planned |
| GET | `/forecast/recipe` | Recipe BOM, Komposisi bahan | `forecast:recipe:read` | `calculation.forecast` (FG level, `recipe/recipe.service.ts:47-53`), `calculation.safety_stock`, `calculation.ingredients[].monthly`, `calculation.ingredients[].safety_stock`. M1 changes; a later month changes when the FG has opening stock | planned |
| POST | `/forecast/recipe/report/csv`, `/forecast/recipe/report/print` | Recipe CSV and Print PDF | `forecast:recipe:read` | the FG safety in the `bom-safety-stock` column when selected (`recipe/recipe.service.ts:265-291`) | planned |
| GET | `/forecast/recipe/materials/:rm_slug` | Materials | `forecast:recipe:read` | `allocations[].monthly`, `allocations[].safety_stock`, `totals`, `total_requirement`, `stock_gap` (`recipe/materials/materials.service.ts:109-127`) | planned |
| GET | `/forecast/rm/anchor-groups/:id/preview` | Anchor group preview dialog on `/forecast/settings` | `forecast:read` or `forecast:rm:read` | `anchor.stock_unit_need`, through its non-member part (`rm/anchor-group/anchor-group.service.ts:171-177`, `rm/internal/rm-planning.source.shared.ts:324-336`, `anchor-group.read.shared.ts:185-192`). `anchor.sheets` and `anchor.packs` come from the member need and keep their values. The preview has no safety field | planned |

## Endpoints that keep their values

| Method | Path | Consumer | Permission | Reason | Status |
|---|---|---|---|---|---|
| GET | `/forecast` | Forecast FG | `forecast:read` | Forecast FG is out of scope (BR7, AC11) | implemented (unchanged) |

## Errors

Error cases do not change, except the 400 of README BR11. The existing 400 becomes reachable through the safety
line: `GET /forecast/recipe` (`convertBomAmount`, `recipe/recipe.service.ts:63-67`) and
`GET /forecast/recipe/materials/:rm_slug` answer 400 "Hasil perhitungan BOM melebihi batas angka yang didukung" when a converted value exceeds
`Number.MAX_SAFE_INTEGER` (data.md, AC18 b). An anchor RM read in RM planning has the same guard. BR11 adds it to the safety line of a
regular RM: `GET /forecast/rm`, `GET /forecast/rm/:rm_slug`, and every read built on them (planning
report, CSV, print, legacy export) answer the same 400 for an extreme safety line (AC18 b). See [acceptance criteria](README.md#acceptance-criteria).
