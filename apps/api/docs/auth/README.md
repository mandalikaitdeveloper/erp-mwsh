# Module: Auth (PASETO v3.local + Refresh Token Rotation)

**Base path**: `/api/auth` (di-mount di `app.ts` via `app.route("/api/auth", authRoute)`; auth & infra di luar namespace core feature `/api/app/[module]`)
**Source**: `api/src/modules/auth/` (di luar `modules/application/` — infra module)
**Tests**: `api/src/test/auth/*.test.ts`, `api/src/lib/{password,paseto}.test.ts`
**Prisma models**: `Account`, `User`, `Division`, `Position`, `Address`, `RefreshToken`, `SuspiciousActivity`

> **⚠️ BREAKING MIGRATION:** Tabel `roles`, `role_permissions`, `permissions` **dihapus**. Diganti `divisions` + `positions` (`permissions String[]`). `accounts.role_id` → `accounts.position_id`. Lihat [`docs/application/rbac/README.md`](../application/rbac/README.md) untuk full design.
**Library**: [`paseto`](https://www.npmjs.com/package/paseto) (panva) v3.local

Modul otentikasi stateless berbasis **PASETO v3.local** dengan refresh-token rotation + reuse detection. Mendukung dua transport klien sekaligus: browser SPA (httpOnly cookie + Authorization header) dan mobile native (Authorization header only). Tidak ada session di Redis — verifikasi access token cuma decrypt + cek `exp` (zero DB hit di hot path).

> **Catatan khusus**:
>
> - **Stateless hot path**. `GET /api/auth/me` dan endpoint terproteksi lainnya tidak menyentuh DB untuk verify bearer — cuma `paseto.V3.decrypt`. Refresh token & logout-lah yang butuh DB.
> - **v3.local, bukan v4.local**. Library `paseto` (panva) belum implementasi v4.local. v3.local memakai AES-256-CTR + HMAC-SHA384 (NIST-approved), karakteristik publik identik: opaque, simetris, server-only verify.
> - **Refresh token wajib di-track**. Stateless tidak berarti tanpa state — refresh token MUST punya row di `refresh_tokens` untuk: revocation (logout/ganti password), rotation, reuse detection (deteksi pencurian token).
> - **CSRF middleware sengaja dibuang**. Access token dikirim via `Authorization: Bearer` (browser tidak auto-attach header → no CSRF risk). Untuk refresh-cookie di SPA, defense memakai `SameSite=Strict` + `Origin` allowlist (`middleware/origin.ts`), bukan synchronizer token.

---

## 1. Scope & Fitur

| Fitur                        | Endpoint                | Catatan                                                  |
| :--------------------------- | :---------------------- | :------------------------------------------------------- |
| Register user baru           | `POST /api/auth/register`   | Password di-hash argon2id (Bun.password). Duplicate → 409. |
| Login (issue token pair)     | `POST /api/auth/login`      | Issue access + refresh + httpOnly cookie. Wrong creds → 401. |
| Rotate refresh token         | `POST /api/auth/refresh`    | Origin-guarded di production. Reuse detection aktif.     |
| Logout (revoke family)       | `POST /api/auth/logout`     | Idempotent. Revoke semua token aktif dalam family.       |
| Get current user             | `GET /api/auth/me`          | Bearer token wajib. Stateless verify.                    |

### Out of scope (tidak dihandle di sini)

- **RBAC / role-based authorization** — Dihandle di modul `rbac` (`Division` + `Position`). Token embed `perms: string[]` dari `position.permissions`; enforcement via `requirePerm()` middleware. Lihat [`docs/application/rbac/README.md`](../application/rbac/README.md).
- **Email verification & password reset** — belum diimplementasikan.
- **OAuth / social login** — modul terpisah saat dibutuhkan.
- **Account lockout / brute-force protection** — saat ini hanya rate limiter global di `app.ts`.
- **Multi-factor (TOTP/SMS)** — belum diimplementasikan.
- **Device management UI** ("show me my logged-in devices") — data sudah ada di `refresh_tokens` (`user_agent`, `ip`, `family_id`), endpoint listing belum dibuat.

---

## 2. Arsitektur & Flow

### Layer map

```text
┌───────────────── auth.route.ts ──────────────────────┐
│ Hono router + validate("json", <Schema>)             │
│   /register · /login · /refresh · /logout · /me      │
│   middleware: originGuard (refresh), authMiddleware  │
└──────────────────────┬───────────────────────────────┘
                       ▼
┌─────────────── auth.controller.ts ───────────────────┐
│ - Parse body via getValidated<T>()                   │
│ - Get device meta (UA + IP via getConnInfo)          │
│ - Issue/clear httpOnly cookie (SameSite=Strict)      │
│ - Call authService.{register,login,refresh,...}      │
└──────────────────────┬───────────────────────────────┘
                       ▼
┌──────────────── auth.service.ts ─────────────────────┐
│ - Bun.password (argon2id) hash/verify                │
│ - paseto.V3.encrypt/decrypt (access + refresh)       │
│ - prisma.refreshToken: create/findUnique/update      │
│ - Reuse detection → revoke entire family             │
└──────────────────────┬───────────────────────────────┘
                       ▼
              Prisma → PostgreSQL
              (Redis hanya untuk rate limit & BullMQ)
```

### Mermaid: Login flow

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant FE as Frontend
    participant R as /api/auth/login
    participant S as authService
    participant DB as Prisma/PG

    U->>FE: submit email+password
    FE->>R: POST /api/auth/login {email,password}
    R->>R: validate(loginSchema)
    R->>S: login(input, device)
    S->>DB: findUnique Account by email
    DB-->>S: account | null
    alt account not found OR password wrong
        S-->>R: throw UnauthorizedError
        R-->>FE: 401 "Invalid credentials"
    else status !== ACTIVE
        S-->>R: throw ForbiddenError
        R-->>FE: 403 "Account is not active"
    else valid
        S->>S: Bun.password.verify(hash, plain)
        S->>S: newJti(), newFamilyId()
        S->>DB: refreshToken.create({jti, family_id, account_id, expires_at, ua, ip})
        S->>S: V3.encrypt access (sub, role, perms, type=access)
        S->>S: V3.encrypt refresh (sub, jti, fid, type=refresh)
        S-->>R: {user, accessToken, refreshToken, ttls}
        R->>R: setCookie REFRESH-TOKEN (HttpOnly; SameSite=Strict; Path=/auth)
        R-->>FE: 200 {data:{user, tokens, ttls}}
    end
```

### Mermaid: Refresh flow + reuse detection

```mermaid
sequenceDiagram
    autonumber
    actor C as Client
    participant R as /api/auth/refresh
    participant O as originGuard
    participant S as authService
    participant DB as Prisma/PG

    C->>R: POST /api/auth/refresh (body.refreshToken OR cookie)
    R->>O: check Origin (production only)
    O-->>R: ok | 403
    R->>S: refresh(refreshToken, device)
    S->>S: V3.decrypt → claims{sub,jti,fid,type}
    S->>DB: findUnique RefreshToken by jti
    DB-->>S: record | null
    alt record null
        S-->>R: throw "Refresh token not recognized"
    else record.revoked_at OR replaced_by_id set
        Note over S,DB: REUSE DETECTED (token theft)
        S->>DB: updateMany refreshToken WHERE family_id=X AND revoked_at IS NULL<br/>SET revoked_at=now()
        S-->>R: throw "Refresh token reuse detected" (401)
    else record.expires_at < now
        S-->>R: throw "Refresh token expired" (401)
    else valid
        S->>S: newJti()
        S->>DB: refreshToken.create({jti:new, family_id:same, account_id, ...})
        S->>DB: refreshToken.update WHERE id=old SET revoked_at=now, replaced_by_id=new
        S->>S: V3.encrypt new access + new refresh
        S-->>R: {accessToken, refreshToken, ttls}
        R-->>C: 200 + Set-Cookie (new refresh)
    end
```

### Mermaid: Logout flow

```mermaid
sequenceDiagram
    autonumber
    actor C as Client
    participant R as /api/auth/logout
    participant S as authService
    participant DB as Prisma/PG

    C->>R: POST /api/auth/logout (cookie or body.refreshToken)
    R->>S: logout(refreshToken)
    alt token undefined OR garbage
        S-->>R: return (no-op)
    else valid
        S->>S: V3.decrypt → claims.fid
        S->>DB: updateMany refreshToken WHERE family_id=fid AND revoked_at IS NULL<br/>SET revoked_at=now()
    end
    S-->>R: void
    R->>R: deleteCookie REFRESH-TOKEN
    R-->>C: 200 {data:{ok:true}}
```

---

## 3. DTO / Schemas (end-to-end SSOT)

**Source**: `api/src/modules/auth/auth.schema.ts`. Semua DTO ditarik dari Zod schema yang sama (Single Source of Truth). **FE wajib mirror schema ini 1:1** — lihat `./frontend-integration.md`.

### 3.1 `RequestRegisterSchema` — POST /api/auth/register

**Zod chain (verbatim dari `auth.schema.ts`)**:

```ts
export const RequestRegisterSchema = z.object({
    email: z.string().email().max(100),
    password: z.string().min(8).max(128)
        .regex(/[A-Z]/, "Must contain at least one uppercase letter")
        .regex(/[a-z]/, "Must contain at least one lowercase letter")
        .regex(/[0-9]/, "Must contain at least one number")
        .regex(/[^A-Za-z0-9]/, "Must contain at least one special character"),
    first_name: z.string().min(1).max(100),
    last_name: z.string().min(1).max(100).optional(),
});

export type RequestRegisterDTO = z.infer<typeof RequestRegisterSchema>;
```

**Field detail**:

| Field        | Type      | Required | Default | Constraint               | Error msg            | Catatan                                       |
| :----------- | :-------- | :------- | :------ | :----------------------- | :------------------- | :-------------------------------------------- |
| `email`      | `string`  | ✅       | —       | `email()`, `max(100)`    | (default Zod)        | Disimpan apa adanya; unique constraint di DB. |
| `password`   | `string`  | ✅       | —       | `min(8)`, `max(128)`     | (default Zod)        | Hashed argon2id sebelum disimpan.             |
| `first_name` | `string`  | ✅       | —       | `min(1)`, `max(100)`     | (default Zod)        | Nama depan user. **Wajib diisi.**             |
| `last_name`  | `string`  | ❌       | `null`  | `min(1)`, `max(100)`     | (default Zod)        | Nama belakang, disimpan `null` kalau tidak dikirim. |

### 3.2 `RequestLoginSchema` — POST /api/auth/login

**Zod chain**:

```ts
export const RequestLoginSchema = z.object({
    email: z.string().email().max(100),
    password: z.string().min(1).max(128),
});

export type RequestLoginDTO = z.infer<typeof RequestLoginSchema>;
```

**Field detail**:

| Field      | Type     | Required | Default | Constraint               | Catatan                                                |
| :--------- | :------- | :------- | :------ | :----------------------- | :----------------------------------------------------- |
| `email`    | `string` | ✅       | —       | `email()`, `max(100)`    | —                                                      |
| `password` | `string` | ✅       | —       | `min(1)`, `max(128)`     | `min(1)` di login (bukan 8) supaya wrong-creds tidak leak constraint via 422. |

### 3.3 `RequestRefreshSchema` — POST /api/auth/refresh

**Zod chain**:

```ts
export const RequestRefreshSchema = z.object({
    refreshToken: z.string().min(1).optional(),
});

export type RequestRefreshDTO = z.infer<typeof RequestRefreshSchema>;
```

**Field detail**:

| Field          | Type     | Required | Default | Constraint  | Catatan                                                                     |
| :------------- | :------- | :------- | :------ | :---------- | :-------------------------------------------------------------------------- |
| `refreshToken` | `string` | ❌       | —       | `min(1)`    | Optional di body — server fallback ke cookie `REFRESH-TOKEN`. Wajib salah satu (body ATAU cookie); kalau dua-duanya kosong → 401 "Refresh token required". |

### 3.4 Response shapes (TS)

Semua response sukses dibungkus `ApiResponse.sendSuccess` (`api/src/lib/api.response.ts`):

```ts
type ApiSuccessResponse<T> = {
    query?: unknown;
    status: "success";
    data: T;
};
```

Error pakai `errorHandler` (`api/src/middleware/error.handler.ts`):

```ts
type ApiErrorResponse = {
    success: false;
    error: string;        // err.name (mis. "UnauthorizedError", "ValidationError")
    message: string;
    details?: unknown;    // hanya untuk ZodError
    requestId: string;
};
```

Payload data per endpoint:

```ts
// POST /api/auth/register → 201
type RegisterResponseData = {
    account: {
        id: string;
        email: string;
        status: "PENDING" | "ACTIVE" | "SUSPENDED";
        created_at: string;
        user: { first_name: string; last_name: string | null };
    };
};

// POST /api/auth/login → 200  (+Set-Cookie REFRESH-TOKEN)
type LoginResponseData = {
    user: {
        id: string;
        email: string;
        status: "PENDING" | "ACTIVE" | "SUSPENDED";
        role: string;                // Position.slug
        permissions: string[];       // Position.permissions (String[])
        profile: { first_name: string; last_name: string | null; photo: string | null };
    };
    accessToken: string;             // "v3.local.<base64url>"
    refreshToken: string;            // "v3.local.<base64url>"
    accessTokenExpiresIn: number;    // detik
    refreshTokenExpiresIn: number;   // detik
};

// POST /api/auth/refresh → 200
type RefreshResponseData = {
    accessToken: string;
    refreshToken: string;
    accessTokenExpiresIn: number;
    refreshTokenExpiresIn: number;
};

// POST /api/auth/logout → 200
type LogoutResponseData = { ok: true };

// GET /api/auth/me → 200
type MeResponseData = {
    account: {
        id: string;
        email: string;
        status: "PENDING" | "ACTIVE" | "SUSPENDED";
        role: string;                // Position.slug
        permissions: string[];       // Position.permissions (String[])
        profile: { first_name: string; last_name: string | null; photo: string | null };
        created_at: string;
    };
};
```

### 3.5 PASETO claims (internal — tidak terlihat klien)

```ts
type AccessClaims  = { sub: string; role: string; perms: string[]; type: "access" };
type RefreshClaims = { sub: string; jti: string; fid: string; type: "refresh" };
```

`sub` = `Account.id`. `role` = `Position.slug`. `perms` = `Position.permissions` snapshot saat login (token = cache; no DB query di hot path). `jti` = ID unik refresh row. `fid` = `family_id` (mengikat satu chain rotation). Klien tidak perlu (dan tidak bisa) baca claims — token opaque karena v3.local di-encrypt.

---

## 4. Routing untuk integrasi Frontend

### 4.1 Endpoint table

| #  | Method | Path             | Body / Query                                | Response (status)             | Error utama                                                            |
| :- | :----- | :--------------- | :------------------------------------------ | :---------------------------- | :--------------------------------------------------------------------- |
| 1  | POST   | `/api/auth/register` | `RequestRegisterDTO`                        | `201` `{account}`             | `422` Zod, `409` "Email already registered"                            |
| 2  | POST   | `/api/auth/login`    | `RequestLoginDTO`                           | `200` `{user, tokens, ttls}` + `Set-Cookie REFRESH-TOKEN` | `422` Zod, `401` "Invalid credentials", `403` "Account is not active" |
| 3  | POST   | `/api/auth/refresh`  | `RequestRefreshDTO` body **atau** cookie `REFRESH-TOKEN` | `200` `{tokens, ttls}` + `Set-Cookie` | `422` Zod, `401` reuse/unknown/expired/invalid, `403` Origin (prod)    |
| 4  | POST   | `/api/auth/logout`   | `{refreshToken?}` body **atau** cookie      | `200` `{ok:true}` + `Clear-Cookie` | — (idempotent: invalid/missing token tetap 200)                       |
| 5  | GET    | `/api/auth/me`       | (none)                                      | `200` `{user}`                | `401` "Bearer token required" / "Invalid or expired access token"      |

### 4.2 Header & auth contract

**Klien kirim:**
- `Content-Type: application/json` untuk semua endpoint dengan body.
- `Authorization: Bearer <accessToken>` untuk `/api/auth/me` (dan endpoint protected lainnya yang nanti dipasangi `authMiddleware`).
- `Origin: https://<allowed-origin>` untuk `/api/auth/refresh` di production (allowlist di `CORS_ORIGINS`).
- `Cookie: REFRESH-TOKEN=<token>` opsional di `/api/auth/refresh` dan `/api/auth/logout` (browser auto-attach kalau pakai `withCredentials`/`credentials: "include"`).

**Server set:**
- `Set-Cookie: REFRESH-TOKEN=<token>; HttpOnly; SameSite=Strict; Path=/auth; Max-Age=<ttl>` di response login & refresh (production juga `Secure` + `Domain` kalau `COOKIE_DOMAIN` di-set).
- Cookie hanya dikirim ke path `/api/auth/*`, bukan ke seluruh app — minimalkan attack surface.

**CORS:**
- `allowMethods` & `allowHeaders` ada di `corsConfig` (`api/src/config/env.ts`). Default sudah include `Content-Type`, `Authorization`.
- `credentials: true` aktif → klien browser **wajib** pakai `credentials: "include"` / `withCredentials: true` saat call endpoint yang butuh cookie.

### 4.3 Konvensi response

Body response **selalu** punya bentuk `{status: "success", data: ...}` (success) atau `{success: false, error, message, requestId}` (error). FE wajib:

1. Cek HTTP status code dulu (201/200 vs 4xx/5xx).
2. Parse JSON; ambil `data` (success) atau `message` (error).
3. Tampilkan `error.message` ke user; log `requestId` untuk korelasi server.

### 4.4 TanStack Query snippet

Detail wiring (queryKey, mutationKey, invalidation, hook split) ada di **[`./frontend-integration.md`](./frontend-integration.md)**. Tabel di atas ini sumber kebenaran tunggal untuk path + status code; jangan duplikasi.

---

## 5. Database / Indexes

Skema DB menggunakan **pemisahan credentials vs profile**: model `Account` menyimpan email/password/status/role, sedangkan model `User` menyimpan profil (nama, foto, telepon, dll). **RBAC sepenuhnya tabel-based** (configurable) — bukan enum. 5 roles di-seed: `DEVELOPER`, `SUPER_ADMIN`, `ADMIN`, `MANAGER`, `STAFF`. Register otomatis meng-assign role `STAFF`.

### 5.1 Model `Account`

```prisma
model Account {
  id            String         @id @default(uuid())
  email         String         @unique @db.VarChar(100)
  password      String         @db.Text
  status        STATUS         @default(PENDING)
  position_id   String
  position      Position       @relation(fields: [position_id], references: [id])
  created_at    DateTime       @default(now())
  updated_at    DateTime       @updatedAt
  deleted_at    DateTime?
  user          User?
  refreshTokens RefreshToken[]

  @@index([position_id])
  @@index([email, status])
  @@index([deleted_at])
  @@map("accounts")
}
```

- `email` unique constraint → P2002 saat duplicate register → service map ke `ConflictError(409)`.
- `password` bertipe Text (argon2id hash bisa >255 char tergantung parameter).
- `status` enum `STATUS` (`PENDING`, `ACTIVE`, `SUSPENDED`). Register mengisi `ACTIVE` (email-verify di-skip untuk sementara).
- `deleted_at` nullable → soft-delete; `login` cek `deleted_at !== null` untuk tampilkan "Invalid credentials".

### 5.2 Model `User` (profile)

```prisma
model User {
  id         String    @id @default(uuid())
  account_id String    @unique
  first_name String    @db.VarChar(100)
  last_name  String?   @db.VarChar(100)
  photo      String?
  phone      String?
  whatsapp   String?
  created_at DateTime  @default(now())
  updated_at DateTime  @updatedAt
  deleted_at DateTime?
  addresses  Address[]
  account    Account   @relation(fields: [account_id], references: [id], onDelete: Cascade)

  @@index([first_name])
  @@index([first_name, last_name])
  @@index([deleted_at])
  @@index([first_name, deleted_at])
  @@map("users")
}
```

- `account_id` @unique → relasi 1:1 dengan `Account`.
- `first_name` wajib; `last_name` nullable.
- `onDelete: Cascade` dari `Account` → delete account otomatis drop profil.

### 5.3 Model `Division` & `Position` (RBAC)

> **⚠️ Diganti dari `Role`/`Permission`/`RolePermission`** — lihat [`docs/application/rbac/README.md`](../application/rbac/README.md) untuk full design & migration guide.

```prisma
model Division {
  id         String     @id @default(uuid())
  name       String     @db.VarChar(100)
  slug       String     @unique @db.VarChar(100)
  is_active  Boolean    @default(true)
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
  permissions String[]  // permission keys, e.g. ["inventory:view", "inventory:create"]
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

- 5 roles di-seed: `DEVELOPER`, `SUPER_ADMIN`, `ADMIN`, `MANAGER`, `STAFF`. Register assign `STAFF` (`DEFAULT_ROLE_SLUG`).
- `Role.slug` = nilai yang masuk ke PASETO `AccessClaims.role`.
- `Permission.key` = string yang masuk ke `AccessClaims.perms[]`.

### 5.4 Model `RefreshToken`

```prisma
model RefreshToken {
  id             String    @id @default(cuid())
  jti            String    @unique @db.VarChar(64)
  family_id      String    @db.VarChar(32)
  account_id     String
  account        Account   @relation(fields: [account_id], references: [id], onDelete: Cascade)
  expires_at     DateTime
  revoked_at     DateTime?
  replaced_by_id String?
  user_agent     String?   @db.VarChar(500)
  ip             String?   @db.VarChar(45)
  created_at     DateTime  @default(now())

  @@index([account_id])
  @@index([family_id])
  @@index([expires_at])
  @@map("refresh_tokens")
}
```

- `jti` unique → primary lookup saat refresh (`findUnique`).
- `family_id` index → cepat `updateMany WHERE family_id=X` saat reuse detection / logout.
- `account_id` index → bisa support "revoke all sessions for account" di masa depan.
- `expires_at` index → cron cleanup (TBD: tambah scheduled job untuk delete row `expires_at < now()`).
- `onDelete: Cascade` dari `Account` → delete account otomatis drop semua refresh token miliknya.
- Semua field memakai **snake_case** (sinkron dengan Prisma mapping).

### 5.6 Migrations

Saat ini schema di-deploy dengan `prisma db push` (no migrations folder). Saat workflow migrasi dimulai, jalankan `bunx prisma migrate dev --name auth_account_rbac_refresh_token` untuk capture sebagai migrasi pertama.

---

## 6. Error catalog

Verbatim dari `auth.service.ts` & middleware:

| HTTP | Class              | Message                              | Trigger                                                                  |
| :--- | :----------------- | :----------------------------------- | :----------------------------------------------------------------------- |
| 422  | `ValidationError`  | `"Validation failed"` + `details.issues[]` | Body tidak match Zod schema (email invalid, password < 8, dll).         |
| 401  | `UnauthorizedError` | `"Invalid credentials"`             | Login dengan email tidak ada **atau** password salah. Pesan sengaja sama untuk hindari enumeration. |
| 401  | `UnauthorizedError` | `"Refresh token required"`           | `/api/auth/refresh` tanpa body refreshToken **dan** tanpa cookie.            |
| 401  | `UnauthorizedError` | `"Invalid refresh token"`            | V3.decrypt gagal (token rusak/forged).                                   |
| 401  | `UnauthorizedError` | `"Refresh token not recognized"`     | Decrypt sukses tapi `jti` tidak ada di DB (token tidak pernah diissue / sudah ke-purge). |
| 401  | `UnauthorizedError` | `"Refresh token reuse detected"`     | Token yang sudah `revoked_at` ATAU `replaced_by_id` dipakai lagi → **family seluruhnya di-revoke**. |
| 401  | `UnauthorizedError` | `"Refresh token expired"`            | `record.expiresAt < now()`.                                              |
| 401  | `UnauthorizedError` | `"Bearer token required"`            | `/api/auth/me` tanpa header `Authorization` atau bukan scheme `Bearer`.      |
| 401  | `UnauthorizedError` | `"Empty bearer token"`               | Header `Authorization: Bearer ` (kosong).                                |
| 401  | `UnauthorizedError` | `"Invalid or expired access token"`  | V3.decrypt access token gagal (rusak/forged/expired/wrong type).         |
| 401  | `UnauthorizedError` | `"Account not found"`                | `/api/auth/me` dengan access token valid tapi account-nya sudah di-delete atau status bukan `ACTIVE`. |
| 403  | `ForbiddenError`   | `"Account is not active"`            | Login dengan account yang statusnya bukan `ACTIVE` (mis. `PENDING` atau `SUSPENDED`). Password tetap valid tapi account belum aktif. |
| 403  | `ForbiddenError`   | `"Origin header required"`           | `/api/auth/refresh` di production tanpa header `Origin`.                     |
| 403  | `ForbiddenError`   | `"Origin not allowed"`               | `Origin` tidak ada di `CORS_ORIGINS` allowlist.                          |
| 409  | `ConflictError`    | `"Email already registered"`         | Register dengan email yang sudah ada (unique constraint).                |

---

## 7. Testing

**Lokasi:**
- `api/src/lib/password.test.ts` — unit, no DB
- `api/src/lib/paseto.test.ts` — unit, no DB
- `api/src/test/auth/auth.schema.test.ts` — unit, no DB
- `api/src/test/auth/auth.service.test.ts` — integration, real DB `erp_v1_test`
- `api/src/test/auth/auth.route.test.ts` — integration via `app.request()`, real DB + Redis index 15

**Total**: 60 tests.

**Setup:**
- `api/.env.test` — DB terpisah `erp_v1_test`, Redis DB index 15, PASETO key test-only.
- `api/src/test/setup.ts` — `resetDatabase()`, `flushRedis()`.
- `api/src/test/preload.ts` — global `beforeAll` + `afterAll` cleanup via `bunfig.toml` preload.
- DB test otomatis dibersihkan di akhir run (`afterAll` global).

**Command:**

```bash
cd api
bun test                                         # semua suite
bun test src/lib                                 # unit lib only
bun test src/test/auth/auth.route.test.ts        # satu file
bun test --watch                                 # watch mode
```

**Cakupan suite:**

| Suite                              | Lokasi                              | Fokus                                                                                      |
| :--------------------------------- | :---------------------------------- | :----------------------------------------------------------------------------------------- |
| `password.test.ts`                 | `api/src/lib/`                      | argon2id format, verify happy/wrong, salt unik per hash.                                   |
| `paseto.test.ts`                   | `api/src/lib/`                      | Roundtrip claims (incl. `role`/`perms`), type mismatch (access ≠ refresh), expired, tampered, garbage, format check. |
| `auth.schema.test.ts`              | `api/src/test/auth/`                | Validasi Zod matrix per schema (valid + edge case rejection); incl. `first_name`/`last_name`. |
| `auth.service.test.ts`             | `api/src/test/auth/`                | Real-DB: register happy + duplicate (409), login happy + wrong creds + **non-active account (403)**, refresh rotation + **reuse detection** + expired + unknown jti, logout family revoke, me. |
| `auth.route.test.ts`               | `api/src/test/auth/`                | End-to-end HTTP via `app.request()`: status code, cookie attr (HttpOnly/SameSite=Strict), bearer guard, cookie-based refresh, idempotent logout, post-logout refresh 401. |

---

## 8. Postman testing

**Koleksi**: `api/docs/postman/erp-mandalika.postman_collection.json` → folder **Auth**.

### 8.1 Variable koleksi

| Key             | Value default                  | Catatan                                              |
| :-------------- | :----------------------------- | :--------------------------------------------------- |
| `base_url`      | `http://localhost:3000`        | —                                                    |
| `access_token`  | `""`                           | Auto-set oleh test script di Login & Refresh.        |
| `refresh_token` | `""`                           | Auto-set oleh test script di Login & Refresh.        |

### 8.2 Header global

| Header          | Value                              | Berlaku di                                |
| :-------------- | :--------------------------------- | :---------------------------------------- |
| `Content-Type`  | `application/json`                 | Register, Login, Refresh, Logout          |
| `Authorization` | `Bearer {{access_token}}`          | Me (dan endpoint protected lainnya nanti) |

### 8.3 Contoh request body

**Register** (`POST {{base_url}}/api/auth/register`):

```json
{
    "email": "user@example.com",
    "password": "password123",
    "first_name": "Demo",
    "last_name": "User"
}
```

Expected success (`201`):

```json
{
    "status": "success",
    "data": {
        "account": {
            "id": "018f1a2b-3c4d-7e5f-6a7b-8c9d0e1f2a3b",
            "email": "user@example.com",
            "status": "ACTIVE",
            "created_at": "2026-05-23T09:51:12.948Z",
            "user": {
                "first_name": "Demo",
                "last_name": "User"
            }
        }
    }
}
```

Expected error (`409` — duplicate):

```json
{
    "success": false,
    "error": "ConflictError",
    "message": "Email already registered",
    "requestId": "..."
}
```

**Login** (`POST {{base_url}}/api/auth/login`):

```json
{
    "email": "user@example.com",
    "password": "password123"
}
```

Tests tab (auto-save tokens):

```js
const body = pm.response.json();
pm.collectionVariables.set("access_token", body.data.accessToken);
pm.collectionVariables.set("refresh_token", body.data.refreshToken);
```

**Refresh** (`POST {{base_url}}/api/auth/refresh`):

```json
{
    "refreshToken": "{{refresh_token}}"
}
```

Tests tab (rotate stored tokens):

```js
const body = pm.response.json();
pm.collectionVariables.set("access_token", body.data.accessToken);
pm.collectionVariables.set("refresh_token", body.data.refreshToken);
```

**Logout** (`POST {{base_url}}/api/auth/logout`):

```json
{
    "refreshToken": "{{refresh_token}}"
}
```

**Me** (`GET {{base_url}}/api/auth/me`) — no body, header `Authorization: Bearer {{access_token}}`.

---

## 9. Activity log

Saat ini **belum di-wire**. Modul `lib/monitor.ts` (SessionMetrics) sudah dihapus saat migrasi dari session ke PASETO. Untuk audit trail otentikasi:

- **Data sudah tersimpan di `refresh_tokens`** — kolom `user_agent`, `ip`, `created_at`, `revoked_at`, `replaced_by_id`, `family_id` membentuk audit trail otomatis.
- **Tabel `logging_activities` (Prisma model belum dibuat)** — TBD: tambah model + wire `CreateLogger` di `auth.controller` untuk event `auth.register`, `auth.login`, `auth.refresh.reuse_detected`, `auth.logout`. Akan ada di iterasi berikutnya bersamaan dengan RBAC.

Sementara itu, untuk analisa security incident:

```sql
-- 5 reuse detection terakhir (anomali)
SELECT a.email, rt.family_id, rt.revoked_at, rt.user_agent, rt.ip
FROM refresh_tokens rt
JOIN accounts a ON a.id = rt.account_id
WHERE rt.revoked_at IS NOT NULL AND rt.replaced_by_id IS NULL  -- revoked tapi tidak via rotation
ORDER BY rt.revoked_at DESC LIMIT 5;

-- Sesi aktif per account
SELECT a.email, COUNT(*) FILTER (WHERE rt.revoked_at IS NULL AND rt.expires_at > NOW()) AS active_sessions
FROM accounts a LEFT JOIN refresh_tokens rt ON rt.account_id = a.id
GROUP BY a.email;
```

---

## 10. Checklist saat menambah fitur auth

- [ ] Update `auth.schema.ts` (Zod) → otomatis re-derive TS DTO via `z.infer`.
- [ ] Tambah / ubah method di `auth.service.ts`, jaga **error message verbatim** (sinkron dengan section 6 docs).
- [ ] Tambah handler di `auth.controller.ts` — pastikan `ApiResponse.sendSuccess(c, data, <code>)` pakai status code yang benar (201 untuk create resource baru, 200 untuk read/update/action, 202 untuk async).
- [ ] Register route di `auth.route.ts` dengan urutan middleware yang benar: `originGuard` (kalau cookie-bearing), `validate("json", schema)`, `authMiddleware` (kalau protected).
- [ ] Update unit + integration test di `api/src/test/auth/auth.service.test.ts` & `api/src/test/auth/auth.route.test.ts` — wajib cover happy + error path.
- [ ] Update Prisma model kalau perlu kolom baru → `bunx prisma db push` (dev) / `migrate dev --name xxx` (kalau workflow migrasi sudah aktif), lalu `bunx prisma generate`.
- [ ] `bun run typecheck` hijau.
- [ ] `bun test` hijau (60+ tests masih lulus, plus tambahanmu).
- [ ] Update dokumen ini (section 1 tabel fitur, section 4 endpoint table, section 6 error catalog).
- [ ] Update `frontend-integration.md` (schema mirror, service method, hook).
- [ ] Update Postman collection di `api/docs/postman/erp-mandalika.postman_collection.json` folder **Auth**.

---

## 11. Referensi silang

- **Frontend integration**: [`./frontend-integration.md`](./frontend-integration.md) — schema mirror, service functional, hooks, end-to-end Mermaid flow.
- **Konvensi global (project-wide)**:
    - [`../../api/docs/CONVENTIONS.md`](../../api/docs/CONVENTIONS.md) — casing, tanggal, pagination, envelope.
    - [`../../api/docs/ERROR_HANDLING.md`](../../api/docs/ERROR_HANDLING.md) — error contract & shape.
    - [`../../api/docs/AUTH.md`](../../api/docs/AUTH.md) — auth/authorization flow global (PASETO + refresh, tanpa CSRF).
    - [`../../api/docs/DATABASE.md`](../../api/docs/DATABASE.md) — ERD domain model.
- **Source code**:
    - Schema: `api/src/modules/auth/auth.schema.ts`
    - Service: `api/src/modules/auth/auth.service.ts`
    - Controller: `api/src/modules/auth/auth.controller.ts`
    - Route: `api/src/modules/auth/auth.route.ts`
    - PASETO wrapper: `api/src/lib/paseto.ts`
    - Password wrapper: `api/src/lib/password.ts`
    - Auth middleware: `api/src/middleware/auth.ts`
    - Origin guard: `api/src/middleware/origin.ts`
- **Spesifikasi**:
    - [PASETO v3 RFC draft](https://datatracker.ietf.org/doc/draft-paragon-paseto-rfc/) (AES-256-CTR + HMAC-SHA384).
    - [OWASP — Refresh Token Rotation & Reuse Detection](https://cheatsheetseries.owasp.org/cheatsheets/JSON_Web_Token_for_Java_Cheat_Sheet.html#refresh-tokens).
- **Library**: [`paseto`](https://github.com/panva/paseto) (panva), [`Bun.password`](https://bun.sh/docs/api/hashing#bun-password) (argon2id).
- **Konvensi proyek**: `api/CLAUDE.md` (Bun rules); skill `backend-dev-flow` (SOP backend) + `frontend-dev-flow` (SOP frontend) + `module-documentation` (generator dokumen ini). Catatan: auth = infra module, di luar `modules/application/` (lihat `backend-dev-flow`).
