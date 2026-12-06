# L441 — Route tests assert projected values

Date: 2026-12-05 · Area: review · Source: review · Status: active
Keywords: route, test, projection, response, status, print

## Symptom

CODE review be2 F1 (medium): "Tes proyeksi grup hanya memeriksa status `200`; tidak membaca respons atau memverifikasi kolom dan nilai hasil" (`apps/api/src/test/reports/forecast-reports.routes.test.ts:47`).

## Cause

The worker copied the `model_used` route test, which checks only the status codes. The values were tested only through `reportRows`, so route serialization and the envelope were not covered.

## Rule

Assert the response columns and values in the route test of a new response projection, not only the status.

## Guard

`apps/api/src/test/reports/forecast-reports.routes.test.ts` → "forecast group print route returns the group id, name, and rank of each row".

## Evidence

`docs/reviews/2026-12-05-forecast-group-top6-code-branch-r1.md` (be2 F1); fix `cbe6191f4`.
