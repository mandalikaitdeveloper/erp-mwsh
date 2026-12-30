# Purchase — Transaction control — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/purchase/po/` (approve, submit, detail, amend, cancel,
approval inbox, print, the new return dialog and revision parts) and `apps/web/src/features/forecast/` (unit panel, revise
dialog). Routes: `apps/web/src/app/(application)/purchase/po/` (no new route). QA report (black box per AC):
`docs/qa/<YYYY-MM-DD>-purchase-transaction-control.md`.

Status of every item in this file: `implemented` (records closed at T81, 2026-12-29). Rules and examples: [README](README.md). Endpoints:
[api.md](api.md). Fields: [data.md](data.md). States and calls: [flow.md](flow.md). The base screens are PU1
([draft-po-management ui.md](../draft-po-management/ui.md)) and PU2 (`draft-flexibility/ui.md`, merges into `staging` first);
this file lists only what PU3 adds or changes.

## Screen design decisions

| ID | Decision | Choice | Alternatives | Rule or source |
|---|---|---|---|---|
| U1 | Task | The Approver PO approves a PO, a revision, a split, or a cancel with the "Dokumen PO TTD CSCO". Staff Purchase returns WOs of a draft to PPIC, and submits a revision, a split, or a cancel of an Ordered PO. PPIC revises a unit while its WOs sit on Draft POs. A few times per day per role | – | README Purpose |
| U2 | Document upload place | Inside the existing approve dialog "Setujui PO" and, with the approval setting off, inside the existing submit dialog "Terbitkan PO". No upload elsewhere; no upload before the approve | A document section on the detail with its own upload; a step "Menunggu Dokumen CSCO" | README BR2, BR3, BR6 (user D5) |
| U3 | Upload control | One dropzone `Card` per document (the term-document dropzone pattern, moved to `components/ui/` as `FileDropzone` because this is its second use), with a local preview: an `<img>` for JPG and PNG, an `<iframe>` of the object URL for PDF, file name and size. "Ganti File" and "Keluarkan" beside it | A plain file input; no preview | README BR2 ("preview"); Coding guideline 3 (second use moves to the shared place); DS-N04 |
| U4 | Approve button state | "Setujui" stays disabled until a valid file is attached; the reason "Lampirkan Dokumen PO TTD CSCO" shows beside it. A file of another type or above 50 MB shows the field message and keeps the button disabled | Enable and fail on the server | README BR2 (user D5: disabled until a file is attached). The server refuses too (422) |
| U5 | One approval worklist | The existing `/purchase/po/approvals` gains the column "Jenis" ("PO Baru", "Revisi", "Split A/B", "Cancel Sisa") and a select "Jenis" in the existing filter bar. A revision row opens the PO detail at its revision banner | A second inbox for revisions | README D2 |
| U6 | Where a revision is decided | The PO detail. A pending revision shows a warning `Alert` banner under the header with "Lihat Perbandingan". For the Approver PO the header shows "Setujui Revisi" (primary) and "Kembalikan Revisi". For the requester and the other holders of the request key the banner shows "Tarik Revisi" (U19) | Decide from the worklist row | DS-B01, DS-B03; the PO approve is decided on the detail today |
| U7 | Compare view | A read-only side panel "Perbandingan Revisi" (`Sheet`): one row per changed field "Field / Sebelum / Sesudah", grouped Header, Baris, Biaya, Termin. A split shows two columns "PO A" and "PO B" per line | A page; a dialog | DS-F04 (a read-only panel, no form); README BR19 |
| U8 | Split entry | The existing sheet "Ubah PO" gains the column "Qty ke PO B" per line (user D6). Any "Qty ke PO B" above 0 makes the request a split: the other edit fields turn read-only with the hint "Split diajukan terpisah dari perubahan lain", and two split blocks show (U20) | A new split page | README BR24, BR28, D6, D9. Known deviation row DS-F04 below |
| U9 | Outcome hint in "Ubah PO" | A line above the footer tells the outcome before the save: "Perubahan ini langsung berlaku sebagai Rev <n>" or "Perubahan ini menunggu persetujuan Approver PO". The server decides; the hint uses the same field list ([api.md](api.md#revision-classification)) | No hint | README BR20; S10 (the server classifies, the hint is only a hint) |
| U10 | Return of WOs | A `Dialog` "Kembalikan WO ke PPIC" from the detail menu "Lainnya" of a `DRAFT`: a checklist of the WOs of the draft, the impact preview, and the reason. No quantity entry | An object page as the PU2 actions | DS-F04 (a decision with a reason; the list is a fixed checklist, no line edit); README BR9, BR10 |
| U11 | Approval progress | A section "Progres Persetujuan" on the detail of every status, above "Persetujuan": steps with status, actor and time, stacked on phones | A stepper in the header | README BR7; DS-F03 (key facts stay at most 5) |
| U12 | Document card | A section "Dokumen PO TTD CSCO": status pill "Ada" or "Belum ada", the active document (name, Rev, uploader, time), "Lihat" (presigned URL in a new tab), and "Riwayat Dokumen" (a read-only side panel with every document) | A column in the lines table | README BR4, BR8 |
| U13 | Rev label | The detail header shows "Rev <n>" beside the PO number when `revision_no` ≥ 1. The summary fact "Versi" is renamed "Versi Data" and keeps `version` (the lock counter), so the two numbers never share one label | Hide `version` | README BR19, BR18 of the README ("version is not a revision number"); D4 |
| U14 | Print | A PO without a number prints "Menunggu Persetujuan" in the "PO Number" cell. A PO with `revision_no` ≥ 1 prints "<number> Rev <n>". The proposed state of a pending revision prints from "Perbandingan Revisi" → "Cetak Usulan": "Menunggu Persetujuan" in the number cell and "Usulan Rev <n>" under it; a split prints PO A and PO B as two documents | Print the number before the approve | README BR5, D4, D7; BR21 and BR25 need a document to sign (U14 is how the CSCO gets one) |
| U15 | Recommendation labels | The unit panel tab "Total Pembelian" gains the column "Status PO" per WO: "Terhubung ke PO <nomor>", "Draft PO akan disesuaikan", or "Dikembalikan Purchase" with the reason below it. The WO edit shows the server 409 text for a locked WO | A chip in each of the three Recommendation tables | README BR11, BR14; the tab is the one place with one row per WO (PU1 BR18) |
| U16 | Uncertain outcome | Every new or changed write dialog adopts DS-M07: approve, submit, "Ubah PO", "Batalkan Sisa", "Kembalikan WO ke PPIC", "Setujui Revisi", "Kembalikan Revisi", "Tarik Revisi". One `idempotency_key` per dialog open; a changed file or field after a refusal makes a new key | Error toast | DS-M07, FS10, FS12; [api.md](api.md#idempotency-and-resend) |
| U17 | Bulk submit with the setting off | "Ajukan Persetujuan (<n>)" stays, but with the setting off every draft fails with "Terbitkan satu per satu dengan Dokumen PO TTD CSCO" in the "Hasil" dialog. The toolbar shows the hint beside the action while the setting is off | Hide the action | README BR6 (a document per PO); PU1 BR12. See README problem note in the plan |
| U19 | Withdraw of a waiting revision | A `Dialog` "Tarik Revisi" from the revision banner: the reason (required) and the finishing action "Tarik" (`destructive`). Shown to the holders of the request key of the PO category (`:amend` for a revision or a split, `:order` for a cancel); the server decides (`viewer_can_withdraw` is a hint) | A row action in the "Revisi PO" table | README BR29 (user D10); DS-M03 (a decision with a reason) |
| U20 | Split charges and terms of PO B | Split mode of "Ubah PO" shows two blocks under the lines. "Biaya Tetap": one row per FIXED charge of PO A with a select "Tetap di PO A" (default), "Pindah ke PO B", "Dibagi"; the row shows the amount of A and B from the choice. Percent charges show one read-only line "Biaya persentase berlaku untuk tiap PO". "Termin PO B": a radio "Salin pola PO A" (default) or "Atur termin PO B"; the second shows the existing amend payment-terms editor (`amend-payment-terms`) for PO B inside the same sheet | A step page for PO B | README BR24, BR28 (user D9); no new page (D6) |
| U18 | UI text | Indonesian, DS-W01–W05. New terms (README C12): "Dokumen PO TTD CSCO", "Rev <n>", "Kembalikan WO ke PPIC", "PO A" and "PO B" | – | `AGENTS.md` → Language |

### Known deviations kept

| Rule | Screen | Reason |
|---|---|---|
| DS-F04 side panel with line items | Sheet "Ubah PO" (`features/purchase/po/components/actions/amend-drawer.tsx`) holds the line grid today and gains "Qty ke PO B" | User decision D6 (2026-12-29): the split lives in the existing drawer, no new page. The row is in `docs/DESIGN.md` → Known Deviations (T81) |
| DS-F02 worklist with a filter row | `/purchase/po/approvals` keeps its search and category filter and gains "Jenis" | Existing screen (PU1); user D2 asks for a type filter |

## Screen flow

Approver PO (`purchase:po:<category>:read`, `:approve`). Entry point: `/purchase/po/approvals`.

```mermaid
flowchart LR
  inbox["/purchase/po/approvals (column Jenis)"] -->|"row PO Baru"| detail["/purchase/po/$slug"]
  inbox -->|"row Revisi, Split A/B, Cancel Sisa"| detail
  detail -->|"Setujui PO"| approve{{"Setujui PO dialog with upload"}}
  detail -->|"Minta Koreksi (existing)"| correction{{"Minta Koreksi dialog"}}
  detail -->|"Lihat Perbandingan"| compare[/"Perbandingan Revisi panel"/]
  detail -->|"Setujui Revisi"| revApprove{{"Setujui Revisi dialog with upload"}}
  detail -->|"Kembalikan Revisi"| revReturn{{"Kembalikan Revisi dialog"}}
  approve -->|"Setujui"| detail
  revApprove -->|"Setujui"| detail
  revReturn -->|"Kembalikan"| detail
```

Staff Purchase (`<category>:read`, `:write`, `:order`, `:publish`, `:delete`, `:amend`). Entry point: `/purchase/po`.

```mermaid
flowchart LR
  list["/purchase/po"] -->|"row"| detail["/purchase/po/$slug"]
  detail -->|"Lainnya, Kembalikan WO ke PPIC (DRAFT)"| ret{{"Kembalikan WO ke PPIC dialog"}}
  detail -->|"Terbitkan PO (setting off)"| submit{{"Terbitkan PO dialog with upload"}}
  detail -->|"Ubah PO (ORDERED)"| amend[/"Ubah PO sheet with Qty ke PO B"/]
  detail -->|"Lainnya, Batalkan Sisa"| cancel{{"Batalkan Sisa dialog"}}
  detail -->|"Cetak PDF"| print[/"Print host"/]
  detail -->|"Lihat Perbandingan, Cetak Usulan"| print
  ret -->|"Kembalikan"| detail
  amend -->|"Simpan"| detail
  cancel -->|"Ajukan Pembatalan"| detail
  detail -->|"Tarik Revisi (pengaju)"| withdraw{{"Tarik Revisi dialog"}}
  withdraw -->|"Tarik"| detail
```

PPIC (`forecast:rm:read`, `:submit`, `:workorder-write`). Entry point: `/forecast/rm?group=<group>` (and the Prodev and
Discontinue screens), the bell.

```mermaid
flowchart LR
  bell["Bell notification WO dikembalikan"] -->|"row"| rm["/forecast/rm?group=... unit panel"]
  rm -->|"Mulai Revisi"| revise{{"Mulai Revisi dialog"}}
  revise -->|"Mulai Revisi"| rm
  rm -->|"tab Total Pembelian"| totals[/"Status PO per WO"/]
  rm -->|"edit WO (existing)"| edit{{"WO edit, 409 for a WO terhubung ke PO"}}
```

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/purchase/po/$slug` (existing) | Document card, progress, revision banner and list, Rev label, return action, revision decisions | `purchase:po:<category>:read` | Setujui PO, Setujui Revisi, Kembalikan Revisi (`:approve`); Terbitkan PO (`:order` + `:publish`); Kembalikan WO ke PPIC (`:delete`); Ubah PO (`:amend`); Batalkan Sisa (`:order`); Tarik Revisi (`:amend` or `:order`, by type) | implemented |
| `/purchase/po/approvals` (existing) | Column "Jenis" and filter | `purchase:po:<category>:approve` | none new | implemented |
| `/purchase/po` (existing) | Bulk submit hint with the setting off; no new tab (PU1 five tabs kept) | read key | none new | implemented |
| Print host (existing `po-print.ts`) | "Menunggu Persetujuan", "Rev <n>", proposed prints | read key | none | implemented |
| `/forecast/rm?group=<group>`, Prodev tab, Discontinue (existing unit panel) | Revise allowed with drafts; tab "Total Pembelian" column "Status PO"; history texts | `forecast:rm:read` (tab: `forecast:rm:submit` or `:approve`) | Mulai Revisi (`forecast:rm:submit`) | implemented |
| Bell popover (existing) | Two new notification texts | self-service | none | implemented |

## Elements

### Setujui PO dialog (approve, `PENDING_APPROVAL`)

Floorplan: confirm dialog (existing `ApproveDialog`, DS-M07 kept).

```wireframe
Setujui PO DPO-260110? @primary
Ringkasan: Supplier A · IDR · Total Rp35.000.000 · Kurs 1 @muted
Dokumen PO TTD CSCO*: [ Seret file ke sini atau pilih file ] PDF, JPG, PNG, maks. 50 MB @muted
Pratinjau: po-signed.pdf · 2 MB | Ganti File | Keluarkan
Alert: Status penyimpanan belum pasti. Pilih Kirim Ulang untuk memastikan. @warning
Batal | Setujui @success
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Ringkasan (existing) | approval preview: currency, rate, totals | read → `GET /api/app/purchase/po/:slug/approval-preview` (existing) | `:approve` | – |
| Dokumen PO TTD CSCO (required) | local file: name, size, type; preview (U3). Client check: PDF, JPG, PNG, at most 50 MB, not empty. A refused file shows "Format harus PDF, JPG, atau PNG" or "Ukuran maksimal 50 MB" at the field | – | `:approve` | AC1, AC4 |
| Setujui (`success`) | disabled until a valid file is attached (U4) | `POST /api/app/purchase/po/:slug/approve` (multipart: `document`, `expected_version`, `idempotency_key`); success → toast "PO disetujui", the detail reloads | `:approve`; hidden under act-as and for the submitter or creator (`viewer_can_decide`) | AC1, AC2, AC3, AC4, AC6, AC11 |
| Batal | closes; the file is dropped, nothing is sent | – | – | AC5 |

Messages. 422 `SIGNED_DOCUMENT_*` and 413 `FILE_TOO_LARGE` ("Ukuran maksimal 50 MB", AC4) → at the file field. 422 `PO_INCOMPLETE` → dialog `Alert` with the missing items, the file
stays attached. 403 → dialog `Alert` "Anda tidak dapat menyetujui PO ini". 409 stale → dialog `Alert` with "Muat Ulang".

### Terbitkan PO dialog (submit with the approval setting off)

Floorplan: confirm dialog (existing `SubmitDialog`, the `publishing` branch). With the setting on, the dialog has no upload.

```wireframe
Terbitkan PO DPO-260110? @primary
Checklist (existing) | Biaya dan Termin (existing) @muted
Dokumen PO TTD CSCO*: [ Seret file ke sini atau pilih file ] @muted
Batal | Terbitkan PO @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Dokumen PO TTD CSCO (required, only when `publishing`) | as the approve dialog | – | `:order` + `:publish` | AC9 |
| Terbitkan PO (primary) | disabled until a valid file is attached | `POST /api/app/purchase/po/:slug/submit` (multipart: `document`, `expected_version`, `expected_policy_revision`, `idempotency_key`); success → toast "PO terbit" | `:order` + `:publish`; hidden under act-as | AC9 |
| Ajukan Persetujuan (setting on, unchanged) | JSON request as today, no file | same endpoint, JSON | `:order` | – |

### PO detail `/purchase/po/$slug` (delta)

Use a display object page. The header contains the summary, actions and section navigation.
Show revision and requirement messages above the items. Place "Biaya dan Termin" after "Item PO".
Show "Penerimaan" for published orders. Follow with "Dokumen", "Persetujuan", decision history, revisions and "Riwayat".
Hide anchors for absent decisions and revisions. Cancelled orders retain their limited summary.

```wireframe
Kembali | POL20270110001 Rev 2 | Ordered @success | Work Order @muted | Setujui Revisi @success | Kembalikan Revisi | Ubah PO | Cetak PDF | Lainnya
Lainnya: Batalkan Sisa | --- (DRAFT only: Kembalikan WO ke PPIC | Hapus Draf @destructive)
Alert: Revisi menunggu persetujuan · Revisi · "Salah input harga" · Budi · 30 Des 2026 09:10 | Lihat Perbandingan | Tarik Revisi (pengaju) @warning
Dokumen PO TTD CSCO: Ada @success | po-signed-rev1.pdf · Rev 1 · Andi · 29 Des 2026 15:02 | Lihat | Riwayat Dokumen
PO Split A/B: POL20270110001-A (PO ini) · POL20270110001-B @muted
Progres Persetujuan: Recommendation Approval (Tanda tangan PPIC ✓ · Tanda tangan Manager SC ✓) | Diajukan ✓ | Persetujuan PO + dokumen ✓ | Ordered ✓
Revisi PO: Table (Rev | Jenis | Status | Alasan | Diajukan | Diputuskan | Perbandingan) @table
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Header number and "Rev <n>" | `po_number`, `revision_no` (hidden at 0) | read → `GET /api/app/purchase/po/:slug` | read key | AC27, AC28 |
| Fact "Versi Data" (renamed from "Versi") | `version` | same | read key | – |
| Revision banner (`warning` `Alert`) | `pending_revision`: `type` text ("Revisi", "Split A/B", "Cancel Sisa"), `reason`, `requested_by_name`, `requested_at`; text "Revisi menunggu persetujuan" | "Lihat Perbandingan" → Perbandingan Revisi panel; "Tarik Revisi" (`outline`, shown when `pending_revision.viewer_can_withdraw`) → Tarik Revisi dialog | read key; withdraw: `:amend` (revision, split) or `:order` (cancel) | AC28, AC32, AC33, AC41 |
| Setujui Revisi (`success`) and Kembalikan Revisi (`outline`) | shown when `pending_revision` is set and `pending_revision.viewer_can_decide` | → Setujui Revisi dialog; → Kembalikan Revisi dialog | `:approve`; hidden under act-as | AC28, AC32, AC34 |
| Ubah PO (existing) | `ORDERED` or `PARTIALLY_RECEIVED`; stays enabled while `pending_revision` is set: the sheet then allows only ETA, notes, and terms without a payable change (BR21) | → Ubah PO sheet | `:amend` | AC27, AC29, AC40 |
| Lainnya → Batalkan Sisa (existing) | `ORDERED` or `PARTIALLY_RECEIVED`; disabled with "Revisi lain masih menunggu persetujuan" while `pending_revision` is set (a cancel would be a second waiting revision, AC29) | → Batalkan Sisa dialog | `:order` | AC32 |
| Lainnya → Kembalikan WO ke PPIC (new, `DRAFT` with at least one Recommendation allocation) | `recommendation_lines` of the detail (existing) | → Kembalikan WO ke PPIC dialog | `:delete` | AC13, AC16 |
| Section "Dokumen PO TTD CSCO" | `signed_document`: status pill "Ada" (`success`) or "Belum ada" (muted, no blocker, AC12), `original_name`, `revision_no` ("Rev 0" shows as "Awal"), `uploaded_by_name`, `uploaded_at` | "Lihat" → `GET /api/app/purchase/po/:slug/signed-documents/:document_slug/download` then open the URL; "Riwayat Dokumen" → panel | read key | AC1, AC7, AC12 |
| Line "PO Split A/B" (only in a split family) | `split.family[]`: `po_number`, `slug`, `status`; this PO marked "(PO ini)"; each other PO a link when the viewer reads its category (same category always) | link → `/purchase/po/$slug` | read key | AC34, AC35 |
| Section "Progres Persetujuan" | per step of `GET …/approval-progress`: `group` (the two signature steps show under the heading "Recommendation Approval", one group per source unit), `label`, `status` ("Selesai", "Menunggu", "Belum", "Tidak ada"), `actor_name`, `at`, `detail` (unit label, document name) | read → `GET /api/app/purchase/po/:slug/approval-progress` | read key | AC10 |
| Section "Revisi PO" (shown when `revision_no` ≥ 1 or a revision exists) | per row of `GET …/revisions`: "Rev <n>" (or "–" for a pending, returned, or withdrawn row), `type` text, `status` text ("Menunggu Persetujuan", "Berlaku", "Dikembalikan", "Ditarik"), `reason`, `requested_by_name` and `requested_at`, `decided_by_name` and `decided_at`, `close_reason` | "Lihat" → Perbandingan Revisi panel for that row | read key | AC7, AC27, AC28, AC41 |
| Blocker strip, cause `RECOMMENDATION_IN_REVISION` (new) | "Menunggu revisi PPIC" / owner "PPIC" / action "Tunggu persetujuan revisi Rekomendasi" (plain text, no link); the line marker "Menunggu revisi PPIC" on each line of `item_slugs[]`; text values from `details` ([api.md](api.md#blocker)) | read → detail `blockers[]` | read key | AC21 |
| Ajukan Persetujuan (existing) | disabled while the new cause is present (existing rule: any submit cause) | existing | `:order` | AC21 |
| Section "Riwayat" (existing) | new type texts below | read → `GET /api/app/purchase/po/:slug/history` | read key | AC26, AC37 |

History type texts: `REVISION_REQUESTED` "Revisi diajukan" (type and reason), `REVISION_RETURNED` "Revisi dikembalikan" (reason),
`REVISION_WITHDRAWN` "Revisi ditarik" (reason),
`AMENDED` and `REMAINDER_CANCELLED` (existing texts) with "Rev <n>" in front when the row holds `revision_no`, `SPLIT_APPLIED`
"PO dipisah ke <nomor PO B>" (moved lines and quantities), `SPLIT_CREATED` "Dibuat dari split <nomor PO A>",
`WORK_ORDERS_RETURNED` "WO dikembalikan ke PPIC" (WO ids, quantities, reason), `DRAFT_ADJUSTED` "Disesuaikan oleh revisi
Rekomendasi" (unit label, per line "<item>: <before> → <after>", Priority changes), `APPROVED` (existing text) with the document
name. The timeline of a non-draft PO (`po-timeline.tsx`) gets the same texts for the types that an Ordered PO can hold.

### Riwayat Dokumen panel

Floorplan: read-only side panel (`Sheet`).

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Document rows, newest first | `original_name`, `revision_no`, `is_active` ("Aktif" pill), `uploaded_by_name`, `uploaded_at`, `mime_type`, `size_bytes`, `source` text ("Persetujuan PO", "Penerbitan langsung", "Revisi", "Split A/B") | read → `GET /api/app/purchase/po/:slug/signed-documents` | read key | AC7 |
| Lihat (per row) | – | `GET /api/app/purchase/po/:slug/signed-documents/:document_slug/download` | read key | AC7 |

### Kembalikan WO ke PPIC dialog

Floorplan: decision dialog with a checklist (U10), DS-M07.

```wireframe
Kembalikan WO ke PPIC? @primary
Pilih WO: [x] WO-001 · Botol 30 ml · 100 pcs · Rekomendasi RM Lokal Jan 2027 | [ ] WO-002 · Tutup · 50 pcs | [ ] WO-003 · Label · 30 pcs
Dampak: WO-001 dikembalikan ke PPIC (baris Botol 30 ml dihapus) | WO-002 tetap | WO-003 tetap @muted
Alert: Semua WO dipilih. Draft DPO-260110 akan dihapus dan tercatat di Draft Logs. @warning
Alasan*: Qty berubah
Batal | Kembalikan @destructive
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Pilih WO | one checkbox per WO with a Recommendation allocation on the draft: WO id, item name, allocated quantity and unit, unit label; manual quantity of a line shows as "Manual <qty>" (not selectable) | read → `GET /api/app/purchase/po/:slug` (`recommendation_lines`, existing, with the new `source_units[].allocations[]`) | `:delete` | AC13 |
| Dampak | per WO of the preview: "dikembalikan ke PPIC" or "tetap"; per line: "<item>: <before> → <after>" or "baris dihapus"; `draft_deleted` turns on the `warning` `Alert` | read → `POST /api/app/purchase/po/:slug/work-order-returns/preview` (after each checkbox change, 300 ms debounce) | `:delete` | AC16 |
| Alasan (required) | `reason`, 1–500 characters after trim and control-character strip | – | `:delete` | AC13 |
| Kembalikan (`destructive`) | disabled while no WO is checked or the preview loads | `POST /api/app/purchase/po/:slug/work-order-returns` (`expected_version`, `work_order_ids`, `reason`, `idempotency_key`); success → toast "<n> WO dikembalikan ke PPIC"; when the draft was deleted, go to `/purchase/po?tab=draft` with toast "Draft dihapus, WO dikembalikan ke PPIC" | `:delete` | AC13, AC14, AC15 |

Messages. 409 `WORK_ORDER_RETURN_INVALID_STATUS` → dialog `Alert` "Hanya draft yang dapat dikembalikan ke PPIC". 409 stale →
dialog `Alert` with "Muat Ulang". 400 on `reason` → at the field.

### Ubah PO sheet (delta)

Floorplan: side panel (existing `AmendDrawer`, DS-M07 kept; known deviation above).

```wireframe
Ubah PO POL20270110001 Rev 1 @primary
Catatan perubahan*: Supplier tidak sanggup kirim semua
Baris: Item | Satuan | Qty pesan | Harga baru | Qty ke PO B | Total @table
Botol 30 ml | pcs | 10.000 | 10.000 | 5.000 (maks. 5.000) | Rp100.000.000
Hint: Split diajukan terpisah dari perubahan lain @muted
Biaya Tetap: Ongkos kirim Rp500.000 | [Dibagi v] | PO A Rp300.000 · PO B Rp200.000 @table
Biaya persentase berlaku untuk tiap PO @muted
Termin PO B: (o) Salin pola PO A  ( ) Atur termin PO B
Hasil: PO A 5.000 pcs · PO B 5.000 pcs · Termin PO B mengikuti pola PO A (30%, 70%) @muted
Perubahan ini menunggu persetujuan Approver PO @warning
Batal | Simpan @success
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Column "Qty ke PO B" (new) | per line: input, "maks. <n>" from `items[].splittable_qty` of the detail (ordered − cancelled − received − active Incoming − uncounted − in active shipment, in the line unit); a value above it shows "Maksimal <n> dapat dipindah" at the cell | – | `:amend` | AC33 |
| Split hint and read-only fields | any "Qty ke PO B" above 0 sets the other fields read-only and shows the hint (U8) | – | `:amend` | AC33 |
| Biaya Tetap (split only, new) | one row per FIXED charge of the detail `charges[]` (`slug`, `label`, `amount`); select `mode`: "Tetap di PO A" (`KEEP_ON_A`, default), "Pindah ke PO B" (`MOVE_TO_B`), "Dibagi" (`DIVIDE`); the A and B amounts are a client hint by goods value, rounded to the currency decimals, rest on A | – | `:amend` | AC38 |
| Biaya persentase (split only) | read-only line; each PO applies the percent to its own value | – | – | AC38 |
| Termin PO B (split only, new) | radio `terms_b.mode`: "Salin pola PO A" (`COPY_PATTERN`, default) or "Atur termin PO B" (`MANUAL`); `MANUAL` shows the existing amend payment-terms editor for PO B: rows of `amount` and `due_date`; the last unpaid term is an automatic remainder ("SISA OTOMATIS"), so the sum always equals the PO B payable. An amount above the PO B payable leaves the remainder at 0 or less; the editor shows "Termin terakhir yang belum dibayar harus lebih dari 0." and blocks the save. The server still answers 422 `PAYMENT_TERMS_TOTAL_MISMATCH` for a `MANUAL` body whose sum differs. The "Hasil" line of `COPY_PATTERN` lists the PO A percentages, for example "Termin PO B mengikuti pola PO A (30%, 70%)" | – | `:amend` | AC34, AC39 |
| Hasil (split only) | computed on the client from the line values, the charge choices, and the terms: quantity and payable per PO, the terms of PO B | – | – | AC34, AC38, AC39 |
| Waiting-revision mode (new) | while `pending_revision` is set: every field except ETA, notes, and payment terms is read-only, "Qty ke PO B" is hidden, and the hint "Revisi lain masih menunggu persetujuan. Hanya ETA, catatan, dan termin tanpa perubahan nilai yang dapat diubah" shows | – | `:amend` | AC29, AC40 |
| Outcome hint (new, U9) | "Perubahan ini langsung berlaku sebagai Rev <revision_no + 1>" or "Perubahan ini menunggu persetujuan Approver PO" from the changed fields | – | – | AC27, AC28 |
| Simpan (`success`) | – | `PATCH /api/app/purchase/po/:slug/amend` (existing body; a split sends `split_lines[]` of `{ item_slug, quantity }`, `split_charges[]` of `{ charge_slug, mode }`, `terms_b`, and `reason` only); success → toast "Rev <n> berlaku" (applied), "Revisi diajukan untuk persetujuan" or "Split A/B diajukan untuk persetujuan" (pending) from `revision_outcome` | `:amend` | AC27, AC28, AC29, AC33, AC38, AC39, AC40 |

Messages. 409 `PO_REVISION_PENDING` (a second waiting revision) → sheet `Alert` "Revisi lain masih menunggu persetujuan". 422
`PO_SPLIT_QTY_EXCEEDED` → at the cell. 400 on `terms_b.payment_terms` → at the terms editor. Other existing amend errors keep their mapping.

### Batalkan Sisa dialog (delta)

Floorplan: decision dialog (existing `CancelDialog`), now DS-M07.

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Info line (new) | "Pembatalan menunggu persetujuan Approver PO. Sampai disetujui, PO berjalan seperti sekarang." After a resend, the dialog shows the line as still open: a cancel request does not lower `open_qty` until it is approved | – | – | AC32 |
| Finishing action (renamed "Ajukan Pembatalan", `destructive`) | existing fields (reason, per line and per WO quantities) | `PATCH /api/app/purchase/po/:slug/cancel` (existing body plus `idempotency_key`); success → toast "Pembatalan diajukan untuk persetujuan" | `:order` | AC32 |

### Perbandingan Revisi panel

Floorplan: read-only side panel (`Sheet`).

```wireframe
Perbandingan Revisi · Usulan Rev 2 · Menunggu Persetujuan @warning
Alasan: Salah input harga · Budi · 30 Des 2026 09:10 @muted
Header: Field | Sebelum | Sesudah @table
Baris: Botol 30 ml · Harga | Rp10.000 | Rp9.500 @table
Termin: Termin 2 · Jumlah | Rp7.000.000 | Rp6.650.000 @table
Cetak Usulan | Tutup
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Title | `revision_no` (or "Usulan Rev <n>" for a pending row), `type`, `status` | read → `GET /api/app/purchase/po/:slug/revisions/:revision_slug` | read key | AC27, AC28 |
| Compare groups | `changes[]`: `group`, `label`, `before`, `after` (a pending row compares the current PO with the proposed values; an applied row compares its stored snapshots); a split row shows `split.lines[]` with "PO A" and "PO B" quantities, `split.charges[]` with the amount per PO, and `split.terms_b[]` | same | read key | AC7, AC27, AC34 |
| Cetak Usulan (pending AMEND or SPLIT only) | `proposed` of the same read; a split prints two documents | print host, no write | read key | AC28, AC34 |

### Setujui Revisi dialog

Floorplan: confirm dialog, DS-M07.

```wireframe
Setujui revisi POL20270110001? @primary
Ringkasan perubahan: 3 field berubah · Total Rp100.000.000 → Rp95.000.000 @muted
Dokumen PO TTD CSCO PO A*: [ Pilih File ] | Dokumen PO TTD CSCO PO B*: [ Pilih File ] (split only)
Batal | Setujui @success
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Ringkasan perubahan | count of `changes[]`, total before and after | read → `GET …/revisions/:revision_slug` | `:approve` | AC28 |
| Upload fields | AMEND: one field "Dokumen PO TTD CSCO". SPLIT: "Dokumen PO TTD CSCO PO A" and "… PO B". CANCEL_REMAINDER: no field and the text "Tidak perlu dokumen baru" | – | `:approve` | AC28, AC32, AC36 |
| Setujui (`success`) | disabled until every required file is attached | `POST /api/app/purchase/po/:slug/revisions/:revision_slug/approve` (multipart: `document`, `document_b`, `idempotency_key`); success → toast "Revisi disetujui" or "PO dipisah menjadi <A> dan <B>" | `:approve`; hidden under act-as and for the requester or PO creator | AC28, AC31, AC32, AC34, AC36 |

Messages. 409 `PO_REVISION_GUARD_FAILED` → dialog `Alert` with the guard text from `details.message` and "Revisi tetap
menunggu" (AC31). 409 `PO_REVISION_NOT_PENDING` → dialog `Alert` "Revisi sudah diputuskan" with "Muat Ulang".

### Kembalikan Revisi dialog

Floorplan: decision dialog, DS-M07.

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Alasan (required) | `reason`, 1–500 characters | – | `:approve` | – |
| Kembalikan (`destructive`) | – | `POST /api/app/purchase/po/:slug/revisions/:revision_slug/return` (`reason`, `idempotency_key`); success → toast "Revisi dikembalikan" | `:approve`; hidden under act-as and for the requester or PO creator | AB1 |

### Tarik Revisi dialog

Floorplan: decision dialog, DS-M07 (U19).

```wireframe
Tarik revisi POL20270110001? @primary
Revisi · "Salah input harga" · diajukan Budi · 30 Des 2026 09:10 @muted
PO tetap seperti sekarang. Revisi keluar dari daftar persetujuan. @muted
Alasan*: Salah input
Batal | Tarik @destructive
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Ringkasan | `pending_revision`: `type` text, `reason`, `requested_by_name`, `requested_at` | read → detail | read key | AC41 |
| Alasan (required) | `reason`, 1–500 characters after trim and control-character strip | – | `:amend` or `:order` | AC41 |
| Tarik (`destructive`) | – | `POST /api/app/purchase/po/:slug/revisions/:revision_slug/withdraw` (`reason`, `idempotency_key`); success → toast "Revisi ditarik" | `:amend` (revision, split) or `:order` (cancel) of the PO category | AC41, AC42 |

Messages. 403 → dialog `Alert` "Anda tidak dapat menarik revisi ini". 409 `PO_REVISION_NOT_PENDING` → dialog `Alert` "Revisi
sudah diputuskan" with "Muat Ulang". 400 on `reason` → at the field.

### Approval inbox `/purchase/po/approvals` (delta)

Floorplan: worklist (existing; paged, 25 per page, kept).

```wireframe
Persetujuan PO @primary
Cari | Kategori | Jenis (Semua, PO Baru, Revisi, Split A/B, Cancel Sisa)
Table: Nomor / Draf | Jenis | Tanggal | Supplier | Diajukan Oleh | Total | Aksi @table
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Column "Jenis" (new, after the identifier) | `approval_kind` text: "PO Baru", "Revisi", "Split A/B", "Cancel Sisa" | read → `GET /api/app/purchase/po/approvals?kind` | `:approve` | AC28, AC32, AC34 |
| Columns "Diajukan Oleh", "Tanggal" (existing) | for a revision row: `pending_revision.requested_by_name`, `pending_revision.requested_at` | same | `:approve` | – |
| Badge "Supplier diubah" (PU2, kept) | `supplier_changed` of the row (PU2 draft-flexibility U11); a revision row reads it from its PO | same | `:approve` | – |
| Filter "Jenis" (new `Select`) | `kind` in the URL | filter → same endpoint | `:approve` | – |
| Row action "Detail" (existing) | – | → `/purchase/po/$slug` (a revision row adds `#revisi`) | read key | – |

### Print host (delta)

Floorplan: print document (existing `po-print.ts`).

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| "PO Number" cell | "Menunggu Persetujuan" when `po_number` is null; else `po_number` and " Rev <n>" when `revision_no` ≥ 1 | – | – | AC8 |
| Proposed print | the `proposed` snapshot of a pending revision; "Menunggu Persetujuan" and "Usulan Rev <n>"; a split prints PO A and PO B | – | – | AC28, AC34 |
| Signature boxes (existing) | unchanged: "Sign of Director", "Sign of CSCO", "Sign of Purchaser" | – | – | – |

### Recommendation unit panel (delta)

Floorplan: the existing unit panel of the three Recommendation screens.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Mulai Revisi dialog (existing) | the old open-PO blocking list goes away (BR12). New info lines from the unit read: "<n> WO terhubung ke PO dan terkunci selama revisi" and "<m> WO di Draft PO akan disesuaikan setelah disetujui" (`revise_impact`) | read → `GET /api/app/forecast/recommendation/unit` (existing); write → `POST /api/app/forecast/recommendation/revise` (existing) | `forecast:rm:submit` | AC18, AC19 |
| Tab "Total Pembelian", column "Status PO" (new) | per WO row: `po_state` text: `LINKED` "Terhubung ke PO" with `linked_po_numbers[]`; `DRAFT_ADJUST` "Draft PO akan disesuaikan"; `RETURNED` "Dikembalikan Purchase" with `returned.reason`, `returned.actor_name`, `returned.at`; `null` → empty | read → `GET /api/app/forecast/recommendation/unit/purchase-totals` | `forecast:rm:submit` or `:approve` | AC17, AC20b |
| WO edit (existing row dialog and save) | 409 `WORK_ORDER_LINKED_TO_PO` → the existing error place shows "WO terhubung ke PO <nomor>. Minta koreksi PO atau batalkan sisa PO terlebih dahulu" | existing WO writers | existing keys | AC20 |
| Setujui dialog of the Recommendation (existing) | the preview and the result list a skipped unit with the new cause `DRAFT_ADJUSTMENT_NOT_EXACT`: "Penyesuaian Draft PO tidak bulat pada satuan baris. Ubah qty WO." The result shows "<n> Draft PO disesuaikan" from `adjusted_draft_pos[]` | read → `POST /api/app/purchase/po/recommendation-approval/preview` (existing); write → `POST /api/app/purchase/po/recommendation-approval/approve` (existing) | `forecast:rm:approve` | AC22–AC25 |
| Tab "Riwayat" (existing) | new texts: `DRAFT_PO_WO_RETURNED` "WO dikembalikan Purchase dari <po>" with the note; `DRAFT_PO_ADJUSTED` "Draft PO <po> disesuaikan setelah revisi disetujui" | read → `GET /api/app/forecast/recommendation/unit/history` | existing | AC17, AC26 |

### Bell popover (delta)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Row `RECOMMENDATION_WO_RETURNED` | message "WO dikembalikan Purchase", `po.po_number` or the draft label, `recommendation_unit.label` | click → mark read, then `/forecast/rm?group=<group>` (Prodev and Discontinue units open their screens) | self-service; visible with `forecast:rm:submit` | AC17 |
| Row `DRAFT_PO_ADJUSTED` | message "Draft PO disesuaikan oleh revisi Rekomendasi", `po` label | click → mark read, then `/purchase/po/$slug` (a deleted draft shows the existing not-found state) | self-service; category read (notification BR32) | AC26 |

## Permission matrix

Roles come from README → Actors and permissions. Each role lists the keys it usually holds. A system position passes every
check.

| Action (permission) | Staff Purchase (`<category>:read`, `:write`, `:order`, `:publish`, `:delete`, `:amend`) | Approver PO (`<category>:read`, `:approve`) | PPIC (`forecast:rm:read`, `:submit`, `:workorder-write`) | Manager SC (`forecast:rm:read`, `:approve`) |
|---|---|---|---|---|
| approve a PO with the document (`:approve`, not under act-as, not the submitter or creator) | deny | allow | deny | deny |
| publish with the document, setting off (`:order` + `:publish`, not under act-as) | allow | deny | deny | deny |
| read the document card, history, download, progress, revisions (`:read`) | allow | allow | deny | deny |
| return WOs of a draft to PPIC ("Kembalikan WO ke PPIC": `:delete` of the PO category AND the write key of the Recommendation category of the allocation; fail-closed, T40) | allow | deny | deny | deny |
| submit a revision or a split (`:amend`) | allow | deny | deny | deny |
| request a cancel of the open quantity (`:order`) | allow | deny | deny | deny |
| approve or return a revision, split, or cancel (`:approve`, not under act-as, not the requester or creator) | deny | allow | deny | deny |
| withdraw a waiting revision or split (`:amend`) or cancel (`:order`) | allow | deny | deny | deny |
| see the worklist column "Jenis" (`:approve`) | deny | allow | deny | deny |
| revise a unit with WOs on Draft POs (`forecast:rm:submit`) | deny | deny | allow | deny |
| change a WO on a Draft PO during revision (existing WO keys) | deny | deny | allow | deny |
| change a WO on a non-draft PO during revision | deny | deny | deny | deny |
| see the column "Status PO" (`forecast:rm:submit` or `:approve`) | deny | deny | allow | allow |
| receive the bell "WO dikembalikan Purchase" (`forecast:rm:submit`) | deny | deny | allow | deny |
| receive the bell "Draft PO disesuaikan" (`<category>:order`, or the PO creator) | allow | deny | deny | deny |

## List loading mode (user decision, FD04)

No new list screen.

| Screen | Mode | Page size | `maxPages` (modes 2, 3) | `staleTime` | Decided |
|---|---|---|---|---|---|
| `/purchase/po/approvals` | paged (kept) | 25 | – | existing | existing screen (`approval-route.tsx:34`) |
| Section "Revisi PO" | all rows, newest first (at most 100 per PO, [data.md](data.md#bounds)) | – | – | 30 s | a section, not a list screen |
| Riwayat Dokumen panel | all rows (one per applied approval) | – | – | 30 s | a panel, not a list screen |

## List state in the URL (FD04)

| URL param | Screen | Default |
|---|---|---|
| `kind` (`NEW_PO`, `REVISION`, `SPLIT`, `CANCEL_REMAINDER`) | `/purchase/po/approvals` | all |
| `search`, `category`, `page`, `take`, `sort_by`, `sort_order` | `/purchase/po/approvals` (existing) | existing |

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Setujui PO | `document` (file), `expected_version`, `idempotency_key` | 422 document codes and 413 → file field; 422 `PO_INCOMPLETE` → dialog `Alert`; 403, 409 → dialog `Alert` | implemented |
| Terbitkan PO (setting off) | `document`, `expected_version`, `expected_policy_revision`, `idempotency_key` | as above; 409 policy revision → existing mapping | implemented |
| Kembalikan WO ke PPIC | `expected_version`, `work_order_ids[]`, `reason`, `idempotency_key` | 400 → field; 409 → dialog `Alert` | implemented |
| Ubah PO (amend or split) | existing fields; `split_lines[]` (`item_slug`, `quantity`), `split_charges[]` (`charge_slug`, `mode`), `terms_b` (`mode`, `payment_terms[]`) | 422 split → cell; 409 `PO_REVISION_PENDING` → sheet `Alert`; existing mapping | implemented |
| Batalkan Sisa | existing fields plus `idempotency_key` | existing mapping; 409 `PO_REVISION_PENDING` → dialog `Alert` | implemented |
| Setujui Revisi | `document`, `document_b`, `idempotency_key` | 422 document codes and 413 → file field; 409 guard → dialog `Alert` | implemented |
| Kembalikan Revisi | `reason`, `idempotency_key` | 400 → field; 409 → dialog `Alert` | implemented |
| Tarik Revisi | `reason`, `idempotency_key` | 400 → field; 403, 409 → dialog `Alert` | implemented |

Each dialog keeps its inputs and the attached files after a refusal. A changed file or input after a refusal makes a new
`idempotency_key` (U16).

## States

| Screen | Loading | Empty | Error | No permission |
|---|---|---|---|---|
| Document card | `Skeleton` in the section | "Belum ada" pill, text "Dokumen PO TTD CSCO belum diunggah" | section `Alert` with "Coba Lagi" | not shown without the read key (the page is hidden) |
| Progres Persetujuan | `Skeleton` per step | – (every PO has at least Submit and Ordered steps) | section `Alert` with "Coba Lagi" | as above |
| Revisi PO | `Skeleton` rows | section hidden when no revision exists | section `Alert` with "Coba Lagi" | as above |
| Perbandingan Revisi | `Skeleton` per group | "Tidak ada perubahan nilai" (only for a row with no changed field, not expected) | panel `Alert` with "Coba Lagi" | – |
| Kembalikan WO ke PPIC | the preview region shows its own `Skeleton` (DS-M04) | no WO with a Recommendation allocation: the menu item is hidden | preview error: region `Alert` with "Coba Lagi" | hidden action |
| Approve, submit, revision dialogs | button "Menyetujui...", "Menerbitkan...", "Mengirim..." | – | DS-M07 strip and "Kirim Ulang" | hidden action |
