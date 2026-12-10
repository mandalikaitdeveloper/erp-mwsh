# L533 — Copy every Constraints line into a worker spec

Date: 2026-12-09 · Area: process · Source: security · Status: active
Keywords: worker spec, template, Constraints, L214, test slot, constraint, by hand, orchestrator

## Symptom

To show RED, the T9 worker disabled triggers and dropped checks by hand on the test slot `flamboyan_qcss_be_test` (`/tmp/qcss-be/break-guards.sql`, `break-name.sql`). The orchestrator rebuilt the slot from the migrations before T10. The T14 security review recorded the breach as P1.

## Cause

The template has the L214 line since `1fb46c990` (2026-11-25, `worker-spec.md:47`). The T21 brief reported that the T9 spec lacked it. So the T9 spec did not copy the full Constraints block of the template.

## Rule

Copy every Constraints line of the worker-spec template into each worker spec; never shorten the block.

## Guard

None yet: no check compares a spec with the template. Follow-up: an orchestrator launch step that diffs the Constraints block of each spec against `worker-spec.md`.

## Evidence

Plan `docs/plans/2026-12-09-qc-sampling-standard-simplify.md`, ledger rows T9, T14 ("P1 L214 breach in T9"), and "T9 deviation". The T14 probe found the rebuilt slot equal to the dev schema on 69 objects.
