# Frontend Integration: Suppliers

**Status:** 🚧 Contract terkunci, FE belum diimplementasi
**Diff vs BE:** `code` field ditambahkan — update FE schema sebelum implementasi
**Base path:** `/api/app/suppliers`
**Perm keys:** `supplier:read`, `supplier:create`, `supplier:update`, `supplier:delete`, `supplier:restore`

> **Catatan:** Ini adalah contract untuk supplier **non-fragrance** (`is_fragrance = false`).
> Untuk fragrance supplier, lihat [`fragrance/frontend-integration.md`](./fragrance/frontend-integration.md).

---

## ⚠️ Catatan penting untuk FE

1. **`slug` sebagai public identifier** — integer `id` tidak pernah di-expose API. Simpan dan pakai `slug` untuk semua operasi CRUD.
2. **`slug` auto-generated BE** dari `name` — FE tidak pernah mengirim `slug` di request body.
3. **`name` change → slug berubah** — setelah PUT dengan `name` baru, slug lama tidak valid. FE harus update slug yang tersimpan dari response baru.
4. **`code` optional di request** — jika tidak dikirim, BE auto-generate format `SUP-XXXXX-0001`. Jika dikirim, must match `[A-Za-z0-9-]`.
5. **Trash mode** — gunakan `?trash=true` untuk list supplier yang sudah di trash. Endpoint detail (`GET /:slug`) tidak bisa akses supplier yang sudah di trash (404).
6. **`currency`** menentukan konversi harga di consuming module — lookup kurs dari `ExchangeRateHistory` endpoint, bukan dari sini.
7. **`cleanTrash`** menghapus SEMUA supplier non-fragrance di trash secara permanen. Konfirmasi user wajib sebelum call.
8. **Fragrance supplier tidak tampil di endpoint ini** — endpoint `/suppliers/` hanya return `is_fragrance = false`. Ini by design.

---

## 1. Schema Mirror (FE)

File: `app/src/features/suppliers/supplier.schema.ts`

```ts
import { z } from "zod";

// Enums — nilai harus identik dengan BE @prisma/client
export const SUPPLIER_SOURCE_VALUES = ["LOCAL", "IMPORT"] as const;
export const SUPPLIER_CURRENCY_VALUES = ["IDR", "USD", "CNY", "EUR"] as const;
export type SupplierSource = (typeof SUPPLIER_SOURCE_VALUES)[number];
export type SupplierCurrency = (typeof SUPPLIER_CURRENCY_VALUES)[number];

// ─── Request ──────────────────────────────────────────────────────────────
export const RequestSupplierSchema = z.object({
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
export type RequestSupplierDTO = z.input<typeof RequestSupplierSchema>;

// ─── Response ─────────────────────────────────────────────────────────────
export const ResponseSupplierSchema = z.object({
    code: z.string(),
    name: z.string(),
    slug: z.string(),
    addresses: z.string().nullable(),
    country: z.string().nullable(),
    phone: z.string().nullable(),
    source: z.enum(SUPPLIER_SOURCE_VALUES),
    currency: z.enum(SUPPLIER_CURRENCY_VALUES),
    updated_by: z.string().nullable(),
    deleted_at: z.date().nullable(), // BE → ISO string; FE coerce ke Date
    created_at: z.date(),
    updated_at: z.date(),
});
export type ResponseSupplierDTO = z.infer<typeof ResponseSupplierSchema>;

// ─── Query ────────────────────────────────────────────────────────────────
export const QuerySupplierSchema = z.object({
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
export type QuerySupplierDTO = z.input<typeof QuerySupplierSchema>;
```

### Diff vs BE

| Field                    | BE                                                | FE                                                | Match              |
| ------------------------ | ------------------------------------------------- | ------------------------------------------------- | ------------------ |
| `code` (request)         | `z.string().min(1).max(15).regex(...).optional()` | `z.string().min(1).max(15).regex(...).optional()` | ✅                 |
| `name`                   | `z.string().min(1).max(100)`                      | `z.string().min(1).max(100)`                      | ✅                 |
| `code` (response)        | `z.string()`                                      | `z.string()`                                      | ✅                 |
| `slug`                   | `z.string()`                                      | `z.string()`                                      | ✅                 |
| `addresses`              | `z.string().nullable().optional()`                | `z.string().nullable().optional()`                | ✅                 |
| `country`                | `z.string().max(100).nullable().optional()`       | `z.string().max(100).nullable().optional()`       | ✅                 |
| `phone`                  | `z.string().max(20).nullable().optional()`        | `z.string().max(20).nullable().optional()`        | ✅                 |
| `source`                 | `z.enum(SupplierSource)`                          | `z.enum(SUPPLIER_SOURCE_VALUES)`                  | ✅ (nilai identik) |
| `currency`               | `z.enum(SupplierCurrency)`                        | `z.enum(SUPPLIER_CURRENCY_VALUES)`                | ✅ (nilai identik) |
| `updated_by`             | `z.string().nullable()`                           | `z.string().nullable()`                           | ✅                 |
| `deleted_at`             | `z.date().nullable()`                             | `z.date().nullable()`                             | ✅                 |
| `created_at`             | `z.date()`                                        | `z.date()`                                        | ✅                 |
| `updated_at`             | `z.date()`                                        | `z.date()`                                        | ✅                 |
| `visibleColumns` (query) | `z.string().optional()`                           | `z.string().optional()`                           | ✅                 |

**Diff = empty ✅**

---

## 2. Endpoints

| Method | Path                               | Status | Request                                          | Response data                                                                                          |
| ------ | ---------------------------------- | ------ | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| GET    | `/api/app/suppliers`               | 200    | `QuerySupplierDTO` (query)                       | `{ items: ResponseSupplierDTO[]; total: number; page: number; take: number; query: QuerySupplierDTO }` |
| GET    | `/api/app/suppliers/export`        | 200    | `Omit<QuerySupplierDTO, "page"\|"take">` (query) | Binary CSV (`Blob`/`ArrayBuffer`) — **tidak ada `sendSuccess` wrapper**                                |
| GET    | `/api/app/suppliers/:slug`         | 200    | —                                                | `ResponseSupplierDTO`                                                                                  |
| POST   | `/api/app/suppliers`               | 201    | `RequestSupplierDTO` (json)                      | `ResponseSupplierDTO`                                                                                  |
| PUT    | `/api/app/suppliers/:slug`         | 200    | `Partial<RequestSupplierDTO>` (json)             | `ResponseSupplierDTO`                                                                                  |
| DELETE | `/api/app/suppliers/:slug`         | 200    | —                                                | `{ deleted: true }`                                                                                    |
| DELETE | `/api/app/suppliers/trash/clean`   | 200    | —                                                | `{ deleted: number }`                                                                                  |
| POST   | `/api/app/suppliers/:slug/restore` | 200    | —                                                | `{ restored: true }`                                                                                   |

---

## 3. Service

File: `app/src/features/suppliers/supplier.service.ts`

```ts
import { apiFetch } from "@/lib/api";
import type {
    RequestSupplierDTO,
    ResponseSupplierDTO,
    QuerySupplierDTO,
} from "./supplier.schema";

type PaginatedSupplier = {
    items: ResponseSupplierDTO[];
    total: number;
    page: number;
    take: number;
    query: QuerySupplierDTO;
};

// ─── READ ──────────────────────────────────────────────────────────────────

export const listSuppliers = async (
    query: QuerySupplierDTO,
): Promise<PaginatedSupplier> => {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([k, v]) => {
        if (v !== undefined && v !== null) params.set(k, String(v));
    });
    const { data } = await apiFetch<{ data: PaginatedSupplier }>(
        `/api/app/suppliers?${params}`,
    );
    return data.data;
};

export const getSupplier = async (
    slug: string,
): Promise<ResponseSupplierDTO> => {
    const { data } = await apiFetch<{ data: ResponseSupplierDTO }>(
        `/api/app/suppliers/${slug}`,
    );
    return data.data;
};

// ─── WRITE ─────────────────────────────────────────────────────────────────

export const createSupplier = async (
    body: RequestSupplierDTO,
): Promise<ResponseSupplierDTO> => {
    const { data } = await apiFetch<{ data: ResponseSupplierDTO }>(
        "/api/app/suppliers",
        {
            method: "POST",
            body: JSON.stringify(body),
        },
    );
    return data.data;
};

export const updateSupplier = async (
    slug: string,
    body: Partial<RequestSupplierDTO>,
): Promise<ResponseSupplierDTO> => {
    const { data } = await apiFetch<{ data: ResponseSupplierDTO }>(
        `/api/app/suppliers/${slug}`,
        {
            method: "PUT",
            body: JSON.stringify(body),
        },
    );
    return data.data;
};

// ─── ACTION ────────────────────────────────────────────────────────────────

export const softDeleteSupplier = async (
    slug: string,
): Promise<{ deleted: boolean }> => {
    const { data } = await apiFetch<{ data: { deleted: boolean } }>(
        `/api/app/suppliers/${slug}`,
        {
            method: "DELETE",
        },
    );
    return data.data;
};

export const restoreSupplier = async (
    slug: string,
): Promise<{ restored: boolean }> => {
    const { data } = await apiFetch<{ data: { restored: boolean } }>(
        `/api/app/suppliers/${slug}/restore`,
        { method: "POST" },
    );
    return data.data;
};

export const cleanSupplierTrash = async (): Promise<{ deleted: number }> => {
    const { data } = await apiFetch<{ data: { deleted: number } }>(
        "/api/app/suppliers/trash/clean",
        {
            method: "DELETE",
        },
    );
    return data.data;
};

// ─── EXPORT ────────────────────────────────────────────────────────────────────

export const exportSuppliers = async (
    query: Omit<QuerySupplierDTO, "page" | "take">,
): Promise<Blob> => {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([k, v]) => {
        if (v !== undefined && v !== null) params.set(k, String(v));
    });
    const res = await fetch(`/api/app/suppliers/export?${params}`, {
        headers: { Authorization: `Bearer ${getAccessToken()}` },
    });
    if (!res.ok) throw new Error(`Export failed: ${res.status}`);
    return res.blob();
};
```

---

## 4. Hooks

File: `app/src/features/suppliers/supplier.hooks.ts`

```ts
import {
    useQuery,
    useMutation,
    useQueryClient,
    keepPreviousData,
} from "@tanstack/react-query";
import type { QuerySupplierDTO, RequestSupplierDTO } from "./supplier.schema";
import {
    listSuppliers,
    getSupplier,
    createSupplier,
    updateSupplier,
    softDeleteSupplier,
    restoreSupplier,
    cleanSupplierTrash,
    exportSuppliers,
} from "./supplier.service";

// ─── Query keys ──────────────────────────────────────────────────────────────
export const SUPPLIER_QUERY_KEYS = {
    list: (q: QuerySupplierDTO) => ["suppliers", "list", q] as const,
    detail: (slug: string) => ["suppliers", "detail", slug] as const,
};

// ─── READ — list (paginated) ─────────────────────────────────────────────────
export const useSupplierList = (query: QuerySupplierDTO) =>
    useQuery({
        queryKey: SUPPLIER_QUERY_KEYS.list(query),
        queryFn: () => listSuppliers(query),
        placeholderData: keepPreviousData,
        staleTime: 30_000,
    });

// ─── READ — detail ────────────────────────────────────────────────────────────
export const useSupplierDetail = (slug: string) =>
    useQuery({
        queryKey: SUPPLIER_QUERY_KEYS.detail(slug),
        queryFn: () => getSupplier(slug),
        enabled: !!slug,
    });

// ─── WRITE — create ───────────────────────────────────────────────────────────
export const useCreateSupplier = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (body: RequestSupplierDTO) => createSupplier(body),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ["suppliers", "list"] });
        },
    });
};

// ─── WRITE — update ───────────────────────────────────────────────────────────
export const useUpdateSupplier = (slug: string) => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (body: Partial<RequestSupplierDTO>) =>
            updateSupplier(slug, body),
        onSuccess: (data) => {
            qc.invalidateQueries({ queryKey: ["suppliers", "list"] });
            // slug tidak berubah (immutable), tapi tetap pakai slug dari response
            qc.setQueryData(SUPPLIER_QUERY_KEYS.detail(data.slug), data);
        },
    });
};

// ─── ACTION — soft delete ─────────────────────────────────────────────────────
export const useSoftDeleteSupplier = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (slug: string) => softDeleteSupplier(slug),
        onSuccess: (_data, slug) => {
            qc.invalidateQueries({ queryKey: ["suppliers", "list"] });
            qc.removeQueries({ queryKey: SUPPLIER_QUERY_KEYS.detail(slug) });
        },
    });
};

// ─── ACTION — restore ─────────────────────────────────────────────────────────
export const useRestoreSupplier = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (slug: string) => restoreSupplier(slug),
        onSuccess: (data) => {
            qc.invalidateQueries({ queryKey: ["suppliers", "list"] });
            qc.setQueryData(SUPPLIER_QUERY_KEYS.detail(data.slug ?? ""), data);
        },
    });
};

// ─── ACTION — clean trash ─────────────────────────────────────────────────────
export const useCleanSupplierTrash = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: () => cleanSupplierTrash(),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ["suppliers", "list"] });
        },
    });
};

// ─── EXPORT ───────────────────────────────────────────────────────────────────
export const useExportSuppliers = () =>
    useMutation({
        mutationFn: (query: Omit<QuerySupplierDTO, "page" | "take">) =>
            exportSuppliers(query),
        onSuccess: (blob) => {
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = `suppliers-export-${Date.now()}.csv`;
            link.click();
            URL.revokeObjectURL(url);
        },
    });
```

### TableState Hook

File: `app/src/features/suppliers/supplier.table-state.ts`

```ts
import { useState } from "react";
import type { QuerySupplierDTO } from "./supplier.schema";

const DEFAULT_QUERY: QuerySupplierDTO = {
    page: 1,
    take: 25,
    sortBy: "updated_at",
    sortOrder: "desc",
    trash: false,
};

export const useSupplierTableState = () => {
    const [query, setQuery] = useState<QuerySupplierDTO>(DEFAULT_QUERY);

    const setSearch = (search: string) =>
        setQuery((q) => ({ ...q, page: 1, search: search || undefined }));
    const setPage = (page: number) => setQuery((q) => ({ ...q, page }));
    const setTake = (take: number) =>
        setQuery((q) => ({ ...q, page: 1, take }));
    const setSortBy = (sortBy: QuerySupplierDTO["sortBy"]) =>
        setQuery((q) => ({ ...q, sortBy }));
    const setSortOrder = (sortOrder: QuerySupplierDTO["sortOrder"]) =>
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
        L1[useSupplierTableState] --> L2[useSupplierList hook]
        L2 --> L3[SupplierTable component]
        L3 -->|trash toggle| L1
    end

    subgraph Create
        C1[SupplierFormModal] -->|submit| C2[useCreateSupplier]
        C2 -->|onSuccess| C3[invalidate 'suppliers list']
    end

    subgraph Update
        U1[SupplierFormModal edit mode] -->|submit| U2[useUpdateSupplier]
        U2 -->|onSuccess| U3[invalidate list + setQueryData detail]
    end

    subgraph Delete+Restore
        D1[row action: delete] --> D2[useSoftDeleteSupplier]
        D2 -->|onSuccess| D3[invalidate list + removeQueries detail]
        R1[trash view: restore] --> R2[useRestoreSupplier]
        R2 -->|onSuccess| R3[invalidate list + setQueryData detail]
    end
```

---

## 6. Edge Cases

| Case                                     | BE behavior                                  | FE handling                                   |
| ---------------------------------------- | -------------------------------------------- | --------------------------------------------- |
| Code duplikat saat create                | 400 "Code supplier sudah digunakan"          | Tampil di form field `code`                   |
| Nama duplikat saat create                | 400 "Nama supplier sudah digunakan"          | Tampil di form field `name`                   |
| Phone duplikat                           | 400 "Nomor telepon supplier sudah digunakan" | Tampil di form field `phone`                  |
| `code` tidak dikirim                     | BE auto-generate `SUP-XXXXX-0001`            | FE tidak perlu kirim `code` untuk normal flow |
| Fragrance slug di-hit endpoint ini       | 404 "Supplier tidak ditemukan"               | Tangani sama seperti 404 biasa                |
| Soft delete supplier yang sudah di trash | 400 "Supplier sudah ada di trash"            | Refresh list                                  |
| Restore supplier tidak di trash          | 400 "Supplier tidak ada di trash"            | Refresh trash list                            |
| cleanTrash saat trash kosong             | 200 `{ deleted: 0 }` (bukan 404)             | Tampil success: "Trash sudah kosong"          |
| search debounce                          | —                                            | Debounce 300ms sebelum update query           |

---

## Cross-references

- **BE scope doc:** [`docs/application/suppliers/README.md`](./README.md)
- **Fragrance FE contract:** [`docs/application/suppliers/fragrance/frontend-integration.md`](./fragrance/frontend-integration.md)
- **Global conventions:** [`docs/CONVENTIONS.md`](../../CONVENTIONS.md)
- **Error handling:** [`docs/ERROR_HANDLING.md`](../../ERROR_HANDLING.md)
- **Auth:** [`docs/AUTH.md`](../../AUTH.md)
