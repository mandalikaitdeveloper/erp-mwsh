# L012 — Review once with all findings, then verify the fix

Date: 2026-10-20 · Area: review · Source: user · Status: active
Keywords: review loop, rounds, effort, all findings, verification

## Symptom

The design review of the flow port ran 14 rounds. A PLAN reviewer at effort medium found one new medium finding per round. The user stopped the loop.

## Cause

The reviewer reported only the first or most severe finding each round. Each fix then started a new full round.

## Rule

Propose effort high for a cross-model review that reports every finding in one reply; then verify only the fix diff.

## Guard

`.agents/prompt-review.md` rule 7; `.agents/skills/orchestrator/references/review-loop.md` step 7.

## Evidence

`docs/reviews/2026-10-19-rust-turbo-flow-design-*` (r1 to r14); `docs/reviews/2026-10-20-trial-skill-fixes-design.md` (one sweep, one verification).
