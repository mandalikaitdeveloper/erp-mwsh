# Plan: RM settings, recommendation approval and pin cues

Date: 2026-12-28 · Branch: `feature/responsive-rm-recommendations` · Tier: Fast · Job: feature
Module: [Responsive RM recommendation](../modules/forecast/recommendation-responsive/ui.md)

## Brief

- Make the active RM list obvious. Separate navigation from bulk changes.
- Make the approval sheet readable without horizontal clipping. Show how to move and pin columns.
- Keep this change in the responsive RM presentation. Preserve server rules, permissions, history, selection and old flows.

## Design

- `planning-toolbar.tsx:152–163` mixes list navigation with mutations. Use a labelled two-option list switch and a separate picker action.
- In Pengaturan show Rekomendasi and Tersembunyi. Show Sembunyikan RM or Tampilkan kembali RM beneath. Allow a direct return from the hidden list.
- Align horizon controls and group the existing horizon picker with them. Keep visibility changes in the current picker with adjust permission.
- `recommendation-sheet-table.tsx:105–141` renders ten columns. Stack unit and stage, WO breakdown and Draft PO, then wrap blocker text and retain maker, date and Buka.
- Keep the sheet title, month picker and five counted tabs compact. Keep Setujui Semua yang Siap separate from selected actions in a visible footer.
- Use stacked rows on narrow screens. Retain all blocker details, disabled reasons, accessible labels, counts, confirmation dialogs and pagination.
- `data-table-grid.tsx:209–229` supports moves with little visible guidance. Add a grip only to movable headers and an insertion marker during drag.
- Mark the inner pinned edges in header and body. Keep pin menu, keyboard movement, focus, sorting, saved order, locked columns and center width guard.
- Scope using the existing responsive host and table customization. No new dependency, route, permission, mutation or database change.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | ui | RM components planning-toolbar, rm-filter-row, index and their tests | frontend-design, frontend-ui, frontend-testing | DS-G05, FS01. First test switching without mutation, independent picker permissions and return. Check long labels on desktop and phone. | – |
| T2 | fe | FE | ui | Recommendation components recommendation-sheet, recommendation-sheet-table, related row components and sheet tests | frontend-design, frontend-ui, frontend-testing | DS-L01, DS-B01, DS-M07. First test all facts and selection across tabs. Check narrow wrapping, action eligibility, popovers and footer reachability. | – |
| T3 | fe | FE | ui | Table data-table-grid, column-pin-control, scoped RM table styling, grid tests, this plan and security evidence | frontend-ui, frontend-testing, frontend-security-review, frontend-verify | DS-N02, FS01. First test movable and locked cues. Check scroll, drag, pin, reset, grouped headers and keyboard focus. Verify all three previews locally. Review scoped diff and hand off to user. | T1, T2 |

Use `bun run --cwd apps/web test:ui` for affected RM toolbar, sheet and grid test files.
Use `bun run --cwd apps/web test:logic` for affected selection, column order and pinning tests.
Check the local browser at desktop and phone widths after approval. Never submit a real approval or visibility change. Defer full suites until push.

## Execution Context

- Plan approved: user, 2026-12-28. Affected tests and local browser only.
- Execution mode: 1 (after the Plan stop)
- Transport: inline
- Main executor: codex:gpt-6
- GitHub tracking: no
- Code reviewer: none
- Review cap: 2
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
