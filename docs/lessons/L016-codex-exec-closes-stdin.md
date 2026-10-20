# L016 — Close stdin when you run codex exec

Date: 2026-10-20 · Area: tooling · Source: execution · Status: active
Keywords: codex, stdin, hang, background, review

## Symptom

A background `codex exec` review printed `Reading additional input from stdin...` and stayed idle until the command timed out.

## Cause

The prompt was a command argument and stdin stayed open, so Codex waited for more prompt text. The repo transport row already reads the prompt from a file.

## Rule

Give `codex exec` its prompt from a file on stdin, as the transports reviewer row shows; never leave stdin open.

## Guard

`.agents/skills/orchestrator/references/transports.md` §2 reviewer row (`- < "$SPEC"`); `.agents/skills/lessons-learned/references/review-lessons.md` → The reviewer process ends.

## Evidence

Schema-design sync review on `docs/rust-turbo-flow`, 2026-10-20 (commit 0cb2d643 verification).
