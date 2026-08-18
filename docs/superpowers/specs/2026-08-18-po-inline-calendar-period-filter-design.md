# Purchase PO/Draft — Inline Calendar Period Filter (Design Spec)

- **Tanggal:** 2026-08-18
- **Branch:** `feature/po-open-multi-rm`
- **Scope:** Frontend only (`apps/web`). Backend, shared schema, RBAC, dan `use.po.ts` **tidak berubah**.
- **Amandemen:** design spec `2026-08-18-purchase-draft-page-design.md` (halaman `/purchase/draft`). Perubahan ini hanya menyentuh baris filter yang dipakai bareng kedua page.

## 1. Masalah

Dialog filter PO (`po-filter-dialog.tsx`) memilih periode dengan **dua dropdown terpisah** — Bulan PO dan Tahun PO. Dua kontrol berbeda untuk satu konsep (periode `po_month` + `po_year`), tertanam di dalam modal.

## 2. Tujuan

- Ganti dua dropdown bulan+tahun dengan **satu** kontrol berbasis Calendar shadcn, yang memilih bulan dan tahun sekaligus.
- Keluarkan kontrol periode dari modal; taruh **inline** di baris filter, di samping input pencarian.
- Berlaku untuk **kedua** halaman (`/purchase/po` dan `/purchase/draft`) tanpa duplikasi.
- Query dan state **tidak berubah**: tetap `po_month` + `po_year` di URL/search.

**Non-goal:** mengubah semantik filter (tetap satu bulan), menambah range multi-bulan, mengubah Status/Supplier filter.

## 3. Keputusan desain

| # | Keputusan | Alasan |
|---|-----------|--------|
| D1 | Calendar shadcn **selalu terlihat** inline (bukan popover trigger) | Pilihan user |
| D2 | **Klik label bulan** di header calendar menetapkan filter bulan+tahun saat itu | Pilihan user; chevron tetap murni navigasi |
| D3 | Satu komponen baru `PoPeriodFilter` ditaruh di `po-filters.tsx` | Baris filter dipakai bareng kedua page → satu komponen, dua halaman |
| D4 | Dropdown Bulan/Tahun dihapus dari `po-filter-dialog.tsx` | Tidak ada lagi dua jalur ke filter yang sama |
| D5 | `use.po.ts`, schema, backend nol perubahan | `setPoPeriod`/`po_month`/`po_year` sudah ada dan cukup |

## 4. Arsitektur

### 4.1 Komponen baru: `features/purchase/po/components/po-period-filter.tsx`

Tanggung jawab tunggal: menampilkan Calendar shadcn dan memetakan interaksinya ke
`table.setPoPeriod(month, year)`.

- `Calendar` dari `@/components/ui/calendar`, `month` **controlled** lewat state lokal `viewMonth`.
- `locale={id}` dari `date-fns/locale` → label bulan Indonesia ("Agu 2026").
- **Override `components.CaptionLabel`** → `<button type="button">` yang memanggil
  `table.setPoPeriod(viewMonth.getMonth() + 1, viewMonth.getFullYear())` saat diklik.
- Chevron (prev/next) hanya mengubah `viewMonth`; tidak menyentuh filter.
- Saat filter aktif (`table.poMonth` & `table.poYear` terisi): `useEffect` menyinkronkan
  `viewMonth` ke bulan itu, dan `selected` menunjuk tanggal 1 bulan itu (highligt samar).
- Footer: teks `Filter: Agu 2026` + tombol **Reset** → `table.setPoPeriod(null, null)`,
  hanya dirender saat filter aktif.
- Saat tidak aktif: `viewMonth` default ke `new Date()` (bulan berjalan).

Kalau `components.CaptionLabel` ternyata tidak bisa dijadikan tombol sesuai react-day-picker
v9 yang terpasang, fallback: extra props `onClick` via classNames `month_caption` tidak
didukung, jadi fallback-nya adalah mengganti `components` `MonthCaption`/`CaptionLabel` sesuai
API versi terpasang; hasil akhir tetap: mengklik label bulan menetapkan filter.

### 4.2 Layout `po-filters.tsx`

Di dalam `div` kiri (yang sekarang berisi search + `POFilterDialog`), sisipkan
`<PoPeriodFilter table={table} />` di antara search dan tombol Filter, dibungkus container
`rounded-md border border-border bg-card p-2`. Karena file ini dipakai kedua halaman (sudah
mode-aware), perubahan otomatis berlaku untuk PO dan Draft.

Urutan jadi: `[Search] [CalendarFilter] [Filter]`.

### 4.3 `po-filter-dialog.tsx`

- Hapus dua blok field **Bulan PO** dan **Tahun PO** (kini salah satu sudah `grid md:grid-cols-2`,
  Status/Supplier dibiarkan).
- Hapus import `MONTH_OPTIONS`, `YEAR_OPTIONS`, `period-label` yang tak terpakai lagi.
- `FilterDraft` dan `applyFilters` **tidak diubah bentuknya** — saat Apply di dialog, `poMonth`/
  `poYear` tidak di-set (undefined → null), sedangkan periode dikendalikan sepenuhnya oleh
  `PoPeriodFilter` lewat `setPoPeriod`. Tipe tetap satu untuk kedua mode.

### 4.4 Data flow

`PoPeriodFilter` → `table.setPoPeriod(month, year)` → `patch({ po_month, po_year })` →
URL search → `usePurchaseOrderTableState` → `queryParams` → `poQueries.list`. Reset → `setPoPeriod(null, null)`.
Tidak ada perubahan di `use.po.ts`.

## 5. Error handling

- `po_month` di luar 1–12 sudah ditolak `QueryPurchaseOrderSchema` (`z.coerce.number().int().min(1).max(12)`) — halaman tetap jalan, filter diabaikan.
- `viewMonth` dibangun dari `getMonth()+1`/`getFullYear()` — selalu valid, tidak ada `setMonth` di luar rentang.

## 6. Testing

| Test | Isi |
|------|-----|
| `po-period-filter.test.tsx` (baru) | Klik caption label memanggil `setPoPeriod` dengan bulan+tahun yang tampil; chevron ganti bulan tanpa memanggil `setPoPeriod`; Reset memanggil `setPoPeriod(null, null)`; saat `poMonth`/`poYear` terisi, calendar menampilkan bulan itu dan teks filter muncul |
| `po-filters.test.tsx` (update) | Test lama "Bulan PO month/year selects…" (pakai combobox `semua bulan`) dihapus; diganti: Calendar inline dirender, dan dialog **tidak** memuat combobox `semua bulan` / `semua tahun` |

Test lain (dialog status/supplier, label scope) tidak terpengaruh.

## 7. Risiko

| Risiko | Mitigasi |
|--------|----------|
| `components.CaptionLabel` clicable button tidak didukung versi react-day-picker terpasang (^9.14) | Verifikasi kecil di task implementasi; fallback API `MonthCaption` sesuai versi. Hasil akhir sama. |
| Baris filter jadi lebar (calendar ~280px) | Di `<md` baris stack vertikal; scope label pindah bawah — perilaku existing tetap. |
| Konflik dengan design spec draft sebelumnya | Tidak ada; file `po-filters.tsx`/`po-filter-dialog.tsx` sudah mode-aware dari workboard ini. |

## 8. SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | Ya | `PoPeriodFilter` props = `{ table: PurchaseOrderTableState }`; handler eksplisit. Tidak ada cast baru. |
| Return type `unknown` (F006) | Tidak | Tidak ada exported function baru selain komponen. |
| Mutation-hook naming (F002) | Tidak | Tidak ada `useMutation`. |
| Component ≤400 lines (F003, advisory) | Ya | `po-period-filter.tsx` ~100 baris; `po-filter-dialog.tsx` menyusut. |
| useMutation explicit generic (F004) | Tidak | — |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | Ya | Tidak ada schema baru; `po_month`/`po_year` tetap tipe number dari `QueryPurchaseOrderDTO`. |
| No cross-feature .service.ts import (FS1) | Ya | Tidak ada import layanan silang; `date-fns`/Calendar adalah UI lib. |
| Layer direction (FL1-FL3) | Ya | Komponen hanya memanggil hook state (`use.po.ts`) yang sudah ada; tidak mengimpor layer atas. |
| Leaf-prefix naming (FN1) | Ya | `po-period-filter.tsx` di folder `po/` (leaf-prefix, bukan `po.period.filter`). |