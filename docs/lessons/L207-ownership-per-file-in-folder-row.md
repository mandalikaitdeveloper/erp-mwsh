# L207 — Check plan ownership per file, also inside a folder row

Date: 2026-11-20 · Area: process · Source: review · Status: active
Keywords: plan, ownership, folder row, two tracks, shared file, fixture, layer

## Symptom

PLAN review r1 of `arrival-sj-document` (F2, F3): `contract` and `fe` both could write `qc.fixtures.ts`, and one task held a service and an endpoint.

## Cause

A folder row for `fe` covered a file that another track listed by name. The task split followed files, not layers.

## Rule

Before the plan commit, grep each file named in one ownership row against the folder rows of the other tracks.

## Guard

None yet. Candidate checklist line for `feature-plan` at the next fold.

## Evidence

`docs/reviews/2026-11-20-arrival-sj-document-plan-r1.md`.
