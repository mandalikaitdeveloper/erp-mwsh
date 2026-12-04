# L408 — A frontend fix spec marks shared helpers read-only

Date: 2026-12-02 · Area: frontend · Source: review · Status: active
Keywords: fix-spec, shared-helper, read-only, adjustOutcomeDescription, regression, ownership, DS-M07, 429

## Symptom

Two FE fix rounds of S7b changed shared code outside the feature. Fix round 1 added a fourth argument to `use-command-outcome.ts`. Its notice showed the raw server message in place of the DS-M07 text (R2A-R2-F1). Fix round 2 added `error.status !== 429` to `adjustOutcomeDescription`. The Adjust panel then lost its 429 server message (R3-R3-F1).

## Cause

The fix spec named the feature files to change. It did not say that the shared S7a helpers were read-only. The worker fixed a reject-only need inside a helper that the Adjust panel also uses.

## Rule

In a frontend fix spec, name each shared helper outside the feature as read-only; ask before you change one.

## Guard

none yet. The follow-up is one line in `.agents/skills/orchestrator/references/worker-spec.md`. A frontend fix spec lists the shared files outside the feature as read-only. The worker stops with a question when a fix needs one. The R3 fix reverted the helper and added an Adjust 429 regression test.

## Evidence

`docs/reviews/2026-12-02-item-stock-fg-reject-code-fe-r3-r4.md`, row R3-R3-F1. `docs/reviews/2026-12-02-item-stock-fg-reject-code-fe-r2.md`, row R2A-R2-F1. Related: L039 and L185 (fix dispatch specs).
