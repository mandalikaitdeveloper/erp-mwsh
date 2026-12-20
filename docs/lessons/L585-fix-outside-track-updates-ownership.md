# L585 — A fix outside the track paths updates the plan Ownership

Date: 2026-12-19 · Area: process · Source: review · Status: active
Keywords: ownership, plan, track, may-write, src/lib, flow-6.3, fix, review

## Symptom

Finding F10 (low) of `docs/reviews/2026-12-19-qc-ba-number-photos-code-fe-r2.md`: the fix of CODE fe r1 F4 changed `apps/web/src/lib/utils/print-report.ts` and added a test under `src/test/lib`.
The plan's Ownership row for `fe` listed neither path.

## Cause

The review fix followed the finding into a shared file. The ledger recorded the change, but nobody checked the May write column of
the track.

## Rule

A fix that writes outside its track's May write paths adds them to the plan Ownership row in that commit.

## Guard

The plan's Ownership row for `fe` names both paths. No script check yet.

## Evidence

The fix commit of CODE fe r2 (plan Ownership).
