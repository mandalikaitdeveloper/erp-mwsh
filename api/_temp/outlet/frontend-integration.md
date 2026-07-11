# Outlet — Frontend Integration (Scope Level)

**Kontrak BE→FE** untuk CRUD Outlet: schema mirror, endpoint list, service (fungsi terekspor), 5-split hooks, mutation invalidation, flow Mermaid, edge cases. **Komponen React/JSX** → `frontend-dev-flow`. **Testing FE** → `frontend-testing`.

**Backend scope path**: `api/src/modules/application/outlet/` ✅ (BE v2 selesai)
**Frontend feature path**: `app/src/features/outlet/` (TBD)
**Endpoint base**: `/api/app/outlet`
**Status FE**: 🚧 TBD

**Dependencies:**

- BE scope doc: [`./README.md`](./README.md) (Zod source, behavior).
- Picker terkait: [`../master/outlet/frontend-integration.md`](../master/outlet/frontend-integration.md).
- Konvensi global: [`../../CONVENTIONS.md`](../../CONVENTIONS.md) · [`../../ERROR_HANDLING.md`](../../ERROR_HANDLING.md) · [`../../AUTH.md`](../../AUTH.md).

---

## 1. Schema BE (verbatim) + FE mirror

**Source BE**: `api/src/modules/application/outlet/outlet.schema.ts`. Block lengkap di [`./README.md`](./README.md) §3. **Diff FE vs BE harus = 0.**

### 1.1 Request schema (mirror)

```ts
// app/src/features/outlet/outlet.schema.ts (TBD)
import { z } from "zod";
import { OutletType } from "@/shared/types";

export const RequestOutletSchema = z.object({
    code: z.string({ error: "Kode outlet tidak boleh kosong" })
        .max(50, "Kode outlet maksimal 50 karakter")
        .regex(/^\S+$/, "Gunakan '_' (underscore) untuk spasi"),
    name: z.string({ error: "Nama outlet tidak boleh kosong" })
        .min(2, "Nama outlet minimal 2 karakter")
        .max(100, "Nama outlet maksimal 100 karakter"),
    type: z.enum(OutletType).default("RETAIL"),
    phone: z.string().trim().max(20, "Nomor telepon maksimal 20 karakter").nullable().optional(),
    // v2: supply route wajib min 1 warehouse FG, max 20. Picker: /master/warehouse?type=FINISH_GOODS.
    supply_warehouse_ids: z.array(z.number().int().positive())
        .min(1, "Outlet harus di-supply oleh minimal 1 warehouse FG")
        .max(20, "Maksimal 20 warehouse pemasok per outlet"),
});
export type RequestOutletDTO = z.input<typeof RequestOutletSchema>;
```

### 1.2 Response schema (mirror)

```ts
export const SupplyWarehouseSchema = z.object({
    warehouse_id: z.number(),
    code: z.string(),
    name: z.string(),
    priority: z.number(),
});
export type SupplyWarehouseDTO = z.infer<typeof SupplyWarehouseSchema>;

export const ResponseOutletSchema = z.object({
    id: z.number(),
    code: z.string(),
    name: z.string(),
    type: z.enum(OutletType),
    phone: z.string().nullable(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
    supplies: z.array(SupplyWarehouseSchema), // sorted asc by priority
});
export type ResponseOutletDTO = z.infer<typeof ResponseOutletSchema>;
```

### 1.3 Query schema (mirror)

```ts
export const OUTLET_SORT_KEYS = ["code", "name", "type", "created_at", "updated_at"] as const;

export const QueryOutletSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(500).default(25).optional(),
    search: z.string().trim().min(1).optional(),
    type: z.enum(OutletType).optional(),
    trash: z.preprocess((v) => (typeof v === "string" ? v === "true" : v), z.boolean()).default(false).optional(),
    sortBy: z.enum(OUTLET_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryOutletDTO = z.infer<typeof QueryOutletSchema>;

export const BulkIdsOutletSchema = z.object({
    ids: z.array(z.number().int().positive()).min(1, "Minimal 1 outlet harus dipilih"),
});
export type BulkIdsOutletDTO = z.infer<typeof BulkIdsOutletSchema>;
```

### 1.4 Diff vs BE = empty

| Field | BE | FE | Diff |
| :--- | :--- | :--- | :---: |
| `code/name` | Zod string + constraints | sama | ✓ |
| `type` | `z.enum(OutletType).default("RETAIL")` | sama | ✓ |
| `phone` | `z.string().trim().max(20).nullable().optional()` | sama | ✓ |
| `supply_warehouse_ids` (v2) | `z.array(z.number().int().positive()).min(1).max(20)` | sama | ✓ |
| `supplies` (response, v2) | `z.array(SupplyWarehouseSchema)` | sama | ✓ |
| `query.trash` | preprocess string→bool | sama | ✓ |
| `query.sortBy` | enum `OUTLET_SORT_KEYS` | sama | ✓ |
| All response timestamps | `z.coerce.date()` | sama | ✓ |

**Diff vs BE = empty (kontrak target v2).**

---

## 2. Endpoint

| # | Method | Path | Service FE | Status |
| :-- | :--- | :--- | :--- | :--- |
| 1 | GET | `/api/app/outlet` | `listOutlet(query)` | 200 |
| 2 | POST | `/api/app/outlet` | `createOutlet(body)` | 201 |
| 3 | GET | `/api/app/outlet/:id` | `detailOutlet(id)` | 200 |
| 4 | PUT | `/api/app/outlet/:id` | `updateOutlet(id, body)` | 200 |
| 5 | DELETE | `/api/app/outlet/:id` | `softDeleteOutlet(id)` | 200 |
| 6 | DELETE | `/api/app/outlet/bulk` | `bulkDeleteOutlet(ids)` | 200 |
| 7 | PATCH | `/api/app/outlet/restore/:id` | `restoreOutlet(id)` | 200 |
| 8 | DELETE | `/api/app/outlet/force/:id` | `forceDeleteOutlet(id)` | 200 |
| 9 | DELETE | `/api/app/outlet/bulk/force` | `bulkForceDeleteOutlet(ids)` | 200 |
| 10 | DELETE | `/api/app/outlet/clean` | `cleanOutlet()` | 200 |

Auth: PASETO Bearer auto-inject via `@/shared/lib/api`. 401 → refresh-then-retry.

---

## 3. Service (FULL code — fungsi terekspor)

```ts
// app/src/features/outlet/outlet.service.ts (TBD)
import { api } from "@/shared/lib/api";
import {
    BulkIdsOutletSchema,
    ResponseOutletSchema,
    type BulkIdsOutletDTO,
    type QueryOutletDTO,
    type RequestOutletDTO,
    type ResponseOutletDTO,
} from "./outlet.schema";
import { z } from "zod";

const ListOutletResponseSchema = z.object({
    status: z.literal("success"),
    data: z.object({
        data: z.array(ResponseOutletSchema),
        len: z.number().int().nonnegative(),
    }),
});

export const listOutlet = async (query: QueryOutletDTO = {}) => {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([k, v]) => v !== undefined && params.set(k, String(v)));
    const qs = params.toString();
    const res = await api.get(`/api/app/outlet${qs ? `?${qs}` : ""}`);
    return ListOutletResponseSchema.parse(res).data;
};

export const detailOutlet = async (id: number): Promise<ResponseOutletDTO> => {
    const res = await api.get(`/api/app/outlet/${id}`);
    return ResponseOutletSchema.parse(res.data);
};

export const createOutlet = async (body: RequestOutletDTO): Promise<ResponseOutletDTO> => {
    const res = await api.post(`/api/app/outlet`, { json: body });
    return ResponseOutletSchema.parse(res.data);
};

export const updateOutlet = async (
    id: number,
    body: Partial<RequestOutletDTO>,
): Promise<ResponseOutletDTO> => {
    const res = await api.put(`/api/app/outlet/${id}`, { json: body });
    return ResponseOutletSchema.parse(res.data);
};

export const softDeleteOutlet = (id: number) => api.delete(`/api/app/outlet/${id}`);
export const restoreOutlet = (id: number) => api.patch(`/api/app/outlet/restore/${id}`);
export const forceDeleteOutlet = (id: number) => api.delete(`/api/app/outlet/force/${id}`);
export const cleanOutlet = () => api.delete(`/api/app/outlet/clean`);
export const bulkDeleteOutlet = (ids: BulkIdsOutletDTO["ids"]) =>
    api.delete(`/api/app/outlet/bulk`, { json: { ids } });
export const bulkForceDeleteOutlet = (ids: BulkIdsOutletDTO["ids"]) =>
    api.delete(`/api/app/outlet/bulk/force`, { json: { ids } });
```

---

## 4. Query options factory

```ts
// app/src/features/outlet/outlet.queries.ts (TBD)
import { queryOptions, keepPreviousData } from "@tanstack/react-query";
import { listOutlet, detailOutlet } from "./outlet.service";
import type { QueryOutletDTO } from "./outlet.schema";

export const outletKeys = {
    all: ["outlet"] as const,
    list: (q: QueryOutletDTO) => ["outlet", "list", q] as const,
    detail: (id: number) => ["outlet", "detail", id] as const,
};

export const listOutletOptions = (q: QueryOutletDTO) =>
    queryOptions({
        queryKey: outletKeys.list(q),
        queryFn: () => listOutlet(q),
        staleTime: 60_000,
        placeholderData: keepPreviousData,
    });

export const detailOutletOptions = (id: number) =>
    queryOptions({
        queryKey: outletKeys.detail(id),
        queryFn: () => detailOutlet(id),
        staleTime: 60_000,
    });
```

---

## 5. Hooks (5-split)

### 5.1 READ — `useListOutlet`, `useDetailOutlet`

```ts
import { useQuery } from "@tanstack/react-query";
export const useListOutlet = (q: QueryOutletDTO) => useQuery(listOutletOptions(q));
export const useDetailOutlet = (id: number) => useQuery(detailOutletOptions(id));
```

### 5.2 WRITE — `useCreateOutlet`, `useUpdateOutlet`

```ts
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createOutlet, updateOutlet } from "./outlet.service";

export const useCreateOutlet = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: createOutlet,
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ["outlet"] });
            qc.invalidateQueries({ queryKey: ["master.outlet"] }); // 🔁 cross-module
        },
    });
};

export const useUpdateOutlet = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({ id, body }: { id: number; body: Partial<RequestOutletDTO> }) =>
            updateOutlet(id, body),
        onSuccess: (_, vars) => {
            qc.invalidateQueries({ queryKey: ["outlet"] });
            qc.invalidateQueries({ queryKey: outletKeys.detail(vars.id) });
            qc.invalidateQueries({ queryKey: ["master.outlet"] });
        },
    });
};
```

### 5.3 ACTION — soft/force/bulk/restore/clean

```ts
// All follow same pattern: mutation → invalidate ["outlet"] + ["master.outlet"]
export const useSoftDeleteOutlet = () => { /* ...invalidate */ };
export const useRestoreOutlet = () => { /* ...invalidate */ };
export const useForceDeleteOutlet = () => { /* ...invalidate */ };
export const useBulkDeleteOutlet = () => { /* ...invalidate */ };
export const useBulkForceDeleteOutlet = () => { /* ...invalidate */ };
export const useCleanOutlet = () => { /* ...invalidate */ };
```

### 5.4 TableState — `useOutletTableState`

```ts
// useSearch + useNavigate dari TanStack Router untuk URL-driven state
// Lihat pola yg sama di app/src/features/warehouse/use-warehouse-table-state.ts (saat tersedia)
```

### 5.5 QueryWrapper — `useOutletTable`

```ts
// Compose: useOutletTableState + useListOutlet + bulk action hooks
// Return { data, isLoading, columns, sort, search, type, trash, ...actions }
```

---

## 6. Invalidation cross-module (WAJIB)

Setiap mutation Outlet **wajib** invalidate:

- `["outlet"]` — list & detail di module ini
- `["master.outlet"]` — picker di module lain (transfer, POS, dll.)

---

## 7. Edge cases

- **`phone` round-trip null** — kalau form clear field jadi empty string `""`, **kirim `null`** (bukan empty) untuk explicit clear. Atau gunakan Zod `.transform(v => v === "" ? null : v)` di FE form schema.
- **`code` unique global** — clash dengan warehouse code akan jadi 400 `Kode outlet sudah digunakan` (P2002). Tampilkan field-level error di form.
- **Trash mode toggle** — saat `?trash=true`, bulk delete tidak relevan; tampilkan tombol Restore/Force/Clean.
- **POS terpisah project** — outlet jadi konsumen utama POS via API. Saat FE outlet manage dibuat, **jangan asumsi** POS akan dipakai bersama. Auth dapat berbeda (lihat [`AUTH.md`](../../AUTH.md)).
- **Supply multi-select (v2)** — form pakai multi-select component (rekomendasi: drag-to-reorder agar user paham urutan = priority). Options di-load dari `useListMasterWarehouse({ type: "FINISH_GOODS" })` (picker dari [`../master/warehouse/frontend-integration.md`](../master/warehouse/frontend-integration.md)). FE kirim `supply_warehouse_ids: number[]` urutan sesuai display; BE auto-assign priority idx+1.
- **Edit outlet — replace strategy (v2)** — kalau form mode edit dan user tidak menyentuh field supply, **jangan ikut sertakan** `supply_warehouse_ids` di payload (absent = junction tidak berubah). Kalau user mengedit (tambah/hapus/reorder), kirim array LENGKAP baru — BE replace deleteMany + createMany.
- **WH delete guard (v2)** — saat user di FE warehouse manage mencoba softDelete WH yg jadi supply outlet, BE balik 400 dengan daftar outlet code. Tampilkan modal "Detach dulu di outlet X, Y, ..." dengan link langsung ke edit outlet tersebut.
- **Picker warehouse type filter (v2)** — `/master/warehouse?type=FINISH_GOODS` sudah didukung BE. Picker untuk form supply outlet **wajib** lock filter ini agar user tidak bisa pilih warehouse RM.

---

## 8. Integration-ready gate (§C)

| # | Item | Status |
| :---: | :--- | :---: |
| 1 | Terdokumentasi (§1) | ✅ |
| 2 | Diff FE vs BE = 0 | 🚧 (file FE belum dibuat; tabel diff §1.4 mengacu kontrak BE v2 yang sudah live) |
| 3 | Parse test (`ResponseOutletSchema.safeParse(realResponse)`) di `bun test` | ✅ (di `src/test/outlet/outlet.service.test.ts` — 24 cases incl. supplies sort/replace/preserve) |
| 4 | Mock FE (opsional) | 🟡 MSW siap dengan response sesuai schema |
| 5 | Postman entry | ✅ (folder `Outlet/*` 10 endpoint; Create/Update body v2 termasuk `supply_warehouse_ids`) |

---

## 9. Sub-modules

- **Sub-module Import (long-format wizard):** [`./import/frontend-integration.md`](./import/frontend-integration.md) — preview/execute/poll contract.
