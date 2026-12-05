# Forecast PERCENTAGE settings per Top 6 scope — Flow

Status: implemented ([plan](../../../plans/2026-12-05-forecast-percentage-settings.md)). No state machine, queue, or new endpoint. The flow is the read-time resolution of
Toko and Gudang per FG, shared by every reader, and the locked settings write.

## One safety context per request and period

Today each caller passes Sales M−1 and one global percentage to `resolveFgSafetyAddition`
(`internal/forecast.mapper.utils.ts:68-82`). After the change, one internal module builds a context
once per request and period, and every caller reads from it:

`apps/api/src/modules/application/forecast/internal/forecast.safety-scope.shared.ts`

| Part | Job |
| --- | --- |
| `ForecastSafetyContext` | `{ scopes: { top6, others }, ranks: Map<groupId, rank>, outletSafetyStock: Map<fgCode, qty> }` for one anchor period |
| `loadForecastSafetyContext(db, period)` | One settings read (the six scope columns, `outlet_service_level`, `fg_forecast_active`, `safety_window_months`, and `sales_history_months`; the context derives the BOM safety mode that `loadBomSafetyMode` reads per call today, `recipe-bom.shared.ts:46-55`, `:103`), one rank query, one Toko load. `loadForecastOutletSafetyStock` takes the service level as an argument instead of its own settings read (`forecast.outlet-safety-stock.shared.ts:23`) |
| `effectiveIsOthers(fg, m1Row?)` | `COALESCE(is_others_snapshot, is_others)` when the M1 row exists and is FINALIZED; else the live `fg.is_others` (M1 absent, not FINALIZED, or snapshot null) (README BR13) |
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

`effectiveIsOthers` gates Toko and Gudang in every reader (README BR13). Today the frozen membership
compares `is_others_snapshot` directly (`loadFrozenFgIds`, `forecast.read.shared.ts:192-207`), the list
mapper takes the tab flag (`:500-502`), and the COALESCE at `:317` serves only the period-state count.
The membership filter does not change. The changes:

| Reader | Today | After |
| --- | --- | --- |
| FG list mapper | tab flag (`:500-502`); `FG_SELECT` has no `is_others` (`forecast.types.shared.ts:5-24`, `forecast.read.shared.ts:437-440`) | the list query also selects `fg.is_others`; `effectiveIsOthers(fg, m1Row?)`; an FG without an M1 row (list branch without a status filter, `:322-324`) still gets the addition in a PERCENTAGE month inside n (BR6) |
| Need Produce sort | current `fg.is_others` (`:249-265`); no group id | the candidate SQL selects `f.status`, `f.is_others_snapshot`, and the live `forecast_group_id` through a `LEFT JOIN finish_good_forecast_params` (an FG can lack the row, `schema.prisma:483`; group id null → Lainnya); the sort calls the same resolver as the mapper |
| FG detail | live fallback (`:524-538`), `isOthers: false` at `:597` | the detail reads the M1 row and gates with `effectiveIsOthers` in both directions |
| BOM projection | current `fg.is_others` (`recipe-bom.shared.ts:170-172`) | gates with `effectiveIsOthers` of the FG's M1 row; anchor members and `RM_ENGINE` RMs keep their skip |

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
| Forecast FG list (screen) | `internal/forecast.read.shared.ts:424-426`, `:500` | 13 (`DISPLAY_SALES_HISTORY_MONTHS`) | 13 (W ≤ 12 fits) |
| FG detail | `internal/forecast.read.shared.ts:556-557`, `:580`, `:597` | 13 | 13 |
| Reports and exports | `internal/forecast.read.shared.ts:424-425` | `sales_history_view` or `sales_history_months` | max(that, W); the response keeps the shown months |
| Need Produce sort (FG) | `internal/forecast.read.shared.ts:249-265` | 1 per batch of 1,000 | W per batch of 1,000 |
| BOM projection | `recipe/recipe-bom.shared.ts:104-106`, `:172` | `issuanceMonths`: 4, or max(4, AVG_SALES window) | max(issuanceMonths, W); the response keeps 4 history months |
| Forecast RM read (list, Recommendation) | `rm/internal/rm-forecast.read.shared.ts:385-413`, `:500-508` | sort scope and page projection load Toko and settings each | one lazy context at the top of the RM read, passed to `fetchRmPlanningScope` (its batches) and to the page projection |
| RM Need Produce sort | `rm/internal/rm-planning.scope.shared.ts:363-365` | per BOM call | uses the context of the RM read |
| Anchor group preview | `rm/anchor-group/anchor-group.service.ts:171-186` | per BOM call (twice) | passes one context to both calls |

Each caller takes the scope window from the end of its loaded months, so a longer load never changes
the average and never changes the shown history.

## Budget

| Path | Queries per request added | Issuance rows |
| --- | --- | --- |
| FG list page and reports | 0 (rank and Toko already loaded once) | ≤ page or report FG × 13 (unchanged for the screen) |
| FG Need Produce sort (≤ 50,000 candidates, existing limit) | 1 settings + 1 rank, once | ≤ 1,000 FG × 12 = 12,000 groupBy rows per batch; ≤ 50 batches = 600,000 rows per request (today ≤ 50,000) |
| BOM projection | 1 settings + 1 rank, once per context | ≤ linked FG of the call × max(issuanceMonths, W) ≤ linked FG × 12 |
| Forecast RM read and RM sort | 1 context per request: 1 settings read in total, which replaces `fetchFgForecastActive` (`rm/internal/rm-forecast.read.shared.ts:332`) and the per-batch reads of `safety_window_months` and `sales_history_months` (`:413`, `:430-433`); rank and Toko load lazily, once; no settings read per BOM call | sum over sort and page batches of the FG linked by the recipes of the batch RMs, anchor-expanded recipes included (`rm-planning.source.shared.ts:87-104`, `:119-127`), × 12; today × issuanceMonths |
| Anchor group preview (2 BOM calls) | 1 context shared by both calls | ≤ 12 × (FG linked by the recipes of the group RMs in call 1, `rm/anchor-group/anchor-group.service.ts:169-186` + member FG of call 2) |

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
  SV->>DB: $transaction: INSERT (id 1, updated_at) ON CONFLICT DO NOTHING; SELECT … FOR UPDATE; read before; update; history row (increasing id) when the snapshot changed
  R->>R: logActivity (every call)
  R-->>W: 200 ResponseForecastSettingDTO
```

The insert creates the row when it is absent, so the lock always has a row (README AC28). The row
lock serializes concurrent writes, so each history row's before equals the previous after (README AB4,
AC20). The history id is an autoincrement allocated at insert under the row lock, so settings writes get
increasing ids. The history list orders by `id DESC` (today `created_at DESC, id DESC`,
`settings.service.ts:1358`) and shows the chain in write order; `created_at` stays for display. The service maps the nested object to the six columns and back. The snapshot holds
the nested object, so the history diff reads one shape for new rows.

`PUT /forecast/settings/horizon` writes only `fg_horizon_months` (unchanged) and returns the same
response, with `warehouse_safety` read from the row (README AC22).

## Cross-module calls

None outside `forecast`. Recipe BOM, RM planning, and anchor groups are folders of the same module and
already import `internal/` (`recipe/recipe-bom.shared.ts:7`).
