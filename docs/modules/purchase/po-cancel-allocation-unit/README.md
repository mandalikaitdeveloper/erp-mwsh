# Purchase — PO cancel: the unit of the allocation cancel

Status: designed (design 2026-12-24); every item is `planned (docs/plans/2026-12-24-po-cancel-allocation-unit.md)`
Design: [ui.md](ui.md), [api.md](api.md), [data.md](data.md), [flow.md](flow.md)
Owner modules: backend `apps/api/src/modules/application/purchase/po/` and `purchase/internal/`, contract `packages/shared/src/purchase/po/`, frontend `apps/web/src/features/purchase/po/`
Base path: `/api/app/purchase/po`
Plans: [2026-12-24-po-cancel-allocation-unit](../../../plans/2026-12-24-po-cancel-allocation-unit.md)
Source: the rules of BR29 of `feature/recommendation-approval-v3` (commit `7c685d9a01`), its PLAN reviews r21–r25, and the user answers Q40, Q-R23a, Q-R23b. The user moved them to this branch on 2026-12-24 (D9).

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
  can always be closed, and the stored rows of the old writer are repaired once.
- Success signal: the cases AC1–AC25 pass, and the rehearsal on a production dump repairs every
  affected row and raises on none.
- Non-goals: a new cancel endpoint, an `idempotency_key` on the cancel (A30), a change of the WO
  approval flow, any Recommendation rule, and a change of a stored manual part (Q-R23b).
- Affected modules: `purchase/po` (cancel, detail read, amend), `purchase/internal` (cancel helpers,
  `lockPurchaseOrder`), the web cancel dialog.
- Affected data: `po_work_order_allocations` (new column `cancelled_line_qty`), new table
  `po_allocation_cancel_repairs`.
- Merge order (user 2026-12-24): this branch merges into `staging` before
  `feature/recommendation-approval-v3`. That branch then rebases on it, because its BR16 floor and
  its revision checks read the allocation `cancelled_qty` in the item unit.

## Codebase findings

- Exists: `POWorkOrderAllocation` stores `allocated_qty` and `cancelled_qty`, both `Decimal(18,2)`
  (`apps/api/prisma/schema.prisma:2371-2388`). The CHECK `po_work_order_allocations_quantity_check`
  holds `cancelled_qty <= allocated_qty` (`migrations/20260811160000_purchase_po_open_plan1/migration.sql:270-272`). No trigger reads the table.
- Exists: a PO line stores the frozen ratio `item_unit_ratio_n / item_unit_ratio_d`, the item
  quantity of one line unit (`schema.prisma:2172-2173`). `allocated_qty` is in the item unit:
  `orderedEqualsManualPlusAllocated` compares ordered = manual (line unit) + allocated (item unit)
  in the item unit (`purchase/internal/purchase-order.shared.ts:466-474`).
- Exists, and wrong today: the cancel adds the allocation `cancel_qty` (line unit) to
  `cancelled_qty` and compares it with `allocated_qty` with no conversion
  (`purchase/po/po.service.ts:1633-1692`; the write at `:1709-1720`). The web dialog fills each
  allocation bucket up to `active_qty`, which is in the item unit (`cancel-dialog.tsx:53-70`).
- Exists: `assertCancellationDistribution` checks only `cancel_qty = Σ allocation cancel + manual`
  (`purchase-order.shared.ts:240-253`). So a manual cancel can close a line and keep the allocation
  reserved (`fetchReservedByWorkOrder`, `po.service.ts:960-979`).
- Exists: the cancel checks the status (`po.service.ts:1586-1590`, `ValidationError`, 422) before
  the version (`:1591-1593`, 409 `STALE_PURCHASE_ORDER_VERSION`).
- Exists: the cancel reads the allocations with no `orderBy` (`po.service.ts:1600-1602`), and so does
  the PO detail read (`resolveDetail`, `:128-139`).
- Exists: the open remainder of a line for a cancel is `arrivalRoomQty(coverage)`: ordered minus
  cancelled, receipts, active Incoming, and uncounted QC receipts (`po.service.ts:1647-1659`).
- Exists: the amend cut takes the manual part first, then the allocations from the newest WO
  (`purchase/po/amend/amend.utils.ts:148-186`). Its manual part subtracts the item-unit allocation
  cancel from the line-unit line cancel (`:163-164`).
- Exists: `lockPurchaseOrder` locks the PO and the supplier in one `FOR UPDATE OF po, supplier`
  statement (`purchase-order.shared.ts:777-790`). `createDraft` locks the supplier before the items
  and names that order as the order of every PO writer (`po.service.ts:1142-1153`).
- Exists: exact ratio helpers `quantityInItemUnit`, `compareRatio`, and `parseRatio`
  (`packages/shared/src/lib/unit-ratio.ts:61-80`, `:145`).
- Data: the ratio columns come with `20261214140000_po_qc_item_key` (item release 1). An old RM line
  has no ratio (CHECK `purchase_order_items_item_unit_check`, `migration.sql:85`). The item migration
  sets the ratio 1/1 on every line it moves (`apps/api/scripts/item-migration/stage-item-keys.ts:85`).
  So only a new item line with a ratio other than 1 can hold a wrong stored value.
- Readers of the allocation `cancelled_qty` (to audit in the plan): `lib/purchase-coverage/coverage.ts`,
  `forecast/rm/internal/rm-open-po.shared.ts`, `forecast/rm/rm-forecast.service.ts`,
  `forecast/internal/sign-off/recommendation-stage.shared.ts`, `purchase/internal/purchase-order-lines.shared.ts`,
  `purchase/po/candidates/candidates.open-work-orders.shared.ts`, `purchase/po/prodev-source/prodev-source.service.ts`,
  `purchase/tracking/tracking.shared.ts`, `purchase/tracking/production-batch.shared.ts`, and the amend.
- Practice: an exact rational conversion with one rounding at the end avoids a drift of stepwise
  rounding. Source: the repo's own decision for the PO line unit, `docs/modules/purchase/po-qc-items/README.md`
  (BR8, BR15, exact ratios), and L315.
- Recommendation: keep `cancelled_qty` in the item unit, add a running line-unit total, convert once
  per cancel from the total, and repair the old rows in a data-preserving migration.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Purchase | Cancel the open quantity of an ordered PO line | `purchase:po:<category>:order` (existing) | PO category | implemented |
| Purchase reader | Read the PO detail with `active_line_qty` | `purchase:po:<category>:read` (existing) | PO category | planned |

No new permission key.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | The allocation `cancelled_qty` is in the item unit, like `allocated_qty`. The PO cancel keeps `cancel_qty`, `allocation_cancellations[].cancel_qty`, and `manual_cancel_qty` in the PO line unit. | Q40 | service | planned |
| BR2 | Each allocation keeps the running total of its cancels in the line unit, `cancelled_line_qty`. The cancel adds the allocation `cancel_qty` to that total first. Only the PO cancel adds to it. | Q40; R28 | service + DB | planned |
| BR3 | A partial cancel converts the new running total with the exact line ratio (`@erp/shared` `unit-ratio`, factor 1 for a line without a ratio). It refuses the cancel with 422 `VALIDATION_ERROR` when the exact converted total is above `allocated_qty`. It compares two exact values, never rounded values. | Q40; R28 | service | planned |
| BR4 | A partial cancel stores `cancelled_qty` = the exact converted total rounded half up to 2 decimals. It rounds from the total, never from the earlier rounded value, so the rounding never adds up. When the total equals the line equivalent of the allocation, it stores `allocated_qty`. | Q40; R28 | service | planned |
| BR5 | The PO detail gives each allocation `active_line_qty`, the quantity that a partial cancel can still take in the line unit: `max(0, floor2(allocated_qty × d / n) − cancelled_line_qty)`, exact, `floor2` = round down to 2 decimals. It is derived, never stored. The cancel dialog fills the allocation buckets from it and never converts `active_qty`. `active_qty` stays in the item unit. | Q40; A31 (G2) | service + UI | planned |
| BR6 | A partial cancel refuses a `manual_cancel_qty` above the manual part that the line still holds, in the line unit: `manual_qty − (cancelled_qty − Σ cancelled_line_qty)` of the line. It answers 422 `VALIDATION_ERROR` before any write. A negative manual part (old data) counts as 0. No stored value changes. | PY3; Q-R23b | service | planned |
| BR7 | A cancel whose `cancel_qty` equals the open remainder of the line is a close. The server derives the split, allocation first, by the exact conversion, without the bound of `active_line_qty`, so a line can always be closed. Storage: see flow.md part 8 (RA1, RB1). A closed allocation stores `cancelled_qty = allocated_qty`. A partly filled allocation stores its fill rounded down to 2 decimals in `cancelled_line_qty`, so its exact converted total stays at or below `allocated_qty`, and keeps BR4. The closed allocations take the rest of the allocation part by the largest-remainder method. The stored shares add up exactly to the allocation part. | Q-R23a; RA1; RB1 | service | planned |
| BR8 | The stable allocation order is `created_at`, then `id`. The PO detail read and the cancel read the allocations in this order, so a close charges the same WO first that the dialog lists first. | RA2 | service | planned |
| BR9 | A request may send an empty split for a close (`allocation_cancellations: []`, `manual_cancel_qty: 0`). A non-empty split must still add up to `cancel_qty`. A partial cancel keeps the distribution check, so an empty split on a partial cancel answers 422. The dialog sends the empty split for every close and leaves each zero allocation entry out of every body. | RA3; `purchase-order.shared.ts:240-253` | service + UI | planned |
| BR10 | The amend cut keeps each allocation at or above its exact cancel. The manual part of the amend is `manual − (cancelled − Σ cancelled_line_qty)` in the line unit. The cut capacity of an allocation is `max(0, allocated_qty − max(cancelled_qty, ceil(exact cancel)))`, with `ceil` to the stored precision (2 decimals, or whole for an FG item). When the cut is above the sum of the capacities, the amend answers 422 on `items[i].ordered_qty` before any write. | PY3; P3-R25-F2 | service | planned |
| BR11 | The PO cancel checks the permission, then `expected_version` (409 `STALE_PURCHASE_ORDER_VERSION`), then the status (422). A resend after a cancel that ended the PO in `CANCELLED` answers 409. The cancel dialog shows a lost answer as an uncertain outcome (DS-M07) and resends with the same `expected_version`. | G4; A30 | service + UI | planned |
| BR12 | A data-preserving migration repairs every stored allocation `cancelled_qty` on a line with a ratio other than 1. The stored value is the old running total in the line unit, so it becomes `cancelled_line_qty`, and `cancelled_qty` is derived by BR4. The migration runs once, before the new API starts. It raises and changes nothing when a repaired value would exceed `allocated_qty`. It keeps the old and the new value in `po_allocation_cancel_repairs`, which has no foreign key, and reports the row count. | Q40; R29; R30 | migration | planned |

## Acceptance criteria

The quantities are line unit `ROLL`, `unit` and item unit `PCS`, `kg`. "Ratio r" is the item quantity of one line unit.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR2, BR4 | Given an allocation of 200 PCS on a line of 2 ROLL, ratio 100, when Purchase cancels 1 ROLL with an allocation cancel, then `cancelled_line_qty` is 1, `cancelled_qty` is 100 PCS (not 1), `active_line_qty` is 1, and the reserved quantity of the WO is 100 PCS; a second cancel of 1 ROLL stores 2 and 200 PCS | - | service test, golden G1 |
| AC2 | BR3 | Given the line of AC1 before any cancel, when Purchase sends an allocation cancel of 3 ROLL, then 422 and nothing changes | - | service test |
| AC3 | BR3, BR4 | Given an allocation of 2.00 kg on a line of 3 ROLL, ratio 2/3, when Purchase cancels 1 ROLL three times, then `cancelled_line_qty` is 1, 2, 3 and `cancelled_qty` is 0.67, 1.33, 2.00; a fourth cancel answers 422 (exact 8/3 > 2) | - | service test, golden G2 |
| AC4 | BR3 | Given an allocation of 1 kg, ratio 1/3, with a running total of 2.99 ROLL (`cancelled_qty` 1.00), when Purchase cancels 0.02 ROLL of the allocation, then 422 (exact 1.00333 > 1, the rounded 1.00 would pass); a cancel of 0.01 ROLL stores 1.00 | - | service test, golden G5 |
| AC5 | BR3, BR4 | Given an allocation of 5 on a line with no ratio, when the cancel helper takes 2, then `cancelled_qty` is 2.00 and `active_line_qty` is 3 (factor 1) | - | helper test, golden G6 |
| AC6 | BR4, BR5 | Given an allocation of 999999.99 kg, ratio 1/3, when Purchase cancels 1000000, then `cancelled_qty` is 333333.33 and `active_line_qty` is 1999999.97 | - | golden G7 |
| AC7 | BR4, BR5 | (1) An allocation of 1 kg on a line of 3 ROLL, ratio 1/3, after a cancel of 2 ROLL: `cancelled_qty` 0.67, `active_qty` 0.33, `active_line_qty` 1; a cancel of 1 ROLL then stores 1.00. (2) An allocation of 0.01 kg on 3 units, ratio 1/300, after a cancel of 1 unit: `cancelled_qty` 0.00, `active_line_qty` 2; a cancel of 2 then stores 0.01. (3) The allocation of case 1 after totals of 2.99 ROLL: `cancelled_qty` 1.00, `active_qty` 0, `active_line_qty` 0.01. (4) An allocation of 1.01 kg, ratio 2/3, no cancel: `active_line_qty` 1.51; a cancel of 1.51 stores 1.01 and `active_line_qty` 0 | - | service test, golden G3, G4, G5, G8 |
| AC8 | BR5, BR9 | Given a line of 2 ROLL, ratio 100, with an allocation of 100 PCS (`active_line_qty` 1) and a manual part of 1 ROLL, when Purchase enters a cancel of 2 ROLL, then the form shows the allocation bucket 1 ROLL and the manual bucket 1 ROLL, and the body is the empty split of a close; the server stores 100 PCS. When Purchase enters a partial cancel of 1 ROLL, then the body holds `allocation_cancellations` with 1 in ROLL, and the server stores 100 PCS. The old dialog fills 2 (it reads 100 as ROLL) | `/purchase/po/$slug` | UI test, route test |
| AC9 | BR5 | Given the three cases of AC7 (1)–(3), when Purchase opens the cancel dialog after the first step, then the allocation bucket room is 1 ROLL, 2 units, and 0.01 ROLL, each from `active_line_qty` (a conversion of `active_qty` gives 0.99, 3, and 0) | `/purchase/po/$slug` | UI test |
| AC10 | BR6, BR7 | Given an item line of 200 PCS, ratio 1/1, an allocation of 200 PCS, 100 PCS received, and a manual part of 0, when Purchase sends a partial cancel of 50 with `manual_cancel_qty` 50, then 422 and the quantities, the version, and the status stay; when Purchase closes the 100 PCS remainder with the whole close on the manual bucket, then the server derives the split and the allocation takes 100 PCS | - | route test, golden G9 |
| AC11 | BR6, BR7 | Given an item line of 200 PCS, ratio 1/1, fully allocated, no receipt, and an old manual cancel of 50 PCS (line `cancelled_qty` 50, `cancelled_line_qty` 0), when Purchase closes the 150 PCS remainder, then it works; on a copy, a partial allocation cancel of 100 PCS with `manual_cancel_qty` 0 works (the floor 0); a manual cancel of 10 PCS answers 422 | - | service test, golden G12 |
| AC12 | BR7, BR9 | Given an item line of 0.02 unit, ratio 3/2 kg, three allocations of 0.01 kg (`active_line_qty` 0 on each), and no manual part, when Purchase closes 0.02 unit with the empty split, then each allocation stores `cancelled_qty` 0.01 kg, `cancelled_line_qty` is 0.01, 0.01, 0.00 in the stable order, the line `cancelled_qty` is 0.02, and no reserved quantity is left; a partial cancel of 0.01 unit answers 422 in the manual bucket and in an allocation bucket (exact 0.015 kg > 0.01 kg) | `/purchase/po/$slug` | route test, UI test, golden G11 |
| AC13 | BR7 | Given an item line of 0.02 unit, ratio 10 kg, allocations 0.03, 0.08, 0.09 kg in the stable order, no manual part, and 0.01 unit received, when Purchase closes the 0.01 unit remainder with the empty split, then the close works: the first allocation stores `cancelled_qty` 0.03 and `cancelled_line_qty` 0.01, the second stores 0.00 and 0.00, the third is unchanged, the line `cancelled_qty` is 0.01, and the reserved quantity left is 0.17 kg | `/purchase/po/$slug` | route test, UI test, golden G15 |
| AC14 | BR7 | Given an item line of 0.02 unit, ratio 6 kg, allocations 0.02, 0.05, 0.05 kg, no manual part, and 0.01 unit received, when Purchase closes 0.01 unit, then the first allocation stores 0.02 kg and 0.01, the second stores 0.00 and 0.00, the third is unchanged, and the reserved quantity left is 0.10 kg | - | service test, golden G13 |
| AC15 | BR7, BR8 | Given an item line of 0.02 unit, ratio 5 kg, allocations 0.01, 0.01, 0.04, 0.04 kg, no manual part, and 0.01 unit received, when Purchase closes 0.01 unit, then the first allocation stores 0.01 kg and 0.01 (the tie goes to the first in the stable order), the second stores 0.01 kg and 0.00, the third stores 0.00 and 0.00, the fourth is unchanged, and the reserved quantity left is 0.08 kg | `/purchase/po/$slug` | route test, UI test, golden G14 |
| AC16 | BR8 | Given an item line of 200 PCS, ratio 1/1, two WOs of 100 PCS each allocated with one `created_at` and inserted in the reverse of the `id` order, and 100 PCS received, when Purchase closes the 100 PCS remainder with the empty split, then the allocation with the smaller `id` takes 100 PCS and the other keeps 100 PCS; the PO detail lists the same allocation first | - | service test |
| AC17 | BR9 | Given the line of AC12, when Purchase sends a close with a non-empty split that does not add up to `cancel_qty`, then 422; given a partial cancel of 0.01 with the empty split, then 422 | - | service test |
| AC18 | BR10 | Given a line of 4 ROLL, ratio 100, with an allocation of 300 PCS and a manual part of 1 ROLL, and a cancel of 1 ROLL of the allocation, when Purchase amends the line to 2 ROLL, then the manual part is 0 and `allocated_qty` is 200 PCS (the old formula gives a negative manual part) | - | service test |
| AC19 | BR10 | Given a line of 36 units, ratio 1/300 kg, no manual part, an older WO allocation of 0.10 kg, and a newer WO allocation of 0.02 kg with a cancel of 4 units (exact 0.01333 kg, stored 0.01), when Purchase amends the line to 33 units, then the newer allocation stays 0.02 kg, the older one becomes 0.09 kg, and the allocations add up to 0.11 kg (the old formula leaves the newer one at 0.01 kg, below its exact cancel) | - | service test |
| AC20 | BR10 | Given a line of 9 units, ratio 1/300 kg, no manual part, three allocations of 0.01 kg, each with a cancel of 1.50 units (exact 0.005, stored 0.01), when Purchase amends the line to 6 units, then 422 on `items[0].ordered_qty` and every stored row stays | - | service test, golden G10 |
| AC21 | BR10 | Given the three closed allocations of AC12 (capacity `0.01 − 0.02` is below 0, so 0) and a fourth allocation of 0.09 kg, when the amend helper cuts 0.06 unit (0.09 kg), then the cut takes the fourth allocation and passes; a sum with the negative capacities would refuse it | - | helper test |
| AC22 | BR11 | Given a cancel of the last open quantity that ended the PO in `CANCELLED`, when the same body is sent again with the old `expected_version`, then 409 `STALE_PURCHASE_ORDER_VERSION` (not 422 "tidak dapat dibatalkan pada status ini"), and no value changes | - | route test |
| AC23 | BR11 | Given Purchase sends a cancel and the answer is lost, then the form is read-only, the warning `Alert` "Status penyimpanan belum pasti" shows "Periksa Data", the footer primary is "Kirim Ulang", and a close asks "Tutup tanpa memastikan status?"; when "Kirim Ulang" sends the same body and gets 409, then the dialog reloads the PO and shows the cancelled quantities of each sent line, also a line whose open quantity is now 0 | `/purchase/po/$slug` | UI test |
| AC24 | BR12 | Given a dump with an allocation of 300 PCS on a line of 3 ROLL, ratio 100, with stored `cancelled_qty` 1, and an allocation on a line without a ratio with `cancelled_qty` 5, when the repair migration runs, then the first stores `cancelled_qty` 100.00 and `cancelled_line_qty` 1.00 with one audit row (old 1, new 100, ratio 100/1), the second keeps 5 and 5 with no audit row, and the migration reports 1 row; a later delete of the first allocation row works and the audit row stays | - | migration test |
| AC25 | BR12 | Given a stored `cancelled_qty` of 4 on an allocation of 300 PCS, ratio 100, when the repair migration runs, then it raises with the allocation id and changes no row; given an allocation of 1.00 kg, ratio 1/3, with a running total of 3.01 ROLL (exact 1.00333, rounded 1.00), then it raises too | - | migration test |

QA scope: black box AC1–AC25, white box BR1–BR12, abuse cases AB1–AB7.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Cancel unit mismatch | Purchase cancels 1 ROLL of a line twice; the old writer stores 1, then 2 in a PCS column | The stored value is 100 PCS, then 200 PCS (AC1) | BR1, BR2 | service test | planned |
| AB2 | Rounding drift | Many small cancels on a fractional ratio push the stored total above the allocation | Each cancel converts the running total once; the exact bound refuses the cancel that passes the allocation (AC3, AC4) | BR3, BR4 | service test, golden | planned |
| AB3 | Manual close with a reserved allocation | A partial cancel puts the whole quantity on the manual bucket, so the line closes and the WO stays reserved | 422 before any write; a close gets the server split (AC10) | BR6, BR7 | route test | planned |
| AB4 | Cross-scope cancel | A token without `purchase:po:<category>:order` of the PO category cancels a line | 403; nothing changes; without a token 401 | S01, S05 | route test | planned |
| AB5 | Double cancel by resend | The same cancel body is sent twice after a lost answer | The second answers 409 `STALE_PURCHASE_ORDER_VERSION`; one cancel is stored (AC22) | BR11, S11 | route test | planned |
| AB6 | Tampered close split | A close sends a split that charges a later allocation first, or a split that does not add up | The server derives the split in the stable order; a split that does not add up answers 422 (AC16, AC17) | BR8, BR9 | service test | planned |
| AB7 | Cancel against amend | A cancel and an amend of one PO run at the same time | They run one after the other under the PO row lock; the second answers 409 `STALE_PURCHASE_ORDER_VERSION` | D12, D14 | race test | planned |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | Never delete a `po_allocation_cancel_repairs` row. It has no foreign key, so it never blocks the hard delete of an allocation | The audit of a one-time repair stays after its allocation is gone (R30) |
| D13 | CHECK `cancelled_line_qty >= 0`. The upper bound of a partial cancel lives in the service, because the conversion reads two tables | A CHECK cannot read the line ratio (data.md → Data rules) |
| D12, D14 | The cancel reads the allocations and the version under the PO row lock. `lockPurchaseOrder` takes the supplier row first, then the PO row, the order of `createDraft` | One lock order for every PO writer (P2-R9-F1) |
| H06 | Additive for the wire: `allocations[].active_line_qty` is a new optional response field. Not additive in effect: the stored allocation cancel changes unit, the status refusal after a terminal cancel becomes 409, and the dialog body changes. Deploy the API and the web together | A31; the old dialog would send item-unit buckets |
| S11 | No `idempotency_key` on the cancel. The version guard makes a resend safe: a committed first attempt raised the version (A30) | The FS12 part stays a Known Deviation of this dialog |
| DS-M07 | The cancel dialog adopts DS-M07 because this change touches it (`docs/DESIGN.md:706-715`, Known Deviations `:949`) | L510 |
| J02 | No queue job. The cancel runs in one transaction | Same as today |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Q40; Codebase findings |
| C2 | Actors, permissions, scope | Clear | existing `purchase:po:<category>:order`; no new key |
| C3 | Scope and non-goals | Clear | user 2026-12-24 (D9 split); Problem and impact |
| C4 | Rules and examples | Clear | BR1–BR12 with AC1–AC25 |
| C5 | Data, lifecycle, delete strategy | Clear | data.md; D11 row above |
| C6 | States and transitions | Clear | PO status unchanged; BR11 check order |
| C7 | UX flow and list mode | Clear | existing cancel dialog; no list screen (ui.md) |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB7; Q-R23a, Q-R23b; RB1 |
| C9 | Integrations and background work | N/A | no queue, no integration endpoint |
| C10 | Non-functional, privacy, compliance | Clear | one transaction per cancel; migration runs once |
| C11 | Impact on modules and the contract | Clear | Codebase findings; api.md |
| C12 | Terminology | Clear | "allocation", "line unit", "item unit" come from `docs/modules/purchase/po-qc-items/` |
| C13 | Completion signal | Clear | AC1–AC25; the rehearsal counts (plan) |

## Clarifications

### Session 2026-12-24 (user, carried from recommendation-approval)

- Q40 (DESIGN review r3 of recommendation-approval): the allocation cancel units? → A: fix the cancel units with a data repair migration. The API converts each allocation `cancel_qty` (line unit) to the item unit with the line ratio before the compare and the store. The web dialog fills the buckets in the line unit. A data-preserving migration repairs every stored `cancelled_qty` of a line with a ratio other than 1, raises when a value would exceed `allocated_qty`, and reports the row count. The plan adds a rehearsal on a production dump. The user accepts that the defect reaches production when item release 1 ships first (user)
- Q-R23a (PLAN review r23): a fractional remainder that no partial cancel can take? → A: "Close-cancel uses exact". A cancel that closes the whole open remainder splits across the allocations by the exact conversion without the rounding per allocation; a partial cancel keeps the rounded bound. A line can always be closed (BR7) (user)
- Q-R23b (PLAN review r23): old data with a negative manual part? → A: "Capacity floor 0 + report". A negative manual capacity counts as 0. The rehearsal on the production dump counts and lists these lines. No stored data changes (BR6) (user)
- D9 split: the PO cancel allocation unit fix leaves the Recommendation approval plan and gets its own branch from `staging`. It merges into `staging` first (user, 2026-12-24)

### Design decisions (ARC, the orchestrator of recommendation-approval, 2026-12-24)

- RA1 (PLAN review r24): a close stores `cancelled_qty = allocated_qty` on each allocation that it closes. `cancelled_line_qty` gets its share at 2 decimals by the largest-remainder method, ties in the stable order. For a closed allocation `cancelled_qty` is not derived from `cancelled_line_qty`. The bound of BR3 applies to a partial cancel only.
- RA2 (PLAN review r24): the stable allocation order is `created_at`, then `id`, in the PO detail read and in the cancel.
- RA3 (PLAN review r24): the dialog keeps zero buckets in the form and leaves zero allocation entries out of the body. A close sends the empty split and the server derives it.

### Design decisions (ARC, this branch, 2026-12-24)

- RB1 (PLAN review r25 of recommendation-approval, P1-R25-F1, P3-R25-F1, P4-R25-F1, transferred): in a close, the partly filled allocation stores its exact fill rounded down to 2 decimals. The closed allocations take the rest of the allocation part by the largest remainder. Proof and the three counterexamples: [flow.md](flow.md#po-cancel-and-the-allocation-unit) part 8. Consequence: the partly filled allocation keeps less than 0.01 line unit of reservation (AC13–AC15).
- RB2 (P3-R25-F2, transferred): the cut capacity of an allocation is at least 0 before the amend sums it (BR10, AC21).
- ASSUMPTION A30 (carried): the cancel request has no `idempotency_key`; the dialog adopts DS-M07 through the version guard (BR11). The start bundle may add a key instead.
- ASSUMPTION A31 (carried): `active_line_qty` is a derived read-only field of the PO detail (BR5). The start bundle may change it.

## Ready

Ready: 2026-12-24, user (rules carried from recommendation-approval discovery Q40, Q-R23a, Q-R23b)

SA hand-off: the screen is the existing cancel dialog; `ui.md` holds its requirements. Self-review A passed (plan ledger row `self-review SA`). Next: ARC. Open questions for ARC: none.

## Open questions

- None.
