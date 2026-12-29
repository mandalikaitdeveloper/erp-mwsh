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

## Execution Context

- Plan approved: user, 2026-12-29 (mockup steps 1–4 and direct frontend implementation)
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

## Record

QA report: n/a — Fast frontend change.

Lessons: none — pending verification.
