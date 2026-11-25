# L287 — List window broke two service tests the plan did not list

Date: 2026-11-25 · Area: backend · Source: verify · Status: active
Keywords: window, bound, page, MAX_SAFE_INTEGER, service, test, grep, plan

## Symptom

The O7 full API suite on the merged branch had 2 failures in `apps/api/src/test/forecast/sales-analytics/sales-analytics.service.test.ts:322-343`: `ZodError` path `["page"]` "Halaman melebihi batas data". The tests parse `page: 99_999_999_999` and `Number.MAX_SAFE_INTEGER` through the shared schema.

## Cause

The plan listed only route and integration tests for the old bound (L174 grep covered `2147483647`, not other large page values). The be worker ran affected files only, so the full suite saw the miss first.

## Rule

Before you bound a shared query field, grep apps/api/src/test for values above the new bound; list each file.

## Guard

none yet; the O7 full suite caught it. Fold into `feature-plan` → Ownership rules next to L174.

## Evidence

O7 log `/tmp/bound-list-page-offset/o7/api-test.log` (7944 pass, 2 fail); fix dispatch `ctx_60cf1cddabd5`.
