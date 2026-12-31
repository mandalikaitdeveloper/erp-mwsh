# Plan: PO list tab "Terbuka" shows items only

Date: 2026-12-31 · Branch: `feature/po-open-tab-item-only` (flow §2.0) · Tier: Fast · Job: feature
Modules: [purchase/simplify](../modules/purchase/simplify/README.md), [purchase/flow-simplify](../modules/purchase/flow-simplify/ui.md), [purchase/termin-tracking](../modules/purchase/termin-tracking/README.md)

## Brief

- Goal: remove the "Per PO" choice for ordered POs on `/purchase/po` (user, 2026-12-31).
- Expected result: "Terbuka" always lists PO items. It keeps the status choice "Dipesan" / "Sebagian Diterima" and has no view toggle.
- "Selesai" and "Dibatalkan" keep "Per PO" / "Per Item" and the stored preference. The other tabs do not change.
- Non-goals: no API, `@erp/shared`, or permission change. The API keeps `estimated_completion_date`.

## Design

- One helper in `po-view-mode.ts` returns the view of a tab. The page and the route loader both use it.
- "Terbuka" returns `item` and ignores a stored "Per PO". The loader then starts no unused document feed.
- "Terbuka" opens on "Dipesan". The user selects "Sebagian Diterima" to see those items.
- "Terbuka" loses "Total" per PO, the "Perlu Koreksi" badge, the narrow-screen cards, and "Estimasi Selesai" (accepted by the user).
- The item table keeps "Estimasi Tiba" per item. "Perlu Koreksi" stays in the tab "Semua".
- `showEstimate` then has no caller, so T1 removes it with its tests. This retires the display part of BR14.

Coverage: view rule, loader, toggle visibility, and stored preference by tests; layout by visual check.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | ui | `apps/web/src/features/purchase/po/po-view-mode.ts`, `apps/web/src/features/purchase/po/components/{index,po-infinite-lists,po-list-table,po-list-card}.tsx`, `apps/web/src/app/(application)/purchase/po/index.tsx`, `apps/web/src/test/purchase/po/` | `frontend-design`, `frontend-ui`, `frontend-testing` | Fails first: "Terbuka" with a stored "Per PO" shows items, no toggle, and no document feed; "Selesai" keeps the toggle. `bun run --cwd apps/web test:logic src/test/purchase/po`; `bun run --cwd apps/web test:ui src/test/purchase/po --maxWorkers=2` | – |
| T2 | docs | ARC | docs | `docs/modules/purchase/simplify/{README,ui}.md`, `docs/modules/purchase/flow-simplify/ui.md`, `docs/modules/purchase/termin-tracking/{README,ui,api}.md`, `docs/prd/README.md` | `module-documentation` | BR3, BR14, AC16, AC17, and the screen rows match T1; `bun run check:workflow` | T1 |
| T3 | qa | QA | review, hand-off | `docs/reviews/`, `docs/qa/` | `frontend-security-review`, `frontend-verify` | Fast security evidence, `frontend-verify`, QA sign-off; hand-off to the user | T2 |

## Execution Context

- Plan approved: user, 2026-12-31 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline
- Main executor: claude:claude-opus-5-6
- Code reviewer: none
- Review cap: 5
- Finish: push + draft PR (user, 2026-12-31)
- Team mode: team
- Positions: SA=n/a; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=Kujangga

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| build | T1 | claude:claude-opus-5-6 | `e350026f1` → `61ea4a961` | `test:logic src/test/purchase/po`; `test:ui src/test/purchase/po` | 0 | RED 9 logic and 7 UI tests failed; GREEN 817 logic tests; 686 UI tests in `components/` |
| build | T2 | claude:claude-opus-5-6 | `61ea4a961` → `17a0ab18e` | `bun run check:workflow` | 0 | 0 error |
| self-review FE | T1 | claude:claude-opus-5-6 | `a40ee58cc` | `check:security` | 0 | PASS; `docs/reviews/2026-12-31-po-open-tab-item-only-fe-security.md` |
| self-review ARC | T2 | claude:claude-opus-5-6 | `17a0ab18e` | – | – | BR3, BR14, AC16, AC17 and the screen rows match T1 |
| verify | T3 | claude:claude-opus-5-6 | `a40ee58cc` | `check:conventions`, `verify-greps.ts`, `typecheck`, `check:arch`, `build` | 0 | 0 error, 3 F003 warnings; no grep hit; 11 arch tests pass; build green |
| skipped | T3 | – | – | full `test:logic`, full `test:ui`, browser | – | Low memory on this machine; CI runs the full suites. The user skipped the browser check (2026-12-31) |

## Record

Tests removed with `showEstimate`: `po-list-table.test.tsx`, `po-infinite-lists.card.test.tsx`, and the BR14 cases in two other files.

QA report: n/a — the user skipped the browser check (2026-12-31); no QA sign-off exists

Lessons: none — no mistake or incident
