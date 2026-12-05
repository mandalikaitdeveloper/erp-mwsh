# L440 — One report column per value

Date: 2026-12-05 · Area: backend · Source: execution · Status: active
Keywords: report, projection, ResponseTableReportSchema, ReportCellSchema, print, columns

## Symptom

`api.md` designed one print selector `forecast_group` that adds `forecast_group_id`, `forecast_group_name`, and `forecast_group_rank` to each row. The contract would reject it: `ResponseTableReportSchema` requires "Row keys must exactly match the columns" (`packages/shared/src/report/report.schema.ts:48-53`).

## Cause

The design copied the single-value `model_used` pattern to three values. `ReportCellSchema` allows one primitive per cell (`report.schema.ts:28`), so one selector cannot carry three values.

## Rule

Give each table-report projection value its own column; a cell holds one primitive and row keys match columns.

## Guard

Contract tests in `packages/shared/src/forecast/table-report.schema.test.ts` (three keys, each with `fg_name`); `api.md` → POST /forecast/report/print.

## Evidence

Found before task T4; fixed in `cabb33da2`; contract `3fa778451`.
