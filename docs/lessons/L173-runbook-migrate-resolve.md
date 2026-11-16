# L173 — Runbook retry after a failed precondition needs migrate resolve

Date: 2026-11-16 · Area: database · Source: verify · Status: active
Keywords: runbook, migrate resolve, rolled-back, P3009, precondition, backfill, retry

## Symptom

In the AC17 dry run, the backfill stopped at BF-P1 as planned. After the data fix, the next `prisma migrate deploy` failed with P3009: "migrate found failed migrations in the target database". The release runbook said only "run again".

## Cause

Prisma records a failed migration in `_prisma_migrations` and blocks every later deploy until the row is resolved. The runbook author knew the precondition stop but not the Prisma state it leaves.

## Rule

In a runbook retry after a failed migration precondition, run prisma migrate resolve --rolled-back first.

## Guard

`.agents/skills/backend-database/SKILL.md` (migration workflow) names the resolve step for migrations with preconditions. The item master runbook step 4 and appendix E include it.

## Evidence

`docs/testing/item-master-release-runbook.md` (dry run record), commit c8259f0e4, plan ledger row "dry run".
