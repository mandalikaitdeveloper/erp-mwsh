# Forecast — Anchor groups — Flow

Anchor groups act only on the Recommendation read in `FG_BOM` mode. `RM_ENGINE` mode, the RM
engine run, and the RM history read recipes as today (README AC8).

## Demand calculation (read, `FG_BOM`)

```mermaid
flowchart TD
    A[Member FG of member RM via paired_fg_id] -->|ISSUANCE| B[FG forecast gross per month]
    A -->|OUTLET_USAGE| C[bundles x pcs per bundle x outlets x weeks]
    B --> D[Allocate opening FG stock - loadBomProjection]
    C --> D
    D --> E[Member RM need = recipe line of the member RM - convertFgAllocation]
    E -->|member override wins per month| E2[Member effective need + safety]
    E2 --> M[Recommendation of member RM - calculatePlanning]
    E2 --> F[Member RM stock + open PO cover need in month order, then safety - allocateStock]
    F --> G[Anchor sheets = uncovered need / yield; safety sheets = uncovered safety / yield]
    G --> H[Anchor need = sheets x stock_per_anchor_unit]
    I[Recipe lines of the anchor RM in FG that are not members] --> H
    H -->|anchor override wins per month| H2[Anchor effective need]
    H2 --> J[calculatePlanning: need + safety - stock - open PO]
```

- Step E reuses `loadBomProjection` and `convertFgAllocation` (`recipe-bom.shared.ts`,
  `recipe-bom.utils.ts`). Step C replaces the gross FG forecast before allocation.
- The source for the anchor RM skips the recipe anchor line of every member FG (BR9). The recipe
  rows do not change.
- Step F uses the member RM stock and open PO of the same read. The open PO total covers the
  `open_po_months` of `TESTER`.
- Every computed value passes the BOM magnitude guard (BR12).
- Display values on read: sheets, packs (`sheets ÷ units_per_pack`), paired FG stock, coverage
  (`anchor stock in sheets ÷ mean monthly anchor sheets`; empty when the mean is 0). A member row
  shows its FG opening stock. The anchor row shows Σ (member FG stock × recipe multiplier of the
  member RM line) ÷ yield, in sheets (README AC9).
- Example (KA-0.6MM, user note 2026-01-20): KTL 30 × 150 × 25 × 5 = 562,500 pcs per month →
  2,197.27 sheets → 21.97 packs → 784.74 KG.

## Scope, grouping, and list order

The scope SQL (`rm-planning.scope.shared.ts`) joins `rm_anchor_group_items`. Then:
- `group = TESTER` when the RM has an item, else `preferred_group` (BR11).
- The existing filters stay: `is_others = false`, not deleted, and in active mode a recipe line
  in an ACTIVE FG. Anchor and member RM pass them because recipes keep their lines.
- The `TESTER` list is flat, one row per RM, with group name and role columns. The default order
  is group name, role (anchor first), barcode, id. Search matches the RM and the group name.
  Count, pagination, sort, report, and export use the same base query.

## Override

- The routes `PUT /planning/override` and `DELETE /planning/override/:rm_slug` stay unchanged.
  The quantity is in the RM stock unit (KG for KA, PCS for KT).
- An override writes only its own RM (BR10). No cascade.
- An anchor with an override shows "Anchor di-override". Member changes do not reach the anchor
  need until the PIC resets that override.

## Configuration save

1. Validate the body with the shared schema (strict, bounds, one anchor, 1–200 unique members).
2. In one transaction: lock the item RM rows `FOR SHARE` in id order. Check BR5 and BR6 (409).
   Write the group and replace its items. Map P2002 on `rm_id` or the anchor index to 409 (BR1,
   BR2).
3. The controller writes the activity log.

BR5 and BR6 can break after save, for example by an eligibility change or a soft delete. The
read then shows the badge and keeps today's scope (README BR6). No lock on other writers is
needed.

## Preview

`GET /anchor-groups/:id/preview?month&year` reads the saved group for one month in `FG_BOM`
mode. It returns per member the FG net demand, the member RM uncovered need, and the sheets.
For the anchor it returns sheets, packs, and the stock unit. It ignores overrides and writes
nothing. In `RM_ENGINE` mode it returns 409 "Preview hanya untuk mode FG aktif".

## One-off script

`apps/api/scripts/backfill-paired-rm.ts` (planned), run by hand per deployment. Default is a dry
run that prints its changes. It sets `paired_fg_id` where
`UPPER(TRIM(fg.code)) = UPPER(TRIM(rm.barcode))`, both sides are free, and the RM has no group
item. It prints the unmatched rows. It writes only with `--apply`, in one transaction.
