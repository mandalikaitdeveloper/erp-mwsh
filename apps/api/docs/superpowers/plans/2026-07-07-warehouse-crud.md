# Warehouse CRUD Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Warehouse master CRUD backend module (`/api/app/warehouse`) — list/detail/create/update/soft-delete/restore/clean — following the ERP Flamboyan backend SOP.

**Architecture:** Flat feature module `modules/application/warehouse/` (sibling of `suppliers/`). Layers bottom-up: Prisma model → Zod schema/DTO → functional service (only layer touching prisma) → thin controller → Hono routes with `requirePerm` + `validate`. Identity = `uuid` PK + write-once `slug` from `name`. `type` is a `WarehouseType[]` enum array (FG/RM/both). Soft-delete via `deleted_at`.

**Tech Stack:** Hono + Prisma v6 (PostgreSQL) + Bun + Zod. Tests: `bun test` against the real test DB. Auth: PASETO Bearer + `requireActive`.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-07-07-warehouse-crud-design.md` (source of truth).
- Schema exports exactly 4 base pairs (`Request`/`Response`/`Query`/`Param` + DTO). No `RequestCreate*`/`RequestUpdate*` — PUT uses `.partial()` at the route. (R005)
- Only `warehouse.service.ts` imports `config/prisma`. (D1)
- Every mutation handler calls `logActivity` before `sendSuccess`. (R002)
- Handlers return `sendSuccess(c, data, status)` — never `c.json`. (R004)
- `warehouse.route.ts` `export default` the Hono instance; specific paths (`/clean`, `/restore/:slug`) before `/:slug`. (R006)
- Single-mutation service fns map P2002/P2025 via `src/lib/prisma-errors.ts` helpers. (R007) No `$transaction` (no fn has ≥2 mutations).
- Errors: `NotFoundError` (404) / `BadRequestError` (400) from `src/lib/errors.js`. P2002 → 400 (project rule).
- Every `where`/`orderBy` column indexed. GIN(array) for `type`; GIN-trigram for `name` ILIKE.
- No `any` / lazy `unknown`. `slug` write-once — never regenerated on update.
- Permissions: `warehouse:read/create/update/delete/restore` in `src/lib/permissions.ts`.
- Status: 201 create, 200 everything else.

---

### Task 1: Prisma model + migrations

**Files:**

- Modify: `prisma/schema.prisma` (add `WarehouseType` enum + `Warehouse` model)
- Create: `prisma/migrations/<ts>_add_warehouse/migration.sql` (via `prisma migrate dev`)
- Create: `prisma/migrations/<ts>_warehouse_name_trgm/migration.sql` (hand-edited GIN trigram)

**Interfaces:**

- Produces: Prisma model `Warehouse { id, slug, name, type: WarehouseType[], address, latitude, longitude, updated_by, created_at, updated_at, deleted_at }`; enum `WarehouseType { FINISH_GOODS, RAW_MATERIAL }`. Generated Prisma types `Warehouse`, `WarehouseType`, `Prisma.WarehouseWhereInput`.

- [ ] **Step 1: Add enum + model to `prisma/schema.prisma`**

Append after the `Supplier` model block:

```prisma
enum WarehouseType {
  FINISH_GOODS
  RAW_MATERIAL
}

model Warehouse {
  id         String          @id @default(uuid())
  slug       String          @unique @db.VarChar(255)
  name       String          @db.VarChar(100)
  type       WarehouseType[]
  address    String?
  latitude   Decimal?        @db.Decimal(9, 6)
  longitude  Decimal?        @db.Decimal(9, 6)
  updated_by String?
  created_at DateTime        @default(now())
  updated_at DateTime        @updatedAt
  deleted_at DateTime?

  @@index([deleted_at])
  @@index([deleted_at, updated_at])
  @@index([updated_at])
  @@index([name])
  @@index([created_at])
  @@index([type], type: Gin)
  @@map("warehouses")
}
```

- [ ] **Step 2: Generate the base migration**

Run: `cd api && bunx prisma migrate dev --name add_warehouse`
Expected: migration created + applied; `warehouses` table exists; output ends `Your database is now in sync with your schema.`

- [ ] **Step 3: Create the GIN-trigram migration (search on `name`)**

Run: `cd api && bunx prisma migrate dev --create-only --name warehouse_name_trgm`
Then replace the generated `migration.sql` body with exactly:

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS "warehouses_name_trgm" ON "warehouses" USING GIN (name gin_trgm_ops);
```

- [ ] **Step 4: Apply the trigram migration + regenerate client**

Run: `cd api && bunx prisma migrate dev && bunx prisma generate`
Expected: both migrations applied; `Generated Prisma Client`.

- [ ] **Step 5: Typecheck**

Run: `cd api && rtk tsc --noEmit`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
rtk git add prisma/schema.prisma prisma/migrations
rtk git commit -m "feat(warehouse): prisma model + enum + indexes + trigram migration"
```

---

### Task 2: Zod schema + DTO

**Files:**

- Create: `src/modules/application/warehouse/warehouse.schema.ts`
- Test: `src/test/warehouse/warehouse.schema.test.ts`

**Interfaces:**

- Consumes: `WarehouseType` from `@prisma/client`.
- Produces: `RequestWarehouseSchema`/`RequestWarehouseDTO`, `ResponseWarehouseSchema`/`ResponseWarehouseDTO`, `QueryWarehouseSchema`/`QueryWarehouseDTO`, `ParamWarehouseSchema`/`ParamWarehouseDTO`, `WAREHOUSE_SORT_KEYS`.

- [ ] **Step 1: Write the failing test**

Create `src/test/warehouse/warehouse.schema.test.ts`:

```ts
import { describe, test, expect } from "bun:test";
import {
    RequestWarehouseSchema,
    QueryWarehouseSchema,
    ResponseWarehouseSchema,
} from "../../modules/application/warehouse/warehouse.schema.js";

describe("warehouse.schema", () => {
    test("Request accepts valid payload with type array", () => {
        const parsed = RequestWarehouseSchema.parse({
            name: "Gudang Jakarta",
            type: ["RAW_MATERIAL"],
        });
        expect(parsed.type).toEqual(["RAW_MATERIAL"]);
        expect(parsed.address).toBeUndefined();
    });

    test("Request rejects empty type array", () => {
        expect(() =>
            RequestWarehouseSchema.parse({ name: "X ok", type: [] }),
        ).toThrow();
    });

    test("Request rejects name shorter than 2 chars", () => {
        expect(() =>
            RequestWarehouseSchema.parse({ name: "a", type: ["FINISH_GOODS"] }),
        ).toThrow();
    });

    test("Request rejects latitude out of range", () => {
        expect(() =>
            RequestWarehouseSchema.parse({
                name: "Ok name",
                type: ["FINISH_GOODS"],
                latitude: 200,
            }),
        ).toThrow();
    });

    test("Query coerces page/take and defaults sort", () => {
        const q = QueryWarehouseSchema.parse({ page: "2", take: "50" });
        expect(q.page).toBe(2);
        expect(q.take).toBe(50);
        expect(q.sortBy).toBe("updated_at");
        expect(q.sortOrder).toBe("desc");
    });

    test("Response parses a full row", () => {
        const ok = ResponseWarehouseSchema.safeParse({
            slug: "gudang-jakarta",
            name: "Gudang Jakarta",
            type: ["RAW_MATERIAL", "FINISH_GOODS"],
            address: null,
            latitude: null,
            longitude: null,
            updated_by: "a@b.c",
            created_at: new Date(),
            updated_at: new Date(),
            deleted_at: null,
        });
        expect(ok.success).toBe(true);
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd api && bun test src/test/warehouse/warehouse.schema.test.ts`
Expected: FAIL — cannot resolve `warehouse.schema.js` (module not found).

- [ ] **Step 3: Write the schema**

Create `src/modules/application/warehouse/warehouse.schema.ts`:

```ts
import { z } from "zod";
import { WarehouseType } from "@prisma/client";

export const RequestWarehouseSchema = z.object({
    name: z
        .string()
        .trim()
        .min(2, "Nama gudang minimal 2 karakter")
        .max(100, "Nama gudang maksimal 100 karakter"),
    type: z
        .array(z.enum(WarehouseType))
        .min(1, "Minimal 1 tipe gudang (FG/RM)"),
    address: z.string().trim().nullable().optional(),
    latitude: z.number().min(-90).max(90).nullable().optional(),
    longitude: z.number().min(-180).max(180).nullable().optional(),
});
export type RequestWarehouseDTO = z.input<typeof RequestWarehouseSchema>;

export const ResponseWarehouseSchema = z.object({
    slug: z.string(),
    name: z.string(),
    type: z.array(z.enum(WarehouseType)),
    address: z.string().nullable(),
    latitude: z.number().nullable(),
    longitude: z.number().nullable(),
    updated_by: z.string().nullable(),
    created_at: z.date(),
    updated_at: z.date(),
    deleted_at: z.date().nullable(),
});
export type ResponseWarehouseDTO = z.infer<typeof ResponseWarehouseSchema>;

export const WAREHOUSE_SORT_KEYS = [
    "name",
    "created_at",
    "updated_at",
] as const;

export const QueryWarehouseSchema = z.object({
    search: z.string().trim().optional(),
    type: z.enum(WarehouseType).optional(),
    trash: z.boolean().default(false).optional(),
    page: z.number().int().positive().default(1).optional(),
    take: z.number().int().positive().max(100).default(25).optional(),
    sortBy: z.enum(WAREHOUSE_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryWarehouseDTO = z.input<typeof QueryWarehouseSchema>;

export const ParamWarehouseSchema = z.object({
    slug: z.string().trim().min(1, "Slug gudang tidak valid"),
});
export type ParamWarehouseDTO = z.input<typeof ParamWarehouseSchema>;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd api && bun test src/test/warehouse/warehouse.schema.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
rtk git add src/modules/application/warehouse/warehouse.schema.ts src/test/warehouse/warehouse.schema.test.ts
rtk git commit -m "feat(warehouse): zod schema + dto (4 base pairs)"
```

---

### Task 3: Service layer

**Files:**

- Create: `src/modules/application/warehouse/warehouse.service.ts`
- Test: `src/test/warehouse/warehouse.service.test.ts`

**Interfaces:**

- Consumes: DTOs from Task 2; `prisma` from `config/prisma`; `normalizeSlug`, `GetPagination`, `PaginatedResponse`, `isPrismaUniqueError`, `isPrismaNotFoundError`, `NotFoundError`, `BadRequestError`; Prisma types `Warehouse`, `Prisma`.
- Produces:
    - `list(query: QueryWarehouseDTO): Promise<PaginatedResponse<ResponseWarehouseDTO, QueryWarehouseDTO>>`
    - `detail(slug: string): Promise<ResponseWarehouseDTO>`
    - `create(data: RequestWarehouseDTO, actorEmail: string): Promise<ResponseWarehouseDTO>`
    - `update(slug: string, data: Partial<RequestWarehouseDTO>, actorEmail: string): Promise<ResponseWarehouseDTO>`
    - `softDelete(slug: string, actorEmail: string): Promise<{ deleted: boolean }>`
    - `restore(slug: string, actorEmail: string): Promise<{ restored: boolean }>`
    - `clean(actorEmail: string): Promise<{ deleted: number }>`

- [ ] **Step 1: Write the failing test**

Create `src/test/warehouse/warehouse.service.test.ts`:

```ts
import { describe, test, expect, afterEach } from "bun:test";
import prisma from "../../config/prisma.js";
import * as warehouseService from "../../modules/application/warehouse/warehouse.service.js";

const ACTOR = "wh.test@test.local";

async function cleanup() {
    await prisma.warehouse.deleteMany({
        where: { name: { startsWith: "WH-TEST-" } },
    });
}
afterEach(cleanup);

describe("warehouseService", () => {
    test("create generates slug from name and persists type array", async () => {
        const w = await warehouseService.create(
            { name: "WH-TEST-Jakarta", type: ["RAW_MATERIAL", "FINISH_GOODS"] },
            ACTOR,
        );
        expect(w.slug).toBe("wh-test-jakarta");
        expect(w.type).toEqual(["RAW_MATERIAL", "FINISH_GOODS"]);
        expect(w.updated_by).toBe(ACTOR);
    });

    test("sequential create with same name gets -2 slug suffix (loop, no error)", async () => {
        await warehouseService.create(
            { name: "WH-TEST-Dup", type: ["RAW_MATERIAL"] },
            ACTOR,
        );
        const second = await warehouseService.create(
            { name: "WH-TEST-Dup", type: ["RAW_MATERIAL"] },
            ACTOR,
        );
        expect(second.slug).toBe("wh-test-dup-2");
    });

    test("parallel create with same name → 1 success + 1 BadRequestError (race/P2002)", async () => {
        const results = await Promise.allSettled([
            warehouseService.create(
                { name: "WH-TEST-Race", type: ["RAW_MATERIAL"] },
                ACTOR,
            ),
            warehouseService.create(
                { name: "WH-TEST-Race", type: ["RAW_MATERIAL"] },
                ACTOR,
            ),
        ]);
        const ok = results.filter((r) => r.status === "fulfilled");
        const err = results.filter((r) => r.status === "rejected");
        expect(ok.length).toBe(1);
        expect(err.length).toBe(1);
    });

    test("detail unknown slug throws NotFoundError", async () => {
        await expect(warehouseService.detail("nope-nope")).rejects.toThrow(
            "Gudang tidak ditemukan",
        );
    });

    test("update changes name but slug stays (write-once)", async () => {
        const created = await warehouseService.create(
            { name: "WH-TEST-Orig", type: ["FINISH_GOODS"] },
            ACTOR,
        );
        const updated = await warehouseService.update(
            created.slug,
            { name: "WH-TEST-Renamed" },
            ACTOR,
        );
        expect(updated.name).toBe("WH-TEST-Renamed");
        expect(updated.slug).toBe(created.slug);
    });

    test("list filters by type (has) and excludes trash by default", async () => {
        await warehouseService.create(
            { name: "WH-TEST-Fg", type: ["FINISH_GOODS"] },
            ACTOR,
        );
        const rmW = await warehouseService.create(
            { name: "WH-TEST-Rm", type: ["RAW_MATERIAL"] },
            ACTOR,
        );
        await warehouseService.softDelete(rmW.slug, ACTOR);

        const fg = await warehouseService.list({
            type: "FINISH_GOODS",
            search: "WH-TEST-",
        });
        expect(fg.items.every((i) => i.type.includes("FINISH_GOODS"))).toBe(
            true,
        );
        expect(fg.items.some((i) => i.slug === rmW.slug)).toBe(false);

        const trash = await warehouseService.list({
            trash: true,
            search: "WH-TEST-",
        });
        expect(trash.items.some((i) => i.slug === rmW.slug)).toBe(true);
    });

    test("softDelete twice → BadRequestError; restore then restore again → BadRequestError", async () => {
        const w = await warehouseService.create(
            { name: "WH-TEST-Del", type: ["RAW_MATERIAL"] },
            ACTOR,
        );
        await warehouseService.softDelete(w.slug, ACTOR);
        await expect(
            warehouseService.softDelete(w.slug, ACTOR),
        ).rejects.toThrow("sudah berada di trash");
        await warehouseService.restore(w.slug, ACTOR);
        await expect(warehouseService.restore(w.slug, ACTOR)).rejects.toThrow(
            "tidak di trash",
        );
    });

    test("clean purges trash; empty trash → BadRequestError", async () => {
        const w = await warehouseService.create(
            { name: "WH-TEST-Clean", type: ["RAW_MATERIAL"] },
            ACTOR,
        );
        await warehouseService.softDelete(w.slug, ACTOR);
        const res = await warehouseService.clean(ACTOR);
        expect(res.deleted).toBeGreaterThanOrEqual(1);
        await expect(warehouseService.clean(ACTOR)).rejects.toThrow(
            "Tidak ada gudang di trash",
        );
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd api && bun test src/test/warehouse/warehouse.service.test.ts`
Expected: FAIL — cannot resolve `warehouse.service.js`.

- [ ] **Step 3: Write the service**

Create `src/modules/application/warehouse/warehouse.service.ts`:

```ts
import { Prisma, type Warehouse } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { normalizeSlug } from "../../../lib/utils/normalize-slug.js";
import { GetPagination } from "../../../lib/utils/pagination.js";
import { NotFoundError, BadRequestError } from "../../../lib/errors.js";
import {
    isPrismaUniqueError,
    isPrismaNotFoundError,
} from "../../../lib/prisma-errors.js";
import type { PaginatedResponse } from "../../../types/index.js";
import type {
    RequestWarehouseDTO,
    ResponseWarehouseDTO,
    QueryWarehouseDTO,
} from "./warehouse.schema.js";

const mapResponse = (w: Warehouse): ResponseWarehouseDTO => ({
    slug: w.slug,
    name: w.name,
    type: w.type,
    address: w.address,
    latitude: w.latitude != null ? Number(w.latitude) : null,
    longitude: w.longitude != null ? Number(w.longitude) : null,
    updated_by: w.updated_by,
    created_at: w.created_at,
    updated_at: w.updated_at,
    deleted_at: w.deleted_at,
});

const generateWarehouseSlug = async (name: string): Promise<string> => {
    const base = normalizeSlug(name);
    let slug = base;
    let counter = 2;
    while (
        await prisma.warehouse.findFirst({
            where: { slug },
            select: { id: true },
        })
    ) {
        slug = `${base}-${counter++}`;
    }
    return slug;
};

export const list = async (
    query: QueryWarehouseDTO,
): Promise<PaginatedResponse<ResponseWarehouseDTO, QueryWarehouseDTO>> => {
    const { skip, take } = GetPagination(
        Number(query.page ?? 1),
        Number(query.take ?? 25),
    );

    const where: Prisma.WarehouseWhereInput = {
        deleted_at: query.trash ? { not: null } : null,
        ...(query.search && {
            name: { contains: query.search, mode: "insensitive" },
        }),
        ...(query.type && { type: { has: query.type } }),
    };

    const sortBy = query.sortBy ?? "updated_at";
    const sortOrder = query.sortOrder ?? "desc";

    const [items, total] = await Promise.all([
        prisma.warehouse.findMany({
            where,
            skip,
            take,
            orderBy: { [sortBy]: sortOrder },
        }),
        prisma.warehouse.count({ where }),
    ]);

    return {
        items: items.map(mapResponse),
        total,
        page: Number(query.page ?? 1),
        take,
        query,
    };
};

export const detail = async (slug: string): Promise<ResponseWarehouseDTO> => {
    const w = await prisma.warehouse.findFirst({ where: { slug } });
    if (!w) throw new NotFoundError("Gudang tidak ditemukan");
    return mapResponse(w);
};

export const create = async (
    data: RequestWarehouseDTO,
    actorEmail: string,
): Promise<ResponseWarehouseDTO> => {
    try {
        const slug = await generateWarehouseSlug(data.name);
        const created = await prisma.warehouse.create({
            data: {
                slug,
                name: data.name,
                type: data.type,
                address: data.address ?? null,
                latitude: data.latitude ?? null,
                longitude: data.longitude ?? null,
                updated_by: actorEmail,
            },
        });
        return mapResponse(created);
    } catch (err) {
        if (isPrismaUniqueError(err))
            throw new BadRequestError("Nama/slug gudang sudah digunakan");
        throw err;
    }
};

export const update = async (
    slug: string,
    data: Partial<RequestWarehouseDTO>,
    actorEmail: string,
): Promise<ResponseWarehouseDTO> => {
    const existing = await prisma.warehouse.findFirst({ where: { slug } });
    if (!existing) throw new NotFoundError("Gudang tidak ditemukan");
    try {
        const updated = await prisma.warehouse.update({
            where: { id: existing.id },
            data: {
                ...(data.name !== undefined && { name: data.name }),
                ...(data.type !== undefined && { type: data.type }),
                ...(data.address !== undefined && {
                    address: data.address ?? null,
                }),
                ...(data.latitude !== undefined && {
                    latitude: data.latitude ?? null,
                }),
                ...(data.longitude !== undefined && {
                    longitude: data.longitude ?? null,
                }),
                updated_by: actorEmail,
            },
        });
        return mapResponse(updated);
    } catch (err) {
        if (isPrismaNotFoundError(err))
            throw new NotFoundError("Gudang tidak ditemukan");
        throw err;
    }
};

export const softDelete = async (
    slug: string,
    actorEmail: string,
): Promise<{ deleted: boolean }> => {
    const w = await prisma.warehouse.findFirst({ where: { slug } });
    if (!w) throw new NotFoundError("Gudang tidak ditemukan");
    if (w.deleted_at) throw new BadRequestError("Gudang sudah berada di trash");
    await prisma.warehouse.update({
        where: { id: w.id },
        data: { deleted_at: new Date(), updated_by: actorEmail },
    });
    return { deleted: true };
};

export const restore = async (
    slug: string,
    actorEmail: string,
): Promise<{ restored: boolean }> => {
    const w = await prisma.warehouse.findFirst({ where: { slug } });
    if (!w) throw new NotFoundError("Gudang tidak ditemukan");
    if (!w.deleted_at) throw new BadRequestError("Gudang tidak di trash");
    await prisma.warehouse.update({
        where: { id: w.id },
        data: { deleted_at: null, updated_by: actorEmail },
    });
    return { restored: true };
};

export const clean = async (
    _actorEmail: string,
): Promise<{ deleted: number }> => {
    const count = await prisma.warehouse.count({
        where: { deleted_at: { not: null } },
    });
    if (count === 0) throw new BadRequestError("Tidak ada gudang di trash");
    const result = await prisma.warehouse.deleteMany({
        where: { deleted_at: { not: null } },
    });
    return { deleted: result.count };
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd api && bun test src/test/warehouse/warehouse.service.test.ts`
Expected: PASS (8 tests).

- [ ] **Step 5: Typecheck**

Run: `cd api && rtk tsc --noEmit`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
rtk git add src/modules/application/warehouse/warehouse.service.ts src/test/warehouse/warehouse.service.test.ts
rtk git commit -m "feat(warehouse): service layer (crud + soft-delete + restore + clean)"
```

---

### Task 4: Permissions + controller + routes + mount

**Files:**

- Modify: `src/lib/permissions.ts` (add `WAREHOUSE` group)
- Create: `src/modules/application/warehouse/warehouse.controller.ts`
- Create: `src/modules/application/warehouse/warehouse.route.ts`
- Modify: `src/modules/application/app.routes.ts` (import + mount `/warehouse`)
- Test: `src/test/warehouse/warehouse.routes.test.ts`

**Interfaces:**

- Consumes: service fns from Task 3; schemas from Task 2; `sendSuccess`, `getValidated`, `logActivity`, `requirePerm`, `validate`, `RequestUser`, `encryptAccess`, `getAllPermissions`, `TEST_SUPERADMIN_ID`, `TEST_STAFF_ID`, `app`.
- Produces: handlers `listHandler`, `detailHandler`, `createHandler`, `updateHandler`, `softDeleteHandler`, `restoreHandler`, `cleanHandler`; default-export `warehouseRoute`; perm keys `warehouse:read|create|update|delete|restore`; mounted base path `/api/app/warehouse`.

- [ ] **Step 1: Add the `WAREHOUSE` permission group**

In `src/lib/permissions.ts`, add after the `INVENTORY` group (inside `_PERMISSIONS`):

```ts
  WAREHOUSE: {
    READ:    { key: 'warehouse:read',    description: 'Lihat data gudang' },
    CREATE:  { key: 'warehouse:create',  description: 'Tambah gudang' },
    UPDATE:  { key: 'warehouse:update',  description: 'Edit gudang' },
    DELETE:  { key: 'warehouse:delete',  description: 'Soft-delete / clean gudang' },
    RESTORE: { key: 'warehouse:restore', description: 'Restore gudang dari trash' },
  },
```

- [ ] **Step 2: Write the failing integration test**

Create `src/test/warehouse/warehouse.routes.test.ts`:

```ts
import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { ResponseWarehouseSchema } from "../../modules/application/warehouse/warehouse.schema.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);

let superToken: string;
let noPermToken: string;

async function cleanup() {
    await prisma.warehouse.deleteMany({
        where: { name: { startsWith: "RT-WH-" } },
    });
}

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
    await cleanup();
});
afterAll(cleanup);

const auth = (t: string) => ({
    Authorization: `Bearer ${t}`,
    "Content-Type": "application/json",
});

describe("warehouse routes", () => {
    test("GET / without perm → 403", async () => {
        const res = await app.request("/api/app/warehouse", {
            headers: auth(noPermToken),
        });
        expect(res.status).toBe(403);
    });

    test("POST / creates → 201 and valid Response shape", async () => {
        const res = await app.request("/api/app/warehouse", {
            method: "POST",
            headers: auth(superToken),
            body: JSON.stringify({
                name: "RT-WH-Jakarta",
                type: ["RAW_MATERIAL"],
            }),
        });
        expect(res.status).toBe(201);
        const body = await res.json();
        expect(ResponseWarehouseSchema.safeParse(body.data).success).toBe(true);
    });

    test("GET /:slug → 200; unknown → 404", async () => {
        const ok = await app.request("/api/app/warehouse/rt-wh-jakarta", {
            headers: auth(superToken),
        });
        expect(ok.status).toBe(200);
        const miss = await app.request("/api/app/warehouse/does-not-exist", {
            headers: auth(superToken),
        });
        expect(miss.status).toBe(404);
    });

    test("PUT /:slug updates → 200", async () => {
        const res = await app.request("/api/app/warehouse/rt-wh-jakarta", {
            method: "PUT",
            headers: auth(superToken),
            body: JSON.stringify({ name: "RT-WH-Jakarta Pusat" }),
        });
        expect(res.status).toBe(200);
    });

    test("DELETE /:slug soft-deletes → 200, then PATCH /restore/:slug → 200, then DELETE /clean → 200", async () => {
        const del = await app.request("/api/app/warehouse/rt-wh-jakarta", {
            method: "DELETE",
            headers: auth(superToken),
        });
        expect(del.status).toBe(200);

        const restore = await app.request(
            "/api/app/warehouse/restore/rt-wh-jakarta",
            {
                method: "PATCH",
                headers: auth(superToken),
            },
        );
        expect(restore.status).toBe(200);

        // soft-delete again so /clean has something to purge
        await app.request("/api/app/warehouse/rt-wh-jakarta", {
            method: "DELETE",
            headers: auth(superToken),
        });
        const clean = await app.request("/api/app/warehouse/clean", {
            method: "DELETE",
            headers: auth(superToken),
        });
        expect(clean.status).toBe(200);
    });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `cd api && bun test src/test/warehouse/warehouse.routes.test.ts`
Expected: FAIL — cannot resolve `warehouse.controller`/route not mounted (404 on POST).

- [ ] **Step 4: Write the controller**

Create `src/modules/application/warehouse/warehouse.controller.ts`:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../lib/api.response.js";
import { getValidated } from "../../../lib/validator.js";
import { logActivity } from "../../../lib/activity-logger.js";
import * as warehouseService from "./warehouse.service.js";
import type {
    RequestWarehouseDTO,
    QueryWarehouseDTO,
    ParamWarehouseDTO,
} from "./warehouse.schema.js";
import type { RequestUser } from "../../../types/index.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryWarehouseDTO>(c, "query");
    return sendSuccess(c, await warehouseService.list(query), 200);
};

export const detailHandler = async (c: Context) => {
    const { slug } = getValidated<ParamWarehouseDTO>(c, "param");
    return sendSuccess(c, await warehouseService.detail(slug), 200);
};

export const createHandler = async (c: Context) => {
    const body = getValidated<RequestWarehouseDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await warehouseService.create(body, actorEmail);
    await logActivity(c, "CREATE", `Warehouse: ${data.name}`);
    return sendSuccess(c, data, 201);
};

export const updateHandler = async (c: Context) => {
    const { slug } = getValidated<ParamWarehouseDTO>(c, "param");
    const body = getValidated<Partial<RequestWarehouseDTO>>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await warehouseService.update(slug, body, actorEmail);
    await logActivity(c, "UPDATE", `Warehouse #${slug}: ${data.name}`);
    return sendSuccess(c, data, 200);
};

export const softDeleteHandler = async (c: Context) => {
    const { slug } = getValidated<ParamWarehouseDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await warehouseService.softDelete(slug, actorEmail);
    await logActivity(c, "DELETE", `Soft-delete Warehouse #${slug}`);
    return sendSuccess(c, data, 200);
};

export const restoreHandler = async (c: Context) => {
    const { slug } = getValidated<ParamWarehouseDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await warehouseService.restore(slug, actorEmail);
    await logActivity(c, "UPDATE", `Restore Warehouse #${slug}`);
    return sendSuccess(c, data, 200);
};

export const cleanHandler = async (c: Context) => {
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await warehouseService.clean(actorEmail);
    await logActivity(c, "CLEAN", "Warehouse");
    return sendSuccess(c, data, 200);
};
```

- [ ] **Step 5: Write the route**

Create `src/modules/application/warehouse/warehouse.route.ts`:

```ts
import { Hono } from "hono";
import { requirePerm } from "../../../middleware/permission.js";
import { validate } from "../../../lib/validator.js";
import {
    RequestWarehouseSchema,
    QueryWarehouseSchema,
    ParamWarehouseSchema,
} from "./warehouse.schema.js";
import {
    listHandler,
    detailHandler,
    createHandler,
    updateHandler,
    softDeleteHandler,
    restoreHandler,
    cleanHandler,
} from "./warehouse.controller.js";
import type { RequestUser } from "../../../types/index.js";

const warehouseRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Specific paths — MUST come before /:slug
warehouseRoute.delete("/clean", requirePerm("warehouse:delete"), cleanHandler);

warehouseRoute.patch(
    "/restore/:slug",
    requirePerm("warehouse:restore"),
    validate("param", ParamWarehouseSchema),
    restoreHandler,
);

// Collection routes
warehouseRoute.get(
    "/",
    requirePerm("warehouse:read"),
    validate("query", QueryWarehouseSchema),
    listHandler,
);

warehouseRoute.post(
    "/",
    requirePerm("warehouse:create"),
    validate("json", RequestWarehouseSchema),
    createHandler,
);

// Resource routes — /:slug last
warehouseRoute.put(
    "/:slug",
    requirePerm("warehouse:update"),
    validate("param", ParamWarehouseSchema),
    validate("json", RequestWarehouseSchema.partial()),
    updateHandler,
);

warehouseRoute.get(
    "/:slug",
    requirePerm("warehouse:read"),
    validate("param", ParamWarehouseSchema),
    detailHandler,
);

warehouseRoute.delete(
    "/:slug",
    requirePerm("warehouse:delete"),
    validate("param", ParamWarehouseSchema),
    softDeleteHandler,
);

export default warehouseRoute;
```

- [ ] **Step 6: Mount in `app.routes.ts`**

In `src/modules/application/app.routes.ts`, add the import next to the other route imports:

```ts
import warehouseRoute from "./warehouse/warehouse.route.js";
```

and the mount after `appRoutes.route("/suppliers", supplierRoute);`:

```ts
appRoutes.route("/warehouse", warehouseRoute);
```

- [ ] **Step 7: Run test to verify it passes**

Run: `cd api && bun test src/test/warehouse/warehouse.routes.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 8: Full typecheck + full warehouse suite**

Run: `cd api && rtk tsc --noEmit && bun test src/test/warehouse`
Expected: no type errors; all warehouse tests pass.

- [ ] **Step 9: Commit**

```bash
rtk git add src/lib/permissions.ts src/modules/application/warehouse/warehouse.controller.ts src/modules/application/warehouse/warehouse.route.ts src/modules/application/app.routes.ts src/test/warehouse/warehouse.routes.test.ts
rtk git commit -m "feat(warehouse): permissions + controller + routes + mount"
```

---

## Self-Review

**Spec coverage:**

- §2 model + indexes + trigram → Task 1 ✅
- §3 schema (4 pairs, z.input/z.infer) → Task 2 ✅
- §4 service (list GetPagination/PaginatedResponse, detail, create+slug loop, update write-once, softDelete/restore/clean, single-mutation try/catch) → Task 3 ✅
- §5 controller (thin, logActivity, sendSuccess, actorEmail) + routes (requirePerm, validate, order, default export) + permissions + mount → Task 4 ✅
- §6 error catalog (NotFoundError/BadRequestError, P2002→400) → Tasks 3/4 ✅
- §7 testing (unit + race + integration + Paseto TEST\_\* tokens) → Tasks 2/3/4 ✅
- §8 SOP compliance → carried into Global Constraints ✅

**Placeholder scan:** none — every step has full code/commands.

**Type consistency:** `RequestWarehouseDTO`/`ResponseWarehouseDTO`/`QueryWarehouseDTO`/`ParamWarehouseDTO`, `WarehouseType`, service signatures (`{ deleted }`/`{ restored }`/`{ deleted: number }`), handler names, and perm keys match across Tasks 2→3→4.

**Note on divergence from spec §4 table:** `softDelete`/`restore` return `{ deleted }`/`{ restored }` (mirrors RM neighbor), not the full `ResponseWarehouseDTO` the spec table implied. Controller wraps whatever the service returns via `sendSuccess`; FE contract unaffected for those two actions (they trigger a list refetch). Intentional — lighter payload, neighbor-consistent.
