# Forecast PERCENTAGE settings per Top 6 scope — Flow

Status: planned. No state machine, queue, or new endpoint. The flow is the read-time resolution of
Toko and Gudang per FG, shared by four callers.

## One resolver for the four callers

Today each caller passes Sales M−1 and one global percentage to `resolveFgSafetyAddition`
(`internal/forecast.mapper.utils.ts:68-82`). After the change, each caller passes the FG's scope
settings and its sales window values. One internal module owns the shared parts:

`apps/api/src/modules/application/forecast/internal/forecast.safety-scope.shared.ts`

| Part | Job |
| --- | --- |
| `loadWarehouseSafetyScopes(db)` | Reads the six columns once per request; returns `{ top6, others }` |
| `loadForecastGroupRanks(db, period)` | Moves here from `forecast.read.shared.ts:62-79` without a rule change; returns group id → rank for Sales M−1 of the period |
| `resolveSafetyScope(groupId, ranks, scopes)` | Rank 1–6 → `top6`; else `others` (README BR1) |
| `maxSalesWindow(scopes)` | The longest sales window, so each caller loads enough issuance months |

Pure helpers stay in `apps/api/src/lib/planning/forecast.formula.utils.ts` (no module import, A08):

- `averagePositiveSales(sales: number[])`: sum ÷ count of months above 0; 0 when none (BR4).
- `warehouseSafetyStock(averageSales, percentage)`: unchanged ROUND(x × p ÷ 100); its input becomes the average.

`ForecastSafetyAddition` gains `applicationMonths`. `buildForecastResponse` adds the addition at
window index k only when `k < applicationMonths` and the row is PERCENTAGE (BR6). `NO_SAFETY_ADDITION`
keeps 0 for every field.

## Sequence per caller

```mermaid
sequenceDiagram
  participant C as Caller (list, detail, sort, BOM)
  participant S as safety-scope.shared
  participant DB as Postgres
  participant M as mapper
  C->>S: loadWarehouseSafetyScopes + loadForecastGroupRanks(period)
  S->>DB: forecast_settings row; group sales of M−1 (one query each)
  C->>DB: issuance M−W..M−1 for the FG batch (W = maxSalesWindow)
  C->>S: resolveSafetyScope(fg group, ranks, scopes)
  C->>M: resolveFgSafetyAddition(scope settings, sales of the scope window, Toko)
  M-->>C: addition {outlet, warehouse, percentage, applicationMonths}
  C->>M: buildForecastResponse(..., addition)
```

| Caller | File | Issuance months loaded today | After |
| --- | --- | --- | --- |
| Forecast FG list and reports | `internal/forecast.read.shared.ts:500` | 13 (screen) or `sales_history_months` (report) | max(current, W) |
| FG detail | `internal/forecast.read.shared.ts:597` | `sales_history_months` | max(current, W) |
| Need Produce sort | `internal/forecast.read.shared.ts:265` | 1 per batch of 1,000 | W per batch of 1,000; the candidate SQL also selects the FG group id |
| BOM projection | `recipe/recipe-bom.shared.ts:172` | `issuanceMonths` (4, or the AVG_SALES window) | max(issuanceMonths, W) |

The group ranks are one query per request (about 32 groups on the development database, group-top6
findings). The sort keeps its 50,000-candidate limit and its batches; it adds no query per row (no N+1).
Each caller takes the scope window from the end of its loaded months, so a longer response history
does not change the average.

The Others tab and an FG Others still get `NO_SAFETY_ADDITION`. An anchor member and an
`RM_ENGINE` RM keep their current skip (fg-safety-stock BR9, BR11).

## Settings write

```mermaid
sequenceDiagram
  participant W as Settings page
  participant R as PUT /forecast/settings
  participant SV as settings.service
  participant DB as Postgres
  W->>R: body with warehouse_safety {top6, others}
  R->>R: requirePerm(forecast:settings); validate json (422 on a bad value)
  R->>SV: updateGlobalSettings
  SV->>DB: $transaction: read before, update 6 columns, history row when the snapshot changed
  R->>R: logActivity
  R-->>W: 200 ResponseForecastSettingDTO
```

The service maps the nested object to the six columns and back. The snapshot holds the nested
object, so the history diff reads one shape.

## Cross-module calls

None outside `forecast`. Recipe BOM and RM planning are folders of the same module and already import
`internal/` (`recipe/recipe-bom.shared.ts:7`).
