# Item purchase columns in CSV and print — UI

Delta on the item screens of slice 1 ([../ui.md](../ui.md)) and slice S2 ([../purchase/ui.md](../purchase/ui.md)). S2B changes the import page, the "Ekspor" column picker, the print output, and the supplier section of the FG Builder and the RM side panel form. Every other element stays. Status of every row: implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)).

> **Update 2026-11-30 ([ui-revisions](../ui-revisions/ui.md)):** DESCRIPTION is no longer an item CSV or print column (an old file with it still imports; the column is ignored). The "Ekspor" column picker is gone: reports use the visible table columns, and the CSV always keeps the required import columns.

## Screen flow

```mermaid
flowchart LR
  L[FG / RM item list] -->|Lainnya: Import| U[Import page: 1 Unggah]
  U -->|Unduh Template| U
  U -->|Pilih File| P[2 Pratinjau with Kode Supplier]
  P -->|Jalankan Import| J[3 Jalankan: progress]
  J -->|Kembali ke Daftar| L
  L -->|Ekspor: Pilih Kolom| K[Column picker with purchase columns]
  K --> L
  L -->|Ekspor: CSV| C[CSV file]
  L -->|Ekspor: Cetak| PR[Print window: Ya / Tidak]
  L -->|Tambah / Ubah row| F[FG Builder step Pembelian / RM side panel: one Utama]
```

Entry: unchanged. "Finish Goods" opens the FG item list with `item:fg:read`; "Raw Material" opens the RM item list with `item:rm:read` (parent BR13, BR14). The import page opens with the read key; "Jalankan Import" needs the write key.

## Screen design decisions (frontend-design, 2026-11-29)

These decisions follow `docs/DESIGN.md` → Screen Patterns, the slice 1 decisions ([../ui.md](../ui.md#screen-design-decisions-frontend-design-2026-11-28)), and the S2 decisions ([../purchase/ui.md](../purchase/ui.md#screen-design-decisions-frontend-design-2026-11-29)). They come before the Elements tables (L326).

| Screen | Decision | Rules |
|---|---|---|
| Import page, step Unggah | Under "Unduh Template", one helper text (user D4): "SUPPLIER berisi kode supplier utama. Kosongkan semua kolom supplier agar supplier item tidak berubah. Pakai titik untuk desimal, tanpa pemisah ribuan." The template holds the new headers (README BR1) | DS-W02, M05 |
| Import page, step Pratinjau | The preview table gets the column "Kode Supplier" after SKU (user D1, D2): the `SUPPLIER` cell of the row, or "—" when blank. Row errors of README BR3–BR8 show in the error column, as today | DS-G02, G03, W01 |
| Column picker ("Ekspor" → "Pilih Kolom") | The picker lists the new columns in the CSV order (README BR11). Labels (user D2): "Rencanakan Pembelian" (FG), "Kode Supplier", "Nama Supplier", "Harga", "Mata Uang", "MOQ", "Lead Time". Default: every column on | DS-W01, B04 |
| Print | The item print shows a boolean cell as "Ya" or "Tidak" for "Others" and "Rencanakan Pembelian" (user D3). The CSV keeps `TRUE` and `FALSE`, so it imports again | DS-W02 |
| Supplier section (FG Builder and RM side panel) | The first card added is "Utama". The "Utama" toggle of the "Utama" card is on and disabled, with the Tooltip "Supplier utama wajib ada. Aktifkan Utama di supplier lain untuk memindahkannya." Turning "Utama" on for another card moves it. "Hapus Supplier" on the "Utama" card moves "Utama" to the first remaining card (README BR9, user Q6c) | DS-O02, N04 |
| Messages | New row errors, in the server wording: "PRICE wajib diisi", "Gunakan titik untuk desimal, tanpa pemisah ribuan", 'Supplier code "<code>" tidak ditemukan', "Supplier sudah dihapus, restore dulu via halaman Supplier", "Maksimal 5 supplier per item", "Tidak memiliki akses supplier fragrance", "Rencanakan Pembelian harus Ya untuk menyimpan supplier", "Rencanakan Pembelian tidak bisa dimatikan selama produk punya supplier", "Kolom pembelian butuh SUPPLIER". Form field error: "Pilih satu supplier utama" | DS-M01, W03 |
| Wording | One term per meaning: "Kode Supplier" (the code), "Nama Supplier" / "Supplier" (the name, as the list column), "Utama", "Harga", "Mata Uang", "MOQ", "Lead Time", "Rencanakan Pembelian" | DS-W01 |

## Elements

### Import page `/item/fg/import` and `/item/rm/import` (delta)

```wireframe
Import Produk
1 Unggah | 2 Pratinjau | 3 Jalankan
Unduh Template @outline
  SUPPLIER berisi kode supplier utama. Kosongkan semua kolom supplier agar supplier item tidak berubah. Pakai titik untuk desimal, tanpa pemisah ribuan.
Pilih File @outline
---
Baris | SKU | Kode Supplier | Hasil | Error
2 | BTL-30 | CBB-01 | update | —
3 | BTL-50 | KJ-01 | baru | —
4 | FO-AAA | AP-01 | error | Tidak memiliki akses supplier fragrance
5 | LBL-01 | — | update | —
Mode Import [Perbarui ▾] | Jalankan Import @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Download template | the import columns of the type, with the purchase columns | client file | read | AC1, AC2 |
| Helper text | – | – | read | – |
| Upload | – | `POST /api/app/item/{fg,rm}/import/preview` | read | AC1–AC15 |
| Preview column "Kode Supplier" | `supplier_code` of each preview row | the preview response (`POST` or `GET .../preview/:import_id`) | read | AC3, AC6, AC14 |
| Preview error column | `errors[]` of each row | the preview response | read | AC6, AC8, AC10–AC12, AC14 |
| Jalankan Import | – | `POST /api/app/item/{fg,rm}/import/execute` | write | AC3–AC5, AC9, AC11, AC25, AC26 |
| Progress | processed, created, updated, restored, failed, row errors | `GET /api/app/item/{fg,rm}/import/status/:import_id` | read | AC15 |

### FG item list `/item/fg` and RM item list `/item/rm`, menu "Ekspor" (delta)

```wireframe
Ekspor ▾
  Baris Terpilih: CSV | Cetak
  Semua Hasil Filter: CSV | Cetak
  Pilih Kolom →
    [x] SKU (locked) [x] Nama [x] Kategori [x] Satuan [x] Status [x] Ukuran (FG) [x] Gender (FG) / [x] Stok Minimum (RM)
    [x] Others [x] Deskripsi [x] Rencanakan Pembelian (FG)
    [x] Kode Supplier [x] Nama Supplier [x] Harga [x] Mata Uang [x] MOQ [x] Lead Time
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Column picker | the report column keys of the type, with the purchase keys | – (client state) | read | AC22 |
| CSV (selected or all) | the chosen columns; supplier cells from the preferred row the actor can read | `POST /api/app/item/{fg,rm}/report/csv` | read | AC19–AC21, AC23, AC24 |
| Cetak (selected or all) | the chosen columns; booleans as "Ya" / "Tidak" | `POST /api/app/item/{fg,rm}/report/print` | read | AC22 |

### Supplier section, FG Builder step Pembelian and RM side panel (delta)

```wireframe
Supplier (2/5)  —  Harga, mata uang, MOQ, lead time, dan supplier utama. | Tambah Supplier @outline
[ card PT Kaca Jaya | Utama (on, disabled; tooltip) | Hapus Supplier ]
[ card CV Botol Baru | Utama (off) | Hapus Supplier ]
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Utama toggle | `is_preferred` | on: moves "Utama" to this card; off: disabled on the "Utama" card | the item write key | AC16, AC17 |
| Tambah Supplier | count of rows | the first card added is "Utama" | the item write key | AC17 |
| Hapus Supplier | – | removes the card; on the "Utama" card, the first remaining card becomes "Utama" | the item write key | AC17 |
| Save | – | `POST`/`PUT /api/app/item/{fg,rm}[/:id]` with `suppliers` (exactly one `is_preferred` when rows exist) | the item write key | AC16, AC27 |

## Permission matrix

Columns: A = editor with `item:<type>:read` and `:write`, `supplier:read`, and `supplier:fragrance:read`; B = A without `supplier:fragrance:read`; C = A without `supplier:read`; D = viewer with `item:<type>:read` only; E = no item key.

| Action (permission) | A | B | C | D | E |
|---|---|---|---|---|---|
| Download template, upload, see the preview (`item:<type>:read`) | allow | allow | allow | allow | deny |
| Run an import with general supplier codes (`item:<type>:write`) | allow | allow | allow | deny | deny |
| Run an import row with a fragrance code, or with `SUPPLIER` for an item with a fragrance row (+ `supplier:fragrance:read`) | allow | deny (row error) | allow | deny | deny |
| Export or print with the purchase columns (`item:<type>:read`) | allow | allow | allow | allow | deny |
| See a general preferred supplier in the export (+ `supplier:read`) | allow | allow | deny (blank cells) | deny (blank cells) | deny |
| See a fragrance preferred supplier in the export (+ `supplier:fragrance:read`) | allow | deny (blank cells) | allow | deny (blank cells) | deny |
| Move "Utama" in the form (`item:<type>:write`) | allow | allow when the item has no fragrance row | allow | deny | deny |

## List loading mode

Unchanged: both lists stay paged with the list window of ADR 0013 (parent [../ui.md](../ui.md#list-loading-mode-user-decision-fd04)).
