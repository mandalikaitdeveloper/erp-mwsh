# L359 — Isolate the guard under test

Date: 2026-12-01 · Area: backend · Source: execution · Status: active
Keywords: overflow, guard, fixture, 400, BR11, regression test, hidden guard

## Symptom

The fix-1 regression test for BB2 used Final M1 10. The recommendation guard at
`rm-planning.utils.ts:66` then answered 400 first. The test passed without the guard it named.

## Cause

The fixture pushed two guarded sums past the bound. The first guard to run hid the second. A
status and message check cannot tell two guards with the same answer apart.

## Rule

In an overflow test, keep every other guarded sum below the bound so only the tested guard can answer.

## Guard

The BB2 test in `apps/api/src/test/forecast/rm/rm-planning.anchor.test.ts` uses Final M1 0, so
only the safety line passes the bound. Run the L009 mutation (remove the guard under test) and
keep the failing output.

## Evidence

Plan ledger, row `fix CODE be r1 fix-1` (`bf5ca763d` → `0ecfacd9c`), deviation (a).
`docs/reviews/2026-11-30-rm-model-safety-code-be-r2.md` → BB2 and BB4.
