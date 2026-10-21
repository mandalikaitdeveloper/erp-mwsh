# Forecast — Anchor groups — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and
`apps/api/prisma/migrations/`. This file shows the model and the decisions.

## Model

```mermaid
erDiagram
    RAW_MATERIAL ||--o| RM_ANCHOR_GROUP : "anchor of"
    RM_ANCHOR_GROUP ||--o{ RM_ANCHOR_MEMBER : has
    FINISH_GOOD ||--o| RM_ANCHOR_MEMBER : "member as"
    FINISH_GOOD ||--o| RAW_MATERIAL : "paired_fg_id"
    RM_ANCHOR_GROUP {
        int id PK
        string anchor_rm_id UK
        string name
        string anchor_unit_label
        int units_per_pack
        decimal stock_per_anchor_unit
        string updated_by
    }
    RM_ANCHOR_MEMBER {
        int id PK
        int group_id FK
        string fg_id UK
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
| `RmAnchorGroup` (`rm_anchor_groups`) | One base material and its conversion. Example: KA-0.6MM, "lembar", 100 sheets per pack, 5000/14000 KG per sheet | `anchor_rm_id @unique` (BR1), FK `RawMaterial` `onDelete: Restrict`; `name @unique`; CHECK `stock_per_anchor_unit > 0`, `units_per_pack > 0` | `@@index([updated_at])` | planned |
| `RmAnchorMember` (`rm_anchor_members`) | One FG cut from the anchor, with its yield and demand mode | `fg_id @unique` (BR2), FK `FinishGood` `onDelete: Restrict`; FK group `onDelete: Cascade`; CHECK `yield_per_anchor_unit > 0` (BR3); CHECK usage fields all null for `ISSUANCE`, all > 0 for `OUTLET_USAGE` (BR4) | `@@index([group_id])` | planned |

`RawMaterial.paired_fg_id` (implemented) links a member FG to its paired RM. No new link column.

`RmRecommendationSetting` gains one row for `TESTER` through the existing auto-create
(`recommendation-settings.service.ts:19`).

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `RmPlanningGroup` | `RmPlanningGroupSchema` in `packages/shared/src/forecast/rm/rm-planning.schema.ts` | `FFO`, `FP_IMPORT`, `FP_LOCAL`, **`TESTER`** (added) | planned |
| `RmAnchorDemandMode` (new) | `RM_ANCHOR_DEMAND_MODES` in `packages/shared/src/enums.ts` | `ISSUANCE`, `OUTLET_USAGE` | planned |

`bun run check:parity` fails when the two lists differ.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `RmAnchorGroup` | `id` → all; `anchor_rm_id` → all | No derived value is stored. Pack and stock unit values are computed on read | 3NF |
| `RmAnchorMember` | `id` → all; `fg_id` → all | The paired RM comes from `RawMaterial.paired_fg_id`, not stored. Usage fields depend on `demand_mode` (CHECK) | 3NF |

## Delete strategy

| Model | Strategy | Reason |
|---|---|---|
| `RmAnchorGroup` | Hard delete; members cascade | Configuration only (README SOP D11) |
| `RmAnchorMember` | Hard delete | Same |
| Anchor `RawMaterial`, member `FinishGood` | `Restrict` | A group must be removed before its RM or FG is hard deleted. Soft delete of the RM or FG hides the row from planning, as today |

## Data load (local trial, 2026-10-21)

`erp_v1` holds the legacy tester data: 43 FG (24 tester + 1 absorb FG + GOR/HOL), 75 RM,
173 recipe items, 1,568 issuance rows. It also has `paired_fg_id` set for 24 KT RM by equal
code. The fixture change was made in a scratch copy (`/tmp/kt-import`), not in the repo. The
plan decides whether the committed seed scope grows (`prisma/seed-data/README.md`).
