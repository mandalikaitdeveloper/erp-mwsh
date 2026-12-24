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
| 4 | No active row, and the latest row of the unit has `end_reason` `REJECTED` or `REVISED` | REVISION_REQUIRED |
| 5 | Otherwise (no row, or the latest row has `EMPTY_ENDED`, or an empty confirmation with a WO above 0) | DRAFT |

The **latest row** of row 4 is the sign-off row of the unit with the greatest `seq`, a monotonic number that the
database sequence gives at the insert (R15, [data.md](data.md#data-rules)). The service inserts a row only under the
EXCLUSIVE lock of the unit, so the order of `seq` is the order of the transitions of that unit. A timestamp never
decides the order, and neither does an id tie-break, because two rows of one transaction can carry the same
`signed_at` (S1-R3-F7). An empty confirmation that ended with `EMPTY_ENDED` is therefore later than an old `REJECTED`
row, so a unit that was rejected, emptied, confirmed empty, and refilled reads DRAFT (AC20c). A revise ends the MAKER
and the APPROVER row in one transaction. The APPROVER row has the greater `seq`, and both rows carry `REVISED`, so the
unit reads REVISION_REQUIRED. The sign-off rows are never deleted, and the only update of a row is its end, so the latest row
never changes by a later write of another row (L368). A list read finds the latest row of many units in one query
(`DISTINCT ON` the unit key, `ORDER BY seq DESC`), not one query per unit (D09).

**Recovery of a stale empty confirmation (S1-F5).** Row 5 covers an active empty confirmation on a unit that has a
WO above 0: the read shows DRAFT, but the active APPROVER row still holds the unique index. Every action that takes
the EXCLUSIVE unit lock (submit, approve, reject, revise, confirm empty) first ends such a row with `EMPTY_ENDED`
in its own transaction, then goes on. So DRAFT always continues to submit and approve (AC20c).

The **lifecycle id** of a unit is the id of its active APPROVER row if it has one, else of its active MAKER row if it has
one, else (no row is active) of its latest row (above). It is null when the unit has no sign-off row. The unit read
returns it. In a WAITING_APPROVAL unit it is the active MAKER row. In an APPROVED or CONFIRMED_EMPTY unit it is the
active APPROVER row. A DRAFT unit with a stale empty confirmation (the recovery above) still has the active APPROVER row,
so its lifecycle id is the id of that confirmation row. The recovery ends this row with `EMPTY_ENDED`, and then no row is
active and the latest row by `seq` is the same row, so the id does not change before and after the recovery (R35,
AC16l). After a reject, a revise, or `EMPTY_ENDED` it is the latest row by `seq`. The three actions that name the unit
state carry it as follows
([Replay](#replay-and-idempotency), A22): submit, confirm empty, and an `EMPTY` entry carry `lifecycle_id`. Approve and
reject carry `maker_sign_off_id`, which must be the active MAKER row. Revise carries `approver_sign_off_id`, which must
be the active APPROVER row.

The `fingerprint` does not choose the stage. It guards the content. The lifecycle id and the idempotency key guard the
submission (BR12).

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
| Submit (BR5, BR6) | DRAFT or REVISION_REQUIRED, a WO above 0, the `lifecycle_id` equal to the unit lifecycle id | An active MAKER row: signer, signature snapshot, fingerprint | WAITING_APPROVAL |
| Approve, entry `SIGNED` (BR7–BR12) | WAITING_APPROVAL, `maker_sign_off_id` equal to the active MAKER row, and the request fingerprint = the unit fingerprint now = the MAKER fingerprint | An active APPROVER row (`maker_sign_off_id`, maker fingerprint), WO approval, Draft POs, allocations | APPROVED |
| Approve, entry `EMPTY` (BR8, BR14) | DRAFT or REVISION_REQUIRED, no WO above 0, `lifecycle_id` equal, the request fingerprint = the empty fingerprint now, all `EMPTY` entries in one month | Same as confirm empty | CONFIRMED_EMPTY |
| Reject (BR13) | WAITING_APPROVAL, `maker_sign_off_id` equal, the request fingerprint = the unit fingerprint now (not the MAKER fingerprint) | Ends the MAKER row: `REJECTED`, `end_note` | REVISION_REQUIRED |
| Revise (BR15, BR16) | APPROVED, `approver_sign_off_id` equal, every linked PO line has open quantity 0 ([Revise](#revise-and-the-open-quantity-check)) | Ends the MAKER and the APPROVER row: `REVISED`. Sets the APPROVED WOs of the unit to DRAFT, clears their approval columns, and writes one `RESET` change row for each WO that it changed (a DRAFT WO gets none, R37) | REVISION_REQUIRED |
| Confirm empty (BR14) | DRAFT or REVISION_REQUIRED, no WO above 0, `lifecycle_id` equal, all units in one month | An active APPROVER row with `is_empty_confirmation` and the empty fingerprint | CONFIRMED_EMPTY |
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

Rule S11: a repeat or a double click must not create a second effect, and the repeat must see the first result. Every
signed request (submit, approve, reject, confirm empty, revise) has two guards that work together (BR12, A22):

1. **The key.** The body carries an `idempotency_key` (a UUID that the dialog makes when it opens). The server stores
   the key, the hash of the request (`hashRequest` of the canonical body: units sorted, grouping, reason), and the first
   result in `recommendation_action_requests`, in the transaction of the action. The scope is
   `recommendation:<action>:<actor id>` (T08).
2. **The id of the entry.** Each unit entry carries the id that the client read: `lifecycle_id` (submit, confirm empty,
   an `EMPTY` entry), `maker_sign_off_id` (approve `SIGNED`, reject), or `approver_sign_off_id` (revise). The expected
   row differs by action. The table of [the id check](#the-id-check) is the only rule: it does not say that every id
   equals the lifecycle id of the unit (R34).

**Order of checks (S1-R2-F5, R14, R31, R34).** The key check comes before every bound check and every state check. The
bound that reads the database runs only on the data that the server read under the unit locks, so a writer between a
first read and the locks cannot slip past it (S1-R4-F2). The per-unit checks have one order for every action: the stage
first, then the id, then the content. The server runs these steps in this order. The first that matches decides.

| # | Check | Answer |
|---|---|---|
| 0 | Structure and access: the body schema, the body size (413), the permission, and act-as | 400, 413, 401, 403. No business state is read |
| 1 | A row with this scope and key exists, and its hash equals the hash of this request | The stored first result with `replayed: true` and status 200. Nothing else runs: no bound check (the 2000-WO cap included), no stage check, no lifecycle check, no write, no second activity log row (AC16i, AC46) |
| 2 | A row with this scope and key exists with another hash | 409 `IDEMPOTENCY_CONFLICT`. Nothing changes (AC16d) |
| 3 | The unit locks ([Lock order](#lock-order)). No bound that reads the database runs before them | – |
| 4 | Check 1 and 2 again (a parallel first request of the same key may have committed while this one waited). Then, on the data read under the locks, the bound that depends on the database: the WO total of a request of several units | The same answers as 1 and 2, or 422 `RECOMMENDATION_BATCH_TOO_LARGE`. Nothing is stored (AC54b) |
| 5 | The stage of each unit. An approve entry `SIGNED` whose MAKER id is the one that the active APPROVER row approved gets `ALREADY_APPROVED` first. Otherwise a stage that the action does not accept gives `WRONG_STAGE` with `current_stage` (AC9, AC16j) | 409 `RECOMMENDATION_WRONG_STAGE` for a single unit, or the cause `WRONG_STAGE` for a unit in a multi-unit request. `ALREADY_APPROVED` is a 200 result (AC60). Nothing is stored for that unit |
| 6 | The id of an entry is not the expected one ([below](#the-id-check)) | 409 `SIGN_OFF_STALE` for a single unit, or the cause `SIGN_OFF_STALE` for a unit in a multi-unit request. Nothing is stored for that unit (AC16b, AC16f, AB8, AB12) |
| 7 | The content checks: for an `EMPTY` entry `NOT_EMPTY` (the unit has a WO above 0) first, then the fingerprint. Then the other classification checks (period, supplier, rate) | The result of the action, or the cause of the skipped unit |

Check 1 and 2 read the key row without a lock, and the unique index judges the rare race. The server stores the first
result for every success status (200 for reject, confirm empty, revise, and approve, and 201 for submit), in the same
transaction as the writes (R14, S1-R3-F4). A replay of a 201 answers 200 with the stored result. A 4xx or 5xx rolls back
with no key row, so the retry with the same key runs the action again. Two parallel first requests with one key meet at
the unit lock: the second reads the row of the first (check 4). If they do not share a unit, the unique index of the key
makes the second commit fail with P2002, and the service reads the stored row (data.md). The stale empty confirmation
recovery ([Stage computation](#stage-computation)) runs with the locks of check 3, before check 5.

<a id="the-id-check"></a>
**The id check (check 6, R15, R34).** It runs after the stage check (check 5). Each action compares the id of the entry
with one expected row:

| Action | Id in the entry | Expected row | A different id gives |
|---|---|---|---|
| Submit, confirm empty, approve entry `EMPTY` | `lifecycle_id` | The lifecycle id of the unit now ([Stage computation](#stage-computation)), or null for a unit with no row | `SIGN_OFF_STALE` |
| Approve entry `SIGNED`, reject | `maker_sign_off_id` | The active MAKER row of the unit. It stays active in the stage APPROVED | `SIGN_OFF_STALE` |
| Revise | `approver_sign_off_id` | The active APPROVER row of the unit | `SIGN_OFF_STALE` |

The expected row of approve and reject is the active MAKER row, not the lifecycle id of the unit. In the stage APPROVED
the active APPROVER row is the lifecycle id, but the MAKER row is still active (stage row 2). So a new key with the
MAKER id of the approved cycle meets the active APPROVER row that names it at check 5: the cause is
`ALREADY_APPROVED` (S1-R3-F6, S2-R3-F2). A reject with the same id gets `WRONG_STAGE` (the unit is APPROVED). The unit
read at check 5 decides first, so a stale screen that sends a DRAFT unit as a ready entry gets `WRONG_STAGE`, not
`SIGN_OFF_STALE` (AC9). A MAKER id of an earlier cycle (it ended by reject or revise) meets a unit that is
WAITING_APPROVAL again and is not the active MAKER row, so check 6 answers `SIGN_OFF_STALE` (AC16b, AC16j). When the unit
is APPROVED again by a later cycle, check 5 answers `WRONG_STAGE` (AC16j).

**What the stored result holds.** The full response of the first run: the result of each unit, the counts, and the
slugs of the Draft POs that the run created (`draft_po_slugs`). A later delete of a Draft PO does not change it
(S2-R2-F1, AC16c). A skipped unit stays skipped in the stored result. After Purchase or the supplier master fixes the cause, the user opens the dialog again
and sends a new key, so the unit gets approved then (AC16e). The result is bounded: at most 200 units, and the slugs
of the Draft POs of the request, which hold at most one line per WO (a request of several units has at most 2000 WOs,
and one unit has no WO bound, R18).

**A new key for an approved unit.** A new request (another key) for a level-1 sign-off that the active APPROVER row
already approved answers the cause `ALREADY_APPROVED` with the slugs that exist now (check 5). It counts in
`already_approved_count` and adds no Draft PO. The partial unique index on `maker_sign_off_id` still stops a second set
(data.md). Checks 5 and 6 never let a new key approve a unit again after revise and a new submit: the MAKER id of the old
cycle is not the active MAKER row (`SIGN_OFF_STALE` while the unit is WAITING_APPROVAL, `WRONG_STAGE` once it is
APPROVED again).

After a lost response, the screen shows the uncertain-outcome state of DS-M07, and "Kirim Ulang" sends the same body
with the same key ([ui.md](ui.md)). A new dialog open makes a new key.

## WO writer guards

The old writers refuse a WO that has any allocation or is APPROVED. A revision needs the new rule: the quantity of
a WO with allocations may change, down to the allocated quantity that is still held. Each writer changes as follows:

| Writer | Today | Change for a unit of the new flow |
|---|---|---|
| General WO save and reset (`rm-forecast.service.ts:290-291`) | 409 `WORK_ORDER_HAS_PURCHASE_ALLOCATIONS` when any allocation exists | A save below the sum of (allocated − cancelled) answers 422 `WORK_ORDER_BELOW_ALLOCATED`. A save at or above it passes, and the allocations stay. A reset (quantity 0) with any allocation row, also one that is fully cancelled, answers 409. The APPROVED to DRAFT flip of this writer stays. After the item row lock (`lockWritableItem`, `rm-write-eligibility.shared.ts:63`) the writer reads the planning group of the item again. When it differs from the group that chose the unit lock (`lockUnitsOfItemPeriod`, `recommendation-gate.shared.ts:93`), the writer rolls back and answers 409 `RECOMMENDATION_LOCK_SET_CHANGED`. This is the compatible lock of the group move below (S1-R3-F2) <!-- verify: the writer reads the group again today --> |
| Prodev WO upsert (`prodev/work-order/work-order.service.ts:145`) | 409 when the WO is not DRAFT | The revise already set the WOs to DRAFT, so the check passes. The below-allocated rule above applies to the quantity |
| Prodev WO discard (`work-order.service.ts:264`) | 409 when any allocation exists | Unchanged: a WO with an allocation is never discarded (BR16, AC23c). New (PY2, README BR3): after the Projection lock the discard takes the items of its WOs `FOR SHARE`, as the upsert does (`work-order.service.ts:105-109`), and a WO of an item in Trash answers the existing 404 "Work Order Prodev tidak ditemukan" with no write, so a restore brings the WO back. The General save and reset (`lockWritableItem`) and the Prodev upsert already refuse an item in Trash |
| Discontinue save | the stage gate | The same below-allocated rule and the same gate. The save reads `deleted_at` in its item lock step and leaves the row of an item in Trash out of the change set: no create, update, delete, or `skipped` entry (PX2, PY2) |
| Priority write | new | Gate: DRAFT, REVISION_REQUIRED, CONFIRMED_EMPTY. Every WO id must belong to the unit named in the request, checked after the lock, with its version (AB7). The write takes the items of its WOs `FOR SHARE` before the WO rows and answers 404 for a WO of an item in Trash, with no write (PY2, PZ3, README BR3) |
| Planning group move (`item.service.ts:688-757`, a preferred supplier or planning field change) | no WO gate | See the steps below. This adds an edge from `item/` to `forecast/internal/sign-off/` (A14, E8) |
| Supplier `source` change, delete, or restore (`suppliers/supplier.service.ts` and `suppliers/fragrance/fragrance.service.ts`: `update`, `softDelete`, `restore`) | no WO gate | The same steps below, for every item that prefers the supplier (PD1, AC40e, AC40f). This adds an edge from `suppliers/` to `forecast/internal/sign-off/` (A14, E9). The planning group reads only non-deleted suppliers (`rm-planning.item-scope.shared.ts:87-109`), so a delete and a restore can move WOs. The purge of a trashed supplier moves none. The supplier import and the item import (`suppliers/import/bulk/bulk.upsert.ts:68-77`, `item/import/bulk/bulk.upsert.ts:131-143`) change the group too and take the unit locks before their supplier and item locks (PLAN review r2, PE3) |
| Item Trash and restore (`item/item-trash.service.ts:120-186`: `trashItem`, `restoreItem`, `trashItemWithRecipe`, for RM and FG items; the restore rows of the item import, `item/import/bulk/bulk.upsert.ts:286-298`, P2-R5-F2) | no WO gate. The item row lock comes first | The unit content of every scope (General, Prodev, Discontinue) reads only items that are not in Trash (General today, `sign-off-content.shared.ts:87-98`; Prodev and Discontinue, `:100-127`, get the same filter for a unit of the new flow only, plan review r21, PX1; r22, PY1: a legacy unit keeps the read of today, so its sign-off fingerprint does not change), so these writes take the WOs of the item out of their units or put them back. No WO writer changes a WO of an item in Trash, so a restore brings it back (PX2, PY2; the writer rows above). They move no WO. Each takes the unit locks (EXCLUSIVE, ascending key, one set-based query) of every unit that holds a WO of the item, then the item row lock. After the item lock it reads the unit identity of each WO of the item and the month set again: a change of either answers 409 `RECOMMENDATION_LOCK_SET_CHANGED`, because a group move between the first read and the locks puts a WO in a unit that this write did not lock (P2-R5-F1). A WAITING_APPROVAL or APPROVED unit answers 409 `RECOMMENDATION_LOCKED`. A restore that brings back a WO above 0 into a CONFIRMED_EMPTY unit ends its confirmation (`EMPTY_ENDED`, BR14b). This uses edge E8 (A14, AC40g, plan review r4, P2-R4-F1) |

**Planning group move, in steps (S1-R2-F2, S1-R2-F3, R16, PD1).** A group change of an item moves its General WOs of every
month, so it touches many units. The unit locks come before the item row lock, as the group save of Settings does.
One shared helper in `forecast/internal/sign-off/` runs these steps for both writers: the item save and the supplier
write. A supplier write changes the group of every item that prefers the supplier. It takes the domain lock
`SUPPLIER_CATEGORY` first (its service takes it today), then the unit locks, then the supplier row lock, then the item row
locks in ascending id. A write that moves no WO (the group stays, or no WO exists) is never refused.

1. Read, without a lock, the planning group of the item now and the new one, and the set of months in which the item has
   a WO. The affected units are the origin and the destination unit of each of those months. For a supplier write, read
   the items that prefer the supplier, and do this for each of them. When the planning group does not change (for
   example a preferred supplier change inside one group), the set of affected units is empty, and step 2 takes no unit
   lock. The supplier lock and the re-read after the item lock ([Lock order](#lock-order), the Submit and Approve rows)
   still cover the preferred supplier change (plan review r19, PV1).
2. Take the unit locks of all affected units (EXCLUSIVE, ascending key, one set-based query). Then take the supplier row
   lock (supplier write only), then the item row locks.
3. Read the planning group and the set of months of the item again (for a supplier write: the item set too). When the group or the set differs from step 1, the
   lock set is not complete: roll back and answer 409 `RECOMMENDATION_LOCK_SET_CHANGED` (the user repeats the save). A WO
   of a month that the first read did not see can have been created and submitted in between (AC40c). The month set is
   read after the item lock, and a General WO writer holds that lock until its commit, so every committed WO is seen.
4. Refuse when the move carries a WO of a legacy unit that is not finished, or a WO that is APPROVED or holds an
   allocation: 409 `RECOMMENDATION_LOCKED` (A28, AC40d). Such a WO cannot enter a new-flow unit, and the batch approval
   needs a DRAFT WO. The legacy unit finishes in the old flow first.
5. Apply BR3 to every affected unit: 409 `RECOMMENDATION_LOCKED` when any is WAITING_APPROVAL or APPROVED.
6. A destination unit in CONFIRMED_EMPTY ends its confirmation (`EMPTY_ENDED`) only when the moved WO of that unit has
   quantity above 0. A moved WO with quantity 0 leaves it (AC40).
7. Write one `WO_MOVED_OUT` row for the origin unit and one `WO_MOVED_IN` row for the destination unit of each moved
   WO, in the same transaction ([data.md](data.md), AC48). The WO change rows of the move carry the new unit identity
   (A29).

Two moves of one item run one after the other, because both need the item row lock after the same unit locks.
The second move reads the group again at step 3 and answers 409 `RECOMMENDATION_LOCK_SET_CHANGED` when the first
changed it (AC40b). A General WO writer and a move meet at the item row lock too: the writer rolls back when the group
changed after its unit lock (table above), so no WO is written into a unit that the mover did not lock (AB15).

A unit of the old flow keeps every old guard.

## Lock order

The global order of every transaction in this change is:

1. `SUPPLIER_CATEGORY` shared domain lock, as the first statement (`takeSharedDomainLock`).
2. Unit advisory locks (namespace `recommendation_unit`, ascending key, `lockUnits`). EXCLUSIVE for the actions of
   this change, SHARED for the existing writers.
3. Supplier rows `FOR UPDATE`, ascending id (`po.service.ts:1142-1163` locks the supplier before the items on every path).
4. PO rows, ascending id, after the supplier row. The two `lockPurchaseOrder` helpers (Purchase, `purchase-order.shared.ts:777-786`;
   QC, `incoming-arrival.shared.ts:36-43`) take both rows in one `FOR UPDATE OF po, supplier` statement, so the plan audits the
   order they take and makes each one lock the supplier first (plan review r9, P2-R9-F1).
5. Item rows `FOR UPDATE`, ascending id.
6. Warehouse and FG rows, then the period rows `FOR SHARE`.
7. WO rows `FOR UPDATE`, ascending id.

`createDraft` (`po.service.ts:1413`) already runs 1, 2, 3, 5, 7 in this order. The approve takes every supplier, then
every item, then every WO of all its groups once, before it writes any draft. It never calls the draft core in a way
that takes a lock out of this order.

| Action | Locks (numbers of the list) | Check that the lock protects (L233) |
|---|---|---|
| Submit | 1, 2 (one unit), 3 and 5 for the preferred suppliers of the items, 7 | The stage, the fingerprint, and the preferred suppliers (BR5). A preferred supplier change runs under the item row lock (`item-supplier.service.ts:268-306`), so the submit reads it again after the item lock and compares the preferred supplier of each item with the first read (an item to supplier map). A difference answers 409 `RECOMMENDATION_SUPPLIER_CHANGED` (A23, S2-F3, R20) |
| Approve | 1, 2 (all units), 3, 5, 6, 7 | The stage, the fingerprint, the sign-off id, the period, the preferred suppliers, and the reserved quantity. The first read builds the item to supplier map and the supplier set to lock. After the item locks the approve reads the map again and compares each item. A unit with an item whose preferred supplier differs is skipped with `SUPPLIER_CHANGED`, also when the new supplier is already in the locked set (S2-R2-F2, S1-R3-F12, AC55). The other units go on. A single-unit approve answers 409 `RECOMMENDATION_SUPPLIER_CHANGED` |
| Reject and confirm empty | 2, 7 (confirm empty) | The stage and the WO count |
| Revise | 2 (one unit), 3 and 4 `FOR SHARE` for the POs linked to the unit, 7 | The open quantity of each linked line. Receipts and cancels take the PO row, so they wait for the read |
| Priority and WO writers | 2 SHARED, 5 (the General WO writer and the Discontinue save `FOR UPDATE`; the Prodev upsert and discard `FOR SHARE`, after the Projection lock, PY2; the Priority write `FOR SHARE`, PZ3), 7 | The writer gate stage |
| Planning group move (item save, supplier `source` change, delete, or restore; PD1) | 1 (the supplier write already takes it, the item save takes it when it changes the preferred supplier), 2 EXCLUSIVE (every affected unit, one set-based query; none when the group does not change, step 1), 3 (the supplier row, supplier write only), then 5 (the item rows). A read of the group, the item set, and the month set after the item lock; a change answers 409 `RECOMMENDATION_LOCK_SET_CHANGED` | The stages of all affected units, the WOs that the move may carry, and the empty confirmation ([WO writer guards](#wo-writer-guards)). The General WO writer takes 2 SHARED, then 5, then 7, and reads the group again after 5 |
| Draft PO create | 1, 2 SHARED, 3, 5, 7 (existing) | The allocation gate |
| Draft PO replace | 1, 2 SHARED, 3, 4, 5, 7 | See below. Lock 3 is the supplier of the draft and the supplier of the request |
| Draft PO delete | 1, 2 SHARED, 3, 4, 7 | See below |
| Preview | none | A read. The approve checks again under its locks, the 2000-WO bound included. A preview never promises a result |

**Replace and delete (S2-F16).** Today a replace takes unit locks only for the WOs in its request
(`po.service.ts:1806`), and a delete takes the PO lock first (`deleted-draft.service.ts:125`) with no unit lock. Both
change: they read the WO ids of the existing allocations of the PO without a lock, take the unit locks (SHARED) of the
old and the new WOs, then lock the supplier (lock 3, ascending id) and the PO (lock 4, supplier first as
item 4 requires), then read the allocations again. When the second read holds a WO outside the
locked units, the transaction rolls back and answers 409 `STALE_PURCHASE_ORDER_VERSION`. The unit lock before the PO
lock matches the order of `createDraft`. The unit locks of one transaction come from one set-based query in ascending key
(`recommendation-stage.shared.ts:90-94` runs one advisory query per unit today), so two transactions with
overlapping unit sets cannot lock in opposite order (plan review r1, PD2).

**Writers of the data that revise reads (S3-F7).** Revise reads PO status, allocations, cancelled quantity, receipts,
and corrections. The plan task "writer audit" lists every writer with CodeGraph and puts each under the PO row lock.
The audit is complete when a CodeGraph query for every writer of `purchase_orders`, `purchase_order_items`, and
`po_work_order_allocations` returns only the files of this list, and each one takes the PO row lock before it writes.
The known writers: `po.service.ts` (create, replace, cancel; the cancel keeps the running cancel total in the line unit
and derives the item-unit value with the line ratio, A24, BR29, R28), `amend/amend.service.ts`,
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

1. **Structure, then the key** ([order of checks](#replay-and-idempotency), R14, R31). First the checks that need no
   business state: the body is at most 64 KiB (413 `PAYLOAD_TOO_LARGE`), at most 200 units (400), the units have no
   duplicates (400), and the `EMPTY` entries are in one month (400, BR14). Months of the `SIGNED` entries: any. The entry
   kinds are described in [api.md](api.md#approve-body). Then read the key row. A stored row with the same hash returns
   the stored first result at once. No bound that reads the database runs here: the WO bound runs in step 2, on the
   locked data.
2. **Lock, key again, bound, read.** Take the locks as above. Run the key check again under the locks (check 4). Read
   every unit of the request in batch: flow, stage, the latest row, the active rows, the WOs, the items, the supplier
   links, and the reserved quantities. All reads are set-based over the whole request, and every `IN` list runs in chunks
   of 1000 ids (R18). Then check the bound on these rows: a request of several units holds at most 2000 WOs in total over
   the `SIGNED` and `EMPTY` entries (all WO rows of the units, also WOs of quantity 0 that an empty unit can hold, G1), else 422 `RECOMMENDATION_BATCH_TOO_LARGE` and the transaction stores nothing
   (AC54b). A request of one unit has no WO bound, so one large unit always has a way through (S4-R2-F4, A15, AC54). The
   preview runs without locks and reports the same bound on its own read: the approve decides again.
3. **Classify each unit.** The kind of the entry decides the branch. The `EMPTY` branch runs before any check of a level-1 sign-off
   (S1-R2-F6). The first failing check sets the `cause`. The order is the same for every action: the stage, then the id,
   then the content (R34):
   1. `LEGACY`: the unit is of the old flow.
   2. Entry `EMPTY`:
      1. The stage is not DRAFT or REVISION_REQUIRED (after the stale-empty recovery): `WRONG_STAGE`, with the current stage.
      2. The `lifecycle_id` is not the current one: `SIGN_OFF_STALE`.
      3. The unit has a WO above 0: `NOT_EMPTY`. A unit that fails 1 or 2 never gets `NOT_EMPTY` (G3, AC20f).
      4. The fingerprint differs from the empty fingerprint now: `SIGN_OFF_STALE`.
      The unit is then classified as an empty confirmation and goes to step 6.4. It has no lines, no suppliers, and no rate.
   3. Entry `SIGNED`:
      1. The active APPROVER row names the request id as its `maker_sign_off_id` (a new key for an approved sign-off): `ALREADY_APPROVED`.
         Otherwise the stage is not WAITING_APPROVAL: `WRONG_STAGE`, with the current stage.
      2. The active MAKER row has another id than the request: `SIGN_OFF_STALE`. (In the stage WAITING_APPROVAL the
         MAKER row is always active.)
      3. The request fingerprint, the fingerprint now, and the MAKER fingerprint are not all equal: `SIGN_OFF_STALE`.
      4. The period of a WO is finalized: `RM_PERIOD_FINALIZED` (`rm-work-order.shared.ts:77`, `candidates.service.ts:224`).
      5. An item with quantity above 0 has no or two preferred suppliers of its route category: `SUPPLIER_MISSING`
         (`candidates.service.ts:186-193`). The check runs again here because the supplier can change after the submit.
         After the item locks, the preferred supplier of any item of the unit differs from the first read (the item to
         supplier map): `SUPPLIER_CHANGED` (A23, R20). The check compares the supplier of each item, not the membership in the locked set.
      6. A non-IDR supplier line has no valid rate snapshot: `RATE_MISSING`.
4. **Compute the lines** of each passing unit. Line quantity = WO quantity − Σ(allocated − cancelled) over the WO's
   allocations on non-CANCELLED POs (`fetchReservedByWorkOrder`, `po.service.ts:960-979`). This applies to a first
   approval too, so one rule covers BR10 and BR16. A line with quantity 0 or below is not created. A unit whose lines
   are all 0 is still approved (AC23d), and it creates no Draft PO.
5. **Group the lines** (BR9, Q32, Q33): the key is supplier and currency (the currency of the `item_suppliers` link of
   that item and supplier). `SEPARATE` adds the Priority of the WO. Inside a key, the lines go to Draft PO slots:
   one item once per Draft PO, in WO id order. The second WO of the same item takes the next slot, which is a second
   Draft PO of the same key. A slot holds at most 100 lines (`po.schema.ts:193`); the next lines open a new slot in item
   order. The number of slots is the Draft PO count of the preview.
6. **Write**, in this order, all in the one transaction. **The statement rule (R18, D09):** every batch statement runs
   in chunks of at most 1000 rows, the `UPDATE ... FROM (VALUES ...)` included. The number of queries is then
   ceil(rows / 1000) per statement. It depends on the row count only, never on the number of units or of Draft POs. A
   chunk of 1000 rows stays under the parameter limit of PostgreSQL (65535) because no statement binds more than 20
   parameters a row. One unit of 2500 WOs runs a statement of 2500 rows (the WO update, the change rows, the lines, the allocations) in 3 chunks, and a statement of 25 rows (the Draft POs) in 1 chunk (AC54, R33).
   1. The APPROVER rows (one `createMany`: the maker row id, the maker fingerprint; at most 200 rows). `findApproverSnapshot` and
      `findApprovalRateSnapshot` run once per request, not once per WO. The allocation needs the row ids.
   2. **The batch WO approval.** The WOs of the passing `SIGNED` entries **with quantity above 0** only (BR7). A WO with
      quantity 0 stays DRAFT and gets no change row (AC7b). One `FOR UPDATE` read per chunk of ids (ascending id), checked
      against the state read in step 2 (each WO is DRAFT and in its unit). The finalized periods come from one call of
      `lockFinalizedItemPeriods` (`rm-work-order.shared.ts:106`). One `UPDATE ... FROM (VALUES ...)` per chunk sets
      status APPROVED, the approval columns (`approved_by`, `approved_at`, `approved_by_name`, `approved_signature_id`),
      the rate snapshot (`exchange_rate_history_id`), `version + 1`, and `updated_by` = the approver, as the old primitive
      does (`rm-work-order.shared.ts:166`). One `createMany` per chunk writes the `APPROVED` change rows with the same
      `before` and `after` fields as the primitive (`:168-178`) and the unit identity of the WO (A29). The `EMPTY`
      entries write no WO. This replaces the per-WO primitive `approveWorkOrderWithClient`
      (`rm-work-order.shared.ts:131-181`, which reads the period, the WO, the rate, and the approver, and writes one row
      at a time) for this flow. The batch skips the Prodev self-approval guard of that primitive (`:153`, BR21b). The
      revise reset (BR16) puts the approved WOs of a second cycle in DRAFT, so the same code serves it.
   3. **The Draft POs.** The ids and slugs of every Draft PO, line, and allocation are built in memory from the slots of
      step 5. Then one `createMany` per table (`purchase_orders`, `purchase_order_items`, `po_work_order_allocations`,
      `purchase_order_changes`, `recommendation_unit_events`) in chunks of 1000 rows. Each allocation carries
      `recommendation_sign_off_id` and the WO Priority. The draft core checks that the WO is APPROVED
      (`po.service.ts:1199-1204`), so step 2 comes first.
   4. The confirmed-empty rows of the `EMPTY` entries (one `createMany`).
   5. One batched activity log call, after the commit, in the controller (S02).
   The approve writes no `PO_ALLOCATED` change row. The commercial approval of the PO writes it for each
   allocation (`approval.service.ts:88-109`), once, and also writes one `PO_ALLOCATED` unit event per PO and unit. The
   `DRAFT_PO_CREATED` event row (one per Draft PO and unit, with the slug and the supplier name) is written by step 3, so
   the history keeps it after a replace or a delete ([api.md](api.md#history-events)).
7. **Store the result.** The first result and the key go to `recommendation_action_requests` in the same transaction,
   for the success status of the action (200 for approve).

**Bounds that keep one transaction small (S2-R2-F4, R18).** One line comes from one WO, and one WO gives at most one line
per approve (BR11). So Draft POs ≤ lines ≤ WOs. A request of several units has at most 2000 WOs (counted on the data
under the locks, step 2), so at most 2000 lines and 2000 Draft POs, and at most 2 chunks per statement. A single unit has no WO bound (the 413 of review r2 is not
used: a unit that a user cannot split must have a way through). The chunk size fixes each statement size, and the
number of queries is ceil(rows / 1000) for each statement, so a unit of 10 000 WOs runs 10 chunks of each batch
statement in one transaction, and a request never loops over a row with a query. The slot rule of D2 (one item once per
Draft PO) is inside this bound, because a second WO of the same item is a second WO and a second line.

**Draft core.** `createDraft` opens its own transaction and reads supplier, items, units, and allocations for each
draft. The plan splits it into two steps. The prepare step reads and validates all groups at once (suppliers, items,
units, price links, reserved quantities) and builds the Draft PO documents in memory. The write step inserts the prepared
documents, with one `createMany` per table and per chunk of 1000 rows (step 6.3). `createDraft` calls the prepare step and the write step for one
slot. The approve calls each step once for all slots. The statement count depends only on ceil(rows / 1000). The
core skips `assertPurchaseOrderPermission` and skips `syncMasterPrices` (`po.service.ts:1508`): the price comes from the
master price, and the approve never changes a master price.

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

On success the revise ends the two sign-off rows, sets the APPROVED WOs of the unit to DRAFT (clearing the approval
snapshot), writes a `RESET` change row for each of these WOs only, and keeps every allocation. A WO that is already
DRAFT (a quantity 0 WO that no approve touched, AC7b) is not changed and gets no row (AC23k). The next approve approves every WO with quantity above 0 again, so a WO
whose quantity did not change gets a new snapshot (AC23d). The next approve creates lines for WO quantity above the
kept allocated quantity. A WO that stays at its old quantity gets a line for the cancelled quantity again (A8).

## Cutover

| Moment | What happens |
|---|---|
| Deploy (BR20, A20, A27) | Stop API and worker, run the migrations and the backfill script, start the new API ([data.md](data.md#migration-notes)). The legacy set is a union: units with an active sign-off, units that hold a WO that BR30 counts as released, and units that hold any APPROVED WO or any allocation at the cutover. So a unit whose maker revoked while its WOs stayed APPROVED (wo-signature BR23) is legacy, and no APPROVED WO enters the new flow (S1-R2-F1, AC27d). Wo-signature BR30 stays per WO inside the old flow |
| Activation (S1-R2-F14, R17) | The backfill script takes the release setting row lock first and ends at once when `approval_released_at` exists, so a second run after the release changes nothing (AC27f). Otherwise it stores the last legacy units and `approval_released_at` in one transaction, and every statement keeps the guard. Until the value exists, every endpoint of this module answers 503 `RECOMMENDATION_NOT_RELEASED`, so a half-filled legacy set is never used |
| Read | A unit in the legacy table has `flow = LEGACY`. The old endpoints and the old stages answer it. The new endpoints answer 409 `RECOMMENDATION_LEGACY_UNIT` |
| Old endpoint on a new unit | 409 `RECOMMENDATION_FLOW_UNIT` ([below](#old-endpoints-on-a-new-flow-unit)) |
| Legacy closing (BR27) | A legacy unit is finished when every WO of it has the sum of (allocated − cancelled) equal to its quantity (quantity 0 counts as finished). Every old endpoint checks the unit of its own WO: it works only for a legacy unit that is not finished, else 409 `RECOMMENDATION_LEGACY_CLOSED`. The check is one query over `recommendation_legacy_units`, the WOs, and the allocations, on each request that writes, under the unit lock and before the write, in batch for a bulk request. A replay of a stored key ("Tambah ke PO", `candidates.service.ts:104-108`) is not a write: the key keeps only the request hash and the PO reference (`draft-request.shared.ts:38-54`), so the replay returns the current detail of that PO, as the existing contract does, and writes nothing (S11). It never answers `RECOMMENDATION_LEGACY_CLOSED`. A lost reply of the request that finished the unit therefore gets that PO back. No status is stored. The six old keys leave the registry in a later chore (Q38) |

The helper `resolveUnitFlow` reads the table for many units in one query. A legacy unit never moves to the new flow.

### Old endpoints on a new-flow unit

These old endpoints call `resolveUnitFlow`: the maker sign and revoke and the approver sign and revoke
(`forecast/rm/sign-off/sign-off.route.ts:14-20`, `prodev/sign-off/sign-off.route.ts:15-21`), the `approvers` read
(`candidates.route.ts:52-54`), the WO approve, the correction, and the add-to-draft endpoints. They call it after the
unit lock. The `approvers` read has no lock and reads the table once. For a per-unit endpoint, a new-flow unit answers 409 `RECOMMENDATION_FLOW_UNIT` (BR21, AC28, AC45). A bulk row fails with the
same code. A finished legacy unit answers 409 `RECOMMENDATION_LEGACY_CLOSED` (BR27, AC27c). The same applies to the
Forecast RM routes `POST /workorder/:item_id/approve` and `PUT` and `DELETE` `/workorder/:item_id/correction`
(`rm-forecast.route.ts:113-134`). The `approvers` read is a collection, not a per-unit call (S3-R3-F6, R25): it answers
200 with the boxes of unfinished legacy units only, omits a new-flow unit and a finished legacy unit, and returns an
empty list when none is left (AC27e). It never answers 409. The unit read of a legacy unit adds `legacy_finished`, so the
screen hides the old actions of a finished unit (AC59). The keys stay as they are ([api.md](api.md#legacy-endpoints)).
The read `GET candidates/<category>` is a read of totals, not a per-unit action, so it never answers 409, and the retirement
chore keeps it (R36). It answers 403 to a token that holds only old candidate keys when the category has no unfinished
legacy unit, and 200 with the totals to a holder of `forecast:rm:submit` or `forecast:rm:approve` (AC28d).

**Mixing the two flows (S2-F10, BR28).**

- `findMergeDrafts` (`candidates.service.ts:581-582`, `suppliers.service.ts:39-45`) skips a Draft PO that holds a line
  with a Recommendation allocation. The legacy add-to-draft never appends to a draft of this flow, and the supplier
  comparison does not offer it.
- The draft create and replace refuse an allocation of a new-flow WO that the PO does not hold yet, or a higher quantity (409
  `RECOMMENDATION_FLOW_UNIT`). A replace that keeps every Recommendation allocation unchanged passes and copies
  `recommendation_sign_off_id` and `work_order_priority`. A replace that drops or lowers one answers 409
  `RECOMMENDATION_ALLOCATION_LOCKED` (`po.service.ts:1928-1937` deletes all allocations today). Purchase deletes the
  whole draft with a reason to release them (BR17). The delete writes `DRAFT_PO_DELETED` event rows with the reason.
- **One allocation per Recommendation line, and no other allocation in the draft (S1-R2-F10, S2-R2-F9, S2-R3-F11, R10,
  R23).** A line that holds a Recommendation allocation holds no other allocation, on every path that changes a Draft
  PO: the replace refuses a request that adds an allocation of any other WO, also a legacy WO, to such a line. It
  answers 409 `RECOMMENDATION_ALLOCATION_LOCKED` (AC41b, AB14). The same holds for a **new line** of that draft: a draft
  that holds any Recommendation allocation refuses an allocation of a legacy WO on every line, new or old
  (README A16, AC41c). A new line with a manual quantity and no allocation is allowed. Otherwise the BR26 exception
  would reach a legacy quantity in a draft of this flow.
- A replace keeps the `DRAFT_PO_CREATED` event rows as they are (the original time). The replace writes no new
  creation event for a kept allocation (AC47).
- **BR26, both sides (S2-F8).** The replace call (`po.service.ts:1878-1883`) and the amend call (`amend.service.ts:176`)
  pass `assertNoActivePoLineForItem` only the item ids of lines that hold no Recommendation allocation. The search of
  the other POs ignores lines that hold one. AC34b covers both.

## Kandidat WO totals (A19)

For a unit of the new flow the Kandidat WO read returns per item and month the approved quantity, the sum of
(allocated − cancelled), and the remaining quantity. The scope is every WO that is APPROVED or holds an allocation,
whatever its status now (S4-R2-F9, R12). A WO that is APPROVED counts with its quantity. A DRAFT WO of a revision that
holds an allocation counts with its (allocated − cancelled) in the approved and the allocated sums, so its remaining
quantity is 0 until the next approve. The totals do not drop during a revision (AC49). The read does not drop a fully
allocated WO for these units (`candidates.service.ts:360-370` drops them for the old flow). Legacy units keep the old
rows and the old drop.

## PO cancel and the allocation unit (A24)

An allocation stores `allocated_qty` and `cancelled_qty` in the unit of the item. A PO line has its own unit and a
frozen ratio `item_unit_ratio_n / item_unit_ratio_d` (the item quantity of one line unit, `schema.prisma:2171-2173`). The
cancel of a PO line (`po.service.ts:1634-1700`) takes the allocation cancel `cancel_qty` in the line unit. Today it
compares it with `allocated_qty` and adds it to `cancelled_qty` without a conversion. The user decided to fix this on
this branch (Q40, BR29, D9). The change has eight parts:

1. **The running total (R28).** Each allocation keeps `cancelled_line_qty`, the running total of its cancels in the line
   unit ([data.md](data.md#data-rules)). The cancel does not convert and round each cancel on its own: that would add a
   rounding error at every cancel. It adds the allocation `cancel_qty` to `cancelled_line_qty` first.
2. **The conversion.** The cancel converts the new total with the exact helpers of `@erp/shared/lib/unit-ratio`
   (`quantityInItemUnit`, `compareRatio`, 1 for a line without a ratio). It rejects the cancel when the exact converted
   total is above `allocated_qty` (a compare of two exact ratios, never of rounded values). Otherwise it stores
   `cancelled_line_qty` = the new total and `cancelled_qty` = the converted total rounded half up to 2 decimals. When
   the total equals the line equivalent of the allocation, `cancelled_qty` is `allocated_qty`. The rounding of one
   step never feeds the next step, and a rounded value never exceeds `allocated_qty` because `allocated_qty` has 2
   decimals.
3. `assertCancellationDistribution` keeps comparing the sums in the line unit (the item `cancel_qty` is in the line
   unit too).
4. **The web dialog (G2).** The cancel dialog (`cancel-dialog.tsx:54-69`) today fills the buckets from `active_qty`,
   which is in the item unit. A conversion of that rounded value back to the line unit loses the residue of a stepwise
   cancel. So the PO response adds `allocations[].active_line_qty` (item `allocations` of `po.service.ts:255`), the
   remainder in the line unit: `max(0, floor2(allocated_qty × d / n) − cancelled_line_qty)`, with the exact helpers of
   part 2 and `floor2` = round down to 2 decimals (README A31). `distributeAllocationFirst` fills the buckets from
   `active_line_qty`, so the bucket and the remainder are in one unit and the dialog never converts. The response
   `active_qty` stays in the item unit.
5. **The check order (G4).** The cancel checks the permission, then `expected_version`, then the status of the PO. Today the
   status check (`po.service.ts:1586-1590`, 400) runs before the version check (`:1591`, 409). A cancel can end the PO
   in `CANCELLED`, which is not a mutable status, so a resend of a cancel whose answer was lost would get 400 and the
   dialog could not tell it from a refusal. With the version first, the resend gets 409 `STALE_PURCHASE_ORDER_VERSION`
   and the dialog reloads the PO (AC62).
6. **The data repair.** Migration C repairs every stored allocation `cancelled_qty` once ([data.md](data.md#migration-notes)).
   The old writer stored each cancel as sent, so the stored value is the old running total in the line unit: migration B
   copies it to `cancelled_line_qty`, and C derives `cancelled_qty` from it by the rule of part 2. It runs before the new
   API starts, so no stored value is converted twice, and the new writer keeps both columns together. It raises when a
   repaired value would exceed `allocated_qty`. It stores the old and the new value in `po_allocation_cancel_repairs`,
   which holds no FK, so a later delete of the allocation is never blocked (R30).
7. **The manual bound (PY3, Q-R23b).** A partial cancel rejects a `manual_cancel_qty` above the manual part that the
   line still holds, `manual_qty − (cancelled_qty − Σ cancelled_line_qty)` in the line unit, with 422 `VALIDATION_ERROR`
   before any write. A negative value (old data) counts as 0, so a cancel charged to the allocations still works. No
   stored value changes; the rehearsal on a production dump counts and lists these lines.
8. **The close (Q-R23a).** A cancel whose `cancel_qty` takes the whole open remainder of the line closes the line. The
   server splits it across the allocations by the exact conversion of part 2, allocation first, without the rounded
   bound `active_line_qty`. So a line can always be closed.
   - **Order.** The stable allocation order is `created_at`, then `id`. The PO read (`resolveDetail`) and the cancel
     (`cancelPurchaseOrder`) both read the allocations in this order, so a partial cancel and a close charge the same
     WO first.
   - **Payload.** The request may send an empty split (`allocation_cancellations: []`, `manual_cancel_qty: 0`), and
     the server derives the split. A non-empty split must still add up to `cancel_qty` (part 3). The web dialog sends
     the empty split for a close, never the whole close on the manual bucket. It keeps zero buckets in the form and
     leaves each zero allocation entry out of the body, so the schema minimum of 0.01 per entry stays.
   - **Storage.** The allocation part is the exact line remainder of all allocations, rounded half up to 2 decimals
     and at most `cancel_qty`; the manual part takes the rest. The server walks the allocations in the stable order.
     Each allocation whose exact line remainder fits in the part left is closed; the first one that does not fit takes
     the exact part left, and the walk stops. Each closed allocation stores `cancelled_qty = allocated_qty`, so its
     `active_qty` and `active_line_qty` are 0. Each allocation of the walk adds to `cancelled_line_qty` its share at 2
     decimals: the largest-remainder method over the exact fills, ties in the stable order, so the shares add up
     exactly to the allocation part. For a closed allocation `cancelled_qty` is not derived from `cancelled_line_qty`,
     and the bound of part 2 applies to a partial cancel only. The allocation that the walk fills in part keeps the
     rule of part 2.
   - **Readers.** No reader derives `cancelled_qty` of a closed allocation again from `cancelled_line_qty`.
     `active_line_qty` (part 4) gives 0, because the share is at least `floor2` of the exact remainder. The manual
     part of part 7 reads the sum of `cancelled_line_qty`, which grows by the allocation part. The amend cut reads the
     larger of the stored `cancelled_qty` and the rounded-up exact cancel, so a closed allocation takes no cut. Migration
     C and the rehearsal run on data from before the first close.

   Example: a line of 0.02 unit at 3/2 kg per unit with three allocations of 0.01 kg has `active_line_qty` 0 on each.
   The close of 0.02 unit stores `cancelled_qty` 0.01 kg on each allocation and `cancelled_line_qty` 0.01, 0.01, 0.00
   unit in the stable order (each exact remainder is 0.00666…). A partial cancel of 0.01 unit on the same line is
   refused: in an allocation bucket by part 2 (exact 0.015 kg > 0.01 kg), in the manual bucket by part 7 (manual
   part 0).

Example 1: an allocation of 200 PCS on a line of 2 ROLL, ratio 100 PCS per ROLL. A cancel of 1 ROLL stores
`cancelled_line_qty` 1 and `cancelled_qty` 100 PCS, and a second cancel of 1 ROLL stores 2 and 200 PCS (AC23f). The old
writer stored 1 and then 2, a ROLL count in a PCS column. The floor of BR16 is 100 PCS after the first cancel. The revise
check reads the PO line open quantity in the line unit, and the floor reads the allocation in the item unit, so each
check uses one unit.

Example 2, a fractional ratio: an allocation of 2.00 kg on a line of 3 ROLL, ratio 2/3 kg per ROLL. Three cancels of 1
ROLL store the running totals 1, 2, 3 and `cancelled_qty` 0.67, 1.33, 2.00 (the exact values 0.666…, 1.333…, 2). The
third cancel passes. A rounding of each cancel would store 0.67, 1.34, 2.01, and the third would fail (AC23j).

Example 3, the dialog with a fractional ratio (AC23l). An allocation of 1.00 kg on a line of 3 ROLL, ratio 1/3 kg per
ROLL. The first cancel of 2 ROLL stores `cancelled_line_qty` 2 and `cancelled_qty` 0.67. The response then holds
`active_qty` 0.33 and `active_line_qty` 1 (`floor2(3) − 2`). A conversion of `active_qty` gives 0.99 ROLL and would
leave 0.01 ROLL that the dialog cannot cancel. With `active_line_qty` the second cancel takes the full 1 ROLL and
stores `cancelled_qty` 1.00. A second case: 0.01 kg on 3 units, ratio 1/300, after a cancel of 1 unit: `cancelled_qty`
0.00 (0.0033 rounds to 0.00) and `active_line_qty` 2. A third case: totals of 2.99 ROLL give `cancelled_qty` 1.00 (0.9967
rounds to 1.00), `active_qty` 0, and `active_line_qty` 0.01, so the 0.01 ROLL that is left stays
cancellable in the line unit although `active_qty` is 0.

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
| `suppliers/` | `forecast/internal/sign-off/` | The same gate for a supplier `source` change, delete, or restore (A14, PD1) | edge E9, new |
| `purchase/po/` delete and detail | `forecast/internal/sign-off/` | Reason rule BR17, `source_units`, the `DRAFT_PO_DELETED` event rows | edge E2 |
| `purchase/po/approval/` | `recommendation_unit_events` | The `PO_ALLOCATED` event row at the commercial approval | Prisma write in the same transaction. No import from `forecast/` |
| every signed endpoint | `lib/idempotency.ts` | `hashRequest`, `assertSameRequest` for the action request rows | existing primitive |

`purchase/po/candidates/` keeps its edges E2 and E3 for the old flow.
