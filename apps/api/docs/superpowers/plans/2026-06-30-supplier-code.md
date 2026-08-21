# Supplier Code Field + Slug Immutable Fix — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tambah field `code` ke model `Supplier` (auto-generate `SUP-XXXXX-0001` jika tidak diisi), fix bug slug yang berubah saat `update`, dan update seluruh layer (schema, service, controller, tests).

**Architecture:** Perubahan bottom-up — database migration dulu, lalu schema DTO, lalu service (TDD), lalu controller, lalu integration tests. Tidak ada file baru; semua perubahan di file existing. RM layer tidak disentuh (Pendekatan 1).

**Tech Stack:** Bun, Hono, Prisma v6, PostgreSQL, Zod v4, `bun test`

## Global Constraints

- Runtime: Bun — pakai `bun test`, `bunx prisma`, bukan `node`/`npm`/`npx`
- Type safety: `rtk tsc --noEmit` harus hijau — tidak boleh ada `any` baru
- SOP: `sendSuccess` bukan `c.json`; `getValidated` bukan cast manual; `logActivity` di semua mutating handler
- Format `code`: `SUP-XXXXX-0001` — 5 char prefix (huruf/angka uppercase, padded `X`), 4-digit zero-padded seq
- `code` editable via update — unique constraint dijaga via P2002 catch
- `slug` TIDAK PERNAH berubah setelah create — ini adalah fix utama dari bug existing
- Migration: 3-step (add nullable → backfill → NOT NULL) agar data existing aman
- Commit setelah setiap task selesai dan tests hijau

---

## File Map

| File                                                           | Action              | Keterangan                                                                                                 |
| -------------------------------------------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------- |
| `api/prisma/schema.prisma`                                     | Modify              | Tambah `code String @unique @db.VarChar(15)` ke model `Supplier`                                           |
| `api/prisma/migrations/<ts>_supplier_add_code/migration.sql`   | Create (via prisma) | 3-step migration dengan backfill SQL                                                                       |
| `api/src/modules/application/suppliers/supplier.schema.ts`     | Modify              | Tambah `code` optional ke `RequestSupplierSchema`; tambah `code` required ke `ResponseSupplierSchema`      |
| `api/src/modules/application/suppliers/supplier.service.ts`    | Modify              | Fix slug immutable; tambah `buildCode`, `targetIncludes`; update `mapResponse`, `create`, `update`, `list` |
| `api/src/modules/application/suppliers/supplier.controller.ts` | Modify              | Update deskripsi `logActivity` di `createHandler` dan `updateHandler`                                      |
| `api/src/test/suppliers/supplier.service.test.ts`              | Modify              | Fix test slug immutable; tambah tests untuk `code`                                                         |
| `api/src/test/suppliers/supplier.routes.test.ts`               | Modify              | Fix test slug immutable; tambah integration tests untuk `code`                                             |

---

## Task 1: Database — Prisma Schema + Migration

**Files:**

- Modify: `api/prisma/schema.prisma`
- Create: `api/prisma/migrations/<timestamp>_supplier_add_code/migration.sql`

**Interfaces:**

- Produces: `Supplier.code: String @unique @db.VarChar(15)` (non-nullable setelah migration)
- Produces: Prisma Client ter-generate ulang dengan tipe `code: string` pada `Supplier`

- [x] **Step 1: Tambah field `code` ke schema.prisma**

Edit `api/prisma/schema.prisma`, cari block `model Supplier` dan tambah baris `code` setelah `id`:

```prisma
model Supplier {
  id         Int              @id @default(autoincrement())
  code       String           @unique @db.VarChar(15)
  name       String           @db.VarChar(100)
  slug       String           @unique
  addresses  String?
  country    String?          @db.VarChar(100)
  phone      String?          @unique @db.VarChar(20)
  source     SupplierSource   @default(LOCAL)
  currency   SupplierCurrency @default(IDR)
  updated_by String?
  deleted_at DateTime?
  created_at DateTime         @default(now())
  updated_at DateTime         @updatedAt

  supplier_materials SupplierMaterial[]

  @@index([name])
  @@index([country])
  @@index([updated_at])
  @@index([created_at])
  @@index([deleted_at])
  @@index([source])
  @@map("suppliers")
}
```

- [x] **Step 2: Buat migration file (create-only, jangan apply dulu)**

```bash
cd api && bunx prisma migrate dev --create-only --name supplier_add_code
```

Expected output: `New migration created at prisma/migrations/<timestamp>_supplier_add_code/migration.sql`

- [x] **Step 3: Edit migration SQL — ganti generated SQL dengan 3-step safe migration**

Buka file `api/prisma/migrations/<timestamp>_supplier_add_code/migration.sql` dan **ganti seluruh isinya** dengan:

```sql
-- Step 1: Tambah kolom nullable dulu (agar tidak break data existing)
ALTER TABLE "suppliers" ADD COLUMN "code" VARCHAR(15);

-- Step 2: Backfill semua row existing dengan kode auto-generate
-- Format: SUP-{5char prefix dari name}-{4-digit seq per prefix}
WITH ranked AS (
  SELECT
    id,
    LPAD(UPPER(LEFT(REGEXP_REPLACE(name, '[^A-Za-z0-9]', '', 'g'), 5)), 5, 'X') AS prefix,
    ROW_NUMBER() OVER (
      PARTITION BY LPAD(UPPER(LEFT(REGEXP_REPLACE(name, '[^A-Za-z0-9]', '', 'g'), 5)), 5, 'X')
      ORDER BY created_at
    ) AS seq
  FROM "suppliers"
)
UPDATE "suppliers" s
SET code = 'SUP-' || r.prefix || '-' || LPAD(r.seq::text, 4, '0')
FROM ranked r
WHERE s.id = r.id;

-- Step 3: Enforce NOT NULL + UNIQUE (semua row sudah punya code dari backfill)
ALTER TABLE "suppliers" ALTER COLUMN "code" SET NOT NULL;
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_code_key" UNIQUE ("code");
```

- [x] **Step 4: Apply migration dan generate Prisma client**

```bash
cd api && bunx prisma migrate dev
```

Expected output: `The following migration(s) have been applied: ..._supplier_add_code`  
Prisma client di-generate ulang otomatis.

- [x] **Step 5: Verifikasi type baru tersedia**

```bash
cd api && rtk tsc --noEmit
```

Expected: `0 errors` (atau error hanya dari file yang belum diupdate — normal, akan diperbaiki di task berikutnya).

- [x] **Step 6: Commit**

```bash
cd api && rtk git add prisma/schema.prisma prisma/migrations/ && rtk git commit -m "feat(supplier): add code column to suppliers table with backfill migration"
```

---

## Task 2: Schema & DTO

**Files:**

- Modify: `api/src/modules/application/suppliers/supplier.schema.ts`

**Interfaces:**

- Consumes: Task 1 — Prisma `Supplier` type sekarang punya `code: string`
- Produces:
    - `RequestSupplierSchema` — field `code?: string` (optional, untuk create tanpa code dan update)
    - `RequestSupplierDTO` — `z.input<typeof RequestSupplierSchema>` dengan `code?: string`
    - `ResponseSupplierSchema` — field `code: string` (required)
    - `ResponseSupplierDTO` — `z.infer<typeof ResponseSupplierSchema>` dengan `code: string`

- [x] **Step 1: Update `supplier.schema.ts`**

Ganti **seluruh isi** `api/src/modules/application/suppliers/supplier.schema.ts` dengan:

```ts
import { z } from "zod";
import { SupplierSource, SupplierCurrency } from "@prisma/client";

export const RequestSupplierSchema = z.object({
    code: z
        .string()
        .trim()
        .min(1)
        .max(15)
        .regex(
            /^[A-Za-z0-9-]+$/,
            "Code hanya boleh huruf, angka, dan tanda hubung",
        )
        .optional(),
    name: z.string().trim().min(1, "Nama supplier wajib diisi").max(100),
    addresses: z.string().trim().nullable().optional(),
    country: z.string().trim().max(100).nullable().optional(),
    phone: z.string().trim().max(20).nullable().optional(),
    source: z.enum(SupplierSource).default("LOCAL"),
    currency: z.enum(SupplierCurrency).default("IDR"),
});
export type RequestSupplierDTO = z.input<typeof RequestSupplierSchema>;

export const ResponseSupplierSchema = z.object({
    code: z.string(),
    name: z.string(),
    slug: z.string(),
    addresses: z.string().nullable(),
    country: z.string().nullable(),
    phone: z.string().nullable(),
    source: z.enum(SupplierSource),
    currency: z.enum(SupplierCurrency),
    updated_by: z.string().nullable(),
    deleted_at: z.date().nullable(),
    created_at: z.date(),
    updated_at: z.date(),
});
export type ResponseSupplierDTO = z.infer<typeof ResponseSupplierSchema>;

export const SUPPLIER_SORT_KEYS = [
    "name",
    "country",
    "updated_at",
    "created_at",
] as const;

export const QuerySupplierSchema = z.object({
    page: z.number().int().positive().default(1).optional(),
    take: z.number().int().positive().max(100).default(25).optional(),
    search: z.string().trim().optional(),
    sortBy: z.enum(SUPPLIER_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
    trash: z.boolean().default(false).optional(),
});
export type QuerySupplierDTO = z.input<typeof QuerySupplierSchema>;

export const ParamSupplierSchema = z.object({
    slug: z.string().trim().min(1, "Slug supplier tidak valid"),
});
export type ParamSupplierDTO = z.input<typeof ParamSupplierSchema>;

export const BulkSlugsSupplierSchema = z.object({
    slugs: z
        .array(z.string().trim().min(1))
        .min(1, "Minimal 1 supplier harus dipilih"),
});
export type BulkSlugsSupplierDTO = z.input<typeof BulkSlugsSupplierSchema>;
```

- [x] **Step 2: Typecheck**

```bash
cd api && rtk tsc --noEmit
```

Expected: error hanya pada `supplier.service.ts` (karena `mapResponse` belum punya `code`). Bukan pada file schema.

- [x] **Step 3: Commit**

```bash
cd api && rtk git add src/modules/application/suppliers/supplier.schema.ts && rtk git commit -m "feat(supplier): add code field to Request and Response schema DTOs"
```

---

## Task 3: Service — TDD (Tests Dulu, Implementasi Kemudian)

**Files:**

- Modify: `api/src/test/suppliers/supplier.service.test.ts` (tulis tests dulu)
- Modify: `api/src/modules/application/suppliers/supplier.service.ts` (buat tests hijau)

**Interfaces:**

- Consumes: Task 1 (Prisma `Supplier.code`), Task 2 (`RequestSupplierDTO` dengan `code?`, `ResponseSupplierDTO` dengan `code`)
- Produces:
    - `buildCode(name: string): Promise<string>` — private helper, returns `SUP-XXXXX-0001`
    - `targetIncludes(target: unknown, field: string): boolean` — private helper
    - `mapResponse(row: Supplier): ResponseSupplierDTO` — include `code`
    - `create(data, actorEmail)` — auto-gen code jika absent; P2002 handling untuk code/phone/name
    - `update(slug, data, actorEmail)` — slug TIDAK berubah; normalize code uppercase; P2002 handling
    - `list(query)` — search OR clause include `code`

- [x] **Step 1: Update unit test file dengan tests yang akan FAIL**

Ganti **seluruh isi** `api/src/test/suppliers/supplier.service.test.ts` dengan:

```ts
import { describe, it, expect, beforeEach } from "bun:test";
import prisma from "../../config/prisma.js";
import * as SupplierService from "../../modules/application/suppliers/supplier.service.js";
import { BadRequestError, NotFoundError } from "../../lib/errors.js";
import { ResponseSupplierSchema } from "../../modules/application/suppliers/supplier.schema.js";

describe("SupplierService", () => {
    const actor = "test-actor@flamboyan.com";

    beforeEach(async () => {
        await prisma.supplier.deleteMany();
    });

    // ─── create ───────────────────────────────────────────────────────────────
    describe("create", () => {
        it("should create supplier and response includes code", async () => {
            const res = await SupplierService.create(
                {
                    name: "PT Mitra Sejahtera",
                    addresses: "Jl. Sudirman No 10",
                    country: "Indonesia",
                    phone: "08123456789",
                    source: "LOCAL",
                    currency: "IDR",
                },
                actor,
            );

            expect(res.name).toBe("PT Mitra Sejahtera");
            expect(res.slug).toBe("pt-mitra-sejahtera");
            expect(res.updated_by).toBe(actor);
            expect(res.code).toBeDefined();
            expect(ResponseSupplierSchema.safeParse(res).success).toBe(true);
        });

        it("auto-generates code in SUP-XXXXX-0001 format when code not provided", async () => {
            const res = await SupplierService.create(
                {
                    name: "PT Sumber Makmur",
                    source: "LOCAL",
                    currency: "IDR",
                },
                actor,
            );

            expect(res.code).toMatch(/^SUP-[A-Z0-9]{5}-\d{4}$/);
            expect(res.code).toBe("SUP-PTSUM-0001");
        });

        it("uses provided code (uppercase) when given", async () => {
            const res = await SupplierService.create(
                {
                    name: "PT Alpha",
                    source: "LOCAL",
                    currency: "IDR",
                    code: "custom-abc",
                },
                actor,
            );

            expect(res.code).toBe("CUSTOM-ABC");
        });

        it("auto-generates sequential code for same prefix", async () => {
            const a = await SupplierService.create(
                { name: "PT Sumber Makmur", source: "LOCAL", currency: "IDR" },
                actor,
            );
            const b = await SupplierService.create(
                { name: "PT Sumber Barokah", source: "LOCAL", currency: "IDR" },
                actor,
            );

            expect(a.code).toBe("SUP-PTSUM-0001");
            expect(b.code).toBe("SUP-PTSUM-0002");
        });

        it("pads prefix with X for short names", async () => {
            const res = await SupplierService.create(
                { name: "CV A", source: "LOCAL", currency: "IDR" },
                actor,
            );
            expect(res.code).toBe("SUP-CVAXX-0001");
        });

        it("strips special chars from name for prefix", async () => {
            const res = await SupplierService.create(
                { name: "PT. Maju & Jaya", source: "LOCAL", currency: "IDR" },
                actor,
            );
            expect(res.code).toBe("SUP-PTMAJ-0001");
        });

        it("throws BadRequestError on duplicate name", async () => {
            await SupplierService.create(
                { name: "PT Mitra", source: "LOCAL", currency: "IDR" },
                actor,
            );
            await expect(
                SupplierService.create(
                    { name: "PT Mitra", source: "LOCAL", currency: "IDR" },
                    actor,
                ),
            ).rejects.toThrow(BadRequestError);
            await expect(
                SupplierService.create(
                    { name: "PT Mitra", source: "LOCAL", currency: "IDR" },
                    actor,
                ),
            ).rejects.toThrow("Nama supplier sudah digunakan");
        });

        it("throws BadRequestError on duplicate phone", async () => {
            await SupplierService.create(
                {
                    name: "PT Alpha",
                    phone: "0811111111",
                    source: "LOCAL",
                    currency: "IDR",
                },
                actor,
            );
            await expect(
                SupplierService.create(
                    {
                        name: "PT Beta",
                        phone: "0811111111",
                        source: "LOCAL",
                        currency: "IDR",
                    },
                    actor,
                ),
            ).rejects.toThrow("Nomor telepon supplier sudah digunakan");
        });

        it("throws BadRequestError on duplicate code (user-provided)", async () => {
            await SupplierService.create(
                {
                    name: "PT Alpha",
                    code: "DUPCODE",
                    source: "LOCAL",
                    currency: "IDR",
                },
                actor,
            );
            await expect(
                SupplierService.create(
                    {
                        name: "PT Beta",
                        code: "DUPCODE",
                        source: "LOCAL",
                        currency: "IDR",
                    },
                    actor,
                ),
            ).rejects.toThrow("Code supplier sudah digunakan");
        });
    });

    // ─── list ─────────────────────────────────────────────────────────────────
    describe("list", () => {
        it("lists active suppliers paginated with code in response", async () => {
            await SupplierService.create(
                { name: "Sup A", source: "LOCAL", currency: "IDR" },
                actor,
            );
            await SupplierService.create(
                { name: "Sup B", source: "LOCAL", currency: "IDR" },
                actor,
            );

            const res = await SupplierService.list({ page: 1, take: 10 });
            expect(res.items).toHaveLength(2);
            expect(res.total).toBe(2);
            expect(res.items[0]!.code).toBeDefined();
        });

        it("searches by code", async () => {
            const created = await SupplierService.create(
                { name: "PT Sumber", source: "LOCAL", currency: "IDR" },
                actor,
            );
            await SupplierService.create(
                { name: "CV Berbeda", source: "LOCAL", currency: "IDR" },
                actor,
            );

            const res = await SupplierService.list({ search: created.code });
            expect(res.items).toHaveLength(1);
            expect(res.items[0]!.code).toBe(created.code);
        });

        it("searches by name (regression)", async () => {
            await SupplierService.create(
                {
                    name: "Kain Tekstil Abadi",
                    country: "Indonesia",
                    source: "LOCAL",
                    currency: "IDR",
                },
                actor,
            );
            await SupplierService.create(
                {
                    name: "Impor Mesin China",
                    country: "China",
                    source: "IMPORT",
                    currency: "USD",
                },
                actor,
            );

            const res = await SupplierService.list({ search: "Tekstil" });
            expect(res.items).toHaveLength(1);
            expect(res.items[0]!.name).toBe("Kain Tekstil Abadi");
        });

        it("lists trashed suppliers when trash=true", async () => {
            await SupplierService.create(
                { name: "Sup Active", source: "LOCAL", currency: "IDR" },
                actor,
            );
            const b = await SupplierService.create(
                { name: "Sup Trashed", source: "LOCAL", currency: "IDR" },
                actor,
            );
            await SupplierService.softDelete(b.slug, actor);

            const active = await SupplierService.list({ trash: false });
            expect(active.items).toHaveLength(1);
            expect(active.items[0]!.name).toBe("Sup Active");

            const trashed = await SupplierService.list({ trash: true });
            expect(trashed.items).toHaveLength(1);
            expect(trashed.items[0]!.name).toBe("Sup Trashed");
        });
    });

    // ─── detail ───────────────────────────────────────────────────────────────
    describe("detail", () => {
        it("returns supplier with code field", async () => {
            const created = await SupplierService.create(
                { name: "PT Detail", source: "LOCAL", currency: "IDR" },
                actor,
            );
            const res = await SupplierService.detail(created.slug);
            expect(res.slug).toBe("pt-detail");
            expect(res.code).toBeDefined();
            expect(ResponseSupplierSchema.safeParse(res).success).toBe(true);
        });

        it("throws NotFoundError for unknown or soft-deleted slug", async () => {
            await expect(
                SupplierService.detail("unknown-slug"),
            ).rejects.toThrow(NotFoundError);

            const created = await SupplierService.create(
                { name: "PT To Delete", source: "LOCAL", currency: "IDR" },
                actor,
            );
            await SupplierService.softDelete(created.slug, actor);
            await expect(SupplierService.detail(created.slug)).rejects.toThrow(
                NotFoundError,
            );
        });
    });

    // ─── update ───────────────────────────────────────────────────────────────
    describe("update", () => {
        it("slug DOES NOT change when name is updated (immutable fix)", async () => {
            const created = await SupplierService.create(
                { name: "PT Lama", source: "LOCAL", currency: "IDR" },
                actor,
            );
            const originalSlug = created.slug;

            const updated = await SupplierService.update(
                created.slug,
                { name: "PT Baru Updated", addresses: "Alamat Baru" },
                actor,
            );

            expect(updated.name).toBe("PT Baru Updated");
            expect(updated.slug).toBe(originalSlug); // IMMUTABLE — must not change
            expect(updated.addresses).toBe("Alamat Baru");
        });

        it("updates code when provided (uppercase normalized)", async () => {
            const created = await SupplierService.create(
                { name: "PT Code Test", source: "LOCAL", currency: "IDR" },
                actor,
            );
            const updated = await SupplierService.update(
                created.slug,
                { code: "new-code" },
                actor,
            );
            expect(updated.code).toBe("NEW-CODE");
        });

        it("does not touch code when code absent from payload", async () => {
            const created = await SupplierService.create(
                { name: "PT No Code Change", source: "LOCAL", currency: "IDR" },
                actor,
            );
            const originalCode = created.code;

            const updated = await SupplierService.update(
                created.slug,
                { addresses: "Baru" },
                actor,
            );
            expect(updated.code).toBe(originalCode);
        });

        it("throws BadRequestError on duplicate code", async () => {
            const a = await SupplierService.create(
                { name: "PT A", source: "LOCAL", currency: "IDR" },
                actor,
            );
            await SupplierService.create(
                {
                    name: "PT B",
                    code: "TAKEN-CODE",
                    source: "LOCAL",
                    currency: "IDR",
                },
                actor,
            );

            await expect(
                SupplierService.update(a.slug, { code: "TAKEN-CODE" }, actor),
            ).rejects.toThrow("Code supplier sudah digunakan");
        });

        it("throws NotFoundError on unknown slug", async () => {
            await expect(
                SupplierService.update(
                    "unknown-slug",
                    { addresses: "Baru" },
                    actor,
                ),
            ).rejects.toThrow(NotFoundError);
        });
    });

    // ─── softDelete & restore ─────────────────────────────────────────────────
    describe("softDelete & restore", () => {
        it("soft deletes and restores a supplier", async () => {
            const created = await SupplierService.create(
                { name: "PT Lifecycle", source: "LOCAL", currency: "IDR" },
                actor,
            );

            const del = await SupplierService.softDelete(created.slug, actor);
            expect(del.deleted).toBe(true);

            const res = await SupplierService.restore(created.slug, actor);
            expect(res.restored).toBe(true);
        });

        it("throws BadRequestError on double soft-delete", async () => {
            const created = await SupplierService.create(
                { name: "PT Double", source: "LOCAL", currency: "IDR" },
                actor,
            );
            await SupplierService.softDelete(created.slug, actor);
            await expect(
                SupplierService.softDelete(created.slug, actor),
            ).rejects.toThrow(BadRequestError);
        });
    });
});
```

- [x] **Step 2: Jalankan tests — pastikan FAIL dulu**

```bash
cd api && bun test src/test/suppliers/supplier.service.test.ts
```

Expected: beberapa test FAIL — terutama:

- "auto-generates code in SUP-XXXXX-0001 format" — `code` belum ada di service
- "slug DOES NOT change when name is updated" — bug masih ada
- "searches by code" — search belum include `code`

- [x] **Step 3: Implementasi service — ganti seluruh isi `supplier.service.ts`**

Ganti **seluruh isi** `api/src/modules/application/suppliers/supplier.service.ts` dengan:

```ts
import prisma from "../../../config/prisma.js";
import { Prisma, type Supplier } from "@prisma/client";
import { GetPagination } from "../../../lib/utils/pagination.js";
import { normalizeSlug } from "../../../lib/utils/normalize-slug.js";
import { BadRequestError, NotFoundError } from "../../../lib/errors.js";
import type { PaginatedResponse } from "../../../types/index.js";
import type {
    RequestSupplierDTO,
    ResponseSupplierDTO,
    QuerySupplierDTO,
} from "./supplier.schema.js";

// ── Private helpers ──────────────────────────────────────────────────────────

const targetIncludes = (target: unknown, field: string): boolean =>
    (Array.isArray(target) && target.includes(field)) ||
    (typeof target === "string" && target.includes(field));

const buildCode = async (name: string): Promise<string> => {
    const prefix = name
        .replace(/[^A-Za-z0-9]/g, "")
        .slice(0, 5)
        .padEnd(5, "X")
        .toUpperCase();
    const existing = await prisma.supplier.findMany({
        where: { code: { startsWith: `SUP-${prefix}-` } },
        select: { code: true },
    });
    const maxSeq = existing.reduce((max, s) => {
        const seq = parseInt(s.code.slice(-4), 10);
        return isNaN(seq) ? max : Math.max(max, seq);
    }, 0);
    return `SUP-${prefix}-${String(maxSeq + 1).padStart(4, "0")}`;
};

const mapResponse = (row: Supplier): ResponseSupplierDTO => ({
    code: row.code,
    name: row.name,
    slug: row.slug,
    addresses: row.addresses,
    country: row.country,
    phone: row.phone,
    source: row.source,
    currency: row.currency,
    updated_by: row.updated_by,
    deleted_at: row.deleted_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
});

// ── Exported service functions ───────────────────────────────────────────────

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
                { code: { contains: query.search, mode: "insensitive" } },
                { name: { contains: query.search, mode: "insensitive" } },
                { country: { contains: query.search, mode: "insensitive" } },
                { phone: { contains: query.search, mode: "insensitive" } },
            ],
        }),
    };

    const sortBy = query.sortBy ?? "updated_at";
    const sortOrder = query.sortOrder ?? "desc";
    const orderBy: Prisma.SupplierOrderByWithRelationInput = {
        [sortBy]: sortOrder,
    };

    const [items, total] = await Promise.all([
        prisma.supplier.findMany({ where, skip, take, orderBy }),
        prisma.supplier.count({ where }),
    ]);

    return {
        items: items.map(mapResponse),
        total,
        page: Number(query.page ?? 1),
        take,
        query,
    };
};

export const detail = async (slug: string): Promise<ResponseSupplierDTO> => {
    const row = await prisma.supplier.findUnique({ where: { slug } });
    if (!row || row.deleted_at !== null)
        throw new NotFoundError("Supplier tidak ditemukan");
    return mapResponse(row);
};

export const create = async (
    data: RequestSupplierDTO,
    actorEmail: string,
): Promise<ResponseSupplierDTO> => {
    const slug = normalizeSlug(data.name);
    const code = data.code?.toUpperCase() ?? (await buildCode(data.name));

    try {
        const row = await prisma.supplier.create({
            data: { ...data, code, slug, updated_by: actorEmail },
        });
        return mapResponse(row);
    } catch (err: unknown) {
        if (
            err instanceof Prisma.PrismaClientKnownRequestError &&
            err.code === "P2002"
        ) {
            const t = err.meta?.target;
            if (targetIncludes(t, "code"))
                throw new BadRequestError(
                    data.code
                        ? "Code supplier sudah digunakan"
                        : "Gagal generate code unik, coba lagi",
                );
            if (targetIncludes(t, "phone"))
                throw new BadRequestError(
                    "Nomor telepon supplier sudah digunakan",
                );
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
    const { code: rawCode, ...restData } = data;
    const normalizedCode = rawCode?.toUpperCase();

    try {
        const row = await prisma.supplier.update({
            where: { slug },
            data: {
                ...restData,
                ...(normalizedCode !== undefined && { code: normalizedCode }),
                // slug TIDAK pernah diubah — immutable after create
                updated_by: actorEmail,
            },
        });
        return mapResponse(row);
    } catch (err: unknown) {
        if (err instanceof Prisma.PrismaClientKnownRequestError) {
            if (err.code === "P2025")
                throw new NotFoundError("Supplier tidak ditemukan");
            if (err.code === "P2002") {
                const t = err.meta?.target;
                if (targetIncludes(t, "code"))
                    throw new BadRequestError("Code supplier sudah digunakan");
                if (targetIncludes(t, "phone"))
                    throw new BadRequestError(
                        "Nomor telepon supplier sudah digunakan",
                    );
                throw new BadRequestError("Nama supplier sudah digunakan");
            }
        }
        throw err;
    }
};

export const softDelete = async (
    slug: string,
    actorEmail: string,
): Promise<{ deleted: boolean }> => {
    const existing = await prisma.supplier.findUnique({ where: { slug } });
    if (!existing) throw new NotFoundError("Supplier tidak ditemukan");
    if (existing.deleted_at !== null)
        throw new BadRequestError("Supplier sudah ada di trash");

    const result = await prisma.supplier.updateMany({
        where: { slug, deleted_at: null },
        data: { deleted_at: new Date(), updated_by: actorEmail },
    });
    if (result.count === 0)
        throw new BadRequestError("Supplier sudah ada di trash");
    return { deleted: true };
};

export const bulkSoftDelete = async (
    slugs: string[],
    actorEmail: string,
): Promise<{ count: number }> => {
    const result = await prisma.supplier.updateMany({
        where: { slug: { in: slugs }, deleted_at: null },
        data: { deleted_at: new Date(), updated_by: actorEmail },
    });
    if (result.count === 0)
        throw new NotFoundError(
            "Tidak ada supplier aktif yang cocok untuk dihapus",
        );
    return { count: result.count };
};

export const restore = async (
    slug: string,
    actorEmail: string,
): Promise<{ restored: boolean }> => {
    const existing = await prisma.supplier.findUnique({ where: { slug } });
    if (!existing) throw new NotFoundError("Supplier tidak ditemukan");
    if (existing.deleted_at === null)
        throw new BadRequestError("Supplier tidak ada di trash");

    const result = await prisma.supplier.updateMany({
        where: { slug, deleted_at: { not: null } },
        data: { deleted_at: null, updated_by: actorEmail },
    });
    if (result.count === 0)
        throw new BadRequestError("Supplier tidak ada di trash");
    return { restored: true };
};

export const bulkRestore = async (
    slugs: string[],
    actorEmail: string,
): Promise<{ count: number }> => {
    const result = await prisma.supplier.updateMany({
        where: { slug: { in: slugs }, deleted_at: { not: null } },
        data: { deleted_at: null, updated_by: actorEmail },
    });
    if (result.count === 0)
        throw new NotFoundError(
            "Tidak ada supplier di trash yang cocok untuk direstore",
        );
    return { count: result.count };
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

- [x] **Step 4: Jalankan unit tests — pastikan semua PASS**

```bash
cd api && bun test src/test/suppliers/supplier.service.test.ts
```

Expected: semua tests hijau.

- [x] **Step 5: Typecheck**

```bash
cd api && rtk tsc --noEmit
```

Expected: `0 errors`.

- [x] **Step 6: Commit**

```bash
cd api && rtk git add src/modules/application/suppliers/supplier.service.ts src/test/suppliers/supplier.service.test.ts && rtk git commit -m "feat(supplier): add code auto-gen, fix slug immutable bug, update service + unit tests"
```

---

## Task 4: Controller + Integration Tests

**Files:**

- Modify: `api/src/modules/application/suppliers/supplier.controller.ts`
- Modify: `api/src/test/suppliers/supplier.routes.test.ts`

**Interfaces:**

- Consumes: Task 2 (`ResponseSupplierDTO` dengan `code`), Task 3 (service functions updated)
- Produces: controller `logActivity` descriptions include `[code]`; integration tests cover semua skenario `code`

- [x] **Step 1: Update controller — logActivity descriptions**

Edit `api/src/modules/application/suppliers/supplier.controller.ts`, ubah **hanya** 2 baris `logActivity`:

```ts
// createHandler — ganti baris logActivity:
await logActivity(c, "CREATE", `Supplier: ${data.name} [${data.code}]`);

// updateHandler — ganti baris logActivity:
await logActivity(c, "UPDATE", `Supplier: ${data.name} [${data.code}]`);
```

File lengkap setelah edit:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../lib/api.response.js";
import { getValidated } from "../../../lib/validator.js";
import { logActivity } from "../../../lib/activity-logger.js";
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
    await logActivity(c, "CREATE", `Supplier: ${data.name} [${data.code}]`);
    return sendSuccess(c, data, 201);
};

export const updateHandler = async (c: Context) => {
    const { slug } = getValidated<ParamSupplierDTO>(c, "param");
    const body = getValidated<Partial<RequestSupplierDTO>>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await supplierService.update(slug, body, actorEmail);
    await logActivity(c, "UPDATE", `Supplier: ${data.name} [${data.code}]`);
    return sendSuccess(c, data, 200);
};

export const softDeleteHandler = async (c: Context) => {
    const { slug } = getValidated<ParamSupplierDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await supplierService.softDelete(slug, actorEmail);
    await logActivity(c, "DELETE", `Soft deleted supplier ${slug}`);
    return sendSuccess(c, data, 200);
};

export const bulkSoftDeleteHandler = async (c: Context) => {
    const { slugs } = getValidated<BulkSlugsSupplierDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await supplierService.bulkSoftDelete(slugs, actorEmail);
    await logActivity(c, "DELETE", `Bulk soft deleted ${data.count} suppliers`);
    return sendSuccess(c, data, 200);
};

export const restoreHandler = async (c: Context) => {
    const { slug } = getValidated<ParamSupplierDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await supplierService.restore(slug, actorEmail);
    await logActivity(c, "UPDATE", `Restored supplier ${slug}`);
    return sendSuccess(c, data, 200);
};

export const bulkRestoreHandler = async (c: Context) => {
    const { slugs } = getValidated<BulkSlugsSupplierDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await supplierService.bulkRestore(slugs, actorEmail);
    await logActivity(c, "UPDATE", `Bulk restored ${data.count} suppliers`);
    return sendSuccess(c, data, 200);
};

export const cleanTrashHandler = async (c: Context) => {
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await supplierService.cleanTrash(actorEmail);
    await logActivity(c, "CLEAN", `Cleaned ${data.deleted} trashed suppliers`);
    return sendSuccess(c, data, 200);
};
```

- [x] **Step 2: Update integration test file**

Ganti **seluruh isi** `api/src/test/suppliers/supplier.routes.test.ts` dengan:

```ts
import { describe, it, expect, beforeAll, beforeEach } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";
import { ResponseSupplierSchema } from "../../modules/application/suppliers/supplier.schema.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);

let superToken: string;
let noPermToken: string;

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({
    ...auth(t),
    "content-type": "application/json",
});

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

beforeEach(async () => {
    await prisma.supplier.deleteMany();
});

describe("Supplier Routes Integration (/api/app/suppliers)", () => {
    const baseSupplier = {
        name: "PT Route Integration",
        addresses: "Jl. Integration No 1",
        country: "Indonesia",
        phone: "0899999999",
        source: "LOCAL",
        currency: "IDR",
    };

    // ── Auth ──────────────────────────────────────────────────────────────────
    describe("Authentication & Authorization", () => {
        it("returns 401 when unauthenticated", async () => {
            const res = await app.request("/api/app/suppliers");
            expect(res.status).toBe(401);
        });

        it("returns 403 when lacking permissions", async () => {
            const res = await app.request("/api/app/suppliers", {
                headers: auth(noPermToken),
            });
            expect(res.status).toBe(403);
        });
    });

    // ── POST /api/app/suppliers ───────────────────────────────────────────────
    describe("POST /api/app/suppliers", () => {
        it("201 — creates supplier; response includes code (auto-generated)", async () => {
            const res = await app.request("/api/app/suppliers", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify(baseSupplier),
            });
            expect(res.status).toBe(201);
            const body = (await res.json()) as {
                data: Record<string, unknown>;
            };
            expect(body.data.code).toMatch(/^SUP-[A-Z0-9]{5}-\d{4}$/);
            expect(body.data.slug).toBe("pt-route-integration");
            expect(ResponseSupplierSchema.safeParse(body.data).success).toBe(
                true,
            );
        });

        it("201 — uses provided code (uppercase)", async () => {
            const res = await app.request("/api/app/suppliers", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify({ ...baseSupplier, code: "custom-001" }),
            });
            expect(res.status).toBe(201);
            const body = (await res.json()) as { data: { code: string } };
            expect(body.data.code).toBe("CUSTOM-001");
        });

        it("400 — duplicate code", async () => {
            await app.request("/api/app/suppliers", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify({ ...baseSupplier, code: "DUP-CODE" }),
            });
            const res = await app.request("/api/app/suppliers", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify({
                    ...baseSupplier,
                    name: "PT Lain",
                    phone: "0888888888",
                    code: "DUP-CODE",
                }),
            });
            expect(res.status).toBe(400);
            const body = (await res.json()) as { message: string };
            expect(body.message).toBe("Code supplier sudah digunakan");
        });

        it("400 — duplicate name", async () => {
            await app.request("/api/app/suppliers", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify(baseSupplier),
            });
            const res = await app.request("/api/app/suppliers", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify({ ...baseSupplier, phone: "0811111111" }),
            });
            expect(res.status).toBe(400);
        });
    });

    // ── GET /api/app/suppliers ────────────────────────────────────────────────
    describe("GET /api/app/suppliers", () => {
        it("200 — returns list with code in each item", async () => {
            await app.request("/api/app/suppliers", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify(baseSupplier),
            });
            const res = await app.request("/api/app/suppliers", {
                headers: auth(superToken),
            });
            expect(res.status).toBe(200);
            const body = (await res.json()) as {
                data: { items: Array<{ code: string }> };
            };
            expect(body.data.items[0]!.code).toBeDefined();
        });

        it("200 — search by code returns matching supplier", async () => {
            const createRes = await app.request("/api/app/suppliers", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify({ ...baseSupplier, code: "SEARCHME" }),
            });
            const created = (await createRes.json()) as {
                data: { code: string };
            };

            const res = await app.request(
                `/api/app/suppliers?search=${created.data.code}`,
                {
                    headers: auth(superToken),
                },
            );
            expect(res.status).toBe(200);
            const body = (await res.json()) as {
                data: { items: Array<{ code: string }>; total: number };
            };
            expect(body.data.total).toBe(1);
            expect(body.data.items[0]!.code).toBe("SEARCHME");
        });
    });

    // ── GET /api/app/suppliers/:slug ─────────────────────────────────────────
    describe("GET /api/app/suppliers/:slug", () => {
        it("200 — detail includes code", async () => {
            const createRes = await app.request("/api/app/suppliers", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify(baseSupplier),
            });
            const slug = (
                (await createRes.json()) as { data: { slug: string } }
            ).data.slug;

            const res = await app.request(`/api/app/suppliers/${slug}`, {
                headers: auth(superToken),
            });
            expect(res.status).toBe(200);
            const body = (await res.json()) as {
                data: Record<string, unknown>;
            };
            expect(body.data.code).toBeDefined();
            expect(ResponseSupplierSchema.safeParse(body.data).success).toBe(
                true,
            );
        });
    });

    // ── PUT /api/app/suppliers/:slug ─────────────────────────────────────────
    describe("PUT /api/app/suppliers/:slug", () => {
        it("200 — slug DOES NOT change when name is updated (immutable fix)", async () => {
            const createRes = await app.request("/api/app/suppliers", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify(baseSupplier),
            });
            const created = (await createRes.json()) as {
                data: { slug: string; code: string };
            };
            const originalSlug = created.data.slug;

            const updateRes = await app.request(
                `/api/app/suppliers/${originalSlug}`,
                {
                    method: "PUT",
                    headers: json(superToken),
                    body: JSON.stringify({ name: "PT Nama Baru" }),
                },
            );
            expect(updateRes.status).toBe(200);
            const updated = (await updateRes.json()) as {
                data: { name: string; slug: string; code: string };
            };
            expect(updated.data.name).toBe("PT Nama Baru");
            expect(updated.data.slug).toBe(originalSlug); // HARUS SAMA — immutable
        });

        it("200 — code changes when updated", async () => {
            const createRes = await app.request("/api/app/suppliers", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify(baseSupplier),
            });
            const slug = (
                (await createRes.json()) as { data: { slug: string } }
            ).data.slug;

            const res = await app.request(`/api/app/suppliers/${slug}`, {
                method: "PUT",
                headers: json(superToken),
                body: JSON.stringify({ code: "new-code-upd" }),
            });
            expect(res.status).toBe(200);
            const body = (await res.json()) as { data: { code: string } };
            expect(body.data.code).toBe("NEW-CODE-UPD");
        });

        it("200 — code unchanged when not in payload", async () => {
            const createRes = await app.request("/api/app/suppliers", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify({ ...baseSupplier, code: "KEEP-THIS" }),
            });
            const { slug, code: originalCode } = (
                (await createRes.json()) as {
                    data: { slug: string; code: string };
                }
            ).data;

            const res = await app.request(`/api/app/suppliers/${slug}`, {
                method: "PUT",
                headers: json(superToken),
                body: JSON.stringify({ addresses: "Alamat Baru" }),
            });
            expect(res.status).toBe(200);
            const body = (await res.json()) as { data: { code: string } };
            expect(body.data.code).toBe(originalCode);
        });

        it("400 — duplicate code", async () => {
            // Supplier A dengan code TAKEN
            await app.request("/api/app/suppliers", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify({ ...baseSupplier, code: "TAKEN" }),
            });
            // Supplier B, coba update ke code TAKEN
            const bRes = await app.request("/api/app/suppliers", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify({
                    ...baseSupplier,
                    name: "PT B",
                    phone: "0877777777",
                }),
            });
            const bSlug = ((await bRes.json()) as { data: { slug: string } })
                .data.slug;

            const res = await app.request(`/api/app/suppliers/${bSlug}`, {
                method: "PUT",
                headers: json(superToken),
                body: JSON.stringify({ code: "TAKEN" }),
            });
            expect(res.status).toBe(400);
            const body = (await res.json()) as { message: string };
            expect(body.message).toBe("Code supplier sudah digunakan");
        });
    });

    // ── Soft Delete & Restore ─────────────────────────────────────────────────
    describe("Soft Delete & Restore Flow", () => {
        it("soft deletes and restores supplier; slug unchanged throughout", async () => {
            const createRes = await app.request("/api/app/suppliers", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify(baseSupplier),
            });
            const slug = (
                (await createRes.json()) as { data: { slug: string } }
            ).data.slug;

            const delRes = await app.request(`/api/app/suppliers/${slug}`, {
                method: "DELETE",
                headers: auth(superToken),
            });
            expect(delRes.status).toBe(200);

            const detailRes = await app.request(`/api/app/suppliers/${slug}`, {
                headers: auth(superToken),
            });
            expect(detailRes.status).toBe(404);

            const restRes = await app.request(
                `/api/app/suppliers/${slug}/restore`,
                {
                    method: "POST",
                    headers: auth(superToken),
                },
            );
            expect(restRes.status).toBe(200);
        });
    });

    // ── Bulk Operations & Trash Clean ─────────────────────────────────────────
    describe("Bulk Operations & Trash Clean", () => {
        it("bulk deletes, bulk restores, and cleans trash", async () => {
            await app.request("/api/app/suppliers", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify({
                    ...baseSupplier,
                    name: "Bulk A",
                    phone: "08111",
                }),
            });
            await app.request("/api/app/suppliers", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify({
                    ...baseSupplier,
                    name: "Bulk B",
                    phone: "08222",
                }),
            });

            const bulkDelRes = await app.request("/api/app/suppliers/bulk", {
                method: "DELETE",
                headers: json(superToken),
                body: JSON.stringify({ slugs: ["bulk-a", "bulk-b"] }),
            });
            expect(bulkDelRes.status).toBe(200);

            const bulkRestoreRes = await app.request(
                "/api/app/suppliers/bulk/restore",
                {
                    method: "POST",
                    headers: json(superToken),
                    body: JSON.stringify({ slugs: ["bulk-a", "bulk-b"] }),
                },
            );
            expect(bulkRestoreRes.status).toBe(200);

            await app.request("/api/app/suppliers/bulk", {
                method: "DELETE",
                headers: json(superToken),
                body: JSON.stringify({ slugs: ["bulk-a", "bulk-b"] }),
            });

            const cleanRes = await app.request(
                "/api/app/suppliers/trash/clean",
                {
                    method: "DELETE",
                    headers: auth(superToken),
                },
            );
            expect(cleanRes.status).toBe(200);
        });
    });

    // ── Race condition ────────────────────────────────────────────────────────
    describe("Race condition", () => {
        it("2 concurrent POSTs with same manual code → 1 success + 1 error 400", async () => {
            const [r1, r2] = await Promise.all([
                app.request("/api/app/suppliers", {
                    method: "POST",
                    headers: json(superToken),
                    body: JSON.stringify({
                        name: "PT Race A",
                        source: "LOCAL",
                        currency: "IDR",
                        code: "RACE-CODE",
                    }),
                }),
                app.request("/api/app/suppliers", {
                    method: "POST",
                    headers: json(superToken),
                    body: JSON.stringify({
                        name: "PT Race B",
                        source: "LOCAL",
                        currency: "IDR",
                        code: "RACE-CODE",
                    }),
                }),
            ]);
            const statuses = [r1!.status, r2!.status].sort();
            expect(statuses).toEqual([200, 400].sort());
        });
    });
});
```

- [x] **Step 3: Jalankan semua tests**

```bash
cd api && bun test src/test/suppliers/
```

Expected: semua tests hijau (service + routes).

- [x] **Step 4: Typecheck final**

```bash
cd api && rtk tsc --noEmit
```

Expected: `0 errors`.

- [x] **Step 5: Commit**

```bash
cd api && rtk git add src/modules/application/suppliers/supplier.controller.ts src/test/suppliers/supplier.routes.test.ts && rtk git commit -m "feat(supplier): update controller logActivity + integration tests for code field"
```

---

## Self-Review

**Spec coverage:**

- §3 DB model + migration ✅ Task 1
- §4 Schema DTO (`RequestSupplierSchema` + `ResponseSupplierSchema`) ✅ Task 2
- §5.1 Slug immutable fix ✅ Task 3 (service) + Task 3 unit test "slug DOES NOT change"
- §5.2 `targetIncludes` helper ✅ Task 3 service
- §5.3 `buildCode` (format, sequential, pad, strip) ✅ Task 3 unit tests + service
- §5.4 `mapResponse` include `code` ✅ Task 3 service
- §5.5 `create()` auto-gen + P2002 ✅ Task 3 service
- §5.6 `update()` slug fix + normalize code ✅ Task 3 service
- §5.7 `list()` search by code ✅ Task 3 service + unit test
- §6 Controller logActivity desc ✅ Task 4
- §7 Error catalog (2 pesan baru) ✅ Task 3 P2002 handling + Task 4 integration test assertions
- §8.1 Unit tests semua skenario ✅ Task 3
- §8.2 Integration tests semua skenario ✅ Task 4
- §9 SOP Compliance — semua row N/A atau dipenuhi ✅

**Placeholder scan:** Tidak ada TBD/TODO. Semua steps punya code lengkap. ✅

**Type consistency:**

- `buildCode(name: string): Promise<string>` — dipakai di `create()` ✅
- `targetIncludes(target: unknown, field: string): boolean` — dipakai di `create()` dan `update()` ✅
- `mapResponse(row: Supplier): ResponseSupplierDTO` — `Supplier` dari Prisma, `ResponseSupplierDTO` dari schema Task 2 ✅
- Race condition test: uses `[r1!.status, r2!.status]` — `.sort()` pada kedua array sebelum compare ✅

**Note untuk eksekutor:** Test di Task 4 race condition menggunakan `.sort()` — `[200, 400].sort()` akan menghasilkan `[200, 400]` (numerik, bukan string sort). Jika test runner menggunakan string comparison, ganti sort comparator ke `.sort((a, b) => a - b)`.
