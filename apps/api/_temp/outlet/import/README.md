# Module: Outlet / Import

> **Status:** ✅ **BACKEND IMPLEMENTED.** Pipeline async (BullMQ + Redis) di `api/src/modules/application/outlet/import/` (route/controller/service/queue/worker/bulk) + worker `src/worker.ts` (`createOutletImportWorker`) + test `api/src/test/outlet/import/`. Long-format CSV (1 baris = 1 pasangan outlet↔supply). **FE belum** → `frontend-dev-flow`. Spec: [`../../../superpowers/specs/2026-05-29-outlet-import-design.md`](../../../superpowers/specs/2026-05-29-outlet-import-design.md).

**Base path:** `/api/app/outlet/import` (mounted di `outlet.route.ts` SEBELUM `/:id`)
**Source:** `api/src/modules/application/outlet/import/`
**Worker:** `api/src/worker.ts` → `createOutletImportWorker()` (proses terpisah `bun src/worker.ts`)
**Tests:** `api/src/test/outlet/import/*.test.ts`
**Prisma model:** `StockLocation` (parent, `kind=OUTLET`) + `Outlet` child + junction `OutletWarehouse`

Import massal outlet dari file **CSV/XLSX** dengan **long format** — 1 baris = 1 pasangan `(outlet_code, supply_warehouse_code)`. Alur **3 langkah async**: upload→preview (group + validate), tinjau, lalu execute (enqueue BullMQ) + poll status. Pemrosesan berat (bulk upsert StockLocation + Outlet + junction replace) dijalankan **worker terpisah**.

> **Catatan khusus (baca sebelum integrasi):**
>
> 1. **Long format**: 1 outlet bisa muncul banyak baris (1 per supply warehouse). Metadata (NAME/TYPE/PHONE) ambil dari **baris pertama** outlet; baris lanjutan boleh kosong (inherit) atau wajib sama.
> 2. **Async, bukan sinkron.** `execute` → **202** + `jobId`; hasil via polling `GET /status/:import_id`.
> 3. **Redis cache + lock.** Preview disimpan `outlet:import:<id>` (TTL 300s; diperpanjang 30 menit saat worker jalan). `execute` ambil lock `NX` 60s → tolak **409** bila dobel.
> 4. **Mode konflik klien.** Body `execute` punya `mode: "skip" | "update"` (default `update`). `update` = upsert + restore-from-trash + junction replace; `skip` = hanya insert outlet baru.
> 5. **Restore-from-trash + warning.** Mode `update` pada outlet ter-trash → `deleted_at=NULL` + `restored++` + `warnings[]`.
> 6. **Bulk via raw SQL.** Worker pakai `Prisma.sql` 3-step: `stock_locations` → `outlets` child → junction `outlet_warehouses` (delete + insert per outlet).
> 7. **Code collision guard.** CODE outlet yang nyangkut Warehouse aktif → error baris (skip group, bukan abort job).

---

## 1. Scope & Fitur

| Fitur             | Endpoint                                        | Catatan                                                                                           |
| :---------------- | :---------------------------------------------- | :------------------------------------------------------------------------------------------------ |
| Preview upload    | `POST /api/app/outlet/import/preview`           | multipart CSV/XLSX → group by CODE + validate → cache → **201** `{import_id,total,valid,invalid}` |
| Ambil preview     | `GET /api/app/outlet/import/preview/:import_id` | rows + errors per group                                                                           |
| Execute (enqueue) | `POST /api/app/outlet/import/execute`           | `{import_id, mode?}` → lock + enqueue → **202** `{import_id,jobId,state:"queued"}`                |
| Status job        | `GET /api/app/outlet/import/status/:import_id`  | state/progress + result `{created,updated,skipped,restored,warnings}`                             |

### Out of scope

- **Import `LocationAddress`** — admin lengkapi via UI edit outlet.
- **Rollback parsial** — retry job ulang dari awal (upsert idempoten by `code`).
- **Preview-time tagging NEW/UPDATE/RESTORE** — klasifikasi terjadi di worker.
- **Template download** — FE generate dari `OUTLET_IMPORT_HEADERS`.

---

## 2. Arsitektur & Flow

### Layer map

```text
┌─ outlet/outlet.route.ts ───────────────────────────────────────────┐
│  outletRoute.route("/import", importRoute)  SEBELUM "/:id"          │
│  gate authMiddleware + requireActive diwarisi                       │
└──────────────────────┬──────────────────────────────────────────────┘
                       ▼
┌─ outlet/import/import.route.ts ───────────────────────────────────┐
│  POST /preview (multipart) · GET /preview/:id                       │
│  POST /execute (json) · GET /status/:id                             │
└──────────────────────┬──────────────────────────────────────────────┘
                       ▼
┌─ outlet/import/import.controller.ts ──────────────────────────────┐
│  GetUploadedFile(c) → ParseCSV / ParseXLSX → importService.*        │
│  preview→201 · execute→202 · getPreview/status→200                  │
└──────────────────────┬──────────────────────────────────────────────┘
                       ▼
┌─ outlet/import/import.service.ts ─────────────────────────────────┐
│  preview: parse rows → group by CODE → validate (Zod + warehouse    │
│           lookup) → cache outlet:import:<id> (300s Redis)           │
│  execute: lock NX 60s → cek cache.valid>0 → enqueue BullMQ          │
│  getStatus: BullMQ getJob → state/progress/result                   │
│  getPreview: ImportCacheService.get                                  │
└──────┬─────────────────────────────────────────────┬────────────────┘
       ▼ (enqueue)                                    ▼ (read)
   BullMQ outlet-import  ◄── Redis ──►  ImportCacheService
       │
       ▼  worker (proses terpisah, src/worker.ts)
┌─ queue/outlet-import.worker.ts → processOutletImportJob ──────────┐
│  ambil cache (TTL diperpanjang 30m)                                 │
│  dedupe CODE, build warehouse code→id map (1× query)               │
│  chunk(200 outlet) → bulkUpsertOutlets:                              │
│    1. INSERT/UPSERT stock_locations (kind=OUTLET, restore deleted_at)│
│    2. INSERT/UPSERT outlets child (outlet_type, phone)              │
│    3. DELETE outlet_warehouses WHERE outlet_location_id IN (...)    │
│       INSERT outlet_warehouses (priority by order)                  │
│  klasifikasi created/updated/skipped/restored + warnings            │
│  job.updateProgress(pct) → hapus cache + release lock → return      │
└──────────────────────────────────────────────────────────────────────┘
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
    S->>S: group rows by CODE
    S->>S: validate per group (Zod + warehouse lookup)
    S->>R: cache outlet:import:<id> (TTL 300s)
    C-->>FE: 201 {import_id,total,valid,invalid}

    FE->>C: GET /preview/:id
    C->>S: getPreview → R
    C-->>FE: 200 {rows[]+errors}

    FE->>C: POST /execute {import_id, mode}
    C->>S: execute
    S->>R: SET lock NX 60s
    alt lock gagal
        S-->>C: 409 "Import sedang diproses"
    else
        S->>Q: enqueueOutletImport(id, mode) jobId=id
        C-->>FE: 202 {jobId,state:"queued"}
    end

    Q-->>W: job
    W->>R: ambil cache + perpanjang TTL 30m
    W->>DB: build warehouse code→id map (1× query)
    loop chunk 200 outlet
        W->>DB: $tx bulkUpsertOutlets (locations + child + junction replace)
        W->>Q: job.updateProgress(pct)
    end
    W->>R: hapus cache + release lock

    loop poll
        FE->>C: GET /status/:id
        C->>S: getStatus → Q.getJob
        C-->>FE: 200 {state,progress,result?/failedReason?}
    end
```

---

## 3. DTO / Schema (SSOT)

**Source:** `api/src/modules/application/outlet/import/import.schema.ts`.

> Enum: `import { OutletType } from "../../../../generated/prisma/enums.js";`

### 3.1 Header + row schema (verbatim)

```ts
import { z } from "zod";
import { OutletType } from "../../../../generated/prisma/enums.js";

const sanitizeString = (val: unknown): string | undefined => {
    if (val === null || val === undefined) return undefined;
    const str = String(val).trim();
    return str === "" ? undefined : str;
};

export const OUTLET_IMPORT_HEADERS = {
    code: "CODE",
    name: "NAME",
    type: "TYPE",
    phone: "PHONE",
    supplyCode: "SUPPLY_WAREHOUSE_CODE",
} as const;

export const OutletImportRowSchema = z.object({
    [OUTLET_IMPORT_HEADERS.code]: z
        .string()
        .min(1, "CODE wajib diisi")
        .max(50, "CODE maksimal 50 karakter")
        .regex(/^\S+$/, "CODE tidak boleh mengandung spasi"),
    [OUTLET_IMPORT_HEADERS.name]: z.preprocess(
        sanitizeString,
        z.string().min(2, "NAME minimal 2 karakter").max(100).optional(),
    ),
    [OUTLET_IMPORT_HEADERS.type]: z.preprocess(
        sanitizeString,
        z.string().max(20).optional(),
    ),
    [OUTLET_IMPORT_HEADERS.phone]: z.preprocess(
        sanitizeString,
        z.string().max(20, "PHONE maksimal 20 karakter").optional(),
    ),
    [OUTLET_IMPORT_HEADERS.supplyCode]: z
        .string()
        .min(1, "SUPPLY_WAREHOUSE_CODE wajib diisi")
        .max(50, "SUPPLY_WAREHOUSE_CODE maksimal 50 karakter"),
});

export const RequestExecuteOutletImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
    mode: z.enum(["skip", "update"]).optional().default("update"),
});
export type RequestExecuteOutletImportDTO = z.infer<
    typeof RequestExecuteOutletImportSchema
>;
export type OutletImportMode = "skip" | "update";
```

**Catatan long-format:** `OutletImportRowSchema` memvalidasi **satu baris CSV**. Grouping by CODE dan validasi konsistensi NAME/TYPE/PHONE antar-baris dilakukan `importService.preview()` setelah Zod per-baris.

| Kolom (header file)     | Wajib            | Tipe                      | Catatan                                                             |
| :---------------------- | :--------------- | :------------------------ | :------------------------------------------------------------------ |
| `CODE`                  | ✅               | string ≤50, no-space      | Outlet code. Boleh berulang di baris berikut untuk supply tambahan. |
| `NAME`                  | ✅ baris pertama | string 2–100              | Wajib di baris pertama; baris lanjut kosong=inherit, beda=error.    |
| `TYPE`                  | ❌               | `RETAIL`/`ONLINE`/`POPUP` | Default `RETAIL` (case-insensitive). Konsistensi sama dgn NAME.     |
| `PHONE`                 | ❌               | string ≤20                | Optional. Konsistensi sama dgn NAME.                                |
| `SUPPLY_WAREHOUSE_CODE` | ✅               | string ≤50                | Kode Warehouse FG existing. Order = priority (first row = 1).       |

### 3.2 Response DTO (verbatim)

```ts
export type OutletImportRow = z.infer<typeof OutletImportRowSchema>;

// Hasil grouping (1 entri per outlet CODE) — disimpan di cache + dipakai worker.
export type OutletImportPreviewDTO = {
    code: string;
    name: string;
    type: OutletType;
    phone: string | null;
    supply_warehouse_codes: string[]; // urut by priority (idx+1)
    errors: string[]; // non-empty = invalid
};

export type ResponseOutletImportDTO = {
    import_id: string;
    total: number;
    valid: number;
    invalid: number;
};

export type ResponseEnqueueOutletImportDTO = {
    import_id: string;
    jobId: string;
    state: "queued";
};

export type OutletImportJobState =
    | "queued"
    | "active"
    | "completed"
    | "failed"
    | "delayed"
    | "waiting-children"
    | "prioritized"
    | "unknown";

export type OutletImportJobResult = {
    import_id: string;
    total: number;
    created: number;
    updated: number;
    skipped: number;
    restored: number;
    warnings: string[];
};

export type ResponseOutletImportStatusDTO = {
    import_id: string;
    state: OutletImportJobState;
    progress: number;
    result?: OutletImportJobResult;
    failedReason?: string;
    attemptsMade?: number;
};
```

> Baris invalid: `errors[]` berisi pesan Zod + pesan group-level; baris dengan `errors.length>0` dihitung `invalid` dan **dilewati** worker.

---

## 4. Routing

Semua protected (Bearer + ACTIVE, gate diwarisi dari `app.routes.ts`).

> **Status code (match controller):** preview = **201**, execute = **202** (enqueue async), getPreview/status = **200**.

| #   | Method | Path                                | Body / Query                    | Resp (status)                              | Error utama                  |
| :-- | :----- | :---------------------------------- | :------------------------------ | :----------------------------------------- | :--------------------------- |
| 1   | POST   | `/outlet/import/preview`            | multipart `file`                | `ResponseOutletImportDTO` (**201**)        | 413 too many rows / 400 file |
| 2   | GET    | `/outlet/import/preview/:import_id` | —                               | `{…, rows[], createdAt}` (**200**)         | 404 expired                  |
| 3   | POST   | `/outlet/import/execute`            | `RequestExecuteOutletImportDTO` | `ResponseEnqueueOutletImportDTO` (**202**) | 400 / 409 lock               |
| 4   | GET    | `/outlet/import/status/:import_id`  | —                               | `ResponseOutletImportStatusDTO` (**200**)  | 404 job                      |

> **Urutan registrasi:** `import.route.ts` mendaftarkan `/preview/:import_id` & `/preview` & `/execute` & `/status/:import_id`; `outlet.route.ts` mount `outletRoute.route("/import", importRoute)` **sebelum** `/:id`.

**Header klien:** `Authorization: Bearer <accessToken>` (semua); preview pakai **multipart/form-data** (field `file`), execute pakai `application/json`.

---

## 5. Database / Index

Tidak ada model atau migration baru — import memakai skema outlet v2 yang sudah ada. Worker pakai **raw SQL** (`Prisma.sql`) untuk performa bulk:

```prisma
enum LocationKind {
  WAREHOUSE
  OUTLET
}

model StockLocation {
  id         Int          @id @default(autoincrement())
  code       String       @unique @db.VarChar(50)   // conflict target utama
  name       String       @db.VarChar(100)
  kind       LocationKind
  created_at DateTime     @default(now())
  updated_at DateTime     @updatedAt
  deleted_at DateTime?

  outlet    Outlet?
  outlet_supply_routes      OutletWarehouse[] @relation("OutletSupplyOutlet")
  warehouse_supply_provided OutletWarehouse[] @relation("OutletSupplyWarehouse")

  @@index([kind])
  @@index([deleted_at])
  @@index([kind, deleted_at])
  @@map("stock_locations")
}

enum OutletType {
  RETAIL
  ONLINE
  POPUP
}

model Outlet {
  location_id Int        @id
  outlet_type OutletType @default(RETAIL)
  phone       String?    @db.VarChar(20)

  location StockLocation @relation(fields: [location_id], references: [id], onDelete: Cascade)

  @@index([outlet_type])
  @@map("outlets")
}

model OutletWarehouse {
  id                    Int      @id @default(autoincrement())
  outlet_location_id    Int
  warehouse_location_id Int
  priority              Int      @default(1)
  created_at            DateTime @default(now())
  updated_at            DateTime @updatedAt

  outlet    StockLocation @relation("OutletSupplyOutlet",    fields: [outlet_location_id],    references: [id], onDelete: Cascade)
  warehouse StockLocation @relation("OutletSupplyWarehouse", fields: [warehouse_location_id], references: [id], onDelete: Cascade)

  @@unique([outlet_location_id, warehouse_location_id])
  @@index([outlet_location_id, priority])
  @@index([warehouse_location_id])
  @@map("outlet_warehouses")
}
```

**Target raw SQL (3-step per chunk):**

1. **`stock_locations`** — `ON CONFLICT (code) DO UPDATE … WHERE kind='OUTLET'` (mode=update) / `DO NOTHING` (mode=skip). Conflict target: `code @unique`. Kolom `kind` enum `"LocationKind"`. `WHERE kind='OUTLET'` cegah accidentally overwrite row WAREHOUSE (defense-in-depth).
2. **`outlets`** — `ON CONFLICT (location_id) DO UPDATE SET outlet_type, phone`. Conflict target: `location_id @id`.
3. **`outlet_warehouses`** — `DELETE … WHERE outlet_location_id IN (...)` lalu `INSERT … ON CONFLICT (outlet_location_id, warehouse_location_id) DO NOTHING`. Conflict target: `@@unique([outlet_location_id, warehouse_location_id])`. Enum `"OutletType"` di kolom `outlet_type`.

Chunk size 200 outlet dalam `$transaction({ maxWait: 60_000, timeout: 120_000 })`. Progress 0–5% (parse+dedup) → 5–20% (warehouse map) → 20–100% (chunk linear).

---

## 6. Error catalog

| HTTP    | Class             | Message                                                  | Trigger                                                        |
| :------ | :---------------- | :------------------------------------------------------- | :------------------------------------------------------------- |
| 400     | `ValidationError` | `"Validation failed"` + issues                           | `execute` body gagal (`import_id` bukan uuid / `mode` invalid) |
| 400     | `ApiError(400)`   | `"Import ID wajib dilampirkan"`                          | param `import_id` kosong (status/getPreview)                   |
| 400     | `ApiError(400)`   | `"Import session tidak ditemukan atau sudah kadaluarsa"` | `execute` cache hilang                                         |
| 400     | `ApiError(400)`   | `"Tidak ada baris valid untuk diimport"`                 | `execute` `valid<=0`                                           |
| 409     | `ApiError(409)`   | `"Import sedang diproses, coba lagi sebentar"`           | lock `NX` gagal                                                |
| 413     | `ApiError(413)`   | `` `File melebihi batas maksimum 5000 baris` ``          | rows > `MAX_ROWS` (5000)                                       |
| 404     | `ApiError(404)`   | `"Import job tidak ditemukan"`                           | `getStatus` job tak ada                                        |
| 404     | `ApiError(404)`   | `"Import preview tidak ditemukan atau sudah kadaluarsa"` | `getPreview` cache hilang                                      |
| 401/403 | —                 | auth gate                                                | tanpa Bearer / non-ACTIVE                                      |

Error baris (group-level) di preview response (`errors[]`):

- `CODE wajib diisi` / `CODE tidak boleh mengandung spasi`
- `NAME wajib diisi (baris pertama outlet "X")`
- `Outlet "X" baris ke-N: NAME/TYPE/PHONE berbeda dari baris pertama`
- `TYPE "Z" invalid (RETAIL/ONLINE/POPUP)`
- `Outlet "X" tidak punya supply warehouse` / `… punya lebih dari 20 warehouse supply`
- `Warehouse code "Y" tidak ditemukan` / `Warehouse "Y" sudah dihapus (trash)` / `Warehouse "Y" bukan tipe FINISH_GOODS`
- `CODE "X" sudah dipakai warehouse`

---

## 7. Testing

Lokasi: `api/src/test/outlet/import/{import.service,import.worker}.test.ts`. Pakai `bun test` + Redis (queue test `test-outlet-import`).

**Cakupan minimum:**

- `preview`: hitung total/valid/invalid; group multi-row jadi 1 entri; NAME inherit baris pertama; konflik NAME/TYPE/PHONE → error; TYPE invalid → error; >20 supply → error; supply duplikat → dedup; warehouse tidak ditemukan → error; CODE kolisi warehouse → error; cache tersimpan.
- `getPreview`: ambil rows; expired → 404.
- `execute`: lock + enqueue (jobId=import_id, bawa `mode`); cache hilang → 400; `valid<=0` → 400; lock dobel → 409; `mode` default `update`.
- `getStatus`: map state BullMQ → `OutletImportJobState`; job tak ada → 404.
- `processOutletImportJob` **dipanggil langsung** (tanpa worker E2E): bulk upsert `stock_locations`+`outlets`+`outlet_warehouses`, dedupe code, idempoten.
    - **mode=skip**: outlet existing dilewati, `skipped` benar, hanya `created` untuk outlet baru.
    - **mode=update**: outlet existing ditimpa + junction replace, `updated` benar.
    - **restore-from-trash**: outlet ter-trash → `deleted_at` di-clear, `restored++` + `warnings[]`.
    - **chunking**: >200 outlet → multiple chunk; progress monotonic.
- **Penting:** tutup queue/worker (`queue.close()`) di `afterAll`; bersihkan Redis (`flushRedis`).

```bash
cd api && bun test src/test/outlet/import
```

---

## 8. Checklist tambah fitur

- [ ] Update `import.schema.ts` (header/row/execute) + DTO; jaga diff FE = 0.
- [ ] TDD: test service + worker dulu, lalu implementasi.
- [ ] Tidak ada migration baru (reuse model v2 outlet); kalau header export berubah → round-trip sinkronkan.
- [ ] Update doc ini + `frontend-integration.md` + parent outlet README + Postman.
- [ ] `rtk tsc --noEmit` bersih; `bun test src/test/outlet/import` hijau.
- [ ] Postman folder `Outlet → Import` lengkap (4 request).

---

## 9. Activity log

| Operasi           | `activity` | `description`                                               |
| :---------------- | :--------- | :---------------------------------------------------------- |
| execute (enqueue) | `CREATE`   | `` `Import Outlet enqueued #${import_id} (mode=${mode})` `` |

> Mutasi data nyata terjadi di **worker** (tanpa request context) → tidak ber-`logActivity` per baris. Hanya enqueue yang dicatat di controller.

---

## 10. Referensi silang

- **Frontend integration:** [`./frontend-integration.md`](./frontend-integration.md) · **TODO:** [`./TODO.md`](./TODO.md)
- **Parent Outlet:** [`../README.md`](../README.md)
- **SOP acuan (FG import):** [`../../inventory/fg/import/README.md`](../../inventory/fg/import/README.md)
- **Module index:** [`../../../README.md`](../../../README.md)
- **Konvensi global:** [`../../../CONVENTIONS.md`](../../../CONVENTIONS.md) · [`../../../ERROR_HANDLING.md`](../../../ERROR_HANDLING.md) · [`../../../AUTH.md`](../../../AUTH.md) · [`../../../DATABASE.md`](../../../DATABASE.md)
- **Spec desain:** [`../../../superpowers/specs/2026-05-29-outlet-import-design.md`](../../../superpowers/specs/2026-05-29-outlet-import-design.md)
- **Skill:** `backend-import-pipeline`, `backend-dev-flow`, `backend-export-csv` (round-trip), `backend-testing`, `module-documentation`.
