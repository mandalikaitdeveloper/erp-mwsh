# Spec: Inventory RM Import Module

**Date:** 2026-06-29
**Branch:** `feature/inventory-rm-import`
**Author:** Epheyy
**Status:** ✅ Approved for implementation

---

## 0. Meta

| Item          | Value                                                                     |
| ------------- | ------------------------------------------------------------------------- |
| Base path     | `/api/app/inventory/rm/import`                                            |
| Source        | `src/modules/application/inventory/rm/import/`                            |
| Worker entry  | `src/worker.ts` → `createRMImportWorker()`                                |
| Tests         | `src/test/inventory/rm/import/`                                           |
| Prisma models | `RawMaterial`, `Supplier`, `SupplierMaterial`, `Unit`, `RawMatCategories` |
| Queue name    | `rm-import` (test: `test-rm-import`)                                      |

Import massal Raw Material dari file **CSV**. Alur 3-langkah async: **preview → review → execute → poll status**. Pemrosesan berat dijalankan worker terpisah (BullMQ) agar HTTP tidak blocking.

---

## 1. Scope & Fitur

| Fitur              | Method | Path                  | Status HTTP |
| ------------------ | ------ | --------------------- | ----------- |
| Preview upload     | POST   | `/preview`            | **201**     |
| Ambil preview rows | GET    | `/preview/:import_id` | 200         |
| Execute (enqueue)  | POST   | `/execute`            | **202**     |
| Poll status        | GET    | `/status/:import_id`  | 200         |

**Out of scope:**

- XLSX support — CSV only
- Export CSV round-trip endpoint — fitur RM export adalah scope terpisah
- Rollback parsial — chunk yang sudah commit tidak di-rollback; retry job ulang dari awal (upsert idempoten by barcode)
- Template download — FE generate dari `RM_IMPORT_HEADERS`

---

## 2. Arsitektur & Flow

### Layer map

```
rm.route.ts → rmRoute.route("/import", importRoute)  ← SEBELUM /:slug
  │  gate: authenticate + requireActive (diwarisi appRoutes)
  │  requirePerm per route (inline di import.route.ts)
  ▼
import.route.ts
  POST /preview              requirePerm("inventory:rm:write")
  GET  /preview/:import_id   requirePerm("inventory:rm:read")
  POST /execute              requirePerm("inventory:rm:write")
  GET  /status/:import_id    requirePerm("inventory:rm:read")
  ▼
import.controller.ts
  previewHandler  → parseBody + Buffer → importService.preview → 201
  executeHandler  → getValidated json → importService.execute → logActivity → 202
  getPreviewHandler → getValidated param → importService.getPreview → 200
  getStatusHandler  → getValidated param → importService.getStatus → 200
  ▼
import.service.ts
  preview(buffer)    → ParseCSV → parseRow (Zod) per baris → ImportCacheService.save (TTL 300s)
  execute(dto)       → acquireLock NX 60s → cek cache valid>0 → enqueueRMImport → jobId
  getPreview(id)     → ImportCacheService.get
  getStatus(id)      → rmImportQueue.getJob → map state → release lock jika terminal
  ▼
BullMQ queue (rm-import) ◄── Redis ──► ImportCacheService
  ▼ worker (proses terpisah)
rm-import.worker.ts → processRMImportJob
  ambil cache → extend TTL 30min
  filter valid rows → dedupe barcode (last wins)
  kumpulkan unique: categories, units, suppliers
  $transaction: getOrCreate masters (lib/get-or-create.ts)
  chunk 500: bulkUpsertRawMaterials + bulkUpsertSupplierMaterials
  job.updateProgress(pct)
  hapus cache + release lock
  return RMImportJobResult
```

### Mermaid — alur penuh

```mermaid
sequenceDiagram
    autonumber
    actor FE as Frontend
    participant C as import.controller
    participant S as import.service
    participant R as Redis
    participant Q as BullMQ
    participant W as Worker
    participant DB as Postgres

    FE->>C: POST /preview (multipart file CSV)
    C->>C: parseBody → Buffer
    C->>S: preview(buffer)
    S->>S: ParseCSV → parseRow (Zod) per baris
    S->>R: cache rows (rm:import:<id>, TTL 300s)
    C-->>FE: 201 {import_id, total, valid, invalid}

    FE->>C: GET /preview/:import_id
    C->>S: getPreview(import_id)
    S->>R: ImportCacheService.get
    C-->>FE: 200 {rows[], createdAt, total, valid, invalid}

    FE->>C: POST /execute {import_id, mode}
    C->>S: execute(dto)
    S->>R: SET lock NX 60s (rm:import:lock:<id>)
    alt lock gagal
        S-->>C: 409 "Import sedang diproses"
    else
        S->>Q: enqueueRMImport(import_id, mode)
        C->>C: logActivity CREATE "Import RM enqueued"
        C-->>FE: 202 {import_id, jobId, state:"queued"}
    end

    Q-->>W: job {import_id, mode}
    W->>R: ambil cache + extend TTL 30min
    W->>DB: $transaction getOrCreate masters
    loop chunk 500
        W->>DB: bulkUpsertRawMaterials + bulkUpsertSupplierMaterials
        W->>Q: job.updateProgress(pct)
    end
    W->>R: hapus cache + release lock

    loop poll tiap 1.5s
        FE->>C: GET /status/:import_id
        C->>S: getStatus(import_id)
        C-->>FE: 200 {state, progress, result?, failedReason?}
    end
```

---

## 3. DTO / Schema (SSOT)

**File:** `import/import.schema.ts`

```ts
import { z } from "zod";
import { SupplierSource, SupplierCurrency } from "@prisma/client";

// ─── Header map ───────────────────────────────────────────────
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
    currency: "CURRENCY",
    price: "PRICE",
} as const;

// ─── Sanitizers ───────────────────────────────────────────────
// "" / null / undefined → 0; strip "%, ,\s"; NaN → 0
const sanitizeNumber = (val: unknown): unknown => {
    /* see impl */
};
// trim; "" → undefined
const sanitizeString = (val: unknown): unknown => {
    /* see impl */
};

// ─── Row schema ───────────────────────────────────────────────
export const RMImportRowSchema = z.object({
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
        z.string().max(100).optional(),
    ),
    [RM_IMPORT_HEADERS.source]: z.preprocess(
        sanitizeString,
        z.enum(["LOCAL", "IMPORT"]).optional().default("LOCAL"),
    ),
    [RM_IMPORT_HEADERS.country]: z.preprocess(
        sanitizeString,
        z.string().max(100).optional(),
    ),
    [RM_IMPORT_HEADERS.currency]: z.preprocess(
        sanitizeString,
        z.enum(["IDR", "USD", "CNY", "EUR"]).optional().default("IDR"),
    ),
    [RM_IMPORT_HEADERS.price]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().min(0).default(0),
    ),
});

// ─── Execute body ─────────────────────────────────────────────
export const RequestExecuteRMImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
    mode: z.enum(["skip", "update"]).optional().default("update"),
});
export type RequestExecuteRMImportDTO = z.infer<
    typeof RequestExecuteRMImportSchema
>;

// ─── Param ────────────────────────────────────────────────────
export const ParamRMImportSchema = z.object({
    import_id: z.string().min(1, "Import ID wajib dilampirkan"),
});
export type ParamRMImportDTO = z.infer<typeof ParamRMImportSchema>;

// ─── Response / job types ─────────────────────────────────────
export type ImportMode = "skip" | "update";

export type RMImportPreviewRow = {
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
    currency: SupplierCurrency;
    price: number;
    errors: string[];
};

export type ResponseRMImportDTO = {
    import_id: string;
    total: number;
    valid: number;
    invalid: number;
};

export type ResponseRMImportPreviewDTO = ResponseRMImportDTO & {
    rows: RMImportPreviewRow[];
    createdAt: number;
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
    warnings: string[]; // capped 100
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

### Field table

| Kolom CSV       | Key        | Wajib | Default | Target DB                                         |
| --------------- | ---------- | ----- | ------- | ------------------------------------------------- |
| `BARCODE`       | `barcode`  | ✅    | —       | `raw_materials.barcode` (key konflik)             |
| `MATERIAL NAME` | `name`     | ✅    | —       | `raw_materials.name`                              |
| `CATEGORY`      | `category` | ✅    | —       | `getOrCreateRMCategory` → `raw_mat_categories_id` |
| `UOM`           | `unit`     | ✅    | —       | `getOrCreateUnit` → `unit_id`                     |
| `MOQ`           | `moq`      | ❌    | `0`     | `supplier_materials.min_buy`                      |
| `MIN STOCK`     | `minStock` | ❌    | `0`     | `raw_materials.min_stock`                         |
| `LEAD TIME`     | `leadTime` | ❌    | `0`     | `supplier_materials.lead_time`                    |
| `SUPPLIER`      | `supplier` | ❌    | —       | `getOrCreateSupplier` → `supplier_id`             |
| `LOCAL/IMPORT`  | `source`   | ❌    | `LOCAL` | `suppliers.source`                                |
| `COUNTRY`       | `country`  | ❌    | `""`    | `suppliers.country`                               |
| `CURRENCY`      | `currency` | ❌    | `IDR`   | `suppliers.currency` (IDR\|USD\|CNY\|EUR)         |
| `PRICE`         | `price`    | ❌    | `0`     | `supplier_materials.unit_price`                   |

---

## 4. Routing

```ts
// import.route.ts
importRoute.post(
    "/preview",
    requirePerm("inventory:rm:write"),
    previewHandler, // multipart — no validate middleware
);
importRoute.get(
    "/preview/:import_id",
    requirePerm("inventory:rm:read"),
    validate("param", ParamRMImportSchema),
    getPreviewHandler,
);
importRoute.post(
    "/execute",
    requirePerm("inventory:rm:write"),
    validate("json", RequestExecuteRMImportSchema),
    executeHandler,
);
importRoute.get(
    "/status/:import_id",
    requirePerm("inventory:rm:read"),
    validate("param", ParamRMImportSchema),
    getStatusHandler,
);

// rm.route.ts — tambahkan SEBELUM /:slug
rmRoute.route("/import", importRoute);
```

---

## 5. Service Logic

### `preview(buffer: Buffer)`

1. `ParseCSV(buffer)` → `string[][]`
2. Cek `rawRows.length <= 1` → `BadRequestError("File kosong atau hanya berisi header")`
3. Ambil baris pertama sebagai header, validasi header wajib (`BARCODE`, `MATERIAL NAME`, `CATEGORY`, `UOM`)
4. Baris kosong (semua cell kosong) → skip
5. Per baris: `RMImportRowSchema.safeParse(rowObj)` → kumpulkan `errors[]`
6. Hitung `total`, `valid`, `invalid`
7. Cek `total > MAX_ROWS (5000)` → `BadRequestError("File melebihi batas maksimum 5000 baris")`
8. `import_id = crypto.randomUUID()`
9. `ImportCacheService.save("rm:import", import_id, { rows, total, valid, invalid }, 300)`
10. Return `ResponseRMImportDTO`

### `execute(dto: RequestExecuteRMImportDTO)`

1. Ambil cache → jika tidak ada → `BadRequestError("Import session tidak ditemukan atau sudah kadaluarsa")`
2. Cek `valid <= 0` → `BadRequestError("Tidak ada baris valid untuk diimport")`
3. `SET rm:import:lock:<import_id> NX EX 60` → jika gagal → `ConflictError("Import sedang diproses, coba lagi sebentar")`
4. `enqueueRMImport(import_id, mode)` — jobId = import_id
5. Return `ResponseEnqueueRMImportDTO`

### `getStatus(import_id: string)`

1. `rmImportQueue.getJob(import_id)` → jika tidak ada → `NotFoundError("Import job tidak ditemukan")`
2. Map BullMQ state → `ImportJobState`
3. Jika state terminal (completed/failed) → release lock (`DEL rm:import:lock:<import_id>`)
4. Return `ResponseRMImportStatusDTO`

### `getPreview(import_id: string)`

1. `ImportCacheService.get("rm:import", import_id)` → jika tidak ada → `NotFoundError("Import preview tidak ditemukan atau sudah kadaluarsa")`
2. Return rows + meta

---

## 6. Worker — processRMImportJob

### Job payload

```ts
// rm-import.queue.ts
export type RMImportJobPayload = {
    import_id: string;
    mode: ImportMode;
};
```

### Algorithm

```
1. Validate job.data dengan RMImportJobPayloadSchema (Zod)
2. job.updateProgress(5)
3. ImportCacheService.get("rm:import", import_id) → throw jika tidak ada
4. ImportCacheService.extendTTL("rm:import", import_id, 1800)
5. job.updateProgress(10)
6. validRows = cache.rows.filter(r => r.errors.length === 0)
7. Deduplicate by barcode (Map, last occurrence wins)
8. Kumpulkan: categoryNames (Set), unitNames (Set), supplierNames (Set)
9. job.updateProgress(20)

10. prisma.$transaction(async (tx) => {
      categoryMap = {}
      for name of categoryNames:
          { id } = await getOrCreateRMCategory(tx, name)
          categoryMap[name] = id

      unitMap = {}
      for name of unitNames:
          { id } = await getOrCreateUnit(tx, name)
          unitMap[name] = id

      supplierMap = {}
      warnings = []
      for name of supplierNames:
          { id, restored } = await getOrCreateSupplier(tx, { name, source, country, currency })
          if restored: warnings.push(`Supplier "${name}" dipulihkan dari trash`)
          supplierMap[name] = id
    }, { maxWait: 60000, timeout: 120000 })

11. job.updateProgress(35)

12. counters = { created: 0, updated: 0, skipped: 0, restored: 0 }
13. chunks = chunkArray(rowsToProcess, 500)
14. for (i, chunk) of chunks:
      { upserted, skipped, restored, chunkWarnings } =
          await bulkUpsertRawMaterials(prisma, chunk, mode, categoryMap, unitMap)
      await bulkUpsertSupplierMaterials(prisma, upserted, chunk, supplierMap)
      counters.created   += upserted.filter(r => r.op === 'insert').length
      counters.updated   += upserted.filter(r => r.op === 'update').length
      counters.skipped   += skipped
      counters.restored  += restored
      warnings.push(...chunkWarnings)
      job.updateProgress(35 + Math.floor((i+1)/chunks.length * 55))

15. ImportCacheService.remove("rm:import", import_id)
16. DEL rm:import:lock:<import_id>

17. return { import_id, total: cache.total, ...counters, warnings: warnings.slice(0,100) }
```

---

## 7. Bulk Upsert

### `bulkUpsertRawMaterials(prisma, chunk, mode, categoryMap, unitMap)`

**`mode: update`:**

```sql
INSERT INTO raw_materials (id, barcode, slug, name, min_stock, unit_id, raw_mat_categories_id, created_at, updated_at)
VALUES ${Prisma.join(values)}
ON CONFLICT (barcode) DO UPDATE SET
    name                  = EXCLUDED.name,
    min_stock             = EXCLUDED.min_stock,
    unit_id               = EXCLUDED.unit_id,
    raw_mat_categories_id = EXCLUDED.raw_mat_categories_id,
    updated_at            = NOW(),
    deleted_at            = NULL
RETURNING id, barcode,
    (xmax = 0) AS is_insert,
    (deleted_at IS NOT NULL) AS was_deleted
```

**`mode: skip`:**

```sql
INSERT INTO raw_materials (...)
VALUES ${Prisma.join(values)}
ON CONFLICT (barcode) DO NOTHING
RETURNING id, barcode
```

Baris di-skip (tidak di-RETURNING) dihitung dari `chunk.length - upserted.length`.

### `bulkUpsertSupplierMaterials(prisma, upserted, chunk, supplierMap)`

Hanya untuk baris yang punya SUPPLIER dan masuk ke `upserted` (tidak di-skip):

1. Kumpulkan `raw_material_id` dari `upserted`
2. Reset `is_preferred = false` untuk semua `supplier_materials` yang `raw_material_id IN (...)`
3. Insert:

```sql
INSERT INTO supplier_materials
    (supplier_id, raw_material_id, unit_price, min_buy, lead_time, is_preferred, created_at, updated_at)
VALUES ${Prisma.join(smValues)}
ON CONFLICT (supplier_id, raw_material_id) DO UPDATE SET
    unit_price   = EXCLUDED.unit_price,
    min_buy      = EXCLUDED.min_buy,
    lead_time    = EXCLUDED.lead_time,
    is_preferred = TRUE,
    updated_at   = NOW()
```

### `getOrCreateSupplier(tx, { name, source, country, currency })`

```ts
const slug = normalizeSlug(name);
// Cek apakah ada (aktif atau deleted)
const existing = await tx.supplier.findUnique({
    where: { slug },
    select: { id: true, deleted_at: true },
});
if (existing) {
    if (existing.deleted_at !== null) {
        await tx.supplier.update({
            where: { slug },
            data: { deleted_at: null },
        });
        return { id: existing.id, restored: true };
    }
    return { id: existing.id, restored: false };
}
const created = await tx.supplier.create({
    data: { slug, name, source, country, currency, addresses: "" },
    select: { id: true },
});
return { id: created.id, restored: false };
```

Fungsi ini ditambahkan ke **`src/lib/get-or-create.ts`**.

---

## 8. Queue & Worker Registration

### `config/queue.ts` — tambah entry

```ts
export const QUEUES = {
    // ... existing ...
    RM_IMPORT: `${prefix}rm-import`,
} as const;
```

### `queue/rm-import.queue.ts`

```ts
export const rmImportQueue = new Queue<RMImportJobPayload>(QUEUES.RM_IMPORT, {
    connection: bullConnection,
    defaultJobOptions: {
        attempts: 3,
        backoff: { type: "exponential", delay: 5000 },
        removeOnComplete: { count: 100 },
        removeOnFail: { count: 50 },
    },
});

export const enqueueRMImport = async (import_id: string, mode: ImportMode) =>
    rmImportQueue.add("rm-import", { import_id, mode }, { jobId: import_id });
```

### `worker.ts` — tambah registrasi

```ts
import { createRMImportWorker } from "./modules/application/inventory/rm/import/queue/rm-import.worker.js";

const rmImportWorker = createRMImportWorker();
rmImportWorker.on("error", (err) =>
    logger.error(`Worker error on queue '${QUEUES.RM_IMPORT}'`, {
        error: err.message,
    }),
);
workers.push(rmImportWorker);
logger.info(`Registered worker for queue: ${QUEUES.RM_IMPORT}`);
```

---

## 9. Error Catalog

| HTTP    | Class             | Message                                                  | Trigger                                                 |
| ------- | ----------------- | -------------------------------------------------------- | ------------------------------------------------------- |
| 400     | `BadRequestError` | `"File CSV wajib dilampirkan"`                           | Tidak ada `file` di form-data                           |
| 400     | `BadRequestError` | `"File kosong atau hanya berisi header"`                 | CSV ≤ 1 baris                                           |
| 400     | `BadRequestError` | `"Header wajib '<X>' tidak ditemukan"`                   | Header CSV tidak sesuai                                 |
| 400     | `BadRequestError` | `"File melebihi batas maksimum 5000 baris"`              | Rows > 5000                                             |
| 400     | `BadRequestError` | `"Import session tidak ditemukan atau sudah kadaluarsa"` | Cache Redis expired/hilang saat execute                 |
| 400     | `BadRequestError` | `"Tidak ada baris valid untuk diimport"`                 | `valid <= 0` saat execute                               |
| 400     | `ValidationError` | issues Zod                                               | Body execute tidak valid (`import_id` bukan uuid)       |
| 404     | `NotFoundError`   | `"Import job tidak ditemukan"`                           | `getStatus` job tak ada di queue                        |
| 404     | `NotFoundError`   | `"Import preview tidak ditemukan atau sudah kadaluarsa"` | `getPreview` cache hilang                               |
| 409     | `ConflictError`   | `"Import sedang diproses, coba lagi sebentar"`           | Redis lock NX gagal                                     |
| 401/403 | —                 | auth gate                                                | Tanpa Bearer / user non-ACTIVE / permission tidak cukup |

---

## 10. Activity Log

| Endpoint        | activity | description                                             |
| --------------- | -------- | ------------------------------------------------------- |
| `POST /execute` | `CREATE` | `` `Import RM enqueued #${import_id} (mode=${mode})` `` |

Worker mutations TIDAK ber-`logActivity` — tidak ada request context. Hanya enqueue yang dicatat.

---

## 11. Behavior Konflik Mode

| Kondisi                    | `mode: update`                                      | `mode: skip`                   |
| -------------------------- | --------------------------------------------------- | ------------------------------ |
| Barcode baru               | INSERT → `created++`                                | INSERT → `created++`           |
| Barcode exists (aktif)     | UPDATE fields → `updated++`                         | DO NOTHING → `skipped++`       |
| Barcode exists (deleted)   | UPDATE + `deleted_at=NULL` → `restored++` + warning | DO NOTHING → `skipped++`       |
| Supplier exists (deleted)  | Restore + warning (kedua mode)                      | Restore + warning (kedua mode) |
| Row tanpa SUPPLIER         | Upsert RM saja, skip supplier_material              | Upsert/skip RM saja            |
| Baris invalid (`errors[]`) | Dilewati worker (kedua mode)                        | Dilewati worker (kedua mode)   |

**`is_preferred`:** reset semua `is_preferred=false` untuk `raw_material_id` yang diproses → baris import yang punya supplier menjadi `is_preferred=true`. Jika row tidak punya supplier, `is_preferred` existing tidak berubah (karena reset hanya dilakukan untuk RM yang masuk `upserted`).

---

## 12. Testing

**Lokasi:** `src/test/inventory/rm/import/`

```bash
bun test src/test/inventory/rm/import
```

### `import.service.test.ts`

| Suite          | Test case                                                        |
| -------------- | ---------------------------------------------------------------- |
| `preview()`    | File kosong → 400; header tidak lengkap → 400; rows > 5000 → 400 |
| `preview()`    | Baris invalid (barcode kosong) → `errors[]`, dihitung `invalid`  |
| `preview()`    | Semua valid → cache tersimpan; `valid` = total                   |
| `getPreview()` | Cache ada → return rows; cache expired → 404                     |
| `execute()`    | Happy path → lock + enqueue; return `{jobId, state:"queued"}`    |
| `execute()`    | Cache hilang → 400; valid=0 → 400; lock dobel → 409              |
| `getStatus()`  | State mapping BullMQ → ImportJobState; job tak ada → 404         |

### `import.worker.test.ts`

Panggil `processRMImportJob` **langsung** (tanpa Worker E2E). Seed data di DB nyata (bukan mock).

| Suite                | Test case                                                                            |
| -------------------- | ------------------------------------------------------------------------------------ |
| `processRMImportJob` | getOrCreate category + unit baru → tersimpan di DB                                   |
| `processRMImportJob` | getOrCreate supplier baru → tersimpan                                                |
| `processRMImportJob` | Supplier soft-deleted → di-restore + masuk `warnings`                                |
| `processRMImportJob` | Dedupe barcode → last occurrence yang dipakai                                        |
| `processRMImportJob` | mode=update: RM existing → diupdate, `updated++`                                     |
| `processRMImportJob` | mode=skip: RM existing → dilewati, `skipped++`, tidak ada supplier_material baru     |
| `processRMImportJob` | RM soft-deleted + mode=update → restored, `restored++` + warning                     |
| `processRMImportJob` | Idempoten: import dua kali → tidak duplikat, `updated` bukan `created` kedua kalinya |
| `processRMImportJob` | `is_preferred` reset → baris import jadi preferred                                   |
| Cleanup              | `afterAll`: tutup `rmImportQueue.close()`, flush Redis test keys                     |

---

## 13. SOP Compliance

| Rule (ID)                                                        | Applies? | How the design satisfies it                                                                                                                                                       |
| ---------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema 4-pair + Iron Law (R005)                                  | ✅       | `RequestExecuteRMImportSchema`+DTO, `ParamRMImportSchema`+DTO, Response types (manual, bukan Schema karena no parse-back). Tidak ada `RequestCreate*/RequestUpdate*`.             |
| Mutation handler logActivity (R002)                              | ✅       | `executeHandler` → `logActivity(c, "CREATE", ...)`. Worker (no context) tidak ber-logActivity.                                                                                    |
| ≥2 mutations → $transaction (R003)                               | ✅       | Worker: getOrCreate masters + bulkUpsert dalam satu `$transaction(maxWait:60s, timeout:120s)`.                                                                                    |
| Single mutation try/catch (R007)                                 | N/A      | Tidak ada single `update/delete/upsert` by ID yang bisa P2025. Konflik ditangani via ON CONFLICT SQL.                                                                             |
| ApiResponse not c.json (R004)                                    | ✅       | Semua handler: `sendSuccess(c, data, status)`.                                                                                                                                    |
| Route default export (R006)                                      | ✅       | `export default importRoute` di `import.route.ts`.                                                                                                                                |
| DB-isolation — only service touches prisma (D1)                  | ✅       | `prisma` hanya di `import.service.ts` dan `rm-import.worker.ts`. Controller tidak touch prisma.                                                                                   |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | ✅       | route→controller→service; worker hanya import dari lib + config; `get-or-create.ts` di lib (business-agnostic model layer).                                                       |
| Index design (backend-database)                                  | ✅       | Tidak ada model/kolom baru. Index existing: `raw_materials.barcode @unique`, `supplier_materials @@unique([supplier_id, raw_material_id])`, `suppliers.slug @unique` sudah cukup. |
| Raw SQL safety (backend-service §B)                              | ✅       | `Prisma.sql` + `Prisma.join` untuk semua interpolasi. Tidak ada `$queryRawUnsafe`. Typed row results (`$queryRaw<Array<{ id: string; barcode: string }>>`).                       |
| HTTP status codes (backend-controller-routes)                    | ✅       | preview=201, execute=202, getPreview/getStatus=200. Error 4xx sesuai catalog.                                                                                                     |
| Type safety — no any (backend-type-safety)                       | ✅       | `$queryRaw` diberi tipe eksplisit. `tx: Prisma.TransactionClient`. Tidak ada `any`. `sanitizeNumber/sanitizeString` typed `(val: unknown)`.                                       |
| Testing — unit + integration (backend-testing)                   | ✅       | `import.service.test.ts` (unit) + `import.worker.test.ts` (integration langsung ke DB). Queue ditutup di `afterAll`.                                                              |
| Import pipeline (backend-import-pipeline)                        | ✅       | BullMQ + Redis lock `SET NX EX 60`, release di terminal state (getStatus) + di worker finally. Chunked `$transaction` dengan explicit timeout. Worker di `src/worker.ts`.         |
| Export CSV (backend-export-csv)                                  | N/A      | Endpoint export RM belum ada — out of scope. Round-trip headers (`RM_IMPORT_HEADERS`) disiapkan sebagai SSOT untuk saat export diimplementasi nanti.                              |

---

## 14. Global Constraints (untuk implementation plan)

1. Mount `importRoute` di `rm.route.ts` **sebelum** `/:slug` — urutan Hono sensitif
2. `jobId = import_id` (bukan auto-generate) — memudahkan lookup status tanpa state FE
3. `warnings[]` di-cap 100 entri — jangan OOM dari file besar
4. Worker validate job payload dengan Zod di awal — jangan trust data enqueue langsung
5. `afterAll` test: `rmImportQueue.close()` + flush Redis key test — hindari test hang
6. `getOrCreateSupplier` masuk `src/lib/get-or-create.ts` — konsisten dengan pola existing
7. CSV only — `ParseCSV` dari `lib/csv.ts`. Tidak ada `isXlsx` check.
8. `CURRENCY` invalid value (bukan IDR/USD/CNY/EUR) → baris masuk `errors[]` (invalid), tidak di-default ke IDR

---

## 15. Cross-references

- [Inventory RM README](../../inventory/rm/README.md)
- [FG Import pattern](../../inventory/fg/import/) — referensi arsitektur
- [Backend Import Pipeline skill](../../../../../.claude/skills/backend-import-pipeline/)
- [CONVENTIONS.md](../../../../CONVENTIONS.md)
- [ERROR_HANDLING.md](../../../../ERROR_HANDLING.md)
- [AUTH.md](../../../../AUTH.md)
