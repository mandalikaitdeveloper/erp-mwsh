# Recap Kerja - 2026-08-15

Branch: `feature/po-open-multi-rm`

## Selesai Hari Ini

- Menambahkan flow RM candidates untuk Purchase Order, termasuk query/service/hook frontend dan kartu daftar kandidat.
- Menambahkan dialog compare supplier RM dengan aksi Add to PO.
- Menampilkan RM order candidates di halaman daftar PO.
- Mengisolasi fixture test PO dan memperkuat reset database untuk test purchase.
- Memperbaiki race/flaky fixture RM di test purchase.
- Menginvalidasi cache RM candidates saat aksi work order memengaruhi kandidat purchase.
- Menyembunyikan RM candidates setelah RM sudah masuk line PO aktif.
- Memperbaiki submit form PO agar `manual_qty` mengikuti `ordered_qty`.
- Memperbaiki exchange rate BI untuk support kurs JPY.
- Mengencangkan workflow PO open RM: mencegah RM masuk lebih dari satu PO aktif, permission delete PO dipisah, tombol hapus draft ditambahkan, dan filter PO dipindah ke dialog.

## Commit Terkait

- `3819387` `feat(purchase): tighten PO open RM workflow`
- `b5088de` `fix(exchange-rate): support BI JPY rates`
- `b8a4967` `fix(purchase): reconcile manual_qty from ordered_qty on PO form submit`
- `697fb3a` `fix(purchase): hide RM candidates once they have an active PO line`
- `80758ce` `fix(forecast): invalidate purchase RM candidates cache on work order actions`
- `4978161` `test(purchase): fix flaky RM fixture race and harden resetDatabase`
- `3520dac` `test(purchase): isolate PO fixtures and reuse frontend test data`
- `8a339f2` `feat(web): render RM order candidates on PO list`
- `7bd2d90` `feat(web): add RmSupplierCompareDialog with Add to PO action`
- `285de1b` `feat(purchase): add RM order candidate flow`
- `f727273` `feat(web): add RM order candidates card`
- `9228c8d` `feat(web): add RM candidates read hooks and add-to-PO action hook`
- `6c82a7f` `feat(web): add RM candidates query options`

## TODO Berikutnya

Focused on:

- Purchase Detail
- Exchange Rates

Catatan untuk lanjut kerja:

- Purchase Detail: cek UX tombol/aksi detail PO, state draft vs ordered, dan konsistensi data open/received/cancelled di detail.
- Exchange Rates: lanjut validasi endpoint BI, parsing JPY/non-JPY, fallback/error handling, dan test untuk kurs lokal.

### MUST FIXED

export const PurchaseQuantitySchema = z.coerce
.number()
.finite()
.min(0.01)
.max(1_000_000_000)
.refine(
(value) => Math.abs(value _ 100 - Math.round(value _ 100)) < 1e-8,
"Maksimal 2 angka desimal",
);

export const PurchaseExchangeRateSchema = z.coerce
.number()
.finite()
.min(0.000001)
.max(1_000_000)
.refine(
(value) =>
Math.abs(value _ 1_000_000 - Math.round(value _ 1_000_000)) < 1e-6,
"Maksimal 6 angka desimal",
);
