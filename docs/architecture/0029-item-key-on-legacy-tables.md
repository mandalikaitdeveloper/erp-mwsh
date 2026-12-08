# 0029 Item key on legacy FG and RM tables

Status: Accepted (user start bundle, 2026-12-08). User decision 2026-12-08 at the S8 discovery.
Module docs: [forecast fg-items](../modules/forecast/fg-items/README.md) (BR4, BR5), [data](../modules/forecast/fg-items/data.md).
Replaces item 3 of the Decision 2026-12-07 in [item slices](../modules/item/slices-todo.md#decision-2026-12-07-in-place-with-archive-tables) (archive tables).

## Context

Each item slice moves an existing module from FG or RM to items in place (Decision 2026-12-07). The module tables
hold rows keyed by `fg_id` or `rm_id`. Items are a fresh start: at the slice migration no old id has an item. The
first plan moved the old rows to archive tables. The user refused archive tables and new tables: "Pindah saja fg id
ke items id … itu juga berlaku nanti ke semua model".

## Decision

1. **Same table, second key.** Each table keyed by an FG or RM id gets a nullable `item_id` and `item_type` in the
   slice migration. The old key becomes nullable. No table is created, renamed, or dropped.
2. **Old rows stay as they are.** The migration writes no row. Old rows keep `fg_id` or `rm_id` with `item_id` NULL.
3. **One owner per row.** CHECK `num_nonnulls(<old key>, item_id) = 1`, and CHECK `(item_id IS NULL) = (item_type IS NULL)`.
4. **Type by the FK.** A composite FK `(item_id, item_type)` → `items (id, type)`, plus a CHECK on the allowed
   `item_type` of the table (FG or RM). A history table (for example `forecasts`, `fg_safety_stocks`) uses
   `onDelete: Restrict`. A configuration table of the item (for example `finish_good_forecast_params`) uses
   `onDelete: Cascade`: its row goes with the item (S8, T13, migration `20261208150000_forecast_item_param_cascade`).
5. **Uniqueness per key kind.** Each unique key on the old id keeps its form; a mirror unique key on `item_id` is
   added. PostgreSQL treats NULLs as distinct, so each key covers only its own rows. A PK on the old id moves to a
   new surrogate `id`.
6. **Readers filter.** Every moved reader and writer uses rows with `item_id IS NOT NULL`. Old rows never show, count,
   lock, or change. Tests cover the filter per screen total.
7. **Contract in S12.** The migration script (Decision 2026-12-07 item 6) fills `item_id` from the old key by the map
   FG code or RM barcode = SKU. S12 then drops the old key and the CHECKs that name it.

## Consequences

- Migrations are additive and cheap to rehearse. A rollback of the code leaves no data to restore.
- Mixed rows in one table are a leak risk: a reader without the filter counts old rows. Each slice lists its readers
  and tests the filter (S8 AC7, AC10).
- Readers in modules that have not moved yet keep reading old rows by the old key. They see no item rows until their
  slice.
- Release gate: the `main` build on a clone reads the old rows; the `staging` build reads the item rows that the
  script fills. The comparison needs no archive.
- An item with rows in a history table cannot be deleted permanently (Restrict, 409 `ITEM_HAS_FORECAST` in S8). Its
  configuration rows go with it (Cascade). Items use soft delete.

## Alternatives

| Option | Why not |
|---|---|
| Archive tables (copy old rows, then re-key) | Refused by the user (2026-12-08); a second copy of the data with no reader |
| New item tables beside the old ones | Refused by the user (2026-12-08); duplicates every model and query |
| Delete old rows and re-key | Loses data on production; breaks "nothing is deleted" |
