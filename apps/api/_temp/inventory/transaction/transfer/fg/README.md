# FG Transfer (Backend Scope)

**Status:** ✅ BE implemented (FE TBD)
**Base path:** `/api/app/inventory/transaction/transfer/fg`
**Source path:** `api/src/modules/application/inventory/transaction/transfer/fg/`
**Plan:** [docs/superpowers/plans/2026-05-30-fg-transfer.md](../../../../../superpowers/plans/2026-05-30-fg-transfer.md)
**Design spec:** [docs/superpowers/specs/2026-05-30-fg-transfer-design.md](../../../../../superpowers/specs/2026-05-30-fg-transfer-design.md)

---

## §0. Overview & Ownership

Modul FG Transfer mengelola pergerakan barang Finish Goods antar lokasi:
- **WH FG ↔ WH FG** — transfer antar warehouse Finish Goods (internal).
- **WH FG → Outlet** — delivery order dari warehouse ke outlet (sebelumnya 2 modul di api_temp: TG + DO; di sini disatukan karena flow & stock-impact identik).

Owner module: backend team. Konsumen FE: aplikasi gudang & outlet (mobile-first untuk SHIPMENT/RECEIVED/FULFILLMENT, desktop untuk APPROVAL).

**History timeline:** Sejak amendment 2026-05-30 (drop TransferStatusLog), response (`GET /:id` dan list) include field `history: ResponseTransferHistoryEntryDTO[]` — array timeline **computed** dari per-stage timestamp + actor fields (created/approved/shipped/received/fulfilled/cancelled). No separate log table. Sorted oldest→newest.

## §1. Database Model

Lihat detail Prisma model di [plan Phase 2](../../../../../superpowers/plans/2026-05-30-fg-transfer.md#phase-2--database-schema).

**Ringkasan tabel:**

| Tabel                 | PK | Kolom kunci                                                                                                | Index                                          |
|-----------------------|----|------------------------------------------------------------------------------------------------------------|------------------------------------------------|
| `fg_transfers`        | id | doc_number (unique), doc_barcode (unique), source_id, dest_id, dest_kind, status, audit timestamps per stage | status, source_id, dest_id, created_at         |
| `fg_transfer_items`   | id | transfer_id (FK), fg_id (FK), qty_requested, qty_packed, qty_fulfilled, qty_missing, qty_rejected (Int)    | unique(transfer_id, fg_id), fg_id              |
| `fg_transfer_photos`  | id | transfer_id (FK), stage (PACKED/RECEIVED/FULFILLED), url, uploaded_by                                      | (transfer_id, stage)                           |

**StockMovement (modified):** tambah kolom nullable `ref_type` (enum `MovementRefType { FG_TRANSFER, RM_TRANSFER }`) + `ref_id` (Int). Index composite `[ref_type, ref_id]` untuk lookup "semua movement dari transfer X". `RM_TRANSFER` ditambah sekarang supaya RM Transfer nanti tidak perlu migration baru.

## §2. Zod Schema & DTO

**Single source of truth:** [`fg-transfer.schema.ts`](../../../../../../src/modules/application/inventory/transaction/transfer/fg/fg-transfer.schema.ts). FE wajib mirror 1:1.

### §2.1 Enum (mirror Prisma)

```ts
export const FGTransferStatusSchema = z.enum([
    "PENDING", "APPROVED", "SHIPMENT", "RECEIVED", "FULFILLMENT",
    "COMPLETED", "PARTIAL", "MISSING", "REJECTED", "CANCELLED",
]);
export const TransferDestKindSchema = z.enum(["WAREHOUSE", "OUTLET"]);
export const TransferPhotoStageSchema = z.enum(["PACKED", "RECEIVED", "FULFILLED"]);
```

### §2.2 Request schema (verbatim)

```ts
export const RequestFGTransferItemSchema = z.object({
    fg_id: z.number().int().positive(),
    qty_requested: z.number().int().positive(),
});

export const RequestFGTransferSchema = z
    .object({
        source_id: z.number().int().positive(),
        dest_id: z.number().int().positive(),
        dest_kind: TransferDestKindSchema,
        notes: z.string().max(500).optional(),
        items: z.array(RequestFGTransferItemSchema).min(1, "Minimal 1 item"),
    })
    .refine((d) => d.source_id !== d.dest_id, {
        message: "Source dan destination tidak boleh sama",
        path: ["dest_id"],
    });

export const RequestUpdateFGTransferSchema = z.object({
    notes: z.string().max(500).optional(),
    items: z.array(RequestFGTransferItemSchema).min(1).optional(),
});

export const RequestUpdateFGTransferStatusItemSchema = z.object({
    item_id: z.number().int().positive(),
    qty_packed: z.number().int().min(0).optional(),
    qty_fulfilled: z.number().int().min(0).optional(),
    qty_missing: z.number().int().min(0).optional(),
    qty_rejected: z.number().int().min(0).optional(),
    reject_reason: z.string().max(255).optional(),
});

export const RequestUpdateFGTransferStatusPhotoSchema = z.object({
    stage: TransferPhotoStageSchema,
    url: z.string().url().max(500),
});

export const RequestUpdateFGTransferStatusSchema = z.object({
    status: FGTransferStatusSchema,
    items: z.array(RequestUpdateFGTransferStatusItemSchema).optional(),
    photos: z.array(RequestUpdateFGTransferStatusPhotoSchema).optional(),
    cancel_reason: z.string().max(255).optional(),
});
```

### §2.3 Query & Param

```ts
export const FGTransferParamSchema = z.object({
    id: z.coerce.number().int().positive(),
});

export const QueryFGTransferSchema = z.object({
    page: z.coerce.number().int().min(1).optional(),
    take: z.coerce.number().int().min(1).max(100).optional(),
    search: z.string().optional(),
    status: FGTransferStatusSchema.optional(),
    source_id: z.coerce.number().int().positive().optional(),
    dest_id: z.coerce.number().int().positive().optional(),
    dest_kind: TransferDestKindSchema.optional(),
    date_from: z.string().datetime().optional(),
    date_to: z.string().datetime().optional(),
    sortBy: z.enum(["doc_number", "status", "created_at"]).optional(),
    sortOrder: z.enum(["asc", "desc"]).optional(),
});
```

### §2.4 Response (verbatim)

```ts
export const ResponseFGTransferItemSchema = z.object({
    id: z.number(),
    fg_id: z.number(),
    fg_code: z.string(),
    fg_name: z.string(),
    qty_requested: z.number(),
    qty_packed: z.number(),
    qty_fulfilled: z.number(),
    qty_missing: z.number(),
    qty_rejected: z.number(),
    reject_reason: z.string().nullable(),
});

export const ResponseFGTransferPhotoSchema = z.object({
    id: z.number(),
    stage: TransferPhotoStageSchema,
    url: z.string(),
    uploaded_by: z.string(),
    uploaded_at: z.string(),
});

export const ResponseFGTransferLocationSchema = z.object({
    id: z.number(),
    code: z.string(),
    name: z.string(),
});

export const ResponseFGTransferDestSchema = ResponseFGTransferLocationSchema.extend({
    kind: TransferDestKindSchema,
});

export const ResponseTransferHistoryEntrySchema = z.object({
    from_status: FGTransferStatusSchema.nullable(),
    to_status: FGTransferStatusSchema,
    actor_email: z.string(),
    note: z.string().nullable(),
    created_at: z.string(),
});

export const ResponseFGTransferSchema = z.object({
    id: z.number(),
    doc_number: z.string(),
    doc_barcode: z.string(),
    source: ResponseFGTransferLocationSchema,
    dest: ResponseFGTransferDestSchema,
    status: FGTransferStatusSchema,
    notes: z.string().nullable(),
    items: z.array(ResponseFGTransferItemSchema),
    photos: z.array(ResponseFGTransferPhotoSchema),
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

### §2.5 Exported DTO

| DTO | Bentuk |
|---|---|
| `RequestFGTransferDTO`, `RequestFGTransferItemDTO`, `RequestUpdateFGTransferDTO` | `z.infer<typeof …>` |
| `RequestUpdateFGTransferStatusDTO`, `RequestUpdateFGTransferStatusItemDTO` | `z.infer<typeof …>` |
| `QueryFGTransferDTO`, `FGTransferParamDTO` | `z.infer<typeof …>` |
| `ResponseFGTransferDTO`, `ResponseFGTransferItemDTO`, `ResponseFGTransferPhotoDTO`, `ResponseTransferHistoryEntryDTO` | `z.infer<typeof …>` |
| `FGTransferStatus`, `TransferDestKind`, `TransferPhotoStage` | enum alias |

## §3. Endpoint

| # | Method | Path             | Status | Auth | Body / Query                                   | BE       | FE       |
|---|--------|------------------|--------|------|------------------------------------------------|----------|----------|
| 1 | GET    | `/`              | 200    | ✅   | `QueryFGTransferSchema`                        | ✅ Ready | 🚧 TBD   |
| 2 | GET    | `/export`        | 200    | ✅   | `QueryFGTransferSchema`                        | ✅ Ready | 🚧 TBD   |
| 3 | GET    | `/:id`           | 200    | ✅   | -                                              | ✅ Ready | 🚧 TBD   |
| 4 | POST   | `/`              | 201    | ✅   | `RequestFGTransferSchema`                      | ✅ Ready | 🚧 TBD   |
| 5 | PUT    | `/:id`           | 200    | ✅   | `RequestUpdateFGTransferSchema` (PENDING only) | ✅ Ready | 🚧 TBD   |
| 6 | PATCH  | `/:id/status`    | 200    | ✅   | `RequestUpdateFGTransferStatusSchema`                 | ✅ Ready | 🚧 TBD   |

Auth: Bearer PASETO (header `Authorization: Bearer <access_token>`). Diwarisi dari mount inventory.

**Status legend:** ✅ Ready = sudah lolos integration-ready gate (`module-documentation` §C). 🚧 TBD = FE belum implement; kontrak (schema + service + hooks) ada di [`frontend-integration.md`](./frontend-integration.md).

## §4. Workflow State Machine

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

Helper: `api/src/lib/transfer-workflow.ts` (`canTransition`, `assertTransition`).

## §5. Stock Impact

Lihat tabel detail di [spec §3](../../../../../superpowers/specs/2026-05-30-fg-transfer-design.md#3-stock-impact-per-state).

**Singkat:**
- **SHIPMENT** → `FGStock[source].qty -= qty_packed`, create `StockMovement(type=OUT, ref_type=FG_TRANSFER, ref_id=transfer.id)`.
- **FULFILLMENT** → `FGStock[dest].qty += qty_fulfilled` (qty fulfilled saja, bukan packed; missing/rejected tidak masuk dest), create `StockMovement(type=IN, ref_type=FG_TRANSFER, ref_id)`.
- State lain tidak menyentuh stock.
- **CANCELLED hanya dari PENDING/APPROVED** — stock belum tergerak, no rollback needed.

## §6. Business Rules

1. `source_id ≠ dest_id` (validate schema-level).
2. Source location wajib `WAREHOUSE` + `warehouse_type=FINISH_GOODS`.
3. Destination location wajib:
   - `dest_kind=WAREHOUSE` → `WAREHOUSE` + `warehouse_type=FINISH_GOODS`
   - `dest_kind=OUTLET` → `OUTLET`
4. Semua `fg_id` di items harus exist & `deleted_at IS NULL`.
5. `qty_requested > 0` per item (Zod `.positive()`).
6. Saat SHIPMENT: `FGStock[source].qty >= qty_packed` (raise 400 jika tidak cukup).
7. Saat FULFILLMENT: `qty_packed == qty_fulfilled + qty_missing + qty_rejected` per item (raise 400 jika sum mismatch).
8. Transisi state via `canTransition` (raise 400 untuk transisi terlarang).
9. `update` (PUT /:id) hanya saat status `PENDING` (raise 400 jika status lain).
10. `CANCELLED` hanya boleh dari `PENDING` atau `APPROVED` (raise 400 jika sudah SHIPMENT+).

## §7. Error Catalog

Lihat [spec §8](../../../../../superpowers/specs/2026-05-30-fg-transfer-design.md#8-error-catalog).

## §8. Testing Strategy

- **Unit (service)** — di `api/src/test/inventory/transaction/transfer/fg/fg-transfer.service.test.ts`:
  - Create: validate source/dest type, FG existence, doc number prefix `FGT-`.
  - State transitions: APPROVED, SHIPMENT (deduct + movement), RECEIVED, FULFILLMENT (add + auto-derive status), CANCELLED (only from PENDING/APPROVED).
  - Qty math: validateQtySum throw on mismatch, deriveStatusFromQty per skenario.
- **Integration (routes)** — di `api/src/test/inventory/transaction/transfer/fg/fg-transfer.route.test.ts`:
  - Full happy-path: POST create → APPROVED → SHIPMENT → RECEIVED → FULFILLMENT COMPLETED.
  - Validation: 422 untuk body invalid, 400 untuk business rule, 404 untuk transfer not found.
  - CSV export: BOM + content-type.
- **Helper unit** — `api/src/test/lib/transfer-workflow.test.ts`, `api/src/test/lib/doc-number.test.ts`.

Test DB: `erp_v1_test` (run `NODE_ENV=test bunx prisma migrate deploy` setelah migrate dev).

## §9. Out-of-scope & Deferred

Lihat [spec §9](../../../../../superpowers/specs/2026-05-30-fg-transfer-design.md#9-dependency--deferred).

**Phase 2 hook:** TODO comment di `handleFulfillment` — saat Return module dibangun, refactor untuk auto-create `ReturnService.createFromRejection`.

## §10. Lihat juga

- [`api/docs/CONVENTIONS.md`](../../../../../CONVENTIONS.md) — casing, ISO datetime, pagination, sort/filter convention.
- [`api/docs/ERROR_HANDLING.md`](../../../../../ERROR_HANDLING.md) — shape error response & HTTP status mapping.
- [`api/docs/AUTH.md`](../../../../../AUTH.md) — PASETO Bearer + refresh-token flow.
- [`api/docs/DATABASE.md`](../../../../../DATABASE.md) — ERD & soft-delete convention.
- [`./frontend-integration.md`](./frontend-integration.md) — kontrak BE→FE (schema mirror + service FULL code + 5 hooks + Mermaid).
- [`../README.md`](../README.md) — index modul Transfer (FG + RM).
- [`../../README.md`](../../README.md) — index modul Transaction.
- [Postman collection](../../../../../postman/erp-mandalika.postman_collection.json) — folder `Inventory → Transaction → Transfer → FG`.
