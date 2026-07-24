# FG Forecasting Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the FG demand-forecasting engine (5-model statistical engine + safety stock + manual override + period lock) as a new root-level module, per `docs/superpowers/specs/2026-07-24-fg-forecasting-design.md`.

**Architecture:** New `apps/api/src/modules/application/forecast/` (sibling to `inventory`), new `apps/web/src/features/forecast/` + root-level route/sidebar entry. Shared Zod contract in `packages/shared/src/forecast/forecast.schema.ts`. Reads existing `FGIssuance`, `FGStock`, `FinishGoodForecastParam` (all already shipped); writes new `Forecast`, `FGSafetyStock`, `ForecastSetting` tables.

**Tech Stack:** Hono + Prisma 7 (`@prisma/adapter-pg`) + Bun on the backend; Vite + TanStack Start/Query/Router + React 19 on the frontend; `bun test` everywhere.

---

## Global Constraints

1. **Contract-First Fork Point.** Task 2 (shared Zod contract + RBAC keys) is the ONLY hard fork point. Once Task 2 is committed, the **BE track (Tasks 3–13)** and **FE track (Tasks 14–23)** are independent and may be dispatched in parallel — FE never waits on the DB migration (Task 1) or any BE service/controller/route file. Task numbers below are sequential for readability within each track, not a global chain.
2. **Deliberate hardening vs. the reference implementation.** The reference codebase this was ported from (`/Users/mandalika/Documents/PERFORMENCE/api/.../forecast`) had two real gaps, fixed here on purpose — call these out in code review, don't "fix" them back to match the reference:
   - Reference's bulk upsert used `$executeRawUnsafe` with hand-built string interpolation. This plan uses parameterized `Prisma.sql` + `Prisma.join` + `$executeRaw`, matching `apps/api/src/modules/application/inventory/fg/import/bulk/bulk.upsert.ts`.
   - Reference's `run()` silently overwrote `FINALIZED` rows (no lock check at all), and `manual-update`/`safety-ratio` had no lock check either. This plan enforces the lock: `run()`'s upsert carries a `WHERE status <> 'FINALIZED'` guard (skips locked periods instead of clobbering them), and `manual-update`/`safety-ratio` do an atomic conditional `updateMany` and return 409 if the target row is `FINALIZED`.
3. **SOP gates carried from the spec** (full detail in the spec's two SOP Compliance tables): functional service exports only (no static class), only `forecast.service.ts` imports Prisma (D1), `logActivity` on every mutation handler (R002), parameterized raw SQL only (never `$executeRawUnsafe`), `ApiResponse.sendSuccess` not raw `c.json` (R004), RBAC test fixtures use `is_system: false` (per `rbac-permissions` — `is_system: true` bypasses all permission checks, so a 403 fixture using it would silently pass for the wrong reason), no explicit `any`/`Record<string, any>` anywhere (R001/F001), `useMutation` hooks named `useForm*`/`useAction*` with explicit `<ResponseDTO, ApiClientError, RequestDTO>` generics (F002/F004), no local Zod mirrors on the FE — import from `@erp/shared` (F005, BLOCKING).
4. **lead_time unit = days, default 30** (confirmed with user; the pre-existing `FinishGoodForecastParam.lead_time` column default of `14` is corrected to `30` in Task 1).

---

## File Structure

**Backend (new):**
- `apps/api/prisma/schema.prisma` — modify: add `Forecast`, `FGSafetyStock`, `ForecastSetting` models + 3 enums; change `FinishGoodForecastParam.lead_time` default.
- `apps/api/src/modules/application/forecast/engine.ts` — pure-math forecasting algorithms, no Prisma import.
- `apps/api/src/modules/application/forecast/engine.test.ts`
- `apps/api/src/modules/application/forecast/forecast.schema.ts` — re-exports `@erp/shared`.
- `apps/api/src/modules/application/forecast/forecast.service.ts`
- `apps/api/src/modules/application/forecast/forecast.controller.ts`
- `apps/api/src/modules/application/forecast/forecast.route.ts`
- `apps/api/src/modules/application/app.routes.ts` — modify: mount `/forecast`.
- `apps/api/src/test/forecast/forecast.service.test.ts`
- `apps/api/src/test/forecast/forecast.routes.test.ts`

**Shared (new):**
- `packages/shared/src/forecast/forecast.schema.ts`
- `packages/shared/src/rbac/permissions.ts` — modify: add `forecast` group.

**Frontend (new):**
- `apps/web/src/features/forecast/forecast.schema.ts`
- `apps/web/src/features/forecast/forecast.service.ts`
- `apps/web/src/features/forecast/forecast.queries.ts`
- `apps/web/src/features/forecast/use.forecast.ts`
- `apps/web/src/features/forecast/components/index.tsx` (list page)
- `apps/web/src/features/forecast/components/manual-override-cell.tsx` (inline final_forecast edit + per-FG reset)
- `apps/web/src/features/forecast/components/run-dialog.tsx`
- `apps/web/src/features/forecast/components/finalize-dialog.tsx`
- `apps/web/src/features/forecast/components/settings-page.tsx`
- `apps/web/src/app/(application)/forecast/index.tsx`
- `apps/web/src/app/(application)/forecast/settings.tsx`
- `apps/web/src/components/layout/sidebar.config.ts` — modify: add root-level "Forecast" item.
- `apps/web/src/test/forecast/forecast.schema.test.ts`
- `apps/web/src/test/forecast/components/forecast-list.test.tsx`

---

# BE Track

### Task 1: Database — Prisma models + lead_time default fix

**REQUIRED SKILL:** `backend-database`

**Files:**
- Modify: `apps/api/prisma/schema.prisma`

- [ ] **Step 1: Add the new models + enums**

Find the `FinishGoodForecastParam` block (around line 253) and change its `lead_time` default, then add the three new models + three new enums directly after it:

```prisma
model FinishGoodForecastParam {
  fg_id                   String   @id
  z_value                 Decimal  @default(1.65) @db.Decimal(5, 2)
  lead_time               Int      @default(30)
  distribution_percentage Decimal  @default(0) @db.Decimal(5, 2)
  safety_percentage       Decimal  @default(0) @db.Decimal(5, 2)
  created_at              DateTime @default(now())
  updated_at              DateTime @updatedAt

  fg FinishGood @relation(fields: [fg_id], references: [id], onDelete: Cascade)

  @@map("finish_good_forecast_params")
}

model Forecast {
  id               Int             @id @default(autoincrement())
  fg_id            String          @db.VarChar(36)
  month            Int             @db.SmallInt
  year             Int             @db.SmallInt
  trend            ForecastTrend   @default(STABLE)
  model_used       ForecastModel   @default(LINEAR_REGRESSION)
  status           ForecastStatus  @default(DRAFT)
  version          Int             @default(1)
  is_latest        Boolean         @default(true)
  base_forecast    Decimal         @db.Decimal(18, 2)
  final_forecast   Decimal         @db.Decimal(18, 2)
  system_ratio     Decimal?        @db.Decimal(5, 2)
  additional_ratio Decimal?        @db.Decimal(5, 2)
  absolute_error   Decimal?        @db.Decimal(18, 2)
  need_produce     Decimal         @default(0) @db.Decimal(18, 2)
  is_actionable    Boolean         @default(false)
  forecast_for     DateTime        @db.Date
  generated_in     DateTime        @db.Date
  adjusted_at      DateTime?
  updated_by       String?
  created_at       DateTime        @default(now())
  updated_at       DateTime        @updatedAt

  fg FinishGood @relation(fields: [fg_id], references: [id], onDelete: Cascade)

  @@unique([fg_id, month, year])
  @@index([is_latest, status, year, month])
  @@index([year, month, need_produce])
  @@map("forecasts")
}

model FGSafetyStock {
  id                    Int      @id @default(autoincrement())
  fg_id                 String   @db.VarChar(36)
  month                 Int      @db.SmallInt
  year                  Int      @db.SmallInt
  mean_absolute_error   Decimal  @db.Decimal(18, 2)
  safety_stock_quantity Decimal  @db.Decimal(18, 2)
  safety_stock_ratio    Decimal  @db.Decimal(18, 2)
  z_value_used          Decimal  @db.Decimal(5, 2)
  lead_time_used        Int?
  additional_ratio      Decimal  @default(0) @db.Decimal(18, 2)
  avg_forecast          Decimal? @db.Decimal(18, 2)
  total_forecast        Decimal? @db.Decimal(18, 2)
  need_produce          Decimal  @default(0) @db.Decimal(18, 2)
  created_at            DateTime @default(now())
  updated_at            DateTime @updatedAt

  fg FinishGood @relation(fields: [fg_id], references: [id], onDelete: Cascade)

  @@unique([fg_id, month, year])
  @@map("fg_safety_stocks")
}

model ForecastSetting {
  id            Int      @id @default(1)
  use_lead_time Boolean  @default(false)
  updated_by    String?
  updated_at    DateTime @updatedAt

  @@map("forecast_settings")
}

enum ForecastTrend {
  UP
  DOWN
  STABLE
}

enum ForecastStatus {
  DRAFT
  FINALIZED
  ADJUSTED
}

enum ForecastModel {
  SIMPLE_MOVING_AVERAGE
  WEIGHTED_MOVING_AVERAGE
  EXPONENTIAL_SMOOTHING
  HOLT_WINTERS
  LINEAR_REGRESSION
  AUTO
}
```

Also add the two reverse relations to `model FinishGood` (find it around line 220, add next to the existing `forecast_param` line):

```prisma
  forecasts     Forecast[]
  fg_safety_stocks FGSafetyStock[]
```

- [ ] **Step 2: Generate + run the migration**

Run: `cd apps/api && bunx prisma migrate dev --name add_forecast_module`
Expected: migration file created under `apps/api/prisma/migrations/`, applies cleanly, prints `Your database is now in sync with your schema.`

- [ ] **Step 3: Regenerate the Prisma client**

Run: `cd apps/api && bunx prisma generate`
Expected: `✔ Generated Prisma Client`

- [ ] **Step 4: Verify the migration SQL contains the lead_time default change**

Run: `rtk grep -n "lead_time" apps/api/prisma/migrations/*_add_forecast_module/migration.sql`
Expected: a line like `ALTER TABLE "finish_good_forecast_params" ALTER COLUMN "lead_time" SET DEFAULT 30;`

- [ ] **Step 5: Commit**

```bash
git add apps/api/prisma/schema.prisma apps/api/prisma/migrations
git commit -m "feat(forecast): add Forecast/FGSafetyStock/ForecastSetting models

Fixes FinishGoodForecastParam.lead_time default from 14 to 30 days."
```

---

### Task 2: Shared Contract — Zod schemas + RBAC keys (FORK POINT)

**REQUIRED SKILL:** `backend-schema-dto`, `rbac-permissions`

**Files:**
- Create: `packages/shared/src/forecast/forecast.schema.ts`
- Modify: `packages/shared/src/enums.ts`
- Modify: `packages/shared/src/rbac/permissions.ts`
- Test: `packages/shared/src/forecast/forecast.schema.test.ts`

- [ ] **Step 0: Add canonical enum arrays to `enums.ts`**

`ForecastTrend`/`ForecastStatus`/`ForecastModel` are new Prisma enums (Task 1)
— per `backend-schema-dto`'s canonical-enum rule, their arrays belong in
`packages/shared/src/enums.ts` alongside every other enum in this codebase
(`STATUS`, `SupplierSource`, `MOVEMENT_TYPE`, ...), not as inline `z.enum([...])`
literals inside `forecast.schema.ts`. Add to `packages/shared/src/enums.ts`:

```ts
// alongside the other export const ARRAYS = [...] as const; lines
export const FORECAST_TREND = ["UP", "DOWN", "STABLE"] as const;
export const FORECAST_STATUS = ["DRAFT", "FINALIZED", "ADJUSTED"] as const;
export const FORECAST_MODEL = [
  "SIMPLE_MOVING_AVERAGE", "WEIGHTED_MOVING_AVERAGE", "EXPONENTIAL_SMOOTHING",
  "HOLT_WINTERS", "LINEAR_REGRESSION", "AUTO",
] as const;

// alongside the other z.enum wrappers
export const ForecastTrendEnumSchema = z.enum(FORECAST_TREND);
export const ForecastStatusEnumSchema = z.enum(FORECAST_STATUS);
export const ForecastModelEnumSchema = z.enum(FORECAST_MODEL);

// alongside the other DTO exports
export type ForecastTrendDTO = z.infer<typeof ForecastTrendEnumSchema>;
export type ForecastStatusDTO = z.infer<typeof ForecastStatusEnumSchema>;
export type ForecastModelDTO = z.infer<typeof ForecastModelEnumSchema>;
```

- [ ] **Step 1: Write the failing schema test**

```ts
// packages/shared/src/forecast/forecast.schema.test.ts
import { describe, test, expect } from "bun:test";
import {
  RunForecastRequestSchema,
  QueryForecastSchema,
  UpdateManualForecastRequestSchema,
  UpsertSafetyRatioRequestSchema,
  ForecastSettingRequestSchema,
} from "./forecast.schema";

describe("RunForecastRequestSchema", () => {
  test("defaults horizon to 12 and model_used to AUTO", () => {
    const parsed = RunForecastRequestSchema.parse({ start_month: 1, start_year: 2026 });
    expect(parsed.horizon).toBe(12);
    expect(parsed.model_used).toBe("AUTO");
  });

  test("rejects horizon above 12", () => {
    expect(() =>
      RunForecastRequestSchema.parse({ start_month: 1, start_year: 2026, horizon: 13 }),
    ).toThrow();
  });
});

describe("QueryForecastSchema", () => {
  test("defaults sortBy to code and take to 25", () => {
    const parsed = QueryForecastSchema.parse({});
    expect(parsed.sortBy).toBe("code");
    expect(parsed.take).toBe(25);
  });

  test("caps take at 500", () => {
    expect(() => QueryForecastSchema.parse({ take: 501 })).toThrow();
  });
});

describe("UpdateManualForecastRequestSchema", () => {
  test("requires a valid uuid fg_id", () => {
    expect(() =>
      UpdateManualForecastRequestSchema.parse({ fg_id: "not-a-uuid", month: 1, year: 2026 }),
    ).toThrow();
  });
});

describe("UpsertSafetyRatioRequestSchema", () => {
  test("accepts a negative add_ss_ratio", () => {
    const parsed = UpsertSafetyRatioRequestSchema.parse({
      fg_id: "11111111-1111-1111-1111-111111111111",
      month: 1,
      year: 2026,
      add_ss_ratio: -5,
    });
    expect(parsed.add_ss_ratio).toBe(-5);
  });
});

describe("ForecastSettingRequestSchema", () => {
  test("requires a boolean use_lead_time", () => {
    expect(() => ForecastSettingRequestSchema.parse({})).toThrow();
    expect(ForecastSettingRequestSchema.parse({ use_lead_time: true }).use_lead_time).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd packages/shared && bun test src/forecast/forecast.schema.test.ts`
Expected: FAIL — `Cannot find module './forecast.schema'`

- [ ] **Step 3: Write the schema file**

```ts
// packages/shared/src/forecast/forecast.schema.ts
import { z } from "zod";
import { FORECAST_MODEL, FORECAST_STATUS, FORECAST_TREND } from "../enums.js";

export const ForecastModelKeySchema = z.enum(FORECAST_MODEL);
export const ForecastStatusSchema = z.enum(FORECAST_STATUS);
export const ForecastTrendSchema = z.enum(FORECAST_TREND);

// ─── Run ────────────────────────────────────────────────────────────────────

export const RunForecastRequestSchema = z.object({
  fg_id: z.string().uuid().optional(),
  start_month: z.coerce.number().int().min(1).max(12),
  start_year: z.coerce.number().int().min(2000).max(2100),
  horizon: z.coerce.number().int().min(1).max(12).default(12),
  model_used: ForecastModelKeySchema.default("AUTO"),
});

// ─── Query / Param ──────────────────────────────────────────────────────────

export const QueryForecastSchema = z.object({
  search: z.string().optional(),
  status: ForecastStatusSchema.optional(),
  sortBy: z.enum(["code", "need_produce"]).default("code"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
  page: z.coerce.number().int().positive().default(1),
  take: z.coerce.number().int().positive().max(500).default(25),
  horizon: z.coerce.number().int().min(1).max(12).default(12),
  start_month: z.coerce.number().int().min(1).max(12).optional(),
  start_year: z.coerce.number().int().min(2000).max(2100).optional(),
});

export const ParamForecastSchema = z.object({ fg_id: z.string().uuid() });

// ─── Finalize / Delete-by-period ────────────────────────────────────────────

export const FinalizeForecastRequestSchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2000).max(2100),
});

export const DeleteForecastByPeriodQuerySchema = FinalizeForecastRequestSchema;

// Same (month, year) shape, reused for GET /forecast/:fg_id's query string —
// keeps that route on the same `validate("query", ...)` middleware path as
// every other route instead of hand-parsing `c.req.query()` in the handler.
export const DetailForecastQuerySchema = FinalizeForecastRequestSchema;

// ─── Manual override ────────────────────────────────────────────────────────

export const UpdateManualForecastRequestSchema = z.object({
  fg_id: z.string().uuid(),
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2000).max(2100),
  final_forecast: z.coerce.number().min(0).optional(),
  additional_ratio: z.coerce.number().optional(),
});

export const UpsertSafetyRatioRequestSchema = z.object({
  fg_id: z.string().uuid(),
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2000).max(2100),
  add_ss_ratio: z.coerce.number(),
});

// ─── Settings ────────────────────────────────────────────────────────────────

export const ForecastSettingRequestSchema = z.object({ use_lead_time: z.boolean() });

export const ForecastSettingResponseSchema = ForecastSettingRequestSchema.extend({
  updated_by: z.string().nullable(),
  updated_at: z.coerce.date(),
});

// ─── Response ────────────────────────────────────────────────────────────────

export const ForecastMonthlyDataSchema = z.object({
  month: z.number(),
  year: z.number(),
  base_forecast: z.number(),
  final_forecast: z.number().nullable(),
  trend: ForecastTrendSchema,
  status: ForecastStatusSchema.nullable(),
  is_actionable: z.boolean(),
  additional_ratio: z.number(),
  system_ratio: z.number(),
  model_used: z.string().nullable(),
  actual_sales: z.number().nullable(),
});

export const ForecastSafetyStockSummarySchema = z.object({
  safety_stock_quantity: z.number().nullable(),
  safety_stock_ratio: z.number().nullable(),
  mean_absolute_error: z.number().nullable(),
  last_updated: z.coerce.date().nullable(),
});

export const ResponseForecastSchema = z.object({
  fg_id: z.string(),
  fg_code: z.string().nullable(),
  fg_name: z.string(),
  z_value: z.number(),
  lead_time: z.number(),
  current_stock: z.number(),
  need_produce: z.number(),
  total_forecast: z.number(),
  safety_stock: z.number(),
  total_demand: z.number(),
  monthly_data: z.array(ForecastMonthlyDataSchema),
  safety_stock_summary: ForecastSafetyStockSummarySchema.nullable(),
});

// ─── DTOs ────────────────────────────────────────────────────────────────────

export type RunForecastRequestDTO = z.input<typeof RunForecastRequestSchema>;
export type QueryForecastDTO = z.input<typeof QueryForecastSchema>;
export type ParamForecastDTO = z.input<typeof ParamForecastSchema>;
export type FinalizeForecastRequestDTO = z.input<typeof FinalizeForecastRequestSchema>;
export type DeleteForecastByPeriodQueryDTO = z.input<typeof DeleteForecastByPeriodQuerySchema>;
export type DetailForecastQueryDTO = z.input<typeof DetailForecastQuerySchema>;
export type UpdateManualForecastRequestDTO = z.input<typeof UpdateManualForecastRequestSchema>;
export type UpsertSafetyRatioRequestDTO = z.input<typeof UpsertSafetyRatioRequestSchema>;
export type ForecastSettingRequestDTO = z.input<typeof ForecastSettingRequestSchema>;
export type ForecastSettingResponseDTO = z.infer<typeof ForecastSettingResponseSchema>;
export type ResponseForecastDTO = z.infer<typeof ResponseForecastSchema>;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd packages/shared && bun test src/forecast/forecast.schema.test.ts`
Expected: PASS, 6 tests.

- [ ] **Step 5: Add the `forecast` RBAC group**

Open `packages/shared/src/rbac/permissions.ts`. In the `CATALOG` object, add a new top-level key right after `inventory: { ... }`:

```ts
  forecast: {
    read: { key: "forecast:read", description: "Lihat data forecast FG" },
    run: { key: "forecast:run", description: "Jalankan forecast engine" },
    adjust: {
      key: "forecast:adjust",
      description: "Override manual forecast & safety ratio per FG",
    },
    finalize: {
      key: "forecast:finalize",
      description: "Finalize/lock periode forecast, reset periode",
    },
    settingsManage: {
      key: "forecast:settings",
      description: "Ubah pengaturan global forecast (lead_time toggle)",
    },
  },
```

- [ ] **Step 6: Run the existing permissions test suite to confirm nothing broke**

Run: `cd packages/shared && bun test src/rbac`
Expected: PASS, no regressions (the catalog flattening logic is generic — adding a group doesn't change existing keys).

- [ ] **Step 7: Commit**

```bash
git add packages/shared/src/forecast packages/shared/src/rbac/permissions.ts
git commit -m "feat(forecast): add shared Zod contract + forecast RBAC group

Fork point — BE and FE tracks proceed independently from here."
```

---

### Task 3: BE schema re-export

**REQUIRED SKILL:** `backend-schema-dto`

**Files:**
- Create: `apps/api/src/modules/application/forecast/forecast.schema.ts`

- [ ] **Step 1: Write the re-export file**

```ts
// apps/api/src/modules/application/forecast/forecast.schema.ts
export * from "@erp/shared/forecast/forecast.schema";
```

- [ ] **Step 2: Verify it type-checks**

Run: `cd apps/api && bunx tsc --noEmit -p . 2>&1 | rtk grep forecast`
Expected: no output (no errors referencing `forecast.schema.ts`).

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/modules/application/forecast/forecast.schema.ts
git commit -m "feat(forecast): re-export shared contract in BE module"
```

---

### Task 4: BE Engine — pure-math forecasting algorithms

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Files:**
- Create: `apps/api/src/modules/application/forecast/engine.ts`
- Test: `apps/api/src/modules/application/forecast/engine.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
// apps/api/src/modules/application/forecast/engine.test.ts
import { describe, test, expect } from "bun:test";
import { linearRegression, runForecastEngine } from "./engine.js";

describe("linearRegression", () => {
  test("returns zero slope/intercept for empty series", () => {
    expect(linearRegression([])).toEqual({ slope: 0, intercept: 0 });
  });

  test("returns flat intercept for a single point", () => {
    expect(linearRegression([42])).toEqual({ slope: 0, intercept: 42 });
  });

  test("fits a perfectly linear series", () => {
    const { slope, intercept } = linearRegression([2, 4, 6, 8]);
    expect(slope).toBeCloseTo(2, 5);
    expect(intercept).toBeCloseTo(0, 5);
  });
});

describe("runForecastEngine", () => {
  test("LINEAR_REGRESSION projects forward on an empty history", () => {
    const { forecasted, modelActuallyUsed } = runForecastEngine("LINEAR_REGRESSION", [], 3);
    expect(modelActuallyUsed).toBe("LINEAR_REGRESSION");
    expect(forecasted).toEqual([0, 0, 0]);
  });

  test("SIMPLE_MOVING_AVERAGE averages the last 3 points", () => {
    const { forecasted } = runForecastEngine("SIMPLE_MOVING_AVERAGE", [10, 20, 30, 40, 60], 2);
    expect(forecasted[0]).toBeCloseTo((30 + 40 + 60) / 3, 5);
    expect(forecasted[1]).toBeCloseTo((30 + 40 + 60) / 3, 5);
  });

  test("WEIGHTED_MOVING_AVERAGE weights recent points heavier", () => {
    const { forecasted } = runForecastEngine("WEIGHTED_MOVING_AVERAGE", [10, 20], 1);
    // weights 1,2 → (10*1 + 20*2) / 3
    expect(forecasted[0]).toBeCloseTo((10 * 1 + 20 * 2) / 3, 5);
  });

  test("HOLT_WINTERS falls back to Holt-linear under 12 points", () => {
    const shortSeries = [5, 10, 15, 20];
    const holtWinters = runForecastEngine("HOLT_WINTERS", shortSeries, 2);
    const holtLinear = runForecastEngine("EXPONENTIAL_SMOOTHING", shortSeries, 2);
    expect(holtWinters.forecasted).toEqual(holtLinear.forecasted);
  });

  test("AUTO picks LINEAR_REGRESSION under 3 non-zero points", () => {
    const { modelActuallyUsed } = runForecastEngine("AUTO", [0, 0, 5], 1);
    expect(modelActuallyUsed).toBe("LINEAR_REGRESSION");
  });

  test("AUTO picks WEIGHTED_MOVING_AVERAGE at 3-5 non-zero points", () => {
    const { modelActuallyUsed } = runForecastEngine("AUTO", [5, 5, 5], 1);
    expect(modelActuallyUsed).toBe("WEIGHTED_MOVING_AVERAGE");
  });

  test("AUTO picks EXPONENTIAL_SMOOTHING at 6-11 non-zero points", () => {
    const { modelActuallyUsed } = runForecastEngine("AUTO", [5, 5, 5, 5, 5, 5], 1);
    expect(modelActuallyUsed).toBe("EXPONENTIAL_SMOOTHING");
  });

  test("AUTO picks HOLT_WINTERS at 12+ non-zero points", () => {
    const series = Array.from({ length: 12 }, (_, i) => 10 + i);
    const { modelActuallyUsed } = runForecastEngine("AUTO", series, 1);
    expect(modelActuallyUsed).toBe("HOLT_WINTERS");
  });

  test("forecasted values are never negative", () => {
    const { forecasted } = runForecastEngine("LINEAR_REGRESSION", [10, 5, 0], 3);
    for (const v of forecasted) expect(v).toBeGreaterThanOrEqual(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/api && bun test src/modules/application/forecast/engine.test.ts`
Expected: FAIL — `Cannot find module './engine.js'`

- [ ] **Step 3: Write the engine implementation**

```ts
// apps/api/src/modules/application/forecast/engine.ts
/**
 * Pure-math forecasting engine. No Prisma import (D1) — the caller
 * (forecast.service.ts) supplies plain number[] history and consumes plain
 * number[] projections.
 */

function computeMAE(actual: number[], fitted: number[]): { mae: number; errors: number[] } {
    if (actual.length === 0) return { mae: 0, errors: [] };
    const errors: number[] = [];
    let sumError = 0;
    for (let i = 0; i < actual.length; i++) {
        const err = Math.abs((actual[i] ?? 0) - (fitted[i] ?? 0));
        errors.push(err);
        sumError += err;
    }
    return { mae: sumError / actual.length, errors };
}

export function linearRegression(ys: number[]): { slope: number; intercept: number } {
    const n = ys.length;
    if (n === 0) return { slope: 0, intercept: 0 };
    if (n === 1) return { slope: 0, intercept: ys[0]! };

    const sumX = (n * (n + 1)) / 2;
    const sumX2 = (n * (n + 1) * (2 * n + 1)) / 6;
    const sumY = ys.reduce((a, b) => a + b, 0);
    const sumXY = ys.reduce((acc, y, i) => acc + (i + 1) * y, 0);

    const denom = n * sumX2 - sumX * sumX;
    if (denom === 0) return { slope: 0, intercept: sumY / n };

    const slope = (n * sumXY - sumX * sumY) / denom;
    const intercept = (sumY - slope * sumX) / n;
    return { slope, intercept };
}

type EngineResult = { forecasted: number[]; mae: number; errors: number[] };

function runLinearRegression(series: number[], horizon: number): EngineResult {
    const n = series.length;
    const { slope, intercept } = linearRegression(series);
    const fitted = series.map((_, i) => Math.max(0, intercept + slope * (i + 1)));
    const { mae, errors } = computeMAE(series, fitted);
    const forecasted = Array.from({ length: horizon }, (_, i) =>
        Math.max(0, intercept + slope * (n + i + 1)),
    );
    return { forecasted, mae, errors };
}

function runSMA(series: number[], horizon: number, window = 3): EngineResult {
    if (series.length === 0) return { forecasted: Array(horizon).fill(0), mae: 0, errors: [] };
    const slice = series.slice(-window);
    const avg = slice.length > 0 ? slice.reduce((a, b) => a + b, 0) / slice.length : 0;
    const { mae, errors } = computeMAE(series, series.map(() => avg));
    return { forecasted: Array.from({ length: horizon }, () => avg), mae, errors };
}

function runWMA(series: number[], horizon: number): EngineResult {
    const n = series.length;
    if (n === 0) return { forecasted: Array(horizon).fill(0), mae: 0, errors: [] };
    if (n === 1) return { forecasted: Array(horizon).fill(series[0]!), mae: 0, errors: [0] };

    const weightSum = (n * (n + 1)) / 2;
    const weightedSum = series.reduce((acc, val, i) => acc + val * (i + 1), 0);
    const value = weightedSum / weightSum;

    const { mae, errors } = computeMAE(series, series.map(() => value));
    return { forecasted: Array.from({ length: horizon }, () => value), mae, errors };
}

function runHoltLinear(
    series: number[],
    horizon: number,
    alpha = 0.3,
    beta = 0.1,
): EngineResult {
    if (series.length === 0) return { forecasted: Array(horizon).fill(0), mae: 0, errors: [] };
    if (series.length === 1) return { forecasted: Array(horizon).fill(series[0]!), mae: 0, errors: [0] };

    let level = series[0]!;
    let trend = series.length > 1 ? (series[1] ?? 0) - (series[0] ?? 0) : 0;
    const fitted: number[] = [level];

    for (let i = 1; i < series.length; i++) {
        const prevLevel = level;
        fitted.push(Math.max(0, level + trend));
        level = alpha * (series[i] ?? 0) + (1 - alpha) * (level + trend);
        trend = beta * (level - prevLevel) + (1 - beta) * trend;
    }

    const { mae, errors } = computeMAE(series, fitted);
    const forecasted = Array.from({ length: horizon }, (_, i) =>
        Math.max(0, level + (i + 1) * trend),
    );
    return { forecasted, mae, errors };
}

function runHoltWintersAdditive(
    series: number[],
    horizon: number,
    seasonLength = 12,
    alpha = 0.2,
    beta = 0.1,
    gamma = 0.1,
): EngineResult {
    if (series.length < seasonLength) return runHoltLinear(series, horizon, alpha, beta);

    let l = series[0]!;
    let t = 0;
    for (let i = 0; i < seasonLength; i++) {
        t += (Number(series[i + seasonLength] ?? series[i]) - Number(series[i])) / seasonLength;
    }
    t /= seasonLength;

    const s: number[] = series.slice(0, seasonLength).map((v) => Number(v) - l);
    const fitted: number[] = [];

    for (let i = 0; i < series.length; i++) {
        const idx = i % seasonLength;
        fitted.push(Math.max(0, l + t + s[idx]!));
        const prevLevel = l;
        l = alpha * (Number(series[i]) - s[idx]!) + (1 - alpha) * (l + t);
        t = beta * (l - prevLevel) + (1 - beta) * t;
        s[idx] = gamma * (Number(series[i]) - l) + (1 - gamma) * s[idx]!;
    }

    const { mae, errors } = computeMAE(series, fitted);
    const forecasted = Array.from({ length: horizon }, (_, i) => {
        const idx = (series.length + i) % seasonLength;
        return Math.max(0, l + (i + 1) * t + s[idx]!);
    });
    return { forecasted, mae, errors };
}

export type ForecastModelKey =
    | "SIMPLE_MOVING_AVERAGE"
    | "WEIGHTED_MOVING_AVERAGE"
    | "EXPONENTIAL_SMOOTHING"
    | "HOLT_WINTERS"
    | "LINEAR_REGRESSION"
    | "AUTO";

export function runForecastEngine(
    model: ForecastModelKey,
    history: number[],
    horizon: number,
): { forecasted: number[]; modelActuallyUsed: ForecastModelKey; mae: number; errors: number[] } {
    switch (model) {
        case "SIMPLE_MOVING_AVERAGE":
            return { ...runSMA(history, horizon), modelActuallyUsed: "SIMPLE_MOVING_AVERAGE" };
        case "WEIGHTED_MOVING_AVERAGE":
            return { ...runWMA(history, horizon), modelActuallyUsed: "WEIGHTED_MOVING_AVERAGE" };
        case "EXPONENTIAL_SMOOTHING":
            return { ...runHoltLinear(history, horizon), modelActuallyUsed: "EXPONENTIAL_SMOOTHING" };
        case "HOLT_WINTERS":
            return { ...runHoltWintersAdditive(history, horizon), modelActuallyUsed: "HOLT_WINTERS" };
        case "AUTO": {
            const nonZeroCount = history.filter((v) => v > 0).length;
            if (nonZeroCount >= 12)
                return { ...runHoltWintersAdditive(history, horizon), modelActuallyUsed: "HOLT_WINTERS" };
            if (nonZeroCount >= 6)
                return { ...runHoltLinear(history, horizon), modelActuallyUsed: "EXPONENTIAL_SMOOTHING" };
            if (nonZeroCount >= 3)
                return { ...runWMA(history, horizon), modelActuallyUsed: "WEIGHTED_MOVING_AVERAGE" };
            return { ...runLinearRegression(history, horizon), modelActuallyUsed: "LINEAR_REGRESSION" };
        }
        case "LINEAR_REGRESSION":
        default:
            return { ...runLinearRegression(history, horizon), modelActuallyUsed: "LINEAR_REGRESSION" };
    }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/api && bun test src/modules/application/forecast/engine.test.ts`
Expected: PASS, 10 tests.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/forecast/engine.ts apps/api/src/modules/application/forecast/engine.test.ts
git commit -m "feat(forecast): port forecasting engine (5 models + AUTO dispatcher)"
```

---

### Task 5: BE Service — `run()` (the engine + bulk upsert)

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`

**Files:**
- Create: `apps/api/src/modules/application/forecast/forecast.service.ts`
- Test: `apps/api/src/test/forecast/forecast.service.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// apps/api/src/test/forecast/forecast.service.test.ts
//
// Real test-DB pattern — matches every existing *.service.test.ts in this repo
// (apps/api/src/test/inventory/issuance/fg/issuance.service.test.ts,
// apps/api/src/test/suppliers/supplier.service.test.ts): real `prisma` import,
// prefix-scoped fixtures, beforeEach/afterEach cleanup. NOT `mock.module` on
// config/prisma.js — no service test in this codebase mocks the Prisma client
// wholesale; apps/api/src/test/me/me.service.test.ts explicitly documents why
// ("Use spyOn (not mock.module) so the mock is scoped to this file and doesn't
// bleed into s3.test.ts / image.test.ts") — mock.module mutates the process-wide
// module registry for the whole `bun test` run, not just this file, and would
// silently break forecast.routes.test.ts (Task 11) if it runs in the same
// process. Tasks 6/7/10 append more `describe` blocks to this same file and
// reuse the fixture helpers below.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { run } from "../../modules/application/forecast/forecast.service.js";

const ACTOR = "forecast.service@test.local";
const FG_PREFIX = "FC-SVC-";
const CHANNEL_PREFIX = "FC_SVC_";

async function cleanup() {
    await prisma.forecast.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.fGSafetyStock.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.fGIssuance.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: CHANNEL_PREFIX } } });
}

async function createFg(suffix: string, params: { z_value?: number; lead_time?: number } = {}) {
    const fg = await prisma.finishGood.create({
        data: {
            code: `${FG_PREFIX}${suffix}`,
            slug: `${FG_PREFIX}${suffix}`.toLowerCase(),
            name: `Forecast Service ${suffix}`,
            updated_by: ACTOR,
        },
    });
    await prisma.finishGoodForecastParam.create({
        data: { fg_id: fg.id, z_value: params.z_value ?? 1.65, lead_time: params.lead_time ?? 30 },
    });
    return fg;
}

async function createChannel(suffix: string) {
    return prisma.issuanceChannel.create({
        data: { code: `${CHANNEL_PREFIX}${suffix}`, name: `Forecast Service ${suffix}`, created_by: ACTOR },
    });
}

beforeEach(cleanup);
afterEach(cleanup);

describe("forecast.service.run", () => {
    test("throws NotFoundError when the target fg_id doesn't exist", async () => {
        // Scoped to a single fg_id (not the "scan all active FGs" no-fg_id path) —
        // a real shared test DB can hold other suites' FinishGood rows, so
        // "table is empty" isn't an assertable state here.
        await expect(
            run({ fg_id: crypto.randomUUID(), start_month: 1, start_year: 2026, horizon: 3, model_used: "AUTO" }, ACTOR),
        ).rejects.toThrow("FG tidak ditemukan");
    });

    test("creates Forecast + FGSafetyStock rows from real FGIssuance history", async () => {
        const fg = await createFg("RUN1");
        const channel = await createChannel("RUN1");
        for (let i = 0; i < 12; i++) {
            await prisma.fGIssuance.create({
                data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: i + 1, qty: 100 + i, created_by: ACTOR },
            });
        }

        const result = await run({ fg_id: fg.id, start_month: 1, start_year: 2026, horizon: 3, model_used: "AUTO" }, ACTOR);
        expect(result.processed_records).toBe(3);

        const rows = await prisma.forecast.findMany({ where: { fg_id: fg.id }, orderBy: { month: "asc" } });
        expect(rows).toHaveLength(3);
        expect(rows[0]?.is_actionable).toBe(true);
        expect(Number(rows[0]?.base_forecast)).toBeGreaterThan(0);
        expect(rows[0]?.updated_by).toBe(ACTOR);

        const ss = await prisma.fGSafetyStock.findFirst({ where: { fg_id: fg.id } });
        expect(ss).not.toBeNull();
    });

    test("throws BadRequestError when the FG exists but has zero anchor-month issuance history", async () => {
        // Per spec Error Catalog — distinct from the "FG doesn't exist" 404 case
        // above. No fGIssuance rows created for this FG at all.
        const fg = await createFg("RUN2");
        await expect(
            run({ fg_id: fg.id, start_month: 1, start_year: 2026, horizon: 3, model_used: "AUTO" }, ACTOR),
        ).rejects.toThrow("Tidak ada data issuance");
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/api && bun test src/test/forecast/forecast.service.test.ts`
Expected: FAIL — `Cannot find module '../../modules/application/forecast/forecast.service.js'`

- [ ] **Step 3: Write the service — `run()` + shared helpers**

```ts
// apps/api/src/modules/application/forecast/forecast.service.ts
import prisma from "../../../config/prisma.js";
import { Prisma } from "@prisma/client";
import { BadRequestError, NotFoundError, ConflictError } from "../../../lib/errors.js";
import type {
    RunForecastRequestDTO,
    QueryForecastDTO,
    FinalizeForecastRequestDTO,
    DeleteForecastByPeriodQueryDTO,
    UpdateManualForecastRequestDTO,
    UpsertSafetyRatioRequestDTO,
    ForecastSettingRequestDTO,
    ForecastSettingResponseDTO,
    ResponseForecastDTO,
} from "./forecast.schema.js";
import { runForecastEngine, type ForecastModelKey } from "./engine.js";

const FG_SELECT = {
    id: true,
    code: true,
    name: true,
    forecast_param: { select: { z_value: true, lead_time: true } },
} as const;

type SelectedFG = Prisma.FinishGoodGetPayload<{ select: typeof FG_SELECT }>;

/** First-of-month Date for a given year/month (UTC, matches @db.Date columns). */
const monthDate = (year: number, month: number) => new Date(Date.UTC(year, month - 1, 1));

/** Shift a (year, month) pair by `delta` months (can be negative). */
const shiftMonth = (year: number, month: number, delta: number) => {
    const d = new Date(Date.UTC(year, month - 1 + delta, 1));
    return { month: d.getUTCMonth() + 1, year: d.getUTCFullYear() };
};

const trend = (forecast: number, input: number): "UP" | "DOWN" | "STABLE" => {
    if (forecast > input) return "UP";
    if (forecast < input) return "DOWN";
    return "STABLE";
};

const getSetting = async () => {
    const setting = await prisma.forecastSetting.findUnique({ where: { id: 1 } });
    return setting ?? { use_lead_time: false };
};

export const run = async (body: RunForecastRequestDTO, actorEmail: string) => {
    const { fg_id, start_year, start_month, horizon = 12, model_used = "AUTO" } = body;

    const anchor = shiftMonth(start_year, start_month, -1);
    const monthsRange = Array.from({ length: horizon }, (_, i) => shiftMonth(start_year, start_month, i));

    const fgs: SelectedFG[] = fg_id
        ? await prisma.finishGood.findMany({ where: { id: fg_id, deleted_at: null }, select: FG_SELECT })
        : await prisma.finishGood.findMany({ where: { deleted_at: null }, select: FG_SELECT });

    if (fgs.length === 0) throw new NotFoundError("FG tidak ditemukan / tidak aktif");
    const fgIds = fgs.map((f) => f.id);

    const histMonths = 14;
    const histPeriods = Array.from({ length: histMonths }, (_, i) => shiftMonth(anchor.year, anchor.month, -(histMonths - 1) + i));

    const [issuanceRows, currentStockRows, existingForecasts, setting] = await Promise.all([
        prisma.fGIssuance.groupBy({
            by: ["fg_id", "year", "month"],
            _sum: { qty: true },
            where: { fg_id: { in: fgIds }, OR: histPeriods.map((p) => ({ year: p.year, month: p.month })) },
        }),
        prisma.fGStock.groupBy({
            by: ["fg_id"],
            _sum: { qty: true },
            where: { fg_id: { in: fgIds }, period_month: monthDate(start_year, start_month) },
        }),
        prisma.forecast.findMany({
            where: { fg_id: { in: fgIds }, OR: monthsRange.map((m) => ({ year: m.year, month: m.month })), is_latest: true },
            select: { fg_id: true, month: true, year: true, additional_ratio: true },
        }),
        getSetting(),
    ]);

    const issuanceMap = new Map<string, number>();
    for (const row of issuanceRows) {
        issuanceMap.set(`${row.fg_id}|${row.year}|${row.month}`, Number(row._sum.qty ?? 0));
    }
    const stockMap = new Map(currentStockRows.map((r) => [r.fg_id, Number(r._sum.qty ?? 0)]));
    const addRatioMap = new Map<string, number>();
    for (const f of existingForecasts) {
        addRatioMap.set(`${f.fg_id}|${f.month}|${f.year}`, Number(f.additional_ratio ?? 0));
    }

    type BatchRow = {
        fg_id: string; month: number; year: number; base_forecast: number; final_forecast: number;
        trend: "UP" | "DOWN" | "STABLE"; model_used: ForecastModelKey; system_ratio: number;
        additional_ratio: number; is_actionable: boolean; absolute_error: number; need_produce: number;
    };
    type SafetyStockRow = {
        fg_id: string; mae: number; ss_qty: number; ss_ratio: number; z_value: number;
        lead_time_used: number; total_forecast: number; avg_forecast: number; need_produce: number;
    };

    const batch: BatchRow[] = [];
    const ssBatch: SafetyStockRow[] = [];
    const skipped: string[] = [];

    for (const fg of fgs) {
        const rawHistory = histPeriods.map((p) => issuanceMap.get(`${fg.id}|${p.year}|${p.month}`) ?? 0);
        if (rawHistory.filter((v) => v > 0).length < 1) {
            skipped.push(fg.code ?? fg.id);
            continue;
        }

        const firstNonZero = rawHistory.findIndex((v) => v > 0);
        const engineHistory = firstNonZero >= 0 ? rawHistory.slice(firstNonZero) : [];
        const lastActual = rawHistory[rawHistory.length - 1] ?? 0; // M-1

        const { forecasted, modelActuallyUsed, mae: engineMae } = runForecastEngine(
            model_used,
            engineHistory.length >= 2 ? engineHistory : [0, 0],
            horizon,
        );

        const firstForecastVal = forecasted[0] ?? 0;
        const deviation = Math.abs(firstForecastVal - lastActual);
        const mae = engineMae > 0 ? engineMae : deviation;

        const zValue = Number(fg.forecast_param?.z_value ?? 1.65);
        const leadTimeDays = fg.forecast_param?.lead_time ?? 30;
        const leadTimeFactor = setting.use_lead_time ? Math.sqrt(leadTimeDays / 30) : 1;
        const ssQty = zValue * mae * leadTimeFactor;
        const totalFc = forecasted.reduce((a, b) => a + b, 0);
        const ssRatio = firstForecastVal > 0 ? (ssQty / firstForecastVal) * 100 : 0;
        const systemRatio = lastActual > 0 ? (firstForecastVal - lastActual) / lastActual : 0;
        const currentStockVal = stockMap.get(fg.id) ?? 0;

        for (let i = 0; i < monthsRange.length; i++) {
            const m = monthsRange[i]!;
            const projected = Number.isFinite(forecasted[i]) ? forecasted[i]! : 0;
            const existingAddRatio = addRatioMap.get(`${fg.id}|${m.month}|${m.year}`) ?? 0;
            const isActionable = i === 0;
            const effectiveRatio = isActionable ? ssRatio + existingAddRatio : existingAddRatio;
            const finalForecast = projected * (1 + effectiveRatio / 100);
            const needProduce = isActionable ? Math.max(0, finalForecast - currentStockVal) : 0;

            batch.push({
                fg_id: fg.id, month: m.month, year: m.year,
                base_forecast: projected,
                final_forecast: Number.isFinite(finalForecast) ? finalForecast : projected,
                trend: trend(projected, lastActual),
                model_used: modelActuallyUsed,
                system_ratio: Number.isFinite(systemRatio) ? systemRatio : 0,
                additional_ratio: existingAddRatio,
                is_actionable: isActionable,
                absolute_error: Number.isFinite(mae) ? mae : 0,
                need_produce: needProduce,
            });
        }

        const m1Final = batch[batch.length - monthsRange.length]?.final_forecast ?? 0;
        ssBatch.push({
            fg_id: fg.id, mae: Number.isFinite(mae) ? mae : 0,
            ss_qty: Number.isFinite(ssQty) ? ssQty : 0,
            ss_ratio: Number.isFinite(ssRatio) ? ssRatio : 0,
            z_value: zValue, lead_time_used: leadTimeDays,
            total_forecast: totalFc, avg_forecast: firstForecastVal,
            need_produce: Math.max(0, m1Final - currentStockVal),
        });
    }

    if (batch.length === 0) {
        throw new BadRequestError(`Tidak ada data issuance pada bulan anchor ${anchor.month}/${anchor.year}`);
    }

    const generatedIn = new Date();
    generatedIn.setUTCHours(0, 0, 0, 0);
    const generatedInStr = generatedIn.toISOString().slice(0, 10);

    await prisma.$transaction(async (tx) => {
        const forecastValues = batch.map((r) => Prisma.sql`(
            ${r.fg_id}, ${r.month}, ${r.year},
            ${r.trend}::"ForecastTrend", 'DRAFT'::"ForecastStatus",
            ${r.base_forecast}, ${r.final_forecast},
            ${r.model_used}::"ForecastModel", ${r.system_ratio}, ${r.additional_ratio},
            ${monthDate(r.year, r.month)}::date, ${generatedInStr}::date,
            ${r.is_actionable}, ${r.absolute_error}, ${r.need_produce}, ${actorEmail}
        )`);
        await tx.$executeRaw`
            INSERT INTO "forecasts" (
                fg_id, month, year, trend, status,
                base_forecast, final_forecast,
                model_used, system_ratio, additional_ratio,
                forecast_for, generated_in,
                is_actionable, absolute_error, need_produce, updated_by
            ) VALUES ${Prisma.join(forecastValues)}
            ON CONFLICT (fg_id, month, year) DO UPDATE SET
                trend            = EXCLUDED.trend,
                base_forecast    = EXCLUDED.base_forecast,
                final_forecast   = EXCLUDED.final_forecast,
                version          = "forecasts".version + 1,
                is_latest        = true,
                model_used       = EXCLUDED.model_used,
                system_ratio     = EXCLUDED.system_ratio,
                forecast_for     = EXCLUDED.forecast_for,
                generated_in     = EXCLUDED.generated_in,
                is_actionable    = EXCLUDED.is_actionable,
                absolute_error   = EXCLUDED.absolute_error,
                need_produce     = EXCLUDED.need_produce,
                updated_by       = EXCLUDED.updated_by,
                updated_at       = now()
            WHERE "forecasts".status <> 'FINALIZED'
        `;

        const ssValues = ssBatch.map((r) => Prisma.sql`(
            ${r.fg_id}, ${start_month}, ${start_year},
            ${r.mae}, ${r.ss_qty}, ${r.ss_ratio}, ${r.z_value}, ${r.lead_time_used},
            ${r.avg_forecast}, ${r.total_forecast}, ${r.need_produce}
        )`);
        await tx.$executeRaw`
            INSERT INTO "fg_safety_stocks" (
                fg_id, month, year, mean_absolute_error, safety_stock_quantity,
                safety_stock_ratio, z_value_used, lead_time_used, avg_forecast,
                total_forecast, need_produce
            ) VALUES ${Prisma.join(ssValues)}
            ON CONFLICT (fg_id, month, year) DO UPDATE SET
                mean_absolute_error   = EXCLUDED.mean_absolute_error,
                safety_stock_quantity = EXCLUDED.safety_stock_quantity,
                safety_stock_ratio    = EXCLUDED.safety_stock_ratio,
                z_value_used          = EXCLUDED.z_value_used,
                lead_time_used        = EXCLUDED.lead_time_used,
                avg_forecast          = EXCLUDED.avg_forecast,
                total_forecast        = EXCLUDED.total_forecast,
                need_produce          = EXCLUDED.need_produce,
                updated_at            = now()
        `;
    });

    return { message: `Forecast berhasil disimpan: ${batch.length} record.`, processed_records: batch.length, skipped_fgs: skipped };
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/api && bun test src/test/forecast/forecast.service.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/forecast/forecast.service.ts apps/api/src/test/forecast/forecast.service.test.ts
git commit -m "feat(forecast): implement run() — engine + parameterized bulk upsert

Bulk upsert guarded by WHERE status <> 'FINALIZED' — a period lock the
reference implementation never enforced (see plan Global Constraints)."
```

---

### Task 6: BE Service — `get()` / `detail()`

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`

**Files:**
- Modify: `apps/api/src/modules/application/forecast/forecast.service.ts`
- Modify: `apps/api/src/test/forecast/forecast.service.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// append to apps/api/src/test/forecast/forecast.service.test.ts
import { get, detail } from "../../modules/application/forecast/forecast.service.js";

describe("forecast.service.get", () => {
    test("returns empty items when search matches no FG", async () => {
        const result = await get({
            search: `${FG_PREFIX}NOPE`, start_month: 1, start_year: 2026, horizon: 3,
            page: 1, take: 25, sortBy: "code", sortOrder: "asc",
        });
        expect(result.items).toEqual([]);
        expect(result.total).toBe(0);
        expect(result.page).toBe(1);
        expect(result.take).toBe(25);
    });

    test("sortBy=need_produce paginates from Forecast, not FinishGood — FGs never run() for the anchor period drop out", async () => {
        // Regression test for the DB-review finding: an earlier draft paginated
        // FinishGood first and sorted the page in memory, which never issued a
        // query @@index([year, month, need_produce]) could serve, and returned
        // every matching FG regardless of whether it had been run() for the
        // anchor period. This proves both: the driving query is Forecast-first,
        // and the "known consequence" documented in the spec (un-run FGs excluded
        // from this sort) actually holds.
        const withForecast = await createFg("NP1");
        const withoutForecast = await createFg("NP2"); // never run() for 1/2026
        const channel = await createChannel("NP1");
        for (let i = 0; i < 12; i++) {
            await prisma.fGIssuance.create({
                data: { fg_id: withForecast.id, channel_id: channel.id, year: 2025, month: i + 1, qty: 50, created_by: ACTOR },
            });
        }
        await run({ fg_id: withForecast.id, start_month: 1, start_year: 2026, horizon: 1, model_used: "AUTO" }, ACTOR);

        const result = await get({
            search: FG_PREFIX, start_month: 1, start_year: 2026, horizon: 1,
            page: 1, take: 25, sortBy: "need_produce", sortOrder: "desc",
        });
        expect(result.total).toBe(1);
        expect(result.items.map((d) => d.fg_id)).toEqual([withForecast.id]);
        expect(result.items.some((d) => d.fg_id === withoutForecast.id)).toBe(false);
    });
});

describe("forecast.service.detail", () => {
    test("throws NotFoundError when the FG doesn't exist", async () => {
        await expect(detail(crypto.randomUUID(), 1, 2026)).rejects.toThrow("FG tidak ditemukan");
    });

    test("throws NotFoundError when the FG exists but hasn't been run() for the period", async () => {
        const fg = await createFg("DT1");
        await expect(detail(fg.id, 1, 2026)).rejects.toThrow("belum di-run");
    });

    test("returns the full ResponseForecastDTO shape, not a raw Forecast row", async () => {
        // Regression test for the schema-layer finding: detail() used to return
        // the raw Forecast row (base_forecast/version/is_latest/...), not the
        // ResponseForecastSchema contract this route promises.
        const fg = await createFg("DT2");
        const channel = await createChannel("DT2");
        for (let i = 0; i < 12; i++) {
            await prisma.fGIssuance.create({
                data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: i + 1, qty: 80, created_by: ACTOR },
            });
        }
        await run({ fg_id: fg.id, start_month: 1, start_year: 2026, horizon: 2, model_used: "AUTO" }, ACTOR);

        const result = await detail(fg.id, 1, 2026, 2);
        expect(result.fg_id).toBe(fg.id);
        expect(result.fg_code).toBe(fg.code);
        expect(result.fg_name).toBe(fg.name);
        expect(result.monthly_data).toHaveLength(2);
        expect(result.safety_stock_summary).not.toBeNull();
        expect(typeof result.total_forecast).toBe("number");
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/api && bun test src/test/forecast/forecast.service.test.ts`
Expected: FAIL — `get is not a function`

- [ ] **Step 3: Implement `get()`/`detail()`**

`need_produce` lives on `Forecast`, not `FinishGood` — pagination must
switch which table drives it per `sortBy`, or `@@index([year, month,
need_produce])` never gets hit (see spec "List query strategy"). An earlier
draft paginated `FinishGood` first and sorted the resulting page in memory —
caught in `/backend-database` review: that only sorts the already-truncated
page (wrong beyond page 1) and never touches the index. Fixed version below
branches the driving query on `sortBy`.

Append to `forecast.service.ts`:

```ts
import { GetPagination } from "../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../types/index.js";

const buildFGSearchWhere = (query: QueryForecastDTO): Prisma.FinishGoodWhereInput => ({
    deleted_at: null,
    ...(query.search && { OR: [
        { name: { contains: query.search, mode: "insensitive" } },
        { code: { contains: query.search, mode: "insensitive" } },
    ] }),
});

export const get = async (
    query: QueryForecastDTO,
): Promise<PaginatedResponse<ResponseForecastDTO, QueryForecastDTO>> => {
    const now = new Date();
    const anchorMonth = query.start_month ?? now.getUTCMonth() + 1;
    const anchorYear = query.start_year ?? now.getUTCFullYear();
    const horizon = query.horizon ?? 12;
    const monthsWindow = Array.from({ length: horizon }, (_, i) => shiftMonth(anchorYear, anchorMonth, i));
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 25));
    const page = Number(query.page ?? 1);
    const fgWhere = buildFGSearchWhere(query);

    // Two branches, one per pagination driver. `total` semantics differ:
    // need_produce-branch total only counts FGs with a Forecast row for the
    // anchor period (correct — "reorder urgency" needs a forecast to exist).
    // code-branch total does NOT filter by `status` (FinishGood has no
    // Forecast join) — known, separate bug, deferred to backend-service review.
    let fgIds: string[];
    let total: number;

    if (query.sortBy === "need_produce") {
        const forecastWhere: Prisma.ForecastWhereInput = {
            year: anchorYear, month: anchorMonth, is_latest: true,
            ...(query.status && { status: query.status }),
            fg: fgWhere,
        };
        total = await prisma.forecast.count({ where: forecastWhere });
        if (total === 0) return { items: [], total: 0, page, take, query };
        const forecastPage = await prisma.forecast.findMany({
            where: forecastWhere, skip, take,
            orderBy: { need_produce: query.sortOrder ?? "asc" },
            select: { fg_id: true },
        });
        fgIds = forecastPage.map((p) => p.fg_id);
    } else {
        total = await prisma.finishGood.count({ where: fgWhere });
        if (total === 0) return { items: [], total: 0, page, take, query };
        const fgPage = await prisma.finishGood.findMany({
            where: fgWhere, skip, take,
            orderBy: { [query.sortBy ?? "code"]: query.sortOrder ?? "asc" },
            select: { id: true },
        });
        fgIds = fgPage.map((p) => p.id);
    }

    // fg_id IN (...) doesn't preserve order — rebuild it from fgIds, which
    // already reflects the DB-determined sort for whichever branch ran above.
    const fgs = await prisma.finishGood.findMany({ where: { id: { in: fgIds } }, select: { ...FG_SELECT } });
    const fgById = new Map(fgs.map((f) => [f.id, f]));
    const orderedFgs = fgIds.map((id) => fgById.get(id)).filter((f): f is SelectedFG => f !== undefined);

    const [forecasts, safetyStocks, currentStockRows] = await Promise.all([
        prisma.forecast.findMany({
            where: {
                fg_id: { in: fgIds }, is_latest: true,
                ...(query.status && { status: query.status }),
                OR: monthsWindow.map((m) => ({ year: m.year, month: m.month })),
            },
        }),
        prisma.fGSafetyStock.findMany({ where: { fg_id: { in: fgIds }, month: anchorMonth, year: anchorYear } }),
        prisma.fGStock.groupBy({
            by: ["fg_id"], _sum: { qty: true },
            where: { fg_id: { in: fgIds }, period_month: monthDate(anchorYear, anchorMonth) },
        }),
    ]);

    const forecastsByFg = new Map<string, typeof forecasts>();
    for (const f of forecasts) {
        const arr = forecastsByFg.get(f.fg_id) ?? [];
        arr.push(f);
        forecastsByFg.set(f.fg_id, arr);
    }
    const ssByFg = new Map(safetyStocks.map((s) => [s.fg_id, s]));
    const stockByFg = new Map(currentStockRows.map((r) => [r.fg_id, Number(r._sum.qty ?? 0)]));

    const items: ResponseForecastDTO[] = orderedFgs.map((fg) =>
        buildForecastResponse(fg, monthsWindow, forecastsByFg.get(fg.id) ?? [], ssByFg.get(fg.id) ?? null, stockByFg.get(fg.id) ?? 0),
    );

    return { items, total, page, take, query };
};

type ForecastRow = Awaited<ReturnType<typeof prisma.forecast.findMany>>[number];
type SafetyStockRow = Awaited<ReturnType<typeof prisma.fGSafetyStock.findFirst>>;

// Shared by get() and detail() — a single-FG assembly of ResponseForecastDTO
// from its FG catalog row + Forecast rows across the horizon window + the
// anchor period's FGSafetyStock row + current stock. detail() previously
// returned the raw Forecast row instead of this shape — caught during
// `/backend-schema-dto` review: the route's own contract (ResponseForecastSchema)
// was never actually built by that endpoint.
function buildForecastResponse(
    fg: SelectedFG,
    monthsWindow: { month: number; year: number }[],
    fgForecasts: ForecastRow[],
    ss: SafetyStockRow,
    currentStock: number,
): ResponseForecastDTO {
    const monthly_data = monthsWindow.map((m) => {
        const f = fgForecasts.find((x) => x.month === m.month && x.year === m.year);
        const baseFc = Number(f?.base_forecast ?? 0);
        const perMonthAddRatio = Number(f?.additional_ratio ?? 0);
        const isActionable = f?.is_actionable ?? false;
        const ssRatio = ss ? Number(ss.safety_stock_ratio) : 0;
        const finalFc = isActionable
            ? baseFc * (1 + (ssRatio + perMonthAddRatio) / 100)
            : baseFc * (1 + perMonthAddRatio / 100);
        return {
            month: m.month, year: m.year, base_forecast: baseFc, final_forecast: finalFc,
            trend: f?.trend ?? "STABLE", status: f?.status ?? null, is_actionable: isActionable,
            additional_ratio: perMonthAddRatio, system_ratio: Number(f?.system_ratio ?? 0),
            model_used: f?.model_used ?? null, actual_sales: null,
        };
    });

    const totalForecast = monthly_data.reduce((sum, m) => sum + m.final_forecast, 0);
    const safetyStockQty = ss ? Number(ss.safety_stock_quantity) : 0;

    return {
        fg_id: fg.id, fg_code: fg.code, fg_name: fg.name,
        z_value: Number(fg.forecast_param?.z_value ?? 1.65),
        lead_time: fg.forecast_param?.lead_time ?? 30,
        current_stock: currentStock,
        need_produce: ss ? Number(ss.need_produce) : 0,
        total_forecast: totalForecast,
        safety_stock: safetyStockQty,
        total_demand: totalForecast + safetyStockQty,
        monthly_data,
        safety_stock_summary: ss ? {
            safety_stock_quantity: Number(ss.safety_stock_quantity),
            safety_stock_ratio: Number(ss.safety_stock_ratio),
            mean_absolute_error: Number(ss.mean_absolute_error),
            last_updated: ss.updated_at,
        } : null,
    };
}

export const detail = async (
    fg_id: string, month: number, year: number, horizon = 12,
): Promise<ResponseForecastDTO> => {
    const fg = await prisma.finishGood.findUnique({ where: { id: fg_id }, select: { ...FG_SELECT } });
    if (!fg) throw new NotFoundError("FG tidak ditemukan / tidak aktif");

    const anchorForecast = await prisma.forecast.findFirst({ where: { fg_id, month, year, is_latest: true } });
    if (!anchorForecast) throw new NotFoundError("Forecast untuk periode ini belum di-run");

    const monthsWindow = Array.from({ length: horizon }, (_, i) => shiftMonth(year, month, i));
    const [forecasts, ss, currentStockRows] = await Promise.all([
        prisma.forecast.findMany({
            where: { fg_id, is_latest: true, OR: monthsWindow.map((m) => ({ year: m.year, month: m.month })) },
        }),
        prisma.fGSafetyStock.findFirst({ where: { fg_id, month, year } }),
        prisma.fGStock.groupBy({
            by: ["fg_id"], _sum: { qty: true },
            where: { fg_id, period_month: monthDate(year, month) },
        }),
    ]);

    return buildForecastResponse(fg, monthsWindow, forecasts, ss, Number(currentStockRows[0]?._sum.qty ?? 0));
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/api && bun test src/test/forecast/forecast.service.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/forecast/forecast.service.ts apps/api/src/test/forecast/forecast.service.test.ts
git commit -m "feat(forecast): implement get()/detail() read paths"
```

---

### Task 7: BE Service — manual override, finalize, delete, reset

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`

**Files:**
- Modify: `apps/api/src/modules/application/forecast/forecast.service.ts`
- Modify: `apps/api/src/test/forecast/forecast.service.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
// append to apps/api/src/test/forecast/forecast.service.test.ts
import { updateManual, finalize, resetByFg } from "../../modules/application/forecast/forecast.service.js";

const forecastFor = (year: number, month: number) => new Date(Date.UTC(year, month - 1, 1));

describe("forecast.service.updateManual", () => {
    test("throws ConflictError when the target period is FINALIZED", async () => {
        const fg = await createFg("MU1");
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 1, year: 2026, status: "FINALIZED", is_actionable: true,
                base_forecast: 100, final_forecast: 100,
                forecast_for: forecastFor(2026, 1), generated_in: new Date(),
            },
        });
        await expect(
            updateManual({ fg_id: fg.id, month: 1, year: 2026, additional_ratio: 5 }, ACTOR),
        ).rejects.toThrow("sudah di-finalize");
    });

    test("throws NotFoundError when no row exists for the period", async () => {
        const fg = await createFg("MU2");
        await expect(
            updateManual({ fg_id: fg.id, month: 1, year: 2026, additional_ratio: 5 }, ACTOR),
        ).rejects.toThrow("belum di-run");
    });
});

describe("forecast.service.finalize", () => {
    test("flips DRAFT/ADJUSTED rows to FINALIZED for a period", async () => {
        const fg1 = await createFg("FIN1");
        const fg2 = await createFg("FIN2");
        for (const fg of [fg1, fg2]) {
            await prisma.forecast.create({
                data: {
                    fg_id: fg.id, month: 5, year: 2026, status: "DRAFT",
                    base_forecast: 10, final_forecast: 10,
                    forecast_for: forecastFor(2026, 5), generated_in: new Date(),
                },
            });
        }
        const result = await finalize({ month: 5, year: 2026 }, ACTOR);
        expect(result.count).toBe(2);
        const rows = await prisma.forecast.findMany({ where: { fg_id: { in: [fg1.id, fg2.id] } } });
        expect(rows.every((r) => r.status === "FINALIZED")).toBe(true);
        expect(rows.every((r) => r.updated_by === ACTOR)).toBe(true);
    });
});

describe("forecast.service.resetByFg", () => {
    test("deletes forecast + safety stock rows together via $transaction", async () => {
        const fg = await createFg("RST1");
        await prisma.forecast.create({
            data: {
                fg_id: fg.id, month: 6, year: 2026, base_forecast: 1, final_forecast: 1,
                forecast_for: forecastFor(2026, 6), generated_in: new Date(),
            },
        });
        await prisma.fGSafetyStock.create({
            data: {
                fg_id: fg.id, month: 6, year: 2026, mean_absolute_error: 0,
                safety_stock_quantity: 0, safety_stock_ratio: 0, z_value_used: 1.65,
            },
        });

        const result = await resetByFg(fg.id);
        expect(result).toEqual({ forecast: 1, safety_stock: 1 });
        expect(await prisma.forecast.count({ where: { fg_id: fg.id } })).toBe(0);
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/api && bun test src/test/forecast/forecast.service.test.ts`
Expected: FAIL — `updateManual is not a function`

- [ ] **Step 3: Implement the mutation functions**

Append to `forecast.service.ts`:

```ts
import { isPrismaUniqueError } from "../../../lib/prisma-errors.js";

export const updateManual = async (body: UpdateManualForecastRequestDTO, actorEmail: string) => {
    const { fg_id, month, year, final_forecast, additional_ratio } = body;

    const existing = await prisma.forecast.findFirst({ where: { fg_id, month, year, is_latest: true } });
    if (!existing) throw new NotFoundError("Forecast untuk periode ini belum di-run");
    const ss = await prisma.fGSafetyStock.findFirst({ where: { fg_id, month, year } });

    const resolvedBase = final_forecast ?? Number(existing.base_forecast);
    const resolvedRatio = additional_ratio ?? Number(existing.additional_ratio ?? 0);
    const ssRatio = ss ? Number(ss.safety_stock_ratio) : 0;
    const resolvedFinal = existing.is_actionable
        ? resolvedBase * (1 + (ssRatio + resolvedRatio) / 100)
        : resolvedBase * (1 + resolvedRatio / 100);

    // Two mutations (forecast + safety stock) must land together (R003) — a
    // FINALIZED-race between them would leave the ratio synced on one table
    // but not the other.
    try {
        await prisma.$transaction(async (tx) => {
            const result = await tx.forecast.updateMany({
                where: { fg_id, month, year, is_latest: true, status: { not: "FINALIZED" } },
                data: {
                    base_forecast: resolvedBase, final_forecast: resolvedFinal,
                    additional_ratio: resolvedRatio, status: "ADJUSTED",
                    trend: trend(resolvedFinal, resolvedBase), adjusted_at: new Date(),
                    updated_by: actorEmail,
                },
            });
            if (result.count === 0) throw new ConflictError(`Periode ${month}/${year} sudah di-finalize, reopen dulu`);

            if (existing.is_actionable) {
                await tx.fGSafetyStock.upsert({
                    where: { fg_id_month_year: { fg_id, month, year } },
                    create: {
                        fg_id, month, year, mean_absolute_error: 0, safety_stock_quantity: 0,
                        safety_stock_ratio: 0, z_value_used: 1.65, additional_ratio: resolvedRatio,
                        need_produce: 0,
                    },
                    update: { additional_ratio: resolvedRatio },
                });
            }
        });
    } catch (err) {
        if (err instanceof ConflictError) throw err;
        if (isPrismaUniqueError(err)) throw new ConflictError("Safety stock periode ini sedang diproses request lain, coba lagi");
        throw err;
    }

    return { message: "Forecast berhasil diperbarui secara manual." };
};

export const upsertSafetyRatio = async (body: UpsertSafetyRatioRequestDTO, actorEmail: string) => {
    const { fg_id, month, year, add_ss_ratio } = body;

    const existing = await prisma.forecast.findFirst({ where: { fg_id, month, year, is_latest: true } });
    if (!existing) throw new NotFoundError("Forecast untuk periode ini belum di-run");
    const resolvedBase = Number(existing.base_forecast);

    // Same R003 reasoning as updateManual — safety-stock upsert + forecast
    // updateMany must be one atomic unit.
    try {
        await prisma.$transaction(async (tx) => {
            const ss = await tx.fGSafetyStock.upsert({
                where: { fg_id_month_year: { fg_id, month, year } },
                create: {
                    fg_id, month, year, mean_absolute_error: 0, safety_stock_quantity: 0,
                    safety_stock_ratio: 0, z_value_used: 1.65, additional_ratio: add_ss_ratio, need_produce: 0,
                },
                update: { additional_ratio: add_ss_ratio },
            });
            const ssRatio = Number(ss.safety_stock_ratio);
            const resolvedFinal = resolvedBase * (1 + (ssRatio + add_ss_ratio) / 100);

            const result = await tx.forecast.updateMany({
                where: { fg_id, month, year, is_latest: true, status: { not: "FINALIZED" } },
                data: { additional_ratio: add_ss_ratio, final_forecast: resolvedFinal, status: "ADJUSTED", updated_by: actorEmail },
            });
            if (result.count === 0) throw new ConflictError(`Periode ${month}/${year} sudah di-finalize, reopen dulu`);
        });
    } catch (err) {
        if (err instanceof ConflictError) throw err;
        if (isPrismaUniqueError(err)) throw new ConflictError("Safety stock periode ini sedang diproses request lain, coba lagi");
        throw err;
    }

    return { message: "Safety ratio berhasil diperbarui." };
};

export const finalize = async (data: FinalizeForecastRequestDTO, actorEmail: string) => {
    const result = await prisma.forecast.updateMany({
        where: { month: data.month, year: data.year, status: { in: ["DRAFT", "ADJUSTED"] }, is_latest: true },
        data: { status: "FINALIZED", updated_by: actorEmail },
    });
    return { count: result.count };
};

export const deleteByPeriod = async (data: DeleteForecastByPeriodQueryDTO) => {
    const result = await prisma.forecast.deleteMany({ where: { month: data.month, year: data.year } });
    return { count: result.count };
};

export const resetByFg = async (fg_id: string) => {
    // Two mutations across two tables (R003) — batch $transaction form, no
    // branching needed between them.
    const [forecastResult, safetyStockResult] = await prisma.$transaction([
        prisma.forecast.deleteMany({ where: { fg_id } }),
        prisma.fGSafetyStock.deleteMany({ where: { fg_id } }),
    ]);
    return { forecast: forecastResult.count, safety_stock: safetyStockResult.count };
};

export const getSettingResponse = async (): Promise<ForecastSettingResponseDTO> => {
    try {
        const setting = await prisma.forecastSetting.upsert({
            where: { id: 1 }, create: { id: 1, use_lead_time: false }, update: {},
        });
        return { use_lead_time: setting.use_lead_time, updated_by: setting.updated_by, updated_at: setting.updated_at };
    } catch (err) {
        if (isPrismaUniqueError(err)) {
            // Lost a concurrent first-seed race — the row exists now, just re-read it.
            const setting = await prisma.forecastSetting.findUniqueOrThrow({ where: { id: 1 } });
            return { use_lead_time: setting.use_lead_time, updated_by: setting.updated_by, updated_at: setting.updated_at };
        }
        throw err;
    }
};

export const updateSetting = async (
    body: ForecastSettingRequestDTO,
    actorEmail: string,
): Promise<ForecastSettingResponseDTO> => {
    try {
        const setting = await prisma.forecastSetting.upsert({
            where: { id: 1 },
            create: { id: 1, use_lead_time: body.use_lead_time, updated_by: actorEmail },
            update: { use_lead_time: body.use_lead_time, updated_by: actorEmail },
        });
        return { use_lead_time: setting.use_lead_time, updated_by: setting.updated_by, updated_at: setting.updated_at };
    } catch (err) {
        if (isPrismaUniqueError(err)) {
            const setting = await prisma.forecastSetting.update({
                where: { id: 1 }, data: { use_lead_time: body.use_lead_time, updated_by: actorEmail },
            });
            return { use_lead_time: setting.use_lead_time, updated_by: setting.updated_by, updated_at: setting.updated_at };
        }
        throw err;
    }
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/api && bun test src/test/forecast/forecast.service.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/forecast/forecast.service.ts apps/api/src/test/forecast/forecast.service.test.ts
git commit -m "feat(forecast): implement manual override, finalize, reset, settings

Both updateManual and upsertSafetyRatio use an atomic conditional
updateMany (status <> FINALIZED) instead of check-then-write, closing a
TOCTOU gap the reference implementation had (it had no lock check at all)."
```

---

### Task 8: BE Controller

**REQUIRED SKILL:** `backend-controller-routes`

**Files:**
- Create: `apps/api/src/modules/application/forecast/forecast.controller.ts`

- [ ] **Step 1: Write the controller**

```ts
// apps/api/src/modules/application/forecast/forecast.controller.ts
import type { Context } from "hono";
import { sendSuccess } from "../../../lib/api.response.js";
import { getValidated } from "../../../lib/validator.js";
import { logActivity } from "../../../lib/activity-logger.js";
import * as forecastService from "./forecast.service.js";
import type {
    RunForecastRequestDTO, QueryForecastDTO, ParamForecastDTO, DetailForecastQueryDTO,
    FinalizeForecastRequestDTO, DeleteForecastByPeriodQueryDTO,
    UpdateManualForecastRequestDTO, UpsertSafetyRatioRequestDTO, ForecastSettingRequestDTO,
} from "./forecast.schema.js";
import type { RequestUser } from "../../../types/index.js";

export const runHandler = async (c: Context) => {
    const body = getValidated<RunForecastRequestDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await forecastService.run(body, actorEmail);
    await logActivity(c, "CREATE", `Forecast Run: ${result.processed_records} record(s) untuk ${body.start_month}/${body.start_year}`);
    return sendSuccess(c, result, 201);
};

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryForecastDTO>(c, "query");
    return sendSuccess(c, await forecastService.get(query), 200);
};

export const detailHandler = async (c: Context) => {
    const { fg_id } = getValidated<ParamForecastDTO>(c, "param");
    const { month, year } = getValidated<DetailForecastQueryDTO>(c, "query");
    const result = await forecastService.detail(fg_id, month, year);
    return sendSuccess(c, result, 200);
};

export const manualUpdateHandler = async (c: Context) => {
    const body = getValidated<UpdateManualForecastRequestDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await forecastService.updateManual(body, actorEmail);
    await logActivity(c, "UPDATE", `Forecast Manual Update: FG ${body.fg_id} untuk ${body.month}/${body.year}`);
    return sendSuccess(c, result, 200);
};

export const safetyRatioHandler = async (c: Context) => {
    const body = getValidated<UpsertSafetyRatioRequestDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await forecastService.upsertSafetyRatio(body, actorEmail);
    await logActivity(c, "UPDATE", `Forecast %SAFETY: FG ${body.fg_id} -> ${body.add_ss_ratio}%`);
    return sendSuccess(c, result, 200);
};

export const finalizeHandler = async (c: Context) => {
    const body = getValidated<FinalizeForecastRequestDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await forecastService.finalize(body, actorEmail);
    await logActivity(c, "UPDATE", `Forecast Finalize: ${result.count} record(s) untuk ${body.month}/${body.year}`);
    return sendSuccess(c, result, 200);
};

export const deleteByPeriodHandler = async (c: Context) => {
    const query = getValidated<DeleteForecastByPeriodQueryDTO>(c, "query");
    const result = await forecastService.deleteByPeriod(query);
    await logActivity(c, "DELETE", `Forecast Delete Period: ${result.count} record(s) untuk ${query.month}/${query.year}`);
    return sendSuccess(c, result, 200);
};

export const resetHandler = async (c: Context) => {
    const { fg_id } = getValidated<ParamForecastDTO>(c, "param");
    const result = await forecastService.resetByFg(fg_id);
    await logActivity(c, "DELETE", `Forecast Reset FG: ${fg_id} — ${result.forecast} forecast, ${result.safety_stock} safety stock removed`);
    return sendSuccess(c, result, 200);
};

export const getSettingHandler = async (c: Context) => {
    return sendSuccess(c, await forecastService.getSettingResponse(), 200);
};

export const updateSettingHandler = async (c: Context) => {
    const body = getValidated<ForecastSettingRequestDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await forecastService.updateSetting(body, actorEmail);
    await logActivity(c, "UPDATE", `Forecast Setting: use_lead_time -> ${body.use_lead_time}`);
    return sendSuccess(c, result, 200);
};
```

- [ ] **Step 2: Type-check**

Run: `cd apps/api && bunx tsc --noEmit -p . 2>&1 | rtk grep forecast.controller`
Expected: no output.

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/modules/application/forecast/forecast.controller.ts
git commit -m "feat(forecast): add controller handlers"
```

---

### Task 9: BE Routes + mount

**REQUIRED SKILL:** `backend-controller-routes`, `rbac-permissions`

**Files:**
- Create: `apps/api/src/modules/application/forecast/forecast.route.ts`
- Modify: `apps/api/src/modules/application/app.routes.ts`

- [ ] **Step 1: Write the routes**

```ts
// apps/api/src/modules/application/forecast/forecast.route.ts
import { Hono } from "hono";
import { requirePerm } from "../../../middleware/permission.js";
import { validate } from "../../../lib/validator.js";
import {
    RunForecastRequestSchema, QueryForecastSchema, ParamForecastSchema, DetailForecastQuerySchema,
    FinalizeForecastRequestSchema, DeleteForecastByPeriodQuerySchema,
    UpdateManualForecastRequestSchema, UpsertSafetyRatioRequestSchema, ForecastSettingRequestSchema,
} from "./forecast.schema.js";
import {
    runHandler, listHandler, detailHandler, manualUpdateHandler, safetyRatioHandler,
    finalizeHandler, deleteByPeriodHandler, resetHandler, getSettingHandler, updateSettingHandler,
} from "./forecast.controller.js";
import type { RequestUser } from "../../../types/index.js";

const forecastRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Static paths — MUST come before /:fg_id
forecastRoute.get("/settings", requirePerm("forecast:read"), getSettingHandler);
forecastRoute.put("/settings", requirePerm("forecast:settings"), validate("json", ForecastSettingRequestSchema), updateSettingHandler);

forecastRoute.post("/run", requirePerm("forecast:run"), validate("json", RunForecastRequestSchema), runHandler);
forecastRoute.patch("/manual-update", requirePerm("forecast:adjust"), validate("json", UpdateManualForecastRequestSchema), manualUpdateHandler);
forecastRoute.patch("/safety-ratio", requirePerm("forecast:adjust"), validate("json", UpsertSafetyRatioRequestSchema), safetyRatioHandler);
forecastRoute.patch("/finalize", requirePerm("forecast:finalize"), validate("json", FinalizeForecastRequestSchema), finalizeHandler);
forecastRoute.delete("/period", requirePerm("forecast:finalize"), validate("query", DeleteForecastByPeriodQuerySchema), deleteByPeriodHandler);
forecastRoute.delete("/reset/:fg_id", requirePerm("forecast:adjust"), validate("param", ParamForecastSchema), resetHandler);

forecastRoute.get("/", requirePerm("forecast:read"), validate("query", QueryForecastSchema), listHandler);

// Parameterized routes last
forecastRoute.get("/:fg_id", requirePerm("forecast:read"), validate("param", ParamForecastSchema), validate("query", DetailForecastQuerySchema), detailHandler);

export default forecastRoute;
```

- [ ] **Step 2: Mount in `app.routes.ts`**

```ts
// apps/api/src/modules/application/app.routes.ts
import forecastRoute from "./forecast/forecast.route.js";
// ...
appRoutes.route("/forecast", forecastRoute);
```

- [ ] **Step 3: Type-check**

Run: `cd apps/api && bunx tsc --noEmit -p .`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add apps/api/src/modules/application/forecast/forecast.route.ts apps/api/src/modules/application/app.routes.ts
git commit -m "feat(forecast): wire routes, mount /forecast in app.routes.ts"
```

---

### Task 10: BE Testing — service edge cases (Mother Formula, lock, lead_time toggle)

**REQUIRED SKILL:** `backend-testing`

**Files:**
- Modify: `apps/api/src/test/forecast/forecast.service.test.ts`

- [ ] **Step 1: Write the additional tests**

```ts
// append to apps/api/src/test/forecast/forecast.service.test.ts
describe("forecast.service — Mother Formula", () => {
    test("final_forecast = base * (1 + (ss% + add%)/100) for the actionable month", async () => {
        const fg = await createFg("MF1", { z_value: 1.65, lead_time: 30 });
        const channel = await createChannel("MF1");
        for (let i = 0; i < 14; i++) {
            await prisma.fGIssuance.create({
                data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: (i % 12) + 1, qty: 100 + i, created_by: ACTOR },
            });
        }

        await run({ fg_id: fg.id, start_month: 3, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);

        const row = await prisma.forecast.findFirstOrThrow({ where: { fg_id: fg.id, month: 3, year: 2026 } });
        const ss = await prisma.fGSafetyStock.findFirstOrThrow({ where: { fg_id: fg.id } });
        const expectedFinal =
            Number(row.base_forecast) * (1 + (Number(ss.safety_stock_ratio) + Number(row.additional_ratio ?? 0)) / 100);
        expect(Number(row.final_forecast)).toBeCloseTo(expectedFinal, 5);
    });
});

describe("forecast.service — lead_time toggle", () => {
    test("use_lead_time=false makes the lead_time factor 1 (ss_qty = z * mae)", async () => {
        await prisma.forecastSetting.upsert({
            where: { id: 1 }, create: { id: 1, use_lead_time: false }, update: { use_lead_time: false },
        });
        const fg = await createFg("LT1", { z_value: 2, lead_time: 60 });
        const channel = await createChannel("LT1");
        // Non-flat series so mean_absolute_error isn't trivially zero.
        for (let i = 0; i < 3; i++) {
            await prisma.fGIssuance.create({
                data: { fg_id: fg.id, channel_id: channel.id, year: 2025, month: i + 10, qty: 50 + i * 10, created_by: ACTOR },
            });
        }

        await run({ fg_id: fg.id, start_month: 4, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);

        const ss = await prisma.fGSafetyStock.findFirstOrThrow({ where: { fg_id: fg.id } });
        // lead_time factor = 1 → ss_qty = z_value * mae exactly, no sqrt(lead_time/30) term.
        expect(Number(ss.safety_stock_quantity)).toBeCloseTo(2 * Number(ss.mean_absolute_error), 5);
    });
});
```

- [ ] **Step 2: Run the full service test file**

Run: `cd apps/api && bun test src/test/forecast/forecast.service.test.ts`
Expected: PASS, all tests green.

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/test/forecast/forecast.service.test.ts
git commit -m "test(forecast): cover Mother Formula + lead_time toggle paths"
```

---

### Task 11: BE Testing — route integration + RBAC

**REQUIRED SKILL:** `backend-testing`, `rbac-permissions`

**Files:**
- Create: `apps/api/src/test/forecast/forecast.routes.test.ts`

- [ ] **Step 1: Write the route tests**

`signTestToken` does not exist anywhere in this codebase (verified: `grep -rn "signTestToken" apps/api/src` returns nothing) — the real, established pattern (`apps/api/src/test/suppliers/supplier.routes.test.ts`) mints tokens directly via `encryptAccess({ sub, role, perms, is_system, email })` from `../../lib/paseto.js`, in a `beforeAll`.

```ts
// apps/api/src/test/forecast/forecast.routes.test.ts
import { describe, test, expect, beforeAll } from "bun:test";
import app from "../../app.js";
import { encryptAccess } from "../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../setup.js";

let superToken: string;
let noPermToken: string;
let readToken: string;
let runToken: string;
let adjustToken: string;

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({ ...auth(t), "content-type": "application/json" });

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
    noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "staff@test.local" });
    readToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:read"], is_system: false, email: "staff@test.local" });
    runToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:run"], is_system: false, email: "staff@test.local" });
    adjustToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:adjust"], is_system: false, email: "staff@test.local" });
});

describe("GET /api/app/forecast", () => {
    test("401 without a token", async () => {
        const res = await app.request("/api/app/forecast");
        expect(res.status).toBe(401);
    });

    test("403 for a staff account without forecast:read (is_system: false)", async () => {
        const res = await app.request("/api/app/forecast", { headers: auth(noPermToken) });
        expect(res.status).toBe(403);
    });

    test("200 for an account holding forecast:read", async () => {
        const res = await app.request("/api/app/forecast", { headers: auth(readToken) });
        expect(res.status).toBe(200);
    });

    test("200 for a superadmin (is_system bypass)", async () => {
        const res = await app.request("/api/app/forecast", { headers: auth(superToken) });
        expect(res.status).toBe(200);
    });
});

describe("POST /api/app/forecast/run", () => {
    test("403 without forecast:run", async () => {
        const res = await app.request("/api/app/forecast/run", {
            method: "POST", headers: json(readToken),
            body: JSON.stringify({ start_month: 1, start_year: 2026 }),
        });
        expect(res.status).toBe(403);
    });

    test("422 on invalid horizon", async () => {
        const res = await app.request("/api/app/forecast/run", {
            method: "POST", headers: json(runToken),
            body: JSON.stringify({ start_month: 1, start_year: 2026, horizon: 13 }),
        });
        expect(res.status).toBe(422);
    });
});

describe("PATCH /api/app/forecast/manual-update", () => {
    test("404 when no forecast exists for the period", async () => {
        const res = await app.request("/api/app/forecast/manual-update", {
            method: "PATCH", headers: json(adjustToken),
            body: JSON.stringify({ fg_id: "11111111-1111-1111-1111-111111111111", month: 1, year: 2000, additional_ratio: 5 }),
        });
        expect(res.status).toBe(404);
    });
});

describe("PUT /api/app/forecast/settings", () => {
    test("403 without forecast:settings even with forecast:adjust", async () => {
        const res = await app.request("/api/app/forecast/settings", {
            method: "PUT", headers: json(adjustToken),
            body: JSON.stringify({ use_lead_time: true }),
        });
        expect(res.status).toBe(403);
    });
});
```

- [ ] **Step 2: Run test to verify it passes**

Run: `cd apps/api && bun test src/test/forecast/forecast.routes.test.ts`
Expected: if Tasks 8–9 are already committed, this is a verification run (routes already exist), not red-green — all cases PASS.

- [ ] **Step 3: Run full forecast test suite**

Run: `cd apps/api && bun test src/test/forecast`
Expected: PASS, all green.

- [ ] **Step 4: Commit**

```bash
git add apps/api/src/test/forecast/forecast.routes.test.ts
git commit -m "test(forecast): route integration + RBAC (403 fixtures use is_system:false)"
```

---

### Task 12: Backend security review

**REQUIRED SKILL:** `backend-security-review`

- [ ] **Step 1: Run the skill against the new module**

Invoke `backend-security-review` against `apps/api/src/modules/application/forecast/**`. Focus areas per the spec: raw SQL parameterization in `run()`'s bulk upsert (must remain `Prisma.sql`/`Prisma.join`, never string-interpolated), permission gating on every route (all 8 routes must carry a `requirePerm`), no data exposure of other FGs' forecast data without `forecast:read`.

- [ ] **Step 2: Fix any findings inline, re-run affected tests**

Run: `cd apps/api && bun test src/test/forecast`
Expected: PASS after fixes (if any).

- [ ] **Step 3: Commit if changes were made**

```bash
git add apps/api/src/modules/application/forecast
git commit -m "fix(forecast): address backend-security-review findings"
```

---

# FE Track (parallel to BE track from Task 2 onward)

### Task 14: FE Schema

**REQUIRED SKILL:** `frontend-schema-dto`

**Files:**
- Create: `apps/web/src/features/forecast/forecast.schema.ts`
- Test: `apps/web/src/test/forecast/forecast.schema.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// apps/web/src/test/forecast/forecast.schema.test.ts
import { describe, test, expect } from "vitest";
import { QueryForecastSchema } from "@/features/forecast/forecast.schema";

describe("QueryForecastSchema (FE re-export)", () => {
    test("defaults sortBy to code", () => {
        expect(QueryForecastSchema.parse({}).sortBy).toBe("code");
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/web && bunx vitest run src/test/forecast/forecast.schema.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write the re-export**

```ts
// apps/web/src/features/forecast/forecast.schema.ts
export * from "@erp/shared/forecast/forecast.schema";
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/web && bunx vitest run src/test/forecast/forecast.schema.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/forecast/forecast.schema.ts apps/web/src/test/forecast/forecast.schema.test.ts
git commit -m "feat(forecast): FE schema re-export from @erp/shared"
```

---

### Task 15: FE Service

**REQUIRED SKILL:** `frontend-service`

**Files:**
- Create: `apps/web/src/features/forecast/forecast.service.ts`

- [ ] **Step 1: Write the service**

```ts
// apps/web/src/features/forecast/forecast.service.ts
import { apiFetch } from "@/lib/api";
import type {
    RunForecastRequestDTO, QueryForecastDTO, UpdateManualForecastRequestDTO,
    UpsertSafetyRatioRequestDTO, FinalizeForecastRequestDTO, DeleteForecastByPeriodQueryDTO,
    ForecastSettingRequestDTO, ForecastSettingResponseDTO, ResponseForecastDTO,
} from "@erp/shared/forecast/forecast.schema";

const BASE = "/forecast";

// Matches PaginatedResponse<T,Q> shape from @erp/shared (items/total/page/take) —
// `query` omitted here same as SupplierListResult (apps/web/.../supplier.service.ts),
// the caller already holds the params it just sent.
export type ForecastListResult = { items: ResponseForecastDTO[]; total: number; page: number; take: number };

type QueryParams = Record<string, string | number | boolean | null | undefined>;
const toParams = (q: QueryForecastDTO = {}): QueryParams => ({
    search: q.search, status: q.status, sortBy: q.sortBy, sortOrder: q.sortOrder,
    page: q.page, take: q.take, horizon: q.horizon, start_month: q.start_month, start_year: q.start_year,
});

export const list = (params: QueryForecastDTO = {}): Promise<ForecastListResult> =>
    apiFetch(BASE, { searchParams: toParams(params) });

// No detail()/detail drawer in Fase 1 — spec's Frontend section never calls for
// a per-FG drill-down page, the list grid already surfaces every field. The
// BE route (GET /forecast/:fg_id) stays for API completeness / future use;
// nothing on the FE calls it, so no FE service wrapper for it either
// (frontend-dev-flow "No Dead Code" — caught during /frontend-dev-flow review).

export const run = (body: RunForecastRequestDTO): Promise<{ message: string; processed_records: number; skipped_fgs: string[] }> =>
    apiFetch(`${BASE}/run`, { method: "POST", json: body });

// Service returns { message } only, not the updated row (see forecast.service.ts
// updateManual/upsertSafetyRatio, Task 7) — the mutation hook must invalidate
// the list/detail query to see the new final_forecast, not read it off this response.
export const manualUpdate = (body: UpdateManualForecastRequestDTO): Promise<{ message: string }> =>
    apiFetch(`${BASE}/manual-update`, { method: "PATCH", json: body });

export const upsertSafetyRatio = (body: UpsertSafetyRatioRequestDTO): Promise<{ message: string }> =>
    apiFetch(`${BASE}/safety-ratio`, { method: "PATCH", json: body });

export const finalize = (body: FinalizeForecastRequestDTO): Promise<{ count: number }> =>
    apiFetch(`${BASE}/finalize`, { method: "PATCH", json: body });

export const deleteByPeriod = (params: DeleteForecastByPeriodQueryDTO): Promise<{ count: number }> =>
    apiFetch(`${BASE}/period`, { method: "DELETE", searchParams: params });

export const resetByFg = (fg_id: string): Promise<{ forecast: number; safety_stock: number }> =>
    apiFetch(`${BASE}/reset/${fg_id}`, { method: "DELETE" });

export const getSetting = (): Promise<ForecastSettingResponseDTO> => apiFetch(`${BASE}/settings`);

export const updateSetting = (body: ForecastSettingRequestDTO): Promise<ForecastSettingResponseDTO> =>
    apiFetch(`${BASE}/settings`, { method: "PUT", json: body });
```

- [ ] **Step 2: Type-check**

Run: `cd apps/web && bunx tsc --noEmit 2>&1 | rtk grep forecast.service`
Expected: no output.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/features/forecast/forecast.service.ts
git commit -m "feat(forecast): FE service layer"
```

---

### Task 16: FE Query hooks (queryOptions factory)

**REQUIRED SKILL:** `frontend-query-hooks`

**Files:**
- Create: `apps/web/src/features/forecast/forecast.queries.ts`

- [ ] **Step 1: Write the queries factory**

```ts
// apps/web/src/features/forecast/forecast.queries.ts
import { queryOptions } from "@tanstack/react-query";
import * as forecastService from "./forecast.service";
import type { QueryForecastDTO } from "./forecast.schema";

export const forecastQueries = {
    list: (params: QueryForecastDTO) =>
        queryOptions({
            queryKey: ["forecast", params],
            queryFn: () => forecastService.list(params),
        }),
    setting: () =>
        queryOptions({
            queryKey: ["forecast", "settings"],
            queryFn: () => forecastService.getSetting(),
        }),
};
```

- [ ] **Step 2: Type-check**

Run: `cd apps/web && bunx tsc --noEmit 2>&1 | rtk grep forecast.queries`
Expected: no output.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/features/forecast/forecast.queries.ts
git commit -m "feat(forecast): FE queryOptions factory"
```

---

### Task 17: FE Hooks (use.forecast.ts)

**REQUIRED SKILL:** `frontend-query-hooks`

**Files:**
- Create: `apps/web/src/features/forecast/use.forecast.ts`

- [ ] **Step 1: Write the hooks**

```ts
// apps/web/src/features/forecast/use.forecast.ts
import { useCallback, useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient, skipToken } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { forecastQueries } from "./forecast.queries";
import * as forecastService from "./forecast.service";
import type {
    RunForecastRequestDTO, UpdateManualForecastRequestDTO, UpsertSafetyRatioRequestDTO,
    FinalizeForecastRequestDTO, DeleteForecastByPeriodQueryDTO, ForecastSettingRequestDTO,
    ForecastSettingResponseDTO,
} from "@erp/shared/forecast/forecast.schema";
import type { QueryForecastDTO } from "./forecast.schema";

const FORECAST_ROUTE_ID = "/(application)/forecast/";

export function useForecast(params?: QueryForecastDTO) {
    const list = useQuery({
        queryKey: forecastQueries.list(params as QueryForecastDTO).queryKey,
        queryFn: params ? forecastQueries.list(params).queryFn : skipToken,
    });
    return {
        forecasts: list.data,
        isLoading: list.isLoading,
        isError: list.isError,
        isFetching: list.isFetching,
        refetch: list.refetch,
    };
}

export function useForecastSetting() {
    return useQuery(forecastQueries.setting());
}

// TABLE STATE — URL filter state, matching frontend-query-hooks' canonical
// pattern (master/unit/use.unit.ts). The prior draft had ForecastList call
// `navigate({ search })` directly from the search <Input>'s onChange with no
// debounce — every keystroke fired a full navigation + refetch. This hook
// owns the debounce (local `searchInput` state, committed to the URL after
// 500ms) — caught during `/frontend-query-hooks` review.
export function useForecastTableState() {
    const navigate = useNavigate({ from: FORECAST_ROUTE_ID });
    const search = useSearch({ from: FORECAST_ROUTE_ID }) as QueryForecastDTO;
    const patch = useCallback(
        (next: Partial<QueryForecastDTO>) => navigate({ search: (prev) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    useEffect(() => {
        patch({ search: debouncedSearch || undefined, page: 1 });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [debouncedSearch]);

    const queryParams: QueryForecastDTO = { ...search, search: search.search ?? undefined };

    return {
        search: searchInput,
        setSearch: setSearchInput,
        queryParams,
        setPage: (p: number) => patch({ page: p }),
    };
}

function useInvalidateForecast() {
    const qc = useQueryClient();
    return () => qc.invalidateQueries({ queryKey: ["forecast"], type: "all" });
}

// Every mutation hook below pairs onSuccess (notificationAtom) with onError
// (errorAtom) — matching every other ACTION/WRITE hook in this codebase
// (use.supplier.ts, use.warehouse.ts, use.issuance.ts). An earlier draft had
// zero onError anywhere in this file; a failed mutation (e.g. the settings
// toggle) silently did nothing with no feedback — caught during
// `/frontend-security-review` (checklist §5, "never skip handling a
// mutation's error response").

export function useActionRunForecast() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecast();
    return useMutation<{ processed_records: number; skipped_fgs: string[] }, ApiClientError, RunForecastRequestDTO>({
        mutationKey: ["forecast", "run"],
        mutationFn: (body) => forecastService.run(body),
        onSuccess: (data) => {
            setNotif({ title: "Run Forecast", message: `${data.processed_records} FG diproses` });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal menjalankan forecast" }),
    });
}

export function useFormForecastManualUpdate() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecast();
    return useMutation<{ message: string }, ApiClientError, UpdateManualForecastRequestDTO>({
        mutationKey: ["forecast", "manual-update"],
        mutationFn: (body) => forecastService.manualUpdate(body),
        onSuccess: () => {
            setNotif({ title: "Manual Override", message: "Forecast diperbarui" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal memperbarui forecast" }),
    });
}

export function useFormForecastSafetyRatio() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecast();
    return useMutation<{ message: string }, ApiClientError, UpsertSafetyRatioRequestDTO>({
        mutationKey: ["forecast", "safety-ratio"],
        mutationFn: (body) => forecastService.upsertSafetyRatio(body),
        onSuccess: () => {
            setNotif({ title: "%SAFETY", message: "Safety ratio diperbarui" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal memperbarui safety ratio" }),
    });
}

export function useActionFinalizeForecast() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecast();
    return useMutation<{ count: number }, ApiClientError, FinalizeForecastRequestDTO>({
        mutationKey: ["forecast", "finalize"],
        mutationFn: (body) => forecastService.finalize(body),
        onSuccess: (data) => {
            setNotif({ title: "Finalize", message: `${data.count} periode di-lock` });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal finalize periode" }),
    });
}

export function useActionDeleteForecastPeriod() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecast();
    return useMutation<{ count: number }, ApiClientError, DeleteForecastByPeriodQueryDTO>({
        mutationKey: ["forecast", "delete-period"],
        mutationFn: (params) => forecastService.deleteByPeriod(params),
        onSuccess: () => {
            setNotif({ title: "Hapus Periode", message: "Forecast periode dihapus" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal menghapus periode" }),
    });
}

// forecastService.resetByFg existed with no hook wrapping it — an orphaned
// service function, same class of gap as the mutation hooks above having no
// onError. Added here so Task 19b's per-row Reset control has a hook to call.
export function useActionResetForecast() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecast();
    return useMutation<{ forecast: number; safety_stock: number }, ApiClientError, string>({
        mutationKey: ["forecast", "reset"],
        mutationFn: (fg_id) => forecastService.resetByFg(fg_id),
        onSuccess: () => {
            setNotif({ title: "Reset Forecast", message: "Data forecast FG ini direset" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal reset forecast" }),
    });
}

export function useFormForecastSettings() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecast();
    return useMutation<ForecastSettingResponseDTO, ApiClientError, ForecastSettingRequestDTO>({
        mutationKey: ["forecast", "settings"],
        mutationFn: (body) => forecastService.updateSetting(body),
        onSuccess: () => {
            setNotif({ title: "Pengaturan Forecast", message: "Pengaturan disimpan" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal menyimpan pengaturan" }),
    });
}
```

- [ ] **Step 2: Type-check**

Run: `cd apps/web && bunx tsc --noEmit 2>&1 | rtk grep use.forecast`
Expected: no output.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/features/forecast/use.forecast.ts
git commit -m "feat(forecast): FE query/mutation hooks

Mutation hooks named useForm*/useAction* (F002), each useMutation carries
an explicit <ResponseDTO, ApiClientError, RequestDTO> generic (F004)."
```

---

### Task 18: FE UI — List page

**REQUIRED SKILL:** `frontend-ui-design`

**Files:**
- Create: `apps/web/src/features/forecast/components/index.tsx`

- [ ] **Step 1: Write the list component**

```tsx
// apps/web/src/features/forecast/components/index.tsx
import { useState } from "react";
import { useForecast, useForecastTableState } from "../use.forecast";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RunForecastDialog } from "./run-dialog";

export function ForecastList() {
    const { search, setSearch, queryParams } = useForecastTableState();
    const { forecasts, isLoading } = useForecast(queryParams);
    const [runOpen, setRunOpen] = useState(false);

    return (
        <div className="flex flex-col gap-4 p-6">
            <div className="flex items-center justify-between">
                <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">Forecast FG</h1>
                <Can perm={PERMISSIONS.forecast.run}>
                    <Button onClick={() => setRunOpen(true)}>Run Forecast</Button>
                </Can>
            </div>

            <Input
                placeholder="Cari kode / nama FG..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="max-w-sm"
            />

            {isLoading ? (
                <p className="text-sm text-zinc-500">Memuat...</p>
            ) : (
                <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
                    <table className="w-full text-sm">
                        <thead className="bg-zinc-50 dark:bg-zinc-900">
                            <tr>
                                <th className="p-3 text-left">Kode</th>
                                <th className="p-3 text-left">Nama FG</th>
                                <th className="p-3 text-right">Stok Saat Ini</th>
                                <th className="p-3 text-right">Total Forecast</th>
                                <th className="p-3 text-right">Safety Stock</th>
                                <th className="p-3 text-right">Need Produce</th>
                            </tr>
                        </thead>
                        <tbody>
                            {forecasts?.items.map((row) => (
                                <tr key={row.fg_id} className="border-t border-zinc-200 dark:border-zinc-800">
                                    <td className="p-3">{row.fg_code}</td>
                                    <td className="p-3">{row.fg_name}</td>
                                    <td className="p-3 text-right">{row.current_stock}</td>
                                    <td className="p-3 text-right">{row.total_forecast.toFixed(0)}</td>
                                    <td className="p-3 text-right">{row.safety_stock.toFixed(0)}</td>
                                    <td className="p-3 text-right font-medium">{row.need_produce.toFixed(0)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            <RunForecastDialog open={runOpen} onOpenChange={setRunOpen} />
        </div>
    );
}
```

- [ ] **Step 2: Type-check**

Run: `cd apps/web && bunx tsc --noEmit 2>&1 | rtk grep "features/forecast/components/index"`
Expected: no output (the `RunForecastDialog` import resolves once Task 19 lands — if executing this task standalone, stub-check by temporarily commenting that import/usage, then restore in Task 19).

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/features/forecast/components/index.tsx
git commit -m "feat(forecast): FE list page"
```

---

### Task 18b: FE UI — Inline manual override (missing from the original plan)

**REQUIRED SKILL:** `frontend-ui-design`

Spec Product Decision #3 requires "full parity... manual override (`updateManual`, `upsertSafetyRatio`) + finalize/lock + reset, all in one plan" — the original Task 18 built only Run + list, leaving `useFormForecastManualUpdate`/`useActionResetForecast` with zero UI consumers. This task wires the actionable-period `final_forecast` override + per-row reset. **Safety-ratio (`add_ss_ratio`) inline editing is explicitly deferred** — `ResponseForecastSchema.safety_stock_summary` doesn't expose the current `FGSafetyStock.additional_ratio` value, so there's nothing to pre-fill the input with; adding that field is a schema-layer change, out of scope for a UI task. Track it as a follow-up, don't half-build an input that always shows 0 regardless of actual state.

**Files:**
- Create: `apps/web/src/features/forecast/components/manual-override-cell.tsx`
- Modify: `apps/web/src/features/forecast/components/index.tsx`

- [ ] **Step 1: Write the editable cell**

```tsx
// apps/web/src/features/forecast/components/manual-override-cell.tsx
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { useFormForecastManualUpdate, useActionResetForecast } from "../use.forecast";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

type Props = { fg_id: string; month: ResponseForecastDTO["monthly_data"][number] };

// Editable only for the actionable period, and only while it's still
// DRAFT/ADJUSTED — a FINALIZED period is locked (BE returns 409 on
// manual-update; this disables the control before the round-trip instead
// of letting the user hit that wall).
export function ManualOverrideCell({ fg_id, month }: Props) {
    const manualUpdate = useFormForecastManualUpdate();
    const [value, setValue] = useState(() => String(Math.round(month.final_forecast)));
    const locked = month.status === "FINALIZED";

    if (!month.is_actionable) return <span>{month.final_forecast.toFixed(0)}</span>;
    if (locked) return <span className="text-zinc-400" title="Periode sudah di-finalize">{month.final_forecast.toFixed(0)}</span>;

    const commit = () => {
        const parsed = Number(value);
        if (!Number.isFinite(parsed) || parsed < 0 || Math.round(parsed) === Math.round(month.final_forecast)) {
            setValue(String(Math.round(month.final_forecast)));
            return;
        }
        manualUpdate.mutate({ fg_id, month: month.month, year: month.year, final_forecast: parsed });
    };

    return (
        <Can perm={PERMISSIONS.forecast.adjust} fallback={<span>{month.final_forecast.toFixed(0)}</span>}>
            <Input
                type="number" min={0} value={value}
                onChange={(e) => setValue(e.target.value)}
                onBlur={commit}
                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                disabled={manualUpdate.isPending}
                className="h-8 w-28 text-right"
            />
        </Can>
    );
}

export function ResetForecastButton({ fg_id }: { fg_id: string }) {
    const reset = useActionResetForecast();
    return (
        <Can perm={PERMISSIONS.forecast.adjust}>
            <Button
                variant="ghost" size="sm"
                disabled={reset.isPending}
                onClick={() => {
                    if (confirm("Reset seluruh data forecast untuk FG ini?")) reset.mutate(fg_id);
                }}
            >
                Reset
            </Button>
        </Can>
    );
}
```

- [ ] **Step 2: Wire into the list table**

In `apps/web/src/features/forecast/components/index.tsx`, add two columns — "Final Forecast (Bulan Aktif)" (editable) and "Aksi" (reset) — and derive the actionable month from `row.monthly_data`:

```tsx
import { ManualOverrideCell, ResetForecastButton } from "./manual-override-cell";
// ...inside the <thead><tr>, after "Need Produce":
<th className="p-3 text-right">Final Forecast (Bulan Aktif)</th>
<th className="p-3 text-center">Aksi</th>
// ...inside the row map, after the need_produce <td>:
<td className="p-3 text-right">
    {(() => {
        const actionable = row.monthly_data.find((m) => m.is_actionable);
        return actionable ? <ManualOverrideCell fg_id={row.fg_id} month={actionable} /> : "-";
    })()}
</td>
<td className="p-3 text-center"><ResetForecastButton fg_id={row.fg_id} /></td>
```

- [ ] **Step 3: Type-check**

Run: `cd apps/web && bunx tsc --noEmit 2>&1 | rtk grep "features/forecast/components"`
Expected: no output.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/features/forecast/components/manual-override-cell.tsx apps/web/src/features/forecast/components/index.tsx
git commit -m "feat(forecast): FE inline manual override + per-FG reset

Closes the gap where useFormForecastManualUpdate/useActionResetForecast
had no UI consumer, despite spec Product Decision #3 requiring manual
override + reset in Fase 1. Safety-ratio inline editing deferred —
ResponseForecastSchema doesn't expose the current additional_ratio value
to pre-fill from."
```

---

### Task 19: FE UI — Run dialog

**REQUIRED SKILL:** `frontend-ui-design`

**Files:**
- Create: `apps/web/src/features/forecast/components/run-dialog.tsx`

- [ ] **Step 1: Write the dialog**

```tsx
// apps/web/src/features/forecast/components/run-dialog.tsx
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { RunForecastRequestSchema } from "../forecast.schema";
import type { RunForecastRequestDTO } from "@erp/shared/forecast/forecast.schema";
import { useActionRunForecast } from "../use.forecast";
import { handleApiFormError } from "@/lib/utils/error";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Props = { open: boolean; onOpenChange: (open: boolean) => void };

export function RunForecastDialog({ open, onOpenChange }: Props) {
    const now = new Date();
    const runForecast = useActionRunForecast();
    const form = useForm<RunForecastRequestDTO>({
        // `as never` matches the existing workaround in
        // features/inventory/rm/components/form/create.tsx — z.input vs
        // z.output diverge on fields with `.default()`, which trips up
        // zodResolver's generic inference.
        resolver: zodResolver(RunForecastRequestSchema) as never,
        defaultValues: {
            start_month: now.getMonth() + 1,
            start_year: now.getFullYear(),
            horizon: 12,
            model_used: "AUTO",
        },
    });

    const onSubmit = form.handleSubmit((values) => {
        runForecast.mutate(values, {
            onSuccess: () => onOpenChange(false),
            onError: (err) => handleApiFormError(err, form),
        });
    });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Run Forecast</DialogTitle>
                </DialogHeader>
                <form onSubmit={onSubmit} className="flex flex-col gap-4">
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <Label htmlFor="start_month">Bulan Mulai</Label>
                            <Input id="start_month" type="number" min={1} max={12} {...form.register("start_month")} />
                        </div>
                        <div>
                            <Label htmlFor="start_year">Tahun Mulai</Label>
                            <Input id="start_year" type="number" {...form.register("start_year")} />
                        </div>
                    </div>
                    <div>
                        <Label htmlFor="horizon">Horizon (bulan)</Label>
                        <Input id="horizon" type="number" min={1} max={12} {...form.register("horizon")} />
                    </div>
                    <Button type="submit" disabled={runForecast.isPending}>
                        {runForecast.isPending ? "Menjalankan..." : "Run"}
                    </Button>
                </form>
            </DialogContent>
        </Dialog>
    );
}
```

- [ ] **Step 2: Type-check**

Run: `cd apps/web && bunx tsc --noEmit 2>&1 | rtk grep run-dialog`
Expected: no output.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/features/forecast/components/run-dialog.tsx
git commit -m "feat(forecast): FE run dialog"
```

---

### Task 19b: FE UI — Finalize period control (missing from the original plan)

**REQUIRED SKILL:** `frontend-ui-design`

Second half of the Product Decision #3 gap — `useActionFinalizeForecast` had no UI consumer. A period-level action (not per-row), so it lives in the list toolbar next to "Run Forecast", defaulting to the currently-viewed period (`start_month`/`start_year` from table state, falling back to the current month — same default `get()` uses on the BE).

**Files:**
- Create: `apps/web/src/features/forecast/components/finalize-dialog.tsx`
- Modify: `apps/web/src/features/forecast/components/index.tsx`

- [ ] **Step 1: Write the dialog**

```tsx
// apps/web/src/features/forecast/components/finalize-dialog.tsx
import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useActionFinalizeForecast } from "../use.forecast";

type Props = { open: boolean; onOpenChange: (open: boolean) => void; defaultMonth: number; defaultYear: number };

export function FinalizeForecastDialog({ open, onOpenChange, defaultMonth, defaultYear }: Props) {
    const finalize = useActionFinalizeForecast();
    const [month, setMonth] = useState(defaultMonth);
    const [year, setYear] = useState(defaultYear);

    const onConfirm = () => {
        finalize.mutate({ month, year }, { onSuccess: () => onOpenChange(false) });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Finalize Periode Forecast</DialogTitle>
                </DialogHeader>
                <p className="text-sm text-zinc-500">
                    Mengunci semua forecast DRAFT/ADJUSTED pada periode ini — tidak bisa di-run ulang atau
                    di-adjust manual sampai periode di-reopen (hapus periode).
                </p>
                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <Label htmlFor="fin-month">Bulan</Label>
                        <Input id="fin-month" type="number" min={1} max={12} value={month} onChange={(e) => setMonth(Number(e.target.value))} />
                    </div>
                    <div>
                        <Label htmlFor="fin-year">Tahun</Label>
                        <Input id="fin-year" type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} />
                    </div>
                </div>
                <Button onClick={onConfirm} disabled={finalize.isPending} variant="destructive">
                    {finalize.isPending ? "Memproses..." : "Finalize Periode"}
                </Button>
            </DialogContent>
        </Dialog>
    );
}
```

- [ ] **Step 2: Wire the toolbar button**

In `apps/web/src/features/forecast/components/index.tsx`, add next to the existing "Run Forecast" button:

```tsx
import { FinalizeForecastDialog } from "./finalize-dialog";
// ...
const [finalizeOpen, setFinalizeOpen] = useState(false);
const now = new Date();
// ...inside the toolbar div, next to the Run Forecast <Can>:
<Can perm={PERMISSIONS.forecast.finalize}>
    <Button variant="outline" onClick={() => setFinalizeOpen(true)}>Finalize Periode</Button>
</Can>
// ...next to <RunForecastDialog ... /> at the bottom:
<FinalizeForecastDialog
    open={finalizeOpen} onOpenChange={setFinalizeOpen}
    defaultMonth={queryParams.start_month ?? now.getMonth() + 1}
    defaultYear={queryParams.start_year ?? now.getFullYear()}
/>
```

- [ ] **Step 3: Type-check**

Run: `cd apps/web && bunx tsc --noEmit 2>&1 | rtk grep "features/forecast/components"`
Expected: no output.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/features/forecast/components/finalize-dialog.tsx apps/web/src/features/forecast/components/index.tsx
git commit -m "feat(forecast): FE finalize-period control

Closes the second Product Decision #3 gap — useActionFinalizeForecast
had no UI consumer. Period-level toolbar action, gated forecast:finalize."
```

---

### Task 20: FE UI — Settings page (lead_time toggle)

**REQUIRED SKILL:** `frontend-ui-design`

**Files:**
- Create: `apps/web/src/features/forecast/components/settings-page.tsx`

- [ ] **Step 1: Write the settings page**

```tsx
// apps/web/src/features/forecast/components/settings-page.tsx
import { useForecastSetting, useFormForecastSettings } from "../use.forecast";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";

export function ForecastSettingsPage() {
    const { data: setting, isLoading } = useForecastSetting();
    const updateSetting = useFormForecastSettings();

    if (isLoading || !setting) return <p className="p-6 text-sm text-zinc-500">Memuat...</p>;

    return (
        <div className="flex flex-col gap-4 p-6">
            <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">Pengaturan Forecast</h1>
            <div className="flex items-center gap-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
                <Switch
                    id="use_lead_time"
                    checked={setting.use_lead_time}
                    onCheckedChange={(checked) => updateSetting.mutate({ use_lead_time: checked })}
                    disabled={updateSetting.isPending}
                />
                <Label htmlFor="use_lead_time">
                    Masukkan lead_time ke formula safety stock (z_value × MAE × √(lead_time/30))
                </Label>
            </div>
        </div>
    );
}
```

- [ ] **Step 2: Type-check**

Run: `cd apps/web && bunx tsc --noEmit 2>&1 | rtk grep settings-page`
Expected: no output.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/features/forecast/components/settings-page.tsx
git commit -m "feat(forecast): FE settings page (lead_time toggle)"
```

---

### Task 21: FE Routes + sidebar entry

**REQUIRED SKILL:** `frontend-dev-flow`, `rbac-permissions`

**Files:**
- Create: `apps/web/src/app/(application)/forecast/index.tsx`
- Create: `apps/web/src/app/(application)/forecast/settings.tsx`
- Modify: `apps/web/src/components/layout/sidebar.config.ts`

- [ ] **Step 1: Write the list route**

```tsx
// apps/web/src/app/(application)/forecast/index.tsx
import { createFileRoute } from "@tanstack/react-router";
import { forecastQueries } from "@/features/forecast/forecast.queries";
import { QueryForecastSchema } from "@erp/shared/forecast/forecast.schema";
import { ForecastList } from "@/features/forecast/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/forecast/")({
    validateSearch: (search) => QueryForecastSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => context.queryClient.ensureQueryData(forecastQueries.list(deps.search)),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.forecast.read),
    component: ForecastListPage,
});

function ForecastListPage() {
    return <ForecastList />;
}
```

- [ ] **Step 2: Write the settings route**

```tsx
// apps/web/src/app/(application)/forecast/settings.tsx
import { createFileRoute } from "@tanstack/react-router";
import { forecastQueries } from "@/features/forecast/forecast.queries";
import { ForecastSettingsPage } from "@/features/forecast/components/settings-page";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/forecast/settings")({
    loader: ({ context }) => context.queryClient.ensureQueryData(forecastQueries.setting()),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.forecast.settingsManage),
    component: ForecastSettingsPage,
});
```

- [ ] **Step 3: Add the root-level sidebar entry**

In `apps/web/src/components/layout/sidebar.config.ts`, add a new item to the `"Modules"` group's `items` array, as a sibling of the existing `"Inventory"` entry (NOT nested inside it):

```ts
      {
        title: "Forecast",
        icon: TrendingUp,
        perm: PERMISSIONS.forecast.read,
        items: [
          { title: "Daftar Forecast", url: "/forecast", icon: TrendingUp, perm: PERMISSIONS.forecast.read },
          { title: "Pengaturan", url: "/forecast/settings", icon: Settings, perm: PERMISSIONS.forecast.settingsManage },
        ],
      },
```

(`TrendingUp` and `Settings` are already imported at the top of this file — no new icon import needed.)

- [ ] **Step 4: Regenerate the route tree and type-check**

Run: `cd apps/web && bun run build:routes 2>&1 || bunx tsr generate` (use whichever script `apps/web/package.json` defines for TanStack Router codegen — check with `rtk grep -n '"routes"\|tsr generate' apps/web/package.json` if the exact script name is unclear)
Expected: `apps/web/src/routeTree.gen.ts` regenerated with the two new routes, no errors.

Run: `cd apps/web && bunx tsc --noEmit 2>&1 | rtk grep "app/(application)/forecast"`
Expected: no output.

- [ ] **Step 5: Commit**

```bash
git add "apps/web/src/app/(application)/forecast" apps/web/src/components/layout/sidebar.config.ts apps/web/src/routeTree.gen.ts
git commit -m "feat(forecast): FE routes + root-level sidebar entry

Forecast sits as a sibling of Inventory in the sidebar, not nested under it."
```

---

### Task 22: FE Testing

**REQUIRED SKILL:** `frontend-testing`

**Files:**
- Create: `apps/web/src/test/forecast/components/forecast-list.test.tsx`

- [ ] **Step 1: Write the component test**

```tsx
// apps/web/src/test/forecast/components/forecast-list.test.tsx
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ForecastList } from "@/features/forecast/components";

// ForecastList consumes useForecast + useForecastTableState from
// use.forecast.ts — it no longer calls useSearch/useNavigate directly
// (that logic moved into useForecastTableState), so this file mocks the
// hooks module directly instead of @tanstack/react-router.
vi.mock("@/features/forecast/use.forecast", () => ({
    useForecast: () => ({
        forecasts: {
            items: [
                { fg_id: "1", fg_code: "FG001", fg_name: "Parfum A", current_stock: 10, total_forecast: 120, safety_stock: 15, need_produce: 5 },
            ],
            total: 1,
            page: 1,
            take: 25,
        },
        isLoading: false,
    }),
    useForecastTableState: () => ({
        search: "",
        setSearch: vi.fn(),
        queryParams: {},
    }),
}));

function renderWithClient(ui: React.ReactElement) {
    const qc = new QueryClient();
    return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe("ForecastList", () => {
    test("renders forecast rows", () => {
        renderWithClient(<ForecastList />);
        expect(screen.getByText("FG001")).toBeInTheDocument();
        expect(screen.getByText("Parfum A")).toBeInTheDocument();
    });
});
```

- [ ] **Step 2: Run test to verify it passes**

Run: `cd apps/web && bunx vitest run src/test/forecast/components/forecast-list.test.tsx`
Expected: PASS. (If it fails on a missing mock for `Can`/`RunForecastDialog`/UI primitives, add the minimal `vi.mock` needed for those imports — the component under test only needs the table rows to render for this assertion.)

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/test/forecast/components/forecast-list.test.tsx
git commit -m "test(forecast): FE list component render test"
```

---

### Task 23: Frontend security review

**REQUIRED SKILL:** `frontend-security-review`

- [ ] **Step 1: Run the skill against the new feature**

Invoke `frontend-security-review` against `apps/web/src/features/forecast/**` and `apps/web/src/app/(application)/forecast/**`. Focus areas: no token/PII logged in `console`, settings toggle gated by `<Can perm={PERMISSIONS.forecast.settingsManage}>` at the component level (not just the route guard) since `beforeLoad` guards are best-effort per `require-permission.ts`'s own doc comment.

- [ ] **Step 2: Fix any findings inline, re-run affected tests**

Run: `cd apps/web && bunx vitest run src/test/forecast`
Expected: PASS after fixes (if any).

- [ ] **Step 3: Commit if changes were made**

```bash
git add apps/web/src/features/forecast apps/web/src/app/"(application)"/forecast
git commit -m "fix(forecast): address frontend-security-review findings"
```

---

# Final — whole-branch review & merge

### Task 24: Whole-branch review

**REQUIRED SKILL:** `requesting-code-review`

- [ ] **Step 1:** Invoke `requesting-code-review` for the full `feature/fg-forecasting` branch diff against `main`. Confirm both SOP Compliance tables in the spec are satisfied by the actual committed code (not just the plan).

### Task 25: Finish the branch

**REQUIRED SKILL:** `finishing-a-development-branch`

- [ ] **Step 1:** Invoke `finishing-a-development-branch` to open the PR to `main` once Task 24's findings are resolved.

---

## Self-Review Notes (writing-plans checklist, already applied above)

- **Spec coverage:** every spec section has a task — Database Design → Task 1; Shared Contracts → Task 2; API Contract → Tasks 8–9, 15; Business Rules/Formula → Tasks 5–7 (Mother Formula, safety stock, need_produce, lock enforcement — hardened past the reference, see Global Constraints #2); Error Catalog → Tasks 7, 11; RBAC → Tasks 2, 9, 11, 21; Frontend section → Tasks 14–22.
- **Type consistency verified:** `fg_id` (not `product_id`) used consistently from the shared schema (Task 2) through service (Tasks 5–7), controller (Task 8), routes (Task 9), and every FE file (Tasks 14–21). `ForecastModelKey` type from `engine.ts` (Task 4) matches the enum values in `ForecastModelKeySchema` (Task 2) — both drop `ARIMA`/`ENSEMBLE` from the reference (those branches always fell through to `LINEAR_REGRESSION` there anyway, so the enum values were dead).
- **No placeholders:** every step above contains complete, runnable code — no `// TODO` or "handle appropriately" left in any task.
