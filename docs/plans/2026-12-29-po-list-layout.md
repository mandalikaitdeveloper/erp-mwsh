# Plan: Purchase order list layout

Date: 2026-12-29 · Branch: `refactor/po-list-layout` · Tier: Fast · Job: refactor
Modules: [Purchase](../modules/purchase/README.md)

## Brief

- Goal: Distinguish unnumbered drafts and compare quantities in the [PO list](../modules/purchase/draft-po-management/ui.md#po-list-purchasepo).
- Expected result: Match the four approved changes in the responsive mockup from sap-fiori 4.3.0.
- Non-goals: No changes to the API, permissions, queries, order lifecycle, other screens or dependencies.

## Design

- Use the List Report with one white toolbar. Move the server count beside search, month, filters and column settings.
- Keep category selection, stage tabs, query state, item view and infinite loading. Keep selection shared by table and cards.
- Pin selection and the identifier on the left. Pin the detail chevron on the right. Move supplier after the identifier.
- Keep optional receipt and amount columns available in column settings. Align quantities to the right.
- Below 1024 px, show supplier and quantity prominently on each card. Keep the category read guard and item dialog.
- Check DS-F01, DS-G01–06, FU01, FU02 and FU08. Use ERP tokens and keyboard accessible controls.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | Toolbar | `apps/web/src/features/purchase/po/components/{index,po-list-header,po-category-radio,po-filter-dialog,po-filters,po-infinite-lists}.tsx`, `apps/web/src/test/purchase/po/components/po-list-page.test.tsx` | frontend-design, frontend-ui, frontend-testing | Run the list and infinite list tests. Check count, filters, tabs and empty results. | – |
| T2 | fe | FE | Table and cards | `apps/web/src/features/purchase/po/components/po-list-*.tsx`, `apps/web/src/test/purchase/po/components/po-list-columns.test.tsx` | sap-fiori, frontend-ui, frontend-testing, frontend-verify | Check supplier order, pinned columns, selection, totals and detail links. Run web checks and security review. Hand off to QA. | T1 |
| T3 | fe | FE | PO identifiers | `apps/web/src/features/purchase/po/po-number-label.ts`, `components/po-list-*.tsx`, PO list and card tests | frontend-ui, frontend-testing, frontend-verify | Compare both list layouts with the detail header for unnumbered drafts and numbered POs. Check the detail link target. | T2 |

## Execution Context

- Plan approved: user, 2026-12-29 (mockup steps 1–4, direct frontend implementation and the follow-up to match detail identifiers)
- Execution mode: 1
- Transport: inline
- Main executor: codex:gpt-6 (direct implementation in this session)
- Code reviewer: none
- Review cap: 0
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=n/a (Fast tier)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| implementation | T1 | codex:gpt-6 | 80febae0fb → 3e6fc26f4f | bun run --cwd apps/web test:ui po-list-page po-infinite-lists --maxWorkers=2 | 0 | Two count assertions failed before implementation. All 90 tests passed after the update. |
| implementation | T2 | codex:gpt-6 | 3e6fc26f4f → a92fd5fdc9 | bun run --cwd apps/web test:ui po-list po-infinite-lists po-card-selection --maxWorkers=2 | 0 | The initial draft column test failed. All 131 tests passed after the changes. |
| visual | T2 | codex:gpt-6 | a92fd5fdc9 → 8840d4b739 | Chromium with local fixtures | 0 | Reduced the gap after the first 1280 px capture. All seven drafts now fit without horizontal scrolling at 1280 and 1440 px. |
| self-review FE | T1–T2 | codex:gpt-6 | 8840d4b739 | bun run --cwd apps/web check | 0 | TypeScript and all 13 architecture tests passed. Seven unrelated warnings. All 131 focused tests passed again. |
| implementation | T3 | codex:gpt-6 | d23263a9cc → 48f45574b3 | bun run --cwd apps/web test:ui po-list po-infinite-lists po-card-selection po-detail po-items-dialog --maxWorkers=2 | 0 | Four assertions failed before the fix. All 329 related tests passed after the change. |
| self-review FE | T3 | codex:gpt-6 | 48f45574b3 | Chromium with the list and PoDetailHeader | 0 | Matched the visible and underlying identifiers for draft and numbered records at 320, 390, 768 and 1440 px. |

## Record

QA report: n/a — Fast frontend change.

Lessons: none — no new project rule.

Before the identifier follow-up, the full UI suite passed all 8,177 tests across 548 files with two workers.
The web gate passed with 8,453 logic tests. Six existing conditional amendment tests did not apply to approval or submission.
After the final CSS change, the web check and 131 focused UI tests passed again. The generated route tree did not change.
The frontend grep checks passed. The security scan passed against staging. The additional main comparison reports two existing evidence omissions on staging.

Browser evidence: paired staging and local captures at 320, 390, 639, 640, 768, 1023, 1024, 1280 and 1440 px.
The harness renders the actual components with a local query fixture. Desktop captures reserve 256 px for the sidebar.
Checked keyboard detail navigation, Back, touch selection, stage scrolling, server count, empty state, column persistence and infinite loading.
Resizing kept the filtered selection. The fixed columns stayed visible on a narrow desktop.
Both staging and the new version log a virtual row measurement warning on resize. No task failed from that warning.
No live API calls, write requests or physical device tests. Captures stay outside the repository.
