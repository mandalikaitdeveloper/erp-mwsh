# Purchase — Draft PO flexibility — Flows

Changed by [draft-move-panel](../draft-move-panel/flow.md) (2026-12-31): a supplier change can move a part of a quantity, and side
panels replace the pages "Ganti Supplier", "Gabung Draft", and "Pisah Draft". That file holds the flow of the move.

Status of every item: `implemented` on `feature/purchase-draft-flexibility` ([plan](../../../plans/2026-12-29-purchase-draft-flexibility.md), records T70). Rules: [README](README.md). Endpoints: [api.md](api.md). Fields: [data.md](data.md).
Screens: [ui.md](ui.md). PU1 flows: [draft-po-management flow.md](../draft-po-management/flow.md).

## Status lifecycle

The PO statuses do not change (`schema.prisma:58-65`). Every PU2 action starts and ends on `DRAFT`. A merge removes the other
drafts through the existing draft delete path (with its audit row); a split and a line move create new `DRAFT` POs.

```mermaid
stateDiagram-v2
    [*] --> Draft: create, Recommendation approve, split part, line move (new target)
    Draft --> Draft: supplier change, merge (main draft), split (origin), line move (origin or target)
    Draft --> [*]: merge (other drafts), deletion audit "Digabung ke main"
    Draft --> WaitingApproval: submit (PU1, unchanged)
    WaitingApproval --> Draft: request correction (PU1, unchanged)
```

| Transition | Who | Guard | Side effects | Status |
|---|---|---|---|---|
| DRAFT → DRAFT (supplier change, whole draft) | Staff Purchase | `:write` of the old and the new category; `expected_version`; `DRAFT`; active supplier linked to every line; note | prices per BR3, currency, totals, terms amounts; version + 1; `SUPPLIER_CHANGED` row; unit events; activity log | implemented |
| DRAFT → DRAFT and new DRAFT (line move) | Staff Purchase | as above, plus the target rules (BR2, BR7, BR22) | lines and allocations move; origin and target rows `SUPPLIER_CHANGED`; `DRAFT_PO_CREATED` for a new target | implemented |
| DRAFT × n → one DRAFT (merge) | Staff Purchase | `:write`; every `expected_version`; BR7, BR22; at most 100 result lines | main draft: lines, header of the main, terms recomputed, `DRAFT_MERGED`; other drafts: deletion audit and delete; unit events | implemented |
| DRAFT → DRAFT and new DRAFT × k (split) | Staff Purchase | `:write`; `expected_version`; BR11 sums; BR19 rules on every result | origin and new drafts rows `DRAFT_SPLIT`; unit events `DRAFT_PO_SPLIT`, `DRAFT_PO_CREATED` | implemented |

## Lock order

Every PU2 write uses the global lock order of the Recommendation change
([recommendation-approval flow.md → Lock order](../../forecast/recommendation-approval/flow.md#lock-order)) and the steps of
the draft delete. One helper takes the steps for the three actions: `lockDraftActionResources`
(`apps/api/src/modules/application/purchase/po/draft-action/draft-action.locks.shared.ts`). The caller runs it inside its
action transaction, after the key row.

1. `SUPPLIER_CATEGORY` shared domain lock (`takeSharedDomainLock`). It is the first statement of the helper (D14). Then the
   slug check: a slug that does not exist answers 404 before any row lock. Then the `:write` key of the category of each
   draft (S05, 403).
2. Read the WO ids of every allocation of the touched drafts without a lock. Take the unit advisory locks in one ascending
   order (`lockUnitsOfWorkOrderIds`): EXCLUSIVE on a legacy unit, SHARED on a new-flow unit (L660).
3. Supplier rows `FOR UPDATE`, ascending id: the suppliers of the touched drafts and the new supplier of a supplier change.
4. PO rows `FOR UPDATE`, ascending id (`lockPurchaseOrder`, supplier first): every touched draft, including the target draft
   of a line move. Then the status and the `expected_version` of each draft (BR17).
5. Item rows `FOR UPDATE`, ascending id, and every `item_suppliers` row of these items (all suppliers) `FOR UPDATE`, in item
   and row order (`lockDraftResourceSet`, `po.service.ts`).
6. WO rows `FOR UPDATE`, ascending id (`lockWorkOrders`).
7. Read the allocations again. A WO or a unit that step 2 did not see rolls back with 409 `STALE_RM_WORK_ORDER`
   (the draft delete rule); the user repeats the action. The helper then reads Σ(allocated − cancelled) per WO for the sum
   guard of BR12.

A draft that existed at the slug check of step 1 and is gone when its row lock comes was removed by a parallel merge, split,
or delete. The helper answers 409 `STALE_PURCHASE_ORDER_VERSION` with `details.slugs` of the vanished drafts, not 404: the
user saw an old state. The helper bounds the draft set to 11 (a merge of 10 drafts, or a line move with its target).

| Check | Protected by (L233) |
|---|---|
| Status `DRAFT` and `expected_version` of each touched draft (BR17) | PO row lock, step 4 |
| Supplier active and linked (BR3, BR5) | supplier row lock and the link rows `FOR UPDATE`, steps 3 and 5 |
| WO total equal (BR12) and the WO cap | WO row locks, step 6; sums read after step 7 |
| No new allocation in a unit under approval | unit locks, step 2 (SHARED on a new-flow unit): an approve or revise of the unit (EXCLUSIVE) waits |
| One active PO per item per month (BR19, S4-1 BR11) | item row locks, step 5 (the S4-1 rule reads under them) |
| `PAID` term guard (BR7) | PO row lock: a payment writer locks the PO row first (`po.service.ts:58-71`) |

## Idempotency in the action transaction

```mermaid
sequenceDiagram
    actor U as Staff Purchase
    participant W as apps/web (action page)
    participant A as apps/api (po flexibility service)
    participant D as Postgres
    U->>W: Ganti Supplier, Gabungkan, or Pisahkan
    W->>A: POST (expected_version, ..., idempotency_key)
    A->>D: read purchase_order_action_requests by scope and key (no lock)
    alt row with the same hash
        A-->>W: 200 stored response, replayed true
    else row with another hash
        A-->>W: 409 IDEMPOTENCY_CONFLICT
    else no row
        A->>D: $transaction: insert the key row (response null)
        A->>D: locks 1 to 7
        A->>A: checks: status, versions, permissions per category, rules, blockers
        A->>D: writes: lines, allocations, headers, totals, terms, versions
        A->>D: history rows, unit events, deletion audits (merge)
        A->>D: check the WO sums again, then set response on the key row
        A-->>W: 200 response, replayed false
        A->>A: logActivity after the commit (S02)
    end
```

- The key lookup runs first, before every state check (L232, L578), so a resend after the drafts changed still returns the
  first result.
- A parallel first request with the same key waits at the key insert (unique index) until the first transaction ends. After a
  commit it gets P2002, rolls back, and re-reads the row by scope and key (L393): same hash → the stored response; another
  hash → 409. After a rollback it runs as a first request.
- A refusal (403, 404, 409, 422) rolls the whole transaction back with no key row, so a resend with the same key runs the
  checks again (recommendation flow → Replay and idempotency). The page renews the key only after the user changes an input
  (ui.md U10).
- The previews run the same checks without the key row, without locks, and without writes. The write repeats every check
  under the locks; a preview result is only a hint.

## Supplier change

```mermaid
sequenceDiagram
    actor U as Staff Purchase
    participant W as apps/web
    participant A as apps/api
    participant D as Postgres
    U->>W: choose lines, supplier, target, note
    W->>A: POST /:slug/supplier-change/preview (each input change)
    A-->>W: 200 lines, totals, targets, blockers, warnings
    U->>W: Ganti Supplier
    W->>A: POST /:slug/supplier-change
    A->>D: key row, locks 1 to 7
    A->>A: whole draft or line move? target NEW or EXISTING?
    A->>A: price per line: link price when link currency = draft currency and price above 0, else 0 (BR3)
    A->>D: whole draft: update supplier, currency, line prices, totals, terms amounts, version
    A->>D: line move: move lines (and their allocations) to the target or a new draft, recompute both drafts
    A->>D: SUPPLIER_CHANGED row per touched draft (reason = note), unit events per unit
    A-->>W: 200 origin, target
```

1. Whole draft (BR1): the draft keeps its slug, lines, quantities, allocations, Priority snapshots, manual Priority, notes,
   and history. `currency` becomes the new supplier currency; the exchange rate follows the existing rate rule of a new draft
   in that currency (`assertPurchaseExchangeRate`). Category and keys follow the new supplier (BR6).
2. Line move (BR2): each moved line keeps its slug, quantity, allocations, `manual_qty`, `manual_reason`, and notes. On a
   target that holds a line with the same item and unit, BR22 and BR24 decide (join or refuse), as in a merge. A new target
   draft copies the origin header except supplier, currency, rate, and charges (a new draft starts without charges, the PU1
   create default); its terms are recomputed from the origin percents.
3. `item_suppliers` never changes (BR4). The draft PO number series follows the category at approval (BR6;
   `approval.service.ts:82`).

## Merge

```mermaid
sequenceDiagram
    actor U as Staff Purchase
    participant W as apps/web
    participant A as apps/api
    participant D as Postgres
    U->>W: pick drafts and the main draft
    W->>A: POST /merge/preview
    A-->>W: 200 drafts, differences, result, blockers
    U->>W: Gabungkan, then confirm
    W->>A: POST /merge
    A->>D: key row, locks 1 to 7 (all drafts)
    A->>A: BR7 checks, BR22 per item and unit, 100-line bound
    A->>D: move lines of the other drafts to the main draft (join per BR24 or same WO)
    A->>D: main draft: header of the main, charges of the main, terms recomputed, totals, version
    A->>D: DRAFT_MERGED row on the main draft
    A->>D: each other draft: deletion audit (reason Digabung ke main, merged_into), then delete
    A->>D: unit events DRAFT_PO_MERGED per removed draft and unit
    A-->>W: 200 main, removed
```

- Line placement: a line whose item and unit is not on the main draft moves with its slug. Two lines with the same item and
  unit: manual + manual or manual + WO join (BR24); two allocations of different WOs refuse (BR22); two parts of the same WO
  with the same sign-off and Priority join into one line and one allocation (data.md → Allocation invariants).
- The other drafts go through the delete path of `deleteDraftWithUnits` without its `DRAFT_PO_DELETED` event and without the
  Recommendation reason rule (no allocation is released, README Actors); a shared internal helper serves both.
- The terms of the main draft keep their percents and due dates; the amounts follow the new supplier payable
  (`purchase-order.shared.ts:815`, BR8).

## Split

```mermaid
sequenceDiagram
    actor U as Staff Purchase
    participant W as apps/web
    participant A as apps/api
    participant D as Postgres
    U->>W: enter Draft asal and part quantities (or kind PRIORITY)
    W->>A: POST /:slug/split/preview
    A-->>W: 200 drafts, blockers
    U->>W: Pisahkan
    W->>A: POST /:slug/split
    A->>D: key row, locks 1 to 7
    A->>A: BR11 sums per line, unit precision, BR19 on every result
    A->>D: create the new drafts (origin header copy), move or divide lines (BR14 order)
    A->>D: divide allocations: a part gets its own allocation row of the same WO, sign-off, and Priority
    A->>D: DRAFT_SPLIT rows, unit events DRAFT_PO_SPLIT and DRAFT_PO_CREATED
    A-->>W: 200 origin, created
```

- Dividing a line (BR14): the allocated quantity goes to the parts first, in part order (the origin "Draft asal" counts as
  part 0), then the manual quantity; each part with manual quantity copies `manual_reason`. A line with several legacy
  allocations divides them in allocation creation order.
- A divided line in the origin keeps its slug; each part gets a new slug.
- `kind = PRIORITY`: the NON_PRIORITY lines move whole to one new draft (BR13, ASSUMPTION-2).
- Each new draft copies the origin header: rate, PO date, ETA, notes, VAT choice, every charge row (FIXED amounts included),
  and the percents and due dates of the terms; the amounts follow the new lines (D11, README → Release note item 3).

## History rows and unit events

| Writer | `PurchaseOrderChange` type (on) | Unit event | Status |
|---|---|---|---|
| Supplier change, whole draft | `SUPPLIER_CHANGED` (the draft) | `DRAFT_PO_SUPPLIER_CHANGED` per unit of its allocations | implemented |
| Line move | `SUPPLIER_CHANGED` (origin and target) | `DRAFT_PO_SUPPLIER_CHANGED` per unit of the moved allocations; `DRAFT_PO_CREATED` per unit for a new target | implemented |
| Merge | `DRAFT_MERGED` (main draft) | `DRAFT_PO_MERGED` per removed draft and unit | implemented |
| Split | `DRAFT_SPLIT` (origin and each new draft) | `DRAFT_PO_SPLIT` per unit of the origin; `DRAFT_PO_CREATED` per new draft and unit | implemented |

All rows are written in the action transaction (S02, BR15, BR16). A manual draft without allocations writes no unit event.

## Failure paths

| Failure | Answer | Data effect |
|---|---|---|
| A refusing blocker (BR5, BR7, BR11, BR13, BR19, BR22) | 422 `PO_ACTION_BLOCKED` with every cause | none (rollback) |
| A stale version, or a draft that left `DRAFT` | 409 `STALE_PURCHASE_ORDER_VERSION` or 422 "Hanya draft yang dapat diganti" | none |
| A draft that a parallel action removed while its row lock waited | 409 `STALE_PURCHASE_ORDER_VERSION` with `details.slugs` | none |
| A unit or WO set that changed between step 2 and step 7 | 409 `STALE_RM_WORK_ORDER` | none |
| A legacy WO meets a Recommendation allocation | 409 `RECOMMENDATION_ALLOCATION_LOCKED` | none |
| A WO sum that differs after the writes (a defect guard) | 422 `PO_ACTION_BLOCKED` `QUANTITY_MISMATCH` | none |
| A unique violation on the new allocation key | 409 `RECOMMENDATION_ALLOCATION_LOCKED` (mapped through `prisma-errors.ts`) | none |
| A lost answer | the page shows DS-M07; "Kirim Ulang" replays the key | one effect at most |

## Jobs and cross-module calls

| Name | Queue (`src/config/queue.ts`) | Trigger | Lock / idempotency key | Retry | Status |
|---|---|---|---|---|---|
| none | – | PU2 adds no job (README C9) | – | – | – |

| Caller → callee | Call | Rule | Status |
|---|---|---|---|
| `purchase/po` flexibility service → `recommendation_unit_events` | direct write of event rows in the action transaction, as the draft delete does (`deleted-draft.service.ts:227-234`) | BR16 | implemented |
| `purchase/po` flexibility service → draft delete helper | shared internal helper with the merge option (no `DRAFT_PO_DELETED`, merge reason) | BR8 | implemented |
| `forecast/rm` read → its own read of `rm_work_orders`, `po_work_order_allocations`, `purchase_orders` | `fetchItemWorkOrderUnboughtMap` beside `fetchItemWorkOrderPoGapMap` (`rm-open-po.shared.ts`), one statement per page | BR25, BR26 | implemented |

## Deploy checks

Run read-only on a fresh production dump before release; the plan records the counts ([data.md → Migrations](data.md#migrations)).
T69 ran checks 1–3 on the three organization clones; every check passed (results: [README → Release note](README.md#release-note)).

1. Lines with two or more Recommendation allocations → 0 (else the new unique index fails).
2. Row counts of `po_work_order_allocations`, `purchase_order_changes`, `recommendation_unit_events` before and after → equal.
3. Drafts per supplier, drafts with the same item in several drafts, drafts with a `PAID` term (to measure at plan).
4. Deploy the API and the web together (api.md → Contract compatibility: the unit history event enum).
