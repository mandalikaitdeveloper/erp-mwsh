# L658 — Batch GitHub calls by PR, not by commit

Date: 2026-12-26 · Area: tooling · Source: verify · Status: active
Keywords: check-positions, GitHub API, compare, pagination, timeout, rate limit, commits, positions, PR 1108

## Symptom

CI job `positions` of PR #1108 (more than 540 commits) stopped at its `timeout-minutes: 5` limit (CI run 51889826536). `check-positions.ts` had made about 1100 GitHub calls.

## Cause

`attributeByApi` read `/commits/{sha}/pulls` and `/commits/{sha}` for each commit, one after another. The call count grew with the size of the PR. Earlier PRs were small, so nobody saw it.

## Rule

In a CI script, read GitHub data with paged list or compare calls, not one call per commit.

## Guard

The test `300 commits take a fixed number of paged calls` in `scripts/__tests__/check-positions.test.ts` asserts 5 calls for 300 commits. No lint yet.

## Evidence

Commit `fix(scripts): batch the GitHub attribution calls of check-positions`; old code made 600 calls for 300 commits; `bun run test:scripts` 356 pass.
