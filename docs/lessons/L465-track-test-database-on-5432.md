# L465 — Track test database lives on localhost 5432

Date: 2026-12-04 · Area: database · Source: review · Status: active
Keywords: test-database, 5432, port, guard, test:migration, parallel, worktree, track

## Symptom

The readiness step put the track test databases on the PG18 container at port 55441. The delta review found that `test:migration` and the parallel runner refuse that port before the first query (F1, high).

## Cause

`migrate deploy` and `pg_isready` passed, and neither runs the test guard. `isLocalTestDatabaseUrl` accepts only localhost on port 5432 with a `_test` name.

## Rule

Put each track test database on localhost:5432; the migration and parallel test guards refuse every other port.

## Guard

The guards themselves fail loud (`apps/api/src/test/test-environment.ts:88-93`, `apps/api/scripts/test-parallel.ts:122-124`). Follow-up: name the port in `orchestrator` O3 step 1, and run one migration test as the slot probe.

## Evidence

`docs/reviews/2026-12-04-qc-sampling-standard-plan-d1.md` F1; after the move, `purchase-index-plans.test.ts` ran with 15 pass on `flamboyan_qcs_contract_test`.
