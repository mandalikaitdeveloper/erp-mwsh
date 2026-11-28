# L329 — Unfinished work goes to staging, not main

Date: 2026-11-28 · Area: process · Source: user correction · Status: active
Keywords: staging, main, release, PR base, revert, merge -s ours, hotfix, back-merge

## Symptom

PR #494 (item slice 1, 3 migrations) merged into `main` on 2026-11-27 before it was ready for
production. The user said: "items scopes ini yang harusnya belum masuk main malah masuk main".

## Cause

The branch model was trunk-based, `main` only. Every job PR targeted `main`, and `gh.ts pr create`
defaulted to base `main`. No step kept merged but untested work away from production.

## Rule

Job PRs target staging; only the staging release PR and hotfix/* target main.

## Guard

`docs/ai-development-flow.md` §2.0.1 (branch model). `scripts/base-branch.ts` gives the PR base.
`scripts/check-protected-branch.ts --branch <name> --base <pr-base>` refuses a wrong base, in
`branch-finish` §1 and in the CI `positions` job. `gh.ts pr create` defaults to the PR base.
`POLICY.md` → Manual merge rule item 1 checks the base. PR #499 reverts #494 on `main`; a
`merge -s ours` PR keeps item slice 1 on `staging`.

## Evidence

`docs/plans/2026-11-27-staging-branch.md` (ledger), PR #499, `origin/staging` at `c91971fc8`.
