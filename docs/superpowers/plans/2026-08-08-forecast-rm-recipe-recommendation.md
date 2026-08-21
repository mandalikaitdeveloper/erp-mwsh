# Forecast RM — Recipe-Based Recommendation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add 4 recipe/BOM-derived read-only fields (`recipe_forecast_needed`, `recipe_recommendation_qty`, `recipe_safety_stock_avg`, `recipe_source_fg_count`) to the existing Forecast RM table, computed by exploding FG actual-sales history through `FGRecipe`, independent of the RM Forecast Engine's own calculation.

**Architecture:** Pure additive extension of the existing `apps/api/src/modules/application/forecast/rm/` module and `apps/web/src/features/forecast/rm/` feature — no new files, no new routes, no DB migration. One shared-schema commit (fork point) unlocks a backend task and a frontend track that can run in parallel.

**Tech Stack:** Hono + Prisma 7 + Bun (backend), TanStack Start + React 19 + TanStack Query/Table (frontend), Zod contracts in `packages/shared`, `bun test` / Vitest for tests.

**Design spec:** `docs/superpowers/specs/2026-08-08-forecast-rm-recipe-recommendation-design.md`

> 2026-08-10 execution delta: Forecast RM Workorder v6 was implemented contract-first with
> `RMWorkOrder`, shared nullable response fields, save/approve/reset routes, one batched list read,
> frontend service/action hook, table column, and a focused dialog. Approval is status-only and
> reset supports both DRAFT and APPROVED; Open PO remains out of scope. Verification commands are
> recorded in the implementation session rather than retrofitting the archived v1 task sequence.

---

## Global Constraints

- **Fork point:** Task 1 (shared schema) is the only sequential gate. Once it is committed, **Task 2 (backend) and Tasks 3–6 (frontend) run in parallel** — the frontend track only imports `@erp/shared`, never anything from `apps/api`. Do not gate frontend dispatch behind Task 2.
- **No DB migration in this plan.** All Prisma models already exist; verify no `schema.prisma` edit is needed as part of Task 2.
- **No PO/Work-Order/CSV-export work** — out of scope per the design spec §11.
- `recipe_recommendation_qty` and `recipe_forecast_needed` do **not** include safety stock or open-PO — only `max(0, forecast_needed − current_stock)`.
- `recipe_safety_stock_avg` is informational only — it must never be added into `recipe_forecast_needed` or `recipe_recommendation_qty`.

---

### Task 1: Shared contract — extend `ResponseForecastRmSchema` / `QueryForecastRmSchema`

**REQUIRED SKILL:** `backend-schema-dto` (`@/Users/mandalika/Documents/ERP-FLAMBOYAN/.claude/skills/backend-schema-dto`)

**Files:**

- Modify: `packages/shared/src/forecast/rm/rm-forecast.schema.ts`
- Test: `packages/shared/src/forecast/rm/rm-forecast.schema.test.ts`

This is the fork point — commit this task before dispatching Task 2 and Tasks 3–6.

- [ ] **Step 1: Write the failing tests**

Add to `packages/shared/src/forecast/rm/rm-forecast.schema.test.ts` (append inside the existing `describe("Forecast RM contracts", ...)` block, and update the `base` fixture used by the existing sales-history test):

```ts
// Replace the existing `base` object (lines 33-47) with:
const base = {
  rm_slug: "kain-katun",
  rm_code: null,
  rm_name: "Kain Katun",
  z_value: 1.65,
  lead_time: 14,
  current_stock: 100,
  need_produce: 0,
  total_forecast: 0,
  safety_stock: 0,
  total_demand: 0,
  add_ss_ratio: 0,
  monthly_data: [],
  safety_stock_summary: null,
  recipe_forecast_needed: 0,
  recipe_recommendation_qty: 0,
  recipe_safety_stock_avg: 0,
  recipe_source_fg_count: 0,
};
```

```ts
// New test, appended at the end of the describe("Forecast RM contracts", ...) block:
test("ResponseForecastRmSchema requires the recipe-recommendation fields", () => {
  const base = {
    rm_slug: "kain-katun",
    rm_code: null,
    rm_name: "Kain Katun",
    z_value: 1.65,
    lead_time: 14,
    current_stock: 100,
    need_produce: 0,
    total_forecast: 0,
    safety_stock: 0,
    total_demand: 0,
    add_ss_ratio: 0,
    sales_history: [
      { month: 11, year: 2025, actual_sales: 0 },
      { month: 12, year: 2025, actual_sales: 0 },
      { month: 1, year: 2026, actual_sales: 0 },
    ],
    monthly_data: [],
    safety_stock_summary: null,
  };
  expect(ResponseForecastRmSchema.safeParse(base).success).toBe(false);
  expect(
    ResponseForecastRmSchema.safeParse({
      ...base,
      recipe_forecast_needed: 120,
      recipe_recommendation_qty: 20,
      recipe_safety_stock_avg: 55.5,
      recipe_source_fg_count: 2,
    }).success,
  ).toBe(true);
});

test("QueryForecastRmSchema accepts recipe_sales_months and recipe_horizon_months in range 1-12", () => {
  expect(
    QueryForecastRmSchema.safeParse({
      recipe_sales_months: 3,
      recipe_horizon_months: 1,
    }).success,
  ).toBe(true);
  expect(
    QueryForecastRmSchema.safeParse({ recipe_sales_months: 0 }).success,
  ).toBe(false);
  expect(
    QueryForecastRmSchema.safeParse({ recipe_horizon_months: 13 }).success,
  ).toBe(false);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd packages/shared && bun test rm-forecast.schema.test.ts`
Expected: FAIL — `recipe_forecast_needed`/etc. not recognized by `ResponseForecastRmSchema`, and the pre-existing "requires exactly 3 sales_history entries" test now fails too because its `base` fixture is missing the new required fields.

- [ ] **Step 3: Extend the schema**

In `packages/shared/src/forecast/rm/rm-forecast.schema.ts`, modify `QueryForecastRmSchema` (currently ends at `year: z.number()...optional()` on line 34) to add two fields before the closing `});`:

```ts
export const QueryForecastRmSchema = z.object({
  search: z
    .string()
    .trim()
    .max(100)
    .transform((value) => value || undefined)
    .optional(),
  status: ForecastStatusEnumSchema.optional(),
  sortBy: z.enum(["code", "need_produce"]).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
  page: z.number().int().positive().optional(),
  take: z.number().int().positive().max(500).optional(),
  horizon: z.number().int().min(1).max(12).optional(),
  start_month: z.number().int().min(1).max(12).optional(),
  start_year: z.number().int().min(2000).max(2100).optional(),
  month: z.number().int().min(1).max(12).optional(),
  year: z.number().int().min(2000).max(2100).optional(),
  recipe_sales_months: z.number().int().min(1).max(12).optional(),
  recipe_horizon_months: z.number().int().min(1).max(12).optional(),
});
export type QueryForecastRmDTO = z.input<typeof QueryForecastRmSchema>;
```

Modify `ResponseForecastRmSchema` to add four fields before the closing `});`:

```ts
export const ResponseForecastRmSchema = z.object({
  rm_slug: z.string().trim().min(1).max(150),
  rm_code: z.string().nullable(),
  rm_name: z.string(),
  z_value: z.number(),
  lead_time: z.number().nullable(),
  current_stock: z.number(),
  need_produce: z.number(),
  total_forecast: z.number(),
  safety_stock: z.number(),
  total_demand: z.number(),
  add_ss_ratio: z.number(),
  sales_history: z.array(forecastRmSalesHistorySchema).length(3),
  monthly_data: z.array(forecastRmMonthlyDataSchema),
  safety_stock_summary: forecastRmSafetyStockSummarySchema.nullable(),
  recipe_forecast_needed: z.number(),
  recipe_recommendation_qty: z.number(),
  recipe_safety_stock_avg: z.number(),
  recipe_source_fg_count: z.number().int().nonnegative(),
});
export type ResponseForecastRmDTO = z.infer<typeof ResponseForecastRmSchema>;
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd packages/shared && bun test rm-forecast.schema.test.ts`
Expected: PASS — all tests in the file green.

- [ ] **Step 5: Typecheck the whole shared package**

Run: `cd packages/shared && bun run typecheck`
Expected: PASS (no other file in `packages/shared` constructs a `ResponseForecastRmDTO` object literal).

- [ ] **Step 6: Commit — this is the fork-point commit**

```bash
git add packages/shared/src/forecast/rm/rm-forecast.schema.ts packages/shared/src/forecast/rm/rm-forecast.schema.test.ts
git commit -m "feat(shared): add recipe-recommendation fields to Forecast RM contract"
```

---

### Task 2: Backend — recipe explosion + 4-month safety-stock-avg computation

**REQUIRED SKILL:** `backend-service` (`@/Users/mandalika/Documents/ERP-FLAMBOYAN/.claude/skills/backend-service`), `backend-type-safety` (`@/Users/mandalika/Documents/ERP-FLAMBOYAN/.claude/skills/backend-type-safety`), `backend-testing` (`@/Users/mandalika/Documents/ERP-FLAMBOYAN/.claude/skills/backend-testing`)

**Depends on:** Task 1 committed. Runs in parallel with Tasks 3–6 (frontend).

**Files:**

- Modify: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.db.shared.ts`
- Modify: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.types.shared.ts`
- Modify: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts`
- Modify: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts`
- Test: `apps/api/src/test/forecast/rm/rm-forecast.mapper.test.ts`
- Test: `apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts`

- [ ] **Step 1: Write the failing integration tests**

Append to `apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts`. First add a new prefix constant near the top (next to the existing `const RM_PREFIX = "FC-RM-ROUTE-";` on line 23):

```ts
const FG_PREFIX = "FC-RM-ROUTE-FG-";
const RECIPE_SIZE = 88801;
```

Add cleanup for the new fixtures inside `cleanupRouteFixtures` (insert right before the existing `await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: RM_PREFIX } } });` line — order matters because `FGRecipeItem.rm` is `onDelete: Restrict`, so the FG side — which cascades away its `FGRecipe`/`FGRecipeItem` rows — must be deleted first):

```ts
await prisma.finishGood.deleteMany({
  where: { code: { startsWith: FG_PREFIX } },
});
await prisma.finishGoodSize.deleteMany({ where: { size: RECIPE_SIZE } });
```

Add a seeding helper below the existing `seedRmWithHistory` function:

```ts
async function seedRecipeLinkedRm(
  suffix: string,
  opts: {
    useSizeCalc?: boolean;
    fgDeleted?: boolean;
    fgIsOthers?: boolean;
    fgStatus?: "ACTIVE" | "INACTIVE";
    quantity?: number;
    seedOwnRmIssuance?: boolean;
  } = {},
) {
  const rm = await prisma.rawMaterial.create({
    data: {
      barcode: `${RM_PREFIX}${suffix}`,
      slug: `recipe-test-rm-${suffix}`,
      name: `Recipe RM ${suffix}`,
      is_others: false,
      updated_by: ROUTE_ACTOR_EMAIL,
    },
  });
  const size = opts.useSizeCalc
    ? await prisma.finishGoodSize.upsert({
        where: { size: RECIPE_SIZE },
        create: { size: RECIPE_SIZE },
        update: {},
      })
    : null;
  const fg = await prisma.finishGood.create({
    data: {
      code: `${FG_PREFIX}${suffix}`,
      slug: `${FG_PREFIX}${suffix}`.toLowerCase(),
      name: `Recipe RT FG ${suffix}`,
      status: opts.fgStatus ?? "ACTIVE",
      deleted_at: opts.fgDeleted ? new Date() : null,
      is_others: opts.fgIsOthers ?? false,
      size_id: size?.id ?? null,
      updated_by: ROUTE_ACTOR_EMAIL,
    },
  });
  await prisma.fGRecipe.create({
    data: { fg_id: fg.id, updated_by: ROUTE_ACTOR_EMAIL },
  });
  await prisma.fGRecipeItem.create({
    data: {
      fg_id: fg.id,
      rm_id: rm.id,
      quantity: opts.quantity ?? 2,
      use_size_calc: opts.useSizeCalc ?? false,
    },
  });
  const channel = await prisma.issuanceChannel.create({
    data: {
      code: `${CH_PREFIX}${suffix}`,
      name: `RT ${suffix}`,
      created_by: ROUTE_ACTOR_EMAIL,
    },
  });
  for (let m = 1; m <= 12; m++) {
    await prisma.fGIssuance.create({
      data: {
        fg_id: fg.id,
        channel_id: channel.id,
        year: 2025,
        month: m,
        qty: 200 + m,
        created_by: ROUTE_ACTOR_EMAIL,
      },
    });
  }
  if (opts.seedOwnRmIssuance) {
    for (let m = 1; m <= 12; m++) {
      await prisma.rMIssuance.create({
        data: {
          rm_id: rm.id,
          channel_id: channel.id,
          year: 2025,
          month: m,
          qty: 100 + m,
          created_by: ROUTE_ACTOR_EMAIL,
        },
      });
    }
  }
  return { rm, fg };
}

function findRow(items: unknown[], rmSlug: string) {
  return (items as { rm_slug: string }[]).find((i) => i.rm_slug === rmSlug);
}
```

Add a new `describe` block at the end of the file:

```ts
describe("GET /api/app/forecast/rm — recipe-based recommendation columns", () => {
  test("explodes FG ACT history through the recipe with default params (3-month avg, horizon 1)", async () => {
    const { rm } = await seedRecipeLinkedRm("EXPL-A", { quantity: 2 });
    const res = await app.request(
      "/api/app/forecast/rm?start_month=1&start_year=2026",
      { headers: auth(readToken) },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    const row = findRow(body.data.items, rm.slug);
    // avg FG ACT (Oct/Nov/Dec 2025 = 210,211,212) = 211; × quantity 2 × horizon 1 = 422
    expect(row?.recipe_forecast_needed).toBeCloseTo(422, 5);
    expect(row?.recipe_recommendation_qty).toBeCloseTo(422, 5);
    expect(row?.recipe_source_fg_count).toBe(1);
  });

  test("applies the use_size_calc multiplier (fg.size.size)", async () => {
    const { rm } = await seedRecipeLinkedRm("EXPL-SIZE", {
      quantity: 1,
      useSizeCalc: true,
    });
    const res = await app.request(
      "/api/app/forecast/rm?start_month=1&start_year=2026",
      { headers: auth(readToken) },
    );
    const body = await res.json();
    const row = findRow(body.data.items, rm.slug);
    // avg FG ACT = 211; × quantity 1 × size 88801 × horizon 1 = 18,745,011
    expect(row?.recipe_forecast_needed).toBeCloseTo(211 * RECIPE_SIZE, 5);
  });

  test("excludes a deleted FG from the explosion", async () => {
    const { rm } = await seedRecipeLinkedRm("EXPL-DEL", { fgDeleted: true });
    const res = await app.request(
      "/api/app/forecast/rm?start_month=1&start_year=2026",
      { headers: auth(readToken) },
    );
    const body = await res.json();
    const row = findRow(body.data.items, rm.slug);
    expect(row?.recipe_forecast_needed).toBe(0);
    expect(row?.recipe_source_fg_count).toBe(0);
  });

  test("excludes an is_others FG from the explosion", async () => {
    const { rm } = await seedRecipeLinkedRm("EXPL-OTH", { fgIsOthers: true });
    const res = await app.request(
      "/api/app/forecast/rm?start_month=1&start_year=2026",
      { headers: auth(readToken) },
    );
    const body = await res.json();
    const row = findRow(body.data.items, rm.slug);
    expect(row?.recipe_forecast_needed).toBe(0);
  });

  test("RM with no recipe linkage returns all-zero recipe fields", async () => {
    const rm = await seedRmWithHistory("NORECIPE");
    const res = await app.request(
      "/api/app/forecast/rm?start_month=1&start_year=2026",
      { headers: auth(readToken) },
    );
    const body = await res.json();
    const row = findRow(body.data.items, rm.slug);
    expect(row?.recipe_forecast_needed).toBe(0);
    expect(row?.recipe_recommendation_qty).toBe(0);
    expect(row?.recipe_source_fg_count).toBe(0);
  });

  test("honors custom recipe_sales_months and recipe_horizon_months", async () => {
    const { rm } = await seedRecipeLinkedRm("EXPL-PARAM", { quantity: 1 });
    const res = await app.request(
      "/api/app/forecast/rm?start_month=1&start_year=2026&recipe_sales_months=2&recipe_horizon_months=3",
      { headers: auth(readToken) },
    );
    const body = await res.json();
    const row = findRow(body.data.items, rm.slug);
    // avg of last 2 months (Nov/Dec 2025 = 211,212) = 211.5; × qty 1 × horizon 3 = 634.5
    expect(row?.recipe_forecast_needed).toBeCloseTo(634.5, 5);
  });

  test("recipe_safety_stock_avg is the RM's own 4-month issuance average and does not affect recipe_recommendation_qty", async () => {
    const { rm } = await seedRecipeLinkedRm("EXPL-SS", {
      quantity: 0,
      seedOwnRmIssuance: true,
    });
    const res = await app.request(
      "/api/app/forecast/rm?start_month=1&start_year=2026",
      { headers: auth(readToken) },
    );
    const body = await res.json();
    const row = findRow(body.data.items, rm.slug);
    // avg of Sep-Dec 2025 RM issuance (109,110,111,112) = 110.5
    expect(row?.recipe_safety_stock_avg).toBeCloseTo(110.5, 5);
    // quantity 0 in the recipe → forecast_needed stays 0 regardless of safety_stock_avg
    expect(row?.recipe_recommendation_qty).toBe(0);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd apps/api && bun test src/test/forecast/rm/rm-forecast.routes.test.ts`
Expected: FAIL — `row?.recipe_forecast_needed` etc. are `undefined` (fields don't exist yet), and the file likely fails to typecheck once Task 1's schema requires these fields on `ResponseForecastRmDTO`.

- [ ] **Step 3: Add the two new Prisma delegates to `ForecastRmReadDb`**

In `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.db.shared.ts`, replace the `ForecastRmReadDb` type:

```ts
export type ForecastRmReadDb = Pick<
  PrismaClient,
  | "rawMaterial"
  | "rMForecast"
  | "rMSafetyStock"
  | "rMStock"
  | "rMIssuance"
  | "supplierMaterial"
  | "fGRecipeItem"
  | "fGIssuance"
>;
```

- [ ] **Step 4: Add `RecipeExplosionRow` type + zero constant**

In `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.types.shared.ts`, append at the end of the file:

```ts
export type RecipeExplosionRow = {
  forecast_needed: number;
  source_fg_count: number;
};

export const ZERO_RECIPE_EXPLOSION: RecipeExplosionRow = {
  forecast_needed: 0,
  source_fg_count: 0,
};
```

- [ ] **Step 5: Add the two fetch helpers and wire them into the read path**

In `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts`:

Update the import block (currently lines 10-22) to add the new type/constant:

```ts
import {
  buildForecastRmResponse,
  buildSalesHistoryMap,
  type RMSafetyStockRow,
} from "./rm-forecast.mapper.utils.js";
import { monthDate, shiftMonth } from "../../internal/forecast.period.utils.js";
import {
  RM_SELECT,
  ZERO_SALES_HISTORY,
  ZERO_RECIPE_EXPLOSION,
  type ForecastRmPeriod,
  type SalesHistoryTuple,
  type SelectedRM,
  type RecipeExplosionRow,
} from "./rm-forecast.types.shared.js";
```

Add the two new helpers right after the existing `fetchLeadTimeMap` function (after line 54, before `fetchSalesHistory`):

```ts
const fetchRecipeExplosion = async (
  db: ForecastRmReadDb,
  rmIds: string[],
  anchorYear: number,
  anchorMonth: number,
  salesMonths: number,
  horizonMonths: number,
): Promise<Map<string, RecipeExplosionRow>> => {
  if (rmIds.length === 0) return new Map();

  const recipeItems = await db.fGRecipeItem.findMany({
    where: {
      rm_id: { in: rmIds },
      recipe: { fg: { deleted_at: null, is_others: false, status: "ACTIVE" } },
    },
    select: {
      rm_id: true,
      fg_id: true,
      quantity: true,
      use_size_calc: true,
      recipe: {
        select: { fg: { select: { size: { select: { size: true } } } } },
      },
    },
  });
  if (recipeItems.length === 0) return new Map();

  const fgIds = [...new Set(recipeItems.map((item) => item.fg_id))];
  const salesPeriods = Array.from({ length: salesMonths }, (_, i) =>
    shiftMonth(anchorYear, anchorMonth, -(i + 1)),
  );
  const issuanceRows = await db.fGIssuance.groupBy({
    by: ["fg_id", "year", "month"] as ["fg_id", "year", "month"],
    _sum: { qty: true },
    where: {
      fg_id: { in: fgIds },
      OR: salesPeriods.map((period) => ({
        year: period.year,
        month: period.month,
      })),
    },
  });
  const issuanceSumByFg = new Map<string, number>();
  for (const row of issuanceRows) {
    issuanceSumByFg.set(
      row.fg_id,
      (issuanceSumByFg.get(row.fg_id) ?? 0) + Number(row._sum.qty ?? 0),
    );
  }
  const avgFgMonthly = new Map<string, number>();
  for (const fgId of fgIds) {
    avgFgMonthly.set(fgId, (issuanceSumByFg.get(fgId) ?? 0) / salesMonths);
  }

  const result = new Map<string, RecipeExplosionRow>();
  const sourceFgByRm = new Map<string, Set<string>>();
  for (const item of recipeItems) {
    const avgMonthly = avgFgMonthly.get(item.fg_id) ?? 0;
    const sizeMultiplier = item.use_size_calc
      ? (item.recipe.fg.size?.size ?? 1)
      : 1;
    const contribution =
      avgMonthly * Number(item.quantity) * sizeMultiplier * horizonMonths;

    const existing = result.get(item.rm_id) ?? {
      forecast_needed: 0,
      source_fg_count: 0,
    };
    existing.forecast_needed += contribution;
    result.set(item.rm_id, existing);

    const fgSet = sourceFgByRm.get(item.rm_id) ?? new Set<string>();
    fgSet.add(item.fg_id);
    sourceFgByRm.set(item.rm_id, fgSet);
  }
  for (const [rmId, fgSet] of sourceFgByRm) {
    result.get(rmId)!.source_fg_count = fgSet.size;
  }
  return result;
};

const fetchRmAvg4Sales = async (
  db: ForecastRmReadDb,
  rmIds: string[],
  anchorYear: number,
  anchorMonth: number,
): Promise<Map<string, number>> => {
  if (rmIds.length === 0) return new Map();
  const periods = Array.from({ length: 4 }, (_, i) =>
    shiftMonth(anchorYear, anchorMonth, -(i + 1)),
  );
  const rows = await db.rMIssuance.groupBy({
    by: ["rm_id", "year", "month"] as ["rm_id", "year", "month"],
    _sum: { qty: true },
    where: {
      rm_id: { in: rmIds },
      OR: periods.map((period) => ({ year: period.year, month: period.month })),
    },
  });
  const sumByRm = new Map<string, number>();
  for (const row of rows) {
    sumByRm.set(
      row.rm_id,
      (sumByRm.get(row.rm_id) ?? 0) + Number(row._sum.qty ?? 0),
    );
  }
  const result = new Map<string, number>();
  for (const rmId of rmIds) {
    result.set(rmId, (sumByRm.get(rmId) ?? 0) / 4);
  }
  return result;
};
```

Now wire these into `getForecastRm`. Replace the existing `Promise.all` block and the `items` construction (the block starting `const [forecasts, safetyStocks, currentStockRows, salesHistoryMap, leadTimeMap] =` through the end of the `items` map) with:

```ts
    const [forecasts, safetyStocks, currentStockRows, salesHistoryMap, leadTimeMap, recipeExplosionMap, recipeAvg4Map] =
        await Promise.all([
            db.rMForecast.findMany({
                where: {
                    rm_id: { in: rmIds },
                    OR: windowPeriods.map((m) => ({
                        year: m.year,
                        month: m.month,
                    })),
                },
            }),
            db.rMSafetyStock.findMany({
                where: {
                    rm_id: { in: rmIds },
                    OR: windowPeriods.map((m) => ({
                        year: m.year,
                        month: m.month,
                    })),
                },
            }),
            db.rMStock.groupBy({
                by: ["rm_id"] as ["rm_id"],
                _sum: { qty: true },
                where: {
                    rm_id: { in: rmIds },
                    period_month: monthDate(anchorYear, anchorMonth),
                },
            }),
            fetchSalesHistory(db, rmIds, anchorYear, anchorMonth),
            fetchLeadTimeMap(db, rmIds),
            fetchRecipeExplosion(db, rmIds, anchorYear, anchorMonth, query.recipe_sales_months ?? 3, query.recipe_horizon_months ?? 1),
            fetchRmAvg4Sales(db, rmIds, anchorYear, anchorMonth),
        ]);

    const forecastsByRm = new Map<string, typeof forecasts>();
    for (const f of forecasts) {
        const arr = forecastsByRm.get(f.rm_id) ?? [];
        arr.push(f);
        forecastsByRm.set(f.rm_id, arr);
    }
    const ssByRmPeriod = new Map<string, Map<string, RMSafetyStockRow>>();
    for (const s of safetyStocks) {
        const inner = ssByRmPeriod.get(s.rm_id) ?? new Map<string, RMSafetyStockRow>();
        inner.set(`${s.month}|${s.year}`, s);
        ssByRmPeriod.set(s.rm_id, inner);
    }
    const stockByRm = new Map<string, number>(
        currentStockRows.map(
            (r) => [r.rm_id, Number(r._sum.qty ?? 0)] as [string, number],
        ),
    );

    const items: ResponseForecastRmDTO[] = orderedRms.map((rm) =>
        buildForecastRmResponse(
            rm,
            monthsWindow,
            forecastsByRm.get(rm.id) ?? [],
            ssByRmPeriod.get(rm.id) ?? new Map(),
            salesHistoryMap.get(rm.id) ?? ZERO_SALES_HISTORY,
            stockByRm.get(rm.id) ?? 0,
            leadTimeMap.get(rm.id) ?? null,
            recipeExplosionMap.get(rm.id) ?? ZERO_RECIPE_EXPLOSION,
            recipeAvg4Map.get(rm.id) ?? 0,
        ),
    );

    return { items, total, page, take, query };
};
```

Now wire into `getForecastRmDetail`. Replace its `Promise.all` block and return statement (from `const [forecasts, safetyStocks, currentStockRows, salesHistoryMap, leadTimeMap] =` to the end of the function) with:

```ts
    const [forecasts, safetyStocks, currentStockRows, salesHistoryMap, leadTimeMap, recipeExplosionMap, recipeAvg4Map] =
        await Promise.all([
            db.rMForecast.findMany({
                where: {
                    rm_id,
                    OR: windowPeriods.map((m) => ({
                        year: m.year,
                        month: m.month,
                    })),
                },
            }),
            db.rMSafetyStock.findMany({
                where: {
                    rm_id,
                    OR: windowPeriods.map((m) => ({
                        year: m.year,
                        month: m.month,
                    })),
                },
            }),
            db.rMStock.groupBy({
                by: ["rm_id"] as ["rm_id"],
                _sum: { qty: true },
                where: { rm_id, period_month: monthDate(year, month) },
            }),
            fetchSalesHistory(db, [rm_id], year, month),
            fetchLeadTimeMap(db, [rm_id]),
            fetchRecipeExplosion(db, [rm_id], year, month, 3, 1),
            fetchRmAvg4Sales(db, [rm_id], year, month),
        ]);

    const ssByPeriod = new Map<string, RMSafetyStockRow>();
    for (const s of safetyStocks) {
        ssByPeriod.set(`${s.month}|${s.year}`, s);
    }

    return buildForecastRmResponse(
        rm,
        monthsWindow,
        forecasts,
        ssByPeriod,
        salesHistoryMap.get(rm_id) ?? ZERO_SALES_HISTORY,
        Number(currentStockRows[0]?._sum.qty ?? 0),
        leadTimeMap.get(rm_id) ?? null,
        recipeExplosionMap.get(rm_id) ?? ZERO_RECIPE_EXPLOSION,
        recipeAvg4Map.get(rm_id) ?? 0,
    );
};
```

> Note: `getForecastRmDetail` hardcodes `3, 1` (3-month sales window, 1-month horizon) for the recipe explosion — this endpoint's route/query schema is not wired to accept `recipe_sales_months`/`recipe_horizon_months` in this plan (only the list endpoint's UI needs them per the design spec). Document this as intentional scope, not a gap.

- [ ] **Step 6: Update `buildForecastRmResponse` to accept and return the new fields**

In `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts`:

Update the import (line 2-7):

```ts
import type { Prisma } from "@prisma/client";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import type {
  ForecastRmPeriod,
  SalesHistoryTuple,
  SelectedRM,
  RecipeExplosionRow,
} from "./rm-forecast.types.shared.js";
```

Update the `buildForecastRmResponse` function signature (lines 43-51) and return statement (lines 93-119):

```ts
export function buildForecastRmResponse(
    rm: SelectedRM,
    monthsWindow: { month: number; year: number }[],
    rmForecasts: RMForecastRow[],
    ssByPeriod: Map<string, RMSafetyStockRow>,
    salesHistory: SalesHistoryTuple,
    currentStock: number,
    leadTime: number | null,
    recipeExplosion: RecipeExplosionRow,
    recipeSafetyStockAvg: number,
): ResponseForecastRmDTO {
```

(the `monthly_data`/`totalForecast`/`anchorSs`/`anchorForecast`/`safetyStockQty`/`addSsRatioTop` block in the middle is unchanged — only the final `return` statement gains 4 fields):

```ts
    return {
        rm_slug: rm.slug,
        rm_code: rm.barcode,
        rm_name: rm.name,
        z_value: Number(rm.forecast_param?.z_value ?? 1.65),
        lead_time: leadTime,
        current_stock: currentStock,
        need_produce: anchorForecast
            ? Number(anchorForecast.need_produce)
            : anchorSs
              ? Number(anchorSs.need_produce)
              : 0,
        total_forecast: totalForecast,
        safety_stock: safetyStockQty,
        total_demand: totalForecast + safetyStockQty,
        add_ss_ratio: addSsRatioTop,
        sales_history: salesHistory,
        monthly_data,
        safety_stock_summary: anchorSs
            ? {
                  safety_stock_quantity: Number(anchorSs.safety_stock_quantity),
                  safety_stock_ratio: Number(anchorSs.safety_stock_ratio),
                  mean_absolute_error: Number(anchorSs.mean_absolute_error),
                  last_updated: anchorSs.updated_at,
              }
            : null,
        recipe_forecast_needed: recipeExplosion.forecast_needed,
        recipe_recommendation_qty: Math.max(0, recipeExplosion.forecast_needed - currentStock),
        recipe_safety_stock_avg: recipeSafetyStockAvg,
        recipe_source_fg_count: recipeExplosion.source_fg_count,
    };
}
```

- [ ] **Step 7: Update the existing mapper unit test**

In `apps/api/src/test/forecast/rm/rm-forecast.mapper.test.ts`, update the `buildForecastRmResponse` call (lines 37-49) to pass the 2 new arguments and assert on them:

```ts
describe("buildForecastRmResponse", () => {
  test("falls back to z_value 1.65 when no forecast_param row exists", () => {
    const rm: SelectedRM = {
      id: "rm-1",
      slug: "kain-katun",
      barcode: null,
      name: "Kain Katun",
      forecast_param: null,
    };
    const response = buildForecastRmResponse(
      rm,
      [{ month: 1, year: 2026 }],
      [],
      new Map(),
      [
        { month: 11, year: 2025, actual_sales: 0 },
        { month: 12, year: 2025, actual_sales: 0 },
        { month: 1, year: 2026, actual_sales: 0 },
      ],
      0,
      null,
      { forecast_needed: 0, source_fg_count: 0 },
      0,
    );
    expect(response.z_value).toBe(1.65);
    expect(response.lead_time).toBeNull();
    expect(response.recipe_forecast_needed).toBe(0);
    expect(response.recipe_recommendation_qty).toBe(0);
    expect(response.recipe_source_fg_count).toBe(0);
  });

  test("recipe_recommendation_qty floors at 0 when current_stock exceeds forecast_needed", () => {
    const rm: SelectedRM = {
      id: "rm-2",
      slug: "kain-linen",
      barcode: null,
      name: "Kain Linen",
      forecast_param: null,
    };
    const response = buildForecastRmResponse(
      rm,
      [{ month: 1, year: 2026 }],
      [],
      new Map(),
      [
        { month: 11, year: 2025, actual_sales: 0 },
        { month: 12, year: 2025, actual_sales: 0 },
        { month: 1, year: 2026, actual_sales: 0 },
      ],
      500,
      null,
      { forecast_needed: 100, source_fg_count: 2 },
      30,
    );
    expect(response.recipe_forecast_needed).toBe(100);
    expect(response.recipe_recommendation_qty).toBe(0);
    expect(response.recipe_safety_stock_avg).toBe(30);
    expect(response.recipe_source_fg_count).toBe(2);
  });
});
```

- [ ] **Step 8: Run all backend forecast RM tests to verify they pass**

Run: `cd apps/api && bun test src/test/forecast/rm/`
Expected: PASS — all files in `src/test/forecast/rm/` green, including the new integration tests from Step 1 and the updated mapper tests.

- [ ] **Step 9: Typecheck and commit**

Run: `cd apps/api && rtk tsc --noEmit`
Expected: PASS, no `any`/type errors.

```bash
git add apps/api/src/modules/application/forecast/rm/internal/rm-forecast.db.shared.ts \
        apps/api/src/modules/application/forecast/rm/internal/rm-forecast.types.shared.ts \
        apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts \
        apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts \
        apps/api/src/test/forecast/rm/rm-forecast.mapper.test.ts \
        apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts
git commit -m "feat(forecast-rm): compute recipe-based RM recommendation from FG ACT history"
```

---

### Task 3: Frontend — service + query-options param plumbing

**REQUIRED SKILL:** `frontend-service` (`@/Users/mandalika/Documents/ERP-FLAMBOYAN/.claude/skills/frontend-service`), `frontend-query-hooks` (`@/Users/mandalika/Documents/ERP-FLAMBOYAN/.claude/skills/frontend-query-hooks`)

**Depends on:** Task 1 committed. Runs in parallel with Task 2 and after Task 3 completes, Tasks 4–6 can proceed.

**Files:**

- Modify: `apps/web/src/features/forecast/rm/rm.service.ts`
- Modify: `apps/web/src/features/forecast/rm/rm.queries.ts`
- Test: `apps/web/src/test/forecast/rm/rm.service.test.ts`
- Test: `apps/web/src/test/forecast/rm/rm.queries.test.ts`

- [ ] **Step 1: Write the failing tests**

In `apps/web/src/test/forecast/rm/rm.queries.test.ts`, update the two `toEqual` assertions inside `describe("normalizeForecastRmQuery", ...)` (lines 44-52 and 57-65) to include the new defaults:

```ts
describe("normalizeForecastRmQuery", () => {
  it("applies defaults from a fixed date without mutating the caller", () => {
    const input = {};
    expect(
      normalizeForecastRmQuery(input, new Date("2026-07-15T00:00:00Z")),
    ).toEqual({
      page: 1,
      take: 25,
      sortBy: "code",
      sortOrder: "asc",
      horizon: 4,
      start_month: 7,
      start_year: 2026,
      recipe_sales_months: 3,
      recipe_horizon_months: 1,
    });
    expect(input).toEqual({});
  });

  it("preserves caller-supplied fields over defaults", () => {
    expect(
      normalizeForecastRmQuery(
        {
          page: 3,
          sortBy: "need_produce",
          sortOrder: "desc",
          horizon: 6,
          start_month: 1,
          start_year: 2026,
          recipe_sales_months: 6,
          recipe_horizon_months: 2,
        },
        new Date("2026-07-15T00:00:00Z"),
      ),
    ).toEqual({
      page: 3,
      take: 25,
      sortBy: "need_produce",
      sortOrder: "desc",
      horizon: 6,
      start_month: 1,
      start_year: 2026,
      recipe_sales_months: 6,
      recipe_horizon_months: 2,
    });
  });
});
```

In `apps/web/src/test/forecast/rm/rm.service.test.ts`, add a new test after the existing `list()` test (after line 17):

```ts
test("list() forwards recipe_sales_months and recipe_horizon_months to the query string", async () => {
  apiFetchMock.mockResolvedValue({
    items: [],
    total: 0,
    page: 1,
    take: 25,
    query: {},
  } as never);
  await forecastRmService.list({
    page: 1,
    take: 25,
    recipe_sales_months: 6,
    recipe_horizon_months: 2,
  });
  expect(apiFetchMock).toHaveBeenCalledWith(
    "/forecast/rm",
    expect.objectContaining({
      searchParams: expect.objectContaining({
        recipe_sales_months: 6,
        recipe_horizon_months: 2,
      }),
    }),
  );
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd apps/web && bun run test rm.queries.test.ts rm.service.test.ts`
Expected: FAIL — `normalizeForecastRmQuery` output is missing `recipe_sales_months`/`recipe_horizon_months`, and `toParams` does not forward them.

- [ ] **Step 3: Update `normalizeForecastRmQuery`**

In `apps/web/src/features/forecast/rm/rm.queries.ts`, replace the `normalizeForecastRmQuery` function (lines 15-30):

```ts
export function normalizeForecastRmQuery(
  params: QueryForecastRmDTO,
  now: Date = new Date(),
): QueryForecastRmDTO {
  const current = getCurrentPeriod(now);
  return {
    ...params,
    page: params.page ?? 1,
    take: params.take ?? 25,
    sortBy: params.sortBy ?? "code",
    sortOrder: params.sortOrder ?? "asc",
    horizon: params.horizon ?? 4,
    start_month: params.start_month ?? current.month,
    start_year: params.start_year ?? current.year,
    recipe_sales_months: params.recipe_sales_months ?? 3,
    recipe_horizon_months: params.recipe_horizon_months ?? 1,
  };
}
```

- [ ] **Step 4: Update `toParams` in the service layer**

In `apps/web/src/features/forecast/rm/rm.service.ts`, replace the `toParams` function (lines 18-33):

```ts
const toParams = (query: QueryForecastRmDTO): QueryParams => {
  const parsed = QueryForecastRmSchema.parse(query);
  return {
    search: parsed.search,
    status: parsed.status,
    sortBy: parsed.sortBy,
    sortOrder: parsed.sortOrder,
    page: parsed.page,
    take: parsed.take,
    horizon: parsed.horizon,
    start_month: parsed.start_month,
    start_year: parsed.start_year,
    month: parsed.month,
    year: parsed.year,
    recipe_sales_months: parsed.recipe_sales_months,
    recipe_horizon_months: parsed.recipe_horizon_months,
  };
};
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `cd apps/web && bun run test rm.queries.test.ts rm.service.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/forecast/rm/rm.service.ts apps/web/src/features/forecast/rm/rm.queries.ts \
        apps/web/src/test/forecast/rm/rm.service.test.ts apps/web/src/test/forecast/rm/rm.queries.test.ts
git commit -m "feat(forecast-rm): forward recipe recommendation params through service+queries"
```

---

### Task 4: Frontend — table-state hook exposes the 2 new params

**REQUIRED SKILL:** `frontend-query-hooks` (`@/Users/mandalika/Documents/ERP-FLAMBOYAN/.claude/skills/frontend-query-hooks`)

**Depends on:** Task 3 committed (uses `normalizeForecastRmQuery`'s field names). Independent of Task 2.

**Files:**

- Modify: `apps/web/src/features/forecast/rm/use.rm.ts`
- Test: `apps/web/src/test/forecast/rm/use.rm.test.tsx`

- [ ] **Step 1: Write the failing test**

Add to `apps/web/src/test/forecast/rm/use.rm.test.tsx`. First add the router mock (this file currently has no `@tanstack/react-router` mock) right after the existing `vi.mock("jotai", ...)` block (after line 17):

```ts
const navigateMock = vi.fn();
let searchState: Record<string, unknown> = {};
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigateMock,
  useSearch: () => searchState,
}));
```

Add the import for the table-state hook next to the existing hook import (line 20):

```ts
import {
  useActionRunForecastRm,
  useForecastRmRunStatus,
  useForecastRmTableState,
} from "@/features/forecast/rm/use.rm";
```

Add a new `describe` block at the end of the file:

```ts
describe("useForecastRmTableState — recipe recommendation params", () => {
  beforeEach(() => {
    navigateMock.mockReset();
    searchState = {};
  });

  test("defaults recipeSalesMonths to 3 and recipeHorizonMonths to 1", () => {
    const { result } = renderHook(() => useForecastRmTableState(), { wrapper });
    expect(result.current.recipeSalesMonths).toBe(3);
    expect(result.current.recipeHorizonMonths).toBe(1);
  });

  test("setRecipeSalesMonths navigates with the new value and resets page to 1", () => {
    searchState = { page: 5 };
    const { result } = renderHook(() => useForecastRmTableState(), { wrapper });
    result.current.setRecipeSalesMonths(6);
    expect(navigateMock).toHaveBeenCalledTimes(1);
    const call = navigateMock.mock.calls[0]![0] as {
      search: (p: Record<string, unknown>) => Record<string, unknown>;
    };
    expect(call.search({ page: 5 })).toMatchObject({
      recipe_sales_months: 6,
      page: 1,
    });
  });

  test("setRecipeHorizonMonths navigates with the new value and resets page to 1", () => {
    const { result } = renderHook(() => useForecastRmTableState(), { wrapper });
    result.current.setRecipeHorizonMonths(2);
    const call = navigateMock.mock.calls[0]![0] as {
      search: (p: Record<string, unknown>) => Record<string, unknown>;
    };
    expect(call.search({})).toMatchObject({
      recipe_horizon_months: 2,
      page: 1,
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/web && bun run test use.rm.test.tsx`
Expected: FAIL — `result.current.recipeSalesMonths`/`setRecipeSalesMonths` are `undefined`.

- [ ] **Step 3: Add the fields to `useForecastRmTableState`**

In `apps/web/src/features/forecast/rm/use.rm.ts`, after the existing `const horizon = search.horizon ?? 4;` block (lines 105-108), add:

```ts
const recipeSalesMonths = search.recipe_sales_months ?? 3;
const recipeHorizonMonths = search.recipe_horizon_months ?? 1;
```

After the existing `setStartPeriod` callback (lines 116-120), add:

```ts
const setRecipeSalesMonths = useCallback(
  (recipe_sales_months: number) => patch({ recipe_sales_months, page: 1 }),
  [patch],
);
const setRecipeHorizonMonths = useCallback(
  (recipe_horizon_months: number) => patch({ recipe_horizon_months, page: 1 }),
  [patch],
);
```

Update the `queryParams` memo (lines 122-137) to include the two fields:

```ts
const queryParams = useMemo<z.infer<typeof QueryForecastRmSchema>>(
  () => ({
    page: search.page ?? 1,
    take: search.take ?? 25,
    search: search.search ?? undefined,
    sortBy,
    sortOrder,
    horizon: search.horizon ?? 4,
    start_month: search.start_month ?? undefined,
    start_year: search.start_year ?? undefined,
    status: search.status,
    month: search.month,
    year: search.year,
    recipe_sales_months: search.recipe_sales_months ?? 3,
    recipe_horizon_months: search.recipe_horizon_months ?? 1,
  }),
  [search, sortBy, sortOrder],
);
```

Update the function's return object (lines 139-155) to expose the new fields and setters:

```ts
    return {
        search: searchInput,
        setSearch,
        sortBy,
        sortOrder,
        onSort,
        status: search.status,
        setStatus,
        queryParams,
        horizon,
        start_month,
        start_year,
        setPage: (p: number) => patch({ page: p }),
        setPageSize,
        setHorizon,
        setStartPeriod,
        recipeSalesMonths,
        recipeHorizonMonths,
        setRecipeSalesMonths,
        setRecipeHorizonMonths,
    };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/web && bun run test use.rm.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/forecast/rm/use.rm.ts apps/web/src/test/forecast/rm/use.rm.test.tsx
git commit -m "feat(forecast-rm): expose recipe sales/horizon months in table-state hook"
```

---

### Task 5: Frontend — 3 new table columns

**REQUIRED SKILL:** `frontend-ui-design` (`@/Users/mandalika/Documents/ERP-FLAMBOYAN/.claude/skills/frontend-ui-design`), `component-refactoring` (`@/Users/mandalika/Documents/ERP-FLAMBOYAN/.claude/skills/component-refactoring`) — only if Step 6's line-count check triggers extraction

**Depends on:** Task 1 committed. Independent of Tasks 2–4 (only needs the `ResponseForecastRmDTO` type).

**Files:**

- Modify: `apps/web/src/features/forecast/rm/components/columns.tsx`
- Test: `apps/web/src/test/forecast/rm/components/columns.test.tsx`

- [ ] **Step 1: Write the failing test**

In `apps/web/src/test/forecast/rm/components/columns.test.tsx`, update the `rowData` fixture (lines 11-24) to include the 4 new required fields:

```ts
const rowData: ResponseForecastRmDTO = {
  rm_slug: "kain-katun",
  rm_code: "RM-001",
  rm_name: "Kain Katun",
  z_value: 1.65,
  lead_time: 14,
  current_stock: 50,
  need_produce: 20,
  total_forecast: 100,
  safety_stock: 10,
  total_demand: 110,
  add_ss_ratio: 0,
  sales_history: [
    { month: 11, year: 2025, actual_sales: 80 },
    { month: 12, year: 2025, actual_sales: 90 },
    { month: 1, year: 2026, actual_sales: 100 },
  ],
  monthly_data: [
    {
      month: 1,
      year: 2026,
      base_forecast: 100,
      final_forecast: 100,
      trend: "STABLE",
      status: "DRAFT",
      is_actionable: true,
      additional_ratio: 0,
      safety_stock_ratio: 0,
      add_ss_ratio: 0,
      system_ratio: 0,
      model_used: "AUTO",
      actual_sales: null,
    },
  ],
  safety_stock_summary: null,
  recipe_forecast_needed: 422,
  recipe_recommendation_qty: 372,
  recipe_safety_stock_avg: 55.5,
  recipe_source_fg_count: 1,
};
```

Add two new tests at the end of the `describe("getForecastRmColumns", ...)` block:

```ts
    test("renders the recipe-recommendation columns", () => {
        render(
            <QueryClientProvider client={new QueryClient()}>
                <TestTable />
            </QueryClientProvider>,
        );
        expect(screen.getByText("422")).toBeTruthy();
        expect(screen.getByText("372")).toBeTruthy();
        expect(screen.getByText("56")).toBeTruthy();
    });

    test("renders '-' for recipe columns when the RM has no recipe linkage", () => {
        function ZeroLinkageTable() {
            const columns = getForecastRmColumns({ periods: [{ month: 1, year: 2026 }], onEditSafetyRatio: vi.fn(), onRunRow: vi.fn(), onResetRow: vi.fn() });
            const zeroRow = { ...rowData, recipe_forecast_needed: 0, recipe_recommendation_qty: 0, recipe_source_fg_count: 0 };
            const table = useReactTable({ data: [zeroRow], columns, getCoreRowModel: getCoreRowModel() });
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
        render(
            <QueryClientProvider client={new QueryClient()}>
                <ZeroLinkageTable />
            </QueryClientProvider>,
        );
        expect(screen.getAllByText("-").length).toBeGreaterThanOrEqual(2);
    });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/web && bun run test forecast/rm/components/columns.test.tsx`
Expected: FAIL — TS error (`rowData` missing required fields) and/or the new column text is not found.

- [ ] **Step 3: Add the 3 new columns**

In `apps/web/src/features/forecast/rm/components/columns.tsx`, insert 3 new column definitions between the existing `need_produce` column (ends at line 293, `},`) and the `actions` column (starts at line 294):

```ts
        {
            id: "recipe_forecast_needed",
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    Kebutuhan (Resep)
                    <FormulaHint
                        title="Kebutuhan dari Resep"
                        formula="Kebutuhan = Σ(AVG FG ACT bulanan × qty resep × [size jika use_size_calc]) × horizon"
                        description="Dihitung independen dari engine forecast di atas — explode histori sales aktual FG lewat resep (BOM) ke RM ini. '-' kalau RM tidak dipakai di resep manapun."
                    />
                </span>
            ),
            cell: ({ row }) => (
                row.original.recipe_source_fg_count === 0
                    ? <span className="text-muted-foreground">-</span>
                    : <span className="font-mono text-sm tabular-nums">{row.original.recipe_forecast_needed.toFixed(0)}</span>
            ),
        },
        {
            id: "recipe_safety_stock_avg",
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    Safety Stok (Avg 4Bln)
                    <FormulaHint
                        title="Safety Stock — Avg 4 Bulan"
                        formula="Safety Stock = AVG(pemakaian RM aktual, 4 bulan terakhir)"
                        description="Info saja — tidak dipakai untuk mengurangi/menambah Rekomendasi Beli."
                    />
                </span>
            ),
            cell: ({ row }) => <span className="font-mono text-sm tabular-nums text-muted-foreground">{row.original.recipe_safety_stock_avg.toFixed(0)}</span>,
        },
        {
            id: "recipe_recommendation_qty",
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    Rekomendasi Beli
                    <FormulaHint
                        title="Rekomendasi Beli"
                        formula="Rekomendasi Beli = max(0, Kebutuhan (Resep) − Stok Saat Ini)"
                        description="Tidak memperhitungkan safety stock atau PO terbuka (belum ada modul PO)."
                    />
                </span>
            ),
            cell: ({ row }) => (
                row.original.recipe_source_fg_count === 0
                    ? <span className="text-muted-foreground">-</span>
                    : <span className="font-mono text-sm font-bold tabular-nums text-success">{row.original.recipe_recommendation_qty.toFixed(0)}</span>
            ),
        },
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/web && bun run test forecast/rm/components/columns.test.tsx`
Expected: PASS.

- [ ] **Step 5: Run the type checker**

Run: `cd apps/web && bun run typecheck`
Expected: PASS.

- [ ] **Step 6: Check the line-count watch item from the design spec**

Run: `wc -l apps/web/src/features/forecast/rm/components/columns.tsx`

- If **≤ 400 lines**: no action needed, proceed to Step 7.
- If **> 400 lines**: extract the 3 new column objects into a new `apps/web/src/features/forecast/rm/components/recipe-columns.tsx` file exporting a `getRecipeRecommendationColumns(): ColumnDef<ResponseForecastRmDTO>[]` function (reusing the `FormulaHint` component — export it from `columns.tsx` or duplicate the ~25-line component, whichever keeps both files self-contained), then spread it into the array in `columns.tsx`: `return [...mainColumns.slice(0, -1), ...getRecipeRecommendationColumns(), mainColumns.at(-1)!]` or equivalent — adjust the test import accordingly. Load `frontend-ui-design` before doing this split.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/forecast/rm/components/columns.tsx apps/web/src/test/forecast/rm/components/columns.test.tsx
# if Step 6 triggered extraction, also: git add apps/web/src/features/forecast/rm/components/recipe-columns.tsx
git commit -m "feat(forecast-rm): render recipe-based recommendation columns"
```

---

### Task 6: Frontend — filter bar controls + manual verification

**REQUIRED SKILL:** `frontend-ui-design` (`@/Users/mandalika/Documents/ERP-FLAMBOYAN/.claude/skills/frontend-ui-design`)

**Depends on:** Task 4 committed (needs `table.recipeSalesMonths`/`setRecipeSalesMonths` etc. from the hook) and Task 5 committed (needs the columns to visually verify against).

**Files:**

- Modify: `apps/web/src/features/forecast/rm/components/index.tsx`

This file has no existing dedicated test (verified — not present in `apps/web/src/test/forecast/rm/components/`); it's covered by the manual verification in Step 3 plus the type checker.

- [ ] **Step 1: Add the two new filter controls**

In `apps/web/src/features/forecast/rm/components/index.tsx`, insert two new `<div>` blocks inside the `"Periode dan Horizon"` group, right after the existing Horizon `<div>` (which closes right before line 145's `</div>` that closes the group — insert between that Horizon block and the group's closing `</div>`):

```tsx
                            <div className="w-full sm:w-36">
                                <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Bulan Sales (Resep)</Label>
                                <Select value={String(table.recipeSalesMonths)} onValueChange={(v) => table.setRecipeSalesMonths(Number(v))}>
                                    <SelectTrigger className="h-9 w-full bg-card text-xs font-bold"><SelectValue /></SelectTrigger>
                                    <SelectContent>{Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <SelectItem key={m} value={String(m)}>{m} Bulan</SelectItem>)}</SelectContent>
                                </Select>
                            </div>
                            <div className="w-full sm:w-36">
                                <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Horizon Resep</Label>
                                <Select value={String(table.recipeHorizonMonths)} onValueChange={(v) => table.setRecipeHorizonMonths(Number(v))}>
                                    <SelectTrigger className="h-9 w-full bg-card text-xs font-bold"><SelectValue /></SelectTrigger>
                                    <SelectContent>{Array.from({ length: 12 }, (_, i) => i + 1).map((h) => <SelectItem key={h} value={String(h)}>{h} Bulan</SelectItem>)}</SelectContent>
                                </Select>
                            </div>
```

- [ ] **Step 2: Run the full frontend test suite + type checker**

Run: `cd apps/web && bun run test && bun run typecheck`
Expected: PASS — no regressions in the rest of the Forecast RM feature.

- [ ] **Step 3: Manual verification in the browser**

Start the backend and frontend dev servers (`bun run dev` in `apps/api` and `apps/web` respectively), log in, navigate to `/forecast/rm`, and confirm:

1. Two new selects "Bulan Sales (Resep)" and "Horizon Resep" appear next to the existing Horizon select.
2. Changing them updates the URL query string (`recipe_sales_months`, `recipe_horizon_months`) and refetches the table.
3. The 3 new columns ("Kebutuhan (Resep)", "Safety Stok (Avg 4Bln)", "Rekomendasi Beli") render with numeric values for RM linked to a recipe (create one via `/forecast/recipe` against a FG with recent `FGIssuance` history if none exists in the dev DB), and "-" for RM with no recipe linkage.
4. Hovering the "?" icon on each new column header shows the formula tooltip.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/features/forecast/rm/components/index.tsx
git commit -m "feat(forecast-rm): add recipe sales/horizon month filters to the RM forecast page"
```

---

## Self-Review Notes

- **Spec coverage:** §4 (calculation) → Task 2 Steps 3-6; §5 (contract) → Task 1; §6 (backend files) → Task 2; §7 (frontend files) → Tasks 3-6; §8 (testing) → integrated into each task's Step 1/verification; §9-10 (SOP tables) → satisfied by the layer choices made in each task (no raw SQL, no new route, Prisma-only, `@erp/shared`-only schema); §11 (out of scope) → not implemented, matches this plan's file list exactly.
- **Type consistency verified:** `RecipeExplosionRow` (Task 2 Step 4) is used identically in `rm-forecast.read.shared.ts` (Step 5) and `rm-forecast.mapper.utils.ts` (Step 6); `recipeSalesMonths`/`recipeHorizonMonths`/`setRecipeSalesMonths`/`setRecipeHorizonMonths` names introduced in Task 4 are the exact names consumed in Task 6.
- **No placeholders:** every step above contains complete, runnable code — no "add error handling" or "similar to Task N" shorthand.

---

# Plan Update v2 — 2026-08-08 (BOM-exploded engine; recipe display columns removed)

Supersedes Tasks 1–6's v1 recipe-recommendation contract. Implemented post-v1 per the "Design
Update v2" appendix of the design spec. All v1 Tasks 3–6 UI/contract work done in earlier commits
was reverted/re-plumbed as described below and committed.

## What changed vs v1

| Aspect                                                | v1 (superseded)                   | v2 (implemented)                                                             |
| ----------------------------------------------------- | --------------------------------- | ---------------------------------------------------------------------------- |
| RM engine history/anchor                              | `RMIssuance.groupBy`              | `fetchBomSalesMap` (FGIssuance × FGRecipe explode), same `issuanceMap` shape |
| "Riwayat Pemakaian" column                            | RM's own `RMIssuance`             | BOM explode (3 months)                                                       |
| `recipe_safety_stock_avg`                             | RM's own `RMIssuance` 4-month avg | BOM explode 4-month avg                                                      |
| `Kebutuhan (Resep)` column                            | present                           | removed                                                                      |
| `Rekomendasi Beli` column                             | present                           | removed                                                                      |
| `recipe_sales_months`/`recipe_horizon_months` filters | present                           | removed                                                                      |

## Tasks completed in v2

- **v2 Task 1 (shared schema):** removed `recipe_sales_months`/`recipe_horizon_months` from
  `QueryForecastRmSchema`; removed `recipe_forecast_needed`/`recipe_recommendation_qty`/
  `recipe_source_fg_count` from `ResponseForecastRmSchema`; kept `recipe_safety_stock_avg`.
  Schema tests updated (assert stripping of removed query params + absence of removed response fields).
- **v2 Task 2 (backend):** new `rm-forecast.bom.shared.ts` (`fetchBomSalesMap`); `run.shared.ts`
  engine now sources history/anchor from BOM; `read.shared.ts` sales-history + safety-avg from BOM;
  `mapper.utils.ts` + `types.shared.ts` cleaned; `db.shared.ts` RunDB type swapped. New
  `rm-forecast.bom.shared.test.ts` + routes, mapper, run tests updated.
- **v2 Task 3 (frontend):** `columns.tsx` dropped the two recipe columns, kept Safety Stok (Avg 4Bln)
  with BOM caption; `index.tsx` dropped the two selects; `use.rm.ts`/`rm.queries.ts`/`rm.service.ts`
  dropped the params. FE forecast/rm tests updated.

## Verification

- `bun run check` (turbo): 16 arch tests pass.
- API forecast test suite: 362 pass (incl. new BOM helper + updated route/mapper/run tests).
- FE forecast/rm: 38 pass. Shared package: 8 pass.

---

# Plan Update v3 — 2026-08-08 (safety stock gated by `fg_forecast_active`)

Supersedes the always-on safety-stock behavior established in v1/v2. The existing Forecast Settings
flag `fg_forecast_active` becomes the master switch for the RM safety-stock machinery.

## What changed vs v2

| Aspect                                                      | v2 (superseded)                                  | v3 (implemented)                                          |
| ----------------------------------------------------------- | ------------------------------------------------ | --------------------------------------------------------- |
| RM safety stock engine                                      | always computed                                  | computed only when `fg_forecast_active === true`          |
| `Safety Stok` / `%Safety` columns                           | always shown                                     | shown only when active                                    |
| `Safety Stok (Avg 4Bln)` column (`recipe_safety_stock_avg`) | always shown                                     | shown only when inactive (info-only)                      |
| M1 final forecast                                           | `base × (1 + (safety + addSafety + manual)/100)` | same when active; `base × (1 + manual/100)` when inactive |
| Stored `safety_stock_quantity` / `safety_stock_ratio`       | computed values                                  | written as 0 when inactive                                |

## Tasks completed in v3

- **v3 Task 1 (backend):** `getRunSetting` now returns `{ use_lead_time, fg_forecast_active }`
  (default `{ use_lead_time: false, fg_forecast_active: true }`). `PrepareRmRunCandidatesArgs` and
  `ProcessRmRunChunkArgs` gained `fgForecastActive`. When `false`: `ssQty`/`ssRatio` zeroed in
  `prepareRmRunCandidates`; `baseSsRatio` + manual `addSsRatio` zeroed in `processRmRunChunk`
  before `resolveFinalForecast`; stored `safety_stock_quantity`/`safety_stock_ratio` written as 0.
  Both `runRmForecast` call sites pass `fgForecastActive: setting.fg_forecast_active`.
- **v3 Task 2 (frontend):** `ForecastRmList` reads `useGlobalSettings()` and threads
  `fg_forecast_active` into `getForecastRmColumns`. `columns.tsx` shows **Safety Stok** + **%Safety**
  only when active and **Safety Stok (Avg 4Bln)** only when inactive. `forecast-month-cell.tsx`
  tooltip notes "Safety stock tidak aktif (FG Forecast nonaktif)." when inactive.

## Verification

- API forecast suite: 364 pass (incl. new `fgForecastActive=false` zeroing test).
- FE forecast/rm: 40 pass (columns active/inactive visibility). Shared package: 166 pass.
- `bun run check` (turbo): all 4 tasks pass.

---

# Plan Update v4 — 2026-08-08 (configurable safety-stock avg window)

Supersedes the hardcoded 4-month avg of the **Safety Stok (Avg 4Bln)** column (shown when
`fg_forecast_active === false`). The window now follows the existing global setting
`safety_window_months` (default 4, min 1 / max 12, already editable in the Global Settings panel).

## What changed vs v3

| Aspect            | v3 (superseded)                          | v4 (implemented)                                             |
| ----------------- | ---------------------------------------- | ------------------------------------------------------------ |
| Avg window source | hardcoded `4` in `fetchRmAvg4Sales`      | `safety_window_months` from `forecast_settings` (fallback 4) |
| Column header     | `Safety Stok (Avg 4Bln)` static          | `Safety Stok (Avg {N}Bln)` — reflects the setting            |
| Formula hint      | static "4 bulan terakhir"                | dynamic "N bulan terakhir"                                   |
| Visibility gate   | only when `fg_forecast_active === false` | unchanged                                                    |

## Tasks completed in v4

- **v4 Task 1 (backend):** `ForecastRmReadDb` gained `forecastSetting`. New `fetchSafetyWindowMonths`
  reads the configured window (fallback `DEFAULT_SAFETY_WINDOW_MONTHS = 4`); `fetchRmAvg4Sales` →
  `fetchRmAvgSales(db, rmIds, anchorYear, anchorMonth, months)` drives periods + divisor from it.
  Both `getForecastRm` and `getForecastRmDetail` load the setting and pass it through.
- **v4 Task 2 (frontend):** `ForecastRmList` threads `settings?.safety_window_months ?? 4` into
  `getForecastRmColumns`; the avg column's header, title, and formula hint render the dynamic window.
- **v4 Task 3 (frontend cache):** `useFormSettingsGlobal` now invalidates the Forecast RM list
  queries on save, so `recipe_safety_stock_avg` refetches with the new `safety_window_months` instead
  of serving the 15-min-stale cached list.

## Verification

- API forecast suite: routes test adds `safety_window_months: 3` → avg 633 (default-4 test keeps 631.5).
- FE forecast/rm: 41 pass (new `Safety Stok (Avg 6Bln)` header assertion); settings save invalidates RM list.
- `bun run check` (turbo): all 4 tasks pass.

# Plan Update v5 — 2026-08-08 (configurable sales-history window)

The `sales_history` display window — FG Forecast **Sales History** and RM Forecast **Riwayat
Pemakaian** — now follows the existing global setting `sales_history_months` (default 3, min 1 /
max 12, already editable in the Global Settings panel). The engine's ML MAE history
(`FORECAST_HISTORY_MONTHS = 14`) is unaffected.

## What changed vs v4

| Aspect                   | v4 (superseded)                              | v5 (implemented)                                      |
| ------------------------ | -------------------------------------------- | ----------------------------------------------------- |
| FG sales-history window  | hardcoded `3` (`shiftMonth -3/-2/-1`)        | `sales_history_months` (fallback 3)                   |
| RM sales-history window  | hardcoded `3`                                | `sales_history_months` (fallback 3)                   |
| `sales_history` contract | fixed 3-tuple (`.length(3)`)                 | variable `1..12` (`.min(1).max(12)`)                  |
| Column headers           | `Sales History` / `Riwayat Pemakaian` static | `Sales History (N bln)` / `Riwayat Pemakaian (N bln)` |

## Tasks completed in v5

- **v5 Task 1 (shared contract):** `forecast.schema.ts` + `rm/rm-forecast.schema.ts` widen
  `sales_history` to `.min(1).max(12)`; internal `SalesHistoryTuple` → `SalesHistory` (array),
  `ZERO_SALES_HISTORY` → `makeZeroSalesHistory(months)`; `buildSalesHistoryMap` maps periods
  generically (FG + RM).
- **v5 Task 2 (backend FG):** `ForecastReadDb` gains `forecastSetting`; new `fetchSalesHistoryMonths`
  (fallback 3) drives `fetchSalesHistory` in both `getForecast` and `getForecastDetail`; zero-fallback
  matches the window length.
- **v5 Task 3 (backend RM):** new `fetchSalesHistoryMonths` (fallback 3) drives `fetchSalesHistory`
  in both `getForecastRm` and `getForecastRmDetail`; zero-fallback matches the window length.
- **v5 Task 4 (frontend):** `ForecastList` + `ForecastRmList` thread `settings?.sales_history_months
?? 3` into their column factories; headers render `(N bln)`.
- **v5 Task 5 (tests):** shared schema tests accept `1..12` and reject `0`/`13`; RM routes test adds
  `sales_history_months: 2` → window collapses to last 2 months (422/424) and the restore helper now
  resets all settings; `forecast.service.test.ts` adds a configured-window `detail()` test; RM columns
  test asserts `Riwayat Pemakaian (2 bln)`.

---

# Plan Update v7 — 2026-08-11 (RM-only MAPE)

MAPE is fixed to the RM runner only. FG Forecast remains MAE-only because MAE is the error input for
FG safety stock.

## What changed

- Shared engine now returns rolling MAE and nullable rolling MAPE diagnostics for concrete models and
  can select `AUTO` by a requested metric.
- Forecast Settings derives compatibility metric from `fg_forecast_active` (`true → MAE`,
  `false → MAPE`) and gates `auto_mape_threshold` to inactive mode.
- `RMForecast` persists nullable `mape`; `Forecast` does not persist or expose MAPE.
- RM runner uses MAE when active and MAPE when inactive for model selection, while RM safety stock
  remains MAE-based and still disabled when inactive.
- RM Forecast response and table show row-level **MAPE** with two-decimal percent formatting.
- FG Forecast shared response and runner remain without `mape`.

## Verification

- `packages/shared`: `bun test src/forecast/settings/settings.schema.test.ts src/forecast/rm/rm-forecast.schema.test.ts && bun run typecheck` passed.
- `apps/api`: `NODE_ENV=test bun test --serial src/test/forecast/forecast.engine.test.ts src/test/forecast/settings/settings.service.test.ts src/test/forecast/rm/rm-forecast.run.shared.test.ts src/test/forecast/rm/rm-forecast.mapper.test.ts src/test/forecast/rm/rm-forecast.routes.test.ts` passed: 125 tests.
- `apps/api`: corrected Prisma migration deploy passed with no pending migrations.
- `apps/web`: `bunx vitest run src/test/forecast/rm/ && bunx vitest run src/test/forecast/settings/components/global-settings-panel.test.tsx && bun run typecheck` passed.
- Repository root: `bun run check` passed with existing warnings only; `bun run typecheck` passed.

## Verification

- `packages/shared`: 86 pass.
- API forecast suite: 367 pass (2 new tests; default-3 window assertions unchanged).
- Web full suite: 900 pass (1 new test).
- `bun run check` + typecheck: clean in both apps.
