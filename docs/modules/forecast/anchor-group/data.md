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
        string name UK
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
| `RmAnchorGroup` (`rm_anchor_groups`) | One base material and its conversion. Example: KA-0.6MM, "lembar", 100 sheets per pack, 5000/14000 KG per sheet | `anchor_rm_id @unique` (BR1), FK `RawMaterial` `onDelete: Restrict`; `name @unique`; CHECK bounds below | `@@index([updated_at])` | planned |
| `RmAnchorMember` (`rm_anchor_members`) | One FG cut from the anchor, with its yield and demand mode | `fg_id @unique` (BR2), FK `FinishGood` `onDelete: Restrict`; FK group `onDelete: Cascade`; CHECK bounds below; CHECK usage fields all null for `ISSUANCE`, all set for `OUTLET_USAGE` (BR4) | `@@index([group_id])` | planned |

`RawMaterial.paired_fg_id` (implemented) links a member FG to its paired RM. No new link column.
BR7 (one role per RM) spans two tables and `paired_fg_id`, so the service enforces it under the
anchor lock ([flow.md](flow.md#locks)).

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

The largest usage product is 5 × 10¹⁴, inside `Decimal(18,2)`. Calculations use
`Prisma.Decimal` and do not round between steps. The read rounds sheets and packs to 2
decimals for display. It rounds the anchor need in stock unit to 2 decimals, the scale of
`RMNeedOverride.quantity` (`schema.prisma:1638`).

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `RmPlanningGroup` | `RmPlanningGroupSchema` in `packages/shared/src/forecast/rm/rm-planning.schema.ts` | `FFO`, `FP_IMPORT`, `FP_LOCAL`, **`TESTER`** (added) | planned |
| `RmAnchorDemandMode` (new) | `RM_ANCHOR_DEMAND_MODES` in `packages/shared/src/enums.ts` | `ISSUANCE`, `OUTLET_USAGE` | planned |

`bun run check:parity` fails when the two lists differ.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `RmAnchorGroup` | `id` → all; `anchor_rm_id` → all; `name` → all | No derived value is stored. Packs and stock-unit values are computed on read | 3NF |
| `RmAnchorMember` | `id` → all; `fg_id` → all | The paired RM comes from `RawMaterial.paired_fg_id`, not stored. Usage fields depend on `demand_mode` (CHECK) | 3NF |

## Delete strategy

| Model | Strategy | Reason |
|---|---|---|
| `RmAnchorGroup` | Hard delete; members cascade | Configuration only (README SOP D11). Saved overrides stay as plain RM overrides (BR13) |
| `RmAnchorMember` | Hard delete | Same |
| Anchor `RawMaterial`, member `FinishGood` | `Restrict` | Remove the group before a hard delete of its RM or FG. A soft delete hides the row from planning, as today |

## Data load (local trial, 2026-10-21)

`erp_v1` holds legacy tester data from a read-only extraction: 43 FG (24 tester, 1 absorb FG,
GOR/HOL), 75 RM, 173 recipe items, 1,568 issuance rows. The author also set `paired_fg_id` for
24 KT RM by equal code. The fixture change was made in a scratch copy (`/tmp/kt-import`), not in
the repo. The plan decides whether the committed seed scope grows (`prisma/seed-data/README.md`).
