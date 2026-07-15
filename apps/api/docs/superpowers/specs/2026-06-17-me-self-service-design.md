# Me (Self-Service Account) — Design Spec

**Date:** 2026-06-17
**Status:** Approved
**Base path:** `/api/app/me`
**Source:** `src/modules/application/me/`

---

## 1. Overview

Modul self-service: user yang login mengelola **datanya sendiri** — profil, foto profil (upload → webp → S3 private), ganti password, dan address (CRUD + set default). Identitas selalu dari PASETO token (`account.id`); tidak ada parameter user lain → user hanya bisa menyentuh miliknya sendiri.

**Hubungan dengan `GET /api/auth/me`:**

- `auth/me` → session bootstrap: verify Bearer stateless, kembalikan `role`, `permissions`, profil ringkas. Dipanggil setelah login/refresh.
- `app/me` → manajemen data: field lengkap `phone`/`whatsapp`, jabatan/divisi, address. Dipanggil halaman profil.

Keduanya hidup berdampingan, tidak saling menggantikan.

---

## 2. Scope & Endpoints

| #   | Method | Path                                | Fungsi                                                |
| --- | ------ | ----------------------------------- | ----------------------------------------------------- |
| 1   | GET    | `/api/app/me`                       | Profil lengkap + jabatan/divisi                       |
| 2   | PATCH  | `/api/app/me`                       | Update `first_name`, `last_name`, `phone`, `whatsapp` |
| 3   | POST   | `/api/app/me/photo`                 | Upload foto → compress webp → S3                      |
| 4   | DELETE | `/api/app/me/photo`                 | Hapus foto S3 + `photo=null`                          |
| 5   | PATCH  | `/api/app/me/password`              | Ganti password → revoke semua refresh token           |
| 6   | GET    | `/api/app/me/addresses`             | List address milik sendiri                            |
| 7   | POST   | `/api/app/me/addresses`             | Tambah address                                        |
| 8   | PATCH  | `/api/app/me/addresses/:id`         | Update address (cek ownership)                        |
| 9   | DELETE | `/api/app/me/addresses/:id`         | Hard delete (cek ownership)                           |
| 10  | PATCH  | `/api/app/me/addresses/:id/default` | Set address default (unset lain dalam tx)             |

### Out of Scope

- Ganti email — sensitif (unique + idealnya perlu verifikasi). Modul/iterasi terpisah.
- Email verification & password reset — flow publik, bukan self-service authed.
- Manajemen akun orang lain (admin) — modul `application/users` terpisah.
- Device/session management UI — data ada di `refresh_tokens`, belum dibuat.
- 2FA / MFA — belum.

---

## 3. Directory Structure

```
src/modules/application/me/
├── me.schema.ts          # Request/Response DTOs: profil, foto, password
├── me.service.ts         # getProfile, updateProfile, changePassword, uploadPhoto, deletePhoto
├── me.controller.ts      # handlers + export getAccountId()
├── me.route.ts           # mount addressRoute (requireActive diwarisi dari appRoutes)
├── me.shared.ts          # findUserOrThrow, resolveOwnUserId (dipakai me & address)
└── address/
    ├── address.schema.ts
    ├── address.service.ts    # list/create/update/delete/setDefault
    ├── address.controller.ts
    └── address.route.ts

src/middleware/
└── active.ts             # requireActive middleware (baru)

src/test/me/
├── me.service.test.ts
├── me.route.test.ts
└── address/
    ├── address.service.test.ts
    └── address.route.test.ts
```

---

## 4. Middleware — `requireActive`

File: `src/middleware/active.ts`

Gate yang di-mount di **`app.routes.ts` level** — guard semua `/api/app/*` sekaligus (rbac, master, me, dan modul mendatang). Tanpa ini, user SUSPENDED dengan token valid masih bisa akses `/api/app/rbac/*` dan `/api/app/master/*`.

```ts
// src/modules/application/app.routes.ts
const appRoutes = new Hono().use(authenticate).use(requireActive);
appRoutes.route("/rbac", rbacRoute);
appRoutes.route("/master", masterRoute);
appRoutes.route("/me", meRoute); // requireActive diwarisi, tidak perlu di-mount ulang
```

Lightweight query per request:

```ts
prisma.account.findUnique({
    where: { id: accountId },
    select: { status: true, deleted_at: true },
});
```

| Kondisi                                         | Response                                                                          |
| ----------------------------------------------- | --------------------------------------------------------------------------------- |
| Account tidak ditemukan / `deleted_at` not null | 401 `"Account not found"` — token valid tapi subject sudah terhapus → FE re-login |
| `status !== "ACTIVE"`                           | 403 `"Account is not active"`                                                     |
| `status === "ACTIVE"`                           | next()                                                                            |

---

## 5. DTO / Schema

### 5.1 `RequestUpdateProfileSchema` — PATCH /api/app/me

```ts
export const RequestUpdateProfileSchema = z.object({
    first_name: z.string().min(1).max(100).optional(),
    last_name: z.string().min(1).max(100).nullable().optional(),
    phone: z.string().min(1).max(20).nullable().optional(),
    whatsapp: z.string().min(1).max(20).nullable().optional(),
});
```

| Field        | Konstrain            | Catatan                                                 |
| ------------ | -------------------- | ------------------------------------------------------- |
| `first_name` | `min(1)`, `max(100)` | absent = tidak diubah; tidak boleh `null` (NOT NULL)    |
| `last_name`  | `min(1)`, `max(100)` | `null` = clear; absent = tidak diubah                   |
| `phone`      | `min(1)`, `max(20)`  | `null` = clear; max(20) sesuai `User.phone VarChar(20)` |
| `whatsapp`   | `min(1)`, `max(20)`  | `null` = clear                                          |

Konvensi PATCH: **absent = tidak diubah**, `null` = clear eksplisit.

### 5.2 `RequestChangePasswordSchema` — PATCH /api/app/me/password

```ts
export const RequestChangePasswordSchema = z.object({
    current_password: z.string().min(1).max(128),
    new_password: z.string().min(8).max(128),
});
```

`current_password` salah → 401 (bukan 400) — konsisten dengan semantik kredensial gagal.

### 5.3 `RequestCreateAddressSchema` — POST /api/app/me/addresses

```ts
export const RequestCreateAddressSchema = z.object({
    label: z.string().min(1).max(100),
    street: z.string().min(1).max(255),
    city: z.string().min(1).max(100),
    province: z.string().min(1).max(100),
    postal_code: z.string().min(1).max(10).nullable().optional(),
    is_default: z.boolean().default(false),
});
```

| Field         | Required | Catatan                                             |
| ------------- | -------- | --------------------------------------------------- |
| `label`       | ✅       | NOT NULL sesuai schema (e.g. "Rumah", "Kantor")     |
| `street`      | ✅       | alamat baris tunggal                                |
| `city`        | ✅       |                                                     |
| `province`    | ✅       | NOT NULL sesuai schema                              |
| `postal_code` | ❌       | nullable; max(10) sesuai schema                     |
| `is_default`  | ❌       | `true` → unset `is_default` address lain (dalam tx) |

### 5.4 `RequestUpdateAddressSchema` — PATCH /api/app/me/addresses/:id

```ts
export const RequestUpdateAddressSchema =
    RequestCreateAddressSchema.partial().extend({
        is_default: z.boolean().optional(), // override: buang .default agar absent tidak inject false
    });
```

Semua field optional (partial). Absent = tidak diubah. `label`/`province` jika dikirim tetap min(1) — tidak boleh string kosong. `is_default: true` → unset address lain dalam tx.

### 5.5 `RequestAddressParamSchema` — path param `:id`

```ts
export const RequestAddressParamSchema = z.object({ id: z.string().guid() });
```

Non-uuid → 400.

### 5.6 Response Shapes

```ts
// GET /api/app/me → 200 ; PATCH /api/app/me → 200
type ResponseMeProfileDTO = {
    account: {
        id: string;
        email: string;
        status: "PENDING" | "ACTIVE" | "SUSPENDED";
        position: { name: string; slug: string; division: { name: string } };
        created_at: string; // ISO 8601 UTC
    };
    profile: {
        first_name: string;
        last_name: string | null;
        photo: string | null; // presigned GET URL (TTL S3_PRESIGNED_TTL_SEC) | null
        phone: string | null;
        whatsapp: string | null;
    };
};

// POST /api/app/me/photo → 200
type ResponsePhotoDTO = { photo: string }; // presigned GET URL

// DELETE /api/app/me/photo → 200 ; PATCH /api/app/me/password → 200 ;
// DELETE /api/app/me/addresses/:id → 200
type ResponseOkDTO = { ok: true };

// GET /api/app/me/addresses → 200
type ResponseAddressListDTO = AddressData[];

// POST /api/app/me/addresses → 201 ; PATCH .../:id → 200 ; PATCH .../:id/default → 200
type ResponseAddressItemDTO = AddressData;

type AddressData = {
    id: string;
    label: string;
    street: string;
    city: string;
    province: string;
    postal_code: string | null;
    is_default: boolean;
    created_at: string;
    updated_at: string;
};
```

---

## 6. Photo Upload — S3 Private Bucket

Mengikuti `2026-06-17-s3-upload-foundation-design.md`:

- **DB simpan key**, bukan URL: `User.photo = "accounts/{account_id}/{uuid}.webp"`
- **Response generate presigned GET URL** fresh setiap request via `presignUrl(key)`
- Flow:
    1. Validate mime (jpeg/png/webp) + size (≤5MB) di controller
    2. `toWebp(buffer, { maxSize: 512, quality: 80 })` via `src/lib/image.ts`
    3. Jika ada foto lama: `deleteObject(oldKey)` (best-effort, non-blocking)
    4. `key = generateKey("accounts", accountId, "webp")`
    5. `putObject(key, webpBuffer, "image/webp")`
    6. `user.update({ photo: key })`
    7. Return `{ photo: presignUrl(key) }`

Key format: `accounts/{account_id}/{uuid}.webp`

Delete foto:

1. Ambil `user.photo` (key lama)
2. `user.update({ photo: null })`
3. Jika key ada: `deleteObject(key)` (best-effort)

---

## 7. Password Change Flow

```
PATCH /api/app/me/password
  1. account.findUnique (ambil hash)
  2. verifyPassword(hash, current_password)
     → salah: throw UnauthorizedError("Current password is incorrect")
  3. hashPassword(new_password)
  4. $transaction:
       account.update({ password: newHash })
       refreshToken.updateMany({ where: { account_id, revoked_at: null }, data: { revoked_at: now } })
  5. return { ok: true }
```

FE wajib clear session + redirect `/login` setelah sukses. Access token lama masih valid sampai `exp` (stateless) — UX paksa logout di FE.

---

## 8. Address — Ownership & Single Default

**Ownership guard:** semua operasi address filter `where: { id, user_id: ownUserId }`. Tidak ditemukan → 404 (tidak bedakan "tidak ada" vs "bukan milik sendiri" — hindari enumeration).

**Single default:** dijamin via `$transaction`:

```
1. address.updateMany({ where: { user_id, is_default: true }, data: { is_default: false } })
2. address.update({ where: { id }, data: { is_default: true } })
```

Tidak diandalkan DB constraint (boleh 0 default saat belum ada address).

**Hard delete:** tidak ada `deleted_at` di `Address` — sesuai schema sekarang.

---

## 9. Database — Prisma Model Address (no change)

Schema `Address` tidak berubah — digunakan as-is:

```prisma
model Address {
  id          String   @id @default(uuid())
  user_id     String
  label       String   @db.VarChar(100)
  street      String   @db.VarChar(255)
  city        String   @db.VarChar(100)
  province    String   @db.VarChar(100)  // NOT NULL — required di create
  postal_code String?  @db.VarChar(10)
  is_default  Boolean  @default(false)
  created_at  DateTime @default(now())
  updated_at  DateTime @updatedAt
  user        User     @relation(fields: [user_id], references: [id], onDelete: Cascade)

  @@index([user_id])
  @@map("addresses")
}
```

**Pemetaan query → index:**

| Query                                                       | Where                     | Index                      |
| ----------------------------------------------------------- | ------------------------- | -------------------------- |
| `user.findUnique({ account_id })`                           | `User.account_id`         | `@unique` ✅               |
| `address.findMany({ user_id })`                             | `Address.user_id`         | `@@index([user_id])` ✅    |
| `address.findFirst({ id, user_id })` (ownership)            | PK + `user_id`            | `@id` ✅                   |
| `address.updateMany({ user_id, is_default: true })` (unset) | `user_id` + `is_default`  | `@@index([user_id])` ✅    |
| `account.findUnique({ id })`                                | PK                        | `@id` ✅                   |
| `refreshToken.updateMany({ account_id, revoked_at: null })` | `RefreshToken.account_id` | `@@index([account_id])` ✅ |

**Perlu tambah index:** `@@index([user_id, is_default])` di `Address` — digunakan oleh `updateMany({ where: { user_id, is_default: true } })` saat unset default.

---

## 10. Error Catalog

| HTTP | Class               | Message                             | Trigger                                                     |
| ---- | ------------------- | ----------------------------------- | ----------------------------------------------------------- |
| 422  | `ValidationError`   | `"Validation failed"` + issues      | Body gagal Zod                                              |
| 422  | `ValidationError`   | `"Unsupported image type"`          | Foto bukan jpeg/png/webp                                    |
| 401  | `UnauthorizedError` | `"Bearer token required"`           | Missing Authorization header                                |
| 401  | `UnauthorizedError` | `"Invalid or expired access token"` | Token invalid/expired                                       |
| 401  | `UnauthorizedError` | `"Account not found"`               | Subject token tidak ada di DB (akun terhapus) → FE re-login |
| 401  | `UnauthorizedError` | `"Current password is incorrect"`   | `current_password` salah                                    |
| 403  | `ForbiddenError`    | `"Account is not active"`           | Status bukan `ACTIVE`                                       |
| 404  | `NotFoundError`     | `"Address not found"`               | `:id` tidak ada atau bukan milik user                       |
| 413  | `ApiError(413)`     | `"Image too large"`                 | Foto > 5MB                                                  |
| 502  | `StorageError`      | `"Failed to upload file"`           | S3 upload gagal                                             |
| 502  | `StorageError`      | `"Failed to delete file"`           | S3 delete gagal (non-404)                                   |

---

## 11. Testing Strategy

**Lokasi:**

- `src/test/me/me.service.test.ts` — unit service (real DB)
- `src/test/me/me.route.test.ts` — integration route
- `src/test/me/address/address.service.test.ts`
- `src/test/me/address/address.route.test.ts`

**Mock:** S3 (`putObject`, `deleteObject`, `presignUrl`) + sharp (`toWebp`) di-mock via `mock.module` di `src/test/setup.ts`. DB tetap real (pola kodebase).

**Coverage minimum:**

Profile:

- `getProfile` return shape lengkap (account + profile + position + division)
- `updateProfile` partial (absent skip / null clear); `first_name: null` → 400
- Presigned URL di-generate saat `photo` key ada

Password:

- Happy path → refresh token semua ter-revoke
- `current_password` salah → 401

Photo:

- Upload: `toWebp` dipanggil, `putObject` key format benar, foto lama dihapus
- Delete: `deleteObject` dipanggil, `photo` jadi null
- Mime invalid → 400; size > 5MB → 413

Address:

- Create (201) + `is_default: true` unset lain dalam tx
- List hanya milik sendiri
- Update/delete address orang lain → 404
- Set-default: tepat satu default
- Param `:id` non-uuid → 400

Auth gate:

- Tanpa Bearer → 401
- Account non-ACTIVE → 403
- Contract test: response lolos `Response*Schema.safeParse`

```bash
cd api && bun test src/test/me
```

---

## 12. Routing Table

Semua endpoint protected (Bearer via `authenticate` di `app.routes.ts`) + `requireActive` (di `app.routes.ts`, diwarisi semua `/api/app/*`).

| #   | Method | Path                                | Body/Param                 | Status | Error                   |
| --- | ------ | ----------------------------------- | -------------------------- | ------ | ----------------------- |
| 1   | GET    | `/api/app/me`                       | —                          | 200    | 401, 403                |
| 2   | PATCH  | `/api/app/me`                       | `RequestUpdateProfileDTO`  | 200    | 422, 401, 403           |
| 3   | POST   | `/api/app/me/photo`                 | multipart `file`           | 200    | 422, 401, 403, 413, 502 |
| 4   | DELETE | `/api/app/me/photo`                 | —                          | 200    | 401, 403, 502           |
| 5   | PATCH  | `/api/app/me/password`              | `RequestChangePasswordDTO` | 200    | 422, 401, 403           |
| 6   | GET    | `/api/app/me/addresses`             | —                          | 200    | 401, 403                |
| 7   | POST   | `/api/app/me/addresses`             | `RequestCreateAddressDTO`  | 201    | 422, 401, 403           |
| 8   | PATCH  | `/api/app/me/addresses/:id`         | `RequestUpdateAddressDTO`  | 200    | 422, 401, 403, 404      |
| 9   | DELETE | `/api/app/me/addresses/:id`         | —                          | 200    | 401, 403, 404           |
| 10  | PATCH  | `/api/app/me/addresses/:id/default` | —                          | 200    | 401, 403, 404           |

---

## 13. References

- **S3 foundation:** `docs/superpowers/specs/2026-06-17-s3-upload-foundation-design.md`
- **Auth design:** `docs/superpowers/specs/2026-06-13-auth-paseto-design.md`
- **RBAC design:** `docs/superpowers/specs/2026-06-16-rbac-division-position-design.md`
- **Skills:** `backend-dev-flow`, `backend-database`, `backend-schema-dto`, `backend-service`, `backend-controller-routes`, `backend-testing`, `module-documentation`
- **Lib:** `src/lib/s3.ts`, `src/lib/image.ts`, `src/lib/password.ts`
- **Middleware:** `src/middleware/auth.ts` (`authenticate`), `src/middleware/active.ts` (baru)
