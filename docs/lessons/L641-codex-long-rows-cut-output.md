# L641 — Codex review answers BLOCKED when long table rows cut its tool output

Date: 2026-12-22 · Area: review · Source: review · Status: active
Keywords: codex, luna, blocked, diff, fold, table

## Symptom

Codex `gpt-6-luna` answered BLOCKED in several whole-branch review slices (S3, S3a, S3b). It said it could not read the diff in full.

## Cause

Module docs hold Markdown table rows of thousands of characters. One row filled the tool output limit, so the reviewer saw a cut diff and stopped.

## Rule

Split a review diff per file and wrap it at 180 columns before a codex luna review.

## Guard

None yet. The review specs of this branch pre-split the diff per file and wrap it with `fold -w 180`. A line in `references/review-lessons.md` is a follow-up for the next lessons fold. A spec with a wrapped copy also says that the copy replaces only that file. The reviewer still reads the repository files. It names the absolute path of gitignored evidence, because a review worktree does not hold it.

## Evidence

Review record `docs/reviews/2026-12-22-item-s12d-followups-code-branch.md` rounds 1–3; slices rerun with pre-split diffs under `/tmp/item-s12d-followups/review/branch/`. Second case: the QA final review slices on `144eda3dc` answered REVISE and BLOCKED. They read "not the raw file" as a ban on repository reads, and they did not find the screenshots. The rerun on `5ce4f4612` used the guard text.
