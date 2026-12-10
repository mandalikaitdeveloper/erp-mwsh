# L514 — Check the codegraph CLI at launch

Date: 2026-12-09 · Area: tooling · Source: execution · Status: active
Keywords: codegraph, CLI, missing, command not found, discovery, rg, launch

## Symptom

In the sampling standard simplify run, the workers had no codegraph MCP server and no codegraph CLI. In T21, `which codegraph` exited 1. Discovery used `rg` and file reads instead.

## Cause

`CLAUDE.md` names the CLI as the fallback when the MCP server is not connected. Nothing checks that the CLI is installed, so the fallback itself was missing.

## Rule

At launch, check that the codegraph CLI runs; when it is missing, record it and use rg.

## Guard

None yet. Follow-up: a readiness probe for `codegraph` in the orchestrator launch step, next to the CLI probes of `docs/testing/agent-transport-probes.md`.

## Evidence

T21 of `docs/plans/2026-12-09-qc-sampling-standard-simplify.md`: `which codegraph` exit 1, and no codegraph MCP tool in the session. The T21 brief reported the same for the run.
