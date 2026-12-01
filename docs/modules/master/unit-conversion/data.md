# Master unit conversion — Data

Source of truth after the contract lock: `apps/api/prisma/schema.prisma` and the migration SQL.
This file names the entities, the invariants, and the constraint that holds each one (D13).

## ERD

```mermaid
erDiagram
  units ||--o{ unit_conversions : "base unit"
  unit_conversions ||--|{ unit_conversion_levels : "levels (cascade)"
  units ||--o{ unit_conversion_levels : "parent unit, child unit"
  unit_conversions ||--o{ items : "selected by"
  units ||--o{ items : "item unit"
```

## Entities

### `unit_conversions` (new)

| Field | Meaning | Rule |
|---|---|---|
| `id` | Integer key | – |
| `name` | Display name, for example "Absorb 0.6MM", at most 100 characters | BR1: unique, case-insensitive, after trim |
| `base_unit_id` | The base unit (FK `units`, Restrict) | BR1, BR7, BR11 |
| `version` | Edit counter, starts at 1 | D12: an edit carries the version it read |
| `updated_by`, `created_at`, `updated_at` | Audit fields | S02 |

### `unit_conversion_levels` (new)

One row is one level: `parent_quantity` of the parent unit = `child_quantity` of the child unit.
So one child unit is `parent_quantity ÷ child_quantity` parent units.

| Field | Meaning | Rule |
|---|---|---|
| `id` | Integer key; the order of the rows is the order of `id` | – |
| `conversion_id` | FK `unit_conversions`, Cascade | a level dies with its conversion |
| `parent_unit_id` | FK `units`, Restrict | BR2: the base unit or the child unit of another level of the same conversion |
| `parent_quantity` | Decimal, 6 decimals | BR18: above 0, at most 1,000,000,000 |
| `child_unit_id` | FK `units`, Restrict | BR3: unique per conversion; never the base unit |
| `child_quantity` | Decimal, 6 decimals | BR18 |

### `items` (changed)

| Field | Meaning | Rule |
|---|---|---|
| `unit_conversion_id` | Optional FK to the selected conversion | BR7, BR8 (null = no conversion), BR12 |

## Invariants and their constraints

| Invariant | Rule | Constraint (D13) | Service check |
|---|---|---|---|
| One conversion per name | BR1 | unique index on `lower(name)` (hand-written SQL) | P2002 → 409 |
| A unit appears once in a conversion, as a child | BR3 | unique `(conversion_id, child_unit_id)` | the schema refuses a repeated child (422) |
| A level never links a unit to itself | BR3 | CHECK `parent_unit_id <> child_unit_id` | 422 |
| The base unit is never a child | BR3 | – (needs the parent table) | 422 |
| Each parent is the base or a child of the same conversion; no cycle | BR2, BR3, BR10 | – (needs other rows) | tree check on every save (422) |
| Quantities in bounds | BR18 | CHECK `> 0 AND <= 1000000000` on both quantities; the column scale is 6 | the shared schema refuses first (422) |
| At most 20 units per conversion | BR18 | – | the shared schema refuses more than 19 levels (422) |
| The item unit equals the base unit of its conversion | BR7, BR14 | composite FK `items (unit_conversion_id, unit_id)` → `unit_conversions (id, base_unit_id)`, `onDelete: Restrict, onUpdate: Restrict`, declared in `schema.prisma`; `@@unique([id, base_unit_id])` on `unit_conversions`. A null `unit_conversion_id` skips the check (Postgres MATCH SIMPLE) | 422 before the write; FK error (P2003 or P2039) → 422 or 409 |
| A used conversion keeps its base unit | BR11 | the same composite FK (`ON UPDATE RESTRICT`) | 409 before the write; FK error (P2003 or P2039) → 409 |
| A used conversion is not deleted | BR12 | the same composite FK (`ON DELETE RESTRICT`) | 409 before the write; FK error (P2003 or P2039) → 409 |
| A used unit is not deleted | BR13 | the FK `Restrict` of `items.unit_id`, `unit_conversions.base_unit_id`, and both level unit FKs | count check (409); FK error (P2003 or P2039) → 409 |

Prisma declares the composite FK itself, so `migrate dev` and `migrate diff` never propose to drop
it (L014). Probe 2026-12-01, Prisma CLI 7.9.1: `prisma validate` accepts an optional relation
`UnitConversion? @relation(fields: [unit_conversion_id, unit_id], references: [id, base_unit_id])`
with a required `unit_id` and an optional `unit_conversion_id` (scratch schema in
`/tmp/uom-conversion/prisma-probe/a.prisma`, not committed). The relation shares `unit_id` with
the existing `unit` relation. The quantity CHECKs and the `lower(name)` unique index are
hand-written SQL in the migration; a comment in `schema.prisma` names them, as
`items_plan_purchase_fg_check` does (`schema.prisma:3839`). The migration test asserts each
hand-written constraint (L261).

## Index choices

- Name search (S22): GIN trigram `unit_conversions_name_trgm_idx` (security F2, migration `20261201150000`).
- Name uniqueness (BR1): unique index on `lower(name)`.
- Sort by name: no B-tree index on `name` (D02 exception, branch review B1-F1). The table holds tens of rows of master data, and a
  list read takes at most 100 rows. Add `@@index([name, id])` when the table grows past a few thousand rows.

## Delete strategy (D11)

| Table | Strategy | Reason |
|---|---|---|
| `unit_conversions` | Hard delete, blocked while an item uses it (BR12) | Configuration only; no posted record reads it in this change. The activity log keeps the deleted values |
| `unit_conversion_levels` | Hard delete; replaced as a set on each edit; cascade with the conversion | The levels have no identity outside their conversion. S3b keys recipe lines on the unit id, not the level id |
| `items.unit_conversion_id` | Set to null by an item edit only | BR8 |

## Precision

- Stored quantities: `Decimal(16, 6)` (BR18: at most 1,000,000,000 with 6 decimals).
- Computed values (BR5) are exact fractions with `bigint` numerator and denominator. Only the
  shown value rounds, half-up to 6 decimals, and goes on the wire as a decimal string. No float
  arithmetic and no float rounding (D07, S12).
- Example: `5000 KG = 150 PACK`, `1 PACK = 100 LEMBAR`, `1 LEMBAR = 232 PCS KTP`. Then
  1 PCS KTP = 5000 / (150 × 100 × 232) KG = 1/696 KG, shown `0.001437`.

## Migration

- Additive: two new tables, one new nullable column on `items`, its index, the composite FK.
- No backfill. `items` is empty in development (2026-12-01); production keeps its rows, and every
  existing item gets `unit_conversion_id = null` (BR8).
- Test reset (L290): `resetDatabase()` in `apps/api/src/test/setup.ts` deletes `items` before
  `unit_conversions` (the composite FK), and `unit_conversions` before `units`. Levels cascade.
- Data-preserving on production: no drop, no rewrite of an existing column (memory note: the
  production database is never reset; rehearse `migrate deploy` on a clone).
