# L315 — Trace an AC example through the code path

Date: 2026-11-26 · Area: docs · Source: execution · Status: active
Keywords: AC, example, float, drift, reachable, code path, rounding, floor, discovery, probe

## Symptom

AC9 of the rounding guard widening said "stock 1.13, total requirement 0.13 → `stock_gap` 1; float gives 0". The plan review approved it. Then the T9 spec work read `src/lib/planning/recipe-bom.utils.ts:60`. Each BOM line is floored before the sum, so the total requirement is always whole. A whole requirement never makes the float floor differ from the Decimal floor. The example could not occur.

## Cause

The discovery probe tested the arithmetic `Math.floor(a - b)` over 2,232 pairs of two-decimal values. It did not follow how `b` is produced. The reviewer checked the arithmetic too.

## Rule

Trace each AC input from its source through every rounding step before you claim a float bug.

## Guard

`feature-discovery` §4 (L315 line). The T9 spec of the same plan became a characterization refactor.

## Evidence

Plan `docs/plans/2026-11-26-rounding-guard-widen.md` ledger row `plan-fix`; ADR 0017 Decision 6 correction.
