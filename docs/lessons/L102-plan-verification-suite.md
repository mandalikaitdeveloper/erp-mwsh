# L102 — Match the test suite to the file

Date: 2026-11-11 · Area: process · Source: execution · Status: active
Keywords: feature-plan, Verification, test:ui, test:logic, vitest, suite, po-print.test.ts

## Symptom

Plan task T12 said `bun run --cwd apps/web test:ui … po-print.test.ts`. That command does not run the file. The worker saw it and used `test:logic`.

## Cause

The plan author wrote the command from the task layer (`ui`), not from the file name. The web Vitest projects split by extension and folder.

## Rule

In a plan Verification, run a web `.test.ts` file with `test:logic` and a `.test.tsx` file with `test:ui`.

## Guard

none yet (fold into `feature-plan` → Task rules, column `Verification`).

## Evidence

Plan ledger row `execute T12` in `docs/plans/2026-11-10-po-discount-deduction.md`; fe worker report of 2026-11-11.
