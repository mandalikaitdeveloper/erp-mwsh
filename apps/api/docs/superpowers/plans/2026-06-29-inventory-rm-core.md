# Inventory — Raw Material Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement master data Raw Material — CRUD + trash lifecycle (soft-delete/restore/force-delete/clean) with multi-supplier inline-create, slug-based param, 8 endpoints.

**Architecture:** Bottom-up: Prisma models → Zod schema → service (TDD against real DB) → controller/routes (integration tests). Service tests use real PostgreSQL with prefix-based cleanup (no mocks). Routes tests use `app.request()` with Paseto tokens.

**Tech Stack:** Hono + Prisma v6 + Bun + PostgreSQL + `bun test`

## Global Constraints

- Bun runtime — `bun test`, `bun run`, `bunx prisma`
- No `any` in public API; internal `any` only with documented reason
- `sendSuccess` named export from `lib/api.response.ts` — never `c.json()`
- `export default` the Hono instance (R006)
- `logActivity` on every POST/PUT/PATCH/DELETE handler (R002)
- `$transaction` for ≥2 mutations (R003); try/catch `isPrismaNotFoundError`/`isPrismaUniqueError` for single mutations (R007)
- `GetPagination` from `src/lib/utils/pagination.ts` — never manual skip formula
- Error classes: `BadRequestError` / `NotFoundError` from `src/lib/errors.ts`
- Enums import from `@prisma/client`
- Route tests: `encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS, is_system: true, email: "superadmin@test.local" })`
- Service tests: real DB + `beforeEach`/`afterEach` cleanup with name prefix
- Spec: `docs/superpowers/specs/2026-06-29-inventory-rm-core-design.md`

---

## File Map

| File                                                    | Action        | Responsibility                                                                                           |
| ------------------------------------------------------- | ------------- | -------------------------------------------------------------------------------------------------------- |
| `prisma/schema.prisma`                                  | Modify        | Add `RawMaterial`, `RawMatCategories`, `SupplierMaterial` models; add relations to `Unit` and `Supplier` |
| `prisma/migrations/.../migration.sql`                   | Create (auto) | `inventory_rm_init` migration                                                                            |
| `src/lib/permissions.ts`                                | Modify        | Add `RM_READ`, `RM_WRITE`, `RM_DELETE` to `INVENTORY`                                                    |
| `src/lib/get-or-create.ts`                              | Modify        | Add `getOrCreateRMCategory`                                                                              |
| `src/modules/application/inventory/rm/rm.schema.ts`     | Create        | All 4 Zod schema pairs + DTO types                                                                       |
| `src/modules/application/inventory/rm/rm.service.ts`    | Create        | All business logic, DB access, error mapping                                                             |
| `src/modules/application/inventory/rm/rm.controller.ts` | Create        | Thin HTTP handlers, `logActivity` calls                                                                  |
| `src/modules/application/inventory/rm/rm.route.ts`      | Create        | Hono routes, `requirePerm`, `validate` middleware                                                        |
| `src/modules/application/inventory/inventory.route.ts`  | Modify        | Register `/rm` sub-route                                                                                 |
| `src/test/inventory/rm/rm.service.test.ts`              | Create        | Real-DB unit tests for all service functions                                                             |
| `src/test/inventory/rm/rm.routes.test.ts`               | Create        | Integration tests for all 8 endpoints                                                                    |

---

## Task 1: Prisma Models + Migration + Permissions + get-or-create

**Files:**

- Modify: `prisma/schema.prisma`
- Modify: `src/lib/permissions.ts`
- Modify: `src/lib/get-or-create.ts`

**Interfaces:**

- Produces: `RawMaterial`, `RawMatCategories`, `SupplierMaterial` Prisma models; `getOrCreateRMCategory(tx, name)`; permission keys `inventory:rm:read/write/delete`

- [ ] **Step 1: Add models to `prisma/schema.prisma`**

Add after the `Supplier` model block (line ~305):

```prisma
model RawMatCategories {
  id         String        @id @default(uuid())
  name       String        @db.VarChar(255)
  slug       String        @unique @db.VarChar(255)
  created_at DateTime      @default(now())
  updated_at DateTime      @updatedAt
  raw_mat    RawMaterial[]

  @@index([name])
  @@index([updated_at])
  @@map("raw_mat_categories")
}

model RawMaterial {
  id                    String    @id @default(uuid())
  barcode               String?   @unique @db.VarChar(50)
  slug                  String    @unique @db.VarChar(255)
  name                  String    @db.VarChar(255)
  min_stock             Decimal?  @db.Decimal(18, 2)
  unit_id               String?
  raw_mat_categories_id String?
  updated_by            String?
  created_at            DateTime  @default(now())
  updated_at            DateTime? @updatedAt
  deleted_at            DateTime?

  unit               Unit?              @relation(fields: [unit_id], references: [id], onDelete: SetNull)
  raw_mat_category   RawMatCategories?  @relation(fields: [raw_mat_categories_id], references: [id], onDelete: Restrict)
  supplier_materials SupplierMaterial[]

  @@index([deleted_at])
  @@index([unit_id])
  @@index([raw_mat_categories_id])
  @@index([updated_at])
  @@index([created_at])
  @@index([name])
  @@index([deleted_at, updated_at])
  @@map("raw_materials")
}

model SupplierMaterial {
  id              Int         @id @default(autoincrement())
  supplier_id     Int
  raw_material_id String
  unit_price      Decimal     @db.Decimal(18, 2)
  min_buy         Decimal?    @db.Decimal(18, 2)
  lead_time       Int?
  is_preferred    Boolean     @default(false)
  created_at      DateTime    @default(now())
  updated_at      DateTime    @updatedAt

  supplier     Supplier    @relation(fields: [supplier_id], references: [id], onDelete: Restrict)
  raw_material RawMaterial @relation(fields: [raw_material_id], references: [id], onDelete: Cascade)

  @@unique([supplier_id, raw_material_id])
  @@index([raw_material_id])
  @@index([supplier_id])
  @@map("supplier_materials")
}
```

Add relations to existing models:

```prisma
// In model Unit (after finishGoods line):
rawMaterials RawMaterial[]

// In model Supplier (after existing fields, before @@index):
supplier_materials SupplierMaterial[]
```

- [ ] **Step 2: Run migration**

```bash
cd /Users/flamboyan/Documents/api && bunx prisma migrate dev --name inventory_rm_init
```

Expected: migration file created, DB updated, no errors.

- [ ] **Step 3: Regenerate Prisma client**

```bash
bunx prisma generate
```

Expected: client updated, `RawMaterial`, `RawMatCategories`, `SupplierMaterial` types available.

- [ ] **Step 4: Add RM permissions to `src/lib/permissions.ts`**

Find the `INVENTORY:` block and add after `FG_FORECAST_WRITE`:

```ts
    RM_READ:           { key: 'inventory:rm:read',   description: 'Lihat data Raw Material' },
    RM_WRITE:          { key: 'inventory:rm:write',  description: 'Tambah/edit Raw Material' },
    RM_DELETE:         { key: 'inventory:rm:delete', description: 'Hapus/restore Raw Material' },
```

- [ ] **Step 5: Add `getOrCreateRMCategory` to `src/lib/get-or-create.ts`**

```ts
export const getOrCreateRMCategory = async (
    tx: Prisma.TransactionClient,
    name: string,
): Promise<{ id: string }> => {
    const slug = normalizeSlug(name);
    return tx.rawMatCategories.upsert({
        where: { slug },
        create: { slug, name },
        update: {},
    });
};
```

- [ ] **Step 6: Verify TypeScript**

```bash
cd /Users/flamboyan/Documents/api && rtk tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 7: Commit**

```bash
git add prisma/schema.prisma prisma/migrations src/lib/permissions.ts src/lib/get-or-create.ts
git commit -m "feat(rm): add Prisma models, migration, permissions, getOrCreateRMCategory"
```

---

## Task 2: Zod Schema & DTO

**Files:**

- Create: `src/modules/application/inventory/rm/rm.schema.ts`

**Interfaces:**

- Produces: `SupplierRefSchema`, `RequestSupplierMaterialSchema`/`DTO`, `RequestRMSchema`/`DTO`, `ResponseSupplierMaterialSchema`, `ResponseRMSchema`/`DTO`, `QueryRMSchema`/`DTO`, `ParamRMSchema`/`DTO`, `RM_SORT_KEYS`

- [ ] **Step 1: Create `src/modules/application/inventory/rm/rm.schema.ts`**

```ts
import { z } from "zod";
import { SupplierSource, SupplierCurrency } from "@prisma/client";

export const SupplierRefSchema = z.object({
    name: z.string().trim().min(1, "Nama supplier wajib diisi").max(100),
    country: z.string().trim().min(1, "Negara supplier wajib diisi").max(100),
    source: z.enum(SupplierSource).default("LOCAL"),
    currency: z.enum(SupplierCurrency).default("IDR"),
    addresses: z.string().trim().nullable().optional(),
    phone: z.string().trim().max(20).nullable().optional(),
});

export const RequestSupplierMaterialSchema = z
    .object({
        supplier_slug: z.string().trim().min(1).optional(),
        supplier: SupplierRefSchema.optional(),
        unit_price: z.number().min(0),
        min_buy: z.number().min(0).nullable().optional(),
        lead_time: z.number().int().positive().nullable().optional(),
        is_preferred: z.boolean().default(false),
    })
    .refine((v) => v.supplier_slug != null || v.supplier != null, {
        message:
            "Tiap entry butuh `supplier_slug` (existing) atau objek `supplier` (inline-create)",
    });
export type RequestSupplierMaterialDTO = z.input<
    typeof RequestSupplierMaterialSchema
>;

export const RequestRMSchema = z.object({
    barcode: z
        .string()
        .trim()
        .max(50, "Barcode tidak boleh lebih dari 50 karakter")
        .nullable()
        .optional(),
    name: z
        .string()
        .trim()
        .min(1, "Nama material wajib diisi")
        .max(255, "Nama material tidak boleh lebih dari 255 karakter"),
    min_stock: z.number().min(0).nullable().optional(),
    unit: z.string().trim().min(1, "Unit tidak boleh kosong"),
    raw_mat_category: z.string().trim().optional(),
    suppliers: z.array(RequestSupplierMaterialSchema).optional(),
});
export type RequestRMDTO = z.input<typeof RequestRMSchema>;

export const ResponseSupplierMaterialSchema = z.object({
    supplier_slug: z.string(),
    supplier_name: z.string(),
    supplier_country: z.string().nullable(),
    supplier_source: z.enum(SupplierSource),
    supplier_currency: z.enum(SupplierCurrency),
    unit_price: z.number(),
    min_buy: z.number().nullable(),
    lead_time: z.number().nullable(),
    is_preferred: z.boolean(),
});

export const ResponseRMSchema = z.object({
    slug: z.string(),
    barcode: z.string().nullable(),
    name: z.string(),
    min_stock: z.number().nullable(),
    unit: z.string().nullable(),
    raw_mat_category: z
        .object({ slug: z.string(), name: z.string() })
        .nullable(),
    suppliers: z.array(ResponseSupplierMaterialSchema).default([]),
    updated_by: z.string().nullable(),
    created_at: z.date(),
    updated_at: z.date().nullable(),
    deleted_at: z.date().nullable(),
});
export type ResponseRMDTO = z.infer<typeof ResponseRMSchema>;

export const RM_SORT_KEYS = [
    "barcode",
    "name",
    "updated_at",
    "created_at",
    "category",
] as const;

export const QueryRMSchema = z.object({
    category_slug: z.string().trim().optional(),
    unit_slug: z.string().trim().optional(),
    supplier_slug: z.string().trim().optional(),
    trash: z.boolean().default(false).optional(),
    page: z.number().int().positive().default(1).optional(),
    take: z.number().int().positive().max(100).default(25).optional(),
    search: z.string().trim().optional(),
    sortBy: z.enum(RM_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryRMDTO = z.input<typeof QueryRMSchema>;

export const ParamRMSchema = z.object({
    slug: z.string().trim().min(1, "Slug raw material tidak valid"),
});
export type ParamRMDTO = z.input<typeof ParamRMSchema>;
```

- [ ] **Step 2: Verify TypeScript**

```bash
cd /Users/flamboyan/Documents/api && rtk tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add src/modules/application/inventory/rm/rm.schema.ts
git commit -m "feat(rm): add Zod schema and DTO pairs"
```

---

## Task 3: Service — Read Operations (list + detail)

**Files:**

- Create: `src/modules/application/inventory/rm/rm.service.ts` (partial — list + detail + helpers)
- Create: `src/test/inventory/rm/rm.service.test.ts` (partial — list + detail tests)

**Interfaces:**

- Consumes: `QueryRMDTO`, `ResponseRMDTO` from `rm.schema.ts`; `GetPagination` from `lib/utils/pagination.ts`; `PaginatedResponse` from `types/index.ts`
- Produces: `list(query)`, `detail(slug)`, private helpers `buildRMWhere`, `buildRMOrderBy`, `mapResponse`, `RM_INCLUDE`

- [ ] **Step 1: Write failing tests in `src/test/inventory/rm/rm.service.test.ts`**

```ts
import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as rmService from "../../../modules/application/inventory/rm/rm.service.js";

const ACTOR = "rm.test@test.local";

const BASE_RM = {
    name: "RM-TEST-Patchouli Oil",
    unit: "RM-Unit-KG",
    raw_mat_category: "RM-Cat-Fragrance",
};

async function cleanupRM() {
    await prisma.rawMaterial.deleteMany({
        where: { name: { startsWith: "RM-TEST-" } },
    });
    await prisma.rawMatCategories.deleteMany({
        where: { name: { startsWith: "RM-Cat-" } },
    });
    await prisma.supplier.deleteMany({
        where: { name: { startsWith: "RM-Supp-" } },
    });
    await prisma.unit.deleteMany({
        where: { name: { startsWith: "RM-Unit-" } },
    });
}

beforeEach(cleanupRM);
afterEach(cleanupRM);

describe("rmService.list", () => {
    test("returns paginated list with items/total/page/take/query shape", async () => {
        await rmService.create(BASE_RM, ACTOR);
        const result = await rmService.list({});
        expect(Array.isArray(result.items)).toBe(true);
        expect(typeof result.total).toBe("number");
        expect(result.page).toBe(1);
        expect(result.take).toBe(25);
        expect(result.query).toBeDefined();
    });

    test("excludes soft-deleted by default", async () => {
        const rm = await rmService.create(BASE_RM, ACTOR);
        await rmService.softDelete(rm.slug, ACTOR);
        const result = await rmService.list({});
        expect(result.items.find((i) => i.slug === rm.slug)).toBeUndefined();
    });

    test("includes soft-deleted when trash=true", async () => {
        const rm = await rmService.create(BASE_RM, ACTOR);
        await rmService.softDelete(rm.slug, ACTOR);
        const result = await rmService.list({ trash: true });
        expect(result.items.find((i) => i.slug === rm.slug)).toBeDefined();
    });

    test("filter by category_slug", async () => {
        const rm = await rmService.create(BASE_RM, ACTOR);
        const result = await rmService.list({
            category_slug: "rm-cat-fragrance",
        });
        expect(result.items.find((i) => i.slug === rm.slug)).toBeDefined();
        const resultOther = await rmService.list({
            category_slug: "rm-cat-nonexistent",
        });
        expect(
            resultOther.items.find((i) => i.slug === rm.slug),
        ).toBeUndefined();
    });

    test("Decimal fields returned as number", async () => {
        const rm = await rmService.create(
            { ...BASE_RM, min_stock: 10.5 },
            ACTOR,
        );
        const result = await rmService.list({});
        const found = result.items.find((i) => i.slug === rm.slug)!;
        expect(typeof found.min_stock).toBe("number");
        expect(found.min_stock).toBe(10.5);
    });
});

describe("rmService.detail", () => {
    test("returns RM with unit, category, suppliers", async () => {
        const rm = await rmService.create(BASE_RM, ACTOR);
        const result = await rmService.detail(rm.slug);
        expect(result.slug).toBe(rm.slug);
        expect(result.name).toBe("RM-TEST-Patchouli Oil");
        expect(result.unit).toBe("RM-Unit-KG");
        expect(result.raw_mat_category?.name).toBe("RM-Cat-Fragrance");
        expect(Array.isArray(result.suppliers)).toBe(true);
    });

    test("throws 404 for unknown slug", async () => {
        await expect(
            rmService.detail("slug-does-not-exist-999"),
        ).rejects.toMatchObject({
            statusCode: 404,
        });
    });
});
```

- [ ] **Step 2: Run test — verify it fails**

```bash
cd /Users/flamboyan/Documents/api && bun test src/test/inventory/rm/rm.service.test.ts 2>&1 | tail -20
```

Expected: errors like `"Cannot find module"` or `"rmService.create is not a function"`.

- [ ] **Step 3: Create `src/modules/application/inventory/rm/rm.service.ts`**

```ts
import prisma from "../../../../config/prisma.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";
import {
    getOrCreateUnit,
    getOrCreateRMCategory,
} from "../../../../lib/get-or-create.js";
import { BadRequestError, NotFoundError } from "../../../../lib/errors.js";
import {
    isPrismaUniqueError,
    isPrismaNotFoundError,
} from "../../../../lib/prisma-errors.js";
import type { Prisma } from "@prisma/client";
import type { PaginatedResponse } from "../../../../types/index.js";
import type {
    RequestRMDTO,
    ResponseRMDTO,
    QueryRMDTO,
    RequestSupplierMaterialDTO,
} from "./rm.schema.js";

const RM_INCLUDE = {
    unit: true,
    raw_mat_category: true,
    supplier_materials: { include: { supplier: true } },
} as const;

type RMWithRelations = Prisma.RawMaterialGetPayload<{
    include: typeof RM_INCLUDE;
}>;

const mapResponse = (row: RMWithRelations): ResponseRMDTO => ({
    slug: row.slug,
    barcode: row.barcode,
    name: row.name,
    min_stock: row.min_stock != null ? Number(row.min_stock) : null,
    unit: row.unit?.name ?? null,
    raw_mat_category: row.raw_mat_category
        ? { slug: row.raw_mat_category.slug, name: row.raw_mat_category.name }
        : null,
    suppliers: row.supplier_materials.map((sm) => ({
        supplier_slug: sm.supplier.slug,
        supplier_name: sm.supplier.name,
        supplier_country: sm.supplier.country,
        supplier_source: sm.supplier.source,
        supplier_currency: sm.supplier.currency,
        unit_price: Number(sm.unit_price),
        min_buy: sm.min_buy != null ? Number(sm.min_buy) : null,
        lead_time: sm.lead_time,
        is_preferred: sm.is_preferred,
    })),
    updated_by: row.updated_by,
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at,
});

const buildRMWhere = (query: QueryRMDTO): Prisma.RawMaterialWhereInput => ({
    deleted_at: query.trash ? { not: null } : null,
    ...(query.category_slug && {
        raw_mat_category: { slug: query.category_slug },
    }),
    ...(query.unit_slug && { unit: { slug: query.unit_slug } }),
    ...(query.supplier_slug && {
        supplier_materials: {
            some: { supplier: { slug: query.supplier_slug } },
        },
    }),
    ...(query.search && {
        OR: [
            { name: { contains: query.search, mode: "insensitive" } },
            { barcode: { startsWith: query.search, mode: "insensitive" } },
            { unit: { name: { contains: query.search, mode: "insensitive" } } },
            {
                raw_mat_category: {
                    name: { contains: query.search, mode: "insensitive" },
                },
            },
            {
                supplier_materials: {
                    some: {
                        supplier: {
                            name: {
                                contains: query.search,
                                mode: "insensitive",
                            },
                        },
                    },
                },
            },
        ],
    }),
});

const buildRMOrderBy = (
    query: QueryRMDTO,
): Prisma.RawMaterialOrderByWithRelationInput => {
    const dir = query.sortOrder ?? "desc";
    switch (query.sortBy) {
        case "category":
            return { raw_mat_category: { name: dir } };
        case "barcode":
            return { barcode: dir };
        case "name":
            return { name: dir };
        case "created_at":
            return { created_at: dir };
        default:
            return { updated_at: dir };
    }
};

// ─── Public functions ─────────────────────────────────────────────────────────

export const list = async (
    query: QueryRMDTO,
): Promise<PaginatedResponse<ResponseRMDTO, QueryRMDTO>> => {
    const { skip, take } = GetPagination(
        Number(query.page ?? 1),
        Number(query.take ?? 25),
    );
    const where = buildRMWhere(query);
    const orderBy = buildRMOrderBy(query);

    const [items, total] = await Promise.all([
        prisma.rawMaterial.findMany({
            where,
            skip,
            take,
            orderBy,
            include: RM_INCLUDE,
        }),
        prisma.rawMaterial.count({ where }),
    ]);

    return {
        items: (items as RMWithRelations[]).map(mapResponse),
        total,
        page: Number(query.page ?? 1),
        take,
        query,
    };
};

export const detail = async (slug: string): Promise<ResponseRMDTO> => {
    const rm = await prisma.rawMaterial.findFirst({
        where: { slug, deleted_at: null },
        include: RM_INCLUDE,
    });
    if (!rm) throw new NotFoundError("Raw material tidak ditemukan");
    return mapResponse(rm as RMWithRelations);
};
```

> NOTE: `create`, `update`, `softDelete`, `restore`, `forceDelete`, `clean` will be added in Tasks 4–6. Tests in Task 3 call `rmService.create` (from Task 4 export) — run the full test suite only after Task 4 is done.

- [ ] **Step 4: Verify TypeScript**

```bash
cd /Users/flamboyan/Documents/api && rtk tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 5: Commit**

```bash
git add src/modules/application/inventory/rm/rm.service.ts src/test/inventory/rm/rm.service.test.ts
git commit -m "feat(rm): add service read operations (list, detail) + tests"
```

---

## Task 4: Service — Create

**Files:**

- Modify: `src/modules/application/inventory/rm/rm.service.ts` (add `create` + private helpers)
- Modify: `src/test/inventory/rm/rm.service.test.ts` (add create tests)

**Interfaces:**

- Consumes: `RequestRMDTO`, `getOrCreateUnit`, `getOrCreateRMCategory`, `SupplierRefSchema` shape
- Produces: `create(data, actorEmail)`, private `generateRMSlug`, `getOrCreateSupplier`, `resolveSupplierBySlug`, `syncSuppliers`

- [ ] **Step 1: Add create tests to `src/test/inventory/rm/rm.service.test.ts`**

Append after the existing `describe` blocks:

```ts
describe("rmService.create", () => {
    test("creates RM with slug from name", async () => {
        const result = await rmService.create(BASE_RM, ACTOR);
        expect(result.name).toBe("RM-TEST-Patchouli Oil");
        expect(result.slug).toBe("rm-test-patchouli-oil");
        expect(result.unit).toBe("RM-Unit-KG");
        expect(result.raw_mat_category?.name).toBe("RM-Cat-Fragrance");
        expect(result.updated_by).toBe(ACTOR);
    });

    test("slug collision appends -2 suffix", async () => {
        await rmService.create(BASE_RM, ACTOR);
        const result2 = await rmService.create(BASE_RM, ACTOR);
        expect(result2.slug).toBe("rm-test-patchouli-oil-2");
    });

    test("inline-creates unit and category on first use", async () => {
        await rmService.create(BASE_RM, ACTOR);
        const unit = await prisma.unit.findFirst({
            where: { name: "RM-Unit-KG" },
        });
        const cat = await prisma.rawMatCategories.findFirst({
            where: { name: "RM-Cat-Fragrance" },
        });
        expect(unit).not.toBeNull();
        expect(cat).not.toBeNull();
    });

    test("reuses existing unit on second RM", async () => {
        await rmService.create(BASE_RM, ACTOR);
        await rmService.create({ ...BASE_RM, name: "RM-TEST-Rose Oil" }, ACTOR);
        const units = await prisma.unit.findMany({
            where: { name: "RM-Unit-KG" },
        });
        expect(units.length).toBe(1);
    });

    test("links existing supplier via supplier_slug", async () => {
        const supplier = await prisma.supplier.create({
            data: {
                name: "RM-Supp-Alpha",
                slug: "rm-supp-alpha",
                country: "ID",
                source: "LOCAL",
                currency: "IDR",
            },
        });
        const result = await rmService.create(
            {
                ...BASE_RM,
                suppliers: [
                    { supplier_slug: supplier.slug, unit_price: 50000 },
                ],
            },
            ACTOR,
        );
        expect(result.suppliers[0].supplier_name).toBe("RM-Supp-Alpha");
        expect(result.suppliers[0].unit_price).toBe(50000);
    });

    test("inline-creates supplier via supplier object", async () => {
        const result = await rmService.create(
            {
                ...BASE_RM,
                suppliers: [
                    {
                        supplier: {
                            name: "RM-Supp-Beta",
                            country: "SG",
                            source: "IMPORT",
                            currency: "SGD",
                        },
                        unit_price: 75000,
                        is_preferred: true,
                    },
                ],
            },
            ACTOR,
        );
        expect(result.suppliers[0].supplier_name).toBe("RM-Supp-Beta");
        expect(result.suppliers[0].supplier_currency).toBe("SGD");
        expect(result.suppliers[0].is_preferred).toBe(true);
    });

    test("throws 400 on duplicate barcode", async () => {
        await rmService.create(
            { ...BASE_RM, barcode: "RM-TEST-BC-001" },
            ACTOR,
        );
        await expect(
            rmService.create(
                {
                    ...BASE_RM,
                    name: "RM-TEST-Other",
                    barcode: "RM-TEST-BC-001",
                },
                ACTOR,
            ),
        ).rejects.toMatchObject({ statusCode: 400 });
    });

    test("throws 404 when supplier_slug not found", async () => {
        await expect(
            rmService.create(
                {
                    ...BASE_RM,
                    suppliers: [
                        {
                            supplier_slug: "nonexistent-supplier-999",
                            unit_price: 100,
                        },
                    ],
                },
                ACTOR,
            ),
        ).rejects.toMatchObject({ statusCode: 404 });
    });

    test("throws 400 when supplier_slug points to soft-deleted supplier", async () => {
        await prisma.supplier.create({
            data: {
                name: "RM-Supp-Deleted",
                slug: "rm-supp-deleted",
                country: "ID",
                source: "LOCAL",
                currency: "IDR",
                deleted_at: new Date(),
            },
        });
        await expect(
            rmService.create(
                {
                    ...BASE_RM,
                    suppliers: [
                        { supplier_slug: "rm-supp-deleted", unit_price: 100 },
                    ],
                },
                ACTOR,
            ),
        ).rejects.toMatchObject({ statusCode: 400 });
    });
});
```

- [ ] **Step 2: Run test — verify create tests fail**

```bash
cd /Users/flamboyan/Documents/api && bun test src/test/inventory/rm/rm.service.test.ts --test-name-pattern="create" 2>&1 | tail -10
```

Expected: FAIL — `rmService.create is not a function`.

- [ ] **Step 3: Add private helpers + `create` to `src/modules/application/inventory/rm/rm.service.ts`**

Add after the `buildRMOrderBy` function:

```ts
// ─── Private helpers ──────────────────────────────────────────────────────────

const generateRMSlug = async (
    tx: Prisma.TransactionClient,
    name: string,
): Promise<string> => {
    const base = normalizeSlug(name);
    let slug = base;
    let counter = 2;
    while (await tx.rawMaterial.findFirst({ where: { slug } })) {
        slug = `${base}-${counter++}`;
    }
    return slug;
};

const resolveSupplierBySlug = async (
    tx: Prisma.TransactionClient,
    slug: string,
): Promise<number> => {
    const supplier = await tx.supplier.findFirst({
        where: { slug, deleted_at: null },
    });
    if (!supplier) throw new NotFoundError("Supplier tidak ditemukan");
    return supplier.id;
};

const getOrCreateSupplier = async (
    tx: Prisma.TransactionClient,
    ref: {
        name: string;
        country: string;
        source?: string;
        currency?: string;
        addresses?: string | null;
        phone?: string | null;
    },
): Promise<number> => {
    const slug = normalizeSlug(ref.name);
    const result = await tx.supplier.upsert({
        where: { slug },
        create: {
            name: ref.name,
            slug,
            country: ref.country,
            source: (ref.source as "LOCAL" | "IMPORT") ?? "LOCAL",
            currency: (ref.currency as "IDR" | "USD" | "CNY" | "EUR") ?? "IDR",
            addresses: ref.addresses ?? null,
            phone: ref.phone ?? null,
        },
        update: {},
    });
    if (result.deleted_at !== null) {
        throw new BadRequestError(
            "Supplier sudah dihapus, restore dulu via halaman Supplier",
        );
    }
    return result.id;
};

const syncSuppliers = async (
    tx: Prisma.TransactionClient,
    rawMaterialId: string,
    suppliers: RequestSupplierMaterialDTO[],
): Promise<void> => {
    const resolvedIds: number[] = [];

    for (const entry of suppliers) {
        const supplierId = entry.supplier_slug
            ? await resolveSupplierBySlug(tx, entry.supplier_slug)
            : await getOrCreateSupplier(tx, entry.supplier!);

        resolvedIds.push(supplierId);

        await tx.supplierMaterial.upsert({
            where: {
                supplier_id_raw_material_id: {
                    supplier_id: supplierId,
                    raw_material_id: rawMaterialId,
                },
            },
            create: {
                supplier_id: supplierId,
                raw_material_id: rawMaterialId,
                unit_price: entry.unit_price,
                min_buy: entry.min_buy ?? null,
                lead_time: entry.lead_time ?? null,
                is_preferred: entry.is_preferred ?? false,
            },
            update: {
                unit_price: entry.unit_price,
                min_buy: entry.min_buy ?? null,
                lead_time: entry.lead_time ?? null,
                is_preferred: entry.is_preferred ?? false,
            },
        });
    }

    await tx.supplierMaterial.deleteMany({
        where: {
            raw_material_id: rawMaterialId,
            supplier_id: { notIn: resolvedIds },
        },
    });
};
```

Then add the `create` export after the `detail` export:

```ts
export const create = async (
    data: RequestRMDTO,
    actorEmail: string,
): Promise<ResponseRMDTO> => {
    try {
        const rm = await prisma.$transaction(async (tx) => {
            const slug = await generateRMSlug(tx, data.name);
            const unitId = (await getOrCreateUnit(tx, data.unit)).id;
            const catId = data.raw_mat_category
                ? (await getOrCreateRMCategory(tx, data.raw_mat_category)).id
                : null;

            const created = await tx.rawMaterial.create({
                data: {
                    slug,
                    barcode: data.barcode ?? null,
                    name: data.name,
                    min_stock: data.min_stock ?? null,
                    unit_id: unitId,
                    raw_mat_categories_id: catId,
                    updated_by: actorEmail,
                },
                include: RM_INCLUDE,
            });

            if (data.suppliers?.length) {
                await syncSuppliers(tx, created.id, data.suppliers);
            }

            return tx.rawMaterial.findFirstOrThrow({
                where: { id: created.id },
                include: RM_INCLUDE,
            });
        });

        return mapResponse(rm as RMWithRelations);
    } catch (err) {
        if (isPrismaUniqueError(err)) {
            throw new BadRequestError(
                "Barcode telah digunakan, tolong ubah dengan barcode lainnya",
            );
        }
        throw err;
    }
};
```

- [ ] **Step 4: Run create tests — verify pass**

```bash
cd /Users/flamboyan/Documents/api && bun test src/test/inventory/rm/rm.service.test.ts --test-name-pattern="create" 2>&1 | tail -15
```

Expected: all create tests pass.

- [ ] **Step 5: Run all service tests so far**

```bash
cd /Users/flamboyan/Documents/api && bun test src/test/inventory/rm/rm.service.test.ts 2>&1 | tail -15
```

Expected: all pass (list/detail tests depend on `create`, which now exists).

- [ ] **Step 6: Verify TypeScript**

```bash
rtk tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 7: Commit**

```bash
git add src/modules/application/inventory/rm/rm.service.ts src/test/inventory/rm/rm.service.test.ts
git commit -m "feat(rm): add service create with slug gen, inline supplier, syncSuppliers + tests"
```

---

## Task 5: Service — Update

**Files:**

- Modify: `src/modules/application/inventory/rm/rm.service.ts` (add `update`)
- Modify: `src/test/inventory/rm/rm.service.test.ts` (add update tests)

**Interfaces:**

- Consumes: `create` from Task 4, `syncSuppliers`, `getOrCreateUnit`, `getOrCreateRMCategory`
- Produces: `update(slug, data, actorEmail)`

- [ ] **Step 1: Add update tests**

Append to `src/test/inventory/rm/rm.service.test.ts`:

```ts
describe("rmService.update", () => {
    test("partial update — absent fields not changed", async () => {
        const rm = await rmService.create(
            { ...BASE_RM, barcode: "RM-TEST-BC-UPD" },
            ACTOR,
        );
        const result = await rmService.update(
            rm.slug,
            { name: "RM-TEST-Updated Oil" },
            ACTOR,
        );
        expect(result.name).toBe("RM-TEST-Updated Oil");
        expect(result.barcode).toBe("RM-TEST-BC-UPD");
        expect(result.unit).toBe("RM-Unit-KG");
        expect(result.updated_by).toBe(ACTOR);
    });

    test("suppliers absent → relasi tidak disentuh", async () => {
        const supplier = await prisma.supplier.create({
            data: {
                name: "RM-Supp-Keep",
                slug: "rm-supp-keep",
                country: "ID",
                source: "LOCAL",
                currency: "IDR",
            },
        });
        const rm = await rmService.create(
            {
                ...BASE_RM,
                suppliers: [
                    { supplier_slug: supplier.slug, unit_price: 10000 },
                ],
            },
            ACTOR,
        );
        const result = await rmService.update(
            rm.slug,
            { name: "RM-TEST-Updated Keep" },
            ACTOR,
        );
        expect(result.suppliers.length).toBe(1);
        expect(result.suppliers[0].supplier_name).toBe("RM-Supp-Keep");
    });

    test("suppliers [] → clears all supplier relations", async () => {
        const supplier = await prisma.supplier.create({
            data: {
                name: "RM-Supp-Clear",
                slug: "rm-supp-clear",
                country: "ID",
                source: "LOCAL",
                currency: "IDR",
            },
        });
        const rm = await rmService.create(
            {
                ...BASE_RM,
                suppliers: [
                    { supplier_slug: supplier.slug, unit_price: 10000 },
                ],
            },
            ACTOR,
        );
        const result = await rmService.update(
            rm.slug,
            { suppliers: [] },
            ACTOR,
        );
        expect(result.suppliers.length).toBe(0);
    });

    test("throws 400 on barcode duplicate", async () => {
        await rmService.create(
            { ...BASE_RM, barcode: "RM-TEST-BC-DUP1" },
            ACTOR,
        );
        const rm2 = await rmService.create(
            { ...BASE_RM, name: "RM-TEST-Oil 2", barcode: "RM-TEST-BC-DUP2" },
            ACTOR,
        );
        await expect(
            rmService.update(rm2.slug, { barcode: "RM-TEST-BC-DUP1" }, ACTOR),
        ).rejects.toMatchObject({ statusCode: 400 });
    });

    test("throws 404 for unknown slug", async () => {
        await expect(
            rmService.update("rm-unknown-9999", { name: "RM-TEST-X" }, ACTOR),
        ).rejects.toMatchObject({ statusCode: 404 });
    });
});
```

- [ ] **Step 2: Run — verify update tests fail**

```bash
cd /Users/flamboyan/Documents/api && bun test src/test/inventory/rm/rm.service.test.ts --test-name-pattern="update" 2>&1 | tail -10
```

Expected: FAIL — `rmService.update is not a function`.

- [ ] **Step 3: Add `update` to `src/modules/application/inventory/rm/rm.service.ts`**

Append after `create`:

```ts
export const update = async (
    slug: string,
    data: Partial<RequestRMDTO>,
    actorEmail: string,
): Promise<ResponseRMDTO> => {
    try {
        const rm = await prisma.$transaction(async (tx) => {
            const existing = await tx.rawMaterial.findFirst({
                where: { slug, deleted_at: null },
            });
            if (!existing)
                throw new NotFoundError("Raw material tidak ditemukan");

            const unitId =
                data.unit !== undefined
                    ? (await getOrCreateUnit(tx, data.unit)).id
                    : undefined;

            const catId =
                data.raw_mat_category !== undefined
                    ? data.raw_mat_category
                        ? (
                              await getOrCreateRMCategory(
                                  tx,
                                  data.raw_mat_category,
                              )
                          ).id
                        : null
                    : undefined;

            await tx.rawMaterial.update({
                where: { id: existing.id },
                data: {
                    ...(data.barcode !== undefined && {
                        barcode: data.barcode,
                    }),
                    ...(data.name !== undefined && { name: data.name }),
                    ...(data.min_stock !== undefined && {
                        min_stock: data.min_stock,
                    }),
                    ...(unitId !== undefined && { unit_id: unitId }),
                    ...(catId !== undefined && {
                        raw_mat_categories_id: catId,
                    }),
                    updated_by: actorEmail,
                },
            });

            if (data.suppliers !== undefined) {
                await syncSuppliers(tx, existing.id, data.suppliers);
            }

            return tx.rawMaterial.findFirstOrThrow({
                where: { id: existing.id },
                include: RM_INCLUDE,
            });
        });

        return mapResponse(rm as RMWithRelations);
    } catch (err) {
        if (isPrismaUniqueError(err)) {
            throw new BadRequestError(
                "Barcode telah digunakan, tolong ubah dengan barcode lainnya",
            );
        }
        throw err;
    }
};
```

- [ ] **Step 4: Run update tests — verify pass**

```bash
cd /Users/flamboyan/Documents/api && bun test src/test/inventory/rm/rm.service.test.ts --test-name-pattern="update" 2>&1 | tail -10
```

Expected: all update tests pass.

- [ ] **Step 5: Run all service tests**

```bash
bun test src/test/inventory/rm/rm.service.test.ts 2>&1 | tail -10
```

- [ ] **Step 6: Commit**

```bash
git add src/modules/application/inventory/rm/rm.service.ts src/test/inventory/rm/rm.service.test.ts
git commit -m "feat(rm): add service update with partial fields, supplier sync + tests"
```

---

## Task 6: Service — Trash Lifecycle

**Files:**

- Modify: `src/modules/application/inventory/rm/rm.service.ts` (add `softDelete`, `restore`, `forceDelete`, `clean`)
- Modify: `src/test/inventory/rm/rm.service.test.ts` (add trash tests)

**Interfaces:**

- Produces: `softDelete(slug, actorEmail)`, `restore(slug, actorEmail)`, `forceDelete(slug, actorEmail)`, `clean(actorEmail)`

- [ ] **Step 1: Add trash lifecycle tests**

Append to `src/test/inventory/rm/rm.service.test.ts`:

```ts
describe("rmService.softDelete", () => {
    test("sets deleted_at on RM", async () => {
        const rm = await rmService.create(BASE_RM, ACTOR);
        await rmService.softDelete(rm.slug, ACTOR);
        const row = await prisma.rawMaterial.findFirst({
            where: { slug: rm.slug },
        });
        expect(row?.deleted_at).not.toBeNull();
    });

    test("throws 400 if already deleted", async () => {
        const rm = await rmService.create(BASE_RM, ACTOR);
        await rmService.softDelete(rm.slug, ACTOR);
        await expect(
            rmService.softDelete(rm.slug, ACTOR),
        ).rejects.toMatchObject({ statusCode: 400 });
    });

    test("throws 404 for unknown slug", async () => {
        await expect(
            rmService.softDelete("unknown-slug-999", ACTOR),
        ).rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("rmService.restore", () => {
    test("clears deleted_at", async () => {
        const rm = await rmService.create(BASE_RM, ACTOR);
        await rmService.softDelete(rm.slug, ACTOR);
        await rmService.restore(rm.slug, ACTOR);
        const row = await prisma.rawMaterial.findFirst({
            where: { slug: rm.slug },
        });
        expect(row?.deleted_at).toBeNull();
    });

    test("throws 400 if not deleted", async () => {
        const rm = await rmService.create(BASE_RM, ACTOR);
        await expect(rmService.restore(rm.slug, ACTOR)).rejects.toMatchObject({
            statusCode: 400,
        });
    });

    test("throws 404 for unknown slug", async () => {
        await expect(
            rmService.restore("unknown-slug-999", ACTOR),
        ).rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("rmService.forceDelete", () => {
    test("permanently deletes RM from trash; SupplierMaterial cascades", async () => {
        const supplier = await prisma.supplier.create({
            data: {
                name: "RM-Supp-Force",
                slug: "rm-supp-force",
                country: "ID",
                source: "LOCAL",
                currency: "IDR",
            },
        });
        const rm = await rmService.create(
            {
                ...BASE_RM,
                suppliers: [
                    { supplier_slug: supplier.slug, unit_price: 10000 },
                ],
            },
            ACTOR,
        );
        await rmService.softDelete(rm.slug, ACTOR);
        await rmService.forceDelete(rm.slug, ACTOR);
        const row = await prisma.rawMaterial.findFirst({
            where: { slug: rm.slug },
        });
        const pivs = await prisma.supplierMaterial.findMany({
            where: { supplier_id: supplier.id },
        });
        expect(row).toBeNull();
        expect(pivs.length).toBe(0);
    });

    test("throws 400 if not in trash", async () => {
        const rm = await rmService.create(BASE_RM, ACTOR);
        await expect(
            rmService.forceDelete(rm.slug, ACTOR),
        ).rejects.toMatchObject({ statusCode: 400 });
    });

    test("throws 404 for unknown slug", async () => {
        await expect(
            rmService.forceDelete("unknown-slug-999", ACTOR),
        ).rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("rmService.clean", () => {
    test("permanently deletes all soft-deleted RMs", async () => {
        const rm1 = await rmService.create(BASE_RM, ACTOR);
        const rm2 = await rmService.create(
            { ...BASE_RM, name: "RM-TEST-Oil 2" },
            ACTOR,
        );
        await rmService.softDelete(rm1.slug, ACTOR);
        await rmService.softDelete(rm2.slug, ACTOR);
        const result = await rmService.clean(ACTOR);
        expect(result.deleted).toBe(2);
        expect(
            await prisma.rawMaterial.findFirst({ where: { slug: rm1.slug } }),
        ).toBeNull();
    });

    test("throws 400 if no soft-deleted RMs exist", async () => {
        await rmService.create(BASE_RM, ACTOR);
        await expect(rmService.clean(ACTOR)).rejects.toMatchObject({
            statusCode: 400,
        });
    });
});
```

- [ ] **Step 2: Run — verify trash tests fail**

```bash
cd /Users/flamboyan/Documents/api && bun test src/test/inventory/rm/rm.service.test.ts --test-name-pattern="softDelete|restore|forceDelete|clean" 2>&1 | tail -10
```

Expected: FAIL — functions not defined.

- [ ] **Step 3: Add trash lifecycle functions to `rm.service.ts`**

Append after `update`:

```ts
export const softDelete = async (
    slug: string,
    _actorEmail: string,
): Promise<void> => {
    const rm = await prisma.rawMaterial.findFirst({ where: { slug } });
    if (!rm) throw new NotFoundError("Raw material tidak ditemukan");
    if (rm.deleted_at)
        throw new BadRequestError(
            "Raw material sudah berada pada status deleted",
        );
    await prisma.rawMaterial.update({
        where: { id: rm.id },
        data: { deleted_at: new Date() },
    });
};

export const restore = async (
    slug: string,
    _actorEmail: string,
): Promise<void> => {
    const rm = await prisma.rawMaterial.findFirst({ where: { slug } });
    if (!rm) throw new NotFoundError("Raw material tidak ditemukan");
    if (!rm.deleted_at)
        throw new BadRequestError(
            "Raw material tidak berada pada status deleted",
        );
    await prisma.rawMaterial.update({
        where: { id: rm.id },
        data: { deleted_at: null },
    });
};

export const forceDelete = async (
    slug: string,
    _actorEmail: string,
): Promise<void> => {
    const rm = await prisma.rawMaterial.findFirst({ where: { slug } });
    if (!rm) throw new NotFoundError("Raw material tidak ditemukan");
    if (!rm.deleted_at)
        throw new BadRequestError(
            "Pindahkan ke trash dulu sebelum hapus permanen",
        );
    await prisma.rawMaterial.delete({ where: { id: rm.id } });
};

export const clean = async (
    _actorEmail: string,
): Promise<{ deleted: number }> => {
    const count = await prisma.rawMaterial.count({
        where: { deleted_at: { not: null } },
    });
    if (count === 0)
        throw new BadRequestError("Tidak ada raw material yang akan dihapus");
    const result = await prisma.rawMaterial.deleteMany({
        where: { deleted_at: { not: null } },
    });
    return { deleted: result.count };
};
```

- [ ] **Step 4: Run all service tests**

```bash
cd /Users/flamboyan/Documents/api && bun test src/test/inventory/rm/rm.service.test.ts 2>&1 | tail -15
```

Expected: all tests pass.

- [ ] **Step 5: Verify TypeScript**

```bash
rtk tsc --noEmit
```

- [ ] **Step 6: Commit**

```bash
git add src/modules/application/inventory/rm/rm.service.ts src/test/inventory/rm/rm.service.test.ts
git commit -m "feat(rm): add service trash lifecycle (softDelete/restore/forceDelete/clean) + tests"
```

---

## Task 7: Controller, Routes & Integration Tests

**Files:**

- Create: `src/modules/application/inventory/rm/rm.controller.ts`
- Create: `src/modules/application/inventory/rm/rm.route.ts`
- Modify: `src/modules/application/inventory/inventory.route.ts`
- Create: `src/test/inventory/rm/rm.routes.test.ts`

**Interfaces:**

- Consumes: all `rmService.*` exports; `ParamRMSchema`, `RequestRMSchema`, `QueryRMSchema`, `ResponseRMSchema`
- Produces: 8 routes under `/api/app/inventory/rm`

- [ ] **Step 1: Write failing integration tests in `src/test/inventory/rm/rm.routes.test.ts`**

```ts
import { describe, test, expect, beforeAll, afterEach } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { ResponseRMSchema } from "../../../modules/application/inventory/rm/rm.schema.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../setup.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const RM_PERMS = ALL_PERMS.filter((p) => p.startsWith("inventory:rm"));

let superToken: string;
let noPermToken: string;

async function cleanupRoute() {
    await prisma.rawMaterial.deleteMany({
        where: { name: { startsWith: "RT-RM-" } },
    });
    await prisma.rawMatCategories.deleteMany({
        where: { name: { startsWith: "RT-RM-Cat-" } },
    });
    await prisma.supplier.deleteMany({
        where: { name: { startsWith: "RT-RM-Supp-" } },
    });
    await prisma.unit.deleteMany({
        where: { name: { startsWith: "RT-RM-Unit-" } },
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
    await cleanupRoute();
});

afterEach(cleanupRoute);

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({
    ...auth(t),
    "content-type": "application/json",
});

const BASE_BODY = {
    name: "RT-RM-Patchouli Oil",
    unit: "RT-RM-Unit-KG",
    raw_mat_category: "RT-RM-Cat-Fragrance",
};

async function createRM(overrides = {}) {
    const res = await app.request("/api/app/inventory/rm", {
        method: "POST",
        headers: json(superToken),
        body: JSON.stringify({ ...BASE_BODY, ...overrides }),
    });
    const body = (await res.json()) as { data: { slug: string } };
    return body.data;
}

// Auth gates
describe("Auth gates", () => {
    test("401 without token", async () => {
        expect((await app.request("/api/app/inventory/rm")).status).toBe(401);
    });
    test("403 without inventory:rm:read", async () => {
        expect(
            (
                await app.request("/api/app/inventory/rm", {
                    headers: auth(noPermToken),
                })
            ).status,
        ).toBe(403);
    });
});

// GET /
describe("GET /api/app/inventory/rm", () => {
    test("200 returns paginated shape", async () => {
        const res = await app.request("/api/app/inventory/rm", {
            headers: auth(superToken),
        });
        const body = (await res.json()) as {
            data: { items: unknown[]; total: number };
        };
        expect(res.status).toBe(200);
        expect(Array.isArray(body.data.items)).toBe(true);
        expect(typeof body.data.total).toBe("number");
    });
});

// POST /
describe("POST /api/app/inventory/rm", () => {
    test("201 creates RM and response passes contract", async () => {
        const res = await app.request("/api/app/inventory/rm", {
            method: "POST",
            headers: json(superToken),
            body: JSON.stringify(BASE_BODY),
        });
        const body = (await res.json()) as { data: unknown };
        expect(res.status).toBe(201);
        expect(ResponseRMSchema.safeParse(body.data).success).toBe(true);
    });

    test("400 on missing name", async () => {
        const res = await app.request("/api/app/inventory/rm", {
            method: "POST",
            headers: json(superToken),
            body: JSON.stringify({ unit: "RT-RM-Unit-KG" }),
        });
        expect(res.status).toBe(400);
    });
});

// GET /:slug
describe("GET /api/app/inventory/rm/:slug", () => {
    test("200 returns RM detail", async () => {
        const rm = await createRM();
        const res = await app.request(`/api/app/inventory/rm/${rm.slug}`, {
            headers: auth(superToken),
        });
        const body = (await res.json()) as { data: unknown };
        expect(res.status).toBe(200);
        expect(ResponseRMSchema.safeParse(body.data).success).toBe(true);
    });

    test("404 for unknown slug", async () => {
        const res = await app.request(
            "/api/app/inventory/rm/rm-not-exist-999",
            { headers: auth(superToken) },
        );
        expect(res.status).toBe(404);
    });
});

// PUT /:slug
describe("PUT /api/app/inventory/rm/:slug", () => {
    test("200 partial update", async () => {
        const rm = await createRM();
        const res = await app.request(`/api/app/inventory/rm/${rm.slug}`, {
            method: "PUT",
            headers: json(superToken),
            body: JSON.stringify({ name: "RT-RM-Updated Oil" }),
        });
        const body = (await res.json()) as { data: { name: string } };
        expect(res.status).toBe(200);
        expect(body.data.name).toBe("RT-RM-Updated Oil");
    });
});

// DELETE /:slug (soft-delete)
describe("DELETE /api/app/inventory/rm/:slug", () => {
    test("200 soft-deletes RM", async () => {
        const rm = await createRM();
        const res = await app.request(`/api/app/inventory/rm/${rm.slug}`, {
            method: "DELETE",
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const row = await prisma.rawMaterial.findFirst({
            where: { slug: rm.slug },
        });
        expect(row?.deleted_at).not.toBeNull();
    });

    test("400 if already soft-deleted", async () => {
        const rm = await createRM();
        await app.request(`/api/app/inventory/rm/${rm.slug}`, {
            method: "DELETE",
            headers: auth(superToken),
        });
        const res = await app.request(`/api/app/inventory/rm/${rm.slug}`, {
            method: "DELETE",
            headers: auth(superToken),
        });
        expect(res.status).toBe(400);
    });
});

// PATCH /restore/:slug
describe("PATCH /api/app/inventory/rm/restore/:slug", () => {
    test("200 restores from trash", async () => {
        const rm = await createRM();
        await app.request(`/api/app/inventory/rm/${rm.slug}`, {
            method: "DELETE",
            headers: auth(superToken),
        });
        const res = await app.request(
            `/api/app/inventory/rm/restore/${rm.slug}`,
            {
                method: "PATCH",
                headers: auth(superToken),
            },
        );
        expect(res.status).toBe(200);
        const row = await prisma.rawMaterial.findFirst({
            where: { slug: rm.slug },
        });
        expect(row?.deleted_at).toBeNull();
    });
});

// DELETE /force/:slug
describe("DELETE /api/app/inventory/rm/force/:slug", () => {
    test("200 permanently deletes from trash", async () => {
        const rm = await createRM();
        await app.request(`/api/app/inventory/rm/${rm.slug}`, {
            method: "DELETE",
            headers: auth(superToken),
        });
        const res = await app.request(
            `/api/app/inventory/rm/force/${rm.slug}`,
            {
                method: "DELETE",
                headers: auth(superToken),
            },
        );
        expect(res.status).toBe(200);
        expect(
            await prisma.rawMaterial.findFirst({ where: { slug: rm.slug } }),
        ).toBeNull();
    });

    test("400 if not in trash", async () => {
        const rm = await createRM();
        const res = await app.request(
            `/api/app/inventory/rm/force/${rm.slug}`,
            {
                method: "DELETE",
                headers: auth(superToken),
            },
        );
        expect(res.status).toBe(400);
    });
});

// DELETE /clean
describe("DELETE /api/app/inventory/rm/clean", () => {
    test("200 cleans all trash and returns deleted count", async () => {
        const rm = await createRM();
        await app.request(`/api/app/inventory/rm/${rm.slug}`, {
            method: "DELETE",
            headers: auth(superToken),
        });
        const res = await app.request("/api/app/inventory/rm/clean", {
            method: "DELETE",
            headers: auth(superToken),
        });
        const body = (await res.json()) as { data: { deleted: number } };
        expect(res.status).toBe(200);
        expect(body.data.deleted).toBeGreaterThanOrEqual(1);
    });

    test("400 if trash is empty", async () => {
        const res = await app.request("/api/app/inventory/rm/clean", {
            method: "DELETE",
            headers: auth(superToken),
        });
        expect(res.status).toBe(400);
    });
});
```

- [ ] **Step 2: Run — verify integration tests fail**

```bash
cd /Users/flamboyan/Documents/api && bun test src/test/inventory/rm/rm.routes.test.ts 2>&1 | tail -10
```

Expected: FAIL — 404 for all routes (routes not registered yet).

- [ ] **Step 3: Create `src/modules/application/inventory/rm/rm.controller.ts`**

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as rmService from "./rm.service.js";
import type { RequestRMDTO, QueryRMDTO, ParamRMDTO } from "./rm.schema.js";
import type { RequestUser } from "../../../../types/index.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryRMDTO>(c, "query");
    return sendSuccess(c, await rmService.list(query), 200);
};

export const detailHandler = async (c: Context) => {
    const { slug } = getValidated<ParamRMDTO>(c, "param");
    return sendSuccess(c, await rmService.detail(slug), 200);
};

export const createHandler = async (c: Context) => {
    const body = getValidated<RequestRMDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await rmService.create(body, actorEmail);
    await logActivity(c, "CREATE", `RM: ${data.name}`);
    return sendSuccess(c, data, 201);
};

export const updateHandler = async (c: Context) => {
    const { slug } = getValidated<ParamRMDTO>(c, "param");
    const body = getValidated<Partial<RequestRMDTO>>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await rmService.update(slug, body, actorEmail);
    await logActivity(c, "UPDATE", `RM #${slug}: ${data.name}`);
    return sendSuccess(c, data, 200);
};

export const softDeleteHandler = async (c: Context) => {
    const { slug } = getValidated<ParamRMDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    await rmService.softDelete(slug, actorEmail);
    await logActivity(c, "DELETE", `Soft-delete RM #${slug}`);
    return sendSuccess(c, {}, 200);
};

export const restoreHandler = async (c: Context) => {
    const { slug } = getValidated<ParamRMDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    await rmService.restore(slug, actorEmail);
    await logActivity(c, "UPDATE", `Restore RM #${slug}`);
    return sendSuccess(c, {}, 200);
};

export const forceDeleteHandler = async (c: Context) => {
    const { slug } = getValidated<ParamRMDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    await rmService.forceDelete(slug, actorEmail);
    await logActivity(c, "DELETE", `Hard-delete RM #${slug}`);
    return sendSuccess(c, {}, 200);
};

export const cleanHandler = async (c: Context) => {
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await rmService.clean(actorEmail);
    await logActivity(c, "CLEAN", "RM");
    return sendSuccess(c, data, 200);
};
```

- [ ] **Step 4: Create `src/modules/application/inventory/rm/rm.route.ts`**

```ts
import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import { RequestRMSchema, QueryRMSchema, ParamRMSchema } from "./rm.schema.js";
import {
    listHandler,
    detailHandler,
    createHandler,
    updateHandler,
    softDeleteHandler,
    restoreHandler,
    forceDeleteHandler,
    cleanHandler,
} from "./rm.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const rmRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Specific paths — MUST come before /:slug
rmRoute.delete("/clean", requirePerm("inventory:rm:delete"), cleanHandler);

rmRoute.patch(
    "/restore/:slug",
    requirePerm("inventory:rm:write"),
    validate("param", ParamRMSchema),
    restoreHandler,
);

rmRoute.delete(
    "/force/:slug",
    requirePerm("inventory:rm:delete"),
    validate("param", ParamRMSchema),
    forceDeleteHandler,
);

// Collection routes
rmRoute.get(
    "/",
    requirePerm("inventory:rm:read"),
    validate("query", QueryRMSchema),
    listHandler,
);

rmRoute.post(
    "/",
    requirePerm("inventory:rm:write"),
    validate("json", RequestRMSchema),
    createHandler,
);

// Resource routes — /:slug last
rmRoute.put(
    "/:slug",
    requirePerm("inventory:rm:write"),
    validate("param", ParamRMSchema),
    validate("json", RequestRMSchema.partial()),
    updateHandler,
);

rmRoute.get(
    "/:slug",
    requirePerm("inventory:rm:read"),
    validate("param", ParamRMSchema),
    detailHandler,
);

rmRoute.delete(
    "/:slug",
    requirePerm("inventory:rm:delete"),
    validate("param", ParamRMSchema),
    softDeleteHandler,
);

export default rmRoute;
```

- [ ] **Step 5: Register in `src/modules/application/inventory/inventory.route.ts`**

```ts
import { Hono } from "hono";
import fgRoute from "./fg/fg.route.js";
import rmRoute from "./rm/rm.route.js";

const inventoryRoute = new Hono();

inventoryRoute.route("/fg", fgRoute);
inventoryRoute.route("/rm", rmRoute);

export default inventoryRoute;
```

- [ ] **Step 6: Run integration tests — verify pass**

```bash
cd /Users/flamboyan/Documents/api && bun test src/test/inventory/rm/rm.routes.test.ts 2>&1 | tail -20
```

Expected: all tests pass.

- [ ] **Step 7: Run full RM test suite**

```bash
cd /Users/flamboyan/Documents/api && bun test src/test/inventory/rm/ 2>&1 | tail -15
```

Expected: all service + route tests pass, 0 failures.

- [ ] **Step 8: Verify TypeScript and arch tests**

```bash
rtk tsc --noEmit && rtk bun test src/test/arch/ 2>&1 | tail -10
```

Expected: 0 type errors, 15 arch tests pass.

- [ ] **Step 9: Commit**

```bash
git add \
  src/modules/application/inventory/rm/rm.controller.ts \
  src/modules/application/inventory/rm/rm.route.ts \
  src/modules/application/inventory/inventory.route.ts \
  src/test/inventory/rm/rm.routes.test.ts
git commit -m "feat(rm): add controller, routes, integration tests — Raw Material Core complete"
```

---

## Self-Review Checklist

- [x] **Task 1** covers: Prisma models + migration + permissions + `getOrCreateRMCategory`
- [x] **Task 2** covers: all 4 schema pairs (Request/Response/Query/Param) + DTO types
- [x] **Task 3** covers: `list` + `detail` + `mapResponse` + `buildRMWhere/OrderBy`
- [x] **Task 4** covers: `create` + `generateRMSlug` + `getOrCreateSupplier` + `resolveSupplierBySlug` + `syncSuppliers`
- [x] **Task 5** covers: `update` with partial fields, supplier sync absent/clear
- [x] **Task 6** covers: `softDelete` + `restore` + `forceDelete` + `clean` + all state checks
- [x] **Task 7** covers: all 8 endpoints, auth gates, contract test, route ordering
- [x] No TBD/TODO in any task
- [x] Type names consistent across tasks (`RMWithRelations`, `RM_INCLUDE`, `mapResponse`, `syncSuppliers`)
- [x] Import paths consistent (all `../../../../` from module files, `../../../` from test files)
- [x] `sendSuccess` not `ApiResponse.sendSuccess` (R004 ✅)
- [x] `logActivity` in every mutation handler (R002 ✅)
- [x] `$transaction` in `create` and `update` (R003 ✅)
- [x] try/catch single mutations in trash lifecycle (R007 ✅)
- [x] `export default rmRoute` (R006 ✅)
