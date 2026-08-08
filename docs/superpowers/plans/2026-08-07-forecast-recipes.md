# Forecast Recipes (FG↔RM BOM) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a user define, per Finish Good, which Raw Materials it consumes and in what quantity (a Bill of Materials / recipe) — CRUD only, no forecast-engine wiring.

**Architecture:** New `FGRecipe`/`FGRecipeItem` Prisma models (1 recipe per FG, no versioning, edit-in-place). Backend module `apps/api/src/modules/application/forecast/recipe/` mounted at `/forecast/recipe`. Frontend feature `apps/web/src/features/forecast/recipe/` with a flat dialog-driven route `apps/web/src/app/(application)/forecast/recipe.tsx`. Both consume a single shared Zod contract in `packages/shared/src/forecast/recipe/recipe.schema.ts`.

**Tech Stack:** Bun, Hono, Prisma 7 + `@prisma/adapter-pg`, Zod (`@erp/shared`), TanStack Start (Router + Query), React 19, shadcn/Tailwind.

**Spec:** `docs/superpowers/specs/2026-08-07-forecast-recipes-design.md`

---

## Global Constraints

- **Contract-First fork point:** Task 1 (shared Zod schema) and Task 2 (shared RBAC permission entry) in `packages/shared` are the ONLY hard sequential gate. Once both are committed, **Backend Track (Tasks 3–10) and Frontend Track (Tasks 11–21) are independent parallel tracks** — do not gate any FE task behind a BE task (DB migration, service, controller) unless explicitly noted. Task numbers are sequential *within* each track for readability only.
- **Identity convention:** FG and RM are referenced by **slug** everywhere in the wire contract (`fg_slug`, `rm_slug`) — never a raw uuid `id`. This matches `ResponseFGSchema`, `ResponseRMSchema`, and `forecast/settings/group.schema.ts`.
- **`is_others=true` FG/RM are excluded** from every query in this module (list, detail, upsert, RM-item validation).
- **No versioning, no `is_active`.** One recipe per FG; every `PUT` fully replaces the item list.
- Run `rtk tsc --noEmit` (from `apps/api`) / `bun run typecheck` (from `apps/web`) after any task that adds/changes types, before committing.
- Run `bun test` (from `apps/api`) / `bun run test` (from `apps/web`) after any task that adds tests, before committing.

## File Structure

```
packages/shared/src/forecast/recipe/
├── recipe.schema.ts
└── recipe.schema.test.ts
packages/shared/src/rbac/
└── permissions.ts                              # MODIFY — add forecastRecipe block

apps/api/prisma/
└── schema.prisma                                # MODIFY — FGRecipe, FGRecipeItem, FinishGood.recipe, RawMaterial.recipe_items, ForecastSetting.use_size_calc_default

apps/api/src/modules/application/forecast/
├── forecast.route.ts                            # MODIFY — mount /recipe
└── recipe/
    ├── recipe.schema.ts
    ├── recipe.service.ts
    ├── recipe.controller.ts
    └── recipe.route.ts

apps/api/src/test/forecast/recipe/
├── recipe.service.test.ts
└── recipe.routes.test.ts

apps/web/src/features/inventory/rm/components/
└── rm-picker.tsx                                # CREATE (relocated from issuance/rm/components/form/)
apps/web/src/features/inventory/issuance/rm/components/form/
├── rm-picker.tsx                                # DELETE (relocated)
└── (consumer file)                              # MODIFY — import path update

apps/web/src/features/forecast/recipe/
├── recipe.service.ts
├── recipe.queries.ts
├── use.recipe.ts
└── components/
    ├── table/columns.tsx
    ├── index.tsx
    ├── recipe-item-row.tsx
    ├── recipe-dialog.tsx
    └── delete-recipe-dialog.tsx

apps/web/src/app/(application)/forecast/
└── recipe.tsx

apps/web/src/components/layout/
└── sidebar.config.ts                            # MODIFY — add nav entry

apps/web/src/test/forecast/recipe/
├── recipe.service.test.ts
├── recipe.queries.test.ts
├── use.recipe.test.ts
└── components/
    ├── columns.test.tsx
    ├── recipe-dialog.test.tsx
    └── recipe-item-row.test.tsx
apps/web/src/test/inventory/rm/components/
└── rm-picker.test.tsx                           # CREATE (relocated)
```

---

## Task 1: Shared Zod Schema

**REQUIRED SKILL:** `backend-schema-dto`

**Files:**
- Create: `packages/shared/src/forecast/recipe/recipe.schema.ts`
- Create: `packages/shared/src/forecast/recipe/recipe.schema.test.ts`

- [ ] **Step 1: Write the schema**

```ts
// packages/shared/src/forecast/recipe/recipe.schema.ts
import { z } from "zod";

const RecipeItemInputSchema = z.object({
  rm_slug: z.string().trim().min(1, "RM tidak valid").max(255),
  quantity: z.coerce.number({ message: "Kuantitas wajib berupa angka" })
    .positive("Kuantitas harus lebih dari 0"),
  use_size_calc: z.boolean().optional().default(false),
});

export const RequestFGRecipeSchema = z.object({
  description: z.string().trim().max(500).nullable().optional(),
  items: z.array(RecipeItemInputSchema, { message: "Item resep tidak boleh kosong" })
    .min(1, "Resep minimal punya 1 bahan baku")
    .refine((items) => new Set(items.map((i) => i.rm_slug)).size === items.length, {
      message: "Bahan baku tidak boleh duplikat dalam satu resep",
    }),
});
export type RequestFGRecipeDTO = z.input<typeof RequestFGRecipeSchema>;

export const ResponseFGRecipeSchema = z.object({
  fg_slug: z.string(),
  fg_code: z.string(),
  fg_name: z.string(),
  fg_unit: z.string().nullable(),
  description: z.string().nullable(),
  items: z.array(z.object({
    rm_slug: z.string(),
    rm_name: z.string(),
    rm_barcode: z.string().nullable(),
    rm_unit: z.string().nullable(),
    quantity: z.number(),
    use_size_calc: z.boolean(),
  })),
  item_count: z.number().int(),
  updated_by: z.string().nullable(),
  updated_at: z.coerce.date(),
});
export type ResponseFGRecipeDTO = z.infer<typeof ResponseFGRecipeSchema>;

export const QueryFGRecipeSchema = z.object({
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1).optional(),
  take: z.coerce.number().int().min(1).max(500).default(25).optional(),
  sortBy: z.enum(["fg_name", "fg_code", "updated_at"]).default("updated_at").optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryFGRecipeDTO = z.input<typeof QueryFGRecipeSchema>;

export const ParamFGRecipeSchema = z.object({
  fg_slug: z.string().trim().min(1).max(150),
});
export type ParamFGRecipeDTO = z.input<typeof ParamFGRecipeSchema>;
```

- [ ] **Step 2: Write the test**

```ts
// packages/shared/src/forecast/recipe/recipe.schema.test.ts
import { describe, expect, test } from "bun:test";
import {
  RequestFGRecipeSchema,
  ResponseFGRecipeSchema,
  QueryFGRecipeSchema,
  ParamFGRecipeSchema,
} from "./recipe.schema";

describe("RequestFGRecipeSchema", () => {
  test("accepts a valid single-item payload", () => {
    const result = RequestFGRecipeSchema.safeParse({
      description: "Resep dasar",
      items: [{ rm_slug: "rm-a", quantity: 1.5 }],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.items[0]?.use_size_calc).toBe(false); // default applied
    }
  });

  test("rejects empty items array", () => {
    const result = RequestFGRecipeSchema.safeParse({ items: [] });
    expect(result.success).toBe(false);
  });

  test("rejects duplicate rm_slug within items", () => {
    const result = RequestFGRecipeSchema.safeParse({
      items: [
        { rm_slug: "rm-a", quantity: 1 },
        { rm_slug: "rm-a", quantity: 2 },
      ],
    });
    expect(result.success).toBe(false);
  });

  test("rejects non-positive quantity", () => {
    const result = RequestFGRecipeSchema.safeParse({
      items: [{ rm_slug: "rm-a", quantity: 0 }],
    });
    expect(result.success).toBe(false);
  });
});

describe("ResponseFGRecipeSchema", () => {
  test("parses a full detail payload", () => {
    const result = ResponseFGRecipeSchema.safeParse({
      fg_slug: "fg-a",
      fg_code: "FG-A",
      fg_name: "FG A",
      fg_unit: "PCS",
      description: null,
      items: [{
        rm_slug: "rm-a", rm_name: "RM A", rm_barcode: null, rm_unit: "KG",
        quantity: 1.5, use_size_calc: false,
      }],
      item_count: 1,
      updated_by: "actor@test.local",
      updated_at: new Date().toISOString(),
    });
    expect(result.success).toBe(true);
  });

  test("parses empty-recipe shape (item_count 0)", () => {
    const result = ResponseFGRecipeSchema.safeParse({
      fg_slug: "fg-b", fg_code: "FG-B", fg_name: "FG B", fg_unit: null,
      description: null, items: [], item_count: 0,
      updated_by: null, updated_at: new Date().toISOString(),
    });
    expect(result.success).toBe(true);
  });
});

describe("QueryFGRecipeSchema / ParamFGRecipeSchema", () => {
  test("Query applies defaults", () => {
    const result = QueryFGRecipeSchema.parse({});
    expect(result.page).toBe(1);
    expect(result.take).toBe(25);
    expect(result.sortBy).toBe("updated_at");
    expect(result.sortOrder).toBe("desc");
  });

  test("Param rejects empty slug", () => {
    expect(ParamFGRecipeSchema.safeParse({ fg_slug: "" }).success).toBe(false);
  });
});
```

- [ ] **Step 3: Run the test**

Run: `bun test packages/shared/src/forecast/recipe/recipe.schema.test.ts`
Expected: PASS (8 tests)

- [ ] **Step 4: Commit**

```bash
git add packages/shared/src/forecast/recipe/
git commit -m "feat(shared): add FG recipe (BOM) Zod schema"
```

---

## Task 2: RBAC Permission Entry

**REQUIRED SKILL:** `rbac-permissions`

**Files:**
- Modify: `packages/shared/src/rbac/permissions.ts:78` (insert after the `forecastRm` block, before `warehouse`)
- Modify: `packages/shared/src/rbac/permissions.test.ts`

- [ ] **Step 1: Write the failing test**

Add to `packages/shared/src/rbac/permissions.test.ts`:

```ts
test("forecastRecipe permission keys are registered", () => {
  expect(PERMISSIONS.forecastRecipe.read).toBe("forecast:recipe:read");
  expect(PERMISSIONS.forecastRecipe.write).toBe("forecast:recipe:write");
  const keys = getAllPermissions().map((p) => p.key);
  expect(keys).toContain("forecast:recipe:read");
  expect(keys).toContain("forecast:recipe:write");
});
```

(Match the exact import style already at the top of that file — `PERMISSIONS`, `getAllPermissions` are already imported there for the neighboring `forecastRm` assertions.)

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test packages/shared/src/rbac/permissions.test.ts`
Expected: FAIL — `PERMISSIONS.forecastRecipe` is `undefined`

- [ ] **Step 3: Add the permission group**

In `packages/shared/src/rbac/permissions.ts`, insert directly after the `forecastRm` block (currently ends at line 78, right before `warehouse: {`):

```ts
  forecastRecipe: {
    read:  { key: "forecast:recipe:read",  description: "Lihat resep (BOM) FG→RM" },
    write: { key: "forecast:recipe:write", description: "Kelola resep (BOM) FG→RM" },
  },
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test packages/shared/src/rbac/permissions.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/rbac/permissions.ts packages/shared/src/rbac/permissions.test.ts
git commit -m "feat(rbac): add forecast:recipe:read/write permission keys"
```

**⚑ FORK POINT.** Tasks 1–2 are committed. Backend Track (3–10) and Frontend Track (11–21) now proceed independently and may be dispatched in parallel.

---

# Backend Track

## Task 3: Prisma Model + Migration

**REQUIRED SKILL:** `backend-database`

**Files:**
- Modify: `apps/api/prisma/schema.prisma`

- [ ] **Step 1: Add `recipe` reverse relation to `FinishGood`**

In the `FinishGood` model, change:

```prisma
  forecast_param   FinishGoodForecastParam?
  forecasts        Forecast[]
```

to:

```prisma
  forecast_param   FinishGoodForecastParam?
  recipe           FGRecipe?
  forecasts        Forecast[]
```

- [ ] **Step 2: Add `recipe_items` reverse relation to `RawMaterial`**

In the `RawMaterial` model, change:

```prisma
  forecast_param     RawMaterialForecastParam?
  rm_forecasts       RMForecast[]
  rm_safety_stocks   RMSafetyStock[]
```

to:

```prisma
  forecast_param     RawMaterialForecastParam?
  rm_forecasts       RMForecast[]
  rm_safety_stocks   RMSafetyStock[]
  recipe_items       FGRecipeItem[]
```

- [ ] **Step 3: Add `use_size_calc_default` to `ForecastSetting`**

In the `ForecastSetting` model, change:

```prisma
  auto_mape_threshold   Decimal?           @db.Decimal(7, 2)
  updated_by            String?            @db.VarChar(100)
  updated_at            DateTime           @updatedAt
```

to:

```prisma
  auto_mape_threshold    Decimal?           @db.Decimal(7, 2)
  use_size_calc_default  Boolean            @default(false)
  updated_by             String?            @db.VarChar(100)
  updated_at             DateTime           @updatedAt
```

- [ ] **Step 4: Add the new models**

Insert after the `ForecastConfigHistory` model (or any top-level location in the forecast section):

```prisma
model FGRecipe {
  fg_id       String    @id
  description String?
  updated_by  String?
  created_at  DateTime  @default(now())
  updated_at  DateTime  @updatedAt

  fg    FinishGood     @relation(fields: [fg_id], references: [id], onDelete: Cascade)
  items FGRecipeItem[]

  @@index([updated_at])
  @@map("fg_recipes")
}

model FGRecipeItem {
  id            Int      @id @default(autoincrement())
  fg_id         String
  rm_id         String
  quantity      Decimal  @db.Decimal(18, 6)
  use_size_calc Boolean  @default(false)
  created_at    DateTime @default(now())
  updated_at    DateTime @updatedAt

  recipe FGRecipe    @relation(fields: [fg_id], references: [fg_id], onDelete: Cascade)
  rm     RawMaterial @relation(fields: [rm_id], references: [id], onDelete: Restrict)

  @@unique([fg_id, rm_id])
  @@index([rm_id])
  @@map("fg_recipe_items")
}
```

- [ ] **Step 5: Generate the migration**

Run (from `apps/api`):
```bash
bunx prisma migrate dev --name add_fg_recipe
```
Expected: a new `apps/api/prisma/migrations/<timestamp>_add_fg_recipe/migration.sql` is created and applied, containing `CREATE TABLE "fg_recipes"`, `CREATE TABLE "fg_recipe_items"`, `ALTER TABLE "forecast_settings" ADD COLUMN "use_size_calc_default"`, plus the FK/index/unique constraints declared above (`ON DELETE CASCADE` for `fg_id` on both tables' FG-facing FK, `ON DELETE RESTRICT` for `rm_id`). Prisma Client regenerates automatically.

- [ ] **Step 6: Verify Prisma Client types**

Run: `rtk tsc --noEmit` (from `apps/api`)
Expected: no new errors (confirms `prisma.fGRecipe`, `prisma.fGRecipeItem`, `FinishGood.recipe`, `RawMaterial.recipe_items` are typed).

- [ ] **Step 7: Commit**

```bash
git add apps/api/prisma/schema.prisma apps/api/prisma/migrations/
git commit -m "feat(db): add FGRecipe/FGRecipeItem models + use_size_calc_default setting"
```

---

## Task 4: Backend Schema Re-export

**REQUIRED SKILL:** `backend-schema-dto`

**Files:**
- Create: `apps/api/src/modules/application/forecast/recipe/recipe.schema.ts`

- [ ] **Step 1: Write the re-export file**

```ts
// apps/api/src/modules/application/forecast/recipe/recipe.schema.ts
export {
    RequestFGRecipeSchema,
    ResponseFGRecipeSchema,
    QueryFGRecipeSchema,
    ParamFGRecipeSchema,
    type RequestFGRecipeDTO,
    type ResponseFGRecipeDTO,
    type QueryFGRecipeDTO,
    type ParamFGRecipeDTO,
} from "@erp/shared/forecast/recipe/recipe.schema";
```

(Matches the exact style of the neighbor `forecast/rm/rm-forecast.schema.ts` — named re-export, not `export *`.)

- [ ] **Step 2: Verify it resolves**

Run: `rtk tsc --noEmit` (from `apps/api`)
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/modules/application/forecast/recipe/recipe.schema.ts
git commit -m "feat(api): re-export FG recipe schema from @erp/shared"
```

---

## Task 5: Backend Service — `list` + `detail`

**REQUIRED SKILL:** `backend-service`, `backend-testing`, `backend-type-safety`

**Files:**
- Create: `apps/api/src/modules/application/forecast/recipe/recipe.service.ts`
- Create: `apps/api/src/test/forecast/recipe/recipe.service.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
// apps/api/src/test/forecast/recipe/recipe.service.test.ts
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as recipeService from "../../../modules/application/forecast/recipe/recipe.service.js";

const ACTOR = "recipe.svc@test.local";
const FG_PREFIX = "RCP-SVC-FG-";
const RM_PREFIX = "RCP-SVC-RM-";

async function cleanup() {
  await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } }); // cascades FGRecipe/Items
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: RM_PREFIX.toLowerCase() } } });
  await prisma.rawMatCategories.deleteMany({ where: { slug: "rcp-svc-cat" } });
  await prisma.unit.deleteMany({ where: { slug: { in: ["rcp-svc-unit-fg", "rcp-svc-unit-rm"] } } });
}
beforeEach(cleanup);
afterEach(cleanup);

async function createFG(suffix: string, isOthers = false) {
  return prisma.finishGood.create({
    data: {
      code: `${FG_PREFIX}${suffix}`,
      slug: `${FG_PREFIX}${suffix}`.toLowerCase(),
      name: `Recipe Svc FG ${suffix}`,
      is_others: isOthers,
      updated_by: ACTOR,
    },
  });
}

async function createRM(suffix: string, isOthers = false) {
  const unit = await prisma.unit.upsert({
    where: { slug: "rcp-svc-unit-rm" },
    create: { name: "RCP-SVC-Unit-RM", slug: "rcp-svc-unit-rm" },
    update: {},
  });
  const cat = await prisma.rawMatCategories.upsert({
    where: { slug: "rcp-svc-cat" },
    create: { name: "RCP-SVC-Cat", slug: "rcp-svc-cat" },
    update: {},
  });
  return prisma.rawMaterial.create({
    data: {
      name: `Recipe Svc RM ${suffix}`,
      slug: `${RM_PREFIX}${suffix}`.toLowerCase(),
      unit_id: unit.id,
      raw_mat_categories_id: cat.id,
      is_others: isOthers,
      updated_by: ACTOR,
    },
  });
}

describe("recipeService.list", () => {
  test("includes FG with no recipe yet, item_count 0", async () => {
    await createFG("A");
    const result = await recipeService.list({});
    const row = result.items.find((i) => i.fg_code === `${FG_PREFIX}A`);
    expect(row).toBeDefined();
    expect(row?.item_count).toBe(0);
    expect(row?.items).toEqual([]);
  });

  test("excludes is_others FG", async () => {
    await createFG("OTH", true);
    const result = await recipeService.list({ search: FG_PREFIX });
    expect(result.items.find((i) => i.fg_code === `${FG_PREFIX}OTH`)).toBeUndefined();
  });
});

describe("recipeService.detail", () => {
  test("FG without a recipe returns empty items, not 404", async () => {
    const fg = await createFG("B");
    const detail = await recipeService.detail(fg.slug);
    expect(detail.item_count).toBe(0);
    expect(detail.items).toEqual([]);
  });

  test("throws NotFoundError when FG slug does not exist", async () => {
    await expect(recipeService.detail("does-not-exist-slug")).rejects.toThrow();
  });

  test("throws NotFoundError when FG is is_others", async () => {
    const fg = await createFG("OTH2", true);
    await expect(recipeService.detail(fg.slug)).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun test src/test/forecast/recipe/recipe.service.test.ts` (from `apps/api`)
Expected: FAIL — `Cannot find module '.../recipe.service.js'`

- [ ] **Step 3: Write the service (list + detail; upsert/destroy added in Tasks 6–7)**

```ts
// apps/api/src/modules/application/forecast/recipe/recipe.service.ts
import prisma from "../../../../config/prisma.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { NotFoundError, BadRequestError } from "../../../../lib/errors.js";
import { isPrismaNotFoundError, isPrismaForeignKeyError } from "../../../../lib/prisma-errors.js";
import type { Prisma } from "@prisma/client";
import type { PaginatedResponse } from "../../../../types/index.js";
import type { RequestFGRecipeDTO, ResponseFGRecipeDTO, QueryFGRecipeDTO } from "./recipe.schema.js";

const FG_RECIPE_INCLUDE = {
    unit: true,
    recipe: {
        include: {
            items: { include: { rm: { include: { unit: true } } } },
        },
    },
} satisfies Prisma.FinishGoodInclude;

type FGWithRecipe = Prisma.FinishGoodGetPayload<{ include: typeof FG_RECIPE_INCLUDE }>;

const mapResponse = (fg: FGWithRecipe): ResponseFGRecipeDTO => ({
    fg_slug: fg.slug,
    fg_code: fg.code,
    fg_name: fg.name,
    fg_unit: fg.unit?.name ?? null,
    description: fg.recipe?.description ?? null,
    items: (fg.recipe?.items ?? []).map((item) => ({
        rm_slug: item.rm.slug,
        rm_name: item.rm.name,
        rm_barcode: item.rm.barcode,
        rm_unit: item.rm.unit?.name ?? null,
        quantity: Number(item.quantity),
        use_size_calc: item.use_size_calc,
    })),
    item_count: fg.recipe?.items.length ?? 0,
    updated_by: fg.recipe?.updated_by ?? null,
    updated_at: fg.recipe?.updated_at ?? fg.updated_at,
});

export const list = async (
    query: QueryFGRecipeDTO,
): Promise<PaginatedResponse<ResponseFGRecipeDTO, QueryFGRecipeDTO>> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 25));

    const where: Prisma.FinishGoodWhereInput = {
        is_others: false,
        deleted_at: null,
        ...(query.search && {
            OR: [
                { name: { contains: query.search, mode: "insensitive" } },
                { code: { contains: query.search, mode: "insensitive" } },
            ],
        }),
    };

    const sortBy = query.sortBy ?? "updated_at";
    const sortOrder = query.sortOrder ?? "desc";
    const orderBy: Prisma.FinishGoodOrderByWithRelationInput =
        sortBy === "fg_name" ? { name: sortOrder }
        : sortBy === "fg_code" ? { code: sortOrder }
        : { recipe: { updated_at: sortOrder } };

    const [rows, total] = await Promise.all([
        prisma.finishGood.findMany({ where, skip, take, orderBy, include: FG_RECIPE_INCLUDE }),
        prisma.finishGood.count({ where }),
    ]);

    return { items: rows.map(mapResponse), total, page: Number(query.page ?? 1), take, query };
};

export const detail = async (fgSlug: string): Promise<ResponseFGRecipeDTO> => {
    const fg = await prisma.finishGood.findFirst({
        where: { slug: fgSlug, is_others: false, deleted_at: null },
        include: FG_RECIPE_INCLUDE,
    });
    if (!fg) throw new NotFoundError("FG tidak ditemukan");
    return mapResponse(fg);
};
```

(`upsert`/`destroy` — and their `BadRequestError`/`isPrismaForeignKeyError` usage — land in Tasks 6–7; the imports above already include what those need so this file doesn't need re-editing import lines later.)

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun test src/test/forecast/recipe/recipe.service.test.ts` (from `apps/api`)
Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/forecast/recipe/recipe.service.ts apps/api/src/test/forecast/recipe/recipe.service.test.ts
git commit -m "feat(api): recipe service list/detail (FG-centric LEFT JOIN)"
```

---

## Task 6: Backend Service — `upsert`

**REQUIRED SKILL:** `backend-service`, `backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/forecast/recipe/recipe.service.ts`
- Modify: `apps/api/src/test/forecast/recipe/recipe.service.test.ts`

- [ ] **Step 1: Write the failing tests**

Append to `recipe.service.test.ts` (uses the same `createFG`/`createRM`/`cleanup` helpers from Task 5):

```ts
describe("recipeService.upsert", () => {
  test("creates a new recipe with items", async () => {
    const fg = await createFG("C");
    const rm1 = await createRM("C1");
    const rm2 = await createRM("C2");

    const result = await recipeService.upsert(fg.slug, {
      description: "Resep C",
      items: [
        { rm_slug: rm1.slug, quantity: 2, use_size_calc: false },
        { rm_slug: rm2.slug, quantity: 0.5, use_size_calc: true },
      ],
    }, ACTOR);

    expect(result.item_count).toBe(2);
    expect(result.description).toBe("Resep C");
    expect(result.updated_by).toBe(ACTOR);
  });

  test("replaces items on second call (edit-in-place)", async () => {
    const fg = await createFG("D");
    const rm1 = await createRM("D1");
    const rm2 = await createRM("D2");

    await recipeService.upsert(fg.slug, { items: [{ rm_slug: rm1.slug, quantity: 1 }] }, ACTOR);
    const second = await recipeService.upsert(fg.slug, { items: [{ rm_slug: rm2.slug, quantity: 3 }] }, ACTOR);

    expect(second.item_count).toBe(1);
    expect(second.items[0]?.rm_slug).toBe(rm2.slug); // old item (rm1) is gone
  });

  test("throws NotFoundError when FG missing or is_others", async () => {
    const rm = await createRM("E1");
    await expect(
      recipeService.upsert("missing-fg", { items: [{ rm_slug: rm.slug, quantity: 1 }] }, ACTOR),
    ).rejects.toThrow();

    const fgOthers = await createFG("E-OTH", true);
    await expect(
      recipeService.upsert(fgOthers.slug, { items: [{ rm_slug: rm.slug, quantity: 1 }] }, ACTOR),
    ).rejects.toThrow();
  });

  test("throws BadRequestError when an rm_slug is missing or is_others", async () => {
    const fg = await createFG("F");
    await expect(
      recipeService.upsert(fg.slug, { items: [{ rm_slug: "does-not-exist", quantity: 1 }] }, ACTOR),
    ).rejects.toThrow();

    const rmOthers = await createRM("F-OTH", true);
    await expect(
      recipeService.upsert(fg.slug, { items: [{ rm_slug: rmOthers.slug, quantity: 1 }] }, ACTOR),
    ).rejects.toThrow();
  });

  test("two parallel upserts on the same fg_slug both succeed (idempotent, last-write-wins)", async () => {
    const fg = await createFG("G");
    const rmA = await createRM("G1");
    const rmB = await createRM("G2");

    const [r1, r2] = await Promise.all([
      recipeService.upsert(fg.slug, { items: [{ rm_slug: rmA.slug, quantity: 1 }] }, ACTOR),
      recipeService.upsert(fg.slug, { items: [{ rm_slug: rmB.slug, quantity: 2 }] }, ACTOR),
    ]);

    expect(r1.item_count).toBe(1);
    expect(r2.item_count).toBe(1);
    const final = await recipeService.detail(fg.slug);
    expect(final.item_count).toBe(1); // one of the two writes won, no crash/deadlock
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun test src/test/forecast/recipe/recipe.service.test.ts` (from `apps/api`)
Expected: FAIL — `recipeService.upsert is not a function`

- [ ] **Step 3: Implement `upsert`**

Append to `recipe.service.ts`:

```ts
export const upsert = async (
    fgSlug: string,
    data: RequestFGRecipeDTO,
    actorEmail: string,
): Promise<ResponseFGRecipeDTO> => {
    const fg = await prisma.finishGood.findFirst({
        where: { slug: fgSlug, is_others: false, deleted_at: null },
        select: { id: true },
    });
    if (!fg) throw new NotFoundError("FG tidak ditemukan");

    const rmSlugs = data.items.map((i) => i.rm_slug);
    const rms = await prisma.rawMaterial.findMany({
        where: { slug: { in: rmSlugs }, is_others: false, deleted_at: null },
        select: { id: true, slug: true },
    });
    if (rms.length !== new Set(rmSlugs).size) {
        throw new BadRequestError("Satu atau lebih bahan baku tidak ditemukan atau tidak valid");
    }
    const rmIdBySlug = new Map(rms.map((r) => [r.slug, r.id]));

    try {
        await prisma.$transaction(async (tx) => {
            await tx.fGRecipe.upsert({
                where: { fg_id: fg.id },
                create: { fg_id: fg.id, description: data.description ?? null, updated_by: actorEmail },
                update: { description: data.description ?? null, updated_by: actorEmail },
            });
            await tx.fGRecipeItem.deleteMany({ where: { fg_id: fg.id } });
            await tx.fGRecipeItem.createMany({
                data: data.items.map((item) => ({
                    fg_id: fg.id,
                    rm_id: rmIdBySlug.get(item.rm_slug)!,
                    quantity: item.quantity,
                    use_size_calc: item.use_size_calc ?? false,
                })),
            });
        });
    } catch (err) {
        // Rare TOCTOU: an RM in rmIdBySlug got deleted between the lookup above and this
        // transaction committing. Map it to the same 400 as an unknown rm_slug instead of
        // leaking a raw FK constraint error.
        if (isPrismaForeignKeyError(err)) {
            throw new BadRequestError("Satu atau lebih bahan baku tidak ditemukan atau tidak valid");
        }
        throw err;
    }

    return detail(fgSlug);
};
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun test src/test/forecast/recipe/recipe.service.test.ts` (from `apps/api`)
Expected: PASS (10 tests total)

- [ ] **Step 5: Verify no N+1 / type errors**

Run: `grep -nE "for .*await|map.*async.*await" apps/api/src/modules/application/forecast/recipe/` (from repo root)
Expected: no matches.
Run: `rtk tsc --noEmit` (from `apps/api`)
Expected: no new errors.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/application/forecast/recipe/recipe.service.ts apps/api/src/test/forecast/recipe/recipe.service.test.ts
git commit -m "feat(api): recipe service upsert (create-or-full-replace)"
```

---

## Task 7: Backend Service — `destroy`

**REQUIRED SKILL:** `backend-service`, `backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/forecast/recipe/recipe.service.ts`
- Modify: `apps/api/src/test/forecast/recipe/recipe.service.test.ts`

- [ ] **Step 1: Write the failing tests**

Append to `recipe.service.test.ts`:

```ts
describe("recipeService.destroy", () => {
  test("deletes the recipe and cascades items", async () => {
    const fg = await createFG("H");
    const rm = await createRM("H1");
    await recipeService.upsert(fg.slug, { items: [{ rm_slug: rm.slug, quantity: 1 }] }, ACTOR);

    const result = await recipeService.destroy(fg.slug);
    expect(result.message).toBeTruthy();

    const after = await recipeService.detail(fg.slug);
    expect(after.item_count).toBe(0);
  });

  test("throws NotFoundError when no recipe exists yet", async () => {
    const fg = await createFG("I");
    await expect(recipeService.destroy(fg.slug)).rejects.toThrow();
  });

  test("throws NotFoundError when FG slug does not exist", async () => {
    await expect(recipeService.destroy("does-not-exist-slug")).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun test src/test/forecast/recipe/recipe.service.test.ts` (from `apps/api`)
Expected: FAIL — `recipeService.destroy is not a function`

- [ ] **Step 3: Implement `destroy`**

Append to `recipe.service.ts`:

```ts
export const destroy = async (fgSlug: string): Promise<{ message: string }> => {
    const fg = await prisma.finishGood.findFirst({ where: { slug: fgSlug }, select: { id: true } });
    if (!fg) throw new NotFoundError("FG tidak ditemukan");
    try {
        await prisma.fGRecipe.delete({ where: { fg_id: fg.id } }); // cascade → FGRecipeItem
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Resep belum ada utk FG ini");
        throw err;
    }
    return { message: "Resep berhasil dihapus" };
};
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun test src/test/forecast/recipe/recipe.service.test.ts` (from `apps/api`)
Expected: PASS (13 tests total)

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/forecast/recipe/recipe.service.ts apps/api/src/test/forecast/recipe/recipe.service.test.ts
git commit -m "feat(api): recipe service destroy"
```

---

## Task 8: Backend Controller + Routes

**REQUIRED SKILL:** `backend-controller-routes`

**Files:**
- Create: `apps/api/src/modules/application/forecast/recipe/recipe.controller.ts`
- Create: `apps/api/src/modules/application/forecast/recipe/recipe.route.ts`
- Modify: `apps/api/src/modules/application/forecast/forecast.route.ts`

- [ ] **Step 1: Write the controller**

```ts
// apps/api/src/modules/application/forecast/recipe/recipe.controller.ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as recipeService from "./recipe.service.js";
import type { RequestFGRecipeDTO, QueryFGRecipeDTO, ParamFGRecipeDTO } from "./recipe.schema.js";
import type { RequestUser } from "../../../../types/index.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryFGRecipeDTO>(c, "query");
    return sendSuccess(c, await recipeService.list(query), 200);
};

export const detailHandler = async (c: Context) => {
    const { fg_slug } = getValidated<ParamFGRecipeDTO>(c, "param");
    return sendSuccess(c, await recipeService.detail(fg_slug), 200);
};

export const upsertHandler = async (c: Context) => {
    const { fg_slug } = getValidated<ParamFGRecipeDTO>(c, "param");
    const body        = getValidated<RequestFGRecipeDTO>(c, "json");
    const actorEmail  = (c.get("user") as RequestUser).email;
    const data = await recipeService.upsert(fg_slug, body, actorEmail);
    await logActivity(c, "UPDATE", `Updated recipe for FG ${fg_slug}`);
    return sendSuccess(c, data, 200);
};

export const deleteHandler = async (c: Context) => {
    const { fg_slug } = getValidated<ParamFGRecipeDTO>(c, "param");
    const data = await recipeService.destroy(fg_slug);
    await logActivity(c, "DELETE", `Deleted recipe for FG ${fg_slug}`);
    return sendSuccess(c, data, 200);
};
```

- [ ] **Step 2: Write the routes**

```ts
// apps/api/src/modules/application/forecast/recipe/recipe.route.ts
import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import {
    RequestFGRecipeSchema,
    QueryFGRecipeSchema,
    ParamFGRecipeSchema,
} from "@erp/shared/forecast/recipe/recipe.schema";
import { listHandler, detailHandler, upsertHandler, deleteHandler } from "./recipe.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const recipeRoute = new Hono<{ Variables: { user: RequestUser } }>();

recipeRoute.get("/",
    requirePerm("forecast:recipe:read"),
    validate("query", QueryFGRecipeSchema),
    listHandler,
);
recipeRoute.get("/:fg_slug",
    requirePerm("forecast:recipe:read"),
    validate("param", ParamFGRecipeSchema),
    detailHandler,
);
recipeRoute.put("/:fg_slug",
    requirePerm("forecast:recipe:write"),
    validate("param", ParamFGRecipeSchema),
    validate("json", RequestFGRecipeSchema),
    upsertHandler,
);
recipeRoute.delete("/:fg_slug",
    requirePerm("forecast:recipe:write"),
    validate("param", ParamFGRecipeSchema),
    deleteHandler,
);

export default recipeRoute;
```

- [ ] **Step 3: Mount under `/forecast/recipe`**

In `apps/api/src/modules/application/forecast/forecast.route.ts`, add the import next to the existing sub-route imports:

```ts
import recipeRoute from "./recipe/recipe.route.js";
```

and add the mount next to the existing `.route(...)` calls (same block as `settings`/`run`/`rm`):

```ts
forecastRoute.route("/recipe", recipeRoute);
```

- [ ] **Step 4: Verify it compiles and boots**

Run: `rtk tsc --noEmit` (from `apps/api`)
Expected: no new errors.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/forecast/recipe/recipe.controller.ts apps/api/src/modules/application/forecast/recipe/recipe.route.ts apps/api/src/modules/application/forecast/forecast.route.ts
git commit -m "feat(api): recipe controller + routes, mount /forecast/recipe"
```

---

## Task 9: Backend Route Integration Tests

**REQUIRED SKILL:** `backend-testing`

**Files:**
- Create: `apps/api/src/test/forecast/recipe/recipe.routes.test.ts`

- [ ] **Step 1: Write the tests**

```ts
// apps/api/src/test/forecast/recipe/recipe.routes.test.ts
import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../setup.js";

const FG_PREFIX = "RCP-RT-FG-";
const RM_PREFIX = "RCP-RT-RM-";

let superToken: string;
let noPermToken: string;

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ["forecast:recipe:read", "forecast:recipe:write"],
        is_system: true, email: "superadmin@test.local",
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "staff@test.local",
    });
});

async function cleanup() {
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
    await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: RM_PREFIX.toLowerCase() } } });
    await prisma.rawMatCategories.deleteMany({ where: { slug: "rcp-rt-cat" } });
    await prisma.unit.deleteMany({ where: { slug: "rcp-rt-unit-rm" } });
}
beforeEach(cleanup);
afterEach(cleanup);

async function createFG(suffix: string) {
    return prisma.finishGood.create({
        data: {
            code: `${FG_PREFIX}${suffix}`,
            slug: `${FG_PREFIX}${suffix}`.toLowerCase(),
            name: `Recipe Route FG ${suffix}`,
            updated_by: "seed@test.local",
        },
    });
}

async function createRM(suffix: string) {
    const unit = await prisma.unit.upsert({
        where: { slug: "rcp-rt-unit-rm" }, create: { name: "RCP-RT-Unit-RM", slug: "rcp-rt-unit-rm" }, update: {},
    });
    const cat = await prisma.rawMatCategories.upsert({
        where: { slug: "rcp-rt-cat" }, create: { name: "RCP-RT-Cat", slug: "rcp-rt-cat" }, update: {},
    });
    return prisma.rawMaterial.create({
        data: {
            name: `Recipe Route RM ${suffix}`, slug: `${RM_PREFIX}${suffix}`.toLowerCase(),
            unit_id: unit.id, raw_mat_categories_id: cat.id, updated_by: "seed@test.local",
        },
    });
}

describe("GET /api/app/forecast/recipe", () => {
    test("401/403 without forecast:recipe:read", async () => {
        const res = await app.request("/api/app/forecast/recipe", {
            headers: { Authorization: `Bearer ${noPermToken}` },
        });
        expect([401, 403]).toContain(res.status);
    });

    test("200 with perm", async () => {
        const res = await app.request("/api/app/forecast/recipe", {
            headers: { Authorization: `Bearer ${superToken}` },
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(Array.isArray(body.data.items)).toBe(true);
    });
});

describe("GET /api/app/forecast/recipe/:fg_slug", () => {
    test("200, item_count 0 for FG with no recipe", async () => {
        const fg = await createFG("A");
        const res = await app.request(`/api/app/forecast/recipe/${fg.slug}`, {
            headers: { Authorization: `Bearer ${superToken}` },
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.item_count).toBe(0);
    });

    test("404 for unknown slug", async () => {
        const res = await app.request("/api/app/forecast/recipe/does-not-exist", {
            headers: { Authorization: `Bearer ${superToken}` },
        });
        expect(res.status).toBe(404);
    });
});

describe("PUT /api/app/forecast/recipe/:fg_slug", () => {
    test("401/403 without forecast:recipe:write", async () => {
        const fg = await createFG("B");
        const res = await app.request(`/api/app/forecast/recipe/${fg.slug}`, {
            method: "PUT",
            headers: { Authorization: `Bearer ${noPermToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({ items: [] }),
        });
        expect([401, 403]).toContain(res.status);
    });

    test("400 on empty items", async () => {
        const fg = await createFG("C");
        const res = await app.request(`/api/app/forecast/recipe/${fg.slug}`, {
            method: "PUT",
            headers: { Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({ items: [] }),
        });
        expect(res.status).toBe(400);
    });

    test("400 on duplicate rm_slug in payload", async () => {
        const fg = await createFG("D");
        const rm = await createRM("D1");
        const res = await app.request(`/api/app/forecast/recipe/${fg.slug}`, {
            method: "PUT",
            headers: { Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({ items: [{ rm_slug: rm.slug, quantity: 1 }, { rm_slug: rm.slug, quantity: 2 }] }),
        });
        expect(res.status).toBe(400);
    });

    test("200 on valid payload, persists and logs activity", async () => {
        const fg = await createFG("E");
        const rm = await createRM("E1");
        const res = await app.request(`/api/app/forecast/recipe/${fg.slug}`, {
            method: "PUT",
            headers: { Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({ items: [{ rm_slug: rm.slug, quantity: 2.5 }] }),
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.item_count).toBe(1);

        const log = await prisma.loggingActivity.findFirst({
            where: { activity: "UPDATE", description: { contains: fg.slug } },
            orderBy: { created_at: "desc" },
        });
        expect(log).not.toBeNull();
    });
});

describe("DELETE /api/app/forecast/recipe/:fg_slug", () => {
    test("404 when no recipe exists", async () => {
        const fg = await createFG("F");
        const res = await app.request(`/api/app/forecast/recipe/${fg.slug}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${superToken}` },
        });
        expect(res.status).toBe(404);
    });

    test("200 when recipe exists", async () => {
        const fg = await createFG("G");
        const rm = await createRM("G1");
        await app.request(`/api/app/forecast/recipe/${fg.slug}`, {
            method: "PUT",
            headers: { Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({ items: [{ rm_slug: rm.slug, quantity: 1 }] }),
        });
        const res = await app.request(`/api/app/forecast/recipe/${fg.slug}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${superToken}` },
        });
        expect(res.status).toBe(200);
    });
});
```

(`app.js` import path, `encryptAccess` params, and `TEST_SUPERADMIN_ID`/`TEST_STAFF_ID` mirror the exact pattern in `apps/api/src/test/suppliers/supplier.routes.test.ts` — check that file if any of these paths differ at implementation time.)

- [ ] **Step 2: Run the tests**

Run: `bun test src/test/forecast/recipe/recipe.routes.test.ts` (from `apps/api`)
Expected: PASS (10 tests)

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/test/forecast/recipe/recipe.routes.test.ts
git commit -m "test(api): recipe route integration tests (RBAC + CRUD status codes)"
```

---

## Task 10: Backend Security Review

**REQUIRED SKILL:** `backend-security-review`

- [ ] **Step 1: Run the security review skill against the new module**

Scope: `apps/api/src/modules/application/forecast/recipe/**`. Check specifically: `requirePerm` present on all 4 routes (done in Task 8 — verify, don't re-add), no raw SQL (none in this module), no unbounded `take` (schema caps at 500 — verify), no data exposure across FG/RM `is_others` boundary (verify `list`/`detail`/`upsert` all filter `is_others: false` — done in Task 5/6, verify).

- [ ] **Step 2: Fix any findings, re-run affected tests, commit**

```bash
git add -A
git commit -m "fix(api): address backend-security-review findings for recipe module"
```
(Skip this commit if the review finds nothing — expected outcome given Tasks 5–9 already built these guards in.)

---

# Frontend Track

*(Runs in parallel with the Backend Track — starts right after Task 2, does not wait on Task 3 or any other BE task.)*

## Task 11: Relocate `RmPicker`

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`

**Files:**
- Create: `apps/web/src/features/inventory/rm/components/rm-picker.tsx`
- Delete: `apps/web/src/features/inventory/issuance/rm/components/form/rm-picker.tsx`
- Modify: the file(s) that import the old path (find via grep in Step 1)
- Create: `apps/web/src/test/inventory/rm/components/rm-picker.test.tsx`
- Delete: any existing test file for the old location (if present — check via grep in Step 1)

- [ ] **Step 1: Find current usages**

Run: `grep -rln "issuance/rm/components/form/rm-picker" apps/web/src`
Expected: at least one consumer file inside `features/inventory/issuance/rm/components/form/` (e.g. an issuance form). Note every path returned — they all need their import updated in Step 4.

- [ ] **Step 2: Create the relocated component**

```tsx
// apps/web/src/features/inventory/rm/components/rm-picker.tsx
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronsUpDown, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
} from "@/components/ui/command";
import { useDebounce } from "@/shared/hooks";
import { inventoryRmQueries } from "@/features/inventory/rm/rm.queries";
import type { ResponseRMDTO } from "@erp/shared/inventory/rm/rm.schema";

interface Props {
    value: string;
    onChange: (slug: string) => void;
    placeholder?: string;
    disabled?: boolean;
    excludeOthers?: boolean;
    excludeSlugs?: string[];
}

export function RmPicker({
    value, onChange, placeholder = "Pilih material RM", disabled,
    excludeOthers = true, excludeSlugs = [],
}: Props) {
    const [open, setOpen] = useState(false);
    const [searchInput, setSearchInput] = useState("");
    const debounced = useDebounce(searchInput, 400);

    const { data, isLoading } = useQuery(
        inventoryRmQueries.list({
            search: debounced || undefined, take: 50, sortBy: "name", sortOrder: "asc", page: 1,
            is_others: excludeOthers ? false : undefined,
        }),
    );

    const items = (data?.items ?? []).filter((f) => !excludeSlugs.includes(f.slug));
    const selected = items.find((f) => f.slug === value) as ResponseRMDTO | undefined;
    const display = selected ? `${selected.barcode} — ${selected.name}` : value || undefined;

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button
                    variant="outline"
                    type="button"
                    disabled={disabled}
                    className="w-full justify-start text-left font-medium h-9 px-3 text-xs border-border bg-card hover:bg-muted shadow-none"
                >
                    <ChevronsUpDown className="mr-2 h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <span className={cn("truncate", !display && "text-muted-foreground")}>
                        {display ?? placeholder}
                    </span>
                </Button>
            </PopoverTrigger>
            <PopoverContent className="w-80 p-0" align="start">
                <Command shouldFilter={false}>
                    <CommandInput
                        placeholder="Cari barcode atau nama..."
                        value={searchInput}
                        onValueChange={setSearchInput}
                    />
                    <CommandList className="max-h-64">
                        {isLoading && (
                            <div className="flex items-center justify-center py-6">
                                <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                            </div>
                        )}
                        {!isLoading && items.length === 0 && <CommandEmpty />}
                        {!isLoading && items.length > 0 && (
                            <CommandGroup>
                                {items.map((f) => (
                                    <CommandItem
                                        key={f.slug}
                                        value={f.slug}
                                        onSelect={() => {
                                            onChange(f.slug);
                                            setOpen(false);
                                        }}
                                    >
                                        <div className="flex flex-col">
                                            <span className="text-xs font-bold text-foreground">{f.barcode} — {f.name}</span>
                                            <span className="text-[9px] text-muted-foreground font-mono">{f.slug}</span>
                                        </div>
                                    </CommandItem>
                                ))}
                            </CommandGroup>
                        )}
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
}
```

Note: the original had a bare `is_others: true` in its query — the relocated version defaults `excludeOthers: true` → `is_others: false`, which is the *intended* filter for both consumers (issuance and this module both operate on real, non-`is_others` RM). If the issuance consumer specifically relied on the old (likely-unintended) `is_others: true` value, that surfaces as a behavior change — check the issuance form's expected RM set in Step 5's manual verification and pass `excludeOthers={false}` there only if issuance genuinely needs `is_others` RM included.

- [ ] **Step 3: Delete the old file**

```bash
git rm apps/web/src/features/inventory/issuance/rm/components/form/rm-picker.tsx
```

- [ ] **Step 4: Update every consumer found in Step 1**

For each file, change:
```ts
import { RmPicker } from "@/features/inventory/issuance/rm/components/form/rm-picker";
```
to:
```ts
import { RmPicker } from "@/features/inventory/rm/components/rm-picker";
```

- [ ] **Step 5: Write the relocated test**

```tsx
// apps/web/src/test/inventory/rm/components/rm-picker.test.tsx
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RmPicker } from "@/features/inventory/rm/components/rm-picker";

vi.mock("@/features/inventory/rm/rm.queries", () => ({
    inventoryRmQueries: {
        list: (params: unknown) => ({ queryKey: ["rm", params], queryFn: async () => ({
            items: [
                { slug: "rm-a", name: "RM A", barcode: "BC-A" },
                { slug: "rm-b", name: "RM B", barcode: "BC-B" },
            ],
            total: 2, page: 1, take: 50, query: params,
        }) }),
    },
}));

function renderWithClient(ui: React.ReactElement) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe("RmPicker", () => {
    beforeEach(() => vi.clearAllMocks());

    it("shows placeholder when no value selected", () => {
        renderWithClient(<RmPicker value="" onChange={vi.fn()} />);
        expect(screen.getByText("Pilih material RM")).toBeInTheDocument();
    });

    it("opens popover and lists options, excluding excludeSlugs", async () => {
        renderWithClient(<RmPicker value="" onChange={vi.fn()} excludeSlugs={["rm-b"]} />);
        fireEvent.click(screen.getByRole("button"));
        await waitFor(() => expect(screen.getByText(/BC-A — RM A/)).toBeInTheDocument());
        expect(screen.queryByText(/BC-B — RM B/)).not.toBeInTheDocument();
    });

    it("calls onChange and closes on select", async () => {
        const onChange = vi.fn();
        renderWithClient(<RmPicker value="" onChange={onChange} />);
        fireEvent.click(screen.getByRole("button"));
        await waitFor(() => screen.getByText(/BC-A — RM A/));
        fireEvent.click(screen.getByText(/BC-A — RM A/));
        expect(onChange).toHaveBeenCalledWith("rm-a");
    });
});
```

- [ ] **Step 6: Run tests**

Run: `bun run test src/test/inventory/rm/components/rm-picker.test.tsx` (from `apps/web`)
Expected: PASS (3 tests). Also run any pre-existing issuance test that covered the old picker location (find via `grep -rl "rm-picker" apps/web/src/test/inventory/issuance`) and confirm it still passes after the import-path update in Step 4 — update its import if it referenced the component directly.

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "refactor(web): relocate RmPicker to inventory/rm, add excludeOthers/excludeSlugs"
```

---

## Task 12: Frontend Service

**REQUIRED SKILL:** `frontend-service`

**Files:**
- Create: `apps/web/src/features/forecast/recipe/recipe.service.ts`
- Create: `apps/web/src/test/forecast/recipe/recipe.service.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
// apps/web/src/test/forecast/recipe/recipe.service.test.ts
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as recipeService from "@/features/forecast/recipe/recipe.service";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => apiFetchMock.mockReset());

describe("recipeService", () => {
    it("list() GETs /forecast/recipe with searchParams", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: {} } as never);
        await recipeService.list({ search: "abc", page: 1 });
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/recipe", { searchParams: { search: "abc", page: 1 } });
    });

    it("detail() GETs /forecast/recipe/:slug", async () => {
        apiFetchMock.mockResolvedValueOnce({} as never);
        await recipeService.detail("fg-a");
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/recipe/fg-a");
    });

    it("upsert() PUTs /forecast/recipe/:slug with json body", async () => {
        apiFetchMock.mockResolvedValueOnce({} as never);
        const body = { items: [{ rm_slug: "rm-a", quantity: 1 }] };
        await recipeService.upsert("fg-a", body);
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/recipe/fg-a", { method: "PUT", json: body });
    });

    it("destroy() DELETEs /forecast/recipe/:slug", async () => {
        apiFetchMock.mockResolvedValueOnce({ message: "ok" } as never);
        await recipeService.destroy("fg-a");
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/recipe/fg-a", { method: "DELETE" });
    });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `bun run test src/test/forecast/recipe/recipe.service.test.ts` (from `apps/web`)
Expected: FAIL — module not found

- [ ] **Step 3: Write the service**

```ts
// apps/web/src/features/forecast/recipe/recipe.service.ts
import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type {
    QueryFGRecipeDTO,
    RequestFGRecipeDTO,
    ResponseFGRecipeDTO,
} from "@erp/shared/forecast/recipe/recipe.schema";

const BASE = "/forecast/recipe";

export const list = (
    params: QueryFGRecipeDTO = {},
): Promise<PaginatedResponse<ResponseFGRecipeDTO, QueryFGRecipeDTO>> =>
    apiFetch<PaginatedResponse<ResponseFGRecipeDTO, QueryFGRecipeDTO>>(BASE, { searchParams: params });

export const detail = (fgSlug: string): Promise<ResponseFGRecipeDTO> =>
    apiFetch<ResponseFGRecipeDTO>(`${BASE}/${fgSlug}`);

export const upsert = (fgSlug: string, body: RequestFGRecipeDTO): Promise<ResponseFGRecipeDTO> =>
    apiFetch<ResponseFGRecipeDTO>(`${BASE}/${fgSlug}`, { method: "PUT", json: body });

export const destroy = (fgSlug: string): Promise<{ message: string }> =>
    apiFetch<{ message: string }>(`${BASE}/${fgSlug}`, { method: "DELETE" });
```

- [ ] **Step 4: Run to verify it passes**

Run: `bun run test src/test/forecast/recipe/recipe.service.test.ts` (from `apps/web`)
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/forecast/recipe/recipe.service.ts apps/web/src/test/forecast/recipe/recipe.service.test.ts
git commit -m "feat(web): recipe service (apiFetch transport)"
```

---

## Task 13: Frontend queryOptions Factory

**REQUIRED SKILL:** `frontend-query-hooks`

**Files:**
- Create: `apps/web/src/features/forecast/recipe/recipe.queries.ts`
- Create: `apps/web/src/test/forecast/recipe/recipe.queries.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// apps/web/src/test/forecast/recipe/recipe.queries.test.ts
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/forecast/recipe/recipe.service", () => ({
    list: vi.fn(async () => ({ items: [], total: 0, page: 1, take: 25, query: {} })),
    detail: vi.fn(async () => ({ fg_slug: "fg-a" })),
}));

import { recipeQueries } from "@/features/forecast/recipe/recipe.queries";
import * as recipeService from "@/features/forecast/recipe/recipe.service";

describe("recipeQueries", () => {
    it("list() has a deterministic queryKey including params", () => {
        const opts = recipeQueries.list({ search: "abc" });
        expect(opts.queryKey).toEqual(["forecast.recipes", { search: "abc" }]);
    });

    it("list().queryFn delegates to recipeService.list", async () => {
        const opts = recipeQueries.list({ search: "abc" });
        await opts.queryFn?.(undefined as never);
        expect(recipeService.list).toHaveBeenCalledWith({ search: "abc" });
    });

    it("detail(slug).queryFn delegates to recipeService.detail", async () => {
        const opts = recipeQueries.detail("fg-a");
        await opts.queryFn?.(undefined as never);
        expect(recipeService.detail).toHaveBeenCalledWith("fg-a");
    });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `bun run test src/test/forecast/recipe/recipe.queries.test.ts` (from `apps/web`)
Expected: FAIL — module not found

- [ ] **Step 3: Write the factory**

```ts
// apps/web/src/features/forecast/recipe/recipe.queries.ts
import { queryOptions } from "@tanstack/react-query";
import * as recipeService from "./recipe.service";
import type { QueryFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";

export const recipeQueries = {
    list: (params: QueryFGRecipeDTO) =>
        queryOptions({
            queryKey: ["forecast.recipes", params],
            queryFn: () => recipeService.list(params),
        }),
    detail: (fgSlug: string) =>
        queryOptions({
            queryKey: ["forecast.recipes", fgSlug],
            queryFn: () => recipeService.detail(fgSlug),
        }),
};
```

- [ ] **Step 4: Run to verify it passes**

Run: `bun run test src/test/forecast/recipe/recipe.queries.test.ts` (from `apps/web`)
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/forecast/recipe/recipe.queries.ts apps/web/src/test/forecast/recipe/recipe.queries.test.ts
git commit -m "feat(web): recipe queryOptions factory"
```

---

## Task 14: Frontend Hooks

**REQUIRED SKILL:** `frontend-query-hooks`

**Files:**
- Create: `apps/web/src/features/forecast/recipe/use.recipe.ts`
- Create: `apps/web/src/test/forecast/recipe/use.recipe.test.ts`

- [ ] **Step 1: Write the failing tests**

```tsx
// apps/web/src/test/forecast/recipe/use.recipe.test.ts
import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const listMock = vi.fn(async () => ({ items: [{ fg_slug: "fg-a" }], total: 1, page: 1, take: 25, query: {} }));
const detailMock = vi.fn(async () => ({ fg_slug: "fg-a", item_count: 0 }));

vi.mock("@/features/forecast/recipe/recipe.service", () => ({
    list: (...args: unknown[]) => listMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
    upsert: vi.fn(),
    destroy: vi.fn(),
}));

import { useRecipe } from "@/features/forecast/recipe/use.recipe";

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe("useRecipe", () => {
    beforeEach(() => {
        listMock.mockClear();
        detailMock.mockClear();
    });

    it("with params only: fetches list, skips detail", async () => {
        const { result } = renderHook(() => useRecipe({ page: 1 }, undefined), { wrapper });
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(listMock).toHaveBeenCalledTimes(1);
        expect(detailMock).not.toHaveBeenCalled();
    });

    it("with fgSlug only: fetches detail, skips list", async () => {
        const { result } = renderHook(() => useRecipe(undefined, "fg-a"), { wrapper });
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(detailMock).toHaveBeenCalledTimes(1);
        expect(listMock).not.toHaveBeenCalled();
    });

    it("regression: manual refetch() with only params set never calls detail's queryFn", async () => {
        const { result } = renderHook(() => useRecipe({ page: 1 }, undefined), { wrapper });
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        detailMock.mockClear();
        await result.current.refetch();
        expect(detailMock).not.toHaveBeenCalled(); // skipToken must hold through manual refetch
    });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `bun run test src/test/forecast/recipe/use.recipe.test.ts` (from `apps/web`)
Expected: FAIL — module not found

- [ ] **Step 3: Write the hooks**

```ts
// apps/web/src/features/forecast/recipe/use.recipe.ts
import { useState, useEffect, useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient, skipToken } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import type { ApiClientError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { recipeQueries } from "./recipe.queries";
import * as recipeService from "./recipe.service";
import type {
    RequestFGRecipeDTO,
    ResponseFGRecipeDTO,
    QueryFGRecipeDTO,
} from "@erp/shared/forecast/recipe/recipe.schema";

export function useRecipe(params?: QueryFGRecipeDTO, fgSlug?: string) {
    const list = useQuery({
        queryKey: recipeQueries.list(params as QueryFGRecipeDTO).queryKey,
        queryFn: params && !fgSlug ? recipeQueries.list(params as QueryFGRecipeDTO).queryFn : skipToken,
    });
    const detail = useQuery({
        queryKey: recipeQueries.detail(fgSlug ?? "").queryKey,
        queryFn: fgSlug && !params ? recipeQueries.detail(fgSlug).queryFn : skipToken,
    });
    return {
        recipes: list.data,
        recipe: detail.data,
        isLoading: list.isLoading || detail.isLoading,
        isError: list.isError || detail.isError,
        isFetching: list.isFetching || detail.isFetching,
        refetch: async () => { await Promise.all([list.refetch(), detail.refetch()]); },
    };
}

export function useFormRecipe() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();

    const upsert = useMutation<ResponseFGRecipeDTO, ApiClientError, { fgSlug: string; body: RequestFGRecipeDTO }>({
        mutationKey: ["recipe", "upsert"],
        mutationFn: ({ fgSlug, body }) => recipeService.upsert(fgSlug, body),
        onSuccess: () => {
            setNotif({ title: "Simpan Resep", message: "Resep berhasil disimpan" });
            qc.invalidateQueries({ queryKey: ["forecast.recipes"], type: "all" });
        },
    });

    return { upsert };
}

export function useActionRecipe() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();

    const destroy = useMutation<{ message: string }, ApiClientError, string>({
        mutationKey: ["recipe", "destroy"],
        mutationFn: (fgSlug) => recipeService.destroy(fgSlug),
        onSuccess: () => {
            setNotif({ title: "Hapus Resep", message: "Resep berhasil dihapus" });
            qc.invalidateQueries({ queryKey: ["forecast.recipes"], type: "all" });
        },
    });

    return { destroy };
}

export function useRecipeTableState() {
    const navigate = useNavigate({ from: "/(application)/forecast/recipe" });
    const search = useSearch({ from: "/(application)/forecast/recipe" }) as QueryFGRecipeDTO;
    const patch = useCallback(
        (next: Partial<QueryFGRecipeDTO>) => navigate({ search: (prev) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    useEffect(() => { patch({ search: debouncedSearch || undefined, page: 1 }); }, [debouncedSearch]);

    const sortBy = search.sortBy ?? "updated_at";
    const sortOrder = search.sortOrder ?? "desc";
    const onSort = useCallback((key: NonNullable<QueryFGRecipeDTO["sortBy"]>) => {
        patch({ sortBy: key, sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc", page: 1 });
    }, [sortBy, sortOrder, patch]);

    const queryParams = useMemo<QueryFGRecipeDTO>(() => ({
        take: search.take ?? 25,
        page: search.page ?? 1,
        search: search.search ?? undefined,
        sortBy, sortOrder,
    }), [search, sortBy, sortOrder]);

    return {
        search: searchInput, setSearch: setSearchInput, sortBy, sortOrder, onSort, queryParams,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
    };
}

export function useRecipeQuery(params: QueryFGRecipeDTO) {
    const q = useRecipe(params);
    return { data: q.recipes?.items ?? [], meta: q.recipes, ...q };
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `bun run test src/test/forecast/recipe/use.recipe.test.ts` (from `apps/web`)
Expected: PASS (3 tests)

- [ ] **Step 5: Verify mutation generics compile**

Run: `bun run typecheck` (from `apps/web`)
Expected: no new errors.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/forecast/recipe/use.recipe.ts apps/web/src/test/forecast/recipe/use.recipe.test.ts
git commit -m "feat(web): recipe hooks (READ/WRITE/ACTION/TableState/Query, skipToken-gated)"
```

---

## Task 15: Frontend Route Entry

**REQUIRED SKILL:** `frontend-dev-flow`

**Files:**
- Create: `apps/web/src/app/(application)/forecast/recipe.tsx`

- [ ] **Step 1: Write the route**

```tsx
// apps/web/src/app/(application)/forecast/recipe.tsx
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { QueryFGRecipeSchema } from "@erp/shared/forecast/recipe/recipe.schema";
import { recipeQueries } from "@/features/forecast/recipe/recipe.queries";
import { RecipeList } from "@/features/forecast/recipe/components";

export const Route = createFileRoute("/(application)/forecast/recipe")({
    validateSearch: (search) => QueryFGRecipeSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => context.queryClient.ensureQueryData(recipeQueries.list(deps.search)),
    component: RecipePage,
    pendingComponent: () => <div>Loading data...</div>,
});

function RecipePage() {
    return <RecipeList />;
}
```

(`z` import is only needed if `QueryFGRecipeSchema.parse` requires it in scope elsewhere in the file — remove if unused after Task 17 wires the real `RecipeList`; keep the import list minimal per `frontend-type-safety`.)

- [ ] **Step 2: Verify route registration**

Run: `bun run dev` (from `apps/web`), navigate to `/forecast/recipe`
Expected: page renders (will show a loading/empty list until Task 17 lands `RecipeList` — if run before Task 17 exists, this step is deferred until after Task 17; do not block committing this file, `components/index.tsx` re-export is created there).

- [ ] **Step 3: Commit**

```bash
git add "apps/web/src/app/(application)/forecast/recipe.tsx"
git commit -m "feat(web): forecast recipe route entry"
```

---

## Task 16: Frontend Table Columns

**REQUIRED SKILL:** `frontend-ui-design`

**Files:**
- Create: `apps/web/src/features/forecast/recipe/components/table/columns.tsx`
- Create: `apps/web/src/test/forecast/recipe/components/columns.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// apps/web/src/test/forecast/recipe/components/columns.test.tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { recipeColumns } from "@/features/forecast/recipe/components/table/columns";
import type { ResponseFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";

function TestTable({ data }: { data: ResponseFGRecipeDTO[] }) {
    const table = useReactTable({ data, columns: recipeColumns, getCoreRowModel: getCoreRowModel() });
    return (
        <table>
            <tbody>
                {table.getRowModel().rows.map((row) => (
                    <tr key={row.id}>
                        {row.getVisibleCells().map((cell) => (
                            <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                        ))}
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

const BASE: ResponseFGRecipeDTO = {
    fg_slug: "fg-a", fg_code: "FG-A", fg_name: "FG A", fg_unit: "PCS",
    description: null, items: [], item_count: 0, updated_by: null,
    updated_at: new Date("2026-08-01"),
};

describe("recipeColumns", () => {
    it("renders 'Belum Ada Resep' badge when item_count is 0", () => {
        render(<TestTable data={[BASE]} />);
        expect(screen.getByText("Belum Ada Resep")).toBeInTheDocument();
    });

    it("renders item count badge when item_count > 0", () => {
        render(<TestTable data={[{ ...BASE, item_count: 3 }]} />);
        expect(screen.getByText("3 Bahan")).toBeInTheDocument();
    });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `bun run test src/test/forecast/recipe/components/columns.test.tsx` (from `apps/web`)
Expected: FAIL — module not found

- [ ] **Step 3: Write the columns**

```tsx
// apps/web/src/features/forecast/recipe/components/table/columns.tsx
import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";

function formatDate(date: Date): string {
    return new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric" }).format(date);
}

export const recipeColumns: ColumnDef<ResponseFGRecipeDTO>[] = [
    {
        accessorKey: "fg_code",
        header: "Kode FG",
        cell: ({ row }) => <span className="font-mono text-sm font-bold text-foreground">{row.original.fg_code}</span>,
    },
    {
        accessorKey: "fg_name",
        header: "Nama FG",
        cell: ({ row }) => <span className="text-sm font-bold text-foreground">{row.original.fg_name}</span>,
    },
    {
        accessorKey: "fg_unit",
        header: "Satuan",
        cell: ({ row }) => <span className="text-sm text-muted-foreground">{row.original.fg_unit ?? "-"}</span>,
    },
    {
        accessorKey: "item_count",
        header: "Bahan Baku",
        cell: ({ row }) => {
            const n = row.original.item_count;
            return n === 0
                ? <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-muted-foreground">Belum Ada Resep</span>
                : <span className="rounded-full border border-info/25 bg-info/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-info">{n} Bahan</span>;
        },
    },
    {
        accessorKey: "updated_at",
        header: "Terakhir Update",
        cell: ({ row }) => <span className="text-[9px] text-muted-foreground">{formatDate(row.original.updated_at)}</span>,
    },
];
```

- [ ] **Step 4: Run to verify it passes**

Run: `bun run test src/test/forecast/recipe/components/columns.test.tsx` (from `apps/web`)
Expected: PASS (2 tests)

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/forecast/recipe/components/table/columns.tsx apps/web/src/test/forecast/recipe/components/columns.test.tsx
git commit -m "feat(web): recipe table columns"
```

---

## Task 17: Frontend List Component

**REQUIRED SKILL:** `frontend-ui-design`

**Files:**
- Create: `apps/web/src/features/forecast/recipe/components/index.tsx`

- [ ] **Step 1: Write the list component**

```tsx
// apps/web/src/features/forecast/recipe/components/index.tsx
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { DataTable } from "@/components/ui/table";
import { recipeColumns } from "./table/columns";
import { RecipeDialog } from "./recipe-dialog";
import { useRecipeQuery, useRecipeTableState } from "../use.recipe";
import type { ResponseFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";

export function RecipeList() {
    const { search, setSearch, queryParams } = useRecipeTableState();
    const { data, isLoading } = useRecipeQuery(queryParams);
    const [selected, setSelected] = useState<ResponseFGRecipeDTO | null>(null);

    return (
        <div className="flex w-full flex-col gap-5">
            <h1 className="text-2xl font-bold tracking-tight">Resep (BOM)</h1>

            <div className="flex flex-col gap-4 rounded-md border border-border bg-muted/50 p-4 md:flex-row md:items-center md:justify-between">
                <Input
                    className="h-9 max-w-xs bg-card text-xs"
                    placeholder="Cari kode atau nama FG..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                />
            </div>

            <DataTable
                columns={recipeColumns}
                data={data}
                isLoading={isLoading}
                onRowClick={(row: ResponseFGRecipeDTO) => setSelected(row)}
            />

            {selected && (
                <RecipeDialog
                    fgSlug={selected.fg_slug}
                    fgName={selected.fg_name}
                    open={!!selected}
                    onOpenChange={(open) => { if (!open) setSelected(null); }}
                />
            )}
        </div>
    );
}
```

(`DataTable`'s exact prop names for loading state / row click come from `@/components/ui/table` — match whatever the existing `forecast/rm` or `inventory/fg` list component passes; adjust `isLoading`/`onRowClick` prop names to that exact API if they differ at implementation time, the shape here is illustrative of intent, not a guess at an undocumented prop.)

- [ ] **Step 2: Verify the route renders**

Run: `bun run dev` (from `apps/web`), navigate to `/forecast/recipe`
Expected: list renders (empty or with seeded data), search input works, `bun run test src/test/arch/palette.arch.test.ts` (from `apps/web`) passes (no hardcoded colors introduced).

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/features/forecast/recipe/components/index.tsx
git commit -m "feat(web): recipe list component"
```

---

## Task 18: Frontend Recipe Item Row

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`

*(Depends on Task 11 — the relocated `RmPicker` — within the FE track only; does not depend on any BE task.)*

**Files:**
- Create: `apps/web/src/features/forecast/recipe/components/recipe-item-row.tsx`
- Create: `apps/web/src/test/forecast/recipe/components/recipe-item-row.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// apps/web/src/test/forecast/recipe/components/recipe-item-row.test.tsx
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { RecipeItemRow } from "@/features/forecast/recipe/components/recipe-item-row";
import type { RequestFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";

vi.mock("@/features/inventory/rm/components/rm-picker", () => ({
    RmPicker: ({ excludeSlugs }: { excludeSlugs: string[] }) => (
        <div data-testid="rm-picker" data-exclude={excludeSlugs.join(",")} />
    ),
}));

function Harness({ excludeSlugs }: { excludeSlugs: string[] }) {
    const form = useForm<RequestFGRecipeDTO>({ defaultValues: { items: [{ rm_slug: "", quantity: 0 }] } });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return (
        <QueryClientProvider client={qc}>
            <RecipeItemRow control={form.control} index={0} onRemove={vi.fn()} excludeSlugs={excludeSlugs} />
        </QueryClientProvider>
    );
}

describe("RecipeItemRow", () => {
    it("passes excludeSlugs through to RmPicker", () => {
        render(<Harness excludeSlugs={["rm-b", "rm-c"]} />);
        expect(screen.getByTestId("rm-picker")).toHaveAttribute("data-exclude", "rm-b,rm-c");
    });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `bun run test src/test/forecast/recipe/components/recipe-item-row.test.tsx` (from `apps/web`)
Expected: FAIL — module not found

- [ ] **Step 3: Write the component**

```tsx
// apps/web/src/features/forecast/recipe/components/recipe-item-row.tsx
import { Controller, type Control } from "react-hook-form";
import { X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { RmPicker } from "@/features/inventory/rm/components/rm-picker";
import type { RequestFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";

interface Props {
    control: Control<RequestFGRecipeDTO>;
    index: number;
    onRemove: () => void;
    excludeSlugs: string[];
}

export function RecipeItemRow({ control, index, onRemove, excludeSlugs }: Props) {
    return (
        <div className="flex items-center gap-2 rounded-md border border-border bg-card p-2">
            <Controller
                control={control}
                name={`items.${index}.rm_slug`}
                render={({ field }) => (
                    <RmPicker value={field.value} onChange={field.onChange} excludeSlugs={excludeSlugs} />
                )}
            />
            <Controller
                control={control}
                name={`items.${index}.quantity`}
                render={({ field }) => (
                    <Input
                        type="number"
                        step="any"
                        className="h-9 w-28 text-xs"
                        value={field.value ?? ""}
                        onChange={(e) => field.onChange(e.target.valueAsNumber)}
                    />
                )}
            />
            <Controller
                control={control}
                name={`items.${index}.use_size_calc`}
                render={({ field }) => (
                    <label className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase text-muted-foreground">
                        <Switch checked={field.value ?? false} onCheckedChange={field.onChange} />
                        Size-calc
                    </label>
                )}
            />
            <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 rounded-md text-destructive hover:bg-destructive/10"
                onClick={onRemove}
            >
                <X className="size-4" />
            </Button>
        </div>
    );
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `bun run test src/test/forecast/recipe/components/recipe-item-row.test.tsx` (from `apps/web`)
Expected: PASS (1 test)

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/forecast/recipe/components/recipe-item-row.tsx apps/web/src/test/forecast/recipe/components/recipe-item-row.test.tsx
git commit -m "feat(web): recipe item row (RmPicker + qty + use_size_calc)"
```

---

## Task 19: Frontend Recipe Dialog + Delete Dialog

**REQUIRED SKILL:** `frontend-ui-design`

*(Depends on Task 18 within the FE track.)*

**Files:**
- Create: `apps/web/src/features/forecast/recipe/components/recipe-dialog.tsx`
- Create: `apps/web/src/features/forecast/recipe/components/delete-recipe-dialog.tsx`
- Create: `apps/web/src/test/forecast/recipe/components/recipe-dialog.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// apps/web/src/test/forecast/recipe/components/recipe-dialog.test.tsx
import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const upsertMutate = vi.fn();
vi.mock("@/features/forecast/recipe/use.recipe", () => ({
    useRecipe: () => ({ recipe: { fg_slug: "fg-a", description: null, items: [], item_count: 0 }, isLoading: false }),
    useFormRecipe: () => ({ upsert: { mutate: upsertMutate, isPending: false } }),
}));

import { RecipeDialog } from "@/features/forecast/recipe/components/recipe-dialog";

function renderDialog() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={qc}>
            <RecipeDialog fgSlug="fg-a" fgName="FG A" open onOpenChange={vi.fn()} />
        </QueryClientProvider>,
    );
}

describe("RecipeDialog", () => {
    it("renders empty state with an 'add item' action when the FG has no recipe yet", () => {
        renderDialog();
        expect(screen.getByText(/Tambah Bahan Baku/i)).toBeInTheDocument();
    });

    it("blocks submit with no items (schema validation)", () => {
        renderDialog();
        fireEvent.click(screen.getByRole("button", { name: /Simpan Resep/i }));
        expect(upsertMutate).not.toHaveBeenCalled();
    });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `bun run test src/test/forecast/recipe/components/recipe-dialog.test.tsx` (from `apps/web`)
Expected: FAIL — module not found

- [ ] **Step 3: Write the dialog**

```tsx
// apps/web/src/features/forecast/recipe/components/recipe-dialog.tsx
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { FlaskConical } from "lucide-react";
import {
    Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { handleApiFormError } from "@/lib/utils/error";
import { RequestFGRecipeSchema, type RequestFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";
import { useRecipe, useFormRecipe } from "../use.recipe";
import { RecipeItemRow } from "./recipe-item-row";

interface Props {
    fgSlug: string;
    fgName: string;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export function RecipeDialog({ fgSlug, fgName, open, onOpenChange }: Props) {
    const { recipe } = useRecipe(undefined, open ? fgSlug : undefined);
    const { upsert } = useFormRecipe();

    const form = useForm<RequestFGRecipeDTO>({
        resolver: zodResolver(RequestFGRecipeSchema),
        values: recipe
            ? {
                description: recipe.description ?? undefined,
                items: recipe.items.map((i) => ({ rm_slug: i.rm_slug, quantity: i.quantity, use_size_calc: i.use_size_calc })),
              }
            : { description: undefined, items: [] },
    });
    const { fields, append, remove } = useFieldArray({ control: form.control, name: "items" });
    const selectedSlugs = form.watch("items").map((i) => i.rm_slug).filter(Boolean);

    const onSubmit = form.handleSubmit((body) => {
        upsert.mutate({ fgSlug, body }, {
            onSuccess: () => onOpenChange(false),
            onError: (err) => handleApiFormError(err, form.setError),
        });
    });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-2xl">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5">
                        <FlaskConical className="size-5 text-primary" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">Resep — {fgName}</DialogTitle>
                        <p className="text-[11px] text-muted-foreground">Kelola bahan baku (BOM) untuk produk ini</p>
                    </div>
                </DialogHeader>
                <Form methods={form}>
                    <form onSubmit={onSubmit} className="flex flex-col gap-4">
                        <div className="flex flex-col gap-2">
                            {fields.map((field, idx) => (
                                <RecipeItemRow
                                    key={field.id}
                                    control={form.control}
                                    index={idx}
                                    onRemove={() => remove(idx)}
                                    excludeSlugs={selectedSlugs.filter((_, i) => i !== idx)}
                                />
                            ))}
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => append({ rm_slug: "", quantity: 0, use_size_calc: false })}
                            >
                                + Tambah Bahan Baku
                            </Button>
                        </div>
                        {form.formState.errors.items?.root?.message && (
                            <p className="text-xs text-destructive">{form.formState.errors.items.root.message}</p>
                        )}
                        <Button
                            type="submit"
                            disabled={upsert.isPending}
                            className="bg-success text-success-foreground hover:bg-success/90"
                        >
                            Simpan Resep
                        </Button>
                    </form>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
```

(New-item `use_size_calc` defaults to `false` — flat, no cross-feature read. `ForecastSetting.use_size_calc_default` (Task 3) stays a **fully dormant DB column** in fase 1: nothing in this plan reads or writes it, on either BE or FE. It isn't exposed through the settings module's own `Response`/`Request` schema, so there's nothing for this dialog to fetch — wiring a prefill would require extending `packages/shared/src/forecast/settings/settings.schema.ts` and its service/FE counterpart, which is out of this feature's scope. This corrects an internal inconsistency in the design spec's Decision 4, which described the field as both "for the create-item UI to prefill from" and "no consumer logic reads it yet" — the latter is what fase 1 actually implements.)

- [ ] **Step 4: Write the delete confirm dialog**

```tsx
// apps/web/src/features/forecast/recipe/components/delete-recipe-dialog.tsx
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
    AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useActionRecipe } from "../use.recipe";

interface Props {
    fgSlug: string;
    fgName: string;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export function DeleteRecipeDialog({ fgSlug, fgName, open, onOpenChange }: Props) {
    const { destroy } = useActionRecipe();

    return (
        <AlertDialog open={open} onOpenChange={onOpenChange}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Hapus Resep — {fgName}</AlertDialogTitle>
                    <AlertDialogDescription>
                        Semua bahan baku dalam resep ini akan dihapus. Tindakan ini tidak bisa dibatalkan.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel>Batal</AlertDialogCancel>
                    <AlertDialogAction
                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        onClick={() => destroy.mutate(fgSlug, { onSuccess: () => onOpenChange(false) })}
                    >
                        Hapus
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
```

- [ ] **Step 5: Run to verify the dialog test passes**

Run: `bun run test src/test/forecast/recipe/components/recipe-dialog.test.tsx` (from `apps/web`)
Expected: PASS (2 tests)

- [ ] **Step 6: Wire delete action into the list (Task 17's `index.tsx`)**

Add a trailing "actions" column usage or row-level control in `apps/web/src/features/forecast/recipe/components/index.tsx` that opens `DeleteRecipeDialog` for the selected row, disabled when `item_count === 0`. Add local `deleteTarget` state mirroring the existing `selected` state pattern from Task 17.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/forecast/recipe/components/recipe-dialog.tsx apps/web/src/features/forecast/recipe/components/delete-recipe-dialog.tsx apps/web/src/features/forecast/recipe/components/index.tsx apps/web/src/test/forecast/recipe/components/recipe-dialog.test.tsx
git commit -m "feat(web): recipe create/edit dialog + delete confirm dialog"
```

---

## Task 20: Sidebar Navigation Entry

**REQUIRED SKILL:** `frontend-ui-design`

**Files:**
- Modify: `apps/web/src/components/layout/sidebar.config.ts`

- [ ] **Step 1: Add the nav item**

In the `Forecast` group's `items` array (currently `Forecast FG` / `Forecast RM` / `Pengaturan`), add:

```ts
          {
            title: "Resep (BOM)",
            url: "/forecast/recipe",
            icon: FlaskConical,
            perm: PERMISSIONS.forecastRecipe.read,
          },
```

(`FlaskConical` is already imported at the top of this file — no new import needed.)

Also add `PERMISSIONS.forecastRecipe.read` to the parent `Forecast` group's `perm` array (currently `[PERMISSIONS.forecast.read, PERMISSIONS.forecast.settingsManage, PERMISSIONS.forecastRm.read]`) so the group itself stays visible to users who only have recipe access:

```ts
        perm: [
          PERMISSIONS.forecast.read,
          PERMISSIONS.forecast.settingsManage,
          PERMISSIONS.forecastRm.read,
          PERMISSIONS.forecastRecipe.read,
        ],
```

- [ ] **Step 2: Add `"recipe"` to the active-path exclusion set**

Find the `Set` (near the `rm`/`settings` entries) that prevents `Forecast FG`'s own nav item from staying active on its sibling child routes, and add `"recipe"` alongside the existing `"rm"` entry:

```ts
  // "Forecast FG" (/forecast) inside the Forecast group must not stay
  // active on its /recipe child — that child has its own "Resep (BOM)" nav item.
  "recipe",
```

- [ ] **Step 3: Verify sidebar tests**

Run: `bun run test src/test/layout/sidebar.permissions.test.ts src/test/layout/sidebar.active-path.test.ts` (from `apps/web`)
Expected: PASS (existing tests unaffected; if these files assert an exact item count per group, update the count — check the assertions before running, per that file's own content).

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/components/layout/sidebar.config.ts
git commit -m "feat(web): add Resep (BOM) sidebar nav entry under Forecast"
```

---

## Task 21: Frontend Security Review

**REQUIRED SKILL:** `frontend-security-review`

- [ ] **Step 1: Run the security review skill against the new feature**

Scope: `apps/web/src/features/forecast/recipe/**`, `apps/web/src/app/(application)/forecast/recipe.tsx`. This module doesn't persist tokens, doesn't redirect from user input, and only renders data already covered by `ResponseFGRecipeSchema` (no raw HTML injection surface) — confirm no `dangerouslySetInnerHTML`, no new `VITE_*` env var, and that the sidebar gate (Task 20) plus route-level perm check match the BE's `forecast:recipe:read`/`write` gate (Task 8).

- [ ] **Step 2: Fix any findings, re-run affected tests, commit**

```bash
git add -A
git commit -m "fix(web): address frontend-security-review findings for recipe feature"
```
(Skip this commit if the review finds nothing.)

---

# Final

## Task 22: Whole-Branch Review

**REQUIRED SKILL:** `requesting-code-review` (or `backend-code-review` + `frontend-code-review` run separately)

- [ ] **Step 1: Run full test suites**

```bash
cd apps/api && bun test
cd apps/web && bun run test
```
Expected: all green, including every test file added in Tasks 1–21.

- [ ] **Step 2: Run typecheck on both apps**

```bash
cd apps/api && rtk tsc --noEmit
cd apps/web && bun run typecheck
```
Expected: no errors.

- [ ] **Step 3: Invoke `requesting-code-review`**

Review the full diff on `feature/forecast-recipes` against `main`. Confirm every SOP Compliance row from the spec (`docs/superpowers/specs/2026-08-07-forecast-recipes-design.md`) is actually satisfied by the merged code, not just planned.

- [ ] **Step 4: Address findings, then proceed to `finishing-a-development-branch`**

Not part of this plan's scope — hand off per that skill once review passes.
