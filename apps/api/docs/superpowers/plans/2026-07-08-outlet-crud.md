# Outlet CRUD Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Outlet CRUD backend module (7 endpoints, mandatory FG-warehouse supply route) plus warehouse delete-guard and warehouse-detail `outlets` exposure, per spec `docs/superpowers/specs/2026-07-08-outlet-crud-design.md`.

**Architecture:** Standalone `Outlet` Prisma model mirroring the live `warehouse` module (uuid PK, immutable slug, unique `code` with auto-generate fallback) + `OutletWarehouse` junction (Cascade to outlet, Restrict to warehouse). Flat module files `src/modules/application/outlet/outlet.{schema,service,controller,route}.ts`. Warehouse module gains a supply guard and an `outlets` list in its detail response.

**Tech Stack:** Bun, Hono, Prisma v6 (PostgreSQL), Zod, PASETO auth, `bun test` (real test DB, serial).

## Global Constraints

- **R002:** every POST/PUT/PATCH/DELETE handler calls `await logActivity(c, ACTIVITY, desc)` after service success; GET never logs.
- **R003:** ≥2 DB mutations in one function → single `prisma.$transaction`.
- **R004:** responses via `sendSuccess(c, data, status)` (named export from `lib/api.response.ts`); never `c.json`.
- **R005:** schema file exports exactly the 4 base pairs (`Request/Response/Query/ParamOutletSchema` + DTO); no `RequestCreate*`/`RequestUpdate*`; `.partial()`/`Omit<>` at consumers only; nested objects inline.
- **R006:** route file `export default` the Hono instance.
- **R007:** single `update`/`delete` wrapped in try/catch mapping P2025 → `NotFoundError`, P2002 → `BadRequestError` via `src/lib/prisma-errors.ts` helpers.
- **D1:** only `*.service.ts` imports `config/prisma`.
- **Slug write-once:** slug generated at create from `name`; never regenerated on update.
- **Actor tracking:** every mutation sets `updated_by: actorEmail`; `actorEmail = (c.get("user") as RequestUser).email`.
- **Type safety:** no `any`, no lazy `unknown`; `tx: Prisma.TransactionClient`.
- **Status codes:** 201 create; P2002 dup → 400; FK-Restrict conflict → 409; never throw 500 manually.
- **Tests:** run with `NODE_ENV=test bun test --serial <path>` (or `bun run test <path>`); integration tokens via `encryptAccess` + `TEST_SUPERADMIN_ID`/`TEST_STAFF_ID` from `src/test/setup.js`.
- Commit messages: Conventional Commits (lefthook enforces); every commit must pass `check-conventions` + arch tests (pre-commit hook runs them).

---

### Task 1: Prisma — enum, models, back-relation, migration (incl. GIN trgm)

**Files:**

- Modify: `prisma/schema.prisma` (add `OutletType` enum + `Outlet` + `OutletWarehouse` models; add back-relation to `Warehouse` model at ~line 356)
- Create: `prisma/migrations/<ts>_outlet_crud/migration.sql` (generated, then hand-edited to append trgm indexes)

**Interfaces:**

- Produces: Prisma client delegates `prisma.outlet`, `prisma.outletWarehouse`; `OutletType` enum from `@prisma/client`; `Warehouse.outlet_supplies` relation. Column names exactly as below (snake_case, `@@map("outlets")` / `@@map("outlet_warehouses")`).

- [ ] **Step 1: Add models to `prisma/schema.prisma`**

Append after the `Warehouse` model block:

```prisma
enum OutletType {
  RETAIL
  ONLINE
  POPUP
}

model Outlet {
  id         String     @id @default(uuid())
  slug       String     @unique @db.VarChar(255)
  code       String     @unique @db.VarChar(50)
  name       String     @db.VarChar(100)
  type       OutletType @default(RETAIL)
  phone      String?    @db.VarChar(20)
  address    String?
  latitude   Decimal?   @db.Decimal(9, 6)
  longitude  Decimal?   @db.Decimal(9, 6)
  updated_by String?
  created_at DateTime   @default(now())
  updated_at DateTime   @updatedAt
  deleted_at DateTime?

  supplies OutletWarehouse[]

  @@index([deleted_at])
  @@index([deleted_at, updated_at])
  @@index([deleted_at, name])
  @@index([deleted_at, created_at])
  @@index([updated_at])
  @@index([created_at])
  @@index([name])
  @@index([type])
  @@map("outlets")
}

model OutletWarehouse {
  outlet_id    String
  warehouse_id String
  priority     Int
  created_at   DateTime @default(now())

  outlet    Outlet    @relation(fields: [outlet_id], references: [id], onDelete: Cascade)
  warehouse Warehouse @relation(fields: [warehouse_id], references: [id], onDelete: Restrict)

  @@id([outlet_id, warehouse_id])
  @@index([warehouse_id])
  @@map("outlet_warehouses")
}
```

Inside the existing `model Warehouse { ... }` block, add one line after `deleted_at DateTime?`:

```prisma
  outlet_supplies OutletWarehouse[]
```

- [ ] **Step 2: Validate schema**

Run: `bunx prisma validate`
Expected: `The schema at prisma/schema.prisma is valid 🚀`

- [ ] **Step 3: Create migration (draft), append trgm SQL**

Run: `bunx prisma migrate dev --name outlet_crud --create-only`

Then append to the generated `prisma/migrations/<ts>_outlet_crud/migration.sql`:

```sql
-- GIN trigram indexes for contains-insensitive search on name + code
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS "outlets_name_trgm" ON "outlets" USING GIN (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "outlets_code_trgm" ON "outlets" USING GIN (code gin_trgm_ops);
```

- [ ] **Step 4: Apply migration + regenerate client + sync test DB**

Run: `bunx prisma migrate dev`
Expected: migration applied, no drift.

Run: `bunx prisma generate`
Expected: client generated.

Run: `bun run test:setup`
Expected: test DB (`erp_v1_test`) migrated.

- [ ] **Step 5: Typecheck + commit**

Run: `rtk tsc --noEmit` — expected clean.

```bash
rtk git add prisma/ && git commit -m "feat(outlet): prisma Outlet + OutletWarehouse models with trgm indexes"
```

---

### Task 2: Zod schema + DTO (`outlet.schema.ts`) — TDD

**Files:**

- Create: `src/test/outlet/outlet.schema.test.ts`
- Create: `src/modules/application/outlet/outlet.schema.ts`

**Interfaces:**

- Consumes: `OutletType` from `@prisma/client` (Task 1).
- Produces: `RequestOutletSchema`/`RequestOutletDTO` (z.input), `ResponseOutletSchema`/`ResponseOutletDTO` (z.infer), `QueryOutletSchema`/`QueryOutletDTO` (z.input), `ParamOutletSchema`/`ParamOutletDTO` (z.input), `OUTLET_SORT_KEYS`. Request fields: `code?|null, name, type (default RETAIL), phone?|null, address?|null, latitude?|null, longitude?|null, supply_warehouse_slugs: string[] (min 1, max 20, unique)`. Response has `supplies: Array<{ warehouse_slug, name, priority }>`.

- [ ] **Step 1: Write failing test `src/test/outlet/outlet.schema.test.ts`**

```ts
import { describe, test, expect } from "bun:test";
import {
    RequestOutletSchema,
    QueryOutletSchema,
    ResponseOutletSchema,
} from "../../modules/application/outlet/outlet.schema.js";

describe("outlet.schema", () => {
    test("Request accepts valid payload; code/phone optional; type defaults RETAIL", () => {
        const parsed = RequestOutletSchema.parse({
            name: "Pakuwon Mall Surabaya",
            supply_warehouse_slugs: ["wh-fg-jakarta"],
        });
        expect(parsed.type).toBe("RETAIL");
        expect(parsed.code).toBeUndefined();
        expect(parsed.supply_warehouse_slugs).toEqual(["wh-fg-jakarta"]);
    });

    test("Request rejects code containing spaces", () => {
        expect(() =>
            RequestOutletSchema.parse({
                name: "Outlet X",
                code: "OUT PMS",
                supply_warehouse_slugs: ["wh-a"],
            }),
        ).toThrow();
    });

    test("Request rejects empty supply array", () => {
        expect(() =>
            RequestOutletSchema.parse({
                name: "Outlet X",
                supply_warehouse_slugs: [],
            }),
        ).toThrow("minimal 1 warehouse FG");
    });

    test("Request rejects duplicate supply slugs", () => {
        expect(() =>
            RequestOutletSchema.parse({
                name: "Outlet X",
                supply_warehouse_slugs: ["wh-a", "wh-a"],
            }),
        ).toThrow("duplikat");
    });

    test("Request rejects more than 20 supply slugs", () => {
        const slugs = Array.from({ length: 21 }, (_, i) => `wh-${i}`);
        expect(() =>
            RequestOutletSchema.parse({
                name: "Outlet X",
                supply_warehouse_slugs: slugs,
            }),
        ).toThrow("Maksimal 20");
    });

    test("Request rejects latitude out of range", () => {
        expect(() =>
            RequestOutletSchema.parse({
                name: "Outlet X",
                latitude: 200,
                supply_warehouse_slugs: ["wh-a"],
            }),
        ).toThrow();
    });

    test("Query coerces page/take, defaults sort, accepts type filter", () => {
        const q = QueryOutletSchema.parse({
            page: "2",
            take: "50",
            type: "ONLINE",
        });
        expect(q.page).toBe(2);
        expect(q.take).toBe(50);
        expect(q.sortBy).toBe("updated_at");
        expect(q.sortOrder).toBe("desc");
        expect(q.type).toBe("ONLINE");
    });

    test("Response parses a full row with supplies", () => {
        const ok = ResponseOutletSchema.safeParse({
            slug: "pakuwon-mall-surabaya",
            code: "OUT-PMS",
            name: "Pakuwon Mall Surabaya",
            type: "RETAIL",
            phone: null,
            address: null,
            latitude: null,
            longitude: null,
            updated_by: "a@b.c",
            created_at: new Date(),
            updated_at: new Date(),
            deleted_at: null,
            supplies: [
                {
                    warehouse_slug: "wh-fg-jakarta",
                    name: "WH FG Jakarta",
                    priority: 1,
                },
            ],
        });
        expect(ok.success).toBe(true);
    });
});
```

- [ ] **Step 2: Run test — expect FAIL**

Run: `bun run test src/test/outlet/outlet.schema.test.ts`
Expected: FAIL — cannot resolve `outlet.schema.js`.

- [ ] **Step 3: Create `src/modules/application/outlet/outlet.schema.ts`**

```ts
import { z } from "zod";
import { OutletType } from "@prisma/client";

export const RequestOutletSchema = z.object({
    code: z
        .string()
        .trim()
        .max(50, "Kode outlet maksimal 50 karakter")
        .regex(/^\S+$/, "Gunakan '_' (underscore) untuk spasi")
        .nullable()
        .optional(),
    name: z
        .string()
        .trim()
        .min(2, "Nama outlet minimal 2 karakter")
        .max(100, "Nama outlet maksimal 100 karakter"),
    type: z.enum(OutletType).default("RETAIL"),
    phone: z
        .string()
        .trim()
        .max(20, "Nomor telepon maksimal 20 karakter")
        .nullable()
        .optional(),
    address: z.string().trim().nullable().optional(),
    latitude: z.number().min(-90).max(90).nullable().optional(),
    longitude: z.number().min(-180).max(180).nullable().optional(),
    supply_warehouse_slugs: z
        .array(z.string().trim().min(1))
        .min(1, "Outlet harus di-supply oleh minimal 1 warehouse FG")
        .max(20, "Maksimal 20 warehouse pemasok per outlet")
        .refine(
            (a) => new Set(a).size === a.length,
            "Warehouse pemasok tidak boleh duplikat",
        ),
});
export type RequestOutletDTO = z.input<typeof RequestOutletSchema>;

export const ResponseOutletSchema = z.object({
    slug: z.string(),
    code: z.string(),
    name: z.string(),
    type: z.enum(OutletType),
    phone: z.string().nullable(),
    address: z.string().nullable(),
    latitude: z.number().nullable(),
    longitude: z.number().nullable(),
    updated_by: z.string().nullable(),
    created_at: z.date(),
    updated_at: z.date(),
    deleted_at: z.date().nullable(),
    supplies: z.array(
        z.object({
            warehouse_slug: z.string(),
            name: z.string(),
            priority: z.number(),
        }),
    ),
});
export type ResponseOutletDTO = z.infer<typeof ResponseOutletSchema>;

export const OUTLET_SORT_KEYS = [
    "code",
    "name",
    "type",
    "created_at",
    "updated_at",
] as const;

export const QueryOutletSchema = z.object({
    search: z.string().trim().optional(),
    type: z.enum(OutletType).optional(),
    trash: z.boolean().default(false).optional(),
    page: z.number().int().positive().default(1).optional(),
    take: z.number().int().positive().max(100).default(25).optional(),
    sortBy: z.enum(OUTLET_SORT_KEYS).default("updated_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryOutletDTO = z.input<typeof QueryOutletSchema>;

export const ParamOutletSchema = z.object({
    slug: z.string().trim().min(1, "Slug outlet tidak valid"),
});
export type ParamOutletDTO = z.input<typeof ParamOutletSchema>;
```

- [ ] **Step 4: Run test — expect PASS**

Run: `bun run test src/test/outlet/outlet.schema.test.ts`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
rtk git add src/modules/application/outlet/outlet.schema.ts src/test/outlet/outlet.schema.test.ts
git commit -m "feat(outlet): zod schema + DTO (4 base pairs, R005)"
```

---

### Task 3: Service (`outlet.service.ts`) — TDD

**Files:**

- Create: `src/test/outlet/outlet.service.test.ts`
- Create: `src/modules/application/outlet/outlet.service.ts`

**Interfaces:**

- Consumes: Task 1 delegates; Task 2 DTOs; `normalizeSlug` (`src/lib/utils/normalize-slug.ts`), `GetPagination` (`src/lib/utils/pagination.ts`), `NotFoundError`/`BadRequestError` (`src/lib/errors.ts`), `isPrismaUniqueError`/`isPrismaNotFoundError` (`src/lib/prisma-errors.ts`), `PaginatedResponse` (`src/types/index.ts`).
- Produces (used by Task 4 controller):
    - `list(query: QueryOutletDTO): Promise<PaginatedResponse<ResponseOutletDTO, QueryOutletDTO>>`
    - `detail(slug: string): Promise<ResponseOutletDTO>`
    - `create(data: RequestOutletDTO, actorEmail: string): Promise<ResponseOutletDTO>`
    - `update(slug: string, data: Partial<RequestOutletDTO>, actorEmail: string): Promise<ResponseOutletDTO>`
    - `softDelete(slug: string, actorEmail: string): Promise<{ deleted: boolean }>`
    - `restore(slug: string, actorEmail: string): Promise<{ restored: boolean }>`
    - `clean(actorEmail: string): Promise<{ deleted: number }>`

- [ ] **Step 1: Write failing tests `src/test/outlet/outlet.service.test.ts`**

Tests hit the real test DB (same pattern as `src/test/warehouse/warehouse.service.test.ts`). Fixture warehouses created directly via prisma; cleanup deletes outlets first (junction cascades), then fixture warehouses.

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
import { BadRequestError, NotFoundError } from "../../lib/errors.js";
import * as outletService from "../../modules/application/outlet/outlet.service.js";

const ACTOR = "outlet.test@test.local";

let fgSlug: string; // FINISH_GOODS warehouse
let fg2Slug: string; // second FG warehouse
let rmSlug: string; // RAW_MATERIAL warehouse
let trashedFgSlug: string; // soft-deleted FG warehouse

async function cleanupOutlets() {
    await prisma.outlet.deleteMany({}); // dedicated test DB; junction cascades
}

beforeAll(async () => {
    await cleanupOutlets();
    await prisma.warehouse.deleteMany({
        where: { slug: { startsWith: "outsvc-wh-" } },
    });
    const fg = await prisma.warehouse.create({
        data: {
            slug: "outsvc-wh-fg",
            name: "OUTSVC WH FG",
            type: ["FINISH_GOODS"],
            updated_by: ACTOR,
        },
    });
    const fg2 = await prisma.warehouse.create({
        data: {
            slug: "outsvc-wh-fg2",
            name: "OUTSVC WH FG2",
            type: ["FINISH_GOODS"],
            updated_by: ACTOR,
        },
    });
    const rm = await prisma.warehouse.create({
        data: {
            slug: "outsvc-wh-rm",
            name: "OUTSVC WH RM",
            type: ["RAW_MATERIAL"],
            updated_by: ACTOR,
        },
    });
    const trashedFg = await prisma.warehouse.create({
        data: {
            slug: "outsvc-wh-fg-trashed",
            name: "OUTSVC WH FG TRASHED",
            type: ["FINISH_GOODS"],
            updated_by: ACTOR,
            deleted_at: new Date(),
        },
    });
    fgSlug = fg.slug;
    fg2Slug = fg2.slug;
    rmSlug = rm.slug;
    trashedFgSlug = trashedFg.slug;
});

afterEach(cleanupOutlets);

afterAll(async () => {
    await cleanupOutlets();
    await prisma.warehouse.deleteMany({
        where: { slug: { startsWith: "outsvc-wh-" } },
    });
});

describe("outletService.create", () => {
    test("creates with generated slug, auto code from word initials, supplies priority by array order", async () => {
        const o = await outletService.create(
            {
                name: "Pakuwon Mall Surabaya",
                supply_warehouse_slugs: [fg2Slug, fgSlug],
            },
            ACTOR,
        );
        expect(o.slug).toBe("pakuwon-mall-surabaya");
        expect(o.code).toBe("OUT-PMS");
        expect(o.type).toBe("RETAIL");
        expect(o.updated_by).toBe(ACTOR);
        expect(o.supplies).toEqual([
            { warehouse_slug: fg2Slug, name: "OUTSVC WH FG2", priority: 1 },
            { warehouse_slug: fgSlug, name: "OUTSVC WH FG", priority: 2 },
        ]);
    });

    test("single-word name → code from first 3 letters", async () => {
        const o = await outletService.create(
            { name: "Tunjungan", supply_warehouse_slugs: [fgSlug] },
            ACTOR,
        );
        expect(o.code).toBe("OUT-TUN");
    });

    test("auto-code collision gets -2 suffix", async () => {
        await outletService.create(
            { name: "Pakuwon Mall Surabaya", supply_warehouse_slugs: [fgSlug] },
            ACTOR,
        );
        const second = await outletService.create(
            { name: "Pakuwon Mall Sidoarjo", supply_warehouse_slugs: [fgSlug] },
            ACTOR,
        );
        expect(second.code).toBe("OUT-PMS-2");
    });

    test("manual code used verbatim; duplicate manual code → BadRequestError", async () => {
        const o = await outletService.create(
            {
                name: "Outlet Manual",
                code: "OUT_MANUAL",
                supply_warehouse_slugs: [fgSlug],
            },
            ACTOR,
        );
        expect(o.code).toBe("OUT_MANUAL");
        await expect(
            outletService.create(
                {
                    name: "Outlet Manual Dua",
                    code: "OUT_MANUAL",
                    supply_warehouse_slugs: [fgSlug],
                },
                ACTOR,
            ),
        ).rejects.toThrow("sudah digunakan");
    });

    test("unknown supply slug → 400 with slug list; trashed warehouse rejected", async () => {
        await expect(
            outletService.create(
                { name: "Outlet X", supply_warehouse_slugs: ["nope-wh"] },
                ACTOR,
            ),
        ).rejects.toThrow("tidak ditemukan / sudah dihapus: nope-wh");
        await expect(
            outletService.create(
                { name: "Outlet X", supply_warehouse_slugs: [trashedFgSlug] },
                ACTOR,
            ),
        ).rejects.toThrow("tidak ditemukan / sudah dihapus");
    });

    test("non-FG warehouse → 400 with slug list", async () => {
        await expect(
            outletService.create(
                { name: "Outlet X", supply_warehouse_slugs: [rmSlug] },
                ACTOR,
            ),
        ).rejects.toThrow(`bukan tipe FINISH_GOODS: ${"outsvc-wh-rm"}`);
    });

    test("race: 2 parallel creates with same manual code → 1 success + 1 BadRequestError", async () => {
        const results = await Promise.allSettled([
            outletService.create(
                {
                    name: "Race One",
                    code: "OUT_RACE",
                    supply_warehouse_slugs: [fgSlug],
                },
                ACTOR,
            ),
            outletService.create(
                {
                    name: "Race Two",
                    code: "OUT_RACE",
                    supply_warehouse_slugs: [fgSlug],
                },
                ACTOR,
            ),
        ]);
        const ok = results.filter((r) => r.status === "fulfilled");
        const err = results.filter((r) => r.status === "rejected");
        expect(ok.length).toBe(1);
        expect(err.length).toBe(1);
        expect((err[0]! as PromiseRejectedResult).reason).toBeInstanceOf(
            BadRequestError,
        );
    });
});

describe("outletService.detail / update", () => {
    test("detail unknown slug → NotFoundError", async () => {
        await expect(outletService.detail("nope-nope")).rejects.toThrow(
            "Outlet tidak ditemukan",
        );
    });

    test("update name keeps slug (write-once); code updatable; phone null round-trip", async () => {
        const created = await outletService.create(
            {
                name: "Outlet Orig",
                phone: "0811",
                supply_warehouse_slugs: [fgSlug],
            },
            ACTOR,
        );
        const updated = await outletService.update(
            created.slug,
            { name: "Outlet Renamed", code: "OUT_NEW", phone: null },
            ACTOR,
        );
        expect(updated.slug).toBe(created.slug);
        expect(updated.name).toBe("Outlet Renamed");
        expect(updated.code).toBe("OUT_NEW");
        expect(updated.phone).toBeNull();
    });

    test("supply present → full replace with new priorities; absent → junction preserved", async () => {
        const created = await outletService.create(
            {
                name: "Outlet Supply",
                supply_warehouse_slugs: [fgSlug, fg2Slug],
            },
            ACTOR,
        );
        const untouched = await outletService.update(
            created.slug,
            { name: "Outlet Supply 2" },
            ACTOR,
        );
        expect(untouched.supplies.map((s) => s.warehouse_slug)).toEqual([
            fgSlug,
            fg2Slug,
        ]);

        const replaced = await outletService.update(
            created.slug,
            { supply_warehouse_slugs: [fg2Slug] },
            ACTOR,
        );
        expect(replaced.supplies).toEqual([
            { warehouse_slug: fg2Slug, name: "OUTSVC WH FG2", priority: 1 },
        ]);
    });

    test("update unknown slug → NotFoundError", async () => {
        await expect(
            outletService.update("nope-nope", { name: "X Y" }, ACTOR),
        ).rejects.toThrow(NotFoundError);
    });
});

describe("outletService.list", () => {
    test("filters type + search on name/code, excludes trash by default, trash toggle works", async () => {
        const retail = await outletService.create(
            { name: "List Retail", supply_warehouse_slugs: [fgSlug] },
            ACTOR,
        );
        const online = await outletService.create(
            {
                name: "List Online",
                type: "ONLINE",
                supply_warehouse_slugs: [fgSlug],
            },
            ACTOR,
        );
        await outletService.softDelete(online.slug, ACTOR);

        const onlyRetail = await outletService.list({
            type: "RETAIL",
            search: "List",
        });
        expect(onlyRetail.items.every((i) => i.type === "RETAIL")).toBe(true);
        expect(onlyRetail.items.some((i) => i.slug === retail.slug)).toBe(true);

        const byCode = await outletService.list({ search: retail.code });
        expect(byCode.items.some((i) => i.slug === retail.slug)).toBe(true);

        const active = await outletService.list({});
        expect(active.items.some((i) => i.slug === online.slug)).toBe(false);

        const trash = await outletService.list({ trash: true });
        expect(trash.items.some((i) => i.slug === online.slug)).toBe(true);
        expect(trash.query.trash).toBe(true); // echo-back
    });
});

describe("outletService soft-delete / restore / clean", () => {
    test("soft→restore round-trip preserves supplies; double ops → BadRequestError", async () => {
        const o = await outletService.create(
            { name: "Outlet Trash", supply_warehouse_slugs: [fgSlug, fg2Slug] },
            ACTOR,
        );
        await outletService.softDelete(o.slug, ACTOR);
        await expect(outletService.softDelete(o.slug, ACTOR)).rejects.toThrow(
            "sudah berada di trash",
        );

        const restored = await outletService.restore(o.slug, ACTOR);
        expect(restored.restored).toBe(true);
        await expect(outletService.restore(o.slug, ACTOR)).rejects.toThrow(
            "tidak di trash",
        );

        const after = await outletService.detail(o.slug);
        expect(after.supplies.length).toBe(2);
    });

    test("clean purges trash + junctions; empty trash → BadRequestError", async () => {
        const o = await outletService.create(
            { name: "Outlet Cleanme", supply_warehouse_slugs: [fgSlug] },
            ACTOR,
        );
        await outletService.softDelete(o.slug, ACTOR);
        const res = await outletService.clean(ACTOR);
        expect(res.deleted).toBeGreaterThanOrEqual(1);
        const junctions = await prisma.outletWarehouse.count({});
        expect(junctions).toBe(0);
        await expect(outletService.clean(ACTOR)).rejects.toThrow(
            "Tidak ada outlet di trash",
        );
    });
});
```

- [ ] **Step 2: Run tests — expect FAIL**

Run: `bun run test src/test/outlet/outlet.service.test.ts`
Expected: FAIL — cannot resolve `outlet.service.js`.

- [ ] **Step 3: Create `src/modules/application/outlet/outlet.service.ts`**

```ts
import { Prisma } from "@prisma/client";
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
    RequestOutletDTO,
    ResponseOutletDTO,
    QueryOutletDTO,
} from "./outlet.schema.js";

const supplyInclude = {
    supplies: {
        include: { warehouse: true },
        orderBy: { priority: "asc" as const },
    },
};

type OutletWithSupplies = Prisma.OutletGetPayload<{
    include: typeof supplyInclude;
}>;

const mapResponse = (o: OutletWithSupplies): ResponseOutletDTO => ({
    slug: o.slug,
    code: o.code,
    name: o.name,
    type: o.type,
    phone: o.phone,
    address: o.address,
    latitude: o.latitude != null ? Number(o.latitude) : null,
    longitude: o.longitude != null ? Number(o.longitude) : null,
    updated_by: o.updated_by,
    created_at: o.created_at,
    updated_at: o.updated_at,
    deleted_at: o.deleted_at,
    supplies: o.supplies.map((s) => ({
        warehouse_slug: s.warehouse.slug,
        name: s.warehouse.name,
        priority: s.priority,
    })),
});

const generateOutletSlug = async (name: string): Promise<string> => {
    const base = normalizeSlug(name);
    let slug = base;
    let counter = 2;
    while (
        await prisma.outlet.findFirst({ where: { slug }, select: { id: true } })
    ) {
        slug = `${base}-${counter++}`;
    }
    return slug;
};

const generateOutletCode = async (name: string): Promise<string> => {
    const words = name.trim().split(/\s+/).filter(Boolean);
    const initials =
        words.length >= 2
            ? words.map((w) => w[0]!).join("")
            : name.trim().slice(0, 3);
    const cleaned = initials.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const base = cleaned ? `OUT-${cleaned}` : "OUT-OUTLET";
    let code = base;
    let counter = 2;
    while (
        await prisma.outlet.findFirst({ where: { code }, select: { id: true } })
    ) {
        code = `${base}-${counter++}`;
    }
    return code;
};

// Resolves supply slugs → warehouse ids in input order (priority = idx + 1).
const resolveSupplyWarehouses = async (
    tx: Prisma.TransactionClient,
    slugs: string[],
): Promise<string[]> => {
    const warehouses = await tx.warehouse.findMany({
        where: { slug: { in: slugs }, deleted_at: null },
        select: { id: true, slug: true, type: true },
    });
    const bySlug = new Map(warehouses.map((w) => [w.slug, w]));
    const missing = slugs.filter((s) => !bySlug.has(s));
    if (missing.length > 0) {
        throw new BadRequestError(
            `Warehouse berikut tidak ditemukan / sudah dihapus: ${missing.join(", ")}`,
        );
    }
    const nonFg = slugs.filter(
        (s) => !bySlug.get(s)!.type.includes("FINISH_GOODS"),
    );
    if (nonFg.length > 0) {
        throw new BadRequestError(
            `Warehouse berikut bukan tipe FINISH_GOODS: ${nonFg.join(", ")}`,
        );
    }
    return slugs.map((s) => bySlug.get(s)!.id);
};

export const list = async (
    query: QueryOutletDTO,
): Promise<PaginatedResponse<ResponseOutletDTO, QueryOutletDTO>> => {
    const { skip, take } = GetPagination(
        Number(query.page ?? 1),
        Number(query.take ?? 25),
    );

    const where: Prisma.OutletWhereInput = {
        deleted_at: query.trash ? { not: null } : null,
        ...(query.type && { type: query.type }),
        ...(query.search && {
            OR: [
                { name: { contains: query.search, mode: "insensitive" } },
                { code: { contains: query.search, mode: "insensitive" } },
            ],
        }),
    };

    const sortBy = query.sortBy ?? "updated_at";
    const sortOrder = query.sortOrder ?? "desc";

    const [items, total] = await Promise.all([
        prisma.outlet.findMany({
            where,
            skip,
            take,
            orderBy: { [sortBy]: sortOrder },
            include: supplyInclude,
        }),
        prisma.outlet.count({ where }),
    ]);

    return {
        items: items.map(mapResponse),
        total,
        page: Number(query.page ?? 1),
        take,
        query,
    };
};

export const detail = async (slug: string): Promise<ResponseOutletDTO> => {
    const o = await prisma.outlet.findFirst({
        where: { slug },
        include: supplyInclude,
    });
    if (!o) throw new NotFoundError("Outlet tidak ditemukan");
    return mapResponse(o);
};

export const create = async (
    data: RequestOutletDTO,
    actorEmail: string,
): Promise<ResponseOutletDTO> => {
    try {
        const slug = await generateOutletSlug(data.name);
        const code = data.code ?? (await generateOutletCode(data.name));
        const created = await prisma.$transaction(async (tx) => {
            const warehouseIds = await resolveSupplyWarehouses(
                tx,
                data.supply_warehouse_slugs,
            );
            const outlet = await tx.outlet.create({
                data: {
                    slug,
                    code,
                    name: data.name,
                    type: data.type,
                    phone: data.phone ?? null,
                    address: data.address ?? null,
                    latitude:
                        data.latitude != null ? Number(data.latitude) : null,
                    longitude:
                        data.longitude != null ? Number(data.longitude) : null,
                    updated_by: actorEmail,
                },
            });
            await tx.outletWarehouse.createMany({
                data: warehouseIds.map((warehouse_id, idx) => ({
                    outlet_id: outlet.id,
                    warehouse_id,
                    priority: idx + 1,
                })),
            });
            return tx.outlet.findUniqueOrThrow({
                where: { id: outlet.id },
                include: supplyInclude,
            });
        });
        return mapResponse(created);
    } catch (err) {
        if (isPrismaUniqueError(err))
            throw new BadRequestError("Kode/slug outlet sudah digunakan");
        throw err;
    }
};

export const update = async (
    slug: string,
    data: Partial<RequestOutletDTO>,
    actorEmail: string,
): Promise<ResponseOutletDTO> => {
    const existing = await prisma.outlet.findFirst({
        where: { slug },
        select: { id: true },
    });
    if (!existing) throw new NotFoundError("Outlet tidak ditemukan");
    try {
        const updated = await prisma.$transaction(async (tx) => {
            if (data.supply_warehouse_slugs !== undefined) {
                const warehouseIds = await resolveSupplyWarehouses(
                    tx,
                    data.supply_warehouse_slugs,
                );
                await tx.outletWarehouse.deleteMany({
                    where: { outlet_id: existing.id },
                });
                await tx.outletWarehouse.createMany({
                    data: warehouseIds.map((warehouse_id, idx) => ({
                        outlet_id: existing.id,
                        warehouse_id,
                        priority: idx + 1,
                    })),
                });
            }
            await tx.outlet.update({
                where: { id: existing.id },
                data: {
                    code: data.code ?? undefined, // null/absent = keep; slug never regenerated
                    name: data.name,
                    type: data.type,
                    phone: data.phone,
                    address: data.address,
                    latitude:
                        data.latitude !== undefined
                            ? data.latitude != null
                                ? Number(data.latitude)
                                : null
                            : undefined,
                    longitude:
                        data.longitude !== undefined
                            ? data.longitude != null
                                ? Number(data.longitude)
                                : null
                            : undefined,
                    updated_by: actorEmail,
                },
            });
            return tx.outlet.findUniqueOrThrow({
                where: { id: existing.id },
                include: supplyInclude,
            });
        });
        return mapResponse(updated);
    } catch (err) {
        if (isPrismaUniqueError(err))
            throw new BadRequestError("Kode/slug outlet sudah digunakan");
        if (isPrismaNotFoundError(err))
            throw new NotFoundError("Outlet tidak ditemukan");
        throw err;
    }
};

export const softDelete = async (
    slug: string,
    actorEmail: string,
): Promise<{ deleted: boolean }> => {
    const o = await prisma.outlet.findFirst({
        where: { slug },
        select: { id: true, deleted_at: true },
    });
    if (!o) throw new NotFoundError("Outlet tidak ditemukan");
    if (o.deleted_at) throw new BadRequestError("Outlet sudah berada di trash");
    try {
        await prisma.outlet.update({
            where: { id: o.id },
            data: { deleted_at: new Date(), updated_by: actorEmail },
        });
        return { deleted: true };
    } catch (err) {
        if (isPrismaNotFoundError(err))
            throw new NotFoundError("Outlet tidak ditemukan");
        throw err;
    }
};

export const restore = async (
    slug: string,
    actorEmail: string,
): Promise<{ restored: boolean }> => {
    const o = await prisma.outlet.findFirst({
        where: { slug },
        select: { id: true, deleted_at: true },
    });
    if (!o) throw new NotFoundError("Outlet tidak ditemukan");
    if (!o.deleted_at) throw new BadRequestError("Outlet tidak di trash");
    try {
        await prisma.outlet.update({
            where: { id: o.id },
            data: { deleted_at: null, updated_by: actorEmail },
        });
        return { restored: true };
    } catch (err) {
        if (isPrismaNotFoundError(err))
            throw new NotFoundError("Outlet tidak ditemukan");
        throw err;
    }
};

export const clean = async (
    _actorEmail: string,
): Promise<{ deleted: number }> => {
    const count = await prisma.outlet.count({
        where: { deleted_at: { not: null } },
    });
    if (count === 0) throw new BadRequestError("Tidak ada outlet di trash");
    const result = await prisma.outlet.deleteMany({
        where: { deleted_at: { not: null } },
    });
    return { deleted: result.count };
};
```

- [ ] **Step 4: Run tests — expect PASS**

Run: `bun run test src/test/outlet/outlet.service.test.ts`
Expected: all pass.

- [ ] **Step 5: Typecheck + commit**

Run: `rtk tsc --noEmit` — expected clean (no `any`; `tx` typed via `Prisma.TransactionClient`).

```bash
rtk git add src/modules/application/outlet/outlet.service.ts src/test/outlet/outlet.service.test.ts
git commit -m "feat(outlet): service layer with supply-route transaction + code autogen"
```

---

### Task 4: Controller + routes + permissions + mount — integration TDD

**Files:**

- Create: `src/test/outlet/outlet.routes.test.ts`
- Create: `src/modules/application/outlet/outlet.controller.ts`
- Create: `src/modules/application/outlet/outlet.route.ts`
- Modify: `src/lib/permissions.ts` (add `OUTLET` block after `WAREHOUSE`, ~line 58)
- Modify: `src/modules/application/app.routes.ts` (import + mount after `/warehouse`)

**Interfaces:**

- Consumes: Task 3 service functions; Task 2 schemas; `sendSuccess` (`src/lib/api.response.ts`), `getValidated`/`validate` (`src/lib/validator.ts`), `logActivity` (`src/lib/activity-logger.ts`), `requirePerm` (`src/middleware/permission.ts`), `RequestUser` (`src/types/index.ts`).
- Produces: routes mounted at `/api/app/outlet`; permission keys `outlet:read|create|update|delete|restore`.

- [ ] **Step 1: Write failing integration test `src/test/outlet/outlet.routes.test.ts`**

```ts
import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { ResponseOutletSchema } from "../../modules/application/outlet/outlet.schema.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);

let superToken: string;
let noPermToken: string;
let fgSlug: string;

async function cleanup() {
    await prisma.outlet.deleteMany({});
    await prisma.warehouse.deleteMany({
        where: { slug: { startsWith: "outrt-wh-" } },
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
    const fg = await prisma.warehouse.create({
        data: {
            slug: "outrt-wh-fg",
            name: "OUTRT WH FG",
            type: ["FINISH_GOODS"],
            updated_by: "rt@test.local",
        },
    });
    fgSlug = fg.slug;
});
afterAll(cleanup);

const auth = (t: string) => ({
    Authorization: `Bearer ${t}`,
    "Content-Type": "application/json",
});

describe("outlet routes", () => {
    test("GET / without token → 401; without perm → 403", async () => {
        const anon = await app.request("/api/app/outlet");
        expect(anon.status).toBe(401);
        const forbidden = await app.request("/api/app/outlet", {
            headers: auth(noPermToken),
        });
        expect(forbidden.status).toBe(403);
    });

    test("POST / creates → 201 with valid Response shape incl. supplies", async () => {
        const res = await app.request("/api/app/outlet", {
            method: "POST",
            headers: auth(superToken),
            body: JSON.stringify({
                name: "RT Outlet Satu",
                supply_warehouse_slugs: [fgSlug],
            }),
        });
        expect(res.status).toBe(201);
        const body = await res.json();
        expect(ResponseOutletSchema.safeParse(body.data).success).toBe(true);
        expect(body.data.supplies[0].warehouse_slug).toBe(fgSlug);
    });

    test("POST / with empty supply array → 400 (zod)", async () => {
        const res = await app.request("/api/app/outlet", {
            method: "POST",
            headers: auth(superToken),
            body: JSON.stringify({
                name: "RT Outlet Invalid",
                supply_warehouse_slugs: [],
            }),
        });
        expect(res.status).toBe(400);
    });

    test("GET /:slug → 200; unknown slug → 404", async () => {
        const ok = await app.request("/api/app/outlet/rt-outlet-satu", {
            headers: auth(superToken),
        });
        expect(ok.status).toBe(200);
        const miss = await app.request("/api/app/outlet/does-not-exist", {
            headers: auth(superToken),
        });
        expect(miss.status).toBe(404);
    });

    test("GET / list → 200 with items", async () => {
        const res = await app.request("/api/app/outlet?search=RT+Outlet", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(Array.isArray(body.data.items)).toBe(true);
    });

    test("PUT /:slug partial update → 200", async () => {
        const res = await app.request("/api/app/outlet/rt-outlet-satu", {
            method: "PUT",
            headers: auth(superToken),
            body: JSON.stringify({ phone: "0812345" }),
        });
        expect(res.status).toBe(200);
    });

    test("DELETE /:slug → 200, PATCH /restore/:slug → 200, DELETE /clean → 200", async () => {
        const del = await app.request("/api/app/outlet/rt-outlet-satu", {
            method: "DELETE",
            headers: auth(superToken),
        });
        expect(del.status).toBe(200);

        const restore = await app.request(
            "/api/app/outlet/restore/rt-outlet-satu",
            {
                method: "PATCH",
                headers: auth(superToken),
            },
        );
        expect(restore.status).toBe(200);

        await app.request("/api/app/outlet/rt-outlet-satu", {
            method: "DELETE",
            headers: auth(superToken),
        });
        const clean = await app.request("/api/app/outlet/clean", {
            method: "DELETE",
            headers: auth(superToken),
        });
        expect(clean.status).toBe(200);
    });
});
```

- [ ] **Step 2: Run test — expect FAIL**

Run: `bun run test src/test/outlet/outlet.routes.test.ts`
Expected: FAIL — 404 on `/api/app/outlet` (route not mounted) / missing permission keys.

- [ ] **Step 3: Add `OUTLET` permission block in `src/lib/permissions.ts`**

Insert after the `WAREHOUSE` block (inside `_PERMISSIONS`, before `} as const;`):

```ts
  OUTLET: {
    READ:    { key: 'outlet:read',    description: 'Lihat data outlet' },
    CREATE:  { key: 'outlet:create',  description: 'Tambah outlet' },
    UPDATE:  { key: 'outlet:update',  description: 'Edit outlet' },
    DELETE:  { key: 'outlet:delete',  description: 'Soft-delete / clean outlet' },
    RESTORE: { key: 'outlet:restore', description: 'Restore outlet dari trash' },
  },
```

- [ ] **Step 4: Create `src/modules/application/outlet/outlet.controller.ts`**

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../lib/api.response.js";
import { getValidated } from "../../../lib/validator.js";
import { logActivity } from "../../../lib/activity-logger.js";
import * as outletService from "./outlet.service.js";
import type {
    RequestOutletDTO,
    QueryOutletDTO,
    ParamOutletDTO,
} from "./outlet.schema.js";
import type { RequestUser } from "../../../types/index.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryOutletDTO>(c, "query");
    return sendSuccess(c, await outletService.list(query), 200);
};

export const detailHandler = async (c: Context) => {
    const { slug } = getValidated<ParamOutletDTO>(c, "param");
    return sendSuccess(c, await outletService.detail(slug), 200);
};

export const createHandler = async (c: Context) => {
    const body = getValidated<RequestOutletDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await outletService.create(body, actorEmail);
    await logActivity(c, "CREATE", `Outlet: ${data.code}`);
    return sendSuccess(c, data, 201);
};

export const updateHandler = async (c: Context) => {
    const { slug } = getValidated<ParamOutletDTO>(c, "param");
    const body = getValidated<Partial<RequestOutletDTO>>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await outletService.update(slug, body, actorEmail);
    await logActivity(c, "UPDATE", `Outlet #${slug}: ${data.name}`);
    return sendSuccess(c, data, 200);
};

export const softDeleteHandler = async (c: Context) => {
    const { slug } = getValidated<ParamOutletDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await outletService.softDelete(slug, actorEmail);
    await logActivity(c, "DELETE", `Soft-delete Outlet #${slug}`);
    return sendSuccess(c, data, 200);
};

export const restoreHandler = async (c: Context) => {
    const { slug } = getValidated<ParamOutletDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await outletService.restore(slug, actorEmail);
    await logActivity(c, "UPDATE", `Restore Outlet #${slug}`);
    return sendSuccess(c, data, 200);
};

export const cleanHandler = async (c: Context) => {
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await outletService.clean(actorEmail);
    await logActivity(c, "CLEAN", "Outlet");
    return sendSuccess(c, data, 200);
};
```

- [ ] **Step 5: Create `src/modules/application/outlet/outlet.route.ts`**

```ts
import { Hono } from "hono";
import { requirePerm } from "../../../middleware/permission.js";
import { validate } from "../../../lib/validator.js";
import {
    RequestOutletSchema,
    QueryOutletSchema,
    ParamOutletSchema,
} from "./outlet.schema.js";
import {
    listHandler,
    detailHandler,
    createHandler,
    updateHandler,
    softDeleteHandler,
    restoreHandler,
    cleanHandler,
} from "./outlet.controller.js";
import type { RequestUser } from "../../../types/index.js";

const outletRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Specific paths — MUST come before /:slug
outletRoute.delete("/clean", requirePerm("outlet:delete"), cleanHandler);

outletRoute.patch(
    "/restore/:slug",
    requirePerm("outlet:restore"),
    validate("param", ParamOutletSchema),
    restoreHandler,
);

// Collection routes
outletRoute.get(
    "/",
    requirePerm("outlet:read"),
    validate("query", QueryOutletSchema),
    listHandler,
);

outletRoute.post(
    "/",
    requirePerm("outlet:create"),
    validate("json", RequestOutletSchema),
    createHandler,
);

// Resource routes — /:slug last
outletRoute.put(
    "/:slug",
    requirePerm("outlet:update"),
    validate("param", ParamOutletSchema),
    validate("json", RequestOutletSchema.partial()),
    updateHandler,
);

outletRoute.get(
    "/:slug",
    requirePerm("outlet:read"),
    validate("param", ParamOutletSchema),
    detailHandler,
);

outletRoute.delete(
    "/:slug",
    requirePerm("outlet:delete"),
    validate("param", ParamOutletSchema),
    softDeleteHandler,
);

export default outletRoute;
```

- [ ] **Step 6: Mount in `src/modules/application/app.routes.ts`**

Add import (after `warehouseRoute` import):

```ts
import outletRoute from "./outlet/outlet.route.js";
```

Add mount (after `/warehouse` line):

```ts
appRoutes.route("/outlet", outletRoute);
```

- [ ] **Step 7: Run integration tests — expect PASS**

Run: `bun run test src/test/outlet/outlet.routes.test.ts`
Expected: all pass (201 create, 401/403 gates, 404 unknown, restore/clean 200).

- [ ] **Step 8: Typecheck + commit**

Run: `rtk tsc --noEmit` — expected clean.

```bash
rtk git add src/modules/application/outlet/ src/lib/permissions.ts src/modules/application/app.routes.ts src/test/outlet/outlet.routes.test.ts
git commit -m "feat(outlet): controller + routes + permissions + mount at /api/app/outlet"
```

> Note: new permission keys require RBAC re-seed on deploy (`bun run db:seed`) — mention in PR description.

---

### Task 5: Warehouse — detail `outlets` + delete guard — TDD

**Files:**

- Modify: `src/modules/application/warehouse/warehouse.schema.ts` (add `outlets` to `ResponseWarehouseSchema`)
- Modify: `src/modules/application/warehouse/warehouse.service.ts` (`detail`/`update` include outlets; `create` returns `outlets: []`; `list` returns `Omit<...,"outlets">`; guard in `softDelete` + `clean`)
- Modify: `src/test/warehouse/warehouse.schema.test.ts` (fix "Response parses a full row" — add `outlets: []`)
- Modify: `src/test/warehouse/warehouse.service.test.ts` (add guard + outlets cases)

**Interfaces:**

- Consumes: `prisma.outletWarehouse` delegate + `Warehouse.outlet_supplies` relation (Task 1); `outletService.create`/`softDelete` (Task 3, used as test fixtures); `ConflictError` from `src/lib/errors.ts`.
- Produces: `ResponseWarehouseDTO` gains `outlets: Array<{ slug, code, name, type: OutletType, priority, deleted_at }>`; `warehouseService.list` item type becomes `Omit<ResponseWarehouseDTO, "outlets">`.

- [ ] **Step 1: Update schema test — add `outlets` to the full-row parse + omission check**

In `src/test/warehouse/warehouse.schema.test.ts`, extend the "Response parses a full row" payload with:

```ts
            outlets: [],
```

and add a new test at the bottom of the describe block:

```ts
test("Response requires outlets field", () => {
    const missing = ResponseWarehouseSchema.safeParse({
        slug: "gudang-x",
        name: "Gudang X",
        type: ["FINISH_GOODS"],
        address: null,
        latitude: null,
        longitude: null,
        updated_by: null,
        created_at: new Date(),
        updated_at: new Date(),
        deleted_at: null,
    });
    expect(missing.success).toBe(false);
});
```

- [ ] **Step 2: Add guard/outlets service tests to `src/test/warehouse/warehouse.service.test.ts`**

Add imports at top:

```ts
import { ConflictError } from "../../lib/errors.js";
import * as outletService from "../../modules/application/outlet/outlet.service.js";
```

Extend `cleanup()` to also remove test outlets (outlets first — warehouse FK is Restrict):

```ts
async function cleanup() {
    await prisma.outlet.deleteMany({
        where: { name: { startsWith: "WH-TEST-" } },
    });
    await prisma.warehouse.deleteMany({
        where: { name: { startsWith: "WH-TEST-" } },
    });
}
```

Add new describe block:

```ts
describe("warehouse supply guard + detail outlets", () => {
    test("softDelete blocked while supplying an active outlet; allowed after outlet trashed", async () => {
        const wh = await warehouseService.create(
            { name: "WH-TEST-Guard", type: ["FINISH_GOODS"] },
            ACTOR,
        );
        const outlet = await outletService.create(
            { name: "WH-TEST-Outlet Guard", supply_warehouse_slugs: [wh.slug] },
            ACTOR,
        );

        await expect(
            warehouseService.softDelete(wh.slug, ACTOR),
        ).rejects.toThrow("masih menjadi pemasok outlet aktif");

        await outletService.softDelete(outlet.slug, ACTOR);
        const res = await warehouseService.softDelete(wh.slug, ACTOR);
        expect(res.deleted).toBe(true);
    });

    test("clean → 409 ConflictError while trashed warehouse still referenced by junction", async () => {
        const wh = await warehouseService.create(
            { name: "WH-TEST-CleanRef", type: ["FINISH_GOODS"] },
            ACTOR,
        );
        const outlet = await outletService.create(
            {
                name: "WH-TEST-Outlet CleanRef",
                supply_warehouse_slugs: [wh.slug],
            },
            ACTOR,
        );
        await outletService.softDelete(outlet.slug, ACTOR);
        await warehouseService.softDelete(wh.slug, ACTOR);

        await expect(warehouseService.clean(ACTOR)).rejects.toThrow(
            ConflictError,
        );

        // hard-delete the outlet → junction cascades → clean succeeds
        await outletService.clean(ACTOR);
        const res = await warehouseService.clean(ACTOR);
        expect(res.deleted).toBeGreaterThanOrEqual(1);
    });

    test("detail exposes outlets (sorted by name, incl. trashed with deleted_at); list omits the field", async () => {
        const wh = await warehouseService.create(
            { name: "WH-TEST-Detail", type: ["FINISH_GOODS"] },
            ACTOR,
        );
        const oB = await outletService.create(
            { name: "WH-TEST-Outlet Bravo", supply_warehouse_slugs: [wh.slug] },
            ACTOR,
        );
        const oA = await outletService.create(
            { name: "WH-TEST-Outlet Alpha", supply_warehouse_slugs: [wh.slug] },
            ACTOR,
        );
        await outletService.softDelete(oB.slug, ACTOR);

        const detail = await warehouseService.detail(wh.slug);
        expect(detail.outlets.map((o) => o.slug)).toEqual([oA.slug, oB.slug]); // name asc
        expect(detail.outlets[0]!.deleted_at).toBeNull();
        expect(detail.outlets[1]!.deleted_at).not.toBeNull();
        expect(detail.outlets[0]!.priority).toBe(1);

        const listed = await warehouseService.list({
            search: "WH-TEST-Detail",
        });
        expect("outlets" in listed.items[0]!).toBe(false);
    });
});
```

- [ ] **Step 3: Run warehouse tests — expect FAIL**

Run: `bun run test src/test/warehouse/`
Expected: FAIL — `outlets` missing from schema/response, guard not implemented.

- [ ] **Step 4: Update `src/modules/application/warehouse/warehouse.schema.ts`**

Add import at top:

```ts
import { WarehouseType, OutletType } from "@prisma/client";
```

(replacing the existing `import { WarehouseType } from "@prisma/client";`)

Add `outlets` field to `ResponseWarehouseSchema` after `deleted_at`:

```ts
    outlets: z.array(
        z.object({
            slug:       z.string(),
            code:       z.string(),
            name:       z.string(),
            type:       z.enum(OutletType),
            priority:   z.number(),
            deleted_at: z.date().nullable(),
        }),
    ), // supplied outlets, sorted asc by name; list endpoint omits this field
```

- [ ] **Step 5: Update `src/modules/application/warehouse/warehouse.service.ts`**

Change imports (add `ConflictError`):

```ts
import {
    NotFoundError,
    BadRequestError,
    ConflictError,
} from "../../../lib/errors.js";
```

Change `mapResponse` return type to `Omit<ResponseWarehouseDTO, "outlets">` (body unchanged):

```ts
const mapResponse = (w: Warehouse): Omit<ResponseWarehouseDTO, "outlets"> => ({
    // ... existing body unchanged
});
```

Add detail mapper below `mapResponse`:

```ts
const outletsInclude = {
    outlet_supplies: { include: { outlet: true } },
};

type WarehouseWithOutlets = Prisma.WarehouseGetPayload<{
    include: typeof outletsInclude;
}>;

const mapDetail = (w: WarehouseWithOutlets): ResponseWarehouseDTO => ({
    ...mapResponse(w),
    outlets: w.outlet_supplies
        .map((s) => ({
            slug: s.outlet.slug,
            code: s.outlet.code,
            name: s.outlet.name,
            type: s.outlet.type,
            priority: s.priority,
            deleted_at: s.outlet.deleted_at,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
});
```

Change `list` return type only (body unchanged):

```ts
export const list = async (
    query: QueryWarehouseDTO,
): Promise<PaginatedResponse<Omit<ResponseWarehouseDTO, "outlets">, QueryWarehouseDTO>> => {
```

Change `detail` to include outlets:

```ts
export const detail = async (slug: string): Promise<ResponseWarehouseDTO> => {
    const w = await prisma.warehouse.findFirst({
        where: { slug },
        include: outletsInclude,
    });
    if (!w) throw new NotFoundError("Gudang tidak ditemukan");
    return mapDetail(w);
};
```

Change `create` return (fresh warehouse can have no junctions):

```ts
return { ...mapResponse(created), outlets: [] };
```

Change `update` — refetch with include after the update call:

```ts
await prisma.warehouse.update({
    where: { id: existing.id },
    data: {
        // ... existing field mapping unchanged
    },
});
const withOutlets = await prisma.warehouse.findUniqueOrThrow({
    where: { id: existing.id },
    include: outletsInclude,
});
return mapDetail(withOutlets);
```

Add guard to `softDelete` after the `deleted_at` check, before the update:

```ts
const activeSupplies = await prisma.outletWarehouse.findMany({
    where: { warehouse_id: w.id, outlet: { deleted_at: null } },
    select: { outlet: { select: { code: true } } },
});
if (activeSupplies.length > 0) {
    const codes = activeSupplies.map((s) => s.outlet.code).join(", ");
    throw new BadRequestError(
        `Gudang masih menjadi pemasok outlet aktif: ${codes}. Lepas dulu di edit outlet.`,
    );
}
```

Add pre-check to `clean` before `deleteMany`:

```ts
const referenced = await prisma.warehouse.findMany({
    where: { deleted_at: { not: null }, outlet_supplies: { some: {} } },
    select: { slug: true },
});
if (referenced.length > 0) {
    throw new ConflictError(
        `Gudang masih direferensikan outlet: ${referenced.map((r) => r.slug).join(", ")}`,
    );
}
```

- [ ] **Step 6: Run warehouse + outlet tests — expect PASS**

Run: `bun run test src/test/warehouse/ src/test/outlet/`
Expected: all pass (including pre-existing warehouse cases).

- [ ] **Step 7: Typecheck + commit**

Run: `rtk tsc --noEmit` — expected clean.

```bash
rtk git add src/modules/application/warehouse/ src/test/warehouse/
git commit -m "feat(warehouse): supply delete guard + detail outlets exposure"
```

---

### Task 6: Final gates — full suite, conventions, security review

**Files:**

- No new files; fixes only if gates fail.

- [ ] **Step 1: Full typecheck + full test suite**

Run: `rtk tsc --noEmit` — expected clean.
Run: `bun run test` — expected: all suites pass (outlet, warehouse, arch, conventions, others untouched).

- [ ] **Step 2: Conventions + arch gates**

Run: `bun run check:conventions` — expected `0 error`.
Run: `NODE_ENV=test ARCH_ONLY=1 bun test --timeout 60000 src/test/arch/` — expected pass (R002–R007, D1, L1–L3, N1/N2 machine gates).

- [ ] **Step 3: Security review (backend-security-review checklist)**

Verify manually and record in the task summary:

- every `/api/app/outlet/*` route has explicit `requirePerm` (7/7);
- all input via `validate()` + `getValidated` (no direct `c.req.json()`);
- `sortBy` whitelisted via `z.enum(OUTLET_SORT_KEYS)`;
- no raw SQL, no `$queryRawUnsafe`;
- response DTO exposes no internal uuid `id`, no credentials;
- error messages contain no stack traces / raw DB messages.

- [ ] **Step 4: EXPLAIN ANALYZE spot-check (optional, dev DB)**

Run against dev DB: `EXPLAIN ANALYZE SELECT * FROM outlets WHERE deleted_at IS NULL AND name ILIKE '%mall%' ORDER BY updated_at DESC LIMIT 25;`
Expected: no `Seq Scan` regression concern at current table size; trgm index available for larger data.

- [ ] **Step 5: Commit any gate fixes**

```bash
rtk git status   # if fixes were needed:
rtk git add -A && git commit -m "fix(outlet): address review-gate findings"
```
