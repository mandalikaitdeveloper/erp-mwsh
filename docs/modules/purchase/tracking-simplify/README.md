# Purchase — PO Tracking simplify (slice PU4)

Status: Discovery (round 1 open). Branch `feature/purchase-tracking-delivery`. No plan yet.
Owner modules: backend `apps/api/src/modules/application/purchase/tracking/`, read only `apps/api/src/modules/application/qc/incoming/` and `apps/api/src/lib/purchase-coverage/`; contract `packages/shared/src/purchase/tracking/`; frontend `apps/web/src/features/purchase/tracking/`
Base path: `/api/app/purchase/tracking`
Source: user request of 2026-12-27 ("Purchase — Scope Revisi dan Pengembangan", dated 2026-12-26), items 18–23. Cited as "request §n".
Slice split: approved by the user on 2026-12-27 (PU1–PU6). This slice owns request items 18 Simplify PO Tracking, 19 ETA Revision and History, 20 Packing List replaces SJ, 21 BL Reference Number, 22 Partial Delivery, and 23 QC Incoming Integration (the Purchase monitoring side only).
Changes (proposed, after Ready): [tracking](../tracking/README.md) BR18, BR19; [termin-tracking](../termin-tracking/README.md) BR23, BR26, BR28; [shipment-arrival](../shipment-arrival/README.md) BR1. Read only: [arrival-document](../../qc/arrival-document/README.md) BR16, [final-decision](../../qc/final-decision/README.md) BR24, BR66, [lot-release](../../qc/lot-release/README.md) BR1, BR6.

## Purpose

Purchasing monitors every ordered PO from one PO Tracking screen. The screen shows the shipping
progress, the receipt progress, and the QC result per PO in one row. It shows the delay against
the first ETA and the next action. It replaces the per-item `Produksi` list as the entry point,
and it keeps the existing shipment, receipt, and QC rules unless a question below changes them.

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
  journal); QC Incoming reads (lots, decisions) — read only unless Q1 or Q5 picks the option
  that changes QC; PO coverage (read only unless Q1 picks option 2). Development data: not read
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
  `apps/api/src/modules/application/purchase/po/amend/amend.service.ts:474-476`).
- Shipment documents: 1–5 files of type Surat Jalan or Packing List, plus optional SJ number and
  SJ date (shipment-arrival BR1). Every shipment save needs at least one document and a
  destination (termin-tracking BR36). The form labels the reference "Referensi", max 100
  characters (`apps/web/src/features/purchase/tracking/components/tracking-shipment-form-body.tsx:341`;
  `schema.prisma:2635`).
- `Terima Fisik` requires an active Packing List file AND an SJ file, SJ number, and SJ date
  (`apps/api/src/modules/application/qc/incoming/incoming.receive.service.ts:290-297`; a DB
  trigger `qc_arrival_sj_document_check` in
  `apps/api/prisma/migrations/20261221090800_qc_receive_packing_list/migration.sql:7-70`). The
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

Affected (blast radius of a PO status rule change, only if Q1 picks option 2;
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

Recommendation:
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
| Warehouse | `Terima Fisik` (unchanged unless Q5 option 3) | `qc:incoming:receive` + PO category `receive` | same | existing |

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
- QC inspection, decisions, and `Terima Fisik` rules (QC scope), unless Q5 option 3.
- Supplier claim and the REJECT follow-up decision (request §16.3; existing mechanism).
- Payment (PU5); Source and Priority derivation (PU1); PO revision and split after `ORDERED` (PU3).
- Shipment cancel or delete (shipment-arrival BR11 stays).
- Tracking export (tracking BR24 stays).

## Business rules

Draft rows. Each row waits for the questions it names. "Existing" marks a rule that already
holds in the code and is restated for QA.

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | The PO Tracking list shows one row per PO in the actor's PO category scope with tracking status `Ordered`, `Waiting Shipment`, `In Transit`, `Partially Received`, or `Fully Received` (Q1, Q2). `Completed` and `Cancelled` POs show in `Riwayat`. | request §13.1, §13.4; tracking BR6, BR18; Practice SAP delivery completed, Microsoft delivery schedule | service, contract | draft (Q1, Q2) |
| BR2 | Each PO has exactly one tracking status, derived on read in this order: `Cancelled` (PO `CANCELLED`) → `Completed` → `Fully Received` (PO `RECEIVED`) → `Partially Received` → `In Transit` → `Waiting Shipment` → `Ordered`. Definitions follow Q2. The server derives it; no client value sets it. | request §13.4 ("Status transaksi dan indikator kendala ditampilkan secara terpisah"); Practice SAP delivery completed, SAP order confirmation | service | draft (Q2) |
| BR3 | `Completed` = PO `RECEIVED`, and no lot of the PO has a "Belum diputuskan" or HOLD quantity above 0, and no REJECT follow-up of the PO is `PENDING`. The PO status rule does not change. | request §16.3; arrival-document BR16; product-context "HOLD (lot)"; Practice SAP QM inspection stock, SAP usage decision | service (read) | draft (Q1) |
| BR4 | The list shows seven cards: Total Open PO (status `Ordered` to `Fully Received`), Waiting Shipment, In Transit, Upcoming ETA, Overdue, Partially Received, and Completed. Status cards count by BR2; Upcoming ETA and Overdue count by indicator (BR6), so a PO can count in one status card and one indicator card. A card click filters the list to its rows. Counts use the same scope and snapshot as the rows. | request §13.2; tracking BR6 (scope before counts); Practice SAP Fiori ALP, Stoneridge count tiles | service, UI | draft (Q2, Q3) |
| BR5 | The list row shows PO number, supplier, Source, Priority, Order Date (PO date), latest ETA, Total Item, and per unit: ordered, shipped, received, outstanding; Delivery Progress; tracking status; indicators; and the next action. Quantities of different units show per unit (tracking BR8). Source and Priority come from the PU1 derivation. | request §13.3; tracking BR8, termin-tracking BR23 (PO date); PU1 | service, UI | draft (PU1) |
| BR6 | Indicators per PO, shown apart from the status: `Overdue` (an open shipment or the PO ETA without a shipment has ETA < today, Asia/Jakarta; shipment-arrival BR17); `Upcoming ETA` (0 ≤ latest ETA − today ≤ 7 days; the 7-day window of termin-tracking BR21); `Missing PL` (a shipment before `Terima Fisik` without an active Packing List file); `Pending QC` ("Belum diputuskan" above 0); `Delivery Issue` (Q7); `On Schedule` (a latest ETA exists and neither Overdue nor Upcoming ETA holds). "Missing Document" of request §13.4 is `Missing PL`. | request §13.4, §21.1 (Overdue, Missing PL, Pending QC); shipment-arrival BR17; termin-tracking BR21; Practice Altium OTD, Access Group ASN | service | draft (Q4, Q7) |
| BR7 | The first ETA of a PO is kept and never changes after `ORDERED`. A later ETA change is a revision. The latest ETA drives Overdue and Upcoming ETA. The detail also shows the delay against the first ETA. | request §14.3; Practice Microsoft change after confirmation, Altium OTD, Cardiff OTIF | service, DB | draft (Q4) |
| BR8 | Each ETA revision needs a reason (1–500 characters) and records the old ETA, the new ETA, the reason, the actor, and the time. The history lists the first ETA and each revision in order, as request §14.2. A first set of an empty ETA needs no reason (shipment-arrival A1). | request §14.1, §14.2, §22 ("ETA Revision"); shipment-arrival BR12; Practice Microsoft change after confirmation, SAP confirmation control | contract, service | draft (Q4) |
| BR9 | After `Terima Fisik` the ETA of that shipment is locked (shipment-arrival BR6, A4). | shipment-arrival BR6; S13 | service | existing |
| BR10 | A delivery (shipment) save carries at least one active Packing List file. The shipment form no longer offers the Surat Jalan type, SJ number, or SJ date. The warehouse gives the SJ at `Terima Fisik` (final-decision BR24, BR66 unchanged). | request §15.1, §15.3; P08; Practice ASN and packing list before arrival, delivery note at receipt | contract, service, form | draft (Q5) |
| BR11 | A shipment saved before the release with SJ files only keeps them. Until `Terima Fisik` it shows `Missing PL`, and its next edit must add a Packing List file. After `Terima Fisik` its documents stay locked (shipment-arrival BR6). | termin-tracking BR36 pattern (legacy shipment gets a document at next edit); production DB rule | service | draft (Q5) |
| BR12 | The Packing List files of a delivery can be previewed and downloaded from the PO Tracking detail. A replace or delete keeps the old file in the change history. | request §15.1; shipment-arrival BR7; file checks of arrival-document BR1 | service, UI | draft |
| BR13 | The shipment reference field is the BL number field ("No. Referensi / BL"), one value per shipment, entered once. The PO Tracking list and detail show it, and the PO Tracking search matches it, as PO Delivery does today. | request §15.2; `tracking.service.ts:519-522`; Practice Wikipedia BL, Maersk tracking | contract, service, UI | draft (Q6) |
| BR14 | Per PO Item and per PO (per unit): Belum dikirim = max(net ordered − shipped, 0); Dalam perjalanan = sum of shipped shipments without `Terima Fisik`; Diterima = supplier received (coverage); Outstanding = coverage open quantity. | request §15.4, §16.2, §16.3; tracking BR28; coverage `coverage.ts:211-240`; Practice Microsoft delivery schedule, SAP order confirmation | service | draft |
| BR15 | QC monitoring per PO Item and per PO (per unit): Belum diputuskan (Pending QC) = `hold_qty` of lots with no quality status; HOLD = `hold_qty` of lots with status HOLD; GOOD = `good_qty`; REJECT = `reject_qty`. HOLD, REJECT, and Belum diputuskan never count as GOOD. Belum terpenuhi baik = max(net ordered − GOOD, 0). | request §16.1, §16.3; product-context "HOLD (lot)" ("Belum diputuskan"); lot-release BR6; Practice SAP QM inspection stock, SAP usage decision | service | draft |
| BR16 | PU4 writes nothing in QC Incoming, lots, decisions, or coverage. It reads them in the same snapshot as the tracking row. | request §16 ("Detail proses pemeriksaan tetap menjadi scope QC Incoming"); SOP H06 | service | draft (Q1, Q5) |
| BR17 | A PENDING REJECT follow-up shows on the tracking detail with a link to the PO detail, where Purchasing decides it (existing rule, `order` key). | request §16.3; receipt-flow BR6 | UI | draft |
| BR18 | Every tracking write of this slice (ETA revision, delivery create, Packing List upload, BL reference change) records the actor, time, activity type, before, after, reason, and the document reference. | request §22; `PurchaseTrackingChange` (`schema.prisma:2703-2728`); tracking BR21 | service | existing journal; new targets need the SQL CHECK change (L546) |

## Acceptance criteria

Example data. PO-A: PO Import, `ORDERED`, PO date 2027-01-02, one PO Item "Botol 30 ml" 10,000
pcs. Purchasing user P has `purchase:tracking:read`, `purchase:tracking:write`, `qc:incoming:create`,
and the Import read and `receive` keys. Today is the date in each row (Asia/Jakarta).

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR14 | Given PO-A with shipments S1 4,000, S2 3,000, S3 2,000 (all shipped, none received), when P opens the list, then the row shows ordered 10,000, shipped 9,000, Belum dikirim 1,000, Dalam perjalanan 9,000, received 0, outstanding 10,000 | `/purchase/tracking` | route test + QA black box |
| AC2 | BR14, BR15 | Given PO-A with shipped 8,000 (S1 7,000 received, S2 1,000 open), and the lots of S1 at GOOD 6,000, HOLD 500, REJECT 500, Belum diputuskan 0, when P opens the detail, then it shows Belum dikirim 2,000, Dalam perjalanan 1,000, Diterima 7,000, GOOD 6,000, HOLD 500, REJECT 500, Outstanding 3,000, Belum terpenuhi baik 4,000 | `/purchase/tracking/$poSlug` | route test + QA black box |
| AC3 | BR15 | Given S1 of AC2 just received (7,000) with no decision yet, when P opens the detail, then Belum diputuskan 7,000, HOLD 0, GOOD 0, and the row shows `Pending QC` | same | route test |
| AC4 | BR2, BR3 | Given PO-A fully received (open 0) with Belum diputuskan 200 on one lot, when P opens the list, then the row shows `Fully Received`, stays on the active list, and is not counted in the Completed card | `/purchase/tracking` | route test + QA black box |
| AC5 | BR3 | Given AC4 after QC decides the 200 as GOOD and no REJECT follow-up is PENDING, when P opens the list, then PO-A shows `Completed` and moves to `Riwayat` | same | route test |
| AC6 | BR3 | Given PO-A fully received with REJECT 500 and a PENDING follow-up, when P opens the list, then PO-A shows `Fully Received` (not `Completed`); after "minta pengganti" the PO status is `PARTIALLY_RECEIVED` and the row shows `Partially Received` with outstanding 500 | same | route test |
| AC7 | BR2 | Given PO-A with S1 5,000 received and S2 3,000 open, when P opens the list, then the status is `Partially Received` (one status only) and Delivery Progress shows the 3,000 in transit | same | route test |
| AC8 | BR4 | Given three POs in scope — X `In Transit` with ETA tomorrow, Y `Partially Received` overdue 2 days, Z `Ordered` without ETA — when P opens the list, then Total Open PO 3, In Transit 1, Partially Received 1, Upcoming ETA 1, Overdue 1, Waiting Shipment 0, Completed 0; a click on Overdue lists only Y | same | route test + UI test |
| AC9 | BR4, BR1 | Given a user with tracking read and the Local read key only, and PO-A is Import, when the user opens the list, then PO-A is not in any row or card count; a direct request for PO-A answers 404 | same | route test |
| AC10 | BR6 | Given latest ETA 2027-01-15 and no arrival, when the list opens on 2027-01-08, then `Upcoming ETA` shows; on 2027-01-07 `On Schedule` shows; on 2027-01-16 `Overdue` shows with 1 day | same | service test |
| AC11 | BR7, BR8 | Given first ETA 2027-01-10, when P revises it to 2027-01-15 with reason "Kendala produksi" and then to 2027-01-18 with reason "Keterlambatan pengiriman", then the history shows Initial 2027-01-10, Revision 1 2027-01-15, Revision 2 2027-01-18 with the reasons, the actor, and the time | `/purchase/tracking/$poSlug` | route test + QA black box |
| AC12 | BR7 | Given AC11 and no arrival, when the list opens on 2027-01-20, then the row shows Overdue 2 days (against 2027-01-18) and the detail shows 10 days late against the first ETA | same | service test |
| AC13 | BR8 | Given an ETA of 2027-01-10, when P changes it to 2027-01-15 without a reason, then the save is refused with 422 at the reason field and the ETA stays 2027-01-10 | same | route test |
| AC14 | BR9 | Given a shipment received at `Terima Fisik`, when P changes its ETA, then the save is refused with 409 and the ETA stays | same | route test |
| AC15 | BR10 | Given PO-A, when P saves a new delivery with one Packing List PDF, then it is saved and QC sees one incoming with that file | delivery form | route test + QA black box |
| AC16 | BR10 | Given PO-A, when P saves a new delivery with a Surat Jalan file only, then the save is refused with 422 at `documents` and nothing is stored | same | route test |
| AC17 | BR10 | Given a delivery with a Packing List only, when the warehouse opens `Terima Fisik`, then the SJ number, SJ date, and SJ file are still required (final-decision BR24, BR66) | `/qc/incoming/$slug` | UI test + QA black box |
| AC18 | BR11 | Given a shipment saved before the release with one SJ file and no `Terima Fisik`, when P opens the list, then the row shows `Missing PL`; when P edits its reference without adding a Packing List, then the save is refused with 422 at `documents` | `/purchase/tracking` | route test |
| AC19 | BR13 | Given S1 with reference "BL-2027-0001", when P searches "BL-2027-0001" on the PO Tracking list, then PO-A is the only row | same | route test + QA black box |
| AC20 | BR13, BR18 | Given AC19, when P changes the reference to "BL-2027-0002", then the history shows the old and the new value with the actor | `/purchase/tracking/$poSlug` | route test |
| AC21 | BR16 | Given AC2, when P opens the list and the detail, then no QC lot, decision, follow-up, or coverage row changes (row counts and versions equal before and after) | `-` | route test |

QA scope: report needed — black box AC1–AC21, white box BR1–BR18 and the abuse cases
(`docs/qa/README.md`, Full tier). The numbers change with the answers of round 1.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Hide a supplier delay | Revise the ETA forward and back to clear the delay | The first ETA never changes; every revision stays in the history; the delay against the first ETA stays visible | BR7, BR8, S02 | route test | planned |
| AB2 | Double submit | The same ETA revision or delivery save sent twice or in parallel | One effect; the replay returns the first result (tracking change idempotency key) | S11, D14 | route test | planned |
| AB3 | Tampered status or counts | The client sends a tracking status, a card count, or a QC quantity | The contract has no such input field; the server derives every value | BR2, BR4, S10 | contract test | planned |
| AB4 | Cross-scope read | A Local-only reader requests an Import PO, a card count, or a search hit | 404 for the record; the rows and counts exclude it | BR1, BR4, S09 | route test | planned |
| AB5 | Edit after receipt | Change the ETA or documents of a shipment after `Terima Fisik` | 409; nothing changes | BR9, S13 | route test | planned |
| AB6 | Spoofed upload | A Packing List file with a wrong type or size | Refused by the arrival file checks before storage | BR10, S06, S22 | route test | planned |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| H06 | Add fields to the tracking contract as additive optional keys; do not add keys to a `.strict()` response that a deployed client parses (L034) | Old web clients keep working during the release |
| S01, S05 | Apply the PO category scope before rows, counts, search, and child lookups | tracking BR6; AB4 |
| D11, S17 | Keep the change journal append-only; no ETA revision is deleted | BR8; tracking BR21 |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | request §13.1, §16; user 2026-12-27 |
| C2 | Actors, permissions, scope | Clear | `permissions.ts:193-195`; tracking BR6, BR11; no new key |
| C3 | Scope and non-goals | Partial | SCOPES.md (user 2026-12-27); Q3 (menu) open |
| C4 | Rules and examples | Partial | BR1–BR18 draft; Q2, Q4, Q6, Q7 open |
| C5 | Data, lifecycle, delete strategy | Partial | append-only journal; first ETA storage depends on Q4 |
| C6 | States and transitions | Missing | Q1 (PO status rule), Q2 (tracking status derivation) |
| C7 | UX flow and list mode | Missing | Q3 (screen structure), Q8 (list mode, open decision of `AGENTS.md`) |
| C8 | Edge, failure, abuse cases | Partial | AB1–AB6; legacy shipments BR11 depend on Q5 |
| C9 | Integrations and background work | N/A | No job, no sheet, no integration API change; S3 file storage reused |
| C10 | Non-functional, privacy, compliance | Clear | audit journal (S02); bounded lists (D10); no personal data added |
| C11 | Impact on modules and the contract | Partial | QC and coverage read only, unless Q1 option 2 or Q5 option 3; PU1 dependency for Source and Priority |
| C12 | Terminology | Partial | "Belum diputuskan" exists (product-context); new labels (tracking status names, "No. Referensi / BL") wait for Q2, Q6 |
| C13 | Completion signal | Partial | AC1–AC21 draft; final after round 1 |

## Dependencies on other slices

- **PU1 (Draft PO core).** Owns the PO Source badge and the Priority / Non-Priority / Mixed
  derivation from `work_order_priority`, and the Draft PO ETA (`expected_delivery_date`). PU4 reads
  that derivation through the PU1 contract field; it does not derive Priority itself. Proposal: the
  PU4 plan puts the Source and Priority columns after the PU1 contract lock. Until then the column
  shows the existing `PurchaseOrderSource` value.
- **PU3 (Transaction control).** PO revision after `ORDERED` (P07) and split after `ORDERED` (P05)
  change the net ordered quantity and the PO ETA. PU4 reads both from the PO and coverage on each
  request, so it needs no own rule. A PU3 ETA change through amend must also appear as a revision
  in the PU4 ETA history (Q4 option 1).
- **PU5 (Purchase Payment).** The request §20.4 action "Payment" on a `Fully Received` PO links to
  PU5. PU4 keeps the existing payment status display (tracking BR7) and adds nothing.
- **PU6 (Purchase Request Local).** Adds the Source value "Purchase Request" later; PU4 shows
  whatever the PU1 Source field returns.
- **PU2.** No dependency found (draft only).
- **QC module.** Read only. A change to `Terima Fisik` (Q5 option 3) needs the QC rule owner.
- **Forecast.** None, unless Q1 option 2.

Request pending items (request §26) mapped to this slice: P08 → Q5. P05, P07 → PU3 (named above).
No other P item touches PU4.

## Clarifications

### Session 2026-12-27 (round 1, open)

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

## Ready

Not ready. Round 1 waits for the user (Q1–Q8).

## Open questions

- Q1–Q8 above — owner: user, blocks: BR1–BR8, BR10, BR11, BR13, BR6 (Delivery Issue), the screen design.
