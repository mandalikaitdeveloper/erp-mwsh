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

### Di luar scope (fase ini)

- Import stok (BullMQ async) — fase setelah stock management selesai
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
    Svc-->>Ctrl: { fg_id, fg_code, location_id, location_code, qty, qty_before, movement_id }
    Ctrl->>Ctrl: logActivity("Stock FG <fg_code> @<location_code>: IN/OUT qty (reason)")
    Ctrl-->>FE: 201 { data }
```

### File map

```
src/modules/application/inventory/fg/stock/
├── stock.schema.ts      # re-export from @erp/shared
├── stock.service.ts     # list / summary / adjust
├── stock.controller.ts  # thin handler delegation
└── stock.route.ts       # Hono router (mounted in fg.route.ts, before /:slug)

src/test/inventory/fg/stock/
├── stock.service.test.ts   # unit — business rules + race condition
└── stock.routes.test.ts    # integration — HTTP full flow
```

---

## 3. DTO / Schema (SSOT)

```ts
// packages/shared/src/inventory/fg/stock/stock.schema.ts
import { z } from "zod";

// ─── Query ────────────────────────────────────────────────────────────
export const QueryFGStockSchema = z.object({
    search: z.string().trim().optional(),
    location_id: z.string().guid().optional(),
    page: z.coerce.number().int().min(1).default(1),
    take: z.coerce.number().int().min(1).max(500).default(25),
    sortBy: z.enum(["code", "name", "updated_at"]).default("updated_at"),
    // "total" is not sortable at DB level (computed via JS pivot over FGStock rows across
    // locations, not a FinishGood column) — deferred to a future aggregate-query pass.
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
export type QueryFGStockDTO = z.input<typeof QueryFGStockSchema>;

// ─── Request: Adjust ───────────────────────────────────────────────────
export const RequestAdjustFGStockSchema = z.object({
    fg_id: z.string().guid("FG ID tidak valid"),
    location_id: z.string().guid("Location ID tidak valid"),
    mode: z.enum(["IN", "OUT"]),
    qty: z.number().int().positive("Qty harus > 0"),
    reason: z.string().min(1).max(255, "Reason wajib diisi (maks 255)"),
});
export type RequestAdjustFGStockDTO = z.input<typeof RequestAdjustFGStockSchema>;

// ─── Response: List item ───────────────────────────────────────────────
export const ResponseFGStockSchema = z.object({
    fg_id: z.string(),
    code: z.string(),
    name: z.string(),
    total: z.number().int(),
    locations: z.array(
        z.object({
            location_id: z.string(),
            location_code: z.string(),
            location_name: z.string(),
            qty: z.number().int(),
        }),
    ),
    updated_at: z.coerce.date().nullable(),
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
    fg_id: z.string(),
    fg_code: z.string(),
    location_id: z.string(),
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
| `location_id`  | `string` | optional, UUID — filter FG yang punya stock di lokasi |
| `page`         | `number` | default `1`                                          |
| `take`         | `number` | default `25`, max `500`                              |
| `sortBy`       | `enum`   | `code \| name \| updated_at`, default `updated_at`   |
| `sortOrder`    | `enum`   | `asc \| desc`, default `desc`                        |

#### `RequestAdjustFGStockSchema`

| Field         | Type     | Constraint                          |
| -------------- | -------- | ------------------------------------ |
| `fg_id`        | `string` | UUID — `FinishGood.id`               |
| `location_id`  | `string` | UUID — `Warehouse.id` atau `Outlet.id` |
| `mode`         | `enum`   | `IN \| OUT`                          |
| `qty`          | `number` | int, `> 0`                           |
| `reason`       | `string` | `1..255` char                        |

#### `ResponseFGStockDTO` (list item)

| Field         | Type                                                                 | Keterangan                                    |
| -------------- | --------------------------------------------------------------------- | ---------------------------------------------- |
| `fg_id`        | `string`                                                               | UUID FG                                       |
| `code`         | `string`                                                               | Kode FG                                       |
| `name`         | `string`                                                               | Nama FG                                       |
| `total`        | `number`                                                               | Sum `qty` lintas lokasi (JS-computed, not DB) |
| `locations`    | `{ location_id, location_code, location_name, qty }[]`                | Pivot per lokasi — bisa negatif (oversold)    |
| `updated_at`   | `date \| null`                                                         | Max `updated_at` FGStock; `null` bila belum ada stock |

#### `ResponseFGStockAdjustDTO`

| Field           | Type     | Keterangan                                                       |
| ---------------- | -------- | ------------------------------------------------------------------ |
| `fg_id`          | `string` | UUID FG                                                            |
| `fg_code`        | `string` | Kode FG — dipakai activity log, bukan lookup ulang di controller  |
| `location_id`     | `string` | UUID lokasi                                                        |
| `location_code`  | `string` | `Warehouse.slug` atau `Outlet.code` — dipakai activity log        |
| `qty`            | `number` | Qty setelah adjust (bisa negatif — oversold)                       |
| `qty_before`     | `number` | Qty sebelum adjust (row-locked read, lihat §2)                     |
| `movement_id`    | `number` | ID `StockMovement` yang dibuat                                     |

---

## 4. Routing

| #   | Method | Full Path                             | Auth perm              | Body / Query                       | Status | Error utama          |
| --- | ------ | -------------------------------------- | ----------------------- | ------------------------------------ | ------ | ---------------------- |
| 1   | `GET`  | `/api/app/inventory/fg/stock`          | `inventory:fg:read`     | query: `QueryFGStockSchema`          | `200`  | `401`, `403`, `422`    |
| 2   | `GET`  | `/api/app/inventory/fg/stock/summary`  | `inventory:fg:read`     | —                                     | `200`  | `401`, `403`           |
| 3   | `POST` | `/api/app/inventory/fg/stock/adjust`   | `inventory:fg:write`    | json: `RequestAdjustFGStockSchema`   | `201`  | `401`, `403`, `422`, `400`, `404` |

### Catatan routing

- `fgStockRoute` di-mount di `fg.route.ts` **sebelum** route `/:slug` (dinamis) — kalau tidak, `GET /stock` ketangkap sebagai `slug="stock"`.
- `logActivity` dipanggil di `adjustHandler` saja (satu-satunya mutating handler); GET tidak logging.
- Reuse permission existing FG master (`inventory:fg:read`/`inventory:fg:write`) — tidak ada permission granular khusus stock di fase ini.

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

---

## 6. Error Catalog

| HTTP  | Code           | Pesan                              | Trigger                                                                 |
| ----- | --------------- | ------------------------------------ | -------------------------------------------------------------------------- |
| `401` | `UNAUTHORIZED`  | Token tidak ada atau expired         | Header `Authorization` absen / invalid                                    |
| `403` | `FORBIDDEN`     | Tidak punya izin                     | Tidak punya `inventory:fg:read`/`write`                                    |
| `422` | `VALIDATION_ERROR` | Zod fail (`details` berisi array isu) | `mode`/`qty`/`reason`/`fg_id`/`location_id` tidak valid — via `validate` middleware, lihat [`ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md) |
| `400` | `BAD_REQUEST`   | `"FG tidak ditemukan / sudah dihapus"` | `fg_id` tidak ada di DB atau `deleted_at != null`                          |
| `404` | `NOT_FOUND`     | `"Lokasi tidak ditemukan"`           | `location_id` tidak ada, ATAU ada tapi tipe salah (bukan WH FINISH_GOODS/Outlet) — satu error, tidak dibedakan dari "not found" murni |
| `400` | `BAD_REQUEST`   | `"Konflik data, coba lagi"`          | `P2002` — race pada `upsert` create-branch (lazy seed pertama kali, dua adjust pertama bersamaan) |

Concurrent adjust pada row yang **sudah ada** tidak menghasilkan error — dicegah lewat row lock (`SELECT ... FOR UPDATE`, lihat §2), bukan lewat error handling.

---

## 7. Testing

| File                     | Suite                                                          | Command                                                        |
| ------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------- |
| `stock.service.test.ts`   | `list` / `summary` / `adjust` (business rules + race condition) | `bun test src/test/inventory/fg/stock/stock.service.test.ts`   |
| `stock.routes.test.ts`    | HTTP integration (200/201/401/403)                               | `bun test src/test/inventory/fg/stock/stock.routes.test.ts`    |

**Key test case (race condition):** 2 parallel `adjust({ mode: "IN" })` pada `fg_id`+`location_id` yang sama → qty akhir = jumlah kedua adjust (bukan hilang salah satu) — memverifikasi row lock `FOR UPDATE` benar-benar mencegah lost update.

**Full suite:**

```bash
bun test src/test/inventory/fg/stock
```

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
- **Postman:** `Inventory/FG/Stock/` folder di `docs/postman/erp-flamboyan.postman_collection.json`
- **Frontend contract:** [`frontend-integration.md`](./frontend-integration.md)
