# L114 — A heavy slice brief made a reviewer stop

Date: 2026-11-11 · Area: review · Source: review · Status: active
Keywords: BLOCKED, slice, reading, plan, codex, whole-branch, review, L004, L002

## Symptom

Slice s4 of the whole-branch CODE review r1 (21 frontend files, a 1574-line diff) answered BLOCKED with zero findings. The reviewer said it had not read every file of the slice.

## Cause

The diff was small; the reading list was not. The brief asked for AGENTS.md, CLAUDE.md, and the product context. It also asked for the full plan with its long ledger, every earlier review record, and all 21 files. The reviewer ran out of turns before the last files.

## Rule

Give a review slice only the plan sections it needs; split a slice whose reading list blocks the reviewer.

## Guard

`.agents/skills/lessons-learned/references/review-lessons.md`: the line that ends with `(L114)`. The 30-file cap of L002 alone did not stop this case.

## Evidence

`docs/reviews/2026-11-11-forecast-discontinue-code-branch-r1.md` (s4 BLOCKED; s4a and s4b APPROVED after the split).
