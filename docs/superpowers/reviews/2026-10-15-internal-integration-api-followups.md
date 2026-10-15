# Internal integration API — follow-ups

Hal yang sengaja tidak dikerjakan di branch ini. Masing-masing perlu keputusan/spec sendiri.

## UI
- **Tabel API key di layar sempit (375 px):** halaman tidak scroll horizontal, tetapi tabel scroll di dalam kartunya sehingga kolom **Aksi (Revoke)** baru terlihat setelah tabel digeser (`11-mobile-detail.png`). Layar ini praktis dipakai di desktop. Opsi: tampilan kartu per key di `< md`, atau menaruh aksi di kolom pertama. Keputusan user 2026-10-15: dicatat sebagai follow-up.

## Backend / operasional
- IP allowlist per client — ditunda sampai topologi proxy production jelas (spec D5).
- Postman collection belum memuat endpoint admin `/api/app/integration-clients`; `INTEGRATION_RATE_LIMIT_PER_MIN` belum di `apps/api/.env.example` (file itu memang tidak memuat semua env var).
- `search` katalog memakai `contains`: `%`/`_` dari pemanggil bertindak sebagai wildcard LIKE (bukan injeksi).
- Registry key: saat belum terbangun, request konkuren masing-masing membaca DB sekali (thundering herd terbatas).
- Test `forecast-growth.seed.test.ts` (2 test) gagal di `main` murni karena guard `SEED_TARGET_DB` — sudah ada sebelum branch ini.

## Cakupan produk (spec terpisah)
- Stok real-time, reservasi (reserve/commit/release), riwayat mutasi stok, koreksi stok, ringkasan stok, allowlist barang/gudang per client, dan harga jual — kebutuhan Ecommerce. Butuh keputusan model stok (ERP menyimpan stok sebagai snapshot bulanan) dan pemilik reservasi.
- Domain Sales (penerimaan transaksi POS/Ecommerce) dan integrasi HRIS.

## Ditemukan saat review, di luar scope branch ini
- `useChargeCategoryTableState` (`features/master/charge-category/use.charge-category.ts`) memakai pola yang sama dengan versi awal hook integrasi: effect mereset `page: 1` pada setiap mount, sehingga deep link halaman 2 dan tombol Back kehilangan posisi. Perbaikannya sama (`useDebouncedUrlInput` dari `@/shared/hooks`, seperti modul forecast). Tidak diubah di branch ini.
- Perilaku Redis mati belum diuji; spec §21 menyatakan fail-closed karena Redis dependensi keras aplikasi (limiter global).
- Skenario browser (29 poin) belum diulang setelah perbaikan FE terakhir (dialog pending, pencarian URL, reset dialog edit); logikanya dicakup test hook/komponen.
