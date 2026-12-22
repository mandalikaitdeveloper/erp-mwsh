# Plan: run every CI job on GitHub-hosted runners, in parallel shards

Date: 2026-12-23 · Branch: `chore/ci-github-hosted-parallel` (flow §2.0) · Tier: Fast · Job: chore
Modules: `-` (CI workflow)

## Brief

- Goal: On `staging`, every SOP Gate job except `sop-gate` falls back to the one self-hosted runner `erp-ci-1`, so a full run queues the jobs one after another (about 98 minutes).
- Expected result: every job runs on `ubuntu-24.04`. The independent jobs run at the same time. `backend-integration`, `frontend-ui`, and `sop-gate` split into parallel matrix legs. `ci-ok` still decides the merge.
- Non-goals: no change to test code, test commands, or the path filter; no Bun timings file; no change to `main` (the release PR carries it). The user decommissions `erp-ci-1`.

## Design

- Facts: staging run 51111785052 took `backend-integration` 62 min and `frontend-ui` 31 min on `erp-ci-1`. On `ubuntu-24.04`, `main` ran `backend-integration` in 12 min (run 51107280995) and `frontend-ui` in 14 min (run 51098838023).
- N1 runner: every `runs-on` is `ubuntu-24.04`, as on `main` (user, 2026-12-23). The `CI_RUNS_ON` and `CI_RUNS_ON_SOP_GATE` switches go away.
- N2 `backend-integration`: matrix `shard: [1, 2, 3]`, `fail-fast: false`. Each leg has its own Postgres and Redis services and runs `bun run test:serial --shard=<n>/3` (Bun 1.4.5 `--shard`).
- N3 `frontend-ui`: matrix `shard: [1, 2]`, `fail-fast: false`; `bun run test:ui --shard=<n>/2` (Vitest `--shard`).
- N4 `sop-gate`: matrix `package: [@erp/api, @erp/web, @erp/shared]`, `fail-fast: false`; `bunx turbo run gate --filter=<package>` with the 6 GB heap. Each leg has its own 7 GB runner, so no `--concurrency=1`. Parity and the canonical greps run once, in the `@erp/shared` leg.
- N5 `ci-ok`: unchanged. A matrix job reports one `needs.<job>.result`: `success` only when every leg passed.
- Timeouts drop to the hosted values of `main` where the job is not sharded; a shard leg keeps a margin.
- Cost (user accepted, 2026-12-23): about 55–60 billed minutes for a full run, about 8–10 minutes wall time [Guessing until the first run].
- Docs: `docs/testing/ci.md` (runner, job table, shards, cost note). `scripts/__tests__/check-bun-version.test.ts` keeps 8 Bun setups (one per job definition).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | ci | ARC | workflow | `.github/workflows/sop-gate.yml` | `backend-verify` | `bun run check:workflow`, `bun run test:scripts`, `bun run typecheck:scripts` exit 0; YAML parses (`bun -e` with `Bun.YAML.parse`); `git grep -n -e erp-ci -e CI_RUNS_ON -e self-hosted .github` empty | – |
| T2 | docs | ARC | docs | `docs/testing/ci.md` | `module-documentation` | every job, shard, and runner line of `ci.md` matches `sop-gate.yml`; `git diff --check` | T1 |
| T3 | ci | QA | review, CI run | this plan, `docs/reviews/2026-12-23-ci-github-hosted-parallel-design-r<n>.md` | `branch-finish` | Codex DESIGN review APPROVED; on the PR, every leg runs on a GitHub-hosted runner, the legs start together, and `ci-ok` is green | T2 |

## Execution Context

- Plan approved: user, 2026-12-23 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline, in an Orca worker session of the Main executor (orca `worker-start`, L277)
- Main executor: claude:claude-sonnet-5-5 (user, Plan stop)
- Code reviewer: codex:gpt-6-luna high (DESIGN stage, workflow docs; user, 2026-12-23), parallel slices
- Review cap: 2
- Finish: push + PR + CI check (user, Plan stop)
- Team mode: team
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=n/a; FE=n/a; QA=Mikael Aditya N

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| impl | T1 | claude:sonnet-5-5 | 9380ca071e → aacc522b1e | `bun run check:workflow`; `bun run test:scripts`; `bun run typecheck:scripts`; YAML parse with `Bun.YAML.parse`; `git grep -n -e erp-ci -e CI_RUNS_ON -e self-hosted .github` | 0 | workflow-check 0 error; 348 pass, 0 fail; YAML: all 9 jobs `ubuntu-24.04`, matrices api `[1,2,3]`, web `[1,2]`, gate 3 packages; grep empty; actionlint not installed |
| impl | T2 | claude:sonnet-5-5 | aacc522b1e → 9541eed9fb | `git diff --check`; manual compare of `ci.md` with `sop-gate.yml` | 0 | runner, shards, timeouts, and cost note match the workflow |
| self-review ARC | T1–T2 | claude:sonnet-5-5 | 9541eed9fb | scope: only `sop-gate.yml` and `ci.md`; no test code, test command, or path filter change; actions keep full SHA pins; 8 `setup-bun` uses kept | 0 | pass |
| fix | C2-F1 | claude:claude-opus-5-5 | `8d7bc7acb2` → `c4c6b6b6db` | `bun run check:workflow`; `bun run test:scripts`; YAML parse of the `sop-gate` steps | 0 | 0 error; 348 pass, 0 fail; Prisma generate `if: matrix.package != '@erp/shared'`; ci.md Rules line: GitHub-hosted only (user, 2026-12-23) |
| review | DESIGN r1 | codex:gpt-6-luna high (2 Orca slices) | `8d7bc7acb2` | `.agents/prompt-review.md` stage DESIGN | 0 | APPROVED; C2-F1 low, accepted for the shared leg, rejected for `test:setup` (fresh runner per shard); `docs/reviews/2026-12-23-ci-github-hosted-parallel-design-r1.md` |
| review | DESIGN r2 | codex:gpt-6-luna high (2 Orca slices) | `c4c6b6b6db` | delta review | 0 | APPROVED; `docs/reviews/2026-12-23-ci-github-hosted-parallel-design-r2.md` |
| finish | T3 | claude:claude-opus-5-5 | `c4c6b6b6db` | `check:bun`; `check-protected-branch --base staging`; `check:positions`; `check-commit-msg`; `check:plan-gate`; `check:golden`; `check:security`; `lessons.ts check`; `typecheck:scripts` | 0 | all exit 0; security PASS (3 files, 0 scope); lessons ok (647) |
| self-review QA | T3 | claude:claude-opus-5-5 | `c4c6b6b6db` | review of the workflow diff against `origin/main` | 0 | every job `ubuntu-24.04`; shards reach the runners (`bun run` appends the flag, probe in /tmp); `ci-ok` logic unchanged |

## Record

Verify: the finish ledger row; the PR run is the black box evidence (T3).

QA report: n/a — CI-only change; the first PR run is the black box evidence (T3).

Lessons: none new — no mistake, blocked command, or accepted medium finding
