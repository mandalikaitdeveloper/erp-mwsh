# L101 — Give a code reviewer a file checklist

Date: 2026-11-11 · Area: review · Source: review · Status: active
Keywords: reviewer, BLOCKED, partial read, truncated, codex, medium, checklist, nodenext, .js import

## Symptom

Codex `gpt-6-luna` at effort `medium` answered `BLOCKED` three times with no finding. Twice it said "output truncated" and stopped after the diff. Once it said that `po-discount.fixture.ts` did not exist.

## Cause

The spec said "open every changed file" but gave no list and no order. The reviewer read the diff and stopped. For the third case, the tests import `./po-discount.fixture.js` (`nodenext`), and the reviewer looked for a `.js` file.

## Rule

Give a CODE reviewer the list of files to open; say that truncated output is no reason to stop.

## Guard

none yet (fold into `orchestrator/references/review-loop.md` and `.agents/prompt-review.md` rule 8). The specs of this plan hold the wording: `/tmp/po-discount/code-branch-r3-A.spec` is gone after a restart, so copy the text from the review records.

## Evidence

`docs/reviews/2026-11-10-po-discount-code-be-r1.md` (retry note), `-code-branch-r2.md` (slice A), `-code-branch-r3.md` (slice B). Each retry with a file list, a read order, and the `.ts` path returned a full verdict.
