# L467 — Phase A spec lets the worker choose column types

Date: 2026-12-04 · Area: process · Source: execution · Status: active
Keywords: phase-A, spec, schema.prisma, column, type, data.md, worker, checkpoint

## Symptom

The third launch of T6 phase A ended with `Outcome: failed` and no edit. The worker listed 12 open column choices of `data.md`.

## Cause

The spec said to stop when `data.md` leaves a column type open. `feature-design` forbids column types in module docs, so each new column was open by rule.

## Rule

In a migration phase A spec, let the worker choose column types by the skill and report each choice.

## Guard

none yet. The next spec gives the answers and asks for a list of each further choice. Follow-up: add the line to `orchestrator/references/worker-spec.md`, variant Migration phase A.

## Evidence

Plan ledger row `launch` T6 phase A (`ctx_25e4ec251eb4`); `docs/modules/qc/sampling-standard/data.md` → Column decisions.
