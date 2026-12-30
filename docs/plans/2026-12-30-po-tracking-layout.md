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
| baseline | T1 | codex:gpt-6 | 0b4175d407 | bun run --cwd apps/web test:ui src/test/purchase/tracking/ --maxWorkers=2 | 0 | All 632 tracking tests passed before the layout change. |
| implementation | T1 | codex:gpt-6 | 0b4175d407 → 3d1f9fd0a8 | bun run --cwd apps/web test:ui tracking-list.test.tsx tracking-open-list tracking-production-list tracking-history-list --maxWorkers=2 | 0 | 105 tests passed. The seven open filters fit at 1280 and 1440 px. |
| implementation | T2 | codex:gpt-6 | 3d1f9fd0a8 → 00ee758d73 | bun run --cwd apps/web test:ui src/test/purchase/tracking/ --maxWorkers=2 | 0 | Five assertions failed before the responsive changes. All 636 tests passed after them. |
| visual | T2 | codex:gpt-6 | 00ee758d73 → 292c0ab49c | Chromium with local query fixtures | 0 | The longest filter label wrapped at 1400 px. Adjusted the breakpoint and verified 18 widths from 320 to 1536 px. |
| self-review FE | T3 | codex:gpt-6 | 292c0ab49c | Chromium with local query fixtures | 0 | Checked pinned columns, keyboard, touch, search, reset, Back and resize. Loaded 100 cards and then 150 table rows. |
| security | T3 | codex:gpt-6 | 292c0ab49c → eda933c5f3 | bun run check:security | 0 | security-quality: PASS (33 changed files, 1 security scope(s)) |
| verification | T3 | codex:gpt-6 | 292c0ab49c | bun run --cwd apps/web test:ui --maxWorkers=2 | 0 | All 7,958 tests in 529 files passed. Host load at start was 12.39, 7.92 and 7.12. |

## Record

QA report: n/a — Fast frontend change.

The offline mockup uses sample data. Chromium passed 11 widths from 320 to 1440 px.
Checked category, tab, search, filter, reset, empty results, column visibility, keyboard, touch, Back and resize.
The second mockup uses 64 px summary tiles at standard text size and sample counts above 10,000.
Desktop shows all seven filters at 1280 and 1440 px. Narrow screens allow horizontal scrolling.
Use warning, destructive and success colors for upcoming ETA, overdue and completed counts. Keep labels visible.
Production totals remain read-only. History retains its status selector. Mockup destinations are placeholders.
Staging c1a997f0fd merged cleanly at 15bbeb7d7b. Tracking components and shared table files did not change.

The open table retains all 16 fields. The new default order puts ETA, status and indicators before quantities.
The mobile date control expands the remaining facts. The existing action checks and destinations apply to both layouts.
The action button now receives the route link directly. This lets the shared button apply its styles to the link.
The local preview contains 15 matched pairs across three tabs and five widths. Screenshots stay outside the repository.
Desktop captures reserve 256 px for navigation. No live data, writes or physical device tests.

The web gate reported zero convention errors and six existing warnings. All 13 architecture tests and TypeScript passed.
The logic suite passed 8,257 tests. Six existing skips matched the baseline.
The last breakpoint adjustment changed only CSS classes during the gate. The full UI suite ran after that adjustment.
The final convention and architecture checks returned the same results.
The route tree stayed clean. Routes, dependencies and build configuration did not change.
Strict parity and frontend grep checks passed. No new issue or push.

Lessons: none — no new project rule.

## Follow-up — Production and History tables

The user requested matching treatment for both remaining PO Tracking lists. This supersedes the original table exclusion after approval.
Keep the current tracking detail, dialogs, services, signed quantity calculations, server grants and URL search unchanged.
Use the open list toolbar, result count, spacing and column menu. Keep PO numbers fixed and pin the authorized production action.
Place all four production totals above the controls. Keep the history status filter beside search and Reset.
Below 1024 px, show one card per item or PO with the same facts, action access and loading behavior.
Keep the desktop column order, unit conversions, finish indicators, payment status, remark popover and navigation.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T4 | fe | FE | Presentation | Tracking lists, shared tracking controls and production totals | frontend-design, frontend-ui | Verify desktop pins, counts, column menu, search, filters, totals and retry. DS-F02, DS-G01–06. | T2 |
| T5 | fe | FE | Responsive lists | Tracking cards and list tests | frontend-ui, frontend-testing | Verify small screens, permissions, remarks, progress, pagination and resize. FU04, FU05. | T4 |
| T6 | fe | FE | Verification | Web and local evidence | frontend-security-review, frontend-verify | Compare local views and run the tracking tests, web checks and security scan. Hand off before push. | T5 |

Continue with the same local FE assignment. Do not create GitHub issues or change the PR.

### PO Tracking detail

The user requested SAP Fiori for both lists and the tracking detail. The request covers the two proposed list layouts above.
Apply the same assignment, local finish and verification to the following detail extension on approval.
Keep one card per item (IP-AC9). Preserve PO Delivery, permissions, batch actions, forms, quantities and unit grouping.
Use the Object Page header for identity, status, section anchors and totals. Show item identity, progress and actions in aligned groups.
On a tablet, align measures across each item. On a phone, stack the groups and keep tap targets accessible.
Keep ETA, shipment and QC, notes and changes reachable. Preserve the originating tab and filters on return.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T7 | fe | FE | Detail | Tracking detail header, totals, items, section presentation and tests | sap-fiori, frontend-ui, frontend-testing | Check responsive layouts, focus, unit groups, batches, read-only access, return and PO Delivery compatibility. IP-AC9, DS-F03. | T5 |

Approved on 2026-12-30 for local implementation of T4–T7 by the same FE executor. Verify T7 with T6 before hand-off.

## Follow-up ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| baseline | T4 | codex:gpt-6 | 6ebd25b04 | bun run --cwd apps/web test:ui src/test/purchase/tracking/ --maxWorkers=4 | 0 | 636 existing tests passed. Six new list assertions failed before implementation. |
| implementation | T4, T5 | codex:gpt-6 | 6ebd25b04 → c2a30ab44 | bun run --cwd apps/web test:ui tracking-list.test tracking-production-list tracking-open-list tracking-history-list | 0 | 112 passed. Confirmed signed quantities, grants, remarks, column access, resize and one load trigger. |
| implementation | T7 | codex:gpt-6 | c2a30ab44 → 3832e846a | bun run --cwd apps/web test:ui src/test/purchase/tracking/ --maxWorkers=2 | 0 | The active anchor test failed first. All 639 passed after the detail and QC updates. |
| self-review FE | T6, T7 | codex:gpt-6 | 3832e846a | Local Chromium | 0 | Checked 18 matched screenshot pairs, sticky columns, anchors, delivery navigation and filtered return. |
| verification | T6 | codex:gpt-6 | c2a30ab44 + detail changes | bun run --cwd apps/web gate | 0 | 13 architecture checks and 8,262 logic tests passed. Six existing skips. Four unrelated convention warnings. |
| verification | T6 | codex:gpt-6 | c2a30ab44 + detail changes | bun run --cwd apps/web test:ui --maxWorkers=7 | 0 | All 7,985 tests in 529 files passed before the final focus fix. Host load near launch was 3.43, 4.21 and 4.78. |
| security | T6 | codex:gpt-6 | 3832e846a → a63a967a8 | bun run check:security | 0 | security-quality: PASS (118 changed files, 1 security scope(s)) |
| correction | T5 | codex:gpt-6 | a63a967a8 → d58e0112f | bun run --cwd apps/web test:ui src/test/purchase/tracking/ --maxWorkers=2 | 0 | Chromium and one test reproduced focus loss after resize. All 639 tests passed. Escape restored heading focus at 390 px. |
| verification | T6 | codex:gpt-6 | d58e0112f | check:conventions, typecheck, verify-greps --include-ui | 0 | Four existing warnings in untouched files. No grep hits across 3,846 added lines. |

The shared results component follows the existing open list. Production and History render cards below 1024 px.
The tracking detail uses the purchase section navigation. It preserves one item card per line and the original Delivery layout.
At 1440 × 900, the first item height fell from 298 to 136 px. All four sample items fit.
Local Chromium checked list widths from 320 to 1440 px and detail widths from 320 to 1920 px.
The main area had no horizontal overflow. The QC table scrolls independently and keeps its first column visible.
The route tree remains tracked and clean. Strict parity passed. This extension changed no route, build configuration, dependency or wire contract.
Keep screenshots local. No GitHub issue, push or PR update.

Lessons: none — the existing dialog focus fallback also covers a responsive list.

### T7 follow-up — pinned tracking summary

The user approved the proposed behavior on 2026-12-30 for local FE implementation.
Reuse the existing purchase header. Keep the PO number, supplier, statuses, alerts and section links visible during scrolling.
Collapse the date, category and five quantities on scroll. Restore them at the top or through the summary toggle.
Offer pinning on tablet and desktop when there is enough room. Keep the phone toggle accessible without a pin.
Keep pin state local to the current detail. Preserve separate units, read-only access, PO Delivery and purchase editor behavior.

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T7a | fe | FE | Header | Tracking detail, PO navigation and tests | sap-fiori, frontend-design, frontend-ui, frontend-testing | Verify scroll, pin, unpin, collapse, resize, keyboard, anchors, Delivery and ordinary PO detail. DS-F03, FU04, FU05. | T7 |

### T7a verification

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| baseline | T7a | codex:gpt-6 | 181e5b9af | tracking-detail.test | 1 | The header had no summary. The new pin test failed. |
| implementation | T7a | codex:gpt-6 | 181e5b9af → 30066fc6b | bun run --cwd apps/web test:ui src/test/purchase/tracking/ src/test/purchase/po/ --maxWorkers=5 | 0 | All 2,171 UI tests passed before the final section alignment correction. |
| correction | T7a | codex:gpt-6 | 30066fc6b | bun run --cwd apps/web test:ui tracking-detail.test po-detail.test po-form-page po-detail-page-editor --maxWorkers=3 | 0 | All 284 relevant tests passed. The browser keeps the app shell still when zoom changes. |
| verification | T7a | codex:gpt-6 | 30066fc6b | check, check:conventions, typecheck, verify-greps --include-ui | 0 | 13 architecture tests passed. Final type check passed. Four existing warnings. No hits in 3,943 added lines. |
| self-review FE | T7a | codex:gpt-6 | 30066fc6b | Local Chromium and sap-fiori inspector | 0 | Matched six before and after pairs. Verified scrolling at ten widths. No inspector findings on the rendered header snapshot at four widths. |

The PO had 18 items and five status badges. Pinned quantities remained visible through section jumps and tablet rotation.
Browser scroll anchoring originally closed the manually expanded summary. The tracking layout now prevents that adjustment.
The ETA section remained 16 px below the header at 1440, 1024, 768 and 390 px.
The pin follows the ERP tablet breakpoint at 768 px. Short windows and non-scrolling details omit it.
The phone keeps the summary toggle. Shrinking the viewport moves focus from the pin to that toggle.
Touch emulation, keyboard, 150% CSS zoom and section selection passed. No purchase writes ran.
The local comparison is in .design-board/po-tracking-pin.html. No screenshot belongs in the repository.
