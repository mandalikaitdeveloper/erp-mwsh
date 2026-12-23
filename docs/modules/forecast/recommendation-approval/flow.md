# Forecast — Recommendation approval — Flow

Rules: [README.md](README.md). Screens: [ui.md](ui.md). Endpoints: [api.md](api.md). Tables: [data.md](data.md).
The old flow: [wo-signature flow.md](../wo-signature/flow.md). A legacy unit keeps it (BR20, BR27).
The SOP decisions are in [README.md](README.md#sop-decisions).

## Stage computation

The stage is computed on every read. It is never stored. Which flow a unit uses comes first: a row in
`recommendation_legacy_units` means `flow = LEGACY`, and the old stage code answers. For a unit of the new flow,
the first matching row of this table wins:

| # | Condition on the rows of the unit | Stage |
|---|---|---|
| 1 | An active APPROVER row with `is_empty_confirmation`, and the unit has no WO with quantity above 0 | CONFIRMED_EMPTY |
| 2 | An active APPROVER row without `is_empty_confirmation`, and an active MAKER row | APPROVED |
| 3 | An active MAKER row and no active APPROVER row | WAITING_APPROVAL |
| 4 | No active row, and the latest event of the unit is an ended row with `end_reason` `REJECTED` or `REVISED` | REVISION_REQUIRED |
| 5 | Otherwise (no row, or the latest event is `EMPTY_ENDED`, or an empty confirmation with a WO above 0) | DRAFT |

The **latest event** of row 4 is the sign-off row of the unit with the greatest `coalesce(ended_at, signed_at)`; the
tie breaks by id. An empty confirmation that ended with `EMPTY_ENDED` is therefore later than an old `REJECTED`
row, so a unit that was rejected, emptied, confirmed empty, and refilled reads DRAFT (AC20c). A revise ends the MAKER
and the APPROVER row in one transaction, so a tie between two `REVISED` rows reads REVISION_REQUIRED. The sign-off
rows are never deleted, and the only update of a row is its end, so the latest event never changes by a later
write of another row (L368). A list read finds the latest event of many units in one query (`DISTINCT ON` the unit
key), not one query per unit (D09).

**Recovery of a stale empty confirmation (S1-F5).** Row 5 covers an active empty confirmation on a unit that has a
WO above 0: the read shows DRAFT, but the active APPROVER row still holds the unique index. Every action that takes
the EXCLUSIVE unit lock (submit, approve, reject, revise, confirm empty) first ends such a row with `EMPTY_ENDED`
in its own transaction, then goes on. So DRAFT always continues to submit and approve (AC20c).

The `fingerprint` does not choose the stage. It guards the content, and the sign-off id guards the submission (BR12).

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
and the write share one transaction (D12, D14). Every request lists unit keys without duplicates (400).

| Action | Needs stage | Writes | Result |
|---|---|---|---|
| Submit (BR5, BR6) | DRAFT or REVISION_REQUIRED, and a WO above 0 | An active MAKER row: signer, signature snapshot, fingerprint | WAITING_APPROVAL |
| Approve (BR7–BR12) | WAITING_APPROVAL, the fingerprint equal, the level-1 sign-off id equal to the active MAKER row | An active APPROVER row (`maker_sign_off_id`, maker fingerprint), WO approval, Draft POs, allocations | APPROVED |
| Approve with `include_empty` (BR8, BR14) | DRAFT or REVISION_REQUIRED, no WO above 0, all units in one month | Same as confirm empty | CONFIRMED_EMPTY |
| Reject (BR13) | WAITING_APPROVAL, the fingerprint and the sign-off id equal | Ends the MAKER row: `REJECTED`, `end_note` | REVISION_REQUIRED |
| Revise (BR15, BR16) | APPROVED, the level-2 sign-off id equal, every linked PO line has open quantity 0 ([Revise](#revise-and-the-open-quantity-check)) | Ends the MAKER and the APPROVER row: `REVISED`. Sets the WOs of the unit to DRAFT and clears their approval columns | REVISION_REQUIRED |
| Confirm empty (BR14) | DRAFT or REVISION_REQUIRED, no WO above 0, all units in one month | An active APPROVER row with `is_empty_confirmation` and the empty fingerprint | CONFIRMED_EMPTY |
| WO write with quantity above 0 in a CONFIRMED_EMPTY unit (BR14b) | CONFIRMED_EMPTY | Ends the APPROVER row (`EMPTY_ENDED`) with a conditional update `WHERE id = ? AND ended_at IS NULL` in the WO write transaction. A writer that finds 0 updated rows goes on: another writer ended it (S1-F7) | DRAFT |
| WO, Priority, or group-move write (BR3) | DRAFT, REVISION_REQUIRED, or CONFIRMED_EMPTY | The WO row, a change row | no stage change |

Rules that apply to every row:

- Submit, reject, confirm empty, and approve are `forbidActAs` (BR19). Revise is not (Q39). One account may hold both
  keys and sign both levels (Q11). RBAC is the only control.
- Priority and the WO writers refuse a WAITING_APPROVAL or APPROVED unit with 409 `RECOMMENDATION_LOCKED`.
- Every successful write writes the activity log in the controller (S02, BR25) with one `logActivities` call per
  request (one row per unit, no call per unit). The log text is cut at 255 characters (`activity-logger.ts:36-38`).
  The full reject reason lives in `end_note`, and the history tab reads it from the sign-off row.
- The WO writers and the group move follow [WO writer guards](#wo-writer-guards).

### Replay and idempotency

No request has an `idempotency_key`. Each decision binds to the row that the user saw, and unique indexes judge a repeat.
This keeps S11 (a repeat or a double click must not create a second effect) inside the rules of the README (A17).

| Request | Identity in the request | Repeat after success | Request that is out of date |
|---|---|---|---|
| Approve | the level-1 sign-off id (`maker_sign_off_id`) of each unit | The APPROVER row with this `maker_sign_off_id` exists (unique index): `ALREADY_APPROVED`, `replayed: true`, with the Draft PO slugs read from its allocations | The active MAKER row has another id (revise, then a new submit): 409 `SIGN_OFF_STALE`. No Draft PO (AC16b, AB8) |
| Reject | the level-1 sign-off id | The MAKER row ended `REJECTED` by the same actor: `replayed: true` | Another id or stage: 409 `RECOMMENDATION_WRONG_STAGE` |
| Revise | the level-2 sign-off id | The APPROVER row ended `REVISED` by the same actor: `replayed: true` | 409 `RECOMMENDATION_WRONG_STAGE` |
| Submit | the fingerprint | The unit is WAITING_APPROVAL with an active MAKER row of the same actor and fingerprint: `replayed: true` | 409 |
| Confirm empty | none | The unit is CONFIRMED_EMPTY by the same actor: `replayed: true` | 409 |

A replay changes nothing and writes no second activity log row. After a lost response, the screen shows the
uncertain-outcome state of DS-M07 and "Kirim Ulang" sends the same request ([ui.md](ui.md)). The replay result of an
approve reads the allocations that exist now. A Draft PO that Purchase deleted in between is gone from the slugs,
and the response says so (`draft_po_slugs` is shorter). The stage stays APPROVED.

The state machine alone is not enough: after approve, delete draft, revise, and a new submit with the same content,
the fingerprint is equal again, and only the sign-off id tells the cycles apart. That is why BR12 binds the id.

## WO writer guards

The old writers refuse a WO that has any allocation or is APPROVED. A revision needs the new rule: the quantity of
a WO with allocations may change, down to the allocated quantity that is still held. Each writer changes as follows:

| Writer | Today | Change for a unit of the new flow |
|---|---|---|
| General WO save and reset (`rm-forecast.service.ts:290-291`) | 409 `WORK_ORDER_HAS_PURCHASE_ALLOCATIONS` when any allocation exists | A save below the sum of (allocated − cancelled) answers 422 `WORK_ORDER_BELOW_ALLOCATED`. A save at or above it passes, and the allocations stay. A reset (quantity 0) with any allocation answers 409. The APPROVED to DRAFT flip of this writer stays |
| Prodev WO upsert (`prodev/work-order/work-order.service.ts:145`) | 409 when the WO is not DRAFT | The revise already set the WOs to DRAFT, so the check passes. The below-allocated rule above applies to the quantity |
| Prodev WO discard (`work-order.service.ts:264`) | 409 when any allocation exists | Unchanged: a WO with an allocation is never discarded (BR16, AC23c) |
| Discontinue save | the stage gate | The same below-allocated rule and the same gate |
| Priority write | new | Gate: DRAFT, REVISION_REQUIRED, CONFIRMED_EMPTY. Every WO id must belong to the unit named in the request, checked after the lock, with its version (AB7) |
| Planning group move (`item.service.ts:688-757`, a preferred supplier or planning field change) | no WO gate | The item service takes the unit locks of the origin and the destination (EXCLUSIVE, ascending) and applies BR3 to both: 409 when either is WAITING_APPROVAL or APPROVED. When the destination is CONFIRMED_EMPTY, its confirmation ends. This adds an edge from `item/` to `forecast/internal/sign-off/` (A14). The lock comes before the item row lock of the item service, as the group save of Settings does |

A unit of the old flow keeps every old guard.

## Lock order

The global order of every transaction in this change is:

1. `SUPPLIER_CATEGORY` shared domain lock, as the first statement (`takeSharedDomainLock`).
2. Unit advisory locks (namespace `recommendation_unit`, ascending key, `lockUnits`). EXCLUSIVE for the actions of
   this change, SHARED for the existing writers.
3. Supplier rows `FOR UPDATE`, ascending id (`po.service.ts:1142-1163` locks the supplier before the items on every path).
4. PO rows, ascending id (`lockPurchaseOrder` is supplier first, then the PO).
5. Item rows `FOR UPDATE`, ascending id.
6. Warehouse and FG rows, then the period rows `FOR SHARE`.
7. WO rows `FOR UPDATE`, ascending id.

`createDraft` (`po.service.ts:1413`) already runs 1, 2, 3, 5, 7 in this order. The approve takes every supplier, then
every item, then every WO of all its groups once, before it writes any draft. It never calls the draft core in a way
that takes a lock out of this order.

| Action | Locks (numbers of the list) | Check that the lock protects (L233) |
|---|---|---|
| Submit | 1, 2 (one unit), 3 and 5 for the preferred suppliers of the items, 7 | The stage, the fingerprint, and the preferred suppliers (BR5). A preferred supplier change runs under the item row lock (`item-supplier.service.ts:268-306`), so the submit reads it after the item lock (S2-F3) |
| Approve | 1, 2 (all units), 3, 5, 6, 7 | The stage, the fingerprint, the sign-off id, the period, the preferred suppliers, and the reserved quantity |
| Reject and confirm empty | 2, 7 (confirm empty) | The stage and the WO count |
| Revise | 2 (one unit), 3 and 4 `FOR SHARE` for the POs linked to the unit, 7 | The open quantity of each linked line. Receipts and cancels take the PO row, so they wait for the read |
| Priority and WO writers | 2 SHARED, 7 | The writer gate stage |
| Planning group move | 2 EXCLUSIVE (origin and destination), then the item rows | The two stages and the empty confirmation |
| Draft PO create | 1, 2 SHARED, 3, 5, 7 (existing) | The allocation gate |
| Draft PO replace | 1, 2 SHARED, 4, 5, 7 | See below |
| Draft PO delete | 1, 2 SHARED, 3, 4, 7 | See below |
| Preview | none | A read. The approve checks again under its locks. A preview never promises a result |

**Replace and delete (S2-F16).** Today a replace takes unit locks only for the WOs in its request
(`po.service.ts:1806`), and a delete takes the PO lock first (`deleted-draft.service.ts:125`) with no unit lock. Both
change: they read the WO ids of the existing allocations of the PO without a lock, take the unit locks (SHARED) of the
old and the new WOs, then lock the PO, then read the allocations again. When the second read holds a WO outside the
locked units, the transaction rolls back and answers 409 `STALE_PURCHASE_ORDER_VERSION`. The unit lock before the PO
lock matches the order of `createDraft`.

**Writers of the data that revise reads (S3-F7).** Revise reads PO status, allocations, cancelled quantity, receipts,
and corrections. The plan task "writer audit" lists every writer with CodeGraph and puts each under the PO row lock.
The known writers: `po.service.ts` (create, replace, cancel), `amend/amend.service.ts`,
`deleted-draft/deleted-draft.service.ts`, `purchase/internal/purchase-order-lines.shared.ts`,
`purchase/tracking/tracking.service.ts`, `qc/incoming/internal/incoming-count-posting.shared.ts:401-435` (count
correction) <!-- verify: the list is complete only after the audit -->. A race test runs revise against a receipt and
against a cancel.

A QC count correction can reopen a line after the revise check. The check is a read at one moment, and it does not
block the next steps: the floor of BR16 uses allocated − cancelled, which a receipt correction does not change. The
unit stays REVISION_REQUIRED, and Purchase sees the reopened line as before.

## Approve algorithm

Approve and preview run the same classification code. The preview stops before the writes. The approve classifies
after the locks and then writes only the units that can be written, in one transaction.

1. **Limits.** At most 200 units and 2000 WOs: more answers 400 or 422 `RECOMMENDATION_BATCH_TOO_LARGE`. Months: any.
   `include_empty` needs one month (BR14). The units have no duplicates.
2. **Lock** as above. Read every unit of the request in batch: flow, stage, the latest event, the active rows, the
   WOs, the items, the supplier links, and the reserved quantities. All reads are set-based over the whole request.
3. **Classify each unit** in this order. The first failing check sets the `cause`:
   1. `LEGACY`: the unit is of the old flow.
   2. The active MAKER row has another id than the request: `SIGN_OFF_STALE`. The APPROVER row of the request id exists: `ALREADY_APPROVED`.
   3. The stage is not WAITING_APPROVAL (and not an empty unit that `include_empty` takes): `WRONG_STAGE`, with the current stage.
   4. The fingerprint differs: `SIGN_OFF_STALE`.
   5. The period of a WO is finalized: `RM_PERIOD_FINALIZED` (`rm-work-order.shared.ts:77`, `candidates.service.ts:224`).
   6. An item with quantity above 0 has no or two preferred suppliers of its route category: `SUPPLIER_MISSING`
      (`candidates.service.ts:186-193`). The check runs again here because the supplier can change after the submit.
   7. A non-IDR supplier line has no valid rate snapshot: `RATE_MISSING`.
4. **Compute the lines** of each passing unit. Line quantity = WO quantity − Σ(allocated − cancelled) over the WO's
   allocations on non-CANCELLED POs (`fetchReservedByWorkOrder`, `po.service.ts:960-979`). This applies to a first
   approval too, so one rule covers BR10 and BR16. A line with quantity 0 or below is not created. A unit whose lines
   are all 0 is still approved (AC23d), and it creates no Draft PO.
5. **Group the lines** (BR9, Q32, Q33): the key is supplier and currency (the currency of the `item_suppliers` link of
   that item and supplier). `SEPARATE` adds the Priority of the WO. Inside a key, the lines go to Draft PO slots:
   one item once per Draft PO, in WO id order. The second WO of the same item takes the next slot, which is a second
   Draft PO of the same key. A slot holds at most 100 lines (`po.schema.ts:193`); the next lines open a new slot in item
   order. The number of slots is the Draft PO count of the preview.
6. **Write**, in this order, all in the one transaction:
   1. The APPROVER rows (one per unit: the maker row id, the maker fingerprint, `findApproverSnapshot` once per request).
      The allocation needs this row id.
   2. The WO approval of each WO with quantity above 0: status APPROVED, the rate snapshot, the approval columns, and a change row. The primitive needs a DRAFT WO, so the revise reset (BR16) is what makes it work for a second cycle (`rm-work-order.shared.ts:156`).
   3. The Draft POs, their lines, and their allocations (each with `recommendation_sign_off_id` and the WO Priority). The draft core checks that the WO is APPROVED (`po.service.ts:1199-1204`), so step 2 comes first.
   4. The confirmed-empty rows, when `include_empty` is set.
   5. One batched activity log call.
   The approve writes no `PO_ALLOCATED` change row. The commercial approval of the PO writes it for each
   allocation (`approval.service.ts:88-109`), once. The history of the unit shows "Draft PO dibuat" from the
   allocation rows.

**Draft core.** `createDraft` opens its own transaction and reads supplier, items, units, and allocations for each
draft. The plan splits it: a batch step that reads and validates all groups at once (suppliers, items, units, price
links, reserved quantities), and a write step that takes the transaction and the prepared data and inserts one draft.
The approve calls the batch step once and the write step once per slot. The loop over slots only inserts; slots number
at most the suppliers times currencies times 2 plus the 100-line splits, and lines and allocations are `createMany`
batches (`createItemsAndAllocationsBatch`, `po.service.ts:1536`). This stays inside rule D09 because no query depends
on a row count of the request. The core skips `assertPurchaseOrderPermission` and skips `syncMasterPrices`
(`po.service.ts:1508`): the price comes from the master price, and the approve never changes a master price.

Failure rules (BR8):

- A classification failure never aborts the request. The unit is `SKIPPED` with its cause, and nothing is written for it.
- An unexpected error rolls back the whole transaction, so no unit is half approved.
- A single-unit request answers with the status of its own cause ([api.md](api.md#single-unit-rule)).
- When the grouping is missing and the counts differ, the approve answers 409 `RECOMMENDATION_GROUPING_REQUIRED` with
  the counts. When the grouping is set, the approve follows it, whatever the preview showed.

### Draft PO fields

| Field | Value | Source |
|---|---|---|
| Supplier, category | The preferred supplier of the item route category | `candidates.service.ts:186-193` |
| Line unit and quantity | The base item unit, and the line quantity of step 4. `min_buy` is shown as information only (BR10) | `candidates.service.ts:595` |
| Unit price and currency | The price and currency of the `item_suppliers` link of the item and the supplier. One Draft PO has one currency | `schema.prisma:5049-5053`, `candidates.service.ts:568` |
| `po_date` | `addToPoDefaultDate(WO month)` when every WO of the draft has one month, otherwise the business today | `po-date-rule.ts:70`. ASSUMPTION A6 |
| Exchange rate (non-IDR) | The snapshot locked at the WO approval, dated by `fetched_at` | `findApprovalRateSnapshot` (`rm-work-order.shared.ts:122`) and `resolvePurchaseExchangeRate`. Without a valid rate the unit is skipped: "Kurs belum tersedia" (`RATE_MISSING`) |
| `created_by` | A system actor (a named constant, value TBD <!-- verify: the activity log fallback today is `system@system.local` -->). The Manager SC is on the APPROVER row and in the activity log (Q34) | BR10 |
| Status | `DRAFT`. Purchase submits it, and the Purchase approval hierarchy approves it | Q34 |
| Merge across months | One draft may hold lines of several WO months | BR9, Q37 |

## Revise and the open quantity check

Revise (BR15) reads the PO lines that hold an allocation of a WO of the unit, on every PO that is not CANCELLED, with
`loadSupplierCoverage` (`lib/purchase-coverage/coverage.ts:55-67`). The open quantity is the `open_qty` of the
line, in the unit of the PO line: `ordered − cancelled − receipts − corrections − missing`, not below 0. It is the same
"Qty terbuka" that Purchase sees, so no conversion between the WO unit and the PO unit is needed, and the settled
missing quantity (`legacySettledMissing`, `coverage.utils.ts:31-34`) counts as closed. The refusal lists each PO line
with open quantity: number (or none for a draft), supplier, status, `open_qty` (AC21). A deleted Draft PO has no
allocation, so it never blocks (AC22).

The WO floor does not depend on receipts: it is the sum of (allocated − cancelled) of the allocations of that WO
(BR16). The service never splits a received quantity over WOs, so no pro rata exists (Q35).

On success the revise ends the two sign-off rows, sets the WOs of the unit to DRAFT (clearing the approval snapshot),
writes a `RESET` change row for each, and keeps every allocation. The next approve approves every WO again, so a WO
whose quantity did not change gets a new snapshot (AC23d). The next approve creates lines for WO quantity above the
kept allocated quantity. A WO that stays at its old quantity gets a line for the cancelled quantity again (A8).

## Cutover

| Moment | What happens |
|---|---|
| Deploy (BR20, A20) | Stop API and worker, run the migrations and the backfill script, start the new API ([data.md](data.md#migration-notes)). The legacy set is a union: units with an active sign-off, and units that hold a WO that BR30 counts as released. A WO that BR30 counts as released makes its unit legacy, even without a sign-off. Wo-signature BR30 stays per WO inside the old flow |
| Read | A unit in the legacy table has `flow = LEGACY`. The old endpoints and the old stages answer it. The new endpoints answer 409 `RECOMMENDATION_LEGACY_UNIT` |
| Old endpoint on a new unit | 409 `RECOMMENDATION_FLOW_UNIT` ([below](#old-endpoints-on-a-new-flow-unit)) |
| Legacy closing (BR27) | A legacy unit is finished when every WO of it has the sum of (allocated − cancelled) equal to its quantity (quantity 0 counts as finished). While one legacy unit is unfinished, the old candidate keys open Kandidat WO for legacy units only. When none is unfinished, the old approve, correction, and "Tambah ke PO" paths answer 409. The check is one query over `recommendation_legacy_units`, the WOs, and the allocations, on each request. No status is stored. The six old keys leave the registry in a later chore (Q38) |

The helper `resolveUnitFlow` reads the table for many units in one query. A legacy unit never moves to the new flow.

### Old endpoints on a new-flow unit

The old sign, approver sign, revoke, WO approve, correction, and add-to-draft endpoints call `resolveUnitFlow` after the unit
lock. A new-flow unit answers 409 `RECOMMENDATION_FLOW_UNIT` (BR21, AC28). A bulk row fails with the same code. The
same applies to the Forecast RM routes `POST /workorder/:item_id/approve` and `PUT` and `DELETE`
`/workorder/:item_id/correction` (`rm-forecast.route.ts:113-134`).

**Mixing the two flows (S2-F10, BR28).**

- `findMergeDrafts` (`candidates.service.ts:581-582`, `suppliers.service.ts:39-45`) skips a Draft PO that holds a line
  with a Recommendation allocation. The legacy add-to-draft never appends to a draft of this flow, and the supplier
  comparison does not offer it.
- The draft create and replace refuse an allocation of a new-flow WO that the PO does not hold yet, or a higher quantity (409
  `RECOMMENDATION_FLOW_UNIT`). A replace that keeps every Recommendation allocation unchanged passes and copies
  `recommendation_sign_off_id` and `work_order_priority`. A replace that drops or lowers one answers 409
  `RECOMMENDATION_ALLOCATION_LOCKED` (`po.service.ts:1928-1937` deletes all allocations today). Purchase deletes the
  whole draft with a reason to release them (BR17). The delete audit then holds the sign-off ids.
- **BR26, both sides (S2-F8).** The replace call (`po.service.ts:1878-1883`) and the amend call (`amend.service.ts:176`)
  pass `assertNoActivePoLineForItem` only the item ids of lines that hold no Recommendation allocation. The search of
  the other POs ignores lines that hold one. AC34b covers both.

## Kandidat WO totals (A19)

For a unit of the new flow the Kandidat WO read returns per item and month: the APPROVED WO quantity, the sum of
(allocated − cancelled), and the remaining quantity. It does not drop a fully allocated WO for these units
(`candidates.service.ts:360-370` drops them for the old flow). Legacy units keep the old rows and the old drop.

## Cross-module calls

| From | To | Why | Reuse |
|---|---|---|---|
| `purchase/po/recommendation-approval/` | `forecast/internal/sign-off/` | Stage, gate, fingerprint, approver snapshot | `recommendation-stage.shared.ts:85`, `recommendation-gate.shared.ts` (`APPROVE_GATE`), `sign-off.shared.ts:127`, `sign-off.approver.shared.ts:53` (edge E2 covers the prefix `purchase/po/`) |
| `purchase/po/recommendation-approval/` | `forecast/rm/internal/rm-work-order.shared.ts` | WO approval and the rate snapshot | `findApprovalRateSnapshot` (`:122`), the WO approval writer (edge E7, new) |
| `purchase/po/recommendation-approval/` | `purchase/po/po.service.ts` and `candidates.service.ts` | Draft core (batch and write steps), batch lines, reserved quantity | `createItemsAndAllocationsBatch` (`:1536`), `fetchReservedByWorkOrder` (`:960-979`), `candidates.service.ts:163-279` (the pattern of the set-based bulk approve) |
| `forecast/recommendation/` | `forecast/internal/sign-off/` | Submit, reject, revise, confirm empty, unit read | `recommendation-stage.shared.ts`, `sign-off.shared.ts`, `sign-off-content.shared.ts` |
| `forecast/recommendation/` | purchase tables | Draft POs per WO, open quantity, deleted drafts | Prisma reads in the service. No import from `purchase/` |
| WO writers of `forecast/rm`, `prodev`, `forecast/discontinue` | `forecast/internal/sign-off/` | Gate, the BR14b end of an empty confirmation | `WRITER_GATE` (edge E1 for Prodev) |
| `item/` | `forecast/internal/sign-off/` | The planning group move gate (A14) | edge E8, new |
| `purchase/po/` delete and detail | `forecast/internal/sign-off/` | Reason rule BR17, `source_units` | edge E2 |

`purchase/po/candidates/` keeps its edges E2 and E3 for the old flow.
