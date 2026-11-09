# L095 — A PR with a merge conflict gets no CI run

Date: 2026-11-09 · Area: tooling · Source: execution · Status: active
Keywords: CI, check runs, pull_request, merge conflict, sop-gate, PR, billing

## Symptom

PR #219 (`docs/lessons-fold-2026-11-06`) showed `no check runs` for three days. The orchestrator guessed a
GitHub Actions billing block. The user then saw a merge conflict in `docs/lessons/README.md`.

## Cause

`main` gained L091 after the PR branched. The PR could not merge, and GitHub does not run `pull_request`
workflows for a PR with a merge conflict. After the conflict was resolved and pushed, all five SOP Gate jobs ran.

## Rule

When a PR shows no check runs, check it for a merge conflict first; GitHub skips pull_request workflows then.

## Guard

`.agents/skills/branch-finish/SKILL.md` §5: the `no check runs` line now says to check the PR for a merge
conflict first (L095).

## Evidence

PR #219: head `bcbef1d5` had no check runs; merge commit `ce7285e3` got five green jobs; merged as `4499c3d5`.
