# L497 — A fix dispatch removed a row click that ui.md asks for

Date: 2026-12-05 · Area: process · Source: review · Status: active
Keywords: fix dispatch, orchestrator, ui.md, row click, module docs, grep, claim, T20, code review, disposition

## Symptom

The CODE review of the `fe` track found it (round 1, finding F6). `ui.md:49` says "a row click does the same". The list has no row click. The first T20 build had one. Fix dispatch 1 of T20 told the worker to remove it.

## Cause

The orchestrator wrote in the fix dispatch that no document asks for a row click. It read the `Elements` table and the plan case T20.3 only. The sentence is in the table "Screen design decisions" of `ui.md`. The orchestrator did not search that table.

## Rule

Before a fix dispatch says that no document asks for a behavior, grep the module docs for it.

## Guard

none yet. The review record holds F6 as open for the user. The choice: an `SA` change of `ui.md`, or a row click on the shared table. Follow-up at the fold: one line in `orchestrator/references/worker-spec.md` for a fix dispatch that removes a behavior.

## Evidence

`docs/reviews/2026-12-04-qc-sampling-standard-code-fe-r1.md` (F6, on the `fe` branch); the `fe` ledger rows of T20 fix 1 (`fe863a22d`); `docs/modules/qc/sampling-standard/ui.md:49`.
