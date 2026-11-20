# L208 — A fix for a shared hook goes to every caller

Date: 2026-11-20 · Area: frontend · Source: review · Status: active
Keywords: idempotency, selection id, useQCMutation, caller, upload dialog, FS10, codegraph callers

## Symptom

CODE review r1 of the fe track of `arrival-sj-document` (F2): the selection id of plan note N5 reached the create dialog, not the attachment upload dialog.

## Cause

The plan note named one dialog. `useQCMutation` has other file callers.

## Rule

When a plan note fixes a gap of a shared hook, run `codegraph callers` on the hook and list every caller.

## Guard

None yet. Candidate line for `feature-plan` and the worker spec at the next fold.

## Evidence

`docs/reviews/2026-11-20-arrival-sj-document-code-fe-r1.md`.
