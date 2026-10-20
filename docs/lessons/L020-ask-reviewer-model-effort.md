# L020 — Ask the reviewer CLI, model, and effort first

Date: 2026-10-21 · Area: review · Source: user · Status: active
Keywords: reviewer, model, effort, provider, codex, ask

## Symptom

The agent launched a Codex review (`gpt-6.1-sol`, effort high) for a `docs` job without a question. The user asked why the provider, model, and effort were not asked first.

## Cause

The `docs` and `bugfix` paths skip the `start-feature` step 4 roster. Nothing told the agent to ask the reviewer fields, so it chose them from the defaults.

## Rule

Before you launch a reviewer, ask the user for its CLI, model, and effort; propose defaults.

## Guard

`.agents/prompt-review.md` rule 9; `.agents/skills/start-feature/SKILL.md` step 0 routing for `chore` and `docs`.

## Evidence

Branch `docs/seed-target-db`, review round 1 on commit `ce12eb8c` (2026-10-21).
