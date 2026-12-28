# Plan: CI frontend-ui shard timeout 20 → 30 minutes

Date: 2026-12-28 · Branch: `chore/ci-fe-ui-timeout` (flow §2.0) · Tier: Fast · Job: chore
Modules: `-`

## Brief

- Goal: on the `staging` push of PR #1168 (run 52190757397, head 6624961c43), `frontend-ui (1)` stopped at its 20-minute limit while its tests still passed. `ci-ok` failed.
- Expected result: each `frontend-ui` shard has a 30-minute limit. A slow runner no longer cancels a passing shard.
- Non-goals: no change to the shard count, to the other jobs, or to the test content. No self-hosted runner.

## Design

1. PR #1167 restored `.github/workflows/sop-gate.yml` from 6649d73614. That restore brought back `frontend-ui` `timeout-minutes: 20` (`.github/workflows/sop-gate.yml:312`). PR #1157 had 30 for the single job.
2. Measured shard durations: run 52178084100 (48672f3d06) 12.7 and 11.7 minutes; run 52190757397 (6624961c43) more than 20 (cancelled, last test line at 00:11:58, cancel at 00:12:01) and 15.3 minutes. The log shows no hung test.
3. Set `frontend-ui` `timeout-minutes: 30` and update the `frontend-ui` row of `docs/testing/ci.md` (limit 30 minutes). `backend-integration` keeps 30: its slowest shard took 19.6 minutes in the same run.
4. Record a lesson: when you restore an old workflow file, check each `timeout-minutes` against the job durations of the latest runs.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | ARC | ci | `.github/workflows/sop-gate.yml`, `docs/testing/ci.md` | none (workflow edit) | `bun run check:workflow`; `bun run test:scripts`; `git diff staging -- .github/workflows/sop-gate.yml` shows only the `frontend-ui` timeout line 20 → 30 | – |
| T2 | docs | ARC | docs | `docs/lessons/L669-*.md`, `docs/lessons/README.md` | `lessons-learned` | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` exits 0 | T1 |
| T3 | be | ARC | review | – | none (DESIGN review by another model family, `.agents/prompt-review.md`) | the approving round record in `docs/reviews/2026-12-28-ci-fe-ui-timeout-design-r<N>.md` (verdict APPROVED); hand-off: the user at the end stop | T1, T2 |

## Execution Context

- Plan approved: user, 2026-12-28 (Plan stop, AskUserQuestion "Ya, setujui")
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:sonnet-5-5 (subagent, chosen at the Plan stop)
- Code reviewer: codex:gpt-6-luna high (CLI, `CODEX_HOME=~/.codex`)
- Review cap: 2
- Finish: push + PR ready + merge when `ci-ok` is green (user, Plan stop; `POLICY.md` → Manual merge rule)
- GitHub tracking: tidak
- Team mode: team (one holder for every position)
- Positions: SA=n/a; ARC=Mikael; BE=n/a; FE=n/a; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| build | T1 | claude:sonnet-5-5 | 4390f58876 → 9bceb912f7 | `bun run check:workflow`; `bun run test:scripts`; `git diff 4390f58876 -- .github/workflows/sop-gate.yml` | 0 | workflow-check 0 error; 370 pass, 0 fail; diff shows only `frontend-ui` timeout 20 → 30 |
| build | T2 | claude:sonnet-5-5 | 9bceb912f7 → c3a2280d15 | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` | 0 | lessons: ok (669 lessons); L669 added |
| review r1 | T3 | codex:gpt-6-luna high | 413a026a89 | `codex exec -s read-only` | 0 | REVISE, F1 medium (ledger rows in the Tasks table) → `docs/reviews/2026-12-28-ci-fe-ui-timeout-design-r1.md` |
| fix | T3 | claude:opus-5-5 | 413a026a89 → this commit | moved the two ledger rows from `## Tasks` to `## Ledger` | 0 | plan text only |

## Record

Fast: the verify output goes here.

QA report: n/a — CI configuration only, no product behavior

Lessons: L669 (T2)
