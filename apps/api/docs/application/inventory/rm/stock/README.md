# Inventory: RM Stock Monitoring

## 0. Meta

|                   |                                                                        |
| ----------------- | ---------------------------------------------------------------------- |
| **Base path**     | `/api/app/inventory/rm/stock`                                          |
| **Source**        | `src/modules/application/inventory/rm/stock/`                          |
| **Tests**         | `src/test/inventory/rm/stock/`                                         |
| **Prisma models** | `RMStock`, `StockMovement` (polymorphic, shared with FG)               |
| **Spec**          | `docs/superpowers/specs/2026-07-16-fg-rm-stock-monitoring-design.md`   |
| **Plan**          | `docs/superpowers/plans/2026-07-16-fg-rm-stock-monitoring.md`          |
| **Import spec**   | `docs/superpowers/specs/2026-07-20-fg-rm-stock-import-design.md`       |
| **Import plan**   | `docs/superpowers/plans/2026-07-20-fg-rm-stock-import.md`              |
| **Parent module** | [`docs/application/inventory/rm/README.md`](../README.md)              |

Stock monitoring untuk Raw Material: list stok pivot per lokasi (Warehouse RAW_MATERIAL — **tidak ada Outlet**, beda dari FG), summary total, dan manual adjust IN/OUT. Backup sebelum modul Stock Opname (SO) tersedia. Lazy-seed: row `RMStock` dibuat saat first adjust `IN`. `qty` pakai `Decimal(18,2)` (satuan gram/ml), bukan Int.

---

## 1. Scope & Features

### Dalam scope

| Feature                  | Endpoint         |
| ------------------------- | ---------------- |
| List stok pivot per lokasi | `GET /`           |
| Summary total RM           | `GET /summary`    |
| Adjust manual RM (IN/OUT)  | `POST /adjust`    |
| Import stok CSV (preview)  | `POST /import/preview` |
| Fetch cached preview rows  | `GET /import/preview/:import_id` |
| Import stok CSV (execute, async BullMQ) | `POST /import/execute` |
| Poll job status             | `GET /import/status/:import_id` |

### Di luar scope (fase ini)

Sama seperti FG Stock — lihat [`../../fg/stock/README.md`](../../fg/stock/README.md) §1. Tambahan RM-spesifik: tidak ada Outlet sebagai lokasi valid (RM hanya bergerak di Warehouse `RAW_MATERIAL`).

---

## 2. Architecture & Flow

Identik dengan FG Stock (lihat [`../../fg/stock/README.md`](../../fg/stock/README.md) §2), substitusi:
- `fg_id` → `rm_id`, `fg_stocks` → `rm_stocks`, `FGStock` → `RMStock`
- Location guard: **hanya** `Warehouse` dengan `type: { has: "RAW_MATERIAL" }` — tidak ada fallback Outlet
- `qty`/`qty_before`/`qty_after` bertipe `Decimal(18,2)` — raw SQL row lock return `Prisma.Decimal`, convert via `.toNumber()` (tidak ada `any`)

```mermaid
sequenceDiagram
    actor FE
    participant Route as stock.route.ts
    participant Ctrl as stock.controller.ts
    participant Svc as stock.service.ts
    participant DB as Postgres

    FE->>Route: POST /inventory/rm/stock/adjust
    Route->>Ctrl: adjustHandler
    Ctrl->>Svc: adjust(body, actorEmail)
    Svc->>DB: BEGIN $transaction
    Svc->>DB: validate location (WH RAW_MATERIAL only) + RM
    Svc->>DB: SELECT ... FOR UPDATE (row lock rm_stocks)
    Svc->>DB: INSERT stock_movements
    Svc->>DB: UPSERT rm_stocks
    DB-->>Svc: COMMIT
    Svc-->>Ctrl: { rm_name, location_code, qty, qty_before, movement_id }
    Ctrl->>Ctrl: logActivity("Stock RM <rm_name> @<location_code>: IN/OUT qty (reason)")
    Ctrl-->>FE: 201 { data }
```

### Import Pipeline (BullMQ)

Arsitektur identik FG Stock — lihat [`../../fg/stock/README.md`](../../fg/stock/README.md) §2 "Import Pipeline (BullMQ)" untuk flow lengkap + Mermaid diagram. Substitusi RM-spesifik:

- Kolom identitas: `BARCODE` (bukan `CODE`) — match `RawMaterial.barcode`, max `50` char (FG `CODE` max `100`).
- Lookup lokasi **hanya** Warehouse `type: { has: "RAW_MATERIAL" }` — tidak ada fallback Outlet (RM tidak pernah bergerak ke Outlet).
- `qty` bertipe `Decimal(18,2)` (tanpa `.int()`) — `sanitizeNumber` preprocess sama, lalu validator strict `z.number().min(0, ...)` tanpa `.int(...)`.
- File map: `rm-stock-import.queue.ts` / `rm-stock-import.worker.ts`, `applyRMStockImport()` (bukan FG), `rm_id`/`rm_stocks`/`RMStock`.

```
src/modules/application/inventory/rm/stock/
├── stock.schema.ts      # re-export from @erp/shared
├── stock.service.ts     # list / summary / adjust
├── stock.controller.ts  # thin handler delegation
├── stock.route.ts       # Hono router (mounted in rm.route.ts, before /:slug)
└── import/
    ├── import.schema.ts        # re-export from @erp/shared
    ├── import.service.ts       # preview / getPreview / execute / getStatus
    ├── import.controller.ts    # thin handler delegation
    ├── import.route.ts         # mounted at rmStockRoute.route("/import", ...)
    ├── queue/
    │   ├── rm-stock-import.queue.ts   # enqueueRMStockImport, jobId=import_id
    │   └── rm-stock-import.worker.ts  # createRMStockImportWorker, concurrency:1
    └── bulk/
        └── bulk.upsert.ts       # applyRMStockImport — per-group $transaction, no chunking

src/test/inventory/rm/stock/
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
// packages/shared/src/inventory/rm/stock/stock.schema.ts
import { z } from "zod";
import { zDate, zQueryNumber } from "../../../lib/boundary.js";

// ─── Query ────────────────────────────────────────────────────────────
export const QueryRMStockSchema = z.object({
    search: z.string().trim().optional(),
    location_slug: z.string().optional(),
    page: zQueryNumber.pipe(z.number().int().min(1)).default(1),
    take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(25),
    sortBy: z.enum(["barcode", "name", "updated_at"]).default("updated_at"),
    // "total" is not sortable at DB level (computed via JS pivot over RMStock rows across
    // locations, not a RawMaterial column) — deferred to a future aggregate-query pass.
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
export type QueryRMStockDTO = z.infer<typeof QueryRMStockSchema>;

// ─── Request: Adjust ───────────────────────────────────────────────────
export const RequestAdjustRMStockSchema = z.object({
    rm_slug: z.string().min(1, "RM slug wajib diisi"),
    location_slug: z.string().min(1, "Lokasi slug wajib diisi"),
    mode: z.enum(["IN", "OUT"]),
    qty: z.number().positive("Qty harus > 0"),
    reason: z.string().min(1).max(255, "Reason wajib diisi (maks 255)"),
});
export type RequestAdjustRMStockDTO = z.input<typeof RequestAdjustRMStockSchema>;

// ─── Response: List item ───────────────────────────────────────────────
export const ResponseRMStockSchema = z.object({
    slug: z.string(),
    barcode: z.string().nullable(),
    name: z.string(),
    total: z.number(),
    locations: z.array(
        z.object({
            location_code: z.string(),
            location_name: z.string(),
            qty: z.number(),
        }),
    ),
    updated_at: zDate.nullable(),
});
export type ResponseRMStockDTO = z.infer<typeof ResponseRMStockSchema>;

// ─── Response: Paginated list wrapper (shared BE↔FE contract) ──────────
// SOP addendum — narrow exception to R005 "no ResponseListFeatureSchema": this wrapper
// is a shared BE↔FE contract (not a derived `z.array(Response)`). See design spec §2.4.
export const ResponseRMStockListSchema = z.object({
    items: z.array(ResponseRMStockSchema),
    total: z.number().int(),
    page: z.number().int(),
    take: z.number().int(),
    query: QueryRMStockSchema,
});
export type ResponseRMStockListDTO = z.infer<typeof ResponseRMStockListSchema>;

// ─── Response: Summary ─────────────────────────────────────────────────
export const ResponseRMStockSummarySchema = z.object({
    total_qty: z.number(),
    total_skus: z.number().int(),
    total_locations: z.number().int(),
});
export type ResponseRMStockSummaryDTO = z.infer<typeof ResponseRMStockSummarySchema>;

// ─── Response: Adjust result ───────────────────────────────────────────
export const ResponseRMStockAdjustSchema = z.object({
    rm_name: z.string(),
    location_code: z.string(),
    qty: z.number(),
    qty_before: z.number(),
    movement_id: z.number().int(),
});
export type ResponseRMStockAdjustDTO = z.infer<typeof ResponseRMStockAdjustSchema>;
```

### Field table

Identik struktur dengan FG Stock (lihat [`../../fg/stock/README.md`](../../fg/stock/README.md) §3), substitusi:
- `fg_id` → `rm_id`; `code` → `barcode` (**nullable** — RM tidak selalu punya barcode)
- `fg_code` (adjust response) → `rm_name` (dipakai untuk activity log karena `barcode` bisa `null`)
- `qty`/`qty_before`/`total` bertipe `number` (Decimal, bukan `.int()`)

### Import schema

```ts
// packages/shared/src/inventory/rm/stock/import/import.schema.ts
import { z } from "zod";
import { sanitizeNumber } from "../../../../lib/sanitize-number.js";

export const RM_STOCK_IMPORT_HEADERS = {
  barcode: "BARCODE",
  location: "LOCATION",
  qty: "QTY",
} as const;

export const RMStockImportRowSchema = z.object({
  [RM_STOCK_IMPORT_HEADERS.barcode]: z
    .string()
    .min(1, "BARCODE wajib diisi")
    .max(50),
  [RM_STOCK_IMPORT_HEADERS.location]: z
    .string()
    .min(1, "LOCATION wajib diisi")
    .max(255),
  [RM_STOCK_IMPORT_HEADERS.qty]: z.preprocess(
    sanitizeNumber,
    z.number().min(0, "QTY harus >= 0"),
  ),
});
export type RMStockImportRowDTO = z.input<typeof RMStockImportRowSchema>;

export const RequestExecuteRMStockImportSchema = z.object({
  import_id: z.string().guid("Import ID tidak valid"),
});
export type RequestExecuteRMStockImportDTO = z.input<
  typeof RequestExecuteRMStockImportSchema
>;

export const ParamRMStockImportSchema = z.object({
  import_id: z.string().guid("Import ID tidak valid"),
});
export type ParamRMStockImportDTO = z.infer<typeof ParamRMStockImportSchema>;

export type RMStockImportPreviewRow = {
  barcode: string;
  location: string;
  qty: number;
  errors: string[];
};

export const ResponseRMStockImportSchema = z.object({
  import_id: z.string(),
  total: z.number().int(),
  valid: z.number().int(),
  invalid: z.number().int(),
});
export type ResponseRMStockImportDTO = z.infer<
  typeof ResponseRMStockImportSchema
>;

export type ResponseRMStockImportPreviewDTO = ResponseRMStockImportDTO & {
  rows: RMStockImportPreviewRow[];
  createdAt: number;
};

export type ResponseEnqueueRMStockImportDTO = {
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

export type RMStockImportJobResult = {
  import_id: string;
  total: number;
  applied: number;
  unchanged: number;
  skipped: number;
  warnings: string[];
};

export type ResponseRMStockImportStatusDTO = {
  import_id: string;
  state: ImportJobState;
  progress: number;
  result?: RMStockImportJobResult;
  failedReason?: string;
  attemptsMade?: number;
};

export const RMStockImportJobPayloadSchema = z.object({
  import_id: z.string().guid(),
  actorEmail: z.string().email(),
});
export type RMStockImportJobPayload = z.infer<
  typeof RMStockImportJobPayloadSchema
>;
```

Field table identik FG (lihat [`../../fg/stock/README.md`](../../fg/stock/README.md) §3 "Import schema"), substitusi `CODE`→`BARCODE` (max `50`, bukan `100`), `QTY` tanpa constraint `.int()` (Decimal), lookup lokasi hanya `RAW_MATERIAL`.

---

## 4. Routing

| #   | Method | Full Path                             | Auth perm              | Body / Query                       | Status | Error utama          |
| --- | ------ | -------------------------------------- | ----------------------- | ------------------------------------ | ------ | ---------------------- |
| 1   | `GET`  | `/api/app/inventory/rm/stock`          | `inventory:rm:read`     | query: `QueryRMStockSchema`          | `200`  | `401`, `403`, `422`    |
| 2   | `GET`  | `/api/app/inventory/rm/stock/summary`  | `inventory:rm:read`     | —                                     | `200`  | `401`, `403`           |
| 3   | `POST` | `/api/app/inventory/rm/stock/adjust`   | `inventory:rm:write`    | json: `RequestAdjustRMStockSchema`   | `201`  | `401`, `403`, `422`, `400`, `404` |
| 4   | `POST` | `/api/app/inventory/rm/stock/import/preview`         | `inventory:rm:write` | multipart: `file` (CSV)              | `201`  | `401`, `403`, `400`, `413` |
| 5   | `GET`  | `/api/app/inventory/rm/stock/import/preview/:import_id` | `inventory:rm:read` | param: `ParamRMStockImportSchema`    | `200`  | `401`, `403`, `404` |
| 6   | `POST` | `/api/app/inventory/rm/stock/import/execute`         | `inventory:rm:write` | json: `RequestExecuteRMStockImportSchema` | `202` | `401`, `403`, `422`, `400`, `409` |
| 7   | `GET`  | `/api/app/inventory/rm/stock/import/status/:import_id` | `inventory:rm:read` | param: `ParamRMStockImportSchema`    | `200`  | `401`, `403`, `404` |

### Catatan routing

Sama dengan FG (lihat [`../../fg/stock/README.md`](../../fg/stock/README.md) §4) — `rmStockRoute` di-mount di `rm.route.ts` sebelum `/:slug`; `importRoute` di-mount via `rmStockRoute.route("/import", importRoute)`. Permission reuse `inventory:rm:read`/`inventory:rm:write`.

---

## 5. Database / Index

```prisma
model RMStock {
  id          Int           @id @default(autoincrement())
  rm_id       String        @db.VarChar(36)
  location_id String        @db.VarChar(255)
  qty         Decimal       @default(0) @db.Decimal(18, 2)
  qty_before  Decimal       @default(0) @db.Decimal(18, 2)
  updated_by  String?       @db.VarChar(100)
  updated_at  DateTime      @updatedAt

  rm RawMaterial @relation(fields: [rm_id], references: [id], onDelete: Cascade)

  @@unique([rm_id, location_id])
  @@index([location_id])
  @@index([updated_at])
  @@map("rm_stocks")
}
```

`StockMovement` (polymorphic, shared dengan FG) — lihat [`../../fg/stock/README.md`](../../fg/stock/README.md) §5.

> Import pipeline **tidak menambah model/migration baru** — reuse `RMStock` + `StockMovement` di atas. `MAX_ROWS = 5000` service-level constant, bukan constraint DB.

### Catatan model

- `RMStock.rm_id` — FK ke `RawMaterial.id`, `onDelete: Cascade`. `RawMaterial` model butuh reciprocal `rm_stocks RMStock[]`.
- `location_id` — tanpa FK constraint, sama seperti FG. Validasi service: **hanya** Warehouse `type: { has: "RAW_MATERIAL" }`, `deleted_at IS NULL` — tidak ada Outlet.

### Index design

Identik dengan FG Stock — lihat [`../../fg/stock/README.md`](../../fg/stock/README.md) §5.

---

## 6. Error Catalog

Identik dengan FG Stock (lihat [`../../fg/stock/README.md`](../../fg/stock/README.md) §6), substitusi pesan:

| HTTP  | Code           | Pesan                              | Trigger                                                                 |
| ----- | --------------- | ------------------------------------ | -------------------------------------------------------------------------- |
| `400` | `BAD_REQUEST`   | `"RM tidak ditemukan / sudah dihapus"` | `rm_slug` tidak ada di DB atau `deleted_at != null`                          |
| `404` | `NOT_FOUND`     | `"Lokasi tidak ditemukan"`           | `location_slug` tidak ada, ATAU bukan Warehouse `RAW_MATERIAL` (Outlet selalu ditolak untuk RM) |

### Import pipeline error catalog

Identik FG (lihat [`../../fg/stock/README.md`](../../fg/stock/README.md) §6 "Import pipeline error catalog"), substitusi endpoint prefix `/inventory/rm/stock/import` dan pesan header wajib `BARCODE`/`LOCATION`/`QTY`.

---

## 7. Testing

| File                     | Suite                                                          | Command                                                        |
| ------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------- |
| `stock.service.test.ts`   | `list` / `summary` / `adjust` (business rules + race condition) | `bun test src/test/inventory/rm/stock/stock.service.test.ts`   |
| `stock.routes.test.ts`    | HTTP integration (200/201/401/403)                               | `bun test src/test/inventory/rm/stock/stock.routes.test.ts`    |
| `import/service.test.ts`  | preview / execute / getPreview / getStatus (unit)                | `bun test src/test/inventory/rm/stock/import/service.test.ts` |
| `import/bulk.test.ts`     | SET semantics, dedup, race condition (`FOR UPDATE` lock)         | `bun test src/test/inventory/rm/stock/import/bulk.test.ts`    |
| `import/route.test.ts`    | HTTP integration (201/202/400/404/409/422)                       | `bun test src/test/inventory/rm/stock/import/route.test.ts`   |

**Key test case (race condition):** sama seperti FG — 2 parallel `adjust({ mode: "IN" })` pada `rm_id`+`location_id` yang sama, assert qty akhir = jumlah kedua adjust, Decimal precision terjaga.

```bash
bun test src/test/inventory/rm/stock --serial
```

---

## 8. Add-Feature Checklist

Identik dengan FG Stock — lihat [`../../fg/stock/README.md`](../../fg/stock/README.md) §8.

---

## 9. Cross-References

- **Parent module:** [`docs/application/inventory/rm/README.md`](../README.md)
- **Global conventions:** [`docs/CONVENTIONS.md`](../../../../CONVENTIONS.md)
- **Error handling:** [`docs/ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md)
- **Database ER diagram:** [`docs/DATABASE.md`](../../../../DATABASE.md)
- **FG Stock (mirror architecture):** [`../../fg/stock/README.md`](../../fg/stock/README.md)
- **Postman:** `Inventory/RM/Stock/Import/` folder di `docs/postman/erp-flamboyan.postman_collection.json`
- **Frontend contract:** [`frontend-integration.md`](./frontend-integration.md)
- **Import pipeline SOP:** `backend-import-pipeline` skill
- **Import spec/plan:** `docs/superpowers/specs/2026-07-20-fg-rm-stock-import-design.md`, `docs/superpowers/plans/2026-07-20-fg-rm-stock-import.md`
