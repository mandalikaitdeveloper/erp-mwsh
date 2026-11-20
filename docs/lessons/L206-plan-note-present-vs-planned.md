# L206 — A plan note states the present code and the planned change apart

Date: 2026-11-20 · Area: process · Source: review · Status: active
Keywords: plan, note, fixture, present tense, planned, claim, review

## Symptom

PLAN review r1 of `arrival-sj-document` (F1): note N3 said the fixture supplies a PDF and fakes S3. The fixture does neither today.

## Cause

The author wrote the target state in the present tense.

## Rule

In a plan note, write the present code with `path:line` first, then the change and its task ID.

## Guard

None yet. Candidate checklist line for `feature-plan` at the next fold.

## Evidence

`docs/reviews/2026-11-20-arrival-sj-document-plan-r1.md`.
