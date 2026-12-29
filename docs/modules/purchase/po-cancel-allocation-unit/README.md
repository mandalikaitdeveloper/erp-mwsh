# Purchase — PO cancel: the unit of the allocation cancel

> **Since the Estimasi Pembelian job** (`docs/plans/2026-12-29-ppic-purchase-estimate.md`): the Kandidat WO page, its endpoints, the six candidate keys, and the old sign routes are removed. The unfinished legacy units move to the new flow at the release ([purchase-estimate README BR11–BR15](../../forecast/purchase-estimate/README.md)). Text in this module folder about them is history.

Status: implemented on the fix branch (design 2026-12-24, revised after DESIGN review r1, r2, r3, r4, r5, r6, and the r7 lows; DESIGN and PLAN review APPROVED at r7; plan `docs/plans/2026-12-24-po-cancel-allocation-unit.md`); every BR, AC, and AB is `implemented`
Design: [ui.md](ui.md), [api.md](api.md), [data.md](data.md), [flow.md](flow.md)
Owner modules: backend `apps/api/src/modules/application/purchase/po/` and `purchase/internal/`, contract `packages/shared/src/purchase/po/`, frontend `apps/web/src/features/purchase/po/`
Base path: `/api/app/purchase/po`
Plans: [2026-12-24-po-cancel-allocation-unit](../../../plans/2026-12-24-po-cancel-allocation-unit.md)
Source: the rules of BR29 of `feature/recommendation-approval-v3` (commit `7c685d9a01`), its PLAN reviews r21–r25, and the user answers Q40, Q-R23a, Q-R23b. The user moved them to this branch on 2026-12-24 (D9). DESIGN and PLAN review r1 of this branch (`docs/reviews/2026-12-24-po-cancel-allocation-unit-design-r1.md`, `-plan-r1.md`) added Q-D9-1 and two ARC decisions. Review r2 (`-design-r2.md`, `-plan-r2.md`) added no business rule; its ARC decisions are under Clarifications.

## Purpose

Purchase cancels the open quantity of an ordered PO line in the cancel dialog. A line can hold
Work Order (WO) allocations. Each allocation stores `allocated_qty` in the item unit. Today the
cancel stores the allocation cancel in the PO line unit, in the same column. This change keeps
every allocation quantity in the item unit.

## Problem and impact

- Problem: the allocation `cancelled_qty` mixes two units. A cancel of 1 ROLL on a line of 100 PCS
  per ROLL stores 1, not 100 PCS. The reserved quantity of the WO (allocated − cancelled) is then
  wrong, so the Kandidat WO remainder and the WO cap are wrong too.
- Who: Purchase (cancels), PPIC (reads the WO remainder), and every reader of the reservation.
- Outcome: the allocation cancel is in the item unit, the cancel never adds rounding errors, a line
  without an active Incoming can always be closed, and the stored rows of the old writer are repaired once.
- Success signal: the cases AC1–AC36 pass, and the rehearsal on a production dump repairs every
  affected row and raises on none.
- Non-goals: a new cancel endpoint, an `idempotency_key` on the cancel (A30), a change of the WO
  approval flow, any Recommendation rule, a change of the PO lock order, and a change of a stored manual part (Q-R23b).
- Affected modules: `purchase/po` (cancel, detail read, amend), `purchase/internal` (cancel helpers,
  the locked line projection), the web cancel dialog and the PO detail page.
- Affected data: `po_work_order_allocations` (new column `cancelled_line_qty`), new table
  `po_allocation_cancel_repairs`.
- Merge order (user 2026-12-24): this branch merges into `staging` before
  `feature/recommendation-approval-v3`. That branch then rebases on it.

## Codebase findings

- Exists: `POWorkOrderAllocation` stores `allocated_qty` and `cancelled_qty`, both `Decimal(18,2)`
  (`apps/api/prisma/schema.prisma:2371-2388`). The CHECK `po_work_order_allocations_quantity_check`
  holds `cancelled_qty <= allocated_qty` (`migrations/20260811160000_purchase_po_open_plan1/migration.sql:270-272`). No trigger reads the table.
- Exists: a PO line stores the frozen ratio `item_unit_ratio_n / item_unit_ratio_d`, the item
  quantity of one line unit (`schema.prisma:2172-2173`). `allocated_qty` is in the item unit:
  `orderedEqualsManualPlusAllocated` compares ordered = manual (line unit) + allocated (item unit)
  in the item unit (`purchase/internal/purchase-order.shared.ts:466-474`). The locked line projection of the cancel
  has no ratio today (`purchase-order.shared.ts:752-765`, `:841-855`).
- Exists, and wrong today: the cancel adds the allocation `cancel_qty` (line unit) to
  `cancelled_qty` and compares it with `allocated_qty` with no conversion
  (`purchase/po/po.service.ts:1668-1692`; one batch write at `:1709-1720`). The web dialog fills each
  allocation bucket up to `active_qty`, which is in the item unit (`cancel-dialog.tsx:53-70`).
- Exists: `assertCancellationDistribution` checks only `cancel_qty = Σ allocation cancel + manual`
  (`purchase-order.shared.ts:240-253`). So a manual cancel can take quantity that the allocation holds and keep the
  allocation reserved (`fetchReservedByWorkOrder`, `po.service.ts:960-979`).
- Exists: the route checks the permission before the body schema (`po.route.ts:102`). The service checks the status
  (`po.service.ts:1586-1590`, `ValidationError`, 422) before the version (`:1591-1593`, 409 `STALE_PURCHASE_ORDER_VERSION`).
- Exists: the cancel reads the allocations with no `orderBy` (`po.service.ts:1600-1602`), and so does
  the PO detail read (`resolveDetail`, `:128-139`).
- Exists: the cancel room of a line is `arrivalRoomQty(coverage)` = Open − active Incoming − received but not counted
  (`coverage.ts:243-248`, `po.service.ts:1647-1659`). The PO detail sends `open_qty` (`po.service.ts:216`, `:247`) and no
  cancel room. The dialog checkbox targets `open_qty` (`cancel-dialog.tsx:154-157`).
- Exists: `resolveDetail` answers 404 for an old PO with an `rm_id` line (`po.service.ts:186-187`). The cancel writes
  before it calls `resolveDetail` (`:1791`), so it can write and then answer 404.
- Exists: the amend cut takes the manual part first, then the allocations from the newest WO
  (`purchase/po/amend/amend.utils.ts:148-186`). Its manual part subtracts the item-unit allocation
  cancel from the line-unit line cancel (`:163-164`). The rest of the cut must be storable in the item unit
  (`restInItemUnit`, `:123-140`). The amend checks the status before the version (`amend.service.ts:138-148`).
- Exists: `lockPurchaseOrder` locks the PO and the supplier in one `FOR UPDATE OF po, supplier` statement
  (`purchase-order.shared.ts:777-790`). The cancel keeps this order.
- Exists: exact ratio helpers `quantityInItemUnit`, `compareRatio`, and `parseRatio`
  (`packages/shared/src/lib/unit-ratio.ts:61-80`, `:145`).
- Exists: the PO page swaps the active detail for `PurchaseOrderCancelledSummary` when the PO is `CANCELLED` and no
  command attempt holds the page slot (`po-detail.tsx:361-364`). The approve and amend dialogs use that slot
  (`use.po-command.ts`); the cancel dialog does not.
- Data: the ratio columns come with `20261214140000_po_qc_item_key` (item release 1). An old RM line
  has no ratio (CHECK `purchase_order_items_item_unit_check`, `migration.sql:85`). The item migration
  sets the ratio 1/1 on every line it moves (`apps/api/scripts/item-migration/stage-item-keys.ts:85`).
  So only a new item line with a ratio other than 1 can hold a wrong stored value.
- Readers and writers of the allocation quantities: [data.md](data.md#data-rules) → Readers and Writers.
- Practice: an exact rational conversion with one rounding at the end avoids a drift of stepwise
  rounding. Source: the repo's own decision for the PO line unit, `docs/modules/purchase/po-qc-items/README.md`
  (BR8, BR15, exact ratios), and L315.
- Recommendation: keep `cancelled_qty` in the item unit, add a running line-unit total, convert once
  per cancel from the total, and repair the old rows in one data-preserving migration.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Purchase | Cancel the open quantity of an ordered PO line | `purchase:po:<category>:order` (existing) | PO category | implemented |
| Purchase reader | Read the PO detail with the map `cancel_capacity` (`room_qty`, `active_line_qty`) | `purchase:po:<category>:read` (existing) | PO category | implemented |

No new permission key.

## Business rules

**Change by PU3 (implemented)** ([transaction-control BR23](../transaction-control/README.md#business-rules)): a cancel of the
open quantity of an Ordered PO is now a request (revision type `CANCEL_REMAINDER`). It waits for the Approver PO and
does not lower `open_qty` until it is approved. At the approval the server runs the allocation math of this module unchanged
(BR1–BR16), with the cancel room checked again. The cancel carries an `idempotency_key`.

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | The allocation `cancelled_qty` is in the item unit, like `allocated_qty`. The PO cancel keeps `cancel_qty`, `allocation_cancellations[].cancel_qty`, and `manual_cancel_qty` in the PO line unit. The cancel reads the frozen ratio of the PO line, never the unit master. | Q40 | service | implemented |
| BR2 | Each allocation keeps the running total of its cancels in the line unit, `cancelled_line_qty`. The cancel adds the allocation `cancel_qty` to that total first. At runtime only the PO cancel adds to it. | Q40; R28 | service + DB | implemented |
| BR3 | A partial cancel converts the new running total of an allocation that is not closed (BR14) with the exact line ratio (`@erp/shared` `unit-ratio`, factor 1 for a line without a ratio). It refuses the cancel with 422 `VALIDATION_ERROR` when the exact converted total is above `allocated_qty`. It compares two exact values, never rounded values. | Q40; R28 | service | implemented |
| BR4 | A partial cancel stores `cancelled_qty` = the exact converted total rounded half up to 2 decimals. It rounds from the total, never from the earlier rounded value, so the rounding never adds up. When the total equals the line equivalent of the allocation, it stores `allocated_qty`. | Q40; R28 | service | implemented |
| BR5 | The PO detail gives each allocation `active_line_qty` (in the PO-level map `cancel_capacity[item slug].allocations[work_order_id]`, api.md), the quantity that a partial cancel can still take in the line unit: 0 for a closed allocation (BR14), else `max(0, floor2(allocated_qty × d / n) − cancelled_line_qty)`, exact, `floor2` = round down to 2 decimals. It is derived, never stored. The cancel dialog fills the allocation buckets from it and never converts `active_qty`. `active_qty` stays in the item unit. | Q40; A31 (G2) | service + UI | implemented |
| BR6 | A partial cancel refuses a `manual_cancel_qty` above the manual part that the line still holds, in the line unit: `manual_qty − (cancelled_qty − Σ cancelled_line_qty)` of the line. It answers 422 `VALIDATION_ERROR` before any write. A negative manual part (old data) counts as 0. No stored value changes. Only the server computes the manual part; the wire does not carry it. | PY3; Q-R23b | service | implemented |
| BR7 | A cancel whose `cancel_qty` equals the line `open_qty` is a close. BR13 decides whether it is allowed. The server derives the split, allocation first, over the allocations that are not closed (BR14), by the exact conversion, without the bound of `active_line_qty`. Storage: see flow.md → Close storage rule (RA1, RB1). A closed allocation stores `cancelled_qty = allocated_qty`. A partly filled allocation stores its fill rounded down to 2 decimals in `cancelled_line_qty`, so its exact converted total stays at or below `allocated_qty`, and keeps BR4. The closed allocations take the rest of the allocation part by the largest-remainder method. The stored shares add up exactly to the allocation part. The manual part of the close takes the rest of `cancel_qty`. | Q-R23a; RA1; RB1 | service | implemented |
| BR8 | The stable allocation order is `created_at`, then `id`. The PO detail read and the cancel read the allocations in this order, so a close charges the same WO first that the dialog lists first. | RA2 | service | implemented |
| BR9 | A request may send an empty split for a close (`allocation_cancellations: []`, `manual_cancel_qty: 0`). A non-empty split must still add up to `cancel_qty`; for a close the server then ignores its distribution and derives the split. A partial cancel keeps the distribution check, so an empty split on a partial cancel answers 422. The dialog sends the empty split for every close and leaves each zero allocation entry out of every body. The dialog adds the buckets in whole cents. | RA3; `purchase-order.shared.ts:240-253` | service + UI | implemented |
| BR10 | The amend cut keeps each allocation at or above its exact cancel. The manual part of the amend is `manual − (cancelled − Σ cancelled_line_qty)` in the line unit, not below 0. The cut capacity of an allocation is `max(0, allocated_qty − max(cancelled_qty, ceil(exact cancel)))`, with `ceil` to the stored precision (2 decimals, or whole for an FG item); a closed allocation has capacity 0. The rest of the cut after the manual part must be storable in the item unit (2 decimals, whole for an FG item, `restInItemUnit`). When the rest is not storable, or the cut is above the sum of the capacities, the amend answers 422 on `items[i].ordered_qty` before any write. | PY3; P3-R25-F2; D1-R1-F7 | service | implemented |
| BR11 | The route checks that the token holds the order permission of at least one PO category (403) before the body schema (400). The PO cancel then checks the reason, the PO (404 when no PO has the slug), the category permission (403), the old PO (BR15, 404), the marker of BR16 (422), `expected_version` (409 `STALE_PURCHASE_ORDER_VERSION`), then the status (422). A resend after a cancel that ended the PO in `CANCELLED` answers 409. The cancel dialog shows a lost answer as an uncertain outcome (DS-M07) and resends with the same `expected_version`. | G4; A30 | route + service + UI | implemented |
| BR12 | One data-preserving migration adds `cancelled_line_qty`, copies the old value, and repairs every stored allocation `cancelled_qty` on a line with a ratio other than 1, in one transaction. The stored value is the old running total in the line unit, so it becomes `cancelled_line_qty`, and `cancelled_qty` is derived by BR4. A line with a negative manual part is repaired like every other line; only its manual part stays as stored. The migration runs once, with the API and the worker stopped. It raises and changes nothing when a repaired value would exceed `allocated_qty`. It keeps the old and the new value of each changed row in `po_allocation_cancel_repairs`, which has no foreign key, and reports the counts. | Q40; R29; R30 | migration | implemented |
| BR13 | A close is allowed only when the line has no active Incoming and no received quantity that QC did not count yet. Otherwise the server refuses the close with 422 `VALIDATION_ERROR` before any write, and the "Batalkan sisa" checkbox is off with its reason. A partial cancel inside the cancel room (`open_qty` − active Incoming − uncounted receipt) works. The PO detail gives each line `cancel_room_qty`, the server cancel room, in the PO-level map (`cancel_capacity[item slug].room_qty`). A detail without the map (an old API) means "room unknown" for the dialog. | Q-D9-1 | service + UI | implemented |
| BR14 | An allocation whose stored `cancelled_qty` equals `allocated_qty` is closed, whatever `cancelled_line_qty` holds. Its `active_qty` and `active_line_qty` are 0. No later partial cancel, close, or amend cut charges it: a partial cancel on it answers 422, and a close walk skips it. | ARC (orchestrator, 2026-12-24) | service | implemented |
| BR15 | The cancel refuses an old PO with an `rm_id` line before any write, with the answer of `resolveDetail`: 404 "Purchase Order tidak ditemukan". It checks the category permission first, so a token of another category gets 403 for an old PO too. | DA5; DC5; `po.service.ts:186-187` | service | implemented |
| BR16 | Each cancellation of the new dialog carries the marker `cancel_unit: "LINE"` (its allocation buckets are in the line unit). A cancellation that holds at least one allocation entry and no marker answers 422 "Halaman sudah usang. Muat ulang halaman, lalu ulangi pembatalan." before any write: it comes from the old dialog of a stale tab, which sends item-unit buckets. The 422 holds one form-level detail with the path `["root"]`, so the old and the new dialog show it in the form root. The service checks the marker after the category permission (403) and the BR15 refusal (404), before the version. BR16 exempts a cancellation without allocation entries (a manual-only cancel, or the empty split of a close): it passes with or without the marker. | DC1 (ARC, 2026-12-24); DD2, DD3, DD4 (ARC, 2026-12-25); L544; H06 | shared schema + service + UI | implemented |

## Acceptance criteria

The quantities are line unit `ROLL`, `unit`, `BOX` and item unit `PCS`, `kg`. "Ratio r" is the item quantity of one line unit.
A receipt in these cases is counted by QC unless the case says otherwise. Every line and allocation of a case that a PO
holds converts to a storable item quantity (2 decimals, whole for FG; `po.service.ts:1052-1055`). A case marked "helper
evidence only" calls the helper with values that no PO can hold. "Reservation" is the reserved quantity of the WO
(`allocated_qty − cancelled_qty`).

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR2, BR4 | Given an allocation of 200 PCS on a line of 3 ROLL, ratio 100, with a manual part of 1 ROLL, when Purchase cancels 1 ROLL of the allocation, then `cancelled_line_qty` is 1, `cancelled_qty` is 100 PCS (not 1), `active_line_qty` is 1, and the reserved quantity of the WO is 100 PCS; a second partial cancel of 1 ROLL stores 2 and 200 PCS and closes the allocation | - | service test, golden G1, integration (reservation reader) |
| AC2 | BR3 | Given the line of AC1 before any cancel, when Purchase sends a partial cancel of 2.5 ROLL all on the allocation (room 3), then 422 (exact 250 PCS > 200 PCS) and nothing changes | - | service test |
| AC3 | BR3, BR4, BR14 | Given an allocation of 2.00 kg on a line of 6 ROLL (4 kg), ratio 2/3, and a manual part of 3 ROLL (2 kg), when Purchase sends three partial cancels of 1 ROLL on the allocation, then `cancelled_line_qty` is 1, 2, 3 and `cancelled_qty` is 0.67, 1.33, 2.00 (a stepwise rounding stores 1.34 at the second step). Instead of the third step, an allocation cancel of 1.01 ROLL answers 422 (exact 2.0067 > 2). After the third step the allocation is closed, and an allocation cancel of 0.5 ROLL answers 422 | - | service test, golden G2 |
| AC4 | BR3 | Given a line of 3.03 ROLL (1.01 kg), ratio 1/3, an allocation of 1 kg, a manual part of 0.03 ROLL (0.01 kg), and allocation cancels of 2.98 ROLL (`cancelled_qty` 0.99, open 0.05, so both requests below are partial), when Purchase sends a partial allocation cancel of 0.03 ROLL, then 422 (exact 3.01 ÷ 3 = 1.00333 kg > 1 kg; the rounded 1.00 would pass); a partial allocation cancel of 0.02 ROLL stores 3.00 and 1.00 | - | service test, golden G16 |
| AC5 | BR3, BR4 | Given an allocation of 5 on a line with no ratio, when the cancel helper takes 2, then `cancelled_qty` is 2.00 and `active_line_qty` is 3 (factor 1). A PO with such a line is not readable (BR15), so this case is helper evidence only | - | helper test, golden G6 |
| AC6 | BR4, BR5 | Given an allocation of 999999.99 kg, ratio 1/3, when the helper cancels 1000000, then `cancelled_qty` is 333333.33 and `active_line_qty` is 1999999.97 | - | golden G7 |
| AC7 | BR4, BR5, BR14 | (1) An allocation of 1 kg on a line of 3 ROLL, ratio 1/3, after a partial cancel of 2 ROLL: `cancelled_qty` 0.67, `active_qty` 0.33, `active_line_qty` 1; the close of 1 ROLL then stores 3 and 1.00. (2) An allocation of 0.01 kg on 3 units, ratio 1/300, after a partial cancel of 1 unit: `cancelled_qty` 0.00, `active_line_qty` 2; the close of 2 then stores 3 and 0.01. (3) The allocation of case 1 after a partial cancel of 2.99 ROLL: `cancelled_qty` 1.00 (0.99667 rounds up), so the allocation is closed: `active_qty` 0, `active_line_qty` 0. (4) A line of 1.53 ROLL (1.02 kg), ratio 2/3, no manual part, allocations of 1.01 kg and 0.01 kg, no cancel: the first has `active_line_qty` 1.51 (1.515 rounds down); a partial cancel of 1.51 ROLL on it stores 1.51 and 1.01 (1.00667 rounds up), so it is closed and `active_line_qty` is 0 | - | service test, golden G3, G4, G5, G8 |
| AC8 | BR5, BR9 | Given a line of 2 ROLL, ratio 100, with an allocation of 100 PCS (`active_line_qty` 1) and a manual part of 1 ROLL, when Purchase enters a cancel of 2 ROLL, then the form shows the allocation bucket 1 ROLL and the manual bucket 1 ROLL, and the body is the empty split of a close; the server stores 100 PCS. When Purchase enters a partial cancel of 1 ROLL, then the body holds `allocation_cancellations` with 1 in ROLL, and the server stores 100 PCS. The old dialog fills 2 (it reads 100 as ROLL); its body gets the BR16 refusal (AC36 (1)) | `/purchase/po/$slug` | UI test, route test |
| AC9 | BR5, BR14 | Given the three cases of AC7 (1)–(3), when Purchase opens the cancel dialog after the first step, then the allocation bucket room is 1 ROLL, 2 units, and 0 (closed), each from `active_line_qty` (a conversion of `active_qty` gives 0.99, 3, and 0). In case 3 the line open 0.01 ROLL shows in the manual bucket, and its close sends the empty split | `/purchase/po/$slug` | UI test |
| AC10 | BR6, BR7 | Given an item line of 200 PCS, ratio 1/1, an allocation of 200 PCS, 100 PCS received, and a manual part of 0, when Purchase sends a partial cancel of 50 with `manual_cancel_qty` 50, then 422 and the quantities, the version, and the status stay; when Purchase closes the 100 PCS remainder with the whole close on the manual bucket, then the server derives the split and the allocation takes 100 PCS | - | route test, golden G9 |
| AC11 | BR6, BR7 | Given an item line of 200 PCS, ratio 1/1, fully allocated, no receipt, and an old manual cancel of 50 PCS (line `cancelled_qty` 50, `cancelled_line_qty` 0), when Purchase closes the 150 PCS remainder, then it works; on a copy, a partial allocation cancel of 100 PCS with `manual_cancel_qty` 0 works (the floor 0); a manual cancel of 10 PCS answers 422 | - | service test, golden G12 |
| AC12 | BR7, BR9 | Given an item line of 0.02 unit, ratio 3/2 kg, three allocations of 0.01 kg (`active_line_qty` 0 on each), and no manual part, when Purchase closes 0.02 unit with the empty split, then each allocation stores `cancelled_qty` 0.01 kg, `cancelled_line_qty` is 0.01, 0.01, 0.00 in the stable order, the line `cancelled_qty` is 0.02, and no reserved quantity is left; a partial cancel of 0.01 unit answers 422 in the manual bucket and in an allocation bucket (exact 0.015 kg > 0.01 kg) | `/purchase/po/$slug` | route test, UI test, golden G11 |
| AC13 | BR7 | Given an item line of 0.02 unit, ratio 10 kg, allocations 0.03, 0.08, 0.09 kg in the stable order, no manual part, and 0.01 unit received, when Purchase closes the 0.01 unit remainder with the empty split, then the close works: the first allocation stores `cancelled_qty` 0.03 and `cancelled_line_qty` 0.01, the second stores 0.00 and 0.00, the third is unchanged, the line `cancelled_qty` is 0.01, and the reserved quantity left is 0.17 kg | `/purchase/po/$slug` | route test, UI test, golden G15 |
| AC14 | BR7 | Given an item line of 0.02 unit, ratio 6 kg, allocations 0.02, 0.05, 0.05 kg, no manual part, and 0.01 unit received, when Purchase closes 0.01 unit, then the first allocation stores 0.02 kg and 0.01, the second stores 0.00 and 0.00, the third is unchanged, and the reserved quantity left is 0.10 kg | - | service test, golden G13 |
| AC15 | BR7, BR8 | Given an item line of 0.02 unit, ratio 5 kg, allocations 0.01, 0.01, 0.04, 0.04 kg, no manual part, and 0.01 unit received, when Purchase closes 0.01 unit, then the first allocation stores 0.01 kg and 0.01 (the tie goes to the first in the stable order), the second stores 0.01 kg and 0.00, the third stores 0.00 and 0.00, the fourth is unchanged, and the reserved quantity left is 0.08 kg | `/purchase/po/$slug` | route test, UI test, golden G14 |
| AC16 | BR8 | Given an item line of 200 PCS, ratio 1/1, two WOs of 100 PCS each allocated with one `created_at` and inserted in the reverse of the `id` order, and 100 PCS received, when Purchase closes the 100 PCS remainder with the empty split, then the allocation with the smaller `id` takes 100 PCS (closed) and the other keeps 100 PCS; the PO detail lists the same allocation first | - | service test |
| AC17 | BR9 | Each step starts from the line of AC16 before any cancel (open 100 PCS). (i) When Purchase sends the close of 100 PCS with the split 60 + 30 PCS (sum 90), then 422 and nothing changes. (ii) When Purchase sends a partial cancel of 50 PCS with the empty split, then 422 and nothing changes. (iii) When Purchase sends the close of 100 PCS with the split 100 PCS on the later WO (sum 100), then the close works and the server derives the split: the allocation with the smaller `id` takes 100 PCS and the later one keeps 100 PCS | - | service test |
| AC18 | BR10 | Given a line of 4 ROLL, ratio 100, with an allocation of 300 PCS and a manual part of 1 ROLL, and a cancel of 1 ROLL of the allocation, when Purchase amends the line to 2 ROLL, then the manual part is 0 and `allocated_qty` is 200 PCS (the old formula gives a negative manual part) | - | service test |
| AC19 | BR10 | Given a line of 36 units, ratio 1/300 kg, no manual part, an older WO allocation of 0.10 kg, and a newer WO allocation of 0.02 kg with a cancel of 4 units (exact 0.01333 kg, stored 0.01), when Purchase amends the line to 33 units, then the newer allocation stays 0.02 kg, the older one becomes 0.09 kg, and the allocations add up to 0.11 kg (the old formula leaves the newer one at 0.01 kg, below its exact cancel) | - | service test |
| AC20 | BR10, BR14 | (1) Given a line of 9 units, ratio 1/300 kg, no manual part, three allocations of 0.01 kg, each with a cancel of 1.50 units (exact 0.005, stored 0.01, so each is closed), when Purchase amends the line to 6 units, then 422 on `items[0].ordered_qty` and every stored row stays. (2) Given a line of 18 units (0.06 kg), ratio 1/300 kg, no manual part, three allocations of 0.02 kg, each with a cancel of 4.20 units (exact 0.014, stored 0.01, not closed), when Purchase amends the line to 15 units (a cut of 0.01 kg), then 422 and every stored row stays: each capacity is `0.02 − max(0.01, ceil2(0.014) = 0.02) = 0` (without the `ceil` the capacities add up to 0.018 kg) | - | service test, golden G10 (1), G20 (2) |
| AC21 | BR10, BR14 | Given the three closed allocations of AC12 and a fourth allocation of 0.09 kg, when the cut capacity helper runs, then each closed allocation has capacity 0 (not `0.01 − 0.02`), and a cut of 0.06 unit (0.09 kg) takes the fourth allocation and passes. Helper evidence only | - | helper test |
| AC22 | BR11 | Given a cancel of the last open quantity that ended the PO in `CANCELLED`, when the same body is sent again with the old `expected_version`, then 409 `STALE_PURCHASE_ORDER_VERSION` (not 422 "tidak dapat dibatalkan pada status ini"), and no value changes | - | route test |
| AC23 | BR11 | Given Purchase sends a cancel and the answer is lost, then the form is read-only, the warning `Alert` "Status penyimpanan belum pasti" shows "Periksa Data", the footer primary is "Kirim Ulang", and a close asks "Tutup tanpa memastikan status?"; when "Kirim Ulang" sends the same body and gets 409, or Purchase chooses "Periksa Data", then the dialog reloads the PO and shows the cancelled quantities of each sent line, also a line whose open quantity is now 0 | `/purchase/po/$slug` | UI test |
| AC24 | BR12 | Given a dump with an allocation of 300 PCS on a line of 3 ROLL, ratio 100, with stored `cancelled_qty` 1, an allocation on a line without a ratio with `cancelled_qty` 5, and an allocation of 0.02 kg, ratio 11/10, with stored 0.01 (exact 0.011, stored again 0.01), when the migration runs, then the first stores `cancelled_qty` 100.00 and `cancelled_line_qty` 1.00 with one audit row (old 1, new 100, ratio 100/1), the second keeps 5 and 5, the third keeps 0.01 and gets `cancelled_line_qty` 0.01 with no audit row, and the migration reports 2 eligible rows and 1 changed row; a later draft delete through the application removes an allocation and keeps its audit row | - | migration test, service test |
| AC25 | BR12 | Given a stored `cancelled_qty` of 4 on an allocation of 300 PCS, ratio 100, when the migration runs, then it raises with the allocation id and changes nothing (no column, no audit row); given an allocation of 0.01 kg with stored 0.01, ratio 1001/1000 (the old CHECK accepts it; exact 0.01001 kg, rounded 0.01 kg), then it raises too | - | migration test |
| AC26 | BR13 | (1) Given an item line of 100 PCS, ratio 1/1, an allocation of 100 PCS, and an active Incoming of 60 PCS, when Purchase opens the dialog, then the detail gives `open_qty` 100 and `cancel_room_qty` 40, and the "Batalkan sisa" checkbox is off with its reason; when Purchase sends the close of 100 PCS, then 422 with the close message and nothing changes; when Purchase sends a partial cancel of 40 PCS on the allocation, then it stores 40 PCS. After the Incoming is cancelled, the close of 60 PCS with the empty split works and the reservation is 0. (2) Given the same line with no Incoming in `AWAITING_RECEIPT` and one COUNT Incoming (`coverage_rule = 'COUNT'`) whose lot of 30 PCS is received and not counted (`counted_at` null; on staging a received but not counted quantity exists only this way, `coverage.ts:88-99`; a plain receipt lowers Open instead), when Purchase opens the dialog, then the detail gives `open_qty` 100 and `cancel_room_qty` 70 (100 − 30), and the checkbox is off with its reason; when Purchase sends the close of 100 PCS, then 422 with the close message and nothing changes; when Purchase sends a partial cancel of 40 PCS on the allocation, then it stores (40; 40); after QC counts the lot as 30 PCS, the detail gives `open_qty` 30 and `cancel_room_qty` 30 (100 − 40 − 30), and the close of 30 PCS with the empty split works: the allocation stores (70; 70) and the reservation is 30 PCS (the counted receipt) | `/purchase/po/$slug` | route test, UI test |
| AC27 | BR14 | Given an item line of 0.02 unit, ratio 10 kg, allocations 0.03, 0.03, 0.04, 0.10 kg, 0.01 unit received, and a second line that keeps the PO `PARTIALLY_RECEIVED`, when Purchase closes 0.01 unit, then the pairs (`cancelled_line_qty`; `cancelled_qty`) are (0; 0.03), (0; 0.03), (0.01; 0.04), (0; 0), and the reservations are 0, 0, 0, 0.10 kg; when Purchase then amends the line to 0.03 unit (the raise goes to the manual part), the reservations stay 0, 0, 0, 0.10 kg; when Purchase closes the new 0.01 unit, then the fourth allocation stores (0.01; 0.10), the first three pairs stay, and the reservations are 0, 0, 0, 0 | - | service test, golden G17 |
| AC28 | BR14 | Given an item line of 0.04 unit (0.06 kg), ratio 3/2 kg, allocations 0.01, 0.01, 0.01, 0.03 kg, 0.02 unit received, and a second line that keeps the PO `PARTIALLY_RECEIVED`, when Purchase closes 0.02 unit, then the pairs are (0.01; 0.01), (0.01; 0.01), (0; 0.01), (0; 0), and the reservations are 0, 0, 0, 0.03 kg; when Purchase then amends the line to 0.06 unit (the raise goes to the manual part), the reservations stay 0, 0, 0, 0.03 kg; when Purchase closes the new 0.02 unit, then the fourth allocation stores (0.02; 0.03), the third stays (0; 0.01), and the reservations are 0, 0, 0, 0 | - | service test, golden G18 |
| AC29 | BR14 | (1) Given the allocation of AC7 (3) on its line of 3 ROLL (closed by rounding at 2.99 ROLL, open 0.01 ROLL), when Purchase closes the 0.01 ROLL with the empty split, then the allocation stays (2.99; 1.00), the manual part of the close takes 0.01, the line `cancelled_qty` is 3, and the reservation is 0. (2) Given the line of AC4 (3.03 ROLL, a manual part of 0.03 ROLL) after an allocation cancel of 2.99 ROLL (stored 1.00, closed by rounding, open 0.04 ROLL), when Purchase sends a partial allocation cancel of 0.01 ROLL, then 422 and nothing changes. Only BR14 refuses it: the exact total 3.00 ÷ 3 = 1.00 kg fits BR3 | `/purchase/po/$slug` | service test, route test |
| AC30 | BR15 | Given an old `ORDERED` `IMPORT` PO with an RM line of 5 and no cancel, when a holder of the `IMPORT` order permission sends a manual cancel of 1 with `cancel_unit: "LINE"`, then 404 "Purchase Order tidak ditemukan", and the line `cancelled_qty` and the PO version stay. This is new: staging writes the cancel first and then answers 404 from `resolveDetail` (`po.service.ts:1695-1706`, `:1789-1791`, `:186-187`) | - | route test |
| AC31 | BR10 | (1) RM: a line of 6 units, ratio 1/300 kg, a manual part of 3 units, an allocation of 0.01 kg, and a manual cancel of 1 unit; an amend to 3 units cuts 3, the manual part takes 2, and the rest 1 unit (0.00333 kg) is not storable, so 422 on `items[0].ordered_qty` and nothing changes. (2) FG: a line of 2 BOX, ratio 12 PCS, a manual part of 0.5 BOX, an allocation of 18 PCS, and a manual cancel of 0.05 BOX (manual part left 0.45); an amend to 1.75 BOX works (the manual part takes 0.25); an amend to 1.5 BOX leaves a rest of 0.05 BOX = 0.6 PCS, which is not whole, so 422 and nothing changes | - | service test, golden G19 |
| AC32 | BR9 | Given a line of 0.40 unit with an allocation room of 0.10 and a manual part of 0.30, when Purchase types 0.10 in the allocation bucket and 0.20 in `Manual`, then the line cancel shows 0.30 and the body holds `cancel_qty` 0.30, the allocation 0.10, and `manual_cancel_qty` 0.20 (never 0.30000000000000004). On a line of 0.30 unit with the same buckets filled by "Batalkan sisa", the body is the empty split of a close | `/purchase/po/$slug` | UI test |
| AC33 | BR5, BR9, BR13 | (1) Given a PO detail without `cancel_capacity` (the old API) and a line with `open_qty` 10, when Purchase opens the dialog, then the dialog does not crash, the allocation shows no bucket, the header shows "Bisa dibatalkan —", "Batalkan sisa" is hidden with the room-unknown text, a typed total of 11 shows the room-unknown field message "Qty pembatalan melebihi Open (10 <line unit>)" and sends nothing, and a typed manual total of 4 sends a body with 4 (the server decides). (2) Given a new detail with `open_qty` 10 and `cancel_room_qty` 0, then "Batalkan sisa" is off with the room-0 reason (no partial cancel is offered), and a typed total of 1 shows the field message and sends nothing. (3) Given two lines, when Purchase fills one line with 0.5 (one bucket at 0.5, one at 0) and leaves the other line at 0, then the form submits, and the body holds only the filled line with only the entry at 0.5 | `/purchase/po/$slug` | UI test |
| AC34 | BR11 | Given the close of case AC8 whose answer is lost, when "Kirim Ulang" gets 409 and the reload shows the PO `CANCELLED`, then the page keeps the dialog with the read-only result until Purchase closes it, and then the page shows the cancelled summary. Given a confirmed cancel whose refresh fails, then the success toast shows, the dialog closes, and the page shows "PO tersimpan. Data terbaru gagal dimuat." with "Muat Ulang" | `/purchase/po/$slug` | UI test |
| AC35 | BR1 | Given an ordered PO line of 3 ROLL with the frozen ratio 100 and an allocation of 200 PCS, when the unit master changes the ROLL conversion to 50 and Purchase cancels 1 ROLL of the allocation, then the cancel stores 100 PCS (the frozen ratio) | - | service test |
| AC36 | BR16 | (1) Given the line of AC1, when a body of the old dialog without `cancel_unit` holds the allocation entry of 1 (its value read from `active_qty`), then 422 with the reload message as one detail with the path `["root"]`, and every stored row and the version stay; `handleApiFormError` puts the message in the form `root`, which the old dialog renders. The same answer, with no change, holds for the checkbox close of the old dialog on the AC8 line: `cancel_qty` 2, one entry `min(100, 2) = 2`, `manual_cancel_qty` 0, no `cancel_unit` (DE2). (2) Given a line of 2 ROLL, ratio 100, without an allocation and with a manual part of 2 ROLL, when the old dialog sends a manual-only partial cancel of 1 ROLL and then a manual-only close of the last 1 ROLL (no entries, no marker), then both answer 200 and the line `cancelled_qty` becomes 1, then 2. (3) When the new dialog sends the allocation entry of 1 on the AC1 line with `cancel_unit: "LINE"`, then it stores 100 PCS | - | route test, logic test |

QA scope: black box AC1–AC36, white box BR1–BR16, abuse cases AB1–AB10. Internal evidence, recorded with the reason, for the
cases that no public path reaches: AC5 and AC21 (helper tests), AC6 (golden G7), AC24 (migration test and the draft delete
service test), AC25 (migration test).

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Cancel unit mismatch | Purchase cancels 1 ROLL of a line twice; the old writer stores 1, then 2 in a PCS column | The stored value is 100 PCS, then 200 PCS (AC1) | BR1, BR2 | service test | implemented |
| AB2 | Rounding drift | Many small cancels on a fractional ratio push the stored total above the allocation | Each cancel converts the running total once; the exact bound refuses the cancel that passes the allocation (AC3, AC4) | BR3, BR4 | service test, golden | implemented |
| AB3 | Manual cancel of allocated quantity | A partial cancel puts quantity on the manual bucket although the line holds no manual part, so the WO stays reserved for quantity that will never arrive | 422 before any write; a close gets the server split (AC10) | BR6, BR7 | route test | implemented |
| AB4 | Cross-scope cancel | (1) A request without a token. (2) A token without the order permission of any PO category, with a valid and with an invalid body. (3) A token with the order permission of another PO category only (for example `LOCAL:order` on an `IMPORT` PO), with a valid and with an invalid body. Each valid body carries `cancel_unit: "LINE"` | (1) 401. (2) 403 from the route middleware for both bodies, before the body schema (`po.route.ts:102`). (3) 400 for the invalid body (the middleware passes and the body schema runs first); 403 from the service category check for the valid body (`po.service.ts:1585`), on an item `IMPORT` PO and on an old `IMPORT` PO with an RM line (the category check runs before BR15 and BR16). Nothing changes in each case. All of (1), (2), and (3) are regressions: staging `72f15a9da9` already gives these answers, because it checks the category right after the lock and before any write (`po.service.ts:1583-1595`), and its plain cancellation object strips `cancel_unit`. The new part is the 404 without a write for a holder of the `IMPORT` order permission on the old PO (AC30, fails first) | S01, S05, BR11, BR15 | route test | implemented |
| AB5 | Double cancel by resend | The same cancel body is sent twice after a lost answer | The second answers 409 `STALE_PURCHASE_ORDER_VERSION`; one cancel is stored (AC22) | BR11, S11 | route test | implemented |
| AB6 | Tampered close split | A close sends a split that charges the later WO, or a split that does not add up | The server derives the split in the stable order; a split that does not add up answers 422 (AC17) | BR8, BR9 | service test | implemented |
| AB7 | Cancel against amend | A cancel and an amend of one PO run at the same time | They run one after the other under the PO row lock. The second writer answers by its own check order: a cancel answers 409 `STALE_PURCHASE_ORDER_VERSION`; an amend answers 409 when the PO is still amendable and 422 (status) after a cancel that ended the PO in `CANCELLED`. The loser writes nothing | D12, D14, BR11 | race test | implemented |
| AB8 | Duplicate entries | One body repeats an `item_slug` in `cancellations[]`, or repeats a `work_order_id` in one `allocation_cancellations[]`, so one row would be checked twice against the same start value | 400 from the shared schema (`po.schema.ts:147-176`, `:210-225`) before the service runs; nothing changes. A regression: the staging schema already refuses both | BR3, BR6 | route test | implemented |
| AB9 | Close against a new Incoming | A close of 100 PCS waits for the PO row lock while another transaction, which holds that lock, inserts an active Incoming of 60 PCS and commits without a change of the PO version | The cancel reads the cancel room after the lock: room 40, so 422 with the close message, and nothing changes. (The Incoming insert checks its FK to the PO with `FOR KEY SHARE`, so it cannot commit from a third connection while the PO row is held `FOR UPDATE`; the test inserts it in the blocker transaction) | BR13, D12 | race test | implemented |
| AB10 | Stale tab after the deploy | A browser tab that still runs the old cancel dialog sends allocation buckets in the item unit, which the new API would read as line units | The old dialog fills the buckets from `active_qty`, so on a line with an allocation its form always holds allocation entries and never the empty split. It runs `RequestPurchaseOrderSchema.parse` before the PATCH (`cancel-dialog.tsx:163-177`) and sends the PATCH only when the parse passes. A body that passes the parse, holds at least one allocation entry, and holds no marker gets 422 with the reload message in the form root before any write (AC36 (1), for example the checkbox close of AC8: one entry `min(100, 2) = 2`). A body without allocation entries answers 200 with or without the marker (AC36 (2), DG2). The parse rule: `PurchaseQuantitySchema` (`po.schema.ts:27-28`) applies to the line `cancel_qty` and to each allocation entry (`:147-155`), so an entry of 0, or any entry or total with more than 2 decimals after the float math of the dialog, fails in the browser: the dialog shows the error in its form root and sends no PATCH (DG1). Examples, not a closed list: (a) the zero entry of the checkbox close of the last 0.01 ROLL after AC7 (3); (b) the AC32 total of the entry 0.10 and the manual 0.20, 0.30000000000000004 (`cancel-dialog.tsx:123-127`); (c) "Batalkan sisa" on an open 0.30 with active allocations of 0.10 and 0.20, whose second entry is 0.30 − 0.10 = 0.19999999999999998 (`cancel-dialog.tsx:64-67`). Only a direct API call with such a body gets 400 from the shared schema, as on staging (DE2, DF2, DG1). On a line without an allocation the old manual-only bodies keep working (AC36 (2)). API control: on a copy of the AC8 line, a close of 2 ROLL with the empty split and no marker answers 200, stores the line `cancelled_qty` 2 ROLL and the allocation `cancelled_qty` `1 × 100 = 100 PCS`, and leaves a reservation of 0 PCS, so the marker check never refuses every close | BR16, BR9, H06 | route test | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | Never delete a `po_allocation_cancel_repairs` row. It has no foreign key, so it never blocks the hard delete of an allocation | The audit of a one-time repair stays after its allocation is gone (R30) |
| D13 | CHECK `cancelled_line_qty >= 0`. The upper bound of a partial cancel lives in the service, because the conversion reads two tables | A CHECK cannot read the line ratio (data.md → Data rules) |
| D12, D14 | The cancel keeps the staging lock order: `lockPurchaseOrder` (PO and supplier in one statement), the items, then the WOs. It reads the allocations and the version under the PO row lock | ARC decision 2026-12-24: the supplier-first change serves the Recommendation lock order, and its T32 owns it |
| H06 | Additive for the wire: one optional PO-level map `cancel_capacity` holds `room_qty` and the `active_line_qty` of each allocation; no key is added to the strict item object, which a deployed web build parses (L034), or to its allocation entries (a plain `z.object()` that strips a new key, DE1). The request gains the optional marker `cancel_unit`. Not additive in effect: the stored allocation cancel changes unit, the status refusal after a terminal cancel becomes 409, a close with an Incoming answers 422, an allocation entry without the marker answers 422 (BR16), and the dialog body changes. Deploy the API and the web together | A31; Q-D9-1; L034; L544; DC1 |
| S11 | No `idempotency_key` on the cancel. The version guard makes a resend safe: a committed first attempt raised the version (A30) | The FS12 key part stays a Known Deviation of this dialog |
| DS-M07 | The cancel dialog adopts DS-M07 because this change touches it (`docs/DESIGN.md:706-715`, Known Deviations `:944`, `:949`) | L510 |
| J02 | No queue job. The cancel runs in one transaction | Same as today |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Q40; Codebase findings |
| C2 | Actors, permissions, scope | Clear | existing `purchase:po:<category>:order`; no new key |
| C3 | Scope and non-goals | Clear | user 2026-12-24 (D9 split); Problem and impact |
| C4 | Rules and examples | Clear | BR1–BR16 with AC1–AC36 |
| C5 | Data, lifecycle, delete strategy | Clear | data.md; D11 row above |
| C6 | States and transitions | Clear | PO status unchanged; BR11 check order; BR14 closed allocation |
| C7 | UX flow and list mode | Clear | existing cancel dialog; no list screen (ui.md) |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB10; Q-R23a, Q-R23b, Q-D9-1; RB1; BR14 |
| C9 | Integrations and background work | N/A | no queue, no integration endpoint |
| C10 | Non-functional, privacy, compliance | Clear | one transaction per cancel; one migration transaction |
| C11 | Impact on modules and the contract | Clear | Codebase findings; data.md → Readers and Writers; api.md |
| C12 | Terminology | Clear | "allocation", "line unit", "item unit" come from `docs/modules/purchase/po-qc-items/`; "closed allocation" is BR14 |
| C13 | Completion signal | Clear | AC1–AC36; the rehearsal counts (plan) |

## Clarifications

### Session 2026-12-24 (user, carried from recommendation-approval)

- Q40 (DESIGN review r3 of recommendation-approval): the allocation cancel units? → A: fix the cancel units with a data repair migration. The API converts each allocation `cancel_qty` (line unit) to the item unit with the line ratio before the compare and the store. The web dialog fills the buckets in the line unit. A data-preserving migration repairs every stored `cancelled_qty` of a line with a ratio other than 1, raises when a value would exceed `allocated_qty`, and reports the row count. The plan adds a rehearsal on a production dump. The user accepts that the defect reaches production when item release 1 ships first (user)
- Q-R23a (PLAN review r23): a fractional remainder that no partial cancel can take? → A: "Close-cancel uses exact". A cancel that closes the whole open remainder splits across the allocations by the exact conversion without the rounding per allocation; a partial cancel keeps the rounded bound. A line can always be closed (BR7; BR13 adds the Incoming condition) (user)
- Q-R23b (PLAN review r23): old data with a negative manual part? → A: "Capacity floor 0 + report". A negative manual capacity counts as 0. The rehearsal on the production dump counts and lists these lines. No stored manual part changes (BR6) (user)
- D9 split: the PO cancel allocation unit fix leaves the Recommendation approval plan and gets its own branch from `staging`. It merges into `staging` first (user, 2026-12-24)

### Session 2026-12-24 (user, DESIGN and PLAN review r1 of this branch)

- Q-D9-1 (D1-R1-F2, P1-R1-F1, P2-R1-F1): a close of a line with an active Incoming? → A: "Close only without Incoming". A close (cancel of the whole open remainder) is allowed only when the line has no active Incoming and no receipt that is not yet counted. Otherwise the "Batalkan sisa" checkbox shows the reason (finish or cancel the Incoming first) and the server refuses a close with 422 before any write. A partial cancel inside the free room (open − Incoming − uncounted) works (BR13, AC26) (user, 2026-12-24)

### Session 2026-12-25 (user, CODE review r1 of the be track)

- Q-D9-2 (B3-R1-F1, a high design finding): the repair of a line that the old dialog already closed (open 0)? → A: "Terapkan aturan close". The repair replays the close storage rule (RA1, RB1) on each closed line from a fresh state, so the part that was not received is released in full and no reservation opens again. Lines that are still open keep the conversion of data.md step 3. The rehearsal reports the closed lines and their changed allocations (data.md → Repair step 5) (user, 2026-12-25)

### Design decisions (ARC, the orchestrator of recommendation-approval, 2026-12-24)

- RA1 (PLAN review r24): a close stores `cancelled_qty = allocated_qty` on each allocation that it closes. `cancelled_line_qty` gets its share at 2 decimals by the largest-remainder method, ties in the stable order. For a closed allocation `cancelled_qty` is not derived from `cancelled_line_qty`. The bound of BR3 applies to a partial cancel only.
- RA2 (PLAN review r24): the stable allocation order is `created_at`, then `id`, in the PO detail read and in the cancel.
- RA3 (PLAN review r24): the dialog keeps zero buckets in the form and leaves zero allocation entries out of the body. A close sends the empty split and the server derives it.

### Design decisions (ARC, the orchestrator of this branch, 2026-12-24, review r1)

- The `lockPurchaseOrder` order change (supplier before PO) serves the Recommendation lock order, not D9. D9 drops it; the D9 cancel keeps the staging lock order. Recommendation T32 owns it (D1-R1-F4, P1-R1-F3).
- An allocation whose stored `cancelled_qty` equals `allocated_qty` is closed: `active_qty` 0, `active_line_qty` 0, and no later cancel or amend charges it, whatever `cancelled_line_qty` holds (BR14; D1-R1-F1, P1-R1-F2).
- The old PO with an `rm_id` line gets the not-found answer of `resolveDetail` before any write (BR15, DA5).

### Design decisions (ARC, the orchestrator of this branch, 2026-12-24, review r2)

- The migration SQL holds its own `BEGIN;` and `COMMIT;`, because Prisma Migrate does not wrap a PostgreSQL migration. The
  recovery after a failed deploy runs `migrate resolve --rolled-back` before the next deploy (DB1; data.md → Migration notes).
- A response without the cancel room (an old API) means "room unknown": the dialog hides "Batalkan sisa" with its reason,
  bounds the typed total by `open_qty`, and leaves the decision to the server (DB4; ui.md).
- The public snapshot of the deleted-draft audit removes `cancelled_line_qty` (DB5; api.md, data.md → Readers).
- The route answers 403 before the body schema only for a token without the order permission of any category; a token with
  the order permission of another category gets 400 for an invalid body and 403 from the service for a valid body (DB6; AB4).

### Design decisions (ARC, the orchestrator of this branch, 2026-12-24, review r3)

- No new key in the strict item object or its allocation entries (DC1; H06, L034; r5 DE1: the entries strip a new key): the cancel room and the `active_line_qty` of each allocation sit
  in one optional PO-level map `cancel_capacity`, keyed by item slug and `work_order_id`, like `item_quantities`. An absent
  map means "room unknown".
- The stale-tab guard (DC1, option 1, L544): the new dialog sends `cancel_unit: "LINE"`; an allocation entry without it
  answers 422 with the reload message (BR16, AC36, AB10). Review r4 moved the check and the message path (below).
- The check order of the cancel: the category permission (403) comes before the old PO refusal (BR15, 404) (DC5).
- A received but not counted quantity on staging is a received COUNT lot with `counted_at` null; AC26 (2) uses that state (DC4).
- The dialog reason texts name the QC count for an uncounted receipt and offer no partial cancel when the room is 0 (DC6; ui.md).
- The migration has one final folder name: a rename before the merge when `staging` gets a later migration first; the
  runbook recovery takes that name (DC7; data.md).

### Design decisions (ARC, the orchestrator of this branch, 2026-12-25, review r4)

- The stale-tab 422 carries one detail with the path `["root"]`, so `handleApiFormError` shows it in the form root of the
  old dialog (DD2; api.md → Errors).
- BR16 exempts every cancellation without allocation entries. The old-tab controls use a line without an allocation; the
  empty split of a close without the marker is an API control (DD3; AC36, AB10).
- The marker check runs after the category permission (403) and the BR15 refusal (404), before the version (409); AB4
  bodies carry the marker, and only the AC30 404 is new (DD4; flow.md → Check order of the cancel).
- One name `<D9 migration folder>` for the checksum, the predecessor cutoff, the runbook, and the rehearsal (DD5; data.md).

### Design decisions (ARC, the orchestrator of this branch, 2026-12-25, review r5)

- The entries of the response `allocations[]` are a plain `z.object()`: a parser strips a new key and does not refuse it.
  The change keeps that schema; only the item object is `.strict()` (DE1; api.md → GET `/:slug`).
- The old dialog parses its body before the PATCH. A zero entry stops it in the browser (no PATCH); an HTTP 400 comes only
  from a direct API call. Its checkbox close on the AC8 line sends one entry of 2 and gets the BR16 refusal (DE2; AC36,
  AB10).
- A rename of the D9 migration is allowed only before the first deploy to the staging server. After a rename, the
  orchestrator recreates the track dev and test databases empty and redeploys; the renamed folder never runs on a database
  that holds the old name (DE3; data.md → Merge rule).

### Design decisions (ARC, the orchestrator of this branch, 2026-12-25, review r6)

- The old dialog sends a PATCH only when its local parse passes. The parse fails in the browser on a zero entry (AC7 (3))
  and on a `cancel_qty` with more than 2 decimals from the float sum of the buckets (AC32: 0.30000000000000004). Only a
  body that passes the parse reaches the BR16 check (DF2; AB10, api.md, flow.md).

### Design decisions (ARC, the orchestrator of this branch, 2026-12-25, review r7 lows)

- The browser refusals of the old dialog are a rule, not a closed list: `PurchaseQuantitySchema` applies to the line
  `cancel_qty` and to each allocation entry, so an entry of 0, or any entry or total with more than 2 decimals after the
  float math, fails before the PATCH. A third example: "Batalkan sisa" fills 0.30 − 0.10 = 0.19999999999999998 (DG1;
  AB10, api.md, flow.md).
- The 422 needs a body with allocation entries and no marker; a body without allocation entries answers 200 (DG2; AB10).

### Design decisions (ARC, this branch, 2026-12-24)

- RB1 (PLAN review r25 of recommendation-approval, P1-R25-F1, P3-R25-F1, P4-R25-F1, transferred): in a close, the partly filled allocation stores its exact fill rounded down to 2 decimals. The closed allocations take the rest of the allocation part by the largest remainder. Proof and the three counterexamples: [flow.md](flow.md#close-storage-rule-ra1--rb1). Consequence: the share of the partly filled allocation in `cancelled_line_qty` is less than 0.01 line unit below its exact fill (AC13–AC15).
- RB2 (P3-R25-F2, transferred): the cut capacity of an allocation is at least 0 before the amend sums it (BR10, AC21).
- Wire source of the cancel room (D1-R1-F2, P1-R1-F1; place changed by DC1): the PO detail gives `cancel_room_qty` in the PO-level map `cancel_capacity`, the value of `arrivalRoomQty`; the dialog takes the partial room and the close condition from it and `open_qty` (BR13).
- ASSUMPTION A30 (carried): the cancel request has no `idempotency_key`; the dialog adopts DS-M07 through the version guard (BR11). The start bundle may add a key instead.
- ASSUMPTION A31 (carried): `active_line_qty` is a derived read-only field of the PO detail (BR5). The start bundle may change it.

## Ready

Ready: 2026-12-24, user (rules carried from recommendation-approval discovery Q40, Q-R23a, Q-R23b)

SA hand-off: the screen is the existing cancel dialog; `ui.md` holds its requirements. Self-review A passed (plan ledger row `self-review SA`). Next: ARC. Open questions for ARC: none.

## Open questions

- None.
