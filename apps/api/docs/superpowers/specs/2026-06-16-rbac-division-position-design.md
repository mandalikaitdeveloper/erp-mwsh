---
name: rbac-division-position
description: Desain RBAC ERP Flamboyan — ganti Role/RolePermission/Permission dengan Division + Position (permissions String[])
metadata:
    type: project
---

# RBAC: Division + Position Design

**Tanggal:** 2026-06-16
**Status:** Approved — siap implementasi
**Author:** Brainstorming session (Claude + Developer)

---

## Konteks & Keputusan

### Masalah dengan schema lama

Schema lama (`Role → RolePermission → Permission`) memiliki konsep yang berpotensi collision dengan HRIS yang akan datang:

- `Role` bermakna ganda: RBAC permission group AND terkesan jabatan organisasi
- `Permission` table diperlukan padahal permissions life-cycle sepenuhnya dikontrol developer (bukan admin)
- Join table `RolePermission` overhead tanpa FK benefit yang signifikan

### Keputusan utama

| Keputusan                        | Pilihan                                                | Alasan                                                                     |
| -------------------------------- | ------------------------------------------------------ | -------------------------------------------------------------------------- |
| Entitas permission carrier       | `Position` (bukan `Role`)                              | Natural align HRIS nanti; Position = jabatan org + permission group        |
| Grouping                         | `Division`                                             | Department/divisi sebagai grouping; reusable di HRIS sebagai Department    |
| Storage permissions              | `String[]` di Position                                 | Permission table dihapus; lifecycle dikontrol developer via code constants |
| Permission lifecycle             | Developer seed via constants, Admin assign ke Position | Tipe C — developer define, admin pick & assign                             |
| Satu akun = berapa position      | 1 Position                                             | `Account.position_id` FK tunggal                                           |
| Same position = same permissions | Ya                                                     | Kalau butuh beda, buat Position baru dengan nama berbeda                   |
| Runtime permission check         | `perms: string[]` di PASETO token                      | Zero DB query saat request; token IS the cache                             |

---

## Schema Final

### Dihapus

- `Role` model
- `RolePermission` model
- `Permission` model
- `Account.role_id` field

### Ditambah

```prisma
model Division {
  id         String     @id @default(uuid())
  name       String     @db.VarChar(100)
  slug       String     @unique @db.VarChar(100)
  created_at DateTime   @default(now())
  updated_at DateTime   @updatedAt
  deleted_at DateTime?
  positions  Position[]

  @@index([deleted_at])
  @@map("divisions")
}

model Position {
  id          String    @id @default(uuid())
  division_id String
  division    Division  @relation(fields: [division_id], references: [id])
  name        String    @db.VarChar(100)
  slug        String    @unique @db.VarChar(100)
  permissions String[]
  is_system   Boolean   @default(false)
  created_at  DateTime  @default(now())
  updated_at  DateTime  @updatedAt
  deleted_at  DateTime?
  accounts    Account[]

  @@index([division_id])
  @@index([deleted_at])
  @@map("positions")
}
```

`Account` — field change only:

```prisma
// hapus:  role_id String + role Role @relation(...)
// tambah:
position_id String
position    Position @relation(fields: [position_id], references: [id])

@@index([position_id])  // ganti @@index([role_id])
```

### Permission constants (code, bukan DB)

```typescript
// src/lib/permissions.ts
export const PERMISSIONS = {
    INVENTORY: {
        VIEW: { key: "inventory:view", description: "Lihat data inventory" },
        CREATE: { key: "inventory:create", description: "Tambah data inventory" },
        UPDATE: { key: "inventory:update", description: "Edit data inventory" },
        DELETE: { key: "inventory:delete", description: "Soft delete inventory" },
        FORCE_DELETE: { key: "inventory:force_delete", description: "Hard delete inventory" },
    },
    HR: {
        EMPLOYEE_VIEW: { key: "hr:employee:view", description: "Lihat data karyawan" },
        EMPLOYEE_CREATE: { key: "hr:employee:create", description: "Tambah karyawan" },
        EMPLOYEE_UPDATE: { key: "hr:employee:update", description: "Edit data karyawan" },
        LEAVE_APPROVE: { key: "hr:leave:approve", description: "Approve permohonan cuti" },
        PAYROLL_VIEW: { key: "hr:payroll:view", description: "Lihat data payroll" },
    },
    SYSTEM: {
        DIVISION_MANAGE: { key: "system:division:manage", description: "Kelola divisi" },
        POSITION_MANAGE: {
            key: "system:position:manage",
            description: "Kelola posisi & permissions",
        },
        ACCOUNT_ASSIGN: { key: "system:account:assign", description: "Assign posisi ke akun" },
    },
} as const;

export type PermissionKey = (typeof PERMISSIONS)[keyof typeof PERMISSIONS][string]["key"];

export function getAllPermissions() {
    return Object.entries(PERMISSIONS).flatMap(([module, perms]) =>
        Object.values(perms).map((p) => ({ ...p, module })),
    );
}
```

---

## Data Flow

### Login → Token Build

```
Account.login()
  → prisma.account.findUnique({ include: { position: { select: { slug, permissions } } } })
  → encryptAccess({
      sub: account.id,
      role: position.slug,       // slug dipakai sebagai role label
      perms: position.permissions // String[] langsung dari DB
    })
  → PASETO token (AccessClaims tidak berubah)
```

### Runtime Permission Check (zero DB)

```typescript
// src/middleware/permission.ts
export const requirePerm =
    (key: string): MiddlewareHandler =>
    async (c, next) => {
        const { perms } = c.get("user");
        if (!perms.includes(key)) throw new ForbiddenError("Insufficient permission");
        await next();
    };

// Route usage:
app.delete("/inventory/:id/hard", authenticate, requirePerm("inventory:force_delete"), handler);
```

---

## Admin Endpoints

**Base path:** `/api/app/rbac`

### Permissions (read-only, dari constants)

| Method | Path           | Deskripsi                                         |
| ------ | -------------- | ------------------------------------------------- |
| GET    | `/permissions` | List semua permission keys dari constants (no DB) |

### Division

| Method | Path                              | Deskripsi                                                                        |
| ------ | --------------------------------- | -------------------------------------------------------------------------------- |
| GET    | `/divisions`                      | List divisions (filter: search, exclude soft-deleted)                            |
| POST   | `/divisions`                      | Buat division baru                                                               |
| GET    | `/divisions/:id`                  | Detail division                                                                  |
| PATCH  | `/divisions/:id`                  | Update name/slug                                                                 |
| PATCH  | `/divisions/:id/visibility`       | Toggle visibility: `?action=hide` (soft-delete) / `?action=show` (restore)      |
| DELETE | `/divisions/:id/hard`             | Hard delete (block jika ada Position apapun, termasuk soft-deleted)              |

### Position

| Method | Path                         | Deskripsi                                    |
| ------ | ---------------------------- | -------------------------------------------- |
| GET    | `/positions`                 | List positions (filter: division_id, search) |
| POST   | `/positions`                 | Buat position baru                           |
| GET    | `/positions/:id`             | Detail position + permissions                |
| PATCH  | `/positions/:id`             | Update name/slug/division                    |
| PUT    | `/positions/:id/permissions` | Replace full permissions array               |
| DELETE | `/positions/:id`             | Soft delete (block jika ada active accounts) |
| DELETE | `/positions/:id/hard`        | Hard delete (block jika ada active accounts) |

### Account Position Assignment

| Method | Path                     | Deskripsi                  |
| ------ | ------------------------ | -------------------------- |
| PATCH  | `/accounts/:id/position` | Assign position ke account |

---

## Delete Rules

### Position delete (soft & hard)

```typescript
const activeAccounts = await prisma.account.count({
    where: { position_id: id, deleted_at: null },
});
if (activeAccounts > 0) throw new ConflictError(`Position digunakan ${activeAccounts} akun aktif`);

// is_system guard
if (position.is_system) throw new ForbiddenError("System position tidak bisa dihapus");
```

### Division visibility (hide/show)

```typescript
// changeVisibilitiesDivision(id, action: "hide" | "show")
const div = await prisma.division.findFirst({ where: { id } });
if (!div) throw new NotFoundError("Division tidak ditemukan");

if (action === "hide" && div.deleted_at !== null)
    throw new ConflictError("Divisi sudah disembunyikan");
if (action === "show" && div.deleted_at === null)
    throw new ConflictError("Divisi sudah terlihat");

// Guard active accounts hanya untuk hide
if (action === "hide") {
    const activeAccounts = await prisma.account.count({
        where: { position: { division_id: id }, deleted_at: null },
    });
    if (activeAccounts > 0) throw new ConflictError(`Divisi memiliki ${activeAccounts} akun aktif`);
}
```

### Division delete (hard)

```typescript
// Cek (1): active accounts
// Cek (2): ANY Position exists (soft-deleted included) → BLOCK
const positionCount = await prisma.position.count({ where: { division_id: id } });
if (positionCount > 0)
    throw new ConflictError(`Hapus ${positionCount} position dulu sebelum hapus divisi`);
```

---

## HRIS Evolusi (Future)

Saat HRIS modul hadir, `Division` dan `Position` **tidak perlu refactor** — tinggal extend:

```prisma
// Extension Division → Department (tambah field):
model Division {
  // existing fields...
  head_count_limit Int?      // batas headcount per divisi
  manager_id       String?   // FK ke Account/User manager
}

// Extension Position → Job Position (tambah field):
model Position {
  // existing fields...
  salary_grade     String?
  reports_to_id    String?   // self-referential FK
  // permissions String[] tetap ada → RBAC tidak berubah
}
```

---

## Referensi

- Schema: `api/prisma/schema.prisma`
- Auth middleware: `api/src/middleware/auth.ts`
- PASETO types: `api/src/lib/paseto.ts`
- Module doc: `api/docs/application/rbac/README.md`
