# L002 — Keep one review slice under 30 files

Date: 2026-10-20 · Area: review · Source: review · Status: active
Keywords: codex, BLOCKED, truncated, slice, review prompt

## Symptom

A Codex review of a 114-file change answered `BLOCKED: I did not open every file`. Later rounds with 46-file slices answered the same.

## Cause

The reviewer reads files through a shell whose output is cut after about 150 lines. A batch read loses content, so the reviewer cannot approve.

## Rule

Split a cross-model review into slices of at most 30 files, read in parts of 150 lines.

## Guard

`.agents/skills/lessons-learned/references/review-lessons.md` → Slices and reads; `.agents/prompt-review.md` rule 8.

## Evidence

Commit a3f5bf11 (2026-10-20) added this lesson. The source incident came from an earlier project; its records are not in this repo.
