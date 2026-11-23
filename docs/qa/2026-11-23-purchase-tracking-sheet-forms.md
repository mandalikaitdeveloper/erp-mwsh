# QA: Purchase tracking sheet forms, object page, and PO detail link

Date: 2026-11-23 · Branch: `feature/purchase-tracking-sheet-forms` · Plans: [sheet forms](../plans/2026-11-23-purchase-tracking-sheet-forms.md), [object page](../plans/2026-11-23-purchase-tracking-detail-object-page.md), [PO detail link](../plans/2026-11-23-po-detail-tracking-link.md)
Modules: [purchase/tracking](../modules/purchase/tracking/README.md), [purchase/receipt-flow](../modules/purchase/receipt-flow/README.md)
Head commit: `248e4ccc8` (code; later commits add only this report, ledger rows, and review records) · Team mode: solo · QA holder: Mikael Aditya N (run by claude:opus)
Result: PASS · Sign-off: claude:opus (QA run), 2026-11-23; black box delegated by the user ("lanjutkan hingga PR jika test dan QA PASS semua")

Fast tier: a QA report is not required (`docs/qa/README.md`). The user asked for QA before the PR on 2026-11-23.

## Environment

- API: `:3000` (dev API of another worktree; this branch has no `apps/api` change) · Web: `http://localhost:3011` (this worktree, `vite dev`) · Database: development database, no production data
- Accounts per role: Purchasing staff with tracking read and write (QA Purchasing session). Reader and no-permission cases come from UI tests.
- Tools: Orca embedded browser (Chromium), OS in dark mode; a 390 px same-origin iframe for the phone width (L221)
- Writes: none. The black box ran only cases that send no write; save paths are proven by UI and logic tests (White box).

## Black box

Screenshots: `.design-board/qa/tracking-sheet/` (local, not committed).

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | PO detail link | main | Open PO-202611-0016 (Sebagian Diterima) detail, click `Lihat Pelacakan` | Tracking detail of the same PO, tab Aktif | `/purchase/tracking/po-2573c714-a30?tab=active&page=1&take=25`, h1 `PO-202611-0016` | PASS | browser eval output |
| BB2 | PO detail link | main | Open a Diterima PO (POL20260918001) detail | Link to the tracking detail with tab Riwayat | `href=/purchase/tracking/legacy-po-pol20260918001?tab=history&page=1&take=25` | PASS | `bb10-received.png` |
| BB3 | DS-F03 | main | Open the tracking detail | Sticky header: back link, PO number + status pills, supplier · category, one primary action, anchors; topbar `Pelacakan PO` | As expected; topbar `ERP > Pelacakan PO` | PASS | `bb3-anchor.png` |
| BB4 | DS-F06 | main | Click the anchor `Riwayat Perubahan` | The section shows below the sticky header | `#tracking-changes`, section top below the header | PASS | `bb3-anchor.png` |
| BB5 | AC2, AC12 | negative | `Tambah Pengiriman`, `Simpan` with no quantity | Field message at the items | `Isi kuantitas minimal satu item PO`; no request | PASS | `bb4-empty-save.png` |
| BB6 | Metode | negative | Pick `Lainnya`, leave the text empty, `Simpan` | Field message at Metode lainnya | Options: Laut (SEA), Udara (AIR), Darat (Truk ekspedisi), Kurir, Diambil sendiri, Lainnya; message `Isi metode pengiriman` | PASS | `bb5-lainnya.png` |
| BB7 | DS-O05, DS-W04 | main | Change a quantity, `Batal`, then `Batal` in the question | Question `Buang perubahan?`; the draft stays | One dialog open, quantity 150 kept | PASS | `bb6-discard.png` |
| BB8 | DS-O05 | main | Same draft, `Batal`, then `Buang perubahan` | The sheet closes | 0 dialogs open | PASS | browser eval output |
| BB9 | Metode legacy | boundary | `Ubah` on the shipment saved as `SEA`, `Simpan` with no change | Metode shows `Laut (SEA)`; message that a change is needed; no request | `Laut (SEA)`; `Minimal satu data pengiriman harus diubah` | PASS | `bb7-no-change.png` |
| BB10 | receipt flow AC2 | negative | `Tandai Tiba` on SJ-02, submit with no warehouse and no file | Item list first; SJ number prefilled; field messages | First block `Item Pengiriman`; SJ `SJ-02`; `Gudang QC wajib dipilih`, `File Surat Jalan wajib diunggah` | PASS | `bb9-arrival.png` |
| BB11 | L253 | boundary | OS in dark mode, open the arrival sheet | Textarea keeps the light background | `prefers-color-scheme: dark` true; textarea background transparent on the light sheet (was `oklab(... / 0.3)`) | PASS | `bb9-arrival.png` |
| BB12 | DS-L02, DS-L05 | boundary | Tracking detail and shipment sheet at 390 px | No page scroll to the side; sheet full width; table scrolls in its box | document width 388; sheet width 388; one column | PASS | `bb12-mobile-detail.png`, `bb12-mobile-sheet.png` |
| BB13 | Q1 | main | Arrived shipment row as a writer | Row label matches the sheet (`Ubah`, editable header, items locked) | After `248e4ccc8`: SJ-01 row shows `Ubah`; sheet `Ubah Pengiriman` with the note `Pengiriman sudah tiba. Item dan kuantitas terkunci; koreksi lewat QC.` | PASS | `bb13-arrived-ubah.png`; `tracking-shipments-arrival.test.tsx` |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | Metode presets | `apps/web/src/features/purchase/tracking/tracking-form.schema.ts` (`shipmentFormDefaults`, `transportMethodValue`) | preset label, `Lainnya` text, saved value outside the list | `tracking-form.test.ts` → `accepts a preset method and converts it to the stored label`, `requires text for Lainnya and converts the custom value`, `maps a saved method outside the preset list to Lainnya` | PASS | |
| WB2 | Metode legacy | same file (`matchingTransportOption`, `shipmentFormToUpdateRequest`) | saved code kept on an unchanged choice; label on a new choice | `tracking-form.test.ts` → `matches a saved transport code to its preset choice`, `keeps a saved transport code unchanged when another field changes`, `sends the preset label when the transport choice changes` | PASS | No audit rewrite of `SEA` |
| WB3 | Metode errors | `tracking-form.schema.ts` (`shipmentFieldForApiPath`), `tracking-shipment-sheet.tsx` (resolver) | server and client `transport_method` errors to the visible control | `tracking-shipment-sheet.test.tsx` → `a transport method server error is shown at Metode`, `a client transport method error from the wire schema is shown at Metode` | PASS | |
| WB4 | DS-O05 | `tracking-shipment-sheet.tsx` (`requestOpenChange`) | dirty asks, clean closes, saving blocks, success closes | `tracking-shipment-sheet.test.tsx` → `Batal asks to discard after a field changes`, `an unchanged draft closes without a discard question`, `confirming the discard closes the sheet`, `a successful save leaves without a question` | PASS | |
| WB5 | AC19, AC32, stale | `tracking-shipment-sheet.tsx` | conflict, reload, double submit | `tracking-shipment-sheet.test.tsx` → `keeps the input and blocks Simpan until the user reloads`, `two submits of valid data in one render send one create until it settles, so two payloads never make two shipments` | PASS | Unchanged logic, moved tests |
| WB6 | DS-C08 | `tracking-shipments-section.tsx` (`ShipmentStatus`) | neutral, info, success, warning | `tracking-shipments-arrival.test.tsx` → `uses semantic tones for shipment status, overdue arrival and a missing ETA` | PASS | |
| WB7 | History | `tracking-change.ts` (`formatValue`, `describeTrackingChange`) | revision hidden; date part formatted | `tracking-change.test.ts` → `omits revision metadata while keeping user changes`, `keeps a UTC-midnight business date in its stored calendar day` | PASS | Passed with `TZ=America/New_York` |
| WB8 | PO link | `apps/web/src/features/purchase/po/components/po-tracking-link.tsx` | status in the tracking list; read access; tab by status | `po-detail.test.tsx` → `shows tracking link for ORDERED PO and opens the active tab`, `opens tracking history for a RECEIVED PO`, `opens tracking history for a CANCELLED PO`, `hides tracking link for %s PO` (DRAFT, PENDING_APPROVAL), `hides tracking link without tracking read access` | PASS | Backend `requirePerm` unchanged |
| WB9 | DS-F03 | `apps/web/src/components/layout/object-page.tsx`, `tracking-detail.tsx` | one heading per section; PO header unchanged | `tracking-detail.test.tsx` → `keeps each section name on one card heading`; `po-detail.test.tsx` back link icon | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| fe | `docs/reviews/2026-11-23-purchase-tracking-sheet-forms-fe-security.md` | 0 | PASS |

CODE review (another model family): `claude:opus` against executor `codex:gpt-6-luna`; round 1 (sheet forms: 2 medium, 6 low), round 2 (object page: 1 medium, 7 low), round 3 (PO link: 1 low); all fixed; records in the plan ledgers.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | BB13 | An arrived shipment row says `Lihat`, but for a writer the sheet opens as `Ubah Pengiriman` with `Simpan` (header editable, items locked). Behavior existed before this branch. | FE | fixed in `248e4ccc8` |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: claude:opus for Mikael Aditya N, 2026-11-23. Black box sign-off (solo mode): delegated by the user on 2026-11-23 (PR on a PASS result).
