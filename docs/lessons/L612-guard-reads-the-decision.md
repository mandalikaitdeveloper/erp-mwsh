# L612 — A correction passed while a decision was active, because the guard read only balances

Date: 2026-12-16 · Area: backend · Source: review · Status: active
Keywords: guard, balance, hasDownstream, assertUndecided, loan return, active decision, correction

## Symptom

A lot of the old rule had the active decision GOOD 100. After a loan of 100 and its return, a Koreksi Hitung to 90 was saved.
The decision stayed active, so the lot held 90 with a decision of 100.

## Cause

`assertUndecided` read the balances of the lot. The loan of an older lot returns as HOLD, so all balances looked undecided again.

## Rule

When a guard asks for an undecided document, query its active decisions; balances can return to their start.

## Guard

`assertUndecided` in `qc.shared.ts` counts the decisions without a correction. The test is in `issue.lot-place.test.ts`.

## Evidence

`docs/reviews/2026-12-16-qc-lot-quality-release-code-branch-r1.md` (branch-1).
