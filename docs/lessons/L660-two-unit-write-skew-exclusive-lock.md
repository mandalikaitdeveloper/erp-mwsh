# L660 — A serial-order argument must cover a transaction that reads one unit and writes another

Date: 2026-12-24 · Area: backend · Source: review · Status: active
Keywords: write skew, serial order, SHARED, EXCLUSIVE, unit lock, legacy unit, closure guard, D14, race, replace, two units

## Symptom

CODE review r2 of be-basis (B3-R2-F3) reopened B3-R1-F3. Two PO draft replaces ran on two legacy units, U and V.
Replace 1 closed U and moved an allocation in V. Replace 2 closed V and moved an allocation in U.
Each serial order must refuse one of them. Both passed under SHARED unit locks.

## Cause

The r1 rejection tested the serial orders for transactions on one unit only. The closure guard reads the allocations of a
whole unit. The same transaction can write allocations that close another unit. Two such transactions read what the other
writes. SHARED locks do not order them, so no serial order explains both commits.

## Rule

Before you accept a SHARED lock, test the serial orders of two transactions that read one unit and write another.

## Guard

`lockUnitsOfWorkOrderIds` takes EXCLUSIVE on every legacy unit of the request and of the stored allocations. A new-flow
unit stays SHARED. All keys go in one ascending order (`lockUnitsByMode`). The held-lock test "B3-R2-F3" in
`po.allocation-gate.test.ts` pauses replace 1 in its candidate hook. It expects replace 2 to wait, then answer 409
`RECOMMENDATION_LEGACY_CLOSED`. Follow-up for the next fold: add the rule to `backend-database/references/queries.md`.

## Evidence

`docs/reviews/2026-12-24-recommendation-approval-code-be-basis-r2.md` (B3-R2-F3 and its disposition);
`apps/api/src/test/purchase/po/po.allocation-gate.test.ts` test "B3-R2-F3 (D14, BR27)". Related: L659.
