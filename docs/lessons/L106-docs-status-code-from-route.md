# L106 — Read the route before a status code

Date: 2026-11-11 · Area: docs · Source: security · Status: active
Keywords: module-documentation, status code, 400, 422, validate, strict, VALIDATION_ERROR, AB2, abuse case

## Symptom

README AB2 was wrong twice. It said 422 for an unknown top-level key on financials; the route returns 400. It said that amend drops the key; the amend schema is strict and returns 400.

## Cause

The author inferred the status from the error class and the strictness from one schema. `validate("json", schema, 400)` sets the status per route, and each request schema sets its own strictness.

## Rule

Before module docs name a status code, read the route `validate(...)` status and the schema strictness.

## Guard

none yet (fold into `module-documentation` → Sources table, row `*.route.ts`).

## Evidence

`docs/reviews/2026-11-11-po-discount-be-security.md` F2; fix worker report for `ed6f0d50` (`amend.schema.ts:60`, `amend.route.ts:15`); README commit `746aeef6`.
