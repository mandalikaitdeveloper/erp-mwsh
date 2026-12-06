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
| build | T1 | codex:gpt-6.1-terra high | 07b9ab43b → 39a75085e | `vitest run --config vitest.logic.config.ts src/test/forecast/others-cell-values.test.ts` | 1 → 0 | RED: module not found; GREEN: 6 passed |
| build | T2 | codex:gpt-6.1-terra high | 39a75085e → b6e491f8a | `bun run --cwd apps/web gate`; `test:ui` | 0; 1 | gate 4306 passed; test:ui 2 failed (old assertion of the replaced display) |
| build | T2 fix | codex:gpt-6.1-terra high | b6e491f8a → 5a882a5d7 | `test:ui` | 0 | old `not.toContain("500")` replaced by the approved display assertions + no-allocation case |
| security | T3 | claude:opus-5.5 | 5a882a5d7 → 246485178 | Fast security check (frontend-security-review) | 0 | `docs/reviews/2026-12-06-forecast-others-allocation-ux-fe-security.md` PASS |
| review | CODE fe r1 | claude:sonnet medium | 5a882a5d7 | read-only review | REVISE | r1 record: F1 medium, F2–F6 low; F3, F5 rejected with evidence |
| build | r1 fixes | codex:gpt-6.1-terra high | 76aedbeed → 20ba95f78 | gate; test:ui | 0; 0 | 4307; 3321 passed |
| review | CODE fe r2 | claude:sonnet medium | 20ba95f78 | read-only review (delta) | APPROVED | r2 record: F7 low accepted |
| build | r2 fix | codex:gpt-6.1-terra high | 20ba95f78 → 8525024f5 | columns.test.tsx; typecheck | 0; 0 | 39 passed |
| review | CODE fe r3 | claude:sonnet medium | 8525024f5 | read-only review (fix diff) | APPROVED | r3 record: no finding |
| verify | T3 | claude:opus-5.5 | 7365b69ff | frontend-verify | 0 | see Record |
| qa | live QA | claude:haiku (Orca browser) + claude:opus-5.5 check | 7365b69ff | 7 browser steps on QA copy `flamboyan_foau_qa` (API 3100, web 3111) | 0 | 7/7 PASS (step 6 rechecked by the coordinator: Tab opens the tooltip); one low found: "Alokasi stok −0" |
| build | QA low fix | codex:gpt-6.1-terra high | 8525024f5 → a1064ee96 | columns.test.tsx; typecheck | 1 → 0 | RED then 40 passed |
| review | CODE fe r4 | claude:sonnet medium | a1064ee96 | read-only review (fix diff; user-approved past the cap) | APPROVED | r4 record: F8 nit rejected with evidence |
| verify | final | claude:opus-5.5 | a1064ee96 | frontend-verify | 0 | see Record |
| self-review FE | T1–T3 | claude:opus-5.5 | a1064ee96 | diff read, contrast check, review dispositions, live QA screenshots | 0 | hand-off to QA |

## Record

Frontend verification (final code commit `a1064ee96`, docs-only commits after it):
- contract ⏭️ skipped — `packages/shared` unchanged
- check ✅ (conventions: 0 error, 1 warn in an untouched file `integration-client-form.schema.ts`; arch ✅; typecheck ✅)
- test:logic ✅ (471 files, 4307 passed)  test:ui ✅ (325 files, 3323 passed)
- build ⏭️ skipped — no route, config, or dependency change
- route tree ✅ tracked, unchanged
- greps 6a–6i ✅ no hit (162 added lines)
- check:security ✅ PASS (15 changed files, 1 security scope; evidence `docs/reviews/2026-12-06-forecast-others-allocation-ux-fe-security.md`)
- bun audit ⏭️ skipped — no dependency change
- check:bun ✅ Bun 1.4.5
- browser ✅ live QA 7/7 PASS on the QA copy (screenshots in `.design-board/qa/forecast-others-allocation-ux/`, gitignored)
- CODE review: claude:sonnet medium, r1 REVISE → r2 APPROVED → r3 APPROVED (fix diff) → r4 APPROVED (live-QA fix, user-approved past the cap)

QA report: n/a — Fast tier; the QA holder is this developer, and the final review ran as CODE review r1–r3 plus the Fast security check

Lessons: L450 (main L401; focusable read-only cell as tooltip trigger), L451 (main L402; Orca reviewer report in worker_done)
