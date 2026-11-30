# Forecast — RM safety for Model FG — Flow

Status: planned (`docs/plans/2026-11-30-rm-model-safety.md`)

The change lives in one function: `loadBomProjection`
(`apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts`). Every caller gets the
new values without its own change: RM planning and Recommendation
(`rm/internal/rm-planning.source.shared.ts:123`), the recipe list and reports
(`recipe/recipe.service.ts:136`, `:278`), and materials (`recipe/materials/materials.service.ts:75`).

## Per FG in the projection

```mermaid
flowchart TD
  start["FG in the projection"] --> scope{"BR1 FG? regular, not an anchor member, M1 row MODEL, FG Forecast active"}
  scope -->|No| keep["Unchanged path: BR8a, BR8b, Others 0, member gross"]
  scope -->|Yes| first{"M1 row is the first month of its run?"}
  first -->|Yes| s["S = max of 0 and Base M1 x (sistem + manual) / 100"]
  first -->|No| s0["S = 0"]
  s --> m1["M1 read = max of 0 and Final M1 minus S"]
  s0 --> m1
  m1 --> alloc["FG opening stock allocation over M1 to Mn, as today"]
  alloc --> line{"First month of its run?"}
  line -->|Yes| ls["Safety line = ROUND of S"]
  line -->|No| lf["Safety line = ROUND of Safety FC"]
  ls --> out["Projection: net forecast, paired gross forecast, safety line"]
  lf --> out
```

## Order inside `loadBomProjection`

1. The existing read loads the forecast rows, the opening FG stock, the issuance, and the
   `fg_safety_stocks` rows of the M1 period. It also selects `safety_stock_ratio` and
   `additional_ratio` (`recipe-bom.shared.ts:112-115` selects only the quantity today).
2. `buildForecastResponse` builds the gross months, as today. It stays shared with Forecast FG and
   does not change (BR7).
3. For a BR1 FG, the gross M1 becomes the M1 read. The net forecast (`allocateBomForecast`) and
   the PS1 paired gross forecast both start from it.
4. The safety line follows README BR4. The FG opening stock does not reduce it (BR5).
5. RM planning sums safety line × recipe, as today (BR6). Net Stock, Total Demand, and the
   recommendation follow without a change (`rm/internal/rm-planning.read.shared.ts:213-219`).

## Approach

One approach fits. The rule applies where the projection is built, so every caller agrees
(BR7). A change in `buildForecastResponse` or in the Forecast FG mapper would change Forecast FG,
which BR7 excludes. The FG mapper keeps its own MODEL rule (`internal/forecast.mapper.utils.ts:185`).

No transaction, lock, queue, or cross-module call changes. The callers keep their read snapshots
(`withRmPlanningSnapshot`, the recipe read transactions).
