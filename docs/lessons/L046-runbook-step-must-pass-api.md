# L046 — Check that a runbook step passes the API before you write it

Date: 2026-10-26 · Area: docs · Source: review · Status: active
Keywords: runbook, cutover, guide, validator, correction window, import

## Symptom

Plan 2 CODE review r3 F1: the r2 fix told the admin to import QTY 0 for a month after the current month. The FG import refuses that month, so the cutover step could not run.

## Cause

The fix followed the arithmetic of the finding and did not read the import validators. `execute` calls `assertWithinCorrectionWindow` (`inventory/fg/stock/stock.service.ts:71-81`), which refuses a month ahead.

## Rule

Before a guide tells an operator to run an ERP action, read its validators; the step must pass them.

## Guard

None yet. `module-documentation` gets a line at the next fold: a runbook step names the endpoint or screen and was checked against its validators.

## Evidence

`docs/reviews/2026-10-26-pos-stock-documents-plan2-code-r3.md`; fix `b72afd54`.
