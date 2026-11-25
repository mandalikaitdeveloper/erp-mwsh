# L303 — Quote gitignored files for reviewers

Date: 2026-11-25 · Area: review · Source: review · Status: active
Keywords: review, spec, node_modules, gitignored, worktree, BLOCKED, orca, prisma client

## Symptom

DESIGN review r1 answered BLOCKED: the spec asked the reviewer to read the generated Prisma client under `node_modules/.bun/`, and that path did not exist in the review worktree.

## Cause

The orchestrator copied a path from the feature worktree. A detached review worktree from `git worktree add` has no `node_modules` and no other gitignored file.

## Rule

In a review spec, quote a gitignored file into /tmp/<topic>/; a fresh review worktree lacks it.

## Guard

None yet. Fold target: `.agents/prompt-review.md` rule 8. Round 2 passed with the excerpt in `/tmp/activity-log-bounded-count/prisma-count-args.txt`.

## Evidence

`docs/reviews/2026-11-25-activity-log-bounded-count-design-r1.md` (BLOCKED) and `-design-r2.md` (APPROVED).
