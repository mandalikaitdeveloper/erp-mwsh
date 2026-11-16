# 0007 Item master with role tables

Status: accepted (2026-11-15, user approval after DESIGN review r1–r6). The design changes of 2026-11-15 (general items, supplier prices per item) were approved after DESIGN review r7–r9. Design: [`docs/modules/inventory/item-master/`](../modules/inventory/item-master/README.md).

## Context

ERP stores finished goods (FG) and raw materials (RM) in separate tables with separate stock, issuance,
and category tables. Some goods are bought and also sold: Kertas Tester, atomizers, the gift card. Each such
good exists twice. A pair link (`raw_materials.paired_fg_id`), a 1:1 recipe, a pair invariant with a
constraint trigger, a paired FG stock setting, and an RM → FG conversion in the QC handover keep the two
records consistent. On a copy of production, 27 of 43 live FG are also RM, and 21 of them hold stock in
both tables. Users see two records for one good.

## Decision

1. One `items` table holds every good. Columns shared by every use live there: SKU (replaces FG code and RM barcode), name, unit,
   category, status, Trash.
2. A role is a row in a role table: `finish_good_details` (FG role) and `raw_material_details` (RM role).
   A role item has one or two roles; a general item has none (machines, tools, office supplies). No role flag column on `items`.
3. Stock, issuance, and movements belong to the item: `item_stocks`, `item_issuances`,
   `stock_movements.item_id`. Every quantity is `Decimal(18,2)`. The ledger enforces the role rules
   (whole quantities for the FG role; `HOLD` for the RM role, and for any role item in a QC warehouse) under the item row lock.
4. `items.id` reuses the old FG or RM UUID. A pair keeps the FG id. Child FK columns keep their names
   (`fg_id`, `rm_id`); their targets move to the role tables, so a recipe header can only reference an item with the FG role
   and a recipe line an item with the RM role. PO lines and supplier prices reference `items` (any kind).
5. `ItemStatus` = `ACTIVE`, `NEW_LAUNCHING`, `DISCONTINUE`, on the item.
6. The old tables are not dropped or renamed. After the release they are frozen history: no code writes
   them, and an arch test enforces it. `item_legacy_refs` maps every old FG and RM id and slug to its item.
7. A role is removed softly (`removed_at`), so the integration catalog can send a tombstone.
8. The change ships as one atomic release: API and worker stopped, backfill with preconditions,
   reconciliation, then the new build. The implementation phases are branch slices, not deployments.
9. The FG and RM endpoints, menus, and permission keys stay as role views of `items`. The Integration
   API keeps its response shape through an adapter.

## Alternatives

| Option | Why not |
|---|---|
| Keep two tables and the pair | The redundancy and the workarounds stay; users keep seeing two records |
| One flat table with a `type` column | A good with two uses cannot have one type; role fields become nullable; a PO line loses the DB guarantee that it references an RM |
| Role flag columns on `items` (`is_sellable`, `is_purchasable`) | A derived value next to the role rows (schema-design §1.4) |
| Drop the old tables at the end | Refused by the user (2026-11-14) |

## Consequences

- Positive: one balance per good; the pair, the dummy recipe, the paired stock setting, and the QC
  RM → FG conversion disappear; `stock_movements` gets a real FK; a dual-role good takes one lock.
- Negative: a large staged migration over about 125 backend files, 255 test files, 25 contract files,
  and 86 frontend files (impact checklist). Rule D07 changes (FG quantity `Int` → `Decimal`). Role rules move
  from CHECK constraints to the ledger. `items` needs an archive table and a retention job (D11).
- Old tables stay in the schema as history and keep their CHECKs and the pair trigger.

## Extension point

A Purchase Request module is out of scope. General items (machines, tools, office supplies) are in scope as items without a role, managed in the Purchase menu, bought through a PO, and received without QC or stock (user decision 2026-11-15). The "Others" group (`is_others`) is no workaround: its items are still forecast. A later design can add a third role table (for example a general item role) without a change to `items` or the SKU. User decision, 2026-11-15.
