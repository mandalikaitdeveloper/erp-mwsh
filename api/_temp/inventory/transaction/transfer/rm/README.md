# RM Transfer (Backend Scope)

**Status:** ✅ BE implemented (FE TBD)
**Base path:** `/api/app/inventory/transaction/transfer/rm`
**Source path:** `api/src/modules/application/inventory/transaction/transfer/rm/`
**Plan:** [docs/superpowers/plans/2026-05-30-rm-transfer.md](../../../../../superpowers/plans/2026-05-30-rm-transfer.md)
**Design spec:** [docs/superpowers/specs/2026-05-30-rm-transfer-design.md](../../../../../superpowers/specs/2026-05-30-rm-transfer-design.md)

---

## §0. Overview & Ownership

Modul RM Transfer mengelola pergerakan raw material antar warehouse RM (WH RM ↔ WH RM only). Outlet tidak handle RM stock — itu domain Production module (future). FG Transfer = sibling dengan path layout sama, share helper `transfer-workflow.ts` (state machine, qty math, `buildHistoryFromStages`).

**History timeline:** Response (`GET /:id` dan list) include field `history: ResponseTransferHistoryEntryDTO[]` — array timeline **computed** dari per-stage timestamp + actor fields, sorted oldest→newest. No separate log table.

## §1. Database Model

Lihat detail Prisma model di [plan Phase 2](../../../../../superpowers/plans/2026-05-30-rm-transfer.md#phase-2--database-schema-transferstatuslog--rmtransfer--back-pointers).

**Ringkasan tabel:**

| Tabel                  | PK | Kolom kunci                                                                                                  | Index                                          |
|------------------------|----|--------------------------------------------------------------------------------------------------------------|------------------------------------------------|
| `rm_transfers`         | id | doc_number (unique), doc_barcode (unique), source_id, dest_id, status, audit timestamps per stage            | status, source_id, dest_id, created_at         |
| `rm_transfer_items`    | id | transfer_id (FK), rm_id (FK), qty_requested, qty_packed, qty_fulfilled, qty_missing, qty_rejected (Decimal 18,2) | unique(transfer_id, rm_id), rm_id      |
| `rm_transfer_photos`   | id | transfer_id (FK), stage (PACKED/RECEIVED/FULFILLED), url, uploaded_by                                        | (transfer_id, stage)                           |

**Tidak ada `dest_kind`** — RM selalu WH→WH. Tidak ada enum baru — reuse `TransferStatus`, `TransferPhotoStage`, `MovementRefType` semuanya sudah ada dari FG migration.

## §2. Zod Schema & DTO

**Single source of truth:** [`rm-transfer.schema.ts`](../../../../../../src/modules/application/inventory/transaction/transfer/rm/rm-transfer.schema.ts). FE wajib mirror 1:1.

### §2.1 Enum (mirror Prisma)

```ts
export const RMTransferStatusSchema = z.enum([
    "PENDING", "APPROVED", "SHIPMENT", "RECEIVED", "FULFILLMENT",
    "COMPLETED", "PARTIAL", "MISSING", "REJECTED", "CANCELLED",
]);
export const TransferPhotoStageSchema = z.enum(["PACKED", "RECEIVED", "FULFILLED"]);
```

> Tidak ada `TransferDestKindSchema` di RM — RM selalu `WAREHOUSE` ke `WAREHOUSE` dengan `warehouse_type=RAW_MATERIAL`.

### §2.2 Request schema (verbatim)

```ts
export const RequestRMTransferItemSchema = z.object({
    rm_id: z.number().int().positive(),
    qty_requested: z.number().positive(),
});

export const RequestRMTransferSchema = z
    .object({
        source_id: z.number().int().positive(),
        dest_id: z.number().int().positive(),
        notes: z.string().max(500).optional(),
        items: z.array(RequestRMTransferItemSchema).min(1, "Minimal 1 item"),
    })
    .refine((d) => d.source_id !== d.dest_id, {
        message: "Source dan destination tidak boleh sama",
        path: ["dest_id"],
    });

export const RequestUpdateRMTransferSchema = z.object({
    notes: z.string().max(500).optional(),
    items: z.array(RequestRMTransferItemSchema).min(1).optional(),
});

export const RequestUpdateRMTransferStatusItemSchema = z.object({
    item_id: z.number().int().positive(),
    qty_packed: z.number().nonnegative().optional(),
    qty_fulfilled: z.number().nonnegative().optional(),
    qty_missing: z.number().nonnegative().optional(),
    qty_rejected: z.number().nonnegative().optional(),
    reject_reason: z.string().max(255).optional(),
});

export const RequestUpdateRMTransferStatusPhotoSchema = z.object({
    stage: TransferPhotoStageSchema,
    url: z.string().url().max(500),
});

export const RequestUpdateRMTransferStatusSchema = z.object({
    status: RMTransferStatusSchema,
    items: z.array(RequestUpdateRMTransferStatusItemSchema).optional(),
    photos: z.array(RequestUpdateRMTransferStatusPhotoSchema).optional(),
    cancel_reason: z.string().max(255).optional(),
});
```

> Qty fields pakai `z.number().positive()` / `z.number().nonnegative()` (decimal numeric) — bukan `.int()`. BE store sebagai `Prisma.Decimal(18,2)`.

### §2.3 Query & Param

```ts
export const RMTransferParamSchema = z.object({
    id: z.coerce.number().int().positive(),
});

export const QueryRMTransferSchema = z.object({
    page: z.coerce.number().int().min(1).optional(),
    take: z.coerce.number().int().min(1).max(100).optional(),
    search: z.string().optional(),
    status: RMTransferStatusSchema.optional(),
    source_id: z.coerce.number().int().positive().optional(),
    dest_id: z.coerce.number().int().positive().optional(),
    date_from: z.string().datetime().optional(),
    date_to: z.string().datetime().optional(),
    sortBy: z.enum(["doc_number", "status", "created_at"]).optional(),
    sortOrder: z.enum(["asc", "desc"]).optional(),
});
```

### §2.4 Response (verbatim)

```ts
export const ResponseRMTransferItemSchema = z.object({
    id: z.number(),
    rm_id: z.number(),
    rm_barcode: z.string().nullable(),
    rm_name: z.string(),
    unit: z.string(),
    qty_requested: z.number(),
    qty_packed: z.number(),
    qty_fulfilled: z.number(),
    qty_missing: z.number(),
    qty_rejected: z.number(),
    reject_reason: z.string().nullable(),
});

export const ResponseRMTransferPhotoSchema = z.object({
    id: z.number(),
    stage: TransferPhotoStageSchema,
    url: z.string(),
    uploaded_by: z.string(),
    uploaded_at: z.string(),
});

export const ResponseRMTransferLocationSchema = z.object({
    id: z.number(),
    code: z.string(),
    name: z.string(),
});

export const ResponseTransferHistoryEntrySchema = z.object({
    from_status: RMTransferStatusSchema.nullable(),
    to_status: RMTransferStatusSchema,
    actor_email: z.string(),
    note: z.string().nullable(),
    created_at: z.string(),
});

export const ResponseRMTransferSchema = z.object({
    id: z.number(),
    doc_number: z.string(),
    doc_barcode: z.string(),
    source: ResponseRMTransferLocationSchema,
    dest: ResponseRMTransferLocationSchema,
    status: RMTransferStatusSchema,
    notes: z.string().nullable(),
    items: z.array(ResponseRMTransferItemSchema),
    photos: z.array(ResponseRMTransferPhotoSchema),
    history: z.array(ResponseTransferHistoryEntrySchema),
    approved_at: z.string().nullable(),  approved_by: z.string().nullable(),
    shipped_at: z.string().nullable(),   shipped_by: z.string().nullable(),
    received_at: z.string().nullable(),  received_by: z.string().nullable(),
    fulfilled_at: z.string().nullable(), fulfilled_by: z.string().nullable(),
    cancelled_at: z.string().nullable(), cancelled_by: z.string().nullable(),
    cancel_reason: z.string().nullable(),
    created_by: z.string(),
    created_at: z.string(),
    updated_at: z.string(),
});
```

> **Bedakan vs FG:** `ResponseRMTransferItemSchema` punya `rm_barcode` (bukan `fg_code`) + tambahan `unit: string` (dari `raw_material.unit_raw_material.name`). `dest` di RM = `ResponseRMTransferLocationSchema` polos (tanpa `kind`).

### §2.5 Exported DTO

| DTO | Bentuk |
|---|---|
| `RequestRMTransferDTO`, `RequestRMTransferItemDTO`, `RequestUpdateRMTransferDTO` | `z.infer<typeof …>` |
| `RequestUpdateRMTransferStatusDTO`, `RequestUpdateRMTransferStatusItemDTO`, `RequestUpdateRMTransferStatusPhotoDTO` | `z.infer<typeof …>` |
| `QueryRMTransferDTO`, `RMTransferParamDTO` | `z.infer<typeof …>` |
| `ResponseRMTransferDTO`, `ResponseRMTransferItemDTO`, `ResponseRMTransferPhotoDTO`, `ResponseRMTransferLocationDTO`, `ResponseTransferHistoryEntryDTO` | `z.infer<typeof …>` |
| `RMTransferStatus`, `TransferPhotoStage` | enum alias |

## §3. Endpoint

| # | Method | Path             | Status | Auth | Body / Query                                       | BE       | FE       |
|---|--------|------------------|--------|------|----------------------------------------------------|----------|----------|
| 1 | GET    | `/`              | 200    | ✅   | `QueryRMTransferSchema`                            | ✅ Ready | 🚧 TBD   |
| 2 | GET    | `/export`        | 200    | ✅   | `QueryRMTransferSchema`                            | ✅ Ready | 🚧 TBD   |
| 3 | GET    | `/:id`           | 200    | ✅   | -                                                  | ✅ Ready | 🚧 TBD   |
| 4 | POST   | `/`              | 201    | ✅   | `RequestRMTransferSchema`                          | ✅ Ready | 🚧 TBD   |
| 5 | PUT    | `/:id`           | 200    | ✅   | `RequestUpdateRMTransferSchema` (PENDING only)     | ✅ Ready | 🚧 TBD   |
| 6 | PATCH  | `/:id/status`    | 200    | ✅   | `RequestUpdateRMTransferStatusSchema`              | ✅ Ready | 🚧 TBD   |

Auth: Bearer PASETO (header `Authorization: Bearer <access_token>`). Mount: `transfer.route.ts` → `/rm`.

**Status legend:** ✅ Ready = sudah lolos integration-ready gate (`module-documentation` §C). 🚧 TBD = FE belum implement; kontrak (schema + service + hooks) ada di [`frontend-integration.md`](./frontend-integration.md).

## §4. Workflow State Machine

Identik FG (state machine reusable via `canTransition`/`assertTransition` di shared helper `api/src/lib/transfer-workflow.ts`).

```mermaid
stateDiagram-v2
    [*] --> PENDING : POST /
    PENDING --> APPROVED : PATCH status=APPROVED
    PENDING --> CANCELLED : PATCH status=CANCELLED
    APPROVED --> SHIPMENT : PATCH status=SHIPMENT
    APPROVED --> CANCELLED : PATCH status=CANCELLED
    SHIPMENT --> RECEIVED : PATCH status=RECEIVED
    RECEIVED --> FULFILLMENT : PATCH status=FULFILLMENT
    FULFILLMENT --> COMPLETED : derived from qty
    FULFILLMENT --> PARTIAL : derived from qty
    FULFILLMENT --> MISSING : derived from qty
    FULFILLMENT --> REJECTED : derived from qty (terminal Phase 1)
    COMPLETED --> [*]
    PARTIAL --> [*]
    MISSING --> [*]
    REJECTED --> [*]
    CANCELLED --> [*]
```

## §5. Stock Impact

Identik pattern FG, qty `Decimal(18,2)`:
- **SHIPMENT** → `RMStock[source].qty -= qty_packed`, create `StockMovement(type=OUT, ref_type=RM_TRANSFER, ref_id)`. Lock via `SELECT … FOR UPDATE` di `rm_stocks`.
- **FULFILLMENT** → `RMStock[dest].qty += qty_fulfilled` (qty fulfilled saja; missing/rejected tidak masuk dest), create `StockMovement(type=IN, ref_type=RM_TRANSFER, ref_id)`. Materialize via `INSERT … ON CONFLICT DO NOTHING` lalu `SELECT … FOR UPDATE`.
- **CANCELLED** dari `PENDING`/`APPROVED` only; tidak menyentuh stock.

## §6. Business Rules

1. `source_id ≠ dest_id` (validate schema-level).
2. Source & dest sama-sama `WAREHOUSE` + `warehouse_type=RAW_MATERIAL`.
3. Semua `rm_id` di items harus exist & `deleted_at IS NULL`.
4. `qty_requested > 0` per item.
5. Saat SHIPMENT: `RMStock[source].qty >= qty_packed` (raise 400 jika tidak cukup, locked row).
6. Saat FULFILLMENT: `|packed - (fulfilled + missing + rejected)| <= 0.0001` per item (tolerance untuk Decimal drift).
7. Transisi state via `canTransition` (raise 400 untuk transisi terlarang).
8. `update` (PUT /:id) hanya saat status `PENDING` (raise 400 jika status lain).
9. `CANCELLED` hanya boleh dari `PENDING`/`APPROVED` (raise 400 jika sudah SHIPMENT+).
10. Prisma error mapping: `P2002 → 409 Conflict`, `P2025 → 404 Not Found` via `rethrowPrismaError` di service layer.

## §7. Error Catalog

Sama dengan FG (lihat [FG scope §7](../fg/README.md#7-error-catalog)), plus:

| HTTP | Pesan |
|------|-------|
| 400  | Source location bukan WH RM |
| 400  | Destination location bukan WH RM |
| 400  | Sebagian RM tidak ditemukan atau sudah dihapus |
| 400  | Stock source tidak cukup untuk RM `<id>` (butuh X, tersedia Y) |
| 400  | packed (X) harus = fulfilled + missing + rejected (selisih max 0.0001) |
| 404  | Transfer atau record terkait tidak ditemukan (P2025) |
| 409  | Konflik data unique constraint pada RM Transfer (P2002) |

## §8. Testing Strategy

- **Helper unit extend** — `api/src/test/lib/transfer-workflow.test.ts` (tolerance + buildHistoryFromStages scenarios)
- **Unit (service)** — `api/src/test/inventory/transaction/transfer/rm/rm-transfer.service.test.ts`:
  - Create: validate WH RM only, RM existence, doc number prefix `RMT-`
  - State transitions dengan Decimal qty (mirror FG, tolerance 0.0001)
  - History log assertion (PENDING + setiap status change)
- **Integration (routes)** — `api/src/test/inventory/transaction/transfer/rm/rm-transfer.route.test.ts`:
  - Full happy-path WH→WH → COMPLETED dengan stock IN/OUT movement
  - Terminal states: PARTIAL/MISSING/REJECTED/tolerance/qtySum-mismatch
  - Edge cases: idempotent re-PATCH, soft-deleted RM, post-PENDING update, no-stock SHIPMENT, CANCEL dari SHIPMENT, wrong item_id
  - List filters: pagination, status, source_id, search, date_from, sortBy
  - CSV export: BOM + Unit column + multi-item expansion

Test DB: `erp_v1_test` (run `NODE_ENV=test bunx prisma migrate deploy` setelah migrate dev).

## §9. Out-of-scope & Deferred

- ❌ Outlet RM stock (domain Production module future)
- ❌ Production line consumption
- ❌ Cross-type WH RM ↔ WH FG
- ❌ Unit conversion (RM bergerak dalam unit native via `raw_material.unit_id`)
- ❌ Return module (REJECTED tetap terminal Phase 1, sama dengan FG)

**Phase 2 hook:** TODO comment di `handleFulfillment` — saat Return module dibangun, refactor untuk auto-create return dari rejected items.

## §10. Lihat juga

- [`api/docs/CONVENTIONS.md`](../../../../../CONVENTIONS.md) — casing, ISO datetime, pagination, sort/filter convention.
- [`api/docs/ERROR_HANDLING.md`](../../../../../ERROR_HANDLING.md) — shape error response & HTTP status mapping (P2002/P2025).
- [`api/docs/AUTH.md`](../../../../../AUTH.md) — PASETO Bearer + refresh-token flow.
- [`api/docs/DATABASE.md`](../../../../../DATABASE.md) — ERD & soft-delete convention.
- [`./frontend-integration.md`](./frontend-integration.md) — kontrak BE→FE (schema mirror + service FULL code + 5 hooks + Mermaid).
- [`../fg/README.md`](../fg/README.md) — sibling FG Transfer (state machine identik).
- [`../README.md`](../README.md) — index modul Transfer (FG + RM).
- [`../../README.md`](../../README.md) — index modul Transaction.
- [Postman collection](../../../../../postman/erp-mandalika.postman_collection.json) — folder `Inventory → Transaction → Transfer → RM`.
