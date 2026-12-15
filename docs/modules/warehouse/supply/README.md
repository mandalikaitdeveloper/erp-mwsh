# Warehouse supply

Status: implemented ([plan](../../../plans/2026-11-22-warehouse-transfer-scope-supply.md), branch `feature/warehouse-transfer`)
Owner modules: backend `apps/api/src/modules/application/warehouse/` (master service), contract `packages/shared/src/warehouse/`, frontend `apps/web/src/features/warehouse/`
Base path: `/api/app/warehouse`
Plans: [2026-11-22-warehouse-transfer-scope-supply](../../../plans/2026-11-22-warehouse-transfer-scope-supply.md)
Docs: [ui.md](ui.md), [api.md](api.md), [data.md](data.md), [flow.md](flow.md). Reader: [warehouse/transfer](../transfer/README.md) BR34, BR35

Revision 2026-11-28 (implemented on `feature/warehouse-ui-flow`, [ux-flow](../ux-flow/README.md)): "Dipasok dari" is read only; the relation is set only from the supplying Warehouse (ux-flow BR7, A1). "Outlet yang Disuplai" is edited only in Detail Gudang (ux-flow BR8–BR12, BR23–BR25); `supplied_from_warehouse_slugs` left the API (ux-flow api.md C2).

Revision 2026-12-15 (S4-2 scope addition, branch `feature/item-s4-2-qc`, Ready 2026-12-15, designed, plan [S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)): the main
Warehouse mark "Gudang Utama RM" and "Gudang Utama FG", and the rule that a main Warehouse is never the receiver of a
relation. Rows BR9–BR13, AC16–AC24, and AB7–AB9 are new. Reader: [po-qc-items](../../purchase/po-qc-items/README.md)
BR13, BR34, BR38, BR44. Status: implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)); the BR34 reader rows (shipment save, `Penyerahan` submit, `Terima Fisik` destination change) implemented ([S4-2b](../../../plans/2026-12-15-item-s4-2b-qc-warehouse.md)).

Revision 2026-12-04 (decision l, [item-stock S7c1 plan](../../../plans/2026-12-04-item-stock-s7c1.md)): a relation may join Warehouses of different types. BR2 drops the shared-type part, BR8 retires, and AC4, AC11, AC14, AC15, and AB6 change as their rows state. Status: planned (T29, T30).

## Purpose

A Warehouse records the Warehouses it gets stock from: "Dipasok dari". The relation is master
data of the Warehouse. A stock transfer may go only along it (transfer BR34). The relation is
independent of the Outlet supply (`outlet_warehouses`).

## Problem and impact

- Problem: a transfer can go from any `STANDARD` Warehouse to any other. Nothing records which
  Warehouse normally supplies which, so a maker can pick a wrong destination.
- Who has it: the Warehouse staff who make transfers, and the master data owner of the Warehouses.
- Outcome: each Warehouse lists "Dipasok dari" and "Gudang yang Dipasok" in Detail Gudang. The
  transfer form offers only supplied destinations.
- Success signal: for every new transfer, the destination is supplied from the source.
- Non-goals: DRP and outlet replenishment do not read the relation (user, 2026-11-22; PRD `idea`
  row "multi-echelon DRP"). No priority, lead time, or item list per relation. No stock movement
  document from a Warehouse to an Outlet (PRD `idea` row).
- Affected modules and data: `warehouse` (master service, detail screen), `warehouse/transfer`
  (route check, options), a new table `warehouse_supplies`.

## Codebase findings

- Exists: the Outlet supply relation `OutletWarehouse` (`outlet_warehouses`): primary key
  `(outlet_id, warehouse_id)`, a `priority`, `ON DELETE CASCADE` on the Outlet side and
  `ON DELETE RESTRICT` on the Warehouse side (`apps/api/prisma/schema.prisma:874-886`).
- Exists: the Outlet request carries `supply_warehouse_slugs` (1–20, no duplicates); the service
  resolves the slugs in one query, refuses a missing, trashed, or non-FG Warehouse with 400, and
  replaces every row on update (`packages/shared/src/outlet/outlet.schema.ts:21`;
  `apps/api/src/modules/application/outlet/outlet.service.ts:69-90`, `:194-204`).
- Exists: Detail Gudang reads the Outlets it supplies through `outlet_supplies` and shows them in
  "Outlet Yang Disuplai" (`apps/api/src/modules/application/warehouse/warehouse.service.ts:35-38`, `:54-64`;
  `apps/web/src/features/warehouse/components/detail.tsx:213`).
- Exists: a Warehouse soft delete is refused while it supplies an active Outlet, and the trash clean
  is refused while an Outlet row names it (`warehouse.service.ts:528-537`, `:589-592`).
- Exists: `PUT /api/app/warehouse/:slug` takes `RequestWarehouseSchema.partial()` and needs
  `warehouse:read` and `warehouse:update` (`apps/api/src/modules/application/warehouse/warehouse.route.ts:52-58`;
  access-scope BR6). The update locks its Warehouse rows `FOR UPDATE` before any check (`warehouse.service.ts:313-315`).
- Exists: the system Warehouse "Dalam Perjalanan" is hidden by `NOT_SYSTEM_WAREHOUSE`
  (`apps/api/src/modules/application/warehouse/warehouse.shared.ts:26`).
- Not found: a relation between two Warehouses.
- Practice: Odoo sets "Resupply From" on the receiving warehouse; one warehouse can be resupplied
  from several (Odoo 18, "Inter-warehouse replenishment",
  <https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/inventory/warehouses_storage/replenishment/resupply_warehouses.html>).
- Practice: SAP assigns the supplying plant through a special procurement key in the receiving
  plant, per material (SAP Help, "Customizing Settings for Multi-Plant/Site Planning",
  <https://help.sap.com/SAPHelp_46c/helpdata/EN/f4/7d2d8144af11d182b40000e829fbfe/content.htm>).
  [Likely] The ERP relation follows Odoo: per Warehouse, not per item.
- Recommendation: store the relation on the receiving Warehouse; edit it through the Warehouse
  request with two additive fields, one per side, as the Outlet does; no new key; no priority.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Reader of a Warehouse | See "Dipasok dari" and "Gudang yang Dipasok" in Detail Gudang | `warehouse:read` or `warehouse:read:<slug>` (exists) | the Warehouses it can read | implemented |
| Master data owner ("Kelola master") | Change "Dipasok dari" or "Gudang yang Dipasok" | `warehouse:update` with `warehouse:read` (exists) | all only (access-scope BR6) | implemented |
| Transfer maker | Use the relation as the allowed route | `warehouse:transfer:write` (exists) | transfer BR29 | implemented |

A system position passes every permission check. Do not use it to show a 403 or a hidden
control.

## Scope

In scope:
- The relation "B dipasok dari A" between two `STANDARD` Warehouses, many-to-many.
- Two sections of Detail Gudang, each with its own edit dialog.
- The guards of soft delete, trash clean, and a role change.

Out of scope:
- DRP, outlet replenishment, and the Forecast: they do not read the relation.
- A priority or a default source per relation (ASSUMPTION A3).
- A Warehouse to Outlet shipment document (user clarification 2026-11-22).
- Organization or tenant isolation (S09).

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A Warehouse records the Warehouses it is supplied from ("Dipasok dari"). One Warehouse may be supplied from several, and may supply several. | user 2026-11-22 (B); Odoo "Resupply From" | service, DB | implemented |
| BR2 | Both Warehouses of a relation differ, have the `STANDARD` stock role, and are not in the trash. The system Warehouse never appears. A relation may join Warehouses of different types (item transfers cross types, item-stock BR12; decision l of docs/plans/2026-12-04-item-stock-s7c1.md). | user 2026-11-22 (B); ASSUMPTION A1 (superseded by decision l, 2026-12-04) | service, DB CHECK (differ) | implemented (docs/plans/2026-12-04-item-stock-s7c1.md, T29 `85c5f0b87`) |
| BR3 | A holder of `warehouse:update` with the scope "Semua gudang" sets the relation from either Warehouse: "Dipasok dari" on the receiving one, "Gudang yang Dipasok" on the supplying one. A save replaces every relation of that side. A create makes no relation (A7). | user 2026-11-22 (B); access-scope BR6; Outlet `supply_warehouse_slugs` | route, service | implemented; changed by ux-flow BR7: only "Gudang yang Dipasok" sets it (implemented) |
| BR4 | Detail Gudang shows both lists to every reader of the Warehouse. A related Warehouse outside the reader's scope shows its name and type as text, without a link. | user 2026-11-22 (B); ASSUMPTION A2 | service, web | implemented |
| BR5 | A Warehouse with a relation cannot be moved to the trash; the message names the related Warehouses. The trash clean refuses a Warehouse that a relation names. A restore brings back no relation. | user 2026-11-22 (B: "consistent with the outlet supply rows"); `warehouse.service.ts:308-317` | service, DB (`ON DELETE RESTRICT`) | implemented |
| BR6 | A Warehouse with a relation cannot change its stock role away from `STANDARD`. | BR2 | service | implemented |
| BR7 | The Warehouse relation and the Outlet supply are independent. A Warehouse may supply Warehouses and Outlets at once; a change of one never changes the other. | user clarification 2026-11-22 | service, web | implemented |
| BR8 | A Warehouse cannot remove a type while a remaining relation partner would then share no type with it. The refusal names those partners. | BR2; DESIGN review r2 S2-F1 | service | retired (decision l, 2026-12-04) |
| BR9 | A Warehouse may hold the main mark of one Warehouse type: "Gudang Utama RM" (RAW_MATERIAL) or "Gudang Utama FG" (FINISH_GOODS). At most one Warehouse holds each mark, and a Warehouse holds at most one mark, also when its type list has both types. The holder is a live `STANDARD` Warehouse whose type list includes the type of the mark. A request that breaks this is refused with 422, and nothing changes | User, 2026-12-15 (S4-2 scope addition point 2: "exactly one main RM and one main FG"; "not both") | service, DB | implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)) |
| BR10 | A holder of `warehouse:update` with the scope "Semua gudang" sets a mark in Detail Gudang. A set on Warehouse B moves the mark from its holder A in one transaction, so two holders never exist, also for two parallel requests. After the first set, a mark is never removed without a new holder. Each set writes the activity log of both Warehouses | User, 2026-12-15 (point 2: atomic move); BR3; access-scope BR6; precedent `sampling-standard.service.ts:195-199` | route, service, DB | implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)) |
| BR11 | The migration sets no mark and changes no Warehouse row. Until the administrator sets a mark, the Purchase saves that need it are refused ([po-qc-items](../../purchase/po-qc-items/README.md) BR34) | User, 2026-12-15 (point 2); data-preserving migration | DB | implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)) |
| BR12 | A main Warehouse supplies other Warehouses and outlets, but it is never the receiver of a relation. A relation save that names a main Warehouse as the receiver, from either side, is refused with 400 `WAREHOUSE_SUPPLY_INVALID`, and no relation changes. A mark set on a Warehouse that has "Dipasok dari" rows is refused with 409 `WAREHOUSE_HAS_SUPPLY`, with the supplier names. So no GOOD transfer goes into a main Warehouse (transfer BR34). Inbound paths without a relation stay: REJECT and RETURN on the reverse route (item-stock BR71), outlet RETURN (item-stock BR78), and `Penyerahan` from the QC Warehouse (po-qc-items BR38) | User, 2026-12-15 (point 3) | service | implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)) |
| BR13 | A main Warehouse cannot move to the trash, remove the type of its mark, or change its stock role; each is refused with 409, with the message to move the mark first | User, 2026-12-15 (point 2: "exactly one"); BR5, BR6 pattern | service | implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)) |

## Acceptance criteria

Example data: Warehouses A, B, and C (RM, `STANDARD`), F (FG only, `STANDARD`), Q (RM,
`QC_INCOMING`), and the system Warehouse `dalam-perjalanan`. Outlet O1 is supplied from A
(`outlet_warehouses`). The administrator holds `warehouse:read` and `warehouse:update`.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR3 | Given no relation, when the administrator sets "Dipasok dari" of B to A, then B shows "Dipasok dari: A" and A shows "Gudang yang Dipasok: B" | `/warehouse/b` | route test, QA black box |
| AC2 | BR1, BR3 | Given B supplied from A, when the administrator sets "Gudang yang Dipasok" of A to B and C, then B and C each show "Dipasok dari: A". When the administrator then sets it to none, then neither shows A | `/warehouse/a` | route test |
| AC3 | BR2 | Given A, when "Dipasok dari" of A names A, Q, `dalam-perjalanan`, a trashed Warehouse, or a slug that does not exist, then 400 `WAREHOUSE_SUPPLY_INVALID` and no relation changes. When it names B twice, then 422 `VALIDATION_ERROR` | `/warehouse/a` | route test |
| AC4 | BR2 | Given F (FG only) and B (RM only), when "Dipasok dari" of B names F, then 200 and B shows "Dipasok dari: F". RM and FG Warehouses may be related (decision l, 2026-12-04). | `/warehouse/b` | service test |
| AC5 | BR3 | Given a token with `warehouse:read:b` and `warehouse:update` (a Role saved before access-scope BR17), or with `warehouse:read` only, when it sets "Dipasok dari" of B, then 403 and no relation changes | – | route test |
| AC6 | BR5 | Given B supplied from A, when the administrator moves A or B to the trash, then 409 `WAREHOUSE_HAS_SUPPLY` with the other name in the message. After the relation is removed, the trash move succeeds; a restore of A shows no relation | `/warehouse/a` | route test |
| AC7 | BR6 | Given C supplied from A and no stock history at C, when the administrator changes the stock role of C to `QC_INCOMING`, then 409 `WAREHOUSE_HAS_SUPPLY` and C keeps `STANDARD` | `/warehouse/c` | service test |
| AC8 | BR7 | Given A supplies O1 and B, when Detail Gudang A opens, then "Outlet Yang Disuplai" lists O1 and "Gudang yang Dipasok" lists B. When the administrator sets "Gudang yang Dipasok" of A to none, then O1 stays | `/warehouse/a` | UI test, QA black box |
| AC9 | BR4 | Given B supplied from A and a reader with only `warehouse:read:b`, when it opens Detail Gudang B, then "Dipasok dari" shows A as text without a link, and no "Ubah" button shows | `/warehouse/b` | UI test |
| AC10 | BR4 | Given the reader of AC9, when it opens Detail Gudang A, then 404 (access-scope BR4) | `/warehouse/a` | route test |
| AC11 | BR2, BR6 | Given B with no relation and no stock history, when one request sets the stock role of B to `QC_INCOMING` and "Dipasok dari" to A, then 400 `WAREHOUSE_SUPPLY_INVALID` and B is unchanged. | `-` | service test |
| AC12 | BR6 | Given C supplied from A only and no stock history at C, when one request clears "Dipasok dari" of C and sets its stock role to `QC_INCOMING`, then 200, C has no relation, and its role is `QC_INCOMING`. When the request sets the role and keeps the relation, then 409 `WAREHOUSE_HAS_SUPPLY` | `-` | service test |
| AC13 | BR3 | Given A and B, when a create request for a new Warehouse holds `supplied_from_warehouse_slugs`, then the Warehouse is created with no relation (A7) | `/warehouse` | route test |
| AC14 | BR8 | Retired (decision l, 2026-12-04). Given B (RM and FG) supplied from A (RM only), when a request sets the type of B to FG only, with no relation field, then 409 `WAREHOUSE_HAS_SUPPLY` naming A, and B keeps RM and FG. When the request also sets "Gudang yang Dipasok" of B to F (FG) and keeps "Dipasok dari", then the same 409 | `-` | service test |
| AC15 | BR8 | Retired (decision l, 2026-12-04). Given A and B (both RM and FG) and B supplied from A, when one request sets A to RM only and a parallel request sets B to FG only, then one commits and the other gets 409 `WAREHOUSE_HAS_SUPPLY`; A and B still share a type | `-` | service test (held-lock race) |

Example data for AC16–AC24 (S4-2): A and B (RM, `STANDARD`), C (RM, `STANDARD`), F and G (FG, `STANDARD`), H (RM and
FG, `STANDARD`), Q (the QC Warehouse). No mark is set unless the row says so.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC16 | BR9, BR10 | Given no main RM, when the administrator sets "Gudang Utama RM" on A, then A shows the mark; when the administrator then sets it on B, then B shows it, A does not, and exactly one Warehouse holds it | `/warehouse/b` | route test, QA black box |
| AC17 | BR9 | Given F main FG, when the administrator sets "Gudang Utama FG" on A (RM only), "Gudang Utama RM" on Q, or "Gudang Utama RM" on a trashed Warehouse, then 422 each; given H main FG, when the administrator sets "Gudang Utama RM" on H, then 422 and H keeps only the FG mark | `/warehouse/a` | route test |
| AC18 | BR10 | Given A main RM, when two administrators set "Gudang Utama RM" on B and on C at the same time, then both commit one after the other, and exactly one of B and C holds the mark at the end | – | service test (held-lock race) |
| AC19 | BR10 | Given A main RM, when the administrator removes the mark from A without a new holder, then 422, and A keeps it; a token with `warehouse:read:a` and `warehouse:update` gets 403 | `/warehouse/a` | route test |
| AC20 | BR12 | Given A main RM, when the administrator sets "Gudang yang Dipasok" of C to A, then 400 `WAREHOUSE_SUPPLY_INVALID`, and no relation changes; when the administrator sets "Gudang yang Dipasok" of A to C, then 200, and C shows "Dipasok dari: A" | `/warehouse/c` | route test |
| AC21 | BR12 | Given B supplied from C, when the administrator sets "Gudang Utama RM" on B, then 409 `WAREHOUSE_HAS_SUPPLY` naming C; after the relation is removed, the set passes | `/warehouse/b` | route test |
| AC22 | BR12 | Given A main RM and C supplied from A, with FG item X at C in REJECT 5 and GOOD 5, when a user creates a transfer from C to A with one REJECT line of 5, then it passes (item-stock BR71); a transfer from C to A with a GOOD line is refused with 400 `STOCK_TRANSFER_ROUTE_INVALID` | `/warehouse/transfer` | service test |
| AC23 | BR13 | Given A main RM, when the administrator moves A to the trash, removes RAW_MATERIAL from A, or changes its stock role, then 409 each, and A is unchanged; after the mark moves to B, the trash move of A passes when no other rule refuses it | `/warehouse/a` | route test |
| AC24 | BR11 | Given A, B, F, and Q before the migration, when the migration runs, then no Warehouse holds a mark, and every other column keeps its value | – | migration test |

QA scope: report needed: black box AC1–AC15, white box BR1–BR8 (in the transfer QA report
`docs/qa/2026-11-22-warehouse-transfer.md`, one branch).

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Scoped master write | A Role with `warehouse:read:b` and `warehouse:update` sends `supplied_from_warehouse_slugs` for B | 403 at the route; no row changes | BR3, access-scope BR6 | `warehouse.supply.routes.test.ts` (AB1) | implemented |
| AB2 | System Warehouse in a route | The body names `dalam-perjalanan` or a `QC_INCOMING` Warehouse | 400 `WAREHOUSE_SUPPLY_INVALID` | BR2 | `warehouse.supply.service.test.ts` (AB2) | implemented |
| AB3 | Removal race | A relation removal and a transfer create on the same pair run in parallel | The transfer either sees the relation and commits first, or waits and gets 400 `STOCK_TRANSFER_ROUTE_INVALID`; never a transfer on a removed route | BR1, transfer BR34, D14 | `transfer.route-check.service.test.ts` → held-lock race (AB3) | implemented |
| AB4 | Cross-scope read | A reader with only `warehouse:read:b` requests Detail Gudang A to read its relations | 404 `NOT_FOUND`; A is not listed as a link | BR4, access-scope BR4 | `warehouse.supply.routes.test.ts` (AB4) | implemented |
| AB5 | Parallel side edits | Two administrators save "Gudang yang Dipasok" of A and "Dipasok dari" of B at once | Both saves lock A and B in sorted id order; the second runs after the first; no unique error reaches the user | BR3, D14 | `warehouse.supply.service.test.ts` → parallel edits (AB5) | implemented |
| AB6 | Parallel type narrowing | Two administrators narrow the types of A and B, which supply each other, at the same time | No refusal (decision l, 2026-12-04). The partner rows stay locked with the edited row in sorted id order, so the two updates run one after the other. Both updates commit | BR8, D14 | `warehouse.supply.service.test.ts` → type race (AB6), changed by T29 | implemented (docs/plans/2026-12-04-item-stock-s7c1.md, T29 `85c5f0b87`) |
| AB7 | Two main Warehouses | Two administrators set one mark on two Warehouses at once, or a request sets both marks on one Warehouse | One holder per mark and one mark per Warehouse | BR9, BR10, D14 | AC17, AC18 | implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)) |
| AB8 | GOOD into a main Warehouse by a relation | A relation save names a main Warehouse as the receiver, so a GOOD transfer can go into it | 400 `WAREHOUSE_SUPPLY_INVALID`; no relation | BR12 | AC20 | implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)) |
| AB9 | Main Warehouse lost | The main Warehouse goes to the trash or loses its type, and Purchase has no destination | 409; the mark moves first | BR13 | AC23 | implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)) |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | Relation rows are hard-deleted when a save replaces them; the activity log of the Warehouse update records the change. A Warehouse with a relation cannot go to the trash (BR5) | A relation is a link, not a document; same as `outlet_warehouses` |
| H06 | Two optional request fields on the update and two optional response fields on the detail; no new route; the create does not change (A7) | Additive; mirrors the Outlet `supply_warehouse_slugs` (`api.md`) |
| S01 | No new key; `warehouse:update` with `warehouse:read` | user 2026-11-22 (B); access-scope BR6 |
| S05 | Reads follow the Warehouse scope of the detail; a related Warehouse outside the scope shows as text | A2 |
| D12, D14 | A relation save locks the edited Warehouse and every Warehouse it names `FOR UPDATE` in sorted id order before it reads or writes rows | The transfer route check holds `FOR SHARE` on the same rows (`flow.md`) |
| A02 | The transfer reads `warehouse_supplies` with its own query; the Warehouse service owns the writes | No cross-feature service import |
| D10 | At most 50 Warehouses per side in one request (ASSUMPTION A4) | Bounded request (S22) |
| D13 (S4-2) | One column `main_kind WarehouseType?`, partial unique per type, CHECK holder live `STANDARD` with the type ([data.md](data.md#main-mark-s4-2)) | "A Warehouse is main for one type only" fits one column without an extra CHECK |
| D12, D14 (S4-2) | `POST /warehouse/:slug/main` locks the target and the holder `FOR UPDATE` in sorted id order and retries when the holder changed; readers take `FOR SHARE` ([flow.md](flow.md#main-mark-move-s4-2)) | Atomic move, sampling-standard precedent |
| S01 (S4-2) | No new key: `warehouse:update` with `warehouse:read`, all scope | BR10, access-scope BR6 |
| H06 (S4-2) | Additive: one route, one optional response field `main_kind` | No client breaks |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-11-22 (B) |
| C2 | Actors, permissions, scope | Clear | user 2026-11-22 (B: `warehouse:update`, no new key); access-scope BR6 |
| C3 | Scope and non-goals | Clear | user 2026-11-22 (DRP, outlet clarification) |
| C4 | Rules and examples | Clear | BR1–BR8, AC1–AC15; S4-2: BR9–BR13, AC16–AC24 (user, 2026-12-15) |
| C5 | Data, lifecycle, delete strategy | Clear | user (B: decide soft delete, restore, clean like the outlet rows); BR5; `data.md` |
| C6 | States and transitions | N/A | A relation has no status |
| C7 | UX flow and list mode | Clear | `ui.md`; no list screen |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB9 |
| C9 | Integrations and background work | N/A | No job, sheet, or integration API change; the integration Warehouse reply does not change |
| C10 | Non-functional, privacy, compliance | Clear | No personal data; A2 |
| C11 | Impact on modules and the contract | Clear | Codebase findings; `api.md` → Contract changes |
| C12 | Terminology | Clear | "Dipasok dari", "Gudang yang Dipasok" (user) |
| C13 | Completion signal | Clear | AC1–AC24 |

## Clarifications

### Session 2026-11-22 (scope and supply)

- Q: Which relation limits the destination of a transfer? → A: A new master relation Warehouse to
  Warehouse, "Dipasok dari", like Odoo "Resupply From" and the SAP supplying plant. It is stored on
  the receiving Warehouse ("B dipasok dari A"), many-to-many, never the same Warehouse, both
  `STANDARD`; the system Warehouse never appears. (user)
- Q: Where is it shown and who edits it? → A: Detail Gudang shows "Gudang yang Dipasok" and "Dipasok
  dari"; `warehouse:update` edits them, with the all-Warehouse scope (access-scope BR6, BR17); no
  new key. (user)
- Q: What happens to the relation rows at soft delete, restore, and clean? → A: Decide it,
  consistent with the Outlet supply rows. (user) The design: BR5.
- Q: Do DRP and outlet replenishment change? → A: No; a PRD idea row "multi-echelon DRP". (user)
- Clarification (user, 2026-11-22): "Jadi bisa juga Gudang A itu kirim ke Gudang B dan kirim ke
  beberapa Outlet juga." A Warehouse may supply Warehouses and several Outlets at once; the two
  relations are independent (BR7). No Warehouse to Outlet shipment document exists; it stays out of
  scope as a PRD `idea` row.
- Decision (author): the API shape is two additive fields on the Warehouse update request,
  `supplied_from_warehouse_slugs` and `supplies_to_warehouse_slugs`, and two additive fields on the
  detail response. The create does not take them (A7). Reason: the Outlet request does the same (`supply_warehouse_slugs`); the
  Warehouse update already owns the row lock and the activity log; the two Detail Gudang dialogs
  are its consumers; no route or key is added. A sub-resource would add a route and repeat the
  guards of the update.
- Decision (author): both sides are editable. Reason: the transfer form tells the maker to set
  "gudang yang dipasok" in Detail Gudang, which is the source side, and the data is stored on the
  receiving side.
- ASSUMPTION A1 (superseded by decision l, 2026-12-04): the two Warehouses share at least one type; otherwise no transfer could use the
  relation (transfer BR3). Kept as history.
- ASSUMPTION A2: a related Warehouse outside the reader's scope shows its name and type as text; a
  transfer of the reader shows the same names (transfer A18).
- ASSUMPTION A3: a relation has no priority and no order, unlike the Outlet relation; the transfer
  needs only "allowed or not".
- ASSUMPTION A4: at most 50 Warehouses per side in one request; a duplicate slug is a 422.
- ASSUMPTION A5: a relation save has no `expected_version`; the last save wins, like every other
  field of the Warehouse update.
- ASSUMPTION A6: the stock role guard (BR6) answers 409 `WAREHOUSE_HAS_SUPPLY`; the soft delete and
  the clean use the same code.
- ASSUMPTION A7 (DESIGN review r1 S1-F2): `POST /api/app/warehouse` takes no relation field. The
  relation is set in Detail Gudang after the create. A create with partners would need its own
  partner locks and checks for one rare case.
- ASSUMPTION A8 (DESIGN review r1 S1-F3, r2 S2-F1): the relation checks of an update use the next
  state of the request (`stock_role`, `type`) and the relations that remain after it (`flow.md` →
  Relation save). A removed type is checked against every remaining partner, also in a request
  without a relation field (BR8). The type part of A8 is retired (decision l, 2026-12-04).

### Session 2026-12-15 (S4-2 main Warehouse)

- Request (user, 2026-12-15, recorded in [po-qc-items](../../purchase/po-qc-items/README.md) → Clarifications →
  Session 2026-12-15 (S4-2 warehouse main and QC Warehouse), points 2 and 3): one main RM and one main FG
  Warehouse; one mark per Warehouse; an atomic move; no mark from the migration; a main Warehouse is never supplied,
  except returns and `Penyerahan`. Applied: BR9–BR13, AC16–AC24, AB7–AB9.
- Decision (SA, no question): the mark is Warehouse master data next to the relation, so its rows live here.
  Purchase and QC read it (po-qc-items BR13, BR34, BR38, BR44).
- Decision (SA, from "exactly one", no question): after the first set a mark only moves (BR10), and the main
  Warehouse cannot go to the trash or lose its type (BR13), as BR5 and BR6 guard a relation.

## Ready

Ready: 2026-11-22, user (answers in session) — the Definition of Ready holds (`feature-discovery`
step 7). The ASSUMPTION rows A1–A8 apply as written and the start bundle shows them.

S4-2 scope addition Ready: 2026-12-15, user, with po-qc-items. Open questions for ARC: the data shape of
the mark, the partial unique per type, the lock order of the move with the relation save (D14), and the 422 codes of
BR9 and BR10. No open question for the user on these rows.

## Open questions

- None. Open items are the ASSUMPTION rows A1–A8. S4-2: see po-qc-items → Ready.
