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

## Record

QA report: PENDING

Lessons: PENDING
