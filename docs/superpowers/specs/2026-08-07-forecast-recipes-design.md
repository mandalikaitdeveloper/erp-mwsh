# Forecast Recipes Design

## Status

Fase 1 (this spec): CRUD BOM/Recipe (FG↔RM link) only. Draft, awaiting user
review before `writing-plans`.

## Background

Two prior forecast specs in this repo explicitly deferred RM demand
derivation from FG demand because no BOM/recipe model existed:

- `2026-07-24-fg-forecasting-design.md`: _"RM is explicitly out of scope (no
  BOM/recipe linking FG→RM exists in this repo, so RM demand cannot be
  derived; RM's `is_can_forecast` flag stays an orphaned flag for a future,
  separate effort)."_
- `2026-08-05-forecast-rm-design.md`: _"This design does not derive RM
  demand from FG demand via BOM (still no BOM/recipe model exists). Instead
  it forecasts RM demand directly from RM's own consumption history."_

This module closes that gap: it introduces the FG→RM recipe/BOM link. It is
modeled after a prior implementation (`erp-v0.1.1`'s `recipe` module and its
`recomendation-v2` consumer), adapted to this repo's conventions (slug-based
identity, `is_others` exclusion, no legacy `Product`/`RawMaterial` integer
ids).

## Goal

Let a user define, per Finish Good, which Raw Materials it consumes and in
what quantity (a Bill of Materials). This is a prerequisite for a _future,
separate_ effort that derives RM forecast demand from FG forecast output —
that derivation is explicitly out of scope here (see Out of Scope).

## Product Decisions

1. **Scope: CRUD only.** No RM-forecast-engine wiring in this fase. The
   `forecast/rm` engine keeps forecasting RM demand from RM's own issuance
   history, unchanged. A recipe row existing has zero runtime effect outside
   this module until a future fase reads it.
2. **No versioning.** One recipe per FG, edited in place (full-replace on
   every save). No `is_active`/version history like the legacy
   `erp-v0.1.1` implementation — a recipe row existing means it's the
   current recipe.
3. **`is_others=true` FG/RM excluded**, consistent with the recent
   forecast-module exclusion work (`fix: forecast is_others handling in
FG/RM services and hooks`). Neither can be a recipe parent nor a recipe
   item.
4. **`use_size_calc` per recipe item**, `Boolean` default `false`. Mirrors
   the legacy concept (quantity is per-size-unit rather than flat) but
   scoped per line item, not a single per-recipe flag. A companion field
   `ForecastSetting.use_size_calc_default` is added now as a dormant global
   default for the create-item UI to prefill from — no consumer logic reads
   it yet; that lands with the future RM-derivation effort.
5. **No `is_active` toggle on the recipe header.** A recipe existing means
   it's in use; removing it means deleting it (or its items).
6. **Import/export CSV deferred to a future fase.** Fase 1 is manual
   form-driven CRUD only.
7. **Placement: nested under `forecast`**, not a standalone top-level
   module — reflects the "Forecast Recipes" naming and its dependency on
   `ForecastSetting` for the size-calc default.
8. **List is FG-centric, not recipe-centric.** The list shows every
   eligible FG (LEFT JOIN semantics) with an item count column — `0` means
   "no recipe yet." There is no separate "create recipe" flow that starts
   from an FG picker; every row is clickable into a create-or-edit dialog.

## Data Model

New models in `apps/api/prisma/schema.prisma`:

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

Plus a reverse relation on the existing `FinishGood` model (needed for the
LEFT JOIN list query):

```prisma
model FinishGood {
  // ...existing fields
  recipe FGRecipe?   // 1:1 optional — new
  // ...existing relations
}
```

Plus one dormant field on the existing `ForecastSetting` model:

```prisma
use_size_calc_default Boolean @default(false)
```

**Design notes:**

- `FGRecipe.fg_id` is the PK (1:1 FG↔Recipe, no separate surrogate id) —
  mirrors `FinishGoodForecastParam`'s pattern in this schema.
- Naming follows this repo's `FG*` abbreviation convention for FG-child
  models (`FGStock`, `FGSafetyStock`, `FGIssuance`), not full
  `FinishGood*`.
- `onDelete: Restrict` on the `rm` FK — an RM cannot be deleted while still
  referenced by any recipe (no silent cascade corruption of BOM data). `fg`
  FK cascades — a recipe has no meaning once its FG is gone.
- `@@unique([fg_id, rm_id])` prevents the same RM appearing twice in one
  recipe; its leftmost prefix (`fg_id`) also serves "get all items of a
  recipe" lookups without a redundant separate index.
- `@@index([rm_id])` on `FGRecipeItem` serves reverse lookups (e.g., "used
  in N recipes" if ever surfaced on the RM page, or a future RM
  delete-guard check).
- `@@index([updated_at])` on `FGRecipe` serves "recently updated" list
  ordering.
- No soft-delete (`deleted_at`) on either model — a recipe/item either
  exists or is hard-deleted, consistent with "no versioning" (Decision 2)
  and "no is_active" (Decision 5).
- Search on the list reuses the existing `finish_goods_name_trgm` /
  `finish_goods_code_trgm` GIN indexes (the list's base table is
  `FinishGood`, not `FGRecipe` — see Module Layout).

**Index-design checklist (`backend-database`):**

| Query pattern                            | Index                                                        |
| ---------------------------------------- | ------------------------------------------------------------ |
| `FGRecipe` detail/upsert by `fg_id`      | PK `@id`                                                     |
| `FGRecipeItem` get items by `fg_id`      | leftmost prefix of `@@unique([fg_id, rm_id])`                |
| `FGRecipeItem` reverse-lookup by `rm_id` | `@@index([rm_id])`                                           |
| List order by last-updated               | `@@index([updated_at])`                                      |
| Search by FG name/code                   | existing `finish_goods_name_trgm` / `finish_goods_code_trgm` |
| RM picker search                         | reuses existing `inventory/rm` list endpoint as-is           |

**Open verification item for implementation:** `orderBy: { recipe: { updated_at } }`
on a nullable to-one relation from the `FinishGood` base table — confirm via
`EXPLAIN ANALYZE` that Prisma generates a proper LEFT JOIN, not a per-row
subquery, once the list endpoint exists.

## Module Layout & API Endpoints

```
apps/api/src/modules/application/forecast/recipe/
├── recipe.schema.ts       # re-exports @erp/shared/forecast/recipe/recipe.schema
├── recipe.service.ts
├── recipe.controller.ts
└── recipe.route.ts
```

Mounted as `forecastRoute.route("/recipe", recipeRoute)` in
`forecast/forecast.route.ts` (same pattern as `/rm`, `/settings`, `/run`) →
final path `/forecast/recipe/*`.

| Method | Path                        | Perm                    | Status          | Notes                                                                                                        |
| ------ | --------------------------- | ----------------------- | --------------- | ------------------------------------------------------------------------------------------------------------ |
| GET    | `/forecast/recipe`          | `forecast:recipe:read`  | 200             | Paginated, FG-centric (LEFT JOIN)                                                                            |
| GET    | `/forecast/recipe/:fg_slug` | `forecast:recipe:read`  | 200 / 404       | 404 only if FG itself doesn't exist / is `is_others`; FG with no recipe yet returns `item_count: 0`, not 404 |
| PUT    | `/forecast/recipe/:fg_slug` | `forecast:recipe:write` | 200 / 400 / 404 | Idempotent create-or-full-replace; always 200 (no create-only state)                                         |
| DELETE | `/forecast/recipe/:fg_slug` | `forecast:recipe:write` | 200 / 404       | 404 if no recipe row exists for that FG                                                                      |

### Shared Schema (`packages/shared/src/forecast/recipe/recipe.schema.ts`)

```ts
import { z } from "zod";

const RecipeItemInputSchema = z.object({
  rm_slug: z.string().trim().min(1, "RM tidak valid").max(255),
  quantity: z
    .number({ message: "Kuantitas wajib berupa angka" })
    .positive("Kuantitas harus lebih dari 0"),
  use_size_calc: z.boolean().optional().default(false),
});

export const RequestFGRecipeSchema = z.object({
  description: z.string().trim().max(500).nullable().optional(),
  items: z
    .array(RecipeItemInputSchema, { message: "Item resep tidak boleh kosong" })
    .min(1, "Resep minimal punya 1 bahan baku")
    .refine(
      (items) => new Set(items.map((i) => i.rm_slug)).size === items.length,
      {
        message: "Bahan baku tidak boleh duplikat dalam satu resep",
      },
    ),
});
export type RequestFGRecipeDTO = z.input<typeof RequestFGRecipeSchema>;

export const ResponseFGRecipeSchema = z.object({
  fg_slug: z.string(),
  fg_code: z.string(),
  fg_name: z.string(),
  fg_unit: z.string().nullable(),
  description: z.string().nullable(),
  items: z.array(
    z.object({
      rm_slug: z.string(),
      rm_name: z.string(),
      rm_barcode: z.string().nullable(),
      rm_unit: z.string().nullable(),
      quantity: z.number(),
      use_size_calc: z.boolean(),
    }),
  ),
  item_count: z.number().int(),
  updated_by: z.string().nullable(),
  updated_at: z.date(),
});
export type ResponseFGRecipeDTO = z.infer<typeof ResponseFGRecipeSchema>;

export const QueryFGRecipeSchema = z.object({
  search: z.string().optional(),
  page: z.number().int().min(1).default(1).optional(),
  take: z.number().int().min(1).max(500).default(25).optional(),
  sortBy: z
    .enum(["fg_name", "fg_code", "updated_at"])
    .default("updated_at")
    .optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryFGRecipeDTO = z.input<typeof QueryFGRecipeSchema>;

export const ParamFGRecipeSchema = z.object({
  fg_slug: z.string().trim().min(1).max(150),
});
export type ParamFGRecipeDTO = z.input<typeof ParamFGRecipeSchema>;
```

**Identity convention:** FG and RM are referenced by **slug**, never raw
uuid `id`, in every Request/Response field — matches `ResponseFGSchema`,
`ResponseRMSchema`, and `forecast/settings/group.schema.ts`'s
`fg_slug`/`mirror_source_fg_slug` fields, none of which expose a raw `id`.
Same for the item array: keyed by `rm_slug`, not `FGRecipeItem.id` — mirrors
`ResponseForecastGroupMemberSchema`'s `fg_slug`-keyed member array.

**`sortBy` excludes `item_count`** by design: Prisma's relation-count
`orderBy` (`{ relation: { _count: sortOrder } }`) only works one hop deep;
`FinishGood → recipe → items._count` is two hops and unsupported without
raw SQL. Deferred — not needed for fase 1 (list still displays and can
filter/search by FG, just can't sort by item count).

### Service (`recipe.service.ts`)

```ts
import prisma from "../../../../config/prisma.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { NotFoundError, BadRequestError } from "../../../../lib/errors.js";
import { isPrismaNotFoundError } from "../../../../lib/prisma-errors.js";
import type { Prisma } from "@prisma/client";
import type { PaginatedResponse } from "../../../../types/index.js";
import type {
  RequestFGRecipeDTO,
  ResponseFGRecipeDTO,
  QueryFGRecipeDTO,
} from "./recipe.schema.js";

const FG_RECIPE_INCLUDE = {
  unit: true,
  recipe: {
    include: {
      items: { include: { rm: { include: { unit: true } } } },
    },
  },
} satisfies Prisma.FinishGoodInclude;

type FGWithRecipe = Prisma.FinishGoodGetPayload<{
  include: typeof FG_RECIPE_INCLUDE;
}>;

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
  const { skip, take } = GetPagination(
    Number(query.page ?? 1),
    Number(query.take ?? 25),
  );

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
    sortBy === "fg_name"
      ? { name: sortOrder }
      : sortBy === "fg_code"
        ? { code: sortOrder }
        : { recipe: { updated_at: sortOrder } };

  const [rows, total] = await Promise.all([
    prisma.finishGood.findMany({
      where,
      skip,
      take,
      orderBy,
      include: FG_RECIPE_INCLUDE,
    }),
    prisma.finishGood.count({ where }),
  ]);

  return {
    items: rows.map(mapResponse),
    total,
    page: Number(query.page ?? 1),
    take,
    query,
  };
};

export const detail = async (fgSlug: string): Promise<ResponseFGRecipeDTO> => {
  const fg = await prisma.finishGood.findFirst({
    where: { slug: fgSlug, is_others: false, deleted_at: null },
    include: FG_RECIPE_INCLUDE,
  });
  if (!fg) throw new NotFoundError("FG tidak ditemukan");
  return mapResponse(fg);
};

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
    throw new BadRequestError(
      "Satu atau lebih bahan baku tidak ditemukan atau tidak valid",
    );
  }
  const rmIdBySlug = new Map(rms.map((r) => [r.slug, r.id]));

  await prisma.$transaction(async (tx) => {
    await tx.fGRecipe.upsert({
      where: { fg_id: fg.id },
      create: {
        fg_id: fg.id,
        description: data.description ?? null,
        updated_by: actorEmail,
      },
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

  return detail(fgSlug);
};

export const destroy = async (fgSlug: string): Promise<{ message: string }> => {
  const fg = await prisma.finishGood.findFirst({
    where: { slug: fgSlug },
    select: { id: true },
  });
  if (!fg) throw new NotFoundError("FG tidak ditemukan");
  try {
    await prisma.fGRecipe.delete({ where: { fg_id: fg.id } }); // cascade → FGRecipeItem
  } catch (err) {
    if (isPrismaNotFoundError(err))
      throw new NotFoundError("Resep belum ada utk FG ini");
    throw err;
  }
  return { message: "Resep berhasil dihapus" };
};
```

**RM slug resolution happens as a batch `findMany` before the transaction**
(no N+1, no loop-await). A rare TOCTOU window exists (an RM deleted between
this check and the transaction commit would surface as an unmapped `P2003`
FK error) — accepted risk for fase 1; not guarded further since no
`isPrismaFkError` helper exists in this codebase yet and the window is
narrow.

### Controller + Routes

```ts
// recipe.controller.ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as recipeService from "./recipe.service.js";
import type {
  RequestFGRecipeDTO,
  QueryFGRecipeDTO,
  ParamFGRecipeDTO,
} from "./recipe.schema.js";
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
  const body = getValidated<RequestFGRecipeDTO>(c, "json");
  const actorEmail = (c.get("user") as RequestUser).email;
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

```ts
// recipe.route.ts
import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import {
  QueryFGRecipeSchema,
  RequestFGRecipeSchema,
  ParamFGRecipeSchema,
} from "./recipe.schema.js";
import {
  listHandler,
  detailHandler,
  upsertHandler,
  deleteHandler,
} from "./recipe.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const recipeRoute = new Hono<{ Variables: { user: RequestUser } }>();

recipeRoute.get(
  "/",
  requirePerm("forecast:recipe:read"),
  validate("query", QueryFGRecipeSchema),
  listHandler,
);
recipeRoute.get(
  "/:fg_slug",
  requirePerm("forecast:recipe:read"),
  validate("param", ParamFGRecipeSchema),
  detailHandler,
);
recipeRoute.put(
  "/:fg_slug",
  requirePerm("forecast:recipe:write"),
  validate("param", ParamFGRecipeSchema),
  validate("json", RequestFGRecipeSchema),
  upsertHandler,
);
recipeRoute.delete(
  "/:fg_slug",
  requirePerm("forecast:recipe:write"),
  validate("param", ParamFGRecipeSchema),
  deleteHandler,
);

export default recipeRoute;
```

**PUT, not POST**, for create-or-replace: the resource is identified by
`fg_slug` (not server-generated), full-replace semantics on every submit,
idempotent. Always `200` — no `201`, since there's no create-only state (one
verb serves both per Decision 2/5).

## RBAC

New permission group in `packages/shared/src/rbac/permissions.ts`, mirrors
`forecastRm`'s shape:

```ts
forecastRecipe: {
  read:  { key: "forecast:recipe:read",  description: "Lihat resep (BOM) FG→RM" },
  write: { key: "forecast:recipe:write", description: "Kelola resep (BOM) FG→RM" },
},
```

Requires `rbac-permissions` skill at execution time: seed permission, wire
into default roles, 401/403 route tests.

## Frontend Structure & Navigation

Mirrors backend 1:1, nested under `forecast`:

```
apps/web/src/
├── app/(application)/forecast/
│   └── recipe.tsx                          # flat route — mirrors sibling rm.tsx, settings.tsx
├── features/forecast/recipe/
│   ├── recipe.service.ts
│   ├── recipe.queries.ts
│   ├── use.recipe.ts
│   └── components/
│       ├── index.tsx                       # List: filter row + DataTable
│       ├── table/columns.tsx
│       ├── recipe-dialog.tsx               # Create-or-edit form, opens on row click
│       ├── recipe-item-row.tsx             # 1 item row: RmPicker + qty + use_size_calc + remove
│       └── delete-recipe-dialog.tsx
```

**Route pattern:** flat file + dialog-driven edit (not a separate
`$slug`/edit route) — matches the existing sibling pattern
(`forecast/rm.tsx`, `forecast/settings.tsx` are both flat files that use
dialogs for sub-interactions, e.g. `bootstrap-preview-dialog.tsx`,
`group-workspace.tsx`), rather than the `$id/index.tsx` detail-page pattern
used by FG/RM master data. Confirmed with user.

No FE-only schema file (`recipe.schema.ts`) — no fields needed beyond the
shared contract. All consumers import directly from
`@erp/shared/forecast/recipe/recipe.schema`.

### Service (`recipe.service.ts`)

```ts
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
  apiFetch<PaginatedResponse<ResponseFGRecipeDTO, QueryFGRecipeDTO>>(BASE, {
    searchParams: params,
  });

export const detail = (fgSlug: string): Promise<ResponseFGRecipeDTO> =>
  apiFetch<ResponseFGRecipeDTO>(`${BASE}/${fgSlug}`);

export const upsert = (
  fgSlug: string,
  body: RequestFGRecipeDTO,
): Promise<ResponseFGRecipeDTO> =>
  apiFetch<ResponseFGRecipeDTO>(`${BASE}/${fgSlug}`, {
    method: "PUT",
    json: body,
  });

export const destroy = (fgSlug: string): Promise<{ message: string }> =>
  apiFetch<{ message: string }>(`${BASE}/${fgSlug}`, { method: "DELETE" });
```

### queryOptions + Hooks (`recipe.queries.ts` / `use.recipe.ts`)

```ts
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

`use.recipe.ts` follows the mandatory 5-way split:

- **`useRecipe(params?, fgSlug?)`** — combined list+detail READ hook, gated
  via `skipToken` in `queryFn` (never `enabled`). This is a deliberate
  regression guard: `use.rm.ts` and 5 other modules (`fg`, `suppliers`,
  `suppliers/fragrance`, `outlet`, `warehouse`) shipped this exact
  list+detail combined-hook shape using `enabled`, which does not protect a
  manual `.refetch()` — producing a stray `GET /.../ ` (trailing slash, 404)
  every time a user hits "Refresh" on the list. `master/unit/use.unit.ts`
  already fixed this with `skipToken`; this module copies that fix instead
  of the buggy pattern.
- **`useFormRecipe()`** — single `upsert` mutation (not create/update split
  — one PUT endpoint serves both). `useMutation<ResponseFGRecipeDTO,
ApiClientError, { fgSlug: string; body: RequestFGRecipeDTO }>`.
- **`useActionRecipe()`** — `destroy` mutation. `useMutation<{message:
string}, ApiClientError, string>`. Delete lives in the ACTION hook, not
  WRITE — mirrors `useActionInventoryRM`'s `softDelete`/`hardDelete`
  placement.
- **`useRecipeTableState()`** — URL-synced search/sort/page via TanStack
  Router `useSearch`/`navigate`, debounced search input.
- **`useRecipeQuery(params)`** — flattens `{ data, meta }` for the list
  component.

Both mutation hooks invalidate `["forecast.recipes"]` on success.

### RM Picker — reuse, not duplicate

`features/inventory/issuance/rm/components/form/rm-picker.tsx` already
implements exactly the debounced-search RM combobox this module needs.
**Relocate** it to `features/inventory/rm/components/rm-picker.tsx` (its
more natural home — "pick an RM" is generic, not issuance-specific), add an
`excludeOthers` prop (default `true`, drives `is_others: false` in the
query), and update the issuance import site. Both `recipe/` and `issuance/`
then import the same component. This is a scoped, in-service improvement
(avoids a second near-identical copy — Code Hygiene SOP #2), not an
unrelated refactor.

### Components

- **`table/columns.tsx`** — `fg_code`, `fg_name`, `fg_unit`, `item_count`
  (badge: "Belum Ada Resep" when 0, "N Bahan" otherwise, semantic tokens
  only), `updated_at`, trailing actions column (edit icon → dialog, delete
  icon → confirm dialog, disabled when `item_count === 0`).
- **`index.tsx`** — filter row (search only, no bulk actions — rows are FG
  entities, not independently multi-selectable recipe records) +
  `<DataTable>`, row click opens `RecipeDialog`.
- **`recipe-dialog.tsx`** — `react-hook-form` + `zodResolver(RequestFGRecipeSchema)`
  - `useFieldArray` for `items`. Fetches detail on open via
    `useRecipe(undefined, fgSlug)`. New-item default `use_size_calc` prefilled
    from `ForecastSetting.use_size_calc_default` (cross-feature **queries**
    import from `@/features/forecast/settings/settings.queries` — allowed per
    FS1, queries/hooks reuse is DRY-mandated; only cross-feature **service**
    import is banned).
- **`recipe-item-row.tsx`** — relocated `RmPicker` + quantity `<Input
type="number">` + `use_size_calc` `<Switch>` + remove button. `control`
  prop typed explicitly `Control<RequestFGRecipeDTO>` (feature-owned form,
  not a generic shadcn primitive — the `Control<any>` exception doesn't
  apply here). UI also filters out RM slugs already chosen in other rows
  (`excludeSlugs`) as a UX defense on top of the schema-level `.refine`
  duplicate check.
- **`delete-recipe-dialog.tsx`** — standard confirm dialog.

All screen color usage via semantic tokens (`bg-info/10`, `text-success`,
etc.) — no hex, no named Tailwind palettes.

## Testing Scope

### Backend (`apps/api/src/test/forecast/recipe/`)

`recipe.service.test.ts` (unit, real test DB, fixture prefix `RCP-`):

- `upsert` creates a new recipe when the FG has none
- `upsert` replaces existing items (edit-in-place — old items gone, new
  items exactly match payload)
- `upsert` throws `NotFoundError` when FG missing or `is_others=true`
- `upsert` throws `BadRequestError` when an `rm_slug` is missing or
  `is_others=true`
- `list` excludes `is_others`/deleted FG; FG without a recipe still appears
  with `item_count: 0`
- `detail` on FG with no recipe returns `items: []`, `item_count: 0` (not
  404 — LEFT JOIN semantics, not resource-not-found)
- `detail` 404 on missing/`is_others` FG
- `destroy` cascades items; 404 via P2025 when no recipe exists
- **Race (documented deviation from the generic "1 success + 1 error 400"
  table):** two parallel `upsert` calls on the _same_ `fg_slug` — both
  succeed (200), last-write-wins via transaction serialization, no
  deadlock. This endpoint is an idempotent PUT keyed by PK, not a
  create-by-unique-field endpoint, so the standard duplicate-race pattern
  doesn't apply; documented explicitly so it isn't read as a missed
  requirement.

`recipe.routes.test.ts` (integration, `app.request()`): 401/403 for
missing `forecast:recipe:read`/`write`, 200 list/detail/upsert/delete happy
paths, 400 on empty `items`/duplicate `rm_slug`, 404 on missing slug/recipe,
`logActivity` UPDATE/DELETE recorded on mutations.

### Frontend (`apps/web/src/test/forecast/recipe/`)

- `recipe.service.test.ts` — mock `@/lib/api`, assert method/path/body per
  function (mirrors `rm.service.test.ts`)
- `recipe.queries.test.ts` — queryKey determinism, queryFn delegation
- `use.recipe.test.ts` — `skipToken` gating both directions; **explicit
  regression test** that a manual `.refetch()` with only `params` set never
  triggers the detail `queryFn` (the documented cross-module bug)
- `useFormRecipe.test.ts` / `useActionRecipe.test.ts` — success →
  notification + `invalidateQueries(["forecast.recipes"])`
- `components/table/columns.test.tsx` — badge text per `item_count`
- `components/recipe-dialog.test.tsx` — empty-recipe render, empty-items
  validation error, successful submit closes dialog, 400 maps to field
  error via `handleApiFormError`
- `components/recipe-item-row.test.tsx` — `excludeSlugs` filtering

## SOP Compliance

### Backend (`docs/conventions/sop-design-rules.md`)

| Rule (ID)                                                        | Applies? | How the design satisfies it                                                                                                                                                                                        |
| ---------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1)        | yes      | Base schema in `packages/shared/src/forecast/recipe/recipe.schema.ts`; `apps/api/.../forecast/recipe/recipe.schema.ts` only `export * from "@erp/shared/forecast/recipe/recipe.schema"`                            |
| Schema 4-pair + Iron Law (R005)                                  | yes      | `Request`/`Response`/`Query`/`Param` `FGRecipeSchema` + DTOs; no `RequestCreate*`/`RequestUpdate*` — one schema serves create & full-replace edit                                                                  |
| Mutation handler logActivity (R002)                              | yes      | `upsertHandler` → `UPDATE`, `deleteHandler` → `DELETE`; GET handlers don't log                                                                                                                                     |
| ≥2 mutations → $transaction (R003)                               | yes      | `upsert()`: `fGRecipe.upsert` + `fGRecipeItem.deleteMany` + `fGRecipeItem.createMany` in one `$transaction`                                                                                                        |
| Single mutation try/catch (R007)                                 | yes      | `destroy()`: single `fGRecipe.delete` → catch maps P2025 via `isPrismaNotFoundError`                                                                                                                               |
| ApiResponse not c.json (R004)                                    | yes      | All handlers `sendSuccess(c, data, code)`                                                                                                                                                                          |
| Route default export (R006)                                      | yes      | `export default recipeRoute`                                                                                                                                                                                       |
| DB-isolation — only service touches prisma (D1)                  | yes      | Only `recipe.service.ts` imports `config/prisma.js`                                                                                                                                                                |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes      | `recipe.route.ts → recipe.controller.ts → recipe.service.ts → recipe.schema.ts`; standard file suffixes; no cross-feature service import (RM/FG lookup via `prisma` directly, not `fg.service.ts`/`rm.service.ts`) |
| Index design (backend-database)                                  | yes      | See Data Model's index-design checklist                                                                                                                                                                            |
| Raw SQL safety (backend-service §B)                              | N/A      | No raw SQL — all queries via Prisma ORM                                                                                                                                                                            |
| HTTP status codes (backend-controller-routes)                    | yes      | 200 GET/PUT/DELETE (idempotent, no 201 — no create-only state), 404 not-found, 400 validation/business-rule                                                                                                        |
| Type safety — no any, Record<string, any>, bare Function (R001)  | yes      | No `any`/forced cast; nested relation access via typed `include` (`Prisma.FinishGoodGetPayload<...>`)                                                                                                              |
| Testing — unit + integration (backend-testing)                   | yes      | See Testing Scope — Backend                                                                                                                                                                                        |
| Import pipeline (backend-import-pipeline)                        | N/A      | Bulk CSV import deferred to a future fase (Decision 6)                                                                                                                                                             |
| Export CSV (backend-export-csv)                                  | N/A      | Export deferred to a future fase (Decision 6)                                                                                                                                                                      |

### Frontend (`docs/conventions/frontend-sop-design-rules.md`)

| Rule (ID)                                                               | Applies?     | How the design satisfies it                                                                                                                     |
| ----------------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | yes          | No `any`; `recipe-item-row.tsx`'s `control` typed explicitly `Control<RequestFGRecipeDTO>` (feature-owned form, not a shadcn primitive)         |
| Return type `unknown` — use specific DTO (F006)                         | yes          | Every service function returns an explicit `@erp/shared` DTO                                                                                    |
| Mutation-hook naming (F002)                                             | yes          | `useFormRecipe` (upsert), `useActionRecipe` (destroy)                                                                                           |
| Component ≤400 lines (F003, advisory)                                   | yes (target) | Dialog split into `recipe-dialog.tsx` + `recipe-item-row.tsx`; `component-refactoring` if it grows                                              |
| useMutation explicit generic (F004)                                     | yes          | `upsert`: `useMutation<ResponseFGRecipeDTO, ApiClientError, {fgSlug,body}>`; `destroy`: `useMutation<{message:string}, ApiClientError, string>` |
| No schema mirror — import from @erp/shared (F005, BLOCKING)             | yes          | No local `recipe.schema.ts`; all DTOs imported directly                                                                                         |
| No cross-feature .service.ts import (FS1)                               | yes          | Cross-feature **queries** only (`settings.queries`, and `rm.queries` via the relocated `RmPicker`) — no cross-feature service import            |
| Layer direction (FL1-FL3)                                               | yes          | `recipe.schema (shared) → recipe.service.ts → recipe.queries.ts → use.recipe.ts → components/*`                                                 |
| Leaf-prefix naming (FN1)                                                | yes          | All files in `features/forecast/recipe/` prefixed `recipe.*` / `use.recipe.ts`                                                                  |

## Out of Scope

- RM-forecast-derivation from FG demand via this recipe/BOM data (the
  `recomendation-v2`-style consumer). A future, separate spec.
- Recipe versioning / history (Decision 2).
- `is_active` toggle on recipes (Decision 5).
- CSV import/export for bulk recipe management (Decision 6).
- `sortBy: item_count` on the list endpoint (two-hop Prisma relation-count
  `orderBy` limitation — see Module Layout).
- Any change to the existing `forecast/rm` engine's demand calculation.
