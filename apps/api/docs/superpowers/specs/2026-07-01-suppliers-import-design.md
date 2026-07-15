# Suppliers Import Feature — Design Spec

**Date:** 2026-07-01
**Branch:** `feature/suppliers-import`
**Status:** Design approved, pending implementation plan

---

## 1. Scope & Tujuan

Import massal Supplier dan Fragrance Supplier dari file **CSV/XLSX**. Alur **3 langkah async**: upload → preview (validasi per baris) → execute (enqueue BullMQ) → poll status.

**Dua endpoint terpisah:**

- `/api/app/suppliers/import` — non-fragrance (`is_fragrance: false`)
- `/api/app/suppliers/fragrance/import` — fragrance (`is_fragrance: true`)

### Out of scope

- Penulisan DB sinkron — semua via worker async
- Rollback parsial — chunk yang sudah commit tidak di-rollback (upsert idempoten by slug)
- Template download — FE generate dari `SUPPLIER_IMPORT_HEADERS`
- Export CSV — `SUPPLIER_IMPORT_HEADERS` adalah SSOT bila export ditambah kemudian

---

## 2. Arsitektur & Flow

### Pipeline

```
POST /import/preview → parse CSV/XLSX + Zod → Redis cache (300s) → 201 {import_id}
GET  /import/preview/:id → fetch cached rows → 200
POST /import/execute → Redis lock (NX 1800s) → BullMQ enqueue → 202
GET  /import/status/:id → job state + progress → 200
```

### Layer map

```
supplierRoute.route("/import", importRoute)        [sebelum /:slug]
fragranceRoute.route("/import", fragImportRoute)   [sebelum /:slug]
        ↓
import.route.ts
    POST /preview · GET /preview/:id · POST /execute · GET /status/:id
        ↓
import.controller.ts
    GetUploadedFile(c) → ParseCSV/ParseXLSX → importService.*
    preview→201 · execute→202 · getPreview/status→200
        ↓
import.service.ts
    preview: Zod per baris → batch validasi → ImportCacheService.save (300s)
    execute: acquireLock(NX, 1800s) → cache valid>0 → enqueueSupplierImport
    getPreview: ImportCacheService.get
    getStatus: supplierImportQueue.getJob → state/progress
        ↓
BullMQ queue ◄── Redis ──► ImportCacheService
        ↓ worker (src/worker.ts, proses terpisah)
queue/supplier-import.worker.ts → processSupplierImportJob
    cache → dedupe slug → batch buildCode → chunk(500) $transaction
    bulkUpsertSuppliers → created/updated/skipped/restored + warnings
    release cache + lock → return result
```

### File structure

```
suppliers/
├── supplier.{schema,service,controller,route}.ts   ← existing
├── import/                                          ← NEW non-fragrance
│   ├── import.schema.ts
│   ├── import.service.ts
│   ├── import.controller.ts
│   ├── import.route.ts
│   ├── queue/
│   │   ├── supplier-import.queue.ts
│   │   └── supplier-import.worker.ts
│   └── bulk/
│       └── bulk.upsert.ts
└── fragrance/
    ├── fragrance.{schema,service,controller,route}.ts  ← existing
    └── import/                                          ← NEW fragrance
        ├── import.schema.ts
        ├── import.service.ts
        ├── import.controller.ts
        ├── import.route.ts
        ├── queue/
        │   ├── supplier-fragrance-import.queue.ts
        │   └── supplier-fragrance-import.worker.ts
        └── bulk/
            └── bulk.upsert.ts
```

### Infra changes

**`src/config/queue.ts`** — tambah dua entries:

```ts
SUPPLIER_IMPORT:           `${prefix}supplier-import`,
SUPPLIER_FRAGRANCE_IMPORT: `${prefix}supplier-fragrance-import`,
```

**`src/worker.ts`** — tambah dua worker registrations:

```ts
import { createSupplierImportWorker } from "./modules/application/suppliers/import/queue/supplier-import.worker.js";
import { createSupplierFragranceImportWorker } from "./modules/application/suppliers/fragrance/import/queue/supplier-fragrance-import.worker.js";

const supplierImportWorker = createSupplierImportWorker();
supplierImportWorker.on("error", (err) =>
    logger.error(`Worker error on queue '${QUEUES.SUPPLIER_IMPORT}'`, {
        error: err.message,
    }),
);
workers.push(supplierImportWorker);
logger.info(`Registered worker for queue: ${QUEUES.SUPPLIER_IMPORT}`);

const supplierFragranceImportWorker = createSupplierFragranceImportWorker();
supplierFragranceImportWorker.on("error", (err) =>
    logger.error(
        `Worker error on queue '${QUEUES.SUPPLIER_FRAGRANCE_IMPORT}'`,
        { error: err.message },
    ),
);
workers.push(supplierFragranceImportWorker);
logger.info(`Registered worker for queue: ${QUEUES.SUPPLIER_FRAGRANCE_IMPORT}`);
```

---

## 3. CSV Headers + Row Schema

### Header constants (SSOT — reuse bila ada export Supplier di masa depan)

```ts
export const SUPPLIER_IMPORT_HEADERS = {
    slug: "SLUG",
    code: "CODE",
    name: "NAME",
    country: "COUNTRY",
    phone: "PHONE",
    currency: "CURRENCY",
    source: "SOURCE",
    addresses: "ADDRESS",
} as const;
```

**Urutan kolom di file:** `SLUG | CODE | NAME | COUNTRY | PHONE | CURRENCY | SOURCE | ADDRESS`

**Required:** `NAME` saja. Semua kolom lain opsional.

**Dedup key logic:**

- `SLUG` ada di file → pakai langsung (round-trip export compatible)
- `SLUG` kosong / tidak ada → `normalizeSlug(NAME)` → derive otomatis

**Default values:**

- `SOURCE` kosong → `"LOCAL"`
- `CURRENCY` kosong → `"IDR"`

### Row schema

```ts
// sanitizeString: trim → "" === undefined; non-string → as-is
// sanitizeNumber: "" / null / undefined → 0; strip "%,\s"; NaN → 0

export const SupplierImportRowSchema = z.object({
    [H.slug]: z.preprocess(sanitizeString, z.string().max(255).optional()), // "" → undefined via sanitizeString
    [H.code]: z.preprocess(
        sanitizeString,
        z
            .string()
            .max(15)
            .regex(/^[A-Za-z0-9-]+$/, "Code hanya huruf, angka, tanda hubung")
            .optional(),
    ),
    [H.name]: z.string().trim().min(1, "Nama wajib diisi").max(100),
    [H.country]: z.preprocess(sanitizeString, z.string().max(100).optional()),
    [H.phone]: z.preprocess(sanitizeString, z.string().max(20).optional()),
    [H.currency]: z.preprocess(
        sanitizeString,
        z.enum(["IDR", "USD", "CNY", "EUR"]).default("IDR").optional(),
    ),
    [H.source]: z.preprocess(
        sanitizeString,
        z.enum(["LOCAL", "IMPORT"]).default("LOCAL").optional(),
    ),
    [H.addresses]: z.preprocess(sanitizeString, z.string().optional()),
});
export type SupplierImportRowDTO = z.input<typeof SupplierImportRowSchema>;
```

> **Penting:** `sanitizeString` harus konversi `""` → `undefined` agar SLUG kosong di file tetap trigger fallback `normalizeSlug(NAME)`.

### 4-pair schema exports (R005)

```ts
// REQUEST — execute body
export const RequestSupplierImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
    mode: z.enum(["skip", "update"]).default("update"),
});
export type RequestSupplierImportDTO = z.input<
    typeof RequestSupplierImportSchema
>;

// RESPONSE — preview meta (base shape)
export const ResponseSupplierImportSchema = z.object({
    import_id: z.string(),
    total: z.number(),
    valid: z.number(),
    invalid: z.number(),
});
export type ResponseSupplierImportDTO = z.infer<
    typeof ResponseSupplierImportSchema
>;

// PARAM — route params untuk GET endpoints
export const ParamSupplierImportSchema = z.object({
    import_id: z.string().min(1, "Import ID wajib dilampirkan"),
});
export type ParamSupplierImportDTO = z.input<typeof ParamSupplierImportSchema>;

// QUERY — N/A: tidak ada list/search endpoint di import sub-module

// JOB PAYLOAD — BullMQ job
export const SupplierImportJobPayloadSchema = z.object({
    import_id: z.string().guid(),
    mode: z.enum(["skip", "update"]),
});
export type SupplierImportJobPayloadDTO = z.infer<
    typeof SupplierImportJobPayloadSchema
>;
```

### Plain types (response shapes yang terlalu beragam untuk satu Zod schema)

```ts
export type ImportMode = "skip" | "update";
export type ImportJobState =
    | "queued"
    | "active"
    | "completed"
    | "failed"
    | "delayed"
    | "waiting-children"
    | "prioritized"
    | "unknown";

export type SupplierImportPreviewRow = {
    slug: string; // provided OR derived — user lihat dedup key
    code: string | null; // provided OR null (auto-generate saat execute)
    name: string;
    country: string | null;
    phone: string | null;
    currency: "IDR" | "USD" | "CNY" | "EUR";
    source: "LOCAL" | "IMPORT";
    addresses: string | null;
    errors: string[];
};

export type ResponseSupplierImportPreviewDTO = ResponseSupplierImportDTO & {
    rows: SupplierImportPreviewRow[];
    createdAt: number;
};

export type ResponseEnqueueSupplierImportDTO = {
    import_id: string;
    jobId: string;
    state: "queued";
};

export type SupplierImportJobResult = {
    import_id: string;
    total: number;
    created: number;
    updated: number;
    skipped: number;
    restored: number;
    warnings: string[]; // capped 100 pertama
};

export type ResponseSupplierImportStatusDTO = {
    import_id: string;
    state: ImportJobState;
    progress: number;
    result?: SupplierImportJobResult;
    failedReason?: string;
    attemptsMade?: number;
};
```

---

## 4. Conflict / Dedup Strategy

### Dedup key: `slug`

| Kondisi                 | Slug yang dipakai     |
| ----------------------- | --------------------- |
| SLUG ada di file        | Dipakai langsung      |
| SLUG kosong / tidak ada | `normalizeSlug(NAME)` |

### ON CONFLICT behavior

| mode     | SQL                                | Kolom yang di-update                                                                        |
| -------- | ---------------------------------- | ------------------------------------------------------------------------------------------- |
| `update` | `ON CONFLICT (slug) DO UPDATE SET` | `name, country, source, currency, addresses, updated_by, updated_at=NOW(), deleted_at=NULL` |
| `skip`   | `ON CONFLICT (slug) DO NOTHING`    | —                                                                                           |

**Tidak pernah di-update via import (immutable):**

- `slug` — write-once, juga merupakan conflict key
- `code` — immutable setelah insert (analog slug)
- `phone` — INSERT-only; tidak di-DO UPDATE untuk menghindari P2002 race condition

**Restore-from-trash** (mode=update): slug match supplier ber-`deleted_at != null` → `deleted_at=NULL` → `restored++` + warning. Sama dengan pola RM/FG.

---

## 5. Preview Validation (urutan eksekusi)

```
1.  ParseCSV / ParseXLSX dari buffer
2.  Header check — kolom "NAME" wajib ada
3.  Row count: > IMPORT_MAX_ROWS (10_000) → 413
4.  Per-row Zod parse → kumpulkan errors[] per baris
5.  Derive slug: row.SLUG ?? normalizeSlug(row.NAME)
6.  Within-file slug dedupe: slug sudah ada di baris sebelumnya → errors.push("SLUG duplikat dalam file (sama dengan baris N)")
7.  Within-file phone dedupe: phone sudah ada di baris sebelumnya → errors.push("Phone duplikat dalam file (sama dengan baris N)")
8.  Batch DB slug check: SELECT slug, deleted_at FROM suppliers WHERE slug IN (...) — untuk display (new/update/restore)
9.  Batch DB phone check (cross-ref aware):
        phoneToSlugMap: phone → existing slug di DB
        for row: if phoneToSlugMap.get(row.phone) !== row.slug → invalid
        (ownerSlug === row.slug = same supplier, mode=update → tidak conflict)
10. Batch DB code check (new rows only):
        Identifikasi new rows: slug NOT IN (existing slugs dari step 8)
        WHERE code IN (provided codes dari new rows) → invalid
11. Cache: ImportCacheService.save(PREFIX, importId, result, 300)
```

**Batch phone check detail:**

```ts
// Collect unique phones dari file
const phonesInFile = [
    ...new Set(previewRows.filter((r) => r.phone).map((r) => r.phone!)),
];
const existing = await prisma.supplier.findMany({
    where: { phone: { in: phonesInFile } },
    select: { phone: true, slug: true },
});
const phoneToSlugMap = new Map(existing.map((s) => [s.phone!, s.slug]));

for (const row of previewRows) {
    if (!row.phone) continue;
    const ownerSlug = phoneToSlugMap.get(row.phone);
    if (ownerSlug && ownerSlug !== row.slug) {
        row.errors.push(`Phone "${row.phone}" sudah digunakan supplier lain`);
    }
}
```

---

## 6. Worker Logic

### Execute service — lock pattern

```ts
const lockKey = `${PREFIX}:lock:${importId}`;
const locked = await redisClient.set(lockKey, "1", "EX", 1800, "NX");
if (!locked) throw new ConflictError("Proses import sedang berjalan");

try {
    const cache = await ImportCacheService.get(PREFIX, importId);
    if (!cache || cache.valid <= 0)
        throw new BadRequestError(
            "Data preview tidak valid atau sudah kadaluwarsa",
        );
    await enqueueSupplierImport(importId, mode);
    return { import_id: importId, jobId: importId, state: "queued" };
} catch (err) {
    await redisClient.del(lockKey); // release pada enqueue error only
    throw err;
}
// Lock stays active — worker release saat job selesai
// Gagal → TTL 1800s expire (intentional cooldown)
```

### Queue file — `supplier-import.queue.ts`

```ts
export const supplierImportQueue = new Queue<SupplierImportJobPayloadDTO>(
    QUEUES.SUPPLIER_IMPORT,
    { connection: bullConnection },
);

export const enqueueSupplierImport = async (
    importId: string,
    mode: ImportMode,
): Promise<void> => {
    await supplierImportQueue.add(
        "supplier-import",
        { import_id: importId, mode },
        {
            jobId: importId, // idempotency — double execute tidak bikin duplikat
            attempts: 3,
            backoff: { type: "exponential", delay: 5000 },
            removeOnComplete: { age: 3600, count: 100 },
            removeOnFail: false,
        },
    );
};
```

### Worker config

```ts
export const createSupplierImportWorker = () => {
    const worker = new Worker<
        SupplierImportJobPayloadDTO,
        SupplierImportJobResult
    >(QUEUES.SUPPLIER_IMPORT, async (job) => processSupplierImportJob(job), {
        connection: bullConnection,
        concurrency: 1,
        lockDuration: 60_000,
    });
    worker.on("error", (err) =>
        logger.error(`Worker error on queue '${QUEUES.SUPPLIER_IMPORT}'`, {
            error: err.message,
        }),
    );
    return worker;
};
```

### `processSupplierImportJob` — alur lengkap

```
progress 5%  → SupplierImportJobPayloadSchema.parse(job.data)  [re-validate, S2]
progress 10% → get cache, extendTTL 1800s
               if !cache || valid=0 → throw Error
progress 20% → filter valid rows (errors.length === 0)
               dedupe by slug (last occurrence wins via Map)
progress 30% → batch buildCode untuk newRows tanpa CODE:
               - identifikasi new rows (slug NOT IN DB result dari preview)
               - group by prefix (5 char dari name)
               - 1 query per unique prefix → find max seq
               - assign codes: SUP-{PREFIX}-{SEQ padStart(4,"0")}
               - SELESAI sebelum chunk loop dimulai (hindari race C2)
progress 35% → setup counters: {created, updated, skipped, restored, warnings[]}

chunk loop (500 rows) → per-chunk $transaction(maxWait:60_000, timeout:120_000):
    → bulkUpsertSuppliers(tx, chunk, mode, is_fragrance)
    → return { upserted[], skipped, restored, chunkWarnings[] }
    → counters += chunk result
    → job.updateProgress(35 + floor((i+1)/chunks.length * 55))

success:
    → ImportCacheService.remove(PREFIX, import_id)
    → redisClient.del(`${PREFIX}:lock:${import_id}`)   [lock release SUCCESS only]
    → return { import_id, total, created, updated, skipped, restored, warnings.slice(0,100) }
```

> Lock tidak di-release pada failure — expires via TTL 1800s (intentional).

### `bulk.upsert.ts` — teknik kritis

```ts
export type BulkSupplierRow = {
    slug: string;
    code: string; // selalu terisi setelah batch buildCode
    name: string;
    country: string | null;
    source: "LOCAL" | "IMPORT";
    currency: "IDR" | "USD" | "CNY" | "EUR";
    addresses: string | null;
    phone: string | null; // INSERT-only; tidak di DO UPDATE
    is_fragrance: boolean;
    updated_by: string; // "SYSTEM_IMPORT" — tidak ada request context di worker
};

export type BulkUpsertSupplierResult = {
    upserted: Array<{ id: number; slug: string; op: "insert" | "update" }>;
    skipped: number;
    restored: number;
    chunkWarnings: string[];
};
```

**mode=update:**

```ts
// Pre-fetch soft-deleted slugs untuk detect restored
const softDeleted = await db.$queryRaw<Array<{ slug: string }>>`
    SELECT slug FROM suppliers
    WHERE slug IN (${Prisma.join(slugs)}) AND deleted_at IS NOT NULL
`;
const softDeletedSet = new Set(softDeleted.map((r) => r.slug));

// Bulk upsert dengan xmax trick untuk detect insert vs update
const rawResult = await db.$queryRaw<
    Array<{ id: number; slug: string; is_insert: boolean }>
>`
    INSERT INTO suppliers
        (code, name, slug, country, source, currency, addresses, phone,
         is_fragrance, updated_by, created_at, updated_at)
    VALUES ${Prisma.join(values)}
    ON CONFLICT (slug) DO UPDATE SET
        name       = EXCLUDED.name,
        country    = EXCLUDED.country,
        source     = EXCLUDED.source,
        currency   = EXCLUDED.currency,
        addresses  = EXCLUDED.addresses,
        updated_by = EXCLUDED.updated_by,
        updated_at = NOW(),
        deleted_at = NULL
        -- code  : TIDAK di-update (immutable setelah insert)
        -- phone : TIDAK di-update (INSERT-only, avoid P2002 race)
        -- slug  : TIDAK di-update (immutable + conflict key)
    RETURNING id, slug, (xmax = 0) AS is_insert
`;

// Boolean coerce wajib — Prisma driver bisa return boolean | string (T1)
const upserted = rawResult.map((row) => ({
    id: row.id,
    slug: row.slug,
    op: Boolean(row.is_insert) ? ("insert" as const) : ("update" as const),
}));
```

**mode=skip:**

```ts
const rawResult = await db.$queryRaw<Array<{ id: number; slug: string }>>`
    INSERT INTO suppliers (...) VALUES ${Prisma.join(values)}
    ON CONFLICT (slug) DO NOTHING
    RETURNING id, slug
`;
// inserted = new, tidak di-RETURNING = existing → skipped
```

---

## 7. Controller & Routes

### Controller (`import.controller.ts`)

```ts
// POST /preview → 201 (Redis write bukan DB mutation → tidak logActivity)
export const previewHandler = async (c: Context) => {
    const file = await GetUploadedFile(c);
    const data = await importService.preview(file.buffer);
    return sendSuccess(c, data, 201);
};

// GET /preview/:import_id → 200
export const getPreviewHandler = async (c: Context) => {
    const { import_id } = getValidated<ParamSupplierImportDTO>(c, "param");
    const data = await importService.getPreview(import_id);
    return sendSuccess(c, data, 200);
};

// POST /execute → 202 + logActivity (enqueue = meaningful action)
export const executeHandler = async (c: Context) => {
    const body = getValidated<RequestSupplierImportDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await importService.execute(body.import_id, body.mode);
    await logActivity(
        c,
        "CREATE",
        `Import supplier enqueued #${body.import_id} (mode=${body.mode})`,
    );
    return sendSuccess(c, data, 202);
};

// GET /status/:import_id → 200
export const statusHandler = async (c: Context) => {
    const { import_id } = getValidated<ParamSupplierImportDTO>(c, "param");
    const data = await importService.getStatus(import_id);
    return sendSuccess(c, data, 200);
};
```

### Route (`import.route.ts`) — R006

```ts
const importRoute = new Hono<{ Variables: { user: RequestUser } }>();

importRoute.post(
    "/preview",
    requirePerm("supplier:create"),
    // No validate("json") — multipart file, parsed via GetUploadedFile di controller
    previewHandler,
);
importRoute.get(
    "/preview/:import_id",
    requirePerm("supplier:create"),
    validate("param", ParamSupplierImportSchema),
    getPreviewHandler,
);
importRoute.post(
    "/execute",
    requirePerm("supplier:create"),
    requirePerm("supplier:update"), // S1: execute bisa mutasi existing suppliers
    validate("json", RequestSupplierImportSchema),
    executeHandler,
);
importRoute.get(
    "/status/:import_id",
    requirePerm("supplier:create"),
    validate("param", ParamSupplierImportSchema),
    statusHandler,
);

export default importRoute;
```

**Mount (wajib sebelum `/:slug`):**

```ts
// supplier.route.ts
supplierRoute.route("/import", importRoute);

// fragrance/fragrance.route.ts
fragranceRoute.route("/import", fragImportRoute);
```

### Endpoint table

| #   | Method | Path                                   | Body/Param          | Status | Perm                                  |
| --- | ------ | -------------------------------------- | ------------------- | ------ | ------------------------------------- |
| 1   | POST   | `/suppliers/import/preview`            | multipart `file`    | 201    | `supplier:create`                     |
| 2   | GET    | `/suppliers/import/preview/:import_id` | param               | 200    | `supplier:create`                     |
| 3   | POST   | `/suppliers/import/execute`            | `{import_id, mode}` | 202    | `supplier:create` + `supplier:update` |
| 4   | GET    | `/suppliers/import/status/:import_id`  | param               | 200    | `supplier:create`                     |
| 5–8 | same   | `/suppliers/fragrance/import/...`      | same                | same   | same                                  |

---

## 8. Error Catalog

| HTTP    | Class                  | Message                                                      | Trigger                                                   |
| ------- | ---------------------- | ------------------------------------------------------------ | --------------------------------------------------------- |
| 400     | `ValidationError`      | `"Validation failed"` + issues                               | execute body invalid (import_id bukan uuid, mode invalid) |
| 400     | `BadRequestError`      | `"File kosong atau hanya berisi header"`                     | file tanpa data rows                                      |
| 400     | `BadRequestError`      | `"Header wajib 'NAME' tidak ditemukan"`                      | kolom NAME tidak ada di file                              |
| 400     | `BadRequestError`      | `"Data preview tidak valid atau sudah kadaluwarsa"`          | execute: cache tidak ada atau valid=0                     |
| 404     | `NotFoundError`        | `"Sesi import tidak ditemukan atau sudah kadaluwarsa"`       | getPreview: cache expired                                 |
| 404     | `NotFoundError`        | `"Job import tidak ditemukan"`                               | getStatus: job tidak ada di queue                         |
| 409     | `ConflictError`        | `"Proses import sedang berjalan"`                            | execute: Redis lock NX gagal                              |
| 413     | `PayloadTooLargeError` | `` `Maksimal data import adalah ${IMPORT_MAX_ROWS} baris` `` | rows > 10_000                                             |
| 400/413 | `GetUploadedFile`      | mime / ukuran                                                | bukan CSV/XLSX / file > 10MB                              |

---

## 9. Activity Log

| Operasi           | `activity` | `description`                                                 |
| ----------------- | ---------- | ------------------------------------------------------------- |
| execute (enqueue) | `CREATE`   | `` `Import supplier enqueued #${import_id} (mode=${mode})` `` |

Mutasi nyata terjadi di worker (tanpa request context) → tidak logActivity per baris. Hanya enqueue dicatat.

---

## 10. Testing

### File locations

```
api/src/test/suppliers/
├── import.service.test.ts
├── import.worker.test.ts
└── import.routes.test.ts
api/src/test/suppliers/fragrance/
├── import.service.test.ts
├── import.worker.test.ts
└── import.routes.test.ts
```

### Cakupan minimum — `import.service.test.ts`

| Scenario                                   | Assert                                                |
| ------------------------------------------ | ----------------------------------------------------- |
| preview: file valid                        | `{import_id, total, valid, invalid}`, cache tersimpan |
| preview: file kosong                       | throws 400                                            |
| preview: header NAME tidak ada             | throws 400                                            |
| preview: baris invalid Zod                 | row.errors[] terisi, invalid++                        |
| preview: phone conflict DB (supplier lain) | row.errors[] → invalid                                |
| preview: phone duplikat dalam file         | baris kedua → invalid                                 |
| preview: slug duplikat dalam file          | baris kedua → invalid                                 |
| preview: CODE conflict DB (new row)        | row.errors[] → invalid                                |
| preview: rows > 10_000                     | throws 413                                            |
| getPreview: cache hit                      | returns rows + createdAt                              |
| getPreview: cache miss                     | throws 404                                            |
| execute: happy path                        | lock acquired, enqueued, 202 payload                  |
| execute: lock conflict                     | throws 409                                            |
| execute: cache miss                        | throws 400, lock released                             |
| execute: valid=0                           | throws 400, lock released                             |
| execute: lock released on enqueue error    | verify `redisClient.del` dipanggil dalam catch        |
| getStatus: job found                       | `{state, progress}`                                   |
| getStatus: job tidak ada                   | throws 404                                            |

### Cakupan minimum — `import.worker.test.ts`

`processSupplierImportJob` dipanggil langsung (tanpa worker E2E):

| Scenario                          | Assert                                         |
| --------------------------------- | ---------------------------------------------- |
| mode=update: slug baru            | created++                                      |
| mode=update: slug existing active | updated++, is_insert=false                     |
| mode=update: slug trashed         | restored++, warnings[] terisi, deleted_at=NULL |
| mode=skip: slug existing          | skipped++                                      |
| mode=skip: slug trashed           | skipped++                                      |
| batch code generation             | rows tanpa CODE dapat `SUP-XXXXX-NNNN`         |
| dedupe slug dalam file            | last occurrence wins                           |
| idempoten: import dua kali        | tidak duplikat                                 |
| cache tidak ada                   | throws Error                                   |
| lock released setelah success     | verify `redisClient.del` dipanggil             |
| warnings capped 100               | `warnings.length <= 100`                       |
| is_fragrance benar                | non-fragrance worker: `is_fragrance=false`     |

### Cakupan minimum — `import.routes.test.ts`

| Scenario                    | Status |
| --------------------------- | ------ |
| POST /preview valid file    | 201    |
| POST /preview tanpa token   | 401    |
| POST /preview tanpa perm    | 403    |
| GET /preview/:id hit        | 200    |
| GET /preview/:id expired    | 404    |
| POST /execute happy         | 202    |
| POST /execute lock conflict | 409    |
| GET /status/:id found       | 200    |
| GET /status/:id not found   | 404    |

### Race condition test (wajib)

```ts
// 2 parallel execute → 1 success (202) + 1 lock conflict (409)
const [r1, r2] = await Promise.allSettled([
    execute(importId, "update"),
    execute(importId, "update"),
]);
// Satu rejected dengan ConflictError
```

### Cleanup (wajib agar test tidak hang)

```ts
afterAll(async () => {
    await supplierImportQueue.close();
    flushRedis();
});
```

```bash
bun test src/test/suppliers/import
bun test src/test/suppliers/fragrance/import
```

---

## 11. Security, Type Safety & Code Review Gate

### Security findings (backend-security-review)

**S1 — execute requires dua perm:**
Execute (mode=update) mutasi existing suppliers → `supplier:update` wajib di samping `supplier:create`. Sudah diterapkan di route.

**S2 — Worker re-validate job payload:**
`SupplierImportJobPayloadSchema.parse(job.data)` di baris pertama `processSupplierImportJob`. Sudah diterapkan.

### Type safety findings (backend-type-safety)

**T1 — `(xmax = 0) AS is_insert` coerce:**
`Boolean(row.is_insert)` wajib — Prisma driver bisa return `boolean | string`. Sudah diterapkan di `bulk.upsert.ts`.

**T2 — `tx: Prisma.TransactionClient`:**
Semua fungsi di `bulk.upsert.ts` yang terima transaction client harus typed `Prisma.TransactionClient`, bukan `any`.

### Code review findings (backend-code-review)

**C1 — sanitizeString("") → undefined:**
Kolom SLUG kosong di file harus trigger fallback `normalizeSlug(NAME)`. `sanitizeString` wajib convert `""` → `undefined`.

**C2 — buildCode batch sebelum chunk loop:**
Auto-generate code harus selesai sebelum chunk loop dimulai, di luar `$transaction`. Hindari race condition antara worker fragrance + non-fragrance yang assign prefix sama.

---

## 12. Database / Index

Tidak ada model atau migration baru. Reuse model `Supplier` yang sudah ada.

**Index yang dimanfaatkan:**

- `slug @unique` — conflict key untuk ON CONFLICT
- `code @unique` — uniqueness check di preview
- `phone @unique` — uniqueness check di preview
- `@@index([is_fragrance])` — batch slug query dalam worker bisa tambah filter `is_fragrance`
- `@@index([is_fragrance, deleted_at])` — pre-fetch soft-deleted slugs

**No migration required.**

---

## 13. SOP Compliance

| Rule (ID)                                                        | Applies?                 | How design satisfies it                                                                                                                                                                                                                         |
| ---------------------------------------------------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema 4-pair + Iron Law (R005)                                  | Yes                      | `Request/Response/ParamSupplierImportSchema` + DTO; `Query` N/A (tidak ada list endpoint — terdokumentasi). `SupplierImportRowSchema+DTO`, `SupplierImportJobPayloadSchema+DTO` supplementary, tiap Schema ada DTO. Tidak ada derived variants. |
| Mutation handler logActivity (R002)                              | Yes                      | Hanya `executeHandler` log `"CREATE"`. `previewHandler` = Redis cache write, bukan DB mutation. Worker = no request context, tidak log per baris.                                                                                               |
| ≥2 mutations → $transaction (R003)                               | Yes                      | Per-chunk `$transaction(maxWait:60_000, timeout:120_000)` di `bulkUpsertSuppliers`.                                                                                                                                                             |
| Single mutation try/catch (R007)                                 | N/A                      | Tidak ada single ORM update/delete/upsert di luar $transaction.                                                                                                                                                                                 |
| ApiResponse not c.json (R004)                                    | Yes                      | Semua handler pakai `sendSuccess(c, data, status)`.                                                                                                                                                                                             |
| Route default export (R006)                                      | Yes                      | `export default importRoute` di kedua `import.route.ts`.                                                                                                                                                                                        |
| DB-isolation — only service touches prisma (D1)                  | Yes (accepted deviation) | `bulk.upsert.ts` import prisma — accepted per `backend-import-pipeline` SOP. HTTP layer tidak pernah import prisma.                                                                                                                             |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes                      | route→controller→service→schema. Fragrance import module terpisah (no S1 violation). Tidak ada cycles. File naming ikut konvensi.                                                                                                               |
| Index design (backend-database)                                  | N/A                      | Tidak ada model baru. Existing indexes cover semua query patterns.                                                                                                                                                                              |
| Raw SQL safety (backend-service §B)                              | Yes                      | `Prisma.sql` tagged templates. `Prisma.join()` untuk array params. Explicit row types (`Array<{id, slug, is_insert}>`). Semua raw SQL di dalam `$transaction`.                                                                                  |
| HTTP status codes (backend-controller-routes)                    | Yes                      | 201 preview, 202 execute, 200 getPreview/status, 409 lock, 413 baris, 400 validasi/cache.                                                                                                                                                       |
| Type safety — no any (backend-type-safety)                       | Yes                      | `SupplierImportJobPayloadSchema.parse(job.data)` di worker. Explicit types pada `$queryRaw`. `Boolean(row.is_insert)` untuk xmax. `tx: Prisma.TransactionClient`. Tidak ada `any`.                                                              |
| Testing — unit + integration (backend-testing)                   | Yes                      | Unit: `processSupplierImportJob` dipanggil langsung. Integration: routes via `app.request`. Race condition test: 2 parallel execute.                                                                                                            |
| Import pipeline (backend-import-pipeline)                        | Yes                      | BullMQ + Redis lock NX EX:1800. `jobId=importId`. `concurrency:1`, `lockDuration:60_000`. `attempts:3`, backoff exponential 5s. Per-chunk `$transaction`. Worker di `src/worker.ts`. `SUPPLIER_IMPORT_HEADERS` = SSOT untuk round-trip export.  |
| Export CSV (backend-export-csv)                                  | N/A                      | Tidak ada export dalam module ini. `SUPPLIER_IMPORT_HEADERS` adalah SSOT bila export ditambah di masa depan.                                                                                                                                    |

---

## 14. Referensi silang

- **Base code:** `api/src/modules/application/suppliers/`
- **Reference implementation (RM):** `api/src/modules/application/inventory/rm/import/`
- **Reference implementation (FG):** `api/src/modules/application/inventory/fg/import/`
- **SOP conventions:** `api/docs/conventions/sop-design-rules.md`
- **Existing supplier spec:** `docs/superpowers/specs/2026-06-27-suppliers-design.md`
- **Skills:** `backend-import-pipeline`, `backend-dev-flow`, `backend-schema-dto`, `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `backend-security-review`
