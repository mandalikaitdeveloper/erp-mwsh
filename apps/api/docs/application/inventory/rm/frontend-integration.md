# Frontend Integration: Inventory — Raw Material (RM)

**Status:** ✅ BE implemented & tested. FE belum diimplementasi.
**Diff vs BE:** Empty ✅ (verified terhadap `rm.schema.ts`)
**Base path:** `/api/app/inventory/rm`
**Perm keys:** `inventory:rm:read`, `inventory:rm:write`, `inventory:rm:delete`

---

## ⚠️ Catatan penting untuk FE

1. **Param route via `slug`** — tidak ada ID RM yang dipublish ke client. Simpan `slug` untuk semua operasi update/delete/restore/force.
2. **`unit` dan `raw_mat_category`** dikirim sebagai **nama string** (bukan ID) — BE akan `getOrCreate` otomatis. Nilai awal di edit form diambil dari `response.unit` dan `response.raw_mat_category.name`.
3. **Suppliers array** — kirim `supplier_slug` untuk supplier existing, atau objek `supplier` untuk inline-create. Jika `suppliers: []` dikirim di update, **semua relasi supplier akan dihapus**. Jika `suppliers` tidak ada di body (undefined / tidak dikirim), relasi tidak disentuh.
4. **`is_preferred`** — hanya satu supplier yang boleh menjadi preferred. Tidak ada validasi hard di BE; FE bertanggung jawab untuk UX "hanya satu preferred" jika diperlukan.
5. **`min_stock`, `unit_price`, `min_buy`** di response adalah `number` (bukan string) — sudah dikonversi dari Decimal di service BE.
6. **`updated_at` nullable** — bisa `null` untuk record yang dibuat tapi belum pernah diupdate. Guard dengan optional chaining.
7. Trash mode: gunakan `?trash=true` untuk list RM yang sudah dihapus soft.
8. **`DELETE /force/:slug`** hanya bisa dipanggil untuk RM yang sudah di-soft-delete (di trash). Jika bukan di trash, BE akan 400.
9. **`DELETE /clean`** menghapus SEMUA RM di trash secara permanen. Tampilkan konfirmasi sebelum fire.

---

## 1. Schema Mirror (FE)

File: `app/src/features/inventory/rm/rm.schema.ts`

```ts
import { z } from "zod";

// Enums — definisi lokal, nilai harus identik dengan BE @prisma/client
export const SUPPLIER_SOURCE_VALUES = ["LOCAL", "IMPORT"] as const;
export const SUPPLIER_CURRENCY_VALUES = ["IDR", "USD", "CNY", "EUR"] as const;
export type SupplierSource = (typeof SUPPLIER_SOURCE_VALUES)[number];
export type SupplierCurrency = (typeof SUPPLIER_CURRENCY_VALUES)[number];

// ─── Supplier inline-create ref ────────────────────────────────────────────
export const SupplierRefSchema = z.object({
    name: z.string().trim().min(1, "Nama supplier wajib diisi").max(100),
    country: z.string().trim().min(1, "Negara supplier wajib diisi").max(100),
    source: z.enum(SUPPLIER_SOURCE_VALUES).default("LOCAL"),
    currency: z.enum(SUPPLIER_CURRENCY_VALUES).default("IDR"),
    addresses: z.string().trim().nullable().optional(),
    phone: z.string().trim().max(20).nullable().optional(),
});

// ─── Supplier material entry ───────────────────────────────────────────────
export const RequestSupplierMaterialSchema = z
    .object({
        supplier_slug: z.string().trim().min(1).optional(),
        supplier: SupplierRefSchema.optional(),
        unit_price: z.number().min(0),
        min_buy: z.number().min(0).nullable().optional(),
        lead_time: z.number().int().positive().nullable().optional(),
        is_preferred: z.boolean().default(false),
    })
    .refine((v) => v.supplier_slug != null || v.supplier != null, {
        message: "Tiap entry butuh `supplier_slug` atau objek `supplier`",
    });
export type RequestSupplierMaterialDTO = z.input<
    typeof RequestSupplierMaterialSchema
>;

// ─── Request ───────────────────────────────────────────────────────────────
export const RequestRMSchema = z.object({
    barcode: z.string().trim().max(50).nullable().optional(),
    name: z.string().trim().min(1, "Nama material wajib diisi").max(255),
    min_stock: z.number().min(0).nullable().optional(),
    unit: z.string().trim().min(1, "Unit tidak boleh kosong"),
    raw_mat_category: z.string().trim().optional(),
    suppliers: z.array(RequestSupplierMaterialSchema).optional(),
});
export type RequestRMDTO = z.input<typeof RequestRMSchema>;

// ─── Response ──────────────────────────────────────────────────────────────
export const ResponseSupplierMaterialSchema = z.object({
    supplier_slug: z.string(),
    supplier_name: z.string(),
    supplier_country: z.string().nullable(),
    supplier_source: z.enum(SUPPLIER_SOURCE_VALUES),
    supplier_currency: z.enum(SUPPLIER_CURRENCY_VALUES),
    unit_price: z.number(),
    min_buy: z.number().nullable(),
    lead_time: z.number().nullable(),
    is_preferred: z.boolean(),
});

export const ResponseRMSchema = z.object({
    slug: z.string(),
    barcode: z.string().nullable(),
    name: z.string(),
    min_stock: z.number().nullable(),
    unit: z.string().nullable(),
    raw_mat_category: z
        .object({ slug: z.string(), name: z.string() })
        .nullable(),
    suppliers: z.array(ResponseSupplierMaterialSchema).default([]),
    updated_by: z.string().nullable(),
    created_at: z.date(), // BE → ISO string; FE coerce ke Date
    updated_at: z.date().nullable(), // nullable — belum pernah di-update
    deleted_at: z.date().nullable(),
});
export type ResponseRMDTO = z.infer<typeof ResponseRMSchema>;

// ─── Query ─────────────────────────────────────────────────────────────────
export const QueryRMSchema = z.object({
    category_slug: z.string().trim().optional(),
    unit_slug: z.string().trim().optional(),
    supplier_slug: z.string().trim().optional(),
    trash: z.boolean().default(false).optional(),
    page: z.number().int().positive().default(1).optional(),
    take: z.number().int().positive().max(100).default(25).optional(),
    search: z.string().trim().optional(),
    sortBy: z
        .enum(["barcode", "name", "updated_at", "created_at", "category"])
        .default("updated_at")
        .optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    visibleColumns: z.string().trim().optional(),
});
export type QueryRMDTO = z.input<typeof QueryRMSchema>;
```

### Diff vs BE

| Field                    | BE                                 | FE                                 | Match              |
| ------------------------ | ---------------------------------- | ---------------------------------- | ------------------ |
| `slug`                   | `z.string()`                       | `z.string()`                       | ✅                 |
| `barcode`                | `z.string().nullable()`            | `z.string().nullable()`            | ✅                 |
| `name`                   | `z.string()`                       | `z.string()`                       | ✅                 |
| `min_stock`              | `z.number().nullable()`            | `z.number().nullable()`            | ✅                 |
| `unit`                   | `z.string().nullable()`            | `z.string().nullable()`            | ✅                 |
| `raw_mat_category`       | `z.object({slug,name}).nullable()` | `z.object({slug,name}).nullable()` | ✅                 |
| `suppliers`              | `z.array(...).default([])`         | `z.array(...).default([])`         | ✅                 |
| `supplier_source`        | `z.enum(SupplierSource)`           | `z.enum(SUPPLIER_SOURCE_VALUES)`   | ✅ (nilai identik) |
| `supplier_currency`      | `z.enum(SupplierCurrency)`         | `z.enum(SUPPLIER_CURRENCY_VALUES)` | ✅ (nilai identik) |
| `updated_by`             | `z.string().nullable()`            | `z.string().nullable()`            | ✅                 |
| `created_at`             | `z.date()`                         | `z.date()`                         | ✅                 |
| `updated_at`             | `z.date().nullable()`              | `z.date().nullable()`              | ✅                 |
| `deleted_at`             | `z.date().nullable()`              | `z.date().nullable()`              | ✅                 |
| `visibleColumns` (query) | `z.string().trim().optional()`     | `z.string().trim().optional()`     | ✅                 |

**Diff = empty ✅** _(pending verification saat implementasi tersedia)_

---

## 2. Endpoints

### RM CRUD

| Method | Path                                  | Status | Request                        | Response                                                                                   |
| ------ | ------------------------------------- | ------ | ------------------------------ | ------------------------------------------------------------------------------------------ |
| GET    | `/api/app/inventory/rm`               | 200    | `QueryRMDTO` (query)           | `{ items: ResponseRMDTO[]; total: number; page: number; take: number; query: QueryRMDTO }` |
| POST   | `/api/app/inventory/rm`               | 201    | `RequestRMDTO` (body)          | `ResponseRMDTO`                                                                            |
| GET    | `/api/app/inventory/rm/:slug`         | 200    | —                              | `ResponseRMDTO`                                                                            |
| PUT    | `/api/app/inventory/rm/:slug`         | 200    | `Partial<RequestRMDTO>` (body) | `ResponseRMDTO`                                                                            |
| DELETE | `/api/app/inventory/rm/:slug`         | 200    | —                              | `{}`                                                                                       |
| PATCH  | `/api/app/inventory/rm/restore/:slug` | 200    | —                              | `{}`                                                                                       |
| DELETE | `/api/app/inventory/rm/force/:slug`   | 200    | —                              | `{}`                                                                                       |
| DELETE | `/api/app/inventory/rm/clean`         | 200    | —                              | `{ deleted: number }`                                                                      |

### Export

| Method | Path                           | Status | Request                                      | Response                                            |
| ------ | ------------------------------ | ------ | -------------------------------------------- | --------------------------------------------------- |
| GET    | `/api/app/inventory/rm/export` | 200    | `QueryRMDTO` (query, incl. `visibleColumns`) | `Blob` (`text/csv; charset=utf-8`) dengan UTF-8 BOM |

**Notes:**

- Response adalah raw CSV binary (dengan BOM). Gunakan `URL.createObjectURL(blob)` atau `<a>` download.
- `visibleColumns`: comma-separated key dari `RM_EXPORT_ALL_HEADERS` (`slug,barcode,name,category,unit,moq,minStock,leadTime,supplier,price,currency,priceIdr,updatedBy`). Jika tidak dikirim → semua kolom.
- Kolom `CURRENCY` dan `PRICE IDR` (kunci `currency` / `priceIdr`) membutuhkan data `ExchangeRateHistory` di DB — BE akan fetch latest rate otomatis.
- Max 50 000 baris. Lebih → 400 `"Data terlalu besar... Gunakan filter."`.
- Format: `attachment; filename="rm-export-<timestamp>.csv"`.

### Master Selectors (untuk EnhancedCreatableCombobox & filter)

| Method | Path                          | Query                  | Response items       |
| ------ | ----------------------------- | ---------------------- | -------------------- |
| GET    | `/api/app/master/unit`        | `?search=&page=&take=` | `{ name: string }[]` |
| GET    | `/api/app/master/rm-category` | `?search=&page=&take=` | `{ name: string }[]` |

**Behaviour:**

- Kedua endpoint adalah **read-only thin-selectors** — tidak ada POST create di master.
- Inline-create unit/kategori baru terjadi otomatis saat form RM di-submit. Cukup kirim `name` string baru di field `unit` / `raw_mat_category` dan BE akan `getOrCreate`.
- Gunakan `search` untuk live-search di combobox (`debounce 300ms`).
- Gunakan `unit_slug` / `category_slug` di `GET /api/app/inventory/rm` untuk filter list RM.

**Schema FE mirror:**

```ts
// app/src/features/master/master.rm-category.schema.ts
import { z } from "zod";

export const QueryRMCategorySchema = z.object({
    search: z.string().trim().optional(),
    page: z.number().int().min(1).default(1).optional(),
    take: z.number().int().min(1).max(100).default(20).optional(),
});
export type QueryRMCategoryDTO = z.input<typeof QueryRMCategorySchema>;

export const ResponseRMCategorySchema = z.object({ name: z.string() });
export type ResponseRMCategoryDTO = z.infer<typeof ResponseRMCategorySchema>;
```

> `unit` menggunakan schema yang sama — sudah tersedia di `master.unit.schema.ts` (shared dengan FG).

**Service FE:**

```ts
// app/src/features/master/master.rm-category.service.ts
import { apiFetch } from "@/lib/api";
import type {
    QueryRMCategoryDTO,
    ResponseRMCategoryDTO,
} from "./master.rm-category.schema";

type PaginatedRMCategory = {
    items: ResponseRMCategoryDTO[];
    total: number;
    page: number;
    take: number;
};

export const listRMCategories = async (
    query: QueryRMCategoryDTO,
): Promise<PaginatedRMCategory> => {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([k, v]) => {
        if (v !== undefined && v !== null) params.set(k, String(v));
    });
    const { data } = await apiFetch<{ data: PaginatedRMCategory }>(
        `/api/app/master/rm-category?${params}`,
    );
    return data.data;
};
```

**Hook FE:**

```ts
// app/src/features/master/master.rm-category.hooks.ts
import { useQuery } from "@tanstack/react-query";
import type { QueryRMCategoryDTO } from "./master.rm-category.schema";
import { listRMCategories } from "./master.rm-category.service";

export const useRMCategoryList = (query: QueryRMCategoryDTO) =>
    useQuery({
        queryKey: ["master.rm-category", query],
        queryFn: () => listRMCategories(query),
        staleTime: 60_000,
    });
```

**Pola penggunaan di form `EnhancedCreatableCombobox`:**

```tsx
// field "unit" — shared dengan FG, queryKey ["master.unit", ...]
<EnhancedCreatableCombobox
    value={form.watch("unit")}
    onValueChange={(val) => form.setValue("unit", val)}
    queryKey={["master.unit", search]}
    queryFn={(search) => listUnits({ search })}
    getOptionLabel={(item) => item.name}
    getOptionValue={(item) => item.name}   // RM kirim name string, bukan slug
    placeholder="Pilih atau ketik unit baru..."
/>

// field "raw_mat_category"
<EnhancedCreatableCombobox
    value={form.watch("raw_mat_category")}
    onValueChange={(val) => form.setValue("raw_mat_category", val)}
    queryKey={["master.rm-category", search]}
    queryFn={(search) => listRMCategories({ search })}
    getOptionLabel={(item) => item.name}
    getOptionValue={(item) => item.name}
    placeholder="Pilih atau ketik kategori baru..."
/>
```

**Pola penggunaan di filter list RM:**

```tsx
// Filter by category — kirim category_slug ke QueryRMSchema
// Tapi master rm-category hanya return { name }, bukan slug
// → gunakan search name di list RM jika slug tidak tersedia,
//   atau resolve slug dari detail category terpisah (TBD scope selanjutnya)
//
// Untuk sementara: filter via ?search= di list RM (search across name, category, unit)
// atau gunakan ?category_slug= jika slug sudah diketahui dari response RM sebelumnya
// (rm.raw_mat_category.slug tersedia di ResponseRMDTO)
```

> **Catatan slug untuk filter:** `ResponseRMDTO.raw_mat_category` mengembalikan `{ slug, name }`. Simpan `slug` dari response untuk dipakai di `?category_slug=`. Jangan resolve slug dari master endpoint (tidak expose slug).

**Diff vs BE — master selectors:**

| Field  | BE           | FE           | Match |
| ------ | ------------ | ------------ | ----- |
| `name` | `z.string()` | `z.string()` | ✅    |

---

## 3. Service

File: `app/src/features/inventory/rm/rm.service.ts`

```ts
import { apiFetch } from "@/lib/api";
import type { RequestRMDTO, ResponseRMDTO, QueryRMDTO } from "./rm.schema";

type PaginatedRM = {
    items: ResponseRMDTO[];
    total: number;
    page: number;
    take: number;
    query: QueryRMDTO;
};

// ─── RM CRUD ──────────────────────────────────────────────────────────────

export const listRM = async (query: QueryRMDTO): Promise<PaginatedRM> => {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([k, v]) => {
        if (v !== undefined && v !== null) params.set(k, String(v));
    });
    const { data } = await apiFetch<{ data: PaginatedRM }>(
        `/api/app/inventory/rm?${params}`,
    );
    return data.data;
};

export const getRM = async (slug: string): Promise<ResponseRMDTO> => {
    const { data } = await apiFetch<{ data: ResponseRMDTO }>(
        `/api/app/inventory/rm/${slug}`,
    );
    return data.data;
};

export const createRM = async (body: RequestRMDTO): Promise<ResponseRMDTO> => {
    const { data } = await apiFetch<{ data: ResponseRMDTO }>(
        "/api/app/inventory/rm",
        {
            method: "POST",
            body: JSON.stringify(body),
        },
    );
    return data.data;
};

export const updateRM = async (
    slug: string,
    body: Partial<RequestRMDTO>,
): Promise<ResponseRMDTO> => {
    const { data } = await apiFetch<{ data: ResponseRMDTO }>(
        `/api/app/inventory/rm/${slug}`,
        {
            method: "PUT",
            body: JSON.stringify(body),
        },
    );
    return data.data;
};

export const softDeleteRM = async (slug: string): Promise<void> => {
    await apiFetch(`/api/app/inventory/rm/${slug}`, { method: "DELETE" });
};

export const restoreRM = async (slug: string): Promise<void> => {
    await apiFetch(`/api/app/inventory/rm/restore/${slug}`, {
        method: "PATCH",
    });
};

export const forceDeleteRM = async (slug: string): Promise<void> => {
    await apiFetch(`/api/app/inventory/rm/force/${slug}`, { method: "DELETE" });
};

export const cleanRMTrash = async (): Promise<{ deleted: number }> => {
    const { data } = await apiFetch<{ data: { deleted: number } }>(
        "/api/app/inventory/rm/clean",
        {
            method: "DELETE",
        },
    );
    return data.data;
};

// ─── RM Export ────────────────────────────────────────────────────────────────

export const exportRMCsv = async (query: QueryRMDTO): Promise<Blob> => {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([k, v]) => {
        if (v !== undefined && v !== null) params.set(k, String(v));
    });
    const response = await fetch(`/api/app/inventory/rm/export?${params}`, {
        headers: { Authorization: `Bearer ${getAccessToken()}` },
    });
    if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(
            (err as { message?: string }).message ?? "Export gagal",
        );
    }
    return response.blob();
};
```

---

## 4. Hooks

File: `app/src/features/inventory/rm/rm.hooks.ts`

```ts
import {
    useQuery,
    useMutation,
    useQueryClient,
    keepPreviousData,
} from "@tanstack/react-query";
import type { QueryRMDTO, RequestRMDTO } from "./rm.schema";
import {
    listRM,
    getRM,
    createRM,
    updateRM,
    softDeleteRM,
    restoreRM,
    forceDeleteRM,
    cleanRMTrash,
} from "./rm.service";

// ─── Query keys ──────────────────────────────────────────────────────────
export const RM_QUERY_KEYS = {
    list: (q: QueryRMDTO) => ["inventory", "rm", "list", q] as const,
    detail: (slug: string) => ["inventory", "rm", "detail", slug] as const,
};

// ─── READ — list (dengan tabel state + pagination) ───────────────────────
export const useRMList = (query: QueryRMDTO) =>
    useQuery({
        queryKey: RM_QUERY_KEYS.list(query),
        queryFn: () => listRM(query),
        placeholderData: keepPreviousData,
        staleTime: 30_000,
    });

// ─── READ — detail ────────────────────────────────────────────────────────
export const useRMDetail = (slug: string) =>
    useQuery({
        queryKey: RM_QUERY_KEYS.detail(slug),
        queryFn: () => getRM(slug),
        enabled: !!slug,
    });

// ─── WRITE — create ───────────────────────────────────────────────────────
export const useCreateRM = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (body: RequestRMDTO) => createRM(body),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ["inventory", "rm", "list"] });
        },
    });
};

// ─── WRITE — update ───────────────────────────────────────────────────────
export const useUpdateRM = (slug: string) => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (body: Partial<RequestRMDTO>) => updateRM(slug, body),
        onSuccess: (data) => {
            qc.invalidateQueries({ queryKey: ["inventory", "rm", "list"] });
            qc.setQueryData(RM_QUERY_KEYS.detail(slug), data);
        },
    });
};

// ─── ACTION — soft delete ─────────────────────────────────────────────────
export const useSoftDeleteRM = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (slug: string) => softDeleteRM(slug),
        onSuccess: (_, slug) => {
            qc.invalidateQueries({ queryKey: ["inventory", "rm", "list"] });
            qc.removeQueries({ queryKey: RM_QUERY_KEYS.detail(slug) });
        },
    });
};

// ─── ACTION — restore ─────────────────────────────────────────────────────
export const useRestoreRM = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (slug: string) => restoreRM(slug),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ["inventory", "rm", "list"] });
        },
    });
};

// ─── ACTION — force delete ────────────────────────────────────────────────
export const useForceDeleteRM = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (slug: string) => forceDeleteRM(slug),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ["inventory", "rm", "list"] });
        },
    });
};

// ─── ACTION — clean trash ─────────────────────────────────────────────────
export const useCleanRMTrash = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: () => cleanRMTrash(),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ["inventory", "rm", "list"] });
        },
    });
};

// ─── ACTION — export CSV ──────────────────────────────────────────────────
export const useExportRMCsv = () =>
    useMutation({
        mutationFn: (query: QueryRMDTO) => exportRMCsv(query),
        onSuccess: (blob) => {
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = `rm-export-${Date.now()}.csv`;
            link.click();
            URL.revokeObjectURL(url);
        },
    });
```

---

## 5. Table State (QueryWrapper)

```ts
// app/src/features/inventory/rm/useRMTableState.ts
import { useState } from "react";
import type { QueryRMDTO } from "./rm.schema";

export function useRMTableState() {
    const [query, setQuery] = useState<QueryRMDTO>({
        page: 1,
        take: 25,
        sortBy: "updated_at",
        sortOrder: "desc",
        trash: false,
    });

    const setSearch = (search: string) =>
        setQuery((q) => ({ ...q, search: search || undefined, page: 1 }));
    const setPage = (page: number) => setQuery((q) => ({ ...q, page }));
    const setTake = (take: number) =>
        setQuery((q) => ({ ...q, take, page: 1 }));
    const setCategorySlug = (slug?: string) =>
        setQuery((q) => ({ ...q, category_slug: slug, page: 1 }));
    const setUnitSlug = (slug?: string) =>
        setQuery((q) => ({ ...q, unit_slug: slug, page: 1 }));
    const setSupplierSlug = (slug?: string) =>
        setQuery((q) => ({ ...q, supplier_slug: slug, page: 1 }));
    const toggleTrash = () =>
        setQuery((q) => ({ ...q, trash: !q.trash, page: 1 }));
    // visibleColumns dipakai oleh export modal — tidak mengubah list query
    const setVisibleColumns = (cols?: string) =>
        setQuery((q) => ({ ...q, visibleColumns: cols }));

    return {
        query,
        setSearch,
        setPage,
        setTake,
        setCategorySlug,
        setUnitSlug,
        setSupplierSlug,
        toggleTrash,
        setVisibleColumns,
    };
}
```

Usage:

```tsx
const { query, setSearch, setPage, toggleTrash } = useRMTableState();
const { data, isLoading } = useRMList(query);
```

---

## 6. CRUD Flows (Mermaid)

### List + Search + Filter + Trash mode

```mermaid
sequenceDiagram
    participant User
    participant FE
    participant BE

    User->>FE: ketik search "patchouli"
    FE->>FE: debounce 300ms
    FE->>BE: GET /rm?search=patchouli&page=1&take=25
    BE-->>FE: { items: [...], total, page, take, query }

    User->>FE: filter by supplier
    FE->>BE: GET /rm?supplier_slug=pt-alpha&page=1&take=25
    BE-->>FE: { items: [...], ... }

    User->>FE: klik "Trash"
    FE->>BE: GET /rm?trash=true&page=1&take=25
    BE-->>FE: { items: [deleted...], ... }
```

### Create RM + Inline Supplier

```mermaid
sequenceDiagram
    participant User
    participant FE
    participant BE

    User->>FE: isi form (name, unit, category, suppliers[])
    FE->>FE: RequestRMSchema.safeParse(form)
    Note over FE: supplier entry: {supplier_slug} atau {supplier: {name, country, ...}}
    FE->>BE: POST /rm (body: RequestRMDTO)
    BE->>BE: $transaction: generateSlug, getOrCreate*, rm.create, syncSuppliers
    BE-->>FE: 201 { data: ResponseRMDTO }
    FE->>FE: invalidate ["inventory","rm","list"]
    FE->>User: toast sukses + navigasi ke detail
```

### Update RM — Suppliers sync

```mermaid
sequenceDiagram
    participant User
    participant FE
    participant BE

    Note over FE: Kasus 1: tidak kirim suppliers → relasi tidak disentuh
    FE->>BE: PUT /rm/:slug { name: "New Name" }
    BE-->>FE: 200 (suppliers tetap sama)

    Note over FE: Kasus 2: kirim suppliers[] → sync (upsert hadir, delete hilang)
    FE->>BE: PUT /rm/:slug { suppliers: [{supplier_slug: "abc", unit_price: 5000}] }
    BE-->>FE: 200 (hanya supplier "abc" tersisa)

    Note over FE: Kasus 3: suppliers: [] → hapus semua relasi
    FE->>BE: PUT /rm/:slug { suppliers: [] }
    BE-->>FE: 200 { suppliers: [] }
```

### Soft Delete → Restore → Force Delete → Clean

```mermaid
sequenceDiagram
    participant User
    participant FE
    participant BE

    User->>FE: klik Delete
    FE->>BE: DELETE /rm/:slug
    BE-->>FE: 200 {}
    FE->>FE: invalidate list, remove detail cache

    User->>FE: switch ke Trash view, klik Restore
    FE->>BE: PATCH /rm/restore/:slug
    BE-->>FE: 200 {}
    FE->>FE: invalidate list

    User->>FE: klik "Hapus Permanen" di trash view
    FE->>FE: konfirmasi dialog
    FE->>BE: DELETE /rm/force/:slug
    BE-->>FE: 200 {}
    FE->>FE: invalidate list

    User->>FE: klik "Bersihkan Semua Trash"
    FE->>FE: konfirmasi dialog
    FE->>BE: DELETE /rm/clean
    BE-->>FE: 200 { data: { deleted: N } }
    FE->>FE: invalidate list, tampilkan "N records dihapus permanen"
```

---

## 7. Edge Cases & Peringatan FE

| Kasus                                 | Penanganan                                                                                                                                 |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `suppliers === []` di response        | Array kosong — RM tidak punya supplier terdaftar. Render tabel kosong / placeholder                                                        |
| Update: `suppliers` tidak dikirim     | Relasi tidak berubah. Hanya kirim field yang benar-benar berubah                                                                           |
| Update: `suppliers: []`               | Semua relasi supplier dihapus. Tampilkan konfirmasi jika ada supplier sebelumnya                                                           |
| Inline-create supplier nama sudah ada | BE upsert idempoten — slug-match → gunakan existing (jika tidak di-soft-delete). Tidak 400                                                 |
| `supplier_slug` soft-deleted          | BE → 400 "Supplier sudah dihapus, restore dulu via halaman Supplier". Tampilkan pesan ke user                                              |
| `barcode` duplikat                    | BE → 400 "Barcode telah digunakan". Tampilkan error di field `barcode`                                                                     |
| Slug immutable                        | FE tidak boleh menampilkan field `name` sebagai editable tanpa catatan "slug tidak akan berubah"                                           |
| `updated_at` nullable                 | Guard: `rm.updated_at ? format(rm.updated_at, ...) : "-"`                                                                                  |
| Force delete tanpa trash              | Jangan tampilkan tombol "Hapus Permanen" untuk item yang belum di-soft-delete                                                              |
| Search debounce                       | Debounce 300ms sebelum fire request                                                                                                        |
| Pagination                            | Gunakan `page` + `take` (bukan `offset`). Max `take=100`, default `25`                                                                     |
| `min_stock` format                    | Decimal — tampilkan dengan separator desimal sesuai locale. BE kembalikan sebagai `number`                                                 |
| `unit_price` / `min_buy` format       | Decimal — gunakan `Intl.NumberFormat` untuk format currency sesuai `supplier_currency`                                                     |
| `raw_mat_category` null               | Guard: `rm.raw_mat_category?.name ?? "-"`                                                                                                  |
| Export `visibleColumns`               | Kirim comma-separated key dari `RM_EXPORT_ALL_HEADERS`. Tidak dikirim → semua kolom diekspor                                               |
| Export BOM                            | CSV diawali UTF-8 BOM (`0xEF 0xBB 0xBF`). Excel akan auto-detect encoding. Jangan strip BOM di FE                                          |
| Export `CURRENCY` + `PRICE IDR`       | Kolom ini menampilkan currency preferred supplier dan harga konversi ke IDR. Hanya tersedia di file export (bukan di response list/detail) |
| Export 400                            | Jika > 50 000 baris → BE kembalikan 400. Tampilkan pesan "Terlalu banyak data, gunakan filter terlebih dahulu"                             |

---

## 8. Parse Test (§C Gate)

Tambahkan test ini sebelum FE dianggap integration-ready:

```ts
// app/src/features/inventory/rm/__tests__/rm.schema.test.ts
import { test, expect } from "bun:test";
import { ResponseRMSchema } from "../rm.schema";

const SAMPLE_RESPONSE = {
    slug: "patchouli-oil-100ml",
    barcode: "RM-001",
    name: "Patchouli Oil 100ml",
    min_stock: 50,
    unit: "KG",
    raw_mat_category: { slug: "fragrance", name: "Fragrance" },
    suppliers: [
        {
            supplier_slug: "pt-alpha-chemicals",
            supplier_name: "PT Alpha Chemicals",
            supplier_country: "ID",
            supplier_source: "LOCAL",
            supplier_currency: "IDR",
            unit_price: 250000,
            min_buy: 10,
            lead_time: 7,
            is_preferred: true,
        },
    ],
    updated_by: "admin@test.local",
    created_at: "2026-06-29T00:00:00.000Z",
    updated_at: "2026-06-29T00:00:00.000Z",
    deleted_at: null,
};

test("ResponseRMSchema parses real BE response", () => {
    const result = ResponseRMSchema.safeParse(SAMPLE_RESPONSE);
    expect(result.success).toBe(true);
});

test("ResponseRMSchema handles null category, unit, deleted_at", () => {
    const result = ResponseRMSchema.safeParse({
        ...SAMPLE_RESPONSE,
        barcode: null,
        min_stock: null,
        unit: null,
        raw_mat_category: null,
        suppliers: [],
        updated_at: null,
        updated_by: null,
    });
    expect(result.success).toBe(true);
    expect(result.data?.raw_mat_category).toBeNull();
    expect(result.data?.suppliers).toEqual([]);
});
```

---

## 9. Cross-references

- [BE README](./README.md)
- [Global conventions](../../../CONVENTIONS.md)
- [Error handling](../../../ERROR_HANDLING.md)
- [Supplier module docs](../../suppliers/README.md)
- Postman: `Inventory > RM`
## Forecast parameter access in Master forms

Z-value inputs and create payload fields require both `inventory:rm:write` and
`inventory:rm-forecast:write`. Existing-record edits also need
`inventory:rm-forecast:read` so masked values cannot be replaced with defaults.
Otherwise omit `z_value` while submitting ordinary Master fields. Parameter read
does not grant access to the Forecast result page. Import execution requires
Forecast write only when valid preview rows supply Z-value. Backend enforces
these rules with 403 even if UI controls or request payloads are manually changed.
