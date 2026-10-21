# Forecast — Anchor groups — Flow

Anchor groups act only in `FG_BOM` mode. In `RM_ENGINE` mode the read ignores them (README AC8).

## Demand calculation (read)

```mermaid
flowchart TD
    A[Member FG] -->|ISSUANCE| B[FG forecast gross per month]
    A -->|OUTLET_USAGE| C[bundles x pcs per bundle x outlets x weeks]
    B --> D[Allocate opening FG stock - loadBomProjection]
    C --> D
    D --> E[Member paired RM need per month - recipe line]
    E -->|member override wins per month| E2[Member effective need]
    E2 --> M[Recommendation of member RM]
    E2 --> F[Allocate member RM stock + open PO in month order - allocateStock]
    F --> G[Anchor sheets = member net need / yield]
    G --> H[Anchor need = sheets x stock_per_anchor_unit]
    I[Non-member FG recipes using the anchor RM] --> H
    H -->|anchor override wins per month| H2[Anchor effective need]
    H2 --> J[calculatePlanning: need + safety - stock - open PO]
```

- Step D and the recipe step reuse `loadBomProjection` and `convertFgAllocation`
  (`forecast/recipe/recipe-bom.shared.ts`, `recipe-bom.utils.ts`). Step C replaces the gross
  forecast of an `OUTLET_USAGE` member before allocation.
- Step F uses the member RM stock and open PO of the same read (`calculatePlanning` inputs). The
  open PO total covers the `open_po_months` of `TESTER`.
- Safety: member RM safety ÷ yield × `stock_per_anchor_unit`, plus non-member safety.
- Display values on read: sheets, packs (`sheets ÷ units_per_pack`), paired FG stock, coverage
  (`stock in anchor units ÷ mean monthly anchor sheets`; empty when the mean is 0). A member row
  shows its FG opening stock. The anchor row shows Σ member FG stock ÷ yield, in sheets.
- Example (KA-0.6MM, user note 2026-01-20): KTL 30 × 150 × 25 × 5 = 562,500 pcs per month →
  2,197.27 sheets → 21.97 packs → 784.74 KG.

## Scope and grouping

The scope SQL (`rm-planning.scope.shared.ts`) gets one role CTE: `ANCHOR` for `anchor_rm_id`,
`MEMBER` for the RM whose `paired_fg_id` is a member FG. Then:
- `group = TESTER` when the role is set, else `preferred_group` (BR11).
- Active-mode eligibility: the RM is in a recipe of an ACTIVE FG, **or** it is an anchor with
  at least one ACTIVE member FG (README AC6).
- The same base CTE feeds count, pagination, sort, report, and detail, so all of them agree.

## Override

- The existing routes `PUT /planning/override` and `DELETE /planning/override/:rm_slug` stay.
  The quantity is in the RM stock unit (KG for KA, PCS for KT), as today.
- An override writes only its own RM (BR10). No cascade, so no partial write and no drift after
  a yield edit.
- When an anchor override exists, the anchor row shows the badge "Anchor di-override". The
  member changes then do not reach the anchor need until the PIC resets it.

## Locks

One transaction-scoped advisory lock with a fixed key protects BR6, BR7, and BR14:

| Writer | Lock | Then |
|---|---|---|
| Group create, update, delete | `pg_advisory_xact_lock` (exclusive) | Lock member FG rows `FOR UPDATE` in id order. Check BR1, BR2, BR6, BR7. Write. Map P2002 to 409 |
| Recipe save (`recipe.service.ts:175`) | `pg_advisory_xact_lock_shared` before the FG `FOR UPDATE` | If the FG is a member: check BR6 on the new items |
| Recipe import apply (`bulk.upsert.ts:55`) | Same shared lock, before the FG lock | Same check per FG group, at apply time, not only at preview |
| Recipe delete (`recipe.service.ts:233`) | Same shared lock | 409 when the FG is a member |
| RM update of `paired_fg_id` (`rm-write.shared.ts:101`) | Same shared lock | 409 when the old or new FG is a member (BR14) |

Writers in shared mode run in parallel with each other. A group save waits for them and blocks
them. Every check runs after the lock (BR12).

## Configuration save

1. Validate the body with the shared schema (strict, bounds, 1–200 unique members).
2. In one transaction, under the exclusive lock: resolve the anchor RM and member FG (404 when
   deleted). Check that each member FG has a paired RM, and BR6 and BR7. Write the group and
   replace its members.
3. The controller writes the activity log.

## Preview

`GET /anchor-groups/:id/preview?month&year` reads the saved group for one month in `FG_BOM`
mode. It returns per member the FG net demand, the paired RM net need, and the sheets, and for
the anchor the sheets, packs, and stock unit. It ignores overrides and writes nothing.

## One-off script

`apps/api/scripts/anchor-group-backfill.ts` (planned), run by hand per deployment. Default is a
dry run that prints its changes.
1. Set `paired_fg_id` where `UPPER(TRIM(fg.code)) = UPPER(TRIM(rm.barcode))` and both are free.
   Print the unmatched rows.
2. With `--strip-anchor <rm barcode>`: list the recipe lines of that RM in the FG that the
   matched pairs name. Delete them only with `--apply`.
