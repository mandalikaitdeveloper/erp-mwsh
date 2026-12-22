# L638 — Check the positions author rule before a PR rule

Date: 2026-12-22 · Area: process · Source: review · Status: active
Keywords: pr, draft, author, positions, qa, team, hand-off

## Symptom

The first draft of the SA draft-PR rule in `docs/team.md` said that `QA` marks the SA's draft PR ready. The DESIGN review (F1, medium) found a conflict with `branch-finish` §5.

## Cause

The rule was written from the flow text only. The CI `positions` job needs the final integration PR author to hold `QA` (`scripts/check-positions.ts:110`, `:134`). A PR that an `SA` holder opened keeps that author, so it would fail the job once it is ready.

## Rule

Before a rule says who opens or marks a PR, check the PR author rule of check-positions.ts.

## Guard

`docs/team.md` → Hand-offs now says: when the draft PR author does not hold `QA`, `QA` opens the final PR and closes the draft. No machine check.

## Evidence

`docs/reviews/2026-12-22-team-sa-handoff-draft-pr-design.md` (r1 F1) and commit `c1f020537`.
