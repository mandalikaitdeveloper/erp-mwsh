# L526 — Orca cuts a reviewer's worker_done body

Date: 2026-12-10 · Area: tooling · Source: review · Status: active
Keywords: orca, worker_done, reviewer, truncated, codex

## Symptom

The Codex DESIGN reviewer ran as an Orca structured worker. Its `worker_done` body ended with "… (truncated)" at about 1.2k characters, so the Coverage line was lost.

## Cause

Orca stores the structured `worker_done` body with a size cap; `worker-read --source transcript --full` returns the same cut text.

## Rule

Run reviewers on the cli reviewer row with codex exec -o when the full reply matters.

## Guard

`docs/testing/agent-transport-probes.md` row of 2026-12-10 (Codex on orca as reviewer: partial). Rounds after that used the cli reviewer row with `-o` and saved the full reply.

## Evidence

`docs/reviews/2026-12-10-po-arrival-document-open-po-design-r1.md` (note at the top); design r2 and later rounds on the cli row.
