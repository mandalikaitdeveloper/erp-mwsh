# Plan: lesson for stale tooling on an old base

Date: 2026-11-28 · Branch: `docs/lesson-stale-tooling` (flow §2.0) · Tier: Fast · Job: docs
Modules: `-`

## Brief

- Goal: PR #505 opened with base `main` because its branch ran the old `gh.ts`. Record the lesson.
- Expected result: `docs/lessons/L330-old-base-runs-old-tooling.md` and its index row exist on `staging`.
- Non-goals: skill or script changes (the cause ends for new branches from `staging`).

## Design

Lesson only, in the `lessons-learned` format: symptom, cause, one rule line, guard, evidence. The
guard is a manual check after `pr create` and the CI PR-base check. No file under `.agents/`,
the agent docs, the flow, or `scripts/` changes, so the job needs no reviewer (flow §2.0, `docs` row).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | docs | `docs/lessons/L330-old-base-runs-old-tooling.md`, `docs/lessons/README.md` | `lessons-learned` | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` exits 0 | – |

## Execution Context

- Plan approved: user, 2026-11-28 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5-5
- Code reviewer: none (docs job outside the reviewer paths of flow §2.0)
- Review cap: 0
- Finish: push + PR into `staging`; the user merges (user, 2026-11-28)
- Team mode: solo
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=n/a; FE=n/a; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| build | T1 | claude:opus-5-5 | `9f22e5cf4` → `90be32183` | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` | 0 | `lessons: ok (330 lessons: 10 active)` |
| self-review ARC | T1 | claude:opus-5-5 | `90be32183` | branch-finish §1 checks | 0 | see PR body |

## Record

QA report: n/a — lesson only

Lessons: L330
