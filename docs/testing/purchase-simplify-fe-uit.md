# Purchase simplify FE UIT

Status: not run (0 Pass, 0 Fail, 10 Not run on 2026-10-27).
FE source of the controls in this document: branch `refactor/purchase-simplify`, commit `c036c85f`.
If a control or a message changes after that commit, mark the case
`TBD <!-- verify after FE implementation -->` and check it again.

## Scope and environment

- FE routes: `/purchase/po`, `/purchase/po/$slug`, `/purchase/po/approvals`, `/purchase/po/deleted-drafts`, and the old redirects `/purchase/{draft,po}/{fragrance,import,local}`.
- FE: Vite dev server on port 3001 (`bun run dev` in `apps/web`). API: the configured origin.
- Database: a disposable test database with its own test slot. Never use the development or production database for write cases.
- Storage, queue, or sheet targets the cases need: none.
- API contract: [api.md](../modules/purchase/simplify/api.md). Terms: [ui.md#terms](../modules/purchase/simplify/ui.md#terms).

## Actors and permissions

| Actor | Permission keys | Use |
| --- | --- | --- |
| A1 local buyer | `purchase:po:local:read`, `purchase:po:local:write`, `purchase:po:local:order`, `purchase:po:local:receive` | list, detail, actions |
| A2 local reader | `purchase:po:local:read` | tabs, hidden actions |
| A3 approver | `purchase:po:local:approve` | sidebar, approvals |

## Fixtures

| ID | Data | How to create |
| --- | --- | --- |
| F1 | 30+ LOCAL PO in ORDERED, 1 in DRAFT, 1 in PENDING_APPROVAL | API: create drafts, submit, approve |
| F2 | 1 IMPORT PO in ORDERED | API as a system account |

## Case matrix

| ID | Actor | Steps | Expected result | Result |
| --- | --- | --- | --- | --- |
| U-01 | A2 | Open `/purchase/po` | Only tab "Lokal" shows; status tab "Draf" first (AC1, BR2) | Not run |
| U-02 | A2 | Open `/purchase/po?category=IMPORT` | 403 state, no IMPORT rows (AC1, AB1) | Not run |
| U-03 | A1 | Open `/purchase/po/local?status=RECEIVED` | URL becomes `/purchase/po?category=LOCAL&status=RECEIVED` (AC2, BR4) | Not run |
| U-04 | A1 | Tab "Draf" | DRAFT and PENDING_APPROVAL rows, card "Kebutuhan dari WO", no "Per Item" toggle (AC3, BR3) | Not run |
| U-05 | A1 | Tab "Dipesan", scroll to the end, then press "Muat lagi" | Next 25 rows load; button shows loading; hides at the end (AC4, FU04) | Not run |
| U-06 | A1 | Open an ORDERED PO | Header: "Terima Barang", "Ubah PO"; "⋯" holds "Cetak PDF", "Batalkan Sisa" (AC5, BR5) | Not run |
| U-07 | A2 | Open the same PO | No write action shows | Not run |
| U-08 | A1 | Read every Purchase screen and the PO print | No old term from ui.md#terms remains (AC6) | Not run |
| U-09 | A3 | Read the sidebar | Group "Purchasing" shows "Approval PO" only; no "Panduan Purchase" | Not run |
| U-10 | A1 | Open `/purchase/discrepancy` and `/purchase/docs` | Not found page (AC7) | Not run |
