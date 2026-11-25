# L286 — Orca CODE reviewer failed twice under a no-git, one-file-per-command spec

Date: 2026-11-25 · Area: process · Source: review · Status: active
Keywords: reviewer, spec, codex, orca, git, read-only, verdict, turn

## Symptom

The fe CODE r1 reviewer (codex gpt-6-luna, Orca worker) ended twice with `outcome: failed` and no verdict. Run 1: "the worktree policy explicitly forbids Git". Run 2: it read the diff and AGENTS.md, then ran out of turns under "one file per command, 150 lines".

## Cause

The orchestrator spec said "Do not run git" and "Read one file per command, 150 lines at a time". Those limits left the reviewer no way to inventory the diff in its turn budget.

## Rule

Allow read-only git and multi-file reads in an Orca CODE review spec; a no-git spec leaves no verdict.

## Guard

none yet: the review spec of plan `docs/plans/2026-11-25-bound-list-page-offset.md` now allows read-only git and multi-file reads. Fold into `orchestrator/references/review-loop.md` at the next fold.

## Evidence

Orca dispatches `ctx_8162ae7f3260` and `ctx_26be7ce51054` (failed), `ctx_8ff5d42e5411` (relaunch with the relaxed spec).
