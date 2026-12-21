# L615 — On an 8 GB host run at most two workers and only serial test runs

Date: 2026-12-21 · Area: tooling · Source: user · Status: active
Keywords: memory, workers, parallel, caffeinate, sleep, 8gb

## Symptom

With four parallel workers the host load reached 49 and later 141, swap reached 1.8 GB, Claude Code reaped background commands for low memory, and the full API suite ran 6097 s because the Mac slept 18:56–19:25 (pmset).

## Cause

The host has 8 GB of RAM: each agent, each API `tsc` (heap up to 8 GB), the parallel test runner with its database clones, and Chrome compete for memory, and a closed lid sleeps the machine during long runs.

## Rule

On an 8 GB host, run two workers at most, one typecheck at a time, under caffeinate.

## Guard

Guard: none yet. Fold into `orchestrator` O3 (readiness: count the host RAM before choosing the parallel width) and `backend-verify` (wrap long runs in `caffeinate`).

## Evidence

Plan `docs/plans/2026-12-21-back-merge-qc-final-decision.md` ledger rows of the parallel run, the reaped suites, and the O7 baseline.
