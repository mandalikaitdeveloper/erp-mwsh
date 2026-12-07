# L503 — Follow up an unfinished review

Date: 2026-12-07 · Area: review · Source: review · Status: active
Keywords: orca, codex, reviewer, limitations, unfinished, partial, follow-up, effort

## Symptom

Orca Codex `gpt-6-luna` reviewers ended PLAN reviews with "Full required audit was not completed" (r1, r2 slices A–C at effort medium; r3 slice B at effort high answered BLOCKED).

## Cause

A long review spec at effort medium ended its turn early. A new launch would start again from zero, while the same dispatch still held the files it had read.

## Rule

When an Orca reviewer reports an unfinished audit, send a follow-up to the same dispatch before relaunching.

## Guard

`lessons-learned/references/review-lessons.md` line on unfinished Orca reviews (L503).

## Evidence

`docs/reviews/2026-12-07-list-search-loading-plan-r1.md`, `-plan-r2.md`, `-plan-r3.md` (slice B continued as Orca `ctx_d92dc5302ad0` and finished APPROVED).
