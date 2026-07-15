# Module: Inventory / FG / Import

> **Status:** ✅ **BACKEND IMPLEMENTED.** Kode di `api/src/modules/application/inventory/fg/import/` (route/controller/service/queue/worker/bulk) + worker `src/worker.ts` (`createFGImportWorker`) + reuse infra (`lib/get.file.ts`/`csv.ts`/`excel.ts`/`utils/import.cache.ts`, `config/queue.ts`) + test `api/src/test/inventory/fg/import/` (14 test hijau: 8 worker + 6 service, `tsc` bersih). Pipeline **async (BullMQ + Redis)**, di-mount `fg.route.ts` via `fgRoute.route("/import", importRoute)`. **FE belum** → `frontend-dev-flow`. Spec: [`../../../../superpowers/specs/2026-05-26-fg-import-design.md`](../../../../superpowers/specs/2026-05-26-fg-import-design.md). Referensi porting: `api_temp/src/module/application/inventory/fg/import/`.

**Base path**: `/api/app/inventory/fg/import` (di-mount `fg.route.ts` via `fgRoute.route("/import", importRoute)`)
**Source (rencana)**: `api/src/modules/application/inventory/fg/import/`
**Worker (rencana)**: `api/src/worker.ts` → `createFGImportWorker()` (**proses terpisah** `bun src/worker.ts`)
**Tests (rencana)**: `api/src/test/inventory/fg/import/*.test.ts`
**Prisma model**: `FinishGood`, `FinishGoodType`, `FinishGoodSize` (bulk upsert single-table + inline-create master)

Import massal Finished Goods dari file **CSV/XLSX**. Alur **3 langkah async**: upload→preview (validasi per-baris), tinjau, lalu execute (enqueue BullMQ) + poll status. Pemrosesan berat (getOrCreate master type/size + bulk upsert chunked) dijalankan **worker terpisah** agar request HTTP tidak nge-block.

> **Catatan khusus (baca sebelum integrasi):**
>
> 1. **Async, bukan sinkron.** `execute` mengembalikan **202** + `jobId`; hasil nyata didapat lewat polling `GET /status/:import_id`. FE harus implement wizard preview→execute→poll.
> 2. **Redis cache + lock.** Preview disimpan di Redis (`fg:import:<id>`, TTL 300s; diperpanjang 30 menit saat worker jalan). `execute` ambil lock `NX` 60s → tolak **409** bila dobel.
> 3. **Mode konflik dipilih klien.** Body `execute` punya `mode: "skip" | "update"` (default **`update`**). `update` = upsert `ON CONFLICT (code) DO UPDATE`; `skip` = hanya insert code baru (existing dilewati & dihitung `skipped`).
> 4. **Restore-from-trash + warning.** Pada `mode=update`, baris yang menimpa FG ter-trash (`deleted_at` terisi) akan **dipulihkan** (`deleted_at=NULL`) dan dicatat sebagai warning di hasil job (`restored` + `warnings[]`).
> 5. **`status` FG tidak diimport.** Baris baru default `PENDING`; baris ter-update **mempertahankan status lama** (kolom `status` tidak ikut di-`SET`).
> 6. **Bulk via raw SQL.** Worker pakai `Prisma.sql` + `ON CONFLICT` (bukan ORM per-baris) untuk performa. Single-table (`finish_goods`) — FG tidak punya join table seperti RM `supplier_materials`.
> 7. **Auth:** request endpoint protected (Bearer + ACTIVE, gate diwarisi). Worker jalan tanpa context request → mutasi tidak ber-`logActivity` per-baris; `execute` mencatat enqueue.

---

## 1. Scope & Fitur

| Fitur             | Endpoint                                              | Catatan                                                                                   |
| :---------------- | :---------------------------------------------------- | :---------------------------------------------------------------------------------------- |
| Preview upload    | `POST /api/app/inventory/fg/import/preview`           | multipart CSV/XLSX → parse + validasi → cache → **201** `{import_id,total,valid,invalid}` |
| Ambil preview     | `GET /api/app/inventory/fg/import/preview/:import_id` | rows ter-cache untuk ditinjau (+ errors per baris)                                        |
| Execute (enqueue) | `POST /api/app/inventory/fg/import/execute`           | `{import_id, mode?}` → lock + enqueue BullMQ → **202** `{import_id,jobId,state:"queued"}` |
| Status job        | `GET /api/app/inventory/fg/import/status/:import_id`  | state/progress (+ result `{created,updated,skipped,restored,warnings}`/failedReason)      |

### Out of scope

- **Penulisan DB sinkron** — semua via worker async.
- **Rollback parsial** — chunk yang sudah commit tidak di-rollback bila chunk lain gagal (retry job ulang dari awal; upsert idempoten by code).
- **Preview-time impact tagging** (NEW/WILL_UPDATE/WILL_RESTORE) — deteksi konflik/trash terjadi di **worker** (Approach A); bisa ditambah nanti bila FE butuh.
- **Template download** — FE generate dari `FG_IMPORT_HEADERS` (atau pakai hasil export FG).

---

## 2. Arsitektur & Flow

### Layer map

```text
┌─ fg.route.ts → fgRoute.route("/import", importRoute)  (sebelum /:id) ──┐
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
│  execute: acquireLock(NX,60s) → cek cache valid>0 → enqueueFGImport(id,mode)│
│  getStatus: fgImportQueue.getJob → state/progress; release lock terminal│
│  getPreview: ImportCacheService.get                                     │
└───────┬───────────────────────────────────────────────┬─────────────────┘
        ▼ (enqueue)                                       ▼ (read cache/job)
   BullMQ queue (fg-import)  ◄── Redis ──►  ImportCacheService
        │
        ▼  worker (proses terpisah, src/worker.ts)
┌─ queue/fg-import.worker.ts → processFGImportJob ──────────────────────┐
│  ambil cache → dedupe code → kumpulkan type/size unik                  │
│  $tx getOrCreate masters (getOrCreateSlug + getOrCreateSize)           │
│  chunk(500): pre-scan existing(code,deleted_at) → bulkUpsertFinishGoods │
│  klasifikasi created/updated/skipped/restored + warnings               │
│  job.updateProgress(pct) → hapus cache + release lock → return {result} │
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
    S->>R: cache rows (fg:import:<id>, 300s)
    C-->>FE: 201 {import_id,total,valid,invalid}

    FE->>C: GET /preview/:import_id
    C->>S: getPreview → R
    C-->>FE: 200 {rows[] + errors}

    FE->>C: POST /execute {import_id, mode}
    C->>S: execute
    S->>R: SET lock NX 60s
    alt lock gagal
        S-->>C: 409 "Import sedang diproses"
    else
        S->>Q: enqueueFGImport(import_id, mode) jobId=import_id
        C-->>FE: 202 {jobId,state:"queued"}
    end

    Q-->>W: job
    W->>R: ambil cache + perpanjang TTL 30m
    W->>DB: $tx getOrCreate types/sizes
    loop chunk 500
        W->>DB: pre-scan existing(code,deleted_at)
        W->>DB: bulkUpsertFinishGoods (skip|update, restore deleted_at)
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

**Source (rencana)**: `api/src/modules/application/inventory/fg/import/import.schema.ts`.

> Enum: `import { GENDER } from "../../../../../generated/prisma/enums.js";`

### 3.1 Header + row schema (verbatim rancangan)

```ts
export const FG_IMPORT_HEADERS = {
    code: "CODE",
    name: "NAME",
    type: "TYPE",
    gender: "GENDER",
    size: "SIZE",
    distribution: "DISTRIBUTION %",
    safety: "SAFETY %",
    zValue: "Z VALUE",
    leadTime: "LEAD TIME",
} as const;

// sanitizeNumber: "" / null / undefined → fallback; buang "%, ,\s"; NaN → fallback.
// sanitizeString: trim; "" → undefined.
export const FGImportRowSchema = z.object({
    [FG_IMPORT_HEADERS.code]: z
        .string()
        .min(1, "Code wajib diisi")
        .regex(/^\S+$/, "Code tidak boleh mengandung spasi"),
    [FG_IMPORT_HEADERS.name]: z
        .string()
        .min(5, "Nama minimal 5 karakter")
        .max(100),
    [FG_IMPORT_HEADERS.type]: z.preprocess(
        sanitizeString,
        z.string().max(100).optional(),
    ),
    [FG_IMPORT_HEADERS.gender]: z.preprocess(
        sanitizeString,
        z.string().max(20).optional(),
    ),
    [FG_IMPORT_HEADERS.size]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().int().min(1, "Ukuran minimal 1"),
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
        z.coerce.number().min(0).optional().default(1.65),
    ),
    [FG_IMPORT_HEADERS.leadTime]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().int().min(1).optional().default(14),
    ),
});

export const RequestExecuteFGImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
    mode: z.enum(["skip", "update"]).optional().default("update"),
});
export type RequestExecuteFGImportDTO = z.infer<
    typeof RequestExecuteFGImportSchema
>;
```

| Kolom (header file) | Wajib | Default | Catatan                                            |
| :------------------ | :---- | :------ | :------------------------------------------------- |
| `CODE`              | ✅    | —       | unik; key dedupe + `ON CONFLICT`                   |
| `NAME`              | ✅    | —       | 5–100 char                                         |
| `TYPE`              | ❌    | —       | nama; inline getOrCreate `FinishGoodType` (slug)   |
| `GENDER`            | ❌    | UNISEX  | `woman/women`→WOMEN, `man/men`→MEN, lainnya→UNISEX |
| `SIZE`              | ✅    | —       | int ≥1; inline getOrCreate `FinishGoodSize`        |
| `DISTRIBUTION %`    | ❌    | 0       | → `finish_goods.distribution_percentage`           |
| `SAFETY %`          | ❌    | 0       | → `finish_goods.safety_percentage`                 |
| `Z VALUE`           | ❌    | 1.65    | → `finish_goods.z_value`                           |
| `LEAD TIME`         | ❌    | 14      | int; → `finish_goods.lead_time`                    |

### 3.2 Response DTO (verbatim rancangan)

```ts
export type FGImportPreviewDTO = {
    code: string;
    name: string;
    gender: GENDER;
    size: number;
    type: string | null;
    distribution_percentage: number;
    safety_percentage: number;
    z_value: number;
    lead_time: number;
    errors: string[];
};
export type ResponseFGImportDTO = {
    import_id: string;
    total: number;
    valid: number;
    invalid: number;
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
    warnings: string[]; // di-cap 100 pertama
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

> Baris invalid: `errors[]` berisi pesan Zod; baris dengan `errors.length>0` dihitung `invalid` dan **dilewati** worker.

---

## 4. Routing

Semua protected (Bearer + ACTIVE, gate diwarisi via `fg.route.ts`).

> **Status code (match controller):** preview = **201**, execute = **202** (enqueue async), getPreview/status = **200**.

| #   | Method | Path                                      | Body / Query                | Resp (status)                          | Error utama                  |
| :-- | :----- | :---------------------------------------- | :-------------------------- | :------------------------------------- | :--------------------------- |
| 1   | POST   | `/inventory/fg/import/preview`            | multipart `file`            | `ResponseFGImportDTO` (**201**)        | 413 too many rows / 400 file |
| 2   | GET    | `/inventory/fg/import/preview/:import_id` | —                           | `{…, rows[], createdAt}` (**200**)     | 404 expired                  |
| 3   | POST   | `/inventory/fg/import/execute`            | `RequestExecuteFGImportDTO` | `ResponseEnqueueFGImportDTO` (**202**) | 400 / 409 lock               |
| 4   | GET    | `/inventory/fg/import/status/:import_id`  | —                           | `ResponseFGImportStatusDTO` (**200**)  | 404 job                      |

> **Urutan registrasi:** `import.route.ts` mendaftarkan `/preview/:import_id` & `/preview` & `/execute` & `/status/:import_id`; `fg.route.ts` mount `fgRoute.route("/import", importRoute)` **sebelum** `/:id`.

**Header klien:** `Authorization: Bearer <accessToken>` (semua); preview pakai **multipart/form-data** (field `file`), execute pakai `application/json`.

---

## 5. Database / Index

Tidak ada model/migration baru — memakai `FinishGood`/`FinishGoodType`/`FinishGoodSize` (dari `inventory_fg_init`). Worker pakai **raw SQL** (`Prisma.sql` + `ON CONFLICT`):

- `finish_goods`:
    - **mode=update** → `ON CONFLICT (code) DO UPDATE SET name, gender, type_id, size_id, z_value, lead_time, distribution_percentage, safety_percentage, updated_at=NOW(), deleted_at=NULL`. Kolom `status` **tidak** di-`SET` (status lama dipertahankan; baris baru default `PENDING`).
    - **mode=skip** → `ON CONFLICT (code) DO NOTHING`.
- Master inline: `getOrCreateSlug(tx.finishGoodType, name)` (slug), `getOrCreateSize(tx, size)` (size unik) — keduanya atomic upsert.

Index yang dimanfaatkan: `finish_goods.code @unique`, `finish_good_types.slug @unique`, `finish_good_sizes.size @unique`, `finish_goods @@index([deleted_at])`. Chunk 500 dalam `$transaction(maxWait 60s, timeout 120s)`.

---

## 6. Error catalog

| HTTP    | Class             | Message                                                  | Trigger                                                        |
| :------ | :---------------- | :------------------------------------------------------- | :------------------------------------------------------------- |
| 400     | `ValidationError` | `"Validation failed"` + issues                           | `execute` body gagal (`import_id` bukan uuid / `mode` invalid) |
| 400     | `ApiError(400)`   | `"Import ID wajib dilampirkan"`                          | param `import_id` kosong (status/getPreview)                   |
| 400     | `ApiError(400)`   | `"Import session tidak ditemukan atau sudah kadaluarsa"` | `execute` cache hilang                                         |
| 400     | `ApiError(400)`   | `"Tidak ada baris valid untuk diimport"`                 | `execute` `valid<=0`                                           |
| 409     | `ApiError(409)`   | `"Import sedang diproses, coba lagi sebentar"`           | lock `NX` gagal                                                |
| 413     | `ApiError(413)`   | `` `File melebihi batas maksimum ${MAX_ROWS} baris` ``   | rows > `MAX_ROWS` (5000)                                       |
| 404     | `ApiError(404)`   | `"Import job tidak ditemukan"`                           | `getStatus` job tak ada                                        |
| 404     | `ApiError(404)`   | `"Import preview tidak ditemukan atau sudah kadaluarsa"` | `getPreview` cache hilang                                      |
| 401/403 | —                 | auth gate                                                | tanpa Bearer / non-ACTIVE                                      |

> Validasi file (mime/ukuran): `GetUploadedFile` → 400/413 (mis. `MAX_FILE_SIZE` 10MB, hanya CSV/XLSX). Worker error (job): tertangkap BullMQ → `state:"failed"` + `failedReason` (retry 3× exponential backoff 5s). Pesan verbatim **TBD saat implementasi** <!-- verify: samakan dgn rm/import setelah kode ditulis -->.

---

## 7. Testing (rencana)

**Lokasi:** `api/src/test/inventory/fg/import/{import.service,import.worker}.test.ts`. Pakai `bun test` + Redis (queue test `test-fg-import`).

**Cakupan minimum:**

- `preview`: hitung total/valid/invalid; baris invalid → `errors[]`; cache tersimpan.
- `getPreview`: ambil rows; expired → 404.
- `execute`: lock + enqueue (jobId=import_id, bawa `mode`); cache hilang → 400; `valid<=0` → 400; lock dobel → 409; `mode` default `update`.
- `getStatus`: map state BullMQ → `ImportJobState`; job tak ada → 404.
- `processFGImportJob` **dipanggil langsung** (tanpa worker E2E): getOrCreate type/size, bulk upsert `finish_goods`, dedupe code, idempoten (import dua kali → update bukan duplikat).
    - **mode=skip**: code existing dilewati, `skipped` benar, hanya `created` untuk code baru.
    - **mode=update**: code existing ditimpa, `updated` benar.
    - **restore-from-trash**: code yang match FG ter-trash → `deleted_at` di-clear, `restored`++ & `warnings[]` terisi.
    - batas chunk (>500 baris).
- **Penting:** tutup queue/worker (`queue.close()`) di `afterAll` agar test tidak hang; bersihkan key Redis (`flushRedis`).

```bash
cd api && bun test src/test/inventory/fg/import
```

---

## 8. Checklist tambah fitur

- [ ] Update `import.schema.ts` (header/row/execute) + DTO; jaga diff FE = 0.
- [ ] TDD: test service + worker dulu, lalu implementasi.
- [ ] Tidak ada migration baru (reuse model FG); kalau header export FG berubah → sinkronkan round-trip.
- [ ] Update doc ini + `frontend-integration.md` + baris index modul.
- [ ] `rtk tsc --noEmit` bersih; `bun test src/test/inventory/fg/import` hijau.
- [ ] Postman folder `Inventory → FG → Import` lengkap.

---

## 9. Activity log

| Operasi           | `activity` | `description`                                           |
| :---------------- | :--------- | :------------------------------------------------------ |
| execute (enqueue) | `CREATE`   | `` `Import FG enqueued #${import_id} (mode=${mode})` `` |

> Mutasi data nyata terjadi di **worker** (tanpa request context) → tidak ber-`logActivity` per baris. Hanya enqueue yang dicatat di controller.

---

## 10. Referensi silang

- **Frontend integration:** [`./frontend-integration.md`](./frontend-integration.md) · **TODO:** [`./TODO.md`](./TODO.md)
- **Parent FG:** [`../README.md`](../README.md) · [Size](../size/README.md) · [Type](../type/README.md)
- **SOP acuan (implemented):** [`../../rm/import/README.md`](../../rm/import/README.md)
- **Module index:** [`../../README.md`](../../README.md)
- **Konvensi global:** [`../../../../CONVENTIONS.md`](../../../../CONVENTIONS.md) · [`../../../../ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md) · [`../../../../AUTH.md`](../../../../AUTH.md) · [`../../../../DATABASE.md`](../../../../DATABASE.md)
- **Spec desain:** [`../../../../superpowers/specs/2026-05-26-fg-import-design.md`](../../../../superpowers/specs/2026-05-26-fg-import-design.md)
- **Skill:** `backend-import-pipeline`, `backend-dev-flow`, `backend-export-csv` (round-trip), `backend-testing`, `module-documentation`.
- **Arsitektur referensi (porting):** `api_temp/src/module/application/inventory/fg/import/`.
