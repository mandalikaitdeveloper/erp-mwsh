# L004 — BLOCKED is not an approval

Date: 2026-10-20 · Area: review · Source: review · Status: active
Keywords: BLOCKED, approval, review, zero findings

## Symptom

A round answered `BLOCKED` with zero findings, and the author almost counted it as a clean round.

## Cause

Zero findings looked like approval. `BLOCKED` means the reviewer could not read the target.

## Rule

Treat BLOCKED with zero findings as unread, fix the author-side cause, and run the slice again.

## Guard

`.agents/prompt-review.md` rule 8; `.agents/skills/lessons-learned/references/review-lessons.md` → A BLOCKED reply is not an approval.

## Evidence

Commit a3f5bf11 (2026-10-20) added this lesson. The source incident came from an earlier project; its records are not in this repo.
