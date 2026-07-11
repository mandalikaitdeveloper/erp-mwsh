# RM Stock Monitoring — Frontend Integration (Scope)

**Kontrak BE→FE** untuk Stock RM Monitoring MVP. Paralel dengan [FG Stock FE integration](../fg/frontend-integration.md) — file ini hanya mencantumkan perbedaan domain RM.

**Backend scope path**: `api/src/modules/application/inventory/monitoring/rm/` ✅ (BE v1 selesai)
**Frontend feature path**: `app/src/features/inventory/monitoring/rm/` (TBD)
**Endpoint base**: `/api/app/inventory/monitoring/rm`
**Status FE**: 🚧 TBD

---

## 1. Schema delta vs FG

Mirror struktur FG ([`../fg/frontend-integration.md`](../fg/frontend-integration.md)) dengan substitusi:

```ts
// app/src/features/inventory/monitoring/rm/stock.schema.ts (TBD)
import { z } from "zod";

export const RequestAdjustRMStockSchema = z.object({
    rm_id: z.number().int().positive(),
    location_id: z.number().int().positive(),
    mode: z.enum(["IN", "OUT"]),
    qty: z.number().positive("Qty harus > 0"),  // Decimal — bukan z.number().int()
    reason: z.string().trim().min(1, "Reason wajib").max(255),
});
export type RequestAdjustRMStockDTO = z.input<typeof RequestAdjustRMStockSchema>;

export const QueryRMStockSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(500).default(25).optional(),
    search: z.string().trim().min(1).optional(),
    location_id: z.coerce.number().int().positive().optional(),
    sortBy: z.enum(["name", "barcode", "total", "updated_at"]).default("updated_at").optional(),  // FG punya "code"; RM "barcode"
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryRMStockDTO = z.infer<typeof QueryRMStockSchema>;

export const SupplyLocationQtySchema = z.object({
    location_id: z.number(),
    location_code: z.string(),
    location_name: z.string(),
    qty: z.number(),
});
export const ResponseRMStockSchema = z.object({
    rm_id: z.number(),
    barcode: z.string().nullable(),
    name: z.string(),
    unit: z.string(),
    category: z.string().nullable(),
    locations: z.array(SupplyLocationQtySchema),
    total: z.number(),
    updated_at: z.coerce.date().nullable(),
});
export type ResponseRMStockDTO = z.infer<typeof ResponseRMStockSchema>;

export const ResponseRMStockAdjustSchema = z.object({
    rm_id: z.number(),
    location_id: z.number(),
    qty: z.number(),
    movement_id: z.number(),
});
export type ResponseRMStockAdjustDTO = z.infer<typeof ResponseRMStockAdjustSchema>;

export const ResponseRMStockSummarySchema = z.object({
    total_qty: z.number(),
    total_skus: z.number(),
    total_locations: z.number(),
});
```

```ts
// app/src/features/inventory/monitoring/rm/movement.schema.ts (TBD)
import { MovementType } from "@/shared/types";  // re-derive from Prisma generated enum

export const QueryRMMovementSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(500).default(50).optional(),
    rm_id: z.coerce.number().int().positive().optional(),
    location_id: z.coerce.number().int().positive().optional(),
    type: z.enum(MovementType).optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryRMMovementDTO = z.infer<typeof QueryRMMovementSchema>;

export const ResponseRMMovementSchema = z.object({
    id: z.number(),
    rm_id: z.number(),
    rm_name: z.string(),
    rm_barcode: z.string().nullable(),
    location_id: z.number(),
    location_code: z.string(),
    type: z.enum(MovementType),
    qty: z.number(),
    qty_before: z.number(),
    qty_after: z.number(),
    reason: z.string(),
    correction_of_id: z.number().nullable(),
    created_by: z.string(),
    created_at: z.coerce.date(),
});
export type ResponseRMMovementDTO = z.infer<typeof ResponseRMMovementSchema>;
```

**Diff vs BE = empty** (kontrak target).

---

## 2. Endpoint

| # | Method | Path | Service FE | Status |
| :-- | :--- | :--- | :--- | :--- |
| 1 | GET | `/api/app/inventory/monitoring/rm/stock` | `listRMStock(query)` | 200 |
| 2 | GET | `/api/app/inventory/monitoring/rm/stock/summary` | `summaryRMStock()` | 200 |
| 3 | POST | `/api/app/inventory/monitoring/rm/stock/adjust` | `adjustRMStock(body)` | 201 |
| 4 | GET | `/api/app/inventory/monitoring/rm/movement` | `listRMMovement(query)` | 200 |
| 5 | POST | `/api/app/inventory/monitoring/rm/movement/correct/:id` | `correctRMMovement(id, body)` | 201 |

---

## 3. Service / Hooks / Invalidation

Substitusi 1:1 dari FG ([`../fg/frontend-integration.md`](../fg/frontend-integration.md)) — ganti prefix `FG`/`fg` → `RM`/`rm`. QueryKey factory: `["inventory.monitoring.rm", ...]`.

Adjust + Correct invalidate `["inventory.monitoring.rm"]`. Tidak perlu invalidate FG keys.

---

## 4. Edge cases (delta vs FG)

- **Lokasi picker lock**: form RM adjust **wajib** pakai `/master/warehouse?type=RAW_MATERIAL`. Outlet & WH FG **tidak boleh** muncul di options.
- **Decimal qty input**: form input number dengan `step=0.01`; FE validate ≥ 2 decimal places. BE preprocess Zod ke Decimal.
- **Master metadata di table cell**: tampilkan `name` + `barcode` + `unit` + `category` (RM tidak punya `code` field seperti FG; pakai barcode sebagai secondary identifier).
- **Reason hints untuk RM**: prefill suggestion ("Receiving", "Production OUT", "Spoilage", "Adjustment") — tetap text bebas BE-side.
- **Oversell**: sama dengan FG, tampilkan badge merah.

---

## 5. Integration-ready gate (§C)

| # | Item | Status |
| :---: | :--- | :---: |
| 1 | Terdokumentasi (§1) | ✅ |
| 2 | Diff FE vs BE = 0 | 🚧 (file FE belum dibuat; tabel diff §1 mengacu kontrak BE yang sudah live) |
| 3 | Parse test | ✅ (di `src/test/inventory/monitoring/rm/{stock,movement}.service.test.ts` — 16 tests) |
| 4 | Mock FE (opsional) | 🟡 MSW |
| 5 | Postman entry | ✅ (folder `Inventory > RM Stock` 5 items) |
