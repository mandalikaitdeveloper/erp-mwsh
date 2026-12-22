# L621 — A transport probe row in a design commit fails the plan gate

Date: 2026-12-22 · Area: process · Source: verify · Status: active
Keywords: plan-gate, probe, agent-transport-probes, design, planning-path

## Symptom

`bun run check:plan-gate` at the S12f branch finish exited 1: `e37ba64 … docs/testing/agent-transport-probes.md changed before the plan is approved`. The commit was a DESIGN review fix and was already pushed.

## Cause

The DESIGN phase ran a Codex transport probe and added its row to `docs/testing/agent-transport-probes.md` in the same commit. That file is not a planning path of flow §5, so the plan gate counts it as work before the approval.

## Rule

Before the plan approval, commit no probe-log row; keep it in the review record until approval.

## Guard

`check:plan-gate` itself, at `branch-finish` §1. None yet before the commit: run `bun run check:plan-gate` before each DESIGN or PLAN commit. A pushed commit stays; never force-push to clear it.

## Evidence

Commit `e37ba64`; plan `docs/plans/2026-12-21-item-s12f-full-history.md` ledger row `plan-gate`.
