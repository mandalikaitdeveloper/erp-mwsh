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
- Code reviewer: codex:gpt-6-luna medium (user, 2026-12-08)
- Review cap: 5
- Finish: stop before push
- Team mode: team
- Positions: SA=mikaeladityan; ARC=mikaeladityan; BE=mikaeladityan; FE=mikaeladityan; QA=mikaeladityan

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

Bug: FG Grouping showed many alerts (`FG_NOT_ELIGIBLE`, `EDAR_TOTAL_NOT_100`, `ACUAN_TOTAL_NOT_100`);
some groups showed "Detail grup gagal dimuat." and failed to save.
Root cause: Forecast Others writes `safety_percentage` up to 999.99 to the same param row
(`apps/api/src/modules/application/forecast/internal/forecast.mutation.shared.ts:488`); the group,
FG option, and history contracts capped it at 200 (`packages/shared/src/forecast/settings/group.schema.ts:33-47`
before the fix). The web client parses the group response with that schema. Evidence: route test
below, RED output `too_big … maximum 200` at `data.members[0].safety_percentage`.
The alerts are warnings only; hiding them is a user decision (2026-12-08), not a defect fix.
Fix: shared `FORECAST_MEMBER_PERCENTAGE_MAX = 999.99` for group, FG option, and history member
percentages; web inputs follow (`9dbf4ff9f`, `ed20ef8e6`, `666a69914`). The diagnostics panel, the
warning badge, and the "Tidak eligible" label are removed from the screen (`ed20ef8e6`).
Test: `settings.routes.test.ts` → "reads and updates a group whose member safety is above 200";
`settings.schema.test.ts` → "group detail and FG option responses accept a member percentage above 200";
web `group-member-card`, `group-workspace`, `group-list` tests. Each failed before the fix, passes after.
Verification: shared gate exit 0 (2334 pass); `bun run --cwd apps/api test src/test/forecast/settings/`
200 pass; web `test:ui src/test/forecast/settings` 253 pass, `test:logic src/test/forecast/settings`
136 pass; parity strict 0 error. API and web gates: pending.
Security: none — checked: route permissions and field checks unchanged, bound within the
`Decimal(5,2)` column, UI-only removal; `check:security` PASS (16 changed files, 1 security scope).
Evidence: `docs/reviews/2026-12-08-forecast-group-alerts-security.md`.
Review: pending (codex:gpt-6-luna medium).
Related risks: the eligibility rule is unchanged, so a `NEW_LAUNCHING` FG still cannot join a
group (400 "Finish Good tidak eligible"); a group of an OPEN Prodev Projection still returns 409.
The Forecast Others schema keeps its own literal 999.99.

QA report: n/a — Bug tier, UI hide and bound widening.

Lessons: L504
