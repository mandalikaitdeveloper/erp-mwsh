# L210 — A fix dispatch names the rule rows of the touched layer

Date: 2026-11-20 · Area: process · Source: review · Status: active
Keywords: fix dispatch, review round, regression, FS01, FA05, Can, relative import, worker spec

## Symptom

CODE review r2 of the fe track of `arrival-sj-document` (F4, F5): the r1 fix removed `<Can>` from write controls and added a relative import across feature folders.

## Cause

The fix dispatch listed the findings only. The fresh worker did not read the rule catalog of the layer.

## Rule

In a fix dispatch, name the rule rows of the touched layer. Tell the worker to check the fix against them.

## Guard

None yet. Candidate line for `orchestrator/references/worker-spec.md` → Fix variant at the next fold.

## Evidence

`docs/reviews/2026-11-20-arrival-sj-document-code-fe-r2.md`.
