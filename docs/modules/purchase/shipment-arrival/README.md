# Purchase — Shipment arrival in one form

Status: implemented (`docs/plans/2026-12-11-qc-arrival-single-form.md`, branch `feature/qc-arrival-single-form`)
Owner modules: backend `apps/api/src/modules/application/purchase/tracking/`, `apps/api/src/modules/application/qc/incoming/`, `apps/api/src/modules/application/qc/attachment/`; contract `packages/shared/src/purchase/tracking/`, `packages/shared/src/qc/incoming/`; frontend `apps/web/src/features/purchase/tracking/`, `apps/web/src/features/qc/incoming/`
Base path: `/api/app/purchase/tracking`, `/api/app/qc/incoming`
Plans: `docs/plans/2026-12-11-qc-arrival-single-form.md`
Changes: [receipt-flow](../receipt-flow/README.md) BR2, BR13; [arrival-document](../../qc/arrival-document/README.md) BR1, BR2, BR12; [tracking](../tracking/README.md) BR10. Keeps arrival-document BR3, BR4 (SJ at `Terima Fisik`), BR13–BR21.

## Purpose

Purchasing records a supplier shipment once. The shipment form (`Tambah Pengiriman`) holds the
items and quantities of the packing list and every shipping document. When the shipment has a
document, QC sees it as an incoming that waits for the goods. The warehouse receives it at
`Terima Fisik`. `Tandai Tiba` no longer exists.

## Problem and impact

- Problem: Purchasing enters one delivery twice in PO Tracking. First `Tambah Pengiriman`
  (items, quantities, reference, ship date, ETA). Then `Tandai Tiba` (arrival date, destination,
  SJ or Packing List file, SJ number and date). The second form repeats the first, and the
  arrival date is a fact of the warehouse, not of Purchasing. Who: Purchasing staff. Source:
  user, 2026-12-11 ("jadi 2x kerja ... purchase pun tidak perlu input 2x").
- Outcome: one Purchasing form per shipment. The warehouse confirms the arrival at
  `Terima Fisik`, where the arrival date comes from. The PO Tracking list shows ETA, ATA, and a
  delay alert.
- Success signal: no PO Tracking screen has a `Tandai Tiba` action. Every QC incoming made after
  the release comes from a shipment save with at least one document. The ATA of a shipment
  equals the date of its `Terima Fisik`.
- Non-goals: a Berita Acara (BA) for QC mistakes after `Terima Fisik` with a Purchasing approval
  (separate feature, Q5); a shipment cancel or delete (Q6); OCR of documents; the forecast Open PO
  rules (arrival-document BR6, BR16, BR21 stay).
- Affected data: `purchase_tracking_shipments` (documents link, note, arrival date meaning),
  `qc_incomings` created from a shipment, `qc_attachments` of those incomings, tracking change
  rows, a new PO-level tracking remark (`Keterangan`).
- Problem 2 (added 2026-12-11): Purchasing has no place in PO Tracking to write a free remark
  per open PO (status, issues, agreements with the supplier). Source: user, 2026-12-11 ("di PO
  Open juga harusnya ada catatan atau deskripsi ... keterangan, issues dan lainnya").

## Codebase findings

Exists:
- Shipment create and edit are JSON routes `POST /:poSlug/shipments` and
  `PATCH /:poSlug/shipments/:shipmentSlug` with a 256 KB limit
  (`apps/api/src/modules/application/purchase/tracking/tracking.route.ts:37-41, 90-113`). Fields:
  `transport_method`, `reference?`, `shipped_on?`, `eta_date?`, `items[]`, `reason?`, and
  `expected_revision` on edit (`packages/shared/src/purchase/tracking/tracking.schema.ts:182-216`).
- `PurchaseTrackingShipment` has no status column; shipped and arrived come from `shipped_on`
  and `arrived_on` (`apps/api/prisma/schema.prisma:2183-2209`). A shipment without `shipped_on`
  is planned and adds nothing to the shipped quantity (`docs/modules/purchase/tracking/data.md:31`).
  No note column exists.
- `Tandai Tiba`: `POST /:poSlug/shipments/:shipmentSlug/arrival`, multipart (`payload`,
  `sj_files`, `packing_list_files`), keys `purchase:tracking:read`, `purchase:tracking:write`,
  and in the service the PO category `receive` key and `qc:incoming:create`
  (`tracking.route.ts:98-105`, `tracking.service.ts:786-791`). It sets `arrived_on`, fills an
  empty `shipped_on`, and creates the incoming (`tracking.service.ts:903-968`;
  `qc/incoming/internal/incoming-arrival.shared.ts:310-393`: `coverage_rule: "DIRECT"`,
  `sj_document_required: true`, status `AWAITING_RECEIPT`). Idempotency: tracking change rows
  `[po_id, actor_id, idempotency_key]` plus a Redis arrival lock (`tracking.service.ts:405-417`,
  `incoming-arrival-lock.shared.ts:53`).
- File checks: 1–5 files, at most 5 Packing List files, 50 MB each, 100 MB in total, PDF, JPEG,
  PNG, WebP (`qc/incoming/internal/incoming-arrival-files.shared.ts:39-103`).
- After arrival, a shipment edit of `items` or `shipped_on` answers 409
  `SHIPMENT_ALREADY_ARRIVED`; transport, reference, and ETA stay editable
  (`tracking.service.ts:702-705`; web `tracking-shipment-form-body.tsx:91-92`). The edit never
  changes the incoming.
- QC `PATCH /qc/incoming/:slug` (`qc:incoming:create`) can replace the items and the SJ data of
  an `AWAITING_RECEIPT` incoming and has no check for a linked shipment
  (`qc/incoming/incoming.service.ts:789-858`).
- QC cancel `POST /qc/incoming/:slug/cancel` (`qc:incoming:cancel`) works on `AWAITING_RECEIPT`
  only, then `reopenArrivalShipment` clears `arrived_on` and unlinks the shipment
  (`incoming.service.ts:879-891`, `incoming-arrival.shared.ts:404-418`). The web shows it at
  `apps/web/src/features/qc/incoming/components/incoming-detail.tsx:75`.
- `Terima Fisik` (`POST /qc/incoming/:slug/receive`, `qc:incoming:receive`) is multipart. It
  requires `received_on`, `sj_number`, `sj_date`, and one active Surat Jalan file; the quantity
  per item may differ from the shipment quantity within the over-receipt guard
  (`incoming.service.ts:933-1180`, `incoming/internal/incoming-receive.shared.ts:10-17`).
- Arrival room: `arrivalRoomQty = max(open − active_incoming − uncounted, 0)`, where
  `active_incoming` sums `AWAITING_RECEIPT` incomings
  (`purchase/internal/purchase.coverage.shared.ts:157-164, 230-231`). Shippable quantity =
  arrival room − open shipments, and an open shipment is one with `arrived_on = null`
  (`tracking.shared.ts:135-138`, `tracking.service.ts:193-207`).
- Overdue: a shipment is open while `arrived_on` is null; `overdue_days` and the PO row flag
  `OVERDUE_ARRIVAL` come from the earliest open ETA (`tracking.shared.ts:46-63, 231-258`,
  `tracking.service.ts:224-229`). The list shows the flag in "Perlu Tindak Lanjut" and has no
  ETA or ATA column (`apps/web/src/features/purchase/tracking/components/tracking-list.tsx:36-99`).
- DB check `arrived_on >= shipped_on`
  (`apps/api/prisma/migrations/20261120130000_purchase_order_tracking/migration.sql:147`).
  One shipment has at most one incoming: `qc_incomings.tracking_shipment_id` unique
  (`schema.prisma:3136, 3175`).
- `POST /qc/incoming` always answers 409 `ARRIVAL_VIA_TRACKING`
  (`qc/incoming/incoming.controller.ts:44-48`).
- PO `notes` (`Catatan PO`, max 1,000 at draft) exists on the PO
  (`packages/shared/src/purchase/po/po.schema.ts:115`); an amend refuses a `notes` change
  (`po.schema.test.ts:257`). [Likely] it prints on the PO for the supplier, so it is not a place
  for internal issues. PO Tracking has a `blocker_note` per PO Item (max 500) in the supplier
  production update (`tracking.schema.ts:146`, `schema.prisma` `PurchaseTrackingProduction`). No
  PO-level tracking remark exists.
- Term inventory "Tandai Tiba" (case-insensitive, production source): 22 files in
  `apps/web/src`, `apps/api/src`, `packages/shared/src`. Tests on the arrival route: 4 files;
  tests and fixtures that call the arrival service: about 18 files.

Affected callers (inventory 2026-12-11, `grep -rl` in `apps/` and `packages/`):
- Arrival route and service (removed by BR9): `purchase/tracking/tracking.route.ts`,
  `tracking.controller.ts`, `tracking.service.ts` (`runArriveShipment`, `storeAndArrive`,
  `executeArrival`, `assertArrivalAllowed`); contract `RequestPurchaseTrackingArrivalSchema` and its
  test (`packages/shared/src/purchase/tracking/tracking.schema.ts`, `tracking.schema.test.ts`);
  web `tracking.service.ts`, `use.tracking.ts` (`useFormTrackingArrival`),
  `tracking-arrival-form.schema.ts`, `components/tracking-arrival-sheet.tsx`,
  `components/tracking-shipments-section.tsx`, `components/tracking-shipment-card.tsx`.
- `reopenArrivalShipment` (removed with QC cancel for shipment incomings, BR10):
  `qc/incoming/internal/incoming-arrival.shared.ts:404`, its only caller
  `qc/incoming/incoming.service.ts:885`.
- `createArrivalIncoming` callers: `purchase/tracking/tracking.service.ts`,
  `qc/incoming/internal/incoming-arrival.shared.ts`, `incoming-arrival-files.shared.ts`.
- Tests that call the arrival route or service: API `test/purchase/tracking/{tracking.arrival,
  tracking.routes, tracking.routes.limits, tracking.quantities, tracking.shippable,
  tracking.arrival-files}.test.ts`, `test/forecast/rm/rm-open-po.received.test.ts`,
  `test/qc/incoming/{incoming.arrival, incoming.coverage, incoming.count-over-receipt-rows,
  incoming.count-correction.coverage, incoming.direct-destination, incoming.direct-receive,
  incoming.reject-followup}.test.ts`; web `test/purchase/tracking/{tracking.arrival.service,
  tracking-arrival-form, use.tracking-arrival, tracking-arrival-sheet,
  tracking-shipments-arrival}.test.*`.
- Fixtures that build incomings through the arrival service and move to the shipment save:
  `test/qc/incoming/{incoming.fixture, incoming.direct.fixture, incoming.coverage.fixture,
  incoming.sampling-plan.fixture}.ts`, `test/purchase/po/reject-followup.fixture.ts`.

Reuse:
- The arrival file checks, storage, hash, and cleanup (`incoming-arrival-files.shared.ts`).
- `createArrivalIncoming`, `resolveArrivalDestinations`, `assertArrivalRoom`, and the arrival lock.
- `ArrivalFileAreaField` and `ArrivalFiles` (`apps/web/src/features/qc/incoming/components/arrival-files.tsx`).
- The tracking change rows for history and idempotency.

Not found:
- A shipment note, a shipment cancel or delete endpoint, an ETA or ATA list column.

Practice:
- Practice: the supplier sends an advance shipping notification; the buyer creates an inbound
  delivery from it before the goods arrive, and the warehouse posts the goods receipt against
  that inbound delivery. The arrival is the goods receipt, not a separate step. Source: SAP Help,
  "Inbound Delivery" and "Shipping Notification"
  (https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE → Logistics Execution → Inbound Delivery). [Likely]
- Practice: ATA (actual time of arrival) is recorded when the goods arrive at the receiving
  site; a delay is ETA passed without an ATA. The user confirmed it for this ERP (Q3).

Recommendation: move the document part of `Tandai Tiba` into the shipment form, create the
incoming at the first save with a document, and take the arrival date from `Terima Fisik`.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Purchasing | Create or edit a shipment without documents | `purchase:tracking:read` + `purchase:tracking:write` (unchanged) | PO category read grant | planned |
| Purchasing | Save a shipment with documents (creates or changes the incoming) | the keys above + `qc:incoming:create` + PO category `receive` (the keys of `Tandai Tiba` today) | PO category grant | planned |
| Warehouse (QC) | `Terima Fisik`, completes the SJ data | `qc:incoming:receive` (unchanged) | PO category receive grant | planned |

No new permission key. A system position passes every permission check.

## Scope

In scope:
- Documents, SJ number and date, destination warehouse, and a note in the shipment form.
- The incoming is created and kept in sync by the shipment save.
- Removal of `Tandai Tiba` (screen and endpoint) and of QC `Batal` for incomings from a shipment.
- ATA from `Terima Fisik`; ETA, ATA, and the delay alert on the PO Tracking list and the QC list.
- One editable PO-level remark (`Keterangan`) in PO Tracking, on the detail and the list.

Out of scope:
- BA for QC mistakes after `Terima Fisik` with a Purchasing approval (Q5: separate feature).
- A shipment cancel or delete (Q6).
- The forecast Open PO and the PO Open quantity rules (unchanged).

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | The shipment form holds 0–5 documents, each of type Surat Jalan or Packing List, plus an optional SJ number and SJ date. The file limits of arrival-document BR1 apply. | User D1, D2 | contract, form, service | implemented |
| BR2 | The first save that leaves a shipment with at least one active document creates its QC incoming (`AWAITING_RECEIPT`, direct receipt) with the shipment items and quantities. A shipment without a document creates no incoming and is not shown in QC. | User Q1 | service, DB | implemented; superseded for PO Tracking shipments by termin-tracking BR36 (every save needs a document and a destination) |
| BR3 | A save that leaves a shipment with at least one document requires the ship date (`Tanggal Kirim`) and a destination warehouse (arrival-document BR12, BR13). A shipment without documents keeps them optional. | User Q8; arrival-document BR12 | contract, form, service | implemented; superseded for PO Tracking shipments by termin-tracking BR36 (every save needs a document and a destination) |
| BR4 | A save that creates or changes an incoming needs `qc:incoming:create` and the PO category `receive` grant, in addition to the tracking write keys. Without them, the save is refused and nothing is stored. | `tracking.service.ts:786-791` (keys of `Tandai Tiba`) | service | implemented |
| BR5 | Until `Terima Fisik`, a shipment edit of items, quantities, ship date, ETA, destination, SJ data, or documents changes its incoming in the same transaction. | User Q2 | service | implemented |
| BR6 | After `Terima Fisik`, the items, quantities, ship date, ETA, destination, SJ data, and documents of the shipment are locked. Transport, reference, and note stay editable. | User Q2; S13 posted record; ASSUMPTION A4 | service, form | implemented |
| BR7 | Before `Terima Fisik`, a document delete that leaves the shipment with no active Surat Jalan or Packing List is refused. | arrival-document BR5 | service, DB, form | implemented |
| BR8 | QC `PATCH /qc/incoming/:slug` is refused for an incoming linked to a shipment. Purchasing changes it through the shipment; the warehouse completes the SJ data at `Terima Fisik`. | User Q2 (one owner) | service | implemented |
| BR9 | `Tandai Tiba` does not exist: no action on any screen and no arrival endpoint. | User D1 | route, UI | implemented |
| BR10 | QC cannot cancel an incoming linked to a shipment, also one created before the release. | User Q5 | service, UI | implemented |
| BR11 | No shipment cancel or delete exists. When the supplier delays or stops a shipment, Purchasing changes the ship date or ETA with a note. | User Q6 | - (no endpoint) | implemented |
| BR12 | The note (`Catatan`) of a shipment is required when a save changes an existing ship date or ETA. The change history keeps the old value, the new value, and the note. Otherwise the note is optional. | User Q6, Q9; tracking BR20, BR21; ASSUMPTION A1 | contract, form, service | implemented |
| BR13 | Each quantity counts once in the arrival room and the shippable quantity: a shipment with an incoming counts only in the active incoming quantity, not as an open shipment. | receipt-flow BR5, tracking BR31; finding `tracking.shared.ts:135-138` | service | implemented |
| BR14 | `Terima Fisik` shows the shipment documents and prefills the SJ number and SJ date. A missing SJ number, SJ date, or SJ file is still required there (arrival-document BR3, BR4). | User D2 | form, service | implemented |
| BR15 | The receive date of `Terima Fisik` is not before the ship date of the shipment. | DB check `migration.sql:147`; ASSUMPTION A3 | service | implemented |
| BR16 | The ATA of a shipment is the receive date of its `Terima Fisik`, for every shipment, old ones included. A shipment is open until `Terima Fisik`. The old `Tandai Tiba` date stays in the change history. | User Q3, Q11 | service, data | implemented |
| BR17 | An open shipment whose ETA is before today is late by (today − ETA) days. The shipment card, the PO Tracking list ("Perlu Tindak Lanjut"), and the QC list show "Terlambat N hari". | User Q3, Q10; tracking BR5 | service, UI | implemented |
| BR18 | The PO Tracking list shows two columns: ETA = the earliest ETA of the open shipments of the PO; ATA = the latest receive date of its shipments. A missing value shows "-". | User Q7 | service, UI | implemented |
| BR19 | The QC list shows an `AWAITING_RECEIPT` incoming from a shipment with the status label "Dalam Perjalanan" and an ETA column. `Terima Fisik` stays available at any time. | User Q10 | UI, contract | implemented |
| BR20 | An incoming created by `Tandai Tiba` before the release that waits for `Terima Fisik` follows BR5–BR8, BR10, and BR14 from the release on. | ASSUMPTION A2 | service | implemented |
| BR21 | Each PO in PO Tracking has one editable remark `Keterangan` (0–1,000 characters) that Purchasing writes with `purchase:tracking:write`. A save replaces the old text; the change history keeps the old and the new text. It is separate from `Catatan PO`. | User Q12; ASSUMPTION A5 | contract, service, form | implemented |
| BR22 | `Keterangan` follows the tracking write rules: editable on an active PO; on a completed PO only with a correction note (tracking BR20); read-only on a cancelled PO (tracking BR23). | tracking BR20, BR23 | service, form | implemented |
| BR23 | The PO Tracking detail shows `Keterangan` in its own section; the PO Tracking list shows it in one line, and the full text opens on demand. | User Q13 | UI | implemented |

## Acceptance criteria

Example PO-A: PO Import, item RM-1 ordered 100 kg, status `ORDERED`, no shipment. Purchasing user
P has `purchase:tracking:read`, `purchase:tracking:write`, `qc:incoming:create`, and the Import
`receive` grant. Warehouse user W has `qc:incoming:receive` and the Import receive grant. Today is
2026-12-15. Destination warehouse "Gudang RM" (STANDARD, RAW_MATERIAL).

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR2 | Given PO-A, when P saves shipment SH-01 with RM-1 60 kg, ETA 2026-12-20, and no document, then SH-01 exists, no QC incoming exists, and the QC list does not show SH-01. | PO Tracking detail → `Tambah Pengiriman` | route test + QA black box |
| AC2 | BR1, BR2, BR3 | Given AC1, when P edits SH-01 and adds one Packing List PDF, ship date 2026-12-12, and destination Gudang RM, then one incoming in `AWAITING_RECEIPT` exists for SH-01 with RM-1 60 kg and one Packing List file. | same | route test + QA black box |
| AC3 | BR3 | Given PO-A, when P saves a new shipment with one Packing List file and no ship date, then the save is refused with a field error on `Tanggal Kirim`, and no shipment and no incoming exist. | same | route test + QA black box |
| AC4 | BR1 | Given PO-A, when P saves a shipment with 6 files, then the save is refused with 422 and nothing is stored. | same | route test |
| AC5 | BR4 | Given user P2 with the tracking keys but without `qc:incoming:create`, when P2 saves a shipment with one file, then the save is refused with 403 and no shipment, file, or incoming exists. | same | route test |
| AC6 | BR4 | Given P2 of AC5, when P2 saves a shipment without documents, then it is saved. | same | route test |
| AC7 | BR5 | Given AC2, when P changes RM-1 to 50 kg, then SH-01 and its incoming both show 50 kg and the incoming stays `AWAITING_RECEIPT`. | same; `/qc/incoming/$slug` | route test + QA black box |
| AC8 | BR5, BR13 | Given AC2 (incoming 60 kg), when P opens `Tambah Pengiriman` for PO-A, then "Sisa dapat dikirim" for RM-1 is 40 kg (not 100 kg and not −20 kg). | PO Tracking detail | route test + QA black box |
| AC9 | BR6 | Given AC2 after W received SH-01, when P changes RM-1 to 50 kg, then the save is refused with 409 and SH-01 keeps 60 kg. | PO Tracking detail | route test |
| AC10 | BR6 | Given AC9, when P changes only the reference, then the save succeeds. | same | route test |
| AC11 | BR7 | Given AC2 (one Packing List file only), when P deletes that file, then the delete is refused with the message that one SJ or Packing List file must stay. | same | route test + QA black box |
| AC12 | BR8 | Given AC2, when a client calls `PATCH /qc/incoming/<slug of SH-01 incoming>` with new items, then the request is refused with 409 and the incoming keeps 60 kg. | `-` | route test |
| AC13 | BR9 | Given SH-01 of AC1, when P opens the shipment card, then no `Tandai Tiba` action exists; a call to `POST .../shipments/<SH-01>/arrival` answers 404. | PO Tracking detail | UI test + route test + QA black box |
| AC14 | BR10 | Given AC2, when W opens the incoming of SH-01, then no `Batal` action exists; a call to `POST /qc/incoming/<slug>/cancel` answers 409. | `/qc/incoming/$slug` | UI test + route test + QA black box |
| AC15 | BR11, BR12 | Given AC2 (ETA 2026-12-20), when P changes the ETA to 2026-12-27 without a note, then the save is refused with a field error on `Catatan`. | PO Tracking detail | route test + QA black box |
| AC16 | BR12 | Given AC15, when P changes the ETA to 2026-12-27 with note "Kapal ditunda supplier", then the save succeeds and the history shows 2026-12-20 → 2026-12-27 with that note. | same → Riwayat Perubahan | route test + QA black box |
| AC17 | BR12 | Given AC1 without an ETA, when P sets the ETA to 2026-12-20 for the first time without a note, then the save succeeds. | same | route test |
| AC18 | BR14 | Given AC2 (Packing List only, no SJ data), when W opens `Terima Fisik`, then the dialog lists the Packing List file and asks for the SJ number, SJ date, and SJ file. | `/qc/incoming/$slug` → `Terima Fisik` | UI test + QA black box |
| AC19 | BR14 | Given AC2 saved with one SJ file, SJ number `SJ-01`, and SJ date 2026-12-12, when W opens `Terima Fisik`, then the dialog shows `SJ-01` and 2026-12-12 and needs no new file. | same | UI test + QA black box |
| AC20 | BR15 | Given AC2 (ship date 2026-12-12), when W receives SH-01 with receive date 2026-12-11, then the receive is refused with a field error on the receive date. | same | route test |
| AC21 | BR16 | Given AC2, when W receives SH-01 on 2026-12-15, then the shipment card shows "Tiba" with ATA 2026-12-15 and the PO Tracking list ATA shows 2026-12-15. | PO Tracking detail and list | route test + QA black box |
| AC22 | BR16 | Given a shipment marked arrived by `Tandai Tiba` on 2026-12-09 before the release and not received yet, when P opens the PO after the release, then the shipment is open with no ATA, and the history still shows the 2026-12-09 arrival. | same | migration or service test |
| AC23 | BR17 | Given AC2 with ETA 2026-12-12 and no `Terima Fisik`, when P opens the PO Tracking list on 2026-12-15, then the PO row shows "Terlambat 3 hari". | `/purchase/tracking` | route test + QA black box |
| AC24 | BR17, BR19 | Given AC23, when W opens the QC list, then the incoming of SH-01 shows "Dalam Perjalanan", ETA 2026-12-12, and "Terlambat 3 hari". | `/qc/incoming` | UI test + QA black box |
| AC25 | BR18 | Given PO-A with SH-01 (ETA 2026-12-20, open) and SH-02 (ETA 2026-12-18, open), and SH-00 received on 2026-12-10, when P opens the PO Tracking list, then ETA shows 2026-12-18 and ATA shows 2026-12-10. | `/purchase/tracking` | route test + QA black box |
| AC26 | BR20 | Given an incoming created by `Tandai Tiba` before the release, in `AWAITING_RECEIPT`, when P changes its shipment quantity, then the incoming changes too; QC cannot cancel it. | PO Tracking detail; `/qc/incoming/$slug` | route test |
| AC27 | BR2 | Given two parallel saves of SH-01 of AC1, each adding one file, when both commit, then SH-01 has exactly one incoming. | `-` | route test (race) |
| AC28 | BR21 | Given PO-A without a remark, when P saves `Keterangan` "Supplier minta DP 30% sebelum kirim", then the detail and the list show that text. | PO Tracking detail and list | route test + QA black box |
| AC29 | BR21 | Given AC28, when P replaces it with "DP sudah dibayar 2026-12-14", then the detail shows the new text and the history shows the old and the new text. | PO Tracking detail → Riwayat Perubahan | route test + QA black box |
| AC30 | BR21 | Given PO-A, when P saves a remark of 1,001 characters, then the save is refused with a field error and the old remark stays. | same | route test |
| AC31 | BR21 | Given a user with `purchase:tracking:read` only, when the user saves a remark, then the request answers 403 and the detail shows no edit action. | same | route test + UI test |
| AC32 | BR22 | Given a cancelled PO, when P opens its tracking detail, then `Keterangan` is read-only; a save request answers 409. | same | route test |
| AC33 | BR22 | Given a completed PO, when P saves a remark without a correction note, then the save is refused with a field error on the note. | same | route test |
| AC34 | BR23 | Given PO-A with the AC28 remark, when P opens the PO Tracking list, then the row shows the remark in one line and opens the full text on click. | `/purchase/tracking` | UI test + QA black box |

QA scope: report needed: black box AC1–AC3, AC7, AC8, AC11, AC13–AC16, AC18, AC19, AC21, AC23–AC25, AC28, AC29, AC34;
white box BR1–BR23 (`docs/qa/README.md`: team mode).

## Abuse cases

| ID | Abuse | Guard | Rule |
|---|---|---|---|
| X1 | A user with tracking write only attaches a file to create a QC incoming and lower the arrival room | `qc:incoming:create` + PO category `receive` checked before any file is read | BR4, S01 |
| X2 | A double submit of a shipment save with files creates two incomings or stores files twice | idempotency key with the file hashes in the request hash; unique `tracking_shipment_id`; the arrival lock | BR2, S11, D14 |
| X3 | Purchasing raises a quantity while the warehouse runs `Terima Fisik` on the same incoming | row lock on the incoming in both paths; the edit re-checks the status `AWAITING_RECEIPT` and the revision | BR5, BR6, D13 |
| X4 | A client edits a received shipment to change posted quantities or documents | status check in the service; no client value decides it | BR6, S13 |
| X5 | A client bypasses the shipment and edits the incoming through QC `PATCH` | refusal for incomings linked to a shipment | BR8 |
| X6 | An oversized or spoofed upload | count, size, total, and content sniffing of the arrival file checks; body limit before parse | BR1, S06, S22 |
| X7 | Moving the ETA forward and back to hide a delay | every date change needs a note and stays in the history | BR12, S02 |
| X8 | A user overwrites the PO remark to hide an issue | every save stays in the change history with the actor | BR21, S02 |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-12-11 |
| C2 | Actors, permissions, scope | Clear | `tracking.service.ts:786-791`; no new key |
| C3 | Scope and non-goals | Clear | Q5, Q6 |
| C4 | Rules and examples | Clear | BR1–BR23, AC1–AC34 |
| C5 | Data, lifecycle, delete strategy | Clear | Q6 (no delete), Q11 (no data removed) |
| C6 | States and transitions | Clear | Q1, Q2, Q5; status enum unchanged |
| C7 | UX flow and list mode | Clear | Q7, Q10; lists keep their present mode |
| C8 | Edge, failure, abuse | Clear | Abuse cases X1–X7 |
| C9 | Integrations and background work | Clear | S3 storage reused; no job; integration API reads coverage only |
| C10 | Non-functional, audit, invariants | Clear | file limits; history rows; BR13 count once |
| C11 | Impact on modules and contract | Clear | findings; tracking and QC incoming contracts change |
| C12 | Terminology | Clear | "Dalam Perjalanan", "ETA", "ATA" approved (Q7, Q10); "Catatan" (catatan-term); "Keterangan" for the PO remark (A5) |
| C13 | Completion signal | Clear | AC table |

## Clarifications

### Session 2026-12-11

- D1 → The shipment form is one form with the items, quantities, and all documents. `Tandai Tiba`
  is removed; a shipment save creates the QC incoming; `Terima Fisik` stays in QC.
- D2 → At least one document (SJ or Packing List) creates the incoming. SJ number, date, and file
  are optional at the shipment; the warehouse completes them at `Terima Fisik`.
- Q1 When is the incoming created? → At the first save with at least one document; planned
  shipments without documents stay in Tracking only.
- Q2 May Purchasing edit after the incoming exists? → Yes, until `Terima Fisik`; the edit changes
  the incoming. QC `PATCH` of such an incoming is refused.
- Q3 Where does the arrival date come from? → `Terima Fisik`. A late shipment shows a delay
  alert, also on the PO Tracking list with ETA and ATA.
- Q4/Q5 QC `Batal`? → Removed for incomings from a shipment. A BA for QC mistakes after
  `Terima Fisik` with a Purchasing approval is a separate feature.
- Q6 Supplier stops or delays a shipment? → No cancel; Purchasing changes the dates and writes a note.
- Q7 ETA and ATA per PO row? → ETA = earliest ETA of open shipments; ATA = latest receive date.
- Q8 Ship date required with documents? → Yes.
- Q9 When is the note required? → When the ship date or the ETA changes.
- Q10 QC list for goods on the way? → Label "Dalam Perjalanan" with ETA and the delay alert.
- Q11 Old arrivals? → Every shipment reads its ATA from `Terima Fisik`; the old date stays in history.
- Q12 PO remark for open POs (description, issues)? → One editable field per PO; the history
  keeps old values.
- Q13 Where is it shown? → The PO Tracking detail (edit) and the list (one line).
- ASSUMPTION A1 → "Changes" means an existing non-null date gets another value; setting a date
  the first time needs no note. [Guessing]
- ASSUMPTION A2 → Incomings from `Tandai Tiba` that wait for `Terima Fisik` follow the new edit
  and cancel rules (BR20). [Guessing]
- ASSUMPTION A3 → The receive date is not before the ship date, as the present DB check for the
  arrival date. [Likely]
- ASSUMPTION A4 → After `Terima Fisik` the ETA is locked too; it has no meaning after the
  arrival. [Guessing]
- ASSUMPTION A5 → The PO remark is named `Keterangan` (to differ from `Catatan PO` and the
  shipment `Catatan`), with at most 1,000 characters, as `Catatan PO`. [Guessing]

## Ready

Ready: 2026-12-11, user (Mikael Aditya N, SA). BR21–BR23 were added after the Ready answer, from the
user request of the same session (Q12, Q13). Next: SA writes the `ui.md` requirements (`feature-design` step 6 part A).

## Change 2026-12-27 (PU4 tracking-simplify; planned (docs/plans/2026-12-28-purchase-tracking-delivery.md))

[tracking-simplify](../tracking-simplify/README.md) (slice PU4) changes these rules. Its docs are the design.

| Item | Change | PU4 rule | Status |
|---|---|---|---|
| BR1 | The shipment form holds 1–5 Packing List files. The Surat Jalan type, `Nomor SJ`, and `Tanggal SJ` leave the form. The API keeps accepting the SJ fields for old clients (PU4 design choice D4). | BR10 | planned (docs/plans/2026-12-28-purchase-tracking-delivery.md) |
| Save rule (termin-tracking BR36) | Every save before `Terima Fisik` needs at least one active Packing List, for every PO category; else 422 at `documents`. | BR10, BR11 | planned (docs/plans/2026-12-28-purchase-tracking-delivery.md) |
| BR7 | Before `Terima Fisik`, a delete that leaves the shipment without an active Packing List is refused (service and the DB function `qc_arrival_delivery_note_document_check`, body replaced; its three constraint triggers stay). | BR11 | planned (docs/plans/2026-12-28-purchase-tracking-delivery.md) |
| BR12 | The note of a ship date or transit days change is also the reason of the shipment ETA revision; the PU4 ETA history shows it. | BR8 | planned (docs/plans/2026-12-28-purchase-tracking-delivery.md) |
| BR14 | Unchanged: `Terima Fisik` prefills a stored SJ number and date and still requires the SJ data (final-decision BR24, BR66). | BR10 | unchanged |
| Reference | Labeled `No. Referensi / BL` on the form, the shipment card, and PO Delivery. | BR13 | planned (docs/plans/2026-12-28-purchase-tracking-delivery.md) |
