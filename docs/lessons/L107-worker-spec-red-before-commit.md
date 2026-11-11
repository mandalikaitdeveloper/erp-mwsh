# L107 — Demand a failing run per test

Date: 2026-11-11 · Area: process · Source: review · Status: active
Keywords: worker-spec, RED, GREEN, FQ01, TDD, test after code, evidence, frontend

## Symptom

The fe worker wrote three helper test groups after their code. Its report said "no RED recorded". CODE review r3 raised it as a high finding (FQ01).

## Cause

The worker spec asked for "RED → GREEN evidence per TDD task", not per test. A task with one early RED passed the report format.

## Rule

Tell each worker to record a failing run for every new logic test before the task commit.

## Guard

none yet (fold into `orchestrator/references/worker-spec.md` → Constraints and Final report item 3: one RED line per new test group; a late test needs a break-and-restore run).

## Evidence

`docs/reviews/2026-11-10-po-discount-code-branch-r3.md` (C-F1 and the RED evidence section).
