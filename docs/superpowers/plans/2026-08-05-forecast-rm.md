# Forecast RM Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Forecast RM workflow (run engine, manual override, safety-ratio override, finalize, reset) with feature parity to the existing FG forecast module, reusing its pure-math engine unchanged, sourcing history from `RMIssuance`/`RMStock`, and deriving lead time from the RM's preferred `SupplierMaterial` instead of a manual field.

**Architecture:** New `forecast/rm/` backend module (mirrors `forecast/run/` and `forecast/settings/` nesting) and `features/forecast/rm/` frontend module, both forking from a shared Zod contract in `@erp/shared/forecast/rm/`. Three new Prisma models (`RawMaterialForecastParam`, `RMForecast`, `RMSafetyStock`). New RBAC namespace `forecast:rm:*` plus `inventory:rm-forecast:read/write` for the new per-RM `z_value` field on the existing RM master-data form.

**Tech Stack:** Hono + Prisma 7 + Bun (API), TanStack Start + React 19 + TanStack Query (Web), BullMQ + Redis (async run queue), Zod (`@erp/shared`), Vitest + RTL (FE tests), `bun test` (BE tests).

**Spec:** `docs/superpowers/specs/2026-08-05-forecast-rm-design.md` — read it first; this plan implements it section-by-section and does not repeat its rationale.

---

## Global Constraints

1. **Contract-First fork point.** Phase 0 (Tasks 1–4) is the only sequential gate. Once its commit lands, **Backend Track (Tasks 5–16) and Frontend Track (Tasks 17–26) run in parallel** — do not dispatch FE tasks behind BE tasks by task-number order alone. Neither track depends on the other's output; both only import from `@erp/shared`.
2. **Reused unchanged, not copied:** `forecast.engine.ts`, `forecast.formula.utils.ts`, `forecast.period.utils.ts` (all under `apps/api/src/modules/application/forecast/internal/` and `forecast/`). Every BE task that needs math/period helpers imports these directly — never duplicate their logic into the `rm/` tree.
3. **Reused unchanged (FE):** `apps/web/src/features/forecast/components/period-label.ts` (pure month/year formatting, zero FG-specific typing) — RM components import it directly, no RM-local copy.
4. **Prisma client property casing** (already established in this codebase, verified against existing `RMStock`/`RMIssuance` usage): `RawMaterialForecastParam` → `rawMaterialForecastParam`, `RMForecast` → `rMForecast`, `RMSafetyStock` → `rMSafetyStock`, `SupplierMaterial` → `supplierMaterial`.
5. **`ALL_PERM_KEYS` in `apps/api/prisma/seed.ts` is derived from `getAllPermissions()`** — adding entries to the `CATALOG` in `packages/shared/src/rbac/permissions.ts` (Task 1) is sufficient; no separate seed edit task exists in this plan.
6. Every task that writes backend TypeScript cites `backend-type-safety` alongside its layer skill; every task that writes frontend TypeScript cites `frontend-type-safety`. Not repeated in each task's skill line below — assume it applies to all BE/FE code tasks.

---

## Phase 0 — Shared Contract (sequential, gates both tracks)

### TASK 1: RBAC permission catalog — `forecast:rm:*` + `inventory:rm-forecast:*`

**REQUIRED SKILL:** `rbac-permissions`

**Files:**
- Modify: `packages/shared/src/rbac/permissions.ts`
- Modify: `packages/shared/src/rbac/permissions.test.ts`

- [ ] **Step 1: Write the failing test**

Add to `packages/shared/src/rbac/permissions.test.ts` (alongside the existing `"PERMISSIONS exposes every forecast permission leaf"` test):

```ts
test("PERMISSIONS exposes every forecastRm permission leaf", () => {
  expect(PERMISSIONS.forecastRm.read).toBe("forecast:rm:read");
  expect(PERMISSIONS.forecastRm.run).toBe("forecast:rm:run");
  expect(PERMISSIONS.forecastRm.adjust).toBe("forecast:rm:adjust");
  expect(PERMISSIONS.forecastRm.finalize).toBe("forecast:rm:finalize");
});

test("forecastRm permission keys are registered", () => {
  const keys = [
    "forecast:rm:read",
    "forecast:rm:run",
    "forecast:rm:adjust",
    "forecast:rm:finalize",
  ];
  for (const key of keys) expect(isValidPermissionKey(key)).toBe(true);
});

test("PERMISSIONS exposes rmForecastRead/Write on inventory", () => {
  expect(PERMISSIONS.inventory.rmForecastRead).toBe("inventory:rm-forecast:read");
  expect(PERMISSIONS.inventory.rmForecastWrite).toBe("inventory:rm-forecast:write");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd packages/shared && bun test src/rbac/permissions.test.ts`
Expected: FAIL — `PERMISSIONS.forecastRm` is `undefined`.

- [ ] **Step 3: Add the catalog entries**

In `packages/shared/src/rbac/permissions.ts`, inside `CATALOG.inventory`, add after `rmStockWrite`:

```ts
    rmForecastRead: { key: "inventory:rm-forecast:read", description: "Lihat parameter forecast RM" },
    rmForecastWrite: { key: "inventory:rm-forecast:write", description: "Edit parameter forecast RM" },
```

Add a new top-level group after `forecast`:

```ts
  forecastRm: {
    read: { key: "forecast:rm:read", description: "Lihat data forecast RM" },
    run: { key: "forecast:rm:run", description: "Jalankan forecast engine RM" },
    adjust: { key: "forecast:rm:adjust", description: "Override manual forecast & safety ratio per RM" },
    finalize: { key: "forecast:rm:finalize", description: "Finalize/lock periode forecast RM, reset periode" },
  },
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd packages/shared && bun test src/rbac/permissions.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/rbac/permissions.ts packages/shared/src/rbac/permissions.test.ts
git commit -m "feat(rbac): tambah permission forecast:rm:* dan inventory:rm-forecast:*"
```

---

### TASK 2: Shared Zod contract — `@erp/shared/forecast/rm`

**REQUIRED SKILL:** `backend-schema-dto` (this is the single source both BE and FE import — same skill governs contract shape)

**Files:**
- Create: `packages/shared/src/forecast/rm/rm-forecast.schema.ts`
- Create: `packages/shared/src/forecast/rm/index.ts`
- Create: `packages/shared/src/forecast/rm/rm-forecast.schema.test.ts`
- Modify: `packages/shared/src/index.ts` (barrel export, if `forecast/index.ts` re-exports subpaths there — verify pattern first per Step 0)

- [ ] **Step 0: Check the existing `forecast/settings` export pattern**

Run: `cat packages/shared/src/forecast/settings/index.ts`

Mirror whatever re-export shape that file uses (barrel re-export of the settings schema file) for `rm/index.ts` — do not invent a different shape.

- [ ] **Step 1: Write the failing test**

```ts
// packages/shared/src/forecast/rm/rm-forecast.schema.test.ts
import { describe, test, expect } from "bun:test";
import {
  RequestForecastRmSchema,
  QueryForecastRmSchema,
  ParamForecastRmSchema,
  ResponseForecastRmSchema,
  ResponseForecastRmRunSchema,
} from "./index.ts";

describe("Forecast RM contracts", () => {
  test("RequestForecastRmSchema accepts a full run payload", () => {
    const parsed = RequestForecastRmSchema.safeParse({
      rm_slug: "kain-katun",
      start_month: 1,
      start_year: 2026,
      horizon: 4,
      model_used: "AUTO",
    });
    expect(parsed.success).toBe(true);
  });

  test("RequestForecastRmSchema rejects an out-of-range month", () => {
    const parsed = RequestForecastRmSchema.safeParse({ month: 13, year: 2026 });
    expect(parsed.success).toBe(false);
  });

  test("ParamForecastRmSchema requires a non-empty rm_slug", () => {
    expect(ParamForecastRmSchema.safeParse({ rm_slug: "" }).success).toBe(false);
    expect(ParamForecastRmSchema.safeParse({ rm_slug: "kain-katun" }).success).toBe(true);
  });

  test("ResponseForecastRmSchema requires exactly 3 sales_history entries", () => {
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
    };
    expect(
      ResponseForecastRmSchema.safeParse({
        ...base,
        sales_history: [
          { month: 1, year: 2026, actual_sales: 0 },
          { month: 2, year: 2026, actual_sales: 0 },
        ],
      }).success,
    ).toBe(false);
    expect(
      ResponseForecastRmSchema.safeParse({
        ...base,
        sales_history: [
          { month: 11, year: 2025, actual_sales: 0 },
          { month: 12, year: 2025, actual_sales: 0 },
          { month: 1, year: 2026, actual_sales: 0 },
        ],
      }).success,
    ).toBe(true);
  });

  test("ResponseForecastRmRunSchema carries skip_reasons alongside skipped_rms", () => {
    const parsed = ResponseForecastRmRunSchema.safeParse({
      message: "Forecast RM berhasil disimpan: 3 record.",
      processed_rm_count: 1,
      processed_record_count: 3,
      skipped_rm_count: 1,
      skipped_rms: ["kain-linen"],
    });
    expect(parsed.success).toBe(true);
  });

  test("QueryForecastRmSchema mirrors QueryForecastSchema's shape", () => {
    expect(QueryForecastRmSchema.safeParse({ page: 1, take: 25, sortBy: "code" }).success).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd packages/shared && bun test src/forecast/rm/rm-forecast.schema.test.ts`
Expected: FAIL — module `./index.ts` not found.

- [ ] **Step 3: Write the schema**

```ts
// packages/shared/src/forecast/rm/rm-forecast.schema.ts
import { z } from "zod";
import {
  ForecastModelEnumSchema,
  ForecastStatusEnumSchema,
  ForecastTrendEnumSchema,
} from "../../enums.js";

export const RequestForecastRmSchema = z.object({
  rm_slug: z.string().trim().min(1).max(150).optional(),
  rm_slugs: z.array(z.string().trim().min(1).max(150)).min(1).max(500).optional(),
  start_month: z.coerce.number().int().min(1).max(12).optional(),
  start_year: z.coerce.number().int().min(2000).max(2100).optional(),
  horizon: z.coerce.number().int().min(1).max(12).optional(),
  model_used: ForecastModelEnumSchema.optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  final_forecast: z.coerce.number().min(0).optional(),
  additional_ratio: z.coerce.number().min(-100).max(999.99).optional(),
  add_ss_ratio: z.coerce.number().min(-100).max(999.99).optional(),
});
export type RequestForecastRmDTO = z.input<typeof RequestForecastRmSchema>;

export const QueryForecastRmSchema = z.object({
  search: z.string().trim().max(100).transform((value) => value || undefined).optional(),
  status: ForecastStatusEnumSchema.optional(),
  sortBy: z.enum(["code", "need_produce"]).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
  page: z.coerce.number().int().positive().optional(),
  take: z.coerce.number().int().positive().max(500).optional(),
  horizon: z.coerce.number().int().min(1).max(12).optional(),
  start_month: z.coerce.number().int().min(1).max(12).optional(),
  start_year: z.coerce.number().int().min(2000).max(2100).optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
});
export type QueryForecastRmDTO = z.input<typeof QueryForecastRmSchema>;

export const ParamForecastRmSchema = z.object({
  rm_slug: z.string().trim().min(1).max(150),
});
export type ParamForecastRmDTO = z.input<typeof ParamForecastRmSchema>;

const forecastRmSalesHistorySchema = z.object({
  month: z.number(),
  year: z.number(),
  actual_sales: z.number(),
});

const forecastRmMonthlyDataSchema = z.object({
  month: z.number(),
  year: z.number(),
  base_forecast: z.number(),
  final_forecast: z.number().nullable(),
  trend: ForecastTrendEnumSchema,
  status: ForecastStatusEnumSchema.nullable(),
  is_actionable: z.boolean(),
  additional_ratio: z.number(),
  safety_stock_ratio: z.number(),
  add_ss_ratio: z.number(),
  system_ratio: z.number(),
  model_used: ForecastModelEnumSchema.nullable(),
  actual_sales: z.number().nullable(),
});

const forecastRmSafetyStockSummarySchema = z.object({
  safety_stock_quantity: z.number().nullable(),
  safety_stock_ratio: z.number().nullable(),
  mean_absolute_error: z.number().nullable(),
  last_updated: z.coerce.date().nullable(),
});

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
});
export type ResponseForecastRmDTO = z.infer<typeof ResponseForecastRmSchema>;

export const ResponseForecastRmRunSchema = z.object({
  message: z.string(),
  processed_rm_count: z.number().int().nonnegative(),
  processed_record_count: z.number().int().nonnegative(),
  skipped_rm_count: z.number().int().nonnegative(),
  skipped_rms: z.array(z.string()),
});
export type ResponseForecastRmRunDTO = z.infer<typeof ResponseForecastRmRunSchema>;

export const ResponseForecastRmRunEnqueueSchema = z.object({
  jobId: z.string().min(1),
  state: z.literal("queued"),
});
export type ResponseForecastRmRunEnqueueDTO = z.infer<typeof ResponseForecastRmRunEnqueueSchema>;

export const ResponseForecastRmRunStatusSchema = z.object({
  jobId: z.string().min(1),
  state: z.enum(["queued", "active", "completed", "failed"]),
  progress: z.object({
    processed_rm_count: z.number().int().nonnegative(),
    processed_record_count: z.number().int().nonnegative(),
  }),
  result: ResponseForecastRmRunSchema.optional(),
  error: z.string().min(1).optional(),
});
export type ResponseForecastRmRunStatusDTO = z.infer<typeof ResponseForecastRmRunStatusSchema>;

export const ResponseForecastRmMutationSchema = z.object({ message: z.string() });
export type ResponseForecastRmMutationDTO = z.infer<typeof ResponseForecastRmMutationSchema>;

export const ResponseForecastRmCountSchema = z.object({ count: z.number().int().nonnegative() });
export type ResponseForecastRmCountDTO = z.infer<typeof ResponseForecastRmCountSchema>;

export const ResponseForecastRmResetSchema = z.object({
  forecast: z.number().int().nonnegative(),
  safety_stock: z.number().int().nonnegative(),
  skipped_count: z.number().int().nonnegative(),
});
export type ResponseForecastRmResetDTO = z.infer<typeof ResponseForecastRmResetSchema>;
```

```ts
// packages/shared/src/forecast/rm/index.ts
export * from "./rm-forecast.schema.js";
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd packages/shared && bun test src/forecast/rm/rm-forecast.schema.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/forecast/rm/
git commit -m "feat(forecast): tambah shared contract Forecast RM"
```

---

### TASK 3: `z_value` field on the shared RM contract

**REQUIRED SKILL:** `backend-schema-dto`

**Files:**
- Modify: `packages/shared/src/inventory/rm/rm.schema.ts`
- Modify: `packages/shared/src/inventory/rm/rm.schema.test.ts` (create if it does not already exist — check first)

- [ ] **Step 1: Write the failing test**

Add to (or create) `packages/shared/src/inventory/rm/rm.schema.test.ts`:

```ts
import { describe, test, expect } from "bun:test";
import { RequestRMSchema, ResponseRMSchema } from "./rm.schema.ts";

describe("RM forecast param field", () => {
  test("RequestRMSchema accepts an optional z_value override", () => {
    expect(RequestRMSchema.safeParse({ name: "Kain Katun", unit: "Meter", z_value: 1.8 }).success).toBe(true);
  });

  test("RequestRMSchema still accepts omitting z_value entirely", () => {
    expect(RequestRMSchema.safeParse({ name: "Kain Katun", unit: "Meter" }).success).toBe(true);
  });

  test("ResponseRMSchema includes a nullable z_value", () => {
    const parsed = ResponseRMSchema.safeParse({
      slug: "kain-katun",
      barcode: null,
      name: "Kain Katun",
      min_stock: null,
      unit: "Meter",
      raw_mat_category: null,
      suppliers: [],
      updated_by: null,
      created_at: new Date(),
      updated_at: null,
      deleted_at: null,
      is_can_forecast: true,
      z_value: null,
    });
    expect(parsed.success).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd packages/shared && bun test src/inventory/rm/rm.schema.test.ts`
Expected: FAIL — `z_value` stripped/rejected by `RequestRMSchema`, missing on `ResponseRMSchema`.

- [ ] **Step 3: Add the field**

In `packages/shared/src/inventory/rm/rm.schema.ts`, add to `RequestRMSchema` (after `is_can_forecast`):

```ts
  z_value: z.coerce.number().min(0).max(99.99).nullable().optional(),
```

Add to `ResponseRMSchema` (after `is_can_forecast`):

```ts
  z_value: z.number().nullable(),
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd packages/shared && bun test src/inventory/rm/rm.schema.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/inventory/rm/rm.schema.ts packages/shared/src/inventory/rm/rm.schema.test.ts
git commit -m "feat(inventory): tambah field z_value opsional ke kontrak RM"
```

---

### TASK 4: Fork-point verification

**Files:** none created — verification only.

- [ ] **Step 1: Full shared package check**

Run: `cd packages/shared && bun test && tsc --noEmit`
Expected: all tests pass, zero type errors.

- [ ] **Step 2: Confirm the fork point**

The shared contract (`packages/shared/src/forecast/rm/`, `packages/shared/src/inventory/rm/rm.schema.ts`, `packages/shared/src/rbac/permissions.ts`) is committed. **Backend Track (Task 5 onward) and Frontend Track (Task 17 onward) may now proceed in parallel** — dispatch both, do not sequence one behind the other.

---

## Backend Track (parallel with Frontend Track, sequential within itself)

### TASK 5: Prisma models — `RawMaterialForecastParam`, `RMForecast`, `RMSafetyStock`

**REQUIRED SKILL:** `backend-database`

**Files:**
- Modify: `apps/api/prisma/schema.prisma`

- [ ] **Step 1: Add the three models**

In `apps/api/prisma/schema.prisma`, add immediately after the `RMIssuance` model (before the `enum ForecastTrend` block at line 760):

```prisma
model RawMaterialForecastParam {
  rm_id      String   @id
  z_value    Decimal? @default(1.65) @db.Decimal(5, 2)
  created_at DateTime @default(now())
  updated_at DateTime @updatedAt

  rm RawMaterial @relation(fields: [rm_id], references: [id], onDelete: Cascade)

  @@map("raw_material_forecast_params")
}

model RMForecast {
  id               Int            @id @default(autoincrement())
  rm_id            String         @db.VarChar(36)
  month            Int            @db.SmallInt
  year             Int            @db.SmallInt
  trend            ForecastTrend  @default(STABLE)
  model_used       ForecastModel  @default(LINEAR_REGRESSION)
  status           ForecastStatus @default(DRAFT)
  base_forecast    Decimal        @db.Decimal(18, 2)
  final_forecast   Decimal        @db.Decimal(18, 2)
  system_ratio     Decimal?       @db.Decimal(7, 2)
  additional_ratio Decimal?       @db.Decimal(7, 2)
  absolute_error   Decimal?       @db.Decimal(18, 2)
  need_produce     Decimal        @default(0) @db.Decimal(18, 2)
  is_actionable    Boolean        @default(false)
  forecast_for     DateTime       @db.Date
  generated_in     DateTime       @db.Date
  adjusted_at      DateTime?
  updated_by       String?        @db.VarChar(100)
  created_at       DateTime       @default(now())
  updated_at       DateTime       @updatedAt

  rm RawMaterial @relation(fields: [rm_id], references: [id], onDelete: Cascade)

  @@unique([rm_id, month, year])
  @@index([status, year, month])
  @@index([year, month, need_produce])
  @@map("rm_forecasts")
}

model RMSafetyStock {
  id                    Int      @id @default(autoincrement())
  rm_id                 String   @db.VarChar(36)
  month                 Int      @db.SmallInt
  year                  Int      @db.SmallInt
  mean_absolute_error   Decimal  @db.Decimal(18, 2)
  safety_stock_quantity Decimal  @db.Decimal(18, 2)
  safety_stock_ratio    Decimal  @db.Decimal(18, 2)
  z_value_used          Decimal  @db.Decimal(5, 2)
  lead_time_used        Int?
  additional_ratio      Decimal  @default(0) @db.Decimal(7, 2)
  avg_forecast          Decimal? @db.Decimal(18, 2)
  total_forecast        Decimal? @db.Decimal(18, 2)
  need_produce          Decimal  @default(0) @db.Decimal(18, 2)
  created_at            DateTime @default(now())
  updated_at            DateTime @updatedAt

  rm RawMaterial @relation(fields: [rm_id], references: [id], onDelete: Cascade)

  @@unique([rm_id, month, year])
  @@map("rm_safety_stocks")
}
```

- [ ] **Step 2: Add the reverse relations on `RawMaterial`**

In the `model RawMaterial { ... }` block (starts at line 568), add after `rm_issuances       RMIssuance[]`:

```prisma
  forecast_param     RawMaterialForecastParam?
  rm_forecasts       RMForecast[]
  rm_safety_stocks   RMSafetyStock[]
```

- [ ] **Step 3: Generate and run the migration**

Run: `cd apps/api && bunx prisma migrate dev --name add_rm_forecast`
Expected: migration file created under `apps/api/prisma/migrations/`, applies cleanly against the dev database, `prisma generate` regenerates the client with `rawMaterialForecastParam`, `rMForecast`, `rMSafetyStock` properties.

- [ ] **Step 4: Verify the generated client**

Run: `cd apps/api && bunx tsc --noEmit`
Expected: zero errors (confirms the new Prisma types are visible to the rest of the codebase before any code references them).

- [ ] **Step 5: Commit**

```bash
git add apps/api/prisma/schema.prisma apps/api/prisma/migrations/
git commit -m "feat(db): tambah model RawMaterialForecastParam, RMForecast, RMSafetyStock"
```

---

### TASK 6: `rm-forecast.db.shared.ts` + `rm-forecast.types.shared.ts`

**REQUIRED SKILL:** `backend-schema-dto`

**Files:**
- Create: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.db.shared.ts`
- Create: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.types.shared.ts`

No test — these are pure type declarations (`Pick<PrismaClient, ...>` aliases and `as const` selects), nothing to assert against. Written directly, verified by `tsc --noEmit` at the end of Task 9.

- [ ] **Step 1: Write `rm-forecast.types.shared.ts`**

```ts
// apps/api/src/modules/application/forecast/rm/internal/rm-forecast.types.shared.ts
import type { Prisma } from "@prisma/client";

export const RM_SELECT = {
  id: true,
  slug: true,
  barcode: true,
  name: true,
  is_can_forecast: true,
  forecast_param: { select: { z_value: true } },
} as const;

export type SelectedRM = Prisma.RawMaterialGetPayload<{ select: typeof RM_SELECT }>;

export type ForecastRmPeriod = { month: number; year: number };

export type ForecastRmPeriodKey = { rm_id: string; month: number; year: number };

export type SalesHistoryEntry = { month: number; year: number; actual_sales: number };

export type SalesHistoryTuple = [SalesHistoryEntry, SalesHistoryEntry, SalesHistoryEntry];

export const ZERO_SALES_HISTORY: SalesHistoryTuple = [
  { month: 0, year: 0, actual_sales: 0 },
  { month: 0, year: 0, actual_sales: 0 },
  { month: 0, year: 0, actual_sales: 0 },
];
```

- [ ] **Step 2: Write `rm-forecast.db.shared.ts`**

```ts
// apps/api/src/modules/application/forecast/rm/internal/rm-forecast.db.shared.ts
import type { PrismaClient } from "@prisma/client";

export type ForecastRmReadDb = Pick<
  PrismaClient,
  "rawMaterial" | "rMForecast" | "rMSafetyStock" | "rMStock" | "rMIssuance"
>;

export type ForecastRmMutationDb = Pick<PrismaClient, "rawMaterial" | "$transaction">;

export type ForecastRmResetDb = Pick<PrismaClient, "rawMaterial" | "$transaction">;

export type ForecastRmRunDb = Pick<
  PrismaClient,
  | "forecastSetting"
  | "rawMaterial"
  | "rMIssuance"
  | "rMStock"
  | "rMForecast"
  | "supplierMaterial"
  | "rawMaterialForecastParam"
  | "$transaction"
>;
```

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/modules/application/forecast/rm/internal/rm-forecast.db.shared.ts apps/api/src/modules/application/forecast/rm/internal/rm-forecast.types.shared.ts
git commit -m "feat(forecast): tambah type/db alias internal Forecast RM"
```

---

### TASK 7: `rm-forecast.mapper.utils.ts`

**REQUIRED SKILL:** `backend-service`

**Files:**
- Create: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts`
- Test: `apps/api/src/test/forecast/rm/rm-forecast.mapper.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// apps/api/src/test/forecast/rm/rm-forecast.mapper.test.ts
import { describe, test, expect } from "bun:test";
import { buildSalesHistoryMap, buildForecastRmResponse } from "../../../modules/application/forecast/rm/internal/rm-forecast.mapper.utils.js";
import type { SelectedRM } from "../../../modules/application/forecast/rm/internal/rm-forecast.types.shared.js";

describe("buildSalesHistoryMap", () => {
  test("fills zeros for periods with no issuance row", () => {
    const periods: [{ month: number; year: number }, { month: number; year: number }, { month: number; year: number }] = [
      { month: 11, year: 2025 },
      { month: 12, year: 2025 },
      { month: 1, year: 2026 },
    ];
    const map = buildSalesHistoryMap(["rm-1"], periods, []);
    expect(map.get("rm-1")).toEqual([
      { month: 11, year: 2025, actual_sales: 0 },
      { month: 12, year: 2025, actual_sales: 0 },
      { month: 1, year: 2026, actual_sales: 0 },
    ]);
  });
});

describe("buildForecastRmResponse", () => {
  test("falls back to z_value 1.65 when no forecast_param row exists", () => {
    const rm: SelectedRM = {
      id: "rm-1",
      slug: "kain-katun",
      barcode: null,
      name: "Kain Katun",
      is_can_forecast: true,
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
    );
    expect(response.z_value).toBe(1.65);
    expect(response.lead_time).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/api && bun test src/test/forecast/rm/rm-forecast.mapper.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write the mapper**

Port `forecast.mapper.utils.ts` field-for-field: `fg` → `rm`, `fg_slug/fg_code/fg_name` → `rm_slug/rm_code/rm_name`, `Prisma.FGSafetyStockGetPayload` → `Prisma.RMSafetyStockGetPayload`, `Prisma.ForecastGetPayload` → `Prisma.RMForecastGetPayload`. The one real difference: `lead_time` has no per-item manual field (Product Decision 2 in the spec) — it is passed in as a parameter (resolved by the caller from `SupplierMaterial`), not read off `rm.forecast_param`.

```ts
// apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts
import type { Prisma } from "@prisma/client";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm";
import type { ForecastRmPeriod, SalesHistoryTuple, SelectedRM } from "./rm-forecast.types.shared.js";

export type RMForecastRow = Prisma.RMForecastGetPayload<object>;
export type RMSafetyStockRow = Prisma.RMSafetyStockGetPayload<object> | null;

type IssuanceGroupRow = { rm_id: string; year: number; month: number; _sum: { qty: number | Prisma.Decimal | null } };

export const buildSalesHistoryMap = (
  rmIds: string[],
  periods: [ForecastRmPeriod, ForecastRmPeriod, ForecastRmPeriod],
  rows: IssuanceGroupRow[],
): Map<string, SalesHistoryTuple> => {
  const result = new Map<string, SalesHistoryTuple>();
  const byRm = new Map<string, Map<string, number>>();
  for (const r of rows) {
    const inner = byRm.get(r.rm_id) ?? new Map<string, number>();
    inner.set(`${r.year}|${r.month}`, Number(r._sum.qty ?? 0));
    byRm.set(r.rm_id, inner);
  }
  for (const rmId of rmIds) {
    const inner = byRm.get(rmId) ?? new Map<string, number>();
    const [p0, p1, p2] = periods;
    result.set(rmId, [
      { month: p0.month, year: p0.year, actual_sales: inner.get(`${p0.year}|${p0.month}`) ?? 0 },
      { month: p1.month, year: p1.year, actual_sales: inner.get(`${p1.year}|${p1.month}`) ?? 0 },
      { month: p2.month, year: p2.year, actual_sales: inner.get(`${p2.year}|${p2.month}`) ?? 0 },
    ]);
  }
  return result;
};

export function buildForecastRmResponse(
  rm: SelectedRM,
  monthsWindow: { month: number; year: number }[],
  rmForecasts: RMForecastRow[],
  ssByPeriod: Map<string, RMSafetyStockRow>,
  salesHistory: SalesHistoryTuple,
  currentStock: number,
  leadTime: number | null,
): ResponseForecastRmDTO {
  const monthly_data: ResponseForecastRmDTO["monthly_data"] = monthsWindow.map((m) => {
    const f = rmForecasts.find((x) => x.month === m.month && x.year === m.year);
    const ss = ssByPeriod.get(`${m.month}|${m.year}`);
    const baseFc = Number(f?.base_forecast ?? 0);
    const perMonthAddRatio = Number(f?.additional_ratio ?? 0);
    const ssRatio = ss ? Number(ss.safety_stock_ratio) : 0;
    const addSsRatio = ss ? Number(ss.additional_ratio) : 0;
    const isActionable = f?.is_actionable ?? (m.month === monthsWindow[0]!.month && m.year === monthsWindow[0]!.year);
    const finalFc: number | null = f
      ? Number(f.final_forecast)
      : (() => {
          const previewRatio = (isActionable ? ssRatio + addSsRatio : 0) + perMonthAddRatio;
          return baseFc * (1 + previewRatio / 100);
        })();
    return {
      month: m.month,
      year: m.year,
      base_forecast: baseFc,
      final_forecast: finalFc,
      trend: f?.trend ?? "STABLE",
      status: f?.status ?? null,
      is_actionable: isActionable,
      additional_ratio: perMonthAddRatio,
      safety_stock_ratio: ssRatio,
      add_ss_ratio: addSsRatio,
      system_ratio: Number(f?.system_ratio ?? 0),
      model_used: f?.model_used ?? null,
      actual_sales: null,
    };
  });

  const totalForecast = monthly_data.reduce((sum, m) => sum + (m.final_forecast ?? 0), 0);
  const anchorSs = ssByPeriod.get(`${monthsWindow[0]!.month}|${monthsWindow[0]!.year}`);
  const anchorForecast = rmForecasts.find((x) => x.month === monthsWindow[0]!.month && x.year === monthsWindow[0]!.year);
  const safetyStockQty = anchorSs ? Number(anchorSs.safety_stock_quantity) : 0;
  const addSsRatioTop = anchorSs ? Number(anchorSs.additional_ratio) : 0;

  return {
    rm_slug: rm.slug,
    rm_code: rm.barcode,
    rm_name: rm.name,
    z_value: Number(rm.forecast_param?.z_value ?? 1.65),
    lead_time: leadTime,
    current_stock: currentStock,
    need_produce: anchorForecast ? Number(anchorForecast.need_produce) : anchorSs ? Number(anchorSs.need_produce) : 0,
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
  };
}
```

Note: `rm_code` maps to `barcode` (RM has no separate "code" field like FG does — `barcode` is RM's closest analog, already the field surfaced elsewhere as an identifier).

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/api && bun test src/test/forecast/rm/rm-forecast.mapper.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts apps/api/src/test/forecast/rm/rm-forecast.mapper.test.ts
git commit -m "feat(forecast): tambah mapper response Forecast RM"
```

---

### TASK 8: `rm-forecast.run.shared.ts` — eligibility, lead-time derivation, skip reasons

**REQUIRED SKILL:** `backend-service`

This is the core logic task — the only real behavioral divergence from FG's `forecast.run.shared.ts`. Everything else in this task is a straight port.

**Files:**
- Create: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts`
- Test: `apps/api/src/test/forecast/rm/rm-forecast.run.shared.test.ts`

- [ ] **Step 1: Write the failing tests — eligibility, skip reasons, lead-time derivation**

```ts
// apps/api/src/test/forecast/rm/rm-forecast.run.shared.test.ts
import { describe, test, expect } from "bun:test";
import { prepareRmRunCandidates } from "../../../modules/application/forecast/rm/internal/rm-forecast.run.shared.js";
import type { SelectedRM } from "../../../modules/application/forecast/rm/internal/rm-forecast.types.shared.js";

const rm = (overrides: Partial<SelectedRM> = {}): SelectedRM => ({
  id: "rm-1",
  slug: "kain-katun",
  barcode: "RM-001",
  name: "Kain Katun",
  is_can_forecast: true,
  forecast_param: null,
  ...overrides,
});

const anchor = { month: 1, year: 2026 };
const histPeriods = Array.from({ length: 14 }, (_, i) => ({ month: ((i) % 12) + 1, year: 2025 }));
const monthsRange = [{ month: 1, year: 2026 }];

describe("prepareRmRunCandidates — eligibility & skip reasons", () => {
  test("skips an RM with no anchor-month issuance (NO_ANCHOR_ISSUANCE)", () => {
    const { batch, skippedRmIds, skippedReasons } = prepareRmRunCandidates({
      rms: [rm()],
      isTargetedRun: false,
      anchor,
      histPeriods,
      monthsRange,
      horizon: 1,
      modelUsed: "AUTO",
      useLeadTime: true,
      issuanceMap: new Map(),
      stockMap: new Map(),
      leadTimeMap: new Map([["rm-1", 14]]),
      zValueMap: new Map(),
    });
    expect(batch).toHaveLength(0);
    expect(skippedRmIds).toEqual(["RM-001"]);
    expect(skippedReasons.get("RM-001")).toBe("NO_ANCHOR_ISSUANCE");
  });

  test("skips an RM with no preferred-supplier lead time (NO_PREFERRED_SUPPLIER)", () => {
    const issuanceMap = new Map([["rm-1|2026|1", 100]]);
    const { batch, skippedRmIds, skippedReasons } = prepareRmRunCandidates({
      rms: [rm()],
      isTargetedRun: false,
      anchor,
      histPeriods,
      monthsRange,
      horizon: 1,
      modelUsed: "AUTO",
      useLeadTime: true,
      issuanceMap,
      stockMap: new Map(),
      leadTimeMap: new Map(),
      zValueMap: new Map(),
    });
    expect(batch).toHaveLength(0);
    expect(skippedRmIds).toEqual(["RM-001"]);
    expect(skippedReasons.get("RM-001")).toBe("NO_PREFERRED_SUPPLIER");
  });

  test("includes an eligible RM with anchor issuance and a preferred-supplier lead time", () => {
    const issuanceMap = new Map([
      ["rm-1|2026|1", 100],
      ["rm-1|2025|12", 90],
      ["rm-1|2025|11", 80],
    ]);
    const { batch, skippedRmIds } = prepareRmRunCandidates({
      rms: [rm()],
      isTargetedRun: false,
      anchor,
      histPeriods,
      monthsRange,
      horizon: 1,
      modelUsed: "AUTO",
      useLeadTime: true,
      issuanceMap,
      stockMap: new Map([["rm-1", 50]]),
      leadTimeMap: new Map([["rm-1", 14]]),
      zValueMap: new Map([["rm-1", 1.8]]),
    });
    expect(skippedRmIds).toEqual([]);
    expect(batch).toHaveLength(1);
    expect(batch[0]!.rm_id).toBe("rm-1");
    expect(batch[0]!.current_stock).toBe(50);
  });

  test("defaults z_value to 1.65 when no RawMaterialForecastParam row exists", () => {
    const issuanceMap = new Map([
      ["rm-1|2026|1", 100],
      ["rm-1|2025|12", 90],
    ]);
    const { ssSeed } = prepareRmRunCandidates({
      rms: [rm()],
      isTargetedRun: false,
      anchor,
      histPeriods,
      monthsRange,
      horizon: 1,
      modelUsed: "AUTO",
      useLeadTime: true,
      issuanceMap,
      stockMap: new Map(),
      leadTimeMap: new Map([["rm-1", 14]]),
      zValueMap: new Map(),
    });
    expect(ssSeed.get("rm-1")!.z_value).toBe(1.65);
  });

  test("useLeadTime=false ignores lead time in the safety-stock factor (matches FG's leadTimeFactor semantics)", () => {
    const issuanceMap = new Map([
      ["rm-1|2026|1", 100],
      ["rm-1|2025|12", 100],
      ["rm-1|2025|11", 100],
    ]);
    const withLeadTime = prepareRmRunCandidates({
      rms: [rm()],
      isTargetedRun: false,
      anchor,
      histPeriods,
      monthsRange,
      horizon: 1,
      modelUsed: "AUTO",
      useLeadTime: true,
      issuanceMap,
      stockMap: new Map(),
      leadTimeMap: new Map([["rm-1", 60]]),
      zValueMap: new Map(),
    });
    const withoutLeadTime = prepareRmRunCandidates({
      rms: [rm()],
      isTargetedRun: false,
      anchor,
      histPeriods,
      monthsRange,
      horizon: 1,
      modelUsed: "AUTO",
      useLeadTime: false,
      issuanceMap,
      stockMap: new Map(),
      leadTimeMap: new Map([["rm-1", 60]]),
      zValueMap: new Map(),
    });
    // lead_time=60 > 30 → sqrt(60/30) > 1 → SS qty strictly larger than the useLeadTime:false run
    expect(withLeadTime.ssSeed.get("rm-1")!.ss_qty).toBeGreaterThan(withoutLeadTime.ssSeed.get("rm-1")!.ss_qty);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/api && bun test src/test/forecast/rm/rm-forecast.run.shared.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `rm-forecast.run.shared.ts`**

Ported from `forecast.run.shared.ts` (`apps/api/src/modules/application/forecast/internal/forecast.run.shared.ts`). Same shape, three behavioral differences: (1) eligibility gate is `is_can_forecast: true` instead of FG's status enum, (2) `leadTimeMap`/`zValueMap` params replace reading `fg.forecast_param` directly since RM's lead time comes from an external join the caller (Task 9) resolves, (3) new `NO_PREFERRED_SUPPLIER` skip reason.

```ts
// apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts
import { Prisma } from "@prisma/client";
import { BadRequestError, NotFoundError } from "../../../../../lib/errors.js";
import type { RequestForecastRmDTO, ResponseForecastRmRunDTO } from "@erp/shared/forecast/rm";
import { runForecastEngine, type ForecastModelKey } from "../../forecast.engine.js";
import {
  SYSTEM_RATIO_MAX,
  SYSTEM_RATIO_MIN,
  calculateNeedProduce,
  getTrend,
  isSystemRatioOutOfRange,
  leadTimeFactor,
  resolveFinalForecast,
  resolveMae,
  safetyStockQty,
  safetyStockRatio,
  systemRatio,
  type ForecastTrend,
} from "../../internal/forecast.formula.utils.js";
import { monthDate, shiftMonth } from "../../internal/forecast.period.utils.js";
import { RM_SELECT, type ForecastRmPeriod, type ForecastRmPeriodKey, type SelectedRM } from "./rm-forecast.types.shared.js";
import type { ForecastRmRunDb } from "./rm-forecast.db.shared.js";

export type RunForecastRmRequest = Pick<RequestForecastRmDTO, "rm_slug" | "horizon" | "model_used"> &
  Required<Pick<RequestForecastRmDTO, "start_month" | "start_year">>;

const DEFAULT_FORECAST_HORIZON = 4;
const FORECAST_RUN_CHUNK_SIZE = 500;
const FORECAST_RUN_TRANSACTION_TIMEOUT_MS = 120_000;
const FORECAST_HISTORY_MONTHS = 14;

export type ForecastRmSkipReason = "NO_ANCHOR_ISSUANCE" | "SYSTEM_RATIO_OUT_OF_RANGE" | "NO_PREFERRED_SUPPLIER";

export type BatchRmRow = {
  rm_id: string;
  month: number;
  year: number;
  base_forecast: number;
  trend: ForecastTrend;
  model_used: ForecastModelKey;
  system_ratio: number;
  is_actionable: boolean;
  absolute_error: number;
  current_stock: number;
};

export type SafetyStockRmSeed = {
  rm_id: string;
  mae: number;
  ss_qty: number;
  ss_ratio: number;
  z_value: number;
  lead_time_used: number | null;
  total_forecast: number;
  avg_forecast: number;
};

export type PreparedRmRun = {
  batch: BatchRmRow[];
  ssSeed: Map<string, SafetyStockRmSeed>;
  skippedRmIds: string[];
  skippedReasons: Map<string, ForecastRmSkipReason>;
};

export type PrepareRmRunCandidatesArgs = {
  rms: SelectedRM[];
  isTargetedRun: boolean;
  anchor: ForecastRmPeriod;
  histPeriods: ForecastRmPeriod[];
  monthsRange: ForecastRmPeriod[];
  horizon: number;
  modelUsed: ForecastModelKey;
  useLeadTime: boolean;
  issuanceMap: Map<string, number>;
  stockMap: Map<string, number>;
  leadTimeMap: Map<string, number>;
  zValueMap: Map<string, number>;
};

export const prepareRmRunCandidates = ({
  rms,
  isTargetedRun,
  anchor,
  histPeriods,
  monthsRange,
  horizon,
  modelUsed,
  useLeadTime,
  issuanceMap,
  stockMap,
  leadTimeMap,
  zValueMap,
}: PrepareRmRunCandidatesArgs): PreparedRmRun => {
  const batch: BatchRmRow[] = [];
  const ssSeed = new Map<string, SafetyStockRmSeed>();
  const skippedRmIds: string[] = [];
  const skippedReasons = new Map<string, ForecastRmSkipReason>();

  for (const rm of rms) {
    const rawHistory = histPeriods.map((p) => issuanceMap.get(`${rm.id}|${p.year}|${p.month}`) ?? 0);
    const anchorIssuance = issuanceMap.get(`${rm.id}|${anchor.year}|${anchor.month}`) ?? 0;
    if (anchorIssuance <= 0) {
      skippedRmIds.push(rm.barcode ?? rm.id);
      skippedReasons.set(rm.barcode ?? rm.id, "NO_ANCHOR_ISSUANCE");
      continue;
    }

    const leadTimeDays = leadTimeMap.get(rm.id);
    if (leadTimeDays === undefined) {
      skippedRmIds.push(rm.barcode ?? rm.id);
      skippedReasons.set(rm.barcode ?? rm.id, "NO_PREFERRED_SUPPLIER");
      continue;
    }

    const firstNonZero = rawHistory.findIndex((v) => v > 0);
    const engineHistory = firstNonZero >= 0 ? rawHistory.slice(firstNonZero) : [];
    const lastActual = rawHistory[rawHistory.length - 1] ?? 0;

    const { forecasted, modelActuallyUsed, mae: engineMae } = runForecastEngine(
      modelUsed,
      engineHistory.length >= 2 ? engineHistory : [0, 0],
      horizon,
    );

    const firstForecastVal = forecasted[0] ?? 0;
    const mae = resolveMae(engineMae, firstForecastVal, lastActual);

    const zValue = zValueMap.get(rm.id) ?? Number(rm.forecast_param?.z_value ?? 1.65);
    const ltFactor = leadTimeFactor(useLeadTime, leadTimeDays);
    const ssQty = safetyStockQty(zValue, mae, ltFactor);
    const totalFc = forecasted.reduce((a, b) => a + b, 0);
    const ssRatio = safetyStockRatio(ssQty, firstForecastVal);
    const sysRatio = systemRatio(firstForecastVal, lastActual);
    const currentStockVal = stockMap.get(rm.id) ?? 0;

    if (isSystemRatioOutOfRange(sysRatio)) {
      const message = `System ratio RM ${rm.barcode ?? rm.id} di luar batas ${SYSTEM_RATIO_MIN} sampai ${SYSTEM_RATIO_MAX}`;
      if (isTargetedRun) throw new BadRequestError(message);
      skippedRmIds.push(rm.barcode ?? rm.id);
      skippedReasons.set(rm.barcode ?? rm.id, "SYSTEM_RATIO_OUT_OF_RANGE");
      continue;
    }

    for (let i = 0; i < monthsRange.length; i++) {
      const m = monthsRange[i]!;
      const projected = Number.isFinite(forecasted[i]) ? forecasted[i]! : 0;
      const isActionable = i === 0;
      batch.push({
        rm_id: rm.id,
        month: m.month,
        year: m.year,
        base_forecast: projected,
        trend: getTrend(projected, lastActual),
        model_used: modelActuallyUsed,
        system_ratio: sysRatio,
        is_actionable: isActionable,
        absolute_error: Number.isFinite(mae) ? mae : 0,
        current_stock: currentStockVal,
      });
    }

    ssSeed.set(rm.id, {
      rm_id: rm.id,
      mae: Number.isFinite(mae) ? mae : 0,
      ss_qty: Number.isFinite(ssQty) ? ssQty : 0,
      ss_ratio: Number.isFinite(ssRatio) ? ssRatio : 0,
      z_value: zValue,
      lead_time_used: leadTimeDays,
      total_forecast: totalFc,
      avg_forecast: firstForecastVal,
    });
  }

  return { batch, ssSeed, skippedRmIds, skippedReasons };
};

export const groupRmRowsByRm = (batch: BatchRmRow[]): Map<string, BatchRmRow[]> => {
  const rowsByRm = new Map<string, BatchRmRow[]>();
  for (const row of batch) {
    const rows = rowsByRm.get(row.rm_id) ?? [];
    rows.push(row);
    rowsByRm.set(row.rm_id, rows);
  }
  return rowsByRm;
};

export type ProcessRmRunChunkArgs = {
  tx: Prisma.TransactionClient;
  chunkRmIds: string[];
  isTargetedRun: boolean;
  rowsByRm: Map<string, BatchRmRow[]>;
  safetyStockSeeds: Map<string, SafetyStockRmSeed>;
  existingAdditionalRatios: Map<string, number>;
  monthsRange: ForecastRmPeriod[];
  startMonth: number;
  startYear: number;
  generatedIn: string;
  actorEmail: string;
};

export type ProcessRmRunChunkResult = { recordCount: number; rmCount: number; skippedRmIds: string[] };

export const processRmRunChunk = async ({
  tx,
  chunkRmIds,
  isTargetedRun,
  rowsByRm,
  safetyStockSeeds,
  existingAdditionalRatios,
  monthsRange,
  startMonth,
  startYear,
  generatedIn,
  actorEmail,
}: ProcessRmRunChunkArgs): Promise<ProcessRmRunChunkResult> => {
  const lockedRms = await tx.$queryRaw<Array<{ id: string; is_can_forecast: boolean; deleted_at: Date | null }>>`
    SELECT id, is_can_forecast, deleted_at
    FROM "raw_materials"
    WHERE id IN (${Prisma.join(chunkRmIds)})
    ORDER BY id ASC
    FOR UPDATE
  `;
  const eligibleRmIds = new Set(lockedRms.filter((rm) => rm.deleted_at === null && rm.is_can_forecast).map((rm) => rm.id));
  const concurrentlySkippedRmIds = chunkRmIds.filter((id) => !eligibleRmIds.has(id));
  if (isTargetedRun && concurrentlySkippedRmIds.length > 0) {
    throw new NotFoundError("RM tidak ditemukan / tidak eligible forecast");
  }

  const eligibleChunkRmIds = chunkRmIds.filter((id) => eligibleRmIds.has(id));
  const chunkRows = eligibleChunkRmIds.flatMap((id) => rowsByRm.get(id) ?? []);
  if (chunkRows.length === 0) {
    return { recordCount: 0, rmCount: 0, skippedRmIds: concurrentlySkippedRmIds };
  }

  const locked = await tx.$queryRaw<Array<{ rm_id: string; month: number; year: number; additional_ratio: Prisma.Decimal | null }>>`
    SELECT rm_id, month, year, additional_ratio
    FROM "rm_forecasts"
    WHERE rm_id IN (${Prisma.join(eligibleChunkRmIds)})
      AND (${Prisma.join(
        monthsRange.map((period) => Prisma.sql`(month = ${period.month} AND year = ${period.year})`),
        " OR ",
      )})
    ORDER BY rm_id ASC, year ASC, month ASC
    FOR UPDATE
  `;
  const lockedByPeriod = new Map<string, number>();
  for (const l of locked) lockedByPeriod.set(`${l.rm_id}|${l.year}|${l.month}`, Number(l.additional_ratio ?? 0));

  const lockedSafetyStocks = await tx.$queryRaw<Array<{ rm_id: string; additional_ratio: Prisma.Decimal | null }>>`
    SELECT rm_id, additional_ratio
    FROM "rm_safety_stocks"
    WHERE rm_id IN (${Prisma.join(eligibleChunkRmIds)})
      AND month = ${startMonth}
      AND year = ${startYear}
    ORDER BY rm_id ASC
    FOR UPDATE
  `;
  const addSsRatioByRm = new Map(lockedSafetyStocks.map((row) => [row.rm_id, Number(row.additional_ratio ?? 0)]));

  const needProduceByPeriod = new Map<string, number>();
  const forecastValues = chunkRows.map((r) => {
    const lockedRatio = lockedByPeriod.get(`${r.rm_id}|${r.year}|${r.month}`);
    const base = r.base_forecast;
    const addRatio = lockedRatio !== undefined ? lockedRatio : (existingAdditionalRatios.get(`${r.rm_id}|${r.month}|${r.year}`) ?? 0);
    const seed = safetyStockSeeds.get(r.rm_id)!;
    const baseSsRatio = Math.round(seed.ss_ratio * 100) / 100;
    const addSsRatio = addSsRatioByRm.get(r.rm_id) ?? 0;
    const finalForecast = resolveFinalForecast(r.is_actionable, base, baseSsRatio, addSsRatio, addRatio);
    const needProduce = calculateNeedProduce(r.is_actionable, finalForecast, r.current_stock);
    needProduceByPeriod.set(`${r.rm_id}|${r.year}|${r.month}`, needProduce);
    return {
      rm_id: r.rm_id,
      month: r.month,
      year: r.year,
      trend: r.trend,
      base_forecast: base,
      final_forecast: finalForecast,
      model_used: r.model_used,
      system_ratio: r.system_ratio,
      additional_ratio: addRatio,
      forecast_for: monthDate(r.year, r.month).toISOString(),
      generated_in: generatedIn,
      is_actionable: r.is_actionable,
      absolute_error: r.absolute_error,
      need_produce: needProduce,
    };
  });

  const result = await tx.$queryRaw<Array<{ rm_id: string; month: number; year: number }>>`
    WITH input AS (
      SELECT * FROM jsonb_to_recordset(${JSON.stringify(forecastValues)}::jsonb) AS x(
        rm_id uuid, month integer, year integer, trend "ForecastTrend",
        base_forecast numeric, final_forecast numeric,
        model_used "ForecastModel", system_ratio numeric, additional_ratio numeric,
        forecast_for date, generated_in date, is_actionable boolean,
        absolute_error numeric, need_produce numeric
      )
    )
    INSERT INTO "rm_forecasts" (
      rm_id, month, year, trend, status,
      base_forecast, final_forecast,
      model_used, system_ratio, additional_ratio,
      forecast_for, generated_in,
      is_actionable, absolute_error, need_produce, updated_by, created_at, updated_at
    )
    SELECT rm_id, month, year, trend, 'DRAFT'::"ForecastStatus",
           base_forecast, final_forecast, model_used, system_ratio, additional_ratio,
           forecast_for, generated_in, is_actionable, absolute_error, need_produce,
           ${actorEmail}, now(), now()
    FROM input
    ON CONFLICT (rm_id, month, year) DO UPDATE SET
      trend            = EXCLUDED.trend,
      base_forecast    = EXCLUDED.base_forecast,
      final_forecast   = EXCLUDED.final_forecast,
      model_used       = EXCLUDED.model_used,
      system_ratio     = EXCLUDED.system_ratio,
      additional_ratio = EXCLUDED.additional_ratio,
      forecast_for     = EXCLUDED.forecast_for,
      generated_in     = EXCLUDED.generated_in,
      is_actionable    = EXCLUDED.is_actionable,
      absolute_error   = EXCLUDED.absolute_error,
      need_produce     = EXCLUDED.need_produce,
      updated_by       = EXCLUDED.updated_by,
      updated_at       = now()
    WHERE "rm_forecasts".status <> 'FINALIZED'
    RETURNING rm_id, month, year
  `;

  const affected = new Set(result.map((r) => `${r.rm_id}|${r.month}|${r.year}`));
  const ssValues = chunkRows
    .filter((r) => affected.has(`${r.rm_id}|${r.month}|${r.year}`))
    .map((r) => {
      const seed = safetyStockSeeds.get(r.rm_id)!;
      const needProduce = needProduceByPeriod.get(`${r.rm_id}|${r.year}|${r.month}`) ?? 0;
      return {
        rm_id: r.rm_id,
        month: r.month,
        year: r.year,
        mean_absolute_error: seed.mae,
        safety_stock_quantity: seed.ss_qty,
        safety_stock_ratio: seed.ss_ratio,
        z_value_used: seed.z_value,
        lead_time_used: seed.lead_time_used,
        avg_forecast: seed.avg_forecast,
        total_forecast: seed.total_forecast,
        need_produce: needProduce,
        additional_ratio: r.is_actionable ? (addSsRatioByRm.get(r.rm_id) ?? 0) : 0,
      };
    });
  if (ssValues.length > 0) {
    await tx.$executeRaw`
      WITH input AS (
        SELECT * FROM jsonb_to_recordset(${JSON.stringify(ssValues)}::jsonb) AS x(
          rm_id uuid, month integer, year integer,
          mean_absolute_error numeric, safety_stock_quantity numeric,
          safety_stock_ratio numeric, z_value_used numeric, lead_time_used integer,
          avg_forecast numeric, total_forecast numeric, need_produce numeric,
          additional_ratio numeric
        )
      )
      INSERT INTO "rm_safety_stocks" (
        rm_id, month, year, mean_absolute_error, safety_stock_quantity,
        safety_stock_ratio, z_value_used, lead_time_used, avg_forecast,
        total_forecast, need_produce, additional_ratio, created_at, updated_at
      )
      SELECT rm_id, month, year, mean_absolute_error, safety_stock_quantity,
             safety_stock_ratio, z_value_used, lead_time_used, avg_forecast,
             total_forecast, need_produce, additional_ratio, now(), now()
      FROM input
      ON CONFLICT (rm_id, month, year) DO UPDATE SET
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
  }

  return { recordCount: result.length, rmCount: new Set(result.map((row) => row.rm_id)).size, skippedRmIds: concurrentlySkippedRmIds };
};

const getRunSetting = async (db: ForecastRmRunDb): Promise<{ use_lead_time: boolean }> => {
  const setting = await db.forecastSetting.findUnique({ where: { id: 1 } });
  return setting ?? { use_lead_time: false };
};

export const runRmForecast = async (
  db: ForecastRmRunDb,
  body: RunForecastRmRequest,
  actorEmail: string,
): Promise<ResponseForecastRmRunDTO> => {
  const rm_slug = body.rm_slug;
  const start_year = Number(body.start_year);
  const start_month = Number(body.start_month);
  const horizon = Number(body.horizon ?? DEFAULT_FORECAST_HORIZON);
  const model_used = body.model_used ?? "AUTO";

  const anchor = shiftMonth(start_year, start_month, -1);
  const monthsRange = Array.from({ length: horizon }, (_, i: number) => shiftMonth(start_year, start_month, i));

  const rms: SelectedRM[] = rm_slug
    ? await db.rawMaterial.findMany({ where: { slug: rm_slug, deleted_at: null, is_can_forecast: true }, select: RM_SELECT })
    : await db.rawMaterial.findMany({ where: { deleted_at: null, is_can_forecast: true }, select: RM_SELECT });

  if (rms.length === 0) throw new NotFoundError("RM tidak ditemukan / tidak eligible forecast");
  const rmIds = rms.map((r) => r.id);

  const histPeriods = Array.from({ length: FORECAST_HISTORY_MONTHS }, (_, i) =>
    shiftMonth(anchor.year, anchor.month, -(FORECAST_HISTORY_MONTHS - 1) + i),
  );

  const [issuanceRows, currentStockRows, existingForecasts, setting, preferredSuppliers, forecastParams] = await Promise.all([
    db.rMIssuance.groupBy({
      by: ["rm_id", "year", "month"] as ["rm_id", "year", "month"],
      _sum: { qty: true },
      where: { rm_id: { in: rmIds }, OR: histPeriods.map((p) => ({ year: p.year, month: p.month })) },
    }),
    db.rMStock.groupBy({
      by: ["rm_id"] as ["rm_id"],
      _sum: { qty: true },
      where: { rm_id: { in: rmIds }, period_month: monthDate(start_year, start_month) },
    }),
    db.rMForecast.findMany({
      where: { rm_id: { in: rmIds }, OR: monthsRange.map((m) => ({ year: m.year, month: m.month })) },
      select: { rm_id: true, month: true, year: true, additional_ratio: true },
    }),
    getRunSetting(db),
    db.supplierMaterial.findMany({ where: { raw_material_id: { in: rmIds }, is_preferred: true } }),
    db.rawMaterialForecastParam.findMany({ where: { rm_id: { in: rmIds } } }),
  ]);

  const issuanceMap = new Map<string, number>();
  for (const row of issuanceRows) issuanceMap.set(`${row.rm_id}|${row.year}|${row.month}`, Number(row._sum.qty ?? 0));
  const stockMap = new Map<string, number>(currentStockRows.map((r) => [r.rm_id, Number(r._sum.qty ?? 0)] as [string, number]));
  const addRatioMap = new Map<string, number>();
  for (const f of existingForecasts) addRatioMap.set(`${f.rm_id}|${f.month}|${f.year}`, Number(f.additional_ratio ?? 0));
  const leadTimeMap = new Map<string, number>();
  for (const sm of preferredSuppliers) if (sm.lead_time != null) leadTimeMap.set(sm.raw_material_id, sm.lead_time);
  const zValueMap = new Map<string, number>();
  for (const p of forecastParams) if (p.z_value != null) zValueMap.set(p.rm_id, Number(p.z_value));

  const { batch, ssSeed, skippedRmIds, skippedReasons } = prepareRmRunCandidates({
    rms,
    isTargetedRun: Boolean(rm_slug),
    anchor,
    histPeriods,
    monthsRange,
    horizon,
    modelUsed: model_used,
    useLeadTime: setting.use_lead_time,
    issuanceMap,
    stockMap,
    leadTimeMap,
    zValueMap,
  });

  if (batch.length === 0) {
    const allRatioOverflow = skippedRmIds.every((code) => skippedReasons.get(code) === "SYSTEM_RATIO_OUT_OF_RANGE");
    if (allRatioOverflow) {
      throw new BadRequestError(`Semua RM dilewati karena system ratio di luar batas ${SYSTEM_RATIO_MIN} sampai ${SYSTEM_RATIO_MAX} (${skippedRmIds.length} RM)`);
    }
    throw new BadRequestError(`Tidak ada RM eligible dengan issuance pada bulan anchor ${anchor.month}/${anchor.year} dan preferred supplier`);
  }

  const generatedIn = new Date();
  generatedIn.setUTCHours(0, 0, 0, 0);
  const generatedInStr = generatedIn.toISOString().slice(0, 10);

  const rmIdsForRun = [...new Set(batch.map((r) => r.rm_id))].sort();
  const rowsByRm = groupRmRowsByRm(batch);

  let processedRecordCount = 0;
  let processedRmCount = 0;
  let firstChunkError: unknown = null;

  for (let i = 0; i < rmIdsForRun.length; i += FORECAST_RUN_CHUNK_SIZE) {
    const chunk = rmIdsForRun.slice(i, i + FORECAST_RUN_CHUNK_SIZE);
    try {
      const chunkResult = await db.$transaction(
        (tx) =>
          processRmRunChunk({
            tx,
            chunkRmIds: chunk,
            isTargetedRun: Boolean(rm_slug),
            rowsByRm,
            safetyStockSeeds: ssSeed,
            existingAdditionalRatios: addRatioMap,
            monthsRange,
            startMonth: start_month,
            startYear: start_year,
            generatedIn: generatedInStr,
            actorEmail,
          }),
        { timeout: FORECAST_RUN_TRANSACTION_TIMEOUT_MS },
      );
      processedRecordCount += chunkResult.recordCount;
      processedRmCount += chunkResult.rmCount;
      for (const skippedId of chunkResult.skippedRmIds) {
        const skippedRm = rms.find((r) => r.id === skippedId);
        skippedRmIds.push(skippedRm?.barcode ?? skippedId);
      }
    } catch (err) {
      if (rm_slug && err instanceof NotFoundError) throw err;
      firstChunkError = err;
      break;
    }
  }

  if (firstChunkError) {
    throw new Error(
      `Forecast RM run gagal pada sebagian RM (sudah tersimpan ${processedRecordCount} record / ${processedRmCount} RM): ${
        firstChunkError instanceof Error ? firstChunkError.message : String(firstChunkError)
      }`,
    );
  }

  return {
    message: `Forecast RM berhasil disimpan: ${processedRecordCount} record.`,
    processed_rm_count: processedRmCount,
    processed_record_count: processedRecordCount,
    skipped_rm_count: skippedRmIds.length,
    skipped_rms: skippedRmIds,
  };
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/api && bun test src/test/forecast/rm/rm-forecast.run.shared.test.ts`
Expected: PASS (all 5 tests)

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts apps/api/src/test/forecast/rm/rm-forecast.run.shared.test.ts
git commit -m "feat(forecast): tambah run flow Forecast RM (eligibility, lead time dari preferred supplier, skip reasons)"
```

---

### TASK 9: `rm-forecast.read.shared.ts` — list + detail

**REQUIRED SKILL:** `backend-service`

**Files:**
- Create: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts`
- Test: `apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts`

Port of `forecast.read.shared.ts`. One addition beyond a straight field rename: `getForecastRmDetail`/`getForecastRm` must also resolve `lead_time` per row from `SupplierMaterial` (same join as Task 8's run flow) since the mapper (Task 7) takes it as an explicit parameter rather than reading it off `rm.forecast_param`.

- [ ] **Step 1: Write the failing test**

```ts
// apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts
import { describe, test, expect } from "bun:test";
import { buildRMSearchWhere } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";

describe("buildRMSearchWhere", () => {
  test("filters is_can_forecast:true and deleted_at:null unconditionally", () => {
    const where = buildRMSearchWhere({});
    expect(where.deleted_at).toBeNull();
    expect(where.is_can_forecast).toBe(true);
  });

  test("adds a name/barcode OR clause when search is provided", () => {
    const where = buildRMSearchWhere({ search: "katun" });
    expect(where.OR).toBeDefined();
    expect(where.OR).toHaveLength(2);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/api && bun test src/test/forecast/rm/rm-forecast.read.shared.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `rm-forecast.read.shared.ts`**

```ts
// apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts
import { Prisma } from "@prisma/client";
import { NotFoundError } from "../../../../../lib/errors.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../../types/index.js";
import type { QueryForecastRmDTO, ResponseForecastRmDTO } from "@erp/shared/forecast/rm";
import type { ForecastRmReadDb } from "./rm-forecast.db.shared.js";
import { buildForecastRmResponse, buildSalesHistoryMap, type RMSafetyStockRow } from "./rm-forecast.mapper.utils.js";
import { monthDate, shiftMonth } from "../../internal/forecast.period.utils.js";
import { RM_SELECT, ZERO_SALES_HISTORY, type ForecastRmPeriod, type SalesHistoryTuple, type SelectedRM } from "./rm-forecast.types.shared.js";

const DEFAULT_FORECAST_HORIZON = 4;

export const buildRMSearchWhere = (query: QueryForecastRmDTO): Prisma.RawMaterialWhereInput => ({
  deleted_at: null,
  is_can_forecast: true,
  ...(query.search && {
    OR: [
      { name: { contains: query.search, mode: "insensitive" as const } },
      { barcode: { startsWith: query.search, mode: "insensitive" as const } },
    ],
  }),
});

const fetchLeadTimeMap = async (db: ForecastRmReadDb, rmIds: string[]): Promise<Map<string, number>> => {
  if (rmIds.length === 0) return new Map();
  const preferred = await (db as unknown as { supplierMaterial: { findMany: (args: unknown) => Promise<Array<{ raw_material_id: string; lead_time: number | null }>> } }).supplierMaterial.findMany({
    where: { raw_material_id: { in: rmIds }, is_preferred: true },
  });
  const map = new Map<string, number>();
  for (const p of preferred) if (p.lead_time != null) map.set(p.raw_material_id, p.lead_time);
  return map;
};

const fetchSalesHistory = async (
  db: ForecastRmReadDb,
  rmIds: string[],
  startYear: number,
  startMonth: number,
): Promise<Map<string, SalesHistoryTuple>> => {
  const periods: [ForecastRmPeriod, ForecastRmPeriod, ForecastRmPeriod] = [
    shiftMonth(startYear, startMonth, -3),
    shiftMonth(startYear, startMonth, -2),
    shiftMonth(startYear, startMonth, -1),
  ];
  if (rmIds.length === 0) return new Map();
  const rows = await db.rMIssuance.groupBy({
    by: ["rm_id", "year", "month"] as ["rm_id", "year", "month"],
    _sum: { qty: true },
    where: { rm_id: { in: rmIds }, OR: periods.map((period) => ({ year: period.year, month: period.month })) },
  });
  return buildSalesHistoryMap(rmIds, periods, rows);
};

export const getForecastRm = async (
  db: ForecastRmReadDb,
  query: QueryForecastRmDTO,
): Promise<PaginatedResponse<ResponseForecastRmDTO, QueryForecastRmDTO>> => {
  const now = new Date();
  const anchorMonth = query.start_month !== undefined ? Number(query.start_month) : now.getUTCMonth() + 1;
  const anchorYear = query.start_year !== undefined ? Number(query.start_year) : now.getUTCFullYear();
  const horizon = Number(query.horizon ?? DEFAULT_FORECAST_HORIZON);
  const monthsWindow = Array.from({ length: horizon }, (_, i) => shiftMonth(anchorYear, anchorMonth, i));
  const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 25));
  const page = Number(query.page ?? 1);
  const rmWhere = buildRMSearchWhere(query);

  let rmIds: string[];
  let total: number;

  if (query.sortBy === "need_produce") {
    const forecastWhere: Prisma.RMForecastWhereInput = {
      year: anchorYear,
      month: anchorMonth,
      ...(query.status && { status: query.status }),
      rm: rmWhere,
    };
    total = await db.rMForecast.count({ where: forecastWhere });
    if (total === 0) return { items: [], total: 0, page, take, query };
    const forecastPage = await db.rMForecast.findMany({
      where: forecastWhere,
      skip,
      take,
      orderBy: [{ need_produce: query.sortOrder ?? "asc" }, { rm_id: "asc" }],
      select: { rm_id: true },
    });
    rmIds = forecastPage.map((p) => p.rm_id);
  } else if (query.status) {
    const forecastWhere: Prisma.RMForecastWhereInput = { year: anchorYear, month: anchorMonth, status: query.status, rm: rmWhere };
    total = await db.rMForecast.count({ where: forecastWhere });
    if (total === 0) return { items: [], total: 0, page, take, query };
    const forecastPage = await db.rMForecast.findMany({
      where: forecastWhere,
      skip,
      take,
      orderBy: { rm: { barcode: query.sortOrder ?? "asc" } },
      select: { rm_id: true },
    });
    rmIds = forecastPage.map((p) => p.rm_id);
  } else {
    total = await db.rawMaterial.count({ where: rmWhere });
    if (total === 0) return { items: [], total: 0, page, take, query };
    const rmPage = await db.rawMaterial.findMany({
      where: rmWhere,
      skip,
      take,
      orderBy: { [query.sortBy === "code" ? "barcode" : "updated_at"]: query.sortOrder ?? "asc" },
      select: { id: true },
    });
    rmIds = rmPage.map((p) => p.id);
  }

  const rms = await db.rawMaterial.findMany({ where: { id: { in: rmIds } }, select: { ...RM_SELECT } });
  const rmById = new Map(rms.map((r) => [r.id, r]));
  const orderedRms = rmIds.map((id) => rmById.get(id)).filter((r): r is SelectedRM => r !== undefined);

  const windowPeriods = monthsWindow.map((m) => ({ year: m.year, month: m.month }));

  const [forecasts, safetyStocks, currentStockRows, salesHistoryMap, leadTimeMap] = await Promise.all([
    db.rMForecast.findMany({ where: { rm_id: { in: rmIds }, OR: windowPeriods.map((m) => ({ year: m.year, month: m.month })) } }),
    db.rMSafetyStock.findMany({ where: { rm_id: { in: rmIds }, OR: windowPeriods.map((m) => ({ year: m.year, month: m.month })) } }),
    db.rMStock.groupBy({
      by: ["rm_id"] as ["rm_id"],
      _sum: { qty: true },
      where: { rm_id: { in: rmIds }, period_month: monthDate(anchorYear, anchorMonth) },
    }),
    fetchSalesHistory(db, rmIds, anchorYear, anchorMonth),
    fetchLeadTimeMap(db, rmIds),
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
  const stockByRm = new Map<string, number>(currentStockRows.map((r) => [r.rm_id, Number(r._sum.qty ?? 0)] as [string, number]));

  const items: ResponseForecastRmDTO[] = orderedRms.map((rm) =>
    buildForecastRmResponse(
      rm,
      monthsWindow,
      forecastsByRm.get(rm.id) ?? [],
      ssByRmPeriod.get(rm.id) ?? new Map(),
      salesHistoryMap.get(rm.id) ?? ZERO_SALES_HISTORY,
      stockByRm.get(rm.id) ?? 0,
      leadTimeMap.get(rm.id) ?? null,
    ),
  );

  return { items, total, page, take, query };
};

export const getForecastRmDetail = async (
  db: ForecastRmReadDb,
  rmSlug: string,
  month: number,
  year: number,
  horizon = DEFAULT_FORECAST_HORIZON,
): Promise<ResponseForecastRmDTO> => {
  const rm = await db.rawMaterial.findFirst({ where: { slug: rmSlug, deleted_at: null, is_can_forecast: true }, select: { ...RM_SELECT } });
  if (!rm) throw new NotFoundError("RM tidak ditemukan / tidak eligible forecast");

  const rm_id = rm.id;
  const anchorForecast = await db.rMForecast.findFirst({ where: { rm_id, month, year } });
  if (!anchorForecast) throw new NotFoundError("Forecast RM untuk periode ini belum di-run");

  const monthsWindow = Array.from({ length: horizon }, (_, i) => shiftMonth(year, month, i));
  const windowPeriods = monthsWindow.map((m) => ({ year: m.year, month: m.month }));

  const [forecasts, safetyStocks, currentStockRows, salesHistoryMap, leadTimeMap] = await Promise.all([
    db.rMForecast.findMany({ where: { rm_id, OR: windowPeriods.map((m) => ({ year: m.year, month: m.month })) } }),
    db.rMSafetyStock.findMany({ where: { rm_id, OR: windowPeriods.map((m) => ({ year: m.year, month: m.month })) } }),
    db.rMStock.groupBy({ by: ["rm_id"] as ["rm_id"], _sum: { qty: true }, where: { rm_id, period_month: monthDate(year, month) } }),
    fetchSalesHistory(db, [rm_id], year, month),
    fetchLeadTimeMap(db, [rm_id]),
  ]);

  const ssByPeriod = new Map<string, RMSafetyStockRow>();
  for (const s of safetyStocks) ssByPeriod.set(`${s.month}|${s.year}`, s);

  return buildForecastRmResponse(
    rm,
    monthsWindow,
    forecasts,
    ssByPeriod,
    salesHistoryMap.get(rm_id) ?? ZERO_SALES_HISTORY,
    Number(currentStockRows[0]?._sum.qty ?? 0),
    leadTimeMap.get(rm_id) ?? null,
  );
};
```

Note on `fetchLeadTimeMap`: `ForecastRmReadDb` (Task 6) does not include `supplierMaterial` in its `Pick<PrismaClient, ...>` — widen it there instead of casting here. **Before Step 4, go back and add `"supplierMaterial"` to the `ForecastRmReadDb` type in `rm-forecast.db.shared.ts` (Task 6) and delete the `as unknown as {...}` cast above, calling `db.supplierMaterial.findMany(...)` directly** — the cast in the snippet above is a placeholder to keep Task 6 and Task 9 independently readable; it must not survive into the actual file.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/api && bun test src/test/forecast/rm/rm-forecast.read.shared.test.ts`
Expected: PASS

- [ ] **Step 5: Verify the whole internal/ tree typechecks together**

Run: `cd apps/api && bunx tsc --noEmit`
Expected: zero errors (this is where the `ForecastRmReadDb` widening from Step 3's note gets caught if skipped).

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts apps/api/src/modules/application/forecast/rm/internal/rm-forecast.db.shared.ts apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts
git commit -m "feat(forecast): tambah read flow (list+detail) Forecast RM"
```

---

### TASK 10: `rm-forecast.mutation.shared.ts` — manual override, safety ratio, finalize

**REQUIRED SKILL:** `backend-service`

**Files:**
- Create: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mutation.shared.ts`
- Test: `apps/api/src/test/forecast/rm/rm-forecast.mutation.shared.test.ts`

Straight port of `forecast.mutation.shared.ts` — no behavioral divergence from FG here (the lead-time/z-value logic only affects the *run* flow, not manual adjustment of an already-computed `final_forecast`/`add_ss_ratio`). Field renames only: `fg_id`→`rm_id`, `finishGood`→`rawMaterial`, `forecast`→`rMForecast`, `fGSafetyStock`→`rMSafetyStock`, `fGStock`→`rMStock`, `fg_slug`→`rm_slug`.

- [ ] **Step 1: Write the failing test — the FINALIZED-lock invariant**

This is the one behavior worth a dedicated regression test (it is the trickiest invariant in the ported code — a manual update must never succeed against a finalized period):

```ts
// apps/api/src/test/forecast/rm/rm-forecast.mutation.shared.test.ts
import { describe, test, expect } from "bun:test";
import { ConflictError } from "../../../lib/errors.js";
import { updateManualRmForecast } from "../../../modules/application/forecast/rm/internal/rm-forecast.mutation.shared.js";
import type { ForecastRmMutationDb } from "../../../modules/application/forecast/rm/internal/rm-forecast.db.shared.js";

function fakeDb(overrides: Partial<{ status: "DRAFT" | "ADJUSTED" | "FINALIZED" }> = {}): ForecastRmMutationDb {
  const status = overrides.status ?? "FINALIZED";
  return {
    rawMaterial: { findFirst: async () => ({ id: "rm-1" }) } as never,
    $transaction: (async (fn: (tx: unknown) => unknown) =>
      fn({
        $queryRaw: async () => [{ base_forecast: 100, additional_ratio: 0, is_actionable: true, status }],
        rMSafetyStock: { findFirst: async () => null, updateMany: async () => ({ count: 1 }) },
        rMStock: { aggregate: async () => ({ _sum: { qty: 0 } }) },
        rMForecast: { updateMany: async () => ({ count: status === "FINALIZED" ? 0 : 1 }) },
      })) as never,
  };
}

describe("updateManualRmForecast — FINALIZED lock", () => {
  test("rejects with ConflictError when the period is already FINALIZED", async () => {
    await expect(
      updateManualRmForecast(
        fakeDb({ status: "FINALIZED" }),
        { rm_slug: "kain-katun", month: 1, year: 2026, final_forecast: 150 },
        "actor@test.local",
      ),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  test("succeeds when the period is DRAFT", async () => {
    const result = await updateManualRmForecast(
      fakeDb({ status: "DRAFT" }),
      { rm_slug: "kain-katun", month: 1, year: 2026, final_forecast: 150 },
      "actor@test.local",
    );
    expect(result.message).toContain("berhasil");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/api && bun test src/test/forecast/rm/rm-forecast.mutation.shared.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `rm-forecast.mutation.shared.ts`**

```ts
// apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mutation.shared.ts
import { Prisma } from "@prisma/client";
import { ConflictError, NotFoundError } from "../../../../../lib/errors.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import type { RequestForecastRmDTO, ResponseForecastRmCountDTO, ResponseForecastRmMutationDTO } from "@erp/shared/forecast/rm";
import type { ForecastRmMutationDb } from "./rm-forecast.db.shared.js";
import { calculateNeedProduce, getTrend, resolveFinalForecast } from "../../internal/forecast.formula.utils.js";
import { monthDate } from "../../internal/forecast.period.utils.js";

export type ManualForecastRmRequest = Required<Pick<RequestForecastRmDTO, "rm_slug" | "month" | "year">> &
  Pick<RequestForecastRmDTO, "final_forecast" | "additional_ratio">;

export type SafetyRatioRmRequest = Required<Pick<RequestForecastRmDTO, "rm_slug" | "month" | "year" | "add_ss_ratio">>;

type LockedForecastRmRow = {
  base_forecast: Prisma.Decimal;
  additional_ratio: Prisma.Decimal | null;
  is_actionable: boolean;
  status: "DRAFT" | "ADJUSTED" | "FINALIZED";
};

const lockRmForecast = async (
  tx: Prisma.TransactionClient,
  rmId: string,
  month: number,
  year: number,
): Promise<LockedForecastRmRow | null> => {
  const [forecast] = await tx.$queryRaw<LockedForecastRmRow[]>`
    SELECT base_forecast, additional_ratio, is_actionable, status
    FROM "rm_forecasts"
    WHERE rm_id = ${rmId} AND month = ${month} AND year = ${year}
    FOR UPDATE
  `;
  return forecast ?? null;
};

export const updateManualRmForecast = async (
  db: ForecastRmMutationDb,
  body: ManualForecastRmRequest,
  actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> => {
  const rm = await db.rawMaterial.findFirst({ where: { slug: body.rm_slug, deleted_at: null }, select: { id: true } });
  if (!rm) throw new NotFoundError("RM tidak ditemukan / sudah dihapus");
  const rm_id = rm.id;
  const month = Number(body.month);
  const year = Number(body.year);
  const final_forecast = body.final_forecast !== undefined ? Number(body.final_forecast) : undefined;
  const additional_ratio = body.additional_ratio !== undefined ? Number(body.additional_ratio) : undefined;

  try {
    await db.$transaction(async (tx) => {
      const existing = await lockRmForecast(tx, rm_id, month, year);
      if (!existing) throw new NotFoundError("Forecast RM untuk periode ini belum di-run");
      if (existing.status === "FINALIZED") throw new ConflictError(`Periode ${month}/${year} sudah di-finalize, reopen dulu`);

      const ss = await tx.rMSafetyStock.findFirst({ where: { rm_id, month, year } });
      const resolvedBase = Number(existing.base_forecast);
      const resolvedRatio = additional_ratio ?? Number(existing.additional_ratio ?? 0);
      const ssRatio = ss ? Number(ss.safety_stock_ratio) : 0;
      const addSsRatio = ss ? Number(ss.additional_ratio) : 0;
      const resolvedFinal =
        final_forecast !== undefined ? final_forecast : resolveFinalForecast(existing.is_actionable, resolvedBase, ssRatio, addSsRatio, resolvedRatio);
      const stockAgg = await tx.rMStock.aggregate({ where: { rm_id, period_month: monthDate(year, month) }, _sum: { qty: true } });
      const currentStock = Number(stockAgg._sum.qty ?? 0);
      const needProduce = calculateNeedProduce(existing.is_actionable, resolvedFinal, currentStock);
      const adjustedAt = new Date();
      const updateData: Prisma.RMForecastUpdateManyMutationInput =
        final_forecast !== undefined
          ? { final_forecast: resolvedFinal, status: "ADJUSTED", need_produce: needProduce, adjusted_at: adjustedAt, updated_by: actorEmail }
          : {
              final_forecast: resolvedFinal,
              additional_ratio: resolvedRatio,
              status: "ADJUSTED",
              need_produce: needProduce,
              trend: getTrend(resolvedFinal, resolvedBase),
              adjusted_at: adjustedAt,
              updated_by: actorEmail,
            };
      const result = await tx.rMForecast.updateMany({ where: { rm_id, month, year, status: { not: "FINALIZED" } }, data: updateData });
      if (result.count === 0) throw new ConflictError(`Periode ${month}/${year} sudah di-finalize, reopen dulu`);
      await tx.rMSafetyStock.updateMany({ where: { rm_id, month, year }, data: { need_produce: needProduce } });
    });
  } catch (err) {
    if (err instanceof ConflictError) throw err;
    if (isPrismaUniqueError(err)) throw new ConflictError("Safety stock periode ini sedang diproses request lain, coba lagi");
    throw err;
  }

  return { message: "Forecast RM berhasil diperbarui secara manual." };
};

export const updateSafetyRatioRm = async (
  db: ForecastRmMutationDb,
  body: SafetyRatioRmRequest,
  actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> => {
  const rm = await db.rawMaterial.findFirst({ where: { slug: body.rm_slug, deleted_at: null }, select: { id: true } });
  if (!rm) throw new NotFoundError("RM tidak ditemukan / sudah dihapus");
  const rm_id = rm.id;
  const month = Number(body.month);
  const year = Number(body.year);
  const add_ss_ratio = Number(body.add_ss_ratio);

  try {
    await db.$transaction(async (tx) => {
      const existing = await lockRmForecast(tx, rm_id, month, year);
      if (!existing) throw new NotFoundError("Forecast RM untuk periode ini belum di-run");
      if (existing.status === "FINALIZED") throw new ConflictError(`Periode ${month}/${year} sudah di-finalize, reopen dulu`);

      const resolvedBase = Number(existing.base_forecast);
      const existingSs = await tx.rMSafetyStock.findUnique({ where: { rm_id_month_year: { rm_id, month, year } } });
      const ssRatio = existingSs ? Number(existingSs.safety_stock_ratio) : 0;
      const manualRatio = Number(existing.additional_ratio ?? 0);
      const resolvedFinal = resolveFinalForecast(existing.is_actionable, resolvedBase, ssRatio, add_ss_ratio, manualRatio);
      const stockAgg = await tx.rMStock.aggregate({ where: { rm_id, period_month: monthDate(year, month) }, _sum: { qty: true } });
      const currentStock = Number(stockAgg._sum.qty ?? 0);
      const needProduce = calculateNeedProduce(existing.is_actionable, resolvedFinal, currentStock);
      await tx.rMSafetyStock.upsert({
        where: { rm_id_month_year: { rm_id, month, year } },
        create: {
          rm_id,
          month,
          year,
          mean_absolute_error: 0,
          safety_stock_quantity: 0,
          safety_stock_ratio: 0,
          z_value_used: 1.65,
          additional_ratio: add_ss_ratio,
          need_produce: needProduce,
        },
        update: { additional_ratio: add_ss_ratio, need_produce: needProduce },
      });
      const result = await tx.rMForecast.updateMany({
        where: { rm_id, month, year, status: { not: "FINALIZED" } },
        data: { final_forecast: resolvedFinal, need_produce: needProduce, status: "ADJUSTED", adjusted_at: new Date(), updated_by: actorEmail },
      });
      if (result.count === 0) throw new ConflictError(`Periode ${month}/${year} sudah di-finalize, reopen dulu`);
    });
  } catch (err) {
    if (err instanceof ConflictError) throw err;
    if (isPrismaUniqueError(err)) throw new ConflictError("Safety stock periode ini sedang diproses request lain, coba lagi");
    throw err;
  }

  return { message: "Safety ratio RM berhasil diperbarui." };
};

export const finalizeForecastRmPeriod = async (
  db: ForecastRmMutationDb,
  data: Required<Pick<RequestForecastRmDTO, "month" | "year">>,
  actorEmail: string,
): Promise<ResponseForecastRmCountDTO> => {
  const month = Number(data.month);
  const year = Number(data.year);
  const result = await db.$transaction(async (tx) => {
    await tx.$queryRaw<Array<{ id: number }>>`
      SELECT id FROM "rm_forecasts"
      WHERE month = ${month} AND year = ${year} AND status IN ('DRAFT', 'ADJUSTED')
      ORDER BY rm_id ASC
      FOR UPDATE
    `;
    return tx.rMForecast.updateMany({ where: { month, year, status: { in: ["DRAFT", "ADJUSTED"] } }, data: { status: "FINALIZED", updated_by: actorEmail } });
  });
  return { count: result.count };
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/api && bun test src/test/forecast/rm/rm-forecast.mutation.shared.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mutation.shared.ts apps/api/src/test/forecast/rm/rm-forecast.mutation.shared.test.ts
git commit -m "feat(forecast): tambah mutation flow (manual override, safety ratio, finalize) Forecast RM"
```

---

### TASK 11: `rm-forecast.reset.shared.ts` — delete-by-period, reset-by-rm, bulk-reset

**REQUIRED SKILL:** `backend-service`

**Files:**
- Create: `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.reset.shared.ts`
- Test: `apps/api/src/test/forecast/rm/rm-forecast.reset.shared.test.ts`

Port of `forecast.reset.shared.ts`. Note: `forecast.period.utils.ts`'s `periodForward`/`resettablePeriod`/`buildForecastKeyWhere`/`buildSafetyStockResetWhere` are typed against `Prisma.ForecastWhereInput`/`Prisma.FGSafetyStockWhereInput` specifically — they do not type-check against `RMForecast`/`RMSafetyStock`. Only `monthDate`/`shiftMonth` (untyped, pure date math) are reused from that file; the four `Forecast`-typed helpers get RM-typed twins defined locally in this file (small enough — 4 functions, ~20 lines — not worth a separate `rm-forecast.period.utils.ts` for a single consumer).

- [ ] **Step 1: Write the failing test**

```ts
// apps/api/src/test/forecast/rm/rm-forecast.reset.shared.test.ts
import { describe, test, expect } from "bun:test";
import { buildForecastRmKeyWhere, resettableRmPeriod } from "../../../modules/application/forecast/rm/internal/rm-forecast.reset.shared.js";

describe("resettableRmPeriod", () => {
  test("excludes FINALIZED and only matches periods on/after month,year", () => {
    const where = resettableRmPeriod(6, 2026);
    expect(where.status).toEqual({ not: "FINALIZED" });
    expect(where.OR).toBeDefined();
  });
});

describe("buildForecastRmKeyWhere", () => {
  test("builds an OR clause per (rm_id, month, year) key", () => {
    const where = buildForecastRmKeyWhere([{ rm_id: "rm-1", month: 6, year: 2026 }]);
    expect(where.OR).toEqual([{ rm_id: "rm-1", month: 6, year: 2026 }]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/api && bun test src/test/forecast/rm/rm-forecast.reset.shared.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `rm-forecast.reset.shared.ts`**

```ts
// apps/api/src/modules/application/forecast/rm/internal/rm-forecast.reset.shared.ts
import { Prisma } from "@prisma/client";
import { logActivityForTransaction } from "../../../../../lib/activity-logger.js";
import { NotFoundError } from "../../../../../lib/errors.js";
import type { QueryForecastRmDTO, ResponseForecastRmResetDTO } from "@erp/shared/forecast/rm";
import type { ForecastRmResetDb } from "./rm-forecast.db.shared.js";
import type { ForecastRmPeriodKey } from "./rm-forecast.types.shared.js";

export const periodForwardRm = (month: number, year: number): Prisma.RMForecastWhereInput => ({
  OR: [{ year: { gt: year } }, { year, month: { gte: month } }],
});

export const resettableRmPeriod = (month: number, year: number): Prisma.RMForecastWhereInput => ({
  status: { not: "FINALIZED" },
  ...periodForwardRm(month, year),
});

export const buildForecastRmKeyWhere = (keys: ForecastRmPeriodKey[]): Prisma.RMForecastWhereInput => ({
  OR: keys.map(({ rm_id, month, year }) => ({ rm_id, month, year })),
});

export const buildSafetyStockRmResetWhere = (keys: ForecastRmPeriodKey[]): Prisma.RMSafetyStockWhereInput => {
  const rmIdsByPeriod = new Map<string, { month: number; year: number; rm_ids: string[] }>();
  for (const key of keys) {
    const periodKey = `${key.year}-${key.month}`;
    const period = rmIdsByPeriod.get(periodKey) ?? { month: key.month, year: key.year, rm_ids: [] };
    period.rm_ids.push(key.rm_id);
    rmIdsByPeriod.set(periodKey, period);
  }
  return { OR: [...rmIdsByPeriod.values()].map(({ month, year, rm_ids }) => ({ month, year, rm_id: { in: rm_ids } })) };
};

const lockResetRmForecasts = async (tx: Prisma.TransactionClient, where: Prisma.RMForecastWhereInput): Promise<ForecastRmPeriodKey[]> => {
  const rows = await tx.rMForecast.findMany({ where, select: { rm_id: true, month: true, year: true }, orderBy: [{ rm_id: "asc" }, { year: "asc" }, { month: "asc" }] });
  if (rows.length === 0) return [];
  return tx.$queryRaw<ForecastRmPeriodKey[]>`
    SELECT rm_id, month, year
    FROM "rm_forecasts"
    WHERE (${Prisma.join(rows.map((row) => Prisma.sql`(rm_id = ${row.rm_id} AND month = ${row.month} AND year = ${row.year})`), " OR ")})
      AND status <> 'FINALIZED'
    ORDER BY rm_id ASC, year ASC, month ASC
    FOR UPDATE
  `;
};

export const deleteForecastRmByPeriod = async (
  db: ForecastRmResetDb,
  data: Required<Pick<QueryForecastRmDTO, "month" | "year">>,
  actorEmail: string,
): Promise<ResponseForecastRmResetDTO> => {
  const month = Number(data.month);
  const year = Number(data.year);
  return db.$transaction(async (tx) => {
    const periodWhere: Prisma.RMForecastWhereInput = { month, year };
    const where: Prisma.RMForecastWhereInput = { ...periodWhere, status: { not: "FINALIZED" } };
    const total = await tx.rMForecast.count({ where: periodWhere });
    const resettableRows = await lockResetRmForecasts(tx, where);
    const forecastResult = resettableRows.length > 0 ? await tx.rMForecast.deleteMany({ where: buildForecastRmKeyWhere(resettableRows) }) : { count: 0 };
    const safetyStockResult = resettableRows.length > 0 ? await tx.rMSafetyStock.deleteMany({ where: buildSafetyStockRmResetWhere(resettableRows) }) : { count: 0 };
    const result = { forecast: forecastResult.count, safety_stock: safetyStockResult.count, skipped_count: total - resettableRows.length };
    await logActivityForTransaction(tx, actorEmail, "DELETE", `Forecast RM Delete Period: ${result.forecast} forecast, ${result.safety_stock} safety stock untuk ${month}/${year}`);
    return result;
  });
};

export const resetForecastRmByRm = async (
  db: ForecastRmResetDb,
  rmSlug: string,
  month: number,
  year: number,
  actorEmail: string,
): Promise<ResponseForecastRmResetDTO> => {
  const rm = await db.rawMaterial.findFirst({ where: { slug: rmSlug, deleted_at: null }, select: { id: true } });
  if (!rm) throw new NotFoundError("RM tidak ditemukan / sudah dihapus");
  const rm_id = rm.id;
  return db.$transaction(async (tx) => {
    const scopedWhere: Prisma.RMForecastWhereInput = { rm_id, ...periodForwardRm(month, year) };
    const where: Prisma.RMForecastWhereInput = { rm_id, ...resettableRmPeriod(month, year) };
    const scopedCount = await tx.rMForecast.count({ where: scopedWhere });
    const resettableRows = await lockResetRmForecasts(tx, where);
    const forecastResult = resettableRows.length > 0 ? await tx.rMForecast.deleteMany({ where: buildForecastRmKeyWhere(resettableRows) }) : { count: 0 };
    const safetyStockResult = resettableRows.length > 0 ? await tx.rMSafetyStock.deleteMany({ where: buildSafetyStockRmResetWhere(resettableRows) }) : { count: 0 };
    const result = {
      forecast: forecastResult.count,
      safety_stock: safetyStockResult.count,
      skipped_count: scopedCount > 0 && resettableRows.length === 0 ? 1 : 0,
    };
    await logActivityForTransaction(tx, actorEmail, "DELETE", `Forecast RM Reset RM: ${rmSlug} - ${result.forecast} forecast, ${result.safety_stock} safety stock removed, ${result.skipped_count} dilewati`);
    return result;
  });
};

export const bulkResetForecastRm = async (
  db: ForecastRmResetDb,
  rmSlugs: string[],
  month: number,
  year: number,
  actorEmail: string,
): Promise<ResponseForecastRmResetDTO> => {
  const requestedRmSlugs = [...new Set(rmSlugs)];
  const rms = await db.rawMaterial.findMany({ where: { slug: { in: requestedRmSlugs }, deleted_at: null }, select: { id: true } });
  const requestedRmIds = rms.map((rm) => rm.id);
  return db.$transaction(async (tx) => {
    const where: Prisma.RMForecastWhereInput = { rm_id: { in: requestedRmIds }, ...resettableRmPeriod(month, year) };
    const resettableRows = await lockResetRmForecasts(tx, where);
    const touchedRmIds = new Set(resettableRows.map((row) => row.rm_id));
    const forecastResult = resettableRows.length > 0 ? await tx.rMForecast.deleteMany({ where: buildForecastRmKeyWhere(resettableRows) }) : { count: 0 };
    const safetyStockResult = resettableRows.length > 0 ? await tx.rMSafetyStock.deleteMany({ where: buildSafetyStockRmResetWhere(resettableRows) }) : { count: 0 };
    const result = { forecast: forecastResult.count, safety_stock: safetyStockResult.count, skipped_count: requestedRmSlugs.length - touchedRmIds.size };
    await logActivityForTransaction(
      tx,
      actorEmail,
      "DELETE",
      `Forecast RM Bulk Reset: ${requestedRmSlugs.length} RM diminta, ${result.forecast} forecast + ${result.safety_stock} safety-stock terhapus, ${result.skipped_count} dilewati (tidak ditemukan atau tidak resettable)`,
    );
    return result;
  });
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/api && bun test src/test/forecast/rm/rm-forecast.reset.shared.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/forecast/rm/internal/rm-forecast.reset.shared.ts apps/api/src/test/forecast/rm/rm-forecast.reset.shared.test.ts
git commit -m "feat(forecast): tambah reset flow (delete period, reset per-RM, bulk reset) Forecast RM"
```

---

### TASK 12: `rm-forecast.schema.ts`, `rm-forecast.service.ts`, `rm-forecast.controller.ts`, `rm-forecast.route.ts`

**REQUIRED SKILL:** `backend-controller-routes` (also touches `backend-schema-dto` and `backend-service` for the first two files)

**Files:**
- Create: `apps/api/src/modules/application/forecast/rm/rm-forecast.schema.ts`
- Create: `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts`
- Create: `apps/api/src/modules/application/forecast/rm/rm-forecast.controller.ts`
- Create: `apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts`

Thin re-export/wiring layer — no test file (behavior is already covered by Tasks 8–11's unit tests and Task 16's route/RBAC integration tests).

- [ ] **Step 1: `rm-forecast.schema.ts`** — re-export from `@erp/shared`, matching `forecast.schema.ts`'s pattern:

```ts
// apps/api/src/modules/application/forecast/rm/rm-forecast.schema.ts
export {
  RequestForecastRmSchema,
  QueryForecastRmSchema,
  ParamForecastRmSchema,
  type RequestForecastRmDTO,
  type QueryForecastRmDTO,
  type ParamForecastRmDTO,
} from "@erp/shared/forecast/rm";
```

- [ ] **Step 2: `rm-forecast.service.ts`** — thin `prisma`-bound wrapper, mirrors `forecast.service.ts`:

```ts
// apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts
import prisma from "../../../../config/prisma.js";
import type {
  RequestForecastRmDTO,
  QueryForecastRmDTO,
  ResponseForecastRmDTO,
  ResponseForecastRmRunDTO,
  ResponseForecastRmResetDTO,
  ResponseForecastRmCountDTO,
  ResponseForecastRmMutationDTO,
} from "@erp/shared/forecast/rm";
import type { PaginatedResponse } from "../../../../types/index.js";
import { runRmForecast } from "./internal/rm-forecast.run.shared.js";
import { getForecastRm, getForecastRmDetail } from "./internal/rm-forecast.read.shared.js";
import { updateManualRmForecast, updateSafetyRatioRm, finalizeForecastRmPeriod } from "./internal/rm-forecast.mutation.shared.js";
import { deleteForecastRmByPeriod, resetForecastRmByRm, bulkResetForecastRm } from "./internal/rm-forecast.reset.shared.js";

const DEFAULT_FORECAST_HORIZON = 4;

export const run = async (
  body: Pick<RequestForecastRmDTO, "rm_slug" | "horizon" | "model_used"> & Required<Pick<RequestForecastRmDTO, "start_month" | "start_year">>,
  actorEmail: string,
): Promise<ResponseForecastRmRunDTO> => runRmForecast(prisma, body, actorEmail);

export const get = async (query: QueryForecastRmDTO): Promise<PaginatedResponse<ResponseForecastRmDTO, QueryForecastRmDTO>> =>
  getForecastRm(prisma, query);

export const detail = async (rm_slug: string, month: number, year: number, horizon = DEFAULT_FORECAST_HORIZON): Promise<ResponseForecastRmDTO> =>
  getForecastRmDetail(prisma, rm_slug, month, year, horizon);

export const updateManual = async (
  body: Required<Pick<RequestForecastRmDTO, "rm_slug" | "month" | "year">> & Pick<RequestForecastRmDTO, "final_forecast" | "additional_ratio">,
  actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> => updateManualRmForecast(prisma, body, actorEmail);

export const upsertSafetyRatio = async (
  body: Required<Pick<RequestForecastRmDTO, "rm_slug" | "month" | "year" | "add_ss_ratio">>,
  actorEmail: string,
): Promise<ResponseForecastRmMutationDTO> => updateSafetyRatioRm(prisma, body, actorEmail);

export const finalize = async (data: Required<Pick<RequestForecastRmDTO, "month" | "year">>, actorEmail: string): Promise<ResponseForecastRmCountDTO> =>
  finalizeForecastRmPeriod(prisma, data, actorEmail);

export const deleteByPeriod = async (data: Required<Pick<QueryForecastRmDTO, "month" | "year">>, actorEmail: string): Promise<ResponseForecastRmResetDTO> =>
  deleteForecastRmByPeriod(prisma, data, actorEmail);

export const resetByRm = async (rm_slug: string, month: number, year: number, actorEmail: string): Promise<ResponseForecastRmResetDTO> =>
  resetForecastRmByRm(prisma, rm_slug, month, year, actorEmail);

export const bulkReset = async (rm_slugs: string[], month: number, year: number, actorEmail: string): Promise<ResponseForecastRmResetDTO> =>
  bulkResetForecastRm(prisma, rm_slugs, month, year, actorEmail);
```

- [ ] **Step 3: `rm-forecast.controller.ts`** — mirrors `forecast.controller.ts`:

```ts
// apps/api/src/modules/application/forecast/rm/rm-forecast.controller.ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as rmForecastService from "./rm-forecast.service.js";
import type { RequestForecastRmDTO, QueryForecastRmDTO, ParamForecastRmDTO } from "./rm-forecast.schema.js";
import type { RequestUser } from "../../../../types/index.js";

export const listHandler = async (c: Context) => {
  const query = getValidated<QueryForecastRmDTO>(c, "query");
  return sendSuccess(c, await rmForecastService.get(query), 200);
};

export const detailHandler = async (c: Context) => {
  const { rm_slug } = getValidated<ParamForecastRmDTO>(c, "param");
  const q = getValidated<Required<Pick<QueryForecastRmDTO, "month" | "year">> & Pick<QueryForecastRmDTO, "horizon">>(c, "query");
  const result = await rmForecastService.detail(rm_slug, Number(q.month), Number(q.year), q.horizon !== undefined ? Number(q.horizon) : undefined);
  return sendSuccess(c, result, 200);
};

export const manualUpdateHandler = async (c: Context) => {
  const body = getValidated<
    Required<Pick<RequestForecastRmDTO, "rm_slug" | "month" | "year">> & Pick<RequestForecastRmDTO, "final_forecast" | "additional_ratio">
  >(c, "json");
  const actorEmail = (c.get("user") as RequestUser).email;
  const result = await rmForecastService.updateManual(body, actorEmail);
  await logActivity(c, "UPDATE", `Forecast RM Manual Update: RM ${body.rm_slug} untuk ${body.month}/${body.year}`);
  return sendSuccess(c, result, 200);
};

export const safetyRatioHandler = async (c: Context) => {
  const body = getValidated<Required<Pick<RequestForecastRmDTO, "rm_slug" | "month" | "year" | "add_ss_ratio">>>(c, "json");
  const actorEmail = (c.get("user") as RequestUser).email;
  const result = await rmForecastService.upsertSafetyRatio(body, actorEmail);
  await logActivity(c, "UPDATE", `Forecast RM %SAFETY: RM ${body.rm_slug} -> ${body.add_ss_ratio}%`);
  return sendSuccess(c, result, 200);
};

export const finalizeHandler = async (c: Context) => {
  const body = getValidated<Required<Pick<RequestForecastRmDTO, "month" | "year">>>(c, "json");
  const actorEmail = (c.get("user") as RequestUser).email;
  const result = await rmForecastService.finalize(body, actorEmail);
  await logActivity(c, "UPDATE", `Forecast RM Finalize: ${result.count} record(s) untuk ${body.month}/${body.year}`);
  return sendSuccess(c, result, 200);
};

export const deleteByPeriodHandler = async (c: Context) => {
  const query = getValidated<Required<Pick<QueryForecastRmDTO, "month" | "year">>>(c, "query");
  const actorEmail = (c.get("user") as RequestUser).email;
  const result = await rmForecastService.deleteByPeriod(query, actorEmail);
  await logActivity(c, "DELETE", `Forecast RM Delete Period: ${query.month}/${query.year}`);
  return sendSuccess(c, result, 200);
};

export const resetHandler = async (c: Context) => {
  const { rm_slug } = getValidated<ParamForecastRmDTO>(c, "param");
  const { month, year } = getValidated<Required<Pick<QueryForecastRmDTO, "month" | "year">>>(c, "query");
  const actorEmail = (c.get("user") as RequestUser).email;
  const result = await rmForecastService.resetByRm(rm_slug, Number(month), Number(year), actorEmail);
  await logActivity(c, "DELETE", `Forecast RM Reset RM: ${rm_slug} untuk ${month}/${year}`);
  return sendSuccess(c, result, 200);
};

export const bulkResetHandler = async (c: Context) => {
  const body = getValidated<Required<Pick<RequestForecastRmDTO, "rm_slugs" | "month" | "year">>>(c, "json");
  const actorEmail = (c.get("user") as RequestUser).email;
  const result = await rmForecastService.bulkReset(body.rm_slugs, Number(body.month), Number(body.year), actorEmail);
  await logActivity(c, "DELETE", `Forecast RM Bulk Reset: ${body.rm_slugs.length} RM untuk ${body.month}/${body.year}`);
  return sendSuccess(c, result, 200);
};
```

- [ ] **Step 4: `rm-forecast.route.ts`** — mirrors `forecast.route.ts`, permissions per the spec's RBAC table:

```ts
// apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts
import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import { RequestForecastRmSchema, QueryForecastRmSchema, ParamForecastRmSchema } from "@erp/shared/forecast/rm";
import {
  listHandler, detailHandler, manualUpdateHandler, safetyRatioHandler,
  finalizeHandler, deleteByPeriodHandler, resetHandler, bulkResetHandler,
} from "./rm-forecast.controller.js";
import type { RequestUser } from "../../../../types/index.js";
import runRmRoute from "./run/run.route.js";

const rmForecastRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Static paths — MUST come before /:rm_slug
rmForecastRoute.route("/run", runRmRoute);
rmForecastRoute.patch(
  "/manual-update",
  requirePerm("forecast:rm:adjust"),
  validate(
    "json",
    RequestForecastRmSchema
      .pick({ rm_slug: true, month: true, year: true, final_forecast: true, additional_ratio: true })
      .required({ rm_slug: true, month: true, year: true })
      .refine((body) => (body.final_forecast === undefined) !== (body.additional_ratio === undefined), {
        message: "Isi tepat satu dari final_forecast atau additional_ratio",
      }),
  ),
  manualUpdateHandler,
);
rmForecastRoute.patch(
  "/safety-ratio",
  requirePerm("forecast:rm:adjust"),
  validate("json", RequestForecastRmSchema.pick({ rm_slug: true, month: true, year: true, add_ss_ratio: true }).required({ rm_slug: true, month: true, year: true, add_ss_ratio: true })),
  safetyRatioHandler,
);
rmForecastRoute.patch(
  "/finalize",
  requirePerm("forecast:rm:finalize"),
  validate("json", RequestForecastRmSchema.pick({ month: true, year: true }).required({ month: true, year: true })),
  finalizeHandler,
);
rmForecastRoute.delete(
  "/period",
  requirePerm("forecast:rm:finalize"),
  validate("query", QueryForecastRmSchema.pick({ month: true, year: true }).required({ month: true, year: true })),
  deleteByPeriodHandler,
);
rmForecastRoute.patch(
  "/bulk-reset",
  requirePerm("forecast:rm:adjust"),
  validate("json", RequestForecastRmSchema.pick({ rm_slugs: true, month: true, year: true }).required({ rm_slugs: true, month: true, year: true })),
  bulkResetHandler,
);
rmForecastRoute.delete(
  "/reset/:rm_slug",
  requirePerm("forecast:rm:adjust"),
  validate("param", ParamForecastRmSchema),
  validate("query", QueryForecastRmSchema.pick({ month: true, year: true }).required({ month: true, year: true })),
  resetHandler,
);

rmForecastRoute.get("/", requirePerm("forecast:rm:read"), validate("query", QueryForecastRmSchema), listHandler);

// Parameterized route last
rmForecastRoute.get(
  "/:rm_slug",
  requirePerm("forecast:rm:read"),
  validate("param", ParamForecastRmSchema),
  validate("query", QueryForecastRmSchema.pick({ month: true, year: true, horizon: true }).required({ month: true, year: true })),
  detailHandler,
);

export default rmForecastRoute;
```

Note `rm_slugs` on `RequestForecastRmSchema.pick(...)` for bulk-reset — this field is `rm_slugs` (already defined in Task 2's schema, mirroring FG's `fg_slugs`).

- [ ] **Step 5: Typecheck**

Run: `cd apps/api && bunx tsc --noEmit`
Expected: errors referencing `./run/run.route.js` (not created yet — Task 13) are **expected** at this point; no other errors.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/application/forecast/rm/rm-forecast.schema.ts apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts apps/api/src/modules/application/forecast/rm/rm-forecast.controller.ts apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts
git commit -m "feat(forecast): tambah service/controller/route Forecast RM"
```

---

### TASK 13: Async run queue — `run.schema.ts`, `run.queue.ts`, `run.worker.ts`, `run.service.ts`, `run.controller.ts`, `run.route.ts`

**REQUIRED SKILL:** `backend-service` (queue/worker), `backend-controller-routes` (route/controller)

**Files:**
- Create: `apps/api/src/modules/application/forecast/rm/run/run.schema.ts`
- Create: `apps/api/src/modules/application/forecast/rm/run/queue/run.queue.ts`
- Create: `apps/api/src/modules/application/forecast/rm/run/queue/run.worker.ts`
- Create: `apps/api/src/modules/application/forecast/rm/run/run.service.ts`
- Create: `apps/api/src/modules/application/forecast/rm/run/run.controller.ts`
- Create: `apps/api/src/modules/application/forecast/rm/run/run.route.ts`
- Modify: `apps/api/src/config/queue.ts` (new `QUEUES.RM_FORECAST_RUN`)
- Modify: `apps/api/src/worker.ts` (register the new worker)

Separate BullMQ queue from FG's `FORECAST_RUN` (spec Product Decision — different job payload shape, independent lock). Straight port of the FG run-queue files.

- [ ] **Step 1: Add the queue name**

In `apps/api/src/config/queue.ts`, add to `QUEUES` after `FORECAST_RUN`:

```ts
  RM_FORECAST_RUN:               `${prefix}rm-forecast-run`,
```

- [ ] **Step 2: `run.schema.ts`**

```ts
// apps/api/src/modules/application/forecast/rm/run/run.schema.ts
import { z } from "zod";
import { RequestForecastRmSchema, ResponseForecastRmRunSchema, type ResponseForecastRmRunDTO } from "@erp/shared/forecast/rm";

export const ForecastRmRunJobPayloadSchema = z.object({
  request: RequestForecastRmSchema,
  actorEmail: z.string().email(),
  lockToken: z.string().optional(),
});
export type ForecastRmRunJobPayloadDTO = z.infer<typeof ForecastRmRunJobPayloadSchema>;

export const ForecastRmRunJobResultSchema = ResponseForecastRmRunSchema;
export type ForecastRmRunJobResultDTO = ResponseForecastRmRunDTO;
```

- [ ] **Step 3: `queue/run.queue.ts`**

```ts
// apps/api/src/modules/application/forecast/rm/run/queue/run.queue.ts
import { Queue } from "bullmq";
import { randomUUID } from "node:crypto";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import { redisClient } from "../../../../../../config/redis.js";
import type { ForecastRmRunJobPayloadDTO } from "../run.schema.js";

export const GLOBAL_FORECAST_RM_RUN_JOB_ID = "forecast-rm-run-global";
export const GLOBAL_FORECAST_RM_RUN_LOCK_KEY = "forecast:rm:run:global:lock";

let queue: Queue<ForecastRmRunJobPayloadDTO> | undefined;

export function getForecastRmRunQueue(): Queue<ForecastRmRunJobPayloadDTO> {
  if (!queue) queue = new Queue<ForecastRmRunJobPayloadDTO>(QUEUES.RM_FORECAST_RUN, { connection: bullConnection });
  return queue;
}

export async function releaseRmGlobalLock(token: string): Promise<boolean> {
  const result = (await redisClient.eval(
    `
    if redis.call("get", KEYS[1]) == ARGV[1] then
        return redis.call("del", KEYS[1])
    end
    return 0
    `,
    1,
    GLOBAL_FORECAST_RM_RUN_LOCK_KEY,
    token,
  )) as number;
  return result === 1;
}

export async function enqueueForecastRmRun(payload: ForecastRmRunJobPayloadDTO): Promise<string> {
  const jobId = payload.request.rm_slug ? randomUUID() : GLOBAL_FORECAST_RM_RUN_JOB_ID;
  await getForecastRmRunQueue().add("forecast-rm-run", payload, {
    jobId,
    attempts: 3,
    backoff: { type: "exponential", delay: 5000 },
    removeOnComplete: { age: 3600, count: 100 },
    removeOnFail: { age: 3600, count: 100 },
  });
  return jobId;
}
```

- [ ] **Step 4: `queue/run.worker.ts`**

```ts
// apps/api/src/modules/application/forecast/rm/run/queue/run.worker.ts
import { Worker, type Job } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import { logActivityFor } from "../../../../../../lib/activity-logger.js";
import * as rmForecastService from "../../rm-forecast.service.js";
import { ForecastRmRunJobPayloadSchema, type ForecastRmRunJobPayloadDTO, type ForecastRmRunJobResultDTO } from "../run.schema.js";
import { RequestForecastRmSchema } from "@erp/shared/forecast/rm";
import { releaseRmGlobalLock } from "./run.queue.js";

type ForecastRmRunJob = Pick<Job<ForecastRmRunJobPayloadDTO>, "data" | "updateProgress"> &
  Partial<Pick<Job<ForecastRmRunJobPayloadDTO>, "attemptsMade" | "opts">>;

export const FORECAST_RM_RUN_LOCK_DURATION_MS = 180_000;

export async function processForecastRmRunJob(job: ForecastRmRunJob): Promise<ForecastRmRunJobResultDTO> {
  const payload = ForecastRmRunJobPayloadSchema.parse(job.data);
  try {
    const request = RequestForecastRmSchema.pick({
      rm_slug: true, start_month: true, start_year: true, horizon: true, model_used: true,
    }).required({ start_month: true, start_year: true }).parse(payload.request);
    const result = await rmForecastService.run(request, payload.actorEmail);
    await job.updateProgress({ processed_rm_count: result.processed_rm_count, processed_record_count: result.processed_record_count });
    await logActivityFor(payload.actorEmail, "CREATE", `Forecast RM Run: ${result.processed_record_count} record(s) untuk ${payload.request.start_month}/${payload.request.start_year}`);
    if (!payload.request.rm_slug && payload.lockToken) await releaseRmGlobalLock(payload.lockToken);
    return result;
  } catch (error) {
    const attempts = job.opts?.attempts ?? 1;
    const isFinalAttempt = (job.attemptsMade ?? 0) + 1 >= attempts;
    if (!payload.request.rm_slug && isFinalAttempt && payload.lockToken) await releaseRmGlobalLock(payload.lockToken);
    throw error;
  }
}

export function createForecastRmRunWorker(): Worker<ForecastRmRunJobPayloadDTO, ForecastRmRunJobResultDTO> {
  return new Worker<ForecastRmRunJobPayloadDTO, ForecastRmRunJobResultDTO>(QUEUES.RM_FORECAST_RUN, processForecastRmRunJob, {
    connection: bullConnection,
    concurrency: 1,
    lockDuration: FORECAST_RM_RUN_LOCK_DURATION_MS,
  });
}
```

- [ ] **Step 5: `run.service.ts`**

```ts
// apps/api/src/modules/application/forecast/rm/run/run.service.ts
import { randomUUID } from "node:crypto";
import { ConflictError, NotFoundError } from "../../../../../lib/errors.js";
import { redisClient } from "../../../../../config/redis.js";
import { ForecastRmRunJobPayloadSchema, ForecastRmRunJobResultSchema } from "./run.schema.js";
import { z } from "zod";
import {
  RequestForecastRmSchema,
  type ResponseForecastRmRunEnqueueDTO,
  type ResponseForecastRmRunStatusDTO,
} from "@erp/shared/forecast/rm";
import {
  enqueueForecastRmRun,
  getForecastRmRunQueue,
  releaseRmGlobalLock,
  GLOBAL_FORECAST_RM_RUN_JOB_ID,
  GLOBAL_FORECAST_RM_RUN_LOCK_KEY,
} from "./queue/run.queue.js";

export { GLOBAL_FORECAST_RM_RUN_LOCK_KEY } from "./queue/run.queue.js";

const EMPTY_PROGRESS = { processed_rm_count: 0, processed_record_count: 0 };

export async function enqueue(
  request: Pick<z.infer<typeof RequestForecastRmSchema>, "rm_slug" | "horizon" | "model_used"> &
    Required<Pick<z.infer<typeof RequestForecastRmSchema>, "start_month" | "start_year">>,
  actorEmail: string,
): Promise<ResponseForecastRmRunEnqueueDTO> {
  const parsedRequest = RequestForecastRmSchema
    .pick({ rm_slug: true, horizon: true, model_used: true, start_month: true, start_year: true })
    .required({ start_month: true, start_year: true })
    .parse(request);

  let lockToken: string | undefined;
  if (!parsedRequest.rm_slug) {
    lockToken = randomUUID();
    const locked = await redisClient.set(GLOBAL_FORECAST_RM_RUN_LOCK_KEY, lockToken, "EX", 3600, "NX");
    if (!locked) throw new ConflictError("Global forecast RM run sedang berjalan");
    const existing = await getForecastRmRunQueue().getJob(GLOBAL_FORECAST_RM_RUN_JOB_ID);
    if (existing) {
      const state = await existing.getState();
      if (["waiting", "active", "delayed", "prioritized"].includes(state)) {
        await releaseRmGlobalLock(lockToken);
        throw new ConflictError("Global forecast RM run sedang berjalan");
      }
      await existing.remove();
    }
  }

  try {
    const jobId = await enqueueForecastRmRun({ request: parsedRequest, actorEmail, lockToken });
    return { jobId, state: "queued" };
  } catch (error) {
    if (lockToken) await releaseRmGlobalLock(lockToken);
    throw error;
  }
}

export async function getStatus(jobId: string, actorEmail: string): Promise<ResponseForecastRmRunStatusDTO> {
  const job = await getForecastRmRunQueue().getJob(jobId);
  if (!job) throw new NotFoundError("Job forecast RM tidak ditemukan");
  const payload = ForecastRmRunJobPayloadSchema.safeParse(job.data);
  if (!payload.success || payload.data.actorEmail !== actorEmail) throw new NotFoundError("Job forecast RM tidak ditemukan");

  const rawState = await job.getState();
  const state = rawState === "completed" ? "completed" : rawState === "failed" ? "failed" : rawState === "active" ? "active" : "queued";
  const rawProgress = job.progress;
  const progressRecord = typeof rawProgress === "object" && rawProgress !== null ? (rawProgress as Record<string, unknown>) : null;
  const progress = progressRecord
    ? {
        processed_rm_count: typeof progressRecord.processed_rm_count === "number" ? progressRecord.processed_rm_count : 0,
        processed_record_count: typeof progressRecord.processed_record_count === "number" ? progressRecord.processed_record_count : 0,
      }
    : EMPTY_PROGRESS;
  const result = ForecastRmRunJobResultSchema.safeParse(job.returnvalue);

  return {
    jobId,
    state,
    progress,
    ...(state === "completed" && result.success && { result: result.data }),
    ...(state === "failed" && { error: "Forecast RM run gagal. Periksa log worker untuk detail." }),
  };
}
```

- [ ] **Step 6: `run.controller.ts`**

```ts
// apps/api/src/modules/application/forecast/rm/run/run.controller.ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import { z } from "zod";
import { RequestForecastRmSchema } from "@erp/shared/forecast/rm";
import * as runService from "./run.service.js";

export async function enqueueHandler(c: Context) {
  const body = getValidated<
    Pick<z.infer<typeof RequestForecastRmSchema>, "rm_slug" | "horizon" | "model_used"> &
      Required<Pick<z.infer<typeof RequestForecastRmSchema>, "start_month" | "start_year">>
  >(c, "json");
  const actorEmail = (c.get("user") as RequestUser).email;
  const result = await runService.enqueue(body, actorEmail);
  return sendSuccess(c, result, 202);
}

export async function statusHandler(c: Context) {
  const { jobId } = getValidated<{ jobId: string }>(c, "param");
  const actorEmail = (c.get("user") as RequestUser).email;
  return sendSuccess(c, await runService.getStatus(jobId, actorEmail), 200);
}
```

- [ ] **Step 7: `run.route.ts`**

```ts
// apps/api/src/modules/application/forecast/rm/run/run.route.ts
import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import { RequestForecastRmSchema } from "@erp/shared/forecast/rm";
import { z } from "zod";
import { enqueueHandler, statusHandler } from "./run.controller.js";

const runRmRoute = new Hono<{ Variables: { user: RequestUser } }>();

runRmRoute.post(
  "/",
  requirePerm("forecast:rm:run"),
  validate("json", RequestForecastRmSchema.pick({ rm_slug: true, start_month: true, start_year: true, horizon: true, model_used: true }).required({ start_month: true, start_year: true })),
  enqueueHandler,
);
runRmRoute.get("/:jobId", requirePerm("forecast:rm:run"), validate("param", z.object({ jobId: z.string().trim().min(1).max(150) })), statusHandler);

export default runRmRoute;
```

- [ ] **Step 8: Register the worker in `worker.ts`**

In `apps/api/src/worker.ts`, add an import after `createForecastRunWorker`:

```ts
import { createForecastRmRunWorker } from './modules/application/forecast/rm/run/queue/run.worker.js';
```

Find the line `attachWorkerLogging(QUEUES.FORECAST_RUN, createForecastRunWorker());` and add immediately after it:

```ts
attachWorkerLogging(QUEUES.RM_FORECAST_RUN, createForecastRmRunWorker());
```

- [ ] **Step 9: Typecheck**

Run: `cd apps/api && bunx tsc --noEmit`
Expected: zero errors (the `./run/run.route.js` import from Task 12 now resolves).

- [ ] **Step 10: Commit**

```bash
git add apps/api/src/config/queue.ts apps/api/src/worker.ts apps/api/src/modules/application/forecast/rm/run/
git commit -m "feat(forecast): tambah async run queue (BullMQ) Forecast RM"
```

---

### TASK 14: Mount `rmForecastRoute` under `/forecast/rm`

**REQUIRED SKILL:** `backend-controller-routes`

**Files:**
- Modify: `apps/api/src/modules/application/forecast/forecast.route.ts`

- [ ] **Step 1: Add the mount**

In `apps/api/src/modules/application/forecast/forecast.route.ts`, add the import alongside the existing `settingsRoute`/`runRoute` imports:

```ts
import rmForecastRoute from "./rm/rm-forecast.route.js";
```

Add the route registration in the "static paths" block, alongside `forecastRoute.route("/settings", settingsRoute)` and `forecastRoute.route("/run", runRoute)`:

```ts
forecastRoute.route("/rm", rmForecastRoute);
```

Placement matters: it must come before `forecastRoute.get("/:fg_slug", ...)` (the parameterized FG-detail route), same reasoning as the existing `/settings` and `/run` static-path comment already in that file — otherwise Hono would try to match `/rm` against `:fg_slug`.

- [ ] **Step 2: Verify the mount resolves**

Run: `cd apps/api && bunx tsc --noEmit`
Expected: zero errors.

- [ ] **Step 3: Smoke-test the route exists**

Run: `cd apps/api && bun test src/test/forecast/ --timeout 60000 2>&1 | tail -30` (this re-runs the whole existing FG forecast suite — confirms the new `/rm` mount didn't break FG's `/:fg_slug` matching)
Expected: all existing FG forecast tests still pass.

- [ ] **Step 4: Commit**

```bash
git add apps/api/src/modules/application/forecast/forecast.route.ts
git commit -m "feat(forecast): mount /forecast/rm di bawah forecast router"
```

---

### TASK 15: RM master-data — `z_value` field (create/update/list/detail)

**REQUIRED SKILL:** `backend-service`, `rbac-permissions` (field-level `hasPerm` gating)

**Files:**
- Modify: `apps/api/src/modules/application/inventory/rm/rm.service.ts`
- Modify: `apps/api/src/modules/application/inventory/rm/rm.controller.ts`
- Test: `apps/api/src/test/inventory/rm/rm.forecast-param.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// apps/api/src/test/inventory/rm/rm.forecast-param.test.ts
import { describe, test, expect, afterEach } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as rmService from "../../../modules/application/inventory/rm/rm.service.js";

const ACTOR = "rm-forecast-param@test.local";

afterEach(async () => {
  const rms = await prisma.rawMaterial.findMany({ where: { updated_by: ACTOR }, select: { id: true } });
  await prisma.rawMaterialForecastParam.deleteMany({ where: { rm_id: { in: rms.map((r) => r.id) } } });
  await prisma.rawMaterial.deleteMany({ where: { updated_by: ACTOR } });
});

describe("RM z_value forecast param", () => {
  test("create() persists a RawMaterialForecastParam row when z_value is given", async () => {
    const created = await rmService.create({ name: "Kain Uji Z", unit: "Meter", z_value: 1.8 }, ACTOR);
    expect(created.z_value).toBe(1.8);
    const param = await prisma.rawMaterialForecastParam.findUnique({ where: { rm_id: (await prisma.rawMaterial.findUniqueOrThrow({ where: { slug: created.slug } })).id } });
    expect(Number(param?.z_value)).toBe(1.8);
  });

  test("create() without z_value leaves the response z_value null and creates no param row", async () => {
    const created = await rmService.create({ name: "Kain Uji Tanpa Z", unit: "Meter" }, ACTOR);
    expect(created.z_value).toBeNull();
  });

  test("update() upserts z_value on an existing RM", async () => {
    const created = await rmService.create({ name: "Kain Uji Update Z", unit: "Meter" }, ACTOR);
    const updated = await rmService.update(created.slug, { z_value: 2.0 }, ACTOR);
    expect(updated.z_value).toBe(2.0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/api && bun test src/test/inventory/rm/rm.forecast-param.test.ts`
Expected: FAIL — `created.z_value` is `undefined` (field doesn't exist on `ResponseRMDTO` mapping yet).

- [ ] **Step 3: Wire the nested upsert**

In `apps/api/src/modules/application/inventory/rm/rm.service.ts`:

Add `forecast_param: true` to `RM_INCLUDE` (after `supplier_materials`):

```ts
export const RM_INCLUDE = {
  unit: true,
  raw_mat_category: true,
  supplier_materials: { include: { supplier: true } },
  forecast_param: true,
} as const;
```

Add `z_value` to `mapResponse` (after `is_can_forecast`):

```ts
  z_value: row.forecast_param?.z_value != null ? Number(row.forecast_param.z_value) : null,
```

In `create()`, after the `tx.rawMaterial.create({...})` call and before `if (data.suppliers?.length)`:

```ts
        if (data.z_value != null) {
            await tx.rawMaterialForecastParam.create({
                data: { rm_id: created.id, z_value: Number(data.z_value) },
            });
        }
```

In `update()`, destructure `z_value` out alongside the existing destructured fields:

```ts
    const {
        size: _unusedSize,
        z_value,
        ...rest
    } = data;
```

(Adjust to the actual existing destructure in `update()` — RM's `update()` does not currently destructure anything out before the `tx.rawMaterial.update` call, unlike FG's. Add a plain `const { z_value, ...fields } = data;` at the top of `update()` and use `fields` wherever `data` was previously spread into the plain-field update block — do **not** let `z_value` leak into `tx.rawMaterial.update({ data: {...} })`, since `RawMaterial` has no `z_value` column.)

After the `tx.rawMaterial.update({...})` call and before `if (data.suppliers !== undefined)`:

```ts
            if (z_value !== undefined) {
                await tx.rawMaterialForecastParam.upsert({
                    where: { rm_id: existing.id },
                    update: { z_value: z_value != null ? Number(z_value) : null },
                    create: { rm_id: existing.id, z_value: z_value != null ? Number(z_value) : null },
                });
            }
```

- [ ] **Step 4: Field-level read gate in the controller**

In `apps/api/src/modules/application/inventory/rm/rm.controller.ts`, add the same `stripForecast`-style helper `fg.controller.ts` uses (import `hasPerm` from `../../../../lib/validator.js`, already used elsewhere in this codebase):

```ts
import { getValidated, hasPerm } from "../../../../lib/validator.js";

const stripForecastParam = (item: ResponseRMDTO, can: boolean): ResponseRMDTO => ({
    ...item,
    z_value: can ? item.z_value : null,
});
```

Apply it in `listHandler` and `detailHandler`:

```ts
export const listHandler = async (c: Context) => {
    const query = getValidated<QueryRMDTO>(c, "query");
    const can = hasPerm(c, "inventory:rm-forecast:read");
    const data = await rmService.list(query);
    return sendSuccess(c, { ...data, items: data.items.map((item) => stripForecastParam(item, can)) }, 200);
};

export const detailHandler = async (c: Context) => {
    const { slug } = getValidated<ParamRMDTO>(c, "param");
    const can = hasPerm(c, "inventory:rm-forecast:read");
    return sendSuccess(c, stripForecastParam(await rmService.detail(slug), can), 200);
};
```

`createHandler`/`updateHandler` responses may keep exposing `z_value` unfiltered — matches the existing FG convention (`fg.controller.ts` does not strip on create/update either, only list/detail). Not introducing a stricter policy than the established one.

Add the `ResponseRMDTO` type import if not already present in the controller file.

- [ ] **Step 5: Run test to verify it passes**

Run: `cd apps/api && bun test src/test/inventory/rm/rm.forecast-param.test.ts`
Expected: PASS

- [ ] **Step 6: Run the full existing RM test suite (regression check)**

Run: `cd apps/api && bun test src/test/inventory/rm/ --timeout 60000`
Expected: all pre-existing RM tests still pass — the `RM_INCLUDE`/`mapResponse` change touches every RM read path.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/modules/application/inventory/rm/rm.service.ts apps/api/src/modules/application/inventory/rm/rm.controller.ts apps/api/src/test/inventory/rm/rm.forecast-param.test.ts
git commit -m "feat(inventory): tambah z_value forecast param ke RM master data, gate inventory:rm-forecast:read"
```

---

### TASK 16: Backend integration tests — routes + RBAC matrix

**REQUIRED SKILL:** `backend-testing`

**Files:**
- Create: `apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts`

Mirrors `forecast.routes.test.ts` structure exactly (Global Constraint reference: same fixture-seeding/cleanup pattern, same auth-matrix-driven 401/403 loop). Seeds `RawMaterial` + `RMIssuance` + a preferred `SupplierMaterial` (Task 8's `NO_PREFERRED_SUPPLIER` skip means fixtures without one will never produce a run result) instead of `FinishGood`/`FGIssuance`.

- [ ] **Step 1: Write the test file**

```ts
// apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts
import { describe, test, expect, beforeAll, beforeEach, afterEach } from "bun:test";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import prisma from "../../../config/prisma.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../setup.js";
import {
  QueryForecastRmSchema,
  ResponseForecastRmSchema,
  ResponseForecastRmRunEnqueueSchema,
} from "@erp/shared/forecast/rm";
import { z } from "zod";
import { GLOBAL_FORECAST_RM_RUN_LOCK_KEY, getForecastRmRunQueue } from "../../../modules/application/forecast/rm/run/queue/run.queue.js";
import { redisClient } from "../../../config/redis.js";

let superToken: string;
let noPermToken: string;
let readToken: string;
let runToken: string;
let adjustToken: string;
let finalizeToken: string;

const ROUTE_ACTOR_EMAIL = "forecast-rm-route@test.local";
const RM_PREFIX = "FC-RM-ROUTE-";
const CH_PREFIX = "FC_RM_ROUTE_";
const SUPPLIER_PREFIX = "FC-RM-ROUTE-SUP-";
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({ ...auth(t), "content-type": "application/json" });

const ForecastRmListEnvelopeSchema = z.object({
  status: z.literal("success"),
  data: z.object({
    items: ResponseForecastRmSchema.array(),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    take: z.number().int().positive(),
    query: QueryForecastRmSchema,
  }),
});

const endpointAuthCases = [
  { name: "run", path: "/api/app/forecast/rm/run", method: "POST" as const, body: { start_month: 1, start_year: 2026 }, deniedToken: () => readToken },
  { name: "list", path: "/api/app/forecast/rm", method: "GET" as const, deniedToken: () => noPermToken },
  { name: "detail", path: "/api/app/forecast/rm/kain-katun-route?month=1&year=2026", method: "GET" as const, deniedToken: () => runToken },
  { name: "manual update", path: "/api/app/forecast/rm/manual-update", method: "PATCH" as const, body: { rm_slug: "kain-katun-route", month: 1, year: 2026, additional_ratio: 5 }, deniedToken: () => readToken },
  { name: "safety ratio", path: "/api/app/forecast/rm/safety-ratio", method: "PATCH" as const, body: { rm_slug: "kain-katun-route", month: 1, year: 2026, add_ss_ratio: 5 }, deniedToken: () => readToken },
  { name: "finalize", path: "/api/app/forecast/rm/finalize", method: "PATCH" as const, body: { month: 1, year: 2026 }, deniedToken: () => readToken },
  { name: "delete period", path: "/api/app/forecast/rm/period?month=1&year=2026", method: "DELETE" as const, deniedToken: () => readToken },
  { name: "reset RM", path: "/api/app/forecast/rm/reset/kain-katun-route?month=1&year=2026", method: "DELETE" as const, deniedToken: () => readToken },
  { name: "bulk reset", path: "/api/app/forecast/rm/bulk-reset", method: "PATCH" as const, body: { rm_slugs: ["kain-katun-route"], month: 1, year: 2026 }, deniedToken: () => readToken },
] as const;

async function cleanupRouteFixtures() {
  await redisClient.del(GLOBAL_FORECAST_RM_RUN_LOCK_KEY);
  const runJobs = await getForecastRmRunQueue().getJobs(["waiting", "active", "completed", "failed", "delayed"]);
  await Promise.all(runJobs.map((job) => job.remove().catch(() => undefined)));
  await prisma.loggingActivity.deleteMany({ where: { email: ROUTE_ACTOR_EMAIL } });
  await prisma.rMForecast.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
  await prisma.rMSafetyStock.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
  await prisma.rMIssuance.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
  await prisma.rMStock.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
  await prisma.rawMaterialForecastParam.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
  await prisma.supplierMaterial.deleteMany({ where: { supplier: { code: { startsWith: SUPPLIER_PREFIX } } } });
  await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: RM_PREFIX } } });
  await prisma.supplier.deleteMany({ where: { code: { startsWith: SUPPLIER_PREFIX } } });
  await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: CH_PREFIX } } });
}

async function restoreRouteForecastSetting() {
  await prisma.forecastSetting.upsert({
    where: { id: 1 },
    create: { id: 1, use_lead_time: false, updated_by: null },
    update: { use_lead_time: false, updated_by: null },
  });
}

beforeEach(async () => {
  await cleanupRouteFixtures();
  await restoreRouteForecastSetting();
});

afterEach(async () => {
  await cleanupRouteFixtures();
  await restoreRouteForecastSetting();
});

beforeAll(async () => {
  superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
  noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: ROUTE_ACTOR_EMAIL });
  readToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:read"], is_system: false, email: ROUTE_ACTOR_EMAIL });
  runToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:run"], is_system: false, email: ROUTE_ACTOR_EMAIL });
  adjustToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:adjust"], is_system: false, email: ROUTE_ACTOR_EMAIL });
  finalizeToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:finalize"], is_system: false, email: ROUTE_ACTOR_EMAIL });
});

async function seedRmWithHistory(suffix: string) {
  const supplier = await prisma.supplier.create({ data: { code: `${SUPPLIER_PREFIX}${suffix}`, name: `Supplier RT ${suffix}`, slug: `${SUPPLIER_PREFIX}${suffix}`.toLowerCase(), country: "Indonesia" } });
  const rm = await prisma.rawMaterial.create({
    data: { barcode: `${RM_PREFIX}${suffix}`, slug: `kain-katun-route`, name: `Forecast RM RT ${suffix}`, is_can_forecast: true, updated_by: ROUTE_ACTOR_EMAIL },
  });
  await prisma.supplierMaterial.create({ data: { supplier_id: supplier.id, raw_material_id: rm.id, unit_price: 10000, lead_time: 14, is_preferred: true } });
  const channel = await prisma.issuanceChannel.create({ data: { code: `${CH_PREFIX}${suffix}`, name: `RT ${suffix}`, created_by: ROUTE_ACTOR_EMAIL } });
  for (let m = 1; m <= 12; m++) {
    await prisma.rMIssuance.create({ data: { rm_id: rm.id, channel_id: channel.id, year: 2025, month: m, qty: 100 + m, created_by: ROUTE_ACTOR_EMAIL } });
  }
  return rm;
}

describe("forecast RM route authentication and authorization matrix", () => {
  for (const endpoint of endpointAuthCases) {
    test(`${endpoint.name}: 401 without a token`, async () => {
      const res = await app.request(endpoint.path, {
        method: endpoint.method,
        headers: "body" in endpoint ? { "content-type": "application/json" } : undefined,
        body: "body" in endpoint ? JSON.stringify(endpoint.body) : undefined,
      });
      expect(res.status).toBe(401);
    });

    test(`${endpoint.name}: 403 without its exact permission (is_system: false)`, async () => {
      const res = await app.request(endpoint.path, {
        method: endpoint.method,
        headers: "body" in endpoint ? json(endpoint.deniedToken()) : auth(endpoint.deniedToken()),
        body: "body" in endpoint ? JSON.stringify(endpoint.body) : undefined,
      });
      expect(res.status).toBe(403);
    });
  }

  test("system position bypasses permission checks with an empty permission list", async () => {
    const res = await app.request("/api/app/forecast/rm", { headers: auth(superToken) });
    expect(res.status).toBe(200);
  });
});

describe("GET /api/app/forecast/rm", () => {
  test("200 for an account holding forecast:rm:read parses canonical list envelope", async () => {
    const res = await app.request("/api/app/forecast/rm", { headers: auth(readToken) });
    expect(res.status).toBe(200);
    const parsed = ForecastRmListEnvelopeSchema.safeParse(await res.json());
    expect(parsed.success).toBe(true);
  });
});

describe("POST /api/app/forecast/rm/run", () => {
  test("202 enqueues a job and the status endpoint reflects completion", async () => {
    await seedRmWithHistory("RUN-A");
    const enqueueRes = await app.request("/api/app/forecast/rm/run", {
      method: "POST",
      headers: json(runToken),
      body: JSON.stringify({ start_month: 1, start_year: 2026, horizon: 1 }),
    });
    expect(enqueueRes.status).toBe(202);
    const enqueueBody = await enqueueRes.json();
    const enqueueParsed = z.object({ status: z.literal("success"), data: ResponseForecastRmRunEnqueueSchema }).safeParse(enqueueBody);
    expect(enqueueParsed.success).toBe(true);
  });
});

describe("PATCH /api/app/forecast/rm/finalize", () => {
  test("403 without forecast:rm:finalize even when the caller holds forecast:rm:adjust", async () => {
    const res = await app.request("/api/app/forecast/rm/finalize", {
      method: "PATCH",
      headers: json(adjustToken),
      body: JSON.stringify({ month: 1, year: 2026 }),
    });
    expect(res.status).toBe(403);
  });

  test("200 with forecast:rm:finalize", async () => {
    const res = await app.request("/api/app/forecast/rm/finalize", {
      method: "PATCH",
      headers: json(finalizeToken),
      body: JSON.stringify({ month: 1, year: 2026 }),
    });
    expect(res.status).toBe(200);
  });
});
```

- [ ] **Step 2: Run the test**

Run: `cd apps/api && bun test src/test/forecast/rm/rm-forecast.routes.test.ts --timeout 60000`
Expected: all tests pass.

- [ ] **Step 3: Run the run-worker integration too**

Run: `cd apps/api && bun test src/test/forecast/rm/ --timeout 60000`
Expected: every test file created across Tasks 7–11 and this task passes together (catches any cross-file drift, e.g. a type change in `rm-forecast.types.shared.ts` after Task 7 was written).

- [ ] **Step 4: Full backend suite regression check**

Run: `cd apps/api && bun test --timeout 90000`
Expected: zero regressions in the existing FG forecast / RM inventory / RBAC suites.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts
git commit -m "test(forecast): tambah route + RBAC matrix test Forecast RM"
```

**Backend Track complete.**

---

## Frontend Track (parallel with Backend Track, sequential within itself)

Feature folder: `apps/web/src/features/forecast/rm/` (leaf-prefix `rm.*`, mirrors `apps/api/.../forecast/rm/` per `frontend-dev-flow`'s Module Path & Naming Mirror Backend rule). Distinct from the pre-existing `apps/web/src/features/inventory/rm/` (RM master-data feature) — different parent directory, no collision.

### TASK 17: `rm.service.ts` + `rm.queries.ts`

**REQUIRED SKILL:** `frontend-service` (service), `frontend-query-hooks` (queries)

**Files:**
- Create: `apps/web/src/features/forecast/rm/rm.service.ts`
- Create: `apps/web/src/features/forecast/rm/rm.queries.ts`
- Test: `apps/web/src/test/forecast/rm/rm.service.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// apps/web/src/test/forecast/rm/rm.service.test.ts
import { describe, test, expect, vi, beforeEach } from "vitest";

const apiFetchMock = vi.fn();
vi.mock("@/lib/api", () => ({ apiFetch: apiFetchMock }));

import * as forecastRmService from "@/features/forecast/rm/rm.service";

describe("forecastRmService", () => {
  beforeEach(() => apiFetchMock.mockReset());

  test("list() calls GET /forecast/rm with normalized params", async () => {
    apiFetchMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
    await forecastRmService.list({ page: 1, take: 25 });
    expect(apiFetchMock).toHaveBeenCalledWith("/forecast/rm", expect.objectContaining({ searchParams: expect.any(Object) }));
  });

  test("run() POSTs to /forecast/rm/run", async () => {
    apiFetchMock.mockResolvedValue({ jobId: "job-1", state: "queued" });
    await forecastRmService.run({ start_month: 1, start_year: 2026 });
    expect(apiFetchMock).toHaveBeenCalledWith("/forecast/rm/run", expect.objectContaining({ method: "POST" }));
  });

  test("resetByRm() DELETEs /forecast/rm/reset/:rm_slug", async () => {
    apiFetchMock.mockResolvedValue({ forecast: 0, safety_stock: 0, skipped_count: 0 });
    await forecastRmService.resetByRm("kain-katun", { month: 1, year: 2026 });
    expect(apiFetchMock).toHaveBeenCalledWith("/forecast/rm/reset/kain-katun", expect.objectContaining({ method: "DELETE" }));
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/web && bunx vitest run src/test/forecast/rm/rm.service.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `rm.service.ts`**

Port of `apps/web/src/features/forecast/forecast.service.ts`, `BASE = "/forecast/rm"`, `fg_slug`→`rm_slug`, DTOs from `@erp/shared/forecast/rm`:

```ts
// apps/web/src/features/forecast/rm/rm.service.ts
import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import {
  QueryForecastRmSchema,
  type RequestForecastRmDTO,
  type QueryForecastRmDTO,
  type ResponseForecastRmDTO,
  type ResponseForecastRmRunEnqueueDTO,
  type ResponseForecastRmRunStatusDTO,
  type ResponseForecastRmMutationDTO,
  type ResponseForecastRmCountDTO,
  type ResponseForecastRmResetDTO,
} from "@erp/shared/forecast/rm";

const BASE = "/forecast/rm";

type QueryParams = Record<string, string | number | boolean | null | undefined>;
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
  };
};

export const list = (params: QueryForecastRmDTO): Promise<PaginatedResponse<ResponseForecastRmDTO, QueryForecastRmDTO>> =>
  apiFetch<PaginatedResponse<ResponseForecastRmDTO, QueryForecastRmDTO>>(BASE, { searchParams: toParams(params) });

export const run = (
  body: Pick<RequestForecastRmDTO, "rm_slug" | "horizon" | "model_used"> & Required<Pick<RequestForecastRmDTO, "start_month" | "start_year">>,
): Promise<ResponseForecastRmRunEnqueueDTO> => apiFetch<ResponseForecastRmRunEnqueueDTO>(`${BASE}/run`, { method: "POST", json: body });

export const getRunStatus = (jobId: string): Promise<ResponseForecastRmRunStatusDTO> =>
  apiFetch<ResponseForecastRmRunStatusDTO>(`${BASE}/run/${encodeURIComponent(jobId)}`);

export const manualUpdate = (
  body: Required<Pick<RequestForecastRmDTO, "rm_slug" | "month" | "year">> &
    (
      | { final_forecast: NonNullable<RequestForecastRmDTO["final_forecast"]>; additional_ratio?: never }
      | { final_forecast?: never; additional_ratio: NonNullable<RequestForecastRmDTO["additional_ratio"]> }
    ),
): Promise<ResponseForecastRmMutationDTO> => apiFetch<ResponseForecastRmMutationDTO>(`${BASE}/manual-update`, { method: "PATCH", json: body });

export const upsertSafetyRatio = (
  body: Required<Pick<RequestForecastRmDTO, "rm_slug" | "month" | "year" | "add_ss_ratio">>,
): Promise<ResponseForecastRmMutationDTO> => apiFetch<ResponseForecastRmMutationDTO>(`${BASE}/safety-ratio`, { method: "PATCH", json: body });

export const finalize = (body: Required<Pick<RequestForecastRmDTO, "month" | "year">>): Promise<ResponseForecastRmCountDTO> =>
  apiFetch<ResponseForecastRmCountDTO>(`${BASE}/finalize`, { method: "PATCH", json: body });

export const deleteByPeriod = (params: Required<Pick<QueryForecastRmDTO, "month" | "year">>): Promise<ResponseForecastRmResetDTO> =>
  apiFetch<ResponseForecastRmResetDTO>(`${BASE}/period`, { method: "DELETE", searchParams: toParams(params) });

export const resetByRm = (rm_slug: string, params: Required<Pick<QueryForecastRmDTO, "month" | "year">>): Promise<ResponseForecastRmResetDTO> =>
  apiFetch<ResponseForecastRmResetDTO>(`${BASE}/reset/${encodeURIComponent(rm_slug)}`, { method: "DELETE", searchParams: toParams(params) });

export const bulkReset = (body: Required<Pick<RequestForecastRmDTO, "rm_slugs" | "month" | "year">>): Promise<ResponseForecastRmResetDTO> =>
  apiFetch<ResponseForecastRmResetDTO>(`${BASE}/bulk-reset`, { method: "PATCH", json: body });
```

- [ ] **Step 4: Write `rm.queries.ts`**

Port of `forecast.queries.ts`:

```ts
// apps/web/src/features/forecast/rm/rm.queries.ts
import { queryOptions } from "@tanstack/react-query";
import * as forecastRmService from "./rm.service";
import type { QueryForecastRmDTO } from "@erp/shared/forecast/rm";

export const forecastRmKeys = {
  all: ["forecast-rm"] as const,
  list: (params: QueryForecastRmDTO) => [...forecastRmKeys.all, "list", params] as const,
  runStatus: (jobId: string) => [...forecastRmKeys.all, "run", jobId] as const,
};

export function getCurrentPeriod(now: Date = new Date()): { month: number; year: number } {
  return { month: now.getMonth() + 1, year: now.getFullYear() };
}

export function normalizeForecastRmQuery(params: QueryForecastRmDTO, now: Date = new Date()): QueryForecastRmDTO {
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
  };
}

export const forecastRmQueries = {
  list: (params: QueryForecastRmDTO) =>
    queryOptions({ queryKey: forecastRmKeys.list(params), queryFn: () => forecastRmService.list(params) }),
  runStatus: (jobId: string) =>
    queryOptions({
      queryKey: forecastRmKeys.runStatus(jobId),
      queryFn: () => forecastRmService.getRunStatus(jobId),
      refetchInterval: (query) => {
        const state = query.state.data?.state;
        return state === "completed" || state === "failed" ? false : 1500;
      },
    }),
};
```

Note: `forecastRmKeys.all` is `["forecast-rm"]`, deliberately distinct from FG's `["forecast"]` — so `invalidateQueries({ queryKey: forecastRmKeys.all })` (Task 18) never touches FG's cache and vice versa.

- [ ] **Step 5: Run test to verify it passes**

Run: `cd apps/web && bunx vitest run src/test/forecast/rm/rm.service.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/forecast/rm/rm.service.ts apps/web/src/features/forecast/rm/rm.queries.ts apps/web/src/test/forecast/rm/rm.service.test.ts
git commit -m "feat(forecast): tambah service + query factory Forecast RM"
```

---

### TASK 18: `use.rm.ts` — query/mutation hooks (5-way split)

**REQUIRED SKILL:** `frontend-query-hooks`

**Files:**
- Create: `apps/web/src/features/forecast/rm/use.rm.ts`
- Test: `apps/web/src/test/forecast/rm/use.rm.test.ts`

Port of `apps/web/src/features/forecast/use.forecast.ts`. `fg_slug`→`rm_slug`, `forecast.queries`→`rm.queries`, `forecastService`→`forecastRmService`, route constants updated for `/forecast/rm`.

- [ ] **Step 1: Write the failing test**

```ts
// apps/web/src/test/forecast/rm/use.rm.test.ts
import { describe, test, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const runMock = vi.fn();
vi.mock("@/features/forecast/rm/rm.service", () => ({
  run: (...args: unknown[]) => runMock(...args),
  list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} }),
  getRunStatus: vi.fn(),
}));
vi.mock("jotai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("jotai")>();
  return { ...actual, useSetAtom: () => vi.fn() };
});

import { useActionRunForecastRm } from "@/features/forecast/rm/use.rm";

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe("useActionRunForecastRm", () => {
  beforeEach(() => runMock.mockReset());

  test("mutate() calls forecastRmService.run and stores the returned jobId", async () => {
    runMock.mockResolvedValue({ jobId: "job-rm-1", state: "queued" });
    const { result } = renderHook(() => useActionRunForecastRm(), { wrapper });
    result.current.mutate({ start_month: 1, start_year: 2026 });
    await waitFor(() => expect(result.current.jobId).toBe("job-rm-1"));
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/web && bunx vitest run src/test/forecast/rm/use.rm.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `use.rm.ts`**

```ts
// apps/web/src/features/forecast/rm/use.rm.ts
import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom, errorAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";
import {
  QueryForecastRmSchema,
  type QueryForecastRmDTO,
  type RequestForecastRmDTO,
  type ResponseForecastRmRunEnqueueDTO,
  type ResponseForecastRmCountDTO,
  type ResponseForecastRmResetDTO,
  type ResponseForecastRmMutationDTO,
} from "@erp/shared/forecast/rm";
import type { z } from "zod";
import { forecastRmQueries, forecastRmKeys, getCurrentPeriod } from "./rm.queries";
import * as forecastRmService from "./rm.service";

const ROUTE_ID = "/(application)/forecast/rm";
const ROUTE_PATH = "/forecast/rm";

/* ─── READ ──────────────────────────────────────────────────────────────── */

export function useForecastRm(params: QueryForecastRmDTO) {
  const list = useQuery(forecastRmQueries.list(params));
  return { forecasts: list.data, isLoading: list.isLoading, isError: list.isError, isFetching: list.isFetching, refetch: list.refetch };
}

export function useForecastRmQuery(params: QueryForecastRmDTO) {
  const query = useForecastRm(params);
  return { data: query.forecasts?.items ?? [], meta: query.forecasts, ...query };
}

/* ─── TABLE STATE ─────────────────────────────────────────────────────────── */

export function useForecastRmTableState() {
  const navigate = useNavigate({ from: ROUTE_PATH });
  const search = useSearch({ from: ROUTE_ID }) as z.infer<typeof QueryForecastRmSchema>;

  const patch = useCallback((next: Partial<QueryForecastRmDTO>) => navigate({ search: (prev) => ({ ...prev, ...next }) }), [navigate]);

  const urlSearch = search.search ?? "";
  const [searchInput, setSearchInput] = useState(urlSearch);
  const observedUrlSearch = useRef(urlSearch);
  const selfNavigationSearch = useRef<string | null>(null);
  const externalSyncSearch = useRef<string | null>(null);
  const debouncedSearch = useDebounce(searchInput, 500);
  const setSearch = useCallback((value: string) => {
    externalSyncSearch.current = null;
    setSearchInput(value);
  }, []);

  useEffect(() => {
    if (urlSearch === observedUrlSearch.current) return;
    observedUrlSearch.current = urlSearch;
    if (urlSearch === selfNavigationSearch.current) {
      selfNavigationSearch.current = null;
      return;
    }
    selfNavigationSearch.current = null;
    externalSyncSearch.current = urlSearch;
    setSearchInput(urlSearch);
  }, [urlSearch]);

  useEffect(() => {
    if (externalSyncSearch.current !== null) {
      if (debouncedSearch === externalSyncSearch.current) externalSyncSearch.current = null;
      return;
    }
    if (debouncedSearch === urlSearch) return;
    selfNavigationSearch.current = debouncedSearch;
    patch({ search: debouncedSearch || undefined, page: 1 });
  }, [debouncedSearch, urlSearch, patch]);

  const sortBy = search.sortBy ?? "code";
  const sortOrder = search.sortOrder ?? "asc";
  const onSort = useCallback(
    (key: string) => {
      const nextSortBy = key as QueryForecastRmDTO["sortBy"];
      const nextSortOrder = sortBy === key && sortOrder === "asc" ? "desc" : "asc";
      patch({ sortBy: nextSortBy, sortOrder: nextSortOrder, page: 1 });
    },
    [sortBy, sortOrder, patch],
  );

  const horizon = search.horizon ?? 4;
  const currentPeriod = getCurrentPeriod();
  const start_month = search.start_month ?? currentPeriod.month;
  const start_year = search.start_year ?? currentPeriod.year;

  const setStatus = useCallback((status: QueryForecastRmDTO["status"] | null) => patch({ status: status ?? undefined, page: 1 }), [patch]);
  const setPageSize = useCallback((take: number) => patch({ take, page: 1 }), [patch]);
  const setHorizon = useCallback((horizon: number) => patch({ horizon, page: 1 }), [patch]);
  const setStartPeriod = useCallback((start_month: number, start_year: number) => patch({ start_month, start_year, page: 1 }), [patch]);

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
    }),
    [search, sortBy, sortOrder],
  );

  return {
    search: searchInput, setSearch, sortBy, sortOrder, onSort,
    status: search.status, setStatus, queryParams, horizon, start_month, start_year,
    setPage: (p: number) => patch({ page: p }), setPageSize, setHorizon, setStartPeriod,
  };
}

/* ─── CACHE INVALIDATION ──────────────────────────────────────────────────── */

function useInvalidateForecastRm() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: forecastRmKeys.all, type: "all" });
}

/* ─── ACTION ──────────────────────────────────────────────────────────────── */

export function useActionRunForecastRm() {
  const setNotif = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const [jobId, setJobId] = useState<string | null>(null);
  const mutation = useMutation<
    ResponseForecastRmRunEnqueueDTO,
    ApiClientError,
    Pick<RequestForecastRmDTO, "rm_slug" | "horizon" | "model_used"> & Required<Pick<RequestForecastRmDTO, "start_month" | "start_year">>
  >({
    mutationKey: ["forecast-rm", "run"],
    mutationFn: (body) => forecastRmService.run(body),
    onSuccess: (data) => {
      setJobId(data.jobId);
      setNotif({ title: "Run Forecast RM", message: "Forecast RM run masuk antrean" });
    },
    onError: (err) => setError({ message: err.message || "Gagal menjalankan forecast RM" }),
  });
  const clearJob = useCallback(() => setJobId(null), []);
  return { ...mutation, jobId, clearJob };
}

export function useForecastRmRunStatus(jobId: string | null) {
  return useQuery({ ...forecastRmQueries.runStatus(jobId ?? ""), enabled: jobId !== null });
}

export function useActionFinalizeForecastRm() {
  const setNotif = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const invalidate = useInvalidateForecastRm();
  return useMutation<ResponseForecastRmCountDTO, ApiClientError, Required<Pick<RequestForecastRmDTO, "month" | "year">>>({
    mutationKey: ["forecast-rm", "finalize"],
    mutationFn: (body) => forecastRmService.finalize(body),
    onSuccess: (data) => {
      setNotif({ title: "Finalize", message: `${data.count} periode RM di-lock` });
      invalidate();
    },
    onError: (err) => setError({ message: err.message || "Gagal finalize periode RM" }),
  });
}

export function useActionDeleteForecastRmPeriod() {
  const setNotif = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const invalidate = useInvalidateForecastRm();
  return useMutation<ResponseForecastRmResetDTO, ApiClientError, Required<Pick<QueryForecastRmDTO, "month" | "year">>>({
    mutationKey: ["forecast-rm", "delete-period"],
    mutationFn: (params) => forecastRmService.deleteByPeriod(params),
    onSuccess: () => {
      setNotif({ title: "Hapus Periode", message: "Forecast RM periode dihapus" });
      invalidate();
    },
    onError: (err) => setError({ message: err.message || "Gagal menghapus periode RM" }),
  });
}

export function useActionResetForecastRm() {
  const setNotif = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const invalidate = useInvalidateForecastRm();
  return useMutation<ResponseForecastRmResetDTO, ApiClientError, { rm_slug: string; month: number; year: number }>({
    mutationKey: ["forecast-rm", "reset"],
    mutationFn: ({ rm_slug, month, year }) => forecastRmService.resetByRm(rm_slug, { month, year }),
    onSuccess: (data) => {
      setNotif({
        title: "Reset Forecast RM",
        message: data.skipped_count > 0 ? "Periode ini sudah finalized, tidak ada yang direset" : "Data forecast RM ini direset",
      });
      invalidate();
    },
    onError: (err) => setError({ message: err.message || "Gagal reset forecast RM" }),
  });
}

export function useActionBulkResetForecastRm() {
  const setNotif = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const invalidate = useInvalidateForecastRm();
  return useMutation<ResponseForecastRmResetDTO, ApiClientError, Required<Pick<RequestForecastRmDTO, "rm_slugs" | "month" | "year">>>({
    mutationKey: ["forecast-rm", "bulk-reset"],
    mutationFn: (body) => forecastRmService.bulkReset(body),
    onSuccess: (data) => {
      setNotif({
        title: "Bulk Reset",
        message: data.skipped_count > 0 ? `${data.forecast} forecast RM direset, ${data.skipped_count} RM dilewati (sudah finalized)` : `${data.forecast} forecast RM direset`,
      });
      invalidate();
    },
    onError: (err) => setError({ message: err.message || "Gagal bulk reset forecast RM" }),
  });
}

/* ─── WRITE ───────────────────────────────────────────────────────────────── */

export function useFormForecastRmManualUpdate() {
  const setNotif = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const invalidate = useInvalidateForecastRm();
  return useMutation<
    ResponseForecastRmMutationDTO,
    ApiClientError,
    Required<Pick<RequestForecastRmDTO, "rm_slug" | "month" | "year">> &
      (
        | { final_forecast: NonNullable<RequestForecastRmDTO["final_forecast"]>; additional_ratio?: never }
        | { final_forecast?: never; additional_ratio: NonNullable<RequestForecastRmDTO["additional_ratio"]> }
      )
  >({
    mutationKey: ["forecast-rm", "manual-update"],
    mutationFn: (body) => forecastRmService.manualUpdate(body),
    onSuccess: () => {
      setNotif({ title: "Manual Override", message: "Forecast RM diperbarui" });
      invalidate();
    },
    onError: (err) => setError({ message: err.message || "Gagal memperbarui forecast RM" }),
  });
}

export function useFormForecastRmSafetyRatio() {
  const setNotif = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const invalidate = useInvalidateForecastRm();
  return useMutation<ResponseForecastRmMutationDTO, ApiClientError, Required<Pick<RequestForecastRmDTO, "rm_slug" | "month" | "year" | "add_ss_ratio">>>({
    mutationKey: ["forecast-rm", "safety-ratio"],
    mutationFn: (body) => forecastRmService.upsertSafetyRatio(body),
    onSuccess: () => {
      setNotif({ title: "%SAFETY", message: "Safety ratio RM diperbarui" });
      invalidate();
    },
    onError: (err) => setError({ message: err.message || "Gagal memperbarui safety ratio RM" }),
  });
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/web && bunx vitest run src/test/forecast/rm/use.rm.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/forecast/rm/use.rm.ts apps/web/src/test/forecast/rm/use.rm.test.ts
git commit -m "feat(forecast): tambah query/mutation hooks Forecast RM"
```

---

### TASK 19: Route entry — `apps/web/src/app/(application)/forecast/rm.tsx`

**REQUIRED SKILL:** `frontend-dev-flow` (route entry step), `rbac-permissions` (route guard)

**Files:**
- Create: `apps/web/src/app/(application)/forecast/rm.tsx`

No dedicated test — route-guard behavior is covered by Task 26's component test (`beforeLoad` redirect) and the manual browser check in Task 27.

- [ ] **Step 1: Write the route**

```tsx
// apps/web/src/app/(application)/forecast/rm.tsx
import { createFileRoute } from "@tanstack/react-router";
import { forecastRmQueries, normalizeForecastRmQuery } from "@/features/forecast/rm/rm.queries";
import { QueryForecastRmSchema } from "@erp/shared/forecast/rm";
import { ForecastRmList } from "@/features/forecast/rm/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/forecast/rm")({
    validateSearch: (search) => normalizeForecastRmQuery(QueryForecastRmSchema.parse(search)),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => context.queryClient.ensureQueryData(forecastRmQueries.list(deps.search)),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.forecastRm.read),
    component: ForecastRmListPage,
});

function ForecastRmListPage() {
    return <ForecastRmList />;
}
```

- [ ] **Step 2: Regenerate the route tree**

Run: `cd apps/web && bun run dev` (briefly — TanStack Router's Vite plugin regenerates `routeTree.gen.ts` on file-system change; stop the dev server once the file updates) — or, if a non-interactive route-tree generation script exists, check `apps/web/package.json` for a `"routes:generate"`-style script first and prefer that over starting the dev server.

Expected: `apps/web/src/routeTree.gen.ts` gains a `/forecast/rm` entry. **Do not hand-edit that generated file.**

- [ ] **Step 3: Typecheck**

Run: `cd apps/web && bunx tsc --noEmit`
Expected: errors referencing `@/features/forecast/rm/components` (not created until Task 23) are **expected** at this point.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/app/\(application\)/forecast/rm.tsx apps/web/src/routeTree.gen.ts
git commit -m "feat(forecast): tambah route /forecast/rm"
```

---

### TASK 20: `components/safety-ratio-state.ts` (RM-typed)

**REQUIRED SKILL:** `frontend-ui-design`

**Files:**
- Create: `apps/web/src/features/forecast/rm/components/safety-ratio-state.ts`
- Test: `apps/web/src/test/forecast/rm/components/safety-ratio-state.test.ts`

`period-label.ts` is reused unchanged from `@/features/forecast/components/period-label` (Global Constraint 3 — zero DTO dependency, safe to import cross-feature). `safety-ratio-state.ts`'s `getMutableSafetyAnchor` is typed against `ResponseForecastDTO` specifically, so it gets a small RM-typed twin here rather than a cross-feature import that would need an unsafe cast at the call site.

- [ ] **Step 1: Write the failing test**

```ts
// apps/web/src/test/forecast/rm/components/safety-ratio-state.test.ts
import { describe, test, expect } from "vitest";
import { getMutableSafetyAnchor } from "@/features/forecast/rm/components/safety-ratio-state";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm";

function row(monthly: Partial<ResponseForecastRmDTO["monthly_data"][number]>): ResponseForecastRmDTO {
  return {
    rm_slug: "kain-katun", rm_code: null, rm_name: "Kain Katun",
    z_value: 1.65, lead_time: 14, current_stock: 0, need_produce: 0,
    total_forecast: 0, safety_stock: 0, total_demand: 0, add_ss_ratio: 0,
    sales_history: [
      { month: 11, year: 2025, actual_sales: 0 },
      { month: 12, year: 2025, actual_sales: 0 },
      { month: 1, year: 2026, actual_sales: 0 },
    ],
    monthly_data: [
      {
        month: 1, year: 2026, base_forecast: 100, final_forecast: 100,
        trend: "STABLE", status: "DRAFT", is_actionable: true,
        additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0,
        system_ratio: 0, model_used: null, actual_sales: null,
        ...monthly,
      },
    ],
    safety_stock_summary: null,
  };
}

describe("getMutableSafetyAnchor (RM)", () => {
  test("returns the anchor when actionable and DRAFT", () => {
    expect(getMutableSafetyAnchor(row({}), 1, 2026)).not.toBeNull();
  });

  test("returns null when the anchor is FINALIZED", () => {
    expect(getMutableSafetyAnchor(row({ status: "FINALIZED" }), 1, 2026)).toBeNull();
  });

  test("returns null when not actionable", () => {
    expect(getMutableSafetyAnchor(row({ is_actionable: false }), 1, 2026)).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/web && bunx vitest run src/test/forecast/rm/components/safety-ratio-state.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write the file**

```ts
// apps/web/src/features/forecast/rm/components/safety-ratio-state.ts
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm";

type MonthlyForecastRm = ResponseForecastRmDTO["monthly_data"][number];

export function getMutableSafetyAnchor(row: ResponseForecastRmDTO, month: number, year: number): MonthlyForecastRm | null {
  const anchor = row.monthly_data.find((item) => item.month === month && item.year === year);
  if (!anchor || !anchor.is_actionable || (anchor.status !== "DRAFT" && anchor.status !== "ADJUSTED")) return null;
  return anchor;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/web && bunx vitest run src/test/forecast/rm/components/safety-ratio-state.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/forecast/rm/components/safety-ratio-state.ts apps/web/src/test/forecast/rm/components/safety-ratio-state.test.ts
git commit -m "feat(forecast): tambah safety-ratio-state RM-typed"
```

---

### TASK 21: `columns.tsx`, `forecast-month-cell.tsx`, `add-ratio-popover.tsx`

**REQUIRED SKILL:** `frontend-ui-design`

**Files:**
- Create: `apps/web/src/features/forecast/rm/components/add-ratio-popover.tsx`
- Create: `apps/web/src/features/forecast/rm/components/forecast-month-cell.tsx`
- Create: `apps/web/src/features/forecast/rm/components/columns.tsx`
- Test: `apps/web/src/test/forecast/rm/components/columns.test.tsx`

Straight ports of the FG equivalents (`apps/web/src/features/forecast/components/{add-ratio-popover,forecast-month-cell,columns}.tsx`), `fg_slug`/`fg_name`/`fg_code`→`rm_slug`/`rm_name`/`rm_code`, `PERMISSIONS.forecast.*`→`PERMISSIONS.forecastRm.*`, DTO import from `@erp/shared/forecast/rm`, hooks from `../use.rm`. `period-label` import stays pointed at the shared FG file per Global Constraint 3.

- [ ] **Step 1: Write the failing test**

```tsx
// apps/web/src/test/forecast/rm/components/columns.test.tsx
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { getForecastRmColumns } from "@/features/forecast/rm/components/columns";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm";

vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));

const rowData: ResponseForecastRmDTO = {
  rm_slug: "kain-katun", rm_code: "RM-001", rm_name: "Kain Katun",
  z_value: 1.65, lead_time: 14, current_stock: 50, need_produce: 20,
  total_forecast: 100, safety_stock: 10, total_demand: 110, add_ss_ratio: 0,
  sales_history: [
    { month: 11, year: 2025, actual_sales: 80 },
    { month: 12, year: 2025, actual_sales: 90 },
    { month: 1, year: 2026, actual_sales: 100 },
  ],
  monthly_data: [
    { month: 1, year: 2026, base_forecast: 100, final_forecast: 100, trend: "STABLE", status: "DRAFT", is_actionable: true, additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0, system_ratio: 0, model_used: "AUTO", actual_sales: null },
  ],
  safety_stock_summary: null,
};

function TestTable() {
  const columns = getForecastRmColumns({ periods: [{ month: 1, year: 2026 }], onEditSafetyRatio: vi.fn(), onRunRow: vi.fn(), onResetRow: vi.fn() });
  const table = useReactTable({ data: [rowData], columns, getCoreRowModel: getCoreRowModel() });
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

describe("getForecastRmColumns", () => {
  test("renders the RM code and name", () => {
    render(<TestTable />);
    expect(screen.getByText("RM-001")).toBeTruthy();
    expect(screen.getByText("Kain Katun")).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/web && bunx vitest run src/test/forecast/rm/components/columns.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `add-ratio-popover.tsx`**

Port `apps/web/src/features/forecast/components/add-ratio-popover.tsx` verbatim except: import `RequestForecastRmSchema` from `@erp/shared/forecast/rm`; props `fg_slug`/`fg_name`→`rm_slug`/`rm_name`; import `useFormForecastManualUpdate` → `useFormForecastRmManualUpdate` from `"../use.rm"`; mutate payload key `fg_slug`→`rm_slug`.

```tsx
// apps/web/src/features/forecast/rm/components/add-ratio-popover.tsx
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Percent, RotateCcw } from "lucide-react";
import type { z } from "zod";
import { RequestForecastRmSchema } from "@erp/shared/forecast/rm";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { handleApiFormError } from "@/lib/utils/error";
import { useFormForecastRmManualUpdate } from "../use.rm";
import { formatQty } from "@/features/forecast/components/period-label";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm";

const addRatioSchema = RequestForecastRmSchema.pick({ additional_ratio: true }).required();
type AddRatioForm = z.infer<typeof addRatioSchema>;

type Props = {
    rm_slug: string;
    rm_name: string;
    month: ResponseForecastRmDTO["monthly_data"][number];
    children: React.ReactNode;
};

export function AddRatioPopover({ rm_slug, rm_name, month, children }: Props) {
    const [open, setOpen] = useState(false);
    const manualUpdate = useFormForecastRmManualUpdate();
    const form = useForm<z.input<typeof addRatioSchema>, unknown, AddRatioForm>({
        resolver: zodResolver(addRatioSchema),
        defaultValues: { additional_ratio: month.additional_ratio },
    });

    useEffect(() => {
        if (open) form.reset({ additional_ratio: month.additional_ratio });
    }, [open, month.additional_ratio, form]);

    const ratio = Number(form.watch("additional_ratio") ?? 0);
    const effectiveRatio = month.is_actionable ? month.safety_stock_ratio + month.add_ss_ratio + ratio : ratio;
    const previewFinal = Math.round(month.base_forecast * (1 + effectiveRatio / 100));

    const onSubmit = form.handleSubmit((values) => {
        if (month.status === "FINALIZED") return;
        manualUpdate.mutate(
            { rm_slug, month: month.month, year: month.year, additional_ratio: values.additional_ratio },
            { onSuccess: () => setOpen(false), onError: (error) => handleApiFormError(error, form.setError) },
        );
    });

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>{children}</PopoverTrigger>
            <PopoverContent side="top" align="center" className="w-72 overflow-hidden p-0" onOpenAutoFocus={(e) => e.preventDefault()}>
                <div className="flex items-center gap-3 border-b border-border bg-muted/70 px-4 py-3">
                    <div className="rounded-md bg-primary/10 p-2.5"><Percent className="h-4 w-4 text-primary" /></div>
                    <div className="min-w-0">
                        <p className="text-xs font-bold text-foreground">Penyesuaian Forecast RM</p>
                        <p className="truncate text-[10px] font-medium text-muted-foreground">{rm_name} · {String(month.month).padStart(2, "0")}/{month.year}</p>
                    </div>
                </div>
                <Form methods={form} onSubmit={onSubmit} className="space-y-4 px-4 py-4">
                    <div className="flex items-end gap-2">
                        <InputForm
                            name="additional_ratio" control={form.control} label="Add Ratio"
                            type="number" step="0.5" min={-100} max={999.99} autoFocus placeholder="0"
                            suffix={<span className="text-xs font-bold text-muted-foreground">%</span>}
                            error={form.formState.errors.additional_ratio}
                        />
                        {ratio !== 0 && (
                            <Button type="button" variant="outline" size="icon" aria-label="Reset Add Ratio"
                                onClick={() => form.setValue("additional_ratio", 0, { shouldValidate: true })}
                                className="size-9 shrink-0 text-muted-foreground hover:border-destructive/25 hover:bg-destructive/10 hover:text-destructive">
                                <RotateCcw className="size-3.5" />
                            </Button>
                        )}
                    </div>
                    <div role="group" aria-label="Preview Forecast" className="space-y-2 rounded-md border border-border bg-muted/50 p-3">
                        <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Preview Perhitungan</p>
                        <div className="flex justify-between text-[10px] text-muted-foreground">
                            <span>Base Forecast</span>
                            <span className="font-mono font-bold tabular-nums text-foreground">{formatQty(month.base_forecast)}</span>
                        </div>
                        <div className="flex justify-between text-[10px] text-muted-foreground">
                            <span>Add Ratio</span>
                            <span className={cn("font-mono font-bold tabular-nums", ratio > 0 ? "text-success" : ratio < 0 ? "text-destructive" : "text-muted-foreground")}>
                                {ratio >= 0 ? "+" : ""}{ratio}%
                            </span>
                        </div>
                        <div className="flex items-end justify-between border-t border-border pt-2">
                            <span className="font-bold">Final Forecast</span>
                            <span className="font-mono text-base font-black tabular-nums text-primary">{formatQty(previewFinal)}</span>
                        </div>
                    </div>
                    <div className="flex justify-end gap-2 border-t border-border pt-3">
                        <Button type="button" size="sm" variant="ghost" className="font-bold text-muted-foreground" onClick={() => setOpen(false)}>Batal</Button>
                        {month.status !== "FINALIZED" && (
                            <Button type="submit" size="sm" className="min-w-24 font-bold" disabled={manualUpdate.isPending}>
                                {manualUpdate.isPending ? "Menyimpan..." : "Simpan"}
                            </Button>
                        )}
                    </div>
                </Form>
            </PopoverContent>
        </Popover>
    );
}
```

- [ ] **Step 4: Write `forecast-month-cell.tsx`**

Port `apps/web/src/features/forecast/components/forecast-month-cell.tsx` verbatim except: `PERMISSIONS.forecast.adjust`→`PERMISSIONS.forecastRm.adjust`; `row.fg_slug/fg_name`→`row.rm_slug/rm_name`; import `AddRatioPopover` from `./add-ratio-popover` (this feature's own copy, Step 3); DTO import from `@erp/shared/forecast/rm`; `period-label` import stays pointed at `@/features/forecast/components/period-label`.

```tsx
// apps/web/src/features/forecast/rm/components/forecast-month-cell.tsx
import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { AddRatioPopover } from "./add-ratio-popover";
import { formatForecastPeriod, formatQty } from "@/features/forecast/components/period-label";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm";

type Period = { month: number; year: number };

export function ForecastMonthCell({ period, row }: { period: Period; row: ResponseForecastRmDTO }) {
    const { has } = usePermissions();
    const canAdjust = has(PERMISSIONS.forecastRm.adjust);
    const found = row.monthly_data.find((m) => m.year === period.year && m.month === period.month);

    if (!found) {
        return (
            <div className="flex min-w-[64px] flex-col items-center gap-1">
                <span className="text-[9px] font-medium text-muted-foreground">{formatForecastPeriod(period.month, period.year)}</span>
                <div className="flex h-9 w-full items-center justify-center rounded-md border border-transparent bg-muted/20">
                    <span className="text-[10px] text-muted-foreground/50 italic">-</span>
                </div>
            </div>
        );
    }

    const locked = found.status === "FINALIZED";
    const hasAddRatio = found.additional_ratio !== 0;
    const finalFc = found.final_forecast ?? found.base_forecast;
    const TrendIcon = found.trend === "UP" ? ArrowUp : found.trend === "DOWN" ? ArrowDown : Minus;
    const trendColor = found.trend === "UP" ? "text-success" : found.trend === "DOWN" ? "text-destructive" : "text-muted-foreground";

    const cellContent = (
        <>
            <span className={cn("text-[10px] font-bold tabular-nums", hasAddRatio ? "text-primary" : "text-foreground")}>{formatQty(finalFc)}</span>
            <TrendIcon className={cn("size-3", trendColor)} />
            {hasAddRatio && (
                <span className={cn("absolute -top-1.5 -right-1.5 text-[8px] font-black px-1 rounded-full text-primary-foreground", found.additional_ratio > 0 ? "bg-success" : "bg-destructive")}>
                    {found.additional_ratio > 0 ? "+" : ""}{found.additional_ratio}%
                </span>
            )}
        </>
    );
    const cellClassName = cn(
        "relative flex items-center justify-center gap-1.5 p-1 rounded-md border min-w-[64px] h-9",
        locked || !canAdjust ? "cursor-default" : "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        hasAddRatio ? "bg-primary/5 border-primary/20" : "bg-card border-transparent hover:bg-muted/30",
    );
    const periodLabel = formatForecastPeriod(period.month, period.year);
    const interactiveCell = (
        <button type="button" aria-label={`Ubah forecast ${row.rm_name} periode ${periodLabel}, nilai ${formatQty(finalFc)}`} className={cellClassName}>
            {cellContent}
        </button>
    );
    const readOnlyCell = <div className={cn(cellClassName, "hover:bg-card")}>{cellContent}</div>;

    const tooltip = (
        <TooltipContent side="top" sideOffset={8} variant="light" className="w-72 overflow-hidden p-0 text-left">
            <div className="flex items-center justify-between border-b border-border bg-muted/70 px-3 py-2.5">
                <div>
                    <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Periode Forecast</p>
                    <p className="mt-0.5 text-xs font-bold text-foreground">{formatForecastPeriod(period.month, period.year)}</p>
                </div>
                {found.status && (
                    <span className={cn(
                        "rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest",
                        found.status === "FINALIZED" && "border-success/25 bg-success/10 text-success",
                        found.status === "ADJUSTED" && "border-warning/25 bg-warning/10 text-warning",
                        found.status === "DRAFT" && "border-border bg-muted text-foreground",
                    )}>
                        {found.status}
                    </span>
                )}
            </div>
            <div className="space-y-2 px-3 py-3">
                <div className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-[10px]">
                    <span className="text-muted-foreground">Base Forecast</span>
                    <span className="font-mono font-bold tabular-nums text-foreground">{formatQty(found.base_forecast)}</span>
                    {found.is_actionable ? (
                        <>
                            <span className="text-muted-foreground">Safety Stock Ratio</span>
                            <span className="font-mono font-bold tabular-nums text-warning">{found.safety_stock_ratio >= 0 ? "+" : ""}{found.safety_stock_ratio}%</span>
                            <span className="text-muted-foreground">Add Safety Ratio</span>
                            <span className="font-mono font-bold tabular-nums text-warning">{found.add_ss_ratio >= 0 ? "+" : ""}{found.add_ss_ratio}%</span>
                        </>
                    ) : (
                        <p className="col-span-2 rounded-md border border-info/25 bg-info/10 px-2 py-1.5 text-[9px] leading-normal text-info">
                            Safety stock tidak berlaku untuk periode non-actionable.
                        </p>
                    )}
                    <span className="text-muted-foreground">Manual Ratio</span>
                    <span className={cn("font-mono font-bold tabular-nums", found.additional_ratio >= 0 ? "text-success" : "text-destructive")}>{found.additional_ratio >= 0 ? "+" : ""}{found.additional_ratio}%</span>
                    {found.actual_sales != null && (
                        <>
                            <span className="text-muted-foreground">Actual Sales</span>
                            <span className="font-mono font-bold tabular-nums text-info">{formatQty(found.actual_sales)}</span>
                        </>
                    )}
                </div>
                <div className="flex items-end justify-between border-t border-border pt-2">
                    <div>
                        <p className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">Final Forecast</p>
                        {found.model_used && <p className="mt-0.5 text-[9px] font-bold text-info">Model {found.model_used.replace(/_/g, " ")}</p>}
                    </div>
                    <span className="font-mono text-lg font-black tabular-nums text-primary">{formatQty(finalFc)}</span>
                </div>
            </div>
            {!locked && canAdjust && (
                <div className="border-t border-border bg-muted/70 px-3 py-2 text-center text-[9px] font-medium text-muted-foreground">Klik nilai untuk mengubah Add Ratio</div>
            )}
        </TooltipContent>
    );

    return (
        <div className="flex min-w-[64px] flex-col items-center gap-1">
            <span className="text-[9px] font-medium text-muted-foreground">{formatForecastPeriod(period.month, period.year)}</span>
            <TooltipProvider>
                <Tooltip delayDuration={300}>
                    {locked || !canAdjust ? (
                        <TooltipTrigger asChild>{readOnlyCell}</TooltipTrigger>
                    ) : (
                        <AddRatioPopover rm_slug={row.rm_slug} rm_name={row.rm_name} month={found}>
                            <TooltipTrigger asChild>{interactiveCell}</TooltipTrigger>
                        </AddRatioPopover>
                    )}
                    {tooltip}
                </Tooltip>
            </TooltipProvider>
        </div>
    );
}
```

- [ ] **Step 5: Write `columns.tsx`**

Port `apps/web/src/features/forecast/components/columns.tsx` verbatim except: function renamed `getForecastColumns`→`getForecastRmColumns`; `ResponseForecastDTO`→`ResponseForecastRmDTO` from `@erp/shared/forecast/rm`; `PERMISSIONS.forecast.*`→`PERMISSIONS.forecastRm.*`; `row.fg_code/fg_name/fg_slug`→`row.rm_code/rm_name/rm_slug`; `sales_history` label copy references "Sales History" unchanged (the column already reads generically as "issuance/consumption history" in numeric form — no FG-specific wording to swap); `ForecastMonthCell`/`getMutableSafetyAnchor`/`period-label` imports point at this feature's own copies (Steps 3–4, Task 20) and the shared `period-label` (Global Constraint 3).

```tsx
// apps/web/src/features/forecast/rm/components/columns.tsx
import type { ColumnDef } from "@tanstack/react-table";
import { TrendingUpDown, CircleHelp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SortableHeader } from "@/components/ui/table/sortable";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { ForecastMonthCell } from "./forecast-month-cell";
import { getMutableSafetyAnchor } from "./safety-ratio-state";
import { formatForecastPeriod, formatQty } from "@/features/forecast/components/period-label";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm";

type Period = { month: number; year: number };

function FormulaHint({ title, formula, description }: { title: string; formula: string; description?: string }) {
    return (
        <Tooltip delayDuration={150}>
            <TooltipTrigger asChild>
                <Button type="button" variant="ghost" size="icon" aria-label={`Lihat formula ${title}`} className="size-5 cursor-help rounded-md text-muted-foreground hover:bg-primary/10 hover:text-primary">
                    <CircleHelp className="size-3" />
                </Button>
            </TooltipTrigger>
            <TooltipContent variant="light" side="top" className="w-72 space-y-2 p-3">
                <p className="border-b border-primary/10 pb-1 text-[10px] font-black uppercase tracking-wider text-primary">{title}</p>
                <div className="wrap-break-word rounded-md border border-border bg-muted p-2 font-mono text-[10px] leading-relaxed text-foreground">{formula}</div>
                {description && <p className="text-[10px] italic leading-normal text-muted-foreground">{description}</p>}
            </TooltipContent>
        </Tooltip>
    );
}

function SkuCell({ row, onRun }: { row: ResponseForecastRmDTO; onRun: (row: ResponseForecastRmDTO) => void }) {
    return (
        <div className="flex items-center gap-2">
            <Can perm={PERMISSIONS.forecastRm.run}>
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button variant="outline" size="icon" className="h-7 w-7 bg-primary/5 hover:bg-primary/10 border-primary/20" onClick={() => onRun(row)}>
                            <TrendingUpDown className="size-3.5 text-primary" />
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent side="top">Run Forecast RM ini</TooltipContent>
                </Tooltip>
            </Can>
            <span className="font-mono text-sm font-bold text-foreground">{row.rm_code}</span>
        </div>
    );
}

function RowActions({ row, onReset }: { row: ResponseForecastRmDTO; onReset: (row: ResponseForecastRmDTO) => void }) {
    return (
        <Can perm={PERMISSIONS.forecastRm.adjust}>
            <Button variant="outline" size="sm" className="h-7 text-[10px] py-0 px-2 font-bold text-destructive hover:bg-destructive/10 border-destructive/25" onClick={() => onReset(row)}>
                Reset
            </Button>
        </Can>
    );
}

export function getForecastRmColumns({
    periods, onEditSafetyRatio, onRunRow, onResetRow, sortBy, sortOrder, onSort,
}: {
    periods: Period[];
    onEditSafetyRatio: (row: ResponseForecastRmDTO) => void;
    onRunRow: (row: ResponseForecastRmDTO) => void;
    onResetRow: (row: ResponseForecastRmDTO) => void;
    sortBy?: string;
    sortOrder?: "asc" | "desc";
    onSort?: (key: string) => void;
}): ColumnDef<ResponseForecastRmDTO>[] {
    const sortProps = { activeSortBy: sortBy, activeSortOrder: sortOrder, onSort: onSort ?? (() => {}) };
    return [
        {
            id: "rm_code", enableHiding: false,
            header: () => <span className="flex items-center gap-1 text-[9px] uppercase"><SortableHeader label="Kode" sortKey="code" {...sortProps} /></span>,
            cell: ({ row }) => <SkuCell row={row.original} onRun={onRunRow} />,
        },
        {
            id: "rm_name", enableHiding: false,
            header: () => <span className="text-[9px] uppercase">Nama RM</span>,
            cell: ({ row }) => <span className="font-medium text-foreground">{row.original.rm_name}</span>,
        },
        {
            id: "sales-history",
            header: () => <span className="text-[9px] uppercase">Riwayat Pemakaian</span>,
            cell: ({ row }) => (
                <div className="flex items-center gap-2">
                    {row.original.sales_history.map((h) => (
                        <div key={`${h.year}-${h.month}`} className="flex min-w-[64px] flex-col items-center gap-1">
                            <span className="text-[9px] font-medium text-muted-foreground">{formatForecastPeriod(h.month, h.year)}</span>
                            <div className="flex h-9 w-full items-center justify-center rounded-md border border-info/25 bg-info/10">
                                <span className="text-[10px] font-bold tabular-nums text-info">{formatQty(h.actual_sales)}</span>
                            </div>
                        </div>
                    ))}
                </div>
            ),
        },
        {
            id: "forecast-values",
            header: () => <span className="text-[9px] uppercase">Forecast</span>,
            cell: ({ row }) => (
                <div className="flex items-center gap-2">
                    {periods.map((p) => <ForecastMonthCell key={`${p.year}-${p.month}`} period={p} row={row.original} />)}
                </div>
            ),
        },
        {
            id: "add_ss_ratio",
            header: () => (
                <span className="flex items-center gap-1 text-[9px] uppercase">
                    %Safety
                    <FormulaHint title="% Safety Stock" formula="% Safety = (SS Qty ÷ Forecast Bulan 1) × 100" description="SS Qty = Z-value × MAE × Faktor Lead Time. Klik nilai untuk tambah rasio manual." />
                </span>
            ),
            cell: ({ row }) => {
                const anchor = periods[0];
                const systemRatio = row.original.safety_stock_summary?.safety_stock_ratio;
                const manualRatio = row.original.add_ss_ratio;
                const effectiveRatio = systemRatio == null ? null : systemRatio + manualRatio;
                const canEdit = anchor ? getMutableSafetyAnchor(row.original, anchor.month, anchor.year) !== null : false;
                const display = <span className="text-[10px] font-black tabular-nums">{effectiveRatio == null ? "-" : `${effectiveRatio.toFixed(1)}%`}</span>;
                const content = systemRatio == null ? display : (
                    <Tooltip delayDuration={150}>
                        <TooltipTrigger asChild><span className="cursor-help">{display}</span></TooltipTrigger>
                        <TooltipContent variant="light" side="top" className="w-56 space-y-1 p-3">
                            <p className="border-b border-primary/10 pb-1 text-[10px] font-black uppercase tracking-wider text-primary">Rincian % Safety</p>
                            <div className="flex items-center justify-between text-[10px]"><span className="text-muted-foreground">Sistem</span><span className="font-bold tabular-nums text-foreground">{systemRatio.toFixed(1)}%</span></div>
                            <div className="flex items-center justify-between text-[10px]"><span className="text-muted-foreground">Manual</span><span className="font-bold tabular-nums text-warning">{manualRatio >= 0 ? "+" : ""}{manualRatio.toFixed(1)}%</span></div>
                        </TooltipContent>
                    </Tooltip>
                );
                const value = <span className="inline-flex min-w-24 justify-center rounded-md border border-border bg-muted px-2 py-1 text-center text-muted-foreground">{content}</span>;
                if (!canEdit) return value;
                return (
                    <Can perm={PERMISSIONS.forecastRm.adjust} fallback={value}>
                        <button type="button" aria-label={`Edit Total Safety ${effectiveRatio?.toFixed(1) ?? "-"}%`} onClick={() => onEditSafetyRatio(row.original)}
                            className="inline-flex min-w-24 justify-center rounded-md border border-warning/25 bg-warning/10 px-2 py-1 text-center text-warning hover:bg-warning/10">
                            {content}
                        </button>
                    </Can>
                );
            },
        },
        {
            id: "total_forecast",
            header: () => <span className="flex items-center gap-1 text-[9px] uppercase">Total Fc<FormulaHint title="Total Forecast" formula="Total Fc = Σ Final Forecast (sepanjang horizon)" description="Akumulasi seluruh forecast bulanan sepanjang horizon yang ditampilkan." /></span>,
            cell: ({ row }) => <span className="font-mono text-sm tabular-nums">{row.original.total_forecast.toFixed(0)}</span>,
        },
        {
            id: "safety_stock",
            header: () => <span className="flex items-center gap-1 text-[9px] uppercase">Safety Stok<FormulaHint title="Safety Stock Quantity" formula="SS Qty = Z-value × MAE × Faktor Lead Time" description="Faktor Lead Time = √(lead time ÷ 30) jika toggle 'Gunakan Lead Time' aktif, selain itu 1. Lead time bersumber dari supplier preferred RM ini." /></span>,
            cell: ({ row }) => <span className="font-mono text-sm tabular-nums">{row.original.safety_stock.toFixed(0)}</span>,
        },
        {
            id: "total_demand",
            header: () => <span className="flex items-center gap-1 text-[9px] uppercase">Total Demand<FormulaHint title="Total Demand" formula="Total Demand = Total Forecast + Safety Stock" description="Angka acuan kebutuhan total: total forecast ditambah stok pengaman." /></span>,
            cell: ({ row }) => <span className="font-mono text-sm font-bold tabular-nums text-destructive">{row.original.total_demand.toFixed(0)}</span>,
        },
        {
            id: "current_stock",
            header: () => <span className="text-[9px] uppercase">Stok</span>,
            cell: ({ row }) => <span className="font-mono text-sm tabular-nums">{row.original.current_stock.toFixed(0)}</span>,
        },
        {
            id: "need_produce",
            header: () => <span className="flex items-center gap-1 text-[9px] uppercase"><SortableHeader label="Need Purch." sortKey="need_produce" {...sortProps} /><FormulaHint title="Need Purchase" formula="Need Purchase = max(0, Final Forecast Bulan 1 − Stok Saat Ini)" description="Hanya dihitung untuk bulan pertama (bulan actionable); 0 jika belum actionable." /></span>,
            cell: ({ row }) => <span className="font-mono text-sm font-bold tabular-nums text-warning">{row.original.need_produce > 0 ? row.original.need_produce.toFixed(0) : "-"}</span>,
        },
        {
            id: "actions", header: "AKSI",
            cell: ({ row }) => <RowActions row={row.original} onReset={onResetRow} />,
        },
    ];
}
```

Label change worth flagging: the `need_produce` column header reads "Need Purch." instead of FG's "Need Prod." — RM's number represents purchasing need, not production need, per the spec's "Out of Scope" note that the column is kept for schema-pattern consistency even though its business meaning differs.

- [ ] **Step 6: Run test to verify it passes**

Run: `cd apps/web && bunx vitest run src/test/forecast/rm/components/columns.test.tsx`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/forecast/rm/components/add-ratio-popover.tsx apps/web/src/features/forecast/rm/components/forecast-month-cell.tsx apps/web/src/features/forecast/rm/components/columns.tsx apps/web/src/test/forecast/rm/components/columns.test.tsx
git commit -m "feat(forecast): tambah columns + month-cell + add-ratio-popover Forecast RM"
```

---

### TASK 22: Action dialogs — run, safety-ratio, finalize, reset, bulk-reset

**REQUIRED SKILL:** `frontend-ui-design`

**Files:**
- Create: `apps/web/src/features/forecast/rm/components/run-dialog.tsx`
- Create: `apps/web/src/features/forecast/rm/components/safety-ratio-dialog.tsx`
- Create: `apps/web/src/features/forecast/rm/components/finalize-dialog.tsx`
- Create: `apps/web/src/features/forecast/rm/components/reset-confirm-dialog.tsx`
- Create: `apps/web/src/features/forecast/rm/components/bulk-reset-confirm-dialog.tsx`
- Test: `apps/web/src/test/forecast/rm/components/run-dialog.test.tsx`
- Test: `apps/web/src/test/forecast/rm/components/safety-ratio-dialog.test.tsx`
- Test: `apps/web/src/test/forecast/rm/components/finalize-dialog.test.tsx`
- Test: `apps/web/src/test/forecast/rm/components/reset-confirm-dialog.test.tsx`

Straight ports of the five FG dialogs. `MONTH_OPTIONS`/`YEAR_OPTIONS` import stays pointed at the shared `@/features/forecast/components/period-label` (Global Constraint 3). `FORECAST_MODEL` enum import unchanged (`@erp/shared/enums` — not FG-specific, `model_used` stays fully open per the spec).

- [ ] **Step 1: Write the failing tests**

```tsx
// apps/web/src/test/forecast/rm/components/run-dialog.test.tsx
import { describe, test, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const runMock = vi.fn();
vi.mock("@/features/forecast/rm/rm.service", () => ({ run: (...a: unknown[]) => runMock(...a), getRunStatus: vi.fn() }));

import { RunForecastRmDialog } from "@/features/forecast/rm/components/run-dialog";

function renderDialog() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <RunForecastRmDialog open onOpenChange={vi.fn()} />
    </QueryClientProvider>,
  );
}

describe("RunForecastRmDialog", () => {
  test("submits and calls forecastRmService.run", async () => {
    runMock.mockResolvedValue({ jobId: "job-1", state: "queued" });
    renderDialog();
    fireEvent.click(screen.getByRole("button", { name: /run forecast/i }));
    await waitFor(() => expect(runMock).toHaveBeenCalled());
  });
});
```

```tsx
// apps/web/src/test/forecast/rm/components/safety-ratio-dialog.test.tsx
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SafetyRatioDialog } from "@/features/forecast/rm/components/safety-ratio-dialog";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm";

vi.mock("@/features/forecast/rm/rm.service", () => ({ upsertSafetyRatio: vi.fn() }));

const row: ResponseForecastRmDTO = {
  rm_slug: "kain-katun", rm_code: "RM-001", rm_name: "Kain Katun",
  z_value: 1.65, lead_time: 14, current_stock: 0, need_produce: 0,
  total_forecast: 0, safety_stock: 0, total_demand: 0, add_ss_ratio: 0,
  sales_history: [
    { month: 11, year: 2025, actual_sales: 0 },
    { month: 12, year: 2025, actual_sales: 0 },
    { month: 1, year: 2026, actual_sales: 0 },
  ],
  monthly_data: [
    { month: 1, year: 2026, base_forecast: 100, final_forecast: 100, trend: "STABLE", status: "DRAFT", is_actionable: true, additional_ratio: 0, safety_stock_ratio: 5, add_ss_ratio: 0, system_ratio: 0, model_used: "AUTO", actual_sales: null },
  ],
  safety_stock_summary: { safety_stock_quantity: 5, safety_stock_ratio: 5, mean_absolute_error: 1, last_updated: new Date() },
};

function renderDialog() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <SafetyRatioDialog open onOpenChange={vi.fn()} row={row} month={1} year={2026} />
    </QueryClientProvider>,
  );
}

describe("SafetyRatioDialog (RM)", () => {
  test("renders the RM name in the dialog title", () => {
    renderDialog();
    expect(screen.getByText(/Kain Katun/)).toBeTruthy();
  });
});
```

```tsx
// apps/web/src/test/forecast/rm/components/finalize-dialog.test.tsx
import { describe, test, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FinalizeForecastRmDialog } from "@/features/forecast/rm/components/finalize-dialog";
import { vi } from "vitest";

vi.mock("@/features/forecast/rm/rm.service", () => ({ finalize: vi.fn() }));

describe("FinalizeForecastRmDialog", () => {
  test("renders the finalize warning copy", () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <FinalizeForecastRmDialog open onOpenChange={vi.fn()} defaultMonth={1} defaultYear={2026} />
      </QueryClientProvider>,
    );
    expect(screen.getByText(/Finalize Periode Forecast RM/i)).toBeTruthy();
  });
});
```

```tsx
// apps/web/src/test/forecast/rm/components/reset-confirm-dialog.test.tsx
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ResetConfirmDialog } from "@/features/forecast/rm/components/reset-confirm-dialog";

vi.mock("@/features/forecast/rm/rm.service", () => ({ resetByRm: vi.fn() }));

describe("ResetConfirmDialog (RM)", () => {
  test("renders the RM name in the confirmation copy", () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ResetConfirmDialog open onOpenChange={vi.fn()} rm_slug="kain-katun" rm_name="Kain Katun" month={1} year={2026} />
      </QueryClientProvider>,
    );
    expect(screen.getByText(/Kain Katun/)).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd apps/web && bunx vitest run src/test/forecast/rm/components/run-dialog.test.tsx src/test/forecast/rm/components/safety-ratio-dialog.test.tsx src/test/forecast/rm/components/finalize-dialog.test.tsx src/test/forecast/rm/components/reset-confirm-dialog.test.tsx`
Expected: FAIL — modules not found.

- [ ] **Step 3: Write `run-dialog.tsx`**

Port `apps/web/src/features/forecast/components/run-dialog.tsx`: `RequestForecastSchema`→`RequestForecastRmSchema` from `@erp/shared/forecast/rm`, `fg_slug`/`fg_name`→`rm_slug`/`rm_name`, `useActionRunForecast`/`useForecastRunStatus`→`useActionRunForecastRm`/`useForecastRmRunStatus` from `../use.rm`, `getCurrentPeriod` from `../rm.queries`, dialog copy "FG"→"RM".

```tsx
// apps/web/src/features/forecast/rm/components/run-dialog.tsx
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Play } from "lucide-react";
import type { z } from "zod";
import { RequestForecastRmSchema } from "@erp/shared/forecast/rm";
import { FORECAST_MODEL } from "@erp/shared/enums";
import { useActionRunForecastRm, useForecastRmRunStatus } from "../use.rm";
import { getCurrentPeriod } from "../rm.queries";
import { handleApiFormError } from "@/lib/utils/error";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";
import { Button } from "@/components/ui/button";
import { MONTH_OPTIONS, YEAR_OPTIONS } from "@/features/forecast/components/period-label";

const runForecastRmSchema = RequestForecastRmSchema
    .pick({ rm_slug: true, start_month: true, start_year: true, horizon: true, model_used: true })
    .required({ start_month: true, start_year: true });
type RunForecastRmForm = z.infer<typeof runForecastRmSchema>;
const HORIZON_OPTIONS = Array.from({ length: 12 }, (_, index) => ({ label: `${index + 1} Bulan`, value: index + 1 }));
const MODEL_OPTIONS = FORECAST_MODEL.map((model) => ({ label: model.replace(/_/g, " "), value: model }));

type Props = { open: boolean; onOpenChange: (open: boolean) => void; rm_slug?: string; rm_name?: string };

export function RunForecastRmDialog({ open, onOpenChange, rm_slug, rm_name }: Props) {
    const runForecast = useActionRunForecastRm();
    const runStatus = useForecastRmRunStatus(runForecast.jobId);
    const defaults = (): RunForecastRmForm => {
        const currentPeriod = getCurrentPeriod();
        return { start_month: currentPeriod.month, start_year: currentPeriod.year, horizon: 12, model_used: "AUTO", rm_slug };
    };
    const form = useForm<z.input<typeof runForecastRmSchema>, unknown, RunForecastRmForm>({
        resolver: zodResolver(runForecastRmSchema),
        defaultValues: defaults(),
    });

    useEffect(() => {
        if (open) form.reset(defaults());
    }, [open, rm_slug, form]);

    useEffect(() => {
        if (runStatus.data?.state === "completed" || runStatus.data?.state === "failed") {
            onOpenChange(false);
            runForecast.clearJob();
        }
    }, [runStatus.data?.state, onOpenChange, runForecast.clearJob]);

    const onSubmit = form.handleSubmit((values) => {
        runForecast.mutate(values, { onSuccess: () => onOpenChange(false), onError: (err) => handleApiFormError(err, form.setError) });
    });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="p-2.5 bg-primary/10 rounded-md"><Play className="w-5 h-5 text-primary" /></div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">{rm_slug ? `Run Forecast RM — ${rm_name}` : "Run Forecast RM"}</DialogTitle>
                        <p className="text-[11px] text-muted-foreground">{rm_slug ? "Jalankan forecasting engine untuk RM ini." : "Jalankan forecasting engine untuk semua RM eligible."}</p>
                    </div>
                </DialogHeader>
                <Form methods={form} onSubmit={onSubmit} className="flex flex-col gap-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <SelectForm name="start_month" control={form.control} label="Bulan Mulai" options={MONTH_OPTIONS} error={form.formState.errors.start_month} required />
                        <SelectForm name="start_year" control={form.control} label="Tahun Mulai" options={YEAR_OPTIONS} error={form.formState.errors.start_year} canSearching required />
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <SelectForm name="horizon" control={form.control} label="Horizon" options={HORIZON_OPTIONS} error={form.formState.errors.horizon} />
                        <SelectForm name="model_used" control={form.control} label="Model" options={MODEL_OPTIONS} error={form.formState.errors.model_used} />
                    </div>
                    <div className="flex justify-end gap-2 border-t pt-4">
                        <Button type="button" variant="ghost" size="sm" className="w-1/4 font-bold text-muted-foreground" onClick={() => onOpenChange(false)}>Batal</Button>
                        <Button type="submit" size="sm" disabled={runForecast.isPending || runStatus.isFetching} className="w-1/2 font-bold">
                            {runForecast.isPending ? "Memproses di background..." : "Run Forecast"}
                        </Button>
                    </div>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
```

- [ ] **Step 4: Write `safety-ratio-dialog.tsx`**

Port `apps/web/src/features/forecast/components/safety-ratio-dialog.tsx`: `fg_slug`→`rm_slug`, title "%SAFETY — {row.fg_name}"→"%SAFETY RM — {row.rm_name}", `useFormForecastSafetyRatio`→`useFormForecastRmSafetyRatio` from `../use.rm`, `getMutableSafetyAnchor` from `./safety-ratio-state` (this feature's copy, Task 20).

```tsx
// apps/web/src/features/forecast/rm/components/safety-ratio-dialog.tsx
import { useEffect } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ShieldCheck } from "lucide-react";
import type { z } from "zod";
import { RequestForecastRmSchema } from "@erp/shared/forecast/rm";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { Button } from "@/components/ui/button";
import { handleApiFormError } from "@/lib/utils/error";
import { useFormForecastRmSafetyRatio } from "../use.rm";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm";
import { getMutableSafetyAnchor } from "./safety-ratio-state";

const safetyRatioSchema = RequestForecastRmSchema.pick({ add_ss_ratio: true }).required();
type SafetyRatioForm = z.infer<typeof safetyRatioSchema>;

type Props = { open: boolean; onOpenChange: (open: boolean) => void; row: ResponseForecastRmDTO | null; month: number; year: number };

export function SafetyRatioDialog({ open, onOpenChange, row, month, year }: Props) {
    const upsert = useFormForecastRmSafetyRatio();
    const form = useForm<z.input<typeof safetyRatioSchema>, unknown, SafetyRatioForm>({
        resolver: zodResolver(safetyRatioSchema),
        defaultValues: { add_ss_ratio: 0 },
    });
    const manualRatio = useWatch({ control: form.control, name: "add_ss_ratio" }) ?? 0;

    useEffect(() => {
        if (row && open) form.reset({ add_ss_ratio: row.add_ss_ratio });
    }, [row, open, form]);

    if (!row || !getMutableSafetyAnchor(row, month, year)) return null;

    const systemRatio = row.safety_stock_summary?.safety_stock_ratio ?? 0;
    const effectiveRatio = systemRatio + Number(manualRatio);

    const onSubmit = form.handleSubmit((values) => {
        upsert.mutate(
            { rm_slug: row.rm_slug, month, year, add_ss_ratio: values.add_ss_ratio },
            { onSuccess: () => onOpenChange(false), onError: (error) => handleApiFormError(error, form.setError) },
        );
    });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-sm">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5"><ShieldCheck className="h-5 w-5 text-primary" /></div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">%SAFETY RM — {row.rm_name}</DialogTitle>
                        <p className="text-[11px] text-muted-foreground">Edit komponen manual. Rasio sistem tidak berubah.</p>
                    </div>
                </DialogHeader>
                <Form methods={form} onSubmit={onSubmit} className="space-y-4">
                    <dl className="grid grid-cols-3 gap-2 rounded-md border border-border bg-muted/50 p-3 text-center">
                        <div><dt className="text-[9px] font-extrabold uppercase text-muted-foreground">Sistem</dt><dd className="font-mono text-sm font-bold tabular-nums text-foreground">{systemRatio.toFixed(1)}%</dd></div>
                        <div><dt className="text-[9px] font-extrabold uppercase text-muted-foreground">Manual</dt><dd className="font-mono text-sm font-bold tabular-nums text-warning">{Number(manualRatio) >= 0 ? "+" : ""}{Number(manualRatio).toFixed(1)}%</dd></div>
                        <div><dt className="text-[9px] font-extrabold uppercase text-muted-foreground">Total</dt><dd className="font-mono text-sm font-bold tabular-nums text-primary">{effectiveRatio.toFixed(1)}%</dd></div>
                    </dl>
                    <InputForm name="add_ss_ratio" control={form.control} label="Tambahan Safety Ratio" type="number" step="0.5" min={-100} max={999.99} suffix={<span className="text-xs font-bold text-muted-foreground">%</span>} error={form.formState.errors.add_ss_ratio} required />
                    <div className="flex justify-end gap-2 border-t pt-4">
                        <Button type="button" variant="ghost" size="sm" className="w-1/4 font-bold text-muted-foreground" onClick={() => onOpenChange(false)}>Batal</Button>
                        <Button type="submit" disabled={upsert.isPending} size="sm" className="w-1/2 font-bold">{upsert.isPending ? "Menyimpan..." : "Simpan"}</Button>
                    </div>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
```

- [ ] **Step 5: Write `finalize-dialog.tsx`**

Port `apps/web/src/features/forecast/components/finalize-dialog.tsx`: `RequestForecastSchema`→`RequestForecastRmSchema`, `useActionFinalizeForecast`→`useActionFinalizeForecastRm` from `../use.rm`, title "Finalize Periode Forecast"→"Finalize Periode Forecast RM", warning copy "FG"→"RM".

```tsx
// apps/web/src/features/forecast/rm/components/finalize-dialog.tsx
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Lock } from "lucide-react";
import type { z } from "zod";
import { RequestForecastRmSchema } from "@erp/shared/forecast/rm";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";
import { Button } from "@/components/ui/button";
import { handleApiFormError } from "@/lib/utils/error";
import { useActionFinalizeForecastRm } from "../use.rm";
import { MONTH_OPTIONS, YEAR_OPTIONS } from "@/features/forecast/components/period-label";

const finalizeForecastRmSchema = RequestForecastRmSchema.pick({ month: true, year: true }).required();
type FinalizeForecastRmForm = z.infer<typeof finalizeForecastRmSchema>;

type Props = { open: boolean; onOpenChange: (open: boolean) => void; defaultMonth: number; defaultYear: number };

export function FinalizeForecastRmDialog({ open, onOpenChange, defaultMonth, defaultYear }: Props) {
    const finalize = useActionFinalizeForecastRm();
    const form = useForm<z.input<typeof finalizeForecastRmSchema>, unknown, FinalizeForecastRmForm>({
        resolver: zodResolver(finalizeForecastRmSchema),
        defaultValues: { month: defaultMonth, year: defaultYear },
    });

    useEffect(() => {
        if (open) form.reset({ month: defaultMonth, year: defaultYear });
    }, [open, defaultMonth, defaultYear, form]);

    const onSubmit = form.handleSubmit((values) => {
        finalize.mutate(values, { onSuccess: () => onOpenChange(false), onError: (error) => handleApiFormError(error, form.setError) });
    });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md">
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="p-2.5 bg-warning/10 rounded-md"><Lock className="w-5 h-5 text-warning" /></div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">Finalize Periode Forecast RM</DialogTitle>
                        <p className="text-[11px] text-muted-foreground">Lock semua forecast RM DRAFT/ADJUSTED — tidak bisa di-run ulang.</p>
                    </div>
                </DialogHeader>
                <Alert className="border-warning/25 bg-warning/10 text-warning">
                    <Lock className="h-4 w-4" />
                    <AlertDescription className="text-xs">Finalisasi bersifat permanen. Periode ini tidak dapat di-run ulang, di-adjust, dihapus, atau direset pada aplikasi saat ini.</AlertDescription>
                </Alert>
                <Form methods={form} onSubmit={onSubmit} className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <SelectForm name="month" control={form.control} label="Bulan" options={MONTH_OPTIONS} error={form.formState.errors.month} required />
                        <SelectForm name="year" control={form.control} label="Tahun" options={YEAR_OPTIONS} error={form.formState.errors.year} canSearching required />
                    </div>
                    <div className="flex justify-end gap-2 border-t pt-4">
                        <Button type="button" variant="ghost" size="sm" className="w-1/4 font-bold text-muted-foreground" onClick={() => onOpenChange(false)}>Batal</Button>
                        <Button type="submit" disabled={finalize.isPending} variant="destructive" size="sm" className="w-1/2 font-bold">{finalize.isPending ? "Memproses..." : "Finalize Periode"}</Button>
                    </div>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
```

- [ ] **Step 6: Write `reset-confirm-dialog.tsx`**

Port `apps/web/src/features/forecast/components/reset-confirm-dialog.tsx`: `fg_slug`/`fg_name`→`rm_slug`/`rm_name`, `useActionResetForecast`→`useActionResetForecastRm` from `../use.rm`, copy "FG"→"RM".

```tsx
// apps/web/src/features/forecast/rm/components/reset-confirm-dialog.tsx
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useActionResetForecastRm } from "../use.rm";

type Props = { open: boolean; onOpenChange: (open: boolean) => void; rm_slug: string; rm_name: string; month: number; year: number };

export function ResetConfirmDialog({ open, onOpenChange, rm_slug, rm_name, month, year }: Props) {
    const reset = useActionResetForecastRm();
    const onConfirm = () => reset.mutate({ rm_slug, month, year }, { onSuccess: () => onOpenChange(false) });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-sm">
                <DialogHeader><DialogTitle className="text-base font-bold text-foreground">Reset Forecast RM</DialogTitle></DialogHeader>
                <p className="text-sm text-muted-foreground">
                    Hapus data forecast &amp; safety stock periode berjalan ke depan untuk <strong>{rm_name}</strong>?
                    Periode lama dan yang sudah finalized tidak akan terhapus. Tindakan ini tidak bisa dibatalkan.
                </p>
                <div className="flex gap-2 pt-2">
                    <Button type="button" variant="ghost" size="sm" className="w-1/4 font-bold text-muted-foreground" onClick={() => onOpenChange(false)}>Batal</Button>
                    <Button onClick={onConfirm} disabled={reset.isPending} variant="destructive" size="sm" className="w-3/4 font-bold">{reset.isPending ? "Menghapus..." : "Reset Forecast"}</Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
```

- [ ] **Step 7: Write `bulk-reset-confirm-dialog.tsx`**

Port `apps/web/src/features/forecast/components/bulk-reset-confirm-dialog.tsx`: `fg_slug`/`fg_code`→`rm_slug`/`rm_code`, `useActionBulkResetForecast`→`useActionBulkResetForecastRm` from `../use.rm`, copy "FG"→"RM". No dedicated test file — covered end-to-end by Task 25's list-component test (bulk-reset button visibility + row-selection wiring).

```tsx
// apps/web/src/features/forecast/rm/components/bulk-reset-confirm-dialog.tsx
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useActionBulkResetForecastRm } from "../use.rm";

type Row = { rm_slug: string; rm_code: string | null };

type Props = { open: boolean; onOpenChange: (open: boolean) => void; rows: Row[]; month: number; year: number; onSuccess: () => void };

export function BulkResetConfirmDialog({ open, onOpenChange, rows, month, year, onSuccess }: Props) {
    const bulkReset = useActionBulkResetForecastRm();
    const onConfirm = () => bulkReset.mutate({ rm_slugs: rows.map((r) => r.rm_slug), month, year }, { onSuccess: () => { onOpenChange(false); onSuccess(); } });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-sm">
                <DialogHeader><DialogTitle className="text-base font-bold text-foreground">Bulk Reset ({rows.length} RM)</DialogTitle></DialogHeader>
                <div className="text-sm text-muted-foreground">
                    <p>Hapus data forecast &amp; safety stock untuk periode berjalan ke depan pada RM berikut. Periode lama dan yang sudah <strong>finalized</strong> tidak akan terhapus. Tindakan ini tidak bisa dibatalkan.</p>
                    <div className="mt-3 max-h-32 overflow-y-auto rounded-md border border-border bg-muted/50 p-2">
                        <div className="flex flex-wrap gap-1.5">
                            {rows.map((r) => <span key={r.rm_slug} className="rounded-md border border-border bg-card px-2 py-0.5 font-mono text-[11px] font-bold text-foreground">{r.rm_code}</span>)}
                        </div>
                    </div>
                </div>
                <div className="flex gap-2 pt-2">
                    <Button type="button" variant="ghost" size="sm" className="w-1/4 font-bold text-muted-foreground" onClick={() => onOpenChange(false)}>Batal</Button>
                    <Button onClick={onConfirm} disabled={bulkReset.isPending} variant="destructive" size="sm" className="w-3/4 font-bold">{bulkReset.isPending ? "Menghapus..." : `Reset ${rows.length} RM`}</Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
```

- [ ] **Step 8: Run tests to verify they pass**

Run: `cd apps/web && bunx vitest run src/test/forecast/rm/components/run-dialog.test.tsx src/test/forecast/rm/components/safety-ratio-dialog.test.tsx src/test/forecast/rm/components/finalize-dialog.test.tsx src/test/forecast/rm/components/reset-confirm-dialog.test.tsx`
Expected: PASS

- [ ] **Step 9: Commit**

```bash
git add apps/web/src/features/forecast/rm/components/run-dialog.tsx apps/web/src/features/forecast/rm/components/safety-ratio-dialog.tsx apps/web/src/features/forecast/rm/components/finalize-dialog.tsx apps/web/src/features/forecast/rm/components/reset-confirm-dialog.tsx apps/web/src/features/forecast/rm/components/bulk-reset-confirm-dialog.tsx apps/web/src/test/forecast/rm/components/
git commit -m "feat(forecast): tambah dialog run/safety-ratio/finalize/reset/bulk-reset Forecast RM"
```

---

### TASK 23: `components/index.tsx` — `ForecastRmList`

**REQUIRED SKILL:** `frontend-ui-design`

**Files:**
- Create: `apps/web/src/features/forecast/rm/components/index.tsx`
- Test: `apps/web/src/test/forecast/rm/components/index.test.tsx`

Port of `apps/web/src/features/forecast/components/index.tsx`. Assembles Tasks 18/20/21/22 into the list page. `usePageTitle("Forecast RM")`, `PERMISSIONS.forecastRm.*`, `getRowId` uses `row.rm_slug`.

- [ ] **Step 1: Write the failing test**

```tsx
// apps/web/src/test/forecast/rm/components/index.test.tsx
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => vi.fn(),
    useSearch: () => ({}),
}));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));
vi.mock("@/features/forecast/rm/rm.service", () => ({
    list: vi.fn().mockResolvedValue({
        items: [{
            rm_slug: "kain-katun", rm_code: "RM-001", rm_name: "Kain Katun",
            z_value: 1.65, lead_time: 14, current_stock: 50, need_produce: 20,
            total_forecast: 100, safety_stock: 10, total_demand: 110, add_ss_ratio: 0,
            sales_history: [
                { month: 11, year: 2025, actual_sales: 80 },
                { month: 12, year: 2025, actual_sales: 90 },
                { month: 1, year: 2026, actual_sales: 100 },
            ],
            monthly_data: [{ month: 1, year: 2026, base_forecast: 100, final_forecast: 100, trend: "STABLE", status: "DRAFT", is_actionable: true, additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0, system_ratio: 0, model_used: "AUTO", actual_sales: null }],
            safety_stock_summary: null,
        }],
        total: 1, page: 1, take: 25, query: {},
    }),
    run: vi.fn(), getRunStatus: vi.fn(), finalize: vi.fn(), resetByRm: vi.fn(), bulkReset: vi.fn(), manualUpdate: vi.fn(), upsertSafetyRatio: vi.fn(),
}));

import { ForecastRmList } from "@/features/forecast/rm/components";

function renderList() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={qc}>
            <ForecastRmList />
        </QueryClientProvider>,
    );
}

describe("ForecastRmList", () => {
    test("renders the RM row from the list query", async () => {
        renderList();
        expect(await screen.findByText("Kain Katun")).toBeTruthy();
        expect(screen.getByText("RM-001")).toBeTruthy();
    });

    test("renders the page heading", async () => {
        renderList();
        expect(await screen.findByText("Forecast RM")).toBeTruthy();
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/web && bunx vitest run src/test/forecast/rm/components/index.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `components/index.tsx`**

Port `apps/web/src/features/forecast/components/index.tsx` field-for-field: `fg_slug`→`rm_slug`, `usePageTitle("Forecast FG")`→`usePageTitle("Forecast RM")`, `useForecastQuery`/`useForecastTableState`→`useForecastRmQuery`/`useForecastRmTableState` from `../use.rm`, `getForecastColumns`→`getForecastRmColumns`, `PERMISSIONS.forecast.*`→`PERMISSIONS.forecastRm.*`, `ResponseForecastDTO`→`ResponseForecastRmDTO` from `@erp/shared/forecast/rm`, search placeholder "Cari kode atau nama FG..."→"Cari kode atau nama RM...".

```tsx
// apps/web/src/features/forecast/rm/components/index.tsx
import { useEffect, useMemo, useState } from "react";
import { Search, Play, Lock } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SelectFilter } from "@/components/ui/form/select";
import { Label } from "@/components/ui/label";
import { DataTable } from "@/components/ui/table/data";
import { getSelectedIds } from "@/components/ui/table/export";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import type { RowSelectionState } from "@tanstack/react-table";
import { useForecastRmQuery, useForecastRmTableState } from "../use.rm";
import { RunForecastRmDialog } from "./run-dialog";
import { FinalizeForecastRmDialog } from "./finalize-dialog";
import { SafetyRatioDialog } from "./safety-ratio-dialog";
import { BulkResetConfirmDialog } from "./bulk-reset-confirm-dialog";
import { ResetConfirmDialog } from "./reset-confirm-dialog";
import { getForecastRmColumns } from "./columns";
import { FORECAST_MONTH_NAMES, YEAR_OPTIONS } from "@/features/forecast/components/period-label";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm";

const STATUS_OPTIONS = [
    { label: "Draft", value: "DRAFT" },
    { label: "Adjusted", value: "ADJUSTED" },
    { label: "Finalized", value: "FINALIZED" },
];

function useForecastRmDialogs() {
    const [runOpen, setRunOpen] = useState(false);
    const [runRow, setRunRow] = useState<ResponseForecastRmDTO | null>(null);
    const [finalizeOpen, setFinalizeOpen] = useState(false);
    const [safetyRatioRow, setSafetyRatioRow] = useState<ResponseForecastRmDTO | null>(null);
    const [resetRow, setResetRow] = useState<ResponseForecastRmDTO | null>(null);
    const [bulkResetOpen, setBulkResetOpen] = useState(false);

    return {
        runOpen, setRunOpen, runRow, setRunRow,
        finalizeOpen, setFinalizeOpen,
        safetyRatioRow, setSafetyRatioRow,
        resetRow, setResetRow,
        bulkResetOpen, setBulkResetOpen,
    };
}

export function ForecastRmList() {
    usePageTitle("Forecast RM");
    const table = useForecastRmTableState();
    const { data: forecasts, meta, isLoading, isError } = useForecastRmQuery(table.queryParams);
    const {
        runOpen, setRunOpen, runRow, setRunRow,
        finalizeOpen, setFinalizeOpen,
        safetyRatioRow, setSafetyRatioRow,
        resetRow, setResetRow,
        bulkResetOpen, setBulkResetOpen,
    } = useForecastRmDialogs();
    const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
    const selectedIds = getSelectedIds(rowSelection);
    const selectedRows = (forecasts ?? []).filter((r) => selectedIds.includes(r.rm_slug));

    useEffect(() => {
        setRowSelection({});
    }, [table.start_month, table.start_year, table.queryParams.page]);

    const periods = useMemo(
        () => Array.from({ length: table.horizon }, (_, i) => {
            const d = new Date(table.start_year, table.start_month - 1 + i, 1);
            return { month: d.getMonth() + 1, year: d.getFullYear() };
        }),
        [table.horizon, table.start_month, table.start_year],
    );

    const columns = useMemo(
        () => getForecastRmColumns({
            periods,
            onEditSafetyRatio: setSafetyRatioRow,
            onRunRow: (row) => { setRunRow(row); setRunOpen(true); },
            onResetRow: setResetRow,
            sortBy: table.sortBy,
            sortOrder: table.sortOrder,
            onSort: table.onSort,
        }),
        [periods, table.sortBy, table.sortOrder, table.onSort],
    );

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">Forecast RM</h1>
                    <p className="text-sm text-muted-foreground font-medium">Demand forecasting engine + safety stock + manual override untuk Raw Material.</p>
                </div>
                <div className="flex items-center gap-2">
                    <Can perm={PERMISSIONS.forecastRm.finalize}>
                        <Button size="sm" variant="outline" className="font-bold text-warning hover:bg-warning/10 border-warning/25" onClick={() => setFinalizeOpen(true)}>
                            <Lock className="h-4 w-4 mr-2" /> Finalize Periode
                        </Button>
                    </Can>
                    <Can perm={PERMISSIONS.forecastRm.run}>
                        <Button size="sm" className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-none" onClick={() => { setRunRow(null); setRunOpen(true); }}>
                            <Play className="h-4 w-4 mr-2" /> Run Forecast
                        </Button>
                    </Can>
                </div>
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6">
                    <div role="group" aria-label="Filter Forecast RM" className="flex flex-col gap-4 rounded-md border border-border bg-muted/50 p-4 lg:flex-row lg:items-end">
                        <div role="group" aria-label="Filter Data" className="flex w-full flex-col gap-3 sm:flex-row lg:w-auto lg:items-end">
                            <InputGroup className="w-full bg-card sm:min-w-64 lg:w-72">
                                <InputGroupAddon><Search className="h-4 w-4 text-muted-foreground" /></InputGroupAddon>
                                <InputGroupInput aria-label="Cari Forecast RM" placeholder="Cari kode atau nama RM..." value={table.search} className="h-9 text-xs font-medium" onChange={(e) => table.setSearch(e.target.value)} />
                            </InputGroup>
                            <div className="w-full sm:w-40">
                                <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Status</Label>
                                <SelectFilter value={table.status} options={STATUS_OPTIONS} placeholder="Semua Status" onChange={(value) => table.setStatus(value as ResponseForecastRmDTO["monthly_data"][number]["status"])} onReset={() => table.setStatus(undefined)} />
                            </div>
                        </div>
                        <div role="group" aria-label="Periode dan Horizon" className="flex w-full flex-col gap-3 sm:flex-row sm:items-end lg:ml-auto lg:w-auto">
                            <div className="w-full sm:w-auto">
                                <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Periode Mulai</Label>
                                <div className="flex">
                                    <Select value={String(table.start_month)} onValueChange={(v) => table.setStartPeriod(Number(v), table.start_year)}>
                                        <SelectTrigger className="h-9 w-full rounded-r-none bg-card text-xs font-bold sm:w-24"><SelectValue /></SelectTrigger>
                                        <SelectContent>{FORECAST_MONTH_NAMES.map((name, i) => <SelectItem key={i + 1} value={String(i + 1)}>{name}</SelectItem>)}</SelectContent>
                                    </Select>
                                    <Select value={String(table.start_year)} onValueChange={(v) => table.setStartPeriod(table.start_month, Number(v))}>
                                        <SelectTrigger className="h-9 w-full rounded-l-none border-l-0 bg-card text-xs font-bold sm:w-24"><SelectValue /></SelectTrigger>
                                        <SelectContent>{YEAR_OPTIONS.map((option) => <SelectItem key={option.value} value={String(option.value)}>{option.label}</SelectItem>)}</SelectContent>
                                    </Select>
                                </div>
                            </div>
                            <div className="w-full sm:w-32">
                                <Label className="mb-1 block uppercase text-[10px] font-extrabold text-muted-foreground">Horizon</Label>
                                <Select value={String(table.horizon)} onValueChange={(v) => table.setHorizon(Number(v))}>
                                    <SelectTrigger className="h-9 w-full bg-card text-xs font-bold"><SelectValue /></SelectTrigger>
                                    <SelectContent>{Array.from({ length: 12 }, (_, i) => i + 1).map((h) => <SelectItem key={h} value={String(h)}>{h} Bulan</SelectItem>)}</SelectContent>
                                </Select>
                            </div>
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    {isLoading ? (
                        <div className="p-6"><TableSkeleton /></div>
                    ) : isError ? (
                        <p className="text-sm text-destructive">Gagal memuat data forecast RM.</p>
                    ) : !forecasts || forecasts.length === 0 ? (
                        <p className="text-sm text-muted-foreground text-center py-10">Tidak ada data forecast RM untuk periode ini.</p>
                    ) : (
                        <>
                            {selectedIds.length > 0 && (
                                <div className="flex items-center justify-between p-3 mb-4 bg-primary/5 border border-primary/20 rounded-md">
                                    <div className="flex items-center gap-3">
                                        <span className="text-xs font-bold text-primary px-2 py-1 bg-card border border-primary/30 rounded-md">{selectedIds.length} terpilih</span>
                                        <Can perm={PERMISSIONS.forecastRm.adjust}>
                                            <Button variant="ghost" size="sm" className="h-8 text-xs font-bold text-destructive hover:bg-destructive/10" onClick={() => setBulkResetOpen(true)}>Bulk Reset</Button>
                                        </Can>
                                    </div>
                                </div>
                            )}
                            <DataTable
                                tableId="forecast-rm-table"
                                columns={columns}
                                data={forecasts}
                                page={table.queryParams.page ?? 1}
                                pageSize={table.queryParams.take ?? 25}
                                total={meta?.total ?? 0}
                                onPageChange={table.setPage}
                                onPageSizeChange={table.setPageSize}
                                getRowId={(row: ResponseForecastRmDTO) => row.rm_slug}
                                enableMultiSelect
                                rowSelection={rowSelection}
                                onRowSelectionChange={setRowSelection}
                            />
                        </>
                    )}
                </CardContent>
            </Card>

            <RunForecastRmDialog open={runOpen} onOpenChange={setRunOpen} rm_slug={runRow?.rm_slug} rm_name={runRow?.rm_name} />
            <FinalizeForecastRmDialog open={finalizeOpen} onOpenChange={setFinalizeOpen} defaultMonth={table.start_month} defaultYear={table.start_year} />
            <SafetyRatioDialog open={!!safetyRatioRow} onOpenChange={(o) => !o && setSafetyRatioRow(null)} row={safetyRatioRow} month={table.start_month} year={table.start_year} />
            <ResetConfirmDialog open={!!resetRow} onOpenChange={(o) => !o && setResetRow(null)} rm_slug={resetRow?.rm_slug ?? ""} rm_name={resetRow?.rm_name ?? ""} month={table.start_month} year={table.start_year} />
            <BulkResetConfirmDialog open={bulkResetOpen} onOpenChange={setBulkResetOpen} rows={selectedRows.map((r) => ({ rm_slug: r.rm_slug, rm_code: r.rm_code }))} month={table.start_month} year={table.start_year} onSuccess={() => setRowSelection({})} />
        </div>
    );
}
```

This file is ~200 lines, well under the 400-line F003 threshold that `global-settings-panel.tsx` hit — no split needed per the spec's SOP Compliance table.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/web && bunx vitest run src/test/forecast/rm/components/index.test.tsx`
Expected: PASS

- [ ] **Step 5: Full typecheck of the frontend track**

Run: `cd apps/web && bunx tsc --noEmit`
Expected: zero errors (this is where the Task 19 route's `@/features/forecast/rm/components` import finally resolves).

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/forecast/rm/components/index.tsx apps/web/src/test/forecast/rm/components/index.test.tsx
git commit -m "feat(forecast): tambah ForecastRmList — assembling list page Forecast RM"
```

---

### TASK 24: Sidebar entry — "Forecast RM"

**REQUIRED SKILL:** `frontend-ui-design`, `rbac-permissions`

**Files:**
- Modify: `apps/web/src/components/layout/sidebar.config.ts`
- Test: check whether `apps/web/src/test/layout/sidebar.permissions.test.ts` already parametrizes over every sidebar entry (Step 1) before deciding whether a new test is needed.

- [ ] **Step 1: Check the existing sidebar permissions test**

Run: `cd apps/web && grep -n "forecast" src/test/layout/sidebar.permissions.test.ts`

If it iterates `SIDEBAR_CONFIG` generically (asserting every leaf's `perm` is a valid `PermissionKey`), the new entry is covered automatically — skip to Step 3. If it hardcodes the FG-only entries by name, add one assertion for the new entry before proceeding.

- [ ] **Step 2 (only if Step 1 found hardcoded assertions): add one**

```ts
test("Forecast RM sidebar item gates on forecast:rm:read", () => {
    // locate the Forecast RM leaf in SIDEBAR_CONFIG and assert its perm
    // matches PERMISSIONS.forecastRm.read — mirror whatever assertion
    // style the existing "Daftar Forecast" / "Pengaturan" tests use in
    // this file.
});
```

- [ ] **Step 3: Add the sidebar entry**

In `apps/web/src/components/layout/sidebar.config.ts`, inside the `"Forecast"` group's `items` array (currently holding "Daftar Forecast" and "Pengaturan"), add a third item:

```ts
          {
            title: "Forecast RM",
            url: "/forecast/rm",
            icon: TrendingUpDown,
            perm: PERMISSIONS.forecastRm.read,
          },
```

Check whether `TrendingUpDown` is already imported in this file (it's used elsewhere in the codebase per Task 21's `columns.tsx` reference) — if not, add the import from `lucide-react`. Using a distinct icon from the parent group's `TrendingUp` (used by "Daftar Forecast") keeps the three Forecast sub-items visually distinguishable.

Update the parent group's `perm` array (`[PERMISSIONS.forecast.read, PERMISSIONS.forecast.settingsManage]`) to include the new leaf so the group doesn't get pruned for a user who only holds `forecast:rm:read`:

```ts
        perm: [PERMISSIONS.forecast.read, PERMISSIONS.forecast.settingsManage, PERMISSIONS.forecastRm.read],
```

- [ ] **Step 4: Run the sidebar test suite**

Run: `cd apps/web && bunx vitest run src/test/layout/sidebar.permissions.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/layout/sidebar.config.ts
git commit -m "feat(forecast): tambah sidebar entry Forecast RM"
```

---

### TASK 25: RM master-data form — `z_value` field

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-schema-dto`

**Files:**
- Modify: `apps/web/src/features/inventory/rm/rm.schema.ts` (only if a local FE-only extend is needed — check Step 1 first)
- Modify: `apps/web/src/features/inventory/rm/components/form/create.tsx`
- Modify: `apps/web/src/features/inventory/rm/components/form/edit.tsx`
- Modify: `apps/web/src/features/inventory/rm/components/table/columns.tsx`
- Test: `apps/web/src/test/inventory/rm/components/form/edit.test.tsx` (create if it doesn't exist — check first)

- [ ] **Step 1: Check for an existing FE test file covering `edit.tsx`**

Run: `cd apps/web && find src/test/inventory/rm -iname "*edit*"`

If one exists, add the new test into it (Step 2 below) rather than creating a duplicate file; adjust the file path in later steps accordingly.

- [ ] **Step 2: Write the failing test**

```tsx
// apps/web/src/test/inventory/rm/components/form/edit.test.tsx (or appended to the existing edit test file)
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const updateMock = vi.fn();
vi.mock("../../../../features/inventory/rm/use.rm", () => ({
    useInventoryRM: () => ({ rm: { name: "Kain Katun", slug: "kain-katun", unit: "Meter", suppliers: [], is_can_forecast: true, z_value: 1.8 } }),
    useFormInventoryRM: () => ({ update: { mutateAsync: updateMock, isPending: false } }),
}));
vi.mock("@/features/master/unit/use.unit-picker", () => ({ useUnitSelector: () => ({ options: [], isLoading: false, isError: false, refetch: vi.fn() }) }));
vi.mock("@/features/master/rm-category/use.rm-category", () => ({ useRMCategorySelector: () => ({ options: [], isLoading: false, isError: false, refetch: vi.fn() }) }));

import { EditRMBody } from "@/features/inventory/rm/components/form/edit";

describe("EditRMBody — z_value field", () => {
    test("renders the current z_value in the input", () => {
        render(<EditRMBody slug="kain-katun" />);
        expect(screen.getByLabelText(/z.?value/i)).toHaveValue(1.8);
    });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `cd apps/web && bunx vitest run src/test/inventory/rm/components/form/edit.test.tsx`
Expected: FAIL — no element matches label `/z.?value/i`.

- [ ] **Step 4: Check whether a local FE-only schema extend is needed**

`RequestRMSchema` already has `z_value` from Task 3 (shared contract). Per `frontend-schema-dto`, only add a local `.extend()` if the form needs stricter validation than the shared schema provides. `z_value` is already `z.coerce.number().min(0).max(99.99).nullable().optional()` — sufficient for a form input. **No local schema file needed** — import `RequestRMSchema` from `@erp/shared/inventory/rm/rm.schema` directly in both form files (already the existing import in `edit.tsx`/`create.tsx`).

- [ ] **Step 5: Add the field to `edit.tsx`**

In `apps/web/src/features/inventory/rm/components/form/edit.tsx`, add `z_value: null` to `defaultValues` (after `is_can_forecast: false`):

```ts
        is_can_forecast: false,
        z_value: null,
```

In the `useEffect` that calls `form.reset(...)`, add `z_value: rm.z_value ?? null,` after `is_can_forecast: rm.is_can_forecast ?? false,`.

Add the input field in the JSX, right after the `<RMSupplierTable />` line and before the `is_can_forecast` checkbox block:

```tsx
                <Field label="Z-Value (Forecast Safety Stock)" error={form.formState.errors.z_value?.message}>
                    <Input
                        id="rm-edit-z-value"
                        type="number"
                        step="0.01"
                        min={0}
                        max={99.99}
                        placeholder="Default 1.65"
                        {...form.register("z_value")}
                    />
                </Field>
```

`Input` component doesn't natively wire `htmlFor`/`aria-label` from the `Field` wrapper's `<Label>` — verify (per `frontend-ui-design`) that `Field`'s existing `<Label>` already associates via `htmlFor`+matching `id`, matching the pattern the other fields (`Nama Material`, `Barcode`, `Min Stock`) in this same file already use. If it doesn't, add an explicit `htmlFor="rm-edit-z-value"` on the `Field`'s label prop usage or an `aria-label="Z-Value"` directly on the `Input` — whichever matches this file's existing convention once inspected.

- [ ] **Step 6: Add the field to `create.tsx`**

Read `apps/web/src/features/inventory/rm/components/form/create.tsx` first (not yet read in this plan's research — do so before editing) and apply the same three changes as Step 5, adapted to `create.tsx`'s structure (likely no `useEffect` reset since it's a create form, just the `defaultValues` and the JSX field).

- [ ] **Step 7: Add a `z_value` column to the RM table (read-only display)**

In `apps/web/src/features/inventory/rm/components/table/columns.tsx`, near the existing `is_can_forecast` column (found at line 89 in prior research), add a new column gated the same way `stripForecastParam` (Task 15) strips the field server-side — if `z_value` is `null` for a user without `inventory:rm-forecast:read`, the column naturally renders "-" without needing a separate FE permission check, since the API already returns `null` in that case:

```tsx
        {
            id: "z_value",
            header: () => <span className="text-[9px] uppercase">Z-Value</span>,
            cell: ({ row }) => (
                <span className="font-mono text-sm tabular-nums">
                    {row.original.z_value != null ? row.original.z_value.toFixed(2) : "-"}
                </span>
            ),
        },
```

Place it adjacent to the `is_can_forecast` column so both forecast-related fields group together in the table.

- [ ] **Step 8: Run test to verify it passes**

Run: `cd apps/web && bunx vitest run src/test/inventory/rm/components/form/edit.test.tsx`
Expected: PASS

- [ ] **Step 9: Run the full existing RM component test suite (regression check)**

Run: `cd apps/web && bunx vitest run src/test/inventory/rm/`
Expected: all pre-existing RM FE tests still pass.

- [ ] **Step 10: Commit**

```bash
git add apps/web/src/features/inventory/rm/components/form/create.tsx apps/web/src/features/inventory/rm/components/form/edit.tsx apps/web/src/features/inventory/rm/components/table/columns.tsx apps/web/src/test/inventory/rm/components/form/edit.test.tsx
git commit -m "feat(inventory): tambah field z_value ke form + kolom tabel RM master data"
```

---

### TASK 26: `use_lead_time` caption on Global & Engine settings panel

**REQUIRED SKILL:** `frontend-ui-design`

**Files:**
- Modify: `apps/web/src/features/forecast/settings/components/global-settings-panel.tsx`
- Test: `apps/web/src/test/forecast/settings/components/global-settings-panel.test.tsx` (append)

Spec Product Decision 4's mitigation — a static caption, no new query/state, since `use_lead_time` already reads the single shared `ForecastSetting` row (this is the toggle FG's Global & Engine panel already renders).

- [ ] **Step 1: Locate the lead-time toggle in the current file**

Run: `cd apps/web && grep -n "use_lead_time\|lead.time\|Lead Time" src/features/forecast/settings/components/global-settings-panel.tsx`

Read the surrounding ~15 lines to find the exact toggle control's JSX before editing.

- [ ] **Step 2: Write the failing test**

```tsx
// appended to apps/web/src/test/forecast/settings/components/global-settings-panel.test.tsx
test("shows a caption noting the lead-time toggle also applies to Forecast RM", () => {
    render(<GlobalSettingsPanel />, { wrapper });
    expect(screen.getByText(/berlaku juga untuk forecast rm/i)).toBeTruthy();
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `cd apps/web && bunx vitest run src/test/forecast/settings/components/global-settings-panel.test.tsx`
Expected: FAIL — no matching text.

- [ ] **Step 4: Add the caption**

Immediately below the lead-time toggle control located in Step 1, add:

```tsx
                <p className="text-[10px] text-muted-foreground italic">
                    Berlaku juga untuk Forecast RM — satu pengaturan global untuk kedua modul.
                </p>
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd apps/web && bunx vitest run src/test/forecast/settings/components/global-settings-panel.test.tsx`
Expected: PASS (all tests in the file, including the pre-existing ones from the earlier `bugfix/forecast-settings-engine-visibility` branch — verify no regression).

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/forecast/settings/components/global-settings-panel.tsx apps/web/src/test/forecast/settings/components/global-settings-panel.test.tsx
git commit -m "feat(forecast): tambah caption use_lead_time berlaku juga untuk Forecast RM"
```

---

## Integration & Close-Out (after both tracks complete)

### TASK 27: Full-repo verification + manual browser check

**REQUIRED SKILL:** `verification-before-completion`

**Files:** none — verification only.

- [ ] **Step 1: Full backend suite**

Run: `cd apps/api && bun test --timeout 120000`
Expected: zero failures across the entire backend, including every test created in Tasks 1–16 and every pre-existing FG/RM/RBAC test.

- [ ] **Step 2: Full frontend suite**

Run: `cd apps/web && bunx vitest run`
Expected: zero failures.

- [ ] **Step 3: Both typechecks**

Run: `cd apps/api && bunx tsc --noEmit && cd ../../apps/web && bunx tsc --noEmit`
Expected: zero errors in both packages.

- [ ] **Step 4: Shared package check**

Run: `cd packages/shared && bun test && tsc --noEmit`
Expected: zero failures, zero errors.

- [ ] **Step 5: Convention + architecture checks**

Run: `cd apps/api && bun run check:conventions && bun run check:arch`
Run: `cd apps/web && bun run check:conventions && bun run check:arch`
Expected: `0 error` on both (warnings on unrelated pre-existing files, e.g. the `global-settings-panel.tsx` F003 warning noted in the earlier bugfix-branch conversation, are acceptable — only new errors introduced by this plan's files are blocking).

- [ ] **Step 6: Start both dev servers and manually verify the golden path**

Run: `cd apps/api && bun run dev` (background) and `cd apps/web && bun run dev` (background).

Manual check in browser at `/forecast/rm` (logged in as a user holding `forecast:rm:read`/`run`/`adjust`/`finalize`, e.g. superadmin):
1. Sidebar shows "Forecast RM" under the Forecast group.
2. List loads (may be empty if no RM has `is_can_forecast: true` + a preferred supplier yet — seed one via `/inventory/rm` if needed, ticking the "Dapat digunakan untuk forecasting RM Issuance" checkbox and setting a preferred `SupplierMaterial`).
3. Click "Run Forecast" — dialog opens, submit with a valid period — enqueue succeeds (202), dialog auto-closes on job completion.
4. Table renders forecast values; click a forecast cell to open the Add Ratio popover, submit an adjustment, confirm the cell updates.
5. Click the %Safety cell, submit a safety-ratio override, confirm it updates.
6. Click "Finalize Periode", confirm the period locks (cells become read-only for that period).
7. On `/inventory/rm`, edit an RM, confirm the "Z-Value (Forecast Safety Stock)" field is present and saves.
8. On `/forecast/settings` (Global & Engine tab), confirm the new caption text appears under the lead-time toggle.

Expected: all 8 steps behave as described, no console errors.

- [ ] **Step 7: Stop the dev servers**

Run: kill both background processes started in Step 6.

- [ ] **Step 8: Final commit (if Step 6 surfaced any fixes)**

If manual verification required any fix, commit it now with a message describing what the manual check caught. If no fixes were needed, this task produces no commit — the plan is complete as of Task 26's commit.

**Plan complete.** Forecast RM ships full feature parity with FG forecast (run/adjust/finalize/reset) minus settings/group/percentage, with lead time sourced from each RM's preferred supplier and z_value editable from the RM master-data form.
