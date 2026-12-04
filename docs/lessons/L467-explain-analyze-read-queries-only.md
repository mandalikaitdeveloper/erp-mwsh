# L467 — EXPLAIN ANALYZE for read queries only

Date: 2026-12-04 · Area: database · Source: review · Status: active
Keywords: EXPLAIN ANALYZE, write, insert, update, development database, T09, D09, rollback, _test

## Symptom

The PLAN reviewer found F8 (medium). The plan asked for the `EXPLAIN ANALYZE` output of each new or changed query on the development database. That set held the insert of decisions and plans and the update of lots.

## Cause

The author copied the words of rule T09 and widened them to every query. `EXPLAIN ANALYZE` runs its statement, so a write would post rows.

## Rule

Run EXPLAIN ANALYZE only on a read query; analyze a write on a test database with a rollback.

## Guard

None yet. Follow-up for the next lessons fold: add the line to `.agents/skills/backend-database/SKILL.md`. A skill edit needs its own `docs/` branch and review (flow §2.0).

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-plan-r3.md` finding F8. The fix is plan note N11: read queries only; a write statement on the test database with a rollback.
