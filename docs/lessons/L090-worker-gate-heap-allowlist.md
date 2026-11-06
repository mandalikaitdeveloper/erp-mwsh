# L090 — Allow the heap-sized gate command for workers

Date: 2026-11-06 · Area: tooling · Source: execution · Status: active
Keywords: worker, allowlist, NODE_OPTIONS, gate, heap, permission

## Symptom

Two fix workers (`be-fix3`, `fe-fix5`) could not run `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`: the command asked for a permission that a headless session cannot give. The orchestrator ran both gates instead.

## Cause

`CLAUDE_WORKER_TOOLS` allows `Bash(bun run *)`. A command that starts with an env assignment does not match that rule, and L067 requires the heap flag for the gate.

## Rule

Put the NODE_OPTIONS gate command on the worker allowlist; an env prefix does not match Bash(bun run *).

## Guard

`.agents/skills/orchestrator/references/transports.md` → `CLAUDE_WORKER_TOOLS` now has `Bash(NODE_OPTIONS=--max-old-space-size=8192 bun run *)`.

## Evidence

`/tmp/prodev-new-launching/run/be-fix3.out`, `/tmp/prodev-new-launching/run/fe-fix5.out` (2026-11-06).
