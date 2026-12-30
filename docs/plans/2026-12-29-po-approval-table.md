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
- Positions: SA=n/a; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=n/a (Fast tier)

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| implementation | T1 | codex:gpt-6 | 64e8a7e8cf → 389e3b890f | bun run --cwd apps/web test:ui po-approval --maxWorkers=2 | 0 | Six expected failures before the edit. All 14 tests passed after the edit. L682. |
| implementation | T2 | codex:gpt-6 | 389e3b890f → 730007a1a4 | bun run --cwd apps/web test:ui po-approval --maxWorkers=2 | 0 | The detail link test failed first. All 17 passed after the change. L018. |
| browser | T1–T2 | codex:gpt-6 | 730007a1a4 | Chromium with local fixtures | 0 | Six widths. Wait for the visible grid before testing Enter. Keep fixture selection independent of the URL hash. L015. |
| security | T1–T2 | codex:gpt-6 | 730007a1a4 → e6b10c5a66 | bun run check:security | 0 | [Fast security review](../reviews/2026-12-29-po-approval-table-fe-security.md). No findings. |
| self-review FE | T1–T2 | codex:gpt-6 | 730007a1a4 | frontend-verify | 0 | Desktop and card rendering, permissions, retry, empty states, paging and responsive checks passed. L534. |

## Record

- Baseline: 11 scoped tests passed. One RBAC initialization timed out under load. All 54 tests in that file passed alone.
- Final source: `730007a1a4`. Bun 1.4.5 matched the pin. The API declaration build supplied web types.
- `CI=true NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` passed. Type checks, 13 architecture tests and 8,209 logic tests passed.
- Conventions reported zero errors and seven existing warnings outside this change.
- `bun run --cwd apps/web test:ui --maxWorkers=2` passed 7,914 tests across 530 files. Starting load averages were 7.47, 8.57 and 8.12.
- Canonical greps, parity and security passed. No route file, dependency or configuration changed.
- Chromium used the real approval page, local responses and a detail route stub. It did not test the live session or approval decisions.
- The viewport widths were 320, 390, 768, 1023, 1024 and 1440 px. No horizontal page overflow occurred.
- Search, category, Enter, Back, columns, empty results, restricted access, supplier warnings, long names and page two passed.
- Local comparison: `~/.local/share/erp-previews/po-approval-730007a1a4/index.html`. The desktop and card layouts retain the shared ERP pager.
- QA report: n/a — Fast tier, per `docs/qa/README.md`.
- Lessons: L015, L018, L534 and L682. No new lesson. The existing guidance covers the retries.

## T2 follow-up — empty approval inbox

The user approved the guidance on 2026-12-30 and excluded the button. Keep the existing FE assignment and local handoff.
Show the Waiting Approval tab name below the empty queue message (DS-G06, DS-W05).
Verify unfiltered and filtered responses, wrapping at 320 px, and the absence of an action in the message.

The inbox regression test failed on the missing hint before the edit. All 14 inbox tests passed after the edit.
Local Chromium verified the status text and wrapping at 320, 390, 768, 1024 and 1440 px. Search results retained the original message.
