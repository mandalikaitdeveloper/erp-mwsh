# L021 — Run migration tests on the migrated schema

Date: 2026-10-22 · Area: database · Source: review · Status: active
Keywords: migration, test, schema, roles, permissions

## Symptom

Migration `20261021090000_rm_anchor_group_permission` updated `positions.permissions`. Its test passed, but `prisma migrate deploy` failed with P3009 on both track databases: `positions` has no `permissions` column since `20261016120000_rbac_org_structure`.

## Cause

The test created its own fake `positions` table with a `permissions` column, so it proved the SQL against an invented schema. The orchestrator's spec also pointed at an old migration as the pattern.

## Rule

Write migration tests against the real migrated tables, never against tables the test creates itself.

## Guard

`backend-database` → Migrations: a data migration test runs inside a transaction on the real migrated tables and rolls back; the fixed test `apps/api/src/test/migration/rm-anchor-group-permission.migration.test.ts` shows the pattern. none yet as a lint.

## Evidence

Commits `b4dcc589` (wrong), `ebf5acf3` (fixed, RED: `column "permissions" does not exist`); `docs/reviews/2026-10-21-rm-anchor-group-be-security.md` M3.
