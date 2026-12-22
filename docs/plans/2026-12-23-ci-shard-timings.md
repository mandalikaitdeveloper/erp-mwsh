# Plan: balance the backend-integration shards by test time

Date: 2026-12-23 · Branch: `chore/ci-shard-timings` (flow §2.0) · Tier: Fast · Job: chore
Modules: `-` (CI workflow)

## Brief

- Goal: `bun test --shard` splits the files by count. In run 51142567783 the three `backend-integration` shards ran 973 s, 658 s, and 756 s of tests, so shard 1 sets the run time (17.5 minutes).
- Expected result: the shards split by measured file time. Each shard runs about one third of the test time, and the full run gets shorter. Billed minutes do not grow.
- Non-goals: no change to the test code, `test:serial`, the shard count, or `frontend-ui` (its two shards took 9 and 11 minutes; Vitest has no time-based shard). The timings file is not refreshed by CI.

## Design

- Bun 1.4.5: `--timings=<file>` balances `--shard` by total time; `--update-timings` writes the measured per-file durations (probe in `/tmp/ci-shard-timings/probe`). A file missing from the timings file still runs (probe: 4 of 4 files).
- N1: commit `apps/api/test-timings.json`. Generate it with one local serial run of the full suite on a `_test` database of this worktree.
- N2: add the script `test:timings` to `apps/api/package.json`: the `test:serial` command plus `--timings=test-timings.json --update-timings`. It is the refresh command.
- N3: the CI step becomes `bun run test:serial --shard=<n>/3 --timings=test-timings.json`.
- N4: `docs/testing/ci.md` names the file, the refresh command, and when to refresh: when the slowest shard takes over 20% more than the fastest.
- Expected gain [Guessing]: 2387 s of test time / 3 ≈ 800 s per shard, so the run drops from about 17.5 to about 14.5 minutes. Local times differ from CI times; only the ratios between files matter.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| build | T1 | claude:claude-sonnet-5-5 | 42cb84faf2 → 3cde7e4aa3 | `bun run --cwd apps/api test:timings` | 0 | Ran 13025 tests across 829 files; 2 fail in `issuance-report.test.ts` (S18, S06) under full-run load; file alone: 20 pass, 0 fail; its entry comes from that clean run; 829 keys |
| build | T2 | claude:claude-sonnet-5-5 | 3cde7e4aa3 → 8c0d8f77cf | `bun run check:workflow`; `bun run test:scripts`; `bun run typecheck:scripts`; `bun run --cwd apps/api check:conventions`; `git diff --check` | 0 | all five exit 0 |
| self-review ARC | T1–T2 | claude:claude-sonnet-5-5 | – | diff review of the two commits | 0 | only the allowed files changed; no test skipped or weakened |
| T1 | ci | ARC | test tooling | `apps/api/test-timings.json`, `apps/api/package.json` | `backend-testing` | `bun run --cwd apps/api test:timings` exit 0 on a `_test` database of this worktree (0 fail); the file has one key per non-migration test file (count equals the files of `test:serial`) | – |
| T2 | ci | ARC | workflow, docs | `.github/workflows/sop-gate.yml`, `docs/testing/ci.md` | `backend-verify` | `bun run check:workflow`, `bun run test:scripts`, `bun run typecheck:scripts`, `bun run --cwd apps/api check:conventions` exit 0 | T1 |
| T3 | ci | QA | review, CI run | this plan, `docs/reviews/2026-12-23-ci-shard-timings-design-r<n>.md` | `branch-finish` | Codex DESIGN review APPROVED; on the PR run the three shards sum to the full suite count, and the slowest shard is within 20% of the fastest | T2 |

## Execution Context

- Plan approved: user, 2026-12-23 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline, in an Orca worker session of the Main executor (orca `worker-start`, L277)
- Main executor: claude:claude-sonnet-5-5 (user, Plan stop)
- Code reviewer: codex:gpt-6-luna high (DESIGN stage, workflow docs; user, Plan stop), parallel slices
- Review cap: 2
- Finish: push + PR + CI check (user, Plan stop)
- Team mode: team
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=n/a; FE=n/a; QA=Mikael Aditya N

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

QA report: n/a — CI-only change; the PR run is the black box evidence (T3).

Lessons: PENDING
