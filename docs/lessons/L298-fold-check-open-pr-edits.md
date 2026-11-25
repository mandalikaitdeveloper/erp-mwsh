# L298 — A fold deleted a lesson that open PRs still edit

Date: 2026-11-25 · Area: process · Source: user · Status: active
Keywords: fold, open-pr, keep, fetch, prune, modify-delete, conflict, lessons

## Symptom

After PR #465 (fold of L198–L297) opened, the user saw merge conflicts. `git merge-tree` showed a modify/delete conflict on `L289` with open PRs #462 and #463. Both PRs had added evidence to `L289`, which the fold deleted.

## Cause

The fold ran `git fetch origin main` only, so `git branch -r` was stale and missed #462. The Keep check asked whether the lesson's source branch was open. It never checked whether another open PR edits the lesson file.

## Rule

Before a fold, fetch every remote branch; keep each lesson that an open PR edits.

## Guard

`lessons-learned` → Fold step 2, the Keep rule (L298): run `git fetch origin --prune` and list the lesson files each open PR changes. `L289` stays active in #465.

## Evidence

User message 2026-11-25: "sepertinya terkena conflict". `git merge-tree --write-tree --name-only HEAD origin/feature/mutation-outcome-states` and `… origin/feature/large-data-benchmark` both listed `docs/lessons/L289-orca-new-child-base-main.md` and `docs/lessons/README.md`. Plan `docs/plans/2026-11-25-lessons-fold.md` ledger row `fix` user.
