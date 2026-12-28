# Plan: RM recommendation period actions and column motion

Date: 2026-12-28 · Branch: `feature/responsive-rm-recommendations` · Tier: Fast · Job: feature
Modules: [Forecast RM](../modules/forecast/recommendation-responsive/README.md)

## Brief

- Planners need direct access to period actions from the RM recommendation list.
- Show one control next to the month selector for FFO, FP Import, FP Local and Kertas Tester.
- Restore smooth column dragging and pin transitions. Preserve the approved [WO defaults and reset](2026-12-28-rm-column-reset.md).
- Keep existing permissions, dialogs, mutations, Master RM, Sementara and unrelated grids unchanged.

## Design

- `rm-forecast.read.shared.ts` returns a filtered page without the monthly lock state. Both actions cover the whole month.
- Place one secondary action beside the month in the [list header](../modules/forecast/recommendation-responsive/ui.md). Wrap on small screens and retain it during selection.
- Follow the SAP Fiori Menu Button guidance. With both grants, show `Finalisasi` with a chevron and the two period actions.
- With one grant, open that action directly. With neither grant, hide the control. Keep confirmation in the existing dialog footer.
- Remove Finalize and Unfinalize from Pengaturan in responsive mode. Keep Run Forecast under its existing conditions.
- `data-table-grid.tsx:208` bypasses Motion for the responsive grid. The native drop changes the order abruptly.
- Restore live drag feedback and animate displaced columns on reorder, pin and release. Respect reduced motion and avoid animating initial layout or resize.
- Keep cross-side drops, keyboard actions, the 200 px guard, saved layouts, monthly groups and report order.
- Default right order remains Qty WO, Priority, Detail. Only Detail stays fixed right. Preserve fixed left anchors and explicit releases.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | ui | `apps/web/src/features/forecast/rm/components/{index,planning-toolbar,rm-filter-row}.tsx`, `apps/web/src/test/forecast/rm/components/index.test.tsx` | frontend-design, frontend-ui, frontend-testing | DS-B02, DS-L05, DS-L07, FA01. Run `bun run --cwd apps/web test:ui src/test/forecast/rm`. Check desktop and phone layouts with browser approval. | – |
| T2 | fe | FE | ui | `apps/web/src/components/ui/table/` grid, pin and motion code, `apps/web/src/test/components/table/`, RM list tests | frontend-ui, frontend-testing | FU03, FU05, DS-L05. Run RM and table component tests. Check real dragging, both pin directions, reset, reload, fixed anchors and reduced motion in Chrome. | T1 |
| T3 | fe | FE | self-review | `docs/reviews/2026-12-28-rm-period-actions-fe-security.md`, this plan | frontend-security-review, frontend-verify | Check all four grants, selection mode, focus return and confirmation paths. Run the web gate, UI tests and security check. Record evidence and hand off. | T2 |

## Execution Context

- Plan approved: user, 2026-12-28. Local browser checks authorized.
- Execution mode: 1 (after the Plan stop)
- Transport: inline
- Main executor: codex:gpt-6
- GitHub tracking: no
- Code reviewer: none
- Review cap: 2
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

The same session verified the unchanged web source at fdcbcdb586. All 8,031 logic and 7,694 UI tests passed.
The targeted baseline passed 445 tests. Only documentation changed between that verification and this approval.
QA report: n/a — Fast frontend change.
