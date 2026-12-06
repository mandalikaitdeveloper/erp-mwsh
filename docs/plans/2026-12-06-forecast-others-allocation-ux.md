# Plan: forecast others allocation ux

Date: 2026-12-06 · Branch: `feature/forecast-others-allocation-ux` (flow §2.0) · Tier: Fast · Job: feature
Modules: [forecast](../modules/forecast/README.md)
PR base: `main` (user, 2026-12-06: "merge to main dulu bukan staging")

## Brief

- Goal: a user enters 100 in a Forecast Others month and sees 0. The FG stock covers the month,
  but the screen does not say so, so the user reports a bug.
- Expected result: each month cell shows the entered value first. The stock allocation and the
  net value show under it. The page, the input dialog, and the Total Fc hint explain the rule.
- Non-goals: the stock allocation rule (`allocateStock`), the API and `@erp/shared` contract,
  CSV and print output, the regular FG Forecast screen.

## Design

- Root cause of the confusion: `others/components/columns.tsx:84` shows `final_forecast`, the
  value after `allocateStock` (`apps/api/src/lib/planning/forecast.stock-allocation.utils.ts`).
  The entered value is `gross_forecast` (`forecast.mapper.utils.ts:121`; the Others write sets
  base and final to the input, `forecast.mutation.shared.ts:318`). The DTO already has both.
- Cell (DS-A05: text, not color only): line 1 = entered value. When stock covers part of it, two
  small lines follow: `−Stok <alokasi>` and `Net <final>`, like the FG `+Toko`/`+Gudang` note.
- Tooltip on the cell: Input forecast, Alokasi stok, Forecast bersih (shadcn `Tooltip`; the
  native `title` goes, L010).
- Page: one info `Alert` above the table: the entered value is gross; stock is used from the
  first month; Net 0 means stock covers the month.
- Dialog: shows the row's current FG stock and one note on the Net rule. Label "Input forecast".
- Total Fc: a `FormulaHint`: Total Fc = sum of Net after stock allocation.
- Pure helper `others-cell-values.ts` derives input, allocation, and net (FA04, FQ01 logic test).
- Coverage: Clear.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | helper | `apps/web/src/features/forecast/others/others-cell-values.ts`, `apps/web/src/test/forecast/others-cell-values.test.ts` | `frontend-testing` | `bun run --cwd apps/web vitest run src/test/forecast/others-cell-values.test.ts` (fails first) | – |
| T2 | fe | FE | components | `apps/web/src/features/forecast/others/components/{columns,others-month-cell,base-forecast-dialog,index}.tsx` | `frontend-ui` | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui` | T1 |
| T3 | fe | FE | verify | plan mini `## Record`, `docs/reviews/<date>-forecast-others-allocation-ux-fe-security.md` | `frontend-verify` | `frontend-verify` steps; `bun run check:security`; hand-off to QA | T2 |

## Execution Context

- Plan approved: user, 2026-12-06 (Plan stop, flow §5; design option A: entered value first)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: codex:gpt-6.1-terra effort high (Orca worker in this worktree); fallback claude:haiku (user, 2026-12-06)
- Code reviewer: claude:sonnet when the executor is codex; codex:gpt-6-luna medium when the fallback claude:haiku builds (user, 2026-12-06)
- Review cap: 3
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=n/a; BE=n/a; FE=Mikael Aditya N; QA=Mikael Aditya N

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

Fast: the verify output goes here.

QA report: PENDING

Lessons: PENDING
