# Plan: SA hand-off opens a draft PR

Date: 2026-12-22 · Branch: `docs/team-sa-handoff-draft-pr` (flow §2.0) · Tier: Fast · Job: docs
Modules: `-`

## Brief

- Goal: an SA hand-off that lives only on a job branch is not visible. `team:queue` reads `docs/prd/README.md` of the
  checkout (`scripts/team-queue.ts:240`), so the `ready`, `Next: ARC` row of a branch does not show in the ARC queue.
  The P0b discovery (`feature/production-recipe-data`, Epheyy, 2026-12-22) had no PR until draft PR #1050.
- Expected result: `docs/team.md` says that the SA → ARC hand-off pushes the job branch and opens a draft PR into
  the PR base. Later positions keep that PR. `QA` marks it ready at the end. The SA entry of the two skills points to the rule.
- Non-goals: no change to `scripts/team-queue.ts` (it still reads the checkout); no change to the track PR rules of
  `BE` and `FE`; no CI change (a draft PR runs no `positions` job, `docs/team.md:320`).

## Design

1. `docs/team.md` → Hand-offs: a paragraph after the table. At the SA → ARC hand-off, `SA` pushes `<branch>` and opens a
   draft PR into the PR base (`staging`; `main` for a hotfix) with `gh.ts pr create --draft`, unless one exists. The body
   names the modules, the status, and `Next: ARC`. Each later hand-off keeps the PR and pushes its commits. `QA` marks it
   ready after the QA report. Reason: the draft PR is the visible queue entry while the row is only on the branch.
2. `docs/team.md` → Onboarding per position, `SA` row, column "Hands off with": add "and the draft PR (§Hand-offs)".
3. `.agents/skills/feature-design/SKILL.md:40` (SA hand-off) and `.agents/skills/feature-discovery/SKILL.md:142`
   (hand-off without screens): one clause each that points to `docs/team.md` → Hand-offs.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | docs | `docs/team.md`, `.agents/skills/feature-design/SKILL.md`, `.agents/skills/feature-discovery/SKILL.md` | `feature-plan` | `bun run check:workflow` exit 0; `rg -n "draft PR" docs/team.md .agents/skills/feature-design/SKILL.md .agents/skills/feature-discovery/SKILL.md` finds the 4 new lines (positive control: `docs/team.md:320` already matches) | – |
| T2 | docs | ARC | review | `docs/reviews/2026-12-22-team-sa-handoff-draft-pr-design.md` | none (review record) | DESIGN review by another model family (`.agents/prompt-review.md`, stage DESIGN) on the final commit: APPROVED | T1 |

## Execution Context

- Plan approved: user, 2026-12-22 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5-5 (this session)
- Code reviewer: codex:gpt-6-luna medium (DESIGN review, another model family; `docs` job on `docs/team.md` and `.agents/`)
- Review cap: 2
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=n/a; FE=n/a; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

QA report: n/a — docs and skill text only; no endpoint, screen, or form change.

Lessons: none — a process rule asked by the user, not a mistake.
