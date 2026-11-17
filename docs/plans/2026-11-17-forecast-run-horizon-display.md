# Plan: Forecast FG run horizon on the table

Date: 2026-11-17 · Branch: `bugfix/forecast-run-horizon-display` (flow §2.0; escalated to Standard) · Tier: Standard
Modules: [forecast / fg-safety-stock](../modules/forecast/fg-safety-stock/README.md)

## Change brief

After a Run Forecast of 5 months, the Forecast FG table still shows the shared horizon
(`fg_horizon_months`, for example 4). The table reads only the shared setting
(`apps/web/src/features/forecast/use.forecast.ts:79-81`), and the Run dialog defaults to 12
(`components/run-dialog.tsx:61`). The user wants the table to follow a completed global run, for
the runner only. Other viewers keep the shared horizon.

Design delta: README BR18 (changed), BR21–BR23, AC15–AC16 (changed), AC18–AC22, AB7, SOP decisions
FD04/FA04/FT05; [ui.md → Run horizon on the table](../modules/forecast/fg-safety-stock/ui.md);
[flow.md → Run horizon on the table](../modules/forecast/fg-safety-stock/flow.md).

Codebase findings: `QueryForecastSchema` already accepts `horizon` 1–12
(`packages/shared/src/forecast/forecast.schema.ts:61`), so there is no contract change.
`normalizeForecastQuery` writes `horizon: 4` (`forecast.queries.ts:26`); it must stop, or a missing
URL horizon reads as 4. The loader prefetches with the shared horizon (`app/(application)/forecast/index.tsx:16`).
`useActionRunForecast` keeps the submitted body as the mutation `variables`.

Non-goals: a reset button, a per-FG run that changes the table, Forecast Others, any backend or
`@erp/shared` change, a change of the run job.

## Per position

Hand-off order: SA → ARC → FE → ARC (records) → QA. BE is `n/a` (no backend change).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | kujangga (solo) | T1–T3 | Ready stop passed (2026-11-17); self-review in the ledger | ARC (kujangga) |
| ARC | kujangga (solo) | T4–T5, T11–T12 | Start bundle approved, `self-review ARC` row, approved plan commit = hand-off SHA (no contract task). Records: module docs `implemented`, PRD row | FE; after T12: QA |
| BE | n/a | – | – | – |
| FE | kujangga (solo) | T6–T10 | `fe` tasks in the ledger, affected tests and web type check green, security self-review | ARC (records) |
| QA | kujangga (solo) | T13–T16 | CODE branch review `APPROVED`, QA report PASS, sign-off | User (end stop) |

The full gate (`frontend-verify`) runs once on the final commit in `branch-finish` §2.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/forecast/fg-safety-stock/README.md`, `ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded (commit `265f1873c`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, AC19 is the negative case, every ui.md element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Solo: SA and ARC are one holder; the design commit `9077adf07` is the hand-off | T2 |
| T4 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC`: plan checklist; BR18, BR21–BR23 and AC16, AC18–AC21, AB7 map to T6–T8 | T3 |
| T5 | docs | ARC | hand-off | – | none (hand-off) | – | Approved plan commit = hand-off SHA (no contract lock); next FE | T4 |
| T6 | fe | FE | api-client | `apps/web/src/features/forecast/forecast.queries.ts`, `apps/web/src/features/forecast/use.forecast.ts`, `apps/web/src/test/forecast/forecast.queries.test.ts`, `apps/web/src/test/forecast/use.forecast.test.tsx` | `frontend-api-client`, `frontend-testing` | FD04, FT05, FT01 | `bun run --cwd apps/web test:logic src/test/forecast/forecast.queries.test.ts src/test/forecast/use.forecast.test.tsx` fails first: no default horizon in the normalized search; URL `horizon` 9 beats the shared 6 (AC16, AB7); `applyRunView` patches horizon, start period, page 1 (AC18); `clearHorizon` removes `horizon` and sets page 1, other params kept (AC21); a URL `horizon=4` stays 4 when the shared value turns 6 (AC16); `queryParams`, which CSV and print read (`use.forecast-report.ts:12`), carry the URL horizon and start period (BR18). See N1 | T5 |
| T7 | fe | FE | route | `apps/web/src/app/(application)/forecast/index.tsx`, `apps/web/src/test/forecast/forecast-route-loader.test.ts` | `frontend-route`, `frontend-testing` | FD04, FD07 | `bun run --cwd apps/web test:logic src/test/forecast/forecast-route-loader.test.ts` fails first (pattern: `src/test/master/exchange-rate/exchange-rate-route-loader.test.ts`): `validateSearch` keeps no default horizon; the loader lists with URL `horizon` 3 over the shared 6, and with the shared 6 without one; its list query key equals `forecastQueries.list(table queryParams)`; a settings failure still rejects; then `bun run --cwd apps/web typecheck` | T6 |
| T8 | fe | FE | ui | `apps/web/src/features/forecast/components/run-dialog.tsx`, `apps/web/src/features/forecast/components/index.tsx`, `apps/web/src/test/forecast/components/run-dialog.test.tsx`, `apps/web/src/test/forecast/components/forecast-list.test.tsx` | `frontend-ui`, `frontend-forms`, `frontend-testing` | FA04, FT05, FT06, DS-N01 | `bun run --cwd apps/web test:ui src/test/forecast/components/run-dialog.test.tsx src/test/forecast/components/forecast-list.test.tsx` fails first: dialog Horizon default = `horizon` prop (AC20); completed global run calls `onRunCompleted` once with the submitted values, skip details included (AC18); per-FG and failed runs do not (AC19); a closed dialog whose polling recovers reports once, and a repeated `completed` poll does not report again (AC22); a saved Horizon pick clears the URL horizon and a failed save does not (AC21). See N2 | T7 |
| T9 | fe | FE | self-review | `docs/reviews/2026-11-17-forecast-run-horizon-display-fe-security.md` | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; security evidence file; ledger row `self-review FE` | T8 |
| T10 | fe | FE | hand-off | – | none (hand-off) | – | Inline: commits on `bugfix/forecast-run-horizon-display`; next ARC (records) | T9 |
| T11 | docs | ARC | docs | `docs/modules/forecast/fg-safety-stock/` (README, ui.md, flow.md), `docs/prd/README.md` | `module-documentation` | – | BR18, BR21–BR23, AC15, AC16, AC18–AC22, AB7 status `implemented` with test names; PRD row `implemented`; links resolve; committed before the CODE branch review | T10 |
| T12 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA | T11 |
| T13 | qa | QA | black box | `docs/qa/2026-11-17-forecast-run-horizon-display.md` → Black box | `frontend-testing` | – | One BB case per AC16, AC18–AC22 and AB7, PASS. Browser cases only after the user says yes (testing policy); without it, the component tests stand as evidence and the gap is stated | T12 |
| T14 | qa | QA | white box | `docs/qa/2026-11-17-forecast-run-horizon-display.md` → White box, Security review | `frontend-security-review`, `frontend-code-review` | – | One WB row per BR18, BR21–BR23 with `path:line` and its test; security evidence PASS; CODE branch review (codex) `APPROVED` | T12 |
| T15 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA` | T13, T14 |
| T16 | qa | QA | hand-off | `docs/qa/2026-11-17-forecast-run-horizon-display.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`; end stop before push | T15 |

Notes:
- N1: The table horizon is `search.horizon ?? sharedHorizon ?? 4`. The table state gets two
  patches: `applyRunView({ horizon, start_month, start_year })` (page 1) and `clearHorizon()`
  (`horizon: undefined`, page 1; FD04 resets the page on a filter change). Build both from the router `prev` search (L163). The existing test
  "uses the shared horizon … not the URL horizon" is replaced, because BR18 changed.
- N2: The dialog reports a completed run from the submitted mutation `variables`, once per
  submission (a ref holds `jobId` + `submittedAt`; changed by CODE review round 1, F1), and only when `variables.fg_slug` is empty. It reads the
  submitted body, not the current `fg_slug` prop, because one dialog instance serves the toolbar
  and the rows. The report is one effect on the polled job state: the FT05 exception in the module
  README → SOP decisions. The dialog stays mounted while closed, so it keeps polling; leaving the
  page unmounts it and drops the job (BR21). It does not wait for the auto-close timer, so a run
  with skip details also updates the table. The page passes `onRunCompleted={table.applyRunView}`
  and `horizon={table.horizon}`. The Horizon select calls `table.clearHorizon()` in the
  mutation's `onSuccess`, so a failed save keeps the URL.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| fe | claude:opus-5.5 (this session) | `bugfix/forecast-run-horizon-display` | `apps/web/src/features/forecast/`, `apps/web/src/app/(application)/forecast/`, `apps/web/src/test/forecast/`, the T9 evidence file `docs/reviews/2026-11-17-forecast-run-horizon-display-fe-security.md` | `apps/api/`, `packages/` |
| docs | plan owner (this session) | `bugfix/forecast-run-horizon-display`, after T10 | `docs/modules/forecast/fg-safety-stock/`, `docs/prd/README.md`, this plan's ledger | `apps/*/src/`, `packages/` |
| qa | this session (solo) | `bugfix/forecast-run-horizon-display`, after T12 | `docs/qa/2026-11-17-forecast-run-horizon-display.md`, its review records in `docs/reviews/`, this plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `2` (step-by-step; user answer 2026-11-17, start bundle approved)
- Browser check: `yes` for T13 (user answer 2026-11-17)
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:opus-5.5`
- Doc reviewer: `codex:gpt-6.1-sol` (effort high); one combined DESIGN+PLAN review
- Main executor (contract, or the only track; solo: may also run `be`): `none` (no contract or be track)
- Parallel executors (one per other track; team mode: `be` apart from the `ARC` contract executor): `be = none; fe = this session (claude:opus-5.5)` (user answer 2026-11-17)
- Code reviewer: `codex:gpt-6.1-sol` (effort high); one CODE branch review (Standard)
- Review cap: `2` (flow §7 Standard default)
- Finish: `stop before push`
- GitHub tracking: `no`
- Team mode: `solo`
- Positions: `SA=kujangga; ARC=kujangga; BE=n/a; FE=kujangga; QA=kujangga`
- QA report: `docs/qa/2026-11-17-forecast-run-horizon-display.md` (AC16, AC18–AC22, AB7)
- Contract SHA: `n/a` (no contract lock)
- Fork SHA (track worktrees start here): `n/a` (inline)
- Base commit: `8a0b382f1` (approved plan)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): `fe` = Vitest only (no database, no Redis) for T6–T8; T13 browser: API :3000, web :3001 on this checkout's `apps/api/.env`

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus-5.5 | `265f1873c` → `9077adf07` | – | – | BR18, BR21–BR23 each have an AC (AC16, AC18–AC21); AC19 and AB7 are the negative cases; every ui.md Elements row names its data source |
| self-review ARC | – | claude:opus-5.5 | `9077adf07` → `daa59a18a` | – | – | Plan checklist passed: every task has Owner, REQUIRED SKILL, Rules, Verification; BR18→T6, BR21→T6/T8, BR22→T8, BR23→T6/T8; AC16/AB7→T6, AC18–AC21→T6/T8; one owner per path; no contract task (no `@erp/shared` change); QA report scoped |
| review DESIGN+PLAN r1 | – | codex:gpt-6.1-sol (high) | `150feda30` | `codex exec -s read-only` | 0 | REVISE, 6 medium + 2 low, all accepted and fixed in `ed427f8fc`; `docs/reviews/2026-11-17-forecast-run-horizon-display-design-plan-r1.md` |
| review DESIGN+PLAN r2 | – | codex:gpt-6.1-sol (high) | `ed427f8fc` | `codex exec -s read-only` (delta) | 0 | APPROVED, no finding; `docs/reviews/2026-11-17-forecast-run-horizon-display-design-plan-r2.md` |
| T6 api-client | T6 | claude:opus-5.5 | `2cad74492` → `305fa8078` | `bun run --cwd apps/web test:logic src/test/forecast/forecast.queries.test.ts src/test/forecast/use.forecast.test.tsx` | RED 1 (6 failed for the expected reasons) → GREEN 0 (41 passed) | Also `test:logic src/test/forecast` 71 files / 624 passed. `bun run --cwd apps/web typecheck` exit 2: 32 errors, all in `apps/api` source pulled in through `@erp/api/client` (TS6133/TS6196/TS1484 unused imports), none in `apps/web`; pre-existing on `origin/main` `411a3d81b` (no `apps/api` diff on this branch). Worktree setup: `bunx prisma generate`, `bun install` (missing `jose`). no lesson |
| T7 route | T7 | claude:opus-5.5 | `165b4060c` → `c9cb7ad6f` | `bun run --cwd apps/web test:logic src/test/forecast/forecast-route-loader.test.ts`; `bun run --cwd apps/web typecheck` | RED 1 (1 failed: loader listed with shared 6, not URL 3) → GREEN 0 (4 passed); tsc 2 | tsc: the same 32 pre-existing `apps/api` errors as T6, 0 in `apps/web`. no lesson |
| T8 ui | T8 | claude:opus-5.5 | `00d39c636` → `f38fc7924` | `bun run --cwd apps/web test:ui src/test/forecast/components/run-dialog.test.tsx src/test/forecast/components/forecast-list.test.tsx` | RED 1 (7 failed for the expected reasons) → GREEN 0 (46 passed) | Also `test:ui src/test/forecast` 66 files / 625 passed and `test:logic src/test/forecast` 72 files / 628 passed (L074). tsc: the same 32 pre-existing `apps/api` errors, 0 in `apps/web`. Files: `run-dialog.tsx` 271 lines, `index.tsx` 364 lines (FA08). no lesson |
| security fe / self-review FE | T9 | claude:opus-5.5 | `ac4862b00` → `4518c9957` | `bun run check:security -- --base 411a3d81b --head HEAD` | 0 | PASS (20 changed files, 1 security scope); no finding; `docs/reviews/2026-11-17-forecast-run-horizon-display-fe-security.md`. `git fetch origin` over SSH failed (publickey); fetched over HTTPS with the gh credential helper. no lesson |
| hand-off fe | T10 | claude:opus-5.5 | `4518c9957` | – | – | Inline solo: FE track done on `bugfix/forecast-run-horizon-display`; next ARC records (T11) |
| T11 docs | T11 | claude:opus-5.5 | `045affda3` → `95ed38596` | `git diff --stat` | 0 | BR18, BR21–BR23, AB7 `implemented`; AC15–AC22 name their tests; ui.md and flow.md sections `implemented`; PRD row `implemented`. No endpoint change, so no Postman edit. no lesson |
| hand-off records | T12 | claude:opus-5.5 | `95ed38596` | – | – | Records committed before the CODE branch review; next QA (T13–T16) |
| review CODE r1 | – | codex:gpt-6.1-sol (high) | `ba5268083` | `codex exec -s read-only` | 0 | REVISE, 3 medium, all accepted; fixed test-first in `74b123cb1` (4 tests failed first); `test:ui src/test/forecast` 628 passed, `test:logic src/test/forecast` 629 passed; tsc 0 in `apps/web`. Lesson L179. `docs/reviews/2026-11-17-forecast-run-horizon-display-code-r1.md` |
| review CODE r2 | – | codex:gpt-6.1-sol (high) | `583645199` | `codex exec -s read-only` (delta) | 0 | REVISE: F1, F2 closed; F3 incomplete (URL horizon equal to shared). Fixed test-first in `530dd2df0` (3 tests failed first); `test:ui src/test/forecast` 630 passed, `test:logic src/test/forecast` 629 passed; tsc 0 in `apps/web`. Cap reached; one scope-limited round follows. `docs/reviews/2026-11-17-forecast-run-horizon-display-code-r2.md` |
| review CODE r3 (scope-limited) | – | codex:gpt-6.1-sol (high) | `530dd2df0` | `codex exec -s read-only` (fix diff) | 0 | APPROVED, no finding; the CODE gate is closed. `docs/reviews/2026-11-17-forecast-run-horizon-display-code-r3.md` |
| QA black box | T13 | claude:opus-5.5 | `abf63d914` | browser pane on API :3100 + worker + web :3003, dev DB `erp_mandalika_20261027`; one global run (Des 2026, 3) approved by the user | – | BB1–BB8 PASS in the browser; BB9–BB12 PASS by component tests (writes outside the approved scope or not reproducible). Environment restored (servers stopped, Redis container stopped, `.claude/launch.json` removed). `docs/qa/2026-11-17-forecast-run-horizon-display.md` |
| QA white box | T14 | claude:opus-5.5 | `abf63d914` | – | – | WB1–WB9 PASS; security evidence PASS; CODE review APPROVED (r3) |
| self-review QA | T15 | claude:opus-5.5 | `abf63d914` | – | – | Every AC has a BB row, every BR has a WB row, every finding (Q1–Q4, low) has a status; no high or medium open. no lesson |
| QA sign-off | T16 | user + claude:opus-5.5 | – | – | – | User black box sign-off 2026-11-17; QA report Result PASS; next `branch-finish` |
| verify fe (branch-finish) | – | claude:opus-5.5 | `65858c40d` | `frontend-verify` full gate | 2 (typecheck) | conventions 0 error (2 warn in untouched files); arch 4 files / 10 passed; typecheck exit 2: 32 errors, all in `apps/api` source via `@erp/api/client`, 0 in `apps/web`, pre-existing on `origin/main` `411a3d81b`; test:logic 337 files / 2704 passed; test:ui 224 files / 1852 passed; build exit 0; route tree tracked, unchanged; verify-greps no hit (444 added lines); `check-parity --strict` 0 error; `check:security` PASS (25 files); `check:bun` ok; commit-msg 28 ok; protected-branch ok; lessons check ok (fold due: 17 active). Bun audit skipped: no dependency change |
| verify fe correction | – | claude:opus-5.5 | `0bcf5ea67` | `NODE_OPTIONS=--max-old-space-size=8192 bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | 0 | 3 tasks successful. Correction: the 32 `apps/api` errors in the T6–T8 and branch-finish rows were not on `origin/main`. This new worktree had no `apps/api/dist`, so `@erp/api/client` fell back from `dist/rpc.d.ts` to `src/rpc.ts` and web `noUnusedLocals` checked API source. Turbo builds `@erp/api` first, as CI does. Repeat of L024; no new lesson. Remote `main` unchanged (`411a3d81b`). Full web gate now green |
