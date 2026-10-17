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

### 4.1 Backup

Lakukan backup sesudah writer berhenti dan sebelum Migration 1. Pakai `pg_dump` dan `pg_restore` dengan versi yang sama atau lebih baru dari versi server.

1. Catat jumlah row dan total `qty` per tabel saldo (query §6.1).
2. Catat daftar schema, owner, dan ACL dengan query di bawah.
3. Jika ada schema aplikasi selain `public`, hentikan cutover dan minta keputusan pengguna. Recovery §4.3 hanya mengosongkan schema `public`.
4. Buat backup format custom: `pg_dump -Fc "$PROD_URL" -f stock-condition-predeploy.dump`.
5. Periksa file backup: `pg_restore --list stock-condition-predeploy.dump`.
6. Simpan hash file backup (`shasum -a 256`) bersama catatan deploy.

```sql
SELECT nspname, pg_get_userbyid(nspowner) AS owner, nspacl
FROM pg_namespace
WHERE nspname NOT LIKE 'pg\_%' AND nspname <> 'information_schema'
ORDER BY 1;
```

### 4.2 Sifat kegagalan Migration 1

Migration 1 tidak memiliki `BEGIN`/`COMMIT`, dan Prisma tidak membungkusnya dalam satu transaksi. Jika satu statement gagal, statement sebelumnya tetap tersimpan.

Bukti pada target disposable (§4.4): kegagalan pada CHECK `rm_stocks_qty_nonnegative_check` meninggalkan objek sisa ini:

- 5 tipe enum baru (`WarehouseStockRole`, `MovementLocationType`, `StockCondition`, `ConditionDocumentStatus`, `ConditionDocumentOperation`).
- Kolom `stock_condition` pada `fg_stocks`, `rm_stocks`, `stock_movements`, dan kolom `stock_role` pada `warehouses`.
- Tabel `stock_condition_documents` dan `stock_document_attachments`.
- Unique lama `fg_stocks_fg_id_location_id_period_month_key` dan `rm_stocks_rm_id_location_id_period_month_key` sudah di-drop.
- Row `_prisma_migrations` untuk `20261016043000_inventory_stock_condition` dengan `finished_at` kosong.

Jangan memakai `pg_restore --clean --if-exists` ke database yang sama. Opsi ini hanya menghapus objek yang ada di archive. Objek baru dari Migration 1 tidak ada di archive, jadi objek tersebut tertinggal. Bukti §4.4 langkah 7–9: restore exit 1 dengan 2 error, enum dan tabel sisa tetap ada, dan deploy ulang gagal dengan `42710`.

### 4.3 Recovery jika Migration 1 gagal

1. Biarkan semua writer tetap berhenti.
2. Validasi target: `psql "$PROD_URL" -Atc "SELECT current_database(), inet_server_addr(), inet_server_port()"`. Hasil wajib sama dengan target deploy yang divalidasi.
3. Validasi file backup: hash `shasum -a 256` wajib sama dengan hash §4.1 langkah 6.

**PERINGATAN: Jalankan langkah 4 hanya pada target dari langkah 2. Langkah 4 menghapus semua objek di schema `public`.**

4. Kosongkan schema `public` dengan SQL di bawah. Ganti `<nama database target>` dengan nama dari langkah 2. Pakai owner dan ACL dari catatan §4.1 langkah 2.
5. Restore backup ke schema kosong: `pg_restore --exit-on-error --single-transaction -d "$PROD_URL" stock-condition-predeploy.dump`.
6. Jika exit code langkah 5 bukan 0, hentikan dan minta keputusan pengguna. `--single-transaction` membatalkan seluruh restore, jadi ulangi dari langkah 4.
7. Periksa objek sisa dengan SQL pemeriksaan di bawah. Hasil yang benar: 0 enum baru, 0 kolom baru, 0 tabel baru, dan dua unique lama ada.
8. Bandingkan total §6.1 dengan catatan §4.1 langkah 1. Jika total berbeda, hentikan dan minta keputusan pengguna.
9. Periksa metadata migration dengan `prisma migrate status` dan query `_prisma_migrations` di bawah.
10. Pilih tindakan `migrate resolve` dengan tabel di bawah.
11. Perbaiki penyebab kegagalan. Jika penyebabnya saldo negatif, minta pengguna menyetujui rencana koreksi (§3.2).
12. Mulai lagi dari §5 langkah 5. Langkah 5–6 menjalankan query §3.2 lagi dan membuat backup baru, karena data berubah pada langkah 11.

```sql
-- Langkah 4: kosongkan schema public dengan guard nama database.
\set ON_ERROR_STOP on
BEGIN;
DO $$
BEGIN
  IF current_database() <> '<nama database target>' THEN
    RAISE EXCEPTION 'refuse: connected to %', current_database();
  END IF;
END $$;
DROP SCHEMA public CASCADE;
CREATE SCHEMA public AUTHORIZATION pg_database_owner;
GRANT USAGE ON SCHEMA public TO PUBLIC;
COMMIT;
```

`AUTHORIZATION pg_database_owner` dan `GRANT USAGE ... TO PUBLIC` adalah default PostgreSQL 15 dan sesudahnya. Archive `pg_dump` tidak berisi entri `SCHEMA public`, jadi `pg_restore` tidak membuat schema ini. Jika catatan §4.1 langkah 2 berbeda, pakai owner dan ACL dari catatan.

```sql
-- Langkah 7: objek sisa. Hasil yang benar: tiga query pertama 0 row, query keempat 2 row.
SELECT typname FROM pg_type
WHERE typnamespace = 'public'::regnamespace
  AND typname IN ('WarehouseStockRole','MovementLocationType','StockCondition','ConditionDocumentStatus','ConditionDocumentOperation');
SELECT table_name, column_name FROM information_schema.columns
WHERE table_schema = 'public'
  AND ((table_name IN ('fg_stocks','rm_stocks','stock_movements') AND column_name = 'stock_condition')
    OR (table_name = 'warehouses' AND column_name = 'stock_role'));
SELECT tablename FROM pg_tables
WHERE schemaname = 'public' AND tablename IN ('stock_condition_documents','stock_document_attachments');
SELECT conname FROM pg_constraint
WHERE conname IN ('fg_stocks_fg_id_location_id_period_month_key','rm_stocks_rm_id_location_id_period_month_key');

-- Langkah 9: metadata migration.
SELECT migration_name, finished_at, rolled_back_at FROM _prisma_migrations
WHERE migration_name >= '20261016' ORDER BY 1;
```

| Hasil langkah 7 dan 9 | Tindakan |
| --- | --- |
| Tidak ada objek sisa. `_prisma_migrations` tidak berisi row `20261016043000`. `migrate status` menulis dua migration belum diterapkan. | Jangan jalankan `migrate resolve`. Prisma menolaknya dengan `P3011` karena migration tidak pernah diterapkan (§4.4 langkah 6). Lanjut ke langkah 11. |
| Tidak ada objek sisa. `_prisma_migrations` berisi row `20261016043000` dengan `finished_at` kosong dan `rolled_back_at` kosong. | Row gagal berasal dari backup. Jalankan `prisma migrate resolve --rolled-back 20261016043000_inventory_stock_condition`, lalu lanjut ke langkah 11. §4.4 tidak membuktikan kasus ini. |
| Ada objek sisa, atau row `20261016043000` memiliki `finished_at`. | Backup bukan backup sebelum Migration 1. Jangan jalankan `migrate resolve` atau `migrate deploy`. Minta keputusan pengguna. |

### 4.4 Bukti recovery pada target disposable

Target: `flamboyan_stock_recovery_test` (localhost:5432), dibuat khusus untuk bukti ini dan dihapus pada akhir bukti. Owner: worker Integration D (task `task_aa1e6d19947c`, dispatch `ctx_6e82d16fe236`). Tanggal: 17 Oktober 2026. PostgreSQL server 18.4, `pg_dump`/`pg_restore` 18.4.

- `.superpowers/pipeline/int-d/env.sh` membuat `DATABASE_URL` dari `apps/api/.env.test` dan mengganti nama database ke target disposable. Credential tidak dicetak.
- `assert_target` memeriksa `current_database()` dan host sebelum setiap command yang mengubah data. Semua pemeriksaan memberi `target OK: flamboyan_stock_recovery_test@::1/128:5432`.
- Command lain tidak menyentuh `flamboyan_test`, `flamboyan_stock_test`, database development, atau production.

| Langkah | Command (cwd `apps/api`) | Exit | Hasil |
| --- | --- | --- | --- |
| 1 | `createdb flamboyan_stock_recovery_test`, lalu `bunx prisma migrate deploy --config ../../.superpowers/pipeline/int-d/pre/prisma.config.ts` (salinan 92 migration sampai `20261015110000_integration_clients`) | 0 | 92 migration diterapkan |
| 2 | Seed SQL: 1 warehouse, 2 RM, 1 FG; `rm_stocks` qty 100 dan qty -5; `fg_stocks` qty 40 | 0 | Total §6.1: FG 2026-10 1 row 40; RM 2026-10 2 row 95.00 |
| 3 | Backup §4.1: `pg_dump -Fc`, `pg_restore --list`, `shasum -a 256` | 0 | 643 baris daftar isi; tidak ada entri `SCHEMA public`; sha256 `8d2e49f5e83f…` |
| 4 | `bunx prisma migrate deploy` (config repo) | 1 | `P3018`, `23514`: `check constraint "rm_stocks_qty_nonnegative_check" of relation "rm_stocks" is violated by some row`. Objek sisa sesuai §4.2 |
| 5 | Recovery §4.3 langkah 4–5: SQL reset schema, lalu `pg_restore --exit-on-error --single-transaction` | 0, 0 | `drop cascades to 110 other objects`; 0 objek di `public` sesudah reset; owner dan ACL `public` sama dengan sebelum backup |
| 6 | §4.3 langkah 7–9: SQL pemeriksaan, `prisma migrate status`, `prisma migrate resolve --rolled-back 20261016043000_inventory_stock_condition` | 0, 1, 1 | 0 enum, 0 kolom, 0 tabel sisa; 2 unique lama ada; 92 migration; total sama dengan langkah 2. Status: dua migration belum diterapkan. Resolve: `P3011 ... cannot be rolled back because it was never applied` |
| 7 | Pembanding prosedur lama: `prisma migrate deploy` lagi (gagal `23514`), lalu `pg_restore --clean --if-exists` ke database yang sama | 1, 1 | `cannot drop type public."MovementEntityType" because other objects depend on it`; `type "MovementEntityType" already exists`; `errors ignored on restore: 2` |
| 8 | SQL pemeriksaan sesudah prosedur lama | 0 | 5 enum sisa dan 2 tabel sisa masih ada |
| 9 | Koreksi row negatif, lalu `prisma migrate deploy` | 1 | `P3018`, `42710`: `type "WarehouseStockRole" already exists` |
| 10 | Recovery §4.3 langkah 4–8 dari kondisi langkah 9 | 0, 0 | Hasil SQL pemeriksaan sama persis dengan hasil sebelum backup (`diff` exit 0) |
| 11 | §4.3 langkah 11: `UPDATE rm_stocks SET qty = 0 WHERE rm_id = 'rm-int-d-2' AND qty < 0` | 0 | Row negatif 1 → 0 |
| 12 | `bunx prisma migrate deploy` | 0 | `All migrations have been successfully applied.` 94 migration; kedua migration `finished`; semua row `GOOD`, 0 row negatif. Total RM 100.00 karena koreksi langkah 11 |
| 13 | `dropdb flamboyan_stock_recovery_test`, lalu `SELECT count(*) FROM pg_database WHERE datname = 'flamboyan_stock_recovery_test'` | 0 | `0`. Daftar `flamboyan%` sama dengan sebelum bukti: `flamboyan`, `flamboyan_rbac_dev`, `flamboyan_rbac_test`, `flamboyan_shadow`, `flamboyan_stock_test`, `flamboyan_test` |

Output SQL pemeriksaan sesudah langkah 4 (kegagalan):

```text
-- leftover enum types
 ConditionDocumentOperation
 ConditionDocumentStatus
 MovementLocationType
 StockCondition
 WarehouseStockRole
-- leftover columns and tables
 fg_stocks       | stock_condition
 rm_stocks       | stock_condition
 stock_movements | stock_condition
 warehouses      | stock_role
 stock_condition_documents
 stock_document_attachments
-- legacy unique constraints
 (0 row)
-- migration metadata
 applied: 92
 20261016043000_inventory_stock_condition | finished f | rolled_back f
```

Output SQL pemeriksaan sesudah langkah 5 dan langkah 10 (recovery baru):

```text
-- leftover enum types
 (0 row)
-- leftover columns and tables
 (0 row)
 (0 row)
-- legacy unique constraints
 fg_stocks_fg_id_location_id_period_month_key
 rm_stocks_rm_id_location_id_period_month_key
-- migration metadata
 applied: 92
 (0 row untuk 20261016%)
-- totals (cutover 6.1)
 fg | 2026-10 | 1 | 40
 rm | 2026-10 | 2 | 95.00
```

Output sesudah langkah 12:

```text
 applied: 94
 20261016043000_inventory_stock_condition | finished t | rolled_back f
 20261016050000_stock_condition_indexes   | finished t | rolled_back f
 fg | GOOD | count 1 | negative 0
 rm | GOOD | count 2 | negative 0
```

Evidence lokal (tidak di-commit): `.superpowers/pipeline/int-d/logs/01-pre-deploy.log` sampai `22-db-list-after-drop.txt`, `.superpowers/pipeline/int-d/probe.sql`, `.superpowers/pipeline/int-d/reset-schema.sql`.

Bukti sebelumnya pada target test (S01): deploy pertama gagal dan meninggalkan objek sisa. `DROP SCHEMA` lalu `pg_restore` backup pre-S01 mengembalikan 92 migration tanpa tipe sisa. Lihat verification report §S01 Evidence.

Pada Integration B, worker membuat backup baseline slot `flamboyan_stock_test` sebelum seed. `pg_restore --list` membaca 683 baris daftar isi.

## 5. Urutan deploy

Tujuan: tidak ada writer lama yang berjalan dengan unique key baru, dan tidak ada reader/writer baru yang berjalan sebelum Migration 1.

1. Pastikan semua gate §3 tertutup.
2. Umumkan jendela maintenance kepada pengguna stok dan pembelian.
3. Hentikan semua writer saldo lama: API server, worker BullMQ (import RM/FG), dan semua job terjadwal yang menulis saldo.
4. Pastikan antrean import RM/FG kosong dan tidak ada job aktif.
5. Jalankan query §3.2 lagi. Jika hasilnya lebih dari 0, hentikan cutover.
6. Lakukan backup §4.1.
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
| Migration 1 gagal | Ikuti recovery §4.3. Versi lama boleh berjalan lagi hanya sesudah restore backup dan pemeriksaan §4.3 langkah 7–8. |
| Migration selesai, belum ada write baru | Restore backup dengan §4.3 langkah 1–8 dengan writer berhenti, lalu deploy versi lama. Catat bahwa write sesudah backup tidak ada. |
| Write kondisi baru sudah ada | Jangan restore dan jangan drop kolom. Perbaiki ke depan (fix forward) dengan versi baru. Jika restore wajib, minta keputusan pengguna dan rencanakan migrasi data kondisi secara manual. |

## 8. Status

| Gate | Status |
| --- | --- |
| Rekonsiliasi total historis pada target test (§2) | Selesai, 0 selisih |
| Recovery Migration 1 pada target disposable (§4.4) | Selesai; database disposable dihapus |
| Komposisi saldo lama (§3.1) | Terbuka (issue #131) |
| Saldo negatif production (§3.2) | Terbuka (issue #131) |
| Test migration Purchase (§3.3) | Selesai; 2 fail pre-existing (#139) |
| Browser UIT (Integration B) | Berhenti pada U30 Fail (lampiran tidak dapat dicapai dengan keyboard). Lihat UIT Results. |
| Gate akhir lokal S10 | Tidak dijalankan; Integration B berhenti sesudah U30 Fail |
| CI pada commit PR (§3.4) | Belum ada PR |
| Otorisasi deploy pengguna | Belum ada |
