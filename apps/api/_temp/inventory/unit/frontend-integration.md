# Inventory / RM / Unit — Frontend Integration (Scope Level)

**Kontrak BE→FE** sub-scope Unit: schema mirror, endpoint, service, hook 5-split, flow. Komponen/JSX → `frontend-dev-flow`; test FE → `frontend-testing`.

**Backend**: `api/src/modules/application/inventory/unit/` (rancangan) · **FE**: `app/src/features/inventory/unit/unit.*` · route `app/src/app/(application)/inventory/units/`
**Endpoint base**: `/api/app/inventory/units` · **Status FE**: 🚧 TBD

Lookup satuan: CRUD + bulk-delete. Hard-delete + FK-guard. Tanpa status/trash/export.

---

## 1. Schema BE (verbatim)

```ts
export const RequestUnitSchema = z.object({
    name: z.string({ error: "Nama unit tidak boleh kosong" }).min(1, "Nama unit tidak boleh kosong").max(100, "Nama unit maksimal 100 karakter"),
});
export const QueryUnitSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(100).default(25).optional(),
    search: z.string().trim().min(1).optional(),
    sortBy: z.enum(["name", "slug", "id"]).default("name").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("asc").optional(),
});
export const BulkIdsUnitSchema = z.object({
    ids: z.array(z.number().int().positive()).min(1, "Minimal 1 unit harus dipilih"),
});
export const ResponseUnitSchema = z.object({ id: z.number(), name: z.string(), slug: z.string() });
```

## 2. FE Schema Mirror

**File**: `app/src/features/inventory/unit/unit.schema.ts` 🚧 TBD — identik dengan §1 (`RequestUnitDTO = z.input`, `ResponseUnitDTO = z.infer`). **Diff vs BE = 0** (tidak ada enum eksternal).

## 3. Routing — Endpoint Table

| # | Method | Path | Body/Query | Response (status) |
| :- | :--- | :--- | :--- | :--- |
| 1 | GET | `/` | `QueryUnitDTO` | `{ data: ResponseUnitDTO[], len }` (200) |
| 2 | POST | `/` | `RequestUnitDTO` | `ResponseUnitDTO` (**201**) |
| 3 | DELETE | `/bulk` | `BulkIdsUnitDTO` | `{ deleted }` (200) |
| 4 | GET | `/:id` | — | `ResponseUnitDTO` (200) |
| 5 | PUT | `/:id` | `Partial<RequestUnitDTO>` | `ResponseUnitDTO` (200) |
| 6 | DELETE | `/:id` | — | `{ deleted: 1 }` (200) |

## 4. Service — FULL CODE

**File**: `app/src/features/inventory/unit/unit.service.ts` 🚧 TBD

```ts
import { apiFetch } from "@/lib/api";
import type { RequestUnitDTO, ResponseUnitDTO, QueryUnitDTO, BulkIdsUnitDTO } from "./unit.schema";

const BASE = "/inventory/units";

export const list = (params: QueryUnitDTO): Promise<{ data: ResponseUnitDTO[]; len: number }> =>
    apiFetch(BASE, { searchParams: params });
export const detail = (id: number): Promise<ResponseUnitDTO> => apiFetch(`${BASE}/${id}`);
export const create = (body: RequestUnitDTO): Promise<ResponseUnitDTO> =>
    apiFetch(BASE, { method: "POST", json: body });
export const update = (id: number, body: Partial<RequestUnitDTO>): Promise<ResponseUnitDTO> =>
    apiFetch(`${BASE}/${id}`, { method: "PUT", json: body });
export const remove = (id: number): Promise<{ deleted: number }> =>
    apiFetch(`${BASE}/${id}`, { method: "DELETE" });
export const bulkDelete = (body: BulkIdsUnitDTO): Promise<{ deleted: number }> =>
    apiFetch(`${BASE}/bulk`, { method: "DELETE", json: body });
```

## 5. queryOptions Factory + Route Loader

```ts
// app/src/features/inventory/unit/unit.queries.ts 🚧 TBD
import { queryOptions } from "@tanstack/react-query";
import * as unitService from "./unit.service";
import type { QueryUnitDTO } from "./unit.schema";

export const inventoryUnitQueries = {
    list: (params: QueryUnitDTO) => queryOptions({ queryKey: ["inventory.rm.unit", params], queryFn: () => unitService.list(params) }),
    detail: (id: number) => queryOptions({ queryKey: ["inventory.rm.unit", id], queryFn: () => unitService.detail(id) }),
};
```

Route loader (`.../inventory/units/index.tsx`): `validateSearch: QueryUnitSchema.parse`, `loader → ensureQueryData(inventoryUnitQueries.list(search))`.

## 6. Hooks — 5 Hook Split FULL CODE

**File**: `app/src/features/inventory/unit/use.unit.ts` 🚧 TBD. queryKey/queryFn HANYA dari factory §5.

```ts
import { useState, useEffect, useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { inventoryUnitQueries } from "./unit.queries";
import * as unitService from "./unit.service";
import type { RequestUnitDTO, ResponseUnitDTO, QueryUnitDTO, BulkIdsUnitDTO } from "./unit.schema";

const ROUTE = "/(application)/inventory/units/";

// 6.1 READ
export function useInventoryUnit(params?: QueryUnitDTO, id?: number) {
    const list = useQuery({ ...inventoryUnitQueries.list(params as QueryUnitDTO), enabled: !!params && !id });
    const detail = useQuery({ ...inventoryUnitQueries.detail(Number(id)), enabled: !!id && !params });
    return { units: list.data, unit: detail.data, isLoading: list.isLoading || detail.isLoading, isError: list.isError || detail.isError, isFetching: list.isFetching || detail.isFetching };
}

// 6.2 WRITE
export function useFormInventoryUnit() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: ["inventory.rm.unit"], type: "all" });
    const create = useMutation<ResponseUnitDTO, ApiClientError, RequestUnitDTO>({ mutationKey: ["inventory.rm.unit", "create"], mutationFn: (b) => unitService.create(b), onSuccess: () => { setNotif({ title: "Tambah Unit", message: "Unit ditambahkan" }); invalidate(); } });
    const update = useMutation<ResponseUnitDTO, ApiClientError, { id: number; body: Partial<RequestUnitDTO> }>({ mutationKey: ["inventory.rm.unit", "update"], mutationFn: ({ id, body }) => unitService.update(id, body), onSuccess: () => { setNotif({ title: "Ubah Unit", message: "Unit diperbarui" }); invalidate(); } });
    return { create, update };
}

// 6.3 ACTION — delete + bulkDelete (error 400 bila dipakai RM)
export function useActionInventoryUnit() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: ["inventory.rm.unit"], type: "all" });
    const remove = useMutation<{ deleted: number }, ApiClientError, number>({ mutationFn: (id) => unitService.remove(id), onSuccess: () => { setNotif({ title: "Hapus Unit", message: "Unit dihapus" }); invalidate(); } });
    const bulkDelete = useMutation<{ deleted: number }, ApiClientError, BulkIdsUnitDTO>({ mutationFn: (b) => unitService.bulkDelete(b), onSuccess: () => { setNotif({ title: "Hapus Unit", message: "Unit terpilih dihapus" }); invalidate(); } });
    return { remove, bulkDelete };
}

// 6.4 TableState (tanpa trash)
export function useInventoryUnitTableState() {
    const navigate = useNavigate({ from: ROUTE });
    const search = useSearch({ from: ROUTE }) as QueryUnitDTO;
    const patch = useCallback((next: Partial<QueryUnitDTO>) => navigate({ search: (prev) => ({ ...prev, ...next }) }), [navigate]);
    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    useEffect(() => { patch({ search: debouncedSearch || undefined, page: 1 }); }, [debouncedSearch]);
    const sortBy = search.sortBy ?? "name";
    const sortOrder = search.sortOrder ?? "asc";
    const onSort = useCallback((key: string) => { patch({ sortBy: key as QueryUnitDTO["sortBy"], sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc", page: 1 }); }, [sortBy, sortOrder, patch]);
    const resetFilters = () => { setSearchInput(""); patch({ search: undefined, sortBy: undefined, sortOrder: undefined, page: 1 }); };
    const queryParams = useMemo<QueryUnitDTO>(() => ({ take: search.take ?? 25, page: search.page ?? 1, search: search.search ?? undefined, sortBy, sortOrder }), [search, sortBy, sortOrder]);
    return { search: searchInput, setSearch: setSearchInput, sortBy, sortOrder, onSort, resetFilters, queryParams, setPage: (p: number) => patch({ page: p }), setPageSize: (t: number) => patch({ take: t, page: 1 }) };
}

// 6.5 Query-wrapper
export function useInventoryUnitQuery(params: QueryUnitDTO) {
    const q = useInventoryUnit(params);
    return { data: q.units?.data ?? [], meta: q.units, ...q };
}
```

## 7. Flow (Mermaid)

```mermaid
sequenceDiagram
    autonumber
    participant UI as Table
    participant H as useActionInventoryUnit
    participant S as unitService
    participant BE as Backend
    UI->>H: remove.mutate(id)
    H->>S: remove(id)
    S->>BE: DELETE /:id
    alt dipakai RM
        BE-->>S: 400 "Satuan masih digunakan…"
        H-->>UI: notif error (baris tetap)
    else aman
        BE-->>S: 200 { deleted: 1 }
        H-->>UI: invalidate → baris hilang
    end
```

## 8. Edge Cases
- **Hard-delete + FK-guard**: delete 400 bila unit dipakai RM. Tanpa trash.
- **`slug` server-side**; nama duplikat → 400. Inline-create RM tetap auto via `getOrCreateSlug`.
- **Response ramping** `{id,name,slug}` (tanpa timestamp). Tanpa status/export.

## 9. Integration-ready gate (§C)

| Endpoint | Doc | BE impl | Diff | Contract | Postman | Ready? |
| :--- | :-: | :-: | :-: | :-: | :-: | :-: |
| GET `/` · POST `/` · GET/PUT/DELETE `/:id` · DELETE `/bulk` | ✅ | ✅ | n/a (FE TBD) | ✅ | ✅ | 🚧 FE TBD |

> **BE selesai & terverifikasi** (test hijau, contract safeParse lolos). Ready menunggu Fase FE.

## 10. Cross-link
[`./README.md`](./README.md) · [RM](../README.md)/[`../frontend-integration.md`](../frontend-integration.md) · Postman `Inventory → RM → Units`.
</content>
