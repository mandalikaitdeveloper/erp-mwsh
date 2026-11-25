# L301 — Review SHA from rev-parse

Date: 2026-11-25 · Area: review · Source: execution · Status: active
Keywords: review, sha, spec, rev-parse, orca, worker-start, BLOCKED

## Symptom

The PLAN r3 spec named `ee4ac70dd`, a SHA typed from memory. `git diff 07d04066a..ee4ac70dd` failed with "unknown revision", and the reviewer started on the old SHA (`ctx_916576ef468d`).

## Cause

The orchestrator wrote the next commit SHA by hand before the commit existed. The shell script did not stop on the failed `git diff`, so the launch went ahead.

## Rule

Fill the reviewed SHA of a review spec from git rev-parse in the same command; never type it.

## Guard

None yet. Fold target: `.agents/skills/orchestrator/references/review-loop.md` step 1 (Bind). This run used `SHA=$(git rev-parse --short HEAD)` and a check that the review worktree prints the same SHA before `worker-start`.

## Evidence

Plan ledger of `docs/plans/2026-11-25-activity-log-bounded-count.md`: row `review-PLAN r3` with `ctx_916576ef468d` (stopped before a verdict) and the relaunch `ctx_5390ab7f90e5`.
