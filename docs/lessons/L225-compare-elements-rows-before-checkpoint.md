# L225 — Compare each ui.md Elements row with the component before the checkpoint

Date: 2026-11-20 · Area: frontend · Source: review · Status: active
Keywords: ui.md, Elements, columns, permission matrix, checkpoint, attachment list, FS01

## Symptom

CODE review r1 of the fe track of `arrival-sj-document` (F1, F3): the attachment list kept its old columns, and the gates missed one key of the permission matrix.

## Cause

The `ui.md` author did not read the present list. The worker tested the new behavior only.

## Rule

Before a track checkpoint, check each `Elements` row and each permission matrix line of `ui.md` against the component.

## Guard

None yet. Candidate line for `feature-plan` and the worker spec at the next fold.

## Evidence

`docs/reviews/2026-11-20-arrival-sj-document-code-fe-r1.md`.
