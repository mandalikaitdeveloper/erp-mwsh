# Forecast PERCENTAGE settings per Top 6 scope — Flow

Status: planned. No state machine, queue, or new endpoint. The flow is the read-time resolution of
Toko and Gudang per FG, shared by every reader, and the locked settings write.

## One safety context per request and period

Today each caller passes Sales M−1 and one global percentage to `resolveFgSafetyAddition`
(`internal/forecast.mapper.utils.ts:68-82`). After the change, one internal module builds a context
once per request and period, and every caller reads from it:

`apps/api/src/modules/application/forecast/internal/forecast.safety-scope.shared.ts`

| Part | Job |
| --- | --- |
| `ForecastSafetyContext` | `{ scopes: { top6, others }, ranks: Map<groupId, rank>, outletSafetyStock: Map<fgCode, qty> }` for one anchor period |
| `loadForecastSafetyContext(db, period)` | One settings read, one rank query, one Toko load (`loadForecastOutletSafetyStock`) |
| `loadForecastGroupRanks(db, period)` | Moves here from `forecast.read.shared.ts:62-79` without a rule change |
| `resolveSafetyScope(groupId, context)` | Rank 1–6 → `top6`; else `others` (README BR1) |
| `maxSalesWindow(context)` | The longest sales window, so a caller loads enough issuance months |

A caller that builds a projection inside a loop takes the context as an optional argument and loads
it only when absent. This follows the existing optional `outletSafetyStock?` argument of
`loadBomProjection` (`recipe/recipe-bom.shared.ts:93`); the context replaces that argument.

Pure helpers stay in `apps/api/src/lib/planning/forecast.formula.utils.ts` (no module import, A08):

- `warehouseSafetyStock(sum, count, percentage)`: 0 when `count` or `percentage` is 0; else
  ⌊(2 × sum × p + count × 100) ÷ (2 × count × 100)⌋ in integers (README BR4). It replaces the
  `(salesPreviousMonth, percentage)` form; every caller changes.
- `positiveSalesWindow(sales: number[], n)`: the sum and the count of months above 0 in the last n
  entries of a caller's loaded months.

`ForecastSafetyAddition` gains `applicationMonths`. `buildForecastResponse` adds the addition at
window index i (0-based) only when `i < applicationMonths` and the row is PERCENTAGE (BR6).
`NO_SAFETY_ADDITION` keeps 0 for every field.

## Effective classification

For a FINALIZED period, an FG's classification is its `is_others_snapshot`; else its current
`is_others` (README BR13). The list already does this through the frozen FG set
(`loadFrozenFgIds`, `forecast.read.shared.ts:180-207`). The Need Produce sort and the detail switch to
the same value; the sort candidate SQL selects `is_others_snapshot` of the M1 row when it is FINALIZED.

## Sequence per caller

```mermaid
sequenceDiagram
  participant C as Caller (list, detail, sort, BOM)
  participant S as safety-scope.shared
  participant DB as Postgres
  participant M as mapper
  C->>S: loadForecastSafetyContext(period), unless passed in
  S->>DB: settings row; group sales of M−1; Toko file (once each)
  C->>DB: issuance of the FG batch, max(current months, W) months (W = maxSalesWindow)
  C->>S: resolveSafetyScope(FG group, context)
  C->>M: resolveFgSafetyAddition(scope, sum and count of the scope window, Toko)
  M-->>C: addition {outlet, warehouse, percentage, applicationMonths}
  C->>M: buildForecastResponse(..., addition)
```

| Caller | File | Issuance months loaded today | After |
| --- | --- | --- | --- |
| Forecast FG list and detail (screen) | `internal/forecast.read.shared.ts:424-426`, `:500`, `:597` | 13 (`DISPLAY_SALES_HISTORY_MONTHS`) | 13 (W ≤ 12 fits) |
| Reports and exports | `internal/forecast.read.shared.ts:424-425` | `sales_history_view` or `sales_history_months` | max(that, W); the response keeps the shown months |
| Need Produce sort (FG) | `internal/forecast.read.shared.ts:249-265` | 1 per batch of 1,000 | W per batch of 1,000 |
| BOM projection | `recipe/recipe-bom.shared.ts:104-106`, `:172` | 4, or the AVG_SALES window | max(that, W); the response keeps 4 history months |
| RM Need Produce sort | `rm/internal/rm-planning.scope.shared.ts:363-365` | per BOM call | passes one context to every batch |
| Anchor group preview | `rm/anchor-group/anchor-group.service.ts:171-186` | per BOM call (twice) | passes one context to both calls |

Each caller takes the scope window from the end of its loaded months, so a longer load never changes
the average and never changes the shown history.

## Budget

| Path | Queries per request added | Rows per batch |
| --- | --- | --- |
| FG list page and reports | 0 (rank already loaded; Toko already loaded) | issuance ≤ page or report FG × 13 (unchanged for the screen) |
| FG Need Produce sort (≤ 50,000 candidates, existing limit) | 1 settings + 1 rank, once | issuance ≤ 1,000 FG × 12 months = 12,000 groupBy rows per batch |
| BOM projection | 1 settings + 1 rank, once per context | issuance ≤ FG of the call × max(4, W) |
| RM sort (batches of 1,000 RM) | 1 context for all batches | unchanged BOM fan-out; no rank query per batch |

The FG sort keeps its batches of 1,000 and its 50,000-candidate limit (`forecast.read.shared.ts:32`).
No query runs per FG row (no N+1). The Others tab and an FG Others still get `NO_SAFETY_ADDITION`. An
anchor member and an `RM_ENGINE` RM keep their current skip (fg-safety-stock BR9, BR11).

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
  SV->>DB: $transaction: upsert the row if absent; SELECT … FOR UPDATE; read before; update; history row when the snapshot changed
  R->>R: logActivity (every call)
  R-->>W: 200 ResponseForecastSettingDTO
```

The row lock serializes concurrent writes, so each history row's before equals the previous after
(README AB4, AC20). The service maps the nested object to the six columns and back. The snapshot holds
the nested object, so the history diff reads one shape for new rows.

`PUT /forecast/settings/horizon` writes only `fg_horizon_months` (unchanged) and returns the same
response, with `warehouse_safety` read from the row (README AC22).

## Cross-module calls

None outside `forecast`. Recipe BOM, RM planning, and anchor groups are folders of the same module and
already import `internal/` (`recipe/recipe-bom.shared.ts:7`).
