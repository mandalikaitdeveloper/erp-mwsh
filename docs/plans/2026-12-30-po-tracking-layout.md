# Plan: PO Tracking list layout

Date: 2026-12-30 · Branch: `refactor/po-approval-table` · Tier: Fast · Job: refactor
Modules: [Purchase tracking](../modules/purchase/tracking-simplify/ui.md)

## Brief

- Goal: Let Purchasing see an overdue PO and its next action without scrolling past the filters.
- Expected result: The open list follows the PO list in PR #1216. The first viewport shows status, indicator and ETA.
- Non-goals: No service, permission, navigation target, tracking rule, detail page or form changes.

## Design

Use the [PO Tracking list report](../modules/purchase/tracking-simplify/ui.md#po-tracking--tab-po-terbuka) and DS-F02, DS-G01–G04, DS-G06.
L1 identifies PO Tracking and category. L2 shows the view, seven open filters, filtered count and search.
L3 shows the PO number, supplier, ETA, tracking status, separate indicators and the server action.
L4 keeps dates, quantities by unit, progress, source, priority and remarks accessible.
Keep tracking read and category grants. Preserve action guards, URL state, infinite loading and Back.
Use a compact desktop table with pinned number and action. Keep the column menu local to the open list.
Use one card per PO below 1024 px. Tablets align values across each card. Phones stack facts. Place Overdue second on narrow screens.
Retain the shared tabs and search on Production and History. Keep their data tables and controls unchanged.
Preserve zero filters, toggle behavior and the Completed shortcut to History. Search and category determine summary counts.
Reuse the approved PO layout and ERP tokens. Follow SAP Fiori List Report, Object Cell and Filter Feedback Bar guidance.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | UI | `apps/web/src/features/purchase/tracking/components/tracking-{list,open-cards,open-list}.tsx` | `frontend-design`, `frontend-ui` | Run tracking UI tests before and after. Verify categories, tabs, search, zero filters, Reset and Completed. | – |
| T2 | fe | FE | UI | `tracking-open-list.tsx`, `tracking-data-table.tsx`, responsive card and tracking tests | `frontend-ui`, `frontend-testing` | Check column access, units, indicators, guarded actions, Back, infinite loading and narrow layouts. | T1 |
| T3 | fe | FE | Verification | `apps/web`, security evidence | `frontend-security-review`, `frontend-verify` | Check access loss and retry. Compare matched screenshots. Run web gate, UI, parity and security. Hand off to the user. | T2 |

## Execution Context

- Plan approved: PENDING
- Execution mode: 1
- Transport: inline
- Main executor: PENDING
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

The offline mockup uses sample data. Chromium passed 11 widths from 320 to 1440 px.
Checked category, tab, search, filter, reset, empty results, column visibility, keyboard, touch, Back and resize.
Destinations are placeholders. Production and History demonstrate shared controls only.
