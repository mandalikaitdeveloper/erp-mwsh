# Spec: Inventory / FG / Import Pipeline

**Date:** 2026-06-26
**Branch:** `feature/inventory-fg-import`
**Module path:** `api/src/modules/application/inventory/fg/import/`
**Base path:** `/api/app/inventory/fg/import`

---

## 1. Tujuan & Scope

Import massal Finished Goods dari file **CSV/XLSX** via async pipeline (BullMQ + Redis). Alur 3-langkah: upload→preview (validasi per-baris + UID cross-check), tinjau, lalu execute (enqueue) + poll status.

### Dalam scope

| Fitur              | Endpoint                                                                           |
| ------------------ | ---------------------------------------------------------------------------------- |
| Upload + preview   | `POST /import/preview`                                                             |
| Ambil preview rows | `GET /import/preview/:import_id`                                                   |
| Execute (enqueue)  | `POST /import/execute`                                                             |
| Poll status        | `GET /import/status/:import_id`                                                    |
| Extend sheet sync  | `sheet.utils.ts` + `sheet.service.ts` tambah kolom J (`Z VALUE`) + K (`LEAD TIME`) |

### Di luar scope

- Sheet sync trigger setelah import (Option B dipilih — import tidak enqueue sheet sync)
- Preview-time impact tagging (NEW/WILL_UPDATE/WILL_RESTORE) — klasifikasi di worker
- Rollback parsial — chunk yang commit tidak di-rollback; upsert idempoten by code
- Template download — FE generate dari `FG_IMPORT_HEADERS`
- Export CSV FG — feature terpisah

---

## 2. CSV Header (SSOT)

**11 kolom, urutan A–K:**

| Col | Header         | Wajib | Default | Catatan                                                                      |
| --- | -------------- | ----- | ------- | ---------------------------------------------------------------------------- |
| A   | `UID`          | ❌    | —       | UUID dari DB (via sheet sync); preview cross-check saja, tidak ditulis ke DB |
| B   | `CODE`         | ✅    | —       | unik, no spasi; conflict key `ON CONFLICT(code)`                             |
| C   | `SAFETY`       | ❌    | 0       | → `safety_percentage`                                                        |
| D   | `NAME`         | ✅    | —       | 1–100 char                                                                   |
| E   | `CATEGORY`     | ❌    | —       | inline `getOrCreateCategory`                                                 |
| F   | `GENDER`       | ❌    | UNISEX  | `woman/women/wanita`→WOMEN, `man/men/pria`→MEN, lainnya→UNISEX               |
| G   | `SIZE`         | ✅    | —       | int ≥1; inline `getOrCreateSize`                                             |
| H   | `UOM`          | ❌    | PCS     | inline `getOrCreateUnit`; fallback `"PCS"` saat kosong                       |
| I   | `DISTRIBUTION` | ❌    | 0       | → `distribution_percentage`                                                  |
| J   | `Z VALUE`      | ❌    | —       | no default; kosong → COALESCE preserve nilai lama                            |
| K   | `LEAD TIME`    | ❌    | —       | int; no default; kosong → COALESCE preserve nilai lama                       |

**Round-trip note:** Header A–I selaras dengan sheet sync (kolom A=UUID, B–I=data). Setelah sheet sync extension (scope ini), kolom J=Z VALUE dan K=LEAD TIME juga ada di sheet → round-trip penuh.

---

## 3. File Structure

```
api/src/modules/application/inventory/fg/import/
├── import.schema.ts        # Zod row schema + headers SSOT + 4-pair DTOs
├── import.service.ts       # preview, getPreview, execute, getStatus
├── import.controller.ts    # 4 handlers thin
├── import.route.ts         # 4 routes + validate()
├── queue/
│   ├── queue.ts            # Queue instance + enqueueFGImport()
│   └── worker.ts           # processFGImportJob
└── bulk/
    └── bulk.upsert.ts      # bulkUpsertFG(chunk, maps, mode) + chunkArray()

api/src/test/inventory/fg/import/
├── import.service.test.ts
├── import.worker.test.ts
└── import.routes.test.ts
```

**Modified files:**

- `api/src/config/queue.ts` — tambah `QUEUES.FG_IMPORT`
- `api/src/worker.ts` — register `createFGImportWorker()`
- `api/src/modules/application/inventory/fg/fg.route.ts` — mount `/import` sebelum `/:slug`
- `api/src/modules/application/inventory/fg/sheet/sheet.utils.ts` — extend `fgToDataRow` +2 kolom
- `api/src/modules/application/inventory/fg/sheet/sheet.service.ts` — update ranges + EXPECTED_HEADERS
- `api/src/test/inventory/fg/sheet/*.test.ts` — update expected headers + row shape

---

## 4. Arsitektur & Flow

```
POST /preview (multipart CSV/XLSX)
  → GetUploadedFile + MIME/size check
  → ParseCSV / ParseXLSX
  → importService.preview(rows)
      → Zod validate per-baris
      → batch UID cross-check (satu query prisma)
      → ImportCacheService.save (fg:import:<uuid>, TTL 300s)
  → 201 { import_id, total, valid, invalid }

GET /preview/:import_id
  → ImportCacheService.get → 200 { rows[], createdAt, ... }

POST /execute { import_id, mode }
  → redis SET fg:import:lock:<id> NX EX 60
  → cek cache valid > 0
  → enqueueFGImport(import_id, mode) jobId=import_id
  → 202 { import_id, jobId, state: "queued" }

Worker (proses terpisah):
  → get cache + extendTTL 30m
  → filter valid rows + dedupe by CODE (last wins)
  → collect unique category/size/uom
  → $tx getOrCreate masters
  → pre-scan existing finish_goods (code, deleted_at)
  → klasifikasi: created/updated/skipped/restored
  → chunk(500): bulkUpsertFG → pass1 (finish_goods) + pass2 (forecast_params)
  → job.updateProgress(pct)
  → finally: remove cache + release lock

GET /status/:import_id
  → queue.getJob(import_id) → map state → 200 { state, progress, result? }
```

---

## 5. Schema & DTO (`import.schema.ts`)

### 5.1 Constants & Row Schema

```ts
export const FG_IMPORT_HEADERS = {
    uid: "UID",
    code: "CODE",
    safety: "SAFETY",
    name: "NAME",
    category: "CATEGORY",
    gender: "GENDER",
    size: "SIZE",
    uom: "UOM",
    distribution: "DISTRIBUTION",
    zValue: "Z VALUE",
    leadTime: "LEAD TIME",
} as const;

// sanitizeNumber: strip "%", ",", whitespace; empty/""/null/undefined → undefined
// sanitizeString: trim; empty → undefined
// normalizeGender: "women/woman/wanita" → "WOMEN"; "men/man/pria" → "MEN"; lainnya → "UNISEX"

export const FGImportRowSchema = z.object({
    [FG_IMPORT_HEADERS.uid]: z.preprocess(
        sanitizeString,
        z.string().optional(),
    ),
    [FG_IMPORT_HEADERS.code]: z
        .string()
        .min(1, "CODE wajib")
        .regex(/^\S+$/, "CODE tidak boleh ada spasi"),
    [FG_IMPORT_HEADERS.name]: z.string().min(1, "NAME wajib diisi").max(100),
    [FG_IMPORT_HEADERS.category]: z.preprocess(
        sanitizeString,
        z.string().max(100).optional(),
    ),
    [FG_IMPORT_HEADERS.gender]: z.preprocess(
        normalizeGender,
        z.enum(["UNISEX", "MEN", "WOMEN"]).default("UNISEX"),
    ),
    [FG_IMPORT_HEADERS.size]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().int().min(1, "SIZE minimal 1"),
    ),
    [FG_IMPORT_HEADERS.uom]: z.preprocess(
        sanitizeString,
        z.string().max(50).optional(),
    ),
    [FG_IMPORT_HEADERS.distribution]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().min(0).optional().default(0),
    ),
    [FG_IMPORT_HEADERS.safety]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().min(0).optional().default(0),
    ),
    [FG_IMPORT_HEADERS.zValue]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().min(0).optional(),
    ), // no default → COALESCE
    [FG_IMPORT_HEADERS.leadTime]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().int().min(1).optional(),
    ), // no default → COALESCE
});
export type FGImportRowDTO = z.input<typeof FGImportRowSchema>;
```

### 5.2 4-Pair Base Schema

```ts
// REQUEST (execute body)
export const RequestFGImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
    mode: z.enum(["skip", "update"]).default("update"),
});
export type RequestFGImportDTO = z.input<typeof RequestFGImportSchema>;

// RESPONSE (preview upload result)
export const ResponseFGImportSchema = z.object({
    import_id: z.string(),
    total: z.number(),
    valid: z.number(),
    invalid: z.number(),
});
export type ResponseFGImportDTO = z.infer<typeof ResponseFGImportSchema>;

// PARAM (import_id path param)
export const ParamFGImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
});
export type ParamFGImportDTO = z.input<typeof ParamFGImportSchema>;

// QUERY — N/A (tidak ada list endpoint)
```

### 5.3 TS-only Types (response shapes tidak di-parse Zod di FE)

```ts
export type FGImportPreviewRow = {
    code: string;
    name: string;
    gender: "UNISEX" | "MEN" | "WOMEN";
    size: number;
    category: string | null;
    uom: string | null;
    distribution_percentage: number;
    safety_percentage: number;
    z_value: number | null;
    lead_time: number | null;
    uid: string | null;
    errors: string[]; // Zod validation failures — baris di-skip worker bila ada
    warnings: string[]; // non-fatal flags (mis. UID-CODE mismatch) — baris tetap valid & diproses
};
export type ResponseFGImportPreviewDTO = ResponseFGImportDTO & {
    rows: FGImportPreviewRow[];
    createdAt: number;
};
export type ResponseEnqueueFGImportDTO = {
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
export type FGImportJobResult = {
    import_id: string;
    total: number;
    created: number;
    updated: number;
    skipped: number;
    restored: number;
    warnings: string[]; // capped 100 first
};
export type ResponseFGImportStatusDTO = {
    import_id: string;
    state: ImportJobState;
    progress: number;
    result?: FGImportJobResult;
    failedReason?: string;
    attemptsMade?: number;
};
```

---

## 6. Service Layer (`import.service.ts`)

### Constants

```ts
const CACHE_PREFIX = "fg:import";
const LOCK_KEY = (id: string) => `fg:import:lock:${id}`;
const MAX_ROWS = 5000;
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const LOCK_TTL = 60; // seconds
const CACHE_TTL = 300; // seconds
const WORKER_TTL = 1800; // 30 menit saat worker aktif
```

### `preview(rawRows: string[][])`

1. Cek `rawRows.length - 1 > MAX_ROWS` → throw `ApiError(413)`
2. Extract header row → build column index map
3. Per-baris: map kolom → Zod `safeParse` → populate `errors[]` (Zod failures)
4. Batch UID cross-check: kumpulkan UID yang tidak empty → `prisma.finishGood.findMany({ where: { id: { in: uids } }, select: { id, code } })` → `Map<uid, code>`
    - UID ada di DB tapi code tidak cocok → push ke `warnings[]` baris: `"UID ${uid} ditemukan di DB tapi CODE tidak sesuai (DB: ${dbCode})"` — baris **tetap valid**, tetap diproses worker via `ON CONFLICT(code)`
    - UID tidak ditemukan di DB → abaikan (FG baru atau UUID stale) — tidak ada warning
5. `ImportCacheService.save(CACHE_PREFIX, uuid(), { rows, valid, invalid, total, createdAt }, CACHE_TTL)`
6. Return `{ import_id, total, valid, invalid }`

### `getPreview(import_id)`

→ `ImportCacheService.get` → null → throw `NotFoundError 404`

### `execute(import_id, mode)`

```ts
const locked = await redis.set(LOCK_KEY(import_id), "1", "EX", LOCK_TTL, "NX");
if (!locked)
    throw new ConflictError("Import sedang diproses, coba lagi sebentar");
try {
    const cache = await ImportCacheService.get(CACHE_PREFIX, import_id);
    if (!cache)
        throw new BadRequestError(
            "Import session tidak ditemukan atau sudah kadaluarsa",
        );
    if (cache.valid <= 0)
        throw new BadRequestError("Tidak ada baris valid untuk diimport");
    await enqueueFGImport(import_id, mode); // jobId = import_id (idempoten)
    return { import_id, jobId: import_id, state: "queued" };
} catch (e) {
    await redis.del(LOCK_KEY(import_id)); // release on enqueue error
    throw e;
}
// lock di-release oleh worker di finally
```

### `getStatus(import_id)`

→ `queue.getJob(import_id)` → null → throw `NotFoundError 404`
→ map BullMQ state ke `ImportJobState` → return `ResponseFGImportStatusDTO`

---

## 7. Worker (`queue/worker.ts`) — `processFGImportJob`

```
1. FGImportJobPayloadSchema.parse(job.data) — re-validate
2. ImportCacheService.get(CACHE_PREFIX, import_id) → extendTTL WORKER_TTL
3. filter rows: errors.length === 0
4. dedupe by CODE: Map<code, row> — last occurrence wins
5. collect unique: categories[], sizes[], uoms[]
6. pre-scan existing:
   prisma.finishGood.findMany({ where: { code: { in: allCodes } }, select: { code, deleted_at } })
   → existingMap: Map<code, { deleted_at: Date|null }>
7. klasifikasi per-row:
   - NOT in existingMap              → "created"
   - in existingMap, mode=skip       → "skipped"
   - in existingMap, deleted_at≠null, mode=update → "restored" + warning
   - in existingMap, deleted_at=null, mode=update → "updated"
8. $transaction(maxWait:60s, timeout:120s) per chunk(500):
   a. getOrCreateCategory per unique category → Map<name, id>
   b. getOrCreateSize per unique size         → Map<size, id>
   c. getOrCreateUnit per unique uom, fallback "PCS" → Map<name, id>
   d. bulkUpsertFG(chunk, maps, mode)
      → Pass 1: INSERT finish_goods ON CONFLICT(code) DO UPDATE|NOTHING RETURNING id, code
      → Pass 2: scope dari RETURNING pass 1
                INSERT finish_good_forecast_params ON CONFLICT(fg_id) DO UPDATE
                COALESCE(EXCLUDED.z_value, existing.z_value)
                COALESCE(EXCLUDED.lead_time, existing.lead_time)
   e. job.updateProgress(Math.round(((chunkIdx+1)/totalChunks)*100))
9. finally (selalu dijalankan, walau error):
   await ImportCacheService.remove(CACHE_PREFIX, import_id)
   await redis.del(LOCK_KEY(import_id))
10. return { import_id, total, created, updated, skipped, restored, warnings: w.slice(0,100) }
```

**Queue config:**

```ts
attempts: 3
backoff: { type: "exponential", delay: 5000 }
removeOnComplete: { age: 3600, count: 100 }
removeOnFail: false
concurrency: 1
lockDuration: 60_000
```

---

## 8. Raw SQL Design (`bulk/bulk.upsert.ts`)

### Pass 1 — mode=update

```sql
INSERT INTO finish_goods
  (id, code, slug, name, gender, category_id, size_id, unit_id, updated_by, created_at, updated_at)
VALUES ${Prisma.join(values)}
ON CONFLICT (code) DO UPDATE SET
  name        = EXCLUDED.name,
  gender      = EXCLUDED.gender,
  category_id = EXCLUDED.category_id,
  size_id     = EXCLUDED.size_id,
  unit_id     = EXCLUDED.unit_id,
  updated_by  = EXCLUDED.updated_by,
  updated_at  = NOW(),
  deleted_at  = NULL
RETURNING id, code
```

`status` tidak di-SET — baris baru default `PENDING` via Prisma schema; baris lama mempertahankan status.

### Pass 1 — mode=skip

```sql
INSERT INTO finish_goods (...) VALUES ...
ON CONFLICT (code) DO NOTHING
RETURNING id, code  -- hanya new rows
```

### Pass 2 (scope dari RETURNING pass 1, kedua mode)

```sql
INSERT INTO finish_good_forecast_params
  (fg_id, safety_percentage, distribution_percentage, z_value, lead_time, created_at, updated_at)
VALUES ${Prisma.join(forecastValues)}
ON CONFLICT (fg_id) DO UPDATE SET
  safety_percentage       = EXCLUDED.safety_percentage,
  distribution_percentage = EXCLUDED.distribution_percentage,
  z_value   = COALESCE(EXCLUDED.z_value,  finish_good_forecast_params.z_value),
  lead_time = COALESCE(EXCLUDED.lead_time, finish_good_forecast_params.lead_time),
  updated_at = NOW()
```

Row type eksplisit: `type UpsertedRow = { id: string; code: string }` — tidak ada `any`.

---

## 9. Controller & Routes

### Endpoint Table

| #   | Method | Path                         | Body/Param             | Status | logActivity |
| --- | ------ | ---------------------------- | ---------------------- | ------ | ----------- |
| 1   | POST   | `/import/preview`            | multipart `file`       | 201    | ✅ `CREATE` |
| 2   | GET    | `/import/preview/:import_id` | param UUID             | 200    | ❌          |
| 3   | POST   | `/import/execute`            | `{ import_id, mode? }` | 202    | ✅ `CREATE` |
| 4   | GET    | `/import/status/:import_id`  | param UUID             | 200    | ❌          |

### Permission Matrix

| Route            | Permission           |
| ---------------- | -------------------- |
| POST /preview    | `inventory:fg:write` |
| GET /preview/:id | `inventory:fg:read`  |
| POST /execute    | `inventory:fg:write` |
| GET /status/:id  | `inventory:fg:read`  |

### Mount di `fg.route.ts`

```ts
fgRoute.route("/import", importRoute); // SEBELUM /:slug
```

---

## 10. Error Catalog

| HTTP    | Trigger                                                        |
| ------- | -------------------------------------------------------------- |
| 400     | `execute` body gagal Zod (import_id bukan UUID / mode invalid) |
| 400     | `execute` cache tidak ditemukan (expired)                      |
| 400     | `execute` `valid <= 0`                                         |
| 404     | `getStatus` job tidak ada                                      |
| 404     | `getPreview` cache miss                                        |
| 409     | `execute` Redis lock `NX` gagal (double-execute)               |
| 413     | rows > `MAX_ROWS` (5000)                                       |
| 413     | file > `MAX_FILE_SIZE` (10MB)                                  |
| 401/403 | tanpa Bearer / non-ACTIVE                                      |

---

## 11. Sheet Sync Extension (scope dalam branch ini)

**Motivasi:** Round-trip import dari sheet export tidak membawa `z_value`/`lead_time` karena kolom itu tidak ada di sheet. Extend sheet menjadi 10 kolom data (B–K) agar round-trip penuh.

**Column layout baru:**

| Col   | Header        | Source                                    |
| ----- | ------------- | ----------------------------------------- |
| A     | UUID          | `finish_goods.id`                         |
| B     | CODE          | `finish_goods.code`                       |
| C     | SAFETY        | `forecast_params.safety_percentage`       |
| D     | NAME          | `finish_goods.name`                       |
| E     | CATEGORY      | `finish_good_categories.name`             |
| F     | GENDER        | `finish_goods.gender`                     |
| G     | SIZE          | `finish_good_sizes.size`                  |
| H     | UOM           | `units.name`                              |
| I     | DISTRIBUTION  | `forecast_params.distribution_percentage` |
| **J** | **Z VALUE**   | `forecast_params.z_value`                 |
| **K** | **LEAD TIME** | `forecast_params.lead_time`               |

**Files yang diubah:**

| File                                             | Perubahan                                                                                                   |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| `sheet.utils.ts`                                 | `fgToDataRow` return 10 items (tambah z_value, lead_time)                                                   |
| `sheet.service.ts`                               | `EXPECTED_HEADERS` 10 items; `HEADER_RANGE` `B1:K1`; `APPEND_ANCHOR` `A:K`; `rowDataRange(n)` `B${n}:K${n}` |
| `sheet.service.test.ts` / `sheet.worker.test.ts` | Update expected headers array + row shape assertions                                                        |

---

## 12. Testing Plan

### File & Coverage

**`import.service.test.ts`** — Unit service:

- `preview`: valid/invalid count; cache di-save; > MAX_ROWS → 413
- `preview` UID cross-check: UID cocok → tidak ada warning; UID ada di DB tapi code beda → `warnings[]` terisi, baris tetap `valid` (bukan `invalid`); UID tidak ditemukan di DB → abaikan
- `getPreview`: hit cache; miss → 404
- `execute`: happy path → jobId=import_id; lock conflict → 409; cache miss → 400 + lock released; valid=0 → 400 + lock released
- `getStatus`: state mapping; job not found → 404

**`import.worker.test.ts`** — Unit worker (panggil `processFGImportJob` langsung):

- mode=update: created, updated, restored (deleted_at=NULL + warning), COALESCE preserve/update
- mode=skip: skipped existing, created new
- Dedupe CODE — last wins
- Chunk > 500 — `updateProgress` multiple kali
- `finally` cleanup: cache + lock dihapus walau error
- Idempoten: import dua kali → updated, bukan duplikat

**`import.routes.test.ts`** — Integration via `app.request()`:

- POST /preview: 201; 413 (> MAX_ROWS); 400 (no file)
- GET /preview/:id: 200; 404
- POST /execute: 202; 409; 400 cache miss; 400 Zod invalid
- GET /status/:id: 200; 404
- Semua endpoint tanpa token → 401

**Cleanup:**

```ts
afterAll(async () => {
    await fgImportQueue.close();
    await flushRedis();
});
```

---

## 13. SOP Compliance

| Rule (ID)                                                        | Applies? | How the design satisfies it                                                                                                                                                                 |
| ---------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema 4-pair + Iron Law (R005)                                  | ✅       | Request+Param+Response pair exported. Query N/A (no list). `FGImportRowSchema` bukan base-pair — tidak violate Iron Law.                                                                    |
| Mutation handler logActivity (R002)                              | ✅       | POST /preview → `CREATE`; POST /execute → `CREATE`. GET tidak log.                                                                                                                          |
| ≥2 mutations → $transaction (R003)                               | ✅       | Worker: getOrCreate masters + bulkUpsertFG (pass 1+2) dalam `$transaction` per chunk.                                                                                                       |
| Single mutation try/catch (R007)                                 | ✅       | `execute` release lock di `catch`; worker release di `finally`.                                                                                                                             |
| ApiResponse not c.json (R004)                                    | ✅       | Semua handler pakai `sendSuccess(c, data, status)`.                                                                                                                                         |
| Route default export (R006)                                      | ✅       | `export default importRoute`.                                                                                                                                                               |
| DB-isolation — only service touches prisma (D1)                  | ✅       | Service untuk sync path; worker adalah async service layer (pattern sama dengan sheet.worker).                                                                                              |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | ✅       | route → controller → service → schema. `bulk/` subfolder, bukan cross-feature. `lib/` tidak import modules.                                                                                 |
| Index design (backend-database)                                  | ✅       | Tidak ada model/migration baru. Pakai existing: `finish_goods.code @unique`, `finish_good_sizes.size @unique`, `finish_good_categories.slug @unique`, `finish_goods @@index([deleted_at])`. |
| Raw SQL safety (backend-service §B)                              | ✅       | `Prisma.sql` templates; `Prisma.join` untuk bulk params; explicit row type `Array<{ id: string; code: string }>`.                                                                           |
| HTTP status codes                                                | ✅       | 201/202/200/400/404/409/413 semua terdokumentasi di error catalog.                                                                                                                          |
| Type safety — no any (backend-type-safety)                       | ✅       | `$queryRaw<UpsertedRow[]>`; semua DTO via `z.input<>`/`z.infer<>`; tidak ada `any`.                                                                                                         |
| Testing — unit + integration (backend-testing)                   | ✅       | 3 file test: service unit, worker unit (direct call), routes integration.                                                                                                                   |
| Import pipeline (backend-import-pipeline)                        | ✅       | BullMQ + Redis SET NX + release di finally; `jobId=import_id` idempoten; worker di `src/worker.ts`; `concurrency: 1`.                                                                       |
| Export CSV (backend-export-csv)                                  | N/A      | Import module. Export FG adalah feature terpisah.                                                                                                                                           |

---

## 14. Activity Log

| Operasi           | `activity` | `description`                                           |
| ----------------- | ---------- | ------------------------------------------------------- |
| Preview upload    | `CREATE`   | `` `FG import preview uploaded #${import_id}` ``        |
| Execute (enqueue) | `CREATE`   | `` `Import FG enqueued #${import_id} (mode=${mode})` `` |

Worker mutasi data tanpa request context → tidak ber-`logActivity` per-baris.

---

## 15. Cross-links

- **Parent FG:** `docs/application/inventory/fg/README.md`
- **Sheet sync:** `docs/application/inventory/fg/sheet/README.md`
- **Sheet spec:** `docs/superpowers/specs/2026-06-25-inventory-fg-sheets-design.md`
- **Temp reference:** `_temp/inventory/fg/import/README.md` (outdated — spec ini supersedes)
- **SOP rules:** `docs/conventions/sop-design-rules.md`
- **Skills:** `backend-import-pipeline`, `backend-dev-flow`, `backend-testing`
