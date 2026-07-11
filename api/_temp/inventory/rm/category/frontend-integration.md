# Inventory / RM / Category — Frontend Integration (Scope Level)

**Kontrak BE→FE** sub-scope Category: schema mirror, endpoint, service, hook 5-split, flow. Komponen/JSX → `frontend-dev-flow`; test FE → `frontend-testing`.

**Backend**: `api/src/modules/application/inventory/rm/category/` (rancangan) · **FE**: `app/src/features/inventory/rm/category/category.*` · route `app/src/app/(application)/inventory/rm/categories/`
**Endpoint base**: `/api/app/inventory/rm/categories` · **Status FE**: 🚧 TBD

Lookup kategori: CRUD + bulk-delete. Hard-delete + FK-guard. **Tanpa status** (kolom dibuang), tanpa trash/export.

---

## 1. Schema BE (verbatim)

```ts
export const RequestCategorySchema = z.object({
    name: z.string({ error: "Nama category tidak boleh kosong" }).min(2, "Nama category minimal 2 karakter").max(255, "Nama category maksimal 255 karakter"),
});
export const QueryCategorySchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(100).default(25).optional(),
    search: z.string().trim().min(1).optional(),
    sortBy: z.enum(["name", "created_at", "updated_at"]).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export const BulkIdsCategorySchema = z.object({
    ids: z.array(z.number().int().positive()).min(1, "Minimal 1 category harus dipilih"),
});
export const ResponseCategorySchema = z.object({
    id: z.number(), name: z.string(), slug: z.string(),
    created_at: z.coerce.date(), updated_at: z.coerce.date(),
});
```

## 2. FE Schema Mirror

**File**: `app/src/features/inventory/rm/category/category.schema.ts` 🚧 TBD — identik §1 (`RequestCategoryDTO = z.input`, `ResponseCategoryDTO = z.infer`). **Diff vs BE = 0**. `created_at`/`updated_at` `z.coerce.date()` (non-null).

## 3. Routing — Endpoint Table

| # | Method | Path | Body/Query | Response (status) |
| :- | :--- | :--- | :--- | :--- |
| 1 | GET | `/` | `QueryCategoryDTO` | `{ data: ResponseCategoryDTO[], len }` (200) |
| 2 | POST | `/` | `RequestCategoryDTO` | `ResponseCategoryDTO` (**201**) |
| 3 | DELETE | `/bulk` | `BulkIdsCategoryDTO` | `{ deleted }` (200) |
| 4 | GET | `/:id` | — | `ResponseCategoryDTO` (200) |
| 5 | PUT | `/:id` | `Partial<RequestCategoryDTO>` | `ResponseCategoryDTO` (200) |
| 6 | DELETE | `/:id` | — | `{ deleted: 1 }` (200) |

## 4. Service — FULL CODE

**File**: `app/src/features/inventory/rm/category/category.service.ts` 🚧 TBD

```ts
import { apiFetch } from "@/lib/api";
import type { RequestCategoryDTO, ResponseCategoryDTO, QueryCategoryDTO, BulkIdsCategoryDTO } from "./category.schema";

const BASE = "/inventory/rm/categories";

export const list = (params: QueryCategoryDTO): Promise<{ data: ResponseCategoryDTO[]; len: number }> =>
    apiFetch(BASE, { searchParams: params });
export const detail = (id: number): Promise<ResponseCategoryDTO> => apiFetch(`${BASE}/${id}`);
export const create = (body: RequestCategoryDTO): Promise<ResponseCategoryDTO> =>
    apiFetch(BASE, { method: "POST", json: body });
export const update = (id: number, body: Partial<RequestCategoryDTO>): Promise<ResponseCategoryDTO> =>
    apiFetch(`${BASE}/${id}`, { method: "PUT", json: body });
export const remove = (id: number): Promise<{ deleted: number }> =>
    apiFetch(`${BASE}/${id}`, { method: "DELETE" });
export const bulkDelete = (body: BulkIdsCategoryDTO): Promise<{ deleted: number }> =>
    apiFetch(`${BASE}/bulk`, { method: "DELETE", json: body });
```

## 5. queryOptions Factory + Route Loader

```ts
// app/src/features/inventory/rm/category/category.queries.ts 🚧 TBD
import { queryOptions } from "@tanstack/react-query";
import * as categoryService from "./category.service";
import type { QueryCategoryDTO } from "./category.schema";

export const inventoryCategoryQueries = {
    list: (params: QueryCategoryDTO) => queryOptions({ queryKey: ["inventory.rm.category", params], queryFn: () => categoryService.list(params) }),
    detail: (id: number) => queryOptions({ queryKey: ["inventory.rm.category", id], queryFn: () => categoryService.detail(id) }),
};
```

Route loader (`.../inventory/rm/categories/index.tsx`): `validateSearch: QueryCategorySchema.parse`, `loader → ensureQueryData(inventoryCategoryQueries.list(search))`.

## 6. Hooks — 5 Hook Split FULL CODE

**File**: `app/src/features/inventory/rm/category/use.category.ts` 🚧 TBD. queryKey/queryFn HANYA dari factory §5.

```ts
import { useState, useEffect, useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { inventoryCategoryQueries } from "./category.queries";
import * as categoryService from "./category.service";
import type { RequestCategoryDTO, ResponseCategoryDTO, QueryCategoryDTO, BulkIdsCategoryDTO } from "./category.schema";

const ROUTE = "/(application)/inventory/rm/categories/";

// 6.1 READ
export function useInventoryCategory(params?: QueryCategoryDTO, id?: number) {
    const list = useQuery({ ...inventoryCategoryQueries.list(params as QueryCategoryDTO), enabled: !!params && !id });
    const detail = useQuery({ ...inventoryCategoryQueries.detail(Number(id)), enabled: !!id && !params });
    return { categories: list.data, category: detail.data, isLoading: list.isLoading || detail.isLoading, isError: list.isError || detail.isError, isFetching: list.isFetching || detail.isFetching };
}

// 6.2 WRITE
export function useFormInventoryCategory() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: ["inventory.rm.category"], type: "all" });
    const create = useMutation<ResponseCategoryDTO, ApiClientError, RequestCategoryDTO>({ mutationKey: ["inventory.rm.category", "create"], mutationFn: (b) => categoryService.create(b), onSuccess: () => { setNotif({ title: "Tambah Category", message: "Category ditambahkan" }); invalidate(); } });
    const update = useMutation<ResponseCategoryDTO, ApiClientError, { id: number; body: Partial<RequestCategoryDTO> }>({ mutationKey: ["inventory.rm.category", "update"], mutationFn: ({ id, body }) => categoryService.update(id, body), onSuccess: () => { setNotif({ title: "Ubah Category", message: "Category diperbarui" }); invalidate(); } });
    return { create, update };
}

// 6.3 ACTION — delete + bulkDelete (error 400 bila dipakai RM)
export function useActionInventoryCategory() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: ["inventory.rm.category"], type: "all" });
    const remove = useMutation<{ deleted: number }, ApiClientError, number>({ mutationFn: (id) => categoryService.remove(id), onSuccess: () => { setNotif({ title: "Hapus Category", message: "Category dihapus" }); invalidate(); } });
    const bulkDelete = useMutation<{ deleted: number }, ApiClientError, BulkIdsCategoryDTO>({ mutationFn: (b) => categoryService.bulkDelete(b), onSuccess: () => { setNotif({ title: "Hapus Category", message: "Category terpilih dihapus" }); invalidate(); } });
    return { remove, bulkDelete };
}

// 6.4 TableState (tanpa trash/status)
export function useInventoryCategoryTableState() {
    const navigate = useNavigate({ from: ROUTE });
    const search = useSearch({ from: ROUTE }) as QueryCategoryDTO;
    const patch = useCallback((next: Partial<QueryCategoryDTO>) => navigate({ search: (prev) => ({ ...prev, ...next }) }), [navigate]);
    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    useEffect(() => { patch({ search: debouncedSearch || undefined, page: 1 }); }, [debouncedSearch]);
    const sortBy = search.sortBy ?? "updated_at";
    const sortOrder = search.sortOrder ?? "desc";
    const onSort = useCallback((key: string) => { patch({ sortBy: key as QueryCategoryDTO["sortBy"], sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc", page: 1 }); }, [sortBy, sortOrder, patch]);
    const resetFilters = () => { setSearchInput(""); patch({ search: undefined, sortBy: undefined, sortOrder: undefined, page: 1 }); };
    const queryParams = useMemo<QueryCategoryDTO>(() => ({ take: search.take ?? 25, page: search.page ?? 1, search: search.search ?? undefined, sortBy, sortOrder }), [search, sortBy, sortOrder]);
    return { search: searchInput, setSearch: setSearchInput, sortBy, sortOrder, onSort, resetFilters, queryParams, setPage: (p: number) => patch({ page: p }), setPageSize: (t: number) => patch({ take: t, page: 1 }) };
}

// 6.5 Query-wrapper
export function useInventoryCategoryQuery(params: QueryCategoryDTO) {
    const q = useInventoryCategory(params);
    return { data: q.categories?.data ?? [], meta: q.categories, ...q };
}
```

## 7. Flow (Mermaid)

```mermaid
sequenceDiagram
    autonumber
    participant UI as Table
    participant H as useActionInventoryCategory
    participant S as categoryService
    participant BE as Backend
    UI->>H: remove.mutate(id)
    H->>S: remove(id)
    S->>BE: DELETE /:id
    alt dipakai RM
        BE-->>S: 400 "Category masih digunakan…"
        H-->>UI: notif error (baris tetap)
    else aman
        BE-->>S: 200 { deleted: 1 }
        H-->>UI: invalidate → baris hilang
    end
```

## 8. Edge Cases
- **Hard-delete + FK-guard**: delete 400 bila category dipakai RM. Tanpa trash.
- **`status` tidak ada** (kolom dibuang) — tidak ada filter/endpoint status. Beda dari `api_temp`.
- **`slug` server-side**; nama duplikat → 400. Inline-create RM tetap auto via `getOrCreateSlug`.
- Response punya `created_at`/`updated_at` (beda dari Unit).

## 9. Integration-ready gate (§C)

| Endpoint | Doc | BE impl | Diff | Contract | Postman | Ready? |
| :--- | :-: | :-: | :-: | :-: | :-: | :-: |
| GET `/` · POST `/` · GET/PUT/DELETE `/:id` · DELETE `/bulk` | ✅ | ✅ | n/a (FE TBD) | ✅ | ✅ | 🚧 FE TBD |

> **BE selesai & terverifikasi** (test hijau, contract safeParse lolos). Ready menunggu Fase FE.

## 10. Cross-link
[`./README.md`](./README.md) · [RM](../README.md)/[`../frontend-integration.md`](../frontend-integration.md) · [Unit](../unit/frontend-integration.md) · Postman `Inventory → RM → Categories`.
</content>
