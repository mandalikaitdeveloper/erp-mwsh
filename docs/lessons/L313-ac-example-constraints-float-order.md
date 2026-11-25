# L313 — Check AC examples against constraints

Date: 2026-11-26 · Area: docs · Source: execution · Status: active
Keywords: AC, example, unique, constraint, float, order, characterization, sensitivity, discovery

## Symptom

AC13 said "RM stock rows GOOD 0.10, 0.20, and 0.30 in one non-QC location". The `rm_stock_period_unique` key allows one GOOD row per location and month. After the fix to three locations, 0.10 + 0.20 + 0.30 summed to exactly 0.6 in two of six float orders.

## Cause

The example was written from the float trap `0.1 + 0.2 + 0.3` without a check against the schema or against the row order of the query. A characterization test that passes by order cannot prove the Decimal change.

## Rule

Check each AC example against unique constraints, and a float sum example in every addition order.

## Guard

`feature-discovery` §4 (L313 line). The T7 spec ran a sensitivity check: AC13 had to fail with the float `round2` removed.

## Evidence

Plan commits `a2a4ab67e` and `9b41e40f5` (AC13 amended to GOOD 0.10 three times, total 0.3); T7 commit `19e0221fd`.
