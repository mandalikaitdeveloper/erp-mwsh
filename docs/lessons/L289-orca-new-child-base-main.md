# L289 — Orca new-child starts at main

Date: 2026-11-25 · Area: tooling · Source: execution · Status: active
Keywords: orca, worker-start, new-child, worktree, main, base, review, detach

## Symptom

On `po-number-edit`, `orca orchestration worker-start --worktree new-child --name po-number-edit-review` made a worktree at `dcafb3dde` (`main`), not at the reviewed SHA `b96671efd`. The docs under review were missing until the orchestrator detached it. The three smoke-probe worktrees also started at `dcafb3dde`.

## Cause

The orchestrator assumed that `new-child` branches from the session HEAD. Orca 1.4.271 creates it from the repo default branch. Orca also refuses `--model` for OpenCode with `new-child` (`capability_unsupported`).

## Rule

Create an Orca worker worktree with git worktree add at the needed SHA, then pass --worktree path:.

## Guard

`orchestrator/references/transports.md` §3 (L289 line): create the worktree with git at the needed SHA and pass `--worktree path:`, or pass `--base-branch`. The track worktrees of `po-number-edit` used `git worktree add <path> -b <branch> <fork SHA>` and `--worktree path:<path>` (plan ledger, O5). On `mutation-outcome-states` (Orca 1.4.274), `worker-start --worktree new-child --base-branch <branch>` also started the worktree at that branch's HEAD; check `git rev-parse HEAD` in the worker spec's step 0.

## Evidence

`docs/plans/2026-11-25-mutation-outcome-states.md` ledger: the probe worktree started at `d3109b3f4` (main); the real launch with `--base-branch feature/mutation-outcome-states` started at `aacaf4f41`. `docs/reviews/2026-11-25-po-number-edit-design-r1.md` (Candidate lessons); plan `docs/plans/2026-11-25-po-number-edit.md` ledger rows `launch smoke` and `launch T7–T13`.
