# Plan: forecast group alerts and percentage bounds

Date: 2026-12-08 · Branch: `bugfix/forecast-group-alerts` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: [forecast](../modules/forecast/)

## Brief

- Goal: the FG Grouping screen shows many alerts, and some groups fail to load or save.
- Expected result: no diagnostic alerts on the FG Grouping screen; a group whose member has a
  percentage above 200 loads, edits, and saves.
- Non-goals: the eligibility rule (`ACTIVE`/`FAVOURITE` only, `NEW_LAUNCHING` excluded) stays.
  The backend still computes `diagnostics` and `warning_count`; only the UI hides them.

## Design

- Symptom 1: alerts `FG_NOT_ELIGIBLE`, `EDAR_TOTAL_NOT_100`, `ACUAN_TOTAL_NOT_100` on many groups.
  User decision (2026-12-08): hide all group alerts for now.
- Symptom 2: "Detail grup gagal dimuat" on some groups, and saves fail.
- Root cause: Forecast Others writes `finish_good_forecast_params.safety_percentage` up to 999.99
  (`packages/shared/src/forecast/forecast.schema.ts:42`,
  `apps/api/src/modules/application/forecast/internal/forecast.mutation.shared.ts:488`). The group
  contract caps member percentages at 200 (`packages/shared/src/forecast/settings/group.schema.ts:33-47`,
  `fg-option.schema.ts:17-19`, `history.schema.ts:45-47`). The web client parses the response
  with that schema, so a member above 200 fails the parse. The request echo of that value gets 400.
- Fix: raise the member bounds to 999.99, the limit of the `Decimal(5,2)` column and of Forecast
  Others. The member inputs on the web follow. Remove the alert panel and the warning badge.
- Expected result source: the user (2026-12-08) and the column type in `apps/api/prisma/schema.prisma:515-517`.
- Note: the bound change is a widening of an `@erp/shared` contract. The user approved it in
  this Bug job to merge to `main` (2026-12-08).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | BE | contract | `packages/shared/src/forecast/settings/{group,fg-option,history}.schema.ts` + test | `backend-dev-flow` | `bun test packages/shared/src/forecast/settings/settings.schema.test.ts` (fails first) | – |
| T2 | fe | FE | components | `apps/web/src/features/forecast/settings/components/{group-member-card,bootstrap-member-row,group-member-editor,group-list}.tsx` + tests | `frontend-dev-flow` | `bun run --cwd apps/web test:ui src/test/forecast/settings` (fails first) | T1 |

## Execution Context

- Plan approved: user, 2026-12-08 ("hide dulu saja semua alert tersebut dan lanjutkan fixed")
- Execution mode: 1
- Transport: inline
- Main executor: claude:opus-5.5
- Code reviewer: PENDING (user decides at the end stop)
- Review cap: 5
- Finish: stop before push
- Team mode: team
- Positions: SA=mikaeladityan; ARC=mikaeladityan; BE=mikaeladityan; FE=mikaeladityan; QA=mikaeladityan

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

QA report: n/a — Bug tier, UI hide and bound widening.

Lessons: pending
