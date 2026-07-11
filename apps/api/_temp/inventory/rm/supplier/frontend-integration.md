# Inventory / RM / Supplier — Frontend Integration (Scope Level)

**Kontrak BE→FE** untuk sub-scope Supplier: schema mirror, endpoint, service (fungsi terekspor), queryOptions factory, hook 5-split, flow Mermaid, edge cases. **Komponen React/JSX** → `frontend-dev-flow`. **Testing FE** → `frontend-testing`.

**Backend scope path**: `api/src/modules/application/inventory/rm/supplier/` (rancangan)
**Frontend feature path**: `app/src/features/inventory/` — route entry `app/src/app/(application)/inventory/rm/suppliers/`
**Endpoint base**: `/api/app/inventory/rm/suppliers`
**Status FE**: 🚧 TBD (semua file FE belum dibuat)

**Dependencies:** BE scope doc [`./README.md`](./README.md) · parent [RM](../frontend-integration.md) · global [`../../../../CONVENTIONS.md`](../../../../CONVENTIONS.md) / [`../../../../ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md) / [`../../../../AUTH.md`](../../../../AUTH.md).

Master Supplier: CRUD + list filter/sort/paginate + bulk-delete. **Hard-delete + FK-guard** (tanpa trash). `supplier_materials` (RM terkait) read-only di list & detail.

---

## 1. Schema BE (verbatim)

**Source**: `api/src/modules/application/inventory/rm/supplier/supplier.schema.ts`. Tabel field lengkap di [`./README.md`](./README.md) §3. **Diff FE vs BE = 0.**

```ts
export const RequestSupplierSchema = z.object({
    name: z.string().min(1, "Nama supplier wajib diisi").max(100),
    addresses: z.string().min(1, "Alamat supplier wajib diisi"),
    country: z.string().min(1, "Negara wajib diisi").max(100),
    phone: z.string().max(20).nullable().optional(),
    source: z.enum(SupplierSource).default("LOCAL"),
});

export const QuerySupplierSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(100).default(25).optional(),
    search: z.string().optional(),
    sortBy: z.enum(["country", "name", "updated_at", "created_at"]).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});

export const BulkIdsSupplierSchema = z.object({
    ids: z.array(z.number().int().positive()).min(1, "Minimal 1 supplier harus dipilih"),
});

export const ResponseSupplierMaterialLinkSchema = z.object({
    id: z.number(),
    unit_price: z.number(),
    min_buy: z.number().nullable().optional(),
    lead_time: z.number().nullable().optional(),
    is_preferred: z.boolean(),
    raw_material: z.object({
        id: z.number(),
        barcode: z.string().nullable(),
        name: z.string(),
        unit_raw_material: z.object({ id: z.number(), name: z.string() }),
    }),
});

export const ResponseSupplierSchema = z.object({
    id: z.number(),
    name: z.string(),
    slug: z.string().nullable(),
    addresses: z.string(),
    country: z.string(),
    phone: z.string().nullable(),
    source: z.enum(SupplierSource),
    supplier_materials: z.array(ResponseSupplierMaterialLinkSchema).default([]),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
});
```

Enum: `enum SupplierSource { LOCAL IMPORT }` (re-derive dari `@/shared/types`).

---

## 2. FE Schema Mirror

**File**: `app/src/features/inventory/rm/supplier/supplier.schema.ts` 🚧 TBD

```ts
import { z } from "zod";
import { SupplierSource } from "@/shared/types";

export const RequestSupplierSchema = z.object({
    name: z.string().min(1, "Nama supplier wajib diisi").max(100),
    addresses: z.string().min(1, "Alamat supplier wajib diisi"),
    country: z.string().min(1, "Negara wajib diisi").max(100),
    phone: z.string().max(20).nullable().optional(),
    source: z.enum(SupplierSource).default("LOCAL"),
});
export type RequestSupplierDTO = z.input<typeof RequestSupplierSchema>;   // Request = z.input

export const ResponseSupplierMaterialLinkSchema = z.object({
    id: z.number(),
    unit_price: z.number(),
    min_buy: z.number().nullable().optional(),
    lead_time: z.number().nullable().optional(),
    is_preferred: z.boolean(),
    raw_material: z.object({
        id: z.number(),
        barcode: z.string().nullable(),
        name: z.string(),
        unit_raw_material: z.object({ id: z.number(), name: z.string() }),
    }),
});

export const ResponseSupplierSchema = z.object({
    id: z.number(),
    name: z.string(),
    slug: z.string().nullable(),
    addresses: z.string(),
    country: z.string(),
    phone: z.string().nullable(),
    source: z.enum(SupplierSource),
    supplier_materials: z.array(ResponseSupplierMaterialLinkSchema).default([]),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
});
export type ResponseSupplierDTO = z.infer<typeof ResponseSupplierSchema>;

export const QuerySupplierSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(100).default(25).optional(),
    search: z.string().optional(),
    sortBy: z.enum(["country", "name", "updated_at", "created_at"]).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QuerySupplierDTO = z.infer<typeof QuerySupplierSchema>;

export const BulkIdsSupplierSchema = z.object({
    ids: z.array(z.number().int().positive()).min(1, "Minimal 1 supplier harus dipilih"),
});
export type BulkIdsSupplierDTO = z.infer<typeof BulkIdsSupplierSchema>;
```

**Diff vs BE**: harus *empty* — `@/shared/types` ekspor `SupplierSource`; `created_at`/`updated_at` non-null (beda dari RM `updated_at` nullable). Deviation = bug.

---

## 3. Routing — Endpoint Table

Semua protected (Bearer). Prefix `/api/app/inventory/rm/suppliers`. **201 create, 200 sisanya.**

| # | Method | Path | Body / Query | Response (status) | Error |
| :- | :--- | :--- | :--- | :--- | :--- |
| 1 | GET | `/` | `QuerySupplierDTO` | `{ data: ResponseSupplierDTO[], len }` (200) | 400 |
| 2 | POST | `/` | `RequestSupplierDTO` | `ResponseSupplierDTO` (**201**) | 400 |
| 3 | DELETE | `/bulk` | `BulkIdsSupplierDTO` | `{ deleted }` (200) | 400/404 |
| 4 | GET | `/:id` | — | `ResponseSupplierDTO` (200) | 404 |
| 5 | PUT | `/:id` | `Partial<RequestSupplierDTO>` | `ResponseSupplierDTO` (200) | 400/404 |
| 6 | DELETE | `/:id` | — | `{ deleted: 1 }` (200) | 400/404 |

Envelope: `{ query, status:"success", data }` · Error: `{ status:"error", message }`. **TANPA CSRF.**

---

## 4. Service — FULL CODE (fungsi terekspor)

**File**: `app/src/features/inventory/rm/supplier/supplier.service.ts` 🚧 TBD

```ts
import { apiFetch } from "@/lib/api";
import type {
    RequestSupplierDTO,
    ResponseSupplierDTO,
    QuerySupplierDTO,
    BulkIdsSupplierDTO,
} from "./supplier.schema";

const BASE = "/inventory/rm/suppliers"; // apiFetch menambah prefix "/api/app"

export const list = (params: QuerySupplierDTO): Promise<{ data: ResponseSupplierDTO[]; len: number }> =>
    apiFetch(BASE, { searchParams: params });

export const detail = (id: number): Promise<ResponseSupplierDTO> =>
    apiFetch(`${BASE}/${id}`);

export const create = (body: RequestSupplierDTO): Promise<ResponseSupplierDTO> =>
    apiFetch(BASE, { method: "POST", json: body });

export const update = (id: number, body: Partial<RequestSupplierDTO>): Promise<ResponseSupplierDTO> =>
    apiFetch(`${BASE}/${id}`, { method: "PUT", json: body });

export const remove = (id: number): Promise<{ deleted: number }> =>
    apiFetch(`${BASE}/${id}`, { method: "DELETE" });

export const bulkDelete = (body: BulkIdsSupplierDTO): Promise<{ deleted: number }> =>
    apiFetch(`${BASE}/bulk`, { method: "DELETE", json: body });
```

**Aturan**: fungsi terekspor; `import * as supplierService from "./supplier.service"`. Tanpa export CSV / trash / status (tak ada di scope).

---

## 5. queryOptions Factory + Route Loader

**File**: `app/src/features/inventory/rm/supplier/supplier.queries.ts` 🚧 TBD

```ts
import { queryOptions } from "@tanstack/react-query";
import * as supplierService from "./supplier.service";
import type { QuerySupplierDTO } from "./supplier.schema";

export const inventorySupplierQueries = {
    list: (params: QuerySupplierDTO) =>
        queryOptions({
            queryKey: ["inventory.rm.supplier", params],
            queryFn: () => supplierService.list(params),
        }),
    detail: (id: number) =>
        queryOptions({
            queryKey: ["inventory.rm.supplier", id],
            queryFn: () => supplierService.detail(id),
        }),
};
```

**Route loader** (`app/src/app/(application)/inventory/rm/suppliers/index.tsx`):

```ts
import { createFileRoute } from "@tanstack/react-router";
import { inventorySupplierQueries } from "@/features/inventory/rm/supplier/supplier.queries";
import { QuerySupplierSchema } from "@/features/inventory/rm/supplier/supplier.schema";

export const Route = createFileRoute("/(application)/inventory/rm/suppliers/")({
    validateSearch: (search) => QuerySupplierSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(inventorySupplierQueries.list(deps.search)),
    component: InventorySupplierPage,
});
```

---

## 6. Hooks — 5 Hook Split FULL CODE

**File**: `app/src/features/inventory/rm/supplier/use.supplier.ts` 🚧 TBD. queryKey/queryFn HANYA dari factory §5.

```ts
import { useState, useEffect, useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { inventorySupplierQueries } from "./supplier.queries";
import * as supplierService from "./supplier.service";
import type {
    RequestSupplierDTO,
    ResponseSupplierDTO,
    QuerySupplierDTO,
    BulkIdsSupplierDTO,
} from "./supplier.schema";

const ROUTE = "/(application)/inventory/rm/suppliers/";

// 6.1 READ — list + detail
export function useInventorySupplier(params?: QuerySupplierDTO, id?: number) {
    const list = useQuery({ ...inventorySupplierQueries.list(params as QuerySupplierDTO), enabled: !!params && !id });
    const detail = useQuery({ ...inventorySupplierQueries.detail(Number(id)), enabled: !!id && !params });
    return {
        suppliers: list.data, supplier: detail.data,
        isLoading: list.isLoading || detail.isLoading,
        isError: list.isError || detail.isError,
        isFetching: list.isFetching || detail.isFetching,
    };
}

// 6.2 WRITE — create + update. Form error 400 → handleApiFormError DI KOMPONEN.
export function useFormInventorySupplier() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: ["inventory.rm.supplier"], type: "all" });

    const create = useMutation<ResponseSupplierDTO, ApiClientError, RequestSupplierDTO>({
        mutationKey: ["inventory.rm.supplier", "create"],
        mutationFn: (body) => supplierService.create(body),
        onSuccess: () => { setNotif({ title: "Tambah Supplier", message: "Supplier berhasil ditambahkan" }); invalidate(); },
    });
    const update = useMutation<ResponseSupplierDTO, ApiClientError, { id: number; body: Partial<RequestSupplierDTO> }>({
        mutationKey: ["inventory.rm.supplier", "update"],
        mutationFn: ({ id, body }) => supplierService.update(id, body),
        onSuccess: () => { setNotif({ title: "Ubah Supplier", message: "Supplier berhasil diperbarui" }); invalidate(); },
    });
    return { create, update };
}

// 6.3 ACTION — delete + bulkDelete (hard-delete; error 400 bila dipakai RM → tampilkan notif)
export function useActionInventorySupplier() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: ["inventory.rm.supplier"], type: "all" });

    const remove = useMutation<{ deleted: number }, ApiClientError, number>({
        mutationFn: (id) => supplierService.remove(id),
        onSuccess: () => { setNotif({ title: "Hapus Supplier", message: "Supplier dihapus" }); invalidate(); },
    });
    const bulkDelete = useMutation<{ deleted: number }, ApiClientError, BulkIdsSupplierDTO>({
        mutationFn: (body) => supplierService.bulkDelete(body),
        onSuccess: () => { setNotif({ title: "Hapus Supplier", message: "Supplier terpilih dihapus" }); invalidate(); },
    });
    return { remove, bulkDelete };
}

// 6.4 TableState — URL state via TanStack Router + debounce (tanpa trash)
export function useInventorySupplierTableState() {
    const navigate = useNavigate({ from: ROUTE });
    const search = useSearch({ from: ROUTE }) as QuerySupplierDTO;
    const patch = useCallback(
        (next: Partial<QuerySupplierDTO>) => navigate({ search: (prev) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    useEffect(() => { patch({ search: debouncedSearch || undefined, page: 1 }); }, [debouncedSearch]);

    const sortBy = search.sortBy ?? "updated_at";
    const sortOrder = search.sortOrder ?? "desc";
    const onSort = useCallback((key: string) => {
        patch({ sortBy: key as QuerySupplierDTO["sortBy"], sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc", page: 1 });
    }, [sortBy, sortOrder, patch]);

    const resetFilters = () => { setSearchInput(""); patch({ search: undefined, sortBy: undefined, sortOrder: undefined, page: 1 }); };

    const queryParams = useMemo<QuerySupplierDTO>(() => ({
        take: search.take ?? 25, page: search.page ?? 1,
        search: search.search ?? undefined, sortBy, sortOrder,
    }), [search, sortBy, sortOrder]);

    return { search: searchInput, setSearch: setSearchInput, sortBy, sortOrder, onSort, resetFilters, queryParams, setPage: (p: number) => patch({ page: p }), setPageSize: (t: number) => patch({ take: t, page: 1 }) };
}

// 6.5 Query-wrapper — bundling list + tableState
export function useInventorySupplierQuery(params: QuerySupplierDTO) {
    const q = useInventorySupplier(params);
    return { data: q.suppliers?.data ?? [], meta: q.suppliers, ...q };
}
```

---

## 7. End-to-End Flow per Operasi (Mermaid)

### 7.1 Create / Update

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant H as useFormInventorySupplier
    participant S as supplierService
    participant BE as Backend
    participant Q as QueryClient

    U->>H: create.mutateAsync(body)
    H->>S: supplierService.create(body)
    S->>BE: POST /api/app/inventory/rm/suppliers (Bearer)
    BE-->>S: 201 + ResponseSupplierDTO
    H->>Q: invalidateQueries(["inventory.rm.supplier"])
    H-->>U: onSuccess → notif
```

### 7.2 Delete (FK-guard)

```mermaid
sequenceDiagram
    autonumber
    participant UI as Table
    participant H as useActionInventorySupplier
    participant S as supplierService
    participant BE as Backend

    UI->>H: remove.mutate(id)
    H->>S: remove(id)
    S->>BE: DELETE /:id
    alt supplier dipakai RM
        BE-->>S: 400 "Supplier masih digunakan oleh beberapa Raw Material"
        H-->>UI: onError → notif error (baris tetap)
    else aman
        BE-->>S: 200 { deleted: 1 }
        H-->>UI: invalidate → baris hilang
    end
```

---

## 8. Edge Cases & Per-Scope Quirks

- **Hard-delete, bukan trash.** Tidak ada restore/clean. Delete ditolak **400** bila supplier masih dipakai RM (FK-guard) — FE tampilkan pesan error, baris tidak hilang.
- **`slug` server-side.** FE **tidak** mengirim `slug`; diturunkan dari `name`. Nama duplikat → 400 "Nama supplier sudah digunakan".
- **`phone` unik & nullable.** Duplikat → 400 "Nomor telepon supplier sudah digunakan". Boleh kosong (`null`).
- **`supplier_materials` read-only.** Daftar RM yang dipasok hanya untuk konteks (list & detail). Edit harga/MOQ/lead_time dilakukan dari scope **RM** (`suppliers[]`), bukan di sini.
- **`addresses` wajib** di CRUD (`min(1)`), beda dari inline-create RM yang boleh `""`.
- **Tanpa export/trash/status** → tidak ada hook/endpoint terkait.

---

## 9. Integration-ready gate (§C) — status per endpoint

| Endpoint | Doc | BE impl | Diff FE↔BE | Contract test | Postman | Ready? |
| :--- | :-: | :-: | :-: | :-: | :-: | :-: |
| GET `/` | ✅ | ✅ | n/a (FE TBD) | ✅ | ✅ | 🚧 FE TBD |
| POST `/` | ✅ | ✅ | n/a | ✅ | ✅ | 🚧 FE TBD |
| GET `/:id` | ✅ | ✅ | n/a | ✅ | ✅ | 🚧 FE TBD |
| PUT `/:id` | ✅ | ✅ | n/a | ✅ | ✅ | 🚧 FE TBD |
| DELETE `/:id` | ✅ | ✅ | n/a | ✅ | ✅ | 🚧 FE TBD |
| DELETE `/bulk` | ✅ | ✅ | n/a | ✅ | ✅ | 🚧 FE TBD |

> **BE selesai & terverifikasi** (22 test hijau, contract `ResponseSupplierSchema.safeParse()` lolos). Diff FE↔BE & Ready menunggu Fase FE (`frontend-dev-flow`).

---

## 10. Cross-link

- BE scope doc: [`./README.md`](./README.md)
- Parent RM: [`../README.md`](../README.md) · [`../frontend-integration.md`](../frontend-integration.md)
- Module index: [`../../README.md`](../../README.md)
- Skill: `frontend-service` · `frontend-query-hooks` · `frontend-dev-flow` · `frontend-ui-design` · `frontend-testing`
- Postman: `Inventory → RM → Suppliers`.
</content>
