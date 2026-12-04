# L448 — SQL probe with a savepoint per refusal

Date: 2026-12-04 · Area: database · Source: review · Status: active
Keywords: probe, savepoint, 25P02, psql, aborted transaction, guard, trigger, _test database, worker allowlist

## Symptom

The PLAN reviewer found F10 (medium). The guard probe ran eight refused statements in one transaction without a savepoint. After the first refusal each next statement fails with 25P02, and the probe counted that as a refusal. The probe also aimed at a development database.

## Cause

The author knew the savepoint pattern of the migration tests and did not apply it to a probe file. The pass rule was "the statement fails", not "the statement fails with the expected rule".

## Rule

Run each refused statement of an SQL probe in a savepoint, and fail the probe on SQLSTATE 25P02.

## Guard

None yet. Follow-up for the next lessons fold: add the line to `.agents/skills/backend-database/SKILL.md`. A skill edit needs its own `docs/` branch and review (flow §2.0). It stands beside L154.

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-plan-r2.md` finding F10. The fix is case T6.14. It has a savepoint per refusal, the expected SQLSTATE and rule name, two controls, and the track test database.
