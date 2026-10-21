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

- Exists: the 1:1 FG→RM link `RawMaterial.paired_fg_id` (unique, `onDelete: SetNull`) (`apps/api/prisma/schema.prisma:804`). The FG Builder writes it (`inventory/fg/builder/builder.service.ts:98-176`). The RM write helper accepts it (`inventory/shared/rm-write.shared.ts:101`).
- Exists: in FG-active mode (`FG_BOM`), Recommendation derives RM demand from the FG forecast. It allocates opening FG stock first, then applies the recipe (`forecast/recipe/recipe-bom.shared.ts:28`, `forecast/rm/internal/rm-planning.source.shared.ts:36`). FG tester stock already lowers RM demand once. The legacy gross/net swap is not needed. The other mode, `RM_ENGINE`, reads the saved RM forecast (`forecast/rm/internal/rm-forecast.read.shared.ts:205,361`).
- Reuse: the chronological allocator `allocateStock` (`forecast/internal/forecast.stock-allocation.utils.ts:22`) and the planning formula `calculatePlanning` with per-month overrides (`forecast/rm/internal/rm-planning.utils.ts:21`, model `RMNeedOverride` `schema.prisma:1633`).
- Reuse: the FINALIZED period lock `lockForecastStatus` (`forecast/rm/internal/rm-planning.mutation.shared.ts:58`).
- Exists: the planning groups `FFO | FP_IMPORT | FP_LOCAL`. The scope SQL computes `preferred_group` and, in active mode, keeps only RM in a recipe of an ACTIVE FG (`forecast/rm/internal/rm-planning.scope.shared.ts:28-38,111,132,145`). One settings row per group (`RmRecommendationSetting` `schema.prisma:512`).
- Affected: every writer of recipe lines and of `paired_fg_id`. Recipe save locks the FG `FOR UPDATE` (`forecast/recipe/recipe.service.ts:175-179`). Recipe import apply locks the FG rows `FOR UPDATE` (`forecast/recipe/import/bulk/bulk.upsert.ts:55-60`). Recipe delete (`recipe.service.ts:233`). RM update (`rm-write.shared.ts:101`).
- Affected: the Forecast Settings route guard is `forecast:read` (`apps/web/src/app/(application)/forecast/settings.tsx:11`).
- Exists: the hard-coded exclusion `EXCLUDED_FORECAST_RM_BARCODES` (`rm-planning.scope.shared.ts:44`). This feature adds no barcode list.
- Not found: any tester, absorb, yield, or unit-conversion logic in `apps/api/src` or `apps/web/src`.
- Legacy (`mandalika-api-v2`, read only): the tester scope is barcode prefixes `KTL-/KTP-/KTB-/KA-` (`shared/material-type-scope.ts:8`). The sheet→KG factors are literals (`recomendation-v2.service.ts:671-680`). The KA→KT override cascade copies the KA quantity in sheets into KT rows in pcs (`:1202-1300`). That is a unit error.
- Context, not evidence (author read-only probe of legacy production, 2026-10-21; the queries are not committed because they need production credentials): 25 active KT RM in PCS. 24 of them have an FG with the same code. 2 KA RM are in KG. Tester recipes hold KA at 1 ÷ pcs per sheet (KTP 1/232, KTL 1/256, KTB 1/144, KTP-PEL 1/580). RM stock of every KT/KA is 0 in 2026-10.
- Recommendation: an anchor group owns the yield and the conversion (user answer A). The anchor RM demand comes from the member paired-RM net need, in sheets, then in the RM stock unit. Overrides flow one way only, from member to anchor. Reuse `loadBomProjection`, `allocateStock`, `calculatePlanning`, and `RMNeedOverride`.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Planning admin | Create, edit, delete anchor groups | `forecast:rm:anchor-groups` (new) | all | planned |
| Forecast user | Read groups and preview in Forecast Settings | `forecast:read` or `forecast:rm:read` | all | planned |
| PIC Recommendation | Plan the `TESTER` tab | `forecast:rm:read` | all | planned |
| PIC Recommendation | Override need of an anchor or member RM | `forecast:rm:adjust` | all | planned |

A system position passes every permission check. Do not use it to show a 403 or a hidden
control.

## Scope

In scope:
- Anchor group CRUD in Forecast Settings: anchor RM, unit labels, conversion, members with yield and demand mode.
- Member demand mode per member: `ISSUANCE` (the FG forecast) or `OUTLET_USAGE` (bundles × pcs per bundle × outlets × weeks).
- Anchor RM demand from members, in sheets and in the RM stock unit. Safety follows the same path.
- Planning group `TESTER` with its own horizon and open-PO months, in `FG_BOM` mode.
- Extra Recommendation fields: sheets, packs, paired FG stock, coverage in months.
- Guards in recipe save, recipe import, recipe delete, and RM update.
- A one-off script: backfill `paired_fg_id` by equal code, and remove anchor RM lines from member recipes. Dry run by default.

Out of scope:
- `RM_ENGINE` mode. Anchor groups have no effect there; the `TESTER` tab is not shown.
- FG `KA-0.4MM` "Kertas Absorb" as a product. It stays a normal FG.
- A free-text formula engine. The formula shape is fixed; every number is data.
- Changes to the FG Forecast screen. `OUTLET_USAGE` changes only the RM planning input.
- An override cascade from the anchor to its members (see BR10).
- Anchor groups in more than one level (an anchor of an anchor).
- Enforcement of the minimum order (20 packs per type). It is shown as text only.

## Business rules

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| BR1 | An RM is the anchor of at most one group. | DB unique + service | planned |
| BR2 | An FG is a member of at most one group. A group has 1–200 members. | DB unique + shared schema | planned |
| BR3 | Numbers are in bounds: yield, conversion, pack size, and usage fields are greater than 0 and within the limits in data.md. | shared schema + DB CHECK | planned |
| BR4 | `OUTLET_USAGE` needs the four usage numbers. `ISSUANCE` stores none of them. | shared schema + DB CHECK | planned |
| BR5 | Yield is the number of member paired-RM units per one anchor unit (for example 232 pcs per sheet). | data | planned |
| BR6 | A member FG recipe holds at least one line of its paired RM and no line of the anchor RM. Every writer checks this: group save, recipe save, recipe import apply, recipe delete. A violation returns 409. | services, under the anchor lock (BR12) | planned |
| BR7 | An RM has one anchor role at most: anchor or member paired RM. The anchor RM is not the paired RM of its own members. | service, under the anchor lock | planned |
| BR8 | Member paired-RM need follows today's BOM path. Its stock and open PO are then allocated in month order. Anchor sheets per month = member net need ÷ yield. | service | planned |
| BR9 | Anchor need in stock unit = Σ anchor sheets × `stock_per_anchor_unit` + the recipe need of non-member FG that use the anchor RM. Safety uses the same path. | service | planned |
| BR10 | Overrides flow one way. A member override changes the member need and so the anchor need. An anchor override replaces the anchor need only; members do not change. | service | planned |
| BR11 | The anchor RM and every member paired RM belong to planning group `TESTER`. This group wins over the supplier group. | scope SQL + service | planned |
| BR12 | Group save takes the exclusive anchor lock. Recipe and RM writers take the shared lock. Every check runs again after the lock. | services | planned |
| BR13 | A group change applies to the next read. Saved overrides and Work Orders keep their values. | service | planned |
| BR14 | `paired_fg_id` of a member paired RM cannot change while the FG is a member. A change returns 409. | RM write service, under the anchor lock | planned |

## Acceptance criteria

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given KA-0.6MM with KTL yield 256 and `stock_per_anchor_unit` 5000/14000 KG. When KTL net need is 562,500 pcs per month. Then the anchor need is 2,197.27 sheets, 21.97 packs, and 784.74 KG per month. | service test |
| AC2 | Given an `OUTLET_USAGE` member 30 × 150 × 25 × 5. Then the gross FG demand is 562,500 pcs per month before FG stock allocation. | utils test |
| AC3 | Given member FG stock larger than the horizon demand. Then member and anchor need are 0 for that horizon. | service test |
| AC4 | Given member need 232 pcs, yield 232, member RM stock 232 pcs. Then member recommendation and anchor need are both 0. | service test |
| AC5 | Given a member recipe that holds the anchor RM, or lacks the paired RM. When the group is saved, or the recipe is saved or imported. Then 409 and nothing is stored. | route tests |
| AC6 | Given an anchor that only members use (no recipe line). Then it is listed in the `TESTER` tab, counted, sorted, and exported with its member demand. | route test |
| AC7 | Given a member override of 1,000 pcs, yield 250. Then the anchor need of that month rises by 4 sheets. Given an anchor override. Then no member row changes. | service test |
| AC8 | Given `RM_ENGINE` mode. Then the RM list and its numbers equal the result without any anchor group. | route test |
| AC9 | Given a user with only `forecast:read`, then the settings list and preview return 200 and POST returns 403. Given a user with only `forecast:rm:read`, then the list returns 200. | route tests |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Client-computed values | Body carries `need`, `sheets`, or `share` | 422 `VALIDATION_ERROR` (strict schema); the server computes them | S10 | route test | planned |
| AB2 | Double create | Same group create sent twice in parallel | One 201; the other 409 | D13 | parallel service test | planned |
| AB3 | Member race | Two groups add the same FG in parallel | One success; the other 409 | D13 | parallel service test | planned |
| AB4 | Cross-scope read | Not applicable: anchor groups belong to no warehouse, outlet, or client scope | — | S09 | N/A | planned |
| AB5 | Config versus recipe race | Group save and a recipe save that adds the anchor RM to a member run in parallel | One commits; the other gets 409; BR6 holds | D14, BR12 | held-lock race test | planned |
| AB6 | Role loop | Group A anchors RM-X with member paired RM-Y; group B anchors RM-Y with member paired RM-X | Second save 409 | BR7 | service test | planned |
| AB7 | Extreme numbers | Yield 0, negative, or above the bound; 201 members | 422 | BR2, BR3 | shared schema test | planned |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | Hard delete of a group; members cascade | Configuration only; no posted record refers to it. The activity log keeps the trace |
| D10, FD04 | Group list paged, take ≤ 100, sort by name then id | Default accepted by the user (2026-10-21) |
| H06 | Additive only: new enum value `TESTER`, new optional `anchor` object on the planning row | Existing screens keep working |
| S05 | No row scope; permission only | Planning configuration is global |
| J02 | n/a: no enqueue. Reads run in the request | A group has at most 200 members; reads are batched (no N+1) |
| D13, D14 | DB unique on anchor RM and member FG; DB CHECK on bounds and usage fields; one advisory lock shared with the recipe and RM writers | Service checks alone race |

## Open questions

- ASSUMPTION: member RM stock and open PO lower the anchor need (BR8, reviewer F1). — owner: user
- ASSUMPTION: overrides flow one way (BR10). The user accepted a proportional cascade by default. Review r1 (F2, F7) showed that the cascade breaks with non-member demand and after yield edits. — owner: user
- ASSUMPTION: KA stays in its RM unit KG for stock and PO. The group converts sheets to KG. — owner: user
- ASSUMPTION: the one-off script also removes anchor lines from member recipes (`--apply` only). Without it the admin edits 24 recipes before the first group save. — owner: user
- KTP-PEL yield 240 on KA-0.6MM (user note) replaces 580 (legacy recipe). KA-0.4MM conversion is entered per group. — owner: user, blocks: nothing in code
