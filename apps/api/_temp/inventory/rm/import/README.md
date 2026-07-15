# Module: Inventory / RM / Import

> **Status:** ✅ **BACKEND IMPLEMENTED.** Kode di `api/src/modules/application/inventory/rm/import/` + worker `src/worker.ts` + infra (`lib/get.file.ts`/`csv.ts`/`excel.ts`/`utils/import.cache.ts`, `config/queue.ts`) + test `api/src/test/inventory/rm/import/` (13 test hijau, `rtk tsc` bersih). Pipeline **async (BullMQ + Redis)**, di-mount `rm.route.ts` via `rmRoute.route("/import", importRoute)`. **Round-trip export↔import aktif** (`rm.service.ts` export pakai `RM_IMPORT_HEADERS`). **FE belum** → `frontend-dev-flow`.

**Base path**: `/api/app/inventory/rm/import` (di-mount `rm.route.ts`)
**Source (rencana)**: `api/src/modules/application/inventory/rm/import/`
**Worker (rencana)**: `api/src/worker.ts` → `createRMImportWorker()` (**proses terpisah** `bun src/worker.ts`)
**Tests (rencana)**: `api/src/test/inventory/rm/import/*.test.ts`
**Prisma model**: `RawMaterial`, `Supplier`, `SupplierMaterial`, `UnitRawMaterial`, `RawMatCategories` (bulk upsert)

Import massal RM dari file **CSV/XLSX**. Alur **3 langkah async**: upload→preview (validasi per-baris), tinjau, lalu execute (enqueue BullMQ) + poll status. Pemrosesan berat (getOrCreate master + bulk upsert chunked) dijalankan **worker terpisah** agar request HTTP tidak nge-block.

> **Catatan khusus (baca sebelum integrasi):**
>
> 1. **Async, bukan sinkron.** `execute` mengembalikan **202** + `jobId`; hasil nyata didapat lewat polling `GET /status/:import_id`. FE harus implement wizard preview→execute→poll.
> 2. **Redis cache + lock.** Preview disimpan di Redis (`rm:import:<id>`, TTL 300s; diperpanjang 30 menit saat worker jalan). `execute` ambil lock `NX` 60s → tolak **409** bila dobel.
> 3. **Round-trip dengan export.** `RM_IMPORT_HEADERS` (English) = **single source of truth**; **export RM core (`rm.service.ts`) memakai header yang sama** → file hasil export bisa langsung di-import balik tanpa edit header.
> 4. **Bulk via raw SQL.** Worker pakai `unnest` + `ON CONFLICT` (bukan ORM per-baris) untuk performa. `supplier_materials` di-insert **tanpa kolom `status`** (kolom dibuang dari model).
> 5. **Mode konflik dipilih klien.** Body `execute` punya `mode: "skip" | "update"` (default **`update`**). `update` = upsert `ON CONFLICT (barcode) DO UPDATE` + **restore-from-trash** (baris ber-`deleted_at` dipulihkan, `deleted_at=NULL`, dicatat warning); `skip` = hanya insert barcode baru (existing dilewati & dihitung `skipped`, baris di-skip tidak dapat supplier_material). Hasil job: `{created,updated,skipped,restored,warnings}`.
> 6. **Auth:** request endpoint protected (Bearer + ACTIVE, gate diwarisi). Worker jalan tanpa context request → mutasi tidak ber-`logActivity` per-baris; `execute` mencatat enqueue.

---

## 1. Scope & Fitur

| Fitur             | Endpoint                                              | Catatan                                                                                                             |
| :---------------- | :---------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------ |
| Preview upload    | `POST /api/app/inventory/rm/import/preview`           | multipart CSV/XLSX → parse + validasi → cache → **201** `{import_id,total,valid,invalid}`                           |
| Ambil preview     | `GET /api/app/inventory/rm/import/preview/:import_id` | rows ter-cache untuk ditinjau (+ errors per baris)                                                                  |
| Execute (enqueue) | `POST /api/app/inventory/rm/import/execute`           | `{import_id, mode?}` (`mode` default `update`) → lock + enqueue BullMQ → **202** `{import_id,jobId,state:"queued"}` |
| Status job        | `GET /api/app/inventory/rm/import/status/:import_id`  | state/progress (+ result/failedReason)                                                                              |

### Out of scope

- **Penulisan DB sinkron** — semua via worker async.
- **Rollback parsial** — chunk yang sudah commit tidak di-rollback bila chunk lain gagal (retry job ulang dari awal; upsert idempoten by barcode).
- **Template download** — FE generate dari `RM_IMPORT_HEADERS` (atau pakai hasil export RM).

---

## 2. Arsitektur & Flow

### Layer map

```text
┌─ rm.route.ts → rmRoute.route("/import", importRoute)  (sebelum /:id) ─┐
│  gate authMiddleware + requireActive diwarisi                          │
└───────────────────────┬─────────────────────────────────────────────────┘
                        ▼
┌─ import.route.ts ─────────────────────────────────────────────────────┐
│  POST /preview (multipart) · GET /preview/:id · POST /execute · GET /status/:id │
└───────────────────────┬─────────────────────────────────────────────────┘
                        ▼
┌─ import.controller.ts ────────────────────────────────────────────────┐
│  GetUploadedFile(c) → ParseCSV / ParseXLSX → importService.*           │
│  preview→201 · execute→202 · status/getPreview→200                     │
└───────────────────────┬─────────────────────────────────────────────────┘
                        ▼
┌─ import.service.ts ───────────────────────────────────────────────────┐
│  preview: parseRow (Zod) → ImportCacheService.save (Redis 300s)        │
│  execute: acquireLock(NX,60s) → cek cache valid>0 → enqueueRMImport    │
│  getStatus: rmImportQueue.getJob → state/progress; release lock terminal│
│  getPreview: ImportCacheService.get                                     │
└───────┬───────────────────────────────────────────────┬─────────────────┘
        ▼ (enqueue)                                       ▼ (read cache/job)
   BullMQ queue (rm-import)  ◄── Redis ──►  ImportCacheService
        │
        ▼  worker (proses terpisah, src/worker.ts)
┌─ queue/rm-import.worker.ts → processRMImportJob ──────────────────────┐
│  ambil cache → dedupe barcode → kumpulkan unit/category/supplier unik  │
│  $tx getOrCreate masters (raw SQL unnest+ON CONFLICT)                  │
│  chunk(500): bulkUpsertRawMaterials + bulkUpsertSupplierMaterials      │
│  job.updateProgress(pct) → hapus cache + release lock → return {total} │
└─────────────────────────────────────────────────────────────────────────┘
```

### Mermaid: alur penuh

```mermaid
sequenceDiagram
    autonumber
    actor FE as Frontend
    participant C as import.controller
    participant S as importService
    participant R as Redis
    participant Q as BullMQ
    participant W as Worker
    participant DB as Prisma/PG

    FE->>C: POST /preview (file CSV/XLSX)
    C->>C: GetUploadedFile + ParseCSV/ParseXLSX
    C->>S: preview(rows)
    S->>S: parseRow (Zod) per baris
    S->>R: cache rows (rm:import:<id>, 300s)
    C-->>FE: 201 {import_id,total,valid,invalid}

    FE->>C: GET /preview/:import_id
    C->>S: getPreview → R
    C-->>FE: 200 {rows[] + errors}

    FE->>C: POST /execute {import_id}
    C->>S: execute
    S->>R: SET lock NX 60s
    alt lock gagal
        S-->>C: 409 "Import sedang diproses"
    else
        S->>Q: enqueueRMImport(import_id) jobId=import_id
        C-->>FE: 202 {jobId,state:"queued"}
    end

    Q-->>W: job
    W->>R: ambil cache + perpanjang TTL 30m
    W->>DB: $tx getOrCreate units/categories/suppliers (unnest+ON CONFLICT)
    loop chunk 500
        W->>DB: bulkUpsert raw_materials + supplier_materials
        W->>Q: job.updateProgress(pct)
    end
    W->>R: hapus cache + release lock

    loop poll
        FE->>C: GET /status/:import_id
        C->>S: getStatus → Q.getJob
        C-->>FE: 200 {state,progress,result?/failedReason?}
    end
```

---

## 3. DTO / Schema (SSOT)

**Source (rencana)**: `api/src/modules/application/inventory/rm/import/import.schema.ts`.

> Enum: `import { SupplierSource } from "../../../../../generated/prisma/enums.js";`

### 3.1 Header + row schema (verbatim rancangan)

```ts
export const RM_IMPORT_HEADERS = {
    barcode: "BARCODE",
    name: "MATERIAL NAME",
    category: "CATEGORY",
    unit: "UOM",
    moq: "MOQ",
    minStock: "MIN STOCK",
    leadTime: "LEAD TIME",
    supplier: "SUPPLIER",
    source: "LOCAL/IMPORT",
    country: "COUNTRY",
    price: "PRICE",
} as const;

// sanitizeNumber: "" / null / undefined → 0; buang "%, ,\s"; NaN → 0.
// sanitizeString: trim; "" → undefined.
export const RMImportRowSchema = z.object({
    [RM_IMPORT_HEADERS.barcode]: z
        .string()
        .min(1, "Barcode wajib diisi")
        .max(50),
    [RM_IMPORT_HEADERS.name]: z
        .string()
        .min(1, "Material name wajib diisi")
        .max(255),
    [RM_IMPORT_HEADERS.category]: z
        .string()
        .min(1, "Kategori wajib diisi")
        .max(255),
    [RM_IMPORT_HEADERS.unit]: z.preprocess(
        sanitizeString,
        z.string().min(1, "UOM wajib diisi").max(100),
    ),
    [RM_IMPORT_HEADERS.moq]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().min(0).optional().default(0),
    ),
    [RM_IMPORT_HEADERS.minStock]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().min(0).optional().default(0),
    ),
    [RM_IMPORT_HEADERS.leadTime]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().int().min(0).optional().default(0),
    ),
    [RM_IMPORT_HEADERS.supplier]: z.preprocess(
        sanitizeString,
        z.string().max(100).optional(),
    ),
    [RM_IMPORT_HEADERS.source]: z.preprocess(
        sanitizeString,
        z.string().max(20).optional(),
    ),
    [RM_IMPORT_HEADERS.country]: z.preprocess(
        sanitizeString,
        z.string().max(100).optional(),
    ),
    [RM_IMPORT_HEADERS.price]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().min(0).optional().default(0),
    ),
});

export const RequestExecuteRMImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
    mode: z.enum(["skip", "update"]).optional().default("update"),
});
export type RequestExecuteRMImportDTO = z.infer<
    typeof RequestExecuteRMImportSchema
>;
export type ImportMode = "skip" | "update";
```

| Kolom (header file) | Wajib | Default | Catatan                                        |
| :------------------ | :---- | :------ | :--------------------------------------------- |
| `BARCODE`           | ✅    | —       | unik; key dedupe + `ON CONFLICT`               |
| `MATERIAL NAME`     | ✅    | —       | —                                              |
| `CATEGORY`          | ✅    | —       | getOrCreate → `RawMatCategories` (upper-cased) |
| `UOM`               | ✅    | —       | getOrCreate → `UnitRawMaterial` (upper-cased)  |
| `MOQ`               | ❌    | 0       | → `supplier_materials.min_buy`                 |
| `MIN STOCK`         | ❌    | 0       | → `raw_materials.min_stock`                    |
| `LEAD TIME`         | ❌    | 0       | int; → `supplier_materials.lead_time`          |
| `SUPPLIER`          | ❌    | —       | nama; inline getOrCreate `Supplier`            |
| `LOCAL/IMPORT`      | ❌    | LOCAL   | map → `SupplierSource`                         |
| `COUNTRY`           | ❌    | ""      | `Supplier.country`                             |
| `PRICE`             | ❌    | 0       | → `supplier_materials.unit_price`              |

### 3.2 Response DTO (verbatim)

```ts
export type RMImportPreviewDTO = {
    barcode: string;
    name: string;
    category: string;
    unit: string;
    min_buy: number;
    min_stock: number;
    lead_time: number;
    supplier: string | null;
    source: SupplierSource;
    country: string;
    price: number;
    errors: string[];
};
export type ResponseRMImportDTO = {
    import_id: string;
    total: number;
    valid: number;
    invalid: number;
};
export type ResponseEnqueueRMImportDTO = {
    import_id: string;
    jobId: string;
    state: "queued";
};
export type ImportJobState =
    | "queued"
    | "active"
    | "completed"
    | "failed"
    | "delayed"
    | "waiting-children"
    | "prioritized"
    | "unknown";
export type RMImportJobResult = {
    import_id: string;
    total: number;
    created: number;
    updated: number;
    skipped: number;
    restored: number;
    warnings: string[]; // di-cap 100 pertama (mis. "Barcode <x> dipulihkan dari trash")
};
export type ResponseRMImportStatusDTO = {
    import_id: string;
    state: ImportJobState;
    progress: number;
    result?: RMImportJobResult;
    failedReason?: string;
    attemptsMade?: number;
};
```

> Baris invalid: `errors[]` berisi pesan Zod; baris dengan `errors.length>0` dihitung `invalid` dan **dilewati** worker.

---

## 4. Routing

Semua protected (Bearer + ACTIVE, gate diwarisi via `rm.route.ts`).

> **Status code (match controller):** preview = **201**, execute = **202** (enqueue async), getPreview/status = **200**.

| #   | Method | Path                                      | Body / Query                | Resp (status)                          | Error utama                  |
| :-- | :----- | :---------------------------------------- | :-------------------------- | :------------------------------------- | :--------------------------- |
| 1   | POST   | `/inventory/rm/import/preview`            | multipart `file`            | `ResponseRMImportDTO` (**201**)        | 413 too many rows / 400 file |
| 2   | GET    | `/inventory/rm/import/preview/:import_id` | —                           | `{…, rows[], createdAt}` (**200**)     | 404 expired                  |
| 3   | POST   | `/inventory/rm/import/execute`            | `RequestExecuteRMImportDTO` | `ResponseEnqueueRMImportDTO` (**202**) | 400 / 409 lock               |
| 4   | GET    | `/inventory/rm/import/status/:import_id`  | —                           | `ResponseRMImportStatusDTO` (**200**)  | 404 job                      |

> **Urutan registrasi:** `import.route.ts` mendaftarkan `/preview/:import_id` & `/preview` & `/execute` & `/status/:import_id`; `rm.route.ts` mount `rmRoute.route("/import", importRoute)` **sebelum** `/:id`.

**Header klien:** `Authorization: Bearer <accessToken>` (semua); preview pakai **multipart/form-data** (field `file`), execute pakai `application/json`.

---

## 5. Database / Index

Tidak ada model/migration baru — memakai `RawMaterial`/`Supplier`/`SupplierMaterial`/`UnitRawMaterial`/`RawMatCategories` (dari `inventory_rm_init`). Worker pakai **raw SQL** (`Prisma.sql` + `unnest` + `ON CONFLICT`):

- `raw_materials`: `ON CONFLICT (barcode) DO UPDATE` (name/min_stock/unit_id/raw_mat_categories_id).
- `supplier_materials`: `ON CONFLICT (supplier_id, raw_material_id) DO UPDATE`; reset `is_preferred=false` untuk RM terkait sebelum insert (canonical preferred = baris terimport). **Tanpa kolom `status`**.
- `suppliers`: `ON CONFLICT (slug) DO UPDATE`; backfill `slug` untuk record lama yang `slug IS NULL` (match lowercase name).

Index yang dimanfaatkan: `raw_materials.barcode @unique`, `supplier_materials @@unique([supplier_id, raw_material_id])`, `suppliers.slug @unique`. Chunk 500 dalam `$transaction(maxWait 60s, timeout 120s)`.

---

## 6. Error catalog

| HTTP    | Class             | Message                                                  | Trigger                                       |
| :------ | :---------------- | :------------------------------------------------------- | :-------------------------------------------- |
| 400     | `ValidationError` | `"Validation failed"` + issues                           | `execute` body gagal (`import_id` bukan uuid) |
| 400     | `ApiError(400)`   | `"Import ID wajib dilampirkan"`                          | param `import_id` kosong (status/getPreview)  |
| 400     | `ApiError(400)`   | `"Import session tidak ditemukan atau sudah kadaluarsa"` | `execute` cache hilang                        |
| 400     | `ApiError(400)`   | `"Tidak ada baris valid untuk diimport"`                 | `execute` `valid<=0`                          |
| 409     | `ApiError(409)`   | `"Import sedang diproses, coba lagi sebentar"`           | lock `NX` gagal                               |
| 413     | `ApiError(413)`   | `` `File melebihi batas maksimum ${MAX_ROWS} baris` ``   | rows > `MAX_ROWS` (5000)                      |
| 404     | `ApiError(404)`   | `"Import job tidak ditemukan"`                           | `getStatus` job tak ada                       |
| 404     | `ApiError(404)`   | `"Import preview tidak ditemukan atau sudah kadaluarsa"` | `getPreview` cache hilang                     |
| 401/403 | —                 | auth gate                                                | tanpa Bearer / non-ACTIVE                     |

> Validasi file (mime/ukuran): `GetUploadedFile` → 400/413 (mis. `MAX_FILE_SIZE` 10MB, hanya CSV/XLSX). Worker error (job): tertangkap BullMQ → `state:"failed"` + `failedReason` (retry 3× exponential backoff 5s).

---

## 7. Testing (rencana)

**Lokasi:** `api/src/test/inventory/rm/import/{import.service,import.worker}.test.ts`. Pakai `bun test` + Redis (queue test `test-rm-import`).

**Cakupan minimum:**

- `preview`: hitung total/valid/invalid; baris invalid → `errors[]`; cache tersimpan.
- `getPreview`: ambil rows; expired → 404.
- `execute`: lock + enqueue (jobId=import_id); cache hilang → 400; `valid<=0` → 400; lock dobel → 409.
- `getStatus`: map state BullMQ → `ImportJobState`; job tak ada → 404.
- `processRMImportJob` **dipanggil langsung** (tanpa worker E2E): getOrCreate masters, bulk upsert `raw_materials` + `supplier_materials`, dedupe barcode, idempoten (import dua kali → update bukan duplikat), `is_preferred` canonical.
- **Penting:** tutup queue/worker (`queue.close()`) di `afterAll` agar test tidak hang; bersihkan key Redis (`flushRedis`).

```bash
cd api && bun test src/test/inventory/rm/import
```

---

## 8. Konfigurasi baru (deps & infra)

- **`bun add csv-parse`** — `ParseCSV` (`csv-parse/sync`). `exceljs` (sudah ada) untuk `ParseXLSX`.
- **`config/queue.ts`** — tambah `RM_IMPORT_QUEUE_NAME` (`test-rm-import` / `rm-import`).
- **`src/worker.ts`** — entry worker (`createRMImportWorker`) + script `package.json` `"worker": "bun src/worker.ts"` (jalankan **proses terpisah**; prod via PM2/systemd).
- **Lib baru:** `lib/get.file.ts` (`GetUploadedFile`, `MAX_ROWS=5000`, `MAX_FILE_SIZE=10MB`, `ALLOWED_FILE_TYPES`), `lib/csv.ts` (`ParseCSV`), `lib/excel.ts` (`ParseXLSX`), `lib/utils/import.cache.ts` (`ImportCacheService`, TTL default 300s).
- **Redis** sudah dipakai (rate-limit/refresh) — reuse `redisClient` + `bullConnection`.

---

## 9. Activity log

| Operasi           | `activity` | `description`                                           |
| :---------------- | :--------- | :------------------------------------------------------ |
| execute (enqueue) | `CREATE`   | `` `Import RM enqueued #${import_id} (mode=${mode})` `` |

> Mutasi data nyata terjadi di **worker** (tanpa request context) → tidak ber-`logActivity` per baris. Hanya enqueue yang dicatat di controller.

---

## 10. TODO — layer lengkap

Lihat **[`./TODO.md`](./TODO.md)**.

---

## 11. Referensi silang

- **Frontend integration:** [`./frontend-integration.md`](./frontend-integration.md)
- **Parent RM:** [`../README.md`](../README.md) (export round-trip header) · [Supplier](../supplier/README.md) · [Unit](../unit/README.md) · [Category](../category/README.md)
- **Module index:** [`../../README.md`](../../README.md)
- **Konvensi global:** [`../../../../CONVENTIONS.md`](../../../../CONVENTIONS.md) · [`../../../../ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md) · [`../../../../AUTH.md`](../../../../AUTH.md) · [`../../../../DATABASE.md`](../../../../DATABASE.md)
- **Skill:** `backend-import-pipeline` (pipeline BullMQ/Redis), `backend-dev-flow`, `backend-export-csv` (round-trip), `backend-testing`, `module-documentation`.
- **Arsitektur referensi (porting):** `api_temp/src/module/application/inventory/rm/import/` + `api_temp/src/worker.ts`.
  </content>
