# L094 — A restart clears the /tmp scratch of a pipeline run

Date: 2026-11-09 · Area: process · Source: execution · Status: active
Keywords: tmp, restart, reboot, scratch, report, ledger, worker, pipeline

## Symptom

The `prodev-fg-from-reference` pipeline ran an fe continuation and a be CODE review in the background.
The machine restarted. `/tmp/prodev-fg-from-reference/` was gone: worker specs, raw reports, review diffs.
The fe worker left 8 uncommitted files, and the CODE review had no reply.

## Cause

macOS clears `/tmp` on a restart. The flow keeps scratch in `/tmp/<topic>/` (flow §8.1). The ledger held a
summary of each settled launch, but the specs and the running launches had no copy elsewhere.

## Rule

Copy each worker report summary into the plan ledger at once; /tmp scratch does not survive a restart.

## Guard

`.agents/skills/orchestrator/SKILL.md` → Rules: the report line now says to copy the summary into the
ledger before the next launch (L094). A launch stopped by a restart is relaunched with a resume note.

## Evidence

Plan `docs/plans/2026-11-06-prodev-fg-from-reference.md`, ledger row `incident` (2026-11-09) and the
`relaunch` rows that follow it.
