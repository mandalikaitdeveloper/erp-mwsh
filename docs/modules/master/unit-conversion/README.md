# Master unit conversion

Status: implemented on `feature/uom-conversion` ([plan](../../../plans/2026-12-01-uom-conversion.md)); QA pending
Owner modules: backend `apps/api/src/modules/application/master/unit-conversion/` (new), `master/unit/` (delete check), `item/` (field and checks), the fraction helper in `apps/api/src/lib/`; contract `packages/shared/src/master/unit-conversion/` (new), `packages/shared/src/item/item.schema.ts`; frontend `apps/web/src/features/master/unit-conversion/` (new), `apps/web/src/features/master/unit/`, `apps/web/src/features/item/`
Base path: `/api/app/master/unit-conversion`
Files: [ui](ui.md) · [api](api.md) · [data](data.md) · [flow](flow.md)
Plans: [2026-12-01-uom-conversion](../../../plans/2026-12-01-uom-conversion.md)

## Purpose

Today a unit (`Unit`) is a label only. A **unit conversion** is a named, stacked set of units with
the factors between them, for example `KG → PACK → LEMBAR → PCS KTP`. An item can select one
unit conversion. Then the ERP can convert a quantity of that item from one unit to another
without a special setting per feature.

## Problem and impact

- **Problem.** Units carry no factor. A quantity in another unit is written as a hidden decimal.
  Example: the recipe line of KA-0.6MM in an FG `KTL-*` holds `0.003910`. The unit of KA-0.6MM is KG,
  but the number means "sheets per piece" (about 1/256). Read as KG, it is 2.8 times too large.
  The anchor group of Kertas Tester exists to repair this mismatch with its own conversion fields.
- **Who has it.** Master data editors, recipe editors, and the planners of the Kertas Tester
  Recommendation.
- **Outcome of this change.** A master data editor defines a unit conversion once, in the unit
  master. An item editor selects it on an FG item or an RM item. Any user can check a conversion
  ("Cek hitung"), and the item side panel shows each unit of the item in its base unit.
- **Outcome of the target (slice S3b, not this change).** Recipe lines use a unit of the
  component's conversion, so the KT recipe line holds `1 PCS KTx` of KA. The Kertas Tester
  Recommendation then needs no anchor group. The decisions for S3b are recorded in
  [item slices TODO → S3b](../../item/slices-todo.md#s3b--rm-recommendation-reads-items-migrate).
- **Success signal.** An editor creates the conversion "Absorb 0.6MM" (`5000 KG = 150 PACK`,
  `1 PACK = 100 LEMBAR`, `1 LEMBAR = 232 PCS KTP`, `1 LEMBAR = 256 PCS KTL`), selects it on the
  item KA-0.6MM, and "Cek hitung" shows `1 PCS KTP = 0,001437 KG`.
- **Non-goals.** See Scope → Out of scope.
- **Affected modules and data.** `master/unit` (new conversion data and screens; the unit delete
  check), `item` (FG and RM item form, detail, and contract). No change to `fg_recipe_items`,
  `production_recipe_lines`, forecast, purchase, or stock.

## Codebase findings

Discovery on `origin/staging` 1b53ef7c9, 2026-12-01.

- Exists: `Unit` has `id`, `slug`, and `name` only (`apps/api/prisma/schema.prisma:430-442`). No
  code converts between units. A PO keeps the unit as text only (`rm_uom_snapshot`,
  `schema.prisma:1970`).
- Exists: `Item.unit_id` is required, with FK `onDelete: Restrict` (`schema.prisma:3829,3848`).
  `ItemCategory` has `id`, `slug`, and `name` only (`schema.prisma:3871-3879`).
- Exists: the item import writes `unit_id` through a raw `INSERT … ON CONFLICT DO UPDATE` per chunk
  (`apps/api/src/modules/application/item/import/bulk/bulk.upsert.ts:168-193`), after the row
  classification (`item/import/import-classify.shared.ts`). The single item create and edit resolve
  the unit by name in `item/shared/item.shared.ts:292-300`. Both are callers of BR14.
- Exists: the unit delete checks only FG and RM references, not items
  (`apps/api/src/modules/application/master/unit/unit.service.ts:131-140,159-174`). A delete of a
  unit that an item uses hits the FK `Restrict`. [Likely] The API then answers 500, not 409.
- Exists: the unit list is a global lookup read without `requirePerm`; detail and writes use
  `master:unit:read`, `master:unit:create`, `master:unit:update`, `master:unit:delete`
  ([unit README](../unit/README.md) BR1, BR2).
- Exists: the anchor group stores the Kertas Tester conversion in its own fields:
  `reference_packs`, `reference_stock_quantity`, `units_per_pack`, `stock_per_anchor_unit`, and the
  member `yield_per_anchor_unit` ([anchor group README](../../forecast/anchor-group/README.md)
  BR5, BR16).
- Data (development database `flamboyan`, read-only queries by the author, 2026-12-01; context,
  not evidence: the dump is not committed):
  - Units: `Pcs`, `ML`, `KG`, `ROLL`. 63 KT RM use `Pcs`. KA-0.6MM and KA-0.4MM use `KG`.
  - KA recipe lines: KA-0.6MM at `0.004310` (1/232, 29 lines of KTP), `0.003910` (≈1/256, 29 lines
    of KTL), `0.001724` (1/580, 1 line of KTP-PEL); KA-0.4MM at `0.006944` (1/144, 4 lines of KTB).
    `0.003910` is not 1/256 (`0.00390625`): the decimal is already off by 0.1%.
  - Anchor group "Kertas Absorb 0.6MM": `140 pack = 5000 KG`, 100 sheets per pack. The user stated
    `5000 KG = 150 pack` on 2026-12-01. The difference is 7% per sheet.
  - Table `items` is empty.
- Practice: a unit can convert to another unit only inside the same category, by a stored ratio.
  Source: Odoo 18 documentation, "Units of measure",
  <https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/inventory/product_management/configure/uom.html>
  (search result summary, 2026-12-01).
- Practice: a material can have alternative units, each with a conversion to the base unit,
  stored as a numerator and a denominator. Source: SAP Help, "Entering Alternative Units of
  Measure", <https://help.sap.com/saphelp_46c/helpdata/en/c6/8b3756987e11d194f600a0c930e0da/content.htm>,
  and "Units of Measure", <https://help.sap.com/saphelp_46c/helpdata/en/ff/515f4349d811d182b80000e829fbfe/content.htm>
  (search result summary, 2026-12-01).
- Weak point found: one global chain per unit cannot hold the data. `Pcs` is used by many
  different goods, one sheet of KA-0.6MM gives 232, 256, or 580 pieces, and one sheet of KA-0.6MM
  and of KA-0.4MM have different weights. The user chose named conversions that an item selects
  (Clarifications Q7), which is the Odoo category model with branches.
- Recommendation: named unit conversions in the unit master, stacked as a tree from one base
  unit, each level entered as two numbers (`a <parent> = b <child>`) and computed exactly; an
  item selects at most one conversion whose base unit is the item unit.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Unit editor | Create a unit conversion | `master:unit:create` (exists) | global master data | implemented |
| Unit editor | Change a unit conversion | `master:unit:update` (exists) | global master data | implemented |
| Unit editor | Delete a unit conversion | `master:unit:delete` (exists) | global master data | implemented |
| Unit reader | Open the conversion screen, read one conversion, use "Cek hitung" | `master:unit:read` (exists) | global master data | implemented |
| Item editor | Select a conversion on an FG item or an RM item | `item:fg:write`, `item:rm:write` (exist) | global master data | implemented |
| Any active account | Read the conversion list for a picker | none (global lookup read, as the unit list) | global | implemented (user Q14) |
| Item editor | Read one conversion (the unit lines in the item side panel) | `item:fg:write` or `item:rm:write` (exist), besides `master:unit:read` | global | implemented (A6, user 2026-12-01) |

No new permission key (Clarifications Q8). A system position passes every permission check. Do
not use it to show a 403 or a hidden control.

## Scope

In scope:
- Unit conversion CRUD in the unit master: name, base unit, and levels with branches.
- "Cek hitung": a quantity in one unit of a conversion, shown in another unit of it.
- The conversion field on the FG item and RM item side panels, with the unit lines below it.
- The unit delete check also counts items and conversions.

Out of scope:
- Recipe lines with a unit (`production_recipe_lines`, `fg_recipe_items`). They come with S3b
  (user, Q4 "UOM saja dulu"). Changed 2026-12-07: `production_recipe_lines` gets the unit in Foundation F1 ([recipe README](../../production/recipe/README.md) BR37–BR48); `fg_recipe_items` stays out.
- Any change to forecast, the anchor group, RM Recommendation, purchase, QC, or stock. The anchor
  group stays as it is until S3b.
- The legacy FG and RM modules (`finish_goods`, `raw_materials`). They are removed in S12.
- Item CSV import, export, and print of the conversion (user Q17).
- A purchase unit field on the item. The S3b rounding needs it; S3b decides it. Changed 2026-12-07 (user): the purchase unit belongs to the S4 scope (PO lines, maybe supplier rows), because one supplier can sell one item in more than one unit ([slices-todo → S4](../../item/slices-todo.md)).
- Correction of the anchor group data (140 vs 150 packs). That is data work, not this change.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A unit conversion has a unique name and exactly one base unit. | user Q7 | DB unique + shared schema | implemented |
| BR2 | Each level adds one unit under one parent unit of the same conversion. The editor enters it as two numbers: `a <parent> = b <child>`, for example `5000 KG = 150 PACK`. Both numbers are stored as entered. | user Q5, Q6 | shared schema + DB CHECK | implemented |
| BR3 | A unit appears at most once in a conversion, the base unit included. So the levels form a tree, and no cycle exists. | derived from BR2 | DB unique + service | implemented |
| BR4 | A parent unit may have more than one child unit (branches). | user Q6 | service | implemented |
| BR5 | A conversion between two units of one conversion multiplies the ratios along the tree path between them. The server computes it with exact decimals and rounds only the shown result, half-up to 6 decimals, without trailing zeros. | SAP numerator/denominator practice; user Q15 | service | implemented |
| BR6 | A conversion from or to a unit that is not in the conversion is rejected. | derived from BR5 | service | implemented |
| BR7 | An FG item or an RM item selects at most one conversion. The item unit must equal the base unit of the conversion. | user Q11, Q5 ("UOM KA-* mungkin KG") | service | implemented |
| BR8 | An item without a conversion behaves as today: its unit is a label only. | user Q4 | — | implemented |
| BR9 | An editor may change the numbers and the levels of a conversion that items use. The change applies to the next read. The activity log keeps the old and the new values. | user Q9 | service + activity log | implemented |
| BR10 | A level that has child levels cannot be removed. Remove its children first. | derived from BR3 | service | implemented |
| BR11 | The base unit of a conversion that an item uses cannot change. | derived from BR7 | service | implemented |
| BR12 | A conversion that an item uses cannot be deleted (409). | user Q10 | service (D14) | implemented |
| BR13 | A unit that an item or a conversion uses cannot be deleted (409). This also closes the item gap of `unit.service.ts:131-140`. | finding + BR3, BR7 | service | implemented |
| BR14 | The item unit cannot change to a unit other than the base unit of its conversion. Clear the conversion first. | derived from BR7 | service | implemented |
| BR15 | "Cek hitung" takes a quantity, a source unit, and a target unit of one conversion, and shows the BR5 result. It saves nothing. | user Q12 | service | implemented |
| BR16 | The item side panel (RM form, FG Builder) shows each unit of the item's conversion as its value in the item base unit, by BR5. | user Q12, D4 | service + UI | implemented |
| BR17 | The conversion list uses infinite scroll and searches by name. | user Q13 | UI | implemented |
| BR18 | Each number of a level is above 0, at most 1,000,000,000, and has at most 6 decimals. A conversion holds at most 20 units, the base unit included. | user Q16 | shared schema + DB CHECK | implemented |
| BR19 | A conversion edit that removes a unit that a recipe line uses is refused with 409 `UNIT_IN_RECIPE_LINE`. Owned by the recipe module: [production recipe README](../../production/recipe/README.md) BR46 (F1). | user, 2026-12-07 (F1) | service | implemented (F1, [plan](../../../plans/2026-12-07-item-recipe-line-unit.md)) |

## Acceptance criteria

Example conversion "Absorb 0.6MM", base KG: `5000 KG = 150 PACK`, `1 PACK = 100 LEMBAR`,
`1 LEMBAR = 232 PCS KTP`, `1 LEMBAR = 256 PCS KTL`, `1 LEMBAR = 580 PCS KTP-PEL`.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR2, BR4 | Given the units KG, PACK, LEMBAR, PCS KTP, PCS KTL, PCS KTP-PEL. When the editor saves "Absorb 0.6MM" with the five levels above. Then it is stored, and the detail shows `5000 KG = 150 PACK` as entered. | conversion form | service + route test |
| AC2 | BR1 | Given "Absorb 0.6MM" exists. When another conversion is saved with the name "Absorb 0.6MM". Then 409 and nothing is stored. | conversion form | route test |
| AC3 | BR3 | Given the levels hold LEMBAR once. When a second level adds LEMBAR again, or adds KG under PACK. Then 422 and nothing is stored. | conversion form | shared schema + route test |
| AC4 | BR5, BR15 | Given "Absorb 0.6MM". When "Cek hitung" converts 1 PCS KTP to KG. Then the result is 5000 ÷ 150 ÷ 100 ÷ 232 = `0,001437` KG (exact 0,0014367816…). When it converts 1 PACK to KG. Then the result is `33,333333` KG. | Cek hitung | service test + UI test |
| AC5 | BR5 | Given "Absorb 0.6MM". When 562.500 PCS KTL is converted to LEMBAR. Then the result is `2.197,265625` LEMBAR. To KG, the result is `732,421875` KG. | Cek hitung | service test |
| AC6 | BR4, BR5 | Given "Absorb 0.6MM". When 1 PCS KTL is converted to PCS KTP (two branches). Then the result is 232 ÷ 256 = `0,90625` PCS KTP. | Cek hitung | service test |
| AC7 | BR6 | Given "Absorb 0.6MM" without the unit ML. When "Cek hitung" converts 1 ML to KG. Then 422 "Satuan tidak ada di konversi ini". | Cek hitung | route test |
| AC8 | BR7, BR16 | Given RM item KA-0.6MM with unit KG. When the editor selects "Absorb 0.6MM". Then the item is saved, and its side panel shows `1 PACK = 33,333333 KG`, `1 LEMBAR = 0,333333 KG`, `1 PCS KTP = 0,001437 KG`. | item side panel | route test + UI test |
| AC9 | BR7 | Given RM item KA-0.6MM with unit Pcs. When the editor selects "Absorb 0.6MM" (base KG). Then 422 on the conversion field and the item is unchanged. | item form | route test |
| AC10 | BR7 | Given FG item KTP-GOR with unit Pcs and a conversion with base Pcs. When the editor selects it. Then the item is saved. | item form | route test |
| AC11 | BR8 | Given an item without a conversion. Then its form, detail, list, import, and export behave as before this change. | item screens | existing tests stay green |
| AC12 | BR9 | Given KA-0.6MM uses "Absorb 0.6MM". When the editor changes `5000 KG = 150 PACK` to `5000 KG = 140 PACK`. Then the save succeeds, the next read of the item side panel shows `1 LEMBAR = 0,357143 KG`, and the activity log holds 150 and 140. | conversion form | service + route test |
| AC13 | BR10 | Given LEMBAR has the child PCS KTP. When a save removes the LEMBAR level only (its child row stays). Then 422 on the orphan row and nothing changes. When PCS KTP is removed first, then LEMBAR. Then both saves succeed. | conversion form | route test |
| AC14 | BR11 | Given KA-0.6MM uses "Absorb 0.6MM". When the editor changes its base unit to PCS. Then 409 and nothing changes. | conversion form | route test |
| AC15 | BR12 | Given KA-0.6MM uses "Absorb 0.6MM". When the editor deletes it. Then 409 "Konversi masih digunakan oleh item". After KA-0.6MM clears its conversion, the delete succeeds. | conversion list | route test |
| AC16 | BR13 | Given an item with unit ROLL. When the editor deletes ROLL. Then 409, not 500. Given a conversion with a level PACK and no item uses PACK. When the editor deletes PACK. Then 409. | unit screen | route test |
| AC17 | BR14 | Given KA-0.6MM uses "Absorb 0.6MM" (base KG). When the editor changes the item unit to Pcs. Then 422 on the unit field and the item is unchanged. | item form | route test |
| AC18 | BR17 | Given 60 conversions. When the list opens. Then the first page loads, and scrolling down loads the next page. When the search is "absorb". Then only matching names show. | conversion list | UI test |
| AC19 | BR18 | Given a level `0 KG = 150 PACK`, `-1 PACK = 100 LEMBAR`, `1.000.000.001 KG = 1 PACK`, or `0,0000001 KG = 1 PACK`. When it is saved. Then 422 and nothing is stored. Given 21 units. Then 422. | conversion form | shared schema test |

QA scope: report needed: black box AC1–AC19, white box BR1–BR18 (team mode).

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Write without permission | An active account without `master:unit:create`, `update`, or `delete` writes a conversion | 403; nothing changes | S01 | route test | implemented |
| AB2 | Double create | The same create is sent twice in parallel | One 201; the other 409 | D13 | parallel route test | implemented |
| AB3 | Delete while assign | A delete of a conversion and an item save that selects it run in parallel | Either the delete gets 409, or the item save gets 422; no item points to a deleted conversion (composite FK) | BR12, D14 | parallel service test | implemented |
| AB4 | Cross-scope read | Not applicable: a conversion belongs to no warehouse, outlet, or client scope | — | S09 | N/A | implemented |
| AB5 | Extreme numbers | Zero, negative, or out-of-bound numbers, or too many units | 422 | BR18 | shared schema test | implemented |
| AB6 | Cycle or duplicate | A level that repeats a unit or makes a cycle | 422 | BR3 | shared schema test | implemented |
| AB7 | Client-computed values | The body carries a computed factor or a converted result | 422 (strict schema); the server computes it | S10 | route test | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | Hard delete of a conversion, blocked while an item uses it; levels cascade | Configuration; no posted record reads it in this change; the activity log keeps the values |
| D12 | `version` on `unit_conversions`; `PUT` is one conditional update | Two editors on one conversion |
| D13 | Unique `lower(name)`, unique `(conversion_id, child_unit_id)`, CHECK on quantities and parent ≠ child, composite FK item → (conversion, base unit) | Every row-level invariant in the database; the tree shape needs the body and stays a service check |
| D14 | No explicit lock: the composite FK with `RESTRICT` decides the delete-vs-assign and base-change races; the FK error (P2003 or P2039, L395) maps to 409 or 422 | One constraint check is atomic in Postgres |
| D07, S12 | Exact `bigint` fractions in `apps/api/src/lib/`; the wire value is a decimal string | A conversion is a quantity; float arithmetic is forbidden |
| S01 | `GET /` is a global lookup read (user Q14), on `GLOBAL_LOOKUP_READ_ROUTES`; `GET /:id` takes `master:unit:read` or an item write key (A6) | The item form needs the picker and the unit lines |
| S10 | The server computes every value; a computed field in a body → 422 | AB7 |
| H06 | Additive only | No item consumer breaks |
| FD04 | Tab Konversi infinite scroll, page size 20 | User Q13 |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user request 2026-12-01; data findings |
| C2 | Actors, permissions, scope | Clear | user Q8, Q14 |
| C3 | Scope and non-goals | Clear | user Q4 ("UOM saja dulu"), Q1 |
| C4 | Rules and examples | Clear | BR1–BR18, AC1–AC19 |
| C5 | Data, lifecycle, delete strategy | Clear | user Q10 (block delete while used); hard delete of configuration rows, set in design |
| C6 | States and transitions | N/A | a conversion has no status |
| C7 | UX flow and list mode | Clear | user Q12, Q13 (infinite scroll), D1–D4; screens in [ui.md](ui.md) |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB7 |
| C9 | Integrations and background work | N/A | no job, sheet, storage, or integration API; item CSV out of scope (user Q17) |
| C10 | Non-functional, privacy, compliance | Clear | bounds user Q16; display user Q15; audit by activity log (BR9); no personal data |
| C11 | Impact on modules and the contract | Clear | `master/unit`, `item`; new `@erp/shared` schemas; item request and response gain a field (additive) |
| C12 | Terminology | Clear | new UI terms "Konversi satuan", "Satuan dasar", "Cek hitung" (user Q7, Q12); code term `unit conversion` |
| C13 | Completion signal | Clear | AC1–AC19 |

## Clarifications

### Session 2026-12-01

- Q1: Build the conversion on which master? → A: the new item master (`items`). (user)
- Q2: Where does the factor live? → A: in the unit master, as a stacked conversion
  ("UOM conversion multiple, bertumpuk"). (user)
- Q3: How is the KT recipe line written? → A: qty 1; the conversion from PCS of KT to KG of KA
  comes from the units. Recorded for S3b. (user)
- Q4: Scope of this branch? → A: the unit conversion only; recipes use units later. Add a note
  in the item docs. (user)
- Q4b: Fate of the anchor group? → A: remove it (in S3b); KT and KA must still group in the
  Kertas Tester forecast by another way. (user)
- Q4c: How do KT and KA group without the anchor group? → A: by item category. Recorded for S3b. (user)
- Q4d: Why does Kertas Tester have safety stock? → A (agent, from the anchor group README BR14):
  the group `safety_percentage` (default 25) copies the legacy formula; it is not the Others
  forecast. User: no tester-specific safety; standard item safety converts to KA through the
  units. Recorded for S3b. (user)
- Q4e: Rounding of the recommendation to whole sheets (BR19)? → A: round up to the purchase unit,
  as a general rule. Recorded for S3b. (user)
- Q5: How does the editor enter one level? → A: as on the note: `5000 KG = 150 pack`,
  `1 pack = 100 lembar`, `1 lembar = 232 pcs`; KA is bought in KG. (user)
- Q6: One sheet of KA-0.6MM gives 232, 256, or 580 pieces. → A: branches are allowed. (user)
- Q7: Where is the stack stored? → A: as a named conversion in the unit module; items select it. (user)
- Q8: Who may manage conversions? → A: the existing unit keys. (user)
- Q9: May a used conversion change? → A: yes; it applies to the next read. (user)
- Q10: Delete a conversion that an item uses? → A: reject with 409. (user)
- Q11: Which item types may select a conversion? → A: FG and RM. (user)
- Q12: What does the user see in this branch? → A: "Cek hitung" and the units on the item detail. (user)
- Q13: List mode of the conversion list? → A: infinite scroll. (user)
- Q14 (was ASSUMPTION A1): who reads the conversion list for a picker? → A: any active account,
  as a global lookup read without `requirePerm`, like the unit list. Detail and "Cek hitung" need
  `master:unit:read`. (user)
- Q15 (was ASSUMPTION A2): how many decimals does a shown result have? → A: 6, half-up, without
  trailing zeros. The server keeps the exact value. (user)
- Q16 (was ASSUMPTION A3): bounds of a level? → A: each number above 0, at most 1,000,000,000,
  at most 6 decimals; at most 20 units per conversion. (user)
- Q17 (was ASSUMPTION A4): item CSV import, export, and print with the conversion? → A: not in
  this change; the item form only. (user)


### Session 2026-12-01 (design, SA)

- D1: Where is the conversion list? → A: "jadikan 1 page saja". Read as: a second tab "Konversi"
  on the page `/master/unit`, beside "Satuan"; no new menu entry. (user; the author's reading,
  confirmed by the user in the start bundle, 2026-12-01)
- D2: Create and edit form? → A: a side panel (`Sheet`), one column. (user)
- D3: Where is "Cek hitung"? → A: in the conversion side panel, below the levels. (user)
- D4: Items have no detail screen. Where do the unit lines show? → A: in the item side panel
  (RM form, FG Builder steps Identitas and Tinjau), below the field "Konversi". (user)
- A5 (confirmed by the user in the start bundle, 2026-12-01): a level unit comes from the master unit list only. The level row cannot create
  a unit; the editor adds it in the tab "Satuan" first.
- A6 (confirmed by the user in the start bundle, 2026-12-01): the item editor (`item:fg:write` or `item:rm:write`) may read one conversion,
  so that the item side panel can show the unit lines. Q14 alone gives the picker list only. The
  global list also returns `unit_count` and `item_count` (no personal or business data).
- Design consequence (ARC, 2026-12-01): AC13 answers 422, not 409. The edit sends the whole tree,
  so a removed parent with a kept child is an invalid body (`api.md`).

## Ready

Ready: 2026-12-01, user — the Definition of Ready holds (`feature-discovery` step 7).
Next: ARC — `api.md`, `data.md`, `flow.md`, and the plan.

SA hand-off (2026-12-01, Mikael, SA executor `claude:opus-5-5` in this session):
- Self-review (`feature-design` step 6 part A): pass. Every user answer (Q1–Q17, D1–D4) is in the
  docs. Every BR has an AC; AC2, AC3, AC7, AC9, AC13–AC17, and AC19 are the negative cases. Every
  screen has a Screen flow entry and an `Elements` table; every row names its data. The
  permission matrix has no empty cell. The Screen design decisions table comes before `Elements`.
- Open for `ARC`: ASSUMPTION A5 (level units from the master list only) and A6 (item editors read
  one conversion); the exact-decimal method of BR5 under the rounding guard R013; the D14 lock for
  BR11, BR12, and AB3; the cursor shape of the infinite list.
- GitHub: milestone #57; phase issues SA #643, ARC #644, BE #645, FE #646, QA #647.

## Open questions

- Data: anchor group "Kertas Absorb 0.6MM" stores `140 pack = 5000 KG`; the user stated 150 packs.
  Owner: user. Blocks: nothing in this change; the correct value matters for S3b data entry.
