# Plan: PO list tab "Ordered" shows items only (port of #1247 to staging)

Date: 2026-12-31 · Branch: `feature/po-ordered-tab-item-only` (flow §2.0) · Tier: Fast · Job: feature
Modules: [purchase/draft-po-management](../modules/purchase/draft-po-management/ui.md), [purchase/termin-tracking](../modules/purchase/termin-tracking/README.md)

## Brief

- Goal: Kujangga's user asked to remove the "Per PO" choice for ordered POs (PR #1247, 2026-12-31). #1247 changed the old tab "Terbuka" on `main` by mistake; `staging` has the tabs Draft, Waiting Approval, Revision, Ordered, Cancelled. This plan gives `staging` the same intent.
- Expected result: the tab "Ordered" always lists PO items. It keeps the status choice ("Dipesan", "Sebagian Diterima", "Diterima") and shows no view toggle. A stored "Per PO" preference does not apply on this tab. The tab "Cancelled" keeps "Per PO" / "Per Item" and the stored preference. The other tabs do not change.
- Non-goals: no API, `@erp/shared`, or permission change.

## Design

Copy the #1247 approach to the `staging` code (`git show 1941b144a8` is the reference, not a cherry-pick):
- `po-view-mode.ts`: one helper returns the view of a tab; "ordered" returns `item`. The page (`components/index.tsx`) and the route loader (`app/(application)/purchase/po/index.tsx`) both use it, so the loader starts no unused document feed.
- `components/index.tsx`: no `viewToggle` on the tab Ordered; the status `Select` stays.
- `showEstimate` ("Estimasi Selesai" per PO on the Ordered table and cards) loses its only caller; remove it with its tests, as #1247 did. The item table keeps "Estimasi Tiba" per item.
- Old links `scope=open` keep landing on Ordered (item view).
- Docs: the Ordered rows of `docs/modules/purchase/*/ui.md` that name the view toggle or "Estimasi Selesai" per PO.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | ui | `apps/web/src/features/purchase/po/po-view-mode.ts`, `components/{index,po-infinite-lists,po-list-table,po-list-card}.tsx`, `apps/web/src/app/(application)/purchase/po/index.tsx`, tests under `apps/web/src/test/purchase/po/` | `frontend-ui`, `frontend-testing` | `bun run --cwd apps/web test:logic src/test/purchase/po` and `test:ui src/test/purchase/po` (fail first) | – |
| T2 | docs | FE (orchestrator) | docs | `docs/modules/purchase/` rows of the Ordered tab | `module-documentation` | `git diff --stat` | T1 |

## Execution Context

- Plan approved: user, 2026-12-31 (Plan stop, flow §5); scope: the whole Ordered tab is item-only (user answer)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: orca; orchestrator claude:opus
- Main executor: claude:sonnet (Orca worker, T1); T2 docs by the orchestrator
- Code reviewer: codex:gpt-6-luna high (read-only)
- Review cap: 2
- Finish: push + PR + merge into staging after ci-ok (user, Plan stop answer)
- Team mode: team (`docs/team.md`)
- Positions: SA=n/a; ARC=n/a; BE=n/a; FE=Mikael; QA=Mikael

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| launch | T1 | claude:sonnet | 675b072b4 | Orca `worker-start` (dispatch ctx_f227f12723e6), spec /tmp/po-draft-deadline/specs/ordered-t1.md | – | – |
| build | T1 | claude:sonnet | 675b072b4 → fa3ca9e19 | `test:logic src/test/purchase/po`; `test:ui src/test/purchase/po`; web gate | 0 | RED: 7 logic and 14 UI failures; GREEN: logic 1439 passed, UI 1623 passed, gate 8301 passed. Removed tests: only `showEstimate` ("Estimasi Selesai") and "Semua" cases (worker report §4) |
| security | T1 | claude:sonnet | fa3ca9e19 → ceba2d215 | `check:security` | 0 | `docs/reviews/2026-12-31-po-ordered-tab-item-only-fe-security.md` |
| accept | T1 | claude:opus | ceba2d215 | read the diff and the report | – | Accepted worker points 3 (DS-G06: the item list had one empty text) and 4 (`po-status-radio.tsx` lost its only caller) as fix 1. No lesson: found in the orchestrator check, not by a failure |
| build | T1 fix 1 | claude:sonnet | ceba2d215 → c252d3d3e | `test:ui src/test/purchase/po`; web gate | 0 | RED: 4 new tests failed; GREEN: UI 1623 passed; filtered empty state "Tidak ada item PO yang cocok" + "Reset filter"; `po-status-radio` and its test removed |
| security | T1 fix 1 | claude:sonnet | c252d3d3e → 15ebea51b | `check:security` | 0 | evidence `Re-review:` updated |
| docs | T2 | claude:opus | 15ebea51b → this commit | `git diff --stat` | 0 | draft-po-management README BR2, AC20 and ui.md rows; simplify BR3 and ui.md rows; termin-tracking BR14, AC16, AC17, api.md |
| review r1 | T1, T2 | codex:gpt-6-luna high | b8735f11f | 2 read-only slices (code, tests), `codex exec -s read-only` | 0, 0 | code APPROVED (1 low); tests CHANGES_REQUESTED (1 low, no high or medium) |
| disposition r1 | – | claude:opus | b8735f11f → this commit | – | – | r1-code-F1 (low, `simplify/ui.md:146` still names "Per PO" for Ordered): accepted, row reworded. r1-tests-F1 (low, "no test keeps Batas Ordered or Estimasi Tiba"): rejected with evidence: `po-process-deadline.test.tsx:92-107` asserts the column on Draft, Waiting Approval, Revision and its absence on Ordered and Cancelled; `po-item-view-table.test.tsx:108` asserts the item ETA value. No lesson: a reviewer claim refuted by existing tests |
| review r2 | T1, T2 | codex:gpt-6-luna high | 0c85fa728 | read-only delta review of b8735f11f..0c85fa728 and the r1 dispositions | 0 | APPROVED: r1-code-F1 fixed; the r1-tests-F1 rejection holds |
| live QA | T1 | claude:haiku | 0c85fa728 | Orca browser split pane, clone `flamboyan_pdd_qa` (item lines set on 10 PO in the clone only), 368 px viewport | – | BB-1 Ordered with stored "Per PO": "Item PO (7)", no toggle, "Dipesan"; BB-2 "Sebagian Diterima" 10, "Diterima" 6, no "Semua"; BB-3 Cancelled keeps "Per PO" / "Per Item"; BB-4 `scope=open` opens Ordered items; BB-5 "Tidak ada item PO yang cocok" + "Reset filter" restores 7; BB-6 Draft not checked (no draft in the clone; unchanged tab, covered by `po-process-deadline.test.tsx:92`). Screenshots checked by the orchestrator. The desktop item table is the unchanged `PurchaseOrderItemViewTable` of the Cancelled item view |
| verify | – | claude:opus | 0c85fa728 | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui`; `bun run check:bun`; `bun scripts/check-parity.ts --strict` | 0 each | logic 655 files / 8301 passed, 6 skipped; UI 536 files / 8120 passed; parity 0 error |

## Record

QA report: n/a — Fast tier (`docs/qa/README.md` → When a report is required); live browser QA in the ledger.

Lessons: no lesson. The worker raised the empty state and the unused component itself; the rejected review finding had test evidence.
