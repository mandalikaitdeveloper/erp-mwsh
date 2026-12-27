# Plan: CI single jobs (remove the shard matrices)

Date: 2026-12-28 · Branch: `chore/ci-single-jobs` (flow §2.0) · Tier: Fast · Job: chore
Modules: `-`

## Brief

- Goal: the shard matrices of PR #1080 and PR #1083 bill one setup per leg; the user wants fewer billed Actions minutes.
- Expected result: `SOP Gate` has one job for `sop-gate`, one for `backend-integration`, and one for `frontend-ui` (9 checks per PR, not 15). All jobs stay on GitHub-hosted `ubuntu-24.04`.
- Non-goals: no self-hosted runner (user decision 2026-12-23). No change to the trigger events, the `changes` filter, `ci-ok` logic, or the test content.

## Design

1. `sop-gate`: remove the `package` matrix. Run `bunx turbo run gate --concurrency=1` with `NODE_OPTIONS=--max-old-space-size=6144`, as before PR #1080 (T7: the API typecheck needs about 5.6 GB; one package at a time fits the 7 GB runner). Prisma generate and the parity and grep steps run without the matrix condition. Limit 45 minutes.
2. `backend-integration`: remove the `shard` matrix. Run `bun run test:serial` once. The four shards took 14–18 minutes each (run 51910130893, 2026-12-26), about 64 minutes in total. Limit 90 minutes.
3. `frontend-ui`: remove the `shard` matrix. Run `bun run test:ui` once. The two shards took 11–12 minutes each. Limit 30 minutes.
4. Update the header comment of `.github/workflows/sop-gate.yml` and `docs/testing/ci.md` (jobs, cost, the job table).
5. Expected effect: each removed leg saves one checkout, `bun install`, and service start (about 2–3 minutes each, 6 legs). Wall time grows from about 18 to about 60 minutes per full run.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | ARC | ci | `.github/workflows/sop-gate.yml`, `docs/testing/ci.md` | none (workflow edit) | `bun run check:workflow`; `bun run test:scripts`; `git grep -n -e shard -e matrix -- .github/workflows docs/testing/ci.md` shows no live matrix | – |
| T2 | be | ARC | review | – | none (CODE review by another model family) | the approving round record in `docs/reviews/2026-12-28-ci-single-jobs-code-r<N>.md` (verdict APPROVED) | T1 |

## Execution Context

- Plan approved: user, 2026-12-28 (Plan stop, AskUserQuestion "Ya, setujui")
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5-5 (this session)
- Code reviewer: codex:gpt-6-luna high (CLI, `CODEX_HOME=~/.codex`, parallel slices)
- Review cap: 2
- Finish: stop before push
- GitHub tracking: tidak
- Team mode: team (one holder for every position)
- Positions: SA=n/a; ARC=Mikael; BE=n/a; FE=n/a; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

Fast: the verify output goes here.

QA report: n/a — CI configuration only, no product behavior

Lessons: PENDING
