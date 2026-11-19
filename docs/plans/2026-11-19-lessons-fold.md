# Plan: Fold active lessons L178–L193

Date: 2026-11-19 · Branch: `docs/lessons-fold-2026-11-19` (flow §2.0) · Tier: Fast · Job: docs
Modules: `-`

## Brief

- Goal: `lessons.ts check` warns at 16 active lessons; the fold threshold is 15.
- Expected result: each active lesson on main is folded into the skill line where the mistake happens, kept, or retired. `check` passes without the fold warning.
- Non-goals: none left. L194–L197 joined after PR #355 merged (issue #364; user choice 2026-11-19).

## Design

Follow `lessons-learned` → Fold, steps 1–8. `lessons.ts audit` lists L178–L193. The approved fold table (`/tmp/purchase-flow-execute/issues/fold-table.md`) names one owner file per lesson and the new line with its id. The user approves the table before any file is deleted (Fold step 5). Then write each line, `git rm` each folded entry file, and set its index status to `folded → <owner file>`.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | docs | ARC | skills | owner files from the fold table, `docs/lessons/README.md`, `docs/lessons/L178…L193` | `lessons-learned` | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` passes; `bun test ./.agents/skills/lessons-learned/scripts/lessons.test.ts` passes | – |
| T3 | docs | ARC | skills | `review-lessons.md`, `frontend-design`, `frontend-forms`, `frontend-api-client`, `docs/lessons/README.md`, `docs/lessons/L194…L197` | `lessons-learned` | `lessons.ts check` passes with 0 active; `lessons.test.ts` passes | T1 |
| T2 | docs | ARC | review | `docs/reviews/2026-11-19-lessons-fold-r1.md` | `.agents/prompt-review.md` (stage DESIGN, workflow docs) | Reviewer verdict `APPROVED` | T1 |

## Execution Context

- Plan approved: user, 2026-11-19 (Plan stop with the fold table, Fold step 5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline
- Main executor: `claude:sonnet` (subagent of the Claude Opus session)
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

Lessons: none — this job folds L178–L197; F1 was a one-edit scope fix.
| task | T1 | Claude Sonnet (subagent) | `d8c5f310f` → `dcc468b8b` | `lessons.ts check`; `bun test lessons.test.ts`; `git diff --check` | 0 | `lessons: ok (193 lessons: 0 active, 191 folded, 2 retired)`; 29 pass, 0 fail. L187 sample now uses `﻿` (raw count 0). |
| review-DESIGN | r1 | Codex `gpt-6-luna` high | `dcc468b8b` | read-only review | REVISE | F1 medium accepted. [Review](../reviews/2026-11-19-lessons-fold-r1.md). |
| fix | F1 | Claude Code (Claude Opus) | `dcc468b8b` → `8d247ec71` | `lessons.ts check`; `git diff --check` | 0 | Identity switch line scoped to act-as. No lesson: one-edit scope fix. |
| review-DESIGN | r2 | Codex `gpt-6-luna` high | `8d247ec71` | read-only delta review | APPROVED | [Review](../reviews/2026-11-19-lessons-fold-r1.md). |
| merge | origin/main | Claude Code (Claude Opus) | `3fd6bb1e2` → `527a6e2f6` | `lessons.ts merge-check`; `lessons.ts check` | 0 | Index conflict after PR #355: kept L178–L193 folded and main's L194–L197 rows. Changed lines equal the r2-approved diff. |
| task | T3 | Claude Code (Claude Opus) | `527a6e2f6` → next | `lessons.ts check`; `bun test lessons.test.ts`; `git diff --check` | 0 | User approved the L194–L197 fold table. `lessons: ok (197 lessons: 0 active, 195 folded, 2 retired)`; 29 pass. |
| review-DESIGN | r3 | Codex `gpt-6-luna` high | `7836245d9` | read-only delta review | APPROVED | [Review](../reviews/2026-11-19-lessons-fold-r1.md). |
