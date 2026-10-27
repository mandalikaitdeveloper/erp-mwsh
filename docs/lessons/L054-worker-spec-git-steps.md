# L054 — Orchestrator runs git branch steps

Date: 2026-10-27 · Area: process · Source: execution · Status: active
Keywords: worker, spec, git, merge, permission, allowedTools, claude

## Symptom

The Claude fe fix worker stopped with `Outcome: failed`: "Claude requested permissions to use Bash, but you haven't granted it yet" for `git merge --ff-only refactor/purchase-simplify`.

## Cause

The spec asked the worker to fast-forward its branch, but `git merge` is not in `CLAUDE_WORKER_TOOLS`. A headless worker cannot approve a prompt.

## Rule

Run merges and fast-forwards in the orchestrator before a worker launch; a worker spec never asks for git merge.

## Guard

Rule line in `.agents/skills/orchestrator/references/worker-spec.md`. No machine check: none yet.

## Evidence

`/tmp/purchase-simplify/fe-fix1/out.txt` (first launch); the orchestrator fast-forwarded the fe branch and relaunched, commit `9fb38716`.
