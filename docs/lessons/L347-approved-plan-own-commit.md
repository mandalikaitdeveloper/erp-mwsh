# L347 — Commit the approved plan before the first code commit

Date: 2026-11-28 · Area: process · Source: verify · Status: active
Keywords: plan-gate, approved, plan-mini, commit, order, bug-fix

## Symptom

`bun run check:plan-gate` failed in `branch-finish` §1. It printed `f00d84d fix(web): T1 ...: apps/web/src/app/__root.tsx changed before the plan is approved`. The plan said `Plan approved: user, 2026-11-28`, but in the same commit as the fix.

## Cause

The plan mini stayed uncommitted until T1. The `PENDING` to approved edit and the code went into one commit. The gate reads the plan state from the commits before each commit (ADR 0018 D5), so it saw no approved plan.

## Rule

Commit the approved plan mini alone before the first commit that changes code.

## Guard

`bun run check:plan-gate` (branch-finish §1) catches it before the push. Run it after the first code commit too. A local branch is cheap to reorder.

## Evidence

Branch `hotfix/html-notranslate`. The old head `a4ca63fae` was reordered so that `6b4a11199` holds the approved plan alone. The final tree is identical (`git diff a4ca63fae dd5cf86e0` empty; approved `9a02f5461` equals `25573947a`).
