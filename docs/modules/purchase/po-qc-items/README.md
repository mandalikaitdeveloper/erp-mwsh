# PO and QC on items (item slice S4)

Status: S4-1 implemented (plan [2026-12-11-item-s4-1-po](../../../plans/2026-12-11-item-s4-1-po.md)); S4-2 in discovery (delta 2026-12-15, branch `feature/item-s4-2-qc`).
Owner modules: backend `apps/api/src/modules/application/purchase/` (po, candidates, amend, approval, suppliers,
prodev-source, internal, tracking), `apps/api/src/modules/application/qc/` (incoming, issue, internal),
`apps/api/src/modules/integration/purchase-order/` (removed, BR19), `apps/api/src/modules/application/forecast/rm/internal/rm-open-po.shared.ts`;
contract `packages/shared/src/purchase/`, `packages/shared/src/qc/`, `packages/shared/src/integration/purchase-order/`;
frontend `apps/web/src/features/purchase/`, `apps/web/src/features/qc/`
Base path: `/api/app/purchase/po`, `/api/app/purchase/tracking`, `/api/app/qc/incoming`, `/api/app/qc/issue`
Branch: `feature/item-s4-po-qc` (from `staging` 565379fea)
Job: item slice S4, order 3 of the module moves ([item slices → Principle and order](../../item/slices-todo.md#principle-and-order-user-2026-12-07)). Data model: [ADR 0029](../../../architecture/0029-item-key-on-legacy-tables.md).

## Purpose

A Purchase Order buys items, not `raw_materials`. Item Work Orders of RM Recommendation become PO candidates.
The arrival posts to the item stock ledger. The existing module, routes, menu, and screens change in place on
`staging`. Production gets the change only at the final release, after the release gate comparison.

## Problem and impact

- **Problem.** After S3b, RM Recommendation writes item Work Orders, but Purchase reads only Work Orders with an
  empty `item_id` (`candidates.service.ts:333`, "not a candidate until S4"). A PO line holds `rm_id`
  (`schema.prisma:2120`). The QC arrival posts to `rm_stocks` and `fg_stocks` through the old ledger
  (`incoming.service.ts:1087-1100`). Item stock never grows from a purchase, and Open PO of an item is 0
  (rm-items BR9). A PO line has one unit only: the RM unit as text (`rm_uom_snapshot`). A supplier that sells by
  ROLL while the stock is in PCS cannot be ordered in its own unit.
- **Who has it.** Purchasing staff (Kandidat WO, PO draft, approval, amend, PO Tracking and shipments), approvers,
  the warehouse (`Terima Fisik`), QC staff (count, decision, goods issue), and PPIC planners (Open PO).
- **Outcome.** A buyer turns an item Work Order into a PO line, picks the purchase unit of the line, and sends the
  PO. Purchasing records the shipment. The warehouse receives it, and the item stock grows in the item unit.
  RM Recommendation counts the open quantity of item PO lines.
- **Success signal.** On `staging`, an item Work Order goes Kandidat WO → PO → approval → shipment →
  `Terima Fisik` → QC count → item stock, and RM Recommendation shows its Open PO until the receipt. On a production
  clone after the S12 migration script, open PO quantity per SKU and month equals the `main` build, except the
  intended differences below (release gate, decision item 8).
- **Delivery.** Two PRs into `staging` (user, 2026-12-11):
  - **S4-1 PO.** One migration for the whole key chain (PO line, QC incoming item, QC lot). PO, Kandidat WO,
    allocation, approval, amend, supplier comparison, PO Tracking and shipment, the Delivery lists, the production auto-start, the purchase unit, Open PO in
    RM Recommendation, and the removal of the integration purchase order (BR19).
  - **S4-2 QC.** `Terima Fisik`, QC count, decision, reject, goods issue, return, loan settlement, and their
    corrections on item lots, posted to the item stock ledger; the sampling unit by id.
  - Between S4-1 and S4-2, an item PO cannot get a shipment (BR22): since termin-tracking S3-C every shipment
    needs a document, so every shipment creates a QC incoming. S4-2 removes this block (BR27).
- **Non-goals.**
  - The old QC flow (HOLD in a QC Warehouse, count, decision) on old `rm_id` rows. Item arrivals use only the
    direct receipt flow (arrival-document BR12–BR19). On `staging`, old QC rows stay hidden until S12 (BR3).
  - The `Penyerahan RM` handover. #925 (`main`) and #926 (`staging`) removed the handover module
    (`docs/modules/qc/handover-to-fg/README.md:3`). Only the dormant column `handed_over_qty` stays
    (`qc.shared.ts:321-327`). The Kertas Tester pair (`fg-pair.shared.ts`) serves old rows only; an item has no pair.
  - The old PO receipt endpoint and its reversal (`receipt.service.ts:188-513`): replay of receipts made before the
    QC cutover only. Old rows, untouched.
  - Prodev and Forecast Discontinue Work Orders (`rm_id`) to PO: they stop on `staging` until S9 (BR4).
  - A purchase unit stored on the supplier row (`item_suppliers`), a default purchase unit, and rounding of the
    recommendation to a purchase unit (user, 2026-12-11: option A).
  - Any change to `raw_materials`, `supplier_materials`, `rm_stocks`, `fg_stocks`, and `stock_movements`.
    Removed in S12.
  - The S12 migration script and the comparison tool (own job).
  - Organization isolation (open decision S09).
- **Affected modules and data.** Tables re-keyed (BR2): `purchase_order_items`, `qc_incoming_items`, `qc_lots`.
  Readers and writers by `po_item_id` only (no key change): `po_work_order_allocations`, `purchase_receipt_items`,
  `purchase_tracking_shipment_items`, `purchase_tracking_productions`, `purchase_reject_followups`,
  `purchase_order_changes`, `qc_issue_items`. `purchase_approval_corrections.anchor_rm_id` stays for old rows.
  Readers on items: `items`, `item_suppliers`, `unit_conversions` and levels, `rm_work_orders` item rows (S3b),
  `item_stock_balances` and `item_stock_movements` (ADR 0023). S4-2 also changes the item Trash move
  (`item/item-trash.service.ts`, BR30).

### Weak points of the request

1. **The largest slice so far.** 43 of 87 purchase API test files and 7 QC fixtures use `rm_id`; 86 test files use
   `rm_slug`. About 40 web purchase files and 15 web QC files read `rm`. Mitigation: two PRs (user, 2026-12-11). [Certain]
2. **One migration for three tables.** The composite keys carry `rm_id`: `purchase_order_items @@unique([id, po_id, rm_id])`
   (`schema.prisma:2134`) → `qc_incoming_items_po_item_fkey` (`:3423`) → `qc_lots_incoming_item_fkey` (`:3466`).
   S4-1 must change all three, also when the QC code moves in S4-2. [Certain]
3. **A unit per PO line breaks the one-line rule.** `@@unique([po_id, rm_id])` (`schema.prisma:2131`) allows one
   line per RM per PO. Two lines of one item in two units need a key with the unit. [Certain]
4. **Price per unit is not proportional.** The user said a price per unit can differ ("per unit bisa beda harga").
   The master price on `item_suppliers` is one price per item, with no unit. A comparison or a "sync master
   price" from a line in another unit can write a wrong master price (Q8). [Certain]
5. **A conversion can give a fraction.** `5000 KG = 150 PACK` gives 1 PACK = 33.333… KG. The ledger takes 2
   decimals for RM and whole numbers for FG (`item-stock-ledger.ts:399-402`). A rounding rule is needed (Q7). [Certain]
6. **`staging` stops in parts.** Old PO rows (dev: 122 open POs) vanish from PO screens on `staging` until S12
   fills `item_id` (BR3). Prodev and Discontinue Work Orders cannot reach a PO until S9. Between S4-1 and S4-2,
   item lines cannot be received. Production does not see this (D5). [Certain]
7. **Frozen compat shapes.** `packages/shared/src/purchase/po/compat-main/*.frozen.ts` and
   `compat-pre-discount/*.frozen.ts` parse new PO responses. The `rm` object shape must stay parseable, or the
   compat test fails. [Certain] Superseded 2026-12-13 (user: items replace RM and FG): the purchase responses drop
   the `rm` object, and the compat parse of PO responses is retired (BR18, H06).
8. **No wire baseline for the integration purchase order.** Only `forecast-group.baseline.test.ts` exists.
   Closed: the user removes the endpoint in S4-1 (BR19), so no baseline is needed. A client that still calls it
   gets 404. [Certain]
9. **S4-2: the item ledger refuses two entries of one key in one posting.** `item_stock_movements` has
   `@@unique([posting_group_id, item_id, warehouse_id, stock_condition])` (`schema.prisma:4673`), and
   `insertMovements` maps that P2002 to 409 `STOCK_POSTING_CONFLICT` (`item-stock-ledger.ts:741-777`). QC posts one
   posting group per action with one entry per row. Two rows of one item at one destination collide. The user
   allows such an action (BR32); ARC chooses the posting shape. [Certain]
10. **S4-2: most QC and tracking tests seed old rows.** `seedTrackingPo` has 343 calls in 25 files; 21 QC test files
    seed old rows. BR28 closes the old-row shipment save, so these tests move to item POs (`seedItemTrackingPo`). [Certain]
11. **S4-2: an item can go to Trash while QC waits for it.** `trashItem` checks only active transfers and opnames
    (`item-trash.service.ts:78-108`). The item ledger then refuses the receive with 404 `STOCK_ITEM_NOT_FOUND`
    (`item-stock-ledger.ts:497-500`). Closed by BR30 (user, 2026-12-15). [Certain]

## Codebase findings

- Exists: PO line `PurchaseOrderItem` (`schema.prisma:2094-2139`): `rm_id` NOT NULL (Restrict), snapshots
  `rm_code_snapshot`, `rm_name_snapshot`, `rm_uom_snapshot` (text unit), `ordered_qty`, `cancelled_qty`,
  `manual_qty` (18,2), `unit_price` (20,4), `line_total`, `line_total_idr`. No line discount; DISCOUNT is a PO
  charge (`:116`, `:2159`). [Certain]
- Exists: PO write path `po.service.ts`: `lockDraftResources` locks `raw_materials` and `supplier_materials` and
  derives fragrance from the single active preferred supplier (`:1066-1157`); Work Order must match the line RM
  (`:1021`); one active PO per RM per month (`findActivePoByRm`, `assertNoActivePoLineForRm`, `:1294-1355`); line
  insert writes `rm_id` and snapshots (`:1395-1398`); `sync_master_price` writes `supplier_materials.unit_price`
  (`:1431-1441`; amend `amend.service.ts:267-400`). The master price is optional for completeness: BR6 compares only
  when the link currency equals the PO currency (`po.service.ts:1236-1262`). [Certain]
- Exists: Kandidat WO reads open `rm_work_orders` (DRAFT or APPROVED) with `item_id IS NULL`, a live RM, and an
  active preferred `supplier_materials` row (`candidates.open-work-orders.shared.ts:10-28`,
  `candidates.units.shared.ts:58-60`); sign-off stage filter (`candidates.units.shared.ts:117`); buckets fragrance,
  local, import from the preferred supplier (`candidates.route.ts:47-75`, `:rm_slug`). [Certain]
- Exists: allocation `po_work_order_allocations` (`schema.prisma:2232-2249`): `work_order_id`, `po_item_id`,
  `allocated_qty`, `cancelled_qty`. Other readers: `recommendation-stage.shared.ts:196-206`,
  `rm-forecast.service.ts:290,366,592`, `rm-forecast.reset.shared.ts:35`, `discontinue/material/material.service.ts:211`. [Certain]
- Exists: item Work Orders since S3b: `rm_work_orders.item_id`, `item_type`, CHECK one owner, item rows GENERAL
  only, partial unique `rm_work_orders_general_item_period_key` (`schema.prisma:1077-1128`). [Certain]
- Exists: approval correction anchor `anchor_rm_id` (`approval.service.ts:433-447`); the anchor group is removed on
  items (rm-items BR12). [Certain]
- Exists: supplier comparison per RM via `supplier_materials` (`suppliers.service.ts:57-103`). [Certain]
- Exists: PO Tracking reads snapshots, `rm.slug`, `rm.paired_fg` (`tracking.service.ts:99-104,150-153`,
  `tracking.shared.ts:61-65,198-221`). [Certain]
- Exists: direct receipt flow (arrival-document BR12–BR21, shipment-arrival BR1–BR23, `staging` #889): the shipment
  save with a document creates an `AWAITING_RECEIPT` incoming; `Terima Fisik` posts GOOD at the destination;
  QC count, REJECT, and goods issue adjust GOOD at the destination; nothing posts on the QC Warehouse; no handover.
  Every arrival after that release uses it (BR20). Destination: one STANDARD RAW_MATERIAL Warehouse per shipment
  (BR12); per item, a Kertas Tester RM with an active paired FG may take a STANDARD FINISH_GOODS Warehouse and then
  posts the paired FG (BR13, BR15; `incoming-arrival.shared.ts:168-245`, `direct-stock.shared.ts:24-57`). [Certain]
- Exists: every QC posting uses the old `postStockEntries` (`lib/stock-ledger.ts:270`) with `entity_type` RM or FG
  and a `period_month` (`incoming.service.ts:1087-1902`, `issue.service.ts:282-292`). `postItemStockEntries`
  (`lib/item-stock-ledger.ts:291`) has callers only in warehouse modules. It supports HOLD, has no month, checks
  the item type, FG whole numbers, and RM 2 decimals (`:399-402,499`). It has no rule on the Warehouse type. [Certain]
- Exists: `PurchaseReceiptItem.stock_movement_id` → old `StockMovement` (`schema.prisma:2484`). An item posting
  has no link column there yet. [Certain]
- Exists: QC sampling BR7 compares the unit text with `PCS` (`sampling-plan.calc.utils.ts:115-117`); the unit is
  `uom_snapshot ?? raw_materials.unit.name` (`qc/internal/lot-unit.shared.ts:11,23-28`).
  `docs/modules/qc/sampling-standard/flow.md` → Notes for S4: store the item unit id and compare the id. [Certain]
- Exists: Open PO for RM Recommendation = `fetchOpenPoQuantityMap` on `purchase_order_items.rm_id`
  (`forecast/rm/internal/rm-open-po.shared.ts:16-108`); item Open PO is 0 (rm-items BR9). [Certain]
- Exists: integration purchase order item shape `rm { slug, code (rm_code_snapshot ?? barcode), name, uom, category }`
  plus `ordered_qty`, `cancelled_qty`, `received_qty`, `missing_qty`, `open_qty`, `expected_delivery_date`
  (`integration/purchase-order/purchase-order.service.ts:84-90`; strict schema
  `packages/shared/src/integration/purchase-order/purchase-order.schema.ts:31-46`). No price fields. No baseline. [Certain]
- Exists: `Item` (`schema.prisma:4252-4327`: `sku`, `type`, `unit_id`, `unit_conversion_id`, `plan_purchase` FG only,
  `status`); `ItemSupplier` (`:4413-4437`: no unit; unique `(item_id, supplier_id)`; one preferred per item);
  `UnitConversion` and `UnitConversionLevel` (`:4342`, `:4364`). Conversion helper `quantityInItemUnit`
  (`packages/shared/src/lib/unit-ratio.ts:145`). Unit conversion is not used in purchase or QC today. [Certain]
- Exists: web PO line picker reads the old RM list (`po-line-editor.tsx:10,68,247`, `features/inventory/rm/use.rm.ts:293`). [Certain]
- Dev data (local `flamboyan`, `main` schema, 2026-12-11): 607 PO lines; 123 POs (15 DRAFT, 47 ORDERED,
  14 PARTIALLY_RECEIVED, 46 RECEIVED, 1 CANCELLED); 77 paired RM; 0 `qc_incoming_items`. 2026-12-07 check: 605 of
  607 lines use the RM unit; no PO holds one RM on two lines. [Certain]
- Exists (staging `25e23b06d`, termin-tracking S1–S4, merged 2026-12-13): every shipment save needs at least one
  active document and a destination Warehouse (termin-tracking BR36, `tracking.service.ts:910-923`), so the
  `touchesIncoming` test (`tracking.service.ts:876-881`) is true for every new shipment. A shipment takes only PO
  items with a finished production (BR37, `tracking.service.ts:925-930`). The ship date is set by the server
  (BR35). [Certain]
- Exists: the PO Tracking list (`/purchase/tracking`, tab Produksi, since staging #923) reads `GET /api/app/purchase/tracking/production-items`; the PO Delivery list (`/purchase/delivery`) reads the deliveries
  (one row per outstanding PO line, from the line snapshots, search on PO number, code, and name,
  `production-items.shared.ts:61-71`) and `GET /api/app/purchase/tracking/deliveries` (one row per shipment). [Certain]
- Exists: the first payment of a PO starts production of its waiting lines, with the planned days from the average
  of earlier productions of the same RM at the same supplier (`tracking-auto-start.shared.ts:43-56,89`). [Certain]
- Exists: payments (`purchase/po/payment-term`), term documents, and notifications are PO-level; they name no RM. The
  payment notification stores only `po_id`, `payment_id`, and the category (`payment-term.service.ts:174-178`). The
  server-set dates (BR35) and the finished-production guard (BR37) key on the PO line slug and its production row,
  not on an RM. BR37 applies to item lines unchanged; in S4-1 it is never reached on an item PO because BR22 refuses
  the save first, and S4-2 tests it with the item flow. [Certain]
- Exists (S4-2 inventory, 2026-12-15, HEAD `bbadad37f`): the BR22 409 is one check in `prepareShipmentFiles`
  (`tracking.service.ts:1276-1288`, code `QC_ITEM_FLOW_PENDING` at `packages/shared/src/purchase/tracking/tracking.schema.ts:52`).
  The arrival path reads only `rm_id` lines (`incoming-arrival.shared.ts:61-72`) and writes `rm_id` and the RM unit text
  (`:310-331`). The QC Prisma relations `po_item` and `incoming_item` follow the RM key; the item relations are
  `po_item_by_item` and `incoming_item_by_item` (`schema.prisma:3555-3557,3611-3613`). [Certain]
- Exists: the QC incoming list and the goods issue list have no item filter (`incoming.service.ts:640-668`,
  `issue.service.ts:334-363`). The detail of an item row fails with 500 in `oldRowOf` (`qc.shared.ts:297-302`). [Certain]
- Exists: the shipment save of an old-row PO stays open (plan N14): `itemPoOnly` (`tracking.service.ts:199-203`) is not
  applied to the save (`:672`). [Certain]
- Exists: destinations. The shipment save keeps one STANDARD RAW_MATERIAL Warehouse; only a Kertas Tester RM with an
  active paired FG may take an FG Warehouse (`incoming-arrival.shared.ts:160-199`). At `Terima Fisik`, QC may change the
  destination; FG is allowed only for a paired RM, and rows of one PO line name one Warehouse (`:212-258`).
  `GET /qc/incoming/destination-warehouses` lists every STANDARD RM and FG Warehouse without item context
  (`destination-warehouse.shared.ts:10-24`). Item transfers accept any Warehouse type (`transfer-item.shared.ts:28-35`). [Certain]
- Exists: the QC FG whole-number check keys on the destination kind, not on the item type (`qc.shared.ts:308-319`,
  422 `QC_FG_QTY_NOT_WHOLE`). The item ledger refuses a bad amount with 400 `STOCK_QTY_INVALID`
  (`item-stock-ledger.ts:397-403`). [Certain]
- Exists: a loan settlement posts no stock (QC-13, `issue.service.ts:545-552`). [Certain]
- Exists: `Tanggal Terima` (`received_on`) may be up to 6 months back and never after today, else 400
  `STOCK_DATE_INVALID` (`qc.shared.ts:108-118`). The old ledger posts in that month; the item ledger has no month. [Certain]
- Exists: the item Trash move refuses an item with an active transfer or opname with 409 `ITEM_HAS_ACTIVE_TRANSFER` or
  `ITEM_HAS_ACTIVE_OPNAME` (`item-trash.service.ts:36-39,64-65`); it does not check PO lines or QC rows.
  `ITEM_HAS_PURCHASE` guards only the permanent delete (`:228`). [Certain]
- Exists: PO detail receipts (`po.schema.ts:559-594`) and QC lot references (`incoming.schema.ts:56-86`, used by
  `qc/issue/issue.schema.ts:22,139`) still carry `rm`, `fg`, and `paired_fg` (plan S4-1 N8: "Receipt and QC schemas follow
  in S4-2"). [Certain]
- Practice: ADR 0029 (same table, second key; readers filter); ADR 0023 (live balance, post at posting time, no
  back-dating). [Certain]
- Practice: SAP MM keeps an order unit per PO line beside the base unit, with the conversion stored on the line;
  goods receipt posts the base unit (SAP Help, "Units of Measure in Purchasing",
  <https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE> → Materials Management → Purchasing → Order Unit). [Likely]
- Practice: Parallel Change (expand → migrate → contract), Martin Fowler,
  <https://www.martinfowler.com/bliki/ParallelChange.html>. S4 is expand + migrate; S12 contracts. [Certain]

## Intended differences (for the release comparison)

| # | Old (`main`, RM) | New (`staging`, items) | Source |
|---|---|---|---|
| ID1 | A PO line has the RM unit (text) only | A PO line has a unit: the item unit or a unit of its conversion; quantities and price in that unit; Open PO and stock in the item unit | User, 2026-12-11 (option A) |
| ID2 | One line per RM per PO | One line per item and unit per PO | Follows ID1 |
| ID3 | A Kertas Tester RM paired with an FG posts the paired FG at an FG destination | An FG item with "Rencanakan Pembelian" is bought and posted as itself | D14; user, 2026-12-11 (D13) |
| ID4 | Arrival posts `rm_stocks` / `fg_stocks` with a month | Arrival posts the item stock ledger, no month | ADR 0023 |
| ID5 | Prodev and Discontinue Work Orders reach a PO | Not until S9 | User, 2026-12-11 |

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A PO line buys one item: an RM item, or an FG item with "Rencanakan Pembelian", not in Trash. An old RM, and an FG item without the flag, are refused | rm-items BR1; item purchase BR1 | service | implemented |
| BR2 | `purchase_order_items`, `qc_incoming_items`, and `qc_lots` keep their rows. Each gets `item_id` and `item_type`. Old rows keep `rm_id` with an empty `item_id`. The composite keys of the chain carry the owner key. The migration writes no row | ADR 0029; user, 2026-12-08 | DB | implemented |
| BR3 | Every PO, Kandidat WO, PO Tracking, Delivery list (production items and deliveries), payment, shipment, QC incoming, QC lot, goods issue, Open PO, and integration read uses rows with an `item_id` only. Old rows never show, count, lock, or change on `staging` until S12. An old QC incoming that is not closed stops on `staging`: it does not finish on the old flow, and arrival-document BR20 does not apply on `staging` (user, 2026-12-15, Q1). Production keeps the old flow until the S12 release. Exception in S4-1 only: the shipment save of an old-row PO stayed open (plan N14); S4-2 closes it (BR28) | ADR 0029 decision 6; user, 2026-12-11 (Q2); user, 2026-12-15 (Q1) | service | implemented (S4-1 reads); QC incoming, QC lot, and goods issue reads planned (S4-2) |
| BR4 | Kandidat WO lists open item Work Orders (DRAFT or APPROVED, signed stage as today). Prodev and Discontinue Work Orders (`rm_id`) are not candidates and cannot be allocated until S9 | rm-items BR15; user, 2026-12-11 | service | implemented |
| BR5 | Bucket of an item candidate and the PO category: from the preferred `item_suppliers` row (fragrance supplier → fragrance; else LOCAL or IMPORT). An item without one active preferred supplier is not a candidate | Old rule, key change only (`candidates.open-work-orders.shared.ts:10-28`) | service | implemented |
| BR6 | Every PO line holds a unit: the item unit, or a unit of the item's unit conversion. A unit outside it is refused (unit conversion BR6). Ordered, cancelled, and manual quantity, unit price, and line total are in the line unit | User, 2026-12-07, 2026-12-11 (option A) | contract + service | implemented |
| BR7 | A PO holds at most one line per item and unit. Two units of one item are two lines | Follows BR6 | DB unique | implemented |
| BR8 | Every quantity of the line in the item unit = line quantity × the line factor: the exact item-unit quantity of 1 line unit (unit conversion BR5), frozen on the line when the line unit is set and kept when the conversion changes later. Allocation to Work Orders, Open PO, and stock postings use the item unit | User, 2026-12-11 (Q6) | service | implemented |
| BR9 | Shipment, `Terima Fisik`, QC count, REJECT, goods issue, and their screens use the line unit. The posting to the item stock ledger converts to the item unit (BR8) | User, 2026-12-11 (Q6) | service + UI | implemented (S4-1 shipment display in the line unit); QC part planned (S4-2) |
| BR10 | A candidate added to a PO creates a line in the item unit with the open Work Order quantity. The buyer may change the unit and the quantity by hand. No default purchase unit exists | User, 2026-12-11 (Q8) | service + UI | implemented |
| BR11 | One active PO per item per month (old BR-1 rule, key change only): another PO with status DRAFT, PENDING_APPROVAL, ORDERED, or PARTIALLY_RECEIVED, source not MANUAL, and `po_date` in the same calendar month that holds the item refuses the save with 422. Lines of one item in two units in one PO are allowed | `po.service.ts:1294-1355` | service | implemented |
| BR12 | A line in the item unit gets its master price from the `item_suppliers` row of the PO supplier when its currency equals the PO currency, and may sync it (old BR6 and `sync_master_price`, key change). A line in another unit has no master price, and a sync request for it is refused with 422 | `po.service.ts:1236-1262,1431-1441`; user, 2026-12-11 (Q8) | service | implemented |
| BR13 | The shipment destination stays one STANDARD RAW_MATERIAL Warehouse (arrival-document BR12). A line of an FG item may take, per item, a STANDARD FINISH_GOODS Warehouse instead; the FG item posts itself there. The FG Warehouse is optional: an FG item line without one goes to the shipment destination, and its FG item stock stays in that RAW_MATERIAL Warehouse. An RM item line never takes a FINISH_GOODS Warehouse. The same rule applies when QC changes the destination at `Terima Fisik` (arrival-document BR14). This is a change: today only a Kertas Tester RM with an active paired FG gets the FG option (shipment save `incoming-arrival.shared.ts:160-199`, `Terima Fisik` `:212-258`, arrival-document BR13); S4-2 decides it by the item type of the line, with no pair | User, 2026-12-11 (D13: "Sama seperti BR13"); user, 2026-12-15 (Q2) | contract + service + form | planned (S4-2) |
| BR14 | S4-2: `Terima Fisik` of an item lot posts GOOD of that item at its destination in the item stock ledger, at the posting time (BR31). Count, REJECT, and their corrections adjust that balance (arrival-document BR15–BR19 on items). A goods issue, its return, and its settlement follow BR33. Stock never goes negative | ADR 0023; arrival-document BR15–BR19; QC-13 | service | planned (S4-2) |
| BR15 | The item-unit quantity of a PO line, shipment, receipt, count, reject, or goods issue is whole for an FG item and has at most 2 decimals for an RM item. A quantity whose conversion breaks this is refused with 422; nothing is rounded. In QC the rule keys on the item type of the line and on the quantity × the line factor (BR8), not on the destination Warehouse type (today `qc.shared.ts:308-319` keys on the destination kind), and it refuses before the item ledger | `item-stock-ledger.ts:399-402`; user, 2026-12-11 (Q7: bought FG items are `KT*` in PCS, KA is bought by KG); ASSUMPTION A1 | contract + service | implemented (PO line and shipment); QC count, reject, and goods issue planned (S4-2) |
| BR16 | S4-2: AQL (sampling-standard BR7) applies to an item lot when its line unit or its item unit is a unit whose current name passes the BR7 text test (`PCS`, case and outer spaces ignored). The units are found by id (`purchase_order_items.unit_id`, `items.unit_id`), not by the text snapshot. The lot quantity of the plan is the lot quantity in that `PCS` unit: the lot quantity when the line unit is `PCS`, else the lot quantity × the line factor. A lot with neither unit `PCS` shows "Tidak berlaku". The plan screen shows the lot size in `PCS` and, for a line in another unit, the lot quantity in the line unit beside it. This is a change: today `lot-unit.shared.ts:11,23-28` reads the snapshot text or the RM unit name, and `sampling-plan.calc.utils.ts:112-117` tests that text only | sampling-standard flow.md → Notes for S4; user, 2026-12-11 (design Q3: "cari cara handle") | service | planned (S4-2) |
| BR17 | Open PO of an item in RM Recommendation = Σ open quantity of its item PO lines in the item unit (BR8), by the existing Open PO rules (arrival-document BR21). Replaces rm-items BR9 for PO | rm-items BR9; user, 2026-12-11 | service | implemented |
| BR18 | Items replace RM and FG in the purchase contract. Requests name an item by `item_id` and a PO line by `po_item_slug`. Every S4-1 purchase response that shows a PO line, a PO line list row, a Kandidat WO row, an approval correction, an amend audit line (PO change history), a PO Tracking item, a shipment item, or a Delivery production row carries `item { id, sku, name, type }`, the line unit, `item_unit_ratio`, `item_unit`, and `item_unit_qty`, and no RM or FG identity (`rm`, `rm_slug`, `rm_code`, `rm_name`, `uom`, `paired_fg`). The API stops sending these fields in the BE tasks; the final S4-1 contract (plan T34) has no such field, and the transition contract between the lock and T34 (plan T33) only keeps them optional so that the lock stays additive (L212). The screens show "SKU" and "Item", never "Raw Material". The frozen compat schemas no longer parse PO responses (H06 break, web reload after deploy). The database snapshot columns keep their `rm_*_snapshot` names until S12 (ADR 0029) | User, 2026-12-11 (Q-picker); user, 2026-12-13 ("items adalah pengganti mereka") | contract, UI | implemented |
| BR19 | S4-1 removes the integration purchase order endpoints (list and detail): route, service, `@erp/shared` schema, OpenAPI entries, the web integration docs, Postman entries, and their tests. A call to the old path answers 404 | User, 2026-12-11 ("Hapus endpoint di S4-1") | route + contract | implemented |
| BR20 | Permission keys stay. Approval policy, amend, cancel, PO number, payment terms, charges, documents, print, and CSV keep their behavior on item lines | In place decision | route + service | implemented |
| BR21 | An approval correction on an item line names the line by `po_item_slug` (BR7 allows two lines of one item); the correction row has no RM anchor (`anchor_rm_id` empty) and the response shows `anchor_po_item_slug`. The anchor group is removed on items | rm-items BR12; `approval.service.ts:433-447`; user, 2026-12-13 | service | implemented |
| BR22 | S4-1 only: a shipment save that would create or change the QC incoming of a PO with item lines is refused with 409 `QC_ITEM_FLOW_PENDING` until S4-2 is merged. The trigger is the existing `touchesIncoming` test (`tracking.service.ts:876-881`), checked before the termin-tracking document checks and before any object is stored (the multipart files are read and hashed, not stored). Since termin-tracking BR36 every shipment save needs a document, so in S4-1 an item PO gets no shipment at all. PO, approval, amend, payment, and production tracking of the item PO still work | User, 2026-12-11 (split); user, 2026-12-13 (block every shipment) | service | implemented (S4-1 only); removed in S4-2 (BR27) |
| BR23 | Every write keeps the snapshots (code = SKU, name, unit name) on the PO line at insert (T5) | Item README T5 | service | implemented |
| BR25 | The production auto-start selects the waiting item lines of the PO and takes the planned days of each from earlier productions of item lines of the same `item_id` at the same supplier. Old `rm_id` lines are neither started nor read (BR3) | Termin-tracking auto-start; ADR 0029 | service | implemented |
| BR26 | A Delivery production row of an item line shows the item identity (`item`, `unit_id`, `item_unit_ratio`, `item_unit`, `item_unit_qty`), as a PO Tracking item does (BR18). Quantities and the unit summary stay in the line unit. Search matches the SKU and the item name | User, 2026-12-13 ("ikut items") | service, UI | implemented |
| BR24 | The unit of a line can change in the draft, and through amend while the line has no shipment and no receipt. After the first shipment or receipt of the line, a unit change is refused with 409. A line with a cancelled quantity also refuses a unit change (422 at `unit_id`): the cancelled quantity is in the old unit. With Work Order allocations (item unit), the manual quantity becomes the new quantity minus the allocations divided by the new ratio; a negative result or more than 2 decimals is refused (422 at `ordered_qty`) | User, 2026-12-11 (Q10) | service | implemented |
| BR27 | S4-2 removes the BR22 409. A shipment save of an item PO with a document and a destination creates or changes the QC incoming of its item lines, as the direct receipt flow does (arrival-document BR12, shipment-arrival). The error code `QC_ITEM_FLOW_PENDING` retires from the contract and the screens | Plan S4-1 N5; BR22 | service + contract + UI | planned (S4-2) |
| BR28 | S4-2 closes the shipment save (create, update, close) of an old-row PO: the save answers 404 and stores nothing, as the shipment read and the change journal of an old-row PO do since S4-1. After S4-2, no old-row QC incoming is created or changed on `staging` | Plan S4-1 N14; BR3; user, 2026-12-15 (Q1) | service | planned (S4-2) |
| BR29 | Items replace RM and FG in the QC and receipt contract (BR18 on S4-2 rows). Every S4-2 response that shows a QC incoming item, a QC lot, a goods issue lot reference, or a PO detail receipt row carries `item { id, sku, name, type }`, the line unit, `item_unit_ratio`, `item_unit`, and `item_unit_qty`, and no RM or FG identity (`rm`, `rm_slug`, `rm_code`, `rm_name`, `uom`, `paired_fg`, the lot `fg`). The QC screens show "SKU" and "Item". The old receipt endpoint stays old-row (non-goal) | Plan S4-1 N8 ("Receipt and QC schemas follow in S4-2"); user, 2026-12-13 | contract, UI | planned (S4-2) |
| BR30 | An item cannot move to Trash while an open PO line or an open QC incoming item names it. Open PO line: its PO has status DRAFT, PENDING_APPROVAL, ORDERED, or PARTIALLY_RECEIVED (the BR11 set). Open QC incoming item: its QC incoming has status AWAITING_RECEIPT, QUANTITY_CHECK, or QUALITY_CHECK. The Trash move answers 409, and the item stays live. Restore and the permanent delete (`ITEM_HAS_PURCHASE`) do not change An open LOAN goods issue (status POSTED or PARTIALLY_RETURNED) of the item also blocks Trash: its settlement still posts REJECT stock (BR33) | User, 2026-12-15 (Q3); precedent `ITEM_HAS_ACTIVE_TRANSFER` (`item-trash.service.ts:36-39`); open set: SA, from BR11 and `QCIncomingStatus` | service (item Trash) | planned (S4-2) |
| BR31 | `Tanggal Terima` keeps its current limits: not after today and at most 6 months back, else 400 `STOCK_DATE_INVALID` (`qc.shared.ts:108-118`). The date stays on the receipt and the QC rows. The item stock moves at the posting time: no item stock movement is back-dated | ADR 0023 (post at posting time, no back-dating); arrival-document BR15, BR16; decision 2026-12-15, no question | service | planned (S4-2) |
| BR32 | One QC action (`Terima Fisik`, count, decision, correction, goods issue, return) may hold two or more rows of one item at one destination Warehouse: two supplier batches of one PO line, or two PO lines of one item in two units (BR7). The action is allowed. Each row posts its own item stock movement, so the stock history shows one movement per row | User, 2026-12-15 (Q5); today one receipt row = one movement (`incoming.service.ts:1111-1124`) | service + DB | planned (S4-2) |
| BR33 | S4-2 goods issue on items (CONSUMPTION or LOAN, any purpose) moves the issued quantity from GOOD to REJECT of the item at the lot's destination Warehouse; the stock stays in the Warehouse, owned and not usable. A LOAN return moves no stock: the returned goods stay REJECT until a stock condition change (existing item stock condition flow) releases them to GOOD after a check, or a disposal (existing flow) removes them. A LOAN settlement (goods not returned) removes the settled quantity from REJECT. A CONSUMPTION issue stays REJECT until a disposal removes it. The reversal of each event posts the opposite movement. Quantities convert by the line ratio (BR8, BR15) | User, 2026-12-15 ("Keduanya ke REJECT"); research: SAP samples are destructive withdrawals (movement 331, 333), returns go to blocked or inspection stock (651, 655, 657, 322); Odoo quarantine and failure locations | service | planned (S4-2) |

## Acceptance criteria

Example items: RM item `SHR-10` with unit PCS and conversion `1 ROLL = 500 PCS`; RM item `KA-0.6MM` with unit KG;
FG item `KTP-GOR` with "Rencanakan Pembelian" and unit PCS. Supplier S (LOCAL, preferred for all three).

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given FG item `KTL-HOL` without the flag, when a buyer adds it to a PO draft, then 422 and no line is stored | `/purchase/po` | route test |
| AC2 | BR1 | Given RM item `SHR-10` in Trash, when a buyer adds it to a PO draft, then 422 | `/purchase/po` | route test |
| AC3 | BR2 | Given 3 PO lines, 2 QC incoming items, and 2 QC lots with `rm_id` before the migration, when the migration runs, then the tables hold the same rows with the same values and an empty `item_id` | - | migration test |
| AC4 | BR3 | Given an old PO with an `rm_id` line and an item PO for the same supplier, when a buyer opens the PO list, then only the item PO shows | `/purchase/po` | service test |
| AC5 | BR4 | Given an APPROVED item Work Order of `SHR-10` for 2027-01 in a DIRILIS unit and an open Prodev Work Order of old RM X, when a buyer opens Kandidat WO, then `SHR-10` shows and X does not | `/purchase/po/candidates` | service test |
| AC6 | BR5 | Given `SHR-10` without a preferred supplier row, when a buyer opens Kandidat WO, then `SHR-10` does not show | `/purchase/po/candidates` | service test |
| AC7 | BR6, BR8 | Given a PO line of `SHR-10` with unit ROLL, quantity 3, and price 100,000, when the draft is saved, then the line total is 300,000 and its item-unit quantity is 1,500 PCS | `/purchase/po` | service test |
| AC8 | BR6 | Given `SHR-10` (conversion has PCS and ROLL only), when a buyer saves a line with unit KG, then 422 | `/purchase/po` | route test |
| AC9 | BR7, BR11 | Given a draft with line `SHR-10` 3 ROLL, when the buyer adds `SHR-10` 200 PCS, then the draft holds two lines; a second `SHR-10` ROLL line in the same save is refused with 400 and a field error at its unit (the request schema refuses a duplicate item and unit, `po.route.ts:97,102`); a duplicate that only a concurrent save creates is refused by the unique key (P2002 mapped to 409) | `/purchase/po` | route test |
| AC10 | BR8, BR10, BR15 | Given an item Work Order `SHR-10` 2027-01 = 1,234 PCS (1 ROLL = 500 PCS), when the buyer adds it to a draft, the line is 1,234 PCS with an allocation of 1,234 PCS; when the buyer changes the line to 3 ROLL with an allocation of 1,000 PCS and saves, then the manual quantity is 1 ROLL and 234 PCS of the Work Order stay free; the same change with the allocation kept at 1,234 PCS needs a manual quantity of 0.532 ROLL, which the request schema refuses with 400 at `items.<i>.manual_qty` (at most 2 decimals, BR15; `PurchaseNonnegativeDecimalSchema`). Corrected 2026-12-14: the first example (266 PCS free) broke BR15 | `/purchase/po/candidates` | service test |
| AC11 | BR11 | Given an ORDERED PO of supplier S with `SHR-10` for 2027-01, when a buyer saves another PO of supplier T with `SHR-10` for 2027-01, then 422 with the active PO number | `/purchase/po` | route test |
| AC12 | BR13 | Given a shipment to RAW_MATERIAL Warehouse W1 with lines `SHR-10` and `KTP-GOR`, when Purchasing sets `KTP-GOR` to FINISH_GOODS Warehouse F1, then the save passes and `KTP-GOR` posts as FG item stock at F1 on `Terima Fisik`; setting `SHR-10` to F1 is refused with 422 | `/purchase/tracking` | route test (S4-2) |
| AC13 | BR9, BR14 | Given an item lot of `SHR-10` line unit ROLL with shipped 3 ROLL, when the warehouse runs `Terima Fisik` with 3 ROLL to W1, then the item stock of `SHR-10` at W1 GOOD grows by 1,500 PCS and one item stock movement exists (one row; two rows: AC39) | `/qc/incoming` | service test (S4-2) |
| AC14 | BR14 | Given AC13 and a QC count of 2.9 ROLL, when QC saves the count, then GOOD of `SHR-10` at W1 drops by 50 PCS (0.1 ROLL × 500), the open quantity of the PO line rises by 0.1 ROLL, and Open PO of `SHR-10` in RM Recommendation rises by 50 PCS (BR17) | `/qc/incoming` | service test (S4-2) |
| AC15 | BR14 | Given GOOD of `SHR-10` at W1 = 100 PCS after an opname, when QC rejects 1 ROLL (500 PCS) of the lot, then 400 `STOCK_INSUFFICIENT` with the message to run a stock opname first (`direct-stock.shared.ts:74-75`), and nothing posts | `/qc/incoming` | service test (S4-2) |
| AC16 | BR15 | Given a lot of `KTP-GOR` (FG, PCS, factor 1) received at RAW_MATERIAL Warehouse W1 (no FG Warehouse, BR13), when QC counts 10.5, then 422 and nothing posts; a count of 10 passes | `/qc/incoming` | route test (S4-2) |
| AC17 | BR16 | Given an item lot of `SHR-10` (item unit PCS) on a line of 3 ROLL (factor 500) and a sampling standard whose range 1,201–3,200 has sample size 125, when QC opens the lot, then the plan applies to lot quantity 1,500 PCS with sample size 125; a lot of `KA-0.6MM` (KG) on a KG line shows "Tidak berlaku" | `/qc/incoming` | service test (S4-2) |
| AC18 | BR17 | Given an ORDERED item PO line `SHR-10` 3 ROLL for 2027-01 with 1 ROLL received, when a planner opens RM Recommendation 2027-01, then Open PO of `SHR-10` = 1,000 | `/forecast/rm` | service test |
| AC19 | BR18 | Given an item PO with a line of 3 ROLL of `SHR-10` (1 ROLL = 500 PCS) that an amend changed, when a client reads the PO detail, the PO line list, the PO change history, the Kandidat WO row, the PO Tracking detail, and the Delivery production list, then each row shows `item.id`, `item.sku`, `item.name`, `item.type`, the line unit ROLL, `item_unit_ratio` 500/1, `item_unit` PCS, and `item_unit_qty` 1500 (the audit line shows the SKU, the item name, and the line unit), and no row has `rm`, `rm_slug`, `rm_code`, `rm_name`, `uom`, or `paired_fg` | - | contract test, route test |
| AC20 | BR19 | Given a valid integration API key with the purchase order scope, when a client calls `GET /api/integration/v1/purchase-orders` after S4-1, then 404, and the OpenAPI document has no purchase order path | - | route test |
| AC21 | BR20 | Given a token without `purchase:po:local:write`, when it saves a draft with an item line, then 403 | - | route test |
| AC22 | BR21 | Given an approval correction request on an item line, when the approver saves it, then the correction row has no `anchor_rm_id` | `/purchase/po` | service test |
| AC23 | BR22 | Given S4-1 without S4-2 and an ORDERED item PO with a finished production, when Purchasing saves a new shipment with a Surat Jalan file and a destination, then 409 `QC_ITEM_FLOW_PENDING` and nothing is stored (no file in the object store); an update save of an existing shipment of that PO with a new document gets the same 409 and changes nothing | `/purchase/tracking` | route test (S4-1) |
| AC24 | BR23 | Given a line of `SHR-10` stored, when the item name changes later, then the PO detail shows the old name snapshot | `/purchase/po` | service test |
| AC25 | BR12 | Given `item_suppliers` price of `SHR-10` at supplier S = 250 IDR per PCS and a PO in IDR, when a buyer saves a line 3 ROLL at 100,000 with `sync_master_price` = true, then 422 and the master price stays 250; a line 500 PCS at 240 with sync sets it to 240 | `/purchase/po` | route test |
| AC26 | BR15 | Given `KA-0.6MM` (KG) with conversion `5000 KG = 150 PACK`, when a buyer saves a line of 1 PACK, then 422 with a message (1 PACK = 100/3 KG); 3 PACK (exactly 100 KG) passes | `/purchase/po` | route test |
| AC27 | BR24 | Given an ORDERED PO with line `SHR-10` 3 ROLL and no shipment, when a buyer amends the line to 1,500 PCS, then it passes; after a shipment of that line, the same amend answers 409 | `/purchase/po` | route test |

| AC28 | BR8 | Given an ORDERED line `SHR-10` 3 ROLL saved with `1 ROLL = 500 PCS`, when an editor changes the conversion to `1 ROLL = 400 PCS`, then the line still means 1,500 PCS (Open PO, shipment, and posting); a new line in ROLL means 400 PCS each | `/purchase/po` | service test |
| AC29 | BR15 | Given RM item `ALC-96` with unit KG and conversion `1 KG = 1000 GR`, when a buyer saves a line of 1 GR (0.001 KG), then 422; a line of 10 GR (0.01 KG) passes | `/purchase/po` | route test |
| AC30 | BR11 | Given two buyers saving drafts of suppliers S and T with `SHR-10` for 2027-01 at the same time, when both commit, then one saves and the other gets 422 with the first PO | `/purchase/po` | race test |
| AC31 | BR25 | Given supplier S with an item line of `SHR-10` produced in 20 days and an old `rm_id` line of the same code produced in 40 days, when the first payment of a new item PO of S with `SHR-10` is recorded, then its production starts with 20 planned days | `/purchase/po/:slug` | service test |
| AC32 | BR26 | Given an ORDERED item PO with 3 ROLL of `SHR-10` (1 ROLL = 500 PCS) not shipped, when Purchasing opens PO Tracking → Produksi and searches `SHR-10`, then the row shows `SHR-10`, the item name, 3 ROLL, and = 1500 PCS; an old-row PO does not show | `/purchase/tracking` | route test, black box |
| AC33 | BR27 | Given an ORDERED item PO with line `SHR-10` 3 ROLL and a finished production of 3 ROLL, when Purchasing saves a new shipment of 3 ROLL with a Surat Jalan file and RAW_MATERIAL Warehouse W1, then the save passes and a QC incoming in `AWAITING_RECEIPT` holds `SHR-10` 3 ROLL for W1; no response carries `QC_ITEM_FLOW_PENDING` | `/purchase/tracking` | route test (S4-2) |
| AC34 | BR28 | Given an ORDERED old-row PO (a line with `rm_id`, empty `item_id`) on `staging`, when a client saves a new shipment of it with a document and a destination, then 404, and no shipment, QC incoming, or stored file exists for it | - | route test (S4-2) |
| AC35 | BR29 | Given the lot of AC13 (`SHR-10`, 3 ROLL, 1 ROLL = 500 PCS) and a goods issue of 1 ROLL from it, when a client reads the QC incoming detail, the goods issue detail, and the PO detail receipts, then the lot row shows `item.sku` `SHR-10`, line unit ROLL, `item_unit_ratio` 500/1, `item_unit` PCS, and `item_unit_qty` 1500; the goods issue row shows `item_unit_qty` 500; no row has `rm`, `rm_slug`, `rm_code`, `rm_name`, `uom`, `paired_fg`, or `fg` | `/qc/incoming`, `/qc/issue` | contract test, route test (S4-2) |
| AC36 | BR30 | Given an ORDERED item PO with line `SHR-10` 3 ROLL, when an editor moves `SHR-10` to Trash, then 409 and `SHR-10` stays live; after the PO is RECEIVED and its QC incoming is INSPECTION_COMPLETED, the same move passes | `/item/rm`, `/item/fg` (Trash) | route test (S4-2) |
| AC37 | BR30 | Given a RECEIVED item PO (all 100 PCS of `KTP-GOR` received) whose QC incoming is in QUANTITY_CHECK, when an editor moves `KTP-GOR` to Trash, then 409; a CANCELLED PO of `KTP-GOR` with no open QC incoming does not block the move | `/item/rm`, `/item/fg` (Trash) | route test (S4-2) |
| AC38 | BR31 | Given today 2026-12-15 and a lot of `SHR-10` shipped 3 ROLL to W1, when the warehouse runs `Terima Fisik` with `Tanggal Terima` 2026-12-01, then the receipt and the lot show 2026-12-01, and the item stock movement of +1,500 PCS has the posting time of the request (2026-12-15); `Tanggal Terima` 2026-12-16 answers 400 `STOCK_DATE_INVALID`, and nothing posts | `/qc/incoming` | service test (S4-2) |
| AC39 | BR32 | Given a PO with lines `SHR-10` 3 ROLL and `SHR-10` 200 PCS shipped to W1, when the warehouse runs `Terima Fisik` of both rows in one request, then GOOD of `SHR-10` at W1 grows by 1,700 PCS and the stock history shows two movements, +1,500 and +200; the same line 3 ROLL received as two supplier batches of 2 ROLL and 1 ROLL in one request gives two movements, +1,000 and +500 | `/qc/incoming` | service test (S4-2) |
| AC40 | BR13 | Given a shipment to RAW_MATERIAL Warehouse W1 with line `KTP-GOR` 100 PCS and no FG Warehouse for it, when the warehouse runs `Terima Fisik` of 100 PCS, then FG item stock of `KTP-GOR` at W1 GOOD grows by 100 | `/qc/incoming` | service test (S4-2) |
| AC41 | BR13 | Given the incoming of AC12 before `Terima Fisik` (both lines at W1), when QC changes `KTP-GOR` to FINISH_GOODS Warehouse F1, then the receive passes and posts `KTP-GOR` at F1; when QC changes `SHR-10` to F1, then 422 `QC_DESTINATION_NOT_ALLOWED` and nothing posts | `/qc/incoming` | route test (S4-2) |
| AC42 | BR33 | Given a LOAN goods issue of 1 ROLL (500 PCS) of decided GOOD from the `SHR-10` lot at W1, when QC posts it, then GOOD at W1 falls by 500 PCS and REJECT at W1 grows by 500 PCS; when QC records a return of 0.6 ROLL, then no item stock movement is written and REJECT stays 500 PCS; when QC settles the other 0.4 ROLL, then REJECT at W1 falls by 200 PCS | `/qc/issue` | service test (S4-2) |
| AC43 | BR33 | Given a CONSUMPTION goods issue (SAMPLING) of 3 PCS of decided GOOD from the `KTP-GOR` lot at W1, when QC posts it, then GOOD at W1 falls by 3 and REJECT at W1 grows by 3; a reversal of that issue moves 3 PCS back from REJECT to GOOD; a goods issue of 4 PCS when GOOD holds 3 is refused with 422 and writes nothing | `/qc/issue` | service test (S4-2) |
| AC44 | BR30, BR33 | Given an item whose only open document is a LOAN goods issue with status PARTIALLY_RETURNED, when a user moves the item to Trash, then 409 and nothing changes; after the remaining quantity is settled (status closed), the Trash move passes | `/item` | service test (S4-2) |

QA scope: S4-1 black box AC1–AC11, AC18–AC30; white box BR1–BR13, BR15, BR17–BR24. S4-2 black box AC12–AC17,
AC33–AC44; white box BR3 (QC reads), BR9, BR13–BR16, BR27–BR33.

## Abuse cases

| ID | Case | Guard |
|---|---|---|
| AB1 | A reader forgets the `item_id` filter, and old RM lines inflate Open PO or show on a screen | BR3; AC4, AC18 |
| AB2 | A client sends an old RM id, an FG item without the flag, or a unit outside the conversion | BR1, BR6; AC1, AC2, AC8 |
| AB3 | Two buyers allocate one Work Order to two PO lines at the same time beyond its open quantity | Existing allocation lock and check, on item Work Orders; race test |
| AB4 | A line in a large unit hides a stock fraction that the ledger rounds | BR15; AC16, AC26 |
| AB5 | A line unit changes after a shipment and changes the meaning of the shipped quantity | BR24; AC27 |
| AB6 | A price per ROLL is synced as the master price per PCS | BR12; AC25 |
| AB7 | An item goes to Trash while its PO line or QC incoming is open, and the receive then fails or posts to a trashed item | BR30; AC36, AC37 |
| AB8 | A client calls the old-row shipment save and creates an old QC incoming on `staging` | BR28; AC34 |
| AB9 | A back-dated `Tanggal Terima` moves item stock into the past and changes an earlier balance | BR31; AC38 |
| AB10 | Two rows of one item at one destination in one action collide in the ledger, or merge and lose the per-row audit | BR32; AC39 |
| AB11 | Goods back from a loan go straight to usable GOOD stock without a check, or an issued sample stays in GOOD | BR33; AC42, AC43 |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | This README |
| C2 | Actors, permissions, scope | Clear | Existing keys (BR20); S4-2: QC keys and the item Trash key unchanged (BR30) |
| C3 | Scope and non-goals | Clear | User, 2026-12-11 (split, old PO, handover out); S4-2: handover module removed (#925, #926), old QC rows hidden (user, 2026-12-15, Q1) |
| C4 | Rules and examples | Clear | BR1–BR32, AC1–AC42; S4-2 rows checked against BR8 (exact factor) and BR15 (FG whole, RM 2 decimals) |
| C5 | Data, lifecycle, delete | Clear | BR2 (ADR 0029); posted records unchanged; S4-2: Trash blocked while a PO line or QC incoming item is open (BR30, user Q3) |
| C6 | States and transitions | Clear | PO and incoming states unchanged; S4-2: old QC incomings in progress stop on `staging` (BR3, user Q1); the BR30 open sets use the BR11 PO statuses and the QC incoming statuses before INSPECTION_COMPLETED |
| C7 | UX flow and list mode | Clear | Same screens and list modes; a unit picker on the PO line; quantities in the line unit (BR9). S4-2: QC lists show item rows only (BR3); FG destination optional per item (BR13); `ui.md` QC rows |
| C8 | Edge, failure, abuse | Clear | AB1–AB10, weak points 1–11; S4-2: two rows of one item at one destination allowed (BR32, user Q5); the ledger shape is ARC's (weak point 9) |
| C9 | Integrations and background | Clear | Integration purchase order removed (BR19); no queue |
| C10 | Non-functional | Clear | Dev volume: 607 lines, 123 POs; S4-2: posting time, no back-dated stock (BR31, ADR 0023); stock never negative (BR14) |
| C11 | Impact on modules and contract | Clear | Findings; `@erp/shared` purchase, qc, integration; S4-2: `qc/incoming`, `qc/issue`, PO detail receipts, tracking error code (BR27, BR29), item Trash (BR30) |
| C12 | Terminology | Clear | Item, SKU, unit conversion, line unit (`docs/product-context.md`) |
| C13 | Completion signal | Clear | AC1–AC32 (S4-1); AC12–AC17, AC33–AC44 (S4-2); release gate with ID1–ID5 |

## SOP decisions

| Rule | Choice |
|---|---|
| D11, S13 | No delete strategy changes; posted PO, QC, and receipt rows stay; the item FK is Restrict and the item permanent delete answers 409 `ITEM_HAS_PURCHASE` (`data.md`) |
| D13 | Owner, item pair, unit, and factor CHECKs; unique `(po_id, item_id, unit_id)`; composite FKs of the QC chain on `item_id` (`data.md`) |
| D14 | One active PO per item, the Work Order allocation, and the unit lock run under the existing PO, Work Order, and unit locks (`flow.md` → Locks) |
| S01, S05 | Permission keys unchanged; the item options lookup checks the read key of the supplier category in the service (`api.md`) |
| S10, S12 | Line total, item-unit quantity, and the frozen factor are computed on the server; FG whole and RM 2-decimal quantities are refused, never rounded (BR15) |
| S11 | Existing `idempotency_key` of PO drafts, shipments, and QC posts stays |
| H06 | Breaking, in the same PR as `apps/web`: requests use `item_id` and `po_item_slug` (no `rm_slug`); responses drop the `rm` object, `rm_code`, `rm_name`, `uom`, and `paired_fg` (BR18). The frozen compat tests of PO responses retire; Rollout: reload the web app after deploy (po-discount precedent, `po.discount.schema.test.ts:116`) |
| A08 | No new `src/lib` helper imports a module; the unit factor helper comes from `@erp/shared` `lib/unit-ratio.ts` |
| DS-G02 | Identity column "SKU" first, then "Nama" with the type chip (`ui.md`) |

## Clarifications

### Session 2026-12-11

- Q: How many PRs? → A: two, S4-1 PO and S4-2 QC. Applied: Delivery, BR22, QA scope.
- Q: Old PO rows on `staging`? → A: follow ADR 0029, hide them; Prodev and Discontinue to PO stop until S9.
  Applied: BR3, BR4, weak point 6, ID5.
- Q: D13, first answer → A: "coba pull dulu dari staging karena harusnya ada flow baru". Finding: the branch was
  already at `origin/staging`; the new flow is the direct receipt of arrival-document BR12–BR21 and shipment-arrival.
  Applied: Codebase findings; the old handover flow is a non-goal.
- Q: D13 in the direct receipt flow? → A: as arrival-document BR13: the FG Warehouse per item is optional.
  Applied: BR13, AC12, ID3.
- Q: Purchase unit storage? → A: option A, the unit on the PO line only. Applied: BR6–BR8, ID1, ID2, non-goals.
- Q: Unit of shipment, `Terima Fisik`, QC, and Open PO? → A: the line unit; the ledger in the item unit.
  Applied: BR8, BR9, BR17.
- Q: Fraction after conversion? → A: "kan bentuknya sudah FG kalau KT*-* dan uom PCS" (a bought FG item is a `KT*`
  item in PCS, so whole numbers fit). The RM case stays open (Q7). Applied: BR15.
- Q: Candidate to PO line unit? → A: the item unit; the buyer changes it by hand. Applied: BR10, AC10.
- Q7: RM quantity with more than 2 decimals after conversion? → A: "Kemungkinan belinya juga Kiloan kok" (KA is
  bought by KG, so the case is rare). ASSUMPTION A1: refuse such a quantity with 422; never round. Applied: BR15, AC26.
- Q8: master price and sync for a line in another unit? → A: only for a line in the item unit. Applied: BR12, AC25.
- Q9: integration purchase order? → A: "kemungkinan integrations ini akan kita hapus". Follow-up → A: remove the
  endpoints in S4-1. Applied: BR19, AC20, weak point 8 closed.
- Q10: when can the line unit change? → A: in the draft, and by amend before the first shipment. Applied: BR24, AC27.

### Session 2026-12-11 (design)

- Q: Source of the PO line item picker? → A: "jangan gunakan inventory RM … akan saya hapus" (legacy inventory RM and
  FG screens go away). Applied: a purchase-owned item lookup (`api.md`), no call to `/inventory/rm`.
- Q: Line factor frozen or live? → A: frozen on the PO line at save; amend stores it again. Applied: BR8, `data.md`.
- Q: Unit of the AQL plan for a ROLL line of a PCS item? → A: "coba cari cara handle case tersebut". Proposal (SA):
  AQL applies when the line unit or the item unit is `PCS`; the lot size is the lot quantity in `PCS` through the
  frozen factor. Applied: BR16, AC17. Confirmed by the user at the start bundle (2026-12-11).
- Q: Integration purchase order scope? → A: remove it from the scope registry. Applied: BR19, `api.md`.

### Session 2026-12-11 (contract lock, ARC decisions, no question)

- Decision (ARC, superseded 2026-12-13 by BR18): item fields on the PO detail go into the PO-level map `item_lines`; the line list adds no field;
  the frozen compat schemas keep parsing (BR18). Applied: `api.md` → Contract rules.
- Decision (ARC): a PO_ITEM approval correction of an item line is named by `po_item_slug` (BR7 allows two lines of
  one item). Applied: `api.md`, BR21.
- Decision (ARC): the BR24 error code is `PO_LINE_UNIT_LOCKED`. Applied: `api.md`.

### Session 2026-12-13 (staging sync: termin-tracking S1–S4)

- Q: Termin-tracking S3-C makes every shipment need a document, so BR22 blocks every shipment of an item PO between
  S4-1 and S4-2. Keep two PRs? → A: keep two PRs and block every shipment. Applied: BR22, AC23, `flow.md` → Rollout.
- Q: How does an item line show on the new Delivery production list? → A: "harusnya ikut items dong karena rm dan
  fg legacy tidak akan digunakan lagi di staging": item fields. Applied: BR3, BR26, AC32, `api.md`, `ui.md`.
- Decision (SA, from ADR 0029): the production auto-start reads item lines only (BR25, AC31).
- Q: The PO line list still carries the item in the `rm` object (ARC lock decision). Follow items there too? → A:
  "Ikut items juga di list baris PO … jangan gunakan lagi fg dan rm legacy, items adalah pengganti mereka".
  Applied: BR18, BR21, AC19, H06, `api.md` → Contract rules, plan T33 and T34. Supersedes the 2026-12-11 ARC
  decisions on `item_lines` and the compat `rm` object.

### Session 2026-12-15 (S4-2 discovery delta)

- Q1: Old QC rows on `staging` after S4-2 (QC incomings, lots, and goods issues with `rm_id`)? → A: hide them
  everywhere (BR3, ADR 0029). Old incomings in progress stop on `staging`; production waits for S12. Applied: BR3
  (replaces arrival-document BR20 on `staging`), BR28, non-goals, C3, C6.
- Q2: Destination of FG item lines? → A: an FG Warehouse is optional per item (D13, BR13). The default stays the
  shipment destination, so FG item stock may sit in a RAW_MATERIAL Warehouse. Applied: BR13, AC16, AC40, AC41, `ui.md`.
- Q3: An item goes to Trash while its PO line or QC lot is open? → A: block the Trash move with 409, after
  `ITEM_HAS_ACTIVE_TRANSFER` (`item-trash.service.ts:36-39`). `ITEM_HAS_PURCHASE` already blocks only the permanent
  delete. Applied: BR30, AC36, AC37, AB7, weak point 11, C5.
- Decision (no question, source ADR 0023): a back-dated `Tanggal Terima` stays on the receipt and the QC rows; the
  item stock moves at the posting time, never back-dated. Arrival-document BR15 and BR16 keep the receive date as
  the arrival date. Applied: BR14, BR31, AC38, AB9.
- Q5: Two rows of one item at one destination in one QC action? → A: allowed; one stock movement per row (audit). ARC
  designs the posting group. Applied: BR32, AC39, AB10, weak point 9.
- Inventory fixes (`/tmp/item-s4-2-qc/discovery-inventory.md` §9, SA): the handover non-goal reworded (module removed);
  BR13 line references and the `Terima Fisik` change; BR14 (a loan settlement posts no stock), AC42; AC14 (open
  quantity 0.1 ROLL on the line, Open PO +50 PCS); AC16 (RAW_MATERIAL Warehouse W1); BR15 (QC keys on the item type).
- S4-2 items from plan S4-1: BR22 removed (BR27, AC33); N14 old-row shipment save closed (BR28, AC34); N8 on QC and
  receipt responses (BR29, AC35).

### Session 2026-12-15 (S4-2 goods issue)

- Q: How do goods issues of items move stock? Research: SAP books a sample withdrawal as destructive (movement 331, 333)
  and posts returns to blocked or inspection stock (651, 655, 657; 322 after the receipt); Odoo uses a quarantine or a
  failure location before stock. → A: "Keduanya ke REJECT": the issue moves GOOD to REJECT (the goods stay in the
  Warehouse), a LOAN return moves no stock (the goods stay REJECT until a condition change or a disposal), a LOAN
  settlement removes REJECT. Applied: BR14, BR33, AC42–AC44, BR30 (an open LOAN blocks Trash).
- Decision (SA, from BR11 and the purchase flow, no question): the open sets of BR30 are the BR11 PO status set and the
  QC incoming statuses before the end of the flow (user: the rules already exist).

## Ready

Ready: 2026-12-11, user (SA: mikaeladityan.99@gmail.com). Next: SA (`ui.md` requirements, `feature-design` step 6 part A).

SA hand-off (2026-12-11): `ui.md` requirements written (Screen design decisions, Screen flow, Elements, Permission
matrix). Self-review part A: PASS — every answer of the 2026-12-11 sessions is in a BR, AC, or `ui.md`; one
ASSUMPTION row (A1) plus the BR16 proposal that the user confirms at the start bundle; each AC is a black-box case;
every changed screen has a Screen flow node and an Elements table; no empty matrix cell. Open questions for ARC:
the PO line key and unique keys with the unit (BR7), the frozen factor columns (BR8), the item posting link on
`purchase_receipt_items`, and the removal list of the integration purchase order (BR19). SA executor: claude opus 5.5
(this session). Next: ARC.

S4-2 Ready: 2026-12-15, user (SA: mikaeladityan.99@gmail.com). Goods issue rule BR33 and AC43–AC44 added at the Ready stop. SA delta 2026-12-15: BR3, BR13, BR14, BR15, BR22 (status) changed; BR27–BR32 new; AC13, AC14,
AC16 changed; AC33–AC42 new; AB7–AB10; Coverage C2–C13 updated; `ui.md` QC rows (BR3 lists, BR13 destination, BR29
identity). Self-review: PASS. Every 2026-12-15 answer is in a BR, an AC, or `ui.md`; each new rule has an example,
and each rule that refuses has a negative example; every number was checked against BR8 and BR15. Open questions for
ARC: the posting shape of BR32 against the ledger key `(posting_group_id, item_id, warehouse_id, stock_condition)` and
the planned UNIQUE `purchase_receipt_items.item_stock_movement_id` (weak point 9); the 409 code of BR30; the
sampling-plan field for the lot quantity in the line unit (BR16, `lot_qty` is an int in `PCS`); the stored-plan lot
size; `GET /qc/incoming/destination-warehouses` (no change expected, BR13 is a receive check); the LEGACY create path
of QC incoming. Resolved at the Ready stop: the BR30 open sets (from BR11, no question) and an open LOAN goods issue blocks Trash (BR33). SA executor: claude opus 5.5 (subagent). Next: user (Ready stop), then ARC.
