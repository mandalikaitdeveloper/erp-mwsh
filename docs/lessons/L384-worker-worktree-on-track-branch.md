# L384 — Start a worker worktree on a track branch

Date: 2026-12-04 · Area: tooling · Source: execution · Status: active
Keywords: worktree, detached, HEAD, codex, terra, worker, start-feature, branch

## Symptom

Codex terra, launched as the fe executor in `/tmp/wh-limit/fe`, stopped without a change: "checkout berada pada detached HEAD". It read the start-feature gate and could not create a branch in the read-only `.git`.

## Cause

The coordinator created the scratch worker worktree with `git worktree add --detach`, and the spec did not say the run was a pipeline worker of an approved plan.

## Rule

Create a scratch worker worktree on a named track branch; a detached HEAD fails the start-feature gate.

## Guard

none yet. Create the worktree with `-b <branch>-<track>` and say "pipeline worker, do not run start-feature" in the spec (`orchestrator/references/worker-spec.md` already names the branch).

## Evidence

`docs/plans/2026-12-04-datatable-page-size-cap.md` ledger row `build T10`; rerun on `bugfix/warehouse-stock-page-size-fe` passed.
