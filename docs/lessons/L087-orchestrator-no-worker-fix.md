# L087 — Send a baseline failure in worker code to its owner

Date: 2026-11-06 · Area: process · Source: execution · Status: active
Keywords: orchestrator, O7, baseline, fix, dispatch, worker, independent-review

## Symptom

The O7 `frontend-verify` grep 6d found `queryClient.fetchQuery` in `apps/web/src/features/prodev/use.option.ts`. The orchestrator changed the line itself on the fe branch (commit `489b2367`) instead of a fix dispatch.

## Cause

The fix was one line, and a dispatch looked slower than the edit. The O7 steps did not repeat the Rules line that forbids an orchestrator edit.

## Rule

In O7, send a verify failure in worker code to its owner as a fix dispatch; the orchestrator never edits it, even for one line.

## Guard

`.agents/skills/orchestrator/SKILL.md` O7 step 1 now says that a baseline failure goes to its owner as a fix dispatch. The whole-branch CODE review slice w7 reviewed `489b2367` with extra care.

## Evidence

Plan `docs/plans/2026-11-05-prodev-new-launching.md`, ledger row `fe fix FD05`; spec `/tmp/prodev-new-launching/code-w-w7.spec`.
