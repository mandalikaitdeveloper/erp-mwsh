# Purchase — Purchase Payment (slice PU5) — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/purchase/payment/` (new). Route:
`apps/web/src/app/(application)/purchase/payment/index.tsx` (new). QA report (black box per AC):
`docs/qa/<YYYY-MM-DD>-purchase-payment.md`.

Status of every item in this file: implemented. Rules: [README.md](README.md) BR1–BR24. Endpoints:
[api.md](api.md). Fields: [data.md](data.md).

## Screen design decisions

From `frontend-design` (`references/floorplans.md`, `references/dashboard.md`) and `docs/DESIGN.md` → Screen Patterns.

| Screen | Floorplan (DS-F01) | Create/edit container (DS-F04) | Primary action (DS-B01) | Messages (DS-M01) | Reason |
|---|---|---|---|---|---|
| `/purchase/payment` | List report with a summary header (cards between the filter row and the table) and four view tabs | none on the page | none: the page has no create action; each row has one direct action | load failure → `Alert` in the region; empty → own text per case (DS-G06) | The main task is to find terms by status and act on one term (`floorplans.md` → list report). The cards summarize the filtered set (BR5, BR23); they are not an overview page of several apps (`dashboard.md`) |
| Tab `Termin` (default) | List report body: infinite table (BR23) | – | – | – | Request §17.5: term schedule with status |
| Tab `Riwayat Pembayaran` | List report body: infinite table, read-only | – | – | – | Request §17.1 "Payment History"; cancel stays in the PO detail (termin-tracking BR10) |
| Tab `Monitoring Invoice` | List report body: infinite table | Side panel `Tambah Dokumen` (DS-F04: 5 fields, one group, no line items) | – | upload field errors at the field (DS-O04) | Request §17.1 "Invoice Monitoring" |
| Tab `Forecast` | Report table (periods × currency), no infinite list | – | – | – | Request §17.4; 5 rows at most (Lewat Jatuh Tempo + 4 periods) plus the total |
| Dialog `Catat Pembayaran` (existing) | Dialog, unchanged container (termin-tracking ui.md → Dialog `Catat Pembayaran`) | Dialog (existing DS-F04 test there) | `Catat Pembayaran` | DS-M07 existing | BR18: same endpoint and rules; the page only opens it |
| Side panel `Tambah Dokumen` (changed from dialog) | Side panel (`Sheet`, right) | Side panel | `Unggah` (`success`) | DS-M07 (adopted, D2); field errors 422 | `docs/DESIGN.md:943` (DS-F04 deviation: move a create dialog to a side panel when its file is touched) and `:949` (adopt DS-M07 when a write dialog is touched) |
| Topbar bell (notification module) | Popover list (existing) | – | – | – | BR15, BR21; delta in [notification/ui.md](../../notification/ui.md) |

Wording (DS-W01): `Tambah Dokumen` keeps its existing title. The finishing verb of the side panel stays `Unggah`, as the
current dialog (`term-document-upload-dialog.tsx:72`). Status labels: README BR24.

## Screen flow

Entry point: Purchasing opens the menu `Purchase Payment` (group Purchase, after `PO Delivery`), or clicks a reminder
in the bell. One role (Purchasing); a Finance role sees the same flow after an RBAC grant (BR19).

```mermaid
flowchart LR
  bell{{"Bell popover (reminder row)"}} -->|"klik reminder"| terms
  menu(["Menu Purchase Payment"]) --> terms["/purchase/payment tab Termin"]
  terms -->|"tab"| pays["tab Riwayat Pembayaran"]
  terms -->|"tab"| inv["tab Monitoring Invoice"]
  terms -->|"tab"| fc["tab Forecast"]
  fc -->|"klik periode"| terms
  terms -->|"Catat Pembayaran (row)"| pay{{"Dialog Catat Pembayaran"}}
  pay -->|"Catat Pembayaran / Batal"| terms
  inv -->|"Unggah Invoice (row)"| up{{"Side panel Tambah Dokumen"}}
  up -->|"Unggah / Batal"| inv
  terms -->|"No. PO"| detail["/purchase/po/$slug"]
```

11 nodes. The PO detail keeps its own flow (termin-tracking ui.md → Screen flow); its `Tambah dokumen` now opens the
same side panel.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/purchase/payment` (`app/(application)/purchase/payment/index.tsx`) | Purchase Payment page: cards, four tabs | `purchase:payment:read` and at least one `purchase:po:<category>:read` (route guard; BR17) | record payment (`purchase:po:<category>:pay`), upload invoice (`purchase:po:<category>:document`) | implemented |
| `/purchase/po/$slug` (existing) | PO detail; `Tambah dokumen` opens the side panel | `purchase:po:<category>:read` | upload document (`purchase:po:<category>:document`) | changed, implemented |

Menu (`apps/web/src/components/layout/sidebar.config.ts:379-386`, after `PO Delivery`): title `Purchase Payment`
(request §20.1), `url: "/purchase/payment"`, `perm: PURCHASE_ORDER_READ_PERMISSIONS`,
`allOf: [PERMISSIONS.purchase.paymentRead]`, keywords `pembayaran`, `termin`, `jatuh tempo`, `invoice`, `forecast`.
Hidden without `purchase:payment:read` (AC24).

## Elements

### Page header and filter row `/purchase/payment`

Floorplan: list report (DS-F02 order: title, tabs, filter row, cards, table). The URL stores applied filters (DS-G01).
Search and the PO set apply directly. The Filter button opens a panel below the toolbar.
Each secondary filter counts once. The due range counts as one filter. The count excludes search, the PO set, and the month.
The month picker sits after the PO set and applies directly (BR25, BR28). A month choice discards an open filter draft and closes the panel,
as a tab switch does. So a draft can never bring back the due range that the month cleared (BR29).
The URL parser drops a month outside 2000–2100 before any read. The picker then shows "Semua bulan".
With `paid_month`, the existing row-filter note names "bulan bayar": the cards do not change (BR28).
Terapkan applies all panel choices together. Reset Semua clears only pending choices.
Batal, Escape inside the panel, closing the panel or switching tabs discards pending choices.
Resizing preserves the draft. The panel stacks on phones. The closed toolbar shows removable chips.
Reset appears when a filter differs from its default. It restores all filter defaults.
The desktop Termin table centers Catat Pembayaran in the Aksi column. Narrow cards retain the full-width action.

```wireframe
Sidebar @sidebar | Purchase Payment @title
[Termin] [Riwayat Pembayaran] [Monitoring Invoice] [Forecast] @tabs
Cari nomor PO atau supplier | (Terbuka | Semua) | [ November 2026 v ] | Filter (2) @muted
[Jatuh tempo November 2026 ×] [Impor ×] [USD ×] Reset @muted
Card: Total Purchase Value | Total Dibayar | Outstanding | Jatuh Tempo Hari Ini | Segera Jatuh Tempo | Lewat Jatuh Tempo @cards
Table @table
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Title `Purchase Payment` (h1, DS-F06) | – | – | `purchase:payment:read` | AC24 |
| Tabs | `tab` = `terms` (default), `payments`, `invoices`, `forecast` | switch view and keep shared filters | `purchase:payment:read` | – |
| `Cari` | sends `search` (PO number or supplier name, 0–100 characters, debounced) | filters every read of the active tab and the cards | `purchase:payment:read` | – |
| `Kategori` (select, DS-O02) | sends `category` = `FRAGRANCE`, `IMPORT`, `LOCAL`; lists only the categories the token reads | filter | `purchase:payment:read` | AC18, AB1 |
| `Supplier` (combobox with server search, DS-O02) | options from `GET /api/app/purchase/payment/suppliers?search`: `slug`, `code`, `name`; sends `supplier_slug` | filter | `purchase:payment:read` | – |
| `Mata Uang` (select) | sends `currency` = `IDR`, `USD`, `CNY`, `EUR`, `JPY` | filter | `purchase:payment:read` | AC34 |
| `Status` (select; tab `Termin` only) | sends `status` = `NOT_SCHEDULED`, `SCHEDULED`, `UPCOMING`, `DUE_TODAY`, `OVERDUE`, `PAID`; labels of BR24; empty = all | filter | `purchase:payment:read` | AC2–AC4 |
| `Invoice` (select; tab `Monitoring Invoice` only) | sends `invoice` = `all` (default), `missing` ("Invoice Belum Ada"), `present` ("Sudah Ada Invoice") | filter | `purchase:payment:read` | AC9, AC10 |
| `Terbuka` / `Semua` (toggle group; hidden on tab `Forecast`) | sends `set` = `open` (default) or `all` | filter | `purchase:payment:read` | AC31, AC32, AC33 |
| Due range chip "Jatuh tempo <from> – <to>" (tab `Termin`, after a forecast period click) | sends `due_from`, `due_to` | remove → clears both | `purchase:payment:read` | AC7 |
| `Bulan jatuh tempo` (`MonthPicker` in the toolbar; tabs `Termin` and `Monitoring Invoice`) (planned, [plan](../../../plans/2026-12-31-purchase-payment-month-filter.md)) | placeholder "Semua bulan"; sends `due_month` (YYYY-MM); applies at once and clears `due_from`, `due_to` | filters the cards and the active list | `purchase:payment:read` | AC37–AC40, AC42 |
| `Bulan bayar` (`MonthPicker` in the toolbar; tab `Riwayat Pembayaran`) (planned, [plan](../../../plans/2026-12-31-purchase-payment-month-filter.md)) | placeholder "Semua bulan"; sends `paid_month` (YYYY-MM); applies at once | filters the list only | `purchase:payment:read` | AC41 |
| Month chip "Jatuh tempo <month>" or "Dibayar <month>" (planned, [plan](../../../plans/2026-12-31-purchase-payment-month-filter.md)) | – | remove → all months | `purchase:payment:read` | AC39, AC40, AC41 |
| Month note, while `due_month` is set (planned, [plan](../../../plans/2026-12-31-purchase-payment-month-filter.md)) | "Ringkasan dan daftar hanya menghitung termin yang jatuh tempo di <month>. PO tanpa termin tidak ikut dihitung." | – | `purchase:payment:read` | AC40 |
| `Reset` | – | restores the defaults of every filter | `purchase:payment:read` | – |

### Cards (tabs `Termin`, `Riwayat Pembayaran`, `Monitoring Invoice`)

Six cards from one read. Each card shows one line per currency that has a value, then one muted line
`Ekuivalen IDR <amount>` (BR6). The status cards also show the term count. A card with no value shows `Rp0`. The cards
use the filters and the set; they never use the loaded rows (BR23). Busy state: card skeletons only (DS-M04).

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| `Total Purchase Value` | `summary.total_value.lines[] { currency, amount }`, `summary.total_value.amount_idr` | `GET /api/app/purchase/payment/summary?search&category&supplier_slug&currency&set&due_month` | `purchase:payment:read` | AC5, AC31–AC34 |
| `Total Dibayar` | `summary.total_paid.lines[]`, `.amount_idr` | same read | `purchase:payment:read` | AC5, AC31, AC32 |
| `Outstanding` | `summary.outstanding.lines[]`, `.amount_idr` | click → tab `Termin`, clears `status` | `purchase:payment:read` | AC5, AC6, AC34 |
| `Jatuh Tempo Hari Ini` | `summary.due_today.lines[]`, `.amount_idr`, `.term_count` | click → tab `Termin`, `status=DUE_TODAY` | `purchase:payment:read` | AC5 |
| `Segera Jatuh Tempo` | `summary.upcoming.lines[]`, `.amount_idr`, `.term_count` | click → tab `Termin`, `status=UPCOMING` | `purchase:payment:read` | AC5 |
| `Lewat Jatuh Tempo` | `summary.overdue.lines[]`, `.amount_idr`, `.term_count` | click → tab `Termin`, `status=OVERDUE` | `purchase:payment:read` | AC5 |

### Tab `Termin`

Floorplan: list report body, infinite list (BR23). Fixed order: `due_date` ascending, rows without a term last, then
PO number, then term number (stable tie-break, D10). One direct row action (DS-G04: the task needs one-click access).

```wireframe
No. PO | Supplier | Kategori | Termin | Jatuh Tempo | Nominal | Dibayar | Sisa | Status | Aksi @header
PO-0001 | PT Aroma | LOCAL | 2 / 3 | 15/01/2027 · Hari ini | Rp40.000.000 | Rp0 | Rp40.000.000 | Jatuh Tempo Hari Ini · Invoice Belum Ada | [Catat Pembayaran] @row
PO-0004 | Givaudan | IMPORT | 1 / 2 | 10/01/2027 · Lewat 5 hari | USD 1,000.00 | USD 0.00 | USD 1,000.00 (Rp16.000.000) | Lewat Jatuh Tempo | [Catat Pembayaran] @row
PO-0007 | PT Kemas | LOCAL | – | – | Rp20.000.000 | Rp0 | Rp20.000.000 | Belum Dijadwalkan | [Catat Pembayaran] @row
Menampilkan 50 dari 132 @muted | [Muat lagi] @outline
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table rows | `po.slug`, `po.po_number`, `supplier.name`, `category`, `currency`, `term_slug`, `term_number`, `term_count`, `due_date`, `days_to_due`, `amount`, `paid_amount`, `remaining_amount`, `remaining_amount_idr` (shown for non-IDR rows), `status`, `flags.partially_paid`, `flags.missing_invoice` | `GET /api/app/purchase/payment/terms?search&category&supplier_slug&currency&set&status&due_from&due_to&due_month&page&take` | `purchase:payment:read` | AC1–AC4, AC9, AC18, AC26, AC31–AC34, AC36 |
| `No. PO` (first column, bold, DS-G02) | `po.po_number` | link → `/purchase/po/$slug` | `purchase:po:<category>:read` | – |
| `Termin` | `term_number` / `term_count`; "–" for `NOT_SCHEDULED` | – | read | AC1 |
| `Jatuh Tempo` | `due_date` (DD/MM/YYYY) and a muted line from `days_to_due`: "H-n" (n > 0), "Hari ini" (0), "Lewat n hari" (n < 0) | – | read | AC2, AC3 |
| `Nominal`, `Dibayar`, `Sisa` | term `amount`, `paid_amount`, `remaining_amount`; for `NOT_SCHEDULED`: PO `supplier_payable_amount`, Σ active payments, and their difference (BR22) | – | read | AC1, AC26, AC33 |
| `Status` | status pill with the label of BR24; flag pills "Dibayar Sebagian" (`flags.partially_paid`) and "Invoice Belum Ada" (`flags.missing_invoice`); never "Terlambat" | – | read | AC2–AC4, AC9, AC26, AC36 |
| `Catat Pembayaran` (row button, `outline`) | shown when the token holds `purchase:po:<row category>:pay` and `po_remaining_amount` > 0; hidden otherwise (DS-G04) | loads `GET /api/app/purchase/po/:slug`, then opens Dialog `Catat Pembayaran` | `purchase:po:<category>:pay` | AC11, AC19, AC25 |
| Load more row (`LoadMoreStatus`, `components/ui/table/load-more-status.tsx`) | counter "Menampilkan <loaded> dari <total>" (`total` of the paged response); sentinel for auto-load on scroll; visible button `Muat lagi` (`outline`, FU04) while a next page exists; while the next page loads the button is disabled and reads "Memuat..."; at the last page the button is hidden and the counter shows loaded = total | next page on scroll (`use-load-more-sentinel.ts:35-47`) or on `Muat lagi` → same read with `page` + 1, `take` = 50 | read | AC35 |

### Dialog `Catat Pembayaran` (existing, opened from the page)

The dialog, its fields, its messages, and its DS-M07 state stay as termin-tracking ui.md → Dialog `Catat Pembayaran`.
The page passes the PO detail it loaded. Changes:

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Opening from the page | the row button loads the PO detail; busy text "Memuat PO..." on the button; a load failure shows the `errorAtom` toast "Data PO gagal dimuat." and opens nothing | `GET /api/app/purchase/po/:slug` | `purchase:po:<category>:read` | AC19 |
| `Catat Pembayaran` | unchanged body | `POST /api/app/purchase/po/:slug/payments` | `purchase:po:<category>:pay` | AC11, AC19, AC25 |
| After a saved payment | invalidates the four page reads (`summary`, `terms`, `payments`, `forecast`) and the PO detail | – | – | AC11 |
| `Dokumen` section, type `Invoice Supplier` | new fields `Nomor Invoice` (required, 1–100 characters) and `Tanggal Invoice` (required, not after today in Asia/Jakarta, date picker); shown only for this type; the upload sends `idempotency_key` (one per document draft; "Coba unggah lagi" keeps it) | existing `POST /api/app/purchase/po/:slug/payment-terms/:term_slug/documents` | `purchase:po:<category>:document` | AC27, AC28 |

### Tab `Riwayat Pembayaran`

Floorplan: list report body, infinite list, read-only (BR23). Order: `paid_on` descending, then `created_at`
descending, then `slug`. A cancel stays in the PO detail (termin-tracking ui.md → Dialog `Batalkan Pembayaran`).

```wireframe
No. PO | Tanggal Bayar | Supplier | Kategori | Nominal | Ekuivalen IDR | Status | Catatan @header
PO-0001 | 04/01/2027 | PT Aroma | LOCAL | Rp30.000.000 | – | Aktif | DP 30% @row
PO-0004 | 02/01/2027 | Givaudan | IMPORT | USD 500.00 | Rp8.000.000 | Dibatalkan | salah nominal @row
Menampilkan 50 dari 87 @muted | [Muat lagi] @outline
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table rows | `slug`, `paid_on`, `po.slug`, `po.po_number`, `supplier.name`, `category`, `currency`, `amount`, `amount_idr` (non-IDR rows), `status` (`Aktif` / `Dibatalkan`), `note`, `cancel_note` (muted second line on `Dibatalkan`) | `GET /api/app/purchase/payment/payments?search&category&supplier_slug&currency&set&paid_month&page&take` | `purchase:payment:read` | AC18, AC31, AC32 |
| `No. PO` (first column, bold link, DS-G02; a payment has no own number) | `po.po_number` | link → `/purchase/po/$slug` | `purchase:po:<category>:read` | – |
| Load more row | as tab `Termin`: counter, sentinel, visible `Muat lagi` with its loading ("Memuat...", disabled) and last-page (hidden button) states (FU04) | next page on scroll or on `Muat lagi` | read | AC35 |

### Tab `Monitoring Invoice`

Floorplan: list report body, infinite list (BR23). Rows are terms of PO with terms; a PO without terms has no term to
hold an invoice and is not listed in this tab. Order: as tab `Termin`.

```wireframe
No. PO | Supplier | Termin | Jatuh Tempo | Sisa | Status | Invoice | Aksi @header
PO-0001 | PT Aroma | 2 / 3 | 15/01/2027 | Rp40.000.000 | Jatuh Tempo Hari Ini · Invoice Belum Ada | – | [Unggah Invoice] @row
PO-0001 | PT Aroma | 1 / 3 | 05/01/2027 | Rp0 | Lunas | INV-2027-001 · 03/01/2027 | [Unggah Invoice] @row
PO-0002 | PT Botol | 1 / 1 | 20/01/2027 | Rp5.000.000 | Segera Jatuh Tempo | Invoice lama (tanpa nomor) | [Unggah Invoice] @row
Menampilkan 3 dari 3 (semua dimuat, tanpa tombol) @muted
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table rows | the term row fields of tab `Termin`, plus `invoices[] { slug, invoice_number, invoice_date, title }` (active `SUPPLIER_INVOICE` documents of the term) | `GET /api/app/purchase/payment/terms?invoice=all\|missing\|present&search&category&supplier_slug&currency&set&due_month&page&take` | `purchase:payment:read` | AC9, AC10, AC27 |
| `Invoice` cell | per invoice: `invoice_number` · `invoice_date`; a document without invoice fields (saved before the release, A4) shows "Invoice lama (tanpa nomor)" and its `title`; none → "–" | – | read | AC9, AC10 |
| `Unggah Invoice` (row button, `outline`) | shown when the token holds `purchase:po:<row category>:document`; hidden otherwise | opens Side panel `Tambah Dokumen` with type `Invoice Supplier` preselected | `purchase:po:<category>:document` | AC27 |
| Load more row | as tab `Termin`: counter, sentinel, visible `Muat lagi` with its loading ("Memuat...", disabled) and last-page (hidden button) states (FU04) | next page on scroll or on `Muat lagi` | read | AC35 |

### Side panel `Tambah Dokumen` (changed from dialog; PO detail and tab `Monitoring Invoice`)

Floorplan: side panel (`Sheet` from the right, DS-F04: 5 fields, one group). One column (DS-O01). Changed-data guard
"Buang perubahan?" (DS-O05) with `hooks/use-panel-guard.ts`. Replaces `term-document-upload-dialog.tsx`.

```wireframe
Tambah Dokumen — Termin 2 @title
Satu file per unggahan. Ulangi untuk dokumen berikutnya. @muted
Jenis dokumen [ Invoice Supplier v ] @field
Nomor Invoice [ INV-2027-001 ] @field
Tanggal Invoice [ 10/01/2027 ] @field
Judul [ Invoice Januari ] @field
File [ Pilih file ] PDF, JPEG, PNG, WebP, maks. 50 MB @field
[Batal] [Unggah] @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| `Jenis dokumen` (select) | sends `document_type`; default from the term status (existing `defaultTermDocumentType`), or `SUPPLIER_INVOICE` when opened from `Unggah Invoice` | – | `purchase:po:<category>:document` | – |
| `Nomor Invoice` | sends `invoice_number` (required, 1–100 characters after trim); shown only for `Invoice Supplier` | 422 at `invoice_number` | document | AC27, AC28, AB5 |
| `Tanggal Invoice` (date picker) | sends `invoice_date` (YYYY-MM-DD; required; not after today in Asia/Jakarta); shown only for `Invoice Supplier` | 422 at `invoice_date` | document | AC27, AC28, AB5 |
| `Judul` | sends `title` (1–120 characters; default from the file name, existing) | 422 at `title` | document | – |
| `File` | sends `file` (existing limits) | 422 or 413 at `file` | document | – |
| `Unggah` (`success`) | sends the fields above and `idempotency_key` (one per panel open; `Kirim Ulang` keeps it) | `POST /api/app/purchase/po/:slug/payment-terms/:term_slug/documents` (multipart) | `purchase:po:<category>:document` | AC27, AC28 |
| Uncertain outcome (DS-M07) | warning `Alert` "Status penyimpanan belum pasti" with the DS-M07 body text ("... Data tidak akan tersimpan dua kali."); fields read-only; footer primary `Kirim Ulang` (same key and payload) | same endpoint (replay → first row) | document | AC27 |
| `Batal` | closes; asks "Buang perubahan?" when a field changed | – | – | – |

Messages: success toast "Dokumen diunggah"; the panel closes; the page invalidates `terms` and `summary`, the PO detail
invalidates the PO. 409 `IDEMPOTENCY_CONFLICT` → `errorAtom` toast "Unggahan berbeda sudah dikirim dengan kunci yang
sama. Tutup panel lalu unggah lagi." 400 `PAYMENT_TERM_DOCUMENT_LIMIT` → existing message.

### Tab `Forecast`

Floorplan: report table, no infinite list (at most 6 rows). The set toggle and the cards are hidden; the forecast reads
unpaid terms only (BR7, BR22). The other filters apply.

```wireframe
Bulan [ Januari 2027 v ] @field
Periode | Jumlah Termin | Nominal per Mata Uang | Ekuivalen IDR @header
Lewat Jatuh Tempo | 1 | Rp150.000.000 | Rp150.000.000 @row
1–7 | 0 | Rp0 | Rp0 @row
8–14 | 2 | Rp250.000.000 · USD 1,000.00 | Rp266.000.000 @row
15–21 | 1 | Rp125.000.000 | Rp125.000.000 @row
22–31 | 2 | Rp300.000.000 | Rp300.000.000 @row
Total | 6 | Rp825.000.000 · USD 1,000.00 | Rp841.000.000 @row
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| `Bulan` (month picker) | sends `month` (YYYY-MM); default the current month in Asia/Jakarta; months before the current month are not offered (D3) | `GET /api/app/purchase/payment/forecast?month&search&category&supplier_slug&currency` | `purchase:payment:read` | AC7 |
| Row `Lewat Jatuh Tempo` (current month only, D3; never "Terlambat", BR24) | `overdue.term_count`, `overdue.lines[]`, `overdue.amount_idr`; every term overdue today, any due month (BR8) | click → tab `Termin`, `status=OVERDUE` | read | AC8 |
| Period rows | `periods[] { start_day, end_day, from, to, term_count, lines[], amount_idr }`; label `<start_day>–<end_day>` | click → tab `Termin`, `due_from` = `from`, `due_to` = `to`, `status` cleared | read | AC7, AC8, AC30 |
| Row `Total` | `total.term_count`, `total.lines[]`, `total.amount_idr` (periods plus `Lewat Jatuh Tempo`, D3) | – | read | AC7 |

## Permission matrix

`<category>` is the PO category of the row (`purchase:po:fragrance:*`, `purchase:po:import:*`, `purchase:po:local:*`).
Roles come from README → Actors and permissions. A system position passes every check and is not listed.

| Action (permission) | Purchasing payer (payment read + category read + pay + document) | Payment viewer (payment read + category read) | PO reader (category read, no payment read) |
|---|---|---|---|
| See menu `Purchase Payment` and the page (`purchase:payment:read` + category read) | allow | allow | deny |
| Read cards, terms, payment history, invoice monitoring, forecast, supplier options of own categories (`purchase:payment:read` + category read) | allow | allow | deny |
| Record a payment from the page (`purchase:po:<category>:pay`) | allow | deny | deny |
| Upload an invoice from the page or the PO detail (`purchase:po:<category>:document`) | allow | deny | deny |
| See payment reminders in the bell (`purchase:payment:read` + category read) | allow | allow | deny |

A Finance role gets the column "Purchasing payer" or "Payment viewer" only after an administrator grants the keys in the
RBAC editor (BR19).

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | `maxPages` (modes 2, 3) | `staleTime` | Decided |
|---|---|---|---|---|---|
| Tab `Termin` | infinite (load on scroll, plus a visible `Muat lagi` button) | 50 | – (list window 10,000 rows, `withListWindow`) | 30 s | 2026-12-27, user Q10 |
| Tab `Riwayat Pembayaran` | infinite (load on scroll, plus a visible `Muat lagi` button) | 50 | – | 30 s | 2026-12-27, user Q10 |
| Tab `Monitoring Invoice` | infinite (load on scroll, plus a visible `Muat lagi` button) | 50 | – | 30 s | 2026-12-27, user Q10 |
| Tab `Forecast` | not a list (at most 6 rows) | – | – | 30 s | – |

Page size 50 as PO Tracking (termin-tracking ui.md → List loading mode). The cards and the forecast have their own reads
and do not depend on the loaded pages (BR23).

Load more row of each infinite list (FU04, `.agents/skills/frontend-dev-flow/references/rules.md:110`): reuse
`LoadMoreStatus` (`apps/web/src/components/ui/table/load-more-status.tsx:16-44`). Auto-load on scroll stays the main way
(BR23: no click needed); the button is the visible fallback for keyboard and screen reader users.

| State | Counter | Button |
|---|---|---|
| Next page exists, idle | "Menampilkan <loaded> dari <total>" | `Muat lagi` (`outline`, enabled) |
| Next page loading (scroll or click) | same counter | disabled, text "Memuat..." |
| Last page loaded (exhausted) | "Menampilkan <total> dari <total>" | hidden |
| List window reached (10,000 rows) | same counter, plus the info text of `isListWindowCapped` (`data-table-pagination.tsx:36`): use search or a filter | hidden |
| Next page failed | counter of the loaded rows | `Muat lagi` enabled again; the page error `Alert` of the tab shows (States) |

## List state in the URL (FD04)

| URL param | Control | Default |
|---|---|---|
| `tab` | tabs | `terms` |
| `search` | search input | empty |
| `category` | select | all readable |
| `supplier_slug` | combobox | all |
| `currency` | select | all |
| `set` | toggle group | `open` |
| `status` | select (tab `Termin`) | all |
| `invoice` | select (tab `Monitoring Invoice`) | `all` |
| `due_from`, `due_to` | chip (tab `Termin`) | empty |
| `month` | month picker (tab `Forecast`) | current month (Asia/Jakarta) |
| `due_month` | month picker (tabs `Termin`, `Monitoring Invoice`; kept between these two tabs, dropped on the others; wins over `due_from` and `due_to` in one link) | empty = all months |
| `paid_month` | month picker (tab `Riwayat Pembayaran`) | empty = all months |

A bell reminder opens `/purchase/payment?tab=terms&set=open&search=<po_number>` (D5).

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Side panel `Tambah Dokumen` | `document_type`, `title`, `invoice_number`, `invoice_date`, `idempotency_key`, `file` | 422 → `document_type`, `title`, `invoice_number`, `invoice_date`, `file`; 413 → `file`; 409 `IDEMPOTENCY_CONFLICT` → toast | implemented |
| Dialog `Catat Pembayaran` → `Dokumen` | existing fields plus `invoice_number`, `invoice_date`, `idempotency_key` for the upload | upload errors keep the existing "Pembayaran sudah dicatat, tetapi dokumen gagal diunggah: <pesan>" | implemented |

## States

| Screen or region | Loading | Empty | Error | No permission |
|---|---|---|---|---|
| Cards | skeleton per card (DS-M04) | every card shows `Rp0` and count 0 | `Alert` "Ringkasan pembayaran gagal dimuat." with `Muat Ulang` in the card region | page guard |
| Tab `Termin` | table skeleton on the first page; next page: `Muat lagi` disabled with "Memuat..." (List loading mode) | no PO yet: "Belum ada termin pembayaran untuk PO yang sedang berjalan."; with a filter or search: "Tidak ada termin yang cocok dengan filter." with `Reset` (DS-G06) | `Alert` "Daftar termin gagal dimuat." with `Muat Ulang` | page guard |
| Tab `Riwayat Pembayaran` | as above | none: "Belum ada pembayaran."; with a filter: "Tidak ada pembayaran yang cocok dengan filter." | `Alert` "Riwayat pembayaran gagal dimuat." with `Muat Ulang` | page guard |
| Tab `Monitoring Invoice` | as above | none: "Belum ada termin pembayaran untuk PO yang sedang berjalan."; with a filter: "Tidak ada termin yang cocok dengan filter." | `Alert` "Monitoring invoice gagal dimuat." with `Muat Ulang` | page guard |
| Tab `Forecast` | table skeleton | every row shows `Rp0`; muted text "Tidak ada termin belum lunas di bulan ini." | `Alert` "Forecast pembayaran gagal dimuat." with `Muat Ulang` | page guard |
| Page guard | – | – | – | route `beforeLoad` throws `ApiClientError(403)` like `requireTrackingAccess` (`tracking-access.ts:28-35`) when the token lacks `purchase:payment:read` or every category read; the app shows its 403 state; the API answers 403 (AC24) |
