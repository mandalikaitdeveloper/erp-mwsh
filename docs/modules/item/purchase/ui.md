# Item purchase data — UI

Delta on the item screens of slice 1 ([../ui.md](../ui.md)). S2 adds the supplier rows and the FG setting "Rencanakan Pembelian" to the FG item list, the FG Builder, the RM item list, and the RM side panel form. Every other element of slice 1 stays. Import, export, and print stay unchanged until S2B (README BR16). Status of every row: planned ([plan](../../../plans/2026-11-29-item-purchase-data.md)).

## Screen flow

```mermaid
flowchart LR
  L1[FG item list] -->|Tambah / Ubah row| FB[FG Builder: Identitas, Detail, Pembelian, Tinjau]
  FB -->|turn the setting off with rows| CF[Confirm: Matikan Rencanakan Pembelian]
  CF -->|Matikan| FB
  L1 -->|select rows, Rencanakan Pembelian| ME[Mass-edit side panel]
  L1 -->|filter Supplier / Rencanakan Pembelian| L1
  L2[RM item list] -->|Tambah / Ubah row| RM[RM side panel form with supplier section]
  L2 -->|filter Supplier| L2
  FB -->|Supplier: Buat baru| FB
  RM -->|Supplier: Buat baru| RM
```

Entry: unchanged. "Finish Goods" opens the FG item list with `item:fg:read`; "Raw Material" opens the RM item list with `item:rm:read` (parent BR13, BR14).

## Screen design decisions (frontend-design, 2026-11-29)

These decisions follow `docs/DESIGN.md` → Screen Patterns and the slice 1 decisions in [../ui.md](../ui.md#screen-design-decisions-frontend-design-2026-11-28). They come before the Elements tables (L326).

| Screen | Decision | Rules |
|---|---|---|
| FG Builder | A new step "Pembelian" between Detail and Tinjau (user, 2026-11-29). Stepper: Identitas, Detail, Pembelian, Tinjau. The step holds the checkbox "Rencanakan Pembelian" with the helper text "Produk ini dibeli dari supplier dan masuk perencanaan Rekomendasi RM." The supplier section shows only while the checkbox is on | DS-F05, O01 |
| FG Builder | Turning the checkbox off while the form holds supplier rows opens a ConfirmDialog: "Matikan Rencanakan Pembelian? <n> supplier dihapus dari produk ini saat disimpan." with "Matikan" (destructive) and "Batal" (user, 2026-11-29). "Matikan" clears the rows in the form; "Simpan" sends the setting off and an empty row list in one edit (README BR6, AC11). "Batal" keeps the checkbox on | DS-O06, M03 |
| FG Builder | Tinjau has a section "Pembelian" with the setting and one line per supplier row, and "Ubah" back to step Pembelian | DS-F05 |
| RM form | The RM side panel gets a section "Supplier" under the item fields. The type fixes it: no setting on RM items (README BR1) | DS-F04 |
| Supplier section (both) | One card per supplier row, stacked (user, 2026-11-29): the table of the old RM dialog does not fit a side panel. Card: Supplier (picker), "Utama" toggle, "Hapus Supplier" icon button with a Tooltip; Harga and Mata Uang; MOQ and Lead Time (hari) in a 2-column grid. Heading "Supplier (<n>/5)", helper "Harga, mata uang, MOQ, lead time, dan supplier utama.", action "Tambah Supplier" (outline), disabled at 5 rows with the reason "Maksimal 5 supplier per item." | DS-F04, O02, O03, B01 |
| Supplier section (both) | Supplier picker: a searchable combobox of the suppliers the actor can read (general with `supplier:read`, fragrance with `supplier:fragrance:read`), as the old RM picker. The last option "Buat supplier baru" opens inline fields under the picker: Nama, Negara, Sumber (Lokal, Impor), Mata Uang (README BR7). A supplier already on another card of the form is not offered again (README BR4) | DS-O02; `inventory/rm/components/supplier-picker.tsx` |
| Supplier section (both) | Mata Uang defaults to the currency of the chosen supplier; the editor may change it. A price in a currency other than IDR shows "≈ Rp <amount>" under the field from the exchange rate lookup, as the old RM form (`rm-supplier-table.tsx:141,207`). Without a rate, no hint shows | DS-W02 |
| Supplier section (both) | "Utama" marks one row only: turning it on for one card turns it off on the others (README BR4) | DS-O02 |
| Supplier section (both) | An item with a fragrance supplier row and an actor without `supplier:fragrance:read` (`can_edit_suppliers` = false): the supplier section is read-only, shows only the readable rows, and shows the Alert "Anda tidak punya akses ke semua supplier item ini, jadi supplier tidak bisa diubah." Every other field of the form stays editable. The save omits `suppliers`, so the stored rows stay (README BR8, [api.md](api.md) → PUT) | DS-M02, G06 |
| Lists | FG and RM item lists get the column "Supplier" (hideable): the name of the "Utama" supplier and the count, for example "PT Kaca Jaya (2)", or "2 supplier" without a "Utama" row, or "—". A hover card lists every readable row with price, currency, MOQ, and lead time. Source: old RM list column (`inventory/rm/components/table/columns.tsx:107-128`) | DS-G02, G03 |
| Lists | Filter "Supplier" (searchable select of readable suppliers) on both lists; the search placeholder becomes "Cari SKU, nama, satuan, kategori, atau supplier" (README BR12) | DS-B02 |
| FG list | Column "Rencanakan Pembelian" ("Ya" / "Tidak", hideable) and filter "Rencanakan Pembelian" ("Semua", "Ya", "Tidak") (README BR11) | DS-G02, B02 |
| FG list | Selection action "Rencanakan Pembelian" beside "Ubah Others" opens the mass-edit side panel of slice 1: select "Rencanakan Pembelian" with "Pertahankan Nilai", "Ya", "Tidak". A refused batch shows the Alert "Rencanakan Pembelian tidak bisa dimatikan. Produk ini masih punya supplier: <SKU, …>. Hapus suppliernya dulu." and keeps the panel open (README BR10) | DS-F04, B02, M02 |
| Messages | Field errors use the server messages through the shared error mapper (DS-W03): "Maksimal 5 supplier per item", "Hanya satu supplier yang boleh preferred", "Supplier sudah dipilih di baris lain", "Supplier sudah dihapus, restore dulu via halaman Supplier". Save toast: "Produk GOR-30 disimpan" (no "berhasil") | DS-M01, W03 |
| Wording | One term per meaning: "Supplier", "Utama" (the preferred row), "MOQ", "Lead Time" with the unit "hari", "Rencanakan Pembelian" | DS-W01, W02 |

## Elements

### FG Builder, step Pembelian (side panel on `/item/fg`)

```wireframe
Stepper: 1 Identitas | 2 Detail | 3 Pembelian | 4 Tinjau
[x] Rencanakan Pembelian
    Produk ini dibeli dari supplier dan masuk perencanaan Rekomendasi RM.
Supplier (1/5)  —  Harga, mata uang, MOQ, lead time, dan supplier utama. | Tambah Supplier @outline
[ card: Supplier [PT Kaca Jaya ▾] | Utama (on) | Hapus Supplier ]
[       Harga [85.000] | Mata Uang [IDR ▾] ]
[       MOQ [1.000] | Lead Time [14] hari ]
Footer: Batal | Kembali | Tinjau
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Checkbox "Rencanakan Pembelian" | `plan_purchase` | – (sent on save) | `item:fg:write` | AC1, AC5 |
| Confirm "Matikan Rencanakan Pembelian?" | count of rows in the form | clears the rows in the form | `item:fg:write` | AC10, AC11 |
| Supplier section | `suppliers[]` of the item | – (sent on save) | `item:fg:write` | AC5 |
| Save (Tinjau → Tambah / Simpan) | – | `POST /api/app/item/fg` or `PUT /api/app/item/fg/:id` with `plan_purchase` and `suppliers` | `item:fg:write` | AC4, AC5, AC10, AC11, AC24 |

### RM side panel form, section Supplier

```wireframe
Ubah Bahan Baku BTL-30
SKU | Nama | Kategori | Satuan | Status | Deskripsi | Min Stock | Others
Supplier (2/5)  —  Harga, mata uang, MOQ, lead time, dan supplier utama. | Tambah Supplier @outline
[ card PT Kaca Jaya, Utama ]
[ card Aroma Prima ]
Batal @muted | Simpan @success
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Supplier section | `suppliers[]` of the item | – (sent on save) | `item:rm:write` | AC3 |
| Save | – | `POST /api/app/item/rm` or `PUT /api/app/item/rm/:id` with `suppliers` | `item:rm:write` | AC3, AC6–AC9, AC12, AC13, AC15, AC16 |
| Read-only Alert | readable rows; `can_edit_suppliers` = false | – | `item:rm:read` | AC14, AC15 |

### Supplier card (both forms)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Supplier picker | readable suppliers: `slug`, `name`, `currency`, `country` | lookup → the readable supplier list of the supplier module (the old RM picker source) | `supplier:read` / `supplier:fragrance:read` | AC3, AC14, AC16 |
| "Buat supplier baru" fields | Nama, Negara, Sumber, Mata Uang | sent as the inline `supplier` object on save | the item write key | AC12 |
| Harga, Mata Uang | `unit_price`, `currency` | – | the item write key | AC3, AC9 |
| "≈ Rp" hint | converted price | exchange rate lookup (global lookup, `master/exchange-rate`) | – | – |
| MOQ, Lead Time | `min_buy`, `lead_time` | – | the item write key | AC3, AC9 |
| Utama toggle | `is_preferred` | – | the item write key | AC3, AC7 |
| Hapus Supplier | – | removes the card from the form | the item write key | AC11 |
| Tambah Supplier | count of rows | adds an empty card; disabled at 5 | the item write key | AC6 |

### FG item list `/item/fg` and RM item list `/item/rm` (delta)

```wireframe
Cari SKU, nama, satuan, kategori, atau supplier | Kategori | Status | Satuan | Others | Supplier | Rencanakan Pembelian (FG) | Ukuran (FG) | Gender (FG) | Atur Ulang
Produk (374) · 3 terpilih [x] · Ubah Status · Ubah Others · Rencanakan Pembelian (FG) | Muat Ulang Daftar | Kolom | Ekspor ▾ | Lainnya ▾
[ ] SKU | Nama | Kategori | Satuan | Ukuran / Min Stock | Gender (FG) | Others | Supplier | Rencanakan Pembelian (FG) | Status | Diperbarui | ⋯
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Column "Supplier" + hover card | readable `suppliers[]`: the "Utama" `supplier_name` and the row count, derived on the client; hover: every readable row | `GET /api/app/item/{fg,rm}` | read + supplier read keys | AC22, AC23 |
| Filter "Supplier" | readable suppliers | `GET /api/app/item/{fg,rm}?supplier_slug=` | read | AC22 |
| Search (supplier name) | – | `GET /api/app/item/{fg,rm}?search=` | read | AC22, AC23 |
| Column "Rencanakan Pembelian" (FG) | `plan_purchase` | – | `item:fg:read` | AC21 |
| Filter "Rencanakan Pembelian" (FG) | – | `GET /api/app/item/fg?plan_purchase=` | `item:fg:read` | AC21 |
| Selection action "Rencanakan Pembelian" (FG) | selected count | mass-edit side panel → `PATCH /api/app/item/fg/plan-purchase` | `item:fg:write` | AC18, AC19, AC20 |

## Permission matrix

| Action (permission) | FG editor (`item:fg:*` + `supplier:read`) | FG editor without `supplier:fragrance:read`, item with a fragrance row | RM editor (`item:rm:*` + `supplier:read`) | FG viewer (`item:fg:read`) | No item key |
|---|---|---|---|---|---|
| See FG setting column and filter (`item:fg:read`) | allow | allow | deny | allow | deny |
| See general supplier rows (`item:*:read` + `supplier:read`) | allow | allow | allow (RM) | deny without `supplier:read` | deny |
| See fragrance supplier rows (+ `supplier:fragrance:read`) | deny without the key | deny | deny without the key | deny | deny |
| Change the FG setting, one item or bulk (`item:fg:write`) | allow | allow | deny | deny | deny |
| Change FG supplier rows (`item:fg:write`) | allow | deny (403) | deny | deny | deny |
| Change RM supplier rows (`item:rm:write`) | deny | deny | allow | deny | deny |
| Create a supplier inline (item write key) | allow | allow (non-fragrance) | allow | deny | deny |
| Change the other item fields of an item with a fragrance row (item write key) | allow | allow (the save omits `suppliers`) | allow (RM) | deny | deny |

## List loading mode

Unchanged: both lists stay paged with the list window of ADR 0013 (parent [../ui.md](../ui.md#list-loading-mode-user-decision-fd04)).
