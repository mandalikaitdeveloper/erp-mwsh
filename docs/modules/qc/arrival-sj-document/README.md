# QC Incoming — arrival with Surat Jalan document

Status: implemented ([2026-11-20-arrival-sj-document](../../../plans/2026-11-20-arrival-sj-document.md))
Owner modules: backend `apps/api/src/modules/application/qc/` (`incoming/`, `attachment/`), contract `packages/shared/src/qc/`, frontend `apps/web/src/features/qc/` (entry from `apps/web/src/features/purchase/po/`)
Base path: `/api/app/qc`
Plans: [2026-11-20-arrival-sj-document](../../../plans/2026-11-20-arrival-sj-document.md)

## Purpose

`Catat Kedatangan` records one arrival of one PO and one Surat Jalan (SJ) as a `QCIncoming`.
This change makes the SJ file part of that record, adds a document type to arrival attachments,
and fills the SJ quantity from the PO remainder.

## Problem and impact

- Problem: an arrival is saved with an SJ number and date only. No SJ file is required, so QC
  has no proof document when it receives the goods.
- Problem: an attachment has a free title and no type. A reader cannot tell an SJ from a Packing
  List.
- Problem: the user types every `Qty SJ` by hand, also when the SJ equals the PO remainder.
- Who has it: the Purchase staff who record the arrival from the PO detail, and the QC staff who
  receive against it.
- Outcome: every new arrival holds at least one SJ file. A Packing List is an optional typed
  file. `Qty SJ` starts at the quantity that the arrival can still take.
- Success signal: no new `QCIncoming` exists without an active SJ file.
- Non-goals: see Scope.
- Affected modules and data: `qc` (Incoming, attachment), the PO detail screen of `purchase`
  (entry point only), table `qc_attachments`.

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

## Actors and permissions

No new permission key.

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Purchase staff | Record an arrival with its files | `qc:incoming:create` and the Purchase category **receive** key of the PO (`incoming.service.ts:651`, `po-permissions.ts:76-80`) | all | implemented (key) |
| Purchase staff | Add a file; delete a file before the receive | `qc:incoming:create` and the Purchase category read key of the PO (`attachment.service.ts:72-76`) | all | implemented (key) |
| QC staff | Read and download the files | `qc:incoming:read` and the Purchase category read key of the PO | all | implemented (key) |
| QC staff with the create key | Also add a file, before and after the receive | `qc:incoming:create` and the Purchase category read key of the PO | all | implemented (key) |

A system position passes every permission check. Do not use it to show a 403 or a hidden
control.

## Scope

In scope:
- An SJ file is required when an arrival is created.
- A document type on arrival attachments: Surat Jalan, Packing List, Lainnya.
- An optional Packing List file in `Catat Kedatangan`.
- `Qty SJ` filled with `Dapat dicatat` for each item; the user can change or clear it.
- File changes locked after the receive, except adding a file.
- Clear labels for `Sisa supplier` and `Dapat dicatat` in the dialog.

Out of scope:
- The moment the PO open quantity falls. It stays at `Terima Fisik` (Q5).
- The receive, count, decision, issue, and handover flows.
- A mandatory Packing List, also for import POs (Q3).
- Reading quantities from the SJ file (OCR).
- A document type for `ISSUE` and `HANDOVER` attachments.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A new arrival is saved only with at least one file of type Surat Jalan. | User, Q2 | service | implemented |
| BR2 | The arrival and its files are saved together; a failed file leaves no arrival. | User, Q2 ("tidak tersimpan tanpa file") | service | implemented |
| BR3 | Each attachment of an arrival has one document type: Surat Jalan, Packing List, or Lainnya. | User, Q3 | contract, DB | implemented |
| BR4 | A Packing List file is optional. | User, Q3; SAP Help (Practice) | form | implemented |
| BR5 | `Qty SJ` of each item starts at `Dapat dicatat` (supplier open quantity minus active arrivals). The user can change it or clear it. | User, Q4; Odoo (Practice) | form | implemented |
| BR6 | Before the receive, a file can be added, or deleted with a reason. A delete that leaves no active Surat Jalan file is refused. | User, Q6 | service | implemented |
| BR7 | After the receive, a file can be added only. A delete is refused. | User, Q6; rule S13 | service | implemented |
| BR8 | An arrival does not change the PO open quantity. The receive changes it. | User, Q5; `incoming.service.ts:811` | service (unchanged) | implemented |
| BR9 | A file follows the existing limits: PDF, JPEG, PNG, or WebP; 50 MB; 30 active files per arrival. One save holds at most 5 files and 100 MB in total. | `term-document.schema.ts:7-8`; user, D2; ASSUMPTION A5 | service | implemented |

## Acceptance criteria

Example PO-A: item RM-1, ordered 100 kg, supplier open 100 kg, no active arrival.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given PO-A, when the user saves an arrival with SJ number, date, 60 kg, and one PDF of type Surat Jalan, then the arrival is saved and shows one Surat Jalan file. | PO detail → `Catat Kedatangan` | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC2 | BR1 | Given PO-A, when the user saves an arrival without a Surat Jalan file, then the save is refused with a message that the SJ file is required, and no arrival exists. | same | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC3 | BR1 | Given PO-A, when the user saves an arrival with only a Packing List file, then the save is refused as in AC2. | same | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC4 | BR2 | Given PO-A, when the SJ file is a 60 MB PDF, then the save is refused, no arrival exists, and `Dapat dicatat` stays 100 kg. | same | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC5 | BR3, BR4 | Given PO-A, when the user saves an arrival with one Surat Jalan file and one Packing List file, then the arrival lists both files, each with its type. | same; `/qc/incoming/$slug` | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC6 | BR3 | Given an upload request with a document type outside the three values, then the request is refused with a validation error. | `-` | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC7 | BR5 | Given PO-A with an active arrival of 60 kg, when the user opens `Catat Kedatangan`, then `Qty SJ` of RM-1 shows 40. | PO detail → `Catat Kedatangan` | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC8 | BR5 | Given AC7, when the user changes `Qty SJ` to 25 and saves with an SJ file, then the arrival holds 25 kg and `Dapat dicatat` becomes 15 kg. | same | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC9 | BR5 | Given a PO with two items, when the user clears `Qty SJ` of one item and saves, then the arrival holds only the other item. | same | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC10 | BR6 | Given an arrival that waits for the receive, with two Surat Jalan files, when the user deletes one with a reason, then one active Surat Jalan file stays. | `/qc/incoming/$slug` | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC11 | BR6 | Given an arrival that waits for the receive, with one Surat Jalan file, when the user deletes it, then the delete is refused with a message that one SJ file must stay. | same | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC12 | BR7 | Given a received arrival, when the user deletes a file, then the delete is refused. | same | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC13 | BR7 | Given a received arrival, when the user adds a file of type Lainnya, then the file is saved. | same | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC14 | BR8 | Given PO-A, when an arrival of 60 kg is saved, then the PO open quantity stays 100 kg and the PO status does not change. | PO detail | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |
| AC15 | BR9 | Given PO-A, when the SJ file is a `.docx`, then the save is refused with a file type message. | PO detail → `Catat Kedatangan` | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` |

QA scope: report needed: black box AC1–AC15, white box BR1–BR9 (`docs/qa/README.md`: solo, a
form and an endpoint change).

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Double submit | The same create request with files sent twice, or in parallel | One arrival and one set of files; the replay returns the first result | S11 | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` | implemented |
| AB2 | Wrong type label | A Packing List sent with type Surat Jalan to pass BR1 | Accepted: the server cannot read the paper. The uploader and the time stay in the audit event | S02 | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` | implemented |
| AB3 | Delete race | Two parallel deletes of the last two Surat Jalan files | One succeeds, one is refused; one active SJ file stays | D12–D14 | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` | implemented |
| AB4 | Delete after receive | A delete request sent while the receive commits | The delete is refused when the receive commits first | D12, S13 | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` | implemented |
| AB5 | Cross-category read | An actor without the Purchase category key of the PO downloads the file | 404 or 403 as the attachment service does now | S05 | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` | implemented |
| AB6 | Disguised file | An executable renamed to `.pdf` | Refused by the content type check of the existing service | S (uploads) | see the plan → AC and BR coverage; QA report `docs/qa/2026-11-20-arrival-sj-document.md` | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| H06 | Breaking change: `POST /qc/incoming` takes multipart only | BR1 and BR2: a JSON create would save an arrival without a file. One consumer, updated in the same change |
| S11 | `idempotency_key` required on the create; the request hash covers each file SHA-256 | The create now posts a document with files |
| D11 | `QCAttachment` keeps soft delete; no delete after the receive | BR7, S13 |
| D12, D14 | The delete and upload guards run under the arrival row lock that the receive also takes | AB3, AB4 |
| D13 | "At least one active Surat Jalan file" has a deferred constraint trigger, keyed on `qc_incomings.sj_document_required` | Arrivals saved before this change have no file, so a plain CHECK cannot hold |
| S06, S22 | `bodyLimit` of 100 MiB plus overhead on the create | 5 files of 50 MB would reach 250 MB in memory |
| J02 | Direct call, no BullMQ job | At most 5 files per request (D2) |
| S05 | No new scope; the attachment inherits the owner and PO category keys | `attachment.route.ts` |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user request; Q1 |
| C2 | Actors, permissions, scope | Clear | `attachment.route.ts` (owner keys); no new key; no organization scope |
| C3 | Scope and non-goals | Clear | Q1, Q3, Q5 |
| C4 | Rules and examples | Clear | BR1–BR9, AC1–AC15 |
| C5 | Data, lifecycle, delete strategy | Clear | Q6; soft delete of `QCAttachment` (`schema.prisma:2940`) |
| C6 | States and transitions | Clear | Q6; `QCIncomingStatus` unchanged |
| C7 | UX flow and list mode | Clear | existing dialog; no new list screen, so no list mode question |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB6; BR2 |
| C9 | Integrations and background work | Clear | S3 storage through the attachment service; BR2 covers a storage failure |
| C10 | Non-functional, privacy, compliance | Clear | BR9; audit event `ATTACHMENT_ADDED` exists |
| C11 | Impact on modules and the contract | Clear | `@erp/shared` `qc/incoming` and `qc/attachment` change; both apps (Full tier) |
| C12 | Terminology | Clear | Surat Jalan, Packing List, Kedatangan, Terima Fisik are in the screens today |
| C13 | Completion signal | Clear | AC1–AC15 |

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
- ASSUMPTION A7: "replace" a file means add the new file, then delete the old one with a reason.
- ASSUMPTION A8: the document type of a saved file cannot be edited; delete and upload again.

## Ready

Ready: 2026-11-20, user — the Definition of Ready holds (`feature-discovery` step 7).

SA hand-off (2026-11-20): `ui.md` requirements written (Screen flow, Elements, Permission
matrix). Self-review: every BR has an AC, every rejecting rule has a negative case, every
`Elements` row names its data, no empty matrix cell. Open questions for ARC: none.

Next: ARC.

## Open questions

- None.
