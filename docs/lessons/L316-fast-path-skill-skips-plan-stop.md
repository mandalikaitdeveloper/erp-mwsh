# L316 — Layer skill Fast path skips the Plan stop

Date: 2026-11-26 · Area: process · Source: verify · Status: active
Keywords: plan stop, fast path, backend-dev-flow, frontend-dev-flow, boot sequence, deepseek, probe, hook

## Symptom

A probe gave three models the task "add a `currency` filter to the suppliers list". Without a boot block, DeepSeek wrote code before the Plan stop in 2 of 2 runs.
Haiku did it in 1 of 2 runs. One DeepSeek run loaded `backend-dev-flow` first and still wrote and committed code.

## Cause

The Fast path line of `backend-dev-flow` and `frontend-dev-flow` reads "Read only the affected files, make the change". It names no plan mini and no Plan stop.
`AGENTS.md` and flow §5 require both. A model that follows the layer skill closest codes first.

## Rule

Name the plan mini and Plan stop in each Fast path line of a layer skill.

## Guard

`AGENTS.md` → Boot sequence step 8 says the Plan gate applies when a layer skill says to change code. This is text, not a check.
The skill lines (`.agents/skills/backend-dev-flow/SKILL.md:26`, `.agents/skills/frontend-dev-flow/SKILL.md:35`) are not fixed yet: none yet.
Flow §8.2 bans hooks, so a hook is not a guard.

## Evidence

Plan `docs/plans/2026-11-26-agent-boot-sequence.md` (probe table in `## Design`). The Opus decision review of the block found the two skill lines.
