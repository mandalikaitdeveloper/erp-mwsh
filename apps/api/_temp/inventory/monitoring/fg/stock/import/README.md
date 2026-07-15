# Module: Inventory / Monitoring / FG Stock / Import

> **Status:** 🟢 **BE SELESAI (v1).** Kode di `api/src/modules/application/inventory/monitoring/fg/stock/import/` (route/controller/service/queue/worker/bulk) + worker `src/worker.ts` (`createFGStockImportWorker`) + reuse infra (`lib/get.file.ts`/`csv.ts`/`excel.ts`/`utils/import.cache.ts`, `config/queue.ts`) + test `api/src/test/inventory/monitoring/fg/stock/import/` (24 test hijau: 7 bulk + 8 service + 5 route + 4 worker, `tsc` bersih). Pipeline **async (BullMQ + Redis)**, di-mount `stock.route.ts` via `stockRoute.route("/import", importRoute)`. **FE belum** → `frontend-dev-flow`. Spec: [`../../../../../../superpowers/specs/2026-05-29-fg-rm-stock-import-design.md`](../../../../../../superpowers/specs/2026-05-29-fg-rm-stock-import-design.md). Referensi porting: `api_temp/src/module/application/rawmat/stock/import/` (pola, bukan schema).

**Base path**: `/api/app/inventory/monitoring/fg/stock/import` (mount: `fg/stock/stock.route.ts` → `stockRoute.route("/import", importRoute)`)
**Source**: `api/src/modules/application/inventory/monitoring/fg/stock/import/`
**Worker**: `api/src/worker.ts` → `createFGStockImportWorker()` (proses `bun src/worker.ts`)
**Tests**: `api/src/test/inventory/monitoring/fg/stock/import/{bulk,service,route,worker}.test.ts`
**Prisma model**: `FGStock`, `StockMovement (entity_type=FG)`, `FinishGood` (lookup), `StockLocation`+`Warehouse` (location validation)

Import massal **stok FG awal** per lokasi dari file **CSV/XLSX**. Semantik **SET (replace)**: qty di-overwrite ke nilai dari file, dan satu `StockMovement` (IN/OUT) di-rekam per row dengan delta != 0. Use case utama: stock opname / initial stock seeding ke lokasi baru.

> **Catatan khusus (baca sebelum integrasi):**
>
> 1. **SET, bukan ADD.** Qty di file = qty final di stok lokasi tersebut. Untuk top-up incremental, pakai `POST /stock/adjust` (per row).
> 2. **Async, bukan sinkron.** `execute` mengembalikan **202** + `jobId`; hasil nyata didapat lewat polling `GET /status/:import_id`. FE harus implement wizard preview→execute→poll.
> 3. **Redis cache + ganda lock.** Preview disimpan di Redis (`fg:stock:import:<id>`, TTL 300s; diperpanjang 30 menit saat worker jalan). `execute` ambil lock NX 60s per `import_id` → tolak **409** bila dobel. Worker juga ambil lock NX 120s per `location_id` → mencegah dua import paralel ke lokasi sama (anti-TOCTOU ledger).
> 4. **`location_id` di execute (1 lokasi per import).** Tidak ada kolom lokasi di file. Validasi: `kind="WAREHOUSE" + warehouse_type="FINISH_GOODS"` ATAU `kind="OUTLET"`. RM warehouse / lokasi terhapus tolak 400/404.
> 5. **SELECT FOR UPDATE.** Bulk apply membaca current qty dengan row-lock di dalam `$transaction` → guard race vs `POST /stock/adjust` manual yang berjalan bersamaan.
> 6. **Dedup last wins.** Bila `FG CODE` muncul dua kali di file, nilai terakhir yang dipakai (satu movement saja).
> 7. **Integer qty.** FG `qty` = `Int`. Zod schema reject decimal (gunakan `.int()`).
> 8. **Auth:** request endpoint protected (Bearer + ACTIVE, gate diwarisi). Worker jalan tanpa context request → mutasi tidak ber-`logActivity` per-baris; `execute` mencatat enqueue.

---

## 1. Scope & Fitur

| Fitur             | Endpoint                                                               | Catatan                                                                                                             |
| :---------------- | :--------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------ |
| Preview upload    | `POST /api/app/inventory/monitoring/fg/stock/import/preview`           | multipart CSV/XLSX → parse + validasi master → cache → **201** `{import_id,total,valid,invalid}`                    |
| Ambil preview     | `GET /api/app/inventory/monitoring/fg/stock/import/preview/:import_id` | rows ter-cache + meta (`name`) untuk ditinjau (+ errors per baris)                                                  |
| Execute (enqueue) | `POST /api/app/inventory/monitoring/fg/stock/import/execute`           | `{import_id, location_id}` → validate location → lock + enqueue BullMQ → **202** `{import_id,jobId,state:"queued"}` |
| Status job        | `GET /api/app/inventory/monitoring/fg/stock/import/status/:import_id`  | state/progress (+ result `{applied,unchanged,skipped,warnings}`/failedReason)                                       |

### Out of scope

- **Mode ADD (delta).** Hanya SET. Untuk delta per row gunakan `POST /stock/adjust`.
- **Multi-lokasi dalam 1 file.** Satu execute = satu `location_id`.
- **Template download** — FE generate dari `FG_STOCK_IMPORT_HEADERS`.
- **Rollback parsial.** Single `$transaction` per job; gagal di tengah = seluruh job rollback. Retry job idempoten karena SET semantic + dedup.

---

## 2. Arsitektur & Flow

### Layer map

```text
┌─ stock.route.ts → stockRoute.route("/import", importRoute) ────────────┐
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
│  logActivity(c, "CREATE", "Import FG stock #<id> → location#<id>")     │
└───────────────────────┬─────────────────────────────────────────────────┘
                        ▼
┌─ import.service.ts ───────────────────────────────────────────────────┐
│  preview: parseRow (Zod) → batch lookup FinishGood.code               │
│           → ImportCacheService.save (Redis 300s)                       │
│  execute: acquire Redis NX lock (60s) → validate cache + location_id  │
│           → enqueueFGStockImport(BullMQ)                              │
│  status:  job.getState + getReturnValue (release lock di terminal)     │
└───────────────────────┬─────────────────────────────────────────────────┘
                        ▼
┌─ queue/fg-stock-import.worker.ts ─────────────────────────────────────┐
│  processFGStockImportJob: extend cache TTL → location lock NX (120s)  │
│  → applyFGStockImport → remove cache + release locks                  │
└───────────────────────┬─────────────────────────────────────────────────┘
                        ▼
┌─ bulk/fg-stock.bulk.ts ───────────────────────────────────────────────┐
│  $transaction:                                                         │
│   1. findMany FinishGood WHERE code IN (uniqueCodes) AND deleted=null │
│   2. dedup by code (last wins) → Map<code, qty>                        │
│   3. SELECT qty FROM fg_stocks WHERE (fg_id, location_id) FOR UPDATE  │
│   4. compute delta per row → push movement (skip if delta==0)         │
│   5. createMany StockMovement                                          │
│   6. raw unnest+ON CONFLICT upsert fg_stocks                          │
└───────────────────────┬─────────────────────────────────────────────────┘
                        ▼
              Prisma → PostgreSQL
```

### Mermaid: full lifecycle

```mermaid
sequenceDiagram
    autonumber
    actor FE as Frontend
    participant R as import.route
    participant C as import.controller
    participant S as import.service
    participant Q as BullMQ Queue (Redis)
    participant W as fg-stock-import.worker
    participant B as fg-stock.bulk
    participant DB as Prisma/PG
    participant CACHE as Redis Cache

    FE->>R: POST /preview (multipart file)
    R->>C: previewHandler
    C->>S: importService.preview(rows)
    S->>DB: finishGood.findMany WHERE code IN (...) AND deleted_at=null
    S->>CACHE: save fg:stock:import:<id> (TTL 300s)
    S-->>C: { import_id, total, valid, invalid }
    C-->>FE: 201 { data: {...} }

    FE->>R: GET /preview/:import_id
    R->>C: getPreviewHandler → svc.getPreview(id) → CACHE.get
    C-->>FE: 200 { rows, total, valid, invalid, createdAt }

    FE->>R: POST /execute { import_id, location_id }
    R->>C: validate("json") → executeHandler
    C->>S: importService.execute(id, loc, email)
    S->>CACHE: SET NX fg:stock:import:lock:<id> EX 60
    S->>CACHE: GET fg:stock:import:<id> → payload
    S->>DB: stockLocation.findUnique(loc, include: warehouse)
    Note over S: validate kind=OUTLET OR (WAREHOUSE+FINISH_GOODS)
    S->>Q: enqueueFGStockImport({ import_id, location_id, userEmail })
    S-->>C: { import_id, jobId, state: "queued" }
    C->>DB: logActivity CREATE
    C-->>FE: 202 { data: {...} }

    Q-->>W: pick up job
    W->>CACHE: EXTEND TTL fg:stock:import:<id> to 30m
    W->>CACHE: SET NX fg:stock:import:loc:<location_id> EX 120
    W->>B: applyFGStockImport(rows, loc, email)
    B->>DB: BEGIN TX
    B->>DB: findMany FinishGood WHERE code IN (...) → codeToId
    B->>DB: SELECT qty FROM fg_stocks WHERE (fg_id, loc) FOR UPDATE
    B->>DB: createMany StockMovement
    B->>DB: INSERT fg_stocks ... ON CONFLICT DO UPDATE
    B->>DB: COMMIT
    B-->>W: { applied, unchanged, skipped, warnings }
    W->>CACHE: DEL fg:stock:import:<id>
    W->>CACHE: DEL fg:stock:import:lock:<id>
    W->>CACHE: DEL fg:stock:import:loc:<location_id>
    W-->>Q: job.complete(result)

    FE->>R: GET /status/:import_id (poll)
    R->>C: getStatusHandler → svc.getStatus(id) → Q.getJob
    C-->>FE: 200 { state, progress, result }
```

---

## 3. DTO / Schema (SSOT)

**Source**: `api/src/modules/application/inventory/monitoring/fg/stock/import/import.schema.ts`.

### 3.1 Header file CSV/XLSX

```ts
export const FG_STOCK_IMPORT_HEADERS = {
    code: "FG CODE",
    qty: "CURRENT STOCK",
} as const;
```

CSV header line: `FG CODE,CURRENT STOCK`. Order header bebas asal nama kolom match.

### 3.2 `FGStockImportRowSchema` (per-row parse)

```ts
const sanitizeNumber = (val: unknown): number => {
    if (val === "" || val === null || val === undefined) return 0;
    if (typeof val === "number") return val;
    if (typeof val === "string") {
        const cleaned = val.replace(/[,\s]/g, "").trim();
        const num = Number(cleaned);
        return Number.isNaN(num) ? 0 : num;
    }
    return Number(val);
};

export const FGStockImportRowSchema = z.object({
    [FG_STOCK_IMPORT_HEADERS.code]: z
        .string()
        .min(1, "FG code wajib diisi")
        .max(50),
    [FG_STOCK_IMPORT_HEADERS.qty]: z.preprocess(
        sanitizeNumber,
        z.coerce.number().int("Qty harus integer").min(0, "Qty harus >= 0"),
    ),
});
```

| Field (header)  | Tipe Zod                                                 | Required | Constraint    | Catatan                                         |
| :-------------- | :------------------------------------------------------- | :------- | :------------ | :---------------------------------------------- |
| `FG CODE`       | `z.string()`                                             | ✅       | min 1, max 50 | Match `FinishGood.code`                         |
| `CURRENT STOCK` | `z.preprocess(sanitize, z.coerce.number().int().min(0))` | ✅       | integer ≥ 0   | Decimal/string angka di-coerce; non-numeric → 0 |

### 3.3 `RequestExecuteFGStockImportSchema`

```ts
export const RequestExecuteFGStockImportSchema = z.object({
    import_id: z.string().guid("Import ID tidak valid"),
    location_id: z.number().int().positive(),
});

export type RequestExecuteFGStockImportDTO = z.infer<
    typeof RequestExecuteFGStockImportSchema
>;
```

| Field         | Tipe                  | Required | Catatan                                                                 |
| :------------ | :-------------------- | :------- | :---------------------------------------------------------------------- |
| `import_id`   | `string` (UUID v4)    | ✅       | Dari response `/preview`.                                               |
| `location_id` | `number` int positive | ✅       | StockLocation aktif; kind=WAREHOUSE/FINISH_GOODS atau OUTLET. RM → 400. |

### 3.4 `FGStockImportPreviewDTO` (item dalam `rows[]` response `GET /preview/:id`)

```ts
export type FGStockImportPreviewDTO = {
    code: string;
    name: string; // dari FinishGood.name; "" kalau master miss
    qty: number;
    errors: string[]; // [] kalau valid; non-empty kalau ada validasi gagal
};
```

### 3.5 `ResponseFGStockImportDTO` (response `POST /preview`)

```ts
export type ResponseFGStockImportDTO = {
    import_id: string;
    total: number;
    valid: number;
    invalid: number;
};
```

### 3.6 `ResponseEnqueueFGStockImportDTO` (response `POST /execute`)

```ts
export type ResponseEnqueueFGStockImportDTO = {
    import_id: string;
    jobId: string; // = import_id (jobId idempoten)
    state: "queued";
};
```

### 3.7 `FGStockImportJobResult` (returnvalue worker, masuk ke `status.result`)

```ts
export type FGStockImportJobResult = {
    import_id: string;
    total: number; // # baris valid yang diproses worker (= cache.valid)
    applied: number; // delta != 0; movement dibuat
    unchanged: number; // delta == 0; tidak ada movement
    skipped: number; // master FG hilang antara preview→execute (race)
    warnings: string[]; // list pesan diagnostik (max 100)
};
```

### 3.8 `ResponseFGStockImportStatusDTO` (response `GET /status/:id`)

```ts
export type ImportJobState =
    | "queued"
    | "active"
    | "completed"
    | "failed"
    | "delayed"
    | "waiting-children"
    | "prioritized"
    | "unknown";

export type ResponseFGStockImportStatusDTO = {
    import_id: string;
    state: ImportJobState;
    progress: number; // 0..100
    result?: FGStockImportJobResult; // hanya kalau state=completed
    failedReason?: string; // hanya kalau state=failed
    attemptsMade?: number; // hanya kalau state=failed
};
```

---

## 4. Routing

Semua endpoint terproteksi `authMiddleware + requireActive` (warisi dari `app.routes.ts`).

| #   | Method | Path                  | Body / Param                        | Status  | Error utama                            |
| :-- | :----- | :-------------------- | :---------------------------------- | :-----: | :------------------------------------- |
| 1   | POST   | `/preview`            | multipart `file` (CSV/XLSX)         | **201** | 400 (bad file type), 413 (>5000 baris) |
| 2   | GET    | `/preview/:import_id` | `import_id` param                   | **200** | 404 (cache expired)                    |
| 3   | POST   | `/execute`            | `RequestExecuteFGStockImportSchema` | **202** | 400/404/409 (lihat §6)                 |
| 4   | GET    | `/status/:import_id`  | `import_id` param                   | **200** | 404 (job tidak ada)                    |

> Status response shape (envelope) → [`../../../../../../CONVENTIONS.md`](../../../../../../CONVENTIONS.md). Error envelope → [`../../../../../../ERROR_HANDLING.md`](../../../../../../ERROR_HANDLING.md). Auth header → [`../../../../../../AUTH.md`](../../../../../../AUTH.md).

---

## 5. Database / Index

Reuse model existing (`backend-database`):

```prisma
model FGStock {
  id          Int      @id @default(autoincrement())
  fg_id       Int
  location_id Int
  qty         Int      @default(0)
  updated_at  DateTime @updatedAt

  fg       FinishGood    @relation(fields: [fg_id], references: [id], onDelete: Cascade)
  location StockLocation @relation(fields: [location_id], references: [id], onDelete: Cascade)

  @@unique([fg_id, location_id])
  @@index([location_id])
  @@index([fg_id])
  @@map("fg_stocks")
}

model StockMovement {
  id               Int                @id @default(autoincrement())
  entity_type      MovementEntityType // FG | RM
  entity_id        Int
  location_id      Int
  type             MovementType       // IN | OUT | CORRECTION
  qty              Decimal            @db.Decimal(18, 2)
  qty_before       Decimal            @db.Decimal(18, 2)
  qty_after        Decimal            @db.Decimal(18, 2)
  reason           String             @db.VarChar(255)
  correction_of_id Int?
  created_by       String             @db.VarChar(100)
  created_at       DateTime           @default(now())

  @@index([entity_type, entity_id])
  @@index([entity_type, entity_id, created_at])
  @@index([location_id])
  @@map("stock_movements")
}
```

**Index usage worker:**

- `FGStock @@unique([fg_id, location_id])` → upsert `ON CONFLICT` target.
- `FGStock @@index([fg_id])` → batch `SELECT FOR UPDATE WHERE fg_id IN (...)`.
- `StockMovement @@index([entity_type, entity_id])` → log + reverse lookup.

**Raw SQL bulk upsert:**

```sql
INSERT INTO "fg_stocks" (fg_id, location_id, qty, updated_at)
SELECT unnest($1::int[]), $2::int, unnest($3::int[]), now() AT TIME ZONE 'UTC'
ON CONFLICT (fg_id, location_id) DO UPDATE SET
    qty = EXCLUDED.qty,
    updated_at = now() AT TIME ZONE 'UTC';
```

Tidak ada migration baru — semua model sudah ada dari fitur stock monitoring.

---

## 6. Error catalog

| HTTP | Pesan                                                  | Trigger                                                              | Sumber                             |
| :--- | :----------------------------------------------------- | :------------------------------------------------------------------- | :--------------------------------- |
| 400  | `Validation Error` (envelope)                          | Zod fail pada `RequestExecuteFGStockImportSchema`                    | `validate("json", ...)` middleware |
| 400  | `Tipe file tidak didukung — hanya CSV / XLSX`          | `GetUploadedFile`                                                    | `lib/get.file.ts`                  |
| 400  | `Ukuran file melebihi batas 10MB`                      | `GetUploadedFile`                                                    | `lib/get.file.ts`                  |
| 400  | `Import session tidak ditemukan atau sudah kadaluarsa` | Cache miss saat `execute` (TTL 300s lewat)                           | `import.service.ts:145`            |
| 400  | `Tidak ada baris valid untuk diimport`                 | `cache.valid === 0` saat execute                                     | `import.service.ts:148`            |
| 400  | `Lokasi bukan WH FG atau Outlet`                       | `location.kind === "WAREHOUSE" && warehouse_type !== "FINISH_GOODS"` | `import.service.ts:161`            |
| 400  | `Import ID wajib dilampirkan`                          | Path param kosong (defensive)                                        | `import.controller.ts`             |
| 404  | `Lokasi tidak ditemukan`                               | `location_id` miss / `deleted_at` set                                | `import.service.ts:156`            |
| 404  | `Import job tidak ditemukan`                           | `BullMQ.getJob(import_id)` null                                      | `import.service.ts:173`            |
| 404  | `Import preview tidak ditemukan atau sudah kadaluarsa` | Cache miss saat `getPreview`                                         | `import.service.ts:190`            |
| 409  | `Import sedang diproses, coba lagi sebentar`           | Redis NX lock per-import_id sudah dipakai                            | `import.service.ts:139`            |
| 413  | `File melebihi batas maksimum 5000 baris`              | `rows.length > MAX_ROWS` (5000)                                      | `import.controller.ts`             |

**Worker-side errors** (tidak HTTP, masuk ke `status.failedReason`):

- `"Import session tidak ditemukan atau sudah kadaluarsa"` — cache TTL expired sebelum worker pick up
- `"Tidak ada baris valid untuk diimport"` — semua row error (race vs preview)
- `"Lokasi sedang diimport oleh job lain, coba lagi sebentar"` — location lock contention

---

## 7. Testing

**Lokasi:** `api/src/test/inventory/monitoring/fg/stock/import/`

| File              | Test | Suite                                                                                                                                     |
| :---------------- | :--: | :---------------------------------------------------------------------------------------------------------------------------------------- |
| `bulk.test.ts`    |  7   | `applyFGStockImport` — SET semantics, delta=0, OUT, dedup, missing master, no-stock upsert, empty input                                   |
| `service.test.ts` |  8   | `preview`/`getPreview` valid-invalid + 404, `execute` validate location (404/400 RM), enqueue, dobel 409, valid=0 400, import_id miss 400 |
| `route.test.ts`   |  5   | HTTP via `app.request()`: 401 unauth, 201 preview, 202 execute, 400 validation, 200 getPreview                                            |
| `worker.test.ts`  |  4   | `processFGStockImportJob` — end-to-end, round-trip (re-import → unchanged), invalid-only throws, partial valid                            |

**Perintah:** `rtk bun test src/test/inventory/monitoring/fg/stock/import/` — 24 tests, ~1s.

---

## 8. Checklist tambah fitur / perubahan

- [ ] Update `import.schema.ts` (Zod) + DTO type → propagasi ke service/controller
- [ ] TDD: tambah test di `bulk.test.ts` / `service.test.ts` / `worker.test.ts` sesuai layer
- [ ] Cek index baru (jika query SELECT FOR UPDATE pattern berubah) → `backend-database`
- [ ] Update doc ini (§3 schema + §6 error catalog verbatim)
- [ ] Update FE mirror di [`./frontend-integration.md`](./frontend-integration.md) §1
- [ ] Update Postman: `docs/postman/erp-mandalika.postman_collection.json` folder `FG Stock > Import`
- [ ] `rtk bunx tsc --noEmit` clean
- [ ] `rtk bun test src/test/inventory/monitoring/fg/stock/import/` hijau

---

## 9. Activity log

`POST /execute` sukses men-trigger:

```ts
{
  activity:    "CREATE",
  description: `Import FG stock #<import_id> → location#<location_id>`,
  email:       <user.email>,
}
```

Worker tidak menulis log per-baris (jalan di luar context request).

---

## 10. Referensi silang

- Konvensi global: [`../../../../../../CONVENTIONS.md`](../../../../../../CONVENTIONS.md) · [`../../../../../../ERROR_HANDLING.md`](../../../../../../ERROR_HANDLING.md) · [`../../../../../../AUTH.md`](../../../../../../AUTH.md) · [`../../../../../../DATABASE.md`](../../../../../../DATABASE.md)
- Sibling import: [`../../../rm/stock/import/README.md`](../../../rm/stock/import/README.md) (pola identik, header `BARCODE`, qty Decimal, lokasi WH RM only)
- Parent scope (Stock + Movement): [`../../README.md`](../../README.md)
- Master FG: [`../../../../fg/README.md`](../../../../fg/README.md)
- Master import RM (untuk pola BullMQ): [`../../../../rm/import/README.md`](../../../../rm/import/README.md)
- Spec: [`../../../../../../superpowers/specs/2026-05-29-fg-rm-stock-import-design.md`](../../../../../../superpowers/specs/2026-05-29-fg-rm-stock-import-design.md)
- Plan: [`../../../../../../superpowers/plans/2026-05-29-fg-rm-stock-import.md`](../../../../../../superpowers/plans/2026-05-29-fg-rm-stock-import.md)
- Kontrak FE: [`./frontend-integration.md`](./frontend-integration.md)
