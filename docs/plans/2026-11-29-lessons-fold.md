# Plan: lessons fold 2026-11-29

Date: 2026-11-29 · Branch: `docs/lessons-fold-2026-11-29` (flow §2.0) · Tier: Fast · Job: docs
Modules: `-`

## Brief

- Goal: `lessons.ts check` warns at 28 active lessons; the fold threshold is 15.
- Expected result: L321–L347 live as lines in their owner files, their entry files are deleted,
  and their index rows say `folded → <owner file>`.
- Non-goals: L348 stays active, because its branch `docs/schema-rule-revision` is still open.
  No rule changes beyond the fold lines.

## Design

The fold follows `lessons-learned` → Fold. `lessons.ts audit` listed 27 active lessons on
`staging`. No unmerged remote branch changes their files (L298 check). The user approved the
fold table on 2026-11-29: 27 Fold, 0 Keep, 0 Retire. L323, L328, L332, L333, L334, and L343 were
already cited in their owner files. L347 replaces the `feature-plan` Plan mini step 5 text
"Commit the plan mini with the first task, or alone", which conflicts with the lesson.
The branch starts from `docs/schema-rule-revision`, so the index keeps the L348 row without a
merge conflict. Merge that PR first.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | docs | owner files of the fold table; `docs/lessons/L321-*.md` … `L347-*.md` (deleted); `docs/lessons/README.md` | `lessons-learned` | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` exit 0 with 0 of the 27 active; every owner file cites its id | – |
| T2 | docs | ARC | hand-off | this plan (Ledger, Record); `docs/reviews/2026-11-29-lessons-fold-design-r*.md` | `none (hand-off)` | DESIGN review APPROVED on the final commit (`.agents/prompt-review.md`); ledger row `self-review ARC`; push and PR to `staging` (the user said yes) | T1 |

## Execution Context

- Plan approved: user, 2026-11-29 (fold table approval, `lessons-learned` → Fold step 5; flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5.5 (this session)
- Code reviewer: codex:gpt-6-luna high (DESIGN review, another model family)
- Review cap: 3
- Finish: push + PR to `staging` (the user said yes on 2026-11-29)
- Team mode: solo
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=n/a; FE=n/a; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

QA report: n/a — documentation-only change, no endpoint, screen, or form change.

Lessons: PENDING
