# L006 — An approval binds to one commit

Date: 2026-10-20 · Area: review · Source: review · Status: active
Keywords: approval, commit, slice, round, re-review

## Symptom

After a fix commit, the author was unsure which earlier approvals still held.

## Cause

An approval names one commit. A later change to a file in that slice makes the approval stale.

## Rule

After a fix, review again only the slice with the changed files; record slice, round, and commit.

## Guard

`.agents/prompt-review.md` rule 4; `.agents/skills/lessons-learned/references/review-lessons.md` → Approvals bind to a commit.

## Evidence

Commit a3f5bf11 (2026-10-20) added this lesson. The source incident came from an earlier project; its records are not in this repo.
