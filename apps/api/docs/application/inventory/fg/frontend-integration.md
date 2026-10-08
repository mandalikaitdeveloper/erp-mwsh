# Frontend Integration: Inventory — Finish Goods

**Status:** Implemented; category/size filter verification recorded in the approved plan and UIT.
**Contract:** Canonical `@erp/shared`; BE and FE consume the same schemas.
**Base path:** `/api/app/inventory/fg`
**Perm keys:** `inventory:fg:read`, `inventory:fg:write`, `inventory:fg:delete`, `inventory:fg-forecast:read`, `inventory:fg-forecast:write`

---

## ⚠️ Catatan penting untuk FE

1. **`forecast_param`** dalam response bisa `null` jika user tidak punya `inventory:fg-forecast:read`. Selalu guard sebelum akses.
2. **Param route via `slug`** — tidak ada ID FG yang dipublish ke client. Simpan `slug` untuk operasi update/delete/status.
3. **`size`, `category`, `unit`** di form menggunakan `EnhancedCreatableCombobox`. Data source-nya dari master endpoints — lihat §6.
4. **`category` dan `unit`** dikirim sebagai **nama string** (bukan ID) — BE akan getOrCreate otomatis.
5. **`size`** dikirim sebagai **number integer** (bukan string). FE mengubah input string menjadi number sebelum validasi strict; tanpa `z.coerce`.
6. Trash mode: gunakan `?trash=true` untuk list FG yang sudah dihapus.

---

## 1. Canonical shared contract

Source: `packages/shared/src/inventory/fg/fg.schema.ts`.
Frontend `apps/web/src/features/inventory/fg/fg.schema.ts` re-exports the canonical
wire schemas and adds only form/UI helpers. Do not create a schema mirror or
local enum copy. Import enums from `@erp/shared`.

```ts
import {
  RequestFGSchema, QueryFGSchema, ResponseFGSchema,
  type RequestFGDTO, type QueryFGDTO, type ResponseFGDTO,
} from "@erp/shared/inventory/fg/fg.schema";
```

Query source excerpt (boundary helpers and enums are defined/imported in the
canonical source; this is documentation, not another schema implementation):

```ts
export const QueryFGSchema = z.object({
  category_slug: z.string({ message: "Kategori tidak valid" }).trim()
    .min(1, "Kategori tidak valid").max(100, "Kategori maksimal 100 karakter").optional(),
  size: zQueryNumber.pipe(z.number()
    .int("Ukuran wajib bilangan bulat").positive("Ukuran harus lebih besar dari 0")).optional(),
  category_id: zQueryNumber.pipe(z.number().int().positive()).optional(),
  size_id: zQueryNumber.pipe(z.number().int().positive()).optional(),
  unit_id: zQueryNumber.pipe(z.number().int().positive()).optional(),
  gender: z.enum(GENDER).optional(),
  status: z.enum(FG_STATUS).optional(),
  is_others: queryBool.optional(),
  trash: queryBool.default(false).optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(25).optional(),
  search: z.string().optional(),
  sortBy: z.enum(["code", "name", "created_at", "updated_at"]).default("updated_at").optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
  visibleColumns: z.string().optional(),
});
export type QueryFGDTO = z.infer<typeof QueryFGSchema>;
```

Read the canonical request/response and master schemas for complete fields and
wire-date parsing. API tests parse actual serialized output with ResponseFGSchema.

---

## 2. Endpoints

| Method | Path                                  | Status | Request                        | Response                                                                |
| ------ | ------------------------------------- | ------ | ------------------------------ | ----------------------------------------------------------------------- |
| GET    | `/api/app/inventory/fg`               | 200    | `QueryFGDTO` (query)           | `{ items: ResponseFGDTO[]; total: number; page: number; take: number }` |
| POST   | `/api/app/inventory/fg`               | 201    | `RequestFGDTO` (body)          | `ResponseFGDTO`                                                         |
| GET    | `/api/app/inventory/fg/:slug`         | 200    | —                              | `ResponseFGDTO`                                                         |
| PATCH  | `/api/app/inventory/fg/:slug`         | 200    | Partial FG fields, excluding create-only grouping; optional `forecast_group_change` | `ResponseFGDTO` |
| PATCH  | `/api/app/inventory/fg/status/:slug`  | 200    | query `?status=FGStatus`       | `ResponseFGDTO`                                                         |
| DELETE | `/api/app/inventory/fg/:slug`         | 200    | —                              | `{ slug: string }`                                                      |
| PATCH  | `/api/app/inventory/fg/restore/:slug` | 200    | —                              | `ResponseFGDTO`                                                         |
| DELETE | `/api/app/inventory/fg/clean`         | 200    | —                              | `{ count: number, skipped_count: number }` (FGs owning a FINALIZED forecast stay in trash) |
| GET    | `/api/app/master/size`                | 200    | —                              | `ResponseMasterSizeDTO[]`                                               |
| GET    | `/api/app/master/fg-category`         | 200    | `?search=<string>`             | `ResponseMasterCategoryDTO[]`                                           |
| GET    | `/api/app/master/unit`                | 200    | `?search=<string>`             | `ResponseMasterUnitDTO[]`                                               |

`FGStatus` accepts `PENDING`, `ACTIVE`, `FAVOURITE`, `DISCONTINUE`, and
`NEW_LAUNCHING` for create/update, status mutation and list/export filters.
Default remains `ACTIVE`. Status writes require `inventory:fg:write`; invalid
status returns 422, missing FG 404, unauthenticated 401 and forbidden 403.
Apply migration `20261004204000_add_fg_lifecycle_statuses` before using the new
values. Create/Edit/Builder and filters derive their choices from `FG_STATUS`.
Table badges and notifications display Discontinue and New Launching.

---

## 3. Service

File: `app/src/features/inventory/fg/fg.service.ts`

```ts
import { apiFetch } from "@/lib/api";
import type { RequestFGDTO, ResponseFGDTO, QueryFGDTO } from "./fg.schema";
import type { RequestFGGroupingChangeDTO } from "@erp/shared/inventory/fg/grouping/grouping.schema";
import type {
    ResponseMasterSizeDTO,
    ResponseMasterCategoryDTO,
    ResponseMasterUnitDTO,
} from "./fg.schema";

type PaginatedFG = {
    items: ResponseFGDTO[];
    total: number;
    page: number;
    take: number;
};

// ─── FG CRUD ──────────────────────────────────────────────────────────────

export const listFG = async (query: QueryFGDTO): Promise<PaginatedFG> => {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([k, v]) => {
        if (v !== undefined && v !== null) params.set(k, String(v));
    });
    const { data } = await apiFetch<{ data: PaginatedFG }>(
        `/api/app/inventory/fg?${params}`,
    );
    return data.data;
};

export const getFG = async (slug: string): Promise<ResponseFGDTO> => {
    const { data } = await apiFetch<{ data: ResponseFGDTO }>(
        `/api/app/inventory/fg/${slug}`,
    );
    return data.data;
};

export const createFG = async (body: RequestFGDTO): Promise<ResponseFGDTO> => {
    const { data } = await apiFetch<{ data: ResponseFGDTO }>(
        "/api/app/inventory/fg",
        {
            method: "POST",
            body: JSON.stringify(body),
        },
    );
    return data.data;
};

export const updateFG = async (
    slug: string,
    body: Partial<Omit<RequestFGDTO, "forecast_group">> & { forecast_group_change?: RequestFGGroupingChangeDTO },
): Promise<ResponseFGDTO> => {
    const { data } = await apiFetch<{ data: ResponseFGDTO }>(
        `/api/app/inventory/fg/${slug}`,
        {
            method: "PATCH",
            body: JSON.stringify(body),
        },
    );
    return data.data;
};

export const changeFGStatus = async (
    slug: string,
    status: string,
): Promise<ResponseFGDTO> => {
    const { data } = await apiFetch<{ data: ResponseFGDTO }>(
        `/api/app/inventory/fg/status/${slug}?status=${status}`,
        { method: "PATCH" },
    );
    return data.data;
};

export const softDeleteFG = async (slug: string): Promise<{ slug: string }> => {
    const { data } = await apiFetch<{ data: { slug: string } }>(
        `/api/app/inventory/fg/${slug}`,
        {
            method: "DELETE",
        },
    );
    return data.data;
};

export const restoreFG = async (slug: string): Promise<ResponseFGDTO> => {
    const { data } = await apiFetch<{ data: ResponseFGDTO }>(
        `/api/app/inventory/fg/restore/${slug}`,
        {
            method: "PATCH",
        },
    );
    return data.data;
};

export const cleanFGTrash = async (): Promise<{ count: number; skipped_count: number }> => {
    const { data } = await apiFetch<{ data: { count: number; skipped_count: number } }>(
        "/api/app/inventory/fg/clean",
        {
            method: "DELETE",
        },
    );
    return data.data;
};

// ─── Master (untuk EnhancedCreatableCombobox) ────────────────────────────

export const listMasterSizes = async (): Promise<ResponseMasterSizeDTO[]> => {
    const { data } = await apiFetch<{ data: ResponseMasterSizeDTO[] }>(
        "/api/app/master/size",
    );
    return data.data;
};

export const listMasterCategories = async (
    search?: string,
): Promise<ResponseMasterCategoryDTO[]> => {
    const url = search
        ? `/api/app/master/fg-category?search=${encodeURIComponent(search)}`
        : "/api/app/master/fg-category";
    const { data } = await apiFetch<{ data: ResponseMasterCategoryDTO[] }>(url);
    return data.data;
};

export const listMasterUnits = async (
    search?: string,
): Promise<ResponseMasterUnitDTO[]> => {
    const url = search
        ? `/api/app/master/unit?search=${encodeURIComponent(search)}`
        : "/api/app/master/unit";
    const { data } = await apiFetch<{ data: ResponseMasterUnitDTO[] }>(url);
    return data.data;
};
```

---

## 4. Hooks

File: `app/src/features/inventory/fg/fg.hooks.ts`

```ts
import {
    useQuery,
    useMutation,
    useQueryClient,
    keepPreviousData,
} from "@tanstack/react-query";
import type { QueryFGDTO, RequestFGDTO } from "./fg.schema";
import {
    listFG,
    getFG,
    createFG,
    updateFG,
    changeFGStatus,
    softDeleteFG,
    restoreFG,
    cleanFGTrash,
    listMasterSizes,
    listMasterCategories,
    listMasterUnits,
} from "./fg.service";

// ─── Query keys ──────────────────────────────────────────────────────────
export const FG_QUERY_KEYS = {
    list: (q: QueryFGDTO) => ["inventory", "fg", "list", q] as const,
    detail: (slug: string) => ["inventory", "fg", "detail", slug] as const,
    masterSize: () => ["master", "size"] as const,
    masterCat: (search?: string) => ["master", "fg-category", search] as const,
    masterUnit: (search?: string) => ["master", "unit", search] as const,
};

// ─── READ — list (dengan tabel state + pagination) ───────────────────────
export const useFGList = (query: QueryFGDTO) =>
    useQuery({
        queryKey: FG_QUERY_KEYS.list(query),
        queryFn: () => listFG(query),
        placeholderData: keepPreviousData,
        staleTime: 30_000,
    });

// ─── READ — detail ────────────────────────────────────────────────────────
export const useFGDetail = (slug: string) =>
    useQuery({
        queryKey: FG_QUERY_KEYS.detail(slug),
        queryFn: () => getFG(slug),
        enabled: !!slug,
    });

// ─── WRITE — create ───────────────────────────────────────────────────────
export const useCreateFG = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (body: RequestFGDTO) => createFG(body),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ["inventory", "fg", "list"] });
        },
    });
};

// ─── WRITE — update ───────────────────────────────────────────────────────
export const useUpdateFG = (slug: string) => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (body: Partial<RequestFGDTO>) => updateFG(slug, body),
        onSuccess: (data) => {
            qc.invalidateQueries({ queryKey: ["inventory", "fg", "list"] });
            qc.setQueryData(FG_QUERY_KEYS.detail(slug), data);
        },
    });
};

// ─── ACTION — change status ───────────────────────────────────────────────
export const useChangeFGStatus = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({ slug, status }: { slug: string; status: string }) =>
            changeFGStatus(slug, status),
        onSuccess: (data, { slug }) => {
            qc.invalidateQueries({ queryKey: ["inventory", "fg", "list"] });
            qc.setQueryData(FG_QUERY_KEYS.detail(slug), data);
        },
    });
};

// ─── ACTION — soft delete ─────────────────────────────────────────────────
export const useSoftDeleteFG = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (slug: string) => softDeleteFG(slug),
        onSuccess: (_, slug) => {
            qc.invalidateQueries({ queryKey: ["inventory", "fg", "list"] });
            qc.removeQueries({ queryKey: FG_QUERY_KEYS.detail(slug) });
        },
    });
};

// ─── ACTION — restore ─────────────────────────────────────────────────────
export const useRestoreFG = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (slug: string) => restoreFG(slug),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ["inventory", "fg", "list"] });
        },
    });
};

// ─── ACTION — clean trash ─────────────────────────────────────────────────
export const useCleanFGTrash = () => {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: () => cleanFGTrash(),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ["inventory", "fg", "list"] });
        },
    });
};

// ─── Master hooks (untuk EnhancedCreatableCombobox) ──────────────────────
export const useMasterSizes = () =>
    useQuery({
        queryKey: FG_QUERY_KEYS.masterSize(),
        queryFn: listMasterSizes,
        staleTime: 5 * 60_000, // jarang berubah
    });

export const useMasterCategories = (search?: string) =>
    useQuery({
        queryKey: FG_QUERY_KEYS.masterCat(search),
        queryFn: () => listMasterCategories(search),
        staleTime: 5 * 60_000,
    });

export const useMasterUnits = (search?: string) =>
    useQuery({
        queryKey: FG_QUERY_KEYS.masterUnit(search),
        queryFn: () => listMasterUnits(search),
        staleTime: 5 * 60_000,
    });
```

---

## 5. Table State (QueryWrapper)

Pattern untuk table dengan pagination, search, filter, dan trash toggle.

```ts
// app/src/features/inventory/fg/useFGTableState.ts
import { useState } from "react";
import type { QueryFGDTO } from "./fg.schema";

export function useFGTableState() {
    const [query, setQuery] = useState<QueryFGDTO>({
        page: 1,
        take: 20,
        sortBy: "updated_at",
        sortOrder: "desc",
        trash: false,
    });

    const setSearch = (search: string) =>
        setQuery((q) => ({ ...q, search: search || undefined, page: 1 }));
    const setPage = (page: number) => setQuery((q) => ({ ...q, page }));
    const setTake = (take: number) =>
        setQuery((q) => ({ ...q, take, page: 1 }));
    const setGender = (gender?: string) =>
        setQuery((q) => ({
            ...q,
            gender: gender as QueryFGDTO["gender"],
            page: 1,
        }));
    const setStatus = (status?: string) =>
        setQuery((q) => ({
            ...q,
            status: status as QueryFGDTO["status"],
            page: 1,
        }));
    const toggleTrash = () =>
        setQuery((q) => ({ ...q, trash: !q.trash, page: 1 }));

    return {
        query,
        setSearch,
        setPage,
        setTake,
        setGender,
        setStatus,
        toggleTrash,
    };
}
```

Usage:

```tsx
const { query, setSearch, setPage, toggleTrash } = useFGTableState();
const { data, isLoading } = useFGList(query);
```

---

## 6. EnhancedCreatableCombobox — Size, Category, Unit

**PENTING:** FE WAJIB menggunakan `EnhancedCreatableCombobox` (bukan input biasa) untuk field `size`, `category`, dan `unit` pada form Create/Update FG. Ini memungkinkan user memilih dari data yang ada sekaligus membuat data baru secara inline.

### Size

- Semua label ukuran produk memakai `${size} ml` (termasuk FG/Forecast,
  picker/filter, builder, preview import dan laporan print), terpisah dari UOM.
  Nilai option, payload API, perhitungan, dan kolom CSV tetap numerik.

- Data source: `useMasterSizes()` → `GET /api/app/master/size` → `{ size: number }[]`
- Value yang dikirim ke BE: **angka integer** (misal `60`)
- Display: selalu `${size} ml` (misal `"60 ml"`), terpisah dari UOM
- BE tidak menyimpan satuan — hanya angka

```tsx
<EnhancedCreatableCombobox
    options={sizes?.map((s) => ({ label: `${s.size} ml`, value: s.size }))}
    value={field.value}
    onChange={field.onChange}
    placeholder="Pilih atau buat ukuran..."
/>
```

### Category

- Data source: `useMasterCategories(search)` → `GET /api/app/master/fg-category?search=<q>`
- Value yang dikirim ke BE: **string nama** (misal `"Parfum"`)
- BE akan getOrCreate otomatis — tidak perlu kirim ID

```tsx
<EnhancedCreatableCombobox
    options={categories?.map((c) => ({ label: c.name, value: c.name }))}
    value={field.value}
    onChange={field.onChange}
    onSearch={setSearch}
    placeholder="Pilih atau buat kategori..."
/>
```

### Unit

- Data source: `useMasterUnits(search)` → `GET /api/app/master/unit?search=<q>`
- Value yang dikirim ke BE: **string nama** (misal `"PCS"`)
- Default: `"PCS"` (sebagian besar FG menggunakan PCS)

```tsx
<EnhancedCreatableCombobox
    options={units?.map((u) => ({ label: u.name, value: u.name }))}
    value={field.value}
    onChange={field.onChange}
    onSearch={setSearch}
    defaultValue="PCS"
    placeholder="Pilih atau buat unit..."
/>
```

---

## 7. CRUD Flows (Mermaid)

### List + Search + Trash mode

```mermaid
sequenceDiagram
    participant User
    participant FE
    participant BE

    User->>FE: ketik search "parfum"
    FE->>FE: debounce 300ms
    FE->>BE: GET /fg?search=parfum&page=1&take=20
    BE-->>FE: { items: [...], total, page, take }

    User->>FE: klik "Trash"
    FE->>BE: GET /fg?trash=true&page=1&take=20
    BE-->>FE: { items: [deleted...], ... }
```

### Create FG

```mermaid
sequenceDiagram
    participant User
    participant FE
    participant BE

    User->>FE: isi form (code, name, size, category, unit, ...)
    FE->>FE: RequestFGSchema.safeParse(form) — client-side validation
    FE->>BE: POST /fg (body: RequestFGDTO)
    BE->>BE: getOrCreate size/category/unit + create FG + create ForecastParam
    BE-->>FE: 201 { data: ResponseFGDTO }
    FE->>FE: invalidate ["inventory","fg","list"]
    FE->>User: toast sukses + navigasi ke detail
```

### Update FG

```mermaid
sequenceDiagram
    participant User
    participant FE
    participant BE

    User->>FE: edit form (ambil nilai awal dari detail)
    Note over FE: size/category/unit dari EnhancedCreatableCombobox
    Note over FE: slug tidak berubah (immutable)
    FE->>BE: PATCH /fg/:slug (body: partial RequestFGDTO)
    BE->>BE: update FG + upsert ForecastParam jika ada forecast fields
    BE-->>FE: 200 { data: ResponseFGDTO }
    FE->>FE: invalidate list + setQueryData detail
```

### Soft Delete → Restore → Clean

```mermaid
sequenceDiagram
    participant User
    participant FE
    participant BE

    User->>FE: klik Delete
    FE->>BE: DELETE /fg/:slug
    BE-->>FE: 200 { data: { slug } }
    FE->>FE: invalidate list, remove detail cache

    User->>FE: switch ke Trash view, klik Restore
    FE->>BE: PATCH /fg/restore/:slug
    BE-->>FE: 200 { data: ResponseFGDTO }
    FE->>FE: invalidate list

    User->>FE: klik "Bersihkan Trash"
    FE->>BE: DELETE /fg/clean
    BE-->>FE: 200 { data: { count: N } }
    FE->>FE: invalidate list, tampilkan "N records dihapus permanen"
```

---

## 8. Edge Cases & Peringatan FE

| Kasus                             | Penanganan                                                                                                                                        |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `forecast_param === null`         | User tidak punya `inventory:fg-forecast:read`. Guard: `if (fg.forecast_param)`. Jangan tampilkan section forecast sama sekali — bukan kosong/dash |
| `code` duplikat                   | BE → 400 `"Kode FG sudah digunakan"`. Tampilkan error di field `code`                                                                             |
| Slug immutable                    | FE tidak boleh menampilkan field `code` sebagai editable di form Update                                                                           |
| Trash mode                        | List tampilkan badge "TRASH" pada `deleted_at !== null`. Button "Restore" dan "Clean" hanya aktif di trash mode                                   |
| Status change                     | PATCH `/status/:slug?status=FAVOURITE` — status dikirim via query param, bukan body                                                               |
| Search debounce                   | Debounce 300ms sebelum fire request. Hindari request per keystroke                                                                                |
| Size format display               | BE mengembalikan `size: 60` (number). FE bertanggung jawab format display: `"60 ml"`. Jangan hardcode satuan di BE                                |
| `category` / `unit` pre-fill edit | Nilai awal combobox dari `response.category` (string nama). Match dengan option list dari master endpoint                                         |
| `updated_at` sort                 | Default sort: `sortBy=updated_at&sortOrder=desc` — terbaru di atas                                                                                |
| Pagination                        | Gunakan `page` + `take` (bukan `offset`). Max `take=100`                                                                                          |

---

## 9. Parse Test (§C Gate)

Tambahkan test ini sebelum FE dianggap integration-ready:

```ts
// app/src/features/inventory/fg/__tests__/fg.schema.test.ts
import { test, expect } from "bun:test";
import { ResponseFGSchema } from "../fg.schema";

// Ambil dari response BE nyata / seeding
const SAMPLE_RESPONSE = {
    code: "PARFUM_ROSE_60",
    slug: "parfum-rose-60",
    name: "Rose Elegance Parfum",
    gender: "WOMEN",
    status: "ACTIVE",
    size: 60,
    category: "Parfum",
    unit: "PCS",
    description: null,
    updated_by: "seed@system.local",
    created_at: "2026-06-25T00:00:00.000Z",
    updated_at: "2026-06-25T00:00:00.000Z",
    deleted_at: null,
    forecast_param: {
        z_value: 1.65,
        lead_time: 14,
        distribution_percentage: 30,
        safety_percentage: 20,
    },
};

test("ResponseFGSchema parses real BE response", () => {
    const result = ResponseFGSchema.safeParse(SAMPLE_RESPONSE);
    expect(result.success).toBe(true);
});

test("ResponseFGSchema handles null forecast_param", () => {
    const result = ResponseFGSchema.safeParse({
        ...SAMPLE_RESPONSE,
        forecast_param: null,
    });
    expect(result.success).toBe(true);
    expect(result.data?.forecast_param).toBeNull();
});
```

---

## 10. Cross-references

- [BE README](./README.md)
- [Global conventions](../../../CONVENTIONS.md)
- [Master module docs](../../master/README.md)
- Postman: `Inventory > FG`

## Create-time Forecast Grouping (2026-10-03)

Canonical assignment: `@erp/shared/forecast/settings/group.schema` (`RequestForecastGroupAssignmentSchema` / `RequestForecastGroupAssignmentDTO`). `RequestFGSchema` accepts optional nullable `forecast_group`; `RequestFGBuilderSchema` accepts it at `fg.forecast_group`. Update rejects that create-only field with 422; Edit uses `forecast_group_change` below.

### Edit grouping contract

Import `RequestFGGroupingChangeSchema` / `RequestFGGroupingChangeDTO` from
`@erp/shared/inventory/fg/grouping/grouping.schema`. PATCH body is the partial
FG request excluding `forecast_group`, plus optional `forecast_group_change`.
The new field requires `current: {id, version} | null` and
`next: RequestForecastGroupAssignmentDTO | null`. Omission preserves membership;
null next detaches; separate old/new versions protect moves. Same-group versions
must agree. Product and grouping writes are atomic. Response remains unchanged.

Grouping controls and writes require forecast read/settings plus FG write.
Without grouping permission, omit the field and do not fetch Settings queries.
Initialize the grouping baseline once; exclude the edited FG from mirror sources.
Ordinary field drafts survive background refresh and explicit grouping reload.
Reload rebases only grouping; 400/409 keeps the dialog and draft open. Success
invalidates existing FG, group/list/history and forecast queries through
`invalidateFGForecast`. 422 denotes malformed body; source/eligibility errors
are 400; stale versions/current membership are 409. Source dependencies and cycles
are rejected. Browser checks remain in the UIT checklist, explicitly skipped
for this execution per user choice.

### Create-only assignment (unchanged)

```ts
forecast_group: {
  id: string; // existing group GUID
  version: number; // current positive integer version
  role: "MAIN_BOTTLE" | "VIAL" | "ATOMIZER" | "SINGLE" | null;
  mirror_source_fg_slug: string | null;
} | null // omission/null creates without membership
```

| Endpoint | Permissions | Result |
| --- | --- | --- |
| POST `/api/app/inventory/fg` | `inventory:fg:write`, plus `forecast:read` and `forecast:settings` when grouping supplied | 201 `ResponseFGDTO` |
| POST `/api/app/inventory/fg/builder` | Same grouping permissions plus existing conditional RM/recipe/supplier gates | 201 `ResponseFGBuilderDTO` |

Only ACTIVE/FAVOURITE may join. VIAL source must belong to the selected group; missing role/source is saved as incomplete configuration. ACUAN initially copies EDAR. FG and grouping writes, version increment and GROUP UPDATE history share one transaction. Failure rolls everything back. Missing group or invalid source: 400 with form path; stale version: 409. Refresh group version explicitly before retrying.

Frontend reuses `useGroups`/`useGroup` Settings factories. Picker lives below planning on Create; builder shows Forecast before Review only with both permissions. Successful create invalidates inventory, Settings groups/details/history, FG/others/RM forecast data; RM run polling is excluded. Existing recipe/RM/supplier builder invalidations remain.

Actual serialized response parse tests: `apps/api/src/test/inventory/fg/group-assignment.routes.test.ts`. Postman examples: Inventory > FG > Create FG with Forecast Group / Create Complete FG with Forecast Group.

UIT: [FG create/grouping](../../../../../../docs/testing/fg-create-group-fe-uit.md). Design: [approved spec](../../../../../../docs/superpowers/specs/2026-10-03-fg-create-forecast-group-design.md).


### Category slug and actual size filters (2026-10-04)

`GET /api/app/inventory/fg?category_slug=parfum&size=50` and existing
`GET /api/app/inventory/fg/export` accept the same optional filters.
`category_slug` is trimmed, nonempty, at most 100 characters; `size` parses URL
numbers and must be a positive integer. Invalid values return HTTP 422 through
existing query validation. Read permission remains `inventory:fg:read`;
authentication/authorization failures remain 401/403.

Filters combine with AND, including legacy `category_id` and `size_id`.
Unknown valid values or conflicting filters return an empty list/export.
Paged rows, total count, CSV and print rows use equivalent predicates. Existing
CSV columns and response schemas remain unchanged. No migration or master
response ID is required: category slug and numeric size already have unique
indexes.

Frontend stores `category_slug` and `size` in URL query parameters. Filter
dialog uses existing category/size selectors (up to 500 options), retains
selected values absent from that batch, applies the complete draft with page
reset to 1, and clears both on reset. Cancel leaves the URL unchanged.
Manual checklist: [FG toolbar UIT](../../../../../../docs/testing/fg-toolbar-uit.md).
## Forecast parameter access in Master forms

Planning inputs and create/builder payload fields require both
`inventory:fg:write` and `inventory:fg-forecast:write`. Existing-record edits
also need `inventory:fg-forecast:read` so masked values cannot be replaced with
form defaults. Otherwise omit all four planning fields while submitting ordinary
Master fields. Parameter read does not grant access to the Forecast result page.
FG import execution requires both write permissions. Backend enforces these
rules with 403 even if UI controls or request payloads are manually changed.
