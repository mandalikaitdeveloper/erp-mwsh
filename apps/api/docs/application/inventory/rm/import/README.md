# Inventory: RM Import Pipeline

## 0. Meta

|                   |                                                                                                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Base path**     | `/api/app/inventory/rm/import`                                                                                                                    |
| **Source**        | `src/modules/application/inventory/rm/import/`                                                                                                    |
| **Tests**         | `src/test/inventory/rm/import/`                                                                                                                   |
| **Prisma models** | `RawMaterial`, `SupplierMaterial`, `Supplier`, `Unit`, `RawMatCategories` (tidak ada model baru)                                                  |
| **Queue**         | `QUEUES.RM_IMPORT` (`(test-)rm-import`)                                                                                                           |
| **Worker**        | `src/worker.ts` → `createRMImportWorker()`                                                                                                        |
| **Spec**          | [`docs/superpowers/specs/2026-07-04-rm-import-sop-redesign-design.md`](../../../../superpowers/specs/2026-07-04-rm-import-sop-redesign-design.md) |
| **Plan**          | [`docs/superpowers/plans/2026-07-04-rm-import-sop-redesign.md`](../../../../superpowers/plans/2026-07-04-rm-import-sop-redesign.md)               |
| **Parent module** | [`docs/application/inventory/rm/README.md`](../README.md)                                                                                         |
| **Status BE**     | ✅ Implemented                                                                                                                                    |
| **Status FE**     | 🚧 Belum diimplementasi                                                                                                                           |

Import massal Raw Material dari file **CSV**. Alur async 3-langkah: upload → preview (identitas matrix SLUG+BARCODE + validasi Zod per-baris) → execute (enqueue BullMQ) → poll status. Pemrosesan berat (getOrCreate master + bulk upsert chunked 500 baris dua fase) dijalankan worker terpisah.

---

## 1. Scope & Fitur

### Dalam scope

| Fitur              | Method | Path                         | HTTP Status |
| ------------------ | ------ | ---------------------------- | ----------- |
| Upload + preview   | `POST` | `/import/preview`            | **201**     |
| Ambil preview rows | `GET`  | `/import/preview/:import_id` | 200         |
| Execute (enqueue)  | `POST` | `/import/execute`            | **202**     |
| Poll status        | `GET`  | `/import/status/:import_id`  | 200         |

### Di luar scope

- XLSX — CSV only
- Rollback parsial — chunk yang sudah commit tidak di-rollback; upsert idempoten
- Template download — FE generate dari `RM_IMPORT_HEADERS`
- CRUD admin untuk Unit / RawMatCategories

---

## 2. Arsitektur & Flow

### Layer map

```
rm.route.ts → rmRoute.route("/import", importRoute)   ← SEBELUM /:slug DAN /export
  │  gate: authenticate + requireActive (diwarisi appRoutes)
  │  requirePerm per route (inline di import.route.ts)
  ▼
import.route.ts
  POST /preview              requirePerm("inventory:rm:read")   ← read, bukan write
  GET  /preview/:import_id   requirePerm("inventory:rm:read")
  POST /execute              requirePerm("inventory:rm:write")
  GET  /status/:import_id    requirePerm("inventory:rm:read")
  ▼
import.controller.ts
  previewHandler    → parseBody + Buffer → importService.preview(buffer) → 201
  getPreviewHandler → getValidated param → importService.getPreview(id)  → 200
  executeHandler    → getValidated json  → extract actorEmail → importService.execute → logActivity → 202
  getStatusHandler  → getValidated param → importService.getStatus(id)   → 200
  ▼
import.service.ts
  preview(buffer, ownerEmail)    → ParseCSV → Zod per baris → batch supplier validation
                                 → 6-case identity matrix → dedup barcode → count AFTER matrix
                                 → ImportCacheService.save (owner=ownerEmail, TTL 300s) → 201
  execute(id, mode, actorEmail)  → cek cache (owner-scoped) → cek valid>0 → SET lock NX 1800s
                                 → enqueueRMImport(id, mode, actorEmail) → 202
  getPreview(id, requesterEmail) → ImportCacheService.get (owner-scoped, 404 jika bukan pemilik) → 200
  getStatus(id, requesterEmail)  → rmImportQueue.getJob → cek job.data.actorEmail === requester → map state → 200
  ▼
BullMQ queue (rm-import) ◄── Redis ──► ImportCacheService
  ▼ worker (proses terpisah)
rm-import.worker.ts → processRMImportJob
  parse payload (Zod) → ambil cache → extend TTL 1800s
  filter valid rows → dedupe key = slug ?? barcode (last wins)
  $transaction(maxWait:60s, timeout:120s): getOrCreate categories + units
  lookup supplier by CODE only (no inline-create)
  loop chunks 500:
    Phase U (slug rows, mode=update only): UPDATE raw_materials WHERE slug = v.slug
    Phase I (no-slug rows): INSERT ON CONFLICT (barcode) DO UPDATE/NOTHING
    bulkUpsertSupplierMaterials — preferred supplier only
    P2002 per chunk → push warning, continue (tidak rethrow)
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
    S->>S: ParseCSV → Zod per baris → batch supplier validation
    S->>DB: findMany RM (SLUG IN + BARCODE IN) — 6-case matrix
    S->>S: dedup barcode intra-file
    S->>R: cache rows (rm:import:<id>, TTL 300s)
    C-->>FE: 201 {import_id, total, valid, invalid, rows[]}

    FE->>C: GET /preview/:import_id
    C->>S: getPreview(import_id)
    S->>R: ImportCacheService.get
    C-->>FE: 200 {rows[], createdAt, total, valid, invalid}

    FE->>C: POST /execute {import_id, mode}
    C->>C: extract actorEmail from user context
    C->>S: execute(import_id, mode, actorEmail)
    S->>R: cek cache valid>0
    S->>R: SET lock NX 1800s (rm:import:lock:<id>)
    alt lock gagal
        S-->>C: 409 ConflictError
    else
        S->>Q: enqueueRMImport(import_id, mode, actorEmail)
        C->>C: logActivity CREATE
        C-->>FE: 202 {import_id, jobId, state:"queued"}
    end

    Q-->>W: job {import_id, mode, actorEmail}
    W->>R: ambil cache + extend TTL 1800s
    W->>DB: $transaction getOrCreate masters (category, unit)
    W->>DB: lookup suppliers by CODE
    loop chunk 500
        W->>DB: Phase U — UPDATE slug rows (mode=update)
        W->>DB: Phase I — INSERT/DO UPDATE barcode rows
        W->>DB: bulkUpsertSupplierMaterials
        W->>Q: job.updateProgress(pct)
    end
    W->>R: hapus cache + release lock

    loop poll tiap 1.5s
        FE->>C: GET /status/:import_id
        C-->>FE: 200 {state, progress, result?, failedReason?}
    end
```

### 6-Case Identity Matrix (dijalankan di preview)

| #   | SLUG di CSV     | BARCODE di CSV           | Match di DB                   | Hasil                                               |
| --- | --------------- | ------------------------ | ----------------------------- | --------------------------------------------------- |
| 1   | kosong          | ada di DB                | by barcode                    | `warnings[]`: "Barcode sudah ada — akan di-update"  |
| 2   | kosong          | baru                     | —                             | `warnings[]`: "Barcode baru — akan di-create"       |
| 3   | valid           | sama dengan DB           | slug match + barcode match    | tidak ada warning/error                             |
| 4   | valid           | berbeda, tujuan bebas    | slug match                    | `warnings[]`: "BARCODE berubah dari X ke Y"         |
| 5   | valid           | berbeda, dipakai RM lain | slug match + barcode conflict | `errors[]`: "BARCODE sudah dipakai RM lain"         |
| 6   | tidak ada di DB | —                        | slug mismatch                 | `errors[]`: "SLUG tidak dikenal. Hapus nilai SLUG…" |

Tambahan: bila target `deleted_at != null` → append warning "RM di trash — akan di-restore saat mode update".

### Mode upsert

| Kondisi                       | `mode: update`                                  | `mode: skip`                      |
| ----------------------------- | ----------------------------------------------- | --------------------------------- |
| SLUG row (existing)           | UPDATE fields + `deleted_at=NULL`               | Dilewati seluruhnya (`skipped++`) |
| BARCODE baru (no slug)        | INSERT → `created++`                            | INSERT → `created++`              |
| BARCODE exists, no slug       | UPDATE fields + `deleted_at=NULL` → `updated++` | DO NOTHING → `skipped++`          |
| Row invalid (`errors[]`)      | Dilewati worker                                 | Dilewati worker                   |
| Supplier CODE tidak ditemukan | warning saja, RM tetap diupsert                 | warning saja                      |

---

## 3. DTO / Schema (SSOT)

**File:** `src/modules/application/inventory/rm/import/import.schema.ts`

> Verbatim dari source (verified ✅ 2026-07-04).

```ts
import { z } from "zod";
import { sanitizeNumber } from "../../../lib/sanitize-number.js";

// ── Header map ────────────────────────────────────────────────────────────────
export const RM_IMPORT_HEADERS = {
    slug: "SLUG",
    barcode: "BARCODE",
    name: "MATERIAL NAME",
    category: "CATEGORY",
    unit: "UOM",
    moq: "MOQ",
    minStock: "MIN STOCK",
    leadTime: "LEAD TIME",
    supplier: "SUPPLIER",
    price: "PRICE",
} as const;

// ── Export constants ──────────────────────────────────────────────────────────
export const RM_EXPORT_DISPLAY_HEADERS = {
    currency: "CURRENCY",
    priceIdr: "PRICE IDR",
    updatedBy: "UPDATED BY",
} as const;

export const RM_EXPORT_ALL_HEADERS = {
    ...RM_IMPORT_HEADERS,
    ...RM_EXPORT_DISPLAY_HEADERS,
} as const;

// reason: Object.keys() widens to string[]; cast aman — RM_EXPORT_ALL_HEADERS adalah as-const object
export const RM_EXPORT_COLUMN_KEYS = Object.keys(
    RM_EXPORT_ALL_HEADERS,
) as Array<keyof typeof RM_EXPORT_ALL_HEADERS>;

export const RM_EXPORT_MAX_ROWS = 50_000;

// `sanitizeNumber` normalizes spreadsheet cells before strict numeric validation.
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
        z.number().min(0).default(0),
    ),
    [RM_IMPORT_HEADERS.minStock]: z.preprocess(
        sanitizeNumber,
        z.number().min(0).default(0),
    ),
    [RM_IMPORT_HEADERS.leadTime]: z.preprocess(
        sanitizeNumber,
        z.number().int().min(0).default(0),
    ),
    [RM_IMPORT_HEADERS.supplier]: z.preprocess(
        sanitizeString,
        z.string().max(15).optional(),
    ),
    [RM_IMPORT_HEADERS.price]: z.preprocess(
        sanitizeNumber,
        z.number().min(0).default(0),
    ),
});
export type RMImportRowDTO = z.input<typeof RMImportRowSchema>;

export const RequestExecuteRMImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
    mode: z.enum(["skip", "update"]).default("update"),
});
export type RequestExecuteRMImportDTO = z.input<
    typeof RequestExecuteRMImportSchema
>;

export const ParamRMImportSchema = z.object({
    import_id: z.string().min(1, "Import ID wajib dilampirkan"),
});
export type ParamRMImportDTO = z.infer<typeof ParamRMImportSchema>;

export const RMImportJobPayloadSchema = z.object({
    import_id: z.string().guid(),
    mode: z.enum(["skip", "update"]),
    actorEmail: z.string().email(),
});
export type RMImportJobPayload = z.infer<typeof RMImportJobPayloadSchema>;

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

export type RMImportPreviewRow = {
    slug: string | null;
    barcode: string;
    name: string;
    category: string;
    unit: string;
    min_buy: number;
    min_stock: number;
    lead_time: number;
    supplier: string | null;
    price: number;
    errors: string[];
    warnings: string[];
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

export type RMImportJobResult = {
    import_id: string;
    total: number;
    created: number;
    updated: number;
    skipped: number;
    restored: number;
    warnings: string[];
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

### Field table — CSV Headers

| Kolom CSV       | Key        | Wajib | Default | Notes                                                               |
| --------------- | ---------- | ----- | ------- | ------------------------------------------------------------------- |
| `SLUG`          | `slug`     | —     | `null`  | Write-once identity. Hadir di file export. Kosongkan untuk row baru |
| `BARCODE`       | `barcode`  | ✅    | —       | Max 50 char. Unique di DB                                           |
| `MATERIAL NAME` | `name`     | ✅    | —       | Max 255 char                                                        |
| `CATEGORY`      | `category` | ✅    | —       | `getOrCreateRMCategory`                                             |
| `UOM`           | `unit`     | ✅    | —       | `getOrCreateUnit`                                                   |
| `MOQ`           | `moq`      | —     | `0`     | → `supplier_materials.min_buy`                                      |
| `MIN STOCK`     | `minStock` | —     | `0`     | → `raw_materials.min_stock`                                         |
| `LEAD TIME`     | `leadTime` | —     | `0`     | → `supplier_materials.lead_time`                                    |
| `SUPPLIER`      | `supplier` | —     | `null`  | **Supplier CODE**, max 15 char. Lookup-only — tidak inline-create   |
| `PRICE`         | `price`    | —     | `0`     | → `supplier_materials.unit_price`                                   |

> **SUPPLIER:** Diisi dengan `supplier.code` (bukan nama). Tidak ditemukan → warning di worker, RM tetap diupsert. Soft-deleted → error di preview, baris jadi invalid.

### Field table — RMImportPreviewRow

| Field       | Type             | Notes                                                             |
| ----------- | ---------------- | ----------------------------------------------------------------- |
| `slug`      | `string \| null` | null jika baris tanpa SLUG (baru / match-by-barcode)              |
| `barcode`   | `string`         | Dari kolom BARCODE                                                |
| `name`      | `string`         | Dari kolom MATERIAL NAME                                          |
| `category`  | `string`         | Nama kategori (belum resolve ke ID)                               |
| `unit`      | `string`         | Nama unit (belum resolve ke ID)                                   |
| `min_buy`   | `number`         | Dari kolom MOQ                                                    |
| `min_stock` | `number`         | Dari kolom MIN STOCK                                              |
| `lead_time` | `number`         | Dari kolom LEAD TIME                                              |
| `supplier`  | `string \| null` | Supplier CODE atau null                                           |
| `price`     | `number`         | Harga per unit                                                    |
| `errors`    | `string[]`       | Row ini akan dilewati worker. Tidak kosong = invalid              |
| `warnings`  | `string[]`       | Informatif — row tetap diproses. Kosong = tidak ada intent notice |

### Field table — RMImportJobResult (saat state=completed)

| Field       | Type       | Notes                                           |
| ----------- | ---------- | ----------------------------------------------- |
| `import_id` | `string`   | UUID import session                             |
| `total`     | `number`   | Total baris cache                               |
| `created`   | `number`   | Baris baru di-insert                            |
| `updated`   | `number`   | Baris existing di-update                        |
| `skipped`   | `number`   | Baris di-skip (mode=skip atau P2002 chunk)      |
| `restored`  | `number`   | Baris restored dari soft-delete                 |
| `warnings`  | `string[]` | Max 100 pesan (supplier missing, RM dipulihkan) |

---

## 4. Routing

```ts
// import.route.ts — path relatif terhadap /api/app/inventory/rm/import
importRoute.post("/preview", requirePerm("inventory:rm:read"), previewHandler);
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
```

| Method | Path                         | Permission           | Body / Query                                  | Status  | Main errors                                                 |
| ------ | ---------------------------- | -------------------- | --------------------------------------------- | ------- | ----------------------------------------------------------- |
| POST   | `/import/preview`            | `inventory:rm:read`  | multipart `file` (CSV)                        | **201** | 400 (no file / empty / bad header / >10 000 rows), 401, 403 |
| GET    | `/import/preview/:import_id` | `inventory:rm:read`  | —                                             | 200     | 404 (cache expired), 401, 403                               |
| POST   | `/import/execute`            | `inventory:rm:write` | `{ import_id: uuid, mode: "skip"\|"update" }` | **202** | 400 (no cache / valid=0), 409 (lock), 422, 401, 403         |
| GET    | `/import/status/:import_id`  | `inventory:rm:read`  | —                                             | 200     | 404 (job not found), 401, 403                               |

> **Critical:** `rmRoute.route("/import", importRoute)` harus sebelum `rmRoute.get("/export", ...)` dan `rmRoute.get("/:slug", ...)`.

---

## 5. Database / Index

Tidak ada model atau migrasi baru. Import reuse model existing. Conflict keys:

| Index                                                         | Dipakai untuk                      |
| ------------------------------------------------------------- | ---------------------------------- |
| `raw_materials.barcode @unique`                               | Phase I: `ON CONFLICT (barcode)`   |
| `raw_materials.slug @unique`                                  | Phase U: `WHERE slug = v.slug`     |
| `raw_materials.deleted_at`                                    | Pre-select untuk detect restore    |
| `supplier_materials @@unique([supplier_id, raw_material_id])` | `ON CONFLICT` supplier_material    |
| `suppliers.code`                                              | Lookup supplier by CODE di worker  |
| `suppliers.deleted_at`                                        | Detect deleted supplier di preview |

---

## 6. Error Catalog

### HTTP errors

| HTTP | Kelas                  | Message                                                          | Trigger                                                                                                                                                 |
| ---- | ---------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400  | `BadRequestError`      | `"File CSV wajib dilampirkan dalam form-data dengan key 'file'"` | `body["file"]` tidak ada atau bukan `File`                                                                                                              |
| 400  | `BadRequestError`      | `"File kosong atau hanya berisi header"`                         | CSV ≤ 1 baris                                                                                                                                           |
| 400  | `BadRequestError`      | `"Header wajib '<X>' tidak ditemukan"`                           | Header BARCODE/MATERIAL NAME/CATEGORY/UOM tidak ada                                                                                                     |
| 413  | `PayloadTooLargeError` | `"Maksimal data import adalah 10000 baris"`                      | Non-empty rows > 10 000                                                                                                                                 |
| 400  | `BadRequestError`      | `"Data preview tidak valid atau sudah kadaluwarsa"`              | Cache hilang atau `valid <= 0` saat `execute()`                                                                                                         |
| 404  | `NotFoundError`        | `"Sesi import tidak ditemukan atau sudah kadaluwarsa"`           | `getPreview()`/`execute()` — cache hilang (TTL 300s expired) **atau** requester bukan pemilik sesi (`ImportCacheService` owner-check, sejak 2026-07-08) |
| 404  | `NotFoundError`        | `"Job import tidak ditemukan"`                                   | `getStatus()` — job tidak ada di queue **atau** `job.data.actorEmail` ≠ requester                                                                       |
| 409  | `ConflictError`        | `"Proses import sedang berjalan"`                                | Redis NX lock gagal (double-execute)                                                                                                                    |
| 422  | `ValidationError`      | _(Zod issues)_                                                   | `import_id` bukan UUID atau `mode` tidak valid                                                                                                          |
| 401  | —                      | —                                                                | Tidak ada Bearer token                                                                                                                                  |
| 403  | —                      | `"Permission required: inventory:rm:write/read"`                 | Tidak punya permission                                                                                                                                  |

### Row-level errors (dalam `rows[].errors[]`)

| Kondisi                  | Error message                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------------- |
| BARCODE kosong           | `"Barcode wajib diisi"`                                                                                 |
| MATERIAL NAME kosong     | `"Material name wajib diisi"`                                                                           |
| CATEGORY kosong          | `"Kategori wajib diisi"`                                                                                |
| UOM kosong               | `"UOM wajib diisi"`                                                                                     |
| SUPPLIER soft-deleted    | `"Supplier code \"<X>\" sudah dihapus, restore dulu via halaman Supplier"`                              |
| SUPPLIER tidak ada di DB | `"Supplier code \"<X>\" tidak ditemukan di sistem"`                                                     |
| SLUG tidak dikenal       | `"SLUG tidak dikenal. Hapus nilai SLUG di baris ini lalu upload ulang — sistem akan match by BARCODE."` |
| BARCODE dipakai RM lain  | `"BARCODE sudah dipakai RM lain"`                                                                       |
| BARCODE duplikat di file | `"BARCODE duplikat di file — baris lain memakai BARCODE yang sama"`                                     |

### Row-level warnings (dalam `rows[].warnings[]`)

| Kondisi                        | Warning message                                    |
| ------------------------------ | -------------------------------------------------- |
| SLUG empty + BARCODE ada di DB | `"Barcode sudah ada — akan di-update"`             |
| SLUG empty + BARCODE baru      | `"Barcode baru — akan di-create"`                  |
| Target `deleted_at != null`    | `"RM di trash — akan di-restore saat mode update"` |
| BARCODE berubah (case 4)       | `"BARCODE berubah dari <lama> ke <baru>"`          |

### Worker warnings (dalam `result.warnings[]`)

| Kondisi                       | Warning                                                        |
| ----------------------------- | -------------------------------------------------------------- |
| Supplier CODE tidak ditemukan | `"Supplier code \"<X>\" tidak ditemukan, diabaikan"`           |
| RM di-restore dari trash      | `"Raw material \"<barcode>\" dipulihkan dari trash"`           |
| P2002 per chunk               | `"Chunk <N> dilewati karena konflik unik — coba import ulang"` |

---

## 7. Testing

```bash
# Semua test import RM
bun test src/test/inventory/rm/import/

# Per file
bun test src/test/inventory/rm/import/import.service.test.ts
bun test src/test/inventory/rm/import/import.worker.test.ts
bun test src/test/inventory/rm/import/import.route.test.ts
```

### import.service.test.ts

| Suite                         | Test case                                   |
| ----------------------------- | ------------------------------------------- |
| `preview()`                   | File kosong → 400                           |
| `preview()`                   | Header wajib tidak ada → 400                |
| `preview()`                   | Rows > 10 000 → 413                         |
| `preview()`                   | Baris invalid → dihitung di `invalid`       |
| `preview()`                   | Semua valid → cache tersimpan               |
| `preview()`                   | Supplier aktif → baris valid                |
| `preview()`                   | Supplier unknown → baris invalid            |
| `preview()`                   | Supplier soft-deleted → baris invalid       |
| `preview()` — identity matrix | Case 1: barcode ada → warning               |
| `preview()` — identity matrix | Case 2: barcode baru → warning              |
| `preview()` — identity matrix | Case 3: slug+barcode match → tanpa warning  |
| `preview()` — identity matrix | Case 4: barcode berubah → warning           |
| `preview()` — identity matrix | Case 5: barcode dipakai RM lain → error     |
| `preview()` — identity matrix | Case 6: slug tidak dikenal → error          |
| `preview()` — identity matrix | Restore notice (deleted_at != null)         |
| `preview()` — dedup           | Barcode duplikat intra-file → kedua invalid |
| `preview()` — dedup           | Count valid/invalid dihitung SETELAH matrix |
| `execute()`                   | Happy path → lock + enqueue + return queued |
| `execute()`                   | Cache hilang → 400                          |
| `execute()`                   | Lock dobel → 409                            |
| `getPreview()`                | Cache ada → return rows                     |
| `getPreview()`                | Cache hilang → 404                          |
| `getStatus()`                 | Job ada → return DTO                        |
| `getStatus()`                 | Job hilang → 404                            |

### import.worker.test.ts (integration — hits real DB)

| Suite          | Test case                                             |
| -------------- | ----------------------------------------------------- |
| Cache guard    | Cache missing → throw                                 |
| Cache guard    | valid=0 → throw                                       |
| Two-phase      | Slug row → Phase U UPDATE                             |
| Two-phase      | No-slug row → Phase I INSERT                          |
| Two-phase      | `updated_by` = actorEmail                             |
| mode=skip      | Slug row dilewati, barcode baru tetap INSERT          |
| mode=skip      | existing barcode → DO NOTHING                         |
| DB integration | getOrCreate category + unit                           |
| DB integration | Soft-deleted RM → restored + `restored++`             |
| DB integration | Supplier not found → warning, RM tetap upsert         |
| DB integration | `is_preferred` reset → supplier import jadi preferred |

### import.route.test.ts

| Suite            | Test case             |
| ---------------- | --------------------- |
| POST /preview    | 201 happy path        |
| POST /preview    | 401 / 403             |
| POST /preview    | 400 wrong MIME type   |
| POST /preview    | 400 tanpa file        |
| GET /preview/:id | 200 / 404 / 401       |
| POST /execute    | 202 / 409 / 422 / 401 |
| GET /status/:id  | 200 / 401             |

---

## 8. Add-Feature Checklist

- [ ] Update `import.schema.ts` — tambah ke `RM_IMPORT_HEADERS` + `RMImportRowSchema`
- [ ] Tulis failing test (TDD) — service + worker jika ada DB
- [ ] Update service — preview parsing, matrix jika ada kolom identitas baru
- [ ] Update `bulk/bulk.upsert.ts` jika ada field baru di bulk INSERT/UPDATE
- [ ] `rtk tsc --noEmit` — zero errors
- [ ] `bun test src/test/inventory/rm/import/` — semua pass
- [ ] Update `frontend-integration.md`
- [ ] Update Postman collection

---

## 9. Cross-references

- [Global conventions](../../../../CONVENTIONS.md)
- [Error handling](../../../../ERROR_HANDLING.md)
- [Auth](../../../../AUTH.md)
- [RM parent module + Export](../README.md)
- [FG Import pattern](../../fg/import/README.md) — referensi arsitektur
- [Spec](../../../../superpowers/specs/2026-07-04-rm-import-sop-redesign-design.md)
- [Plan](../../../../superpowers/plans/2026-07-04-rm-import-sop-redesign.md)
- [Frontend integration](./frontend-integration.md)
- Postman: folder `Inventory > RM > Import`
