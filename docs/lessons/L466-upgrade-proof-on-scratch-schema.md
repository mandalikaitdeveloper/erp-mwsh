# L466 — Upgrade proof on a scratch schema

Date: 2026-12-04 · Area: database · Source: review · Status: active
Keywords: migration test, upgrade, scratch schema, old rows, migrate deploy, seed, pre-migration, LIKE

## Symptom

The PLAN reviewer found F13 (medium). The migration case said "a database that held a decision before the migration". Its only command ran on a test database that already had the migration.

## Cause

The author copied the command of a constraint test. That test needs the migrated tables. An upgrade proof needs rows that exist before the SQL runs.

## Rule

Prove that a migration keeps old rows by running its SQL on a scratch schema that holds them.

## Guard

None yet. Follow-up for the next lessons fold: add the line to `.agents/skills/backend-database/SKILL.md`. A skill edit needs its own `docs/` branch and review (flow §2.0). It stands beside L021.

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-plan-r2.md` finding F13. The pattern is `apps/api/src/test/migration/forecast-model-switch-margin.migration.test.ts:88-108`. The fix is case T9.17.
