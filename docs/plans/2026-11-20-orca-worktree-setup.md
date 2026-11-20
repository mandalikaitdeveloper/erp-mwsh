# Plan: orca-worktree-setup

Date: 2026-11-20 · Branch: `docs/orca-worktree-setup` (flow §2.0) · Tier: Fast · Job: docs
Modules: `-` · Issue: #367 (follow-up of PR #366, issue #358)

## Brief

- Goal: an agent that renames an Orca branch in `start-feature` step 2B skips the worktree setup.
- Expected result: the Orca rename path and the `git worktree add` path run the same setup,
  which includes `bun run --cwd apps/api build` before a web typecheck (L024).
- Non-goals: no change to Orca, scripts, gates, or the L024 owner file.

## Design

- Symptom: on `bugfix/compare-dialog-idempotency-key`, `bun run --cwd apps/web gate` failed
  twice: 1397 `TS2305` lines (no Prisma client), then 32 lines in `apps/api/src/` (no
  `apps/api/dist/rpc.d.ts`). Source: issue #367.
- Cause: `.agents/skills/start-feature/SKILL.md:120-133` puts the setup only under "create a
  separate worktree". Lines 145-147 tell an Orca worktree only to rename the branch. The setup has
  no API build step; L024 lives only in `orchestrator/references/transports.md:104-109`.
- This worktree confirms it: an Orca worktree has `node_modules/`, but no `apps/api/.env`,
  `.env.test`, or `apps/api/dist/`.
- Fix 1: move the setup out of the `git worktree add` bullet into one "Worktree setup" list.
  Both paths point to it. Add `bun install` when `node_modules/` is missing, and
  `bun run --cwd apps/api build` before the first web typecheck (L024). A `docs` job skips it.
- Fix 2: `frontend-verify` → Full gate: say that a direct `--cwd apps/web` gate in a fresh
  worktree needs the API build first (L024).
- Coverage: issue #367 Fix bullets 1 and 2 (optional bullet included).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | skill | `.agents/skills/start-feature/SKILL.md` | `start-feature` | `git diff` read; `bun .agents/skills/lessons-learned/scripts/lessons.ts check` | – |
| T2 | docs | ARC | skill | `.agents/skills/frontend-verify/SKILL.md` | `frontend-verify` | `git diff` read; L024 cited | T1 |

## Execution Context

- Plan approved: user, 2026-11-20 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5-5 (this session)
- Code reviewer: codex:gpt-6-luna high (DESIGN stage, `.agents/prompt-review.md`)
- Review cap: 5
- Finish: stop before push (default)
- Team mode: solo
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=n/a; FE=n/a; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

QA report: n/a — docs job, no product behavior change.

Lessons: PENDING
