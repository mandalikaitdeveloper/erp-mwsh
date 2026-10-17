# Cutover: Kondisi Stok dan Reject FG

Plan: [stock condition plan](../plans/2026-10-16-inventory-stock-condition-plan.md) TASK S10 Langkah 1–4.
Verification report: [stock condition verification](2026-10-16-stock-condition-verification.md).
Gate deploy data: issue #131.

Dokumen ini adalah prosedur cutover. Dokumen ini tidak mengklaim status Ready to deploy.
Deploy production tetap diblokir sampai semua gate di §3 tertutup dan pengguna memberi otorisasi deploy.

## 1. Perubahan yang dideploy

| Item | Nilai |
| --- | --- |
| Migration 1 | `20261016043000_inventory_stock_condition` |
| Migration 2 | `20261016050000_stock_condition_indexes` |
| Unique saldo lama (di-drop) | `fg_stocks_fg_id_location_id_period_month_key`, `rm_stocks_rm_id_location_id_period_month_key` |
| Unique saldo baru | `fg_stocks_fg_id_location_id_stock_condition_period_month_key`, `rm_stocks_rm_id_location_id_stock_condition_period_month_key` |
| Backfill | Kolom `stock_condition` baru dengan default `GOOD`. Semua row saldo lama menjadi `GOOD`. |
| CHECK baru yang dapat menggagalkan migration | `rm_stocks_qty_nonnegative_check`, `fg_stocks_qty_nonnegative_check` (`qty >= 0`) |
| Consumer | `apps/api` (server dan worker BullMQ), `apps/web`, `packages/shared` |

Migration 1 menghapus unique key lama. Writer lama memakai key lama:

- `upsert` dengan `fg_stock_period_unique` / `rm_stock_period_unique` pada adjust RM/FG.
- Raw SQL `ON CONFLICT (item, location_id, period_month)` pada import RM/FG dan receipt PO.

Sesudah Migration 1, writer lama gagal karena unique key yang dirujuk tidak ada. Jika writer lama menulis row baru tanpa `ON CONFLICT`, row tersebut menjadi `GOOD` melalui default kolom. Karena itu, writer lama tidak boleh berjalan sesudah Migration 1.

## 2. Rekonsiliasi total historis pada target test

Target: `flamboyan_stock_test` (localhost), Redis db 4. Owner: worker Integration B (task `task_e27d58ba9748`, dispatch `ctx_f7cd322dff8a`). Tanggal: 17 Oktober 2026.

Metode:

1. Seed project (`SEED_TARGET_DB=flamboyan_stock_test`, `DATABASE_URL` divalidasi) menulis row saldo lama tanpa kolom kondisi.
2. Bandingkan jumlah row dan total `qty` per bulan pada fixture JSON dengan isi `fg_stocks` dan `rm_stocks`.
3. Hitung row per kondisi dan row dengan `qty < 0`.

Seed menulis row dengan `createMany` tanpa `stock_condition`. Ini sama dengan row legacy sesudah backfill Migration 1.

| Tabel | Bulan | Row JSON | Row DB (`GOOD`) | Total JSON | Total DB (`GOOD`) | Row `HOLD`/`REJECT` | Row `qty < 0` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fg_stocks | 2026-04 | 66 | 66 | 244183 | 244183 | 0 | 0 |
| fg_stocks | 2026-05 | 67 | 67 | 184612 | 184612 | 0 | 0 |
| fg_stocks | 2026-06 | 72 | 72 | 179880 | 179880 | 0 | 0 |
| fg_stocks | 2026-07 | 72 | 72 | 236591 | 236591 | 0 | 0 |
| fg_stocks | 2026-08 | 72 | 72 | 488755 | 488755 | 0 | 0 |
| fg_stocks | 2026-09 | 96 | 96 | 400452 | 400452 | 0 | 0 |
| fg_stocks | 2026-10 | 48 | 48 | 172090 | 172090 | 0 | 0 |
| rm_stocks | 2026-04 | 101 | 101 | 1951871.00 | 1951871.00 | 0 | 0 |
| rm_stocks | 2026-05 | 110 | 110 | 1818984.00 | 1818984.00 | 0 | 0 |
| rm_stocks | 2026-06 | 114 | 114 | 2346251.00 | 2346251.00 | 0 | 0 |
| rm_stocks | 2026-07 | 114 | 114 | 1795752.00 | 1795752.00 | 0 | 0 |
| rm_stocks | 2026-08 | 123 | 123 | 2188629.00 | 2188629.00 | 0 | 0 |
| rm_stocks | 2026-09 | 114 | 114 | 1946037.00 | 1946037.00 | 0 | 0 |
| rm_stocks | 2026-10 | 114 | 114 | 1378777.00 | 1378777.00 | 0 | 0 |

- Total FG 493 row dan total RM 790 row sama dengan fixture JSON.
- Semua row saldo lama menjadi `GOOD`. Physical total sama dengan total lama, karena tidak ada `HOLD` atau `REJECT`.
- Migration test `stock-condition.migration.test.ts` membuktikan hal yang sama pada fixture legacy sebelum dan sesudah migration (ST-11, verification report §S01).
- Data test ini berasal dari fixture seed. Data ini tidak membuktikan komposisi saldo production. Gate §3.1 tetap wajib.

Evidence lokal (tidak di-commit): `.superpowers/pipeline/int-b/logs/recon-json.json`, `.superpowers/pipeline/int-b/logs/recon-db.txt`, `.superpowers/pipeline/int-b/logs/seed.log`.

## 3. Gate sebelum deploy (issue #131)

Semua gate di bawah wajib tertutup sebelum langkah §5 dimulai. Gate ini memblokir deploy, bukan PR.

### 3.1 Komposisi saldo lama

Migration 1 menganggap semua saldo lama `GOOD` (spec §8).

1. Minta pemilik stok memeriksa apakah saldo lama berisi stok `HOLD` atau `REJECT`.
2. Catat nama pemilik stok, tanggal, dan evidence pada issue #131.
3. Jika saldo lama berisi stok `HOLD` atau `REJECT`, hentikan cutover dan minta keputusan pengguna.

Status 17 Oktober 2026: belum diverifikasi.

### 3.2 Saldo negatif production

CHECK `qty >= 0` menggagalkan Migration 1 jika ada row negatif. Baseline adjust OUT mengizinkan saldo negatif.

1. Buka sesi read-only ke database production.
2. Jalankan query di bawah dan catat hasilnya pada issue #131.
3. Jika hasilnya lebih dari 0, minta pengguna menyetujui rencana koreksi sebelum deploy.

```sql
SET default_transaction_read_only = on;
SELECT 'rm_stocks' AS tbl, count(*) AS negative_rows FROM rm_stocks WHERE qty < 0
UNION ALL
SELECT 'fg_stocks', count(*) FROM fg_stocks WHERE qty < 0;
```

Status 17 Oktober 2026: belum dijalankan. Worker tidak memiliki akses production dan tidak membaca database production.

### 3.3 Test migration Purchase yang dijaga guard

Status: selesai pada 16 Oktober 2026 oleh coordinator di `flamboyan_test`. Hasil 65 pass / 2 fail pre-existing (#139) / 3 skip.

### 3.4 Gate kode

- CI SOP Gate, frontend-ui, integration/migration, dan security quality lulus pada commit PR aktual.
- PR ke `main` sudah di-merge dengan otorisasi pengguna.

## 4. Backup dan recovery

Lakukan backup sesudah writer berhenti dan sebelum Migration 1.

1. Catat jumlah row dan total `qty` per tabel saldo (query §6.1).
2. Buat backup format custom: `pg_dump -Fc "$PROD_URL" -f stock-condition-predeploy.dump`.
3. Periksa file backup: `pg_restore --list stock-condition-predeploy.dump`.
4. Simpan hash file backup (`shasum -a 256`) bersama catatan deploy.

Migration 1 tidak memiliki `BEGIN`/`COMMIT`. Jika satu statement gagal, statement sebelumnya dapat tetap tersimpan (contoh: `CREATE TYPE`).

Recovery jika Migration 1 gagal:

1. Biarkan semua writer tetap berhenti.
2. Restore backup: `pg_restore --clean --if-exists -d "$PROD_URL" stock-condition-predeploy.dump`.
3. Periksa bahwa tipe enum baru dan kolom `stock_condition` tidak ada lagi.
4. Tandai migration gagal: `prisma migrate resolve --rolled-back 20261016043000_inventory_stock_condition`.
5. Perbaiki penyebab, lalu mulai lagi dari §5 langkah 5.

Bukti recovery pada target test (S01): deploy pertama gagal dan meninggalkan objek sisa. `DROP SCHEMA` lalu `pg_restore` backup pre-S01 mengembalikan 92 migration tanpa tipe sisa. Lihat verification report §S01 Evidence.

Pada Integration B, worker membuat backup baseline slot `flamboyan_stock_test` sebelum seed. `pg_restore --list` membaca 683 baris daftar isi.

## 5. Urutan deploy

Tujuan: tidak ada writer lama yang berjalan dengan unique key baru, dan tidak ada reader/writer baru yang berjalan sebelum Migration 1.

1. Pastikan semua gate §3 tertutup.
2. Umumkan jendela maintenance kepada pengguna stok dan pembelian.
3. Hentikan semua writer saldo lama: API server, worker BullMQ (import RM/FG), dan semua job terjadwal yang menulis saldo.
4. Pastikan antrean import RM/FG kosong dan tidak ada job aktif.
5. Jalankan query §3.2 lagi. Jika hasilnya lebih dari 0, hentikan cutover.
6. Lakukan backup §4.
7. Jalankan `prisma migrate deploy` dengan `DATABASE_URL` production yang divalidasi.
8. Periksa bahwa `_prisma_migrations` berisi kedua migration dengan status selesai.
9. Deploy API server dan worker BullMQ versi baru secara bersamaan.
10. Deploy `apps/web` versi baru.
11. Jalankan pemeriksaan §6.
12. Buka akses pengguna.

- Jangan deploy API baru sebelum Migration 1. API baru membaca dan menulis kolom `stock_condition`.
- Jangan menjalankan API atau worker lama sesudah Migration 1. Upsert dan `ON CONFLICT` lama merujuk unique key yang sudah di-drop.
- Jika langkah 9 gagal, jangan menjalankan versi lama lagi. Lihat §7.
- Web lama tidak menulis saldo secara langsung. Web lama gagal pada adjust karena API baru mewajibkan `idempotency_key`. Deploy web baru segera sesudah API.

## 6. Pemeriksaan sesudah deploy

### 6.1 Total historis

Jalankan query ini sebelum langkah §5.7 dan sesudah langkah §5.8. Hasil total per tabel dan bulan wajib sama.

```sql
SELECT 'fg' AS tbl, to_char(period_month, 'YYYY-MM') AS month, count(*) AS rows, sum(qty) AS qty FROM fg_stocks GROUP BY 2
UNION ALL
SELECT 'rm', to_char(period_month, 'YYYY-MM'), count(*), sum(qty) FROM rm_stocks GROUP BY 2
ORDER BY 1, 2;
```

Sesudah migration, tambahkan pemeriksaan ini. Hasil yang benar: semua row `GOOD`, tidak ada row negatif.

```sql
SELECT 'fg' AS tbl, stock_condition, count(*), sum(CASE WHEN qty < 0 THEN 1 ELSE 0 END) AS negative FROM fg_stocks GROUP BY 2
UNION ALL
SELECT 'rm', stock_condition, count(*), sum(CASE WHEN qty < 0 THEN 1 ELSE 0 END) FROM rm_stocks GROUP BY 2;
```

### 6.2 Smoke API

- `GET /api/app/inventory/fg/stock` dan `GET /api/app/inventory/rm/stock` memberi 200. `physical_qty` sama dengan total lama.
- `GET /api/app/warehouse` memberi `stock_role` `STANDARD` untuk semua gudang lama.
- Tidak ada error 500 pada log API selama 15 menit pertama.

## 7. Rollback

- Rollback kode saja tidak cukup. Versi lama tidak dapat menulis karena unique key lama sudah di-drop.
- Drop kolom saja bukan rollback sesudah kondisi baru ada. Sesudah reject FG, reverse, import `CONDITION`, atau adjust baru, satu item/lokasi/bulan dapat memiliki beberapa row (`GOOD`, `HOLD`, `REJECT`).
- Jika kolom `stock_condition` di-drop, row tersebut melanggar unique lama dan stok `HOLD`/`REJECT` tergabung ke total tanpa jejak.
- Dokumen `stock_condition_documents`, attachment, dan movement kondisi juga hilang dari audit.

Pilih rollback sesuai waktu:

| Situasi | Tindakan |
| --- | --- |
| Migration 1 gagal | Ikuti recovery §4. Versi lama boleh berjalan lagi hanya sesudah restore backup dan pemeriksaan §4 langkah 3. |
| Migration selesai, belum ada write baru | Restore backup §4 dengan writer berhenti, lalu deploy versi lama. Catat bahwa write sesudah backup tidak ada. |
| Write kondisi baru sudah ada | Jangan restore dan jangan drop kolom. Perbaiki ke depan (fix forward) dengan versi baru. Jika restore wajib, minta keputusan pengguna dan rencanakan migrasi data kondisi secara manual. |

## 8. Status

| Gate | Status |
| --- | --- |
| Rekonsiliasi total historis pada target test (§2) | Selesai, 0 selisih |
| Komposisi saldo lama (§3.1) | Terbuka (issue #131) |
| Saldo negatif production (§3.2) | Terbuka (issue #131) |
| Test migration Purchase (§3.3) | Selesai; 2 fail pre-existing (#139) |
| Browser UIT (Integration B) | Berhenti pada U30 Fail (lampiran tidak dapat dicapai dengan keyboard). Lihat UIT Results. |
| Gate akhir lokal S10 | Tidak dijalankan; Integration B berhenti sesudah U30 Fail |
| CI pada commit PR (§3.4) | Belum ada PR |
| Otorisasi deploy pengguna | Belum ada |
