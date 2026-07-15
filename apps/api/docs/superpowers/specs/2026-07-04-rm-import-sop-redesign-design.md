# Design — RM Import SOP Redesign

**Date:** 2026-07-04  
**Branch:** `feature/inventory-rm-import-redesign`  
**Supersedes:** `2026-06-29-inventory-rm-import-design.md`, `2026-06-30-rm-import-supplier-code-design.md`  
**Status:** Approved — proceed to implementation plan

---

## 1. Background & Motivation

Backend-import-pipeline SOP telah diperbarui dengan ketentuan baru:

1. **Identity Matching (SLUG + CODE)** — file import yang diekspor dari sistem harus membawa kolom SLUG (write-once, backend-generated) sebagai primary identity key, dengan CODE/BARCODE sebagai secondary. Decision matrix 6-case wajib diterapkan di preview service.
2. **Two-phase bulk upsert** — Phase U (rows berslug → UPDATE by slug) + Phase I (rows tanpa slug → INSERT ON CONFLICT code/barcode).
3. **Accurate counters** — bukan mode-heuristics; pre-select existing sebelum chunk tx.
4. **P2002 per-chunk catch** — unique race di chunk → warning, lanjut chunk berikutnya.
5. **`actorEmail` di job payload** — worker wajib mengisi `updated_by` dari actor yang trigger execute.

RM import saat ini tidak memenuhi rules 1–5. Selain itu, RM belum punya export endpoint (`GET /export`) — padahal round-trip (export → edit → import ulang) adalah fitur inti dari pipeline ini.

---

## 2. Scope

### Dalam Scope

- Tambah `SLUG` ke `RM_IMPORT_HEADERS` + `RMImportRowSchema`
- Tambah `warnings[]` ke `RMImportPreviewRow`
- 6-case identity matrix di `preview()` service
- Intra-file BARCODE dedup check
- `actorEmail` di job payload → `raw_materials.updated_by`
- Two-phase bulk upsert (Phase U + Phase I)
- Accurate counters via pre-select
- P2002 per-chunk catch di worker
- Chunk tx timeout align ke SOP (`maxWait: 10000, timeout: 60000`)
- Export constants di `import.schema.ts` (pola sama FG)
- Baru: `exportCsv()` di `rm.service.ts`
- Baru: `GET /export` route
- Update semua tests

### Luar Scope

- Perubahan Prisma schema / migration (tidak ada model baru)
- Frontend wizard (fase FE terpisah)
- Supplier import pipeline (modul berbeda)

---

## 3. Arsitektur — Layer Map

```
rm.route.ts
 └─ GET /export ────────────────────────────────────► rm.controller.exportCsvHandler
 └─ /import ──────────────────────────────────────► import.route.ts
      POST /preview ──────────────────────────────► import.controller.previewHandler
      GET  /preview/:import_id ───────────────────► import.controller.getPreviewHandler
      POST /execute ──────────────────────────────► import.controller.executeHandler
      GET  /status/:import_id ────────────────────► import.controller.getStatusHandler
                                                          │
                                              import.service.ts
                                          ┌───────────────┴──────────────┐
                                    preview()                        execute()
                                    - parse CSV                      - lock NX
                                    - Zod validate                   - enqueue BullMQ
                                    - 6-case matrix                  - logActivity
                                    - dedup check                    - 202
                                    - cache 300s
                                    - 201
                                          │
                                    BullMQ: rm-import queue
                                          │
                                    rm-import.worker.ts
                                    - getOrCreate category/unit (tx)
                                    - lookup supplier by code
                                    - chunk 500:
                                        bulk.upsert.ts Phase U + Phase I
                                        supplier_materials upsert
                                        P2002 catch → warning, continue
                                    - cleanup cache + lock
```

---

## 4. Database

Tidak ada model/migration baru. Tabel yang dipakai:

| Tabel                     | Key                                        | Keterangan                             |
| ------------------------- | ------------------------------------------ | -------------------------------------- |
| `raw_materials`           | `slug @unique`, `barcode @unique`          | SLUG = identity; BARCODE = user-facing |
| `raw_mat_categories`      | `slug @unique`                             | getOrCreate by name                    |
| `units` (UnitRawMaterial) | `slug @unique`                             | getOrCreate by name                    |
| `suppliers`               | `code @unique`, `deleted_at`               | lookup-only (tidak dibuat inline)      |
| `supplier_materials`      | `@@unique([supplier_id, raw_material_id])` | upsert + is_preferred reset            |

Indexes yang dimanfaatkan: semua sudah ada dari migration sebelumnya.

---

## 5. Schema (`import/import.schema.ts`)

### 5.1 Header Map

```ts
export const RM_IMPORT_HEADERS = {
    slug: "SLUG", // ← BARU — write-once identity column
    barcode: "BARCODE",
    name: "MATERIAL NAME",
    category: "CATEGORY",
    unit: "UOM",
    moq: "MOQ",
    minStock: "MIN STOCK",
    leadTime: "LEAD TIME",
    supplier: "SUPPLIER", // supplier.code (max 15), bukan nama
    price: "PRICE",
} as const;
```

### 5.2 Row Schema

```ts
export const RMImportRowSchema = z.object({
    [RM_IMPORT_HEADERS.slug]: z.preprocess(
        sanitizeString,
        z.string().optional(),
    ),
    [RM_IMPORT_HEADERS.barcode]: z
        .string()
        .trim()
        .min(1, "Barcode wajib diisi")
        .max(50),
    [RM_IMPORT_HEADERS.name]: z
        .string()
        .trim()
        .min(1, "Material name wajib diisi")
        .max(255),
    [RM_IMPORT_HEADERS.category]: z
        .string()
        .trim()
        .min(1, "Kategori wajib diisi")
        .max(255),
    [RM_IMPORT_HEADERS.unit]: z.preprocess(
        sanitizeString,
        z.string().min(1, "UOM wajib diisi").max(100),
    ),
    [RM_IMPORT_HEADERS.moq]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().min(0).default(0),
    ),
    [RM_IMPORT_HEADERS.minStock]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().min(0).default(0),
    ),
    [RM_IMPORT_HEADERS.leadTime]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().int().min(0).default(0),
    ),
    [RM_IMPORT_HEADERS.supplier]: z.preprocess(
        sanitizeString,
        z.string().max(15).optional(),
    ),
    [RM_IMPORT_HEADERS.price]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().min(0).default(0),
    ),
});
```

> Kolom `SLUG` opsional — file tanpa SLUG tetap valid (insert-only path). File hasil export selalu punya SLUG.

### 5.3 Preview Row Type

```ts
export type RMImportPreviewRow = {
    slug: string | null; // ← BARU
    barcode: string;
    name: string;
    category: string;
    unit: string;
    min_buy: number;
    min_stock: number;
    lead_time: number;
    supplier: string | null;
    price: number;
    errors: string[]; // fatal → row dilewati worker
    warnings: string[]; // ← BARU — non-fatal, row tetap diproses
};
```

### 5.4 Job Payload Schema

```ts
export const RMImportJobPayloadSchema = z.object({
    import_id: z.string().guid(),
    mode: z.enum(["skip", "update"]),
    actorEmail: z.string().email(), // ← BARU — untuk updated_by
});
export type RMImportJobPayloadDTO = z.infer<typeof RMImportJobPayloadSchema>;
export type RMImportJobPayload = RMImportJobPayloadDTO;
```

### 5.5 Export Constants (baru)

```ts
export const RM_EXPORT_DISPLAY_HEADERS = {
    updatedBy: "UPDATED BY",
} as const;

export const RM_EXPORT_ALL_HEADERS = {
    ...RM_IMPORT_HEADERS,
    ...RM_EXPORT_DISPLAY_HEADERS,
} as const;

export const RM_EXPORT_COLUMN_KEYS = Object.keys(
    RM_EXPORT_ALL_HEADERS,
) as Array<keyof typeof RM_EXPORT_ALL_HEADERS>;

export const RM_EXPORT_MAX_ROWS = 50_000;
```

---

## 6. Service — `import.service.ts`

### 6.1 `preview(buffer)`

**Alur lengkap:**

```
1. ParseCSV(buffer)
2. Validate required headers (BARCODE, MATERIAL NAME, CATEGORY, UOM)
   SLUG tidak wajib — file lama tanpa SLUG tetap valid
3. Check row count > IMPORT_MAX_ROWS → 413
4. Skip baris kosong
5. Build rowObj per baris → RMImportRowSchema.safeParse()
   - success → preview row (errors: [], warnings: [])
   - failure → preview row (errors: Zod messages)
6. Batch-validate supplier codes vs DB (hanya rows tanpa Zod error)
   - prisma.supplier.findMany({ where: { code: { in: [...] } }, select: { code, deleted_at } })
   - deleted → error; tidak ditemukan → error
7. 6-case identity matrix (hanya rows tanpa errors setelah step 6):
   a. Batch lookup: prisma.rawMaterial.findMany({
        where: { OR: [{ slug: { in: [...slugSet] } }, { barcode: { in: [...barcodeSet] } }] },
        select: { id, slug, barcode, deleted_at }
      })
   b. Build bySlug Map + byBarcode Map
   c. Apply per row (lihat §6.2)
8. Intra-file BARCODE dedup (lihat §6.3)
9. Count valid/invalid SETELAH matrix (bukan setelah step 5)
10. Cache 300s → return ResponseRMImportPreviewDTO
```

### 6.2 Identity Matrix (6 Case)

| #   | Kondisi                                     | Hasil                                                                                                                |
| --- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| 1   | SLUG kosong, BARCODE ada di DB              | `warnings.push("Barcode sudah ada — akan di-update")`                                                                |
| 2   | SLUG kosong, BARCODE baru                   | `warnings.push("Barcode baru — akan di-create")`                                                                     |
| 3   | SLUG ada, BARCODE sama dengan record di DB  | Update by slug — no warning                                                                                          |
| 4   | SLUG ada, BARCODE beda, barcode bebas di DB | `warnings.push("BARCODE berubah dari X ke Y")`                                                                       |
| 5   | SLUG ada, BARCODE ditempati RM lain         | `errors.push("BARCODE sudah dipakai RM lain")`                                                                       |
| 6   | SLUG tidak dikenal di DB                    | `errors.push("SLUG tidak dikenal. Hapus nilai SLUG di baris ini lalu upload ulang — sistem akan match by BARCODE.")` |

Tambahan restore notice (case 1, 3, 4): jika `deleted_at != null` → `warnings.push("RM di trash — akan di-restore saat mode update")`.

### 6.3 Intra-file BARCODE Dedup

```
key = slug ?? barcode
keysByBarcode: Map<barcode, Set<key>>

Setelah loop matrix:
  for setiap valid row:
    jika keysByBarcode.get(row.barcode).size > 1:
      errors.push("BARCODE duplikat di file — baris lain memakai BARCODE yang sama")
```

### 6.4 `execute(importId, mode, actorEmail)`

```ts
export const execute = async (
    importId: string,
    mode: "skip" | "update",
    actorEmail: string, // ← BARU
): Promise<ResponseEnqueueRMImportDTO> => {
    const lockKey = `${PREFIX}:lock:${importId}`;
    // Lock TTL 1800s (intentional — worker bisa jalan sampai 30 menit untuk file besar).
    // SOP mencontohkan 60s, tapi lock di-release eksplisit saat worker selesai/gagal;
    // TTL hanya failsafe jika worker crash tanpa cleanup.
    const locked = await redisClient.set(lockKey, "1", "EX", 1800, "NX");
    if (!locked) throw new ConflictError("Proses import sedang berjalan");

    try {
        const cache = await ImportCacheService.get<ResponseRMImportPreviewDTO>(
            PREFIX,
            importId,
        );
        if (!cache || cache.valid <= 0)
            throw new BadRequestError(
                "Data preview tidak valid atau sudah kadaluwarsa",
            );

        await enqueueRMImport(importId, mode, actorEmail); // ← pass actorEmail
        return { import_id: importId, jobId: importId, state: "queued" };
    } catch (err) {
        await redisClient.del(lockKey);
        throw err;
    }
};
```

---

## 7. Controller — `import.controller.ts`

```ts
export const executeHandler = async (c: Context) => {
    const { import_id, mode } = getValidated<RequestExecuteRMImportDTO>(
        c,
        "json",
    );
    const actorEmail = (c.get("user") as RequestUser).email; // ← BARU
    const data = await importService.execute(
        import_id,
        mode ?? "update",
        actorEmail,
    );
    await logActivity(
        c,
        "CREATE",
        `Enqueued RM import ${import_id} in mode ${mode ?? "update"}`,
    );
    return sendSuccess(c, data, 202);
};
```

---

## 8. Queue — `queue/rm-import.queue.ts`

```ts
export const enqueueRMImport = async (
    importId: string,
    mode: ImportMode,
    actorEmail: string, // ← BARU
): Promise<void> => {
    await rmImportQueue.add(
        "rm-import",
        { import_id: importId, mode, actorEmail },
        {
            jobId: importId,
            attempts: 3,
            backoff: { type: "exponential", delay: 5000 },
            removeOnComplete: { age: 3600, count: 100 },
            removeOnFail: false,
        },
    );
};
```

---

## 9. Worker — `queue/rm-import.worker.ts`

```
processRMImportJob(job):
  1. Parse payload → { import_id, mode, actorEmail }
  2. Get cache → extend TTL 30m
  3. Filter valid rows → dedupe by barcode (last wins)
  4. Collect unique category/unit/supplier-code sets
  5. $tx getOrCreate category + unit (parallel Promise.all)
     → { maxWait: 60000, timeout: 120000 } (master data tx — bisa besar)
  6. Lookup supplier IDs by code (deleted_at: null) → supplierMap
     Missing codes → warnings (diabaikan, bukan error fatal)
  7. chunkArray(rowsToProcess, 500):
     for each chunk:
       try:
         await $transaction(async tx => {
             bulkUpsertRawMaterials(tx, chunk, mode, categoryMap, unitMap, actorEmail)
             bulkUpsertSupplierMaterials(tx, result.upserted, chunk, supplierMap)
         }, { maxWait: 10000, timeout: 60000 })   ← SOP-aligned
         accumulate counters
       catch P2002:
         warnings.push(`Chunk ${i+1} dilewati karena konflik unik`)
         continue
       catch other:
         throw (BullMQ retry)
  8. ImportCacheService.remove + redisClient.del(lockKey)
  9. return { import_id, total, created, updated, skipped, restored, warnings[:100] }
```

---

## 10. Bulk Upsert — `bulk/bulk.upsert.ts`

### 10.1 Type

```ts
export type BulkRMRow = RMImportPreviewRow & {
    updated_by: string; // ← BARU
};
```

### 10.2 Phase U — rows dengan slug (mode=update saja)

```sql
UPDATE raw_materials SET
    barcode               = CAST(v.barcode AS VARCHAR),
    name                  = v.name,
    min_stock             = CAST(v.min_stock AS NUMERIC),
    unit_id               = CAST(v.unit_id AS INTEGER),
    raw_mat_categories_id = CAST(v.cat_id AS INTEGER),
    updated_by            = v.updated_by,
    updated_at            = NOW(),
    deleted_at            = NULL
FROM (VALUES ...) AS v(slug, barcode, name, min_stock, unit_id, cat_id, updated_by)
WHERE raw_materials.slug = v.slug
RETURNING id, barcode
```

> `slug` **tidak masuk SET** — write-once invariant.

### 10.3 Phase I — rows tanpa slug

**mode=update:**

```sql
INSERT INTO raw_materials
    (id, barcode, slug, name, min_stock, unit_id, raw_mat_categories_id, updated_by, created_at, updated_at)
VALUES (...)
ON CONFLICT (barcode) DO UPDATE SET
    name                  = EXCLUDED.name,
    min_stock             = EXCLUDED.min_stock,
    unit_id               = EXCLUDED.unit_id,
    raw_mat_categories_id = EXCLUDED.raw_mat_categories_id,
    updated_by            = EXCLUDED.updated_by,
    updated_at            = NOW(),
    deleted_at            = NULL
RETURNING id, barcode
```

**mode=skip:**

```sql
INSERT INTO raw_materials (...)
VALUES (...)
ON CONFLICT (barcode) DO NOTHING
RETURNING id, barcode
```

> **Slug generation (INSERT baru Phase I):** setiap baris yang masuk Phase I dan barcodenya belum ada di DB akan di-INSERT dengan `slug = normalizeSlug(name).slice(0, 200) + "-" + normalizeSlug(barcode)`. Slug tidak pernah masuk SET di Phase U maupun Phase I ON CONFLICT DO UPDATE — write-once invariant.

> **mode=skip semantics:**
>
> - **Phase U** (slug rows): dilewati seluruhnya. Slug rows pasti existing di DB (unknown slug di-error di preview via case 6, tidak sampai ke worker). Jadi mode=skip → skip semua slug rows → `skipped += slugRows.length`.
> - **Phase I** (barcode rows): `DO NOTHING` untuk barcode yang sudah ada → `skipped++`. Barcode **baru tetap di-INSERT** (create) — semantik "skip" = "skip existing, create new" bukan "skip everything".
> - `supplier_materials` hanya diupdate untuk baris yang benar-benar di-upsert/insert; slug rows yang di-skip → supplier_materials mereka tidak disentuh.

### 10.4 Accurate Counters

Pre-select sebelum chunk tx:

```ts
const existing = await db.$queryRaw<
    { barcode: string; deleted_at: Date | null }[]
>`
    SELECT barcode, deleted_at FROM raw_materials
    WHERE barcode IN (${Prisma.join(barcodes)})
`;
const existingSet = new Set(existing.map((r) => r.barcode));
const deletedSet = new Set(
    existing.filter((r) => r.deleted_at !== null).map((r) => r.barcode),
);
```

Setelah RETURNING: classify dari set (bukan `xmax=0` heuristic atau mode-heuristic):

- `barcode` tidak di `existingSet` → `created++`
- `barcode` di `existingSet` dan di `deletedSet` (mode=update) → `restored++`, warning
- `barcode` di `existingSet` dan bukan `deletedSet` → `updated++`
- Phase U selalu `updated++` (slug rows adalah existing by definition)
- mode=skip: `skipped = chunk.length - upserted.length`

### 10.5 `bulkUpsertSupplierMaterials` — tidak berubah secara signature

Fungsi tetap menerima `upserted: UpsertedRM[]` dari Phase U + Phase I (gabungan), chunk asli, dan supplierMap. Logic internal tidak berubah.

---

## 11. RM Export — `rm.service.ts`

### 11.1 Konstanta (di `import/import.schema.ts`)

Lihat §5.5 — `RM_EXPORT_ALL_HEADERS`, `RM_EXPORT_COLUMN_KEYS`, `RM_EXPORT_MAX_ROWS`.

### 11.2 `exportCsv(query: QueryRMDTO): Promise<Buffer>`

```
1. Hitung total dengan where filter → jika > RM_EXPORT_MAX_ROWS → 400
2. findMany dengan include:
   - unit (name)
   - raw_mat_category (name)
   - supplier_materials: { where: { is_preferred: true }, include: { supplier: true }, take: 1 }
3. Map tiap baris ke row object:
   {
     slug:      rm.slug,
     barcode:   rm.barcode ?? "",
     name:      rm.name,
     category:  rm.raw_mat_category?.name ?? "",
     unit:      rm.unit?.name ?? "",
     moq:       preferred?.min_buy?.toNumber() ?? 0,
     minStock:  rm.min_stock?.toNumber() ?? 0,
     leadTime:  preferred?.lead_time ?? 0,
     supplier:  preferred?.supplier.code ?? "",
     price:     preferred?.unit_price.toNumber() ?? 0,
     updatedBy: rm.updated_by ?? "",
   }
   Key mapping: kolom key = key di RM_EXPORT_ALL_HEADERS
4. ExcelJS Workbook → sheet.columns (header = RM_EXPORT_ALL_HEADERS[key])
5. return wb.csv.writeBuffer()
```

> Export hanya preferred supplier per RM. RM tanpa preferred → supplier/price/moq/leadTime kosong (0 / "").  
> Round-trip terjaga: kolom import (SLUG, BARCODE, ..., SUPPLIER) identik antara export output dan `RM_IMPORT_HEADERS`.

### 11.3 Controller & Route

**`rm.controller.ts`** — tambah:

```ts
export const exportCsvHandler = async (c: Context) => {
    const query = getValidated<QueryRMDTO>(c, "query");
    const buffer = await rmService.exportCsv(query);
    c.header("Content-Type", "text/csv; charset=utf-8");
    c.header("Content-Disposition", 'attachment; filename="rm-export.csv"');
    return c.body(buffer);
};
```

**`rm.route.ts`** — tambah sebelum `/:slug`:

```ts
rmRoute.get(
    "/export",
    requirePerm("inventory:rm:read"),
    validate("query", QueryRMSchema),
    exportCsvHandler,
);
```

---

## 12. Routes — Ringkasan Endpoint

| #   | Method | Path                                      | Auth                 | Body/Query            | Resp           | Keterangan                      |
| --- | ------ | ----------------------------------------- | -------------------- | --------------------- | -------------- | ------------------------------- |
| 1   | GET    | `/inventory/rm/export`                    | `inventory:rm:read`  | `QueryRMSchema`       | `text/csv` 200 | **BARU**                        |
| 2   | POST   | `/inventory/rm/import/preview`            | `inventory:rm:read`  | `multipart file`      | 201            | Update: tambah SLUG col         |
| 3   | GET    | `/inventory/rm/import/preview/:import_id` | `inventory:rm:read`  | —                     | 200            | Update: rows punya `warnings[]` |
| 4   | POST   | `/inventory/rm/import/execute`            | `inventory:rm:write` | `{ import_id, mode }` | 202            | actorEmail dari request context |
| 5   | GET    | `/inventory/rm/import/status/:import_id`  | `inventory:rm:read`  | —                     | 200            | Tidak berubah                   |

---

## 13. Error Catalog

| HTTP | Trigger                          | Message                                                           |
| ---- | -------------------------------- | ----------------------------------------------------------------- |
| 400  | File kosong / header only        | "File kosong atau hanya berisi header"                            |
| 400  | Header wajib hilang              | "Header wajib 'X' tidak ditemukan"                                |
| 400  | execute — cache hilang / valid=0 | "Data preview tidak valid atau sudah kadaluwarsa"                 |
| 400  | export — > MAX_ROWS              | "Data terlalu besar (N baris). Gunakan filter. Maks 50000 baris." |
| 404  | getPreview — cache expired       | "Sesi import tidak ditemukan atau sudah kadaluwarsa"              |
| 404  | getStatus — job tidak ada        | "Job import tidak ditemukan"                                      |
| 409  | execute — lock NX gagal          | "Proses import sedang berjalan"                                   |
| 413  | preview — > IMPORT_MAX_ROWS      | "Maksimal data import adalah N baris"                             |

Preview row errors (non-HTTP, masuk `errors[]`):

- Zod validation failures
- Supplier code tidak ditemukan / deleted
- SLUG tidak dikenal (case 6)
- BARCODE ditempati RM lain (case 5)
- BARCODE duplikat di file

Preview row warnings (masuk `warnings[]`, row tetap diproses):

- Case 1: "Barcode sudah ada — akan di-update"
- Case 2: "Barcode baru — akan di-create"
- Case 4: "BARCODE berubah dari X ke Y"
- Restore: "RM di trash — akan di-restore saat mode update"

---

## 14. Testing

**Lokasi:** `api/src/test/inventory/rm/import/`

### 14.1 `import.service.test.ts` — Update + Tambah

Update existing:

- Semua mock row header tambah kolom `"SLUG"` (atau pastikan index masih valid)
- Semua preview row assertions tambah `warnings: []` check
- Happy path: `res.rows[0].slug` = null (file tanpa SLUG)

Tambah baru:

```
Identity matrix (6 case):
  case 1: SLUG kosong + BARCODE ada di DB → warning "akan di-update"
  case 2: SLUG kosong + BARCODE baru → warning "akan di-create"
  case 3: SLUG ada + BARCODE sama → no error, no warning
  case 4: SLUG ada + BARCODE beda (free) → warning "BARCODE berubah"
  case 5: SLUG ada + BARCODE milik RM lain → error
  case 6: SLUG tidak dikenal → error

Restore notice:
  SLUG kosong + BARCODE ada di DB + deleted_at != null
    → warning "RM di trash — akan di-restore saat mode update"

Intra-file dedup:
  Dua baris: { slug: null, barcode: "RM-001" }, { slug: null, barcode: "RM-001" }
    → kedua baris invalid (errors berisi "BARCODE duplikat di file")

Count after matrix:
  Baris yang error di step matrix (case 5/6) dihitung invalid meski Zod valid
```

### 14.2 `import.worker.test.ts` — Update

- `processRMImportJob` mock payload tambah `actorEmail: "test@example.com"`
- Assert `raw_materials.updated_by = actorEmail` (jika integration test)
- Tambah: P2002 di chunk → skip chunk, push warning, tidak rethrow

### 14.3 `import.route.test.ts` — Update

- POST `/preview` → mock row tambah SLUG col
- Response preview rows punya `warnings` field

### 14.4 Test Export (baru di `rm.routes.test.ts` atau file baru)

```
GET /export:
  happy path → 200, Content-Type text/csv
  with preferred supplier → kolom SUPPLIER/PRICE terisi
  without preferred supplier → SUPPLIER = "", PRICE = 0
  > MAX_ROWS → 400
  unauthenticated → 401
```

---

## 15. SOP Compliance

| Rule (ID)                                                        | Applies? | How the design satisfies it                                                                                                                                                                        |
| ---------------------------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema 4-pair + Iron Law (R005)                                  | Yes      | `RequestExecuteRMImportSchema`+DTO, `ParamRMImportSchema`+DTO, `RMImportJobPayloadSchema`+DTO; response types TS-only (no derived Request\* variants)                                              |
| Mutation handler logActivity (R002)                              | Yes      | `executeHandler` calls `logActivity(c, "CREATE", ...)` setelah enqueue; `exportCsvHandler` adalah GET → exempt                                                                                     |
| ≥2 mutations → $transaction (R003)                               | Yes      | Semua chunk upsert (raw_materials + supplier_materials) dibungkus `$transaction`; master data getOrCreate dalam tx tersendiri                                                                      |
| Single mutation try/catch (R007)                                 | N/A      | Tidak ada `update`/`delete`/`upsert` ORM tunggal di service layer; semua via raw SQL dalam tx                                                                                                      |
| ApiResponse not c.json (R004)                                    | Yes      | Semua handler pakai `sendSuccess(c, data, status)`; export handler pakai `c.body(buffer)` dengan explicit header (non-JSON response, dikecualikan)                                                 |
| Route default export (R006)                                      | Yes      | `export default importRoute` sudah ada; `rmRoute` sudah ada                                                                                                                                        |
| DB-isolation — only service touches prisma (D1)                  | Yes      | Prisma hanya di `import.service.ts`, `rm.service.ts`, dan worker; controller tidak import prisma                                                                                                   |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes      | route → controller → service → schema; bulk.upsert.ts tidak import service layer; tidak ada cross-feature service import                                                                           |
| Index design (backend-database)                                  | Yes      | Tidak ada kolom where/orderBy baru; semua index sudah ada (`slug @unique`, `barcode @unique`, `deleted_at`)                                                                                        |
| Raw SQL safety (backend-service §B)                              | Yes      | Semua SQL via `Prisma.sql` + `Prisma.join(values)`; row types explicit (no `any[]`); tidak ada `$queryRawUnsafe`; multi-statement dalam `$transaction`                                             |
| HTTP status codes (backend-controller-routes)                    | Yes      | preview=201, execute=202, export/getPreview/getStatus=200; 409 lock, 413 too large, 404 not found                                                                                                  |
| Type safety — no any (backend-type-safety)                       | Yes      | `RMImportJobPayload` typed; bulk upsert row types explicit; worker job payload parsed via Zod; no `any[]` in `$queryRaw`                                                                           |
| Testing — unit + integration (backend-testing)                   | Yes      | Unit: service business logic (6-case matrix, lock, counters); integration: route via `app.request`; worker: `processRMImportJob` called directly                                                   |
| Import pipeline (backend-import-pipeline)                        | Yes      | BullMQ + Redis lock NX; lock released in catch + worker finally; chunk 500 per tx; P2002 per-chunk catch; worker registered `src/worker.ts`; `jobId=import_id` idempotent; `actorEmail` di payload |
| Export CSV (backend-export-csv)                                  | Yes      | `text/csv` + ExcelJS `wb.csv.writeBuffer()`; header identik dengan `RM_IMPORT_HEADERS` (round-trip); `RM_EXPORT_MAX_ROWS` cap; `Content-Disposition` attachment                                    |

---

## 16. Referensi

- **FG import** (referensi implementasi): `src/modules/application/inventory/fg/import/`
- **Supplier import** (pola SLUG+CODE lain): `src/modules/application/suppliers/import/`
- **SOP gate**: `docs/conventions/sop-design-rules.md`, `docs/conventions/check-conventions.md`
- **Skills**: `backend-import-pipeline`, `backend-dev-flow`, `backend-service`, `backend-export-csv`, `backend-testing`
