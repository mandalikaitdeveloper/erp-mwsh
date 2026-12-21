# L577 — Start a merge commit subject with Merge, not merge:

Date: 2026-12-19 · Area: process · Source: verify · Status: active
Keywords: merge, commit

## Symptom

At `branch-finish`, `bun scripts/check-commit-msg.ts --range origin/main..b5f8fb2f1` exited 1. It listed 14 merge commits of the orchestrator, for example `not Conventional Commits: "merge: CODE branch review r1 fixes of the be part"`.

## Cause

The orchestrator wrote its own merge messages with a lowercase `merge:` type. `checkSubject` skips only subjects that match `^(Merge|Revert|fixup!|squash!)\b`, and `merge` is no Conventional Commits type. `orchestrator` O7 says to keep git's default message. The check ran only at the end, after 14 merges.

## Rule

Start every merge commit subject with Merge; check-commit-msg rejects a merge: prefix.

## Guard

`check-commit-msg` at `branch-finish` §1 (local only; CI does not run it). No earlier guard yet. Candidate for the fold: an `orchestrator` O7 line to run `check-commit-msg --range HEAD~1..HEAD` after each merge.

## Evidence

`/tmp/qc-supplier-batch/final/commitmsg.txt` (14 subjects, from `e5cc373de` to `b5f8fb2f1`). The remote PR head `4890fa714` has 0 errors.
