# L003 — Name only existing files in a review prompt

Date: 2026-10-20 · Area: review · Source: review · Status: active
Keywords: codex, BLOCKED, missing file, deleted, review record

## Symptom

A reviewer answered `BLOCKED` because the prompt told it to open a deleted file and a review record that was not written yet.

## Cause

The author built the file list from the diff names, deletions included, and named the next record before it existed.

## Rule

List deleted files apart from the slice files, and write the record of round N before round N+1 names it.

## Guard

`.agents/prompt-review.md` rule 8; `.agents/skills/lessons-learned/references/review-lessons.md` → The prompt names only files that exist.

## Evidence

Commit a3f5bf11 (2026-10-20) added this lesson. The source incident came from an earlier project; its records are not in this repo.
