# Warehouse transfer

Status: implemented ([plan](../../../plans/2026-11-21-warehouse-transfer.md), branch `feature/warehouse-transfer`)
Owner modules: backend `apps/api/src/modules/application/warehouse/transfer/`, contract `packages/shared/src/warehouse/transfer/`, frontend `apps/web/src/features/warehouse/transfer/`
Base path: `/api/app/warehouse/transfer`
Design: [ui](ui.md), [api](api.md), [data](data.md), [flow](flow.md), [ADR 0009](../../../architecture/0009-in-transit-warehouse.md)
Plans: [2026-11-21-warehouse-transfer](../../../plans/2026-11-21-warehouse-transfer.md)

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

## Actors and permissions

No row scope per Warehouse applies in
release 1 (BR20).

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Warehouse staff | Read the list, the detail, and the printouts | `warehouse:transfer:read` | all | implemented |
| Warehouse staff (maker) | Create, edit, submit, and cancel a draft | `warehouse:transfer:write` | all | implemented |
| Head of the source Warehouse | Approve or reject the prepared quantities before send | `warehouse:transfer:approve-send` | all | implemented |
| Warehouse staff of the source ("anak gudang") | Enter the prepared quantity; submit it for the send approval | `warehouse:transfer:prepare` | all | implemented |
| Warehouse staff of the source | Send the prepared goods; confirm returned goods | `warehouse:transfer:send` | all | implemented |
| Warehouse staff of the destination | Enter the receipt check; choose the outcome of a difference | `warehouse:transfer:receive` | all | implemented |
| Head of the destination Warehouse | Approve or reject a receipt check | `warehouse:transfer:approve-receive` | all | implemented |
| Loss approver | Approve or reject a recorded loss | `warehouse:transfer:approve-loss` | all | implemented |
| System administrator | Change the two approval switches | `system:settings:manage` (exists) | all | implemented |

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

Out of scope:
- The request from the destination Warehouse: release 2 (user, R3-Q3).
- Production and the change of RM into FG (user).
- Transfers to or from an Outlet, and `QC_INCOMING` Warehouses (findings; BR3).
- HOLD stock (user, Q4).
- Row scope per Warehouse: a later change after PR #391 (user, Q5).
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
| BR20 | Permission keys gate each action. No row scope per Warehouse applies. | user Q5 | route | implemented |
| BR21 | Both approval switches are on at the first deploy. A change of a switch needs `system:settings:manage` and a reason, records who and when, and applies to prepared quantities submitted for the send approval (request-send) and to receipt checks saved after the change. | user R3-Q1, review r1 F5; `schema.prisma:1438-1465`; ASSUMPTION A4 | service | implemented |
| BR22 | Each printout exists from its step: packing list after the draft is submitted, surat jalan after send, bukti penerimaan per accepted receipt, berita acara selisih when a line has a difference or a return or loss outcome. | user R3-Q4, R4-Q3, review r1 F10 | service, print | implemented |
| BR23 | The same request sent twice has one effect. | S11; `apps/api/src/lib/idempotency.ts:7-13` | service | implemented |
| BR24 | Stock in transit counts as stock in the Forecast and the RM Recommendation. | user DQ1 | system Warehouse ([ADR 0009](../../../architecture/0009-in-transit-warehouse.md)) | implemented |
| BR25 | The Stok RM and Stok FG screens show stock in transit as the location "Dalam Perjalanan". | user DQ4 | system Warehouse | implemented |
| BR26 | A user opens a transfer from Detail Gudang or from the list of all transfers. | user DQ3, DQ5 | web | implemented |
| BR27 | At the start of each month, the system writes the open in-transit balance of each item as the balance of the new month, with no stock movement. | user, review r1 F3; `docs/modules/inventory/rm-stock/README.md` BR1, BR6 | job | implemented |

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
| AC26 | BR20 | Given a token without `warehouse:transfer:write`, when it creates a draft, then 403; without a token, then 401 | - | test |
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

QA scope: report needed: black box AC1–AC40, white box BR1–BR27.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Double send | The send request is sent twice, or in parallel | One posting; A falls once | S11, BR23 | `transfer.posting.service.test.ts` → send (AB1) | implemented |
| AB2 | Oversend race | Two transfers of 60 from A (stock 100) are sent in parallel | One succeeds; the other gets `STOCK_INSUFFICIENT`; A is never negative | D12–D14, BR11 | `transfer.posting.service.test.ts` → oversend race (AB2) | implemented |
| AB3 | Over-receive | The receiver enters more than the open difference, or two receipts run in parallel for the same line | Total received never exceeds sent; the second is refused | BR12, D14 | `transfer.posting.service.test.ts` → receipt check and approval (AB3) | implemented |
| AB4 | Read without a key | Not a cross-scope case in release 1: BR20 sets no row scope. An actor with no `warehouse:transfer:*` key requests a transfer id. An actor without `warehouse:transfer:read` requests the list | 403 for both; an actor with an action key reads the detail (200) and not the list | S01, BR20 | `transfer.routes.test.ts` → AB4 | implemented |
| AB5 | Self-approval | The staff approves the own prepared quantities; the checker approves the own receipt or loss | Refused; no state change | BR6, BR13, BR17 | `transfer.posting.service.test.ts` → preparer, checker, and loss rules (AB5) | implemented |
| AB6 | Hidden loss | The receiver closes a difference as a loss without an approval, or edits the sent quantity after send | Refused; a sent document is not edited | BR17, S13 | `transfer.posting.service.test.ts` → returns, losses, and completion (AB6) | implemented |
| AB7 | Tampered quantity | The client sends a sent quantity, a status, or a stock balance in the body | Ignored or 422; the server computes them | S10 | `transfer.draft.service.test.ts`, `transfer.routes.test.ts` → strict bodies (AB7) | implemented |
| AB8 | Wrong order | Receive before send; prepare before the packing list; send before the send approval; return confirm before the return is recorded | 409; no stock change | D12 | `transfer.posting.service.test.ts`, `transfer.draft.service.test.ts` → wrong order (AB8) | implemented |
| AB9 | Switch bypass | An actor turns the approval switch off to skip a waiting approval | The waiting document still needs its approval (BR21); the change is in the history | BR21, S02 | `transfer.posting.service.test.ts` → policy lock (AB9) | implemented |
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
  complete or cancelled (pattern of `apps/api/src/modules/application/warehouse/warehouse.service.ts:79-112`).
- ASSUMPTION A10: release 1 has no attachment, no CSV export, and no import.
- ASSUMPTION A11: UI terms → "Transfer Stok" (DQ3), "Dalam Perjalanan", "Packing List", "Surat Jalan
  Transfer", "Bukti Penerimaan", "Berita Acara Selisih".
- ASSUMPTION A12: posting period → the server business date at send, at each receipt, at a
  return confirmation, and at a loss approval (`apps/api/src/modules/application/qc/internal/qc.shared.ts:107`).

## Ready

Ready: 2026-11-21, user — the Definition of Ready holds (`feature-discovery` step 7). The
ASSUMPTION rows A1–A12 apply as written.

SA hand-off (solo, 2026-11-21): `ui.md` requirements written; self-review part A passed; the
DESIGN review closed `APPROVED` at `b81105d39` (round 4). No open question for `ARC`.

## Open questions

- None. Open items are the ASSUMPTION rows A1–A12, A14, and A15 in Clarifications. BR24–BR27
  and the changes of BR5–BR8, BR13, BR17, BR21, and BR22 came from user answers after Ready; the
  start bundle confirms them.
- Known gap after PR #391 (2026-11-22): a Role with `warehouse:read:<slug>` and transfer keys acts
  on the transfers of every Warehouse (BR20). Proposed follow-up: the source scope for prepare,
  approve-send, send, and cancel; the destination scope for receive and approve-receive; either
  scope for read. It needs a discovery round.
