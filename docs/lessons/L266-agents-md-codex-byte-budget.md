# L266 — Codex dropped the end of AGENTS.md

Date: 2026-11-24 · Area: agent-docs · Source: incident · Status: active
Keywords: agents-md, codex, project_doc_max_bytes, budget, truncation, markdown-table

## Symptom

Codex loaded only 32768 of 38870 bytes of `AGENTS.md`. It did not see the end of the Docs table, Testing policy, Definition of done, Local setup, Skills, and Open decisions.

## Cause

Codex reads at most `project_doc_max_bytes` (default 32768) of project instructions. The markdown tables in `AGENTS.md` were padded with spaces and long dash rows, which used about 8.5 KB without any text.

## Rule

Keep AGENTS.md at 32768 bytes or less; write tables without alignment padding.

## Guard

`scripts/check-workflow.ts` fails when `AGENTS.md` is larger than `AGENTS_MD_BUDGET` (test in `scripts/__tests__/check-workflow.test.ts`).

## Evidence

Codex warning in Orca worktree `cunner`, 2026-11-24; branch `docs/agents-md-budget`.
