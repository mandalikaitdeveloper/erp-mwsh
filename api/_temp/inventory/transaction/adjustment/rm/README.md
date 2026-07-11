# Module: Inventory / Transaction / Adjustment / RM (Manual Adjustment)

> **Status:** 📋 Spec approved 2026-06-11 · BE not yet implemented
> **Spec:** [`../../../../../superpowers/specs/2026-06-11-rm-adjustment-design.md`](../../../../../superpowers/specs/2026-06-11-rm-adjustment-design.md)
> **Design spec:** see link above

**Base path**: `/api/app/inventory/transaction/adjustment/rm`
**Source**: `api/src/modules/application/inventory/transaction/adjustment/rm/`
**Shared service**: `api/src/modules/application/inventory/transaction/adjustment/adjustment.service.ts`
**Shared schema**: `api/src/modules/application/inventory/transaction/adjustment/adjustment.schema.ts`
**Tests**: `api/src/test/inventory/transaction/adjustment/`
**Prisma models**: `Adjustment`, `AdjustmentItem` (qty `Decimal(18,2)`)
**Lock helper export**: `assertNoActiveAdjustment(tx, location_id, excludeId?)` — dipakai `rm-transfer.service.ts`, `fg-transfer.service.ts`, `rm-stock.service.ts`, `fg-stock.service.ts`, `rm-count.service.ts`, `fg-count.service.ts`, `outlet-count.service.ts`.

---

## 1. Scope & Fitur

Workflow koreksi stok RM secara formal dengan **approval gate** — requester buat session DRAFT, tambah item, submit → MANAGER review → approve (stock committed) atau reject. Coexists dengan monitoring adjust (quick-fix, ungated).

| #   | Fitur                  | Endpoint                     | Permission                | Status         |
| --- | ---------------------- | ---------------------------- | ------------------------- | -------------- |
| 1   | Create session         | `POST /`                     | Permission-gated (create) | 201            |
| 2   | List sessions          | `GET /`                      | Authenticated             | 200            |
| 3   | Detail session         | `GET /:id`                   | Authenticated             | 200            |
| 4   | Add item               | `POST /:id/items`            | Creator / MANAGER         | 201            |
| 5   | Update item qty        | `PATCH /:id/items/:item_id`  | Creator / MANAGER         | 200            |
| 6   | Remove item            | `DELETE /:id/items/:item_id` | Creator / MANAGER         | 200            |
| 7   | Submit for review      | `POST /:id/submit`           | Creator                   | 200            |
| 8   | Approve (commit stock) | `POST /:id/approve`          | **MANAGER only**          | 200            |
| 9   | Reject                 | `POST /:id/reject`           | **MANAGER only**          | 200            |
| 10  | Revise (back to DRAFT) | `POST /:id/revise`           | Creator                   | 200            |
| 11  | Cancel                 | `POST /:id/cancel`           | Creator / MANAGER         | 200            |
| 12  | Export CSV             | `GET /:id/export`            | Authenticated             | 200 (text/csv) |

**Out of scope:** multi-location per session, line-by-line approval, photo evidence, bulk CSV import of adjustments, auto-adjustment / cron, variance threshold auto-flag.

**Yang spesifik RM:**

- Location: **WAREHOUSE only** (`warehouse_type=RAW_MATERIAL`). Service throws 400 untuk lokasi bukan WH RM.
- Qty type: `Decimal(18,2)` — input `multipleOf(0.01)` (controller-level validation), display 2-decimal.
- Doc prefix: `ADJ-YYYYMM-NNN`.
- `entity_type = "RM"` — injected by route, NOT in request body.
- Entity model: `RawMaterial` — controller maps `rm_id` → `entity_id` before calling service.

---

## 2. Arsitektur & Flow

```
HTTP (Hono) → RM controller (entity_type injection + Decimal validation) → shared service ($transaction, Prisma.Decimal) → Prisma → adjustments + adjustment_items + rm_stocks + stock_movements
```

State machine:

```
                              ┌──────────┐
                              │ APPROVED │ terminal — stock committed
                              └────▲─────┘
                                   │ approve (MANAGER)
  ┌───────┐  submit()  ┌─────────┐│
  │ DRAFT │───────────→│ PENDING │┤
  └───┬───┘            └────┬────┘│
      │                     │     │ reject (MANAGER)
      │ cancel              │     ↓
      │              ┌──────┴──────┐
      │              │  REJECTED   │
      │              └──────┬──────┘
      │                     │ revise (creator) → DRAFT (revision_count++)
      ↓                     │
 ┌───────────┐              │
 │ CANCELLED │◄─────────────┘ (also terminal from REJECTED)
 └───────────┘
```

**Key difference from Count:** No line-by-line approval — entire session approved/rejected as a unit.

`approve()` flow (Decimal arithmetic dalam `$transaction`):

1. Validate session=PENDING, all items=SUBMITTED.
2. **Drift guard:** re-check current stock vs `qty_before` — if drifted, throw 409.
3. Per item: `delta = Number(item.delta)` → INSERT StockMovement (ref_type=ADJUSTMENT) → upsert stock table → set item.movement_id.
4. UPDATE Adjustment status=APPROVED.

---

## 3. DTO / Schema

Block Zod verbatim dari `adjustment.schema.ts` (shared):

### §3.1 Enum (mirror Prisma)

```ts
export const AdjustmentEntityTypeSchema = z.enum(["RM", "FG"]);
export type AdjustmentEntityTypeDTO = z.infer<typeof AdjustmentEntityTypeSchema>;

export const AdjustmentStatusSchema = z.enum([
    "DRAFT",
    "PENDING",
    "APPROVED",
    "REJECTED",
    "CANCELLED",
]);
export type AdjustmentStatusDTO = z.infer<typeof AdjustmentStatusSchema>;

export const AdjustmentItemStatusSchema = z.enum(["PENDING", "SUBMITTED", "APPROVED", "REJECTED"]);
export type AdjustmentItemStatusDTO = z.infer<typeof AdjustmentItemStatusSchema>;
```

### §3.2 Request schema

```ts
export const RequestAdjustmentSchema = z.object({
    location_id: z.number().int().positive("Lokasi wajib diisi"),
    reason: z.string().trim().min(1, "Alasan wajib diisi").max(255),
    notes: z.string().max(5000).optional(),
});
export type RequestAdjustmentDTO = z.infer<typeof RequestAdjustmentSchema>;

export const RequestAdjustmentItemSchema = z.object({
    entity_id: z.number().int().positive("Item wajib diisi"),
    qty_after: z.number().nonnegative("Qty harus >= 0"),
    item_reason: z.string().trim().max(255).optional(),
});
export type RequestAdjustmentItemDTO = z.infer<typeof RequestAdjustmentItemSchema>;

export const RequestUpdateAdjustmentItemSchema = z.object({
    qty_after: z.number().nonnegative("Qty harus >= 0"),
    item_reason: z.string().trim().max(255).optional(),
});
export type RequestUpdateAdjustmentItemDTO = z.infer<typeof RequestUpdateAdjustmentItemSchema>;

export const RequestReasonSchema = z.object({
    reason: z.string().trim().min(5, "Alasan minimal 5 karakter").max(255),
});
export type RequestReasonDTO = z.infer<typeof RequestReasonSchema>;
```

> **RM-specific:** Controller applies `multipleOf(0.01)` validation on `qty_after` before calling service. Not in Zod schema (shared across domains).

### §3.3 Query & Param

```ts
export const ADJUSTMENT_SORT_KEYS = [
    "created_at",
    "updated_at",
    "approved_at",
    "code",
    "status",
] as const;

export const AdjustmentParamSchema = z.object({
    id: z.coerce.number().int().positive("ID sesi tidak valid"),
});
export type AdjustmentParamDTO = z.infer<typeof AdjustmentParamSchema>;

export const AdjustmentItemParamSchema = z.object({
    id: z.coerce.number().int().positive("ID sesi tidak valid"),
    item_id: z.coerce.number().int().positive("ID item tidak valid"),
});
export type AdjustmentItemParamDTO = z.infer<typeof AdjustmentItemParamSchema>;

export const QueryAdjustmentSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(500).default(25).optional(),
    search: z.string().trim().min(1).optional(),
    status: AdjustmentStatusSchema.optional(),
    location_id: z.coerce.number().int().positive().optional(),
    period: z
        .string()
        .regex(/^\d{4}-\d{2}$/, "Format YYYY-MM")
        .optional(),
    sortBy: z.enum(ADJUSTMENT_SORT_KEYS).default("created_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryAdjustmentDTO = z.infer<typeof QueryAdjustmentSchema>;
```

### §3.4 Response (verbatim)

```ts
export const InlineEntitySchema = z.object({
    id: z.number(),
    code: z.string().nullable(),
    name: z.string(),
    unit: z.string().nullable(),
});
export type InlineEntityDTO = z.infer<typeof InlineEntitySchema>;

export const ResponseAdjustmentItemSchema = z.object({
    id: z.number(),
    entity_type: AdjustmentEntityTypeSchema,
    entity_id: z.number(),
    entity: InlineEntitySchema,
    qty_before: z.coerce.number(),
    qty_after: z.coerce.number(),
    delta: z.coerce.number(),
    mode: z.enum(["IN", "OUT"]),
    item_reason: z.string().nullable(),
    status: AdjustmentItemStatusSchema,
    movement_id: z.number().nullable(),
});
export type ResponseAdjustmentItemDTO = z.infer<typeof ResponseAdjustmentItemSchema>;

export const ResponseAdjustmentListItemSchema = z.object({
    id: z.number(),
    code: z.string(),
    entity_type: AdjustmentEntityTypeSchema,
    location: z.object({ id: z.number(), code: z.string(), name: z.string() }),
    status: AdjustmentStatusSchema,
    reason: z.string(),
    items_count: z.number(),
    total_delta_in: z.coerce.number(),
    total_delta_out: z.coerce.number(),
    created_by: z.string(),
    created_at: z.coerce.date(),
    approved_at: z.coerce.date().nullable(),
    revision_count: z.number(),
});
export type ResponseAdjustmentListItemDTO = z.infer<typeof ResponseAdjustmentListItemSchema>;

export const ResponseAdjustmentSchema = ResponseAdjustmentListItemSchema.extend({
    notes: z.string().nullable(),
    items: z.array(ResponseAdjustmentItemSchema),
    submitted_at: z.coerce.date().nullable(),
    submitted_by: z.string().nullable(),
    approved_by: z.string().nullable(),
    rejected_at: z.coerce.date().nullable(),
    rejected_by: z.string().nullable(),
    reject_reason: z.string().nullable(),
    cancelled_at: z.coerce.date().nullable(),
    cancelled_by: z.string().nullable(),
    cancel_reason: z.string().nullable(),
    updated_at: z.coerce.date(),
});
export type ResponseAdjustmentDTO = z.infer<typeof ResponseAdjustmentSchema>;
```

> `entity_id` is polymorphic (rm_id OR fg_id). Service resolves entity details via batch `resolveEntityDetails()`. For RM: `entity.code = barcode`, `entity.unit = raw_material.unit.name`.

### §3.5 Exported DTO summary

| DTO                                                                                                      | Bentuk              |
| -------------------------------------------------------------------------------------------------------- | ------------------- |
| `AdjustmentEntityTypeDTO`, `AdjustmentStatusDTO`, `AdjustmentItemStatusDTO`                              | `z.infer<typeof …>` |
| `RequestAdjustmentDTO`, `RequestAdjustmentItemDTO`, `RequestUpdateAdjustmentItemDTO`, `RequestReasonDTO` | `z.infer<typeof …>` |
| `QueryAdjustmentDTO`, `AdjustmentParamDTO`, `AdjustmentItemParamDTO`                                     | `z.infer<typeof …>` |
| `InlineEntityDTO`, `ResponseAdjustmentItemDTO`, `ResponseAdjustmentListItemDTO`, `ResponseAdjustmentDTO` | `z.infer<typeof …>` |

---

## 4. Routing

| #   | Method | Path                  | Status | Auth               | Body / Query                        | BE     | FE     |
| --- | ------ | --------------------- | ------ | ------------------ | ----------------------------------- | ------ | ------ |
| 1   | POST   | `/`                   | 201    | ✅ Permission      | `RequestAdjustmentSchema`           | 🚧 TBD | 🚧 TBD |
| 2   | GET    | `/`                   | 200    | ✅                 | `QueryAdjustmentSchema`             | 🚧 TBD | 🚧 TBD |
| 3   | GET    | `/:id`                | 200    | ✅                 | —                                   | 🚧 TBD | 🚧 TBD |
| 4   | POST   | `/:id/items`          | 201    | ✅ Creator/MANAGER | `RequestAdjustmentItemSchema`       | 🚧 TBD | 🚧 TBD |
| 5   | PATCH  | `/:id/items/:item_id` | 200    | ✅ Creator/MANAGER | `RequestUpdateAdjustmentItemSchema` | 🚧 TBD | 🚧 TBD |
| 6   | DELETE | `/:id/items/:item_id` | 200    | ✅ Creator/MANAGER | —                                   | 🚧 TBD | 🚧 TBD |
| 7   | POST   | `/:id/submit`         | 200    | ✅ Creator         | —                                   | 🚧 TBD | 🚧 TBD |
| 8   | POST   | `/:id/approve`        | 200    | ✅ **MANAGER**     | —                                   | 🚧 TBD | 🚧 TBD |
| 9   | POST   | `/:id/reject`         | 200    | ✅ **MANAGER**     | `RequestReasonSchema`               | 🚧 TBD | 🚧 TBD |
| 10  | POST   | `/:id/revise`         | 200    | ✅ Creator         | —                                   | 🚧 TBD | 🚧 TBD |
| 11  | POST   | `/:id/cancel`         | 200    | ✅ Creator/MANAGER | `RequestReasonSchema`               | 🚧 TBD | 🚧 TBD |
| 12  | GET    | `/:id/export`         | 200    | ✅                 | — (text/csv)                        | 🚧 TBD | 🚧 TBD |

Auth: Bearer PASETO. Mount: `transactionRoute.route("/adjustment/rm", rmAdjustmentRoute)`.

**Status legend:** ✅ Ready = lolos integration-ready gate. 🚧 TBD = belum implement.

---

## 5. Database / Index

```prisma
enum AdjustmentEntityType { RM FG }
enum AdjustmentStatus { DRAFT PENDING APPROVED REJECTED CANCELLED }
enum AdjustmentItemStatus { PENDING SUBMITTED APPROVED REJECTED }

model Adjustment {
  id              Int                 @id @default(autoincrement())
  code            String              @unique @db.VarChar(50)
  entity_type     AdjustmentEntityType
  location_id     Int
  status          AdjustmentStatus    @default(DRAFT)
  reason          String              @db.VarChar(255)
  notes           String?             @db.Text
  created_by      String              @db.VarChar(100)
  submitted_at    DateTime?
  submitted_by    String?             @db.VarChar(100)
  approved_at     DateTime?
  approved_by     String?             @db.VarChar(100)
  rejected_at     DateTime?
  rejected_by     String?             @db.VarChar(100)
  reject_reason   String?             @db.VarChar(255)
  cancelled_at    DateTime?
  cancelled_by    String?             @db.VarChar(100)
  cancel_reason   String?             @db.VarChar(255)
  revision_count  Int                 @default(0)
  created_at      DateTime            @default(now())
  updated_at      DateTime            @updatedAt

  location        StockLocation       @relation(fields: [location_id], references: [id], onDelete: Restrict)
  items           AdjustmentItem[]

  @@index([entity_type, status])
  @@index([location_id, status])
  @@index([status, created_at])
  @@index([entity_type, location_id, status])
  @@map("adjustments")
}

model AdjustmentItem {
  id              Int                     @id @default(autoincrement())
  adjustment_id   Int
  entity_type     AdjustmentEntityType
  entity_id       Int
  qty_before      Decimal                 @db.Decimal(18, 2)
  qty_after       Decimal                 @db.Decimal(18, 2)
  delta           Decimal                 @db.Decimal(18, 2)
  mode            MovementType
  item_reason     String?                 @db.VarChar(255)
  status          AdjustmentItemStatus    @default(PENDING)
  movement_id     Int?                    @unique
  created_at      DateTime                @default(now())
  updated_at      DateTime                @updatedAt

  adjustment      Adjustment              @relation(fields: [adjustment_id], references: [id], onDelete: Cascade)

  @@unique([adjustment_id, entity_type, entity_id])
  @@index([adjustment_id])
  @@index([entity_type, entity_id])
  @@index([adjustment_id, status])
  @@map("adjustment_items")
}
```

**MovementRefType** extended dengan `ADJUSTMENT`.

No FK from `RawMaterial`/`FinishGood` — `entity_id` is polymorphic. Service enforces referential integrity.

Back-relation: `StockLocation.adjustments Adjustment[]`.

Migration: `add_adjustment_module` — all additive.

---

## 6. Error Catalog

| HTTP | Trigger                       | Message                                                           |
| ---- | ----------------------------- | ----------------------------------------------------------------- |
| 400  | location bukan WH RM          | `Lokasi bukan WH RM`                                              |
| 400  | missing entity_id             | `Item wajib diisi`                                                |
| 400  | negative qty_after            | `Qty harus >= 0`                                                  |
| 400  | RM qty not multiple of 0.01   | `Maks 2 desimal` (controller-level)                               |
| 400  | missing reason                | `Alasan wajib diisi`                                              |
| 400  | addItem on non-DRAFT          | `Session harus DRAFT untuk menambah item`                         |
| 400  | submit on non-DRAFT           | `Session harus DRAFT untuk disubmit`                              |
| 400  | submit with 0 items           | `Minimal 1 item sebelum submit`                                   |
| 400  | approve on non-PENDING        | `Session harus PENDING untuk diapprove`                           |
| 400  | reject on non-PENDING         | `Session harus PENDING untuk direject`                            |
| 400  | revise on non-REJECTED        | `Session harus REJECTED untuk direvisi`                           |
| 400  | short reject reason           | `Alasan reject minimal 5 karakter`                                |
| 400  | short cancel reason           | `Alasan batal minimal 5 karakter`                                 |
| 404  | invalid id                    | `Sesi adjustment tidak ditemukan`                                 |
| 404  | invalid item_id               | `Item tidak ditemukan`                                            |
| 404  | entity soft-deleted/missing   | `RM tidak ditemukan atau sudah dihapus`                           |
| 409  | assertNoActiveAdjustment      | `Lokasi sedang dalam sesi adjustment (${code}, status ${status})` |
| 409  | drift at approval             | `Stok [entity] berubah sejak diajukan. Silakan revisi.`           |
| 409  | duplicate entity in session   | `Item sudah ada di sesi ini`                                      |
| 409  | active session at location    | `Lokasi ini sudah punya sesi adjustment aktif`                    |
| 403  | non-MANAGER on approve/reject | (middleware `requireRole`)                                        |

---

## 7. Testing

| File                    | Tests | Focus                                                        |
| ----------------------- | ----- | ------------------------------------------------------------ |
| `lifecycle.test.ts`     | ~8    | create → addItem → submit → approve full flow                |
| `items.test.ts`         | ~6    | add/update/remove item, duplicate guard, Decimal for RM      |
| `approve.test.ts`       | ~5    | drift guard, stock commit, StockMovement ref_type=ADJUSTMENT |
| `reject-revise.test.ts` | ~5    | reject → revise loop, revision_count++, item reset           |
| `cancel.test.ts`        | ~4    | cancel from DRAFT/PENDING/REJECTED                           |
| `lock-helper.test.ts`   | ~3    | assertNoActiveAdjustment                                     |
| `lock.test.ts`          | ~3    | Transfer blocked during active adjustment                    |
| `route.test.ts`         | ~3    | HTTP smoke (auth, 201 create, 403 non-MANAGER approve)       |

**Total: ~37 tests for RM scope.** FG and Outlet route tests added when those domains are implemented.

Run: `bun test src/test/inventory/transaction/adjustment/`

---

## 8. Checklist tambah fitur

Schema → migration → Zod → service → controller → route → test → docs/Postman.

Setiap handler mutasi (POST/PATCH/DELETE) wajib `logActivity` setelah service sukses. Lihat tabel lengkap di [design spec §12](../../../../../superpowers/specs/2026-06-11-rm-adjustment-design.md#12-activity-log).

---

## 9. Referensi silang

- **Design spec:** [`../../../../../superpowers/specs/2026-06-11-rm-adjustment-design.md`](../../../../../superpowers/specs/2026-06-11-rm-adjustment-design.md)
- **Parent module:** [`../README.md`](../README.md) · [FE Integration](../frontend-integration.md)
- **Sibling scope (future):** `fg/` (WH FG + Outlet) — TBD
- **Count module (consumer of lock helper):** [`../../count/rm/README.md`](../../count/rm/README.md)
- **Transfer module (consumer of lock helper):** [`../../transfer/rm/README.md`](../../transfer/rm/README.md)
- **Monitoring adjust (coexisting ungated path):** [`../../../monitoring/rm/README.md`](../../../monitoring/rm/README.md)
- **StockMovement model:** `prisma/schema.prisma → StockMovement`
- **Activity Log SOP:** [design spec §12](../../../../../superpowers/specs/2026-06-11-rm-adjustment-design.md#12-activity-log) — CREATE/addItem/updateItem/removeItem/submit/approve/reject/revise/cancel
- **Konvensi:** [`../../../../../CONVENTIONS.md`](../../../../../CONVENTIONS.md), [`../../../../../ERROR_HANDLING.md`](../../../../../ERROR_HANDLING.md), [`../../../../../AUTH.md`](../../../../../AUTH.md), [`../../../../../DATABASE.md`](../../../../../DATABASE.md)
