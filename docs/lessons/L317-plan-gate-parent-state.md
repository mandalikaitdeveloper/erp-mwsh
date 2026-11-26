# L317 — Judge a plan gate on the parent state

Date: 2026-11-26 · Area: process · Source: review · Status: active
Keywords: plan gate, approval, parent commit, revert, standard plan, check:plan-gate, first approval

## Symptom

The first design of `check:plan-gate` (ADR 0018 D5) let every commit pass after the first commit that approved a plan.
On this branch, the plan mini was approved at `94aada2cf`. The plan then became a Standard plan with `Execution mode: PENDING`. Work commits for T4 to T10 would still pass.

## Cause

The rule asked "did an approval happen earlier on this branch?". An approval can be revoked, reset, or replaced by a new plan version. A one-time flag cannot see that.

## Rule

Judge a plan gate on the plan state in each commit's parent, never on the first approval.

## Guard

ADR 0018 D5 keeps a map of plan file → approved and tests it before each commit. Tests AC1, AC4, AC8, and AC10 in `scripts/__tests__/check-plan-gate.test.ts` (task T5) prove it.
Until T5 is built, the guard is the ADR text: none yet in code.

## Evidence

Luna DESIGN+PLAN review, round 1, finding F3 (`docs/reviews/2026-11-26-agent-boot-sequence-design.md`). Plan `docs/plans/2026-11-26-agent-boot-sequence.md`.
