# 0025 Item stock reservations and opname shortages

Amended on 2026-12-05 by [ADR 0027](0027-item-stock-return-condition-and-documents.md) (Proposed, S7e): D3 covers GOOD, REJECT, and RETURN again; HOLD stays not reservable. REJECT and RETURN show `Sisa` instead of `Tersedia`.

Status: Accepted (user start bundle, 2026-12-03; re-confirmed by the user on 2026-12-04 for S7c v2). S7c v2 narrows two decisions: D3 covers GOOD only (REJECT reservations move to item-stock README Follow-up 3), and D8 creates item documents only, with `stock_domain` as the marker of old documents (README BR49). S7c1 implements D1–D3 and the transfer part of D8; S7c2 implements D4–D7. This ADR revises ADR 0023 Decision 4 for S7c item reservations. It also records the Warehouse-wide freeze across item and legacy stock domains. ADR 0023 remains Accepted outside the bounded S7c item-reservation revision.
Module docs: [item-stock](../modules/warehouse/item-stock/README.md), [data](../modules/warehouse/item-stock/data.md), [api](../modules/warehouse/item-stock/api.md), [flow](../modules/warehouse/item-stock/flow.md).

## Context

ADR 0023 defines one live balance per item, Warehouse, and condition. It defines GOOD-only reservations and requires `reserved_qty <= qty`. It defers reservation storage until the first reserving flow. It also requires a Warehouse freeze, count snapshot, and posted difference for item stock opname.

S7c discovery authorizes reservation at transfer draft creation, atomic create/edit checks, release on cancellation or Send, no expiry, and separate GOOD and REJECT reservations. It also authorizes an opname to compare physical GOOD count with frozen on-hand including bookings, retain bookings when posted stock falls below them, warn users with access to affected transfers, and block progression. The user rejects automatic reservation reduction, release, and reallocation.

Current `ItemStockBalance` stores only `qty` (`apps/api/prisma/schema.prisma:3999-4014`). The current ledger locks Warehouse, items, then balance rows (`apps/api/src/lib/item-stock-ledger.ts:5-9,76-97,135-164`). The old transfer reserves nothing before Send and posts only prepared quantity at Send (`docs/modules/warehouse/transfer/flow.md`, lifecycle; `apps/api/src/modules/application/warehouse/transfer/transfer.service.ts:528-543`). Existing item-opname code does not yet exist; legacy SO locks its Warehouse and seeds GOOD monthly stock (`apps/api/src/modules/application/warehouse/stock-opname/count/count.service.ts:19-21,35-79`).

## Decision proposal

1. Keep one live `ItemStockBalance` per item, Warehouse, and condition. Add `reserved_qty` as a stored aggregate. Keep `qty` as physical on-hand. Both values are nonnegative; FG values are whole. Do not constrain reservations to on-hand.
2. Reserve the requested amount on item transfer draft creation. Reject the whole create or edit if its resulting reservation cannot be fully held. Re-size reservations atomically on draft edits. Cancel and Send release the reservation once. Send requires prepared quantity not to exceed the remaining reservation, posts the prepared amount from the source to the existing `IN_TRANSIT` Warehouse, and releases the unprepared remainder in the same transaction. Do not expire bookings automatically.
3. Store GOOD and REJECT reservations separately. Compute each condition's `available_qty = max(qty - reserved_qty, 0)` and `shortage_qty = max(reserved_qty - qty, 0)`. HOLD is not reservable. These derived values avoid negative availability while preserving a distinct deficit.
4. At SO start, freeze one STANDARD Warehouse under an exclusive Warehouse lock. Snapshot GOOD on-hand at a cutoff instant, including booked goods. Include active items of Warehouse type and cross-type items with any nonzero balance. A manual addition before approval uses the same frozen GOOD cutoff value, or zero. Post `counted_qty - system_qty` as a GOOD movement linked to the opname.
5. If SO posting makes aggregate reservation exceed on-hand for a key, retain all reservations and hold every unsent transfer that contributes to that key. The user selected this scope for S7c, including `DRAFT`, `PACKING_LIST`, `PREPARED`, `PENDING_SEND_APPROVAL`, and `READY_TO_SEND`. Show an in-app warning and aggregate shortage in accessible transfer list and detail responses. Recheck the derived hold under locks before progression. Do not select a transfer priority or allocate the deficit to one document.
6. At count finish, persist initial count and current count on the opname line. Append every later pre-approval correction with prior value, corrected value, reason, actor snapshot, and time. Recalculate the opname status after each correction: `COUNTED` when all rows are within tolerance, otherwise `WAITING_APPROVAL`. The user selected this transition. The existing `warehouse:opname:approve` permission permits self-approval in S7c, including outside tolerance. This is an explicit S14 exception approved by the user; [forecast WO sign-off BR26](../modules/forecast/wo-signature/README.md#business-rules) is an existing precedent where the maker may approve with the mapped key.
7. During an active SO, reject stock movement and transfer progression. Permit only reservation-only reduction and pre-Send cancellation, with reason and actor audit. Neither action changes `qty`, the frozen cutoff, or movement history. The SO's own post uses an internal ledger entry point that verifies the matching active opname; no generic freeze bypass is allowed.
8. Keep the current transfer and stock-opname resources, route families, paged lists, task filters, and permission keys. Extend their shared contracts. Keep the legacy FG/RM models and flows independent. Outlet/store stock remains a follow-up.

### Shortage representation trade-off

| Approach | Cost | Risk | Reversible |
|---|---|---|---|
| **Chosen proposal: nonnegative `available_qty` plus separate `shortage_qty`** | Add one derived field and display | Consumers must read both fields to see an overbooking | Yes; response fields can be extended |
| Signed `available_qty = qty - reserved_qty` | Fewer derived values | Negative availability conflicts with ordinary meaning and existing nonnegative quantity schemas | Yes, but every consumer must handle signed values |

The proposal chooses separate fields. It preserves the usual meaning of available while making a shortage visible. This is a technical representation choice; it does not change the user's reservation rules.

### Hold resolution — design interpretation for review

The hold is derived from aggregate shortage, not a permanent status. It clears when on-hand again covers all reservations for that key; no reservation is changed by clearing it. The user selected a reasoned reservation-only reduction action for every unsent status. During a freeze, reduction or cancellation records its actor and reason. After the freeze, the same reduction action resolves an explicit booking change. No user or system allocates the deficit among transfers.

Keep `requested_qty` and `prepared_qty` unchanged during reservation reduction. A line's new reservation must be below its current reservation and at least its `prepared_qty`. Reject a lower target with `STOCK_TRANSFER_RESERVATION_BELOW_PREPARED`; make no changes. This lower-bound behavior is already specified in `transfer/api.md` and `transfer/data.md`; it is not a new review-driven rule. Preparation and request-to-send validate each prepared quantity against the current reservation. Send cannot post more than its remaining reservation. A zero-reservation draft may remain open for explicit user editing or cancellation; it cannot progress or send zero quantity.

The user selected the derived hold across every unsent status that still owns a reservation, including `DRAFT`, `PACKING_LIST`, `PREPARED`, `PENDING_SEND_APPROVAL`, and `READY_TO_SEND`. All users with existing access to an affected transfer see its warning. No list permission or Warehouse scope is widened.

The user also selected immediate status recalculation after count correction. This preserves direct posting within tolerance, and sends an outside-tolerance result through the existing approval action.

## Consequences

- `reserved_qty <= qty` from ADR 0023 Decision 4 is withdrawn only for S7c item balances. The `qty >= 0` physical-balance constraint remains.
- The reservation writer must update the balance aggregate and transfer line in one transaction. A failed create or edit leaves both unchanged.
- Existing transfer actions lock transfer, sorted Warehouses, sorted items, then sorted balances. Opname actions lock opname, Warehouse, sorted items, then sorted balances. SO start and post take an exclusive Warehouse lock after the opname lock; they never lock a transfer row. These orders serialize the cutoff and avoid a lock cycle.
- The item-stock ledger remains the sole writer of item balances and movements. Reservation-only writes change balances without inserting stock movements. Transfer and opname services own document status and audit events.
- SO adjustments can produce a retained reservation deficit without negative physical stock. The system exposes no false promise that the booked amount is physically available.
- Existing transfer and opname APIs gain item-aware contract branches. The existing permission registry gains no S7c key.
- Existing ADR 0023 decisions 1–3, 7, and 8 remain unchanged. Outlet stock and integration behavior remain outside S7c.

### Domain isolation and shared-document consumers

Add `stock_domain` (`LEGACY` or `ITEM`) to `StockTransfer` and `StockOpname`, default existing rows to `LEGACY`, and persist it on every document. Add the same domain to child rows, backfill it from the parent, add a unique parent key `(id, stock_domain)`, and use a composite child-to-parent FK so the child domain matches. The discriminator is required even when an opname has no lines. Enforce that each child identity family matches its header domain; an item line uses `item_id` and `item_type`, while a legacy line uses `entity_type` and `entity_id`. `stock_period` remains required for `LEGACY` and is null for `ITEM`.

Keep `stock_domain` on headers for flow selection even when an opname has no lines. The user confirmed one active SO per Warehouse and a Warehouse-wide freeze across item and legacy stock domains. Keep the active-opname index unique on `(warehouse_id)` for active statuses. Both legacy and item physical writers query any active opname at that Warehouse. This is the limited S7c exception to BR30: old screens and keys remain, old writers still touch only legacy stock, and all other legacy behavior remains unchanged outside the active freeze. Recreate the legacy opname quantity checks to allow fractional RM quantities by evaluating the populated identity type, for example `COALESCE(entity_type::text, item_type::text) = 'RM'`, together with identity XOR checks.

The item ledger is the only writer of `ItemStockBalance.qty`, `reserved_qty`, and item movements. Ordinary outbound postings must leave GOOD/REJECT on-hand at least their respective reservation aggregate. Only the item-opname posting operation may lower on-hand below reservations, and only after it verifies the matching active item opname. Transfer Send consumes its own reservation and releases its unprepared remainder atomically. This is required by ADR 0023 Decision 4 and does not prohibit approved reservation-only reductions during the SO freeze.

At SO start and post, lock the opname, then the Warehouse, sorted item rows, and sorted balance keys. Lock item parent rows before reading or inserting balance rows; the item lock serializes first balance creation when no balance row exists. Transfer operations lock the transfer, sorted Warehouses, sorted items, then sorted balances. Every transition locks and checks only the physical Warehouse it changes: pre-Send actions use source; receipt uses destination; return uses source; loss resolution changes only transit stock. Cancel and reasoned reservation-only reduction remain allowed during freeze. A physical count affecting a pre-SO booking retains the original reservation, warns every user with access to that transfer, and holds progression; it never reallocates or reduces bookings automatically.

For S7d imports, preview, execute, and worker checks refuse any active opname at the Warehouse across item and legacy domains. A queued worker that encounters a freeze raises non-retryable `UnrecoverableError("STOCK_WAREHOUSE_FROZEN")`, records a fixed Indonesian `failed_reason`, and does not retry while holding the import lock. Preserve existing chunk commit semantics and report already committed rows.

An item may not be trashed while it has an active item opname or an unsent/in-transit transfer reference or positive reservation. Keep document history references restrictive: item trash reason queries, Clean Trash, and retention `UNREFERENCED` checks must include transfer and opname lines so a zero-balance snapshot cannot break a batch cleanup.

### Item quantity and opname contract details

Current live balances expose `on_hand_qty`, `reserved_qty`, `available_qty = max(GOOD on-hand - GOOD reserved, 0)`, and `shortage_qty = max(GOOD reserved - GOOD on-hand, 0)`; REJECT has no reservation in S7c (Follow-up 3). Historical Ringkasan retains physical closing on-hand, and `available_qty` is null for completed historical ranges because reservation history does not exist. This preserves the response field without mislabeling historical physical quantity as available.

Capture `initial_counted_qty` at first finish. During a returned second count round, changes to an already counted line append a correction event and never overwrite the initial value. Add-item requires `counted_qty`, uses cutoff GOOD on-hand or zero, and recalculates tolerance and status atomically. A correction or add that leaves any line outside tolerance transitions the opname to `WAITING_APPROVAL`; otherwise it remains `COUNTED`. Item count template and preview branch on `stock_domain` and use item SKU identity. Item approval may be self-approved with current `warehouse:opname:approve`; the existing return rule remains not-PJ.

The item-aware `GET /stock-opname/:slug/item-options` is scoped by `warehouse:opname:write` and Warehouse access. Use `:line_id` for count-correction routes because the path identifies `StockOpnameItem.id`. Mutating add/correction/reduction routes require `idempotency_key` and complete request/response DTO definitions. All `reserved_qty` writes remain in `lib/item-stock-ledger.ts`.

Warehouse type changes filter legacy open transfers by `stock_domain = 'LEGACY'` and refuse changes while an active item opname depends on the type. Clean Trash checks stock-opname references and skips restricted Warehouses. Clean Trash handles restrictive opname references without failing a batch. Transfer lists, Warehouse Transfer tab, detail, Packing List, and Surat Jalan show the retained reservation and shortage warning when reserved quantity is below requested quantity; the warning follows existing transfer access scope.

## Alternatives

- **Keep `reserved_qty <= qty` and block SO approval:** rejected because the user explicitly allows posting the count while retaining bookings.
- **Reduce reservations to fit physical count:** rejected because the user explicitly forbids automatic reduction, release, and reallocation.
- **Allow negative on-hand:** rejected because physical stock stays nonnegative and the count difference must not create nonexistent stock.
- **Keep the reservation only on transfer lines:** rejected because item stock reads need a lockable aggregate for atomic availability across concurrent documents.

## Design review r1 follow-through

The user accepted this ADR in the 2026-12-03 start bundle with the S7c Full plan and execution mode 1. The design r1 review record accepts the applicable findings and records one evidence-based rejection and one stale subclaim. These refinements do not change approved BR/AC decisions.

Implementation must branch every reused transfer and opname read, writer, template, preview, task query, and cleanup consumer by `stock_domain`. Freeze and unique-active guards apply across domains at the Warehouse, as BR8 and the user confirmation of 2026-12-03 require. Item API fields use `item_id`; legacy fields retain `item_slug` or the existing legacy identity. Migration checks must preserve fractional RM values and enforce one complete identity family.

All unreserved physical OUT paths, including adjust and FG reject, must preserve reservations. Compare the post-entry physical balance with the same condition's reserved aggregate and refuse a deficit with `STOCK_INSUFFICIENT`; return on-hand, reserved, and available values. Only the authorized SO post can create a shortage. The reservation ledger updates are transactional and all balance writes remain in `lib/item-stock-ledger.ts`.

During freeze, the blanket stop applies to physical stock transactions in the Warehouse being changed across item and legacy domains. Reasoned booking reduction and cancellation remain reservation-only exceptions. Transfer progression checks and locks the affected side: source for pre-Send, destination for receipt, source for return, and transit only for loss resolution. Warehouse freeze does not block unrelated opposite-side operations. S7d import preview and execute refuse a frozen Warehouse; a worker that encounters a newly started freeze records a terminal frozen failure without retrying.

At first finish, copy `counted_qty` into `initial_counted_qty`. A returned second round never overwrites that initial value; each changed previously counted line requires reason and idempotency key and appends a correction event before current count changes. Adding an item requires a count and uses cutoff GOOD on-hand or zero. Add and correction recalculate tolerance and status in the same transaction. Existing PJ-not-actor return restriction remains; the explicit self-approval permission applies to item approval only.

Historical Ringkasan reports physical on-hand only because reservation history is not stored. Current balances expose reserved, nonnegative available, and separate shortage. Trash and retention guards include active transfer and opname line references; warehouse-type checks ignore item transfers but protect active item opnames.

## Design review r2 and r3 follow-through

The complete r2 review and F1–F9 dispositions are recorded in the r2 review record. All findings are accepted as design defects. The independent r3 review approved the revised design at commit `4edf7fe105815efa67d26e7bfeac387ba4635436`. The user accepted this ADR and the Full plan in the 2026-12-03 start bundle with execution mode 1.

For a reservation reduction, keep `requested_qty` and `prepared_qty` unchanged and reject a target below `prepared_qty`. A fully prepared transfer therefore cannot reduce its reservation; the user may cancel it or wait for stock. Do not clamp prepared quantity or step status backward. Enforce `prepared_qty <= reserved_qty` in unsent service transitions only. Do not create a table CHECK because Send and Cancel set reservation to zero while retaining prepared quantity as audit data. Replace `stock_transfer_items_entity_check` with the item/legacy identity XOR and header-domain constraints in the S7c migration.

Keep blind-count results masked on item options and add-item responses while `isResultHidden` applies. Capture an added line's initial count at first finish, or immediately when added after first finish. Return the add item's status and replay flag. Retain the current-domain Warehouse type at item-opname start. Clean Trash skips only item-stock balance/movement history; precheck any unskipped opname reference with `WAREHOUSE_REFERENCED`, and preserve transfer-reference errors. Keep current GOOD availability and shortage in live responses; historical summary availability is null. Preserve reduced reservations on omitted or unchanged transfer lines after a hold clears. Apply freeze checks to the physical Warehouse affected by each action, across domains; imports check any active opname. Lock items before soft-Trash stock-document checks and include historical line references in deletion and retention checks. Update QA scope to AC1–AC110 and BR1–BR54.

Applied folded lessons L207, L224, and L226 to verify findings against approved rules, search changed statuses and permissions, and check every cited rule clause. Updated L412 with r2 evidence for the shared-consumer gaps. Added L413 for lifecycle-scoped reservation checks, L414 for blind-count masking across every response path, and L415 for preserving explicitly reduced bookings after holds clear.

The review records r1–r3 and lessons L412–L415 live on the local branch `feature/item-stock-s7c` (reference only).

## Clarifications

### 2026-12-04 (S7c v2)

- The user re-confirmed this ADR on 2026-12-04 for S7c v2.
- S7c splits into S7c1 and S7c2. S7c1 implements D1–D3 and the transfer part of D8. S7c2 implements D4–D7.
- D3 covers GOOD only. REJECT reservations move to item-stock README Follow-up 3.
- D8 creates item documents only. No user chooses a stock domain. `stock_domain` marks old documents (README BR49). Old documents stay readable and keep their current paths (A30). No new LEGACY document is created.
- A frozen destination Warehouse lets Send run and holds Receive (BR57). This rule applies in S7c2.

### 2026-12-04 (S7c2 design)

- Count correction is one bulk request per save with one shared reason (user, S7c2 design Q1): `POST /stock-opname/:slug/corrections` with `line_id` per row. It replaces the `:line_id` correction path of "Item quantity and opname contract details". Each changed line still gets its own correction row.
- Item opname documents only (README BR49): `POST /stock-opname` has no `stock_domain` input. `PUT` on a LEGACY plan answers 409 `STOCK_OPNAME_DOMAIN_INVALID`, like S7c1 decision f for transfers.
- "Kembalikan" stays not-PJ; only approval may be self-approved (user, S7c2 design Q5; README BR60).
- A Warehouse type change is refused while an opname of either domain is active at the Warehouse (ARC, 2026-12-04). This extends "refuses changes while an active item opname depends on the type".

## Sources

- Repository: [ADR 0023](0023-live-stock-quantity-model.md), [item stock live data](../modules/warehouse/item-stock-live/data.md), [ledger](../../apps/api/src/lib/item-stock-ledger.ts), [transfer flow](../modules/warehouse/transfer/flow.md), [stock opname flow](../modules/warehouse/stock-opname/flow.md).
- Microsoft Dynamics 365: [Reserve inventory quantities](https://learn.microsoft.com/en-us/dynamics365/supply-chain/inventory/reserve-inventory-quantities) documents reservation on order-line creation and cancellation release; [on-hand list](https://learn.microsoft.com/en-us/dynamics365/supply-chain/inventory/inventory-on-hand-list) distinguishes physical, reserved, and available quantities.
- Microsoft Business Central: [Reserve items](https://learn.microsoft.com/en-us/dynamics365/business-central/inventory-how-to-reserve-items) documents transfer reservation, change, and cancellation actions.
- Odoo 19: [Reservation methods](https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/inventory/shipping_receiving/reservation_methods.html) documents confirmation, manual, and scheduled reservation methods. [Inventory adjustments](https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/inventory/management/inventory_adjustments.html) documents editable count lines and apply-time stock movements.
- Oracle Fusion: [Cycle-count approval with reservations](https://docs.oracle.com/en/cloud/saas/supply-chain-and-manufacturing/25c/famml/how-can-i-approve-a-cycle-count-adjustment-when-reservations.html) blocks approval until existing reservations are changed or removed. S7c intentionally follows the user's different approved rule to retain bookings and hold the transfer.

These sources establish that reservation timing and count approval policies vary among ERP products. They support the alternatives but do not dictate this ERP's business rules.
