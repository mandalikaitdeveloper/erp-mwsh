# RBAC / Position — Frontend Integration (Scope Level)

**Kontrak BE→FE** untuk scope ini: schema, endpoint routing, service (fungsi terekspor), queryOptions factory, hook layer, dan flow Mermaid. **Komponen React/JSX** → [frontend-dev-flow](../../../../.claude/skills/frontend-dev-flow/SKILL.md). **Testing FE** → [frontend-testing](../../../../.claude/skills/frontend-testing/SKILL.md).

**Backend scope path**: `api/src/modules/application/rbac/position/`
**Frontend feature path**: `app/src/features/rbac/position/`
**Endpoint base**: `/api/app/rbac/positions`
**Status FE**: 🚧 TBD

**Dependencies**:

- Konvensi global modul ([`../frontend-integration.md`](../frontend-integration.md)) — auth Bearer, queryKey naming, error pattern, debounce, design tokens, status code.
- BE scope doc ([`./README.md`](./README.md)) — Zod schema source, endpoint detail, error catalog.
- Auth global ([`AUTH.md`](../../../AUTH.md)) — PASETO Bearer + 401-refresh (TANPA CSRF).

CRUD posisi jabatan yang menyimpan himpunan permissions keys.

---

## 1. Schema BE (verbatim)

**Source**: `api/src/modules/application/rbac/position/position.schema.ts`. FE mirror WAJIB 1:1.

### 1.1 `RequestPositionSchema`

```ts
import { z } from "zod";

export const RequestPositionSchema = z.object({
    division_id: z
        .string({ message: "Division ID wajib diisi" })
        .guid("Division ID tidak valid"),
    name: z
        .string({ message: "Nama wajib diisi" })
        .min(1, "Nama wajib diisi")
        .max(100, "Nama maksimal 100 karakter"),
    is_system: z.boolean().default(false),
    permissions: z
        .array(z.string({ message: "Permission harus berupa teks" }), {
            message: "Permissions harus berupa array",
        })
        .default([]),
});
```

**Field detail**:

| Field         | Type      | Required | Default | Constraint           | Error msg                   | Catatan                                                                                           |
| :------------ | :-------- | :------- | :------ | :------------------- | :-------------------------- | :------------------------------------------------------------------------------------------------ |
| `division_id` | `string`  | ✅       | —       | `uuid()`             | `"Division ID tidak valid"` | —                                                                                                 |
| `name`        | `string`  | ✅       | —       | `min(1)`, `max(100)` | `"Nama wajib diisi"`        | Tidak ada `slug` di body — server-generated, immutable, **globally unique** (bukan per-division). |
| `is_system`   | `boolean` | ❌       | `false` | —                    | —                           | Position bawaan sistem.                                                                           |
| `permissions` | `array`   | ❌       | `[]`    | —                    | —                           | Disimpan sebagai string array                                                                     |

> **`slug` tidak pernah ada di request.** FE **tidak boleh** menampilkan field slug sebagai input form. Duplicate-name check bersifat **global** (bukan per `division_id`) — dua Position dengan nama sama ditolak 409 walau beda division.

### 1.2 `ResponsePositionSchema`

```ts
export const ResponsePositionSchema = RequestPositionSchema.extend({
    id: z.string().guid(),
    slug: z.string(),
    is_system: z.boolean(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
});
```

### 1.3 `QueryPositionSchema`

```ts
export const QueryPositionSchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    take: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().optional(),
    division_id: z.string().guid().optional(),
});
```

---

## 2. FE Schema Mirror

**File**: `app/src/features/rbac/position/position.schema.ts` 🚧 TBD

```ts
import { z } from "zod";

export const RequestPositionSchema = z.object({
    division_id: z
        .string({ message: "Division ID wajib diisi" })
        .guid("Division ID tidak valid"),
    name: z
        .string({ message: "Nama wajib diisi" })
        .min(1, "Nama wajib diisi")
        .max(100, "Nama maksimal 100 karakter"),
    is_system: z.boolean().default(false),
    permissions: z
        .array(z.string({ message: "Permission harus berupa teks" }), {
            message: "Permissions harus berupa array",
        })
        .default([]),
});
export const RequestPositionPermissionSchema = z.object({
    permissions: z.array(z.string()),
});

export type RequestPositionDTO = z.input<typeof RequestPositionSchema>;
export type RequestPositionPermissionDTO = z.input<
    typeof RequestPositionPermissionSchema
>;

export const ResponsePositionSchema = RequestPositionSchema.extend({
    id: z.string().guid(),
    slug: z.string(),
    is_system: z.boolean(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
});

export type ResponsePositionDTO = z.infer<typeof ResponsePositionSchema>;

export const QueryPositionSchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    take: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().optional(),
    division_id: z.string().guid().optional(),
});

export type QueryPositionDTO = z.infer<typeof QueryPositionSchema>;
```

**Diff vs BE**: empty.

---

## 3. Routing — Endpoint Table

| #   | Method | Path               | Body / Query                   | Body type | Response (status)                            | Error utama                                   |
| :-- | :----- | :----------------- | :----------------------------- | :-------- | :------------------------------------------- | :-------------------------------------------- |
| 1   | GET    | `/`                | `QueryPositionDTO`             | —         | `{ data: ResponsePositionDTO[]; len }` (200) | 422                                           |
| 2   | POST   | `/`                | `RequestPositionDTO`           | JSON      | `ResponsePositionDTO` (**201**)              | 422 / 401 / 403 / 409 (nama duplikat, global) |
| 3   | GET    | `/:id`             | —                              | —         | `ResponsePositionDTO` (200)                  | 404                                           |
| 4   | PATCH  | `/:id`             | `Partial<RequestPositionDTO>`  | JSON      | `ResponsePositionDTO` (200)                  | 422 / 404 / 409 (nama duplikat)               |
| 5   | PUT    | `/:id/permissions` | `RequestPositionPermissionDTO` | JSON      | `ResponsePositionDTO` (200)                  | 422 / 404                                     |
| 6   | DELETE | `/:id`             | —                              | —         | `{ message }` (200)                          | 404 / 409                                     |
| 7   | DELETE | `/:id/hard`        | —                              | —         | `{ message }` (200)                          | 404 / 409                                     |

**Header klien**: `Authorization: Bearer <accessToken>`.

---

## 4. Service — FULL CODE

**File**: `app/src/features/rbac/position/position.service.ts` 🚧 TBD

```ts
import { apiFetch } from "@/lib/api";
import type {
  RequestPositionDTO,
  Partial<RequestPositionDTO>,
  RequestPositionPermissionDTO,
  ResponsePositionDTO,
  QueryPositionDTO,
} from "./position.schema";

const BASE = "/rbac/positions";

export const list = (params: QueryPositionDTO): Promise<{ data: ResponsePositionDTO[]; len: number }> =>
    apiFetch(BASE, { searchParams: params });

export const detail = (id: string): Promise<ResponsePositionDTO> =>
    apiFetch(`${BASE}/${id}`);

export const create = (body: RequestPositionDTO): Promise<ResponsePositionDTO> =>
    apiFetch(BASE, { method: "POST", json: body });

export const update = (id: string, body: Partial<RequestPositionDTO>): Promise<ResponsePositionDTO> =>
    apiFetch(`${BASE}/${id}`, { method: "PATCH", json: body });

export const changePermissions = (id: string, body: RequestPositionPermissionDTO): Promise<ResponsePositionDTO> =>
    apiFetch(`${BASE}/${id}/permissions`, { method: "PUT", json: body });

export const softDelete = (id: string): Promise<{ message: string }> =>
    apiFetch(`${BASE}/${id}`, { method: "DELETE" });

export const hardDelete = (id: string): Promise<{ message: string }> =>
    apiFetch(`${BASE}/${id}/hard`, { method: "DELETE" });
```

---

## 5. queryOptions Factory + Route Loader

**File**: `app/src/features/rbac/position/position.queries.ts` 🚧 TBD

```ts
import { queryOptions } from "@tanstack/react-query";
import * as positionService from "./position.service";
import type { QueryPositionDTO } from "./position.schema";

export const positionQueries = {
    list: (params: QueryPositionDTO) =>
        queryOptions({
            queryKey: ["rbac.position", params],
            queryFn: () => positionService.list(params),
        }),
    detail: (id: string) =>
        queryOptions({
            queryKey: ["rbac.position", id],
            queryFn: () => positionService.detail(id),
        }),
};
```

**Route loader** (`app/src/app/(application)/rbac/position/index.tsx`):

```ts
import { createFileRoute } from "@tanstack/react-router";
import { positionQueries } from "@/features/rbac/position/position.queries";
import { QueryPositionSchema } from "@/features/rbac/position/position.schema";

export const Route = createFileRoute("/(application)/rbac/position/")({
    validateSearch: (search) => QueryPositionSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(positionQueries.list(deps.search)),
    component: RbacPositionPage,
});
```

---

## 6. Hooks — 5 Hook Split FULL CODE

**File**: `app/src/features/rbac/position/use.position.ts` 🚧 TBD

```ts
import { useState, useEffect, useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { positionQueries } from "./position.queries";
import * as positionService from "./position.service";
import type {
    RequestPositionDTO,
    Partial<RequestPositionDTO>,
    RequestPositionPermissionDTO,
    ResponsePositionDTO,
    QueryPositionDTO,
} from "./position.schema";

const ROUTE = "/(application)/rbac/position/";

// 6.1 READ
export function usePosition(params?: QueryPositionDTO, id?: string) {
    const list = useQuery({ ...positionQueries.list(params as QueryPositionDTO), enabled: !!params && !id });
    const detail = useQuery({ ...positionQueries.detail(id as string), enabled: !!id && !params });
    return {
        positions: list.data, position: detail.data,
        isLoading: list.isLoading || detail.isLoading,
        isError: list.isError || detail.isError,
        isFetching: list.isFetching || detail.isFetching,
    };
}

// 6.2 WRITE
export function useFormPosition() {
    const setNotif = useSetAtom(notificationAtom);
    const queryClient = useQueryClient();
    const invalidate = () => queryClient.invalidateQueries({ queryKey: ["rbac.position"], type: "all" });

    const create = useMutation<ResponsePositionDTO, ApiClientError, RequestPositionDTO>({
        mutationKey: ["rbac.position", "create"],
        mutationFn: (body) => positionService.create(body),
        onSuccess: () => { setNotif({ title: "Tambah Position", message: "Berhasil menambahkan data baru" }); invalidate(); },
    });

    const update = useMutation<ResponsePositionDTO, ApiClientError, { id: string; body: Partial<RequestPositionDTO> }>({
        mutationKey: ["rbac.position", "update"],
        mutationFn: ({ id, body }) => positionService.update(id, body),
        onSuccess: () => { setNotif({ title: "Ubah Position", message: "Berhasil memperbarui data" }); invalidate(); },
    });

    return { create, update };
}

// 6.3 ACTION
export function useActionPosition() {
    const setNotif = useSetAtom(notificationAtom);
    const queryClient = useQueryClient();
    const invalidate = () => queryClient.invalidateQueries({ queryKey: ["rbac.position"], type: "all" });

    const changePermissions = useMutation<ResponsePositionDTO, ApiClientError, { id: string; body: RequestPositionPermissionDTO }>({
        mutationFn: ({ id, body }) => positionService.changePermissions(id, body),
        onSuccess: () => { setNotif({ title: "Ubah Permissions", message: "Permissions berhasil diubah" }); invalidate(); },
    });

    const softDelete = useMutation<{ message: string }, ApiClientError, string>({
        mutationFn: (id) => positionService.softDelete(id),
        onSuccess: () => { setNotif({ title: "Hapus Position", message: "Position berhasil dihapus" }); invalidate(); },
    });

    const hardDelete = useMutation<{ message: string }, ApiClientError, string>({
        mutationFn: (id) => positionService.hardDelete(id),
        onSuccess: () => { setNotif({ title: "Hapus Permanen", message: "Position dihapus permanen" }); invalidate(); },
    });
    return { changePermissions, softDelete, hardDelete };
}

// 6.4 TableState
export function usePositionTableState() {
    const navigate = useNavigate({ from: ROUTE });
    const search = useSearch({ from: ROUTE }) as QueryPositionDTO;
    const patch = useCallback(
        (next: Partial<QueryPositionDTO>) => navigate({ search: (prev) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    useEffect(() => { patch({ search: debouncedSearch || undefined, page: 1 }); }, [debouncedSearch]);

    const resetFilters = () => { setSearchInput(""); patch({ search: undefined, division_id: undefined, page: 1 }); };

    const queryParams = useMemo<QueryPositionDTO>(() => ({
        take: search.take ?? 25, page: search.page ?? 1,
        search: search.search ?? undefined,
        division_id: search.division_id,
    }), [search]);

    return { search: searchInput, setSearch: setSearchInput, resetFilters, queryParams, setPage: (p: number) => patch({ page: p }), setPageSize: (t: number) => patch({ take: t, page: 1 }) };
}

// 6.5 Query-wrapper
export function usePositionQuery(params: QueryPositionDTO) {
    const q = usePosition(params);
    return { data: q.positions?.data ?? [], meta: q.positions, ...q };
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
    participant H as useFormPosition
    participant S as rbacPositionService
    participant A as apiFetch (@/lib/api)
    participant BE as Backend
    participant Q as QueryClient

    U->>F: Submit
    F->>H: create.mutateAsync(body)
    H->>S: rbacPositionService.create(body)
    S->>A: apiFetch POST endpoint
    A->>BE: Request + Authorization: Bearer
    BE-->>A: 201 Created {status,data}
    A-->>S: ResponsePositionDTO (unwrapped)
    S-->>H: resolve
    H->>Q: invalidateQueries({ queryKey: ["rbac.position"], type: "all" })
    H-->>F: onSuccess → setNotif
    F->>U: Dialog close + notif
```

---

## 8. Edge Cases & Per-Scope Quirks

- **Debounce search**: 500ms (`useDebounce` dari `@/shared/hooks`). URL sync via `navigate({ search })` (TanStack Router, type-safe `validateSearch`).
- **Slug tidak ditampilkan di form**: `slug` bukan input — jangan render field slug di form create/edit. Tampilkan sebagai read-only dari `ResponsePositionDTO.slug`.
- **Duplicate name → 409, global scope**: `name` yang sudah dipakai Position lain mengembalikan HTTP 409, pesan `"Nama Position sudah digunakan"` — berlaku **lintas division**, bukan hanya dalam division yang sama, karena `slug` bersifat globally unique.
- **User-picker untuk assign** → `master/user` selector ([FE](../../master/user/frontend-integration.md)). Hindari heavy `/api/app/users`.

---

## 9. Cross-link

- BE scope doc: [./README.md](./README.md)
- Module-level konvensi FE: [../frontend-integration.md](../frontend-integration.md)
