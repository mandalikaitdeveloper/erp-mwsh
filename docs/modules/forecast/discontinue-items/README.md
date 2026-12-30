# Forecast Discontinue on items (item slice S9b)

> **Since the Estimasi Pembelian job** (`docs/plans/2026-12-29-ppic-purchase-estimate.md`): the Kandidat WO page, its endpoints, the six candidate keys, and the old sign routes are removed. The unfinished legacy units move to the new flow at the release ([purchase-estimate README BR11–BR15](../purchase-estimate/README.md)). Text in this module folder about them is history.

Status: implemented on `feature/item-s9-prodev` ([plan](../../../plans/2026-12-16-item-s9b-discontinue.md)); QA pending
Owner modules: backend `apps/api/src/modules/application/forecast/discontinue/` (with `material/`, `sign-off/`), the Discontinue parts of `forecast/internal/sign-off/` and `purchase/po/candidates/`; contract `packages/shared/src/forecast/discontinue/`; frontend `apps/web/src/features/forecast/discontinue/`
Base path: `/api/app/forecast/discontinue`
Branch: `feature/item-s9-prodev` (from `staging` 67fd2b8bd), plan S9b beside S9a Prodev ([prodev items](../../prodev/items/README.md)); one PR, one joint QA (user, 2026-12-16)
Files: [ui](ui.md) · [api](api.md) · [data](data.md) · [flow](flow.md)
Behavior baseline: [plan 2026-11-11-forecast-discontinue](../../../plans/2026-11-11-forecast-discontinue.md) (old BR1–BR12) and [recipe-discontinue](../recipe-discontinue/README.md). A rule of those files that this file does not change keeps its text on items.

## Purpose

Forecast Discontinue plans the use-up of the components of `DISCONTINUE` FG items, not `finish_goods`. The screen,
routes, and menu change in place on `staging`. `discontinue_anchors` keeps its rows and gets an `item_id` key
(ADR 0029). Production gets the change at the final release, after the release gate (D5).

## Problem and impact

- **Problem.** Forecast Discontinue reads `finish_goods`, `fg_recipe_items`, `raw_materials`, `rm_stocks`, the old
  Open PO by `rm_id`, `supplier_materials`, and the anchor groups (`discontinue.read.shared.ts:19-62,124-137`,
  `discontinue.service.ts:47-131`). On `staging`, items are the planning source, so the screen shows old data only,
  its Work Orders never reach the item PO Candidate (po-qc-items BR4), and its RM notes are read-only
  (rm-items BR21).
- **Who has it.** PPIC planners (`forecast:rm:read`, `forecast:rm:adjust`, `forecast:rm:workorder-write`,
  `forecast:rm:finalize`) and purchase approvers.
- **Outcome.** A planner sees each `DISCONTINUE` FG item with its item recipe, sets an anchor (component item and
  quantity), reads the loss and material views on item stock, Open PO, and price, saves Discontinue item Work Orders,
  edits notes, signs the month, and exports the CSV.
- **Success signal.** On a production clone after the S12 script, need, loss, and recommendation per SKU and month of
  the `staging` build equal the `main` build, except the intended differences below.
- **Non-goals.** Prodev (S9a). Any change to the old FG and RM tables (S12). A period guard on the anchor save (old
  BR4 keeps "no period guard"). Organization isolation (S09).
- **Affected modules and data.** `forecast/discontinue`, `forecast/internal/sign-off`, `forecast/rm` notes (reader),
  `purchase/po/candidates`. Tables: `discontinue_anchors` (new `item_id` and anchor `item_id` keys, old rows kept),
  `rm_work_orders`, `rm_work_order_changes` (item key exists; source CHECK relaxed), `discontinue_work_order_batches`,
  `recommendation_sign_offs`, `rm_planning_notes` (item key exists). Readers: `items`, `production_recipe_lines`,
  item unit conversions, `item_stock_balances`, item PO lines, item suppliers, exchange rates.

### Weak points of the request

1. **The old formula uses a removed part.** Effective quantity = `quantity × (fg_size if use_size_calc) ×
   stock_per_anchor_unit` (`discontinue.calc.utils.ts:26-34`). Items have no anchor group (rm-items ID1). Item recipe
   lines keep `use_size_calc` (`apps/api/prisma/schema.prisma:5163`) and gain a unit per line (F1); S3b uses both
   (`lib/planning/recipe-bom.utils.ts:55-58`). Only `stock_per_anchor_unit` leaves (user, design r1). [Certain]
2. **A database CHECK blocks Discontinue Work Orders on items** (same as S9a weak point 4). [Certain]
3. **No data.** 0 `discontinue_anchors` in the development database (2026-12-16). [Certain]
4. **Stock changes meaning.** Old supply = operational stock + "Di QC" (GOOD and HOLD in a QC Warehouse) + Open PO
   (`discontinue.calc.utils.ts:78-88`, `forecast/internal/forecast.stock.shared.ts:150-160`). On items, stock = the live
   GOOD balance of every live Warehouse with role `STANDARD`, `QC_INCOMING`, or `IN_TRANSIT`
   (`forecast.stock.shared.ts:31,37-51`). So HOLD in QC stops counting and GOOD in transit starts counting. [Certain]
   Changed 2026-12-21 (QC back-merge BR16, user): HOLD in a QC Warehouse counts again, because a receipt posts HOLD in Gudang QC until the decision. REJECT and HOLD outside a QC Warehouse still do not count.

## Codebase findings

- Exists: `DiscontinueAnchor` (`apps/api/prisma/schema.prisma:1421`): `fg_id` → `finish_goods` (Restrict),
  `anchor_rm_id` → `raw_materials` (Restrict), quantity `Decimal(24,8)`, unique `(fg_id, month, year)`. No `item_id`. [Certain]
- Exists: the Discontinue FG filter `DISCONTINUE_FG_WHERE` and `COUNTED_RM_WHERE` (Others, deleted, and
  `EXCLUDED_FORECAST_RM_BARCODES` out) (`discontinue.read.shared.ts:19-33`); the recipe load joins `fg_recipe_items`,
  `finish_goods`, sizes, `raw_materials`, units, and anchor groups (`:50-62`); price from `supplierMaterial` and
  `exchangeRateHistory` (`:124-137`). [Certain]
- Exists: stock `loadOperationalRmStock` and `loadQcRmStock` (`forecast/internal/forecast.stock.shared.ts:89-101,151-160`),
  Open PO `fetchOpenPoQuantityMap` (`forecast/rm/internal/rm-open-po.shared.ts`). [Certain]
- Exists: Work Order save with skip reasons (period finalized, PO allocation, APPROVED), idempotency batch, change
  rows with `rm_id` (`material/material.service.ts:200-313`); finalized period lock on `rm_forecasts.rm_id`
  (`forecast/rm/internal/rm-work-order.shared.ts:81-94`); its item version `lockFinalizedItemPeriods` lives in
  `purchase/po/candidates/candidates.bulk-approve.shared.ts:9`, which `forecast` cannot import (A02); notes `readRmNotes` on `rm_planning_notes.rm_id` (`material.service.ts:95`,
  `rm-note.read.shared.ts:19-30`). [Certain]
- Exists: sign-off unit `{scope: DISCONTINUE, month, year}`; content reads `rm_work_orders.rm_id`
  (`sign-off-content.shared.ts:122-129`); RM_GROUP already hashes `item_id` (`:54,84-93`). [Certain]
- Exists: item replacements: `EXCLUDED_FORECAST_SKUS` (`@erp/shared/forecast/rm/planning-constants`, used in
  `sign-off-content.shared.ts:93`, `rm/note/note.service.ts:35`); the S3b BOM conversion
  (`lib/planning/recipe-bom.utils.ts`, whose `itemBomProduct` rounds its first argument, so it does not fit fractional
  anchors), the conversion readers `readLevels`, `conversionRatios`, `lineRatio` (`forecast/recipe/recipe-bom.item.shared.ts:82-116`)
  and `@erp/shared/lib/unit-ratio`; live item stock `loadLiveStockOfItems` (`forecast/internal/forecast.stock.shared.ts:71`);
  item Open PO (po-qc-items BR17); one preferred supplier per item (`schema.prisma:4729`) whose row holds its own
  `currency` (`:4716`). [Certain]
- Exists: the web anchor picker uses `recipe_rms` from `GET /forecast/discontinue/fg` (no options endpoint); the note
  cell is read-only "until slice S9" (`apps/web/src/features/forecast/discontinue/**/material-note-text.tsx:4`). [Certain]
- Exists: wire fields with slugs and codes: `fg_slug`, `fg_code`, `anchor.rm_slug`, `anchor_rm_slug`,
  `recipe_rms[].rm_slug`, `rm_code`, `breakdown[].fg_slug` (`packages/shared/src/forecast/discontinue/discontinue.schema.ts:40-190`). [Certain]
- Practice: ERP systems keep the BOM of a discontinued product so planning can use up the remaining components
  ([SAP Discontinued Parts](https://help.sap.com/SAPHelp_46c/helpdata/EN/f4/7d2bd444af11d182b40000e829fbfe/content.htm),
  [Oracle PeopleSoft Component Use Up](https://docs.oracle.com/en/applications/peoplesoft/financials-and-supply-chain-management/9.2.056/peoplesoft-manufacturing/component-use.html);
  sources of recipe-discontinue). The module already follows it. [Certain]

## Intended differences (release gate)

| ID | Old (`main`) | New (`staging`) | Source |
|---|---|---|---|
| ID1 | Effective quantity × FG size (`use_size_calc`) × `stock_per_anchor_unit` | Effective quantity = recipe line quantity × (FG size when `use_size_calc`), converted from the line unit to the component stock unit by the item unit conversion; no anchor group factor | User Q4 and design r1 correction (2026-12-16); rm-items ID1, ID6 |
| ID2 | Supply = operational stock + "Di QC" (GOOD and HOLD in QC) + Open PO | Supply = live GOOD balance (STANDARD, QC_INCOMING, IN_TRANSIT Warehouses) + HOLD in a QC Warehouse (changed 2026-12-21, QC back-merge BR16) + Open PO; no "Di QC" column | User Q4; rm-items ID4; user, 2026-12-21 |
| ID3 | Open PO from old PO lines (`rm_id`) | Open PO of the item (item PO lines, item unit) | po-qc-items BR17 |
| ID4 | Price from the active preferred `supplier_materials` row in the supplier currency | Price from the preferred item supplier row (`item_suppliers.currency`, live supplier only) | rm-items ID8 |
| ID5 | Excluded by RM barcode; Others RM out | Excluded by SKU (`EXCLUDED_FORECAST_SKUS`); Others items out | rm-items scope |
| ID6 | FG and RM identified by slug | Item id and SKU; no slug | fg-items ID6 |

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| PPIC | Read the FG, loss, and material views; export CSV; view the sign-off | `forecast:rm:read` | all | implemented (unchanged key) |
| PPIC | Save and reset an anchor | `forecast:rm:adjust` | all | implemented (unchanged key) |
| PPIC | Save Discontinue Work Orders | `forecast:rm:workorder-write` | all | implemented (unchanged key) |
| PPIC | Edit a material note; read its history | `forecast:rm:adjust` (edit), `forecast:rm:read` (history) (`forecast/rm/note/note.route.ts:17,24`) | all | implemented (unchanged keys) |
| PPIC lead | Sign and revoke the month | `forecast:rm:finalize` | all | implemented (unchanged key) |
| Purchase approver | Approve a Discontinue item Work Order in the PO Candidate; sign and revoke "Diketahui" on the month (`POST /sign-off/approver[/revoke]`) | `purchase:po:{fragrance,local,import}:candidate-approve` (any of them) | RM bucket of the category | implemented |

No new permission key.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A Discontinue FG item = an FG item with status `DISCONTINUE`, not in Trash, whose item recipe has one counted line or more (BR2) | Old BR1; user Q4 | service | implemented |
| BR2 | A recipe line is counted when its component item is not in Trash, not Others, and its SKU is not in `EXCLUDED_FORECAST_SKUS` (ID5) | Old BR3 | service | implemented |
| BR3 | Effective quantity of a line = the line quantity × (the FG item size when `use_size_calc` is on), converted from the line unit to the component stock unit by the component's unit conversion, in exact ratios before any rounding; lines of one component in one FG item are summed. The recipe write keeps every line unit inside its component's conversion (recipe BR46, BR47), so every line converts | User Q4 and design r1 (2026-12-16); rm-items ID6; old BR2 | service | implemented |
| BR4 | An anchor = one FG item, one counted component item of it with effective quantity > 0, and a quantity in the anchor item's stock unit, > 0 and ≤ 999,999,999 with at most 6 decimals; one per FG item and month (upsert). Old anchors (`fg_id`) never show or count | User Q6, 2026-12-16; old BR4; ADR 0029 | contract, service | implemented |
| BR5 | Equivalent FG = anchor quantity ÷ effective quantity of the anchor component. Need per component = equivalent FG × its effective quantity; round only the final need to 8 decimals. An anchor whose component is no longer counted is invalid: every need of that FG item is 0 and the row shows "Anchor tidak valid" | Old BR5 | calc utils | implemented |
| BR6 | Loss row per component: stock = max(0, live GOOD total of every live Warehouse, QC included, plus HOLD in a QC Warehouse; changed 2026-12-21, QC back-merge BR16); Open PO = max(0, item Open PO); need to buy = max(0, need − stock − Open PO); remaining = max(0, stock − need); values = quantity × unit price | Old BR6; ID2, ID3 | service | implemented |
| BR7 | Unit price = the item's preferred supplier price, converted to IDR by the latest valid exchange-rate snapshot for a foreign currency; no preferred supplier or no valid rate → null values and the row counts in `missing_prices` | Old BR7; ID4 | service | implemented |
| BR8 | Material row per component = Σ need of every valid anchor of the month; recommendation = max(0, total need − stock − Open PO), rounded half-up to 2 decimals; each row lists the FG item breakdown and the Discontinue Work Order of the month | Old BR8 | service | implemented |
| BR9 | Save writes Discontinue Work Orders with `item_id`, source DISCONTINUE, as DRAFT, by old BR9 (skip APPROVED, skip a PO allocation, skip a finalized item period with code `ITEM_PERIOD_FINALIZED`, delete a DRAFT with 0, idempotency batch). The body stays `{ month, year, idempotency_key }`; the server computes the rows. The source CHECK no longer limits `item_id` | Old BR9; S9a data | migration, service | implemented |
| BR10 | A Discontinue item Work Order never appears as General in RM Recommendation (old BR10) | Old BR10 | forecast RM service | implemented |
| BR11 | The item PO Candidate lists Discontinue item Work Orders of a submitted or released unit with the label "Discontinue", no correction, General approval rules (old BR11): list, approvers, bulk approve, and add-to-draft accept them. Old `rm_id` Discontinue Work Orders stay non-candidates | Old BR11; po-qc-items BR4 | purchase service, web | implemented |
| BR12 | Notes on a material row are the item RM notes with their rules (rm-notes BR1–BR9): edit and history return. Replaces rm-items BR21 (read-only until S9) | rm-items BR21 | web, service | implemented |
| BR13 | The Discontinue sign-off content reads item Work Orders only (`wo.item_id IS NOT NULL`) and hashes `item_id` (rm-items BR14 pattern). The migration ends no sign-off | rm-items BR14 | sign-off content | implemented |
| BR14 | The wire identifies FG items and components by item id and carries SKU and name; no slug (ID6). The CSV and the print view of the material tab (`apps/web/src/features/forecast/discontinue/discontinue-print.ts`) show "SKU" and "Nama" and no "Di QC" | fg-items ID6; old BR12 | contract, report, web | implemented |

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given FG items A (`DISCONTINUE`, recipe with bottle), B (`DISCONTINUE`, no recipe), C (ACTIVE, recipe), D (`DISCONTINUE`, in Trash), when the FG view loads, then only A shows | `/forecast/discontinue` | service test |
| AC2 | BR2 | Given FG item A whose only recipe line is component `FO-ALK` (excluded SKU), when the FG view loads, then A does not show | `/forecast/discontinue` | service test |
| AC3 | BR3, BR5 | Given FG item KTP-X with lines KA 1 PCS KTP (`use_size_calc` off; KA stock unit KG, conversion 1 KG = 232 PCS KTP) and bottle 1 PCS (`use_size_calc` off), and anchor KA 10 KG, then equivalent FG = 10 ÷ (1 ÷ 232) = 2,320 and bottle need = 2,320 PCS; with a line fragrance 0.1 ML and `use_size_calc` on for an FG item of size 30, its effective quantity is 3 ML and its need is 6,960 ML | `/forecast/discontinue` | calc utils test |
| AC4 | – | Removed (design r1): the recipe invariant (recipe BR46, BR47) makes an unconvertible line impossible | – | – |
| AC5 | BR4 | Given FG item A, when PPIC saves an anchor on a component that is not a counted line of A, then 400 and nothing is written; quantity 0 → 400 (the route passes 400 to `validate`, `discontinue.route.ts:29`) | `/forecast/discontinue` | route test |
| AC6 | BR4 | Given an old anchor (`fg_id`) for 2027-01, when the FG view loads for 2027-01, then that anchor does not show and gives no need | `/forecast/discontinue` | service test |
| AC7 | BR6 | Given bottle need 2,320, live GOOD stock 1,000 (800 in the main Warehouse + 200 in QC), and Open PO 500, then need to buy = 820 and remaining = 0; with price 1,000 IDR the purchase value = 820,000 | `/forecast/discontinue` | service test |
| AC8 | BR7 | Given a component whose preferred supplier is in USD and no valid rate, then the values are null and `missing_prices` = 1 | `/forecast/discontinue` | service test |
| AC9 | BR8 | Given two anchors whose bottle needs are 1,200.004 and 1,120.004 in 2027-01, stock 1,000, Open PO 0, then the recommendation = round(2,320.008 − 1,000, 2) = 1,320.01 | `/forecast/discontinue` | service test |
| AC10 | BR9 | Given recommendation 1,320.01 for bottle in 2027-01 and no Work Order, when PPIC saves, then one `rm_work_orders` row has `item_id` bottle, source DISCONTINUE, DRAFT, 1,320.01, `rm_id` NULL; a replay with the same key gives the same result | `/forecast/discontinue` | service test |
| AC11 | BR9 | Given an APPROVED Discontinue Work Order, a DRAFT one with a PO allocation, and a finalized item period, when PPIC saves, then each is skipped with its code | `/forecast/discontinue` | service test |
| AC12 | BR10 | Given a General and a Discontinue Work Order of one item and month, when PPIC opens RM Recommendation, then only the General one shows | `/forecast/rm` | service test |
| AC13 | BR11 | Given an approved Discontinue item Work Order of a submitted Discontinue unit, when the PO Candidate opens, then it shows with the label "Discontinue" and no correction action, and add-to-draft accepts it; an old `rm_id` one does not show | `/purchase/po/candidates` | service + UI test |
| AC14 | BR12 | Given item KA with a note for 2027-01, when PPIC opens the material view for 2027-01, then the note shows with its edit and history controls; an edit saves a revision | `/forecast/discontinue` | UI + route test |
| AC15 | BR13 | Given a valid Discontinue sign-off for 2027-01, when a Work Order quantity changes, then the sign-off reads STALE; an old `rm_id` Discontinue Work Order of 2027-01 does not change the fingerprint | `/forecast/discontinue` | service test |
| AC16 | BR14 | Given the FG view response, then rows have `item_id`, `sku`, `name` and no slug; the CSV has the SKU column and no `in_qc`; the print view shows "SKU", "Nama", and no "Di QC" | `/forecast/discontinue` | shared schema + report test + UI test |
| AC17 | all | Given a token without the key of each endpoint, then 403; without a token, 401 | API only | route test |

QA scope: report needed (joint with S9a): black box AC1–AC17 (AC4 removed), white box BR1–BR14.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Anchor on a foreign item | The body names a component outside the FG item's recipe; or `fg_item_id` names an unknown or RM item | 400 for the foreign component; 404 for the unknown or non-FG item (`discontinue.service.ts:108-109`); nothing written | BR4, H02 | route test | implemented |
| AB2 | Double save | The same Work Order save sent twice or in parallel | One effect; the replay returns the first result | BR9, S11 | service test | implemented |
| AB3 | Old-row leak | Old anchors and `rm_id` Discontinue Work Orders exist | Not shown, not counted, not candidates, not in the sign-off fingerprint | ADR 0029 | service test | implemented |
| AB4 | Export size | An export of every row | the existing table-report cap applies | S18 | existing report test | implemented |

## Implementation notes (build 2026-12-16)

Records of the build ([plan](../../../plans/2026-12-16-item-s9b-discontinue.md), CODE review [record](../../../reviews/2026-12-16-item-s9-code-be-discontinue.md), [web record](../../../reviews/2026-12-16-item-s9-code-fe-discontinue.md)). The rules above did not change.

- The anchor reset checks the FG item first, as the save does: an RM item, an FG item that is not `DISCONTINUE`, an item in Trash, or an unknown id answers 404 and deletes nothing (CODE review r1, AB1).
- The skip code of a finalized period is `ITEM_PERIOD_FINALIZED`, label "Periode material sudah difinalisasi"; `lockFinalizedItemPeriods` lives in `forecast/rm/internal/rm-work-order.shared.ts` and Purchase reaches it through edge E3.
- The CSV export checks its bound before any read: anchors + Work Orders that the read loads (the same filter), against the 50,000-row cap; the report transaction waits at most 55 s (below the 60 s request timeout). A SELECTED export renders only the selected ids, so it cannot pass the cap (AB4, security T9, CODE review r1–r2).
- Activity log descriptions strip control characters from SKUs (S26).
- Web: the Work Order save uses the outcome layer (`@/hooks/use-command-outcome`). The page owns the attempt slot, so an uncertain save keeps its key and payload across a tab switch; the dialog is read-only while uncertain and resends the same pair; a confirmed close discards the attempt. The loss dialog keeps the period of the row it opened with.
- Route tests of this module import the whole app; they ran only after the merge with the S9a track (42 pass).

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| H06 | Breaking contract change in `@erp/shared/forecast/discontinue`: slug fields become item id and SKU | Only the web reads it; both change on this branch |
| S01 | No new permission key | Same actions, new data source |
| A02 | Discontinue reuses the item BOM conversion, stock, Open PO, and price helpers from `src/lib/planning` or `forecast/rm/internal` shared files, never another feature's service | S3b pattern |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-12-16 |
| C2 | Actors, permissions, scope | Clear | existing keys; no new key |
| C3 | Scope and non-goals | Clear | user Q1 |
| C4 | Rules and examples | Clear | BR1–BR14, AC1–AC17 |
| C5 | Data, lifecycle, delete strategy | Clear | ADR 0029; anchor reset unchanged |
| C6 | States and transitions | Clear | Work Order DRAFT → APPROVED unchanged; sign-off VALID → STALE |
| C7 | UX flow and list mode | Clear | screen unchanged in flow; wording in design |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB4, AC4, AC11 |
| C9 | Integrations and background work | N/A | no job, no integration endpoint |
| C10 | Non-functional, privacy, compliance | Clear | export cap; activity log on every write |
| C11 | Impact on modules and the contract | Clear | Codebase findings; breaking contract (H06) |
| C12 | Terminology | Clear | item, SKU, component, anchor (`docs/product-context.md`, rm-items) |
| C13 | Completion signal | Clear | AC1–AC17; release gate ID1–ID6 |

## Clarifications

### Session 2026-12-16

- Q: Formula on items? → A: follow S3b: line unit by the item unit conversion, no anchor group or size factor; live
  GOOD stock with QC; item Open PO; preferred supplier price. Applied: BR3, BR6, BR7, ID1–ID4.
- Q: Unit of the anchor quantity? → A: the stock unit of the anchor item. Applied: BR4, AC3.
- Decision (no question, existing rules): old anchors hidden (ADR 0029); Work Orders and candidates on items
  (po-qc-items BR4); notes editable again (rm-items BR21); sign-off on `item_id` (rm-items BR14).

### Session 2026-12-16 (design r1 follow-up)

- Correction of Q4: the Q4 option said items have no `use_size_calc`. That was wrong: item recipe lines keep it
  (`apps/api/prisma/schema.prisma:5163`) and S3b uses it. Q: use the size factor in Discontinue? → A: yes, as S3b; only
  the anchor group factor leaves. Applied: weak point 1, BR3, ID1, AC3. The Q4 entry above stays as history.
- Decision (design r1, review F4): an unconvertible recipe line cannot exist (recipe BR46, BR47), so the rule and AC4
  are removed.

## Ready

Ready: 2026-12-16, user (Mikael, SA). The Definition of Ready holds (`feature-discovery` step 7).
Next: SA — the `ui.md` delta (`feature-design` step 6 part A): screen wording FG/RM → item terms, SKU in place of slug and code.

SA hand-off 2026-12-16 (Mikael, SA executor claude:claude-opus-5-5): self-review part A PASS — every answer of both
sessions is applied, no invented rule (0 ASSUMPTION), every AC is testable, `ui.md` has the Screen design decisions
before the Elements tables, every Elements row names its data, endpoint, key, and AC, and the permission matrix has no
empty cell. Open for ARC: none. Next: ARC (`api.md`, `data.md`, `flow.md`, ADR 0030 edges E6 and E7, plan).

## Open questions

- none
