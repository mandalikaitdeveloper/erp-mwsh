# L241 — Remove a shared schema only after its consumer tracks merge

Date: 2026-11-22 · Area: process · Source: review · Status: active
Keywords: contract, remove, shared-schema, track, pause, flow-6.2, plan

## Symptom

The PLAN review r1 found F2 (medium). Task T12 of the `be` track deleted the shared import schemas
after the contract lock. The `fe` track still used them until T19.

## Cause

The plan treated a deletion as harmless to the other track. Flow §6.2 pauses the `fe` track after
any contract change; the plan had no pause and no rebase step.

## Rule

Remove a shared schema that both tracks consume only after both tracks merge, never inside a track.

## Guard

`feature-plan` → Ownership rules: remove such a schema only after both tracks merge, in its own
`be` task.

## Evidence

Review file `docs/reviews/2026-11-22-stock-opname-plan-r1.md`. Branch `feature/stock-opname-gudang`.
