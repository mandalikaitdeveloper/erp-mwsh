# L302 — Prisma count take adds order

Date: 2026-11-25 · Area: database · Source: verify · Status: active
Keywords: prisma, count, take, ORDER BY, LIMIT, trigram, gin, bounded count, planner

## Symptom

After the bounded count, the 5,000,000-row benchmark showed the email search count at 262 ms with 1,136,870 rows processed, through a primary key scan. The unbounded count took 156 ms through the trigram index.

## Cause

Prisma renders `count({ where, take })` as `SELECT COUNT(*) FROM (SELECT id ... ORDER BY id ASC LIMIT n)`. The `ORDER BY id` makes the planner walk the primary key and filter rows. A sparse `ILIKE` filter then reads far more rows than the trigram bitmap scan.

## Rule

Before you bound a Prisma count with take, EXPLAIN it with each indexed text filter of that list.

## Guard

`apps/api/src/test/migration/activity-log-index-plans.test.ts` asserts that the activity log count with `search` or `email` uses the trigram index. The module rule is in `docs/modules/activity-log/data.md` → List read rules. Fold target: `.agents/skills/backend-database/references/performance.md`.

## Evidence

`docs/benchmarks/2026-11-25-activity-log-bounded-count/plans/count-variants.out`; fix `d0c7a053e` (plan note N5); rerun `docs/benchmarks/2026-11-25-activity-log-bounded-count/n5/`.
