# Recipe (BOM) — Multiple Lines per Raw Material

**Date:** 2026-09-30
**Branch:** `bugfix/recipe-rm-picker` (the user chose to do all work on this branch; no PR for now)
**Status:** Approved design; builds on the recipe review-fixes work (uncommitted in working tree at time of writing). Awaiting spec review.

## Outcome

Satu resep FG boleh memuat RM yang sama di beberapa baris, masing-masing dengan
`quantity` dan `use_size_calc` sendiri. Contoh FG A:

| # | RM | Quantity | `use_size_calc` |
|---|---|---|---|
| 1 | ALCOHOL | 1 | true |
| 2 | ALCOHOL | 1 | false |
| 3 | ALCOHOL | 5 | false |

All three rows are stored as-is: no merging, and no uniqueness constraint per
RM or per RM + size-calc mode. Rows are displayed in input order.

## Relationship to the picker bugfix

The same branch already contains an uncommitted FE fix for `RmPicker` (label
from `selectedLabel`/remembered pick, modal popover, empty/error/hint states,
row field errors, and a loading guard in the recipe dialog). This spec builds on
that fix. The picker's `excludeSlugs` prop remains a generic capability of
`RmPicker`; only the recipe feature stops using it.

## Dependency on recipe review-fixes plan

This work builds on
`docs/superpowers/plans/2026-09-30-recipe-review-fixes.md` on the same branch
(`bugfix/recipe-rm-picker`); at the time of writing, that work is uncommitted
in the working tree. That plan delivers:

- Quantity storage bounds (min 0.000001, < 1e12, at most 6 decimals) in the
  shared `RequestFGRecipeSchema` (commit `2cfbc4d`).
- A recipe-scoped RM options endpoint `GET /forecast/recipe/lookup/materials`
  (`forecast:recipe:write`; items projected to slug/name/barcode; only active
  non-Others RM), used as the recipe picker's option source.
- FG Others recipe CRUD (recipes for either FG classification).
- FG `FOR UPDATE` / RM `FOR SHARE` locking inside the upsert transaction, with
  the saved response built inside the transaction.
- A consistent active-FG filter on destroy.
- A stable `id` tie-break for the recipe list ordering.

The multi-RM implementation plan must be written against the post-review-fixes
code, not current `main`. All "unchanged" statements in this spec are relative
to that post-review-fixes baseline.

## Verified context

- Current blockers for duplicate RM rows:
  - Prisma `FGRecipeItem` declares `@@unique([fg_id, rm_id])`
    (`apps/api/prisma/schema.prisma` ~L507); migration
    `20260807180612_add_fg_recipe` creates the unique index
    `fg_recipe_items_fg_id_rm_id_key`.
  - Shared `RequestFGRecipeSchema` has a refine with the message
    "Bahan baku tidak boleh duplikat dalam satu resep"
    (`packages/shared/src/forecast/recipe/recipe.schema.ts` L15-17), covered by
    `recipe.schema.test.ts:38`.
  - API route test `apps/api/src/test/forecast/recipe/recipe.routes.test.ts:116`
    expects 400/422 on duplicate RM rows.
  - FE `recipe-dialog.tsx` passes `excludeSlugs` (the other rows' slugs) to
    `RecipeItemRow` → `RmPicker`, hiding RM already used in another row.
- No code uses the compound unique key `fg_id_rm_id`.
- Consumers of `fg_recipe_items`:
  - `recipe.service.ts` (post-review-fixes working tree) — upsert is one
    transaction: lock the FG `FOR UPDATE`, lock the RM rows `FOR SHARE`
    (active, non-Others), upsert the header, `deleteMany` items by `fg_id`,
    `createMany` items in form order, then re-read `saved` with
    `FG_RECIPE_INCLUDE` inside the transaction. RM validation compares
    `rms.length !== new Set(rmSlugs).size` and resolves ids via an
    `rmIdBySlug` map, which is already duplicate-safe.
  - `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.bom.shared.ts`
    — `fetchBomSalesMap` sums per row into the `rm_id|year|month` key and
    applies the size multiplier only on rows with `use_size_calc = true`. This
    is already correct for duplicate rows. Before this spec it only includes
    recipes whose FG matches `deleted_at: null, is_others: false, status:
    "ACTIVE"`; decision 11 removes the `is_others` condition.
  - Callers of `fetchBomSalesMap`: `rm-forecast.read.shared.ts`
    (`fetchRmAvgSales` ~L264 and `fetchSalesHistory` ~L291, on the BOM branch
    used when direct RM issuance is not selected) and
    `rm-forecast.run.shared.ts` (~L611, RM forecast run history).
- Recipe items are currently read without `orderBy` (list, detail, and the
  in-transaction `saved` re-read), so row order is not guaranteed.
- Reference: the legacy project erp-v0.1.1
  (`/Users/mandalika/Documents/Mandalika/erp-v0.1.1`) model `Recipes` uses a
  non-unique `@@index([product_id, raw_mat_id])` and supports duplicate material
  rows (the "Hampers" use case).
  - **Adopted:** non-unique composite index, per-row storage, and
    delete + `createMany` replace on save.
  - **Explicitly not adopted:**
    1. The post-import global `updateMany({ quantity gte 1 } → use_size_calc false)`,
       which silently overrides per-row size-calc across all recipes.
    2. Inferring the `use_size_calc` default from RM type FO/PCKG (Flamboyan RM
       has no such type).
    3. Per-row `FLOOR` before `SUM` in the forecast calculation.
    4. Recipe versioning (`version` / `is_active`).

## Approved decisions

1. **Rule A2:** no uniqueness per (fg, rm) nor per (fg, rm, use_size_calc).
   Fully identical rows are also allowed.
2. **Row order = `id ASC`** (autoincrement). This equals form order because the
   upsert recreates all rows via `createMany` in form order. No `sort_order`
   column; revisit only if drag-reorder is added.
3. **Index:** replace `@@unique([fg_id, rm_id])` with the non-unique
   `@@index([fg_id, rm_id])`; keep `@@index([rm_id])` (used by the BOM filter).
   The composite index also serves `fg_id`-only lookups (leftmost prefix), so no
   separate `@@index([fg_id])` is added.
4. **`item_count`** in the response stays equal to the number of rows (an FG
   with 3 ALCOHOL rows shows "3 Bahan").
5. **Response schema unchanged.** No row id is exposed; the FE addresses rows
   by index.
6. **BOM summation logic unchanged** (per-row sum, size multiplier only on
   `use_size_calc = true` rows). Only the FG `is_others` filter is removed
   (decision 11).
7. **No duplicate-row warning and no per-RM total summary in the UI** (YAGNI;
   either may be added later without a contract change).
8. **Out of scope, tracked as separate follow-ups:** ILIKE wildcard escaping in
   the recipe list search and FAVOURITE-status BOM inclusion. The other earlier
   review items (destroy scope guard, list tie-breaker, quantity bounds, lookups
   inside the transaction, recipe-scoped RM options endpoint) are delivered by
   the review-fixes plan (see Dependency section).
9. **Recipe CSV import/export is a separate later spec.** It must use an
   explicit `use_size_calc` column and preserve duplicate rows; it must never
   infer size-calc from quantity.
10. **FG Others parity:** FG Others (`FinishGood.is_others = true`) recipes
    behave exactly like non-Others recipes (list/detail/upsert/delete, same
    validation, same multi-line rule). RM Others remain ineligible as recipe
    items (unchanged).
11. **FG Others recipes contribute to RM BOM demand** (user decision
    2026-09-30). `fetchBomSalesMap` drops the FG `is_others: false` condition
    from its recipe filter; `deleted_at: null` and `status: "ACTIVE"` stay
    unchanged (FAVOURITE inclusion remains out of scope). The RM side is
    unchanged: RM Others are not valid recipe items, so recipe rows never
    reference them. Effect: FG Others issuance explodes through its recipe
    into RM demand for the Forecast RM read paths and the RM forecast run
    (all callers of `fetchBomSalesMap`). This intentionally changes existing
    Forecast RM numbers for RM used by FG Others recipes.
12. **RM Others is planned for removal** by the user in a separate future
    task. This spec neither removes nor extends RM Others; RM Others remain
    ineligible as recipe items.

## Scope

### Database

- New migration that drops the unique index `fg_recipe_items_fg_id_rm_id_key`
  and creates the non-unique index `fg_recipe_items_fg_id_rm_id_idx`.
- `schema.prisma`: `FGRecipeItem` replaces `@@unique([fg_id, rm_id])` with
  `@@index([fg_id, rm_id])`; `@@index([rm_id])` is kept.
- No data change and no backfill.
- Evidence: `prisma validate`, migrate, and generate succeed.

### Shared contract

- `RequestFGRecipeSchema`: remove the duplicate-RM refine.
- Keep: minimum 1 item, the review-fixes `quantity` bounds (min 0.000001,
  < 1e12, at most 6 decimals), `use_size_calc` default `false`, `description`
  max 500.
- Response schema unchanged (including the review-fixes material option DTO).

### Backend

- `FG_RECIPE_INCLUDE` in `recipe.service.ts`: items gain
  `orderBy: { id: "asc" }`. Because the list, detail, and the in-transaction
  `saved` re-read in upsert all use `FG_RECIPE_INCLUDE`, the ordering applies
  to all three responses; the plan must verify the `saved` re-read still uses
  it.
- Upsert RM validation inside the transaction (`rms.length !== new
  Set(rmSlugs).size` + `rmIdBySlug` map) is already duplicate-safe: repeated
  slugs collapse to one locked RM row and every item resolves its `rm_id` from
  the map. No change needed; a test must cover it.
- `rm-forecast.bom.shared.ts` → `fetchBomSalesMap`: remove `is_others: false`
  from the FG filter so it becomes
  `recipe: { fg: { deleted_at: null, status: "ACTIVE" } }` (decision 11). The
  summation loop, size multiplier, issuance grouping, and the callers in
  `rm-forecast.read.shared.ts` and `rm-forecast.run.shared.ts` are unchanged.
- Beyond the `orderBy` and the BOM FG filter, upsert logic, locking, routes,
  permissions, controller, and activity logging stay as delivered by the
  review-fixes plan. FG Others follow the same path (decision 10).

### Frontend

- The recipe picker's option source is the `/forecast/recipe/lookup/materials` lookup
  (per the review-fixes plan); this spec does not change it.
- `recipe-dialog.tsx`: stop computing `selectedSlugs` and stop passing
  `excludeSlugs`.
- `recipe-item-row.tsx`: drop the `excludeSlugs` prop (still applies on top of
  the review-fixes lookup wiring).
- `RmPicker` keeps its generic `excludeSlugs` prop for other consumers.
- The label lookup by slug (`labelBySlug`) remains valid because every row with
  the same slug has the same label.
- Rows stay keyed by `field.id` (react-hook-form field array id), not by slug.
- Server errors on `items.N.*` continue to map per row index via
  `handleApiFormError`.

## Testing

- **Shared** (`packages/shared/src/forecast/recipe/recipe.schema.test.ts`):
  - Accepts 3 ALCOHOL rows (qty 1 with size-calc, qty 1 without, qty 5 without).
  - Accepts fully identical rows.
  - Minimum 1 item and the review-fixes quantity bounds are still enforced.
  - The old duplicate-rejection test is replaced.
- **API route/service** (`apps/api/src/test/forecast/recipe/`):
  - PUT with duplicate RM rows returns 200, and the PUT response itself lists
    rows in submitted order (in-transaction `saved` re-read).
  - Detail returns rows in submitted order.
  - Re-saving replaces all rows.
  - The same duplicate-row cases pass for an FG Others (`is_others = true`).
  - A duplicate-slug payload containing an RM Others slug is still rejected.
  - The old 400/422 duplicate test is replaced.
- **BOM regression**
  (`apps/api/src/test/forecast/rm/rm-forecast.bom.shared.test.ts`):
  - An FG Others (`is_others = true`, `status = "ACTIVE"`) with recipe rows
    and issuance contributes to RM demand.
  - Existing non-Others expectations in the file are unchanged.
  - 3-row ALCOHOL case, run for both a non-Others FG and an FG Others: FG size
    100, issuance 10, rows ALCOHOL 1 (size-calc) + ALCOHOL 1 + ALCOHOL 5 →
    ALCOHOL demand = 10 × (1 × 100 + 1 + 5) = 1060.
- **Migration:** migrate on the test DB succeeds; inserting two rows with the
  same `fg_id` + `rm_id` succeeds.
- **FE:**
  - `recipe-item-row` test no longer expects `excludeSlugs`.
  - `recipe-dialog` test: two rows with the same RM can be submitted, and the
    upsert is called with 3 items in order.
- **Browser:** for one non-Others FG and one FG Others, open the recipe, add
  ALCOHOL three times with different qty/size-calc, save, reopen → row order
  and labels are correct. Requires an authenticated fixture
  (`E2E_EMAIL`/`E2E_PASSWORD`); if unavailable, record the limitation rather
  than substituting component tests as browser evidence.
- **Gates:**
  - Backend `bun test` (recipe + rm-forecast BOM).
  - Shared package tests.
  - Web `bun run check`, `test:logic`, `test:ui`.
  - `bun run check:security` evidence per repo policy.
  - `git diff --check`.

## Rollout / Rollback

- **Deploy:** run the migration before the API deploy. The migration is
  non-destructive.
- **Rollback caveat:** recreating the unique index fails once any recipe
  contains duplicate RM rows; a schema rollback requires merging/cleaning those
  rows first. A code-only rollback (without schema rollback) is safe, except
  that the old shared refine would reject re-saving such recipes.
- **Forecast RM figures change after deploy** for RM used in FG Others
  recipes: Forecast RM read paths (BOM source) and subsequent RM forecast runs
  now include demand exploded from FG Others issuance (decision 11).
- **BOM filter rollback:** reverting the FG Others BOM inclusion is a code
  revert only (restore `is_others: false` in `fetchBomSalesMap`); no data
  change is involved.

## Out of scope

- ILIKE wildcard escaping in the recipe list search (not covered by the
  review-fixes plan; `list` still interpolates `%${search}%` unescaped).
- FAVOURITE-status BOM inclusion.
- Any other change to which FG recipes feed BOM demand beyond removing the FG
  `is_others` filter (decision 11).
- RM Others removal (separate future task; decision 12).
- Recipe Builder and FG/RM composite creation.
- Recipe CSV import/export (separate spec; constraints in decision 9).
- Duplicate-row warning or per-RM total summary in the UI.
- `sort_order` column / drag-reorder.
- Recipe versioning, RM-type-based size-calc defaults, global size-calc
  overrides, and per-row `FLOOR` in the forecast (legacy behaviors not adopted).

## Acceptance criteria

1. Saving FG A with the 3 ALCOHOL rows (qty 1 size-calc, qty 1 no size-calc,
   qty 5 no size-calc) succeeds, and reopening shows exactly 3 rows in the same
   order with correct labels, quantity, and size-calc values.
2. BOM demand for an RM equals the sum of its rows (size multiplier applied only
   to rows with `use_size_calc = true`); the regression case yields 1060.
3. The RM picker in any recipe row offers RM that are already used in other
   rows.
4. Minimum-1-item and the review-fixes quantity bounds still block invalid
   submissions.
5. An FG Others recipe with the same 3 ALCOHOL rows can be saved, and
   reopening shows exactly 3 rows in the same order with identical labels,
   quantity, and size-calc values.
6. An FG Others recipe's rows contribute to RM BOM demand exactly like
   non-Others (the 3-row ALCOHOL regression case yields 1060 for both).
7. No other recipe or BOM behavior changes relative to the post-review-fixes
   baseline: routes, permissions, locking, activity log, response shape,
   `item_count` semantics, and the BOM summation logic are unchanged; the only
   BOM filter change is removing the FG `is_others` condition.
8. All gates listed under Testing pass.

## Backend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | The only contract change (removing the duplicate refine) is made in `packages/shared/src/forecast/recipe/recipe.schema.ts`. |
| Schema 4-pair + Iron Law (R005) | Yes | Existing Request/Response pairs are kept; the response schema is unchanged. |
| Mutation handler `logActivity` (R002) | Yes | Upsert handler and its activity logging are unchanged. |
| ≥2 mutations → `$transaction` (R003) | Yes | Upsert remains one transaction (FG/RM locks, header upsert, `deleteMany`, `createMany`, `saved` re-read) as delivered by the review-fixes plan. |
| Single mutation try/catch (R007) | N/A | No new single-mutation path is added. |
| ApiResponse, not `c.json` (R004) | Yes | Controller is unchanged and keeps `sendSuccess`. |
| Route default export (R006) | Yes | Route file is unchanged. |
| DB isolation — only service touches Prisma (D1) | Yes | The BE changes are the `orderBy` in `FG_RECIPE_INCLUDE` (inside `recipe.service.ts`) and the FG filter in `fetchBomSalesMap` (inside the existing RM forecast internal query helper); no controller or route touches Prisma. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1/C2, S1) | Yes | No new files or cross-layer imports. |
| Index design (`backend-database`) | Yes | Unique index replaced by a non-unique composite `@@index([fg_id, rm_id])` serving both `fg_id` and `(fg_id, rm_id)` lookups; `@@index([rm_id])` kept for the BOM filter. |
| Raw SQL safety (`backend-service` §B) | N/A | No raw SQL change. |
| HTTP status codes (`backend-controller-routes`) | Yes | Duplicate RM rows now return 200; other status codes unchanged. |
| Type safety (R001) | Yes | No new types; Prisma client regenerated after the schema change. |
| No `z.coerce.*` (R009/F007) | Yes | No coercion introduced; the refine is only removed. |
| Unit + route integration testing (`backend-testing`) | Yes | Route/service tests for duplicate rows, ordering (detail and PUT response), replacement, and FG Others parity; BOM regression tests (FG Others contribution, 3-row case for both FG types). |
| Import pipeline (`backend-import-pipeline`) | N/A | Recipe import is a separate later spec. |
| Export CSV (`backend-export-csv`) | N/A | Recipe export is a separate later spec. |

## Frontend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Type safety (F001) | Yes | Only a prop is removed; no `any` or casts introduced. |
| Return type `unknown` (F006) | N/A | No service or hook signature changes. |
| Mutation-hook naming (F002) | N/A | No new mutation hooks. |
| Component ≤400 lines (F003, advisory) | Yes | Changes shrink `recipe-dialog.tsx` and `recipe-item-row.tsx`. |
| `useMutation` explicit generic (F004) | N/A | Existing mutation unchanged. |
| No schema mirror — `@erp/shared` (F005) | Yes | FE keeps importing the recipe DTOs directly from `@erp/shared`. |
| No `z.coerce.*` (F007) | N/A | No schema change on the FE. |
| No cross-feature `.service.ts` import (FS1) | Yes | Recipe feature keeps using the `RmPicker` component only; no service import added. |
| Layer direction (FL1-FL3) | Yes | Changes are confined to recipe components. |
| Leaf-prefix naming (FN1) | Yes | Existing `recipe-*` file names retained. |
