# Purchase — Draft PO management — UI

> **Since the Estimasi Pembelian job** (`docs/plans/2026-12-29-ppic-purchase-estimate.md`): the Kandidat WO page, its endpoints, the six candidate keys, and the old sign routes are removed. The unfinished legacy units move to the new flow at the release ([purchase-estimate README BR11–BR15](../../forecast/purchase-estimate/README.md)). Text in this file about them is history.

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/purchase/po/` (list, form, detail, legacy page) and
`apps/web/src/features/forecast/recommendation/` (unit panel tab). Routes: `apps/web/src/app/(application)/purchase/po/`,
`apps/web/src/app/(application)/purchase/candidates/`. QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-purchase-draft-po-core.md`.

Status of every item in this file: `implemented` (plan `docs/plans/2026-12-28-purchase-draft-po-core.md`, records T63). Rules and examples: [README](README.md).
Endpoints: [api.md](api.md). Fields: [data.md](data.md). States and calls: [flow.md](flow.md).

## Screen design decisions

| Decision | Choice | Rule or source |
|---|---|---|
| PO list floorplan | List report (unchanged): filter row, tab row, one table toolbar, table or card view | `frontend-design` → floorplans; DS-G01–G06 |
| PO list tabs | Five text tabs "Draft", "Waiting Approval", "Revision", "Ordered", "Cancelled". Default "Draft". The tab is derived from the URL. The tab "Kebutuhan WO" is removed | README BR1, BR2, BR21; labels of request §20.2 (README Clarifications) |
| Tab counts | No count in the tab label, as today. The count of the active tab ("PO (12)") shows above the table (cards on mobile) | DS-B04; `list-and-table.md` → Table toolbar; no new count read |
| Source badge | One neutral badge per PO: "Work Order" or "Manual", derived on the screen from the existing `source` field | README BR3; Consumer rule; DS-A05 (text, not color only) |
| Priority badge | One badge per PO: "Priority" (`warning` pair), "Non-Priority" (muted), "Mixed Priority" (`warning` outline). No badge for 0 lines | README BR4; DS-C08 (semantic color for meaning only); the Priority color of the Recommendation screens |
| Row state | One state below the PO identifier: "Revisi diminta" (Revision rows) or "<n> persyaratan belum terpenuhi" (Draft rows with blockers) | `list-and-table.md` → Columns ("one row state below the identifier"); README BR10 |
| Process deadline (H+7) | Its own column "Batas Ordered" after "Tanggal PO" on the tabs Draft, Waiting Approval, and Revision; the identifier column keeps only the identifier and its row state. The deadline is the Asia/Jakarta day of `created_at` + 7 days, for `DRAFT` and `PENDING_APPROVAL`. The cell shows the date in normal text. Below it, an object status in colored text only, without icon or bold: "Sisa <n> hari" or "Hari ini" (`warning`) at 0–2 days, "Lewat <n> hari" (`destructive`) after the day; none above 2 days. Cards: one row, label and date at the start, status at the end. Display only: no action is blocked | User 2026-12-31 ([plan](../../../plans/2026-12-31-po-draft-process-deadline.md), [column plan](../../../plans/2026-12-31-po-deadline-column.md)); SAP Fiori Object Display Components → Object Status; DS-G02; DS-C08 |
| Bulk submit | Row selection only on the tabs "Draft" and "Revision". One selection action "Ajukan Persetujuan (<n>)" in the table toolbar. A confirm dialog, then a toast (all passed) or a "Hasil" dialog (any failed) | README BR12; `list-and-table.md` → Selection and bulk actions; SAP Fiori Processing Multiple Items (README Practice) |
| Bulk bound | The action is disabled above 100 selected PO with the reason "Pilih maksimal 100 PO". A row checkbox is never disabled | README BR10, BR12; `list-and-table.md` ("never disable a row checkbox") |
| Manual PO floorplan | One object page with contextual actions and four form sections. Keep history and approval records read-only. | DS-F03, DS-F04, [Navigation BR1](../po-draft-navigation/README.md) |
| Detail corrections | Use the same detail path. "Simpan Draf" and "Batal" return to the original section. | Navigation BR2–BR3 |
| Create and direct edit | First save replaces `/purchase/po/new` with `/purchase/po/$slug/edit`. Further saves keep the editor open. | Navigation BR4, DS-F03 |
| Footer actions of the form | Keep draft save and permitted approval visible. Emphasize save when approval is blocked or unavailable. Use the overflow menu for secondary actions on narrow screens. | DS-B01, DS-B02, DS-B04, README BR7 |
| Blockers | One `Alert` strip per screen region: detail (top of the draft content) and form (above the supplier). Each row: cause, owner, action. A disabled action shows the count and opens the strip on focus or click | README BR10, BR11; DS-M01; recommendation BR24 pattern (`RecommendationBlockerStrip`) |
| Shared strip component | The presentational strip moves to `apps/web/src/components/ui/` with text props; Purchase and Recommendation keep their own cause texts | README Reuse; Coding guideline 3 (second use moves to the shared place) |
| Warning "Qty melebihi kebutuhan WO" | A field-level warning at the quantity cell of a WO line, not an error and not a blocker. The note field of the line shows beside it | README BR6; DS-M06 (one validation state per field); `object-and-form.md` → Validation ("a warning does not block") |
| Pratinjau PO | Opens the existing print host with the values on the page. No request. The print shows "Draf", an empty PO number, and the label "Belum disimpan" when the page has unsaved changes | README BR15; `po-print.ts` (existing print host) |
| History | "Riwayat" shows the three newest activities. "Lihat semua riwayat" opens a sheet with 20 entries per page when more activities exist. | README BR13, BR20; DS-B; [api.md](api.md#history-read) |
| Legacy page | A separate worklist page "Kandidat WO Lama" at `/purchase/candidates`. It reuses the existing Kandidat WO card and its actions, for unfinished legacy units only | README BR17; Strangler Fig (README Practice) |
| Purchase totals for PPIC and Manager SC | A third tab "Total Pembelian" in the Recommendation unit panel, beside "Draft PO per WO" and "Riwayat". The link "Total Pembelian" to `/purchase/po` is removed | README BR18; recommendation ui.md → Unit panel (Q22, Q30: no new page) |
| UI text | Indonesian, DS-W01–W05. Tab and badge labels keep the request labels (README Clarifications). The save label follows DS-W01: "Buat Draf" creates, "Simpan Draf" saves an existing draft (README BR7, R1, user 2026-12-27) | `AGENTS.md` → Language; DS-W |
| Uncertain outcome | The new bulk submit dialog adopts DS-M07: one `idempotency_key` per dialog open, "Kirim Ulang" on a lost answer | DS-M07; DESIGN.md Known Deviations row DS-M07 ("adopt when touched") |

### Known deviations kept

None. The DS-W01 deviation of the first design draft is gone: BR7 now uses "Buat Draf" before the first save (README → Reopen R1, user 2026-12-27).

## Screen flow

Purchase staff (`purchase:po:<category>:read`, `:write`, `:order`, `:delete`). Entry point: `/purchase/po`, tab "Draft".

```mermaid
flowchart LR
  list["/purchase/po (tab Draft)"] -->|"Buat PO"| form["/purchase/po/new"]
  list -->|"row"| detail["/purchase/po/$slug"]
  list -->|"Ajukan Persetujuan (n)"| bulk{{"Ajukan dialog"}}
  bulk -->|"any draft failed"| result{{"Hasil dialog"}}
  bulk -->|"all passed"| list
  form -->|"Buat Draf"| edit["/purchase/po/$slug/edit"]
  form -->|"Pratinjau PO"| print[["Print host"]]
  edit -->|"Ajukan Persetujuan"| detail
  detail -->|"Ubah Draf / Atur Termin"| correction["Edit in place"]
  correction -->|"Simpan Draf / Batal"| detail
  detail -->|"Sumber (WO link)"| rec["Recommendation screen of the unit"]
```

Purchase with old candidate keys (legacy, while BR17 holds). Entry point: the sidebar item "Kandidat WO Lama".

```mermaid
flowchart LR
  legacy["/purchase/candidates (Kandidat WO Lama)"] -->|"Tambah ke PO (existing)"| add{{"Tambah ke PO dialog (existing)"}}
  add -->|"Simpan"| legacy
  legacy -->|"Setujui WO, Koreksi (existing)"| legacy
  add -->|"PO link in toast"| detail["/purchase/po/$slug"]
```

PPIC (`forecast:rm:submit`) and Manager SC (`forecast:rm:approve`). Entry point: the Recommendation screen of a unit.

```mermaid
flowchart LR
  rm["Recommendation screen (unit panel)"] -->|"tab Total Pembelian"| totals[/"Total Pembelian tab"/]
  rm -->|"tab Draft PO per WO, PO number"| detail["/purchase/po/$slug"]
```

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/purchase/po` (`app/(application)/purchase/po/index.tsx`) | PO list by stage, source and Priority badges, bulk submit | `purchase:po:<category>:read` | Buat PO (`:write`), Ajukan Persetujuan (n) (`:order`, not under act-as) | implemented |
| `/purchase/po/new` (`app/(application)/purchase/po/new/index.tsx`) | Manual PO, create mode | `purchase:po:<category>:write` | Buat Draf (`:write`), Pratinjau PO (`:write`), Ajukan Persetujuan (`:order`) | implemented (single page) |
| `/purchase/po/$slug/edit` (`app/(application)/purchase/po/$slug/edit.tsx`) | Draft PO, edit mode (manual and Recommendation drafts) | `purchase:po:<category>:read`; the page checks `:write` on the real category | Simpan Draf (`:write`), Pratinjau PO (`:write`), Ajukan Persetujuan (`:order`) | implemented (single page) |
| `/purchase/po/$slug` (`app/(application)/purchase/po/$slug/index.tsx`) | PO detail: badges, blockers, View Source, Riwayat, Cetak PDF | `purchase:po:<category>:read` | Ajukan Persetujuan (`:order`), Ubah (`:write`), Hapus Draft (`:delete`), Cetak PDF (read) | implemented |
| `/purchase/candidates` (`app/(application)/purchase/candidates/index.tsx`, new) | Kandidat WO Lama: unfinished legacy units | a candidate key of a category plus `purchase:po:<category>:read` | Setujui WO (`:candidate-approve`), Koreksi (`:candidate-correction`), Tambah ke PO (`:read` and `:write`) | implemented (moves the existing tab) |
| `/purchase/candidates/fragrance`, `/general-local`, `/general-import` (existing) | Old links | – | redirect to `/purchase/candidates?category=<FRAGRANCE\|LOCAL\|IMPORT>` (was: `/purchase/po` tab "Kebutuhan WO") | implemented |
| Recommendation unit panel (recommendation ui.md) | Tab "Total Pembelian" | `forecast:rm:submit` or `forecast:rm:approve` | none | implemented (neighbor delta: the tab replaces "Kandidat WO" / "Kebutuhan WO", BR18; refetched after an approve or a revise, test `recommendation-cross-track.test.tsx` AC53 case) |

## Elements

### PO list `/purchase/po`

Floorplan: list report. List loading mode: infinite (kept, see [List loading mode](#list-loading-mode-user-decision-fd04)).

```wireframe
Purchase Order @primary | Buat PO @primary
Cari PO atau supplier | Kategori | Filter (2) | Reset @muted
Draft | Waiting Approval | Revision | Ordered | Cancelled
PO (12) | 3 terpilih [x] | Ajukan Persetujuan (3) | Tampilan
Table @table
Muat lebih banyak (25 dari 112) @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Tab row | – | switch tab → `GET /api/app/purchase/po?tab=<draft\|waiting_approval\|revision\|ordered\|cancelled>&…` | `purchase:po:<category>:read` | AC2, AC20, AC36 |
| Old link mapping | URL `status` and `scope` of an old link | navigate, no request: `scope=open`, `scope=all`, `scope=lifecycle`, and a status after order open "Ordered"; `status=DRAFT` and `scope=draft` open "Draft"; no key opens "Draft" | – | AC21 |
| Tab "Ordered": item list and status filter (user 2026-12-31, [plan](../../../plans/2026-12-31-po-ordered-tab-item-only.md)) | One row per PO item, as the item view; the heading reads "Item PO (n)". The Select "Status penerimaan" picks "Dipesan" (default), "Sebagian Diterima", or "Diterima"; there is no "Semua" and no "Per PO" / "Per Item" choice. A stored "Per PO" is ignored here. An empty result with a search or filter shows "Tidak ada item PO yang cocok" and "Reset filter" | filter → `GET /api/app/purchase/po/lines?status=<ORDERED\|PARTIALLY_RECEIVED\|RECEIVED>&…` | read key | AC20 |
| "Per PO" / "Per Item" (tab "Cancelled" only) | The stored choice of the user (browser only) | switch view, no request; "Per Item" reads `GET /api/app/purchase/po/lines?status=CANCELLED&…` | read key | – |
| Search, Kategori, Filter dialog, Reset | – | filter → same endpoint (`search`, `category`, `supplier_slug`, `item_id`, `po_month`, `po_year`, `payment_status`; existing) | read key | – |
| Column "No. PO" (identifier) | Show `po_number` or `Draft {slug}` in the table and cards. Match the detail header. Show one row state below the identifier. "Revisi diminta" when `correction_requested`, else "<blocker_count> persyaratan belum terpenuhi" when `blocker_count` > 0. | open → `/purchase/po/$slug` | read key | AC2, AC12 |
| Column "Batas Ordered" (tabs Draft, Waiting Approval, Revision) | The process deadline date, and below it the object status "Sisa <n> hari", "Hari ini", or "Lewat <n> hari" (Screen design decisions → Process deadline) | read → same endpoint (`created_at`, `status`) | read key | – |
| Column "Sumber" | `source` → "Manual" (`MANUAL`) or "Work Order" (`FORECAST_WORK_ORDER`, `MIXED`) | read → same endpoint | read key | AC3, AC4, AC22 |
| Column "Priority" | `priority_summary` → "Priority", "Non-Priority", "Mixed Priority"; "—" when null | read → same endpoint | read key | AC5, AC23 |
| Other columns (existing) | `supplier.name`, `category`, `po_date`, `status`, `total_amount` | read → same endpoint | read key | – |
| Column "Item", tabs "Draft", "Waiting Approval", and "Revision" (user 2026-12-31) | Button "<item_count> item" with a chevron. A PO with one item shows the item name (`single_item_name`) in place of the count. A long name wraps. It opens the compact table of the detail section "Item PO" below the row, with the column "Qty Manual" and its reason: Item, Estimasi Tiba, Jumlah Pesan, Qty Manual, Harga Satuan, Subtotal. The SKU follows the name on one line. One strip below the items shows, side by side, Subtotal, each supplier charge, "Tagihan supplier", each charge with "Pihak ketiga", and "Total kas keluar"; another currency adds the IDR value. Several rows can stay open | open → `GET /api/app/purchase/po/:slug`, once per opened row | read key; without it, the plain count | – |
| Column "Item", tab "Cancelled" (view "Per PO"); cards below 1024 px in every PO tab | Button "<item_count> item", or the item name for a PO with one item, opens the dialog "Item PO <number>" with the full line table | open → `GET /api/app/purchase/po/:slug` | read key; without it, the plain count in the table and no button on the card | – |
| Selection column (tabs "Draft" and "Revision" only) | checkbox per row and in each card | select, no request | `:order` of any category | AC14 |
| Selected count, clear | "<n> terpilih", clear icon "Hapus pilihan" | – | – | AC14 |
| Ajukan Persetujuan (<n>) (toolbar, `outline`) | shown when `n` ≥ 1; disabled above 100 with "Pilih maksimal 100 PO"; hidden under act-as | → Ajukan dialog | `purchase:po:<category>:order` (any category; the server checks each draft) | AC14, AC29, AC30 |
| Buat PO (header, primary) | – | → `/purchase/po/new?category=…`; with write keys in two or more categories, the existing category dialog asks first (`po-manual-category-dialog.tsx`) | `purchase:po:<category>:write` | AC1 |

The table has no tab "Kebutuhan WO", no menu "Buat PO dari WO", and no "Tambah ke PO" (BR1, AC1).

### Ajukan dialog (bulk submit)

Floorplan: confirm dialog (`ConfirmDialog` with DS-M07).

```wireframe
Ajukan 5 PO untuk persetujuan? @primary
Setiap PO dicek sendiri. PO yang belum lengkap tidak diajukan dan tampil di hasil.
Alert: Jawaban server tidak diterima. Kirim ulang untuk memastikan. @warning
Batal | Ajukan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Title and text | count of selected PO | – | – | AC14 |
| Ajukan (primary) | – | `POST /api/app/purchase/po/bulk-submit` with `items[]` (`slug`, `expected_version`), `expected_policy_revision`, `idempotency_key` (one per dialog open) | `purchase:po:<category>:order`; not under act-as | AC14, AC15, AC29, AC30 |
| Lost-answer strip and "Kirim Ulang" | – | the same request with the same key; a replay answers the stored first result | same | AC15 |
| Result: all passed | toast "<n> PO diajukan" (or "<n> PO terbit" when the approval setting is off); the dialog closes; the rows that still exist stay selected | – | – | AC14 |
| Result: any failed | → Hasil dialog | – | – | AC14 |

### Hasil dialog (bulk result)

Floorplan: message dialog with a table.

```wireframe
Hasil Ajukan Persetujuan @primary
3 PO diajukan. 2 PO tidak diajukan.
Table @table
Tutup
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Summary | `submitted_count`, `published_count`, `failed_count` | – | – | AC14 |
| Table of failed drafts | per result with `outcome = FAILED`: PO (`po_number` or slug), cause text of `code`, and the missing keys of `missing[]` as cause texts (the blocker texts of the detail) | PO link → `/purchase/po/$slug` | read key | AC14 |
| Tutup | – | close; the list refetches | – | – |

### PO draft form

Use the same object page for corrections, direct editing and creation. Omit mode tabs.
"Ubah Draf" enters edit mode on the detail path. Section links navigate within the form.
Show "Informasi Supplier", "Item PO", "Biaya dan Termin" and "Ringkasan".
Keep the saved PO identity, status, category and live total visible. Offer read-only records below the summary.
Show "Buat PO" and start with an empty item list on creation. Allow the first save with a supplier alone.
Keep direct edit links available. Show "Lihat Detail" for a saved, unchanged draft in continuous entry.
At 768 px and above, use inline anchors. On smaller screens, use a section menu and one column.
Use up to two field columns on tablets and five per item on wide desktops.
The back arrow uses the same discard guard as "Batal". Section navigation preserves edits without a route change.
Below 1280 px, put "Pratinjau PO" in the footer menu. Below 768 px, include "Batal" and any submission requirements there.
Show the open blocker count when the buyer has order access. Focus the corresponding field from the requirements list.
The terms action focuses the first empty percent or due date.
Keep draft save available while approval prerequisites remain unmet. Preserve the permission and act-as checks.

```wireframe
Buat PO | Baru @muted | Manual @muted
Informasi Supplier: Supplier* | Tanggal PO* | Mata Uang | Kurs | Catatan
Item PO (0) | Tambah Item
Belum ada item
Biaya dan Termin
Harga dan Pajak: Biaya Tambahan | Tanpa biaya tambahan | PPN | Non-PPN
Pembayaran dan Pengiriman: ETA | Termin Pembayaran (persen, jatuh tempo)
Ringkasan: Subtotal | Biaya | PPN | Total | Alasan Perubahan (opsional, edit saja)
Batal | Pratinjau PO | Buat Draf @primary | Ajukan Persetujuan
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Header | title "Buat PO" (create) or the PO number with an uppercase slug fallback (edit); `status` pill; source badge (`source`); Priority badge (`priority_summary`) | read (edit) → `GET /api/app/purchase/po/:slug` | read key | AC8 |
| Section "Informasi Supplier" | `supplier_slug` (required, combobox with server search, existing lookup), `po_date`, `currency`, `exchange_rate`, `exchange_rate_date`, `notes`. On edit the supplier is plain text (it cannot change on a replace, `po.service.ts:2306-2310`) | – | `:write` | AC9, AC10 |
| Section "Item PO" (editable lines) | per line: item (`item_id`, existing item options lookup), unit (`unit_id`), `expected_delivery_date`, `ordered_qty` (may be empty), `unit_price` (may be empty), line total (preview), `priority` (select "Priority" / "Non-Priority" on a manual line; plain text of the snapshot on a WO line), line marker "Manual" on every line without allocation (fully manual lines included) and "Manual <manual_qty>" on a WO line with manual quantity (README BR3), `manual_reason` (shown on a WO line), `override_reason`, `notes`, `sync_master_price` (hidden while the price is empty) | "Tambah Item", "Keluarkan" (unsaved line, no confirm) | `:write` | AC6, AC23, AC25, AC26, AC28, AC34 |
| Warning "Qty melebihi kebutuhan WO" | at the quantity cell when `ordered_qty` > the active allocated quantity of the line (`line_details.allocated_qty`) | – | – | AC28 |
| Group "Harga dan Pajak" | `charges[]`, `no_additional_charges`, VAT choice (`vat_exempt` or a charge with treatment `INPUT_VAT`) | – | `:write` | AC27 |
| Group "Pembayaran dan Pengiriman" | `expected_delivery_date`, `payment_terms[]` (percent and due date; the sum against `supplier_payable_amount`) | – | `:write` | AC11, AC27 |
| Section "Ringkasan" | subtotal, charges, VAT, total, supplier payable (preview from `po-charge-scope.ts`; the server answer replaces it after save); `change_reason` (optional, edit mode only, max 500) | – | `:write` | AC18, AC31 |
| Blocker strip | `blockers[]` of the last read: cause, owners, action. A cause that the form values answer (ETA, terms, quantity and price, WO note, rate) leaves at once and returns when the field is empty again; every other cause waits for the next read | read → `GET /api/app/purchase/po/:slug` (after each save) | read key | AC11, AC12 |
| Batal (ghost) | – | → previous page; a changed form asks "Buang perubahan?" `[Batal] [Buang]` (existing guard `use.po-unsaved-guard.ts`) | – | – |
| Pratinjau PO (outline) | the values on the page | opens the print host, no request | `:write` | AC18 |
| Buat Draf (create mode) | the whole form | `POST /api/app/purchase/po` (`idempotency_key` per page open); on success the page moves to the edit route and the button reads "Simpan Draf" | `purchase:po:<category>:write` | AC9, AC10, AC25, AC26 |
| Simpan Draf (edit mode) | the whole form | `PUT /api/app/purchase/po/:slug` (`expected_version`, `change_reason`) | `purchase:po:<category>:write` | AC6, AC16, AC31 |
| Ajukan Persetujuan (primary when ready) | – | the save of "Buat Draf" or "Simpan Draf" (by mode), then `POST /api/app/purchase/po/:slug/submit` (`expected_version` of the save answer, `idempotency_key`); 422 shows the blockers and keeps the page in edit mode; success → `/purchase/po/$slug` with the toast "PO diajukan" | `purchase:po:<category>:order`; hidden under act-as | AC11, AC27, AC28, AC37 |

Messages. A refused save keeps every typed value (BR8). It shows each message at its field and focuses the first field with an
error (DS-O04). An error of the form check without a visible field shows as an error toast. 400 maps to the field (`supplier_slug`, `items.<n>.item_id`). 409
`PO_LINE_PRIORITY_LOCKED` maps to the Priority cell of its line with "Priority baris Work Order tidak dapat diubah". 409
`STALE_PURCHASE_ORDER_VERSION` shows the page `Alert` "Draft sudah diubah orang lain. Muat ulang untuk melihat versi terbaru." with "Muat Ulang".

### PO detail `/purchase/po/$slug`

Use a display object page. Keep the existing editor for draft changes. Show the PO number, status, supplier and total in the header.
On phones, place secondary facts under "Informasi PO". Replace the anchor row with a section menu.
The header collapses on scroll. At tablet and desktop widths, users can pin the summary.

```wireframe
Kembali | PO-260001 | Draf @muted | Ubah Draf @primary | Ajukan Persetujuan (disabled) | Lainnya
Supplier | Tanggal PO | Batas Ordered | Sumber | Prioritas | Pembayaran | Total PO
Item PO (1) | Biaya dan Termin | Dokumen | Persetujuan | Riwayat
Alert: 2 persyaratan belum terpenuhi | Rincian persyaratan | Lengkapi Draf @warning
Item PO (1) | Lihat Rincian
Item | Estimasi Tiba | Jumlah Pesan | Harga Satuan | Subtotal
Biaya dan Termin | Atur Termin
Rincian Biaya | Pembayaran dan Pengiriman
Rincian Akuntansi
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Header | `status`, supplier, date, `source`, `priority_summary`, payment status and totals | read → `GET /api/app/purchase/po/:slug` | read key | AC3, AC5, AC23, AC24 |
| Batas Ordered | The process deadline date of a `DRAFT` or `PENDING_APPROVAL` PO after "Tanggal PO", with the object status of the list below it. On phones it stays visible when 2 days or fewer are left | read → same endpoint (`created_at`, `status`) | read key | – |
| Requirements | Show the cause, owners and action for each blocker. Group missing shipping and terms under "Rincian persyaratan" for editors. | Field links use the detail path with a validated section, field action and optional item slug. "Ganti supplier" stays text. | read key (link: `:write`) | AC12, AC13 |
| Lengkapi Draf / Atur Termin | Missing shipping and terms / missing terms | Focus shipping / focus terms. Existing terms use "Ubah Termin". | `:write` in draft | AC12 |
| Ajukan Persetujuan | Primary when ready. A submit blocker disables the action and shows the count in the warning. | → existing submit dialog → `POST /api/app/purchase/po/:slug/submit` | `:order` outside act-as | AC12 |
| Ubah Draf | Primary when blocked or when the order action is absent. Pending approval disables "Ubah". | → edit the same PO in place | `:write` | AC13 |
| PO menunggu persetujuan | Locked draft and approval owner | "Lihat persetujuan" targets decision history when available. Otherwise, it targets progress. | read key | AC13 |
| Item PO | Five columns at 768 px and above. Stack labeled values on phones. | "Lihat Rincian" opens the full line table. | read key | AC5, AC22, AC24 |
| Hapus Draf (existing) | – | existing dialog → `DELETE /api/app/purchase/po/:slug` | `:delete` | AC36 |
| Cetak PDF (existing) | saved values | print host, no request | read key | – |
| Line table | existing line fields; per line `line_details.priority` and its origin ("Work Order" or "Manual"), the marker "Manual" on every line without allocation (fully manual lines included) and "Manual <manual_qty>" on a WO line with manual quantity (README BR3), and the warning "Qty melebihi kebutuhan WO" when `line_details.above_allocation` | read → same endpoint | read key | AC5, AC22, AC24, AC28 |
| Column "Sumber" (View Source, implemented) | per `recommendation_lines[slug].source_units[]` one row "<label> · WO <id>, <id>", then the Priority; "Manual" for a line without allocation. No WO link: the contract has no unit key (user decision 2026-12-28) | read → same endpoint | read key | AC17 |
| Section "Riwayat" | Each entry shows a title, summary, actor and WIB timestamp. Expand one entry to compare "Sebelum" and "Sesudah" and read the reason. | read → `GET /api/app/purchase/po/:slug/history?page&take` (20 per page) | read key | AC16, AC31, AC35 |

History type texts: `DRAFT_GENERATED` "Dibuat otomatis dari Rekomendasi" (with the Manager SC and the unit label), `DRAFT_CREATED`
"Draf dibuat", `DRAFT_UPDATED` "Draf diubah", `SUBMITTED` "Diajukan", `APPROVED` "Disetujui", `CORRECTION_REQUESTED` "Koreksi
diminta", and the existing texts of the later types (`po-timeline.tsx`).

A single fee, price or quantity change has a specific title. Multiple changes show a count and a short list of fields.
Show each payment term and charge on a separate line. Keep a missing value as "—".
Drafts and pending approvals read cached pages from the history endpoint. Issued orders page the existing detail timeline locally, newest first.
Keep legacy notices and event-specific labels. Each surface keeps one expanded entry. The full history starts on page one.
Use a 640 px side sheet from 768 px. Use a full screen below that width.
Back, Escape and "Tutup riwayat" return to the same order. Keep unsaved edits and the inline expansion.
A temporary page error retains the current page for retry. A refused read hides the cached activities.

### Print host (Pratinjau PO)

Floorplan: print document (existing `po-print.ts`).

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Header | "Draf"; PO number empty; label "Belum disimpan" when the page has unsaved changes | – | – | AC18 |
| Lines and totals | the page values; totals from `previewChargeAmounts` and `summarizeChargeScopes` (`po-charge-scope.ts:39`) | none (no write) | – | AC18 |

### Kandidat WO Lama `/purchase/candidates`

Floorplan: worklist (the existing Kandidat WO card, moved). List loading mode: the mode of the existing card (kept).

```wireframe
Kandidat WO Lama @primary
Alert: Halaman ini hanya untuk unit lama yang belum selesai. Unit baru diproses di Rekomendasi. @info
Kategori | Periode
Table @table
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Category picker | the categories where the user holds a candidate key and the read key (`candidates.access.ts:24-27`) | – | candidate key + `purchase:po:<category>:read` | AC32 |
| Rows (existing) | the existing candidate fields of unfinished legacy units | read → `GET /api/app/purchase/po/candidates/<fragrance\|general/local\|general/import>` (existing) | candidate key of the category | AC32 |
| Setujui WO, Koreksi, Tambah ke PO (existing) | – | existing endpoints (`.../work-order/approve`, `.../correction`, `.../add-to-draft`) | existing keys | AC32 |
| Empty state | headline "Tidak ada unit lama yang belum selesai", text "Semua unit lama sudah teralokasi penuh." | – | – | AC32 |
| 403 of a category (no legacy unit left) | the empty state above, not the access error | – | – | AC32 |

A user without a candidate key does not see the sidebar item (UX only; the route guard and the API decide).

### Recommendation unit panel, tab "Total Pembelian" (neighbor delta)

Floorplan: a tab of the unit panel region (recommendation ui.md). Paged, 20 rows, "Muat lebih banyak", as the tab "Draft PO per WO".

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Summary line | `wo_count`, `fully_allocated_count`, `open_count` | read → `GET /api/app/forecast/recommendation/unit/purchase-totals?kind&key&month&year&page&take` | `forecast:rm:submit` or `forecast:rm:approve` | AC33 |
| Table | per WO: item (`sku`, `name`), WO `status`, `quantity`, `allocated_qty` (Σ allocated − cancelled), `remaining_qty`, unit | same | same | AC33 |
| Empty state | "Belum ada WO yang disetujui atau dialokasikan" | – | – | – |

## Permission matrix

Roles come from README → Actors and permissions. Each role lists the keys it usually holds; an account with several roles
gets the union. A system position passes every check.

| Action (permission) | Staff Purchase (`<category>:read`, `:write`, `:order`, `:delete`) | Approver PO (`<category>:read`, `:approve`) | PPIC (`forecast:rm:read`, `:submit`) | Manager SC (`forecast:rm:read`, `:approve`) | Purchase legacy (`<category>:candidate-approve` or `:candidate-correction`, `:read`, `:write`) |
|---|---|---|---|---|---|
| read PO list, detail, history (`purchase:po:<category>:read`) | allow | allow | deny | deny | allow |
| create and edit a draft, save incomplete, set a manual line Priority (`purchase:po:<category>:write`) | allow | deny | deny | deny | allow |
| Pratinjau PO from the form (`purchase:po:<category>:write`) | allow | deny | deny | deny | allow |
| submit one draft (`purchase:po:<category>:order`, not under act-as) | allow | deny | deny | deny | deny |
| bulk submit (`purchase:po:<category>:order` per draft, not under act-as) | allow | deny | deny | deny | deny |
| delete a draft (`purchase:po:<category>:delete`) | allow | deny | deny | deny | deny |
| approve or request correction (`purchase:po:<category>:approve`, existing) | deny | allow | deny | deny | deny |
| open Kandidat WO Lama (candidate key + `:read`) | deny | deny | deny | deny | allow |
| Setujui WO, Koreksi on Kandidat WO Lama (candidate keys, existing) | deny | deny | deny | deny | allow |
| Tambah ke PO on Kandidat WO Lama (`:read` and `:write`, existing) | deny | deny | deny | deny | allow |
| see the tab "Total Pembelian" (`forecast:rm:submit` or `forecast:rm:approve`) | deny | deny | allow | allow | deny |
| see the tab "Kebutuhan WO" on `/purchase/po` (removed) | deny | deny | deny | deny | deny |

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | `maxPages` (modes 2, 3) | `staleTime` | Decided |
|---|---|---|---|---|---|
| PO list `/purchase/po` | infinite (kept) | 25 | existing | existing | existing screen decision (`index.tsx:123`, README C7) |
| Riwayat section of the detail | three recent entries, then previous and next in a sheet | 20 | – | 30 s | Reuse the existing history query and its cached pages. |
| Kandidat WO Lama | the mode of the existing card (kept) | existing | existing | existing | README C7 (the page moves the existing list with its mode) |
| Tab "Total Pembelian" | infinite ("Muat lebih banyak"), as the tab "Draft PO per WO" | 20 | – | 30 s | recommendation ui.md pattern; a panel tab, not a list screen |

## List state in the URL (FD04)

| URL param | Control | Default |
|---|---|---|
| `tab` | tab row | `draft` |
| `status` | status filter (tab "Ordered" only); an old link maps to its tab | none |
| `scope` | none (old links only; mapped to `tab`, then dropped) | none |
| `category`, `search`, `supplier_slug`, `item_id`, `po_month`, `po_year`, `payment_status`, `sort_by`, `sort_order` | existing controls | existing |

The selection is not in the URL. A change of tab, search, filter, or sort clears it (`list-and-table.md` → Filter row).

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Manual PO create | `supplier_slug`, `po_date`, `currency`, `exchange_rate`, `exchange_rate_date`, `notes`, `expected_delivery_date`, `items[]` (`item_id`, `unit_id`, `ordered_qty` nullable, `manual_qty`, `unit_price` nullable, `priority`, `manual_reason`, `override_reason`, `notes`, `expected_delivery_date`, `sync_master_price`), `charges[]`, `payment_terms[]`, `no_additional_charges`, `vat_exempt`, `idempotency_key` | 400 → field (`supplier_slug`, `items.<n>.*`); 409 `IDEMPOTENCY_CONFLICT` → page `Alert` | implemented |
| Draft edit | the create fields without `idempotency_key`, plus `expected_version`, `change_reason`; `allocations` of a WO line are sent unchanged | 400 → field; 409 `RECOMMENDATION_ALLOCATION_LOCKED`, `PO_LINE_PRIORITY_LOCKED` → line cell; 409 `STALE_PURCHASE_ORDER_VERSION` → page `Alert`; 422 "Hanya draft yang dapat diganti" → page `Alert` | implemented |
| Submit (form and detail) | `expected_version`, `expected_policy_revision`, `idempotency_key` | 422 `PO_INCOMPLETE` → blocker strip; 409 → page `Alert` (existing) | implemented |
| Draft form "Ajukan Persetujuan" | `expected_version` of the just-saved draft, `expected_policy_revision` (`po-editor.tsx:262`), a key per payload (FS12) | a lost answer shows the uncertain state: the form is read-only (DS-M07) and offers "Periksa Data" and "Kirim Ulang", which resends the same key (`po-editor.tsx:305`, `:408`) | implemented |
| Bulk submit | `items[]` (`slug`, `expected_version`), `expected_policy_revision`, `idempotency_key` | 400 (more than 100, empty) → dialog `Alert`; 403 act-as → dialog `Alert`; per-draft causes → Hasil dialog (the `message` of a `SUBMIT_REJECTED` row shows as its cause, `po-bulk-result-dialog.tsx:25`); a lost answer → "Kirim Ulang" (`po-bulk-submit-dialog.tsx:103`) | implemented |

## States

| Screen | Loading | Empty | Error | No permission |
|---|---|---|---|---|
| PO list | `TableSkeleton` in the table region | per tab: "Belum ada draft PO" + "Buat PO" (tab Draft, with `:write`); "Tidak ada PO menunggu persetujuan"; "Tidak ada PO yang perlu direvisi"; "Belum ada PO yang dipesan"; "Tidak ada PO yang dibatalkan"; search or filter with no hit: "Tidak ada PO yang cocok" + "Reset filter" | existing list error with "Coba Lagi" | existing route guard (`requirePurchaseOrderListCategory`) |
| Form page | `Skeleton` per section (edit) | create opens empty with one empty line row | load error: `RouteError`; save error: field or page `Alert`, values kept | create: `requireManualDraftCategory` (existing); edit: the page checks `:write` on the real category and shows display mode without it |
| Detail | existing | – | existing `PurchaseOrderRouteError` | existing |
| Riwayat section | `Skeleton` rows | "Belum ada riwayat" | section `Alert` with "Coba Lagi" | read key (same as detail) |
| Ajukan dialog | button "Mengajukan..." | – | DS-M07 strip and "Kirim Ulang" on a lost answer; dialog `Alert` for 400 and 403 | hidden action |
| Kandidat WO Lama | existing skeleton | "Tidak ada unit lama yang belum selesai" | existing error | route guard: a candidate key and the read key of any category |
| Tab "Total Pembelian" | `Skeleton` rows | "Belum ada WO yang disetujui atau dialokasikan" | tab `Alert` with "Coba Lagi" | tab hidden |
