# Purchase — Receipt Flow

> **Since the Estimasi Pembelian job** (`docs/plans/2026-12-29-ppic-purchase-estimate.md`): the Kandidat WO page, its endpoints, the six candidate keys, and the old sign routes are removed. The unfinished legacy units move to the new flow at the release ([purchase-estimate README BR11–BR15](../../forecast/purchase-estimate/README.md)). Text in this module folder about them is history.

> 2026-12-14: the QC handover (Penyerahan RM) was removed from the code ([plan](../../../../docs/plans/2026-12-14-remove-qc-handover.md)). Text below about the handover is history.

Status: implemented ([plan](../../../plans/2026-11-21-purchase-receipt-flow.md), discovery ready 2026-11-21)

Since 2026-12-16, goods go to Gudang QC at the receive ([lot-release](../../qc/lot-release/README.md) BR1). "Catatan QC" in "Tindak Lanjut REJECT"
shows the baris cacat with photos ([lot-inspection](../../qc/lot-inspection/README.md) BR48).

Owner modules: backend `apps/api/src/modules/application/purchase/` (tracking, po), `apps/api/src/modules/application/qc/` (incoming, handover); contract `packages/shared/src/purchase/`, `packages/shared/src/qc/`; frontend `apps/web/src/features/purchase/`, `apps/web/src/features/qc/`
Base path: `/api/app/purchase`, `/api/app/qc`
Plans: [2026-11-21-purchase-receipt-flow](../../../plans/2026-11-21-purchase-receipt-flow.md) (design: [ui](ui.md), [api](api.md), [data](data.md), [flow](flow.md))

## Purpose

Purchasing and QC record one supplier delivery once, from the shipment to the QC decision, and the
PO shows what the supplier still owes after QC has judged the goods. The redesign removes the second
place where Purchasing records the same delivery note, and moves the choice of the destination
warehouse from the PO to QC.

## Problem and impact

- Problem 1 — two records for one delivery. Purchasing records the delivery note (SJ) twice: in PO
  Tracking → Pengiriman (reference, ship date, ETA, arrival) and in the PO detail → Catat Kedatangan
  (SJ number, SJ date, QC warehouse, quantity). The two records are not linked. In the E2E test of
  2026-11-21, Tracking showed "Dikirim 0 · Sisa kirim 500" for PO-202611-0002 while QC had received
  290 (`.design-board/qa/purchase-e2e/REPORT.md` F3).
- Problem 2 — the supplier remainder drops before QC judges the goods. Today the remainder drops at
  QC physical receipt (HOLD), before the count and the quality decision; a REJECT does not reopen it
  (flow-simplify BR5, BR8). The user wants the PO Open quantity to drop only when QC approves the SJ,
  with the checks adjusted (user, 2026-11-21).
- Problem 3 — the destination warehouse is chosen too early. A PO from a WO is issued without a
  destination warehouse, the submit and approve gate lets it pass (temporary hotfix 2026-11-04),
  amend cannot set it, and Catat Kedatangan refuses the PO: PO-202611-0001 cannot receive goods
  (REPORT F2). The user wants no destination at PO creation: Purchasing picks the QC warehouse at
  arrival, and QC picks the transfer warehouse (user, 2026-11-21).
- Related items in discovery only, delivered as separate jobs (user, 2026-11-21): F1 PO approval
  "general" (a PO submitted by a system account can be decided by no one today), and F4 (an appended
  manual PO line keeps the price Rp0,01).
- Who has it: Purchasing staff and managers, QC Incoming staff, RM warehouse staff.
- Outcome: one record per delivery; the PO, Tracking, and QC show the same quantities; no PO is
  stuck without a destination.
- Success signal: per PO item, Dikirim, Dalam QC, Diterima, and Open are equal on the PO detail, the Tracking detail, and QC Incoming (Q10).
- Non-goals: supplier return or claim documents; payment terms after a REJECT or a remainder cancel (D1); charge conversion on a currency change (D2); invoice matching (Q11). F1 is decided here and delivered separately.
- Affected modules and data: purchase (PO, Tracking, coverage), qc (incoming, lots, counts,
  decisions, corrections, handover), stock posting of HOLD/GOOD/REJECT, the PO wizard, and the data
  of open arrivals, lots, and handovers that hold a PO destination.

## Codebase findings

- Exists: arrival = `POST /api/app/qc/incoming` (`apps/api/src/modules/application/qc/incoming/incoming.route.ts:78`), `create` (`incoming.service.ts:553-623`); fields SJ number, SJ date, QC warehouse, destination warehouse, items `sj_qty`, `allocated_qty` (`apps/api/prisma/schema.prisma:2570-2628`).
- Exists: arrival capacity `allocateRemaining` = min(SJ qty, open − active arrivals of other incomings) under the PO lock (`incoming.service.ts:447-464`); "Kedatangan aktif" = allocated qty of incomings in `AWAITING_RECEIPT` (`apps/api/src/modules/application/purchase/internal/purchase.coverage.shared.ts:108-114`).
- Exists: supplier remainder `open = max(ordered − cancelled − (net receipts + net count corrections) − legacy missing, 0)` (`purchase/internal/purchase.coverage.utils.ts:29-35`, SQL `purchase.coverage.shared.ts:21-53`); PO status ORDERED / PARTIALLY_RECEIVED / RECEIVED from coverage (`purchase.coverage.utils.ts:41-48`).
- Exists: coverage writers — `receive` posts a receipt and HOLD (`incoming.service.ts:811-892`); `recordCounts` writes a quantity correction when the delta ≠ 0 (`:1033-1065`); `recordDecisions` moves HOLD to GOOD/REJECT with no coverage change (`:1379-1456`); corrections RECEIVE and COUNT reverse coverage, DECISION does not (`:1115-1362`).
- Exists: the destination is fixed to the PO destination: arrival refuses a PO without one ("PO belum memiliki gudang tujuan", `incoming.service.ts:409`) and a different slug (`:425-427`); lots copy it (`:865`) with a composite foreign key (`schema.prisma:2672`); Penyerahan RM refuses a lot whose destination differs (`apps/api/src/modules/application/qc/handover/handover.service.ts:318`; `docs/modules/qc/handover-to-fg/README.md` BR1–BR4).
- Exists: the FG destination rule ("Kertas Tester" with a paired FG) on the PO: `assertFgDestinationItems` (`apps/api/src/modules/application/purchase/po/po.service.ts:1471-1495`) in create, replace, and the publish checks (`purchase/po/approval/approval.service.ts:40`).
- Exists: the PO destination is nullable (`schema.prisma:1473`); the draft from a WO never sets it (`purchase/po/candidates/candidates.service.ts:519-572`); `destination_warehouse` is temporarily optional at submit and approve (`purchase/po/approval/completeness.utils.ts:35-41`); amend has no destination field (`packages/shared/src/purchase/po/amend/amend.schema.ts:43-58`).
- Exists: Tracking shipments `PurchaseTrackingShipment` (transport, reference, shipped_on, eta_date, arrived_on) and items (`schema.prisma:1807-1850`); only shipments with `shipped_on` count as shipped (`purchase/tracking/tracking.service.ts:167`, `:513`); "Diterima" reads supplier coverage (`purchase/tracking/tracking.shared.ts:151`).
- Not found: any link between a Tracking shipment and an arrival or a QC incoming.
- Exists: `canDecide` (rank strictly higher, same or ancestor division, or cross-division; a system position passes) (`apps/api/src/lib/rbac/approval-hierarchy.ts:56-62`); callers only in Purchase PO approval, request correction, the approval inbox, and `viewer_can_decide` (`approval.service.ts:266-323`, `po.service.ts:351`, `:760`).
- Exists (F4): `addLine` appends `defaultLine()` with `unit_price: "0.01"` (`apps/web/src/features/purchase/po/components/form/po-editor.tsx:159-160`, `po-editor-defaults.ts:18-30`); react-hook-form 7.85 marks every field of an appended row dirty (no default at that index), and the master price fill returns early on a dirty `unit_price` (`po-line-editor.tsx:119-124`). No test covers it.
- Exists: the current documented flow, `docs/App/purchase/business-flow.md` §17 (arrival → physical receipt → count → decision → goods issue and handover).
- Practice: SAP QM posts a goods receipt to inspection stock (restricted use); the usage decision moves it to unrestricted or blocked stock (SAP Learning, https://learning.sap.com/learning-journeys/applying-sap-s-4hana-quality-management/processing-inspections-at-good-receipt; SAP Help, https://help.sap.com/saphelp_46c/helpdata/EN/db/8526e8dd3f11d3b28b0050da4ceab0/content.htm). That the PO delivered quantity changes at the goods receipt, not at the usage decision, is general knowledge the sources did not state [Guessing].
- Practice: Oracle Receiving has three routings (direct, standard, inspection required); 3-way match compares billed with received, 4-way match with accepted after inspection (Oracle EBS Purchasing, https://docs.oracle.com/cd/E26401_01/doc.122/e48931/T446883T443958.htm; Oracle Receipt Routing, https://docs.oracle.com/en/cloud/saas/supply-chain-and-manufacturing/24b/famli/receipt-routing.html).
- Practice: Odoo validates the receipt into an Input location first, then moves goods through a Quality location to stock (Odoo 17, https://www.odoo.com/documentation/17.0/applications/inventory_and_mrp/inventory/shipping_receiving/daily_operations/receipts_three_steps.html).
- Recommendation: keep two quantities instead of one — received (physical, limits further arrivals) and accepted (after QC, drives the PO Open quantity and payment) — so the arrival cap stays safe while the PO Open waits for QC.
- Recommendation: make the Tracking shipment the one delivery record, and create the QC incoming from its arrival.
- Recommendation: deliver F4 as its own `bugfix/` branch from `main` (high severity, one file, outside this redesign).

## Weak points of the request

1. The arrival cap uses the supplier remainder (`incoming.service.ts:447-464`). If the remainder no longer drops at physical receipt, the cap must also subtract the quantity in QC; otherwise Purchasing can record arrivals beyond the PO. [Certain]
2. Common ERP practice lowers the open-to-receive quantity at receipt and uses the accepted quantity for payment (sources above). Holding the whole PO Open until QC differs from that practice; two quantities give the same control without the cap risk. [Likely]
3. Letting QC choose the destination changes the QC handover rules (`docs/modules/qc/handover-to-fg/README.md` BR1–BR4) and the composite foreign key of lots (`schema.prisma:2672`); open arrivals, lots, and handovers already hold a destination and need a migration rule. [Certain]
4. The FG destination rule for "Kertas Tester" lives on the PO today (`po.service.ts:1471-1495`); without a PO destination it must move to the QC handover. [Certain]
5. Four topics in one branch (receipt path, PO Open, destination, plus F1) make PR #378 much larger; the user chose to continue on that branch and to deliver F1 separately. [Certain]

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Purchasing | Record shipments, mark a shipment arrived | `purchase:tracking:write` + `purchase:po:<category>:receive` + `qc:incoming:create` | PO category read grant | implemented |
| Purchasing | Follow up a REJECT | `purchase:po:<category>:order` | PO category | implemented |
| QC Incoming | Receive, count, decide | `qc:incoming:receive`, `qc:incoming:count`, `qc:incoming:decide` | all QC warehouses (as today) | implemented |
| QC Incoming | Pick the destination at Penyerahan RM | `qc:handover:write` | as today | implemented |
| RM warehouse | Approve and receive the handover | `qc:handover:approve-rm`, `qc:handover:receive` | as today | implemented |

A system position passes every permission check. Do not use it to show a 403 or a hidden control.

## Scope

In scope:
- One delivery record: the Tracking shipment carries the SJ; its arrival creates the QC incoming; "Catat Kedatangan" on the PO detail is removed (BR1, BR2, BR9, BR13).
- PO Open drops at the QC count; the arrival cap counts received but uncounted goods; REJECT follow-up by Purchasing (BR3–BR6).
- No destination warehouse on the PO; QC picks it per lot at Penyerahan RM; the paired-FG rule moves there (BR7, BR8).
- Cutover for records in progress (BR12); one coverage source for the PO, Tracking, and QC numbers (BR15).
- The Tracking production form names the supplier's production (BR14).
- F4: master price for appended manual PO lines (BR10).

Out of scope:
- F1 approval without hierarchy (BR11): decided here, delivered as a separate job (user).
- Supplier return or claim documents; payment terms after a REJECT or a remainder cancel (D1); charge conversion on a currency change (D2); invoice matching (user, Q11).

## Business rules

Draft rules from question round 1 (sources in Clarifications). Examples follow after round 2.

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | One supplier delivery has one record: the Tracking shipment, which carries the SJ reference, items, and quantities. | Q3 | service | implemented |
| BR2 | Marking a shipment arrived requires a QC warehouse and creates its QC incoming. | Q3 | service | implemented; replaced 2026-12-11 by [shipment-arrival](../shipment-arrival/README.md) BR2, BR3: the shipment save with a document creates the QC incoming; `Tandai Tiba` removed |
| BR3 | Physical receipt posts the goods to QC HOLD and does not change the PO Open quantity. | Q1 | service | implemented; superseded for incomings received after the arrival-document part B release: the receive posts GOOD on the destination (arrival-document BR15, BR20) ([arrival-document](../../qc/arrival-document/README.md)) |
| BR4 | The QC count sets the received quantity and lowers the PO Open quantity by the counted quantity. | Q1 | service | implemented; superseded for new incomings: the PO Open falls at the receive (arrival-document BR16); count deltas adjust it (BR17) ([arrival-document](../../qc/arrival-document/README.md)) |
| BR5 | A new arrival is capped by the PO Open quantity minus active arrivals minus the quantity received but not yet counted. | Q1, weak point 1 | service | implemented |
| BR6 | A REJECT decision leaves the rejected quantity "menunggu tindak lanjut Purchasing"; Purchasing then picks "minta pengganti", which reopens it in the PO Open, or "tutup kurang", which keeps it closed. | Q2, Q6 | service | implemented |
| BR9 | One shipment has exactly one arrival and one QC incoming; a split delivery is two shipments. | Q7 | service + DB constraint | implemented |
| BR10 | A manual PO line gets the supplier master price when its RM is chosen, also for a line added after the first one. | Q8, REPORT F4 | form | implemented |
| BR11 | (F1, [plan 2026-11-22-po-approval-general](../../../plans/2026-11-22-po-approval-general.md)) Any user with the PO approve permission of the PO category may decide it, except its creator and its submitter. | Q5 | service | implemented |
| BR12 | A QC incoming created before the release keeps the old rules until it is closed; every arrival after the release starts from a Tracking shipment. | Q9 | service + data migration | implemented |
| BR13 | Marking a shipment arrived requires the arrival date; an empty ship date takes the arrival date. | Q12 | service | implemented; replaced 2026-12-11 by [shipment-arrival](../shipment-arrival/README.md) BR16: the arrival date (ATA) comes from `Terima Fisik` |
| BR14 | The Tracking production progress is the supplier's production, and the screen says so. | Q11, tracking BR14, BR29 | UI | implemented |
| BR15 | Per PO item, Dikirim, Dalam QC, Diterima, and Open show the same values on the PO detail, the Tracking detail, and QC Incoming. | Q10 | service (one coverage source) | implemented |
| BR16 | The user who made a QC decision cannot pick the follow-up of its REJECT. | S14 (design review r1 D1-F3) | service | implemented |

Definitions used by the rules (ASSUMPTION A1, A2 in Clarifications): Dikirim = sum of the item quantity of shipments with a ship date; Dalam QC = quantity physically received and not yet decided (HOLD); Diterima = counted quantity minus the REJECT quantity marked "minta pengganti"; Open = ordered − cancelled − Diterima.

## Acceptance criteria

QA scope: a QA report is needed (`docs/qa/README.md`): ACs for black box, BRs for white box. AC16 and BR11 (F1) are tested in the F1 delivery ([plan 2026-11-22-po-approval-general](../../../plans/2026-11-22-po-approval-general.md), QA report `docs/qa/2026-11-22-po-approval-general.md`).

Example PO: one item, 1.000 PCS ordered, Purchasing records shipments in Tracking.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given the PO, when Purchasing records shipment SJ-01 with 600 PCS and a ship date, then Tracking shows Dikirim 600 and the PO detail offers no separate "Catat Kedatangan". | Tracking shipment, PO detail | QA black box |
| AC2 | BR2 | Given SJ-01, when Purchasing marks it arrived with QC warehouse "QC Incoming Pusat", then one QC incoming for SJ-01 exists with SJ qty 600. | Tracking shipment | QA black box |
| AC3 | BR2 | Given SJ-01, when Purchasing marks it arrived without a QC warehouse, then the request is refused and no QC incoming exists. | Tracking shipment | QA black box |
| AC4 | BR3 | Given the arrival of SJ-01, when QC receives 600 physically, then HOLD is 600 and Open stays 1.000. | QC Incoming, PO detail | QA black box |
| AC5 | BR4 | Given 600 received and not counted, when QC counts 580, then Diterima is 580 and Open is 420. | QC Incoming, PO detail | QA black box |
| AC6 | BR5 | Given Open 1.000 and 600 received but not counted, when Purchasing marks SJ-02 with 500 arrived, then it is refused because only 400 can arrive; with 400 it is accepted. | Tracking shipment | QA black box |
| AC7 | BR6 | Given 580 counted, when QC decides 550 GOOD and 30 REJECT, then the 30 wait as "menunggu tindak lanjut Purchasing", Diterima stays 580, and Open stays 420. | QC Incoming, PO detail | QA black box |
| AC8 | BR6 | Given the 30 waiting, when Purchasing picks "minta pengganti", then Diterima is 550 and Open is 450. | PO detail | QA black box |
| AC9 | BR6 | Given the 30 waiting, when Purchasing picks "tutup kurang", then Diterima stays 580 and Open stays 420. | PO detail | QA black box |
| AC10 | BR6 | Given the 30 waiting, when a QC user without the Purchasing permission picks an outcome, then the request is refused with 403. | PO detail | QA black box |
| AC11 | BR7 | Given a PO from a WO without a destination, when it is submitted, approved, and arrives, then no step asks for a destination. | PO detail, Tracking | QA black box |
| AC12 | BR7 | Given 550 GOOD in the lot, when QC hands it over to RM warehouse "Produksi", then RM GOOD stock in "Produksi" rises by 550. | Penyerahan RM | QA black box |
| AC13 | BR8 | Given a lot of a non-tester RM, when QC picks an FG warehouse at the handover, then the handover is refused with 422 and stock does not move. | Penyerahan RM | QA black box |
| AC14 | BR9 | Given SJ-01 already arrived, when Purchasing marks SJ-01 arrived again, then the request is refused and only one QC incoming exists. | Tracking shipment | QA black box |
| AC15 | BR10 | Given a manual draft for HELICONIA, when the user adds a second line and picks TS110E-HOL, then the line price is Rp169 from the master price. | PO wizard | automated test |
| AC16 | BR11 | Given a PO submitted by a Developer account, when the Purchasing manager with the approve permission approves it, then the PO is issued; when its creator approves it, then the request is refused. | PO detail | QA black box |
| AC17 | BR12 | Given a QC incoming created before the release and not yet received, when QC receives 300 after the release, then Open drops by 300 at the receipt, as under the old rule. | QC Incoming | automated test |
| AC18 | BR13 | Given SJ-03 without a ship date, when Purchasing marks it arrived on 21 Nov 2026, then the ship date is 21 Nov 2026 and Dikirim includes SJ-03. | Tracking shipment | QA black box |
| AC19 | BR14 | Given the production dialog, when Purchasing opens it, then its title and labels name the supplier's production. | Tracking detail | visual |
| AC21 | BR16 | Given the 30 waiting and a user who holds the order key and made the QC decision, when that user picks an outcome, then the request is refused with 403. | PO detail | QA black box |
| AC20 | BR15 | Given AC5, when the user opens the PO detail, the Tracking detail, and QC Incoming, then each shows Dikirim 600, Dalam QC 580, Diterima 580, Open 420. | PO detail, Tracking, QC Incoming | QA black box |
| AC22 | BR17 | Given a Role with the Tandai Tiba keys and no Warehouse key, when it opens Tandai Tiba, then the select lists every active `QC_INCOMING` Warehouse | Tandai Tiba dialog | route test + UI test |
| AC23 | BR17 | Given a token without `purchase:tracking:write`, or without `qc:incoming:create`, when it calls the lookup, then 403 | – | route test |
| AC24 | BR17 | Given that same Role without a Warehouse key, then the sidebar shows no "Daftar Gudang" | sidebar | UI test |
| BR7 | A PO has no destination warehouse; QC picks the RM or FG warehouse per lot at Penyerahan RM. | Q4 | service | implemented; superseded for new incomings: Purchasing picks the destination at Tandai Tiba and QC may change it at Terima Fisik (arrival-document BR12–BR14); no Penyerahan RM for them ([arrival-document](../../qc/arrival-document/README.md)) |
| BR8 | An FG destination at Penyerahan RM accepts only "Kertas Tester" RM that has an active paired FG. | Q4, `docs/modules/qc/handover-to-fg/README.md` BR2 | service | implemented |
| BR17 | Tandai Tiba lists its QC warehouses through a tracking lookup: active `QC_INCOMING` Warehouses, slug and name only. The lookup needs `purchase:tracking:write` and `qc:incoming:create`. A purchasing Role needs no Warehouse key (BR7). | user 2026-11-22 (stock opname branch) | service + FE | implemented ([plan](../../../plans/2026-11-22-stock-opname-gudang.md)) |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Double arrival | The same shipment is marked arrived twice, or twice in parallel | One QC incoming; the second request gets 409 | BR9, S11, D12 | `tracking.arrival.test.ts` (AB1 parallel arrivals) | implemented |
| AB2 | Over-arrival race | Two shipments of 400 each marked arrived in parallel while only 400 can arrive | One succeeds, the other is refused; the cap is never passed | BR5, D14 | `tracking.arrival.test.ts` (two shipments against one room), `incoming.coverage.test.ts` (receive racing an arrival) | implemented |
| AB3 | Double REJECT follow-up | Purchasing sends "minta pengganti" twice, or both outcomes in parallel | One outcome is stored; Open changes once | BR6, S11 | `po.reject-followup.test.ts` (parallel outcomes) | implemented |
| AB4 | Tampered destination | The handover request names an FG warehouse for a non-tester RM, or a QC_INCOMING warehouse | 422; stock does not move | BR7, BR8, S10 | `handover.destination.test.ts` (AC13, AB4) | implemented |
| AB5 | Old-rule bypass | A pre-release QC incoming is replayed through the new arrival path | Refused; the old document keeps its rules | BR12 | `incoming.routes.test.ts` (409 `ARRIVAL_VIA_TRACKING`) | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | Reject follow-ups are never deleted; shipments keep their rules but lock after arrival | S13, S17 posted records |
| D12 | Arrival, follow-up, and handover are conditional writes with `expected_revision` / `expected_version` | stale writes answer 409 |
| D13 | Unique `qc_incomings.tracking_shipment_id`; CHECKs on `purchase_reject_followups` and `coverage_rule` | invariants in the database ([data.md](data.md)) |
| D14 | PO row lock first for every coverage and arrival-room writer | [flow.md](flow.md#locking-d14) |
| S11 | `idempotency_key` on arrival and follow-up; replay returns the first response | double submit (AB1, AB3) |
| S05 | Tracking and PO category read grants scope every read and write | existing tracking BR6 |
| H06 | Additive responses; two changed routes used only by the web app | [api.md](api.md) |
| A02 | Cross-module work through `internal/` primitives, no cross-feature service import | [flow.md](flow.md#cross-module-calls) |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-11-21; success signal Q10 |
| C2 | Actors, permissions, scope | Clear | Purchasing marks arrival (Q3) and picks the REJECT outcome (Q6); QC receives, counts, decides, and picks the destination (Q4); permission keys in design |
| C3 | Scope and non-goals | Clear | Q8, Q11, Scope section |
| C4 | Rules and examples | Clear | BR1–BR17, AC1–AC24 |
| C5 | Data, lifecycle, delete strategy | Clear | cutover, additive migration (Q9); posted receipts and counts stay immutable (S13) |
| C6 | States and transitions | Clear | shipment → arrived → QC incoming → received → counted → decided → REJECT follow-up (BR1–BR6, BR9) |
| C7 | UX flow and list mode | Clear (A3) | screens named in AC rows; layout and wording in feature-design (ui.md); existing lists keep their mode |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB5, AC3, AC6, AC10, AC13, AC14 |
| C9 | Integrations and background work | Clear | integration API reads the PO destination (`integration/purchase-order/purchase-order.service.ts:19,71`): it returns null for new POs; no job changes |
| C10 | Non-functional, privacy, compliance | Clear | stock and quantity invariants (S10, S12); audit on every mutation (S02) |
| C11 | Impact on modules and the contract | Clear | purchase po, tracking, coverage; qc incoming, handover; integration API; `@erp/shared` purchase and qc contracts (findings) |
| C12 | Terminology | Clear | Dikirim, Dalam QC, Diterima, Open defined under Business rules (A1) |
| C13 | Completion signal | Clear | AC1–AC24 (QA black box or automated test) |

## Clarifications

### Session 2026-11-21

- User: one receipt path; Purchase records the SJ but the PO Open must not drop until QC approves the SJ; adjust the checks.
- User: no destination warehouse at PO creation, from a WO or manual; Purchasing picks the QC warehouse at arrival; QC picks the transfer warehouse.
- User: F1 — PO approval should be general.
- User: discuss F1 together, deliver it separately; continue on branch `feature/purchase-order-tracking`; run as a pipeline.
- Q1 When does the PO Open (supplier remainder) drop? → After the QC count, not at physical receipt; one number. A quality decision does not change it, except a REJECT under Q2. Consequence (weak point 1): the arrival cap also subtracts the quantity received but not yet counted.
- Q2 Does a REJECT reopen the supplier remainder? → Chosen per decision: "minta pengganti" reopens the rejected quantity; "tutup kurang" keeps it closed.
- Q3 Which record is the one delivery record? → The Tracking shipment is the SJ. When the goods arrive, Purchasing marks the shipment arrived and picks the QC warehouse, which creates the QC incoming. "Catat Kedatangan" on the PO detail is removed.
- Q4 Who decides the destination warehouse? → QC, at Penyerahan RM, per lot (RM or FG warehouse). The PO has no destination. The "Kertas Tester" paired-FG rule is checked at the handover.
- Q5 (F1) What does "approval general" mean? → No hierarchy: any user with the PO approve permission of that category may decide, except the creator and the submitter (SoD). Rank and division no longer apply. This replaces purchase README BR1–BR7 (#110). Delivered as a separate job.
- Q6 Who picks "minta pengganti" or "tutup kurang", and when? → Purchasing, after the QC decision. The rejected quantity waits as "menunggu tindak lanjut Purchasing" until Purchasing picks.
- Q7 A shipment arrives in parts? → One shipment has one arrival. A split delivery is recorded as two shipments.
- Q8 (F4) When is the appended-line price fixed? → On this branch, with the redesign (the agent recommended a separate `bugfix/` branch from `main`; the user chose this branch).
- Q9 Records in progress at release? → Cutover: a QC incoming created before the release finishes under the old rules; every new arrival goes through a Tracking shipment; the destination of an existing PO stays as the default that QC may change; the migration only adds, and does not recompute old coverage.
- Q10 Success signal? → Per PO item, the quantities Dikirim, Dalam QC, Diterima, and Open are equal on the PO detail, the Tracking detail, and QC Incoming at the same moment.
- Q11 Non-goals? → Out: supplier return or claim documents; payment terms following a REJECT or a remainder cancel (D1) and charge conversion on a currency change (D2); invoice matching (3- and 4-way). In (user): the Tracking production form must state clearly that it is the supplier's production ("bener kan Produksi dari Suppliers bukan produksi Perusahaan saya … coba form sesuaikan dengan baik"); confirmed by tracking BR14 and BR29.
- Q12 Marking a shipment arrived without a ship date? → Arrival implies shipment: the arrival date is required, and an empty ship date takes the arrival date, so Dikirim counts the shipment.

### Session 2026-11-21 (design)

- D1 How does Purchasing mark a shipment arrived? → A dedicated "Tandai Tiba" action on the shipment opens a dialog: arrival date, QC warehouse, SJ number (prefilled from the reference), SJ date (prefilled from the ship date), notes. After arrival the shipment items and quantities lock; corrections go through QC. A QC cancel before physical receipt reopens the shipment.
- D2 Permission for "Tandai Tiba"? → `purchase:tracking:write` + the PO category `receive` key + `qc:incoming:create` (the keys of the old "Catat Kedatangan" plus tracking write). No new key.
- D3 Where and with which key is the REJECT follow-up done? → A "Tindak Lanjut REJECT" section on the PO detail, one action per row with a required reason, key `purchase:po:<category>:order` (the key of Batalkan Sisa, `apps/api/src/modules/application/purchase/po/po.route.ts:98`). Tracking and QC show the status only.
- D4 How does QC pick the destination at Penyerahan RM? → One destination per handover, picked by QC in the handover editor (RM, or FG when every lot is a "Kertas Tester" RM with an active paired FG). New lots carry no destination from the PO.

- ASSUMPTION A1: Dalam QC = quantity physically received and still in HOLD (counted or not). Default chosen by the agent; confirm at the Ready stop.
- ASSUMPTION A2: Diterima = counted quantity minus the REJECT quantity marked "minta pengganti"; a REJECT still waiting counts as received until Purchasing picks.
- ASSUMPTION A3: screen layout, labels, and wording (Tracking shipment arrival, REJECT follow-up, handover destination picker, supplier production form) are decided in feature-design (`ui.md`); existing list screens keep their list mode.

## Ready

Ready: 2026-11-21, user (Mikael Aditya N). A1–A3 accepted at the Ready stop. Next: SA (`feature-design` step 6 part A: `ui.md` requirements).
