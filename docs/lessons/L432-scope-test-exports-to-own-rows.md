# L432 — Scope a test export to the rows the test made

Date: 2026-12-04 · Area: backend · Source: verify · Status: active
Keywords: export, round-trip, serial, test, isolation, CSV, leftover, rows, order, linux

## Symptom

CI `backend-integration` on `main` failed `rmService.exportCsv > round-trip` with one invalid preview row. The test passed locally in parallel and serial runs and under two time zones.

## Cause

`exportCsv({})` exported every RM in the database. The serial CI run keeps rows that earlier files leave, and Linux orders the test files differently from macOS. The exact rejected row was not captured; the user chose to scope the test.

## Rule

Scope an export or list assertion in a test to the rows that test created.

## Guard

The test exports only its own RM (`search` by its barcode) and asserts exactly one exported row. No lint finds unscoped list assertions.

## Evidence

CI run 47319261126 (PR #722); `apps/api/src/test/inventory/rm/rm.service.test.ts` round-trip test.
