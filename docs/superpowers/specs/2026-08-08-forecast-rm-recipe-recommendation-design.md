# Forecast RM — Recipe-Based Recommendation (Recomendation v2 adaptation)

**Date:** 2026-08-08
**Branch:** `feature/forecast-rm-recommendation`
**Status:** Approved for planning

## 1. Background

The existing Forecast RM page (`apps/web/src/app/(application)/forecast/rm.tsx`, backed by
`apps/api/src/modules/application/forecast/rm/`) computes raw-material need through the RM
Forecast Engine (linear regression / other models, safety stock via Z-value × MAE). That engine
requires an explicit "Run Forecast" action per RM per period before numbers appear.

This feature adds a second, independent way to see RM demand — a **recipe-based (BOM) top-down
recommendation** inspired by the `recomendation-v2` module in the reference repo
(`erp-v0.1.1`). It explodes each Finish Good's actual sales history through its `FGRecipe` BOM
into raw-material need, without requiring the RM Forecast Engine to have been run.

**Explicit non-goal:** the RM Forecast Engine's existing calculation (`need_produce`,
`total_forecast`, `safety_stock`, `total_demand`, `%Safety` columns) is unchanged. The two
calculations coexist side by side in the same table as independent, clearly-labeled columns.

## 2. Scope Decisions (confirmed with stakeholder)

| Decision                             | Chosen                                                                                            | Rejected alternatives                                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Demand source                        | Top-down: FG actual sales (`FGIssuance`) exploded through `FGRecipe`/`FGRecipeItem`               | Bottom-up RM's own issuance history; hybrid                                            |
| Purchase-order / work-order tracking | Out of scope — repo has no PO module at all                                                       | Building a minimal PO module now                                                       |
| `use_size_calc` formula              | `rm_per_unit = recipe_item.quantity × fg.size.size` when true, else `recipe_item.quantity`        | —                                                                                      |
| Safety stock in this feature         | `AVG(RMIssuance.qty, last 4 months)` — **display-only**, not subtracted/added anywhere            | Folding it into `recipe_recommendation_qty`; reusing engine's Z-value/MAE safety stock |
| Sales/horizon window                 | User-adjustable query params (`recipe_sales_months` default 3, `recipe_horizon_months` default 1) | Fixed, non-adjustable window                                                           |
| UI placement                         | New columns added to the existing Forecast RM table (`rm.tsx`)                                    | New standalone page; new tab                                                           |

## 3. Data Sources (no schema changes, no migration)

All data already exists in `apps/api/prisma/schema.prisma`:

- `FGRecipe` / `FGRecipeItem` — FG→RM BOM: `quantity`, `use_size_calc`, `rm_id`, `fg_id`.
- `FinishGood.size_id` → `FinishGoodSize.size` (Int) — multiplier for `use_size_calc`.
- `FGIssuance` — actual monthly FG sales/issuance (`fg_id`, `year`, `month`, `qty`). This is the
  "ACT" history that drives the recipe explosion.
- `RMIssuance` — actual monthly RM consumption (`rm_id`, `year`, `month`, `qty`). Already powers
  the existing "Riwayat Pemakaian" 3-month column; reused here with a 4-month window for the new
  info-only safety-stock column.
- `RMStock` — current RM stock per `period_month` (already fetched by the existing read path;
  reused, not re-queried).

## 4. Calculation

For a given anchor `(start_month, start_year)` — same anchor the engine already uses — and query
params `recipe_sales_months` (N, default 3) and `recipe_horizon_months` (H, default 1):

```
1. FGRecipeItem WHERE rm_id IN (page's RM ids)
     JOIN FGRecipe.fg WHERE fg.deleted_at IS NULL AND fg.is_others = false
       AND fg.status = 'ACTIVE'
2. For each distinct fg_id referenced above:
     avg_fg_monthly = SUM(FGIssuance.qty for the N months before anchor) / N
3. rm_per_unit = recipe_item.quantity × (use_size_calc ? fg.size.size : 1)
     (if use_size_calc but fg.size_id is null → multiplier falls back to 1, not NaN)
4. recipe_forecast_needed(rm) = Σ over all recipe rows for this rm of
     (avg_fg_monthly(fg_id) × rm_per_unit)  × H

5. recipe_recommendation_qty(rm) = max(0, recipe_forecast_needed(rm) − current_stock(rm))
   (current_stock reused from the existing RMStock fetch; no open-PO/safety-stock subtracted)

6. recipe_safety_stock_avg(rm) = AVG(RMIssuance.qty for this rm, last 4 months before anchor)
   (independent computation — does NOT feed into step 4 or 5)

7. recipe_source_fg_count(rm) = count of distinct fg_id linked to this rm via FGRecipeItem
   (0 → rm not used in any recipe → all of the above are 0, UI shows "-")
```

Edge cases:

- No `FGIssuance`/`RMIssuance` rows in the window → average is 0 (divisor stays N/4 fixed, not
  "however many months had data").
- `recipe_sales_months`/`recipe_horizon_months` outside 1–12 → rejected by Zod (400), same as the
  existing `horizon` param.

## 5. API Contract Changes (`packages/shared/src/forecast/rm/rm-forecast.schema.ts`)

Endpoint unchanged: `GET /forecast/rm` (list) and the detail read path. No new route.

**`QueryForecastRmSchema`** — add two optional fields:

```ts
recipe_sales_months: z.number().int().min(1).max(12).optional(),   // default 3
recipe_horizon_months: z.number().int().min(1).max(12).optional(), // default 1
```

**`ResponseForecastRmSchema`** — add four fields:

```ts
recipe_forecast_needed: z.number(),
recipe_recommendation_qty: z.number(),
recipe_safety_stock_avg: z.number(),
recipe_source_fg_count: z.number().int().nonnegative(),
```

This is additive-only: no `RequestCreate*`/derived exports, no breaking change to existing
consumers of `ResponseForecastRmDTO`.

## 6. Backend Implementation

All changes inside the existing module — no new files, no new module directory.

| File                                                                                | Change                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.types.shared.ts` | Add `RecipeRecommendationRow` type: `{ forecast_needed: number; recommendation_qty: number; safety_stock_avg: number; source_fg_count: number }`                                                                                                                                                                                                                                                                                             |
| `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts`  | Add `fetchRecipeRecommendation(db, rmIds, anchorYear, anchorMonth, salesMonths, horizonMonths)` (one `FGRecipeItem.findMany` with `rm_id IN (...)` + FG join, one `FGIssuance.groupBy` over distinct fg ids — no per-RM loop) and `fetchRmAvg4Sales(db, rmIds, anchorYear, anchorMonth)` (one `RMIssuance.groupBy`, 4-month window). Call both in `Promise.all` alongside the existing fetches in `getForecastRm` and `getForecastRmDetail`. |
| `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts` | `buildForecastRmResponse` gains one parameter (`recipeData: RecipeRecommendationRow`) and includes the 4 new fields in its return value.                                                                                                                                                                                                                                                                                                     |
| `apps/api/src/modules/application/forecast/rm/rm-forecast.controller.ts`            | No change — new query params pass through `QueryForecastRmDTO` already.                                                                                                                                                                                                                                                                                                                                                                      |

No N+1: both new queries run once per page (`IN (rmIds)` / `IN (fgIds)`), matching the existing
`fetchSalesHistory`/`fetchLeadTimeMap` pattern in the same file.

## 7. Frontend Implementation

All changes inside the existing feature — no new files, no new route.

| File                                                                           | Change                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/web/src/features/forecast/rm/rm.queries.ts` (`normalizeForecastRmQuery`) | Default `recipe_sales_months: 3`, `recipe_horizon_months: 1`                                                                                                                                           |
| `apps/web/src/features/forecast/rm/use.rm.ts`                                  | Table-state hook reads/writes the 2 new params via `useSearch`, same pattern as `horizon` today                                                                                                        |
| `apps/web/src/features/forecast/rm/components/index.tsx`                       | 2 new filter inputs next to the existing horizon select: "Bulan Sales (Resep)" and "Horizon Resep"                                                                                                     |
| `apps/web/src/features/forecast/rm/components/columns.tsx`                     | 3 new columns after `need_produce`: **Kebutuhan (Resep)**, **Safety Stok (Avg 4Bln)** (info only), **Rekomendasi Beli** (bold, `FormulaHint` tooltip, renders "-" when `recipe_source_fg_count === 0`) |

**Watch item:** `columns.tsx` is currently 299 lines; adding 3 columns with `FormulaHint`
tooltips is projected to land near ~370–400 lines. If it crosses 400 (F003 advisory), extract the
3 new column defs into a sibling `recipe-columns.tsx` and spread them into the array — this
condition must be checked explicitly during the corresponding plan task, not assumed away.

## 8. Testing

- **Backend unit** (`backend-testing`): `fetchRecipeRecommendation` — multi-FG-per-RM summation,
  `use_size_calc` true/false, FG exclusion (deleted / `is_others` / non-ACTIVE), RM with no
  recipe linkage (all-zero). `fetchRmAvg4Sales` — correct 4-month window, RM with no history → 0.
- **Backend integration**: `GET /forecast/rm` response includes the 4 new fields; default params
  apply when omitted; custom `recipe_sales_months`/`recipe_horizon_months` are honored.
- Update existing `apps/api/src/test/forecast/rm/rm-forecast.mapper.test.ts` for the new
  `buildForecastRmResponse` parameter — assert existing engine fields are untouched.
- **Frontend** (`frontend-testing`): extend/add `columns.test.tsx` — 3 new columns render
  correctly; `recipe_source_fg_count === 0` renders "-".

## 9. SOP Compliance — Backend (`docs/conventions/sop-design-rules.md`)

| Rule (ID)                                                        | Applies? | How the design satisfies it                                                                                                                                                                   |
| ---------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1)        | Yes      | New fields added to `packages/shared/.../rm-forecast.schema.ts`; BE module file keeps re-exporting unchanged                                                                                  |
| Schema 4-pair + Iron Law (R005)                                  | Yes      | Extends existing Query/Response pair; no new `RequestCreate*`/derived export                                                                                                                  |
| Mutation handler logActivity (R002)                              | N/A      | Read-only endpoint, no mutation added                                                                                                                                                         |
| ≥2 mutations → $transaction (R003)                               | N/A      | No writes                                                                                                                                                                                     |
| Single mutation try/catch (R007)                                 | N/A      | No writes                                                                                                                                                                                     |
| ApiResponse not c.json (R004)                                    | Yes      | Controller unchanged, already uses `sendSuccess`                                                                                                                                              |
| Route default export (R006)                                      | N/A      | No new route file                                                                                                                                                                             |
| DB-isolation — only service touches prisma (D1)                  | Yes      | New queries added to `internal/rm-forecast.read.shared.ts`, same layer as existing DB access                                                                                                  |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes      | All changes inside existing `internal/` files of the same module; no cross-module import                                                                                                      |
| Index design (backend-database)                                  | Yes      | `FGRecipeItem.rm_id` (`@@index([rm_id])`), `FGIssuance` (`@@index([fg_id, year, month])`), `RMIssuance` (`@@index([rm_id, year, month])`) already cover the new queries — no migration needed |
| Raw SQL safety (backend-service §B)                              | N/A      | Uses Prisma `groupBy`/`findMany`, no raw SQL                                                                                                                                                  |
| HTTP status codes (backend-controller-routes)                    | Yes      | 200 read, unchanged                                                                                                                                                                           |
| Type safety — no any, Record<string, any>, bare Function (R001)  | Yes      | Explicit row types for new `groupBy` results and `RecipeRecommendationRow`                                                                                                                    |
| Testing — unit + integration (backend-testing)                   | Yes      | See §8                                                                                                                                                                                        |
| Import pipeline (backend-import-pipeline)                        | N/A      | Not applicable                                                                                                                                                                                |
| Export CSV (backend-export-csv)                                  | N/A      | No export endpoint exists or is added for Forecast RM                                                                                                                                         |

## 10. SOP Compliance — Frontend (`docs/conventions/frontend-sop-design-rules.md`)

| Rule (ID)                                                               | Applies?         | How the design satisfies it                                                                   |
| ----------------------------------------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------- |
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | Yes              | New fields consumed via `ResponseForecastRmDTO` from `@erp/shared`, no casts                  |
| Return type `unknown` — use specific DTO (F006)                         | N/A              | No new exported function with ambiguous return type                                           |
| Mutation-hook naming (F002)                                             | N/A              | No mutation added                                                                             |
| Component ≤400 lines (F003, advisory)                                   | Advisory — watch | See §7 watch item; extraction condition stated explicitly for the plan                        |
| useMutation explicit generic (F004)                                     | N/A              | No mutation added                                                                             |
| No schema mirror — import from @erp/shared (F005, BLOCKING)             | Yes              | `ResponseForecastRmDTO`/`QueryForecastRmDTO` imported from `@erp/shared`, no local `z.object` |
| No cross-feature .service.ts import (FS1)                               | Yes              | All changes contained within `features/forecast/rm/`                                          |
| Layer direction (FL1-FL3)                                               | Yes              | schema → queries → hooks → columns, direction preserved                                       |
| Leaf-prefix naming (FN1)                                                | N/A              | No new files                                                                                  |

## 11. Out of Scope (v1)

- Purchase Order / Work Order / Open PO tracking — no such module exists in this repo yet;
  `recipe_recommendation_qty` is not reduced by open POs.
- Server-side sort by `recipe_recommendation_qty` — would require cross-RM aggregation before
  pagination (raw SQL or materialized view); deferred to avoid over-engineering v1.
- CSV export for Forecast RM — no export endpoint exists today for this module; not added here.
- `use_size_calc` formula (`recipe.quantity × fg.size.size`) is confirmed by the stakeholder for
  this feature but not yet validated against production/domain documentation — recorded here as
  a documented assumption.

---

# Design Update v2 — 2026-08-08 (archived: BOM-exploded engine, recipe display columns removed)

## Pivot decision (confirmed with stakeholder)

After v1 landed (display-only `Kebutuhan (Resep)` / `Rekomendasi Beli` columns + `recipe_sales_months` /
`recipe_horizon_months` filters), the user re-pivoted: the recipe recommendation approach as a
**parallel display** was the wrong mental model. The BOM is now the **single source of truth for RM
demand** across both the engine and the read-only columns:

1. **Engine `runRmForecast` now derives sales history from the BOM**, not `RMIssuance`:
   every RM's per-month `issuanceMap` value = Σ over its active FG recipes of
   `FGIssuance.qty × recipe_item.quantity × (use_size_calc ? fg.size.size : 1)`. The anchor gate
   (`NO_ANCHOR_ISSUANCE` skip) now keys off BOM sales > 0 in the anchor month.
2. **Read path columns follow the same BOM source**: the "Riwayat Pemakaian" 3-month column and the
   info-only `recipe_safety_stock_avg` (4-month avg) are computed from the BOM explosion, not from
   the RM's own `RMIssuance`.
3. **Removed from the UI/contract** (per user): the `Kebutuhan (Resep)` and `Rekomendasi Beli`
   columns, and the `recipe_sales_months` / `recipe_horizon_months` filter params.
4. **Kept**: the `Safety Stok (Avg 4Bln)` info column (`recipe_safety_stock_avg`), now BOM-based.
5. FG scope for the explosion is unchanged: all ACTIVE, non-`is_others`, non-deleted FGs with a
   recipe (same filter as v1's `fetchRecipeExplosion`).

Deferred per stakeholder: the `Rekomendasi Beli` decision (independent purchase calc) is out of
scope for now — "kita fokus ke Sales menggunakan Recipe dulu saja."

## v2 contract delta

**`QueryForecastRmSchema`** — removed:

```ts
recipe_sales_months: z.number().int().min(1).max(12).optional(),   // was default 3
recipe_horizon_months: z.number().int().min(1).max(12).optional(), // was default 1
```

**`ResponseForecastRmSchema`** — removed three fields, kept one:

```ts
// removed:
recipe_forecast_needed: z.number(),
recipe_recommendation_qty: z.number(),
recipe_source_fg_count: z.number().int().nonnegative(),
// kept (now BOM-sourced):
recipe_safety_stock_avg: z.number(),
```

## v2.1 Backend changes (implemented)

| File                                                       | Change                                                                                                                                                                                                               |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/.../rm/internal/rm-forecast.bom.shared.ts` (NEW) | `fetchBomSalesMap(db, rmIds, periods)` — one `FGRecipeItem.findMany` (FG join: ACTIVE, non-deleted, non-others), one distinct-fg `FGIssuance.groupBy`, returns `Map<"\`rm\`\|year\|month", number>`. No per-RM loop. |
| `apps/api/.../rm/internal/rm-forecast.run.shared.ts`       | `issuanceRows` now `fetchBomSalesMap(db, rmIds, histPeriods)` instead of `rMIssuance.groupBy`; engine preputation for anchor/history → BOM. Skip message reworded to `Tidak ada penjualan RM dari BOM (anchor …)`.   |
| `apps/api/.../rm/internal/rm-forecast.db.shared.ts`        | `ForecastRmRunDb` swaps `rMIssuance` → `fGRecipeItem` + `fGIssuance`. `ForecastRmReadDb` unchanged (already had both).                                                                                               |
| `apps/api/.../rm/internal/rm-forecast.read.shared.ts`      | `fetchSalesHistory` and `fetchRmAvg4Sales` both call `fetchBomSalesMap`; `fetchRecipeExplosion` (unrelated to v2) removed.                                                                                           |
| `apps/api/.../rm/internal/rm-forecast.mapper.utils.ts`     | `buildForecastRmResponse` drops the `recipeExplosion` param/fields, keeps `recipeSafetyStockAvg`.                                                                                                                    |
| `apps/api/.../rm/internal/rm-forecast.types.shared.ts`     | `RecipeExplosionRow` / `ZERO_RECIPE_EXPLOSION` deleted.                                                                                                                                                              |

## v2.2 Frontend changes (implemented)

| File                                     | Change                                                                                                                              |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web/.../rm/components/columns.tsx` | Removed **Kebutuhan (Resep)** and **Rekomendasi Beli** columns; kept **Safety Stok (Avg 4Bln)** with a BOM-sourced formula caption. |
| `apps/web/.../rm/components/index.tsx`   | Removed the "Bulan Sales (Resep)" and "Horizon Resep" filter selects.                                                               |
| `apps/web/.../rm/use.rm.ts`              | `recipeSalesMonths` / `recipeHorizonMonths` state removed from table-state hook.                                                    |
| `apps/web/.../rm/rm.queries.ts`          | `normalizeForecastRmQuery` no longer defaulting those params.                                                                       |
| `apps/web/.../rm/rm.service.ts`          | `toParams` no longer forwards those params.                                                                                         |

## v2.3 Test delta

- `packages/shared` schema tests now assert the removed outputs are statues stripped from the query
  schema and absent from the response contract.
- `apps/api` added `rm-forecast.bom.shared.test.ts` (explosion math, size multiplier, non-ACTIVE FG
  exclusion, unknown RM) and route tests now assert BOM-backed `sales_history` + `recipe_safety_stock_avg`.
  Engine skip-message assertion updated.
- FE forecast/rm tests updated: columns/settr/home service/queries assertions reflect the removed
  params and columns while keeping the safety-avg column.

## v2.4 SOP Compliance delta

Change is additive to repo SOP state established for v1 — no new migration (data source swap only),
no new route, no new module. R001/F001 remain satisfied (explicit row/map types, no `any`).

# Design Update v3 — 2026-08-08 (safety stock gated by `fg_forecast_active`)

## Decision (confirmed with stakeholder)

The RM safety-stock machinery should only run when FG Forecast is active. Reuse the existing
`fg_forecast_active` flag in Forecast Settings (already persisted; `default(true)` in
`RequestForecastSettingSchema`) as the master switch:

| `fg_forecast_active` | Engine (safety stock)                                                                                                    | Columns shown                                                                                         | M1 final forecast                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `true` (default)     | Computed normally — `SS Qty = Z × MAE × LT factor`, `baseSsRatio` + manual `addSsRatio` applied                          | **Safety Stok**, **%Safety** shown; **Safety Stok (Avg 4Bln)** hidden                                 | `base × (1 + (safety + addSafety + manual)/100)` — unchanged v2 formula |
| `false`              | Skipped — `ssQty`/`ssRatio` = 0, `baseSsRatio`/`addSsRatio` = 0, stored `safety_stock_quantity`/`safety_stock_ratio` = 0 | **Safety Stok (Avg 4Bln)** shown (info-only, BOM 4-month avg); **Safety Stok** and **%Safety** hidden | `base × (1 + manual/100)` — no safety stock in M1                       |

Rationale: when FG Forecast is inactive the user does not want Safety Stock computed or added to
M1 — "kita update untuk activenya === false maka Safety Stock tidak perlu dihitung dan Forecast M1
tidak perlu dimasukan Safety Stock lalu hide saja Safety Stock. Pertahankan Safety Stock AVG Sales."
The BOM-derived `recipe_safety_stock_avg` remains the informational anchor in inactive mode.

## v3.1 Backend changes (implemented)

| File                                                 | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/.../rm/internal/rm-forecast.run.shared.ts` | `getRunSetting` returns `{ use_lead_time, fg_forecast_active }` (default `{ use_lead_time: false, fg_forecast_active: true }`). `PrepareRmRunCandidatesArgs` / `ProcessRmRunChunkArgs` gain `fgForecastActive`. When `false`: `ssQty`/`ssRatio` zeroed, `baseSsRatio` + `addSsRatio` zeroed in `resolveFinalForecast`, and stored `safety_stock_quantity`/`safety_stock_ratio` written as 0. Both call sites pass `fgForecastActive: setting.fg_forecast_active`. |

No schema, route, or migration changes — the flag already exists in Forecast Settings.

## v3.2 Frontend changes (implemented)

| File                                                 | Change                                                                                                                                                                                                                                                   |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web/.../rm/components/index.tsx`               | `ForecastRmList` reads `useGlobalSettings()` and passes `fg_forecast_active` (default `true`) into `getForecastRmColumns`.                                                                                                                               |
| `apps/web/.../rm/components/columns.tsx`             | `getForecastRmColumns` accepts `fgForecastActive`. When `false`: hide **Safety Stok** and **%Safety** columns, keep **Safety Stok (Avg 4Bln)**. When `true`: show **Safety Stok** + **%Safety** (default formula mode), hide **Safety Stok (Avg 4Bln)**. |
| `apps/web/.../rm/components/forecast-month-cell.tsx` | Tooltip shows "Safety stock tidak aktif (FG Forecast nonaktif)." when inactive; otherwise the default safety-ratio breakdown.                                                                                                                            |

## v3.3 Test delta

- `apps/api` `rm-forecast.run.shared.test.ts`: existing `prepareRmRunCandidates` calls pass
  `fgForecastActive: true`; new test asserts `ss_qty`/`ss_ratio` are `0` when `false`.
- `apps/web` `columns.test.tsx`: asserts **Safety Stok (Avg 4Bln)** renders only when inactive and
  **Safety Stok**/**%Safety** only when active. `index.test.tsx` mocks `settings.service.getGlobalSettings`.

## v3.4 SOP Compliance delta

Additive — no new migration, route, or module; no new permission. `fg_forecast_active` was already
part of the Forecast Settings contract. R001/F001 remain satisfied.

# Design Update v4 — 2026-08-08 (configurable safety-stock avg window)

## Decision (confirmed with stakeholder)

When `fg_forecast_active === false`, the **Safety Stok (Avg X Bln)** column previously averaged the
BOM-derived RM demand over a hardcoded 4 months. The window is now configurable by the user via the
existing Forecast Settings field **`safety_window_months`** ("Window Safety Stock (bulan)", default
4, min 1 / max 12) — no new setting, no new UI control; the field was already persisted and exposed
in the Global Settings panel but not consumed by any engine logic.

| Aspect            | Before v4                           | After v4                                                     |
| ----------------- | ----------------------------------- | ------------------------------------------------------------ |
| Avg window        | hardcoded `4` in `fetchRmAvg4Sales` | `safety_window_months` from `forecast_settings` (fallback 4) |
| Column header     | `Safety Stok (Avg 4Bln)` (static)   | `Safety Stok (Avg {N}Bln)` reflecting the setting            |
| Formula hint      | static "4 bulan terakhir"           | dynamic "N bulan terakhir"                                   |
| Visible only when | `fg_forecast_active === false`      | unchanged                                                    |

## v4.1 Backend changes

| File                                                  | Change                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/.../rm/internal/rm-forecast.db.shared.ts`   | `ForecastRmReadDb` gains `forecastSetting`.                                                                                                                                                                                                                                                                                                  |
| `apps/api/.../rm/internal/rm-forecast.read.shared.ts` | New `fetchSafetyWindowMonths` reads `safety_window_months` (fallback `DEFAULT_SAFETY_WINDOW_MONTHS = 4`). `fetchRmAvg4Sales` → `fetchRmAvgSales(db, rmIds, anchorYear, anchorMonth, months)` — periods and divisor now driven by the configured window. Both `getForecastRm` and `getForecastRmDetail` load the setting and pass it through. |

## v4.2 Frontend changes

| File                                     | Change                                                                                                                                                                   |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/web/.../rm/components/index.tsx`   | `safetyWindowMonths = settings?.safety_window_months ?? 4` threaded into `getForecastRmColumns`.                                                                         |
| `apps/web/.../rm/components/columns.tsx` | `getForecastRmColumns` accepts optional `safetyWindowMonths = 4`; avg-column header, title, and formula hint render the dynamic window.                                  |
| `apps/web/.../settings/use.settings.ts`  | `useFormSettingsGlobal` also invalidates the Forecast RM list queries on save, so the avg refetches with the new window instead of serving the 15-min-stale cached list. |

## v4.3 Test delta

- `apps/api` `rm-forecast.routes.test.ts`: new test sets `safety_window_months: 3` and asserts the
  avg equals the BOM demand over the last 3 months (633), plus the existing default-4 test (631.5).
- `apps/web` `columns.test.tsx`: new test asserts header `Safety Stok (Avg 6Bln)` when
  `safetyWindowMonths={6}`.

## v4.4 SOP Compliance delta

Additive — reuse of existing setting + schema; no migration, route, permission, or module changes.
R001/F001 remain satisfied.

# Design Update v5 — 2026-08-08 (configurable sales-history window)

## Decision (confirmed with stakeholder)

`sales_history_months` (existing Forecast Settings field "Riwayat Penjualan (bulan)", default 3, min 1 /
max 12 — persisted and exposed in the Global Settings panel but previously unconsumed) now drives the
sales-history display window in **both** read paths, mirroring how v4 wired `safety_window_months`:

- FG Forecast **Sales History** column.
- RM Forecast **Riwayat Pemakaian** column.

The engine's ML MAE history (`FORECAST_HISTORY_MONTHS = 14` in both run engines) is **unaffected** —
it is a separate, fixed input to the forecast model, not the display window.

| Aspect                  | Before v5                                      | After v5                                                     |
| ----------------------- | ---------------------------------------------- | ------------------------------------------------------------ |
| FG sales-history window | hardcoded `3` (`shiftMonth -3/-2/-1`)          | `sales_history_months` from `forecast_settings` (fallback 3) |
| RM sales-history window | hardcoded `3`                                  | `sales_history_months` (fallback 3)                          |
| `sales_history` shape   | fixed 3-tuple                                  | variable-length `1..12` (`.min(1).max(12)`)                  |
| Column headers          | `Sales History` / `Riwayat Pemakaian` (static) | `Sales History (N bln)` / `Riwayat Pemakaian (N bln)`        |

## v5.1 Backend changes

| File                                                                                                 | Change                                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/shared/.../forecast.schema.ts`, `rm/rm-forecast.schema.ts`                                 | `sales_history` `.length(3)` → `.min(1).max(12)`.                                                                                                                                                                                                                                      |
| `apps/api/.../forecast/internal/forecast.types.shared.ts`, `rm/internal/rm-forecast.types.shared.ts` | `SalesHistoryTuple` (fixed 3-tuple) → `SalesHistory = SalesHistoryEntry[]`; `ZERO_SALES_HISTORY` → `makeZeroSalesHistory(months)`.                                                                                                                                                     |
| `apps/api/.../forecast/internal/forecast.mapper.utils.ts`, `rm/internal/rm-forecast.mapper.utils.ts` | `buildSalesHistoryMap` takes `ForecastPeriod[]` and maps periods generically instead of destructuring `[p0, p1, p2]`.                                                                                                                                                                  |
| `apps/api/.../forecast/internal/forecast.db.shared.ts`                                               | `ForecastReadDb` gains `forecastSetting`.                                                                                                                                                                                                                                              |
| `apps/api/.../forecast/internal/forecast.read.shared.ts`                                             | New `fetchSalesHistoryMonths` (fallback 3). `fetchSalesHistory` gains a `months` param (periods `-(months)..-1`, oldest-first, preserving the prior order). `getForecast`/`getForecastDetail` load the setting and pass it through; zero-fallback uses `makeZeroSalesHistory(months)`. |
| `apps/api/.../forecast/rm/internal/rm-forecast.read.shared.ts`                                       | New `fetchSalesHistoryMonths` (fallback 3). `fetchSalesHistory` gains `months`; `getForecastRm`/`getForecastRmDetail` load and pass it; zero-fallback matches the window.                                                                                                              |

## v5.2 Frontend changes

| File                                              | Change                                                                                                        |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `apps/web/.../forecast/components/index.tsx`      | `salesHistoryMonths = setting?.sales_history_months ?? 3` threaded into `getForecastColumns`.                 |
| `apps/web/.../forecast/components/columns.tsx`    | `getForecastColumns` accepts optional `salesHistoryMonths = 3`; both Sales History headers render `(N bln)`.  |
| `apps/web/.../forecast/rm/components/index.tsx`   | `salesHistoryMonths = settings?.sales_history_months ?? 3` threaded into `getForecastRmColumns`.              |
| `apps/web/.../forecast/rm/components/columns.tsx` | `getForecastRmColumns` accepts optional `salesHistoryMonths = 3`; Riwayat Pemakaian header renders `(N bln)`. |

(The v4 cache fix in `use.settings.ts` already invalidates the RM list on settings save, so the new
window refetches immediately instead of serving the 15-min-stale cached list.)

## v5.3 Test delta

- `packages/shared`: `forecast.schema.test.ts` + `rm-forecast.schema.test.ts` updated to accept `1..12`
  sales-history entries and reject `0`/`13`.
- `apps/api` `rm-forecast.routes.test.ts`: `restoreRouteForecastSetting` now also resets
  `safety_window_months: 4` / `sales_history_months: 3`; new test sets `sales_history_months: 2` and
  asserts the Riwayat Pemakaian window collapses to the last 2 months (422 / 424).
- `apps/api` `forecast.service.test.ts`: new test in the sales-history describe sets
  `sales_history_months: 2` and asserts `detail()` returns exactly 2 entries (restores 3 afterwards).
- `apps/web` `rm/.../columns.test.tsx`: new test asserts header `Riwayat Pemakaian (2 bln)` when
  `salesHistoryMonths={2}`.

## v5.4 SOP Compliance delta

Additive — reuse of an existing persisted setting; no migration, route, permission, or module change.
The `sales_history` array contract widens from exactly 3 to `1..12` (already bounded by the same
`min(1).max(12)` the setting schema enforces). R001/F001 remain satisfied.

# Design Update v6 — 2026-08-10 (Forecast RM Workorder)

## Decision

Forecast RM gains a **Workorder** column after **Rekomendasi**. A Workorder is unique per
`rm_id + month + year`, stores a non-negative quantity, and transitions from `DRAFT` to
`APPROVED`. Approval only locks the Workorder; it does not create an Open PO or any Purchasing
transaction. Reset explicitly deletes either a DRAFT or APPROVED Workorder. An APPROVED row cannot
be overwritten through save; it must be reset first.

The list/detail response adds nullable `work_order_status` and `work_order_quantity`. Mutations use
the stable public key `rm_slug + month + year`: save (`forecast:rm:adjust`), approve
(`forecast:rm:finalize`), and reset (`forecast:rm:adjust`). Every mutation logs activity.

## Storage and UI

`RMWorkOrder` has a composite unique key on `rm_id/month/year`, a period index on `year/month`,
status, quantity, approval metadata, and audit timestamps. The dialog shows recommendation, MOQ,
lead time, quantity input, save draft, approve, and reset. No Open PO, PIC assignment, bulk action,
hide/unhide, or separate status history is added.

## SOP Compliance Delta

Backend: shared schema remains the wire SSOT; only the service touches Prisma; list lookup is one
batched query; composite uniqueness/indexes cover all lookup paths; mutation handlers validate,
authorize, log activity, and return explicit 200/400/404 responses; route and real-DB integration
tests cover authorization and state transitions. Frontend: DTOs are imported from `@erp/shared`,
mutations live in `useActionForecastRmWorkOrder` with explicit generics, the dialog is a separate
component, and no cross-feature service or local schema mirror is introduced. Import/export rules
are N/A.

# Design Update v7 — 2026-08-10 (MAE/MAPE driven by FG Forecast state)

## Decision

`fg_forecast_active` becomes the single source for the forecast accuracy metric, independent of the
chosen model:

| `fg_forecast_active` | Accuracy metric | RM safety stock                                                         |
| -------------------- | --------------- | ----------------------------------------------------------------------- |
| `true`               | MAE             | Enabled; MAE remains the error input for `SS Qty = Z × MAE × LT factor` |
| `false`              | MAPE            | Disabled, preserving v3 behavior                                        |

Every explicit model computes both MAE and MAPE for diagnostics. `AUTO` evaluates every supported
concrete model by rolling one-step backtesting and selects the model with the lowest active metric.
MAPE excludes validation points whose actual value is zero; when no eligible point exists, MAPE is
`null`. Deterministic model order resolves equal scores.

The existing `auto_selection_metric` database field is retained for compatibility but is no longer
an independent running control. Saving settings synchronizes it from `fg_forecast_active`
(`true → MAE`, `false → MAPE`), and the frontend removes the manual MAE/MAPE selector.

## MAPE Threshold

`auto_mape_threshold` is editable only when `fg_forecast_active === false`. During RM `AUTO`
selection, models at or below the threshold are preferred. If none qualify, running does not fail or
skip the RM; the model with the lowest MAPE is still selected. A null threshold means no preference
filter. The threshold does not change explicit-model runs.

## Persistence and Response

Persist nullable MAPE only on each generated RM forecast record. Forecast FG remains MAE-only because
MAE is the error input for FG safety stock and FG does not display MAPE. RM list/detail mapping
exposes the stored value. The shared RM response adds `mape: number | null` at row level because one
run/model is selected per RM; all generated months from that run carry the same diagnostic value.
Existing RM rows without MAPE return `null`.

RM Forecast always displays a dedicated **MAPE** column formatted as a percentage. In MAE mode the
column is diagnostic; in MAPE mode it shows the metric used for `AUTO` selection. `null` renders as
`-`. MAE remains internal to safety-stock calculation and is not added as another table column.

## Error Handling and Tests

- Invalid or non-finite backtest results are not eligible model scores.
- Zero actuals never divide by zero and are excluded only from MAPE, not MAE.
- If every concrete model lacks a usable MAPE, `AUTO` falls back to the existing deterministic
  heuristic so a sparse series can still run; persisted MAPE remains `null`.
- Engine tests cover MAE versus MAPE selecting different models, threshold preference/fallback,
  explicit-model diagnostics, zero actuals, and deterministic ties.
- Backend tests cover settings synchronization and RM MAPE persistence/mapping/runner behavior.
- Shared/frontend tests cover nullable response parsing and the RM MAPE column formatting.

## SOP Compliance Delta

Backend: Prisma receives one additive nullable numeric RM column plus a migration; shared Zod remains
the wire SSOT; only forecast services/runners touch persistence; no new route or permission is added;
numeric handling is finite and typed without `any`. Frontend: RM DTO comes directly from
`@erp/shared`; the existing settings and RM components are changed without introducing a local
schema mirror or new dependency. Import/export rules are N/A.
