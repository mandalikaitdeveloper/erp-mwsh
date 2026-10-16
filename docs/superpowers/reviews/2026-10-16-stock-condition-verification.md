# Verification Report: Kondisi Stok dan Reject FG

Plan: [stock condition plan](../plans/2026-10-16-inventory-stock-condition-plan.md).
Spec: [stock condition design](../specs/2026-10-16-inventory-stock-condition-design.md).
Kontrak: [QC stock contract](../contracts/2026-10-16-qc-stock-contract.md).

Report ini mencatat evidence eksekusi per task. Report ini tidak mengklaim status Ready for PR.

## S00 — Preflight, baseline, dan inventarisasi stok

### Konteks eksekusi

| Item | Nilai |
| --- | --- |
| Owner | BE executor claude:claude-opus-5-5 (Orca worker, task task_111dda7b423e, dispatch ctx_5449fde19ed1) |
| Execution mode | 1 (FULL), executor orchestrated-pipeline |
| Worktree | /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/QC-Incoming (linked worktree, bukan submodule) |
| Branch | feature/qc-incoming-po |
| Base commit task | 75f14462 |
| Merge-base dengan main | 787097ed |
| Runtime | Bun 1.3.14; `bun run check:bun` → exit 0, sesuai packageManager bun@1.3.14 |
| git status awal | bersih; tidak ada perubahan pengguna yang perlu disimpan |

### Test slot

| Owner | PostgreSQL | Redis db | Scope | Released |
| --- | --- | --- | --- | --- |
| BE executor (Orca terminal term_c9c04900-0fba-43d2-bc08-2dcfec248920) | flamboyan_stock_test (localhost:5432) | 4 | baseline S00, migration test S01, Prisma CLI S01 | dilepas pada akhir S02 |

- apps/api/.env.test menunjuk database flamboyan_stock_test dan REDIS_DB 4. Credential tidak dicetak.
- apps/api tidak memiliki file .env development pada worktree ini.
- `current_database()` mengembalikan flamboyan_stock_test.
- `_prisma_migrations` berisi 92 migration selesai, sama dengan 92 folder migration. Migration terakhir 20261015110000_integration_clients. Tidak ada migration gagal atau rolled back.
- Redis db 4 kosong (`dbsize` 0) saat preflight.
- Backup sebelum S01: pg_dump format custom dari flamboyan_stock_test, disimpan di scratchpad worker (sha256 prefix 482fbf10c4cf4130). Backup ini hanya untuk target test disposable.

### Saldo historis

Pembacaan read-only (`default_transaction_read_only = on`) pada flamboyan_stock_test:

| Tabel | Row | Total qty |
| --- | --- | --- |
| rm_stocks | 0 | 0 |
| fg_stocks | 0 | 0 |
| stock_movements | 0 | 0 |

- Target test tidak memiliki saldo historis. Data ini tidak dapat membuktikan komposisi GOOD/HOLD/REJECT saldo lama.
- Worker tidak membaca dan tidak menulis database development atau production.
- Spec §8 menyatakan pengguna belum mengonfirmasi bahwa saldo lama seluruhnya GOOD.
- Pada target test, migration S01 mengisi row yang ada menjadi GOOD sesuai plan.
- **Deploy production migration S01 diblokir sampai pemilik stok memverifikasi komposisi saldo lama (cutover S10).**

### Migration order

- Migration terakhir pada baseline: 20261015110000_integration_clients.
- Nama S01 yang dicadangkan: 20261016043000_inventory_stock_condition.
- Nama S01 berada sesudah migration terakhir. Dependency migration pada plan tidak perlu revisi.

### Inventarisasi reader dan writer stok

Command (cwd root):

    rg -n 'rm_stocks|fg_stocks|rMStock|fGStock|rm_stock_period_unique|fg_stock_period_unique' apps/api packages/shared apps/web

Hasil: 266 baris. packages/shared dan apps/web tidak memiliki hit.

#### Source production dan schema

| Path:line | Jenis | Target kondisi | Pemilik task |
| --- | --- | --- | --- |
| apps/api/prisma/schema.prisma:376,778,884-919 | model FGStock/RMStock, relation, unique `*_stock_period_unique` | stock_condition dan unique baru | S01 |
| apps/api/src/modules/application/inventory/rm/stock/stock.service.ts:83,90 | reader saldo terakhir (raw SQL) | per kondisi | S04 |
| apps/api/src/modules/application/inventory/rm/stock/stock.service.ts:191,233,318 | reader list/summary | fisik = jumlah kondisi; available = GOOD di STANDARD | S04 |
| apps/api/src/modules/application/inventory/rm/stock/stock.service.ts:392-394 | writer adjust (`upsert` rm_stock_period_unique) | GOOD eksplisit; idempotency | S05 |
| apps/api/src/modules/application/inventory/fg/stock/stock.service.ts:79,86 | reader saldo terakhir (raw SQL) | per kondisi | S04 |
| apps/api/src/modules/application/inventory/fg/stock/stock.service.ts:193,234,326 | reader list/summary | fisik = GOOD + REJECT; available = GOOD | S04 |
| apps/api/src/modules/application/inventory/fg/stock/stock.service.ts:407-409 | writer adjust (`upsert` fg_stock_period_unique) | GOOD eksplisit; idempotency | S05 |
| apps/api/src/modules/application/inventory/rm/stock/import/bulk/bulk.upsert.ts:29,36,56,123-125 | writer import (raw SQL dan upsert) | kondisi dari kolom CONDITION | S05 |
| apps/api/src/modules/application/inventory/fg/stock/import/bulk/bulk.upsert.ts:29,36,56,123-125 | writer import (raw SQL dan upsert) | kondisi dari kolom CONDITION | S05 |
| apps/api/src/modules/application/outlet/stock/stock.service.ts:58,118 | reader outlet (DISTINCT ON fg_stocks) | snapshot per lokasi dan kondisi | S04 |
| apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts:425,438,475,500-506,836,845,932-933,954 | writer/reader receipt dan reversal (raw SQL `ON CONFLICT`, upsert) | GOOD pada lokasi receipt | S05 |
| apps/api/src/modules/application/forecast/internal/forecast.stock.shared.ts:6,22 | reader opening FG | GOOD saja, semua lokasi baseline | S04 |
| apps/api/src/modules/application/forecast/internal/forecast.mutation.shared.ts:531 | reader DISTINCT ON fg_stocks | GOOD saja | S04 |
| apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:536,721 | reader groupBy rMStock | GOOD di gudang STANDARD | S04 |
| apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts:612 | reader groupBy rMStock | GOOD di gudang STANDARD | S04 |
| apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mutation.shared.ts:206,350 | reader aggregate rMStock | GOOD di gudang STANDARD | S04 |
| apps/api/src/modules/application/forecast/recipe/materials/materials.service.ts:77 | reader aggregate rMStock | GOOD di gudang STANDARD | S04 |
| apps/api/src/modules/application/forecast/internal/forecast.db.shared.ts:9,35 | type alias `Pick<PrismaClient, "fGStock">` | tidak membaca data; tidak perlu perubahan | tidak ada (bukan reader) |
| apps/api/src/modules/application/forecast/rm/internal/rm-forecast.db.shared.ts:8,24,41 | type alias `Pick<PrismaClient, "rMStock" \| "fGStock">` | tidak membaca data; tidak perlu perubahan | tidak ada (bukan reader) |
| apps/api/prisma/seed.ts:447,463 | writer seed `createMany` tanpa kondisi | GOOD melalui default kolom | tidak ada di plan; lihat catatan |

#### Migration historis

| Path | Catatan |
| --- | --- |
| apps/api/prisma/migrations/20260718043703_stock_fg_rm_init/migration.sql | histori; tidak diubah |
| apps/api/prisma/migrations/20260720000001_add_stock_period_month/migration.sql | histori; tidak diubah |
| apps/api/prisma/migrations/20260721092900_add_fg_issuance/migration.sql | histori; tidak diubah |

#### Dokumentasi module

| Path | Pemilik task |
| --- | --- |
| apps/api/docs/application/inventory/rm/stock/README.md | dokumentasi aktual S09 (plan S09 tidak mencantumkan file ini; coordinator menentukan) |
| apps/api/docs/application/inventory/fg/stock/README.md | sama |
| apps/api/docs/application/outlet/stock/README.md | sama |

#### Test

| Path | Pemakaian | Pemilik task |
| --- | --- | --- |
| apps/api/src/test/setup.ts:35-36 | reset `deleteMany` | S01 |
| apps/api/src/test/inventory/rm/stock/stock.service.test.ts | fixture create, findUnique rm_stock_period_unique | S04, S05 |
| apps/api/src/test/inventory/fg/stock/stock.service.test.ts | fixture create, findUnique fg_stock_period_unique | S04, S05 |
| apps/api/src/test/outlet/stock/stock.service.test.ts | fixture createMany | S04 |
| apps/api/src/test/forecast/forecast.service.test.ts | fixture create/createMany | S04 |
| apps/api/src/test/forecast/forecast.stock.shared.test.ts | fixture create/createMany | S04 |
| apps/api/src/test/forecast/rm/rm-forecast.mutation.shared.test.ts | stub `rMStock.aggregate` | S04 |
| apps/api/src/test/forecast/recipe/materials.service.test.ts | fixture create/updateMany | S04 |
| apps/api/src/test/inventory/rm/stock/import/bulk.test.ts | fixture dan assertion bulk | S05 |
| apps/api/src/test/inventory/fg/stock/import/bulk.test.ts | fixture dan assertion bulk | S05 |
| apps/api/src/test/inventory/rm/stock/import/service.test.ts | cleanup | S05 |
| apps/api/src/test/inventory/fg/stock/import/service.test.ts | cleanup | S05 |
| apps/api/src/test/inventory/rm/stock/stock.routes.test.ts | cleanup | S05 |
| apps/api/src/test/inventory/fg/stock/stock.routes.test.ts | cleanup | S05 |
| apps/api/src/test/purchase/receipt/receipt.service.test.ts | fixture, findUniqueOrThrow rm_stock_period_unique | S05 |
| apps/api/src/test/forecast/forecast.finalized-freeze.test.ts | fixture create | tidak ada di plan; create tanpa kondisi tetap valid melalui default GOOD |
| apps/api/src/test/forecast/forecast.percentage.service.test.ts | fixture create | sama |
| apps/api/src/test/forecast/forecast.routes.test.ts | cleanup | sama |
| apps/api/src/test/forecast/recipe/materials.routes.test.ts | fixture create | sama |
| apps/api/src/test/forecast/recipe/recipe-bom.shared.test.ts | fixture create | sama |
| apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts | cleanup | sama |
| apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts | cleanup | sama |
| apps/api/src/test/forecast/rm/rm-planning.read.test.ts | fixture create/updateMany | sama |
| apps/api/src/test/forecast/rm/rm-planning.source.test.ts | fixture create | sama |
| apps/api/src/test/forecast/settings/forecast-growth.seed.test.ts | reader seed | sama |
| apps/api/src/test/purchase/po/po.service.test.ts | cleanup | sama |
| apps/api/src/test/purchase/receipt/receipt.fixtures.ts | fixture createMany | sama |
| apps/api/src/test/purchase/receipt/receipt.routes.test.ts | reader assertion | sama |

#### Catatan inventarisasi

- Semua reader forecast/material yang ditemukan sudah tercantum pada S04. Tidak ada reader di luar daftar S04.
- `forecast.db.shared.ts` dan `rm-forecast.db.shared.ts` hanya mendefinisikan tipe delegate. File tersebut tidak membaca saldo.
- `prisma/seed.ts` dan beberapa test fixture tidak memiliki pemilik task. Keduanya memakai `create`/`createMany` tanpa kondisi.
- S01 memberi kolom stock_condition default GOOD. Dengan default ini, writer tersebut tetap valid dan membuat row GOOD.
- Writer production tetap wajib menulis kondisi eksplisit (S05). Compound unique baru mewajibkan stock_condition pada setiap upsert.
- `resetDatabase()` pada baseline tidak menghapus stock_movements. S01 menambah reset tabel dokumen baru sesuai urutan FK.

### Baseline test

| Cwd | Command | Exit | Hasil | Log |
| --- | --- | --- | --- | --- |
| root | `bun run check:bun` | 0 | Bun 1.3.14 sesuai packageManager | terminal |
| apps/api | `NODE_ENV=test bun test --serial src/test/inventory/rm/stock/stock.service.test.ts src/test/inventory/fg/stock/stock.service.test.ts src/test/outlet/stock/stock.service.test.ts` | 0 | 41 pass, 0 fail | .superpowers/pipeline/reports/logs/s00-baseline-api.log |
| packages/shared | `bun test src/outlet/stock/stock.schema.test.ts src/purchase/receipt/receipt.schema.test.ts` | 0 | 12 pass, 0 fail | .superpowers/pipeline/reports/logs/s00-baseline-shared.log |
| packages/shared | `bun run gate` | 0 | conventions, tsc, 714 pass | .superpowers/pipeline/reports/logs/s00-baseline-shared-gate.log |
| apps/api | `bun run typecheck` | 0 | tanpa error | .superpowers/pipeline/reports/logs/s00-baseline-api-typecheck.log |
| root | `bun scripts/check-parity.ts --strict` | 0 | enum-parity 0, module-parity 0 | .superpowers/pipeline/reports/logs/s00-baseline-parity.log |
| apps/web | `bun run typecheck` (tanpa turbo) | 2 | 30 error, semua pada `../api/src/**` | .superpowers/pipeline/reports/logs/s00-baseline-web-typecheck.log |
| apps/api | `NODE_ENV=test bun run test:migration` | 1 | 37 pass, 2 fail (environment guard) | .superpowers/pipeline/reports/logs/s00-baseline-migration.log |

Catatan baseline:

- Typecheck apps/web tanpa turbo membaca source `../api/src` karena `apps/api/dist/rpc.d.ts` belum ada. Flag strict apps/web menghasilkan 30 error TS6133/TS6196/TS1484 pada file api. Error ini sudah ada sebelum perubahan.
- Pre-commit menjalankan `turbo run check --filter=...[HEAD]`. Filter ini juga memilih dependent package. Perubahan apps/api atau packages/shared menjalankan `@erp/api#build` (`prisma generate` dan `tsc -p tsconfig.build.json`) lalu `@erp/web#check`.
- Dua file migration test menolak flamboyan_stock_test karena guard nama database:
  - apps/api/src/test/migration/purchase-index-plans.test.ts — not run: DB-name guard allowlist (flamboyan_test / purchase_hardening_test only); pending coordinator verification before PR.
  - apps/api/src/test/migration/purchase-database-contract.test.ts — not run: DB-name guard allowlist (flamboyan_test / purchase_hardening_test only); pending coordinator verification before PR.
  - Pesan refusal: `Refusing migration test: require the approved local flamboyan_test or CI purchase_hardening_test database`.
- Coordinator memilih opsi A: gate test:migration S01 memakai semua file src/test/migration/ kecuali dua file tersebut.
