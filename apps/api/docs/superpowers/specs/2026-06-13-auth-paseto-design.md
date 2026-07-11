# Auth PASETO v3.local — Design Spec

**Date**: 2026-06-13
**Status**: Approved
**Approach**: A — flat module structure

---

## Decisions

| # | Decision |
|---|----------|
| EmailVerify | Removed from Account model — not in scope |
| ValidationError | HTTP 422 (existing code correct; docs updated to match) |
| Seed | 5 roles: DEVELOPER, SUPER_ADMIN, ADMIN, MANAGER, STAFF |
| Tests | Included in this iteration — 5 suites, ~60 tests |
| Password strength | Uppercase + lowercase + number + special char required at register |
| Structure | Flat — `src/modules/auth/` + `src/lib/` wrappers |

---

## Section 1: Prisma Schema

**File**: `prisma/schema.prisma`

Models added (SuspiciousActivity already exists, unchanged):

```
Account         email, password(Text), status(STATUS), role_id, soft-delete(deleted_at)
User            first_name, last_name?, photo?, phone?, whatsapp? — 1:1 Account (Cascade)
Role            name, slug(unique), is_system
Permission      key(unique), description?
RolePermission  pivot role ↔ permission — @@id([role_id, permission_id])
RefreshToken    jti(unique,64), family_id(32), account_id, expires_at, revoked_at?, replaced_by_id?
```

**Enum** `STATUS`: `PENDING | ACTIVE | SUSPENDED`

**Register defaults**: `status = ACTIVE`, role FK → STAFF row from seed.

**Critical indexes**:
- `Account`: `@@index([email, status])`, `@@index([role_id])`, `@@index([deleted_at])`
- `RefreshToken`: `@@index([family_id])`, `@@index([account_id])`, `@@index([expires_at])`
- `RolePermission`: `@@index([permission_id])`

**No EmailVerify model.**

---

## Section 2: Lib Layer + Middleware

### `src/lib/paseto.ts`

Wrapper — `paseto` (panva) v3.local. Key from `env.PASETO_LOCAL_KEY`.

| Export | Signature | Notes |
|--------|-----------|-------|
| `encryptAccess` | `(claims: AccessClaims) → Promise<string>` | TTL = `ACCESS_TOKEN_TTL_SEC` |
| `encryptRefresh` | `(claims: RefreshClaims) → Promise<string>` | TTL = `REFRESH_TOKEN_TTL_SEC` |
| `decryptAccess` | `(token: string) → Promise<AccessClaims>` | Throws if wrong type |
| `decryptRefresh` | `(token: string) → Promise<RefreshClaims>` | Throws if wrong type |
| `newJti` | `() → string` | 64-char hex (32 random bytes) |
| `newFamilyId` | `() → string` | 32-char hex (16 random bytes) |

Internal types:
```ts
type AccessClaims  = { sub: string; role: string; perms: string[]; type: "access" }
type RefreshClaims = { sub: string; jti: string; fid: string; type: "refresh" }
```

### `src/lib/password.ts`

```ts
hashPassword(plain: string): Promise<string>       // Bun.password.hash, argon2id
verifyPassword(hash: string, plain: string): Promise<boolean>
```

### `src/lib/api.response.ts` (new)

```ts
sendSuccess<T>(c: Context, data: T, status?: 200|201|202): Response
```

Envelope: `{ status: "success", data: T }`.

### `src/lib/errors.ts` (updated)

Add:
```ts
class ConflictError extends AppError  // HTTP 409
```

`ValidationError` stays HTTP 422.

### `src/middleware/error.handler.ts` (updated)

Response shape — verbatim:
```json
{
  "success": false,
  "error": "ClassName",
  "message": "...",
  "details": [...],
  "requestId": "..."
}
```

`details` only present for `ValidationError` (Zod issues array).

### `src/middleware/origin.ts` (new)

`originGuard` middleware:
- Skip if `env.isDevelopment`
- Production: require `Origin` header → 403 "Origin header required"
- Origin not in `corsConfig.origins` → 403 "Origin not allowed"

### `src/middleware/auth.ts` (replace skeleton)

`authenticate` middleware:
1. Extract `Authorization: Bearer <token>`
2. `decryptAccess(token)` → `AccessClaims`
3. `c.set("user", { id: claims.sub, role: claims.role, perms: claims.perms })`
4. Throws `UnauthorizedError` on any failure

### `src/types/index.ts` (updated)

```ts
type RequestUser = { id: string; role: string; perms: string[]; email?: string }
```

Add `perms: string[]`.

---

## Section 3: Auth Module

### `src/modules/auth/auth.schema.ts`

```ts
registerSchema = z.object({
  email: z.string().email().max(100),
  password: z.string().min(8).max(128)
    .regex(/[A-Z]/, "Must contain at least one uppercase letter")
    .regex(/[a-z]/, "Must contain at least one lowercase letter")
    .regex(/[0-9]/, "Must contain at least one number")
    .regex(/[^A-Za-z0-9]/, "Must contain at least one special character"),
  first_name: z.string().min(1).max(100),
  last_name: z.string().min(1).max(100).optional(),
})

loginSchema = z.object({
  email: z.string().email().max(100),
  password: z.string().min(1).max(128),  // loose — wrong-creds must not shadow 422
})

refreshSchema = z.object({
  refreshToken: z.string().min(1).optional(),
})
```

Internal types: `AccessClaims`, `RefreshClaims`, `DeviceMeta = { ip: string; userAgent: string }`.

### `src/modules/auth/auth.service.ts`

5 public methods:

**`register(input: RegisterInput)`**
- `Bun.password.hash(password)` argon2id
- Prisma transaction: `account.create` + `user.create`
- Unique violation (P2002) → `ConflictError("Email already registered")`
- Returns: `{ account: { id, email, status, created_at, user: { first_name, last_name } } }`

**`login(input: LoginInput, device: DeviceMeta)`**
- `findUnique({ where: { email }, include: { role: { include: { permissions } } } })`
- `account === null || deleted_at !== null` → `UnauthorizedError("Invalid credentials")`
- `Bun.password.verify` fails → `UnauthorizedError("Invalid credentials")`
- `status !== ACTIVE` → `ForbiddenError("Account is not active")`
- `newJti()`, `newFamilyId()` → `refreshToken.create`
- `encryptAccess({ sub, role: role.slug, perms: permission keys, type: "access" })`
- `encryptRefresh({ sub, jti, fid: family_id, type: "refresh" })`
- Returns: `{ user, accessToken, refreshToken, accessTokenExpiresIn, refreshTokenExpiresIn }`

**`refresh(rawToken: string | undefined, device: DeviceMeta)`**
- `rawToken` undefined → `UnauthorizedError("Refresh token required")`
- `decryptRefresh` fails → `UnauthorizedError("Invalid refresh token")`
- `findUnique({ where: { jti } })` null → `UnauthorizedError("Refresh token not recognized")`
- `record.revoked_at !== null || record.replaced_by_id !== null` → **REUSE DETECTED**: `updateMany WHERE family_id AND revoked_at IS NULL SET revoked_at=now()` → `UnauthorizedError("Refresh token reuse detected")`
- `record.expires_at < now()` → `UnauthorizedError("Refresh token expired")`
- `newJti()` → `refreshToken.create` (same family_id) → update old `revoked_at=now, replaced_by_id=new.id`
- Encrypt new token pair
- Returns: `{ accessToken, refreshToken, accessTokenExpiresIn, refreshTokenExpiresIn }`

**`logout(rawToken: string | undefined)`**
- Silent fail on undefined or decrypt error
- `decryptRefresh` success → `updateMany WHERE family_id=fid AND revoked_at IS NULL SET revoked_at=now()`
- Returns: `void`

**`me(sub: string)`**
- `findUnique({ where: { id: sub }, include: { user, role: { include: { permissions } } } })`
- `null || deleted_at !== null || status !== ACTIVE` → `UnauthorizedError("Account not found")`
- Returns: `{ account: { id, email, status, role, permissions, profile, created_at } }`

### `src/modules/auth/auth.controller.ts`

Thin — parse, device meta, cookie, call service.

Cookie settings:
```
name: env.REFRESH_COOKIE_NAME  ("REFRESH-TOKEN")
httpOnly: true
sameSite: "Strict"
path: "/api/auth"
maxAge: REFRESH_TOKEN_TTL_SEC
secure: env.isProduction
domain: env.isProduction && COOKIE_DOMAIN ? COOKIE_DOMAIN : undefined
```

### `src/modules/auth/auth.route.ts`

```
POST /register  → zValidator("json", registerSchema) → registerHandler
POST /login     → zValidator("json", loginSchema) → loginHandler
POST /refresh   → originGuard → zValidator("json", refreshSchema) → refreshHandler
POST /logout    → zValidator("json", refreshSchema) → logoutHandler
GET  /me        → authenticate → meHandler
```

---

## Section 4: Seed + Test Infrastructure

### `prisma/seed.ts`

Upsert idempotent. Roles:

| Slug | Name | is_system |
|------|------|-----------|
| `developer` | Developer | true |
| `super_admin` | Super Admin | true |
| `admin` | Admin | true |
| `manager` | Manager | true |
| `staff` | Staff | true |

Permissions seeded: `auth:login`, `auth:refresh`, `auth:logout`, `auth:me` — assigned to all roles.

`DEFAULT_ROLE_SLUG = "staff"` — hardcoded constant in `auth.service.ts`.

`package.json` → `"prisma": { "seed": "bun prisma/seed.ts" }`.

### Test infrastructure

| File | Purpose |
|------|---------|
| `.env.test` | `DATABASE_URL` → `erp_v1_test`; Redis DB 15; PASETO key test-only (generate once) |
| `src/test/setup.ts` | `resetDatabase()` truncate all tables; `flushRedis()` DB 15 |
| `src/test/preload.ts` | `beforeAll(resetDatabase)` + `afterAll(cleanup)` |
| `bunfig.toml` | `preload = ["./src/test/preload.ts"]` |

### 5 Test suites (~60 tests)

| Suite | Type | Key cases |
|-------|------|-----------|
| `src/lib/password.test.ts` | unit | hash format, verify happy/wrong, salt unique per hash |
| `src/lib/paseto.test.ts` | unit | roundtrip access+refresh, type mismatch (access≠refresh), expired, tampered, garbage input, format check |
| `src/test/auth/auth.schema.test.ts` | unit | Zod matrix per schema: valid + all rejection paths incl. password strength |
| `src/test/auth/auth.service.test.ts` | integration (real DB `erp_v1_test`) | register happy + duplicate 409; login wrong+inactive+deleted; refresh rotation + reuse detection + expired + unknown jti; logout family revoke; me active/deleted |
| `src/test/auth/auth.route.test.ts` | integration (`app.request()`, real DB + Redis 15) | status codes, cookie attrs (HttpOnly/SameSite=Strict), bearer guard, cookie-based refresh, idempotent logout, post-logout refresh 401 |

---

## Section 5: Docs Updates

| File | Changes |
|------|---------|
| `docs/auth/README.md` | §3.1 password strength constraint; §6 ValidationError → 422; §5.1 remove emailVerify from Account model; §5.3 seed note: 5 roles |
| `docs/auth/frontend-integration.md` | §1.1 registerSchema mirror: add password regex; §1.4 error catalog 422 |

---

## Complete File Changeset

### New files
```
prisma/schema.prisma                        (replace — add all auth models)
prisma/seed.ts
src/lib/paseto.ts
src/lib/password.ts
src/lib/api.response.ts
src/middleware/origin.ts
src/modules/auth/auth.schema.ts
src/modules/auth/auth.service.ts
src/modules/auth/auth.controller.ts
src/test/setup.ts
src/test/preload.ts
src/lib/password.test.ts
src/lib/paseto.test.ts
src/test/auth/auth.schema.test.ts
src/test/auth/auth.service.test.ts
src/test/auth/auth.route.test.ts
bunfig.toml
.env.test
```

### Modified files
```
src/lib/errors.ts             add ConflictError (409)
src/middleware/auth.ts        replace skeleton → real PASETO verify
src/middleware/error.handler.ts fix response shape
src/modules/auth/auth.route.ts implement all routes
src/types/index.ts            RequestUser add perms: string[]
package.json                  add prisma.seed script
docs/auth/README.md
docs/auth/frontend-integration.md
```

---

## Error Catalog (final)

| HTTP | Class | Message | Trigger |
|------|-------|---------|---------|
| 422 | `ValidationError` | `"Validation failed"` + `details.issues[]` | Zod schema mismatch |
| 401 | `UnauthorizedError` | `"Invalid credentials"` | Wrong email or password |
| 401 | `UnauthorizedError` | `"Refresh token required"` | No token in body or cookie |
| 401 | `UnauthorizedError` | `"Invalid refresh token"` | Decrypt failed |
| 401 | `UnauthorizedError` | `"Refresh token not recognized"` | JTI not in DB |
| 401 | `UnauthorizedError` | `"Refresh token reuse detected"` | Token already revoked — family revoked |
| 401 | `UnauthorizedError` | `"Refresh token expired"` | `expires_at < now()` |
| 401 | `UnauthorizedError` | `"Bearer token required"` | Missing/malformed Authorization header |
| 401 | `UnauthorizedError` | `"Empty bearer token"` | `Authorization: Bearer ` (empty) |
| 401 | `UnauthorizedError` | `"Invalid or expired access token"` | Access token decrypt failed |
| 401 | `UnauthorizedError` | `"Account not found"` | Token valid but account deleted/inactive |
| 403 | `ForbiddenError` | `"Account is not active"` | Login with PENDING/SUSPENDED account |
| 403 | `ForbiddenError` | `"Origin header required"` | No Origin header in production |
| 403 | `ForbiddenError` | `"Origin not allowed"` | Origin not in CORS_ORIGINS |
| 409 | `ConflictError` | `"Email already registered"` | Duplicate email on register |
