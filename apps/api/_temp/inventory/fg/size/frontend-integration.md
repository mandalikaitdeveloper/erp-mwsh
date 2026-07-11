# Inventory / FG / Size — Frontend Integration

**Kontrak BE→FE** sub-scope FG Size: schema mirror, endpoint, service (fungsi terekspor), queryOptions factory, hook 5-split. Komponen/JSX → `frontend-dev-flow`; test FE → `frontend-testing`.

**Backend**: `api/src/modules/application/inventory/fg/size/` (rancangan) · **FE**: `app/src/features/inventory/fg/size/size.*` · route entry `app/src/app/(application)/inventory/fg/sizes/`
**Endpoint base**: `/api/app/inventory/fg/sizes` · **Status FE**: 🚧 TBD

Lookup ukuran FG (ML): CRUD + bulk-delete. Hard-delete + FK-guard. Tanpa status/trash/export.

**Dependencies:**
- BE scope doc: [`./README.md`](./README.md) (Zod source, endpoint, error catalog).
- Konvensi global: [`../../../../CONVENTIONS.md`](../../../../CONVENTIONS.md) (casing, pagination, envelope).
- Auth global: `../../../../AUTH.md` (PASETO Bearer + 401-refresh, TANPA CSRF).

> **Catatan penting:** `size` di response sub-modul ini adalah **integer murni** (`number`), bukan string `"60 ML"`. Format tampilan hanya dilakukan di FG main module. FE yang menggunakan data dari endpoint ini harus memformat sendiri bila perlu (`${size} ML`).

---

## 1. Schema BE (verbatim)

**Source (rencana)**: `api/src/modules/application/inventory/fg/size/size.schema.ts`.

```ts
import { z } from "zod";

export const RequestFGSizeParamSchema = z.object({
    id: z.coerce.number().int().positive("ID ukuran tidak valid"),
});
export type RequestFGSizeParamDTO = z.infer<typeof RequestFGSizeParamSchema>;

export const RequestFGSizeSchema = z.object({
    size: z
        .coerce.number({ error: "Ukuran tidak boleh kosong" })
        .int()
        .min(1, "Ukuran minimal 1"),
});
export type RequestFGSizeDTO = z.infer<typeof RequestFGSizeSchema>;

export const FG_SIZE_SORT_KEYS = ["size", "id"] as const;

export const QueryFGSizeSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(100).default(25).optional(),
    sortBy: z.enum(FG_SIZE_SORT_KEYS).default("size").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("asc").optional(),
});
export type QueryFGSizeDTO = z.infer<typeof QueryFGSizeSchema>;

export const BulkIdsFGSizeSchema = z.object({
    ids: z
        .array(z.number().int().positive())
        .min(1, "Minimal 1 ukuran harus dipilih"),
});
export type BulkIdsFGSizeDTO = z.infer<typeof BulkIdsFGSizeSchema>;

export const ResponseFGSizeSchema = z.object({
    id: z.number(),
    size: z.number(), // integer ML — format "60 ML" hanya di FG main module
});
export type ResponseFGSizeDTO = z.infer<typeof ResponseFGSizeSchema>;
```

> **TIDAK ADA `search`** di `QueryFGSizeSchema` — list numerik kecil, cukup sort + paginate.

---

## 2. FE Schema Mirror

**File**: `app/src/features/inventory/fg/size/size.schema.ts` 🚧 TBD

```ts
import { z } from "zod";

export const RequestFGSizeSchema = z.object({
    size: z
        .coerce.number({ error: "Ukuran tidak boleh kosong" })
        .int()
        .min(1, "Ukuran minimal 1"),
});
export type RequestFGSizeDTO = z.input<typeof RequestFGSizeSchema>;   // z.input untuk form

export const QueryFGSizeSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(100).default(25).optional(),
    sortBy: z.enum(["size", "id"]).default("size").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("asc").optional(),
});
export type QueryFGSizeDTO = z.infer<typeof QueryFGSizeSchema>;

export const BulkIdsFGSizeSchema = z.object({
    ids: z
        .array(z.number().int().positive())
        .min(1, "Minimal 1 ukuran harus dipilih"),
});
export type BulkIdsFGSizeDTO = z.infer<typeof BulkIdsFGSizeSchema>;

export const ResponseFGSizeSchema = z.object({
    id: z.number(),
    size: z.number(),
});
export type ResponseFGSizeDTO = z.infer<typeof ResponseFGSizeSchema>; // z.infer untuk response
```

**Diff vs BE harus = 0.** Tidak ada enum eksternal — tidak perlu import `@/shared/types`.

---

## 3. Routing — Endpoint Table

Semua protected (**Bearer, PASETO stateless**). Path prefix `/api/app/inventory/fg/sizes`.

| # | Method | Path | Body / Query | Response (status) | Error |
| :- | :--- | :--- | :--- | :--- | :--- |
| 1 | GET | `/` | `QueryFGSizeDTO` | `{ data: ResponseFGSizeDTO[], len }` (200) | 400 |
| 2 | POST | `/` | `RequestFGSizeDTO` | `ResponseFGSizeDTO` (**201**) | 400 dup |
| 3 | DELETE | `/bulk` | `BulkIdsFGSizeDTO` | `{ deleted }` (200) | 400 in-use / 404 |
| 4 | GET | `/:id` | — | `ResponseFGSizeDTO` (200) | 404 |
| 5 | PUT | `/:id` | `Partial<RequestFGSizeDTO>` | `ResponseFGSizeDTO` (200) | 400 / 404 |
| 6 | DELETE | `/:id` | — | `{ deleted: 1 }` (200) | 400 in-use / 404 |

**Header**: `Authorization: Bearer <accessToken>` (auto `@/lib/api`); `Content-Type: application/json` (berbody). **TANPA CSRF.**

Envelope: `{ query, status:"success", data }` · Error: `{ status:"error", message }`.

---

## 4. Service — FULL CODE (fungsi terekspor)

**File**: `app/src/features/inventory/fg/size/size.service.ts` 🚧 TBD

```ts
import { apiFetch } from "@/lib/api"; // Bearer + 401-refresh + unwrap envelope
import type {
    RequestFGSizeDTO,
    ResponseFGSizeDTO,
    QueryFGSizeDTO,
    BulkIdsFGSizeDTO,
} from "./size.schema";

const BASE = "/inventory/fg/sizes"; // apiFetch menambah prefix "/api/app"

export const list = (params: QueryFGSizeDTO): Promise<{ data: ResponseFGSizeDTO[]; len: number }> =>
    apiFetch(BASE, { searchParams: params });

export const detail = (id: number): Promise<ResponseFGSizeDTO> =>
    apiFetch(`${BASE}/${id}`);

export const create = (body: RequestFGSizeDTO): Promise<ResponseFGSizeDTO> =>
    apiFetch(BASE, { method: "POST", json: body });

export const update = (id: number, body: Partial<RequestFGSizeDTO>): Promise<ResponseFGSizeDTO> =>
    apiFetch(`${BASE}/${id}`, { method: "PUT", json: body });

export const remove = (id: number): Promise<{ deleted: number }> =>
    apiFetch(`${BASE}/${id}`, { method: "DELETE" });

export const bulkDelete = (body: BulkIdsFGSizeDTO): Promise<{ deleted: number }> =>
    apiFetch(`${BASE}/bulk`, { method: "DELETE", json: body });
```

**Aturan**: fungsi terekspor (bukan class); `import * as fgSizeService from "./size.service"`. Return type DTO eksplisit. `apiFetch` unwrap envelope → one-liner tanpa `try/catch`.

---

## 5. queryOptions Factory + Route Loader

**File**: `app/src/features/inventory/fg/size/size.queries.ts` 🚧 TBD

```ts
import { queryOptions } from "@tanstack/react-query";
import * as fgSizeService from "./size.service";
import type { QueryFGSizeDTO } from "./size.schema";

export const inventoryFgSizeQueries = {
    list: (params: QueryFGSizeDTO) =>
        queryOptions({
            queryKey: ["inventory.fg.size", params],
            queryFn: () => fgSizeService.list(params),
        }),
    detail: (id: number) =>
        queryOptions({
            queryKey: ["inventory.fg.size", id],
            queryFn: () => fgSizeService.detail(id),
        }),
};
```

**Route loader** (`app/src/app/(application)/inventory/fg/sizes/index.tsx`):

```ts
import { createFileRoute } from "@tanstack/react-router";
import { inventoryFgSizeQueries } from "@/features/inventory/fg/size/size.queries";
import { QueryFGSizeSchema } from "@/features/inventory/fg/size/size.schema";

export const Route = createFileRoute("/(application)/inventory/fg/sizes/")({
    validateSearch: (search) => QueryFGSizeSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(inventoryFgSizeQueries.list(deps.search)),
    component: InventoryFGSizePage,
});
```

---

## 6. Hooks — 5 Hook Split FULL CODE

**File**: `app/src/features/inventory/fg/size/use.size.ts` 🚧 TBD. queryKey/queryFn HANYA dari factory §5.

```ts
import { useState, useEffect, useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { inventoryFgSizeQueries } from "./size.queries";
import * as fgSizeService from "./size.service";
import type {
    RequestFGSizeDTO,
    ResponseFGSizeDTO,
    QueryFGSizeDTO,
    BulkIdsFGSizeDTO,
} from "./size.schema";

const ROUTE = "/(application)/inventory/fg/sizes/";

// 6.1 READ — list + detail (enabled flag)
export function useInventoryFGSize(params?: QueryFGSizeDTO, id?: number) {
    const list = useQuery({
        ...inventoryFgSizeQueries.list(params as QueryFGSizeDTO),
        enabled: !!params && !id,
    });
    const detail = useQuery({
        ...inventoryFgSizeQueries.detail(Number(id)),
        enabled: !!id && !params,
    });
    return {
        sizes: list.data,
        size: detail.data,
        isLoading: list.isLoading || detail.isLoading,
        isError: list.isError || detail.isError,
        isFetching: list.isFetching || detail.isFetching,
    };
}

// 6.2 WRITE — create + update. Error 400 duplikat/wajib-isi → handleApiFormError(error, form.setError) DI KOMPONEN.
export function useFormInventoryFGSize() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: ["inventory.fg.size"], type: "all" });

    const create = useMutation<ResponseFGSizeDTO, ApiClientError, RequestFGSizeDTO>({
        mutationKey: ["inventory.fg.size", "create"],
        mutationFn: (body) => fgSizeService.create(body),
        onSuccess: () => {
            setNotif({ title: "Tambah Ukuran FG", message: "Ukuran berhasil ditambahkan" });
            invalidate();
        },
    });
    const update = useMutation<
        ResponseFGSizeDTO,
        ApiClientError,
        { id: number; body: Partial<RequestFGSizeDTO> }
    >({
        mutationKey: ["inventory.fg.size", "update"],
        mutationFn: ({ id, body }) => fgSizeService.update(id, body),
        onSuccess: () => {
            setNotif({ title: "Ubah Ukuran FG", message: "Ukuran berhasil diperbarui" });
            invalidate();
        },
    });
    return { create, update };
}

// 6.3 ACTION — delete + bulkDelete (error 400 bila dipakai FG)
export function useActionInventoryFGSize() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: ["inventory.fg.size"], type: "all" });

    const remove = useMutation<{ deleted: number }, ApiClientError, number>({
        mutationFn: (id) => fgSizeService.remove(id),
        onSuccess: () => {
            setNotif({ title: "Hapus Ukuran FG", message: "Ukuran dihapus" });
            invalidate();
        },
    });
    const bulkDelete = useMutation<{ deleted: number }, ApiClientError, BulkIdsFGSizeDTO>({
        mutationFn: (body) => fgSizeService.bulkDelete(body),
        onSuccess: () => {
            setNotif({ title: "Hapus Ukuran FG", message: "Ukuran terpilih dihapus" });
            invalidate();
        },
    });
    return { remove, bulkDelete };
}

// 6.4 TableState — URL state via TanStack Router. Tanpa search (numerik, list kecil).
export function useInventoryFGSizeTableState() {
    const navigate = useNavigate({ from: ROUTE });
    const search = useSearch({ from: ROUTE }) as QueryFGSizeDTO;
    const patch = useCallback(
        (next: Partial<QueryFGSizeDTO>) =>
            navigate({ search: (prev) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const sortBy = search.sortBy ?? "size";
    const sortOrder = search.sortOrder ?? "asc";
    const onSort = useCallback(
        (key: string) => {
            patch({
                sortBy: key as QueryFGSizeDTO["sortBy"],
                sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc",
                page: 1,
            });
        },
        [sortBy, sortOrder, patch],
    );

    const resetFilters = () => {
        patch({ sortBy: undefined, sortOrder: undefined, page: 1 });
    };

    const queryParams = useMemo<QueryFGSizeDTO>(
        () => ({
            take: search.take ?? 25,
            page: search.page ?? 1,
            sortBy,
            sortOrder,
        }),
        [search, sortBy, sortOrder],
    );

    return {
        sortBy,
        sortOrder,
        onSort,
        resetFilters,
        queryParams,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
    };
}

// 6.5 Query-wrapper — bundling list + tableState untuk page consumer
export function useInventoryFGSizeQuery(params: QueryFGSizeDTO) {
    const q = useInventoryFGSize(params);
    return { data: q.sizes?.data ?? [], meta: q.sizes, ...q };
}
```

---

## 7. Flow (Mermaid)

```mermaid
sequenceDiagram
    autonumber
    participant UI as Table
    participant H as useActionInventoryFGSize
    participant S as fgSizeService
    participant BE as Backend
    UI->>H: remove.mutate(id)
    H->>S: remove(id)
    S->>BE: DELETE /api/app/inventory/fg/sizes/:id (Bearer)
    alt dipakai FG
        BE-->>S: 400 "Ukuran masih digunakan oleh Finish Goods"
        H-->>UI: notif error (baris tetap)
    else aman
        BE-->>S: 200 { deleted: 1 }
        H-->>UI: invalidate(["inventory.fg.size"]) → baris hilang
    end
```

---

## 8. Edge Cases

- **Hard-delete + FK-guard**: delete/bulkDelete → 400 bila ukuran dipakai ≥1 `FinishGood`. FE harus tampilkan pesan error dari `message` envelope.
- **`size` = integer, bukan string.** Response `{ id: 1, size: 60 }` — FE format sendiri jika perlu (`${size} ML`). Jangan asumsikan BE mengirim `"60 ML"` (itu hanya di FG main module).
- **Tanpa search.** Tidak ada input pencarian di UI — cukup sort + paginate. `QueryFGSizeSchema` tidak punya field `search`.
- **Duplikat size**: create/update `size` yang sudah ada → 400 `"Ukuran tersebut sudah tersedia"`. Tampilkan di field error form.
- **Response ramping** `{id, size}` — tanpa timestamp/status.
- **Inline-create koeksistensi**: FG main module dapat otomatis membuat baris baru via `getOrCreateSize`. Bila FE menambah size lewat sub-modul ini, queryKey `["inventory.fg.size"]` perlu di-invalidate setelah operasi FG create/update bila relevan (biasanya tidak perlu karena halaman terpisah).

---

## 9. Integration-ready gate (§C)

| Endpoint | Doc | BE impl | Diff FE↔BE | Contract test | Postman | Ready? |
| :--- | :-: | :-: | :-: | :-: | :-: | :-: |
| GET `/` | ✅ | 🔴 TBD | 🚧 (FE TBD) | 🔴 TBD | 🔴 TBD | 🔴 |
| POST `/` | ✅ | 🔴 TBD | 🚧 | 🔴 TBD | 🔴 TBD | 🔴 |
| GET `/:id` | ✅ | 🔴 TBD | 🚧 | 🔴 TBD | 🔴 TBD | 🔴 |
| PUT `/:id` | ✅ | 🔴 TBD | 🚧 | 🔴 TBD | 🔴 TBD | 🔴 |
| DELETE `/:id` | ✅ | 🔴 TBD | 🚧 | 🔴 TBD | 🔴 TBD | 🔴 |
| DELETE `/bulk` | ✅ | 🔴 TBD | 🚧 | 🔴 TBD | 🔴 TBD | 🔴 |

> Endpoint baru boleh dipakai FE setelah: (1) doc ini + README selesai ✅, (2) BE impl + test hijau, (3) Diff FE↔BE = 0, (4) contract `ResponseFGSizeSchema.safeParse()` lolos, (5) ada di Postman.

---

## 10. Cross-link

- BE scope doc: [`./README.md`](./README.md)
- FG parent: [`../README.md`](../README.md) / [`../frontend-integration.md`](../frontend-integration.md)
- FG Type (sub-modul serupa): [`../type/README.md`](../type/README.md)
- Postman folder (rencana): `Inventory → FG → Sizes`
- **Service/queries/hooks SOP**: skill `frontend-service` · `frontend-query-hooks`
- **Komponen (List/Form/Dialog)**: skill `frontend-dev-flow` · `frontend-ui-design`
