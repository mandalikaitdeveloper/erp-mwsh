# Cutover: QC Incoming PO

Plan: [QC incoming plan](../plans/2026-10-16-qc-incoming-plan.md) TASK Q18 Langkah 3.
Verification report: [QC incoming verification](2026-10-16-qc-incoming-verification.md).
Cutover prasyarat: [stock condition cutover](2026-10-16-stock-condition-cutover.md) dan gate deploy data issue #131.

Dokumen ini adalah prosedur cutover. Dokumen ini tidak mengklaim status Ready to deploy.
Deploy production tetap diblokir sampai semua gate di §2 tertutup dan pengguna memberi otorisasi deploy.

## 1. Perubahan yang dideploy

| Item | Nilai |
| --- | --- |
| Migration QC 1 | `20261019090000_qc_incoming` |
| Migration QC 2 | `20261019110000_qc_list_indexes` |
| Objek baru | 11 enum `QC*`, 16 tabel `qc_*`, tabel `purchase_receipt_quantity_corrections`, index, FK, dan CHECK pada tabel baru |
| Perubahan pada tabel lama | Dua unique index baru: `purchase_order_items_id_po_id_rm_id_key` dan `purchase_receipt_items_id_po_item_id_key`. Tidak ada kolom baru dan tidak ada perubahan row lama. |
| FK dari tabel baru ke tabel lama | `purchase_orders`, `purchase_order_items`, `purchase_receipts`, `purchase_receipt_items`, `warehouses` |
| Consumer | `apps/api`, `apps/web`, `packages/shared` |
| Perubahan perilaku | Route receipt Purchase lama menolak setiap receipt baru dengan 400 `QC_RECEIPT_REQUIRED`. Receipt baru dibuat oleh `POST /qc/incoming/:slug/receive`. |

Kedua unique index lama memperluas primary key (`id`) menjadi target FK komposit. Index ini selalu valid untuk row lama, karena `id` sudah unik.

**Lock.** `CREATE UNIQUE INDEX` tanpa `CONCURRENTLY` mengambil lock `SHARE` pada `purchase_order_items` dan `purchase_receipt_items`. Read tetap berjalan. `INSERT`, `UPDATE`, dan `DELETE` pada kedua tabel menunggu sampai index selesai. Penambahan FK mengambil lock `SHARE ROW EXCLUSIVE` pada tabel lama yang dirujuk selama waktu singkat. Tabel baru masih kosong, jadi validasi FK cepat.

Perkiraan durasi lock bergantung pada ukuran tabel. Jalankan query ini pada production sebelum memilih jendela deploy:

```sql
SELECT relname, n_live_tup, pg_size_pretty(pg_relation_size(relid)) AS heap
FROM pg_stat_user_tables
WHERE relname IN ('purchase_order_items', 'purchase_receipt_items', 'purchase_orders', 'purchase_receipts', 'warehouses');
```

## 2. Gate sebelum deploy

| Gate | Syarat |
| --- | --- |
| Cutover kondisi stok | Migration `20261016043000_inventory_stock_condition` dan `20261016050000_stock_condition_indexes` sudah `finished` pada production. Pemeriksaan §6 cutover kondisi stok sudah lulus. |
| Issue #131 | Gate komposisi saldo lama dan saldo negatif production tertutup. |
| Migration RBAC | `20261016120000_rbac_org_structure` dan `20261016130000_position_name_index` sudah `finished`. Setup permission §4 memakai Role dari struktur ini. |
| Defect UIT | D1 (`counted_at`) dan D2 (dialog Goods Issue dari detail Incoming) sudah diperbaiki, dan UQC-10, UQC-11, UQC-14 sudah lulus lagi. Lihat UIT Results. |
| Gate kode | Gate akhir lokal pada verification report §Q18 lulus atau setiap kegagalan sudah diklasifikasi. CI pada commit PR lulus. |
| Otorisasi | Pengguna memberi otorisasi deploy secara eksplisit. Plan approval bukan otorisasi deploy. |

Migration kondisi stok sudah ada di `main` (`cdbb4d5a`, `40515927`). Jika migration kondisi stok dan migration QC sama-sama belum diterapkan, `prisma migrate deploy` menerapkan semuanya dalam satu run. Jangan lakukan itu. Selesaikan cutover kondisi stok dengan rilis `main` lebih dahulu, lalu jalankan cutover QC sebagai rilis terpisah.

Pemeriksaan pada production sebelum §5 langkah 5:

```sql
SELECT migration_name, finished_at IS NOT NULL AS finished, rolled_back_at
FROM _prisma_migrations
WHERE migration_name >= '20261016'
ORDER BY 1;
```

Hasil yang benar: empat migration `20261016*` dengan `finished` true. Tidak ada row `20261019*`.

## 3. Setup gudang QC

1. Buat satu atau lebih gudang QC baru dengan `POST /warehouse`: `type` `["RAW_MATERIAL"]` dan `stock_role` `QC_INCOMING`.
2. Jangan mengubah gudang RM yang sudah memiliki histori stok menjadi `QC_INCOMING`. API menolak perubahan itu dengan 400 `WAREHOUSE_STOCK_ROLE_LOCKED`.
3. Pastikan setiap gudang tujuan PO tetap `STANDARD`. Incoming memakai gudang tujuan PO sebagai tujuan RM.
4. Periksa hasil dengan `GET /warehouse?stock_role=QC_INCOMING`.

Saldo gudang QC (HOLD, GOOD, REJECT) masuk `physical_qty`, tetapi tidak masuk `available_qty` stok RM. Saldo gudang QC hanya berubah melalui dokumen QC. Adjust dan import stok menolak gudang QC dengan 400 `WAREHOUSE_STOCK_ROLE_INVALID`.

## 4. Setup permission Role

Berikan key melalui Role (Jabatan). Jangan menulis nama Divisi, Posisi, atau Jabatan secara tetap di kode atau di prosedur. Akun dengan posisi sistem lolos semua permission check, jadi akun tersebut tidak membuktikan setup ini.

| Fungsi | Key QC | Key lain yang wajib |
| --- | --- | --- |
| Petugas QC | `qc:incoming:read`, `qc:incoming:create`, `qc:incoming:receive`, `qc:incoming:count`, `qc:incoming:decide`, `qc:incoming:cancel`, `qc:issue:read`, `qc:issue:write`, `qc:issue:return`, `qc:issue:settle`, `qc:handover:read`, `qc:handover:write`, `qc:handover:submit`, `qc:handover:cancel`, `qc:handover:print` | `purchase:po:<kategori>:read`, `purchase:po:<kategori>:receive`, `warehouse:read` |
| Korektor QC | Petugas QC + `qc:incoming:correct`, `qc:issue:reverse` | `purchase:po:<kategori>:reverse` untuk koreksi RECEIVE dan COUNT |
| Kepala QC | `qc:handover:read`, `qc:handover:approve-qc`, `qc:handover:print` | `purchase:po:<kategori>:read` |
| Kepala Gudang RM | `qc:handover:read`, `qc:handover:approve-rm` | `purchase:po:<kategori>:read` |
| Penerima RM | `qc:handover:read`, `qc:handover:receive`, `qc:handover:reverse` | `purchase:po:<kategori>:read`, `user:read` |
| Pembaca Purchase | `qc:incoming:read` (opsional) | `purchase:po:<kategori>:read` |

`<kategori>` adalah `local`, `import`, atau `fragrance`. Key QC tidak memberi akses kategori Purchase. Setiap aksi QC juga memerlukan key kategori PO dari dokumen tersebut.

Dependensi permission:

- Pembuat kedatangan memerlukan `warehouse:read` untuk daftar gudang QC (`GET /warehouse?stock_role=QC_INCOMING`). Tanpa key ini, daftar hanya berisi gudang QC dari 100 Incoming terakhir. Pada database tanpa Incoming, daftar kosong (UIT UQC-P3).
- Pilihan petugas penyerah pada `Terima di Gudang RM` memerlukan `user:read` (`GET /users`). Tanpa key ini, pilihan hanya berisi actor approval dokumen (UIT UQC-P4).
- Maker, Kepala QC, dan Kepala Gudang RM wajib akun berbeda. API menolak actor yang sama dengan 400 `QC_APPROVAL_ACTOR_INVALID` (UIT UQC-16).
- Role lama yang memiliki `purchase:po:<kategori>:receive` tidak dapat lagi membuat receipt langsung. Beri Role tersebut key QC jika pengguna tetap menerima barang.

## 5. Urutan deploy

Tujuan: tidak ada receipt Purchase lama yang dibuat sesudah migration QC, dan lock index terjadi saat write Purchase sedikit.

1. Pastikan semua gate §2 tertutup.
2. Pilih jendela dengan write Purchase sedikit. Lock §1 menahan write pada `purchase_order_items` dan `purchase_receipt_items`.
3. Umumkan jendela maintenance kepada pengguna Purchase, QC, dan gudang RM.
4. Hentikan API server dan worker BullMQ. Tidak ada writer lain untuk tabel Purchase.
5. Jalankan query §2 dan query §7.1. Simpan hasilnya bersama catatan deploy.
6. Lakukan backup §6.1.
7. Jalankan `prisma migrate deploy` dengan `DATABASE_URL` production yang divalidasi.
8. Periksa `_prisma_migrations`: kedua migration QC memiliki `finished_at`.
9. Deploy API server dan worker BullMQ versi baru secara bersamaan.
10. Deploy `apps/web` versi baru.
11. Jalankan setup gudang §3 dan setup permission §4.
12. Jalankan pemeriksaan §7.
13. Buka akses pengguna.

- Jangan menjalankan API lama sesudah langkah 7 jika pengguna dapat membuat receipt. API lama membuat receipt langsung tanpa lot QC. Receipt tersebut menambah stok RM tersedia tanpa pemeriksaan QC.
- Jangan deploy API baru sebelum langkah 7. API baru membaca tabel `qc_*`.
- Web lama memanggil route receipt lama. Sesudah langkah 9, route tersebut memberi 400 `QC_RECEIPT_REQUIRED`. Deploy web baru segera sesudah API.

## 6. Backup dan recovery

### 6.1 Backup

Lakukan backup sesudah writer berhenti dan sebelum migration QC. Pakai `pg_dump` dan `pg_restore` dengan versi yang sama atau lebih baru dari versi server.

1. Catat hasil query §7.1.
2. Catat daftar schema, owner, dan ACL dengan query cutover kondisi stok §4.1.
3. Jika ada schema aplikasi selain `public`, hentikan cutover dan minta keputusan pengguna.
4. Buat backup format custom: `pg_dump -Fc "$PROD_URL" -f qc-incoming-predeploy.dump`.
5. Periksa file backup: `pg_restore --list qc-incoming-predeploy.dump`.
6. Simpan hash file backup (`shasum -a 256`) bersama catatan deploy.

### 6.2 Sifat kegagalan migration QC

Migration QC tidak memiliki `BEGIN`/`COMMIT`. Jika satu statement gagal, statement sebelumnya tetap tersimpan. Contoh penyebab: lock timeout pada index §1, atau koneksi terputus.

Objek sisa yang mungkin: enum `QC*`, tabel `qc_*`, tabel `purchase_receipt_quantity_corrections`, kedua unique index baru, dan row `_prisma_migrations` untuk `20261019090000_qc_incoming` dengan `finished_at` kosong.

Jangan memakai `pg_restore --clean --if-exists` ke database yang sama. Objek baru tidak ada di archive, jadi objek tersebut tertinggal. Cutover kondisi stok §4.4 membuktikan hasil ini: restore exit 1 dan deploy ulang gagal dengan `42710`.

### 6.3 Recovery ke target kosong

Prosedur ini sama dengan cutover kondisi stok §4.3. Cutover kondisi stok §4.4 membuktikannya pada target disposable: reset schema `public`, `pg_restore --single-transaction` exit 0, 0 objek sisa, dan deploy ulang berhasil.

1. Biarkan semua writer tetap berhenti.
2. Validasi target: `psql "$PROD_URL" -Atc "SELECT current_database(), inet_server_addr(), inet_server_port()"`. Hasil wajib sama dengan target deploy yang divalidasi.
3. Validasi file backup: hash `shasum -a 256` wajib sama dengan hash §6.1 langkah 6.

**PERINGATAN: Jalankan langkah 4 hanya pada target dari langkah 2. Langkah 4 menghapus semua objek di schema `public`.**

4. Kosongkan schema `public` dengan SQL reset cutover kondisi stok §4.3 langkah 4 (guard nama database, `DROP SCHEMA public CASCADE`, `CREATE SCHEMA public`). Pakai owner dan ACL dari §6.1 langkah 2.
5. Restore backup ke schema kosong: `pg_restore --exit-on-error --single-transaction -d "$PROD_URL" qc-incoming-predeploy.dump`.
6. Jika exit code langkah 5 bukan 0, hentikan dan minta keputusan pengguna. Ulangi dari langkah 4.
7. Periksa objek sisa dengan SQL di bawah. Hasil yang benar: semua query 0 row.
8. Bandingkan hasil query §7.1 dengan catatan §6.1 langkah 1. Jika hasil berbeda, hentikan dan minta keputusan pengguna.
9. Periksa `prisma migrate status`. Hasil yang benar: dua migration QC belum diterapkan.
10. Jangan jalankan `migrate resolve` jika `_prisma_migrations` tidak berisi row `20261019*`. Prisma menolaknya dengan `P3011`.
11. Perbaiki penyebab kegagalan, lalu mulai lagi dari §5 langkah 5.

```sql
-- Langkah 7: objek sisa. Hasil yang benar: 0 row untuk setiap query.
SELECT typname FROM pg_type WHERE typnamespace = 'public'::regnamespace AND typname LIKE 'QC%';
SELECT tablename FROM pg_tables WHERE schemaname = 'public'
  AND (tablename LIKE 'qc\_%' OR tablename = 'purchase_receipt_quantity_corrections');
SELECT indexname FROM pg_indexes WHERE schemaname = 'public'
  AND indexname IN ('purchase_order_items_id_po_id_rm_id_key', 'purchase_receipt_items_id_po_item_id_key');
SELECT migration_name FROM _prisma_migrations WHERE migration_name >= '20261019';
```

Bukti pada branch ini: test slot `flamboyan_stock_test` menerapkan kedua migration QC (verification report §Test slot (P1)). Integration B membuat backup baseline slot sebelum seed dan memulihkannya sesudah runner terakhir (verification report §Q18). Recovery dari kegagalan migration QC belum diuji pada target disposable. Prosedurnya sama dengan prosedur yang terbukti untuk kondisi stok.

## 7. Pemeriksaan

### 7.1 Histori Purchase tetap terbaca

Jalankan query ini sebelum §5 langkah 7 dan sesudah §5 langkah 8. Hasil wajib sama.

```sql
SELECT po.status, count(DISTINCT po.id) AS po, count(i.id) AS items, sum(i.ordered_qty) AS ordered
FROM purchase_orders po LEFT JOIN purchase_order_items i ON i.po_id = po.id
GROUP BY 1 ORDER BY 1;
SELECT type, count(*) AS rows, sum(qty) AS qty, sum(missing_qty) AS missing FROM purchase_receipt_items GROUP BY 1 ORDER BY 1;
SELECT stock_role, count(*) FROM warehouses GROUP BY 1;
```

Migration QC tidak mengubah row lama. Coverage supplier memakai receipt lama dan `missing_qty` lama sebagai `legacy_settled_missing_qty` (UIT UQC-06). Status PO tidak dihitung ulang oleh migration.

### 7.2 Semua kategori PO

| Kategori | Receipt lama | Receipt baru | Bukti |
| --- | --- | --- | --- |
| LOCAL | Tetap terbaca. Reversal receipt lama tetap melalui route Purchase. | `Catat Kedatangan` pada detail PO, lalu terima di QC | UIT UQC-01–UQC-07; Integration A live check |
| IMPORT | Sama dengan LOCAL | Sama dengan LOCAL; memerlukan key `purchase:po:import:*` | UIT UQC-24 (A9 membuat kedatangan PO IMPORT) |
| FRAGRANCE | Sama dengan LOCAL | Sama dengan LOCAL; memerlukan key `purchase:po:fragrance:*` | Test API `incoming.receive.test.ts` (PO FRAGRANCE); tidak ada kasus browser |

- Route receipt Purchase memberi 400 `QC_RECEIPT_REQUIRED` untuk receipt baru pada semua kategori. Retry yang sama persis dari receipt sebelum cutover mengembalikan receipt tersebut (replay).
- Receipt item dari lot QC tidak dapat dibalik melalui route Purchase. Route memberi 400 `QC_RECEIPT_REQUIRED`. Pakai koreksi RECEIVE pada Incoming.
- PO `PARTIALLY_RECEIVED` dari sebelum cutover dapat menerima kedatangan baru untuk sisa supplier. Bukti: UIT fixture PO-D (receipt lama 70, `missing_qty` 10, sisa 20; kedatangan QC 5 berhasil).

### 7.3 Smoke sesudah deploy

1. `GET /api/app/purchase/po/:slug` untuk satu PO lama dari setiap kategori memberi 200 dengan `items[].qc`.
2. `POST /api/app/purchase/po/:slug/receipts` dengan payload baru memberi 400 `QC_RECEIPT_REQUIRED`.
3. `GET /api/app/warehouse?stock_role=QC_INCOMING` memberi gudang QC dari §3.
4. Satu kedatangan uji pada PO uji: create 201, receive 201. Batalkan atau koreksi kedatangan uji sesuai aturan audit. QC tidak menghapus dokumen.
5. `GET /api/app/inventory/rm/stock` memberi 200. `available_qty` tidak memuat saldo gudang QC.
6. Tidak ada error 500 pada log API selama 15 menit pertama.

## 8. Rollback

- Migration QC hanya menambah objek. API lama tetap dapat berjalan dengan tabel baru, tetapi API lama membuat receipt tanpa QC.
- Sesudah write QC pertama, rollback kode tidak aman. Saldo HOLD/GOOD/REJECT di gudang QC tidak memiliki dokumen pada API lama. Coverage PO lama mengabaikan `purchase_receipt_quantity_corrections`, jadi sisa supplier dan status PO menjadi salah.
- Drop tabel `qc_*` bukan rollback. Lot, approval, attachment, dan audit hilang. Movement stok tetap ada tanpa dokumen sumber.

| Situasi | Tindakan |
| --- | --- |
| Migration QC gagal | Ikuti recovery §6.3. Versi lama boleh berjalan lagi hanya sesudah restore dan pemeriksaan §6.3 langkah 7–8. |
| Migration selesai, belum ada write QC | Deploy versi lama dengan writer berhenti. Tabel QC tetap ada dan kosong. Jangan buka akses receipt sampai versi baru kembali, atau restore §6.3 jika pengguna meminta skema lama. |
| Write QC sudah ada | Jangan restore dan jangan drop tabel. Perbaiki ke depan (fix forward) dengan versi baru. Jika restore wajib, minta keputusan pengguna dan rencanakan migrasi dokumen QC dan saldo gudang QC secara manual. |

## 9. Status

| Gate | Status |
| --- | --- |
| Skenario end-to-end dan rekonsiliasi (Q18 Langkah 1–2) | Selesai pada test slot. accepted 100 = saldo QC 41 + pemakaian permanen 4 + pinjaman outstanding 3 + handover RM 52. Coverage supplier: received 100, open 0. |
| Browser UIT | 35 kasus: 32 Pass, 3 Fail dari defect D1 dan D2. Terbuka sampai perbaikan dan run ulang. |
| Cutover kondisi stok dan #131 | Terbuka |
| Recovery migration QC pada target disposable | Belum diuji; prosedur sama dengan cutover kondisi stok §4.4 |
| Gate akhir lokal | Lihat verification report §Q18 |
| CI pada commit PR | Belum ada PR |
| Otorisasi deploy pengguna | Belum ada |
