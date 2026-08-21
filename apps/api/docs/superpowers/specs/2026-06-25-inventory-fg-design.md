# Inventory: Finish Goods — Core Module Design

**Date:** 2026-06-25
**Branch:** `feature/inventory-fg`
**Scope:** Core FG CRUD, status lifecycle, soft-delete/restore/clean, ForecastParam (1:1), 3 master read-only endpoints, seeder

---

## Pre-Requisite: Email in AccessClaims

**Must be completed before any `updated_by` implementation.**

`AccessClaims` currently has no `email` field. `auth.ts` never sets it. `RequestUser.email` is optional and never populated.

Changes required (separate PR, before this feature goes to staging):

1. `src/lib/paseto.ts` — add `email: string` to `AccessClaims` type; pass email into `encryptAccess()`
2. `src/lib/paseto.ts` — update login + refresh calls to include email
3. `src/middleware/auth.ts` — set `email: claims.email` when building context user
4. `src/types/auth.ts` (or wherever `RequestUser` is declared) — `email?: string` → `email: string`

Until this pre-req lands, seed data uses `"seed@system.local"` for `updated_by`.

---

## Section 1 — Database Schema

### New Enums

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
```

### New Models

```prisma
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

### Design Decisions

- `FinishGoodForecastParam` uses `fg_id @id` (no separate PK). Name chosen to avoid collision with future `FinishGoodForecast` (sales forecast) module.
- `Unit` has `slug` for getOrCreate uniqueness checks (same pattern as Category).
- `size` is `Int @unique` — used for calculation in BOM and SO modules, never string.
- `updated_by String?` on `FinishGood` only (not on lookup tables Unit/Size/Category).
- `deleted_at DateTime?` enables soft-delete. Hard-delete only via `clean()`.
- Migration name: `inventory_fg_init`

---

## Section 2 — Schema / DTO

**File:** `src/modules/application/inventory/fg/fg.schema.ts`

### Schemas

```ts
import { z } from "zod";
import { FGStatus, GENDER } from "@prisma/client";

export const RequestFGSchema = z.object({
    code: z.string().min(1).max(100),
    name: z.string().min(1).max(100),
    size: z.number().int().min(1),
    gender: z.nativeEnum(GENDER).default("UNISEX"),
    status: z.nativeEnum(FGStatus).default("ACTIVE"),
    category: z.string().min(1), // name → getOrCreate
    unit: z.string().min(1).default("PCS"), // name → getOrCreate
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

### Design Decisions

- Param uses `slug` (not `id`) — IDs not exposed in URLs for security.
- `size` is `coerce.number().int()` — FE sends as string in form, coerced to number.
- `forecast_param` nullable in response — gated by RBAC in controller.
- `category` and `unit` sent as **name strings** → getOrCreate in service (inline-create pattern).
- Response exposes scalar values only: `size` (number), `category` (name string), `unit` (name string) — no FK IDs.
- No `BulkIdsFGSchema` or `BulkStatusFGSchema` — bulk ops removed from scope.
- `z.input<>` for Request/Query/Param; `z.infer<>` for Response.

---

## Section 3 — Service

**File:** `src/modules/application/inventory/fg/fg.service.ts`

**Shared utility:** `src/lib/get-or-create.ts`

### get-or-create.ts

```ts
import type { Prisma } from "@prisma/client";
import { slugify } from "./slugify.js";

export const getOrCreateSize = async (
    tx: Prisma.TransactionClient,
    size: number,
): Promise<{ id: string }> =>
    tx.finishGoodSize.upsert({ where: { size }, create: { size }, update: {} });

export const getOrCreateCategory = async (
    tx: Prisma.TransactionClient,
    name: string,
): Promise<{ id: string }> => {
    const slug = slugify(name);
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
    const slug = slugify(name);
    return tx.unit.upsert({
        where: { slug },
        create: { slug, name },
        update: {},
    });
};
```

All use `upsert` (atomic, no TOCTOU). `tx: Prisma.TransactionClient` enforces they run inside a transaction.

### fg.service.ts — Function Signatures

```ts
export const list   = async (query: QueryFGDTO): Promise<{ data: ResponseFGDTO[]; total: number }>;
export const detail = async (slug: string): Promise<ResponseFGDTO>;
export const create = async (data: RequestFGDTO, actorEmail: string): Promise<ResponseFGDTO>;
export const update = async (slug: string, data: Partial<RequestFGDTO>, actorEmail: string): Promise<ResponseFGDTO>;
export const changeStatus = async (slug: string, status: FGStatus, actorEmail: string): Promise<ResponseFGDTO>;
export const softDelete = async (slug: string, actorEmail: string): Promise<void>;
export const restore    = async (slug: string, actorEmail: string): Promise<ResponseFGDTO>;
export const clean      = async (): Promise<{ count: number }>;
```

### Service Design Rules

- `create` and `update` run in `$transaction` (≥2 mutations: FG + ForecastParam + getOrCreate).
- `slug` auto-generated from `code` via `slugify(code)` at create; never mutated on update.
- `update` excludes `slug`, `code` from Prisma update payload (slug immutable, code immutable).
- Service always fetches `forecast_param` in `include`; controller gates visibility via `hasPerm`.
- `mapFGResponse` helper: converts `Decimal` → `Number`, flattens relations to scalar fields.
- `softDelete` sets `deleted_at = new Date()`, updates `updated_by`.
- `restore` sets `deleted_at = null`, updates `updated_by`.
- `clean` does `deleteMany({ where: { deleted_at: { not: null } } })` — no per-actor tracking.
- `list` with `trash: true` queries `where: { deleted_at: { not: null } }`.
- `list` default: `where: { deleted_at: null }`.
- P2002 on `code` → `ApiError(400, "Kode FG sudah digunakan")`.
- P2025 on update/delete → `ApiError(404, "Finish Good tidak ditemukan")`.

### RBAC Permissions

| Permission                    | Scope                                 |
| ----------------------------- | ------------------------------------- |
| `inventory:fg:read`           | list, detail                          |
| `inventory:fg:write`          | create, update, changeStatus, restore |
| `inventory:fg:delete`         | softDelete, clean                     |
| `inventory:fg-forecast:read`  | see forecast_param in response        |
| `inventory:fg-forecast:write` | create/update forecast_param values   |

---

## Section 4 — Controller & Routes

**Files:**

- `src/modules/application/inventory/fg/fg.controller.ts`
- `src/modules/application/inventory/fg/fg.route.ts`

### Controller Patterns

```ts
import { hasPerm } from "../../../../lib/validator.js";

const FORECAST_PERMS = "inventory:fg-forecast:read";

const stripForecast = (
    item: ResponseFGDTO,
    canRead: boolean,
): ResponseFGDTO => ({
    ...item,
    forecast_param: canRead ? item.forecast_param : null,
});
```

- `actorEmail = (c.get("user") as RequestUser).email`
- `hasPerm(c, perm)` → uses `user.perms` (NOT `user.permissions`)
- Every mutating handler calls `await logActivity(c, ACTION, description)` after service success
- Returns `ApiResponse.sendSuccess(c, data, statusCode)`

### hasPerm utility (add to `src/lib/validator.ts`)

```ts
export const hasPerm = (c: Context, perm: string): boolean =>
    (c.get("user") as RequestUser)?.perms?.includes(perm) ?? false;
```

### Route Map

| Method | Path             | Permission            | Handler               |
| ------ | ---------------- | --------------------- | --------------------- |
| GET    | `/`              | `inventory:fg:read`   | `listHandler`         |
| POST   | `/`              | `inventory:fg:write`  | `createHandler`       |
| PATCH  | `/status/:slug`  | `inventory:fg:write`  | `changeStatusHandler` |
| PATCH  | `/restore/:slug` | `inventory:fg:write`  | `restoreHandler`      |
| DELETE | `/clean`         | `inventory:fg:delete` | `cleanHandler`        |
| GET    | `/:slug`         | `inventory:fg:read`   | `detailHandler`       |
| PATCH  | `/:slug`         | `inventory:fg:write`  | `updateHandler`       |
| DELETE | `/:slug`         | `inventory:fg:delete` | `softDeleteHandler`   |

**Critical:** `/status/:slug`, `/restore/:slug`, `/clean` MUST be registered BEFORE `/:slug` in Hono. Hono matches routes top-down; `/clean` after `/:slug` = never reached.

### Status Codes

| Action                                                | Code |
| ----------------------------------------------------- | ---- |
| `create`                                              | 201  |
| `list`, `detail`, `update`, `changeStatus`, `restore` | 200  |
| `softDelete`, `clean`                                 | 200  |
| Not found                                             | 404  |
| Duplicate `code` (P2002)                              | 400  |

### Master Endpoints

**New sub-modules under `src/modules/application/master/`:**

| Endpoint                  | File                  | Response                              |
| ------------------------- | --------------------- | ------------------------------------- |
| `GET /master/size`        | `master/size/`        | `PaginatedResponse<{ size: number }>` |
| `GET /master/fg-category` | `master/fg-category/` | `PaginatedResponse<{ name: string }>` |
| `GET /master/unit`        | `master/unit/`        | `PaginatedResponse<{ name: string }>` |

- No IDs in master responses — FE uses value/name string for getOrCreate and display
- No RBAC gate — Bearer required but no `requirePerm`
- Query params: `?search=<string>&page=<number>&take=<number>`
- FE reminder: use these endpoints to populate `EnhancedCreatableCombobox` for size/category/unit fields

### Log Activity Actions

| Handler               | Activity | Description                              |
| --------------------- | -------- | ---------------------------------------- |
| `createHandler`       | `CREATE` | `Created FG ${data.code}`                |
| `updateHandler`       | `UPDATE` | `Updated FG ${slug}`                     |
| `changeStatusHandler` | `UPDATE` | `Changed FG ${slug} status to ${status}` |
| `softDeleteHandler`   | `DELETE` | `Soft deleted FG ${slug}`                |
| `restoreHandler`      | `UPDATE` | `Restored FG ${slug}`                    |
| `cleanHandler`        | `CLEAN`  | `Cleaned ${count} deleted FG records`    |

---

## Section 5 — Testing

**Files:**

- `src/test/inventory/fg/fg.service.test.ts`
- `src/test/inventory/fg/fg.routes.test.ts`

### Unit Tests — Service

```ts
describe("FGService.create", () => {
    it("creates FG + forecast_param in tx", async () => { ... });
    it("throws 400 on duplicate code (P2002)", async () => { ... });
    it("auto-generates slug from code", async () => { ... });
});

describe("FGService.update", () => {
    it("throws 404 when slug not found (P2025)", async () => { ... });
    it("never mutates slug", async () => { ... });
    it("sets updated_by from actorEmail", async () => { ... });
});

describe("FGService.changeStatus", () => {
    it("updates status field", async () => { ... });
    it("throws 404 on unknown slug", async () => { ... });
});

describe("FGService.softDelete / restore", () => {
    it("softDelete sets deleted_at", async () => { ... });
    it("restore clears deleted_at", async () => { ... });
});

describe("FGService.clean", () => {
    it("deletes all trash records, returns count", async () => { ... });
});

describe("FGService race condition", () => {
    it("parallel create with same code → 1 success + 1 ApiError 400", async () => { ... });
});
```

### Integration Tests — Routes

```ts
describe("GET /api/app/inventory/fg", () => {
    it("returns 200 + paginated list", async () => { ... });
    it("returns 200 + trash list with ?trash=true", async () => { ... });
    it("forecast_param null without inventory:fg-forecast:read perm", async () => { ... });
    it("forecast_param present with inventory:fg-forecast:read perm", async () => { ... });
    it("returns 401 without Bearer", async () => { ... });
});

describe("POST /api/app/inventory/fg", () => {
    it("creates FG, returns 201", async () => { ... });
    it("returns 400 on duplicate code", async () => { ... });
    it("returns 403 without inventory:fg:write perm", async () => { ... });
    it("inline-creates new category on first use", async () => { ... });
});

describe("PATCH /api/app/inventory/fg/:slug", () => {
    it("updates FG, returns 200", async () => { ... });
    it("returns 404 on unknown slug", async () => { ... });
});

describe("PATCH /api/app/inventory/fg/status/:slug", () => {
    it("changes status, returns 200", async () => { ... });
});

describe("DELETE /api/app/inventory/fg/:slug", () => {
    it("soft deletes, returns 200", async () => { ... });
    it("record appears in trash list", async () => { ... });
});

describe("PATCH /api/app/inventory/fg/restore/:slug", () => {
    it("restores soft-deleted record", async () => { ... });
});

describe("DELETE /api/app/inventory/fg/clean", () => {
    it("deletes all trash, returns count", async () => { ... });
    it("returns 200 when no trash (count: 0)", async () => { ... });
});

describe("Master endpoints", () => {
    it("GET /master/size returns PaginatedResponse<{ size: number }>", async () => { ... });
    it("GET /master/fg-category returns PaginatedResponse<{ name: string }>", async () => { ... });
    it("GET /master/unit returns PaginatedResponse<{ name: string }>", async () => { ... });
    it("search, page, take params filter results", async () => { ... });
});
```

Auth tokens: use `encryptAccess` with `TEST_SUPERADMIN_ID` from `src/test/setup.ts`. Do NOT use arbitrary strings — `requireActive` will 401.

---

## Section 6 — SOP Compliance

| Rule                                      | Requirement                         | How Design Satisfies It                                                                                 |
| ----------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------- |
| **D1** (index every where/orderBy)        | All filtered/sorted columns indexed | `@@index` on `category_id`, `size_id`, `unit_id`, `status`, `updated_at`, `gender+status`, `deleted_at` |
| **D2** (soft-delete)                      | `deleted_at DateTime?`              | Present on `FinishGood`; `list` defaults `deleted_at: null`; trash via `trash: true`                    |
| **B1** (no N+1)                           | Batch includes                      | `include: { size, category, unit, forecast_param }` in single query                                     |
| **B2** ($transaction for multi-mutations) | create + update touch ≥2 tables     | All create/update run in `$transaction` (FG + ForecastParam + getOrCreate)                              |
| **B3** (no TOCTOU)                        | Atomic upsert                       | getOrCreate uses `upsert`, no findFirst+create pattern                                                  |
| **B4** (P2002 → 400)                      | Duplicate code error                | Caught and mapped to `ApiError(400, ...)`                                                               |
| **S1** (Prisma.TransactionClient)         | No `tx: any`                        | getOrCreate utilities typed as `tx: Prisma.TransactionClient`                                           |
| **S2** (no any)                           | Full type safety                    | `getValidated<T>`, `$queryRaw<Array<{...}>>`, no `any` throughout                                       |
| **C1** (thin controller)                  | No business logic in controller     | Controller only reads validated payload, calls service, calls logActivity, returns response             |
| **C2** (logActivity on mutations)         | R002 mandatory                      | All POST/PATCH/DELETE handlers call `await logActivity(c, ACTION, description)`                         |
| **C3** (ApiResponse.sendSuccess)          | R004                                | All responses via `ApiResponse.sendSuccess`, no bare `c.json()`                                         |
| **C4** (default export route)             | R006                                | `export default fgRoute` in route file                                                                  |
| **C5** (route ordering)                   | Specific before dynamic             | `/status/:slug`, `/restore/:slug`, `/clean` registered before `/:slug`                                  |
| **T1** (unit + integration tests)         | bun test coverage                   | Service unit tests + route integration tests defined                                                    |
| **T2** (real Paseto tokens)               | Not arbitrary strings               | `encryptAccess(TEST_SUPERADMIN_ID, ...)` used in route tests                                            |
| **T3** (race condition test)              | Parallel create same code           | `Promise.all([create(), create()])` → 1 success + 1 400                                                 |
| **RBAC** (requirePerm on every route)     | Explicit permissions                | Every route has `requirePerm("inventory:fg:*")` middleware                                              |
| **actor tracking**                        | `updated_by` on all mutations       | `updated_by = actorEmail` on create/update/changeStatus/softDelete/restore                              |
| **slug immutable**                        | Write-once                          | `slug` excluded from update payload; auto-generated from `code` at create only                          |
| **forecast RBAC**                         | Conditional response                | `hasPerm(c, "inventory:fg-forecast:read")` gates `forecast_param` in response                           |

---

## Section 7 — Seeder

**File:** `prisma/seed.ts` (extend existing `main()`)

Data: 5 units/sizes/categories + 8 realistic FG products for a fragrance/cosmetics company.

```ts
// Add inside main() after existing position seeding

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

**Products:** 8 records — 3 gender variants (WOMEN/MEN/UNISEX), 5 categories, sizes 30/60/100/150ml, mix ACTIVE/PENDING. All idempotent (safe to re-run).

---

## Implementation Order

1. **Pre-req** — add `email` to `AccessClaims` + `auth.ts` + `RequestUser` (separate PR)
2. `hasPerm` utility → `src/lib/validator.ts`
3. `src/lib/get-or-create.ts` (shared, used by FG service)
4. Migration: `bunx prisma migrate dev --name inventory_fg_init`
5. `fg.schema.ts`
6. `fg.service.ts`
7. `fg.controller.ts` + `fg.route.ts`
8. Master endpoints: `master/size/`, `master/fg-category/`, `master/unit/`
9. Wire FG route into main router
10. Wire master routes into main router
11. `src/test/inventory/fg/fg.service.test.ts`
12. `src/test/inventory/fg/fg.routes.test.ts`
13. Update `prisma/seed.ts` with FG seed data

## Global Constraints

- No bulk ops (bulk status, bulk delete) — removed from scope
- No `forceDelete` — removed from scope
- No export CSV in this PR — separate session
- `softDelete` and `restore` kept separate (different RBAC intent)
- Slug immutable globally — generated once from `code`, never updated
- `updated_by` mandatory on all FG mutations after pre-req lands
- `hasPerm` must use `user.perms` not `user.permissions`
- Route ordering: specific paths always before `/:slug` in Hono
