# Plan: Purchase order list item rows

Date: 2026-12-31 · Branch: `feature/po-draft-wa-item-list` · Tier: Fast · Job: feature
Modules: [Purchase](../modules/purchase/README.md)

## Brief

- Goal: Show the items of a PO in the list without a dialog, as the "Materials" button of the BOM list does.
- Expected result: In the tabs Draft, Waiting Approval, and Revision, "<n> item" opens an item table below its row.
- Non-goals: No API, permission, or query change. The tabs Ordered and Cancelled and the cards below 1024 px keep the item dialog.

## Design

- Today the column "Item" opens `PurchaseOrderItemsDialog` (`po-list-table.tsx`). The BOM list uses `renderSubComponent` of `DataTable` (`recipe-table.tsx`).
- Add one prop to `PurchaseOrderListTable`. The three tabs set it from `index.tsx` through `PurchaseOrderInfiniteDocumentList`.
- The button shows "<n> item" and a chevron that turns when open. It sets `aria-expanded`. Several rows can stay open.
- The panel reuses the compact table of the PO detail (`Summary` in `po-detail-items.tsx`): Item, Estimasi Tiba, Jumlah Pesan, Harga Satuan, Subtotal. It has no row action.
- The panel calls `usePurchaseOrderDetail` only when it opens. Reuse the loading, error ("Coba lagi"), and empty states of the dialog.
- User follow-up, 2026-12-31: the panel also shows the column "Qty Manual" and the totals of the old dialog: Subtotal, each charge, Tagihan supplier, Total kas keluar. The PO detail stays the same.
- User follow-up, 2026-12-31: the panel is too tall. Show the totals side by side in one strip below the items. Put the SKU on the line of the name, drop the item icon, and use a wider column "Qty Manual".
- An account without the read key sees the plain count, as today. Keep the panel inside the visible table width when the columns scroll.
- `DataTable` renders every loaded row when rows can expand. The BOM list has the same behavior.
- Update the column "Item" in [PO list](../modules/purchase/draft-po-management/ui.md#po-list-purchasepo).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | UI | `apps/web/src/features/purchase/po/components/{index,po-infinite-lists,po-list-table,po-items-dialog,po-detail-items}.tsx`, `apps/web/src/test/purchase/po/components/{po-list,po-list-page}.test.tsx`, `docs/modules/purchase/draft-po-management/ui.md` | sap-fiori, frontend-design, frontend-ui, frontend-testing | `bun run --cwd apps/web test:ui po-list po-infinite-lists po-card-selection po-detail` (new cases fail first). Cases: the three tabs expand, one request per opened row, loading, error with retry, empty, no read key, selection kept, and the dialog in Ordered and Cancelled. | – |
| T2 | fe | FE | Verification | Web checks, `docs/reviews/2026-12-31-po-list-item-rows-fe-security.md` | frontend-security-review, frontend-verify | Run the web gate, UI tests, and `check:security`. Then hand off the local branch. | T1 |
| T3 | fe | FE | UI | `apps/web/src/features/purchase/po/components/{po-items-dialog,po-detail-items,po-items-totals}.tsx`, `apps/web/src/test/purchase/po/components/po-list.test.tsx`, `docs/modules/purchase/draft-po-management/ui.md` | frontend-ui, frontend-testing, frontend-security-review, frontend-verify | New cases for the manual quantity, supplier and third-party charges, a discount, and a USD PO fail first. Run the web gate, UI tests, and `check:security` again. | T2 |
| T4 | fe | FE | UI | Same source, test, and doc files as T3 | sap-fiori, frontend-ui, frontend-testing, frontend-security-review, frontend-verify | The cases for the totals fail first on the new strip. Measure the panel height before and after. Run the web gate, UI tests, and `check:security` again. | T3 |

## Execution Context

- Plan approved: user, 2026-12-31 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline
- Main executor: claude:claude-opus-5-6
- Code reviewer: none
- Review cap: 0
- Finish: push + PR to `staging` (user, 2026-12-31)
- Team mode: team
- Positions: SA=n/a; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| implementation | T1 | claude:claude-opus-5-6 | 617630c8a → 2a1275b71 | bun run --cwd apps/web test:ui po-list po-infinite-lists po-card-selection po-detail | 0 | Seven new cases failed before the change. The first run after it failed one selection case that held a stale element; the corrected case passed in a rerun of `po-list.test.tsx`. The full UI suite in T2 covers the rest. |
| security | T2 | claude:claude-opus-5-6 | 2a1275b71 → 49f88461e | bun run check:security | 0 | [Security review](../reviews/2026-12-31-po-list-item-rows-fe-security.md). security-quality: PASS (10 changed files, 1 security scope(s)) |
| verify | T2 | claude:claude-opus-5-6 | 2a1275b71 | bun run --cwd apps/web check, test:logic, test:ui in two shards | 0 | Conventions: 0 errors, 3 warnings in untouched files. Logic: 8,265 passed, 6 existing skips. UI: 8,049 passed in 533 files. |
| verify | T2 | claude:claude-opus-5-6 | 2a1275b71 | verify-greps, check-parity --strict | 0 | No hit in 191 added lines. Parity: 0 errors. |
| visual | T2 | claude:claude-opus-5-6 | 2a1275b71 | Local Chromium with sample rows, no API | 0 | Draft at 1280 and 1440 px, Waiting Approval at 1024 and 1280 px, Revision at 1440 px. An open row does not widen the table. The panel stays in view after a scroll of 506 px. Keyboard, several open rows, and the load error work. |
| self-review FE | T1–T2 | claude:claude-opus-5-6 | 49f88461e | git diff origin/staging...HEAD | 0 | The change stays in the PO list components. Ordered, Cancelled, and the cards keep the dialog. |
| implementation | T3 | claude:claude-opus-5-6 | 4d9c2fc9b → d94b423a0 | bun run --cwd apps/web test:ui po-list.test po-detail-items | 0 | Three cases failed before the change. All 25 cases pass after it. The user asked for these fields after the push. |
| verify | T3 | claude:claude-opus-5-6 | d94b423a0 | bun run --cwd apps/web check, test:logic, test:ui in two shards; verify-greps; check-parity --strict | 0 | Conventions: 0 errors, 3 warnings in untouched files. Logic: 8,265 passed, 6 existing skips. UI: 8,051 passed in 533 files. No hit in 290 added lines. Parity: 0 errors. |
| visual | T3 | claude:claude-opus-5-6 | d94b423a0 | Local Chromium with sample rows, no API | 0 | Draft, Waiting Approval, and Revision at 1440 px; Draft in IDR and USD at 1024 px. An open row does not widen the table, and no cell overflows. |
| self-review FE | T3 | claude:claude-opus-5-6 | d94b423a0 | git diff 58392fa63..d94b423a0 | 0 | The PO detail keeps its five columns. Only the open row of the list shows the new fields. |
| implementation | T4 | claude:claude-opus-5-6 | d94b423a0 → e8d4d073e | bun run --cwd apps/web test:ui | 0 | The two cases for the totals failed on the old footer. They pass in the full UI run. |
| verify | T4 | claude:claude-opus-5-6 | e8d4d073e | bun run --cwd apps/web check, test:logic, test:ui in two shards; verify-greps; check-parity --strict | 0 | Conventions: 0 errors, 3 warnings in untouched files. Logic: 8,265 passed, 6 existing skips. UI: 8,051 passed in 533 files. No hit in 297 added lines. Parity: 0 errors. |
| visual | T4 | claude:claude-opus-5-6 | e8d4d073e | Local Chromium with sample rows, no API | 0 | The open row with two items is 165 px high at 1440 px; before T4 it was about 320 px. IDR and USD at 1024 px: no cell overflows. |
| self-review FE | T4 | claude:claude-opus-5-6 | e8d4d073e | git diff d94b423a0..e8d4d073e | 0 | The PO detail keeps its row layout. Only the open row of the list is shorter. |

## Record

QA report: n/a — Fast frontend change.

Build: skipped. No route, configuration, or dependency changed.

Lessons: none — no new project rule.
