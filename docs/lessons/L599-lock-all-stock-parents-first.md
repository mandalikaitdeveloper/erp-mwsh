# L599 — A final decision locked RM before FG, and a reversal locks FG before RM

Date: 2026-12-17 · Area: backend · Source: review · Status: active
Keywords: stock ledger, lock order, deadlock, postStockEntries, FG, RM, penyerahan, D14

## Symptom

The deep review traced two lots of the same items. A final decision held the RM row and waited for the FG row. A reversal of a
`Penyerahan` held the FG row and waited for the RM row.

## Cause

One `postStockEntries` call sorts its own locks, FG before RM. The final decision calls it twice: first for the decision (RM),
then for the `Penyerahan` (FG and RM). The order across the two calls was RM, FG.

## Rule

When one transaction posts stock twice, lock all its FG and RM parents, FG first, before the first posting.

## Guard

`lockHandoverFgs` in `handover.shared.ts`. The test "D14: a lot for an FG warehouse locks its FG before its RM" is in
`incoming.final-decision.test.ts`.

## Evidence

`docs/reviews/2026-12-17-qc-final-decision-code-r2.md` (F2).
