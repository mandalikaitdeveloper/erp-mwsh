# L409 — An orchestrator merge keeps the git default message

Date: 2026-12-02 · Area: process · Source: execution · Status: active
Keywords: merge, commit-msg, conventional-commits, orchestrator, track-merge, check-commit-msg, branch-finish

## Symptom

`branch-finish` §1 ran `bun scripts/check-commit-msg.ts --range origin/staging..HEAD` on S7b. It found six merge commits with the subject `merge(warehouse): …`. `merge` is not a Conventional Commits type, and the script skips only subjects that start with `Merge`.

## Cause

The orchestrator wrote its own merge message file for each track merge and each fix merge, with a lowercase `merge(<scope>)` type. The rule (orchestrator O7, `branch-finish` §1) asks for the git default `Merge …` subject. The check ran only at the finish, after reviews had approved those SHAs, so a rewrite would break the cited SHAs.

## Rule

Run every track or fix merge with the git default `Merge …` subject; never write a `merge(<scope>)` type.

## Guard

none yet. The follow-up is one line in the merge step O7 of `.agents/skills/orchestrator/SKILL.md`. It names the git default subject and a `check-commit-msg` run after each merge. S7b keeps the six commits: the reviews and the QA report cite their SHAs, and CI does not run this check.

## Evidence

`docs/plans/2026-12-02-item-stock-fg-reject.md`, ledger rows `hand-off BE`, `hand-off FE`, `fix branch r1`, `review-CODE branch` r2, `QA white box`. Commits `384b1be9d`, `9f9184263`, `da1809edf`, `ef92c1e73`, `b6ce2b316`, `f78920eaf`.
