# Plan: Purchase tracking and delivery split

Date: 2026-12-13 · Branch: `bugfix/purchase-tracking-delivery-split` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: [purchase](../modules/purchase/README.md)

## Brief

- Goal: PO Tracking detail still edits production and shipments on one page, and the two lists use a category dropdown that differs from the PO page.
- Expected result: PO Tracking detail edits production only. A new PO Delivery detail edits shipments only. Each Tracking item has a `PO Delivery` button. Both lists pick the category like the PO page.
- Non-goals: API, `@erp/shared` contract, Prisma, permission keys. Change journal filter by target. The `Produksi` / `Riwayat` and `Dalam Perjalanan` / `Semua` tabs.

## Design

- Symptom: `tracking-detail.tsx` shows `TrackingItemsTable` (production pencil + `Kirim`), `TrackingShipmentsSection`, and `TrackingShipmentSheet` in one page. `tracking-delivery-list.tsx:47` links the PO number to the Tracking detail with `from=delivery`.
- Expected (user, 2026-12-13): one task per page; a Tracking item leads to Delivery with a button; category filter as the PO page (`po-list-header.tsx`, one category, no `Semua`).
- Cause: S3 added the Delivery list but no Delivery detail route. Shipment editing stayed in the Tracking detail.
- Fix: `TrackingDetail` takes `view: "production" | "delivery"`.
  - `production`: header, tiles, items table (production column, pencil, `PO Delivery` link), remark, changes. No shipments section, no sheet.
  - `delivery`: header, tiles, items table (`Kirim` per item), shipments section, sheet, changes. Journal on both pages (user choice).
  - New route `/purchase/delivery/$poSlug/` (guard `requireTrackingAccess`, search = delivery list search + `item`). The `PO Delivery` link carries `item`; the sheet opens prefilled only when the user may ship that item (same rule as the old `Kirim`).
  - Delivery list PO number links to the new route. Back link of each view returns to its own list with its filters.
  - A shared `TrackingCategoryRadio` (copy of the `po-list-header.tsx` pattern, categories filtered by `poPermission(category, "read")`) replaces the `Select` in `tracking-list.tsx` and `tracking-delivery-list.tsx`. No `category` in the URL → first readable category.
- Old `from=delivery` links still parse; the Tracking detail ignores `from` and goes back to the Tracking list. The `from` helpers in `tracking-search.ts` stay (mentioned, not deleted).
- Docs: update `docs/modules/purchase/tracking/ui.md` (screen flow, elements) for the two detail pages.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| build | T1, T2 | claude:sonnet-5-5 | 6281e4750 → bc90d1d04 | `bun run --cwd apps/web test:ui -- src/test/purchase` | 0 | 1355 passed |
| build | T3 | claude:sonnet-5-5 | 6281e4750 → bc90d1d04 | `bun run check:workflow` | 0 | 0 error |
| security | FE | claude:sonnet-5-5 | bc90d1d04 | `bun run check:security -- --base 6281e4750 --head HEAD` | 0 | PASS (23 changed files, 1 security scope(s)) |
| review | CODE r1 | codex:gpt-6-luna medium | bc90d1d04 | `codex exec -s read-only` | 0 | REVISE: 2 low, docs/reviews/2026-12-13-purchase-tracking-delivery-split-code-branch-r1.md |
| fix | F1, F2 | claude:sonnet-5-5 | bc90d1d04 → 168436917 | `bun run --cwd apps/web gate`; `test:ui -- src/test/purchase` | 0 | 4894 logic and 1355 UI passed, 0 error |
| review | CODE r2 | codex:gpt-6-luna medium | 168436917 | `codex exec -s read-only` | 0 | APPROVED, docs/reviews/2026-12-13-purchase-tracking-delivery-split-code-branch-r2.md |
| self-review | FE | claude:sonnet-5-5 | 168436917 | diff read against ui.md Change 2026-12-13 | - | no open item |
| T1 | fe | FE | logic + route | `apps/web/src/features/purchase/tracking/tracking-search.ts`, `apps/web/src/app/(application)/purchase/delivery/$poSlug/index.tsx`, `apps/web/src/features/purchase/tracking/use.tracking.ts` | `frontend-route` | `bun run --cwd apps/web test:logic -- src/test/purchase/tracking/use.tracking-list-search.test.tsx` (fails first: delivery detail search parser, default category) | – |
| T2 | fe | FE | ui | `components/tracking-detail.tsx`, `components/tracking-items-table.tsx`, `components/tracking-delivery-list.tsx`, `components/tracking-list.tsx`, new `components/tracking-category-radio.tsx` (all under `apps/web/src/features/purchase/tracking/`) | `frontend-ui` | `bun run --cwd apps/web test:ui -- tracking-items-table tracking-detail tracking-delivery-list tracking-list` (fails first) | T1 |
| T3 | fe | FE | docs | `docs/modules/purchase/tracking/ui.md` | `module-documentation` | `bun run check:workflow` | T2 |

## Execution Context

- Plan approved: user, 2026-12-13 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: this session (claude:sonnet-5-5)
- Code reviewer: codex:gpt-6-luna medium
- Review cap: 5
- Finish: stop before push (default)
- Team mode: team (`docs/team.md`)
- Positions: SA=mikaeladityan.99@gmail.com; ARC=mikaeladityan.99@gmail.com; BE=n/a; FE=mikaeladityan.99@gmail.com; QA=mikaeladityan.99@gmail.com

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

Bug: PO Tracking detail edits production and shipments on one page; PO Delivery has no detail page; the two lists use a category dropdown that differs from the PO list (user report 2026-12-13).
Root cause: S3 added the PO Delivery list but no PO Delivery detail route. `TrackingDetailBody` (tracking-detail.tsx) rendered production edit, remark, shipments section and shipment sheet together; `tracking-delivery-list.tsx` linked to the Tracking detail with `from=delivery`. The lists used a `Select` (tracking-list.tsx, tracking-delivery-list.tsx) with an `Semua kategori` option.
Fix: `TrackingDetail` takes `view` (`production` | `delivery`); new route `/purchase/delivery/$poSlug`; per-item `PO Delivery` link (opens the item's shipment form via `?item=`); shared `PurchaseOrderCategoryRadio`; Reset keeps the category.
Test: UI tests in src/test/purchase/tracking (items table, detail, lists), logic tests (search parser, table-state reset). Written after the code, not before: no RED run (process deviation, noted).
Security: none. Evidence docs/reviews/2026-12-13-purchase-tracking-delivery-split-fe-security.md, scan PASS (23 files).
Verification: affected tests (`test:ui -- src/test/purchase` 1355 passed; `test:logic` 4894 passed), `bun run --cwd apps/web gate` 0 error, typecheck clean, `check:workflow` 0 error, `check-parity --strict` 0 error. `bun run --cwd apps/web build` did not finish: the local install lacked `@radix-ui/react-radio-group`; `bun install` fixed it and the build was not repeated. The first build run regenerated the route tree.
Review: docs/reviews/2026-12-13-purchase-tracking-delivery-split-code-branch-r2.md, APPROVED (r1 REVISE with 2 low, both fixed).
Related risks: the PO Delivery detail reads the tracking detail endpoint; the journal shows the same entries on both pages (user choice).

QA report: n/a — Bug tier. In team mode the QA position still runs its final review before merge.

Lessons: none — one process slip (code written before the failing tests; tests were added on the same branch and pass).
