# Plan: Fold active lessons L198–L297

Date: 2026-11-25 · Branch: `docs/lessons-fold-2026-11-25` (flow §2.0) · Tier: Fast · Job: docs
Modules: `-`

## Brief

- Goal: `lessons.ts check` warns at 100 active lessons; the fold threshold is 15.
- Expected result: each active lesson is folded into the skill line where the mistake happens, or retired. `check` passes without the fold warning.
- Non-goals: none. The six stale skill texts that the fold found joined the branch (user choice, 2026-11-25).

## Design

Follow `lessons-learned` → Fold, steps 1–8. `lessons.ts audit` lists L198–L297. The fold table (`/private/tmp/claude-501/-Users-mandalika-Documents-Mandalika-ERP-FLAMBOYAN/30bc6a5f-2a58-4b29-8c70-cbe6e4c2236a/scratchpad/fold/fold-table.md`) names one owner file per lesson and the new line with its id. The user approves the table before any file is deleted (Fold step 5).

- 97 Fold: 24 have an owner line already; 73 get a new or changed line.
- 3 Retire: L201 (wrong diagnosis, fix `aeff62271`), L209 and L210 (superseded by ADR 0010).
- Conflict fixes in the same task: `prompt-review.md` rules 2 and 8 (L286), `orchestrator` Rules and `review-loop.md` intro (L274), flow §6.4 Ports row (L205), and the contract rows of `print-report`, `sheet-sync`, and `file-upload` (L247).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | skills | owner files from the fold table, `docs/lessons/README.md`, `docs/lessons/L198…L297` | `lessons-learned` | `lessons.ts check` passes with 0 active and no fold warning; `bun test ./.agents/skills/lessons-learned/scripts/lessons.test.ts` passes; `bun scripts/check-workflow.ts` passes; `git diff --check` is clean | – |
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

## Record

QA report: n/a — skill and docs only; no product behavior changes.
