# L025 — Check a silent worker every 15 minutes

Date: 2026-10-22 · Area: process · Source: execution · Status: active
Keywords: worker, stall, heartbeat, agy, background

## Symptom

The AGY frontend worker printed "root agent idle; waiting up to 30m0s for 1 background task(s)" and made no change for 90 minutes; its vitest process was already gone. The orchestrator noticed only when the user asked.

## Cause

The worker started its tests as a background task and lost it. The orchestrator waited for the launch to finish and had no periodic check.

## Rule

Inspect a worker after 15 minutes without commit, file change, or output; relaunch only a proven stall.

## Guard

`orchestrator` Rules → Heartbeat and `references/transports.md` §2 → Heartbeat: a bounded monitor prints a line on commit, file change, live-stream output, or exit, and `no-progress` after 15 minutes; stop and relaunch only a proven stall.

## Evidence

Plan ledger `docs/plans/2026-10-21-rm-anchor-group.md` row A1.4; relaunch spec `spec-a1-fe2` (run tests in the foreground).
