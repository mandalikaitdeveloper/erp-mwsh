# L175 — Orca worker-start rejects a worktree path under the /tmp symlink

Date: 2026-11-17 · Area: tooling · Source: execution · Status: active
Keywords: orca, worker-start, worktree, selector_not_found, tmp, private, symlink

## Symptom

`orca orchestration worker-start --worktree "path:/tmp/method-scope/probe-wt"` failed with `selector_not_found`. The same call with `path:/private/tmp/method-scope/probe-wt` started the worker.

## Cause

On macOS `/tmp` is a symlink to `/private/tmp`. Orca matches the selector against the resolved worktree path, and does not resolve the symlink.

## Rule

Pass the real path to orca worker-start --worktree; a /tmp path gives selector_not_found.

## Guard

None yet. The O3 smoke row in the plan ledger records the working form. Follow-up: add the note to `orchestrator/references/transports.md` §3 on a `docs/` branch.

## Evidence

`docs/plans/2026-11-17-forecast-method-scope.md` ledger row "O3 smoke" (Orca 1.4.261).
