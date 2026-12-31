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
- An account without the read key sees the plain count, as today. Keep the panel inside the visible table width when the columns scroll.
- `DataTable` renders every loaded row when rows can expand. The BOM list has the same behavior.
- Update the column "Item" in [PO list](../modules/purchase/draft-po-management/ui.md#po-list-purchasepo).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | UI | `apps/web/src/features/purchase/po/components/{index,po-infinite-lists,po-list-table,po-items-dialog,po-detail-items}.tsx`, `apps/web/src/test/purchase/po/components/{po-list,po-list-page}.test.tsx`, `docs/modules/purchase/draft-po-management/ui.md` | sap-fiori, frontend-design, frontend-ui, frontend-testing | `bun run --cwd apps/web test:ui po-list po-infinite-lists po-card-selection po-detail` (new cases fail first). Cases: the three tabs expand, one request per opened row, loading, error with retry, empty, no read key, selection kept, and the dialog in Ordered and Cancelled. | – |
| T2 | fe | FE | Verification | Web checks, `docs/reviews/2026-12-31-po-list-item-rows-fe-security.md` | frontend-security-review, frontend-verify | Run the web gate, UI tests, and `check:security`. Then hand off the local branch. | T1 |

## Execution Context

- Plan approved: user, 2026-12-31 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline
- Main executor: claude:claude-opus-5-6
- Code reviewer: none
- Review cap: 0
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

QA report: n/a — Fast frontend change.

Lessons: PENDING
