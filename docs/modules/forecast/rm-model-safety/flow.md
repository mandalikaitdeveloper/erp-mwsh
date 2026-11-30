# Forecast — RM safety for Model FG — Flow

Status: planned (`docs/plans/2026-11-30-rm-model-safety.md`)

The rule lives in one function, `loadBomProjection`
(`apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts`). Its callers keep their logic and pass
their member set as today (`grossFgIds`). BR11 adds one guard in the Forecast RM read (step 6):

| Caller | Member set passed | Reads that follow |
|---|---|---|
| `rm/internal/rm-planning.source.shared.ts:123` | members of the valid groups the requested RM touch | Forecast RM list, detail, planning report, CSV and print, Recommendation, anchor preview (planning path, `anchor-group.service.ts:171-177`). The `need_produce` sort calls it per candidate batch of at most 1,000; the page read calls it again for the page RM. A valid group's member FG has lines only on group RM, so both reads see the same member lines (README Codebase findings, AC19 b) |
| `rm/anchor-group/anchor-group.service.ts:181-187` | every member of the group | anchor preview member rows (BR8, unchanged) |
| `recipe/recipe.service.ts:136`, `:278` | none | Recipe BOM, Komposisi bahan, Recipe reports |
| `recipe/materials/materials.service.ts:75` | none | Materials |

## Per FG in the projection

```mermaid
flowchart TD
  start["FG in the projection"] --> scope{"BR1 FG? not Others, Model M1 row, not in the member set, FG Forecast active"}
  scope -->|No| keep["Unchanged path: BR8a, BR8b, Others 0, member gross and group safety"]
  scope -->|Yes| first{"M1 row is the first month of its run, with a safety row?"}
  first -->|Yes| s["S = max of 0 and Base M1 x the sum of sistem and manual, / 100"]
  first -->|No| s0["S = 0"]
  s --> m1["M1 read = max of 0 and Final M1 minus S"]
  s0 --> m1
  m1 --> alloc["Net path: FG opening stock allocation over M1 to Mn, as today"]
  m1 --> paired["PS1 paired line: gross months from the same M1 read"]
  alloc --> line{"First month of its run?"}
  paired --> line
  line -->|Yes| ls["Safety line = ROUND of S"]
  line -->|No| lf["Safety line = ROUND of Safety FC, 0 without a row"]
  ls --> out["Projection: net forecast, paired gross forecast, safety line"]
  lf --> out
```

## Order inside `loadBomProjection`

1. The existing reads load the forecast rows, the opening FG stock, the issuance, and the
   `fg_safety_stocks` rows of the M1 period in one batch. The safety query also selects
   `safety_stock_ratio` and `additional_ratio` (`recipe-bom.shared.ts:112-118`).
2. `buildForecastResponse` builds the gross months, as today. It stays shared with Forecast FG and
   does not change (BR7).
3. For a BR1 FG, the gross M1 becomes the M1 read, before `allocateBomForecast` and before the PS1
   paired copy (`recipe-bom.shared.ts:148-157`). Both paths start from it.
4. S is a `Prisma.Decimal`. The safety line follows README BR4 with `ROUND_HALF_UP`. The FG opening stock does not reduce it (BR5).
5. RM planning sums safety line × recipe, as today (BR6). Net Stock, Total Demand, `need_produce`,
   and the recommendation follow without a change (`rm/internal/rm-planning.read.shared.ts:197-247`).
   A planner override of an RM need still wins (`rm/internal/rm-planning.utils.ts:16`).
6. The Forecast RM list and detail turn the RM safety into a number through the BOM guard (BR11),
   not a bare `toNumber` (`rm/internal/rm-forecast.read.shared.ts:676-679`, `:849-852`).

## Approach

One approach fits. The rule applies where the projection is built, so every caller agrees
(BR7). A change in `buildForecastResponse` or in the Forecast FG mapper would change Forecast FG,
which BR7 excludes. The FG mapper keeps its own Model rule (`internal/forecast.mapper.utils.ts:185`).

No transaction, lock, queue, or cross-module call changes. The callers keep their read snapshots
(`withRmPlanningSnapshot`, the recipe read transactions).
