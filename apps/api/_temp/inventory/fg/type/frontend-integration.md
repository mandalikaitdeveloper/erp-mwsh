# Inventory / FG / Type — Frontend Integration (Scope Level)

**Kontrak BE→FE** sub-scope FG Type: schema mirror, endpoint, service, queryOptions factory, hook 5-split, flow. Komponen/JSX → `frontend-dev-flow`; test FE → `frontend-testing`.

**Backend**: `api/src/modules/application/inventory/fg/type/` (rencana) · **FE**: `app/src/features/inventory/fg/type/type.*` · route `app/src/app/(application)/inventory/fg/types/`
**Endpoint base**: `/api/app/inventory/fg/types` · **Status FE**: 🚧 TBD

**Dependencies:**
- BE scope doc: [`./README.md`](./README.md) (Zod source, endpoint, error catalog).
- Parent FG scope: [`../README.md`](../README.md).
- Konvensi global: [`../../../../CONVENTIONS.md`](../../../../CONVENTIONS.md) · [`../../../../ERROR_HANDLING.md`](../../../../ERROR_HANDLING.md).
- Auth global: [`../../../../AUTH.md`](../../../../AUTH.md) (PASETO Bearer + 401-refresh, TANPA CSRF).

Lookup tipe produk jadi: CRUD + bulk-delete. Hard-delete + FK-guard. Tanpa status/trash/export.

---

## 1. Schema BE (verbatim)

**Source**: `api/src/modules/application/inventory/fg/type/type.schema.ts` (rencana). **Diff FE vs BE harus = 0.**

```ts
export const RequestFGTypeParamSchema = z.object({
    id: z.coerce.number().int().positive("ID tipe tidak valid"),
});

export const RequestFGTypeSchema = z.object({
    name: z
        .string({ error: "Nama tipe tidak boleh kosong" })
        .min(1, "Nama tipe tidak boleh kosong")
        .max(100, "Nama tipe maksimal 100 karakter"),
});

export const FG_TYPE_SORT_KEYS = ["name", "slug", "id"] as const;

export const QueryFGTypeSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(100).default(25).optional(),
    search: z.string().trim().min(1).optional(),
    sortBy: z.enum(FG_TYPE_SORT_KEYS).default("name").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("asc").optional(),
});

export const BulkIdsFGTypeSchema = z.object({
    ids: z.array(z.number().int().positive()).min(1, "Minimal 1 tipe harus dipilih"),
});

export const ResponseFGTypeSchema = z.object({
    id: z.number(),
    name: z.string(),
    slug: z.string(),
});
```

> Tidak ada enum Prisma eksternal di scope ini (berbeda dari FG main). `FG_TYPE_SORT_KEYS` adalah `as const` array — FE cukup re-declare inline atau import dari schema mirror.

---

## 2. FE Schema Mirror

**File**: `app/src/features/inventory/fg/type/type.schema.ts` 🚧 TBD — identik dengan §1.

```ts
import { z } from "zod";

export const RequestFGTypeSchema = z.object({
    name: z
        .string({ error: "Nama tipe tidak boleh kosong" })
        .min(1, "Nama tipe tidak boleh kosong")
        .max(100, "Nama tipe maksimal 100 karakter"),
});
export type RequestFGTypeDTO = z.input<typeof RequestFGTypeSchema>;   // input untuk form

export const QueryFGTypeSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(100).default(25).optional(),
    search: z.string().trim().min(1).optional(),
    sortBy: z.enum(["name", "slug", "id"]).default("name").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("asc").optional(),
});
export type QueryFGTypeDTO = z.infer<typeof QueryFGTypeSchema>;

export const BulkIdsFGTypeSchema = z.object({
    ids: z.array(z.number().int().positive()).min(1, "Minimal 1 tipe harus dipilih"),
});
export type BulkIdsFGTypeDTO = z.infer<typeof BulkIdsFGTypeSchema>;

export const ResponseFGTypeSchema = z.object({
    id: z.number(),
    name: z.string(),
    slug: z.string(),
});
export type ResponseFGTypeDTO = z.infer<typeof ResponseFGTypeSchema>; // infer untuk response
```

**Diff vs BE**: harus *empty*. Tidak ada transformasi service khusus (response `{id,name,slug}` tanpa Decimal/date coercion). Deviation = bug, fix di kode.

---

## 3. Routing — Endpoint Table

Semua protected (**Bearer, PASETO stateless**). Path prefix `/api/app/inventory/fg/types`.

| # | Method | Path | Body/Query | Body type | Response (status) | Error |
| :- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | GET | `/` | `QueryFGTypeDTO` | — | `{ data: ResponseFGTypeDTO[], len }` (200) | 400 |
| 2 | POST | `/` | `RequestFGTypeDTO` | JSON | `ResponseFGTypeDTO` (**201**) | 400 dup |
| 3 | DELETE | `/bulk` | `BulkIdsFGTypeDTO` | JSON | `{ deleted }` (200) | 400/404 |
| 4 | GET | `/:id` | — | — | `ResponseFGTypeDTO` (200) | 404 |
| 5 | PUT | `/:id` | `Partial<RequestFGTypeDTO>` | JSON | `ResponseFGTypeDTO` (200) | 400/404 |
| 6 | DELETE | `/:id` | — | — | `{ deleted: 1 }` (200) | 400/404 |

**Header**: `Authorization: Bearer <accessToken>` (auto via `@/lib/api`); `Content-Type: application/json` (berbody). **TANPA CSRF.**

Envelope: `{ query, status:"success", data }` · Error: `{ status:"error", message }`.

---

## 4. Service — FULL CODE (fungsi terekspor)

**File**: `app/src/features/inventory/fg/type/type.service.ts` 🚧 TBD

```ts
import { apiFetch } from "@/lib/api"; // Bearer + 401-refresh + unwrap envelope
import type {
    RequestFGTypeDTO,
    ResponseFGTypeDTO,
    QueryFGTypeDTO,
    BulkIdsFGTypeDTO,
} from "./type.schema";

const BASE = "/inventory/fg/types"; // apiFetch menambah prefix "/api/app"

export const list = (params: QueryFGTypeDTO): Promise<{ data: ResponseFGTypeDTO[]; len: number }> =>
    apiFetch(BASE, { searchParams: params });

export const detail = (id: number): Promise<ResponseFGTypeDTO> =>
    apiFetch(`${BASE}/${id}`);

export const create = (body: RequestFGTypeDTO): Promise<ResponseFGTypeDTO> =>
    apiFetch(BASE, { method: "POST", json: body });

export const update = (id: number, body: Partial<RequestFGTypeDTO>): Promise<ResponseFGTypeDTO> =>
    apiFetch(`${BASE}/${id}`, { method: "PUT", json: body });

export const remove = (id: number): Promise<{ deleted: number }> =>
    apiFetch(`${BASE}/${id}`, { method: "DELETE" });

export const bulkRemove = (body: BulkIdsFGTypeDTO): Promise<{ deleted: number }> =>
    apiFetch(`${BASE}/bulk`, { method: "DELETE", json: body });
```

**Aturan**: fungsi terekspor (bukan class); `import * as fgTypeService from "./type.service"`. Return type DTO eksplisit. `apiFetch` unwrap envelope → one-liner tanpa `try/catch`.

---

## 5. queryOptions Factory + Route Loader

**File**: `app/src/features/inventory/fg/type/type.queries.ts` 🚧 TBD

```ts
import { queryOptions } from "@tanstack/react-query";
import * as fgTypeService from "./type.service";
import type { QueryFGTypeDTO } from "./type.schema";

export const inventoryFGTypeQueries = {
    list: (params: QueryFGTypeDTO) =>
        queryOptions({
            queryKey: ["inventory.fg.type", params],
            queryFn: () => fgTypeService.list(params),
        }),
    detail: (id: number) =>
        queryOptions({
            queryKey: ["inventory.fg.type", id],
            queryFn: () => fgTypeService.detail(id),
        }),
};
```

**Route loader** (`app/src/app/(application)/inventory/fg/types/index.tsx`):

```ts
import { createFileRoute } from "@tanstack/react-router";
import { inventoryFGTypeQueries } from "@/features/inventory/fg/type/type.queries";
import { QueryFGTypeSchema } from "@/features/inventory/fg/type/type.schema";

export const Route = createFileRoute("/(application)/inventory/fg/types/")({
    validateSearch: (search) => QueryFGTypeSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(inventoryFGTypeQueries.list(deps.search)),
    component: InventoryFGTypePage,
});
```

---

## 6. Hooks — 5 Hook Split FULL CODE

**File**: `app/src/features/inventory/fg/type/use.type.ts` 🚧 TBD. queryKey/queryFn HANYA dari factory §5.

```ts
import { useState, useEffect, useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { inventoryFGTypeQueries } from "./type.queries";
import * as fgTypeService from "./type.service";
import type {
    RequestFGTypeDTO,
    ResponseFGTypeDTO,
    QueryFGTypeDTO,
    BulkIdsFGTypeDTO,
} from "./type.schema";

const ROUTE = "/(application)/inventory/fg/types/";

// 6.1 READ — list + detail (enabled flag)
export function useInventoryFGType(params?: QueryFGTypeDTO, id?: number) {
    const list = useQuery({ ...inventoryFGTypeQueries.list(params as QueryFGTypeDTO), enabled: !!params && !id });
    const detail = useQuery({ ...inventoryFGTypeQueries.detail(Number(id)), enabled: !!id && !params });
    return {
        types: list.data,
        type: detail.data,
        isLoading: list.isLoading || detail.isLoading,
        isError: list.isError || detail.isError,
        isFetching: list.isFetching || detail.isFetching,
    };
}

// 6.2 WRITE — create + update. Form error 400 → handleApiFormError(error, form.setError) DI KOMPONEN.
export function useFormInventoryFGType() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: ["inventory.fg.type"], type: "all" });

    const create = useMutation<ResponseFGTypeDTO, ApiClientError, RequestFGTypeDTO>({
        mutationKey: ["inventory.fg.type", "create"],
        mutationFn: (body) => fgTypeService.create(body),
        onSuccess: () => { setNotif({ title: "Tambah Tipe FG", message: "Tipe berhasil ditambahkan" }); invalidate(); },
    });
    const update = useMutation<ResponseFGTypeDTO, ApiClientError, { id: number; body: Partial<RequestFGTypeDTO> }>({
        mutationKey: ["inventory.fg.type", "update"],
        mutationFn: ({ id, body }) => fgTypeService.update(id, body),
        onSuccess: () => { setNotif({ title: "Ubah Tipe FG", message: "Tipe berhasil diperbarui" }); invalidate(); },
    });
    return { create, update };
}

// 6.3 ACTION — remove + bulkRemove (error 400 bila dipakai FG)
export function useActionInventoryFGType() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: ["inventory.fg.type"], type: "all" });

    const remove = useMutation<{ deleted: number }, ApiClientError, number>({
        mutationFn: (id) => fgTypeService.remove(id),
        onSuccess: () => { setNotif({ title: "Hapus Tipe FG", message: "Tipe dihapus" }); invalidate(); },
    });
    const bulkRemove = useMutation<{ deleted: number }, ApiClientError, BulkIdsFGTypeDTO>({
        mutationFn: (body) => fgTypeService.bulkRemove(body),
        onSuccess: () => { setNotif({ title: "Hapus Tipe FG", message: "Tipe terpilih dihapus" }); invalidate(); },
    });
    return { remove, bulkRemove };
}

// 6.4 TableState — URL state via TanStack Router + debounce (tanpa trash)
export function useInventoryFGTypeTableState() {
    const navigate = useNavigate({ from: ROUTE });
    const search = useSearch({ from: ROUTE }) as QueryFGTypeDTO;
    const patch = useCallback(
        (next: Partial<QueryFGTypeDTO>) => navigate({ search: (prev) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    useEffect(() => { patch({ search: debouncedSearch || undefined, page: 1 }); }, [debouncedSearch]);

    const sortBy = search.sortBy ?? "name";
    const sortOrder = search.sortOrder ?? "asc";
    const onSort = useCallback((key: string) => {
        patch({ sortBy: key as QueryFGTypeDTO["sortBy"], sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc", page: 1 });
    }, [sortBy, sortOrder, patch]);

    const resetFilters = () => { setSearchInput(""); patch({ search: undefined, sortBy: undefined, sortOrder: undefined, page: 1 }); };
    const queryParams = useMemo<QueryFGTypeDTO>(() => ({
        take: search.take ?? 25,
        page: search.page ?? 1,
        search: search.search ?? undefined,
        sortBy,
        sortOrder,
    }), [search, sortBy, sortOrder]);

    return {
        search: searchInput, setSearch: setSearchInput,
        sortBy, sortOrder, onSort,
        resetFilters, queryParams,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
    };
}

// 6.5 Query-wrapper — bundling list + tableState untuk page consumer
export function useInventoryFGTypeQuery(params: QueryFGTypeDTO) {
    const q = useInventoryFGType(params);
    return { data: q.types?.data ?? [], meta: q.types, ...q };
}
```

---

## 7. Flow (Mermaid)

```mermaid
sequenceDiagram
    autonumber
    participant UI as Table
    participant H as useActionInventoryFGType
    participant S as fgTypeService
    participant BE as Backend

    UI->>H: remove.mutate(id)
    H->>S: remove(id)
    S->>BE: DELETE /types/:id
    alt dipakai FG
        BE-->>S: 400 "Tipe masih digunakan oleh Finish Goods"
        H-->>UI: notif error (baris tetap)
    else aman
        BE-->>S: 200 { deleted: 1 }
        H-->>UI: invalidate → baris hilang
    end
```

---

## 8. Edge Cases & Per-Scope Quirks

- **Hard-delete + FK-guard**: delete 400 bila type masih dirujuk oleh minimal 1 `FinishGood`. Tanpa trash.
- **`slug` server-side**; nama duplikat → 400 (`"Tipe dengan nama tersebut sudah tersedia"`). FG main `getOrCreateSlug` tidak terganggu — ini CRUD eksplisit, bukan ganti mekanisme inline-create.
- **Response ramping** `{id,name,slug}` tanpa timestamp/status. FE tidak perlu Date coercion.
- **Bulk-delete**: error 400 menyebut nama type yang masih dipakai. FE tampilkan pesan dari BE apa adanya.
- **Debounce search**: 500ms (`useDebounce`), URL sync via `navigate({ search })` (type-safe `validateSearch`).
- **queryKey** = `["inventory.fg.type", ...]` — beda dari parent FG main `["inventory.fg", ...]`. Invalidate tidak saling pengaruh.

---

## 9. Integration-ready gate (§C)

| Endpoint | Doc | BE impl | Diff FE↔BE | Contract test | Postman | Ready? |
| :--- | :-: | :-: | :-: | :-: | :-: | :-: |
| GET `/` | ✅ | 🔵 TBD | 🚧 FE TBD | 🔵 TBD | 🔵 TBD | 🔵 |
| POST `/` | ✅ | 🔵 TBD | 🚧 | 🔵 TBD | 🔵 TBD | 🔵 |
| GET `/:id` | ✅ | 🔵 TBD | 🚧 | 🔵 TBD | 🔵 TBD | 🔵 |
| PUT `/:id` | ✅ | 🔵 TBD | 🚧 | 🔵 TBD | 🔵 TBD | 🔵 |
| DELETE `/:id` | ✅ | 🔵 TBD | 🚧 | 🔵 TBD | 🔵 TBD | 🔵 |
| DELETE `/bulk` | ✅ | 🔵 TBD | 🚧 | 🔵 TBD | 🔵 TBD | 🔵 |

> **Status:** DESIGN-FIRST — semua kolom TBD menunggu Fase BE (backend-dev-flow) + Fase FE (frontend-dev-flow). Update kolom setelah implementasi lolos gate (kode + test + contract safeParse + Postman).

---

## 10. Cross-link

- BE scope doc: [`./README.md`](./README.md)
- Parent FG scope: [`../README.md`](../README.md) · [`../frontend-integration.md`](../frontend-integration.md)
- SOP mirror (RM Unit): `api/docs/application/inventory/rm/unit/frontend-integration.md`
- Postman folder: `Inventory → FG → Types` di `docs/postman/erp-mandalika.postman_collection.json`.
