# Forecast — Anchor groups — Flow

## Demand calculation (read)

```mermaid
flowchart TD
    A[Member FG] -->|ISSUANCE| B[FG forecast gross per month]
    A -->|OUTLET_USAGE| C[bundles x pcs per bundle x outlets x weeks]
    B --> D[Allocate opening FG stock - loadBomProjection]
    C --> D
    D --> E[Member net demand pcs]
    E -->|override on member RM / recipe qty| E2[Member effective demand pcs]
    E2 --> F[Member paired RM need = pcs x recipe qty]
    E2 --> G[Anchor sheets += pcs / yield]
    G --> H[Anchor need in stock unit = sheets x stock_per_anchor_unit]
    I[Non-member FG recipes using the anchor RM] --> H
    H --> J[calculatePlanning: need + safety - stock - open PO]
    F --> J
```

- Steps D and the recipe step reuse `loadBomProjection` and `convertFgAllocation`
  (`forecast/recipe/recipe-bom.shared.ts`, `recipe-bom.utils.ts`). Step C replaces the gross
  forecast of an `OUTLET_USAGE` member before allocation.
- Safety follows the same path: member FG safety (pcs) ÷ yield × `stock_per_anchor_unit`.
- Display values are computed on read: sheets, packs (`sheets ÷ units_per_pack`), paired FG
  stock, and coverage (`stock in sheets ÷ average monthly sheets`). For a member row the paired FG
  stock is the FG opening stock. For the anchor row it is Σ member FG stock ÷ yield, in sheets.
- Example (KA-0.6MM, user note 2026-01-20): KTL 30 × 150 × 25 × 5 = 562,500 pcs per month →
  2,197.27 sheets → 21.97 packs → 784.74 KG.

## Override

```mermaid
sequenceDiagram
    participant PIC
    participant API as anchor-group service
    participant DB
    PIC->>API: PUT /planning/override (anchor RM, month, sheets in stock unit)
    API->>DB: BEGIN; lock RM periods (FINALIZED → 409)
    API->>API: share_i = member sheets_i / Σ sheets (0 → 409)
    API->>DB: upsert member RM override = share_i x total sheets x yield_i x recipe qty
    API->>DB: upsert anchor override; COMMIT
    PIC->>API: PUT /planning/override (member RM)
    API->>DB: upsert member override; delete anchor override of that month
```

- Rules: README BR9–BR12. The existing override routes stay. The service routes the call
  when the RM is an anchor or a member. A plain RM keeps today's behavior.
- The quantity in the request is in the RM stock unit (KG for KA, PCS for KT), as today.

## Configuration save

1. Validate the body with the shared schema (strict).
2. In one transaction: check that the anchor RM and every member FG exist and are not deleted.
   Check that every member FG has a paired RM, and that no member recipe holds the anchor RM
   (BR6, 409). Then write the group and replace its members.
3. Map P2002 to 409 (BR1, BR2).
4. The controller writes the activity log.

## Planning group

`resolvePlanningGroup` gets a first step: an RM that is an anchor or a member paired RM →
`TESTER`. Otherwise it uses the supplier rule as today (BR8).

## Backfill script

`apps/api/scripts/backfill-paired-rm.ts` (planned) runs once per deployment. It is manual,
with `--dry-run` as the default. It sets `paired_fg_id` where `UPPER(TRIM(fg.code)) =
UPPER(TRIM(rm.barcode))` and both columns are free. It prints the unmatched rows. It writes
nothing without `--apply`.
