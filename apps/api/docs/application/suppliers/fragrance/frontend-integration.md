# Frontend Integration: Suppliers / Fragrance

**Status:** 🚧 Contract terkunci, FE belum diimplementasi
**Diff vs BE:** N/A (FE schema belum ada — saat dibuat, diff wajib = empty)
**Base path:** `/api/app/suppliers/fragrance`
**Perm keys:** `supplier:fragrance:read`, `supplier:fragrance:create`, `supplier:fragrance:update`, `supplier:fragrance:delete`, `supplier:fragrance:restore`

---

## ⚠️ Catatan penting untuk FE

1. **Endpoint terpisah dari parent** — `/suppliers/fragrance/` adalah sub-path yang di-mount sebelum `/:slug`. Jangan hit `/suppliers/:slug` untuk fragrance supplier.
2. **`is_fragrance` tidak di-expose** — FE tidak perlu mengelola field ini. Endpoint sudah menjadi discriminator.
3. **RBAC terpisah** — User harus punya `supplier:fragrance:*` permission. Tidak cukup punya `supplier:read`.
4. **Schema identik dengan parent** — `RequestFragranceSchema` = `RequestSupplierSchema` (re-export). Bisa reuse FE schema dari parent jika di-alias.
5. **`cleanTrash`** hanya menghapus fragrance supplier di trash. Tidak menyentuh non-fragrance.
6. **`code` optional** — jika tidak dikirim, BE auto-generate `SUP-XXXXX-0001` (scan tabel yang sama dengan parent, code globally unique).

---

## 1. Schema Mirror (FE)

File: `app/src/features/suppliers/fragrance/fragrance.schema.ts`

Schema identik dengan parent. Bisa re-export + alias dari parent FE schema, atau buat file terpisah.

**Opsi A — re-export dari parent FE schema (direkomendasikan jika field identik tetap):**

```ts
export {
    RequestSupplierSchema as RequestFragranceSchema,
    type RequestSupplierDTO as RequestFragranceDTO,
    ResponseSupplierSchema as ResponseFragranceSchema,
    type ResponseSupplierDTO as ResponseFragranceDTO,
    QuerySupplierSchema as QueryFragranceSchema,
    type QuerySupplierDTO as QueryFragranceDTO,
    SUPPLIER_SOURCE_VALUES,
    SUPPLIER_CURRENCY_VALUES,
} from "../supplier.schema";
```

**Opsi B — file terpisah (jika fragrance butuh field berbeda di masa depan):**

```ts
import { z } from "zod";

export const SUPPLIER_SOURCE_VALUES = ["LOCAL", "IMPORT"] as const;
export const SUPPLIER_CURRENCY_VALUES = ["IDR", "USD", "CNY", "EUR"] as const;

export const RequestFragranceSchema = z.object({
    code: z
        .string()
        .min(1)
        .max(15)
        .regex(
            /^[A-Za-z0-9-]+$/,
            "Code hanya boleh huruf, angka, dan tanda hubung",
        )
        .optional(),
    name: z.string().min(1, "Nama supplier wajib diisi").max(100),
    addresses: z.string().nullable().optional(),
    country: z.string().max(100).nullable().optional(),
    phone: z.string().max(20).nullable().optional(),
    source: z.enum(SUPPLIER_SOURCE_VALUES).default("LOCAL"),
    currency: z.enum(SUPPLIER_CURRENCY_VALUES).default("IDR"),
});
export type RequestFragranceDTO = z.input<typeof RequestFragranceSchema>;

export const ResponseFragranceSchema = z.object({
    code: z.string(),
    name: z.string(),
    slug: z.string(),
    addresses: z.string().nullable(),
    country: z.string().nullable(),
    phone: z.string().nullable(),
    source: z.enum(SUPPLIER_SOURCE_VALUES),
    currency: z.enum(SUPPLIER_CURRENCY_VALUES),
    updated_by: z.string().nullable(),
    deleted_at: z.date().nullable(),
    created_at: z.date(),
    updated_at: z.date(),
});
export type ResponseFragranceDTO = z.infer<typeof ResponseFragranceSchema>;

export const QueryFragranceSchema = z.object({
    page: z.number().int().positive().default(1).optional(),
    take: z.number().int().positive().max(100).default(25).optional(),
    search: z.string().optional(),
    sortBy: z
        .enum(["name", "country", "updated_at", "created_at"])
        .default("updated_at")
        .optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    trash: z.boolean().default(false).optional(),
    visibleColumns: z.string().optional(),
});
export type QueryFragranceDTO = z.input<typeof QueryFragranceSchema>;
```

### Diff vs BE

| Field                    | BE                                                | FE                                 | Match              |
| ------------------------ | ------------------------------------------------- | ---------------------------------- | ------------------ |
| `code` (request)         | `z.string().min(1).max(15).regex(...).optional()` | identik                            | ✅                 |
| `name`                   | `z.string().min(1).max(100)`                      | identik                            | ✅                 |
| `code` (response)        | `z.string()`                                      | identik                            | ✅                 |
| `slug`                   | `z.string()`                                      | identik                            | ✅                 |
| `addresses`              | `z.string().nullable().optional()`                | identik                            | ✅                 |
| `country`                | `z.string().max(100).nullable().optional()`       | identik                            | ✅                 |
| `phone`                  | `z.string().max(20).nullable().optional()`        | identik                            | ✅                 |
| `source`                 | `z.enum(SupplierSource)`                          | `z.enum(SUPPLIER_SOURCE_VALUES)`   | ✅ (nilai identik) |
| `currency`               | `z.enum(SupplierCurrency)`                        | `z.enum(SUPPLIER_CURRENCY_VALUES)` | ✅ (nilai identik) |
| `updated_by`             | `z.string().nullable()`                           | identik                            | ✅                 |
| `deleted_at`             | `z.date().nullable()`                             | identik                            | ✅                 |
| `created_at`             | `z.date()`                                        | identik                            | ✅                 |
| `updated_at`             | `z.date()`                                        | identik                            | ✅                 |
| `visibleColumns` (query) | `z.string().optional()`                           | `z.string().optional()`            | ✅                 |

**Diff = empty ✅**

---

## 2. Endpoints

| Method | Path                                         | Status | Request                                           | Response data                                                                                            |
| ------ | -------------------------------------------- | ------ | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| GET    | `/api/app/suppliers/fragrance`               | 200    | `QueryFragranceDTO` (query)                       | `{ items: ResponseFragranceDTO[]; total: number; page: number; take: number; query: QueryFragranceDTO }` |
| GET    | `/api/app/suppliers/fragrance/export`        | 200    | `Omit<QueryFragranceDTO, "page"\|"take">` (query) | Binary CSV (`Blob`/`ArrayBuffer`) — **tidak ada `sendSuccess` wrapper**                                  |
| GET    | `/api/app/suppliers/fragrance/:slug`         | 200    | —                                                 | `ResponseFragranceDTO`                                                                                   |
| POST   | `/api/app/suppliers/fragrance`               | 201    | `RequestFragranceDTO` (json)                      | `ResponseFragranceDTO`                                                                                   |
| PUT    | `/api/app/suppliers/fragrance/:slug`         | 200    | `Partial<RequestFragranceDTO>` (json)             | `ResponseFragranceDTO`                                                                                   |
| DELETE | `/api/app/suppliers/fragrance/:slug`         | 200    | —                                                 | `{ deleted: true }`                                                                                      |
| DELETE | `/api/app/suppliers/fragrance/trash/clean`   | 200    | —                                                 | `{ deleted: number }`                                                                                    |
| POST   | `/api/app/suppliers/fragrance/:slug/restore` | 200    | —                                                 | `{ restored: true }`                                                                                     |

---

## 3. Service

File: `app/src/features/suppliers/fragrance/fragrance.service.ts`

```ts
import { apiFetch } from "@/lib/api";
import type {
    RequestFragranceDTO,
    ResponseFragranceDTO,
    QueryFragranceDTO,
} from "./fragrance.schema";

type PaginatedFragrance = {
    items: ResponseFragranceDTO[];
    total: number;
    page: number;
    take: number;
    query: QueryFragranceDTO;
};

// ─── READ ──────────────────────────────────────────────────────────────────

export const listFragranceSuppliers = async (
    query: QueryFragranceDTO,
): Promise<PaginatedFragrance> => {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([k, v]) => {
        if (v !== undefined && v !== null) params.set(k, String(v));
    });
    const { data } = await apiFetch<{ data: PaginatedFragrance }>(
        `/api/app/suppliers/fragrance?${params}`,
    );
    return data.data;
};

export const getFragranceSupplier = async (
    slug: string,
): Promise<ResponseFragranceDTO> => {
    const { data } = await apiFetch<{ data: ResponseFragranceDTO }>(
        `/api/app/suppliers/fragrance/${slug}`,
    );
    return data.data;
};

// ─── WRITE ─────────────────────────────────────────────────────────────────

export const createFragranceSupplier = async (
    body: RequestFragranceDTO,
): Promise<ResponseFragranceDTO> => {
    const { data } = await apiFetch<{ data: ResponseFragranceDTO }>(
        "/api/app/suppliers/fragrance",
        {
            method: "POST",
            body: JSON.stringify(body),
        },
    );
    return data.data;
};

export const updateFragranceSupplier = async (
    slug: string,
    body: Partial<RequestFragranceDTO>,
): Promise<ResponseFragranceDTO> => {
    const { data } = await apiFetch<{ data: ResponseFragranceDTO }>(
        `/api/app/suppliers/fragrance/${slug}`,
        {
            method: "PUT",
            body: JSON.stringify(body),
        },
    );
    return data.data;
};

// ─── ACTION ────────────────────────────────────────────────────────────────

export const softDeleteFragranceSupplier = async (
    slug: string,
): Promise<{ deleted: boolean }> => {
    const { data } = await apiFetch<{ data: { deleted: boolean } }>(
        `/api/app/suppliers/fragrance/${slug}`,
        {
            method: "DELETE",
        },
    );
    return data.data;
};

export const restoreFragranceSupplier = async (
    slug: string,
): Promise<{ restored: boolean }> => {
    const { data } = await apiFetch<{ data: { restored: boolean } }>(
        `/api/app/suppliers/fragrance/${slug}/restore`,
        { method: "POST" },
    );
    return data.data;
};

export const cleanFragranceTrash = async (): Promise<{ deleted: number }> => {
    const { data } = await apiFetch<{ data: { deleted: number } }>(
        "/api/app/suppliers/fragrance/trash/clean",
        {
            method: "DELETE",
        },
    );
    return data.data;
};

// ─── EXPORT ────────────────────────────────────────────────────────────────────

export const exportFragranceSuppliers = async (
    query: Omit<QueryFragranceDTO, "page" | "take">,
): Promise<Blob> => {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([k, v]) => {
        if (v !== undefined && v !== null) params.set(k, String(v));
    });
    const res = await fetch(`/api/app/suppliers/fragrance/export?${params}`, {
        headers: { Authorization: `Bearer ${getAccessToken()}` },
    });
    if (!res.ok) throw new Error(`Export failed: ${res.status}`);
    return res.blob();
};
```

---

## 4. Hooks

File: `app/src/features/suppliers/fragrance/fragrance.hooks.ts`

```ts
import {
    useQuery,
    useMutation,
    useQueryClient,
    keepPreviousData,
} from "@tanstack/react-query";
import type {
    QueryFragranceDTO,
    RequestFragranceDTO,
} from "./fragrance.schema";
import {
    listFragranceSuppliers,
    getFragranceSupplier,
    createFragranceSupplier,
    updateFragranceSupplier,
    softDeleteFragranceSupplier,
    restoreFragranceSupplier,
    cleanFragranceTrash,
    exportFragranceSuppliers,
} from "./fragrance.service";

// ─── Query keys ──────────────────────────────────────────────────────────────
export const FRAGRANCE_QUERY_KEYS = {
    list: (q: QueryFragranceDTO) =>
        ["suppliers", "fragrance", "list", q] as const,
    detail: (slug: string) =>
        ["suppliers", "fragrance", "detail", slug] as const,
};

// ─── READ — list ─────────────────────────────────────────────────────────────
export const useFragranceList = (query: QueryFragranceDTO) =>
    useQuery({
        queryKey: FRAGRANCE_QUERY_KEYS.list(query),
        queryFn: () => listFragranceSuppliers(query),
        placeholderData: keepPreviousData,
        staleTime: 30_000,
    });

// ─── READ — detail ────────────────────────────────────────────────────────────
export const useFragranceDetail = (slug: string) =>
    useQuery({
        queryKey: FRAGRANCE_QUERY_KEYS.detail(slug),
        queryFn: () => getFragranceSupplier(slug),
        enabled: !!slug,
    });

// ─── WRITE — create ───────────────────────────────────────────────────────────
export const useCreateFragranceSupplier = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (body: RequestFragranceDTO) =>
            createFragranceSupplier(body),
        onSuccess: () => {
            qc.invalidateQueries({
                queryKey: ["suppliers", "fragrance", "list"],
            });
        },
    });
};

// ─── WRITE — update ───────────────────────────────────────────────────────────
export const useUpdateFragranceSupplier = (slug: string) => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (body: Partial<RequestFragranceDTO>) =>
            updateFragranceSupplier(slug, body),
        onSuccess: (data) => {
            qc.invalidateQueries({
                queryKey: ["suppliers", "fragrance", "list"],
            });
            qc.setQueryData(FRAGRANCE_QUERY_KEYS.detail(data.slug), data);
        },
    });
};

// ─── ACTION — soft delete ─────────────────────────────────────────────────────
export const useSoftDeleteFragranceSupplier = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (slug: string) => softDeleteFragranceSupplier(slug),
        onSuccess: (_data, slug) => {
            qc.invalidateQueries({
                queryKey: ["suppliers", "fragrance", "list"],
            });
            qc.removeQueries({ queryKey: FRAGRANCE_QUERY_KEYS.detail(slug) });
        },
    });
};

// ─── ACTION — restore ─────────────────────────────────────────────────────────
export const useRestoreFragranceSupplier = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (slug: string) => restoreFragranceSupplier(slug),
        onSuccess: (data) => {
            qc.invalidateQueries({
                queryKey: ["suppliers", "fragrance", "list"],
            });
            qc.setQueryData(FRAGRANCE_QUERY_KEYS.detail(data.slug), data);
        },
    });
};

// ─── ACTION — clean trash ─────────────────────────────────────────────────────
export const useCleanFragranceTrash = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: () => cleanFragranceTrash(),
        onSuccess: () => {
            qc.invalidateQueries({
                queryKey: ["suppliers", "fragrance", "list"],
            });
        },
    });
};

// ─── EXPORT ───────────────────────────────────────────────────────────────────
export const useExportFragranceSuppliers = () =>
    useMutation({
        mutationFn: (query: Omit<QueryFragranceDTO, "page" | "take">) =>
            exportFragranceSuppliers(query),
        onSuccess: (blob) => {
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = `fragrance-suppliers-export-${Date.now()}.csv`;
            link.click();
            URL.revokeObjectURL(url);
        },
    });
```

### TableState Hook

File: `app/src/features/suppliers/fragrance/fragrance.table-state.ts`

```ts
import { useState } from "react";
import type { QueryFragranceDTO } from "./fragrance.schema";

const DEFAULT_QUERY: QueryFragranceDTO = {
    page: 1,
    take: 25,
    sortBy: "updated_at",
    sortOrder: "desc",
    trash: false,
};

export const useFragranceTableState = () => {
    const [query, setQuery] = useState<QueryFragranceDTO>(DEFAULT_QUERY);

    const setSearch = (search: string) =>
        setQuery((q) => ({ ...q, page: 1, search: search || undefined }));
    const setPage = (page: number) => setQuery((q) => ({ ...q, page }));
    const setTake = (take: number) =>
        setQuery((q) => ({ ...q, page: 1, take }));
    const setSortBy = (sortBy: QueryFragranceDTO["sortBy"]) =>
        setQuery((q) => ({ ...q, sortBy }));
    const setSortOrder = (sortOrder: QueryFragranceDTO["sortOrder"]) =>
        setQuery((q) => ({ ...q, sortOrder }));
    const setTrash = (trash: boolean) =>
        setQuery((q) => ({ ...q, page: 1, trash }));
    const reset = () => setQuery(DEFAULT_QUERY);

    return {
        query,
        setSearch,
        setPage,
        setTake,
        setSortBy,
        setSortOrder,
        setTrash,
        reset,
    };
};
```

---

## 5. CRUD Flows

```mermaid
flowchart TD
    subgraph List
        L1[useFragranceTableState] --> L2[useFragranceList hook]
        L2 --> L3[FragranceTable component]
        L3 -->|trash toggle| L1
    end

    subgraph Create
        C1[FragranceFormModal] -->|submit| C2[useCreateFragranceSupplier]
        C2 -->|onSuccess| C3[invalidate 'fragrance list']
    end

    subgraph Update
        U1[FragranceFormModal edit mode] -->|submit| U2[useUpdateFragranceSupplier]
        U2 -->|onSuccess| U3[invalidate list + setQueryData detail]
    end

    subgraph Delete+Restore
        D1[row action: delete] --> D2[useSoftDeleteFragranceSupplier]
        D2 -->|onSuccess| D3[invalidate list + removeQueries detail]
        R1[trash view: restore] --> R2[useRestoreFragranceSupplier]
        R2 -->|onSuccess| R3[invalidate list + setQueryData detail]
    end
```

---

## 6. Edge Cases

| Case                                         | BE behavior                                  | FE handling                                   |
| -------------------------------------------- | -------------------------------------------- | --------------------------------------------- |
| Code duplikat                                | 400 "Code supplier sudah digunakan"          | Tampil di form field `code`                   |
| Nama duplikat                                | 400 "Nama supplier sudah digunakan"          | Tampil di form field `name`                   |
| Phone duplikat                               | 400 "Nomor telepon supplier sudah digunakan" | Tampil di form field `phone`                  |
| `code` tidak dikirim                         | BE auto-generate `SUP-XXXXX-0001`            | FE tidak perlu kirim `code` untuk normal flow |
| Non-fragrance slug di-hit endpoint fragrance | 404 "Supplier tidak ditemukan"               | Tangani sama seperti 404 biasa                |
| Akses tanpa `supplier:fragrance:*` perm      | 403 "Akses ditolak"                          | Hide menu/page sepenuhnya dari role ini       |
| Soft delete supplier yang sudah di trash     | 400 "Supplier sudah ada di trash"            | Refresh list                                  |
| Restore supplier tidak di trash              | 400 "Supplier tidak ada di trash"            | Refresh trash list                            |
| cleanTrash saat trash kosong                 | 200 `{ deleted: 0 }` (bukan 404)             | Tampil success: "Trash sudah kosong"          |
| search debounce                              | —                                            | Debounce 300ms sebelum update query           |

---

## Cross-references

- **BE scope doc:** [`docs/application/suppliers/fragrance/README.md`](./README.md)
- **Parent FE contract:** [`docs/application/suppliers/frontend-integration.md`](../frontend-integration.md)
- **Global conventions:** [`docs/CONVENTIONS.md`](../../../CONVENTIONS.md)
- **Error handling:** [`docs/ERROR_HANDLING.md`](../../../ERROR_HANDLING.md)
- **Auth:** [`docs/AUTH.md`](../../../AUTH.md)
