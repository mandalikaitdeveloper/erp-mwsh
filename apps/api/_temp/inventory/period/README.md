# Module: Inventory / Period (Inventory Period Close)

**Base path**: `/api/app/inventory/period`
**Source**: `src/modules/application/inventory/period/`
**Tests**: `src/test/inventory/period/` (belum ada — design-first)
**Prisma model**: `InventoryPeriod`, `StockSnapshot` (belum dimigrasikan)
**Status**: 🔵 Design-first — belum diimplementasikan. Spec: [`docs/superpowers/specs/2026-06-11-inventory-period-close-design.md`](../../../superpowers/specs/2026-06-11-inventory-period-close-design.md)

Modul ini mengelola siklus tutup periode inventori per lokasi per bulan. Setelah Stock Opname selesai, admin menutup periode — sistem mengambil foto (snapshot) stok semua item di lokasi tersebut dan mengunci periode agar history tidak terkontaminasi transaksi bulan berikutnya.

> **Catatan**: Tutup periode **tidak** memblok transaksi masa depan di lokasi yang sama. Snapshot adalah foto titik waktu; `FGStock`/`RMStock` tetap diupdate normal oleh adjust/import/transfer berikutnya.

---

## 1. Scope & Fitur

| Fitur | Endpoint | Catatan |
| :--- | :--- | :--- |
| Tutup periode | `POST /close` | Prerequisite: Stock Opname COMPLETED |
| List periode per lokasi | `GET /:location_id` | Status OPEN/CLOSED semua bulan |
| Historical snapshot stok | `GET /:location_id/snapshot` | Query param: `year`, `month` |
| Movement history per periode | `GET /:location_id/movements` | Query param: `year`, `month`, `entity_type` |

### Out of scope (tidak dihandle di sini)

- Reopen / unlock periode CLOSED — tidak ada; foto frozen permanen.
- Retroactive adjustment untuk periode CLOSED — lihat `monitoring/fg` & `monitoring/rm`.
- Auto-close via scheduler — manual only.
- Notifikasi / reminder tutup periode — TBD di masa depan.
- Stock Opname itu sendiri — lihat `transaction/count/fg` & `transaction/count/rm`.

---

## 2. Arsitektur & Flow

### Layer map

```text
┌────────────── period.route.ts ─────────────────────────────┐
│ Hono router + validateBody(RequestClosePeriodSchema)        │
│ authMiddleware (PASETO Bearer stateless)                    │
└──────────────────────┬─────────────────────────────────────┘
                       ▼
┌──────────── period.controller.ts ──────────────────────────┐
│ - parse body/query via schema                               │
│ - panggil PeriodService                                     │
│ - logActivity("CLOSE_PERIOD", ...)                          │
└──────────────────────┬─────────────────────────────────────┘
                       ▼
┌─────────── period.service.ts ──────────────────────────────┐
│ - close(): validasi chain → $transaction(snapshot + upsert) │
│ - getSnapshot(): query stock_snapshots JOIN periods          │
│ - listMovements(): query stock_movements by date range      │
│ - list(): query inventory_periods per location              │
└──────────────────────┬─────────────────────────────────────┘
                       ▼
              Prisma → PostgreSQL
              + FGCountService / RMCountService (guard SO)
```

### Mermaid: Close Period flow

```mermaid
sequenceDiagram
    autonumber
    actor Admin
    participant R as period.route
    participant C as PeriodController
    participant S as PeriodService
    participant CS as CountService (FG+RM)
    participant DB as Prisma/PG

    Admin->>R: POST /api/app/inventory/period/close
    R->>R: validateBody(RequestClosePeriodSchema)
    R->>C: closePeriodHandler(c)
    C->>S: PeriodService.close({ location_id, year, month, user })

    S->>DB: findUnique StockLocation (soft-delete check)
    DB-->>S: location | null → 404

    S->>DB: findUnique InventoryPeriod (year, month)
    DB-->>S: period.status == CLOSED → 409

    S->>CS: assertNoActiveStockOpname(location_id)
    CS-->>S: throw 422 jika ada SO ACTIVE

    S->>CS: assertStockOpnameCompleted(location_id, year, month)
    CS-->>S: throw 422 jika tidak ada SO COMPLETED

    S->>DB: BEGIN $transaction
    S->>DB: upsert InventoryPeriod → CLOSED, closed_at, closed_by
    S->>DB: SELECT FGStock WHERE location_id=X
    S->>DB: INSERT stock_snapshots (entity_type=FG, ...)
    S->>DB: SELECT RMStock WHERE location_id=X
    S->>DB: INSERT stock_snapshots (entity_type=RM, ...)
    DB-->>S: COMMIT

    C->>DB: logActivity("CLOSE_PERIOD", { location_id, year, month, snapshot_count })
    C-->>Admin: 200 ResponseClosePeriodDTO
```

---

## 3. DTO / Schemas (Proposed — pre-implementation)

**Source**: `src/modules/application/inventory/period/period.schema.ts` 🚧 TBD

> Schema di bawah adalah **proposed** berdasarkan design spec. Setelah implementasi, replace dengan Zod verbatim dari file `.schema.ts`. FE wajib mirror 1:1.

### 3.1 `RequestClosePeriodSchema` — POST /close

```ts
export const RequestClosePeriodSchema = z.object({
  location_id: z.coerce.number().int().positive(),
  year:        z.coerce.number().int().min(2020).max(2100),
  month:       z.coerce.number().int().min(1).max(12),
});

export type RequestClosePeriodDTO = z.input<typeof RequestClosePeriodSchema>;
```

| Field | Type | Required | Constraint | Catatan |
| :--- | :--- | :--- | :--- | :--- |
| `location_id` | `number` | ✅ | `int`, `> 0` | FK ke `StockLocation.id` |
| `year` | `number` | ✅ | `2020–2100` | Tahun periode |
| `month` | `number` | ✅ | `1–12` | Bulan periode |

### 3.2 `ResponseClosePeriodSchema` — response POST /close

```ts
export const ResponseClosePeriodSchema = z.object({
  period_id:      z.number().int(),
  location_id:    z.number().int(),
  year:           z.number().int(),
  month:          z.number().int(),
  status:         z.enum(["OPEN", "CLOSED"]),
  snapshot_count: z.number().int(),
  closed_at:      z.coerce.date(),
  closed_by:      z.string(),
});

export type ResponseClosePeriodDTO = z.infer<typeof ResponseClosePeriodSchema>;
```

### 3.3 `ResponsePeriodSchema` — item dalam GET /:location_id

```ts
export const ResponsePeriodSchema = z.object({
  id:          z.number().int(),
  location_id: z.number().int(),
  year:        z.number().int(),
  month:       z.number().int(),
  status:      z.enum(["OPEN", "CLOSED"]),
  closed_at:   z.coerce.date().nullable(),
  closed_by:   z.string().nullable(),
  created_at:  z.coerce.date(),
});

export type ResponsePeriodDTO = z.infer<typeof ResponsePeriodSchema>;
```

### 3.4 `QueryPeriodSnapshotSchema` — GET /:location_id/snapshot

```ts
export const QueryPeriodSnapshotSchema = z.object({
  year:        z.coerce.number().int().min(2020).max(2100),
  month:       z.coerce.number().int().min(1).max(12),
  entity_type: z.enum(["FG", "RM"]).optional(),
});

export type QueryPeriodSnapshotDTO = z.infer<typeof QueryPeriodSnapshotSchema>;
```

### 3.5 `QueryPeriodMovementsSchema` — GET /:location_id/movements

```ts
export const QueryPeriodMovementsSchema = z.object({
  year:        z.coerce.number().int().min(2020).max(2100),
  month:       z.coerce.number().int().min(1).max(12),
  entity_type: z.enum(["FG", "RM"]).optional(),
});

export type QueryPeriodMovementsDTO = z.infer<typeof QueryPeriodMovementsSchema>;
```

### 3.6 Response snapshot item

```ts
export const ResponseSnapshotItemSchema = z.object({
  entity_type: z.enum(["FG", "RM"]),
  entity_id:   z.number().int(),
  code:        z.string(),
  name:        z.string(),
  qty:         z.number(),
});

export const ResponseSnapshotSchema = z.object({
  period: ResponsePeriodSchema,
  items:  z.array(ResponseSnapshotItemSchema),
});

export type ResponseSnapshotDTO = z.infer<typeof ResponseSnapshotSchema>;
```

### 3.7 Enum referensi (Prisma)

```prisma
enum PeriodStatus {
  OPEN
  CLOSED
}

enum MovementEntityType {
  FG
  RM
}
```

`MovementEntityType` sudah ada di schema (dipakai `StockMovement`). `PeriodStatus` baru — perlu migrasi.

---

## 4. Routing

Semua endpoint terproteksi `authMiddleware` (PASETO Bearer stateless).
Path prefix: `/api/app/inventory/period`

| # | Method | Path | Body / Query | Response (status) | Error utama |
| :-- | :--- | :--- | :--- | :--- | :--- |
| 1 | POST | `/close` | `RequestClosePeriodDTO` (JSON) | `ResponseClosePeriodDTO` (**200**) | 404, 409, 422 |
| 2 | GET | `/:location_id` | — | `ResponsePeriodDTO[]` (**200**) | 404 |
| 3 | GET | `/:location_id/snapshot` | `QueryPeriodSnapshotDTO` | `ResponseSnapshotDTO` (**200**) | 404, 400 |
| 4 | GET | `/:location_id/movements` | `QueryPeriodMovementsDTO` | `StockMovement[]` paged (**200**) | 404, 400 |

> `POST /close` status 200 (bukan 201) karena ini state update pada `InventoryPeriod` (upsert), bukan create resource baru.

---

## 5. Database / Indexes

### Model `InventoryPeriod` (baru)

```prisma
enum PeriodStatus {
  OPEN
  CLOSED
}

model InventoryPeriod {
  id          Int          @id @default(autoincrement())
  location_id Int
  year        Int
  month       Int
  status      PeriodStatus @default(OPEN)
  closed_at   DateTime?
  closed_by   String?      @db.VarChar(100)
  created_at  DateTime     @default(now())

  location  StockLocation  @relation(fields: [location_id], references: [id])
  snapshots StockSnapshot[]

  @@unique([location_id, year, month])
  @@index([location_id, status])
  @@map("inventory_periods")
}
```

### Model `StockSnapshot` (baru)

```prisma
model StockSnapshot {
  id          Int                @id @default(autoincrement())
  period_id   Int
  entity_type MovementEntityType
  entity_id   Int
  qty         Decimal            @db.Decimal(18, 2)
  created_at  DateTime           @default(now())

  period InventoryPeriod @relation(fields: [period_id], references: [id])

  @@unique([period_id, entity_type, entity_id])
  @@index([period_id, entity_type])
  @@map("stock_snapshots")
}
```

Migrasi: **belum ada** — perlu `prisma migrate dev` setelah model ditambah ke `schema.prisma`.

---

## 6. Error catalog

| HTTP | Code | Pesan | Trigger |
| :--- | :--- | :--- | :--- |
| 400 | `VALIDATION_ERROR` | `Validation Error` | Body/query gagal Zod parse |
| 404 | `LOCATION_NOT_FOUND` | `Location not found` | `location_id` tidak exist atau soft-deleted |
| 404 | `PERIOD_NOT_FOUND` | `Period not found` | GET snapshot/movements — periode belum pernah di-close |
| 409 | `PERIOD_ALREADY_CLOSED` | `Period already closed` | POST /close pada periode yg sudah CLOSED |
| 422 | `ACTIVE_STOCK_OPNAME` | `Ada stock opname aktif di lokasi ini` | `assertNoActiveStockOpname` — ada Count ACTIVE |
| 422 | `STOCK_OPNAME_REQUIRED` | `Stock opname belum selesai untuk periode ini` | `assertStockOpnameCompleted` — tidak ada Count COMPLETED |
| 500 | — | `Internal Server Error` | Error tak terduga |

---

## 7. Testing

Lokasi: `src/test/inventory/period/` 🚧 TBD — belum ada test (design-first).

Test yang perlu dibuat saat implementasi:
- `period.service.test.ts`: close(), getSnapshot(), listMovements(), list()
- `period.route.test.ts`: HTTP endpoint testing

Suite minimum:
| Suite | Test cases |
| :--- | :--- |
| `close()` | location not found, period already closed, no completed SO, active SO blocked, happy path (snapshot count correct) |
| `getSnapshot()` | period not found, FG-only filter, RM-only filter, combined |
| `listMovements()` | date range filter, entity_type filter |
| `list()` | all periods for location (OPEN + CLOSED) |

Jalankan (setelah impl):
```bash
rtk bun test src/test/inventory/period/
```

---

## 8. Activity log

```ts
{
  activity:    "CLOSE_PERIOD",
  description: "Period {year}-{month} closed for location {location_id}",
  email:       user.email,
}
```

---

## 9. Checklist saat implementasi

- [ ] Tambah `InventoryPeriod` + `StockSnapshot` + `PeriodStatus` enum ke `prisma/schema.prisma`
- [ ] Jalankan `prisma migrate dev --name inventory_period_close`
- [ ] Buat `period.schema.ts` — replace proposed schema di atas dengan Zod verbatim
- [ ] TDD: tulis `period.service.test.ts` sebelum `period.service.ts`
- [ ] Implementasi `period.service.ts` + `period.controller.ts` + `period.route.ts`
- [ ] Mount di `inventory.route.ts`: `.route("/period", periodRoute)`
- [ ] Update `api/docs/application/inventory/period/README.md` — replace proposed schema dengan verbatim
- [ ] Update status di `api/docs/application/inventory/README.md` → ✅ BE implemented
- [ ] `rtk tsc --noEmit` clean
- [ ] `rtk bun test src/test/inventory/period/` pass

---

## 10. Referensi silang

- Design spec: [`docs/superpowers/specs/2026-06-11-inventory-period-close-design.md`](../../../superpowers/specs/2026-06-11-inventory-period-close-design.md)
- Konvensi global: [`../../CONVENTIONS.md`](../../CONVENTIONS.md) · [`../../ERROR_HANDLING.md`](../../ERROR_HANDLING.md) · [`../../AUTH.md`](../../AUTH.md) · [`../../DATABASE.md`](../../DATABASE.md)
- Stock Opname (prerequisite): `docs/application/inventory/transaction/count/`
- FG Stock monitoring: [`../monitoring/fg/README.md`](../monitoring/fg/README.md)
- RM Stock monitoring: [`../monitoring/rm/README.md`](../monitoring/rm/README.md)
- StockMovement (ledger): `prisma/schema.prisma` model `StockMovement`
- FE contract: [`./frontend-integration.md`](./frontend-integration.md)
