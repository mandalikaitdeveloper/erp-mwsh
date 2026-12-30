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
| T4 | fe | FE | UI · DS-G01, DS-G04, DS-W01 | `payment-filters.tsx`, `payment-terms-tab.tsx`, payment filter UI tests, ui.md and FE evidence | `sap-fiori`, `frontend-design`, `frontend-ui`, `frontend-testing`, `frontend-security-review`, `frontend-verify` | Test Apply, Cancel, Reset, chips, tab scope, responsive transitions and centered payment actions. Check payment UI, web gate, UI and security. Hand off locally. | T3 |

## Approved filter refinement

The user approved the filter proposal for all four tabs and requested centered payment buttons on 2026-12-30.
This supersedes the immediate secondary filter changes in T1. Search and the visible PO set still apply immediately.
Use a collapsible panel under the toolbar with a draft, active count and removable chips. Apply one patch on Terapkan.
Keep the same panel across sizes as requested. Stack fields on phones and align them in columns on wider screens.
Retain the URL as the applied state. Discard the draft on cancellation or a tab change. Preserve Forecast drill-down.
Center Catat Pembayaran in its desktop action cell. Keep card actions full width.
Reuse the existing screen, grants, server queries, executor and local hand-off. Keep the prior screenshots as the baseline.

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
| Baseline | Preflight | codex:gpt-6 | dde01c412 | web gate, verify-greps, purchase UI | 0 | 13 architecture, 8,263 logic, 2,245 purchase UI |
| RED | T1 | codex:gpt-6 | dde01c412 | test:ui payment-cards | 1 | Missing phone summary disclosure |
| GREEN | T1 | codex:gpt-6 | dde01c412 → e006652a5 | test:ui payment-tabs payment-cards | 0 | 34 tests |
| RED | T2 | codex:gpt-6 | e006652a5 | test:ui payment-terms-tab | 1 | Missing cards for repeated terms and unscheduled POs |
| GREEN | T2 | codex:gpt-6 | e006652a5 → b715da4b9 | test:ui purchase/payment | 0 | 67 tests |
| RED | T3 | codex:gpt-6 | b715da4b9 | test:ui payment-tabs | 1 | Missing cards for history and invoices |
| GREEN | T3 | codex:gpt-6 | b715da4b9 → 08663c31d | test:ui purchase/payment | 0 | 69 tests |
| Visual | T1–T3 | codex:gpt-6 | 08663c31d | Local Chromium | 0 | 20 pairs, keyboard, filters, shortcuts, panel cancellation |
| Security | T1–T3 | codex:gpt-6 | 08663c31d → c39b1d0de | check:security | 0 | [Review](../reviews/2026-12-30-purchase-payment-layout-fe-security.md) |
| Verification | T1–T3 | codex:gpt-6 | 08663c31d → e9eb1b5e7 | web gate, UI, parity, greps, security | 0 | 8,002 UI tests, no new warnings |
| RED | T4 | codex:gpt-6 | d0a25e004 | test:ui payment-filters | 1 | Three failures for the draft panel, count and chips |
| GREEN | T4 | codex:gpt-6 | d0a25e004 → abbf4c88f | Payment UI, logic, web check, Chromium, security | 0 | 74 UI, 33 logic, 13 architecture, no new warnings |

## Record

Local baseline: 20 screenshots under `.design-board/qa/po-audit-1216/payment-before-*.png`. No payments or invoices submitted.

The local comparison at .design-board/purchase-payment-comparison.html shows all four views at 320, 390, 768, 1440 and 1920 px.
The images stay outside version control. Each pair uses the same screen size and the same local data.
All 20 final views fit the page width. At 390 px, the first term card starts at 463 px.
The desktop term grid fits at 1440 and 1920 px. At 1024 and 1280 px the middle columns scroll.
The PO number and payment action stay visible. The phone summary starts collapsed.

Chromium checked the layout switch at 1023 and 1024 px, URL search, currency, reset and keyboard tabs.
It checked overdue selection, forecast month selection, due range navigation and clearing.
The Developer account opened and cancelled both payment and invoice forms at 390 and 1440 px.
The browser allowed authentication and blocked other writes. It did not submit a payment or upload a file.

## Verification

- The web gate passed on 08663c31d. All 13 architecture and 8,263 active logic tests passed. The six existing skips matched the baseline.
- Type checking passed. The same four convention warnings remain outside Purchase Payment.
- All 8,002 UI tests across 529 files passed with two workers. Host load at launch was 3.21, 4.13 and 5.19.
- Strict parity, the route tree check and verify-greps passed. The security scan passed on c39b1d0de.
- Routes, build configuration, dependencies and shared contracts did not change. Build and dependency audit did not apply.
- Local FE hand-off only. No remote issue, PR change or push.

QA report: n/a — Fast presentation change. No separate QA sign-off for local hand-off.

Lessons: none — the desktop and phone checks covered action visibility, row identity and long amounts.

## T4 follow-up checks

The local comparison at .design-board/purchase-payment-filter-comparison.html shows the previous and revised toolbar for all 20 viewport pairs.
Chromium checked drafts from 1920 to 320 px, including both sides of 640 and 1024 px. No page overflow occurred.
The desktop action and cell centers differed by less than one pixel. Search and PO selection remained live.
Apply, cancel, reset, chip removal, browser Back, supplier labels, invoice and status filters and forecast ranges passed.
The approved inline panel adapts the SAP Android modal pattern to this short filter set. It moves results down when expanded.
The local browser checks did not submit any transaction. No physical devices were tested.
The follow-up used the bounded verification policy. Type checking, conventions, architecture, payment tests, verify-greps and security passed.
The full suite counts above apply to T1–T3. The four existing warnings remain unchanged.
