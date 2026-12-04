# L473 — Copy the proofs of an adopted ADR into plan cases

Date: 2026-12-04 · Area: process · Source: review · Status: active
Keywords: ADR, plan, case, positive-control, bound, EXPLAIN, take

## Symptom

The plan took the page size of ADR 0026 but kept its old proofs. No case read 500 rows, and no task recorded the `EXPLAIN` that the ADR asks for (F2, F3, medium).

## Cause

The author changed the numbers of the cases that named the old bound. The author did not read the ADR sections that say how a list proves the new bound.

## Rule

When a plan adopts an ADR, copy each proof the ADR requires into a case or a task Verification.

## Guard

none yet. Follow-up: add the line to `feature-plan` step 1. This plan now has T11.20, T13.11, T20.13, and the `EXPLAIN` step of N11.

## Evidence

`docs/reviews/2026-12-04-qc-sampling-standard-plan-d1.md` F2 and F3; `docs/architecture/0026-paged-list-take-500.md` §3 and §4.
