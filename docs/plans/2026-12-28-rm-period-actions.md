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
| task | T1 | codex:gpt-6 | 65ad6cfdec → 5548341d1e | `bun run --cwd apps/web test:ui src/test/forecast/rm` | 0 | 380 tests passed. Four new cases failed before the change. Checked all four permission combinations and the Master RM regression. |
| task | T2 | codex:gpt-6 | 5548341d1e → d5576ef1cf | `bun run --cwd apps/web test:ui src/test/components/table` | 0 | 72 tests passed. The preview test failed before implementation. Motion uses the Web Animations API and keeps native drop targets. |
| self-review FE | T3 | codex:gpt-6 | d5576ef1cf → 6535f6309c | Check Chrome, grants, focus and responsive layout. | PASS, 0 high or medium | Fixed focus return after dialog dismissal. Extracted the period toolbar after the page exceeded 400 lines. |
| security | T3 | codex:gpt-6 | 6535f6309c | frontend-security-review | PASS, 0 high or medium | [Security review](../reviews/2026-12-28-rm-period-actions-fe-security.md) |
| task | T3 | codex:gpt-6 | 6535f6309c → f26366152b | `bun run check:security` from the staging merge base | 0 | 51 changed files, one security scope. No open findings. |
| verify | T3 | codex:gpt-6 | 6535f6309c | `bun run --cwd apps/web gate`, `check`, `test:ui --maxWorkers=2` | 0 | 8,031 logic tests, 13 architecture tests and 7,701 UI tests passed before the T2 correction. |
| task | T2 correction | codex:gpt-6 | 1cf1b485ed → 715aa9100d | `bun run --cwd apps/web test:logic src/test/components/table/use-column-pinning.test.ts` | 0 | The hook previously marked stale pins ready when defaults arrived. [L675](../lessons/L675-mounted-table-default-pins.md). All 18 hook tests and 452 targeted UI tests passed. |
| verify | T2 correction | codex:gpt-6 | 715aa9100d → 5969224f2e | Web gate, full UI suite, strict parity, position checks and security scan | 0 | 8,032 logic, 13 architecture and 7,701 UI tests passed. Security passed for 54 files. |

## Record

The same session verified the unchanged web source at fdcbcdb586. All 8,031 logic and 7,694 UI tests passed.
The targeted baseline passed 445 tests. Only documentation changed between that verification and this approval.
QA report: n/a — Fast frontend change.

Chrome used an isolated local profile and a seeded API with business writes blocked. The FFO display used a simulated seven-month horizon.
The header menu and Escape worked at 320, 390, 768, 1024 and 1536 px. Both dialogs returned focus during selection.
Checked the trigger for FFO, FP Import, FP Local and Kertas Tester. Local evidence stays under `.design-board/qa/rm-motion/`.
The default right order was Qty WO, Priority and Detail. Reordering Net Stock and Needs Buy animated both headers and body cells.
Escape left the saved order intact. Pinning, release, reload, reset and reduced motion passed. No period write ran against business data.

The final web check passed TypeScript with the 8192 MB heap limit. The seven pre-existing F003 warnings remain.
The UI suite ran 523 files in 905.34 seconds. The starting one-minute host load was 17.45.
The canonical greps included shared UI. Bun 1.4.5, strict parity, branch, position and security checks passed.
The route tree stayed clean. No route, dependency or configuration changed. The build and dependency audit did not apply.
SAP Fiori differences: no new deviation identified for the scoped controls. The menu opens a dialog. The confirmation stays in its footer.
The FE hand-off stops before push. No GitHub issue was created.

### T2 correction — defaults on a mounted table

The December 28 screenshots showed Qty WO and Priority without right pins. The active local FP Import tab confirmed this at 90% zoom.
The regression test reproduced an empty saved list when a mounted table gained defaults. Readiness now includes the default configuration.
The existing empty preference cannot distinguish a stale write from an intentional release. We restored only the two requested pins in this browser.
The live page retained both right pins, Detail and the custom middle order after reload. No table reset or business write ran.
The final UI suite passed 523 files with two workers in 1,095.53 seconds. The starting one-minute host load was 15.44.
