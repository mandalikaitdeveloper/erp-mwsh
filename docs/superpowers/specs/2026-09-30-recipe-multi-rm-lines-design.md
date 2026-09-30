# Recipe (BOM) — Multiple Lines per Raw Material

**Date:** 2026-09-30
**Branch:** `bugfix/recipe-rm-picker` (the user chose to do all work on this branch; no PR for now)
**Status:** Approved design, awaiting spec review.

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
  - `recipe.service.ts` — upsert is one transaction: upsert the header,
    `deleteMany` items by `fg_id`, then `createMany` items in form order. RM
    validation uses `rms.length !== new Set(rmSlugs).size`, which is already
    duplicate-safe.
  - `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.bom.shared.ts`
    — `fetchBomSalesMap` sums per row into the `rm_id|year|month` key and
    applies the size multiplier only on rows with `use_size_calc = true`. This
    is already correct for duplicate rows.
- Recipe items are currently read without `orderBy`, so row order is not
  guaranteed.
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
6. **BOM calculation logic unchanged.**
7. **No duplicate-row warning and no per-RM total summary in the UI** (YAGNI;
   either may be added later without a contract change).
8. **Out of scope, tracked as separate follow-ups:** BE hardening items from the
   earlier review (destroy scope guard, list tie-breaker, quantity max/decimal
   bounds, ILIKE escaping, lookups inside the transaction), a recipe-scoped RM
   options endpoint (RBAC), and FAVOURITE-status BOM inclusion.
9. **Recipe CSV import/export is a separate later spec.** It must use an
   explicit `use_size_calc` column and preserve duplicate rows; it must never
   infer size-calc from quantity.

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
- Keep: minimum 1 item, `quantity` positive, `use_size_calc` default `false`,
  `description` max 500.
- Response schema unchanged.

### Backend

- `FG_RECIPE_INCLUDE` in `recipe.service.ts`: items gain
  `orderBy: { id: "asc" }`. This affects the list, detail, and upsert responses.
- Upsert logic, routes, permissions, controller, and activity logging are
  unchanged.

### Frontend

- `recipe-dialog.tsx`: stop computing `selectedSlugs` and stop passing
  `excludeSlugs`.
- `recipe-item-row.tsx`: drop the `excludeSlugs` prop.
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
  - Minimum 1 item and positive quantity are still enforced.
  - The old duplicate-rejection test is replaced.
- **API route/service** (`apps/api/src/test/forecast/recipe/`):
  - PUT with duplicate RM rows returns 200.
  - Detail returns rows in submitted order.
  - Re-saving replaces all rows.
  - The old 400/422 duplicate test is replaced.
- **BOM regression**
  (`apps/api/src/test/forecast/rm/rm-forecast.bom.shared.test.ts`): FG size
  100, issuance 10, rows ALCOHOL 1 (size-calc) + ALCOHOL 1 + ALCOHOL 5 →
  ALCOHOL demand = 10 × (1 × 100 + 1 + 5) = 1060.
- **Migration:** migrate on the test DB succeeds; inserting two rows with the
  same `fg_id` + `rm_id` succeeds.
- **FE:**
  - `recipe-item-row` test no longer expects `excludeSlugs`.
  - `recipe-dialog` test: two rows with the same RM can be submitted, and the
    upsert is called with 3 items in order.
- **Browser:** open a recipe, add ALCOHOL three times with different
  qty/size-calc, save, reopen → row order and labels are correct.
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

## Out of scope

- BE hardening from the earlier review: destroy scope guard, list tie-breaker,
  quantity max/decimal bounds, ILIKE escaping, lookups inside the transaction.
- Recipe-scoped RM options endpoint (RBAC).
- FAVOURITE-status BOM inclusion.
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
4. Minimum-1-item and quantity > 0 validation still block invalid submissions.
5. No other recipe or BOM behavior changes: routes, permissions, activity log,
   response shape, and `item_count` semantics are unchanged.
6. All gates listed under Testing pass.

## Backend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | The only contract change (removing the duplicate refine) is made in `packages/shared/src/forecast/recipe/recipe.schema.ts`. |
| Schema 4-pair + Iron Law (R005) | Yes | Existing Request/Response pairs are kept; the response schema is unchanged. |
| Mutation handler `logActivity` (R002) | Yes | Upsert handler and its activity logging are unchanged. |
| ≥2 mutations → `$transaction` (R003) | Yes | Upsert remains one transaction (header upsert, `deleteMany`, `createMany`). |
| Single mutation try/catch (R007) | N/A | No new single-mutation path is added. |
| ApiResponse, not `c.json` (R004) | Yes | Controller is unchanged and keeps `sendSuccess`. |
| Route default export (R006) | Yes | Route file is unchanged. |
| DB isolation — only service touches Prisma (D1) | Yes | The only BE change (`orderBy` in `FG_RECIPE_INCLUDE`) is inside `recipe.service.ts`. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1/C2, S1) | Yes | No new files or cross-layer imports. |
| Index design (`backend-database`) | Yes | Unique index replaced by a non-unique composite `@@index([fg_id, rm_id])` serving both `fg_id` and `(fg_id, rm_id)` lookups; `@@index([rm_id])` kept for the BOM filter. |
| Raw SQL safety (`backend-service` §B) | N/A | No raw SQL change. |
| HTTP status codes (`backend-controller-routes`) | Yes | Duplicate RM rows now return 200; other status codes unchanged. |
| Type safety (R001) | Yes | No new types; Prisma client regenerated after the schema change. |
| No `z.coerce.*` (R009/F007) | Yes | No coercion introduced; the refine is only removed. |
| Unit + route integration testing (`backend-testing`) | Yes | Route/service tests for duplicate rows, ordering, and replacement; BOM regression test. |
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
