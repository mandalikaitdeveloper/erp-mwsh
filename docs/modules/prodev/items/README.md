# Prodev on items (item slice S9a)

> **Since the Estimasi Pembelian job** (`docs/plans/2026-12-29-ppic-purchase-estimate.md`): the Kandidat WO page, its endpoints, the six candidate keys, and the old sign routes are removed. The unfinished legacy units move to the new flow at the release ([purchase-estimate README BR11–BR15](../../forecast/purchase-estimate/README.md)). Text in this module folder about them is history.

Status: implemented on `feature/item-s9-prodev` ([plan](../../../plans/2026-12-16-item-s9a-prodev.md)); QA pending
Owner modules: backend `apps/api/src/modules/application/prodev/`, the Prodev readers in `forecast/` (settings, run seed, RM supply, sign-off content) and `purchase/` (Prodev source, candidates), the member guards in `item/` and `production/recipe/`; contract `packages/shared/src/prodev/`; frontend `apps/web/src/features/prodev/`
Base path: `/api/app/prodev`
Branch: `feature/item-s9-prodev` (from `staging` 67fd2b8bd)
Job: item slice S9, order 4 of the module moves ([item slices → Principle and order](../../item/slices-todo.md#principle-and-order-user-2026-12-07)). S9 has two plans on one branch: S9a Prodev (this file) and S9b Forecast Discontinue ([discontinue-items](../../forecast/discontinue-items/README.md)), one PR, one joint QA (user, 2026-12-16).
Files: [ui](ui.md) · [api](api.md) · [data](data.md) · [flow](flow.md)
Behavior baseline: [Prodev README](../README.md) (old BR1–BR27). A rule of that file that this file does not change keeps its text on items.

## Purpose

Prodev plans new FG items, not `finish_goods`. The Prodev module, routes, menu, and screens change in place on
`staging`. The Prodev tables keep their rows and get an `item_id` key (ADR 0029). Production gets the change only at
the final release, after the release gate comparison (D5).

## Problem and impact

- **Problem.** Prodev reads and writes `finish_goods`, `fg_recipes`, `fg_issuances`, and `raw_materials`. The FG
  Forecast (S8), RM Recommendation (S3b), and PO (S4) are on items. So on `staging` Prodev cannot plan an item, its
  Work Orders never reach the item PO Candidate, its supply is 0 in the item RM Recommendation (rm-items BR9), and
  a finished Projection gives no history seed to the item FG Forecast (fg-items ID3).
- **Who has it.** Prodev (R&D) planners (`prodev:manage`, `prodev:finish`), purchase approvers of Prodev Work
  Orders, and PPIC, who sees the Prodev reservation in RM Recommendation.
- **Outcome.** Prodev creates or adopts `NEW_LAUNCHING` FG items, copies the sales of ACTIVE reference items, runs
  the Prodev forecast, keeps the BOM in the item recipe, plans its RM items, and saves Prodev Work Orders that the
  item PO Candidate shows. "Selesai Proyeksi" makes the items ACTIVE.
- **Success signal.** On a production clone after the S12 migration script, the Prodev forecast, RM need,
  Recommendation, and the General supply per SKU and month of the `staging` build equal the `main` build, except the
  intended differences below (release gate, decision item 8).
- **Non-goals.**
  - Forecast Discontinue: S9b, same branch, own plan.
  - A pick of an existing ungrouped `NEW_LAUNCHING` FG item. Prodev creates the item (user, 2026-12-16, keeps the
    decision of 2026-11-06). The FG Builder can still save an item as `NEW_LAUNCHING`; it has no path into Prodev,
    as the old FG page had none (old Prodev README → Out of scope).
  - Purchase data on a Prodev item: "Rencanakan Pembelian" stays off and no supplier is copied (user, 2026-12-16).
  - Any change to `finish_goods`, `raw_materials`, `fg_recipes`, their stock and issuance: untouched until S12.
  - The legacy FG guard `inventory/fg/prodev-member.service.ts` and `forecast/internal/prodev-member.shared.ts`:
    they keep guarding old `fg_id` members until S12.
  - The S12 migration script and the comparison tool (own job). Organization isolation (open decision S09).
- **Affected modules and data.** `prodev` (all features), `forecast` (settings OPEN-group guard, FG run seed, RM
  supply `prodevSupplySql`, sign-off content), `purchase` (Prodev source label, candidates), `item` (status, Trash,
  Forecast Group, recipe step guards), `production/recipe` (member guard). Tables: `prodev_projection_members`,
  `prodev_sales_copies`, `prodev_forecasts`, `prodev_recommendation_corrections` (new `item_id` key, old rows kept),
  `rm_work_orders` and `rm_work_order_changes` (item key exists; source CHECK relaxed), `prodev_projections`,
  `prodev_work_order_batches`, `forecast_groups` (kept), `items`, `finish_good_forecast_params` (item rows),
  `production_recipes`, `production_recipe_lines`, `item_issuances`.

### Weak points of the request

1. **Largest slice so far.** Prodev touches 7 tables, about 5.0k lines of API tests and 4.6k lines of web tests,
   and readers in `forecast`, `purchase`, `item`, and `production`. Mitigation: two plans and parallel tracks (user,
   2026-12-16). [Certain]
2. **Prodev writes master data.** The Projection save creates `finish_goods`, writes `fg_recipes`, and queues the FG
   sheet sync (`prodev/projection/projection.service.ts:315-343,407-417,488-494`). On items it creates `items`,
   item forecast params, and item recipe lines. Items have no sheet sync (decision 2026-12-07). [Certain]
3. **The item recipe refuses `NEW_LAUNCHING`.** `packages/shared/src/item/item.schema.ts:172-178` ("Resep hanya untuk
   item berstatus Active atau Discontinue"), `production/recipe/recipe-write.shared.ts:35`, `recipe-read.shared.ts:115`,
   `import-classify.shared.ts:119`. Prodev needs a write path for its OPEN members only (BR7). [Certain]
4. **A database CHECK blocks Prodev Work Orders on items.** `rm_work_orders_item_source_check` allows `item_id` only
   for source `GENERAL` (`prisma/migrations/20261209120000_rm_planning_item_key/migration.sql:192-194`). [Certain]
5. **No slug on items.** The Prodev wire uses `fg_slug`, `reference_fg_slug`, `rm_slug`
   (`packages/shared/src/prodev/prodev.fields.ts:21-39`). Items have no slug (fg-items ID6). The contract changes
   (breaking for the web only; no integration client reads Prodev). [Certain]
6. **No data to prove the numbers.** The development database has 0 Projections, 0 sales copies, 0 Prodev forecasts,
   0 corrections, 0 Prodev Work Orders (`flamboyan`, read-only query, 2026-12-16). Tests prove the code; the release
   gate proves the numbers. [Certain]
7. **Production may hold OPEN Projections on old FG.** Production had 9 `NEW_LAUNCHING` FG (old Prodev README,
   2026-11-06). After S9 those rows are hidden on `staging` until the S12 script fills `item_id` (ADR 0029). Accepted
   by decision item 7 and D5. [Likely]

## Codebase findings

- Exists: Prodev tables and keys (`apps/api/prisma/schema.prisma`): `ProdevProjectionMember` (`:1316`, `fg_id` is the
  PK, `reference_fg_id`, both Restrict to `finish_goods`, `fg_created`); `ProdevSalesCopy` (`:1336`, unique
  `(fg_id, year, month)`, Cascade from the member); `ProdevForecast` (`:1354`, unique `(fg_id, year, month)`);
  `ProdevRecommendationCorrection` (`:1379`, unique `(projection_id, rm_id)`). None has `item_id`. [Certain]
- Exists: `RMWorkOrder` (`schema.prisma:1094`) has `item_id`, `item_type`, `source` (GENERAL, PRODEV, DISCONTINUE),
  `prodev_projection_id`, partial unique keys per source on `rm_id`, and an item key for GENERAL only. The CHECK of
  weak point 4 blocks other sources. `RMWorkOrderChange` (`:1461`) has `item_id`. [Certain]
- Exists: item Work Order write pattern: `forecast/rm/rm-forecast.service.ts:270-333` (unit lock, `lockWritableItem`,
  `FOR UPDATE` by `item_id`, change row with `item_id`); owner helpers `ownerSql`, `ownerData`, `correctionKeyOf`
  (`forecast/rm/internal/rm-work-order.shared.ts:18-33`). Reuse for Prodev. [Certain]
- Exists: Prodev reads of old data, per feature: options (`options.service.ts:46-56,96-112,161-182,249-312`,
  `internal/prodev.fg.shared.ts:6-9,30,45-56`), projection (`projection.service.ts:46-55,102-110,181-207,253-503,606-612`),
  lock (`internal/prodev.lock.shared.ts:48-54` locks `finish_goods`), finish (`projection/finish.service.ts:20-23`), forecast
  (`forecast.service.ts:84-158`), recommendation (`recommendation.service.ts:26-30,68-106,208`), work order
  (`work-order.service.ts:100-120,146-186,244-247`), role (`prodev.role.utils.ts:23`, keyed by FG slug). Only
  `finish_good_forecast_params` is read with `item_id: null`. [Certain]
- Exists: item parts that replace them: `Item` (`schema.prisma:4543`, `ItemStatus` `:4535` = ACTIVE, NEW_LAUNCHING,
  DISCONTINUE), `ItemIssuance` (`:2788`), `ItemStockBalance` (`:4741`), `ProductionRecipe` / `ProductionRecipeLine`
  (`:5138,5158`, unit per line, F1), the BOM conversion `lib/planning/recipe-bom.utils.ts` (S3b), Forecast Group and
  params on the FG item (S8 BR6, BR12; `item.schema.ts:87`). FG item fields: name, category, unit, status,
  `is_others`, description, `unit_conversion_id`, size, gender, `plan_purchase`, suppliers (`item.schema.ts:56-79`). [Certain]
- Exists: readers of Prodev tables outside Prodev: `forecast/settings/settings.service.ts:467-475,499` (OPEN-group
  guard, list exclusion); `purchase/internal/prodev-projection.shared.ts:15-28` (`member.fg.name`);
  `purchase/po/prodev-source/prodev-source.service.ts:31-34`; `forecast/rm/internal/rm-open-po.shared.ts:99-159`
  (`prodevSupplySql` by `rm_id`); `forecast/rm/internal/rm-work-order.shared.ts:117-130` (SELF_APPROVAL);
  `purchase/po/candidates/candidates.service.ts:229,333` and `candidates.units.shared.ts:55` ("until S9");
  sign-off content `forecast/internal/sign-off/sign-off-content.shared.ts:55,102-121` (PRODEV reads `rm_id`). [Certain]
- Exists (design r1): item Work Order gates that hard-code GENERAL and must open to PRODEV and DISCONTINUE item rows:
  `purchase/po/candidates/candidates.open-work-orders.shared.ts:20`, `candidates.service.ts:175,201` (bulk approve),
  `:401-402` (source kind and correction per row), `:540` (add-to-draft scope); `purchase/po/prodev-source/prodev-source.service.ts:34`
  has no `item_id` filter. `forecast/rm/rm-forecast.service.ts:441-454` (`approveItemWorkOrder`) must stay GENERAL only. [Certain]
- Exists: the recipe write core is in `src/lib/recipe-write.ts` (`lockItemsInOrder` `:36`, `lockConversionsInOrder` `:50`,
  `findRecipeLoop` `:212`), lane L; `production/recipe/recipe.service.ts:51` takes `PRODUCTION_RECIPE_GRAPH` first. [Certain]
- Exists: the FG item run reads only ACTIVE items and skips the Prodev sales copy
  (`forecast/internal/forecast.run.shared.ts:344-351,671`, fg-items ID3). [Certain]
- Exists: `S9` markers in code: `prodev.role.utils.ts:23`, `lib/planning/settings.bootstrap.engine.ts:7`,
  `forecast.run.shared.ts:671`, `rm-forecast.read.shared.ts:82`, `rm-planning.legacy.shared.ts:12`,
  `candidates.units.shared.ts:55`, `candidates.service.ts:333`; tests `prodev-seed.test.ts:8`,
  `settings/prodev-group.test.ts:54`, `sign-off.item-key.test.ts:12`, `rm/work-order-source.test.ts:204`,
  `rm/prodev-supply.test.ts:11`. [Certain]
- Exists: permission keys `prodev:read`, `prodev:manage`, `prodev:finish` (`packages/shared/src/rbac/permissions.ts:127-130`). No change. [Certain]
- Data (development database `flamboyan`, read-only, 2026-12-16): 0 rows in every Prodev table; `finish_goods` live:
  200 ACTIVE, 9 NEW_LAUNCHING, 165 DISCONTINUE. The main checkout database has no `items` table (it tracks `main`). [Certain]
- Practice: a new product uses the sales history of a reference ("like") product until it has its own history; the
  reference share and the phase-in dates are set per new product. Sources: [SAP Learning — Planning Product Lifecycles
  (SAP IBP for demand)](https://learning.sap.com/courses/mastering-sap-ibp-for-demand/planning-product-lifecycles),
  [SAP Community — Lifecycle planning with SAP IBP](https://answers.sap.com/t5/supply-chain-management-blogs-by-members/lifecycle-planning-with-sap-ibp/ba-p/13547803).
  Old BR3, BR14 (sales copy, then real sales month by month) already follow it; S9a keeps them. [Certain]

## Intended differences (release gate)

| ID | Old (`main`) | New (`staging`) | Source |
|---|---|---|---|
| ID1 | Reference members: ACTIVE and FAVOURITE FG | Reference members: ACTIVE FG items (items have no FAVOURITE) | fg-items ID2 |
| ID2 | New FG queued to the FG Google Sheets sync | No sheet sync | Decision 2026-12-07 |
| ID3 | Member BOM in `fg_recipe_items`, no unit per line, at most 200 lines | Member BOM in the item recipe: unit per line (F1), "Hitung per ukuran" kept, at most 100 lines (`PRODUCTION_RECIPE_MAX_LINES`); need converted by the item unit conversion | User Q3, design r1 (2026-12-16); rm-items ID6 |
| ID4 | Members and RM identified by slug | Identified by item id and SKU; no slug | fg-items ID6 |
| ID5 | RM rows of the Recommendation = RM with a BOM line | Component rows = the components that the item RM Recommendation plans (rm-items scope: RM items, FG items with "Rencanakan Pembelian", excluded SKUs out) | rm-items BR scope, `EXCLUDED_FORECAST_SKUS` |
| ID6 | A removed Prodev FG is soft deleted (`deleted_at`) | A removed Prodev item moves to the item Trash | Old BR26; item Trash |
| ID7 | Member BOM line cap 200 | Cap 100, as every item recipe | User, design r1 (2026-12-16) |

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Prodev | Read Projections, forecast, RM need, Recommendation | `prodev:read` | all | implemented (unchanged key) |
| Prodev | Create, edit, delete a Projection; create and Trash its FG items; adopt a group; edit member BOM; run and adjust; corrections; save and discard draft Work Orders | `prodev:manage` | all | implemented (unchanged key) |
| Prodev lead | Finish a Projection (items → ACTIVE) | `prodev:finish` | all | implemented (unchanged key) |
| Purchase approver | Approve a Prodev item Work Order in the PO Candidate; never one they created or last changed | `purchase:po:{fragrance,local,import}:candidate-approve` | RM bucket of the category | implemented |

No new permission key. No item key is needed to create a Prodev item (old Actors table, user decision 2026-11-06).

## Scope

In scope:
- Projection on items: reference group, new FG items, adoption, BOM in the item recipe, period (4-step modal).
- Sales copy from item issuance, Prodev run and adjustment, Prodev RM need and Recommendation on items.
- Prodev item Work Orders (save, discard), the PO Candidate and PO label, the General supply on items.
- Finish (items ACTIVE), the history seed for the FG item run, the Prodev sign-off on items.
- Member guards in `item`, `production/recipe`, and Forecast Settings.

Out of scope: see Non-goals.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | Every Prodev table row with an FG or RM key gets an `item_id` key. Old rows keep `fg_id` or `rm_id` with `item_id` NULL and never show, count, lock, or change in Prodev or its readers | ADR 0029 | migration, service | implemented |
| BR2 | The reference is one Forecast Group whose members are FG items with status ACTIVE, not in Trash (ID1). Each new member maps to the reference item of its step-2 row (old BR2) | Old BR2; fg-items ID2 | service | implemented |
| BR3 | The Projection save creates the new FG items in its transaction, in one batch. The client sends only the SKU. The server sets name = group name, gender = the Step 1 gender (one gender for every new FG item of the Projection; default the majority gender of the reference members), status `NEW_LAUNCHING`, `is_others` false, "Rencanakan Pembelian" off, no supplier; it copies category, unit, unit conversion, size, and description from the reference item; it copies the forecast params (z value, lead time, `reference_distribution_percentage`, `distribution_percentage`, safety percentage, role) and sets the Forecast Group of the Projection | User Q2, Q5, design r1 (2026-12-16); old BR23; `prodev/projection/projection.service.ts:315-343` | service | implemented |
| BR4 | The suggested SKU = the reference SKU up to its first `-`, then `-`, then the step-1 abbreviation (`PW110E-HOL` + `MAG` → `PW110E-MAG`); a SKU without `-` is used whole. The user can change it. It follows the item SKU rule. Two equal SKUs in one request, or a SKU that an item already has (Trash included), → 400 at the row path | Old BR24; item SKU rule | contract, service | implemented |
| BR5 | A Forecast Group can be adopted when it has 1 to 20 FG item members, each not in Trash, not Others, `NEW_LAUNCHING`, and no Projection uses it. Every member joins; its id and name stay | Old BR25 | service | implemented |
| BR6 | Save copies the monthly sales of each reference item = Σ item issuance `qty` over channels, for the `sales_history_months` window before the launch month. Old BR3 re-copy and delete rules apply | Old BR3; `ItemIssuance` | service | implemented |
| BR7 | The member BOM is the item recipe of the member: lines of `component_item_id`, quantity, unit (F1), and "Hitung per ukuran" (`use_size_calc`), at most 100 lines (`packages/shared/src/production/recipe/recipe.schema.ts:11,30-33`). Step 3 copies the reference item's recipe lines into an empty member BOM; old BR15 applies; a reference recipe over 100 lines → 400 on copy. Only a Prodev write may save a recipe of a `NEW_LAUNCHING` item, and only for a member of an `OPEN` Projection | User Q3, design r1 (2026-12-16); old BR15 | service, contract | implemented |
| BR8 | The Prodev run, the safety, and the adjustment follow old BR4 and BR22 with the member item's forecast params | Old BR4, BR22 | service | implemented |
| BR9 | Prodev need per month = `final_forecast`, gross (old BR5). Prodev component need = need × each recipe line quantity × (the member FG size when "Hitung per ukuran" is on), converted from the line unit to the component stock unit by the item unit conversion, as the S3b BOM (`lib/planning/recipe-bom.utils.ts:55-58`). Prodev need never enters the General item Forecast RM or Recommendation | Old BR5; rm-items ID6; design r1 (2026-12-16) | service | implemented |
| BR10 | Prodev target per component item = the correction if set, else Projection need over the horizon + safety; Recommendation = max(0, target − approved quantity of all Prodev Work Orders of this Projection) (old BR7). Corrections are keyed by `(projection, item_id)` | Old BR7 | service | implemented |
| BR11 | A Prodev Work Order of an item has `item_id`, source PRODEV, and its Projection; one per Projection, item, and month. The source CHECK allows `item_id` for PRODEV. Upsert, discard, idempotency, version, and self-approval follow old BR18, BR20, BR21, BR22 | Old BR9, BR18–BR22; weak point 4 | migration, service | implemented |
| BR12 | The item PO Candidate lists Prodev item Work Orders as Prodev buckets with the Projection name and its items; finished ones show "Prodev (selesai)"; add-to-draft and the "Termasuk Prodev" label follow old BR11 and BR16. Old `rm_id` Prodev Work Orders stay non-candidates | Old BR11, BR16; po-qc-items BR4 | purchase service, web | implemented |
| BR13 | The General supply of an item in RM Recommendation subtracts the Prodev reservation and adds the finished supply (old BR8, BR16) from item Work Orders. Replaces the Prodev part of rm-items BR9 (0 until S9) | Old BR8, BR16; rm-items BR9 | `rm-open-po.shared.ts` | implemented |
| BR14 | While a Projection is `OPEN`, a write outside Prodev that changes a member item's status, Others flag, Trash, Forecast Group, role, or recipe fails with 409. This covers the item FG edit, the bulk status, `PATCH /api/app/item/fg/others`, both Trash paths (`trashItem`, `trashItemWithRecipe`, `item/item-trash.service.ts:147,156`), the FG Builder recipe step, the production recipe save and delete (the check runs before `requireFgRecipeTarget`, `production/recipe/recipe-write.shared.ts:34`), and Forecast Settings. The FG item import and the production recipe import give that row the result `error` with the reason "Item dikelola Prodev: <Projection>" (preview and execute) | Old BR12, BR19; design r1 (2026-12-16) | item, production, forecast services | implemented |
| BR15 | "Selesai Proyeksi" needs `OPEN` and no `DRAFT` Prodev Work Order. In one transaction it sets every member item to ACTIVE and the Projection to `FINISHED`. A second call → 409 | Old BR13 | service | implemented |
| BR16 | After the finish, the FG item run uses the copied sales of a month when that item has no item issuance row for the month. Real sales replace the copy month by month. Replaces fg-items ID3 | Old BR14; fg-items ID3 | `forecast.run.shared.ts` | implemented |
| BR17 | An edit that removes a Prodev-created member, and a Projection delete (old BR17), move that item to the item Trash. An adopted item cannot leave (old BR25). No sheet sync (ID2, ID6) | Old BR17, BR26; ID6 | service | implemented |
| BR18 | The Prodev sign-off fingerprint hashes `item_id` for item Work Orders and corrections (rm-items BR14 pattern). The migration ends no sign-off | rm-items BR14 | sign-off content | implemented |
| BR19 | The Prodev wire identifies a member, a reference, and a component by item id and carries SKU and name; it has no slug (ID4). The Prodev bucket label in the PO Candidate shows the member SKUs ("Prodev · MAGNETISM · PW110E-MAG, V2E-MAG"); its wire key `fg_names` stays and holds the SKUs of the item members. "Termasuk Prodev" (`po/prodev-sources`) keeps `{ projection_id, name, finished }` and reads item-member Projections only | fg-items ID6; user, design r1 (2026-12-16) | contract, services | implemented |
| BR20 | Every Projection write takes its locks in one deadlock-free order: the `PRODUCTION_RECIPE_GRAPH` domain lock (when it writes a recipe) → Projection → Forecast Group → every existing item it touches (members and components together, one `lockItemsInOrder` pass by id) → unit conversions `FOR SHARE` by id; the loop check over all members of the write (`readReachableLoopEdges` + an in-memory graph check) runs before one batched recipe write (D09). This is the order of the item and recipe writers (`production/recipe/recipe.service.ts:51`, `lib/recipe-write.ts:36,50,238`) | Old BR19; design r1 (2026-12-16) | service | implemented |

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given an old member row (`fg_id`, no `item_id`) of an `OPEN` Projection, when Prodev lists Projections, then the old Projection does not show and the General supply has no reservation from it | `/prodev` | service test |
| AC2 | BR2 | Given a reference group with members A (ACTIVE) and B (ACTIVE, in Trash), when step 2 loads, then only A shows | `/prodev` | service test |
| AC3 | BR2 | Given a reference group whose member is `DISCONTINUE`, when Prodev saves with it as a reference, then 400 and nothing is written | `/prodev` | route test |
| AC4 | BR3 | Given reference item `PW110E-HOL` (size 110, category EDP, unit PCS, conversion C, z 1.65, lead time 2, reference distribution 40, distribution 35, safety 10, role MAIN_BOTTLE, "Rencanakan Pembelian" on, one supplier) and Step 1 gender `WOMEN`, when Prodev saves new item `PW110E-MAG` in group MAGNETISM, then the item exists with name MAGNETISM, gender `WOMEN`, status `NEW_LAUNCHING`, size 110, category EDP, unit PCS, conversion C, the same forecast params and role, group MAGNETISM, "Rencanakan Pembelian" off, and no supplier | `/prodev` | service test |
| AC5 | BR3 | Given a body that sends `size` or `category` for a new member, when Prodev saves, then 422 `VALIDATION_ERROR` (strict body) | API only | route test |
| AC6 | BR4 | Given reference `PW110E-HOL` and abbreviation `MAG`, when step 2 loads, then the suggested SKU is `PW110E-MAG`; for reference `DIFFUSER`, the suggestion is `DIFFUSER-MAG` (`prodev/internal/prodev.code.utils.ts:4-11`) | `/prodev` | logic test |
| AC7 | BR4 | Given an item in Trash with SKU `PW110E-MAG`, when Prodev saves a new member `PW110E-MAG`, then 400 at that row and no item is created | `/prodev` | route test |
| AC8 | BR5 | Given a Forecast Group of 3 `NEW_LAUNCHING` FG items, when Prodev adopts it, then the 3 items are members and the group keeps its id and name; with one ACTIVE member the group is not adoptable | `/prodev` | service test |
| AC9 | BR6 | Given reference item A with item issuance 40 (channel 1) + 60 (channel 2) in 2026-10 and 80 in 2026-11, and launch month 2026-12 with a 2-month window, when Prodev saves, then the sales copy of the new member is 100 for 2026-10 and 80 for 2026-11 | `/prodev/:id` | service test |
| AC10 | BR7 | Given reference item A with recipe lines bottle 1 PCS and KA 1 PCS KTP, when step 3 opens for a new member with an empty BOM, then the two lines show with the same units; after save, the item recipe of the member holds them | `/prodev` | service + UI test |
| AC11 | BR7, BR14 | Given a member item of an `OPEN` Projection, when an editor saves or deletes its recipe on the production recipe screen, then 409 (not 404) and the recipe is unchanged; in the recipe import that row has the result `error` | `/production/recipe` | route test |
| AC12 | BR9 | Given a member need of 100 in 2027-01 and its recipe line KA 1 PCS KTP with the KA conversion 1 KG = 232 PCS KTP, when the Prodev RM need loads, then KA need = 100 ÷ 232 KG, the same value that the S3b BOM helper gives for this input (no extra rounding in Prodev) | `/prodev/:id` | service test |
| AC13 | BR10 | Given component need 100, safety 10, and an approved Prodev Work Order of 30, then the Recommendation is 80; with a correction of 150 it is 120; after a second approved Work Order of 120 it is 0 | `/prodev/:id` | service test |
| AC14 | BR11 | Given an `OPEN` Projection, when Prodev saves a draft Work Order of 50 for item KA in 2027-01, then one `rm_work_orders` row has `item_id` KA, source PRODEV, the Projection id, and `rm_id` NULL | `/prodev/:id` | service test |
| AC15 | BR11 | Given a General and a Prodev Work Order of item KA for 2027-01, when PPIC saves or resets the General one in RM Recommendation, then only the General row changes | `/forecast/rm` | service test |
| AC16 | BR11 | Given a Prodev Work Order created by user U, when U approves it in the PO Candidate, then 403; in bulk approval the row is `FAILED` with `SELF_APPROVAL` | `/purchase/po/candidates` | route test |
| AC17 | BR12 | Given an approved General and an approved Prodev Work Order of item KA in 2027-01, when the PO Candidate opens, then both buckets show and the Prodev bucket names the Projection; add-to-draft makes one PO line with two allocations and the "Termasuk Prodev" label | `/purchase/po/candidates` | service + UI test |
| AC18 | BR13 | Given General need 500, stock 300, and an `OPEN` Projection with an approved Prodev Work Order of 100 on an `ORDERED` item PO line, when RM Recommendation loads, then the reservation is 100 and the result equals the result without that PO | `/forecast/rm` | service test |
| AC19 | BR13 | Given a finished Projection with an approved, unallocated Prodev Work Order of 100 in the horizon, then the finished supply is 100; on a `DRAFT` PO it is 100; once `ORDERED` it is 0 and Open PO is 100 | `/forecast/rm` | service test |
| AC20 | BR14 | Given a member item of an `OPEN` Projection, when an editor sets it ACTIVE, sets it Others (`PATCH /item/fg/others`), moves it to Trash (with or without its recipe), or changes its Forecast Group in the item screen, then 409 and nothing changes; in the FG item import that row has the result `error`; the item detail returns `prodev_projection` with the Projection id and name | `/item/fg` | route test |
| AC21 | BR15 | Given an `OPEN` Projection without draft Work Orders, when the lead finishes it, then every member item is ACTIVE and the Projection is `FINISHED`; a second finish → 409; with a draft Work Order the first finish → 409 | `/prodev/:id` | service + route test |
| AC22 | BR16 | Given a finished Projection with a sales copy of 100 for 2026-10 and no item issuance of the member for 2026-10, when the FG item run uses that month, then the history value is 100; after an item issuance of 70 for 2026-10, it is 70 | `/forecast` | service test |
| AC23 | BR17 | Given a Prodev-created member and an adopted member, when Prodev removes both in an edit, then 400 for the adopted one; removing only the created one moves that item to Trash | `/prodev` | service test |
| AC24 | BR18 | Given a valid Prodev sign-off over item Work Orders, when a Work Order quantity changes, then the sign-off reads STALE; after the S9 migration an old active sign-off over `rm_id` rows is not ended by the migration | `/prodev/:id` | service test |
| AC25 | BR19 | Given a Projection response, then each member has `item_id`, `sku`, `name` and no `slug`; a body with `fg_slug` → 422 | API only | shared schema + route test |
| AC26 | BR1, BR11 | Given an old Prodev Work Order with `rm_id`, when the PO Candidate opens, then it is not listed and cannot be allocated | `/purchase/po/candidates` | service test |
| AC27 | all | Given no `prodev:*` key, when the actor calls any Prodev endpoint, then 403; without a token, 401 | API only | route test |
| AC28 | BR1 | Given an old Projection whose members have only `fg_id`, when Prodev calls `GET /projections/:id`, `run`, `work-orders`, `finish`, or its sign-off, then 404; Forecast Settings still refuses to delete its Forecast Group, and the group is not adoptable | `/prodev/:id` | route test |
| AC29 | BR12, BR19 | Given an approved Prodev item Work Order of `PW110E-MAG` and `V2E-MAG` in Projection MAGNETISM, when the PO Candidate opens, then the bucket label is "Prodev · MAGNETISM · PW110E-MAG, V2E-MAG" | `/purchase/po/candidates` | service + UI test |

QA scope: report needed (joint with S9b): black box AC1–AC29, white box BR1–BR20.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Copied attributes from the client | The body sends `status`, `size`, `category`, `plan_purchase`, or `suppliers` for a new member | 422; the server copies from the reference | BR3, H02 | route test | implemented |
| AB2 | Recipe of a non-member `NEW_LAUNCHING` item through Prodev | A body names an item that is not a member of this `OPEN` Projection | 400; no recipe line written | BR7 | route test | implemented |
| AB3 | Double save of a Work Order | The same upsert with one `idempotency_key` sent twice or in parallel | One effect; the replay returns the first result | BR11, S11 | service test | implemented |
| AB4 | Self-approval | The creator of a Prodev Work Order approves it | 403 / `SELF_APPROVAL` | BR11, S14 | route test | implemented |
| AB5 | Old-row leak | An old `fg_id` member, sales copy, or `rm_id` Work Order exists | Not shown, not counted in supply, not a candidate | BR1, ADR 0029 | service test | implemented |
| AB6 | Race: finish and member edit | The finish and an item status edit of a member run in parallel | Lock order BR20; one wins, the other 409 or sees the final state | BR14, BR15, BR20 | held-lock test | implemented |

## Implementation notes (build 2026-12-16)

Records of the build ([plan](../../../plans/2026-12-16-item-s9a-prodev.md), CODE review [record](../../../reviews/2026-12-16-item-s9-code-be.md), [web record](../../../reviews/2026-12-16-item-s9-code-fe.md)). The rules above did not change.

- Edge E6 only (ADR 0030): `prodev/projection/projection.service.ts` imports `item/item-create.shared.ts` (`createFgItems`, batched). Edge E7 was dropped at design r1: the recipe write is the lane L helper `src/lib/recipe-write.ts` (`replaceRecipes` batched, `findBatchRecipeLoop` over all members of one save).
- The member guard helpers (`findOpenProdevMembers`, `assertNotOpenProdevMember`) live in `src/lib/recipe-write.ts`, because `item`, `production`, and `forecast` call them and must not import each other (A02, A08). Each writer locks its item rows first, then reads the `OPEN` membership (BR14, BR19); Forecast Settings locks the member items `FOR UPDATE` in id order before the read (security T16).
- Old Projections (members with `fg_id` only) answer 404 on every `/projections/:id…` route and the sign-off; `loadCounts` counts item Work Orders only (BR1).
- `approveItemWorkOrder` in Forecast RM accepts GENERAL item Work Orders only; a PRODEV or DISCONTINUE id answers 404 (S9b BR10).
- The Prodev supply in RM Recommendation converts PO line quantities to the item unit (`itemUnitQuantitySql`); in RM_ENGINE mode `need_buy` keeps the S3b rule (stock minus safety only, as for Open PO).
- Activity log descriptions strip control characters from SKUs and the group name (S26).
- Web: overlapping reference recipe copies for one row keep only the latest response (a request generation per row).

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | A removed Prodev item moves to the item Trash (soft delete) | Items use soft delete; history rows stay (ADR 0029) |
| H06 | Breaking contract change in `@erp/shared/prodev`: slug fields become item id and SKU | Only the web reads Prodev; both change in this branch (fg-items ID6) |
| S01 | No new permission key | The actions exist; only the data source changes |
| A02 | Prodev creates FG items through the batched helper `item/item-create.shared.ts` (edge E6, extracted from `item/item.service.ts` without a behavior change) and writes member recipes through `src/lib/recipe-write.ts` (lane L, no edge); both declared in ADR 0030; never through another feature's service | User design answer 2026-12-16; design r1 |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-12-16; slices-todo order 4 |
| C2 | Actors, permissions, scope | Clear | `permissions.ts:127-130`; no new key |
| C3 | Scope and non-goals | Clear | user Q1, Q2, 2026-12-16 |
| C4 | Rules and examples | Clear | BR1–BR20, AC1–AC29 |
| C5 | Data, lifecycle, delete strategy | Clear | ADR 0029; BR17 item Trash |
| C6 | States and transitions | Clear | Projection OPEN → FINISHED; item NEW_LAUNCHING → ACTIVE (BR15) |
| C7 | UX flow and list mode | Clear | screens unchanged in flow; wording FG/RM → item terms in design; list modes stay (existing screens) |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB6 |
| C9 | Integrations and background work | Clear | no sheet sync (ID2); no integration endpoint reads Prodev |
| C10 | Non-functional, privacy, compliance | Clear | member cap 20, BOM cap 100 (`PRODUCTION_RECIPE_MAX_LINES`, ID7); activity log on every write |
| C11 | Impact on modules and the contract | Clear | Codebase findings (readers list); breaking `prodev` contract (H06) |
| C12 | Terminology | Clear | item, SKU, FG item, RM item, Projection (`docs/product-context.md`, item README) |
| C13 | Completion signal | Clear | AC1–AC29; release gate with ID1–ID7 |

## Clarifications

### Session 2026-12-16

- Q: Scope of the job ("lanjutkan items migrasi, tinggalkan FG dan RM legacy")? → A: S9 only (Prodev and Forecast
  Discontinue). S5, S10, S11, S12 stay later slices.
- Q: Split? → A: one branch, two plans (S9a Prodev, S9b Discontinue), parallel BE tracks, one PR, one joint QA.
- Q: Who creates the new FG item of a Projection? → A: Prodev creates it (keeps 2026-11-06). Applied: BR3, BR4, Non-goals.
- Q: Where does the member BOM live? → A: the item recipe, owned by Prodev while `OPEN`. Applied: BR7, BR14, ID3.
- Q: Attributes copied from the reference item? → A: product data only (category, unit, conversion, size, gender,
  description, forecast params); "Rencanakan Pembelian" off, no supplier. Applied: BR3, AC4.
- Decision (no question, existing rules): old rows hidden (ADR 0029, BR1); finish sets ACTIVE (old BR13); Prodev
  supply restored (rm-items BR9 → BR13); seed restored (fg-items ID3 → BR16); sign-off on `item_id` (rm-items BR14 →
  BR18); removed item → Trash (old BR26 → BR17); member guards (old BR12 → BR14).

### Session 2026-12-16 (design)

- Q: How does Prodev reach the item create and the recipe write of other modules? → A: lane E, two new edges
  (E6 `prodev` → `item/internal`, E7 `prodev` → `production/recipe` write core), recorded in ADR 0030. Applied: SOP decisions, flow.md.
- Decision (ARC, precedent rm-items api): item identity `item_id` (UUID) on the wire; responses carry `sku`, `name`.

### Session 2026-12-16 (design r1 follow-up)

- Correction: the S9b Q4 option said items have no "Hitung per ukuran" (`use_size_calc`). That was wrong: item recipe
  lines keep it (`apps/api/prisma/schema.prisma:5163`) and S3b uses it. Q: use it in Prodev and Discontinue? → A: yes,
  as S3b; only the anchor group factor leaves. Applied: BR7, BR9, ID3.
- Q: Gender of a new Prodev FG item? → A: picked in Step 1 as today (old BR23), not copied per member. Applied: BR3, AC4.
- Q: Member BOM line cap (old 200, item recipe 100)? → A: 100, as every item recipe. Applied: BR7, ID3, ID7.
- Q: Prodev bucket label in the PO Candidate? → A: member SKUs; the wire key `fg_names` stays. Applied: BR19, AC29.

## Ready

Ready: 2026-12-16, user (Mikael, SA). The Definition of Ready holds (`feature-discovery` step 7).
Next: SA — the `ui.md` delta (`feature-design` step 6 part A): screen wording FG/RM → item terms, SKU in place of slug and code.

SA hand-off 2026-12-16 (Mikael, SA executor claude:claude-opus-5-5): self-review part A PASS — every answer of both
sessions is applied, no invented rule (0 ASSUMPTION), every AC is testable, `ui.md` has the Screen design decisions
before the Elements tables, every Elements row names its data, endpoint, key, and AC, and the permission matrix has no
empty cell. Open for ARC: none. Next: ARC (`api.md`, `data.md`, `flow.md`, ADR 0030 edges E6 and E7, plan).

## Open questions

- none
