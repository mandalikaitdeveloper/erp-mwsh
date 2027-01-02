# Purchase — Payment by amount, Open PO estimate, PO Tracking and PO Delivery

Status: S1 implemented ([plan](../../../plans/2026-12-11-termin-tracking-s1.md)); S2 implemented (PR #919); S3 implemented (PR #920); S4 implemented (PR #918)

Design (S1–S3): [UI](ui.md), [API](api.md), [data](data.md), [flow](flow.md). Design (S4): [notification](../../notification/README.md).
Owner modules: backend `apps/api/src/modules/application/purchase/po/payment-term/`, `apps/api/src/modules/application/purchase/po/`, `apps/api/src/modules/application/purchase/tracking/`, a new notification module; contract `packages/shared/src/purchase/`; frontend `apps/web/src/features/purchase/po/`, `apps/web/src/features/purchase/tracking/`; S4: `apps/api/src/modules/application/me/notification/`, `apps/api/src/lib/notification.ts`, `apps/web/src/features/me/notification/`
Base path: `/api/app/purchase/po`, `/api/app/purchase/tracking`
Plans: [2026-12-11-termin-tracking-s1](../../../plans/2026-12-11-termin-tracking-s1.md) (S1), [2026-12-11-termin-tracking-s2-s3](../../../plans/2026-12-11-termin-tracking-s2-s3.md) (S2, S3), [2026-12-11-termin-tracking-s4](../../../plans/2026-12-11-termin-tracking-s4.md) (S4)
Changes: [tracking](../tracking/README.md) BR14, BR22, BR28, BR29; [shipment-arrival](../shipment-arrival/README.md) BR18; payment rules of `payment-term.service.ts`.
Changed by (implemented, `docs/plans/2026-12-28-purchase-payment.md`): [purchase/payment](../payment/README.md) (slice PU5). The term document upload adds
`invoice_number` and `invoice_date` on `SUPPLIER_INVOICE` (payment BR11) and a required `idempotency_key` (S11, payment
D1). The upload dialog becomes the side panel `Tambah Dokumen` (DS-F04, DS-M07). The Purchase Payment page opens the
dialog `Catat Pembayaran` of this module unchanged (payment BR18). Payment rules BR1–BR13 do not change. Each file has
a section "Amendment PU5".

## Purpose

Purchasing pays a supplier in amounts that do not match the payment terms (termin). ERP records only
"term paid in full". Purchasing also tracks supplier production and shipping in a workbook with lead
times in days. This change records payments by amount, estimates the completion of open PO, and splits
PO Tracking into production (PO Tracking) and shipping (PO Delivery).

## Problem and impact

- Problem 1: a payment term is paid in full in one action (`payment-term.service.ts:8-36`). A supplier
  payment of another amount cannot be recorded. Who: Purchasing and finance staff with the category
  `pay` key. Source: user request, point 1.
- Problem 2: the PO list tab `Terbuka` (`/purchase/po?scope=open`) shows no estimated completion date.
  Source: user, point 2 and answer 2026-12-11.
- Problem 3: PO Tracking shows one row per PO. The workbook dashboard `OUTSTANDING` shows one row per
  PO item with the shipping gap. Source: user, point 3; workbook evidence below.
- Problem 4: production and shipping share one PO Tracking page. ETA and ATA are date fields. The
  workbook enters a number of days and computes the date. Source: user, point 4.
- Problem 5: after a payment, nobody is told to start or check the production tracking. Source: user,
  point 5.
- Outcome: Purchasing records any payment amount and ERP recalculates the terms. The open PO list shows
  an estimated completion date. PO Tracking shows production per PO item with the OUTSTANDING columns.
  PO Delivery shows the shipments. Purchasing enters days, not dates, for ETA. The first payment starts
  production tracking and alerts Purchasing.
- Success signal: the workbook dashboards `OUTSTANDING IMPORT` and `OUTSTAND LOCAL` are no longer needed
  for active PO. Each payment amount in the bank statement has one payment row in ERP.
- Non-goals: an import of the workbook history (user, 2026-12-11: fallback "Kosong, Purchasing isi");
  a general notification module for other events; a payment of several PO in one transaction; a
  supplier advance or credit balance; tracking export (tracking BR24 stays).
- Affected data: `purchase_order_payment_terms`, a new payment ledger, `purchase_orders.payment_status`,
  `purchase_tracking_productions`, `purchase_tracking_shipments`, `purchase_order_changes`,
  `purchase_tracking_changes`, a new notification store.

## Workbook evidence

Source: the user file `PROGRESS ORDER TRACKER - MANDALIKA (22).xlsx`, read on 2026-12-11. No business
data of the file is copied to the repo. Only formulas, headers, and counts are quoted.

| Cell | Formula or value | Meaning |
|---|---|---|
| `OUTSTANDING IMPORT!H7`, `OUTSTAND LOCAL!H7` | header `OUTSTANDING` | The shipping gap per PO item |
| `IMPORT26!AP10` | `=SUM(T10,AB10,AJ10)` | Total quantity shipped = sum of shipment 1–3 quantities |
| `IMPORT26!AQ10` | `=AP10-G10` | `QTY REMAINING` = total shipped − quantity ordered. Negative = not yet shipped |
| `OUTSTANDING IMPORT!A8` | `SORT(FILTER({A,B,F,D,E,G,AP,AQ,M, <timeline>, L-TODAY()}, AQ<0), 1, TRUE)` | The dashboard lists PO items with `AQ < 0`, sorted by PO date ascending. Columns: Date, PO, Supplier, Code, Item, QTY ORDER, QTY SHIPPED, OUTSTANDING, production status, timeline status, days left |
| `OUTSTANDING IMPORT!A8` (timeline) | `IF(L="","", IF(TODAY()>L,"OVERDUE", IF(TODAY()<K,"NOT STARTED", IF(TODAY()>=L-7,"NEAR FINISH", IF(TODAY()>=K+((L-K)/2),"TIME TO FOLLOW UP","IN PRODUCTION")))))` | Timeline status from production start `K` and estimated finish `L` |
| `OUTSTANDING IMPORT!C2:C5` | `COUNTUNIQUE(FILTER(PO, H<0))`, `COUNTIF(H,"<0")`, `ABS(SUMIF(H,"<0",H))&" pcs"`, `COUNTUNIQUE(FILTER(Supplier, AQ<0))` | KPIs: PO outstanding, items outstanding, quantity outstanding, suppliers outstanding |
| `IMPORT26!J9:L9`, `L10` | `EST PROD LT (Days)`, `PROD START DATE`, `EST PROD FINISH DATE`; `=K10+J10` | Production ETA = start date + production days |
| `IMPORT26!P9`, `Q138` | `ACTUAL PROD FINISH DATE`; `P−K` vs `J` → `ON TRACK` / `DELAYED +n DAYS` / `EARLY -n DAYS` | Production ATA and its status |
| `IMPORT26!U9:X9`, `W10` | `SHIPPING CONFIRMATION`, `EST LT (Days)`, `ETA`, `ATA`; `=U10+V10` | Shipping ETA = ship date + transit days |
| `IMPORT26!Y10` | `X−U` vs `V` → `ON TRACK` / `DELAYED +n DAYS` / `EARLY -n DAYS` | Shipping status |
| `IMPORT26!U3:V4` | `By Sea 35`, `By Air 10` | Default transit days in the workbook |
| `IMPORT26!M10:M1205` | list `Pending Approval, Pending Payment, In production, On Hold, Partially Ready, Partially Shipped, Completed, Shipped, Canceled` | Production status values of the workbook |

Measured on the export (counts only):

- `PROD START − PO DATE`: median 5 days on 623 `IMPORT26` rows, 2 days on 268 `LOCAL26` rows.
- `EST PROD LT` against `SupplierMaterial.lead_time` of the development database, matched by SKU and
  supplier name: 468 pairs, 9 equal. The most frequent pair is 30 days (workbook) against 110 days
  (database). The database lead time is a global order-to-arrival estimate, not a production time.
- `PAYMENT STATUS` (column I) has `OVERPAID (...)` values on 4 rows. ERP refuses overpayment (BR3).

Weak points of the workbook:

- The dashboards count cancelled rows as outstanding (`Canceled` rows with `AQ < 0`). ERP uses the net
  ordered quantity, so a cancelled quantity is never outstanding (BR22).
- The KPI `Total Qty Outstanding` adds all units and labels them `pcs`. ERP groups quantities by unit
  (tracking BR8).
- The timeline formula ignores the actual finish date. ERP shows a finished item as finished (BR21).

## Codebase findings

Exists:
- `PurchaseOrderPaymentTerm` holds `percent_of_total`, `due_date`, `amount`, `amount_idr`, `status`
  (`UNPAID | PAID`), `paid_at`, `paid_by`, `sort_order`; unique `[po_id, sort_order]`. No paid amount and
  no payment table (`apps/api/prisma/schema.prisma:2059`, enums `:124`, `:130`).
- `PurchaseOrder.payment_status` is stored. `recalculatePaymentStatus(paidCount, totalCount)` counts paid
  terms and ignores amounts (`apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts:43-47`).
- Pay: `PATCH /:slug/payment-terms/:term_slug/pay` with `{expected_version}`. It locks the PO, checks the
  category `pay` key, needs status `ORDERED`, `PARTIALLY_RECEIVED`, or `RECEIVED`, locks the term row,
  refuses a paid term, and writes `PAYMENT_TERM_PAID` (`payment-term.route.ts:12`, `payment-term.service.ts:8-36`).
- Unpay: `PATCH .../unpay` with a required `reason` (`payment-term.service.ts:37-110`). No idempotency key on
  either action; only the PO version guards a double submit.
- Terms are percentages on a draft; the last term takes the rounding remainder
  (`purchase-order.shared.ts:487`). Approval recreates the terms at the locked exchange rate
  (`approval/approval.service.ts:57-62`). Amend is amount-based and locks paid terms
  (`amend/amend.utils.ts:36-99`). Approval needs the term amounts to equal the supplier payable
  (`approval/completeness.utils.ts:58-61`).
- Pay dialog asks for no amount (`apps/web/src/features/purchase/po/components/term-documents/pay-term-dialog.tsx:45`).
- Permission keys `purchase:po:{fragrance,import,local}:pay` (`packages/shared/src/rbac/permissions.ts:152`, `:164`, `:176`).
- Lead time: `SupplierMaterial.lead_time Int?` in days, per supplier × RM (`schema.prisma:1789`). The RM
  form shows it as "Lead (hari)" per supplier (`apps/web/src/features/inventory/rm/components/rm-supplier-table.tsx:72`, `:236`).
  The RM has no own lead time column. Development database: 677 rows, 28 empty, minimum 0, maximum 125.
- `estimated_arrival_date` per PO item = `po_date + lead_time` days, read live from the current
  `SupplierMaterial` row (`purchase-order.mapper.shared.ts:254-257`, `po/po.service.ts:192-200`).
- PO list tab `Terbuka` = `scope: "open"` (`packages/shared/src/purchase/po/po.schema.ts:280`,
  `apps/web/src/features/purchase/po/po-list-tabs.ts:13`, `:42`).
- Production tracking: one `PurchaseTrackingProduction` row per PO item with `stage`
  (`WAITING | IN_PRODUCTION | READY_TO_SHIP`), `planned_start_date`, `planned_finish_date`,
  `actual_start_date`, `actual_finish_date`, `blocker_note`, `revision` (`schema.prisma:2146`, `:2154`).
  Write: `PUT /:poSlug/items/:poItemSlug/production` (`tracking.route.ts`).
- Shipment: `PurchaseTrackingShipment` with `transport_method`, `shipped_on`, `eta_date`, `arrived_on` (ATA
  = `Terima Fisik` date, shipment-arrival BR16) (`schema.prisma:2184`).
- PO Tracking list: one row per PO with ETA, ATA, overdue days, follow-up flags; tabs `active` and
  `history`; ordered by `po_date` DESC (`packages/shared/src/purchase/tracking/tracking.schema.ts:107-121`, `:413-434`).
- Infinite list: the DataTable loads the next page when a sentinel scrolls into view, without a click
  (`apps/web/src/components/ui/table/use-load-more-sentinel.ts:35-47`). The button is only a fallback.

Not found:
- A notification table, bell, or notification module. The only general message is a 4-second toast
  (`apps/web/src/shared/store.ts:26-33`).
- Any stored or computed actual lead time. The dates exist (`actual_start_date`, `actual_finish_date`).
- Development database: 0 production rows and 0 shipments; 103 `PAID` and 105 `UNPAID` terms; 22 PO with 1
  term, 68 with 2, 15 with 3, 1 with 5.

Affected:
- Readers of `payment_status`: tracking (`tracking.shared.ts:265`), PO list filter (`po.service.ts:438`,
  `:527`), mapper, print (`po-print.ts:49`), detail header.
- Branch `feature/item-s4-po-qc` (worktree `Items-S4`) moves PO and QC to the `items` master with
  `ItemSupplier.lead_time`. The staging back-merge of this change must read that lead time.

Practice:
- Practice: a partial payment that clears the original item and opens a new item for the remainder is the
  "residual item" method. [SAP Help — Posting Residual Items](https://help.sap.com/saphelp_46c/helpdata/en/01/a9bba1455711d182b40000e829fbfe/content.htm),
  [SAP Insider — partial payment or residual item](https://sapinsider.org/which-a-r-underpayment-option-should-you-use-partial-payment-or-residual-item/).
  The user chose this method for underpayment (BR6).
- Practice: automatic settlement selects open items by due date when no priority is set.
  [Microsoft Learn — automatic settlement and prioritization](https://learn.microsoft.com/en-us/dynamics365/finance/accounts-receivable/automatic-settlement-prioritization).
  The user chose ordered allocation for overpayment (BR5).
- Practice: a money write that two requests can repeat needs one idempotency key and a row lock (`.agents/skills/backend-dev-flow/references/rules.md` D12–D14, S11).

Recommendation: add a payment ledger per PO and compute the term state from it. Keep the term amounts as
the plan; store the reallocation. Reuse the tracking production row and its change journal for the
automatic start.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Purchasing / finance | Record a payment, record a full payment, cancel a payment with a note | `purchase:po:<category>:pay` (existing) | PO category | implemented |
| Purchasing | Read PO Tracking and PO Delivery | `purchase:tracking:read` + PO category read (existing) | PO category | implemented (S3) |
| Purchasing | Enter production days, start, and actual finish; enter shipment transit days | `purchase:tracking:write` + PO category read (existing) | PO category | implemented (production days S2, transit days S3) |
| Purchasing | See the "Cek Produksi" banner, badge, and notification | `purchase:tracking:write` + PO category read | PO category | banner and badge implemented (S2); notification implemented (S4) |
| PO reader | See the estimated completion in tab `Terbuka` | `purchase:po:<category>:read` (existing) | PO category | implemented (S2) |

No new permission key. A system position passes every permission check.

## Scope

In scope:
- Payment by amount, full payment, cancel payment, term recalculation, payment status by amount.
- Estimated completion column in the PO list tab `Terbuka`.
- PO Tracking (Production): list per PO item with the OUTSTANDING columns, production days input.
- PO Delivery: list per shipment, transit days input.
- Automatic production start at the first payment, historical production days.
- Alert: banner, badge, and a minimal notification bell for one event.

Out of scope:
- Workbook history import (user 2026-12-11).
- A general notification module (user 2026-12-11: "Bell minimal").
- Overpayment and supplier credit (user Q4: refused).
- Payment edit (user Q3: cancel and record again).

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A payment records an amount above 0 in the PO currency, with 2 decimals, a payment date (not after today, not before the day the PO was created in ERP), the actor, and an optional note. Each payment is one ledger row of the PO. | User point 1 | contract, service, DB | implemented |
| BR2 | A payment allocates to the open terms in `sort_order`, starting at the earliest open term. Payments allocate in record order (`created_at`, then `id`), not by `paid_on`: a payment recorded later never changes a term that an earlier recorded payment closed. | ASSUMPTION A1; user Q1 | service | implemented |
| BR3 | The payment amount may not exceed the PO remaining payable (Σ term amounts − active payments; the term sum equals the supplier payable after approval, `completeness.utils.ts:58-61`). A larger amount is refused with 422 and nothing is stored. | User Q4 | contract, service | implemented |
| BR4 | `Bayar Lunas` fills the amount with the PO remaining payable. Its save closes every open term. | User Q4 | form, service | implemented |
| BR5 | Overpayment of a term: the amount above the term remainder pays the next terms in order. The amounts of fully paid terms do not change. | User Q1 | service | implemented |
| BR6 | Underpayment of a term that has a next term: the term closes at the paid amount, and its unpaid remainder is added to the next open term. The due date of the next term does not change. A payment recorded after po-payment-term moves the remainder only when the user chooses `Pindah` (po-payment-term BR5); the default keeps it on the term. | User Q2 | service | implemented |
| BR7 | Underpayment of the last term: the term stays open as partially paid with its remainder. After po-payment-term, `Pindah` on the last term creates a new term with a due date (po-payment-term BR6). | User Q2b | service | implemented |
| BR8 | The IDR amount of a payment and of each recalculated term is `round2(amount × locked exchange rate)`; the last term takes the IDR rounding remainder. | `amend/amend.utils.ts:36-99` | service | implemented |
| BR9 | The PO payment status follows amounts: `UNPAID` when active payments = 0; `PARTIALLY_PAID` when 0 < payments < Σ term amounts; `PAID` when payments = Σ term amounts. | User Q4; replaces `purchase-order.shared.ts:43-47` | service | implemented |
| BR10 | A recorded payment cannot be edited. It can be cancelled with a required note (1–500 characters). A cancel recalculates every term from the remaining active payments in record order (`created_at`, then `id`). The cancelled row stays in the history. A cancel carries an idempotency key: a repeat with the same key and note returns the first result. | User Q3; `payment-term.service.ts:37-110` | service, DB | implemented |
| BR11 | A payment is allowed on a PO with status `ORDERED`, `PARTIALLY_RECEIVED`, or `RECEIVED`, by a holder of the category `pay` key. | `payment-term.service.ts:8-36` | route, service | implemented |
| BR12 | At release, each `PAID` term becomes one active payment row with its amount, `paid_at`, and `paid_by`. Term amounts and PO payment status do not change. | `docs` production DB rule; finding (103 `PAID` terms in dev) | migration | implemented |
| BR13 | The amend locks of a paid term (amount, due date, exchange rate, currency) apply to every term that has an allocated payment. | `amend.service.ts:183`, `:214`; ASSUMPTION A2 | service | implemented |
| BR14 | The PO list API returns `estimated_completion_date` per PO = PO date + the smallest lead time of its items. The lead time of an item is the "Lead (hari)" of the PO supplier on the RM (`SupplierMaterial.lead_time`). An item without a lead time of 1 day or more is ignored. With no such item the value is null. No screen shows it since 2026-12-31: the tab "Ordered" lists items only (user decision, [plan](../../../plans/2026-12-31-po-ordered-tab-item-only.md)). | User Q2 (LT terkecil), answer "LT Global yang ada di rm saja" | service | implemented (S2); display removed |
| BR15 | The first active payment of a PO starts production for each PO item whose production stage is `WAITING` and has no actual start: stage `IN_PRODUCTION`, start date = payment date, production days from BR16. A PO item already in production keeps its values. | User point 5, Q "Otomatis, bisa dikoreksi" | service | implemented (S2) |
| BR16 | Production days of BR15 = the average of (actual finish − actual start) in days of finished production rows of the same supplier × RM, rounded half up to a whole day. Without such rows, production days stay empty. The query lives in `internal/tracking-history.shared.ts` (`productionHistoryDaysByItem`); the PO detail arrival segments read it too (po-eta-lead-time BR5). | User "Rata-rata LT aktual", fallback "Kosong, Purchasing isi" | service | implemented (S2) |
| BR17 | Purchasing enters production as a start date and a number of days (a whole number from 1 to 999). The screen shows the estimated finish = start date + days as read-only. The estimated finish has no date input. | User point 4; workbook `IMPORT26!L10` | contract, form | implemented (S2) |
| BR18 | Production ETA = the estimated finish of BR17. Production ATA = the actual finish date that Purchasing enters. | User Q "Usulan Excel"; workbook `IMPORT26!P9` | service, UI | implemented (S2) |
| BR19 | A production row saved before the release keeps its dates. Its days = planned finish − planned start when both exist; otherwise the days stay empty and the planned finish stays as stored. | Production DB rule; ASSUMPTION A3 | migration, service | implemented (S2) |
| BR20 | A cancel of the first payment does not undo the automatic production start. | ASSUMPTION A4 | service | implemented (S2) |
| BR21 | The production timeline status of a PO item: `Selesai` when an ATA exists; else `Terlambat` when today > ETA; else `Belum Mulai` when today < start; else `Hampir Selesai` when ETA − today ≤ 7; else `Perlu Follow Up` when today ≥ start + (ETA − start) / 2; else `Dalam Produksi`. Without ETA the status is empty. Days left = ETA − today. | Workbook `OUTSTANDING IMPORT!A8`; weak point (actual finish) | service | implemented (S3) |
| BR22 | Outstanding of a PO item = shipped quantity − net ordered quantity (ordered − cancelled). A negative value means not yet shipped. | Workbook `IMPORT26!AQ10`; tracking BR28 | service | implemented (S3) |
| BR23 | PO Tracking (Production) lists the PO items of active PO (`ORDERED`, `PARTIALLY_RECEIVED`) with outstanding < 0, sorted by PO date ascending. Columns: PO date, PO number, supplier, RM code, RM name, qty order, qty shipped, outstanding, production stage, timeline status, days left. | User "Usulan ini"; workbook `OUTSTANDING IMPORT!A8` | service, UI | implemented (S3) |
| BR24 | PO Tracking (Production) shows four totals over the filtered rows: PO outstanding, items outstanding, quantity outstanding per unit, suppliers outstanding. | Workbook `OUTSTANDING IMPORT!C2:C5`; tracking BR8 | service, UI | implemented (S3) |
| BR25 | PO Delivery lists the shipments of the PO in scope, one row per shipment: PO number, supplier, transport, ship date, transit days, ETA, ATA, late days. | User "Usulan ini" | service, UI | implemented (S3) |
| BR26 | Purchasing enters a shipment as a ship date and transit days (a whole number from 0 to 365). The screen shows ETA = ship date + transit days as read-only. Delivery ATA = the `Terima Fisik` date. | User point 4; workbook `IMPORT26!W10`; shipment-arrival BR16 | contract, form | implemented (S3) |
| BR27 | A shipment saved before the release keeps its ETA. Its transit days = ETA − ship date when both exist; otherwise empty. | Production DB rule; ASSUMPTION A3 | migration, service | implemented (S3) |
| BR28 | PO Tracking (Production) and PO Delivery are two menu entries. Both use infinite loading that loads the next page on scroll without a click. | User "infinite ... otomatis"; `use-load-more-sentinel.ts:35-47` | UI | implemented (S3) |
| BR29 | After a payment save, the PO detail shows a banner "Pembayaran tercatat. Cek PO Tracking produksi." with a link, to a holder of `purchase:tracking:write` and the PO category read. | User "1 dan 2" | UI | implemented (S2) |
| BR30 | A PO item that BR15 started shows the badge `Cek Produksi` in PO Tracking (Production) until a production save by Purchasing. | User "1 dan 2" | service, UI | implemented (S2) |
| BR31 | Each payment save creates one unread notification "Pembayaran tercatat, cek PO Tracking produksi" per active account whose role holds `purchase:tracking:write` and the PO category read (and `purchase:tracking:read`, A15), except the actor (A16). A system position alone does not make an account a recipient. The topbar bell shows the unread count; a click opens the PO Tracking detail and marks it read. | User "Bell minimal"; ASSUMPTION A5 | service, UI | implemented (S4) |
| BR32 | An account reads only its own notifications, and only for PO categories it can still read. | S05, S09 | service | implemented (S4) |
| BR33 | Production finish status: when a production row has an ETA (`planned_finish_date`) and an ATA (`actual_finish_date`), the deviation is ATA − ETA in days. 0 → `Tepat waktu`; above 0 → `Terlambat N hari`; below 0 → `Lebih cepat N hari`. Without the ETA or the ATA there is no finish status. | User 2026-12-12 ("tracking bisa mengerti apakah terlambat atau lebih cepat"); workbook `IMPORT26!Q`, `LOCAL26!Q` | shared function, service, UI | implemented (S3) |
| BR34 | Shipment arrival status: the same rule with the shipment ETA (`eta_date`) and ATA (`arrived_on`, the `Terima Fisik` date). A shipped shipment without ATA keeps `Dalam Perjalanan` or `Terlambat N hari` (BR25). A stored legacy ETA without transit days counts as the ETA. | User 2026-12-12; workbook `IMPORT26!Y`, `AG`, `AO`, `LOCAL26!Y`, `AG`, `AO` | shared function, service, UI | implemented (S3) |
| BR35 | Production and shipment inputs have no calendar (Amendment S3-B; replaces the date inputs of BR17, BR18, BR26). Production: the start is set by the system: the payment date of BR15, or the day of the first save that sets the days when no payment started it; `Mulai Aktual` = the start. Purchasing types only `Lama Produksi (hari)`. The actual finish is one action, `Tandai Selesai`: ATA = today (Asia/Jakarta) and the stage becomes `Siap kirim`; `Batalkan Selesai` clears it. Shipment: superseded by BR39 (2026-12-15): the ship date is a date input. | User 2026-12-12 ("tinggal tulis estimasi berapa hari … tanpa user input calendar"; "aktual … tinggal klik kalau sudah selesai") | contract, service, form | implemented (S3) |
| BR36 | Every shipment save (create and update) leaves the shipment with at least one active document and a destination warehouse, so every shipment reaches QC Incoming (supersedes shipment-arrival BR2 and BR3 "a shipment without documents"). A save without a document answers 422 at `documents`; nothing is stored. A saved legacy shipment without a document must get one at its next edit, until `Terima Fisik`; after `Terima Fisik` (shipment-arrival BR6 locks documents) the rule does not apply and transport, reference, and note stay editable. | User 2026-12-12 ("kalau memang harus ada Dokumen ya kena validate dong") | service, form | implemented (S3) |
| BR37 | (Production batches, 2026-12-14: the condition "the item is finished" became "the finished batches release the quantity", see the [production batches plan](../../../plans/2026-12-14-purchase-production-batch.md) PB-BR3; an item with one batch of its whole quantity behaves as before.) A shipment carries only PO items whose supplier production is finished (`actual_finish_date` set, BR35 `Tandai Selesai`). A create, or an update that adds an item or raises its quantity, for an unfinished item answers 422 at that item; quantities stored before stay valid. | User 2026-12-12 ("Produksi selesai yaudah bisa lanjut pengiriman"; answer "Ya, hanya setelah Siap kirim") | service, form | implemented (S3) |
| BR38 | The shipment entry is per item: the action `Kirim` sits beside `Ubah progres` in the item table, only for a finished item with shippable quantity left, the tracking write key, and the document keys of BR36 (the PO category `receive` key and `qc:incoming:create`, the existing gate of a save with documents); it opens the shipment sheet with that item and its remaining quantity filled. The header action `Tambah Pengiriman` is removed. | User 2026-12-12 ("buttonnya taruh di sebelah edit produksi"; answer "Per item, sebelah edit produksi") | UI | implemented (S3) |
| BR39 | Shipment ship date (`Tanggal Kirim`) is a date input on create and on edit (supersedes the shipment part of BR35). The default on create is today (Asia/Jakarta). The date is not after today (Asia/Jakarta) and not before the PO date. On edit, a changed ship date moves the ETA (ship date + `Lama Pengiriman`) and needs a note (shipment-arrival BR12); after `Terima Fisik` it is locked (shipment-arrival BR6). | User 2026-12-15 ("tanggal kirim ini harusnya bisa di edit, bukan otomatis hari ini"; range "≤ hari ini, ≥ tanggal PO"; edit "Ya, Catatan wajib") | contract, service, form | implemented (docs/plans/2026-12-15-item-s4-2b-qc-warehouse.md, T43 BE, T44 FE) |
## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR5 | Given terms 1.000 / 1.000 / 1.000 and no payment, when Purchasing pays 2.000, then term 1 is paid 1.000, term 2 is paid 1.000, term 3 is open 1.000, and the PO is `PARTIALLY_PAID` | `/purchase/po/$slug` | service test + QA black box |
| AC2 | BR5, BR6 | Given terms 1.000 / 1.000 / 1.000 and no payment, when Purchasing pays 1.500, then term 1 is paid 1.000, term 2 closes at 500, and term 3 becomes 1.500 | `/purchase/po/$slug` | service test |
| AC3 | BR6 | Given terms 1.000 / 1.000 / 1.000 and no payment, when Purchasing pays 600, then term 1 closes at 600, term 2 becomes 1.400 with its old due date, and term 3 stays 1.000 | `/purchase/po/$slug` | service test + QA black box |
| AC4 | BR7 | Given terms 1 and 2 are closed and term 3 is open 1.000, when Purchasing pays 600, then term 3 stays open with 400 left, and the PO is `PARTIALLY_PAID` | `/purchase/po/$slug` | service test |
| AC5 | BR3 | Given a PO remaining payable of 3.000, when Purchasing pays 3.000,01, then the API returns 422 at the amount field: "Nominal melebihi sisa pembayaran PO (3.000,00)", and no payment is stored | `/purchase/po/$slug` | route test + FE UI test |
| AC6 | BR1 | Given any open PO, when Purchasing sends amount 0 or −5, then the API returns 422 and stores nothing | - | route test |
| AC7 | BR4, BR9 | Given terms 1.000 / 1.000 / 1.000 with 600 paid, when Purchasing presses `Bayar Lunas`, then the amount field shows 2.400; after save every term is closed and the PO is `PAID` | `/purchase/po/$slug` | FE UI test + service test |
| AC8 | BR10 | Given payments 600 then 1.400 on terms 1.000 / 1.000 / 1.000 (term 1 600, term 2 1.400 closed), when Purchasing cancels the 600 payment with a note, then the 1.400 payment is reallocated: term 1 paid 1.000, term 2 closes at 400, term 3 becomes 1.600; the cancelled row stays in the history with the note | `/purchase/po/$slug` | service test |
| AC9 | BR10 | Given a payment, when Purchasing cancels it without a note, then the API returns 422 and nothing changes | `/purchase/po/$slug` | route test |
| AC10 | BR10 | Given a payment, when Purchasing sends an edit of its amount, then no endpoint exists for it (405 or 404) | - | route test |
| AC11 | BR11 | Given a PO in `DRAFT` or `CANCELLED`, when Purchasing records a payment, then the API refuses it with 422 `VALIDATION_ERROR` "Termin Purchase Order tidak dapat dibayar pada status ini" (existing, `payment-term.service.ts:18-19`) and stores nothing | - | route test |
| AC12 | BR11 | Given a user with the `local` pay key only, when they pay an `import` PO, then 403 and nothing is stored | - | route test |
| AC13 | BR12 | Given a PO with term 1 `PAID` 1.000 and term 2 `UNPAID` 1.000 before the release, when the migration runs, then one active payment of 1.000 with the old `paid_at` and `paid_by` exists, the terms keep their amounts, and the PO stays `PARTIALLY_PAID` | - | migration test |
| AC14 | BR8 | Given a USD PO with locked rate 15.555,55 and terms 100,00 / 100,00, when Purchasing pays 60,00, then term 1 closes at 60,00 (IDR 933.333,00) and term 2 becomes 140,00 (IDR 2.177.777,00) | - | service test |
| AC15 | BR13 | Given term 1 closed at 600, when Purchasing amends term 1 amount, then the amend is refused with `PAID_PAYMENT_TERM_AMOUNT_LOCKED` | `/purchase/po/$slug` | service test |
| AC15b | BR13, A13 | Given term 1 closed at 100.000.000 on a payable of 498.857.532, when Purchasing adds a discount in the amend drawer so the payable drops to 99.000.000, then `Termin Pembayaran` shows "Tagihan supplier baru lebih kecil dari nominal yang sudah dibayar." and `Simpan Perubahan` sends nothing; with a payable of 443.357.532 the drawer saves and term 2 becomes 343.357.532 | `/purchase/po/$slug` | FE UI test + QA black box |
| AC1b | BR1, A12 | Given a PO created in ERP on 2026-11-04 (Jakarta) with PO date 2026-12-01, when Purchasing records a payment dated 2026-11-03, then 422 at `paid_on` with "Tanggal bayar tidak boleh sebelum PO dibuat" and nothing is stored; a payment dated 2026-11-04 (before the PO date) is accepted | `/purchase/po/$slug` | route test + FE UI test |
| AC8b | BR10 | Given a cancel sent with key K and note "Salah nominal" whose answer was lost, when the dialog sends `Kirim Ulang` with K and the same note, then 200 with the current detail and one cancel change row; the same K with another note is 409 | `/purchase/po/$slug` | service test + FE logic test |
| AC3b | BR3 | Given a PO with a term total of 3.000, when direct SQL inserts active payments above it in one transaction (3.000,01 at the boundary, or 3.000 + 3.000), then the commit fails on the payment total guard; payments that add up to exactly 3.000 commit | - | migration test |
| AC16 | BR14 | Given PO date 2027-03-01 with item A lead time 30 and item B lead time 45, when the PO list is read, then `estimated_completion_date` is 2027-03-31 | `GET /api/app/purchase/po?scope=open` | service test |
| AC17 | BR14 | Given PO date 2027-03-01 with item A lead time empty and item B lead time 0, when the PO list is read, then `estimated_completion_date` is null | `GET /api/app/purchase/po?scope=open` | service test |
| AC18 | BR15, BR16 | Given PO items A and B in stage `WAITING`, and supplier × RM of A has two finished rows of 28 and 33 days, when the first payment is saved on 2027-03-05, then A is `IN_PRODUCTION` with start 2027-03-05 and 31 days (30,5 rounded up), and B is `IN_PRODUCTION` with start 2027-03-05 and empty days | `/purchase/tracking` | service test |
| AC19 | BR15 | Given item A already `IN_PRODUCTION` from 2027-03-01 with 20 days, when the first payment is saved, then A keeps its start and days | - | service test |
| AC20 | BR15 | Given a PO with one active payment, when a second payment is saved, then no production row changes | - | service test |
| AC21 | BR17 | Given start 2027-03-05 and 30 days, when Purchasing saves production, then the estimated finish is 2027-04-04 and the form has no date input for it | `/purchase/tracking/$poSlug` | service test + FE UI test |
| AC22 | BR17 | Given the production form, when Purchasing enters 0 or 1.000 days, then the form shows an error and the API returns 422 | `/purchase/tracking/$poSlug` | route test + FE UI test |
| AC23 | BR19 | Given a production row before the release with planned 2027-01-01 to 2027-01-31, when the migration runs, then its days are 30 and its dates do not change | - | migration test |
| AC24 | BR20 | Given BR15 started production on the first payment, when that payment is cancelled, then the production rows keep their values | - | service test |
| AC25 | BR21 | Given start 2027-03-01, 30 days (ETA 2027-03-31), no ATA: on 2027-03-10 the status is `Dalam Produksi`; on 2027-03-16 `Perlu Follow Up`; on 2027-03-24 `Hampir Selesai`; on 2027-04-01 `Terlambat` with days left −1; with ATA 2027-03-29, `Selesai` | `/purchase/tracking` | service test |
| AC26 | BR22, BR23 | Given an active PO item with ordered 1.000, cancelled 100, shipped 600, when PO Tracking opens, then the row shows qty order 900, qty shipped 600, outstanding −300 | `/purchase/tracking` | service test + QA black box |
| AC27 | BR23 | Given an active PO item with ordered 1.000 and shipped 1.000, when PO Tracking opens, then the item is not listed | `/purchase/tracking` | service test |
| AC28 | BR22, BR23 | Given a cancelled PO with outstanding items, when PO Tracking opens, then none of its items are listed | `/purchase/tracking` | service test |
| AC29 | BR24 | Given two outstanding items of PO X (−300 pcs, −2 L) and one of PO Y (−50 pcs) from two suppliers, when PO Tracking opens, then the totals are 2 PO, 3 items, 350 pcs and 2 L, 2 suppliers | `/purchase/tracking` | service test |
| AC30 | BR26 | Given ship date 2027-03-01 and 35 transit days, when Purchasing saves the shipment, then ETA is 2027-04-05 and the form has no date input for ETA | `/purchase/tracking/$poSlug` (shipment sheet) | service test + FE UI test |
| AC31 | BR26 | Given a shipment form, when Purchasing enters −1 or 366 transit days, then 422 and the field shows the error | `/purchase/tracking/$poSlug` | route test + FE UI test |
| AC32 | BR27 | Given a shipment before the release with ship date 2027-01-01 and ETA 2027-01-11, when the migration runs, then its transit days are 10 and its ETA does not change | - | migration test |
| AC33 | BR25 | Given two shipments of one PO, when PO Delivery opens, then it shows two rows with their ETA, ATA, and late days | `/purchase/delivery` | service test + QA black box |
| AC34 | BR28 | Given 120 outstanding items and page size 50, when the user scrolls to the end of the list, then the next 50 rows load without a click | `/purchase/tracking` | FE UI test + QA black box |
| AC35 | BR29 | Given a holder of tracking write, when they save a payment, then the PO detail shows the banner with a link to the PO Tracking detail; a user without tracking write sees no banner | `/purchase/po/$slug` | FE UI test |
| AC36 | BR30 | Given BR15 started item A, when PO Tracking opens, then A shows `Cek Produksi`; after Purchasing saves A's production, the badge is gone | `/purchase/tracking` | service test + FE UI test |
| AC37 | BR31 | Given accounts P1 and P2 with tracking write and import read, and P3 with tracking write and local read only, when P1 pays an import PO, then P2 gets one unread notification, P1 and P3 get none | topbar | service test |
| AC38 | BR31 | Given P2 has one unread notification, when P2 clicks it, then the PO Tracking detail opens and the unread count becomes 0 | topbar | FE UI test + QA black box |
| AC39 | BR32 | Given P2 lost the import read after the notification, when P2 opens the bell, then the notification is not shown | topbar | service test |
| AC40 | BR31 | Given a payment request replayed with the same key, when it returns 201, then no new notification exists | - | service test |
| AC41 | BR31, A16 | Given P1 acts as P2 and records a payment, when the save commits, then neither P1 nor P2 gets a notification | - | service test |
| AC42 | BR15, A17 | Given a `RECEIVED` PO with no active payment, when Purchasing records a payment, then no production row is created or changed | - | service test |
| AC43 | BR26 | Given a shipment form with transit days 35 and no ship date, when Purchasing saves, then 422 at `transit_days` and nothing is stored | `/purchase/tracking/$poSlug` | route test + FE UI test |
| AC44 | BR25 | Given shipments A (shipped, no ATA) and B (arrived), when PO Delivery opens on tab `Dalam Perjalanan`, then only A is listed; tab `Semua` lists both | `/purchase/delivery` | service test + QA black box |
| AC45 | BR32 | Given P1 acts as P2 and P2 has one unread notification, when P1 opens the bell and clicks the row, then the PO Tracking detail opens, no mark read request is sent, and P2's unread count stays 1; a direct `POST /:slug/read` in that session returns 403 | topbar | route test + FE UI test |
| AC46 | BR33 | Given a production ETA 2027-04-04, when Purchasing enters the ATA 2027-04-07, then the item shows `Terlambat 3 hari`; with ATA 2027-04-01 `Lebih cepat 3 hari`; with ATA 2027-04-04 `Tepat waktu`; without ETA no finish status | `/purchase/tracking`, `/purchase/tracking/$poSlug` | shared test + service test + FE UI test + QA black box |
| AC47 | BR34 | Given a shipment with ETA 2027-04-05, when it arrives on 2027-04-03, then PO Delivery tab `Semua` and the shipment card show `Lebih cepat 2 hari`; arrival on 2027-04-08 shows `Terlambat 3 hari`; arrival on 2027-04-05 shows `Tepat waktu` | `/purchase/delivery`, `/purchase/tracking/$poSlug` | service test + FE UI test + QA black box |
| AC48 | BR34 | Given a shipment saved before the release with a stored ETA 2027-01-11, no transit days, and an ATA 2027-01-10, when PO Delivery opens, then it shows `Lebih cepat 1 hari` | `/purchase/delivery` | service test + FE UI test |
| AC49 | BR35 | Given an item auto-started by a payment on 2027-03-05, when Purchasing opens the production dialog, then `Mulai Produksi` shows 05/03/2027 as text with no date input, and typing 30 days shows `Estimasi Selesai` 04/04/2027 | `/purchase/tracking/$poSlug`, `/purchase/tracking` | FE UI test + QA black box |
| AC50 | BR35 | Given an item without a production start, when Purchasing saves 30 days on 2027-03-10, then the start and the actual start are 2027-03-10 and the ETA is 2027-04-09 | - | service test |
| AC51 | BR35 | Given an item in production with ETA 2027-04-04, when Purchasing presses `Tandai Selesai` on 2027-04-07, then the ATA is 2027-04-07, the stage is `Siap kirim`, and the status shows `Terlambat 3 hari`; `Batalkan Selesai` clears the ATA and sets the stage back to `Diproduksi supplier` (dates are the Asia/Jakarta action day; tests freeze the clock) | `/purchase/tracking/$poSlug` | service test + FE UI test + QA black box |
| AC52 | BR35 | Given a production or shipment request with a start, actual, or ship date in the body, then 422 and nothing is stored | - | route test |
| AC53 | BR35 | Given Purchasing adds a shipment on 2027-03-01 with 35 days, then the ship date is 2027-03-01, the ETA 2027-04-05, and the sheet has no date input; editing the days later keeps the ship date | `/purchase/tracking/$poSlug` | service test + FE UI test + QA black box |
| AC54 | BR36 | Given a finished item, when Purchasing saves a new shipment without a document, then 422 at `documents` with "Lampirkan minimal 1 dokumen untuk dikirim ke QC." and no shipment or incoming is stored; with one document and a destination, the shipment and its QC incoming (`AWAITING_RECEIPT`) are stored | `/purchase/tracking/$poSlug` | service test + route test + FE UI test + QA black box |
| AC55 | BR36 | Given a saved legacy shipment without a document, when Purchasing saves an edit without attaching one, then 422 at `documents`; after attaching one, the save stores it and creates the QC incoming; a received legacy shipment without a document (after `Terima Fisik`) saves a note change | - | service test |
| AC56 | BR37 | Given item A finished and item B in production, when Purchasing creates a shipment with B, then 422 at B's quantity with "Produksi item ini belum selesai." and nothing is stored; a shipment with only A is stored | - | service test + route test |
| AC57 | BR37 | Given a shipment that holds 100 of item B stored before this rule and B is not finished, when Purchasing edits its note only, then the save is stored; raising B to 120 answers 422 | - | service test |
| AC58 | BR38 | Given item A finished with 5000 shippable and item B in production, when Purchasing views the item table, then A shows `Kirim` beside `Ubah progres`, B shows no `Kirim`, the header has no `Tambah Pengiriman`, and `Kirim` on A opens the sheet with A at 5000 | `/purchase/tracking/$poSlug` | FE UI test + QA black box |
| AC59 | BR39 | Given today is 2027-03-10 and PO P dated 2027-03-01, when Purchasing adds a shipment with `Tanggal Kirim` 2027-03-05 and 35 days, then the ship date is 2027-03-05 and the ETA 2027-04-09; a new sheet shows 2027-03-10 as the default | `/purchase/delivery/$poSlug` | route test + FE UI test + QA black box |
| AC60 | BR39 | Given AC59, when Purchasing saves `Tanggal Kirim` 2027-03-11 (after today) or 2027-02-28 (before the PO date), then 422 at `shipped_on` with "Tanggal kirim tidak boleh setelah hari ini." or "Tanggal kirim tidak boleh sebelum tanggal PO.", and nothing is stored | same | route test + FE UI test |
| AC61 | BR39 | Given the AC59 shipment, when Purchasing changes `Tanggal Kirim` to 2027-03-07 without a note, then 422 at `note`; with the note "Supplier kirim lebih lambat", the save stores 2027-03-07, the ETA 2027-04-11, and the history shows 2027-03-05 → 2027-03-07 with the note; after `Terima Fisik` the date is read-only | same | route test + FE UI test |

QA scope: report needed: black box AC1–AC58 (S1 adds AC1b, AC3b, AC8b, AC15b), white box BR1–BR38, abuse cases AB1–AB6. One QA report per slice PR.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Tampered allocation | Client sends term amounts, a term state, or an IDR amount in the payment body | 422 `VALIDATION_ERROR` (strict schema); the server computes the allocation | S10, BR5–BR8 | route test | implemented |
| AB2 | Double submit | The same payment request sent twice, or in parallel | One payment; the replay returns the same payment | S11, D12 | service test (idempotency key, parallel) | implemented |
| AB3 | Parallel payments overpay | Two payments of 2.000 in parallel on a remaining payable of 3.000 | One succeeds, the other 422 or 409; total paid never exceeds payable | BR3, D12–D14 | held-lock race test | implemented |
| AB4 | Cross-scope read | An actor without the import read requests a notification, a payment, PO Tracking, or PO Delivery row of an import PO | 404 or not in the list; totals exclude it | S05, BR32 | route test | tracking part implemented (S3); notification part implemented (S4) |
| AB5 | Cancel race | Cancel of payment 1 in parallel with a new payment | Both serialize on the PO row lock; the final allocation equals a sequential run | BR10, D14 | race test | implemented |
| AB6 | Notification of another account | P2 marks P3's notification as read by its id | 404; P3's state does not change | BR32 | route test | implemented (S4) |
## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| S13, S17 | A payment is append-only: cancel sets a cancelled state with a note; no edit, no delete | User Q3; money audit |
| D12–D14 | Payment, cancel, and the automatic production start take the PO row lock in one transaction | Allocation reads all payments and terms of the PO |
| S11 | A payment create carries an idempotency key, unique per PO and actor, with a request hash (`apps/api/src/lib/idempotency.ts`) | No guard exists today besides the PO version |
| D07, R013 | One allocation function in `@erp/shared` with the shared decimal primitives; the backend result is the authority, the dialog shows a preview | FA01: the frontend never decides money; one function avoids two rule copies |
| H06 | The PO detail response gains `payments`, `payment_summary`, and four term amount fields (additive) | The card needs them; list responses stay unchanged |
| D11 | Legacy `PAID` terms become pinned `LEGACY` payments | A re-run of the allocation never moves an old payment to another term |
| D13 | A deferred constraint trigger refuses a commit where the active payments of a PO exceed its term total; it takes the PO row lock (L321) | BR3 holds for direct SQL writes too (BE-SEC-03) |
| S11 | A cancel carries an idempotency key, unique per payment, with a request hash | A lost answer can be resent safely (BE-SEC-04) |
| H06 | Payment endpoints are new; the old `pay` and `unpay` routes, schemas, and service functions are removed in S1, in the same release as the ledger | One write path for payments; no window with a count-based writer |
| D12–D14 (S2) | The automatic production start runs in the payment transaction under the PO row lock, through a function in `purchase/internal` | A payment and its production start commit together; the tracking feature service is not imported (A08, slices S1) |
| D13, L548 (S2, S3) | `production_days` and `transit_days` have range and coherence CHECKs; the backfill sets a value only where both hold | Old rows stay valid; a direct SQL write cannot store a days value that disagrees with its dates |
| L546 (S2) | The operation CHECK of `purchase_tracking_changes` gains `AUTO_START` in the contract migration | The CHECK list is not in `schema.prisma` |
| H06 (S2, S3) | Production and shipment requests drop `planned_finish_date` and `eta_date` and add days; responses are additive | The server computes the dates; the web app is the only caller |
| R013, D07 (S3) | The timeline status is one pure function in `@erp/shared` | One rule copy for the list and later readers |
| D09 (S3) | The PO Tracking list and its totals use one CTE in one read snapshot; the delivery list counts items with `_count` | No N+1; totals agree with the rows |
| S05 (S3) | Both lists scope by the readable PO categories before paging and totals | AB4 |
| S01, S05, S09, D12, J01 (S4) | See [notification README](../../notification/README.md#sop-decisions) | Self-service read; fan-out in the payment transaction |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | User points 1–5; workbook evidence |
| C2 | Actors, permissions, scope | Clear | Existing keys; user "tracking write" for the alert; no new key |
| C3 | Scope and non-goals | Clear | User answers 2026-12-11 |
| C4 | Rules and examples | Clear | BR1–BR32, AC1–AC39 |
| C5 | Data, lifecycle, delete strategy | Clear | Ledger append-only (BR10); backfill BR12, BR19, BR27; notification retention ASSUMPTION A6 |
| C6 | States and transitions | Clear | BR6, BR7, BR9, BR15, BR21 |
| C7 | UX flow and list mode | Clear | Infinite with auto-load (BR28); tab `Terbuka` keeps its mode |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB6; A1–A4 |
| C9 | Integrations and background work | Clear | No external integration. The notification fan-out size is bounded by the accounts with tracking write; `feature-design` decides transaction or BullMQ (J01) |
| C10 | Non-functional, privacy, compliance | Clear | Money invariant BR3, BR9; audit BR10; no personal data beyond actor emails |
| C11 | Impact on modules and the contract | Clear | Findings → Affected; Item S4 staging back-merge |
| C12 | Terminology | Clear | New UI terms: `Pembayaran`, `Bayar Lunas`, `PO Delivery`, `Estimasi Selesai`, `Cek Produksi`. `feature-design` adds them to `docs/product-context.md` |
| C13 | Completion signal | Clear | AC1–AC39 and AB1–AB6 as tests and QA black box |

## Clarifications

### Session 2026-12-15 (ship date input, S4-2 branch)

- Q: Ship date → A: a date input, not automatic today ("tanggal kirim ini harusnya bisa di edit, bukan otomatis hari ini"). BR39
  supersedes the shipment part of BR35 and ASSUMPTION A24. Production dates stay automatic (BR35).
- Q: Range → A: "≤ hari ini, ≥ tanggal PO"; default today.
- Q: Edit of a saved shipment → A: "Ya, Catatan wajib": a changed ship date needs a note (shipment-arrival BR12) and moves the ETA.
- Q: Branch → A: "Masuk branch S4-2" (plan S4-2b tasks).

### Session 2026-12-12 (S3 amendment C: documents required, ship after production)

- Q (after live QA): who fills `Nomor SJ` and `Tanggal SJ`? → A: "bisa diisi purchase atau QC saja": Purchasing in the shipment sheet or
  QC at `Terima Fisik` (shipment-arrival BR1 and arrival-sj-document unchanged).

- Found in the full-flow dry run: a shipment saved without a document did not reach QC, and the screen did not say so.
- Q: Shipment without documents → A: "Wajib dokumen saat simpan" (BR36).
- Q: Where is the shipment action → A: "Per item, sebelah edit produksi" (BR38).
- Q: Ship before production finishes → A: "Ya, hanya setelah Siap kirim" (BR37).
- ASSUMPTION A25: BR37 checks the production row of the item; an item without a production row counts as unfinished.
- ASSUMPTION A27: the guards run before any file write; a refused save uploads nothing (DESIGN review S3-C F3). They apply to every PO
  category that uses PO Tracking shipments (local and import).
- ASSUMPTION A26: the sheet opened by `Kirim` still lists every finished item with shippable quantity, so several finished items can
  ship together; only the clicked item is filled.

### Session 2026-12-12 (S3 amendment B: no calendar)

- Q: Production start → A: automatic from the first payment, read-only ("Otomatis = tanggal bayar pertama").
- Q: Production actual → A: "langsung saja Lama produksi, lalu untuk aktual … tinggal klik kalau oh ini sudah selesai": one action
  `Tandai Selesai` sets ATA = today.
- Q: Shipment ship date → A: automatic, the day the shipment is saved ("Otomatis hari ini saat simpan").
- ASSUMPTION A21: `Batalkan Selesai` clears a wrong `Tandai Selesai` and sets the stage back to `Diproduksi supplier` (IN_PRODUCTION); on a
  completed PO it needs the correction reason like any correction.
- Every "today" of BR35 is the Asia/Jakarta day of the action; tests freeze the clock so the AC dates hold (DESIGN review S3-B F3, F4).
- ASSUMPTION A22: `Tandai Selesai` sets the stage `Siap kirim` (READY_TO_SHIP) when the stage is earlier.
- ASSUMPTION A23: an item without a payment start gets the start on the first save that sets the days (today).
- ASSUMPTION A24: every new shipment is shipped on its save day; a planned shipment without a ship date is no longer created. Rows saved
  before keep their dates.
- Effect: the open question "actual finish in the future" from the full-flow walkthrough is closed; the server sets every date.

### Session 2026-12-12 (S3 amendment: finish and arrival status)

- Q: After the ATA, what does tracking show → A: "Tepat waktu / Terlambat N hari / Lebih cepat N hari"; the user asked to check the
  workbook first. Workbook (2026-12-12, counts only): production `Q` = (ATA − start) against the production days; shipping `Y`, `AG`,
  `AO` = (ATA − ship date) against the transit days; labels `ON TRACK`, `DELAYED +n DAYS`, `EARLY -n DAYS`. Shipping status is in use
  (`IMPORT26!Y`: 210 EARLY, 114 DELAYED, 26 ON TRACK; `LOCAL26!Y`: 111 ON TRACK, 36 EARLY, 7 DELAYED). Production `Q` mostly holds raw
  actual days instead of a status (62 cells in `IMPORT26`, 124 in `LOCAL26`, one status): a weak point that ERP fixes by computing it.
  Both formulas equal ATA − ETA, because ETA = start + days (BR17, BR26).
- Q: Where → A: every screen: PO Tracking tab `Produksi`, PO Delivery, and the PO Tracking detail (BR33, BR34).
- Q: Which slice → A: S3, before its PR. S3 is stacked on S2 (it merged `feature/purchase-termin-tracking-s2` on 2026-12-12), so the
  production days of S2 are in the S3 PR until S2 merges.

### Session 2026-12-11 (design S2–S4)

- Q: Run shape → A: as S1 (Orca pipeline, same roster, GitHub tracking ya). Three branches: `-s2` holds the design and the
  S2+S3 contract lock, `-s3` forks from the contract lock, `-s4` forks from the design commit. One PR per slice to `main`.
- Q: The per-PO list of `/purchase/tracking` → A: tabs `Produksi` (per PO item, BR23, default) and `Riwayat` (per PO,
  existing history). The tab `Aktif` per PO leaves the screen; the API keeps `tab=active`.
- Q: PO Delivery scope → A: tabs `Dalam Perjalanan` (shipped, no ATA; default, ETA ascending) and `Semua` (every shipment).
- Q: Where Purchasing saves production → A: from the list row (`Ubah Progres`) and from the tracking detail.
- Q: System-position accounts as recipients → A: no; only roles that hold the keys ("Hanya kunci eksplisit").
- ASSUMPTION A14: a payment cancel does not remove or change its notifications.
- ASSUMPTION A15: a recipient role also holds `purchase:tracking:read`; the link target needs it. The banner (BR29) uses
  the same three keys.
- ASSUMPTION A16: the actor exclusion covers the token account and, under act-as, the real actor.
- ASSUMPTION A17: the automatic production start runs only for a PO in `ORDERED` or `PARTIALLY_RECEIVED`.
- ASSUMPTION A18: a PO item with net ordered quantity 0 (fully cancelled) is not started.
- ASSUMPTION A19: the automatic start sets both the production start (`planned_start_date`) and the actual start to the
  payment date. Purchasing corrects them in the production dialog.
- ASSUMPTION A20: the banner shows once per confirmed save in the page visit, only for an `ORDERED` or `PARTIALLY_RECEIVED` PO.

### Session 2026-12-11 (Amendment 1)

- Q: Allocation order when a payment with an earlier `paid_on` is recorded after a later one (live QA P4) → A: record order ("Urutan dicatat"); `paid_on` stays stored and shown.
- Q: Which findings to fix → A: all of them, low included ("fix semua meskipun itu low"), plus QA P1 (negative absorbing term in the amend drawer).

### Session 2026-12-11 (design S1)

- Q: Design scope → A: S1 in full now; S2–S4 are designed right before their plan.
- Q: Payment action → A: one `Catat Pembayaran` button on the card `Termin Pembayaran`; no `Bayar` per term.
- Q: Payment date → A: a date field, default today, editable ("optional bisa today, bisa disesuaikan"). Design adds: not after today.
- Q: Payment proof → A: stays per term; the dialog uploads it to the first term the payment touched.
- ASSUMPTION A8: the dialog shows `Pratinjau alokasi` from the shared allocation function; the server result decides.
- ASSUMPTION A9 (build, BE decision accepted by ARC): a term with `paid_amount` > 0 is locked in amount, due date, and
  position in the amend. Without the position lock, an unpaid term inserted before a paid term would re-flow the payments.
- ASSUMPTION A10 (build): a `LEGACY` payment can be cancelled with a note, like the old `Batalkan Pembayaran` of a paid term;
  its term returns to unpaid and the allocation runs again.
- ASSUMPTION A11 (build): the PO timeline does not show `PAYMENT_RECORDED` and `PAYMENT_CANCELLED` rows; the shared timeline
  entry schema has no entry for them. `Riwayat Pembayaran` on the card is the payment history. The change rows are stored.
- Superseded 2026-12-11 (user: "fix semua meskipun itu low"): the low risks BE-SEC-01, BE-SEC-03, BE-SEC-04, FE F3, branch w4 F2,
  and QA P1 are fixed in plan Amendment 1.
- ASSUMPTION A12 (Amendment 1, revised in CODE review A1 fe r1): `paid_on` is not before the day the PO was created in ERP
  (`purchase_orders.created_at`, Asia/Jakarta day). It is refused at `paid_on` ("Tanggal bayar tidak boleh sebelum PO dibuat").
  Not the PO date: a PO date can be in a later month (it follows the WO month), and that bound left no valid day for a down payment.
- ASSUMPTION A13 (Amendment 1): the amend drawer refuses a save while the term that absorbs the change is 0 or below, or while the
  new supplier payable is below the paid total; the message shows under `Termin Pembayaran`. The server rule stays the authority.

### Session 2026-12-11 (discovery)

- Q: Run shape → A: Pipeline, Orca. Positions SA=ARC=BE=FE=QA=Mikael. GitHub tracking: ya.
- Q: Roster → A: doc author this session (`claude:opus-5-5`); doc reviewer `codex:gpt-6-luna` high; contract, be, fe executors `claude:sonnet`; code reviewer `codex:gpt-6-luna` medium; fallback `agy:gemini-4-neon-high`; cap 5; finish push + draft PR + CI check.
- Q: Overpayment of a term → A: pay the next terms in order (BR5).
- Q: Underpayment of a term → A: the remainder moves to the next term (BR6).
- Q: Edit or cancel a payment → A: cancel with a note, no edit (BR10).
- Q: Full payment and overpayment of the PO → A: `Bayar Lunas` = PO remaining; above it is refused (BR3, BR4).
- Q: Which screen is "Open PO" → A: the PO list tab `Terbuka`, `/purchase/po?scope=open` (BR14).
- Q: Lead time with several RM → A: the smallest lead time (BR14). The user kept it after the risk note: the PO estimate follows the fastest item.
- Q: ETA and ATA → A: the workbook pattern (BR17, BR18, BR26).
- Q: "Historical" → A: the average actual production days of the same supplier × RM (BR16).
- Q: Automatic or suggested production start → A: automatic, Purchasing corrects (BR15).
- Q: Alert → A: banner + badge and a notification bell (BR29–BR31).
- Q: Pages → A: PO Tracking (Production) per PO item with OUTSTANDING; PO Delivery per shipment (BR23, BR25).
- Q: List mode → A: infinite with auto-load on scroll (BR28).
- Q: Notification scope → A: minimal bell for one event, last slice (BR31).
- Q: Underpayment of the last term → A: stays on the last term (BR7).
- Q: Base branch → A: `main`, then a back-merge to staging that reads `ItemSupplier.lead_time`.
- Q: Base date of the open PO estimate → A: "LT Global yang ada di rm saja": the RM "Lead (hari)" of the PO supplier. The base date is the PO date, as the existing `estimated_arrival_date` (BR14).
- Q: Production days without history → A: empty; Purchasing enters them (BR16).
- ASSUMPTION A1: a payment starts at the earliest open term; the user does not pick a term (BR2). The start bundle shows it.
- ASSUMPTION A2: every term with an allocated payment has the amend locks of a paid term (BR13).
- ASSUMPTION A3: rows saved before the release keep their dates; days are derived only when both dates exist (BR19, BR27).
- ASSUMPTION A4: a payment cancel does not undo the automatic production start (BR20).
- ASSUMPTION A5: the actor of a payment gets no notification; the banner covers the actor (BR31).
- ASSUMPTION A6: notifications are kept; the bell lists the latest 50 and older ones load on scroll. No delete in this change.
- ASSUMPTION A7: no default transit days per transport (the workbook `By Sea 35`, `By Air 10` is not copied). Purchasing enters the days.

## Proposed slices

Each slice is one PR to `main`, in this order. Data and contract come first in each slice.

| Slice | Content | Rules | Depends on |
|---|---|---|---|
| S1 Payment by amount | Payment ledger, backfill, allocation, cancel, payment status by amount, pay dialog with amount and `Bayar Lunas` | BR1–BR13 | - |
| S2 Production start and Open PO estimate | Production days field and backfill, automatic start at the first payment, historical days, `Estimasi Selesai` in tab `Terbuka`, banner and `Cek Produksi` badge | BR14–BR20, BR29, BR30 | S1 |
| S3 PO Tracking and PO Delivery split | Per-item OUTSTANDING list with timeline and totals, PO Delivery list, transit days field and backfill, infinite lists | BR21–BR28 | S2 |
| S4 Notification bell | Notification store, fan-out at payment save, bell, read state | BR31, BR32 | S1 |

## Ready

Ready: 2026-12-11, user (Mikael, SA).

SA hand-off (S1), 2026-12-11: `ui.md` requirements for S1 written and DESIGN-reviewed (`dcc2a6649`).
Self-review part A passed: every BR1–BR13 has an AC; rejecting rules have negative ACs (AC5, AC6, AC9–AC12,
AC15); every `ui.md` element names its source in `api.md`. Open questions for ARC: none. Next: ARC (Mikael).
S2–S4 stay Ready; SA writes their `ui.md` requirements before each slice plan.

SA hand-off (S2–S4), 2026-12-11: `ui.md` sections S2 and S3 and `notification/ui.md` written. Self-review part A passed:
every BR14–BR32 has an AC (AC16–AC44); rejecting rules have negative ACs (AC17, AC22, AC27, AC28, AC31, AC43); every
`ui.md` element names its source in `api.md` or `notification/api.md`. Open questions for ARC: none. Next: ARC (Mikael).

## Open questions

- None open. A1–A20 apply until the user changes them; the start bundle of S2–S4 shows A14–A20.
