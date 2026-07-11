# IAM Admin Panel — Frontend Design Spec

**Date:** 2026-06-10
**Author:** brainstorming session (lanjutan IAM Foundation BE selesai)
**Status:** Draft
**Related specs:** [`../../../../api/docs/superpowers/specs/2026-06-10-iam-foundation-design.md`](../../../../api/docs/superpowers/specs/2026-06-10-iam-foundation-design.md)

---

## 1. Context

Backend IAM Foundation (BE-1+BE-2+BE-3) selesai, 21 endpoint live di `/api/app/iam/{account,role,permission,audit}`. Admin masih kelola user via API langsung (Postman/curl). Spec ini mendefinisikan FE admin panel di TanStack Start untuk surface 21 endpoint sebagai UI.

## 2. Module Map

Mirror struktur backend, ikut `frontend-dev-flow` SOP.

```
app/src/
├── app/(application)/iam/
│   ├── account/
│   │   ├── index.tsx              list page
│   │   ├── $id/index.tsx          detail page
│   │   └── create.tsx             create page
│   ├── role/
│   │   ├── index.tsx
│   │   └── $id/index.tsx
│   ├── permission/
│   │   └── index.tsx
│   └── audit/
│       └── index.tsx
└── features/iam/
    ├── account/
    │   ├── account.schema.ts      Zod mirror BE 1:1
    │   ├── account.service.ts     apiFetch wrappers (12 fungsi: list, detail, create, update, updateEmail, passwordReset, suspend, activate, softDelete, restore, hardDelete)
    │   ├── account.queries.ts     queryOptions (list, detail)
    │   ├── use.account.ts         hooks (5-way split)
    │   └── components/{index, detail, table/columns, form/{create,edit,dialog}, dialogs/{suspend,activate,reset-password,update-email,delete-confirm,hard-delete}}
    ├── role/
    │   ├── role.schema.ts
    │   ├── role.service.ts
    │   ├── role.queries.ts
    │   ├── use.role.ts
    │   └── components/{index, detail, table/columns, form/{create,edit,dialog}, permission-picker}
    ├── permission/
    │   ├── permission.schema.ts
    │   ├── permission.service.ts
    │   ├── permission.queries.ts
    │   ├── use.permission.ts
    │   └── components/{index, table/columns, form/{create,edit,dialog}}
    └── audit/
        ├── audit.schema.ts
        ├── audit.service.ts
        ├── audit.queries.ts
        ├── use.audit.ts
        └── components/{index, table/columns, filter-bar, detail-drawer}
```

Sidebar: tambah group "IAM" dengan 4 item (Account, Role, Permission, Audit Log).

## 3. Auth & Gating

- Existing PASETO Bearer flow via `apiFetch`. 401-refresh otomatis.
- Route group `(application)` sudah auth-guarded via existing `route.tsx`.
- Per-route gate: belum perlu FE-level RBAC check; BE return 403 kalau perm tidak match → `apiFetch` throw `ApiClientError(403)` → `handleApiFormError` tampilkan toast "Akses ditolak".
- FE bisa baca `useAuth().user.permissions` (sudah ada) untuk hide/disable button — tapi tetap server-side enforced.

## 4. Phasing

4 sub-phase berurutan, masing-masing satu PR.

### FE-1A · Account (kompleks — 11 endpoint)

Surface 11 endpoint admin account. Termasuk multiple dialog flows (suspend, activate, reset password, update email, soft delete, restore, hard delete DEV-only). List dengan filter status/role/trash. Sidebar nav "IAM > Account".

**Komponen:**
- `AccountListPage` — table + filter + pagination + create button
- `AccountDetailPage` — profile card + role display + action buttons (per perm)
- `AccountCreateForm` — full create
- `AccountEditDialog` — edit profile+role inline
- Dialog: `SuspendDialog`, `ActivateDialog`, `PasswordResetDialog`, `EmailChangeDialog`, `SoftDeleteDialog`, `RestoreDialog`, `HardDeleteDialog` (DEV-only, ketik email confirm)
- Trash mode: tab/toggle trash=true vs default

### FE-1B · Role (medium — 5 endpoint)

List role + detail dengan permission inline + member_count. Create/edit with permission picker (multi-select grouped by module prefix). Delete dengan handling 409 members list.

**Komponen:**
- `RoleListPage`, `RoleDetailPage`, `RoleCreateForm`, `RoleEditForm`, `PermissionPicker` (grouped multi-select)

### FE-1C · Permission (small — 4 endpoint)

List permission dengan filter module/is_system/search. Create custom permission (key regex client-side). Edit description only. Delete (handle 403 system, 409 in_use).

**Komponen:**
- `PermissionListPage`, `PermissionCreateForm`, `PermissionEditDialog`

### FE-1D · Audit Log (small — 1 endpoint)

Filterable log viewer: filter by actor, target type+id, action, date range. Detail drawer untuk lihat before/after JSON diff. Read-only.

**Komponen:**
- `AuditListPage`, `AuditFilterBar`, `AuditDetailDrawer`

## 5. Convention Notes

- Schema mirror BE 1:1: copy Zod chain verbatim dari BE schema, ganti `z.coerce.date()` dimana date string parsing perlu di FE.
- Service: fungsi terekspor `apiFetch<ResponseDTO>("/iam/account", ...)`.
- queries.ts: `queryOptions` factory, queryKey `["iam", "account", "list", params]`.
- Hooks: 5-way split sesuai `frontend-query-hooks`.
- Form: pakai `<Form methods={form}>` dari `@/components/ui/form/main.tsx`.
- Error 403/404/409/422 handle via `handleApiFormError` (toast + form errors).
- Bulk actions: defer ke v2.

## 6. Out-of-scope

- Multi-tenant (defer)
- Real-time updates via WebSocket (defer)
- Export audit log CSV (defer; nice-to-have)
- Avatar upload di create form (gunakan field photo URL untuk now)
- Permission inheritance UI (foundation flat role catalog)

## 7. Phasing Strategy

User pilih: **4 sub-phase per sub-modul**. Order: FE-1A (account, paling kritis) → FE-1B (role) → FE-1C (permission) → FE-1D (audit). Sidebar nav "IAM" group ditambah di FE-1A dengan semua 4 item (Role/Permission/Audit links disable atau "Coming Soon" sampai phase masing-masing).
