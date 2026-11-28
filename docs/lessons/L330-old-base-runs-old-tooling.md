# L330 — A branch on an old base runs the old tooling

Date: 2026-11-28 · Area: tooling · Source: user correction · Status: active
Keywords: gh.ts, pr create, PR base, staging, worktree, stale, tooling

## Symptom

PR #505 (`chore/staging-absorb-revert`) opened with base `main`, not `staging`. A merge into
`main` would have put item slice 1 back on `main`. The user saw it on GitHub.

## Cause

`gh.ts pr create` ran from the worktree of `chore/staging-absorb-revert`. That branch started at
`c91971fc8`, before PR #504 changed the `gh.ts` default base from `main` to the PR base. The
worktree's copy of `gh.ts` still defaulted to `main`. The author checked the base of #504, but
not of #505.

## Rule

After a PR create, read its base; a branch on an old base runs the old repo scripts.

## Guard

Run `gh pr view <n> --json baseRefName` after every PR create, and compare it with
`bun scripts/base-branch.ts --branch <head>`. The cause ends for new branches: every branch from
`staging` at `9f22e5cf4` or later has the new `gh.ts`. The CI `positions` job also refuses a job
branch into `main` once `main` has the checker (first release PR).

## Evidence

PR #505 retargeted with `gh pr edit 505 --base staging` on 2026-11-28, before any merge.
Ledger of `docs/plans/2026-11-27-staging-branch.md` (O4 row).
