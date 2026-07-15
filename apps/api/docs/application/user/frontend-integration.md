# User Management — Frontend Integration

**Kontrak BE→FE** untuk modul User Management: schema, endpoint, service (fungsi terekspor), queryOptions factory, hooks, dan flow Mermaid. **Komponen React/JSX** → `frontend-dev-flow`. **Testing FE** → `frontend-testing`.

**Backend path**: `api/src/modules/application/user/`
**Frontend feature path**: `app/src/features/user/` (schema/service/queries/hooks)
**Endpoint base**: `/api/app/users`
**Status FE**: 🚧 TBD

**Dependencies**:
- Konvensi global: [`docs/CONVENTIONS.md`](../../CONVENTIONS.md) — casing, pagination, date, null semantics.
- BE scope doc: [`./README.md`](./README.md) — Zod schema source, error catalog.
- Auth global: [`docs/auth/README.md`](../../auth/README.md) — PASETO Bearer + 401-refresh (TANPA CSRF).

Modul administrasi akun ERP untuk Developer dan System position: buat, ubah, kelola status, reset password, dan hapus user lain. Seluruh endpoint terproteksi `requireSystem` (token `role === "developer"` ATAU `is_system === true`).

---

## 1. Schema BE (verbatim)

**Source**: `api/src/modules/application/user/user.schema.ts`

SOP Iron Law: schema file hanya ekspor **base schema**. Consumer (route) terapkan `.omit()` / `.pick()` / `.partial()` inline.

### 1.1 `RequestUserSchema` — base schema (semua field request yang mungkin)

```ts
export const RequestUserSchema = z.object({
  email:       z.string({ message: 'Email harus berupa teks' }).email('Format email tidak valid').max(100, 'Email maksimal 100 karakter').transform((v) => v.toLowerCase()),
  password:    z.string({ message: 'Password harus berupa teks' }).min(8, 'Password minimal 8 karakter').max(128, 'Password maksimal 128 karakter').regex(/[A-Z]/, 'Password harus memiliki setidaknya satu huruf besar').regex(/[a-z]/, 'Password harus memiliki setidaknya satu huruf kecil').regex(/[0-9]/, 'Password harus memiliki setidaknya satu angka').regex(/[^A-Za-z0-9]/, 'Password harus memiliki setidaknya satu karakter spesial'),
  position_id: z.string({ message: 'Position ID harus berupa teks' }).uuid('ID posisi tidak valid'),
  first_name:  z.string({ message: 'Nama depan harus berupa teks' }).min(1, 'Nama depan tidak boleh kosong').max(100, 'Nama depan maksimal 100 karakter'),
  last_name:   z.string({ message: 'Nama belakang harus berupa teks' }).max(100, 'Nama belakang maksimal 100 karakter').nullable().optional(),
  status:      z.enum(['ACTIVE', 'PENDING', 'SUSPENDED'], { message: 'Status tidak valid' }),
});
export type RequestUserDTO = z.input<typeof RequestUserSchema>;
```

| Field | Type | Required | Constraint | Error msg |
|---|---|---|---|---|
| `email` | `string` | ✅ | email format, max 100, lowercase | `"Format email tidak valid"` |
| `password` | `string` | ✅ | min 8, max 128, regex spesifik | `"Password minimal 8 karakter"` dll |
| `position_id` | `string` | ✅ | UUID | `"ID posisi tidak valid"` |
| `first_name` | `string` | ✅ | min 1, max 100 | `"Nama depan tidak boleh kosong"` |
| `last_name` | `string \| null` | ❌ | max 100, nullable | `"Nama belakang maksimal 100 karakter"` |
| `status` | `enum` | ✅ | ACTIVE\|PENDING\|SUSPENDED | `"Status tidak valid"` |

**Consumer (route) usage:**

| Endpoint | Schema applied |
|---|---|
| `POST /` | `RequestUserSchema.omit({ status: true })` |
| `PATCH /:id/profile` | `RequestUserSchema.pick({ first_name: true, last_name: true }).partial().refine((d) => Object.keys(d).some((k) => d[k as keyof typeof d] !== undefined), { message: 'Minimal satu field harus diisi' })` |
| `PATCH /:id/position` | `RequestUserSchema.pick({ position_id: true })` |
| `PATCH /:id/status` | `RequestUserSchema.pick({ status: true })` |

### 1.2 `QueryUserSchema`

```ts
export const QueryUserSchema = z.object({
  search:      z.string({ message: 'Pencarian harus berupa teks' }).optional(),
  position_id: z.string({ message: 'Position ID harus berupa teks' }).uuid('ID posisi tidak valid').optional(),
  status:      z.enum(['ACTIVE', 'PENDING', 'SUSPENDED'], { message: 'Status tidak valid' }).optional(),
  page:        z.coerce.number({ message: 'Halaman harus berupa angka' }).int().min(1).default(1).optional(),
  take:        z.coerce.number({ message: 'Jumlah data harus berupa angka' }).int().min(1).max(100).default(20).optional(),
});
export type QueryUserDTO = z.input<typeof QueryUserSchema>;
```

### 1.3 `ParamUserSchema`

```ts
export const ParamUserSchema = z.object({
  id: z.string({ message: 'ID harus berupa teks' }).uuid('ID tidak valid'),
});
export type ParamUserDTO = z.input<typeof ParamUserSchema>;
```

### 1.4 `ResponseUserSchema`

```ts
export const ResponseUserSchema = z.object({
  id:            z.string().uuid(),
  email:         z.string(),
  status:        z.enum(['PENDING', 'ACTIVE', 'SUSPENDED']),
  is_restricted: z.boolean(),
  position:      z.object({ id: z.string().uuid(), name: z.string(), slug: z.string(), is_system: z.boolean() }),
  profile:       z.object({ first_name: z.string(), last_name: z.string().nullable(), photo: z.string().nullable(), phone: z.string().nullable(), whatsapp: z.string().nullable() }),
  created_at:    z.coerce.date(),
  updated_at:    z.coerce.date(),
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

## 2. FE Schema Mirror

**File**: `app/src/features/user/user.schema.ts` 🚧 TBD

SOP Iron Law di FE: satu base schema, consumer terapkan utility type inline.

```ts
import { z } from "zod";

// ─── Request (base schema — consumer apply .omit()/.pick()/.partial()) ───────
export const RequestUserSchema = z.object({
  email:       z.string({ message: 'Email harus berupa teks' }).email('Format email tidak valid').max(100, 'Email maksimal 100 karakter').transform((v) => v.toLowerCase()),
  password:    z.string({ message: 'Password harus berupa teks' }).min(8, 'Password minimal 8 karakter').max(128, 'Password maksimal 128 karakter').regex(/[A-Z]/, 'Password harus memiliki setidaknya satu huruf besar').regex(/[a-z]/, 'Password harus memiliki setidaknya satu huruf kecil').regex(/[0-9]/, 'Password harus memiliki setidaknya satu angka').regex(/[^A-Za-z0-9]/, 'Password harus memiliki setidaknya satu karakter spesial'),
  position_id: z.string({ message: 'Position ID harus berupa teks' }).uuid('ID posisi tidak valid'),
  first_name:  z.string({ message: 'Nama depan harus berupa teks' }).min(1, 'Nama depan tidak boleh kosong').max(100, 'Nama depan maksimal 100 karakter'),
  last_name:   z.string({ message: 'Nama belakang harus berupa teks' }).max(100, 'Nama belakang maksimal 100 karakter').nullable().optional(),
  status:      z.enum(['ACTIVE', 'PENDING', 'SUSPENDED'] as const, { message: 'Status tidak valid' }),
});
export type RequestUserDTO = z.input<typeof RequestUserSchema>;

// ─── Response (mirror BE verbatim — z.coerce.date() untuk field tanggal) ─────
export const ResponseUserSchema = z.object({
  id:            z.string().uuid(),
  email:         z.string(),
  status:        z.enum(['PENDING', 'ACTIVE', 'SUSPENDED'] as const),
  is_restricted: z.boolean(),
  position:      z.object({ id: z.string().uuid(), name: z.string(), slug: z.string(), is_system: z.boolean() }),
  profile:       z.object({ first_name: z.string(), last_name: z.string().nullable(), photo: z.string().nullable(), phone: z.string().nullable(), whatsapp: z.string().nullable() }),
  created_at:    z.coerce.date(),
  updated_at:    z.coerce.date(),
});
export type ResponseUserDTO = z.infer<typeof ResponseUserSchema>;

// ─── Query ────────────────────────────────────────────────────────────────────
export const QueryUserSchema = z.object({
  search:      z.string().optional(),
  position_id: z.string().uuid().optional(),
  status:      z.enum(['ACTIVE', 'PENDING', 'SUSPENDED'] as const).optional(),
  page:        z.coerce.number().int().positive().default(1).optional(),
  take:        z.coerce.number().int().positive().max(100).default(20).optional(),
});
export type QueryUserDTO = z.input<typeof QueryUserSchema>;

```

**Diff vs BE**: empty.

---

## 3. Routing — Endpoint Table

Semua endpoint terproteksi `authenticate` → `requireActive` → `requireSystem`. Path prefix `/api/app/users`.

| # | Method | Path | Body / Query | Body type | Response (status) | Error utama |
|---|---|---|---|---|---|---|
| 1 | GET | `/` | `QueryUserDTO` | — | `{ items: Array<ResponseUserDTO>; total: number; page: number; take: number }` (**200**) | 422 |
| 2 | GET | `/:id` | — | — | `ResponseUserDTO` (**200**) | 404 |
| 3 | POST | `/` | — | `Omit<RequestUserDTO, 'status'>` | `ResponseUserDTO` (**201**) | 409, 422 |
| 4 | PATCH | `/:id/profile` | — | `Partial<Pick<RequestUserDTO, 'first_name'\|'last_name'>>` | `{ id, profile, updated_at }` (**200**) | 403, 404, 422 |
| 5 | PATCH | `/:id/position` | — | `Pick<RequestUserDTO, 'position_id'>` | `{ id, position, updated_at }` (**200**) | 403, 404, 422 |
| 6 | PATCH | `/:id/status` | — | `Pick<RequestUserDTO, 'status'>` | `{ id, status, updated_at }` (**200**) | 403, 404, 422 |
| 7 | POST | `/:id/reset-password` | — | `RequestResetPasswordDTO` (`{ password }`) | `{ success: true }` (**200**) | 403, 404, 422 |
| 8 | PATCH | `/:id/suspend` | — | — | `ResponseUserDTO` (**200**) | 403, 404 |
| 9 | PATCH | `/:id/unsuspend` | — | — | `ResponseUserDTO` (**200**) | 403, 404 |
| 10 | DELETE | `/:id/hard` | — | — | `{ message: string }` (**200**) | 403, 404, 409 |

**Header**: `Authorization: Bearer <accessToken>` (auto-inject via `@/lib/api`). `Content-Type: application/json` (mutasi berbody). **TANPA CSRF**.

---

## 4. Service — FULL CODE

**File**: `app/src/features/user/user.service.ts` 🚧 TBD

```ts
import { apiFetch } from "@/lib/api";
import type {
  RequestUserDTO,
  ResponseUserDTO,
  QueryUserDTO,
} from "./user.schema";

const BASE = "/users";

export const list = (params: QueryUserDTO): Promise<{ items: Array<ResponseUserDTO>; total: number; page: number; take: number }> =>
  apiFetch(BASE, { searchParams: params });

export const detail = (id: string): Promise<ResponseUserDTO> =>
  apiFetch(`${BASE}/${id}`);

export const create = (body: Omit<RequestUserDTO, 'status'>): Promise<ResponseUserDTO> =>
  apiFetch(BASE, { method: "POST", json: body });

export const update = (id: string, body: Partial<Pick<RequestUserDTO, 'first_name' | 'last_name'>>): Promise<{ id: string; profile: { first_name: string; last_name: string | null; photo: string | null; phone: string | null; whatsapp: string | null }; updated_at: string }> =>
  apiFetch(`${BASE}/${id}/profile`, { method: "PATCH", json: body });

export const changePosition = (id: string, body: Pick<RequestUserDTO, 'position_id'>): Promise<{ id: string; position: { id: string; name: string; slug: string }; updated_at: string }> =>
  apiFetch(`${BASE}/${id}/position`, { method: "PATCH", json: body });

export const changeStatus = (id: string, body: Pick<RequestUserDTO, 'status'>): Promise<{ id: string; status: string; updated_at: string }> =>
  apiFetch(`${BASE}/${id}/status`, { method: "PATCH", json: body });

export const resetPassword = (id: string, body: Pick<RequestUserDTO, 'password'>): Promise<{ success: true }> =>
  apiFetch(`${BASE}/${id}/reset-password`, { method: "POST", json: body });

export const suspend = (id: string): Promise<ResponseUserDTO> =>
  apiFetch(`${BASE}/${id}/suspend`, { method: "PATCH" });

export const unsuspend = (id: string): Promise<ResponseUserDTO> =>
  apiFetch(`${BASE}/${id}/unsuspend`, { method: "PATCH" });

export const hardDelete = (id: string): Promise<{ message: string }> =>
  apiFetch(`${BASE}/${id}/hard`, { method: "DELETE" });
```

---

## 5. queryOptions Factory + Route Loader

**File**: `app/src/features/user/user.queries.ts` 🚧 TBD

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

**File**: `app/src/features/user/use.user.ts` 🚧 TBD

```ts
import { useState, useEffect, useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { userQueries } from "./user.queries";
import * as userService from "./user.service";
import type {
  RequestUserDTO,
  ResponseUserDTO,
  QueryUserDTO,
} from "./user.schema";

const ROUTE = "/(application)/user/";

// 6.1 READ
export function useUser(params?: QueryUserDTO, id?: string) {
  const list = useQuery({ ...userQueries.list(params!), enabled: !!params && !id });
  const detail = useQuery({ ...userQueries.detail(id!), enabled: !!id && !params });
  return {
    users: list.data,
    user: detail.data,
    isLoading: list.isLoading || detail.isLoading,
    isError: list.isError || detail.isError,
    isFetching: list.isFetching || detail.isFetching,
  };
}

// 6.2 WRITE — create + update
export function useFormUser() {
  const setNotif = useSetAtom(notificationAtom);
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["user.list"], type: "all" });

  const create = useMutation<ResponseUserDTO, ApiClientError, Omit<RequestUserDTO, 'status'>>({
    mutationKey: ["user", "create"],
    mutationFn: (body) => userService.create(body),
    onSuccess: () => {
      setNotif({ title: "Tambah User", message: "User berhasil dibuat" });
      invalidate();
    },
  });

  const update = useMutation<{ id: string; profile: { first_name: string; last_name: string | null; photo: string | null; phone: string | null; whatsapp: string | null }; updated_at: string }, ApiClientError, { id: string; body: Partial<Pick<RequestUserDTO, 'first_name' | 'last_name'>> }>({
    mutationKey: ["user", "update"],
    mutationFn: ({ id, body }) => userService.update(id, body),
    onSuccess: (_, { id }) => {
      setNotif({ title: "Update Profil", message: "Profil berhasil diperbarui" });
      queryClient.invalidateQueries({ queryKey: ["user.detail", id] });
      invalidate();
    },
  });

  return { create, update };
}

// 6.3 ACTION — changePosition, changeStatus, resetPassword, suspend, unsuspend, hardDelete
export function useActionUser() {
  const setNotif = useSetAtom(notificationAtom);
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["user.list"], type: "all" });

  const changePosition = useMutation<unknown, ApiClientError, { id: string; body: Pick<RequestUserDTO, 'position_id'> }>({
    mutationFn: ({ id, body }) => userService.changePosition(id, body),
    onSuccess: () => { setNotif({ title: "Ganti Posisi", message: "Posisi berhasil diubah" }); invalidate(); },
  });

  const changeStatus = useMutation<unknown, ApiClientError, { id: string; body: Pick<RequestUserDTO, 'status'> }>({
    mutationFn: ({ id, body }) => userService.changeStatus(id, body),
    onSuccess: () => { setNotif({ title: "Ubah Status", message: "Status berhasil diubah" }); invalidate(); },
  });

  const resetPassword = useMutation<{ success: true }, ApiClientError, { id: string; body: Pick<RequestUserDTO, 'password'> }>({
    mutationFn: ({ id, body }) => userService.resetPassword(id, body),
    onSuccess: () => { setNotif({ title: "Reset Password", message: "Password berhasil diubah" }); },
  });

  const suspend = useMutation<unknown, ApiClientError, string>({
    mutationFn: (id) => userService.suspend(id),
    onSuccess: () => { setNotif({ title: "Suspend User", message: "User berhasil di-suspend" }); invalidate(); },
  });

  const unsuspend = useMutation<unknown, ApiClientError, string>({
    mutationFn: (id) => userService.unsuspend(id),
    onSuccess: () => { setNotif({ title: "Unsuspend User", message: "User berhasil diaktifkan kembali" }); invalidate(); },
  });

  const hardDelete = useMutation<unknown, ApiClientError, string>({
    mutationFn: (id) => userService.hardDelete(id),
    onSuccess: () => { setNotif({ title: "Hapus Permanen", message: "User dihapus secara permanen" }); invalidate(); },
  });

  return { changePosition, changeStatus, resetPassword, suspend, unsuspend, hardDelete };
}

// 6.4 TableState — URL state via TanStack Router
export function useUserTableState() {
  const navigate = useNavigate({ from: ROUTE });
  const search = useSearch({ from: ROUTE }) as QueryUserDTO;
  const patch = useCallback(
    (next: Partial<QueryUserDTO>) => navigate({ search: (prev) => ({ ...prev, ...next }) }),
    [navigate],
  );

  const [searchInput, setSearchInput] = useState(search.search ?? "");
  const debouncedSearch = useDebounce(searchInput, 500);
  useEffect(() => { patch({ search: debouncedSearch || undefined, page: 1 }); }, [debouncedSearch]);

  const queryParams = useMemo<QueryUserDTO>(() => ({
    take:        search.take ?? 20,
    page:        search.page ?? 1,
    search:      search.search,
    position_id: search.position_id,
    status:      search.status,
  }), [search]);

  return {
    search: searchInput,
    setSearch: setSearchInput,
    queryParams,
    setPage: (p: number) => patch({ page: p }),
    setPageSize: (t: number) => patch({ take: t, page: 1 }),
    setStatus: (s?: QueryUserDTO['status']) => patch({ status: s, page: 1 }),
    setPosition: (pid?: string) => patch({ position_id: pid, page: 1 }),
  };
}

// 6.5 Query-wrapper — bundling list + tableState untuk page consumer
export function useUserQuery(params: QueryUserDTO) {
  const q = useUser(params);
  return {
    items: q.users?.items ?? [],
    total: q.users?.total ?? 0,
    ...q,
  };
}
```

---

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

    U->>UI: Isi password baru di form + klik "Reset Password"
    UI->>H: resetPassword.mutateAsync({ id, body: { password } })
    H->>S: userService.resetPassword(id, { password })
    S->>BE: POST /:id/reset-password { password } (Bearer)
    BE-->>S: 200 { success: true }
    H-->>UI: setNotif("Password berhasil diubah")
    UI->>U: Admin relay password baru ke user secara out-of-band (chat/telepon)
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

    U->>UI: Klik "Suspend" pada row user ACTIVE
    UI->>H: suspend.mutate(id)
    H->>S: userService.suspend(id)
    S->>BE: PATCH /:id/suspend (Bearer)
    BE-->>S: 200 ResponseUserDTO (status: SUSPENDED)
    H->>H: invalidate ["user.list"]
    H-->>U: setNotif("User berhasil di-suspend")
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

    U->>UI: Klik "Aktifkan Kembali" pada row user SUSPENDED
    UI->>H: unsuspend.mutate(id)
    H->>S: userService.unsuspend(id)
    S->>BE: PATCH /:id/unsuspend (Bearer)
    BE-->>S: 200 ResponseUserDTO (status: ACTIVE)
    H->>H: invalidate ["user.list"]
    H-->>U: setNotif("User berhasil diaktifkan kembali")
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

- **is_restricted**: User dengan posisi Developer/is_system tampil di list dengan `is_restricted: true`. UI wajib disable semua action button untuk row tersebut — mutating endpoint akan return 403.
- **Reset password (sejak 2026-07-09)**: server **tidak lagi** generate/kembalikan password. Admin mengetik password baru sendiri di form (pakai validasi sama seperti create — min 8, huruf besar/kecil, angka, karakter spesial), response cuma `{ success: true }`. UI relay password ke user secara out-of-band — server tidak pernah expose password di response.
- **Token revoke otomatis**: Setelah `changePosition`, `changeStatus`, `resetPassword`, `suspend` — semua sesi aktif user target dicabut. UI tidak perlu handling khusus.
- **Debounce search**: 500ms via `useDebounce`. Search di-sync ke URL.
- **Suspend confirmation**: Wajib ada confirm dialog sebelum `suspend.mutate()` — user kehilangan akses login.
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
- Postman: folder `User Management` di `api/docs/postman/erp-mandalika.postman_collection.json`
