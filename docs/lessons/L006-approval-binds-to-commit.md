# L006 — An approval binds to one commit

Date: 2026-10-20 · Area: review · Source: review · Status: active
Keywords: approval, commit, slice, round, re-review

## Symptom

After a fix commit, the author was unsure which earlier approvals still held.

## Cause

An approval names one commit. A later change to a file in that slice makes the approval stale.

## Rule

After a fix, review the slice that holds the changed files again; keep the other approvals and write the slice, round, and commit table.

## Guard

`.agents/prompt-review.md` rule 4; `lessons-learned/references/review-lessons.md` → Approvals bind to a commit.

## Evidence

Ported from RUST-TURBO L007 (2026-10-20).
