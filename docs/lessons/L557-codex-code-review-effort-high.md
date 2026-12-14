# L557 — Codex CODE review slices at medium effort stop unread

Date: 2026-12-14 · Area: process · Source: review · Status: active
Keywords: codex, review, effort, medium, high, slice, blocked

## Symptom

In the S4-1 fe CODE review round 1, 8 of 13 Codex slices at gpt-6-luna medium ended BLOCKED, failed, or without a verdict. They said the rules and docs were not readable, or the diff was truncated.

## Cause

At medium effort the reviewer read only the diff and stopped when the spec asked for the rules, the plan, and the tests. It took 'read-only' as 'git diff only'.

## Rule

Run Codex CODE review slices at high effort, and tell the reviewer that reading any repo file is allowed.

## Guard

The review specs of S4-1 now say that reading any repo file is allowed and that the reviewer must read its files in full before the verdict; every later round ran at high effort and finished. None yet in a skill: the orchestrator review-loop reference still lists medium for CODE.

## Evidence

`docs/reviews/2026-12-11-item-s4-1-po-fe-code-r1.md` (8 slices rerun at high); plan ledger row `fe CODE review r1–r3`.
