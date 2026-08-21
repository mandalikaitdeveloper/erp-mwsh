# Inventory: FG Import Pipeline

## 0. Meta

|                   |                                                                                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **Base path**     | `/api/app/inventory/fg/import`                                                                                                              |
| **Source**        | `src/modules/application/inventory/fg/import/`                                                                                              |
| **Tests**         | `src/test/inventory/fg/import/`                                                                                                             |
| **Prisma models** | `FinishGood`, `FinishGoodForecastParam`, `FinishGoodSize`, `FinishGoodCategory`, `Unit` (reuse — tidak ada model baru)                      |
| **Queue**         | `QUEUES.FG_IMPORT` (`(test-)fg-import`)                                                                                                     |
| **Worker**        | `src/worker.ts` → `createFGImportWorker()` (proses terpisah `bun src/worker.ts`)                                                            |
| **Spec**          | [`docs/superpowers/specs/2026-06-26-inventory-fg-import-design.md`](../../../../superpowers/specs/2026-06-26-inventory-fg-import-design.md) |
| **Plan**          | [`docs/superpowers/plans/2026-06-26-inventory-fg-import.md`](../../../../superpowers/plans/2026-06-26-inventory-fg-import.md)               |
| **Parent module** | [`docs/application/inventory/fg/README.md`](../README.md)                                                                                   |
| **Status BE**     | ✅ Implemented — 14 test hijau, `tsc` bersih                                                                                                |
| **Status FE**     | 🚧 Belum diimplementasi                                                                                                                     |

Import massal Finished Goods dari file **CSV**. Alur async 3-langkah: upload → preview (validasi per-baris + SLUG decision matrix) → execute (enqueue BullMQ) → poll status. Pemrosesan berat (getOrCreate master + bulk upsert chunked) dijalankan worker terpisah. Setelah sukses, worker auto-enqueue **sheet resync-all**.

---

## 1. Scope & Features

### Dalam scope

| Feature            | Endpoint                         |
| ------------------ | -------------------------------- |
| Upload + preview   | `POST /import/preview`           |
| Ambil preview rows | `GET /import/preview/:import_id` |
| Execute (enqueue)  | `POST /import/execute`           |
| Poll status        | `GET /import/status/:import_id`  |

### Di luar scope

- Preview-time impact tagging (NEW/WILL_UPDATE/WILL_RESTORE) — klasifikasi di worker
- Rollback parsial — chunk yang commit tidak di-rollback; upsert idempoten by code
- Template download — FE generate dari `FG_IMPORT_HEADERS`
- Export CSV FG — feature terpisah

---

## 2. Arsitektur & Flow

### Layer map

```
fg.route.ts → fgRoute.route("/import", importRoute)  [sebelum /:slug]
  gate: authMiddleware + requireActive (diwarisi)
    └─ import.route.ts
         POST /preview  · GET /preview/:id  · POST /execute  · GET /status/:id
           └─ import.controller.ts
                GetUploadedFile → ParseCSV → importService.*
                preview→201 · execute→202 · getPreview/getStatus→200
                  └─ import.service.ts
                       preview: Zod validate → UID cross-check (batch) → Redis cache
                       execute: SET NX lock → check cache → enqueueFGImport
                       getStatus: fgImportQueue.getJob → map state
                         └─ BullMQ queue (fg-import) ← Redis ← ImportCacheService
                              └─ queue/worker.ts — processFGImportJob
                                   parse payload → get cache → dedupe CODE
                                   pre-scan existing → klasifikasi created/updated/skipped/restored
                                   $tx getOrCreate masters per chunk(500)
                                   bulkUpsertFG (pass1: finish_goods · pass2: forecast_params)
                                   job.updateProgress(pct) → finally: remove cache + release lock
```

### Sequence diagram

```mermaid
sequenceDiagram
    autonumber
    actor FE as Frontend
    participant C as import.controller
    participant S as import.service
    participant R as Redis
    participant Q as BullMQ
    participant W as Worker
    participant DB as Prisma/PG

    FE->>C: POST /preview (file CSV)
    C->>C: GetUploadedFile + ParseCSV
    C->>S: preview(rawRows)
    S->>S: map header index + Zod safeParse per baris
    S->>DB: findMany({ id: { in: uids } }) [batch UID cross-check]
    S->>R: ImportCacheService.save (fg:import:<uuid>, TTL 300s)
    C-->>FE: 201 { import_id, total, valid, invalid }

    FE->>C: GET /preview/:import_id
    C->>S: getPreview → R
    C-->>FE: 200 { rows[], errors[], warnings[], createdAt }

    FE->>C: POST /execute { import_id, mode }
    C->>S: execute
    S->>R: SET fg:import:lock:<id> NX EX 60
    alt lock gagal
        S-->>C: 409 "Import sedang diproses"
    else
        S->>Q: enqueueFGImport(import_id, mode, actorEmail) jobId=import_id
        C-->>FE: 202 { import_id, jobId, state:"queued" }
    end

    Q-->>W: job
    W->>R: get cache + extendTTL 30m
    W->>DB: findMany existing (code, deleted_at)
    loop chunk 500
        W->>DB: $tx getOrCreate category/size/uom
        W->>DB: bulkUpsertFG (SQL pass1 + pass2)
        W->>Q: job.updateProgress(pct)
    end
    W->>R: remove cache + del lock [finally]

    loop poll
        FE->>C: GET /status/:import_id
        C->>S: getStatus → Q.getJob
        C-->>FE: 200 { state, progress, result? }
    end
```

---

## 3. DTO / Schema (SSOT)

**Source:** `src/modules/application/inventory/fg/import/import.schema.ts` <!-- TBD: verify verbatim after implementation -->

### 3.1 CSV Headers

```ts
export const FG_IMPORT_HEADERS = {
    slug: "SLUG",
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

// Google Sheet: A..I — 9 kolom pertama, tanpa Z VALUE / LEAD TIME
export const FG_SHEET_HEADERS = [
    FG_IMPORT_HEADERS.slug,
    FG_IMPORT_HEADERS.code,
    FG_IMPORT_HEADERS.safety,
    FG_IMPORT_HEADERS.name,
    FG_IMPORT_HEADERS.category,
    FG_IMPORT_HEADERS.gender,
    FG_IMPORT_HEADERS.size,
    FG_IMPORT_HEADERS.uom,
    FG_IMPORT_HEADERS.distribution,
] as const;
```

| Col | Header         | Wajib | Default | Catatan                                                                                                                                             |
| --- | -------------- | ----- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| A   | `SLUG`         | ❌    | —       | **Identity round-trip — JANGAN diisi/edit manual.** Terisi = match by SLUG (satu-satunya jalan rename CODE). Kosong = match by CODE (behavior lama) |
| B   | `CODE`         | ✅    | —       | unik, no spasi; conflict key `ON CONFLICT(code)` untuk baris tanpa SLUG                                                                             |
| C   | `SAFETY`       | ❌    | 0       | → `safety_percentage`                                                                                                                               |
| D   | `NAME`         | ✅    | —       | 1–100 char                                                                                                                                          |
| E   | `CATEGORY`     | ❌    | —       | inline `getOrCreateCategory`                                                                                                                        |
| F   | `GENDER`       | ❌    | UNISEX  | `woman/women/wanita`→WOMEN, `man/men/pria`→MEN, lainnya→UNISEX                                                                                      |
| G   | `SIZE`         | ✅    | —       | int ≥1; inline `getOrCreateSize`                                                                                                                    |
| H   | `UOM`          | ❌    | PCS     | inline `getOrCreateUnit`; fallback `"PCS"` saat kosong                                                                                              |
| I   | `DISTRIBUTION` | ❌    | 0       | → `distribution_percentage`                                                                                                                         |
| J   | `Z VALUE`      | ❌    | —       | no default; kosong → COALESCE preserve nilai lama                                                                                                   |
| K   | `LEAD TIME`    | ❌    | —       | int; no default; kosong → COALESCE preserve nilai lama                                                                                              |

### 3.2 Row Schema

```ts
import { sanitizeNumber } from "../../../lib/sanitize-number.js";

export const FGImportRowSchema = z.object({
    [FG_IMPORT_HEADERS.slug]: z.preprocess(
        sanitizeString,
        z.string().optional(),
    ),
    [FG_IMPORT_HEADERS.code]: z
        .string()
        .min(1, "CODE wajib diisi")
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
        z.number().int().min(1, "SIZE minimal 1"),
    ),
    [FG_IMPORT_HEADERS.uom]: z.preprocess(
        sanitizeString,
        z.string().max(50).optional(),
    ),
    [FG_IMPORT_HEADERS.distribution]: z.preprocess(
        sanitizeNumber,
        z.number().min(0).optional().default(0),
    ),
    [FG_IMPORT_HEADERS.safety]: z.preprocess(
        sanitizeNumber,
        z.number().min(0).optional().default(0),
    ),
    [FG_IMPORT_HEADERS.zValue]: z.preprocess(
        sanitizeNumber,
        z.number().min(0).optional(),
    ),
    [FG_IMPORT_HEADERS.leadTime]: z.preprocess(
        sanitizeNumber,
        z.number().int().min(1).optional(),
    ),
});
export type FGImportRowDTO = z.input<typeof FGImportRowSchema>;
```

### 3.3 Decision Matrix — SLUG matching (preview)

CODE selalu wajib; SLUG optional. Teks warning/error di bawah **verbatim** — FE tampilkan apa adanya.

| #   | SLUG di file       | Kondisi                                         | Hasil                                 | Teks (verbatim)                                                                                                                                                               |
| --- | ------------------ | ----------------------------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | kosong             | CODE ada di DB                                  | Update by CODE                        | ⚠ `Kode sudah ada di DB — akan di-update`                                                                                                                                     |
| 2   | kosong             | CODE tidak ada                                  | Create (slug = `normalizeSlug(CODE)`) | ⚠ `Kode baru — akan di-create`                                                                                                                                                |
| 3   | ketemu di DB       | code DB = CODE file                             | Update by SLUG                        | (tanpa warning)                                                                                                                                                               |
| 4   | ketemu di DB       | code DB ≠ CODE file, CODE belum dipakai FG lain | Update by SLUG + **rename CODE**      | ⚠ `CODE berubah dari ${lama} ke ${baru}`                                                                                                                                      |
| 5   | ketemu di DB       | CODE file dipakai FG lain                       | **Row error, skip**                   | ✖ `CODE sudah dipakai produk lain`                                                                                                                                            |
| 6   | tidak ketemu di DB | apapun                                          | **Row error, skip**                   | ✖ `SLUG tidak dikenal. Hapus nilai SLUG di baris ini lalu upload ulang — sistem akan match by CODE. Slug benar dari DB otomatis dipakai saat export & sheet sync berikutnya.` |

Tambahan:

- Target match (case 1/3/4) yang sedang di-trash → ⚠ `FG di trash — akan di-restore saat mode update`
- **Duplikasi CODE intra-file**: dua baris ber-key beda (mis. baris ber-SLUG rename ke CODE X + baris tanpa SLUG dengan CODE X) → ✖ `CODE duplikat di file — baris lain memakai CODE yang sama` (kedua baris error). Baris duplikat identik tanpa SLUG (key sama) bukan error — worker dedupe keep-last.

Slug **write-once**: di-generate dari CODE saat create, tidak pernah di-update — rename CODE tidak mengubah slug.

### 3.4 4-Pair Base Schemas (R005)

```ts
// Request (execute body)
export const RequestFGImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
    mode: z.enum(["skip", "update"]).default("update"),
});
export type RequestFGImportDTO = z.input<typeof RequestFGImportSchema>;

// Response (preview upload result)
export const ResponseFGImportSchema = z.object({
    import_id: z.string(),
    total: z.number(),
    valid: z.number(),
    invalid: z.number(),
});
export type ResponseFGImportDTO = z.infer<typeof ResponseFGImportSchema>;

// Param (path :import_id)
export const ParamFGImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
});
export type ParamFGImportDTO = z.infer<typeof ParamFGImportSchema>;

// Query — N/A (tidak ada list endpoint)
```

### 3.5 TS-only Response Types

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
    slug: string | null;
    errors: string[]; // fatal — baris di-skip worker bila non-empty
    warnings: string[]; // non-fatal (update/create/CODE berubah/restore) — baris tetap diproses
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
    warnings: string[]; // capped 100 pertama
};

export type ResponseFGImportStatusDTO = {
    import_id: string;
    state: ImportJobState;
    progress: number;
    result?: FGImportJobResult;
    failedReason?: string;
    attemptsMade?: number;
};

// Job payload (queue → worker)
export const FGImportJobPayloadSchema = z.object({
    import_id: z.string().guid(),
    mode: z.enum(["skip", "update"]),
});
export type FGImportJobPayload = z.infer<typeof FGImportJobPayloadSchema>;
```

---

## 4. Routing

Mount: `fg.route.ts` → `fgRoute.route("/import", importRoute)` **sebelum `/:slug`**.

Auth: Bearer + ACTIVE diwarisi dari `fg.route.ts`. Setiap route punya `requirePerm` eksplisit.

| #   | Method | Path                         | Body / Param                | Status  | Permission           | logActivity |
| --- | ------ | ---------------------------- | --------------------------- | ------- | -------------------- | ----------- |
| 1   | POST   | `/import/preview`            | multipart `file` (CSV)      | **201** | `inventory:fg:write` | ❌          |
| 2   | GET    | `/import/preview/:import_id` | param UUID                  | **200** | `inventory:fg:read`  | ❌          |
| 3   | POST   | `/import/execute`            | `{ import_id, mode? }` JSON | **202** | `inventory:fg:write` | ✅ `CREATE` |
| 4   | GET    | `/import/status/:import_id`  | param UUID                  | **200** | `inventory:fg:read`  | ❌          |

**Header klien:**

- Semua: `Authorization: Bearer <accessToken>`
- POST /preview: `Content-Type: multipart/form-data` (field `file`; jangan set manual, biarkan browser set boundary)
- POST /execute: `Content-Type: application/json`

---

## 5. Database / Index

Tidak ada model atau migration baru. Reuse seluruh model FG yang sudah ada.

**Index yang dimanfaatkan:**

| Model                         | Index     | Digunakan oleh                        |
| ----------------------------- | --------- | ------------------------------------- |
| `finish_goods.code`           | `@unique` | `ON CONFLICT (code)` di bulk upsert   |
| `finish_good_sizes.size`      | `@unique` | `getOrCreateSize`                     |
| `finish_good_categories.slug` | `@unique` | `getOrCreateCategory`                 |
| `finish_goods.deleted_at`     | `@@index` | pre-scan existing (restore detection) |

**Bulk upsert — raw SQL 2-pass dalam `$transaction({ maxWait: 60_000, timeout: 120_000 })`:**

Pass 1 — `finish_goods`:

- `mode=update`: `ON CONFLICT (code) DO UPDATE SET name, gender, category_id, size_id, unit_id, updated_by, updated_at=NOW(), deleted_at=NULL` → `RETURNING id, code`
- `mode=skip`: `ON CONFLICT (code) DO NOTHING` → `RETURNING id, code` (hanya new rows)
- Kolom `status` **tidak di-SET** — baris baru default `PENDING`, existing mempertahankan status lama

Pass 2 — `finish_good_forecast_params` (scope dari RETURNING pass 1):

- `ON CONFLICT (fg_id) DO UPDATE SET safety_percentage, distribution_percentage, COALESCE(z_value), COALESCE(lead_time)`
- `COALESCE`: nilai `NULL` di CSV → preserve nilai lama di DB

---

## 6. Error Catalog

| HTTP | Message                                                  | Trigger                                                                                                 |
| ---- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 400  | `"CODE wajib diisi"`                                     | baris Zod: CODE kosong                                                                                  |
| 400  | `"CODE tidak boleh ada spasi"`                           | baris Zod: CODE ada whitespace                                                                          |
| 400  | `"SIZE minimal 1"`                                       | baris Zod: SIZE < 1 atau invalid                                                                        |
| 400  | `"Import session tidak ditemukan atau sudah kadaluarsa"` | `execute` cache Redis expired (TTL 300s)                                                                |
| 400  | `"Tidak ada baris valid untuk diimport"`                 | `execute` semua baris invalid                                                                           |
| 400  | (Zod ValidationError) `"Import ID tidak valid"`          | `execute`/param: `import_id` bukan UUID                                                                 |
| 404  | `"Import preview tidak ditemukan atau sudah kadaluarsa"` | `getPreview`/`execute` cache miss **atau** requester bukan pemilik sesi (owner-check, sejak 2026-07-08) |
| 404  | `"Import job tidak ditemukan"`                           | `getStatus` job BullMQ tidak ada **atau** `job.data.actorEmail` ≠ requester                             |
| 409  | `"Import sedang diproses, coba lagi sebentar"`           | `execute` Redis lock `NX` gagal                                                                         |
| 413  | `"File melebihi batas maksimum 5000 baris"`              | rows > `MAX_ROWS`                                                                                       |
| 413  | `"File melebihi batas 10MB"`                             | `buffer.byteLength > MAX_FILE_SIZE`                                                                     |
| 401  | —                                                        | tanpa Bearer token                                                                                      |
| 403  | —                                                        | permission tidak cukup                                                                                  |

**Warning (non-fatal) di preview baris:** Teks verbatim dari decision matrix §3.3 — masuk `warnings[]`, baris tetap valid. Error fatal masuk `errors[]`, baris di-skip worker.

**Worker error (async):**

- Ditangkap BullMQ → `state: "failed"` + `failedReason`
- Retry 3× exponential backoff 5s
- Lock + cache di-release di `finally` walau error

---

## 7. Testing

**Lokasi:** `src/test/inventory/fg/import/`

**Files:**

- `import.service.test.ts` — unit service (8 suite: preview, matrix SLUG cases, intra-file dup)
- `import.worker.test.ts` — unit worker (panggil `processFGImportJob` langsung, tanpa E2E)

```bash
cd api && bun test src/test/inventory/fg/import/
```

**Cakupan (14 test hijau):**

Service:

- `preview`: valid/invalid count; baris invalid → `errors[]`; cache tersimpan
- Decision matrix case 1–6 (termasuk case 4 CODE berubah, case 5 CODE dipakai FG lain, case 6 SLUG tidak dikenal)
- Intra-file CODE dup (beda key → kedua error); plain dup tanpa SLUG (key sama → bukan error, dedupe)
- `getPreview`: hit → rows; miss → 404
- `execute`: happy path → 202; lock conflict → 409; cache miss → 400; valid=0 → 400

Worker (direct call):

- mode=update: created, updated, restored (deleted_at=NULL + warning)
- mode=skip: skipped existing, created new; baris ber-SLUG → skipped
- Rename CODE via SLUG: code berubah, slug tetap (write-once)
- Restore-from-trash: restored++, warning, deleted_at=NULL
- Counter akurat: mix create + update + slug row
- Zod re-validate payload di worker (SOP security)

---

## 8. Checklist tambah fitur / header

- [ ] Update `FG_IMPORT_HEADERS` + `FG_SHEET_HEADERS` + `FGImportRowSchema` + DTO
- [ ] Sync header dengan sheet sync (`FG_SHEET_HEADERS` di `import.schema.ts` adalah single source)
- [ ] TDD: test service + worker dulu, lalu implementasi
- [ ] Tidak ada migration baru (reuse model FG); bila model berubah → tambah migration
- [ ] `rtk tsc --noEmit` bersih
- [ ] `bun test src/test/inventory/fg/import/` hijau
- [ ] Update doc ini + `frontend-integration.md`
- [ ] Update Postman collection

---

## 9. Activity Log

| Operasi           | `activity` | `description`                                           |
| ----------------- | ---------- | ------------------------------------------------------- |
| Preview upload    | `CREATE`   | `` `FG import preview uploaded #${import_id}` ``        |
| Execute (enqueue) | `CREATE`   | `` `Import FG enqueued #${import_id} (mode=${mode})` `` |

Worker mutasi data tanpa request context → tidak ber-`logActivity` per baris.

---

## 10. Cross-references

- **Parent FG:** [`../README.md`](../README.md)
- **Sheet sync:** [`../sheet/README.md`](../sheet/README.md) (extend 2 kolom dalam branch ini)
- **Frontend integration:** [`./frontend-integration.md`](./frontend-integration.md)
- **Spec:** [`docs/superpowers/specs/2026-06-26-inventory-fg-import-design.md`](../../../../superpowers/specs/2026-06-26-inventory-fg-import-design.md)
- **Plan:** [`docs/superpowers/plans/2026-06-26-inventory-fg-import.md`](../../../../superpowers/plans/2026-06-26-inventory-fg-import.md)
- **Conventions:** [`../../../../CONVENTIONS.md`](../../../../CONVENTIONS.md)
- **Error handling:** [`../../../../ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md)
- **Auth:** [`../../../../AUTH.md`](../../../../AUTH.md)
- **Skills:** `backend-import-pipeline`, `backend-dev-flow`, `backend-testing`
- **Outdated reference (superseded):** `_temp/inventory/fg/import/README.md`
