# IAM Admin Panel · FE-1A Account Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans untuk task-by-task. Steps pakai checkbox (`- [ ]`).

**Goal:** Surface 11 endpoint `/api/app/iam/account` sebagai admin UI di TanStack Start app. List + detail + CRUD + 7 action dialogs (suspend/activate/reset password/email/soft-delete/restore/hard-delete).

**Architecture:** Modul baru `app/src/features/iam/account/` mengikuti pattern existing (`features/me/`, `features/inventory/fg/`). Schema mirror BE 1:1 (Zod). Service `apiFetch` wrappers. Queries `queryOptions` factory. Hooks 5-way split. Components: list/detail/create page + form + 7 dialog. Routes thin di `app/(application)/iam/account/`. Sidebar nav tambah group "IAM".

**Tech Stack:** TanStack Start (Router + Query), Vite 8, Bun, React 19, Zod, react-hook-form, shadcn/ui. Test: Vitest + RTL + jsdom.

**Spec:** [`../specs/2026-06-10-iam-frontend-admin-panel-design.md`](../specs/2026-06-10-iam-frontend-admin-panel-design.md) §4 FE-1A.

**Backend kontrak:** 11 endpoint `/api/app/iam/account/*` (lihat `api/docs/superpowers/specs/2026-06-10-iam-foundation-design.md` §6.1). PASETO Bearer auth otomatis via `apiFetch`.

---

## File Structure

### CREATE

| Path                                                                 | Responsibility                                           |
| -------------------------------------------------------------------- | -------------------------------------------------------- |
| `app/src/features/iam/account/account.schema.ts`                     | Zod mirror 11 endpoint (Request + Response + Query DTOs) |
| `app/src/features/iam/account/account.service.ts`                    | 11 fungsi `apiFetch`                                     |
| `app/src/features/iam/account/account.queries.ts`                    | `queryOptions` factory (list, detail)                    |
| `app/src/features/iam/account/use.account.ts`                        | 5-way hooks split                                        |
| `app/src/features/iam/account/components/index.tsx`                  | `AccountListPage`                                        |
| `app/src/features/iam/account/components/detail.tsx`                 | `AccountDetailPage`                                      |
| `app/src/features/iam/account/components/table/columns.tsx`          | TanStack Table ColumnDef                                 |
| `app/src/features/iam/account/components/form/create.tsx`            | Create form body                                         |
| `app/src/features/iam/account/components/form/edit.tsx`              | Edit profile+role form body                              |
| `app/src/features/iam/account/components/dialogs/suspend.tsx`        | Suspend dialog                                           |
| `app/src/features/iam/account/components/dialogs/activate.tsx`       | Activate dialog                                          |
| `app/src/features/iam/account/components/dialogs/password-reset.tsx` | Password reset dialog                                    |
| `app/src/features/iam/account/components/dialogs/update-email.tsx`   | Email change dialog                                      |
| `app/src/features/iam/account/components/dialogs/soft-delete.tsx`    | Soft-delete dialog                                       |
| `app/src/features/iam/account/components/dialogs/restore.tsx`        | Restore dialog                                           |
| `app/src/features/iam/account/components/dialogs/hard-delete.tsx`    | Hard-delete dialog (DEV-only)                            |
| `app/src/app/(application)/iam/account/index.tsx`                    | List route                                               |
| `app/src/app/(application)/iam/account/$id/index.tsx`                | Detail route                                             |
| `app/src/app/(application)/iam/account/create.tsx`                   | Create route                                             |

### MODIFY

| Path                                          | Change                                                                                             |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `app/src/components/layout/sidebar.config.ts` | Tambah group "IAM" dengan 4 item (Account active; Role/Permission/Audit disabled atau coming soon) |

---

## Task 1: Branch + Schema (mirror BE 1:1)

**Files:**

- Create: `app/src/features/iam/account/account.schema.ts`

- [ ] **Step 1: Branch**

```bash
cd /Users/flamboyan/Documents/Flamboyan/erp-v1.0.0/app
rtk git checkout -b feat/iam-frontend-fe1a-account
mkdir -p src/features/iam/account/components/{table,form,dialogs}
mkdir -p src/app/\(application\)/iam/account/\$id
```

- [ ] **Step 2: Write account.schema.ts (mirror BE)**

```ts
import { z } from "zod";

export const ACCOUNT_STATUS = ["PENDING", "ACTIVE", "SUSPENDED"] as const;
export const AccountStatusSchema = z.enum(ACCOUNT_STATUS);
export type AccountStatusDTO = z.infer<typeof AccountStatusSchema>;

export const ACCOUNT_SORT_KEYS = [
  "created_at",
  "updated_at",
  "email",
  "first_name",
] as const;

const PasswordSchema = z.string().min(8).max(128);

export const QueryAccountSchema = z.object({
  page: z.number().int().positive().default(1).optional(),
  take: z.number().int().positive().max(500).default(25).optional(),
  search: z.string().trim().min(1).optional(),
  status: AccountStatusSchema.optional(),
  role_slug: z.string().trim().min(1).optional(),
  trash: z.boolean().default(false).optional(),
  sortBy: z.enum(ACCOUNT_SORT_KEYS).default("created_at").optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryAccountDTO = z.input<typeof QueryAccountSchema>;

export const InlineRoleSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  is_system: z.boolean(),
});
export type InlineRoleDTO = z.infer<typeof InlineRoleSchema>;

export const ResponseAccountItemSchema = z.object({
  id: z.string(),
  email: z.string(),
  status: AccountStatusSchema,
  role: InlineRoleSchema,
  first_name: z.string(),
  last_name: z.string().nullable(),
  phone: z.string().nullable(),
  whatsapp: z.string().nullable(),
  photo: z.string().nullable(),
  created_at: z.date(),
  updated_at: z.date(),
  deleted_at: z.date().nullable(),
});
export type ResponseAccountItemDTO = z.infer<typeof ResponseAccountItemSchema>;

export const ResponseAccountListSchema = z.object({
  items: z.array(ResponseAccountItemSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().positive(),
});
export type ResponseAccountListDTO = z.infer<typeof ResponseAccountListSchema>;

export const RequestCreateAccountSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(100),
  password: PasswordSchema,
  role_id: z.string().trim().min(1),
  first_name: z.string().trim().min(1).max(100),
  last_name: z.string().trim().max(100).nullable().optional(),
  phone: z.string().trim().max(50).nullable().optional(),
  whatsapp: z.string().trim().max(50).nullable().optional(),
});
export type RequestCreateAccountDTO = z.input<
  typeof RequestCreateAccountSchema
>;

export const RequestUpdateAccountSchema = z.object({
  role_id: z.string().trim().min(1).optional(),
  first_name: z.string().trim().min(1).max(100).optional(),
  last_name: z.string().trim().max(100).nullable().optional(),
  phone: z.string().trim().max(50).nullable().optional(),
  whatsapp: z.string().trim().max(50).nullable().optional(),
  photo: z.string().trim().nullable().optional(),
});
export type RequestUpdateAccountDTO = z.input<
  typeof RequestUpdateAccountSchema
>;

export const RequestUpdateEmailSchema = z.object({
  new_email: z.string().trim().toLowerCase().email().max(100),
  reason: z.string().trim().max(500).optional(),
});
export type RequestUpdateEmailDTO = z.input<typeof RequestUpdateEmailSchema>;

export const RequestPasswordResetSchema = z.object({
  new_password: PasswordSchema,
  reason: z.string().trim().max(500).optional(),
});
export type RequestPasswordResetDTO = z.input<
  typeof RequestPasswordResetSchema
>;

export const RequestSuspendSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});
export type RequestSuspendDTO = z.input<typeof RequestSuspendSchema>;

export const RequestHardDeleteSchema = z.object({
  confirm_email: z.string().trim().toLowerCase().email().max(100),
  reason: z.string().trim().min(1).max(500),
});
export type RequestHardDeleteDTO = z.input<typeof RequestHardDeleteSchema>;
```

- [ ] **Step 3: Typecheck + commit**

```bash
rtk bun run build 2>&1 | grep -E "error|Error" || echo "build clean"
rtk git add src/features/iam/
rtk git commit -m "feat(iam-fe): add account.schema.ts (mirror BE 11 endpoint)"
```

---

## Task 2: Service (apiFetch 11 functions)

**Files:**

- Create: `app/src/features/iam/account/account.service.ts`

- [ ] **Step 1: Write service**

```ts
import { apiFetch } from "@/lib/api";
import type {
  QueryAccountDTO,
  RequestCreateAccountDTO,
  RequestHardDeleteDTO,
  RequestPasswordResetDTO,
  RequestSuspendDTO,
  RequestUpdateAccountDTO,
  RequestUpdateEmailDTO,
  ResponseAccountItemDTO,
  ResponseAccountListDTO,
} from "./account.schema";

const toQS = (q: QueryAccountDTO): string => {
  const params = new URLSearchParams();
  if (q.page !== undefined) params.set("page", String(q.page));
  if (q.take !== undefined) params.set("take", String(q.take));
  if (q.search) params.set("search", q.search);
  if (q.status) params.set("status", q.status);
  if (q.role_slug) params.set("role_slug", q.role_slug);
  if (q.trash) params.set("trash", "true");
  if (q.sortBy) params.set("sortBy", q.sortBy);
  if (q.sortOrder) params.set("sortOrder", q.sortOrder);
  return params.toString();
};

export const list = (
  q: QueryAccountDTO = {},
): Promise<ResponseAccountListDTO> => {
  const qs = toQS(q);
  return apiFetch<ResponseAccountListDTO>(`/iam/account${qs ? `?${qs}` : ""}`);
};

export const detail = (
  id: string,
  trash = false,
): Promise<ResponseAccountItemDTO> =>
  apiFetch<ResponseAccountItemDTO>(
    `/iam/account/${id}${trash ? "?trash=true" : ""}`,
  );

export const create = (
  body: RequestCreateAccountDTO,
): Promise<ResponseAccountItemDTO> =>
  apiFetch<ResponseAccountItemDTO>("/iam/account", {
    method: "POST",
    json: body,
  });

export const update = (
  id: string,
  body: RequestUpdateAccountDTO,
): Promise<ResponseAccountItemDTO> =>
  apiFetch<ResponseAccountItemDTO>(`/iam/account/${id}`, {
    method: "PATCH",
    json: body,
  });

export const updateEmail = (
  id: string,
  body: RequestUpdateEmailDTO,
): Promise<ResponseAccountItemDTO> =>
  apiFetch<ResponseAccountItemDTO>(`/iam/account/${id}/email`, {
    method: "PATCH",
    json: body,
  });

export const passwordReset = (
  id: string,
  body: RequestPasswordResetDTO,
): Promise<{ ok: true; email: string }> =>
  apiFetch(`/iam/account/${id}/password-reset`, { method: "POST", json: body });

export const suspend = (
  id: string,
  body: RequestSuspendDTO = {},
): Promise<ResponseAccountItemDTO> =>
  apiFetch<ResponseAccountItemDTO>(`/iam/account/${id}/suspend`, {
    method: "POST",
    json: body,
  });

export const activate = (id: string): Promise<ResponseAccountItemDTO> =>
  apiFetch<ResponseAccountItemDTO>(`/iam/account/${id}/activate`, {
    method: "POST",
    json: {},
  });

export const softDelete = (id: string): Promise<ResponseAccountItemDTO> =>
  apiFetch<ResponseAccountItemDTO>(`/iam/account/${id}`, { method: "DELETE" });

export const restore = (id: string): Promise<ResponseAccountItemDTO> =>
  apiFetch<ResponseAccountItemDTO>(`/iam/account/${id}/restore`, {
    method: "POST",
    json: {},
  });

export const hardDelete = (
  id: string,
  body: RequestHardDeleteDTO,
): Promise<void> =>
  apiFetch<void>(`/iam/account/${id}/hard-delete`, {
    method: "DELETE",
    json: body,
  });
```

- [ ] **Step 2: Commit**

```bash
rtk git add src/features/iam/
rtk git commit -m "feat(iam-fe): add account.service.ts (11 apiFetch wrappers)"
```

---

## Task 3: Queries factory + Hooks (5-way split)

**Files:**

- Create: `app/src/features/iam/account/account.queries.ts`
- Create: `app/src/features/iam/account/use.account.ts`

- [ ] **Step 1: Write queries**

```ts
import { queryOptions } from "@tanstack/react-query";
import * as accountService from "./account.service";
import type { QueryAccountDTO } from "./account.schema";

export const accountQueries = {
  list: (params: QueryAccountDTO = {}) =>
    queryOptions({
      queryKey: ["iam", "account", "list", params],
      queryFn: () => accountService.list(params),
    }),
  detail: (id: string, trash = false) =>
    queryOptions({
      queryKey: ["iam", "account", "detail", id, trash],
      queryFn: () => accountService.detail(id, trash),
    }),
};
```

- [ ] **Step 2: Write hooks**

```ts
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { errorAtom, notificationAtom } from "@/shared/store";
import { FetchError, type ResponseError } from "@/lib/utils/error";
import * as accountService from "./account.service";
import { accountQueries } from "./account.queries";
import type {
  QueryAccountDTO,
  RequestCreateAccountDTO,
  RequestHardDeleteDTO,
  RequestPasswordResetDTO,
  RequestSuspendDTO,
  RequestUpdateAccountDTO,
  RequestUpdateEmailDTO,
  ResponseAccountItemDTO,
  ResponseAccountListDTO,
} from "./account.schema";

// READ
export function useAccountList(params: QueryAccountDTO = {}) {
  return useQuery(accountQueries.list(params));
}

export function useAccountDetail(id: string, trash = false) {
  return useQuery(accountQueries.detail(id, trash));
}

// WRITE
export function useFormAccount(id?: string) {
  const setErr = useSetAtom(errorAtom);
  const setNotif = useSetAtom(notificationAtom);
  const qc = useQueryClient();

  const create = useMutation<
    ResponseAccountItemDTO,
    ResponseError,
    RequestCreateAccountDTO
  >({
    mutationFn: (body) => accountService.create(body),
    onSuccess: () => {
      setNotif({ title: "Akun Dibuat", message: "Akun baru berhasil dibuat" });
      qc.invalidateQueries({ queryKey: ["iam", "account"] });
    },
    onError: (err) => FetchError(err, setErr),
  });

  const update = useMutation<
    ResponseAccountItemDTO,
    ResponseError,
    RequestUpdateAccountDTO
  >({
    mutationFn: (body) => {
      if (!id) throw new Error("id required");
      return accountService.update(id, body);
    },
    onSuccess: () => {
      setNotif({
        title: "Akun Diperbarui",
        message: "Profil/role berhasil diupdate",
      });
      qc.invalidateQueries({ queryKey: ["iam", "account"] });
    },
    onError: (err) => FetchError(err, setErr),
  });

  const updateEmail = useMutation<
    ResponseAccountItemDTO,
    ResponseError,
    RequestUpdateEmailDTO
  >({
    mutationFn: (body) => {
      if (!id) throw new Error("id required");
      return accountService.updateEmail(id, body);
    },
    onSuccess: () => {
      setNotif({ title: "Email Diubah", message: "User akan logout otomatis" });
      qc.invalidateQueries({ queryKey: ["iam", "account"] });
    },
    onError: (err) => FetchError(err, setErr),
  });

  const passwordReset = useMutation<
    { ok: true; email: string },
    ResponseError,
    RequestPasswordResetDTO
  >({
    mutationFn: (body) => {
      if (!id) throw new Error("id required");
      return accountService.passwordReset(id, body);
    },
    onSuccess: () => {
      setNotif({
        title: "Password Direset",
        message: "Komunikasikan password baru ke user manual",
      });
      qc.invalidateQueries({ queryKey: ["iam", "account"] });
    },
    onError: (err) => FetchError(err, setErr),
  });

  return { create, update, updateEmail, passwordReset };
}

// ACTION (status + lifecycle)
export function useActionAccount(id: string) {
  const setErr = useSetAtom(errorAtom);
  const setNotif = useSetAtom(notificationAtom);
  const qc = useQueryClient();

  const invalidate = () =>
    qc.invalidateQueries({ queryKey: ["iam", "account"] });

  const suspend = useMutation<
    ResponseAccountItemDTO,
    ResponseError,
    RequestSuspendDTO
  >({
    mutationFn: (body) => accountService.suspend(id, body),
    onSuccess: () => {
      setNotif({ title: "Akun Disuspend", message: "Refresh token dicabut" });
      invalidate();
    },
    onError: (err) => FetchError(err, setErr),
  });

  const activate = useMutation<ResponseAccountItemDTO, ResponseError, void>({
    mutationFn: () => accountService.activate(id),
    onSuccess: () => {
      setNotif({ title: "Akun Diaktifkan", message: "Status: ACTIVE" });
      invalidate();
    },
    onError: (err) => FetchError(err, setErr),
  });

  const softDelete = useMutation<ResponseAccountItemDTO, ResponseError, void>({
    mutationFn: () => accountService.softDelete(id),
    onSuccess: () => {
      setNotif({ title: "Akun Dihapus", message: "Akun masuk trash" });
      invalidate();
    },
    onError: (err) => FetchError(err, setErr),
  });

  const restore = useMutation<ResponseAccountItemDTO, ResponseError, void>({
    mutationFn: () => accountService.restore(id),
    onSuccess: () => {
      setNotif({ title: "Akun Dipulihkan", message: "Status: ACTIVE" });
      invalidate();
    },
    onError: (err) => FetchError(err, setErr),
  });

  const hardDelete = useMutation<void, ResponseError, RequestHardDeleteDTO>({
    mutationFn: (body) => accountService.hardDelete(id, body),
    onSuccess: () => {
      setNotif({
        title: "Akun Dihapus Permanen",
        message: "Audit log tetap tersimpan",
      });
      invalidate();
    },
    onError: (err) => FetchError(err, setErr),
  });

  return { suspend, activate, softDelete, restore, hardDelete };
}

// QueryWrapper untuk loader prefetch
export function loadAccountList(
  params: QueryAccountDTO = {},
): Promise<ResponseAccountListDTO> {
  return accountService.list(params);
}
```

- [ ] **Step 2: Commit**

```bash
rtk git add src/features/iam/
rtk git commit -m "feat(iam-fe): add account.queries + use.account hooks"
```

---

## Task 4: Sidebar nav — add "IAM" group

**Files:**

- Modify: `app/src/components/layout/sidebar.config.ts`

- [ ] **Step 1: Add IAM group**

Tambah import `UserCog, Users, Key, Eye` dari lucide-react. Insert ke `SIDEBAR_GROUPS`:

```ts
{
    label: "Administrasi",
    items: [
        {
            title: "IAM",
            icon: UserCog,
            items: [
                { label: "MANAJEMEN" },
                { title: "Akun User", url: "/iam/account", icon: Users },
                { title: "Role", url: "/iam/role", icon: Key },
                { title: "Permission", url: "/iam/permission", icon: Key },
                { title: "Audit Log", url: "/iam/audit", icon: Eye },
            ],
        },
    ],
},
```

- [ ] **Step 2: Commit**

```bash
rtk git add src/components/layout/sidebar.config.ts
rtk git commit -m "feat(iam-fe): add IAM group to sidebar nav"
```

---

## Task 5: Table columns + List page + Route

**Files:**

- Create: `app/src/features/iam/account/components/table/columns.tsx`
- Create: `app/src/features/iam/account/components/index.tsx`
- Create: `app/src/app/(application)/iam/account/index.tsx`

- [ ] **Step 1: Columns**

Pakai pattern dari `features/inventory/fg/components/table/columns.tsx`. Columns: email, first_name+last_name, role.name (badge), status (badge), created_at, actions (dropdown). See spec §4 FE-1A for buttons.

- [ ] **Step 2: List page component**

`AccountListPage`: heading "Akun User", filter bar (status select, role select, search debounced, trash toggle), table, create button, pagination.

- [ ] **Step 3: Route**

```tsx
import { createFileRoute } from "@tanstack/react-router";
import { accountQueries } from "@/features/iam/account/account.queries";
import { AccountListPage } from "@/features/iam/account/components";

export const Route = createFileRoute("/(application)/iam/account/")({
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(accountQueries.list()),
  component: AccountListPage,
});
```

- [ ] **Step 4: Run dev + manual test**

```bash
rtk bun run dev
# Browser: http://localhost:3001/iam/account
# Verify list renders with baseline ADMIN + 5 baseline roles' members (if any)
```

- [ ] **Step 5: Commit**

```bash
rtk git add src/features/iam/ src/app/
rtk git commit -m "feat(iam-fe): add account list page + route + sidebar"
```

---

## Task 6: Detail page + Route

**Files:**

- Create: `app/src/features/iam/account/components/detail.tsx`
- Create: `app/src/app/(application)/iam/account/$id/index.tsx`

- [ ] **Step 1: Detail component**

Card layout: profile (first_name, last_name, photo, phone, whatsapp, email), role badge, status badge, created_at. Action buttons (jika status ACTIVE: suspend; jika SUSPENDED: activate; soft-delete; if `?trash=true`: restore + hard-delete dev-only).

- [ ] **Step 2: Route**

```tsx
import { createFileRoute } from "@tanstack/react-router";
import { accountQueries } from "@/features/iam/account/account.queries";
import { AccountDetailPage } from "@/features/iam/account/components/detail";

export const Route = createFileRoute("/(application)/iam/account/$id/")({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(accountQueries.detail(params.id)),
  component: AccountDetailPage,
});
```

- [ ] **Step 3: Commit**

```bash
rtk git add src/features/iam/ src/app/
rtk git commit -m "feat(iam-fe): add account detail page + route"
```

---

## Task 7: Create form + Route

**Files:**

- Create: `app/src/features/iam/account/components/form/create.tsx`
- Create: `app/src/app/(application)/iam/account/create.tsx`

- [ ] **Step 1: Create form**

Pakai `<Form methods={form}>` dari `@/components/ui/form/main.tsx`. Fields: email, password, role_id (select dari `useRoleList` — pakai existing master/account picker dulu sampai FE-1B), first_name, last_name, phone, whatsapp. `useFormAccount().create.mutate(...)` di submit. Navigate ke list pada success.

- [ ] **Step 2: Route**

```tsx
import { createFileRoute } from "@tanstack/react-router";
import { AccountCreatePage } from "@/features/iam/account/components/form/create";

export const Route = createFileRoute("/(application)/iam/account/create")({
  component: AccountCreatePage,
});
```

- [ ] **Step 3: Commit**

```bash
rtk git add src/features/iam/ src/app/
rtk git commit -m "feat(iam-fe): add account create page + form"
```

---

## Task 8: Edit dialog (profile + role)

**Files:**

- Create: `app/src/features/iam/account/components/form/edit.tsx`

- [ ] **Step 1: Edit dialog**

Dialog wrapper berisi form: role_id select, first_name, last_name, phone, whatsapp, photo. Submit pakai `useFormAccount(id).update.mutate(...)`. Open/close props.

- [ ] **Step 2: Wire into detail page**

Detail page: tombol "Edit" → open dialog.

- [ ] **Step 3: Commit**

```bash
rtk git add src/features/iam/
rtk git commit -m "feat(iam-fe): add account edit dialog (profile + role)"
```

---

## Task 9: Action dialogs (suspend, activate, password-reset, update-email)

**Files:**

- Create 4 dialog files: `suspend.tsx`, `activate.tsx`, `password-reset.tsx`, `update-email.tsx`

- [ ] **Step 1: Suspend dialog**

Konfirmasi dialog dengan optional textarea "Alasan". Submit `useActionAccount(id).suspend.mutate({ reason })`.

- [ ] **Step 2: Activate dialog**

Konfirmasi simple. Submit `useActionAccount(id).activate.mutate()`.

- [ ] **Step 3: Password reset dialog**

Input `new_password` (min 8) + optional `reason`. Submit show password baru di toast sekali, instruct admin komunikasikan manual.

- [ ] **Step 4: Update email dialog**

Input `new_email` + optional `reason`. Warning bahwa user akan logout. Submit `useFormAccount(id).updateEmail.mutate(...)`.

- [ ] **Step 5: Wire into detail page**

Detail page action buttons → open dialog respective.

- [ ] **Step 6: Commit**

```bash
rtk git add src/features/iam/
rtk git commit -m "feat(iam-fe): add suspend/activate/password-reset/email dialogs"
```

---

## Task 10: Lifecycle dialogs (soft-delete, restore, hard-delete DEV-only)

**Files:**

- Create 3 dialog files: `soft-delete.tsx`, `restore.tsx`, `hard-delete.tsx`

- [ ] **Step 1: Soft-delete dialog**

Konfirmasi dialog. Submit `useActionAccount(id).softDelete.mutate()`. Navigate to list (trash mode).

- [ ] **Step 2: Restore dialog**

Konfirmasi. Submit `useActionAccount(id).restore.mutate()`.

- [ ] **Step 3: Hard-delete dialog (DEV-only)**

Cek `useAuth().user.role === "DEVELOPER"` — hide tombol untuk non-DEV. Input: ketik `confirm_email` exact match + `reason` mandatory min 1. Submit `useActionAccount(id).hardDelete.mutate({ confirm_email, reason })`. Strong warning UI.

- [ ] **Step 4: Wire into detail page**

Trash mode: show Restore + Hard-Delete (DEV-only). Normal: show Soft-Delete.

- [ ] **Step 5: Commit**

```bash
rtk git add src/features/iam/
rtk git commit -m "feat(iam-fe): add soft-delete + restore + hard-delete (DEV-only) dialogs"
```

---

## Task 11: Tests (smoke + critical paths)

**Files:**

- Create: `app/src/features/iam/account/components/__tests__/account.test.tsx`

- [ ] **Step 1: Smoke test list page render**

Mock `accountService.list` → return 2 items. Render `<AccountListPage />` dengan QueryClientProvider. Assert email + status visible.

- [ ] **Step 2: Test suspend dialog flow**

Mock service. Click suspend button → dialog opens → fill reason → confirm. Assert mutation called dengan correct args.

- [ ] **Step 3: Test hard-delete confirm_email validation**

Render dialog. Type wrong email → submit button disabled atau validation error. Type correct email → enabled.

- [ ] **Step 4: Run tests + commit**

```bash
rtk bun run test src/features/iam/
rtk git add src/features/iam/
rtk git commit -m "test(iam-fe): add smoke + critical path tests for account"
```

---

## Task 12: Final verification + finishing

- [ ] **Step 1: Type check (vite build)**

```bash
rtk bun run build 2>&1 | tail -5
```

Expected: build success.

- [ ] **Step 2: Test full suite**

```bash
rtk bun run test
```

Expected: pass.

- [ ] **Step 3: Manual smoke test (dev server)**

```bash
rtk bun run dev
# Test 11 endpoint via UI: list, detail, create, edit, suspend, activate, password reset, email change, soft delete, restore, hard delete (as DEV)
```

- [ ] **Step 4: Update memory**

Add `iam-fe1a-state.md` to auto-memory noting completion.

- [ ] **Step 5: Finishing branch (merge or PR)**

Ikut superpowers:finishing-a-development-branch.

---

## Verification Checklist (DoD untuk FE-1A)

- [ ] Modul `features/iam/account/` punya 4 layer (schema, service, queries, hooks)
- [ ] 11 endpoint BE terbungkus 11 service function
- [ ] 5-way hooks split lengkap (READ, WRITE, ACTION, TableState (deferred), QueryWrapper)
- [ ] Route `/iam/account` + `/iam/account/$id` + `/iam/account/create` hidup
- [ ] Sidebar nav "IAM" group dengan 4 item (Account active)
- [ ] 7 dialog komponen (suspend, activate, password-reset, update-email, soft-delete, restore, hard-delete)
- [ ] Hard-delete dialog hide untuk non-DEV role
- [ ] Tests smoke + critical path pass
- [ ] Manual smoke test 11 endpoint via UI
- [ ] `bun run build` success
- [ ] Tidak ada `any` / dead code (Code Hygiene SOP)
