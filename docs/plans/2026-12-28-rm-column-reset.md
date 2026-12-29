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
- GitHub tracking: no
- Team mode: team
- Positions: SA=n/a; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| task | T1 | codex:gpt-6 | 2caeb087b0 → fdcbcdb586 | `bun run --cwd apps/web test:ui src/test/forecast/rm src/test/components/table` | 0 | 445 tests in 43 files. The new cases first failed on the fixed WO pins. |
| self-review FE | T1 | codex:gpt-6 | fdcbcdb586 | Inspect the grid, toolbar, saved layouts and reports. Run Chrome on the local seed. | PASS, 0 high or medium | The seven-month series fits after both releases. Keyboard reset restores the grid. |
| security | T2 | codex:gpt-6 | fdcbcdb586 | frontend-security-review | PASS, 0 high or medium | [Review and coverage](../reviews/2026-12-28-rm-column-reset-fe-security.md) |
| task | T2 | codex:gpt-6 | fdcbcdb586 → c88037a0a6 | `bun run check:security` from the staging merge base | 0 | 49 changed files, one security scope. No open findings. |
| verify | T2 | codex:gpt-6 | fdcbcdb586 → 9d84d9b6c6 | `bun run --cwd apps/web gate` and `bun run --cwd apps/web test:ui --maxWorkers=2` | 0 | 13 architecture, 8,031 logic and 7,694 UI tests passed. Later commits contain evidence only. |

## Record

Baseline at 642c4dbb4a passed all 443 tests in 43 RM and table files. The original frontend passed the architecture, type and logic checks.

Chrome used an isolated profile and a seeded local API. The test supplied a seven-month FFO horizon and blocked business writes.
The grid measured 1,230 px. Needs Buy measured 650 px. The 200 px center guard rejected the extra pin with all defaults present.
Releasing Qty WO and Priority allowed the pin. Reset cleared the warning and restored MOQ, column order, pins and horizontal position.
The page stayed within the viewport at 320, 390, 767, 768, 1023, 1024 and 1536 px.
Selection survived moving Qty WO and switching to cards. The selection toolbar replaces Settings until the planner clears the selection.
After deselection, reset preserved compact mode and the URL. The restored right pins survived a reload.
Local screenshots are in `.design-board/qa/rm-column-reset/`. No screenshot or seed credential enters Git.

The frontend gate passed with the 8192 MB heap limit. The seven F003 warnings match the baseline. TypeScript passed.
The UI suite passed in 849.42 seconds across 523 files. The starting one-minute host load was 13.54.
The canonical greps included shared UI and found no hits. The tracked route tree stayed clean.
Bun 1.4.5, strict parity, branch protection, position checks and the security scan passed.
The position check used Apple Git 2.50.1 because Git 2.34.1 lacks the required merge-tree options.
No route, configuration, dependency or API contract changed. The build and dependency audit did not apply.
The local FE hand-off stops before push. No GitHub issue was created.

QA report: n/a — Fast frontend change.
