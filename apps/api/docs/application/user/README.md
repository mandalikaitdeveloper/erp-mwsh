# Module: User Management

**Base path**: `/api/app/users`
**Source**: `src/modules/application/user/`
**Tests**: `src/test/user/`
**Prisma models**: `Account`, `User`, `Position`

Modul administrasi akun ERP: Developer dan position is_system mengelola seluruh siklus akun — buat, ubah profil, ganti posisi, kelola status, reset password, dan hapus. Dirancang terpisah dari self-service `/me` (user kelola data sendiri).

> **Auth guard**: Setiap endpoint memiliki permission-specific guard — `user:read`, `user:create`, `user:update`, `user:delete`. Middleware `requirePerm` menangani granular authorization per route (lihat §0).

---

## 0. Meta

| Key           | Value                                                             |
| ------------- | ----------------------------------------------------------------- |
| Base path     | `/api/app/users`                                                  |
| Source        | `src/modules/application/user/`                                   |
| Tests         | `src/test/user/`                                                  |
| Prisma models | `Account`, `User`, `Position`                                     |
| Middleware    | `authenticate` → `requireActive` → `requirePerm(<key>)` per route |

### 0.1 Permission Guard (sejak 2026-07-15)

Sejak migrasi `requireSystem` → `requirePerm`, setiap endpoint user punya permission key sendiri:

| Endpoint                   | Permission key |
| -------------------------- | -------------- |
| `GET /` (list)             | `user:read`    |
| `GET /:id` (detail)        | `user:read`    |
| `GET /position-options`    | `user:read`    |
| `POST /` (create)          | `user:create`  |
| `PATCH /:id/profile`       | `user:update`  |
| `PATCH /:id/position`      | `user:update`  |
| `PATCH /:id/status`        | `user:update`  |
| `POST /:id/reset-password` | `user:update`  |
| `DELETE /:id/hard`         | `user:delete`  |

Permission key didaftarkan di `src/lib/permissions.ts` sebagai `USER.READ`, `USER.CREATE`, `USER.UPDATE`, `USER.DELETE`. Guard di-enforce oleh `requirePerm(key)` middleware — token tanpa permission key akan mendapat 403.

`GET /position-options` mengembalikan hanya Position aktif (`id`, `name`, `slug`, `is_system`) untuk selector User; endpoint ini tidak mengekspos payload permission RBAC.

---

## 1. Scope & Fitur

| Fitur                                         | Method | Endpoint                            | Catatan                                                                                                                                                                   |
| --------------------------------------------- | ------ | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| List & filter user                            | GET    | `/api/app/users`                    | Paginated, search name/email. **Exclude** akun aktor sendiri + semua akun posisi slug `developer`                                                                         |
| Detail user                                   | GET    | `/api/app/users/:id`                | Account + User + Position                                                                                                                                                 |
| Buat user baru                                | POST   | `/api/app/users`                    | Account + User dalam satu request                                                                                                                                         |
| Update profil user                            | PATCH  | `/api/app/users/:id/profile`        | first_name, last_name                                                                                                                                                     |
| Ganti posisi user                             | PATCH  | `/api/app/users/:id/position`       | Revoke token otomatis                                                                                                                                                     |
| Ubah status user (termasuk suspend/unsuspend) | PATCH  | `/api/app/users/:id/status`         | Body `{ status }`. `SUSPENDED` = suspend (+revoke semua token); `ACTIVE` = unsuspend. Tidak ada endpoint suspend/unsuspend terpisah.                                      |
| Reset password                                | POST   | `/api/app/users/:id/reset-password` | Body `{ password }`; server tidak generate/kembalikan password. FE web men-generate temp password client-side dan menampilkannya sekali (lihat frontend-integration §7.3) |
| Hard delete                                   | DELETE | `/api/app/users/:id/hard`           | Hanya jika status SUSPENDED (via `PATCH /:id/status`), cascade via Prisma. Guard atomik `deleteMany` (anti-TOCTOU)                                                        |

### Out of scope

- Edit email user — perlu verifikasi unik + email flow, belum diimplementasi.
- Upload foto profil user lain — operator mengelola foto melalui modul terpisah (iterasi mendatang).
- Self-service (ganti password sendiri, update profil sendiri) → [`me` module](../me/README.md).
- RBAC (kelola posisi & divisi) → [`rbac` module](../rbac/README.md).
- **Bukan untuk form selector.** `GET /api/app/users` adalah list admin **berat** (`requireSystem` — developer/`is_system` only, payload penuh position+profile). Untuk memilih user di form mana pun, gunakan **thin master/user selector** (`GET /api/app/master/users`, perm `master:user:read`). Lihat [master/user](../master/user/README.md).

---

## 2. Arsitektur & Flow

### Layer map

```
user.route.ts
  authenticate → requireActive → requirePerm(key)
  validate("query" | "json", Schema)
  └─ user.controller.ts
        └─ user.service.ts
              └─ prisma (Account, User, Position, RefreshToken)
              └─ src/lib/password.ts   (hashPassword)
              └─ src/lib/activity-logger.ts (logActivity)
```

### Privilege guard (dalam service)

Setiap mutating operation (selain list/detail) wajib:

1. Fetch `target.position` dari DB
2. Jika target protected (`slug === 'developer' || is_system`) → throw `ForbiddenError`
3. User Management tidak boleh menetapkan Position protected; assignment sensitif tetap melalui RBAC `system:account:assign`.
4. Mutasi admin menolak target yang sama dengan actor.

### Mermaid: Create flow

```mermaid
sequenceDiagram
    autonumber
    actor FE as Frontend
    participant R as user.route
    participant C as UserController
    participant S as UserService
    participant DB as Prisma/PG

    FE->>R: POST /api/app/users (Bearer)
    R->>R: requireSystem — cek role/is_system
    R->>R: validate(json, RequestUserSchema.omit({ status: true }))
    R->>C: createUserHandler(c)
    C->>S: UserService.create(data)
    S->>DB: position.findUnique(position_id) — verify exists
    S->>DB: BEGIN TX
    S->>DB: account.create(email, hash(password), ACTIVE, position_id)
    S->>DB: user.create(account_id, first_name, last_name)
    DB-->>S: { account, user } | P2002
    alt sukses
        S-->>C: ResponseUserDTO
        C->>DB: logActivity(CREATE)
        C-->>FE: 201 { status:"success", data: ResponseUserDTO }
    else email duplikat (P2002)
        S-->>C: throw ConflictError("Email sudah digunakan")
        C-->>FE: 409
    end
```

### Mermaid: Reset password flow

```mermaid
sequenceDiagram
    autonumber
    actor FE as Frontend
    participant S as UserService
    participant DB as Prisma/PG

    FE->>S: POST /api/app/users/:id/reset-password { password } (Bearer)
    S->>DB: account.findUnique(id) + position
    S->>DB: if position.is_system || developer → 403
    S->>S: Bun.password.hash(password) — password disuplai admin, bukan digenerate server
    S->>DB: account.update(password = hash)
    S->>DB: refreshToken.updateMany(revoked_at = now)
    S-->>FE: 200 { data: { success: true } }
```

---

## 3. DTO / Schemas (SSOT)

**Source**: `packages/shared/src/user/user.schema.ts` (single source di `@erp/shared`; BE `src/modules/application/user/user.schema.ts` hanya re-export, FE import langsung)

> **Iron Law**: Schema file hanya ekspor base schema. Route layer terapkan `.omit()` / `.pick()` / `.partial()`. Tidak ada `RequestCreate...` / `RequestUpdate...` / `RequestChange...` di schema file.

### 3.1 `RequestUserSchema` — Base Request (semua field yang mungkin)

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

| Field         | Type             | Required | Constraint                                         | Dipakai oleh            |
| ------------- | ---------------- | -------- | -------------------------------------------------- | ----------------------- |
| `email`       | `string`         | ✅       | email format, max 100, lowercase                   | create                  |
| `password`    | `string`         | ✅       | min 8, max 128, huruf besar, kecil, angka, spesial | create, reset-password  |
| `position_id` | `string`         | ✅       | UUID                                               | create, change position |
| `first_name`  | `string`         | ✅       | min 1, max 100                                     | create, update profile  |
| `last_name`   | `string \| null` | ❌       | max 100; `null` = hapus                            | create, update profile  |
| `status`      | `enum`           | ✅       | ACTIVE/PENDING/SUSPENDED                           | change status           |

**Consumer-side usage (di `user.route.ts` — bukan di schema file)**:

```ts
// Create — semua kecuali status
validate("json", RequestUserSchema.omit({ status: true }));
// Update profile — first_name/last_name partial + min 1 field
validate(
    "json",
    RequestUserSchema.pick({ first_name: true, last_name: true })
        .partial()
        .refine(
            (d) =>
                Object.keys(d).some(
                    (k) => d[k as keyof typeof d] !== undefined,
                ),
            { message: "Minimal satu field harus diisi" },
        ),
);
// Change position
validate("json", RequestUserSchema.pick({ position_id: true }));
// Change status
validate("json", RequestUserSchema.pick({ status: true }));
// Reset password — reuses the same password validation rule as create (sejak 2026-07-09)
validate("json", RequestResetPasswordSchema); // = RequestUserSchema.pick({ password: true })
```

### 3.2 `ResponseUserSchema`

```ts
export const ResponseUserSchema = z.object({
    id: z.string({ message: "ID harus berupa teks" }).guid(),
    email: z.string({ message: "Email harus berupa teks" }),
    status: z.enum(["PENDING", "ACTIVE", "SUSPENDED"], {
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
    created_at: z.date(),
    updated_at: z.date(),
});
export type ResponseUserDTO = z.infer<typeof ResponseUserSchema>;
```

### 3.3 `QueryUserSchema`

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
        .int("Halaman harus berupa angka bulat")
        .min(1, "Halaman minimal 1")
        .default(1)
        .optional(),
    take: z.coerce
        .number({ message: "Jumlah data harus berupa angka" })
        .int("Jumlah data harus berupa angka bulat")
        .min(1, "Jumlah data minimal 1")
        .max(100, "Jumlah data maksimal 100")
        .default(20)
        .optional(),
});
export type QueryUserDTO = z.input<typeof QueryUserSchema>;
```

| Param         | Type     | Default | Constraint               | Catatan                                       |
| ------------- | -------- | ------- | ------------------------ | --------------------------------------------- |
| `search`      | `string` | —       | —                        | ILIKE pada `first_name`, `last_name`, `email` |
| `position_id` | `string` | —       | UUID                     | Filter eksak                                  |
| `status`      | `enum`   | —       | ACTIVE/PENDING/SUSPENDED |                                               |
| `page`        | `number` | `1`     | min 1                    |                                               |
| `take`        | `number` | `20`    | 1–100                    |                                               |

### 3.4 `ParamUserSchema`

```ts
export const ParamUserSchema = z.object({
    id: z.string({ message: "ID harus berupa teks" }).guid("ID tidak valid"),
});
export type ParamUserDTO = z.input<typeof ParamUserSchema>;
```

### 3.5 Enum referensi

```prisma
enum STATUS {
  PENDING
  ACTIVE
  SUSPENDED
}
```

---

## 4. Routing

Semua endpoint di-guard: `authenticate` → `requireActive` → `requirePerm(key)`.

| #   | Method | Path                                | Body/Query                                                 | Body type | Response                      | Error utama   |
| --- | ------ | ----------------------------------- | ---------------------------------------------------------- | --------- | ----------------------------- | ------------- |
| 1   | GET    | `/api/app/users`                    | `QueryUserDTO`                                             | —         | paginated list (**200**)      | 422           |
| 2   | GET    | `/api/app/users/:id`                | —                                                          | —         | user detail (**200**)         | 404           |
| 3   | POST   | `/api/app/users`                    | `Omit<RequestUserDTO, 'status'>`                           | JSON      | user detail (**201**)         | 409, 422      |
| 4   | PATCH  | `/api/app/users/:id/profile`        | `Partial<Pick<RequestUserDTO, 'first_name'\|'last_name'>>` | JSON      | updated profile (**200**)     | 403, 404, 422 |
| 5   | PATCH  | `/api/app/users/:id/position`       | `Pick<RequestUserDTO, 'position_id'>`                      | JSON      | updated position (**200**)    | 403, 404, 422 |
| 6   | PATCH  | `/api/app/users/:id/status`         | `Pick<RequestUserDTO, 'status'>`                           | JSON      | updated status (**200**)      | 403, 404, 422 |
| 7   | POST   | `/api/app/users/:id/reset-password` | `RequestResetPasswordDTO` (`{ password }`)                 | JSON      | `{ success: true }` (**200**) | 403, 404, 422 |
| 8   | DELETE | `/api/app/users/:id/hard`           | —                                                          | —         | permanent delete (**200**)    | 403, 404, 409 |

> Suspend/unsuspend memakai endpoint #6 (`PATCH /:id/status`) — body `{ "status": "SUSPENDED" }` (revoke semua token) / `{ "status": "ACTIVE" }`. Endpoint `/suspend` & `/unsuspend` terpisah sudah dihapus.

### Konvensi response

```jsonc
// sukses
{ "status": "success", "data": <payload> }

// error
{ "status": "error", "message": "<pesan>", "code": "<CODE>" }
```

---

## 5. Database / Indexes

Tidak ada migration baru. Modul menggunakan model existing:

```prisma
model Account {
  id          String   @id @default(uuid())
  email       String   @unique @db.VarChar(100)
  password    String   @db.Text
  status      STATUS   @default(PENDING)
  position_id String
  position    Position @relation(fields: [position_id], references: [id])
  user        User?
  // ...
  @@index([position_id])
  @@index([email, status])
}

model User {
  id         String    @id @default(uuid())
  account_id String    @unique
  first_name String    @db.VarChar(100)
  last_name  String?   @db.VarChar(100)
  // ...
  @@index([first_name])
  @@index([first_name, last_name])
}

model Position {
  id          String    @id @default(uuid())
  slug        String    @unique @db.VarChar(100)
  name        String    @db.VarChar(100)
  permissions String[]
  is_system   Boolean   @default(false)
  // ...
}
```

**Query list** menggunakan `ILIKE` pada `user.first_name`, `user.last_name`, `account.email` — index `[first_name]`, `[first_name, last_name]` sudah cukup untuk name search. Email search memanfaatkan `[email, status]`.

---

## 6. Error Catalog

| HTTP | Code               | Pesan                                                              | Trigger                                      |
| ---- | ------------------ | ------------------------------------------------------------------ | -------------------------------------------- |
| 403  | `FORBIDDEN`        | `"Permission required: user:read"` dll                             | Token tidak punya permission key yang sesuai |
| 403  | `FORBIDDEN`        | `"Tidak dapat mengelola user dengan posisi Developer atau System"` | Target adalah Developer/is_system            |
| 404  | `NOT_FOUND`        | `"User tidak ditemukan"`                                           | Account tidak ada                            |
| 404  | `NOT_FOUND`        | `"Posisi tidak ditemukan"`                                         | position_id tidak valid                      |
| 409  | `CONFLICT`         | `"User harus di-suspend terlebih dahulu"`                          | hardDelete target tidak SUSPENDED            |
| 409  | `CONFLICT`         | `"Email sudah digunakan"`                                          | Prisma P2002 pada `account.email`            |
| 422  | `VALIDATION_ERROR` | `"Validation failed"`                                              | Zod parse fail — `details` array             |

---

## 7. Testing

Lokasi: `src/test/user/`

### 7.1 Service test (`user.service.test.ts`)

| Suite            | Test cases                                                                                                                                                                     |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `list`           | paginated default, search by name, filter by position, filter by status, **exclude akun aktor**, **exclude posisi slug `developer`**, pagination shape                         |
| `getById`        | found (semua status), not found                                                                                                                                                |
| `create`         | sukses (Account+User tx), email duplikat → 409, position tidak ada → 404, is_system position boleh dibuat                                                                      |
| `update`         | sukses, target Developer → 403, target not found → 404                                                                                                                         |
| `changePosition` | sukses + token revoke, target Developer → 403, new position not found → 404                                                                                                    |
| `changeStatus`   | sukses SUSPENDED + token revoke, ACTIVE tanpa revoke, target Developer → 403                                                                                                   |
| `resetPassword`  | sukses (admin/FE-supplied password, hashed) + token revoke, target Developer → 403                                                                                             |
| `hardDelete`     | purge SUSPENDED + cascade, non-SUSPENDED → 409, target protected → 403, unknown → 404. Delete via `deleteMany` guard `status: "SUSPENDED"` (anti-TOCTOU vs unsuspend konkuren) |

### 7.2 Route test (`user.route.test.ts`)

| Suite                           | Test cases                                                          |
| ------------------------------- | ------------------------------------------------------------------- |
| `GET /api/app/users`            | 401 tanpa token, 403 tanpa `user:read`, 200 list                    |
| `PATCH /:id/status (suspend)`   | 200 suspend user ACTIVE, 403 tanpa `user:update`, 401 tanpa token   |
| `PATCH /:id/status (unsuspend)` | 200 unsuspend user SUSPENDED, 200 idempoten (ACTIVE→ACTIVE)         |
| `DELETE /:id/hard`              | 200 delete user SUSPENDED, 409 user ACTIVE, 403 tanpa `user:delete` |

### 7.3 Menjalankan test

```bash
rtk bun test src/test/user/
```

---

## 8. Activity Log

| Operasi                                  | LogActivity | Deskripsi                                          |
| ---------------------------------------- | ----------- | -------------------------------------------------- |
| Create user                              | `CREATE`    | `User created: <email>`                            |
| Update profil                            | `UPDATE`    | `User profile updated: <email>`                    |
| Ganti posisi                             | `UPDATE`    | `User position changed: <email> → <position.name>` |
| Ubah status (termasuk suspend/unsuspend) | `UPDATE`    | `User status changed: <id> → <STATUS>`             |
| Reset password                           | `UPDATE`    | `User password reset: <id>`                        |
| Hard delete                              | `CLEAN`     | `User hard-deleted: <id>`                          |

---

## 9. Checklist saat menambah fitur

- [ ] Tambah field di schema Zod yang relevan.
- [ ] Tulis test **sebelum** implementasi (TDD).
- [ ] Update endpoint table §4 + Postman.
- [ ] Update doc ini (DTO §3, error catalog §6).
- [ ] `rtk tsc --noEmit` clean.
- [ ] `rtk bun test src/test/user/` semua pass.

---

## 10. Referensi

- Konvensi global: [`docs/CONVENTIONS.md`](../../CONVENTIONS.md)
- Error format: [`docs/ERROR_HANDLING.md`](../../ERROR_HANDLING.md)
- Auth (PASETO Bearer + refresh): [`docs/auth/README.md`](../../auth/README.md)
- Self-service: [`docs/application/me/README.md`](../me/README.md)
- RBAC (posisi & divisi): [`docs/application/rbac/README.md`](../rbac/README.md)
- FE contract: [`frontend-integration.md`](frontend-integration.md)
