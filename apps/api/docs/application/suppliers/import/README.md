# Sub-module: Suppliers / Import (Non-Fragrance)

## 0. Meta

|                   |                                                                |
| ----------------- | -------------------------------------------------------------- |
| **Base path**     | `/api/app/suppliers/import`                                    |
| **Source**        | `src/modules/application/suppliers/import/`                    |
| **Tests**         | `src/test/suppliers/import/`                                   |
| **Prisma model**  | `Supplier` (`is_fragrance = false`)                            |
| **Parent module** | [`docs/application/suppliers/README.md`](../README.md)         |
| **Spec**          | `docs/superpowers/specs/2026-07-01-suppliers-import-design.md` |
| **Plan**          | `docs/superpowers/plans/2026-07-01-suppliers-import.md`        |

Async BullMQ pipeline untuk bulk-upsert supplier non-fragrance dari file CSV. Alur 4-langkah: upload → preview (validasi per baris) → execute (enqueue) → poll status. Dedup key: `slug` (immutable identifier). Worker terpisah dari HTTP process (`src/worker.ts`).

---

## 1. Scope & Features

### Dalam scope

| Feature                    | Endpoint                  |
| -------------------------- | ------------------------- |
| Upload + validasi file CSV | `POST /preview`           |
| Ambil cached preview rows  | `GET /preview/:import_id` |
| Enqueue import ke BullMQ   | `POST /execute`           |
| Poll job state + progress  | `GET /status/:import_id`  |

### Di luar scope

- Import supplier fragrance → lihat [`fragrance/import/`](../fragrance/import/README.md)
- Export CSV supplier → belum diimplementasi (`SUPPLIER_IMPORT_HEADERS` adalah SSOT bila ditambah)
- Template download → FE generate dari `SUPPLIER_IMPORT_HEADERS`
- Rollback parsial → upsert idempoten by slug; chunk yang commit tidak di-rollback
- Hard delete via import

---

## 2. Architecture & Flow

### Layer map

```
POST /preview (multipart)
  └─ authenticate (PASETO Bearer) + requireActive
  └─ requirePerm("supplier:read")
  └─ import.controller.ts → c.req.parseBody() → MIME/size check → importService.preview(buffer, actorEmail)
       └─ import.service.ts
            ├─ ParseCSV(buffer)
            ├─ Header check (NAME wajib)
            ├─ Per-row SupplierImportRowSchema.safeParse
            ├─ Within-file slug dedup
            ├─ Within-file phone dedup
            ├─ DB batch phone check (prisma.supplier.findMany)
            └─ ImportCacheService.save(PREFIX, importId, result, ownerEmail, 300)
               → 201 {import_id, total, valid, invalid, rows[]}

POST /execute (json)
  └─ requirePerm("supplier:create")
  └─ validate("json", RequestSupplierImportSchema)
  └─ importService.execute(importId, mode, actorEmail)
       ├─ redisClient.set(lockKey, "1", "EX", 1800, "NX") → 409 if taken
       ├─ ImportCacheService.get(PREFIX, importId, actorEmail) — 404 identik cache-miss jika actorEmail ≠ pemilik preview (owner-check, sejak 2026-07-08)
       ├─ enqueueSupplierImport(importId, mode, actorEmail)  [jobId = importId for idempotency]
       └─ catch(err) → redisClient.del(lockKey); throw
               → 202 {import_id, jobId, state: "queued"}

BullMQ worker (supplier-import queue, separate process):
  └─ processSupplierImportJob(job)
       ├─ progress 5%  → SupplierImportJobPayloadSchema.parse(job.data)
       ├─ progress 10% → get cache + extendTTL(1800)
       ├─ progress 20% → dedup by slug (last wins) + normalizeSlug fallback
       ├─ progress 30% → batch buildCode for rows without CODE
       ├─ progress 35% → chunk(500) loop
       │    └─ $transaction(maxWait:60_000, timeout:120_000)
       │         └─ bulkUpsertSuppliers(tx, chunk, mode, is_fragrance=false)
       └─ success → cache.remove + lock.del → return result
```

```mermaid
sequenceDiagram
    participant FE
    participant Route
    participant Service
    participant Redis
    participant BullMQ
    participant Worker
    participant DB

    FE->>Route: POST /import/preview (multipart)
    Route->>Service: preview(buffer)
    Service->>DB: findMany phones/slugs (batch)
    Service->>Redis: ImportCacheService.save (300s TTL)
    Route-->>FE: 201 {import_id, total, valid, invalid, rows[]}

    FE->>Route: POST /import/execute {import_id, mode}
    Route->>Redis: SET lock NX EX 1800
    Redis-->>Route: OK (or null → 409)
    Route->>Redis: ImportCacheService.get
    Route->>BullMQ: enqueue (jobId=import_id)
    Route-->>FE: 202 {state:"queued"}

    loop polling
        FE->>Route: GET /import/status/:import_id
        Route->>BullMQ: getJob(import_id)
        Route-->>FE: 200 {state, progress, result?}
    end

    Worker->>Redis: get cache + extendTTL
    Worker->>DB: bulkUpsertSuppliers (per chunk, $transaction)
    Worker->>Redis: del cache + del lock
    Worker-->>BullMQ: return result
```

---

## 3. DTO / Schema (SSOT)

File: `src/modules/application/suppliers/import/import.schema.ts`

### Header constants

```ts
export const SUPPLIER_IMPORT_HEADERS = {
    slug: "SLUG",
    code: "CODE",
    name: "NAME",
    country: "COUNTRY",
    phone: "PHONE",
    currency: "CURRENCY",
    source: "SOURCE",
    address: "ADDRESS",
} as const;
```

**Urutan kolom CSV:** `SLUG | CODE | NAME | COUNTRY | PHONE | CURRENCY | SOURCE | ADDRESS`

### Row schema (per-baris validasi)

```ts
export const SupplierImportRowSchema = z.object({
    [SUPPLIER_IMPORT_HEADERS.slug]: z.preprocess(
        sanitizeString,
        z.string().max(255).optional(),
    ),
    [SUPPLIER_IMPORT_HEADERS.code]: z.preprocess(
        sanitizeString,
        z.string().max(15).toUpperCase().optional(),
    ),
    [SUPPLIER_IMPORT_HEADERS.name]: z
        .string()
        .trim()
        .min(1, "Nama supplier wajib diisi")
        .max(100),
    [SUPPLIER_IMPORT_HEADERS.country]: z.preprocess(
        sanitizeString,
        z.string().max(100).optional(),
    ),
    [SUPPLIER_IMPORT_HEADERS.phone]: z.preprocess(
        sanitizeString,
        z.string().max(20).optional(),
    ),
    [SUPPLIER_IMPORT_HEADERS.currency]: z.preprocess(
        sanitizeString,
        z.enum(["IDR", "USD", "CNY", "EUR"]).optional().default("IDR"),
    ),
    [SUPPLIER_IMPORT_HEADERS.source]: z.preprocess(
        sanitizeString,
        z.enum(["LOCAL", "IMPORT"]).optional().default("LOCAL"),
    ),
    [SUPPLIER_IMPORT_HEADERS.address]: z.preprocess(
        sanitizeString,
        z.string().optional(),
    ),
});
export type SupplierImportRowDTO = z.input<typeof SupplierImportRowSchema>;
```

> `sanitizeString`: trim → `""` === `undefined`. Penting untuk SLUG kosong agar fallback ke `normalizeSlug(NAME)`.

### 4-pair schemas (R005)

```ts
// REQUEST — execute body
export const RequestSupplierImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
    mode: z.enum(["skip", "update"]).default("update"),
});
export type RequestSupplierImportDTO = z.input<
    typeof RequestSupplierImportSchema
>;

// RESPONSE — preview meta (base)
export const ResponseSupplierImportSchema = z.object({
    import_id: z.string(),
    total: z.number(),
    valid: z.number(),
    invalid: z.number(),
});
export type ResponseSupplierImportDTO = z.infer<
    typeof ResponseSupplierImportSchema
>;

// PARAM
export const ParamSupplierImportSchema = z.object({
    import_id: z.string().min(1, "Import ID wajib dilampirkan"),
});
export type ParamSupplierImportDTO = z.input<typeof ParamSupplierImportSchema>;

// QUERY — N/A: tidak ada list/search endpoint di import sub-module
// SupplierImportRowSchema, SupplierImportJobPayloadSchema = supplementary pairs
```

### Plain types

```ts
export type ImportMode = "skip" | "update";

export type SupplierImportPreviewRow = {
    slug: string | null; // provided OR derived dari normalizeSlug(name)
    code: string | null; // provided OR null (auto-generate saat execute)
    name: string;
    country: string | null;
    phone: string | null;
    currency: "IDR" | "USD" | "CNY" | "EUR";
    source: "LOCAL" | "IMPORT";
    addresses: string | null; // matches DB column name
    errors: string[];
};

export type ResponseSupplierImportPreviewDTO = ResponseSupplierImportDTO & {
    rows: SupplierImportPreviewRow[];
    createdAt: number; // Unix ms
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
    warnings: string[]; // capped 100
};

export type ResponseSupplierImportStatusDTO = {
    import_id: string;
    state:
        | "queued"
        | "active"
        | "completed"
        | "failed"
        | "delayed"
        | "waiting-children"
        | "prioritized"
        | "unknown";
    progress: number; // 0–100
    result?: SupplierImportJobResult;
    failedReason?: string;
    attemptsMade?: number;
};
```

### Field table

| Field      | Type                 | Required | Notes                                                       |
| ---------- | -------------------- | -------- | ----------------------------------------------------------- |
| `SLUG`     | `string` (max 255)   | No       | Dedup key. Kosong → `normalizeSlug(NAME)`                   |
| `CODE`     | `string` (max 15)    | No       | Auto `SUP-XXXXX-0001` jika kosong; immutable setelah insert |
| `NAME`     | `string` (max 100)   | **Yes**  | Wajib satu-satunya kolom                                    |
| `COUNTRY`  | `string` (max 100)   | No       | —                                                           |
| `PHONE`    | `string` (max 20)    | No       | @unique; INSERT-only (tidak di-update on conflict)          |
| `CURRENCY` | `IDR\|USD\|CNY\|EUR` | No       | Default `IDR`                                               |
| `SOURCE`   | `LOCAL\|IMPORT`      | No       | Default `LOCAL`                                             |
| `ADDRESS`  | `string`             | No       | Maps ke `addresses` DB column                               |

---

## 4. Routing

| #   | Method | Path                                   | Body / Param                                | Status sukses | Permission        | Errors utama                                  |
| --- | ------ | -------------------------------------- | ------------------------------------------- | ------------- | ----------------- | --------------------------------------------- |
| 1   | POST   | `/suppliers/import/preview`            | multipart `file` (.csv)                     | 201           | `supplier:read`   | 400 (mime/size/empty/header), 413 (>10k rows) |
| 2   | GET    | `/suppliers/import/preview/:import_id` | param `import_id`                           | 200           | `supplier:read`   | 404 (expired/not found)                       |
| 3   | POST   | `/suppliers/import/execute`            | `{import_id: uuid, mode: "skip"\|"update"}` | 202           | `supplier:create` | 400 (cache miss/valid=0), 409 (lock conflict) |
| 4   | GET    | `/suppliers/import/status/:import_id`  | param `import_id`                           | 200           | `supplier:read`   | 404 (job not found)                           |

**Mount:** `supplierRoute.route("/import", importRoute)` — sebelum `/:slug` dynamic routes.

**File upload:** `multipart/form-data`, key `file`. Max 10 MB. Only `.csv` (`text/csv`, `application/csv`, `text/plain`, `application/octet-stream`).

**Idempotency:** `jobId = import_id` — double-click execute tidak bikin duplikat job.

**Mode:**

- `update` (default): `ON CONFLICT (slug) DO UPDATE`. Restore dari trash (warning per baris).
- `skip`: `ON CONFLICT (slug) DO NOTHING`. Existing slug dilewati.

---

## 5. Database / Index

Tidak ada model atau migration baru. Reuse model `Supplier` (@@map `suppliers`).

**Columns used by import:**

| Column          | Role                                                                 |
| --------------- | -------------------------------------------------------------------- |
| `slug @unique`  | Conflict key (`ON CONFLICT (slug)`)                                  |
| `code @unique`  | INSERT-only; tidak di DO UPDATE                                      |
| `phone @unique` | INSERT-only; preview batch-validates before execute                  |
| `deleted_at`    | Pre-fetch soft-deleted slugs sebelum bulk upsert (restore detection) |
| `is_fragrance`  | Hardcoded `false` di worker; INSERT + DO UPDATE                      |

**Indexes leveraged:**

| Index                                 | Query                         |
| ------------------------------------- | ----------------------------- |
| `@@index([is_fragrance, deleted_at])` | Pre-fetch soft-deleted slugs  |
| `@@index([is_fragrance])`             | buildCode prefix query filter |
| `slug @unique`                        | ON CONFLICT key               |
| `code @unique`                        | Preview code conflict check   |
| `phone @unique`                       | Preview phone conflict check  |

**No migration required.**

### Bulk upsert SQL pattern (mode=update)

```sql
INSERT INTO suppliers
    (code, name, slug, addresses, country, phone, source, currency,
     is_fragrance, updated_by, created_at, updated_at)
VALUES ${Prisma.join(values)}
ON CONFLICT (slug) DO UPDATE SET
    name        = EXCLUDED.name,
    country     = EXCLUDED.country,
    addresses   = EXCLUDED.addresses,
    source      = EXCLUDED.source,
    currency    = EXCLUDED.currency,
    is_fragrance = EXCLUDED.is_fragrance,
    updated_by  = EXCLUDED.updated_by,
    updated_at  = EXCLUDED.updated_at,
    deleted_at  = NULL
    -- code  : IMMUTABLE setelah insert
    -- phone : INSERT-only (hindari P2002 race)
    -- slug  : IMMUTABLE + conflict key
RETURNING id, slug, (xmax = 0) AS is_insert
```

---

## 6. Error Catalog

| HTTP | Class                  | Message                                                                    | Trigger                                                                                                         |
| ---- | ---------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 400  | `BadRequestError`      | `"File wajib diunggah dalam form-data dengan key 'file'"`                  | Tidak ada file                                                                                                  |
| 400  | `BadRequestError`      | `"Format file tidak valid. Hanya .csv yang diterima"`                      | MIME bukan csv                                                                                                  |
| 400  | `BadRequestError`      | `"Ukuran file melebihi batas 10 MB"`                                       | File > 10 MB                                                                                                    |
| 400  | `BadRequestError`      | `"File kosong atau hanya berisi header"`                                   | File tanpa data rows                                                                                            |
| 400  | `BadRequestError`      | `"Header wajib 'NAME' tidak ditemukan"`                                    | Kolom NAME tidak ada                                                                                            |
| 400  | `BadRequestError`      | `"Data preview tidak valid atau sudah kadaluwarsa"`                        | execute: cache miss atau valid=0                                                                                |
| 400  | per baris `errors[]`   | `"Nama supplier wajib diisi"`                                              | Zod validation per row                                                                                          |
| 400  | per baris `errors[]`   | `"SLUG \"{slug}\" duplikat dalam file (baris N …)"`                        | Slug sama di ≥2 baris                                                                                           |
| 400  | per baris `errors[]`   | `"Nomor telepon \"{phone}\" duplikat dalam file"`                          | Phone sama di ≥2 baris (beda slug)                                                                              |
| 400  | per baris `errors[]`   | `"Nomor telepon \"{phone}\" sudah digunakan supplier lain (slug: {slug})"` | Phone di DB → beda slug                                                                                         |
| 404  | `NotFoundError`        | `"Sesi import tidak ditemukan atau sudah kadaluwarsa"`                     | `getPreview`/`execute`: cache TTL expired **atau** requester bukan pemilik sesi (owner-check, sejak 2026-07-08) |
| 404  | `NotFoundError`        | `"Job import tidak ditemukan"`                                             | `getStatus`: job tidak ada di queue **atau** `job.data.actorEmail` ≠ requester                                  |
| 409  | `ConflictError`        | `"Proses import sedang berjalan"`                                          | Redis NX lock gagal                                                                                             |
| 413  | `PayloadTooLargeError` | `"Maksimal data import adalah 10000 baris"`                                | Rows > 10_000                                                                                                   |

**Row-level warnings** (dalam `SupplierImportJobResult.warnings`):

- `"Supplier \"{slug}\" dipulihkan dari trash"` — mode=update, slug ada tapi deleted_at != null
- Worker warnings di-cap 100 pertama.

---

## 7. Testing

| File                                               | Type           | Command                                                     |
| -------------------------------------------------- | -------------- | ----------------------------------------------------------- |
| `src/test/suppliers/import/import.service.test.ts` | Unit — service | `bun test src/test/suppliers/import/import.service.test.ts` |

```
bun test src/test/suppliers/import/
```

**Suite: Supplier Import Service**

| Scenario                                      | Assert                                            |
| --------------------------------------------- | ------------------------------------------------- |
| preview happy path                            | `{total, valid, invalid}`, saveSpy called         |
| preview invalid row (missing NAME)            | `invalid=1`, `errors[]` terisi                    |
| preview file kosong / header only             | throws 400 `/hanya berisi header/i`               |
| preview header NAME missing                   | throws 400 `/Header wajib 'NAME'/i`               |
| preview rows > IMPORT_MAX_ROWS                | throws 413 `/Maksimal data import/i`              |
| preview slug duplikat dalam file              | baris duplikat punya error `/duplikat/i`          |
| preview phone duplikat dalam file (beda slug) | baris duplikat punya error `/telepon.*duplikat/i` |
| getPreview cache hit                          | returns cached DTO                                |
| getPreview cache miss                         | throws 404 `/tidak ditemukan/i`                   |
| execute happy path                            | `{state: "queued", jobId: importId}`              |
| execute lock conflict                         | throws 409 `/berjalan/i`                          |
| execute cache miss                            | throws 400 `/tidak valid/i`, `del` called         |
| getStatus job found                           | `{state, progress}`                               |
| getStatus job missing                         | throws 404 `/tidak ditemukan/i`                   |

---

## 8. Add-Feature Checklist

- [ ] Update `SUPPLIER_IMPORT_HEADERS` jika ada kolom baru
- [ ] Update `SupplierImportRowSchema` + field table di doc ini
- [ ] Update FE mirror schema + `frontend-integration.md`
- [ ] Tambah case di unit test
- [ ] `rtk tsc --noEmit` → 0 error
- [ ] `bun test src/test/suppliers/import/` → all pass

---

## 9. Cross-references

- **Global conventions:** [`docs/CONVENTIONS.md`](../../../CONVENTIONS.md)
- **Error handling:** [`docs/ERROR_HANDLING.md`](../../../ERROR_HANDLING.md)
- **Auth:** [`docs/AUTH.md`](../../../AUTH.md)
- **Parent module:** [`docs/application/suppliers/README.md`](../README.md)
- **Fragrance import:** [`docs/application/suppliers/fragrance/import/README.md`](../fragrance/import/README.md)
- **FE contract:** [`frontend-integration.md`](./frontend-integration.md)
- **Reference impl (RM):** `src/modules/application/inventory/rm/import/`
