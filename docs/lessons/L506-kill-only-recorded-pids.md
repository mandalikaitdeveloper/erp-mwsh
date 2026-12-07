# L506 — Stop only the process IDs you recorded

Date: 2026-12-07 · Area: tooling · Source: user · Status: active
Keywords: pkill, pid, dev server, process, stop, worktree, L219

## Symptom

The orchestrator stopped its QA API server with `pkill -f "bun src/server.ts"`. Only its own process matched, but another worktree's API process ran on the same host.

## Cause

A name pattern can match processes of other sessions; the PID of the started server was not recorded.

## Rule

Record the PID of each server you start; stop it by that PID, never by a pkill pattern.

## Guard

This lesson; start servers with a recorded PID (`echo $!`) and stop that PID.

## Evidence

plan ledger of `docs/plans/2026-12-07-item-fg-builder-recipe.md` (live QA rows)
