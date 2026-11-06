# L089 — Run verify-greps in every fe worker check

Date: 2026-11-06 · Area: process · Source: execution · Status: active
Keywords: verify-greps, FD05, fetchQuery, worker, track-checks, fix

## Symptom

`branch-finish` §2 grep 6d found `queryClient.fetchQuery` in `apps/web/src/test/prodev/logic/use.projection.test.tsx:121`. The test came from the whole-branch fix `9a979d17`, after the O7 baseline.

## Cause

The fe track checks list only the web gate and `test:ui`. The gate does not run `verify-greps`, and 6d covers test files too, so no worker check could see the hit.

## Rule

An fe worker runs verify-greps in its track checks; the greps also cover test files for FD05.

## Guard

`.agents/skills/orchestrator/references/worker-spec.md` → Track checks: the fe row now runs `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`.

## Evidence

Plan `docs/plans/2026-11-05-prodev-new-launching.md`, branch-finish rows; fix spec `/tmp/prodev-new-launching/run/fe-fix6.spec`.
