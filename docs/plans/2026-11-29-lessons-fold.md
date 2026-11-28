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
| execute | T1 | claude:opus-5.5 | c820cd496 → 480b375fa | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` | 0 | 27 rows folded, every owner cites its id; `lessons: ok` (1 active: L348) |
| review r1 | T2 | codex:gpt-6-luna high | a3959a097 (same patch as 480b375fa) | `codex exec -s read-only` | 0 | REVISE, F1 medium accepted: `docs/reviews/2026-11-29-lessons-fold-design-r1.md` |
| fix | T2 | claude:opus-5.5 | 480b375fa → 731474d13 | move the L347 line after the Plan stop | 0 | — |
| review r2 | T2 | codex:gpt-6-luna high | b961f8e88 (same patch as 731474d13) | `codex exec -s read-only` (delta) | 0 | APPROVED: `docs/reviews/2026-11-29-lessons-fold-design-r2.md` |
| verify | T2 | claude:opus-5.5 | b961f8e88 | `bun run check:plan-gate` | 1 | the fold edited skills before an approved plan mini existed; branch rebuilt on `docs/schema-rule-revision` with this plan first (c820cd496); no twin lesson: L347 covers it, and the `lessons-learned` Fold step now cites L347 (3bd568abb) |
| review r3 | T2 | codex:gpt-6-luna high | 3bd568abb | `codex exec -s read-only` (delta) | 0 | APPROVED: `docs/reviews/2026-11-29-lessons-fold-design-r3.md` |
| self-review ARC | T2 | claude:opus-5.5 | 3bd568abb | plan mini checklist (`feature-plan`); `check:plan-gate`, `check:workflow`, `lessons.ts check` | 0 | plan-gate ok; workflow 0 error; lessons ok |

## Record

QA report: n/a — documentation-only change, no endpoint, screen, or form change.

Verify: documentation-only change, so no build or tests run (`AGENTS.md` → Testing policy).

Lessons: none new — the plan-gate failure is a case of L347; the Fold step of `lessons-learned` now cites it.
