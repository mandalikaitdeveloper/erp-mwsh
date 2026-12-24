# Purchase — PO cancel allocation unit — Flow

This file holds the cancel sequence, the parts of the fix, the close storage rule with its proof, the amend cut, the lock
order, and the check order. The rules are in [README.md](README.md#business-rules).

## Notation

- A PO line has the frozen ratio `n / d` (`item_unit_ratio_n / item_unit_ratio_d`): the item quantity of one line
  unit. A line without a ratio uses the factor 1. The cancel reads the ratio from the locked line row, never from the
  unit master (BR1).
- `L(a)` = `allocated_qty × d / n`, the exact line equivalent of an allocation, a rational number.
- `x(a)` = `cancelled_line_qty × n / d`, the exact item value of the running cancel total of an allocation.
- An allocation is **closed** when its stored `cancelled_qty` equals `allocated_qty` (BR14).
- `e(a)` = 0 for a closed allocation, else `max(0, L(a) − cancelled_line_qty)`: the exact line remainder.
- `floor2` rounds down to 2 decimals. `half_up2` rounds half up to 2 decimals. Every compare uses exact values
  (`compareRatio`, `quantityInItemUnit` of `@erp/shared/lib/unit-ratio`), never rounded values.

## PO cancel sequence

```mermaid
sequenceDiagram
    actor Purchase
    participant Web as Cancel dialog
    participant API as PATCH /:slug/cancel
    participant DB as Postgres
    Purchase->>Web: enter cancel_qty per line
    Web->>Web: fill allocation buckets from cancel_capacity, add buckets in cents
    Web->>API: body with expected_version, cancel_unit LINE, empty split for a close
    API->>API: authenticate (401), requireAnyPerm (403), validate body (400)
    API->>API: reason (422)
    API->>DB: lockPurchaseOrder (PO and supplier, one statement; no PO is 404)
    API->>API: category permission (403), old rm_id PO (404), cancel_unit marker of each split with allocations (422, BR16), expected_version (409), status (422)
    API->>DB: lock items with the frozen ratio, then WO rows, ascending id
    API->>DB: read allocations ORDER BY created_at, id
    API->>API: close or partial cancel per line
    API->>DB: one batch UPDATE for items, one for allocations (both cancel columns), PO status, totals, version
    API-->>Web: 200 PO detail with the PO-level map cancel_capacity
    Web-->>Purchase: close dialog, refresh PO detail
```

## PO cancel and the allocation unit

An allocation stores `allocated_qty` and `cancelled_qty` in the item unit. The cancel of a PO line
(`po.service.ts:1574-1791`; the allocation loop `:1668-1692`, the allocation write `:1709-1720`) takes the allocation
`cancel_qty` in the line unit. Today it compares that value with `allocated_qty` and adds it to `cancelled_qty` with no
conversion. The fix has eleven parts.

1. **The running total (R28, BR2).** Each allocation keeps `cancelled_line_qty`, the running total of its cancels in the
   line unit ([data.md](data.md#data-rules)). The cancel does not convert and round each cancel alone, because that adds
   a rounding error at each cancel. It adds the allocation `cancel_qty` to `cancelled_line_qty` first.
2. **The conversion (BR3, BR4).** A partial cancel on a closed allocation answers 422 (BR14). On an open allocation it
   converts the new total with the exact helpers. It refuses the cancel with 422 when `x(a)` of the new total is above
   `allocated_qty`. Otherwise it stores `cancelled_line_qty` = the new total and `cancelled_qty` = `half_up2(x(a))`. When
   `x(a)` equals `allocated_qty`, it stores `allocated_qty`. A rounded value that reaches `allocated_qty` closes the
   allocation (AC7 (3)). The rounding of one step never feeds the next step. A rounded value never exceeds
   `allocated_qty`, because `allocated_qty` has 2 decimals.
3. **The distribution check.** `assertCancellationDistribution` (`purchase-order.shared.ts:240-253`) keeps the compare
   of the sums in the line unit. It skips the empty split of a close (part 8, BR9).
4. **The dialog bucket (BR5, A31).** The cancel dialog (`cancel-dialog.tsx:53-70`) fills the buckets from `active_qty`
   today, which is in the item unit. A conversion of that rounded value back to the line unit loses the residue of a
   stepwise cancel. So the PO detail adds `active_line_qty` per allocation: 0 for a closed allocation, else
   `max(0, floor2(L(a)) − cancelled_line_qty)`. It is sent in the PO-level map
   `cancel_capacity[<item slug>].allocations[<work_order_id>]`, because the item object is `.strict()` and its
   allocation entries are a plain `z.object()` that strips a new key (H06, L034, DC1, DE1). `distributeAllocationFirst` and the bucket label read it, so the bucket and the room are in one unit.
   `active_qty` stays in the item unit.
5. **The check order (G4, BR11).** The route checks the permission before the body (`po.route.ts:102`). The service checks
   the version before the status. Today the status check (`po.service.ts:1586-1590`, 422) runs before the version check
   (`:1591-1593`, 409). A cancel can end the PO in `CANCELLED`, which is not a mutable status
   (`MUTABLE_ORDERED_PO_STATUSES`, `purchase-order.shared.ts:27-31`). So a resend after a lost answer gets 422, and the
   dialog cannot tell it from a refusal. With the version first, the resend gets 409 `STALE_PURCHASE_ORDER_VERSION`, and
   the dialog reloads the PO (AC22, AC23).
6. **The data repair (BR12).** One migration adds `cancelled_line_qty`, copies the old value, and repairs every stored
   allocation `cancelled_qty` once ([data.md](data.md#migration-notes)). The old writer stored each cancel as sent, so the
   stored value is the old running total in the line unit. The migration derives `cancelled_qty` from it by part 2 and
   raises when a repaired value would exceed `allocated_qty`.
7. **The manual bound (PY3, Q-R23b, BR6).** A partial cancel refuses a `manual_cancel_qty` above the manual part that
   the line still holds: `manual_qty − (cancelled_qty − Σ cancelled_line_qty)` of the line, in the line unit. It answers
   422 `VALIDATION_ERROR` before any write. A negative manual part (old data) counts as 0. No stored value changes.
8. **The close (Q-R23a, Q-D9-1, RA1, RA2, RA3, RB1, BR7, BR9, BR13).** A cancel whose `cancel_qty` equals the line
   `open_qty` is a close. When the line has an active Incoming or a received quantity that QC did not count yet
   (`cancel_room_qty` below `open_qty`), the server refuses the close with 422 and the close message (api.md) before any
   write. Otherwise the server derives the split by the exact conversion, allocation first, without the bound of
   `active_line_qty`. So a line without an Incoming can always be closed. The next section holds the storage rule.
9. **The cancel room (BR13).** A partial cancel keeps the existing room check: `cancel_qty` at most `arrivalRoomQty`
   (`po.service.ts:1647-1659`). The PO detail gives that value as `cancel_capacity[<item slug>].room_qty`, so the dialog
   uses the same number as the server. Without the map (an old API), the room is unknown (DB4).
10. **The old PO (BR15, DC5).** After `lockPurchaseOrder` and after the category permission check, the cancel checks
    whether the PO has a line without `item_id` (an `rm_id` line). It then answers 404 "Purchase Order tidak ditemukan", the
    answer of `resolveDetail` (`po.service.ts:186-187`), before any write. So a holder of another category gets 403 on an
    old PO too (AB4).
11. **The stale tab (BR16, DC1, DD2–DD4, L544).** A dialog of the old web sends the allocation `cancel_qty` in the item
    unit, and on a line with an allocation it always fills allocation entries (from `active_qty`). It parses the body with
    `RequestPurchaseOrderSchema` before the PATCH (`cancel-dialog.tsx:163-177`) and sends the PATCH only when the parse
    passes. `PurchaseQuantitySchema` (`po.schema.ts:27-28`) applies to the line `cancel_qty` and to each allocation entry,
    so an entry of 0, or any entry or total with more than 2 decimals after the float math of the dialog, fails in the
    browser with no PATCH (DG1). Examples: the zero entry of AC7 (3); the AC32 total 0.10 + 0.20 = 0.30000000000000004
    (`cancel-dialog.tsx:123-127`); the "Batalkan sisa" entry 0.30 − 0.10 = 0.19999999999999998 (`:64-67`). A body that
    passes the parse reaches the server (DE2, DF2). The new
    dialog sends `cancel_unit: "LINE"` on each cancellation. After the category permission and the BR15 refusal, and before
    the version check and any write, the server refuses a cancellation that holds allocation entries and no marker: 422
    "Halaman sudah usang. Muat ulang halaman, lalu ulangi pembatalan." with one detail on the path `["root"]`, so
    `handleApiFormError` shows it in the form root of either dialog. BR16 exempts a cancellation without allocation entries
    (manual only, or the empty split of a close).

## Close storage rule (RA1 + RB1)

**Order (RA2).** The cancel and `resolveDetail` read the allocations `ORDER BY created_at, id`. The walk uses this order.

**Payload (RA3).** A close may send an empty split (`allocation_cancellations: []`, `manual_cancel_qty: 0`). The server
derives the split from the stored rows. A non-empty split of a close must still add up to `cancel_qty`; the server
ignores its distribution and derives the split. The dialog sends the empty split for each close.

**Steps.** Let `C` be the `cancel_qty` of the close.

1. Compute the allocation part `P = min(C, half_up2(Σ e(a)))`. The manual part is `C − P`. A closed allocation adds 0.
2. Walk the allocations with `e(a) > 0` in the stable order, with the exact part left `R = P`. A closed allocation is
   never in the walk (BR14).
   1. When `e(a) ≤ R`, the allocation is **closed** by this close: subtract `e(a)` from `R`.
   2. Otherwise the allocation is **partly filled** with the exact fill `f = R`, and the walk stops.
   3. The walk also stops when `R` is 0. The allocations after the stop do not change.
3. The partly filled allocation `p` gets the share `s(p) = floor2(f)`.
4. The allocations `K` that this close closes get the cents left, `T = P − s(p) − Σ floor2(e(k))` (with `s(p) = 0` when no
   allocation is partly filled). Each gets `floor2(e(k))`. Then `T ÷ 0.01` of them get 0.01 more: the largest fractional
   part `e(k) − floor2(e(k))` first, ties in the stable order.
5. Store:
   - An allocation that this close closes: `cancelled_line_qty` += its share, `cancelled_qty = allocated_qty`.
   - The partly filled allocation: `cancelled_line_qty` += `s(p)`, `cancelled_qty = half_up2(x(p))` by part 2, or
     `allocated_qty` when `x(p)` equals it.
   - The line: `cancelled_qty` += `C`, as today.

**Proof of the three conditions.**

1. **The shares add up to `P`.** By step 4, `Σ shares = s(p) + Σ floor2(e(k)) + T = P`.
2. **`T ÷ 0.01` is between 0 and `|K|`, so step 4 is possible.**
   - With a partly filled allocation, `P = Σ e(k) + f` exactly. So `T = (f − floor2(f)) + Σ (e(k) − floor2(e(k)))`. Each
     term is at least 0 and less than 0.01, so `0 ≤ T < 0.01 × (|K| + 1)`. `T` is a whole number of cents, so
     `T ≤ 0.01 × |K|`.
   - With no partly filled allocation, `P` is `half_up2(Σ e(k))` or a smaller `C` that still holds every `e(k)`. So
     `|P − Σ e(k)| ≤ 0.005`, and the same bound gives `0 ≤ T ≤ 0.01 × |K|`.
3. **The partly filled allocation keeps the exact bound.** `s(p) ≤ f < e(p) = L(p) − cancelled_line_qty`. So the new
   total stays below `L(p)`, and `x(p) < allocated_qty`. Part 2 then stores `cancelled_qty ≤ allocated_qty`.
4. **An allocation that the close closes shows no room.** It stores `cancelled_qty = allocated_qty`, so it is closed
   (BR14): `active_line_qty` is 0 and no later close walks it again. Its `cancelled_line_qty` can exceed `L(k)` by at most
   0.01 line unit, because it gets at most one extra cent. No reader derives `cancelled_qty` from it again.

**Consequence (RB1).** The share of the partly filled allocation in `cancelled_line_qty` is `f − floor2(f)` below its exact
fill, less than 0.01 line unit. The claim holds for that stored share only. Its reservation in the item unit follows from
`half_up2(x(p))` and can differ by more, for example ratio 0.4 kg per unit and `f` = 0.065: the share is 0.06, the stored
`cancelled_qty` is 0.02 kg against an exact fill of 0.026 kg. The manual part never takes the difference. The line still
closes, because the line `cancelled_qty` grows by `C`.

**Why not the plain largest remainder over the walk (r25).** RA1 with the walk of `994985beff` gave the partly filled
allocation a share by the largest remainder over all fills. That share can be `ceil2(f)`, which puts `x(p)` above
`allocated_qty` (the three counterexamples below). Step 3 rounds the partly filled share down and moves its cent to an
allocation that the close closes, where the cent does no harm.

**Why the walk skips a closed allocation (review r1).** Without BR14 a second close reads `e(a) > 0` on an allocation
that a first close closed with a share below `L(a)`, and charges it again (D1-R1-F1, P1-R1-F2). The two-closes rows below
show the result with BR14.

### Examples of the close rule

| Case | Line | Allocations (stable order) | Close | Result of this rule |
|---|---|---|---|---|
| P1-R25-F1 (AC13) | 0.02 unit, ratio 10 kg per unit, 0.01 unit received, no manual part | a1 0.03 kg, a2 0.08 kg, a3 0.09 kg; `e` = 0.003, 0.008, 0.009 | `C` = 0.01, `P = min(0.01, half_up2(0.02))` = 0.01 | Walk: a1 closed (`R` 0.007), a2 partly filled (`f` 0.007). `s(a2) = floor2(0.007)` = 0.00. `T = 0.01 − 0 − floor2(0.003)` = 0.01, so a1 gets 0.01. a1: `cancelled_qty` 0.03, `cancelled_line_qty` 0.01. a2: 0.00 and 0.00. a3: unchanged. Shares 0.01 + 0.00 = 0.01 = `P`. Reservation left 0.08 + 0.09 = 0.17 kg. The r25 walk gave a2 0.01, so `x(a2)` = 0.10 kg > 0.08 kg |
| P3-R25-F1 (AC14) | 0.02 unit, ratio 6 kg per unit, 0.01 unit received, no manual part | a1 0.02 kg, a2 0.05 kg, a3 0.05 kg; `e` = 0.00333…, 0.00833…, 0.00833… | `C` = 0.01, `P` = 0.01 | Walk: a1 closed (`R` 0.00666…), a2 partly filled. `s(a2)` = 0.00. `T` = 0.01, so a1 gets 0.01. a1: 0.02 kg and 0.01. a2: 0.00 and 0.00. a3: unchanged. Reservation left 0.10 kg. The r25 walk gave `x(a2)` = 0.06 kg > 0.05 kg |
| P4-R25-F1 (AC15) | 0.02 unit, ratio 5 kg per unit, 0.01 unit received, no manual part | a1 0.01 kg, a2 0.01 kg, a3 0.04 kg, a4 0.04 kg; `e` = 0.002, 0.002, 0.008, 0.008 | `C` = 0.01, `P` = 0.01 | Walk: a1 closed (`R` 0.008), a2 closed (`R` 0.006), a3 partly filled (`f` 0.006). `s(a3)` = 0.00. `T` = 0.01, so one of a1, a2 gets 0.01: they tie (fraction 0.002 each), so a1 by the stable order. a1: 0.01 kg and 0.01. a2: 0.01 kg and 0.00. a3: 0.00 and 0.00. a4: unchanged. Reservation left 0.08 kg. The r25 walk gave `x(a3)` = 0.05 kg > 0.04 kg |
| G11 (AC12) | 0.02 unit, ratio 3/2 kg per unit, no receipt, no manual part | three allocations of 0.01 kg; `e` = 0.00666… each | `C` = 0.02, `P` = 0.02 | Walk: all three closed (the third `e` equals `R`). `T` = 0.02, so `T ÷ 0.01` = 2 of them get 0.01; the fractions tie, so a1 and a2. Each stores `cancelled_qty` 0.01 kg. `cancelled_line_qty` 0.01, 0.01, 0.00. Reservation left 0 |
| Two closes, D1-R1-F1 (AC27) | 0.02 unit, ratio 10 kg per unit, 0.01 unit received, a second open line keeps the PO `PARTIALLY_RECEIVED`; then an amend to 0.03 unit (the raise goes to the manual part) | a1 0.03 kg, a2 0.03 kg, a3 0.04 kg, a4 0.10 kg; `e` = 0.003, 0.003, 0.004, 0.010 | First close `C` = 0.01, `P` = 0.01; second close `C` = 0.03 − 0.01 − 0.01 = 0.01 | First: a1, a2, a3 closed (`R` 0 after a3), `T` = 0.01 goes to a3 (fraction 0.4 is the largest): (0; 0.03), (0; 0.03), (0.01; 0.04), a4 (0; 0); reservations 0, 0, 0, 0.10 kg, also after the amend. Second: a1–a3 are closed and skipped; a4 `e` = 0.010, closed, share 0.01: (0.01; 0.10). Reservations 0. Without BR14 the second close reads `e` = 0.003, 0.003 on a1, a2 and leaves a4 with 0.10 kg |
| Two closes, P1-R1-F2 (AC28) | 0.04 unit, ratio 3/2 kg per unit, 0.02 unit received, a second open line keeps the PO `PARTIALLY_RECEIVED` (one line alone would end `RECEIVED`, and the amend would answer 422); then an amend to 0.06 unit (the raise goes to the manual part) | a1, a2, a3 0.01 kg, a4 0.03 kg; `e` = 0.00666… ×3, 0.02 | First close `C` = 0.02, `P` = 0.02; second close `C` = 0.02 | First: a1, a2, a3 closed, `T` = 0.02 to a1, a2: (0.01; 0.01), (0.01; 0.01), (0; 0.01), a4 (0; 0); reservations 0, 0, 0, 0.03 kg, also after the amend. Second: a1–a3 skipped; a4 `e` = 0.02, closed: (0.02; 0.03). Reservations 0. Without BR14 the second close charges a3 again (`e` = 0.00666…) and leaves 0.01 kg on a4 |

Mutation checks of the rule (plan N18): a partly filled share by `half_up2` or by the plain largest remainder makes P1, P3,
and P4 fail the exact bound. Plain `half_up2` shares on G11 give 0.01 × 3 = 0.03, not 0.02 (P3-R25-F4). A walk that does
not skip a closed allocation fails both two-closes rows.

## Examples

Example 1, a whole ratio (AC1). An allocation of 200 PCS on a line of 3 ROLL, ratio 100 PCS per ROLL, manual part 1 ROLL.
A partial cancel of 1 ROLL stores `cancelled_line_qty` 1 and `cancelled_qty` 100 PCS. A second partial cancel of 1 ROLL
stores 2 and 200 PCS and closes the allocation. The old writer stored 1 and then 2, a ROLL count in a PCS column.

Example 2, a fractional ratio (AC3). An allocation of 2.00 kg on a line of 6 ROLL (4 kg), ratio 2/3 kg per ROLL, manual
part 3 ROLL (2 kg). Three partial cancels of 1 ROLL store the totals 1, 2, 3 and `cancelled_qty` 0.67, 1.33, 2.00 (exact 0.666…, 1.333…,
2). A rounding of each cancel alone would store 0.67, 1.34, 2.01.

Example 3, the dialog with a fractional ratio (AC7, AC9). An allocation of 1.00 kg on a line of 3 ROLL, ratio 1/3 kg per
ROLL. A partial cancel of 2 ROLL stores `cancelled_line_qty` 2 and `cancelled_qty` 0.67. The detail then holds `active_qty`
0.33 and `active_line_qty` 1 (`floor2(3) − 2`). A conversion of `active_qty` gives 0.99 ROLL and leaves 0.01 ROLL that no
cancel can take. With `active_line_qty` the close of 1 ROLL takes the allocation and stores 1.00.

## Amend cut (BR10, RB2)

`planAmendLineQuantity` (`amend/amend.utils.ts:148-186`) cuts the manual part first, then the allocations from the newest
WO. Three rules:

1. The manual part is `manual_qty − (cancelled_qty − Σ cancelled_line_qty)` of the line, in the line unit, not below 0.
   The old formula (`:163-164`) subtracts the item-unit allocation cancel from the line-unit line cancel.
2. The rest of the cut after the manual part must be storable in the item unit: 2 decimals for an RM item, whole for an FG
   item. `restInItemUnit` (`:123-140`) refuses it with 422 on `items[i].ordered_qty` before any write. This exists today
   and stays (AC31).
3. The cut capacity of an allocation is `max(0, allocated_qty − max(cancelled_qty, ceil_p(x(a))))`, computed by one helper.
   `ceil_p` rounds up to the stored precision (2 decimals, whole for an FG item). A closed allocation has capacity 0. The
   cut never puts `allocated_qty` below the exact cancel. The `max(0, …)` keeps a closed allocation with
   `cancelled_line_qty` above `L(a)` from a negative capacity (P3-R25-F2, AC21).

When the cut is above the manual part plus the sum of the capacities, the amend answers 422 on `items[i].ordered_qty`
before any write. A change of the line unit on an allocated line keeps its existing conditions: it is refused after any
line cancel, and the new quantity must hold the allocations with a manual rest of at most 2 decimals
(`amend.service.ts:285-296`, `:326-335`).

## Lock order

The cancel keeps the staging lock order (ARC decision 2026-12-24; Recommendation T32 owns a supplier-first change):

1. `lockPurchaseOrder` (`purchase-order.shared.ts:777-790`): the PO row and its supplier row in one `FOR UPDATE OF po,
   supplier` statement.
2. PO item rows `FOR UPDATE`, ascending id (`lockPurchaseOrderItems`, `:845-855`), now with the frozen ratio columns.
3. WO rows `FOR UPDATE`, ascending id (`lockAllocatedWorkOrders`, `:821`).

| Action | Locks | Check that the lock protects (L233) |
|---|---|---|
| PO cancel | 1, 2, 3 | `expected_version` and the status under the PO row lock. The allocation rows, the line `cancelled_qty`, `manual_qty`, the ratio, and the cancel room under the item and WO locks. An amend or a receipt takes the PO row first, so it waits |
| PO amend | 1, 2, 3 (unchanged) | The cut capacity of BR10 reads the allocation rows after the locks |

## Check order of the cancel

| Step | Check | Answer |
|---|---|---|
| 1 | `authenticate` | 401 |
| 2 | `requireAnyPerm(orderPermissions)` on the route (`po.route.ts:102`), before the body: the token holds no order permission of any category | 403 |
| 3 | Param and body schema (`validate("param" …)`, `validate("json", …)`), also the duplicate `item_slug` and `work_order_id` refusals of the shared schema (AB8). A token with the order permission of another category reaches this step | 400 |
| 4 | Reason present (`po.service.ts:1580-1581`) | 422 |
| 5 | `lockPurchaseOrder`; no PO | 404 |
| 6 | Category permission of the locked supplier (`assertPurchaseOrderPermission`, `:1585`) | 403 |
| 7 | An `rm_id` line on the PO (BR15), only for a holder of the right category (DC5) | 404 |
| 8 | The `cancel_unit` marker (BR16, DD4): a cancellation with allocation entries and no `cancel_unit`; a cancellation without allocation entries passes | 422, reload message, one detail on the path `["root"]` |
| 9 | `expected_version` (moves before step 10) | 409 `STALE_PURCHASE_ORDER_VERSION` |
| 10 | Status in `MUTABLE_ORDERED_PO_STATUSES` | 422 `VALIDATION_ERROR` |
| 11 | Locks of items and WOs, then per line: a close with `cancel_room_qty` below `open_qty` (BR13). The cancel room is read after the locks, so an Incoming committed while the cancel waited counts (AB9) | 422, close message |
| 12 | Per line: `cancel_qty` at most the cancel room | 422 |
| 13 | Per line: close or partial. A partial checks the distribution (BR9), a closed allocation (BR14), the manual bound (BR6), and the exact bound (BR3) | 422 |
| 14 | Writes in one transaction: one batch UPDATE of the items, one of the allocations | 200 |

## Cross-module calls

None new. The readers of the allocation `cancelled_qty` (data.md → Readers) already read it as an item-unit value next to
`allocated_qty`. The plan audits each one and proves it with a test.
