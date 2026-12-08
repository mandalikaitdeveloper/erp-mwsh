# L513 — Split a large review diff into chunk files

Date: 2026-12-08 · Area: review · Source: review · Status: active
Keywords: codex, cli, truncated, blocked, diff, chunk, review

## Symptom

Codex reviewers answered BLOCKED or stopped early in S8 because their reads were cut off. It happened on Orca and on `codex exec -s read-only`, with diff files of about 1,000 to 7,500 lines.

## Cause

The reviewer printed a whole diff file in one command, although the spec said to read 150 lines at a time (L002). The output limit then dropped most of the file.

## Rule

Split a review diff over 900 lines into chunk files of at most 140 lines and list them.

## Guard

The orchestrator splits each slice diff with `split -l 140` and lists the chunk files in the spec, with a rule to read one chunk per command. Guard: none yet in a skill; this lesson.

## Evidence

`docs/reviews/2026-12-08-item-s8-forecast-fg-code-fe-r1.md`, `-code-be-r1.md` (slice c BLOCKED), `-code-branch-r1.md` (first attempt BLOCKED, chunked rerun APPROVED).
