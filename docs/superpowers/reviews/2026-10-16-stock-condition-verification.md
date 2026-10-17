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

## S01 — Database kondisi dan dokumen stok

Status: selesai. Di-commit bersama S02 dan S02B dalam satu commit kontrak (lihat "Contract commit").

### Perubahan

- apps/api/prisma/schema.prisma:
  - Enum baru: StockCondition (GOOD, HOLD, REJECT), WarehouseStockRole (STANDARD, QC_INCOMING), MovementLocationType (WAREHOUSE, OUTLET), ConditionDocumentStatus (POSTED, REVERSED), ConditionDocumentOperation (RECLASSIFY, REVERSAL).
  - RMStock/FGStock: stock_condition default GOOD; unique `rm_stock_period_unique`/`fg_stock_period_unique` menjadi item/location_id/stock_condition/period_month; index period_month/location_id/stock_condition/item.
  - StockMovement: stock_condition default GOOD, posting_group_id, condition_document_id (FK), idempotency_scope, idempotency_key, request_hash (Step 3b), unique (idempotency_scope, idempotency_key), index posting_group_id dan condition_document_id.
  - Warehouse: stock_role default STANDARD, index stock_role.
  - Model baru StockConditionDocument dan StockDocumentAttachment (tombstone, idempotency upload/delete).
- apps/api/prisma/migrations/20261016043000_inventory_stock_condition/migration.sql: SQL dari `prisma migrate diff` ditambah CHECK constraint.
- apps/api/src/test/setup.ts: reset attachment, movement dokumen, reversal, lalu dokumen (urutan FK RESTRICT).
- packages/shared/src/enums.ts: array StockCondition, WarehouseStockRole, ConditionDocumentStatus, ConditionDocumentOperation untuk enum parity.

CHECK constraint: rm_stocks_qty_nonnegative_check, fg_stocks_qty_nonnegative_check, fg_stocks_condition_check (FG tanpa HOLD), stock_movements_fg_condition_check, warehouses_qc_incoming_type_check, stock_condition_documents_{version_positive, qty_positive, conditions, fg_condition, fg_qty_integer, reversal}_check, stock_document_attachments_size_check (1–52.428.800 byte).

### Keputusan desain

- stock_condition memakai default GOOD pada database. Default ini mengisi row legacy dan menjaga `prisma/seed.ts` serta fixture test tanpa pemilik tetap valid.
- Writer production tetap wajib menulis kondisi eksplisit (S05). Compound unique baru mewajibkan stock_condition pada setiap upsert.
- Dua DROP INDEX dari `prisma migrate diff` tidak dimasukkan: supplier_materials_one_preferred_per_rm dan units_name_trgm_idx. Keduanya index raw-SQL lama yang tidak dimodelkan di schema.prisma (drift baseline).

### Evidence

| Cwd | Command | Exit | Hasil | Log |
| --- | --- | --- | --- | --- |
| apps/api | `NODE_ENV=test bun test --serial src/test/migration/stock-condition.migration.test.ts` (RED) | 1 | 0 pass, 4 fail: kolom/constraint tidak ada, file migration ENOENT | logs/s01-red-migration.log |
| apps/api | `NODE_ENV=test DATABASE_URL=<flamboyan_stock_test> bunx prisma migrate deploy` (percobaan 1) | 1 | `cannot drop index ... because constraint ... requires it` | logs/s01-migrate-deploy.log (ditimpa percobaan 2) |
| apps/api | `psql: DROP SCHEMA public CASCADE; CREATE SCHEMA public` lalu `pg_restore` backup pre-S01 | 0 | 92 migration, tanpa tipe sisa; recovery melalui backup terbukti | logs/s01-restore-1.log |
| apps/api | test bagian legacy data sebelum deploy ulang | 0 | 1 pass | logs/s01-legacy-precheck.log |
| apps/api | `bunx prisma migrate deploy` (percobaan 2, DATABASE_URL eksplisit) | 0 | migration diterapkan; 93 migration | logs/s01-migrate-deploy.log |
| apps/api | `bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma` | 0 | sisa hanya dua DROP INDEX drift baseline | terminal |
| apps/api | `bunx prisma validate` | 0 | valid | logs/s01-prisma-validate.log |
| apps/api | `bunx prisma generate` | 0 | client dibuat | logs/s01-prisma-generate.log |
| apps/api | `NODE_ENV=test bun test --serial` 16 file src/test/migration/ (tanpa 2 file guard) (GREEN) | 0 | 41 pass, 0 fail | logs/s01-green-migration.log |
| apps/api | `bun run check:conventions` | 0 | 0 error, 0 warn | logs/s01-api-conventions.log |
| apps/api | `bun run check:arch` | 0 | 21 pass | logs/s01-api-arch.log |
| packages/shared | `bun run check` | 0 | 0 error | logs/s01-shared-check.log |
| root | `bun scripts/check-parity.ts --strict` | 0 | 0 error | terminal |
| root | `bunx turbo run check --filter=...[HEAD]` (simulasi hook) | 2 | `@erp/api#build` gagal, 5 TS2741 | logs/s01-hook-check-affected.log |

- Kegagalan deploy pertama: unique lama adalah table constraint, bukan index. SQL diperbaiki menjadi `ALTER TABLE ... DROP CONSTRAINT`. DDL legacy test juga diperbaiki agar sama dengan baseline.
- ST-01: FG HOLD ditolak pada fg_stocks, stock_movements, dan stock_condition_documents (23514). RM GOOD/HOLD/REJECT pada key yang sama diterima.
- ST-11: total qty dan qty_before per barang/lokasi/periode sama sebelum dan sesudah migration pada fixture legacy (5 row RM, 4 row FG, 3 movement). Target test berisi 0 row sebelum dan sesudah.
- Step 3b RED: dua movement dengan scope/key sama ditolak (23505); dua movement legacy tanpa key diterima.

### Regresi runtime sebelum bridge (diselesaikan oleh S02B)

`NODE_ENV=test bun test --serial` tiga suite stok S00 sesudah S01: 18 pass, 11 fail (logs/s01-post-api-stock.log).

- 10 test adjust RM/FG gagal: upsert memakai compound key lama tanpa stock_condition (S05).
- outlet/stock/stock.service.test.ts beforeAll gagal: fixture qty -3 melanggar fg_stocks_qty_nonnegative_check (S04).
- Test "reduces ... on OUT (allows negative)" bertentangan dengan guard saldo kontrak (S05).
- `resetDatabase()` dengan urutan baru berjalan tanpa error pada run ini.

### Risiko deploy

- Deploy production diblokir sampai pemilik stok memverifikasi komposisi saldo lama (spec §8, cutover S10).
- Baseline mengizinkan adjust OUT menjadi negatif. Periksa saldo negatif production sebelum deploy, karena CHECK qty >= 0 menggagalkan migration.

## S02 — Shared contract, kondisi, dan permission registry

Status: selesai. Di-commit bersama S01 dan S02B dalam satu commit kontrak (lihat "Contract commit").

### Perubahan

- enums.ts: RMStockCondition, FGStockCondition, enum schema dan DTO untuk kondisi, peran gudang, status, dan operasi dokumen.
- rbac/permissions.ts: inventory:fg-stock:reject, inventory:fg-stock:reverse-reject, inventory:stock-condition:read.
- inventory/stock-condition/stock-condition.schema.ts: primitif qty RM/FG (RM memakai ulang PurchaseQuantitySchema/PurchaseNonnegativeDecimalSchema), tanggal bisnis, reason, notes, slug, lokasi; Response/Query/Param dokumen kondisi (tanpa Request).
- inventory/fg/stock/reject/reject.schema.ts: Request (strict, tanpa stock_condition), Response (balances good/reject), Query, Param.
- inventory/document-attachment/document-attachment.schema.ts: Request (strict), Response, Response download, Param; batas sama dengan term-document.
- rm/fg stock.schema.ts: good/hold/reject/physical/available pada list, lokasi, dan summary; filter stock_condition; adjust strict dengan idempotency_key UUID; response adjust dengan replayed.
- outlet/stock/stock.schema.ts: good/reject/physical/available pada summary, detail summary, dan item; total_qty/qty tetap fisik.
- rm/fg import.schema.ts: header CONDITION; RM GOOD/HOLD/REJECT, FG GOOD/REJECT; QTY minimal 0, RM dua desimal, FG integer.
- warehouse.schema.ts: stock_role pada Request/Response/Query dan helper `validateWarehouseStockRole`.

Zod 4.6.5 menolak `.partial()`/`.pick()` pada object dengan refinement. Base schema tetap tanpa refinement. Route memakai `.superRefine(validateWarehouseStockRole)` (S05).

### Evidence

| Cwd | Command | Exit | Hasil | Log |
| --- | --- | --- | --- | --- |
| packages/shared | `bun test` path S02 (RED) | 1 | 8 pass, 28 fail, 3 modul tidak ditemukan | logs/s02-red-shared.log |
| packages/shared | `bun test` path S02 (GREEN) | 0 | 70 pass, 0 fail, 9 file | logs/s02-green-shared.log |
| packages/shared | `bun run gate` | 0 | conventions 0 error, tsc lulus, 778 pass | logs/s02-shared-gate.log |
| root | `bun scripts/check-parity.ts --strict` | 0 | 0 error | logs/s02-parity.log |
| apps/api | `bun run check:conventions` | 0 | 0 error | logs/s02-api-conventions.log |
| apps/api | `bun run check:arch` | 0 | 21 pass | logs/s02-api-arch.log |
| apps/api | `bun run typecheck` (sebelum bridge) | 2 | 69 error di file consumer S04/S05 | logs/s02-api-typecheck.log |
| apps/web | `bun run typecheck` (sebelum bridge) | 2 | 8 error di file consumer S07/S08 | logs/s02-web-typecheck-fresh-dist.log |
| root | `git add` S01+S02, `bunx turbo run check --filter=...[HEAD]`, `git reset` | 2 | `@erp/api#build` gagal, 15 error source | logs/s02-hook-check-affected.log |

## Blocker commit P1 (diselesaikan oleh Amendment A1)

- Job pre-commit check-affected menjalankan `turbo run check --filter=...[HEAD]`. Filter memilih dependent package, sehingga perubahan apps/api atau packages/shared menjalankan `@erp/web#check`.
- Turbo `dependsOn ^build` menjalankan `@erp/api#build` (`prisma generate` dan `tsc -p tsconfig.build.json`). tsc gagal pada file consumer milik S04/S05.
- Worker tidak memakai `--no-verify` dan tidak mengubah file di luar ownership. Coordinator memilih opsi C: S01 dan S02 tetap tidak di-commit.
- Amendment A1 (review r6 APPROVED) menambah S02B compile bridge. Commit kontrak memakai hook normal.

## S02B — Compile bridge untuk commit kontrak

Status: selesai. Dispatch ctx_47efbd8561a6, base fb4151ac. Bridge ledger: [stock condition bridge ledger](2026-10-16-stock-condition-bridge-ledger.md).

### Perubahan

- Source api: stock_condition GOOD pada compound key dan raw SQL writer/reader stok, receipt, dan reversal (Langkah 1).
- Response stok RM/FG/outlet: good = qty, hold = 0, reject = 0, physical = qty, available = qty (Langkah 2).
- Adjust RM/FG: `replayed: false`; idempotency_key diterima tanpa replay (Langkah 3).
- Preview import RM/FG: condition diteruskan; HOLD/REJECT diberi error `CONDITION <nilai> belum didukung`. File tanpa header CONDITION dibaca sebagai GOOD sampai S05 (Langkah 4).
- Warehouse service mengembalikan stock_role dari database (Langkah 5).
- Test fixture dan payload untuk bentuk kontrak baru; tiga test dengan saldo negatif diubah ke perilaku spec (Langkah 6).
- Perluasan ownership dari coordinator: apps/api/src/test/warehouse/warehouse.schema.test.ts, apps/web/src/test/warehouse/warehouse.schema.test.ts, apps/api/src/test/forecast/recipe/materials.service.test.ts, dan kedua adjust-dialog.tsx RM/FG (key idempotency per dialog open).

### Evidence

| Cwd | Command | Exit | Hasil | Log |
| --- | --- | --- | --- | --- |
| apps/api | `bun run typecheck` | 0 | 0 error | terminal |
| apps/web | `bun run typecheck` | 0 | 0 error | logs/s02b-web-typecheck.log |
| apps/api | `NODE_ENV=test bun test --serial --timeout 60000 src/test/inventory src/test/outlet/stock src/test/purchase/receipt src/test/warehouse` (sebelum fix warehouse.schema.test) | 1 | 1028 pass, 2 fail (fixture tanpa stock_role) | logs/s02b-api-tests.log (ditimpa) |
| apps/api | command yang sama sesudah fix | 0 | 1031 pass, 0 fail | logs/s02b-api-tests.log |
| apps/api | `NODE_ENV=test bun test --serial` 16 file src/test/migration/ (tanpa 2 file guard) | 0 | 41 pass | logs/s02b-migration.log |
| apps/api | `bun run check:conventions` / `bun run check:arch` | 0 / 0 | 0 error / 21 pass | logs/s02b-api-conventions.log, logs/s02b-api-arch.log |
| apps/api | `NODE_ENV=test bun run test` (suite penuh, sekali) | 1 | 3359 pass, 4 fail | logs/s02b-api-full.log |
| apps/api | `NODE_ENV=test bun test --serial src/test/forecast/recipe/materials.service.test.ts` sesudah fix | 0 | 12 pass | logs/s02b-materials.log |
| apps/web | `bunx vitest run src/test/inventory src/test/warehouse` (sebelum fix warehouse.schema.test) | 1 | 433 pass, 1 fail | logs/s02b-web-vitest.log (ditimpa) |
| apps/web | command yang sama sesudah fix | 0 | 434 pass | logs/s02b-web-vitest.log |
| apps/web | `bunx vitest run` dua adjust-dialog.test.tsx | 0 | 2 pass | logs/s02b-web-adjust-dialog.log |
| apps/web | `bun run test:ui` | 0 | 1038 pass, 144 file | logs/s02b-web-test-ui.log |
| packages/shared | `bun run gate` | 0 | 0 error, 778 pass | logs/s02b-shared-gate.log |
| root | `bun scripts/check-parity.ts --strict` | 0 | 0 error | logs/s02b-parity.log |

Suite api penuh — 4 fail sebelum fix materials:
- forecast/recipe/materials.service.test.ts:287: fixture qty -2 melanggar rm_stocks_qty_nonnegative_check. Diperbaiki ke perilaku spec (ledger, pengganti S04).
- forecast/settings/forecast-growth.seed.test.ts (2 test): environment failure slot flamboyan_stock_test. Guard seed menolak database tanpa SEED_TARGET_DB. Bukan akibat perubahan ini.
- master/charge-category/charge-category.seed.test.ts (1 test): environment failure. Slot tidak di-seed, sehingga posisi staff-purchasing tidak ada. Bukan akibat perubahan ini.
- Coordinator menangani tiga environment failure tersebut sebelum P4.

### Test migration yang masih pending

- apps/api/src/test/migration/purchase-index-plans.test.ts dan apps/api/src/test/migration/purchase-database-contract.test.ts tidak dijalankan.
- Penyebab: allowlist nama database (flamboyan_test / purchase_hardening_test).
- Status: pending verifikasi coordinator sebelum PR, dilacak di GitHub issue #131.

## Contract commit

- Commit S01, S02, dan S02B digabung menjadi satu commit kontrak.
- Alasan: hook pre-commit memeriksa working tree, bukan snapshot staged. Snapshot S01 atau S02 tanpa bridge tidak compile (bukti P1: logs/s01-hook-check-affected.log, logs/s02-hook-check-affected.log).
- **Contract SHA: cdbb4d5a** (cdbb4d5a9319a12d31167c34600f8b41448f64a5), `feat(inventory): add stock condition contract with compile bridge`.
- Hook pre-commit lulus normal: parity dan check-affected (4 task: @erp/api#build, @erp/api#check, @erp/shared#check, @erp/web#check). commit-msg lulus. Log: .superpowers/pipeline/reports/logs/s02b-commit.log.
- Commit dokumentasi ini hanya mencatat SHA. Commit ini tidak mengubah kontrak; fork FE memakai contract SHA di atas.

## Test slot

- P1: slot flamboyan_stock_test / Redis 4 dilepas pada akhir S02.
- P1B (ctx_47efbd8561a6): slot ditugaskan ulang ke BE executor, lalu dilepas sesudah commit kontrak. Tidak ada runner aktif.
- Database berisi 93 migration, termasuk 20261016043000.
- Jika migration berubah, pulihkan backup pre-S01 lebih dahulu (scratchpad worker, sha256 prefix 482fbf10c4cf4130).

## S09 — Dokumentasi aktual, Postman, UIT, dan evidence security (Langkah 1–3 dan 5)

Langkah 4 (root gate dan review seluruh branch) milik coordinator dan tidak termasuk bagian ini.

### Konteks eksekusi

| Item | Nilai |
| --- | --- |
| Owner | BE worker claude:claude-opus-5-5 (Orca, task task_2a776ceae320, dispatch ctx_3dd6f3b72c17) |
| Execution mode | 1 (FULL); hanya dokumentasi, tanpa perubahan kode aplikasi, test, packages/shared, atau apps/web |
| Worktree / branch | QC-Incoming / feature/qc-incoming-po, HEAD awal 56bfcb7e |
| Sumber FE (read-only) | QC-Incoming-FE / feature/qc-incoming-po-fe, commit 7caee011 (bergerak dari 159eabb5 selama S09; dokumen memakai 7caee011) |
| Test slot | flamboyan_stock_test / Redis db 4, ditugaskan ke worker ini untuk launch ini |

### Perubahan

- Dibuat: apps/api/docs/application/inventory/stock-condition/README.md dan frontend-integration.md.
- Dibuat: apps/api/docs/application/inventory/fg/stock/reject/README.md dan frontend-integration.md.
- Dibuat: docs/testing/inventory-stock-condition-fe-uit.md (U01–U30, actor A1–A6, fixture, Network proof, viewport, cleanup, risiko mutasi).
- Diubah: apps/api/docs/DATABASE.md. Lima baris enum baru dan section Stock Condition (model, kolom, unique key, CHECK, index dari 20261016043000 dan 20261016050000).
- Diubah: Postman collection. Folder baru Inventory → Stock Condition (2 request) dan Inventory → FG → Stock → Reject (7 request). Enam variable baru. Body dan deskripsi Adjust FG/RM Stock diganti ke kontrak aktual (slug, idempotency_key). Root dan folder lain tidak diganti; diff hanya menghapus 4 baris lama tersebut.

### Verifikasi API nyata (Langkah 2)

API dijalankan lokal dari source worktree ini (`bun src/server.ts`, port 3999) dengan env slot eksplisit. Script `.superpowers/pipeline/s09/env.sh` menolak target selain flamboyan_stock_test di localhost.
Worker import hanya RM/FG stock import (tanpa bootstrap exchange rate). S3 memakai stub lokal (`s3-stub.ts`, port 9555); upload dan presign berjalan melalui kode API asli, objek hanya disimpan di memori stub.
Script `.superpowers/pipeline/s09/live-check.ts` membuat fixture, mengirim request, dan mem-parse body sukses dengan shared schema. Log lengkap: `.superpowers/pipeline/s09/logs/live-check.md`.

Hasil: 62 request, 0 mismatch status atau safeParse, 0 baris fixture tersisa.

| Endpoint | Status sukses dan shared schema (safeParse PASS) | Status error yang diverifikasi |
| --- | --- | --- |
| GET /inventory/stock-condition | 200 paginated(ResponseStockConditionSchema) | 401, 403, 422 |
| GET /inventory/stock-condition/:slug | 200 ResponseStockConditionSchema | 404 STOCK_DOCUMENT_NOT_FOUND |
| GET /inventory/fg/stock/rejects | 200 paginated(ResponseRejectFGSchema) | 403 (read tanpa reject) |
| POST /inventory/fg/stock/rejects | 201 dan 200 replay ResponseRejectFGSchema (gudang dan outlet) | 401, 403, 409 IDEMPOTENCY_CONFLICT, 400 STOCK_INSUFFICIENT, 422 tanpa key |
| GET /inventory/fg/stock/rejects/:slug | 200 ResponseRejectFGSchema | 404 |
| POST /inventory/fg/stock/rejects/:slug/reverse | 201 dan 200 replay ResponseRejectFGSchema | 403, 409 STALE_VERSION, 409 STOCK_DOCUMENT_REVERSED, 400 STOCK_DOCUMENT_STATE_INVALID |
| POST /inventory/fg/stock/rejects/:slug/attachments | 201 dan 200 replay ResponseDocumentAttachmentSchema | 409 STALE_VERSION, 400 DOCUMENT_FILE_INVALID |
| GET .../attachments/:attachment_slug/download | 200 ResponseDocumentAttachmentDownloadSchema | — |
| DELETE .../attachments/:attachment_slug | 200 ResponseDocumentAttachmentSchema (tombstone) | 403, 422 tanpa reason |
| POST /inventory/fg/stock/adjust | 201 replayed=false, 200 replayed=true, ResponseFGStockAdjustSchema | 422 tanpa key, 422 dengan stock_condition, 409 IDEMPOTENCY_CONFLICT |
| POST /inventory/rm/stock/adjust | 201 ResponseRMStockAdjustSchema | 400 WAREHOUSE_STOCK_ROLE_INVALID (QC_INCOMING) |
| GET /inventory/rm/stock, /summary | 200 ResponseRMStockListSchema, ResponseRMStockSummaryListSchema | — |
| GET /inventory/fg/stock, /summary | 200 ResponseFGStockListSchema, ResponseFGStockSummaryListSchema | 422 stock_condition=HOLD |
| POST /inventory/{rm,fg}/stock/import/preview | 201 ResponseRMStockImportSchema / ResponseFGStockImportSchema | 400 BAD_REQUEST format lama |
| GET /inventory/rm/stock/import/preview/:id | 200 ResponseRMStockImportSchema (count) | — |
| POST .../import/execute, GET .../import/status/:id | 202 dan 200; tidak ada shared Zod schema (type only), state completed | — |
| POST /warehouse, GET /warehouse | 201 ResponseWarehouseSchema, 200 paginated(ResponseWarehouseSchema) | 400 WAREHOUSE_STOCK_ROLE_INVALID |
| PUT /warehouse/:slug | — | 400 WAREHOUSE_STOCK_ROLE_LOCKED |
| GET /outlet/stock, /outlet/stock/:slug | 200 paginated(ResponseOutletStockSchema), ResponseOutletStockDetailSchema | — |

Catatan hasil saldo:
- RM: good 7 (seluruhnya di gudang QC), hold 3, reject 2, physical 12, available 0. GOOD QC tidak dihitung available; import QTY 0 menetapkan GOOD gudang RM ke 0.
- FG: good 58, reject 7, physical 65, available 58, total 65 sesudah reject, reverse, dan import REJECT.
- Request Postman memakai path dan body yang sama dengan live check. Collection tidak dijalankan dengan Newman.

### Command

| Cwd | Command | Exit | Hasil |
| --- | --- | --- | --- |
| apps/api | `bun ../../.superpowers/pipeline/s09/live-check.ts` (env slot) | 0 | 62 request, 0 mismatch, 0 fixture tersisa |
| apps/api | `bun ../../.superpowers/pipeline/s09/postman-upsert.ts` | 0 | 12 edit, 6 variable |
| apps/api | `bun run postman:validate` | 0 | JSON valid (409.3 KB) |
| root | `bun .superpowers/pipeline/s09/evidence-check.ts` | 0 | BE dan FE evidence PASS |
| root | `bun run check:security` | 1 | 0 code finding; 1 evidence error: frontend-security-review tidak ada di branch BE |
| root | `bun run check:workflow` | 0 | 0 error |
| root | `git diff --check` | 0 | bersih |

### Proses API dan test slot

- PID: API 57026, worker 57028, stub S3 57024. Tidak ada child process (`pgrep -P` kosong).
- Ketiga proses dihentikan dengan SIGTERM. Log API mencatat `Shutdown complete`. `ps`, `lsof` port 3999/9555, dan `pgrep` tidak menemukan proses tersisa.
- Database: semua tabel fixture kembali ke 0 baris (documents, attachments, warehouses, finish_goods, raw_materials, outlets, movements, rm_stocks, fg_stocks, logging_activities).
- Redis db 4: 17 key BullMQ dari run ini dihapus; `dbsize` 0, sama dengan kondisi awal.
- Slot flamboyan_stock_test / Redis 4 dilepas pada akhir S09 Langkah 1–3 dan 5. Tidak ada runner aktif.

### Evidence security (Langkah 5)

- BE `docs/superpowers/reviews/2026-10-16-stock-condition-be-security-evidence.md`: Scope apps/api, Findings, Remediation, Re-review, `Status: PASS`, dan `backend-security-review`. Validator `validateEvidence` PASS.
- FE `QC-Incoming-FE/docs/superpowers/reviews/2026-10-16-stock-condition-fe-security-evidence.md`: Scope apps/web, field wajib lengkap, `Status: PASS`, dan `frontend-security-review`. Validator PASS. File ini tidak diedit oleh S09.
- `bun run check:security` pada branch BE gagal karena branch ini mengubah file apps/web (bridge S02B dan test) tanpa evidence FE. Evidence FE ada di branch FE. Jalankan ulang sesudah merge FE pada Langkah 4.
- Commit terakhir evidence FE adalah 3a6925e7 (review r1). Re-review evidence tersebut belum mencakup fix r2–r4 (d8bd89f3, 159eabb5, 7caee011).

### Pemetaan ST-01–ST-15

| ST | Bukti API (S09 live check dan test) | Kasus UIT |
| --- | --- | --- |
| ST-01 | RD-04 (FG HOLD 422), IMP-06 (FG HOLD invalid), RD-01; stock-condition.schema.test.ts | U02, U03, U22 |
| ST-02 | RJ-03, RD-05; reject.service.test.ts | U07 |
| ST-03 | RJ-03 gudang, RJ-07 outlet | U01, U08 |
| ST-04 | RJ-06 STOCK_INSUFFICIENT | U09 |
| ST-05 | ADJ-02..04, RJ-04/05, AT-02/03, RV-02/04 | U10, U13, U23, U24 |
| ST-06 | stock-ledger.test.ts (concurrency), reject.service.test.ts (concurrent identical) | API test saja |
| ST-07 | RV-03..06 | U11, U12 |
| ST-08 | RD-01 (available tanpa QC); stock-condition-availability.test.ts | U02 |
| ST-09 | stock-ledger.test.ts (periods) | API test saja |
| ST-10 | import service/bulk/worker test RM/FG | API test saja |
| ST-11 | stock-condition.migration.test.ts | API test saja |
| ST-12 | RJ-01/02/10, AT-06, RV-01, SC-01/02 (token non-system) | U05, U06, U12, U14, U15, U16 |
| ST-13 | RJ-03 (lokasi sama, tanpa transfer); reject.service.test.ts | U07 |
| ST-14 | Field physical/available pada RD-01, RD-05, RD-07, RD-08 | U01, U02, U04, U26–U29 |
| ST-15 | IMP-01..08, ADJ-08 | U20–U22 |

### Temuan untuk coordinator (tidak diperbaiki; di luar ownership S09)

- Dokumen lama apps/api/docs/application/inventory/{rm,fg}/stock/README.md dan {rm,fg}/import/README.md masih menjelaskan perilaku sebelum kondisi stok. README stock-condition §7 menyatakan prioritasnya.
- `validateWarehouseStockRole` tidak dipakai route warehouse; service mengembalikan 400 sesuai rule. Komentar schema menyebut route memakai superRefine.
- FE 7caee011: tanggal default dialog reject memakai zona waktu browser; placeholder pencarian riwayat menyebut "alasan" yang tidak dicari API; `deleteAttachment` tidak punya UI; body `reason` delete bersifat opsional di FE tetapi wajib di API.
- Browser UIT belum dijalankan.

## Integration B — Browser UIT, cutover S10, dan gate akhir

Status: **failed**. Browser UIT berhenti pada U30 Fail. Gate akhir S10 tidak dijalankan.

### Konteks eksekusi

| Item | Nilai |
| --- | --- |
| Owner | Worker claude:claude-opus-5-5 (Orca, task task_e27d58ba9748, dispatch ctx_f7cd322dff8a) |
| Execution mode | 1 (FULL), executor orchestrated-pipeline |
| Branch dan HEAD awal | feature/qc-incoming-po, ea1ac2f5 |
| Runtime | Bun 1.3.14, Python 3.14.3 + Playwright Chromium headless |

### Test slot

| Owner | PostgreSQL | Redis db | Scope | Released |
| --- | --- | --- | --- | --- |
| Worker Integration B (Orca terminal term_f5e371b1-d016-4e3b-bcf9-20a85758c930) | flamboyan_stock_test (localhost) | 4 | backup baseline, seed project, fixture UIT, API/worker/web lokal | Ya, 17 Oktober 2026 11:18 WIB |

- `DATABASE_URL` divalidasi sebelum seed, fixture, dan start server (`.superpowers/pipeline/int-b/env.sh`). Credential tidak dicetak.
- apps/api tidak memiliki file `.env` development; env.sh menolak run bila file itu ada.
- Tidak ada sesi lain pada flamboyan_stock_test saat mulai (`pg_stat_activity` kosong).
- Backup baseline sebelum seed: `pg_dump -Fc`, `pg_restore --list` 683 baris (file lokal `.superpowers/pipeline/int-b/slot-baseline.dump`, tidak di-commit).
- Sesudah run: fixture `UIT-SC-` dan aktor UIT dihapus. Hasil seed project tetap ada (fg_stocks 493 row, rm_stocks 790 row, stock_movements 0). Redis db 4: 9 key meta BullMQ dari API dihapus; `dbsize` 0.

### Langkah dan evidence

| Langkah | Command / aksi | Exit | Hasil |
| --- | --- | --- | --- |
| Item 1 | Edit `apps/api/docs/application/inventory/stock-condition/README.md` §7 | — | Link ke README dan frontend-integration RM/FG stock saat ini; import master-data dipisahkan dari import stok |
| Seed | `SEED_TARGET_DB=flamboyan_stock_test bun prisma/seed.ts` (cwd apps/api, env.sh) | 0 | `Seed complete.`; FG Stock 493 row, RM Stock 790 row |
| Rekonsiliasi | fixture JSON vs `fg_stocks`/`rm_stocks` per bulan | 0 | 0 selisih; semua row `GOOD`; 0 row `qty < 0` (cutover §2) |
| Fixture | `bun .superpowers/pipeline/int-b/fixtures.ts setup` | 0 | 6 posisi dan 6 user via API (201), 4 gudang via API (201), FG/RM/outlet dan saldo F2/F3 via `postStockEntries` |
| Server | API `bun src/server.ts` :3000, worker import, stub S3 :9555, web `bun run dev` :3001 | — | Health 200. Proxy Vite `/api` tidak meneruskan request; web dijalankan ulang dengan `VITE_API_URL=http://localhost:3000` |
| UIT read-only | `python3 uit.py` U01–U06, U14, U16, U26, U28 | 0 | Semua Pass sesudah 3 koreksi harness (teks uppercase CSS, POST refresh auth, cache query riwayat) |
| UIT U07 attempt 1 | `python3 uit.py` U07… | 0 | Fail: daftar `LOKASI` kosong; `GET /warehouse` dan `GET /outlet` 403. Tidak ada data ditulis. Coordinator memilih opsi B |
| Grant aktor | `PUT /rbac/positions/:id/permissions` untuk A2, A3, A4 | 0 | Tambah `warehouse:read`, `outlet:read` |
| UIT write | `python3 uit.py` U07–U10, U17–U19, U12, U15, U11, U13 | 0 | Semua Pass |
| UIT U30 | `python3 uit.py U30` | 0 | **Fail**: kontrol lampiran tidak ada pada urutan Tab |
| Cleanup | `fixtures.ts cleanup`, `fixtures.ts remove-actors` | 0 | Fixture dan aktor UIT 0 row |
| Shutdown | `kill` API 62004, worker 62005, stub 62003, `bun run dev` 66704, vite 66707 | — | Lihat bukti di bawah |

Hasil per kasus, screenshot, dan Network: [UIT Results](../../testing/inventory-stock-condition-fe-uit.md#results-17-october-2026). Screenshot: `docs/superpowers/reviews/assets/stock-condition-uit/`.

Ringkasan UIT: 21 Pass, 1 Fail (U30), 8 Not run (U20–U25, U27, U29).

### Bukti shutdown proses

- Process tree sebelum stop: API 62004, worker 62005, stub S3 62003 tanpa child; `bun run dev` 66704 dengan child vite 66707 tanpa grandchild.
- Sesudah `kill`: `ps -p 66707,66704,62004,62005,62003` exit 1; `lsof` listener 3000/3001/9555 exit 1; `pgrep` server/worker/stub/vite worktree exit 1; `pgrep` Chromium Playwright exit 1.
- api.log: `Shutting down server...`, `Shutdown complete`.

### Gate akhir (S10 Verification)

| Cwd | Command | Status |
| --- | --- | --- |
| packages/shared | `bun run gate` | Tidak dijalankan (berhenti sesudah U30 Fail) |
| apps/api | `bun run gate`, `bun run test`, `bun run test:migration` | Tidak dijalankan |
| apps/web | `bun run gate`, `bun run test:ui`, `bun run build` | Tidak dijalankan |
| root | `bun run check:workflow`, `bun run check:parity`, `bun run check:security`, `git diff --check 787097ed..HEAD` | Hanya check dokumentasi untuk commit Integration B (lihat report worker) |

Test migration Purchase yang dijaga guard tetap memakai hasil coordinator 16 Oktober 2026: 65 pass / 2 fail pre-existing (#139) / 3 skip di flamboyan_test.

### Temuan untuk coordinator

1. U30 (defect): `reject-dialog.tsx` merender input file dengan `className="hidden"` dan `<label>` sebagai kontrol. Lampiran tidak dapat dipilih dengan keyboard.
2. Dependensi izin: dialog reject dan adjust membutuhkan `warehouse:read` dan `outlet:read` untuk daftar lokasi (issue #111). Dicatat pada UIT dan reject frontend-integration.md.
3. Reader A1 mendapat 403 pada lookup opsi (`/warehouse`, `/outlet`, `/inventory/rm`); filter `Lokasi` kosong untuk reader.
4. Proxy Vite `/api` di dev server tidak meneruskan request pada run ini.
5. `apps/api/docs/application/inventory/fg/stock/reject/README.md:344` masih menyebut FG stock README sebagai "older scope document".
6. Dokumen cutover: [2026-10-16-stock-condition-cutover.md](2026-10-16-stock-condition-cutover.md). Gate deploy #131 (komposisi saldo lama, `qty < 0` production) masih terbuka.

## Integration C — Perbaikan U30 dan U24, UIT lanjutan, dan gate akhir S10

Status: **succeeded**. UIT final 30 Pass, 0 Fail, 0 Not run. Semua gate S10 exit 0 atau gagal karena issue pre-existing yang sudah dicatat.

### Konteks eksekusi

| Item | Nilai |
| --- | --- |
| Owner | Worker claude:claude-opus-5-5 (Orca, task task_28fbbc42e035, dispatch ctx_94f41935ceca) |
| Execution mode | 1 (FULL), executor orchestrated-pipeline |
| Branch dan HEAD awal | feature/qc-incoming-po, ad55d7d3 |
| Runtime | Bun 1.3.14, Python 3.14 + Playwright Chromium headless |

### Perbaikan (commit 89ab3f29)

| Item | File | RED | GREEN |
| --- | --- | --- | --- |
| U30 | `apps/web/src/features/inventory/fg/stock/reject/components/reject-dialog.tsx` | 3 test baru gagal: tidak ada `button` `Pilih File Dokumen` | `Button` fokus membuka input file tersembunyi lewat ref; 14/14 pass (folder reject) |
| U24 | `apps/web/src/features/inventory/{rm,fg}/stock/components/adjust-dialog.tsx` | 2 test baru gagal: pesan API 400 `WAREHOUSE_STOCK_ROLE_INVALID` tanpa `details` tidak tampil | Blok `serverError` seperti reject dialog; 9/9 pass (3 file adjust) |

Test: `apps/web/src/test/inventory/fg/stock/reject/reject-dialog.test.tsx`, `apps/web/src/test/inventory/stock-condition/adjust-dialog.test.tsx`. `apps/web/src/lib/utils/error.ts` tidak berubah.

### Test slot

| Owner | PostgreSQL | Redis db | Scope | Released |
| --- | --- | --- | --- | --- |
| Worker Integration C (Orca terminal term_55d439fd-5f90-482a-89a5-61e5febf8cf8) | flamboyan_stock_test (localhost) | 4 | backup, seed, fixture UIT, server lokal, `bun run test`, `bun run test:migration` | Ya, 17 Oktober 2026 sesudah restore |

- `DATABASE_URL` divalidasi sebelum seed, fixture, start server, dan setiap runner (`.superpowers/pipeline/int-c/env.sh`). Credential tidak dicetak.
- Backup sebelum seed: `pg_dump -Fc` (`.superpowers/pipeline/int-c/slot-baseline.dump`, tidak di-commit).
- Sesudah UIT: fixture `UIT-SC-` dan aktor UIT 0 row. Sesudah runner DB: `pg_restore --clean` dari backup, exit 0. Hasil: fg_stocks 493, rm_stocks 790, stock_movements 0, accounts 5, 94 migration. Redis db 4 `dbsize` 0.

### UIT

Hasil per kasus: [Integration C results](../../testing/inventory-stock-condition-fe-uit.md#integration-c-results-17-october-2026).

| Kasus | Status |
| --- | --- |
| U30, U20, U21, U22, U23, U24, U25, U29 | Pass |
| U27 | Pass (expectation berubah; keputusan coordinator A) |

- Total dua run: 30 Pass, 0 Fail, 0 Not run.
- Dua attempt harness bukan defect produk: U21 (worker import mati karena salah PID saat restart web) dan U27 (konteks A1 belum login).

### Bukti shutdown proses

- Sebelum stop: API 16089, worker 22351, stub S3 16087 tanpa child; `bun run dev` 18357 dengan child vite 18360 tanpa grandchild.
- Sesudah `kill`: `ps -p` exit 1; `lsof` listener 3000/3001/9555 exit 1; `pgrep` server/worker/stub/vite exit 1; `pgrep` Chromium Playwright exit 1.
- api.log: `Shutting down server...`, `Shutdown complete`. Bukti: `.superpowers/pipeline/int-c/logs/shutdown-proof.txt`.

### Gate akhir S10

| Cwd | Command | Exit | Hasil |
| --- | --- | --- | --- |
| packages/shared | `bun run gate` | 0 | 778 pass, 0 fail |
| apps/api | `bun run gate` | 0 | conventions 0 error, arch 21 pass, typecheck bersih |
| apps/api | `bun run test` | 1 | 3481 pass, 2 fail. Kedua fail: `forecast-growth.seed.test.ts` (seed guard, #113). #137 tidak muncul |
| apps/api | `bun run test:migration` | 1 | 42 pass, 2 fail. Kedua fail: guard Purchase menolak target non-`flamboyan_test` (`purchase-database-contract`, `purchase-index-plans`) |
| apps/web | `bun run gate` | 0 | arch 9 pass, logic 1375 pass, typecheck bersih |
| apps/web | `bun run test:ui` | 0 | 149 file, 1064 pass |
| apps/web | `bun run build` | 0 | client dan SSR build selesai |
| root | `bun run check:workflow` | 0 | 0 error |
| root | `bun run check:parity` | 0 | 0 error, 0 warn |
| root | `bun run check:security` | 0 | PASS (242 file berubah, 2 scope) |
| root | `git diff --check 787097ed..HEAD` | 0 | bersih |

Dua file Purchase yang ber-guard berjalan terpisah di flamboyan_test: 65 pass / 2 fail pre-existing (#139) / 3 skip (hasil coordinator 16 Oktober 2026).

### Temuan untuk coordinator

1. U27: route loader menahan halaman lama saat navigasi lambat; tidak ada indikator pending. Error loader menampilkan halaman route error, bukan teks komponen. Coordinator membuat issue lanjutan.
2. U30: sesudah `Hapus lampiran`, fokus pindah ke container dialog.
3. A4 mendapat 403 pada `GET /inventory/rm` dari picker RM dialog adjust.
4. Halaman import mem-poll `GET …/import/status/:id` dengan 404 sebelum execute.
5. Security evidence FE (`2026-10-16-stock-condition-fe-security-evidence.md`) belum menyebut commit 89ab3f29 (di luar ownership). Perubahan hanya merender pesan API sebagai teks React; tidak ada token, redirect, atau HTML.

## Integration D — Perbaikan review cabang r1 (F1, F2)

Status: **succeeded**. Review: [branch review r1](2026-10-16-stock-condition-code-branch-review-r1.md).

### Konteks eksekusi

| Item | Nilai |
| --- | --- |
| Owner | Worker claude:claude-opus-5-5 (Orca terminal term_60825f59-0365-40b8-bec9-98f3d71f4e2d, task task_aa1e6d19947c, dispatch ctx_6e82d16fe236) |
| Branch dan HEAD awal | feature/qc-incoming-po, e261fc9a |
| Commit | 1c4ef840 (F1), 13ace4e5 (F2) |

### F1 — Invalidasi cache sesudah import stok

- `apps/web/src/features/inventory/fg/stock/import/use.import.ts`: `invalidateFGStock` memakai `invalidateAllFGStockCaches` dan `invalidateRecipeBom`. Helper sama dengan jalur adjust dan reject FG.
- `apps/web/src/features/inventory/rm/stock/import/use.import.ts`: `invalidateRMStock` memakai `invalidateAllRMStockCaches` dan `invalidateRecipeBom`. Helper sama dengan jalur adjust RM.
- Forecast RM (`forecast-rm`, selain `run`) membaca saldo RM `GOOD` (`loadOperationalRmStock`). `invalidateRecipeBom` sudah menginvalidasi key ini.
- Helper tidak dipindah. `use.reject.ts` tidak berubah.

| Test | RED (sebelum perbaikan) | GREEN |
| --- | --- | --- |
| `apps/web/src/test/inventory/fg/stock/import/use.import.test.tsx` | 1 fail: key `stockQueries.summary(...)` (`inventory.fg.stock.summary`) tetap `stale` | 1 pass |
| `apps/web/src/test/inventory/rm/stock/import/use.import.test.tsx` | 1 fail: key `stockQueries.summary(...)` (`inventory.rm.stock.summary`) tetap `stale` | 1 pass |

Test mengisi cache dengan key dari factory aktual. Factory FG: `stockQueries`, `rejectQueries`, `outletStockQueries`, `forecastKeys`, `forecastOthersKeys`, `forecastRmKeys`, `recipeKeys`. Factory RM: `stockQueries`, `forecastKeys`, `forecastRmKeys`, `recipeKeys`. Test memeriksa bahwa setiap key mendapat data baru.

### F2 — Recovery Migration 1

- Cutover §4 ditulis ulang: backup §4.1, sifat kegagalan §4.2, recovery §4.3, dan bukti disposable §4.4.
- Bukti memakai `flamboyan_stock_recovery_test` saja. Database tersebut dihapus pada akhir bukti (count 0).
- Prosedur lama `pg_restore --clean --if-exists` gagal pada bukti: restore exit 1, 5 enum dan 2 tabel sisa, deploy ulang `42710`.
- Prosedur baru: kosongkan schema `public`, `pg_restore --exit-on-error --single-transaction`, periksa objek sisa dan `_prisma_migrations`. Hasil: 0 objek sisa, lalu `prisma migrate deploy` exit 0 dengan 94 migration.
- `prisma migrate resolve --rolled-back` sesudah restore memberi `P3011`. Prosedur lama langkah 4 juga salah untuk backup sebelum Migration 1.

### Test slot

| Owner | PostgreSQL | Redis db | Scope | Released |
| --- | --- | --- | --- | --- |
| Worker Integration D | flamboyan_stock_recovery_test (localhost, disposable) | tidak dipakai | bukti recovery F2 | Ya, 17 Oktober 2026. `dropdb` exit 0 |

Worker tidak menjalankan runner terhadap `flamboyan_test` atau `flamboyan_stock_test`.

### Gate

| Cwd | Command | Exit | Hasil |
| --- | --- | --- | --- |
| apps/web | `bunx vitest run --config vitest.logic.config.ts` dua test import (RED) | 1 | 2 fail: key summary tetap `stale` |
| apps/web | command yang sama (GREEN) | 0 | 2 pass |
| root | `bun run gate` | 0 | shared 778 pass; api conventions 0 error, arch 21 pass; web arch 9 pass, logic 1377 pass, typecheck bersih |
| apps/web | `bun run test:ui` | 0 | 149 file, 1064 pass |
| root | `bun run check:security` | 0 | PASS (247 file berubah, 2 scope) |
| root | `git diff --check 787097ed..HEAD` | 0 | bersih |

Hasil `check:security` dan `git diff --check` di atas berasal dari HEAD 13ace4e5. Laporan worker mencatat hasil pada HEAD akhir.
