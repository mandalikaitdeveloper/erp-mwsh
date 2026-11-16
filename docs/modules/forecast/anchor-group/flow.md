# Forecast — Anchor groups — Flow

> Item master (2026-11): an anchor member is an RM item. A dual-role member reads its one balance in `item_stocks`; the `paired_fg_id` link is gone ([item master](../../inventory/item-master/README.md), IM13). Text below that names `paired_fg`, `fg_stocks`, or `rm_stocks` describes the state before the release.

Anchor groups act on the Recommendation read in both modes. The RM of a valid group always use
the FG forecast path below, as in legacy (README BR7). Other RM keep their mode: `FG_BOM` or the
saved RM engine forecast in `RM_ENGINE`. The RM engine run and the RM history read recipes as
today (README AC8).

## Demand calculation (read)

```mermaid
flowchart TD
    A[Member FG of member RM via paired_fg_id] --> B[FG forecast gross per month - engine or manual]
    B --> E[Member RM need = gross forecast x recipe line - no FG stock allocation]
    E -->|member override wins per month| E2[Member effective need + safety]
    E2 --> M[Base recommendation of member RM = need + safety - member stock - open PO - Di QC - Prodev adjustment, min 0]
    M --> M2[Final recommendation = ROUNDUP Base / yield x yield, then round up to 2 decimals - member only]
    E2 --> F[Member stock = paired FG stock x recipe multiplier, RM stock not counted; with open PO cover horizon need, then safety - allocateStock]
    F --> G[Anchor sheets = uncovered need / yield; safety sheets = uncovered safety / yield]
    G --> H[Anchor need = sheets x stock_per_anchor_unit]
    I[Recipe lines of the anchor RM in FG that are not members] --> H
    H -->|anchor override wins per month| H2[Anchor effective need]
    H2 --> J[calculatePlanning: need + safety - stock - open PO]
```

- Step E: `loadBomProjection` gains an option to return the gross forecast (no FG stock
  allocation) for the member FG ids; non-member FG keep the net forecast. Then
  `convertFgAllocation`. The paired FG stock becomes the member stock
  (README BR8), so it counts once. Non-member FG keep the net path.
- Member safety: README BR14 (group `safety_percentage`, default 25).
- The source for the anchor RM skips the recipe anchor line of every member FG (BR9). The recipe
  rows do not change. A member FG recipe holds no other line (README BR5b), so no old base
  material of a member FG is counted beside the group need.
- The member horizon in the cover order and in the member safety is
  `min(member effective horizon, anchor effective horizon)`. The anchor sums its need and safety over
  its own horizon, so a longer member horizon does not inflate the anchor.
- Step F uses the member stock (paired FG stock only) and the total outstanding open PO of the member RM, the same
  value that its recommendation subtracts (`fetchOpenPoQuantityMap`,
  `rm-forecast.read.shared.ts:52`). They cover the months of the member effective horizon first,
  then the member safety, then the later months (README BR8, AC6a).
- A member RM is used only by its paired FG (README BR5), so the member need has one source and
  the anchor need of that FG has one path.
- Every computed value passes the BOM magnitude guard (BR12).
- Step M2 (README BR19): the member Final rounds the Base up to whole anchor units, multiplies them by the yield, and rounds the result up to 2 decimals. It runs after the cover order, so it does not change step G. The anchor need (steps G–J) is unchanged. implemented ([plan](../../../plans/2026-11-13-tester-recommendation-rounding.md))
- Display values on read: sheets, packs (`sheets ÷ units_per_pack`), paired FG stock, coverage.
  Anchor coverage = anchor stock ÷ mean effective anchor need, both in the stock unit, over the
  anchor effective horizon. The effective need holds the non-member need and any anchor override.
  It is empty when the mean is 0. Months show 2 decimals. Totals of sheets, packs, and the
  stock-unit need (Total Need, recommendation) sum the unrounded months and round once to 2 decimals.
  Member coverage uses the member's own effective horizon; the anchor cap applies to the cover order only. A member row shows its FG opening stock (pcs). The anchor row shows Σ (member FG stock × recipe multiplier of the
  member RM line) ÷ yield, in sheets (README AC9).
- Example (KA-0.6MM, user note 2026-01-20): the PIC enters the KTL FG forecast 30 × 150 × 25 × 5
  = 562,500 pcs per month by hand. With no FG or RM stock: 2,197.27 sheets → 21.97 packs →
  784.74 KG.

## Detail read

`GET /forecast/rm/:rm_slug` uses the group projection for a group RM in both modes. In
`RM_ENGINE` it does not require an RM run for that RM (README AC6b). The engine history block of
the detail stays as today.

## Scope, grouping, and list order

The scope SQL (`rm-planning.scope.shared.ts`) joins `rm_anchor_group_items`. Then:
- `group = TESTER` when the RM has an item, else `preferred_group` (BR11).
- The existing filters stay: `is_others = false` and not deleted. Where the recipe filter applies
  (active mode, or any `group` filter; `rm-planning.scope.shared.ts:144`), it keeps an RM with a
  recipe line in an ACTIVE or FAVOURITE FG, **or** the anchor of a valid group with one ACTIVE or
  FAVOURITE member FG
  (README BR11, AC6).
- Only valid groups join (README BR6a). The read computes validity once per request for all
  groups, in one batched query.
- The `TESTER` list is flat, one row per RM, with group name and role columns. The order is
  role (anchor first), group name, barcode, id: every anchor comes first (README BR15). A sort the
  user picks applies inside each role block, so the anchors stay on top. Search matches the RM
  and the group name. Count, pagination, sort, report, and export use the same base query.

## Override

- The routes `PUT /planning/override` and `DELETE /planning/override/:rm_slug` stay unchanged.
  The quantity is in the RM stock unit (KG for KA, PCS for KT).
- An override writes only its own RM (BR10). No cascade.
- An anchor with an override shows "Anchor di-override". Member changes do not reach the anchor
  need until the PIC resets that override.

## Configuration save

1. Validate the body with the shared schema (strict, bounds, one anchor, 1–200 unique members).
2. In one transaction: lock the item RM rows `FOR SHARE` in id order. Check BR5, BR5b, and BR6
   (409).
   Write the group and replace its items. Map P2002 on `rm_id` or the anchor index to 409 (BR1,
   BR2).
3. The controller writes the activity log.

BR5, BR5b, and BR6 can break after save: a recipe edit or an eligibility change. The
group then becomes inactive on read (README BR6a). Its RM fall back to today's path, so no need
is lost or counted twice. The settings list and the group detail show the status and the
reasons. No lock on other writers is needed.

A soft delete of an RM deletes its group item (README BR18). `softDelete` locks the RM row
`FOR UPDATE`, writes `deleted_at`, and deletes the item, in one transaction. The group save holds
the same RM row `FOR SHARE`, so the two writers serialize on that row. Save first: the delete
removes the new item. Delete first: the save reads `deleted_at` and returns 404. The group stays
valid for its other RM. A group that lost its anchor item or its last member item is invalid on
read until the planner completes it.

## Preview

`GET /anchor-groups/:id/preview?month&year` reads the saved group for one month, in either mode.
It returns per member the FG demand (the gross forecast, field `fg_net_demand`; README BR7), the
member RM uncovered need, and the sheets. For the
anchor it returns sheets, packs, and the stock unit. It ignores overrides and writes nothing.

## One-off script

`apps/api/scripts/backfill-paired-rm.ts` , run by hand per deployment. Default is a dry
run that prints its changes. It sets `paired_fg_id` where
`UPPER(TRIM(fg.code)) = UPPER(TRIM(rm.barcode))` matches exactly one FG and one RM, both are
not deleted, the RM is regular, both sides are free, and the RM has no group item. It prints the
unmatched and the ambiguous rows. It writes only with `--apply`, in one transaction that
rechecks each pair (`paired_fg_id IS NULL` in the update `where`).
