# Purchase — Transaction control (slice PU3)

Status: implemented (`docs/plans/2026-12-29-purchase-transaction-control.md`; records closed at T81, 2026-12-29)
Owner modules: backend `apps/api/src/modules/application/purchase/po/` (approval, amend, deleted-draft, recommendation-approval) and
`apps/api/src/modules/application/forecast/recommendation/`, contract `packages/shared/src/purchase/po/` and
`packages/shared/src/forecast/`, frontend `apps/web/src/features/purchase/po/` and `apps/web/src/features/forecast/`
Base path: `/api/app/purchase/po`, `/api/app/forecast/recommendation`
Plans: [`docs/plans/2026-12-29-purchase-transaction-control.md`](../../../plans/2026-12-29-purchase-transaction-control.md)

Source: user request 2026-12-27 "Purchase — Scope Revisi dan Pengembangan" (cited as request §n), items 13–17: WO Revision
Integration, Draft PO Cancellation, PO Revision, Purchase Approval Flow, Mandatory PO Document CSCO; plus the history rows of
these actions (item 30, request §22). Slice split approved by the user on 2026-12-27 (PU3 = wave 3). Pending items of request
§26: P01, P02, P05, P06, P07. Copy of the request: `/tmp/purchase-revision/PU3/request.md` (not in the repo).

## Purpose

Purchase transactions need control after the Draft PO exists. PPIC must be able to correct a WO need while the PO is still a
draft. Purchase must be able to return one WO without losing the other WOs of the same draft. A PO needs a review, a document
signed by the CSCO, and a final approval before it is Ordered. A PO after Ordered changes only through a revision with a reason,
a version, and an approval.

## Problem and impact

- Problem 1 (approval): a PO has one approval step, and the first approve makes it Ordered (`approval.service.ts:415-444`). The
  signed PO document of the CSCO is outside the ERP. The ERP has no record that the CSCO signed the PO.
- Problem 2 (PO number): the PO number is created only at the approve (`approval.service.ts:82`). A print before the approve has
  no number (`po-print.ts:111`). So the CSCO cannot sign a numbered PO before the approve.
- Problem 3 (WO revision): PPIC cannot revise a Recommendation unit while any PO line of the unit has open quantity, a Draft PO
  line included (recommendation BR15, `recommendation.revise.shared.ts:59-99`). Purchase must first delete the whole draft. This
  is the bottleneck that the user named (2026-12-29).
- Problem 4 (draft cancel): Purchase can only delete a whole Draft PO (`deleted-draft.service.ts:180-266`). Every WO on it loses
  its draft. A WO that did not need a change has no path back to a draft except a revision of its whole unit.
- Problem 5 (PO after Ordered): the amend has no approval, no revision number, and no snapshot of the earlier version
  (`amend.service.ts:123-689`; wo-single-approval README:38-39). The `version` column is an optimistic-lock counter that payments
  and cancels also raise. A cancel of the open quantity needs no approval. A split after Ordered does not exist.
- Who has it: Staff Purchase, Approver PO (Kepala Purchasing), PPIC, Manager Supply Chain, CSCO (signs on paper only).
- Outcome: a PO reaches Ordered only through an approve that carries the signed CSCO document. PPIC corrects a WO on a Draft
  PO through a Recommendation revision, and the draft follows the approved result. Purchase returns single WOs to PPIC. Every
  change after Ordered is a numbered revision with a reason, a compare view, and an approval.
- Success signal: no PO in Ordered without an active signed document (except POs Ordered before the release); no WO need lost
  or doubled by a return or a revision (sum of allocations per WO ≤ the approved WO quantity); every value change after Ordered
  has an approved revision row.
- Non-goals: see Scope → Out of scope.
- Affected modules: `purchase/po` (approval, amend, cancel, deleted-draft, detail, list, print, blockers, history),
  `purchase/po/recommendation-approval` (draft adjustment after a revision), `forecast/recommendation` (revise gate, WO lock,
  unit events), `purchase/tracking` and `purchase/payment` (read: split and revision impact), `notification`.
- Affected data: `purchase_orders`, `purchase_order_items`, `po_work_order_allocations`, `purchase_approvals`,
  `purchase_order_changes`, `purchase_order_payment_terms`, `purchase_order_deletion_audits`, `recommendation_unit_events`,
  `rm_work_orders`, notifications; new data for the signed PO document and the revision snapshots (design).

## Codebase findings

Base: `origin/staging` `a26f39deb5` (2026-12-29). PU2 (`feature/purchase-draft-flexibility`, at QA) is read where it changes the
same code. PU2 merged to `staging` as `0534effa2a` (PR #1195); the branch merged it at `24afe84534`. Line
numbers below are from `a26f39deb5`; files that PU2 changed (`deleted-draft.service.ts`, `po.service.ts`, `po.route.ts`) moved,
so the plan cites the lines of the merged base. Gap notes: `/tmp/purchase-revision/PU3/gap/summary.md`.

Exists:
- PO statuses `DRAFT`, `PENDING_APPROVAL`, `ORDERED`, `PARTIALLY_RECEIVED`, `RECEIVED`, `CANCELLED` (`schema.prisma:58-65`). The
  "Revisi" tab is a `DRAFT` whose latest approval row is `CORRECTION_REQUESTED` (`po.service.ts:510`, `:528-534`).
- Approval decisions `PENDING`, `APPROVED`, `CORRECTION_REQUESTED` (`schema.prisma:67-71`). Routes `bulk-submit`,
  `:slug/submit`, `approval-preview`, `approve`, `request-correction` (`approval.route.ts:20-24`).
- One approval level: approve → `publishLockedPurchaseOrder` → `ORDERED`, PO number, `ordered_by`, initial PO ETA
  (`approval.service.ts:86-100`). Global switch `purchase_order_approval_policies.po_approval_enabled` (`schema.prisma:2100-2111`);
  off = submit publishes at once (`approval.service.ts:209-210`).
- Keys `purchase:po:{fragrance|import|local}:approve` (`permissions.ts:160,172,184`), checked per PO category
  (`purchase-order.shared.ts:140-148`). Submitter and creator cannot approve or request a correction (`approval.service.ts:431-437`,
  `:462-468`). Decisions refuse act-as.
- Only the seed role `kepala-purchasing` holds the approve keys (`seed.ts:157-166`).
- PO print: three empty signature boxes "Sign of Director", "Sign of CSCO", "Sign of Purchaser" (`po-print.ts:366-369`).
- Upload pattern with soft delete, reason, and idempotency: `purchase_order_payment_term_documents` (`schema.prisma:2474-2507`),
  key `purchase:po:<category>:document` (`permissions.ts:188-190`), 50 MB, FE `features/purchase/po/components/term-documents/`.
  Replace-with-history pattern: `UserSignature` (one active row per user, old rows kept; `schema.prisma:355-368`).
- PO blockers: `blockers.utils.ts:19-57`; codes `po.schema.ts:117-121`; owners `PURCHASE_STAFF`, `PO_APPROVER`; strip
  `po-blocker-strip.tsx`; approval history `po-approval-history.tsx`; timeline `po-timeline.tsx`.
- Draft delete: hard delete with an audit snapshot, only `DRAFT`, reason required when the draft holds a Recommendation line
  (recommendation BR17; `deleted-draft.service.ts:180-266`); key `purchase:po:<category>:delete` (`deleted-draft.route.ts:12,17`).
- Cancel of the open quantity after Ordered: `PATCH :slug/cancel` (`po.service.ts:2326-2571`), key `order`, no approval, writes
  `REMAINDER_CANCELLED`; payment terms stay as they are (`:2533`).
- Allocations `po_work_order_allocations` (`schema.prisma:2533-2564`): `work_order_id`, `po_item_id`, `allocated_qty`,
  `cancelled_qty`, `cancelled_line_qty`, `recommendation_sign_off_id`, `work_order_priority`.
- Recommendation revise (`recommendation.service.ts:589-630`): only `APPROVED`; blocked by `RECOMMENDATION_HAS_OPEN_PO` while
  any linked line has open quantity; resets every approved WO of the unit to `DRAFT`, keeps allocations (BR16).
- Approve after a revise creates lines for the WO quantity minus the quantity reserved on non-cancelled POs
  (`recommendation-approval.classify.shared.ts:299-312`); it never appends to an existing draft (BR10).
- Replace guard `assertRecommendationAllocationsKept` (`po.service.ts:1890-1907`): 409 `RECOMMENDATION_ALLOCATION_LOCKED` when a
  replace drops or lowers a Recommendation allocation. PU2 keeps it.
- Unit events `DRAFT_PO_CREATED`, `PO_ALLOCATED`, `DRAFT_PO_DELETED` (reason in `note`), `WO_MOVED_OUT`, `WO_MOVED_IN`
  (`schema.prisma:3353-3359`); PU2 adds `DRAFT_PO_SUPPLIER_CHANGED`, `DRAFT_PO_MERGED`, `DRAFT_PO_SPLIT`.
- Amend after Ordered (`amend.service.ts:123`): `ORDERED` and `PARTIALLY_RECEIVED`; fields ETA, PO date, PO number, currency,
  rate, charges, terms, VAT, per line unit price, quantity, unit; no supplier change, no line add or remove; reason and
  idempotency key required; key `purchase:po:<category>:amend`. Quantity ≥ cancelled + received + active Incoming + uncounted
  (`:367-375`). Currency and rate locked when a term is paid; paid terms locked; payable below paid refused (`amend.utils.ts:50-66`).
  Quantity down cuts the manual part first, then the newest WO allocation, and deletes an allocation at 0 (`amend.utils.ts:172-215`).
- Bell notification: `lib/notification.ts` sends to every account whose role holds all the named keys.
- Retired PO number alias (po-number-edit README:91-124): a renamed PO stays findable by its old number.

Not found:
- A second approval step, a signed PO document, a document stage between Review and Ordered.
- A return of single WOs from a Draft PO to PPIC; a notification to PPIC.
- A Recommendation revise while Draft PO lines are open; an adjustment of a draft after a revision.
- A revision number, a snapshot table, a compare view, an approval of an amend or a cancel.
- A split of a PO after Ordered; a PO number suffix.

Practice:
- Practice: a requisition that is on a PO is not edited directly; the requester submits a change order to the PO, and the change
  order follows an approval (Oracle Fusion Procurement 25D, <https://docs.oracle.com/en/cloud/saas/readiness/scm/25d/ssproc25d/25D-ssproc-wn-f38825.htm>;
  Oracle Procurement guide, <https://docs.oracle.com/html/E37304_01/F424215AN156ED.htm>).
- Practice: a PO that needs a signature waits after the approval and becomes open only when every signature is complete (Oracle
  Fusion 25C, <https://docs.oracle.com/en/cloud/saas/readiness/scm/25c/proc25c/25C-procurement-wn-f38246.htm>; Oracle EBS 12.2:
  approve → Pre-Approved → signatures → Approved, no edit while Pre-Approved, <https://docs.oracle.com/cd/E26401_01/doc.122/e48931/T446883T616307.htm>).
- Practice: the submitter must not approve the own document (Dynamics 365 "Disallow approval by submitter",
  <https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/fin-ops/organization-administration/configure-approval-process-workflow>).
- Practice: cancelling a purchasing line returns its demand to the requisition pool (Oracle Fusion 25D,
  <https://docs.oracle.com/en/cloud/saas/procurement/25d/oaprc/what-happens-if-a-purchasing-document-is-canceled.html>; Oracle
  Sourcing 26A, <https://docs.oracle.com/en/cloud/saas/procurement/26a/faspp/cancel-purchasing-document-creation.html>).
- Practice: change orders are numbered, follow the PO approval, and show the original and the new value per attribute (Oracle
  Fusion 25D, <https://docs.oracle.com/en/cloud/saas/procurement/25d/oaprc/change-order-life-cycle.html>); a re-approval rule lists
  the fields that need a new approval (Dynamics AX 2012 R3, <https://learn.microsoft.com/en-us/dynamicsax-2012/appuser-itpro/set-up-a-reapproval-rule-for-purchase-orders>);
  version management keeps the document state per version (SAP, <https://help.sap.com/saphelp_erp2005/helpdata/EN/8a/60b43bb7492147e10000000a114084/content.htm>).
- Practice: the ordered quantity cannot go below the received quantity (Oracle EBS, support note 2223650.1).
- Practice: a confirmed PO is not deleted; the open quantity is cancelled (Dynamics 365,
  <https://learn.microsoft.com/en-us/dynamics365/supply-chain/procurement/purchase-order-approval-confirmation>). The user chose a
  split with the same base number instead (2026-12-29, round 2), so this practice is the reason for the approval, not the shape.

Recommendation: reuse the approval routes and the publish step; attach the signed document to the approve request; reuse
the term-document upload pattern for the signed PO document; reuse the amend for the revision content and add a revision row,
a snapshot, and an approval around it; reuse the allocation cut order of the amend for the draft adjustment and the split.

## Challenge (weak points of the request)

1. The request puts the document upload before the approval (§12.2), but the PO number exists only after the approve
   (`approval.service.ts:82`). Resolved: the document goes with the approve, and the CSCO signs a print without the number (user D5, D7; BR2, BR5).
2. A Recommendation revise works per unit, not per WO (recommendation BR16). A revise therefore puts every WO of the unit in
   revision, also the WOs that PPIC does not change. Resolved: the draft lines of the unit get a submit blocker only while the
   revision waits (BR15, ASSUMPTION-A1).
3. PU2 drops the partial unique key `(work_order_id, recommendation_sign_off_id)`. Double allocation of one WO is then stopped
   only by the service checks under the unit lock (BR17).
4. The `version` column is not a revision number (BR18).
5. A cancel of the open quantity leaves the payment terms unchanged today (`po.service.ts:2533`). A revision with approval makes
   this visible to the Approver PO but does not fix it. Out of scope (see Scope).
6. The scope is large: three areas. Proposal: one branch with parallel tracks per area, as PU2 (design decides the tracks).

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Staff Purchase | Submit a PO; with the approval setting off, attach the signed PO document at the submit | `purchase:po:<category>:order` (and `:publish` when the submit publishes) | PO category | implemented |
| Staff Purchase | Return single WOs of a Draft PO to PPIC | `purchase:po:<category>:delete` (the key of the draft delete) | PO category | implemented |
| Staff Purchase | Submit a PO Revision, a split, or a cancel of the open quantity | `purchase:po:<category>:amend` (revision, split); `purchase:po:<category>:order` (cancel) | PO category | implemented |
| Approver PO | Approve with the signed PO document, request a correction, and approve a revision, a split, or a cancel | `purchase:po:<category>:approve` | PO category | implemented |
| PPIC | Revise a Recommendation unit while its WOs are on Draft POs | `forecast:rm:submit` | every unit | implemented |
| Manager SC | Approve the revised unit (level 2, unchanged) | `forecast:rm:approve` | every unit | implemented |
| CSCO | Signs the PO print on paper; no ERP action | – | – | implemented |

No new permission key (default from the existing keys; design confirms). A submitter or creator never approves the own PO or the
own revision (existing rule). A system position passes every permission check; do not use it to show a 403 or a hidden control.

## Scope

In scope:
- The signed PO document as a required part of the approve, its history, and the approval progress (items 16, 17; P01, P02).
- PPIC revision while WOs are on Draft POs, with the draft adjustment after the approval (item 13).
- Return of single WOs from a Draft PO to PPIC, with the impact indicator and the PPIC notification (item 14; P06).
- PO Revision after Ordered with revision number, snapshot, compare view, and approval; cancel of the open quantity as a revision
  type (item 15; P07).
- Split of an Ordered PO into PO A and PO B with the same base number (item 15, request §10.4; P05).
- History rows and activity log of every action above (item 30, request §22).

Out of scope:
- Split and merge of Draft POs (PU2, already built).
- Approval tiers by amount, or an approval by the CSCO in the ERP (user D5: one approve step by the Approver PO).
- Change of the supplier, or adding or removing a line, in a PO Revision: the existing amend scope stays (request §11.3 "mekanisme
  PO Revision yang berlaku"); a split moves quantity to PO B.
- A fix of the payment terms after a cancel of the open quantity (finding 5); a later slice.
- Purchase Request Local (PU6), Plastik Shrink, Accurate.
- A required signed document for POs Ordered before the release (user round 2).

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | The PO approval stays one step: the Approver PO approves a `PENDING_APPROVAL` PO with the approve key of its category, or requests a correction (existing). The submitter and the creator of the PO cannot do either (403). | user 2026-12-29 design round (supersedes Q1); `approval.service.ts:415-476`, `:431-437` | service + route | implemented |
| BR2 | The approve confirmation dialog holds the upload of the signed PO document (PDF, JPG, PNG, up to 50 MB, with a preview). The approve button stays disabled until a file is attached. The server refuses an approve without a document (422). A successful approve stores the document as the active signed document and makes the PO `ORDERED` with the existing publish effects (PO number, `ordered_by`, initial PO ETA, `PO_ALLOCATED`). | user design round; request §12.2; term-document pattern `schema.prisma:2474-2507` | service + contract + UI | implemented |
| BR3 | Only an approve stores a signed document. A refused approve, a correction request, or a closed dialog leaves no document on the PO. | user design round (upload is part of the approve) | service | implemented |
| BR4 | Each approved PO, revision, or split keeps its own signed document with the uploader, the time, and the revision number. Exactly one document per PO is active: the one of the latest approval. Earlier documents stay readable. The detail shows the active document with a preview and download, and its status ("Ada" or "Belum ada"). | request §12.2 (preview, status, replacement history) | service + DB + UI | implemented |
| BR5 | The PO number is still created at the approve. The print of a PO before the approve shows the status "Menunggu Persetujuan" in place of the number, and the CSCO signs that print. | user design round (number at approve); `approval.service.ts:82`, `po-print.ts:111` | UI | implemented |
| BR6 | When the approval setting is off, the submit dialog holds the document upload. A submit without a document answers 422; with a document, the submit publishes the PO to `ORDERED` with the document (Staff Purchase). | user round 4; user design round | service + UI | implemented |
| BR7 | The PO detail shows the approval progress: PPIC Signature and Manager SC Signature (together the Recommendation Approval; only for a PO with a Recommendation line), Submit, PO Approval with document, Ordered. Each step shows its status and, when done, its actor and time. | request §12.4; user design round | API + UI | implemented |
| BR8 | At the release, a PO in `PENDING_APPROVAL` follows the new approve (document required). A PO that is already `ORDERED` or later needs no document and shows "Belum ada" without a blocker. | user round 2 | service | implemented |
| BR9 | Staff Purchase can return selected WOs of a Draft PO (status `DRAFT`, Revisi included) to PPIC, with a reason (1–500 characters). Only the Recommendation allocations of those WOs leave the draft; each line quantity goes down by the returned allocation, and a line with no quantity left is removed. Other WOs of the draft stay unchanged. A draft with no line left is deleted with its audit (recommendation BR17 path). | user Q2 (P06); request §11.2, §11.4 | service | implemented |
| BR10 | Before the return, the screen shows the impact: each WO that goes back to PPIC and each WO that keeps its need, per draft. | request §11.4 | UI + API (preview) | implemented |
| BR11 | A return writes a unit event with the reason and sends a bell notification to every account that holds `forecast:rm:submit`. The Recommendation shows the WO as returned by Purchase, with the reason. | user Q2; request §11.2 "Alasan pembatalan dicatat"; `lib/notification.ts` | service + UI | implemented |
| BR12 | PPIC may start a revision of an `APPROVED` unit also while WOs of the unit have open lines on Draft POs or on submitted or Ordered POs. The `RECOMMENDATION_HAS_OPEN_PO` block of the revise ends. | user round 2 and round 3 Q1; replaces recommendation BR15 | service | implemented |
| BR13 | During the revision, a WO with an open allocation on a PO in `PENDING_APPROVAL`, `ORDERED`, or `PARTIALLY_RECEIVED` cannot change its quantity or its Priority (409). To change it, the Approver PO first returns the PO to Revisi (correction request, recommendation BR18) or cancels its open quantity (BR23). | user round 1 Q3, round 3 Q1; request §11.2 "PPIC tidak dapat mengubah WO yang masih terhubung" | service + UI | implemented |
| BR14 | The Recommendation shows each WO locked by BR13 with the PO number and the label "Terhubung ke PO"; the WOs on Draft POs show "Draft PO akan disesuaikan". | request §11.4 (indicator); user round 3 Q1 | UI + API | implemented |
| BR15 | While a unit is in revision (stage `DRAFT`, `REVISION_REQUIRED`, or `WAITING_APPROVAL` after a revise), every Draft PO line with an allocation of a WO of that unit shows the blocker "Menunggu revisi PPIC" (owner PPIC). A draft with such a line cannot be submitted (422). Other edits of the draft stay allowed, within the allocation guard. The guard of the draft replace refuses only a new or changed allocation of a WO that is not `APPROVED`; an unchanged kept allocation passes (AC21). | user round 3 Q1; ASSUMPTION-A1 | service + UI | implemented |
| BR16 | When Manager SC approves the revised unit, each WO with an allocation on a Draft PO is adjusted on that draft: a lower approved quantity cuts the allocations, newest draft line first, and removes a line at 0 (an empty draft is deleted with its audit); a higher approved quantity raises the allocation of its oldest draft line; a changed Priority updates the Priority snapshot of its allocations. Prices, supplier, currency, and other lines stay. A WO without a draft allocation gets a new Draft PO line for its remainder (recommendation BR10). | user round 3 Q1; Oracle requester change order 25D; amend cut order `amend.utils.ts:172-215` | service | implemented |
| BR17 | After any return, revision, or adjustment, the sum of the open allocations of a WO on non-cancelled POs never exceeds its approved quantity, and no WO gets a second draft line for the same need. | request §11.2 "Sistem mencegah pembentukan Draft PO ganda" | service + test | implemented |
| BR18 | An adjustment of a Draft PO by a revision writes a history row on the PO and a unit event, and sends a bell notification to the PO creator and every account that holds the order key of the PO category. | user round 3 Q1 | service + UI | implemented |
| BR19 | A PO Revision applies to an `ORDERED` or `PARTIALLY_RECEIVED` PO and uses the fields of the existing amend. Each applied revision gets the next revision number (Rev 1, Rev 2, …), a full snapshot of the PO before it (header, lines, charges, payment terms), the reason, and a compare view of each changed field (before, after). | user Q4 (P07); request §11.3; `amend.service.ts` | service + DB + UI | implemented |
| BR20 | A revision that changes a unit price, an ordered quantity, a unit, the currency, the exchange rate, a charge, the VAT setting, the PO date, or the PO number waits for approval (BR21). A revision that changes only the ETA, the notes, or the payment terms without a change of the supplier payable applies at once, with its revision number. | user Q4; ASSUMPTION-A2 (date and number in the approval group) | service | implemented |
| BR21 | A revision that waits for approval applies only when the Approver PO approves it in the approve dialog with a new signed PO document attached (BR2). Until then, the PO runs on its current revision: shipments, receipts, and payments continue. A PO has at most one revision that waits. A revision that applies at once (BR20) stays allowed while one waits; the waiting revision then runs on the current data at its approve (BR22). The Approver PO can return it with a reason; then the PO stays unchanged. | user Q4; request §11.3 | service | implemented |
| BR22 | At the approve of a revision, the server checks the amend guards again on the current data (quantity ≥ received and in progress, paid terms, currency lock). A failed check answers 409 and the revision stays waiting. | request §11.3 "Memeriksa dampak terhadap Delivery, Receiving dan Payment"; `amend.service.ts:367-375` | service | implemented |
| BR23 | A cancel of the open quantity of an Ordered PO is a revision type: reason required, one approval by the Approver PO, no new signed document. Until the approval, the PO runs on its current revision. A cancel request (type `CANCEL_REMAINDER`) does not lower `open_qty` until it is approved; after a resend, the cancel dialog shows the line as still open. At the approval the server checks the cancel room again. | user round 4 | service | implemented |
| BR24 | A split of an `ORDERED` or `PARTIALLY_RECEIVED` PO moves quantity per line to a new PO B. Staff Purchase enters it in the existing "Ubah PO" drawer: a column "Qty ke PO B" per line and the reason; no new page or form. Only quantity that is not received, not in active Incoming or uncounted, and not in an active shipment can move. The WO allocations of the moved quantity move with it, newest allocation first. PO A keeps every shipment, receipt, and payment. In the same drawer, Staff Purchase chooses the payment terms of PO B: copy the term pattern of PO A (percent and days) for the payable of PO B (default), or set the terms of PO B by hand. PO A re-plans its unpaid terms for its new payable. | user round 3 Q2; user design round 1 (drawer, no new screen) and round 2 (choice of terms) | service | implemented |
| BR25 | A split is a revision that waits for approval: the approve dialog needs a new signed document for PO A and one for PO B. On apply, PO B is `ORDERED` with the supplier, currency, rate, and prices of PO A. | user round 3 Q2 | service | implemented |
| BR26 | The first split of a PO renames it to `<base number>-A` and gives PO B `<base number>-B`. A later split of a PO of the same base number gives the next free letter (C, D, …). No split uses a new number of the PO series. The old number stays a retired alias, so a search by the base number finds every PO of the split. | user round 3 Q3; po-number-edit alias | service + DB | implemented |
| BR27 | Every action of this slice writes a PO history row (`purchase_order_changes`) with actor, time, and reason, and an activity log row; replays write nothing. One action writes one activity log row. The activity log description of the Recommendation approve names the adjusted and the deleted draft slugs. | request §22; item 30; AGENTS.md (activity log on writes) | service + controller | implemented |
| BR28 | In the split drawer, Staff Purchase chooses for each FIXED charge of PO A: keep it on PO A (default), move it to PO B, or divide it by the goods value of A and B. A divided amount is rounded to the currency decimals, and the rounding rest stays on PO A. A percent charge applies to each PO on its own value. | user design round 2 | service + UI | implemented |
| BR29 | The requester of a waiting revision, split, or cancel, or another holder of its request key in the PO category, can withdraw it with a reason (1–500 characters). The PO stays unchanged, and the history records the withdrawal. | user design round 2 | service + UI | implemented |

### Rule changes of other modules

Status of every change below: `implemented` (T81, 2026-12-29). Each neighbor module holds its own delta note.

- recommendation BR15 → replaced by BR12 (revise allowed while WOs have open lines; WOs on non-draft POs stay locked, BR13).
- recommendation BR3 → narrowed by BR13 (a WO on a non-draft PO stays locked during a revision).
- recommendation BR10 → extended by BR16 (the approve of a revised unit adjusts existing drafts; new drafts only for a remainder).
- recommendation BR16 (WO floor `assertNotBelowAllocated`) → the floor counts only allocations on non-draft POs; draft allocations follow BR16 of this slice.
- notification BR32 (a reader sees only notifications of its PO categories) → extended: the two new notification types without a PO read with `forecast:rm:submit` (BR11) or the PO order key (BR18); design D12.
- recommendation BR18 → kept for `PENDING_APPROVAL`.
- draft-po-management BR11 (owner text "Approver PO") → kept.
- approval flow (`approval.service.ts:415-444`) → the approve request carries the signed document (BR2); the setting-off submit too (BR6).
- wo-single-approval README:38-39 "Amend has no re-approval" → replaced by BR20–BR21.
- po-cancel-allocation-unit → the cancel waits for approval (BR23); its allocation math stays.
- draft-flexibility BR12 and `draft-flexibility/data.md` → Allocation invariants (a PU2 action keeps Σ(allocated − cancelled) per WO
  equal) → kept for the PU2 actions. Three PU3 paths change a WO total on purpose and are the allowed exceptions: the WO return
  (BR9, the total of a returned WO goes down), the draft adjustment at the Manager SC approve (BR16), and the approved cancel of
  the open quantity (BR23). The split A/B (BR24) is no exception: it moves allocations from PO A to PO B and keeps each WO total
  equal, checked like PU2.
- recommendation BR28 sentence 3 (PU2 wording: an allocation moves between Draft POs only through a supplier change, a merge, or
  a split) → extended: the draft adjustment (BR16) also moves draft allocations, and the split A/B moves allocations between two
  `ORDERED` POs. Priority never changes.
- draft-flexibility BR21 (approver flag "Supplier diubah") → kept: the worklist badge stays next to the new column "Jenis", and the
  section "Perubahan Supplier" stays on the PO detail where the Setujui PO dialog opens (ui.md U5).
- draft-flexibility BR25 (the mark "WO belum dibelikan" and its ordered set `ORDERED`, `PARTIALLY_RECEIVED`, `RECEIVED`) → kept:
  this slice adds no PO status. A PO with a waiting revision keeps its status, and PO B of a split is `ORDERED`, so its
  allocations count as bought.
- recommendation blockers (`recommendation.blockers.shared.ts:84-89`) → an `APPROVED` unit no longer gets the causes
  `DRAFT_PO_OPEN`, `PO_PENDING_APPROVAL`, and `PO_OPEN_QTY`, because they explain the revise refusal that BR12 ends.
  `DRAFT_PO_CREATED` stays. The enum values stay in `@erp/shared` (no wire removal); design D17.
- tracking-simplify BR20/BR21 → the PO ETA changes only when a revision applies (immediate or approved).

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR2 | Given a `PENDING_APPROVAL` local PO with PO date 2027-01-10 submitted by Staff A, when Approver B (holds `purchase:po:local:approve`) opens Approve, then the confirm button is disabled; when B attaches `po-signed.pdf` (2 MB) and confirms, then the PO is `ORDERED` with the next local number `POL20270110NNN` (po-number-format), `ordered_by` = B, the first PO ETA row, and `po-signed.pdf` as the active document | `/purchase/po/:slug` | service + route test, UI test |
| AC2 | BR1 | Given the same PO, when Staff A (the submitter, also holds the approve key) approves with a document, then 403, no document is stored, and the PO stays `PENDING_APPROVAL` | – | route test |
| AC3 | BR2 | Given the same PO, when an approve request arrives without a document, then 422 and the PO stays `PENDING_APPROVAL` | – | route test |
| AC4 | BR2 | Given the same PO, when Approver B approves with a `.exe` file, then 422; with a 60 MB PDF, then 413 (term-document precedent); in both cases no file is stored, and the PO stays `PENDING_APPROVAL` | – | route test |
| AC5 | BR3 | Given the same PO, when Approver B attaches a file and closes the dialog, or requests a correction with the reason "Harga salah", then the PO has no document (the correction moves it to Revisi as today) | `/purchase/po/:slug` | service test + UI test |
| AC6 | BR3 | Given a `PENDING_APPROVAL` PO with no ETA, when Approver B approves with a valid document, then 422 (completeness, PU1 BR6), no document is stored, and the PO stays `PENDING_APPROVAL` | – | service test |
| AC7 | BR4 | Given an `ORDERED` PO at Rev 0 with document D0, when a price revision is approved with document D1, then D1 is active with Rev 1, and D0 stays readable as inactive with its uploader, time, and Rev 0 | `/purchase/po/:slug` | service test + QA black box |
| AC8 | BR5 | Given a `PENDING_APPROVAL` PO, when Staff A prints it, then the print shows "Menunggu Persetujuan" in place of the PO number; after the approve, the print shows the number | print | UI test + visual |
| AC9 | BR6 | Given the approval setting off and a complete draft, when Staff A submits without a document, then 422; when Staff A submits with a document, then the PO is `ORDERED` with its number and the active document | `/purchase/po/:slug` | service test |
| AC10 | BR7 | Given a Recommendation-sourced PO in `PENDING_APPROVAL`, when the detail loads, then the progress shows PPIC Signature, Manager SC Signature (Recommendation Approval), and Submit as done with actor and time, PO Approval with document as waiting, and Ordered as pending; a manual PO shows no Recommendation steps | `/purchase/po/:slug` | API test + visual |
| AC11 | BR8 | Given a PO that was `PENDING_APPROVAL` before the release, when Approver B approves it after the release without a document, then 422; with a document, then `ORDERED` | – | service test |
| AC12 | BR8 | Given a PO that was `ORDERED` before the release, when the detail loads, then the document status is "Belum ada" and no blocker shows | `/purchase/po/:slug` | service test |
| AC13 | BR9 | Given Draft PO D1 with line L1 (WO-001, 100 pcs), line L2 (WO-002, 50 pcs), and line L3 (WO-003, 30 pcs), when Staff A returns WO-001 with the reason "Qty berubah", then L1 is removed, L2 and L3 stay with 50 and 30 pcs, and D1 stays a draft | `/purchase/po/:slug` | service test |
| AC14 | BR9 | Given Draft PO D2 with one line (WO-004, 40 pcs), when Staff A returns WO-004, then D2 is deleted and its deletion audit holds the reason | – | service test |
| AC15 | BR9 | Given a PO in `PENDING_APPROVAL`, when Staff A returns one of its WOs, then 409 and nothing changes | – | route test |
| AC16 | BR10 | Given D1 of AC13, when Staff A opens the return of WO-001, then the impact lists WO-001 as "dikembalikan ke PPIC" and WO-002 and WO-003 as "tetap" | `/purchase/po/:slug` | UI test + QA black box |
| AC17 | BR11 | Given the return of AC13, when PPIC opens the unit of WO-001, then the WO shows "Dikembalikan Purchase" with "Qty berubah", the unit history has the event with the reason, and every account with `forecast:rm:submit` has one bell notification | `/forecast/rm` (unit panel) | service test + QA black box |
| AC18 | BR12 | Given an `APPROVED` unit U1 whose WOs have open lines only on Draft POs, when PPIC revises U1, then the revise succeeds | `/forecast/rm` (unit panel) | service test |
| AC19 | BR12 | Given U2 with WO-010 on an `ORDERED` PO with open quantity 20 and WO-011 on a Draft PO, when PPIC revises U2, then the revise succeeds | `/forecast/rm` (unit panel) | service test |
| AC20 | BR13 | Given U2 of AC19 in revision, when PPIC changes WO-010 from 100 to 80, then 409 and WO-010 stays 100; when PPIC changes WO-011 from 100 to 80, then it succeeds | `/forecast/rm` (unit panel) | service test |
| AC20b | BR14 | Given U2 of AC19 in revision, when PPIC opens the unit, then WO-010 shows "Terhubung ke PO" with its PO number and WO-011 shows "Draft PO akan disesuaikan" | `/forecast/rm` (unit panel) | UI test + QA black box |
| AC21 | BR15 | Given U1 in revision and Draft PO D3 with a line of a WO of U1 and a line of unit U4, when Staff A submits D3, then 422 and the line of U1 shows "Menunggu revisi PPIC" (owner PPIC); Staff A can still change the unit price of the U4 line. The draft replace refuses only a new or changed allocation of a WO that is not `APPROVED`: a replace that keeps an allocation unchanged passes (200), and a raised allocation answers 409 `RECOMMENDATION_FLOW_UNIT` | `/purchase/po/:slug` | service test + QA black box |
| AC22 | BR16 | Given WO-001 allocated 100 pcs on draft line L1 (created 2027-01-05) and 50 pcs on draft line L5 (created 2027-01-08, after a PU2 split), approved 150, when Manager SC approves the revision with WO-001 = 120, then L5 goes from 50 to 20 and L1 stays 100 (total 120); with WO-001 = 180 instead, L1 goes from 100 to 130 and L5 stays 50 (total 180) | – | service test |
| AC23 | BR16 | Given WO-002 on draft line L2 with Priority `NON_PRIORITY` and unit price 5,000, when the revision sets WO-002 to `PRIORITY` with the same quantity, then L2 shows `PRIORITY`, the unit price stays 5,000, and no new draft is created | – | service test |
| AC24 | BR16 | Given WO-001 returned by Purchase (AC13, no draft allocation) and revised from 100 to 90, when Manager SC approves, then one new Draft PO line of 90 pcs for WO-001 is created | – | service test |
| AC25 | BR17 | Given WO-002 with 50 pcs on draft L2 and approved 50, when the revised unit is approved twice with the same idempotency key, or two approve requests run in parallel, then WO-002 still has exactly one draft line of 50 pcs | – | integrity test |
| AC26 | BR18 | Given the adjustment of AC22, when Staff A opens the PO history of the draft of L5, then a row shows the change 50 → 20 with the source "Revisi Recommendation", and the PO creator has one bell notification | `/purchase/po/:slug` | service test |
| AC27 | BR19 | Given an `ORDERED` PO at Rev 0, when Staff A applies an ETA change from 2027-02-01 to 2027-02-10 with the reason "Supplier mundur", then the PO is Rev 1, the snapshot of Rev 0 holds ETA 2027-02-01, and the compare view shows ETA 2027-02-01 → 2027-02-10 | `/purchase/po/:slug` | service test + visual |
| AC28 | BR20, BR21 | Given an `ORDERED` PO with line qty 1,000 at 10,000, when Staff A submits a revision to 1,000 at 9,500, then the PO stays Rev 0 with 10,000 and shows "Revisi menunggu persetujuan"; when Approver B approves it with a new document, then the PO is Rev 1 with 9,500 | `/purchase/po/:slug` | service test |
| AC29 | BR21 | Given a waiting revision on PO P1, when Staff A submits a second revision on P1, then 409 and nothing changes | – | route test |
| AC30 | BR21 | Given a waiting revision that lowers line qty from 1,000 to 800, when QC receives 100 pcs before the approval, then the receipt is accepted against Rev 0 | – | service test |
| AC31 | BR22 | Given the revision of AC30 lowering qty to 800 and receipts of 900 pcs before the approve, when Approver B approves it, then 409 and the revision stays waiting | – | service test |
| AC32 | BR23 | Given an `ORDERED` PO with open quantity 300, when Staff A requests a cancel of 300 with the reason "Supplier tidak sanggup", then nothing is cancelled yet; when Approver B approves, then the 300 are cancelled with the existing allocation math, and no signed document is asked | `/purchase/po/:slug` | service test |
| AC33 | BR24 | Given local PO `POL20270110001` with line qty 10,000, received 2,000, and 3,000 in an active shipment, when Staff A enters "Qty ke PO B" 6,000 in the "Ubah PO" drawer, then 422 (at most 5,000 can move); with 5,000 the split request is accepted and waits for approval | `/purchase/po/:slug` | service test |
| AC34 | BR24, BR25, BR26 | Given the accepted split of 5,000 of AC33 and PO A terms 30% DP and 70% at 30 days, when Approver B approves it with both documents, then PO A is `POL20270110001-A` with 5,000 ordered (2,000 received, 3,000 shipped), PO B is `POL20270110001-B` `ORDERED` with 5,000, the same supplier, currency, rate, and price, the terms 30% DP and 70% at 30 days on its own payable, and the moved WO allocations; a search for `POL20270110001` in the PO list finds A and B | `/purchase/po` | service test + QA black box |
| AC35 | BR26 | Given PO A of AC34, when a second split of PO A is approved, then the new PO is `POL20270110001-C` | – | service test |
| AC36 | BR25 | Given an accepted split, when Approver B approves it with the document of PO A only, then 422 and nothing applies | – | service test |
| AC37 | BR27 | Given each action of AC1–AC36 and AC38–AC42, when it succeeds, then one history row and one activity log row exist; when its request is replayed with the same key, then no second row exists | – | service + route tests |
| AC38 | BR28 | Given PO A of a split with a FIXED charge "Ongkos kirim" Rp 500.000, goods value 6.000.000 staying on A and 4.000.000 moving to B, when Staff A chooses "Dibagi", then the approved split gives B 200.000 and A 300.000; with "Pindah ke PO B", B has 500.000 and A has none; with the default, A keeps 500.000 | `/purchase/po/:slug` (Ubah PO drawer) | service test + QA black box |
| AC39 | BR24 | Given the split of AC34, when Staff A chooses "Atur termin PO B" and enters 100% at 45 days, then the approved PO B has one term of 100% at 45 days, and PO A re-plans its unpaid terms for its new payable | `/purchase/po/:slug` (Ubah PO drawer) | service test |
| AC40 | BR21 | Given PO P1 with a waiting price revision from 10.000 to 9.500, when Staff A changes the ETA from 2027-02-01 to 2027-02-10, then the ETA revision applies at once as the next revision; when Approver B then approves the price revision, the PO has the price 9.500 and the ETA 2027-02-10 | `/purchase/po/:slug` | service test |
| AC41 | BR29 | Given the waiting price revision of AC40 requested by Staff A, when Staff A withdraws it with the reason "Salah input", then the PO keeps the price 10.000, the history shows the withdrawal, and the approval worklist no longer lists it | `/purchase/po/:slug` | service test |
| AC42 | BR29 | Given the same waiting revision, when a user without the amend key of the PO category withdraws it, then 403; when the revision is already approved, then 409 | – | route test |
| AC43 | BR21, BR22 | Given PO P1 with a waiting revision that changes the price and the terms to 40% DP and 60% at 30 days, when Staff A first applies an immediate terms change to 50% DP and 50% at 45 days (same payable), and Approver B then approves the waiting revision, then the PO has the new price, the terms 50% and 50% at 45 days (the newer field value wins), and the unpaid terms are re-planned for the new payable with the amend term rule | `/purchase/po/:slug` | service test |

AC14 note: the existing draft delete already stores the audit; the test covers the return path only.

QA scope: report needed: black box AC1–AC43 (with AC20b) and AB1–AB8; white box BR1–BR29.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Self approval | The submitter of a PO or of a revision runs the approve or the revision approval | 403; nothing changes | S14 (separation of duties), BR1 | route test | implemented |
| AB2 | Double submit | The same approve (with its document), return, revision, split, or cancel request sent twice or in parallel | One effect; the second gets the stored first result or 409 | S11 | integrity test | implemented |
| AB3 | Category scope | A holder of `purchase:po:local:approve` approves an import PO, or uploads its document with only the local key | 403 | S05, `purchase-order.shared.ts:140-148` | route test | implemented |
| AB4 | Cross-scope read | A user without a read key of the PO category reads the document list or downloads a document | 403 or 404; no presigned URL | S09, S05 | route test | implemented |
| AB5 | Act-as decision | An approve or a revision approval under act-as | 403 | existing `forbidActAs` | route test | implemented |
| AB6 | Race: revise vs submit | PPIC revises U1 while Staff A submits a draft with a U1 line | Lock order decides: either the submit wins, the revise still succeeds, and the WO of that line is locked (BR13); or the revise wins and the submit answers 422 (BR15) | D12–D14 | held-lock integrity test | implemented |
| AB7 | Race: approval vs receipt | A receipt posts while the approve of a quantity-lowering revision runs | The approval re-checks under the PO lock; quantity never below received (BR22) | D12, BR22 | held-lock integrity test | implemented |
| AB8 | Forged file | A file with a PDF name but another content type, or a path in the file name | 422; the stored key is server-generated | S19 (uploads) | route test | implemented |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | request §11, §12; user 2026-12-29 (bottleneck); Problem and impact |
| C2 | Actors, permissions, scope | Clear | existing keys per category (`permissions.ts:157-190`), `forecast:rm:submit`/`approve`; no new key (default); seed role `kepala-purchasing` |
| C3 | Scope and non-goals | Clear | SCOPES (user 2026-12-27); user rounds 1–4 |
| C4 | Rules and examples | Clear | BR1–BR29 with AC1–AC43; negative: AC2, AC3, AC6, AC7, AC9, AC15, AC20, AC21, AC29, AC31, AC33, AC36, AC42 |
| C5 | Data, lifecycle, delete strategy | Clear | documents: soft replace, old files kept (BR4); returned lines removed, empty draft hard delete with audit (BR9, D11 unchanged); revisions and history append-only (BR19, BR27) |
| C6 | States and transitions | Clear | PO statuses unchanged (BR1, BR2, BR6); revision states BR21, BR23, BR25; recommendation stages unchanged (BR12) |
| C7 | UX flow and list mode | Clear | main paths in BR2, BR6, BR9–BR10, BR19–BR25; approve dialog with upload, split in the "Ubah PO" drawer, one approval worklist with a column "Jenis", "Rev n" on the print (user design round); the screens come in `ui.md`; no new list screen; the PO list keeps its infinite mode (PU1 C7) |
| C8 | Edge, failure, abuse | Clear | BR17, BR22; AB1–AB8 |
| C9 | Integrations and background work | Clear | S3 for the document (existing `lib/s3.ts`); bell notification (existing); no queue; a search by the base number in the PO list finds every PO of a split (BR26); the integration purchase-order API was removed in S4 |
| C10 | Non-functional, privacy, compliance | Clear | 50 MB file limit (term-document precedent); audit rows (BR27); quantity and money invariants (BR17, BR22) |
| C11 | Impact on modules and the contract | Clear | Rule changes of other modules; affected modules list; contract changes in design |
| C12 | Terminology | Clear | user-approved new terms (rounds 1–4): "Dokumen PO TTD CSCO", "PO Revision (Rev n)", "Kembalikan WO ke PPIC", "Split A/B" (the split after Ordered; PU2 keeps "Pisah Draft", D18); design writes them into the module docs, the plan copies them to `docs/product-context.md` (L366, L549) |
| C13 | Completion signal | Clear | AC1–AC43 and AB1–AB8, each a test or a QA black-box case |

## Design choices

Each choice picks the default that the code, the PU1/PU2 precedent, or `docs/DESIGN.md` supports. None changes a BR or AC text.
Screen choices U1–U20 are in [ui.md](ui.md#screen-design-decisions). Status of every choice: `implemented`.

| ID | Choice | Options considered | Decision | Reason | Rule IDs |
|---|---|---|---|---|---|
| D1 | Signed document storage | a file column on `purchase_order_approvals`; reuse `purchase_order_term_documents`; a new table | new table `purchase_order_signed_documents`: one row per approval document, partial unique active row per PO, never deleted, server S3 key | BR4 needs history per approval, revision, and split; the term table is per payment term; one active row is a DB fact (D13) | D11, D13, S14, BR4 |
| D2 | How the file travels | upload first to a staging key, then a JSON approve with the key; base64 in JSON; multipart on the decision endpoint | multipart on the approve, the setting-off submit, and the revision approve (term-document pattern): sniff, hash, replay lookup, S3 put outside the transaction, every check again under the PO lock, `deleteObject` on refusal or replay | BR3 (a refused approve leaves no document) needs one request; a staging key adds an orphan table; base64 adds 33 % and breaks the 50 MB bound | L232, L233, L452, L455, S11, S14 |
| D3 | Idempotency of the decisions | a new table; PU2 `purchase_order_action_requests`; the existing `purchase_order_decision_requests` | the existing decision table with new scopes (`revision_approve`, `revision_return`, `revision_withdraw`, `cancel`); the hash adds the file sha256; the WO return uses the PU2 table | the approve already stores its replay there (`purchase-request-replay.shared.ts`); the WO return is a draft action like PU2 | S11, L452, L469 |
| D4 | Revision model | write the amend at once and keep a diff only; a shadow PO copy; a revision table with the request and snapshots | `purchase_order_revisions` (`AMEND`, `SPLIT`, `CANCEL_REMAINDER`; `PENDING`, `APPLIED`, `RETURNED`, `WITHDRAWN`), one `PENDING` per PO by a partial unique, `revision_no` on apply, snapshots at apply, the stored request (with the `before` value of each field) re-run at the approve; a field that a later immediate revision changed keeps the newer value | BR21 keeps the PO running on its current data, so the change cannot be written early; a shadow PO would duplicate lines and allocations; a re-run gives BR22 for free; the `before` values make AC40 (newer ETA kept) a plain compare | D12, D13, S10, S17, BR19–BR23, BR29 |
| D5 | Who classifies a revision | a client flag; a server compare against the stored PO | the server compares the request with the stored PO under the lock and picks immediate or pending (BR20 field list); 409 `PO_REVISION_PENDING` only for a second result that would wait; an immediate result applies also while one waits (BR21, AC29, AC40) | a client flag could skip the approval | S10 |
| D6 | Split numbering | a new series number for PO B; a suffix on the base number | `split_base_number` + `split_suffix` columns, unique per family; the next letter under the family locks; the series guard trigger exempts the same family; a split PO refuses a renumber | BR26 (no new series number); the existing guard would refuse `<base>-B`; a stored base survives a rename to `-A` | D13, D14, BR26 |
| D7 | Return-WO endpoint | `DELETE` lines of the draft; a PATCH of the draft; a POST action with a preview | `POST /:slug/work-order-returns` and `…/preview`, `:delete` key, PU2 locks and key table; an emptied draft goes through `removeDraftInTransaction` mode `RETURN` | a WO set is not a line; the preview serves BR10; the delete key matches the effect (a draft or lines leave) | S05, S11, D11, BR9–BR11 |
| D8 | Recommendation changes | refuse the revise while drafts exist (today); allow the revise and lock linked WOs | revise keeps its locks but drops the refusal; WO writers check BR13 under the WO lock; the floor reads non-draft allocations; the submit gate adds `RECOMMENDATION_IN_REVISION`; the approve adjusts drafts in its own transaction with a new PO lock step 4; a non-exact conversion skips the unit | BR12–BR17; the global lock order already reserves step 4 for POs; a skip keeps the other units of a bulk approve | D12, D14, L233, BR12–BR18 |
| D9 | Approval worklist union | a second inbox for revisions; a union view; one query on `purchase_orders` | one query: `PENDING_APPROVAL`, or Ordered with a `PENDING` revision; `approval_kind` per row; `kind` filter; paged | user design round (one worklist with "Jenis"); one sort and one page size | D10, D09 |
| D10 | Approval progress source | a stored stage table; a read of existing rows | computed per request from `DRAFT_GENERATED`, the MAKER and APPROVER sign-off rows of each allocation, `purchase_approvals`, the active document, and `ordered_at` | every step already has a record; a stored copy would drift. The two signature steps carry `group` `RECOMMENDATION_APPROVAL` (BR7: together the Recommendation Approval) | D09, BR7 |
| D11 | BR8 migration | backfill a placeholder document; refuse old `PENDING_APPROVAL` POs; no backfill | no backfill: an `ORDERED` PO shows "Belum ada"; a `PENDING_APPROVAL` PO follows the new approve; the release note names the count | BR8 wording; a placeholder would fake an audit record | D11, H06, BR8 |
| D12 | Notifications without a PO | a placeholder PO id; a second notification table; a nullable `po_id` with a unit event source | `po_id` nullable for the two new types, new source column `unit_event_id`, widened source CHECK; `RECOMMENDATION_WO_RETURNED` reads with `forecast:rm:submit` | the draft may be deleted (Restrict FK); PPIC holds no PO read key (notification BR32) | D13, S05, BR11, BR18 |
| D13 | Body limit of the approve routes | one limit for all routes; a limit per route | 50 MB + 1 MB on the PO approve and the submit (413 `FILE_TOO_LARGE` above, AC4); 2 × 50 MB + 1 MB on the revision approve (a split carries two files), where the service answers the same 413 for one file above 50 MB | AC4 and the term-document precedent fix 413; one code for an oversized file on every route | S14, AC4 |
| D15 | Withdraw endpoint | `DELETE` of the revision; a status PATCH; a POST action | `POST /:slug/revisions/:revision_slug/withdraw` (`reason`, `idempotency_key`), the request key of the type (`:amend` or `:order`) in the PO category, status `WITHDRAWN`, `REVISION_WITHDRAWN` history row, activity log | the revision row is history and never deleted (D11); a named action carries its own key and reason like approve and return | S05, S11, D11, BR29 |
| D16 | Split charges and PO B terms | fixed rules; a choice per charge and for the terms | split request fields `split_charges[]` (`KEEP_ON_A` default, `MOVE_TO_B`, `DIVIDE`) and `terms_b` (`COPY_PATTERN` default, `MANUAL` rows of the amend term editor); stored in the revision request and checked again at the approve | user design round 2 (D9); no new page (D6); the stored choice keeps the compare view and the re-run equal | S10, BR24, BR28 |
| D17 | Revise-refusal blocker causes after BR12 | keep them as information; drop them | the blockers helper stops emitting `DRAFT_PO_OPEN`, `PO_PENDING_APPROVAL`, `PO_OPEN_QTY` for an `APPROVED` unit; the enum values stay (additive contract, H06); the WO labels of BR14 carry the link information |
| D18 | Name of the split after Ordered | "Split" as in the request; a name apart from the PU2 draft split | UI text "Split A/B" everywhere (worklist "Jenis", banner, toasts, family line). PU2 owns "Pisah Draft", `POST /:slug/split`, the page `/purchase/po/$slug/split`, and the history type `DRAFT_SPLIT`; PU3 uses `PATCH /:slug/amend` with `split_lines`, revision type `SPLIT`, history types `SPLIT_APPLIED` and `SPLIT_CREATED`, and no new route or page, so no API name clashes |
| D19 | Quantity held by shipments in the movable quantity (BR24) | subtract coverage and every shipment; subtract the larger of the two; subtract coverage plus the shipments that coverage does not hold yet | blocked = `supplier_received` + `legacy_missing` + `active_incoming` + `uncounted_received` + Σ shipment item quantity of the line over the shipments without a QC incoming row; movable = `ordered − cancelled − blocked`. The shipment form creates the QC incoming (shipment-arrival BR), and `active_incoming` already holds it, so a shipment with an incoming is counted once. A planned shipment (no `shipped_on`) or an old shipment without an incoming still holds its quantity. AC33 gives 5,000 both when the 3,000 shipment has its incoming and when it has none ([flow.md → Split](flow.md#split)) |
| D14 | Build tracks | one BE and one FE track; three BE and three FE tracks after the contract lock | contract → be-approval-doc, be-revision, be-return-revise → fe-approval-doc (owner of `FileDropzone` and `po-detail*`), fe-revision, fe-return-revise → qa ([flow.md → Build tracks](flow.md#build-tracks-proposal)) | three independent rule groups; one owner per shared file | L677, flow §6 |

## SOP decisions

| Rule | Decision |
|---|---|
| D11 (delete strategy) | Documents and revisions are never deleted; a refused upload deletes its S3 object; an emptied draft keeps the hard delete with audit |
| S05 (scope) | the category key of the PO for every read and write; 404 for a PO outside the read categories; `forecast:rm:submit` for the WO-return notification |
| S14 (separation of duties) | the submitter and the creator cannot approve a PO; the requester and the PO creator cannot approve or return a revision; a withdraw is not a decision, so the requester may withdraw |
| S10 (server-computed fields) | revision type, outcome, `revision_no`, split letter, movable quantity, divided charge amounts, copied terms, MIME type, size, hash, and S3 key are server values |
| S11 (idempotency) | every write carries a key; replay before every state check, outside and inside the lock |
| S19 (uploads) | content sniff (PDF, JPEG, PNG), 50 MB per file, server key, sanitized display name, presigned `inline` GET |
| J02 (job or direct call) | direct synchronous calls; no queue |
| D10 (list mode) | the approval worklist stays paged (take 25); no new list screen |
| D12, D14 (concurrency) | `expected_version` where the user edits; the global lock order with the new step 4 in the Recommendation approve |
| D13 (DB invariants) | partial uniques for the active document and the pending revision; unique split letter; WO sums by service checks under the WO locks (PU2 exception) |
| H06 (contract) | approve multipart, cancel key, and new enums are breaking: deploy the API and the web together |

## Clarifications

### Session 2026-12-29 (round 1, answered)

- Q1 (P01, P02) Approval flow and position of the signed CSCO document → A: option 1 — Submit → Review Transaksi by the
  Approver PO (PO number issued, data locked, stage "Menunggu Dokumen CSCO") → Staff Purchase prints, the CSCO signs, Staff
  uploads → Final Approval by the Approver PO → Ordered. (BR1–BR4)
- Q2 (P06) Cancel when one Draft PO holds several WOs → A: option 1 — return per WO; only that WO leaves the draft, reason
  required; the other WOs stay; an empty draft is deleted with its audit; PPIC gets a notification. (BR9–BR11)
- Q3 Revise while other WOs have Draft POs → A (free text): "kalau sudah PO open/ordered ya tetap tidak bisa diedit dong WO-nya,
  kan sudah sampai tahap approver juga, bisanya di-cancel dan mengajukan ulang". Reading: a WO on a submitted or Ordered PO stays
  locked; the path is a return to Revisi or a cancel, then a new submit. (BR13)
- Q4 (P07) Which revisions after Ordered need a new approval → A: option 1 — a full version, the reason, and a compare view for
  every revision; a change of price, quantity, currency, or total needs the Approver PO and a new signed document; the PO runs on
  the old version until the approval; ETA, notes, and payment terms without a value change apply at once. User reason: by
  standard these changes are blocked; a revision exists for an input mistake of Purchase, so it needs an approval. (BR19–BR22)

### Session 2026-12-29 (round 2, answered)

- Q5 Can PPIC revise the unit only for the released WO-001 while WO-002 and WO-003 keep their drafts → A (free text): while the
  PO is still a draft, PPIC should still be able to edit the data, with an approval; the automatic grouping into Draft POs after
  the Manager SC approval makes the edit a bottleneck; find a solution that keeps the business standard and is easy for the end
  user. → round 3 Q1.
- Q6 (P05) Split after Ordered → A (free text): a split turns PO 1 into two POs; the PO number stays the same, and the result is
  PO A and PO B. → round 3 Q2, Q3.
- Q7 Correction of a PO in "Menunggu Dokumen CSCO" → A: option 1 — back to Revisi with a reason (Approver PO or Staff Purchase);
  the number stays; the old document is void; Review and upload again. (BR5)
- Q8 POs in `PENDING_APPROVAL` at the release → A: option 1 — they follow the new flow; Ordered POs need no signed document.
  (BR8)

### Session 2026-12-29 (round 3, answered)

- Q9 Revision of a WO on a Draft PO → A: option 1 — the draft follows the approved revision: PPIC revises the unit while its
  WOs are on Draft POs; WOs on submitted or Ordered POs stay locked; while the revision waits for the signatures and the Manager
  SC approval, the draft lines get the blocker "Menunggu revisi PPIC" and the draft cannot be submitted; after the approval a
  lower quantity cuts the allocation (line removed at 0), a higher quantity raises the allocation of the same line, a Priority
  change updates the line; Purchase prices and supplier stay; Purchase gets a notification and a history row. Source: Oracle
  requester change order (25D). (BR12, BR15, BR16, BR18)
- Q10 What a split after Ordered moves, and its approval → A: option 1 — only quantity that is not received and not in an active
  shipment; PO A keeps shipments, receipts, and payments; PO B has its own payment terms; WO allocations follow the moved quantity;
  the split is a PO Revision with the Approver PO approval and a new signed document for A and B. (BR24, BR25)
- Q11 Number of PO A and PO B → A: option 1 — both get a suffix: the original becomes `<number>-A`, the new PO `<number>-B`; a
  later split gives `-C`; no new number of the series. (BR26)

### Session 2026-12-29 (round 4, answered)

- Q12 Approval setting off → A: option 1 — the signed document stays required; off skips only Review and Final Approval: the
  submit issues the number and the stage "Menunggu Dokumen CSCO", and the upload makes the PO Ordered. (BR6)
- Q13 Cancel of the open quantity after Ordered → A: option 1 — it needs the Approver PO approval like a revision; reason
  required; the PO runs until the approval; no new signed document. (BR23)

### Session 2026-12-29 (design round 1, reopened discovery)

- D1 Where a PO waiting for the document shows → A (free text): one with the approval; the signed document is uploaded together
  with the approve. → D5.
- D2 Where the approvals of revisions, splits, and cancels show → A: option 1 — one approval worklist with a column "Jenis"
  (PO Baru, Revisi, Split, Cancel Sisa) and a type filter.
- D3 Form of the split after Ordered → A (free text): no new page; a split duplicates one PO into two for any reason of Purchase,
  so no new form or page. → D6.
- D4 "Rev n" on the print → A: option 1 — yes, next to the PO number; Rev 0 is not shown.
- D5 Which flow "upload together with the approve" means → A (free text): the approve keeps its two choices, approve or correction;
  the approve confirmation dialog gets the document upload; without a document the button is disabled and the approve cannot
  run. Supersedes Q1, Q7, and the Review step of Q12. (BR1–BR3, BR6)
- D6 How Purchase sets the quantity for PO B → A: option 1 — in the existing "Ubah PO" drawer: a column "Qty ke PO B" per line
  and the reason; PO B copies the term pattern of PO A. (BR24)
- D7 When the PO number is created, with one approve step → A: option 2 — at the approve, as today; the CSCO signs a print without
  the number. (BR5)
- Q1, Q7, and Q12 above stay as the record of the earlier answers; D5 and D7 replace them where they differ.

### Session 2026-12-29 (design round 2, reopened discovery)

- D8 Immediate revision (ETA, notes, terms without a payable change) while a value revision waits → A: option 1 — allowed; the
  waiting revision runs on the current data at its approve. (BR21, AC40)
- D9 FIXED charges at a split → A (free text): give Purchase the choice for the charges, and for the terms too. (BR28, BR24,
  AC38, AC39)
- D10 Withdraw of a waiting revision by its requester → A: option 1 — allowed with a reason; the PO stays unchanged. (BR29)

### Defaults (no question; existing rules answer them)

- No new permission key: the approve with its document uses the approve key; the setting-off submit uses the order and publish keys; the return uses the draft
  delete key; the revision and the split use the `amend` key; the cancel request uses the `order` key (existing routes).
- File types and size of the signed document: PDF, JPG, PNG, 50 MB (term-document precedent).
- One waiting revision per PO (D12: one open change per record).
- The allocation cut order of the draft adjustment and of the split: newest first, as the amend (`amend.utils.ts:172-215`).
- PPIC notification recipients: holders of `forecast:rm:submit` (the PPIC submit key, `permissions.ts:92`).

- Bulk submit with the approval setting off: each draft without a document fails with its own result row (`SIGNED_DOCUMENT_REQUIRED`); a document is attached one PO at a time (BR6, design D1).
- The requester of a revision and the creator of the PO cannot approve that revision (extends the existing self-approval rule, `approval.service.ts:431-437`; AB1).
- The number of a PO from a split cannot change through a revision (`PO_SPLIT_NUMBER_LOCKED`), so the A/B family stays one base number (BR26).

### Assumptions

- ASSUMPTION-A1: the blocker "Menunggu revisi PPIC" covers the draft lines of every WO of the unit in revision, not only the WOs
  that PPIC changes. Reason: a revise resets every approved WO of the unit (recommendation BR16), and the changed WOs are known
  only at the approval. Purchase can split the draft (PU2) to submit the lines of other units earlier. WOs locked by BR13 have no draft line, so the
  blocker never stops a submitted PO.
- ASSUMPTION-A2: a change of the PO date or the PO number after Ordered is in the approval group of BR20, because the signed
  document shows both.

## Dependencies on other slices

- PU2 (Draft PO flexibility) merges into `staging` before the PU3 build: same files (`po.service.ts`, allocations,
  `deleted-draft.service.ts`). PU3 discovery, design, and plan run now; the contract lock waits for the PU2 merge.
- PU2 drops the partial unique key `(work_order_id, recommendation_sign_off_id)`; BR17 relies on the service checks under the
  unit lock and on its integrity test.
- PU4 (tracking): the PO ETA changes only through an applied revision (tracking-simplify BR20, BR21).
- PU5 (payment): a split and a revision re-plan unpaid terms with the existing amend term rule.

## Ready

Ready: 2026-12-29, user (Mikael, SA) — the Definition of Ready holds (`feature-discovery` step 7). ASSUMPTION-A1 and
ASSUMPTION-A2 accepted at the Ready stop. Reopened by the design round 1 (D5–D7: BR1–BR8, BR21, BR24, BR25 and their
examples); Ready again: 2026-12-29, user.

SA hand-off (2026-12-29, Mikael as SA, executor claude:opus-5-5 orchestrator session): part A of the `feature-design` self-review
passed (every user answer in the docs; no invented rule; each AC testable; every screen has its flow entry and Elements table;
Screen design decisions table before the Elements; no empty permission cell). DESIGN review APPROVED r4 at `90c495cff3`
(`docs/reviews/2026-12-29-purchase-transaction-control-design-r1.md` … `-r4.md`). Open questions for ARC: none. The same
holder holds ARC; the boundary continues to the ARC scope, as the user asked this session to run the slice end to end
(2026-12-29). Next: ARC (plan).

## Open questions

- None blocking. The two assumptions are shown at the Ready stop.

## Release note (PU3)

Status: `implemented`. Read this before the release to `main`.

Deploy:
1. Deploy the API and the web together (H06). The approve is multipart, the cancel carries a key, and the new enums are
   breaking for an old client ([api.md → Contract compatibility](api.md)).
2. Check that the 17 QC migration names are on production before this release (L657).
3. Run `prisma migrate deploy` only. The production database is never reset.

Behavior changes the user sees:
- A PO in `PENDING_APPROVAL` at the release follows the new approve and needs a signed document (BR8). A PO that is already
  `ORDERED` or later shows "Belum ada" and no blocker.
- PU2 D11 holds: a Draft PO split copies the FIXED charges. This slice reads that copy.
- A cancel of the open quantity is a request until the Approver PO approves it (BR23).

BR8 list for the Approver PO: list every PO in `PENDING_APPROVAL` per organization before the release. The Approver PO
approves each one with its signed document after the release (AC11). The counts come from the rehearsal below.

S3 prefix check: before the release, confirm that the signed document prefix of the PO (the `lib/s3.ts` key family used by
`purchase_order_signed_documents`) is writable and readable with the production S3 credentials. A presigned `inline` GET of
one test object must answer 200.

### Rehearsal (T80)

Run on fresh production dumps of 2026-12-29 (production at `268bfcd03`, PG 18.6; production unchanged), all three organizations.

- R1 migration names: 197 applied in each organization. 17 production names are the L657 QC renames (content identical,
  checksum equal). Before `migrate deploy`, the release owner renames those 17 `_prisma_migrations` rows to the new folder
  names (old `20261216074707` … `20261221152205` → new `20261221090000` … `20261222090400`, same suffix). 4 migrations differ
  in checksum after back-merge edits (`20261211150000_po_payment_guard`, `20261211190000_tracking_days`,
  `20261211190100_notifications`, `20261222230000_qc_internal_sj`); `migrate deploy` does not re-check applied migrations.
- R2 restore: exit 0.
- R3 BR8: 0 `PENDING_APPROVAL` POs in all three organizations. No PO needs a document at the release.
- R4 legacy suffix: mandalika has `POL20260930005-A` (`RECEIVED`) and `POL20260930005-B` (`PARTIALLY_RECEIVED`) with one base.
  User decision 2026-12-29: accepted. A split of `POL20260930005-B` gives `POL20260930005-B-A` and `POL20260930005-B-B`
  (unique, no registry conflict). Flamboyan and performance: none.
- R5: `notifications` with `po_id` null: 0.
- R6: `migrate deploy` exit 0; status up to date.
- R7: row counts equal before and after. Mandalika 169 POs / 440 changes / 184 numbers; performance 87 / 34 / 84; flamboyan 0.
  `recommendation_unit_events` is created by a staging migration.
- R8: series guard on real numbers: a same-family `<number>-B` is accepted; the same series value for another PO is refused;
  the rollback left no row.
- R9: Recommendation approve of 200 units with draft adjustments: 893–1005 ms (timeout 60 s,
  `recommendation-approval.service.ts:328`). Split approve of a 100-line PO: 58–89 ms (Prisma default 5 s,
  `revision.service.ts:226`).
