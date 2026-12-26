# L667 — Limit the GitHub calls of a CI script to the items that can change the result

Date: 2026-12-26 · Area: tooling · Source: verify · Status: active
Keywords: check-positions, GitHub API, compare, pagination, timeout, rate limit, commits, positions, PR 1108, concurrency, parity

## Symptom

CI job `positions` of PR #1108 (more than 540 commits) stopped at its `timeout-minutes: 5` limit (CI run 51889826536). `check-positions.ts` had made about 1100 GitHub calls.

## Cause

`attributeByApi` read `/commits/{sha}/pulls` and `/commits/{sha}` for each commit, one after another. The call count grew with the size of the PR. Earlier PRs were small, so nobody saw it.

A first fix listed the commits of every merged PR. It was not the same rule (CODE review r1, CP1-F1 to F3).
A PR commit list stops at 250 commits. A release head lists the whole PR history. A commit on the default branch can map to another PR.
A list endpoint is not a faster copy of an item endpoint. Prove parity with fixtures built from the answers of the old endpoint.
`checkIntegration` raises an error only for a commit with an owned path in the PR diff, so other commits need no lookup.
Read the shared signature data with one paged compare.

## Rule

In a CI script, ask GitHub only for the items that can change the result, with a bounded pool.

## Guard

The tests in `scripts/__tests__/check-positions.test.ts` (`commitsToAttribute`, `attributeByApi`):
- `300 commits where only some touch owned paths` asserts 63 calls.
- `the lookups never run more than the pool size at once` asserts the pool of 8 and the commit order.
- `parity with the per-commit rule` holds two candidate track PRs and a commit on the default branch.
- `a skipped commit cannot change the result of checkIntegration` proves that the skip is safe.

No lint yet.

## Evidence

Commits `fix(scripts): batch the GitHub attribution calls of check-positions` and `fix(scripts): look up only owned commits in check-positions`. Fixture: 300 commits, 60 with an owned path, 20 of them with a track PR.
The old code made 580 calls: 300 lookups and 280 detail calls.
The new code makes 63 calls: 60 lookups and 3 compare pages.
A live run on 580 commits made 235 lookups and 7 other calls. It took 28 s.
