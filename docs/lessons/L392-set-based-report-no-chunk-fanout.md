# L392 — Build a large report in fixed set-based statements

Date: 2026-12-01 · Area: backend · Source: review · Status: active
Keywords: report, chunk, promise.all, transaction, statement_timeout, S22, D09

## Symptom

The CODE reviewer found that the item stock reports read 50,000 items in id chunks with `Promise.all` on one interactive transaction. Up to 150 statements ran with no aggregate time bound under a 45 s transaction timeout.

## Cause

The report reused the page readers per id chunk instead of one set-based query over the filtered set. A per-statement timeout does not bound the sum of many statements.

## Rule

Build a report in a fixed number of set-based statements; never fan out id chunks with Promise.all on one transaction.

## Guard

`.agents/skills/export-csv/references/table-report-core.md` → Service: `reportRows` (L392). `stock.report.cost.test.ts` asserts a fixed statement count for both item stock reports.

## Evidence

`docs/reviews/2026-12-01-item-stock-live-code-be-r1.md` → S3-F1.
