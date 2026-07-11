# Suppliers Module Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a standalone root-level Suppliers master-data module with full CRUD, soft-delete, and trash management (list trash, restore, empty trash), gated by per-action permissions.

**Architecture:** Hono route → thin controller (getValidated + logActivity + sendSuccess) → service (all business logic, Prisma only layer) → schema (Zod 4-pair + BulkSlugs). Supplier is shared master data with no nested relations; each consuming module (RM, Accounting, Recommendation) manages its own junction to Supplier. Soft-delete via `deleted_at`; slug as public identifier (integer id never exposed).

**Tech Stack:** Bun, Hono, Prisma v6 (PostgreSQL), Zod, bun:test (real test DB — no mock replacements for prisma)

## Global Constraints

- Runtime: Bun — `bun test`, `bun run`, `bunx prisma`
- No `any` / lazy `unknown` anywhere — enforce via `rtk tsc --noEmit`
- Service = only layer that imports prisma (`../../../config/prisma.js`)
- Layer direction: route → controller → service → schema (never reverse)
- No cross-feature service imports (SOP S1)
- `sendSuccess(c, data, status)` — never `c.json()`
- `getValidated<T>(c, "json"|"query"|"param")` — never `c.req.json()` raw
- Every mutating handler calls `await logActivity(c, activity, description)` after service
- `export default supplierRoute` in route file (R006)
- `/bulk`, `/clean`, `/bulk/restore` registered BEFORE `/:slug` in route file
- `RequestSupplierSchema.partial()` inline in PUT route — never exported from schema file (Iron Law R005)
- `slug` non-nullable, auto-generated via `normalizeSlug(name)` server-side — never sent by FE
- Integer `id` never returned in response
- `currency` default `IDR`; valid values: IDR, USD, CNY, EUR (no JPY — not in ExchangeRateHistory)
- Soft-delete: `deleted_at: null` = active, `deleted_at: not null` = in trash
- `cleanTrash` returns `{ deleted: 0 }` (not 404) when trash is empty
- Tests use real test DB — `afterAll` cleans up with slug prefix filter
- Permission keys: `supplier:read`, `supplier:create`, `supplier:update`, `supplier:delete`, `supplier:restore`

---

## File Map

| File                                                       | Action           | Responsibility                                               |
| ---------------------------------------------------------- | ---------------- | ------------------------------------------------------------ |
| `prisma/schema.prisma`                                     | Modify           | Add SupplierSource, SupplierCurrency enums + Supplier model  |
| `prisma/migrations/<ts>_add_suppliers/migration.sql`       | Create (via CLI) | Standard DDL + GIN trigram indexes for ILIKE search          |
| `src/lib/permissions.ts`                                   | Modify           | Register 5 supplier permission keys under SUPPLIER namespace |
| `src/test/setup.ts`                                        | Modify           | Add `prisma.supplier.deleteMany()` to `resetDatabase()`      |
| `src/modules/application/suppliers/supplier.schema.ts`     | Create           | 4 Zod pairs + BulkSlugsSupplierSchema                        |
| `src/modules/application/suppliers/supplier.service.ts`    | Create           | 9 exported functions + internal mapResponse                  |
| `src/modules/application/suppliers/supplier.controller.ts` | Create           | 9 thin Hono handlers                                         |
| `src/modules/application/suppliers/supplier.route.ts`      | Create           | Hono routes + requirePerm + validate + export default        |
| `src/modules/application/app.routes.ts`                    | Modify           | Mount supplierRoute at `/suppliers`                          |
| `src/test/suppliers/supplier.service.test.ts`              | Create           | Unit tests — all 9 service functions + race condition        |
| `src/test/suppliers/supplier.routes.test.ts`               | Create           | Integration tests — all 9 endpoints + auth gates             |

---

## Task 1: Database Model + Permissions Registry

**Files:**

- Modify: `prisma/schema.prisma`
- Create: migration via CLI (edit SQL manually for GIN)
- Modify: `src/lib/permissions.ts`
- Modify: `src/test/setup.ts`

**Interfaces:**

- Produces: `Supplier` Prisma model; `SupplierSource`, `SupplierCurrency` enums importable from `@prisma/client`; `supplier:*` permission keys registered in `getAllPermissions()`

- [ ] **Step 1: Add enums + model to schema.prisma**

Open `prisma/schema.prisma`. Add before the first `model` block:

```prisma
enum SupplierSource {
  LOCAL
  IMPORT
}

enum SupplierCurrency {
  IDR
  USD
  CNY
  EUR
}
```

Add after existing models:

```prisma
model Supplier {
  id          Int               @id @default(autoincrement())
  name        String            @db.VarChar(100)
  slug        String            @unique
  addresses   String?
  country     String?           @db.VarChar(100)
  phone       String?           @unique @db.VarChar(20)
  source      SupplierSource    @default(LOCAL)
  currency    SupplierCurrency  @default(IDR)
  updated_by  String?
  deleted_at  DateTime?
  created_at  DateTime          @default(now())
  updated_at  DateTime          @updatedAt

  @@index([name])
  @@index([country])
  @@index([updated_at])
  @@index([created_at])
  @@index([deleted_at])
  @@index([source])
  @@map("suppliers")
}
```

- [ ] **Step 2: Create migration (dry-run only — do NOT apply yet)**

```bash
cd api && bunx prisma migrate dev --create-only --name add_suppliers
```

Expected: creates `prisma/migrations/<timestamp>_add_suppliers/migration.sql`

- [ ] **Step 3: Edit migration.sql — append GIN trigram indexes**

Open the generated `migration.sql` and append at the end:

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS "suppliers_name_trgm" ON "suppliers" USING GIN (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "suppliers_country_trgm" ON "suppliers" USING GIN (country gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "suppliers_phone_trgm" ON "suppliers" USING GIN (phone gin_trgm_ops);
```

- [ ] **Step 4: Apply migration + regenerate Prisma client**

```bash
cd api && bunx prisma migrate dev && bunx prisma generate
```

Expected: `1 migration applied`, no errors.

- [ ] **Step 5: Add supplier permissions to permissions.ts**

In `src/lib/permissions.ts`, add a `SUPPLIER` block inside `_PERMISSIONS`:

```ts
  SUPPLIER: {
    READ:    { key: 'supplier:read',    description: 'Lihat data supplier' },
    CREATE:  { key: 'supplier:create',  description: 'Tambah supplier baru' },
    UPDATE:  { key: 'supplier:update',  description: 'Edit data supplier' },
    DELETE:  { key: 'supplier:delete',  description: 'Hapus/soft-delete supplier' },
    RESTORE: { key: 'supplier:restore', description: 'Restore supplier dari trash' },
  },
```

- [ ] **Step 6: Add supplier cleanup to resetDatabase in setup.ts**

In `src/test/setup.ts`, add `await prisma.supplier.deleteMany();` as the FIRST line inside `resetDatabase()` (before other deleteMany calls):

```ts
export async function resetDatabase(): Promise<void> {
  await prisma.supplier.deleteMany();        // ← add this line
  await prisma.fGSheetSyncFailure.deleteMany();
  // ... rest unchanged
```

- [ ] **Step 7: Typecheck**

```bash
cd api && rtk tsc --noEmit
```

Expected: `0 errors`

- [ ] **Step 8: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/ src/lib/permissions.ts src/test/setup.ts
git commit -m "feat(suppliers): add Supplier prisma model, migration with GIN indexes, and permission keys"
```

---

## Task 2: Schema & DTO

**Files:**

- Create: `src/modules/application/suppliers/supplier.schema.ts`

**Interfaces:**

- Produces: `RequestSupplierSchema`, `RequestSupplierDTO`, `ResponseSupplierSchema`, `ResponseSupplierDTO`, `QuerySupplierSchema`, `QuerySupplierDTO`, `ParamSupplierSchema`, `ParamSupplierDTO`, `BulkSlugsSupplierSchema`, `BulkSlugsSupplierDTO`, `SUPPLIER_SORT_KEYS`

- [ ] **Step 1: Create supplier.schema.ts**

Create `src/modules/application/suppliers/supplier.schema.ts`:

```ts
import { z } from "zod";
import { SupplierSource, SupplierCurrency } from "@prisma/client";

export const RequestSupplierSchema = z.object({
    name: z.string().min(1, "Nama supplier wajib diisi").max(100),
    addresses: z.string().nullable().optional(),
    country: z.string().max(100).nullable().optional(),
    phone: z.string().max(20).nullable().optional(),
    source: z.enum(SupplierSource).default("LOCAL"),
    currency: z.enum(SupplierCurrency).default("IDR"),
});
export type RequestSupplierDTO = z.input<typeof RequestSupplierSchema>;

export const ResponseSupplierSchema = z.object({
    name: z.string(),
    slug: z.string(),
    addresses: z.string().nullable(),
    country: z.string().nullable(),
    phone: z.string().nullable(),
    source: z.enum(SupplierSource),
    currency: z.enum(SupplierCurrency),
    updated_by: z.string().nullable(),
    deleted_at: z.coerce.date().nullable(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
});
export type ResponseSupplierDTO = z.infer<typeof ResponseSupplierSchema>;

export const SUPPLIER_SORT_KEYS = [
    "name",
    "country",
    "updated_at",
    "created_at",
] as const;

export const QuerySupplierSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(100).default(25).optional(),
    search: z.string().optional(),
    sortBy: z.enum(SUPPLIER_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    trash: z.coerce.boolean().default(false).optional(),
});
export type QuerySupplierDTO = z.input<typeof QuerySupplierSchema>;

export const ParamSupplierSchema = z.object({
    slug: z.string().min(1, "Slug supplier tidak valid"),
});
export type ParamSupplierDTO = z.input<typeof ParamSupplierSchema>;

export const BulkSlugsSupplierSchema = z.object({
    slugs: z
        .array(z.string().min(1))
        .min(1, "Minimal 1 supplier harus dipilih"),
});
export type BulkSlugsSupplierDTO = z.input<typeof BulkSlugsSupplierSchema>;
```

- [ ] **Step 2: Typecheck**

```bash
cd api && rtk tsc --noEmit
```

Expected: `0 errors`

- [ ] **Step 3: Commit**

```bash
git add src/modules/application/suppliers/supplier.schema.ts
git commit -m "feat(suppliers): add supplier Zod schema and DTO 4-pair"
```

---

## Task 3: Service + Unit Tests

**Files:**

- Create: `src/modules/application/suppliers/supplier.service.ts`
- Create: `src/test/suppliers/supplier.service.test.ts`

**Interfaces:**

- Consumes: `RequestSupplierDTO`, `ResponseSupplierDTO`, `QuerySupplierDTO` from `./supplier.schema.js`; `PaginatedResponse` from `../../../types/index.js`
- Produces:
    - `list(query: QuerySupplierDTO): Promise<PaginatedResponse<ResponseSupplierDTO, QuerySupplierDTO>>`
    - `detail(slug: string): Promise<ResponseSupplierDTO>`
    - `create(data: RequestSupplierDTO, actorEmail: string): Promise<ResponseSupplierDTO>`
    - `update(slug: string, data: Partial<RequestSupplierDTO>, actorEmail: string): Promise<ResponseSupplierDTO>`
    - `softDelete(slug: string, actorEmail: string): Promise<{ deleted: 1 }>`
    - `bulkSoftDelete(slugs: string[], actorEmail: string): Promise<{ deleted: number }>`
    - `restore(slug: string, actorEmail: string): Promise<ResponseSupplierDTO>`
    - `bulkRestore(slugs: string[], actorEmail: string): Promise<{ restored: number }>`
    - `cleanTrash(actorEmail: string): Promise<{ deleted: number }>`

- [ ] **Step 1: Write failing unit tests**

Create `src/test/suppliers/supplier.service.test.ts`:

```ts
import { describe, test, expect, afterAll } from "bun:test";
import prisma from "../../config/prisma.js";
import * as supplierService from "../../modules/application/suppliers/supplier.service.js";
import { NotFoundError, BadRequestError } from "../../lib/errors.js";
import { ResponseSupplierSchema } from "../../modules/application/suppliers/supplier.schema.js";

const ACTOR = "test@test.local";
const PREFIX = `test-sup-${Date.now()}`;

afterAll(async () => {
    await prisma.supplier.deleteMany({
        where: { slug: { startsWith: PREFIX } },
    });
});

const mkSupplier = (name: string, overrides: Record<string, unknown> = {}) =>
    supplierService.create(
        { name: `${PREFIX}-${name}`, addresses: "Jl. Test 1", ...overrides },
        ACTOR,
    );

describe("create", () => {
    test("creates supplier and returns ResponseSupplierDTO shape", async () => {
        const s = await mkSupplier("alpha");
        expect(s.name).toContain("alpha");
        expect(typeof s.slug).toBe("string");
        expect(s.slug.length).toBeGreaterThan(0);
        expect(s.deleted_at).toBeNull();
        expect(ResponseSupplierSchema.safeParse(s).success).toBe(true);
    });

    test("throws BadRequestError on duplicate name (slug collision)", async () => {
        await mkSupplier("dup-name");
        await expect(mkSupplier("dup-name")).rejects.toThrow(BadRequestError);
    });

    test("throws BadRequestError on duplicate phone", async () => {
        const phone = `0812${Date.now().toString().slice(-7)}`;
        await mkSupplier("phone1", { phone });
        await expect(mkSupplier("phone2", { phone })).rejects.toThrow(
            BadRequestError,
        );
    });
});

describe("list", () => {
    test("returns paginated items, active only by default", async () => {
        const result = await supplierService.list({ page: 1, take: 50 });
        expect(result).toHaveProperty("items");
        expect(result).toHaveProperty("total");
        expect(result.items.every((s) => s.deleted_at === null)).toBe(true);
    });

    test("trash=true returns only soft-deleted suppliers", async () => {
        const s = await mkSupplier("list-trash");
        await supplierService.softDelete(s.slug, ACTOR);
        const result = await supplierService.list({
            trash: true,
            page: 1,
            take: 50,
        });
        expect(result.items.every((s) => s.deleted_at !== null)).toBe(true);
    });

    test("search filters by name", async () => {
        const unique = `searchterm-${Date.now()}`;
        await supplierService.create(
            { name: `${PREFIX}-${unique}`, addresses: "A" },
            ACTOR,
        );
        const result = await supplierService.list({ search: unique });
        expect(result.items.length).toBeGreaterThan(0);
        expect(result.items[0].name).toContain(unique);
    });
});

describe("detail", () => {
    test("returns supplier by slug", async () => {
        const s = await mkSupplier("detail-ok");
        const found = await supplierService.detail(s.slug);
        expect(found.slug).toBe(s.slug);
        expect(ResponseSupplierSchema.safeParse(found).success).toBe(true);
    });

    test("throws NotFoundError for unknown slug", async () => {
        await expect(
            supplierService.detail("slug-does-not-exist-xyz"),
        ).rejects.toThrow(NotFoundError);
    });

    test("throws NotFoundError for soft-deleted supplier", async () => {
        const s = await mkSupplier("detail-deleted");
        await supplierService.softDelete(s.slug, ACTOR);
        await expect(supplierService.detail(s.slug)).rejects.toThrow(
            NotFoundError,
        );
    });
});

describe("update", () => {
    test("partial update — only specified fields change", async () => {
        const s = await mkSupplier("update-partial");
        const updated = await supplierService.update(
            s.slug,
            { addresses: "Jl. Baru 99" },
            ACTOR,
        );
        expect(updated.addresses).toBe("Jl. Baru 99");
        expect(updated.name).toBe(s.name);
    });

    test("name change recomputes slug", async () => {
        const s = await mkSupplier("update-slug-old");
        const newName = `${PREFIX}-update-slug-new`;
        const updated = await supplierService.update(
            s.slug,
            { name: newName },
            ACTOR,
        );
        expect(updated.name).toBe(newName);
        expect(updated.slug).not.toBe(s.slug);
    });

    test("throws NotFoundError for unknown slug", async () => {
        await expect(
            supplierService.update(
                "slug-not-exist-xyz",
                { addresses: "X" },
                ACTOR,
            ),
        ).rejects.toThrow(NotFoundError);
    });
});

describe("softDelete", () => {
    test("sets deleted_at and returns { deleted: 1 }", async () => {
        const s = await mkSupplier("soft-del");
        const result = await supplierService.softDelete(s.slug, ACTOR);
        expect(result).toEqual({ deleted: 1 });
        const row = await prisma.supplier.findUnique({
            where: { slug: s.slug },
        });
        expect(row?.deleted_at).not.toBeNull();
    });

    test("throws BadRequestError if already in trash", async () => {
        const s = await mkSupplier("soft-del-twice");
        await supplierService.softDelete(s.slug, ACTOR);
        await expect(supplierService.softDelete(s.slug, ACTOR)).rejects.toThrow(
            BadRequestError,
        );
    });

    test("throws NotFoundError for unknown slug", async () => {
        await expect(
            supplierService.softDelete("slug-not-exist-xyz", ACTOR),
        ).rejects.toThrow(NotFoundError);
    });
});

describe("bulkSoftDelete", () => {
    test("soft-deletes multiple suppliers and returns count", async () => {
        const a = await mkSupplier("bulk-del-a");
        const b = await mkSupplier("bulk-del-b");
        const result = await supplierService.bulkSoftDelete(
            [a.slug, b.slug],
            ACTOR,
        );
        expect(result.deleted).toBe(2);
    });

    test("throws NotFoundError when no matching active slugs found", async () => {
        await expect(
            supplierService.bulkSoftDelete(["no-exist-1", "no-exist-2"], ACTOR),
        ).rejects.toThrow(NotFoundError);
    });
});

describe("restore", () => {
    test("clears deleted_at and returns ResponseSupplierDTO", async () => {
        const s = await mkSupplier("restore-ok");
        await supplierService.softDelete(s.slug, ACTOR);
        const restored = await supplierService.restore(s.slug, ACTOR);
        expect(restored.deleted_at).toBeNull();
        expect(ResponseSupplierSchema.safeParse(restored).success).toBe(true);
    });

    test("throws BadRequestError if supplier not in trash", async () => {
        const s = await mkSupplier("restore-not-in-trash");
        await expect(supplierService.restore(s.slug, ACTOR)).rejects.toThrow(
            BadRequestError,
        );
    });

    test("throws NotFoundError for unknown slug", async () => {
        await expect(
            supplierService.restore("slug-not-exist-xyz", ACTOR),
        ).rejects.toThrow(NotFoundError);
    });
});

describe("bulkRestore", () => {
    test("restores multiple suppliers and returns count", async () => {
        const a = await mkSupplier("bulk-restore-a");
        const b = await mkSupplier("bulk-restore-b");
        await supplierService.bulkSoftDelete([a.slug, b.slug], ACTOR);
        const result = await supplierService.bulkRestore(
            [a.slug, b.slug],
            ACTOR,
        );
        expect(result.restored).toBe(2);
    });

    test("throws NotFoundError when none in trash", async () => {
        const s = await mkSupplier("bulk-restore-none");
        await expect(
            supplierService.bulkRestore([s.slug], ACTOR),
        ).rejects.toThrow(NotFoundError);
    });
});

describe("cleanTrash", () => {
    test("permanently deletes all trashed suppliers", async () => {
        const s = await mkSupplier("clean-trash");
        await supplierService.softDelete(s.slug, ACTOR);
        const result = await supplierService.cleanTrash(ACTOR);
        expect(result.deleted).toBeGreaterThanOrEqual(1);
        const row = await prisma.supplier.findUnique({
            where: { slug: s.slug },
        });
        expect(row).toBeNull();
    });

    test("returns { deleted: 0 } when trash is already empty", async () => {
        await prisma.supplier.deleteMany({
            where: { deleted_at: { not: null } },
        });
        const result = await supplierService.cleanTrash(ACTOR);
        expect(result).toEqual({ deleted: 0 });
    });
});

describe("race condition", () => {
    test("parallel create with same name: exactly 1 success + 1 BadRequestError", async () => {
        const name = `${PREFIX}-race-${Date.now()}`;
        const results = await Promise.allSettled([
            supplierService.create({ name, addresses: "A" }, ACTOR),
            supplierService.create({ name, addresses: "B" }, ACTOR),
        ]);
        const fulfilled = results.filter((r) => r.status === "fulfilled");
        const rejected = results.filter((r) => r.status === "rejected");
        expect(fulfilled.length).toBe(1);
        expect(rejected.length).toBe(1);
        expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(
            BadRequestError,
        );
    });
});
```

- [ ] **Step 2: Run tests — verify they fail with module not found**

```bash
cd api && bun test src/test/suppliers/supplier.service.test.ts
```

Expected: `FAIL` — `Cannot find module '../../modules/application/suppliers/supplier.service.js'`

- [ ] **Step 3: Create supplier.service.ts**

Create `src/modules/application/suppliers/supplier.service.ts`:

```ts
import type { Supplier, Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { normalizeSlug } from "../../../lib/utils/normalize-slug.js";
import { GetPagination } from "../../../lib/utils/pagination.js";
import {
    isPrismaUniqueError,
    isPrismaNotFoundError,
} from "../../../lib/prisma-errors.js";
import { BadRequestError, NotFoundError } from "../../../lib/errors.js";
import type { PaginatedResponse } from "../../../types/index.js";
import type {
    RequestSupplierDTO,
    ResponseSupplierDTO,
    QuerySupplierDTO,
} from "./supplier.schema.js";

const mapResponse = (s: Supplier): ResponseSupplierDTO => ({
    name: s.name,
    slug: s.slug,
    addresses: s.addresses,
    country: s.country,
    phone: s.phone,
    source: s.source,
    currency: s.currency,
    updated_by: s.updated_by,
    deleted_at: s.deleted_at,
    created_at: s.created_at,
    updated_at: s.updated_at,
});

export const list = async (
    query: QuerySupplierDTO,
): Promise<PaginatedResponse<ResponseSupplierDTO, QuerySupplierDTO>> => {
    const { skip, take } = GetPagination(
        Number(query.page ?? 1),
        Number(query.take ?? 25),
    );
    const where: Prisma.SupplierWhereInput = {
        deleted_at: query.trash ? { not: null } : null,
        ...(query.search && {
            OR: [
                { name: { contains: query.search, mode: "insensitive" } },
                { country: { contains: query.search, mode: "insensitive" } },
                { phone: { contains: query.search, mode: "insensitive" } },
            ],
        }),
    };
    const orderBy: Prisma.SupplierOrderByWithRelationInput = {
        [query.sortBy ?? "updated_at"]: query.sortOrder ?? "desc",
    };
    const [rows, total] = await Promise.all([
        prisma.supplier.findMany({ where, skip, take, orderBy }),
        prisma.supplier.count({ where }),
    ]);
    return {
        items: rows.map(mapResponse),
        total,
        page: Number(query.page ?? 1),
        take,
        query,
    };
};

export const detail = async (slug: string): Promise<ResponseSupplierDTO> => {
    const supplier = await prisma.supplier.findUnique({
        where: { slug, deleted_at: null },
    });
    if (!supplier) throw new NotFoundError("Supplier tidak ditemukan");
    return mapResponse(supplier);
};

export const create = async (
    data: RequestSupplierDTO,
    actorEmail: string,
): Promise<ResponseSupplierDTO> => {
    const slug = normalizeSlug(data.name);
    try {
        const supplier = await prisma.supplier.create({
            data: { ...data, slug, updated_by: actorEmail },
        });
        return mapResponse(supplier);
    } catch (err) {
        if (isPrismaUniqueError(err)) {
            const target = (err as Prisma.PrismaClientKnownRequestError).meta
                ?.target;
            if (Array.isArray(target) && target.includes("phone")) {
                throw new BadRequestError(
                    "Nomor telepon supplier sudah digunakan",
                );
            }
            throw new BadRequestError("Nama supplier sudah digunakan");
        }
        throw err;
    }
};

export const update = async (
    slug: string,
    data: Partial<RequestSupplierDTO>,
    actorEmail: string,
): Promise<ResponseSupplierDTO> => {
    const newSlug = data.name ? normalizeSlug(data.name) : undefined;
    try {
        const supplier = await prisma.supplier.update({
            where: { slug },
            data: {
                ...data,
                ...(newSlug && { slug: newSlug }),
                updated_by: actorEmail,
            },
        });
        return mapResponse(supplier);
    } catch (err) {
        if (isPrismaNotFoundError(err))
            throw new NotFoundError("Supplier tidak ditemukan");
        if (isPrismaUniqueError(err)) {
            const target = (err as Prisma.PrismaClientKnownRequestError).meta
                ?.target;
            if (Array.isArray(target) && target.includes("phone")) {
                throw new BadRequestError(
                    "Nomor telepon supplier sudah digunakan",
                );
            }
            throw new BadRequestError("Nama supplier sudah digunakan");
        }
        throw err;
    }
};

export const softDelete = async (
    slug: string,
    actorEmail: string,
): Promise<{ deleted: 1 }> => {
    const result = await prisma.supplier.updateMany({
        where: { slug, deleted_at: null },
        data: { deleted_at: new Date(), updated_by: actorEmail },
    });
    if (result.count === 0) {
        const exists = await prisma.supplier.findUnique({ where: { slug } });
        if (!exists) throw new NotFoundError("Supplier tidak ditemukan");
        throw new BadRequestError("Supplier sudah di trash");
    }
    return { deleted: 1 };
};

export const bulkSoftDelete = async (
    slugs: string[],
    actorEmail: string,
): Promise<{ deleted: number }> => {
    const result = await prisma.supplier.updateMany({
        where: { slug: { in: slugs }, deleted_at: null },
        data: { deleted_at: new Date(), updated_by: actorEmail },
    });
    if (result.count === 0)
        throw new NotFoundError(
            "Tidak ada supplier yang cocok dengan slug terpilih",
        );
    return { deleted: result.count };
};

export const restore = async (
    slug: string,
    actorEmail: string,
): Promise<ResponseSupplierDTO> => {
    const result = await prisma.supplier.updateMany({
        where: { slug, deleted_at: { not: null } },
        data: { deleted_at: null, updated_by: actorEmail },
    });
    if (result.count === 0) {
        const exists = await prisma.supplier.findUnique({ where: { slug } });
        if (!exists) throw new NotFoundError("Supplier tidak ditemukan");
        throw new BadRequestError("Supplier tidak ada di trash");
    }
    const supplier = await prisma.supplier.findUnique({ where: { slug } });
    return mapResponse(supplier!);
};

export const bulkRestore = async (
    slugs: string[],
    actorEmail: string,
): Promise<{ restored: number }> => {
    const result = await prisma.supplier.updateMany({
        where: { slug: { in: slugs }, deleted_at: { not: null } },
        data: { deleted_at: null, updated_by: actorEmail },
    });
    if (result.count === 0)
        throw new NotFoundError("Tidak ada supplier di trash yang cocok");
    return { restored: result.count };
};

export const cleanTrash = async (
    _actorEmail: string,
): Promise<{ deleted: number }> => {
    const result = await prisma.supplier.deleteMany({
        where: { deleted_at: { not: null } },
    });
    return { deleted: result.count };
};
```

- [ ] **Step 4: Run tests — verify all pass**

```bash
cd api && bun test src/test/suppliers/supplier.service.test.ts
```

Expected: all tests pass, 0 fail.

- [ ] **Step 5: Typecheck**

```bash
cd api && rtk tsc --noEmit
```

Expected: `0 errors`

- [ ] **Step 6: Commit**

```bash
git add src/modules/application/suppliers/supplier.service.ts src/test/suppliers/supplier.service.test.ts
git commit -m "feat(suppliers): add supplier service with 9 functions and unit tests"
```

---

## Task 4: Controller + Routes + Mount

**Files:**

- Create: `src/modules/application/suppliers/supplier.controller.ts`
- Create: `src/modules/application/suppliers/supplier.route.ts`
- Modify: `src/modules/application/app.routes.ts`

**Interfaces:**

- Consumes: all 9 exported functions from `./supplier.service.js`; schemas from `./supplier.schema.js`
- Produces: `supplierRoute` (default export) mounted at `/api/app/suppliers`

- [ ] **Step 1: Create supplier.controller.ts**

Create `src/modules/application/suppliers/supplier.controller.ts`:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../lib/api.response.js";
import { logActivity } from "../../../lib/activity-logger.js";
import { getValidated } from "../../../lib/validator.js";
import * as supplierService from "./supplier.service.js";
import type {
    RequestSupplierDTO,
    QuerySupplierDTO,
    ParamSupplierDTO,
    BulkSlugsSupplierDTO,
} from "./supplier.schema.js";
import type { RequestUser } from "../../../types/index.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QuerySupplierDTO>(c, "query");
    const data = await supplierService.list(query);
    return sendSuccess(c, data, 200);
};

export const detailHandler = async (c: Context) => {
    const { slug } = getValidated<ParamSupplierDTO>(c, "param");
    const data = await supplierService.detail(slug);
    return sendSuccess(c, data, 200);
};

export const createHandler = async (c: Context) => {
    const body = getValidated<RequestSupplierDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await supplierService.create(body, actorEmail);
    await logActivity(c, "CREATE", `Supplier: ${data.name}`);
    return sendSuccess(c, data, 201);
};

export const updateHandler = async (c: Context) => {
    const { slug } = getValidated<ParamSupplierDTO>(c, "param");
    const body = getValidated<Partial<RequestSupplierDTO>>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await supplierService.update(slug, body, actorEmail);
    await logActivity(c, "UPDATE", `Supplier: ${slug}`);
    return sendSuccess(c, data, 200);
};

export const softDeleteHandler = async (c: Context) => {
    const { slug } = getValidated<ParamSupplierDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await supplierService.softDelete(slug, actorEmail);
    await logActivity(c, "DELETE", `Supplier: ${slug}`);
    return sendSuccess(c, data, 200);
};

export const bulkSoftDeleteHandler = async (c: Context) => {
    const body = getValidated<BulkSlugsSupplierDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await supplierService.bulkSoftDelete(body.slugs, actorEmail);
    await logActivity(
        c,
        "DELETE",
        `Bulk delete Supplier (${data.deleted} items)`,
    );
    return sendSuccess(c, data, 200);
};

export const restoreHandler = async (c: Context) => {
    const { slug } = getValidated<ParamSupplierDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await supplierService.restore(slug, actorEmail);
    await logActivity(c, "UPDATE", `Restore Supplier: ${slug}`);
    return sendSuccess(c, data, 200);
};

export const bulkRestoreHandler = async (c: Context) => {
    const body = getValidated<BulkSlugsSupplierDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await supplierService.bulkRestore(body.slugs, actorEmail);
    await logActivity(
        c,
        "UPDATE",
        `Bulk restore Supplier (${data.restored} items)`,
    );
    return sendSuccess(c, data, 200);
};

export const cleanTrashHandler = async (c: Context) => {
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await supplierService.cleanTrash(actorEmail);
    await logActivity(
        c,
        "CLEAN",
        `Clean Supplier trash (${data.deleted} items)`,
    );
    return sendSuccess(c, data, 200);
};
```

- [ ] **Step 2: Create supplier.route.ts**

Create `src/modules/application/suppliers/supplier.route.ts`:

```ts
import { Hono } from "hono";
import { requirePerm } from "../../../middleware/permission.js";
import { validate } from "../../../lib/validator.js";
import {
    RequestSupplierSchema,
    QuerySupplierSchema,
    ParamSupplierSchema,
    BulkSlugsSupplierSchema,
} from "./supplier.schema.js";
import {
    listHandler,
    detailHandler,
    createHandler,
    updateHandler,
    softDeleteHandler,
    bulkSoftDeleteHandler,
    restoreHandler,
    bulkRestoreHandler,
    cleanTrashHandler,
} from "./supplier.controller.js";
import type { RequestUser } from "../../../types/index.js";

const supplierRoute = new Hono<{ Variables: { user: RequestUser } }>();

supplierRoute.get(
    "/",
    requirePerm("supplier:read"),
    validate("query", QuerySupplierSchema),
    listHandler,
);
supplierRoute.get(
    "/:slug",
    requirePerm("supplier:read"),
    validate("param", ParamSupplierSchema),
    detailHandler,
);
supplierRoute.post(
    "/",
    requirePerm("supplier:create"),
    validate("json", RequestSupplierSchema),
    createHandler,
);

// /bulk and /clean MUST be before /:slug
supplierRoute.delete(
    "/bulk",
    requirePerm("supplier:delete"),
    validate("json", BulkSlugsSupplierSchema),
    bulkSoftDeleteHandler,
);
supplierRoute.delete(
    "/clean",
    requirePerm("supplier:delete"),
    cleanTrashHandler,
);
supplierRoute.delete(
    "/:slug",
    requirePerm("supplier:delete"),
    validate("param", ParamSupplierSchema),
    softDeleteHandler,
);

// /bulk/restore MUST be before /:slug/restore
supplierRoute.post(
    "/bulk/restore",
    requirePerm("supplier:restore"),
    validate("json", BulkSlugsSupplierSchema),
    bulkRestoreHandler,
);
supplierRoute.post(
    "/:slug/restore",
    requirePerm("supplier:restore"),
    validate("param", ParamSupplierSchema),
    restoreHandler,
);

supplierRoute.put(
    "/:slug",
    requirePerm("supplier:update"),
    validate("param", ParamSupplierSchema),
    validate("json", RequestSupplierSchema.partial()),
    updateHandler,
);

export default supplierRoute;
```

- [ ] **Step 3: Mount supplierRoute in app.routes.ts**

In `src/modules/application/app.routes.ts`, add import and route:

```ts
import supplierRoute from "./suppliers/supplier.route.js";
// ...
appRoutes.route("/suppliers", supplierRoute);
```

Add the import with existing imports and add the route line before `export default appRoutes`.

- [ ] **Step 4: Typecheck**

```bash
cd api && rtk tsc --noEmit
```

Expected: `0 errors`

- [ ] **Step 5: Commit**

```bash
git add src/modules/application/suppliers/supplier.controller.ts \
        src/modules/application/suppliers/supplier.route.ts \
        src/modules/application/app.routes.ts
git commit -m "feat(suppliers): add supplier controller, routes, and mount in app.routes"
```

---

## Task 5: Integration Tests

**Files:**

- Create: `src/test/suppliers/supplier.routes.test.ts`

**Interfaces:**

- Consumes: `app` from `../../app.js`; all 9 endpoints at `/api/app/suppliers`

- [ ] **Step 1: Create supplier.routes.test.ts**

Create `src/test/suppliers/supplier.routes.test.ts`:

```ts
import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const PREFIX = `int-sup-${Date.now()}`;

let superToken: string;
let noPermToken: string;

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
});

afterAll(async () => {
    await prisma.supplier.deleteMany({
        where: { slug: { startsWith: PREFIX } },
    });
});

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const jsonH = { "Content-Type": "application/json" };
const BASE = "/api/app/suppliers";

const postSupplier = async (
    name: string,
    overrides: Record<string, unknown> = {},
) =>
    app.request(BASE, {
        method: "POST",
        headers: { ...auth(superToken), ...jsonH },
        body: JSON.stringify({
            name: `${PREFIX}-${name}`,
            addresses: "Jl. Test 1",
            ...overrides,
        }),
    });

// ─── GET / ────────────────────────────────────────────────────────────────────

describe("GET /api/app/suppliers", () => {
    test("200 with valid token and supplier:read perm", async () => {
        const res = await app.request(BASE, { headers: auth(superToken) });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data).toHaveProperty("items");
        expect(body.data).toHaveProperty("total");
    });

    test("401 without Authorization header", async () => {
        const res = await app.request(BASE);
        expect(res.status).toBe(401);
    });

    test("403 without supplier:read permission", async () => {
        const res = await app.request(BASE, { headers: auth(noPermToken) });
        expect(res.status).toBe(403);
    });
});

// ─── POST / ───────────────────────────────────────────────────────────────────

describe("POST /api/app/suppliers", () => {
    test("201 creates supplier; response has slug, no id", async () => {
        const res = await postSupplier("create-ok");
        expect(res.status).toBe(201);
        const body = await res.json();
        expect(body.data).toHaveProperty("slug");
        expect(body.data).not.toHaveProperty("id");
        expect(body.data.deleted_at).toBeNull();
    });

    test("400 on duplicate name", async () => {
        await postSupplier("dup-name");
        const res = await postSupplier("dup-name");
        expect(res.status).toBe(400);
    });

    test("401 without token", async () => {
        const res = await app.request(BASE, {
            method: "POST",
            headers: jsonH,
            body: JSON.stringify({ name: "X", addresses: "Y" }),
        });
        expect(res.status).toBe(401);
    });

    test("403 without supplier:create permission", async () => {
        const res = await app.request(BASE, {
            method: "POST",
            headers: { ...auth(noPermToken), ...jsonH },
            body: JSON.stringify({ name: "X", addresses: "Y" }),
        });
        expect(res.status).toBe(403);
    });
});

// ─── GET /:slug ───────────────────────────────────────────────────────────────

describe("GET /api/app/suppliers/:slug", () => {
    test("200 returns supplier", async () => {
        const created = await postSupplier("detail-get");
        const { data: s } = await created.json();
        const res = await app.request(`${BASE}/${s.slug}`, {
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.slug).toBe(s.slug);
    });

    test("404 for unknown slug", async () => {
        const res = await app.request(`${BASE}/slug-does-not-exist-xyz`, {
            headers: auth(superToken),
        });
        expect(res.status).toBe(404);
    });
});

// ─── PUT /:slug ───────────────────────────────────────────────────────────────

describe("PUT /api/app/suppliers/:slug", () => {
    test("200 updates supplier", async () => {
        const created = await postSupplier("update-put");
        const { data: s } = await created.json();
        const res = await app.request(`${BASE}/${s.slug}`, {
            method: "PUT",
            headers: { ...auth(superToken), ...jsonH },
            body: JSON.stringify({ addresses: "Jl. Baru 99" }),
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.addresses).toBe("Jl. Baru 99");
    });

    test("404 for unknown slug", async () => {
        const res = await app.request(`${BASE}/not-exist-xyz`, {
            method: "PUT",
            headers: { ...auth(superToken), ...jsonH },
            body: JSON.stringify({ addresses: "X" }),
        });
        expect(res.status).toBe(404);
    });
});

// ─── DELETE /:slug ────────────────────────────────────────────────────────────

describe("DELETE /api/app/suppliers/:slug", () => {
    test("200 soft-deletes supplier — returns { deleted: 1 }", async () => {
        const created = await postSupplier("soft-del-route");
        const { data: s } = await created.json();
        const res = await app.request(`${BASE}/${s.slug}`, {
            method: "DELETE",
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.deleted).toBe(1);
    });

    test("400 if already in trash", async () => {
        const created = await postSupplier("soft-del-twice-route");
        const { data: s } = await created.json();
        await app.request(`${BASE}/${s.slug}`, {
            method: "DELETE",
            headers: auth(superToken),
        });
        const res = await app.request(`${BASE}/${s.slug}`, {
            method: "DELETE",
            headers: auth(superToken),
        });
        expect(res.status).toBe(400);
    });

    test("404 for unknown slug", async () => {
        const res = await app.request(`${BASE}/not-exist-xyz`, {
            method: "DELETE",
            headers: auth(superToken),
        });
        expect(res.status).toBe(404);
    });
});

// ─── DELETE /bulk ─────────────────────────────────────────────────────────────

describe("DELETE /api/app/suppliers/bulk", () => {
    test("200 bulk soft-deletes multiple suppliers", async () => {
        const a = await postSupplier("bulk-del-a-route");
        const b = await postSupplier("bulk-del-b-route");
        const { data: sa } = await a.json();
        const { data: sb } = await b.json();
        const res = await app.request(`${BASE}/bulk`, {
            method: "DELETE",
            headers: { ...auth(superToken), ...jsonH },
            body: JSON.stringify({ slugs: [sa.slug, sb.slug] }),
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.deleted).toBe(2);
    });

    test("404 when all slugs not found or already deleted", async () => {
        const res = await app.request(`${BASE}/bulk`, {
            method: "DELETE",
            headers: { ...auth(superToken), ...jsonH },
            body: JSON.stringify({ slugs: ["no-exist-1", "no-exist-2"] }),
        });
        expect(res.status).toBe(404);
    });
});

// ─── POST /:slug/restore ──────────────────────────────────────────────────────

describe("POST /api/app/suppliers/:slug/restore", () => {
    test("200 restores supplier — deleted_at null", async () => {
        const created = await postSupplier("restore-route");
        const { data: s } = await created.json();
        await app.request(`${BASE}/${s.slug}`, {
            method: "DELETE",
            headers: auth(superToken),
        });
        const res = await app.request(`${BASE}/${s.slug}/restore`, {
            method: "POST",
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.deleted_at).toBeNull();
    });

    test("400 if supplier not in trash", async () => {
        const created = await postSupplier("restore-not-trash-route");
        const { data: s } = await created.json();
        const res = await app.request(`${BASE}/${s.slug}/restore`, {
            method: "POST",
            headers: auth(superToken),
        });
        expect(res.status).toBe(400);
    });

    test("404 for unknown slug", async () => {
        const res = await app.request(`${BASE}/not-exist-xyz/restore`, {
            method: "POST",
            headers: auth(superToken),
        });
        expect(res.status).toBe(404);
    });
});

// ─── POST /bulk/restore ───────────────────────────────────────────────────────

describe("POST /api/app/suppliers/bulk/restore", () => {
    test("200 bulk restores — returns { restored: n }", async () => {
        const a = await postSupplier("bulk-restore-a-route");
        const b = await postSupplier("bulk-restore-b-route");
        const { data: sa } = await a.json();
        const { data: sb } = await b.json();
        await app.request(`${BASE}/bulk`, {
            method: "DELETE",
            headers: { ...auth(superToken), ...jsonH },
            body: JSON.stringify({ slugs: [sa.slug, sb.slug] }),
        });
        const res = await app.request(`${BASE}/bulk/restore`, {
            method: "POST",
            headers: { ...auth(superToken), ...jsonH },
            body: JSON.stringify({ slugs: [sa.slug, sb.slug] }),
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.restored).toBe(2);
    });

    test("404 when none of the slugs are in trash", async () => {
        const s = await postSupplier("bulk-restore-none-route");
        const { data: supplier } = await s.json();
        const res = await app.request(`${BASE}/bulk/restore`, {
            method: "POST",
            headers: { ...auth(superToken), ...jsonH },
            body: JSON.stringify({ slugs: [supplier.slug] }),
        });
        expect(res.status).toBe(404);
    });
});

// ─── DELETE /clean ────────────────────────────────────────────────────────────

describe("DELETE /api/app/suppliers/clean", () => {
    test("200 empties trash — returns { deleted: n }", async () => {
        const s = await postSupplier("clean-trash-route");
        const { data: supplier } = await s.json();
        await app.request(`${BASE}/${supplier.slug}`, {
            method: "DELETE",
            headers: auth(superToken),
        });
        const res = await app.request(`${BASE}/clean`, {
            method: "DELETE",
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.deleted).toBeGreaterThanOrEqual(1);
    });

    test("200 with { deleted: 0 } when trash is empty", async () => {
        await prisma.supplier.deleteMany({
            where: { deleted_at: { not: null } },
        });
        const res = await app.request(`${BASE}/clean`, {
            method: "DELETE",
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.deleted).toBe(0);
    });

    test("401 without token", async () => {
        const res = await app.request(`${BASE}/clean`, { method: "DELETE" });
        expect(res.status).toBe(401);
    });

    test("403 without supplier:delete permission", async () => {
        const res = await app.request(`${BASE}/clean`, {
            method: "DELETE",
            headers: auth(noPermToken),
        });
        expect(res.status).toBe(403);
    });
});
```

- [ ] **Step 2: Run integration tests**

```bash
cd api && bun test src/test/suppliers/supplier.routes.test.ts
```

Expected: all tests pass, 0 fail.

- [ ] **Step 3: Run full test suite to catch regressions**

```bash
cd api && bun test
```

Expected: all existing tests still pass.

- [ ] **Step 4: Final typecheck**

```bash
cd api && rtk tsc --noEmit
```

Expected: `0 errors`

- [ ] **Step 5: Commit**

```bash
git add src/test/suppliers/supplier.routes.test.ts
git commit -m "test(suppliers): add integration tests for all 9 supplier endpoints"
```

---

## Self-Review Checklist

- [x] **Spec coverage:** DB model ✅ Task 1 · Schema ✅ Task 2 · Service 9 fn ✅ Task 3 · Controller + Routes ✅ Task 4 · Integration tests ✅ Task 5 · Permission registry ✅ Task 1 · setup.ts cleanup ✅ Task 1
- [x] **Placeholders:** None — all steps have actual code
- [x] **Type consistency:** `ResponseSupplierDTO`, `RequestSupplierDTO`, `QuerySupplierDTO`, `ParamSupplierDTO`, `BulkSlugsSupplierDTO` — defined in Task 2, consumed identically in Tasks 3, 4, 5
- [x] **Route ordering:** `/bulk`, `/clean`, `/bulk/restore` registered before `/:slug` in Task 4 Step 2 ✅
- [x] **No id in response:** `mapResponse` omits `id` ✅; integration test asserts `not.toHaveProperty("id")` ✅
- [x] **cleanTrash returns `{ deleted: 0 }` not 404:** service returns `result.count` directly ✅; integration test asserts this ✅
- [x] **Permission keys registered:** Task 1 Step 5 adds SUPPLIER block to permissions.ts ✅
