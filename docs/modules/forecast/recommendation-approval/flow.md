# Forecast — Recommendation approval — Flow

Rules: [README.md](README.md). Screens: [ui.md](ui.md). Endpoints: [api.md](api.md). Tables: [data.md](data.md).
The old flow: [wo-signature flow.md](../wo-signature/flow.md). A unit of the old flow keeps it (BR20).

## Stage computation

The stage is computed on every read. It is never stored (the reason is in [data.md](data.md)). Which flow a unit uses
comes first: a row in `recommendation_legacy_units` means `flow = LEGACY`, and the old stage code answers.
For a unit of the new flow, the first matching row of this table wins:

| # | Condition on the rows of the unit | Stage |
|---|---|---|
| 1 | An active APPROVER row with `is_empty_confirmation`, and the unit has no WO with quantity above 0 | CONFIRMED_EMPTY |
| 2 | An active APPROVER row without `is_empty_confirmation`, and an active MAKER row | APPROVED |
| 3 | An active MAKER row and no active APPROVER row | WAITING_APPROVAL |
| 4 | No active row, and the latest ended MAKER row has `end_reason` `REJECTED` or `REVISED` (order by `ended_at desc, id`) | REVISION_REQUIRED |
| 5 | Otherwise | DRAFT |

Row 1 has a read-time guard: an empty confirmation on a unit that has a WO above 0 reads as DRAFT, even if a writer
missed ending the row (BR14b). The sign-off rows are never deleted, and the only update is the end of a row, so the
"latest ended MAKER row" of row 4 never changes by a later write (L368).
The `fingerprint` is the SHA-256 of the unit content ([data.md](data.md#fingerprint)). It does not choose the stage. It
guards the actions: a WAITING_APPROVAL unit whose fingerprint differs from the active MAKER row cannot be approved.

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> WAITING_APPROVAL: PPIC submit
    DRAFT --> CONFIRMED_EMPTY: Manager SC confirms empty
    WAITING_APPROVAL --> APPROVED: Manager SC approve
    WAITING_APPROVAL --> REVISION_REQUIRED: Manager SC reject
    APPROVED --> REVISION_REQUIRED: PPIC revise
    REVISION_REQUIRED --> WAITING_APPROVAL: PPIC submit
    REVISION_REQUIRED --> CONFIRMED_EMPTY: Manager SC confirms empty
    CONFIRMED_EMPTY --> DRAFT: a WO above 0 appears
```

## Transitions

Each action locks the unit first ([Lock order](#lock-order)), then reads the stage, then writes. The stage check
and the write share one transaction (D12, D14).

| Action | Needs stage | Writes | Result |
|---|---|---|---|
| Submit (BR5, BR6) | DRAFT or REVISION_REQUIRED, and a WO above 0 | An active MAKER row: signer, signature snapshot, fingerprint | WAITING_APPROVAL |
| Approve (BR7–BR12) | WAITING_APPROVAL, fingerprint equal | An active APPROVER row (maker fingerprint), WO approval, Draft POs, allocations | APPROVED |
| Approve with `include_empty` (BR8, BR14) | DRAFT or REVISION_REQUIRED, no WO above 0 (an empty unit) | Same as confirm empty | CONFIRMED_EMPTY |
| Reject (BR13) | WAITING_APPROVAL, fingerprint equal | Ends the MAKER row: `REJECTED`, `end_note` | REVISION_REQUIRED |
| Revise (BR15, BR16) | APPROVED, no open quantity ([BR15 check](#revise-and-the-open-quantity-check)) | Ends the MAKER row and the APPROVER row: `REVISED` | REVISION_REQUIRED |
| Confirm empty (BR14) | DRAFT or REVISION_REQUIRED, no WO above 0 | An active APPROVER row with `is_empty_confirmation` and the empty fingerprint | CONFIRMED_EMPTY |
| WO write with quantity above 0 in a CONFIRMED_EMPTY unit (BR14b) | CONFIRMED_EMPTY | Ends the APPROVER row: `EMPTY_ENDED`, in the transaction of the WO write | DRAFT |
| WO or Priority write (BR3) | DRAFT, REVISION_REQUIRED, or CONFIRMED_EMPTY | The WO row, a change row | no stage change |

Rules that apply to every row:

- Submit, revise, reject, confirm empty, and approve are `forbidActAs` (BR19). One account may hold both keys and
  sign both levels. The user decided this (Q11). RBAC is the only control. See [SOP decisions](#sop-decisions).
- A WO writer of any source (General, Prodev, Discontinue) uses the writer gate of the unit.
  `WRITER_GATE` in `recommendation-gate.shared.ts` is extended: a unit of the new flow admits DRAFT,
  REVISION_REQUIRED, and CONFIRMED_EMPTY and refuses the other two stages with 409 `RECOMMENDATION_LOCKED`.
  A unit of the old flow keeps the old gate.
- `ALLOCATION_GATE` of the old flow no longer lets Purchase allocate a WO of a new-flow unit. See
  [Old endpoints](#old-endpoints-on-a-new-flow-unit).
- Every successful write writes the activity log in the controller (S02, BR25). A bulk action writes one log row per unit.
  The reject row carries the reason. The approve row carries the Draft PO slugs.

## Lock order

The global order is: `SUPPLIER_CATEGORY` domain lock (first statement) → unit advisory locks (namespace
`recommendation_unit`, ascending key, `lockUnits`) → the D14 order: PO rows, then RM and item rows, then the warehouse
and FG rows, then the period row `FOR SHARE`, then WO rows by ascending id. This is the order of `createDraft`
(`po.service.ts:1413`): `takeSharedDomainLock(SUPPLIER_CATEGORY)` → `lockUnitsOfWorkOrderIds` → `lockDraftResources` →
`lockWorkOrders` → `assertAllocationStage`. The new code never reverses it.

| Action | Domain lock | Unit locks | Row locks | Check that the lock protects (L233) |
|---|---|---|---|---|
| Submit | `SUPPLIER_CATEGORY` shared | EXCLUSIVE, one unit | WO rows of the unit | The stage, the fingerprint, and the preferred suppliers (BR5) |
| Approve | `SUPPLIER_CATEGORY` shared | EXCLUSIVE, ascending, every unit of the request | Item rows, the period rows `FOR SHARE`, WO rows by id | The stage, the fingerprint, the period (`RM_PERIOD_FINALIZED`), the preferred suppliers, the reserved quantity that sets each line |
| Reject and confirm empty | none | EXCLUSIVE, ascending | WO rows (confirm empty) | The stage and the WO count |
| Revise | none | EXCLUSIVE, one unit | WO rows of the unit | The open quantity of every allocation (BR15). No writer can add a quantity to an APPROVED unit, so the check cannot grow stale under the lock |
| Priority and WO writers | per the existing writers | SHARED (existing) | WO rows by id | The writer gate stage |
| Draft PO create, replace, delete | `SUPPLIER_CATEGORY` shared (existing) | SHARED, through `lockUnitsOfWorkOrderIds` | PO, items, WO rows (existing) | The allocation gate, and the link carry-over of a replace <!-- verify: replace and delete take the unit lock today. The plan task adds it if they do not --> |
| Preview | none | none | none | It is a read. The approve checks again under its locks. A preview never promises a result |

An approve that holds many units takes every unit lock in one ascending pass (D14). The request size is at most 200
units, so the lock count is bounded. The preview and the unit panel read without locks.

## Approve algorithm

Approve and preview run the same classification code. The preview stops before the writes. The approve classifies
after the locks and then writes only the units that can be written, in one transaction.

1. **Lock** as above. Read every unit of the request: flow, stage, fingerprint, WOs, and the active rows.
2. **Classify each unit** in this order. The first failing check sets the `cause`:
   1. `LEGACY`: the unit is of the old flow. Skipped.
   2. A unit that is already APPROVED gets `ALREADY_APPROVED` with its Draft PO slugs ([Replay](#replay-and-idempotency)).
   3. The stage is not WAITING_APPROVAL (and not an empty unit that `include_empty` takes): `WRONG_STAGE`, with the current stage.
   4. The fingerprint differs: `SIGN_OFF_STALE`.
   5. The period of a WO is finalized: `RM_PERIOD_FINALIZED` (`candidates.service.ts:224`).
   6. An item with quantity above 0 has no or two preferred suppliers of its route category: `SUPPLIER_MISSING`
      (`candidates.service.ts:187-193`). The check runs again here because the supplier can change after the submit.
   7. A non-IDR supplier line has no valid rate snapshot: `RATE_MISSING` ([Draft PO fields](#draft-po-fields)).
3. **Compute the lines** of each passing unit. Line quantity = WO quantity − reserved quantity, where reserved =
   Σ(allocated − cancelled) over the WO's allocations on non-CANCELLED POs (`fetchReservedByWorkOrder`,
   `po.service.ts:960-979`). This applies to a first approval too, so one rule covers BR10 and BR16. A line with
   quantity 0 or below is not created. A unit whose lines are all 0 is still approved, and it creates no Draft PO.
4. **Group the lines** into Draft POs. `MERGE`: one draft per supplier, across every unit and month of the request.
   `SEPARATE`: one draft per supplier and Priority (BR9). The preview counts both. The grouping is required in the
   request only when the two counts differ.
5. **Coalesce** lines inside one draft by (item, unit). `validateDraftItems` allows one line per (item, unit), and
   `POWorkOrderAllocation` has `@@unique([work_order_id, po_item_id])`. An item with two WOs (for example General and
   Prodev) in one draft gives one line with two allocations. The quantity is the sum. The line Priority is PRIORITY if
   any of its WOs is PRIORITY. In `SEPARATE` the lines of one draft have one Priority, so a mixed line cannot occur.
   README ASSUMPTION A5: BR11 says one allocation per line and does not cover this case.
6. **Write**, in this order, all in the one transaction:
   1. The Draft POs, their lines, and the allocations through the transaction-accepting core of `createDraft`
      and `createItemsAndAllocationsBatch` (`po.service.ts:1536`). Each allocation carries `recommendation_sign_off_id`
      of the APPROVER row of its unit, so the APPROVER rows are inserted first.
   2. The APPROVER rows (maker fingerprint, `findApproverSnapshot` once per request).
   3. The WO approval of each WO with quantity above 0: status APPROVED with its rate snapshot, and a change row.
   4. The `PO_ALLOCATED` change rows.
   5. Confirmed-empty units, when `include_empty` is set: the rows of the confirm-empty action.
7. **Activity log** per unit, and one result row per unit in the response.

The Manager SC has no purchase write key. The core that the approve calls therefore skips
`assertPurchaseOrderPermission`. The key `forecast:rm:approve` is the permission for the action, and the actor email
is `created_by` of each Draft PO. README ASSUMPTION A9: the Manager SC becomes the creator of the draft, which touches the
PO approval separation of duties (S14) <!-- verify: whether the PO approval compares created_by with the approver -->.

Failure rules (BR8):

- A classification failure never aborts the request. The unit is `SKIPPED` with its cause, and nothing is written for it.
- An unexpected error rolls back the whole transaction, so no unit is half approved. The caller gets 500 and the unit
  stages are unchanged.
- A single-unit request answers with the status of its own cause ([api.md](api.md#single-unit-rule)).
- The write set is bounded: at most 200 units. Drafts are created one per group, and the groups number at most
  the suppliers times 2. Lines and allocations are written as batches, with no query per row (R-rules, no N+1).

### Draft PO fields

| Field | Value | Source |
|---|---|---|
| Supplier, category | The preferred supplier of the item route category | `candidates.service.ts:187-193` |
| Line unit and quantity | The base item unit, and the line quantity of step 3. `min_buy` is shown as information only (BR10) | `candidates.service.ts:595` |
| Unit price and currency | The preferred supplier price and its currency | the supplier-item price of the preferred supplier |
| `po_date` | `addToPoDefaultDate(WO month)` when every WO of the draft has one month, otherwise the business today | `po-date-rule.ts:70`. ASSUMPTION: the rule for several months follows the date rule WO_MONTH or UP_TO_MONTH; README ASSUMPTION A6 |
| Exchange rate (non-IDR) | The snapshot locked at the WO approval, dated by `fetched_at` | `findApprovalRateSnapshot` (`rm-work-order.shared.ts:122`) and `resolvePurchaseExchangeRate`. Without a valid rate the unit is skipped: "Kurs belum tersedia" (`RATE_MISSING`) |
| `created_by` | The actor email | the approve actor |
| Status | `DRAFT` | BR10 |
| Merge across months | One draft may hold lines of several WO months | BR9 (grouping across units and months) |

## Replay and idempotency

No request carries an `idempotency_key`. The state machine and two unique indexes make a repeat safe.

| Repeat | What the database does | Answer |
|---|---|---|
| Approve of a unit that is already APPROVED | The active APPROVER row exists (D13). The classification sees stage APPROVED | `ALREADY_APPROVED` with `draft_po_slugs`, read from the allocations that carry the APPROVER row id (BR12) |
| Two parallel approves | The unit EXCLUSIVE lock orders them. The second sees APPROVED. If the lock is bypassed, the active-row unique index and the allocation unique index fail with P2002 | 409 or the stored result (AB2) |
| Submit twice | The active MAKER row unique index fails the second | 409 `RECOMMENDATION_WRONG_STAGE` |
| Reject twice or confirm empty twice | The second sees another stage | 409 `RECOMMENDATION_WRONG_STAGE`, or `ALREADY_*` in a multi-unit result |

Why S11 allows this: the rule asks for a key for stock, money, and documents. The approve writes its Draft POs in the
same transaction as the APPROVER row, and the APPROVER row is unique per unit while it is active. The effect and its
judge commit together, so there is no state where a Draft PO exists without the row that blocks a second approve. The
wo-signature module decided the same for its sign (`wo-signature` SOP decisions). The risk: a revise followed by an old
request. The old request carries the old fingerprint and fails with `SIGN_OFF_STALE`, because the revision changed the
content or at least the rows. A reviewer may still prefer a key. The change is local to the five request schemas.

## Revise and the open quantity check

Revise (BR15) refuses when any allocation of a WO of the unit has open quantity. For each allocation:
open quantity = the open quantity of its PO line (`loadSupplierCoverage`, `lib/purchase-coverage/coverage.ts`:
`supplier_received_qty` and `open_qty`), on every PO that is not CANCELLED. The refusal lists each such PO with
number (or none for a draft), supplier, status, and `open_qty` (AC21). A deleted Draft PO has no allocation, so it never blocks (AC22).
A PO whose lines are all closed or cancelled never blocks.

The service does not track received quantity per allocation. A PO line can hold allocations of several WOs.
ASSUMPTION (README A7): the line received quantity splits over its allocations pro rata to the allocation share.
The WO quantity floor of BR16 and AC23b uses this value. A better source needs a per-allocation receipt, which is
outside this change <!-- verify: the QA example AC23b gives 60 received for one WO, and it holds with one allocation per line -->.

After a revise, the next approve computes the delta with step 3 of the approve algorithm. A WO that stays at its
old quantity gets a new line for the cancelled quantity. README ASSUMPTION A8: this re-creates a quantity that Purchase
cancelled on purpose. The WO must be lowered by PPIC to avoid it.

## Cutover

| Moment | What happens |
|---|---|
| Migration (BR20) | `recommendation_legacy_units` is filled from the units with an active sign-off row. `approval_released_at` is set once |
| Read | A unit in the legacy table has `flow = LEGACY`. The old endpoints and the old stages answer it. The new endpoints answer 409 `RECOMMENDATION_LEGACY_UNIT` |
| Old endpoint on a new unit | 409 `RECOMMENDATION_FLOW_UNIT` ([below](#old-endpoints-on-a-new-flow-unit)) |
| After the last legacy unit ends | The three old purchase keys retire in a later change. The legacy table stays |

The helper `resolveUnitFlow` reads the table for many units in one query (no N+1). A legacy unit never moves to the new flow.

### Old endpoints on a new-flow unit

The old sign, approver sign, revoke, WO approve, correction, and add-to-draft endpoints call `resolveUnitFlow`
after the unit lock. A new-flow unit answers 409 `RECOMMENDATION_FLOW_UNIT` (BR21, AC28). A bulk row fails with the
same code. The draft create and replace paths allow an allocation of a new-flow WO only when the pair already exists
unchanged. They copy `recommendation_sign_off_id` of each kept pair, because the replace deletes and writes the
allocations again (`po.service.ts:1928`) ([data.md](data.md#data-rules)).

## Cross-module calls

| From | To | Why | Reuse |
|---|---|---|---|
| `purchase/po/recommendation-approval/` | `forecast/internal/sign-off/` | Stage, gate, fingerprint, approver snapshot | `recommendation-stage.shared.ts:85`, `recommendation-gate.shared.ts` (`APPROVE_GATE`), `sign-off.shared.ts:127`, `sign-off.approver.shared.ts:53` (edge E2) |
| `purchase/po/recommendation-approval/` | `forecast/rm/internal/rm-work-order.shared.ts` | WO approval and the rate snapshot | `findApprovalRateSnapshot` (`:122`), the WO approval writer (edge E7, new) |
| `purchase/po/recommendation-approval/` | `purchase/po/po.service.ts` and `candidates.service.ts` | Draft core, batch lines, reserved quantity, preferred supplier check | `createDraft` core (`po.service.ts:1413`, a version that takes the transaction), `createItemsAndAllocationsBatch` (`:1536`), `fetchReservedByWorkOrder` (`:960-979`), `candidates.service.ts:163-279` (the pattern of the set-based bulk approve) |
| `forecast/recommendation/` | `forecast/internal/sign-off/` | Submit, reject, revise, confirm empty, unit read | `recommendation-stage.shared.ts`, `sign-off.shared.ts`, `sign-off-content.shared.ts` |
| `forecast/recommendation/` | purchase tables | Draft POs per WO, open quantity, deleted drafts | Prisma reads in the service. No import from `purchase/` |
| WO writers of `forecast/rm`, `prodev`, `forecast/discontinue` | `forecast/internal/sign-off/` | Gate, and the BR14b end of an empty confirmation | `WRITER_GATE` (edge E1 for Prodev) |
| `purchase/po/` delete and detail | `forecast/internal/sign-off/` | Reason rule BR17, `source_units` | edge E2 |

`purchase/po/candidates/` keeps its edges E2 and E3 for the old flow.

## SOP decisions

README has no SOP decisions section that this design may edit, so the table sits here. The plan copies it to the README
when the plan owner edits it.

| Rule | Decision |
|---|---|
| D11 | Never delete a sign-off row or a legacy unit. A row ends. Allocations follow their Draft PO. The deletion audit keeps the sign-off ids |
| D12–D14 | The stage and fingerprint checks run under the unit EXCLUSIVE lock. The active-row unique indexes and the allocation unique index back them. The lock order is in [Lock order](#lock-order) |
| D13 | Three CHECKs on `recommendation_sign_offs`, three on `recommendation_legacy_units`, two partial unique indexes ([data.md](data.md#data-rules)). The allocation to APPROVER row link is a service rule, named there |
| S01 | Two new keys. Every route has `requirePerm` or `requireAnyPerm` before the handler. A scope read key is checked in the service for a unit read |
| S02 | Every POST, PUT, PATCH, and DELETE writes `logActivity` (BR25) |
| S10 | A strict body. The server reads the WO quantity, the Priority, the supplier, and the price. The approve body holds no quantity or price (AB1) |
| S11 | No `idempotency_key`. The reason and the risk are in [Replay](#replay-and-idempotency) |
| S14 | One account may hold `forecast:rm:submit` and `forecast:rm:approve` and sign both levels. The user decided this (Q11, BR19). RBAC controls it. The act-as ban stays. A reject needs a reason of 1 to 500 characters (BR13) |
| H06 | The change is additive. The one breaking point is the new code of the candidates bulk approve and the key set of the candidates read ([api.md](api.md#contract-changes)). API and web deploy together |
| J02 | No queue job. A request of at most 200 units runs in one transaction in the request |
| A02 and ADR 0030 point 5 | New edge E7: `purchase/po/recommendation-approval/` → `forecast/rm/internal/rm-work-order.shared.ts`. `s1-allowed-edges.ts` gets the entry, and `slices.arch.test.ts:27` lists `E1` to `E7`. E2 already covers the importer prefix `purchase/po/`. `forecast/recommendation/` is inside the `forecast` module <!-- verify with the S1 gate in the plan --> |
| BR26 | The check `assertNoActivePoLineForItem` skips a line with a Recommendation allocation. The approve does not call it |
| Module docs | The README of `purchase/po-qc-items` BR11 gets a pointer to BR26 in the same plan |
| Job and worker | None |
