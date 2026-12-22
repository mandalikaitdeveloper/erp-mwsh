# QC Incoming — arrival with Surat Jalan document

> 2026-12-14: the QC handover (Penyerahan RM) was removed from the code ([plan](../../../../docs/plans/2026-12-14-remove-qc-handover.md)). Text below about the handover is history.

Status: implemented ([2026-11-20-arrival-sj-document](../../../plans/2026-11-20-arrival-sj-document.md), rework 2026-11-22 after the [receipt flow](../../purchase/receipt-flow/README.md))
Owner modules: backend `apps/api/src/modules/application/qc/` (`incoming/`, `attachment/`) and `apps/api/src/modules/application/purchase/tracking/` (arrival command); contract `packages/shared/src/qc/`, `packages/shared/src/purchase/tracking/`; frontend `apps/web/src/features/qc/` and `apps/web/src/features/purchase/tracking/` (entry: `Tandai Tiba`)
Base path: `/api/app/qc`, `/api/app/purchase/tracking`
Plans: [2026-11-20-arrival-sj-document](../../../plans/2026-11-20-arrival-sj-document.md)

## Purpose

`Tandai Tiba` on a Tracking shipment records one arrival of one PO and one Surat Jalan (SJ) as a
`QCIncoming` (receipt flow BR1, BR2). This change makes the SJ file part of that record and adds a
document type to arrival attachments.

Rework 2026-11-22: the receipt flow removed `Catat Kedatangan` from the PO detail, and
`POST /api/app/qc/incoming` now refuses every create (409 `ARRIVAL_VIA_TRACKING`). The file rules of
this module move to `Tandai Tiba`. The attachment rules (BR3, BR6, BR7) do not change.

## Problem and impact

- Problem: an arrival is saved with an SJ number and date only. No SJ file is required, so QC
  has no proof document when it receives the goods.
- Problem: an attachment has a free title and no type. A reader cannot tell an SJ from a Packing
  List.
- Problem (closed by the receipt flow): the user typed every `Qty SJ` by hand. The arrival now
  takes the shipment quantities.
- Who has it: the Purchase staff who mark a shipment arrived in PO Tracking, and the QC staff who
  receive against it.
- Outcome: every new arrival holds at least one SJ file. A Packing List is an optional typed
  file.
- Success signal: no new `QCIncoming` exists without an active SJ file.
- Non-goals: see Scope.
- Affected modules and data: `qc` (Incoming, attachment), the arrival command and the `Tandai Tiba`
  dialog of `purchase/tracking`, tables `qc_attachments` and `qc_incomings`.

## Codebase findings

Exists:
- `Catat Kedatangan` dialog on the PO detail: SJ number, SJ date, QC warehouse, items, `Qty SJ`
  per item, notes (`apps/web/src/features/qc/incoming/components/incoming-create-dialog.tsx:103-150`,
  mounted at `apps/web/src/features/purchase/po/components/po-detail.tsx:319`).
- `QCIncoming` is one arrival of one PO and one SJ (`apps/api/prisma/schema.prisma:2450`).
- `POST /qc/incoming` creates it from JSON; it has no file part
  (`apps/api/src/modules/application/qc/incoming/incoming.route.ts`).
- `QCAttachment` with owner `INCOMING`, a free `title`, soft delete with a reason, and idempotency
  keys (`apps/api/prisma/schema.prisma:2924`). Upload, download, and delete routes exist
  (`apps/api/src/modules/application/qc/attachment/attachment.route.ts`).
- Limits: PDF, JPEG, PNG, WebP; 50 MB per file; 30 active files per document
  (`packages/shared/src/purchase/po/term-document/term-document.schema.ts:7-8`).

Facts that answer the request:
- An arrival does not reduce the PO open quantity. It adds an allocation, so `Dapat dicatat`
  falls (`apps/api/src/modules/application/purchase/internal/purchase.coverage.shared.ts:109`).
- The PO open quantity falls at `Terima Fisik`: the receive creates the `PurchaseReceipt`
  (`apps/api/src/modules/application/qc/incoming/incoming.service.ts:811`). The count step only
  writes corrections (`incoming.service.ts:1033`).
- `Qty SJ` starts empty (`incoming-create-dialog.tsx:44`). `arrivalRoom` already computes the
  quantity an arrival can take (`apps/web/src/features/qc/incoming/incoming-forms.ts:97`).

Reuse: `QCAttachment` and its service, `arrivalRoom`, the attachment dropzone
(`apps/web/src/features/qc/attachment/components/attachment-dropzone.tsx`), skill `file-upload`.

Not found: a document type on `QCAttachment`; a file in the create request; a rule that requires
an SJ file.

Practice:
- Practice: the supplier delivery note carries the PO number and travels with the goods to the
  receiving point; the goods receipt references it. Source: SAP Help, "Goods Receipt:
  Identification", <https://help.sap.com/doc/fd454c57a10f0b22e10000000a44147b/1610%20002/en-US/d5feb9537cceb44ce10000000a174cb4.html>.
- Practice: packing data is separate from the goods receipt. No check compares packed quantity
  with delivery quantity, except in handling-unit storage. Source: SAP Help, "Quantity
  Differences at the Time of Goods Receipt", <https://help.sap.com/doc/c6d4c353b677b44ce10000000a174cb4/2.6/en-US/a2d4c353b677b44ce10000000a174cb4.html>.
- Practice: a receipt starts with the PO demand quantity; the user changes the done quantity per
  line. Source: Odoo documentation, "Control product received", <https://www.odoo.com/documentation/user/13.0/purchase/purchases/rfq/reception.html>.
- Practice: no source was found for a mandatory scan of the delivery note. BR1 is a user decision.

Recommendation: keep the SJ as the basis of the arrival, add a document type to the existing
attachment, and require one SJ file in the create request.

Findings after the merge of the receipt flow (2026-11-22). The findings above describe the code
before that merge:
- Exists: the arrival command `POST /api/app/purchase/tracking/:poSlug/shipments/:shipmentSlug/arrival`
  with a JSON body (`apps/api/src/modules/application/purchase/tracking/tracking.route.ts:93-100`,
  `tracking.service.ts:742-812`). It creates the `QCIncoming` through `createArrivalIncoming`
  (`apps/api/src/modules/application/qc/incoming/internal/incoming-arrival.shared.ts:142-197`).
- Exists: the `Tandai Tiba` dialog (`apps/web/src/features/purchase/tracking/components/tracking-arrival-dialog.tsx`).
  It shows the shipment items and quantities, read-only.
- Exists: `POST /api/app/qc/incoming` refuses every create (`qc/incoming/incoming.controller.ts`,
  `createHandler`). `incomingService.create` stays for LEGACY test fixtures and takes no file.
- Exists: a QC cancel before the receive reopens the shipment (`incoming-arrival.shared.ts:204`).
  The shipment can then arrive again as a new `QCIncoming`.
- Exists (this branch): the file helpers of the old create (`checkArrivalFiles`, `readArrivalFiles`,
  `storeArrivalFiles` in `qc/incoming/incoming.service.ts`) and the two file areas
  (`apps/web/src/features/qc/incoming/components/arrival-files.tsx`). No caller is left.
- Not found: a file part in the arrival command; a file area in the `Tandai Tiba` dialog.

## Actors and permissions

No new permission key.

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Purchase staff | Mark a shipment arrived with its files | `purchase:tracking:write`, `qc:incoming:create`, and the Purchase category **receive** key of the PO (receipt flow D2) | PO category read grant | implemented (key) |
| Purchase staff | Add a file; delete a file before the receive | `qc:incoming:create` and the Purchase category read key of the PO (`attachment.service.ts:72-76`) | all | implemented (key) |
| QC staff | Read and download the files | `qc:incoming:read` and the Purchase category read key of the PO | all | implemented (key) |
| QC staff with the create key | Also add a file, before and after the receive | `qc:incoming:create` and the Purchase category read key of the PO | all | implemented (key) |

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

A system position passes every permission check. Do not use it to show a 403 or a hidden
control.

## Scope

In scope:
- An SJ file is required when a shipment is marked arrived (`Tandai Tiba`).
- A document type on arrival attachments: Surat Jalan, Packing List, Lainnya.
- An optional Packing List file in `Tandai Tiba`.
- File changes locked after the receive, except adding a file.

Out of scope:
- The arrival quantity. It equals the shipment quantity (receipt flow BR1, D1).
- The moment the PO open quantity falls. The receipt flow owns it (BR3, BR4: at the QC count).
- The receive, count, decision, issue, and handover flows.
- A mandatory Packing List, also for import POs (Q3).
- Reading quantities from the SJ file (OCR).
- A document type for `ISSUE` and `HANDOVER` attachments.
- A file on the shipment before it arrives (Q7).

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A shipment is marked arrived only with at least one file of type Surat Jalan. | User, Q2, Q7 | service, DB | implemented; replaced by arrival-document BR1, BR3 (implemented, [arrival-document](../arrival-document/README.md)) |
| BR2 | The arrival and its files are saved together; a failed file leaves no arrival, and the shipment stays not arrived. | User, Q2 ("tidak tersimpan tanpa file") | service | implemented |
| BR3 | Each attachment of an arrival has one document type: Surat Jalan, Packing List, or Lainnya. | User, Q3 | contract, DB | implemented |
| BR4 | A Packing List file is optional. | User, Q3; SAP Help (Practice) | form | implemented; replaced by arrival-document BR1 (implemented, [arrival-document](../arrival-document/README.md)) |
| BR5 | The arrival quantity of each item equals the shipment quantity. `Tandai Tiba` shows the items and quantities; the user cannot change them there. | User, Q8; receipt flow BR1, D1 | service (receipt flow) | implemented |
| BR6 | Before the receive, a file can be added, or deleted with a reason. A delete that leaves no active Surat Jalan file is refused. | User, Q6 | service | implemented; replaced by arrival-document BR5 (implemented, [arrival-document](../arrival-document/README.md)) |
| BR7 | After the receive, a file can be added only. A delete is refused. | User, Q6; rule S13 | service | implemented |
| BR8 | An arrival does not change the PO open quantity. The QC count changes it. | User, Q1; receipt flow BR3, BR4 | service (receipt flow) | implemented |
| BR9 | A file follows the existing limits: PDF, JPEG, PNG, or WebP; 50 MB; 30 active files per arrival. One arrival request holds at most 5 files and 100 MB in total. | `term-document.schema.ts:7-8`; user, D2; A5 | service | implemented |

## Acceptance criteria

Example PO-A: item RM-1, ordered 100 kg, supplier open 100 kg, no active arrival. Shipment SJ-01 of
PO-A holds 60 kg of RM-1 and has not arrived.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given SJ-01, when the user marks it arrived with SJ number, date, QC warehouse, and one PDF of type Surat Jalan, then the arrival is saved with 60 kg and shows one Surat Jalan file. | Tracking detail → `Tandai Tiba` | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC2 | BR1 | Given SJ-01, when the user marks it arrived without a Surat Jalan file, then the request is refused with a message that the SJ file is required, no arrival exists, and SJ-01 stays not arrived. | same | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC3 | BR1 | Given SJ-01, when the user marks it arrived with only a Packing List file, then the request is refused as in AC2. | same | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC4 | BR2 | Given SJ-01, when the SJ file is a 60 MB PDF, then the request is refused, no arrival exists, and SJ-01 stays not arrived. | same | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC5 | BR3, BR4 | Given SJ-01, when the user marks it arrived with one Surat Jalan file and one Packing List file, then the arrival lists both files, each with its type. | same; `/qc/incoming/$slug` | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC6 | BR3 | Given an upload request with a document type outside the three values, then the request is refused with a validation error. | `-` | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC7 | BR5 | Given SJ-01, when the user opens `Tandai Tiba`, then the dialog lists RM-1 with 60 kg, and the quantity has no input. | Tracking detail → `Tandai Tiba` | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC8 | BR5 | Retired 2026-11-22: the arrival quantity is the shipment quantity (receipt flow D1). | - | - |
| AC9 | BR5 | Retired 2026-11-22: a shipment item is removed on the shipment page, before the arrival. | - | - |
| AC10 | BR6 | Given an arrival that waits for the receive, with two Surat Jalan files, when the user deletes one with a reason, then one active Surat Jalan file stays. | `/qc/incoming/$slug` | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC11 | BR6 | Given an arrival that waits for the receive, with one Surat Jalan file, when the user deletes it, then the delete is refused with a message that one SJ file must stay. | same | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC12 | BR7 | Given a received arrival, when the user deletes a file, then the delete is refused. | same | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC13 | BR7 | Given a received arrival, when the user adds a file of type Lainnya, then the file is saved. | same | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC14 | BR8 | Given SJ-01, when it is marked arrived with an SJ file, then the PO open quantity stays 100 kg and the PO status does not change. | PO detail | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC15 | BR9 | Given SJ-01, when the SJ file is a `.docx`, then the request is refused with a file type message. | Tracking detail → `Tandai Tiba` | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC16 | BR1 | Given SJ-01 arrived with an SJ file, and QC cancelled that arrival before the receive, when the user marks SJ-01 arrived again without a file, then the request is refused; with a new SJ file, a second arrival exists with its own file. | Tracking detail → `Tandai Tiba` | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC17 | BR1 | Given a client that sends the old JSON body to the arrival command, then the request is refused with 400 and SJ-01 stays not arrived. | `-` | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |

QA scope: report needed: black box AC1–AC7, AC10–AC17, white box BR1–BR9 (`docs/qa/README.md`: solo, a
form and an endpoint change).

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Double submit | The same arrival request with files sent twice, or in parallel | One arrival and one set of files; the replay returns the first result | S11 | The arrival command keeps its `idempotency_key`; its request hash also covers each file SHA-256 | The command now posts a document with files |
| AB2 | Wrong type label | A Packing List sent with type Surat Jalan to pass BR1 | Accepted: the server cannot read the paper. The uploader and the time stay in the audit event | S02 | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` | implemented |
| AB3 | Delete race | Two parallel deletes of the last two Surat Jalan files | One succeeds, one is refused; one active SJ file stays | D12–D14 | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` | implemented |
| AB4 | Delete after receive | A delete request sent while the receive commits | The delete is refused when the receive commits first | D12, S13 | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` | implemented |
| AB5 | Cross-category read | An actor without the Purchase category key of the PO downloads the file | 404 or 403 as the attachment service does now | S05 | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` | implemented |
| AB6 | Disguised file | An executable renamed to `.pdf` | Refused by the content type check of the existing service | S (uploads) | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` | implemented |

Changed by qc/category-scope (2026-12-22): the QC check reads `qc:category:<category>:read`.

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| H06 | Breaking change: the arrival command `POST /api/app/purchase/tracking/:poSlug/shipments/:shipmentSlug/arrival` takes multipart only | BR1 and BR2: a JSON arrival would save an arrival without a file. One consumer (`tracking-arrival-dialog.tsx`), updated in the same change |
| S11 | `idempotency_key` required on the create; the request hash covers each file SHA-256 | The create now posts a document with files |
| D11 | `QCAttachment` keeps soft delete; no delete after the receive | BR7, S13 |
| D12, D14 | The delete and upload guards run under the arrival row lock that the receive also takes | AB3, AB4 |
| D13 | "At least one active Surat Jalan file" has a deferred constraint trigger, keyed on `qc_incomings.sj_document_required` | Arrivals saved before this change have no file, so a plain CHECK cannot hold |
| S06, S22 | `bodyLimit` of 100 MiB plus overhead on the arrival command, in place of the JSON `limitBody()` | 5 files of 50 MB would reach 250 MB in memory |
| J02 | Direct call, no BullMQ job | At most 5 files per request (D2) |
| S05 | No new scope; the attachment inherits the owner and PO category keys | `attachment.route.ts` |
| A02 | Tracking gets the file work through `qc/incoming/internal/` primitives; no cross-feature service import | receipt flow A02; `incoming-arrival.shared.ts` |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user request; Q1 |
| C2 | Actors, permissions, scope | Clear | `attachment.route.ts` (owner keys); no new key; no organization scope |
| C3 | Scope and non-goals | Clear | Q1, Q3, Q5 |
| C4 | Rules and examples | Clear | BR1–BR9, AC1–AC17 (AC8, AC9 retired) |
| C5 | Data, lifecycle, delete strategy | Clear | Q6; soft delete of `QCAttachment` (`schema.prisma:2940`) |
| C6 | States and transitions | Clear | Q6; `QCIncomingStatus` unchanged |
| C7 | UX flow and list mode | Clear | existing `Tandai Tiba` dialog (Q7); no new list screen, so no list mode question |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB6; BR2 |
| C9 | Integrations and background work | Clear | S3 storage through the attachment service; BR2 covers a storage failure |
| C10 | Non-functional, privacy, compliance | Clear | BR9; audit event `ATTACHMENT_ADDED` exists |
| C11 | Impact on modules and the contract | Clear | `@erp/shared` `qc/incoming` and `qc/attachment` change; both apps (Full tier) |
| C12 | Terminology | Clear | Surat Jalan, Packing List, Kedatangan, Terima Fisik are in the screens today |
| C13 | Completion signal | Clear | AC1–AC7, AC10–AC17 |

## Clarifications

### Session 2026-11-20

- Q1: What does "dibentuk jadi 1" cover? → A: complete the dialog only. The PO open quantity
  must fall when QC has counted, not when Purchase records the arrival (user).
- Q2: Is the SJ file required at `Catat Kedatangan`? → A: required, at least one file (user).
- Q3: Packing List? → A: optional, with a document type (user).
- Q4: How is `Qty SJ` filled? → A: filled automatically, editable (user).
- Q5: When does the PO open quantity fall? → A: it stays at `Terima Fisik`; no backend change (user).
- Q6: Until when can an SJ file be changed? → A: until the receive; after it, add only (user).
- D1: Layout of the file areas in the dialog? → A: two labeled areas, Surat Jalan (required)
  and Packing List (optional) (user).
- D2: Maximum files in one save? → A: 5 files per save (user).
- ASSUMPTION A1: a file from the dialog gets the title `Surat Jalan <sj_number>` or
  `Packing List <sj_number>`; the user types no title there.
- ASSUMPTION A2: an arrival saved before this change has no SJ file → it stays valid; no backfill,
  and the receive does not check for an SJ file.
- ASSUMPTION A3: an attachment saved before this change has no type → it gets type Lainnya.
- ASSUMPTION A4: more than one Surat Jalan file per arrival is allowed (pages or photos), inside
  the 30-file limit.
- A5 (confirmed by the user in the start bundle, 2026-11-20): the files of one save are at most 100 MB in total (each file at most 50 MB). The
  server holds every file in memory during the save.
- A6 (confirmed by the user in the start bundle, 2026-11-20): a cancelled arrival accepts no new file and no delete; the screen already hides
  both actions.
- Accepted risk (2026-11-20, be security finding SF3): one create holds about twice its body in
  memory, and the route has no concurrency cap. Low for the expected use (a few Purchase staff).
  A cap with 429 is a follow-up change when the use grows.
- Accepted risk (2026-11-22, rework review r2 F2): a failed delete of stored objects, after a
  refused arrival, leaves an object in storage without a row. The server logs its key. The present
  upload has the same behavior. Low: it needs a storage failure right after a storage success.
- Accepted risks (2026-11-22, be security RW-SF2, RW-SF3): a caller without the PO category key
  still makes the server buffer one body before the 403; parallel identical requests each store
  their files before one wins. Both are cost only; the data stays correct. Same decision as SF3.
  Closed on 2026-11-22 by T40 (user instruction: no debt): the access check runs before the body
  is parsed, and a short Redis lock lets one of the identical requests store the files.
- ASSUMPTION A7: "replace" a file means add the new file, then delete the old one with a reason.
- ASSUMPTION A8: the document type of a saved file cannot be edited; delete and upload again.

### Session 2026-11-22 (rework after the receipt flow)

- Q7: The receipt flow removed `Catat Kedatangan`. Where do the SJ file (required) and the Packing
  List (optional) go? → A: the `Tandai Tiba` dialog (user). Not the shipment form, and not only the
  QC detail.
- Q8: The receipt flow fixes the arrival quantity to the shipment quantity. Follow it? → A: yes;
  Q4 no longer applies (user). BR5 changes; AC8 and AC9 are retired.
- Q9: How is the branch adapted? → A: merge `main`, rework on this branch, delta review (user).
- Q1 and Q5 are closed by the receipt flow: the PO open quantity falls at the QC count (BR3, BR4).
- ASSUMPTION A9: a QC cancel keeps the files on the cancelled arrival (A6). A second arrival of the
  same shipment is a new `QCIncoming` and needs its own SJ file (AC16).
- ASSUMPTION A10: the title of a file from `Tandai Tiba` follows A1, with the SJ number of the
  arrival request.
- ASSUMPTION A11: an arrival made between the receipt flow release and this change has no SJ file →
  it stays valid, as A2 states for older arrivals (`sj_document_required` = `false`).

## Ready

Ready: 2026-11-20, user — the Definition of Ready holds (`feature-discovery` step 7).
Ready (rework): 2026-11-22, user — Q7–Q9 answered; BR1, BR2, BR5, BR8 and AC1–AC5, AC7, AC14–AC17 updated.

SA hand-off (2026-11-20): `ui.md` requirements written (Screen flow, Elements, Permission
matrix). Self-review: every BR has an AC, every rejecting rule has a negative case, every
`Elements` row names its data, no empty matrix cell. Open questions for ARC: none.

Next: ARC.

## Open questions

- None.
