# Forecast — RM safety for Model FG — API

Status: planned (`docs/plans/2026-11-30-rm-model-safety.md`)

Paths use the `/api/app` prefix. No request schema, response schema, status code, or permission
changes (H06: no shape change). The values of the fields below change for an RM that a BR1 FG
uses. `@erp/shared` stays as it is.

## Endpoints

| Method | Path | Consumer | Permission | Fields whose value changes |
|---|---|---|---|---|
| GET | `/forecast/rm` | Master RM, Recommendation | `forecast:rm:read` | `effective_safety_stock`, `planning.safety_stock`, `planning.monthly[].source_need` and `effective_need`, `total_forecast`, `total_need`, `total_demand`, `net_stock`, `available_stock`, `recommendation_quantity` |
| GET | `/forecast/rm/export` | Forecast RM CSV | `forecast:rm:read` | the same values as the list |
| POST | `/forecast/rm/report/csv`, `/forecast/rm/report/print` | Forecast RM reports | `forecast:rm:read` | the same values as the list |
| GET | `/forecast/recipe` | Recipe list, Komposisi bahan | `forecast:recipe:read` | per FG `projection.forecast[].amount` (M1, and later months when the FG has opening stock) and `projection.safety_stock` |
| POST | `/forecast/recipe/report/csv`, `/forecast/recipe/report/print` | Recipe reports | `forecast:recipe:read` | the same values as the list |
| GET | `/forecast/recipe/materials/:rm_slug` | Materials | `forecast:recipe:read` | per FG allocation `forecast` (as the recipe list) and `safety_stock` |
| GET | `/forecast` | Forecast FG | `forecast:read` | none: Forecast FG keeps its values (BR7, AC11) |

Every other forecast endpoint keeps its values, and no write path changes. The README
`Codebase findings` names the reads that do not use the projection.

Error cases and status codes do not change. See [acceptance criteria](README.md#acceptance-criteria).
