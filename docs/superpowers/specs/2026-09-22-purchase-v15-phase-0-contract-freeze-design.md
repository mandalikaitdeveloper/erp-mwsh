# Purchase V1.5 Phase 0 — Contract Freeze & Impact Analysis

**Date:** 22 September 2026  
**Status:** Design approved in conversation; pending written-spec review  
**Tracking:** [Trello — Purchase V1.5 Phase 0](https://trello.com/c/hIueWbWS/40-purchase-v15phase-0-contract-freeze-impact-analysis)  
**Reference:** `docs/App/purchase/Purchase_Module_V1.5_Adjustment_Plan.md`

## 1. Purpose and scope

Phase 0 freezes the Purchase V1.5 business and integration contract before
runtime implementation begins. It produces one inspectable contract document
covering lifecycle, permissions, audit behavior, API/schema impact, migration
strategy, and the business-invariant test matrix.

Phase 0 does not implement runtime behavior. It does not modify the Prisma
schema, shared schemas, permission registry, API handlers, frontend behavior,
or seed data. Those changes belong to the implementation phases after this
contract is approved.

The environment is not production. During implementation, Purchase
transactional data may be reset. Supplier, raw material, warehouse, and other
master data remain in place.

## 2. Frozen lifecycle contract

The target lifecycle is:

```text
DRAFT
  |
  | submit
  v
PENDING_APPROVAL
  | \
  |  \ request correction
  |   v
  |  DRAFT
  |
  | approve
  v
ORDERED
  |
  v
PARTIALLY_RECEIVED / RECEIVED / CANCELLED
```

### 2.1 State rules

- `PENDING_APPROVAL` is a persisted Purchase Order status, not a derived view
  of approval history.
- A PO is read-only while `PENDING_APPROVAL`.
- Staff Purchase uses `submit` to move a Draft to `PENDING_APPROVAL`.
- Kepala Purchasing uses `approve` to move `PENDING_APPROVAL` to `ORDERED`.
- Kepala Purchasing uses `request correction` to return
  `PENDING_APPROVAL` to `DRAFT`.
- `ORDERED` means the PO has received final internal approval and is an ERP
  purchasing commitment. It does not represent supplier acknowledgement.
- Existing post-order rules for receipt, reversal, amendment, payment, and
  cancellation remain subject to the V1.5 impact review and must not create
  invalid transitions.

### 2.2 PO identity and numbering

- `po_number` is nullable while the PO is `DRAFT`.
- A number is issued atomically when `DRAFT → PENDING_APPROVAL` succeeds.
- The same `po_number` is retained through correction, resubmission, approval,
  receipt, and later lifecycle states.
- A correction never creates a second PO.
- The PO version remains the concurrency boundary for submit, correction,
  resubmit, approval, receipt, reversal, payment, and other guarded mutations.

### 2.3 Approval attempts and correction

Each successful submit creates a new immutable approval attempt with:

- PO reference;
- `submission_no`;
- submitted PO `version`;
- submitter;
- submission timestamp;
- decision and decision metadata.

An approval attempt may be `PENDING`, `APPROVED`, or
`CORRECTION_REQUESTED`. A correction request requires a reason and may include
an advisory structured suggestion. Initial correction scopes are:

```text
PO_HEADER
PO_ITEM
PAYMENT_TERM
CHARGE
```

When a Staff Purchase user resubmits the PO, all correction records still in
`OPEN` state for the corrected attempt become `ADDRESSED` automatically.
`ADDRESSED` only means that the PO was resubmitted; it does not mean the staff
followed the suggested value or that the next approval is guaranteed.

The same PO may receive additional correction requests on later submissions.
Approval history and correction history are append-only and cannot be edited or
deleted through the operational workflow.

## 3. Permission and authorization contract

Purchase approval is category-specific. The permission registry will add:

| Purchase category | Approval permission |
| --- | --- |
| Fragrance | `purchase.fragranceApprove` |
| Import | `purchase.importApprove` |
| Local | `purchase.localApprove` |

Responsibilities are:

| Action | Responsibility |
| --- | --- |
| `write` | Create/edit Draft, select warehouse, edit financial fields, add manual quantity/reason |
| `order` | Submit Draft; existing amend/cancel capabilities remain subject to state rules |
| `approve` | Approve or request correction for the matching category |
| `receive` | Post receipts |
| `reverse` | Reverse receipt lines |
| `pay` | Pay or unpay payment terms |
| `delete` | Delete Draft according to the existing draft-delete contract |

The backend is authoritative for permission and state enforcement. Frontend
gating controls action visibility only.

Separation of duties is mandatory: the user who created or submitted a PO may
not approve that same PO, even if that user has the matching category-specific
`approve` permission.

## 4. Audit and history contract

Approval has two complementary records:

1. `PurchaseApproval` and `PurchaseApprovalCorrection` provide immutable,
   structured domain audit data.
2. Purchase timeline/activity history provides a user-visible operational
   history.

At minimum, both relevant audit surfaces must represent:

- submit and PO number issuance;
- correction requested, including reason and optional suggestions;
- resubmit;
- correction records becoming addressed;
- final approval;
- actor and event timestamp;
- PO version and approval submission number where applicable.

Activity history does not replace permission enforcement, business validation,
or structured approval records.

## 5. API and shared-contract impact

The old direct-publish flow is replaced rather than compatibility-wrapped.
Conceptual endpoint operations are:

- `POST /purchase/po/:slug/submit` — `DRAFT → PENDING_APPROVAL`, including
  atomic PO number issuance;
- `POST /purchase/po/:slug/approve` — `PENDING_APPROVAL → ORDERED`;
- `POST /purchase/po/:slug/request-correction` —
  `PENDING_APPROVAL → DRAFT`;
- the same submit operation handles resubmission after correction.

The existing `order/publish` endpoint is removed from the target contract. The
frontend and backend are migrated together; backward compatibility with the old
endpoint is not required.

Expected shared/database contract impact:

- add `PENDING_APPROVAL` to the Purchase Order status contract;
- add one `destination_warehouse_id` to each PO;
- add `manual_reason` when manual quantity is used;
- add approval-attempt and correction entities/contracts;
- add category-specific approval permissions;
- keep `po_number` nullable until submit and issue it at submit;
- remove client authority over receipt warehouse selection; receipt derives the
  warehouse from the PO;
- normalize optimistic-concurrency failures to
  `STALE_PURCHASE_ORDER_VERSION`;
- preserve server-authoritative monetary calculation, idempotency, document
  sequencing, and deterministic lock ordering.

## 6. Destination warehouse contract

- Draft users can select or replace the single destination warehouse.
- Submit is rejected when no valid raw-material warehouse is selected.
- The warehouse is read-only in `PENDING_APPROVAL`.
- The warehouse is immutable after `ORDERED`.
- Receipt requests do not accept an authoritative warehouse from the client;
  the service reads `destination_warehouse_id` from the PO.

## 7. Manual-order contract

Manual quantity remains supported alongside Work Order allocations:

```text
ordered_qty = manual_qty + sum(work_order_allocations)
```

If `manual_qty > 0`, `manual_reason` is mandatory. Manual orders and mixed
orders use the same approval flow as Work Order-derived orders. Candidate
workspace data remains limited to approved Work Orders.

## 8. Migration and seeder strategy

The current environment has no production deployment. Implementation may reset
all Purchase transactional data, including:

- Purchase Orders;
- receipts and receipt reversals;
- payment transaction state/history;
- approval attempts and corrections;
- Purchase timeline/activity records tied to those transactions.

Master data is retained, including suppliers, raw materials, warehouses, and
other shared references. Seeder updates must create valid V1.5 permissions,
roles, statuses, and representative Purchase fixtures without relying on the
removed direct-publish flow.

No data reset is performed as part of writing or approving this Phase 0 spec.

## 9. Business-invariant test matrix

The implementation plan must turn these rows into focused unit and integration
tests:

| Area | Required invariant/scenario |
| --- | --- |
| Lifecycle | Valid transitions succeed; invalid transitions fail |
| Numbering | Number is issued once at submit and remains stable |
| Approval | Only matching category approval permission can decide |
| Separation of duties | Creator/submitter cannot approve the same PO |
| Correction | Reason is mandatory; correction returns PO to Draft |
| Resubmit | Open corrections become addressed automatically |
| History | Approval/correction history is immutable and timeline events exist |
| Warehouse | Required before submit, locked during pending approval, immutable after order |
| Receipt | Warehouse is derived from PO, not trusted from client |
| Manual order | Manual quantity requires reason; total formula remains correct |
| Concurrency | Stale version returns normalized error; concurrent decisions are safe |
| Idempotency | Receipt and reversal replay behavior remains safe |
| Reset/seeder | Seeded data satisfies the new contract and permissions |

## 10. Phase 0 exit criteria

Phase 0 is complete when:

- lifecycle and transitions are unambiguous;
- permission responsibilities and category-specific approval keys are fixed;
- API and shared/database impact is inventoried;
- error and concurrency contract is fixed;
- frontend migration boundary is explicit;
- migration/reset and seeder strategy is fixed;
- the business-invariant test matrix is complete;
- no unresolved design blocker remains for Phase 1.

Phase 0 does not claim that any V1.5 runtime behavior is implemented.

