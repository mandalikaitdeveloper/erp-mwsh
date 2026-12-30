# Plan: Purchase Payment list layout

Date: 2026-12-30 · Branch: `refactor/po-approval-table` · Tier: Fast · Job: refactor
Modules: [Purchase Payment](../modules/purchase/payment/ui.md)

## Brief

- Goal: Help Finance find a due term, compare its balance and reach the correct payment action.
- Expected result: Keep the four views readable at desktop, tablet and phone widths. Prioritize the Termin screen.
- Non-goals: Keep routes, APIs, permissions, totals, rounding, save behavior, invoice uploads, payment dialogs and PO detail unchanged.

## Design

Follow the [Payment list report](../modules/purchase/payment/ui.md#elements) and SAP Fiori List Report, Filter Bar, KPI, Object Cell and Data Table guidance.
At 390 px the tabs exceed the page by 96 px. The first table starts at 1,821 px. At 1,920 px the payment action clips.
L1 keeps `Purchase Payment` and the four current views. Use the PO tab style and a narrow layout with the active tab visible.
L2 keeps `Cari nomor PO atau supplier`, `Terbuka` and `Semua` visible. Group secondary filters compactly. Keep instant URL updates and Reset.
Align six summaries by currency. Keep `Ekuivalen IDR` secondary, all source values and counts, two read-only totals and four status shortcuts.
On phones allow the summary to collapse as `Ringkasan pembayaran`. Keep current filters visible and separate summary scope from row-only filters.
L3 prioritizes PO, supplier, installment, due date, balance, status and the eligible action. L4 retains flags, paid amounts, notes and invoice details.
Keep desktop PO identity and eligible actions visible at opposite edges. Preserve one action per row, `Catat Pembayaran` or `Unggah Invoice`.
Below 1024 px use aligned tablet rows and stacked phone cards. Keep one infinite feed per list and one control per action.
Keep Forecast totals aligned with period and currency. Preserve month selection, drill-down, retry states and return paths.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | UI · DS-F02, DS-G01, DS-W01 | `apps/web/src/features/purchase/payment/components/payment-{page,filters,cards}.tsx` and `payment-{tabs,cards}.test.tsx` | `sap-fiori`, `frontend-design`, `frontend-ui`, `frontend-testing` | Run `bun run --cwd apps/web test:ui payment-tabs payment-cards`. Check four tabs, long currency amounts, zeroes, scope, shortcuts, URL filters, reset and keyboard access. | – |
| T2 | fe | FE | UI · DS-G02–G06, DS-B01 | `payment-terms-tab.tsx`, shared list components inside the payment folder and `payment-terms-tab.test.tsx` | `sap-fiori`, `frontend-design`, `frontend-ui`, `frontend-testing` | Run `bun run --cwd apps/web test:ui purchase/payment`. Check repeated PO numbers, unscheduled terms, balances, due labels, payment eligibility, fallback loading and resize. | T1 |
| T3 | fe | FE | UI · DS-G02–G06, DS-T02 | `payment-{history,invoices,forecast}-tab.tsx`, related payment UI tests and security evidence | `sap-fiori`, `frontend-design`, `frontend-ui`, `frontend-testing`, `frontend-security-review`, `frontend-verify` | Run `bun run --cwd apps/web test:ui purchase/payment`. Verify read-only history, invoice grants and period links. Compare all views at 320, 390, 768, 1440 and 1920 px without writes. Run web gate, UI, parity and security. Hand off locally before push. | T2 |

## Execution Context

- Plan approved: user, 2026-12-30 (Plan stop, all four tabs)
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

Local baseline: 20 screenshots under `.design-board/qa/po-audit-1216/payment-before-*.png`. No payments or invoices submitted.

Verification: pending execution.

QA report: pending FE hand-off.

Lessons: pending verification.
