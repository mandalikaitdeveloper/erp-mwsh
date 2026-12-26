# Plan: check-positions batch API

Date: 2026-12-26 · Branch: `chore/check-positions-batch-api` (flow §2.0) · Tier: Fast · Job: chore
Modules: `-`

## Brief

- Goal: the CI job `positions` times out on a PR with many commits. PR #1108 has more than 540 commits, and `attributeByApi` makes two GitHub API calls per commit.
- Expected result: the attribution of a large PR takes a fixed small number of paged calls and finishes well inside the 5-minute job limit and the GITHUB_TOKEN rate limit, with the same attribution result.
- Non-goals: no change to the ownership rules, to `checkIntegration`, to `resolvePusher`, or to the workflow file.

## Design

`scripts/check-positions.ts:222-239` calls `/commits/{sha}/pulls` and then `/commits/{sha}` for each commit, one after another. About 1100 calls ran for PR #1108, and the job hit `timeout-minutes: 5` (CI run 51889826536). The job runs the script from the base SHA (`.github/workflows/sop-gate.yml:108`), so the fix must reach `staging` first.

Replace the per-commit calls with list calls and keep the rules of the doc comment:
1. Track PRs: list the PRs into `headRef` once (`/pulls?state=closed&base=<headRef>`, paged). For each merged one, list its commits (`/pulls/{n}/commits`, paged). The earliest merged track PR that holds a commit gives its author login ("track PR").
2. Signed commits: read the commit details of the range once through the paged compare endpoint (`/compare/{base}...{head}`), which returns the author login, the committer login, and `commit.verification.verified` per commit. Keep the rule: verified, author equals committer, not `web-flow`.
3. Fail closed as now: a commit of the range that no list returns, a page limit, or an API error ends the check with an error.

The function needs the base and head SHAs: pass them from the caller. Keep the `Get` injection so the tests use fakes.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | ARC | script | `scripts/check-positions.ts`, `scripts/__tests__/check-positions.test.ts` | `backend-testing` | `bun test scripts/__tests__/check-positions.test.ts` (the new call-count and parity tests fail first); `bun run test:scripts`; `bun run check:workflow` | – |
| T2 | be | ARC | review | – | none (CODE review by codex:gpt-6.2-sol high) | review record `docs/reviews/2026-12-26-check-positions-batch-api-code-r1.md` APPROVED | T1 |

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

## Record

QA report: n/a — a CI script change with no endpoint, screen, or form

Lessons: PENDING
