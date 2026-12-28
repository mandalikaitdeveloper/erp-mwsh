# Plan: RM recommendation pins and column reset

Date: 2026-12-28 · Branch: `feature/responsive-rm-recommendations` · Tier: Fast · Job: feature
Modules: [Forecast RM](../modules/forecast/recommendation-responsive/README.md)

## Brief

- Give planners more room for monthly comparisons on the four responsive RM recommendation lists.
- Allow independent release of Qty WO and Priority. Provide direct recovery from a customized layout.
- Preserve the period actions, Master RM, Sementara, other tables, data and permission rules.

## Design

- The user revised [E4](../modules/forecast/recommendation-responsive/ui.md) on December 28. Keep selection, SKU and Nama fixed left. Keep Detail fixed right.
- Findings: `recommendation-columns.tsx:139,280` locks all six columns. `use-column-pinning.ts:84–115` already supports saved, removable default pins.
- Default the right side to Qty WO, Priority and Detail. Keep both released columns visible and movable in the center.
- Save user changes across reloads. Preserve existing optional pins, safe fitting, the 200 px center and chronological monthly groups.
- Place `Reset tampilan tabel` beside `Muat ulang` in Pengaturan. Reuse the column reset in `data.tsx:403–409` and `column-settings.tsx:112–116`.
- Restore default order, visibility and pins. Clear the warning. Keep filters, period, horizons, selection, data and density unchanged.
- Keep the current report order on initial display and reset. Keep explicit column customization consistent with export rules.
- Coverage: Test both release orders, repinning, reload, reset, resizing and report output. Keep other table consumers unchanged.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | ui | `apps/web/src/features/forecast/rm/components/{index,recommendation-columns,rm-filter-row}.tsx`, `apps/web/src/components/ui/table/{data,column-settings}.tsx`, corresponding tests in `apps/web/src/test/{forecast/rm/components,components/table}/` | frontend-design, frontend-ui, frontend-testing | DS-L05, DS-L07, FU01, BR6, BR7. Run `bun run --cwd apps/web test:ui src/test/forecast/rm src/test/components/table`. Check both WO columns, pinned anchors, saved preferences and default CSV and print order. | – |
| T2 | fe | FE | self-review | `docs/reviews/2026-12-28-rm-column-reset-fe-security.md`, this plan | frontend-security-review, frontend-verify | Check scope, security, web gate and UI suite. With approval, inspect seven months, reset and reload on desktop and resize to cards. Record evidence and hand off to the user. | T1 |

## Execution Context

- Plan approved: user, 2026-12-28 (Plan stop, local browser checks authorized)
- Execution mode: 1 (after the Plan stop)
- Transport: inline
- Main executor: codex:gpt-6
- Code reviewer: none
- Review cap: 2
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

Baseline at 642c4dbb4a passed all 443 tests in 43 RM and table files. Local browser checks may use the PR environment.

QA report: n/a — Fast frontend change.
