> History note (S12b, 2026-12-18): this file uses terms of the old FG and RM masters ("Daftar Produk", "Daftar RM", RM barcode, FG code, paired RM). S12 removes those masters. Read each hit of these terms as history. Items replace them (`docs/modules/item/`).

# Forecast — Anchor groups

Status: implemented ([plan](../../../plans/2026-10-21-rm-anchor-group.md))
Removed on items (item slice S3b-1, 2026-12-09, [rm-items BR12](../rm-items/README.md)): the routes, the Settings section, and every read are gone; the tables `rm_anchor_groups` and `rm_anchor_group_items` stay untouched until S12, and the legacy group map of Purchase, Prodev, and Discontinue still reads them for old RM (BR21).
Owner modules: backend `apps/api/src/modules/application/forecast/rm/anchor-group/`, contract `packages/shared/src/forecast/rm/anchor-group.schema.ts`, frontend `apps/web/src/features/forecast/settings/` (settings section) and `apps/web/src/features/forecast/rm/` (Recommendation tab)
Base path: `/api/app/forecast/rm/anchor-groups`
Files: [data](data.md) · [flow](flow.md) · [api](api.md) · [ui](ui.md)

## Purpose

Some RM are planned from a shared base material, the **anchor RM**. Kertas Tester is the first case.
Tester papers (KTP, KTL, KTB) are cut from Kertas Absorb sheets (KA-0.6MM, KA-0.4MM). The anchor
group holds the yield per sheet and the unit conversion. These values are
now hard-coded in barcodes and recipe tricks. The PIC plans the tester papers and the absorb
paper in one Recommendation tab, from data that an admin can change.

## Codebase findings

- Exists: the 1:1 FG→RM link `RawMaterial.paired_fg_id` (unique, `onDelete: SetNull`) (`apps/api/prisma/schema.prisma:804`). Its only writer is RM create (`inventory/shared/rm-write.shared.ts:117`), called by the FG Builder (`inventory/fg/builder/builder.service.ts:98-176`). The RM request schema has no `paired_fg_id` (`packages/shared/src/inventory/rm/rm.schema.ts:42`); RM update does not write it (`inventory/rm/rm.service.ts:208`).
- Exists: in FG-active mode (`FG_BOM`), Recommendation derives RM demand from the FG forecast. It allocates opening FG stock first, then applies the recipe (`forecast/recipe/recipe-bom.shared.ts:28`, `forecast/rm/internal/rm-planning.source.shared.ts:36`). FG tester stock already lowers RM demand once. The legacy gross/net swap is not needed.
- Exists: the other mode, `RM_ENGINE`, reads the saved RM forecast (`forecast/rm/internal/rm-forecast.read.shared.ts:205,361`). The engine run and the history view read recipe lines through `fetchBomSalesMap` (`rm-forecast.run.shared.ts:612`, `rm-forecast.read.shared.ts:281`). So recipes keep the anchor lines; this feature does not edit recipes.
- Reuse: `allocateStock` (`forecast/internal/forecast.stock-allocation.utils.ts:22`), `calculatePlanning` with per-month overrides (`forecast/rm/internal/rm-planning.utils.ts:21`, `RMNeedOverride` `schema.prisma:1633`), the overflow guard `MAX_BOM_MAGNITUDE` (`forecast/recipe/recipe-bom.utils.ts:22`), and the FINALIZED lock `lockForecastStatus` (`rm-planning.mutation.shared.ts:58`).
- Exists: the planning groups `FFO | FP_IMPORT | FP_LOCAL`. The scope SQL computes `preferred_group`, excludes `is_others` RM, and in active mode keeps only RM in a recipe of an ACTIVE or FAVOURITE FG (`forecast/rm/internal/rm-planning.scope.shared.ts:28-38,111,132,143-145`; FAVOURITE since [`2026-11-05-favourite-rm-planning`](../../../plans/2026-11-05-favourite-rm-planning.md)). One settings row per group (`RmRecommendationSetting` `schema.prisma:512`).
- Affected: RM eligibility can change to Others (`inventory/rm/rm.service.ts:250`). The Forecast Settings route guard is `forecast:read` (`apps/web/src/app/(application)/forecast/settings.tsx:11`).
- Exists: the hard-coded exclusion `EXCLUDED_FORECAST_RM_BARCODES` (`rm-planning.scope.shared.ts:44`). This feature adds no barcode list.
- Not found: any tester, absorb, yield, or unit-conversion logic in `apps/api/src` or `apps/web/src`.
- Legacy (`mandalika-api-v2`, read only): the tester scope is barcode prefixes `KTL-/KTP-/KTB-/KA-` (`shared/material-type-scope.ts:8`). The sheet→KG factors are literals (`recomendation-v2.service.ts:671-680`). The KA→KT override cascade copies the KA quantity in sheets into KT rows in pcs (`:1202-1300`). That is a unit error.
- Context, not evidence (author read-only probe of legacy production, 2026-10-21; the queries need production credentials and are not committed): 25 active KT RM in PCS; 24 have an FG with the same code. 2 KA RM in KG. Tester recipes hold KA at 1 ÷ pcs per sheet (KTP 1/232, KTL 1/256, KTB 1/144, KTP-PEL 1/580). RM stock of every KT/KA is 0 in 2026-10.
- Legacy need source (read only): the legacy ERP has no RM engine. KA need is always Σ FG `final_forecast` × recipe qty (`recomendation-v2.service.ts:295-313`, `recommendation-stock.ts:74-83`).
- Recommendation: an anchor group owns the yield and the conversion (user answer A). The RM of a valid group always use the FG forecast path, in both modes, as in legacy (user answer 1b, 2026-10-21). The anchor need of a member FG comes from the member RM net need, not from the recipe anchor line. Overrides flow one way, from member to anchor. Reuse the primitives above.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Planning admin | Create, edit, delete anchor groups | `forecast:rm:anchor-groups` (new) | all | implemented |
| Forecast user | Open the settings section, read groups, preview | `forecast:read` (route guard); the API also accepts `forecast:rm:read` | all | implemented |
| PIC Recommendation | Plan the `TESTER` tab | `forecast:rm:read` | all | implemented |
| PIC Recommendation | Override need of an anchor or member RM | `forecast:rm:adjust` | all | implemented |

A system position passes every permission check. Do not use it to show a 403 or a hidden
control.

## Scope

In scope:
- Anchor group CRUD in Forecast Settings: anchor RM, unit labels, conversion, members with yield.
- Anchor RM need from members, in sheets and in the RM stock unit, in both modes (`FG_BOM` and `RM_ENGINE`). Safety follows the same path.
- Planning group `TESTER` with its own horizon and open-PO months, in both modes.
- Extra Recommendation fields: group, role, sheets, packs, paired FG stock, coverage in months.
- Member Final Rekomendasi: whole anchor units × yield, rounded up to 2 decimals (BR19). implemented ([plan](../../../plans/2026-11-13-tester-recommendation-rounding.md))
- A one-off script to backfill `paired_fg_id` by equal code. Dry run by default.

Out of scope:
- The RM forecast run. It reads recipes as today. Its output for a grouped RM is not used by Recommendation.
- A new demand source. Member demand is the FG forecast (engine or manual `forecast:adjust`). The outlet usage formula of the user note is entered as a manual FG forecast (user answer A, 2026-10-21).
- Recipe changes. Recipes keep their anchor lines (KA in tester recipes).
- FG `KA-0.4MM` "Kertas Absorb" as a product. It stays a normal FG.
- A free-text formula engine. The formula shape is fixed; every number is data.
- An override cascade from the anchor to its members (user decision 2026-10-21, BR10).
- An endpoint to change `paired_fg_id`. Anchor groups in more than one level.
- Enforcement of the minimum order (20 packs per type). It is shown as text only.
- Rounding of the anchor need to whole sheets or packs. The anchor need stays fractional (BR19, user decision 2026-11-13).

## Business rules

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| BR1 | A group save has exactly one anchor RM and 1–200 member RM. At most 200 groups exist. A stored group can later lose an item (BR18). | DB partial unique + shared schema | implemented |
| BR2 | An RM has at most one role in all groups: anchor or member. | DB unique on `rm_id` | implemented |
| BR3 | Numbers are in bounds: see data.md → Precision and bounds. | shared schema + DB CHECK | implemented |
| BR4 | A member item has a yield. An anchor item has none. | shared schema + DB CHECK | implemented |
| BR5 | A member RM has a `paired_fg_id`, its FG recipe has a line of that RM, and no other FG recipe uses that RM. The yield is member RM units per one anchor unit (for example 232 pcs per sheet). | service on save; validity on read | implemented |
| BR5b | A member FG recipe holds only the paired RM line and, optionally, lines of the group anchor RM. A change of the anchor RM therefore needs a recipe edit first (old anchor → new anchor). | service on save; validity on read | implemented |
| BR6 | Group save needs every RM regular (`is_others = false`) and not deleted, and every member FG not deleted. | service | implemented |
| BR6a | A group is valid on read only when it has an anchor item and one member item or more (BR18), and BR5, BR5b, and BR6 hold for every item. An invalid group is inactive: its RM follow today's path (supplier group, every recipe line counted). The settings list shows "Tidak valid" with the reasons. | service + read | implemented |
| BR7 | The RM of a valid group use the FG forecast path in both modes. A member uses the **gross** FG forecast of its paired FG × the recipe line of the member RM (no FG stock allocation in the BOM path), as in legacy. Saved RM engine forecasts of these RM are not read. User decision 2026-10-21 20:44 WIB. | service | implemented |
| BR8 | **Member stock** = paired FG stock × recipe multiplier of the member line. The member RM stock is not counted. The local producer cuts the KA sheets, and the cut pieces arrive directly as FG stock (user decision 2026-10-22). This replaces the 2026-10-21 rule "RM stock plus FG stock". It is shown in the Stok RM column and counts once in the recommendation. Implemented ([handover to FG](../../qc/handover-to-fg/README.md) BR11): the member RM still in QC of kind FG ("Di QC") joins member stock and open PO in the cover order. Member stock and open PO (total outstanding, no period filter) cover, in order: the months of the member effective horizon, the member safety, then the later months. Anchor sheets = uncovered need ÷ yield; anchor safety sheets = uncovered safety ÷ yield. **Member coverage** = member stock ÷ mean member effective need over the horizon; empty when that mean is 0. | service | implemented |
| BR9 | The anchor need = anchor sheets × `stock_per_anchor_unit` + the recipe need of FG that are not members (FG forecast path). The recipe anchor line of a member FG is not counted. **Anchor stock** = anchor RM stock only; the member FG stock reached the anchor through the uncovered member need, so it is not added again. The paired FG stock in sheets is display only. | service | implemented |
| BR14 | **Member safety** (FG pcs) = round(mean gross FG forecast over the TESTER effective horizon × group `safety_percentage` ÷ 100), then converted by the recipe line like any FG amount (round input, × quantity × size, floor per line). `safety_percentage` is a group field, default 25. The member outlet safety stays 0 (tester FG have no outlet safety). Anchor safety follows BR8. Non-member FG keep their BOM safety and outlet safety. | service | implemented |
| BR15 | The `TESTER` list shows every anchor row first (ordered by group name), then the member rows ordered by group name and barcode, as in legacy (`recomendation-v2.service.ts:355`). | scope SQL | implemented |
| BR16 | The planner enters the conversion as written on the paper note: `reference_packs` packs = `reference_stock_quantity` in the anchor RM stock unit (for example 140 pack = 5000 KG), and `units_per_pack` sheets per pack. The server derives `stock_per_anchor_unit` = `reference_stock_quantity` ÷ (`reference_packs` × `units_per_pack`), rounded half-up to 9 decimals (the column scale), then validates it against its own bounds (> 0, ≤ 1,000,000); out of bounds after rounding → 422 on `reference_stock_quantity`, nothing stored. The client never sends it. User decision 2026-10-21 23:03 WIB. | service | implemented |
| BR17 | `minimum_order_packs` (optional, `null` clears it) is the minimum purchase per type in packs ("minim 20 pack per tipe"). The `TESTER` tab shows it on the anchor row in packs and in the stock unit (packs × `units_per_pack` × `stock_per_anchor_unit`). It is information only: it never changes the recommendation, and it never changes the supplier `min_buy` (the purchasing MOQ). | service + UI | implemented |
| BR10 | Overrides flow one way. A member override changes the member need and so the anchor need. An anchor override replaces the anchor need only. User decision, 2026-10-21. | service | implemented |
| BR11 | In a valid group, the anchor and every member RM belong to planning group `TESTER`, which wins over the supplier group. The anchor is eligible when one member FG is ACTIVE or FAVOURITE, also without an anchor recipe line, in both modes and with or without a group filter. | scope SQL | implemented |
| BR12 | Every converted value passes the BOM magnitude guard. Overflow returns 400. | service | implemented |
| BR13 | A group change applies to the next read. Saved overrides and Work Orders keep their values. | service | implemented |
| BR19 | **Member Final Rekomendasi** = ROUNDUP(Base ÷ yield) × yield, in member RM units, rounded up to 2 decimals (the Work Order scale; a yield has up to 6 decimals, CODE be r1 F1). **Base** is the member recommendation of BR8 and BR14 (need + safety − member stock − open PO − Di QC − Prodev adjustment, never below 0). Base 0 gives Final 0. The server computes both values with Decimal; the member `recommendation_quantity` carries Final, so the Work Order proposal, the bulk approve, the report, and the CSV use Final. Final passes the BOM magnitude guard (BR12). The anchor row, its need, and every RM outside a valid group do not change: the anchor need keeps the uncovered member need ÷ yield, unrounded (BR8, BR9). User decision 2026-11-13. | service | implemented ([plan](../../../plans/2026-11-13-tester-recommendation-rounding.md)) |
| BR18 | A soft delete of an RM deletes its group item in the same transaction (`inventory/rm` `softDelete`). The group row stays. A group without an anchor item, or without a member item, is invalid on read with the reason "Grup belum punya RM anchor" or "Grup belum punya anggota", until the planner completes it in the form. An RM restore does not bring the item back; the activity log of the soft delete keeps the group name, the role, and the yield. User decision 2026-11-10. | service + read | implemented |

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given KA-0.6MM with KTL yield 256 and `stock_per_anchor_unit` 5000/14000 KG. When the uncovered KTL need is 562,500 pcs in a month. Then the anchor need is 2,197.27 sheets, 21.97 packs, and 784.74 KG. | service test |
| AC13 | Given the form values 140 pack = 5000 KG and 100 sheets per pack. Then the saved `stock_per_anchor_unit` is 0.357142857 and the detail shows "1 lembar = 0,3571 KG". Given `minimum_order_packs` 20. Then the read returns 20 pack and 714,29 KG (no Recommendation column since 2026-11-12, user decision), the recommendation and the supplier `min_buy` are unchanged, and saving `null` clears it. Given 0.0001 KG for 100,000 packs of 100,000 sheets. Then 422 and nothing stored. | service + UI test |
| AC14 | Given a group saved before addendum A2 with `stock_per_anchor_unit` 0.357142857 and 100 sheets per pack. After the migration, the read returns the same numbers as before, and opening and saving the group without changes keeps 0.357142857. | migration + service test |
| AC2 | Given a manual FG forecast of 562,500 pcs for a KTL member, FG stock 62,500, RM stock 0. Then the member Stok RM is 62,500, the month need is 562,500, the uncovered need is 500,000 pcs, and the anchor need is 1,953.13 sheets. | service test |
| AC3 | Given safety 0 and member FG stock larger than the horizon demand. Then the member recommendation and the anchor need are 0 for that horizon, and the member Stok RM equals the FG stock. | service test |
| AC4 | Given member need 232, safety 232, member stock 464 pcs, yield 232. Then the member recommendation is 0, and the anchor need and safety are 0. Given horizon 1, need 232 in M1 and M2, safety 232, stock 464. Then the anchor gets 0 sheets in M1, 0 safety sheets, and 1 sheet in M2. | service test |
| AC4a | Given group `safety_percentage` 25, horizon 4, member gross FG forecast 23,750 per month. Then the FG safety is round(5,937.5) = 5,938 pcs; with recipe multiplier 1 the member safety is 5,938 (legacy KTB-GOR value), with multiplier 2 it is 11,876, with multiplier 0.5 it is floor(2,969) = 2,969. | service test |
| AC4e | Given group `safety_percentage` 25 and a positive outlet safety of 1,000 for the member FG. Then the member outlet safety is 0, the member safety is the group value only, and the anchor safety does not grow; a non-member FG keeps its outlet safety. Both modes. | service test |
| AC4c | Given member RM stock 100 and paired FG stock 150 (multiplier 1). Then the member stock is 150: the RM stock is ignored. With multiplier 2 and FG stock 50, the member stock is 100. Given anchor RM stock 10 sheets. Then the anchor stock is 10 sheets and the member FG stock is not added to it. | service test |
| AC4d | Given paired FG stock 47,500, horizon 4, effective need 23,750 per month. Then the member coverage is 2 months; with need 0 it is empty. | service test |
| AC4b | Given member RM stock 0, paired FG stock 14,373, four months of 23,750, safety 5,938. Then the member stock is 14,373 and the recommendation is 95,000 + 5,938 − 14,373 = 86,565. | service test |
| AC5 | Given a member RM without `paired_fg_id`, a member FG recipe without the paired RM line, a member RM in another FG recipe, an Others RM, or an RM already in a group. When the group is saved. Then 409 and nothing is stored. Given a member FG recipe with a line of another RM (for example the old anchor after a switch A→B). Then 409. Given a deleted RM. Then 404. | route tests |
| AC5a | Given a saved group whose member recipe loses the paired RM line. Then the group is inactive: the anchor need equals the plain recipe result, and the settings list shows "Tidak valid". | service test |
| AC6 | Given a new anchor RM with no recipe line and one ACTIVE or FAVOURITE member FG, in `FG_BOM` and in `RM_ENGINE`. Then it is listed in the `TESTER` tab, counted, found by search, sorted, reported, and exported with its member need. | route test |
| AC6a | Given member need 232, yield 232, no stock, and an open PO of 232 pcs due after the horizon. Then the member recommendation and the anchor need are both 0. | service test |
| AC6b | Given `RM_ENGINE` and no RM run for the period. Then the detail of a group RM returns 200 with the group projection; the detail of an RM outside a group returns 404 as today. | route test |
| AC7 | Given member need 500 pcs with yield 250 (anchor 2 sheets). When the member override is 1,000 pcs. Then the anchor need of that month is 4 sheets. When the anchor is overridden. Then no member row changes. | service test |
| AC8 | Given `RM_ENGINE` mode and a valid group. Then the group RM show the same need as in `FG_BOM` mode; every RM outside a group shows the engine value as today; the RM run output and the history equal the result without any group. | route + run tests |
| AC9 | Given a member paired RM line with quantity 2 and FG stock 232, yield 232. Then the paired FG stock equivalent is 2 sheets. | service test |
| AC16 | Given a member with yield 232 and Base 86,565 pcs. Then Final is 86,768 pcs (374 sheets) and the row returns Base 86,565. Given Base 464. Then Final is 464. Given Base 0. Then Final is 0 and the row shows "Cukup". Given yield 2.5 and Base 6. Then Final is 7.5. Given yield 1.234567 and Base 1. Then Final is 1.24. | service test |
| AC17 | Given a valid group with a member Base that is not a multiple of the yield. Then the anchor row (need, sheets, packs, recommendation) equals the value before this change, and an RM outside a group is unchanged. Both modes. | service test |
| AC18 | Given a member Final of 86,768. Then the Work Order dialog proposes 86,768. The TESTER tab shows "Rekomendasi Base" 86,565 and "Final Rekomendasi" 86,768; a hover on Final shows the calculation (Base ÷ yield, sheets rounded up, × yield, rounded up to 2 decimals for a decimal yield). The report column `recommendation_base` holds 86,565 on the member row and is empty on the anchor row and on an RM outside a group. | route test + UI test |
| AC12 | Given two groups A and B. Then the `TESTER` list order is anchor A, anchor B, then members of A, then members of B, before pagination and in the report. | route test |
| AC10 | Given a user with only `forecast:read`, then the group list and preview return 200 and POST returns 403. Given only `forecast:rm:read`, then the list returns 200. | route tests |
| AC11 | Given yield 0.000001, conversion 1,000,000, and a large need. Then the read returns 400 with the BOM magnitude message. | service test |
| AC15 | Given a group with an anchor and two members. When one member RM is soft deleted. Then its item is gone, the group is valid, and the anchor and the other member keep the `TESTER` projection. When the anchor RM, or the last member RM, is soft deleted. Then the item is gone, the group row stays, and the list shows "Tidak valid" with the BR18 reason; the preview returns 409. Given a group save that adds the RM while the soft delete waits. Then no item of the deleted RM remains. | service + route tests |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Client-computed values | Body carries `need`, `sheets`, or `share` | 422 `VALIDATION_ERROR` (strict schema); the server computes them | S10 | route test | implemented |
| AB2 | Double create | Same group create sent twice in parallel | One 201; the other 409 (P2002) | D13 | parallel service test | implemented |
| AB3 | Role race | Two groups add the same RM, or one RM as anchor and as member, in parallel | One success; the other 409 (unique `rm_id`) | D13, BR2 | parallel service test | implemented |
| AB4 | Cross-scope read | Not applicable: anchor groups belong to no warehouse, outlet, or client scope | — | S09 | N/A | implemented |
| AB5 | Extreme numbers | Yield 0, negative, or above the bound; 201 members | 422 | BR1, BR3 | shared schema test | implemented |
| AB6 | Overflow by legal inputs | Bounds that are legal one by one give a result above the guard | 400; no partial response | BR12 | service test | implemented |
| AB8 | Rounding overflow | A legal yield and a Base near the BOM magnitude give a Final above the guard | 400 with the group name; no partial response | BR12, BR19 | service test | implemented ([plan](../../../plans/2026-11-13-tester-recommendation-rounding.md)) |
| AB7 | Cross-key configuration change | An actor with `inventory:rm:delete` and without `forecast:rm:anchor-groups` soft deletes an RM of a group | Accepted by design (BR18, user decision 2026-11-10): the item is removed. Without `inventory:rm:delete` → 403 and the item stays. The activity log of the delete names the group, the role, and the yield | S01, S02 | route test | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | Hard delete of a group; its items cascade | Configuration only; no posted record refers to it. The activity log keeps the trace |
| D10, FD04 | Group list paged, take 1–500, default 25 (user 2026-12-04, ADR 0026), sort by name then id | Default accepted by the user (2026-10-21) |
| H06 | Additive, except addendum A2: the group request replaces `stock_per_anchor_unit` with `reference_packs` and `reference_stock_quantity`; the web form changes in the same change (task A2.2b) | Existing screens keep working |
| H06 | Addendum A4 is additive in shape. The member `recommendation_quantity` changes in value (Final, not Base); the Base goes to a new optional field; the report column enum gains `recommendation_base` | Every consumer of the member recommendation (Work Order, bulk approve, report, CSV, Planning tab) gets Final without a change; no client reads a removed field |
| S05 | No row scope; permission only | Planning configuration is global |
| J02 | n/a: no enqueue. Reads run in the request | A group has at most 200 members; reads are batched (no N+1) |
| D13 | One role per RM by a unique `rm_id`; one anchor per group by a partial unique index; CHECK on bounds and role fields | The database holds every row-level invariant; BR5 and BR6 need other tables and stay service checks with a read badge |

## Decisions and open questions

- Decided 2026-10-21 (user): overrides flow one way (BR10); member stock and open PO lower the anchor need (BR8).
- Decided 2026-10-22 (user): member stock is the paired FG stock only (BR8). KA is bought by import, the local producer cuts it into KTP/KTL/KTB, and the cut pieces arrive as FG stock. A KT Work Order is the cutting order, so a KA and a KT purchase for the same need are both valid.
- Decided 2026-10-21 (user): no `OUTLET_USAGE` demand mode (answer A); group RM use the FG forecast path in both modes, as in legacy (answer 1b, BR7). Answers 2 and 3 of that batch fall away: the RM engine output is not read for group RM, so a stale engine run cannot double count.
- ASSUMPTION: KA stays in its RM unit KG for stock and PO. The group converts sheets to KG. — owner: user
- Accepted risk (security M2, CODE be r1 C1): a planning admin can make the planning list answer 400 with a group whose legal numbers overflow (BR12), until the group is fixed. The 400 message names the group.
- Existing roles with `forecast:rm:horizon-settings` get `forecast:rm:anchor-groups` through migration `20261021090000_rm_anchor_group_permission`.
- Operations: run `bun run --cwd apps/api backfill:paired-rm` (dry run) per deployment before the first group save, then with `--apply`.
- Decided 2026-10-21 (user): KTP-PEL yield 240 on KA-0.6MM (paper note), not 580 (legacy recipe). Tester demand is the FG forecast that PPIC maintains (1:1); the outlet formula of the paper note is out of scope. FG `KA-0.4MM` stays. KA keeps KG as its stock unit; the minimum order is display only.
- Done 2026-10-22 (audit #15): the RM row has an optional `uom` (RM unit name), so "Minimum beli" shows "KG". The group items have no `uom` yet.
- Decided 2026-11-13 (user): member Final Rekomendasi rounds the Base up to whole anchor units (BR19); CODE be r1 F1 added the round-up of the result to 2 decimals. The TESTER tab shows "Rekomendasi Base" and "Final Rekomendasi". The KA anchor calculation stays as it is.
- ASSUMPTION: the answer "tapi kasih detail saat hover ya karena ini dihitung" means the report gets the optional `recommendation_base` column, and the screen shows the calculation in a hover on Final. — owner: user
- Accepted risk (BR19, user decision 2026-11-13): the anchor need does not round, so it can be less than the whole sheets of its members. The gap is below 1 sheet per member with a positive Final.
- Decided 2026-10-22 (audit): a member override and a Work Order are blocked while the anchor or RM period is finalized; the Recommendation shows 2 decimals, the same value the Work Order dialog proposes; a member row labels its stock "Stok FG".
