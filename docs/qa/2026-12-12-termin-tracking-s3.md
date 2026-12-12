# QA: termin-tracking S3 — PO Tracking per item and PO Delivery

Date: 2026-12-12 · Branch: `feature/purchase-termin-tracking-s3` · Plan: [2026-12-11-termin-tracking-s2-s3](../plans/2026-12-11-termin-tracking-s2-s3.md)
Modules: [purchase/termin-tracking](../modules/purchase/termin-tracking/README.md), [purchase/tracking](../modules/purchase/tracking/README.md)
Head commit: see the plan ledger row `verify | S3-C final` (final code: S3, the merge of S2, Amendments S3-A, S3-B, S3-C; later commits add records only) · Team mode: team · QA holder: Mikael
Result: PASS · Sign-off: Mikael (QA), 2026-12-12

## Environment

- Automated black box: API route and service tests through `app.request` on real PostgreSQL and Redis
  (`flamboyan_ptt2_s3be_test`, Redis 6384 and the parallel test Redis 6380), `@erp/shared` contract tests, and jsdom UI tests (Vitest).
  `T/` = `apps/api/src/test/`, `S/` = `packages/shared/src/`, `W/` = `apps/web/src/test/`.
- Live browser QA: web `http://localhost:3126` and API `:3125` from the slice worktree; database `flamboyan_ptt2_s3_qa` (a clone of the
  development database plus the S2/S3 contract migration; 201 outstanding import PO items, no shipment). In that clone only, the role
  "Staff Purchase EXIM" got `purchase:tracking:write` and `purchase:tracking:read` (no development account holds them, L531), and two
  accounts got a QA-only password that lives outside the repo. Redis 6384 index 12. Orca embedded browser at the user's pane width.
  Runner: Haiku subagent; the orchestrator checked the screenshots and re-ran L2 and the denial screens itself. No credential is in this report.
- Never the production database.
- Since 2026-12-12 this branch is stacked on S2 (merge `8d6b84824`, after the user saw the old dates dialog in this QA environment):
  the production days of S2 are part of this branch and of the S3 PR until S2 merges.

## Black box

One case per AC clause (L268). Every automated case below ran green on the branch verify.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC25 | main | Start 2027-03-01, 30 days, no ATA; dates 03-10, 03-16, 03-24, 04-01 | `IN_PRODUCTION`, `FOLLOW_UP`, `NEAR_FINISH`, `OVERDUE` with −1 | As expected | PASS | `S/purchase/tracking/tracking-timeline.test.ts` → "AC25: start 2027-03-01, 30 days, no ATA, every date of the example" |
| BB2 | AC25 | main | ATA 2027-03-29 | `FINISHED`, no days left | As expected | PASS | same file → "AC25: with ATA 2027-03-29 the status is FINISHED with no days left"; `T/purchase/tracking/tracking.production-items.test.ts` → "AC25: with an actual finish date the status is FINISHED and days left is empty" |
| BB3 | AC25 | boundary | Half point, ETA day, before start, without ETA or start, month boundary | As BR21 | As expected | PASS | `S/.../tracking-timeline.test.ts` (8 boundary cases) |
| BB4 | AC25 | screen | Row of the list | Days left, negative when late | As expected | PASS | `W/purchase/tracking/tracking-production-list.test.tsx` → "shows the days left, negative when late (AC25: -1 on 2027-04-01)" |
| BB5 | AC26 | main | Ordered 1000, cancelled 100, shipped 600 | 900 / 600 / −300; equal to the detail | As expected | PASS | `T/.../tracking.production-items.test.ts` → "AC26: ordered 1000, cancelled 100, shipped 600 lists 900 / 600 / -300", "N7: …"; `W/.../tracking-production-list.test.tsx` → "AC26: the row shows qty order 900, qty shipped 600, and outstanding -300 with the unit"; live L1 |
| BB6 | AC27 | negative | Item shipped in full; excess | Not listed | As expected | PASS | `T/.../tracking.production-items.test.ts` → "AC27: an item shipped in full is not listed, and one with an excess is not listed" |
| BB7 | AC28 | negative | Cancelled, received, unissued PO | None listed; partly received listed | As expected | PASS | same file → "AC28: a cancelled, received, or unissued PO lists none of its items; a partly received PO does" |
| BB8 | BR23 | main | Order and search | PO date ascending; search by RM code, RM name, PO number | As expected | PASS | same file → "the rows are ordered by PO date ascending, then by item", "search matches …"; live L1, L3 |
| BB9 | AC29 | main | Two outstanding items of PO X and one of PO Y | 2 PO, 3 items, 350 pcs and 2 L, 2 suppliers | As expected | PASS | `T/.../tracking.production-items.test.ts` → "AC29: 2 PO, 3 items, 350 pcs and 2 L, 2 suppliers", "the totals cover every filtered row, not only the page"; `W/.../tracking-production-list.test.tsx` → "AC29: …"; live L1, L3 (totals follow the search) |
| BB10 | AC30 | main | Ship date + 35 days | ETA = ship date + 35; no ETA date input | As expected | PASS | `T/purchase/tracking/tracking.shipment-days.test.ts` → "AC30: ship date 2027-03-01 and 35 days gives ETA 2027-04-05"; `W/purchase/tracking/tracking-shipment-sheet.test.tsx`; live L4 (12/12/2026 + 35 = 16/01/2027) |
| BB11 | AC31 | negative | −1 and 366 days | 422 at `transit_days`; field message; nothing stored | As expected | PASS | `T/.../tracking.shipment-days.test.ts` → "AC31: -1 and 366 days answer 422 at transit_days and add no shipment row"; `W/purchase/tracking/tracking-form.test.ts`; live L4 ("Isi bilangan bulat 0 sampai 365.") |
| BB12 | AC32 | main | Migration: ship 2027-01-01, ETA 2027-01-11 | 10 days; ETA unchanged | As expected | PASS | `T/migration/tracking-days.migration.test.ts` → "AC32: …" |
| BB13 | BR26, BR27 | boundary | PATCH matrix; legacy ETA | As flow.md → Shipment save | As expected | PASS | `T/.../tracking.shipment-days.test.ts` → the eleven "update (BR26 matrix, BR27)" cases |
| BB14 | T40 | negative | Create or update with `eta_date` | 422; no shipment, journal, or activity row | As expected | PASS | `T/.../tracking.shipment-days.test.ts` → "a create or update body with eta_date answers 422 and stores nothing (T40)"; `S/purchase/tracking/tracking.schema.test.ts` (T40 case) |
| BB15 | AC33 | main | Two shipments of one PO | Two rows with ETA, ATA, transit days, late days | As expected | PASS | `T/purchase/tracking/tracking.deliveries.test.ts` → "AC33: …"; `W/purchase/tracking/tracking-delivery-list.test.tsx` → the two "AC33: …" cases; live L5 |
| BB16 | AC34 | main | 120+ rows, page size 50, scroll to the end | Next page loads without a click | As expected | PASS | `W/.../tracking-production-list.test.tsx` → "AC34: the sentinel loads the next page without a click, and there is no pager"; live L2 (orchestrator: 50 → 100 → 150 of 277 by scrolling the table) |
| BB17 | AC43 | negative | 35 days without a ship date | 422 at `transit_days`; nothing stored | As expected | PASS | `T/.../tracking.shipment-days.test.ts` → "AC43: …" and its update case |
| BB18 | AC44 | main | Shipment A in transit, B arrived | `Dalam Perjalanan` lists A; `Semua` lists A and B | As expected | PASS | `T/.../tracking.deliveries.test.ts` → "AC44: …"; `W/.../tracking-delivery-list.test.tsx` → "AC44: Dalam Perjalanan lists the shipped shipment A only, Semua lists A and the arrived B"; live L5 |
| BB19 | BR25 | main | Late status; order per tab; search incl. wildcard | `LATE` with late days; ETA ascending / newest first; literal wildcard | As expected | PASS | `T/.../tracking.deliveries.test.ts` (status, order, search cases) |
| BB20 | AB4 | abuse | Local-only reader | No import rows; totals exclude them; category filter outside scope is empty | As expected | PASS | `T/.../tracking.production-items.test.ts` → the two "AB4: …" cases; `T/.../tracking.deliveries.test.ts` → "AB4: …" |
| BB21 | BR28 | permission | No tracking read; no token | 403 / 401; menu hidden | As expected | PASS | both list test files → "401 and 403"; `W/purchase/tracking/tracking-menu.test.ts`; live L7 |
| BB22 | BR28 | main | Menu and tabs | `PO Tracking` and `PO Delivery`; tabs `Produksi`/`Riwayat` and `Dalam Perjalanan`/`Semua` | As expected | PASS | `W/purchase/tracking/tracking-menu.test.ts`; `W/purchase/tracking/tracking-list.test.tsx`; live L1, L5, L6 |
| BB23 | ui.md | main | Back from a detail opened in PO Delivery | Returns to `/purchase/delivery` with the tab | As expected | PASS | `W/.../tracking-delivery-list.test.tsx` → "the PO number link carries the origin PO Delivery …"; live L5 (`/purchase/delivery?tab=all`) |
| BB24 | ui.md | state | Loading, error, empty | Skeleton; error with `Coba lagi`; empty texts | As expected | PASS | `W/.../tracking-delivery-list.test.tsx` → "PO Delivery: states (DS-G06)"; `W/.../tracking-list.test.tsx` |
| BB25 | AC46 | main | Production ETA 2027-04-04; ATA 04-07, 04-01, 04-04 | LATE 3, EARLY −3, ON_TIME | As expected | PASS | `S/purchase/tracking/tracking-arrival.test.ts` → "AC46: ATA 2027-04-07 is LATE 3, 2027-04-01 is EARLY -3, 2027-04-04 is ON_TIME"; `T/purchase/tracking/tracking.production-items.test.ts` → "AC46: production ETA 2027-04-04 against the ATA" |
| BB26 | AC46 | screen | Finished rows in the list and the item table | "Selesai · Terlambat 3 hari" (warning), "Selesai · Lebih cepat 3 hari", "Selesai · Tepat waktu" (success) | As expected | PASS | `W/purchase/tracking/tracking-production-list.test.tsx`, `W/purchase/tracking/tracking-items-table.test.tsx` (one case per outcome); live R2, R3 |
| BB27 | AC46 | negative | No ETA or no ATA | No finish status; only "Selesai" | As expected | PASS | `S/.../tracking-arrival.test.ts`; `T/.../tracking.production-items.test.ts` → "AC46: without an ETA, or without an ATA, there is no finish status"; `W/...` → "AC46: a finished row without a finish status (no ETA or no ATA) shows only Selesai" |
| BB28 | AC47 | main | Shipment ETA 2027-04-05; ATA 04-03, 04-08, 04-05 | EARLY −2, LATE 3, ON_TIME | As expected | PASS | `S/.../tracking-arrival.test.ts` → "AC47: …"; `T/purchase/tracking/tracking.deliveries.test.ts` → "AC47: shipment ETA 2027-04-05 against the arrival date" |
| BB29 | AC47 | screen | PO Delivery tab `Semua`; shipment card | Column `Ketepatan` with the label; card label | As expected | PASS | `W/purchase/tracking/tracking-delivery-list.test.tsx`, `W/purchase/tracking/tracking-shipments-section.test.tsx` (one case per outcome; "AC47: a shipment without an ATA shows -"); live R3, R4 |
| BB30 | AC48 | boundary | Legacy shipment: ETA 2027-01-11, no transit days, ATA 2027-01-10 | "Lebih cepat 1 hari" | As expected | PASS | `S/.../tracking-arrival.test.ts`, `T/.../tracking.deliveries.test.ts` → "AC48: a legacy ETA without transit days still counts"; `W/.../tracking-delivery-list.test.tsx` → "AC48: a legacy shipment (ETA, no transit days) arrived one day earlier shows Lebih cepat 1 hari" |
| BB31 | AC49 | screen | Item auto-started 2027-03-05; open the production dialog; type 30 days | `Mulai Produksi` 05/03/2027 as text, no date input; `Estimasi Selesai` 04/04/2027 | As expected | PASS | `W/purchase/tracking/tracking-production-dialog.test.tsx` → "AC49: an item auto-started by a payment on 2027-03-05 …"; live R5 |
| BB32 | AC50 | main | Item without a start; save 30 days on 2027-03-10 | Start and actual start 2027-03-10, ETA 2027-04-09 | As expected | PASS | `T/purchase/tracking/tracking.server-dates.test.ts` → "AC50: the first save with 30 days on 2027-03-10 …"; `W/.../tracking-production-dialog.test.tsx` → "AC50: …" |
| BB33 | AC51 | main | ETA 2027-04-04; `Tandai Selesai` on 2027-04-07 | ATA 2027-04-07, stage `Siap kirim`, `Terlambat 3 hari` | As expected | PASS | `T/.../tracking.server-dates.test.ts` → "AC51: finished true on 2027-04-07 …"; `W/.../tracking-production-dialog.test.tsx` → "AC51: Tandai Selesai sends finished true …"; live R6 |
| BB34 | AC51 | main | `Batalkan Selesai` | ATA cleared, stage `Diproduksi supplier` (A21) | As expected | PASS | `T/.../tracking.server-dates.test.ts` (Batalkan Selesai describe); `W/.../tracking-production-dialog.test.tsx` → "AC51 (A21): Batalkan Selesai …"; live R7 |
| BB35 | AC52 | negative | Production body with `planned_start_date`, `actual_start_date`, `actual_finish_date`; shipment body with `shipped_on` | 422, nothing stored | As expected | PASS | `T/.../tracking.server-dates.test.ts` → "removed date fields answer 422 (BR35: AC52)" |
| BB36 | AC53 | main | Add a shipment on 2027-03-01 with 35 days; edit the days later | Ship date 2027-03-01, ETA 2027-04-05; the edit keeps the ship date | As expected | PASS | `T/.../tracking.server-dates.test.ts` → "AC53: …"; `W/.../tracking-shipment-sheet.test.tsx` → "AC53: the ship date is today as text …"; live R8 |
| BB37 | AC53 | boundary | Save at 2027-03-01T17:30Z (2027-03-02 WIB) | Ship date and ETA by the Jakarta day | As expected | PASS | `T/.../tracking.server-dates.test.ts` (UTC vs Jakarta cases) |
| BB38 | BR35 | negative | Saved legacy shipment without a ship date | No `Lama Pengiriman` input; text "Pengiriman lama tanpa tanggal kirim …"; no `transit_days` sent | As expected | PASS | `W/.../tracking-shipment-sheet.test.tsx`, `W/.../tracking-form.test.ts` (`shipmentTransitDaysAvailable`); `T/.../tracking.shipment-days.test.ts` → "days on a legacy shipment without a ship date answer 422 …" |
| BB39 | AC54 | negative | New shipment without a document (and without a destination) | 422 at `documents` "Lampirkan minimal 1 dokumen untuk dikirim ke QC." (and at `destination_warehouse_slug`); nothing stored; the sheet shows the field message before any request | As expected | PASS | `T/purchase/tracking/tracking.shipment-documents.test.ts` → "AC54: a create without a document answers 422 …"; `W/.../tracking-shipment-sheet.test.tsx` → "AC54: a save without a document shows the field message …"; live R10 |
| BB40 | AC54 | main | One document and a destination | Shipment and QC incoming `AWAITING_RECEIPT` stored | As expected | PASS | `T/.../tracking.shipment-documents.test.ts` → "AC54: with one document and a destination …"; live R10 (`QCI-202612-00001`) |
| BB41 | AC55 | negative | Legacy shipment without a document: edit without one | 422 at `documents`, revision kept | As expected | PASS | `T/.../tracking.shipment-documents.test.ts` → "AC55: a legacy shipment without a document answers 422 …"; `W/.../tracking-form.test.ts` → "AC55: …" |
| BB41a | AC55 | main | Same shipment: attach one document and save | Stored; QC incoming created | As expected | PASS | `T/.../tracking.shipment-documents.test.ts` → "AC55: after attaching a document the edit is stored …"; live R10 |
| BB41b | AC55 | boundary | Received legacy shipment without a document: edit a reference or note | Stored (BR6 exemption) | As expected | PASS | `T/.../tracking.shipment-documents.test.ts` → "BR36 does not apply after Terima Fisik …" |
| BB42 | AC56 | negative | New shipment with item B in production (and an item without a production row); local and import PO | 422 at B "Produksi item ini belum selesai."; nothing stored | As expected | PASS | `T/.../tracking.shipment-documents.test.ts` (BR37 describe, "AC56 on an import PO …") |
| BB42a | AC56 | main | New shipment with only finished item A | Stored | As expected | PASS | `T/.../tracking.shipment-documents.test.ts` → "AC56: a shipment with only A is stored …" |
| BB43 | AC57 | main | Stored quantity of an unfinished item; edit the note only | Stored | As expected | PASS | `T/.../tracking.shipment-documents.test.ts` → "AC57: …" (note edit) |
| BB43a | AC57 | negative | Same shipment: raise the quantity 100 → 120 | 422 at the item | As expected | PASS | `T/.../tracking.shipment-documents.test.ts` → "AC57: …" (raise) |
| BB44 | AC58 | screen | Item A finished with shippable qty, B in production | `Kirim` only on A beside `Ubah progres`; no header `Tambah Pengiriman`; `Kirim` opens the sheet with A at its shippable qty; without the document keys no `Kirim` | As expected | PASS | `W/.../tracking-detail.test.tsx` → "AC58 …" (three cases), "S3-C review, BR36: Kirim needs the document keys …"; live R9 |

## Live browser QA (2026-12-12)

| ID | Steps | Expected | Actual | Result |
|---|---|---|---|---|
| L1 | Writer opens `PO Tracking` | Menu has `PO Tracking` and `PO Delivery`; tabs; four KPI tiles; columns; PO date ascending | KPI: 48 PO, 277 items, 7.826.403 Pcs · 39 ROLL, 17 suppliers; dates ascending | PASS |
| L2 | Scroll to the end of the list | Next page loads without a click | Runner scrolled the page, not the table, and saw 50 of 277 with `Muat lagi`. Orchestrator scrolled the table container: 100, then 150 of 277 loaded without a click | PASS (orchestrator recheck) |
| L3 | Search PO-202611-0014; `Ubah Progres` | 3 rows; KPI follow; production dialog opens | As expected. The dialog shows the dates form of `main`, because the days form is S2 (branch note above) | PASS (S3 part) |
| L4 | `Tambah Pengiriman` with 35 days; then 366 | No ETA input; ETA 16/01/2027; 366 → "Isi bilangan bulat 0 sampai 365."; save | As expected; the card shows 35 hari and ETA 16 Jan 2027 | PASS |
| L5 | `PO Delivery` | Tab `Dalam Perjalanan` lists the shipment (35 hari, ETA, ATA -, `Dalam Perjalanan`); `Semua` too; back from the detail returns to PO Delivery | As expected (`/purchase/delivery?tab=all`) | PASS |
| L6 | Tab `Riwayat` | Per-PO history list | 39 rows of completed PO | PASS |
| L7 | Account without tracking read | No menu entries; `/purchase/delivery` denied | As expected | PASS |
Rerun after the S2 merge and Amendment S3-A (head `309dbbf3b`; the QA clone got one arrived shipment for PO-202611-0014: shipped
01/11/2026, 35 days, ETA 06/12/2026, ATA 04/12/2026, set by SQL in the clone only):

| ID | Steps | Expected | Actual | Result |
|---|---|---|---|---|
| R1 | `Ubah Progres` on PO-202611-0014 | Days form of S2: `Mulai Produksi`, `Lama Produksi (hari)`, read-only `Estimasi Selesai` (no date picker) | As expected (the actual dates keep the module wording "(supplier)") | PASS |
| R2 | Start 01/11/2026, 30 days (estimate 01/12/2026), actual finish 04/12/2026; save | List row "Selesai · Terlambat 3 hari" | As expected | PASS |
| R3 | Tracking detail | Production cell "ETA 01 Des 2026 … Terlambat 3 hari"; shipment card ETA 06 Des 2026, ATA 04 Des 2026, "Lebih cepat 2 hari", `Tiba` | As expected | PASS |
| R4 | PO Delivery tab `Semua`, then `Dalam Perjalanan` | Column `Ketepatan` "Lebih cepat 2 hari", status `Tiba`; the arrived shipment is not in transit | As expected ("Tidak ada pengiriman dalam perjalanan.") | PASS |
| R5 | Amendment S3-B, desktop 1440, PO-202611-0004 item SHR-10 auto-started 12/12/2026; open `Ubah progres`; type 30 | `Mulai Produksi` 12/12/2026 as text; `Estimasi Selesai` 11/01/2027; no calendar in the dialog | As expected | PASS |
| R6 | Save 30 days, then `Tandai Selesai` | Row `SIAP KIRIM`, "Aktual: 12 Des 2026 – 12 Des 2026", "Lebih cepat 30 hari" | As expected | PASS |
| R7 | `Batalkan Selesai` | Row `DIPRODUKSI SUPPLIER`, actual finish "—" | As expected | PASS |
| R8 | `Tambah Pengiriman`, type 35 | `Tanggal Kirim` "Hari ini (12/12/2026)" as text; ETA 16/01/2027; no calendar | As expected | PASS |
| R9 | Amendment S3-C, desktop 1440, production build, full flow from a WO: unit FP Import Oktober 2026 signed, 36 WO approved in bulk, signed `Diketahui` (DIRILIS), `Tambah ke PO` → draft → USD, terms 30/70 → `Ajukan Persetujuan` → approved by a second account → POI20261031001 `Dipesan`; payment; 30 days; `Tandai Selesai` | Header without `Tambah Pengiriman`; item row `SIAP KIRIM` | As expected | PASS |
| R10 | Edit the shipment saved before S3-C without a document; `Simpan` without a file; then a Packing List PDF and GRM Manukan | "Lampirkan minimal 1 dokumen untuk dikirim ke QC." and "Gudang tujuan wajib dipilih"; then stored, card "Di QC", `QCI-202612-00001` | As expected | PASS |
| R11 | QC Incoming `Terima Fisik` (SJ number, SJ date, Surat Jalan file, 5000) | `RCV-202612-000001`; tracking card `TIBA`, ATA 12 Des 2026, "Lebih cepat 35 hari"; PO Delivery `Semua` row the same | As expected | PASS |
| R12 | Final build (`408a31099` code), live full flow, unit FP Import November 2026: `Tandatangani` (pian) | Unit DIAJUKAN | As expected | PASS |
| R13 | Kebutuhan WO November 2026: select all per page → `Setujui N WO` (86 of 86) → `Tandatangani (Diketahui)` | DIRILIS | As expected | PASS |
| R14 | WO STICKER PLAT 120ML MR. FANTASTIC EXT → `Tambah ke PO` → existing draft of SHENZEN KINGGUAND (CNY) → terms 30/70 with due dates → `Ajukan Persetujuan` | MENUNGGU PERSETUJUAN; the WO 1100 merged into the existing draft line (1100 manual + 1100 WO = 2200, allocation 1100) | As expected (merge by supplier and currency, existing design) | PASS |
| R15 | Approver (purchase-staff) `/purchase/po/approvals` → `Setujui PO` | "PO Disetujui … POI20261120001 berhasil diterbitkan.", DIPESAN | As expected | PASS |
| R16 | pian `Catat Pembayaran` ¥30.797,00 (term 1 + half of term 2) | "Pembayaran tercatat. Cek PO Tracking produksi."; banner `Buka PO Tracking` | As expected | PASS |
| R17 | Tracking detail before finish; then 30 days, `Simpan`, `Tandai Selesai` | No header `Tambah Pengiriman`, no `Kirim`; after: SIAP KIRIM, ETA 11 Jan 2027, "Lebih cepat 30 hari", `Kirim` beside `Ubah progres` only on that item | As expected | PASS |
| R18 | `Kirim` → sheet: "Hari ini (12/12/2026)", qty 2200 filled, 35 days → ETA 16/01/2027; `Simpan` without a document | "Lampirkan minimal 1 dokumen untuk dikirim ke QC.", "Gudang tujuan wajib dipilih"; nothing sent | As expected | PASS |
| R19 | Attach a Packing List PDF, GRM Manukan, `Simpan` | "Di QC" done, `QCI-202612-00002`; `Kirim` gone (nothing left to ship) | As expected | PASS |
| R20 | QC `Terima Fisik` (SJ-QA-002, SJ date, Surat Jalan file) | `RCV-202612-000002`; tracking ATA 12 Des 2026, "Lebih cepat 35 hari", TIBA; PO Delivery `Semua` the same | As expected | PASS |
| R21 | purchase-staff bell | "Pembayaran tercatat, cek PO Tracking produksi · POI20261120001 · ¥30.797,00"; click opens `/purchase/tracking/po-454653a5-1b2` | As expected | PASS |

## White box

| ID | BR / AB | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR21 | `packages/shared/src/purchase/tracking/tracking-timeline.ts` | steps 1–7 of flow.md | BB1–BB4 | PASS | pure function, today passed in |
| WB2 | BR22–BR24 | `apps/api/src/modules/application/purchase/tracking/internal/production-items.shared.ts`, `tracking.service.ts` (`listProductionItems`) | one CTE, page + totals in one snapshot; scope before totals; active status bound from `PURCHASE_TRACKING_ACTIVE_STATUS` | BB5–BB9, BB20 | PASS | BE-SEC-02, -04 |
| WB3 | BR25 | `tracking.service.ts` (`listDeliveries`) | tabs, order, status, late days, search escape | BB15, BB18, BB19 | PASS | BE-SEC-01 accepted (volume) |
| WB4 | BR26, BR27, T40 | `tracking.service.ts` (`resolveTransit`, `runCreateShipment`, `runUpdateShipment`); shared shipment requests | PATCH matrix; legacy ETA; `eta_date` refused | BB10–BB14, BB17 | PASS | |
| WB5 | BR28 | `apps/web/src/features/purchase/tracking/components/tracking-production-list.tsx`, `tracking-delivery-list.tsx`, `tracking-history-list.tsx`; `sidebar.config.ts`; `scripts/parity/allowlist.ts` | infinite feeds; held-PO filter; menu gate; documented FE-only route | BB16, BB21, BB22 | PASS | |
| WB6 | AB4 | `readableCategories` (`tracking.service.ts:166-170`) in both lists | category scope before paging and totals | BB20 | PASS | |
| WB7 | ui.md | `tracking-detail.tsx` back link; `parseTrackingDetailSearch` | origin validated (only `delivery`), no open redirect | BB23 | PASS | |
| WB8 | BR33, BR34 | `packages/shared/src/purchase/tracking/tracking-arrival.ts` (`purchaseTrackingArrival`); `tracking.service.ts` (`listProductionItems`, `listDeliveries` fill `finish_*`, `arrival_*`); web labels in `tracking.labels.ts`, list cells, item table, shipment card | ATA − ETA; 0 / > 0 / < 0; null without either date; legacy ETA counts; `late_days` unchanged | BB25–BB30 | PASS | Amendment S3-A |
| WB9 | N8 merge | merge `8d6b84824` (conflict resolutions; `tracking.service.ts` row now carries `production_days`, `check_required`) | both slices' behavior kept | CODE branch r3 a1; api 465, web 1091 after the merge | PASS | |
| WB10 | BR35 | `tracking.service.ts` (`runSetProduction`, `runCreateShipment`, `runUpdateShipment`); shared production and shipment requests; `tracking-form.schema.ts` (`shipmentTransitDaysAvailable`), production dialog, shipment sheet | server start, `finished` true/false/absent with stage, ship date before the document checks, Jakarta day, `finished` in the request hash | BB31–BB38 | PASS | CODE r4 b APPROVED, r4 f F1 fixed (r5) |
| WB11 | BR36–BR38 | `tracking.service.ts` (`assertDocumentFields`, `assertProductionFinished`, precheck before upload, BR6 skip); `tracking-access.ts` (`canSend`); item table `Kirim`; shipment sheet | guards before any file write and inside the lock; new or raised items only; received shipments exempt | BB39–BB44 | PASS | CODE r6 b APPROVED; r6 f F1 fixed (r7) |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-11-termin-tracking-s3-be-security.md` | 0 (BE-SEC-04 fixed; -01, -02, -03 low, risk accepted) | PASS |
| fe | `docs/reviews/2026-12-11-termin-tracking-s3-fe-security.md` | 0 (F1–F3 fixed) | PASS |

CODE review (another model family): `codex:gpt-6-luna` medium. Track be: round 1 APPROVED (q2 F1 rejected with evidence).
Track fe: round 2 APPROVED. Whole branch: round 2b APPROVED at `e12d0b886`; round 3 (S2 merge and Amendment S3-A) APPROVED at `309dbbf3b` (`docs/reviews/2026-12-12-termin-tracking-s3-code-branch-r3-{a1,a2,a3}.md`). Amendment DESIGN+PLAN: r2 APPROVED.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | info (rollout prerequisite) | live QA setup | PO Tracking and PO Delivery need `purchase:tracking:read`; no active development account holds the tracking keys (L531) | user (RBAC administrator) | rollout note in the PR |
| Q2 | low (pre-existing) | live L7 | The denial screen of a tracking route shows the breadcrumb "ERP ERP"; the existing `/purchase/tracking` shows the same on `main`, so it is not from this slice | - | reported to the user; not changed here |
| Q4 | low (environment) | final verify | 8 API benchmark tests failed: the worktree `.env` used `REDIS_DB=4`, equal to a parallel worker index; moved to 14, the suite passed 10091/10091 (L534) | orchestrator | fixed (environment only) |
| Q3 | info | live L4 | In dev mode the TanStack Devtools button covers `Simpan` of the shipment sheet at the narrow pane width; the production build has no Devtools | - | no change |
| Q5 | info (rollout prerequisite) | live R10 | BR36 needs the document keys (PO category `receive` + `qc:incoming:create`) for every shipment save; Purchasing roles without them see no `Kirim` | user (RBAC administrator) | rollout note |
| Q6 | low (pre-existing, out of scope) | live R11 | After `Terima Fisik` the item progress shows "Diterima 5.000" while the lot is still "Belum dihitung"; behavior of shipment-arrival, not of this slice | - | reported to the user |
| Q7 | info (environment) | dry run | The preview `.env` S3 key is refused by the provider; the preview used a local MinIO bucket, so no file reached the shared bucket | orchestrator | environment only |
| Q8 | none (not reproduced) | live R14 | Reported by the live run: the toast link `Lihat draft` opened the PO list. Recheck 2026-12-12: the link `href` is `/purchase/po/<draft slug>` and a click opens the draft (`DRAFT PO-CDB5AC12-276`). The toast closes after 4 s, so a late click misses the link; that is the likely cause of the report | - | closed, no change |
| Q9 | info (decided) | live R18 | `Nomor SJ` and `Tanggal SJ` stay optional in the shipment sheet; `Terima Fisik` asks them when empty. User 2026-12-12: "bisa diisi purchase atau QC saja" — either Purchasing or QC fills them; current behavior kept | user | closed, no change |
| Q10 | info | live R20 | The PO Tracking lists did not show the new PO on page 1 without a search (list order); the search found it | - | no change |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael (QA), 2026-12-12.
