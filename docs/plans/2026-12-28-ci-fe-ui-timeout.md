# Plan: CI frontend-ui shard timeout 20 → 30 minutes, and more shards

Date: 2026-12-28 · Branch: `chore/ci-fe-ui-timeout` (flow §2.0) · Tier: Fast · Job: chore
Modules: `-`

## Brief

- Goal: on the `staging` push of PR #1168 (run 52190757397, head 6624961c43), `frontend-ui (1)` stopped at its 20-minute limit while its tests still passed. `ci-ok` failed.
- Scope change (user, 2026-12-28, after the Plan stop): also add shards, so that a full run finishes faster.
- Expected result: each `frontend-ui` shard has a 30-minute limit, so a slow runner no longer cancels a passing shard. `backend-integration` runs 6 shards and `frontend-ui` runs 3 shards.
- Non-goals: no change to `sop-gate`, the other jobs, or the test content. No time-based split (PR #1082). No self-hosted runner.

## Design

1. PR #1167 restored `.github/workflows/sop-gate.yml` from 6649d73614. That restore brought back `frontend-ui` `timeout-minutes: 20` (`.github/workflows/sop-gate.yml:312`). PR #1157 had 30 for the single job.
2. Measured shard durations: run 52178084100 (48672f3d06) 12.7 and 11.7 minutes; run 52190757397 (6624961c43) more than 20 (cancelled, last test line at 00:11:58, cancel at 00:12:01) and 15.3 minutes. The log shows no hung test.
3. Set `frontend-ui` `timeout-minutes: 30` and update the `frontend-ui` row of `docs/testing/ci.md` (limit 30 minutes). `backend-integration` keeps 30: its slowest shard took 19.6 minutes in the same run.
4. Shard count: `backend-integration` 4 → 6 (`--shard=n/6`), `frontend-ui` 2 → 3 (`--shard=n/3`). In runs 52178084100 and 52190757397 the test step of the slowest shard took 12.2–18.5 minutes (backend) and 12.4 to more than 20 minutes (frontend). Container start took 0.4 minutes, so a leg adds about 1–2 billed minutes. Expected: the slowest shard takes about 9–13 minutes; each full run bills about 5–8 more minutes; checks per PR go from 15 to 18 (estimate; the PR run gives the real numbers). Update the header comment and the `backend-integration` comment of the workflow, and the shard lines, the cost lines, and the job table of `docs/testing/ci.md`. No script or test reads the shard count (`grep -rln shard scripts .agents/skills docs/testing`).
5. Record a lesson: when you restore an old workflow file, check each `timeout-minutes` against the job durations of the latest runs.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | ARC | ci | `.github/workflows/sop-gate.yml`, `docs/testing/ci.md` | none (workflow edit) | `bun run check:workflow`; `bun run test:scripts`; `git diff staging -- .github/workflows/sop-gate.yml` shows only the `frontend-ui` timeout 20 → 30, the matrices `[1, 2, 3, 4, 5, 6]` and `[1, 2, 3]`, the divisors `/6` and `/3`, and the shard comments; `docs/testing/ci.md` shows the same shard counts in the shard lines, the cost bullet, and the job table; two commits (timeout, then shards) | – |
| T2 | docs | ARC | docs | `docs/lessons/L669-*.md`, `docs/lessons/README.md` | `lessons-learned` | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` exits 0 | T1 |
| T3 | be | ARC | review | – | none (DESIGN review by another model family, `.agents/prompt-review.md`) | the approving round record in `docs/reviews/2026-12-28-ci-fe-ui-timeout-design-r<N>.md` (verdict APPROVED); hand-off: the user at the end stop | T1, T2 |

## Execution Context

- Plan approved: user, 2026-12-28 (Plan stop, AskUserQuestion "Ya, setujui")
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:sonnet-5-5 (subagent, chosen at the Plan stop)
- Code reviewer: codex:gpt-6-luna high (CLI, `CODEX_HOME=~/.codex`)
- Review cap: 3 (2, plus one round for the scope change of 2026-12-28)
- Finish: push + PR ready + merge when `ci-ok` is green (user, Plan stop; `POLICY.md` → Manual merge rule)
- GitHub tracking: tidak
- Team mode: team (one holder for every position)
- Positions: SA=n/a; ARC=Mikael; BE=n/a; FE=n/a; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| task | T1 | claude:sonnet-5-5 | 4390f58876 → 9bceb912f7 | `bun run check:workflow`; `bun run test:scripts`; `git diff 4390f58876 -- .github/workflows/sop-gate.yml` | 0 | workflow-check 0 error; 370 pass, 0 fail; diff shows only `frontend-ui` timeout 20 → 30 |
| task | T2 | claude:sonnet-5-5 | 9bceb912f7 → c3a2280d15 | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` | 0 | lessons: ok (669 lessons); L669 added |
| review-DESIGN | r1 | codex:gpt-6-luna high | 413a026a89 | `codex exec -s read-only` | REVISE, 1 open medium | `docs/reviews/2026-12-28-ci-fe-ui-timeout-design-r1.md` |
| task | T3 r1 F1 | claude:opus-5-5 | 413a026a89 → 7e4bdf7bba | moved the two ledger rows from `## Tasks` to `## Ledger` | 0 | plan text only |
| review-DESIGN | r2 | codex:gpt-6-luna high | 7e4bdf7bba | `codex exec -s read-only` (delta) | REVISE, 1 open medium | `docs/reviews/2026-12-28-ci-fe-ui-timeout-design-r2.md` |
| task | T3 r2 F1 + scope | claude:opus-5-5 | 7e4bdf7bba → 64f0fd9cb9 | ledger stages per flow §7; Design 4 and the T1 row for the shard change | 0 | plan text only |
| task | T1 (shards) | claude:sonnet-5-5 | 64f0fd9cb9 → b22301516e | `bun run check:workflow`; `bun run test:scripts`; shard and stale-text greps; `git diff --stat` | 0 | 0 error; 370 pass, 0 fail; `[1..6]` `/6`, `[1, 2, 3]` `/3`; no stale shard text; 2 files |
| review-DESIGN | r3 | codex:gpt-6-luna high | a34a0cb737 | `codex exec -s read-only` (whole branch, scope change) | REVISE, 2 open medium | `docs/reviews/2026-12-28-ci-fe-ui-timeout-design-r3.md` |
| task | T3 r3 F1, F2 | claude:opus-5-5 | a34a0cb737 → this commit | T1 Verification names the shard matrices, divisors, and `ci.md`; verify and self-review rows | 0 | plan text only |
| verify | – | claude:opus-5-5 | a34a0cb737 | `check:bun`; `check:workflow`; `test:scripts`; `lessons.ts check`; `check:security --base` merge base; `check-commit-msg` | 0 | Bun 1.4.5 ok; 0 error; 370 pass, 0 fail; lessons ok (669); security-quality PASS (7 files, 0 scopes); 9 subjects ok |
| self-review ARC | T1–T3 | claude:opus-5-5 | a34a0cb737 | diff read against the plan Design 1–5 | 0 | timeout 30 on `frontend-ui` only; matrices and divisors match (6, 3); header comments and `ci.md` match; L669 indexed; `ci-ok` unchanged |

## Record

Fast: verify on a34a0cb737 — `check:bun` ok, `check:workflow` 0 error, `test:scripts` 370 pass 0 fail, `lessons.ts check` ok, `check:security` PASS, `check-commit-msg` ok. The real CI duration shows on the first ready PR run.

QA report: n/a — CI configuration only, no product behavior

Lessons: L669 (T2)
