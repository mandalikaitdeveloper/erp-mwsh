# L569 — Split a service and keep its tx helpers outside service files

Date: 2026-12-16 · Area: backend · Source: verify · Status: active
Keywords: split, service, tx, R003, shared, check:conventions, refactor

## Symptom

QC lot quantity T9 split `incoming.service.ts` into parts. The type check and 3,514 tests passed. Then `check:conventions` failed with three R003 errors: `correctReceive`, `correctCount`, and `correctDecision` had writes without `prisma.$transaction`.

## Cause

The three functions write with the `tx` of their caller. R003 reads only the exported functions of `*.service.ts`. In the old file they were private, so the rule saw them only inside `correct`, which opens the transaction. The split made them exported.

## Rule

When you split a service, put each helper that takes a tx in internal/*.shared.ts, and run check:conventions before the suite.

## Guard

R003 in `check:conventions` finds it. The run takes about 3 minutes, and the scoped suite takes 4 or more.

## Evidence

`docs/plans/2026-12-16-qc-lot-quantity.md`, note N3 and the ledger row of T9.
