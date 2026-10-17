# Code review r1 — stock condition, track BE

- Reviewed commit: `68b825ad` (diff `248fab61..68b825ad -- apps/api`)
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Builder: Claude Code (claude-opus-5-5) via Orca
- Exit: 0

```text
Verdict: REVISE
Ringkasan: [Certain] Commit 68b825ad masih memiliki tiga masalah pada propagasi snapshot, perubahan stock_role bersamaan, dan replay idempotency. Masalah tersebut melanggar spec §7, kontrak §3–§4, dan plan S05.

Findings:

- id: F1
  severity: high
  path: apps/api/src/modules/application/inventory/rm/stock/import/bulk/bulk.upsert.ts:126
  evidence: Import hanya melakukan upsert pada periodMonth. Implementasi FG pada path inventory/fg/stock/import/bulk/bulk.upsert.ts:126 memiliki perilaku sama. Contoh: saldo September 10 dan Oktober 4; import September menjadi 12 menghasilkan September 12, tetapi Oktober tetap 4. Delta +2 tidak diteruskan. Ini melanggar propagasi kondisi pada spec §7 dan verifikasi propagasi periode S05. Test import baru hanya memeriksa saldo bulan tujuan.
  fix: Hitung delta saldo absolut di bawah lock. Terapkan delta pada snapshot berikutnya untuk kondisi yang sama dalam satu transaksi. Tolak hasil negatif. Tambahkan test backdate RM/FG, rollback, dan kondisi lain yang tetap.

- id: F2
  severity: high
  path: apps/api/src/modules/application/warehouse/warehouse.service.ts:159
  evidence: Lock warehouse tidak dipakai oleh semua writer stok. Adjust RM membaca warehouse tanpa lock pada inventory/rm/stock/stock.service.ts:444. Ledger hanya mengunci item induk dan saldo. Skenario: adjust membaca STANDARD pada gudang kosong; update warehouse memeriksa histori kosong, lalu mengubah role menjadi QC_INCOMING; adjust kemudian memposting GOOD. Kedua transaksi dapat berhasil. Saldo QC berubah melalui adjustment umum. Worker import juga memeriksa role sebelum transaksi bulk, tanpa lock warehouse.
  fix: Gunakan lock warehouse bersama pada perubahan role dan semua writer terkait. Periksa kembali role sesudah lock diperoleh. Pertahankan urutan lock yang konsisten. Tambahkan test terkontrol untuk race perubahan role dengan adjustment dan import.

- id: F3
  severity: medium
  path: apps/api/src/modules/application/inventory/fg/stock/reject/reject.service.ts:252
  evidence: Replay hanya diperiksa sebelum transaksi. Dua reversal identik dapat sama-sama melewati lookup awal. Setelah transaksi pertama commit, transaksi kedua memperoleh lock lalu mengembalikan STALE_VERSION, bukan replay. Upload attachment memiliki pola sama pada baris 384. Adjustment RM/FG juga dapat gagal: dua OUT identik sebesar seluruh saldo melewati lookup awal; request kedua mendapat STOCK_INSUFFICIENT sebelum mencapai unique idempotency. Catch pada inventory/rm/stock/stock.service.ts:491 langsung meneruskan AppError. Test adjustment bersamaan memakai IN, sehingga tidak mencakup kasus ini.
  fix: Serialkan request berdasarkan scope/key, atau periksa replay kembali sesudah lock sebelum pemeriksaan versi dan saldo. Terapkan pada reversal, upload, serta adjustment RM/FG. Tambahkan test request identik bersamaan dengan OUT seluruh saldo dan expected_version yang sama.

Coverage: Memeriksa instruksi repository, spec penuh, kontrak §2–§6 dan §12, plan S01–S08R serta Amendment A1. Memeriksa file produksi dan perubahan test dalam diff BE: ledger/file helper, stok RM/FG/outlet, forecast/materials, import preview/worker/bulk, reject, dokumen kondisi, Warehouse, PO, receipt, dan adapter term-document. Memeriksa schema Prisma, migration S01 dari cdbb4d5a, migration index, test migration, bridge ledger 1–52, security evidence, dan laporan builder. Pemeriksaan mencakup ST-01–ST-13 dan ST-15 bagian BE, permission non-system, SQL, transaksi, carry-forward, idempotency, serta lampiran.

Limitations: Tidak menjalankan test atau gate sesuai instruksi. Skenario race berasal dari penelusuran kode, bukan reproduksi runtime. Data produksi dan verifikasi komposisi saldo lama tidak tersedia. Track FE, ST-14, dan bagian UI ST-12 tidak direview. Hasil test builder tidak dianggap sebagai verifikasi independen.
```

## Disposition (coordinator, receiving-code-review)

- F1 (high) — Rejected with evidence and a user decision. Baseline `main:apps/api/src/modules/application/inventory/rm/stock/import/bulk/bulk.upsert.ts` writes only the target-month snapshot ("Stock Opname"); it never propagated to later months. The user decided on 2026-10-16 to keep this: an import is the count for the target month only, so the result does not depend on the import order of several months. Spec §7.1 now states it. The fix dispatch adds a test that locks this behavior.
- F2 (high) — Accepted. Verified: the role change locks the warehouse, but the adjust and import writers read the role without a shared lock, so a role change and a GOOD posting can both commit.
- F3 (medium) — Accepted. Verified against contract §4 ("Pilih replay idempotent sebelum memutuskan bahwa version request sudah usang"): the replay lookup runs only before the transaction, so a concurrent identical request can get STALE_VERSION or STOCK_INSUFFICIENT instead of the replay.
