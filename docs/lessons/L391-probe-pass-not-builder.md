# L391 — A passing smoke probe does not prove a code executor

Date: 2026-12-01 · Area: process · Source: execution · Status: active
Keywords: probe, executor, worker, codex, terra, orca, failed, smoke

## Symptom

`codex:gpt-6.1-terra` passed the O3 smoke probe on Orca. Its first real task, T13 of `feature/live-stock`, failed twice with no change and no test run. The first launch stopped after a cut-off combined skill read; the guided retry stopped the same way.

## Cause

The probe checks only file writes, commits, and service access. It does not check that a model reads long specs and then works through a multi-file task.

## Rule

After a new executor model passes the probe, check its first real task; replace it after two empty failures.

## Guard

None yet. The records task of `feature/live-stock` adds a row to `orchestrator/references/transports.md` §4. The row says "probe pass, task fail".

## Evidence

Plan ledger of `docs/plans/2026-12-01-item-stock-live.md`: T13 launches `ctx_824c0a85521b` and `ctx_0339e43612e0`, both `failed` with a clean worktree.
