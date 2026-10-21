# Forecast — Anchor groups — Data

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
        string updated_by
    }
    RM_ANCHOR_GROUP_ITEM {
        int id PK
        int group_id FK
        string rm_id UK
        string role
        decimal yield_per_anchor_unit
        string demand_mode
        decimal bundles_per_outlet_week
        int pcs_per_bundle
        int outlet_count
        decimal weeks_per_month
    }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `RmAnchorGroup` (`rm_anchor_groups`) | One base material conversion. Example: "Kertas Absorb 0.6MM", "lembar", 100 sheets per pack, 5000/14000 KG per sheet | `name @unique`; CHECK bounds below | `@@index([updated_at])` | planned |
| `RmAnchorGroupItem` (`rm_anchor_group_items`) | One RM in a group: the anchor, or a member with its yield and demand mode | `rm_id @unique` (BR2), FK `RawMaterial` `onDelete: Restrict`; FK group `onDelete: Cascade`; partial unique index on `group_id` where `role = 'ANCHOR'` (BR1); CHECK role fields below (BR4) | `@@index([group_id, role])` | planned |

A member item is the paired RM. Its FG comes from `RawMaterial.paired_fg_id` (implemented), so no
FG column is stored. The partial unique index needs a raw SQL step in the migration
(`backend-database`, `--create-only`), declared in `schema.prisma` as well (lesson L014).

CHECK on `rm_anchor_group_items`:
- `role = 'ANCHOR'` → yield, demand mode, and usage fields are null.
- `role = 'MEMBER'` → yield and demand mode are set.
- `demand_mode = 'OUTLET_USAGE'` → the four usage fields are set. Otherwise they are null.

`RmRecommendationSetting` gains one row for `TESTER` through the existing auto-create
(`recommendation-settings.service.ts:19`).

## Precision and bounds

| Field | Type | Bounds (shared schema and DB CHECK) |
|---|---|---|
| `yield_per_anchor_unit` | `Decimal(18,6)` | > 0, ≤ 1,000,000 |
| `stock_per_anchor_unit` | `Decimal(18,9)` | > 0, ≤ 1,000,000 |
| `units_per_pack` | `Int` | 1–100,000 |
| `bundles_per_outlet_week` | `Decimal(12,2)` | > 0, ≤ 100,000 |
| `pcs_per_bundle` | `Int` | 1–100,000 |
| `outlet_count` | `Int` | 1–10,000 |
| `weeks_per_month` | `Decimal(4,2)` | > 0, ≤ 5 |
| members per group | — | 1–200 |

Legal inputs can still multiply past safe numbers. Every computed value (usage product, sheets,
stock-unit need, safety, coverage) passes the BOM magnitude guard before it becomes a wire
number (`recipe-bom.utils.ts:22`, BR12). Calculations use `Prisma.Decimal` and do not round
between steps. The read rounds sheets and packs to 2 decimals for display. It rounds the anchor
need in stock unit to 2 decimals, the scale of `RMNeedOverride.quantity` (`schema.prisma:1638`).

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `RmPlanningGroup` | `RmPlanningGroupSchema` in `packages/shared/src/forecast/rm/rm-planning.schema.ts` | `FFO`, `FP_IMPORT`, `FP_LOCAL`, **`TESTER`** (added) | planned |
| `RmAnchorRole` (new) | `RM_ANCHOR_ROLES` in `packages/shared/src/enums.ts` | `ANCHOR`, `MEMBER` | planned |
| `RmAnchorDemandMode` (new) | `RM_ANCHOR_DEMAND_MODES` in `packages/shared/src/enums.ts` | `ISSUANCE`, `OUTLET_USAGE` | planned |

`bun run check:parity` fails when the two lists differ.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `RmAnchorGroup` | `id` → all; `name` → all | No derived value is stored. Packs and stock-unit values are computed on read | 3NF |
| `RmAnchorGroupItem` | `id` → all; `rm_id` → all | The member FG comes from `paired_fg_id`, not stored. Member fields depend on `role` and usage fields on `demand_mode` (CHECK) | 3NF |

## Delete strategy

| Model | Strategy | Reason |
|---|---|---|
| `RmAnchorGroup` | Hard delete; items cascade | Configuration only (README SOP D11). Saved overrides stay as plain RM overrides (BR13) |
| `RmAnchorGroupItem` | Hard delete, through group update | Same |
| Item `RawMaterial` | `Restrict` | Remove the item before a hard delete of its RM. A soft delete or an Others change shows the badge (BR6) |

## Data load (local trial, 2026-10-21)

`erp_v1` holds legacy tester data from a read-only extraction: 43 FG (24 tester, 1 absorb FG,
GOR/HOL), 75 RM, 173 recipe items, 1,568 issuance rows. The author also set `paired_fg_id` for
24 KT RM by equal code. The fixture change was made in a scratch copy (`/tmp/kt-import`), not in
the repo. The plan decides whether the committed seed scope grows (`prisma/seed-data/README.md`).
