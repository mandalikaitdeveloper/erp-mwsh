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
Stack labels above full values in seven Open filters and four read-only Production totals. Keep Production and History tables unchanged.
Keep zero counts clickable. Show the active filter with a check. Completed opens History. Preserve totals by unit.
Reuse the approved PO layout and ERP tokens. Follow SAP Fiori List Report, Object Cell and Filter Feedback Bar guidance.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | UI | `apps/web/src/features/purchase/tracking/components/tracking-{list,open-cards,open-list,production-totals}.tsx` | `frontend-design`, `frontend-ui` | Run tracking UI tests before and after. Check category, tabs, search, filters, Reset, Completed, five-digit counts and multiple units. | – |
| T2 | fe | FE | UI | `tracking-open-list.tsx`, `tracking-data-table.tsx`, responsive card and tracking tests | `frontend-ui`, `frontend-testing` | Check column access, units, indicators, guarded actions, Back, infinite loading and narrow layouts. | T1 |
| T3 | fe | FE | Verification | `apps/web`, security evidence | `frontend-security-review`, `frontend-verify` | Check access loss and retry. Compare matched screenshots. Run web gate, UI, parity and security. Hand off to the user. | T2 |

## Execution Context

- Plan approved: user, 2026-12-30 (latest summary mockup and list plan)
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

The offline mockup uses sample data. Chromium passed 11 widths from 320 to 1440 px.
Checked category, tab, search, filter, reset, empty results, column visibility, keyboard, touch, Back and resize.
The second mockup uses 64 px summary tiles at standard text size and sample counts above 10,000.
Desktop shows all seven filters at 1280 and 1440 px. Narrow screens allow horizontal scrolling.
Use warning, destructive and success colors for upcoming ETA, overdue and completed counts. Keep labels visible.
Production totals remain read-only. History retains its status selector. Mockup destinations are placeholders.
Staging c1a997f0fd merged cleanly at 15bbeb7d7b. Tracking components and shared table files did not change.
