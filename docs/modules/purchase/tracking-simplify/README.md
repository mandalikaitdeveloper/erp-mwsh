# Purchase — PO Tracking simplify (slice PU4)

Status: implemented. Ready 2026-12-27 (user). DESIGN review APPROVED r2, PLAN review APPROVED r2; design and plan approved in the start bundle 2026-12-28 (user, mode 1). Design docs: [ui.md](ui.md), [api.md](api.md), [data.md](data.md), [flow.md](flow.md). Branch `feature/purchase-tracking-delivery`. Plan: [2026-12-28-purchase-tracking-delivery](../../../plans/2026-12-28-purchase-tracking-delivery.md).
Owner modules: backend `apps/api/src/modules/application/purchase/tracking/`, read only `apps/api/src/modules/application/qc/incoming/` and `apps/api/src/lib/purchase-coverage/`; contract `packages/shared/src/purchase/tracking/`; frontend `apps/web/src/features/purchase/tracking/`
Base path: `/api/app/purchase/tracking`
Source: user request of 2026-12-27 ("Purchase — Scope Revisi dan Pengembangan", dated 2026-12-26), items 18–23. Cited as "request §n".
Slice split: approved by the user on 2026-12-27 (PU1–PU6). This slice owns request items 18 Simplify PO Tracking, 19 ETA Revision and History, 20 Packing List replaces SJ, 21 BL Reference Number, 22 Partial Delivery, and 23 QC Incoming Integration (the Purchase monitoring side only).
Changes (after Ready): [tracking](../tracking/README.md) BR18, BR19 (a `RECEIVED` PO that is not `Selesai` stays active; history holds `Selesai` and `Dibatalkan`); [termin-tracking](../termin-tracking/README.md) BR28 (a third list tab, same infinite mode); [shipment-arrival](../shipment-arrival/README.md) BR1 (Packing List only on the shipment form), BR7 (a Packing List must stay before `Terima Fisik`), BR12 (an ETA change is also an ETA revision); [termin-tracking](../termin-tracking/README.md) BR36 (the required document is a Packing List). Design deltas: [tracking ui](../tracking/ui.md), [tracking api](../tracking/api.md), [tracking data](../tracking/data.md), [shipment-arrival ui](../shipment-arrival/ui.md), [shipment-arrival README](../shipment-arrival/README.md) (each marked `implemented`). Kept: termin-tracking BR23, BR26 (user Q3, Q4). Read only: [arrival-document](../../qc/arrival-document/README.md) BR16, [final-decision](../../qc/final-decision/README.md) BR24, BR66, [lot-release](../../qc/lot-release/README.md) BR1, BR6.

## Purpose

Purchasing monitors every ordered PO from one PO Tracking screen. The screen shows the shipping
progress, the receipt progress, and the QC result per PO in one row. It shows the delay against
the first ETA and the next action. It replaces the per-item `Produksi` list as the entry point,
and it keeps the existing shipment, receipt, QC, and PO status rules (user 2026-12-27, Q1 and Q5).

## Problem and impact

- **Problem.** PO Tracking opens on the `Produksi` tab: one row per outstanding PO Item, with
  production status only (termin-tracking BR23). Shipments are on a second menu, `PO Delivery`
  (termin-tracking BR25, BR28). QC results (GOOD, HOLD, REJECT) show only on the PO detail and in
  QC Incoming. Purchasing changes pages to answer "what is late, what is on the way, and what
  did QC accept" (request §13.1).
- **Who.** Purchasing staff (request §23: "PO Tracking", "Update ETA", "PO Delivery").
- **Outcome.** One PO-level list with seven filter cards (request §13.2), a tracking status and
  separate problem indicators per PO (request §13.4), an ETA history that keeps the first ETA
  (request §14), a Packing List on each delivery (request §15.1), a BL reference that is
  searchable (request §15.2), partial delivery quantities (request §15.4), and the QC result per
  PO without a change to QC (request §16).
- **Success signal.** From the PO Tracking list alone, Purchasing finds each overdue PO, each PO
  with goods in transit, and each PO with quantity in QC, without opening another menu. Each
  ETA change shows its old value, new value, reason, actor, and the first ETA.
- **Non-goals.** QC inspection detail (QC scope, request §16 last line). The supplier claim and
  the REJECT follow-up decision (request §16.3: "mengikuti mekanisme Supplier Claim ... yang
  berlaku"; existing `reject-followup` on the PO detail). Payment and payment status
  (PU5). PO revision after `ORDERED` and split after `ORDERED` (PU3, P05, P07). The
  Source and Priority derivation (PU1). Tracking export (tracking BR24 stays).
- **Affected modules and data.** Purchase tracking (list, detail, shipment form, change
  journal); QC Incoming (lots, decisions) and PO coverage, read only (user Q1, Q5); PO amend,
  read only (BR20, BR21). Development data: not read
  (worker session, `docs/conventions/discovery.md` §1 item 6).

## Codebase findings

CodeGraph index: `codegraph init` in this worktree (5,278 files). Each claim of the orchestrator
gap note that this README reuses was checked against the code below.

Exists:
- PO Tracking list API: one row per PO, tabs `active` (`ORDERED`, `PARTIALLY_RECEIVED`) and
  `history` (`RECEIVED`, `CANCELLED`); search on `po_number` only
  (`packages/shared/src/purchase/tracking/tracking.schema.ts:24-27`, `:140-155`;
  `apps/api/src/modules/application/purchase/tracking/tracking.service.ts:350-376`, `:365`).
- The row carries `eta_date` (earliest open shipment ETA), `ata_date`, `overdue_days`,
  `missing_eta`, `follow_up` (`OVERDUE_ARRIVAL`, `PRODUCTION_BLOCKER`), `quantity_flags`, the
  remark, and totals per unit (`tracking.schema.ts:28`, `:535-570`).
- The web screen does not use the PO-level `active` tab. `/purchase/tracking` shows the tabs
  `Produksi` (one row per outstanding PO Item, infinite) and `Riwayat` (per PO), one category at a
  time (`apps/web/src/app/(application)/purchase/tracking/index.tsx:10-34`;
  termin-tracking BR23, BR28). The production search covers PO number, SKU, and item name
  (`apps/api/src/modules/application/purchase/tracking/production-items.shared.ts:71-74`).
- A second menu `PO Delivery` (`/purchase/delivery`) lists one row per shipment, tabs
  `in_transit` and `all`, and searches `reference` and PO number
  (`apps/web/src/components/layout/sidebar.config.ts:371-386`; `tracking.schema.ts:41-44`,
  `:172-181`; `tracking.service.ts:519-522`).
- Partial delivery exists: a PO Item can be on several shipments with separate quantities
  (tracking BR2, BR28, BR31). The totals show remaining to ship = net ordered − shipped
  (`tracking.schema.ts:535-543`). Item 22 needs display work only.
- Shipment ETA = ship date + transit days. A DB CHECK keeps
  `eta_date = shipped_on + transit_days` when `transit_days` is set
  (`apps/api/prisma/schema.prisma:2630-2660`;
  `apps/api/prisma/migrations/20261211190000_tracking_days/migration.sql:30-32`). A change of the
  ship date or transit days needs a note (shipment-arrival BR12, termin-tracking BR39). There is
  no ETA date input and no stored first ETA (termin-tracking BR26, BR35).
- Every tracking write is one append-only row in `PurchaseTrackingChange` with `before`,
  `after`, `reason`, actor, and an idempotency key (`schema.prisma:2703-2728`). Targets are
  limited by a SQL CHECK (L546). Operations are limited by a SQL CHECK
  (`20261211190000_tracking_days/migration.sql:37`).
- The PO header has `expected_delivery_date` (the PO ETA). Only the PO amend changes it after
  approval, with a reason and a version bump (`packages/shared/src/purchase/po/po.schema.ts:122`;
  `apps/api/src/modules/application/purchase/po/amend/amend.service.ts:474-476`). The PO print shows
  it as "Expected Shipping Date" (`apps/web/src/features/purchase/po/components/po-print.ts:113`, `:190`).
  The `APPROVED` change row stores no ETA; an `AMENDED` row stores the ETA before and after
  (`apps/api/src/modules/application/purchase/po/approval/approval.service.ts:94`;
  `amend.service.ts:634`, `:658`). So the ETA at `ORDERED` of an existing PO is the `before` value of
  its first `AMENDED` row that changed the ETA, else the current value. [Likely]
- Shipment documents: 1–5 files of type Surat Jalan or Packing List, plus optional SJ number and
  SJ date (shipment-arrival BR1). Every shipment save needs at least one document and a
  destination (termin-tracking BR36). The form labels the reference "Referensi", max 100
  characters (`apps/web/src/features/purchase/tracking/components/tracking-shipment-form-body.tsx:341`;
  `schema.prisma:2635`).
- `Terima Fisik` requires an active Packing List file AND an SJ file, SJ number, and SJ date
  (`apps/api/src/modules/application/qc/incoming/incoming.receive.service.ts:290-297`; a DB
  function written in
  `apps/api/prisma/migrations/20261221090800_qc_receive_packing_list/migration.sql:7-70` and renamed
  `qc_arrival_delivery_note_document_check` in
  `apps/api/prisma/migrations/20261221100200_qc_delivery_note_names/migration.sql:48`). The
  user decided this on 2026-12-17 and confirmed the SJ file on 2026-12-23 (final-decision BR24,
  BR66).
- PO status comes from supplier coverage: every line open = 0 → `RECEIVED`; some receipt and
  open > 0 → `PARTIALLY_RECEIVED` (`apps/api/src/lib/purchase-coverage/coverage.utils.ts:41-48`).
  Quality decisions never change coverage (`coverage.utils.ts:3-7`). Shipment incomings are
  `DIRECT`, so `Terima Fisik` lowers the open quantity at once
  (`apps/api/src/modules/application/qc/incoming/internal/incoming-arrival.shared.ts:386-387`;
  arrival-document BR16, a user decision, Q7). So a PO can be `RECEIVED` while lots still wait
  for a QC decision. The orchestrator note is correct.
- A REJECT creates a `PENDING` follow-up. `REPLACE` lowers coverage by the reject quantity, so
  the open quantity rises and the PO returns to `PARTIALLY_RECEIVED`; `CLOSE_SHORT` keeps it
  (`apps/api/src/modules/application/purchase/po/reject-followup/reject-followup.service.ts:35-38`;
  receipt-flow BR6). The decision needs the PO category `order` key (`reject-followup.service.ts:50`).
- Lot quantities: `received_qty`, `accepted_qty`, `good_qty`, `hold_qty`, `reject_qty`, and
  `quality_status` (`HOLD`, `RELEASE`, `REJECT`, or none) (`schema.prisma:3880-3884`, `:3555-3559`).
  `Terima Fisik` sets `hold_qty = received_qty` (`incoming.receive.service.ts:416`), so
  `hold_qty` holds both undecided stock and HOLD-decided stock. The product vocabulary names the
  undecided quantity "Belum diputuskan", not HOLD (`docs/product-context.md:80`).
- The coverage reader already returns per PO Item: `shipped_qty`, `supplier_received_qty`,
  `open_qty`, `hold_qty`, `in_qc_qty` (good + hold + reject), and `active_incoming_qty`
  (`apps/api/src/lib/purchase-coverage/coverage.ts:157-170`, `:211-240`).
- Draft PO priority: `POWorkOrderAllocation.work_order_priority` per allocation
  (`schema.prisma:2493-2496`). PU1 designs the PO-level Priority / Non-Priority / Mixed badge.
- Access: `purchase:tracking:read` and `purchase:tracking:write`, each with a PO category read
  key that sets the scope (`packages/shared/src/rbac/permissions.ts:193-195`; tracking BR6, BR11).

Affected (blast radius of a PO status rule change; user Q1 keeps the rule, so none of these change; kept as evidence;
`codegraph callers loadPurchaseOrderCoverageStatus`, `derivePurchaseOrderStatusFromCoverage`):
- Writers: QC receive (`incoming.receive.service.ts:206`), QC lock helper
  (`qc/incoming/internal/incoming-lock.shared.ts:87`), reject follow-up
  (`purchase/internal/reject-followup.shared.ts:46`), PO order, amend, and cancel
  (`purchase/internal/purchase-order.shared.ts:209-238`).
- Readers of `RECEIVED`: forecast Open PO (`forecast/rm/internal/rm-open-po.shared.ts:12`, `:120`,
  `:294`; `forecast/rm/rm-forecast.service.ts:628`), new arrivals (`incoming-arrival.shared.ts:63-74`),
  tracking correction mode (`purchase/tracking/tracking.shared.ts:43-49`;
  `tracking.service.ts:768-812`), payment (termin-tracking BR11), PO amend
  (`purchase-order.shared.ts:27-31`), Recommendation revise (recommendation-approval BR15 reads the
  open quantity), and the PO list tabs.

Not found:
- A PO-level tracking status (Ordered … Completed) or a status bucket count.
- A first ("initial") ETA field, an ETA history view, or an ETA date input.
- A BL field; the BL reference is not searchable on the PO Tracking list.
- GOOD, HOLD, REJECT, or "Belum diputuskan" quantities in a tracking response.
- An "Upcoming ETA", "Missing PL", "Pending QC", "Delivery Issue", or "On Schedule" indicator.

Practice:
- Practice: buyers keep the requested date apart from the supplier's confirmed date, and a
  supplier change of the date is a separate record (Microsoft Learn, "Calculate requested ship
  dates for purchase orders", https://learn.microsoft.com/en-us/dynamics365/supply-chain/master-planning/supplier-requested-confirmed-dates;
  Microsoft Learn, "Purchase order changes after confirmation", https://learn.microsoft.com/en-us/dynamics365/supply-chain/procurement/purchase-order-changes-after-confirmation).
- Practice: confirmation control compares the confirmed date with the desired date and flags a
  postponement (SAP Help, "Confirmation control", https://help.sap.com/saphelp_crm70/helpdata/en/47/4c7e8ee7c56d18e10000000a421138/content.htm).
- Practice: on-time delivery measured against the supplier's revised promise looks better than
  against the first date; a buyer-requested change resets the baseline, a supplier delay does not
  (Altium, "How to improve an EMS supplier's on-time delivery", https://resources.altium.com/p/how-improve-ems-suppliers-time-delivery;
  Cardiff University, "The operational and supply chain implications of errors in OTIF
  calculations", https://orca.cardiff.ac.uk/id/eprint/147303/1/LRN%202021%20Final%20Paper.pdf).
  [Likely] — read from search summaries.
- Practice: the supplier's advance shipping notice and packing list come before the goods and
  list the PO, item, and quantity per package; the receiver matches the goods against them
  (Wikipedia, "Advance ship notice", https://en.wikipedia.org/wiki/Advance_ship_notice;
  The Access Group, "Advanced Shipping Notice", https://www.theaccessgroup.com/en-au/products/mintsoft/glossary/advanced-shipping-notice/).
- Practice: the delivery note records what was handed over at receipt and the receiver signs it;
  it is a receipt document, not a pre-arrival document (Wafeq, "What is a delivery note",
  https://www.wafeq.com/en-sa/learn-accounting/accounting-principles-and-concepts/what-is-a-delivery-note).
- Practice: the BL number identifies the shipment at the carrier and is the search key on carrier
  tracking portals (Wikipedia, "Bill of lading", https://en.wikipedia.org/wiki/Bill_of_lading;
  Maersk, "Tracking", https://maersk.com/tracking).
- Practice: goods receipt posts to quality inspection stock; the usage decision moves it to
  unrestricted or blocked stock; inspection stock is not usable stock (SAP Help, "QM in
  Procurement and Inventory Management", https://help.sap.com/saphelp_46c/helpdata/EN/db/8526e8dd3f11d3b28b0050da4ceab0/content.htm;
  SAP Help, "Making the Usage Decision", https://help.sap.com/saphelp_46c/helpdata/en/e9/78a937776eca61e10000009b38f8cf/content.htm).
- Practice: a PO item counts as delivered when the full quantity arrived or the buyer sets
  "delivery completed"; quality results do not set it (SAP Help, "Delivery Completed indicator",
  https://help.sap.com/doc/saphelp_afs65/6.5/en-US/7d/e3c744d4d011d3bc0d00a0c92f0691/content.htm;
  SAP Blogs, "Delivery complete indicator of PO and goods receipt", https://blogs.sap.com/2009/12/31/delivery-complete-indicator-of-po-and-goods-receipt/).
- Practice: a PO item can have several dated deliveries with separate quantities (Microsoft Learn,
  "Create purchase order delivery schedule", https://learn.microsoft.com/en-us/dynamics365/supply-chain/procurement/tasks/create-purchase-order-delivery-schedule;
  SAP Help, "Order Confirmation", https://help.sap.com/docs/sisgw/sap-ariba-cloud-integration-gateway-overview-guide/order-confirmation).
- Practice: a count tile in a workspace opens the list filtered to the counted records (SAP Fiori,
  "Analytical List Page", https://www.sap.com/design-system/fiori-design-web/v1-96/page-types/floorplans/analytical-list-page/usage;
  Stoneridge Software, "Making Dynamics 365 workspaces work for you with count tiles",
  https://stoneridgesoftware.com/making-dynamics-365-workspaces-work-for-you-with-count-tiles-and-tabbed-lists/).
- Practice: check authorization on each request and match it to the record scope (OWASP,
  "Authorization Cheat Sheet", https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html).

Recommendation (confirmed by the user on 2026-12-27, Q1–Q8 option 1):
- Add a derived, read-only tracking status and indicators on the existing PO list. Keep the PO
  status rule (Q1).
- Read QC quantities from the lots and the reject follow-ups. Write nothing in QC.
- Keep the first ETA and show the ETA history from the existing change journal (Q4).
- Apply "PL replaces SJ" to the shipment form only; keep `Terima Fisik` unchanged (Q5).

### Weak points of the request (step 3)

1. Request §16.3 "PO tidak otomatis selesai" conflicts with arrival-document BR16 (user Q7):
   `Terima Fisik` makes a fully received PO `RECEIVED`. A status rule change touches four
   writers and seven readers (Affected above). A derived tracking status gives the same outcome without them (Q1).
2. "PL menggantikan SJ" conflicts with final-decision BR24 and BR66 (user 2026-12-17,
   2026-12-23) if it reaches `Terima Fisik`. A DB trigger enforces that rule. Request §15.1 names
   only the PO Delivery form (Q5, P08).
3. "Edit ETA" (request §14.1) conflicts with termin-tracking BR26 and BR35 (user 2026-12-12: ETA
   from transit days, no calendar) and with the DB CHECK on `eta_date` (Q4).
4. The status list has both `Ordered` and `Waiting Shipment` with no fact that separates them.
   A PO with several shipments can be "In Transit" and "Partially Received" at the same time
   (Q2).
5. Request §20.1 lists one menu "PO Tracking". The ERP has two: PO Tracking and PO Delivery
   (termin-tracking BR28) (Q3).
6. "Delivery Issue" and "Missing Document" have no definition in the request (Q7, BR6).
7. Item 22 Partial Delivery already exists (tracking BR2, BR28, BR31). A cheaper path is to show
   the outstanding quantities on the list, with no new write.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Purchasing | Read the PO Tracking list, cards, detail, ETA history | `purchase:tracking:read` + PO category read | PO categories the actor reads | existing keys |
| Purchasing | Revise an ETA, save a delivery with Packing List and BL reference | `purchase:tracking:read` + `purchase:tracking:write` (+ `qc:incoming:create` and the PO category `receive` key for a save with documents, shipment-arrival BR4) | same | existing keys |
| Purchasing | Decide a REJECT follow-up (link from the tracking detail only) | PO category `order` key (`reject-followup.service.ts:50`) | same | existing, out of scope |
| Warehouse | `Terima Fisik` (unchanged, user Q5) | `qc:incoming:receive` + PO category `receive` | same | existing |

No new permission key is proposed. A system position passes every permission check. Do not use
it to show a 403 or a hidden control.

## Scope

In scope:
- PO-level tracking list with the request §13.3 columns, seven filter cards, a derived tracking
  status, and separate indicators.
- ETA revision with a required reason, the first ETA kept, the latest ETA used for monitoring,
  and an ETA history per PO and per shipment.
- Packing List on the delivery (shipment) form; BL reference on the existing reference field;
  BL search on PO Tracking.
- Partial delivery quantities on the list and the detail: ordered, shipped, in transit,
  received, outstanding.
- QC monitoring per PO and per PO Item: Belum diputuskan (Pending QC), HOLD, GOOD, REJECT, and the
  three outstanding quantities of request §16.3.

Out of scope:
- QC inspection, decisions, and `Terima Fisik` rules (QC scope; user Q5 keeps `Terima Fisik`).
- Supplier claim and the REJECT follow-up decision (request §16.3; existing mechanism).
- Payment (PU5); Source and Priority derivation (PU1); PO revision and split after `ORDERED` (PU3).
- Shipment cancel or delete (shipment-arrival BR11 stays).
- Tracking export (tracking BR24 stays).

## Business rules

Rows follow the answers of round 1 (Q1–Q8) and round 2 (R1, R2), all option 1, user 2026-12-27.
"Existing" marks a rule that already holds in the code and is restated for QA.

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | The first tab of PO Tracking lists one row per PO in the actor's PO category scope with tracking status `Ordered`, `Menunggu Pengiriman`, `Dalam Perjalanan`, `Diterima Sebagian`, or `Diterima Seluruhnya`. A `Diterima Seluruhnya` PO stays on this list. `Selesai` and `Dibatalkan` POs show in `Riwayat`. | user 2026-12-27 (Q1, Q2, Q3); request §13.1, §13.4; tracking BR6, BR18; Practice SAP delivery completed, Microsoft delivery schedule | service, contract | agreed |
| BR2 | Each PO has exactly one tracking status, derived on read, first match wins: `Dibatalkan` (PO `CANCELLED`) → `Selesai` (BR3) → `Diterima Seluruhnya` (PO `RECEIVED`) → `Diterima Sebagian` (a receipt exists and Open > 0) → `Dalam Perjalanan` (a shipped shipment without `Terima Fisik`, no receipt yet) → `Menunggu Pengiriman` (a finished production quantity, `Siap kirim`, that is not shipped) → `Ordered` (no finished production and no shipment). A shipment on the way of a `Diterima Sebagian` PO shows in Delivery Progress. The server derives the status; no client value sets it. | user 2026-12-27 (Q2); request §13.4 ("Status transaksi dan indikator kendala ditampilkan secara terpisah"); termin-tracking BR37 (a shipment carries only finished production); Practice SAP delivery completed, SAP order confirmation | service | agreed |
| BR3 | `Selesai` = PO `RECEIVED`, and no lot of the PO has a "Belum diputuskan" or HOLD quantity above 0, and no REJECT follow-up of the PO is `PENDING`. The PO status rule (`RECEIVED` when Open = 0) does not change. | user 2026-12-27 (Q1); request §16.3; arrival-document BR16; product-context "HOLD (lot)"; Practice SAP QM inspection stock, SAP usage decision | service (read) | agreed |
| BR4 | The first tab shows seven cards: Total PO Terbuka (status `Ordered` to `Diterima Seluruhnya`), Menunggu Pengiriman, Dalam Perjalanan, ETA Mendekati, Terlambat, Diterima Sebagian, and Selesai. Status cards count by BR2; ETA Mendekati and Terlambat count by indicator (BR6), so a PO can count in one status card and one indicator card. A card click filters the list to its rows; the Selesai card opens `Riwayat` filtered to `Selesai`. Counts use the same scope and snapshot as the rows. The Selesai card counts every `Selesai` PO in the scope, with no period, the same set as `Riwayat` filtered to `Selesai`. The card wording is final in `ui.md` (DS-W). | user 2026-12-27 (Q2, Q3, R2); request §13.2; tracking BR6 (scope before counts), BR19, BR25; Practice SAP Fiori ALP, Stoneridge count tiles | service, UI | agreed |
| BR5 | The list row shows PO number, supplier, Source, Priority, Order Date (PO date), latest ETA (**Change by [shipment-eta-list](../shipment-eta-list/README.md) BR1**: the list column becomes `ETA 1`–`ETA 3`; the latest ETA stays in the response and drives the indicators and the sort; implemented), Total Item, and per unit: ordered, shipped, received, outstanding; Delivery Progress; tracking status; indicators; and the next action. Quantities of different units show per unit (tracking BR8). Source and Priority come from the PU1 derivation. | request §13.3; tracking BR8, termin-tracking BR23 (PO date); PU1 | service, UI | draft (PU1) |
| BR6 | Indicators per PO, shown apart from the status: `Overdue` / "Terlambat" (the latest ETA of BR23 is before today, Asia/Jakarta; so it also shows when the PO ETA has passed while an unshipped quantity remains; shipment-arrival BR17); `Upcoming ETA` / "ETA Mendekati" (0 ≤ latest ETA − today ≤ 7 days; the 7-day window of termin-tracking BR21); `Missing PL` (a shipment before `Terima Fisik` without an active Packing List file); `Pending QC` ("Belum diputuskan" above 0); `Delivery Issue` (a PO Item with the count flag `SHORTAGE` or `SURPLUS_OVER_TOLERANCE`, or a `PENDING` REJECT follow-up); `On Schedule` (a latest ETA exists and neither Overdue nor Upcoming ETA holds). "Missing Document" of request §13.4 is `Missing PL`. The label wording is final in `ui.md` (DS-W). | user 2026-12-27 (Q7, R1); request §13.4, §21.1 (Overdue, Missing PL, Pending QC); shipment-arrival BR17; termin-tracking BR21; lot-inspection BR31 (`quantity_flags`); receipt-flow BR6; Practice Altium OTD, Access Group ASN | service | agreed |
| BR7 | The first ETA of a PO is the PO ETA (`expected_delivery_date`) at `ORDERED`. It never changes after `ORDERED`. Each later change of the PO ETA or of a shipment ETA is a revision. The latest ETA (BR23) drives Overdue and Upcoming ETA. The detail also shows the delay against the first ETA. | user 2026-12-27 (Q4); request §14.3; Practice Microsoft change after confirmation, Altium OTD, Cardiff OTIF | service, DB | agreed |
| BR8 | Each ETA revision needs a reason (1–500 characters) and records the old ETA, the new ETA (**Change by [shipment-eta-list](../shipment-eta-list/README.md) BR7**: `Ubah ETA` takes the PO ETA as days from the PO date; implemented), the reason, the actor, the time, and the shipment when it is a shipment ETA. A shipment ETA stays ship date + transit days (termin-tracking BR26); a change of either needs the shipment note (shipment-arrival BR12), and that note is the revision reason. The history lists the first ETA and each revision of the PO and its shipments in time order, as request §14.2. A first set of an empty ETA needs no reason (shipment-arrival A1). | user 2026-12-27 (Q4); request §14.1, §14.2, §22 ("ETA Revision"); shipment-arrival BR12; termin-tracking BR26; Practice Microsoft change after confirmation, SAP confirmation control | contract, service | agreed |
| BR9 | After `Terima Fisik` the ETA of that shipment is locked (shipment-arrival BR6, A4). | shipment-arrival BR6; S13 | service | existing |
| BR10 | A delivery (shipment) save carries at least one active Packing List file, for every PO category (Import, Lokal, Fragrance). The shipment form no longer offers the Surat Jalan type, SJ number, or SJ date. `Terima Fisik` keeps requiring the SJ number, SJ date, SJ file, and a Packing List (final-decision BR24, BR66 unchanged). | user 2026-12-27 (Q5, P08); request §15.1, §15.3; Practice ASN and packing list before arrival, delivery note at receipt | contract, service, form | agreed |
| BR11 | A shipment saved before the release with SJ files only keeps them, and an SJ number and date already stored stay prefilled at `Terima Fisik` (shipment-arrival BR14). Until `Terima Fisik` it shows `Missing PL`, and its next edit must add a Packing List file. A delete that leaves a shipment before `Terima Fisik` without an active Packing List is refused (shipment-arrival BR7 with Packing List in place of "SJ or Packing List"). After `Terima Fisik` its documents stay locked (shipment-arrival BR6). | user 2026-12-27 (Q5); default from termin-tracking BR36 (legacy shipment gets a document at next edit) and shipment-arrival BR7, BR14 | service | agreed (default) |
| BR12 | The Packing List files of a delivery can be previewed and downloaded from the PO Delivery detail (`/purchase/delivery/$poSlug`). A replace or delete keeps the old file in the change history. | request §15.1; shipment-arrival BR7; file checks of arrival-document BR1; user 2026-12-27 (RO1: location after the 2026-12-13 page split) | service, UI | agreed |
| BR13 | The shipment reference field is the BL number field "No. Referensi / BL", one optional value per shipment for every PO category, entered once (max 100 characters, `schema.prisma:2635`). The PO Tracking list and detail and PO Delivery show it. The search of the PO Tracking first tab and of PO Delivery matches it (PO Delivery already does). | user 2026-12-27 (Q6); request §15.2; `tracking.service.ts:519-522`; Practice Wikipedia BL, Maersk tracking | contract, service, UI | agreed |
| BR14 | Per PO Item and per PO (per unit): Belum dikirim = max(net ordered − shipped, 0); Dalam perjalanan = sum of shipped shipments without `Terima Fisik`; Diterima = supplier received (coverage); Outstanding = coverage open quantity. | request §15.4, §16.2, §16.3; tracking BR28; coverage `coverage.ts:211-240`; Practice Microsoft delivery schedule, SAP order confirmation | service | agreed (request, existing rules) |
| BR15 | QC monitoring per PO Item and per PO (per unit): Belum diputuskan (Pending QC) = `hold_qty` of lots with no quality status; HOLD = `hold_qty` of lots with status HOLD; GOOD = `good_qty`; REJECT = `reject_qty`. HOLD, REJECT, and Belum diputuskan never count as GOOD. Belum terpenuhi baik = max(net ordered − GOOD, 0). | request §16.1, §16.3; product-context "HOLD (lot)" ("Belum diputuskan"); lot-release BR6; Practice SAP QM inspection stock, SAP usage decision | service | agreed (request, existing rules) |
| BR16 | PU4 writes nothing in QC Incoming, lots, decisions, or coverage. It reads them in the same snapshot as the tracking row. | user 2026-12-27 (Q1, Q5); request §16 ("Detail proses pemeriksaan tetap menjadi scope QC Incoming"); SOP H06 | service | agreed |
| BR17 | A PENDING REJECT follow-up shows on the tracking detail with a link to the PO detail, where Purchasing decides it (existing rule, `order` key). | request §16.3; receipt-flow BR6 | UI | agreed (request, existing rules) |
| BR18 | Every tracking write of this slice (ETA revision, delivery create, Packing List upload, BL reference change) records the actor, time, activity type, before, after, reason, and the document reference. | request §22; `PurchaseTrackingChange` (`schema.prisma:2703-2728`); tracking BR21 | service | existing journal; new targets need the SQL CHECK change (L546) |
| BR19 | A PO ordered after the release stores its first ETA at `ORDERED`. For a PO ordered before the release, the first ETA is the `before` ETA of its first `AMENDED` row that changed the ETA, else the current PO ETA. A PO without an ETA at `ORDERED` takes the first ETA that Purchasing sets; that set needs no reason (BR8). | user 2026-12-27 (Q4 "frozen"); finding `approval.service.ts:94`, `amend.service.ts:634`; production DB rule (no data rewrite) | service, migration | agreed (default) |
| BR20 | A PO ETA revision in PO Tracking never changes `expected_delivery_date` or the printed PO ("Expected Shipping Date"). The PO amend stays the only writer of that column. **Change by PU3** ([transaction-control, Rule changes](../transaction-control/README.md#rule-changes-of-other-modules)): the PO ETA changes only when a revision applies, immediately or after the Approver PO approves it; implemented. | S13 (issued document); L216 (one writer per field); finding `po-print.ts:190`, `amend.service.ts:474-476`; user 2026-12-27 (Q4: the first ETA is frozen) | service | agreed (default) |
| BR21 | A PO amend that changes `expected_delivery_date` shows in the ETA history as a revision with the amend reason, and becomes the latest PO ETA. It does not change the first ETA. **Change by PU3**: an ETA change applies at once as the next revision (`Rev n`); a revision that waits for approval changes the ETA only at its approve; implemented. | user 2026-12-27 (Q4: "history shows all"); request §11.3 (PU3 revision keeps versions) | service (read) | agreed (default) |
| BR22 | Purchasing with `purchase:tracking:write` revises the PO ETA, with a reason (BR8), only on a PO with status `ORDERED` or `PARTIALLY_RECEIVED` while its "Belum dikirim" quantity (BR14) is above 0. A revision on a cancelled PO is refused with 409 (tracking BR23). A revision on a PO with "Belum dikirim" = 0 is refused with 409. | user 2026-12-27 (Q4, R1; R1 supersedes the "before a shipment exists" limit of Q4: the PO ETA stays revisable while "Belum dikirim" > 0, also after a partial shipment); tracking BR11, BR23 | service | agreed |
| BR23 | The latest ETA of a PO is the earliest of: the ETAs of its open shipments (shipment-arrival BR18), and the latest PO ETA (first ETA or its last revision) while "Belum dikirim" is above 0. Before the first shipment it is the latest PO ETA. When every quantity is shipped, the PO ETA no longer counts. | user 2026-12-27 (Q4, R1); shipment-arrival BR18; request §15.4 | service | agreed |
| BR24 | PO Tracking (`/purchase/tracking`) has three tabs in this order: the per-PO list with the cards (BR1, BR4), `Produksi` (termin-tracking BR23), and `Riwayat`. The menu PO Delivery stays. The per-PO list uses infinite loading on scroll, as `Produksi` and PO Delivery (termin-tracking BR28). It shows one PO category at a time, as the present tabs (`index.tsx:14-17`). | user 2026-12-27 (Q3, Q8); termin-tracking BR28; `apps/web/src/app/(application)/purchase/tracking/index.tsx:14-17` | UI, route | agreed |

## Acceptance criteria

Example data. PO-A: PO Import, `ORDERED`, PO date 2027-01-02, one PO Item "Botol 30 ml" 10,000
pcs. Purchasing user P has `purchase:tracking:read`, `purchase:tracking:write`, `qc:incoming:create`,
and the Import read and `receive` keys. Today is the date in each row (Asia/Jakarta).

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR14 | Given PO-A with shipments S1 4,000, S2 3,000, S3 2,000 (all shipped, none received), when P opens the list, then the row shows ordered 10,000, shipped 9,000, Belum dikirim 1,000, Dalam perjalanan 9,000, received 0, outstanding 10,000 | `/purchase/tracking` tab `PO Terbuka` (quantity columns, `Progres Pengiriman`) | route test + QA black box |
| AC2 | BR14, BR15 | Given PO-A with shipped 8,000 (S1 7,000 received, S2 1,000 open), and the lots of S1 at GOOD 6,000, HOLD 500, REJECT 500, Belum diputuskan 0, when P opens the detail, then it shows Belum dikirim 2,000, Dalam perjalanan 1,000, Diterima 7,000, GOOD 6,000, HOLD 500, REJECT 500, Outstanding 3,000, Belum terpenuhi baik 4,000 | `/purchase/tracking/$poSlug` section `Pengiriman dan QC` | route test + QA black box |
| AC3 | BR15 | Given S1 of AC2 just received (7,000) with no decision yet, when P opens the detail, then Belum diputuskan 7,000, HOLD 0, GOOD 0, and the row shows `Pending QC` | `/purchase/tracking/$poSlug` section `Pengiriman dan QC`; `/purchase/tracking` tab `PO Terbuka` (`Menunggu QC`) | route test |
| AC4 | BR2, BR3 | Given PO-A fully received (open 0) with Belum diputuskan 200 on one lot, when P opens the first tab, then the row shows `Diterima Seluruhnya`, stays on the first tab, and is not counted in the Selesai card | `/purchase/tracking` tab `PO Terbuka` (`Status Tracking`, cards) | route test + QA black box |
| AC5 | BR3 | Given AC4 after QC decides the 200 as GOOD and no REJECT follow-up is PENDING, when P opens PO Tracking, then PO-A shows `Selesai`, leaves the first tab, and is in `Riwayat` | `/purchase/tracking` tab `Riwayat` (`Status Tracking`) | route test |
| AC6 | BR3 | Given PO-A fully received with REJECT 500 and a PENDING follow-up, when P opens the first tab, then PO-A shows `Diterima Seluruhnya` (not `Selesai`); after "minta pengganti" the PO status is `PARTIALLY_RECEIVED` and the row shows `Diterima Sebagian` with outstanding 500 | `/purchase/tracking` tab `PO Terbuka` | route test |
| AC7 | BR2 | Given PO-A with S1 5,000 received and S2 3,000 open, when P opens the first tab, then the status is `Diterima Sebagian` (one status only) and Delivery Progress shows the 3,000 in transit | `/purchase/tracking` tab `PO Terbuka` (`Status Tracking`, `Progres Pengiriman`) | route test |
| AC8 | BR4 | Given four POs in scope — X `Dalam Perjalanan` with ETA tomorrow, Y `Diterima Sebagian` overdue 2 days, Z `Ordered` without ETA, and W `Selesai` since 2026-03-10 — when P opens the first tab, then Total PO Terbuka 3, Dalam Perjalanan 1, Diterima Sebagian 1, ETA Mendekati 1, Terlambat 1, Menunggu Pengiriman 0, Selesai 1 (no period); a click on Terlambat lists only Y; a click on Selesai opens `Riwayat` filtered to `Selesai` and lists only W | `/purchase/tracking` tab `PO Terbuka` (cards), tab `Riwayat` | route test + UI test |
| AC9 | BR4, BR1 | Given a user with tracking read and the Local read key only, and PO-A is Import, when the user opens the list, then PO-A is not in any row or card count; a direct request for PO-A answers 404 | `/purchase/tracking` tab `PO Terbuka` (rows, cards); `/purchase/tracking/$poSlug` (404) | route test |
| AC10 | BR6, BR23 | Given latest ETA 2027-01-15 and no arrival, when the list opens on 2027-01-08, then `Upcoming ETA` shows; on 2027-01-07 `On Schedule` shows; on 2027-01-16 `Overdue` shows with 1 day. Given PO-A with PO ETA 2027-01-15, shipment S1 9,000 open with ETA 2027-01-20, and "Belum dikirim" 1,000, when the list opens on 2027-01-16, then the latest ETA is 2027-01-15 and `Overdue` shows with 1 day | `/purchase/tracking` tab `PO Terbuka` (`ETA Terbaru`, `Indikator`) | service test |
| AC11 | BR7, BR8, BR22 | Given PO-A without a shipment and first ETA 2027-01-10 (PO ETA at `ORDERED`), when P revises the PO ETA to 2027-01-15 with reason "Kendala produksi" and then to 2027-01-18 with reason "Keterlambatan pengiriman", then the history shows Initial 2027-01-10, Revision 1 2027-01-15, Revision 2 2027-01-18 with the reasons, the actor, and the time | `/purchase/tracking/$poSlug` section `ETA` (`Ubah ETA` side panel, `Riwayat ETA`) | route test + QA black box |
| AC12 | BR7, BR23 | Given AC11, still without a shipment, when the list opens on 2027-01-20, then the row shows Overdue 2 days (against 2027-01-18) and the detail shows the latest ETA 8 days later than the first ETA (`Selisih dari ETA Awal` "8 hari lebih lambat": latest 2027-01-18 minus first 2027-01-10). Given then S1 9,000 shipped with ETA 2027-01-25 ("Belum dikirim" 1,000), on 2027-01-20 the row still shows Overdue 2 days (latest ETA 2027-01-18). Given then S2 1,000 shipped with ETA 2027-01-27 ("Belum dikirim" 0), on 2027-01-20 the latest ETA is 2027-01-25, `Overdue` is gone, and `Upcoming ETA` shows | `/purchase/tracking` tab `PO Terbuka`; `/purchase/tracking/$poSlug` section `ETA` (`Selisih dari ETA Awal`) | service test |
| AC13 | BR8 | Given an ETA of 2027-01-10, when P changes it to 2027-01-15 without a reason, then the save is refused with 422 at the reason field and the ETA stays 2027-01-10 | `Ubah ETA` side panel on `/purchase/tracking/$poSlug` | route test |
| AC14 | BR9 | Given a shipment received at `Terima Fisik`, when P changes its ETA, then the save is refused with 409 and the ETA stays | shipment sheet on `/purchase/delivery/$poSlug` | route test |
| AC15 | BR10 | Given PO-A, when P saves a new delivery with one Packing List PDF, then it is saved and QC sees one incoming with that file | shipment sheet on `/purchase/delivery/$poSlug` | route test + QA black box |
| AC16 | BR10 | Given PO-A, when P saves a new delivery with a Surat Jalan file only, then the save is refused with 422 at `documents` and nothing is stored | shipment sheet on `/purchase/delivery/$poSlug` | route test |
| AC17 | BR10 | Given a delivery with a Packing List only, when the warehouse opens `Terima Fisik`, then the SJ number, SJ date, and SJ file are still required (final-decision BR24, BR66) | `/qc/incoming/$slug` `Terima Fisik` dialog (unchanged) | UI test + QA black box |
| AC18 | BR11 | Given a shipment saved before the release with one SJ file and no `Terima Fisik`, when P opens the list, then the row shows `Missing PL`; when P edits its reference without adding a Packing List, then the save is refused with 422 at `documents` | `/purchase/tracking` tab `PO Terbuka` (`PL Belum Ada`); shipment sheet on `/purchase/delivery/$poSlug` | route test |
| AC19 | BR13 | Given S1 with reference "BL-2027-0001", when P searches "BL-2027-0001" on the PO Tracking list, then PO-A is the only row | `/purchase/tracking` tab `PO Terbuka` (search) | route test + QA black box |
| AC20 | BR13, BR18 | Given AC19, when P changes the reference to "BL-2027-0002", then the history shows the old and the new value with the actor | shipment sheet on `/purchase/delivery/$poSlug`; `/purchase/tracking/$poSlug` section `Riwayat Perubahan` | route test |
| AC21 | BR16 | Given AC2, when P opens the list and the detail, then no QC lot, decision, follow-up, or coverage row changes (row counts and versions equal before and after) | `-` (no screen: reads of `GET /` and `GET /:poSlug`) | route test |
| AC22 | BR6 | Given PO-A with S1 received 7,000 and counted 6,950 (count flag `SHORTAGE`), when P opens the first tab, then the row shows `Delivery Issue` | `/purchase/tracking` tab `PO Terbuka` (`Masalah Pengiriman`) | route test + QA black box |
| AC23 | BR6 | Given PO-A with no count flag and one `PENDING` REJECT follow-up of 500, when P opens the first tab, then the row shows `Delivery Issue`; after "tutup kurang" and no count flag, the indicator is gone | `/purchase/tracking` tab `PO Terbuka` (`Masalah Pengiriman`) | route test |
| AC24 | BR8 | Given shipment S2 with ship date 2027-01-05 and transit days 10 (ETA 2027-01-15), when P changes the transit days to 14 with note "Kapal transit ulang", then the ETA is 2027-01-19 and the ETA history shows a revision for S2: 2027-01-15 → 2027-01-19, "Kapal transit ulang", the actor, and the time | shipment sheet on `/purchase/delivery/$poSlug`; `/purchase/tracking/$poSlug` section `ETA` (`Riwayat ETA`) | route test + QA black box |
| AC25 | BR20 | Given AC11 (PO ETA revised to 2027-01-18), when P opens the PO detail and prints the PO, then `expected_delivery_date` and "Expected Shipping Date" still show 2027-01-10 | `/purchase/po/$slug` and the PO print (unchanged screens) | route test + QA black box |
| AC26 | BR21 | Given first ETA 2027-01-10 and no tracking revision, when an amend changes the PO ETA to 2027-01-12 with reason "Supplier minta mundur", then the ETA history shows Initial 2027-01-10 and a revision 2027-01-12 with "Supplier minta mundur", and the latest ETA is 2027-01-12 | `/purchase/tracking/$poSlug` section `ETA` (`Riwayat ETA`) | route test |
| AC27 | BR22 | Given PO-A cancelled, when P revises its PO ETA, then the request answers 409 and nothing is stored; given PO-A with one shipment of the full 10,000 ("Belum dikirim" 0), the same request answers 409; given PO-A with one shipment of 9,000 ("Belum dikirim" 1,000), a revision to 2027-01-22 with reason "Sisa menunggu produksi" is saved and the history shows it | `Ubah ETA` side panel on `/purchase/tracking/$poSlug` (hidden when not revisable) | route test |
| AC28 | BR19 | Given a PO ordered before the release with ETA 2027-01-08 and one `AMENDED` row that moved it to 2027-01-12, when P opens its ETA history, then the first ETA is 2027-01-08; given a PO without such a row and ETA 2027-01-20, the first ETA is 2027-01-20 | `/purchase/tracking/$poSlug` section `ETA` (`ETA Awal`, `Riwayat ETA`) | migration or service test |
| AC29 | BR2 | Given PO-A without a shipment and a finished production batch of 4,000, when P opens the first tab, then the status is `Menunggu Pengiriman`; without a finished batch it is `Ordered` | `/purchase/tracking` tab `PO Terbuka` (`Status Tracking`) | route test |
| AC30 | BR24 | Given 60 active POs in the Import category, when P opens `/purchase/tracking`, then the tabs are, in order, the per-PO list, `Produksi`, and `Riwayat`; the list shows the first page and loads the next page on scroll without a click; the menu PO Delivery is still in the sidebar | `/purchase/tracking` (tabs, infinite list); sidebar | UI test + QA black box |
| AC31 | BR13 | Given S1 with reference "BL-2027-0001", when P searches "BL-2027-0001" in PO Delivery, then the S1 row is the only row and shows the reference in the column "No. Referensi / BL" | `/purchase/delivery` | route test + UI test |
| AC32 | BR10 | Given a Lokal PO, when P saves a delivery with a Surat Jalan file only, then the save is refused with 422 at `documents` (the rule holds for every category) | shipment sheet on `/purchase/delivery/$poSlug` | route test |
| AC33 | BR12 | Given S1 with one Packing List PDF, when P opens `/purchase/delivery/$poSlug`, then the S1 card lists the file with `Lihat` and `Unduh`, and both open the stored file | `/purchase/delivery/$poSlug` shipment card | route test + UI test |
| AC34 | BR17 | Given PO-A with one `PENDING` REJECT follow-up, when P opens the tracking detail, then the section `Pengiriman dan QC` shows the follow-up `Alert` with `Buka PO`, which opens `/purchase/po/$slug` | `/purchase/tracking/$poSlug` section `Pengiriman dan QC` | UI test |
| AC35 | BR5, BR13 | Given PO-A, when P opens tab `PO Terbuka`, then the headers are, in order, `Nomor PO`, `Supplier`, `Sumber`, `Prioritas`, `Tanggal PO`, `ETA 1`, `ETA 2`, `ETA 3`, `Total Item`, `Dipesan`, `Dikirim`, `Diterima`, `Outstanding`, `Progres Pengiriman`, `Status Tracking`, `Indikator`, `Keterangan`, `Tindakan`; the PO Delivery list header reads `No. Referensi / BL` (L525) | `/purchase/tracking` tab `PO Terbuka`; `/purchase/delivery` | UI test |

QA scope: report needed — black box AC1–AC35, white box BR1–BR24 and the abuse cases
(`docs/qa/README.md`, Full tier).

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Hide a supplier delay | Revise the ETA forward and back to clear the delay | The first ETA never changes; every revision stays in the history; the delay against the first ETA stays visible | BR7, BR8, S02 | route test | implemented |
| AB2 | Double submit | The same ETA revision or delivery save sent twice or in parallel | One effect; the replay returns the first result (tracking change idempotency key) | S11, D14 | route test | implemented |
| AB3 | Tampered status or counts | The client sends a tracking status, a card count, or a QC quantity | The contract has no such input field; the server derives every value | BR2, BR4, S10 | contract test | implemented |
| AB4 | Cross-scope read | A Local-only reader requests an Import PO, a card count, or a search hit | 404 for the record; the rows and counts exclude it | BR1, BR4, S09 | route test | implemented |
| AB5 | Edit after receipt | Change the ETA or documents of a shipment after `Terima Fisik` | 409; nothing changes | BR9, S13 | route test | implemented |
| AB6 | Spoofed upload | A Packing List file with a wrong type or size | Refused by the arrival file checks before storage | BR10, S06, S22 | route test | implemented |
| AB7 | Rewrite an issued PO through tracking | Send a PO ETA revision to change the printed "Expected Shipping Date" without an amend | `expected_delivery_date` and the print stay unchanged; only the tracking journal gets the revision | BR20, S13 | route test | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| H06 | Add fields to the tracking contract as additive optional keys; do not add keys to a `.strict()` response that a deployed client parses (L034) | Old web clients keep working during the release |
| S01, S05 | Apply the PO category scope before rows, counts, search, and child lookups | tracking BR6; AB4 |
| D11, S17 | Keep the change journal append-only; no ETA revision is deleted. `purchase_tracking_po_etas` is never deleted (no delete path) | BR8; tracking BR21; data.md → Delete strategy |
| H06 (exception) | Add the value `PO_ETA` to the change-list response enum and change the tab membership of `GET /` in the same release as the web. Same exception as `PRODUCTION_BATCH` (tracking 2026-12-14) | api.md → Contract compatibility |
| D13 | `initial_eta_date` frozen by a trigger; version CHECK; target CHECK widened (L546); the Packing List removal rule in the QC document trigger | data.md → Records, Migration shape |
| D13 (exception) | The BR10 save rule is a service check plus the existing trigger floor ("Surat Jalan or Packing List"), not a new DB rule on `qc_incomings` | A DB rule would refuse writes to legacy SJ-only incomings before their next edit (BR11); data.md |
| D14, S11 | `PUT /:poSlug/eta` runs in `executeCommand`: PO row lock, replay by `(po_id, actor_id, idempotency_key)`, `request_hash`, `expected_version` guard | api.md → PUT; flow.md |
| S02 | The new write logs the activity (`logActivity`) and writes its change row in the same transaction | api.md → PUT |
| S10 | The server derives the tracking status, indicators, card counts, QC quantities, latest ETA, and first ETA | BR2, BR4; AB3 |
| D09, D10 | The list, cards, and ETA history are one SQL statement each with the list window and a stable tie-break; no per-row query | data.md → Read calculations; api.md |
| S22 | Trigram index on the shipment reference for the new search | data.md → Migration shape, step 6 |
| A01, A02 | The ETA row helper lives in `purchase/internal/` (recorded folder, ADR 0030); approval and amend call it in their own transaction | flow.md → Approval and amend |
| DS-F04 | `Ubah ETA` is a side panel (2 fields, one group) | ui.md → Screen design decisions |
| DS-M07 | `Ubah ETA` uses the uncertain-outcome state with `Kirim Ulang` and the first key | ui.md → `Ubah ETA` side panel |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | request §13.1, §16; user 2026-12-27 |
| C2 | Actors, permissions, scope | Clear | `permissions.ts:193-195`; tracking BR6, BR11; no new key |
| C3 | Scope and non-goals | Clear | SCOPES.md (user 2026-12-27); Q3 (menu kept), Q5 (QC rule kept) |
| C4 | Rules and examples | Clear | BR1–BR24 with AC1–AC35, negative cases included (AC13, AC14, AC16, AC18, AC27, AC32); user R1 (BR6, BR22, BR23), R2 (BR4); RO1 added AC33–AC35 (user 2026-12-27) |
| C5 | Data, lifecycle, delete strategy | Clear | append-only journal (D11); first ETA BR19 (default, no data rewrite); BR20 keeps the issued PO |
| C6 | States and transitions | Clear | user Q1 (PO status kept), Q2 (tracking status order); BR22 (who revises the ETA, when) |
| C7 | UX flow and list mode | Clear | user Q3 (three tabs, PO Delivery kept), Q8 (infinite); BR24 |
| C8 | Edge, failure, abuse cases | Clear | AB1–AB7; legacy shipments BR11 (default); amend vs tracking writer BR20, BR21 |
| C9 | Integrations and background work | N/A | No job, no sheet, no integration API change; S3 file storage reused |
| C10 | Non-functional, privacy, compliance | Clear | audit journal (S02); bounded lists (D10); no personal data added |
| C11 | Impact on modules and the contract | Clear | QC and coverage read only (Q1, Q5); PO amend read only (BR20, BR21); PU1 dependency for Source and Priority; tracking contract additive (H06) |
| C12 | Terminology | Clear | user Q2 (status names), Q6 ("No. Referensi / BL"); "Belum diputuskan" (product-context); card and indicator wording final in `ui.md` (DS-W, UI text Indonesian by `AGENTS.md`) |
| C13 | Completion signal | Clear | AC1–AC35, each a route, service, UI, or migration test or a QA black-box case; AB1–AB7 |

## Dependencies on other slices

- **PU1 (Draft PO core).** Owns the PO Source badge and the Priority / Non-Priority / Mixed
  derivation from `work_order_priority`, and the Draft PO ETA (`expected_delivery_date`). PU4 reads
  that derivation through the PU1 contract field; it does not derive Priority itself. Proposal: the
  PU4 plan puts the Source and Priority columns after the PU1 contract lock. Until then the column
  shows the existing `PurchaseOrderSource` value.
- **PU3 (Transaction control).** PO revision after `ORDERED` (P07) and split after `ORDERED` (P05)
  change the net ordered quantity and the PO ETA. PU4 reads both from the PO and coverage on each
  request, so it needs no own rule. A PU3 or amend ETA change appears as a revision in the PU4 ETA
  history (BR21). The amend stays the only writer of `expected_delivery_date` (BR20); PU3 must keep
  that.
- **PU5 (Purchase Payment).** The request §20.4 action "Payment" on a `Diterima Seluruhnya` PO links
  to PU5. PU4 keeps the existing payment status display (tracking BR7) and adds nothing.
- **PU6 (Purchase Request Local).** Adds the Source value "Purchase Request" later; PU4 shows
  whatever the PU1 Source field returns.
- **PU2.** No dependency found (draft only).
- **PU3 (design delta).** Every new writer of `expected_delivery_date` (PO revision after `ORDERED`)
  calls the ETA row helper `purchase/internal/purchase-order-eta.shared.ts` in its transaction, as the
  amend does (data.md → Writers of the ETA row). Otherwise its change does not reach the latest PO ETA.
- **PO approval and amend (same module, design delta).** Approval (`approval.service.ts:84`) and
  amend (`amend.service.ts:474-476`) each add one helper call. Their behavior and contract do not change.
- **QC module.** Data read only (user Q1, Q5). Code touch (design delta): the QC attachment delete
  (`qc/attachment/attachment.service.ts:339-342`) and the DB function `qc_arrival_delivery_note_document_check` (body replaced, triggers kept) add
  the Packing List removal rule of BR11 for shipment incomings before `Terima Fisik`. QC docs stay
  unchanged; this README owns the rule.
- **Forecast.** None (user Q1: the PO status rule stays).

Request pending items (request §26) mapped to this slice: P08 → Q5 (answered: option 1). P05, P07 →
PU3 (named above). No other P item touches PU4.

## Clarifications

### Session 2026-12-27 (design round 1 answers, user via the orchestrator)

- D1: Angka card mengikuti pencarian? → A: option 1. Cards follow the category and the search, not the active card filter (user 2026-12-27). Applied: ui.md → tab `PO Terbuka`; api.md → `summary.cards`.
- D2: Penyimpanan ETA awal dan revisi ETA PO? → A: option 1. New table `purchase_tracking_po_etas` with one helper in `purchase/internal/` that approval, amend, and the tracking revision call; the first ETA is frozen by a DB trigger (user 2026-12-27). Applied: data.md → Approach, Records, Writers of the ETA row; flow.md.
- D3: Isi kolom `Tindakan`? → A: option 1. The server sends `next_action`; the web shows one button for the next action (user 2026-12-27). Applied: ui.md → `Tindakan`; api.md → `next_action`.
- D4: Field Surat Jalan di API pengiriman? → A: option 1. The API keeps accepting `sj_files`, `delivery_note_number`, and `delivery_note_date` with no behavior change; the web stops sending them; the minimum of 1 Packing List applies (user 2026-12-27). Applied: api.md → Shipment save; shipment-arrival delta BR1.
- D5: Riwayat ETA? → A: option 1. New endpoint `GET /:poSlug/eta-history`: one time-ordered list with server revision numbers, 50 per page (user 2026-12-27). Applied: api.md; ui.md → `Riwayat ETA`.
- RO1: BR5, BR12, BR17 tanpa AC; lokasi BR12? → A: option 1, reopen accepted. BR12 reads "from the PO Delivery detail (`/purchase/delivery/$poSlug`)"; AC33 (BR12), AC34 (BR17), and AC35 (BR5) are added as proposed (user 2026-12-27, a user-approved change of BR12). Applied: BR12; AC33–AC35; ui.md Elements rows; QA scope AC1–AC35.

### Design choices (round 1)

The design used the recommended option of each choice. The user chose option 1 for each (session
above).

**D1 — Apakah angka card mengikuti pencarian?**
Kenapa penting: card dan daftar harus cocok; pengguna mencari nomor PO atau BL lalu melihat card.
1. Card mengikuti kategori dan pencarian, tetapi tidak mengikuti filter card yang aktif (rekomendasi) — card lain tetap terlihat sebagai pilihan berikutnya [SAP Fiori Analytical List Page: KPI mengikuti filter bar, https://www.sap.com/design-system/fiori-design-web/v1-96/page-types/floorplans/analytical-list-page/usage; BR4 "same scope and snapshot as the rows"]
2. Card hanya mengikuti kategori; pencarian tidak mengubah angka — angka stabil, tetapi tidak cocok dengan hasil pencarian.

**D2 — Di mana ETA awal dan revisi ETA PO disimpan?**
Kenapa penting: BR19 meminta ETA awal disimpan saat Ordered; BR20 melarang tracking mengubah `expected_delivery_date`.
1. Tabel baru `purchase_tracking_po_etas` (satu baris per PO) dengan satu helper di `purchase/internal/` yang dipanggil approval, amend, dan revisi tracking (rekomendasi) — satu penulis per field, ETA awal dibekukan trigger DB [data.md → Approach; L216; D13]
2. Kolom `initial_expected_delivery_date` di `purchase_orders` + tabel revisi terpisah — dua tempat untuk satu konsep, perlu penulis kedua untuk PO tanpa ETA.
3. Tanpa penyimpanan: hitung dari jurnal setiap kali baca — tanpa migrasi, tetapi daftar membaca jurnal per baris dan BR19 meminta disimpan.

**D3 — Isi kolom `Tindakan` di daftar PO Terbuka?**
Kenapa penting: request §13.3 meminta kolom Action; DS-G04 membatasi aksi per baris.
1. Server mengirim `next_action`; web menampilkan satu tombol sesuai tindakan berikutnya (mis. `Follow-up Supplier`, `Lengkapi PL`, `Buat Pengiriman`) (rekomendasi) — satu aturan di server, bisa diuji [request §21.1 kolom Penyelesaian; DS-G04]
2. Hanya tombol `Lihat` ke detail — paling sederhana, tetapi tidak memandu tindakan berikutnya.

**D4 — Field Surat Jalan di API pengiriman setelah dihapus dari form?**
Kenapa penting: request schema pengiriman `strict`; tab web lama yang masih terbuka bisa mengirim field lama.
1. API tetap menerima `sj_files`, `delivery_note_number`, `delivery_note_date` tanpa perubahan perilaku; web berhenti mengirimnya; aturan minimal 1 Packing List tetap berlaku (rekomendasi) — kontrak tetap aditif [H06; BR10 hanya mengubah form]
2. API menolak field SJ dengan 422 — kontrak bersih, tetapi tab lama gagal menyimpan saat rilis.

**D5 — Bagaimana Riwayat ETA dibaca?**
Kenapa penting: riwayat menggabungkan revisi tracking, amend PO, dan ETA pengiriman (request §14.2, §14.3).
1. Endpoint baru `GET /:poSlug/eta-history`, satu daftar urut waktu dengan nomor revisi dari server, 50 per halaman (rekomendasi) — satu sumber untuk tabel Riwayat ETA [BR8, BR21; D10]
2. Tampilkan di `Riwayat Perubahan` yang ada — tanpa endpoint baru, tetapi baris amend PO tidak ada di jurnal tracking dan ETA awal tidak tampil.

### Reopen (round 1)

**RO1 — BR5, BR12, BR17 tidak punya AC; BR12 menyebut "PO Tracking detail".**
The Ready note said every BR has an AC; three do not. Since the page split of 2026-12-13 (tracking
ui.md), shipments and their files live on the PO Delivery detail, not on the PO Tracking detail. The
design shows the Packing List files on `/purchase/delivery/$poSlug` (ui.md). Proposed as below;
the user accepted option 1 on 2026-12-27 (session above), and BR12 and AC33–AC35 now hold it:
1. BR12 reads "from the PO Delivery detail (`/purchase/delivery/$poSlug`)", and new rows:
   - AC33 (BR12): Given S1 with one Packing List PDF, when P opens `/purchase/delivery/$poSlug`, then
     the S1 card lists the file with `Lihat` and `Unduh`, and both open the stored file. Route test + UI test.
   - AC34 (BR17): Given PO-A with one `PENDING` REJECT follow-up, when P opens the tracking detail, then
     the section `Pengiriman dan QC` shows the follow-up `Alert` with `Buka PO`, which opens
     `/purchase/po/$slug`. UI test.
   - AC35 (BR5): Given PO-A, when P opens tab `PO Terbuka`, then the headers are, in order, `Nomor PO`,
     `Supplier`, `Sumber`, `Prioritas`, `Tanggal PO`, `ETA 1`, `ETA 2`, `ETA 3`, `Total Item`, `Dipesan`, `Dikirim`,
     `Diterima`, `Outstanding`, `Progres Pengiriman`, `Status Tracking`, `Indikator`, `Keterangan`, `Tindakan`; the PO
     Delivery list header reads `No. Referensi / BL` (L525). UI test.
2. Keep BR12 as written: the tracking detail gets its own shipment file list (reverses part of the 2026-12-13 page split).

### Session 2026-12-27 (round 1 answers, user via the orchestrator)

- Q1: Status PO tetap `RECEIVED` saat Open = 0? → A: option 1. The PO status stays; PO Tracking adds the derived statuses "Diterima Seluruhnya" (= `RECEIVED`) and "Selesai" (no undecided quantity, no HOLD, no pending REJECT follow-up); a "Diterima Seluruhnya" PO stays on the active list (user 2026-12-27). Applied: BR1, BR3, BR16; AC4–AC6.
- Q2: Status tracking per PO? → A: option 1. One status per PO in the order Dibatalkan, Selesai, Diterima Seluruhnya, Diterima Sebagian, Dalam Perjalanan, Menunggu Pengiriman (production ready to ship, not shipped), Ordered; in-transit shipments of a partial PO show in Delivery Progress (user 2026-12-27). Applied: BR1, BR2, BR4; AC7, AC8, AC29.
- Q3: Struktur menu? → A: option 1. First tab = per-PO list with the 7 cards; tabs Produksi and Riwayat stay; menu PO Delivery stays (user 2026-12-27). Applied: BR1, BR4, BR24; AC30.
- Q4: ETA awal dan revisi? → A: option 1. Two levels: the first ETA = the PO ETA at Ordered, frozen; before a shipment exists, Purchasing revises the PO ETA in PO Tracking with a required reason; after a shipment exists, the shipment ETA stays ship date + transit days (BR26) and each change is a revision with a reason; the history shows all (user 2026-12-27). Applied: BR7, BR8, BR19–BR23; AC11, AC12, AC24–AC28.
- Q5 (P08): PL menggantikan SJ? → A: option 1. Only in the shipment form (PO Delivery); at least 1 PL for every category (Import, Lokal, Fragrance); SJ type, SJ number, and SJ date leave the shipment form; Terima Fisik keeps requiring SJ and PL (user 2026-12-27). Applied: BR10, BR11, BR16; AC15–AC18, AC32.
- Q6: Referensi = nomor BL? → A: option 1. One optional field "No. Referensi / BL" per shipment for every category; shown and searchable in PO Tracking and PO Delivery (user 2026-12-27). Applied: BR13; AC19, AC20, AC31.
- Q7: Arti "Delivery Issue"? → A: option 1. An item with a QC count difference (short, or over tolerance) or a pending REJECT follow-up (user 2026-12-27). Applied: BR6; AC22, AC23.
- Q8: Mode daftar per PO? → A: option 1. Infinite, loads on scroll, like Produksi and PO Delivery (user 2026-12-27). Applied: BR24; AC30.

Defaults applied after round 1 (an existing rule answers them):
- The first ETA of a PO ordered before the release: the `before` ETA of its first ETA-changing `AMENDED` row, else the current value (BR19; production DB rule, no data rewrite).
- A PO ETA revision does not change `expected_delivery_date` or the PO print; the amend stays its only writer (BR20; S13, L216).
- An amend ETA change is a revision in the history (BR21; user Q4 "history shows all").
- A shipment note of shipment-arrival BR12 is the reason of a shipment ETA revision (BR8).
- Legacy SJ-only shipments: `Missing PL` until a PL is added at the next edit; a delete that leaves no PL is refused (BR11; termin-tracking BR36, shipment-arrival BR7).
- The per-PO list shows one PO category at a time (BR24; present PO Tracking tabs).
- Card and indicator wording: Indonesian, final in `ui.md` (DS-W; `AGENTS.md` → Language).

### Session 2026-12-27 (round 1, questions as asked)

Defaults applied without a question (an existing rule answers them):
- Pending QC = "Belum diputuskan" (`docs/product-context.md:80`); HOLD = lots with status HOLD (lot-release BR6).
- Upcoming ETA window = 7 days (termin-tracking BR21 "Hampir Selesai").
- Order Date = PO date (termin-tracking BR23; tracking list order `po_date`).
- Quantities in different units show per unit (tracking BR8; request §13.3).
- Overdue = open shipment ETA before today (shipment-arrival BR17).
- No shipment cancel or delete (shipment-arrival BR11).
- No tracking export (tracking BR24).

**Q1 — C6: Apakah status PO (`RECEIVED`) tetap berubah saat seluruh qty sudah Terima Fisik, dengan status tracking "Selesai" terpisah yang menunggu QC dan tindak lanjut REJECT?**
Kenapa penting: request §16.3 meminta PO tidak otomatis selesai, tetapi status PO dibaca 7 tempat (forecast Open PO, revisi PPIC, pembayaran, kedatangan QC, mode koreksi tracking, amend, tab PO).
1. Status PO tetap (rekomendasi) — PO `RECEIVED` saat Open = 0 seperti sekarang. PO Tracking menambah status turunan: "Diterima Seluruhnya" (= `RECEIVED`) dan "Selesai" (tidak ada qty Belum diputuskan, tidak ada HOLD, tidak ada tindak lanjut REJECT yang menunggu). PO "Diterima Seluruhnya" tetap tampil di daftar aktif. Tidak ada perubahan di forecast, PPIC, pembayaran, QC [arrival-document BR16 keputusan user Q7; `coverage.utils.ts:41-48`]
2. Ubah aturan status PO — `RECEIVED` baru setelah semua lot diputuskan. Menyentuh forecast Open PO (`rm-open-po.shared.ts:12`), syarat kedatangan baru, mode koreksi tracking, pembayaran BR11, revisi PPIC BR15, dan tab PO; membatalkan keputusan Q7.
3. Hanya tampilkan GOOD/HOLD/REJECT tanpa status "Selesai" — paling sedikit kerja, tetapi PO dengan HOLD tetap pindah ke Riwayat.

**Q2 — C6: Bagaimana status tracking satu PO ditentukan, termasuk beda "Ordered" dan "Waiting Shipment" dan PO dengan beberapa pengiriman?**
Kenapa penting: request §13.4 punya 7 status tanpa batas yang jelas; card filter memakai status ini.
1. Satu status per PO dengan urutan (rekomendasi): Dibatalkan → Selesai → Diterima Seluruhnya → Diterima Sebagian (ada penerimaan, Open > 0) → Dalam Perjalanan (ada pengiriman terkirim belum Terima Fisik, belum ada penerimaan) → Menunggu Pengiriman (ada qty produksi selesai/Siap kirim yang belum dikirim) → Ordered (belum ada produksi selesai dan belum ada pengiriman). Pengiriman yang masih di jalan pada PO "Diterima Sebagian" tampil di Delivery Progress [request §13.4 "status dan indikator terpisah"; batch produksi termin-tracking BR37]
2. Card berdasarkan fakta — satu PO bisa masuk beberapa card (mis. Dalam Perjalanan dan Diterima Sebagian sekaligus); jumlah card tidak sama dengan Total Open PO.
3. "Menunggu Pengiriman" = semua PO aktif tanpa pengiriman (abaikan produksi); "Ordered" hanya tampil sebelum PO punya data tracking — lebih sederhana, tetapi info Siap kirim hilang dari status.

**Q3 — C7: Bagaimana struktur menu PO Tracking yang baru?**
Kenapa penting: request §20.1 hanya menyebut satu menu "PO Tracking", sekarang ada dua menu (PO Tracking dan PO Delivery).
1. PO Tracking membuka daftar per PO dengan 7 card sebagai tab pertama; tab `Produksi` (per item) dan `Riwayat` tetap; menu PO Delivery tetap untuk daftar per pengiriman (rekomendasi) — perubahan paling kecil, pekerjaan produksi per item tidak hilang [termin-tracking BR23, BR28]
2. Gabungkan PO Delivery ke PO Tracking sebagai tab `Pengiriman`; menu PO Delivery dihapus — satu menu sesuai request §20.1, tetapi tautan dan kebiasaan pengguna berubah.
3. Ganti tab `Produksi` dengan daftar per PO; progres produksi hanya di detail PO — layar lebih ringkas, tetapi daftar item outstanding lintas PO hilang.

**Q4 — C4: Bagaimana ETA awal disimpan dan ETA direvisi?**
Kenapa penting: request §14 minta Edit ETA dengan alasan dan ETA awal tetap; sekarang ETA pengiriman dihitung dari tanggal kirim + lama pengiriman (keputusan user 2026-12-12, tanpa kalender).
1. Dua tingkat (rekomendasi): ETA awal = ETA PO saat Ordered (`expected_delivery_date`), dibekukan. Sebelum ada pengiriman, Purchasing merevisi ETA PO di PO Tracking dengan alasan wajib. Setelah ada pengiriman, ETA pengiriman tetap = tanggal kirim + lama pengiriman (BR26), dan perubahannya tercatat sebagai revisi dengan alasan. Riwayat menampilkan semuanya [request §14.3 "dapat dikaitkan dengan pengiriman tertentu"; Microsoft "changes after confirmation"]
2. Hanya tingkat pengiriman: ETA awal = ETA pertama yang disimpan pada pengiriman; tidak ada ETA sebelum pengiriman — paling sedikit perubahan, tetapi keterlambatan produksi (contoh request §14.2 "Kendala produksi") tidak tercatat.
3. Input tanggal ETA langsung pada pengiriman menggantikan lama pengiriman — sesuai kata "Edit ETA", tetapi membatalkan keputusan 2026-12-12 (BR26, BR35) dan mengubah CHECK database.

**Q5 — C4 (P08): Di mana Packing List menggantikan Surat Jalan, dan apakah PL wajib untuk semua kategori supplier?**
Kenapa penting: Terima Fisik sekarang wajib PL dan SJ (keputusan user 2026-12-17 dan 2026-12-23, dijaga trigger DB).
1. Hanya di form pengiriman (PO Delivery), wajib minimal 1 PL untuk semua kategori (Import, Lokal, Fragrance); tipe SJ, nomor SJ, dan tanggal SJ hilang dari form pengiriman; Terima Fisik tetap wajib SJ dan PL (rekomendasi) — SJ dokumen gudang saat barang tiba, PL datang dari supplier sebelum barang tiba [final-decision BR24, BR66; Practice ASN/packing list, delivery note]
2. Hanya di form pengiriman, tetapi PL wajib hanya untuk Import; Lokal dan Fragrance boleh SJ atau PL — sesuai bila supplier lokal tidak membuat PL.
3. PL juga menggantikan SJ di Terima Fisik (SJ tidak wajib lagi) — mengubah aturan QC dan trigger DB; perlu persetujuan pemilik aturan QC.

**Q6 — C4: Apakah field "Referensi" pengiriman dijadikan nomor BL?**
Kenapa penting: request §15.2 minta nomor BL tidak diinput berulang dan bisa dicari di PO Tracking.
1. Ya, satu field "No. Referensi / BL" per pengiriman, tetap opsional untuk semua kategori; tampil dan bisa dicari di PO Tracking dan PO Delivery (rekomendasi) — field sudah ada dan sudah dicari di PO Delivery [`tracking.service.ts:519-522`; Practice BL sebagai kunci pencarian]
2. Field yang sama, tetapi wajib untuk pengiriman Import lewat laut — data BL lengkap untuk Import; Purchasing tidak bisa menyimpan pengiriman sebelum BL terbit.
3. Field BL terpisah; "Referensi" tetap untuk nomor lain (AWB, resi) — dua field, risiko input ganda yang request ingin hindari.

**Q7 — C4: Apa arti indikator "Delivery Issue"?**
Kenapa penting: request §13.4 menyebutnya tanpa definisi; indikator harus bisa dihitung dari data.
1. Ada item dengan selisih hitung QC (kurang, atau lebih di atas toleransi) atau ada tindak lanjut REJECT yang menunggu keputusan Purchasing (rekomendasi) — semua datanya sudah ada [lot-inspection BR31 `quantity_flags`; receipt-flow BR6]
2. Hanya tindak lanjut REJECT yang menunggu — lebih sempit; selisih hitung tidak memicu indikator.
3. Tanda manual oleh Purchasing dengan catatan — fleksibel, tetapi bergantung pada input manual dan bisa lupa diisi.

**Q8 — C7 (keputusan terbuka AGENTS.md): Mode daftar per PO yang baru di PO Tracking: infinite atau paged?**
Kenapa penting: setiap layar daftar baru wajib punya mode yang dipilih user.
1. Infinite, memuat halaman berikut saat scroll (rekomendasi) — sama dengan tab Produksi dan PO Delivery [termin-tracking BR28]
2. Paged dengan nomor halaman — mudah kembali ke halaman tertentu, beda dengan tab lain di menu yang sama.

### Session 2026-12-27 (round 2 answers, user via the orchestrator)

- R1: ETA PO untuk sisa yang belum dikirim? → A: option 1. The PO ETA stays valid and stays revisable with a reason while "Belum dikirim" > 0; the latest PO ETA = the earliest of the open shipment ETAs and the PO ETA; "Terlambat" also shows when the PO ETA has passed while unshipped quantity remains (user 2026-12-27). Applied: BR6, BR22, BR23; AC10, AC12, AC27.
- Note (DESIGN review r1, S1-F1): R1 supersedes the "before a shipment exists" limit of Q4. After a partial shipment, the PO ETA stays revisable with a reason while "Belum dikirim" > 0 (BR22); each shipment ETA change is still a shipment revision (BR8). The Q4 entry above stays as answered; R1 is the later answer.
- R2: Periode card "Selesai"? → A: option 1. Every `Selesai` PO, no period, the same set as `Riwayat` (user 2026-12-27). Applied: BR4; AC8.

### Session 2026-12-27 (round 2, questions as asked)

**R1 — C4: Setelah PO punya pengiriman sebagian, apakah ETA PO masih berlaku untuk sisa qty yang belum dikirim?**
Kenapa penting: jawaban Q4 memakai ETA PO hanya sebelum ada pengiriman. Pada pengiriman sebagian (contoh request §15.4: 10.000 dipesan, 9.000 dikirim, 1.000 belum dikirim), sisa 1.000 tidak punya ETA, jadi keterlambatannya tidak muncul sebagai "Terlambat".
1. Ya (rekomendasi) — ETA PO tetap berlaku dan tetap bisa direvisi dengan alasan selama Belum dikirim > 0. ETA terbaru PO = tanggal paling awal dari ETA pengiriman yang masih terbuka dan ETA PO. "Terlambat" juga muncul bila ETA PO lewat sementara masih ada sisa belum dikirim [request §15.4 "outstanding ... hingga seluruh kebutuhan pengiriman diselesaikan", request §14.3; aturan persisnya [Guessing]]
2. Tidak — setelah pengiriman pertama, ETA PO berhenti. Sisa yang belum dikirim tidak punya ETA sampai pengiriman berikutnya disimpan, dan tidak ada "Terlambat" untuk sisa itu.
3. ETA PO berhenti, tetapi sisa yang belum dikirim memakai ETA produksi (estimasi selesai produksi, termin-tracking BR18) sebagai acuan "Terlambat".

**R2 — C7: Card "Selesai" menghitung PO selesai dalam periode apa?**
Kenapa penting: PO "Selesai" ada di Riwayat dan jumlahnya terus bertambah; periode menentukan angka card dan filter saat card diklik.
1. Semua PO Selesai, tanpa batas periode, sama dengan isi Riwayat (rekomendasi) — tidak perlu tanggal baru; status "Selesai" adalah turunan dan tidak punya tanggal tersimpan [tracking BR19, BR25; BR3]
2. Bulan berjalan (sejak tanggal 1, Asia/Jakarta) — angka lebih berguna untuk monitoring, tetapi butuh "tanggal selesai" turunan: tanggal terakhir dari penerimaan, keputusan QC, dan keputusan tindak lanjut REJECT.
3. 30 hari terakhir — sama dengan opsi 2, dengan jendela bergulir.

## Ready summary

- **Problem.** Purchasing changes pages to see what is late, on the way, and accepted by QC. One
  per-PO list in PO Tracking answers it.
- **Scope in.** Per-PO first tab with 7 cards (infinite, one category at a time); derived tracking
  status (7 values) and separate indicators (Terlambat, ETA Mendekati, PL belum ada, Menunggu QC,
  Delivery Issue, Sesuai Jadwal); first ETA kept, PO ETA revision with reason while "Belum
  dikirim" > 0, shipment ETA changes as revisions, one ETA history; Packing List required on every
  delivery save (all categories), SJ fields leave the shipment form; "No. Referensi / BL" shown and
  searchable in PO Tracking and PO Delivery; partial delivery and QC quantities (Belum dikirim,
  Dalam perjalanan, Diterima, Outstanding, Belum diputuskan, HOLD, GOOD, REJECT, Belum terpenuhi
  baik).
- **Scope out.** QC inspection and `Terima Fisik` rules; the PO status rule; supplier claim and
  the REJECT follow-up decision; payment (PU5); Source and Priority derivation (PU1); PO revision
  and split after `ORDERED` (PU3); shipment cancel or delete; tracking export.
- **Counts.** 24 rules (BR1–BR24; BR9 and BR18 restate existing behavior), 32 examples
  (AC1–AC32), 7 abuse cases (AB1–AB7), 0 ASSUMPTION rows. Defaults from existing rules are listed
  under Clarifications; BR19 reads the first ETA of old POs from `AMENDED` rows [Likely].
- **Dependencies.** PU1: the Source and Priority columns read the PU1 contract field (plan them
  after the PU1 contract lock). PU3: amend and PO revision stay the only writer of
  `expected_delivery_date` (BR20); their ETA changes show as revisions (BR21); net ordered
  quantities are read on each request. PU5: the "Payment" action links to PU5; PU4 adds no payment
  logic.
- **Cross-module touch.** QC Incoming, lots, decisions, reject follow-ups, and PO coverage are read
  only (BR16). `Terima Fisik` keeps requiring SJ and PL (final-decision BR24, BR66). The tracking
  change journal needs its target and operation SQL CHECKs widened for the new revision rows
  (L546). Forecast: no change.
- **Next.** On "ya": `feature-design` (SA writes `ui.md` first; screens exist).

## Ready

Ready: 2026-12-27, user.

The Definition of Ready held at the stop: every coverage category is Clear or N/A, every question is
answered, the abuse cases exist, and no rule assumes an organization boundary (S09). The design
self-review found one gap: BR5, BR12, and BR17 had no AC. The user accepted Reopen RO1 on
2026-12-27; AC33–AC35 close it.

## Self-review (design, 2026-12-27)

Part A — requirement files (SA):

- [x] Every user answer appears in the docs; every Clarifications entry still holds (Q1–Q8, R1, R2 → BR rows and ui.md; no answer changed).
- [x] No business rule or term is invented. New UI terms (`PO Terbuka`, `PL Belum Ada`, `Menunggu QC`, `Masalah Pengiriman`, `Sesuai Jadwal`, `Selisih dari ETA Awal`) are the DS-W wording that BR4, BR6, and C12 left to `ui.md`. No ASSUMPTION row is needed.
- [x] Each AC can be tested or checked as a QA black-box case (each row names a route, service, UI, or migration test).
- [x] Every BR has an AC: BR5 → AC35, BR12 → AC33, BR17 → AC34 (RO1, user 2026-12-27); every other BR already had one.
- [x] Every screen has its Screen flow entry and Elements table; every Elements row names its data; no permission matrix cell is empty (ui.md).
- [x] `ui.md` has the Screen design decisions table before any Elements table (L326).
- [x] BR5 and BR13 name UI columns; their screens are listed (ui.md → tab `PO Terbuka`, PO Delivery list). The header UI test is AC35 (L525).

Part B — technical files and the whole folder (ARC):

- [x] Permission keys (none new), delete strategy (data.md), and contract compatibility (api.md) are decided. No endpoint is renamed (L516).
- [x] data.md names the DB constraint of each new invariant: PK one row per PO, version CHECK, frozen-initial trigger, widened target CHECK, Packing List removal trigger branch. The trigger branch fires only on a Packing List removal, so old rows stay valid (L223). No stored snapshot is added (L458 N/A).
- [x] No cancel or reversal is designed (S11, L452 N/A). The one new write has scope, key, and `request_hash` in `purchase_tracking_changes`.
- [x] Resend is called safe only for `PUT /:poSlug/eta`; the first attempt's identity and result are in the journal row (api.md, L455).
- [x] Permission keys and status names grep-checked across the folder; every hit agrees (L224).
- [x] Consumer rule: every Elements data name has a source in api.md (list, detail, ETA history, shipment fields) or an existing contract field.
- [x] SOP decisions list every choice with its rule ID.
- [x] Content fingerprint (L267): N/A. No screen compares stored content or detects a stale list by a fingerprint; stale writes use `expected_version`.
- [x] Each cited rule row read (A01, A02, D09–D11, D13, D14, H06, S01, S02, S05, S10, S11, S13, S17, S22, L546); the docs cover their clauses. S22 led to the trigram index on `reference`.
- [x] The lock of each check before a side effect is stated: ETA revision under the PO row lock; the Packing List recount under the PO row lock after the unlocked pre-check, with the existing S3 cleanup on rollback (flow.md, L233).
- [x] Restated rules quoted by path:line: the target CHECK (`20261214130000_tracking_production_batches/migration.sql:76`), the operation CHECK (`:78`), the document function `qc_arrival_delivery_note_document_check` and its attachment trigger (`20261221100200_qc_delivery_note_names/migration.sql:48`, `:50`, `:146-152`), the delete count (`attachment.service.ts:339-342`). Polarity checked: the new branch refuses only when no other active Packing List remains.
- [x] No "previous run" is read from a result table (L368 N/A).
- [x] The design part of the `module-documentation` checklist passes. "Every `BRn` has at least one `ACn`" holds after RO1 (AC33–AC35). The rest holds: README, ui, api, data (with Normalization), flow exist; every touched AC names its screen or `-`; the QA scope is recorded; neighbor deltas are marked `implemented`.

## Open questions

- None. D1–D5 and RO1 are answered (user 2026-12-27). The DESIGN review is next (owner: orchestrator).
