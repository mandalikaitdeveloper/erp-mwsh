# Sisa Pekerjaan ERP

Status per 2026-10-19. `main` ada di `005858f9` (merge PR #138).

Dokumen ini mencatat semua pekerjaan yang belum selesai sesudah merge PR #112, #128, #145, dan #138.
Sumber kebenaran tetap GitHub Issues. Kalau satu issue ditutup, perbarui dokumen ini pada PR yang sama.

## 1. Ringkasan

| Kelompok | Issue terbuka | Status |
|---|---|---|
| Milestone RBAC Org Structure | #110, #111, #113, #114, #133 | Fondasi (#109) sudah merged. Sisa: lanjutan dan perbaikan. |
| Milestone Inventory Stock Condition | #131, #135, #136, #140, #144 | Fitur sudah merged (#120–#122). #131 memblokir deploy production. |
| Milestone QC Incoming PO | #123, #124, #125, #126, #127 | Spec sudah disetujui. Plan review belum dimulai. Kode belum ada. |
| Milestone Integration API — Outlet Stock | – | Selesai. Milestone sudah ditutup. |
| Tanpa milestone | #132, #137, #139, #141, #142, #143 | Utang teknis dan test yang tidak stabil. |

Jumlah issue terbuka: 21.

## 2. Urutan kerja yang disarankan

Kerjakan dari atas ke bawah. Item dengan prioritas sama boleh berjalan paralel kalau file yang diubah tidak sama.

| Prioritas | Pekerjaan | Alasan |
|---|---|---|
| P0 | §3.1 Izin Manager dan Supervisor di DB dev | Izin Kepala dan Staff sudah dikembalikan. Izin Manager dan Supervisor belum diputuskan. |
| P0 | §3.2 Review dan merge PR perbaikan kartu permission | PR sudah dibuka. |
| P0 | #131 Data check sebelum deploy | Memblokir deploy production migration stock condition. |
| P0 | §5 Deploy production | Empat migration baru belum ada di production. |
| P0 | §3.3 Informasikan perubahan `qty` ke consumer Integration API | Arti `qty` berubah menjadi stok GOOD saja. |
| P1 | #133 Race pada Role yang dilindungi | Celah keamanan RBAC. |
| P1 | #144 (+ duplikat #142) Validasi desimal | Nilai yang valid ≥ 10 juta ditolak di Purchase dan stok RM. |
| P1 | #140 Filter ringkasan stok dan zona waktu periode | Data stok bisa salah bulan pada 00:00–07:00 WIB. |
| P2 | #113, #137, #139, #143 | Test lokal tidak hijau atau tidak stabil. Bukti gate jadi lemah. |
| P3 | QC Incoming PO (#123 → #124 → #125 + #126 → #127) | Fitur besar berikutnya. |
| P3 | #110, #111, #114 | Lanjutan RBAC. |
| P4 | #135, #136, #132, #141 | Risiko kecil yang sudah diterima, atau perbaikan UX. |

## 3. Pekerjaan di luar issue

### 3.1 Izin role di DB dev lokal (P0)

Pada 2026-10-17 pukul 13:16–13:18 WIB, struktur RBAC di DB dev `flamboyan` diubah lewat UI. Hasilnya:

- Divisi `purchase` dan posisi Manager dan Supervisor dibuat.
- Akun purchase dipindah ke jabatan baru `purchase-kepala-purchasing` dan `purchase-staff-purchasing`.
- Semua jabatan baru punya **0 izin**. Jabatan lama yang punya izin sudah tidak ada.

Status 2026-10-19: izin Kepala (6) dan Staff (10) sudah dikembalikan dengan SQL di DB dev. Backup sebelum perubahan ada di `~/Documents/Mandalika/db-backups/flamboyan-before-perm-restore-2026-10-19.dump`.

Ini hanya terjadi di DB dev lokal. Migration tidak menyebabkan masalah ini: sesudah migration pukul 13:04, izin masih identik.

Izin asli sebelum perubahan:

| Jabatan lama | Izin |
|---|---|
| `kepala-purchasing` | `purchase:po:fragrance:approve`, `purchase:po:fragrance:read`, `purchase:po:import:approve`, `purchase:po:import:read`, `purchase:po:local:approve`, `purchase:po:local:read` |
| `staff-purchasing` | `master:charge_category:read`, `purchase:po:fragrance:order`, `purchase:po:fragrance:read`, `purchase:po:fragrance:write`, `purchase:po:import:order`, `purchase:po:import:read`, `purchase:po:import:write`, `purchase:po:local:order`, `purchase:po:local:read`, `purchase:po:local:write` |

Langkah yang tersisa:

1. Tentukan izin untuk **Purchase · Manager** dan **Purchase · Supervisor**.
2. Buka **Struktur Organisasi**, buka jabatan itu, lalu klik **Atur hak akses**.
3. Minta akun Kepala dan Staff login ulang. Izin dibaca dari token, jadi izin baru aktif sesudah token baru dibuat.

Backup DB dev sebelum migration ada di `~/Documents/Mandalika/db-backups/flamboyan-before-merge-2026-10-17.dump`.

Catatan produk: memindah akun ke jabatan baru tidak membawa izin lama, dan UI tidak memberi peringatan. Masukkan perilaku ini ke scope #111 (salin izin dari jabatan lain).

### 3.2 Perbaikan kartu permission (P0)

Branch: `bugfix/rbac-permission-card-layout`. PR sudah dibuka ke `main`.

Masalah: di dialog **Hak Akses**, nama izin, catatan, dan key izin tampil berjajar ke samping. Key izin terpotong per huruf.
Penyebab: komponen `Label` shadcn memakai `flex items-center` sebagai default.
Perbaikan: `apps/web/src/features/rbac/role/components/permission-scope-panel.tsx` menumpuk isi kartu secara vertikal (`flex-col items-start gap-1`).

Bukti yang sudah ada:

- Screenshot sebelum dan sesudah di desktop 1280 px dan mobile 390 px: `docs/superpowers/reviews/assets/rbac-permission-card/`.
- `vitest run src/test/rbac`: 102 pass.
- `bun run check` di `apps/web`: 0 error.

Langkah: review PR, lalu merge dengan merge commit.

### 3.3 Perubahan `qty` pada Integration API outlet stock (P0)

Sejak commit `bf4f2554`, `GET /api/integration/v1/outlets/{code}/stock` hanya menghitung stok GOOD. Stok REJECT tidak dihitung.
OpenAPI, `docs/integration/README.md`, dan halaman docs di ERP sudah diperbarui.

Langkah:

1. Kirim informasi perubahan ini ke tim consumer sebelum deploy production.
2. Minta consumer membaca ulang bagian `qty` di `docs/integration/README.md`.

### 3.4 Lingkungan lokal

- **CI GitHub Actions gagal karena billing.** Job tidak berjalan sama sekali. Jangan memakai status CI sebagai bukti. Jalankan gate lokal: `bun run gate`, lalu `cd apps/api && bun run test`.
- **Port 3001.** Project `pendidikan-pintar` juga memakai `vite dev --port 3001`. Hentikan salah satu sebelum menjalankan web ERP.
- **`apps/api/.env`** tidak punya `APP_NAME` dan `BASE_URL` dari `.env.example`. Kondisi ini sudah ada sebelum merge. Dampaknya belum diperiksa.
- **Worktree Orca aktif:** `QC-Incoming`, `QC-Incoming-FE`, dan `feature-rbac-org-structure`. Ketiganya sudah sama dengan `main`. Tiga worktree `auto-recap-run-*` punya perubahan yang belum di-commit.
- **Branch remote yang sudah merged** belum dihapus: `bugfix/rbac-assign-escalation`, `feature/outlet-stock-integration`, `feature/rbac-org-structure`, dan banyak branch lama. Hapus kalau sudah tidak perlu.
- **DB lokal** `flamboyan`, `flamboyan_test`, `flamboyan_rbac_dev`, `flamboyan_rbac_test`, dan `flamboyan_stock_test` sudah punya keempat migration baru.

## 4. Detail per issue

Kolom **Alur** memakai aturan `docs/ai-development-flow.md`:

- **Fast path**: perubahan kecil tanpa escalation trigger. Cukup konteks kode dan test.
- **Alur penuh**: ada escalation trigger (Prisma migration, kontrak `@erp/shared`, RBAC/keamanan, integritas data, lintas modul, atau aturan bisnis yang belum jelas). Jalankan `start-feature`, spec, plan, dan review.

### 4.1 Milestone RBAC Org Structure

#### #133 — Re-check Role yang dilindungi di dalam lock (P1, alur penuh)

Masalah: `changeStatus()`, `resetPassword()`, dan `hardDelete()` di `apps/api/src/modules/application/user/user.service.ts` memeriksa target sebelum transaction. Jabatan target bisa berubah di antara pemeriksaan dan update.

Langkah:

1. Di dalam setiap transaction, ambil lock `RBAC_GRANT` dari `apps/api/src/lib/rbac/locks.ts`.
2. Kunci baris Account dengan `SELECT ... FOR UPDATE`.
3. Periksa ulang Role (dilindungi atau akun sendiri) dan status sekarang.
4. Tulis satu race test per fungsi: transaction paralel memberi Role sistem, lalu request yang menunggu mendapat 403.

Selesai jika: tiga race test lulus dan `backend-security-review` tidak punya temuan terbuka.

#### #113 — Test seed growth gagal tanpa `SEED_TARGET_DB` (P2, fast path)

Masalah: `apps/api/src/test/forecast/settings/forecast-growth.seed.test.ts` gagal 2 test di setiap full suite lokal. Guard seed meminta `SEED_TARGET_DB`.

Langkah:

1. Di test, isi `SEED_TARGET_DB` pada env child process dengan nama DB dari `DATABASE_URL`.
2. Jangan ubah guard di `apps/api/src/lib/seed-guard.ts`. Guard ini melindungi DB production dari seed.

Selesai jika: `bun run test` di `apps/api` lulus tanpa set `SEED_TARGET_DB` secara manual.

#### #114 — Tampilkan lagi Divisi tersembunyi (P3, alur penuh)

Masalah: Divisi yang disembunyikan tidak bisa ditampilkan lagi dari UI. Endpoint `PATCH /rbac/divisions/:id/visibility?action=show` sudah ada, tetapi UI tidak memanggilnya.

Langkah:

1. Tambah query `include_hidden` ke list Divisi, dengan gate `system:division:manage`.
2. Tambah daftar **Divisi tersembunyi** di halaman Struktur Organisasi dengan aksi **Tampilkan**.
3. Tulis test 401/403 untuk query baru.

#### #111 — UX permission: level akses, dependensi otomatis, salin, matriks (P3, alur penuh)

Masalah: editor izin punya sekitar 126 checkbox. Dependensi antar-izin tidak terlihat. Setiap jabatan mulai dari nol.

Langkah:

1. Jalankan brainstorming untuk scope: level akses per fitur, dependensi otomatis, salin dari jabatan lain, dan matriks akses.
2. Masukkan temuan §3.1: memindah akun ke jabatan baru menghapus izin tanpa peringatan.
3. Tulis spec dan plan, lalu implementasi sesuai plan.

#### #110 — Approval PO berbasis hierarki Jabatan (P3, alur penuh)

Aturan yang disetujui 2026-10-16. X boleh approve PO dari Y kalau semua syarat terpenuhi:

1. X punya `purchase:po:<category>:approve`.
2. X bukan pembuat atau pengaju PO.
3. Rank Posisi X lebih tinggi dari Y, dan X satu Divisi dengan Y atau Posisi X lintas divisi.

`is_system` tetap melewati pemeriksaan ini.

Langkah:

1. Tambah guard approval di `po.service.ts`. Petakan email aktor PO → Account → Jabatan.
2. Tambah daftar **Menunggu persetujuan Anda**.
3. Putuskan apakah approval kandidat Work Order memakai aturan yang sama.
4. Perbarui `docs/App/purchase/PRD.md` dan `business-flow.md`.

### 4.2 Milestone Inventory Stock Condition

#### #131 — Data check sebelum deploy migration stock condition (P0, operasional)

Masalah: migration `20261016043000_inventory_stock_condition` menambah `CHECK qty >= 0`. Kalau production punya stok negatif, migration gagal.

Langkah:

1. Minta pemilik stok memverifikasi komposisi saldo lama. Semua saldo lama menjadi GOOD. Catat siapa, tanggal, dan buktinya.
2. Jalankan query read-only di production. Kedua hasil harus 0:
   ```sql
   SELECT count(*) FROM rm_stocks WHERE qty < 0;
   SELECT count(*) FROM fg_stocks WHERE qty < 0;
   ```
3. Kalau ada baris negatif, buat rencana koreksi dan minta persetujuan sebelum deploy.

Selesai jika: dua checklist yang tersisa di #131 sudah dicentang dengan bukti.

#### #144 — Validasi desimal Purchase menolak nilai ≥ 10 juta (P1, alur penuh)

Duplikat: #142 menjelaskan masalah yang sama. Tutup #142 sebagai duplikat #144.

Masalah: `hasPrecision()` di `packages/shared/src/purchase/po/po.schema.ts` memakai perkalian float dengan toleransi `1e-8`. Sekitar 10% nilai valid di atas 10 juta ditolak dengan pesan "Maksimal 2 angka desimal".

Langkah:

1. Ganti pemeriksaan dengan perbandingan string atau integer, misalnya `Number(value.toFixed(scale)) === value`.
2. Terapkan ke semua pemakai: `PurchaseQuantitySchema`, `PurchaseExchangeRateSchema`, `PurchaseNonnegativeDecimalSchema`, `PurchasePositiveMoneySchema`, dan helper di `approval.schema.ts`.
3. Tulis test batas untuk nilai di atas 10.000.000, termasuk `8456892.37`, `163170507.45`, dan `564111902.18`.

#### #140 — Filter ringkasan stok, zona waktu periode, dan parsing response FE (P1, alur penuh)

Langkah:

1. Terapkan `period_month` dan `period_month_to` di service ringkasan stok, atau hapus dari query schema shared.
2. Pakai satu helper periode Asia/Jakarta untuk adjust, import, dan pilihan bulan di FE.
3. Parse response stok RM dan FG di FE dengan schema shared. Petakan kegagalan parse ke `ApiClientError` 502.

#### #135 — Nomor dokumen FG reject keluar dari lock posting (P4, alur penuh)

Risiko kecil yang diterima untuk rilis pertama (SEC-BE-04).

Langkah:

1. Buat tabel counter dengan pola `purchase_document_sequences` di migration terpisah.
2. Ambil nomor dengan `INSERT … ON CONFLICT … RETURNING`, di luar waktu lock stok.

#### #136 — Batasi churn lampiran FG reject dan hapus object S3 tombstone (P4, alur penuh)

Risiko kecil yang diterima untuk rilis pertama (SEC-BE-06).

Langkah:

1. Hitung tombstone dalam batas keras per dokumen (contoh: 90), atau beri rate limit pada route upload.
2. Buat job retensi S3 yang menghapus object milik lampiran tombstone.

### 4.3 Milestone QC Incoming PO

Semua issue QC memakai `orchestrated-pipeline`, dengan review Codex di spec, plan, kode per track, dan seluruh branch. Batasnya 5 ronde. Kerjakan di worktree `QC-Incoming` (`feature/qc-incoming-po`, sudah sama dengan `main`).

#### #123 — Gate review spec dan plan (P3)

Syarat awal sudah terpenuhi: PR stock condition (#145) sudah merged.

Langkah:

1. Konfirmasi apakah perbaikan spec r1–r2 mengubah aturan bisnis. Kalau ya, minta persetujuan ulang (S3).
2. Jalankan plan review sampai APPROVED (S5).
3. Minta persetujuan plan dan isi Execution Context (S6).

#### #124 — Model database dan kontrak shared QC (Q00–Q02)

Bergantung pada #123.

Langkah:

1. Q00: Verifikasi handoff stock condition dan baseline Purchase di `main` sekarang.
2. Q01: Buat model QC dan migration. Rekam bukti migration.
3. Q02: Buat DTO, enum, dan permission QC di `@erp/shared`. Catat SHA kontrak di plan.

#### #125 — API QC (Q03–Q12) dan #126 — Layar QC (Q13–Q16)

Keduanya mulai sesudah SHA kontrak #124 dicatat. Kedua track boleh berjalan paralel.

- BE: Q03–Q12, `backend-security-review`, lalu review code-be APPROVED.
- FE: Q13–Q16, bukti browser termasuk print multi-halaman, `frontend-security-review`, lalu review code-fe APPROVED.

#### #127 — Integrasi, UIT, cutover, gate, dan PR (Q17–Q18)

Bergantung pada #125 dan #126.

Langkah:

1. Q17: Tulis dokumen API dari kode, Postman, dan UIT QC-01 sampai QC-25.
2. Jalankan review seluruh branch sampai APPROVED.
3. Jalankan gate root: `bun run gate`, `check:security`, `check:parity`, dan `check:workflow`.
4. Q18: Rekonsiliasi end-to-end, dokumen cutover PO, dan gate akhir.
5. Buka PR ke `main`. Ulangi uji migration pada clone DB (lihat §5) sebelum merge.

### 4.4 Tanpa milestone

#### #142 — Duplikat #144

Tutup sebagai duplikat #144.

#### #143 — Batas qty adjust FG dan isolasi fixture test (P2, alur penuh karena mengubah `@erp/shared`)

Langkah:

1. Pakai schema qty FG yang punya batas (`FGStockQuantitySchema`, maksimal 1.000.000.000) untuk `RequestAdjustFGStockSchema.qty`.
2. Hapus baris stok RM yang dibuat `apps/api/src/test/forecast/rm/rm-issuance-order.test.ts`, atau beri prefix unik pada fixture.

#### #139 — `purchase-index-plans` tidak bisa mengevaluasi list PO (P2, fast path)

Masalah: test mengevaluasi teks fungsi `list` dengan `new Function(...)`. Fungsi itu memanggil `buildPurchaseOrderListWhere`, yang tidak ada di scope evaluasi.

Langkah:

1. Ekspor builder list PO, lalu uji langsung.
2. Atau masukkan `buildPurchaseOrderListWhere` dan dependensinya ke scope evaluasi.

#### #137 — Test settings group forecast tidak stabil (P2, fast path)

Langkah:

1. Cari group berdasarkan id atau prefix test, bukan `items[0]`.
2. Atau tambah tie-breaker yang deterministik pada urutan list.

#### #132 — Dua index raw SQL tampil sebagai drift Prisma (P4)

Index: `supplier_materials_one_preferred_per_rm` dan `units_name_trgm_idx`.

Langkah:

1. Putuskan per index: tetap raw SQL, atau tulis di Prisma kalau didukung.
2. Kalau tetap raw SQL, dokumentasikan di `apps/api/docs/DATABASE.md`.

Alur: fast path kalau hanya dokumentasi. Alur penuh kalau `schema.prisma` berubah.

#### #141 — Status pending saat navigasi route dengan loader (P4, alur penuh)

Langkah:

1. Tambah pending component route atau indikator navigasi global.
2. Pilih satu tampilan error untuk kegagalan loader dan kegagalan refetch.
3. Rekam bukti browser dengan Slow 3G.

## 5. Deploy production

**Peringatan:** jangan jalankan `prisma migrate dev`, `prisma migrate reset`, `prisma db push`, atau `prisma db seed` ke production. `prisma/seed.ts` menghapus data.

Migration yang belum ada di production:

1. `20261016043000_inventory_stock_condition`
2. `20261016050000_stock_condition_indexes`
3. `20261016120000_rbac_org_structure`
4. `20261016130000_position_name_index`

Uji pada clone DB dev (2026-10-17): 0 baris hilang di 64 tabel, total stok FG dan RM sama, dan izin akun non-system identik. DB dev kecil, jadi uji ini tidak membuktikan durasi atau lock pada volume production.

Langkah:

1. Selesaikan #131.
2. Kirim informasi §3.3 ke tim consumer Integration API.
3. Backup DB production dengan `pg_dump -Fc`.
4. Pulihkan backup ke server staging, lalu jalankan langkah 6 dan 7 di sana dulu.
5. Jalankan query pemeriksaan di production. Ketiga hasil harus 0:
   ```sql
   SELECT count(*) FROM rm_stocks WHERE qty < 0;
   SELECT count(*) FROM fg_stocks WHERE qty < 0;
   SELECT count(*) FROM accounts a JOIN positions p ON p.id = a.position_id WHERE p.deleted_at IS NOT NULL;
   ```
6. Jalankan `DATABASE_URL=<production> bunx prisma migrate deploy` dari `apps/api`. Isi `DATABASE_URL` secara eksplisit.
7. Bandingkan jumlah baris per tabel, total `qty` di `fg_stocks` dan `rm_stocks`, dan izin per akun sebelum dan sesudah.
8. Deploy kode API, worker, dan web dari `main`.

Kalau migration gagal, jangan ulangi tanpa analisis. Periksa `_prisma_migrations`, lalu pulihkan dari backup kalau perlu.
