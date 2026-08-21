# Inventory: Finish Goods — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the core Inventory Finish Goods module — CRUD, status lifecycle, soft-delete/restore/clean, ForecastParam (1:1, RBAC-gated), 3 master read-only endpoints, seeder.

**Architecture:** Hono route → controller (thin HTTP) → service (business logic + Prisma) → DB. FG params routed by slug (not id). ForecastParam lives in a separate 1:1 table, conditionally stripped from response by `hasPerm`. Shared `get-or-create.ts` utility handles inline-create for Size/Category/Unit within transactions.

**Tech Stack:** Bun + Hono + Prisma v6 (PostgreSQL) + PASETO auth + `bun test`

**Spec:** `docs/superpowers/specs/2026-06-25-inventory-fg-design.md`

## Global Constraints

- Bun only — no node, no npx, no jest. Use `bunx` for CLI tools (prisma, etc.)
- `sendSuccess(c, data, status)` from `src/lib/api.response.ts` — NOT `ApiResponse.sendSuccess`
- `normalizeSlug(name)` from `src/lib/utils/normalize-slug.ts` — NOT `slugify`
- Error classes from `src/lib/errors.ts`: `BadRequestError` (400), `NotFoundError` (404), `ConflictError` (409)
- Prisma error helpers: `isPrismaUniqueError(err)`, `isPrismaNotFoundError(err)` from `src/lib/prisma-errors.ts`
- `isPrismaUniqueError` → P2002 → throw `BadRequestError` (not 409!)
- `logActivity(c, ACTION, description)` from `src/lib/activity-logger.ts` after every mutation
- `requirePerm("permission:key")` from `src/middleware/permission.ts`
- `validate("json"|"query"|"param", Schema)` + `getValidated<T>(c, target)` from `src/lib/validator.ts`
- Route files: `new Hono<{ Variables: { user: RequestUser } }>()` generic required
- `export default route` (R006)
- slug is write-once — auto-generated from `code` via `normalizeSlug(code)`, never updated
- `updated_by = user.email ?? "system@system.local"` in all mutations
- `hasPerm` reads `user.perms` (NOT `user.permissions`)
- Route ordering: `/status/:slug`, `/restore/:slug`, `/clean` MUST be registered BEFORE `/:slug`
- No bulk ops, no forceDelete in this scope
- All tests: `bun test`, import from `bun:test`

---

## File Map

### New Files

| File                                                                   | Responsibility                                           |
| ---------------------------------------------------------------------- | -------------------------------------------------------- |
| `src/lib/get-or-create.ts`                                             | Shared upsert helpers for Size/Category/Unit (tx-scoped) |
| `src/modules/application/inventory/fg/fg.schema.ts`                    | Zod schemas + DTOs                                       |
| `src/modules/application/inventory/fg/fg.service.ts`                   | All business logic + Prisma queries                      |
| `src/modules/application/inventory/fg/fg.controller.ts`                | HTTP handlers, RBAC gating                               |
| `src/modules/application/inventory/fg/fg.route.ts`                     | Hono route definitions                                   |
| `src/modules/application/inventory/inventory.route.ts`                 | Inventory module aggregator                              |
| `src/modules/application/master/size/size.schema.ts`                   | Size master schema                                       |
| `src/modules/application/master/size/size.service.ts`                  | Size list query                                          |
| `src/modules/application/master/size/size.controller.ts`               | Size handler                                             |
| `src/modules/application/master/size/size.route.ts`                    | Size route                                               |
| `src/modules/application/master/fg-category/fg-category.schema.ts`     | Category master schema                                   |
| `src/modules/application/master/fg-category/fg-category.service.ts`    | Category list query                                      |
| `src/modules/application/master/fg-category/fg-category.controller.ts` | Category handler                                         |
| `src/modules/application/master/fg-category/fg-category.route.ts`      | Category route                                           |
| `src/modules/application/master/unit/unit.schema.ts`                   | Unit master schema                                       |
| `src/modules/application/master/unit/unit.service.ts`                  | Unit list query                                          |
| `src/modules/application/master/unit/unit.controller.ts`               | Unit handler                                             |
| `src/modules/application/master/unit/unit.route.ts`                    | Unit route                                               |
| `src/test/inventory/fg/fg.service.test.ts`                             | Service unit tests (real DB)                             |
| `src/test/inventory/fg/fg.routes.test.ts`                              | Route integration tests (app.request)                    |

### Modified Files

| File                                             | Change                                                                  |
| ------------------------------------------------ | ----------------------------------------------------------------------- |
| `src/lib/paseto.ts`                              | Add `email: string` to `AccessClaims`; update `encryptAccess` signature |
| `src/middleware/auth.ts`                         | Set `email: claims.email` in context                                    |
| `src/types/index.ts`                             | `email?: string` → `email: string` in `RequestUser`                     |
| `src/lib/validator.ts`                           | Add `hasPerm(c, perm)` export                                           |
| `src/lib/permissions.ts`                         | Add `INVENTORY` permission group                                        |
| `prisma/schema.prisma`                           | Add enums `GENDER`/`FGStatus` + 5 models                                |
| `src/modules/application/app.routes.ts`          | Mount `/inventory` route                                                |
| `src/modules/application/master/master.route.ts` | Mount `/size`, `/fg-category`, `/unit`                                  |
| `prisma/seed.ts`                                 | Add FG seed data (8 products)                                           |
| `src/test/*/route.test.ts` (8 files)             | Update `encryptAccess` calls to include `email`                         |

---

## Task 0: Pre-req — Email in AccessClaims

**Files:**

- Modify: `src/lib/paseto.ts`
- Modify: `src/middleware/auth.ts`
- Modify: `src/types/index.ts`
- Modify: `src/test/rbac/position.route.test.ts`
- Modify: `src/test/rbac/division.route.test.ts`
- Modify: `src/test/rbac/permission.route.test.ts`
- Modify: `src/test/activity-log/route.test.ts`
- Modify: `src/test/master/user/route.test.ts`
- Modify: `src/test/me/me.route.test.ts`
- Modify: `src/test/me/address/address.route.test.ts`
- Modify: `src/test/master/exchange-rate/route.test.ts`

**Interfaces:**

- Produces: `AccessClaims.email: string`, `RequestUser.email: string`, `encryptAccess` requires email

- [ ] **Step 1: Add email to AccessClaims and update encryptAccess signature**

In `src/lib/paseto.ts`, update:

```ts
export type AccessClaims = {
    sub: string;
    role: string;
    perms: string[];
    is_system: boolean;
    email: string;
    type: "access";
};

export async function encryptAccess(
    claims: Omit<AccessClaims, "type">,
): Promise<string> {
    return V3.encrypt(
        { ...claims, type: "access", exp: makeExp(env.ACCESS_TOKEN_TTL_SEC) },
        getKey(),
    );
}
```

- [ ] **Step 2: Set email in auth middleware**

In `src/middleware/auth.ts`, update the `c.set('user', ...)` call:

```ts
c.set("user", {
    id: claims.sub,
    role: claims.role,
    perms: claims.perms,
    is_system: claims.is_system,
    email: claims.email,
});
```

- [ ] **Step 3: Make email required in RequestUser**

In `src/types/index.ts`:

```ts
export type RequestUser = {
    id: string;
    role: string;
    perms: string[];
    email: string; // was email?: string
    is_system: boolean;
};
```

- [ ] **Step 4: Update encryptAccess in auth.service.ts**

In `src/modules/auth/auth.service.ts`, find all `encryptAccess({ sub, role, perms, is_system })` calls and add `email`:

```ts
// Find the login/refresh calls and add email: account.email
await encryptAccess({
    sub: account.id,
    role,
    perms,
    is_system,
    email: account.email,
});
```

- [ ] **Step 5: Update encryptAccess in all route test files**

In all 8 route test files that call `encryptAccess`, add `email` field. The existing call site pattern:

```ts
// BEFORE (in all 8 test files):
superToken = await encryptAccess({
    sub: TEST_SUPERADMIN_ID,
    role: "superadmin",
    perms: ALL_PERMS,
    is_system: true,
});
noPermToken = await encryptAccess({
    sub: TEST_STAFF_ID,
    role: "staff",
    perms: [],
    is_system: false,
});

// AFTER:
superToken = await encryptAccess({
    sub: TEST_SUPERADMIN_ID,
    role: "superadmin",
    perms: ALL_PERMS,
    is_system: true,
    email: "superadmin@test.local",
});
noPermToken = await encryptAccess({
    sub: TEST_STAFF_ID,
    role: "staff",
    perms: [],
    is_system: false,
    email: "staff@test.local",
});
```

Files to update:

- `src/test/rbac/position.route.test.ts`
- `src/test/rbac/division.route.test.ts`
- `src/test/rbac/permission.route.test.ts`
- `src/test/activity-log/route.test.ts`
- `src/test/master/user/route.test.ts`
- `src/test/me/me.route.test.ts`
- `src/test/me/address/address.route.test.ts`
- `src/test/master/exchange-rate/route.test.ts`

- [ ] **Step 6: Run existing tests to verify no regressions**

```bash
bun test
```

Expected: all existing tests pass. TypeScript should also be clean:

```bash
bunx tsc --noEmit
```

- [ ] **Step 7: Commit**

```bash
rtk git add src/lib/paseto.ts src/middleware/auth.ts src/types/index.ts src/modules/auth/auth.service.ts src/test/
rtk git commit -m "feat(auth): add email to AccessClaims and RequestUser — pre-req for updated_by"
```

---

## Task 1: Permissions + hasPerm Utility

**Files:**

- Modify: `src/lib/permissions.ts`
- Modify: `src/lib/validator.ts`

**Interfaces:**

- Produces: `PERMISSIONS.INVENTORY.*`, `hasPerm(c, perm): boolean`

- [ ] **Step 1: Add INVENTORY permission group to permissions.ts**

In `src/lib/permissions.ts`, add inside the `_PERMISSIONS` object (after `ACTIVITY_LOG`):

```ts
INVENTORY: {
    FG_READ:           { key: 'inventory:fg:read',            description: 'Lihat data Finish Good' },
    FG_WRITE:          { key: 'inventory:fg:write',           description: 'Tambah/edit Finish Good' },
    FG_DELETE:         { key: 'inventory:fg:delete',          description: 'Hapus/restore Finish Good' },
    FG_FORECAST_READ:  { key: 'inventory:fg-forecast:read',   description: 'Lihat parameter forecast FG' },
    FG_FORECAST_WRITE: { key: 'inventory:fg-forecast:write',  description: 'Edit parameter forecast FG' },
},
```

- [ ] **Step 2: Add hasPerm to validator.ts**

In `src/lib/validator.ts`, add at the end:

```ts
import type { Context } from "hono";
import type { RequestUser } from "../types/index.js";

export const hasPerm = (c: Context, perm: string): boolean =>
    (c.get("user") as RequestUser)?.perms?.includes(perm) ?? false;
```

Note: The `import type { Context }` and `import type { RequestUser }` may already exist — add only if missing.

- [ ] **Step 3: Verify TypeScript**

```bash
bunx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 4: Commit**

```bash
rtk git add src/lib/permissions.ts src/lib/validator.ts
rtk git commit -m "feat(inventory): add FG permission keys + hasPerm utility"
```

---

## Task 2: Prisma Schema + Migration

**Files:**

- Modify: `prisma/schema.prisma`

**Interfaces:**

- Produces: Prisma models `FinishGood`, `FinishGoodSize`, `FinishGoodCategory`, `Unit`, `FinishGoodForecastParam`; enums `GENDER`, `FGStatus`

- [ ] **Step 1: Add enums and models to schema.prisma**

Add the following to `prisma/schema.prisma` (after existing models):

```prisma
enum GENDER {
  WOMEN
  MEN
  UNISEX
}

enum FGStatus {
  PENDING
  ACTIVE
  FAVOURITE
}

model Unit {
  id          String       @id @default(uuid())
  slug        String       @unique @db.VarChar(100)
  name        String       @db.VarChar(100)
  finishGoods FinishGood[]

  @@map("units")
}

model FinishGoodSize {
  id          String       @id @default(uuid())
  size        Int          @unique
  finishGoods FinishGood[]

  @@map("finish_good_sizes")
}

model FinishGoodCategory {
  id          String       @id @default(uuid())
  slug        String       @unique @db.VarChar(100)
  name        String       @db.VarChar(100)
  finishGoods FinishGood[]

  @@map("finish_good_categories")
}

model FinishGood {
  id          String    @id @default(uuid())
  code        String    @unique @db.VarChar(100)
  slug        String    @unique @db.VarChar(150)
  name        String    @db.VarChar(100)
  gender      GENDER    @default(UNISEX)
  status      FGStatus  @default(ACTIVE)
  category_id String?
  size_id     String?
  unit_id     String?
  description String?
  updated_by  String?
  created_at  DateTime  @default(now())
  updated_at  DateTime  @updatedAt
  deleted_at  DateTime?

  category       FinishGoodCategory?      @relation(fields: [category_id], references: [id])
  size           FinishGoodSize?          @relation(fields: [size_id], references: [id])
  unit           Unit?                    @relation(fields: [unit_id], references: [id])
  forecast_param FinishGoodForecastParam?

  @@index([category_id])
  @@index([size_id])
  @@index([unit_id])
  @@index([status])
  @@index([updated_at])
  @@index([gender, status])
  @@index([deleted_at])
  @@map("finish_goods")
}

model FinishGoodForecastParam {
  fg_id                   String   @id
  z_value                 Decimal  @default(1.65) @db.Decimal(5, 2)
  lead_time               Int      @default(14)
  distribution_percentage Decimal  @default(0) @db.Decimal(5, 2)
  safety_percentage       Decimal  @default(0) @db.Decimal(5, 2)
  created_at              DateTime @default(now())
  updated_at              DateTime @updatedAt

  fg FinishGood @relation(fields: [fg_id], references: [id], onDelete: Cascade)

  @@map("finish_good_forecast_params")
}
```

- [ ] **Step 2: Create and run migration**

```bash
bunx prisma migrate dev --name inventory_fg_init
```

Expected output: migration created and applied, Prisma client regenerated.

- [ ] **Step 3: Verify Prisma client generated correctly**

```bash
bunx prisma generate
bunx tsc --noEmit
```

Expected: no TypeScript errors. `@prisma/client` now exports `FinishGood`, `FinishGoodSize`, `FinishGoodCategory`, `Unit`, `FinishGoodForecastParam`, `GENDER`, `FGStatus`.

- [ ] **Step 4: Commit**

```bash
rtk git add prisma/schema.prisma prisma/migrations/
rtk git commit -m "feat(inventory): add FG schema models and inventory_fg_init migration"
```

---

## Task 3: get-or-create.ts Shared Utility

**Files:**

- Create: `src/lib/get-or-create.ts`

**Interfaces:**

- Consumes: `Prisma.TransactionClient` from `@prisma/client`, `normalizeSlug` from `src/lib/utils/normalize-slug.ts`
- Produces:
    - `getOrCreateSize(tx, size: number): Promise<{ id: string }>`
    - `getOrCreateCategory(tx, name: string): Promise<{ id: string }>`
    - `getOrCreateUnit(tx, name: string): Promise<{ id: string }>`

- [ ] **Step 1: Create get-or-create.ts**

```ts
import type { Prisma } from "@prisma/client";
import { normalizeSlug } from "./utils/normalize-slug.js";

export const getOrCreateSize = async (
    tx: Prisma.TransactionClient,
    size: number,
): Promise<{ id: string }> =>
    tx.finishGoodSize.upsert({ where: { size }, create: { size }, update: {} });

export const getOrCreateCategory = async (
    tx: Prisma.TransactionClient,
    name: string,
): Promise<{ id: string }> => {
    const slug = normalizeSlug(name);
    return tx.finishGoodCategory.upsert({
        where: { slug },
        create: { slug, name },
        update: {},
    });
};

export const getOrCreateUnit = async (
    tx: Prisma.TransactionClient,
    name: string,
): Promise<{ id: string }> => {
    const slug = normalizeSlug(name);
    return tx.unit.upsert({
        where: { slug },
        create: { slug, name },
        update: {},
    });
};
```

- [ ] **Step 2: TypeScript check**

```bash
bunx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
rtk git add src/lib/get-or-create.ts
rtk git commit -m "feat(inventory): add getOrCreate shared utility for Size/Category/Unit"
```

---

## Task 4: fg.schema.ts

**Files:**

- Create: `src/modules/application/inventory/fg/fg.schema.ts`

**Interfaces:**

- Produces: `RequestFGSchema/DTO`, `ResponseFGSchema/DTO`, `QueryFGSchema/DTO`, `ParamFGSchema/DTO`

- [ ] **Step 1: Create fg.schema.ts**

```ts
import { z } from "zod";
import { FGStatus, GENDER } from "@prisma/client";

export const RequestFGSchema = z.object({
    code: z.string().min(1).max(100),
    name: z.string().min(1).max(100),
    size: z.number().int().min(1),
    gender: z.nativeEnum(GENDER).default("UNISEX"),
    status: z.nativeEnum(FGStatus).default("ACTIVE"),
    category: z.string().min(1),
    unit: z.string().min(1).default("PCS"),
    description: z.string().optional(),
    z_value: z.number().positive().default(1.65),
    lead_time: z.number().int().min(0).default(14),
    distribution_percentage: z.number().min(0).max(100).default(0),
    safety_percentage: z.number().min(0).max(100).default(0),
});
export type RequestFGDTO = z.input<typeof RequestFGSchema>;

export const ResponseFGSchema = z.object({
    code: z.string(),
    slug: z.string(),
    name: z.string(),
    gender: z.nativeEnum(GENDER),
    status: z.nativeEnum(FGStatus),
    size: z.number().nullable(),
    category: z.string().nullable(),
    unit: z.string().nullable(),
    description: z.string().nullable(),
    updated_by: z.string().nullable(),
    created_at: z.string().datetime(),
    updated_at: z.string().datetime(),
    deleted_at: z.string().datetime().nullable(),
    forecast_param: z
        .object({
            z_value: z.number(),
            lead_time: z.number(),
            distribution_percentage: z.number(),
            safety_percentage: z.number(),
        })
        .nullable(),
});
export type ResponseFGDTO = z.infer<typeof ResponseFGSchema>;

export const QueryFGSchema = z.object({
    category_id: z.string().optional(),
    size_id: z.string().optional(),
    unit_id: z.string().optional(),
    gender: z.nativeEnum(GENDER).optional(),
    status: z.nativeEnum(FGStatus).optional(),
    trash: z.boolean().optional(),
    page: z.number().int().min(1).default(1),
    take: z.number().int().min(1).max(100).default(20),
    search: z.string().optional(),
    sortBy: z
        .enum(["name", "code", "created_at", "updated_at"])
        .default("updated_at"),
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
export type QueryFGDTO = z.input<typeof QueryFGSchema>;

export const ParamFGSchema = z.object({
    slug: z.string().min(1),
});
export type ParamFGDTO = z.input<typeof ParamFGSchema>;
```

- [ ] **Step 2: TypeScript check**

```bash
bunx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
rtk git add src/modules/application/inventory/fg/fg.schema.ts
rtk git commit -m "feat(inventory-fg): add FG Zod schemas and DTOs"
```

---

## Task 5: fg.service.ts

**Files:**

- Create: `src/modules/application/inventory/fg/fg.service.ts`

**Interfaces:**

- Consumes: `prisma` from `src/config/prisma.js`, `getOrCreate*` from `src/lib/get-or-create.ts`, `normalizeSlug` from `src/lib/utils/normalize-slug.ts`, `isPrismaUniqueError`/`isPrismaNotFoundError` from `src/lib/prisma-errors.ts`, `BadRequestError`/`NotFoundError` from `src/lib/errors.ts`
- Produces:
    - `list(query): Promise<{ items: ResponseFGDTO[]; total: number; page: number; take: number; query: QueryFGDTO }>`
    - `detail(slug): Promise<ResponseFGDTO>`
    - `create(data, actorEmail): Promise<ResponseFGDTO>`
    - `update(slug, data, actorEmail): Promise<ResponseFGDTO>`
    - `changeStatus(slug, status, actorEmail): Promise<ResponseFGDTO>`
    - `softDelete(slug, actorEmail): Promise<void>`
    - `restore(slug, actorEmail): Promise<ResponseFGDTO>`
    - `clean(): Promise<{ count: number }>`

- [ ] **Step 1: Create fg.service.ts**

```ts
import type {
    FinishGood,
    FinishGoodSize,
    FinishGoodCategory,
    Unit,
    FinishGoodForecastParam,
    FGStatus,
    Prisma,
} from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
import {
    getOrCreateSize,
    getOrCreateCategory,
    getOrCreateUnit,
} from "../../../../lib/get-or-create.js";
import {
    isPrismaUniqueError,
    isPrismaNotFoundError,
} from "../../../../lib/prisma-errors.js";
import { BadRequestError, NotFoundError } from "../../../../lib/errors.js";
import type { RequestFGDTO, ResponseFGDTO, QueryFGDTO } from "./fg.schema.js";

type FGWithRelations = FinishGood & {
    size: FinishGoodSize | null;
    category: FinishGoodCategory | null;
    unit: Unit | null;
    forecast_param: FinishGoodForecastParam | null;
};

const FG_INCLUDE = {
    size: true,
    category: true,
    unit: true,
    forecast_param: true,
} as const;

const mapFGResponse = (fg: FGWithRelations): ResponseFGDTO => ({
    code: fg.code,
    slug: fg.slug,
    name: fg.name,
    gender: fg.gender,
    status: fg.status,
    size: fg.size?.size ?? null,
    category: fg.category?.name ?? null,
    unit: fg.unit?.name ?? null,
    description: fg.description ?? null,
    updated_by: fg.updated_by ?? null,
    created_at: fg.created_at.toISOString(),
    updated_at: fg.updated_at.toISOString(),
    deleted_at: fg.deleted_at?.toISOString() ?? null,
    forecast_param: fg.forecast_param
        ? {
              z_value: fg.forecast_param.z_value.toNumber(),
              lead_time: fg.forecast_param.lead_time,
              distribution_percentage:
                  fg.forecast_param.distribution_percentage.toNumber(),
              safety_percentage: fg.forecast_param.safety_percentage.toNumber(),
          }
        : null,
});

export const list = async (
    query: QueryFGDTO,
): Promise<{
    items: ResponseFGDTO[];
    total: number;
    page: number;
    take: number;
}> => {
    const page = query.page ?? 1;
    const take = query.take ?? 20;

    const where: Prisma.FinishGoodWhereInput = {
        deleted_at: query.trash ? { not: null } : null,
        ...(query.status && { status: query.status }),
        ...(query.gender && { gender: query.gender }),
        ...(query.category_id && { category_id: query.category_id }),
        ...(query.size_id && { size_id: query.size_id }),
        ...(query.unit_id && { unit_id: query.unit_id }),
        ...(query.search && {
            name: { contains: query.search, mode: "insensitive" as const },
        }),
    };

    const [items, total] = await Promise.all([
        prisma.finishGood.findMany({
            where,
            include: FG_INCLUDE,
            orderBy: {
                [query.sortBy ?? "updated_at"]: query.sortOrder ?? "desc",
            },
            skip: (page - 1) * take,
            take,
        }),
        prisma.finishGood.count({ where }),
    ]);

    return { items: items.map(mapFGResponse), total, page, take, query };
};

export const detail = async (slug: string): Promise<ResponseFGDTO> => {
    const fg = await prisma.finishGood.findFirst({
        where: { slug, deleted_at: null },
        include: FG_INCLUDE,
    });
    if (!fg) throw new NotFoundError("Finish Good tidak ditemukan");
    return mapFGResponse(fg);
};

export const create = async (
    data: RequestFGDTO,
    actorEmail: string,
): Promise<ResponseFGDTO> => {
    return prisma.$transaction(async (tx) => {
        const sizeRec = await getOrCreateSize(tx, data.size);
        const categoryRec = await getOrCreateCategory(tx, data.category);
        const unitRec = await getOrCreateUnit(tx, data.unit ?? "PCS");

        let fg: FinishGood;
        try {
            fg = await tx.finishGood.create({
                data: {
                    code: data.code,
                    slug: normalizeSlug(data.code),
                    name: data.name,
                    gender: data.gender ?? "UNISEX",
                    status: data.status ?? "ACTIVE",
                    size_id: sizeRec.id,
                    category_id: categoryRec.id,
                    unit_id: unitRec.id,
                    description: data.description,
                    updated_by: actorEmail,
                },
            });
        } catch (err) {
            if (isPrismaUniqueError(err))
                throw new BadRequestError("Kode FG sudah digunakan");
            throw err;
        }

        await tx.finishGoodForecastParam.create({
            data: {
                fg_id: fg.id,
                z_value: data.z_value ?? 1.65,
                lead_time: data.lead_time ?? 14,
                distribution_percentage: data.distribution_percentage ?? 0,
                safety_percentage: data.safety_percentage ?? 0,
            },
        });

        const full = await tx.finishGood.findUniqueOrThrow({
            where: { id: fg.id },
            include: FG_INCLUDE,
        });

        return mapFGResponse(full);
    });
};

export const update = async (
    slug: string,
    data: Partial<RequestFGDTO>,
    actorEmail: string,
): Promise<ResponseFGDTO> => {
    const {
        size,
        category,
        unit,
        code: _ignored,
        z_value,
        lead_time,
        distribution_percentage,
        safety_percentage,
        ...fgFields
    } = data;

    return prisma.$transaction(async (tx) => {
        const sizeId =
            size !== undefined
                ? (await getOrCreateSize(tx, size)).id
                : undefined;
        const categoryId =
            category !== undefined
                ? (await getOrCreateCategory(tx, category)).id
                : undefined;
        const unitId =
            unit !== undefined
                ? (await getOrCreateUnit(tx, unit)).id
                : undefined;

        let fg: FinishGood;
        try {
            fg = await tx.finishGood.update({
                where: { slug },
                data: {
                    ...fgFields,
                    ...(sizeId !== undefined && { size_id: sizeId }),
                    ...(categoryId !== undefined && {
                        category_id: categoryId,
                    }),
                    ...(unitId !== undefined && { unit_id: unitId }),
                    updated_by: actorEmail,
                },
            });
        } catch (err) {
            if (isPrismaNotFoundError(err))
                throw new NotFoundError("Finish Good tidak ditemukan");
            throw err;
        }

        const hasForecastUpdate = [
            z_value,
            lead_time,
            distribution_percentage,
            safety_percentage,
        ].some((v) => v !== undefined);

        if (hasForecastUpdate) {
            await tx.finishGoodForecastParam.upsert({
                where: { fg_id: fg.id },
                update: {
                    z_value,
                    lead_time,
                    distribution_percentage,
                    safety_percentage,
                },
                create: {
                    fg_id: fg.id,
                    z_value: z_value ?? 1.65,
                    lead_time: lead_time ?? 14,
                    distribution_percentage: distribution_percentage ?? 0,
                    safety_percentage: safety_percentage ?? 0,
                },
            });
        }

        const full = await tx.finishGood.findUniqueOrThrow({
            where: { id: fg.id },
            include: FG_INCLUDE,
        });

        return mapFGResponse(full);
    });
};

export const changeStatus = async (
    slug: string,
    status: FGStatus,
    actorEmail: string,
): Promise<ResponseFGDTO> => {
    try {
        const fg = await prisma.finishGood.update({
            where: { slug },
            data: { status, updated_by: actorEmail },
            include: FG_INCLUDE,
        });
        return mapFGResponse(fg);
    } catch (err) {
        if (isPrismaNotFoundError(err))
            throw new NotFoundError("Finish Good tidak ditemukan");
        throw err;
    }
};

export const softDelete = async (
    slug: string,
    actorEmail: string,
): Promise<void> => {
    try {
        await prisma.finishGood.update({
            where: { slug, deleted_at: null },
            data: { deleted_at: new Date(), updated_by: actorEmail },
        });
    } catch (err) {
        if (isPrismaNotFoundError(err))
            throw new NotFoundError(
                "Finish Good tidak ditemukan atau sudah dihapus",
            );
        throw err;
    }
};

export const restore = async (
    slug: string,
    actorEmail: string,
): Promise<ResponseFGDTO> => {
    try {
        const fg = await prisma.finishGood.update({
            where: { slug, deleted_at: { not: null } },
            data: { deleted_at: null, updated_by: actorEmail },
            include: FG_INCLUDE,
        });
        return mapFGResponse(fg);
    } catch (err) {
        if (isPrismaNotFoundError(err))
            throw new NotFoundError(
                "Finish Good tidak ditemukan atau tidak ada di trash",
            );
        throw err;
    }
};

export const clean = async (): Promise<{ count: number }> => {
    const { count } = await prisma.finishGood.deleteMany({
        where: { deleted_at: { not: null } },
    });
    return { count };
};
```

- [ ] **Step 2: TypeScript check**

```bash
bunx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
rtk git add src/modules/application/inventory/fg/fg.service.ts
rtk git commit -m "feat(inventory-fg): add FG service layer with full CRUD and lifecycle"
```

---

## Task 6: Controller + Route + Wire Up

**Files:**

- Create: `src/modules/application/inventory/fg/fg.controller.ts`
- Create: `src/modules/application/inventory/fg/fg.route.ts`
- Create: `src/modules/application/inventory/inventory.route.ts`
- Modify: `src/modules/application/app.routes.ts`

**Interfaces:**

- Consumes: `fgService.*`, `hasPerm`, `validate`/`getValidated`, `sendSuccess`, `logActivity`, `requirePerm`
- Produces: HTTP routes at `/api/app/inventory/fg/**`

- [ ] **Step 1: Create fg.controller.ts**

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { getValidated, hasPerm } from "../../../../lib/validator.js";
import * as fgService from "./fg.service.js";
import type {
    RequestFGDTO,
    QueryFGDTO,
    ParamFGDTO,
    StatusQueryFGDTO,
    ResponseFGDTO,
} from "./fg.schema.js";
import type { RequestUser } from "../../../../types/index.js";

const stripForecast = (item: ResponseFGDTO, can: boolean): ResponseFGDTO => ({
    ...item,
    forecast_param: can ? item.forecast_param : null,
});

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryFGDTO>(c, "query");
    const can = hasPerm(c, "inventory:fg-forecast:read");
    const { items, total, page, take } = await fgService.list(query);
    return sendSuccess(
        c,
        {
            items: items.map((item) => stripForecast(item, can)),
            total,
            page,
            take,
        },
        200,
    );
};

export const detailHandler = async (c: Context) => {
    const { slug } = getValidated<ParamFGDTO>(c, "param");
    const can = hasPerm(c, "inventory:fg-forecast:read");
    const data = await fgService.detail(slug);
    return sendSuccess(c, stripForecast(data, can), 200);
};

export const createHandler = async (c: Context) => {
    const body = getValidated<RequestFGDTO>(c, "json");
    const actorEmail =
        (c.get("user") as RequestUser).email ?? "system@system.local";
    const can = hasPerm(c, "inventory:fg-forecast:read");
    const data = await fgService.create(body, actorEmail);
    await logActivity(c, "CREATE", `Created FG ${data.code}`);
    return sendSuccess(c, stripForecast(data, can), 201);
};

export const updateHandler = async (c: Context) => {
    const { slug } = getValidated<ParamFGDTO>(c, "param");
    const body = getValidated<Partial<RequestFGDTO>>(c, "json");
    const actorEmail =
        (c.get("user") as RequestUser).email ?? "system@system.local";
    const can = hasPerm(c, "inventory:fg-forecast:read");
    const data = await fgService.update(slug, body, actorEmail);
    await logActivity(c, "UPDATE", `Updated FG ${slug}`);
    return sendSuccess(c, stripForecast(data, can), 200);
};

export const changeStatusHandler = async (c: Context) => {
    const { slug } = getValidated<ParamFGDTO>(c, "param");
    const { status } = getValidated<StatusQueryFGDTO>(c, "query");
    const actorEmail =
        (c.get("user") as RequestUser).email ?? "system@system.local";
    const data = await fgService.changeStatus(slug, status, actorEmail);
    await logActivity(c, "UPDATE", `Changed FG ${slug} status to ${status}`);
    return sendSuccess(c, data, 200);
};

export const softDeleteHandler = async (c: Context) => {
    const { slug } = getValidated<ParamFGDTO>(c, "param");
    const actorEmail =
        (c.get("user") as RequestUser).email ?? "system@system.local";
    await fgService.softDelete(slug, actorEmail);
    await logActivity(c, "DELETE", `Soft deleted FG ${slug}`);
    return sendSuccess(c, { slug }, 200);
};

export const restoreHandler = async (c: Context) => {
    const { slug } = getValidated<ParamFGDTO>(c, "param");
    const actorEmail =
        (c.get("user") as RequestUser).email ?? "system@system.local";
    const data = await fgService.restore(slug, actorEmail);
    await logActivity(c, "UPDATE", `Restored FG ${slug}`);
    return sendSuccess(c, data, 200);
};

export const cleanHandler = async (c: Context) => {
    const { count } = await fgService.clean();
    await logActivity(c, "CLEAN", `Cleaned ${count} deleted FG records`);
    return sendSuccess(c, { count }, 200);
};
```

- [ ] **Step 2: Create fg.route.ts**

CRITICAL: specific paths `/status/:slug`, `/restore/:slug`, `/clean` MUST be registered before `/:slug`.

```ts
import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import { RequestFGSchema, QueryFGSchema, ParamFGSchema } from "./fg.schema.js";
import {
    listHandler,
    detailHandler,
    createHandler,
    updateHandler,
    changeStatusHandler,
    softDeleteHandler,
    restoreHandler,
    cleanHandler,
} from "./fg.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const fgRoute = new Hono<{ Variables: { user: RequestUser } }>();

fgRoute.get(
    "/",
    requirePerm("inventory:fg:read"),
    validate("query", QueryFGSchema),
    listHandler,
);

fgRoute.post(
    "/",
    requirePerm("inventory:fg:write"),
    validate("json", RequestFGSchema),
    createHandler,
);

// MUST be before /:slug
fgRoute.patch(
    "/status/:slug",
    requirePerm("inventory:fg:write"),
    validate("param", ParamFGSchema),
    validate("query", QueryFGSchema.pick({ status: true })),
    changeStatusHandler,
);

fgRoute.patch(
    "/restore/:slug",
    requirePerm("inventory:fg:write"),
    validate("param", ParamFGSchema),
    restoreHandler,
);

fgRoute.delete("/clean", requirePerm("inventory:fg:delete"), cleanHandler);

// Dynamic routes AFTER specific ones
fgRoute.get(
    "/:slug",
    requirePerm("inventory:fg:read"),
    validate("param", ParamFGSchema),
    detailHandler,
);

fgRoute.patch(
    "/:slug",
    requirePerm("inventory:fg:write"),
    validate("param", ParamFGSchema),
    validate("json", RequestFGSchema.partial()),
    updateHandler,
);

fgRoute.delete(
    "/:slug",
    requirePerm("inventory:fg:delete"),
    validate("param", ParamFGSchema),
    softDeleteHandler,
);

export default fgRoute;
```

- [ ] **Step 3: Create inventory.route.ts aggregator**

```ts
import { Hono } from "hono";
import fgRoute from "./fg/fg.route.js";

const inventoryRoute = new Hono();

inventoryRoute.route("/fg", fgRoute);

export default inventoryRoute;
```

- [ ] **Step 4: Wire inventory into app.routes.ts**

In `src/modules/application/app.routes.ts`, add:

```ts
import inventoryRoute from "./inventory/inventory.route.js";

// Inside appRoutes definitions:
appRoutes.route("/inventory", inventoryRoute);
```

Full file after change:

```ts
import { Hono } from "hono";
import rbacRoute from "./rbac/rbac.route.js";
import masterRoute from "./master/master.route.js";
import meRoute from "./me/me.route.js";
import userRoute from "./user/user.route.js";
import activityLogRoute from "./activity-log/activity-log.route.js";
import inventoryRoute from "./inventory/inventory.route.js";
import { authenticate } from "../../middleware/auth.js";
import { requireActive } from "../../middleware/active.js";

const appRoutes = new Hono().use(authenticate).use(requireActive);

appRoutes.route("/rbac", rbacRoute);
appRoutes.route("/master", masterRoute);
appRoutes.route("/me", meRoute);
appRoutes.route("/users", userRoute);
appRoutes.route("/activity-logs", activityLogRoute);
appRoutes.route("/inventory", inventoryRoute);

export default appRoutes;
```

- [ ] **Step 5: TypeScript check**

```bash
bunx tsc --noEmit
```

- [ ] **Step 6: Commit**

```bash
rtk git add src/modules/application/inventory/ src/modules/application/app.routes.ts
rtk git commit -m "feat(inventory-fg): add FG controller, routes, and inventory router"
```

---

## Task 7: Master Endpoints (Size, Category, Unit)

**Files:**

- Create: `src/modules/application/master/size/size.schema.ts`
- Create: `src/modules/application/master/size/size.service.ts`
- Create: `src/modules/application/master/size/size.controller.ts`
- Create: `src/modules/application/master/size/size.route.ts`
- Create: `src/modules/application/master/fg-category/fg-category.schema.ts`
- Create: `src/modules/application/master/fg-category/fg-category.service.ts`
- Create: `src/modules/application/master/fg-category/fg-category.controller.ts`
- Create: `src/modules/application/master/fg-category/fg-category.route.ts`
- Create: `src/modules/application/master/unit/unit.schema.ts`
- Create: `src/modules/application/master/unit/unit.service.ts`
- Create: `src/modules/application/master/unit/unit.controller.ts`
- Create: `src/modules/application/master/unit/unit.route.ts`
- Modify: `src/modules/application/master/master.route.ts`

**Interfaces:**

- Produces: `GET /api/app/master/size` → `PaginatedResponse<{ size: number }>`, `GET /api/app/master/fg-category` → `PaginatedResponse<{ name: string }>`, `GET /api/app/master/unit` → `PaginatedResponse<{ name: string }>`
- No `requirePerm` — Bearer only (already enforced at app level)
- FE: use these endpoints to populate `EnhancedCreatableCombobox` for size/category/unit fields in FG forms

- [ ] **Step 1: Create size sub-module**

`src/modules/application/master/size/size.schema.ts`:

```ts
import { z } from "zod";

export const QuerySizeSchema = z.object({ search: z.string().optional() });
export type QuerySizeDTO = z.input<typeof QuerySizeSchema>;

export const ResponseSizeSchema = z.object({ size: z.number() });
export type ResponseSizeDTO = z.infer<typeof ResponseSizeSchema>;
```

`src/modules/application/master/size/size.service.ts`:

```ts
import prisma from "../../../../config/prisma.js";
import type { ResponseSizeDTO } from "./size.schema.js";

export const listSizes = async (): Promise<ResponseSizeDTO[]> =>
    prisma.finishGoodSize.findMany({
        orderBy: { size: "asc" },
        select: { size: true },
    });
```

`src/modules/application/master/size/size.controller.ts`:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { listSizes } from "./size.service.js";

export const listSizesHandler = async (c: Context) => {
    const data = await listSizes();
    return sendSuccess(c, data, 200);
};
```

`src/modules/application/master/size/size.route.ts`:

```ts
import { Hono } from "hono";
import { listSizesHandler } from "./size.controller.js";

const sizeRoute = new Hono();
sizeRoute.get("/", listSizesHandler);

export default sizeRoute;
```

- [ ] **Step 2: Create fg-category sub-module**

`src/modules/application/master/fg-category/fg-category.schema.ts`:

```ts
import { z } from "zod";

export const QueryCategorySchema = z.object({ search: z.string().optional() });
export type QueryCategoryDTO = z.input<typeof QueryCategorySchema>;

export const ResponseCategorySchema = z.object({ name: z.string() });
export type ResponseCategoryDTO = z.infer<typeof ResponseCategorySchema>;
```

`src/modules/application/master/fg-category/fg-category.service.ts`:

```ts
import prisma from "../../../../config/prisma.js";
import type {
    QueryCategoryDTO,
    ResponseCategoryDTO,
} from "./fg-category.schema.js";

export const listCategories = async (
    query: QueryCategoryDTO,
): Promise<ResponseCategoryDTO[]> =>
    prisma.finishGoodCategory.findMany({
        where: query.search
            ? { name: { contains: query.search, mode: "insensitive" } }
            : undefined,
        orderBy: { name: "asc" },
        select: { name: true },
    });
```

`src/modules/application/master/fg-category/fg-category.controller.ts`:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { listCategories } from "./fg-category.service.js";
import type { QueryCategoryDTO } from "./fg-category.schema.js";

export const listCategoriesHandler = async (c: Context) => {
    const query = getValidated<QueryCategoryDTO>(c, "query");
    const data = await listCategories(query);
    return sendSuccess(c, data, 200);
};
```

`src/modules/application/master/fg-category/fg-category.route.ts`:

```ts
import { Hono } from "hono";
import { validate } from "../../../../lib/validator.js";
import { QueryCategorySchema } from "./fg-category.schema.js";
import { listCategoriesHandler } from "./fg-category.controller.js";

const fgCategoryRoute = new Hono();
fgCategoryRoute.get(
    "/",
    validate("query", QueryCategorySchema),
    listCategoriesHandler,
);

export default fgCategoryRoute;
```

- [ ] **Step 3: Create unit sub-module**

`src/modules/application/master/unit/unit.schema.ts`:

```ts
import { z } from "zod";

export const QueryUnitSchema = z.object({ search: z.string().optional() });
export type QueryUnitDTO = z.input<typeof QueryUnitSchema>;

export const ResponseUnitSchema = z.object({ name: z.string() });
export type ResponseUnitDTO = z.infer<typeof ResponseUnitSchema>;
```

`src/modules/application/master/unit/unit.service.ts`:

```ts
import prisma from "../../../../config/prisma.js";
import type { QueryUnitDTO, ResponseUnitDTO } from "./unit.schema.js";

export const listUnits = async (
    query: QueryUnitDTO,
): Promise<ResponseUnitDTO[]> =>
    prisma.unit.findMany({
        where: query.search
            ? { name: { contains: query.search, mode: "insensitive" } }
            : undefined,
        orderBy: { name: "asc" },
        select: { name: true },
    });
```

`src/modules/application/master/unit/unit.controller.ts`:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { listUnits } from "./unit.service.js";
import type { QueryUnitDTO } from "./unit.schema.js";

export const listUnitsHandler = async (c: Context) => {
    const query = getValidated<QueryUnitDTO>(c, "query");
    const data = await listUnits(query);
    return sendSuccess(c, data, 200);
};
```

`src/modules/application/master/unit/unit.route.ts`:

```ts
import { Hono } from "hono";
import { validate } from "../../../../lib/validator.js";
import { QueryUnitSchema } from "./unit.schema.js";
import { listUnitsHandler } from "./unit.controller.js";

const unitRoute = new Hono();
unitRoute.get("/", validate("query", QueryUnitSchema), listUnitsHandler);

export default unitRoute;
```

- [ ] **Step 4: Wire into master.route.ts**

```ts
import { Hono } from "hono";
import exchangeRateRoute from "./exchange-rate/exchange-rate.route.js";
import masterUserRoute from "./user/user.route.js";
import sizeRoute from "./size/size.route.js";
import fgCategoryRoute from "./fg-category/fg-category.route.js";
import unitRoute from "./unit/unit.route.js";

const masterRoute = new Hono();

masterRoute.route("/exchange-rates", exchangeRateRoute);
masterRoute.route("/users", masterUserRoute);
masterRoute.route("/size", sizeRoute);
masterRoute.route("/fg-category", fgCategoryRoute);
masterRoute.route("/unit", unitRoute);

export default masterRoute;
```

- [ ] **Step 5: TypeScript check**

```bash
bunx tsc --noEmit
```

- [ ] **Step 6: Commit**

```bash
rtk git add src/modules/application/master/
rtk git commit -m "feat(master): add size, fg-category, unit read-only endpoints"
```

---

## Task 8: Service Unit Tests

**Files:**

- Create: `src/test/inventory/fg/fg.service.test.ts`

**Interfaces:**

- Consumes: real Prisma DB (no mocks), all `fgService.*` exports
- Tests run against a real PostgreSQL test database

- [ ] **Step 1: Create fg.service.test.ts**

```ts
import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as fgService from "../../../modules/application/inventory/fg/fg.service.js";

const ACTOR = "test@test.local";

const BASE_FG = {
    code: "TEST_FG_001",
    name: "Test FG One",
    size: 60,
    category: "Test Category",
    unit: "PCS",
};

async function cleanupFG() {
    await prisma.finishGood.deleteMany({
        where: { code: { startsWith: "TEST_" } },
    });
    await prisma.finishGoodCategory.deleteMany({
        where: { slug: { startsWith: "test-" } },
    });
    await prisma.finishGoodSize.deleteMany({
        where: { size: { in: [60, 100, 30] } },
    });
}

beforeEach(cleanupFG);
afterEach(cleanupFG);

describe("fgService.create", () => {
    test("creates FG with forecast_param", async () => {
        const result = await fgService.create(BASE_FG, ACTOR);

        expect(result.code).toBe("TEST_FG_001");
        expect(result.slug).toBe("test-fg-001");
        expect(result.size).toBe(60);
        expect(result.category).toBe("Test Category");
        expect(result.unit).toBe("PCS");
        expect(result.updated_by).toBe(ACTOR);
        expect(result.forecast_param).not.toBeNull();
        expect(result.forecast_param?.z_value).toBe(1.65);
        expect(result.forecast_param?.lead_time).toBe(14);
    });

    test("auto-generates slug from code (normalizeSlug)", async () => {
        const result = await fgService.create(
            { ...BASE_FG, code: "PARFUM ROSE 60" },
            ACTOR,
        );
        expect(result.slug).toBe("parfum-rose-60");
    });

    test("throws 400 on duplicate code", async () => {
        await fgService.create(BASE_FG, ACTOR);
        await expect(fgService.create(BASE_FG, ACTOR)).rejects.toMatchObject({
            statusCode: 400,
        });
    });

    test("inline-creates new category on first use", async () => {
        const result = await fgService.create(
            { ...BASE_FG, category: "Brand New Category" },
            ACTOR,
        );
        expect(result.category).toBe("Brand New Category");
        const cat = await prisma.finishGoodCategory.findFirst({
            where: { name: "Brand New Category" },
        });
        expect(cat).not.toBeNull();
    });
});

describe("fgService.update", () => {
    test("updates name and sets updated_by", async () => {
        await fgService.create(BASE_FG, ACTOR);
        const result = await fgService.update(
            "test-fg-001",
            { name: "Updated Name" },
            "editor@test.local",
        );
        expect(result.name).toBe("Updated Name");
        expect(result.updated_by).toBe("editor@test.local");
    });

    test("never mutates slug", async () => {
        await fgService.create(BASE_FG, ACTOR);
        const result = await fgService.update(
            "test-fg-001",
            { code: "CHANGED_CODE", name: "New Name" },
            ACTOR,
        );
        expect(result.slug).toBe("test-fg-001");
        expect(result.code).toBe("TEST_FG_001");
    });

    test("updates forecast_param when forecast fields provided", async () => {
        await fgService.create(BASE_FG, ACTOR);
        const result = await fgService.update(
            "test-fg-001",
            { z_value: 2.05, lead_time: 21 },
            ACTOR,
        );
        expect(result.forecast_param?.z_value).toBe(2.05);
        expect(result.forecast_param?.lead_time).toBe(21);
    });

    test("throws 404 on unknown slug", async () => {
        await expect(
            fgService.update("does-not-exist", { name: "x" }, ACTOR),
        ).rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("fgService.changeStatus", () => {
    test("changes status to FAVOURITE", async () => {
        await fgService.create(BASE_FG, ACTOR);
        const result = await fgService.changeStatus(
            "test-fg-001",
            "FAVOURITE",
            ACTOR,
        );
        expect(result.status).toBe("FAVOURITE");
    });

    test("throws 404 on unknown slug", async () => {
        await expect(
            fgService.changeStatus("ghost", "ACTIVE", ACTOR),
        ).rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("fgService.softDelete and restore", () => {
    test("softDelete sets deleted_at", async () => {
        await fgService.create(BASE_FG, ACTOR);
        await fgService.softDelete("test-fg-001", ACTOR);

        const fg = await prisma.finishGood.findFirst({
            where: { slug: "test-fg-001" },
        });
        expect(fg?.deleted_at).not.toBeNull();
    });

    test("softDeleted FG not returned by detail", async () => {
        await fgService.create(BASE_FG, ACTOR);
        await fgService.softDelete("test-fg-001", ACTOR);
        await expect(fgService.detail("test-fg-001")).rejects.toMatchObject({
            statusCode: 404,
        });
    });

    test("softDeleted FG appears in trash list", async () => {
        await fgService.create(BASE_FG, ACTOR);
        await fgService.softDelete("test-fg-001", ACTOR);
        const { items } = await fgService.list({
            trash: true,
            page: 1,
            take: 20,
            sortBy: "updated_at",
            sortOrder: "desc",
        });
        expect(items.some((i) => i.slug === "test-fg-001")).toBe(true);
    });

    test("restore clears deleted_at", async () => {
        await fgService.create(BASE_FG, ACTOR);
        await fgService.softDelete("test-fg-001", ACTOR);
        const result = await fgService.restore("test-fg-001", ACTOR);
        expect(result.deleted_at).toBeNull();
    });
});

describe("fgService.clean", () => {
    test("deletes all trash records and returns count", async () => {
        await fgService.create(BASE_FG, ACTOR);
        await fgService.create(
            { ...BASE_FG, code: "TEST_FG_002", name: "FG Two" },
            ACTOR,
        );
        await fgService.softDelete("test-fg-001", ACTOR);
        await fgService.softDelete("test-fg-002", ACTOR);

        const { count } = await fgService.clean();
        expect(count).toBeGreaterThanOrEqual(2);

        const trash = await prisma.finishGood.count({
            where: { deleted_at: { not: null } },
        });
        expect(trash).toBe(0);
    });

    test("returns count 0 when no trash", async () => {
        const { count } = await fgService.clean();
        expect(count).toBe(0);
    });
});

describe("fgService race condition", () => {
    test("parallel create with same code → 1 success + 1 BadRequestError 400", async () => {
        const results = await Promise.allSettled([
            fgService.create(BASE_FG, ACTOR),
            fgService.create(BASE_FG, ACTOR),
        ]);

        const fulfilled = results.filter((r) => r.status === "fulfilled");
        const rejected = results.filter((r) => r.status === "rejected");

        expect(fulfilled).toHaveLength(1);
        expect(rejected).toHaveLength(1);
        expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
            statusCode: 400,
        });
    });
});
```

- [ ] **Step 2: Run service tests**

```bash
bun test src/test/inventory/fg/fg.service.test.ts
```

Expected: all tests pass.

- [ ] **Step 3: Commit**

```bash
rtk git add src/test/inventory/fg/fg.service.test.ts
rtk git commit -m "test(inventory-fg): add FG service unit tests"
```

---

## Task 9: Route Integration Tests

**Files:**

- Create: `src/test/inventory/fg/fg.routes.test.ts`

**Interfaces:**

- Consumes: `app.request()` for full HTTP stack, `encryptAccess` for tokens, real DB
- Tests all HTTP endpoints including RBAC gating and forecast_param visibility

- [ ] **Step 1: Create fg.routes.test.ts**

```ts
import {
    describe,
    test,
    expect,
    beforeAll,
    afterAll,
    afterEach,
} from "bun:test";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";

const app = (await import("../../app.js")).default;

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const FG_PERMS_NO_FORECAST = ALL_PERMS.filter(
    (p) => !p.startsWith("inventory:fg-forecast"),
);

let superToken: string;
let noPermToken: string;
let noFcstToken: string;

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID,
        role: "superadmin",
        perms: ALL_PERMS,
        is_system: true,
        email: "superadmin@test.local",
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        perms: [],
        is_system: false,
        email: "staff@test.local",
    });
    noFcstToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID,
        role: "superadmin",
        perms: FG_PERMS_NO_FORECAST,
        is_system: true,
        email: "superadmin@test.local",
    });
});

afterEach(async () => {
    await prisma.finishGood.deleteMany({
        where: { code: { startsWith: "ROUTE_TEST_" } },
    });
});

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({
    ...auth(t),
    "content-type": "application/json",
});

const BASE_BODY = {
    code: "ROUTE_TEST_FG",
    name: "Route Test FG",
    size: 60,
    category: "Route Category",
    unit: "PCS",
};

async function createFG(overrides = {}) {
    const res = await app.request("/api/app/inventory/fg", {
        method: "POST",
        headers: json(superToken),
        body: JSON.stringify({ ...BASE_BODY, ...overrides }),
    });
    return ((await res.json()) as { data: { slug: string } }).data;
}

// ── GET /api/app/inventory/fg ────────────────────────────────────────────────

describe("GET /api/app/inventory/fg", () => {
    test("401 without token", async () => {
        expect((await app.request("/api/app/inventory/fg")).status).toBe(401);
    });

    test("403 without inventory:fg:read", async () => {
        expect(
            (
                await app.request("/api/app/inventory/fg", {
                    headers: auth(noPermToken),
                })
            ).status,
        ).toBe(403);
    });

    test("200 returns paginated list shape", async () => {
        const res = await app.request("/api/app/inventory/fg", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as {
            data: {
                items: unknown[];
                total: number;
                page: number;
                take: number;
            };
        };
        expect(Array.isArray(body.data.items)).toBe(true);
        expect(typeof body.data.total).toBe("number");
        expect(body.data.page).toBe(1);
    });

    test("forecast_param present with inventory:fg-forecast:read", async () => {
        await createFG();
        const res = await app.request("/api/app/inventory/fg", {
            headers: auth(superToken),
        });
        const body = (await res.json()) as {
            data: { items: Array<{ forecast_param: unknown }> };
        };
        const item = body.data.items.find(
            (i: { code?: string }) => i.code === "ROUTE_TEST_FG",
        );
        expect(item?.forecast_param).not.toBeNull();
    });

    test("forecast_param null without inventory:fg-forecast:read", async () => {
        await createFG();
        const res = await app.request("/api/app/inventory/fg", {
            headers: auth(noFcstToken),
        });
        const body = (await res.json()) as {
            data: { items: Array<{ forecast_param: unknown; code?: string }> };
        };
        const item = body.data.items.find((i) => i.code === "ROUTE_TEST_FG");
        expect(item?.forecast_param).toBeNull();
    });

    test("trash=true returns only soft-deleted", async () => {
        const { slug } = await createFG({ code: "ROUTE_TEST_TRASH" });
        await app.request(`/api/app/inventory/fg/${slug}`, {
            method: "DELETE",
            headers: auth(superToken),
        });

        const res = await app.request("/api/app/inventory/fg?trash=true", {
            headers: auth(superToken),
        });
        const body = (await res.json()) as {
            data: { items: Array<{ slug: string }> };
        };
        expect(body.data.items.some((i) => i.slug === slug)).toBe(true);
    });
});

// ── POST /api/app/inventory/fg ───────────────────────────────────────────────

describe("POST /api/app/inventory/fg", () => {
    test("201 creates FG", async () => {
        const res = await app.request("/api/app/inventory/fg", {
            method: "POST",
            headers: json(superToken),
            body: JSON.stringify(BASE_BODY),
        });
        expect(res.status).toBe(201);
        const body = (await res.json()) as {
            data: { code: string; slug: string };
        };
        expect(body.data.code).toBe("ROUTE_TEST_FG");
        expect(body.data.slug).toBe("route-test-fg");
    });

    test("400 on duplicate code", async () => {
        await createFG();
        const res = await app.request("/api/app/inventory/fg", {
            method: "POST",
            headers: json(superToken),
            body: JSON.stringify(BASE_BODY),
        });
        expect(res.status).toBe(400);
    });

    test("403 without inventory:fg:write", async () => {
        const res = await app.request("/api/app/inventory/fg", {
            method: "POST",
            headers: json(noPermToken),
            body: JSON.stringify(BASE_BODY),
        });
        expect(res.status).toBe(403);
    });

    test("422 on missing required field", async () => {
        const res = await app.request("/api/app/inventory/fg", {
            method: "POST",
            headers: json(superToken),
            body: JSON.stringify({ name: "No Code" }),
        });
        expect(res.status).toBe(422);
    });
});

// ── GET /api/app/inventory/fg/:slug ─────────────────────────────────────────

describe("GET /api/app/inventory/fg/:slug", () => {
    test("200 returns FG detail", async () => {
        await createFG();
        const res = await app.request("/api/app/inventory/fg/route-test-fg", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { code: string } };
        expect(body.data.code).toBe("ROUTE_TEST_FG");
    });

    test("404 on unknown slug", async () => {
        const res = await app.request("/api/app/inventory/fg/does-not-exist", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(404);
    });
});

// ── PATCH /api/app/inventory/fg/:slug ───────────────────────────────────────

describe("PATCH /api/app/inventory/fg/:slug", () => {
    test("200 updates FG", async () => {
        await createFG();
        const res = await app.request("/api/app/inventory/fg/route-test-fg", {
            method: "PATCH",
            headers: json(superToken),
            body: JSON.stringify({ name: "Updated Name" }),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { name: string } };
        expect(body.data.name).toBe("Updated Name");
    });

    test("404 on unknown slug", async () => {
        const res = await app.request("/api/app/inventory/fg/ghost", {
            method: "PATCH",
            headers: json(superToken),
            body: JSON.stringify({ name: "x" }),
        });
        expect(res.status).toBe(404);
    });
});

// ── PATCH /api/app/inventory/fg/status/:slug ────────────────────────────────

describe("PATCH /api/app/inventory/fg/status/:slug", () => {
    test("200 changes status", async () => {
        await createFG();
        const res = await app.request(
            "/api/app/inventory/fg/status/route-test-fg?status=FAVOURITE",
            {
                method: "PATCH",
                headers: json(superToken),
            },
        );
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { status: string } };
        expect(body.data.status).toBe("FAVOURITE");
    });

    test("422 on invalid status value", async () => {
        await createFG();
        const res = await app.request(
            "/api/app/inventory/fg/status/route-test-fg?status=INVALID",
            {
                method: "PATCH",
                headers: json(superToken),
            },
        );
        expect(res.status).toBe(422);
    });
});

// ── DELETE /api/app/inventory/fg/:slug ──────────────────────────────────────

describe("DELETE /api/app/inventory/fg/:slug", () => {
    test("200 soft deletes", async () => {
        await createFG();
        const res = await app.request("/api/app/inventory/fg/route-test-fg", {
            method: "DELETE",
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
    });

    test("deleted FG returns 404 on detail", async () => {
        await createFG();
        await app.request("/api/app/inventory/fg/route-test-fg", {
            method: "DELETE",
            headers: auth(superToken),
        });
        const res = await app.request("/api/app/inventory/fg/route-test-fg", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(404);
    });

    test("403 without inventory:fg:delete", async () => {
        await createFG();
        const res = await app.request("/api/app/inventory/fg/route-test-fg", {
            method: "DELETE",
            headers: auth(noPermToken),
        });
        expect(res.status).toBe(403);
    });
});

// ── PATCH /api/app/inventory/fg/restore/:slug ───────────────────────────────

describe("PATCH /api/app/inventory/fg/restore/:slug", () => {
    test("200 restores soft-deleted FG", async () => {
        await createFG();
        await app.request("/api/app/inventory/fg/route-test-fg", {
            method: "DELETE",
            headers: auth(superToken),
        });

        const res = await app.request(
            "/api/app/inventory/fg/restore/route-test-fg",
            {
                method: "PATCH",
                headers: auth(superToken),
            },
        );
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { deleted_at: null } };
        expect(body.data.deleted_at).toBeNull();
    });
});

// ── DELETE /api/app/inventory/fg/clean ──────────────────────────────────────

describe("DELETE /api/app/inventory/fg/clean", () => {
    test("200 cleans trash and returns count", async () => {
        await createFG();
        await app.request("/api/app/inventory/fg/route-test-fg", {
            method: "DELETE",
            headers: auth(superToken),
        });

        const res = await app.request("/api/app/inventory/fg/clean", {
            method: "DELETE",
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { count: number } };
        expect(body.data.count).toBeGreaterThanOrEqual(1);
    });

    test("200 with count 0 when no trash", async () => {
        const res = await app.request("/api/app/inventory/fg/clean", {
            method: "DELETE",
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: { count: number } };
        expect(body.data.count).toBe(0);
    });
});

// ── Master endpoints ─────────────────────────────────────────────────────────

describe("Master: GET /api/app/master/size", () => {
    test("200 returns array of { size: number }", async () => {
        const res = await app.request("/api/app/master/size", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: Array<{ size: number }> };
        expect(Array.isArray(body.data)).toBe(true);
        if (body.data.length > 0) {
            expect(typeof body.data[0]?.size).toBe("number");
        }
    });

    test("401 without token", async () => {
        expect((await app.request("/api/app/master/size")).status).toBe(401);
    });
});

describe("Master: GET /api/app/master/fg-category", () => {
    test("200 returns array of { name: string }", async () => {
        const res = await app.request("/api/app/master/fg-category", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: Array<{ name: string }> };
        expect(Array.isArray(body.data)).toBe(true);
    });

    test("search param filters by name", async () => {
        await createFG();
        const res = await app.request(
            "/api/app/master/fg-category?search=Route",
            { headers: auth(superToken) },
        );
        const body = (await res.json()) as { data: Array<{ name: string }> };
        expect(
            body.data.every((c: { name: string }) =>
                c.name.toLowerCase().includes("route"),
            ),
        ).toBe(true);
    });
});

describe("Master: GET /api/app/master/unit", () => {
    test("200 returns array of { name: string }", async () => {
        const res = await app.request("/api/app/master/unit", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: Array<{ name: string }> };
        expect(Array.isArray(body.data)).toBe(true);
    });
});
```

- [ ] **Step 2: Run route tests**

```bash
bun test src/test/inventory/fg/fg.routes.test.ts
```

Expected: all tests pass.

- [ ] **Step 3: Run full test suite to verify no regressions**

```bash
bun test
```

- [ ] **Step 4: Commit**

```bash
rtk git add src/test/inventory/fg/fg.routes.test.ts
rtk git commit -m "test(inventory-fg): add FG route integration tests"
```

---

## Task 10: Seeder

**Files:**

- Modify: `prisma/seed.ts`

**Interfaces:**

- Adds 8 FG products with realistic fragrance data, all idempotent via `upsert`

- [ ] **Step 1: Add FG seed section to seed.ts**

In `prisma/seed.ts`, inside `main()` after existing position seeding, add:

```ts
console.log("Seeding FG units...");
const unitPCS = await prisma.unit.upsert({
    where: { slug: "pcs" },
    update: {},
    create: { slug: "pcs", name: "PCS" },
});

console.log("Seeding FG sizes...");
const sizes = [30, 60, 100, 125, 150];
const sizeRecords: Record<number, { id: string }> = {};
for (const s of sizes) {
    sizeRecords[s] = await prisma.finishGoodSize.upsert({
        where: { size: s },
        update: {},
        create: { size: s },
    });
}

console.log("Seeding FG categories...");
const categories = [
    { slug: "parfum", name: "Parfum" },
    { slug: "edp", name: "EDP" },
    { slug: "edt", name: "EDT" },
    { slug: "body-mist", name: "Body Mist" },
    { slug: "cologne", name: "Cologne" },
];
const catRecords: Record<string, { id: string }> = {};
for (const cat of categories) {
    catRecords[cat.slug] = await prisma.finishGoodCategory.upsert({
        where: { slug: cat.slug },
        update: {},
        create: cat,
    });
}

console.log("Seeding Finish Goods...");
const fgData = [
    {
        code: "PARFUM_ROSE_60",
        slug: "parfum-rose-60",
        name: "Rose Elegance Parfum",
        gender: "WOMEN" as const,
        status: "ACTIVE" as const,
        size: 60,
        category: "parfum",
        forecast: {
            z_value: 1.65,
            lead_time: 14,
            distribution_percentage: 30,
            safety_percentage: 20,
        },
    },
    {
        code: "EDP_OUD_100",
        slug: "edp-oud-100",
        name: "Oud Intense EDP",
        gender: "UNISEX" as const,
        status: "ACTIVE" as const,
        size: 100,
        category: "edp",
        forecast: {
            z_value: 1.65,
            lead_time: 21,
            distribution_percentage: 25,
            safety_percentage: 15,
        },
    },
    {
        code: "EDT_CITRUS_60",
        slug: "edt-citrus-60",
        name: "Citrus Fresh EDT",
        gender: "MEN" as const,
        status: "ACTIVE" as const,
        size: 60,
        category: "edt",
        forecast: {
            z_value: 1.65,
            lead_time: 14,
            distribution_percentage: 20,
            safety_percentage: 15,
        },
    },
    {
        code: "BODY_MIST_FLORAL_150",
        slug: "body-mist-floral-150",
        name: "Floral Body Mist",
        gender: "WOMEN" as const,
        status: "ACTIVE" as const,
        size: 150,
        category: "body-mist",
        forecast: {
            z_value: 1.65,
            lead_time: 7,
            distribution_percentage: 15,
            safety_percentage: 10,
        },
    },
    {
        code: "COLOGNE_CEDAR_100",
        slug: "cologne-cedar-100",
        name: "Cedar Wood Cologne",
        gender: "MEN" as const,
        status: "ACTIVE" as const,
        size: 100,
        category: "cologne",
        forecast: {
            z_value: 1.65,
            lead_time: 14,
            distribution_percentage: 20,
            safety_percentage: 15,
        },
    },
    {
        code: "PARFUM_JASMINE_30",
        slug: "parfum-jasmine-30",
        name: "Jasmine Noir Parfum",
        gender: "WOMEN" as const,
        status: "ACTIVE" as const,
        size: 30,
        category: "parfum",
        forecast: {
            z_value: 2.05,
            lead_time: 14,
            distribution_percentage: 10,
            safety_percentage: 20,
        },
    },
    {
        code: "EDP_VANILLA_60",
        slug: "edp-vanilla-60",
        name: "Vanilla Dreams EDP",
        gender: "UNISEX" as const,
        status: "PENDING" as const,
        size: 60,
        category: "edp",
        forecast: {
            z_value: 1.65,
            lead_time: 21,
            distribution_percentage: 20,
            safety_percentage: 15,
        },
    },
    {
        code: "EDT_AQUA_100",
        slug: "edt-aqua-100",
        name: "Aqua Marine EDT",
        gender: "MEN" as const,
        status: "ACTIVE" as const,
        size: 100,
        category: "edt",
        forecast: {
            z_value: 1.65,
            lead_time: 14,
            distribution_percentage: 25,
            safety_percentage: 10,
        },
    },
];

for (const fg of fgData) {
    const record = await prisma.finishGood.upsert({
        where: { slug: fg.slug },
        update: { name: fg.name, status: fg.status },
        create: {
            code: fg.code,
            slug: fg.slug,
            name: fg.name,
            gender: fg.gender,
            status: fg.status,
            size_id: sizeRecords[fg.size].id,
            category_id: catRecords[fg.category].id,
            unit_id: unitPCS.id,
            updated_by: "seed@system.local",
        },
    });

    await prisma.finishGoodForecastParam.upsert({
        where: { fg_id: record.id },
        update: fg.forecast,
        create: { fg_id: record.id, ...fg.forecast },
    });
}

console.log(`Seeded ${fgData.length} Finish Goods with forecast params.`);
```

Also fix the malformed `main()` structure in seed.ts — the existing file has `main()` called inside itself. The closing brace of `main()` and the `.catch` call should be outside:

```ts
main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(() => prisma.$disconnect());
```

- [ ] **Step 2: Run seed to verify**

```bash
bunx prisma db seed
```

Expected: no errors, "Seeded 8 Finish Goods with forecast params." in output.

- [ ] **Step 3: Commit**

```bash
rtk git add prisma/seed.ts
rtk git commit -m "feat(inventory-fg): add FG seed data — 8 fragrance products with forecast params"
```

---

## Self-Review

- **Task 0** updates 8 test files + paseto + auth + types — high blast radius but TypeScript will catch any mismatches
- **Route order** verified in Task 6 Step 2: `/status/:slug`, `/restore/:slug`, `/clean` all registered before `/:slug`
- **`sendSuccess`** used everywhere (not `ApiResponse.sendSuccess`)
- **`normalizeSlug`** used (not `slugify`)
- **Error classes** from `errors.ts` (not `ApiError`)
- **`logActivity`** called in every mutation handler (R002 satisfied)
- **`export default`** on all route files (R006 satisfied)
- **`hasPerm`** uses `user.perms` (not `user.permissions`)
- **ForecastParam cascade delete** in schema (`onDelete: Cascade`) — deleting FG hard removes forecast
- **Seeder idempotent** — all `upsert`, safe to re-run

---

Plan complete and saved to `docs/superpowers/plans/2026-06-25-inventory-fg.md`.

**Two execution options:**

**1. Subagent-Driven (recommended)** — fresh subagent per task, review between tasks

**2. Inline Execution** — execute tasks in this session using executing-plans

Which approach?
