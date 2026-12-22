# QC Incoming — arrival document and forecast Open PO at physical receipt

> 2026-12-15 (S4-2 scope addition, discovery, Ready PENDING): for item lines, [po-qc-items](../../purchase/po-qc-items/README.md) overrides BR12–BR15 (destination = the main RM or main FG Warehouse; `Terima Fisik` posts GOOD at the QC Warehouse, and the new `Penyerahan` moves it to the destination) and BR17–BR19 (the QC Warehouse replaces the destination). BR16 holds; BR21 holds with the QC Warehouse as the stock location. Old `rm_id` rows keep this flow (po-qc-items BR3). Status of this revision note: implemented for the receipt, count, decision, goods issue, and `Penyerahan` parts ([S4-2b](../../../plans/2026-12-15-item-s4-2b-qc-warehouse.md)); release, disposal, and opname at the QC Warehouse stay planned ([S4-2c](../../../plans/2026-12-15-item-s4-2c-qc-warehouse-reject.md)).
>
> 2026-12-14: the QC handover (Penyerahan RM) was removed from the code ([plan](../../../../docs/plans/2026-12-14-remove-qc-handover.md)). Text below about the handover is history.

Status: implemented, parts A and B (`docs/plans/2026-12-10-po-arrival-document-open-po.md`, branch `bugfix/po-arrival-document-open-po`)
Owner modules: backend `apps/api/src/modules/application/purchase/tracking/`, `apps/api/src/modules/application/qc/incoming/`, `apps/api/src/modules/application/qc/attachment/`, `apps/api/src/modules/application/forecast/`; contract `packages/shared/src/purchase/tracking/`, `packages/shared/src/qc/incoming/`; frontend `apps/web/src/features/purchase/tracking/`, `apps/web/src/features/qc/incoming/`
Base path: `/api/app/purchase/tracking`, `/api/app/qc/incoming`, `/api/app/forecast/rm`
Plans: `docs/plans/2026-12-10-po-arrival-document-open-po.md` (written by `feature-plan`)
Changes: [`arrival-sj-document`](../arrival-sj-document/README.md) BR1, BR4, BR6; [`receipt-flow`](../../purchase/receipt-flow/README.md) is unchanged; [`handover-to-fg`](../handover-to-fg/README.md) BR10 gets a forecast Open PO that excludes received quantity.

## Purpose

Purchasing marks a supplier shipment arrived (`Tandai Tiba`) with the document it holds: a
Surat Jalan (SJ) or a Packing List. The warehouse holds the paper SJ when the goods arrive, so
the warehouse completes the SJ number, the SJ date, and the SJ file at `Terima Fisik`. The RM
Recommendation stops counting received goods twice: the forecast Open PO falls at `Terima Fisik`.

## Problem and impact

- Problem 1: `Tandai Tiba` requires a Surat Jalan file, an SJ number, and an SJ date. Purchasing
  often holds only the Packing List. The SJ comes with the goods to the warehouse. Who: the
  Purchasing user who marks the shipment arrived.
- Problem 2: between `Terima Fisik` and the QC count, the RM Recommendation counts the same
  quantity twice: in the Open PO and in "Di QC". The Recommendation is too low until QC counts.
  Who: the planner who reads the RM Recommendation and creates the PO.
- Problem 3: Forecast Discontinue counts stock and Open PO but not "Di QC". After the QC count,
  the counted quantity leaves the Open PO and is not in the operational stock until `Penyerahan
  RM`, so the Discontinue Recommendation is too high in that window.
- Outcome: Purchasing marks an arrival with an SJ or a Packing List file. The warehouse completes
  the SJ data at `Terima Fisik`. Every forecast supply counts a received quantity once.
- Success signal: no `Tandai Tiba` is refused for a missing SJ file when a Packing List is
  attached; no QC incoming reaches `QUANTITY_CHECK` without an SJ number, an SJ date, and an
  active SJ file; for any RM, forecast Open PO + "Di QC" equals the PO open quantity plus the
  QC stock, with no overlap.
- Non-goals: the Purchase, Tracking, and QC Incoming Open quantity (receipt flow BR3, BR4: it
  falls at the QC count); reading quantities from the files (OCR); the FG forecast.
- Problem 4 (added 2026-12-10): the tracking screens say "Pelacakan PO". The user calls the screen "PO Tracking".
- Problem 5 (added 2026-12-10): on the PO tracking detail, the `DataTable` header row covers the sticky page header (screenshot of the user, PO `POI20261205001`): the section link "Item PO" is hidden.
- Affected data: `qc_incomings.sj_number`, `qc_incomings.sj_date`, the arrival attachment
  document type rule (DB trigger), the forecast Open PO reads.

## Codebase findings

Exists:
- `Tandai Tiba` request: `sj_files` 1–5 and `packing_list_files` 0–4, required `sj_number` and
  `sj_date` (`packages/shared/src/purchase/tracking/tracking.schema.ts:219-233`).
- SJ file check at arrival: `apps/api/src/modules/application/qc/incoming/internal/incoming-arrival-files.shared.ts:40`
  (`sj_files.length === 0` → `QC_SJ_DOCUMENT_REQUIRED`), called from `purchase/tracking/tracking.service.ts:837`.
- Arrival create sets `sj_document_required: true` (`incoming-arrival.shared.ts:171`) and builds
  each file title from the SJ number (`incoming-arrival.shared.ts:198`).
- DB constraint trigger: a commit with `sj_document_required = true` and no active
  `SURAT_JALAN` file is refused; the flag cannot go from true to false
  (`apps/api/prisma/migrations/20261122140000_qc_arrival_sj_document/migration.sql:21-87`).
- Delete guard: the last active SJ file of an incoming cannot be deleted
  (`apps/api/src/modules/application/qc/attachment/attachment.service.ts:263-268`); deletes are
  allowed only in `AWAITING_RECEIPT` (`attachment.service.ts:259`). The web hides delete on the
  last SJ file (`apps/web/src/features/qc/attachment/components/attachment-list.tsx:69-70`).
- `qc_incomings.sj_number` and `sj_date` are NOT NULL (`apps/api/prisma/schema.prisma:3137-3138`).
  The response DTOs are non-null (`packages/shared/src/qc/incoming/incoming.schema.ts:68, 414-415`;
  `packages/shared/src/qc/handover/handover.schema.ts:161-162`).
- `Terima Fisik`: `POST /qc/incoming/:slug/receive`, key `qc:incoming:receive`, moves
  `AWAITING_RECEIPT` → `QUANTITY_CHECK` (`qc/incoming/incoming.service.ts:962`). It refuses a
  receive date before the SJ date (`incoming.service.ts:851`). It has no file check.
- Physical receipt posts the lot quantity to HOLD on the QC warehouse (`incoming.service.ts:913`).
  A COUNT incoming earns PO coverage only at the QC count
  (`apps/api/src/modules/application/purchase/internal/purchase.coverage.shared.ts:14-17`).
- `PATCH /qc/incoming/:slug` already accepts `sj_number` and `sj_date`, only in
  `AWAITING_RECEIPT`, with `qc:incoming:create` (`qc/incoming/incoming.route.ts:89-96`,
  `incoming.service.ts:719`). No screen uses it (`apps/web/src/features/qc/incoming/use.incoming.ts:64`).
- Attachment add on an incoming needs `qc:incoming:create` (`qc/attachment/attachment.route.ts:19`),
  not `qc:incoming:receive`.
- `Tandai Tiba` prefills the SJ number from the shipment reference and the SJ date from the ship
  date (`apps/web/src/features/purchase/tracking/tracking-arrival-form.schema.ts:54-55`); both
  shipment fields are nullable (`schema.prisma:2187-2188`).
- The upload UI has two areas: "Surat Jalan (wajib)" and "Packing List (opsional)"
  (`apps/web/src/features/qc/incoming/components/arrival-files.tsx:121-155`).
- Forecast Open PO: `fetchOpenPoQuantityMap` sums the PO coverage `open_qty`
  (`apps/api/src/modules/application/forecast/rm/internal/rm-open-po.shared.ts:16-42`). The same
  coverage feeds the monthly Open PO (`forecast/rm/internal/rm-forecast.read.shared.ts:90-125, 800-880`),
  the anchor-group member cover (`rm-planning.source.shared.ts:245-297`), and Discontinue
  (`forecast/discontinue/discontinue.service.ts:79`, `forecast/discontinue/material/material.service.ts:86-95`).
- "Di QC" = HOLD + GOOD on QC_INCOMING warehouses, exact month
  (`apps/api/src/modules/application/forecast/internal/forecast.stock.shared.ts:98-117`). The RM
  Recommendation subtracts both Open PO and "Di QC" (`rm-planning.read.shared.ts:165-177`).
- The arrival room already subtracts the received but not counted quantity:
  `arrivalRoomQty` (`purchase.coverage.shared.ts`, BR5 of the receipt flow) with
  `uncounted_received_qty`.

- UI term "Pelacakan PO": 14 hits in `apps/web/src/` (sidebar `components/layout/sidebar.config.ts:354`, page titles `purchase/tracking/components/tracking-list.tsx:62,109` and `tracking-detail.tsx:114,165`, toasts `tracking-arrival-sheet.tsx:76`, `tracking-production-dialog.tsx:108`, `tracking-shipment-form-body.tsx:152`, states `tracking-route-boundary.tsx:22,35`, QC hints `qc/incoming/components/index.tsx:31,57`, permission scope `rbac/permission/permission-scopes.ts:46-48`), "Lihat Pelacakan" (`purchase/po/components/po-tracking-link.tsx:26`). Server texts the user sees: `qc/incoming/incoming.controller.ts:31`, `purchase/tracking/tracking.service.ts:369,371,471,514,700`, `tracking.route.ts:44`, permission group and descriptions `packages/shared/src/rbac/permissions.ts:183-184`. Tests that assert the label: `apps/web/src/test/{rbac/permission-scopes,layout/sidebar.permissions,purchase/po/components/po-detail,purchase/tracking/tracking-detail,purchase/tracking/tracking-detail-send-lock,qc/incoming/incoming-list-page,purchase/tracking/tracking-menu}.test.*`.
- Sticky layers: `ObjectPageHeader` is `sticky z-20` (`apps/web/src/components/layout/object-page.tsx:40`); the `DataTable` head is `sticky top-0 z-30` (`apps/web/src/components/ui/table/data-table-grid.tsx:185`). [Likely] cause of problem 5: the table head sticks above the page header while the page scrolls. Other object pages with a `DataTable` can show the same defect: `purchase/po/components/po-detail-header.tsx`, `warehouse/components/detail-header.tsx`, `warehouse/transfer/components/transfer-detail.tsx`. The design confirms the cause in a browser before the fix (`bug-fix` §3).

Reuse:
- `uncounted_received_qty` of the coverage reader for the forecast Open PO.
- `loadQcRmStock` for "Di QC" in Discontinue.
- The arrival file validation and the attachment document types (`SURAT_JALAN`, `PACKING_LIST`, `LAINNYA`).

Not found:
- No screen or endpoint lets the warehouse set the SJ number or date after `Tandai Tiba`.
- No CSV export of QC Incoming reads the SJ fields.

Practice:
- Practice: a delivery note (Surat Jalan) travels with the goods and is checked and signed at
  goods receipt; a packing list describes the package content and is often sent ahead by the
  supplier. Source: SAP Help, "Goods Receipt" and "Inbound Delivery"
  (https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE → Inventory Management → Goods Receipt). The
  user confirmed it for this ERP: "SJ diupload oleh gudang" (session 2026-12-10).
- Practice: supply in an MRP net requirement counts each unit once: on-hand + in inspection +
  open orders, where a receipt moves quantity from open order to stock in inspection
  (SAP Help, "MRP: available stock and receipts"; APICS Dictionary, "scheduled receipt"). [Likely]
  The user decision of Q1 (session 2026-12-10) is the authority here.

Recommendation: keep the existing upload, attachment types, and coverage reader. Change the file
rule at arrival, move the SJ requirements to `Terima Fisik`, and give every forecast supply one
Open PO that excludes the received but not counted quantity.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Purchasing | `Tandai Tiba` with an SJ or a Packing List file; SJ number and date optional | `purchase:tracking:write` + `qc:incoming:create` (unchanged) | PO category grant (unchanged) | implemented |
| Warehouse (QC) | `Terima Fisik` with the SJ number, the SJ date, and the SJ file | `qc:incoming:receive` (unchanged; the SJ file goes with the receive request, Q3) | PO category receive grant (unchanged) | implemented |
| Planner | Read the RM Recommendation and Discontinue | forecast read keys (unchanged) | all | implemented |

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

No new permission key. A system position passes every permission check.

## Scope

In scope:
- One upload area in `Tandai Tiba`; each file is a Surat Jalan or a Packing List.
- Optional SJ number and SJ date in `Tandai Tiba`.
- SJ number, SJ date, and SJ file required at `Terima Fisik`, entered in its dialog.
- The delete guard before the receive, for the new file rule.
- Forecast Open PO without the received but not counted quantity (RM Recommendation total and
  monthly, anchor-group member cover, Discontinue).
- "Di QC" in the Discontinue supply.
- The screen name "PO Tracking" in every visible text (BR10).
- The table head that covers the sticky page header (BR11).

Out of scope:
- The Purchase, Tracking, and QC Incoming Open quantity: receipt flow BR3, BR4 stay (user, Q1).
- A separate "Lengkapi SJ" action (user, Q5).
- Changing the SJ data after `Terima Fisik` (posted record, S13).
- The FG forecast and the FG Open PO.
- Route paths, permission keys, and code identifiers named "tracking": only the visible text changes (BR10).

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A shipment is marked arrived only with at least one file of type Surat Jalan or Packing List, in one upload area where each file has one of these two types. Replaces arrival-sj-document BR1 and BR4. | User, session 2026-12-10 (decision 2) | form, service, DB | implemented; moved 2026-12-11 to the shipment save ([shipment-arrival](../../purchase/shipment-arrival/README.md) BR1, BR2) |
| BR2 | `Tandai Tiba` accepts an empty SJ number and an empty SJ date. A known shipment reference and ship date still prefill them. | User, decision 3; `tracking-arrival-form.schema.ts:54-55` | contract, form, service, DB | implemented; moved 2026-12-11 to the shipment save ([shipment-arrival](../../purchase/shipment-arrival/README.md) BR1) |
| BR3 | `Terima Fisik` requires an SJ number, an SJ date, and at least one active file of type Surat Jalan. The receive date is not before the SJ date (unchanged check). | User, Q2, Q5; `incoming.service.ts:851` | service, form | implemented; replaced by final-decision BR24 |
| BR4 | The warehouse enters a missing SJ number, SJ date, and SJ file in the `Terima Fisik` dialog, with `qc:incoming:receive` only. Known values prefill the dialog and can be corrected there. | User, Q3 | contract, service, form | implemented; replaced by final-decision BR24 |
| BR5 | Before the receive, a file delete that leaves no active Surat Jalan or Packing List file is refused. After the receive, a delete is refused (arrival-sj-document BR7, unchanged). Replaces arrival-sj-document BR6. | Follows BR1 | service, DB, UI | implemented |
| BR6 | The forecast Open PO of an RM excludes the quantity that QC received physically and did not count yet. It falls at `Terima Fisik`, not at the QC count. This applies to every forecast Open PO value: the RM Recommendation total and monthly, the anchor-group member cover, and Discontinue. | User, decision 1 | forecast read | implemented |
| BR7 | The Purchase, Tracking, and QC Incoming Open quantity does not change: it falls at the QC count (receipt flow BR3, BR4). | User, decision 1 | - (no change) | implemented |
| BR8 | Discontinue supply = operational stock + "Di QC" + forecast Open PO, in both views. Material view: Recommendation = max(0, need − stock − Di QC − Open PO). Loss check: need to buy = max(0, need − stock − Di QC − Open PO); remaining = max(0, stock + Di QC − need), because the goods in QC become stock. "Di QC" uses the rule of handover-to-fg BR9. | User, Q4; remaining: ASSUMPTION A3 | forecast read (`discontinue.calc.utils.ts`) | implemented |
| BR9 | A QC incoming that waits for the receive at the release keeps its SJ data and files; it follows BR3 and BR5 from the release on. | `[Guessing]` — ASSUMPTION A1 | service | implemented |
| BR10 | Every visible text that names the tracking screen says "PO Tracking" instead of "Pelacakan PO" or "pelacakan": menu, page title, breadcrumb, section navigation, toasts, states, hints, the PO detail link ("Lihat PO Tracking"), the permission scope and group labels, and the server messages that the screens show. | User, 2026-12-10 ("harusnya tetap PO Tracking saja"; scope: FE + visible API texts) | UI, API messages, `@erp/shared` permission labels | implemented |
| BR11 | On an object page, the sticky page header (title, statuses, section links) stays above a sticky table head while the page scrolls; no table head covers it. | User screenshot 2026-12-10 | UI (shared layout) | implemented |

## Acceptance criteria

Example PO-A: item RM-1, ordered 100 kg, status `ORDERED`, no arrival. Shipment SH-01 of 60 kg,
reference `SJ-01`, ship date 2026-12-08. RM-1 has operational stock 50 kg and need + safety
200 kg for the read month. Arrival date and receive date 2026-12-10.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given SH-01, when Purchasing marks it arrived with one PDF of type Packing List and no SJ file, then the arrival is saved with 60 kg and one Packing List file. | Tracking detail → `Tandai Tiba` | route test + QA black box |
| AC2 | BR1 | Given SH-01, when Purchasing marks it arrived with one PDF of type Surat Jalan, then the arrival is saved with one Surat Jalan file. | same | route test + QA black box |
| AC3 | BR1 | Given SH-01, when Purchasing marks it arrived with no file, then the request is refused with the message that an SJ or Packing List file is required, no arrival exists, and SH-01 stays not arrived. | same | route test + QA black box |
| AC4 | BR1 | Given SH-01, when a client sends the arrival with one file in a part other than `sj_files` or `packing_list_files`, then the request is refused with 422 and no arrival exists. | `-` | route test |
| AC5 | BR2 | Given SH-01 without a reference and without a ship date, when Purchasing marks it arrived with a Packing List file and empty SJ number and SJ date, then the arrival is saved and its SJ number and SJ date show "-". | same; `/qc/incoming/$slug` | route test + QA black box |
| AC6 | BR2 | Given SH-01 with reference `SJ-01`, when Purchasing opens `Tandai Tiba`, then the SJ number shows `SJ-01` and the SJ date shows 2026-12-08, both editable and not required. | Tracking detail → `Tandai Tiba` | logic test + QA black box |
| AC7 | BR3, BR4 | Given the AC1 arrival (Packing List only, no SJ number, no SJ date), when the warehouse receives it with SJ number `SJ-01`, SJ date 2026-12-08, and one SJ PDF, then the incoming moves to `QUANTITY_CHECK` and shows `SJ-01`, 2026-12-08, one Surat Jalan file, and one Packing List file. | `/qc/incoming/$slug` → `Terima Fisik` | route test + QA black box; replaced by final-decision BR24 |
| AC8 | BR3 | Given the AC1 arrival, when the warehouse receives it with SJ number and SJ date but no SJ file, then the receive is refused with the message that the SJ file is required, and the status stays `AWAITING_RECEIPT`. | same | route test + QA black box; replaced by final-decision BR24 |
| AC9 | BR3 | Given the AC1 arrival, when the warehouse receives it with an SJ file but an empty SJ number, then the receive is refused with a field error on the SJ number. | same | route test; replaced by final-decision BR24 |
| AC10 | BR3 | Given the AC1 arrival, when the warehouse receives it on 2026-12-10 with SJ date 2026-12-11, then the receive is refused with the existing SJ date message. | same | route test |
| AC11 | BR4 | Given the AC2 arrival (SJ file, SJ number `SJ-01`, SJ date 2026-12-08), when the warehouse opens `Terima Fisik`, then the dialog shows `SJ-01` and 2026-12-08, lists the existing SJ file, and needs no new file. | same | logic test + QA black box |
| AC12 | BR4 | Given a user with `qc:incoming:receive` and without `qc:incoming:create`, when the user receives the AC1 arrival with SJ data and an SJ file, then the receive succeeds and the SJ file is saved. | same | route test |
| AC13 | BR5 | Given the AC1 arrival with one Packing List file only, when a user deletes that file, then the delete is refused with the message that one SJ or Packing List file must stay. | `/qc/incoming/$slug` | route test + QA black box |
| AC14 | BR5 | Given an arrival before the receive with one SJ file and one Packing List file, when a user deletes the SJ file with a reason, then the delete succeeds and the Packing List file stays. | same | route test |
| AC15 | BR6 | Given PO-A with 60 kg received by `Terima Fisik` and not counted, when the planner reads the RM Recommendation of RM-1, then Open PO = 40 kg, Di QC = 60 kg, and Recommendation = max(0, 200 − 50 − 40 − 60) = 50 kg. Before the fix the values were Open PO 100 kg and Recommendation 0 kg. | `/forecast/rm` | service test + QA black box |
| AC16 | BR6 | Given AC15, when QC counts 58 kg (2 kg short) and before `Penyerahan RM`, then Open PO = 42 kg, Di QC = 58 kg, and Recommendation = max(0, 200 − 50 − 42 − 58) = 50 kg. | same | service test |
| AC17 | BR6 | Given PO-A with SH-01 marked arrived and not received yet, when the planner reads RM-1, then Open PO = 100 kg and Di QC = 0 kg. | same | service test |
| AC18 | BR6 | Given AC15, when the planner reads the monthly Open PO of RM-1, then the PO-A month shows 40 kg. | same (Open PO per month) | service test |
| AC19 | BR7 | Given AC15, when the user opens PO-A, the Tracking detail, or the QC Incoming of SH-01, then RM-1 shows Open 100 kg and Dalam QC 60 kg (unchanged). | PO detail, Tracking detail, `/qc/incoming/$slug` | existing tests stay green + QA black box |
| AC20 | BR8 | Given AC16 (58 kg in QC, Open PO 42 kg) and a Discontinue need of 200 kg for RM-1, when the planner reads the Discontinue material view, then the supply counts stock 50 + Di QC 58 + Open PO 42 and the Recommendation = 200 − 150 = 50 kg. Before the fix it was 200 − 50 − 42 = 108 kg. | Forecast Discontinue → material | service test + QA black box |
| AC27 | BR8 | Given RM-1 of a Discontinue FG with stock 50 kg, Di QC 58 kg, Open PO 42 kg, when the planner opens the loss check with need 200 kg, then need to buy = 50 kg and remaining = 0 kg; with need 80 kg, need to buy = 0 kg and remaining = max(0, 108 − 80) = 28 kg (before the fix: 0 kg). | Forecast Discontinue → loss dialog | service test + QA black box |
| AC28 | BR6 | Given a Kertas Tester member RM-K (multiplier 1, paired FG stock 0, no Prodev Work Order, so the Prodev adjustment is 0) with a PO of 100 pcs and 60 pcs received by `Terima Fisik` into an incoming of kind FG and not counted, when the planner reads the anchor-group member cover, then member available = (0 + 60) × 1 + 40 = 100 pcs (before the fix: 160 pcs). | `/forecast/rm` (anchor group) | service test |
| AC21 | BR9 | Given an incoming created before the release with one SJ file, SJ number, and SJ date, in `AWAITING_RECEIPT`, when the warehouse receives it without new input (the dialog sends the stored SJ number and SJ date, and no new file), then the receive succeeds. | `/qc/incoming/$slug` | route test |
| AC22 | BR10 | Given a user with tracking read, when the user opens the Purchase menu, the tracking list, and a tracking detail, then the menu, the page title, the browser title, and the section navigation say "PO Tracking", and no visible text says "Pelacakan". | `/purchase/tracking`, `/purchase/tracking/$poSlug` | UI test + QA black box |
| AC23 | BR10 | Given a PO detail of a trackable PO, when the user reads the header, then the link says "Lihat PO Tracking". | `/purchase/po/$slug` | UI test |
| AC24 | BR10 | Given a client that calls `POST /api/app/qc/incoming`, then the 409 `ARRIVAL_VIA_TRACKING` message names "PO Tracking (Tandai Tiba)". | `-` | route test |
| AC25 | BR11 | Given the tracking detail of PO `POI20261205001` with items, when the user scrolls until the item table reaches the page header, then the page header with "Item PO", "Pengiriman", and "Riwayat Perubahan" stays fully visible and the table head shows below it. | `/purchase/tracking/$poSlug` | browser check (before and after screenshots) + QA black box |
| AC26 | BR11 | Given the PO detail and the warehouse transfer detail, when the user scrolls a table under the page header, then no table head covers the page header. | `/purchase/po/$slug`, warehouse transfer detail | browser check + QA black box |

QA scope: report needed: black box AC1–AC3, AC5–AC8, AC11, AC13, AC15, AC19, AC20, AC22, AC25, AC26, AC27; white box
BR1–BR11 (`docs/qa/README.md`: team mode).

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Wrong type label | A Packing List sent with type Surat Jalan at `Terima Fisik` to pass BR3 | Accepted: the server cannot read the paper. The uploader, the time, and the type stay in the audit event | S02 | route test (audit row) | implemented |
| AB2 | Receive without SJ by a crafted request | A client sends the receive request without the SJ fields or file, or with an incoming whose SJ data is empty | 422 or the `QC_SJ_DOCUMENT_REQUIRED` error; status stays `AWAITING_RECEIPT` | BR3 | route test | implemented; replaced by final-decision BR24 |
| AB3 | Double receive | The same receive request sent twice or in parallel | One receive, one SJ file; the replay returns the same result or 409 (existing `idempotency_key` and `expected_version`) | S11 | route test | implemented |
| AB4 | Cross-scope receive | A warehouse user without the PO category receive grant receives the incoming with an SJ file | 403 or 404 as today; no file is stored | S09 | existing scope test stays green | implemented |
| AB5 | Delete the last document | Two parallel deletes of the last SJ file and the last Packing List file | One delete succeeds, the other is refused; one SJ or Packing List file stays (DB trigger) | BR5, D12 | route test | implemented |
| AB6 | Oversized or wrong file at receive | A 60 MB PDF or a `.docx` as the SJ file | Refused with the file message; no receive | arrival-sj-document BR9 | route test | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | Arrival files keep the soft delete with a reason, only before the receive | arrival-sj-document BR6, BR7 |
| D12, D14 | The receive checks BR3 under the incoming row lock; a deferred trigger and a CHECK back it (`data.md` I1–I3) | A parallel delete and receive cannot leave a received incoming without an SJ |
| S11 | The receive request hash covers the payload and the SHA-256 of each file; a replay stores nothing | Double submit (AB3) |
| S13 | SJ data and files are fixed after the receive | Posted receipt |
| S06, S22 | The receive route sets the multipart body limit before parsing | Large uploads (AB6) |
| H06 | Breaking request and response changes have one web consumer each, updated in the same change; no integration consumer | `api.md` → Contract changes |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user request 2026-12-10; this README |
| C2 | Actors, permissions, scope | Clear | Q3; `attachment.route.ts:19`; `incoming.route.ts:89-96` |
| C3 | Scope and non-goals | Clear | decisions 1–3, Q1–Q5 |
| C4 | Rules and examples | Clear | BR1–BR11, AC1–AC28 |
| C5 | Data, lifecycle, delete strategy | Clear | nullable SJ fields until receive; files delete only before receive (BR5, arrival-sj-document BR7) |
| C6 | States and transitions | Clear | no new status; `AWAITING_RECEIPT` → `QUANTITY_CHECK` gets BR3 (`incoming.service.ts:962`) |
| C7 | UX flow and list mode | Clear | `Tandai Tiba` and `Terima Fisik` dialogs; no new list (list mode unchanged) |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB6; A1 |
| C9 | Integrations and background work | Clear | S3 storage for files (existing `src/lib/s3.ts` path); no job |
| C10 | Non-functional, privacy, compliance | Clear | file limits of arrival-sj-document BR9; audit S02 |
| C11 | Impact on modules and the contract | Clear | Codebase findings: tracking arrival request, QC receive request, QC incoming response, handover print DTO, forecast reads |
| C12 | Terminology | Clear | Surat Jalan, Packing List, Tandai Tiba, Terima Fisik, Di QC, Open PO (`docs/product-context.md`, receipt flow); "PO Tracking" approved by the user 2026-12-10 (an English screen name, by user decision) |
| C13 | Completion signal | Clear | AC1–AC28 |

## Clarifications

### Session 2026-12-10

- Q: Kapan Open PO di Rekomendasi RM harus turun? → A: Forecast saja: turun saat QC Terima Fisik; Purchase, Tracking, QC tetap turun saat QC Hitung (user, decision 1).
- Q: Dokumen wajib di Tandai Tiba? → A: Satu area upload, wajib minimal 1 file berjenis Surat Jalan atau Packing List (user, decision 2).
- Q: Nomor SJ dan Tanggal SJ tetap wajib di Tandai Tiba? → A: Jadi opsional; gudang mengisinya di QC Incoming (user, decision 3).
- Q1: Kapan Nomor/Tanggal SJ wajib terisi? → A: Sebelum QC Hitung; later narrowed by Q5 to Terima Fisik (user).
- Q2: Apakah gudang wajib melampirkan file SJ sebelum Terima Fisik? → A: Wajib sebelum Terima Fisik (user).
- Q3: Di mana gudang mengisi Nomor SJ, Tanggal SJ, dan file SJ? → A: Di dialog Terima Fisik, dengan key `qc:incoming:receive` (user).
- Q4: Discontinue tanpa Di QC? → A: Tambah Di QC; Discontinue memakai stok + Di QC + Open PO (user).
- Q5: Kalau Nomor/Tanggal SJ kosong saat Terima Fisik, di mana diisi? → A: Wajib saat Terima Fisik (user). Q1 now reads: before `Terima Fisik`.
- Q (added after Ready): Ganti "Pelacakan PO" jadi "PO Tracking"? → A: Ya; cakupan FE + pesan API yang tampil + label grup permission (user).
- Q (added after Ready): Bug header tabel menutupi header halaman di detail PO Tracking? → A: Perbaiki di branch ini (user, screenshot).
- Q: Bentuk area upload tunggal? → A: Satu area; setiap file punya pilihan Jenis (Surat Jalan / Packing List), default Packing List (user, design batch).
- ASSUMPTION A1: a QC incoming in `AWAITING_RECEIPT` at the release with SJ data and an SJ file passes BR3 without new input; one without an SJ file (created before arrival-sj-document, `sj_document_required = false`) needs an SJ file at its receive. Design counts these rows on the development database.
- ASSUMPTION A3: in the Discontinue loss check, "remaining" counts stock + Di QC, because the goods in QC become stock after `Penyerahan RM`; Open PO stays outside "remaining" as today (`discontinue.calc.utils.ts:82`). Raised by DESIGN review r1 F1.
- ASSUMPTION A2: the Prodev allocation share (`prodevSupplySql`, BR8 and BR16 of the forecast) keeps the PO coverage (open + received). A physical receipt does not change which PO line covers which Work Order. The supply then holds the received quantity once (in "Di QC"), and the reservation subtracts the Prodev part of the PO line once, as before.


## Part B — direct receipt into the destination warehouse and the PO Tracking object page (added 2026-12-10)

### Problem and impact (part B)

- Problem 6: Purchasing picks only a QC warehouse in `Tandai Tiba`. The user wants Purchasing to pick the RM warehouse
  where the goods go, and the goods to become stock there at `Terima Fisik`, without waiting for the QC count and the
  quality decision. QC results then correct the stock of that warehouse. Who: Purchasing, the warehouse, QC, planners.
- Problem 7: the PO Tracking detail is hard to read (header and totals, item table, shipments and `Tandai Tiba`,
  change history). The user wants an SAP Fiori object page layout and to pick one of several layout options.
- Outcome: a received quantity is usable stock in its destination at once; the PO Open quantity falls at `Terima
  Fisik` on every screen; QC count and REJECT adjust that stock later; the PO Tracking detail follows one approved
  Fiori layout.
- Non-goals: an organization or tenant boundary; changing the old flow of incomings received before the release (BR20).
- Risk recorded on the user's decision (2026-12-10): stock is usable before QC finishes. BR19 keeps stock from going
  negative; a QC correction that finds the stock already used waits for a stock opname.

### Codebase findings (part B)

- `Terima Fisik` posts HOLD on the QC warehouse (`qc/incoming/incoming.service.ts` receive, HOLD posting); the count
  posts HOLD deltas; the decision moves HOLD to GOOD and REJECT on the QC warehouse; `Penyerahan RM` moves QC GOOD into
  the RM or FG warehouse (`qc/handover/handover.service.ts:407-876`).
- Coverage: a `COUNT` incoming earns PO coverage at the QC count; a `LEGACY` incoming earns it at the receipt item
  (`purchase/internal/purchase.coverage.shared.ts:14-17`; enum `QCIncomingCoverageRule` LEGACY, COUNT).
- `qc_incomings.destination_warehouse_id` and `destination_kind` (RM, FG) exist, null for an arrival
  (`schema.prisma` model QCIncoming); `qc_incoming_items` has no destination; `qc_lots.destination_warehouse_id` holds
  the handover history.
- Stock conditions: GOOD, HOLD, REJECT (`enum StockCondition`). Warehouses: one `stock_role` (STANDARD, QC_INCOMING,
  IN_TRANSIT) and types RAW_MATERIAL / FINISH_GOODS. The development data has 1 QC warehouse, 4 RM and 4 FG warehouses.
- Kertas Tester to FG: handover-to-fg BR2, BR11 (paired FG, multiplier) and anchor-group BR8.
- QC goods issue (sampling consumption, loan) takes GOOD stock of the QC warehouse today (QC-10, QC-11).
- The forecast part A: "Di QC" reads HOLD + GOOD on QC_INCOMING warehouses; BR6 subtracts the received but not counted
  quantity of `COUNT` incomings only.
- PO Tracking detail: `apps/web/src/features/purchase/tracking/components/tracking-detail.tsx` (ObjectPageHeader,
  sections Item PO, Pengiriman, Riwayat Perubahan, `tracking-totals-tiles.tsx`, `tracking-items-table.tsx`).
- Practice: SAP S/4HANA allows a goods receipt into unrestricted-use stock without quality inspection; later QC results
  post a transfer or a return. Source: SAP Help, "Goods Receipt" and "Quality Management in Procurement". [Likely]
- Practice: SAP Fiori object page floorplan (header title, header facets/KPIs, anchor navigation, sections with
  tables). Source: SAP Fiori Design Guidelines, "Object Page Floorplan". `frontend-design` maps it to this stack.

### Business rules (part B)

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR12 | `Tandai Tiba` requires one "Gudang tujuan" for the shipment: an active STANDARD warehouse of type RAW_MATERIAL. It fills the destination of every item. It replaces the QC warehouse choice. | User, Q4, Q11, screenshot 2026-12-10 | contract, service, form | implemented; moved 2026-12-11 to the shipment save ([shipment-arrival](../../purchase/shipment-arrival/README.md) BR3) |
| BR13 | An item whose RM is a Kertas Tester with an active paired FG may take, per item, an active STANDARD warehouse of type FINISH_GOODS. A shipment with RM items only uses the one destination. | User, Q9, Q11; handover-to-fg BR2 | contract, service, form | implemented |
| BR14 | The destination of an item comes from `Tandai Tiba`. `Terima Fisik` shows Gudang QC only. It asks for the destination when the item has none or the server refuses it. | User, Q12; user 2026-12-17 ("terima fisik QC ini selalu ada gudang qc aja") | contract, service, form | implemented |
| BR15 | `Terima Fisik` posts the received quantity of each item as GOOD stock in its destination warehouse. A Kertas Tester item with an FG destination posts the paired FG stock (same quantity, whole numbers, handover-to-fg rule). Nothing posts on the QC warehouse, and no `Penyerahan RM` exists for such an incoming. | User (Q2 answer, Q9) | service | implemented; replaced for new incomings by [lot-release](../lot-release/README.md) BR1: the receive posts HOLD in Gudang QC |
| BR16 | `Terima Fisik` lowers the PO Open quantity on every screen (Purchase, Tracking, QC, forecast) by the received quantity; a fully received PO becomes RECEIVED. Replaces part A BR7 and receipt-flow BR3, BR4 for new incomings. | User, Q7 | service (coverage) | implemented |
| BR17 | The QC count of a received lot adjusts the GOOD stock of its destination and the PO coverage by the difference: a shortfall raises the PO Open quantity again; a surplus follows [lot-inspection](../lot-inspection/README.md) BR22–BR25. | User (Q2 answer: "calculate kembali dari stock di RM") | service | implemented |
| BR18 | A QC REJECT moves the rejected quantity from GOOD to REJECT in the destination warehouse; the Purchasing follow-up ("minta pengganti" or "tutup kurang", receipt-flow BR6) stays. | User, Q13 | service | implemented; replaced for new incomings by [lot-release](../lot-release/README.md) BR3: the REJECT stays in Gudang Reject QC |
| BR19 | A count decrease, a REJECT, or a QC goods issue (of decided GOOD only, A4) that needs more GOOD stock than the destination holds now is refused with a message to run a stock opname first. Stock never goes negative. | User, Q6 | service | implemented |
| BR20 | An incoming received before the release keeps the old flow (HOLD on the QC warehouse, count, decision, `Penyerahan RM`) until it is closed. Every arrival after the release uses BR12–BR19. | User, Q8; receipt-flow BR12 pattern | service + data | implemented |
| BR21 | Forecast: for an incoming of the new flow the received quantity is stock of its destination, not Open PO and not "Di QC"; BR6 keeps subtracting only the received but not counted quantity of old-flow incomings. | Follows BR15, BR16 | forecast read | implemented; replaced for new incomings by [lot-release](../lot-release/README.md) BR4: the stock in Gudang QC is "Di QC" |
| BR22 | The PO Tracking detail uses an SAP Fiori object page layout (header title with status, header KPIs, anchor navigation, sections Item PO, Pengiriman, Riwayat Perubahan). The user picks one layout option in the design phase. | User, Q10 | UI | implemented |

### Acceptance criteria (part B)

Example PO-B: items RM-1 (100 kg, RM) and KT-1 (Kertas Tester, 50 pcs, paired FG FG-1, 1:1), status
ORDERED. RM warehouse "Gudang RM A" holds RM-1 GOOD 0; FG warehouse "Gudang FG A" holds FG-1 GOOD 0. Shipment SH-B:
RM-1 60 kg, KT-1 50 pcs.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC29 | BR12 | Given SH-B, when Purchasing opens `Tandai Tiba`, then the field "Gudang tujuan" lists the active RM warehouses only and no QC warehouse, and it is required. | Tracking detail → `Tandai Tiba` | UI test + QA black box |
| AC30 | BR12, BR13 | Given SH-B, when Purchasing picks "Gudang RM A" and sets KT-1 to "Gudang FG A", then the arrival is saved with RM-1 → Gudang RM A and KT-1 → Gudang FG A. | same | route test + QA black box |
| AC31 | BR13 | Given an item that is not a Kertas Tester, when a client sends an FG warehouse for it, then the request is refused with a field error on that item. | `-` | route test |
| AC32 | BR14 | Given the AC30 arrival, when QC opens `Terima Fisik`, then each item shows Gudang QC and no destination select. An item without a destination shows the select, and QC can choose "Gudang RM B". | `/qc/incoming/$slug` → `Terima Fisik` | UI test + QA black box |
| AC33 | BR15, BR16 | Given the AC30 arrival, when QC receives RM-1 60 kg and KT-1 50 pcs, then Gudang RM A shows RM-1 GOOD 60, Gudang FG A shows FG-1 GOOD 50, the QC warehouse shows no HOLD for the lots of this incoming, and PO-B shows Open RM-1 40 kg and KT-1 0 pcs. | stock screens, PO detail | service test + QA black box |
| AC34 | BR17 | Given AC33, when QC counts RM-1 as 58 kg, then Gudang RM A shows RM-1 GOOD 58 and PO-B shows Open RM-1 42 kg. | `/qc/incoming/$slug` | service test |
| AC35 | BR18 | Given AC34, when QC rejects 5 kg of RM-1, then Gudang RM A shows RM-1 GOOD 53 and REJECT 5, and the follow-up "menunggu tindak lanjut Purchasing" exists. | same | service test + QA black box |
| AC36 | BR19 | Given AC34 (RM-1 counted 58, Gudang RM A GOOD 58) and 53 kg of RM-1 moved out of Gudang RM A by another stock movement (production use or a warehouse transfer; GOOD 5 left), when QC rejects 10 kg, then the decision is refused with the stock opname message (`STOCK_INSUFFICIENT`), and the stock stays GOOD 5. | same | service test |
| AC37 | BR20 | Given an incoming received before the release with HOLD on the QC warehouse, when QC counts and decides it, then the old flow applies and `Penyerahan RM` still works for it. | `/qc/incoming/$slug`, `/qc/handover` | service test |
| AC38 | BR21 | Given AC33 and RM-1 need + safety 200 kg with other stock 50 kg, when the planner reads the RM Recommendation of RM-1, then stock = 110, Open PO = 40, Di QC = 0, and Recommendation = max(0, 200 − 110 − 40 − 0) = 50 kg. | `/forecast/rm` | service test |
| AC40 | BR15, BR17, BR18, BR19 | Given AC33 (FG-1 GOOD 50 in Gudang FG A from KT-1), when QC counts KT-1 as 48 pcs and then rejects 3 pcs, then Gudang FG A shows FG-1 GOOD 45 and REJECT 3 (entity FG, the paired FG), PO-B shows Open KT-1 2 pcs, and a QC goods issue of 50 pcs from that lot is refused with `STOCK_INSUFFICIENT`. | `/qc/incoming/$slug` | service test |
| AC39 | BR22 | Given the approved layout option, when the user opens a PO Tracking detail, then the screen shows the header title, the status badges, the header KPIs, the anchor navigation, and the three sections of that option. | `/purchase/tracking/$poSlug` | UI test + visual before/after + QA black box |

### Abuse cases (part B)

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB7 | Destination outside the allowed set | A client sends a QC, IN_TRANSIT, inactive, or FG warehouse for a non-Kertas-Tester item | 422 on the item; no arrival | BR12, BR13 | route test | implemented |
| AB8 | Double posting | The same receive sent twice or in parallel | One GOOD posting per item; replay returns the first result | S11, D12 | route test | implemented |
| AB9 | Negative stock through QC | A QC REJECT (or a count decrease) and a non-QC stock movement out of the destination (warehouse transfer or production use) run in parallel on the last GOOD quantity | One succeeds, the other is refused with `STOCK_INSUFFICIENT` (BR19); stock never negative | D12–D14 | race test | implemented |

### SOP decisions (part B)

| Rule | Decision | Reason |
|---|---|---|
| D11, S13 | Posted stock and receipts are never edited: every QC correction of a `DIRECT` lot is a new correction row and a new ledger posting (append-only, as the old flow) | Audit and stock history |
| D12, D14 | Lock order in each command: PO → incoming → lots → stock warehouses (`lockStockWarehouse`), one transaction; `postStockEntries` runs inside it and refuses a negative balance (`STOCK_INSUFFICIENT`, BR19) | No check-then-act race; AB9 |
| D13 | CHECK on `qc_incoming_items`: `destination_warehouse_id` and `destination_kind` both null or both set; FK to warehouses; the service checks role, type, and the Kertas Tester pair | Invariant in the database |
| S10 | Quantities, entity (RM or paired FG), and destination kind are server-computed; the client sends warehouse slugs only | Tampered payload |
| S11 | The receive request hash covers the normalized per-item destinations; the same key with another destination answers 409 (idempotency conflict) | Double submit |

### Clarifications (part B)

#### Session 2026-12-10 (scope added after part A review)

- Q: Pilihan gudang di Tandai Tiba? → A: Gudang RM (bukan QC), dipilih Purchasing (user, screenshot).
- Q: Barang tetap lewat QC? → A: Tetap ada QC, tetapi stok GOOD langsung masuk gudang RM pilihan saat diterima; hasil QC menghitung ulang stok gudang itu (user).
- Q4: Daftar gudang → A: gudang RM aktif (user).
- Q6: Koreksi QC saat stok sudah terpakai → A: tolak koreksi, minta stok opname (user).
- Q7: Open PO semua layar turun saat Terima Fisik → A: ya; menggantikan keputusan 1 (user).
- Q8: Incoming lama → A: selesaikan dengan alur lama (user).
- Q9: Kertas Tester → A: juga langsung; Purchasing bisa memilih gudang FG; Penyerahan RM dihapus untuk alur baru (user).
- Q11: Tujuan per item atau per pengiriman → A: satu tujuan untuk RM semua; per item bila ada RM dan FG (user).
- Q12: Perbaikan tujuan → A: QC saat Terima Fisik (user).
- Q13: Lokasi REJECT → A: kondisi REJECT di gudang tujuan (user).
- Q10: Fiori → A: semua bagian (header, tabel item, pengiriman, riwayat); buatkan pilihan layout (user).
- Scope: semua di branch ini, setelah peringatan risiko (user).
- ASSUMPTION A4: QC goods issue (sampling consumption, loan) of a new-flow lot takes GOOD stock of the lot's destination warehouse, under BR19.
- ASSUMPTION A5: the Kertas Tester conversion at `Terima Fisik` uses the pair of handover-to-fg BR2 unchanged: `raw_materials.paired_fg_id`, quantity 1:1, whole numbers only (`qc/handover/internal/fg-pair.shared.ts`, `qc.shared.ts:297`; corrected after the code check: no multiplier).
- ASSUMPTION A7 (approved by the user in start bundle B, 2026-12-10): a new-flow arrival keeps `qc_incomings.qc_warehouse_id` (the place of its QC documents, A6): the arrival takes the active QC_INCOMING warehouse; with more than one, the first by name. Purchasing no longer picks it.
- Q10 (design board): Q1=A Object Page + anchor bar, Q2=A compact item table with a stacked progress bar, Q3=A shipment cards with status steps, Q4=A timeline with a filter (user: "DEFAULT").
- ASSUMPTION A6: the QC warehouse stays the place of the QC documents (incoming, lots, attachments) of the new flow; it holds no stock of new-flow incomings.

## Ready

Ready: 2026-12-10, user (SA = mikaeladityan) — the Definition of Ready holds (`feature-discovery` step 7).

Scope added after Ready by the user on 2026-12-10: BR10, BR11, AC22–AC26. The start bundle shows them.

Part B (BR12–BR22, AC29–AC40, AB7–AB9) added by the user on 2026-12-10 after the part A reviews; Ready (part B): 2026-12-10, user (SA = mikaeladityan); A4–A6 shown in the start bundle of part B.

SA hand-off (2026-12-10, mikaeladityan): self-review passed (every BR has an AC, every rejecting BR has a negative AC, every `ui.md` element names its source); `ui.md` requirements written in b84163ad5. Open questions for ARC: none (A1–A3 approved in the start bundle). Next: ARC.

## Open questions

- None open. A1–A6 are shown in the start bundle of part B.
