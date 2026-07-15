# RBAC Division + Position Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ganti schema RBAC lama (`Role/RolePermission/Permission`) dengan `Division + Position` (permissions `String[]`), update auth service, dan bangun admin CRUD endpoint untuk manage division/position.

**Architecture:** Permission dikontrol developer via constants (`src/lib/permissions.ts`); admin assign key ke Position via API; token PASETO embed `perms: string[]` dari `position.permissions` saat login — zero DB query di runtime. `requirePerm(key)` middleware cek token perms.

**Tech Stack:** Hono, Prisma (PostgreSQL), Zod, PASETO v3.local, bun:test

---

## File Map

```
Modify:
  prisma/schema.prisma                                          — drop Role/RolePermission/Permission, add Division/Position, Account.role_id→position_id
  prisma/seed.ts                                                — seed Division + Position (bukan Role)
  src/modules/auth/auth.service.ts                              — register/login/refresh/me: role→position
  src/test/auth/auth.service.test.ts                            — beforeAll: role→position lookup
  src/modules/application/app.routes.ts                         — mount rbac aggregator route

Create:
  src/lib/permissions.ts                                        — PERMISSIONS constants + getAllPermissions()
  src/lib/prisma-errors.ts                                      — shared Prisma error helpers (isPrismaUniqueError, isPrismaNotFoundError)
  src/middleware/permission.ts                                   — requirePerm() middleware

  src/modules/application/rbac/division/division.schema.ts      — Zod schemas Division
  src/modules/application/rbac/division/division.service.ts     — Division CRUD + delete guards
  src/modules/application/rbac/division/division.controller.ts  — Division HTTP handlers
  src/modules/application/rbac/division/division.route.ts       — Division Hono router

  src/modules/application/rbac/position/position.schema.ts      — Zod schemas Position + AssignPosition
  src/modules/application/rbac/position/position.service.ts     — Position CRUD + permissions replace + assign account
  src/modules/application/rbac/position/position.controller.ts  — Position HTTP handlers
  src/modules/application/rbac/position/position.route.ts       — Position Hono router

  src/modules/application/rbac/permission/permission.controller.ts — Permission list handler (read-only)
  src/modules/application/rbac/permission/permission.route.ts   — Permission Hono router

  src/modules/application/rbac/rbac.route.ts                   — Aggregator: mount division + position + permission sub-routes

  src/test/rbac/division.service.test.ts                        — Division service tests
  src/test/rbac/position.service.test.ts                        — Position service tests
  src/test/rbac/division.route.test.ts                          — Division route integration tests
  src/test/rbac/position.route.test.ts                          — Position route integration tests
  src/test/rbac/permission.route.test.ts                        — Permission route integration tests
```

---

## Task 1: Permission Constants

**Files:**

- Create: `src/lib/permissions.ts`

- [ ] **Step 1: Create permissions.ts**

```typescript
// src/lib/permissions.ts

const _PERMISSIONS = {
    INVENTORY: {
        VIEW: { key: "inventory:view", description: "Lihat data inventory" },
        CREATE: {
            key: "inventory:create",
            description: "Tambah data inventory",
        },
        UPDATE: { key: "inventory:update", description: "Edit data inventory" },
        DELETE: {
            key: "inventory:delete",
            description: "Soft delete inventory",
        },
        FORCE_DELETE: {
            key: "inventory:force_delete",
            description: "Hard delete inventory",
        },
    },
    HR: {
        EMPLOYEE_VIEW: {
            key: "hr:employee:view",
            description: "Lihat data karyawan",
        },
        EMPLOYEE_CREATE: {
            key: "hr:employee:create",
            description: "Tambah karyawan",
        },
        EMPLOYEE_UPDATE: {
            key: "hr:employee:update",
            description: "Edit data karyawan",
        },
        LEAVE_APPROVE: {
            key: "hr:leave:approve",
            description: "Approve permohonan cuti",
        },
        PAYROLL_VIEW: {
            key: "hr:payroll:view",
            description: "Lihat data payroll",
        },
    },
    SYSTEM: {
        DIVISION_MANAGE: {
            key: "system:division:manage",
            description: "Kelola divisi",
        },
        POSITION_MANAGE: {
            key: "system:position:manage",
            description: "Kelola posisi & permissions",
        },
        ACCOUNT_ASSIGN: {
            key: "system:account:assign",
            description: "Assign posisi ke akun",
        },
    },
} as const;

export const PERMISSIONS = _PERMISSIONS;

export type PermissionKey =
    (typeof _PERMISSIONS)[keyof typeof _PERMISSIONS][keyof (typeof _PERMISSIONS)[keyof typeof _PERMISSIONS]]["key"];

export function getAllPermissions(): Array<{
    key: string;
    description: string;
    module: string;
}> {
    return Object.entries(_PERMISSIONS).flatMap(([module, perms]) =>
        Object.values(perms).map((p) => ({
            key: p.key,
            description: p.description,
            module,
        })),
    );
}

export function isValidPermissionKey(key: string): boolean {
    return getAllPermissions().some((p) => p.key === key);
}
```

- [ ] **Step 2: Verify compile**

```bash
rtk tsc --noEmit
```

Expected: zero errors

- [ ] **Step 3: Commit**

```bash
git add src/lib/permissions.ts
git commit -m "feat: add permission constants (PERMISSIONS, getAllPermissions)"
```

- [ ] **Step 4: Create prisma-errors.ts**

```typescript
// src/lib/prisma-errors.ts
export function isPrismaUniqueError(err: unknown): boolean {
    return (
        typeof err === "object" &&
        err !== null &&
        "code" in err &&
        (err as { code: string }).code === "P2002"
    );
}

export function isPrismaNotFoundError(err: unknown): boolean {
    return (
        typeof err === "object" &&
        err !== null &&
        "code" in err &&
        (err as { code: string }).code === "P2025"
    );
}
```

- [ ] **Step 5: Commit**

```bash
git add src/lib/prisma-errors.ts
git commit -m "feat: add shared Prisma error helpers (isPrismaUniqueError, isPrismaNotFoundError)"
```

---

## Task 2: Update Prisma Schema

**Files:**

- Modify: `prisma/schema.prisma`

- [ ] **Step 1: Rewrite schema — hapus Role/RolePermission/Permission, tambah Division/Position**

Ganti seluruh content `prisma/schema.prisma` dengan:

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

enum LogActivities {
  CREATE
  UPDATE
  DELETE
  CLEAN
  LOGIN
  LOGOUT
}

model LoggingActivity {
  id          Int           @id @default(autoincrement())
  email       String
  activity    LogActivities
  description String        @db.VarChar(255)
  created_at  DateTime      @default(now())

  @@index([email, activity])
  @@index([created_at])
  @@map("logging_activities")
}
```

---

## Task 3: Update Seed

**Files:**

- Modify: `prisma/seed.ts`

- [ ] **Step 1: Rewrite seed.ts**

```typescript
// prisma/seed.ts
import prisma from "../src/config/prisma.js";
import { getAllPermissions } from "../src/lib/permissions.js";

const ALL_PERM_KEYS = getAllPermissions().map((p) => p.key);

async function main() {
    console.log("Seeding divisions...");
    const systemDiv = await prisma.division.upsert({
        where: { slug: "system" },
        update: {},
        create: { name: "System", slug: "system" },
    });

    console.log("Seeding positions...");
    await prisma.position.upsert({
        where: { slug: "superadmin" },
        update: { permissions: ALL_PERM_KEYS },
        create: {
            division_id: systemDiv.id,
            name: "Super Admin",
            slug: "superadmin",
            permissions: ALL_PERM_KEYS,
            is_system: true,
        },
    });

    await prisma.position.upsert({
        where: { slug: "staff" },
        update: {},
        create: {
            division_id: systemDiv.id,
            name: "Staff",
            slug: "staff",
            permissions: [],
            is_system: true,
        },
    });

    console.log("Seed complete.");
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(() => prisma.$disconnect());
```

---

## Task 4: Run Migration + Seed

- [ ] **Step 1: Generate dan apply migration**

```bash
bunx prisma migrate dev --name rbac-division-position
```

Expected output: migration created + applied, schema synchronized.

Jika ada error FK (data existing di DB): jalankan dulu `bunx prisma migrate reset --force` untuk reset DB dev.

- [ ] **Step 2: Regenerate Prisma client**

```bash
bunx prisma generate
```

- [ ] **Step 3: Run seed**

```bash
bunx prisma db seed
```

Expected: `Seeding divisions... Seeding positions... Seed complete.`

- [ ] **Step 4: Commit**

```bash
git add prisma/schema.prisma prisma/seed.ts prisma/migrations/
git commit -m "feat(db): migrate RBAC to Division+Position schema"
```

---

## Task 5: Update Auth Service

**Files:**

- Modify: `src/modules/auth/auth.service.ts`

- [ ] **Step 1: Update konstanta default slug dan fungsi register**

Ganti baris `DEFAULT_ROLE_SLUG` + `register` function:

```typescript
const DEFAULT_POSITION_SLUG = "staff";

export async function register(input: RequestRegisterDTO) {
    const hashed = await hashPassword(input.password);

    const position = await prisma.position.findUniqueOrThrow({
        where: { slug: DEFAULT_POSITION_SLUG },
    });

    try {
        const account = await prisma.$transaction(async (tx) => {
            const acc = await tx.account.create({
                data: {
                    email: input.email,
                    password: hashed,
                    status: "ACTIVE",
                    position_id: position.id,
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
            typeof err === "object" &&
            err !== null &&
            "code" in err &&
            (err as { code: string }).code === "P2002"
        ) {
            throw new ConflictError("Email already registered");
        }
        throw err;
    }
}
```

- [ ] **Step 2: Update fungsi login**

Ganti blok `const account = await prisma.account.findUnique(...)` dan `const perms = ...` di fungsi `login`:

```typescript
const account = await prisma.account.findUnique({
    where: { email: input.email },
    include: {
        position: { select: { slug: true, permissions: true } },
        user: true,
    },
});
// ...existing checks (deleted_at, status, password)...
const perms = account.position.permissions;

const [accessToken, refreshToken] = await Promise.all([
    encryptAccess({ sub: account.id, role: account.position.slug, perms }),
    encryptRefresh({ sub: account.id, jti, fid: familyId }),
]);

return {
    user: {
        id: account.id,
        email: account.email,
        status: account.status,
        role: account.position.slug,
        permissions: perms,
        profile: {
            first_name: account.user?.first_name ?? "",
            last_name: account.user?.last_name ?? null,
            photo: account.user?.photo ?? null,
        },
    },
    accessToken,
    refreshToken,
    accessTokenExpiresIn: env.ACCESS_TOKEN_TTL_SEC,
    refreshTokenExpiresIn: env.REFRESH_TOKEN_TTL_SEC,
};
```

- [ ] **Step 3: Update fungsi refresh — ganti include role → position**

```typescript
const account = await prisma.account.findUniqueOrThrow({
    where: { id: record.account_id },
    include: { position: { select: { slug: true, permissions: true } } },
});

const perms = account.position.permissions;

const [accessToken, refreshToken] = await Promise.all([
    encryptAccess({ sub: account.id, role: account.position.slug, perms }),
    encryptRefresh({ sub: account.id, jti: newJtiValue, fid: claims.fid }),
]);
```

- [ ] **Step 4: Update fungsi me — ganti include role → position**

```typescript
const account = await prisma.account.findUnique({
    where: { id: sub },
    include: {
        user: true,
        position: { select: { slug: true, permissions: true } },
    },
});

if (!account || account.deleted_at !== null || account.status !== "ACTIVE") {
    throw new UnauthorizedError("Invalid credentials");
}

const perms = account.position.permissions;

return {
    account: {
        id: account.id,
        email: account.email,
        status: account.status,
        role: account.position.slug,
        permissions: perms,
        profile: {
            first_name: account.user?.first_name ?? "",
            last_name: account.user?.last_name ?? null,
            photo: account.user?.photo ?? null,
        },
        created_at: account.created_at.toISOString(),
    },
};
```

- [ ] **Step 5: Typecheck**

```bash
rtk tsc --noEmit
```

Expected: zero errors

---

## Task 6: Update Auth Tests

**Files:**

- Modify: `src/test/auth/auth.service.test.ts`

- [ ] **Step 1: Ganti beforeAll — gunakan prisma.position instead of prisma.role**

Ganti:

```typescript
let staffRoleId: string;

beforeAll(async () => {
    const role = await prisma.role.findUnique({ where: { slug: "staff" } });
    if (!role) throw new Error("STAFF role not found — run seed first");
    staffRoleId = role.id;
});
```

Dengan:

```typescript
let staffPositionId: string;

beforeAll(async () => {
    const position = await prisma.position.findUnique({
        where: { slug: "staff" },
    });
    if (!position) throw new Error("staff position not found — run seed first");
    staffPositionId = position.id;
});
```

- [ ] **Step 2: Ganti semua penggunaan `staffRoleId` → `staffPositionId`**

- [ ] **Step 3: Run auth tests**

```bash
bun test src/test/auth/ --serial
```

Expected: semua test pass

- [ ] **Step 4: Commit**

```bash
git add src/modules/auth/auth.service.ts src/test/auth/auth.service.test.ts
git commit -m "feat(auth): migrate login/register/refresh/me to use Position instead of Role"
```

---

## Task 7: Permission Middleware

**Files:**

- Create: `src/middleware/permission.ts`

- [ ] **Step 1: Create requirePerm middleware**

```typescript
// src/middleware/permission.ts
import type { MiddlewareHandler } from "hono";
import { ForbiddenError } from "../lib/errors.js";
import type { RequestUser } from "../types/index.js";

export const requirePerm =
    (key: string): MiddlewareHandler<{ Variables: { user: RequestUser } }> =>
    async (c, next) => {
        const user = c.get("user");
        if (!user?.perms?.includes(key)) {
            throw new ForbiddenError(`Permission required: ${key}`);
        }
        await next();
    };
```

- [ ] **Step 2: Typecheck**

```bash
rtk tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add src/middleware/permission.ts
git commit -m "feat: add requirePerm middleware for RBAC enforcement"
```

---

## Task 8: Division Schema + Service (TDD)

**Files:**

- Create: `src/modules/application/rbac/division/division.schema.ts`
- Create: `src/modules/application/rbac/division/division.service.ts`
- Create: `src/test/rbac/division.service.test.ts`

- [ ] **Step 1: Create division.schema.ts**

```typescript
// src/modules/application/rbac/division/division.schema.ts
import { z } from "zod";

const slugRegex = /^[a-z0-9-]+$/;

export const RequestDivisionSchema = z.object({
    name: z.string().min(1, "Nama wajib diisi").max(100),
    slug: z
        .string()
        .min(1)
        .max(100)
        .regex(slugRegex, "Slug: huruf kecil, angka, dan tanda -"),
});
// Update = RequestDivisionSchema.partial() — langsung di route, tidak perlu schema baru

export const QueryDivisionSchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    take: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().optional(),
});

export const ResponseDivisionSchema = RequestDivisionSchema.extend({
    id: z.string().guid(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
});

export const ChangeVisibilityQuerySchema = z.object({
    action: z.enum(["hide", "show"]),
});

export type RequestDivisionDTO = z.infer<typeof RequestDivisionSchema>;
export type QueryDivisionDTO = z.infer<typeof QueryDivisionSchema>;
export type ResponseDivisionDTO = z.infer<typeof ResponseDivisionSchema>;
export type ChangeVisibilityQueryDTO = z.infer<
    typeof ChangeVisibilityQuerySchema
>;
```

- [ ] **Step 2: Tulis failing tests**

```typescript
// src/test/rbac/division.service.test.ts
import { describe, test, expect, afterAll } from "bun:test";
import prisma from "../../config/prisma.js";
import {
    createDivision,
    listDivisions,
    getDivision,
    updateDivision,
    changeVisibilitiesDivision,
    hardDeleteDivision,
} from "../../modules/application/rbac/division/division.service.js";
import { ConflictError, NotFoundError } from "../../lib/errors.js";

const SLUG_PREFIX = `test-div-${Date.now()}`;

afterAll(async () => {
    await prisma.division.deleteMany({
        where: { slug: { startsWith: "test-div-" } },
    });
});

describe("createDivision", () => {
    test("creates division and returns it", async () => {
        const div = await createDivision({
            name: "Test Finance",
            slug: `${SLUG_PREFIX}-finance`,
        });
        expect(div.name).toBe("Test Finance");
        expect(div.slug).toBe(`${SLUG_PREFIX}-finance`);
        expect(div.deleted_at).toBeNull();
    });

    test("throws ConflictError on duplicate slug", async () => {
        const slug = `${SLUG_PREFIX}-dup`;
        await createDivision({ name: "Dup1", slug });
        await expect(createDivision({ name: "Dup2", slug })).rejects.toThrow(
            ConflictError,
        );
    });
});

describe("listDivisions", () => {
    test("returns paginated list excluding soft-deleted", async () => {
        const result = await listDivisions({ page: 1, take: 50 });
        expect(result).toHaveProperty("items");
        expect(result).toHaveProperty("total");
        expect(result.items.every((d) => d.deleted_at === null)).toBe(true);
    });
});

describe("getDivision", () => {
    test("returns division by id", async () => {
        const created = await createDivision({
            name: "Get Test",
            slug: `${SLUG_PREFIX}-get`,
        });
        const found = await getDivision(created.id);
        expect(found.id).toBe(created.id);
    });

    test("throws NotFoundError if not found", async () => {
        await expect(
            getDivision("00000000-0000-0000-0000-000000000000"),
        ).rejects.toThrow(NotFoundError);
    });
});

describe("updateDivision", () => {
    test("updates division name", async () => {
        const div = await createDivision({
            name: "Old Name",
            slug: `${SLUG_PREFIX}-upd`,
        });
        const updated = await updateDivision(div.id, { name: "New Name" });
        expect(updated.name).toBe("New Name");
    });

    test("throws ConflictError on duplicate slug", async () => {
        const a = await createDivision({
            name: "A",
            slug: `${SLUG_PREFIX}-conf-a`,
        });
        const b = await createDivision({
            name: "B",
            slug: `${SLUG_PREFIX}-conf-b`,
        });
        await expect(updateDivision(b.id, { slug: a.slug })).rejects.toThrow(
            ConflictError,
        );
    });
});

describe("changeVisibilitiesDivision", () => {
    test("hide: sets deleted_at", async () => {
        const div = await createDivision({
            name: "ToHide",
            slug: `${SLUG_PREFIX}-hide`,
        });
        await changeVisibilitiesDivision(div.id, "hide");
        const raw = await prisma.division.findUnique({ where: { id: div.id } });
        expect(raw?.deleted_at).not.toBeNull();
    });

    test("show: clears deleted_at on hidden division", async () => {
        const div = await createDivision({
            name: "ToShow",
            slug: `${SLUG_PREFIX}-show`,
        });
        await changeVisibilitiesDivision(div.id, "hide");
        await changeVisibilitiesDivision(div.id, "show");
        const raw = await prisma.division.findUnique({ where: { id: div.id } });
        expect(raw?.deleted_at).toBeNull();
    });

    test("hide: throws ConflictError if already hidden", async () => {
        const div = await createDivision({
            name: "AlreadyHidden",
            slug: `${SLUG_PREFIX}-ahide`,
        });
        await changeVisibilitiesDivision(div.id, "hide");
        await expect(
            changeVisibilitiesDivision(div.id, "hide"),
        ).rejects.toThrow(ConflictError);
    });

    test("show: throws ConflictError if already visible", async () => {
        const div = await createDivision({
            name: "AlreadyVisible",
            slug: `${SLUG_PREFIX}-ashow`,
        });
        await expect(
            changeVisibilitiesDivision(div.id, "show"),
        ).rejects.toThrow(ConflictError);
    });
});

describe("hardDeleteDivision", () => {
    test("deletes division when no positions exist", async () => {
        const div = await createDivision({
            name: "ToHardDel",
            slug: `${SLUG_PREFIX}-hdel`,
        });
        await hardDeleteDivision(div.id);
        const raw = await prisma.division.findUnique({ where: { id: div.id } });
        expect(raw).toBeNull();
    });

    test("throws ConflictError when positions still exist", async () => {
        const div = await createDivision({
            name: "WithPos",
            slug: `${SLUG_PREFIX}-wpos`,
        });
        await prisma.position.create({
            data: {
                division_id: div.id,
                name: "P",
                slug: `${SLUG_PREFIX}-p`,
                permissions: [],
            },
        });
        await expect(hardDeleteDivision(div.id)).rejects.toThrow(ConflictError);
    });
});
```

- [ ] **Step 3: Run test — pastikan FAIL karena service belum ada**

```bash
bun test src/test/rbac/division.service.test.ts 2>&1 | head -20
```

Expected: `Cannot find module '../../modules/application/rbac/division/division.service.js'`

- [ ] **Step 4: Implementasi division.service.ts**

```typescript
// src/modules/application/rbac/division/division.service.ts
import prisma from "../../../../config/prisma.js";
import { ConflictError, NotFoundError } from "../../../../lib/errors.js";
import { isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import type {
    RequestDivisionDTO,
    QueryDivisionDTO,
} from "./division.schema.js";

export async function createDivision(data: RequestDivisionDTO) {
    try {
        return await prisma.division.create({ data });
    } catch (err: unknown) {
        if (isPrismaUniqueError(err))
            throw new ConflictError("Slug sudah digunakan");
        throw err;
    }
}

export async function listDivisions(query: QueryDivisionDTO) {
    const { page, take, search } = query;
    const where = {
        deleted_at: null,
        ...(search && {
            name: { contains: search, mode: "insensitive" as const },
        }),
    };
    const [items, total] = await Promise.all([
        prisma.division.findMany({
            where,
            orderBy: { name: "asc" },
            skip: (page - 1) * take,
            take,
        }),
        prisma.division.count({ where }),
    ]);
    return { items, total, page, take };
}

export async function getDivision(id: string) {
    const div = await prisma.division.findFirst({
        where: { id, deleted_at: null },
    });
    if (!div) throw new NotFoundError("Division tidak ditemukan");
    return div;
}

export async function updateDivision(
    id: string,
    data: Partial<RequestDivisionDTO>,
) {
    await getDivision(id);
    try {
        return await prisma.division.update({ where: { id }, data });
    } catch (err: unknown) {
        if (isPrismaUniqueError(err))
            throw new ConflictError("Slug sudah digunakan");
        throw err;
    }
}

export async function changeVisibilitiesDivision(
    id: string,
    action: "hide" | "show",
) {
    const div = await prisma.division.findFirst({ where: { id } });
    if (!div) throw new NotFoundError("Division tidak ditemukan");

    if (action === "hide" && div.deleted_at !== null)
        throw new ConflictError("Divisi sudah disembunyikan");
    if (action === "show" && div.deleted_at === null)
        throw new ConflictError("Divisi sudah terlihat");

    if (action === "hide") {
        const activeAccounts = await prisma.account.count({
            where: { position: { division_id: id }, deleted_at: null },
        });
        if (activeAccounts > 0)
            throw new ConflictError(
                `Divisi memiliki ${activeAccounts} akun aktif`,
            );
    }

    return prisma.division.update({
        where: { id },
        data: { deleted_at: action === "hide" ? new Date() : null },
    });
}

export async function hardDeleteDivision(id: string) {
    await getDivision(id);

    const positionCount = await prisma.position.count({
        where: { division_id: id },
    });
    if (positionCount > 0)
        throw new ConflictError(
            `Hapus ${positionCount} position dulu sebelum hapus divisi`,
        );

    return prisma.division.delete({ where: { id } });
}
```

- [ ] **Step 5: Run tests — pastikan semua PASS**

```bash
bun test src/test/rbac/division.service.test.ts --serial
```

Expected: all tests pass

- [ ] **Step 6: Commit**

```bash
git add src/modules/application/rbac/division/division.schema.ts \
        src/modules/application/rbac/division/division.service.ts \
        src/test/rbac/division.service.test.ts
git commit -m "feat(rbac): add Division schema + service with CRUD and delete guards"
```

---

## Task 9: Position Schema + Service (TDD)

**Files:**

- Create: `src/modules/application/rbac/position/position.schema.ts`
- Create: `src/modules/application/rbac/position/position.service.ts`
- Create: `src/test/rbac/position.service.test.ts`

- [ ] **Step 1: Create position.schema.ts**

```typescript
// src/modules/application/rbac/position/position.schema.ts
import { z } from "zod";

const slugRegex = /^[a-z0-9-]+$/;

export const RequestPositionSchema = z.object({
    division_id: z.string().guid("division_id harus UUID"),
    name: z.string().min(1, "Nama wajib diisi").max(100),
    slug: z
        .string()
        .min(1)
        .max(100)
        .regex(slugRegex, "Slug: huruf kecil, angka, dan tanda -"),
    permissions: z.array(z.string().max(100)).default([]),
});
// Update = RequestPositionSchema.omit({ permissions: true }).partial() — langsung di route

export const RequestPositionPermissionSchema = z.object({
    permissions: z.array(z.string().max(100)),
});

export const ResponsePositionSchema = RequestPositionSchema.extend({
    id: z.string().guid(),
    is_system: z.boolean(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
});

export const QueryPositionSchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    take: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().optional(),
    division_id: z.string().guid().optional(),
});

export const RequestPositionAssignSchema = z.object({
    position_id: z.string().guid("position_id harus UUID"),
});

export type RequestPositionDTO = z.infer<typeof RequestPositionSchema>;
export type RequestPositionPermissionDTO = z.infer<
    typeof RequestPositionPermissionSchema
>;
export type ResponsePositionDTO = z.infer<typeof ResponsePositionSchema>;
export type QueryPositionDTO = z.infer<typeof QueryPositionSchema>;
export type RequestPositionAssignDTO = z.infer<
    typeof RequestPositionAssignSchema
>;
```

- [ ] **Step 2: Tulis failing tests**

```typescript
// src/test/rbac/position.service.test.ts
import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import prisma from "../../config/prisma.js";
import {
    createPosition,
    listPositions,
    getPosition,
    updatePosition,
    updatePositionPermissions,
    softDeletePosition,
    hardDeletePosition,
} from "../../modules/application/rbac/position/position.service.js";
import {
    ConflictError,
    ForbiddenError,
    NotFoundError,
    ValidationError,
} from "../../lib/errors.js";

const PREFIX = `test-pos-${Date.now()}`;
let divisionId: string;

beforeAll(async () => {
    const div = await prisma.division.create({
        data: { name: "Test Division Pos", slug: `${PREFIX}-div` },
    });
    divisionId = div.id;
});

afterAll(async () => {
    await prisma.position.deleteMany({
        where: { slug: { startsWith: "test-pos-" } },
    });
    await prisma.division.deleteMany({
        where: { slug: { startsWith: "test-pos-" } },
    });
});

describe("createPosition", () => {
    test("creates position and returns it", async () => {
        const pos = await createPosition({
            division_id: divisionId,
            name: "Admin Test",
            slug: `${PREFIX}-admin`,
            permissions: ["inventory:view"],
        });
        expect(pos.name).toBe("Admin Test");
        expect(pos.permissions).toContain("inventory:view");
        expect(pos.deleted_at).toBeNull();
    });

    test("throws ConflictError on duplicate slug", async () => {
        const slug = `${PREFIX}-dup`;
        await createPosition({
            division_id: divisionId,
            name: "Dup1",
            slug,
            permissions: [],
        });
        await expect(
            createPosition({
                division_id: divisionId,
                name: "Dup2",
                slug,
                permissions: [],
            }),
        ).rejects.toThrow(ConflictError);
    });
});

describe("listPositions", () => {
    test("returns paginated list excluding soft-deleted", async () => {
        const result = await listPositions({ page: 1, take: 50 });
        expect(result.items.every((p) => p.deleted_at === null)).toBe(true);
    });

    test("filters by division_id", async () => {
        const result = await listPositions({
            page: 1,
            take: 50,
            division_id: divisionId,
        });
        expect(result.items.every((p) => p.division_id === divisionId)).toBe(
            true,
        );
    });
});

describe("getPosition", () => {
    test("returns position by id", async () => {
        const pos = await createPosition({
            division_id: divisionId,
            name: "GetTest",
            slug: `${PREFIX}-get`,
            permissions: [],
        });
        const found = await getPosition(pos.id);
        expect(found.id).toBe(pos.id);
    });

    test("throws NotFoundError", async () => {
        await expect(
            getPosition("00000000-0000-0000-0000-000000000000"),
        ).rejects.toThrow(NotFoundError);
    });
});

describe("updatePositionPermissions", () => {
    test("replaces full permissions array", async () => {
        const pos = await createPosition({
            division_id: divisionId,
            name: "PermTest",
            slug: `${PREFIX}-perm`,
            permissions: [],
        });
        const updated = await updatePositionPermissions(pos.id, [
            "inventory:view",
            "inventory:create",
        ]);
        expect(updated.permissions).toEqual([
            "inventory:view",
            "inventory:create",
        ]);
    });

    test("throws ValidationError on invalid permission key", async () => {
        const pos = await createPosition({
            division_id: divisionId,
            name: "BadPerm",
            slug: `${PREFIX}-badperm`,
            permissions: [],
        });
        await expect(
            updatePositionPermissions(pos.id, ["this:is:invalid"]),
        ).rejects.toThrow(ValidationError);
    });
});

describe("softDeletePosition", () => {
    test("sets deleted_at", async () => {
        const pos = await createPosition({
            division_id: divisionId,
            name: "SoftDel",
            slug: `${PREFIX}-sdel`,
            permissions: [],
        });
        await softDeletePosition(pos.id);
        const raw = await prisma.position.findUnique({ where: { id: pos.id } });
        expect(raw?.deleted_at).not.toBeNull();
    });

    test("throws ForbiddenError on is_system position", async () => {
        const sysPos = await prisma.position.findFirst({
            where: { is_system: true },
        });
        if (!sysPos) throw new Error("no system position — run seed");
        await expect(softDeletePosition(sysPos.id)).rejects.toThrow(
            ForbiddenError,
        );
    });
});

describe("hardDeletePosition", () => {
    test("deletes position when no active accounts", async () => {
        const pos = await createPosition({
            division_id: divisionId,
            name: "HardDel",
            slug: `${PREFIX}-hdel`,
            permissions: [],
        });
        await hardDeletePosition(pos.id);
        expect(
            await prisma.position.findUnique({ where: { id: pos.id } }),
        ).toBeNull();
    });
});
```

- [ ] **Step 3: Run test — pastikan FAIL**

```bash
bun test src/test/rbac/position.service.test.ts 2>&1 | head -20
```

Expected: `Cannot find module '../../modules/application/rbac/position/position.service.js'`

- [ ] **Step 4: Implementasi position.service.ts**

```typescript
// src/modules/application/rbac/position/position.service.ts
import prisma from "../../../../config/prisma.js";
import {
    ConflictError,
    ForbiddenError,
    NotFoundError,
    ValidationError,
} from "../../../../lib/errors.js";
import { isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import { isValidPermissionKey } from "../../../../lib/permissions.js";
import type {
    RequestPositionDTO,
    QueryPositionDTO,
} from "./position.schema.js";

export async function createPosition(data: RequestPositionDTO) {
    try {
        return await prisma.position.create({
            data,
            include: { division: true },
        });
    } catch (err: unknown) {
        if (isPrismaUniqueError(err))
            throw new ConflictError("Slug sudah digunakan");
        throw err;
    }
}

export async function listPositions(query: QueryPositionDTO) {
    const { page, take, search, division_id } = query;
    const where = {
        deleted_at: null,
        ...(division_id && { division_id }),
        ...(search && {
            name: { contains: search, mode: "insensitive" as const },
        }),
    };
    const [items, total] = await Promise.all([
        prisma.position.findMany({
            where,
            include: { division: true },
            orderBy: { name: "asc" },
            skip: (page - 1) * take,
            take,
        }),
        prisma.position.count({ where }),
    ]);
    return { items, total, page, take };
}

export async function getPosition(id: string) {
    const pos = await prisma.position.findFirst({
        where: { id, deleted_at: null },
        include: { division: true },
    });
    if (!pos) throw new NotFoundError("Position tidak ditemukan");
    return pos;
}

export async function updatePosition(
    id: string,
    data: Partial<Omit<RequestPositionDTO, "permissions">>,
) {
    await getPosition(id);
    try {
        return await prisma.position.update({
            where: { id },
            data,
            include: { division: true },
        });
    } catch (err: unknown) {
        if (isPrismaUniqueError(err))
            throw new ConflictError("Slug sudah digunakan");
        throw err;
    }
}

export async function updatePositionPermissions(
    id: string,
    permissions: string[],
) {
    await getPosition(id);
    const invalidKeys = permissions.filter((k) => !isValidPermissionKey(k));
    if (invalidKeys.length > 0)
        throw new ValidationError(
            `Permission key tidak valid: ${invalidKeys.join(", ")}`,
        );

    return prisma.position.update({
        where: { id },
        data: { permissions },
        include: { division: true },
    });
}

export async function softDeletePosition(id: string) {
    const pos = await getPosition(id);
    if (pos.is_system)
        throw new ForbiddenError("System position tidak bisa dihapus");

    const activeAccounts = await prisma.account.count({
        where: { position_id: id, deleted_at: null },
    });
    if (activeAccounts > 0)
        throw new ConflictError(
            `Position digunakan oleh ${activeAccounts} akun aktif`,
        );

    return prisma.position.update({
        where: { id },
        data: { deleted_at: new Date() },
    });
}

export async function hardDeletePosition(id: string) {
    const pos = await getPosition(id);
    if (pos.is_system)
        throw new ForbiddenError("System position tidak bisa dihapus");

    const activeAccounts = await prisma.account.count({
        where: { position_id: id, deleted_at: null },
    });
    if (activeAccounts > 0)
        throw new ConflictError(
            `Position digunakan oleh ${activeAccounts} akun aktif`,
        );

    return prisma.position.delete({ where: { id } });
}

export async function assignPositionToAccount(
    accountId: string,
    positionId: string,
) {
    const pos = await getPosition(positionId);
    if (!pos) throw new NotFoundError("Position tidak ditemukan");

    const account = await prisma.account.findFirst({
        where: { id: accountId, deleted_at: null },
    });
    if (!account) throw new NotFoundError("Account tidak ditemukan");

    return prisma.account.update({
        where: { id: accountId },
        data: { position_id: positionId },
        select: { id: true, email: true, position_id: true },
    });
}
```

- [ ] **Step 5: Run tests — pastikan semua PASS**

```bash
bun test src/test/rbac/position.service.test.ts --serial
```

Expected: all tests pass

- [ ] **Step 6: Commit**

```bash
git add src/modules/application/rbac/position/position.schema.ts \
        src/modules/application/rbac/position/position.service.ts \
        src/test/rbac/position.service.test.ts
git commit -m "feat(rbac): add Position schema + service with CRUD, permissions update, and delete guards"
```

---

## Task 10: Per-Scope Controllers + Routes + Aggregator

**Files:**

- Create: `src/modules/application/rbac/division/division.controller.ts`
- Create: `src/modules/application/rbac/division/division.route.ts`
- Create: `src/modules/application/rbac/position/position.controller.ts`
- Create: `src/modules/application/rbac/position/position.route.ts`
- Create: `src/modules/application/rbac/permission/permission.controller.ts`
- Create: `src/modules/application/rbac/permission/permission.route.ts`
- Create: `src/modules/application/rbac/rbac.route.ts`

- [ ] **Step 1: Create division.controller.ts**

```typescript
// src/modules/application/rbac/division/division.controller.ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity.js";
import * as svc from "./division.service.js";
import type {
    RequestDivisionDTO,
    QueryDivisionDTO,
    ChangeVisibilityQueryDTO,
} from "./division.schema.js";

export async function listDivisionsHandler(c: Context) {
    const query = getValidated<QueryDivisionDTO>(c, "query");
    return sendSuccess(c, await svc.listDivisions(query));
}

export async function createDivisionHandler(c: Context) {
    const body = getValidated<RequestDivisionDTO>(c, "json");
    const result = await svc.createDivision(body);
    await logActivity(c, "CREATE", `Division "${result.name}" dibuat`);
    return sendSuccess(c, result, 201);
}

export async function getDivisionHandler(c: Context) {
    const { id } = c.req.param();
    return sendSuccess(c, await svc.getDivision(id));
}

export async function updateDivisionHandler(c: Context) {
    const { id } = c.req.param();
    const body = getValidated<Partial<RequestDivisionDTO>>(c, "json");
    const result = await svc.updateDivision(id, body);
    await logActivity(c, "UPDATE", `Division "${result.name}" diperbarui`);
    return sendSuccess(c, result);
}

export async function changeVisibilitiesDivisionHandler(c: Context) {
    const { id } = c.req.param();
    const { action } = getValidated<ChangeVisibilityQueryDTO>(c, "query");
    const result = await svc.changeVisibilitiesDivision(id, action);

    const actType = action === "hide" ? "DELETE" : "UPDATE";
    const actMsg =
        action === "hide"
            ? `Division "${result.name}" disembunyikan`
            : `Division "${result.name}" ditampilkan kembali`;
    await logActivity(c, actType, actMsg);

    const message =
        action === "hide"
            ? "Division berhasil disembunyikan"
            : "Division berhasil ditampilkan kembali";
    return sendSuccess(c, { message });
}

export async function hardDeleteDivisionHandler(c: Context) {
    const { id } = c.req.param();
    const div = await svc.getDivision(id);
    await svc.hardDeleteDivision(id);
    await logActivity(c, "DELETE", `Division "${div.name}" dihapus permanen`);
    return sendSuccess(c, { message: "Division berhasil dihapus permanen" });
}
```

- [ ] **Step 2: Create division.route.ts**

```typescript
// src/modules/application/rbac/division/division.route.ts
import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import {
    RequestDivisionSchema,
    QueryDivisionSchema,
    ChangeVisibilityQuerySchema,
} from "./division.schema.js";
import {
    listDivisionsHandler,
    createDivisionHandler,
    getDivisionHandler,
    updateDivisionHandler,
    changeVisibilitiesDivisionHandler,
    hardDeleteDivisionHandler,
} from "./division.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const divisionRoute = new Hono<{ Variables: { user: RequestUser } }>();

divisionRoute.get(
    "/",
    requirePerm("system:division:manage"),
    validate("query", QueryDivisionSchema),
    listDivisionsHandler,
);
divisionRoute.post(
    "/",
    requirePerm("system:division:manage"),
    validate("json", RequestDivisionSchema),
    createDivisionHandler,
);
divisionRoute.get(
    "/:id",
    requirePerm("system:division:manage"),
    getDivisionHandler,
);
divisionRoute.patch(
    "/:id",
    requirePerm("system:division:manage"),
    validate("json", RequestDivisionSchema.partial()),
    updateDivisionHandler,
);
divisionRoute.patch(
    "/:id/visibility",
    requirePerm("system:division:manage"),
    validate("query", ChangeVisibilityQuerySchema),
    changeVisibilitiesDivisionHandler,
);
divisionRoute.delete(
    "/:id/hard",
    requirePerm("system:division:manage"),
    hardDeleteDivisionHandler,
);

export default divisionRoute;
```

- [ ] **Step 3: Create position.controller.ts**

```typescript
// src/modules/application/rbac/position/position.controller.ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity.js";
import * as svc from "./position.service.js";
import type {
    RequestPositionDTO,
    RequestPositionPermissionDTO,
    QueryPositionDTO,
    RequestPositionAssignDTO,
} from "./position.schema.js";

export async function listPositionsHandler(c: Context) {
    const query = getValidated<QueryPositionDTO>(c, "query");
    return sendSuccess(c, await svc.listPositions(query));
}

export async function createPositionHandler(c: Context) {
    const body = getValidated<RequestPositionDTO>(c, "json");
    const result = await svc.createPosition(body);
    await logActivity(c, "CREATE", `Position "${result.name}" dibuat`);
    return sendSuccess(c, result, 201);
}

export async function getPositionHandler(c: Context) {
    const { id } = c.req.param();
    return sendSuccess(c, await svc.getPosition(id));
}

export async function updatePositionHandler(c: Context) {
    const { id } = c.req.param();
    const body = getValidated<Partial<Omit<RequestPositionDTO, "permissions">>>(
        c,
        "json",
    );
    const result = await svc.updatePosition(id, body);
    await logActivity(c, "UPDATE", `Position "${result.name}" diperbarui`);
    return sendSuccess(c, result);
}

export async function updatePositionPermissionsHandler(c: Context) {
    const { id } = c.req.param();
    const body = getValidated<RequestPositionPermissionDTO>(c, "json");
    const result = await svc.updatePositionPermissions(id, body.permissions);
    await logActivity(
        c,
        "UPDATE",
        `Permissions Position "${result.name}" diperbarui`,
    );
    return sendSuccess(c, result);
}

export async function softDeletePositionHandler(c: Context) {
    const { id } = c.req.param();
    const pos = await svc.getPosition(id);
    await svc.softDeletePosition(id);
    await logActivity(c, "DELETE", `Position "${pos.name}" dihapus (soft)`);
    return sendSuccess(c, { message: "Position berhasil dihapus" });
}

export async function hardDeletePositionHandler(c: Context) {
    const { id } = c.req.param();
    const pos = await svc.getPosition(id);
    await svc.hardDeletePosition(id);
    await logActivity(c, "DELETE", `Position "${pos.name}" dihapus permanen`);
    return sendSuccess(c, { message: "Position berhasil dihapus permanen" });
}

export async function assignPositionHandler(c: Context) {
    const { id } = c.req.param();
    const body = getValidated<RequestPositionAssignDTO>(c, "json");
    const result = await svc.assignPositionToAccount(id, body.position_id);
    await logActivity(
        c,
        "UPDATE",
        `Account ${id} di-assign ke position ${body.position_id}`,
    );
    return sendSuccess(c, result);
}
```

- [ ] **Step 4: Create position.route.ts**

```typescript
// src/modules/application/rbac/position/position.route.ts
import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import {
    RequestPositionSchema,
    RequestPositionPermissionSchema,
    QueryPositionSchema,
} from "./position.schema.js";
import {
    listPositionsHandler,
    createPositionHandler,
    getPositionHandler,
    updatePositionHandler,
    updatePositionPermissionsHandler,
    softDeletePositionHandler,
    hardDeletePositionHandler,
} from "./position.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const positionRoute = new Hono<{ Variables: { user: RequestUser } }>();

positionRoute.get(
    "/",
    requirePerm("system:position:manage"),
    validate("query", QueryPositionSchema),
    listPositionsHandler,
);
positionRoute.post(
    "/",
    requirePerm("system:position:manage"),
    validate("json", RequestPositionSchema),
    createPositionHandler,
);
positionRoute.get(
    "/:id",
    requirePerm("system:position:manage"),
    getPositionHandler,
);
positionRoute.patch(
    "/:id",
    requirePerm("system:position:manage"),
    validate(
        "json",
        RequestPositionSchema.omit({ permissions: true }).partial(),
    ),
    updatePositionHandler,
);
positionRoute.put(
    "/:id/permissions",
    requirePerm("system:position:manage"),
    validate("json", RequestPositionPermissionSchema),
    updatePositionPermissionsHandler,
);
positionRoute.delete(
    "/:id",
    requirePerm("system:position:manage"),
    softDeletePositionHandler,
);
positionRoute.delete(
    "/:id/hard",
    requirePerm("system:position:manage"),
    hardDeletePositionHandler,
);

export default positionRoute;
```

- [ ] **Step 5: Create permission.controller.ts**

```typescript
// src/modules/application/rbac/permission/permission.controller.ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getAllPermissions } from "../../../../lib/permissions.js";

export async function listPermissionsHandler(c: Context) {
    return sendSuccess(c, getAllPermissions());
}
```

- [ ] **Step 6: Create permission.route.ts**

```typescript
// src/modules/application/rbac/permission/permission.route.ts
import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { listPermissionsHandler } from "./permission.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const permissionRoute = new Hono<{ Variables: { user: RequestUser } }>();

permissionRoute.get(
    "/",
    requirePerm("system:position:manage"),
    listPermissionsHandler,
);

export default permissionRoute;
```

- [ ] **Step 7: Create rbac.route.ts (aggregator)**

```typescript
// src/modules/application/rbac/rbac.route.ts
import { Hono } from "hono";
import { authenticate } from "../../../middleware/auth.js";
import { requirePerm } from "../../../middleware/permission.js";
import { validate } from "../../../lib/validator.js";
import divisionRoute from "./division/division.route.js";
import positionRoute from "./position/position.route.js";
import permissionRoute from "./permission/permission.route.js";
import { RequestPositionAssignSchema } from "./position/position.schema.js";
import { assignPositionHandler } from "./position/position.controller.js";
import type { RequestUser } from "../../../types/index.js";

const rbacRoute = new Hono<{ Variables: { user: RequestUser } }>();

rbacRoute.use("*", authenticate);

rbacRoute.route("/divisions", divisionRoute);
rbacRoute.route("/positions", positionRoute);
rbacRoute.route("/permissions", permissionRoute);

rbacRoute.patch(
    "/accounts/:id/position",
    requirePerm("system:account:assign"),
    validate("json", RequestPositionAssignSchema),
    assignPositionHandler,
);

export default rbacRoute;
```

- [ ] **Step 8: Typecheck**

```bash
rtk tsc --noEmit
```

Expected: zero errors

- [ ] **Step 9: Commit**

```bash
git add src/modules/application/rbac/
git commit -m "feat(rbac): add per-scope controllers, routes, and aggregator rbac.route.ts"
```

---

## Task 11: Mount RBAC Route

**Files:**

- Modify: `src/modules/application/app.routes.ts`

- [ ] **Step 1: Mount rbac aggregator**

```typescript
// src/modules/application/app.routes.ts
import { Hono } from "hono";
import rbacRoute from "./rbac/rbac.route.js";

const appRoutes = new Hono();

appRoutes.route("/rbac", rbacRoute);

export default appRoutes;
```

- [ ] **Step 2: Typecheck**

```bash
rtk tsc --noEmit
```

- [ ] **Step 3: Start dev server dan verify health**

```bash
bun run dev &
sleep 2
curl -s http://localhost:3000/health | grep '"status":"healthy"'
```

Expected: `"status":"healthy"`

- [ ] **Step 4: Commit**

```bash
git add src/modules/application/app.routes.ts
git commit -m "feat: mount RBAC route at /api/app/rbac"
```

---

## Task 12: Route Integration Tests

**Files:**

- Create: `src/test/rbac/division.route.test.ts`
- Create: `src/test/rbac/position.route.test.ts`
- Create: `src/test/rbac/permission.route.test.ts`

- [ ] **Step 1: Create permission.route.test.ts**

```typescript
// src/test/rbac/permission.route.test.ts
import { describe, test, expect, beforeAll } from "bun:test";
import app from "../../app.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
let superToken: string;
let noPermToken: string;

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: "test-admin",
        role: "superadmin",
        perms: ALL_PERMS,
    });
    noPermToken = await encryptAccess({
        sub: "test-staff",
        role: "staff",
        perms: [],
    });
});

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

describe("GET /api/app/rbac/permissions", () => {
    test("200 with all permission items", async () => {
        const res = await app.request("/api/app/rbac/permissions", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as {
            data: Array<{ key: string; module: string }>;
        };
        expect(body.data.length).toBeGreaterThan(0);
        expect(body.data[0]).toHaveProperty("key");
        expect(body.data[0]).toHaveProperty("module");
    });

    test("401 without token", async () => {
        const res = await app.request("/api/app/rbac/permissions");
        expect(res.status).toBe(401);
    });

    test("403 without permission", async () => {
        const res = await app.request("/api/app/rbac/permissions", {
            headers: auth(noPermToken),
        });
        expect(res.status).toBe(403);
    });
});
```

- [ ] **Step 2: Create division.route.test.ts**

```typescript
// src/test/rbac/division.route.test.ts
import { describe, test, expect, beforeAll } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const PREFIX = `rdtst-${Date.now()}`;
let superToken: string;

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: "test-admin",
        role: "superadmin",
        perms: ALL_PERMS,
    });
});

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const json = { "Content-Type": "application/json" };

describe("POST /api/app/rbac/divisions", () => {
    test("201 creates division", async () => {
        const res = await app.request("/api/app/rbac/divisions", {
            method: "POST",
            headers: { ...auth(superToken), ...json },
            body: JSON.stringify({
                name: "Route Test Div",
                slug: `${PREFIX}-div`,
            }),
        });
        expect(res.status).toBe(201);
        const body = (await res.json()) as {
            data: { id: string; slug: string };
        };
        expect(body.data.slug).toBe(`${PREFIX}-div`);
        await prisma.division.delete({ where: { id: body.data.id } });
    });

    test("409 on duplicate slug", async () => {
        const slug = `${PREFIX}-dup`;
        await prisma.division.create({ data: { name: "Dup", slug } });
        const res = await app.request("/api/app/rbac/divisions", {
            method: "POST",
            headers: { ...auth(superToken), ...json },
            body: JSON.stringify({ name: "Dup2", slug }),
        });
        expect(res.status).toBe(409);
        await prisma.division.deleteMany({ where: { slug } });
    });
});

describe("GET /api/app/rbac/divisions", () => {
    test("200 returns paginated list", async () => {
        const res = await app.request("/api/app/rbac/divisions", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as {
            data: { items: unknown[]; total: number };
        };
        expect(body.data).toHaveProperty("items");
        expect(body.data).toHaveProperty("total");
    });
});
```

- [ ] **Step 3: Create position.route.test.ts**

```typescript
// src/test/rbac/position.route.test.ts
import { describe, test, expect, beforeAll } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const PREFIX = `rptst-${Date.now()}`;
let superToken: string;

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: "test-admin",
        role: "superadmin",
        perms: ALL_PERMS,
    });
});

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const json = { "Content-Type": "application/json" };

describe("POST /api/app/rbac/positions", () => {
    test("201 creates position", async () => {
        const div = await prisma.division.create({
            data: { name: "PosRouteDiv", slug: `${PREFIX}-prd` },
        });
        const res = await app.request("/api/app/rbac/positions", {
            method: "POST",
            headers: { ...auth(superToken), ...json },
            body: JSON.stringify({
                division_id: div.id,
                name: "Test Position",
                slug: `${PREFIX}-pos`,
                permissions: [],
            }),
        });
        expect(res.status).toBe(201);
        const body = (await res.json()) as { data: { id: string } };
        await prisma.position.delete({ where: { id: body.data.id } });
        await prisma.division.delete({ where: { id: div.id } });
    });
});

describe("PUT /api/app/rbac/positions/:id/permissions", () => {
    test("200 replaces permissions", async () => {
        const div = await prisma.division.create({
            data: { name: "PermRouteDiv", slug: `${PREFIX}-prd2` },
        });
        const pos = await prisma.position.create({
            data: {
                division_id: div.id,
                name: "PP",
                slug: `${PREFIX}-pp`,
                permissions: [],
            },
        });
        const res = await app.request(
            `/api/app/rbac/positions/${pos.id}/permissions`,
            {
                method: "PUT",
                headers: { ...auth(superToken), ...json },
                body: JSON.stringify({ permissions: ["inventory:view"] }),
            },
        );
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { permissions: string[] } };
        expect(body.data.permissions).toContain("inventory:view");
        await prisma.position.delete({ where: { id: pos.id } });
        await prisma.division.delete({ where: { id: div.id } });
    });

    test("400 on invalid permission key", async () => {
        const div = await prisma.division.create({
            data: { name: "BadPermDiv", slug: `${PREFIX}-bpd` },
        });
        const pos = await prisma.position.create({
            data: {
                division_id: div.id,
                name: "BP",
                slug: `${PREFIX}-bp`,
                permissions: [],
            },
        });
        const res = await app.request(
            `/api/app/rbac/positions/${pos.id}/permissions`,
            {
                method: "PUT",
                headers: { ...auth(superToken), ...json },
                body: JSON.stringify({ permissions: ["invalid:key:xxx"] }),
            },
        );
        expect(res.status).toBe(400);
        await prisma.position.delete({ where: { id: pos.id } });
        await prisma.division.delete({ where: { id: div.id } });
    });
});
```

- [ ] **Step 4: Run all rbac tests**

```bash
bun test src/test/rbac/ --serial
```

Expected: all suites pass

- [ ] **Step 5: Run full test suite**

```bash
bun test --serial
```

Expected: all suites pass (auth + rbac)

- [ ] **Step 6: Final commit**

```bash
git add src/test/rbac/
git commit -m "test(rbac): add route integration tests for division, position, and permission"
```

---

## Checklist Spec Coverage

- [x] Division CRUD (create/list/get/update) → Task 8, 10, 11, 12
- [x] Division soft delete + guard (active accounts) → Task 8, 10
- [x] Division hard delete + guard (positions exist / active accounts) → Task 8, 10
- [x] Position CRUD → Task 9, 10, 11, 12
- [x] Position permissions replace (PUT) → Task 9, 10, 12
- [x] Position soft delete + guard → Task 9, 10
- [x] Position hard delete + guard → Task 9, 10
- [x] `is_system` guard pada delete → Task 8, 9 (ForbiddenError)
- [x] Assign position ke account → Task 9 (service), Task 10 (controller/route aggregator)
- [x] GET permissions (dari constants) → Task 10, 12
- [x] `requirePerm` middleware → Task 7, 12
- [x] Auth service update (login/register/refresh/me) → Task 5
- [x] Schema migration → Task 2, 4
- [x] Seed Division + Position → Task 3
