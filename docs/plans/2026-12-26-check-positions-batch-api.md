# Plan: check-positions batch API

Date: 2026-12-26 · Branch: `chore/check-positions-batch-api` (flow §2.0) · Tier: Fast · Job: chore
Modules: `-`

## Brief

- Goal: the CI job `positions` times out on a PR with many commits. PR #1108 has more than 540 commits, and `attributeByApi` makes two GitHub API calls per commit.
- Expected result: the attribution of a large PR makes one paged lookup per owned commit (a commit with a path of the diff that has an owner other than "all") plus the pages of one compare. It finishes well inside the 5-minute job limit and the GITHUB_TOKEN rate limit, with the same attribution result.
- Non-goals: no change to the ownership rules, to `checkIntegration`, to `resolvePusher`, or to the workflow file.

## Design

`scripts/check-positions.ts` called `/commits/{sha}/pulls` and then `/commits/{sha}` for each commit, one after another. About 1100 calls ran for PR #1108, and the job hit `timeout-minutes: 5` (CI run 51889826536). The job runs the script from the base SHA (`.github/workflows/sop-gate.yml:108`), so the fix must reach `staging` first.

Round 1 listed the closed PRs into `headRef` and the commits of each merged PR. CODE review r1 rejected it: a PR commit list stops at 250 commits (CP1-F1), a release head lists the whole PR history (CP1-F2), and a commit on the default branch can map to another PR (CP1-F3). Round 2 keeps the rule of the old endpoint and cuts the call count in two other ways:
1. Track PR: keep `/commits/{sha}/pulls` per commit with the same filter and order as before (merged_at string, user.login string, `base.ref === headRef`, earliest `merged_at` wins).
2. Skip what cannot matter: call it only for a commit with a path that is in the PR diff, is not `docs/team.md`, and has an owner other than "all" (`commitsToAttribute`). A merge commit counts only its resolution paths. Other commits cannot produce an error in `checkIntegration`.
3. Run the lookups with a pool of 8. The result keeps the commit order. A failure starts no new lookup.
4. Signed commits: read the signature data once through the paged compare `/compare/{base}...{head}`. Use it only for a commit without a track PR. A looked-up commit that the compare list lacks fails closed.
5. Fail closed as before: an API error, a page limit, or a missing commit ends the check with an error.

The caller passes the base and head SHAs. Keep the `Get` injection so the tests use fakes.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | ARC | script | `scripts/check-positions.ts`, `scripts/__tests__/check-positions.test.ts` | `backend-testing` | `bun test scripts/__tests__/check-positions.test.ts` (the new call-count and parity tests fail first); `bun run test:scripts`; `bun run check:workflow` | – |
| T2 | be | ARC | review | – | none (CODE review by codex:gpt-6.2-sol high) | the approving round record in `docs/reviews/` (`2026-12-26-check-positions-batch-api-code-r<N>.md`, verdict APPROVED) | T1 |

## Execution Context

- Plan approved: user, 2026-12-26 (AskUserQuestion choice "PR chore ke staging": paged compare plus the merged PR list, test-first, Codex review, PR to staging)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:sonnet-5-5 (Orca worker; the user's standing choice "Sonnet for workers")
- Code reviewer: codex:gpt-6.2-sol high (CLI, `CODEX_HOME=~/.codex`)
- Review cap: 2
- Finish: push + draft PR + CI check (the user asked for a PR to staging)
- Team mode: team (one holder for every position)
- Positions: SA=n/a; ARC=Mikael; BE=n/a; FE=n/a; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| task | T1 round 1 | claude:sonnet-5-5 | 6109722e5b → 0d27c58a8e (+ lesson f5b763bcc4) | `bun test scripts/__tests__/check-positions.test.ts`; `bun run test:scripts`; `bun run check:workflow`; `bun x tsc --noEmit -p scripts` | 0 | List-per-PR design. Red first (14 fail on the old code), then 70 pass in the file and 356 in `test:scripts`. The review r1 rejected the design (CP1-F1 to F3) |
| task | T1 round 2 | claude:sonnet-5-5 | bbf627acbc → 8f9ceb0ebc (+ lesson f71d87f512) | `bun test scripts/__tests__/check-positions.test.ts`; `bun run test:scripts`; `bun run check:workflow`; `lessons.ts check`; `bun x tsc --noEmit -p scripts` | 0 | Red first: 12 tests failed on the round 1 code. Green: 75 pass in the file, 361 in `test:scripts`. Call count for the fixture of 300 commits (60 owned, 20 with a track PR): 580 old, 63 new. Live run on 580 commits: 235 lookups, 7 other calls, 28 s, 0 error. Lesson L667 rewritten; `lessons.ts check` ok |
| task | T1 round 3 | claude:sonnet-5-5 | 0dca2a21ae → 860505e0f1 | `bun test scripts/__tests__/check-positions.test.ts`; `bun run test:scripts`; `bun run check:workflow`; `bun x tsc --noEmit -p scripts`; live check of PR #1108 | 0 | CP2-F1: `{commits}` unwrap only for compare; a lookup answer that is not an array fails (`no list`); a compare entry of a looked-up commit needs boolean `verified` and object-or-null author and committer. Red first: 3 tests failed on the round 2 code. Green: 80 pass in the file, 366 in `test:scripts`. Live run on 580 commits, 620 files: 27 s, 0 error. CP2-F2: plan wording fixed |
| task | T1 round 4 | claude:sonnet-5-5 | 4fac171041 → b39c12aa3d | `bun test scripts/__tests__/check-positions.test.ts`; `bun run test:scripts`; `bun run check:workflow`; `bun x tsc --noEmit -p scripts`; live check of PR #1108 | 0 | CP3-F1: `author` and `committer` of a compare entry must be null or an object with a non-empty string `login`; `{}`, an empty or non-string login, an array, and a scalar fail closed. CP3-F2: `githubGet` checks the shape per endpoint kind in `toListAnswer`: compare is an object with a `commits` array; every other list, including the `/activity` list of `resolvePusher` (its array shape is now checked too), must be an array; any other body throws `unexpected answer shape`. Red first: 6 tests failed on the round 3 code. Green: 84 pass in the file, 370 in `test:scripts`. Live run on 580 commits, 620 files: 27 s, 0 error |
| self-review ARC | T1 | claude:sonnet-5-5 | 6109722e5b → f71d87f512 | read the diff against the Design: the filter and the order of the old endpoint; `commitsToAttribute` against the `checkIntegration` filter; pool limit and order; fail closed on a missing compare entry; `bun run check:workflow`; `bun x tsc --noEmit -p scripts` | 0 | The skip is safe: `checkIntegration` raises an error only for a commit with an owned path of the diff (test `a skipped commit cannot change the result`). Parity fixtures cover two candidate track PRs and a commit on the default branch. CP1-F4 (count) and CP1-F5 (ledger) fixed |
| review-CODE | T2 r1 | codex:gpt-6.2-sol high (CLI) | `ab9270f9ea` | `codex exec -s read-only` | 0 | REVISE (1 high, 2 medium, 2 low): the list-per-PR design is not equal to the old rule; new design; record `docs/reviews/2026-12-26-check-positions-batch-api-code-r1.md` |
| review-CODE | T2 r2 | codex:gpt-6.2-sol high (CLI) | `9ec3696a1f` | `codex exec -s read-only` | 0 | REVISE (1 medium, 1 low): malformed answers could fall back; record `-code-r2.md` |
| review-CODE | T2 r3 | codex:gpt-6.2-sol high (CLI) | `4fac171041` | `codex exec -s read-only` | 0 | REVISE (2 medium): two more malformed shapes (also accepted by the old code); record `-code-r3.md` |
| review-CODE | T2 r4 | codex:gpt-6.2-sol high (CLI) | `fcdf2e9d99` | `codex exec -s read-only` | 0 | **APPROVED** after the disposition: CP4-F1 medium → low (needs a repository named `compare`; the job runs only for erp-mwsh and fails closed); record `-code-r4.md` |
| live | T1 | claude:opus-5-5 (orchestrator) and the worker | `fcdf2e9d99` | `check-positions.ts` with GITHUB_TOKEN on PR #1108 (base `09618ab147`, head `d88c9ce2ff`) | 0 | 580 commits, 620 files, 27 s, 0 errors (the old script timed out at 5 minutes in CI run 51889826536) |
| review-CODE | merge delta | codex:gpt-6.2-sol high (CLI) | `722e87623c` | `codex exec -s read-only` on `git show --remerge-diff 722e87623c` | 0 | **APPROVED**; MD-F1 low (wording of the lesson id map) fixed with the reviewer text; record `-code-merge-delta.md` |

## Record

QA report: n/a — a CI script change with no endpoint, screen, or form

Lessons: L668 (limit the GitHub calls of check-positions to the owned commits)

Lesson id map: staging kept L667 for the lesson about restoring fakes. The merge changed the `check-positions` lesson id from L667 to L668. The existing review records and ledger rows keep the original id.
