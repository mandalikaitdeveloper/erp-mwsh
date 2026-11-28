# Item issuance — Data

One new table, one new unique key on `items`, and a permission data migration. The current `fg_issuances`, `rm_issuances`, and `issuance_channels` tables do not change (BR18). Requirements: [README.md](README.md).

## Model

```mermaid
erDiagram
  items ||--o{ item_issuances : "(item_id, item_type) → (id, type)"
  issuance_channels ||--o{ item_issuances : "channel_id"
  item_issuances {
    int id PK
    string item_id FK "with item_type"
    ItemType item_type "FG or RM, equals items.type"
    int channel_id FK
    smallint year
    smallint month
    decimal qty "Decimal(18,2), >= 0; whole number for FG"
    datetime locked_at "nullable"
    string locked_by "nullable"
    string created_by
    string updated_by "nullable"
    datetime created_at
    datetime updated_at
  }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `ItemIssuance` (`item_issuances`) | One quantity per item, channel, year, and month (BR1), for FG and RM items (user 2026-11-27: one table, D9) | PK `id`; unique `(item_id, channel_id, year, month)`; composite FK `(item_id, item_type)` → `items(id, type)` `onDelete: Restrict`, `onUpdate: Restrict` (BR2, BR13); FK `channel_id` → `issuance_channels` `onDelete: Restrict` (BR6); CHECKs below | `(item_type, year, month)`; `(item_id, year, month)`; `(channel_id, year, month)` | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |
| `Item` (`items`), existing | Target of the composite FK | new unique `(id, type)` (`items_id_type_key`); redundant to the PK, needed by PostgreSQL for the composite FK | – | implemented ([plan](../../../plans/2026-11-27-item-issuance.md)) |

CHECKs on `item_issuances` (migration SQL; `schema.prisma` does not show them, L261):

| Name | Rule | Source |
|---|---|---|
| `item_issuances_qty_check` | `qty >= 0` | BR5; as `fg_issuances` / `rm_issuances` (migrations `20260721092900`, `20260723110000`) |
| `item_issuances_fg_whole_qty_check` | `item_type = 'RM' OR qty = trunc(qty)` | BR5 |
| `item_issuances_period_check` | `month BETWEEN 1 AND 12 AND year BETWEEN 2020 AND 2099` | the shared schema limits |

`item_type` copies `items.type`. The composite FK makes the database refuse an FG item in an RM row and the reverse (BR2). The item type never changes (parent BR1), so the FK never blocks an item update.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `ItemIssuance` | `id`; `(item_id, channel_id, year, month)` | `item_type` depends on `item_id` (a transitive dependency on purpose): the composite FK to `items(id, type)` keeps it equal to `items.type`, so it cannot drift. It lets a CHECK use the type (whole FG quantity) and lets the FK enforce BR2 | 3NF with a controlled, FK-checked redundancy |

## Reference check

| Reference element | Decision | Reason |
|---|---|---|
| `fg_issuances`, `rm_issuances` (`schema.prisma:2418-2464`) | shape copied, table not reused | BR18; history moves by import (BR19) |
| `issuance_channels` | kept, FK Restrict | BR6; one channel master |
| `qty Int` (FG) and `qty Decimal(18,2)` (RM) | one `Decimal(18,2)` with a CHECK for FG | one table (D9); BR5 stays a database rule |
| `locked_at`, `locked_by` | kept | BR7 |
| FK `onDelete: Cascade` to the good (`schema.prisma:2432`) | replaced by Restrict | BR13: history is kept |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `ItemIssuance` | never: no delete path (a save writes 0 instead) | – | Demand history of the forecasts (BR13) |
| `Item` (changed) | soft delete and Trash as before; permanent delete, Clean Trash, and retention refuse or skip an item with issuance | retention archives only items without issuance ("unreferenced rows", D11) | BR13 |

## Permission data migration

The keys are rows in the permission registry (`packages/shared/src/rbac/permissions.ts`). One data migration grants each role that holds `inventory:fg-issuance:<action>` the key `item:fg-issuance:<action>`, and the same for `rm`, for the actions `read`, `write`, `lock`, `export`, `import` (BR15). Precedent: the slice 1 grant migration (parent BR15) and `prisma/migrations/20260804000000_backfill_stock_permission_keys`.

The permission editor classifies each key by prefix (`apps/web/src/features/rbac/permission/permission-scopes.ts:20-40`; the test `apps/web/src/test/rbac/permission-scopes.test.ts:55-66` keeps catalog keys out of `unknown`). The prefix `item:fg:` does not match `item:fg-issuance:`. Two new scope definitions are needed: `item-fg-issuance` (`item:fg-issuance:`, family `fg`, label "Item — FG Issuance") and `item-rm-issuance` (`item:rm-issuance:`, family `rm`, label "Item — RM Issuance") (frontend-auth Checklist A, review r1 F3).

## Data rules

- No row is written for an item in Trash or an RM item with Others off (BR3). Old rows of such items stay and are hidden by the reads.
- The reads join `items` with `deleted_at IS NULL`, and for RM with `is_others = true` (BR3).
- Quantities leave the database as `Decimal` and go to JSON as numbers; FG values are whole numbers by the CHECK.

## Test data

- Before this design adds the Restrict FK to `items`, the test files delete items by SKU prefix (`apps/api/src/test/item/item-list.test.ts:44`, `item-others-permanent.test.ts:48`) (L290). Those suites create no issuance, so they keep working. Each new item issuance test deletes its `item_issuances` rows before its items.
- The channel tests that delete channels must also delete `item_issuances` rows that use them first.
- The test database reset (`apps/api/src/test/setup.ts:131-134`) deletes `items` and later the channels. With the Restrict FKs it must delete `item_issuances` first, before `items` and before `issuance_channels` (L144).
