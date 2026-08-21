# FG/RM Stock Import Pipeline (BullMQ) — Design Spec

- **Date:** 2026-07-20
- **Branch:** `feature/stock-import-pipeline`
- **Status:** Design approved, pending implementation plan

## 1. Overview

Bulk import stok FG/RM per lokasi dari file CSV — melengkapi endpoint manual
`/adjust` (satu baris) yang sudah live. Use case utama: stock opname berkala dan
seeding stok awal ke banyak lokasi sekaligus.

**Referensi ditolak:** `docs/_temp/inventory/monitoring/{fg,rm}/stock/import/README.md`
diverifikasi ulang — path (`.../monitoring/...`), model (`StockLocation` terpisah,
`fg_id Int`), dan klaim "24 test hijau" semuanya tidak cocok dengan repo aktual
(`docs/_temp/` gitignored, tidak reliable, lihat memory `stock-monitoring-temp-docs-stale`).
Desain ini dibangun dari preseden nyata: `apps/api/src/modules/application/inventory/{fg,rm}/import/`
(master-data import BullMQ yang sudah live) + `FGStock`/`RMStock`/`StockMovement`
yang sudah merged ke `main` dari fitur stock-monitoring.

### Scope Fase 1

| #   | Fitur                           | Endpoint                                         | Method | Status |
| --- | ------------------------------- | ------------------------------------------------ | ------ | ------ |
| 1   | Preview upload FG               | `/api/app/inventory/fg/stock/import/preview`     | POST   | 201    |
| 2   | Ambil preview FG                | `/api/app/inventory/fg/stock/import/preview/:id` | GET    | 200    |
| 3   | Execute FG                      | `/api/app/inventory/fg/stock/import/execute`     | POST   | 202    |
| 4   | Status job FG                   | `/api/app/inventory/fg/stock/import/status/:id`  | GET    | 200    |
| 5-8 | Sama seperti di atas, mirror RM | `/api/app/inventory/rm/stock/import/*`           | —      | —      |

**Out of scope fase ini:** mode ADD/incremental (pakai `/adjust` per-baris), kolom
`REASON` per baris di file, rollback parsial per baris (satu `$transaction` per
grup lokasi — gagal di satu grup tidak membatalkan grup lain yang sudah commit).

---

## 2. Keputusan Desain (dari diskusi)

### 2.1 Semantik SET (replace), bukan ADD

Qty di file = qty final per (produk, lokasi). Delta dihitung server-side
(`qty_after - qty_before`), dicatat sebagai satu `StockMovement` per baris efektif
(skip kalau delta == 0 — idempotent secara natural, re-import file yang sama tidak
menghasilkan movement duplikat).

### 2.2 Multi-lokasi per file

Beda dari asumsi awal `_temp` doc (satu lokasi per import, dipilih di `/execute`) —
file punya kolom `LOCATION` per baris. Konsekuensi: `/execute` tidak lagi butuh
`location_id` di body (cukup `{ import_id }`), dan worker meng-grup baris by
`(entity_id, location_id)` sebelum bulk upsert per grup.

### 2.3 Identitas kolom: CODE (FG) / BARCODE (RM), bukan SLUG

Konsisten dengan `FG_IMPORT_HEADERS.code` / `RM_IMPORT_HEADERS.barcode` yang
sudah dipakai di master-import + export (`backend-export-csv`) — user staff opname
sudah familiar dengan kolom ini dari file export FG/RM list. `FinishGood.code` dan
`RawMaterial.barcode` sama-sama kandidat lookup valid (`code` `@unique`; `barcode`
tidak unique secara skema tapi practically treated sebagai identifier bisnis —
lihat §6 catatan validasi).

`LOCATION` = `Warehouse.slug` (FG: type `FINISH_GOODS`; RM: type `RAW_MATERIAL`)
atau `Outlet.code` (FG only) — resolusi sama persis seperti `location_slug` di
`RequestAdjustFGStockSchema`/`RequestAdjustRMStockSchema` yang sudah live.

### 2.4 Reason: hardcode server-side per batch

Tidak ada kolom `REASON` di file. Setiap baris efektif (delta != 0) dapat
`reason = "Stock Opname <Bulan> <Tahun>"` (nama bulan Indonesia, dihitung worker
saat job diproses — bukan saat upload, supaya representasi waktu proses aktual).

### 2.5 Invalid row: skip per-baris, bukan reject seluruh file

Baris dengan `CODE`/`BARCODE` atau `LOCATION` yang tidak match master → masuk
hitungan `invalid` di preview dengan pesan error, baris lain tetap valid dan
diproses saat execute. Pola sama seperti `fg/import` (partial success).

### 2.6 Race safety — reuse `SELECT ... FOR UPDATE`, tanpa lock Redis tambahan

Berbeda dari asumsi awal `_temp` doc (lock Redis per-lokasi 120s) — worker bulk
upsert menggunakan `SELECT qty, qty_before FROM {fg,rm}_stocks WHERE ... FOR UPDATE`
di dalam `$transaction` per grup, pola identik dengan `adjust()` yang sudah
punya race-condition test. Ini sudah cukup untuk mencegah lost-update terhadap
`/adjust` manual yang berjalan bersamaan pada baris yang sama — tidak perlu
mekanisme locking kedua.

---

## 3. Arsitektur & Flow

```
POST /inventory/{fg,rm}/stock/import/preview   (multipart CSV — GetUploadedFile reused as-is)
  → ParseCSV/ParseXLSX → validate header → Zod row schema
  → batch lookup FinishGood/RawMaterial by code/barcode (WHERE code IN (...) AND deleted_at IS NULL)
  → batch lookup Warehouse/Outlet by slug/code
  → ImportCacheService.save (TTL 300s, owner-scoped ke uploader)
  → 201 { import_id, total, valid, invalid }

GET /inventory/{fg,rm}/stock/import/preview/:id
  → ImportCacheService.get (404 kalau expired/owner mismatch)
  → 200 { rows, total, valid, invalid }

POST /inventory/{fg,rm}/stock/import/execute   { import_id }
  → lock NX EX 1800 `{prefix}:lock:{import_id}` (409 kalau sudah locked)
  → validasi cache exists + valid > 0 (400 kalau tidak)
  → enqueueXStockImport(import_id, actorEmail) — jobId = import_id (idempotent)
  → 202 { import_id, jobId, state: "queued" }

GET /inventory/{fg,rm}/stock/import/status/:id
  → queue.getJob(import_id) → state + progress + result/failedReason
  → 200 { state, progress, result? }

Worker (src/worker.ts, proses terpisah dari HTTP):
  → ambil cache rows (extend TTL selama proses)
  → group by (entity_id, location_id)
  → per grup, $transaction terpisah (bukan 1 transaksi untuk semua grup):
      SELECT qty, qty_before FROM {fg,rm}_stocks WHERE entity_id=? AND location_id=? FOR UPDATE
      hitung qty_after; skip kalau == qty_before (unchanged)
      tx.stockMovement.create() (satu movement, type IN/OUT sesuai arah delta)
      tx.{fg,rm}Stock.upsert() (Prisma native upsert, bukan raw SQL)
  → hapus cache + lock, job.complete({ applied, unchanged, skipped, warnings })
```

---

## 4. Shared Schemas — `@erp/shared`

Path baru: `packages/shared/src/inventory/{fg,rm}/stock/import/import.schema.ts`
(belum ada — dicek, direktori `stock/import/` belum eksis di kedua domain).

### 4.1 Header konstanta

```ts
// FG
export const FG_STOCK_IMPORT_HEADERS = {
  code: "CODE",
  location: "LOCATION",
  qty: "QTY",
} as const;

// RM
export const RM_STOCK_IMPORT_HEADERS = {
  barcode: "BARCODE",
  location: "LOCATION",
  qty: "QTY",
} as const;
```

### 4.2 Row schema (per baris, preview-time)

```ts
export const FGStockImportRowSchema = z.object({
  [FG_STOCK_IMPORT_HEADERS.code]: z
    .string()
    .min(1, "CODE wajib diisi")
    .max(100),
  [FG_STOCK_IMPORT_HEADERS.location]: z.string().min(1, "LOCATION wajib diisi"),
  [FG_STOCK_IMPORT_HEADERS.qty]: z.preprocess(
    sanitizeNumber,
    z.number().int().min(0),
  ),
});
```

RM sama, `qty` tanpa `.int()` (Decimal, ikut `RMStock.qty` yang sudah `Decimal(18,2)`).

### 4.3 Request/Response DTOs

| Export                                   | Bentuk                                                                  | Catatan                                                               |
| ---------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `RequestExecuteFGStockImportSchema`/DTO  | `{ import_id: z.string().uuid() }`                                      | Tanpa `location_id` — beda dari draft `_temp` (multi-lokasi per file) |
| `ResponseFGStockImportPreviewSchema`/DTO | `{ import_id, total, valid, invalid }`                                  | Response `/preview`                                                   |
| `FGStockImportPreviewRowDTO`             | `{ code, location, qty, errors: string[] }`                             | Item di `GET /preview/:id`                                            |
| `FGStockImportJobResult`                 | `{ import_id, total, applied, unchanged, skipped, warnings: string[] }` | Return value worker                                                   |
| `ResponseFGStockImportStatusSchema`/DTO  | `{ import_id, state, progress, result?, failedReason? }`                | Response `/status/:id`                                                |

RM identik, substitusi `code`→`barcode`, `FG`→`RM`.

`MAX_ROWS = 5000` (konsisten dengan pola master-import).

---

## 5. Backend Design

### 5.1 File structure (mirror `fg/import`)

```
apps/api/src/modules/application/inventory/{fg,rm}/stock/import/
├── import.schema.ts        # re-export dari @erp/shared
├── import.service.ts       # preview, execute, getStatus, getPreview
├── import.controller.ts    # thin — 201/202/200
├── import.route.ts         # mount ke stock.route.ts via .route("/import", importRoute)
├── queue/
│   ├── {fg,rm}-stock-import.queue.ts
│   └── {fg,rm}-stock-import.worker.ts
└── bulk/bulk.upsert.ts     # applyXStockImport(groupedRows) — $transaction per grup
```

Mount: `stock.route.ts` (sudah ada) tambah `stockRoute.route("/import", importRoute)`.
`src/worker.ts` tambah `createFGStockImportWorker()` + `createRMStockImportWorker()`.
`src/config/queue.ts` tambah `QUEUES.FG_STOCK_IMPORT` / `QUEUES.RM_STOCK_IMPORT`.

### 5.2 Service — kunci per fungsi

| Fungsi       | Catatan                                                                                                   |
| ------------ | --------------------------------------------------------------------------------------------------------- |
| `preview`    | Batch lookup master (no N+1) — `findMany({ where: { code: { in: uniqueCodes } } })`, bukan loop per baris |
| `execute`    | Redis NX lock EX 1800, cache validity check, enqueue — try/catch release lock on error                    |
| `getStatus`  | `queue.getJob(import_id)` → map BullMQ state ke `ImportJobState`                                          |
| `getPreview` | `ImportCacheService.get` owner-scoped                                                                     |

### 5.3 Worker + bulk upsert

`applyFGStockImport` / `applyRMStockImport` di `bulk/bulk.upsert.ts`:

- Group rows by `(entity_id, location_id)` sebelum masuk transaction (dedup last-wins
  sudah dilakukan di sini, bukan di preview — preview cuma validasi format).
- **Per grup, `$transaction` terpisah** (bukan satu transaksi besar untuk semua grup):
  `FOR UPDATE` row-lock → hitung delta → skip kalau 0 → `tx.stockMovement.create()`
  (satu movement) → `tx.{fg,rm}Stock.upsert()` (Prisma native upsert, bukan raw SQL).
- **Tidak ada chunking/batching lintas grup.** Tiap grup transaksinya sendiri-sendiri
  secara desain — ini yang menghindari transaction-timeout (bukan chunking N grup ke
  1 transaksi), dengan tradeoff N round-trip untuk N grup. Diterima sebagai pragmatic
  choice untuk use-case stock opname tipikal (1-50 lokasi unik per file) — kalau volume
  lokasi-unik-per-file jadi jauh lebih besar di masa depan, revisit sebagai optimasi
  terpisah (bukan blocker untuk fase ini).

### 5.4 Error catalog

| HTTP | Trigger                                                                              |
| ---- | ------------------------------------------------------------------------------------ |
| 400  | Header wajib hilang / file kosong / semua baris invalid / cache expired saat execute |
| 404  | Cache miss (`getPreview`), job tidak ada (`getStatus`)                               |
| 409  | Lock NX gagal — import sedang diproses                                               |
| 413  | Baris > `MAX_ROWS` (5000)                                                            |

---

## 6. Catatan Validasi Khusus

- **`RawMaterial.barcode` sudah `String? @unique`** (verified `apps/api/prisma/schema.prisma:442`)
  — sama seperti `FinishGood.code`, lookup by barcode aman (`findFirst`/`findUnique`
  tidak ambigu). Baris dengan RM yang `barcode IS NULL` di master tidak bisa
  di-import lewat file ini (tidak ada nilai untuk di-match) — dianggap `invalid`
  di preview dengan pesan jelas ("RM tanpa barcode tidak bisa diimport lewat file
  — gunakan /adjust manual"), bukan dianggap keterbatasan yang perlu migration.
- `LOCATION` yang ambigu (match baik `Warehouse.slug` maupun `Outlet.code` secara
  kebetulan) — resolusi ikut urutan sama seperti `adjust()`: cek `Warehouse` dulu,
  fallback `Outlet` (FG only). Kasus tabrakan nilai dianggap edge case sangat kecil
  (namespace slug dan code berbeda konvensi), tidak ditangani khusus.

---

## 7. Frontend Design

**Deferred ke `frontend-dev-flow` setelah shared schema (§4) di-commit** — FE tidak
menunggu BE selesai sesuai Contract-First Fork Point (root `CLAUDE.md`). Scope FE
(wizard preview→execute→poll, upload dropzone, progress bar) tidak dirinci di
spec ini — akan masuk sebagai task terpisah di plan setelah BE Task 0-N selesai
didesain, mengikuti pola yang sama dengan modul stock monitoring sebelumnya
(`FGStockList`, dst.) dan `fg/import`'s existing FE wizard sebagai referensi UI.

---

## 8. Testing

Mengikuti `backend-import-pipeline` + `backend-testing`:

| Layer                | Test case                                                                                                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Unit (bulk)          | SET semantics, delta=0 (unchanged), OUT (allow negative), dedup last-wins, master hilang antara preview→execute (skip), multi-grup dalam 1 job               |
| Unit (service)       | preview valid/invalid split, execute lock 409, execute tanpa cache 400, valid=0 400, getStatus 404                                                           |
| Integration (routes) | 401 unauth, 201 preview, 202 execute, 400 validation, 200 getPreview, `app.request()` full flow                                                              |
| **Race**             | Worker bulk-upsert vs `/adjust` manual jalan bersamaan pada `(entity_id, location_id)` yang sama → assert no lost update (pola sama `stock.service.test.ts`) |

---

## 9. SOP Compliance

| Rule (ID)                                                        | Applies? | How the design satisfies it                                                                                                                                                                                                                                                                                                                             |
| ---------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Schema 4-pair + Iron Law (R005)                                  | YES      | `RequestExecuteFGStockImportSchema`, `ResponseFGStockImportPreviewSchema`/`ResponseFGStockImportStatusSchema` — base pairs only, no `RequestCreate*`/`RequestUpdate*` derived exports                                                                                                                                                                   |
| Mutation handler logActivity (R002)                              | YES      | `executeHandler` calls `logActivity(c, "CREATE", "Import stock {FG                                                                                                                                                                                                                                                                                      | RM} #<import_id>")`after enqueue success (mirrors`fg/import`'s pattern — worker itself doesn't log per-row, runs outside request context) |
| ≥2 mutations → $transaction (R003)                               | YES      | Bulk upsert: `tx.stockMovement.create()` + `tx.{fg,rm}Stock.upsert()` wrapped in one `$transaction` per location-group (own transaction per group, not batched), with `FOR UPDATE` row-lock preceding both                                                                                                                                              |
| Single mutation try/catch (R007)                                 | YES      | `execute()`'s Redis lock acquire/release wrapped try/catch releasing lock on any error before rethrow                                                                                                                                                                                                                                                   |
| ApiResponse not c.json (R004)                                    | YES      | All handlers use `sendSuccess(c, data, status)`                                                                                                                                                                                                                                                                                                         |
| Route default export (R006)                                      | YES      | `export default fgStockImportRoute` / `rmStockImportRoute`                                                                                                                                                                                                                                                                                              |
| DB-isolation — only service touches prisma (D1)                  | YES      | Only `import.service.ts` and `bulk/bulk.upsert.ts` import `config/prisma.ts` — consistent with existing `fg/import` split (bulk file is a service-layer helper, not a separate architectural layer)                                                                                                                                                     |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | YES      | schema → service → controller → route; `queue/`+`bulk/` are service-internal helpers (same pattern as `fg/import`), no repository layer, no cross-feature import                                                                                                                                                                                        |
| Index design (backend-database)                                  | YES      | `FGStock`/`RMStock`/`StockMovement` indexes already cover `(location_id, entity_id)` composite from stock-monitoring feature — no new columns queried, no migration needed. `FinishGood.code` and `RawMaterial.barcode` both already `@unique` for lookup (see §6)                                                                                      |
| Raw SQL safety (backend-service §B)                              | YES      | Only the row-lock uses raw SQL — `tx.$queryRaw` tagged template `SELECT...FOR UPDATE`, parameterized, explicit row type, identical to `adjust()`. The upsert itself is Prisma's native `.upsert()`, not raw SQL — narrower raw-SQL surface than the original `adjust()` reuse framing implied, still fully compliant (no interpolation risk either way) |
| HTTP status codes (backend-controller-routes)                    | YES      | 201 preview, 202 execute (async), 200 read (preview/status), 4xx per §5.4 catalog                                                                                                                                                                                                                                                                       |
| Type safety — no any (backend-type-safety)                       | YES      | Zod `z.input`/`z.infer` DTOs, `tx: Prisma.TransactionClient` in bulk upsert, typed `$queryRaw` row shapes                                                                                                                                                                                                                                               |
| Testing — unit + integration (backend-testing)                   | YES      | See §8 — includes mandatory race-condition test per project convention established in stock-monitoring feature                                                                                                                                                                                                                                          |
| Import pipeline (backend-import-pipeline)                        | YES      | Full pattern reuse: `ImportCacheService`, Redis NX lock EX 1800, BullMQ `jobId=import_id`, worker registered in `src/worker.ts`, `concurrency: 1`                                                                                                                                                                                                       |
| Export CSV (backend-export-csv)                                  | N/A      | No export endpoint in this phase — import only                                                                                                                                                                                                                                                                                                          |

---

## 10. Referensi

- Preseden real: `apps/api/src/modules/application/inventory/{fg,rm}/import/` (master-data import BullMQ)
- Model existing: `FGStock`, `RMStock`, `StockMovement` — `apps/api/prisma/schema.prisma` (merged via PR #1)
- `/adjust` endpoint (single-row precedent): `apps/api/src/modules/application/inventory/{fg,rm}/stock/stock.service.ts`
- Skill: `backend-import-pipeline`, `backend-dev-flow`, `backend-schema-dto`, `backend-service`, `backend-testing`
- **Ditolak sebagai referensi:** `docs/_temp/inventory/monitoring/{fg,rm}/stock/import/` — stale, path/model tidak cocok repo aktual
