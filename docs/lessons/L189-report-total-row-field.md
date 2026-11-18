# L189 — Report total row in its own field

Date: 2026-11-18 · Area: backend · Source: review · Status: active
Keywords: report, total_row, ResponseTableReportSchema, strict, REPORT_MAX_ROWS

## Symptom

DESIGN r1 F1 (high): the design appended a TOTAL ALL row to `rows`. At 50,000 FG rows the response has 50,001 rows and fails `ResponseTableReportSchema` (`packages/shared/src/report/report.schema.ts:40-49`).

## Cause

The design treated the table report as free-form. The shared schema is strict, caps `rows` at `REPORT_MAX_ROWS`, and requires `total === rows.length`.

## Rule

Return a report total row in its own field; ResponseTableReportSchema is strict and caps rows at 50,000.

## Guard

`report.schema.test.ts` rejects a row count mismatch; the sales analytics contract test checks `total_row` (`sales-analytics.schema.test.ts`).

## Evidence

`docs/reviews/2026-11-16-forecast-sales-analytics-design-r1.md` (F1); contract `203b64b76`.
