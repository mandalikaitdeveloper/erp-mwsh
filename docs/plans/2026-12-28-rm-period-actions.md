# Plan: RM recommendation period actions

Date: 2026-12-28 · Branch: `feature/responsive-rm-recommendations` · Tier: Fast · Job: feature
Modules: [Forecast RM](../modules/forecast/recommendation-responsive/README.md)

## Brief

- Planners need direct access to period actions from the RM recommendation list.
- Show one control next to the month selector for FFO, FP Import, FP Local and Kertas Tester.
- Keep existing permissions, dialogs, mutations, Master RM and Sementara unchanged.

## Design

- Findings: `planning-toolbar.tsx:104` groups both actions with Run Forecast. `rm-filter-row.tsx:189` places them in Pengaturan.
- The RM list returns a filtered page without a period lock state (`rm-forecast.read.shared.ts:310`). Both writes affect the entire month.
- Use the [list report](../modules/forecast/recommendation-responsive/ui.md) header in `index.tsx`. Allow wrapping on narrow screens. Keep the selection toolbar independent.
- With both grants, show an outline `Kelola Periode` button and a shared DropdownMenu with `Finalize Periode` and `Unfinalize Periode`.
- With one grant, show its action directly. With neither grant, hide the control.
- Reuse the existing dialogs and default month and year. Opening the control must never submit a write.
- Remove both actions from Pengaturan. Keep Run Forecast there under its existing conditions.
- Coverage: Check all four permission combinations, selection mode, keyboard focus, confirmation and the Master RM regression.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | ui | `apps/web/src/features/forecast/rm/components/{index,planning-toolbar,rm-filter-row}.tsx`, `apps/web/src/test/forecast/rm/components/index.test.tsx` | frontend-design, frontend-ui, frontend-testing | DS-B02, DS-L05, DS-L07, FA01. Run `bun run --cwd apps/web test:ui src/test/forecast/rm`. Check desktop and phone layouts with browser approval. | – |
| T2 | fe | FE | self-review | `docs/reviews/2026-12-28-rm-period-actions-fe-security.md`, this plan | frontend-security-review, frontend-verify | Check permission visibility and unchanged confirmation paths. Run the web gate, UI tests and security check. Record evidence and hand off to the user. | T1 |

## Execution Context

- Plan approved: PENDING
- Execution mode: 1 (after the Plan stop)
- Transport: inline
- Main executor: PENDING
- Code reviewer: none
- Review cap: 2
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

Verification pending.
