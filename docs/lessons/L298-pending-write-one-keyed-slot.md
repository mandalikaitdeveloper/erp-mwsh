# L298 — Hold a pending write in one slot

Date: 2026-11-25 · Area: frontend · Source: review · Status: active
Keywords: pending, attempt, slot, compare-and-set, claim, unmount, in-flight, FS12, BR15

## Symptom

CODE reviews r1 to r3 of `mutation-outcome-states` each found a new race in the page-held pending attempt: a check callback reported a saved shipment (r1), a terminal read during an in-flight POST dropped the lock (r2 H3), and a stale continuation of another identity or PO cleared a running attempt (r3 H1, H2).

## Cause

The design stored the attempt only after a failure and let several hook callbacks set or clear it without naming the attempt. Each fix patched one callback, so the next round found the next path.

## Rule

Hold a pending write in one owner slot, claimed before queueing; apply every transition by its attempt key.

## Guard

`apps/web/src/hooks/use-command-attempt-slot.ts` (reducer with compare-and-set per key; claim before `mutateAsync`) with `apps/web/src/test/hooks/command-attempt-slot.test.ts` and `use.command-attempt-slot.test.tsx`; FS12 text in `rules.md` and ADR 0014 item 8. A mutation check by the builder (key compare and claim removed) turned 7 logic and 1 UI test red.

## Evidence

`docs/reviews/2026-11-25-mutation-outcome-states-code-branch-r1.md`, `-r2.md`, `-r3.md`; refactor commits `8b8aeddc1`, `666f693c2`.
