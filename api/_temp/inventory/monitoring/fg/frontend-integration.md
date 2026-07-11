# FG Stock Monitoring — Frontend Integration (Scope)

**Kontrak BE→FE** untuk Stock FG Monitoring MVP: schema mirror, endpoints, service (fungsi terekspor), hooks 5-split, mutation invalidation, flow Mermaid, edge cases. **Komponen React/JSX** → `frontend-dev-flow`. **Testing FE** → `frontend-testing`.

**Backend scope path**: `api/src/modules/application/inventory/monitoring/fg/` ✅ (BE v1 selesai)
**Frontend feature path**: `app/src/features/inventory/monitoring/fg/` (TBD)
**Endpoint base**: `/api/app/inventory/monitoring/fg`
**Status FE**: 🚧 TBD

**Dependencies:**

- BE scope doc: [`./README.md`](./README.md)
- Master picker FG (untuk dropdown adjust): `master/fg` (TBD picker scope)
- Master picker location: warehouse FG via [`../../../master/warehouse/README.md`](../../../master/warehouse/README.md) `?type=FINISH_GOODS` + outlet via [`../../../master/outlet/README.md`](../../../master/outlet/README.md)
- Konvensi global: [`../../../CONVENTIONS.md`](../../../CONVENTIONS.md) · [`../../../ERROR_HANDLING.md`](../../../ERROR_HANDLING.md) · [`../../../AUTH.md`](../../../AUTH.md)

---

## 1. Schema BE (verbatim) + FE mirror

**Source BE**: `api/src/modules/application/inventory/monitoring/fg/{stock,movement}.schema.ts`. Block lengkap di spec §5.

### 1.1 Stock Request (mirror)

```ts
// app/src/features/inventory/monitoring/fg/stock.schema.ts (TBD)
import { z } from "zod";

export const RequestAdjustFGStockSchema = z.object({
    fg_id: z.number().int().positive(),
    location_id: z.number().int().positive(),
    mode: z.enum(["IN", "OUT"]),
    qty: z.number().int().positive("Qty harus > 0"),
    reason: z.string().trim().min(1, "Reason wajib").max(255),
});
export type RequestAdjustFGStockDTO = z.input<typeof RequestAdjustFGStockSchema>;

export const QueryFGStockSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(500).default(25).optional(),
    search: z.string().trim().min(1).optional(),
    location_id: z.coerce.number().int().positive().optional(),
    sortBy: z.enum(["code", "name", "total", "updated_at"]).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryFGStockDTO = z.infer<typeof QueryFGStockSchema>;
```

### 1.2 Stock Response (mirror)

```ts
export const SupplyLocationQtySchema = z.object({
    location_id: z.number(),
    location_code: z.string(),
    location_name: z.string(),
    qty: z.number(),
});
export const ResponseFGStockSchema = z.object({
    fg_id: z.number(),
    code: z.string(),
    name: z.string(),
    locations: z.array(SupplyLocationQtySchema),
    total: z.number(),
    updated_at: z.coerce.date().nullable(),
});
export type ResponseFGStockDTO = z.infer<typeof ResponseFGStockSchema>;

export const ResponseFGStockAdjustSchema = z.object({
    fg_id: z.number(),
    location_id: z.number(),
    qty: z.number(),
    movement_id: z.number(),
});
export type ResponseFGStockAdjustDTO = z.infer<typeof ResponseFGStockAdjustSchema>;

export const ResponseFGStockSummarySchema = z.object({
    total_qty: z.number(),
    total_skus: z.number(),
    total_locations: z.number(),
});
export type ResponseFGStockSummaryDTO = z.infer<typeof ResponseFGStockSummarySchema>;
```

### 1.3 Movement (mirror)

```ts
// app/src/features/inventory/monitoring/fg/movement.schema.ts (TBD)
import { MovementType } from "@/shared/types";  // re-derive from Prisma generated enum

export const QueryFGMovementSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(500).default(50).optional(),
    fg_id: z.coerce.number().int().positive().optional(),
    location_id: z.coerce.number().int().positive().optional(),
    type: z.enum(MovementType).optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryFGMovementDTO = z.infer<typeof QueryFGMovementSchema>;

export const RequestCorrectMovementSchema = z.object({
    reason: z.string().trim().min(1, "Reason wajib").max(255),
});
export type RequestCorrectMovementDTO = z.infer<typeof RequestCorrectMovementSchema>;

export const ResponseFGMovementSchema = z.object({
    id: z.number(),
    fg_id: z.number(),
    fg_code: z.string(),
    fg_name: z.string(),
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
export type ResponseFGMovementDTO = z.infer<typeof ResponseFGMovementSchema>;
```

### 1.4 Diff vs BE = empty (kontrak target)

| Field | BE | FE | Diff |
| :--- | :--- | :--- | :---: |
| `RequestAdjustFGStockSchema.{fg_id, location_id, mode, qty, reason}` | Zod chain w/ constraints | sama | ✓ |
| `ResponseFGStockSchema.locations` (sorted asc by code) | array of SupplyLocationQty | sama | ✓ |
| `ResponseFGMovementSchema.type` enum | `z.enum(MovementType)` (Prisma) | `z.enum(MovementType)` (mirror `@/shared/types`) | ✓ |
| All response timestamps | `z.coerce.date()` | sama | ✓ |
| `Decimal` qty di ledger | BE `Decimal(18,2)`, response coerce ke number | FE consume number langsung | ✓ |

**Diff vs BE = empty.**

---

## 2. Endpoint

| # | Method | Path | Service FE | Status |
| :-- | :--- | :--- | :--- | :--- |
| 1 | GET | `/api/app/inventory/monitoring/fg/stock` | `listFGStock(query)` | 200 |
| 2 | GET | `/api/app/inventory/monitoring/fg/stock/summary` | `summaryFGStock()` | 200 |
| 3 | POST | `/api/app/inventory/monitoring/fg/stock/adjust` | `adjustFGStock(body)` | 201 |
| 4 | GET | `/api/app/inventory/monitoring/fg/movement` | `listFGMovement(query)` | 200 |
| 5 | POST | `/api/app/inventory/monitoring/fg/movement/correct/:id` | `correctFGMovement(id, body)` | 201 |

Auth: PASETO Bearer auto-inject via `@/shared/lib/api`. 401 → refresh-then-retry.

---

## 3. Service (FULL code — fungsi terekspor)

```ts
// app/src/features/inventory/monitoring/fg/stock.service.ts (TBD)
import { api } from "@/shared/lib/api";
import {
    QueryFGStockSchema,
    ResponseFGStockSchema,
    ResponseFGStockAdjustSchema,
    ResponseFGStockSummarySchema,
    type QueryFGStockDTO,
    type RequestAdjustFGStockDTO,
    type ResponseFGStockDTO,
    type ResponseFGStockAdjustDTO,
    type ResponseFGStockSummaryDTO,
} from "./stock.schema";
import { z } from "zod";

const ListFGStockResponseSchema = z.object({
    status: z.literal("success"),
    data: z.object({
        data: z.array(ResponseFGStockSchema),
        len: z.number().int().nonnegative(),
    }),
});

export const listFGStock = async (query: QueryFGStockDTO = {}) => {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([k, v]) => v !== undefined && params.set(k, String(v)));
    const qs = params.toString();
    const res = await api.get(`/api/app/inventory/monitoring/fg/stock${qs ? `?${qs}` : ""}`);
    return ListFGStockResponseSchema.parse(res).data;
};

export const summaryFGStock = async (): Promise<ResponseFGStockSummaryDTO> => {
    const res = await api.get(`/api/app/inventory/monitoring/fg/stock/summary`);
    return ResponseFGStockSummarySchema.parse(res.data);
};

export const adjustFGStock = async (
    body: RequestAdjustFGStockDTO,
): Promise<ResponseFGStockAdjustDTO> => {
    const res = await api.post(`/api/app/inventory/monitoring/fg/stock/adjust`, { json: body });
    return ResponseFGStockAdjustSchema.parse(res.data);
};
```

```ts
// app/src/features/inventory/monitoring/fg/movement.service.ts (TBD)
import { api } from "@/shared/lib/api";
import {
    ResponseFGMovementSchema,
    type QueryFGMovementDTO,
    type RequestCorrectMovementDTO,
    type ResponseFGMovementDTO,
} from "./movement.schema";
import { z } from "zod";

const ListFGMovementResponseSchema = z.object({
    status: z.literal("success"),
    data: z.object({
        data: z.array(ResponseFGMovementSchema),
        len: z.number().int().nonnegative(),
    }),
});

export const listFGMovement = async (query: QueryFGMovementDTO = {}) => {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([k, v]) => v !== undefined && params.set(k, String(v)));
    const qs = params.toString();
    const res = await api.get(`/api/app/inventory/monitoring/fg/movement${qs ? `?${qs}` : ""}`);
    return ListFGMovementResponseSchema.parse(res).data;
};

export const correctFGMovement = async (
    id: number,
    body: RequestCorrectMovementDTO,
): Promise<ResponseFGMovementDTO> => {
    const res = await api.post(
        `/api/app/inventory/monitoring/fg/movement/correct/${id}`,
        { json: body },
    );
    return ResponseFGMovementSchema.parse(res.data);
};
```

---

## 4. Query options factory

```ts
// app/src/features/inventory/monitoring/fg/queries.ts (TBD)
import { queryOptions, keepPreviousData } from "@tanstack/react-query";
import { listFGStock, summaryFGStock } from "./stock.service";
import { listFGMovement } from "./movement.service";
import type { QueryFGStockDTO, QueryFGMovementDTO } from "./stock.schema";

export const fgMonitoringKeys = {
    all: ["inventory.monitoring.fg"] as const,
    stock: (q: QueryFGStockDTO) => ["inventory.monitoring.fg", "stock", q] as const,
    summary: () => ["inventory.monitoring.fg", "summary"] as const,
    movement: (q: QueryFGMovementDTO) => ["inventory.monitoring.fg", "movement", q] as const,
};

export const listFGStockOptions = (q: QueryFGStockDTO) =>
    queryOptions({
        queryKey: fgMonitoringKeys.stock(q),
        queryFn: () => listFGStock(q),
        staleTime: 30_000,
        placeholderData: keepPreviousData,
    });

export const summaryFGStockOptions = () =>
    queryOptions({
        queryKey: fgMonitoringKeys.summary(),
        queryFn: () => summaryFGStock(),
        staleTime: 60_000,
    });

export const listFGMovementOptions = (q: QueryFGMovementDTO) =>
    queryOptions({
        queryKey: fgMonitoringKeys.movement(q),
        queryFn: () => listFGMovement(q),
        staleTime: 30_000,
        placeholderData: keepPreviousData,
    });
```

---

## 5. Hooks (5-split)

### 5.1 READ

```ts
import { useQuery } from "@tanstack/react-query";
export const useListFGStock = (q: QueryFGStockDTO) => useQuery(listFGStockOptions(q));
export const useSummaryFGStock = () => useQuery(summaryFGStockOptions());
export const useListFGMovement = (q: QueryFGMovementDTO) => useQuery(listFGMovementOptions(q));
```

### 5.2 WRITE — `useAdjustFGStock`, `useCorrectFGMovement`

```ts
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { adjustFGStock } from "./stock.service";
import { correctFGMovement } from "./movement.service";

export const useAdjustFGStock = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: adjustFGStock,
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ["inventory.monitoring.fg"] });
        },
    });
};

export const useCorrectFGMovement = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({ id, body }: { id: number; body: RequestCorrectMovementDTO }) =>
            correctFGMovement(id, body),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ["inventory.monitoring.fg"] });
        },
    });
};
```

### 5.3 ACTION — N/A (no destructive actions di MVP)

### 5.4 TableState — `useFGStockTableState`, `useFGMovementTableState`

```ts
// useSearch + useNavigate dari TanStack Router untuk URL-driven state
// (search, location_id, page, take, sortBy, sortOrder)
```

### 5.5 QueryWrapper — `useFGStockTable`, `useFGMovementTable`

```ts
// Compose: tableState + list hook + adjust mutation
// Return { data, isLoading, columns, sort, search, location_id, adjust, ...actions }
```

---

## 6. Invalidation cross-module

Adjust + Correct **wajib** invalidate `["inventory.monitoring.fg"]` (mencakup stock, summary, movement). Tidak perlu invalidate FG master picker (`["master.fg"]`) karena adjust tidak mengubah master row.

---

## 7. Edge cases

- **Oversell badge**: kalau `qty < 0` di pivot row atau movement `qty_after < 0`, tampilkan badge merah "oversold". Tidak ngeblok input.
- **Master tanpa stock row** (lazy): `locations: []`, `total: 0`, `updated_at: null` — tampilkan placeholder "Belum ada stok" di table cell.
- **Filter `?location_id`**: kalau aktif, response `locations[]` hanya berisi lokasi tsb; `total` mencerminkan filter (= qty di lokasi itu saja). Sebutkan di FE tooltip biar user paham.
- **Correct movement**: dialog konfirmasi wajib (tampilkan original movement + computed reverse delta). Disable tombol kalau movement.type=CORRECTION atau sudah ada correction child (BE return 400; UI bisa pre-disable kalau payload include flag).
- **Picker location lock**: form adjust FG stock pakai picker location yang mengkombinasi `/master/warehouse?type=FINISH_GOODS` + `/master/outlet`. Sembunyikan WH RM dari options.
- **Auth `created_by`**: server isi otomatis dari context user (PASETO claim email). FE tidak perlu kirim.
- **Decimal vs Int**: response `qty` selalu `number` (FG int murni — BE coerce dari Decimal). Tidak perlu library decimal di FE.

---

## 8. Integration-ready gate (§C)

| # | Item | Status |
| :---: | :--- | :---: |
| 1 | Terdokumentasi (§1) | ✅ |
| 2 | Diff FE vs BE = 0 | 🚧 (file FE belum dibuat; tabel diff §1.4 mengacu kontrak BE yang sudah live) |
| 3 | Parse test (`ResponseFGStockSchema.safeParse(realResponse)`) | ✅ (di `src/test/inventory/monitoring/fg/{stock,movement}.service.test.ts` — 23 tests) |
| 4 | Mock FE (opsional) | 🟡 MSW siap dengan response sesuai schema |
| 5 | Postman entry | ✅ (folder `Inventory > FG Stock` 5 items) |
