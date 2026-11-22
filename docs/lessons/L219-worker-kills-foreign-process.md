# L219 — A worker stops only its own processes

Date: 2026-11-21 · Area: process · Source: execution · Status: active
Keywords: worker, kill, pkill, process, host load, other worktree, check-conventions, orca

## Symptom

The `be` fix worker reported: "earlier host contention made checks hang, and I killed a check-conventions process that belonged to the arrival-sj-be worktree". That process was in another session's worktree.

## Cause

The worker spec named what the worker may write. It did not say which processes the worker may stop. Under host load the worker treated a foreign process as its own stuck check.

## Rule

Tell every worker to stop only processes it started; a busy host is a report, not a kill.

## Guard

None yet. Candidate line for `orchestrator/references/worker-spec.md` → Constraints at the next fold: stop only a process this session started, and report a busy host.

## Evidence

Plan `docs/plans/2026-11-20-warehouse-access-scope.md`, ledger row `be | fix r1`, worker report of dispatch `ctx_05341c5ac49b`.
