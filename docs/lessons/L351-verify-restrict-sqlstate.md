# L351 — Verify the SQLSTATE of a restricted delete on the CI database version

Date: 2026-11-30 · Area: database · Source: verify · Status: active
Keywords: PostgreSQL, restrict, SQLSTATE, 23503, 23001, migration

## Symptom

Three migration cases expected `23001`. PostgreSQL 16.15 and 17.12 both refused the delete with `23503`.

## Cause

The tests assumed every supported server reports the same named condition for this foreign key violation.

## Rule

Check the server version and observed SQLSTATE before asserting a specific restricted-delete error.

## Guard

Record the server version, the violated constraint, and whether the parent still exists. Compare the same case on the merge base.

## Evidence

The forecast discontinue, warehouse supply, and RM planning note migration tests failed identically at `248b98294`. See the [QA report](../qa/2026-11-30-forecast-model-switch-margin.md#verification).
