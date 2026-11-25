# Plan: Fold active lessons L198–L297

Date: 2026-11-25 · Branch: `docs/lessons-fold-2026-11-25` (flow §2.0) · Tier: Fast · Job: docs
Modules: `-`

## Brief

- Goal: `lessons.ts check` warns at 100 active lessons; the fold threshold is 15.
- Expected result: each active lesson is folded into the skill line where the mistake happens, kept, or retired. `check` passes without the fold warning.
- Non-goals: none. The six stale skill texts that the fold found joined the branch (user choice, 2026-11-25).

## Design

Follow `lessons-learned` → Fold, steps 1–8. `lessons.ts audit` lists L198–L297. The fold table (`/private/tmp/claude-501/-Users-mandalika-Documents-Mandalika-ERP-FLAMBOYAN/30bc6a5f-2a58-4b29-8c70-cbe6e4c2236a/scratchpad/fold/fold-table.md`) names one owner file per lesson and the new line with its id. The user approves the table before any file is deleted (Fold step 5).

- 96 Fold: 23 have an owner line already; 73 get a new or changed line.
- 1 Keep: L289. Open PRs #462 and #463 edit its entry file (user choice 2026-11-25, L298).
- 3 Retire: L201 (wrong diagnosis, fix `aeff62271`), L209 and L210 (superseded by ADR 0010).
- Conflict fixes in the same task: `prompt-review.md` rules 2 and 8 (L286), `orchestrator` Rules and `review-loop.md` intro (L274), flow §6.4 Ports row (L205), and the contract rows of `print-report`, `sheet-sync`, and `file-upload` (L247).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | skills | owner files from the fold table, `docs/lessons/README.md`, `docs/lessons/L198…L297` | `lessons-learned` | `lessons.ts check` passes with no fold warning (2 active: L289 kept, L298 new); `bun test ./.agents/skills/lessons-learned/scripts/lessons.test.ts` passes; `bun scripts/check-workflow.ts` passes; `git diff --check` is clean | – |
| T2 | docs | ARC | review | `docs/reviews/2026-11-25-lessons-fold-r1.md` | `.agents/prompt-review.md` (stage DESIGN, workflow docs) | Reviewer verdict `APPROVED` | T1 |

## Execution Context

- Plan approved: user, 2026-11-25 (Plan stop with the fold table, Fold step 5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline
- Main executor: Claude Code (Claude Opus)
- Code reviewer: `codex:gpt-6-luna`, effort `high` (stage DESIGN, workflow docs)
- Review cap: 2
- Finish: push + draft PR after `APPROVED`
- Team mode: solo
- Positions: SA=n/a; ARC=Mikael; BE=n/a; FE=n/a; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| draft | T1 | 4 × Claude Opus subagents (read-only) | `b2d4dbb79` | read entry and owner files | 0 | Fold table: 97 fold, 3 retire, 0 keep. User approved it with mode 1 and the six stale texts (2026-11-25). |
| task | T1 | Claude Code (Claude Opus) + 4 Claude Opus subagents | `b2d4dbb79` → `1fb46c990` | `lessons.ts check`; `bun test lessons.test.ts`; `check-workflow.ts`; `git diff --check` | 0 | `lessons: ok (297 lessons: 0 active, 292 folded, 5 retired)`; 29 pass, 0 fail; `workflow-check: 0 error`. |
| fix | self-check | Claude Code (Claude Opus) | `1fb46c990` → `f1fb55d9b` | twin grep; `lessons.ts check`; `git diff --check` | 0 | Twin lines for L208, L286, and the paged mode note. |
| review-DESIGN | r1 | Codex `gpt-6-luna` high, 5 slices | `f1fb55d9b` | read-only review | REVISE | S2, S3 APPROVED; S1, S4, S5 REVISE: 3 medium, 5 low, all accepted. [Review](../reviews/2026-11-25-lessons-fold-r1.md). |
| fix | r1 | Claude Code (Claude Opus) | `f1fb55d9b` → `d228e8e5a` | `lessons.ts check`; `git diff --check` | 0 | All 8 findings fixed; L235 index row now points to `orchestrator/SKILL.md`. |
| review-DESIGN | r2 | Codex `gpt-6-luna` high | `d228e8e5a` | read-only delta review | REVISE | 2 medium (partial fixes of S1-F1, S4-F1), 1 low; accepted. [Review](../reviews/2026-11-25-lessons-fold-r1.md). |
| fix | r2 | Claude Code (Claude Opus) | `d228e8e5a` → `74c200adb` | `lessons.ts check`; `git diff --check`; `ast.parse` of `browser_session.py` | 0 | Script default under `.design-board/qa/`; Orca reviewer line reworded; Record wording fixed. |
| fix | user | Claude Code (Claude Opus) | `ceb7b43bf` → `751bd90b2` | `git merge-tree` against open PRs; `lessons.ts check`; `git diff --check` | 0 | User: "sepertinya terkena conflict". #462 and #463 edit `L289`; L289 restored as Keep; lesson L298 and its Fold step 2 line. |
| review-DESIGN | r4 (scoped, user change) | Codex `gpt-6-luna` high | `751bd90b2` | read-only delta review | APPROVED | 1 low (T1 Verification said 0 active) fixed in the record commit. [Review](../reviews/2026-11-25-lessons-fold-r1.md). |
| review-DESIGN | r3 (scoped, review-loop step 7) | Codex `gpt-6-luna` high | `74c200adb` | read-only delta review | APPROVED | F1–F3 of r2 closed; 1 low (this ledger placeholder) fixed in the record commit. [Review](../reviews/2026-11-25-lessons-fold-r1.md). |

## Record

Fast verify (final, on `74c200adb` plus records): `check:bun` 0; `check:security` → `security-quality: PASS (42 changed files, 0 security scope(s))`; `lessons.ts check` → `lessons: ok (297 lessons: 0 active, 292 folded, 5 retired)`, no fold warning; `lessons.test.ts` → 29 pass, 0 fail; `check-workflow.ts` → 0 error; `git diff --check` clean. No build and no product test suite: skill and docs only (testing policy).

QA report: n/a — skill and docs only; no product behavior changes.

Lessons: L298 — the fold missed open PRs that edit L289. The review findings were one-edit wording fixes or a twin miss that L005 already covers.
