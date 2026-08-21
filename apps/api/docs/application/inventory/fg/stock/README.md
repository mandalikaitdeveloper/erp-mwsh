# Inventory: FG Stock Monitoring

## 0. Meta

|                   |                                                                        |
| ----------------- | ---------------------------------------------------------------------- |
| **Base path**     | `/api/app/inventory/fg/stock`                                          |
| **Source**        | `src/modules/application/inventory/fg/stock/`                          |
| **Tests**         | `src/test/inventory/fg/stock/`                                         |
| **Prisma models** | `FGStock`, `StockMovement` (polymorphic, shared with RM)               |
| **Spec**          | `docs/superpowers/specs/2026-07-16-fg-rm-stock-monitoring-design.md`   |
| **Plan**          | `docs/superpowers/plans/2026-07-16-fg-rm-stock-monitoring.md`          |
| **Import spec**   | `docs/superpowers/specs/2026-07-20-fg-rm-stock-import-design.md`       |
| **Import plan**   | `docs/superpowers/plans/2026-07-20-fg-rm-stock-import.md`              |
| **Parent module** | [`docs/application/inventory/fg/README.md`](../README.md)              |

Stock monitoring untuk Finish Goods: list stok pivot per lokasi (Warehouse FINISH_GOODS + Outlet), summary total, dan manual adjust IN/OUT. Backup sebelum modul Stock Opname (SO) tersedia. Lazy-seed: row `FGStock` dibuat saat first adjust `IN` — tidak ada seeding batch.

---

## 1. Scope & Features

### Dalam scope

| Feature                  | Endpoint         |
| ------------------------- | ---------------- |
| List stok pivot per lokasi | `GET /`           |
| Summary total FG           | `GET /summary`    |
| Adjust manual FG (IN/OUT)  | `POST /adjust`    |
| Import stok CSV (preview)  | `POST /import/preview` |
| Fetch cached preview rows  | `GET /import/preview/:import_id` |
| Import stok CSV (execute, async BullMQ) | `POST /import/execute` |
| Poll job status             | `GET /import/status/:import_id` |

### Di luar scope (fase ini)

- Movement history (list + correction) — stock card
- Stock Opname (SO) — modul terpisah, `ref_type=WAREHOUSE_COUNT` di `StockMovement`
- Stock transfer — modul `inventory/transfer`
- Goods receipt — modul `inventory/gr`
- POS sales (Outlet FG OUT) — kontrak future
- Low-stock alert / threshold notification
- Sort by `total` qty — computed pivot value, bukan kolom DB (lihat §3 catatan `sortBy`)

---

## 2. Architecture & Flow

```
GET / (list)
    └─ stock.service.ts list()
           ├─ location_id? → pre-resolve fg_id yang punya FGStock di lokasi tsb
           ├─ Promise.all([finishGood.findMany, finishGood.count])  — GetPagination
           ├─ fGStock.findMany({ fg_id: IN [...] })                 — batch, no N+1
           └─ pivot JS: locations[] per FG + total sum

POST /adjust
    └─ stock.service.ts adjust()
           └─ prisma.$transaction
                  ├─ validasi lokasi (WH type FINISH_GOODS atau Outlet, deleted_at null)
                  ├─ validasi FG (deleted_at null)
                  ├─ SELECT qty, qty_before FROM fg_stocks WHERE fg_id=? AND location_id=? FOR UPDATE
                  │      (row lock — cegah lost-update pada 2 adjust bersamaan)
                  ├─ create StockMovement (ledger immutable)
                  └─ upsert FGStock (create: lazy seed / update: qty baru)
```

```mermaid
sequenceDiagram
    actor FE
    participant Route as stock.route.ts
    participant Ctrl as stock.controller.ts
    participant Svc as stock.service.ts
    participant DB as Postgres

    FE->>Route: POST /inventory/fg/stock/adjust
    Route->>Ctrl: adjustHandler
    Ctrl->>Svc: adjust(body, actorEmail)
    Svc->>DB: BEGIN $transaction
    Svc->>DB: validate location + FG
    Svc->>DB: SELECT ... FOR UPDATE (row lock fg_stocks)
    Svc->>DB: INSERT stock_movements
    Svc->>DB: UPSERT fg_stocks
    DB-->>Svc: COMMIT
    Svc-->>Ctrl: { fg_code, location_code, qty, qty_before, movement_id }
    Ctrl->>Ctrl: logActivity("Stock FG <fg_code> @<location_code>: IN/OUT qty (reason)")
    Ctrl-->>FE: 201 { data }
```

### Import Pipeline (BullMQ) — SET semantics, multi-location per file

Mengikuti `backend-import-pipeline` SOP. Kolom identitas: `CODE` (match `FinishGood.code`). File mengizinkan banyak baris per lokasi berbeda dalam satu upload (kolom `LOCATION`). Qty di file = **SET/replace** (nilai final), bukan delta — delta dihitung server-side saat bulk upsert. `reason` di-hardcode server-side: `"Stock Opname <Month> <Year>"` (Indonesia locale, ditentukan saat job dieksekusi, bukan saat preview).

```
POST /import/preview (multipart file)
    └─ import.service.ts preview()
           ├─ ParseCSV(buffer) → validasi header CODE/LOCATION/QTY
           ├─ MAX_ROWS = 5000 → 413 PayloadTooLargeError bila lebih
           ├─ FGStockImportRowSchema.safeParse per baris (skip-per-baris, tidak all-or-nothing)
           ├─ batch lookup: FinishGood.code IN [...], Warehouse (type FINISH_GOODS), Outlet
           ├─ cache payload { rows, total, valid, invalid } ke Redis (ImportCacheService, TTL 300s default)
           └─ 201 { import_id, total, valid, invalid }

GET /import/preview/:import_id → 200 cached rows (utk tabel preview FE) / 404 kadaluarsa

POST /import/execute { import_id }
    └─ import.service.ts execute()
           ├─ Redis SET NX lock (EX 1800) → 409 bila sudah ada proses berjalan
           ├─ re-check cache masih valid → 400 bila tidak
           └─ enqueue BullMQ job (jobId = import_id, idempotent double-click) → 202 { jobId, state: "queued" }

Worker (fg-stock-import.worker.ts, concurrency 1)
    ├─ extendTTL cache ke 1800s (SEBELUM read — hindari race cache expired sebelum lock)
    ├─ re-resolve CODE→fg_id & LOCATION→location_id (fresh lookup — master data bisa berubah antara preview↔execute)
    └─ bulk/bulk.upsert.ts applyFGStockImport() — per (fg_id, location_id) group:
           prisma.$transaction
               ├─ SELECT qty FROM fg_stocks WHERE fg_id=? AND location_id=? FOR UPDATE (row lock)
               ├─ delta = targetQty - currentQty
               ├─ delta === 0 → unchanged++ (tanpa StockMovement)
               ├─ delta ≠ 0 → create StockMovement + upsert FGStock
               └─ catch P2002 (lazy-seed race) → skipped++ + warnings.push(...)

GET /import/status/:import_id → 200 { state, progress, result? } (poll, job state dari BullMQ)
```

```mermaid
sequenceDiagram
    actor FE
    participant Route as import.route.ts
    participant Svc as import.service.ts
    participant Redis
    participant Queue as BullMQ
    participant Worker as fg-stock-import.worker.ts
    participant DB as Postgres

    FE->>Route: POST /import/preview (multipart CSV)
    Route->>Svc: preview(buffer, ownerEmail)
    Svc->>Svc: parse + Zod validate per row (skip-per-row)
    Svc->>Redis: ImportCacheService.save(rows, TTL 300s)
    Svc-->>FE: 201 { import_id, total, valid, invalid }

    FE->>Route: POST /import/execute { import_id }
    Route->>Svc: execute(import_id, actorEmail)
    Svc->>Redis: SET NX lock (EX 1800)
    Svc->>Queue: enqueue(jobId=import_id)
    Svc-->>FE: 202 { jobId, state: "queued" }

    Worker->>Redis: extendTTL(1800) then get(cache)
    Worker->>DB: re-resolve CODE/LOCATION → id (fresh lookup)
    loop per (fg_id, location_id) group
        Worker->>DB: $transaction SELECT...FOR UPDATE → delta → StockMovement + upsert FGStock
    end
    Worker->>Redis: release lock + cache

    FE->>Route: GET /import/status/:import_id (poll tiap 700ms)
    Route->>Svc: getStatus(import_id, requesterEmail)
    Svc-->>FE: 200 { state, progress, result? }
```

### File map

```
src/modules/application/inventory/fg/stock/
├── stock.schema.ts      # re-export from @erp/shared
├── stock.service.ts     # list / summary / adjust
├── stock.controller.ts  # thin handler delegation
├── stock.route.ts       # Hono router (mounted in fg.route.ts, before /:slug)
└── import/
    ├── import.schema.ts        # re-export from @erp/shared
    ├── import.service.ts       # preview / getPreview / execute / getStatus
    ├── import.controller.ts    # thin handler delegation
    ├── import.route.ts         # mounted at fgStockRoute.route("/import", ...)
    ├── queue/
    │   ├── fg-stock-import.queue.ts   # enqueueFGStockImport, jobId=import_id
    │   └── fg-stock-import.worker.ts  # createFGStockImportWorker, concurrency:1
    └── bulk/
        └── bulk.upsert.ts       # applyFGStockImport — per-group $transaction, no chunking

src/test/inventory/fg/stock/
├── stock.service.test.ts   # unit — business rules + race condition
├── stock.routes.test.ts    # integration — HTTP full flow
└── import/
    ├── service.test.ts     # preview/execute/getPreview/getStatus
    ├── bulk.test.ts        # SET semantics, race condition, dedup
    └── route.test.ts       # HTTP integration (201/202/400/404/409/422)
```

---

## 3. DTO / Schema (SSOT)

```ts
// packages/shared/src/inventory/fg/stock/stock.schema.ts
import { z } from "zod";
import { zDate, zQueryNumber } from "../../../lib/boundary.js";

// ─── Query ────────────────────────────────────────────────────────────
export const QueryFGStockSchema = z.object({
    search: z.string().trim().optional(),
    location_slug: z.string().optional(),
    page: zQueryNumber.pipe(z.number().int().min(1)).default(1),
    take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(25),
    sortBy: z.enum(["code", "name", "updated_at"]).default("updated_at"),
    // "total" is not sortable at DB level (computed via JS pivot over FGStock rows across
    // locations, not a FinishGood column) — deferred to a future aggregate-query pass.
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
export type QueryFGStockDTO = z.infer<typeof QueryFGStockSchema>;

// ─── Request: Adjust ───────────────────────────────────────────────────
export const RequestAdjustFGStockSchema = z.object({
    fg_slug: z.string().min(1, "FG slug wajib diisi"),
    location_slug: z.string().min(1, "Lokasi slug wajib diisi"),
    mode: z.enum(["IN", "OUT"]),
    qty: z.number().int().positive("Qty harus > 0"),
    reason: z.string().min(1).max(255, "Reason wajib diisi (maks 255)"),
});
export type RequestAdjustFGStockDTO = z.input<typeof RequestAdjustFGStockSchema>;

// ─── Response: List item ───────────────────────────────────────────────
export const ResponseFGStockSchema = z.object({
    slug: z.string(),
    code: z.string(),
    name: z.string(),
    total: z.number().int(),
    locations: z.array(
        z.object({
            location_code: z.string(),
            location_name: z.string(),
            qty: z.number().int(),
        }),
    ),
    updated_at: zDate.nullable(),
});
export type ResponseFGStockDTO = z.infer<typeof ResponseFGStockSchema>;

// ─── Response: Paginated list wrapper (shared BE↔FE contract) ──────────
// SOP addendum — narrow exception to R005 "no ResponseListFeatureSchema": this wrapper
// is a shared BE↔FE contract (not a derived `z.array(Response)`). See design spec §2.4.
export const ResponseFGStockListSchema = z.object({
    items: z.array(ResponseFGStockSchema),
    total: z.number().int(),
    page: z.number().int(),
    take: z.number().int(),
    query: QueryFGStockSchema,
});
export type ResponseFGStockListDTO = z.infer<typeof ResponseFGStockListSchema>;

// ─── Response: Summary ─────────────────────────────────────────────────
export const ResponseFGStockSummarySchema = z.object({
    total_qty: z.number().int(),
    total_skus: z.number().int(),
    total_locations: z.number().int(),
});
export type ResponseFGStockSummaryDTO = z.infer<typeof ResponseFGStockSummarySchema>;

// ─── Response: Adjust result ───────────────────────────────────────────
export const ResponseFGStockAdjustSchema = z.object({
    fg_code: z.string(),
    location_code: z.string(),
    qty: z.number().int(),
    qty_before: z.number().int(),
    movement_id: z.number().int(),
});
export type ResponseFGStockAdjustDTO = z.infer<typeof ResponseFGStockAdjustSchema>;
```

### Field table

#### `QueryFGStockSchema`

| Field         | Type     | Constraint                                          |
| -------------- | -------- | ---------------------------------------------------- |
| `search`       | `string` | optional, trim — match FG `code`/`name` (contains)   |
| `location_slug`| `string` | optional — filter FG yang punya stock di lokasi (dicocokkan ke `Warehouse.slug` atau `Outlet.code`) |
| `page`         | `number` | default `1`                                          |
| `take`         | `number` | default `25`, max `500`                              |
| `sortBy`       | `enum`   | `code \| name \| updated_at`, default `updated_at`   |
| `sortOrder`    | `enum`   | `asc \| desc`, default `desc`                        |

#### `RequestAdjustFGStockSchema`

| Field         | Type     | Constraint                          |
| -------------- | -------- | ------------------------------------ |
| `fg_slug`      | `string` | `FinishGood.slug`                     |
| `location_slug`| `string` | `Warehouse.slug` atau `Outlet.code`   |
| `mode`         | `enum`   | `IN \| OUT`                          |
| `qty`          | `number` | int, `> 0`                           |
| `reason`       | `string` | `1..255` char                        |

#### `ResponseFGStockDTO` (list item)

| Field         | Type                                                                 | Keterangan                                    |
| -------------- | --------------------------------------------------------------------- | ---------------------------------------------- |
| `slug`         | `string`                                                               | `FinishGood.slug`                             |
| `code`         | `string`                                                               | Kode FG                                       |
| `name`         | `string`                                                               | Nama FG                                       |
| `total`        | `number`                                                               | Sum `qty` lintas lokasi (JS-computed, not DB) |
| `locations`    | `{ location_code, location_name, qty }[]`                             | Pivot per lokasi — bisa negatif (oversold)    |
| `updated_at`   | `date \| null`                                                         | Max `updated_at` FGStock; `null` bila belum ada stock |

#### `ResponseFGStockAdjustDTO`

| Field           | Type     | Keterangan                                                       |
| ---------------- | -------- | ------------------------------------------------------------------ |
| `fg_code`        | `string` | Kode FG — dipakai activity log, bukan lookup ulang di controller  |
| `location_code`  | `string` | `Warehouse.slug` atau `Outlet.code` — dipakai activity log        |
| `qty`            | `number` | Qty setelah adjust (bisa negatif — oversold)                       |
| `qty_before`     | `number` | Qty sebelum adjust (row-locked read, lihat §2)                     |
| `movement_id`    | `number` | ID `StockMovement` yang dibuat                                     |

### Import schema

```ts
// packages/shared/src/inventory/fg/stock/import/import.schema.ts
import { z } from "zod";
import { sanitizeNumber } from "../../../../lib/sanitize-number.js";

export const FG_STOCK_IMPORT_HEADERS = {
  code: "CODE",
  location: "LOCATION",
  qty: "QTY",
} as const;

export const FGStockImportRowSchema = z.object({
  [FG_STOCK_IMPORT_HEADERS.code]: z
    .string()
    .min(1, "CODE wajib diisi")
    .max(100),
  [FG_STOCK_IMPORT_HEADERS.location]: z
    .string()
    .min(1, "LOCATION wajib diisi")
    .max(255),
  [FG_STOCK_IMPORT_HEADERS.qty]: z.preprocess(
    sanitizeNumber,
    z.number().int("QTY harus integer").min(0, "QTY harus >= 0"),
  ),
});
export type FGStockImportRowDTO = z.input<typeof FGStockImportRowSchema>;

export const RequestExecuteFGStockImportSchema = z.object({
  import_id: z.string().guid("Import ID tidak valid"),
});
export type RequestExecuteFGStockImportDTO = z.input<
  typeof RequestExecuteFGStockImportSchema
>;

export const ParamFGStockImportSchema = z.object({
  import_id: z.string().guid("Import ID tidak valid"),
});
export type ParamFGStockImportDTO = z.infer<typeof ParamFGStockImportSchema>;

export type FGStockImportPreviewRow = {
  code: string;
  location: string;
  qty: number;
  errors: string[];
};

export const ResponseFGStockImportSchema = z.object({
  import_id: z.string(),
  total: z.number().int(),
  valid: z.number().int(),
  invalid: z.number().int(),
});
export type ResponseFGStockImportDTO = z.infer<
  typeof ResponseFGStockImportSchema
>;

export type ResponseFGStockImportPreviewDTO = ResponseFGStockImportDTO & {
  rows: FGStockImportPreviewRow[];
  createdAt: number;
};

export type ResponseEnqueueFGStockImportDTO = {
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

export type FGStockImportJobResult = {
  import_id: string;
  total: number;
  applied: number;
  unchanged: number;
  skipped: number;
  warnings: string[];
};

export type ResponseFGStockImportStatusDTO = {
  import_id: string;
  state: ImportJobState;
  progress: number;
  result?: FGStockImportJobResult;
  failedReason?: string;
  attemptsMade?: number;
};

export const FGStockImportJobPayloadSchema = z.object({
  import_id: z.string().guid(),
  actorEmail: z.string().email(),
});
export type FGStockImportJobPayload = z.infer<
  typeof FGStockImportJobPayloadSchema
>;
```

> Sebagian export response (`ResponseFGStockImportPreviewDTO`, `ResponseEnqueueFGStockImportDTO`, `ResponseFGStockImportStatusDTO`, `FGStockImportJobResult`) adalah **plain TS type**, bukan Zod schema — pola ini mengikuti precedent yang sudah ada di master `fg/import` (bukan penyimpangan baru); field-field ini tidak divalidasi ulang di boundary FE karena datang dari BullMQ job state / Redis cache internal, bukan direct user input.

#### `FGStockImportRowSchema` (baris CSV)

| Field      | Type     | Constraint                                    |
| ----------- | -------- | ------------------------------------------------ |
| `CODE`      | `string` | `1..100` char — match `FinishGood.code`           |
| `LOCATION`  | `string` | `1..255` char — match `Warehouse.slug` (type `FINISH_GOODS`) atau `Outlet.code` |
| `QTY`       | `number` | int, `>= 0` — preprocessed via `sanitizeNumber` (strip koma/spasi ribuan) |

#### `ResponseFGStockImportDTO` (preview summary)

| Field       | Type     | Keterangan                          |
| ------------ | -------- | -------------------------------------- |
| `import_id`  | `string` | UUID — key cache Redis + jobId BullMQ  |
| `total`      | `number` | Total baris data (exclude header)      |
| `valid`      | `number` | Baris tanpa error                      |
| `invalid`    | `number` | Baris dengan ≥1 error                  |

#### `FGStockImportJobResult` (hasil setelah worker selesai)

| Field       | Type       | Keterangan                                                          |
| ------------ | ---------- | ------------------------------------------------------------------------ |
| `applied`    | `number`   | Baris dengan delta ≠ 0 — `StockMovement` dibuat + `FGStock` diupdate     |
| `unchanged`  | `number`   | Baris dengan delta = 0 (qty file == qty existing) — tidak ada movement   |
| `skipped`    | `number`   | Baris gagal karena `P2002` (race lazy-seed) — lihat `warnings` untuk detail |
| `warnings`   | `string[]` | Pesan per baris yang skip (tidak menghentikan baris lain dalam batch)    |

---

## 4. Routing

| #   | Method | Full Path                             | Auth perm              | Body / Query                       | Status | Error utama          |
| --- | ------ | -------------------------------------- | ----------------------- | ------------------------------------ | ------ | ---------------------- |
| 1   | `GET`  | `/api/app/inventory/fg/stock`          | `inventory:fg:read`     | query: `QueryFGStockSchema`          | `200`  | `401`, `403`, `422`    |
| 2   | `GET`  | `/api/app/inventory/fg/stock/summary`  | `inventory:fg:read`     | —                                     | `200`  | `401`, `403`           |
| 3   | `POST` | `/api/app/inventory/fg/stock/adjust`   | `inventory:fg:write`    | json: `RequestAdjustFGStockSchema`   | `201`  | `401`, `403`, `422`, `400`, `404` |
| 4   | `POST` | `/api/app/inventory/fg/stock/import/preview`         | `inventory:fg:write` | multipart: `file` (CSV)              | `201`  | `401`, `403`, `400`, `413` |
| 5   | `GET`  | `/api/app/inventory/fg/stock/import/preview/:import_id` | `inventory:fg:read` | param: `ParamFGStockImportSchema`    | `200`  | `401`, `403`, `404` |
| 6   | `POST` | `/api/app/inventory/fg/stock/import/execute`         | `inventory:fg:write` | json: `RequestExecuteFGStockImportSchema` | `202` | `401`, `403`, `422`, `400`, `409` |
| 7   | `GET`  | `/api/app/inventory/fg/stock/import/status/:import_id` | `inventory:fg:read` | param: `ParamFGStockImportSchema`    | `200`  | `401`, `403`, `404` |

### Catatan routing

- `fgStockRoute` di-mount di `fg.route.ts` **sebelum** route `/:slug` (dinamis) — kalau tidak, `GET /stock` ketangkap sebagai `slug="stock"`.
- `logActivity` dipanggil di `adjustHandler` dan `import/execute` (mutating); GET dan `import/preview` (write side-effect murni cache Redis, bukan DB) tidak logging.
- Reuse permission existing FG master (`inventory:fg:read`/`inventory:fg:write`) — tidak ada permission granular khusus stock di fase ini.
- `importRoute` di-mount di `fgStockRoute` via `fgStockRoute.route("/import", importRoute)` — route spesifik (`/import/*`) otomatis lebih presisi dari `/` list, tidak ada konflik ordering.

---

## 5. Database / Index

```prisma
enum MovementEntityType { FG RM }
enum MovementType { IN OUT CORRECTION }

model FGStock {
  id          Int      @id @default(autoincrement())
  fg_id       String   @db.VarChar(36)
  location_id String   @db.VarChar(255)
  qty         Int      @default(0)
  qty_before  Int      @default(0)
  updated_by  String?  @db.VarChar(100)
  updated_at  DateTime @updatedAt

  fg FinishGood @relation(fields: [fg_id], references: [id], onDelete: Cascade)

  @@unique([fg_id, location_id])
  @@index([location_id])
  @@index([updated_at])
  @@map("fg_stocks")
}

model StockMovement {
  id               Int              @id @default(autoincrement())
  entity_type      MovementEntityType
  entity_id        String           @db.VarChar(36)
  location_id      String           @db.VarChar(255)
  type             MovementType
  qty              Decimal          @db.Decimal(18, 2)
  qty_before       Decimal          @db.Decimal(18, 2)
  qty_after        Decimal          @db.Decimal(18, 2)
  reason           String           @db.VarChar(255)
  correction_of_id Int?
  ref_type         String?          @db.VarChar(50)
  ref_id           Int?
  created_by       String           @db.VarChar(100)
  created_at       DateTime         @default(now())

  correction_of StockMovement?  @relation("MovementCorrection", fields: [correction_of_id], references: [id])
  corrections   StockMovement[] @relation("MovementCorrection")

  @@index([entity_type, entity_id])
  @@index([entity_type, entity_id, created_at])
  @@index([location_id])
  @@index([correction_of_id])
  @@map("stock_movements")
}
```

### Catatan model

- `FGStock.fg_id` — FK ke `FinishGood.id`, `onDelete: Cascade`. `FinishGood` model butuh reciprocal `fg_stocks FGStock[]` (Prisma menolak relasi satu sisi).
- `location_id` — **tidak ada FK constraint** (nol referential integrity di DB level). Diisi `Warehouse.id` atau `Outlet.id`, divalidasi di service layer (`deleted_at IS NULL` + type guard WH type `FINISH_GOODS`). Dimitigasi via soft-delete pada Warehouse/Outlet.
- `StockMovement` — ledger immutable, polymorphic (`entity_type` FG/RM). Koreksi via baris baru `type=CORRECTION` + `correction_of_id` (belum diimplementasi fase ini).
- Lazy seed: row `FGStock` dibuat saat first `IN` adjust (via `upsert` di dalam `$transaction`).

### Index design

| Index                                     | Kolom                          | Tujuan                                    |
| ------------------------------------------- | ------------------------------- | -------------------------------------------- |
| `@@unique([fg_id, location_id])`            | composite                       | Unique lookup + upsert target                |
| `@@index([location_id])`                    | `location_id`                   | Filter by location (list + pre-resolve)      |
| `@@index([updated_at])`                     | `updated_at`                    | Sort list default                            |
| `@@index([entity_type, entity_id])`         | `StockMovement` composite       | Stock card lookup (fase berikutnya)          |
| `@@index([entity_type, entity_id, created_at])` | `StockMovement` composite    | Paginated stock card                         |

> Import pipeline **tidak menambah model/migration baru** — reuse `FGStock` + `StockMovement` di atas. `MAX_ROWS = 5000` adalah service-level constant (`import.service.ts`), bukan constraint DB. Cache preview rows disimpan di Redis (`ImportCacheService`), bukan tabel.

---

## 6. Error Catalog

| HTTP  | Code           | Pesan                              | Trigger                                                                 |
| ----- | --------------- | ------------------------------------ | -------------------------------------------------------------------------- |
| `401` | `UNAUTHORIZED`  | Token tidak ada atau expired         | Header `Authorization` absen / invalid                                    |
| `403` | `FORBIDDEN`     | Tidak punya izin                     | Tidak punya `inventory:fg:read`/`write`                                    |
| `422` | `VALIDATION_ERROR` | Zod fail (`details` berisi array isu) | `mode`/`qty`/`reason`/`fg_slug`/`location_slug` tidak valid — via `validate` middleware, lihat [`ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md) |
| `400` | `BAD_REQUEST`   | `"FG tidak ditemukan / sudah dihapus"` | `fg_slug` tidak ada di DB atau `deleted_at != null`                          |
| `404` | `NOT_FOUND`     | `"Lokasi tidak ditemukan"`           | `location_id` tidak ada, ATAU ada tapi tipe salah (bukan WH FINISH_GOODS/Outlet) — satu error, tidak dibedakan dari "not found" murni |
| `400` | `BAD_REQUEST`   | `"Konflik data, coba lagi"`          | `P2002` — race pada `upsert` create-branch (lazy seed pertama kali, dua adjust pertama bersamaan) |

Concurrent adjust pada row yang **sudah ada** tidak menghasilkan error — dicegah lewat row lock (`SELECT ... FOR UPDATE`, lihat §2), bukan lewat error handling.

### Import pipeline error catalog

| HTTP  | Endpoint                | Pesan                                              | Trigger                                                                 |
| ----- | ------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------- |
| `400` | `POST /import/preview`    | `"File kosong atau hanya berisi header"`               | CSV ≤ 1 baris (tidak ada data selain header)                                 |
| `400` | `POST /import/preview`    | `"Header wajib '<CODE\|LOCATION\|QTY>' tidak ditemukan"` | Header CSV tidak mengandung salah satu dari 3 kolom wajib                    |
| `413` | `POST /import/preview`    | `"File melebihi batas maksimum 5000 baris"`             | Jumlah baris data > `MAX_ROWS`                                               |
| `404` | `GET /import/preview/:id` | `"Import preview tidak ditemukan atau sudah kadaluarsa"` | `import_id` tidak ada di cache Redis (TTL habis / salah owner)               |
| `409` | `POST /import/execute`    | `"Proses import sedang berjalan"`                       | Redis lock (`SET NX`) sudah dipegang proses lain untuk `import_id` yang sama |
| `400` | `POST /import/execute`    | `"Data preview tidak valid atau sudah kadaluarsa"`      | Cache preview tidak ada, atau `valid <= 0` (semua baris invalid)             |
| `404` | `GET /import/status/:id`  | `"Job import tidak ditemukan"`                          | Job BullMQ tidak ada, atau `job.data.actorEmail` beda dari requester (owner-scoped) |

Baris CSV yang gagal Zod validate atau tidak match master data (CODE/LOCATION tidak ditemukan) **tidak menghentikan proses** — masuk ke `rows[].errors` di response preview (skip-per-baris). Baris yang lolos preview tapi kena `P2002` saat eksekusi (race lazy-seed antar baris duplikat lokasi yang sama) masuk ke `result.skipped` + `result.warnings[]`, bukan error HTTP (job tetap `completed`).

---

## 7. Testing

| File                     | Suite                                                          | Command                                                        |
| ------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------- |
| `stock.service.test.ts`   | `list` / `summary` / `adjust` (business rules + race condition) | `bun test src/test/inventory/fg/stock/stock.service.test.ts`   |
| `stock.routes.test.ts`    | HTTP integration (200/201/401/403)                               | `bun test src/test/inventory/fg/stock/stock.routes.test.ts`    |
| `import/service.test.ts`  | preview / execute / getPreview / getStatus (unit)                | `bun test src/test/inventory/fg/stock/import/service.test.ts` |
| `import/bulk.test.ts`     | SET semantics, dedup, race condition (`FOR UPDATE` lock)         | `bun test src/test/inventory/fg/stock/import/bulk.test.ts`    |
| `import/route.test.ts`    | HTTP integration (201/202/400/404/409/422)                       | `bun test src/test/inventory/fg/stock/import/route.test.ts`   |

**Key test case (race condition):** 2 parallel `adjust({ mode: "IN" })` pada `fg_id`+`location_id` yang sama → qty akhir = jumlah kedua adjust (bukan hilang salah satu) — memverifikasi row lock `FOR UPDATE` benar-benar mencegah lost update. Import pipeline punya test race serupa: `applyFGStockImport` vs `stockService.adjust` konkuren pada row yang sama.

**Full suite:**

```bash
bun test src/test/inventory/fg/stock --serial
```

> `--serial` wajib — test DB-backed (Postgres real, bukan mock) rentan race antar worker paralel kalau tidak.

---

## 8. Add-Feature Checklist

- [ ] Tambah/update Zod schema di `packages/shared/src/inventory/fg/stock/stock.schema.ts` (BE re-export saja, tidak duplikasi)
- [ ] Tulis failing test terlebih dahulu (TDD), termasuk race-condition case untuk mutasi qty
- [ ] Tambah/update index di `schema.prisma` dan buat migration
- [ ] Update doc ini (section 1, 3, 4, 5, 6, 7) + `frontend-integration.md`
- [ ] `rtk tsc --noEmit` — nol error
- [ ] `bun test src/test/inventory/fg/stock` — semua pass

---

## 9. Cross-References

- **Parent module:** [`docs/application/inventory/fg/README.md`](../README.md)
- **Global conventions:** [`docs/CONVENTIONS.md`](../../../../CONVENTIONS.md)
- **Error handling:** [`docs/ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md)
- **Database ER diagram:** [`docs/DATABASE.md`](../../../../DATABASE.md)
- **RM Stock (mirror architecture):** [`../../rm/stock/README.md`](../../rm/stock/README.md)
- **Postman:** `Inventory/FG/Stock/Import/` folder di `docs/postman/erp-flamboyan.postman_collection.json`
- **Frontend contract:** [`frontend-integration.md`](./frontend-integration.md)
- **Import pipeline SOP:** `backend-import-pipeline` skill
- **Import spec/plan:** `docs/superpowers/specs/2026-07-20-fg-rm-stock-import-design.md`, `docs/superpowers/plans/2026-07-20-fg-rm-stock-import.md`
