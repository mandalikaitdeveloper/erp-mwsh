# L659 — A gate re-checks the request ids after the row lock

Date: 2026-12-24 · Area: backend · Source: review · Status: active
Keywords: lock set, unlocked read, row lock, gate, stale, STALE_RM_WORK_ORDER, D14, race, read then lock, visible

## Symptom

CODE review r1 of be-basis (B3-R1-F1): a PO draft create named a WO of 100 PCS that was not visible at the first read.
The WO was `APPROVED` when the row lock ran. The allocation gate had no ref for it, so its target set was empty.
The create then passed for a unit that the gate must refuse.

## Cause

The gate took its unit locks from an unlocked read of the request WO ids. It then compared only the units of the refs
that read had found. A WO that became visible between the read and the row lock was in the request but in no lock set.
L045 covers the other direction (a locked id that is missing).

## Rule

After the row lock, compare each request id with the unit-lock ids. A new id answers 409 STALE.

## Guard

`assertLockedWorkOrderUnits` (`recommendation-gate.shared.ts`) runs this check in every allocation gate. The held-lock
test "B3-R1-F1" in `po.allocation-gate.test.ts` inserts a WO while the create waits on the supplier row, and expects
409 `STALE_RM_WORK_ORDER`. Follow-up for the next fold: add the rule to `backend-database/references/queries.md` next to L045.

## Evidence

`docs/reviews/2026-12-24-recommendation-approval-code-be-basis-r1.md` (B3-R1-F1 and its disposition);
`apps/api/src/test/purchase/po/po.allocation-gate.test.ts` test "B3-R1-F1: a WO that becomes visible after the unit read
and before the row lock answers 409 STALE_RM_WORK_ORDER".
