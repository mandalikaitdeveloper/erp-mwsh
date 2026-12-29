# Purchase — Work Order, Draft, and Issued PO

> **Since the Estimasi Pembelian job** (`docs/plans/2026-12-29-ppic-purchase-estimate.md`): the Kandidat WO page, its endpoints, the six candidate keys, and the old sign routes are removed. The unfinished legacy units move to the new flow at the release ([purchase-estimate README BR11–BR15](../../forecast/purchase-estimate/README.md)). Text in this module folder about them is history.

Status: implemented on the feature branch. DESIGN review approved at `af8066f7f`. See [UI](ui.md), [API](api.md), [data](data.md), and [flow](flow.md).
Plan: [Purchase flow](../../../plans/2026-11-19-purchase-flow-simplify.md).
Related: [Purchase](../README.md), [QC Incoming](../../../../apps/api/docs/application/qc/incoming/README.md), [PO integration](../../integration/purchase-order/README.md).

## Problem and impact

Purchasing staff need to follow material requirements from Work Order (WO) to draft and issued Purchase Order (PO). The user reported friction across navigation, forms, and hand-offs. All Purchase forms need review. No specific high-friction field is confirmed.

The success signal is a walkthrough of drafting from an approved WO, drafting manually, issuing a complete PO, and recording a delivery note. A buyer can identify the next task and see supplier remainder alongside QC progress. A user with the settings permission can change PO approval in “Pengaturan System.” The receiving team uses native QC Incoming after the Purchase hand-off.

## Codebase findings

These observations describe the discovery baseline. See [API](api.md) and [UI](ui.md) for the implemented behavior.

- Exists: six category entries split between Draft and Purchase Order. QC Incoming has a separate sidebar group (`apps/web/src/components/layout/sidebar.config.ts:269-372`).
- Exists: the draft list includes the approved WO needs card; the candidate routes separate WO approval from adding a WO to a draft (`apps/web/src/features/purchase/po/components/index.tsx:183`, `apps/api/src/modules/application/purchase/po/candidates/candidates.route.ts:43-66`).
- Exists: WO sources GENERAL, PRODEV, and DISCONTINUE share the allocation model. Candidate conversion checks WO approval and matches drafts by supplier and currency (`apps/api/prisma/schema.prisma:30-58,906,1690`, `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:492-545`).
- Exists: PO list, per-item list, draft create, and approval use the shared PO contract. Submit and approve share the completeness gate. The approval setting defaults to true; the deployment value is unverified (`apps/api/src/modules/application/purchase/po/po.route.ts:84-101`, `apps/api/src/modules/application/purchase/po/approval/approval.service.ts:24-42`, `apps/api/src/config/env.ts:92`, [approval rules](../wo-single-approval/README.md#business-rules)).
- Exists: authorized approvers can decide legacy pending POs when approval is off. The sidebar hides the inbox after its pending-count query returns zero. It keeps the inbox visible during loading and failure (`apps/web/src/components/layout/sidebar.config.ts:785-801`, `apps/web/src/components/layout/use.navigation.ts:14-27`, [WO approval BR4 and BR9](../wo-single-approval/README.md#business-rules)).
- Exists: the current PO settings endpoint is read-only. It exposes the environment flag. Submission reads the same flag inside its transaction (`apps/api/src/modules/application/purchase/po/settings/settings.route.ts:9-12`, `apps/api/src/modules/application/purchase/po/settings/settings.service.ts:6`, `apps/api/src/modules/application/purchase/po/approval/approval.service.ts:114-136`).
- Exists: the existing `/settings` route opens the organizational structure page. Forecast has its own settings page, authorized update endpoint, and activity logging (`apps/web/src/app/(application)/settings/index.tsx:1-9`, `apps/web/src/components/layout/sidebar.config.ts:599-620`, `apps/api/src/modules/application/forecast/settings/settings.route.ts:39-44`, `apps/api/src/modules/application/forecast/settings/settings.controller.ts:42-46`).
- Reuse: the PO list contract already includes a `PENDING_APPROVAL` status filter. The document list uses an infinite query and shows loading, error, and empty states (`packages/shared/src/purchase/po/po.schema.ts:268-269`, `apps/web/src/features/purchase/po/components/index.tsx:239-268`).
- Not found: a general administration settings page or a runtime PO approval writer. The proposed page needs a controlled update path beyond the current read-only endpoint.
- Exists: the PO action “Terima Barang” opens “Catat Kedatangan.” The arrival form asks for the delivery note (SJ), QC warehouse, and shipment quantities. “Terima Fisik” is a later action (`apps/web/src/features/purchase/po/components/po-detail-actions.tsx:149`, `apps/web/src/features/purchase/po/components/po-detail.tsx:311`, `apps/web/src/features/qc/incoming/components/incoming-create-dialog.tsx:104-138`, `apps/web/src/features/qc/incoming/components/incoming-detail.tsx:134-151`).
- Reuse: PO detail already shows active arrivals, received quantities, count corrections, QC stock, and supplier remainder. It links to Incoming for users with read access (`apps/web/src/features/qc/incoming/components/po-qc-coverage.tsx:20-81`).
- Reuse: server validation identifies missing PO fields. The PO editor has supplier-based defaults. The list can retain category and state through route search (`apps/api/src/modules/application/purchase/po/approval/completeness.utils.ts:39-66`, `apps/web/src/features/purchase/po/components/form/po-editor.tsx:96-105`, `apps/web/src/features/purchase/po/use.po.ts:307`).
- Exists: an unset destination warehouse is optional at publication. A selected invalid warehouse still blocks publication. Supplied payment terms must still match the supplier payable (`apps/api/src/modules/application/purchase/po/approval/completeness.utils.ts:35-66`).
- Reuse: physical receipt prefills the delivery note quantity. Count offers a delivery note match for eligible single-lot items. The user confirmed that counting takes place after receipt (`apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx:43,103-126`, `apps/web/src/features/qc/incoming/components/incoming-count-dialog.tsx:72-78,112-135`, [QC rules](../../../../apps/api/docs/application/qc/incoming/README.md)).
- Affected: native QC Incoming writes the receipt and HOLD stock, then handles count corrections and quality decisions. PO, receipt, Incoming, lot, count, and decision are separate records (`apps/api/prisma/schema.prisma:1433,1777,2416,2491,2541,2570`, [Purchase receiving flow](../../../App/purchase/business-flow.md#17-flow-penerimaan-melalui-qc-incoming-2026-10-19)).
- Affected: the integration API exposes open PO data to a separate QC application. The user confirmed native ERP QC Incoming for this redesign ([PO integration](../../integration/purchase-order/README.md#purpose)).
- Exists: Purchasing can create a manual PO without WO allocation. The current purchase flow permits parallel manual POs for additional or urgent buying ([Purchase draft flow](../../../App/purchase/business-flow.md#41-membuat-draft)).
- Not found: a confirmed deployment value for the PO approval flag or a count of pending approvals. Discovery uses the documented transition behavior.
- Practice: SAP describes a worklist as a collection of records the user must process ([SAP Fiori Worklist Template](https://ui5.sap.com/1.38.65/docs/guide/a77f2d29299247f8a3e30226507b1765.html)).
- Practice: W3C groups related inputs and identifies required fields with labels and instructions ([WAI Multi-page Forms](https://www.w3.org/WAI/tutorials/forms/multi-page/), [WCAG Labels or Instructions](https://www.w3.org/WAI/WCAG21/Understanding/labels-or-instructions)).
- Practice: receipt registration, physical posting, and quality checks can be separate; a PO can have partial deliveries ([Dynamics 365 Product receipt](https://learn.microsoft.com/en-us/dynamics365/supply-chain/procurement/product-receipt-against-purchase-orders), [Quality associations](https://learn.microsoft.com/en-us/dynamics365/supply-chain/inventory/quality-associations)).
- Practice: approved or released planning requirements can become actual POs. This supports handing off an approved quantity to purchasing. ERP still needs a commercial decision about supplier, price, and terms ([Dynamics 365 Firm planned orders](https://learn.microsoft.com/en-us/dynamics365/supply-chain/master-planning/planning-optimization/planned-order-firming)).
- Practice: purchasing approval can use configured conditions. Supplier confirmation is a distinct event. ERP uses ORDERED when it issues the PO. The benchmark is not a request to add supplier-confirmation state ([Dynamics 365 Approve and confirm purchase orders](https://learn.microsoft.com/en-us/dynamics365/supply-chain/procurement/purchase-order-approval-confirmation), `apps/api/src/modules/application/purchase/po/approval/approval.service.ts:72-85`).
- Practice: inspection receiving separates receipt, inspection, and putaway. SAP can post into inspection stock and record a later decision for all or part of a lot ([Oracle Inventory User's Guide, Receipt Routing](https://docs.oracle.com/cd/E79783_06/current/acrobat/122invug.pdf), [SAP Quality Inspections During Goods Receipt](https://help.sap.com/docs/SAP_S4HANA_CLOUD/87f9b54f9c4f4e75aff0061860a6589a/4e68ee6fa3174cce917154141ef9729a.html)).
- Practice: validate transaction order on the server ([OWASP Transaction Authorization](https://cheatsheetseries.owasp.org/cheatsheets/Transaction_Authorization_Cheat_Sheet.html)).
- Practice: Article 11 of Indonesia's Company Documents Law specifies retention for defined accounting records. No retention change is proposed ([Law No. 8 of 1997](https://peraturan.bpk.go.id/Home/Download/34482/UU%20Nomor%208%20Tahun%201997.pdf)).
- Practice: validated URL search state supports restoring filters after navigation ([TanStack Router Search Params](https://tanstack.com/router/latest/docs/guide/search-params)).
- Recommendation: align each action name with its effect. Make the WO origin and each arrival traceable. Preserve separate purchasing and QC state.
- Recommendation: record PO approval as one deployment-wide policy. Apply the mode to new submissions and preserve pending PO decisions. Keep historical approval routes behind their existing authority.
- Exists (2026-11-20): `GET /purchase/po/candidates/ready` lists APPROVED WOs with remaining quantity (`apps/api/src/modules/application/purchase/po/candidates/candidates.route.ts:50-55`, `ready.service.ts:47`). Its rows are a subset of the per-category candidate lists, which return DRAFT and APPROVED WOs.
- Not found (2026-11-20): a caller of `/candidates/ready` after `0f759e9d8` removed the web section. The integration API and the repo scripts do not call it. The Postman collection lists it as "List Ready Work Orders".
- Affected (2026-11-20): the shared contract `QueryPurchaseReadyWorkOrderSchema`, `ResponsePurchaseReadyWorkOrderSchema`, and `ResponsePurchaseReadyWorkOrderListSchema` have no other user (`packages/shared/src/purchase/po/candidates/candidates.schema.ts:43-71`). The route uses existing read keys; no permission key changes.
- Exists (2026-11-20): an unknown API path returns 404 `NOT_FOUND` (`apps/api/src/app.ts:141`).
- Practice: remove an endpoint after its clients moved away and its traffic reached zero. A temporary 410 Gone is an option for unknown stragglers ([Paulund, REST API deprecation](https://paulund.co.uk/notebook/apis/rest-api-deprecation), [Mintlify, API deprecation guide](https://www.mintlify.com/library/api-deprecation)).

## Actors and permissions

Functions below describe the agreed hand-off and its current ERP capabilities. Deployment role assignments must match the permission registry.

| Actor | Can | Permission and scope |
|---|---|---|
| WO approver | Approve a WO | `purchase:po:<category>:candidate-approve` by category and candidate scope |
| Purchasing staff | Read POs and maintain drafts | `purchase:po:<category>:read` or `:write` for the relevant action and category |
| Purchasing publisher | Issue a complete PO | Category `:order` and `:publish` for direct publish |
| PO approver | Find the pending PO and decide from its detail | Category `:read` for list and detail. Category `:approve` and the hierarchy for decisions. |
| User with the system settings permission | Set whether new PO submissions require approval | An assignable permission in the RBAC registry. ARC defines its key. |
| Purchasing arrival recorder | Record a delivery note against an open PO | `qc:incoming:create` plus category `:receive` |
| Receiving staff | Open QC Incoming and post physical receipt | `qc:incoming:read` and `:receive` plus category PO read and receive access |
| QC count staff | Verify the received quantity after receipt | `qc:incoming:count` plus category PO `:receive` |
| QC decision staff | Record the disposition of counted lots | `qc:incoming:decide` plus category PO `:read` |

Sources: `packages/shared/src/rbac/permissions.ts:129-178`, `apps/api/src/modules/application/qc/incoming/incoming.route.ts:75-117`, `apps/api/src/modules/application/qc/incoming/incoming.service.ts:575,768,962,1392`.

## Scope

- Confirmed scope: WO candidate for buying, draft from WO, manual draft, PO issuance, PO follow-up, and the Purchase-side delivery note action. Both draft entry paths have equal prominence.
- Confirmed approval transition: with approval disabled, hide the dedicated approval menu even if pending POs exist. Eligible approvers decide those POs from the detail page.
- Settings scope: a dedicated “Pengaturan System” page with an enable or disable control for PO approval. Protect writes with an assignable RBAC permission.
- Form outcomes: carry source data into the draft, group financial fields, and show missing requirements before publication. Check manual and WO drafts in each PO category.
- Deferred scope: native QC Incoming worklist, receipt, count, and decision forms. Keep the agreed QC hand-off as reference for the later discovery.
- Proposed exclusions: supplier claims and payment policy redesign. Keep current Purchase financial checks as the baseline for improving form usability.

## Business rules

These rows record existing controls and target requirements. BR5–BR8, BR11, and BR12 describe the deferred QC workflow. Use them as boundary references for Purchase.

| ID | Rule | Source |
|---|---|---|
| BR1 | A PO allocation requires an approved WO. | [WO approval BR1](../wo-single-approval/README.md#business-rules) |
| BR2 | A draft selected for WO conversion must match the supplier and the RM–supplier link currency. | `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:514-545` |
| BR3 | Submit and approve enforce the same PO completeness checks. | `apps/api/src/modules/application/purchase/po/approval/approval.service.ts:24-42` |
| BR4 | Recording an arrival reserves delivery capacity without posting a receipt. Replaced 2026-11-22 by [receipt flow BR2, BR5: Tandai Tiba on a Tracking shipment creates the QC incoming and reserves arrival room](../receipt-flow/README.md#business-rules). | [Purchase receiving flow, step 1](../../../App/purchase/business-flow.md#17-flow-penerimaan-melalui-qc-incoming-2026-10-19) |
| BR5 | Physical receipt posts the received quantity to QC HOLD and updates PO coverage. Replaced 2026-11-22 by [receipt flow BR3, BR4: physical receipt posts HOLD only; the QC count updates PO coverage (LEGACY incomings keep this rule, BR12)](../receipt-flow/README.md#business-rules). | [Purchase receiving flow, step 2](../../../App/purchase/business-flow.md#17-flow-penerimaan-melalui-qc-incoming-2026-10-19) |
| BR6 | A verified count changes supplier coverage by the signed quantity difference. | [Purchase receiving flow, step 3](../../../App/purchase/business-flow.md#17-flow-penerimaan-melalui-qc-incoming-2026-10-19) |
| BR7 | A QC decision requires a counted lot. | `apps/api/src/modules/application/qc/incoming/incoming.service.ts:1396-1403` |
| BR8 | A quality decision changes the QC stock condition without changing supplier coverage. Replaced 2026-11-22 by [receipt flow BR6: a REJECT waits for a Purchasing follow-up; REPLACE lowers supplier coverage](../receipt-flow/README.md#business-rules). | [Purchase receiving flow, step 4](../../../App/purchase/business-flow.md#17-flow-penerimaan-melalui-qc-incoming-2026-10-19) |
| BR9 | A direct publish and a publish after approval both enforce the configured approval path. | [WO approval BR3, BR4, BR16](../wo-single-approval/README.md#business-rules) |
| BR10 | Purchasing records the delivery note against the issued PO. Replaced 2026-11-22 by [receipt flow BR1: the Tracking shipment carries the SJ](../receipt-flow/README.md#business-rules). | User answer Q5 |
| BR11 | Receiving staff post physical receipt from the arrival in QC Incoming. Replaced 2026-11-22 by [receipt flow BR2: the arrival comes from Tracking; QC posts the physical receipt as before](../receipt-flow/README.md#business-rules). | User answer Q5 |
| BR12 | QC records a separate count after physical receipt. | User answer Q6 |
| BR13 | With approval off, an eligible approver can decide an existing pending PO from its detail. | User answer Q8. [WO approval BR4](../wo-single-approval/README.md#business-rules) |
| BR14 | With approval off, hide the dedicated approval menu regardless of the pending count. | User answer Q8. This changes existing sidebar BR9. |
| BR15 | Purchasing can start a draft equally easily from an approved WO or through manual entry. **Change by PU1** (implemented (`docs/plans/2026-12-28-purchase-draft-po-core.md`), [draft-po-management BR1](../draft-po-management/README.md)): the Recommendation approve creates the WO drafts (recommendation BR10); "Buat PO" opens the manual PO only, and the WO start stays only on "Kandidat WO Lama" for unfinished legacy units. | User answer Q9; user 2026-12-27 (PU1 Q2) |
| BR16 | A user with the system settings write permission can enable or disable PO approval in “Pengaturan System.” | User answers Q8 and Q11 |
| BR17 | Changing the approval mode preserves the status of an existing pending PO. | User answer Q12. [WO approval BR4](../wo-single-approval/README.md#business-rules) |
| BR18 | A new submission uses the approval mode saved at submission. | User answer Q12 |
| BR19 | A buyer must confirm again when the current approval mode changes the action previously shown for the draft. | User answer Q12 |
| BR20 | The main PO list offers “Menunggu Persetujuan” to find pending POs within the viewer's category scope. | User answer Q13, existing PO list permission |
| BR21 | The draft identifies unmet publication requirements and preserves entered values when publication fails. | User usability request, existing completeness gate, W3C Labels or Instructions |
| BR22 | A successful approval mode change records the actor, required reason, and old and new values in immutable policy history. | User confirmed after design review. S14 and S17. |
| BR23 | Purchasing reads WO candidates only through the per-category candidate lists. The API has no separate ready WO list. | User decision 2026-11-20 (Q18, Q19) |

## Acceptance criteria

Use units of the same RM for AC4–AC8. The PO starts at 100 units with zero receipts and zero cancellations. AC5–AC8, AC13, AC15, and AC16 are QC boundary examples for the later discovery.

| ID | Rule | Given / when / then | Screen | Evidence |
|---|---|---|---|---|
| AC1 | BR1 | Given an approved WO with 100 open units, when a buyer allocates 100, then the draft retains the WO reference. | Kebutuhan dari WO / wizard | QA black box |
| AC2 | BR1 | Given an unapproved WO, when a buyer requests allocation, then the system rejects the allocation. | Kebutuhan dari WO | QA black box |
| AC3 | BR2 | Given two drafts for one supplier in IDR and USD, when the buyer adds a USD-linked RM, then only the USD draft is eligible for merge. | Kebutuhan dari WO / wizard | QA black box |
| AC4 | BR4 | Given the 100-unit PO, when an arrival for 60 is recorded, then the PO shows 60 in active arrival and 100 supplier remainder. | Detail PO | QA black box |
| AC5 | BR5 | Given that arrival, when the receiver posts 60 units, then the PO shows 40 supplier remainder and QC shows 60 HOLD. | - | QA black box |
| AC6 | BR6 | Given 60 units in HOLD, when the verified count is 58, then the count correction is −2 and supplier remainder becomes 42. | - | QA black box |
| AC7 | BR7 | Given an uncounted lot, when a user requests a decision, then the system rejects the decision. | - | QA black box |
| AC8 | BR8 | Given the counted 58 units, when QC marks 55 GOOD and 3 REJECT, then supplier remainder stays 42. | - | QA black box |
| AC9 | BR3 | Given an inactive supplier, when a buyer submits the draft, then the system reports the supplier and leaves the PO in draft. | Detail PO | QA black box |
| AC10 | BR9 | Given a complete draft with approval enabled, when a buyer submits it, then it waits for an eligible approver. | Detail PO | QA black box |
| AC11 | BR9 | Given a complete draft with approval disabled and the submitter holds publish permission, when submitted, then the PO is issued. | Detail PO | QA black box |
| AC12 | BR9 | Given approval disabled and a submitter without publish permission, when submitted, then the PO stays in draft. | Detail PO | QA black box |
| AC13 | BR5 | Given 42 supplier units remain, when the receiver posts the second shipment of 42, then supplier remainder is 0 and the new lot holds 42 for QC. | - | QA black box |
| AC14 | BR10 | Given an issued PO and an authorized buyer, when Purchasing saves the delivery note, then it is linked to that PO. | Catat Kedatangan | QA black box |
| AC15 | BR11 | Given a saved arrival, when an authorized receiver opens QC Incoming, then they can receive it using the recorded delivery note. | - | QA black box |
| AC16 | BR12 | Given a receipt into HOLD, when QC opens the lot, then QC can record the verified count as a separate task. | - | QA black box |
| AC17 | BR13 | Given approval off and a pending PO, when an eligible approver opens its detail, then the approval actions are available. | Detail PO | QA black box |
| AC18 | BR14 | Given approval off and one pending PO, when an approver opens the sidebar, then the dedicated approval menu is hidden. | Sidebar | QA black box |
| AC19 | BR15 | Given a buyer with both capabilities, when they start a purchase, then both draft entry paths are immediately available. | Pesanan Pembelian | QA black box |
| AC20 | BR16 | Given a user with settings write permission, when they disable PO approval and reload “Pengaturan System,” then approval shows as disabled. | Pengaturan System | QA black box |
| AC21 | BR16 | Given a buyer without settings write access, when they request a policy change, then the server refuses it and preserves the mode. | Pengaturan System | QA black box |
| AC22 | BR17 | Given a pending PO, when a permitted user changes the mode, then the pending PO keeps its status. | Pengaturan System / Detail PO | QA black box |
| AC23 | BR18 | Given approval is newly enabled, when a buyer submits a complete draft under the new mode, then the PO becomes pending approval. | Detail PO | QA black box |
| AC24 | BR19 | Given a buyer can publish and saw “Ajukan,” when they confirm it after approval is disabled, then the PO stays in draft. The view reloads and asks them to confirm “Terbitkan.” | Detail PO | QA black box |
| AC25 | BR20 | Given one pending PO and one draft in the user's category, when they filter by “Menunggu Persetujuan,” then only the pending PO appears and opens from its row. | Pesanan Pembelian | QA black box |
| AC26 | BR20 | Given a pending PO outside the user's category scope, when they apply the pending filter, then that PO stays absent. | Pesanan Pembelian | QA black box |
| AC27 | BR21 | Given the saved warehouse becomes invalid, when publish fails, then the detail names the warehouse issue. Opening the wizard highlights its field and retains the saved values. | Detail PO / wizard | QA black box |
| AC28 | BR22 | Given approval is enabled, when an authorized user disables it with a reason, then history records the actor, reason, and transition from enabled to disabled. | Pengaturan System | QA black box |
| AC29 | BR15 | Given eligible WOs and draft POs, when Purchasing opens the main list, then the “Kebutuhan WO” tab shows the Kebutuhan dari WO card, and the “Draf” tab shows Draf PO. User decision 2026-12-02 replaces the two sections in one tab. | Pesanan Pembelian | QA black box |
| AC30 | BR15 | Given WOs and drafts in multiple categories, when a buyer opens the list without a category, then it shows the first readable category only. When the buyer selects Lokal, both tabs show only authorized Lokal rows. | Pesanan Pembelian | QA black box |
| AC31 | BR19 | Given a buyer saw “Terbitkan,” when they confirm it after approval is enabled, then the PO stays in draft until they confirm the refreshed “Ajukan” action. | Detail PO | QA black box |
| AC32 | BR19 | Given a buyer lacks publish permission, when their “Ajukan” action becomes stale after approval is disabled, then they see why publication is unavailable and the draft stays unchanged. | Detail PO | QA black box |
| AC33 | BR16 | Given two managers loaded the same revision, when one changes the mode and the other saves against that revision, then the second write conflicts and reloads the saved mode. | Pengaturan System | QA black box |
| AC34 | BR22 | Given a manager submits a blank reason, when the server validates the request, then it refuses the write and creates no policy history row. | Pengaturan System | QA black box |
| AC35 | BR23 | Given a user with Lokal PO read, when they request `GET /purchase/po/candidates/ready`, then the API returns 404 `NOT_FOUND`. | – (API) | Route test |
| AC36 | BR23 | Given one DRAFT and one APPROVED Lokal WO with remaining quantity, when a buyer with Lokal PO read lists Lokal candidates, then both WOs appear. | Kebutuhan dari WO | Route test, QA black box |

QA scope: cover the 29 Purchase examples and 17 Purchase rules. Use deferred QC examples to check the existing boundary.

## SOP decisions

| Rule | Decision |
|---|---|
| FD04, D10 | Restore PO filters from the URL. Retain the existing PO infinite list. |
| DS-F05 | Use four wizard steps. Save the draft from the read-only summary. |
| D11, D14 | Keep a singleton approval override. Serialize submissions and setting changes before reading policy. |
| S05, S14 | Use assignable RBAC for settings. Keep category permissions and the approval hierarchy. |
| H06, S11 | Preserve the legacy settings response and existing idempotent submit replays. Require policy revision after activation. |
| H06 | Remove `GET /purchase/po/candidates/ready` and its shared schemas in one release with the web. The only client moved first (`0f759e9d8`); an old client gets 404 (Q18, Q19). |

## Abuse cases

| ID | Case | Expected result | Evidence |
|---|---|---|---|
| AB1 | Replay the same physical receipt request | One receipt and one stock posting. A conflicting payload for the same key returns 409. | [Receiving flow](../../../App/purchase/business-flow.md#17-flow-penerimaan-melalui-qc-incoming-2026-10-19) |
| AB2 | Attempt receipt or decision out of sequence | The service refuses an invalid transition. | `apps/api/src/modules/application/qc/incoming/incoming.service.ts:772,1396-1403` |
| AB3 | Submit a stale draft edit, PO decision, or Incoming version | The operation returns a conflict. Reload before resubmitting. Keep local wizard values available for review. | Existing PO version guards and [receiving flow](../../../App/purchase/business-flow.md#17-flow-penerimaan-melalui-qc-incoming-2026-10-19) |
| AB4 | Follow a link to a PO or Incoming in a disallowed category | The API enforces category scope on direct access. | `apps/api/src/modules/application/qc/incoming/incoming.service.ts:545-548` |
| AB5 | Buyer requests a write to the global approval setting | The API refuses the request without settings write authority. | BR16, AC21 |
| AB6 | The approval mode changes after the buyer opens the draft | The old confirmation has no publication effect. The buyer reviews the current action before confirming again. | BR19, AC24 |

## Coverage

| Category | Status | Evidence or gap |
|---|---|---|
| C1 Problem and outcome | Clear | User answers Q2 and Q10. Walk through both entry paths, issuance, delivery note, and policy control. |
| C2 Actors, permissions, scope | Clear | Q5 and Q6 confirm operations. Q11 grants write authority through RBAC. The registry and services enforce category access. |
| C3 Scope and non-goals | Clear | User deferred QC Incoming changes. Include Purchase and the global PO approval control. |
| C4 Rules and examples | Clear | BR1–BR23 map to AC1–AC36. QC boundary cases are identified separately. |
| C5 Data, lifecycle, delete strategy | Clear | Keep the draft deletion audit and posted records. The policy is updated in place. See `deleted-draft.service.ts:114` and Q12. |
| C6 States and transitions | Clear | Q7, Q8, and Q12 cover direct publish, pending decisions, and re-enable behavior. Keep current PO states. |
| C7 UX flow and list mode | Clear | Q9 and Q13 define the entry paths and pending filter. Keep the current document list mode, with loading, retry, and empty states. |
| C8 Edge, failure, abuse | Clear | AB1–AB6 cover replay, wrong order, stale versions, category access, unauthorized writes, and policy changes. |
| C9 Integrations and background work | N/A | No change to integration contracts or background jobs is requested. Keep native QC hand-off and read-only PO integration as boundary checks. |
| C10 Non-functional, privacy, compliance | Clear | Keep existing PO input limits and financial checks. Audit policy changes. Retain the current document retention policy. |
| C11 Module and contract impact | Clear | Purchase settings need an authorized write contract in addition to the existing read. Purchase navigation and RBAC are affected. 2026-11-20: the ready WO endpoint and its three shared schemas are removed; no other caller (Q18). |
| C12 Terminology | Clear | “Pengaturan System” and “Menunggu Persetujuan” are user choices. Existing WO, PO, and arrival terms apply. |
| C13 Completion signal | Clear | QA can walk through both draft paths, publish, record arrival, find pending POs, and change the approval mode. |

## Clarifications

### Session 2026-11-18

- Run shape → Inline. The user requested SA and ARC for the current phase.
- Q1: Which QC application does staff use in daily work? → Native ERP QC Incoming.
- Q2: Which stage should the review prioritize? → All stages cause friction. Keep the end-to-end scope.
- Q3: How far may the process change? → Review business practice first. The user has not approved a policy change.
- Q4: Who records arrival and who confirms physical receipt? → Different operators. The job assignments remain open.
- Q5: Which jobs record arrivals, receive goods, count lots, and decide quality? → Purchasing records the arrival. Receiving staff open QC Incoming directly. QC counts and decides quality.
- Q6: When does the receiving team know the actual quantity by lot? → After physical receipt. Keep a separate QC count.
- Q7: What commercial approval policy applies after WO approval? → Purchasing issues directly. Defer or hide PO approval for now. Confirm existing pending records in Q8.
- Q8: Should authorized approvers retain access to existing pending POs? → Hide the menu from the start of disabled mode. Keep decision actions in eligible PO details. Add a global settings page to enable or disable PO approval.
- Q9: Should WO and manual PO have equal prominence? → Yes.
- Q10: Which form inputs cause the most friction? → No field singled out. Review all Purchase forms. Discuss QC Incoming separately after Purchase.
- Q11: Who may change the deployment-wide approval mode? → A user with an RBAC permission. Use the page name “Pengaturan System.”
- Q12: Should a mode change apply to new submissions with explicit confirmation if the action changes? → Yes. Preserve pending POs and require confirmation of the refreshed action.
- Q13: Where should approvers find existing pending POs? → Use “Menunggu Persetujuan” in the main PO list.
- Q14: Purchase navigation → One main PO list with equal draft entry options.
- Q15: Draft structure → A wizard with a read-only summary.
- Q16: PO list loading → Infinite loading.
- Q17: Ready WO loading → Page-based loading. Superseded 2026-11-20: the ready WO section is removed.
- Mockup follow-up → Show WO candidates (Kebutuhan dari WO) and draft POs together on the default “Draf & WO” tab. User decision 2026-11-20: no separate “WO Siap Dibeli” section; see [plan](../../../plans/2026-11-20-purchase-wo-ready-duplicate.md). Superseded 2026-12-02: “Kebutuhan WO” and “Draf” are separate tabs, and the list shows one category at a time; see [plan](../../../plans/2026-12-02-purchase-po-list-layout.md).
- Design review follow-up → Require a reason for each mode change. Store it in the approval policy history.
- Document reviewer, code reviewer, review cap, finish preference, tracking, and implementation executors remain open.

### Session 2026-11-20

- Escalation → the bug fix [plan](../../../plans/2026-11-20-purchase-wo-ready-duplicate.md) removed the web section. The user asked to remove the unused endpoint on the same branch, as a Full tier, without GitHub issues.
- Q18: Does a caller other than the ERP web use `GET /purchase/po/candidates/ready`? → No.
- Q19: What does an old client receive after the removal? → The standard 404 `NOT_FOUND`. No temporary 410 route.
- Rollout: an open browser tab with the old page shows an error in that section until reload. Release the web and the API together.

## Ready

Ready: 2026-11-19, user.
Ready (BR23 delta): 2026-11-20, user.

SA self-review: the UI covers both draft entries, pending PO access, the policy setting, and arrival hand-off.
ARC self-review: API paths have screen consumers. The settings model, audit, and stale-mode checks have one owning flow.
Next: ARC for plan review.
