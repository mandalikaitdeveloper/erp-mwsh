# Inventory / RM — Frontend Integration (Scope Level)

**Kontrak BE→FE** untuk scope RM: schema mirror, endpoint, service (fungsi terekspor), queryOptions factory, hook 5-split, flow Mermaid, edge cases. **Komponen React/JSX** → `frontend-dev-flow`. **Testing FE** → `frontend-testing`.

**Backend scope path**: `api/src/modules/application/inventory/rm/` (rancangan)
**Frontend feature path**: `app/src/features/inventory/` — route entry `app/src/app/(application)/inventory/rm/`
**Endpoint base**: `/api/app/inventory/rm`
**Status FE**: 🚧 TBD (semua file FE belum dibuat)

**Dependencies:**
- BE scope doc: [`./README.md`](./README.md) (Zod source, endpoint, error catalog).
- Konvensi global: [`../../../CONVENTIONS.md`](../../../CONVENTIONS.md) (casing, pagination, envelope) · [`../../../ERROR_HANDLING.md`](../../../ERROR_HANDLING.md).
- Auth global: [`../../../AUTH.md`](../../../AUTH.md) (PASETO Bearer + 401-refresh, TANPA CSRF).

> Konvensi FE spesifik scope (queryKey `["inventory.rm", …]`, enum re-derive dari `@/shared/types`) ditulis langsung di dokumen ini (§5–§6). Inventory adalah grouping routing → **tidak ada** FE doc level-modul.

Master data Raw Material: CRUD + multi-supplier inline + trash (soft-delete/restore/clean) + list filter/sort/paginate + export CSV.

---

## 1. Schema BE (verbatim)

**Source**: `api/src/modules/application/inventory/rm/rm.schema.ts` (rancangan). Block lengkap + tabel field ada di [`./README.md`](./README.md) §3 — di sini diringkas untuk mirror. **Diff FE vs BE harus = 0.**

### 1.1 `RequestSupplierMaterialSchema` (elemen `suppliers[]`)

```ts
export const SupplierRefSchema = z.object({
    name: z.string().min(1, "Nama supplier wajib diisi").max(100),
    country: z.string().min(1, "Negara supplier wajib diisi").max(100),
    source: z.enum(SupplierSource).default("LOCAL").optional(),
    addresses: z.string().optional(),
    phone: z.string().max(20).nullable().optional(),
});

export const RequestSupplierMaterialSchema = z
    .object({
        supplier_id: z.coerce.number().int().positive().optional(),
        supplier: SupplierRefSchema.optional(),
        unit_price: z.coerce.number().min(0),
        min_buy: z.coerce.number().min(0).nullable().optional(),
        lead_time: z.coerce.number().int().positive().nullable().optional(),
        is_preferred: z.boolean().default(false),
    })
    .refine((v) => v.supplier_id != null || v.supplier != null, {
        message: "Tiap supplier butuh `supplier_id` (existing) atau objek `supplier` (inline-create)",
    });
```

### 1.2 `RequestRMSchema`

```ts
export const RequestRMSchema = z.object({
    barcode: z.string({ error: "Barcode tidak valid" }).max(50, "Barcode material tidak boleh lebih dari 50 karakter").nullable().optional(),
    name: z.string({ error: "Nama material tidak boleh kosong" }).max(255, "Nama material tidak boleh lebih dari 255 karakter"),
    min_stock: z.coerce.number().min(0).nullable().optional(),
    unit: z.string().min(1, "Unit tidak boleh kosong"),
    raw_mat_category: z.string().optional(),
    suppliers: z.array(RequestSupplierMaterialSchema).optional(),
});
```

### 1.3 `ResponseRMSchema` (transformasi service penting!)

```ts
export const ResponseSupplierMaterialSchema = z.object({
    supplier_id: z.number(),
    supplier_name: z.string(),
    supplier_country: z.string(),
    supplier_source: z.enum(SupplierSource).nullable().optional(),
    unit_price: z.number(),
    min_buy: z.number().nullable().optional(),
    lead_time: z.number().nullable().optional(),
    is_preferred: z.boolean(),
});

export const ResponseRMSchema = z.object({
    id: z.number(),
    barcode: z.string().nullable(),
    name: z.string(),
    min_stock: z.number().nullable().optional(),
    unit: z.string().nullable(),
    raw_mat_category: z.object({ id: z.number(), name: z.string(), slug: z.string() }).optional(),
    suppliers: z.array(ResponseSupplierMaterialSchema).default([]),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date().nullable(),
    deleted_at: z.coerce.date().nullable(),
});
```

| Field response | Sumber | Transformasi BE |
| :--- | :--- | :--- |
| `min_stock`, `suppliers[].unit_price/min_buy` | Decimal | `Number(...)` |
| `unit` | `RawMaterial.unit?.name` | flat string (mirror FG; `null` kalau tak ada) |
| `raw_mat_category` | relasi `?` | `{ id, name, slug }` (absent bila null) |
| `suppliers[].supplier_name/country/source` | `supplier.*` | flatten |

> **Request `suppliers[]` ≠ Response `suppliers[]`.** Request entry = `{ supplier_id | supplier{…} } + harga`; response entry = flat `{ supplier_id, supplier_name, supplier_country, supplier_source, … }`. Form FE harus map keduanya (lihat §8).

### 1.4 `QueryRMSchema`

```ts
export const RM_SORT_KEYS = ["barcode", "name", "updated_at", "created_at", "category"] as const;

export const QueryRMSchema = z.object({
    category_id: z.coerce.number().int().positive().optional(),
    unit_id: z.coerce.number().int().positive().optional(),
    supplier_id: z.coerce.number().int().positive().optional(),
    trash: z.coerce.boolean().default(false).optional(),
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(100).default(25).optional(),
    search: z.string().optional(),
    sortBy: z.enum(RM_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    visibleColumns: z.string().optional(),
});
```

### 1.5 Bulk + param schema

```ts
export const BulkIdsRMSchema = z.object({
    ids: z.array(z.number().int().positive()).min(1, "Minimal 1 raw material harus dipilih"),
});
export const RequestRMParamSchema = z.object({
    id: z.coerce.number().int().positive("ID raw material tidak valid"),
});
```

### 1.6 Enum referensi (Prisma)

```prisma
enum SupplierSource { LOCAL IMPORT }
```

FE import via `@/shared/types` — **JANGAN duplikasi literal**.

---

## 2. FE Schema Mirror

**File**: `app/src/features/inventory/rm/rm.schema.ts` 🚧 TBD

```ts
import { z } from "zod";
import { SupplierSource } from "@/shared/types";

export const SupplierRefSchema = z.object({
    name: z.string().min(1, "Nama supplier wajib diisi").max(100),
    country: z.string().min(1, "Negara supplier wajib diisi").max(100),
    source: z.enum(SupplierSource).default("LOCAL").optional(),
    addresses: z.string().optional(),
    phone: z.string().max(20).nullable().optional(),
});

export const RequestSupplierMaterialSchema = z
    .object({
        supplier_id: z.coerce.number().int().positive().optional(),
        supplier: SupplierRefSchema.optional(),
        unit_price: z.coerce.number().min(0),
        min_buy: z.coerce.number().min(0).nullable().optional(),
        lead_time: z.coerce.number().int().positive().nullable().optional(),
        is_preferred: z.boolean().default(false),
    })
    .refine((v) => v.supplier_id != null || v.supplier != null, {
        message: "Tiap supplier butuh `supplier_id` (existing) atau objek `supplier` (inline-create)",
    });

export const RequestRMSchema = z.object({
    barcode: z.string({ error: "Barcode tidak valid" }).max(50, "Barcode material tidak boleh lebih dari 50 karakter").nullable().optional(),
    name: z.string({ error: "Nama material tidak boleh kosong" }).max(255, "Nama material tidak boleh lebih dari 255 karakter"),
    min_stock: z.coerce.number().min(0).nullable().optional(),
    unit: z.string().min(1, "Unit tidak boleh kosong"),
    raw_mat_category: z.string().optional(),
    suppliers: z.array(RequestSupplierMaterialSchema).optional(),
});
export type RequestRMDTO = z.input<typeof RequestRMSchema>;   // Request = z.input

export const ResponseSupplierMaterialSchema = z.object({
    supplier_id: z.number(),
    supplier_name: z.string(),
    supplier_country: z.string(),
    supplier_source: z.enum(SupplierSource).nullable().optional(),
    unit_price: z.number(),
    min_buy: z.number().nullable().optional(),
    lead_time: z.number().nullable().optional(),
    is_preferred: z.boolean(),
});

export const ResponseRMSchema = z.object({
    id: z.number(),
    barcode: z.string().nullable(),
    name: z.string(),
    min_stock: z.number().nullable().optional(),
    unit: z.string().nullable(),
    raw_mat_category: z.object({ id: z.number(), name: z.string(), slug: z.string() }).optional(),
    suppliers: z.array(ResponseSupplierMaterialSchema).default([]),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date().nullable(),
    deleted_at: z.coerce.date().nullable(),
});
export type ResponseRMDTO = z.infer<typeof ResponseRMSchema>;  // Response = z.infer

export const QueryRMSchema = z.object({
    category_id: z.coerce.number().int().positive().optional(),
    unit_id: z.coerce.number().int().positive().optional(),
    supplier_id: z.coerce.number().int().positive().optional(),
    trash: z.coerce.boolean().default(false).optional(),
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(100).default(25).optional(),
    search: z.string().optional(),
    sortBy: z.enum(["barcode", "name", "updated_at", "created_at", "category"]).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    visibleColumns: z.string().optional(),
});
export type QueryRMDTO = z.infer<typeof QueryRMSchema>;

export const BulkIdsRMSchema = z.object({
    ids: z.array(z.number().int().positive()).min(1, "Minimal 1 raw material harus dipilih"),
});
export type BulkIdsRMDTO = z.infer<typeof BulkIdsRMSchema>;
```

**Diff vs BE**: harus *empty* — perhatikan **response `suppliers[]` flat** (bukan bentuk request); `updated_at` **nullable** (beda dari FG yang non-null); `@/shared/types` harus mengekspor `SupplierSource` (tambahkan saat FE dibuat). Deviation = bug, fix di kode.

---

## 3. Routing — Endpoint Table

Semua protected (**Bearer, PASETO stateless**). Path prefix `/api/app/inventory/rm`.

> **Status code SOP**: 201 create, 200 sisanya. **Tanpa** `status`/`bulk-status` (RawMaterial tanpa kolom status).

| # | Method | Path | Body / Query | Body type | Response (status) | Error |
| :- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | GET | `/` | `QueryRMDTO` | — | `{ data: ResponseRMDTO[], len }` (200) | 400 |
| 2 | POST | `/` | `RequestRMDTO` | JSON | `ResponseRMDTO` (**201**) | 400 / 404 |
| 3 | GET | `/export` | `QueryRMDTO` | — | `text/csv` blob (200) | 400 |
| 4 | DELETE | `/bulk` | `BulkIdsRMDTO` | JSON | `{ affected }` (200) | 400/404 |
| 5 | DELETE | `/bulk/force` | `BulkIdsRMDTO` | JSON | `{ deleted }` (200) | 400/404 |
| 6 | PATCH | `/restore/:id` | — | — | `{}` (200) | 400/404 |
| 7 | DELETE | `/force/:id` | — | — | `{}` (200) | 400/404 |
| 8 | DELETE | `/clean` | — | — | `{ deleted }` (200) | 400 |
| 9 | PUT | `/:id` | `Partial<RequestRMDTO>` | JSON | `ResponseRMDTO` (200) | 400/404 |
| 10 | GET | `/:id` | — | — | `ResponseRMDTO` (200) | 404 |
| 11 | DELETE | `/:id` | — | — | `{}` (200) | 400/404 |

**Header**: `Authorization: Bearer <accessToken>` (auto `@/lib/api`); `Content-Type: application/json` (berbody). **TANPA CSRF.**

Envelope: `{ query, status:"success", data }` · Error: `{ status:"error", message }`.

---

## 4. Service — FULL CODE (fungsi terekspor)

**File**: `app/src/features/inventory/rm/rm.service.ts` 🚧 TBD

```ts
import { apiFetch } from "@/lib/api"; // Bearer + 401-refresh + unwrap envelope
import type {
    RequestRMDTO,
    ResponseRMDTO,
    QueryRMDTO,
    BulkIdsRMDTO,
} from "./rm.schema";

const BASE = "/inventory/rm"; // apiFetch menambah prefix "/api/app"

export const list = (params: QueryRMDTO): Promise<{ data: ResponseRMDTO[]; len: number }> =>
    apiFetch(BASE, { searchParams: params });

export const detail = (id: number): Promise<ResponseRMDTO> =>
    apiFetch(`${BASE}/${id}`);

export const create = (body: RequestRMDTO): Promise<ResponseRMDTO> =>
    apiFetch(BASE, { method: "POST", json: body });

export const update = (id: number, body: Partial<RequestRMDTO>): Promise<ResponseRMDTO> =>
    apiFetch(`${BASE}/${id}`, { method: "PUT", json: body });

export const softDelete = (id: number): Promise<void> =>
    apiFetch(`${BASE}/${id}`, { method: "DELETE" });

export const bulkDelete = (body: BulkIdsRMDTO): Promise<{ affected: number }> =>
    apiFetch(`${BASE}/bulk`, { method: "DELETE", json: body });

export const forceDelete = (id: number): Promise<void> =>
    apiFetch(`${BASE}/force/${id}`, { method: "DELETE" });

export const bulkForceDelete = (body: BulkIdsRMDTO): Promise<{ deleted: number }> =>
    apiFetch(`${BASE}/bulk/force`, { method: "DELETE", json: body });

export const restore = (id: number): Promise<void> =>
    apiFetch(`${BASE}/restore/${id}`, { method: "PATCH" });

export const clean = (): Promise<{ deleted: number }> =>
    apiFetch(`${BASE}/clean`, { method: "DELETE" });

// Export CSV: JANGAN lewat apiFetch (ia parse JSON). Pakai raw fetch + blob.
export const exportCsv = async (params: QueryRMDTO): Promise<Blob> => {
    const qs = new URLSearchParams(
        Object.entries(params).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)]),
    );
    const res = await fetch(`/api/app${BASE}/export?${qs}`, {
        headers: { Authorization: `Bearer ${/* token dari authBridge */ ""}` },
    });
    if (!res.ok) throw new Error("Export gagal");
    return res.blob();
};
```

**Aturan**: fungsi terekspor (bukan class); `import * as rmService from "./rm.service"`. Return type DTO eksplisit. `apiFetch` unwrap envelope → one-liner tanpa `try/catch`. Download CSV pakai raw `fetch`+blob. **Tanpa** `changeStatus`/`bulkStatus` (tak ada di RM).

---

## 5. queryOptions Factory + Route Loader

**File**: `app/src/features/inventory/rm/rm.queries.ts` 🚧 TBD

```ts
import { queryOptions } from "@tanstack/react-query";
import * as rmService from "./rm.service";
import type { QueryRMDTO } from "./rm.schema";

export const inventoryRmQueries = {
    list: (params: QueryRMDTO) =>
        queryOptions({
            queryKey: ["inventory.rm", params],
            queryFn: () => rmService.list(params),
        }),
    detail: (id: number) =>
        queryOptions({
            queryKey: ["inventory.rm", id],
            queryFn: () => rmService.detail(id),
        }),
};
```

**Route loader** (`app/src/app/(application)/inventory/rm/index.tsx`):

```ts
import { createFileRoute } from "@tanstack/react-router";
import { inventoryRmQueries } from "@/features/inventory/rm/rm.queries";
import { QueryRMSchema } from "@/features/inventory/rm/rm.schema";

export const Route = createFileRoute("/(application)/inventory/rm/")({
    validateSearch: (search) => QueryRMSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(inventoryRmQueries.list(deps.search)),
    component: InventoryRMPage,
});
```

---

## 6. Hooks — 5 Hook Split FULL CODE

**File**: `app/src/features/inventory/rm/use.rm.ts` 🚧 TBD. queryKey/queryFn HANYA dari factory §5.

```ts
import { useState, useEffect, useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { inventoryRmQueries } from "./rm.queries";
import * as rmService from "./rm.service";
import type {
    RequestRMDTO,
    ResponseRMDTO,
    QueryRMDTO,
    BulkIdsRMDTO,
} from "./rm.schema";

const ROUTE = "/(application)/inventory/rm/";

// 6.1 READ — list + detail (enabled flag)
export function useInventoryRM(params?: QueryRMDTO, id?: number) {
    const list = useQuery({ ...inventoryRmQueries.list(params as QueryRMDTO), enabled: !!params && !id });
    const detail = useQuery({ ...inventoryRmQueries.detail(Number(id)), enabled: !!id && !params });
    return {
        rms: list.data, rm: detail.data,
        isLoading: list.isLoading || detail.isLoading,
        isError: list.isError || detail.isError,
        isFetching: list.isFetching || detail.isFetching,
    };
}

// 6.2 WRITE — create + update. Form error 400 → handleApiFormError(error, form.setError) DI KOMPONEN.
export function useFormInventoryRM() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: ["inventory.rm"], type: "all" });

    const create = useMutation<ResponseRMDTO, ApiClientError, RequestRMDTO>({
        mutationKey: ["inventory.rm", "create"],
        mutationFn: (body) => rmService.create(body),
        onSuccess: () => { setNotif({ title: "Tambah RM", message: "Raw material berhasil ditambahkan" }); invalidate(); },
    });
    const update = useMutation<ResponseRMDTO, ApiClientError, { id: number; body: Partial<RequestRMDTO> }>({
        mutationKey: ["inventory.rm", "update"],
        mutationFn: ({ id, body }) => rmService.update(id, body),
        onSuccess: () => { setNotif({ title: "Ubah RM", message: "Raw material berhasil diperbarui" }); invalidate(); },
    });
    return { create, update };
}

// 6.3 ACTION — delete/restore/clean (TANPA status/bulkStatus — RM tak punya kolom status)
export function useActionInventoryRM() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: ["inventory.rm"], type: "all" });

    const softDelete = useMutation<void, ApiClientError, number>({
        mutationFn: (id) => rmService.softDelete(id),
        onSuccess: () => { setNotif({ title: "Hapus RM", message: "Raw material dipindah ke trash" }); invalidate(); },
    });
    const bulkDelete = useMutation<{ affected: number }, ApiClientError, BulkIdsRMDTO>({
        mutationFn: (body) => rmService.bulkDelete(body),
        onSuccess: () => { setNotif({ title: "Hapus RM", message: "Raw material massal ke trash" }); invalidate(); },
    });
    const forceDelete = useMutation<void, ApiClientError, number>({
        mutationFn: (id) => rmService.forceDelete(id),
        onSuccess: () => { setNotif({ title: "Hapus Permanen", message: "Raw material dihapus permanen" }); invalidate(); },
    });
    const bulkForceDelete = useMutation<{ deleted: number }, ApiClientError, BulkIdsRMDTO>({
        mutationFn: (body) => rmService.bulkForceDelete(body),
        onSuccess: () => { setNotif({ title: "Hapus Permanen", message: "Raw material massal dihapus permanen" }); invalidate(); },
    });
    const restore = useMutation<void, ApiClientError, number>({
        mutationFn: (id) => rmService.restore(id),
        onSuccess: () => { setNotif({ title: "Restore RM", message: "Raw material dipulihkan" }); invalidate(); },
    });
    const clean = useMutation<{ deleted: number }, ApiClientError, void>({
        mutationFn: () => rmService.clean(),
        onSuccess: () => { setNotif({ title: "Bersihkan Trash", message: "Trash dihapus permanen" }); invalidate(); },
    });
    return { softDelete, bulkDelete, forceDelete, bulkForceDelete, restore, clean };
}

// 6.4 TableState — URL state via TanStack Router + debounce. Trash = ?trash=true.
export function useInventoryRMTableState() {
    const navigate = useNavigate({ from: ROUTE });
    const search = useSearch({ from: ROUTE }) as QueryRMDTO;
    const patch = useCallback(
        (next: Partial<QueryRMDTO>) => navigate({ search: (prev) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    useEffect(() => { patch({ search: debouncedSearch || undefined, page: 1 }); }, [debouncedSearch]);

    const sortBy = search.sortBy ?? "updated_at";
    const sortOrder = search.sortOrder ?? "desc";
    const onSort = useCallback((key: string) => {
        patch({ sortBy: key as QueryRMDTO["sortBy"], sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc", page: 1 });
    }, [sortBy, sortOrder, patch]);

    const isTrashMode = search.trash === true;
    const toggleTrashMode = () => patch({ trash: isTrashMode ? undefined : true, page: 1 });
    const resetFilters = () => { setSearchInput(""); patch({ search: undefined, category_id: undefined, unit_id: undefined, supplier_id: undefined, sortBy: undefined, sortOrder: undefined, page: 1 }); };

    const queryParams = useMemo<QueryRMDTO>(() => ({
        take: search.take ?? 25, page: search.page ?? 1,
        search: search.search ?? undefined, sortBy, sortOrder,
        category_id: search.category_id,
        unit_id: search.unit_id, supplier_id: search.supplier_id, trash: search.trash,
    }), [search, sortBy, sortOrder]);

    return { search: searchInput, setSearch: setSearchInput, sortBy, sortOrder, onSort, isTrashMode, toggleTrashMode, resetFilters, queryParams, setPage: (p: number) => patch({ page: p }), setPageSize: (t: number) => patch({ take: t, page: 1 }) };
}

// 6.5 Query-wrapper — bundling list + tableState untuk page consumer
export function useInventoryRMQuery(params: QueryRMDTO) {
    const q = useInventoryRM(params);
    return { data: q.rms?.data ?? [], meta: q.rms, ...q };
}
```

---

## 7. End-to-End Flow per Operasi (Mermaid)

> Bearer auto via `apiFetch`. 401 → refresh sekali → retry. Tanpa CSRF.

### 7.1 Create (multi-supplier)

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant UI as Form
    participant H as useFormInventoryRM
    participant S as rmService
    participant BE as Backend
    participant Q as QueryClient

    U->>UI: Submit (name, unit, suppliers[], ...)
    UI->>H: create.mutateAsync(body)
    H->>S: rmService.create(body)
    S->>BE: POST /api/app/inventory/rm (Bearer)
    BE-->>S: 201 + ResponseRMDTO (suppliers flat)
    H->>Q: invalidateQueries(["inventory.rm"])
    H-->>UI: onSuccess → notif "Tambah RM"
```

### 7.2 Soft-delete / Restore / Clean (trash)

```mermaid
sequenceDiagram
    autonumber
    participant UI as Table
    participant H as useActionInventoryRM
    participant S as rmService
    participant BE as Backend

    UI->>H: softDelete.mutate(id)
    H->>S: softDelete(id)
    S->>BE: DELETE /:id → deleted_at=now()
    H-->>UI: invalidate → baris pindah ke trash (?trash=true)

    UI->>H: restore.mutate(id)
    H->>S: restore(id)
    S->>BE: PATCH /restore/:id → deleted_at=null
    H-->>UI: invalidate → kembali ke list aktif

    Note over UI,BE: Hapus permanen 1 item (dari dalam trash)
    UI->>H: forceDelete.mutate(id)
    H->>S: forceDelete(id)
    S->>BE: DELETE /force/:id → delete (wajib deleted_at != null, else 400)
    H-->>UI: invalidate → baris hilang dari trash

    UI->>H: clean.mutate()
    H->>S: clean()
    S->>BE: DELETE /clean → hapus permanen semua trash
    H-->>UI: invalidate → trash kosong
```

### 7.3 Export CSV

```mermaid
sequenceDiagram
    actor U as User
    participant UI as UI
    participant S as rmService
    participant BE as Backend

    U->>UI: Klik Export
    UI->>S: exportCsv(queryParams)
    S->>BE: GET /export (blob, Bearer)
    BE-->>S: text/csv attachment
    S-->>UI: Blob → URL.createObjectURL → download
```

---

## 8. Edge Cases & Per-Scope Quirks

- **`suppliers[]`: request ≠ response.** Request entry pakai `supplier_id` (existing) **atau** `supplier: { name, country, source }` (inline-create) + harga; response entry **flat** (`supplier_id`, `supplier_name`, `supplier_country`, `supplier_source`, harga, `is_preferred`). Form FE: saat edit, map response flat → request (`supplier_id` = `supplier_id`, harga apa adanya).
- **`suppliers` absent vs `[]` (PATCH semantics).** PUT tanpa `suppliers` → relasi supplier **tidak disentuh**. `suppliers: []` → **clear** semua relasi supplier RM ini. (CONVENTIONS §6: absent = tak diubah, nilai eksplisit = ditimpa.)
- **`unit` & `raw_mat_category` inline-create.** Kirim nama (string); BE `getOrCreateSlug` → id. Response balikkan objek `{ id, name(, slug) }`. Tidak ada endpoint unit/category CRUD di scope ini.
- **Trash mode = `?trash=true`** (RawMaterial tanpa kolom status). BE default `deleted_at: null`; `trash=true` → `deleted_at != null`.
- **Tidak ada `changeStatus`/`bulkStatus`.** Hapus = `softDelete`/`bulkDelete`; pulihkan = `restore`; hapus permanen = `forceDelete`/`bulkForceDelete` (1/bulk, **wajib dari trash**) atau `clean` (semua trash).
- **Hapus permanen wajib dari trash.** `forceDelete`/`bulkForceDelete` menolak item `deleted_at == null` (400 "Pindahkan ke trash dulu sebelum hapus permanen"). UI hanya tampilkan tombol hapus-permanen di mode `?trash=true`.
- **Debounce search**: 500ms (`useDebounce`), URL sync via `navigate({ search })` (type-safe `validateSearch`).
- **Decimal**: `min_stock`, `unit_price`, `min_buy` datang sebagai `number` (BE sudah `Number()`).
- **`updated_at` nullable** di RM (beda dari FG non-null) — FE handle `Date | null`.
- **`visibleColumns`** (export): CSV string id kolom; `supplier_details` mengembangkan grup supplier (multi-row per RM). Header roundtrip-ready (lihat `backend-export-csv`); roundtrip ke import aktif saat modul import dibangun.
- **Optimistic UI**: tidak; andalkan invalidate + notif.

---

## 9. Integration-ready gate (§C) — status per endpoint

Endpoint **belum boleh dipakai FE** sampai: (1) terdokumentasi (✅ doc ini), (2) diff FE↔BE = 0, (3) lolos `ResponseRMSchema.safeParse()` di contract test, (4) ada di Postman.

| Endpoint | Doc | BE impl | Diff FE↔BE | Contract test | Postman | Ready? |
| :--- | :-: | :-: | :-: | :-: | :-: | :-: |
| GET `/` | ✅ | ✅ | n/a (FE TBD) | ✅ | ✅ | 🚧 FE TBD |
| POST `/` | ✅ | ✅ | n/a | ✅ | ✅ | 🚧 FE TBD |
| GET `/:id` | ✅ | ✅ | n/a | ✅ | ✅ | 🚧 FE TBD |
| PUT `/:id` | ✅ | ✅ | n/a | ✅ | ✅ | 🚧 FE TBD |
| DELETE `/:id` | ✅ | ✅ | n/a | ✅ | ✅ | 🚧 FE TBD |
| DELETE `/bulk` | ✅ | ✅ | n/a | ✅ | ✅ | 🚧 FE TBD |
| DELETE `/bulk/force` | ✅ | ✅ | n/a | ✅ | ✅ | 🚧 FE TBD |
| PATCH `/restore/:id` | ✅ | ✅ | n/a | ✅ | ✅ | 🚧 FE TBD |
| DELETE `/force/:id` | ✅ | ✅ | n/a | ✅ | ✅ | 🚧 FE TBD |
| DELETE `/clean` | ✅ | ✅ | n/a | ✅ | ✅ | 🚧 FE TBD |
| GET `/export` | ✅ | ✅ | n/a | ✅ | ✅ | 🚧 FE TBD |

> **BE selesai & terverifikasi** (27 test hijau termasuk `force/:id` & `bulk/force`, contract `ResponseRMSchema.safeParse()` lolos di route test; kedua endpoint baru ada di Postman folder `Inventory/RM`). Diff FE↔BE & Ready menunggu Fase FE (`frontend-dev-flow`).

---

## 10. Cross-link

- BE scope doc: [`./README.md`](./README.md)
- Module index: [`../README.md`](../README.md) (inventory = grouping routing)
- Scope lain: [`../fg/frontend-integration.md`](../fg/frontend-integration.md) (FG — pola hook/service yang sama)
- **Service/queries/hooks SOP**: skill `frontend-service` · `frontend-query-hooks`
- **Komponen (List/Form/Dialog/Columns)**: skill `frontend-dev-flow` · `frontend-ui-design`
- **Testing FE**: skill `frontend-testing`
- Postman folder: `Inventory → RM` di `app/docs/postman/erp-mandalika.postman_collection.json`.
</content>
