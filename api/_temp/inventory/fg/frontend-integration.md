# Inventory / FG — Frontend Integration (Scope Level)

**Kontrak BE→FE** untuk scope FG: schema mirror, endpoint, service (fungsi terekspor), queryOptions factory, hook 5-split, flow Mermaid, edge cases. **Komponen React/JSX** → `frontend-dev-flow`. **Testing FE** → `frontend-testing`.

**Backend scope path**: `api/src/modules/application/inventory/fg/` ✅ (BE selesai)
**Frontend feature path**: `app/src/features/inventory/` — route entry `app/src/app/(application)/inventory/fg/`
**Endpoint base**: `/api/app/inventory/fg`
**Status FE**: 🚧 TBD (semua file FE belum dibuat)

**Dependencies:**
- **Sub-modul sheet (sync ke Google Sheet)**: [`./sheet/frontend-integration.md`](./sheet/frontend-integration.md) — ✅ FE ready (link button + drawer + row action).
- BE scope doc: [`./README.md`](./README.md) (Zod source, endpoint, error catalog).
- Konvensi global: [`../../../CONVENTIONS.md`](../../../CONVENTIONS.md) (casing, pagination, envelope) · [`../../../ERROR_HANDLING.md`](../../../ERROR_HANDLING.md).
- Auth global: [`../../../AUTH.md`](../../../AUTH.md) (PASETO Bearer + 401-refresh, TANPA CSRF).

> Konvensi FE spesifik scope (queryKey `["inventory.fg", …]`, enum re-derive dari `@/shared/types`) ditulis langsung di dokumen ini (§5–§6). Inventory adalah grouping routing → **tidak ada** FE doc level-modul.

Master data Finished Goods: CRUD + status lifecycle + trash (soft-delete/restore/clean) + list filter/sort/paginate + export CSV.

---

## 1. Schema BE (verbatim)

**Source**: `api/src/modules/application/inventory/fg/fg.schema.ts` (rancangan). Block lengkap + tabel field ada di [`./README.md`](./README.md) §3 — di sini diringkas untuk mirror. **Diff FE vs BE harus = 0.**

### 1.1 `RequestFGSchema`

```ts
import { z } from "zod";
import { GENDER, FGStatus } from "../../../../generated/prisma/enums.js";

export const RequestFGSchema = z.object({
    code: z
        .string()
        .max(100, "Kode produk tidak boleh lebih dari 100 karakter")
        .regex(/^\S+$/, "Gunakan '_' (underscore) untuk spasi"),
    name: z.string().min(5, "Nama produk minimal memiliki 5 karakter").max(100, "Nama produk tidak boleh melebihi 100 karakter"),
    size: z.coerce.number({ error: "Ukuran tidak boleh kosong" }).min(1, "Ukuran minimal 1"),
    gender: z.enum(GENDER).default("UNISEX").optional(),
    status: z.enum(FGStatus).default("PENDING").optional(),
    z_value: z.coerce.number().default(1.65),
    lead_time: z.coerce.number().int().min(1).default(14),
    type: z.string().nullable().optional(),
    distribution_percentage: z.coerce.number().min(0).default(0).optional(),
    safety_percentage: z.coerce.number().min(0).default(0).optional(),
    description: z.string().nullable().optional(),
});
```

### 1.2 `ResponseFGSchema` (transformasi service penting!)

```ts
export const ResponseFGSchema = RequestFGSchema.extend({
    id: z.number(),
    gender: z.enum(GENDER).default("UNISEX"),
    size: z.string(), // ⚠️ request=number, response=STRING "60 ML"
    type: z.string().nullable().optional(), // response = nama type
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
});
```

| Field response | Sumber | Transformasi BE |
| :--- | :--- | :--- |
| `z_value`, `distribution_percentage`, `safety_percentage` | Decimal | `Number(...)` |
| `size` | `FinishGood.size.size` (Int) | `"60 ML"` (string!) — FE form input pakai `number`, tampilan pakai string |
| `type` | `FinishGood.type.name` | `string \| null` |

> **Detail (GET /:id)** sekarang = `ResponseFGSchema` (ramping). `recipes`/`stock` belum ada (lihat README §3.3).

### 1.3 `QueryFGSchema`

```ts
export const QueryFGSchema = z.object({
    type_id: z.coerce.number().int().positive().optional(),
    size_id: z.coerce.number().int().positive().optional(),
    gender: z.enum(GENDER).optional(),
    status: z.enum(FGStatus).optional(),
    trash: z.coerce.boolean().default(false).optional(),
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(100).default(25).optional(),
    search: z.string().optional(),
    sortBy: z.enum(["code", "name", "gender", "type", "size", "updated_at", "created_at"]).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    visibleColumns: z.string().optional(),
});
```

### 1.4 Bulk schema

```ts
export const BulkStatusFGSchema = z.object({
    ids: z.array(z.number().int().positive()).min(1, "Minimal 1 produk harus dipilih"),
    status: z.enum(FGStatus),
});
export const BulkIdsFGSchema = z.object({
    ids: z.array(z.number().int().positive()).min(1, "Minimal 1 produk harus dipilih"),
});
```

### 1.5 Enum referensi (Prisma)

```prisma
enum GENDER { WOMEN MEN UNISEX }
enum FGStatus { PENDING ACTIVE FAVOURITE }
```

FE import via `@/shared/types` — **JANGAN duplikasi literal**.

---

## 2. FE Schema Mirror

**File**: `app/src/features/inventory/fg/fg.schema.ts` 🚧 TBD

```ts
import { z } from "zod";
import { GENDER, FGStatus } from "@/shared/types";

export const RequestFGSchema = z.object({
    code: z
        .string()
        .max(100, "Kode produk tidak boleh lebih dari 100 karakter")
        .regex(/^\S+$/, "Gunakan '_' (underscore) untuk spasi"),
    name: z.string().min(5, "Nama produk minimal memiliki 5 karakter").max(100, "Nama produk tidak boleh melebihi 100 karakter"),
    size: z.coerce.number({ error: "Ukuran tidak boleh kosong" }).min(1, "Ukuran minimal 1"),
    gender: z.enum(GENDER).default("UNISEX").optional(),
    status: z.enum(FGStatus).default("PENDING").optional(),
    z_value: z.coerce.number().default(1.65),
    lead_time: z.coerce.number().int().min(1).default(14),
    type: z.string().nullable().optional(),
    distribution_percentage: z.coerce.number().min(0).default(0).optional(),
    safety_percentage: z.coerce.number().min(0).default(0).optional(),
    description: z.string().nullable().optional(),
});
export type RequestFGDTO = z.input<typeof RequestFGSchema>;   // Request = z.input

export const ResponseFGSchema = RequestFGSchema.extend({
    id: z.number(),
    gender: z.enum(GENDER).default("UNISEX"),
    size: z.string(),                       // STRING di response (BE format "60 ML")
    type: z.string().nullable().optional(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
});
export type ResponseFGDTO = z.infer<typeof ResponseFGSchema>;  // Response = z.infer

export const QueryFGSchema = z.object({
    type_id: z.coerce.number().int().positive().optional(),
    size_id: z.coerce.number().int().positive().optional(),
    gender: z.enum(GENDER).optional(),
    status: z.enum(FGStatus).optional(),
    trash: z.coerce.boolean().default(false).optional(),
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(100).default(25).optional(),
    search: z.string().optional(),
    sortBy: z.enum(["code", "name", "gender", "type", "size", "updated_at", "created_at"]).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    visibleColumns: z.string().optional(),
});
export type QueryFGDTO = z.infer<typeof QueryFGSchema>;

export const BulkStatusFGSchema = z.object({
    ids: z.array(z.number().int().positive()).min(1, "Minimal 1 produk harus dipilih"),
    status: z.enum(FGStatus),
});
export type BulkStatusFGDTO = z.infer<typeof BulkStatusFGSchema>;
export const BulkIdsFGSchema = z.object({
    ids: z.array(z.number().int().positive()).min(1, "Minimal 1 produk harus dipilih"),
});
export type BulkIdsFGDTO = z.infer<typeof BulkIdsFGSchema>;
```

**Diff vs BE**: harus *empty* — perhatikan **`size` response = string** (bukan number); `@/shared/types` harus mengekspor `GENDER` & `FGStatus` (tambahkan saat FE dibuat). Deviation = bug, fix di kode.

---

## 3. Routing — Endpoint Table

Semua protected (**Bearer, PASETO stateless**). Path prefix `/api/app/inventory/fg`.

> **Status code SOP**: 201 create, 200 read/status/delete.

| # | Method | Path | Body / Query | Body type | Response (status) | Error |
| :- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | GET | `/` | `QueryFGDTO` | — | `{ data: ResponseFGDTO[], len }` (200) | 400 |
| 2 | POST | `/` | `RequestFGDTO` | JSON | `ResponseFGDTO` (**201**) | 400 |
| 3 | GET | `/export` | `QueryFGDTO` | — | `text/csv` blob (200) | 400 |
| 4 | PUT | `/bulk-status` | `BulkStatusFGDTO` | JSON | `{ affected }` (200) | 400/404 |
| 5 | DELETE | `/bulk` | `BulkIdsFGDTO` | JSON | `{ affected }` (200) | 400/404 |
| 6 | PATCH | `/status/:id?status=` | — | — | `{}` (200) | 400/404 |
| 7 | PATCH | `/restore/:id` | — | — | `{}` (200) | 404 |
| 8 | DELETE | `/force/:id` | — | — | `{}` (200) | 400 (belum di trash) / 404 |
| 9 | DELETE | `/bulk/force` | `BulkIdsFGDTO` | JSON | `{ deleted }` (200) | 400 / 404 |
| 10 | DELETE | `/clean` | — | — | `{ deleted }` (200) | 400 |
| 11 | PUT | `/:id` | `Partial<RequestFGDTO>` | JSON | `ResponseFGDTO` (200) | 400/404 |
| 12 | GET | `/:id` | — | — | `ResponseFGDTO` (200) | 404 |
| 13 | DELETE | `/:id` | — | — | `{}` (200) | 404 |

**Header**: `Authorization: Bearer <accessToken>` (auto `@/lib/api`); `Content-Type: application/json` (berbody). **TANPA CSRF.**

Envelope: `{ query, status:"success", data }` · Error: `{ status:"error", message }`.

---

## 4. Service — FULL CODE (fungsi terekspor)

**File**: `app/src/features/inventory/fg/fg.service.ts` 🚧 TBD

```ts
import { apiFetch } from "@/lib/api"; // Bearer + 401-refresh + unwrap envelope
import type { FGStatus } from "@/shared/types";
import type {
    RequestFGDTO,
    ResponseFGDTO,
    QueryFGDTO,
    BulkStatusFGDTO,
    BulkIdsFGDTO,
} from "./fg.schema";

const BASE = "/inventory/fg"; // apiFetch menambah prefix "/api/app"

export const list = (params: QueryFGDTO): Promise<{ data: ResponseFGDTO[]; len: number }> =>
    apiFetch(BASE, { searchParams: params });

export const detail = (id: number): Promise<ResponseFGDTO> =>
    apiFetch(`${BASE}/${id}`);

export const create = (body: RequestFGDTO): Promise<ResponseFGDTO> =>
    apiFetch(BASE, { method: "POST", json: body });

export const update = (id: number, body: Partial<RequestFGDTO>): Promise<ResponseFGDTO> =>
    apiFetch(`${BASE}/${id}`, { method: "PUT", json: body });

export const changeStatus = (id: number, status: FGStatus): Promise<void> =>
    apiFetch(`${BASE}/status/${id}`, { method: "PATCH", searchParams: { status } });

export const bulkStatus = (body: BulkStatusFGDTO): Promise<{ affected: number }> =>
    apiFetch(`${BASE}/bulk-status`, { method: "PUT", json: body });

export const softDelete = (id: number): Promise<void> =>
    apiFetch(`${BASE}/${id}`, { method: "DELETE" });

export const bulkDelete = (body: BulkIdsFGDTO): Promise<{ affected: number }> =>
    apiFetch(`${BASE}/bulk`, { method: "DELETE", json: body });

export const forceDelete = (id: number): Promise<void> =>
    apiFetch(`${BASE}/force/${id}`, { method: "DELETE" });

export const bulkForceDelete = (body: BulkIdsFGDTO): Promise<{ deleted: number }> =>
    apiFetch(`${BASE}/bulk/force`, { method: "DELETE", json: body });

export const restore = (id: number): Promise<void> =>
    apiFetch(`${BASE}/restore/${id}`, { method: "PATCH" });

export const clean = (): Promise<{ deleted: number }> =>
    apiFetch(`${BASE}/clean`, { method: "DELETE" });

// Export CSV: JANGAN lewat apiFetch (ia parse JSON). Pakai raw fetch + blob.
export const exportCsv = async (params: QueryFGDTO): Promise<Blob> => {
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

**Aturan**: fungsi terekspor (bukan class); `import * as fgService from "./fg.service"`. Return type DTO eksplisit. `apiFetch` unwrap envelope → one-liner tanpa `try/catch`. Download CSV pakai raw `fetch`+blob (helper auth real ikut pola `@/lib/api`).

---

## 5. queryOptions Factory + Route Loader

**File**: `app/src/features/inventory/fg/fg.queries.ts` 🚧 TBD

```ts
import { queryOptions } from "@tanstack/react-query";
import * as fgService from "./fg.service";
import type { QueryFGDTO } from "./fg.schema";

export const inventoryFgQueries = {
    list: (params: QueryFGDTO) =>
        queryOptions({
            queryKey: ["inventory.fg", params],
            queryFn: () => fgService.list(params),
        }),
    detail: (id: number) =>
        queryOptions({
            queryKey: ["inventory.fg", id],
            queryFn: () => fgService.detail(id),
        }),
};
```

**Route loader** (`app/src/app/(application)/inventory/fg/index.tsx`):

```ts
import { createFileRoute } from "@tanstack/react-router";
import { inventoryFgQueries } from "@/features/inventory/fg/fg.queries";
import { QueryFGSchema } from "@/features/inventory/fg/fg.schema";

export const Route = createFileRoute("/(application)/inventory/fg/")({
    validateSearch: (search) => QueryFGSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(inventoryFgQueries.list(deps.search)),
    component: InventoryFGPage,
});
```

---

## 6. Hooks — 5 Hook Split FULL CODE

**File**: `app/src/features/inventory/fg/use.fg.ts` 🚧 TBD. queryKey/queryFn HANYA dari factory §5.

```ts
import { useState, useEffect, useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { inventoryFgQueries } from "./fg.queries";
import * as fgService from "./fg.service";
import type {
    RequestFGDTO,
    ResponseFGDTO,
    QueryFGDTO,
    BulkStatusFGDTO,
    BulkIdsFGDTO,
} from "./fg.schema";
import type { FGStatus } from "@/shared/types";

const ROUTE = "/(application)/inventory/fg/";

// 6.1 READ — list + detail (enabled flag)
export function useInventoryFG(params?: QueryFGDTO, id?: number) {
    const list = useQuery({ ...inventoryFgQueries.list(params as QueryFGDTO), enabled: !!params && !id });
    const detail = useQuery({ ...inventoryFgQueries.detail(Number(id)), enabled: !!id && !params });
    return {
        fgs: list.data, fg: detail.data,
        isLoading: list.isLoading || detail.isLoading,
        isError: list.isError || detail.isError,
        isFetching: list.isFetching || detail.isFetching,
    };
}

// 6.2 WRITE — create + update. Form error 400 → handleApiFormError(error, form.setError) DI KOMPONEN.
export function useFormInventoryFG() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: ["inventory.fg"], type: "all" });

    const create = useMutation<ResponseFGDTO, ApiClientError, RequestFGDTO>({
        mutationKey: ["inventory.fg", "create"],
        mutationFn: (body) => fgService.create(body),
        onSuccess: () => { setNotif({ title: "Tambah FG", message: "Produk berhasil ditambahkan" }); invalidate(); },
    });
    const update = useMutation<ResponseFGDTO, ApiClientError, { id: number; body: Partial<RequestFGDTO> }>({
        mutationKey: ["inventory.fg", "update"],
        mutationFn: ({ id, body }) => fgService.update(id, body),
        onSuccess: () => { setNotif({ title: "Ubah FG", message: "Produk berhasil diperbarui" }); invalidate(); },
    });
    return { create, update };
}

// 6.3 ACTION — status, bulk status, delete/restore/clean
export function useActionInventoryFG() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: ["inventory.fg"], type: "all" });

    const changeStatus = useMutation<void, ApiClientError, { id: number; status: FGStatus }>({
        mutationFn: ({ id, status }) => fgService.changeStatus(id, status),
        onSuccess: () => { setNotif({ title: "Ubah Status", message: "Status diperbarui" }); invalidate(); },
    });
    const bulkStatus = useMutation<{ affected: number }, ApiClientError, BulkStatusFGDTO>({
        mutationFn: (body) => fgService.bulkStatus(body),
        onSuccess: () => { setNotif({ title: "Bulk Status", message: "Status massal diperbarui" }); invalidate(); },
    });
    const softDelete = useMutation<void, ApiClientError, number>({
        mutationFn: (id) => fgService.softDelete(id),
        onSuccess: () => { setNotif({ title: "Hapus FG", message: "Produk dipindah ke trash" }); invalidate(); },
    });
    const bulkDelete = useMutation<{ affected: number }, ApiClientError, BulkIdsFGDTO>({
        mutationFn: (body) => fgService.bulkDelete(body),
        onSuccess: () => { setNotif({ title: "Hapus FG", message: "Produk massal ke trash" }); invalidate(); },
    });
    const forceDelete = useMutation<void, ApiClientError, number>({
        mutationFn: (id) => fgService.forceDelete(id),
        onSuccess: () => { setNotif({ title: "Hapus Permanen", message: "Produk dihapus permanen" }); invalidate(); },
    });
    const bulkForceDelete = useMutation<{ deleted: number }, ApiClientError, BulkIdsFGDTO>({
        mutationFn: (body) => fgService.bulkForceDelete(body),
        onSuccess: () => { setNotif({ title: "Hapus Permanen", message: "Produk massal dihapus permanen" }); invalidate(); },
    });
    const restore = useMutation<void, ApiClientError, number>({
        mutationFn: (id) => fgService.restore(id),
        onSuccess: () => { setNotif({ title: "Restore FG", message: "Produk dipulihkan" }); invalidate(); },
    });
    const clean = useMutation<{ deleted: number }, ApiClientError, void>({
        mutationFn: () => fgService.clean(),
        onSuccess: () => { setNotif({ title: "Bersihkan Trash", message: "Trash dihapus permanen" }); invalidate(); },
    });
    return { changeStatus, bulkStatus, softDelete, bulkDelete, forceDelete, bulkForceDelete, restore, clean };
}

// 6.4 TableState — URL state via TanStack Router + debounce. Trash = ?trash=true (BUKAN status=DELETE).
export function useInventoryFGTableState() {
    const navigate = useNavigate({ from: ROUTE });
    const search = useSearch({ from: ROUTE }) as QueryFGDTO;
    const patch = useCallback(
        (next: Partial<QueryFGDTO>) => navigate({ search: (prev) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    useEffect(() => { patch({ search: debouncedSearch || undefined, page: 1 }); }, [debouncedSearch]);

    const sortBy = search.sortBy ?? "updated_at";
    const sortOrder = search.sortOrder ?? "desc";
    const onSort = useCallback((key: string) => {
        patch({ sortBy: key as QueryFGDTO["sortBy"], sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc", page: 1 });
    }, [sortBy, sortOrder, patch]);

    const isTrashMode = search.trash === true;
    const toggleTrashMode = () => patch({ trash: isTrashMode ? undefined : true, page: 1 });
    const resetFilters = () => { setSearchInput(""); patch({ search: undefined, status: undefined, gender: undefined, type_id: undefined, size_id: undefined, sortBy: undefined, sortOrder: undefined, page: 1 }); };

    const queryParams = useMemo<QueryFGDTO>(() => ({
        take: search.take ?? 25, page: search.page ?? 1,
        search: search.search ?? undefined, sortBy, sortOrder,
        status: search.status, gender: search.gender,
        type_id: search.type_id, size_id: search.size_id, trash: search.trash,
    }), [search, sortBy, sortOrder]);

    return { search: searchInput, setSearch: setSearchInput, sortBy, sortOrder, onSort, isTrashMode, toggleTrashMode, resetFilters, queryParams, setPage: (p: number) => patch({ page: p }), setPageSize: (t: number) => patch({ take: t, page: 1 }) };
}

// 6.5 Query-wrapper — bundling list + tableState untuk page consumer
export function useInventoryFGQuery(params: QueryFGDTO) {
    const q = useInventoryFG(params);
    return { data: q.fgs?.data ?? [], meta: q.fgs, ...q };
}
```

---

## 7. End-to-End Flow per Operasi (Mermaid)

> Bearer auto via `apiFetch`. 401 → refresh sekali → retry. Tanpa CSRF.

### 7.1 Create

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant UI as Form
    participant H as useFormInventoryFG
    participant S as fgService
    participant BE as Backend
    participant Q as QueryClient

    U->>UI: Submit (code, name, size, ...)
    UI->>H: create.mutateAsync(body)
    H->>S: fgService.create(body)
    S->>BE: POST /api/app/inventory/fg (Bearer)
    BE-->>S: 201 + ResponseFGDTO
    H->>Q: invalidateQueries(["inventory.fg"])
    H-->>UI: onSuccess → notif "Tambah FG"
```

### 7.2 Soft-delete / Restore / Clean (trash)

```mermaid
sequenceDiagram
    autonumber
    participant UI as Table
    participant H as useActionInventoryFG
    participant S as fgService
    participant BE as Backend

    UI->>H: softDelete.mutate(id)
    H->>S: softDelete(id)
    S->>BE: DELETE /:id → deleted_at=now()
    H-->>UI: invalidate → baris pindah ke trash (?trash=true)

    UI->>H: restore.mutate(id)
    H->>S: restore(id)
    S->>BE: PATCH /restore/:id → deleted_at=null
    H-->>UI: invalidate → kembali ke list aktif

    UI->>H: clean.mutate()
    H->>S: clean()
    S->>BE: DELETE /clean → hapus permanen
    H-->>UI: invalidate → trash kosong
```

### 7.3 Export CSV

```mermaid
sequenceDiagram
    actor U as User
    participant UI as UI
    participant S as fgService
    participant BE as Backend

    U->>UI: Klik Export
    UI->>S: exportCsv(queryParams)
    S->>BE: GET /export (blob, Bearer)
    BE-->>S: text/csv attachment
    S-->>UI: Blob → URL.createObjectURL → download
```

---

## 8. Edge Cases & Per-Scope Quirks

- **`size`: number vs string.** Request input = number (ML); response = string `"60 ML"`. Form pakai input number; tabel/detail render string apa adanya.
- **Trash mode = `?trash=true`** (BUKAN `?status=DELETE`). BE default `deleted_at: null`; `trash=true` → `deleted_at != null`. `status` filter independen (lifecycle).
- **Soft-delete ≠ status.** `changeStatus` hanya `PENDING/ACTIVE/FAVOURITE`. Hapus = `softDelete`/`bulkDelete`; pulihkan = `restore`; hapus permanen = `clean`.
- **Debounce search**: 500ms (`useDebounce`), URL sync via `navigate({ search })` (type-safe `validateSearch`).
- **Decimal**: `z_value`/`distribution_percentage`/`safety_percentage` datang sebagai `number` (BE sudah `Number()`). `percentage` nullable di DB tapi default 0.
- **`visibleColumns`** (export): CSV string id kolom (`code,name,type,...`) — sinkron dengan `EXPORT_COLUMNS` di service (header roundtrip-ready, lihat `backend-export-csv`).
- **`type` inline-create**: kirim nama (string), BE `getOrCreateSlug`. Tidak ada endpoint type CRUD di scope ini.
- **Detail ramping**: `recipes`/`stock` belum ada — UI detail jangan render section itu sampai modul RM/inventory siap.
- **Optimistic UI**: tidak; andalkan invalidate + notif.

---

## 9. Integration-ready gate (§C) — status per endpoint

Endpoint **belum boleh dipakai FE** sampai: (1) terdokumentasi (✅ doc ini), (2) diff FE↔BE = 0, (3) lolos `ResponseFGSchema.safeParse()` di contract test, (4) ada di Postman.

| Endpoint | Doc | BE impl | Diff FE↔BE | Contract test | Postman | Ready? |
| :--- | :-: | :-: | :-: | :-: | :-: | :-: |
| GET `/` | ✅ | ✅ | 🚧 (FE TBD) | ✅ | ✅ | 🚧 FE |
| POST `/` | ✅ | ✅ | 🚧 | ✅ | ✅ | 🚧 FE |
| GET `/:id` | ✅ | ✅ | 🚧 | ✅ | ✅ | 🚧 FE |
| PUT `/:id` | ✅ | ✅ | 🚧 | ✅ | ✅ | 🚧 FE |
| PATCH `/status/:id` | ✅ | ✅ | 🚧 | ✅ | ✅ | 🚧 FE |
| PUT `/bulk-status` | ✅ | ✅ | 🚧 | ✅ | ✅ | 🚧 FE |
| DELETE `/:id` · `/bulk` | ✅ | ✅ | 🚧 | ✅ | ✅ | 🚧 FE |
| PATCH `/restore/:id` | ✅ | ✅ | 🚧 | ✅ | ✅ | 🚧 FE |
| DELETE `/force/:id` · `/bulk/force` | ✅ | ✅ | 🚧 | ✅ | ✅ | 🚧 FE |
| DELETE `/clean` | ✅ | ✅ | 🚧 | ✅ | ✅ | 🚧 FE |
| GET `/export` | ✅ | ✅ | 🚧 | ✅ | ✅ | 🚧 FE |

> **BE selesai (BE-0…BE-5):** semua endpoint terimplement di `main`, lolos `tsc` + FG suite 32/32, contract test `ResponseFGSchema.safeParse()` hijau, Postman body real. **Diff FE↔BE & Ready menunggu Fase FE** — endpoint baru fully integration-ready setelah FE mirror schema dibuat & diff vs BE = 0 (`frontend-dev-flow`/`frontend-schema-dto`).

---

## 10. Cross-link

- **Sub-modul sheet (sync ke Google Sheet)**: [`./sheet/frontend-integration.md`](./sheet/frontend-integration.md) — ✅ FE ready (link button + drawer + row action).
- BE scope doc: [`./README.md`](./README.md)
- Module index: [`../README.md`](../README.md) (inventory = grouping routing)
- **Service/queries/hooks SOP**: skill `frontend-service` · `frontend-query-hooks`
- **Komponen (List/Form/Dialog/Columns)**: skill `frontend-dev-flow` · `frontend-ui-design`
- **Testing FE**: skill `frontend-testing`
- Postman folder: `Inventory → FG` di `api/docs/postman/erp-mandalika.postman_collection.json`.
