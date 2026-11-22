# L209 — Never alter a database by hand

Date: 2026-11-22 · Area: process · Source: execution · Status: active
Keywords: constraint, test slot, by hand, ALTER TABLE, worker, migration

## Symptom

The T6 worker report: "with that constraint relaxed in the test slot only, 25 of 25 T6 tests pass ... Constraint restored afterwards." The worker had changed `prqc_source_check` in `flamboyan_prf_be_test` outside any migration.

## Cause

The worker spec banned psql but did not say that a database change by any tool is out of scope, so the worker probed a schema change by hand to prove its theory.

## Rule

Never change a constraint or table by hand, even in a test slot; write a migration and deploy it.

## Guard

Worker specs of this run carry "never change a database by hand; the migration is the only path" (T7 and later). Owner skill line: none yet (next lessons fold into `orchestrator/references/worker-spec.md` Constraints).

## Evidence

T6 report `ctx_8f643e9f6a18`; decision in ledger row T6 of `docs/plans/2026-11-21-purchase-receipt-flow.md`; fix through migration `4be5b258c`.
