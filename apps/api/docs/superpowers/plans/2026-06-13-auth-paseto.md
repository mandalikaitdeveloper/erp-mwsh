# Auth PASETO v3.local Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement stateless PASETO v3.local authentication with refresh-token rotation and reuse detection for ERP Flamboyan API.

**Architecture:** Flat module — `src/modules/auth/` (schema, service, controller, route) + `src/lib/` (PASETO + password wrappers). Stateless hot path: access token verify = decrypt only, no DB. Refresh/logout touch DB. Refresh tokens tracked for rotation + reuse detection (family revoke on theft).

**Tech Stack:** Hono v4, Prisma v7 + `@prisma/adapter-pg`, `paseto` v3.1.4 (panva) v3.local, `Bun.password` argon2id, ioredis v5 (BullMQ compat), Zod v4, `bun test --serial`.

**Spec:** `docs/superpowers/specs/2026-06-13-auth-paseto-design.md`

---

## File Map

| File | Action | Responsibility |
|------|--------|---------------|
| `prisma/schema.prisma` | Replace | All auth models + enums |
| `prisma/seed.ts` | Create | 5 roles + 4 permissions idempotent upsert |
| `package.json` | Modify | Add `prisma.seed` script |
| `src/lib/errors.ts` | Modify | Add `ConflictError`; add `details` to `ValidationError` |
| `src/lib/validator.ts` | Create | `zValidator` Hono middleware wrapper (no extra dep) |
| `src/lib/api.response.ts` | Create | `sendSuccess` envelope helper |
| `src/lib/password.ts` | Create | `hashPassword` / `verifyPassword` via `Bun.password` |
| `src/lib/paseto.ts` | Create | `encryptAccess/Refresh`, `decryptAccess/Refresh`, `newJti`, `newFamilyId` |
| `src/middleware/error.handler.ts` | Modify | Fix response shape → `{success,error,message,details?,requestId}` |
| `src/middleware/origin.ts` | Create | `originGuard` — Origin allowlist, skip in dev |
| `src/middleware/auth.ts` | Replace | Real `authenticate` via `decryptAccess` |
| `src/types/index.ts` | Modify | `RequestUser` add `perms: string[]` |
| `src/modules/auth/auth.schema.ts` | Create | Zod schemas + inferred types |
| `src/modules/auth/auth.service.ts` | Create | `register/login/refresh/logout/me` |
| `src/modules/auth/auth.controller.ts` | Create | Thin handlers — parse, cookie, call service |
| `src/modules/auth/auth.route.ts` | Replace | Wire 5 endpoints with middleware |
| `src/test/setup.ts` | Create | `resetDatabase` + `flushRedis` |
| `src/test/preload.ts` | Create | Global `beforeAll/afterAll` |
| `bunfig.toml` | Create | `[test] preload` + serial |
| `.env.test` | Create | Test DB + Redis DB 15 + PASETO test key |
| `src/lib/password.test.ts` | Create | Unit: hash format, verify happy/wrong, unique salts |
| `src/lib/paseto.test.ts` | Create | Unit: roundtrip, type mismatch, expired, tampered |
| `src/test/auth/auth.schema.test.ts` | Create | Unit: Zod matrix all fields + password strength |
| `src/test/auth/auth.service.test.ts` | Create | Integration (real DB): all 5 methods + error paths |
| `src/test/auth/auth.route.test.ts` | Create | Integration (`app.request()`): status codes, cookies, guards |
| `docs/auth/README.md` | Modify | Fix 422, remove emailVerify, update seed/password |
| `docs/auth/frontend-integration.md` | Modify | Fix 422, add password regex to schema mirror |

---

## Task 1: Prisma Schema — Auth Models

**Files:**
- Replace: `prisma/schema.prisma`

- [ ] **Step 1: Write the complete schema**

```prisma
// prisma/schema.prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
}

enum STATUS {
  PENDING
  ACTIVE
  SUSPENDED
}

model Account {
  id            String         @id @default(uuid())
  email         String         @unique @db.VarChar(100)
  password      String         @db.Text
  status        STATUS         @default(PENDING)
  role_id       String
  role          Role           @relation(fields: [role_id], references: [id])
  created_at    DateTime       @default(now())
  updated_at    DateTime       @updatedAt
  deleted_at    DateTime?
  user          User?
  refreshTokens RefreshToken[]

  @@index([role_id])
  @@index([email, status])
  @@index([deleted_at])
  @@map("accounts")
}

model User {
  id         String    @id @default(uuid())
  account_id String    @unique
  first_name String    @db.VarChar(100)
  last_name  String?   @db.VarChar(100)
  photo      String?
  phone      String?   @db.VarChar(20)
  whatsapp   String?   @db.VarChar(20)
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

model Address {
  id          String   @id @default(uuid())
  user_id     String
  label       String   @db.VarChar(100)
  street      String   @db.VarChar(255)
  city        String   @db.VarChar(100)
  province    String   @db.VarChar(100)
  postal_code String?  @db.VarChar(10)
  is_default  Boolean  @default(false)
  created_at  DateTime @default(now())
  updated_at  DateTime @updatedAt
  user        User     @relation(fields: [user_id], references: [id], onDelete: Cascade)

  @@index([user_id])
  @@map("addresses")
}

model Role {
  id          String           @id @default(uuid())
  name        String           @db.VarChar(50)
  slug        String           @unique @db.VarChar(50)
  is_system   Boolean          @default(false)
  created_at  DateTime         @default(now())
  updated_at  DateTime         @updatedAt
  accounts    Account[]
  permissions RolePermission[]

  @@map("roles")
}

model Permission {
  id          String           @id @default(uuid())
  key         String           @unique @db.VarChar(100)
  description String?          @db.VarChar(255)
  created_at  DateTime         @default(now())
  roles       RolePermission[]

  @@map("permissions")
}

model RolePermission {
  role_id       String
  permission_id String
  role          Role       @relation(fields: [role_id], references: [id], onDelete: Cascade)
  permission    Permission @relation(fields: [permission_id], references: [id], onDelete: Cascade)

  @@id([role_id, permission_id])
  @@index([permission_id])
  @@map("role_permissions")
}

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

model SuspiciousActivity {
  id         String   @id @db.VarChar(255)
  ip         String   @db.VarChar(100)
  user_agent String   @db.VarChar(255)
  reason     String
  severity   String?  @db.VarChar(20)
  created_at DateTime @default(now())

  @@index([ip])
  @@index([created_at])
  @@map("suspicious_activities")
}
```

- [ ] **Step 2: Push schema + generate client**

```bash
rtk bunx prisma db push
rtk bunx prisma generate
```

Expected: schema pushed, Prisma client regenerated with all new models.

- [ ] **Step 3: Commit**

```bash
rtk git add prisma/schema.prisma
rtk git commit -m "feat(schema): add auth models — Account, User, Role, Permission, RefreshToken"
```

---

## Task 2: Foundation — Errors, Types, Validator, API Response

**Files:**
- Modify: `src/lib/errors.ts`
- Modify: `src/types/index.ts`
- Create: `src/lib/validator.ts`
- Create: `src/lib/api.response.ts`
- Modify: `src/middleware/error.handler.ts`

- [ ] **Step 1: Update `src/lib/errors.ts`** — add `ConflictError`; add `details` field to `ValidationError`

```ts
// src/lib/errors.ts
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found', code = 'NOT_FOUND') {
    super(message, 404, code);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Unauthorized', code = 'UNAUTHORIZED') {
    super(message, 401, code);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Forbidden', code = 'FORBIDDEN') {
    super(message, 403, code);
  }
}

export class ValidationError extends AppError {
  public readonly details?: unknown;
  constructor(message = 'Validation failed', details?: unknown) {
    super(message, 422, 'VALIDATION_ERROR');
    this.details = details;
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Conflict', code = 'CONFLICT') {
    super(message, 409, code);
  }
}
```

- [ ] **Step 2: Update `src/types/index.ts`** — add `perms` to `RequestUser`

```ts
// src/types/index.ts
export type RequestUser = {
  id: string;
  role: string;
  perms: string[];
  email?: string;
};

export type ApiResponse<T> =
  | { success: true; data: T }
  | { success: false; message: string; code: string };

export type PaginatedResponse<T> = ApiResponse<{
  items: T[];
  total: number;
  page: number;
  limit: number;
}>;
```

- [ ] **Step 3: Create `src/lib/validator.ts`** — Hono `validator` wrapper that throws `ValidationError` with Zod issues

```ts
// src/lib/validator.ts
import { validator } from 'hono/validator';
import { ZodSchema } from 'zod';
import { ValidationError } from './errors.js';

export function zValidator<T>(target: 'json' | 'query' | 'param', schema: ZodSchema<T>) {
  return validator(target, (value) => {
    const result = schema.safeParse(value);
    if (!result.success) {
      throw new ValidationError('Validation failed', result.error.issues);
    }
    return result.data as T;
  });
}
```

- [ ] **Step 4: Create `src/lib/api.response.ts`**

```ts
// src/lib/api.response.ts
import type { Context } from 'hono';

export function sendSuccess<T>(
  c: Context,
  data: T,
  status: 200 | 201 | 202 = 200,
): Response {
  return c.json({ status: 'success', data }, status);
}
```

- [ ] **Step 5: Update `src/middleware/error.handler.ts`** — fix response shape

```ts
// src/middleware/error.handler.ts
import type { ErrorHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { AppError, ValidationError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

export const errorHandler: ErrorHandler = (err, c) => {
  const requestId = c.get('requestId');

  if (err instanceof ValidationError) {
    return c.json(
      {
        success: false,
        error: 'ValidationError',
        message: err.message,
        details: err.details,
        requestId,
      },
      422,
    );
  }

  if (err instanceof AppError) {
    return c.json(
      {
        success: false,
        error: err.constructor.name,
        message: err.message,
        requestId,
      },
      err.statusCode as Parameters<typeof c.json>[1],
    );
  }

  if (err instanceof HTTPException) {
    return c.json(
      {
        success: false,
        error: 'HttpException',
        message: err.message,
        requestId,
      },
      err.status,
    );
  }

  logger.error('Unhandled Exception', {
    error: err.message,
    stack: process.env['NODE_ENV'] === 'production' ? undefined : err.stack,
    requestId,
  });

  return c.json(
    {
      success: false,
      error: 'InternalServerError',
      message: 'Internal Server Error',
      requestId,
    },
    500,
  );
};
```

- [ ] **Step 6: Commit**

```bash
rtk git add src/lib/errors.ts src/types/index.ts src/lib/validator.ts src/lib/api.response.ts src/middleware/error.handler.ts
rtk git commit -m "feat(foundation): add ConflictError, ValidationError details, zValidator, sendSuccess, fix error shape"
```

---

## Task 3: Password Lib — TDD

**Files:**
- Create: `src/lib/password.ts`
- Create: `src/lib/password.test.ts`

- [ ] **Step 1: Write failing tests** — `src/lib/password.test.ts`

```ts
// src/lib/password.test.ts
import { describe, test, expect } from 'bun:test';
import { hashPassword, verifyPassword } from './password.js';

describe('hashPassword', () => {
  test('returns argon2id hash string', async () => {
    const hash = await hashPassword('Password1!');
    expect(hash).toMatch(/^\$argon2id\$/);
  });

  test('produces unique salt per call', async () => {
    const h1 = await hashPassword('Password1!');
    const h2 = await hashPassword('Password1!');
    expect(h1).not.toBe(h2);
  });
});

describe('verifyPassword', () => {
  test('returns true for correct password', async () => {
    const hash = await hashPassword('Password1!');
    expect(await verifyPassword(hash, 'Password1!')).toBe(true);
  });

  test('returns false for wrong password', async () => {
    const hash = await hashPassword('Password1!');
    expect(await verifyPassword(hash, 'WrongPass2@')).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests — expect FAIL**

```bash
bun test src/lib/password.test.ts
```

Expected output: error `Cannot find module './password.js'`

- [ ] **Step 3: Implement `src/lib/password.ts`**

```ts
// src/lib/password.ts
export async function hashPassword(plain: string): Promise<string> {
  return Bun.password.hash(plain, { algorithm: 'argon2id' });
}

export async function verifyPassword(hash: string, plain: string): Promise<boolean> {
  return Bun.password.verify(plain, hash);
}
```

- [ ] **Step 4: Run tests — expect PASS**

```bash
bun test src/lib/password.test.ts
```

Expected: 4 tests passed

- [ ] **Step 5: Commit**

```bash
rtk git add src/lib/password.ts src/lib/password.test.ts
rtk git commit -m "feat(lib): password hash/verify wrapper with argon2id"
```

---

## Task 4: PASETO Lib — TDD

**Files:**
- Create: `src/lib/paseto.ts`
- Create: `src/lib/paseto.test.ts`

> **Pre-req:** `PASETO_LOCAL_KEY` must be set. For tests, a 64-char hex key is needed. Generate one:
> ```bash
> bun -e "import {randomBytes} from 'node:crypto'; console.log(randomBytes(32).toString('hex'))"
> ```
> Copy the output — you'll need it for `.env.test` in Task 7.
> For now, export it temporarily so unit tests can run:
> ```bash
> export PASETO_LOCAL_KEY=$(bun -e "import {randomBytes} from 'node:crypto'; console.log(randomBytes(32).toString('hex'))")
> ```

- [ ] **Step 1: Write failing tests** — `src/lib/paseto.test.ts`

```ts
// src/lib/paseto.test.ts
import { describe, test, expect } from 'bun:test';
import {
  encryptAccess,
  encryptRefresh,
  decryptAccess,
  decryptRefresh,
  newJti,
  newFamilyId,
} from './paseto.js';

describe('encryptAccess / decryptAccess', () => {
  test('roundtrip preserves all claims', async () => {
    const token = await encryptAccess({ sub: 'acc-1', role: 'staff', perms: ['auth:login'] });
    expect(token).toMatch(/^v3\.local\./);
    const claims = await decryptAccess(token);
    expect(claims.sub).toBe('acc-1');
    expect(claims.role).toBe('staff');
    expect(claims.perms).toEqual(['auth:login']);
    expect(claims.type).toBe('access');
  });

  test('throws if token is a refresh token', async () => {
    const token = await encryptRefresh({ sub: 'acc-1', jti: 'j1', fid: 'f1' });
    expect(decryptAccess(token)).rejects.toThrow('Not an access token');
  });

  test('throws on tampered token', () => {
    expect(decryptAccess('v3.local.AAAA')).rejects.toThrow();
  });

  test('throws on garbage input', () => {
    expect(decryptAccess('not-a-paseto-token')).rejects.toThrow();
  });
});

describe('encryptRefresh / decryptRefresh', () => {
  test('roundtrip preserves all claims', async () => {
    const token = await encryptRefresh({ sub: 'acc-1', jti: 'jti-abc', fid: 'fid-xyz' });
    const claims = await decryptRefresh(token);
    expect(claims.sub).toBe('acc-1');
    expect(claims.jti).toBe('jti-abc');
    expect(claims.fid).toBe('fid-xyz');
    expect(claims.type).toBe('refresh');
  });

  test('throws if token is an access token', async () => {
    const token = await encryptAccess({ sub: 'acc-1', role: 'staff', perms: [] });
    expect(decryptRefresh(token)).rejects.toThrow('Not a refresh token');
  });
});

describe('newJti', () => {
  test('returns 64-char hex string', () => {
    const jti = newJti();
    expect(jti).toHaveLength(64);
    expect(jti).toMatch(/^[0-9a-f]+$/);
  });

  test('unique on each call', () => {
    expect(newJti()).not.toBe(newJti());
  });
});

describe('newFamilyId', () => {
  test('returns 32-char hex string', () => {
    const fid = newFamilyId();
    expect(fid).toHaveLength(32);
    expect(fid).toMatch(/^[0-9a-f]+$/);
  });

  test('unique on each call', () => {
    expect(newFamilyId()).not.toBe(newFamilyId());
  });
});
```

- [ ] **Step 2: Run tests — expect FAIL**

```bash
bun test src/lib/paseto.test.ts
```

Expected: error `Cannot find module './paseto.js'`

- [ ] **Step 3: Implement `src/lib/paseto.ts`**

```ts
// src/lib/paseto.ts
import { createSecretKey } from 'node:crypto';
import { randomBytes } from 'node:crypto';
import { V3 } from 'paseto';
import { env } from '../config/env.js';

export type AccessClaims  = { sub: string; role: string; perms: string[]; type: 'access' };
export type RefreshClaims = { sub: string; jti: string; fid: string; type: 'refresh' };

function getKey() {
  return createSecretKey(Buffer.from(env.PASETO_LOCAL_KEY, 'hex'));
}

function makeExp(ttlSeconds: number): number {
  return Math.floor(Date.now() / 1000) + ttlSeconds;
}

export async function encryptAccess(
  claims: Omit<AccessClaims, 'type'>,
): Promise<string> {
  return V3.encrypt(
    { ...claims, type: 'access', exp: makeExp(env.ACCESS_TOKEN_TTL_SEC) },
    getKey(),
  );
}

export async function encryptRefresh(
  claims: Omit<RefreshClaims, 'type'>,
): Promise<string> {
  return V3.encrypt(
    { ...claims, type: 'refresh', exp: makeExp(env.REFRESH_TOKEN_TTL_SEC) },
    getKey(),
  );
}

export async function decryptAccess(token: string): Promise<AccessClaims> {
  const payload = (await V3.decrypt(token, getKey())) as AccessClaims;
  if (payload.type !== 'access') throw new Error('Not an access token');
  return payload;
}

export async function decryptRefresh(token: string): Promise<RefreshClaims> {
  const payload = (await V3.decrypt(token, getKey())) as RefreshClaims;
  if (payload.type !== 'refresh') throw new Error('Not a refresh token');
  return payload;
}

export function newJti(): string {
  return randomBytes(32).toString('hex');
}

export function newFamilyId(): string {
  return randomBytes(16).toString('hex');
}
```

- [ ] **Step 4: Run tests — expect PASS**

```bash
bun test src/lib/paseto.test.ts
```

Expected: 10 tests passed

- [ ] **Step 5: Commit**

```bash
rtk git add src/lib/paseto.ts src/lib/paseto.test.ts
rtk git commit -m "feat(lib): PASETO v3.local wrapper — encrypt/decrypt access+refresh, newJti, newFamilyId"
```

---

## Task 5: Middleware — Origin Guard + Auth

**Files:**
- Create: `src/middleware/origin.ts`
- Replace: `src/middleware/auth.ts`

- [ ] **Step 1: Create `src/middleware/origin.ts`**

```ts
// src/middleware/origin.ts
import type { MiddlewareHandler } from 'hono';
import { env } from '../config/env.js';
import { corsConfig } from '../config/env.js';
import { ForbiddenError } from '../lib/errors.js';

export const originGuard: MiddlewareHandler = async (c, next) => {
  if (env.isDevelopment) {
    await next();
    return;
  }

  const origin = c.req.header('Origin');
  if (!origin) throw new ForbiddenError('Origin header required');
  if (!corsConfig.origins.includes(origin)) throw new ForbiddenError('Origin not allowed');

  await next();
};
```

- [ ] **Step 2: Replace `src/middleware/auth.ts`**

```ts
// src/middleware/auth.ts
import type { MiddlewareHandler } from 'hono';
import { decryptAccess } from '../lib/paseto.js';
import { UnauthorizedError } from '../lib/errors.js';
import type { RequestUser } from '../types/index.js';

export const authenticate: MiddlewareHandler<{ Variables: { user: RequestUser } }> = async (
  c,
  next,
) => {
  const authHeader = c.req.header('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new UnauthorizedError('Bearer token required');
  }

  const token = authHeader.slice(7).trim();
  if (!token) throw new UnauthorizedError('Empty bearer token');

  try {
    const claims = await decryptAccess(token);
    c.set('user', { id: claims.sub, role: claims.role, perms: claims.perms });
  } catch {
    throw new UnauthorizedError('Invalid or expired access token');
  }

  await next();
};
```

- [ ] **Step 3: Commit**

```bash
rtk git add src/middleware/origin.ts src/middleware/auth.ts
rtk git commit -m "feat(middleware): originGuard + real PASETO authenticate"
```

---

## Task 6: Auth Schema — TDD

**Files:**
- Create: `src/modules/auth/auth.schema.ts`
- Create: `src/test/auth/auth.schema.test.ts`

- [ ] **Step 1: Write failing tests** — `src/test/auth/auth.schema.test.ts`

```ts
// src/test/auth/auth.schema.test.ts
import { describe, test, expect } from 'bun:test';
import { registerSchema, loginSchema, refreshSchema } from '../../modules/auth/auth.schema.js';

const VALID_REGISTER = {
  email: 'user@example.com',
  password: 'Password1!',
  first_name: 'John',
};

describe('registerSchema', () => {
  test('accepts valid input', () => {
    expect(registerSchema.safeParse(VALID_REGISTER).success).toBe(true);
  });

  test('accepts with optional last_name', () => {
    expect(registerSchema.safeParse({ ...VALID_REGISTER, last_name: 'Doe' }).success).toBe(true);
  });

  test('rejects invalid email', () => {
    expect(registerSchema.safeParse({ ...VALID_REGISTER, email: 'not-an-email' }).success).toBe(false);
  });

  test('rejects email over 100 chars', () => {
    const long = 'a'.repeat(90) + '@test.com';
    expect(registerSchema.safeParse({ ...VALID_REGISTER, email: long }).success).toBe(false);
  });

  test('rejects password under 8 chars', () => {
    expect(registerSchema.safeParse({ ...VALID_REGISTER, password: 'P1!' }).success).toBe(false);
  });

  test('rejects password over 128 chars', () => {
    const long = 'Password1!' + 'a'.repeat(119);
    expect(registerSchema.safeParse({ ...VALID_REGISTER, password: long }).success).toBe(false);
  });

  test('rejects password without uppercase', () => {
    expect(registerSchema.safeParse({ ...VALID_REGISTER, password: 'password1!' }).success).toBe(false);
  });

  test('rejects password without lowercase', () => {
    expect(registerSchema.safeParse({ ...VALID_REGISTER, password: 'PASSWORD1!' }).success).toBe(false);
  });

  test('rejects password without number', () => {
    expect(registerSchema.safeParse({ ...VALID_REGISTER, password: 'Password!' }).success).toBe(false);
  });

  test('rejects password without special char', () => {
    expect(registerSchema.safeParse({ ...VALID_REGISTER, password: 'Password1' }).success).toBe(false);
  });

  test('rejects empty first_name', () => {
    expect(registerSchema.safeParse({ ...VALID_REGISTER, first_name: '' }).success).toBe(false);
  });

  test('rejects first_name over 100 chars', () => {
    expect(registerSchema.safeParse({ ...VALID_REGISTER, first_name: 'a'.repeat(101) }).success).toBe(false);
  });
});

describe('loginSchema', () => {
  test('accepts valid credentials', () => {
    expect(loginSchema.safeParse({ email: 'user@example.com', password: 'any' }).success).toBe(true);
  });

  test('accepts weak password (min=1 — wrong-creds must not shadow 422)', () => {
    expect(loginSchema.safeParse({ email: 'user@example.com', password: 'a' }).success).toBe(true);
  });

  test('rejects empty password', () => {
    expect(loginSchema.safeParse({ email: 'user@example.com', password: '' }).success).toBe(false);
  });

  test('rejects invalid email', () => {
    expect(loginSchema.safeParse({ email: 'bad', password: 'any' }).success).toBe(false);
  });
});

describe('refreshSchema', () => {
  test('accepts empty object (cookie-based)', () => {
    expect(refreshSchema.safeParse({}).success).toBe(true);
  });

  test('accepts with refreshToken in body', () => {
    expect(refreshSchema.safeParse({ refreshToken: 'v3.local.xxx' }).success).toBe(true);
  });

  test('rejects empty string refreshToken', () => {
    expect(refreshSchema.safeParse({ refreshToken: '' }).success).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests — expect FAIL**

```bash
mkdir -p src/test/auth
bun test src/test/auth/auth.schema.test.ts
```

Expected: error `Cannot find module '../../modules/auth/auth.schema.js'`

- [ ] **Step 3: Implement `src/modules/auth/auth.schema.ts`**

```ts
// src/modules/auth/auth.schema.ts
import { z } from 'zod';

export const registerSchema = z.object({
  email: z.string().email().max(100),
  password: z
    .string()
    .min(8)
    .max(128)
    .regex(/[A-Z]/, 'Must contain at least one uppercase letter')
    .regex(/[a-z]/, 'Must contain at least one lowercase letter')
    .regex(/[0-9]/, 'Must contain at least one number')
    .regex(/[^A-Za-z0-9]/, 'Must contain at least one special character'),
  first_name: z.string().min(1).max(100),
  last_name: z.string().min(1).max(100).optional(),
});

export const loginSchema = z.object({
  email: z.string().email().max(100),
  password: z.string().min(1).max(128),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1).optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput    = z.infer<typeof loginSchema>;
export type RefreshInput  = z.infer<typeof refreshSchema>;

export type AccessClaims  = { sub: string; role: string; perms: string[]; type: 'access' };
export type RefreshClaims = { sub: string; jti: string; fid: string; type: 'refresh' };
export type DeviceMeta    = { ip: string; userAgent: string };
```

- [ ] **Step 4: Run tests — expect PASS**

```bash
bun test src/test/auth/auth.schema.test.ts
```

Expected: 16 tests passed

- [ ] **Step 5: Commit**

```bash
rtk git add src/modules/auth/auth.schema.ts src/test/auth/auth.schema.test.ts
rtk git commit -m "feat(auth): Zod schemas with strong password validation"
```

---

## Task 7: Test Infrastructure + Seed

**Files:**
- Create: `.env.test`
- Create: `bunfig.toml`
- Create: `src/test/setup.ts`
- Create: `src/test/preload.ts`
- Create: `prisma/seed.ts`
- Modify: `package.json`

- [ ] **Step 1: Generate PASETO test key**

```bash
bun -e "import {randomBytes} from 'node:crypto'; console.log(randomBytes(32).toString('hex'))"
```

Copy the 64-char hex output. You will paste it as `PASETO_LOCAL_KEY` in `.env.test`.

- [ ] **Step 2: Create `.env.test`**

Replace `<test-paseto-key>` with the 64-char hex from Step 1.
Replace `<db-user>` and `<db-pass>` with your local Postgres credentials.

```env
NODE_ENV=test
DATABASE_URL=postgresql://<db-user>:<db-pass>@localhost:5432/erp_v1_test
REDIS_HOST=127.0.0.1
REDIS_PORT=6379
REDIS_PASSWORD=
REDIS_DB=15
PASETO_LOCAL_KEY=<test-paseto-key>
ACCESS_TOKEN_TTL_SEC=900
REFRESH_TOKEN_TTL_SEC=2592000
REFRESH_COOKIE_NAME=REFRESH-TOKEN
CORS_ORIGINS=http://localhost:3001
LOG_LEVEL=error
BASE_URL=http://localhost
S3_BUCKET=test
S3_PUBLIC_URL=http://localhost
```

- [ ] **Step 3: Create `bunfig.toml`**

```toml
[test]
preload = ["./src/test/preload.ts"]
```

- [ ] **Step 4: Create `src/test/setup.ts`**

```ts
// src/test/setup.ts
import prisma from '../config/prisma.js';
import { redisClient } from '../config/redis.js';

export async function resetDatabase(): Promise<void> {
  await prisma.refreshToken.deleteMany();
  await prisma.rolePermission.deleteMany();
  await prisma.suspiciousActivity.deleteMany();
  await prisma.account.deleteMany();    // cascades → user → addresses
  await prisma.permission.deleteMany();
  await prisma.role.deleteMany();
  await seedRoles();
}

async function seedRoles(): Promise<void> {
  const roles = [
    { name: 'Developer',    slug: 'developer',   is_system: true },
    { name: 'Super Admin',  slug: 'super_admin',  is_system: true },
    { name: 'Admin',        slug: 'admin',        is_system: true },
    { name: 'Manager',      slug: 'manager',      is_system: true },
    { name: 'Staff',        slug: 'staff',        is_system: true },
  ];
  for (const role of roles) {
    await prisma.role.upsert({ where: { slug: role.slug }, update: {}, create: role });
  }
}

export async function flushRedis(): Promise<void> {
  await redisClient.flushdb();
}
```

- [ ] **Step 5: Create `src/test/preload.ts`**

```ts
// src/test/preload.ts
import { beforeAll, afterAll } from 'bun:test';
import { resetDatabase, flushRedis } from './setup.js';

beforeAll(async () => {
  await resetDatabase();
  await flushRedis();
});

afterAll(async () => {
  await resetDatabase();
  await flushRedis();
});
```

- [ ] **Step 6: Create `prisma/seed.ts`**

```ts
// prisma/seed.ts
import prisma from '../src/config/prisma.js';

const ROLES = [
  { name: 'Developer',   slug: 'developer',   is_system: true },
  { name: 'Super Admin', slug: 'super_admin',  is_system: true },
  { name: 'Admin',       slug: 'admin',        is_system: true },
  { name: 'Manager',     slug: 'manager',      is_system: true },
  { name: 'Staff',       slug: 'staff',        is_system: true },
] as const;

const PERMISSIONS = [
  { key: 'auth:login',   description: 'Login to the system' },
  { key: 'auth:refresh', description: 'Refresh access token' },
  { key: 'auth:logout',  description: 'Logout from the system' },
  { key: 'auth:me',      description: 'Read own profile' },
] as const;

async function main() {
  console.log('Seeding roles...');
  for (const role of ROLES) {
    await prisma.role.upsert({ where: { slug: role.slug }, update: {}, create: role });
  }

  console.log('Seeding permissions...');
  for (const perm of PERMISSIONS) {
    await prisma.permission.upsert({ where: { key: perm.key }, update: {}, create: perm });
  }

  console.log('Assigning permissions to all roles...');
  const allRoles = await prisma.role.findMany();
  const allPerms = await prisma.permission.findMany();

  for (const role of allRoles) {
    for (const perm of allPerms) {
      await prisma.rolePermission.upsert({
        where: { role_id_permission_id: { role_id: role.id, permission_id: perm.id } },
        update: {},
        create: { role_id: role.id, permission_id: perm.id },
      });
    }
  }

  console.log('Seed complete.');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
```

- [ ] **Step 7: Add seed script to `package.json`**

Add after the `"scripts"` block (or as a top-level field):

```json
"prisma": {
  "seed": "bun prisma/seed.ts"
}
```

Full relevant section of package.json after change:
```json
{
  "name": "api",
  "prisma": {
    "seed": "bun prisma/seed.ts"
  },
  "scripts": {
    ...
  }
}
```

- [ ] **Step 8: Create the test database and run seed on main DB**

```bash
# Create test DB (if it doesn't exist)
createdb erp_v1_test

# Push schema to test DB
DATABASE_URL=postgresql://<db-user>:<db-pass>@localhost:5432/erp_v1_test bunx prisma db push

# Seed main DB
bunx prisma db seed
```

- [ ] **Step 9: Verify preload runs**

```bash
bun test src/test/auth/auth.schema.test.ts
```

Expected: same 16 tests pass (preload now also runs beforeAll/afterAll).

- [ ] **Step 10: Commit**

```bash
rtk git add bunfig.toml src/test/setup.ts src/test/preload.ts prisma/seed.ts package.json
rtk git commit -m "feat(test): test infrastructure — preload, resetDatabase, flushRedis, seed"
# Note: .env.test contains credentials — do NOT commit it
echo ".env.test" >> .gitignore
rtk git add .gitignore
rtk git commit -m "chore: gitignore .env.test"
```

---

## Task 8: Auth Service — TDD (Integration)

**Files:**
- Create: `src/modules/auth/auth.service.ts`
- Create: `src/test/auth/auth.service.test.ts`

- [ ] **Step 1: Write failing integration tests** — `src/test/auth/auth.service.test.ts`

```ts
// src/test/auth/auth.service.test.ts
import { describe, test, expect, beforeAll } from 'bun:test';
import prisma from '../../config/prisma.js';
import { decryptRefresh } from '../../lib/paseto.js';
import {
  register,
  login,
  refresh,
  logout,
  me,
} from '../../modules/auth/auth.service.js';

const device = { ip: '127.0.0.1', userAgent: 'bun-test/1.0' };
let staffRoleId: string;

beforeAll(async () => {
  const role = await prisma.role.findUnique({ where: { slug: 'staff' } });
  if (!role) throw new Error('STAFF role not found — run seed first');
  staffRoleId = role.id;
});

// ── register ──────────────────────────────────────────────────────────
describe('register', () => {
  test('creates account + user and returns account data', async () => {
    const result = await register({
      email: 'reg1@example.com',
      password: 'Password1!',
      first_name: 'Alice',
    });
    expect(result.account.email).toBe('reg1@example.com');
    expect(result.account.status).toBe('ACTIVE');
    expect(result.account.user.first_name).toBe('Alice');
    expect(result.account.user.last_name).toBeNull();
  });

  test('creates account with last_name', async () => {
    const result = await register({
      email: 'reg2@example.com',
      password: 'Password1!',
      first_name: 'Bob',
      last_name: 'Smith',
    });
    expect(result.account.user.last_name).toBe('Smith');
  });

  test('throws ConflictError on duplicate email', async () => {
    await register({ email: 'dup@example.com', password: 'Password1!', first_name: 'Dup' });
    expect(
      register({ email: 'dup@example.com', password: 'Password1!', first_name: 'Dup2' }),
    ).rejects.toThrow('Email already registered');
  });
});

// ── login ─────────────────────────────────────────────────────────────
describe('login', () => {
  test('returns user + token pair on valid credentials', async () => {
    await register({ email: 'login1@example.com', password: 'Password1!', first_name: 'Login' });
    const result = await login({ email: 'login1@example.com', password: 'Password1!' }, device);
    expect(result.user.email).toBe('login1@example.com');
    expect(result.accessToken).toMatch(/^v3\.local\./);
    expect(result.refreshToken).toMatch(/^v3\.local\./);
    expect(result.accessTokenExpiresIn).toBe(900);
    expect(result.refreshTokenExpiresIn).toBe(2592000);
  });

  test('throws UnauthorizedError on wrong password', async () => {
    await register({ email: 'login2@example.com', password: 'Password1!', first_name: 'X' });
    expect(
      login({ email: 'login2@example.com', password: 'WrongPass2@' }, device),
    ).rejects.toThrow('Invalid credentials');
  });

  test('throws UnauthorizedError on unknown email', () => {
    expect(
      login({ email: 'nobody@example.com', password: 'Password1!' }, device),
    ).rejects.toThrow('Invalid credentials');
  });

  test('throws ForbiddenError when account is SUSPENDED', async () => {
    await register({ email: 'suspended@example.com', password: 'Password1!', first_name: 'S' });
    await prisma.account.update({
      where: { email: 'suspended@example.com' },
      data: { status: 'SUSPENDED' },
    });
    expect(
      login({ email: 'suspended@example.com', password: 'Password1!' }, device),
    ).rejects.toThrow('Account is not active');
  });

  test('throws UnauthorizedError when account is soft-deleted', async () => {
    await register({ email: 'deleted@example.com', password: 'Password1!', first_name: 'D' });
    await prisma.account.update({
      where: { email: 'deleted@example.com' },
      data: { deleted_at: new Date() },
    });
    expect(
      login({ email: 'deleted@example.com', password: 'Password1!' }, device),
    ).rejects.toThrow('Invalid credentials');
  });
});

// ── refresh ───────────────────────────────────────────────────────────
describe('refresh', () => {
  test('rotates refresh token and returns new token pair', async () => {
    await register({ email: 'ref1@example.com', password: 'Password1!', first_name: 'R' });
    const { refreshToken: rt1 } = await login(
      { email: 'ref1@example.com', password: 'Password1!' }, device,
    );
    const result = await refresh(rt1, device);
    expect(result.accessToken).toMatch(/^v3\.local\./);
    expect(result.refreshToken).toMatch(/^v3\.local\./);
    expect(result.refreshToken).not.toBe(rt1);
  });

  test('throws UnauthorizedError when called without token', () => {
    expect(refresh(undefined, device)).rejects.toThrow('Refresh token required');
  });

  test('throws UnauthorizedError on unknown jti', () => {
    const garbage = 'v3.local.garbage';
    expect(refresh(garbage, device)).rejects.toThrow();
  });

  test('throws on reuse detection and revokes entire family', async () => {
    await register({ email: 'reuse@example.com', password: 'Password1!', first_name: 'Reuse' });
    const { refreshToken: rt1 } = await login(
      { email: 'reuse@example.com', password: 'Password1!' }, device,
    );
    const { refreshToken: rt2 } = await refresh(rt1, device);
    // rt1 is now replaced — using it again triggers reuse detection
    expect(refresh(rt1, device)).rejects.toThrow('Refresh token reuse detected');
    // rt2 should also be revoked now (entire family revoked)
    expect(refresh(rt2, device)).rejects.toThrow();
  });

  test('throws on expired refresh token', async () => {
    await register({ email: 'expired@example.com', password: 'Password1!', first_name: 'E' });
    const { refreshToken: rt } = await login(
      { email: 'expired@example.com', password: 'Password1!' }, device,
    );
    // Force expire the token in DB
    const claims = await decryptRefresh(rt);
    await prisma.refreshToken.update({
      where: { jti: claims.jti },
      data: { expires_at: new Date(Date.now() - 1000) },
    });
    expect(refresh(rt, device)).rejects.toThrow('Refresh token expired');
  });
});

// ── logout ────────────────────────────────────────────────────────────
describe('logout', () => {
  test('revokes all tokens in family', async () => {
    await register({ email: 'lo1@example.com', password: 'Password1!', first_name: 'L' });
    const { refreshToken: rt } = await login(
      { email: 'lo1@example.com', password: 'Password1!' }, device,
    );
    await logout(rt);
    expect(refresh(rt, device)).rejects.toThrow();
  });

  test('is idempotent — undefined token does nothing', async () => {
    await expect(logout(undefined)).resolves.toBeUndefined();
  });

  test('is idempotent — garbage token does nothing', async () => {
    await expect(logout('v3.local.garbage')).resolves.toBeUndefined();
  });
});

// ── me ────────────────────────────────────────────────────────────────
describe('me', () => {
  test('returns account data for active account', async () => {
    const reg = await register({
      email: 'me1@example.com', password: 'Password1!', first_name: 'Me',
    });
    const result = await me(reg.account.id);
    expect(result.account.email).toBe('me1@example.com');
    expect(result.account.profile.first_name).toBe('Me');
    expect(Array.isArray(result.account.permissions)).toBe(true);
  });

  test('throws UnauthorizedError for unknown account id', () => {
    expect(me('non-existent-id')).rejects.toThrow('Account not found');
  });
});
```

- [ ] **Step 2: Run tests — expect FAIL**

```bash
bun test src/test/auth/auth.service.test.ts
```

Expected: error `Cannot find module '../../modules/auth/auth.service.js'`

- [ ] **Step 3: Implement `src/modules/auth/auth.service.ts`**

```ts
// src/modules/auth/auth.service.ts
import prisma from '../../config/prisma.js';
import { env } from '../../config/env.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import { encryptAccess, encryptRefresh, decryptRefresh, newJti, newFamilyId } from '../../lib/paseto.js';
import { ConflictError, UnauthorizedError, ForbiddenError } from '../../lib/errors.js';
import type { RegisterInput, LoginInput, DeviceMeta } from './auth.schema.js';

const DEFAULT_ROLE_SLUG = 'staff';

export async function register(input: RegisterInput) {
  const hashed = await hashPassword(input.password);

  const role = await prisma.role.findUniqueOrThrow({ where: { slug: DEFAULT_ROLE_SLUG } });

  try {
    const account = await prisma.$transaction(async (tx) => {
      const acc = await tx.account.create({
        data: {
          email: input.email,
          password: hashed,
          status: 'ACTIVE',
          role_id: role.id,
        },
      });
      const user = await tx.user.create({
        data: {
          account_id: acc.id,
          first_name: input.first_name,
          last_name: input.last_name ?? null,
        },
      });
      return { acc, user };
    });

    return {
      account: {
        id: account.acc.id,
        email: account.acc.email,
        status: account.acc.status,
        created_at: account.acc.created_at.toISOString(),
        user: {
          first_name: account.user.first_name,
          last_name: account.user.last_name,
        },
      },
    };
  } catch (err: unknown) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code: string }).code === 'P2002'
    ) {
      throw new ConflictError('Email already registered');
    }
    throw err;
  }
}

export async function login(input: LoginInput, device: DeviceMeta) {
  const account = await prisma.account.findUnique({
    where: { email: input.email },
    include: {
      role: { include: { permissions: { include: { permission: true } } } },
      user: true,
    },
  });

  if (!account || account.deleted_at !== null) {
    throw new UnauthorizedError('Invalid credentials');
  }

  const valid = await verifyPassword(account.password, input.password);
  if (!valid) throw new UnauthorizedError('Invalid credentials');

  if (account.status !== 'ACTIVE') {
    throw new ForbiddenError('Account is not active');
  }

  const jti      = newJti();
  const familyId = newFamilyId();
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_SEC * 1000);

  await prisma.refreshToken.create({
    data: {
      jti,
      family_id: familyId,
      account_id: account.id,
      expires_at: expiresAt,
      user_agent: device.userAgent,
      ip: device.ip,
    },
  });

  const perms = account.role.permissions.map((rp) => rp.permission.key);

  const [accessToken, refreshToken] = await Promise.all([
    encryptAccess({ sub: account.id, role: account.role.slug, perms }),
    encryptRefresh({ sub: account.id, jti, fid: familyId }),
  ]);

  return {
    user: {
      id: account.id,
      email: account.email,
      status: account.status,
      role: account.role.slug,
      permissions: perms,
      profile: {
        first_name: account.user?.first_name ?? '',
        last_name: account.user?.last_name ?? null,
        photo: account.user?.photo ?? null,
      },
    },
    accessToken,
    refreshToken,
    accessTokenExpiresIn: env.ACCESS_TOKEN_TTL_SEC,
    refreshTokenExpiresIn: env.REFRESH_TOKEN_TTL_SEC,
  };
}

export async function refresh(rawToken: string | undefined, device: DeviceMeta) {
  if (!rawToken) throw new UnauthorizedError('Refresh token required');

  let claims: Awaited<ReturnType<typeof decryptRefresh>>;
  try {
    claims = await decryptRefresh(rawToken);
  } catch {
    throw new UnauthorizedError('Invalid refresh token');
  }

  const record = await prisma.refreshToken.findUnique({ where: { jti: claims.jti } });
  if (!record) throw new UnauthorizedError('Refresh token not recognized');

  if (record.revoked_at !== null || record.replaced_by_id !== null) {
    // Reuse detected — revoke entire family
    await prisma.refreshToken.updateMany({
      where: { family_id: claims.fid, revoked_at: null },
      data: { revoked_at: new Date() },
    });
    throw new UnauthorizedError('Refresh token reuse detected');
  }

  if (record.expires_at < new Date()) {
    throw new UnauthorizedError('Refresh token expired');
  }

  const newJtiValue = newJti();
  const newExpiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_SEC * 1000);

  const newRecord = await prisma.refreshToken.create({
    data: {
      jti: newJtiValue,
      family_id: claims.fid,
      account_id: record.account_id,
      expires_at: newExpiresAt,
      user_agent: device.userAgent,
      ip: device.ip,
    },
  });

  await prisma.refreshToken.update({
    where: { id: record.id },
    data: { revoked_at: new Date(), replaced_by_id: newRecord.id },
  });

  // Fetch current role + permissions for new access token
  const account = await prisma.account.findUniqueOrThrow({
    where: { id: record.account_id },
    include: { role: { include: { permissions: { include: { permission: true } } } } },
  });

  const perms = account.role.permissions.map((rp) => rp.permission.key);

  const [accessToken, refreshToken] = await Promise.all([
    encryptAccess({ sub: account.id, role: account.role.slug, perms }),
    encryptRefresh({ sub: account.id, jti: newJtiValue, fid: claims.fid }),
  ]);

  return {
    accessToken,
    refreshToken,
    accessTokenExpiresIn: env.ACCESS_TOKEN_TTL_SEC,
    refreshTokenExpiresIn: env.REFRESH_TOKEN_TTL_SEC,
  };
}

export async function logout(rawToken: string | undefined): Promise<void> {
  if (!rawToken) return;

  let claims: Awaited<ReturnType<typeof decryptRefresh>>;
  try {
    claims = await decryptRefresh(rawToken);
  } catch {
    return; // silent fail — idempotent
  }

  await prisma.refreshToken.updateMany({
    where: { family_id: claims.fid, revoked_at: null },
    data: { revoked_at: new Date() },
  });
}

export async function me(sub: string) {
  const account = await prisma.account.findUnique({
    where: { id: sub },
    include: {
      user: true,
      role: { include: { permissions: { include: { permission: true } } } },
    },
  });

  if (!account || account.deleted_at !== null || account.status !== 'ACTIVE') {
    throw new UnauthorizedError('Account not found');
  }

  const perms = account.role.permissions.map((rp) => rp.permission.key);

  return {
    account: {
      id: account.id,
      email: account.email,
      status: account.status,
      role: account.role.slug,
      permissions: perms,
      profile: {
        first_name: account.user?.first_name ?? '',
        last_name: account.user?.last_name ?? null,
        photo: account.user?.photo ?? null,
      },
      created_at: account.created_at.toISOString(),
    },
  };
}
```

- [ ] **Step 4: Run integration tests — expect PASS**

```bash
bun test src/test/auth/auth.service.test.ts
```

Expected: ~20 tests passed

- [ ] **Step 5: Commit**

```bash
rtk git add src/modules/auth/auth.service.ts src/test/auth/auth.service.test.ts
rtk git commit -m "feat(auth): auth.service — register/login/refresh/logout/me with reuse detection"
```

---

## Task 9: Auth Controller + Route

**Files:**
- Create: `src/modules/auth/auth.controller.ts`
- Replace: `src/modules/auth/auth.route.ts`

- [ ] **Step 1: Create `src/modules/auth/auth.controller.ts`**

```ts
// src/modules/auth/auth.controller.ts
import type { Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { getConnInfo } from 'hono/bun';
import { env } from '../../config/env.js';
import { sendSuccess } from '../../lib/api.response.js';
import * as authService from './auth.service.js';
import type { RegisterInput, LoginInput, RefreshInput } from './auth.schema.js';
import type { RequestUser } from '../../types/index.js';

type HonoVars = { Variables: { user: RequestUser } };

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: 'Strict' as const,
    path: '/api/auth',
    maxAge,
    secure: env.isProduction,
    domain: env.isProduction && env.COOKIE_DOMAIN ? env.COOKIE_DOMAIN : undefined,
  };
}

function getDevice(c: Context) {
  const info = getConnInfo(c);
  return {
    ip: info.remote.address ?? 'unknown',
    userAgent: c.req.header('user-agent') ?? 'unknown',
  };
}

function getRefreshToken(c: Context, body: RefreshInput): string | undefined {
  return body.refreshToken ?? getCookie(c, env.REFRESH_COOKIE_NAME);
}

export async function registerHandler(c: Context) {
  const input = c.req.valid('json') as RegisterInput;
  const data = await authService.register(input);
  return sendSuccess(c, data, 201);
}

export async function loginHandler(c: Context) {
  const input = c.req.valid('json') as LoginInput;
  const data = await authService.login(input, getDevice(c));
  setCookie(c, env.REFRESH_COOKIE_NAME, data.refreshToken, cookieOptions(data.refreshTokenExpiresIn));
  return sendSuccess(c, data);
}

export async function refreshHandler(c: Context) {
  const body = c.req.valid('json') as RefreshInput;
  const rawToken = getRefreshToken(c, body);
  const data = await authService.refresh(rawToken, getDevice(c));
  setCookie(c, env.REFRESH_COOKIE_NAME, data.refreshToken, cookieOptions(data.refreshTokenExpiresIn));
  return sendSuccess(c, data);
}

export async function logoutHandler(c: Context) {
  const body = c.req.valid('json') as RefreshInput;
  const rawToken = getRefreshToken(c, body);
  await authService.logout(rawToken);
  deleteCookie(c, env.REFRESH_COOKIE_NAME, { path: '/api/auth' });
  return sendSuccess(c, { ok: true });
}

export async function meHandler(c: Context<HonoVars>) {
  const user = c.var.user;
  const data = await authService.me(user.id);
  return sendSuccess(c, data);
}
```

- [ ] **Step 2: Replace `src/modules/auth/auth.route.ts`**

```ts
// src/modules/auth/auth.route.ts
import { Hono } from 'hono';
import { originGuard } from '../../middleware/origin.js';
import { authenticate } from '../../middleware/auth.js';
import { zValidator } from '../../lib/validator.js';
import { registerSchema, loginSchema, refreshSchema } from './auth.schema.js';
import {
  registerHandler,
  loginHandler,
  refreshHandler,
  logoutHandler,
  meHandler,
} from './auth.controller.js';
import type { RequestUser } from '../../types/index.js';

type Variables = { user: RequestUser };

const authRoute = new Hono<{ Variables: Variables }>();

authRoute.post('/register', zValidator('json', registerSchema), registerHandler);
authRoute.post('/login',    zValidator('json', loginSchema),    loginHandler);
authRoute.post('/refresh',  originGuard, zValidator('json', refreshSchema), refreshHandler);
authRoute.post('/logout',   zValidator('json', refreshSchema),  logoutHandler);
authRoute.get('/me',        authenticate,                       meHandler);

export default authRoute;
```

- [ ] **Step 3: Commit**

```bash
rtk git add src/modules/auth/auth.controller.ts src/modules/auth/auth.route.ts
rtk git commit -m "feat(auth): controller + route — register/login/refresh/logout/me"
```

---

## Task 10: Route Integration Tests

**Files:**
- Create: `src/test/auth/auth.route.test.ts`

- [ ] **Step 1: Write route tests** — `src/test/auth/auth.route.test.ts`

```ts
// src/test/auth/auth.route.test.ts
import { describe, test, expect, beforeAll } from 'bun:test';
import app from '../../app.js';

const BASE = '/api/auth';

async function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return app.request(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

async function get(path: string, token: string) {
  return app.request(`${BASE}${path}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
}

async function registerUser(email = 'route1@example.com') {
  return post('/register', { email, password: 'Password1!', first_name: 'Route' });
}

async function loginUser(email = 'route1@example.com') {
  return post('/login', { email, password: 'Password1!' });
}

// ── POST /register ────────────────────────────────────────────────────
describe('POST /api/auth/register', () => {
  test('201 with account data', async () => {
    const res = await registerUser('rr1@example.com');
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.status).toBe('success');
    expect(body.data.account.email).toBe('rr1@example.com');
  });

  test('422 on invalid body', async () => {
    const res = await post('/register', { email: 'bad' });
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe('ValidationError');
    expect(Array.isArray(body.details)).toBe(true);
  });

  test('409 on duplicate email', async () => {
    await registerUser('dup-route@example.com');
    const res = await registerUser('dup-route@example.com');
    expect(res.status).toBe(409);
  });
});

// ── POST /login ───────────────────────────────────────────────────────
describe('POST /api/auth/login', () => {
  test('200 with tokens and Set-Cookie header', async () => {
    await registerUser('login-r@example.com');
    const res = await post('/login', { email: 'login-r@example.com', password: 'Password1!' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.accessToken).toMatch(/^v3\.local\./);
    expect(body.data.refreshToken).toMatch(/^v3\.local\./);

    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toContain('REFRESH-TOKEN=');
    expect(cookie.toLowerCase()).toContain('httponly');
    expect(cookie.toLowerCase()).toContain('samesite=strict');
  });

  test('401 on wrong password', async () => {
    await registerUser('login-w@example.com');
    const res = await post('/login', { email: 'login-w@example.com', password: 'WrongPass2@' });
    expect(res.status).toBe(401);
  });

  test('422 on missing body fields', async () => {
    const res = await post('/login', {});
    expect(res.status).toBe(422);
  });
});

// ── POST /refresh ─────────────────────────────────────────────────────
describe('POST /api/auth/refresh', () => {
  test('200 with new token pair', async () => {
    await registerUser('ref-r@example.com');
    const loginRes = await post('/login', { email: 'ref-r@example.com', password: 'Password1!' });
    const loginBody = await loginRes.json();
    const { refreshToken } = loginBody.data;

    const res = await post('/refresh', { refreshToken });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.accessToken).toMatch(/^v3\.local\./);
    expect(body.data.refreshToken).not.toBe(refreshToken);
  });

  test('401 without token in body or cookie', async () => {
    const res = await post('/refresh', {});
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe('UnauthorizedError');
  });
});

// ── POST /logout ──────────────────────────────────────────────────────
describe('POST /api/auth/logout', () => {
  test('200 ok and clears cookie', async () => {
    await registerUser('lo-r@example.com');
    const loginRes = await post('/login', { email: 'lo-r@example.com', password: 'Password1!' });
    const { refreshToken } = (await loginRes.json()).data;

    const res = await post('/logout', { refreshToken });
    expect(res.status).toBe(200);
    expect((await res.json()).data.ok).toBe(true);

    // Token should be revoked — refresh should now fail
    const retryRes = await post('/refresh', { refreshToken });
    expect(retryRes.status).toBe(401);
  });

  test('200 idempotent — no token provided', async () => {
    const res = await post('/logout', {});
    expect(res.status).toBe(200);
  });
});

// ── GET /me ───────────────────────────────────────────────────────────
describe('GET /api/auth/me', () => {
  test('200 with account data', async () => {
    await registerUser('me-r@example.com');
    const loginRes = await post('/login', { email: 'me-r@example.com', password: 'Password1!' });
    const { accessToken } = (await loginRes.json()).data;

    const res = await get('/me', accessToken);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.account.email).toBe('me-r@example.com');
  });

  test('401 without Authorization header', async () => {
    const res = await app.request(`${BASE}/me`, { method: 'GET' });
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe('UnauthorizedError');
  });

  test('401 with invalid token', async () => {
    const res = await get('/me', 'v3.local.invalid');
    expect(res.status).toBe(401);
  });
});
```

- [ ] **Step 2: Run route integration tests**

```bash
bun test src/test/auth/auth.route.test.ts
```

Expected: ~16 tests passed

- [ ] **Step 3: Run full test suite**

```bash
bun test
```

Expected: all tests pass (~50+ tests across all suites)

- [ ] **Step 4: Commit**

```bash
rtk git add src/test/auth/auth.route.test.ts
rtk git commit -m "test(auth): route integration tests — status codes, cookies, bearer guard"
```

---

## Task 11: Docs Update

**Files:**
- Modify: `docs/auth/README.md`
- Modify: `docs/auth/frontend-integration.md`

- [ ] **Step 1: Update `docs/auth/README.md`**

Make these targeted changes:

1. **§3.1 `registerSchema`** — replace the Zod chain with strong password version:
```ts
export const registerSchema = z.object({
    email: z.string().email().max(100),
    password: z.string().min(8).max(128)
        .regex(/[A-Z]/, "Must contain at least one uppercase letter")
        .regex(/[a-z]/, "Must contain at least one lowercase letter")
        .regex(/[0-9]/, "Must contain at least one number")
        .regex(/[^A-Za-z0-9]/, "Must contain at least one special character"),
    first_name: z.string().min(1).max(100),
    last_name: z.string().min(1).max(100).optional(),
});
```

2. **§5.1 Model `Account`** — remove `emailVerify EmailVerify?` line and `emailVerify: EmailVerify?` field from the Prisma block.

3. **§5.3 Seeds** — update note: "5 roles di-seed: `DEVELOPER`, `SUPER_ADMIN`, `ADMIN`, `MANAGER`, `STAFF`"

4. **§6 Error catalog** — change first row from `400` to `422`:
```
| 422 | `ValidationError` | `"Validation failed"` + `details.issues[]` | Body tidak match Zod schema
```

- [ ] **Step 2: Update `docs/auth/frontend-integration.md`**

1. **§1.1 `registerSchema`** — add password regex lines to the FE schema mirror.

2. **§1.4 error catalog** — update `400` to `422` for ValidationError.

3. **§2 FE schema mirror** — update `RegisterSchema` with password regex:
```ts
password: z.string().min(8).max(128)
  .regex(/[A-Z]/, "Must contain at least one uppercase letter")
  .regex(/[a-z]/, "Must contain at least one lowercase letter")
  .regex(/[0-9]/, "Must contain at least one number")
  .regex(/[^A-Za-z0-9]/, "Must contain at least one special character"),
```

- [ ] **Step 3: Commit**

```bash
rtk git add docs/auth/README.md docs/auth/frontend-integration.md
rtk git commit -m "docs(auth): fix 422, strong password in registerSchema, remove emailVerify, update seed"
```

---

## Final Verification

- [ ] **Run full test suite**

```bash
bun test
```

Expected: all tests green — password, paseto, schema, service, route.

- [ ] **Run typecheck**

```bash
bun run typecheck
```

Expected: no errors.

- [ ] **Smoke test the API**

```bash
bun run dev
# In another terminal:
curl -s -X POST http://localhost:3000/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"smoke@example.com","password":"Password1!","first_name":"Smoke"}' | jq .
```

Expected: `{"status":"success","data":{"account":{...}}}`

```bash
curl -s -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"smoke@example.com","password":"Password1!"}' | jq .
```

Expected: `{"status":"success","data":{"user":{...},"accessToken":"v3.local...."}}`
