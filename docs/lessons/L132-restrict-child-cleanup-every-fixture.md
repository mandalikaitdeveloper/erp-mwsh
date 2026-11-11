# L132 — Restrict child tables in every fixture cleanup

Date: 2026-11-11 · Area: backend · Source: review · Status: active
Keywords: cleanup, fixture, restrict, revision, deleteMany, rawMaterial

## Symptom

The backend CODE review r1 of the RM notes branch (AGY, slice test, F1 low) found that
`rm-planning.report.test.ts` deleted `rmPlanningNote` but not `rmPlanningNoteRevision` before
it deleted its raw materials. A later test that saves a note through the service would leave a
revision, and the cleanup would then fail with SQLSTATE `23001` (`onDelete: Restrict`).

## Cause

The new tables were added to the cleanup of each test file by hand. One file got only the
table that its own test wrote, not the second child table of the same RM.

## Rule

When a new table restricts its RM, delete its child rows in every RM fixture cleanup, revisions first.

## Guard

`apps/api/src/test/setup.ts` `resetDatabase()` deletes both tables before `rawMaterial`. The
per-file cleanups in `rm-forecast.routes.test.ts`, `rm-planning.report.test.ts`, and
`discontinue.fixtures.ts` now delete revisions, then notes. Follow-up: a shared RM cleanup helper.

## Evidence

`docs/reviews/2026-11-11-rm-notes-code-be-r1.md`, fix commit `1bab6ea7`.
