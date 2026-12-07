# FG Recommendation — Data

Source of truth: `apps/api/prisma/schema.prisma`. This feature is a read-only projection over current Forecast, recipe, RM, stock, PO, and Work Order data. It adds no model, table, migration, or stored derived value.

## Read model

| Source | Role in view | Invariant / behavior |
|---|---|---|
| `FinishGood` and `FGRecipe` / `FGRecipeItem` | Eligible FG and recipe membership | Use live eligible `ACTIVE` and `FAVOURITE` FG. No recipe creates one FG placeholder. Duplicate FG/RM recipe lines aggregate using existing BOM rules. |
| `Forecast` and FG forecast settings | Monthly FG demand and safety-source mode | BOM projection uses `loadBomProjection`; active mode uses Forecast FG safety and inactive mode uses average-sales safety. Preserve actionability and missing-row semantics. |
| RM Recommendation read sources | Shared RM recommendation and planning context | Batch through existing RM read logic. Keep RM engine source where existing RM recommendation selects it. Do not relabel it as pair contribution. |
| RM stock, Open PO, Work Order, correction and sign-off data | RM-scoped context and correction state | Render using existing RM Recommendation semantics and category/scope authorization. A correction remains one RM-period proposal. |

## Identity and derived values

- Pair identity is a stable typed encoding of `(FG id, RM id)`. Placeholder identity is a distinct typed FG-only encoding. Encoding is a wire-contract decision and must avoid delimiter collisions.
- Pair monthly contribution is derived at read time by existing BOM projection and allocation helpers. No pair amount is persisted.
- RM shared BOM subtotal sums known pair contributions across all eligible FGs, including off-page contributors. Missing contributor forecasts mark the subtotal incomplete; a known numeric zero remains complete zero when no contributor is missing.
- RM recommendation is the independent canonical RM recommendation result. Do not compute it by adding repeated pair-level contexts.
- Report selection membership is checked against the same current filtered pair/placeholder population used to build the report. Apply the shared 50,000 row cap.

## Persistence decision

| Approach | Cost | Risk | Reversibility |
|---|---|---|---|
| Read-only projection over current models and shared helpers (recommended) | Bounded multi-query calculation per request; no migration | Must batch off-page RM contributors and preserve helper semantics | High; can add measured caching later |
| Persist pair allocations or snapshots | Adds write lifecycle, stale-data handling, backfill, and migrations | Duplicates changing Forecast/BOM results and introduces consistency risks | Low |

Choose read-only projection. Current source models contain the needed live recipe, forecast, stock, PO, and correction data; no evidence requires new persistence.
