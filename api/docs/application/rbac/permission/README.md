# Scope: Permission

**Base path:** `/api/app/rbac/permissions`
**Source:** `api/src/modules/application/rbac/permission/`
**Tests:** `api/src/test/rbac/permission.route.test.ts`
**Prisma model:** — (tidak ada tabel Permission; keys didefinisikan di `src/lib/permissions.ts`)
**Status:** 🚧 Implementasi pending

Read-only scope. Expose daftar permission key yang tersedia (developer-defined) ke frontend — dipakai UI permission manager saat admin meng-assign permissions ke Position.

**Tidak ada operasi tulis di scope ini.** Permission key lifecycle = developer tambah di `src/lib/permissions.ts` → deploy → tersedia di API.

### Out of scope
- Assign permission ke Position → [`position/`](../position/README.md) (`PUT /positions/:id/permissions`)
- Definisi permission key → `src/lib/permissions.ts` (developer-controlled)

---

## 1. Scope & Fitur

| Fitur | Endpoint | Permission |
|---|---|---|
| List available permission keys | `GET /permissions` | `system:position:manage` |

---

## 2. Arsitektur & Flow

```
permission.route.ts
  ├── authenticate
  ├── requirePerm('system:position:manage')
  └── permission.controller.ts
        └── getAllPermissions() dari src/lib/permissions.ts
              (zero DB — pure in-memory)
```

### Flow

```mermaid
sequenceDiagram
    participant Admin
    participant Route
    participant Controller
    participant Lib

    Admin->>Route: GET /permissions
    Route->>Route: authenticate + requirePerm()
    Route->>Controller: listPermissions(c)
    Controller->>Lib: getAllPermissions()
    Lib-->>Controller: Array<{ key, description, module }>
    Controller-->>Admin: 200 { data: [...] }
```

**Zero DB query.** Response stabil antar request; berubah hanya saat deploy baru.

---

## 3. DTO / Schema

```typescript
// permission/permission.schema.ts (minimal — response only)

export const ResponsePermissionItemSchema = z.object({
  key:         z.string(),
  description: z.string(),
  module:      z.string(),
});

export const ResponsePermissionSchema = z.object({
  data: z.array(ResponsePermissionItemSchema),
});
export type ResponsePermissionItemDTO = z.infer<typeof ResponsePermissionItemSchema>;
export type ResponsePermissionDTO = z.infer<typeof ResponsePermissionSchema>;
```

**Response:**

```typescript
{
  data: Array<{
    key:         string;  // e.g. "inventory:view"
    description: string;  // e.g. "Lihat data inventory"
    module:      string;  // e.g. "INVENTORY"
  }>
}
```

Tidak ada request body, tidak ada query params, tidak ada pagination — list kecil, statis.

---

## 4. Routing

| Method | Path | Body/Query | Status | Error utama |
|---|---|---|---|---|
| GET | `/permissions` | — | 200 | 401, 403 |

---

## 5. Database / Index

Tidak ada model Prisma untuk Permission. Keys disimpan di `src/lib/permissions.ts`:

```typescript
// src/lib/permissions.ts (ringkasan)
export function getAllPermissions(): Array<{ key: string; description: string; module: string }> {
  return Object.entries(_PERMISSIONS).flatMap(([module, perms]) =>
    Object.values(perms).map((p) => ({ ...p, module }))
  );
}
```

Field `permissions String[]` pada tabel `positions` menyimpan key string (misal `"inventory:view"`). Validitas key dicek saat `PUT /positions/:id/permissions`.

---

## 6. Error Catalog

| HTTP | Code | Message | Trigger |
|---|---|---|---|
| 401 | `UNAUTHORIZED` | `Token tidak valid` | Tidak ada access token / expired |
| 403 | `FORBIDDEN` | `Permission required: system:position:manage` | Tidak punya permission |

Tidak ada 404/409 — endpoint read-only dari konstanta.

---

## 7. Testing

```bash
bun test src/test/rbac/permission.route.test.ts --serial
```

Suite minimal:
- `GET /permissions` → 200, array berisi semua keys dari `getAllPermissions()`
- `GET /permissions` tanpa auth → 401
- `GET /permissions` tanpa permission → 403

---

## 8. Checklist Tambah Permission Key Baru

Saat modul baru ditambahkan (mis. Finance):

- [ ] Tambah entry di `src/lib/permissions.ts` (`FINANCE: { ... }`)
- [ ] Tambah tipe ke `PermissionKey` union kalau dipakai di `requirePerm()`
- [ ] Instruksikan admin assign key baru ke Position via `PUT /positions/:id/permissions`
- [ ] Tidak perlu migrasi DB (String[] fleksibel)
- [ ] `rtk tsc --noEmit`
- [ ] `bun test src/test/rbac/`

---

## 9. Referensi Silang

- Module index: [`../README.md`](../README.md)
- Position scope: [`../position/README.md`](../position/README.md)
- Permission constants: `src/lib/permissions.ts`
- Design spec: [`docs/superpowers/specs/2026-06-16-rbac-division-position-design.md`](../../../superpowers/specs/2026-06-16-rbac-division-position-design.md)
- Frontend integration: [`./frontend-integration.md`](./frontend-integration.md)
