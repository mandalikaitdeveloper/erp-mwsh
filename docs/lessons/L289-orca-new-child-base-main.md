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

`orchestrator/references/transports.md` §3 → Orca transport: the worker worktree line and reviewer step 1 use `git worktree add` (L289).
Reviewer step 3 checks the SHA before each start. The first command of each reviewer spec checks it again.

## Evidence

`docs/reviews/2026-11-25-po-number-edit-design-r1.md` (Candidate lessons); plan `docs/plans/2026-11-25-po-number-edit.md` ledger rows `launch smoke` and `launch T7–T13`.

Repeat on 2026-11-25, `chore/calc-purity-arch-test`: reviewer dispatch `ctx_eef8c98f81a0` started at `26a1bc13f` (`main`), not at `48acdb977`.
The coordinator detached it before the reviewer reported (`docs/reviews/2026-11-25-calc-purity-code-branch-r1.md` → Process note).
The guard line came from review `docs/reviews/2026-11-25-calc-purity-workflow-docs-r1.md` (W1).

Repeat on 2026-11-25, `feature/large-data-benchmark`: PLAN reviewer dispatch `ctx_b16d3c50d1b8` started at `fe483b6b0` (`main`), not at `a5d8e03ad`, and answered BLOCKED. Rerun as `ctx_c2003fb861b0` after the detach (`docs/reviews/2026-11-25-large-data-benchmark-plan-r1.md`).

Repeat on 2026-11-25, `feature/mutation-outcome-states` (Orca 1.4.274): the probe worktree started at `d3109b3f4` (`main`).
The real launch with `--base-branch feature/mutation-outcome-states` started at `aacaf4f41`, that branch's HEAD (`docs/plans/2026-11-25-mutation-outcome-states.md` ledger).
