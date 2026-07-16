# User Management — Frontend Integration

**Kontrak BE→FE** untuk modul User Management: schema, endpoint, service (fungsi terekspor), queryOptions factory, hooks, dan flow Mermaid. **Komponen React/JSX** → `frontend-dev-flow`. **Testing FE** → `frontend-testing`.

**Backend path**: `api/src/modules/application/user/`
**Frontend feature path**: `app/src/features/user/` (schema/service/queries/hooks)
**Endpoint base**: `/api/app/users`
**Status FE**: ✅ implemented (`apps/web/src/features/user/` + route `/user`)

**Dependencies**:

- Konvensi global: [`docs/CONVENTIONS.md`](../../CONVENTIONS.md) — casing, pagination, date, null semantics.
- BE scope doc: [`./README.md`](./README.md) — Zod schema source, error catalog.
- Auth global: [`docs/auth/README.md`](../../auth/README.md) — PASETO Bearer + 401-refresh (TANPA CSRF).

Modul administrasi akun ERP untuk Developer dan System position: buat, ubah, kelola status, reset password, dan hapus user lain. Seluruh endpoint terproteksi `requirePerm` (token harus punya permission key `user:read`/`user:create`/`user:update`/`user:delete`).

---

## 1. Schema BE (verbatim)

**Source**: `packages/shared/src/user/user.schema.ts` (`@erp/shared` — BE `api/src/modules/application/user/user.schema.ts` re-export, FE import langsung)

SOP Iron Law: schema file hanya ekspor **base schema**. Consumer (route) terapkan `.omit()` / `.pick()` / `.partial()` inline.

### 1.1 `RequestUserSchema` — base schema (semua field request yang mungkin)

```ts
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
        .min(1, "Nama depan tidak boleh kosong")
        .max(100, "Nama depan maksimal 100 karakter"),
    last_name: z
        .string({ message: "Nama belakang harus berupa teks" })
        .max(100, "Nama belakang maksimal 100 karakter")
        .nullable()
        .optional(),
    status: z.enum(["ACTIVE", "PENDING", "SUSPENDED"], {
        message: "Status tidak valid",
    }),
});
export type RequestUserDTO = z.input<typeof RequestUserSchema>;
```

| Field         | Type             | Required | Constraint                       | Error msg                               |
| ------------- | ---------------- | -------- | -------------------------------- | --------------------------------------- |
| `email`       | `string`         | ✅       | email format, max 100, lowercase | `"Format email tidak valid"`            |
| `password`    | `string`         | ✅       | min 8, max 128, regex spesifik   | `"Password minimal 8 karakter"` dll     |
| `position_id` | `string`         | ✅       | UUID                             | `"ID posisi tidak valid"`               |
| `first_name`  | `string`         | ✅       | min 1, max 100                   | `"Nama depan tidak boleh kosong"`       |
| `last_name`   | `string \| null` | ❌       | max 100, nullable                | `"Nama belakang maksimal 100 karakter"` |
| `status`      | `enum`           | ✅       | ACTIVE\|PENDING\|SUSPENDED       | `"Status tidak valid"`                  |

**Consumer (route) usage:**

| Endpoint              | Schema applied                                                                                                                                                                                           |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /`              | `RequestUserSchema.omit({ status: true })`                                                                                                                                                               |
| `PATCH /:id/profile`  | `RequestUserSchema.pick({ first_name: true, last_name: true }).partial().refine((d) => Object.keys(d).some((k) => d[k as keyof typeof d] !== undefined), { message: 'Minimal satu field harus diisi' })` |
| `PATCH /:id/position` | `RequestUserSchema.pick({ position_id: true })`                                                                                                                                                          |
| `PATCH /:id/status`   | `RequestUserSchema.pick({ status: true })`                                                                                                                                                               |

### 1.2 `QueryUserSchema`

```ts
export const QueryUserSchema = z.object({
    search: z.string({ message: "Pencarian harus berupa teks" }).optional(),
    position_id: z
        .string({ message: "Position ID harus berupa teks" })
        .guid("ID posisi tidak valid")
        .optional(),
    status: z
        .enum(["ACTIVE", "PENDING", "SUSPENDED"], {
            message: "Status tidak valid",
        })
        .optional(),
    page: z.coerce
        .number({ message: "Halaman harus berupa angka" })
        .int()
        .min(1)
        .default(1)
        .optional(),
    take: z.coerce
        .number({ message: "Jumlah data harus berupa angka" })
        .int()
        .min(1)
        .max(100)
        .default(20)
        .optional(),
});
export type QueryUserDTO = z.input<typeof QueryUserSchema>;
```

### 1.3 `ParamUserSchema`

```ts
export const ParamUserSchema = z.object({
    id: z.string({ message: "ID harus berupa teks" }).guid("ID tidak valid"),
});
export type ParamUserDTO = z.input<typeof ParamUserSchema>;
```

### 1.4 `ResponseUserSchema`

```ts
export const ResponseUserSchema = z.object({
    id: z.string().guid(),
    email: z.string(),
    status: z.enum(["PENDING", "ACTIVE", "SUSPENDED"]),
    is_restricted: z.boolean(),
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
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
});
export type ResponseUserDTO = z.infer<typeof ResponseUserSchema>;
```

### 1.5 Enum referensi

```prisma
enum STATUS {
  PENDING
  ACTIVE
  SUSPENDED
}
```

FE import via `@/shared/types` — **jangan duplikasi literal**.

---

## 2. FE Schema — import `@erp/shared` (tanpa mirror)

**File**: `apps/web/src/features/user/user.schema.ts` ✅ implemented

Kontrak hidup di `@erp/shared/user/user.schema` — BE dan FE import file yang sama, drift tidak mungkin terjadi. FE hanya menambah derivation lokal (`.omit()`/`.pick()`/`.extend()`):

```ts
import { z } from "zod";

import {
    RequestUserSchema,
    type RequestUserDTO,
    ResponseUserSchema as SharedResponseUserSchema,
    QueryUserSchema as SharedQueryUserSchema,
} from "@erp/shared/user/user.schema";

export const USER_STATUS = ["PENDING", "ACTIVE", "SUSPENDED"] as const;
export const UserStatusSchema = z.enum(USER_STATUS);
export type UserStatusDTO = z.infer<typeof UserStatusSchema>;

export const STATUS_OPTIONS = USER_STATUS.map((s) => ({ value: s, label: s }));

// Request uses shared schema (email .transform shared wins).
// Re-export so consumers get the same import path.
export { RequestUserSchema };
export type { RequestUserDTO };

export const CreateUserSchema = RequestUserSchema.omit({ status: true });
export type CreateUserDTO = z.input<typeof CreateUserSchema>;

export const UpdateProfileSchema = RequestUserSchema.pick({
    first_name: true,
    last_name: true,
})
    .partial()
    .refine((d) => d.first_name !== undefined || d.last_name !== undefined, {
        message: "Minimal satu field harus diisi",
    });
export type UpdateProfileDTO = z.input<typeof UpdateProfileSchema>;

export const ChangePositionSchema = RequestUserSchema.pick({
    position_id: true,
});
export type ChangePositionDTO = z.input<typeof ChangePositionSchema>;

export const ChangeStatusSchema = RequestUserSchema.pick({ status: true });
export type ChangeStatusDTO = z.input<typeof ChangeStatusSchema>;

// Response overrides status to use the local UserStatusSchema for consistency.
export const ResponseUserSchema = SharedResponseUserSchema.extend({
    status: UserStatusSchema,
});
export type ResponseUserDTO = z.infer<typeof ResponseUserSchema>;

export const ResponseUserListSchema = z.object({
    items: z.array(ResponseUserSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    take: z.number().int().positive(),
    // Echo-back of the request query (BE list SOP) — FE state lives in the URL,
    // so this is informational only.
    query: z.record(z.string(), z.unknown()).optional(),
});
export type ResponseUserListDTO = z.infer<typeof ResponseUserListSchema>;

export const QueryUserSchema = SharedQueryUserSchema.extend({
    status: UserStatusSchema.optional(),
});
export type QueryUserDTO = z.input<typeof QueryUserSchema>;
export type QueryUserOutputDTO = z.infer<typeof QueryUserSchema>;
```

---

## 3. Routing — Endpoint Table

Semua endpoint terproteksi `authenticate` → `requireActive` → `requirePerm(key)`. Path prefix `/api/app/users`.

| #   | Method | Path                  | Body / Query   | Body type                                                  | Response (status)                                                                                             | Error utama   |
| --- | ------ | --------------------- | -------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------- |
| 1   | GET    | `/`                   | `QueryUserDTO` | —                                                          | `{ items: Array<ResponseUserDTO>; total: number; page: number; take: number; query: QueryUserDTO }` (**200**) | 422           |
| 2   | GET    | `/:id`                | —              | —                                                          | `ResponseUserDTO` (**200**)                                                                                   | 404           |
| 3   | POST   | `/`                   | —              | `Omit<RequestUserDTO, 'status'>`                           | `ResponseUserDTO` (**201**)                                                                                   | 409, 422      |
| 4   | PATCH  | `/:id/profile`        | —              | `Partial<Pick<RequestUserDTO, 'first_name'\|'last_name'>>` | `{ id, profile, updated_at }` (**200**)                                                                       | 403, 404, 422 |
| 5   | PATCH  | `/:id/position`       | —              | `Pick<RequestUserDTO, 'position_id'>`                      | `{ id, position, updated_at }` (**200**)                                                                      | 403, 404, 422 |
| 6   | PATCH  | `/:id/status`         | —              | `Pick<RequestUserDTO, 'status'>`                           | `{ id, status, updated_at }` (**200**)                                                                        | 403, 404, 422 |
| 7   | POST   | `/:id/reset-password` | —              | `RequestResetPasswordDTO` (`{ password }`)                 | `{ success: true }` (**200**)                                                                                 | 403, 404, 422 |
| 8   | DELETE | `/:id/hard`           | —              | —                                                          | `{ message: string }` (**200**)                                                                               | 403, 404, 409 |

> Suspend/unsuspend = endpoint #6 `PATCH /:id/status` dengan body `{ "status": "SUSPENDED" }` / `{ "status": "ACTIVE" }`. Endpoint terpisah sudah dihapus.

**Header**: `Authorization: Bearer <accessToken>` (auto-inject via `@/lib/api`). `Content-Type: application/json` (mutasi berbody). **TANPA CSRF**.

---

## 4. Service — FULL CODE

**File**: `apps/web/src/features/user/user.service.ts` ✅ implemented

```ts
import { apiFetch } from "@/lib/api";
import type {
    ChangePositionDTO,
    ChangeStatusDTO,
    CreateUserDTO,
    QueryUserDTO,
    ResponseUserDTO,
    ResponseUserListDTO,
    UpdateProfileDTO,
} from "./user.schema";

const BASE = "/users";

export const list = (params: QueryUserDTO = {}): Promise<ResponseUserListDTO> =>
    apiFetch<ResponseUserListDTO>(BASE, {
        searchParams: {
            search: params.search,
            position_id: params.position_id,
            status: params.status,
            page: params.page as number | undefined,
            take: params.take as number | undefined,
        },
    });

export const detail = (id: string): Promise<ResponseUserDTO> =>
    apiFetch<ResponseUserDTO>(`${BASE}/${id}`);

export const create = (body: CreateUserDTO): Promise<ResponseUserDTO> =>
    apiFetch<ResponseUserDTO>(BASE, { method: "POST", json: body });

export const updateProfile = (
    id: string,
    body: UpdateProfileDTO,
): Promise<Pick<ResponseUserDTO, "id" | "profile"> & { updated_at: string }> =>
    apiFetch(`${BASE}/${id}/profile`, { method: "PATCH", json: body });

export const changePosition = (
    id: string,
    body: ChangePositionDTO,
): Promise<Pick<ResponseUserDTO, "id" | "position"> & { updated_at: string }> =>
    apiFetch(`${BASE}/${id}/position`, { method: "PATCH", json: body });

export const changeStatus = (
    id: string,
    body: ChangeStatusDTO,
): Promise<Pick<ResponseUserDTO, "id" | "status"> & { updated_at: string }> =>
    apiFetch(`${BASE}/${id}/status`, { method: "PATCH", json: body });

export const resetPassword = (
    id: string,
    password: string,
): Promise<{ success: true }> =>
    apiFetch<{ success: true }>(`${BASE}/${id}/reset-password`, {
        method: "POST",
        json: { password },
    });

export const hardDelete = (id: string): Promise<{ message: string }> =>
    apiFetch(`${BASE}/${id}/hard`, { method: "DELETE" });
```

---

## 5. queryOptions Factory + Route Loader

**File**: `apps/web/src/features/user/user.queries.ts` ✅ implemented

```ts
import { queryOptions } from "@tanstack/react-query";
import * as userService from "./user.service";
import type { QueryUserDTO } from "./user.schema";

export const userQueries = {
    list: (params: QueryUserDTO) =>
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

**Route loader** (`app/src/app/(application)/user/index.tsx`):

```ts
import { createFileRoute } from "@tanstack/react-router";
import { userQueries } from "@/features/user/user.queries";
import { QueryUserSchema } from "@/features/user/user.schema";

export const Route = createFileRoute("/(application)/user/")({
    validateSearch: (search) => QueryUserSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(userQueries.list(deps.search)),
    component: UserManagementPage,
});
```

---

## 6. Hooks — 5 Hook Split FULL CODE

**File**: `apps/web/src/features/user/use.user.ts` ✅ implemented

> Error type mutation: `ApiClientError` (`@/lib/api`). `FetchError` helper menerima
> `ApiClientError` dan mem-forward pesan + details ke `errorAtom`.

```ts
import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { errorAtom, notificationAtom } from "@/shared/store";
import { FetchError } from "@/lib/utils/error";
import type { ApiClientError } from "@/lib/api";
import { useDebounce } from "@/shared/hooks";
import { userQueries } from "./user.queries";
import * as userService from "./user.service";
import type {
    ChangePositionDTO,
    ChangeStatusDTO,
    CreateUserDTO,
    QueryUserDTO,
    QueryUserOutputDTO,
    ResponseUserDTO,
    UpdateProfileDTO,
} from "./user.schema";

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
    const invalidate = () => qc.invalidateQueries({ queryKey: ["user.list"] });

    const create = useMutation<ResponseUserDTO, ApiClientError, CreateUserDTO>({
        mutationFn: (body) => userService.create(body),
        onSuccess: () => {
            setNotif({ title: "Tambah User", message: "User berhasil dibuat" });
            invalidate();
        },
        onError: (err) => FetchError(err, setErr),
    });

    const updateProfile = useMutation<
        Pick<ResponseUserDTO, "id" | "profile"> & { updated_at: string },
        ApiClientError,
        UpdateProfileDTO
    >({
        mutationFn: (body) => {
            if (!id) throw new Error("id required");
            return userService.updateProfile(id, body);
        },
        onSuccess: () => {
            setNotif({
                title: "Update Profil",
                message: "Profil berhasil diperbarui",
            });
            if (id) qc.invalidateQueries({ queryKey: ["user.detail", id] });
            invalidate();
        },
        onError: (err) => FetchError(err, setErr),
    });

    return { create, updateProfile };
}

// 6.3 ACTION — changePosition, changeStatus, resetPassword, hardDelete
export function useActionUser(id: string) {
    const setErr = useSetAtom(errorAtom);
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => {
        qc.invalidateQueries({ queryKey: ["user.list"] });
        qc.invalidateQueries({ queryKey: ["user.detail", id] });
    };

    const changePosition = useMutation<
        Pick<ResponseUserDTO, "id" | "position"> & { updated_at: string },
        ApiClientError,
        ChangePositionDTO
    >({
        mutationFn: (body) => userService.changePosition(id, body),
        onSuccess: () => {
            setNotif({
                title: "Ganti Posisi",
                message: "Posisi berhasil diubah",
            });
            invalidate();
        },
        onError: (err) => FetchError(err, setErr),
    });

    const changeStatus = useMutation<
        Pick<ResponseUserDTO, "id" | "status"> & { updated_at: string },
        ApiClientError,
        ChangeStatusDTO
    >({
        mutationFn: (body) => userService.changeStatus(id, body),
        onSuccess: () => {
            setNotif({
                title: "Ubah Status",
                message: "Status berhasil diubah",
            });
            invalidate();
        },
        onError: (err) => FetchError(err, setErr),
    });

    // Caller generates the temp password, shows it ONCE; intentionally no notif here.
    const resetPassword = useMutation<
        { success: true },
        ApiClientError,
        string
    >({
        mutationFn: (password) => userService.resetPassword(id, password),
        onError: (err) => FetchError(err, setErr),
    });

    const hardDelete = useMutation<{ message: string }, ApiClientError, void>({
        mutationFn: () => userService.hardDelete(id),
        onSuccess: () => {
            setNotif({
                title: "Hapus Permanen",
                message: "User dihapus secara permanen",
            });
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
        (next: Partial<QueryUserOutputDTO>) =>
            navigate({
                from: ROUTE_PATH,
                search: (prev: QueryUserOutputDTO) => ({ ...prev, ...next }),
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
        setStatus: (s?: QueryUserOutputDTO["status"]) =>
            patch({ status: s, page: 1 }),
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

## 7. End-to-End Flow per Operasi

> Bearer di-inject otomatis oleh `apiFetch`. 401 (access expired) → refresh sekali → retry. Tidak ada CSRF.

### 7.1 Create User

```mermaid
sequenceDiagram
    autonumber
    actor U as Admin
    participant UI as UI / Form
    participant H as useFormUser
    participant S as userService
    participant BE as Backend

    U->>UI: Submit (email, password, position, nama)
    UI->>H: create.mutateAsync(body)
    H->>S: userService.create(body)
    S->>BE: POST /api/app/users (Bearer)
    BE-->>S: 201 ResponseUserDTO
    H->>H: invalidate ["user.list"]
    H-->>UI: setNotif("User berhasil dibuat")
    UI->>U: Dialog close
```

### 7.2 Update Profil

```mermaid
sequenceDiagram
    autonumber
    actor U as Admin
    participant H as useFormUser
    participant S as userService
    participant BE as Backend

    U->>H: update.mutate({ id, body })
    H->>S: userService.update(id, body)
    S->>BE: PATCH /:id/profile (Bearer)
    BE-->>S: 200 { id, profile, updated_at }
    H->>H: invalidate ["user.detail", id] + ["user.list"]
    H-->>U: setNotif
```

### 7.3 Reset Password

```mermaid
sequenceDiagram
    autonumber
    actor U as Admin
    participant UI as UI
    participant H as useActionUser
    participant S as userService
    participant BE as Backend

    U->>UI: Klik "Reset Password" (confirm dialog)
    UI->>UI: generateTempPassword() — crypto.getRandomValues, prefix "Tmp1!" (memenuhi policy BE)
    UI->>H: resetPassword.mutate(password)
    H->>S: userService.resetPassword(id, password)
    S->>BE: POST /:id/reset-password { password } (Bearer)
    BE-->>S: 200 { success: true }
    H-->>UI: onSuccess → setTempPassword(password)
    UI->>U: Tampilkan temp password SEKALI + tombol copy; state di-wipe saat dialog ditutup
```

### 7.4 Suspend User

```mermaid
sequenceDiagram
    autonumber
    actor U as Admin
    participant UI as UI (Confirm Dialog)
    participant H as useActionUser
    participant S as userService
    participant BE as Backend

    U->>UI: Klik "Suspend" pada row user ACTIVE (confirm dialog)
    UI->>H: changeStatus.mutate({ status: "SUSPENDED" })
    H->>S: userService.changeStatus(id, { status: "SUSPENDED" })
    S->>BE: PATCH /:id/status { status: "SUSPENDED" } (Bearer)
    Note over BE: revoke semua refresh token target
    BE-->>S: 200 { id, status, updated_at }
    H->>H: invalidate ["user.list"] + ["user.detail", id]
    H-->>U: setNotif("Status berhasil diubah")
```

### 7.5 Unsuspend User

```mermaid
sequenceDiagram
    autonumber
    actor U as Admin
    participant UI as UI (Confirm Dialog)
    participant H as useActionUser
    participant S as userService
    participant BE as Backend

    U->>UI: Klik "Aktifkan Kembali" pada row user SUSPENDED (confirm dialog)
    UI->>H: changeStatus.mutate({ status: "ACTIVE" })
    H->>S: userService.changeStatus(id, { status: "ACTIVE" })
    S->>BE: PATCH /:id/status { status: "ACTIVE" } (Bearer)
    BE-->>S: 200 { id, status, updated_at }
    H->>H: invalidate ["user.list"] + ["user.detail", id]
    H-->>U: setNotif("Status berhasil diubah")
```

### 7.6 Hard Delete

```mermaid
sequenceDiagram
    autonumber
    actor U as Admin
    participant UI as UI (Confirm Dialog)
    participant H as useActionUser
    participant S as userService
    participant BE as Backend

    U->>UI: Klik "Hapus Permanen" pada row user SUSPENDED
    UI->>H: hardDelete.mutate(id)
    H->>S: userService.hardDelete(id)
    S->>BE: DELETE /:id/hard (Bearer)
    BE-->>S: 200 { message }
    H->>H: invalidate ["user.list"]
    H-->>U: setNotif("User dihapus secara permanen")
```

---

## 8. Edge Cases & Per-Scope Quirks

- **List exclusion**: `GET /users` TIDAK mengembalikan akun aktor sendiri dan semua akun posisi slug `developer` — filter server-side dari token (`actorId`), bukan query param. UI tidak perlu (dan tidak bisa) menampilkannya.
- **is_restricted**: User posisi `is_system` non-developer tampil di list dengan `is_restricted: true`. UI mengunci seluruh action menu untuk row tersebut (ikon gembok) — mutating endpoint akan return 403.
- **Reset password**: server tidak generate/kembalikan password — body `{ password }` wajib (422 tanpa body), response `{ success: true }`. FE web men-generate temp password client-side (`crypto.getRandomValues`, prefix `Tmp1!` agar lolos policy), kirim sebagai `{ password }`, tampilkan SEKALI dengan tombol copy, lalu wipe dari state saat dialog ditutup. Server tidak pernah meng-expose password di response/log.
- **Token revoke otomatis**: Setelah `changePosition`, `changeStatus` ke `SUSPENDED`, dan `resetPassword` — semua sesi aktif user target dicabut. UI tidak perlu handling khusus.
- **Debounce search**: 500ms via `useDebounce`. Search di-sync ke URL.
- **Suspend confirmation**: Wajib ada confirm dialog sebelum `changeStatus.mutate({ status: "SUSPENDED" })` — user kehilangan akses login. Tidak ada endpoint suspend terpisah.
- **Hard delete (suspend-first)**: Hanya muncul pada user dengan status SUSPENDED. Wajib ada confirm dialog email-typing sebelum `hardDelete.mutate()` — operasi tidak bisa di-undo. User ACTIVE harus di-suspend dulu sebelum bisa dihapus permanen.
- **Position filter**: `position_id` query param — FE bisa pre-load list position dari `/api/app/rbac/positions` untuk dropdown filter.
- **Pagination**: Gunakan `take` (bukan `limit`). Response shape: `{ items, total, page, take }`.
- **Selector vs admin list:** modul ini = manajemen admin (berat, `requireSystem`). User-picker generik → [master/user selector](../master/user/frontend-integration.md) (`useMasterUserSelect`). Jangan pakai `userQueries.list` untuk dropdown.

---

## 9. Cross-link

- BE scope doc: [`./README.md`](./README.md)
- Konvensi global: [`docs/CONVENTIONS.md`](../../CONVENTIONS.md)
- Auth (PASETO Bearer): [`docs/auth/README.md`](../../auth/README.md)
- Self-service `/me`: [`docs/application/me/frontend-integration.md`](../me/frontend-integration.md)
- RBAC positions (untuk dropdown): [`docs/application/rbac/README.md`](../rbac/README.md)
- Postman: folder `User Management` di `api/docs/postman/erp-flamboyan.postman_collection.json`
