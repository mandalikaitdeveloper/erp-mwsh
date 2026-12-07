# Production — Resep (BOM) — Data

Slice S3a-1. Three new tables (the third, `production_recipe_import_groups`, came with security finding F1), one permission data migration, and no change to an existing table (BR23). The current `fg_recipes` and `fg_recipe_items` do not change. Requirements: [README.md](README.md). Screens: [ui.md](ui.md). Flows: [flow.md](flow.md). Source of truth after the migration: `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/`. Status of every row: implemented on the branch `feature/item-recipe` (QA pending).

## Model

```mermaid
erDiagram
  items ||--o| production_recipes : "(item_id, item_type) → (id, type), Restrict"
  production_recipes ||--|{ production_recipe_lines : "recipe_item_id, Cascade"
  items ||--o{ production_recipe_import_groups : "fg_item_id, Cascade"
  items ||--o{ production_recipe_lines : "component_item_id, Restrict"
  production_recipes {
    string item_id PK "FG item"
    ItemType item_type "always FG (CHECK)"
    string description "nullable, 500"
    string created_by
    string updated_by "nullable"
    datetime created_at
    datetime updated_at
  }
  production_recipe_import_groups {
    uuid import_id PK
    string fg_item_id PK
    datetime created_at
  }
  production_recipe_lines {
    int id PK "saved order"
    string recipe_item_id FK
    string component_item_id FK
    decimal quantity "18,6"
    boolean use_size_calc
    datetime created_at
    datetime updated_at
  }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `ProductionRecipe` (`production_recipes`) | The recipe of one FG item: description and the owner of the lines (BR1, BR4) | PK `item_id`; composite FK `(item_id, item_type)` → `items(id, type)` `onDelete: Restrict`, `onUpdate: Restrict` (BR1, BR26); CHECK `production_recipes_fg_only_check` (`item_type = 'FG'`) | `(updated_at)` for the list sort (BR13) | implemented |
| `ProductionRecipeLine` (`production_recipe_lines`) | One component line (BR3) | PK `id`; FK `recipe_item_id` → `production_recipes(item_id)` `onDelete: Cascade` (BR10); FK `component_item_id` → `items(id)` `onDelete: Restrict` (BR26); CHECK `production_recipe_lines_quantity_check`; CHECK `production_recipe_lines_not_self_check` | `(recipe_item_id, id)` for the ordered read; `(component_item_id)` for the usage lookups of BR26, BR30, and the component detail (D02, the Restrict check) | implemented |
| `ProductionRecipeImportGroup` (`production_recipe_import_groups`) | One marker per FG group that an import chunk transaction committed. A retried chunk skips a marked group, so an Append retry never repeats its lines (security F1, commit `6b152f947`). It holds no outcome | PK `(import_id, fg_item_id)`, `import_id` is a UUID; FK `fg_item_id` → `items(id)` `onDelete: Cascade`, so a marker never blocks an item delete | `(created_at)` for the purge | implemented |
| `Item` (`items`), existing | Target of the three FKs | none new: the unique `(id, type)` (`items_id_type_key`) exists since S1b | – | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |

CHECKs (migration SQL; `schema.prisma` does not show them, L261):

| Name | Rule | Source |
|---|---|---|
| `production_recipes_fg_only_check` | `item_type = 'FG'` | BR1: an RM item has no recipe. With the composite FK, the item must be FG |
| `production_recipe_lines_quantity_check` | `quantity >= 0.000001 AND quantity < 1000000000000` | BR3; `RecipeItemInputSchema` (`packages/shared/src/forecast/recipe/recipe.schema.ts:9-16`) |
| `production_recipe_lines_not_self_check` | `component_item_id <> recipe_item_id` | BR6, BR34 (the loop of length 1) |

Column types copy `fg_recipes` and `fg_recipe_items` (`schema.prisma:694-723`): `quantity Decimal(18,6)`, `use_size_calc Boolean @default(false)`. New: `description VarChar(500)` (the legacy column is `Text`; the contract limit of 500 becomes a database limit), `created_by`, and `updated_by` as `VarChar(100)` (the actor email, S10). The order of the lines is the order of `id`: a save replaces all lines, so the new ids follow the saved order, and an Append import adds larger ids (BR19), as the legacy table does.

## Invariants and where they hold

| Invariant | Rule | Enforced by |
|---|---|---|
| One recipe per FG item | BR1 | PK `item_id` |
| Only an FG item has a recipe | BR1 | composite FK to `items(id, type)` and CHECK `production_recipes_fg_only_check` (D13) |
| Quantity range and 6 decimals | BR3 | CHECK on the line; `Decimal(18,6)`; contract refinement |
| A line is never its own recipe | BR6, BR34 | CHECK `production_recipe_lines_not_self_check` |
| A recipe is deleted with its lines; an item with a recipe or a use cannot be deleted | BR10, BR26 | `Cascade` on the lines; `Restrict` on both item FKs |
| At least one line per recipe | BR2 | Service and contract only (`items.min(1)`), under the item row lock. No DB constraint: a "has a child" rule needs a deferred constraint trigger, and the save writes the header and the lines in one transaction. The delete removes the header, so no recipe without lines exists |
| At most 100 lines per save | BR3, S22 | Contract (`.max(100)`); the dev data has at most 12 lines per recipe |
| A component is a live item with Others off, and an RM item or a bought FG item | BR6 | Service under the row locks of the items (flow.md → Save). No DB constraint: the rule reads `deleted_at`, `is_others`, `type`, and `plan_purchase` of another row |
| An FG item with the setting on that is a component keeps the setting on | BR30 | Service under the row locks, on every write path of the setting (flow.md → Item write paths). No DB constraint: it spans two tables |
| The recipe graph has no loop | BR34 | Service under the transaction advisory lock `PRODUCTION_RECIPE_GRAPH` (flow.md → Loop check). No DB constraint: a loop is a graph property |
| A save sees the version it loaded | BR33 | A conditional write on `items.version` under the item row lock (D12) |

Grep before the migration (L137, L290): the new tables hold new columns only, and no existing column gets a new invariant. `items` is the target of three new FKs. A search of `apps/api/prisma/seed.ts`, `apps/api/prisma/seed-data/`, `apps/api/scripts/`, and `apps/api/src/test/` finds no insert into, and no delete from, the new tables. The deletes of `items` (L290) are `apps/api/src/test/setup.ts:137` (the global reset) and the item suites that delete their items by SKU prefix (`item-list.test.ts`, `item-others-permanent.test.ts`, `item-trash.test.ts`, `item.service.test.ts`, `item-status.test.ts`, and the others of `apps/api/src/test/item/`). Those suites create no recipe, so they keep working. The new tests delete `production_recipe_lines` and `production_recipes` before their items.

CHECK constraints on `items` that the new FKs and checks meet (L261, read from `pg_constraint` of a migrated database, 2026-11-30): `items_type_fields_check` (FG needs `size_id` and `gender`; RM has neither), `items_plan_purchase_fg_check` (an RM item has `plan_purchase = false`), `items_min_stock_check`. The trigger `items_type_immutable` blocks a change of `type`. None refuses a recipe row. No migration loosens or moves a rule on `items`.

New DB invariants on new tables only: no old row breaks them (L223).

## Enums

No new enum. `ItemType` exists. The status filter of the list uses `ITEM_STATUS` with `.extract(["ACTIVE", "DISCONTINUE"])` (H01).

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `ProductionRecipe` | `item_id` | `description` and the audit columns depend on the recipe. `item_type` depends on `item_id` on purpose: the composite FK keeps it equal to `items.type`, and the CHECK pins it to FG (the pattern of `item_issuances.item_type`) | 3NF with a controlled, FK-checked redundancy |
| `ProductionRecipeLine` | `id`; no business key | Quantity and flag depend on the line. A component can repeat in one recipe (BR35), so `(recipe_item_id, component_item_id)` is not unique | BCNF |
| `ProductionRecipeImportGroup` | `(import_id, fg_item_id)` | `created_at` depends on the pair. No other column | BCNF |

## Reference check

| Reference element | Decision | Reason |
|---|---|---|
| `fg_recipes`, `fg_recipe_items` (`schema.prisma:694-723`) | shape copied, tables not reused | BR23; the data moves by CSV (BR22) |
| `FGRecipe.fg_id` FK `Cascade` to the FG | replaced by `Restrict` | BR26: the recipe stays until the user deletes it |
| `fg_recipe_items` index `(fg_id, rm_id)` | replaced by `(recipe_item_id, id)` | The reads are ordered by `id`; no unique key, because BR35 allows a repeat |
| `description Text` | `VarChar(500)` | The 500-character rule becomes a database rule (D13) |
| `item_issuances` composite FK `(item_id, item_type)` (`20261128100000_item_issuance`) | pattern copied | One FK and one CHECK enforce "FG only" |
| Quantity CHECK | new | The legacy table has none; the legacy data has no value out of range (no quantity of 0 or less, 2026-11-30 query) |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `ProductionRecipe` | hard delete by the user (BR10), no Trash | none; an FG item with a recipe is never archived (BR26) | Child data of the FG item, as `fg_recipes` today (A3). A new soft-delete table would need `deleted_at`, a partial index, an archive, and a retention job (D11); the recipe has none of them |
| `ProductionRecipeLine` | dies with its recipe (`Cascade`); a save replaces the set | none | A save replaces the lines, as the legacy save does |
| `ProductionRecipeImportGroup` | hard delete by the system, no Trash | The worker deletes the markers of an import when the job succeeds. The daily item retention job purges the markers older than 7 days, for example those of a failed import that nobody retried | The marker matters only while the job retries (flow.md → Import). Cascade on the FG item keeps it from blocking an item delete |
| `ProductionRecipe` (Trash choice) | the same hard delete, run inside the Trash transaction of the FG item when the user answers "ya" (BR36) | none | No schema change: the delete uses the same FK `Cascade` and the same helper as BR10 |
| `Item` (changed) | Trash, restore, and the Trash views as before. Permanent delete, Clean Trash, and the retention job refuse or skip an item that has a recipe or is a component | retention archives only unreferenced items ("unreferenced rows", D11) | BR26 |

## Permission data migration

`production:recipe:read` and `production:recipe:write` are rows in the permission registry (`packages/shared/src/rbac/permissions.ts`, a new group `production`). One data migration, in the same file as the tables, grants each role that holds `forecast:recipe:<action>` the key `production:recipe:<action>` for `read` and `write` (BR12). It is idempotent (a role that holds the new key is skipped) and data-preserving: no row is deleted. Precedent: `20261128100000_item_issuance` and `20260804000000_backfill_stock_permission_keys`.

The permission editor classifies each key by prefix (`apps/web/src/features/rbac/permission/permission-scopes.ts`). The prefix `production:recipe:` needs a new scope `production-recipe` (module `production`, family `recipe`, label "Produksi — Resep (BOM)"). Its prefix does not overlap the catch-all scope `forecast-operational` (`forecast:`), so the order of the list does not matter. `permission-levels.ts` gets `production:recipe:read` = `view` and `production:recipe:write` = `manage`. `permission-dependencies.ts` gets `production:recipe:write` → `["production:recipe:read"]` (BR12). The registry test `packages/shared/src/rbac/permissions.test.ts` and `apps/web/src/test/rbac/permission-scopes.test.ts` keep catalog keys out of `unknown`.

## Data rules

- The reads join `items` with `deleted_at IS NULL` for the FG item, and show a line whose component is in Trash with `valid = false` (BR11). A line never disappears from a read because its component changed.
- The list reads the sales history of the page's FG items with one grouped query on `item_issuances` (`item_id`, `year`, `month`, `SUM(qty)`) (BR28, D09).
- The recipe tables are written by the `production` service only. The item feature reads them through one helper in `src/lib/` (flow.md → Item write paths).
- The item list and detail read `recipe_line_count` with one grouped query on `production_recipe_lines` for the page ids, through the helper of `src/lib/recipe-usage.ts` (BR36, D09). No column is added to `items`.
- Test teardown (L144): `src/test/setup.ts` deletes `production_recipe_lines`, then `production_recipes`, before `items` (the Restrict FKs).

## F1 delta — unit on recipe lines (ARC, 2026-12-07)

Requirements: README BR37–BR48. Status: implemented ([plan](../../../plans/2026-12-07-item-recipe-line-unit.md)).

| Change | Detail | Rule |
|---|---|---|
| New column `production_recipe_lines.unit_id` | `Int?`, FK → `units(id)` `onDelete: Restrict`, `onUpdate: Restrict`; index `(unit_id)` | BR37 |
| Meaning of null | the component's item unit, read at each read. A non-null value is always a unit of the component's conversion other than the item unit (the save stores the item unit as null) | BR37, Q-F1-3 |
| Migration | `ALTER TABLE production_recipe_lines ADD COLUMN unit_id INTEGER NULL` with the FK and the index. No backfill, no row rewrite: every existing line stays null, which is the item unit, so every quantity keeps its meaning | BR48 |
| Prisma relation | `ProductionRecipeLine.unit Unit? @relation(fields: [unit_id], references: [id], onDelete: Restrict)`, and the back relation `Unit.production_recipe_lines` | – |

Invariants:

| Invariant | Rule | Enforced by |
|---|---|---|
| A non-null line unit is a unit of the component's conversion | BR38 | Service under the locks (flow.md → F1). No DB constraint: the rule reads the component's `unit_conversion_id` and the levels of another table |
| A unit that a line uses stays in its conversion | BR46 | Service in the conversion edit, after its row lock |
| An item keeps a conversion that holds every unit its lines use | BR47 | Service in the item edit, under the item row lock |
| A unit that a line uses is not deleted | – | FK `Restrict`. The unit delete already refuses a unit that a conversion uses (unit-conversion BR13), and a non-null line unit is always in a conversion, so the FK is the last guard only |

Grep before the migration (L137, L261, L290), 2026-12-07: the new column is nullable and new, so no seed, script, or fixture insert breaks; the quantity CHECK does not change. Test teardown (`apps/api/src/test/setup.ts`) deletes `production_recipe_lines` before `units`, so the new FK needs no teardown change. Any new test that deletes a unit used by a line deletes the line first.

Normalization: `unit_id` depends on the line (BCNF stays). The value in the item unit is derived (Q-F1-1), so no column holds it.


## F2 delta — Builder step "Resep" (ARC, 2026-12-07)

Requirements: README BR27, BR49–BR55. Status: implemented ([plan](../../../plans/2026-12-07-item-fg-builder-recipe.md)). No schema change and no migration. The Builder writes rows that exist today:

| Table | Row | Values |
|---|---|---|
| `items` | a new RM item (BR51) | `type` RM, `sku`, `name`, `category_id`, `unit_id` from the four fields; `status` ACTIVE, `is_others` false, `unit_conversion_id` null, `min_stock` null, `plan_purchase` false, `updated_by` the actor; no `item_suppliers` row |
| `production_recipes`, `production_recipe_lines` | the recipe of the FG item | as the recipe save (BR9, BR37); a new RM line stores `unit_id` null |
| `item_categories`, `units` | created on the fly | as the RM form today |

Invariants: the unique `items.sku` index (BR51, AB26); the existing recipe CHECKs and FKs. No new invariant.
