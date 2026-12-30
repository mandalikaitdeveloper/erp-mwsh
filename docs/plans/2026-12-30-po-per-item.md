# Plan: Purchase order item view

Date: 2026-12-30 · Branch: `refactor/po-per-item` · Tier: Fast · Job: refactor
Modules: [Purchase](../modules/purchase/README.md)

## Brief

- Goal: Identify the PO and SKU while comparing open quantities, receipts, prices and dates in Ordered → Per Item.
- Expected result: Match the approved PO list. Keep column settings beside filters and identify the total as line items.
- Non-goals: No API, grant, calculation, detail, workflow or dependency changes. Keep existing states and destinations.

## Design

Follow the [PO list](../modules/purchase/draft-po-management/ui.md#po-list-purchasepo) and DS-F01, DS-G01–06, FU01, FU02 and FU08.
The existing item table lacks fixed columns. The shared toolbar leaves Kolom on a separate row. The item feed omits the count.
L1 keeps category and stage. L2 separates view from filters. Show the active receipt status in one selector with three choices for Ordered items.
Preserve Semua in Per PO. Cancelled shares the item renderer without the receipt selector. Keep the current search and URL owners.
L3 pins the PO number and SKU on the left and the guarded Detail link on the right. Keep PO grouping and continuation labels.
L4 keeps all optional columns, Prodev, unit equivalents, original currency and IDR. Keep Open, Sedang Diperiksa and Belum Dikirim distinct.
Use Indonesian separators and align numbers right. Keep full notes accessible by keyboard and touch.
Below 1024 px, align tablet quantities and stack phone facts by PO and item. Use one active infinite list and preserve Back.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | UI | `apps/web/src/features/purchase/po/components/{index,po-filters,po-infinite-lists,po-status-radio,po-view-mode-toggle}.tsx` and focused tests | frontend-design, frontend-ui, frontend-testing | Check Ordered and Cancelled, both modes, counts, status, search, month, reset, empty state and retry. Check adjacent tabs. | – |
| T2 | fe | FE | UI | `po-item-view-table.tsx`, responsive item rows and related tests | sap-fiori, frontend-ui, frontend-testing | Check grouping, continuation, numeric formats, QC quantities, column visibility, detail permissions, keyboard, touch, resize, Back and loading. | T1 |
| T3 | fe | FE | Verification | Web checks and security evidence | frontend-security-review, frontend-verify | Capture matching desktop, tablet and phone comparisons. Run web gate, UI and security. Hand off to the user. | T2 |

## Execution Context

- Plan approved: user, 2026-12-30 (inline frontend, no new GitHub issue)
- Execution mode: 1
- Transport: inline
- Main executor: codex:gpt-6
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
