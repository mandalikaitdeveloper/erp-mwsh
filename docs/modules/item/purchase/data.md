# Item purchase data — Data

Delta on the item data of slice 1 ([../data.md](../data.md)). One new column on `items`, one on `items_archive`, and one new table. No existing table outside the item module changes (BR17). Status of every row: implemented ([plan](../../../plans/2026-11-29-item-purchase-data.md)).

## Model

```mermaid
erDiagram
  items ||--o{ item_suppliers : "item_id (Cascade)"
  suppliers ||--o{ item_suppliers : "supplier_id (Restrict)"
  items {
    uuid id PK
    ItemType type
    boolean plan_purchase "new; NOT NULL default false; FG only"
  }
  item_suppliers {
    int id PK
    uuid item_id FK
    int supplier_id FK
    decimal unit_price "20,4"
    SupplierCurrency currency
    decimal min_buy "18,2, nullable (MOQ)"
    int lead_time "days, nullable"
    boolean is_preferred
    datetime created_at
    datetime updated_at
  }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `Item` (`items`), new column `plan_purchase` | The FG setting "Rencanakan Pembelian" (BR1) | `Boolean NOT NULL DEFAULT false`; CHECK `items_plan_purchase_fg_check`: `type = 'FG' OR plan_purchase = false` | `(type, plan_purchase) WHERE deleted_at IS NULL` for the FG filter (BR11) | implemented |
| `ItemArchive` (`items_archive`), new column `plan_purchase` | Keeps the setting when retention archives an item (BR9 of the parent). The retention copy (`item-retention.service.ts:34-45`) names its columns, so it adds `plan_purchase` to the INSERT and SELECT lists (DESIGN r1 B2) | `Boolean NOT NULL DEFAULT false`; no CHECK (archive rows have no constraints, as `is_others`) | – | implemented |
| `ItemSupplier` (`item_suppliers`) | One supplier row of one item (BR3) | PK `id`; FK `item_id` → `items(id)` `onDelete: Cascade` (BR14); FK `supplier_id` → `suppliers(id)` `onDelete: Restrict` (BR14); unique `(item_id, supplier_id)` (BR4); partial unique `(item_id) WHERE is_preferred` (BR4); CHECK `unit_price >= 0`, `min_buy IS NULL OR min_buy >= 0`, `lead_time IS NULL OR lead_time >= 1` (BR5), and the upper bounds `unit_price <= 1000000000`, `min_buy <= 1000000000`, `lead_time <= 36500` (migration `20261129180000_item_supplier_upper_bounds`, whole-branch CODE review W-W0-1) | `item_id` (from the unique); `supplier_id` (filter BR12, the Restrict check) | implemented |

The column types copy `supplier_materials` (`schema.prisma:1763-1785`): `unit_price Decimal(20,4)`, `currency SupplierCurrency` (required), `min_buy Decimal(18,2)?`, `lead_time Int?`, `is_preferred Boolean @default(false)`.

## Invariants and where they hold

| Invariant | Rule | Enforced by |
|---|---|---|
| An RM item never has the setting on | BR1 | CHECK `items_plan_purchase_fg_check`; contract `.strict()` on RM bodies |
| At most one preferred row per item; a supplier once per item | BR4 | partial unique and unique on `item_suppliers` (D13); contract refinements |
| At most 5 rows per item | BR4 | contract (`max(5)`); the service writes the full row set under the item row lock, so no two writers add rows at once (D14) |
| Price, MOQ, and lead time ranges | BR5 | contract; CHECKs on `item_suppliers` |
| An FG item with the setting off has no rows | BR2, BR6 | the service, under the item row lock (`SELECT … FOR UPDATE`), in the edit, the create, and the bulk change. No DB constraint: the rule spans two tables. A generated-column composite FK would hold it in the database, but Prisma cannot write a model with a generated column in a composite key without hand edits on every client write. The held-lock race test of AB3 proves the lock |
| A supplier with rows cannot be purged | BR14 | FK `Restrict` |

New DB invariants on new columns only: no existing row breaks them. The `plan_purchase` CHECK holds for every old item, because the column is added with `DEFAULT false` (L223). Grep before the migration (L137, L290): `items` inserts in `prisma/seed.ts`, `seed-data/`, `scripts/`, and test fixtures need no change (the default fills the column); test teardown that deletes `suppliers` must delete `item_suppliers` first.

## Enums

No new enum. `SupplierCurrency` and `ItemType` exist.

## Delete strategy (D11)

`item_suppliers` rows have no Trash of their own. They live and die with their item: an item in Trash keeps them; restore keeps them; a permanent delete (Hapus Permanen, Clean Trash, retention) deletes them through `Cascade`. The archive keeps no supplier rows (`items_archive` has no child tables). An edit replaces the row set of the item: the service deletes the rows that the body drops, updates the kept ones, and inserts the new ones, in one transaction.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `ItemSupplier` (`item_suppliers`) | `id`; `(item_id, supplier_id)` | Price, currency, MOQ, lead time, and preferred depend on the pair, not on the item or the supplier alone | BCNF |
| `Item.plan_purchase` | `id` | Depends on the item only | BCNF (unchanged) |

## Reference check

| Reference element | Decision | Reason |
|---|---|---|
| `supplier_materials` (`schema.prisma:1763`) | shape copied, table not reused | Its FK is `raw_material_id`; items have no link to RM (parent BR18). S12 decides its end |
| `suppliers` | kept, FK `Restrict` | The one supplier master (BR7) |
| `finish_goods.count_fg_stock_in_rm_planning` (`schema.prisma:480`) | not taken | A pair setting with planning rules PS1–PS6; its item successor is an S3 decision (README A1) |
