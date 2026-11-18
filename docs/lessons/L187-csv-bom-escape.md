# L187 — Write the BOM as an escape

Date: 2026-11-18 · Area: tooling · Source: review · Status: active
Keywords: BOM, FEFF, csv, edit, write

## Symptom

CODE be r1 src F5 asked for the `\uFEFF` escape in `reportCsv`. The Edit tool could not match the line. A Write of the whole file kept the raw character (`sales-analytics.report.service.ts:144`).

## Cause

The first version wrote the BOM as a raw invisible U+FEFF character. The agent edit tools normalize that character, so no later edit can replace it.

## Rule

Write a CSV BOM as the \uFEFF escape; agent edit tools normalize a raw U+FEFF and cannot fix it.

## Guard

none yet. Follow-up: a `verify-greps` pattern for a raw U+FEFF in `apps/*/src/**/*.ts`. The neighbor `inventory/issuance/fg/issuance.service.ts:541` shows the escape form.

## Evidence

`docs/reviews/2026-11-17-forecast-sales-analytics-code-be-r1.md` (src F5); `docs/reviews/2026-11-18-forecast-sales-analytics-code-be-r2.md` (F1, accepted risk).
