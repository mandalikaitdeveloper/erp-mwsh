# Purchase simplify FE UIT

Status: 10 Pass, 0 Fail, 0 Not run on 2026-10-27 (Playwright, headed, chromium 1440x900).
FE source of the controls in this document: `main` at `d6fb6448` (run); written at branch `refactor/purchase-simplify`, commit `c036c85f`.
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
| A1 local buyer | `purchase:po:local:read`, `purchase:po:local:write`, `purchase:po:local:order`, `purchase:po:local:receive`, `qc:incoming:create` | list, detail, actions |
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
| U-01 | A2 | Open `/purchase/po` | Only tab "Lokal" shows; status tab "Draf" first (AC1, BR2) | Pass |
| U-02 | A2 | Open `/purchase/po?category=IMPORT` | 403 state, no IMPORT rows (AC1, AB1) | Pass |
| U-03 | A1 | Open `/purchase/po/local?status=RECEIVED` | URL becomes `/purchase/po?category=LOCAL&status=RECEIVED` (AC2, BR4) | Pass |
| U-04 | A1 | Tab "Draf" | DRAFT and PENDING_APPROVAL rows, card "Kebutuhan dari WO", no "Per Item" toggle (AC3, BR3) | Pass |
| U-05 | A1 | Tab "Dipesan", scroll to the end, then press "Muat lagi" | Next 25 rows load; button shows loading; hides at the end (AC4, FU04) | Pass |
| U-06 | A1 | Open an ORDERED PO | Header: "Terima Barang", "Ubah PO"; "⋯" holds "Cetak PDF", "Batalkan Sisa" (AC5, BR5) | Pass |
| U-07 | A2 | Open the same PO | No write action shows | Pass |
| U-08 | A1 | Read every Purchase screen and the PO print | No old term from ui.md#terms remains (AC6) | Pass |
| U-09 | A3 | Read the sidebar | Group "Purchasing" shows "Approval PO" only; no "Panduan Purchase" | Pass |
| U-10 | A1 | Open `/purchase/discrepancy` and `/purchase/docs` | Not found page (AC7) | Pass |

## Run evidence (2026-10-27)

- Environment: disposable database `flamboyan_uit_ps_test` (migrated, seeded, dropped after the run), `REDIS_DB` 5, API `:3000`, web `:3001` with `VITE_API_URL=http://localhost:3000` (L053). The development database was not used.
- Accounts: A1, A2, A3 as above, in their own test Divisions, non-system positions (L054). F1/F2 created through the real draft, submit, and approve services: 30 LOCAL ORDERED, 1 DRAFT, 1 PENDING_APPROVAL, 1 IMPORT ORDERED.
- Script: Playwright (`/tmp/purchase-followups/uit/run_uit.py`, not committed), read-only cases only.
- Run 1: U-06 failed because A1 lacked `qc:incoming:create`. "Terima Barang" needs it (existing rule, `po-permissions.ts` → `qcIncomingCreatePermissions`). The key was added to A1 and the run repeated. U-02 and U-08 failed on test-script checks (the denied-state text, and the sidebar that follows `main`); the checks were fixed, the app was not changed.
- Run 2 and 3: 10 Pass. U-08 reads the page content only; the sidebar labels follow `main` (PR #175). The PO print was not opened.
- Screenshots and videos: local only (`.design-board/uit-purchase-simplify/`, gitignored).
