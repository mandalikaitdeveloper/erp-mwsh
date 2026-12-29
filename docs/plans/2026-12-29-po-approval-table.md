# Plan: PO approval list presentation

Date: 2026-12-29 · Branch: `refactor/po-approval-table` · Tier: Fast · Job: refactor
Modules: [Purchase](../modules/purchase/README.md)

## Brief

- Goal: Help approvers identify a pending PO and open its details from the [approval inbox](../modules/purchase/ui.md).
- Expected result: Match the responsive FFO recommendation list from staging `cb69d27293` and the second screenshot.
- Non-goals: Keep the API, permissions, decision workflow, detail page, navigation shell and forecast screens unchanged. Add no downloads or bulk actions.

## Design

- Baseline `cb69d27293`: `approval-route.tsx:52` separates filters from the grid. `po-approval-filter-bar.tsx:32` clips the category. Follow `forecast/rm/components/index.tsx:223,315`.
- Use the Fiori List Report, Table Toolbar and Android Object Cell patterns with ERP tokens and sap-fiori 4.3.0 wording.
- Show “Persetujuan PO” above one sticky toolbar. Replace the subtitle with “Menunggu keputusan Anda (N)” using the filtered server total.
- Keep “Cari nomor PO atau nama supplier”, “Semua Kategori” and “Kolom” together. Allow wrapping. Keep immediate category selection.
- Reuse `DataTable.renderToolbar`, `alternateBody` and `purchase-po-approval`. Preserve URL state, saved column preferences and paging.
- Desktop: tighten spacing, keep PO identity first, align totals right and end with a chevron named “Lihat detail {PO}”.
- Tablet: group PO, supplier and total in each row below 1024 px. Phone: stack metadata and wrap long names. Keep all PO facts.
- Retain the supplier change badge and category read guard. Detail opens the same PO. Back restores the filtered list.
- Distinguish “Tidak ada PO yang menunggu keputusan Anda.” from “Tidak ada PO yang cocok dengan pencarian atau filter ini.” Preserve retry and loading.
- Coverage: DS-F01–02, DS-F06, DS-G01–04, DS-G06, FU01–02, FU08. Check keyboard access, resizing and long content.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | Toolbar | `apps/web/src/features/purchase/po/components/{approval-route,po-approval-filter-bar,po-approval-table}.tsx`, `apps/web/src/test/purchase/po/po-approval-load-error.test.tsx` | `frontend-design`, `sap-fiori`, `frontend-ui`, `frontend-testing` | Run `bun run --cwd apps/web test:ui po-approval` before and after. Check one search field, category, count, loading, retry and pagination. | – |
| T2 | fe | FE | Rows and QA hand-off | `apps/web/src/features/purchase/po/components/po-approval-table.tsx`, `apps/web/src/test/purchase/po/po-approval-load-error.test.tsx` | `frontend-ui`, `frontend-testing`, `frontend-verify` | Check read access, badge, currencies and empty states. With browser consent, capture matching before and after views at 1440, 768 and 390 px. Check 1023/1024 px, keyboard and Back. Run frontend gates and Fast security checks. Hand off to QA. | T1 |

## Execution Context

- Plan approved: user, 2026-12-29 (Plan stop, mockups and browser checks approved)
- Execution mode: 1 (after the Plan stop)
- Transport: inline
- Main executor: codex:gpt-6 (this session)
- Code reviewer: none
- Review cap: 0
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=PENDING (team hand-off)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| implementation | T1 | codex:gpt-6 | 64e8a7e8cf → 389e3b890f | bun run --cwd apps/web test:ui po-approval --maxWorkers=2 | 0 | Six expected failures before the edit. All 14 tests passed after the edit. L682. |

## Record

Browser checks approved with local fixtures. QA sign-off pending hand-off.

Lessons: L018, L030, L682.
