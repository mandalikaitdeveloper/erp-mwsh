# Purchase WO Single Approval FE UIT

Status: partly run | 2026-11-02: 12 Pass, 0 Fail. 2026-11-13 change (plan `2026-11-13-wo-bulk-approve-selection`): U-01–U-03 superseded. 2026-11-14 run of U-13–U-19: 7 Pass, 0 Fail.
FE source of the controls in this document: branch `feature/wo-single-approval`, commit `522bfd09` for U-01–U-12; branch
`feature/wo-bulk-approve-selection`, commit `b6ba0079` (bulk approval dialog wording) for U-13–U-19.
If a control or a message changes after that commit, mark the case
`TBD <!-- verify after FE implementation -->` and check it again.

The Vitest UI suite covers each case below with mocked hooks (README → Acceptance). This document
is the browser run on real data. The user approved the run on 2026-11-02.

## Scope and environment

- FE routes: `/forecast/rm` (Rekomendasi tab), `/purchase/draft/<category>`, `/purchase/po/<category>`,
  `/purchase/po/$slug`, `/purchase/po/approvals`.
- FE: Vite dev server on port 3001 (`bun run dev` in `apps/web`). API: `bun src/server.ts` on port 3000.
- Database: a disposable test database with its own test slot. Never use the development or
  production database for write cases. Run 2026-11-02: local `flamboyan_uit` (migrate deploy and seed),
  Redis DB 5, dummy S3 settings (L058). No worker process: no case starts a job.
- Storage, queue, or sheet targets the cases need: none.
- API contract: [api.md](../modules/purchase/wo-single-approval/api.md). UI: [ui.md](../modules/purchase/wo-single-approval/ui.md).
- Run the matrix twice where the case says so: once with `PURCHASE_PO_APPROVAL_ENABLED=true`, once
  with `false`. Restart the API after each change of the flag.

## Actors and permissions

Use non-system accounts for every case. A system position passes every permission check, so
it cannot prove a 403, a hidden control, or a maker-checker rule. Give the keys through the
role of each account; do not hard-code a division or position name. `<c>` is `local` for the run.

| Actor | Permission keys | Use |
| --- | --- | --- |
| A1 planner | `purchase:po:<c>:read`, `purchase:po:<c>:candidate-approve`, `forecast:rm:read` | U-01, U-02, U-03, U-13–U-17 |
| A2 purchasing staff | `purchase:po:<c>:read`, `purchase:po:<c>:write`, `purchase:po:<c>:order` | U-04, U-05, U-06, U-07, U-09 |
| A3 publisher | A2 keys and `purchase:po:<c>:publish` | U-08 |
| A4 approver | `purchase:po:<c>:read`, `purchase:po:<c>:approve`; higher Position than A2 in the same Division | U-10 |
| A5 PO editor | `purchase:po:<c>:read`, `purchase:po:<c>:amend`, and the master reads of the amend drawer | U-11, U-12 |

Run 2026-11-02 accounts: A1 and A4 `kepala-purchasing@flamboyan.local` (seed role, Manager);
A3 `staff-purchasing@flamboyan.local` (seed role, Staff, holds `publish`); A2 `np@uit.local`
(staff keys without `publish` and `amend`); A5 `am@uit.local`; A6 `ro@uit.local`. The run
accounts are Staff in their own child Divisions of Purchasing. A system account only deleted and
reset fixtures, never ran a case.
| A6 read-only | `purchase:po:<c>:read`, `forecast:rm:read` | U-02, U-15 |

## Fixtures

| ID | Data | How to create |
| --- | --- | --- |
| F1 | 150 DRAFT Work Orders of category `<c>` in one open period, plus 3 of another category | Seed RM rows and forecast Work Orders on the test database |
| F2 | 3 DRAFT WOs of `<c>`; one has a stale `version` (change it in another tab first) | From F1 |
| F3 | WO of 100 for one RM; another PO holds 30 of it | Approve the WO, create a draft PO allocating 30 |
| F4 | DRAFT PO of A2 with one WO line of 80 and `manual_reason` "Sisa stok gudang kurang" | Create from the draft screen with F3 |
| F5 | DRAFT PO without delivery date and without a VAT choice | Create a manual draft |
| F6 | ORDERED PO with `no_additional_charges = true` and no charges | Submit a complete draft with the flag off |
| F7 | One PO in `PENDING_APPROVAL` | Submit a complete draft with the flag on, then turn the flag off |
| F8 | Complete DRAFT PO | Create a manual draft with every gate field |

Run 2026-11-02: F1 by SQL (150 `UIT Lokal` RMs and 3 import RMs, a preferred supplier each,
an RM forecast and a DRAFT WO for 2026-11, recipe lines on one active FG so the list shows
them). F3 to F8 through the API (`/tmp/wosa-uit/fixtures.py`). F3 is an ORDERED December PO, because one RM has
one active PO per month. F3 and F4 also carry an override reason: the editor asks for one when the
quantity differs from the allocation (rule also on `main`).

## Case matrix

| ID | AC | Actor | Steps | Expected result | Result |
| --- | --- | --- | --- | --- | --- |
| 2026-11-02 | Claude Opus 5.5 (Playwright, headless Chromium) | `522bfd09` | 12 Pass |
| U-01 | AC24 | A1 | On `/forecast/rm` Rekomendasi with F1, click "Pilih semua", then try one more checkbox | 100 rows selected; the other checkboxes are disabled; the note "Maksimal 100 baris per approve" shows; the request has 100 rows | Superseded 2026-11-13: the checkbox column and "Approve terpilih" were removed; see U-13–U-17 |
| U-02 | AC25 | A1, A6 | Open the Recommendation table and the Purchase Draft candidate panel as A6, then as A1 | A6 sees no row checkbox and no "Approve terpilih". A1 sees both on each screen | Superseded 2026-11-13: the checkbox column and "Approve terpilih" were removed; see U-13–U-17 |
| U-03 | AC25 | A1 | Select one row of `<c>`, then a row of the other category; select the F2 rows and click "Approve terpilih (3)" | The other-category row is disabled. Toast "2 disetujui, 1 gagal"; two rows show `Approved`; the stale row keeps its checkbox and shows its message inline | Superseded 2026-11-13: the checkbox column and "Approve terpilih" were removed; see U-13–U-17 |
| U-04 | AC28 | A2 | Open F4 in the editor; set the line quantity to 70, then to 80 | `wo_open_qty` is 70. At 70 the "Alasan qty beda WO" field hides; at 80 it shows with the stored reason | Pass: `wo_open_qty` 70; field hidden at 70, shown at 80 with the stored reason |
| U-05 | AC36 | A2 | Open F4, change only the PO notes, save, reload | The detail still shows "Sisa stok gudang kurang" for the line | Pass: the PO "Catatan" changed (AC36 text corrected 2026-11-02: the editor has no line notes field); `PUT` 200 sent the reason; reason kept after reload |
| U-06 | AC10 | A2 | Open "Terbitkan PO" or "Ajukan approval" on F5 | The checklist marks "Tanggal kirim" and "PPN" missing; the submit button is disabled | Pass: "Tanggal kirim" and "PPN" not done; "Ajukan approval" disabled (flag on) |
| U-07 | AC10 | A2 | In the F5 editor turn "Non-PPN" on, then off | The PPN message hides when on and shows again when off | Pass: message 1 → 0 on → 1 off |
| U-08 | AC21 | A2, A3 | Flag off: open a complete draft as A2, then as A3 | A2: the button is hidden and the note "Anda tidak punya akses menerbitkan PO" shows. A3: "Terbitkan PO" publishes the PO as `ORDERED`; the timeline says "Terbit tanpa approval" | Pass: A2 sees the note and no button; A3 dialog has the "Ubah PO" note; `submit` 200 with `idempotency_key`; status "Dipesan", timeline "Terbit tanpa approval" |
| U-09 | AC21 | A2 | Flag off, no pending PO: open a DRAFT detail and the sidebar | No "Menunggu Persetujuan" step, no approve or "Minta Koreksi PO" control, no approval inbox menu | Pass with a deviation: run as A4 (approver), not A2. A4 holds `approve`, so it is the actor that could see the inbox and the decide buttons. No inbox menu, no "Menunggu Persetujuan", no decide buttons on F8 |
| U-10 | AC21 | A4 | Flag off with F7: open the sidebar and F7 | The approval inbox shows F7; approve and "Minta Koreksi PO" show and work | Pass: inbox lists F7; "Setujui PO" and "Minta Koreksi" show; approve 200 with `idempotency_key`; status "Dipesan" |
| U-11 | AC9 | A5 | Open the F4 detail after it is ordered, then print it | Each line with a reason shows it under the quantity; the print shows it in the line notes | Pass: detail and print show "Alasan: Sisa stok gudang kurang" |
| U-12 | AC45 | A5 | Open "Ubah PO" on F6: add a charge; reset; turn only "Non-PPN" on and save | Adding a charge turns "Tanpa biaya tambahan" off and sends the charge with `no_additional_charges = false`. "Non-PPN" alone enables save and sends only `vat_exempt = true` | Pass: adding a charge turns the switch off; payload `no_additional_charges: false` + charge; "Non-PPN" alone sent only `vat_exempt: true` (F4 set to `vat_exempt = false` by SQL as a legacy PO) |
| U-13 | AC24 | A1 | On `/forecast/rm` Rekomendasi with F1, tick 2 Pending rows in the left column | The toolbar shows "Setujui 2 WO"; the dialog "Konfirmasi persetujuan Work Order" lists WO ID, material, code, quantity; "Setujui 2 WO" sends 2 rows | Pass (2026-11-14, `<c>` = import, FP Import): toolbar "Setujui 2 WO"; dialog "Setujui 2 WO kategori Impor?" lists WO #2 and #3 with code and quantity; POST approve-bulk 200 with 2 rows; toast "2 disetujui, 0 gagal" |
| U-14 | AC24 | A1 | On `/forecast/rm` select every row of a page that holds rows of `<c>` and the other category | The toolbar says "Tinjau persetujuan WO"; the dialog asks the category, then lists only that category and counts the others | Pass (2026-11-14, Kertas Tester): fixture anchor group "UIT Tester Besar" (anchor `KA-0.4MM` import, members `KTB-GOR` and `KTB-HOL` local). A1 with the import and local `candidate-approve` keys: "Pilih semua" → "Tinjau persetujuan WO"; the dialog asks "Impor" or "Lokal"; "Impor" lists only WO #30 (KA-0.4MM, qty 390) and says "2 WO dari kategori pembelian lain." The other groups hold one category each, so only Kertas Tester can mix them |
| U-15 | AC25 | A1, A6 | On `/purchase/draft/<c>` tick rows as A6, then as A1 | A6: "Cetak terpilih" and "Batal pilih" only. A1: "Setujui n WO" too. Single approval through "Detail" stays for A1 | Pass (2026-11-14): A6 `uit-readonly` toolbar "2 dipilih · Cetak terpilih · Batal pilih", no "Setujui". A1 `uit-planner` adds "Setujui 1 WO" (one of the two rows was Pending); "Detail" stays on every row |
| U-16 | AC24 | A1 | On `/purchase/draft/<c>` with F1, tick a row on page 1 and one on page 2; then change the status filter | The toolbar counts 2 across pages; the filter change clears the selection | Pass (2026-11-14): 39 rows, page size 25; one tick on page 1 and one on page 2 → "2 dipilih"; status filter DRAFT → toolbar gone |
| U-17 | AC25 | A1 | On `/purchase/draft/<c>` tick the F2 rows and approve | Toast "2 disetujui, 1 gagal"; approved rows leave the selection; the stale row stays ticked and shows its message under Status WO | Pass (2026-11-14): WO #6 made stale through `PUT /forecast/rm/workorder` after the ticks; POST approve-bulk 200 with 3 rows; toast "2 disetujui, 1 gagal"; toolbar "1 dipilih"; the stale row stays ticked with "Work Order berubah. Muat ulang sebelum approve" under Status WO |
| U-18 | AC46 | A1 | On `/purchase/draft/<c>` tick 3 rows and click "Cetak terpilih" | A new tab opens; the print lists the 3 rows and their totals only; the print dialog opens by itself | Pass (2026-11-14): new tab `print-host.html`, `window.print` called once; the print lists the 3 rows and "TOTAL IDR Rp21.339.000" only |
| U-19 | AC47 | A1, A2 | Click "Cetak / PDF" on the candidate panel and "Cetak PDF" on a PO detail; then block pop-ups and click again | Each print opens `print-host.html` in a new tab (not a sized window) and its print dialog opens; with pop-ups blocked the screen shows "Pop-up diblokir browser…" | Pass (2026-11-14): candidate panel "Cetak / PDF" (A1) and DRAFT PO detail "Aksi lainnya → Cetak PDF" (A2 `staff-purchasing`) each open `print-host.html` in a full-size tab with no opener, and print once. With `window.open` blocked both show "Pop-up diblokir browser. Izinkan pop-up untuk situs ini, lalu klik Print PDF lagi." inline. Finding UIT-F1 (low): the message named "Print PDF", but the Purchase buttons say "Cetak PDF". Fixed: the text now ends "lalu klik tombol cetak lagi" |

## Network proof

The request method, path, status code, and the request payload for each mutating case:
U-01 and U-03 (superseded), U-13 and U-17 `POST /api/app/purchase/po/candidates/general/local/work-order/approve-bulk`,
U-05 `PUT /api/app/purchase/po/:slug`, U-07 `PATCH /api/app/purchase/po/:slug/financials`,
U-08 `POST /api/app/purchase/po/:slug/submit` (with `idempotency_key`),
U-10 `POST /api/app/purchase/po/:slug/approve` (with `idempotency_key`),
U-12 `PATCH /api/app/purchase/po/:slug/amend`.

Run 2026-11-14: U-13 and U-17 `POST /api/app/purchase/po/candidates/general/import/work-order/approve-bulk` → 200,
payload `{"rows":[{"work_order_id":2,"expected_version":1},{"work_order_id":3,"expected_version":1}]}` (U-13) and 3 rows (U-17).

## Run setup (2026-11-14)

Disposable local database `flamboyan_wo_bulk` (migrate deploy and seed), Redis DB 5, no dummy S3 needed. FG and RM
forecast runs from 10/2026 through the API and the worker; 57 DRAFT WO for 2026-11 through `PUT /api/app/forecast/rm/workorder`.
`<c>` was `import` (40 RM; the seed has 14 local RM, too few for page 2). Accounts, non-system Staff roles in child
Divisions of Purchasing: A1 `uit-planner@uit.local` (`purchase:po:import:read`, `purchase:po:import:candidate-approve`,
`forecast:rm:read`; for U-14 also `purchase:po:local:read` and `purchase:po:local:candidate-approve`), A6 `uit-readonly@uit.local` (`purchase:po:import:read`, `forecast:rm:read`); A2 the seed
`staff-purchasing@flamboyan.local` with one DRAFT PO (`po-d4c6ab3e-110`) made through the API. The flag stayed `true`.

## Viewports

Desktop 1440 px and mobile 390 px for each screen. No horizontal page scroll.

Run 2026-11-02: the four screens at 390 px have `scrollWidth` 390 (no page scroll); the tables scroll
inside their frame. The desktop runs used 1440 px.

Run 2026-11-14: `/forecast/rm?group=FP_IMPORT` and `/purchase/draft/import` at 390 px have `scrollWidth` 390.

## Cleanup

Drop the disposable database after the run (`dropdb flamboyan_uit`; 2026-11-14 run: `dropdb flamboyan_wo_bulk`). Set the flag back to its deployment value.

## Sign-off

| Date | Tester | Commit | Result |
| --- | --- | --- | --- |
| 2026-11-02 | Claude Opus 5.5 (Playwright, headless Chromium) | `522bfd09` | 12 Pass |
| 2026-11-14 | Claude Opus 5.5 (Playwright 1.61, headless Chromium) | `ca28bf31` (U-14 on `ed0af2ba`) | 7 Pass (U-13–U-19) |
