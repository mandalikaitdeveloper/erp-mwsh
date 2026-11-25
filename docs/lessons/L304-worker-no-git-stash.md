# L304 — Workers never use git stash

Date: 2026-11-25 · Area: process · Source: execution · Status: active
Keywords: git stash, worker, spec, RED, worktree, shared stash, reflog

## Symptom

The be worker reflog showed `reset: moving to HEAD` before its first commit: it stashed its change to record a RED run, then restored it. The worker spec did not forbid it.

## Cause

The stash stack is shared by every worktree of the repository. A worker that stashes in a linked worktree can pop or drop another session's entry.

## Rule

Forbid git stash in a worker spec; record RED by running the new test before the code edit.

## Guard

None yet. Fold target: `.agents/skills/orchestrator/references/worker-spec.md` → Constraints. The later fix dispatches of this run said "Do not use `git stash`" and their reflogs show no stash.

## Evidence

Reflog of `feature/activity-log-bounded-count-be` at `839974ef9` (`9082afb6d reset: moving to HEAD`); plan ledger row `be T7` of `docs/plans/2026-11-25-activity-log-bounded-count.md`.
