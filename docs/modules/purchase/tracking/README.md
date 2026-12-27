# Purchase Order Tracking

Status: implemented. [Approved plan](../../../plans/2026-11-18-purchase-order-tracking.md).

Design: [UI](ui.md), [API](api.md), [data](data.md), [flow](flow.md).

## Problem and impact

Purchasing follows supplier production, shipping and shortages in a separate workbook. Warehouse data enters through an external sheet. An operator needs to find the next follow-up from the issued PO and trace quantities through split shipments and QC Incoming.

The success signal is one ERP view that answers what is pending with the supplier, in transit, and physically received for each PO Item. Authorized Purchasing staff update the tracker. Access to tracking data requires explicit RBAC grants.

The first release includes Import, Local and Fragrance POs. Use the same three production stages for all categories. Apply the PO category read grants to scope tracking access.

One shipment can include several items from the same PO. Purchasing records the supplier's or carrier's ETA and the actual arrival date. ERP receipt coverage supplies the physical receipt quantity per PO Item.

Use ERP for new tracking. Enter progress for active POs manually. Keep the workbook as a historical reference. Keep PO approval, receipt posting, stock valuation, payment and Forecast RM in their existing flows.

Show all active POs by default. Include completed and cancelled POs in history, including POs closed before rollout. Label unavailable tracking data. Keep cancelled PO tracking read-only. Authorized Purchasing staff can correct completed PO tracking with a reason. Retain the change history. Defer tracking export.

## User flow requirements

Open the active PO list. Filter by category or status, or open history. Open a PO to review item progress, shipment milestones, quantities received and the audit history. Follow access grants for every view. Use server-side pagination for both lists. Show an empty state for valid filters with no results. Show an error and retry action when loading fails.

## Codebase findings

- Exists: `PurchaseOrderStatus` has `ORDERED`, `PARTIALLY_RECEIVED`, `RECEIVED` and `CANCELLED`. PO header and PO Item have `expected_delivery_date`. Each PO Item has the RM snapshot, unit, ordered quantity and cancelled quantity. (`apps/api/prisma/schema.prisma:51`, `:1448`, `:1555`)
- Exists: PO detail exposes `payment_status` and computes `estimated_arrival_date` from PO date plus item lead time. That estimate and the supplier shipment ETA have different inputs. (`apps/api/src/modules/application/purchase/internal/purchase-order.mapper.shared.ts:211`, `:239`)
- Exists: QC Incoming uses PO Item references, posted receipts, count corrections and active incoming quantities. Assigned incoming quantity and received quantity are separate values. (`apps/api/src/modules/application/qc/incoming/incoming.service.ts:190`, `:345`, `:748`)
- Reuse: QC Incoming combines its own action permission with PO category access. Apply that access pattern to tracking. Reuse supplier coverage and transactional activity logging where the requirements fit. (`packages/shared/src/rbac/permissions.ts:129`, `:141`, `:153`, `:169`, `apps/api/src/modules/application/qc/incoming/incoming.route.ts:75`, `apps/api/src/modules/application/purchase/internal/purchase.coverage.shared.ts:166`, `apps/api/src/lib/activity-logger.ts:41`)
- Exists: the permission middleware recognizes the ERP system position. (`apps/api/src/middleware/permission.ts:12`, `:25`)
- Exists: QC Incoming has a reasoned correction action and checks over-receipt quantities. Tracking records shipment facts. QC owns the receipt tolerance and stock effects. (`apps/api/src/modules/application/qc/incoming/incoming.route.ts:117`, `apps/api/src/modules/application/qc/incoming/incoming.service.ts:799`)
- Reuse: the Purchase worklist supports server-side pagination and category and status filters. Use those concepts for the active and history lists. (`packages/shared/src/purchase/po/po.schema.ts:267`, `:276`, `apps/web/src/features/purchase/po/po-navigation.ts:9`)
- Exists: PO cancellation operates on mutable issued POs and checks the PO version. Use the resulting lifecycle state to decide tracking visibility and editability. (`apps/api/src/modules/application/purchase/po/po.service.ts:1628`)
- Affected: CodeGraph found PO detail, amendment and QC Incoming callers of `loadSupplierCoverageForItems`. Forecast RM and the integration PO API consume `supplierCoverageCtes`. Shipment updates should leave these quantities unchanged unless planning scope is approved. (`apps/api/src/modules/application/purchase/po/po.service.ts:573`, `apps/api/src/modules/application/forecast/rm/internal/rm-open-po.shared.ts:25`, `apps/api/src/modules/integration/purchase-order/purchase-order.service.ts:43`)
- Not found: a dedicated PO tracking flow, repeatable shipment tracking records, or an `IN_TRANSIT` PO status in the inspected branch at `a744a8d44`. (`apps/api/prisma/schema.prisma:51`, `apps/web/src/components/layout/sidebar.config.ts:320`, `docs/product-context.md:128`)
- Practice: a PO Item can have multiple dated deliveries with separate quantities. [Microsoft Dynamics 365 delivery schedules](https://learn.microsoft.com/en-us/dynamics365/supply-chain/procurement/tasks/create-purchase-order-delivery-schedule)
- Practice: expected shipping and delivery are separate dates. Supplier confirmation can be partial and can carry separate schedules. [SAP Order Confirmation](https://help.sap.com/docs/sisgw/sap-ariba-cloud-integration-gateway-overview-guide/order-confirmation)
- Practice: a shipping container or voyage can carry multiple PO lines. The first release tracks shipments within one PO, per Q2. [Microsoft Dynamics 365 voyages](https://learn.microsoft.com/en-us/dynamics365/supply-chain/landed-cost/manage-voyages)
- Practice: check permissions on each request. Match access to the PO category and action. [OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html)
- Practice: personal contact data requires a processing basis and safeguards. Article 11 distinguishes financial records from other business records. Apply the authorized business retention schedule. Preserve records and corrections in the first release. [UU 27/2022](https://peraturan.bpk.go.id/Details/229798/uu-no-27-) · [UU 8/1997](https://jdih.kemenkeu.go.id/dok/uu-8-tahun-1997/overview)
- Practice: use a database transaction for a multi-write operation that must commit or roll back as one unit. Verify version and transition rules during design. [PostgreSQL transactions](https://www.postgresql.org/docs/current/tutorial-transactions.html) · `.agents/skills/backend-dev-flow/references/rules.md:117`.
- Recommendation: build tracking on the issued PO and PO Item. Start with supplier progress, repeatable shipments, exceptions and QC receipt visibility.

## Spreadsheet evidence

Read all five sheets of the user-provided workbook export. Counts use rows after header row 9 with a nonempty PO-number value, including cached formula values. The export is a workflow sample.

| Sheet | Evidence | Requirement implication |
| --- | --- | --- |
| `IMPORT26` | 495 rows, 103 distinct PO numbers, 47 second-shipment quantities, and 8 third-shipment quantities. | Support split shipments. Include planned and actual production dates, blockers, shipping reference, ETA and ATA. |
| `LOCAL26` | 250 rows, 59 distinct PO numbers, 28 second-shipment quantities, and 23 third-shipment quantities. All PO-number values come from formula caches. | Use the local flow as evidence for split shipments. |
| `OUTSTANDING IMPORT`, `OUTSTAND LOCAL` | Cached dashboards show 25 and 11 outstanding POs, respectively. They use shipping gaps for outstanding and display quantities as `pcs`. | Define the shipping backlog separately from receipt shortage. Group quantity totals by unit. |
| `WAREHOUSE` | External formula data shows a receipt example of 903 against 1,000, with a shortage of 97. | Derive physical receipt and shortage from ERP receipt coverage. |

### Weak points

- `IMPORT26!AS10` marks overall completion when shipped equals ordered. Open QC receipt can still exist. `IMPORT26!AQ10` calculates shipped minus ordered, so the workbook represents a shipping shortfall as negative.
- `IMPORT26!AT10` flags any nonempty shipping lead-time status. That condition includes `ON TRACK` and `EARLY`. Define attention by actionable exceptions.
- `IMPORT26!AG37` displays a cached delay of 46,087 days. Require the dates needed by a delay calculation. Q11 selects manual ETA entry over the workbook's transport defaults in `U3:V4`.
- `IMPORT26` has 26 missing SKU values among qualifying rows. The sheets have two and three repeated PO/SKU keys, respectively. Use ERP PO Items when entering progress for active POs.
- Some displayed values depend on `IMPORTRANGE` and cached formulas. Dashboard values and cached status counts describe the export only.

## Business rules

Q1–Q14 record the user decisions. Source references accompany rules derived from the workbook or ERP behavior.

| ID | Rule | Source |
| --- | --- | --- |
| BR1 | Tracking references issued ERP PO Items in Import, Local and Fragrance categories. | User Q1; PO lifecycle, `apps/api/prisma/schema.prisma:51` |
| BR2 | A PO Item can appear in multiple shipments with separate quantities. | User Q2; workbook shipment columns |
| BR3 | Update shipped quantity independently of the supplier receipt quantity. | User Q3; workbook `IMPORT26!AP10` and `WAREHOUSE` |
| BR4 | Read physical receipt and corrections per PO Item from ERP receipt coverage. | User Q3; `purchase.coverage.shared.ts:22` |
| BR5 | Flag a shipment as overdue when its ETA has passed and actual arrival is missing. | User Q3 and Q11; workbook `IMPORT26!AT10`, `AG37` |
| BR6 | Require both the tracking read grant and PO category read access for tracking data. | User Q4 and Q6; `packages/shared/src/rbac/permissions.ts:129`, `:141`, `:153`, `:169` |
| BR7 | Show payment status from the PO. | `purchase-order.mapper.shared.ts:211`; workbook column I |
| BR8 | Show aggregate quantities by unit of measure. | Workbook `IMPORT26` and `LOCAL26`, column H |
| BR9 | Each shipment contains items from one PO. | User Q2 |
| BR10 | Record actual arrival as a shipment milestone. Replaced 2026-11-22 by [receipt flow BR2, BR13](../receipt-flow/README.md#business-rules): "Tandai Tiba" sets the arrival date and creates the QC incoming. | User Q3; replaced again 2026-12-11 by [shipment-arrival](../shipment-arrival/README.md) BR16: the ATA is the `Terima Fisik` date |
| BR11 | Purchasing staff need an explicit tracking write grant and read access to the affected PO. | User Q4 |
| BR12 | Hide tracking navigation and data from users without tracking access. | User Q4; OWASP Authorization Cheat Sheet |
| BR13 | Enter active PO progress manually in ERP at rollout. | User Q5 |
| BR14 | Use Waiting, In Production and Ready to Ship for supplier production in all PO categories. The screen names it the supplier's production ([receipt flow BR14](../receipt-flow/README.md#business-rules)). | User Q7 |
| BR15 | ~~Allow shipment confirmation for ready stock without a production update.~~ Superseded by [termin-tracking](../termin-tracking/README.md) BR37 (a shipment carries only finished production) and, since the production batches change (2026-12-14), by the batch rule PB-BR3 in the [plan](../../../plans/2026-12-14-purchase-production-batch.md): an item ships up to its BR31 room minus the quantity not finished yet. | User Q7; user 2026-12-12 |
| BR16 | ~~Record the actual shipped quantity above net ordered quantity when Purchasing supplies a reason.~~ Replaced 2026-11-23 by BR31 (user, QC branch `feature/qc-count-decision-ux` change 3): a shipment quantity above the shippable quantity is refused; no reason allows it. | User Q8; replaced by BR31 |
| BR17 | Show the excess shipped quantity as a discrepancy. A cancelled PO shows no excess shipped quantity. Since BR31 an excess comes from shipments saved before 2026-11-23, or from a follow-up shipment that a QC count shortage allows (order 100, shipped 100, counted 98, follow-up 2: shipped 102). The follow-up flag for an excess is gone: [lot-inspection](../../qc/lot-inspection/README.md) BR28–BR31 show the flags from the received and the counted quantity. | User Q8; user QA Q7 (2026-11-20) |
| BR18 | Show all ordered and partially received POs by default. | User Q9; PO lifecycle, `apps/api/prisma/schema.prisma:51` |
| BR19 | Keep completed and cancelled POs available in tracking history. | User Q9 |
| BR20 | Require a reason when authorized Purchasing staff correct tracking on a completed PO. | User Q10 |
| BR21 | Preserve the change history of each correction. | User Q10 |
| BR22 | Purchasing enters the ETA from the supplier or carrier. | User Q11 |
| BR23 | Keep cancelled PO tracking read-only in the first release. | User Q12 |
| BR24 | Defer tracking export in the first release. | User Q13 |
| BR25 | Include completed and cancelled POs from before rollout in history. | User Q14 |
| BR26 | Label unavailable tracking data as unavailable. | User Q14 |
| BR27 | Retain tracking records through PO completion and cancellation. | User Q9, Q10, Q12 and Q14; `.agents/skills/backend-dev-flow/references/rules.md:117` |
| BR28 | Show remaining to ship as net ordered quantity less shipped quantity, with a minimum of zero. | User Q2 and Q8; workbook `IMPORT26!AP10:AQ10` |
| BR29 | Record supplier production dates and blocker notes per PO Item. | Workbook `IMPORT26!J9:Q9`; user Q7 |
| BR31 | The quantity of a PO Item on a shipment may not exceed its shippable quantity: the arrival room of the receipt flow (supplier open − active arrivals − received but not counted, receipt flow BR5) minus the quantities of the other shipments of that PO Item that have not arrived, planned or confirmed. A create, or an edit that raises a quantity, above it is refused (422, at the quantity field). An edit that keeps or lowers a quantity is allowed, so a shipment saved before this rule stays editable. A QC count shortage raises the supplier open quantity, so a follow-up shipment fits again. A count surplus does not lower the shippable quantity ([lot-inspection](../../qc/lot-inspection/README.md) BR27) | user 2026-11-23 (QA of the QC branch: a shipment of 200 on a PO Item of 100 that had arrived in full) | service, form | implemented ([plan](../../../plans/2026-11-23-qc-count-decision-ux.md) change 3) |
| BR32 | The tracking detail response returns the shippable quantity per PO Item (`shippable_qty`); the detail table keeps its `Sisa Kirim` column. `Tambah Pengiriman` shows only when a PO Item has a shippable quantity above 0; the shipment sheet shows "Sisa dapat dikirim" per item and has no over-shipment reason | user 2026-11-23 | page, form | implemented ([plan](../../../plans/2026-11-23-qc-count-decision-ux.md) change 3) |
| BR30 | Record the transport method, shipping confirmation date and tracking reference for each shipment. | Workbook `IMPORT26!R9:Y9`; user Q2 |

## Acceptance criteria

| ID | Rule | Given / when / then | Screen |
| --- | --- | --- | --- |
| AC1 | BR1 | Given an issued PO Item in each category, when Purchasing opens tracking, then it shows the supplier, item and ordered quantity. | [List](ui.md#po-tracking) |
| AC2 | BR1 | Given a draft PO, when an operator tries to record a shipment, then ERP rejects the operation. | [Shipment](ui.md#shipment-page) |
| AC3 | BR2 | Given 1,000 ordered, when shipments of 600 and 400 are confirmed, then ERP shows both and 1,000 shipped. | [Shipment](ui.md#shipment-page) |
| AC4 | BR3 | Given 1,000 shipped and no posted receipt, when tracking opens, then it shows 1,000 shipped and zero received. | [PO detail](ui.md#po-tracking-detail) |
| AC5 | BR4 | Given 1,000 ordered and 903 posted, when no cancellation or other shortage settlement exists, then supplier coverage shows 97 open. | [PO detail](ui.md#po-tracking-detail) |
| AC6 | BR5 | Given an open shipment without an ETA, when tracking evaluates it, then it flags the missing date and shows no overdue duration. | [PO detail](ui.md#po-tracking-detail) |
| AC7 | BR6 | Given tracking read and local PO read grants, when the operator requests an import PO tracking record, then ERP denies access. | [List](ui.md#po-tracking) |
| AC8 | BR11 | Given a reader without the tracking write grant, when they submit an ETA change, then ERP denies the write. | [Shipment](ui.md#shipment-page) |
| AC9 | BR7 | Given a PO changes to partially paid, when the operator reloads tracking, then tracking shows the PO payment state. | [List](ui.md#po-tracking) |
| AC10 | BR8 | Given 12 pieces and 2 litres remain unshipped, when a user checks the totals, then ERP shows both amounts with their units. | [PO detail](ui.md#po-tracking-detail) |
| AC11 | BR9 | Given one shipment contains two items from the same PO, when Purchasing saves it, then both items share that shipment. | [Shipment](ui.md#shipment-page) |
| AC12 | BR9 | Given a shipment for one PO, when Purchasing adds an item from another PO, then ERP rejects the change. | [Shipment](ui.md#shipment-page) |
| AC13 | BR10 | Given a shipment has arrived, when Purchasing records the actual date, then tracking shows that date. | [Shipment](ui.md#shipment-page) |
| AC14 | BR4 | Given shipment arrival and no posted receipt, when tracking opens, then the PO Item still shows zero received. | [PO detail](ui.md#po-tracking-detail) |
| AC15 | BR6 | Given a user has PO read only, when they request tracker data directly, then ERP denies access. | [List](ui.md#po-tracking) |
| AC16 | BR12 | Given a user has PO read only, when they open Purchase, then tracking navigation and tracking data stay hidden. | [List](ui.md#po-tracking) |
| AC17 | BR12 | Given a user lacks tracking access, when they request PO data, lists, totals or exports, then the responses omit tracking data. Exception since 2026-11-22: the PO detail shows `item_quantities.shipped_qty` (Dikirim) to a PO reader ([receipt flow BR15](../receipt-flow/README.md#business-rules)). | [List](ui.md#po-tracking) |
| AC18 | BR13 | Given an active ERP PO, when authorized Purchasing staff enter progress, then the tracker shows it for that PO. | [PO detail](ui.md#po-tracking-detail) |
| AC19 | BR11 | Given authorized Purchasing staff with the required tracking grants, when they record a valid ETA, then tracking shows the new date. | [Shipment](ui.md#shipment-page) |
| AC20 | BR6 | Given a user has both tracking read and matching PO category grants, when they open the tracker, then ERP shows authorized rows. | [List](ui.md#po-tracking) |
| AC21 | BR14 | Given an item in each PO category, when Purchasing updates production, then ERP offers the same three production stages. | [PO detail](ui.md#po-tracking-detail) |
| AC22 | BR15 | Given ready stock and no production update, when Purchasing confirms shipment, then tracking shows it as shipped. | [Shipment](ui.md#shipment-page) |
| AC23 | BR16 | ~~Given 1,000 net ordered, when Purchasing records 1,025 shipped with a reason, then tracking shows 1,025 shipped.~~ Replaced by BR31 and AC44–AC46: an excess is refused with or without a reason. | [PO detail](ui.md#po-tracking-detail) |
| AC24 | BR16 | ~~Given 1,000 net ordered, when Purchasing records 1,025 shipped without a reason, then ERP rejects the update.~~ Replaced by BR31: the update is refused with or without a reason. | [Shipment](ui.md#shipment-page) |
| AC25 | BR17 | Given 1,000 net ordered and 1,025 shipped, when tracking opens, then the excess shipped quantity is 25. | [PO detail](ui.md#po-tracking-detail) |
| AC26 | BR18 | Given a fully shipped PO awaits physical receipt, when the tracker opens, then the active list includes that PO. | [List](ui.md#po-tracking) |
| AC27 | BR19 | Given a tracked PO completes or is cancelled, when an authorized user opens history, then the tracker shows its recorded progress. | [List](ui.md#po-tracking) |
| AC28 | BR20 | Given a completed PO has an incorrect arrival date, when Purchasing enters the correct date and reason, then tracking shows the correction. | [Shipment](ui.md#shipment-page) |
| AC29 | BR20 | Given a completed PO, when Purchasing corrects a tracking entry without a reason, then ERP rejects the update. | [Shipment](ui.md#shipment-page) |
| AC30 | BR21 | Given Purchasing has corrected an actual arrival date, when an authorized user opens history, then they see both values, the actor and reason. | [PO detail](ui.md#po-tracking-detail) |
| AC31 | BR5 | Given ETA 10 January and actual arrival missing, when the list opens on 12 January, then it shows two days overdue. | [PO detail](ui.md#po-tracking-detail) |
| AC32 | BR22 | Given the supplier confirms 10 January, when Purchasing enters the ETA, then tracking shows 10 January. | [Shipment](ui.md#shipment-page) |
| AC33 | BR22 | Given the carrier has provided no ETA, when Purchasing records the transport method, then ETA stays empty. | [Shipment](ui.md#shipment-page) |
| AC34 | BR23 | Given a PO is cancelled, when Purchasing submits a shipment or arrival change, then ERP rejects it. | [Shipment](ui.md#shipment-page) |
| AC35 | BR24 | Given an authorized user opens tracking, when they look for export, then the tracker offers no export action. | [List](ui.md#po-tracking) |
| AC36 | BR25 | Given a PO completed before rollout, when an authorized user opens history, then the PO appears. | [List](ui.md#po-tracking) |
| AC37 | BR26 | Given a historical PO without tracking entries, when its detail opens, then shipment data is marked unavailable. | [PO detail](ui.md#po-tracking-detail) |
| AC38 | BR27 | Given a PO has shipments and corrections, when the PO is cancelled, then its recorded history remains available. | [PO detail](ui.md#po-tracking-detail) |
| AC39 | BR18 | Given a receipt reversal returns a PO to an active status, when the worklist reloads, then the PO appears as active. | [List](ui.md#po-tracking) |
| AC40 | BR28 | Given 1,000 net ordered and 600 shipped, when tracking opens, then it shows 400 remaining to ship. | [PO detail](ui.md#po-tracking-detail) |
| AC41 | BR29 | Given a supplier reports a delay, when Purchasing records a revised production date and blocker, then the item shows both. | [PO detail](ui.md#po-tracking-detail) |
| AC42 | BR30 | Given a carrier confirms a shipment, when Purchasing records the transport method, confirmation date and reference, then the shipment shows those values. | [Shipment](ui.md#shipment-page) |
| AC43 | BR17 | Given a PO with 1,000 shipped is cancelled, when tracking opens, then the item and unit totals show 0 excess shipped and no follow-up. | [PO detail](ui.md#po-tracking-detail) |
| AC44 | BR31 | Given PO Item Tuberose 100 that arrived and was counted in full (shippable 0), when Purchasing saves a new shipment of 200 (or any quantity above 0) for it, then the API returns 422 with a detail on that item's quantity: "Kuantitas melebihi sisa yang dapat dikirim (0)", and no shipment is saved | `/purchase/tracking/$poSlug` | API test + FE UI test + QA black box |
| AC45 | BR31 | Given PO Item 100 counted 98 by QC (supplier open 2), when Purchasing saves a follow-up shipment of 2, then it is saved; a shipment of 3 is refused (shippable 2) | `/purchase/tracking/$poSlug` | API test |
| AC46 | BR31 | Given PO Item 100 with a planned shipment of 60 not yet arrived, when Purchasing adds a second shipment of 50, then it is refused (shippable 40); 40 is saved | `/purchase/tracking/$poSlug` | API test |
| AC47 | BR31 | Given a shipment saved before BR31 that holds 200 on a PO Item of 100, when Purchasing changes its ETA or lowers its quantity, then the change is saved; raising its quantity is refused | `/purchase/tracking/$poSlug` | API test |
| AC48 | BR32 | Given a PO whose every PO Item has a shippable quantity of 0, when Purchasing opens the tracking detail, then `Tambah Pengiriman` is hidden; with one item above 0 it shows, and the sheet shows "Sisa dapat dikirim" per item and no over-shipment reason field | `/purchase/tracking/$poSlug` | FE UI test + QA black box |

QA scope: black box AC1–AC48, white box BR1–BR32 and abuse cases. Apply the Full tier QA report rule in `docs/qa/README.md:7`.

## Abuse cases

| Case | Proposed control |
| --- | --- |
| AB1. A repeated shipment confirmation could count the quantity twice. | Count one confirmation once. Verify by replaying the same action (BR2). |
| AB2. Two operators edit the same estimate concurrently. | Reject the stale update and preserve the latest saved values. Verify with two writers (BR22, D12). |
| AB3. A PO amendment can reduce the ordered quantity after shipment. | Preserve the shipped quantity and flag the discrepancy. Verify with a reduction after shipment (BR17). |
| AB4. A reader requests tracking outside their PO category. | Deny direct access and exclude those records from lists and totals. Verify with a local-only reader (BR6). |
| AB5. Standard PO responses or totals can expose restricted tracking data. | Apply the tracking read boundary to each result. Verify ordinary PO reads without tracking permission (BR12). |
| AB6. A receipt correction or reversal can change supplier coverage. | Recalculate from valid posted records. Verify a receipt reversal returns an eligible PO to the active list (BR4, BR18). |
| AB7. A shipment update races with PO cancellation. | Apply the PO lifecycle state when committing the update. Verify a write submitted after cancellation is rejected (BR23, D12). |

## Coverage

| ID | Category | Status and evidence |
| --- | --- | --- |
| C1 | Problem and outcome | Clear. User Q1 and workbook tracking and outstanding tabs. |
| C2 | Actors, permissions, scope | Clear. Q4 and Q6 confirm explicit RBAC grants with PO category boundaries. Authorized Purchasing staff write tracking. |
| C3 | Scope and non-goals | Clear. First-release categories, single-PO shipments, and manual rollout confirmed in Q1–Q5. |
| C4 | Rules and examples | Clear. Q1–Q14, BR1–BR30 and AC1–AC42. |
| C5 | Data, lifecycle, delete strategy | Clear. Q9, Q10, Q12 and Q14 require historical access. Preserve tracking and audit records in the first release (BR27, D11). |
| C6 | States and transitions | Clear. Q7, Q9, Q10 and Q12 cover production stages, active and history states, corrections and cancellation. |
| C7 | UX flow and list mode | Clear. Q9, Q13 and Q14 define the worklist and history scope. The user flow covers pagination, detail, empty results and load failure. |
| C8 | Edge, failure, and abuse cases | Clear. Q8 and Q12 cover over-shipment and cancellation. AB1–AB7 cover retries, concurrency, amendments, access, and receipt updates. |
| C9 | Integrations and background work | N/A. Q5 selects manual entry. Existing ERP data supplies receipts and payment status. |
| C10 | Non-functional, privacy, compliance | Clear. Q4, Q6, Q10 and Q13 confirm restricted access, audit history and deferred export. Use bounded lists (D10) and preserve records. |
| C11 | Impact on modules and the contract | Clear. PO Item and QC coverage are input sources per Q2 and Q3. Forecast RM uses the same coverage today. |
| C12 | Terminology | Clear. The user request names Purchase Order Tracking. Q3 separates actual arrival and physical receipt. |
| C13 | Completion signal | Clear. Verify AC1–AC48 and the abuse cases in branch QA per `docs/qa/README.md:7`. |

## Clarifications

### Session 2026-11-23 (QC branch change 3)

- Q: Allow a shipment above the ordered quantity (BR16)? → A: no; refuse above the shippable quantity (user, after a shipment of 200 on a fully arrived PO Item of 100 was saved and then could not arrive)
- Q: Shippable quantity? → A: arrival room minus the other shipments not yet arrived, planned or confirmed; a QC shortage reopens it (user)
- Q: Shipments that already exceed? → A: keep them; refuse only a create or a raise (user)
- Q: Over-shipment reason field? → A: remove it from the form; the API refuses above the shippable quantity whatever the reason; the contract field stays optional (user)

### Session 2026-11-18

- Run shape → Pipeline. Transport → Orca. Doc author → current Codex session.
- Doc reviewer → Claude Opus, high. Code reviewer → Codex `gpt-6.2-sol`, high. Review cap → five per stage.
- Contract, backend and frontend executors → Claude Sonnet. Finish → stop before push. GitHub tracking → no.
- Q1 → Include Import, Local and Fragrance in the first release.
- Q2 → A shipment can include several items from one PO.
- Q3 → Record actual arrival in tracking. Read physical receipt quantity from QC Incoming coverage.
- Q4 → Authorized Purchasing staff update tracking. Hide tracking from users without an explicit RBAC read grant. Preserve the PO category boundary.
- Q5 → Use ERP for new tracking. Enter progress for active POs manually.
- Q6 → Select readers through RBAC grants. A department name alone grants no access. Preserve PO category scope.
- Q7 → Use Waiting, In Production and Ready to Ship across the three categories. Ready stock can ship directly.
- Q8 → Record the actual over-shipment quantity, require a reason and show the difference.
- Q9 → Show all active POs by default. Keep tracking history accessible.
- Q10 → Allow Purchasing to correct completed PO tracking with a reason and change history.
- Q11 → Purchasing enters the ETA from the supplier or carrier.
- Q12 → Keep cancelled PO tracking read-only in the first release. Retain its history.
- Q13 → Defer CSV export in the first release.
- Q14 → Include old completed and cancelled POs. Mark unavailable tracking data.
- Design → Use one paged list report with Active and History tabs and one detail per PO. Use a page for a shipment edit with line items.

### Session 2026-11-20 (QA)

- QA Q7 → A cancelled PO shows no excess shipped quantity. Cancellation sets the net ordered quantity to 0, so every shipped piece looked like excess. Shipped, remaining and net quantities stay as recorded.
- QA Q6 → A list load failure after a filter or search change keeps the page and shows the error inside the list. The first load failure keeps the route error.

## SOP decisions

| Rule | Decision |
| --- | --- |
| S01, S05 | Combine tracking grants with the existing PO category scope. Apply scope before counts, totals and child lookups. |
| D10, FD04 | Use server-side pagination for both list tabs and paged detail collections. |
| D11, S17 | Retain tracking records and append-only changes. Preserve the previous values when correcting a shipment allocation. |
| D12–D14, S11 | Serialize tracking changes against the PO lifecycle. Reject stale revisions and replay a committed command once. |
| H06 | Add a separate tracking API and shared contract. Preserve existing PO and QC wire formats. |
| D03 | Apply tracking changes directly in the request transaction. |
| A02, A01 (declared provider edges, 2026-12-08, [ADR 0030](../../../architecture/0030-cross-feature-imports-two-lanes.md)) | Two edges stay on the S1 allow list. E4: `purchase/tracking/` → `qc/incoming/internal/` (4 imports: `tracking.service.ts` for `createArrivalIncoming`, `lockArrivalShipment`, the arrival file helpers, and the arrival lock; `tracking.controller.ts` for the file input type). Tracking creates the arrival incoming, a QC write, in the tracking transaction, so the call cannot split. E5: `qc/incoming/` → `purchase/internal/reject-followup.shared.ts` (1 import, `incoming.service.ts`: `createRejectFollowups`, `voidRejectFollowupForDecision`). The supplier coverage code (`purchase.coverage.{shared,utils}.ts`, `purchase-document-number.shared.ts`) is lifted to `src/lib/purchase-coverage/`, so QC, forecast, and the integration service no longer import `purchase/internal` for coverage. These edges are the recorded decision for the `internal/` folders `qc/incoming/internal` and `purchase/internal` (user, Ready stop QA3 and QA4, 2026-12-08) |

## Ready

Ready: 2026-11-18, user. Next: SA.

## Change 2026-12-11 (termin-tracking S2, S3; S3 implemented)

[termin-tracking](../termin-tracking/README.md) changes this module: the list `/purchase/tracking` gets the tabs `Produksi`
(one row per outstanding PO item, BR23–BR24) and `Riwayat` (the per-PO history); a new list `/purchase/delivery` (BR25);
production days and transit days replace the finish date and ETA inputs (BR17, BR26); the first payment starts production
(BR15). The termin-tracking `ui.md`, `api.md`, `data.md`, and `flow.md` (sections S2 and S3) are the design. This module's
rules BR22 (manual ETA) and BR29 (production dates) apply with days as the input.

## Change 2026-12-27 (PU4 tracking-simplify; planned (docs/plans/2026-12-28-purchase-tracking-delivery.md))

[tracking-simplify](../tracking-simplify/README.md) (slice PU4) changes this module. Its README, `ui.md`, `api.md`,
`data.md`, and `flow.md` are the design; this section names only the changed rules.

| Item | Change | PU4 rule | Status |
|---|---|---|---|
| BR18 | The active list (new first tab `PO Terbuka`) holds tracking status `Ordered` to `Diterima Seluruhnya`. A `RECEIVED` PO that is not `Selesai` stays active. | BR1, BR2, BR3 | planned (docs/plans/2026-12-28-purchase-tracking-delivery.md) |
| BR19 | History (`Riwayat`) holds `Selesai` and `Dibatalkan` POs only. | BR1, BR3 | planned (docs/plans/2026-12-28-purchase-tracking-delivery.md) |
| Change journal | New target `PO_ETA` for a PO ETA revision (`PUT /:poSlug/eta`); target CHECK widened. | BR8, BR18 | planned (docs/plans/2026-12-28-purchase-tracking-delivery.md) |
| ETA | A PO ETA revision with a reason, a frozen first ETA, and an ETA history (`GET /:poSlug/eta-history`). `expected_delivery_date` stays amend-only. | BR7, BR8, BR19–BR23 | planned (docs/plans/2026-12-28-purchase-tracking-delivery.md) |
| Shipment reference | Labeled `No. Referensi / BL`; searchable on the PO Tracking list. | BR13 | planned (docs/plans/2026-12-28-purchase-tracking-delivery.md) |
