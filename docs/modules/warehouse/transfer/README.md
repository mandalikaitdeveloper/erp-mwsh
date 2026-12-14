# Warehouse transfer

Changed on 2026-12-06 by [item stock S7f](../item-stock/README.md) (BR76–BR87, ADR 0028): an item transfer may have one outlet end. A Kiriman goes from a Gudang to an outlet that it supplies (GOOD lines; the outlet receives in one step). A Retur goes from an outlet to a Gudang that supplies it (RETURN lines; draft then Send). The Gudang side keeps every S7c1 step, key, and scope. Design: `../item-stock/api.md` and `flow.md` → S7f.
> 2026-12-14: the QC handover (Penyerahan RM) was removed from the code ([plan](../../../../docs/plans/2026-12-14-remove-qc-handover.md)). Text below about the handover is history.

Status: implemented ([plan](../../../plans/2026-11-21-warehouse-transfer.md), branch `feature/warehouse-transfer`). Revision 2026-11-22 (Warehouse scope and supply route, BR28–BR35): implemented ([plan](../../../plans/2026-11-22-warehouse-transfer-scope-supply.md))
Owner modules: backend `apps/api/src/modules/application/warehouse/transfer/`, contract `packages/shared/src/warehouse/transfer/`, frontend `apps/web/src/features/warehouse/transfer/`
Base path: `/api/app/warehouse/transfer`
Design: [ui](ui.md), [api](api.md), [data](data.md), [flow](flow.md), [ADR 0009](../../../architecture/0009-in-transit-warehouse.md)
Plans: [2026-11-21-warehouse-transfer](../../../plans/2026-11-21-warehouse-transfer.md), [2026-11-22-warehouse-transfer-scope-supply](../../../plans/2026-11-22-warehouse-transfer-scope-supply.md)
Related: [warehouse/supply](../supply/README.md) (the relation "Dipasok dari" that BR34 reads), [warehouse/access-scope](../access-scope/README.md) (the Warehouse scope that BR28 reads)

Revision 2026-11-28 (planned, [ux-flow](../ux-flow/README.md)): the list tab "Perlu Tindakan Saya", the menu badge, the stepper, and the card "Menunggu" (ux-flow BR16–BR18). The server flow does not change (ux-flow BR19).

## Purpose

Move stock of one item from one Warehouse to another Warehouse with one document. The document
records who asked, who approved, who sent, and who received. The item stays the same entity: RM
stays RM, and FG stays FG.

## Problem and impact

- Problem: the ERP has no document for a stock move between two Warehouses. Today a move needs
  two manual adjustments, one per Warehouse. The two adjustments share no document, no approval,
  and no `posting_group_id`.
- Who has it: the staff and the head of each Warehouse (RM and FG).
- Outcome: one transfer document moves the stock of both Warehouses, with an approval between
  the two Warehouses.
- Success signal: every stock move between two Warehouses has one transfer document, and for
  each document sent = received + returned + lost + open difference (ASSUMPTION A8).
- Non-goals (user, 2026-11-21): the change of RM into FG. RM goes to production first, and
  production makes the FG. Production is not part of this module.
- Non-goals (findings): transfers to or from an Outlet (the integration API owns them,
  `docs/product-context.md:115-122`), and the QC handover from a QC_INCOMING Warehouse
  (`docs/modules/qc/handover-to-fg/`).
- Affected modules and data: `inventory` (FG and RM stock), `warehouse`, `stock_movements`,
  `fg_stocks`, `rm_stocks`, and the permission registry.

Revision 2026-11-22 (scope and supply):

- Problem: after the merge of PR #391, a Role with `warehouse:read:<slug>` and transfer keys acts
  on the transfers of every Warehouse (BR20). A maker can also send stock to any `STANDARD`
  Warehouse, also to one that never gets stock from the source.
- Who has it: the staff and the heads of each Warehouse, and the RBAC administrator who gives the
  transfer keys.
- Outcome: each transfer action applies the Warehouse scope of its side (source or destination).
  A transfer goes only to a Warehouse that is supplied from the source ("Dipasok dari",
  [warehouse/supply](../supply/README.md)). The Role editor shows the order of the two grants.
- Success signal: a Role with only `warehouse:read:a` and every transfer key lists only the
  transfers of A, and cannot receive at B. A transfer from A to a Warehouse that A does not
  supply is refused.
- Non-goals: DRP and outlet replenishment do not change; a Warehouse to Outlet shipment document
  stays out of scope (PRD `idea` rows).

## Codebase findings

- Exists: `postStockEntries(tx, entries, context)`, the one stock posting primitive
  (`apps/api/src/lib/stock-ledger.ts:240`). It locks the Warehouse row `FOR SHARE`, the item row,
  and the balance rows in a fixed order (`:53-65`). It refuses a negative balance with 400
  `STOCK_INSUFFICIENT` for the target month and every later month (`:131`, `:275-290`).
- Exists: one posting writes all its movements under one `posting_group_id`
  (`stock-ledger.ts:305-359`). The stock contract requires one `posting_group_id` for a transfer
  pair (`docs/superpowers/contracts/2026-10-16-qc-stock-contract.md:118-120`).
- Exists: `QCHandover`, the nearest neighbor. Statuses DRAFT, PENDING_QC_APPROVAL,
  PENDING_RM_APPROVAL, APPROVED, RECEIVED, REJECTED, CANCELLED, REVERSED
  (`apps/api/prisma/schema.prisma:2418-2427`).
  - Two approval stages in a fixed order. The maker and the revision author cannot decide. The
    two stage actors must differ
    (`apps/api/src/modules/application/qc/handover/handover.service.ts:624-637`).
  - Stock moves only at receive, in one transaction: minus at the source and plus at the
    destination (`handover.service.ts:719-729`). Approval moves no stock.
  - No in-transit state (`handover.service.ts:55`, `docs/product-context.md:134-137`).
  - No partial receive: a different physical quantity is refused with `QC_QUANTITY_MISMATCH`;
    the document is revised and approved again (`handover.service.ts:705-710`).
  - Reverse: RECEIVED only, once, posts the opposite entries (`handover.service.ts:770-832`).
  - Number `QCH-YYYYMM-00001` from an advisory lock plus a MAX scan
    (`apps/api/src/modules/application/qc/internal/qc.shared.ts:112-137`).
- Exists: `StockDocumentSequence` with the types `RJF` and `RJR` only
  (`schema.prisma:145-148`, `:1878-1888`). Its issuer is private to the FG reject service
  (`apps/api/src/modules/application/inventory/fg/stock/reject/reject.service.ts:124-137`).
- Exists: document idempotency with `idempotency_scope`, `idempotency_key`, and `request_hash`
  (`schema.prisma:1356-1358`; helpers `apps/api/src/lib/idempotency.ts:7-13`).
- Exists: the Warehouse type rule lives in services only. RM adjust needs `RAW_MATERIAL`
  (`inventory/rm/stock/stock.service.ts:484-490`); FG adjust needs `FINISH_GOODS`
  (`inventory/fg/stock/stock.service.ts:494-505`). Manual writers refuse a `QC_INCOMING`
  Warehouse (`rm/stock/stock.service.ts:497-502`). The ledger does not check the type.
- Exists: stock conditions GOOD, HOLD, REJECT for RM and GOOD, REJECT for FG
  (`packages/shared/src/enums.ts:96-102`). Manual adjust and the handover move GOOD only
  (`rm/stock/stock.service.ts:508`, `handover.service.ts:726-727`).
- Exists: the correction window of at most 6 months back and no future month
  (`rm/stock/stock.service.ts:81-89`).
- Exists: the legacy spec reserves `ref_type` `FG_TRANSFER` and `RM_TRANSFER`, and names the
  future module `inventory/transfer`
  (`docs/superpowers/specs/2026-07-16-fg-rm-stock-monitoring-design.md:153`, `:171`, `:506`).
- Exists: paged lists in the neighbor screens
  (`apps/web/src/features/qc/handover/components/handover-list-table.tsx:51-57`).
- Reuse: `postStockEntries` for every stock write; `logActivity`
  (`apps/api/src/lib/activity-logger.ts:84-91`); `lockStockWarehouse` (`stock-ledger.ts:68-73`).
- Affected: the transfer is a new caller of `postStockEntries`; the function does not change.
  The system Warehouse changes the `warehouse` module, the integration Warehouse reply, and the
  web Warehouse screens. The `inventory` module does not change (user, 2026-11-21).
  `flow.md` → Affected readers and writers lists each file.
- Not found: a transfer module, a transfer permission key, an in-transit stock bucket, a stock
  period closing or lock, and a DB CHECK that ties RM or FG stock to the Warehouse type.
- Not found on this branch: the Warehouse access scope (`warehouse:read:<slug>`). It lives on
  `feature/warehouse-access-scope` (draft PR #391, not merged). Its docs put transactions
  between Warehouses out of its scope.
- Practice: a one-step transfer posts the issue and the receipt in one document; a two-step
  transfer posts the issue to stock in transit and a later receipt. SAP proposes two steps when
  each site has its own responsible employee (SAP Learning, "Performing Stock Transfers Between
  Plants",
  <https://learning.sap.com/courses/inventory-management-and-physical-inventory-in-sap-s-4hana/performing-stock-transfers-between-plants>).
- Practice: stock in transit cannot be counted; close open transfers before a physical inventory
  (SAP Learning, "Performing Stock Transfers Between Storage Locations",
  <https://learning.sap.com/courses/inventory-management-in-sap-cloud-erp/performing-stock-transfers-between-storage-locations-2>).
- Practice: a transfer order ships and receives lines or parts of lines, and stock in transit is
  not available for use (Microsoft Learn, "Transfer orders",
  <https://learn.microsoft.com/en-us/training/modules/configure-inventory-management-dyn365-supply-chain-mgmt/transfer-orders>).
- Practice: an in-transit location holds the stock between two warehouses and does not change the
  valuation (Odoo 18, "Inter-warehouse replenishment",
  <https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/inventory/warehouses_storage/replenishment/resupply_warehouses.html>).
- Practice: each automated inventory step needs reconciliation, exception reporting, and
  segregation of duties (Deloitte, "Control considerations for inventory management",
  <https://www.deloitte.com/us/en/services/audit-assurance/blogs/accounting-finance/control-considerations-for-inventory-management.html>).
- Practice: a move of goods between branches is a taxable delivery unless the VAT place is
  centralized (DJP, "Pemusatan Tempat PPN Terutang", <https://pajak.go.id/id/pemusatan-tempat-ppn-terutang-0>,
  read 2026-11-21). The ERP stores no money on a transfer, so no tax invoice is in scope.
- Recommendation: one transfer document per move, RM to an RM Warehouse or FG to an FG Warehouse,
  with an approval between the two Warehouses, built on `postStockEntries`. The posting pattern
  (in transit or direct) is the first question for the user.

Weak points of the request:

1. "Gudang RM ke Gudang FG" had two readings. The user settled it on 2026-11-21: RM becomes FG
   only through production, which is out of scope.
2. The user wants a flow like `QCHandover`. `QCHandover` has no in-transit state and moves stock
   only at receive (`handover.service.ts:55`, `:719-729`). The two-step practice moves stock at
   send. The two patterns conflict; the user must choose one.
3. The Warehouse access scope is not merged. A rule "only the staff of Warehouse X act for
   Warehouse X" has no enforcement primitive on this branch.

Revision 2026-11-22 findings (code at `0901b6aa0`, before the revision; the revision changed the scope, submit, options, and carry code they cite):

- Exists: `resolveWarehouseScope(user)` returns all Warehouses for a system position or a holder of
  `warehouse:read`, else the slugs of the actor's `warehouse:read:<slug>` keys
  (`apps/api/src/modules/application/warehouse/warehouse.shared.ts:10-18`).
- Exists: every transfer route checks static keys only; the detail and the Warehouse options take
  any transfer key (`apps/api/src/modules/application/warehouse/transfer/transfer.route.ts:23-71`).
  The services take no scope (`transfer.service.ts:47`, `:67`, `:108`, `:652`).
- Exists: every write on an existing transfer runs in `withTransfer`: policy lock, transfer row
  `FOR UPDATE`, replay check, then the action (`transfer.service.ts:280-294`). The locked row holds
  `source_warehouse_id` and `destination_warehouse_id` (`internal/transfer.shared.ts:168-181`).
- Exists: `submit` locks no Warehouse and reads no route (`transfer.service.ts:349-358`). Create and
  edit lock both Warehouses `FOR SHARE` before BR2 and BR3 (`transfer.service.ts:215-226`).
- Exists: `warehouseOptions` returns every `STANDARD` Warehouse that is not trashed, at most 500
  (`transfer.service.ts:108-116`); the form filters the destination by type only
  (`apps/web/src/features/warehouse/transfer/components/transfer-form.tsx:91-92`).
- Exists: the transfer keys have the prerequisite `warehouse:transfer:read` only
  (`packages/shared/src/rbac/permission-dependencies.ts:96-103`). The editor adds a missing
  prerequisite by itself (`apps/web/src/features/rbac/role/permission-selection.ts:97-112`), and a
  Warehouse key meets `warehouse:read` (`permission-dependencies.ts:194-202`). The Role save checks
  only BR17 of access-scope, not the prerequisites (`apps/api/src/modules/application/rbac/role/role.service.ts:196`).
- Exists: the editor has one scope "Gudang — Transfer Stok" for the `warehouse:transfer:` keys and
  the panel "Gudang" for every other `warehouse:` key
  (`apps/web/src/features/rbac/permission/permission-scopes.ts:64-66`); a scope switch is
  `editor.setActiveScope` (`apps/web/src/features/rbac/role/components/permissions-dialog.tsx:125`).
- Exists: the Outlet supply relation `outlet_warehouses` is stored on the Outlet side, with a
  priority, and edited through `supply_warehouse_slugs` on the Outlet request
  (`apps/api/src/modules/application/outlet/outlet.service.ts:69-90`, `:194-204`). Details in
  [warehouse/supply](../supply/README.md).
- Exists: a line of a return or loss names `transfer_id` and `transfer_item_id` with two single
  foreign keys; nothing in the database ties the line to the same transfer
  (`apps/api/prisma/schema.prisma:1565-1590`). A receipt line names only `receipt_id` and
  `transfer_item_id` (`schema.prisma:1550-1563`); the service takes its lines from the locked
  transfer (`transfer.service.ts:503-508`).
- Exists: migration `20261122150100_stock_transfers` renames a Warehouse slug `transfer` or
  `dalam-perjalanan` to `<slug>-1` (`migration.sql:281-284`); the unique slug index refuses it when
  `<slug>-1` exists.
- Found: be security F5 says the barcode and the FG search columns have no trigram index. They
  have one: `raw_materials_name_trgm_idx`, `raw_materials_barcode_trgm_idx`
  (`migrations/20260907090000_harden_purchase_database/migration.sql:69-72`),
  `finish_goods_name_trgm_idx`, `finish_goods_code_trgm_idx`
  (`migrations/20261118080000_finish_goods_search_trgm/migration.sql:1-5`). No new index is needed.
- Exists: the month carry takes its Redis lock once with a TTL of 900 s and never renews it
  (`transfer/carry/queue/carry.queue.ts:7`, `:31-34`).
- Practice: Odoo sets "Resupply From" on the receiving warehouse, and one warehouse can be
  resupplied from several warehouses (Odoo 18, "Inter-warehouse replenishment",
  <https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/inventory/warehouses_storage/replenishment/resupply_warehouses.html>).
- Practice: SAP assigns the supplying plant through a special procurement key in the material master
  of the receiving plant, per material (SAP Help, "Customizing Settings for Multi-Plant/Site
  Planning", <https://help.sap.com/SAPHelp_46c/helpdata/EN/f4/7d2d8144af11d182b40000e829fbfe/content.htm>;
  "Stock Transfer from Plant to Plant",
  <https://help.sap.com/saphelp_46c/helpdata/en/f4/7d2d5a44af11d182b40000e829fbfe/content.htm>).
  [Likely] The ERP relation is per Warehouse, as Odoo, not per item, as SAP.
- Practice: check object-level authorization in every function that reads a record by a
  user-supplied id (OWASP API Security Top 10 2023, API1,
  <https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/>).
- Recommendation: apply the scope in the service under the transfer row lock, per side of the
  action; store the supply relation on the receiving Warehouse; check the route on create, edit,
  and submit under the Warehouse `FOR SHARE` locks.

Weak points of the revision request:

1. The editor adds a missing prerequisite by itself. With `warehouse:read` as a prerequisite, a
   transfer key would grant "Semua gudang" silently. BR32 forbids that for the transfer keys.
2. An actor can read a transfer through one side and act on the other side. A 404 there would hide
   a document the actor sees, so BR29 and BR30 answer 403 (ASSUMPTION A16).
3. Editing an applied migration changes its checksum on the local databases. The plan uses
   `migrate deploy` only and never resets the shared development database (A20).

## Actors and permissions

Release 1 had no row scope per Warehouse (BR20, removed). The revision 2026-11-22 adds the
Warehouse scope of the actor per side of the action (BR28–BR31). "Source scope" means the source
Warehouse is in the actor's Warehouse scope; "destination scope" means the same for the
destination; "either" means one of the two.

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Warehouse staff | Read the list, the detail, and the printouts | `warehouse:transfer:read` | either (BR31) | implemented; scope implemented (revision 2026-11-22) |
| Warehouse staff (maker) | Create, edit, submit, and cancel a draft | `warehouse:transfer:write` | source (BR29) | implemented; scope implemented (revision 2026-11-22) |
| Head of the source Warehouse | Approve or reject the prepared quantities before send | `warehouse:transfer:approve-send` | source (BR29) | implemented; scope implemented (revision 2026-11-22) |
| Warehouse staff of the source ("anak gudang") | Enter the prepared quantity; submit it for the send approval | `warehouse:transfer:prepare` | source (BR29) | implemented; scope implemented (revision 2026-11-22) |
| Warehouse staff of the source | Send the prepared goods; confirm returned goods | `warehouse:transfer:send` | source (BR29) | implemented; scope implemented (revision 2026-11-22) |
| Warehouse staff of the destination | Enter the receipt check; record or cancel the outcome of a difference | `warehouse:transfer:receive` | destination (BR30) | implemented; scope implemented (revision 2026-11-22) |
| Head of the destination Warehouse | Approve or reject a receipt check | `warehouse:transfer:approve-receive` | destination (BR30) | implemented; scope implemented (revision 2026-11-22) |
| Loss approver | Approve or reject a recorded loss | `warehouse:transfer:approve-loss` | destination (BR30) | implemented; scope implemented (revision 2026-11-22) |
| System administrator | Change the two approval switches | `system:settings:manage` (exists) | all | implemented |
| RBAC administrator | Give the Warehouse access (step 1) and the transfer actions (step 2) to a Role | `system:role:manage` (exists) | Roles it may edit | implemented |

Every transfer key needs Warehouse access: `warehouse:read` (all Warehouses) or one
`warehouse:read:<slug>` (BR32). The keys give no new permission; the Warehouse keys of
[access-scope](../access-scope/README.md) set where they apply.

A system position passes every permission check. It does not pass the actor rules of BR6, BR13, and BR17.

## Scope

In scope (release 1):
- One transfer document for RM or FG between two Warehouses with the `STANDARD` stock role.
- The steps draft, packing list, prepare, approval, send, receive with a check, and approval.
- Stock in transit between send and receive.
- Partial receive, and three outcomes for a difference: later receipt, return, and loss.
- Two approval switches in Pengaturan System, with a change history.
- Entry from Detail Gudang, and a list of all transfers in the Gudang menu.
- Four printouts: packing list, surat jalan transfer, bukti penerimaan, and berita acara selisih.
- Revision 2026-11-22: the Warehouse scope per side of each action (BR28–BR31), the Warehouse
  access prerequisite and the Role editor steps (BR32, BR33), and the supply route
  (BR34, BR35; relation in [warehouse/supply](../supply/README.md)).
- Revision 2026-11-22, accepted low risks closed: the composite foreign key of a return or loss,
  the slug rename of the transfer migration, the print rounding test (B3-F1), and the month carry
  lock renewal (be security F7).

Out of scope:
- The request from the destination Warehouse: release 2 (user, R3-Q3).
- Production and the change of RM into FG (user).
- Transfers to or from an Outlet, and `QC_INCOMING` Warehouses (findings; BR3).
- HOLD stock (user, Q4).
- Row scope per Warehouse: a later change after PR #391 (user, Q5). Done in the revision
  2026-11-22 (BR28–BR31).
- DRP and outlet replenishment: they do not read the supply relation (user, 2026-11-22; PRD
  `idea` row "multi-echelon DRP").
- A stock movement document from a Warehouse to an Outlet: none exists today; the Outlet relation
  feeds DRP planning only (user clarification 2026-11-22; PRD `idea` row).
- Berita acara and approval for the manual stock adjust of RM and FG: its own feature (user,
  Ready stop; PRD row `idea`).
- Reversal of a finished transfer: use a new transfer in the opposite direction (user, R3-Q4).
- Money, valuation, and tax invoices: the ERP stores no money on a transfer.

## Business rules

"Sent quantity" is the prepared quantity that the send step posts. "Open difference" of a line is
sent minus received, minus returned, minus lost. "Waiting quantity" of a line is the quantity of
its receipt check, returns, and losses that wait for a decision. "Free difference" is the open
difference minus the waiting quantity. A new receipt check or outcome can take the free
difference only.

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A transfer holds one entity type: RM lines only, or FG lines only. | user (first answer); ASSUMPTION A1 | service | implemented |
| BR2 | The source Warehouse and the destination Warehouse differ. | `QCHandover` CHECK (`migrations/20261019090000_qc_incoming/migration.sql:931-944`) | service, DB | implemented |
| BR3 | Both Warehouses have the `STANDARD` stock role and the type of the entity: `RAW_MATERIAL` for RM, `FINISH_GOODS` for FG. | user Q4; `rm/stock/stock.service.ts:484-502` | service | implemented |
| BR4 | A line moves GOOD or REJECT stock. HOLD is refused. The stock keeps its condition at the destination. | user Q4 | service | implemented |
| BR5 | A holder of the write key can edit a transfer only while it is a draft, and can cancel it with a reason at any step before send. | user R3-Q4, review r1 F9; S13 | service | implemented |
| BR6 | With the send approval switch on, the prepared quantities need an approval before send. An actor who saved prepared quantities of the transfer, or who submitted them for the approval, cannot approve or reject them. | user 2026-11-21 (approval after prepare: "takutnya ada adjust dari anak gudang"); review r1 F6 | service | implemented |
| BR7 | A submitted draft becomes a packing list at once. With the send approval switch off, submitted prepared quantities are ready to send at once. | user 2026-11-21; ASSUMPTION A4 | service | implemented |
| BR8 | Rejected prepared quantities return to the prepare step with a reason. The staff can change them and submit them again; the lines and the requested quantities do not change. | user 2026-11-21 | service | implemented |
| BR9 | At prepare, the staff enters a prepared quantity per line, from 0 to the packing list quantity. | user R4-Q1 | service | implemented |
| BR10 | Send posts the prepared quantity: the source stock falls and the in-transit stock rises by the same quantity, in one posting. A line with prepared quantity 0 is not sent. A transfer with no prepared quantity cannot be sent. | user R2-Q1, R4-Q1 | service, `postStockEntries` | implemented |
| BR11 | Send is refused when the source stock is below the prepared quantity. No stock is reserved before send. | `stock-ledger.ts:131`; ASSUMPTION A6 | `postStockEntries` | implemented |
| BR12 | At receive, the staff enters a received quantity per line, from 0 to the free difference of the line. | user Q3, review r1 F1 | service, DB CHECK | implemented |
| BR13 | With the receive approval switch on, a receipt check needs an approval before the destination stock rises. The person who entered the check cannot approve or reject it. | user Q1, R2-Q2, review r1 F5; ASSUMPTION A7 | service, DB CHECK | implemented |
| BR14 | An accepted receipt posts the received quantity: the in-transit stock falls and the destination stock rises, in one posting. | user R2-Q1 | service, `postStockEntries` | implemented |
| BR15 | An open difference is closed by one or more of: a later receipt (BR12–BR14), a return, or a loss. | user R2-Q3 | service | implemented |
| BR16 | A return raises the source stock and lowers the in-transit stock only when the source Warehouse confirms the returned quantity. | user R4-Q2 | service, `postStockEntries` | implemented |
| BR17 | A loss needs a reason and a decision by a holder of the loss key. An actor who recorded the loss, or who entered a receipt check of the transfer, cannot approve or reject it. The approved loss lowers the in-transit stock. | user R4-Q2, review r1 F6 | service, `postStockEntries` | implemented |
| BR18 | A transfer is complete when every line has an open difference of 0. A complete or cancelled transfer accepts no action except read and print. | user R2-Q3; S13 | service | implemented |
| BR19 | In-transit stock is not available stock of the source or the destination Warehouse. It counts in the item total of the stock screens, at the location "Dalam Perjalanan". | Microsoft Learn "Transfer orders"; SAP two-step; user 2026-11-21 | system Warehouse, `postStockEntries` | implemented |
| BR20 | Permission keys gate each action. No row scope per Warehouse applies. | user Q5 | route | removed: replaced by BR28–BR31 (user, 2026-11-22) |
| BR21 | Both approval switches are on at the first deploy. A change of a switch needs `system:settings:manage` and a reason, records who and when, and applies to prepared quantities submitted for the send approval (request-send) and to receipt checks saved after the change. | user R3-Q1, review r1 F5; `schema.prisma:1438-1465`; ASSUMPTION A4 | service | implemented |
| BR22 | Each printout exists from its step: packing list after the draft is submitted, surat jalan after send, bukti penerimaan per accepted receipt, berita acara selisih when a line has a difference or a return or loss outcome. | user R3-Q4, R4-Q3, review r1 F10 | service, print | implemented |
| BR23 | The same request sent twice has one effect. | S11; `apps/api/src/lib/idempotency.ts:7-13` | service | implemented |
| BR24 | Stock in transit counts as stock in the Forecast and the RM Recommendation. | user DQ1 | system Warehouse ([ADR 0009](../../../architecture/0009-in-transit-warehouse.md)) | implemented |
| BR25 | The Stok RM and Stok FG screens show stock in transit as the location "Dalam Perjalanan". | user DQ4 | system Warehouse | implemented |
| BR26 | A user opens a transfer from Detail Gudang or from the list of all transfers. | user DQ3, DQ5 | web | implemented |
| BR27 | At the start of each month, the system writes the open in-transit balance of each item as the balance of the new month, with no stock movement. | user, review r1 F3; `docs/modules/inventory/rm-stock/README.md` BR1, BR6 | job | implemented |
| BR28 | Permission keys gate each action at the route. The service then applies the Warehouse scope of the actor: every Warehouse for a system position or a holder of `warehouse:read`, else the Warehouses of the actor's `warehouse:read:<slug>` keys. | user 2026-11-22 (A); access-scope BR1, BR3, BR13 | route, service | implemented |
| BR29 | The source Warehouse must be in the actor's scope to create, edit, submit, or cancel a transfer, to prepare, to request the send, to approve or reject the send, to send, and to confirm a return. The same holds for the source of the item options. | user 2026-11-22 (A) | service | implemented |
| BR30 | The destination Warehouse must be in the actor's scope to save a receipt check, to approve or reject it, to record a return or a loss, to cancel a waiting return or loss, and to approve or reject a loss. | user 2026-11-22 (A) | service | implemented |
| BR31 | An actor reads a transfer (list, counts, detail, print) only when its source or its destination is in the actor's scope. A transfer outside both answers 404, as a missing transfer. | user 2026-11-22 (A); access-scope BR4; OWASP API1:2023 | service | implemented |
| BR32 | Every transfer key has the prerequisite `warehouse:read`; one `warehouse:read:<slug>` meets it. The Role editor never adds `warehouse:read` for a transfer key by itself. An actor with transfer keys and no Warehouse key reads no transfer and acts on none. | user 2026-11-22 (A); access-scope BR14 | shared dependency map, FE editor, service | implemented |
| BR33 | The Role editor shows the transfer grant in two steps: step 1 Warehouse access in the panel "Gudang", step 2 the transfer actions. While a Role has no Warehouse access, no transfer action can be newly selected, and a warning links to the panel "Gudang". A transfer action that is already selected can still be cleared. | user 2026-11-22 (A, "langkahnya jelas") | FE editor (UX) | implemented |
| BR34 | The destination must be supplied from the source ([supply](../supply/README.md) BR1). Create, edit, and submit of a draft check it. A transfer after submit continues when the relation is removed. | user 2026-11-22 (B) | service | implemented |
| BR35 | The form offers as Gudang asal the Warehouses of the actor's scope, and as Gudang tujuan only the Warehouses supplied from the chosen source. With no such Warehouse, it offers none and tells the user to set the supplied Warehouses in Detail Gudang. | user 2026-11-22 (B) | service (options), web | implemented |

## Acceptance criteria

Base example: RM "Botol 30ml", GOOD. Warehouse A (RM, STANDARD) holds 100. Warehouse B (RM,
STANDARD) holds 0. Transfer T1 asks 40.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given a draft with one RM line, when the maker adds an FG line, then 400 and the draft is unchanged | `/warehouse/transfer/new` | test |
| AC2 | BR2 | Given source A, when the maker chooses destination A, then 400 "Gudang asal dan tujuan harus berbeda" | `/warehouse/transfer/new` | test |
| AC3 | BR3 | Given an RM line, when the destination is an FG-only Warehouse or a `QC_INCOMING` Warehouse, then 400 and no document | `/warehouse/transfer/new` | test |
| AC4 | BR4 | Given a line with condition REJECT qty 5 and A REJECT stock 5, when T is sent and fully received, then A REJECT is 0 and B REJECT is 5; B GOOD is unchanged | `/warehouse/transfer/$slug` | test |
| AC5 | BR4 | Given an RM line, when the maker chooses condition HOLD, then 422 `VALIDATION_ERROR` | `/warehouse/transfer/new` | test |
| AC6 | BR5 | Given T1 as packing list (not sent), when the maker cancels with a reason, then T1 is cancelled and A stays 100 | `/warehouse/transfer/$slug` | test |
| AC7 | BR5 | Given T1 sent, when any actor cancels, then 409 and T1 is unchanged | `/warehouse/transfer/$slug` | test |
| AC8 | BR6 | Given the send switch on and T1 prepared 35 by U4, who submits it, when U2 with the approve-send key approves, then T1 is ready to send; A stays 100 | `/warehouse/transfer/$slug` | test |
| AC9 | BR6 | Given the send switch on and T1 prepared and submitted by U4, when U4 (who also has the approve-send key) approves, then 409 `STOCK_TRANSFER_ACTOR_INVALID` with "Penyiap barang tidak dapat menyetujui persiapannya sendiri" | `/warehouse/transfer/$slug` | test |
| AC10 | BR7 | Given T1 as draft, when U1 submits it, then T1 is a packing list at once. Given the send switch off and T1 prepared 35, when U4 submits the prepared quantities, then T1 is ready to send at once | `/warehouse/transfer/$slug` | test |
| AC11 | BR8 | Given T1 prepared 35 and submitted, when the approver rejects with a reason, then T1 returns to the prepare step with the reason; the staff changes the quantity to 30 and submits again; the lines and the requested quantity 40 are unchanged | `/warehouse/transfer/$slug`, `/warehouse/transfer/$slug/prepare` | test |
| AC12 | BR9 | Given T1 packing list qty 40, when the staff enters prepared 35, then it is saved; when the staff enters 41, then 400 | `/warehouse/transfer/$slug/prepare` | test |
| AC13 | BR10 | Given T1 prepared 35 and ready to send, when the staff sends, then A is 65, in transit is 35, and B is 0 | `/warehouse/transfer/$slug` | test |
| AC14 | BR10 | Given every line prepared 0, when the staff uses "Simpan dan Ajukan" (or submits saved quantities of 0), then 400 and no status, quantity, version, event, or stock changes | `/warehouse/transfer/$slug/prepare` | test |
| AC15 | BR11 | Given T1 prepared 35 and ready to send, and A fell to 30 through another document, when the staff sends, then 400 `STOCK_INSUFFICIENT`; A stays 30 | `/warehouse/transfer/$slug` | test |
| AC16 | BR12 | Given T1 sent 35, when the receiver enters 30, then the check is saved with difference 5; when the receiver enters 36, then 400 | `/warehouse/transfer/$slug/receive` | test |
| AC17 | BR13, BR14 | Given the receive switch on and a check of 30 by U3, when U4 with the approve-receive key approves, then B is 30 and in transit is 5 | `/warehouse/transfer/$slug` | test |
| AC18 | BR13 | Given the same check by U3, when U3 approves it or rejects it, then 409 `STOCK_TRANSFER_ACTOR_INVALID` and B stays 0 | `/warehouse/transfer/$slug` | test |
| AC19 | BR13, BR14 | Given the receive switch off, when U3 saves the check of 30, then B is 30 and in transit is 5 at once | `/warehouse/transfer/$slug/receive` | test |
| AC20 | BR15 | Given T1 with open difference 5, when a later receipt of 2 is accepted, then B is 32 and the open difference is 3 | `/warehouse/transfer/$slug/receive` | test |
| AC21 | BR16 | Given open difference 3, when the receiver records a return of 2, then A stays 65 and in transit stays 3; when the source confirms 2, then A is 67, in transit is 1, and the open difference is 1 | `/warehouse/transfer/$slug` | test |
| AC22 | BR17 | Given open difference 1, when the receiver records a loss of 1 with a reason and a loss approver approves, then in transit is 0 and the open difference is 0 | `/warehouse/transfer/$slug` | test |
| AC23 | BR17 | Given a loss of 1 recorded by U5 on a transfer whose receipt check U3 entered, when U5 or U3 approves or rejects it, or when the reason is empty, then it is refused and in transit is unchanged | `/warehouse/transfer/$slug` | test |
| AC24 | BR18 | Given AC22 done, then T1 is complete, and 35 = 32 received + 2 returned + 1 lost; a new receipt on T1 is refused with 409 | `/warehouse/transfer/$slug` | test |
| AC25 | BR19 | Given T1 sent 35 and nothing received, when a user opens the stock of A and of B, then A shows 65 and B shows 0; a manual adjust or a new transfer cannot take the 35 from A or from B | `/inventory/rm/stock`, `/warehouse/transfer/$slug` | test, QA black box |
| AC26 | BR28 | Given a token without `warehouse:transfer:write`, when it creates a draft, then 403; without a token, then 401 | - | test |
| AC27 | BR21 | Given the send switch on and T2 waiting for the send approval, when the administrator turns the switch off, then T2 still needs its approval; a transfer whose prepared quantities are submitted after the change needs none, also when its draft was submitted before; the history shows the actor and the time | `/system-settings` | test |
| AC28 | BR21 | Given a token without `system:settings:manage`, when it changes a switch, then 403 | `/system-settings` | test |
| AC29 | BR22 | Given T1 as packing list, when the user prints, then the packing list shows qty 40; the surat jalan is not offered before send | `/warehouse/transfer/$slug` | QA black box |
| AC30 | BR22 | Given the receipt of 30 from 35, when the user prints, then the bukti penerimaan shows sent 35, received 30, difference 5, and the berita acara selisih is offered | `/warehouse/transfer/$slug` | QA black box |
| AC31 | BR23 | Given a send request with one idempotency key, when it is sent twice, then A is 65 (not 30) and both replies show the same document | - | test |
| AC32 | BR24 | Given T1 sent 35 and nothing received, when the RM Recommendation reads the stock of "Botol 30ml", then the stock is 100 (65 at A + 35 in transit), the same as before the send | Rekomendasi RM | test |
| AC33 | BR25 | Given T1 sent 35 and nothing received, when a user opens Stok RM for "Botol 30ml", then the locations show A 65 and "Dalam Perjalanan" 35 | `/inventory/rm/stock` | test, QA black box |
| AC34 | BR26 | Given Warehouse A with T1 as source, when a user opens Detail Gudang A, then the tab Keluar lists T1 and "Buat Transfer Stok" opens the form with Gudang asal A; a `QC_INCOMING` Warehouse shows no such section | `/warehouse/$slug` | test, QA black box |
| AC35 | BR26 | Given T1 (A to B) and T3 (C to A), when a user opens the menu Transfer Stok and filters Gudang asal A, then the list shows T1 only | `/warehouse/transfer` | test |
| AC36 | BR15 | Given open difference 3 and a waiting return of 2 on T1 (free difference 1), when the receiver records a loss of 2, then 400. When the receiver cancels the return, then the free difference is 3 again and no stock changes | `/warehouse/transfer/$slug` | test |
| AC37 | BR27 | Given T1 sent 35 on 30 November and nothing received, when the month carry runs on 1 December, then "Dalam Perjalanan" shows 35 in December on Stok RM, the RM Recommendation of December counts the 35, and no stock movement is added. A second run changes nothing | `/inventory/rm/stock` | test |
| AC38 | BR6 | Given the send switch on, U4 prepares 35 on T1, U5 changes it to 40, and U4 submits, when U5 approves, then 409 `STOCK_TRANSFER_ACTOR_INVALID`; when U2, the maker of the draft, approves, then T1 is ready to send | `/warehouse/transfer/$slug` | test |
| AC39 | BR21 | Given a new deployment, when the administrator opens Pengaturan System, then both switches are on. When the administrator saves a change with an empty reason, then 422 | `/system-settings` | test |
| AC40 | BR19, BR25 | Given T1 sent 35 and nothing received, when a user opens Stok RM for "Botol 30ml", then location A shows available 65, location "Dalam Perjalanan" shows 35, and the item total shows available 100 and physical 100 | `/inventory/rm/stock` | test |

Revision example (2026-11-22): Warehouses A, B, C, and D (RM, `STANDARD`). B and C are
supplied from A ([supply](../supply/README.md)); D is supplied from no Warehouse. A holds 100 of
"Botol 30ml" GOOD. Roles: RA holds `warehouse:read:a` and the eight transfer keys; RB holds
`warehouse:read:b` and the eight transfer keys; RN holds the eight transfer keys only; RALL holds
`warehouse:read` and the eight transfer keys. T1 goes from A to B and asks 40; T2 goes from A to C.
A decision of RA or RB in an example comes from an actor who did not prepare, check, or record
that entry (BR6, BR13, BR17).

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC41 | BR29 | Given RB, when it creates a draft from A to B, then 400 `STOCK_TRANSFER_INVALID` "Gudang tidak ditemukan" and no document; RA gets the draft (201). When RB asks the item options of source A, then 400 "Gudang asal tidak ditemukan" | `/warehouse/transfer/new` | test |
| AC42 | BR29 | Given T1 prepared 35 and ready to send, when RB sends it, then 403 `STOCK_TRANSFER_SCOPE_FORBIDDEN` and A stays 100; when RA sends it, then A is 65 and in transit is 35 | `/warehouse/transfer/$slug` | test |
| AC43 | BR29 | Given T1 waiting for the send approval, when RB approves, rejects, or cancels T1, then 403 `STOCK_TRANSFER_SCOPE_FORBIDDEN` and the status and version of T1 do not change | `/warehouse/transfer/$slug` | test |
| AC44 | BR30 | Given T1 sent 35 and the receive switch off, when RA saves a receipt check of 30, then 403 and B stays 0; when RB saves it, then B is 30 and in transit is 5 | `/warehouse/transfer/$slug/receive` | test |
| AC45 | BR30 | Given T1 with open difference 5 and a waiting loss of 1 recorded by RB, when RA approves the loss, then 403 and in transit stays 5; when another RB actor approves it, then in transit is 4 | `/warehouse/transfer/$slug` | test |
| AC46 | BR29, BR30 | Given T1 with open difference 4, when RA records a return of 2, then 403; when RB records it, then the return waits. When RB confirms the return, then 403; when RA confirms it, then A is 67 and in transit is 2 | `/warehouse/transfer/$slug` | test |
| AC47 | BR31 | Given T1 and T2, when RB opens the list, then it shows T1 only, the total is 1, and the group counts count T1 only; the detail and every printout of T2 answer 404. RA lists T1 and T2. RB with the filter `destination_warehouse=c` gets an empty list | `/warehouse/transfer` | test, QA black box |
| AC48 | BR32 | Given RN, when it opens the list, then the list is empty and the total is 0; the detail of T1 answers 404; a create from A to B answers 400 "Gudang tidak ditemukan" | `/warehouse/transfer` | test |
| AC49 | BR32 | Given a Role with the scope "Gudang tertentu" A, when the administrator selects `warehouse:transfer:prepare`, then the editor adds `warehouse:transfer:read` only, and the Role holds no `warehouse:read`. Given "Tidak ada akses", the transfer action controls are disabled and no key changes | Role editor | logic test, UI test |
| AC50 | BR33 | Given a Role with "Tidak ada akses", when the administrator opens "Gudang — Transfer Stok", then step 1 shows "Belum diatur", the warning of `ui.md` shows with the button "Buka Akses Gudang", and the button opens the panel "Gudang". After "Gudang tertentu" A, step 1 shows "Gudang tertentu: A" and the actions can be selected | Role editor | UI test, QA black box |
| AC51 | BR32, BR33 | Given a saved Role with `warehouse:transfer:send` and no Warehouse key, when the editor opens, then the warning lists the key as not effective, its checkbox stays enabled so the administrator can clear it, the key stays until a save, and a save of the Role is accepted (200) | Role editor | UI test, QA black box (BB-AC51) |
| AC52 | BR34 | Given RA, when it creates a draft from A to D, then 400 `STOCK_TRANSFER_ROUTE_INVALID` "Gudang tujuan tidak dipasok dari gudang asal" and no document; a draft from A to B is created. An edit of a draft from A to B into A to D answers the same 400 and keeps B | `/warehouse/transfer/new` | test |
| AC53 | BR34 | Given draft T4 from A to B and T1 as packing list, when the relation "B dipasok dari A" is removed, then the submit of T4 answers 400 `STOCK_TRANSFER_ROUTE_INVALID` and T4 stays a draft; T1 goes on: after prepare 35 and send, A is 65 and in transit is 35 | `/warehouse/transfer/$slug` | test |
| AC54 | BR35 | Given RA, when the form opens for RM, then Gudang asal offers A only, and after A, Gudang tujuan offers B and C. Given RALL and Gudang asal D, then Gudang tujuan offers nothing and shows the empty text of `ui.md` | `/warehouse/transfer/new` | test, QA black box |
| AC55 | BR35 | Given RB, when it asks the destination options of source A, then the list is empty; the source options of RB hold B only | `/warehouse/transfer/new` | test |

QA scope: report needed: black box AC1–AC55, white box BR1–BR35 (BR20 removed; its row records
the removal).

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Double send | The send request is sent twice, or in parallel | One posting; A falls once | S11, BR23 | `transfer.posting.service.test.ts` → send (AB1) | implemented |
| AB2 | Oversend race | Two transfers of 60 from A (stock 100) are sent in parallel | One succeeds; the other gets `STOCK_INSUFFICIENT`; A is never negative | D12–D14, BR11 | `transfer.posting.service.test.ts` → oversend race (AB2) | implemented |
| AB3 | Over-receive | The receiver enters more than the open difference, or two receipts run in parallel for the same line | Total received never exceeds sent; the second is refused | BR12, D14 | `transfer.posting.service.test.ts` → receipt check and approval (AB3) | implemented |
| AB4 | Read without a key | The cross-scope case is AB11 (revision 2026-11-22). An actor with no `warehouse:transfer:*` key requests a transfer id. An actor without `warehouse:transfer:read` requests the list | 403 for both; an actor with an action key reads the detail (200) and not the list | S01, BR20 | `transfer.routes.test.ts` → AB4 | implemented |
| AB5 | Self-approval | The staff approves the own prepared quantities; the checker approves the own receipt or loss | Refused; no state change | BR6, BR13, BR17 | `transfer.posting.service.test.ts` → preparer, checker, and loss rules (AB5) | implemented |
| AB6 | Hidden loss | The receiver closes a difference as a loss without an approval, or edits the sent quantity after send | Refused; a sent document is not edited | BR17, S13 | `transfer.posting.service.test.ts` → returns, losses, and completion (AB6) | implemented |
| AB7 | Tampered quantity | The client sends a sent quantity, a status, or a stock balance in the body | Ignored or 422; the server computes them | S10 | `transfer.draft.service.test.ts`, `transfer.routes.test.ts` → strict bodies (AB7) | implemented |
| AB8 | Wrong order | Receive before send; prepare before the packing list; send before the send approval; return confirm before the return is recorded | 409; no stock change | D12 | `transfer.posting.service.test.ts`, `transfer.draft.service.test.ts` → wrong order (AB8) | implemented |
| AB9 | Switch bypass | An actor turns the approval switch off to skip a waiting approval | The waiting document still needs its approval (BR21); the change is in the history | BR21, S02 | `transfer.posting.service.test.ts` → policy lock (AB9) | implemented |
| AB11 | Cross-scope read | An actor with only `warehouse:read:b` requests the detail or a printout of T2 (A to C) by slug, or replays a known slug in a write | 404 `NOT_FOUND`, the same reply as a missing slug; T2 is not in the list and not in the counts | BR31, S05, AB4 of the template | `transfer.scope.routes.test.ts` → cross-scope read (AB11) | implemented |
| AB12 | Cross-side write | The destination staff (RB) sends, approves the send, or confirms a return of T1; the source staff (RA) saves a receipt, records a loss, or approves a loss | 403 `STOCK_TRANSFER_SCOPE_FORBIDDEN`; no status, counter, event, or stock change | BR29, BR30 | `transfer.scope.service.test.ts` → side matrix (AB12) | implemented |
| AB13 | Scope by filter | RB lists with `source_warehouse=a`, `destination_warehouse=c`, a search, or a status group that matches T2 | Only transfers with B as the source or the destination come back; the total and the group counts count only those | BR31 | `transfer.scope.service.test.ts` → list filters (AB13) | implemented |
| AB14 | Route bypass | The client sends a destination that the source does not supply, in the create or edit body, or submits a draft after the relation is removed | 400 `STOCK_TRANSFER_ROUTE_INVALID`; no document, no status change | BR34 | `transfer.route-check.service.test.ts` → route bypass (AB14) | implemented |
| AB15 | Silent all-Warehouse grant | An administrator selects a transfer key for a Role with no Warehouse access, by a checkbox, "Pilih semua", a level, or a copied Role | The editor adds no `warehouse:read`; the transfer controls stay disabled until step 1 | BR32, BR33 | `permission-selection.test.ts`, `transfer-access-steps.test.tsx` (AB15) | implemented |
| AB16 | Replay after scope loss | An actor replays the idempotency key of a send after its Role lost `warehouse:read:a` | The scope check runs before the replay check: 404 or 403; the stored response is not returned | BR28, S11 | `transfer.scope.service.test.ts` → replay after scope loss (AB16) | implemented |
| AB17 | Line of another transfer | A return or loss row names a line of another transfer (a bug or a direct write) | The composite foreign key refuses the row | D13 | `warehouse-transfer-scope-supply.migration.test.ts` → composite FK (AB17) | implemented |
| AB10 | Act-as self-approval | A preparer, checker, or loss recorder starts an act-as session as a holder of the decision key and decides the own entry | 403 `ACT_AS_BLOCKED` on every transfer write route (act-as BR7) | S14, S20 | `transfer.routes.test.ts`, `forbid-act-as.routes.test.ts` | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | Never delete a transfer or its children; a draft is cancelled | Posted stock documents (S13) |
| D12 | `version` with `expected_version` on every write; one conditional status write | Several actors act on one document |
| D13 | Line quantity CHECKs; one waiting receipt per transfer; one `IN_TRANSIT` Warehouse | AB3, AB6 hold in the database |
| D14 | Lock order: approval policy advisory lock, transfer row, Warehouses in sorted id order, then the ledger order | `apps/api/src/lib/stock-ledger.ts:53-65`, L061; pattern of `purchase/internal/purchase-approval-policy.shared.ts:15-22` |
| S05 | No row scope per Warehouse in release 1 | user Q5; PR #391 is merged, its scope covers the Warehouse master and stock only |
| S11 | `idempotency_key` on every write; the key, scope, and request hash live on the event row of the action | BR23, review r1 F2 |
| S14 | One key per decision; BR6 (the preparer), BR13, and BR17 name who cannot decide; a system position does not pass them; an event row per decision; a switch change needs a reason and refuses act-as | review r1 F5, F6 |
| A02 | The `inventory` module does not change; the transfer keeps its own number issuer | user decision 2026-11-21 |
| J02, J09 | No job for the document steps. One repeatable job writes the month carry of the system Warehouse (BR27) | At most 100 lines per request (A1); exact-month stock reads |
| D10, FD04 | Paged lists, take 20 (list) and 10 (Detail Gudang) | user R4-Q4 |
| H06 | `WarehouseStockRole` gains `IN_TRANSIT`; the Warehouse list and the integration reply hide the system row | A deployed client parses the old enum |
| A01 | The transfer is a feature folder inside the `warehouse` module: `warehouse/transfer/` | user correction 2026-11-21 |
| H06 | The path `/warehouse/transfer` sits beside `/warehouse/:slug`; the slug `transfer` is reserved | A Warehouse named "Transfer" would hide behind the static path |
| S05 | Revision 2026-11-22 (replaces the S05 row above): the service applies the Warehouse scope per side under the transfer row lock. Neither side in scope: 404. The other side only: 403 `STOCK_TRANSFER_SCOPE_FORBIDDEN` | user 2026-11-22 (A); access-scope BR4 and its ASSUMPTION "a write answers 403"; A16 |
| S01 | No new route guard: the transfer routes keep their keys; an actor with no Warehouse key passes the guard and gets an empty list (BR32) | user 2026-11-22: "sees no transfer" |
| A02 | One shared scope helper in `packages/shared/src/rbac/warehouse-access.ts` gives the Warehouse slugs of a key set; the API `resolveWarehouseScope` and the web detail page use it | The web hides the actions of the other side; one rule, two callers |
| H06 | `GET /warehouse-options` gains the optional query `purpose` and `source_warehouse`; without them it answers as before, inside the scope | Additive; the list filters keep working |
| D12, D14 | The route check of create, edit, and submit reads the supply relation after the Warehouses are locked `FOR SHARE`; a relation edit locks every Warehouse it names `FOR UPDATE` in sorted id order | The check and a relation removal never both commit ([supply](../supply/flow.md)) |
| D13 | Composite foreign key from a return or loss (`transfer_item_id`, `transfer_id`) to its line (`id`, `transfer_id`); a receipt line keeps its single key (A19) | AB17 |
| J03 | The month carry renews its Redis lock after each chunk, and stops when the lock is lost | be security F7 |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-11-21; success signal ASSUMPTION A8 |
| C2 | Actors, permissions, scope | Clear | user Q5, R2-Q2, R4-Q2; Actors table |
| C3 | Scope and non-goals | Clear | user Q4, R3-Q3, R3-Q4; Scope |
| C4 | Rules and examples | Clear | BR1–BR27, AC1–AC40 |
| C5 | Data, lifecycle, delete strategy | Clear | BR5, BR18: no delete; a draft is cancelled, a posted document is never edited (S13); ASSUMPTION A9 |
| C6 | States and transitions | Clear | BR5–BR18; user Q1, R2-Q1 |
| C7 | UX flow and list mode | Clear | user Q1 (steps), R4-Q4 (paged), DQ3, DQ5; `ui.md` |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB10 |
| C9 | Integrations and background work | Clear | One repeatable job (BR27, `flow.md`). The integration Warehouse reply hides the system Warehouse. No sheet or storage |
| C10 | Non-functional, privacy, compliance | Clear | `stock-ledger.ts:131`; ASSUMPTION A1, A2; no personal data beyond actor names |
| C11 | Impact on modules and the contract | Clear | Codebase findings; `flow.md` → Affected readers and writers; the `inventory` code does not change |
| C12 | Terminology | Clear | New terms for `docs/product-context.md`: Transfer Gudang, in transit, packing list, selisih (ASSUMPTION A11) |
| C13 | Completion signal | Clear | AC1–AC40 |

Revision 2026-11-22:

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-11-22 (A, B); Problem and impact → Revision |
| C2 | Actors, permissions, scope | Clear | user 2026-11-22 (A); BR28–BR33; ASSUMPTION A16, A17 |
| C3 | Scope and non-goals | Clear | user 2026-11-22 (B, outlet clarification); Scope |
| C4 | Rules and examples | Clear | BR28–BR35, AC41–AC55 |
| C5 | Data, lifecycle, delete strategy | Clear | `data.md` → Revision; [supply/data.md](../supply/data.md) |
| C6 | States and transitions | Clear | No new status; BR34 adds a guard to create, edit, and submit |
| C7 | UX flow and list mode | Clear | user 2026-11-22 (A, editor steps); `ui.md`; no new list |
| C8 | Edge, failure, and abuse cases | Clear | AB11–AB17 |
| C9 | Integrations and background work | Clear | Month carry lock renewal (F7); no new job |
| C10 | Non-functional, privacy, compliance | Clear | Names of Warehouses outside the scope show on a transfer the actor can read (A18) |
| C11 | Impact on modules and the contract | Clear | Revision findings; `api.md` → Contract changes |
| C12 | Terminology | Clear | "Dipasok dari", "Gudang yang Dipasok" (user 2026-11-22) |
| C13 | Completion signal | Clear | AC41–AC55 |

## Clarifications

### Session 2026-11-21

- Q: Does "Gudang RM ke Gudang FG" change RM into FG? → A: No. RM goes to production first, then
  becomes FG. (user)
- Q: Two posting patterns exist (one step, two steps with in transit). → A: "OKE Mantap". The
  answer names no pattern; asked again in round 1. (user)
- Q: `QCHandover` already moves stock between Warehouses. → A: The flow is almost the same as
  `QCHandover`, with an approval between the Warehouses. (user)

- Q1: When does the stock move? → A: "Dari buat draft akan jadi Packing list, lalu masuk ke anak
  gudang untuk prepare, kirim, lalu Penerimaan Gudang tujuan with check and approval RBAC."
  The answer gives the steps (draft, packing list, prepare, send, receive with check and
  approval). It does not name the posting moment; asked in round 2. (user)
- Q2: Who approves, and in how many stages? → A: "Seperti pola" (the text ends there). Not
  usable; asked again in round 2. (user)
- Q3: What happens when the received quantity differs from the document? → A: Receive a part and
  record the difference. (user)
- Q4: Which Warehouses and stock conditions can a transfer move? → A: GOOD and REJECT, between
  Warehouses with the `STANDARD` stock role. HOLD is not moved. (user)
- Q5: Who may act for which Warehouse? → A: Permission keys only for now, with no row scope per
  Warehouse. The scope per Warehouse is a later change, after PR #391 merges. (user)
- Roster: fe executor → `codex:gpt-6-luna` (user). The sandbox bypass for its commits needs the
  user's approval in O3 (L092, L093).

- R2-Q1: At which step does the stock move? → A: The source stock falls at send. The destination
  stock rises at receive. Between the two, the stock is in transit. (user)
- R2-Q2: Where is the approval? → A: Two points, before the packing list and at receive, and
  "taruh di pengaturan system untuk mengatur approval". The approval is a system setting. (user)
- R2-Q3: How is the difference after a partial receive closed? → A: Per difference, one of:
  a later receipt, a return to the source Warehouse, or a recorded loss. (user)
- R2-Q4: Who creates the draft? → A: Both Warehouses, "jadi bisa ada permintaan juga". The
  destination side can ask for stock. (user)
- Finding after R2-Q2: a system approval setting exists for purchase orders. One flag
  `po_approval_enabled` with a change history (`apps/api/prisma/schema.prisma:1438-1465`), behind
  `system:settings:manage` (`apps/api/src/modules/application/purchase/po/settings/settings.route.ts:16-19`),
  shown on `/system-settings` (`apps/web/src/app/(application)/system-settings.tsx:1-9`).

- R3-Q1: What does the system setting control? → A: Two on/off switches, one for the approval
  before the packing list and one for the approval at receive, with a change history. (user)
- R3-Q2: What is a request from the destination Warehouse? → A: The same document with a
  different first stage. The source side accepts or refuses the request. (user)
- R3-Q3: How many releases? → A: Two. Release 1: draft, approval, packing list, prepare, send,
  partial receive, differences, and the approval setting. Release 2: the request from the
  destination Warehouse. (user)
- R3-Q4: When can a transfer be cancelled? → A: Only before send. After send, goods go back
  through the difference outcome "return". A finished transfer is undone by a new transfer in
  the opposite direction. The packing list and the document must be printable. (user)

- R4-Q1: What happens when the staff can prepare only a part? → A: The staff enters the prepared
  quantity per line, and send posts that quantity. (user)
- R4-Q2: Who decides a loss and a return? → A: A loss needs an approval. A return counts when the
  source Warehouse confirms it. (user)
- R4-Q3: Which printouts? → A: Packing list, surat jalan transfer, bukti penerimaan, and a berita
  acara when a difference exists. (user)
- R4-Q4: List mode? → A: Paged. (user)
- Ready stop, first answer: "ubah, untuk adjust juga pastikan ada BA dan approval, baru boleh
  berubah jika disetujui". Q: Which adjust? → A: The manual stock adjust of RM and FG. (user)
  It changes another module (`inventory` stock adjust posts at once, with no document and no
  approval: `apps/api/src/modules/application/inventory/rm/stock/stock.service.ts:509`). It is
  recorded as its own feature row in `docs/prd/README.md` (`idea`), with its own discovery.
  No rule of this module changes.
- Follow-up: "nanti adjust stock hanya dilakukan di gudang saja, untuk inventory sepertinya tidak
  perlu". The adjust feature belongs to the Warehouse screens; the adjust on the inventory stock
  screens may be retired. Its own discovery decides it. (user)
- DQ1 (design): Does stock in transit count in the Forecast and the RM Recommendation? → A: Yes.
  (user) Added BR24, AC32.
- DQ2 (design): Do the Stok RM and Stok FG screens get a new column? → A: No new column. (user)
- DQ3 (design): Where is the menu? → A: "Yang bisa transfer itu detail gudang, lalu di detail
  gudang ada button untuk transaction-nya; gunakan kalimat yang baik." The entry is a button on
  Detail Gudang. (user) The UI term is "Transfer Stok"; it replaces "Transfer Gudang" of A11.
- DQ4 (design): How does the in-transit Warehouse show on the stock screens? → A: As the
  location "Dalam Perjalanan". (user) Added BR25, AC33. The user added: "Di QC" is not needed in
  the Forecast. That remark is about `forecast` and `qc`; this module changes neither.
- DQ5 (design): Where is the list? → A: A tab on Detail Gudang and a menu with the list of all
  transfers. (user) Added BR26, AC34, AC35.
- Correction (user, 2026-11-21): "kenapa inventory, kan saya sudah bilang taruh di warehouse?"
  The module, the routes, the menu, and the permission keys belong to `warehouse`:
  `warehouse/transfer`, `/warehouse/transfer`, `warehouse:transfer:*`. The first design draft
  used `inventory`; it read DQ3 as the UI entry only.
- AC25 changed after DQ4 (L178): the stock in transit is visible on the stock screens.
- Decision (user, 2026-11-21): the stock in transit stays in one system Warehouse (ADR 0009),
  after the comparison with a design without it.
- Review r1 F3: How does the stock in transit reach a new month? → A: The system writes the
  balance of the new month automatically. (user) Added BR27, AC37.
- Review r1 F5: What are the switch values at the first deploy? → A: Both on. (user) BR21, AC39.
- Review r1 F6, F9: tighter separation of duties → A: Agreed in full. (user) BR5, BR6, BR13, and
  BR17 changed: every maker, editor, and submitter of the draft is barred from its decision; the
  loss recorder and every receipt checker are barred from the loss decision; the same rule holds
  for a reject and for a system position; any write-key holder edits a draft and cancels before send.
- Decision (user, 2026-11-21): "module Inventory seharusnya jangan diubah dulu, biarkan berjalan
  seperti saat ini". No file of `apps/api/src/modules/application/inventory/` or
  `apps/web/src/features/inventory/` changes in release 1. Effects: the item total "available"
  on Stok RM and Stok FG includes the GOOD stock in transit (AC40, BR19); the role checks of
  adjust, reject, and import stay as they are, and the empty `type` keeps the system Warehouse
  out of them; the transfer has its own document number issuer. This reverses three fixes of
  review r1 (F3a, the defense-in-depth part of F4, and the issuer move of F10a).
- Start bundle (user, 2026-11-21): "Harusnya Approval setelah siapkan dan sebelum kirim, karena
  takutnya ada adjust dari anak FG Warehouse." Q: The approval before the packing list? → A: It
  moves; one send approval only, after prepare and before send. Q: Where does a rejected
  approval go? → A: Back to the prepare step. Q: Who cannot approve? → A: Only the actor who
  prepared (user, "Penyiap saja"); the maker of the draft can approve. BR6, BR7, BR8, BR22, AC8–AC11,
  AC13–AC15, AC38, AB5, AB8 changed. This replaces the draft actor rule of review r1 F6 and r2 F3
  for the send approval. The author reads "prepared" as saving prepared quantities or submitting
  them (ASSUMPTION A15).
- Revision (user, 2026-11-21): the page size of the list of transfers is 1–500 (`take`); the
  lines per document stay 1–100 (A1).
- ASSUMPTION A15: the actor who submits prepared quantities for the approval counts as a
  preparer under BR6.
- Build decisions (2026-11-22), each recorded in the plan ledger and its review file:
  - Act-as: every transfer write route refuses an act-as session (act-as BR7; security review F1). Added AB10.
  - A replay returns the stored first response (S11; security review F2; column `response` on the event and policy change rows).
  - The decider CHECK of a resolution covers LOSS only, as data.md states (CODE review be r1 B1-F2).
  - The CHECK `warehouses_in_transit_type_check` is one-way (`IN_TRANSIT` → empty type) because legacy rows may have an empty type.
- ASSUMPTION A14: while a receipt check waits for its approval, no other check can be saved for
  the same transfer. A return or a loss can still be recorded within the free difference.
- ASSUMPTION A1: lines per document → one entity type per document, 1 to 100 lines, each item and
  condition pair once (cap of `packages/shared/src/qc/handover/handover.schema.ts:52`).
- ASSUMPTION A2: quantity format → greater than 0; RM with 2 decimals, FG whole numbers
  (`apps/api/src/lib/stock-ledger.ts:120-129`).
- ASSUMPTION A3: document number → one number per transfer, format `TRF-YYYYMM-00001`, with the
  Jakarta month.
- ASSUMPTION A4: switch change → applies to request-send and to receipt checks after the change; a
  document that waits for an approval still needs it.
- ASSUMPTION A5: (first clause superseded by BR8 on 2026-11-21: rejected prepared quantities return to
  the prepare step) rejected draft → returns to draft with a reason; a rejected receipt check is
  entered again.
- ASSUMPTION A6: reservation → none. The stock is checked at send only.
- ASSUMPTION A7: receive approval → the destination stock rises at the approval when the switch
  is on, and at the saved check when it is off.
- ASSUMPTION A8: success signal → every stock move between two Warehouses has one transfer
  document, and for each document sent = received + returned + lost + open difference.
- ASSUMPTION A9: Warehouse archive → refused while the Warehouse has a transfer that is not
  complete or cancelled (pattern of `apps/api/src/modules/application/warehouse/warehouse.service.ts:102-133`).
- ASSUMPTION A10: release 1 has no attachment, no CSV export, and no import.
- ASSUMPTION A11: UI terms → "Transfer Stok" (DQ3), "Dalam Perjalanan", "Packing List", "Surat Jalan
  Transfer", "Bukti Penerimaan", "Berita Acara Selisih".
- ASSUMPTION A12: posting period → the server business date at send, at each receipt, at a
  return confirmation, and at a loss approval (`apps/api/src/modules/application/qc/internal/qc.shared.ts:107`).

### Session 2026-11-22 (scope and supply)

- Q: Which Warehouse scope applies to a transfer action? → A: The scope of
  `resolveWarehouseScope`. Source scope: create, edit, submit, and cancel a draft, prepare,
  approve the send, send, confirm a return. Destination scope: the receipt check, its approval or
  reject, a return or a loss, the cancel of a return, the approval or reject of a loss. Read: source
  or destination in scope; the list shows only those; out of scope answers 404 (access-scope BR4).
  This replaces BR20. (user) Added BR28–BR31, AC41–AC48.
- Q: Does a transfer key need Warehouse access? → A: Yes. Every `warehouse:transfer:*` key gets the
  prerequisite `warehouse:read`; a `warehouse:read:<slug>` key meets it, as for
  `warehouse:stock:read` (access-scope BR14). Transfer keys without a Warehouse key show no
  transfer. (user) Added BR32.
- Q: How does the Role editor show it? → A: "UI bisa sesuaikan supaya langkahnya jelas dan tidak
  bingung saat memberikan akses user": step 1 Akses Gudang in the panel "Gudang", step 2 the
  transfer actions, a warning with a link to the panel "Gudang" when step 1 is missing. (user)
  Added BR33, AC49–AC51.
- Q: Can a transfer go to any Warehouse? → A: No. A new master relation "Dipasok dari", stored on the
  receiving Warehouse, many-to-many, never the same Warehouse, both `STANDARD`, never the system
  Warehouse, like Odoo "Resupply From" and the SAP supplying plant. Detail Gudang shows "Gudang yang
  Dipasok" and "Dipasok dari", edited with `warehouse:update`; no new key. (user) Module
  [warehouse/supply](../supply/README.md).
- Q: Which transfer steps check the relation? → A: Create, edit, and submit of a draft, with a new
  error code. A transfer after submit continues when the relation is removed. (user) Added BR34,
  AC52, AC53.
- Q: What does the form offer? → A: Source options in the source scope; destination options
  supplied from the chosen source. With no relation, no destination and the text "Atur gudang yang
  dipasok di Detail Gudang"; no fallback. (user) Added BR35, AC54, AC55.
- Q: Do DRP and outlet replenishment change? → A: No; a PRD idea row "multi-echelon DRP". (user)
- Clarification (user, 2026-11-22): "Jadi bisa juga Gudang A itu kirim ke Gudang B dan kirim ke
  beberapa Outlet juga." One Warehouse may supply other Warehouses ("Dipasok dari") and several
  Outlets (`outlet_warehouses`, with a priority) at the same time. The two relations are independent.
  Detail Gudang shows "Outlet Yang Disuplai" and the two new sections. No Warehouse to Outlet
  shipment document exists; it stays out of scope (PRD `idea` row).
- Q: The migration rename to `<slug>-1` can fail. → A: The transfer migrations are not on `main`
  and ran only on local databases; edit the statement to a collision-free suffix and add a
  `test:migration` case. (user) `data.md` → Revision.
- Q: Which accepted low risks close now? → A: The composite FK of a return or loss line, B3-F1 (print
  rounding test), be security F5 (trigram indexes), and F7 (carry lock renewal). (user) Finding: F5
  needs no index, all four columns have one (Codebase findings); the plan adds a presence test.
- ASSUMPTION A16: an actor who can read a transfer through one side and acts on the other side gets
  403 `STOCK_TRANSFER_SCOPE_FORBIDDEN`, not 404, because the actor already sees the document.
  Neither side in scope answers 404 (access-scope ASSUMPTION "a write by a scoped Role answers 403").
- ASSUMPTION A17: a create, an edit, or an item options read with a source outside the scope
  answers like a missing Warehouse. Create and edit answer 400 "Gudang tidak ditemukan". The item
  options answer 400 "Gudang asal tidak ditemukan". The reply does not reveal the Warehouse.
- ASSUMPTION A18: a transfer the actor can read shows the name of its other Warehouse, also when
  that Warehouse is outside the actor's scope; the list did so in release 1.
- ASSUMPTION A19: the receipt line (`stock_transfer_receipt_items`) gets no composite key; it has no
  `transfer_id`, and the service builds its lines from the locked transfer. A composite key would
  need a new column; not asked.
- ASSUMPTION A20: the rename suffix is `left(md5("id"), 8)`, 8 lowercase hex characters
  (`<slug>-<8 hex>`); the system row is never renamed. The same migration rewrites every matching
  `warehouse:read:<slug>` key of every Role and drops a duplicate, so a Role keeps its Warehouse. Local databases keep the applied migration; no reset of
  the shared development database.
- ASSUMPTION A21: the Role save accepts transfer keys without a Warehouse key (BR32); Roles of
  release 1 hold such sets, and they lose no key at a save. The editor warns (AC51).
- ASSUMPTION A22: `GET /warehouse-options` without `purpose` returns the `STANDARD` Warehouses of the
  actor's scope, for the list filters. `purpose=source` returns the same set. `purpose=destination`
  needs `source_warehouse` and returns the Warehouses supplied from it. It returns an empty list
  when the source is outside the actor's scope.
- ASSUMPTION A23: the scope check runs before the replay check of a write (AB16).

## Ready

Ready: 2026-11-21, user — the Definition of Ready holds (`feature-discovery` step 7). The
ASSUMPTION rows A1–A12 apply as written.

Ready: 2026-11-22, user (answers in session) — revision BR28–BR35, AC41–AC55; the ASSUMPTION rows
A16–A23 apply as written and the start bundle shows them.

SA hand-off (solo, 2026-11-21): `ui.md` requirements written; self-review part A passed; the
DESIGN review closed `APPROVED` at `b81105d39` (round 4). No open question for `ARC`.

## Open questions

- None. Open items are the ASSUMPTION rows A1–A12, A14, and A15 in Clarifications. BR24–BR27
  and the changes of BR5–BR8, BR13, BR17, BR21, and BR22 came from user answers after Ready; the
  start bundle confirms them.
- Known gap after PR #391 (2026-11-22): a Role with `warehouse:read:<slug>` and transfer keys acts
  on the transfers of every Warehouse (BR20). Closed by the revision 2026-11-22 (BR28–BR31,
  implemented).
- None open for the revision. Open items are the ASSUMPTION rows A16–A23.

## UI exploration — 2026-12-01

### Problem and impact

Warehouse staff need a clearer transfer flow on desktop and mobile. The change covers the transfer list, create and edit, detail, preparation, and receipt screens. Stock validation and live stock design are deferred. Backend and architecture changes remain outside this change.

### Codebase findings

- The list shows nine status tabs. `transfer-list.tsx` renders a filter row and one table toolbar.
- The list shows actionable `next_steps` as text. `transfer-list-table.tsx` links the document number to detail.
- The current list defaults to all transfers when `status_group` is absent. The menu uses `my_tasks` when its badge is positive.
- Source options respect warehouse scope and entity type. `transfer-form.tsx` does not select a single eligible source automatically.
- Receipt input starts at zero. Each line supplies `free_qty`, the quantity available for a new receipt.
- Practice: guided steps can end with a read-only review before submission. [SAP guided maintenance](https://experience.sap.com/files/guidelines/CRM-UI-Guidelines-Customers.pdf#page=83). ERP requires a summary for a wizard (DS-F05).
- The existing next-step contract supplies permission and warehouse context. The server remains the authority for permitted actions.

### Requirements and examples

| Rule | Requirement | Example |
|---|---|---|
| UI1 | Open the list on Perlu Tindakan Saya. Keep Semua available. Move other statuses to a filter. | A reader opens the list with no status parameter. The list shows actionable transfers. |
| UI2 | Link each actionable next step to its relevant page or detail section. Do not execute the action on navigation. | A reader selects Siapkan barang. The preparation page opens. |
| UI3 | Show Good in green and Reject in red. Keep the labels readable without color. | A transfer line with GOOD shows Good. |
| UI4 | Guide create and edit through Information, Items, and a read-only summary. | A user reviews warehouse and items before submission. |
| UI5 | Select the source automatically only when exactly one eligible warehouse exists. Preserve explicit valid selections. | A user with two eligible warehouses selects the source. |
| UI6 | Ask before clearing selected items when source or item type changes. | A user cancels the change. The prior selection and items remain. |
| UI7 | Offer draft save on any step once type, source, destination, and one valid item exist. | A user with complete draft data saves before the summary. |
| UI8 | Prefill receipt quantities with the available remaining quantity. Show calculated differences. | Ten sent and four already received leaves an initial six. |
| UI9 | Emphasize the next action and waiting party on the detail screen. | A user sees the responsible role and warehouse for the open step. |

### Clarifications

- Inline execution: this session executes frontend; Claude Sonnet reviews documents and code at medium effort.
- Review continues until approved. Finish with push, draft PR, and CI check. GitHub issue tracking is off.
- Keep frontend scope and existing permissions. Review every transfer screen in order.
- List identity: document number and source and destination. Preserve paged loading.
- Display condition labels as Good and Reject, per user decision.
- Available receipt quantity excludes received, returned, lost, and pending quantities.

### Coverage

UI scope and user choices: clear. Existing business rules, permissions, lifecycle, and contract remain authoritative. The design and verification must address loading, empty, error, responsive, and permission states.

### Ready

Ready: 2026-12-01, user. The UI revision keeps existing permissions and stock posting rules. Stock validation is deferred by user decision.

### Deferred stock validation — 2026-12-01

The user reports that a transfer draft can be saved with a quantity above the source balance. The supplied screenshot shows 2,221,231 against available stock 30. A later change must validate the selected item's Good or Reject balance in the frontend and backend. Stock is not reserved between these checks. The user deferred this work pending the live stock design.

Codebase finding: draft `create` and `edit` resolve items without comparing their quantities to stock. The stock ledger already checks nonnegative balances during send. A saved draft can become stale because other transactions can consume stock before send. Existing idempotent replays and partial edit requests require explicit cases in the design and tests.

#### Deferred stock validation rules and examples — not requirements

| Rule | Requirement | Example |
|---|---|---|
| SV1 | Validate draft create and edit against source stock for each item and condition. | Good 30 and Reject 3: Good 31 and Reject 4 fail; Good 30 and Reject 3 pass. |
| SV2 | Validate the resulting draft on partial edits, including source changes and unchanged lines. | Changing the source fails if an existing line exceeds its new source balance. |
| SV3 | Validate the current stock again at send without reserving stock at save. | A valid draft saved at 30 fails send when available stock falls to 20. |
| SV4 | Preserve idempotent replay and enforce existing authorization and warehouse scope. | Replaying a successful save returns its stored result without making a second document. |

Earlier discovery considered checks at save and send without reservation. The user deferred that decision with the live stock design.

#### Deferred stock validation details and abuse cases — not requirements

- On create and every edit, validate the complete resulting draft, including unchanged lines. A note-only edit can fail if stock has fallen.
- On submit, prepare, request send, and approve send, keep existing rules. On send, the existing ledger checks `prepared_qty` for each item and condition atomically.
- A successful idempotent replay returns its stored result without rechecking stock. A changed payload with the same key follows the existing conflict rule.
- Multiple drafts may each use the same balance. Saving a draft does not reserve it. Concurrent stock movements can make the draft stale.
- Compare source balances by item and condition with Decimal precision. The period rule is pending the user decision on month rollover. Scope checks precede balance reads.
- Examples: RM 10.00 against 10.00 succeeds; 10.01 fails. Good 30 and Reject 3 allow Good 30 plus Reject 3, but reject Reject 4.
- Abuse: 2,221,231 against 30 fails without a document. Out-of-scope source exposes no balance. Same-key concurrent creates yield one document. A save concurrent with send does not deadlock; a later send still cannot create a negative balance.
- Error contract for a new save: HTTP 422, `VALIDATION_ERROR`, with existing `details` entries `{path: ["items", index, "qty"], message: ...}`. The message identifies the condition and available amount. An edit with unchanged lines may report a form-level error if no line path is present in the request. Existing send error remains `STOCK_INSUFFICIENT`.

- When an edit omits items, report insufficient saved lines in a form-level message naming each affected item, condition, and available balance. The wizard sends its item lines and maps indexed errors to fields.
- Reject soft-deleted items. Include items whose only positive stock is Reject. An out-of-scope edit returns no balance details. A successful replay after a stock change returns the stored response.

**User decision:** Live stock will not be stored monthly. Only Stock Opname results will be stored monthly. Defer the live stock design and FE and BE stock validation to a separate change. The rules and examples above are discovery notes, not scope for this UI revision.

Rollout: A transfer list URL without a status now opens Perlu Tindakan Saya. Existing explicit status links retain their selection. Stock validation remains deferred.
