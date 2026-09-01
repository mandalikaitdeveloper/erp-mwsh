# Evidence Matrix — Laporan Progres ERP per 1 September 2026

**Penyusun:** Mikael — Fullstack Developer; Ragel — QA & Security

## Ruang lingkup dan legenda bukti

- **Cutoff repository:** 1 September 2026 pada branch `feature/po-fragrance-split`, dengan commit terakhir (HEAD) `fcfe746` tanggal 31 Agustus 2026 (`fix: Update Turbo Repo`). Riwayat yang diperiksa adalah seluruh commit yang dapat dijangkau dari HEAD tersebut, diurutkan dari commit terlama; riwayat repository yang tersedia dimulai 11 Juli 2026.
- **Kondisi gabungan saat cutoff:** baseline yang telah di-commit sampai `fcfe746` ditambah perubahan lokal yang belum di-commit sebagaimana direkam dalam `docs/reports/erp-progress-2026-09-01/working-tree-manifest.txt`. Kondisi lokal bersifat sementara dan dapat berubah setelah waktu pengambilan snapshot.
- **Makna bukti route:** referensi berkas route dan URL halaman frontend membuktikan antarmuka telah diimplementasikan dalam source repository. URL frontend tidak menyatakan base URL backend/API. Referensi ini **bukan** bukti deployment, QA Testing formal, Security Review formal, atau UAT.
- **Batas audit working tree:** manifest mempertahankan path, status Git, dan ringkasan perubahan tracked agar dapat diaudit. Manifest tidak menyimpan isi perubahan; isi file uncommitted tidak dapat direkonstruksi secara tepat tanpa patch dan arsip untracked, yang tidak dibuat untuk tugas ini.
- **Makna skor:** skor menilai kesiapan milestone bisnis untuk operasional, bukan jumlah commit atau berkas. Modul roadmap menggunakan `N/A — Terencana` dan secara eksplisit memiliki **0% implementasi**; persetujuan ruang lingkup bukan awal implementasi.
- Pengujian repository hanya merupakan validasi pengembangan internal. **QA Testing formal, Security Review formal, dan UAT belum dilakukan** serta tetap menjadi pekerjaan mendatang. Tidak ada area yang dinyatakan 100%.

## Matriks milestone

| Area | Milestone bisnis yang terbukti | Bukti utama | Status laporan | Skor kesiapan | Dasar skor |
|---|---|---|---|---:|---|
| Fondasi & Administrasi | Autentikasi dan sesi, administrasi pengguna, divisi, posisi, RBAC, log aktivitas, kontrak data bersama, dan tata kelola monorepo tersedia dalam source | Pemindahan modul operasional ke monorepo: `e37868b`; kontrak auth/RBAC/activity-log bersama: `1f69bcf`; kontrak pengguna bersama: `2c0cfd5`; pengamanan autentikasi: `04d211b`, `08d6e77`; alur pengguna dan izin: `3e0f824`, `5480ca3`; validasi izin posisi: `1644a6c`; katalog dan penjagaan izin: `4a38b08`, `d8ecd0c`. Path durable: `apps/api/src/modules/auth/auth.route.ts`, `apps/api/src/modules/auth/auth.service.ts`, `apps/api/src/middleware/auth.ts`, `apps/api/src/modules/application/user/user.route.ts`, `apps/api/src/modules/application/rbac/division/division.route.ts`, `apps/api/src/modules/application/rbac/position/position.route.ts`, `apps/api/src/modules/application/activity-log/activity-log.route.ts`, `apps/api/src/lib/activity-logger.ts`, `apps/web/src/app/(application)/user/index.tsx`, dan `apps/web/src/app/(application)/activity-log/index.tsx` | Selesai secara implementasi; validasi formal mendatang | 90% | Alur administrasi inti tersedia dalam source; QA formal, security review formal, dan UAT belum dilakukan |
| Master Data | Barang jadi (FG), bahan baku (RM), satuan ukur, gudang, outlet, pemasok, dan kurs tersedia sebagai referensi transaksi | Kontrak master: `5520447`, `d9e0d28`, `9d32a4f`, `8dfbe51`; gudang/outlet: `a0b73a2`; pemilih master FG/RM: `c8b30c4`, `ff6b827`; kurs JPY: `b5088de`; berkas route kurs `apps/web/src/app/(application)/master/exchange-rate/index.tsx` dengan URL halaman frontend `/master/exchange-rate` | Selesai secara implementasi | 90% | Master inti dan integrasi data tersedia dalam source; validasi data operasional akhir belum dilakukan |
| Inventory | Pemantauan stok, ringkasan bulanan, impor stok, serta pengeluaran barang jadi dan bahan baku tersedia | Pemantauan stok: `be15155`; impor stok: `64c11fc`; histori/ringkasan bulanan: `8c3ef2d`, `765113c`; pengeluaran barang: `7911314`, `e939889`, `d14a590`; berkas route `apps/web/src/app/(application)/inventory/fg/stock/index.tsx`, `inventory/rm/stock/index.tsx`, `inventory/fg/stock/summary/index.tsx`, `inventory/rm/stock/summary/index.tsx`, `inventory/issuance/fg/index.tsx`, dan `inventory/issuance/rm/index.tsx` | Selesai secara implementasi | 88% | Alur stok inti tersedia dalam source; validasi operasional akhir belum dilakukan dan Rekomendasi Inventory Control belum diimplementasikan |
| Forecast | Forecast FG/RM, safety stock, pengaturan model, resep/BOM, pemantauan proses, dan perencanaan work order tersedia | Engine FG: `68e7726`, `9e03c22`; antarmuka FG: `0c0c8e5`; Forecast RM: `8384977`, `4107b8b`; pemantauan proses: `d5e69eb`, `fe102ae`; resep/BOM: `d870dbf`, `e0de376`; work-order planning: `4d09f57`; berkas route `apps/web/src/app/(application)/forecast/index.tsx`, `forecast/rm.tsx`, `forecast/settings.tsx`, dan `forecast/recipe.tsx` | Selesai secara implementasi | 88% | Fungsi inti terintegrasi dalam source; hasil belum divalidasi dengan data operasional melalui QA formal dan UAT |
| Purchasing | Baseline yang telah di-commit mencakup siklus PO, penerimaan/pembalikan, perbandingan pemasok, nilai/kurs transaksi, serta integrasi forecast dan stok; kondisi gabungan cutoff juga memuat pemisahan kategori yang belum final | **Baseline yang telah di-commit:** kontrak `ca62ed1`; siklus PO `08e7a76`, `54da7f2`, `3eb5b99`; penerimaan/pembalikan stok `0b12efc`, `cbb6ed3`, `b7f050d`; integrasi forecast `6f015fa`; perbandingan pemasok `7bd2d90`; nilai IDR `79443e8`; kontrol harga master `4507adb`. **Kondisi gabungan:** HEAD `fcfe746` + `working-tree-manifest.txt`; berkas route untuk URL halaman frontend `/purchase/po` dan kategori kandidat/draft tercantum pada manifest | Dalam Pengerjaan/Belum Final | 78% | Baseline yang telah di-commit membuktikan alur inti, tetapi kesiapan gabungan diturunkan secara konservatif karena perubahan kategori/RBAC masih lokal dan dapat berubah; pemisahan kategori tidak diberi skor terpisah |
| Produksi/Manufaktur | Ruang lingkup roadmap telah disetujui; belum ada milestone implementasi | `docs/superpowers/specs/2026-09-01-erp-progress-report-design.md` §2 dan §7 | Terencana; 0% implementasi | N/A — Terencana | Persetujuan ruang lingkup bukan bukti implementasi; implementasi utama belum dimulai |
| QC Manufaktur | Ruang lingkup roadmap telah disetujui; belum ada milestone implementasi | `docs/superpowers/specs/2026-09-01-erp-progress-report-design.md` §2 dan §7 | Terencana; 0% implementasi | N/A — Terencana | Persetujuan ruang lingkup bukan bukti implementasi; implementasi belum dimulai |
| QC Incoming | Ruang lingkup roadmap telah disetujui; belum ada milestone implementasi | `docs/superpowers/specs/2026-09-01-erp-progress-report-design.md` §2 dan §7 | Terencana; 0% implementasi | N/A — Terencana | Persetujuan ruang lingkup bukan bukti implementasi; implementasi belum dimulai |
| Rekomendasi Inventory Control | Ruang lingkup roadmap telah disetujui; belum ada milestone implementasi | `docs/superpowers/specs/2026-09-01-erp-progress-report-design.md` §2 dan §7 | Terencana; 0% implementasi | N/A — Terencana | Persetujuan ruang lingkup bukan bukti implementasi; aturan rekomendasi belum dibangun |

## Kronologi bukti

### Foundation — Juni hingga pertengahan Juli

- Juni adalah konteks awal proyek dalam periode laporan yang disetujui, tetapi repository ini tidak menyediakan commit Juni. Bukti Git pertama yang dapat diverifikasi bertanggal 11 Juli 2026: impor aplikasi (`ee4d978`), struktur monorepo (`e37868b`), workspace (`60b80fa`), dan kontrak bersama (`12a51fe`). Laporan tidak mengatribusikan milestone teknis tertentu ke Juni tanpa bukti Git.
- Pada 14–17 Juli, source diperkuat melalui penyelarasan struktur backend–frontend (`1d8f8a5`, `9cb7530`), penghapusan registrasi publik (`04d211b`), penyempurnaan status pengguna (`3e0f824`, `5480ca3`), katalog izin bersama (`4a38b08`), penjagaan route frontend (`d8ecd0c`), serta master gudang/outlet (`a0b73a2`). Divisi dan posisi dibuktikan oleh route durable `apps/api/src/modules/application/rbac/division/division.route.ts` dan `apps/api/src/modules/application/rbac/position/position.route.ts`, dengan validasi izin posisi diperkuat pada `1644a6c`. Autentikasi/sesi dan log aktivitas dibuktikan oleh `apps/api/src/modules/auth/auth.route.ts`, `apps/api/src/modules/auth/auth.service.ts`, `apps/api/src/middleware/auth.ts`, `apps/api/src/modules/application/activity-log/activity-log.route.ts`, dan `apps/api/src/lib/activity-logger.ts`; penanganan sesi refresh diperbaiki pada `08d6e77`.

### Inventory — pertengahan hingga akhir Juli

- Pemantauan stok FG/RM dibuktikan oleh `be15155`; impor stok oleh `64c11fc`; histori dan ringkasan bulanan oleh `8c3ef2d` dan `765113c`.
- Pengeluaran barang FG/RM berkembang dari model dan kontrak (`7911314`, `5b6d340`) menjadi pencatatan/rekap (`e939889`) dan impor asinkron (`4c88cdc`, `d14a590`). Rekomendasi Inventory Control tidak termasuk implementasi tersebut.

### Forecast — akhir Juli hingga pertengahan Agustus

- Forecast FG dibuktikan oleh engine lima model (`68e7726`), proses run (`9e03c22`), serta antarmuka run/finalize/reset (`0c0c8e5`).
- Forecast RM dibuktikan oleh service dan antrean proses (`8384977`) serta antarmuka (`4107b8b`); resep/BOM oleh `d870dbf` dan `e0de376`; perencanaan work order oleh `4d09f57`. Bukti ini tidak menggantikan validasi hasil dengan data operasional atau UAT.

### Purchasing — pertengahan hingga akhir Agustus

- Baseline yang telah di-commit dimulai dari kontrak (`ca62ed1`), siklus draft/publish/amend/cancel (`08e7a76`, `54da7f2`, `3eb5b99`), penerimaan dan pembalikan stok (`0b12efc`, `cbb6ed3`), lalu integrasi forecast (`6f015fa`).
- Kandidat kebutuhan dan perbandingan pemasok dibuktikan oleh `285de1b` dan `7bd2d90`; konversi nilai IDR oleh `79443e8`; kontrol sinkronisasi harga master oleh `4507adb`. Ketiganya adalah bukti source, bukan penerimaan operasional formal.

### Active Category Split — 31 Agustus hingga 1 September

- Baseline yang telah di-commit pada 31 Agustus menambahkan pembatasan draft Fragrance (`2859302`), alur kerja draft Fragrance (`48c90c2`), serta koreksi Open PO (`8e3ec76`) dan kebutuhan forecast (`5692f7b`), dengan HEAD cutoff `fcfe746`.
- Perubahan lokal setelah HEAD memisahkan draft dan kandidat Fragrance, Import, dan Local serta mengubah RBAC, service, UI, migration, dan pengujian. Pemisahan kategori ini **tidak diberi skor tersendiri**, berstatus **Dalam Pengerjaan/Belum Final**, dan tidak dianggap telah melalui deployment atau UAT.
- Produksi/Manufaktur, QC Manufaktur, QC Incoming, dan Rekomendasi Inventory Control tetap `N/A — Terencana` dengan 0% implementasi sesuai scope pada design spec §2 dan §7. QA Testing formal, Security Review formal, dan UAT tetap merupakan tahap mendatang.

## Manifest working tree yang dipertahankan

Artefak audit `docs/reports/erp-progress-2026-09-01/working-tree-manifest.txt` diambil pada **2026-09-01T11:00:40+0700 WIB** dari branch `feature/po-fragrance-split` terhadap full HEAD `fcfe7464d2a3dc07a82c3ea1fbfc732876f198cc`. Artefak tersebut mempertahankan perintah capture, listing lengkap `git status --porcelain=v1 --untracked-files=all`, keluaran `git diff --stat`, dan strategi checksum SHA-256.

Raw listing tetap memuat spec, plan, evidence, manifest, dan artefak laporan lain yang dibuat untuk menyiapkan laporan setelah cutoff bisnis. Berkas persiapan laporan tersebut dipertahankan untuk kelengkapan audit, tetapi **dikeluarkan dari hitungan progres bisnis**. Design/plan category RBAC hanya menjadi bukti rancangan perubahan aktif dan tidak dihitung sebagai kapabilitas yang sudah diimplementasikan.

Manifest adalah bukti audit **path dan status**, bukan salinan isi working tree. Perubahan tracked maupun untracked tidak dapat direkonstruksi secara tepat hanya dari manifest karena tidak ada patch binary-safe dan arsip untracked yang dipertahankan. Karena itu, laporan hanya menggunakan manifest untuk membuktikan cakupan perubahan lokal dan status Dalam Pengerjaan/Belum Final, bukan reproduksibilitas konten.
