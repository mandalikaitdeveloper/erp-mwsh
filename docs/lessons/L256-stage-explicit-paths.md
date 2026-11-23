# L256 — Stage explicit paths only

Date: 2026-11-23 · Area: process · Source: execution · Status: active
Keywords: git, add, stage, commit, worktree, coordinator, executor

## Symptom

The executor's docs commit `3f4879b28` included `docs/plans/2026-11-23-select-placeholder-id.md`, which the coordinator had written but not yet committed in the same worktree.

## Cause

The executor staged with a whole-tree add, and the coordinator and executor shared one worktree. Any untracked file of the other agent rides along in a commit it was not meant for.

## Rule

Stage explicit paths in a shared worktree; never run git add -A or git add .

## Guard

none yet. The coordinator told the executor to stage explicit paths; the later commits from `121cd537a` on comply. Fold target: `feature-execute` commit step.

## Evidence

Commit `3f4879b28`; plan `docs/plans/2026-11-23-select-placeholder-id.md`.
