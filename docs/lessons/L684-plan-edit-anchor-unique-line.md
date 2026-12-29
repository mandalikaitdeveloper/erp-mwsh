# L684 — Anchor plan edits on unique lines

Date: 2026-12-29 · Area: process · Source: execution · Status: active
Keywords: plan, truncation, anchor, heading, edit, line count, 240da5ad04

## Symptom

Commit `240da5ad04` ("record the GitHub milestone and issues") changed the plan file with 7 insertions and 455 deletions.
The plan lost most of its text. Commit `e58ca4c079` restored it.

## Cause

An anchored edit used a "\n## X\n" heading as its anchor. The match cut the plan at that heading and dropped the rest.
The assumption was that the heading was unique and that the edit only inserted text.

## Rule

Anchor a plan edit on a unique line, never on a heading, and compare the line count after.

## Guard

Skill step (follow-up): after every edit of a plan file, run `git diff --stat` and `wc -l`. The deleted line count
must match the intent. A large deletion stops the commit.

## Evidence

`240da5ad04` (truncation), `e58ca4c079` (restore), plan T81 carried record 8a.
