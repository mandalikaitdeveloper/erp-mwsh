# User Management — Frontend Integration

Backend: `apps/api/src/modules/application/user/`.
Frontend: `apps/web/src/features/user/`; route `/user`.
API base: `/api/app/users`.

## Contract and authorization

Schemas/DTOs come from `@erp/shared/user/user.schema`; enums from
`@erp/shared/enums`. Request derivatives are inline at consumers.
The existing local `user.schema.ts` facade remains legacy debt; new consumers
should import shared contracts directly.

Dates travel as ISO strings and shared `zDate` parses Date values.
First names are trimmed and nonempty; blank last names normalize to null.
Pagination permits take 1–500. Position options use the shared
`rbac/position/position-options.schema` contract.

All endpoints require authentication and an active account. The success
envelope is unwrapped by `apiFetch`.

| Method | Relative path | Permission | Input | Data / status |
|---|---|---|---|---|
| GET | / | user:read | QueryUserDTO | PaginatedResponse<ResponseUserDTO, QueryUserDTO> / 200 |
| GET | /position-options | user:read | — | ResponsePositionOptionDTO[] / 200 |
| GET | /:id | user:read | GUID | ResponseUserDTO / 200 |
| POST | / | user:create | RequestUserDTO without status | ResponseUserDTO / 201 |
| PATCH | /:id/profile | user:update | first_name / last_name, partial | ResponseUserDTO / 200 |
| PATCH | /:id/position | user:update | position_id | ResponseUserDTO / 200 |
| PATCH | /:id/status | user:update | status | ResponseUserDTO / 200 |
| POST | /:id/reset-password | user:update | password | { success: true } / 200 |
| DELETE | /:id/hard | user:delete | GUID | { message: string } / 200 |

401 = unauthenticated; 403 = permission/protected/self-target rejection;
422 = invalid input; 404 = missing user/position; 409 = duplicate email or
hard-delete conflict. Profile PATCH requires at least one defined field.
Suspend/unsuspend use status. Reset accepts an admin-supplied password without
echoing it. Hard-delete requires SUSPENDED. Protected positions
(`is_system` or developer slug) cannot be assigned through User Management.

## Current source excerpts

These excerpts reflect implementation, not proof of complete coverage.
The list parser validates items but casts pagination metadata and maps
non-array items to an empty list; complete envelope validation remains a gap.

### packages/shared/src/user/user.schema.ts

```ts
import { z } from "zod";
import { zDate, zQueryNumber } from "../lib/boundary.js";
import { STATUS } from "../enums.js";

export const RequestUserSchema = z.object({
  email: z
    .string({ message: "Email harus berupa teks" })
    .email("Format email tidak valid")
    .max(100, "Email maksimal 100 karakter")
    .transform((v) => v.toLowerCase()),
  password: z
    .string({ message: "Password harus berupa teks" })
    .min(8, "Password minimal 8 karakter")
    .max(128, "Password maksimal 128 karakter")
    .regex(/[A-Z]/, "Password harus memiliki setidaknya satu huruf besar")
    .regex(/[a-z]/, "Password harus memiliki setidaknya satu huruf kecil")
    .regex(/[0-9]/, "Password harus memiliki setidaknya satu angka")
    .regex(
      /[^A-Za-z0-9]/,
      "Password harus memiliki setidaknya satu karakter spesial",
    ),
  position_id: z
    .string({ message: "Position ID harus berupa teks" })
    .guid("ID posisi tidak valid"),
  first_name: z
    .string({ message: "Nama depan harus berupa teks" })
    .trim()
    .min(1, "Nama depan tidak boleh kosong")
    .max(100, "Nama depan maksimal 100 karakter"),
  last_name: z
    .string({ message: "Nama belakang harus berupa teks" })
    .trim()
    .max(100, "Nama belakang maksimal 100 karakter")
    .transform((value) => value === "" ? null : value)
    .nullable()
    .optional(),
  status: z.enum(STATUS, {
    message: "Status tidak valid",
  }),
});
export type RequestUserDTO = z.input<typeof RequestUserSchema>;

export const ResponseUserSchema = z.object({
  id: z.string({ message: "ID harus berupa teks" }).guid(),
  email: z.string({ message: "Email harus berupa teks" }),
  status: z.enum(STATUS, {
    message: "Status tidak valid",
  }),
  is_restricted: z.boolean({ message: "is_restricted harus berupa boolean" }),
  position: z.object({
    id: z.string().guid(),
    name: z.string(),
    slug: z.string(),
    is_system: z.boolean(),
  }),
  profile: z.object({
    first_name: z.string(),
    last_name: z.string().nullable(),
    photo: z.string().nullable(),
    phone: z.string().nullable(),
    whatsapp: z.string().nullable(),
  }),
  created_at: zDate,
  updated_at: zDate,
});
export type ResponseUserDTO = z.infer<typeof ResponseUserSchema>;

export const QueryUserSchema = z.object({
  search: z.string({ message: "Pencarian harus berupa teks" }).optional(),
  position_id: z
    .string({ message: "Position ID harus berupa teks" })
    .guid("ID posisi tidak valid")
    .optional(),
  status: z
    .enum(STATUS, { message: "Status tidak valid" })
    .optional(),
  page: zQueryNumber
    .pipe(z.number().int().min(1))
    .default(1)
    .optional(),
  take: zQueryNumber
    .pipe(z.number().int().min(1).max(500))
    .default(20)
    .optional(),
});
export type QueryUserDTO = z.infer<typeof QueryUserSchema>;

export const ParamUserSchema = z.object({
  id: z.guid({ message: "ID harus berupa teks" }),
});
export type ParamUserDTO = z.infer<typeof ParamUserSchema>;
```

### apps/web/src/features/user/user.service.ts

```ts
import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type {
    QueryUserDTO,
    ResponseUserDTO,
} from "./user.schema";
import { ResponseUserSchema } from "./user.schema";
import type { RequestUserDTO } from "./user.schema";

type ResponseUserListDTO = PaginatedResponse<ResponseUserDTO, QueryUserDTO>;

const BASE = "/users";

export const list = async (params: QueryUserDTO = {}): Promise<ResponseUserListDTO> => {
    const payload: unknown = await apiFetch(BASE, {
        searchParams: {
            search: params.search,
            position_id: params.position_id,
            status: params.status,
            page: params.page as number | undefined,
            take: params.take as number | undefined,
        },
    });
    if (!payload || typeof payload !== "object" || !("items" in payload)) {
        throw new Error("Respons daftar user tidak valid");
    }
    const value = payload as Record<string, unknown>;
    return {
        ...(value as Omit<ResponseUserListDTO, "items">),
        items: Array.isArray(value.items) ? value.items.map((item) => ResponseUserSchema.parse(item)) : [],
    };
};

export const detail = async (id: string): Promise<ResponseUserDTO> =>
    ResponseUserSchema.parse(await apiFetch<unknown>(`${BASE}/${id}`));

export const create = async (body: Omit<RequestUserDTO, "status">): Promise<ResponseUserDTO> =>
    ResponseUserSchema.parse(await apiFetch<unknown>(BASE, { method: "POST", json: body }));

export const updateProfile = (
    id: string,
    body: Partial<Pick<RequestUserDTO, "first_name" | "last_name">>,
): Promise<ResponseUserDTO> =>
    apiFetch<unknown>(`${BASE}/${id}/profile`, { method: "PATCH", json: body }).then((value) => ResponseUserSchema.parse(value));

export const changePosition = (
    id: string,
    body: Pick<RequestUserDTO, "position_id">,
): Promise<ResponseUserDTO> =>
    apiFetch<unknown>(`${BASE}/${id}/position`, { method: "PATCH", json: body }).then((value) => ResponseUserSchema.parse(value));

export const changeStatus = (
    id: string,
    body: Pick<RequestUserDTO, "status">,
): Promise<ResponseUserDTO> =>
    apiFetch<unknown>(`${BASE}/${id}/status`, { method: "PATCH", json: body }).then((value) => ResponseUserSchema.parse(value));

export const resetPassword = (id: string, password: string): Promise<{ success: true }> =>
    apiFetch<{ success: true }>(`${BASE}/${id}/reset-password`, {
        method: "POST",
        json: { password },
    });

export const hardDelete = (id: string): Promise<{ message: string }> =>
    apiFetch(`${BASE}/${id}/hard`, { method: "DELETE" });
```

### apps/web/src/features/user/user.queries.ts

```ts
import { queryOptions } from "@tanstack/react-query";
import * as userService from "./user.service";
import type { QueryUserDTO } from "./user.schema";

export const userQueries = {
    list: (params: QueryUserDTO = {}) =>
        queryOptions({
            queryKey: ["user.list", params],
            queryFn: () => userService.list(params),
        }),
    detail: (id: string) =>
        queryOptions({
            queryKey: ["user.detail", id],
            queryFn: () => userService.detail(id),
        }),
};
```

### apps/web/src/features/user/user.position.ts

```ts
import { queryOptions, useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import {
  ResponsePositionOptionSchema,
  type ResponsePositionOptionDTO,
} from "@erp/shared/rbac/position/position-options.schema";

const listPositions = async (): Promise<ResponsePositionOptionDTO[]> => {
  const response: unknown = await apiFetch("/users/position-options");
  return ResponsePositionOptionSchema.array().parse(response);
};

export const positionQueries = {
  options: () =>
    queryOptions({
      queryKey: ["user.position-options"],
      queryFn: listPositions,
      staleTime: 5 * 60 * 1000,
    }),
};

/** Position dropdown options `{ value, label }` for `SelectForm` / `SelectFilter`. */
export function usePositionOptions() {
  const { data, isLoading } = useQuery(positionQueries.options());
  const options = (data ?? []).map((p) => ({
    value: p.id,
    label: `${p.name} (${p.slug})`,
  }));
  return { options, isLoading };
}
```

### apps/web/src/features/user/use.user.ts

```ts
import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { errorAtom, notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { FetchError } from "@/lib/utils/error";
import { useDebounce } from "@/shared/hooks";
import { userQueries } from "./user.queries";
import * as userService from "./user.service";
import type {
    QueryUserDTO,
    ResponseUserDTO,
} from "./user.schema";
import type { RequestUserDTO } from "./user.schema";

// `useSearch` resolves `from` against the route ID (group included);
// `useNavigate` resolves `from` against the fullPath (group stripped).
const ROUTE_ID = "/(application)/user/";
const ROUTE_PATH = "/user/";

// 6.1 READ
export function useUserList(params: QueryUserDTO = {}) {
    return useQuery(userQueries.list(params));
}

export function useUserDetail(id: string) {
    return useQuery(userQueries.detail(id));
}

// 6.2 WRITE — create + update profile
export function useFormUser(id?: string) {
    const setErr = useSetAtom(errorAtom);
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: ["user.list"], type: "all" });

    const create = useMutation<ResponseUserDTO, ApiClientError, Omit<RequestUserDTO, "status">>({
        mutationFn: (body) => userService.create(body),
        onSuccess: () => {
            setNotif({ title: "Tambah User", message: "User berhasil dibuat" });
            invalidate();
        },
        onError: (err) => setErr({ message: err.message }),
    });

    const updateProfile = useMutation<
        ResponseUserDTO,
        ApiClientError,
        Partial<Pick<RequestUserDTO, "first_name" | "last_name">>
    >({
        mutationFn: (body) => {
            if (!id) throw new Error("id required");
            return userService.updateProfile(id, body);
        },
        onSuccess: () => {
            setNotif({ title: "Update Profil", message: "Profil berhasil diperbarui" });
            if (id) qc.invalidateQueries({ queryKey: ["user.detail", id], type: "all" });
            invalidate();
        },
        onError: (err) => setErr({ message: err.message }),
    });

    return { create, updateProfile };
}

// 6.3 ACTION — changePosition, changeStatus, resetPassword, hardDelete
export function useActionUser(id: string) {
    const setErr = useSetAtom(errorAtom);
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => {
        qc.invalidateQueries({ queryKey: ["user.list"], type: "all" });
        qc.invalidateQueries({ queryKey: ["user.detail", id], type: "all" });
    };

    const changePosition = useMutation<
        ResponseUserDTO,
        ApiClientError,
        Pick<RequestUserDTO, "position_id">
    >({
        mutationFn: (body) => userService.changePosition(id, body),
        onSuccess: () => {
            setNotif({ title: "Ganti Posisi", message: "Posisi berhasil diubah" });
            invalidate();
        },
        onError: (err) => setErr({ message: err.message }),
    });

    const changeStatus = useMutation<
        ResponseUserDTO,
        ApiClientError,
        Pick<RequestUserDTO, "status">
    >({
        mutationFn: (body) => userService.changeStatus(id, body),
        onSuccess: () => {
            setNotif({ title: "Ubah Status", message: "Status berhasil diubah" });
            invalidate();
        },
        onError: (err) => setErr({ message: err.message }),
    });

    // Caller generates the temp password, shows it ONCE; intentionally no notif here.
    const resetPassword = useMutation<{ success: true }, ApiClientError, string>({
        mutationFn: (password) => userService.resetPassword(id, password),
        onError: (err) => FetchError(err, setErr),
    });

    const hardDelete = useMutation<{ message: string }, ApiClientError, void>({
        mutationFn: () => userService.hardDelete(id),
        onSuccess: () => {
            setNotif({ title: "Hapus Permanen", message: "User dihapus secara permanen" });
            invalidate();
        },
        onError: (err) => FetchError(err, setErr),
    });

    return { changePosition, changeStatus, resetPassword, hardDelete };
}

// 6.4 TableState — URL state via TanStack Router
export function useUserTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });
    const patch = useCallback(
        (next: Partial<QueryUserDTO>) =>
            navigate({
                from: ROUTE_PATH,
                search: (prev: QueryUserDTO) => ({ ...prev, ...next }),
            }),
        [navigate],
    );

    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    useEffect(() => {
        patch({ search: debouncedSearch || undefined, page: 1 });
    }, [debouncedSearch, patch]);

    const queryParams = useMemo<QueryUserDTO>(
        () => ({
            take: search.take ?? 20,
            page: search.page ?? 1,
            search: search.search,
            position_id: search.position_id,
            status: search.status,
        }),
        [search],
    );

    return {
        search: searchInput,
        setSearch: setSearchInput,
        status: search.status,
        positionId: search.position_id,
        page: search.page ?? 1,
        take: search.take ?? 20,
        queryParams,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
        setStatus: (s?: QueryUserDTO["status"]) => patch({ status: s, page: 1 }),
        setPosition: (pid?: string) => patch({ position_id: pid, page: 1 }),
    };
}

// 6.5 Query-wrapper — bundle list + derived totals for the page consumer
export function useUserQuery(params: QueryUserDTO) {
    const q = useUserList(params);
    return {
        items: q.data?.items ?? [],
        total: q.data?.total ?? 0,
        isLoading: q.isLoading,
        isFetching: q.isFetching,
        isError: q.isError,
    };
}
```

## UI integration and verification

The route guards user:read and prefetches the shared userQueries.list factory.
Create controls require user:create; update controls require user:update;
hard-delete controls require user:delete. Position lookup requires user:read.
List/detail invalidation uses type: "all"; dialogs map server validation through
handleApiFormError. List excludes the actor and developer accounts, while
protected accounts are marked restricted.

```mermaid
sequenceDiagram
    participant Page
    participant Hook
    participant Service
    participant API
    Page->>Hook: authorized submit
    Hook->>Service: shared request DTO
    Service->>API: authenticated request
    API-->>Service: response envelope / error
    Service-->>Hook: parsed response / error
    Hook-->>Page: invalidate queries / form error
```

Real-response integration tests and applicable browser checks remain required
evidence. Generic user pickers use the [master selector](../master/user/frontend-integration.md).

## References

- [Backend contract](README.md)
- [Conventions](../../CONVENTIONS.md)
- [Authentication](../../auth/README.md)
- [Self-service](../me/frontend-integration.md)
- [Postman](../../postman/erp-flamboyan.postman_collection.json)
