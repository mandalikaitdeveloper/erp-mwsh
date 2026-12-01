# Master unit conversion — Flow

No status, no state machine, and no background job: a conversion is configuration (Coverage
C6, C9). This file holds the save, the computation, the item checks, and the cross-module calls.

## Save a conversion (`POST /`, `PUT /:id`)

```mermaid
flowchart TD
  A[Body] --> B{Shared schema: bounds, 0-19 levels, no repeated child, child ≠ parent}
  B -- fail --> E422[422 details per field]
  B -- ok --> C{Tree check: every parent is the base or an earlier child; child ≠ base; all units exist}
  C -- fail --> E422
  C -- ok --> T[Transaction]
  T --> V{PUT: update where id and version, version + 1; count = 1?}
  V -- 0 rows, row exists --> E409S[409 STALE_VERSION]
  V -- ok --> L[Delete the old levels; insert the new levels in body order]
  L --> G[logActivity: old and new name, base unit, levels]
  G --> R[200 or 201 with the detail shape]
```

- The tree check runs on the body alone: the body holds the whole tree. A parent must appear as
  the base unit or as the child of an earlier row. So a row order that names a child before its
  parent is refused; the form keeps parents first. (BR2, BR3, BR10)
- `PUT` with a new `base_unit_id` while an item uses the conversion: the composite FK refuses
  the update (`ON UPDATE RESTRICT`). The service checks `item_count` first and answers 409; the
  FK error (P2003 or P2039, `isPrismaForeignKeyError`, L389) maps to the same 409 when a parallel item save wins the race (BR11, D14).
- The name unique index maps P2002 to 409 on `name` (BR1, AB2).
- The version check is one conditional `updateMany` (D12).

## Compute a value (BR5)

Each level gives one child unit = `parent_quantity / child_quantity` parent units. So:

1. `f(base) = 1`.
2. For each level in tree order: `f(child) = f(parent) × parent_quantity / child_quantity`.
   `f(unit)` is the value of one `unit` in the base unit, as an exact fraction.
3. Convert `q` from unit `A` to unit `B`: `q × f(A) / f(B)`. Siblings and cousins work the same
   way, through the base (AC6).
4. Round the shown value half-up to 6 decimals, drop trailing zeros, and send it as a string.

The fraction holds a `bigint` numerator and denominator. A decimal input with 6 decimals becomes
`n / 10^6`. No `Number` arithmetic touches a value (D07). The helper is business-agnostic, so it
lives in `apps/api/src/lib/` and S3b can reuse it (A08: `src/lib/` imports no module).

Check: `f(PACK) = 5000/150 = 100/3` (`33.333333`), `f(LEMBAR) = 100/3 × 1/100 = 1/3`
(`0.333333`), `f(PCS KTP) = 1/3 × 1/232 = 1/696` (`0.001437`), `f(PCS KTL) = 1/768`
(`0.001302`). 562,500 PCS KTL to LEMBAR = 562,500 × (1/768) / (1/3) = `2197.265625` (AC5).

## Select a conversion on an item

```mermaid
flowchart TD
  A[Item POST or PUT body with unit name and unit_conversion_id] --> B[Resolve the unit by name; a new name creates the unit, as today]
  B --> C{unit_conversion_id given?}
  C -- omitted on PUT --> K[Keep the stored id]
  C -- null --> N[Clear]
  C -- id --> D{Conversion exists and its base unit = the item unit?}
  K --> D2{Stored conversion base = the new item unit?}
  D2 -- no --> E422U[422 on unit: clear Konversi first]
  D -- no such id --> E422C[422 on unit_conversion_id]
  D -- other base --> E422C
  D -- ok --> W[Write the item in its transaction]
  D2 -- yes --> W
  N --> W
  W --> F{Composite FK holds?}
  F -- FK error, a parallel delete or base change won --> E422C
  F -- ok --> R[200 or 201]
```

- The item version check (D12) stays as today.
- Item import: a row that changes the unit of an item whose stored conversion has another base
  unit is a row error with the BR14 message. The import never sets or clears a conversion
  (user Q17). The check runs in the classification step (`item/import/import-classify.shared.ts`),
  before the bulk write: the bulk upsert is one raw `INSERT … ON CONFLICT DO UPDATE` per chunk
  (`item/import/bulk/bulk.upsert.ts:193`), and an FK error there would fail the whole chunk, not
  one row.
- An item in Trash keeps its conversion. A restore keeps it. Clean Trash deletes the item row,
  so the FK no longer blocks the conversion delete.

## Delete a conversion (BR12)

1. Count the items with this `unit_conversion_id` (Trash included: the FK sees them). Above 0 →
   409 "Konversi masih digunakan oleh <n> item".
2. Delete. A parallel item save that wins makes the delete fail with the FK error (P2003 or P2039) → the same 409 (AB3).
3. `logActivity` with the deleted name, base unit, and levels.

## Delete a unit (BR13)

The count check of `unit.service.ts` (`remove`, `bulkRemove`) adds items, conversion base units,
and level units (parent or child). The FK error (P2003 or P2039) from any FK maps to 409. The message names the users:
"Unit masih digunakan oleh item, Finish Good, Raw Material, atau konversi".

## Cross-module calls

| Caller | Callee | Why |
|---|---|---|
| `item` service (`apps/api/src/modules/application/item/`) | reads `unit_conversions` through Prisma in its own service (no import of the conversion service, A04) | BR7, BR14 check before the write |
| `item` web side panels | `GET /api/app/master/unit-conversion`, `GET /:id` through the item feature's own service file (FL rule: no cross-feature `.service.ts` import) | picker and unit lines |
| `master/unit` service | counts in `items`, `unit_conversions`, `unit_conversion_levels` | BR13 |

## S3b notes (not in this change)

- A recipe line will hold a unit of the component's conversion. Then a level whose unit a recipe
  line uses must not be removed, and a conversion change must not orphan a recipe line unit.
  Add those checks with S3b ([item slices TODO](../../item/slices-todo.md)).
