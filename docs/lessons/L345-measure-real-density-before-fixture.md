# L345 — Measure the real density before a benchmark fixture shape

Date: 2026-11-28 · Area: database · Source: execution · Status: active
Keywords: benchmark, fixture, density, fg_stocks, skew, real data, false candidate

## Symptom

The phase 2 benchmark report listed the FG stock list as a bottleneck (#517): about 6,800 `fg_stocks` rows decoded per page. Real data holds 2.3–4.0 rows per FG and month, so a page reads about 70 rows.

## Cause

ADR 0014 §4 shaped `fg_stocks` as every item × location × condition × month (340 rows per item-month) for a unique key, without a measurement of the real density.

## Rule

Before a benchmark fixture fixes rows per key, measure that density on real data and cite it.

## Guard

ADR 0020 Amendment 1 cites the measured density; `benchmark-fixtures.test.ts` asserts 4 rows per item-month and 41 default locations; the playbook names the defaults.

## Evidence

#517 (closed with the measurement); `docs/plans/2026-11-28-realistic-stock-fixture.md`; test `realistic fg_stocks density (#517)`.
