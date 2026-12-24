# Purchase — PO cancel allocation unit — Flow

This file holds the cancel sequence, the eight parts of the fix, the close storage rule with its proof, the amend
cut, the lock order, and the check order. The rules are in [README.md](README.md#business-rules).

## Notation

- A PO line has the frozen ratio `n / d` (`item_unit_ratio_n / item_unit_ratio_d`): the item quantity of one line
  unit. A line without a ratio uses the factor 1.
- `L(a)` = `allocated_qty × d / n`, the exact line equivalent of an allocation, a rational number.
- `x(a)` = `cancelled_line_qty × n / d`, the exact item value of the running cancel total of an allocation.
- `e(a)` = `max(0, L(a) − cancelled_line_qty)`, the exact line remainder of an allocation.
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
    Web->>Web: fill allocation buckets from active_line_qty
    Web->>API: body with expected_version, empty split for a close
    API->>API: validate body (400), requireAnyPerm (403)
    API->>DB: lock supplier row, then PO row
    API->>API: check expected_version (409), then status (422)
    API->>DB: lock items, then WO rows, ascending id
    API->>DB: read allocations ORDER BY created_at, id
    API->>API: partial cancel or close per line
    API->>DB: write items, allocations, PO status, totals, version
    API-->>Web: 200 PO detail with active_line_qty
    Web-->>Purchase: close dialog, refresh PO detail
```

## PO cancel and the allocation unit

An allocation stores `allocated_qty` and `cancelled_qty` in the item unit. The cancel of a PO line
(`po.service.ts:1574-1787`; the allocation loop `:1668-1692`, the allocation write `:1709-1720`) takes the allocation
`cancel_qty` in the line unit. Today it compares that value with `allocated_qty` and adds it to `cancelled_qty` with no
conversion. The fix has eight parts.

1. **The running total (R28, BR2).** Each allocation keeps `cancelled_line_qty`, the running total of its cancels in the
   line unit ([data.md](data.md#data-rules)). The cancel does not convert and round each cancel alone, because that adds
   a rounding error at each cancel. It adds the allocation `cancel_qty` to `cancelled_line_qty` first.
2. **The conversion (BR3, BR4).** A partial cancel converts the new total with the exact helpers. It refuses the cancel
   with 422 when `x(a)` of the new total is above `allocated_qty`. Otherwise it stores `cancelled_line_qty` = the new
   total and `cancelled_qty` = `half_up2(x(a))`. When `x(a)` equals `allocated_qty`, it stores `allocated_qty`. The
   rounding of one step never feeds the next step. A rounded value never exceeds `allocated_qty`, because
   `allocated_qty` has 2 decimals.
3. **The distribution check.** `assertCancellationDistribution` (`purchase-order.shared.ts:240-253`) keeps the compare
   of the sums in the line unit. It skips the empty split of a close (part 8, BR9).
4. **The dialog bucket (BR5, A31).** The cancel dialog (`cancel-dialog.tsx:53-70`) fills the buckets from `active_qty`
   today, which is in the item unit. A conversion of that rounded value back to the line unit loses the residue of a
   stepwise cancel. So the PO detail adds `allocations[].active_line_qty` = `max(0, floor2(L(a)) − cancelled_line_qty)`.
   `distributeAllocationFirst` fills the buckets from it, so the bucket and the room are in one unit. `active_qty` stays
   in the item unit.
5. **The check order (G4, BR11).** The cancel checks the permission, then `expected_version`, then the status. Today the
   status check (`po.service.ts:1586-1590`, 422) runs before the version check (`:1591-1593`, 409). A cancel can end the
   PO in `CANCELLED`, which is not a mutable status (`MUTABLE_ORDERED_PO_STATUSES`, `purchase-order.shared.ts:27-31`).
   So a resend after a lost answer gets 422, and the dialog cannot tell it from a refusal. With the version first, the
   resend gets 409 `STALE_PURCHASE_ORDER_VERSION`, and the dialog reloads the PO (AC22, AC23).
6. **The data repair (BR12).** Migration 2 repairs every stored allocation `cancelled_qty` once
   ([data.md](data.md#migration-notes)). The old writer stored each cancel as sent, so the stored value is the old
   running total in the line unit. Migration 1 copies it to `cancelled_line_qty`, and migration 2 derives
   `cancelled_qty` from it by part 2. It raises when a repaired value would exceed `allocated_qty`.
7. **The manual bound (PY3, Q-R23b, BR6).** A partial cancel refuses a `manual_cancel_qty` above the manual part that
   the line still holds: `manual_qty − (cancelled_qty − Σ cancelled_line_qty)` of the line, in the line unit. It answers
   422 `VALIDATION_ERROR` before any write. A negative manual part (old data) counts as 0. No stored value changes.
8. **The close (Q-R23a, RA1, RA2, RA3, RB1, BR7–BR9).** A cancel whose `cancel_qty` equals the open remainder of the line
   (`arrivalRoomQty`, `po.service.ts:1647-1659`) closes the line. The server derives the split by the exact conversion,
   allocation first, without the bound of `active_line_qty`. So a line can always be closed. The next section holds the
   storage rule.

## Close storage rule (RA1 + RB1)

**Order (RA2).** The cancel and `resolveDetail` read the allocations `ORDER BY created_at, id`. The walk uses this order.

**Payload (RA3).** A close may send an empty split (`allocation_cancellations: []`, `manual_cancel_qty: 0`). The server
derives the split from the stored rows. A non-empty split of a close must still add up to `cancel_qty`; the server
ignores its distribution and derives the split. The dialog sends the empty split for each close.

**Steps.** Let `C` be the `cancel_qty` of the close.

1. Compute the allocation part `P = min(C, half_up2(Σ e(a)))`. The manual part is `C − P`.
2. Walk the allocations with `e(a) > 0` in the stable order, with the exact part left `R = P`.
   1. When `e(a) ≤ R`, the allocation is **closed**: subtract `e(a)` from `R`.
   2. Otherwise the allocation is **partly filled** with the exact fill `f = R`, and the walk stops.
   3. The walk also stops when `R` is 0. The allocations after the stop do not change.
3. The partly filled allocation `p` gets the share `s(p) = floor2(f)`.
4. The closed allocations `K` get the cents left, `T = P − s(p) − Σ floor2(e(k))` (with `s(p) = 0` when no allocation is
   partly filled). Each closed allocation gets `floor2(e(k))`, and `T` of them get 0.01 more: the largest fractional
   part `e(k) − floor2(e(k))` first, ties in the stable order.
5. Store:
   - A closed allocation: `cancelled_line_qty` += its share, `cancelled_qty = allocated_qty`.
   - The partly filled allocation: `cancelled_line_qty` += `s(p)`, `cancelled_qty = half_up2(x(p))` by part 2, or
     `allocated_qty` when `x(p)` equals it.
   - The line: `cancelled_qty` += `C`, as today.

**Proof of the three conditions.**

1. **The shares add up to `P`.** By step 4, `Σ shares = s(p) + Σ floor2(e(k)) + T = P`.
2. **`T` is between 0 and `|K|`, so step 4 is possible.**
   - With a partly filled allocation, `P = Σ e(k) + f` exactly. So `T = (f − floor2(f)) + Σ (e(k) − floor2(e(k)))`. Each
     term is at least 0 and less than 0.01, so `0 ≤ T < 0.01 × (|K| + 1)`. `T` is a whole number of cents, so
     `T ≤ 0.01 × |K|`.
   - With no partly filled allocation, `P` is `half_up2(Σ e(k))` or a smaller `C` that still holds every `e(k)`. So
     `|P − Σ e(k)| ≤ 0.005`, and the same bound gives `0 ≤ T ≤ 0.01 × |K|`.
3. **The partly filled allocation keeps the exact bound.** `s(p) ≤ f < e(p) = L(p) − cancelled_line_qty`. So the new
   total stays below `L(p)`, and `x(p) < allocated_qty`. Part 2 then stores `cancelled_qty ≤ allocated_qty`.
4. **A closed allocation shows no room.** Its share is at least `floor2(e(k))`, so `active_line_qty` is 0. Its
   `cancelled_line_qty` can exceed `L(k)` by at most 0.01 line unit, because it gets at most one extra cent. No reader
   derives `cancelled_qty` from it again.

**Consequence (RB1).** The partly filled allocation keeps a reservation of `f − floor2(f)` line unit (less than 0.01 line
unit) that its exact fill would have taken. The manual part never takes it. The line still closes, because the line
`cancelled_qty` grows by `C`.

**Why not the plain largest remainder over the walk (r25).** RA1 with the walk of `994985beff` gave the partly filled
allocation a share by the largest remainder over all fills. That share can be `ceil2(f)`, which puts `x(p)` above
`allocated_qty` (the three counterexamples below). Step 3 rounds the partly filled share down and moves its cent to a
closed allocation, where the cent does no harm.

### Counterexamples of PLAN review r25 with the rule

| Case | Line | Allocations (stable order) | Close | Old result (r25) | Result of this rule |
|---|---|---|---|---|---|
| P1-R25-F1 (AC13) | 0.02 unit, ratio 10 kg per unit, 0.01 unit received, no manual part | a1 0.03 kg, a2 0.08 kg, a3 0.09 kg; `e` = 0.003, 0.008, 0.009 | `C` = 0.01, `P = min(0.01, half_up2(0.02))` = 0.01 | a1 closed, a2 partly filled with `f` 0.007; the largest remainder gives a2 0.01, so `x(a2)` = 0.10 kg > 0.08 kg | Walk: a1 closed (`R` 0.007), a2 partly filled (`f` 0.007). `s(a2) = floor2(0.007)` = 0.00. `T = 0.01 − 0 − floor2(0.003)` = 0.01, so a1 gets 0.01. a1: `cancelled_qty` 0.03, `cancelled_line_qty` 0.01. a2: 0.00 and 0.00. a3: unchanged. Shares 0.01 + 0.00 = 0.01 = `P`. Reservation left 0.08 + 0.09 = 0.17 kg |
| P3-R25-F1 (AC14) | 0.02 unit, ratio 6 kg per unit, 0.01 unit received, no manual part | a1 0.02 kg, a2 0.05 kg, a3 0.05 kg; `e` = 0.00333…, 0.00833…, 0.00833… | `C` = 0.01, `P` = 0.01 | a2 gets 0.01, so `x(a2)` = 0.06 kg > 0.05 kg | Walk: a1 closed (`R` 0.00666…), a2 partly filled. `s(a2)` = 0.00. `T` = 0.01, so a1 gets 0.01. a1: 0.02 kg and 0.01. a2: 0.00 and 0.00. a3: unchanged. Shares add up to 0.01. Reservation left 0.10 kg |
| P4-R25-F1 (AC15) | 0.02 unit, ratio 5 kg per unit, 0.01 unit received, no manual part | a1 0.01 kg, a2 0.01 kg, a3 0.04 kg, a4 0.04 kg; `e` = 0.002, 0.002, 0.008, 0.008 | `C` = 0.01, `P` = 0.01 | a3 gets 0.01, so `x(a3)` = 0.05 kg > 0.04 kg | Walk: a1 closed (`R` 0.008), a2 closed (`R` 0.006), a3 partly filled (`f` 0.006). `s(a3)` = 0.00. `T = 0.01 − 0 − 0 − 0` = 0.01. a1 and a2 tie (fraction 0.002 each), so a1 gets 0.01 by the stable order. a1: 0.01 kg and 0.01. a2: 0.01 kg and 0.00. a3: 0.00 and 0.00. a4: unchanged. Shares add up to 0.01. Reservation left 0.08 kg |
| G11 (AC12), no regression | 0.02 unit, ratio 3/2 kg per unit, no receipt, no manual part | three allocations of 0.01 kg; `e` = 0.00666… each | `C` = 0.02, `P = min(0.02, half_up2(0.02))` = 0.02 | 0.01, 0.01, 0.00 | Walk: all three closed (the third `e` equals `R`). No partly filled allocation. `T = 0.02 − 0` = 0.02; the fractions tie, so a1 and a2 get 0.01. Each stores `cancelled_qty` 0.01 kg. `cancelled_line_qty` 0.01, 0.01, 0.00. Reservation left 0 |

Mutation checks of the rule (plan N-mutation rows): a partly filled share by `half_up2` or by the plain largest
remainder makes P1, P3, and P4 fail the exact bound. Plain `half_up2` shares on G11 give 0.01 × 3 = 0.03, not 0.02
(P3-R25-F4). A `T` given to the last closed allocation instead of the largest fraction changes the G11 result.

## Examples

Example 1, a whole ratio (AC1). An allocation of 200 PCS on a line of 2 ROLL, ratio 100 PCS per ROLL. A cancel of 1 ROLL
stores `cancelled_line_qty` 1 and `cancelled_qty` 100 PCS. A second cancel of 1 ROLL stores 2 and 200 PCS. The old
writer stored 1 and then 2, a ROLL count in a PCS column.

Example 2, a fractional ratio (AC3). An allocation of 2.00 kg on a line of 3 ROLL, ratio 2/3 kg per ROLL. Three cancels
of 1 ROLL store the totals 1, 2, 3 and `cancelled_qty` 0.67, 1.33, 2.00 (exact 0.666…, 1.333…, 2). A rounding of each
cancel alone would store 0.67, 1.34, 2.01, and the third cancel would fail.

Example 3, the dialog with a fractional ratio (AC7, AC9). An allocation of 1.00 kg on a line of 3 ROLL, ratio 1/3 kg per
ROLL. A cancel of 2 ROLL stores `cancelled_line_qty` 2 and `cancelled_qty` 0.67. The detail then holds `active_qty` 0.33
and `active_line_qty` 1 (`floor2(3) − 2`). A conversion of `active_qty` gives 0.99 ROLL and leaves 0.01 ROLL that no
cancel can take. With `active_line_qty` the second cancel takes 1 ROLL and stores 1.00.

## Amend cut (BR10, RB2)

`planAmendLineQuantity` (`amend/amend.utils.ts:148-186`) cuts the manual part first, then the allocations from the newest
WO. Two changes:

1. The manual part is `manual_qty − (cancelled_qty − Σ cancelled_line_qty)` of the line, in the line unit, not below 0.
   The old formula (`:163-164`) subtracts the item-unit allocation cancel from the line-unit line cancel.
2. The cut capacity of an allocation is `max(0, allocated_qty − max(cancelled_qty, ceil_p(x(a))))`. `ceil_p` rounds up to
   the stored precision (2 decimals, whole for an FG item). The cut never puts `allocated_qty` below the exact cancel.
   The `max(0, …)` keeps a closed allocation with `cancelled_line_qty` above `L(a)` from a negative capacity (P3-R25-F2,
   AC21).

When the cut is above the manual part plus the sum of the capacities, the amend answers 422 on `items[i].ordered_qty`
before any write. A change of the line unit on an allocated line keeps its existing refusal (`amend.service.ts:324-336`).

## Lock order

Every PO writer takes the locks in this order. `createDraft` names it (`po.service.ts:1142-1153`).

1. Supplier row of the PO `FOR UPDATE`.
2. PO row `FOR UPDATE`.
3. PO item rows `FOR UPDATE`, ascending id (`lockPurchaseOrderItems`).
4. WO rows `FOR UPDATE`, ascending id (`lockAllocatedWorkOrders`, `purchase-order.shared.ts:821`).

`lockPurchaseOrder` (`purchase-order.shared.ts:777-790`) takes the PO and the supplier in one `FOR UPDATE OF po,
supplier` statement, so Postgres picks the row order. The plan audits it. When the order is not supplier first, the
helper takes the supplier row in its own statement first, then the PO row (P2-R9-F1). The QC helper of the same name
(`qc/incoming/internal/incoming-arrival.shared.ts`) is out of scope: no staging writer holds a supplier row and then
asks for a QC-locked PO row.

| Action | Locks | Check that the lock protects (L233) |
|---|---|---|
| PO cancel | 1, 2, 3, 4 | `expected_version` and the status under the PO row lock. The allocation rows, the line `cancelled_qty`, `manual_qty`, and the open remainder under the item and WO locks. An amend or a receipt takes the PO row first, so it waits |
| PO amend | 1, 2, 3, 4 (unchanged) | The cut capacity of part BR10 reads the allocation rows after the locks |

## Check order of the cancel

| Step | Check | Answer |
|---|---|---|
| 1 | Body schema (`validate("json", …)`) | 400 |
| 2 | `authenticate`, then `requireAnyPerm(orderPermissions)` on the route (`po.route.ts:102`) | 401, 403 |
| 3 | Reason present (`po.service.ts:1580-1581`) | 422 |
| 4 | Locks 1–2, then the category permission of the locked supplier (`assertPurchaseOrderPermission`, `:1585`) | 403 |
| 4a | `expected_version` (moves before step 5) | 409 `STALE_PURCHASE_ORDER_VERSION` |
| 5 | Status in `MUTABLE_ORDERED_PO_STATUSES` | 422 `VALIDATION_ERROR` |
| 6 | Locks 3–4, then per line: `cancel_qty` at most the open remainder | 422 |
| 7 | Per line: close or partial. A partial checks the distribution (BR9), the manual bound (BR6), and the exact bound (BR3) | 422 |
| 8 | Writes in one transaction | 200 |

## Cross-module calls

None new. The readers of the allocation `cancelled_qty` (README → Codebase findings) already read it as an item-unit
value next to `allocated_qty`. The plan audits each one and proves it with a test.
