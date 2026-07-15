# RBAC / Division — Frontend Integration (Scope Level)

**Kontrak BE→FE** untuk scope ini: schema, endpoint routing, service (fungsi terekspor), queryOptions factory, hook layer, dan flow Mermaid. **Komponen React/JSX** → [frontend-dev-flow](../../../../.claude/skills/frontend-dev-flow/SKILL.md). **Testing FE** → [frontend-testing](../../../../.claude/skills/frontend-testing/SKILL.md).

**Backend scope path**: `api/src/modules/application/rbac/division/`
**Frontend feature path**: `app/src/features/rbac/division/`
**Endpoint base**: `/api/app/rbac/divisions`
**Status FE**: 🚧 TBD

**Dependencies**:

- Konvensi global modul ([`../frontend-integration.md`](../frontend-integration.md)) — auth Bearer, queryKey naming, error pattern, debounce, design tokens, status code.
- BE scope doc ([`./README.md`](./README.md)) — Zod schema source, endpoint detail, error catalog.
- Auth global ([`AUTH.md`](../../../AUTH.md)) — PASETO Bearer + 401-refresh (TANPA CSRF).

CRUD divisi organisasi. Division adalah grouping untuk Position (jabatan).

---

## 1. Schema BE (verbatim)

**Source**: `api/src/modules/application/rbac/division/division.schema.ts`. FE mirror WAJIB 1:1.

### 1.1 `RequestDivisionSchema`

```ts
import { z } from "zod";

export const RequestDivisionSchema = z.object({
    name: z
        .string({ message: "Nama wajib diisi" })
        .min(1, "Nama wajib diisi")
        .max(100, "Nama maksimal 100 karakter"),
});
```

**Field detail**:

| Field  | Type     | Required | Default | Constraint           | Error msg            | Catatan                                                 |
| :----- | :------- | :------- | :------ | :------------------- | :------------------- | :------------------------------------------------------ |
| `name` | `string` | ✅       | —       | `min(1)`, `max(100)` | `"Nama wajib diisi"` | Tidak ada `slug` di body — server-generated, immutable. |

> **`slug` tidak pernah ada di request** (create maupun update). FE **tidak boleh** menampilkan field slug sebagai input form — hanya tampil read-only dari response.

### 1.2 `ResponseDivisionSchema`

```ts
export const ResponseDivisionSchema = RequestDivisionSchema.extend({
    id: z.string().guid(),
    slug: z.string(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
});
```

### 1.3 `QueryDivisionSchema`

```ts
export const QueryDivisionSchema = z.object({
    page: z.coerce.number().int().min(1).default(1).optional(),
    take: z.coerce.number().int().min(1).max(100).default(20).optional(),
    search: z.string().optional(),
});
```

### 1.4 `ChangeVisibilityQuerySchema`

```ts
export const ChangeVisibilityQuerySchema = z.object({
    action: z.enum(["hide", "show"]),
});

export type ChangeVisibilityQueryDTO = z.infer<
    typeof ChangeVisibilityQuerySchema
>;
```

**Field detail**:

| Param    | Type               | Required | Catatan                                           |
| :------- | :----------------- | :------- | :------------------------------------------------ |
| `action` | `"hide" \| "show"` | ✅       | `hide` = soft-delete; `show` = restore/tampilkan. |

---

## 2. FE Schema Mirror

**File**: `app/src/features/rbac/division/division.schema.ts` 🚧 TBD

```ts
import { z } from "zod";

export const RequestDivisionSchema = z.object({
    name: z
        .string({ message: "Nama wajib diisi" })
        .min(1, "Nama wajib diisi")
        .max(100, "Nama maksimal 100 karakter"),
});

export type RequestDivisionDTO = z.input<typeof RequestDivisionSchema>;

export const ResponseDivisionSchema = RequestDivisionSchema.extend({
    id: z.string().guid(),
    slug: z.string(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
});

export type ResponseDivisionDTO = z.infer<typeof ResponseDivisionSchema>;

export const QueryDivisionSchema = z.object({
    page: z.coerce.number().int().min(1).default(1).optional(),
    take: z.coerce.number().int().min(1).max(100).default(20).optional(),
    search: z.string().optional(),
});

export type QueryDivisionDTO = z.infer<typeof QueryDivisionSchema>;

export const ChangeVisibilityQuerySchema = z.object({
    action: z.enum(["hide", "show"]),
});

export type ChangeVisibilityQueryDTO = z.infer<
    typeof ChangeVisibilityQuerySchema
>;
```

**Diff vs BE**: empty.

---

## 3. Routing — Endpoint Table

| #   | Method | Path              | Body / Query                       | Body type | Response (status)                            | Error utama                           |
| :-- | :----- | :---------------- | :--------------------------------- | :-------- | :------------------------------------------- | :------------------------------------ |
| 1   | GET    | `/`               | `QueryDivisionDTO`                 | —         | `{ data: ResponseDivisionDTO[]; len }` (200) | 422                                   |
| 2   | POST   | `/`               | `RequestDivisionDTO`               | JSON      | `ResponseDivisionDTO` (**201**)              | 422 / 401 / 403 / 409 (nama duplikat) |
| 3   | GET    | `/:id`            | —                                  | —         | `ResponseDivisionDTO` (200)                  | 404                                   |
| 4   | PATCH  | `/:id`            | `Partial<RequestDivisionDTO>`      | JSON      | `ResponseDivisionDTO` (200)                  | 422 / 404 / 409 (nama duplikat)       |
| 5   | PATCH  | `/:id/visibility` | `ChangeVisibilityQueryDTO` (query) | —         | `{ message }` (200)                          | 404 / 409                             |
| 6   | DELETE | `/:id/hard`       | —                                  | —         | `{ message }` (200)                          | 404 / 409                             |

**Header klien**: `Authorization: Bearer <accessToken>`.

---

## 4. Service — FULL CODE

**File**: `app/src/features/rbac/division/division.service.ts` 🚧 TBD

```ts
import { apiFetch } from "@/lib/api";
import type {
  RequestDivisionDTO,
  Partial<RequestDivisionDTO>,
  ResponseDivisionDTO,
  QueryDivisionDTO,
} from "./division.schema";

const BASE = "/rbac/divisions";

export const list = (params: QueryDivisionDTO): Promise<{ data: ResponseDivisionDTO[]; len: number }> =>
    apiFetch(BASE, { searchParams: params });

export const detail = (id: string): Promise<ResponseDivisionDTO> =>
    apiFetch(`${BASE}/${id}`);

export const create = (body: RequestDivisionDTO): Promise<ResponseDivisionDTO> =>
    apiFetch(BASE, { method: "POST", json: body });

export const update = (id: string, body: Partial<RequestDivisionDTO>): Promise<ResponseDivisionDTO> =>
    apiFetch(`${BASE}/${id}`, { method: "PATCH", json: body });

export const changeVisibility = (
    id: string,
    action: "hide" | "show",
): Promise<{ message: string }> =>
    apiFetch(`${BASE}/${id}/visibility`, { method: "PATCH", searchParams: { action } });

export const hardDelete = (id: string): Promise<{ message: string }> =>
    apiFetch(`${BASE}/${id}/hard`, { method: "DELETE" });
```

---

## 5. queryOptions Factory + Route Loader

**File**: `app/src/features/rbac/division/division.queries.ts` 🚧 TBD

```ts
import { queryOptions } from "@tanstack/react-query";
import * as divisionService from "./division.service";
import type { QueryDivisionDTO } from "./division.schema";

export const divisionQueries = {
    list: (params: QueryDivisionDTO) =>
        queryOptions({
            queryKey: ["rbac.division", params],
            queryFn: () => divisionService.list(params),
        }),
    detail: (id: string) =>
        queryOptions({
            queryKey: ["rbac.division", id],
            queryFn: () => divisionService.detail(id),
        }),
};
```

**Route loader** (`app/src/app/(application)/rbac/division/index.tsx`):

```ts
import { createFileRoute } from "@tanstack/react-router";
import { divisionQueries } from "@/features/rbac/division/division.queries";
import { QueryDivisionSchema } from "@/features/rbac/division/division.schema";

export const Route = createFileRoute("/(application)/rbac/division/")({
    validateSearch: (search) => QueryDivisionSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(divisionQueries.list(deps.search)),
    component: RbacDivisionPage,
});
```

---

## 6. Hooks — 5 Hook Split FULL CODE

**File**: `app/src/features/rbac/division/use.division.ts` 🚧 TBD

```ts
import { useState, useEffect, useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { divisionQueries } from "./division.queries";
import * as divisionService from "./division.service";
import type {
    RequestDivisionDTO,
    Partial<RequestDivisionDTO>,
    ResponseDivisionDTO,
    QueryDivisionDTO,
} from "./division.schema";

const ROUTE = "/(application)/rbac/division/";

// 6.1 READ
export function useDivision(params?: QueryDivisionDTO, id?: string) {
    const list = useQuery({ ...divisionQueries.list(params as QueryDivisionDTO), enabled: !!params && !id });
    const detail = useQuery({ ...divisionQueries.detail(id as string), enabled: !!id && !params });
    return {
        divisions: list.data, division: detail.data,
        isLoading: list.isLoading || detail.isLoading,
        isError: list.isError || detail.isError,
        isFetching: list.isFetching || detail.isFetching,
    };
}

// 6.2 WRITE
export function useFormDivision() {
    const setNotif = useSetAtom(notificationAtom);
    const queryClient = useQueryClient();
    const invalidate = () => queryClient.invalidateQueries({ queryKey: ["rbac.division"], type: "all" });

    const create = useMutation<ResponseDivisionDTO, ApiClientError, RequestDivisionDTO>({
        mutationKey: ["rbac.division", "create"],
        mutationFn: (body) => divisionService.create(body),
        onSuccess: () => { setNotif({ title: "Tambah Division", message: "Berhasil menambahkan data baru" }); invalidate(); },
    });

    const update = useMutation<ResponseDivisionDTO, ApiClientError, { id: string; body: Partial<RequestDivisionDTO> }>({
        mutationKey: ["rbac.division", "update"],
        mutationFn: ({ id, body }) => divisionService.update(id, body),
        onSuccess: () => { setNotif({ title: "Ubah Division", message: "Berhasil memperbarui data" }); invalidate(); },
    });

    return { create, update };
}

// 6.3 ACTION
export function useActionDivision() {
    const setNotif = useSetAtom(notificationAtom);
    const queryClient = useQueryClient();
    const invalidate = () => queryClient.invalidateQueries({ queryKey: ["rbac.division"], type: "all" });

    const changeVisibility = useMutation<{ message: string }, ApiClientError, { id: string; action: "hide" | "show" }>({
        mutationFn: ({ id, action }) => divisionService.changeVisibility(id, action),
        onSuccess: (_, { action }) => {
            const msg = action === "hide" ? "Division berhasil disembunyikan" : "Division berhasil ditampilkan kembali";
            setNotif({ title: "Visibility Division", message: msg });
            invalidate();
        },
    });

    const hardDelete = useMutation<{ message: string }, ApiClientError, string>({
        mutationFn: (id) => divisionService.hardDelete(id),
        onSuccess: () => { setNotif({ title: "Hapus Permanen", message: "Division dihapus permanen" }); invalidate(); },
    });
    return { changeVisibility, hardDelete };
}

// 6.4 TableState
export function useDivisionTableState() {
    const navigate = useNavigate({ from: ROUTE });
    const search = useSearch({ from: ROUTE }) as QueryDivisionDTO;
    const patch = useCallback(
        (next: Partial<QueryDivisionDTO>) => navigate({ search: (prev) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    useEffect(() => { patch({ search: debouncedSearch || undefined, page: 1 }); }, [debouncedSearch]);

    const resetFilters = () => { setSearchInput(""); patch({ search: undefined, page: 1 }); };

    const queryParams = useMemo<QueryDivisionDTO>(() => ({
        take: search.take ?? 25, page: search.page ?? 1,
        search: search.search ?? undefined,
    }), [search]);

    return { search: searchInput, setSearch: setSearchInput, resetFilters, queryParams, setPage: (p: number) => patch({ page: p }), setPageSize: (t: number) => patch({ take: t, page: 1 }) };
}

// 6.5 Query-wrapper
export function useDivisionQuery(params: QueryDivisionDTO) {
    const q = useDivision(params);
    return { data: q.divisions?.data ?? [], meta: q.divisions, ...q };
}
```

---

## 7. End-to-End Flow per Operasi (Mermaid)

### 7.1 Create

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant F as Form (react-hook-form)
    participant H as useFormDivision
    participant S as rbacDivisionService
    participant A as apiFetch (@/lib/api)
    participant BE as Backend
    participant Q as QueryClient

    U->>F: Submit
    F->>H: create.mutateAsync(body)
    H->>S: rbacDivisionService.create(body)
    S->>A: apiFetch POST endpoint
    A->>BE: Request + Authorization: Bearer
    BE-->>A: 201 Created {status,data}
    A-->>S: ResponseDivisionDTO (unwrapped)
    S-->>H: resolve
    H->>Q: invalidateQueries({ queryKey: ["rbac.division"], type: "all" })
    H-->>F: onSuccess → setNotif
    F->>U: Dialog close + notif
```

---

## 8. Edge Cases & Per-Scope Quirks

- **Debounce search**: 500ms (`useDebounce` dari `@/shared/hooks`). URL sync via `navigate({ search })` (TanStack Router, type-safe `validateSearch`).
- **Slug tidak ditampilkan di form**: `slug` bukan input — jangan render field slug di form create/edit. Tampilkan sebagai read-only (misal di kolom tabel/detail) dari `ResponseDivisionDTO.slug`.
- **Duplicate name → 409**: `name` yang sudah dipakai Division lain (termasuk yang sudah di-hide) mengembalikan HTTP 409, pesan `"Nama Division sudah digunakan"`, ditangani dengan `handleApiFormError` di komponen.

---

## 9. Cross-link

- BE scope doc: [./README.md](./README.md)
- Module-level konvensi FE: [../frontend-integration.md](../frontend-integration.md)
