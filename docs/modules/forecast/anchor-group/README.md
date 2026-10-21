# Forecast — Anchor groups

Status: planned (plan path TBD)
Owner modules: backend `apps/api/src/modules/application/forecast/rm/anchor-group/`, contract `packages/shared/src/forecast/rm/anchor-group.schema.ts`, frontend `apps/web/src/features/forecast/settings/` (settings section) and `apps/web/src/features/forecast/rm/` (Recommendation tab)
Base path: `/api/app/forecast/rm/anchor-groups`
Files: [data](data.md) · [flow](flow.md) · [api](api.md) · [ui](ui.md)

## Purpose

Some RM are planned from a shared base material, the **anchor RM**. Kertas Tester is the first case.
Tester papers (KTP, KTL, KTB) are cut from Kertas Absorb sheets (KA-0.6MM, KA-0.4MM). The anchor
group holds the yield per sheet, the unit conversion, and the demand source. These values are
now hard-coded in barcodes and recipe tricks. The PIC plans the tester papers and the absorb
paper in one Recommendation tab, from data that an admin can change.

## Codebase findings

- Exists: the 1:1 FG→RM link `RawMaterial.paired_fg_id` (unique, `onDelete: SetNull`) (`apps/api/prisma/schema.prisma:804`). Only the FG Builder writes it (`apps/api/src/modules/application/inventory/fg/builder/builder.service.ts:98-176`).
- Exists: Recommendation in FG-active mode derives RM demand from the FG forecast. It allocates opening FG stock first, then applies the recipe (`forecast/recipe/recipe-bom.shared.ts:28`, `forecast/rm/internal/rm-planning.source.shared.ts:36`). So FG tester stock already lowers RM demand once. The legacy gross/net swap is not needed.
- Exists: the planning formula `max(0, Σ effective need + safety − stock − open PO)` with per-month overrides (`forecast/rm/internal/rm-planning.utils.ts:21`, model `RMNeedOverride` `schema.prisma:1633`).
- Exists: the planning groups `FFO | FP_IMPORT | FP_LOCAL`, resolved from the single preferred supplier (`rm-planning.utils.ts:51`), with one settings row per group (`RmRecommendationSetting` `schema.prisma:512`).
- Exists: the hard-coded exclusion `EXCLUDED_FORECAST_RM_BARCODES` (`rm-planning.scope.shared.ts:44`). This feature adds no barcode list.
- Not found: any tester, absorb, yield, or unit-conversion logic in `apps/api/src` or `apps/web/src`.
- Legacy (`mandalika-api-v2`, read only): the tester scope is barcode prefixes `KTL-/KTP-/KTB-/KA-` (`shared/material-type-scope.ts:8`). The sheet→KG factors are literals for `KA-0.6MM` and `KA-0.4MM` (`recomendation-v2.service.ts:671-680`). The KA↔KT override cascade copies the KA quantity in sheets into KT rows in pcs (`:1202-1300`). That is a unit error.
- Production legacy data (read only, 2026-10-21): 25 active KT RM, all in PCS. 24 of them have an FG with the same code. 2 KA RM are in KG. In tester recipes, KA qty = 1 ÷ pcs per sheet (KTP 1/232, KTL 1/256, KTB 1/144, KTP-PEL 1/580). The RM stock of every KT/KA is 0 in 2026-10. FG tester stock is about 836,000 pcs.
- Recommendation: add an anchor-group configuration that owns the yield and the conversion (answer A). Feed the member FG net demand into the anchor RM in sheets, then convert to the RM stock unit. Add the planning group `TESTER` for every RM in a group. Reuse `loadBomProjection`, `calculatePlanning`, and `RMNeedOverride`.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Planning admin | Create, edit, delete anchor groups | `forecast:rm:anchor-groups` (new) | all | planned |
| PIC Recommendation | Read groups; plan the `TESTER` tab | `forecast:rm:read` or `forecast:read` | all | planned |
| PIC Recommendation | Override need of an anchor or member RM | `forecast:rm:adjust` | all | planned |

A system position passes every permission check. Do not use it to show a 403 or a hidden
control.

## Scope

In scope:
- Anchor group CRUD in Forecast Settings: anchor RM, unit labels, conversion, members with yield and demand mode.
- Member demand mode per member: `ISSUANCE` (the FG forecast) or `OUTLET_USAGE` (bundles × pcs per bundle × outlets × weeks).
- Anchor RM demand from members, in sheets and in the RM stock unit. Safety follows the same path.
- Planning group `TESTER` with its own horizon and open-PO months.
- Proportional override from the anchor to its members.
- Extra Recommendation fields: sheets, packs, paired FG stock, coverage in months.
- A one-off backfill script for `paired_fg_id` by equal code, with a report of unmatched rows.

Out of scope:
- FG `KA-0.4MM` "Kertas Absorb" as a product (answer: out of scope). It stays a normal FG.
- A free-text formula engine. The formula shape is fixed; every number is data.
- Changes to the FG Forecast screen. `OUTLET_USAGE` changes only the RM planning input.
- Removal of KA lines from production recipes. Planning admins do it in the recipe screen. A guard blocks double count (BR6).
- The minimum order of 20 packs per type. It is shown as text only, not enforced.

## Business rules

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| BR1 | An RM is the anchor of at most one group. | DB unique + service | planned |
| BR2 | An FG is a member of at most one group. | DB unique + service | planned |
| BR3 | Yield (member pcs per anchor unit) and `stock_per_anchor_unit` are greater than 0. | shared schema + DB CHECK | planned |
| BR4 | `OUTLET_USAGE` needs all four usage numbers greater than 0. `ISSUANCE` stores none of them. | shared schema + DB CHECK | planned |
| BR5 | Member monthly demand (pcs) is the FG net demand after the opening FG stock is allocated. The gross source is the FG forecast (`ISSUANCE`) or the usage product (`OUTLET_USAGE`). | service | planned |
| BR6 | A member FG recipe must not contain the anchor RM. Group save and recipe save return 409 when it does, so the anchor demand is not counted twice. | anchor-group service + recipe service | planned |
| BR7 | Anchor demand (sheets) = Σ member demand ÷ yield. Anchor demand in stock unit = sheets × `stock_per_anchor_unit`, plus the recipe demand of non-member FG. | service | planned |
| BR8 | The anchor RM and every member paired RM belong to planning group `TESTER`. This group wins over the supplier group. | service | planned |
| BR9 | Member effective demand uses the member RM override ÷ its recipe qty when one exists. The anchor then follows on read, without a write. | service | planned |
| BR10 | An override on the anchor writes member overrides in proportion to each member's share of anchor sheets in that month, in one transaction. A month with zero anchor demand returns 409. | service | planned |
| BR11 | An override on a member deletes the anchor override of that month. A reset on the anchor deletes the anchor and member overrides of that month. | service | planned |
| BR12 | Every override write rejects a FINALIZED RM period, as today. | service | planned |
| BR13 | Group changes apply to every later read. Work Orders keep their saved snapshot. | service | planned |

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given KA-0.6MM with KTP yield 232, KTL 256, stock_per_anchor_unit 5000/14000. When KTL net demand is 562,500 pcs per month. Then anchor need is 2,197.27 sheets and 784.74 KG per month. | service test |
| AC2 | Given an `OUTLET_USAGE` member 30 × 150 × 25 × 5. Then gross demand is 562,500 pcs per month before FG stock allocation. | utils test |
| AC3 | Given member FG stock larger than the demand of the horizon. Then member and anchor need are 0 for that horizon. | service test |
| AC4 | Given a member recipe that holds the anchor RM. When the group is saved. Then 409 and nothing is stored. | route test |
| AC5 | Given an anchor override of 1,000 sheets and two members with 60/40 share. Then the member overrides are 600 and 400 sheets × yield, in one transaction. | service test |
| AC6 | Given the `TESTER` tab. Then it lists the anchor RM and the member paired RM, with sheets, packs, paired FG stock, and coverage. | route test + visual |
| AC7 | Given a user with only `forecast:rm:read`. When POST a group. Then 403. | route test |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Client-computed values | Body carries `need`, `sheets`, or `share` | 422 `VALIDATION_ERROR` (strict schema); the server computes them | S10 | route test | planned |
| AB2 | Double create | Same group create sent twice in parallel | One 201; the other 409 `CONFLICT` (P2002) | D13 | service race test | planned |
| AB3 | Member race | Two groups add the same FG in parallel | One success; the other 409 | D13 | service race test | planned |
| AB4 | Cross-scope read | Not applicable: anchor groups belong to no warehouse, outlet, or client scope | — | S09 | N/A | planned |
| AB5 | Partial cascade | Anchor override where one member month is FINALIZED | 409; no member or anchor row written | D14, BR12 | service test | planned |
| AB6 | Extreme numbers | Yield 0, negative, or above the bound | 422 | BR3 | shared schema test | planned |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | Hard delete of a group; members cascade | Configuration only; no posted record refers to it. The activity log keeps the trace. |
| D10, FD04 | Group list paged, take ≤ 100 | The list is small; paged is the default (ask in the batch) |
| H06 | Additive only: new enum value `TESTER`, new optional fields on the planning row | Existing screens keep working |
| S05 | No row scope; permission only | Planning configuration is global |
| J02 | Direct call, no queue | Reads are bounded by the group size |
| D13 | DB unique on anchor RM and member FG; DB CHECK on positive numbers and on the usage fields | Service checks race |

## Open questions

- ASSUMPTION: KA stays in its RM unit KG for stock and PO. The group converts sheets to KG (`stock_per_anchor_unit`). An earlier default proposed sheets as the stored unit; that changes stock and PO, so this design keeps KG. — owner: user, blocks: data.md
- ASSUMPTION: `OUTLET_USAGE` does not change the FG Forecast screen. — owner: user, blocks: flow.md
- ASSUMPTION: KTP-PEL yield is 240 on KA-0.6MM (user note), not 580 (legacy recipe). The admin enters it in the group. — owner: user, blocks: nothing in code
- The KA-0.4MM conversion is entered per group; the legacy value is 5000 KG per 20,459.17 sheets. — owner: user, blocks: nothing in code
