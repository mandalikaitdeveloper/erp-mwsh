# Forecast — Anchor groups — Data

> Item master (2026-11): an anchor member is an RM item. A dual-role member reads its one balance in `item_stocks`; the `paired_fg_id` link is gone ([item master](../../inventory/item-master/README.md), IM13). Text below that names `paired_fg`, `fg_stocks`, or `rm_stocks` describes the state before the release.

Source of truth after migration: `apps/api/prisma/schema.prisma` and
`apps/api/prisma/migrations/`. This file shows the model and the decisions.

## Model

```mermaid
erDiagram
    RM_ANCHOR_GROUP ||--|{ RM_ANCHOR_GROUP_ITEM : has
    RAW_MATERIAL ||--o| RM_ANCHOR_GROUP_ITEM : "role of"
    FINISH_GOOD ||--o| RAW_MATERIAL : "paired_fg_id"
    RM_ANCHOR_GROUP {
        int id PK
        string name UK
        string anchor_unit_label
        int units_per_pack
        decimal stock_per_anchor_unit
        decimal safety_percentage
        int reference_packs
        decimal reference_stock_quantity
        int minimum_order_packs
        string updated_by
    }
    RM_ANCHOR_GROUP_ITEM {
        int id PK
        int group_id FK
        string rm_id UK
        string role
        decimal yield_per_anchor_unit
    }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `RmAnchorGroup` (`rm_anchor_groups`) | One base material conversion. Example: "Kertas Absorb 0.6MM", "lembar", 100 sheets per pack, 5000/14000 KG per sheet | `name @unique`; CHECK bounds below | `@@index([updated_at])` | implemented |
| `RmAnchorGroupItem` (`rm_anchor_group_items`) | One RM in a group: the anchor, or a member with its yield | `rm_id @unique` (BR2), FK `RawMaterial` `onDelete: Restrict`; FK group `onDelete: Cascade`; partial unique index on `group_id` where `role = 'ANCHOR'` (BR1); CHECK role fields below (BR4) | `@@index([group_id, role])` | implemented |

A member item is the paired RM. Its FG comes from `RawMaterial.paired_fg_id` (implemented), so no
FG column is stored. The partial unique index needs a raw SQL step in the migration
(`backend-database`, `--create-only`), declared in `schema.prisma` as well (lesson L014).

CHECK on `rm_anchor_group_items`: `role = 'ANCHOR'` → yield is null; `role = 'MEMBER'` → yield is
set and in bounds.

`RmRecommendationSetting` gains one row for `TESTER` through the existing auto-create
(`recommendation-settings.service.ts:19`).

## Precision and bounds

| Field | Type | Bounds (shared schema and DB CHECK) |
|---|---|---|
| `yield_per_anchor_unit` | `Decimal(18,6)` | > 0, ≤ 1,000,000 |
| `stock_per_anchor_unit` | `Decimal(18,9)` | > 0, ≤ 1,000,000 |
| `units_per_pack` | `Int` | 1–100,000 |
| `safety_percentage` | `Decimal(5,2)` | 0–200, default 25 |
| `reference_packs` | `Int` | 1–100,000 |
| `reference_stock_quantity` | `Decimal(24,9)` | > 0, ≤ 100,000,000,000 (scale 9 keeps the backfill exact) |
| `minimum_order_packs` | `Int?` | 1–100,000, nullable |
| `stock_per_anchor_unit` | derived, stored | = `reference_stock_quantity` ÷ (`reference_packs` × `units_per_pack`), rounded half-up to 9 decimals and stored by the server at save (BR16). Stored because every read uses it |

Backfill (A2.1): `reference_packs` = 1 and `reference_stock_quantity` = `stock_per_anchor_unit` × `units_per_pack`. With scale 9 this is exact, so the derived value equals the saved one (AC14).
| members per group | — | 1–200 |

Legal inputs can still multiply past safe numbers. Every computed value (sheets,
stock-unit need, safety, coverage) passes the BOM magnitude guard before it becomes a wire
number (`recipe-bom.utils.ts:22`, BR12). Calculations use
`Prisma.Decimal` and do not round between steps, with two exceptions that follow the existing
BOM path: an FG amount (forecast or safety in pcs) is rounded before the recipe conversion, and
each recipe line is floored (`recipe-bom.utils.ts` `sumLines`). The read rounds sheets and packs to 2 decimals for display. It rounds the anchor
need in stock unit to 2 decimals, the scale of `RMNeedOverride.quantity` (`schema.prisma:1638`).

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `RmPlanningGroup` | `RmPlanningGroupSchema` in `packages/shared/src/forecast/rm/rm-planning.schema.ts` | `FFO`, `FP_IMPORT`, `FP_LOCAL`, **`TESTER`** (added) | implemented |
| `RmAnchorRole` (new) | `RM_ANCHOR_ROLES` in `packages/shared/src/enums.ts` | `ANCHOR`, `MEMBER` | implemented |

`bun run check:parity` fails when the two lists differ.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `RmAnchorGroup` | `id` → all; `name` → all | Only `stock_per_anchor_unit` is stored as a derived value (BR16). Packs and stock-unit values are computed on read | 3NF |
| `RmAnchorGroupItem` | `id` → all; `rm_id` → all | The member FG comes from `paired_fg_id`, not stored. The yield depends on `role` (CHECK) | 3NF |

## Delete strategy

| Model | Strategy | Reason |
|---|---|---|
| `RmAnchorGroup` | Hard delete; items cascade | Configuration only (README SOP D11). Saved overrides stay as plain RM overrides (BR13) |
| `RmAnchorGroupItem` | Hard delete, through group update | Same |
| Item `RawMaterial` | `Restrict` | A soft delete of the RM deletes its item (README BR18), so a later hard delete of that RM is not blocked by a group. An Others change keeps the item and shows the badge (BR6) |

## Data load (local trial, 2026-10-21)

`erp_v1` holds legacy tester data from a read-only extraction: 43 FG (24 tester, 1 absorb FG,
GOR/HOL), 75 RM, 173 recipe items, 1,568 issuance rows. The author also set `paired_fg_id` for
24 KT RM by equal code. The fixture change was made in a scratch copy (`/tmp/kt-import`), not in
the repo. The plan decides whether the committed seed scope grows (`prisma/seed-data/README.md`).
