# L519 — Keep a review checkout in the session scratchpad

Date: 2026-12-09 · Area: review · Source: incident · Status: active
Keywords: review, worktree, checkout, tmp, codex, BLOCKED, scratchpad

## Symptom

A Codex CODE review slice answered BLOCKED: its detached review checkout under `/tmp/<topic>/review/wt` disappeared during the run. Another slice reported partial coverage for the same reason.

## Cause

The checkout sat in a shared `/tmp` path that other sessions and cleanups can touch. Git pruned the worktree after the folder vanished. The cause of the removal is unknown.

## Rule

Create a review checkout in the session scratchpad, not in a shared `/tmp` path.

## Guard

Before a `codex exec` review round, create the detached worktree under the session scratchpad. Guard: none yet in a skill; this lesson.

## Evidence

`docs/reviews/2026-12-09-back-merge-forecast-fg-tmp-code-branch-r1.md` (s3 BLOCKED, s1 partial).
