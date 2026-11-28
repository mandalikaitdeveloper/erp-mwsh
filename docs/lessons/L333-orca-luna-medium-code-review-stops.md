# L333 — Orca gpt-6-luna medium CODE reviewer stops before reading

Date: 2026-11-28 · Area: review · Source: review · Status: active
Keywords: orca, codex, luna, medium, reviewer, BLOCKED, cli, diff, code review

## Symptom

Six Orca CODE reviewer launches (codex, gpt-6-luna, effort medium) on the phase 2 benchmark branch ended BLOCKED, failed, or without `worker_done`. They ran `git rev-parse` and stopped before reading the slice files, also after a follow-up with exact read commands.

## Cause

The Orca structured worker with this model and effort ends its turn early on a long read task; the cause inside the agent is not known. The same model and effort on the `cli` row (`codex exec -s read-only`) read every slice to the end.

## Rule

When an Orca CODE reviewer stops twice unread, rerun the slice on the cli reviewer row with a saved diff.

## Guard

A line under the Orca reviewer steps in `.agents/skills/orchestrator/references/transports.md`.

## Evidence

`docs/reviews/2026-11-28-large-data-benchmark-phase-2-code-branch-r1.md` (Transport change).
