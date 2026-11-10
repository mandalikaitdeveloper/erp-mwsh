# L096 — A copied data statement of an old migration can name a table that moved

Date: 2026-11-10 · Area: database · Source: execution · Status: active
Keywords: migration, grant, permissions, roles, positions, copy, partial, resolve, rolled-back

## Symptom

Migration `20261110130000_forecast_fg_horizon_setting` failed on both worktree databases with
`column "permissions" does not exist`. The `ALTER TABLE` statements before the failing `UPDATE` stayed
applied, so `_prisma_migrations` held a failed row and `migrate deploy` refused every later migration.

## Cause

The grant statement was copied from `20261012160000_rm_recommendation_settings`, which updates
`"positions"."permissions"`. A later migration moved the permission list to `"roles"`. The author did not
read the current `schema.prisma` for the table. The older migration tests create their own `positions`
table, so the same copy in a test would have passed (L021).

## Rule

Before a migration reuses a data statement of an older migration, read the table in the current schema.prisma.

## Guard

`apps/api/src/test/migration/forecast-fg-horizon-setting.test.ts` builds `"roles"` with
`CREATE TABLE "roles" (LIKE public."roles" INCLUDING DEFAULTS)`, so a grant that names a missing table or
column fails in `bun run --cwd apps/api test:migration`. Use the same `LIKE public.<table>` form in a new
migration test that touches an existing table.

## Evidence

Failure on `flamboyan_fg_safety` and `flamboyan_fg_safety_test` (disposable worktree databases, 2026-11-10).
Recovery: drop the half-applied column and constraint, `bunx prisma migrate resolve --rolled-back
20261110130000_forecast_fg_horizon_setting`, fix the SQL to `UPDATE "roles"`, `migrate deploy`. No shared
or production database ran the wrong statement.
