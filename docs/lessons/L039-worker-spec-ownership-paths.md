# L039 — Check every ownership path in a worker spec

Date: 2026-10-26 · Area: process · Source: review · Status: active
Keywords: worker, spec, ownership, path, dispatch, orchestrator

## Symptom

The be worker reported: "receipt.fixtures.ts still builds the current period from the UTC
month. I did not change it, because it is outside my ownership." The CODE review r1 raised
the same gap as finding F1. A fix dispatch was needed.

## Cause

The orchestrator copied the plan's ownership path `apps/api/src/test/purchase/po/receipt/`
into the worker spec. The real folder is `apps/api/src/test/purchase/receipt/`. Nobody ran
`ls` on the path before the launch, so the worker could not touch the file it needed.

## Rule

Before a worker launch, check each ownership path in its spec with ls; a wrong path blocks a needed fix.

## Guard

`orchestrator/references/worker-spec.md` → Template → Ownership: run `ls` on every `May write`
path before the launch (L039).

## Evidence

`docs/reviews/2026-10-26-stock-summary-period-code-be-r1.md` F1 and its fix `67eadeba`.
