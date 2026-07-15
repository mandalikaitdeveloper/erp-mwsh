# Module: Me (Self-Service Account Management)

> **Status:** ✅ **IMPLEMENTED & integration-ready.** BE selesai (BE-0…BE-5, 101 test hijau, Postman "Me") + FE selesai (`app/src/features/me/`, transport `apiFetch`, diff vs BE = 0). Dokumen ini = source of truth kontrak yang mengikat BE↔FE (mirror 1:1). Lihat **§10 TODO** untuk status layer.

**Base path**: `/api/app/me` (modul **application pertama**; mount `app.route("/api/app/me", meRoute)` di `api/src/app.ts`)
**Source**: `api/src/modules/application/me/` — `address/` = **sub-module** (set layer sendiri, pola folder `import/` di `backend-dev-flow`).
**Tests**: `api/src/test/me/*.test.ts` + `api/src/test/me/address/*.test.ts`

```text
api/src/modules/application/me/
├── me.schema.ts        # profil/foto/password (ResponseOk generik → src/lib/api.response.ts)
├── me.service.ts       # getProfile/updateProfile/changePassword/uploadPhoto/deletePhoto
├── me.controller.ts    # handler + getAccountId (diekspor, dipakai address)
├── me.route.ts         # authMiddleware + requireActive; mount addressRoute di /addresses
├── me.shared.ts        # findUserOrThrow / resolveOwnUserId (dipakai me & address)
└── address/            # SUB-MODULE
    ├── address.schema.ts     # Request/Response address
    ├── address.service.ts    # list/create/update/delete/setPrimary + ownership
    ├── address.controller.ts # handler address
    └── address.route.ts      # routes /addresses/* (gate diwarisi dari me.route)
```

**Prisma models**: `Account`, `User`, `Address`, `RefreshToken`
**Lib baru**: `sharp` (image → webp), `Bun.s3` (storage, built-in)

Modul self-service: user yang login mengelola **datanya sendiri** — profil (`first_name`, `last_name`, `phone`, `whatsapp`), foto profil (upload → webp → S3), ganti password, dan address (CRUD + set primary). Identitas selalu dari token (`account.id`); **tidak ada** parameter user lain → user hanya bisa menyentuh miliknya sendiri.

> **Hubungan dengan `GET /api/auth/me`**: `auth/me` tetap untuk **session bootstrap** (verify Bearer stateless, zero-DB, kembalikan `role`+`permissions`+profil ringkas). Modul `me` ini untuk **manajemen data** (kembalikan field lebih lengkap `phone`/`whatsapp`, address) dan operasi tulis. Keduanya hidup berdampingan.

---

## 1. Scope & Fitur

| Fitur                | Endpoint                                  | Catatan                                                   |
| :------------------- | :---------------------------------------- | :-------------------------------------------------------- |
| Lihat profil sendiri | `GET /api/app/me`                         | account + user fields lengkap                             |
| Update profil        | `PATCH /api/app/me`                       | partial: `first_name`, `last_name`, `phone`, `whatsapp`   |
| Upload foto          | `POST /api/app/me/photo`                  | multipart → compress → webp → S3                          |
| Hapus foto           | `DELETE /api/app/me/photo`                | hapus objek S3 + `photo=null`                             |
| Ganti password       | `PATCH /api/app/me/password`              | verifikasi password lama → revoke **semua** refresh token |
| List address         | `GET /api/app/me/addresses`               | address milik sendiri                                     |
| Tambah address       | `POST /api/app/me/addresses`              | 201                                                       |
| Update address       | `PATCH /api/app/me/addresses/:id`         | cek ownership                                             |
| Hapus address        | `DELETE /api/app/me/addresses/:id`        | **hard delete** + cek ownership                           |
| Set address utama    | `PATCH /api/app/me/addresses/:id/primary` | set primary, unset lain (transaksi)                       |

### Out of scope (tidak dihandle di sini)

- **Ganti email** — sensitif (unique + idealnya verifikasi). Ditunda; modul/iterasi terpisah.
- **Email verification & password reset (lupa password)** — flow publik, bukan self-service authed. Modul terpisah.
- **Manajemen akun orang lain (admin)** — modul `application/users` (admin) terpisah; modul ini **hanya diri sendiri**.
- **Device/session management UI** ("daftar perangkat login") — data ada di `refresh_tokens`, endpoint listing belum dibuat.
- **2FA / MFA** — belum.

---

## 2. Arsitektur & Flow

### Layer map

```text
┌───────────────── me.route.ts ────────────────────────┐
│ Hono router, base /api/app/me                         │
│ use("*"): authMiddleware + requireActive (gate ACTIVE)│
│ "/", "/photo", "/password" + route("/addresses", …)   │  ← mount sub-module
└──────────┬───────────────────────────┬────────────────┘
           ▼ (profil/foto/password)     ▼ (warisi gate parent)
┌──── me.controller.ts ─────┐   ┌──── address/address.route.ts ────┐
│ getAccountId(c)           │   │ GET/POST/PATCH/DELETE /addresses* │
│ getValidated / parseBody  │   └──────────────┬────────────────────┘
│ sendSuccess(c, data, code)│                  ▼
└──────────┬────────────────┘   ┌──── address/address.controller.ts ┐
           ▼                     │ getAccountId (impor dari me.ctrl)  │
┌──── me.service.ts ────────┐   └──────────────┬─────────────────────┘
│ getProfile/updateProfile  │                  ▼
│ changePassword (argon2)   │   ┌──── address/address.service.ts ───┐
│ uploadPhoto/deletePhoto   │   │ list/create/update/delete/setPrim │
│ (sharp→webp, Bun.s3)      │   │ ownership guard + $transaction    │
└──────────┬────────────────┘   └──────────────┬─────────────────────┘
           │   me.shared.ts: findUserOrThrow / resolveOwnUserId (dipakai berdua)
           ▼                                    ▼
        Prisma → PostgreSQL   ·   Bun.s3 → object storage
```

### Mermaid: Update profil

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant R as PATCH /api/app/me
    participant A as authMiddleware
    participant S as meService
    participant DB as Prisma/PG

    U->>R: PATCH {first_name?, last_name?, phone?, whatsapp?} + Bearer
    R->>A: verify access token (stateless)
    A-->>R: c.user = {id=account_id, role, perms}
    R->>R: validate(RequestUpdateProfileSchema)
    R->>S: updateProfile(accountId, input)
    S->>DB: user.update where account_id=accountId
    DB-->>S: user
    S-->>R: profile
    R-->>U: 200 {data:{account, profile}}
```

### Mermaid: Upload foto (compress → webp → S3)

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant R as POST /api/app/me/photo
    participant S as meService
    participant IMG as sharp
    participant S3 as Bun.s3
    participant DB as Prisma/PG

    U->>R: multipart file (image) + Bearer
    R->>R: validate mime + size (≤5MB)
    R->>S: uploadPhoto(accountId, fileBuffer, mime)
    S->>IMG: resize(512) → webp(q80)
    IMG-->>S: webpBuffer
    S->>DB: user.findUnique (ambil photo lama)
    S->>S3: put users/{userId}/avatar-{ts}.webp
    opt photo lama ada
        S->>S3: delete key lama
    end
    S->>DB: user.update {photo: publicUrl}
    S-->>R: {photo}
    R-->>U: 200 {data:{photo}}
```

### Mermaid: Ganti password

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant R as PATCH /api/app/me/password
    participant S as meService
    participant DB as Prisma/PG

    U->>R: {current_password, new_password} + Bearer
    R->>S: changePassword(accountId, input)
    S->>DB: account.findUnique (ambil hash)
    S->>S: argon2.verify(hash, current_password)
    alt salah
        S-->>R: throw UnauthorizedError "Current password is incorrect"
        R-->>U: 401
    else benar
        S->>S: hash(new_password)
        S->>DB: account.update {password}
        S->>DB: refreshToken.updateMany where account_id, revoked_at:null → revoked_at=now
        S-->>R: {ok:true}
        R-->>U: 200  (FE: semua sesi di-revoke → re-login)
    end
```

---

## 3. DTO / Schema (SSOT)

**Source**: profil/foto/password → `me.schema.ts`; address (§3.3–3.5) → `address/address.schema.ts`; `ResponseOk` generik → `src/lib/api.response.ts`. Semua DTO ditarik dari Zod yang sama. **FE wajib mirror 1:1** — lihat `./frontend-integration.md`.

### 3.1 `RequestUpdateProfileSchema` — PATCH /api/app/me

```ts
export const RequestUpdateProfileSchema = z.object({
    first_name: z.string().min(1).max(100).optional(),
    last_name: z.string().min(1).max(100).nullable().optional(),
    phone: z.string().min(1).max(30).nullable().optional(),
    whatsapp: z.string().min(1).max(30).nullable().optional(),
});
export type RequestUpdateProfileDTO = z.infer<
    typeof RequestUpdateProfileSchema
>;
```

| Field        | Type             | Required | Konstrain            | Catatan                             |
| :----------- | :--------------- | :------- | :------------------- | :---------------------------------- |
| `first_name` | `string`         | ❌       | `min(1)`, `max(100)` | absent = tak diubah                 |
| `last_name`  | `string \| null` | ❌       | `min(1)`, `max(100)` | `null` = clear; absent = tak diubah |
| `phone`      | `string \| null` | ❌       | `min(1)`, `max(30)`  | `null` = clear                      |
| `whatsapp`   | `string \| null` | ❌       | `min(1)`, `max(30)`  | `null` = clear                      |

> Konvensi PATCH: **absent = tidak diubah**, `null` = clear eksplisit (`CONVENTIONS.md §6`). `first_name` tak boleh `null` (kolom NOT NULL).

### 3.2 `RequestChangePasswordSchema` — PATCH /api/app/me/password

```ts
export const RequestChangePasswordSchema = z.object({
    current_password: z.string().min(1).max(128),
    new_password: z.string().min(8).max(128),
});
export type RequestChangePasswordDTO = z.infer<
    typeof RequestChangePasswordSchema
>;
```

| Field              | Type     | Required | Konstrain            | Catatan                                   |
| :----------------- | :------- | :------- | :------------------- | :---------------------------------------- |
| `current_password` | `string` | ✅       | `min(1)`, `max(128)` | `min(1)` longgar — salah → 401, bukan 400 |
| `new_password`     | `string` | ✅       | `min(8)`, `max(128)` | argon2id sebelum simpan                   |

### 3.3 `RequestCreateAddressSchema` — POST /api/app/me/addresses

```ts
export const RequestCreateAddressSchema = z.object({
    label: z.string().min(1).max(50).nullable().optional(),
    line1: z.string().min(1).max(255),
    line2: z.string().min(1).max(255).nullable().optional(),
    city: z.string().min(1).max(100),
    province: z.string().min(1).max(100).nullable().optional(),
    postal_code: z.string().min(1).max(20).nullable().optional(),
    country: z.string().min(1).max(100).default("Indonesia"),
    is_primary: z.boolean().default(false),
});
export type RequestCreateAddressDTO = z.infer<
    typeof RequestCreateAddressSchema
>;
```

| Field         | Type             | Required | Default       | Konstrain                               |
| :------------ | :--------------- | :------- | :------------ | :-------------------------------------- |
| `label`       | `string \| null` | ❌       | —             | `max(50)`                               |
| `line1`       | `string`         | ✅       | —             | `min(1)`, `max(255)`                    |
| `line2`       | `string \| null` | ❌       | —             | `max(255)`                              |
| `city`        | `string`         | ✅       | —             | `min(1)`, `max(100)`                    |
| `province`    | `string \| null` | ❌       | —             | `max(100)`                              |
| `postal_code` | `string \| null` | ❌       | —             | `max(20)`                               |
| `country`     | `string`         | ❌       | `"Indonesia"` | `max(100)`                              |
| `is_primary`  | `boolean`        | ❌       | `false`       | `true` → unset primary lain (transaksi) |

### 3.4 `RequestUpdateAddressSchema` — PATCH /api/app/me/addresses/:id

```ts
// `country`/`is_primary` di-override TANPA .default agar field absen tidak menyuntik
// nilai default (yang akan menimpa data eksisting saat PATCH parsial — CONVENTIONS §6).
export const RequestUpdateAddressSchema =
    RequestCreateAddressSchema.partial().extend({
        country: z.string().min(1).max(100).optional(),
        is_primary: z.boolean().optional(),
    });
export type RequestUpdateAddressDTO = z.infer<
    typeof RequestUpdateAddressSchema
>;
```

Semua field optional (partial update), **tanpa default** — absent = tidak diubah. `is_primary: true` → unset primary lain dalam transaksi (lihat juga endpoint khusus §3.5).

### 3.5 Path param — address `:id` (`RequestAddressParamSchema`)

Source: `address/address.schema.ts`. Divalidasi via `validate("param", RequestAddressParamSchema)` (bukan uuid → 400).

```ts
export const RequestAddressParamSchema = z.object({ id: z.guid() }); // Zod v4 top-level
export type RequestAddressParamDTO = z.infer<typeof RequestAddressParamSchema>;
```

Dipakai endpoint `PATCH/DELETE /api/app/me/addresses/:id` & `PATCH …/:id/primary` (yang terakhir tanpa body).

### 3.6 Response shapes (TS — kontrak)

Semua sukses dibungkus `{ status:"success", data, query? }`. Account status = union inline `"PENDING" | "ACTIVE" | "SUSPENDED"` (Prisma `STATUS`) — **bukan** `STATUS` generik di FE `@/shared/types`.

```ts
type MeAccount = {
    id: string;
    email: string;
    status: "PENDING" | "ACTIVE" | "SUSPENDED";
    role: string; // Role.slug
    created_at: string; // ISO 8601 UTC
};
type MeProfileFields = {
    first_name: string;
    last_name: string | null;
    photo: string | null; // URL publik S3
    phone: string | null;
    whatsapp: string | null;
};
type AddressData = {
    id: string;
    label: string | null;
    line1: string;
    line2: string | null;
    city: string;
    province: string | null;
    postal_code: string | null;
    country: string;
    is_primary: boolean;
    created_at: string;
    updated_at: string;
};

// GET /api/app/me → 200 ; PATCH /api/app/me → 200
type ResponseMeProfileDTO = { account: MeAccount; profile: MeProfileFields };

// POST /api/app/me/photo → 200
type ResponsePhotoDTO = { photo: string };

// DELETE /api/app/me/photo → 200 ; PATCH /api/app/me/password → 200 ;
// DELETE /api/app/me/addresses/:id → 200
type ResponseOkDTO = { ok: true };

// GET /api/app/me/addresses → 200
type ResponseAddressListDTO = { addresses: AddressData[] };

// POST /api/app/me/addresses → 201 ; PATCH .../:id → 200 ; PATCH .../:id/primary → 200
type ResponseAddressItemDTO = { address: AddressData };
```

---

## 4. Routing

Semua endpoint protected (Bearer) + account harus `ACTIVE`. Envelope & error contract → `CONVENTIONS.md` / `ERROR_HANDLING.md` (jangan duplikasi).

| #   | Method | Path                                | Body / Param               | Resp (status)                | Error utama                     |
| :-- | :----- | :---------------------------------- | :------------------------- | :--------------------------- | :------------------------------ |
| 1   | GET    | `/api/app/me`                       | —                          | `200 ResponseMeProfileDTO`   | `401`, `403` not active         |
| 2   | PATCH  | `/api/app/me`                       | `RequestUpdateProfileDTO`  | `200 ResponseMeProfileDTO`   | `400`, `401`, `403`             |
| 3   | POST   | `/api/app/me/photo`                 | multipart `file`           | `200 ResponsePhotoDTO`       | `400` tipe/ukuran, `401`, `413` |
| 4   | DELETE | `/api/app/me/photo`                 | —                          | `200 ResponseOkDTO`          | `401`                           |
| 5   | PATCH  | `/api/app/me/password`              | `RequestChangePasswordDTO` | `200 ResponseOkDTO`          | `400`, `401` wrong current      |
| 6   | GET    | `/api/app/me/addresses`             | —                          | `200 ResponseAddressListDTO` | `401`                           |
| 7   | POST   | `/api/app/me/addresses`             | `RequestCreateAddressDTO`  | `201 ResponseAddressItemDTO` | `400`, `401`                    |
| 8   | PATCH  | `/api/app/me/addresses/:id`         | `RequestUpdateAddressDTO`  | `200 ResponseAddressItemDTO` | `400`, `401`, `404`             |
| 9   | DELETE | `/api/app/me/addresses/:id`         | —                          | `200 ResponseOkDTO`          | `401`, `404`                    |
| 10  | PATCH  | `/api/app/me/addresses/:id/primary` | —                          | `200 ResponseAddressItemDTO` | `401`, `404`                    |

**Status code (match controller):** create address = **201**; sisanya **200**. Tidak ada 202 (tak ada async).

**Header klien:** `Authorization: Bearer <accessToken>` (wajib semua); `Content-Type: application/json` (endpoint berbody JSON); `multipart/form-data` untuk upload foto.

---

## 5. Database / Index

Tidak ada model baru. **Satu perubahan schema** (lihat TODO §10): drop soft-delete di `Address` (keputusan: address = **hard delete**).

```prisma
model Address {
  id          String   @id @default(uuid())
  user_id     String
  user        User     @relation(fields: [user_id], references: [id], onDelete: Cascade)
  label       String?  @db.VarChar(50)
  line1       String   @db.VarChar(255)
  line2       String?  @db.VarChar(255)
  city        String   @db.VarChar(100)
  province    String?  @db.VarChar(100)
  postal_code String?  @db.VarChar(20)
  country     String   @default("Indonesia") @db.VarChar(100)
  is_primary  Boolean  @default(false)
  created_at  DateTime @default(now())
  updated_at  DateTime @updatedAt
  // deleted_at DROPPED — address hard-delete (lihat CONVENTIONS.md §3)

  @@index([user_id])
  @@index([user_id, is_primary])
  @@map("addresses")
}
```

**Pemetaan query → index (semua ter-cover, tanpa index baru):**

| Query (service)                                            | `where`                   | Index                               |
| :--------------------------------------------------------- | :------------------------ | :---------------------------------- |
| `user.findUnique({ account_id })`                          | `User.account_id`         | `@unique` ✅                        |
| `address.findMany({ user_id })`                            | `Address.user_id`         | `@@index([user_id])` ✅             |
| `address.findFirst({ id, user_id })` (ownership)           | PK + `user_id`            | `@id` ✅                            |
| `address.updateMany({ user_id, is_primary:true })` (unset) | `[user_id, is_primary]`   | `@@index([user_id, is_primary])` ✅ |
| `account.findUnique({ id })` / `update`                    | PK                        | `@id` ✅                            |
| `refreshToken.updateMany({ account_id, revoked_at:null })` | `RefreshToken.account_id` | `@@index([account_id])` ✅          |

**Konvensi yang berubah:** `CONVENTIONS.md §3` — keluarkan `addresses` dari daftar soft-delete (jadi `accounts`, `users` saja). `DATABASE.md` — hapus `deleted_at` dari node `Address` di ERD.

---

## 6. Error catalog

| HTTP | Class               | Message                                                         | Trigger                                                                                 |
| :--- | :------------------ | :-------------------------------------------------------------- | :-------------------------------------------------------------------------------------- |
| 400  | `ValidationError`   | `"Validation failed"` + `details.issues[]`                      | Body tidak match Zod                                                                    |
| 400  | `ValidationError`   | `"Unsupported image type"`                                      | Foto bukan jpeg/png/webp                                                                |
| 401  | `UnauthorizedError` | `"Bearer token required"` / `"Invalid or expired access token"` | authMiddleware                                                                          |
| 401  | `UnauthorizedError` | `"Current password is incorrect"`                               | Ganti password, `current_password` salah                                                |
| 401  | `UnauthorizedError` | `"Account not found"`                                           | Account/user dari token (stateless) tak ada di DB (mis. akun terhapus) → FE re-login    |
| 403  | `ForbiddenError`    | `"Account is not active"`                                       | Status bukan `ACTIVE`                                                                   |
| 404  | `NotFoundError`     | `"Address not found"`                                           | Address `:id` tidak ada **atau** bukan milik user (tidak bedakan → hindari enumeration) |
| 413  | `ApiError(413)`     | `"Image too large"`                                             | File foto > 5MB                                                                         |

> Wrong `current_password` = **401** (bukan 400) supaya konsisten dengan semantik kredensial gagal dan tidak bocor lewat shape ValidationError.

---

## 7. Testing ✅

**Lokasi:** profil/foto/password → `api/src/test/me/{me.service,me.route}.test.ts`; address → `api/src/test/me/address/{address.service,address.route}.test.ts`. Real-DB (reset per test); S3 & sharp di-mock di `src/test/setup.ts` (`s3Mocks`/`imageMocks`, lihat `backend-testing`).

**Cakupan minimum:**

- Profile: update happy, partial (absent vs null), reject `first_name:null`.
- Password: happy + revoke semua refresh token; wrong current → 401.
- Photo: webp conversion dipanggil, S3 put key benar, replace hapus objek lama, mime/size invalid → 400/413.
- Address: create (201) + is_primary unset lain; list hanya milik sendiri; update/delete address orang lain → 404; set-primary transaksi (tepat satu primary).
- Auth gate: tanpa Bearer → 401; account non-ACTIVE → 403.

**Contract test (gate §C ./frontend-integration.md):** response asli lolos `safeParse` schema response.

```bash
cd api && bun test src/test/me
```

---

## 8. Konfigurasi baru (env + deps)

**Deps:** `bun add sharp` (image → webp). `Bun.s3` built-in (jangan `@aws-sdk`).

**Env (`api/.env*`, divalidasi di `src/config/env.ts`):**

| Key                    | Contoh                              | Catatan                                            |
| :--------------------- | :---------------------------------- | :------------------------------------------------- |
| `S3_BUCKET`            | `erp-mandalika`                     | nama bucket                                        |
| `S3_REGION`            | `ap-southeast-1`                    | region (atau `auto` utk R2)                        |
| `S3_ACCESS_KEY_ID`     | …                                   | kredensial                                         |
| `S3_SECRET_ACCESS_KEY` | …                                   | kredensial                                         |
| `S3_ENDPOINT`          | `https://…r2.cloudflarestorage.com` | opsional (non-AWS / R2 / MinIO)                    |
| `S3_PUBLIC_URL`        | `https://cdn.example.com`           | prefix URL publik objek → disimpan di `User.photo` |

**Aturan foto:** input jpeg/png/webp, max **5MB**; output **webp** (quality 80), resize max **512×512** (avatar); key `users/{user_id}/avatar-{timestamp}.webp`; `User.photo = ${S3_PUBLIC_URL}/${key}`. Replace/delete → derive key dari URL → `Bun.s3` delete.

---

## 9. Catatan keamanan & desain

- **Isolasi data:** tidak ada endpoint menerima `user_id`/`account_id` dari klien — selalu dari token. Address di-guard `where: { id, user_id: ownUserId }`.
- **Ganti password = revoke semua sesi.** Cookie refresh ber-path `/api/auth` → **tidak** terkirim ke `/api/app/me`, jadi sesi "current" tak bisa dikecualikan di sini. Konsekuensi: setelah ganti password, **semua** refresh family di-revoke; FE harus arahkan user **re-login** (access token lama masih valid sampai `exp` karena stateless — UX: paksa logout di FE).
- **Single primary:** dijamin di service via `$transaction` (unset `is_primary` address lain milik user sebelum set yang baru). Tidak diandalkan unique constraint DB (boleh 0 primary saat belum ada address).

---

## 10. TODO — layer lengkap

Checklist implementasi layer-by-layer (Fase BE-0…BE-5 + Fase FE) ada di file terpisah: **[`./TODO.md`](./TODO.md)**.

---

## 11. Referensi silang

- **Frontend integration (kontrak BE→FE):** [`./frontend-integration.md`](./frontend-integration.md)
- **Konvensi global:** [`../../../api/docs/CONVENTIONS.md`](../../../api/docs/CONVENTIONS.md) · [`ERROR_HANDLING.md`](../../../api/docs/ERROR_HANDLING.md) · [`AUTH.md`](../../../api/docs/AUTH.md) · [`DATABASE.md`](../../../api/docs/DATABASE.md)
- **Auth (session bootstrap):** [`../../auth/README.md`](../../auth/README.md)
- **Skill:** `backend-dev-flow` (+ `backend-database`, `backend-schema-dto`, `backend-service`, `backend-controller-routes`, `backend-testing`), `frontend-dev-flow`, `module-documentation`.
- **External:** [Bun S3 API](https://bun.sh/docs/api/s3) · [sharp — webp](https://sharp.pixelplumbing.com/api-output#webp)
