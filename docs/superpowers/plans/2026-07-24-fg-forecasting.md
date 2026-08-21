# FG Forecasting Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the FG demand-forecasting engine with seven-model statistical engine + AUTO dispatcher, safety stock, manual override, and period lock as a new root-level module, per `docs/superpowers/specs/2026-07-24-fg-forecasting-design.md`.

**Architecture:** New `apps/api/src/modules/application/forecast/` (sibling to `inventory`), new `apps/web/src/features/forecast/` + root-level route/sidebar entry. Shared Zod contract in `packages/shared/src/forecast/forecast.schema.ts`. Reads existing `FGIssuance`, `FGStock`, `FinishGoodForecastParam` (all already shipped); writes new `Forecast`, `FGSafetyStock`, `ForecastSetting` tables.

**Tech Stack:** Hono + Prisma 7 (`@prisma/adapter-pg`) + Bun on the backend; Vite + TanStack Start/Query/Router + React 19 on the frontend; `bun test` everywhere.

> **Historical plan notice (reconciled 2026-07-30):** This file preserves the
> implementation sequence and old copy-ready snippets. The Current
> Implementation Reconciliation addendum at the end is authoritative. In
> particular, old references to `engine.ts`, public `fg_id`, horizon `12`,
> synchronous run results, ten endpoints, one whole-run transaction, or
> whole-run rollback must not be implemented.

---

## Global Constraints

1. **Contract-First Fork Point.** Tasks 1, 2, and 2b are historical incremental base steps. **Task 2c defines the final DB and manual-ratio contract and must complete before Task 5** (service work depends on it). Because Task 2c changes `@erp/shared`, commit Task 2c before continuing either an unstarted BE or FE track; a track already in progress must sync that shared contract before continuing. After that gate, the **BE track (Tasks 3–13b)** and **FE track (Tasks 14–23)** may proceed in parallel. Existing addendum numbering stays intact. **Task 2c should also complete before FE parallel work if FE relies on ratio bounds.**
2. **Deliberate hardening vs. the reference implementation.** The reference codebase this was ported from (`/Users/mandalika/Documents/PERFORMENCE/api/.../forecast`) had two real gaps, fixed here on purpose — call these out in code review, don't "fix" them back to match the reference:
   - Reference's bulk upsert used `$executeRawUnsafe` with hand-built string interpolation. This plan uses parameterized `Prisma.sql` + `Prisma.join` + `$executeRaw`, matching `apps/api/src/modules/application/inventory/fg/import/bulk/bulk.upsert.ts`.
   - State-dependent mutations use interactive transactions and typed,
     parameterized `SELECT ... FROM forecasts ... FOR UPDATE`. `run` and
     `finalize` lock stable key order; manual/safety lock the exact row. After
     locking, `run` re-reads both independently-owned ratios through `tx` and
     recomputes final values before its guarded upsert. The guarded unique-key
     upsert prevents overwrite of existing finalized rows and serializes
     concurrent creators; finalize-on-empty is still a no-op, not a durable
     period lock.
3. **SOP gates carried from the spec** (full detail in the spec's two SOP Compliance tables): functional service exports only (no static class), only `forecast.service.ts` imports Prisma (D1), every mutation handler passes `actorEmail` as the final service argument and calls `logActivity` after service success (R002), parameterized raw SQL only (never `$executeRawUnsafe`), `sendSuccess` from `lib/api.response.ts` rather than raw `c.json` (R004), RBAC test fixtures use `is_system: false` (per `rbac-permissions` — `is_system: true` bypasses all permission checks, so a 403 fixture using it would silently pass for the wrong reason), no explicit `any`/`Record<string, any>` anywhere (R001/F001), `useMutation` hooks named `useForm*`/`useAction*` with explicit `<ResponseDTO, ApiClientError, RequestDTO>` generics (F002/F004), no local Zod mirrors on the FE — import from `@erp/shared` (F005, BLOCKING), and the FE manual-update service/hook signatures use an inline exactly-one union for `final_forecast` versus `additional_ratio`.
4. **lead_time unit = days, default 30** (confirmed with user; the pre-existing `FinishGoodForecastParam.lead_time` column default of `14` is corrected to `30` in Task 1).
5. **FE Reference-Alignment Addendum (2026-07-27, Tasks 7c/13/14b/17b/17c/18c/18d/19c/22b).** Keep all seven-model and FE synchronization work intact. Task 17c is the final Query Hooks contract and supersedes conflicting snippets in Tasks 16/17/17b. Task 18c needs Task 13's `add_ss_ratio`/`sales_history` response fields. Tasks 18c, 18d, and 19c remain one atomic FE batch. This correction is docs-only and does not use an external bug catalog.
6. **Final persistence and ratio contract.** `Forecast` is one mutable row per `(fg_id, month, year)` with no revision history. `Forecast.additional_ratio` is the monthly manual forecast ratio; `FGSafetyStock.additional_ratio` is independent `add_ss_ratio`; `FGSafetyStock.safety_stock_ratio` is system-owned. **Amended (reference-alignment, safety terms M1-only):** calculated final is `is_actionable ? base × (1 + (safety_stock_ratio + add_ss_ratio + Forecast.additional_ratio)/100) : base × (1 + Forecast.additional_ratio/100)` — the safety terms enter the formula only for the actionable (M1) row, in `run`, `updateManual`, and `upsertSafetyRatio` alike; see Task 5 (`lockedBatch`, line ~1719) and Task 7d (`calculatedFinal`, line ~2876) for the implemented gate and the correction note explaining why the earlier ungated version was wrong. `need_produce` on both `Forecast` and `FGSafetyStock` is computed once from this same gated final and reused (never recomputed independently from a narrower ratio subset) — see the spec's "Need produce" section. Direct `final_forecast` is stored exactly and preserves base/ratios. `system_ratio` is descriptive percentage points, computed as `((forecast - lastActual) / lastActual) * 100`, and never enters the formula.
7. **Test infrastructure.** Forecast service/routes use preload-managed real PostgreSQL and Redis, never `mock.module` Prisma/Redis. `DATABASE_URL` fails fast; `ARCH_ONLY=1` is structural only. Fixtures use unique service/route prefixes, FK-order cleanup, and deterministic `ForecastSetting(id=1)` restoration in `beforeEach` and `afterEach`.
8. **Compilation batches.** Tasks 6+13 are one atomic read-response batch. Tasks 7+7c+7d are one atomic service-hardening batch before controller work. Tasks 18c+18d+19c are one atomic FE batch. Intermediate snippets inside a batch are not commit/type-check boundaries; compile and commit only at the stated batch close.
9. **RBAC rollout and token propagation.** `packages/shared/src/rbac/permissions.ts` is the only permission registry. Do not grant forecast permissions implicitly to the existing non-system `staff` position; administrators assign the required subset through `PUT /rbac/positions/:id/permissions`. System positions continue to rely on the authoritative `is_system` bypass (seeded `ALL_PERM_KEYS` is only belt-and-braces). Position permission changes take effect after token refresh or login because permissions are embedded in PASETO claims; real-time propagation/revocation is out of scope.
10. **Final FE contract gate.** Task 17c is the only active query/hook contract for Tasks 18 onward. Tasks 18, 18b, 19, 19b, 20, and 21 below contain historical scaffolding where marked; do not execute their superseded snippets independently. The executable FE sequence is Task 18c + 18d + 19c, followed by the final UI/security/testing consistency gates.

---

## SOP Compliance — Frontend (`docs/conventions/frontend-sop-design-rules.md`)

| Rule (ID)                                                                       | Applies? | Plan enforcement                                                                                                                                  |
| ------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Type safety — no `any`, `as any`, `Record<string, any>`, bare `Function` (F001) | yes      | Tasks 14–23 use shared DTOs and typed Router/Query APIs; final gate runs FE conventions and TypeScript.                                           |
| Return type `unknown` — use specific DTO (F006)                                 | yes      | Task 15 gives every exported service function an explicit shared DTO return type.                                                                 |
| Mutation-hook naming (F002)                                                     | yes      | Task 17 uses only `useFormForecast*` and `useAction*Forecast` mutation names.                                                                     |
| Component ≤400 lines (F003, advisory)                                           | advisory | Tasks 18c/18d split columns, month cell, ratio popover, and dialogs into focused files.                                                           |
| `useMutation` explicit generic (F004)                                           | yes      | Task 17 supplies `<ResponseDTO, ApiClientError, Variables>` for every mutation.                                                                   |
| No schema mirror — import from `@erp/shared` (F005, BLOCKING)                   | yes      | Task 14b deletes the re-export-only FE schema and updates every consumer to direct shared imports.                                                |
| No cross-feature `.service.ts` import (FS1)                                     | yes      | Forecast service is self-contained; query hooks import only `forecast.service.ts`.                                                                |
| Layer direction (FL1-FL3)                                                       | yes      | Task order and imports remain service → queries → hooks → components; route consumes queries/components only.                                     |
| Leaf-prefix naming (FN1)                                                        | yes      | Flat root feature uses `forecast.service.ts`, `forecast.queries.ts`, and `use.forecast.ts` without repeated ancestor prefixes.                    |
| Query factory/cache identity (`frontend-query-hooks`)                           | yes      | Task 17c makes `forecastQueries` the sole key/function owner and normalizes route search before both loader and hook consume it.                  |
| Hook split and URL table state (`frontend-query-hooks`)                         | yes      | Task 17c implements READ/WRITE/ACTION/TableState/Query-wrapper, `skipToken`, complete URL controls, mount-safe debounce, and prefix invalidation. |
| Frontend tests (`frontend-testing`)                                             | yes      | Tasks 15, 17c, 22, and 22b cover service, query factories/hooks, and user-visible component behavior with Vitest + RTL.                           |

---

## File Structure

**Backend (new):**

- `apps/api/prisma/schema.prisma` — modify: add `Forecast`, `FGSafetyStock`, `ForecastSetting` models + 3 enums; change `FinishGoodForecastParam.lead_time` default. **Task 2c: remove version/is_latest, widen Decimal(7,2), add CHECK constraints, restore finish_goods_name_trgm.**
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

- `packages/shared/src/forecast/forecast.schema.ts` — **Task 2c: add ratio bounds.**
- `packages/shared/src/forecast/forecast.schema.test.ts` — **Task 2c: ratio bound tests.**
- `packages/shared/src/rbac/permissions.ts` — modify: add `forecast` group.

**Frontend (new):**

- `apps/web/src/features/forecast/forecast.service.ts`
- `apps/web/src/features/forecast/forecast.queries.ts`
- `apps/web/src/features/forecast/use.forecast.ts`
- `apps/web/src/test/forecast/forecast.queries.test.ts`
- `apps/web/src/test/forecast/use.forecast.test.tsx`
- `apps/web/src/features/forecast/components/index.tsx` (list page shell — toolbar + table, no columns)
- `apps/web/src/features/forecast/components/columns.tsx` (period-grid `ColumnDef[]` factory — Task 18c)
- `apps/web/src/features/forecast/components/forecast-month-cell.tsx` (Task 18c)
- `apps/web/src/features/forecast/components/add-ratio-popover.tsx` (Task 18c)
- `apps/web/src/features/forecast/components/safety-ratio-dialog.tsx` (Task 18d)
- `apps/web/src/features/forecast/components/reset-confirm-dialog.tsx` (Task 18d)
- `apps/web/src/features/forecast/components/run-dialog.tsx`
- `apps/web/src/features/forecast/components/finalize-dialog.tsx`
- `apps/web/src/features/forecast/components/settings-page.tsx`
- `apps/web/src/app/(application)/forecast/index.tsx`
- `apps/web/src/app/(application)/forecast/settings.tsx`
- `apps/web/src/components/layout/sidebar.config.ts` — modify: add root-level "Forecast" item.
- `apps/web/src/test/forecast/components/forecast-list.test.tsx`

**Removed (addendum, Task 14b):** `apps/web/src/features/forecast/forecast.schema.ts` (local
re-export-only file, forbidden by `frontend-sop-design-rules.md`) and
`apps/web/src/features/forecast/components/manual-override-cell.tsx` (superseded by
`columns.tsx` + `forecast-month-cell.tsx` + `add-ratio-popover.tsx`, Task 18c).

---

# BE Track

### Task 1: Database — Prisma models + lead_time default fix

**REQUIRED SKILL:** `backend-database`

**Historical base step:** This records the initial migration state and is
superseded by Task 2c for the final schema. If its migration is committed or
applied, do not edit or regenerate it. Task 2c creates the additive correction.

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

> **NOTE:** The model block above is an intermediate step that preserves `version`/`is_latest` for the first migration. Task 2c removes both in an additive migration. The final database contract is defined in the spec and enforced by Task 2c.

Also add the two reverse relations to `model FinishGood` (find it around line 220, add next to the existing `forecast_param` line):

```prisma
  forecasts     Forecast[]
  fg_safety_stocks FGSafetyStock[]
```

- [ ] **Step 2: Generate + run the migration with create-only safety**

Before applying: run `bunx prisma migrate dev --create-only --name add_forecast_module`, review the generated SQL for any DROP TABLE/DROP INDEX/DROP COLUMN unrelated to forecast (the existing 20260724102552 migration accidentally dropped `finish_goods_name_trgm` — that will be restored in Task 2c, do not block here). Only after SQL review, run `bunx prisma migrate dev` to apply.

If this migration already exists or has been applied, skip creation and never
edit its SQL. Continue with Task 2c.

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

### Task 2: Shared Contract — base Zod schemas + RBAC keys (FORK POINT)

**REQUIRED SKILL:** `backend-schema-dto`, `rbac-permissions`

**Files:**

- Create: `packages/shared/src/forecast/forecast.schema.ts`
- Modify: `packages/shared/src/enums.ts`
- Modify: `packages/shared/src/rbac/permissions.ts`
- Modify: `packages/shared/src/rbac/permissions.test.ts`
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
  "SIMPLE_MOVING_AVERAGE",
  "WEIGHTED_MOVING_AVERAGE",
  "EXPONENTIAL_SMOOTHING",
  "HOLT_WINTERS",
  "LINEAR_REGRESSION",
  "AUTO",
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

- [ ] **Step 1: Write failing schema tests for the base contract**

Tests import only `RequestForecastSchema`, `QueryForecastSchema`,
`ParamForecastSchema`, `ResponseForecastSchema`, the settings base pairs, and
the four mutation/action response schemas. Assert request/query/param schemas
accept their base fields, reject invalid bounds, and do not materialize
`horizon`, `model_used`, or list defaults when omitted. Defaults belong to the
route derivative or service so unrelated `.pick()` consumers cannot receive
fields they did not request.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd packages/shared && bun test src/forecast/forecast.schema.test.ts`
Expected: FAIL — `Cannot find module './forecast.schema'`

- [ ] **Step 3: Write the canonical base-only schema file**

Use the complete canonical snippet in the design spec's **Shared Contracts**
section verbatim. Required exports are:

```ts
RequestForecastSchema / RequestForecastDTO;
QueryForecastSchema / QueryForecastDTO;
ParamForecastSchema / ParamForecastDTO;
ResponseForecastSchema / ResponseForecastDTO;
RequestForecastSettingSchema / RequestForecastSettingDTO;
ResponseForecastSettingSchema / ResponseForecastSettingDTO;
ResponseForecastRunSchema / ResponseForecastRunDTO;
ResponseForecastMutationSchema / ResponseForecastMutationDTO;
ResponseForecastCountSchema / ResponseForecastCountDTO;
ResponseForecastResetSchema / ResponseForecastResetDTO;
```

Import canonical `ForecastModelEnumSchema`, `ForecastStatusEnumSchema`, and
`ForecastTrendEnumSchema` from `../enums.js`. Keep monthly-data,
safety-summary, and sales-history schemas as non-exported `const`s. Never add
shared `.partial/.pick/.omit/.merge/.extend` calls or exported endpoint aliases.
`sales_history` is `.length(3)` and `monthly_data.model_used` is
`ForecastModelEnumSchema.nullable()`.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd packages/shared && bun test src/forecast/forecast.schema.test.ts`
Expected: PASS. R005 also confirms every exported `XSchema` has `XDTO`.

- [ ] **Step 4b: Cover route derivatives and response contracts**

Add tests for a local manual derivative built exactly as the route builds it:
valid `final_forecast` only, valid `additional_ratio` only, empty payload
rejected, and both fields rejected. Cover inclusive `-100`/`999.99` bounds and
outside-bound rejection for both ratio fields. Response tests must prove:

- `sales_history` accepts exactly three oldest-first entries and rejects length
  two or four;
- `monthly_data.model_used` accepts canonical values (including AUTO at the
  validation layer) and rejects an invalid model;
- `ResponseForecastMutationSchema`, `ResponseForecastCountSchema`, and
  `ResponseForecastResetSchema` validate their exact fields;
- `ResponseForecastRunSchema` requires `message`, `processed_fg_count`,
  `processed_record_count`, `skipped_fg_count`, and string-array `skipped_fgs`;
- an export-pair audit finds a matching `XDTO` for every exported `XSchema`.

- [ ] **Step 5: Write failing registry tests for all forecast permission leaves**

Add explicit assertions to `packages/shared/src/rbac/permissions.test.ts`. Do not
rely only on generic catalog flattening tests or route tokens: `encryptAccess()`
does not validate arbitrary permission strings against the registry.

```ts
test("PERMISSIONS exposes every forecast permission leaf", () => {
  expect(PERMISSIONS.forecast.read).toBe("forecast:read");
  expect(PERMISSIONS.forecast.run).toBe("forecast:run");
  expect(PERMISSIONS.forecast.adjust).toBe("forecast:adjust");
  expect(PERMISSIONS.forecast.finalize).toBe("forecast:finalize");
  expect(PERMISSIONS.forecast.settingsManage).toBe("forecast:settings");
});

test("forecast permission keys are registered", () => {
  for (const key of [
    "forecast:read",
    "forecast:run",
    "forecast:adjust",
    "forecast:finalize",
    "forecast:settings",
  ]) {
    expect(isValidPermissionKey(key)).toBe(true);
  }
});
```

- [ ] **Step 6: Run registry tests to verify they fail**

Run: `cd packages/shared && bun test src/rbac/permissions.test.ts`
Expected: FAIL because `PERMISSIONS.forecast` and its five keys do not exist yet.

- [ ] **Step 7: Add the `forecast` RBAC group**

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

- [ ] **Step 8: Run RBAC tests after adding the catalog group**

Run: `cd packages/shared && bun test src/rbac`
Expected: PASS. The five explicit forecast assertions pass and existing registry
tests show no duplicate or invalid keys.

- [ ] **Step 9: Record non-system assignment policy**

Do not modify the seeded `staff` position. Forecast access for non-system roles
is assigned explicitly through `PUT /rbac/positions/:id/permissions`; after an
assignment change, refresh the access token or log in again. The seed continues
to derive system enumeration from `ALL_PERM_KEYS`, but runtime access for system
positions is guaranteed by `is_system: true`, not by that enumeration.

- [ ] **Step 10: Commit**

```bash
git add packages/shared/src/forecast packages/shared/src/rbac/permissions.ts packages/shared/src/rbac/permissions.test.ts
git commit -m "feat(forecast): add shared Zod contract + forecast RBAC group

Fork point — BE and FE tracks proceed independently from here."
```

---

### Task 2b: Shared Contract — extend FORECAST_MODEL enum (ETS + THETA)

**REQUIRED SKILL:** `backend-schema-dto`

**Historical incremental step:** This extends the base enum. Its migration is
immutable once committed/applied. Task 2c supplies the final database and ratio
contract without editing this migration.

**Context:** Adds two new forecasting models — `ETS` (parameter-optimized
Holt-Winters/Holt-linear: state-space smoothing with grid-searched
α/β/γ instead of the fixed 0.2/0.1/0.1 `HOLT_WINTERS` uses) and `THETA`
(classical Theta(0,2) method: average of a linear-trend extrapolation and
an SES-smoothed decomposition line) — both still univariate (`number[]`
history in, `number[]` forecast out). This does **not** add promo/harga/
hari-libur exogenous regressors — that needs a separate, larger change
(history shape `number[]` → `{qty, promo, harga, is_libur}[]` across schema,
`Forecast` model, and every engine function); tracked as a follow-up, not
part of this task.

**Files:**

- Modify: `packages/shared/src/enums.ts`
- Modify: `packages/shared/src/forecast/forecast.schema.test.ts`
- Modify: `apps/api/prisma/schema.prisma`

- [ ] **Step 1: Write the failing test**

Append to `packages/shared/src/forecast/forecast.schema.test.ts`:

```ts
describe("RequestForecastSchema — ETS/THETA", () => {
  test("accepts model_used ETS", () => {
    const parsed = RequestForecastSchema.parse({
      start_month: 1,
      start_year: 2026,
      model_used: "ETS",
    });
    expect(parsed.model_used).toBe("ETS");
  });

  test("accepts model_used THETA", () => {
    const parsed = RequestForecastSchema.parse({
      start_month: 1,
      start_year: 2026,
      model_used: "THETA",
    });
    expect(parsed.model_used).toBe("THETA");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd packages/shared && bun test src/forecast/forecast.schema.test.ts`
Expected: FAIL — `Invalid enum value... expected ... received 'ETS'`

- [ ] **Step 3: Extend the canonical enum array**

In `packages/shared/src/enums.ts`, change:

```ts
export const FORECAST_MODEL = [
  "SIMPLE_MOVING_AVERAGE",
  "WEIGHTED_MOVING_AVERAGE",
  "EXPONENTIAL_SMOOTHING",
  "HOLT_WINTERS",
  "LINEAR_REGRESSION",
  "AUTO",
] as const;
```

to:

```ts
export const FORECAST_MODEL = [
  "SIMPLE_MOVING_AVERAGE",
  "WEIGHTED_MOVING_AVERAGE",
  "EXPONENTIAL_SMOOTHING",
  "HOLT_WINTERS",
  "LINEAR_REGRESSION",
  "ETS",
  "THETA",
  "AUTO",
] as const;
```

`ForecastModelEnumSchema = z.enum(FORECAST_MODEL)` and `ForecastModelDTO`
pick this up automatically — no other change needed in `enums.ts`.

- [ ] **Step 4: Extend the Prisma enum so the DB accepts these values**

In `apps/api/prisma/schema.prisma`, change the `ForecastModel` enum added in
Task 1:

```prisma
enum ForecastModel {
  SIMPLE_MOVING_AVERAGE
  WEIGHTED_MOVING_AVERAGE
  EXPONENTIAL_SMOOTHING
  HOLT_WINTERS
  LINEAR_REGRESSION
  ETS
  THETA
  AUTO
}
```

Run: `cd apps/api && bunx prisma migrate dev --name extend_forecast_model_ets_theta`
Expected: migration file created, applies cleanly (adding enum values is
additive/non-breaking — no existing `Forecast` row references `ETS`/`THETA`
yet).

If this migration already exists or has been applied, do not edit it. Continue
with Task 2c.

Run: `cd apps/api && bunx prisma generate`
Expected: `✔ Generated Prisma Client`

- [ ] **Step 5: Run test to verify it passes**

Run: `cd packages/shared && bun test src/forecast/forecast.schema.test.ts`
Expected: PASS with no failures.

- [ ] **Step 6: Commit**

```bash
git add packages/shared/src/enums.ts packages/shared/src/forecast/forecast.schema.test.ts apps/api/prisma/schema.prisma apps/api/prisma/migrations
git commit -m "feat(forecast): extend FORECAST_MODEL enum with ETS + THETA

Univariate models only — promo/harga/hari-libur exogenous regressors are a
separate, larger change (history shape, Forecast model, schema) tracked as
a follow-up, not included here."
```

---

### Task 2c: Database Hardening — additive schema correction

**REQUIRED SKILL:** `backend-database`

**Depends on:** Task 2b (enum must exist).

**Context:** This is the final database contract. It corrects the intermediate Task 1 schema in an
additive migration (never edit `20260724102552` or `add_forecast_module`). It removes revision-tracking
columns (`version`, `is_latest`) since the business model is one mutable row per `(fg_id, month, year)`,
widens `Decimal` columns for the agreed `-100..999.99` ratio range, adds CHECK constraints Prisma cannot
express declaratively, restores the GIN trigram index on `finish_goods.name` that the previous migration
accidentally dropped, and enforces ratio bounds in the shared Zod schema.

**Files:**

- Modify: `apps/api/prisma/schema.prisma`
- Modify: `packages/shared/src/forecast/forecast.schema.ts`
- Modify: `packages/shared/src/forecast/forecast.schema.test.ts`

- [ ] **Step 1: Update Prisma schema for the final contract**

In `apps/api/prisma/schema.prisma`, make these changes to the `Forecast` model added in Task 1:

```prisma
model Forecast {
  id               Int             @id @default(autoincrement())
  fg_id            String          @db.VarChar(36)
  month            Int             @db.SmallInt
  year             Int             @db.SmallInt
  trend            ForecastTrend   @default(STABLE)
  model_used       ForecastModel   @default(LINEAR_REGRESSION)
  status           ForecastStatus  @default(DRAFT)
  // version Int @default(1)        — REMOVED: no revision history
  // is_latest Boolean @default(true) — REMOVED: one row per (fg_id, month, year)
  base_forecast    Decimal         @db.Decimal(18, 2)
  final_forecast   Decimal         @db.Decimal(18, 2)
  system_ratio     Decimal?        @db.Decimal(7, 2)   // widened from Decimal(5,2)
  additional_ratio Decimal?        @db.Decimal(7, 2)   // widened from Decimal(5,2)
  absolute_error   Decimal?        @db.Decimal(18, 2)
  need_produce     Decimal         @default(0) @db.Decimal(18, 2)
  is_actionable    Boolean         @default(false)
  forecast_for     DateTime        @db.Date
  generated_in     DateTime        @db.Date
  adjusted_at      DateTime?
  updated_by       String?         @db.VarChar(100)    // was bare String?
  created_at       DateTime        @default(now())
  updated_at       DateTime        @updatedAt

  fg FinishGood @relation(fields: [fg_id], references: [id], onDelete: Cascade)

  @@unique([fg_id, month, year])
  // @@index([is_latest, status, year, month]) — REMOVED
  @@index([status, year, month])                  // replaced
  @@index([year, month, need_produce])
  @@map("forecasts")
}
```

In `FGSafetyStock` model:

- Change `additional_ratio Decimal @default(0) @db.Decimal(18,2)` to `additional_ratio Decimal @default(0) @db.Decimal(7,2)`

In `ForecastSetting` model:

- Change `updated_by String?` to `updated_by String? @db.VarChar(100)`

`FinishGoodForecastParam`: no change needed (lead_time already default 30 from Task 1).

- [ ] **Step 2: Write failing shared schema tests for ratio bounds**

Append to `packages/shared/src/forecast/forecast.schema.test.ts`:

```ts
describe("RequestForecastSchema — ratio bounds", () => {
  test("rejects additional_ratio below -100", () => {
    expect(() =>
      RequestForecastSchema.parse({
        fg_id: "11111111-1111-1111-1111-111111111111",
        month: 1,
        year: 2026,
        additional_ratio: -101,
      }),
    ).toThrow();
  });
  test("rejects additional_ratio above 999.99", () => {
    expect(() =>
      RequestForecastSchema.parse({
        fg_id: "11111111-1111-1111-1111-111111111111",
        month: 1,
        year: 2026,
        additional_ratio: 1000,
      }),
    ).toThrow();
  });
  test("accepts additional_ratio boundary values", () => {
    const r1 = RequestForecastSchema.parse({
      fg_id: "11111111-1111-1111-1111-111111111111",
      month: 1,
      year: 2026,
      additional_ratio: -100,
    });
    expect(r1.additional_ratio).toBe(-100);
    const r2 = RequestForecastSchema.parse({
      fg_id: "11111111-1111-1111-1111-111111111111",
      month: 1,
      year: 2026,
      additional_ratio: 999.99,
    });
    expect(r2.additional_ratio).toBe(999.99);
  });
});
describe("RequestForecastSchema — add_ss_ratio bounds", () => {
  test("rejects add_ss_ratio below -100", () => {
    expect(() =>
      RequestForecastSchema.parse({
        fg_id: "11111111-1111-1111-1111-111111111111",
        month: 1,
        year: 2026,
        add_ss_ratio: -101,
      }),
    ).toThrow();
  });
  test("rejects add_ss_ratio above 999.99", () => {
    expect(() =>
      RequestForecastSchema.parse({
        fg_id: "11111111-1111-1111-1111-111111111111",
        month: 1,
        year: 2026,
        add_ss_ratio: 1000,
      }),
    ).toThrow();
  });
  test("accepts add_ss_ratio boundary values", () => {
    const r1 = RequestForecastSchema.parse({
      fg_id: "11111111-1111-1111-1111-111111111111",
      month: 1,
      year: 2026,
      add_ss_ratio: -100,
    });
    expect(r1.add_ss_ratio).toBe(-100);
    const r2 = RequestForecastSchema.parse({
      fg_id: "11111111-1111-1111-1111-111111111111",
      month: 1,
      year: 2026,
      add_ss_ratio: 999.99,
    });
    expect(r2.add_ss_ratio).toBe(999.99);
  });
});
```

Run: `cd packages/shared && bun test src/forecast/forecast.schema.test.ts`
Expected: FAIL (bounds not yet in schema).

- [ ] **Step 3: Confirm ratio bounds on the request base**

In `RequestForecastSchema`, both `additional_ratio` and `add_ss_ratio` use
`z.number().min(-100).max(999.99).optional()`. Requiredness belongs to
the manual/safety route derivatives, not the shared base.

Run shared tests again: `cd packages/shared && bun test src/forecast/forecast.schema.test.ts`
Expected: PASS.

- [ ] **Step 4: Create additive migration with create-only workflow**

```
cd apps/api && bunx prisma migrate dev --create-only --name harden_forecast_database_contract
```

Review the generated SQL in `apps/api/prisma/migrations/*_harden_forecast_database_contract/migration.sql`.
Verify it contains:

- ALTER COLUMN ratio type changes
- DROP INDEX on is_latest variant
- ADD INDEX for (status, year, month)
- DROP COLUMN version (if Prisma detects)
- DROP COLUMN is_latest
- CREATE INDEX IF NOT EXISTS finish_goods_name_trgm ON "finish_goods" USING GIN (name gin_trgm_ops) [add manually]

REJECT any DROP TABLE, DROP INDEX on unrelated tables, or DROP COLUMN on finish_goods itself.

Add `CREATE EXTENSION IF NOT EXISTS pg_trgm;` unconditionally before the trigram
index statement. `IF NOT EXISTS` makes the migration safe in environments where
the extension is already installed.

Add CHECK constraints (Prisma doesn't support declaratively) as raw SQL to the migration file:

```sql
ALTER TABLE "forecast_settings" ADD CONSTRAINT "forecast_settings_id_check" CHECK (id = 1);
ALTER TABLE "forecasts" ADD CONSTRAINT "forecasts_month_check" CHECK (month BETWEEN 1 AND 12);
ALTER TABLE "forecasts" ADD CONSTRAINT "forecasts_year_check" CHECK (year BETWEEN 2000 AND 2100);
ALTER TABLE "forecasts" ADD CONSTRAINT "forecasts_additional_ratio_check" CHECK (additional_ratio IS NULL OR (additional_ratio >= -100 AND additional_ratio <= 999.99));
ALTER TABLE "fg_safety_stocks" ADD CONSTRAINT "fg_safety_stocks_month_check" CHECK (month BETWEEN 1 AND 12);
ALTER TABLE "fg_safety_stocks" ADD CONSTRAINT "fg_safety_stocks_year_check" CHECK (year BETWEEN 2000 AND 2100);
ALTER TABLE "fg_safety_stocks" ADD CONSTRAINT "fg_safety_stocks_additional_ratio_check" CHECK (additional_ratio >= -100 AND additional_ratio <= 999.99);
```

Then apply the reviewed migration and regenerate the client:

```bash
cd apps/api
bunx prisma migrate deploy
bunx prisma generate
```

- [ ] **Step 5: Verify migration SQL review passed — no destructive/out-of-scope changes. Commit**

```bash
git add apps/api/prisma/schema.prisma packages/shared/src/forecast apps/api/prisma/migrations
git commit -m "fix(forecast): harden database contract — remove versioning, ratio bounds, search index, CHECK constraints"
```

---

### Task 3: BE schema re-export

**REQUIRED SKILL:** `backend-schema-dto`

**Depends on:** Task 2c (ratio bounds must be committed before BE service can rely on validated input).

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
    const { forecasted, modelActuallyUsed } = runForecastEngine(
      "LINEAR_REGRESSION",
      [],
      3,
    );
    expect(modelActuallyUsed).toBe("LINEAR_REGRESSION");
    expect(forecasted).toEqual([0, 0, 0]);
  });

  test("SIMPLE_MOVING_AVERAGE averages the last 3 points", () => {
    const { forecasted } = runForecastEngine(
      "SIMPLE_MOVING_AVERAGE",
      [10, 20, 30, 40, 60],
      2,
    );
    expect(forecasted[0]).toBeCloseTo((30 + 40 + 60) / 3, 5);
    expect(forecasted[1]).toBeCloseTo((30 + 40 + 60) / 3, 5);
  });

  test("WEIGHTED_MOVING_AVERAGE weights recent points heavier", () => {
    const { forecasted } = runForecastEngine(
      "WEIGHTED_MOVING_AVERAGE",
      [10, 20],
      1,
    );
    // weights 1,2 → (10*1 + 20*2) / 3
    expect(forecasted[0]).toBeCloseTo((10 * 1 + 20 * 2) / 3, 5);
  });

  test("HOLT_WINTERS falls back to Holt-linear under 12 points", () => {
    const shortSeries = [5, 10, 15, 20];
    const holtWinters = runForecastEngine("HOLT_WINTERS", shortSeries, 2);
    const holtLinear = runForecastEngine(
      "EXPONENTIAL_SMOOTHING",
      shortSeries,
      2,
    );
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
    const { modelActuallyUsed } = runForecastEngine(
      "AUTO",
      [5, 5, 5, 5, 5, 5],
      1,
    );
    expect(modelActuallyUsed).toBe("EXPONENTIAL_SMOOTHING");
  });

  test("AUTO picks HOLT_WINTERS at 12+ non-zero points", () => {
    const series = Array.from({ length: 12 }, (_, i) => 10 + i);
    const { modelActuallyUsed } = runForecastEngine("AUTO", series, 1);
    expect(modelActuallyUsed).toBe("HOLT_WINTERS");
  });

  test("forecasted values are never negative", () => {
    const { forecasted } = runForecastEngine(
      "LINEAR_REGRESSION",
      [10, 5, 0],
      3,
    );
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

function computeMAE(
  actual: number[],
  fitted: number[],
): { mae: number; errors: number[] } {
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

export function linearRegression(ys: number[]): {
  slope: number;
  intercept: number;
} {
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
  if (series.length === 0)
    return { forecasted: Array(horizon).fill(0), mae: 0, errors: [] };
  const slice = series.slice(-window);
  const avg =
    slice.length > 0 ? slice.reduce((a, b) => a + b, 0) / slice.length : 0;
  const { mae, errors } = computeMAE(
    series,
    series.map(() => avg),
  );
  return {
    forecasted: Array.from({ length: horizon }, () => avg),
    mae,
    errors,
  };
}

function runWMA(series: number[], horizon: number): EngineResult {
  const n = series.length;
  if (n === 0)
    return { forecasted: Array(horizon).fill(0), mae: 0, errors: [] };
  if (n === 1)
    return { forecasted: Array(horizon).fill(series[0]!), mae: 0, errors: [0] };

  const weightSum = (n * (n + 1)) / 2;
  const weightedSum = series.reduce((acc, val, i) => acc + val * (i + 1), 0);
  const value = weightedSum / weightSum;

  const { mae, errors } = computeMAE(
    series,
    series.map(() => value),
  );
  return {
    forecasted: Array.from({ length: horizon }, () => value),
    mae,
    errors,
  };
}

function runHoltLinear(
  series: number[],
  horizon: number,
  alpha = 0.3,
  beta = 0.1,
): EngineResult {
  if (series.length === 0)
    return { forecasted: Array(horizon).fill(0), mae: 0, errors: [] };
  if (series.length === 1)
    return { forecasted: Array(horizon).fill(series[0]!), mae: 0, errors: [0] };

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
  if (series.length < seasonLength)
    return runHoltLinear(series, horizon, alpha, beta);

  let l = series[0]!;
  let t = 0;
  for (let i = 0; i < seasonLength; i++) {
    t +=
      (Number(series[i + seasonLength] ?? series[i]) - Number(series[i])) /
      seasonLength;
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
): {
  forecasted: number[];
  modelActuallyUsed: ForecastModelKey;
  mae: number;
  errors: number[];
} {
  switch (model) {
    case "SIMPLE_MOVING_AVERAGE":
      return {
        ...runSMA(history, horizon),
        modelActuallyUsed: "SIMPLE_MOVING_AVERAGE",
      };
    case "WEIGHTED_MOVING_AVERAGE":
      return {
        ...runWMA(history, horizon),
        modelActuallyUsed: "WEIGHTED_MOVING_AVERAGE",
      };
    case "EXPONENTIAL_SMOOTHING":
      return {
        ...runHoltLinear(history, horizon),
        modelActuallyUsed: "EXPONENTIAL_SMOOTHING",
      };
    case "HOLT_WINTERS":
      return {
        ...runHoltWintersAdditive(history, horizon),
        modelActuallyUsed: "HOLT_WINTERS",
      };
    case "AUTO": {
      const nonZeroCount = history.filter((v) => v > 0).length;
      if (nonZeroCount >= 12)
        return {
          ...runHoltWintersAdditive(history, horizon),
          modelActuallyUsed: "HOLT_WINTERS",
        };
      if (nonZeroCount >= 6)
        return {
          ...runHoltLinear(history, horizon),
          modelActuallyUsed: "EXPONENTIAL_SMOOTHING",
        };
      if (nonZeroCount >= 3)
        return {
          ...runWMA(history, horizon),
          modelActuallyUsed: "WEIGHTED_MOVING_AVERAGE",
        };
      return {
        ...runLinearRegression(history, horizon),
        modelActuallyUsed: "LINEAR_REGRESSION",
      };
    }
    case "LINEAR_REGRESSION":
    default:
      return {
        ...runLinearRegression(history, horizon),
        modelActuallyUsed: "LINEAR_REGRESSION",
      };
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/api && bun test src/modules/application/forecast/engine.test.ts`
Expected: PASS with no failures.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/forecast/engine.ts apps/api/src/modules/application/forecast/engine.test.ts
git commit -m "feat(forecast): port forecasting engine (5 models + AUTO dispatcher)"
```

---

### Task 4b: BE Engine — add ETS (optimized-parameter smoothing) + Theta method

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Depends on:** Task 2b (enum values must exist in `@erp/shared` before
`ForecastModelKey` can reference them without a type mismatch).

**Context:** Two additions to `engine.ts`'s pure-math dispatcher:

- **ETS** — reuses the existing `runHoltWintersAdditive`/`runHoltLinear`
  functions (Task 4) but grid-searches `alpha`/`beta`/`gamma` instead of
  their fixed 0.2/0.1/0.1 (seasonal) or 0.3/0.1 (non-seasonal) defaults,
  picking whichever combination minimizes in-sample MAE. This is a real
  accuracy upgrade over the fixed-parameter `HOLT_WINTERS`/
  `EXPONENTIAL_SMOOTHING` models already shipped — not a full state-space
  ETS with additive/multiplicative/damped model selection (16-30 variants);
  that scope is out for a pure-math, no-dependency engine module.
- **THETA** — classical Theta(0,2) method: decompose the series into a
  linear trend line (theta=0, via the existing `linearRegression` helper)
  and an amplified short-term line (theta=2, `2×actual − trend`), apply
  simple exponential smoothing to the theta=2 line, then forecast as the
  average of the two lines extrapolated forward. No seasonal-decomposition
  step (the engine has no STL/classical-decomposition helper) — this is
  Theta on the raw series, matching the engine's existing "no dependency,
  pure arithmetic" style.

**AUTO dispatcher change (breaking change to Task 4's own tests):** `AUTO`'s
non-zero-history thresholds are remapped so `ETS`/`THETA` — being strictly
tunable versions of the models they generalize — become the tiers' actual
picks:

| Non-zero history count | Old AUTO pick (Task 4)    | New AUTO pick (this task) |
| ---------------------- | ------------------------- | ------------------------- |
| ≥ 12                   | `HOLT_WINTERS`            | `ETS`                     |
| 6–11                   | `EXPONENTIAL_SMOOTHING`   | `THETA`                   |
| 3–5                    | `WEIGHTED_MOVING_AVERAGE` | unchanged                 |
| < 3                    | `LINEAR_REGRESSION`       | unchanged                 |

`HOLT_WINTERS` and `EXPONENTIAL_SMOOTHING` remain fully selectable as an
explicit `model_used` — only `AUTO`'s own picks move. This directly
rewrites (not appends to) the two `AUTO` tests in `engine.test.ts` from
Task 4 — `"AUTO picks EXPONENTIAL_SMOOTHING at 6-11 non-zero points"` and
`"AUTO picks HOLT_WINTERS at 12+ non-zero points"` — do this deliberately
as part of Step 1 below, not as an unrelated regression.

**Files:**

- Modify: `apps/api/src/modules/application/forecast/engine.ts`
- Modify: `apps/api/src/modules/application/forecast/engine.test.ts`

- [ ] **Step 1: Write the failing tests (new + rewritten AUTO tests)**

In `engine.test.ts`, replace these two existing tests (from Task 4):

```ts
test("AUTO picks EXPONENTIAL_SMOOTHING at 6-11 non-zero points", () => {
  const { modelActuallyUsed } = runForecastEngine(
    "AUTO",
    [5, 5, 5, 5, 5, 5],
    1,
  );
  expect(modelActuallyUsed).toBe("EXPONENTIAL_SMOOTHING");
});

test("AUTO picks HOLT_WINTERS at 12+ non-zero points", () => {
  const series = Array.from({ length: 12 }, (_, i) => 10 + i);
  const { modelActuallyUsed } = runForecastEngine("AUTO", series, 1);
  expect(modelActuallyUsed).toBe("HOLT_WINTERS");
});
```

with:

```ts
test("AUTO picks THETA at 6-11 non-zero points", () => {
  const { modelActuallyUsed } = runForecastEngine(
    "AUTO",
    [5, 5, 5, 5, 5, 5],
    1,
  );
  expect(modelActuallyUsed).toBe("THETA");
});

test("AUTO picks ETS at 12+ non-zero points", () => {
  const series = Array.from({ length: 12 }, (_, i) => 10 + i);
  const { modelActuallyUsed } = runForecastEngine("AUTO", series, 1);
  expect(modelActuallyUsed).toBe("ETS");
});
```

Then append these new tests to the same file:

```ts
describe("runForecastEngine — ETS", () => {
  test("falls back to optimized Holt-linear under 12 points", () => {
    const { forecasted, modelActuallyUsed } = runForecastEngine(
      "ETS",
      [5, 10, 15, 20],
      2,
    );
    expect(modelActuallyUsed).toBe("ETS");
    for (const v of forecasted) expect(v).toBeGreaterThanOrEqual(0);
  });

  test("matches or beats fixed-parameter HOLT_WINTERS's MAE on a 12-point series", () => {
    const series = [10, 12, 11, 15, 14, 16, 20, 19, 22, 21, 25, 24];
    const ets = runForecastEngine("ETS", series, 3);
    const hw = runForecastEngine("HOLT_WINTERS", series, 3);
    // The grid includes 0.2/0.1/0.1 — HOLT_WINTERS's own fixed defaults —
    // as one of its candidates, so the best grid MAE can never be worse.
    expect(ets.mae).toBeLessThanOrEqual(hw.mae + 1e-9);
  });

  test("forecasted values are never negative", () => {
    const { forecasted } = runForecastEngine(
      "ETS",
      [10, 5, 0, 8, 12, 3, 0, 0, 4, 6, 9, 2],
      3,
    );
    for (const v of forecasted) expect(v).toBeGreaterThanOrEqual(0);
  });
});

describe("runForecastEngine — THETA", () => {
  test("returns zero forecast on empty history", () => {
    const { forecasted, modelActuallyUsed } = runForecastEngine("THETA", [], 3);
    expect(modelActuallyUsed).toBe("THETA");
    expect(forecasted).toEqual([0, 0, 0]);
  });

  test("projects an increasing sequence forward on a rising linear series", () => {
    const { forecasted } = runForecastEngine("THETA", [2, 4, 6, 8, 10], 3);
    expect(forecasted[0]).toBeGreaterThan(0);
    expect(forecasted[1]).toBeGreaterThan(forecasted[0]!);
    expect(forecasted[2]).toBeGreaterThan(forecasted[1]!);
  });

  test("forecasted values are never negative", () => {
    const { forecasted } = runForecastEngine("THETA", [10, 5, 0], 3);
    for (const v of forecasted) expect(v).toBeGreaterThanOrEqual(0);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd apps/api && bun test src/modules/application/forecast/engine.test.ts`
Expected: FAIL — `modelActuallyUsed` mismatches on the two rewritten AUTO
tests, plus type errors (`"ETS"`/`"THETA"` not assignable to
`ForecastModelKey`) on the new tests.

- [ ] **Step 3: Implement `runETS` and `runTheta`, extend the type + switch + AUTO dispatcher**

In `engine.ts`, add after `runHoltWintersAdditive`:

```ts
function runETS(
  series: number[],
  horizon: number,
  seasonLength = 12,
): EngineResult {
  const grid = [0.1, 0.2, 0.3, 0.5, 0.7, 0.9];
  let best: EngineResult | null = null;
  let bestMae = Infinity;

  if (series.length < seasonLength) {
    for (const alpha of grid) {
      for (const beta of grid) {
        const candidate = runHoltLinear(series, horizon, alpha, beta);
        if (candidate.mae < bestMae) {
          bestMae = candidate.mae;
          best = candidate;
        }
      }
    }
  } else {
    for (const alpha of grid) {
      for (const beta of grid) {
        for (const gamma of grid) {
          const candidate = runHoltWintersAdditive(
            series,
            horizon,
            seasonLength,
            alpha,
            beta,
            gamma,
          );
          if (candidate.mae < bestMae) {
            bestMae = candidate.mae;
            best = candidate;
          }
        }
      }
    }
  }

  return best ?? { forecasted: Array(horizon).fill(0), mae: 0, errors: [] };
}

function runTheta(
  series: number[],
  horizon: number,
  alpha = 0.2,
): EngineResult {
  const n = series.length;
  if (n === 0)
    return { forecasted: Array(horizon).fill(0), mae: 0, errors: [] };
  if (n === 1)
    return { forecasted: Array(horizon).fill(series[0]!), mae: 0, errors: [0] };

  const { slope, intercept } = linearRegression(series);
  const trendLine = series.map((_, i) => intercept + slope * (i + 1));
  const theta2 = series.map((y, i) => 2 * y - trendLine[i]!);

  let level = theta2[0]!;
  const fittedTheta2: number[] = [level];
  for (let i = 1; i < n; i++) {
    fittedTheta2.push(level);
    level = alpha * theta2[i]! + (1 - alpha) * level;
  }

  const fitted = series.map((_, i) =>
    Math.max(0, (fittedTheta2[i]! + trendLine[i]!) / 2),
  );
  const { mae, errors } = computeMAE(series, fitted);

  const forecasted = Array.from({ length: horizon }, (_, i) => {
    const trendFwd = intercept + slope * (n + i + 1);
    return Math.max(0, (level + trendFwd) / 2);
  });
  return { forecasted, mae, errors };
}
```

Extend the type:

```ts
export type ForecastModelKey =
  | "SIMPLE_MOVING_AVERAGE"
  | "WEIGHTED_MOVING_AVERAGE"
  | "EXPONENTIAL_SMOOTHING"
  | "HOLT_WINTERS"
  | "LINEAR_REGRESSION"
  | "ETS"
  | "THETA"
  | "AUTO";
```

Replace the existing `case "AUTO"` block (and add the two new cases above
it) in `runForecastEngine`:

```ts
        case "ETS":
            return { ...runETS(history, horizon), modelActuallyUsed: "ETS" };
        case "THETA":
            return { ...runTheta(history, horizon), modelActuallyUsed: "THETA" };
        case "AUTO": {
            const nonZeroCount = history.filter((v) => v > 0).length;
            if (nonZeroCount >= 12)
                return { ...runETS(history, horizon), modelActuallyUsed: "ETS" };
            if (nonZeroCount >= 6)
                return { ...runTheta(history, horizon), modelActuallyUsed: "THETA" };
            if (nonZeroCount >= 3)
                return { ...runWMA(history, horizon), modelActuallyUsed: "WEIGHTED_MOVING_AVERAGE" };
            return { ...runLinearRegression(history, horizon), modelActuallyUsed: "LINEAR_REGRESSION" };
        }
```

(`case "HOLT_WINTERS"`/`case "EXPONENTIAL_SMOOTHING"` from Task 4 stay
untouched — they're just no longer what `AUTO` reaches for.)

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd apps/api && bun test src/modules/application/forecast/engine.test.ts`
Expected: PASS with no failures, including all rewritten AUTO boundaries and
new ETS/THETA cases.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/forecast/engine.ts apps/api/src/modules/application/forecast/engine.test.ts
git commit -m "feat(forecast): add ETS + THETA models, remap AUTO to use them

AUTO's >=12 and 6-11 non-zero-history tiers now pick ETS/THETA instead of
the fixed-parameter HOLT_WINTERS/EXPONENTIAL_SMOOTHING (Task 4) — both
models remain explicitly selectable via model_used, only AUTO's own
picks moved to the more accurate options."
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
  await prisma.forecast.deleteMany({
    where: { fg: { code: { startsWith: FG_PREFIX } } },
  });
  await prisma.fGSafetyStock.deleteMany({
    where: { fg: { code: { startsWith: FG_PREFIX } } },
  });
  await prisma.fGIssuance.deleteMany({
    where: { fg: { code: { startsWith: FG_PREFIX } } },
  });
  await prisma.fGStock.deleteMany({
    where: { fg: { code: { startsWith: FG_PREFIX } } },
  });
  await prisma.finishGoodForecastParam.deleteMany({
    where: { fg: { code: { startsWith: FG_PREFIX } } },
  });
  await prisma.finishGood.deleteMany({
    where: { code: { startsWith: FG_PREFIX } },
  });
  await prisma.issuanceChannel.deleteMany({
    where: { code: { startsWith: CHANNEL_PREFIX } },
  });
}

async function restoreForecastSetting() {
  await prisma.forecastSetting.upsert({
    where: { id: 1 },
    create: { id: 1, use_lead_time: false, updated_by: null },
    update: { use_lead_time: false, updated_by: null },
  });
}

async function createFg(
  suffix: string,
  params: { z_value?: number; lead_time?: number } = {},
) {
  const fg = await prisma.finishGood.create({
    data: {
      code: `${FG_PREFIX}${suffix}`,
      slug: `${FG_PREFIX}${suffix}`.toLowerCase(),
      name: `Forecast Service ${suffix}`,
      updated_by: ACTOR,
    },
  });
  await prisma.finishGoodForecastParam.create({
    data: {
      fg_id: fg.id,
      z_value: params.z_value ?? 1.65,
      lead_time: params.lead_time ?? 30,
    },
  });
  return fg;
}

async function createChannel(suffix: string) {
  return prisma.issuanceChannel.create({
    data: {
      code: `${CHANNEL_PREFIX}${suffix}`,
      name: `Forecast Service ${suffix}`,
      created_by: ACTOR,
    },
  });
}

beforeEach(async () => {
  await cleanup();
  await restoreForecastSetting();
});
afterEach(async () => {
  await cleanup();
  await restoreForecastSetting();
});

describe("forecast.service.run", () => {
  test("throws NotFoundError when the target fg_id doesn't exist", async () => {
    // Scoped to a single fg_id (not the "scan all active FGs" no-fg_id path) —
    // a real shared test DB can hold other suites' FinishGood rows, so
    // "table is empty" isn't an assertable state here.
    await expect(
      run(
        {
          fg_id: crypto.randomUUID(),
          start_month: 1,
          start_year: 2026,
          horizon: 3,
          model_used: "AUTO",
        },
        ACTOR,
      ),
    ).rejects.toThrow("FG tidak ditemukan");
  });

  test("creates Forecast + FGSafetyStock rows from real FGIssuance history", async () => {
    const fg = await createFg("RUN1");
    const channel = await createChannel("RUN1");
    for (let i = 0; i < 12; i++) {
      await prisma.fGIssuance.create({
        data: {
          fg_id: fg.id,
          channel_id: channel.id,
          year: 2025,
          month: i + 1,
          qty: 100 + i,
          created_by: ACTOR,
        },
      });
    }

    const result = await run(
      {
        fg_id: fg.id,
        start_month: 1,
        start_year: 2026,
        horizon: 3,
        model_used: "AUTO",
      },
      ACTOR,
    );
    expect(result.processed_fg_count).toBe(1);
    expect(result.processed_record_count).toBe(3);
    expect(result.skipped_fg_count).toBe(result.skipped_fgs.length);

    const rows = await prisma.forecast.findMany({
      where: { fg_id: fg.id },
      orderBy: { month: "asc" },
    });
    expect(rows).toHaveLength(3);
    expect(rows[0]?.is_actionable).toBe(true);
    expect(Number(rows[0]?.base_forecast)).toBeGreaterThan(0);
    expect(rows[0]?.updated_by).toBe(ACTOR);

    const ss = await prisma.fGSafetyStock.findFirst({
      where: { fg_id: fg.id },
    });
    expect(ss).not.toBeNull();
  });

  test("throws BadRequestError when the FG exists but has zero anchor-month issuance history", async () => {
    // Per spec Error Catalog — distinct from the "FG doesn't exist" 404 case
    // above. No fGIssuance rows created for this FG at all.
    const fg = await createFg("RUN2");
    await expect(
      run(
        {
          fg_id: fg.id,
          start_month: 1,
          start_year: 2026,
          horizon: 3,
          model_used: "AUTO",
        },
        ACTOR,
      ),
    ).rejects.toThrow("Tidak ada data issuance");
  });

  test("requires positive issuance in the exact anchor month, not merely older history", async () => {
    const fg = await createFg("ANCHOR-OLD");
    const channel = await createChannel("ANCHOR-OLD");
    await prisma.fGIssuance.create({
      data: {
        fg_id: fg.id,
        channel_id: channel.id,
        year: 2025,
        month: 11,
        qty: 99,
        created_by: ACTOR,
      },
    });
    await expect(
      run(
        {
          fg_id: fg.id,
          start_month: 1,
          start_year: 2026,
          horizon: 1,
          model_used: "AUTO",
        },
        ACTOR,
      ),
    ).rejects.toThrow("Tidak ada data issuance");
  });

  test("stores system_ratio as percentage points: 100 to 125 is 25", async () => {
    const fg = await createFg("SYSR");
    const channel = await createChannel("SYSR");
    for (const [month, qty] of [
      [10, 50],
      [11, 75],
      [12, 100],
    ] as const) {
      await prisma.fGIssuance.create({
        data: {
          fg_id: fg.id,
          channel_id: channel.id,
          year: 2025,
          month,
          qty,
          created_by: ACTOR,
        },
      });
    }
    await run(
      {
        fg_id: fg.id,
        start_month: 1,
        start_year: 2026,
        horizon: 1,
        model_used: "LINEAR_REGRESSION",
      },
      ACTOR,
    );
    const row = await prisma.forecast.findUniqueOrThrow({
      where: { fg_id_month_year: { fg_id: fg.id, month: 1, year: 2026 } },
    });
    expect(Number(row.base_forecast)).toBe(125);
    expect(Number(row.system_ratio)).toBe(25);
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
import {
  BadRequestError,
  NotFoundError,
  ConflictError,
} from "../../../lib/errors.js";
import type {
  RequestForecastDTO,
  QueryForecastDTO,
  RequestForecastSettingDTO,
  ResponseForecastSettingDTO,
  ResponseForecastDTO,
  ResponseForecastRunDTO,
  ResponseForecastMutationDTO,
  ResponseForecastCountDTO,
  ResponseForecastResetDTO,
} from "./forecast.schema.js";
import { runForecastEngine, type ForecastModelKey } from "./engine.js";

const FG_SELECT = {
  id: true,
  code: true,
  name: true,
  forecast_param: { select: { z_value: true, lead_time: true } },
} as const;

type SelectedFG = Prisma.FinishGoodGetPayload<{ select: typeof FG_SELECT }>;

type LockedForecastRow = {
  fg_id: string;
  month: number;
  year: number;
  status: "DRAFT" | "ADJUSTED" | "FINALIZED";
};

const lockForecastRow = async (
  tx: Prisma.TransactionClient,
  fgId: string,
  month: number,
  year: number,
): Promise<LockedForecastRow | null> => {
  const rows = await tx.$queryRaw<LockedForecastRow[]>`
        SELECT fg_id, month, year, status
        FROM forecasts
        WHERE fg_id = ${fgId} AND month = ${month} AND year = ${year}
        FOR UPDATE
    `;
  return rows[0] ?? null;
};

const lockExistingForecastTargets = async (
  tx: Prisma.TransactionClient,
  keys: ReadonlyArray<{ fg_id: string; month: number; year: number }>,
): Promise<void> => {
  const sorted = [...keys].sort(
    (a, b) =>
      a.fg_id.localeCompare(b.fg_id) || a.year - b.year || a.month - b.month,
  );
  for (const key of sorted) {
    await lockForecastRow(tx, key.fg_id, key.month, key.year);
  }
};

/** First-of-month Date for a given year/month (UTC, matches @db.Date columns). */
const monthDate = (year: number, month: number) =>
  new Date(Date.UTC(year, month - 1, 1));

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

export const run = async (
  body: Required<Pick<RequestForecastDTO, "start_month" | "start_year">> &
    Pick<RequestForecastDTO, "fg_id" | "horizon" | "model_used">,
  actorEmail: string,
): Promise<ResponseForecastRunDTO> => {
  const fg_id = body.fg_id;
  const start_year = Number(body.start_year);
  const start_month = Number(body.start_month);
  const horizon = Number(body.horizon ?? 12);
  const model_used = body.model_used ?? "AUTO";

  const anchor = shiftMonth(start_year, start_month, -1);
  const monthsRange = Array.from({ length: horizon }, (_, i) =>
    shiftMonth(start_year, start_month, i),
  );

  const fgs: SelectedFG[] = fg_id
    ? await prisma.finishGood.findMany({
        where: { id: fg_id, deleted_at: null },
        select: FG_SELECT,
      })
    : await prisma.finishGood.findMany({
        where: { deleted_at: null },
        select: FG_SELECT,
      });

  if (fgs.length === 0)
    throw new NotFoundError("FG tidak ditemukan / tidak aktif");
  const fgIds = fgs.map((f) => f.id);

  const histMonths = 14;
  const histPeriods = Array.from({ length: histMonths }, (_, i) =>
    shiftMonth(anchor.year, anchor.month, -(histMonths - 1) + i),
  );

  const [issuanceRows, currentStockRows, setting] = await Promise.all([
    prisma.fGIssuance.groupBy({
      by: ["fg_id", "year", "month"],
      _sum: { qty: true },
      where: {
        fg_id: { in: fgIds },
        OR: histPeriods.map((p) => ({ year: p.year, month: p.month })),
      },
    }),
    prisma.fGStock.groupBy({
      by: ["fg_id"],
      _sum: { qty: true },
      where: {
        fg_id: { in: fgIds },
        period_month: monthDate(start_year, start_month),
      },
    }),
    getSetting(),
  ]);

  const issuanceMap = new Map<string, number>();
  for (const row of issuanceRows) {
    issuanceMap.set(
      `${row.fg_id}|${row.year}|${row.month}`,
      Number(row._sum.qty ?? 0),
    );
  }
  const stockMap = new Map(
    currentStockRows.map((r) => [r.fg_id, Number(r._sum.qty ?? 0)]),
  );
  type BatchRow = {
    fg_id: string;
    month: number;
    year: number;
    base_forecast: number;
    final_forecast: number;
    trend: "UP" | "DOWN" | "STABLE";
    model_used: ForecastModelKey;
    system_ratio: number;
    additional_ratio: number;
    is_actionable: boolean;
    absolute_error: number;
    need_produce: number;
  };
  type SafetyStockRow = {
    fg_id: string;
    month: number;
    year: number;
    mae: number;
    ss_qty: number;
    ss_ratio: number;
    z_value: number;
    lead_time_used: number;
    total_forecast: number;
    avg_forecast: number;
    need_produce: number;
  };

  const batch: BatchRow[] = [];
  const ssBatch: SafetyStockRow[] = [];
  const skipped_fgs: string[] = [];

  for (const fg of fgs) {
    const rawHistory = histPeriods.map(
      (p) => issuanceMap.get(`${fg.id}|${p.year}|${p.month}`) ?? 0,
    );
    const anchorIssuance =
      issuanceMap.get(`${fg.id}|${anchor.year}|${anchor.month}`) ?? 0;
    if (anchorIssuance <= 0) {
      skipped_fgs.push(fg.code ?? fg.id);
      continue;
    }

    const firstNonZero = rawHistory.findIndex((v) => v > 0);
    const engineHistory =
      firstNonZero >= 0 ? rawHistory.slice(firstNonZero) : [];
    const lastActual = rawHistory[rawHistory.length - 1] ?? 0; // M-1

    const {
      forecasted,
      modelActuallyUsed,
      mae: engineMae,
    } = runForecastEngine(
      model_used,
      engineHistory.length >= 2 ? engineHistory : [0, 0],
      horizon,
    );

    const firstForecastVal = forecasted[0] ?? 0;
    const deviation = Math.abs(firstForecastVal - lastActual);
    const mae = engineMae > 0 ? engineMae : deviation;

    const zValue = Number(fg.forecast_param?.z_value ?? 1.65);
    const leadTimeDays = fg.forecast_param?.lead_time ?? 30;
    const leadTimeFactor = setting.use_lead_time
      ? Math.sqrt(leadTimeDays / 30)
      : 1;
    const ssQty = zValue * mae * leadTimeFactor;
    const totalFc = forecasted.reduce((a, b) => a + b, 0);
    const ssRatio = firstForecastVal > 0 ? (ssQty / firstForecastVal) * 100 : 0;
    // system_ratio = ((first_forecast - lastActual) / lastActual) * 100, stored as percentage points
    // e.g. 25 means 25% above last actual. The divide (not multiply by 100) produces a decimal ratio;
    // the caller (run()) stores this value directly as percentage points into system_ratio Decimal(7,2).
    const systemRatio =
      lastActual > 0 ? ((firstForecastVal - lastActual) / lastActual) * 100 : 0;
    const currentStockVal = stockMap.get(fg.id) ?? 0;

    for (let i = 0; i < monthsRange.length; i++) {
      const m = monthsRange[i]!;
      const projected = Number.isFinite(forecasted[i]) ? forecasted[i]! : 0;
      const isActionable = i === 0;

      batch.push({
        fg_id: fg.id,
        month: m.month,
        year: m.year,
        base_forecast: projected,
        // Placeholder values are replaced from locked ratio state inside
        // the transaction before SQL values are constructed.
        final_forecast: projected,
        trend: trend(projected, lastActual),
        model_used: modelActuallyUsed,
        system_ratio: Number.isFinite(systemRatio) ? systemRatio : 0,
        additional_ratio: 0,
        is_actionable: isActionable,
        absolute_error: Number.isFinite(mae) ? mae : 0,
        need_produce: 0,
      });
    }

    const m1Final =
      batch[batch.length - monthsRange.length]?.final_forecast ?? 0;
    for (const m of monthsRange) {
      ssBatch.push({
        fg_id: fg.id,
        month: m.month,
        year: m.year,
        mae: Number.isFinite(mae) ? mae : 0,
        ss_qty: Number.isFinite(ssQty) ? ssQty : 0,
        ss_ratio: Number.isFinite(ssRatio) ? ssRatio : 0,
        z_value: zValue,
        lead_time_used: leadTimeDays,
        total_forecast: totalFc,
        avg_forecast: firstForecastVal,
        need_produce: Math.max(0, m1Final - currentStockVal),
      });
    }
  }

  if (batch.length === 0) {
    throw new BadRequestError(
      `Tidak ada data issuance pada bulan anchor ${anchor.month}/${anchor.year}`,
    );
  }

  const generatedIn = new Date();
  generatedIn.setUTCHours(0, 0, 0, 0);
  const generatedInStr = generatedIn.toISOString().slice(0, 10);

  let persistedRows: Array<{ fg_id: string; month: number; year: number }> = [];
  await prisma.$transaction(async (tx) => {
    await lockExistingForecastTargets(tx, batch);

    // Re-read independently-owned ratios after the Forecast locks are held.
    // Manual/safety mutations acquire the same Forecast lock first, so these
    // values cannot change until this transaction commits.
    const [currentForecastRatios, currentSafetyRatios] = await Promise.all([
      tx.forecast.findMany({
        where: {
          fg_id: { in: fgIds },
          OR: monthsRange.map((m) => ({ year: m.year, month: m.month })),
        },
        select: {
          fg_id: true,
          month: true,
          year: true,
          additional_ratio: true,
        },
      }),
      tx.fGSafetyStock.findMany({
        where: {
          fg_id: { in: fgIds },
          OR: monthsRange.map((m) => ({ year: m.year, month: m.month })),
        },
        select: {
          fg_id: true,
          month: true,
          year: true,
          additional_ratio: true,
        },
      }),
    ]);
    const lockedManualRatio = new Map(
      currentForecastRatios.map((row) => [
        `${row.fg_id}|${row.month}|${row.year}`,
        Number(row.additional_ratio ?? 0),
      ]),
    );
    const lockedSafetyRatio = new Map(
      currentSafetyRatios.map((row) => [
        `${row.fg_id}|${row.month}|${row.year}`,
        Number(row.additional_ratio),
      ]),
    );
    const systemSafetyRatio = new Map(
      ssBatch.map((row) => [
        `${row.fg_id}|${row.month}|${row.year}`,
        row.ss_ratio,
      ]),
    );
    const lockedBatch = batch.map((row) => {
      const key = `${row.fg_id}|${row.month}|${row.year}`;
      const manual =
        lockedManualRatio.get(`${row.fg_id}|${row.month}|${row.year}`) ?? 0;
      const addSafety = lockedSafetyRatio.get(key) ?? 0;
      const safety = systemSafetyRatio.get(key) ?? 0;
      // Safety terms are M1-only (reference-aligned): non-actionable months
      // (M2..horizon) never carry safety_stock_ratio/add_ss_ratio, only the
      // per-month manual ratio.
      const finalForecast = row.is_actionable
        ? row.base_forecast * (1 + (safety + addSafety + manual) / 100)
        : row.base_forecast * (1 + manual / 100);
      const currentStock = stockMap.get(row.fg_id) ?? 0;
      return {
        ...row,
        additional_ratio: manual,
        final_forecast: finalForecast,
        need_produce: row.is_actionable
          ? Math.max(0, finalForecast - currentStock)
          : 0,
      };
    });

    const forecastValues = lockedBatch.map(
      (r) => Prisma.sql`(
            ${r.fg_id}, ${r.month}, ${r.year},
            ${r.trend}::"ForecastTrend", 'DRAFT'::"ForecastStatus",
            ${r.base_forecast}, ${r.final_forecast},
            ${r.model_used}::"ForecastModel", ${r.system_ratio}, ${r.additional_ratio},
            ${monthDate(r.year, r.month)}::date, ${generatedInStr}::date,
            ${r.is_actionable}, ${r.absolute_error}, ${r.need_produce}, ${actorEmail}
        )`,
    );
    persistedRows = await tx.$queryRaw<
      Array<{ fg_id: string; month: number; year: number }>
    >`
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
            RETURNING fg_id, month, year
        `;

    const persistedKeys = new Set(
      persistedRows.map((row) => `${row.fg_id}|${row.month}|${row.year}`),
    );
    const persistedByKey = new Map(
      lockedBatch.map((row) => [`${row.fg_id}|${row.month}|${row.year}`, row]),
    );
    const ssValues = ssBatch
      .filter((r) => persistedKeys.has(`${r.fg_id}|${r.month}|${r.year}`))
      .map(
        (r) => Prisma.sql`(
            ${r.fg_id}, ${r.month}, ${r.year},
            ${r.mae}, ${r.ss_qty}, ${r.ss_ratio}, ${r.z_value}, ${r.lead_time_used},
            ${r.avg_forecast}, ${r.total_forecast},
            ${persistedByKey.get(`${r.fg_id}|${r.month}|${r.year}`)?.need_produce ?? 0}
        )`,
      );
    if (ssValues.length > 0)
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

  const processedFgIds = new Set(persistedRows.map((row) => row.fg_id));
  // Count only rows returned by the guarded upsert. Locked rows are not
  // persisted and therefore are not processed records or processed FGs.
  return {
    message: `Forecast berhasil disimpan: ${persistedRows.length} record.`,
    processed_fg_count: processedFgIds.size,
    processed_record_count: persistedRows.length,
    skipped_fg_count: skipped_fgs.length,
    skipped_fgs,
  };
};
```

- [ ] **Step 4: Run test and type-check before committing**

Run: `cd apps/api && bun test src/test/forecast/forecast.service.test.ts`
and `cd apps/api && bunx tsc --noEmit -p .`.
Expected: tests PASS and no TypeScript errors.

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
import {
  get,
  detail,
} from "../../modules/application/forecast/forecast.service.js";

describe("forecast.service.get", () => {
  test("returns empty items when search matches no FG", async () => {
    const result = await get({
      search: `${FG_PREFIX}NOPE`,
      start_month: 1,
      start_year: 2026,
      horizon: 3,
      page: 1,
      take: 25,
      sortBy: "code",
      sortOrder: "asc",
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
        data: {
          fg_id: withForecast.id,
          channel_id: channel.id,
          year: 2025,
          month: i + 1,
          qty: 50,
          created_by: ACTOR,
        },
      });
    }
    await run(
      {
        fg_id: withForecast.id,
        start_month: 1,
        start_year: 2026,
        horizon: 1,
        model_used: "AUTO",
      },
      ACTOR,
    );

    const result = await get({
      search: FG_PREFIX,
      start_month: 1,
      start_year: 2026,
      horizon: 1,
      page: 1,
      take: 25,
      sortBy: "need_produce",
      sortOrder: "desc",
    });
    expect(result.total).toBe(1);
    expect(result.items.map((d) => d.fg_id)).toEqual([withForecast.id]);
    expect(result.items.some((d) => d.fg_id === withoutForecast.id)).toBe(
      false,
    );
  });
});

describe("forecast.service.detail", () => {
  test("throws NotFoundError when the FG doesn't exist", async () => {
    await expect(detail(crypto.randomUUID(), 1, 2026)).rejects.toThrow(
      "FG tidak ditemukan",
    );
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
        data: {
          fg_id: fg.id,
          channel_id: channel.id,
          year: 2025,
          month: i + 1,
          qty: 80,
          created_by: ACTOR,
        },
      });
    }
    await run(
      {
        fg_id: fg.id,
        start_month: 1,
        start_year: 2026,
        horizon: 2,
        model_used: "AUTO",
      },
      ACTOR,
    );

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

// Search query: name uses trigram contains (GIN index), code uses startsWith (B-tree).
// Do NOT use `contains` for both — that misses the trigram index on finish_goods.name.
const buildFGSearchWhere = (
  query: QueryForecastDTO,
): Prisma.FinishGoodWhereInput => ({
  deleted_at: null,
  ...(query.search && {
    OR: [
      { name: { contains: query.search, mode: "insensitive" } },
      { code: { startsWith: query.search, mode: "insensitive" } },
    ],
  }),
});

export const get = async (
  query: QueryForecastDTO,
): Promise<PaginatedResponse<ResponseForecastDTO, QueryForecastDTO>> => {
  const now = new Date();
  const anchorMonth = query.start_month ?? now.getUTCMonth() + 1;
  const anchorYear = query.start_year ?? now.getUTCFullYear();
  const horizon = query.horizon ?? 12;
  const monthsWindow = Array.from({ length: horizon }, (_, i) =>
    shiftMonth(anchorYear, anchorMonth, i),
  );
  const { skip, take } = GetPagination(
    Number(query.page ?? 1),
    Number(query.take ?? 25),
  );
  const page = Number(query.page ?? 1);
  const fgWhere = buildFGSearchWhere(query);

  // Three branches preserve pagination and total semantics. Any branch with
  // a Forecast-only predicate must paginate from Forecast before joining FG.
  let fgIds: string[];
  let total: number;

  if (query.sortBy === "need_produce") {
    const forecastWhere: Prisma.ForecastWhereInput = {
      year: anchorYear,
      month: anchorMonth,
      ...(query.status && { status: query.status }),
      fg: fgWhere,
    };
    const [forecastPage, branchTotal] = await Promise.all([
      prisma.forecast.findMany({
        where: forecastWhere,
        skip,
        take,
        orderBy: { need_produce: query.sortOrder ?? "asc" },
        select: { fg_id: true },
      }),
      prisma.forecast.count({ where: forecastWhere }),
    ]);
    total = branchTotal;
    fgIds = forecastPage.map((p) => p.fg_id);
  } else if (query.status) {
    const forecastWhere: Prisma.ForecastWhereInput = {
      year: anchorYear,
      month: anchorMonth,
      status: query.status,
      fg: fgWhere,
    };
    const [forecastPage, branchTotal] = await Promise.all([
      prisma.forecast.findMany({
        where: forecastWhere,
        skip,
        take,
        orderBy: { fg: { code: query.sortOrder ?? "asc" } },
        select: { fg_id: true },
      }),
      prisma.forecast.count({ where: forecastWhere }),
    ]);
    total = branchTotal;
    fgIds = forecastPage.map((p) => p.fg_id);
  } else {
    const [fgPage, branchTotal] = await Promise.all([
      prisma.finishGood.findMany({
        where: fgWhere,
        skip,
        take,
        orderBy: { code: query.sortOrder ?? "asc" },
        select: { id: true },
      }),
      prisma.finishGood.count({ where: fgWhere }),
    ]);
    total = branchTotal;
    fgIds = fgPage.map((p) => p.id);
  }

  // fg_id IN (...) doesn't preserve order — rebuild it from fgIds, which
  // already reflects the DB-determined sort for whichever branch ran above.
  const fgs = await prisma.finishGood.findMany({
    where: { id: { in: fgIds } },
    select: { ...FG_SELECT },
  });
  const fgById = new Map(fgs.map((f) => [f.id, f]));
  const orderedFgs = fgIds
    .map((id) => fgById.get(id))
    .filter((f): f is SelectedFG => f !== undefined);

  const [forecasts, safetyStocks, currentStockRows] = await Promise.all([
    prisma.forecast.findMany({
      where: {
        fg_id: { in: fgIds },
        ...(query.status && { status: query.status }),
        OR: monthsWindow.map((m) => ({ year: m.year, month: m.month })),
      },
    }),
    prisma.fGSafetyStock.findMany({
      where: { fg_id: { in: fgIds }, month: anchorMonth, year: anchorYear },
    }),
    prisma.fGStock.groupBy({
      by: ["fg_id"],
      _sum: { qty: true },
      where: {
        fg_id: { in: fgIds },
        period_month: monthDate(anchorYear, anchorMonth),
      },
    }),
  ]);

  const forecastsByFg = new Map<string, typeof forecasts>();
  for (const f of forecasts) {
    const arr = forecastsByFg.get(f.fg_id) ?? [];
    arr.push(f);
    forecastsByFg.set(f.fg_id, arr);
  }
  const ssByFg = new Map(safetyStocks.map((s) => [s.fg_id, s]));
  const stockByFg = new Map(
    currentStockRows.map((r) => [r.fg_id, Number(r._sum.qty ?? 0)]),
  );

  const items: ResponseForecastDTO[] = orderedFgs.map((fg) =>
    buildForecastResponse(
      fg,
      monthsWindow,
      forecastsByFg.get(fg.id) ?? [],
      ssByFg.get(fg.id) ?? null,
      stockByFg.get(fg.id) ?? 0,
    ),
  );

  return { items, total, page, take, query };
};

type ForecastRow = Awaited<ReturnType<typeof prisma.forecast.findMany>>[number];
type SafetyStockRow = Awaited<
  ReturnType<typeof prisma.fGSafetyStock.findFirst>
>;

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
    // Read fidelity is non-negotiable: direct-final overrides cannot be
    // reconstructed from current ratios. A missing row has null final.
    const finalFc = f ? Number(f.final_forecast) : null;
    return {
      month: m.month,
      year: m.year,
      base_forecast: baseFc,
      final_forecast: finalFc,
      trend: f?.trend ?? "STABLE",
      status: f?.status ?? null,
      is_actionable: isActionable,
      additional_ratio: perMonthAddRatio,
      system_ratio: Number(f?.system_ratio ?? 0),
      safety_stock_ratio: ss ? Number(ss.safety_stock_ratio) : 0,
      add_ss_ratio: ss ? Number(ss.additional_ratio) : 0,
      model_used: f?.model_used ?? null,
      actual_sales: null,
    };
  });

  const totalForecast = monthly_data.reduce(
    (sum, m) => sum + (m.final_forecast ?? 0),
    0,
  );
  const safetyStockQty = ss ? Number(ss.safety_stock_quantity) : 0;

  return {
    fg_id: fg.id,
    fg_code: fg.code,
    fg_name: fg.name,
    z_value: Number(fg.forecast_param?.z_value ?? 1.65),
    lead_time: fg.forecast_param?.lead_time ?? 30,
    current_stock: currentStock,
    need_produce: ss ? Number(ss.need_produce) : 0,
    total_forecast: totalForecast,
    safety_stock: safetyStockQty,
    total_demand: totalForecast + safetyStockQty,
    monthly_data,
    safety_stock_summary: ss
      ? {
          safety_stock_quantity: Number(ss.safety_stock_quantity),
          safety_stock_ratio: Number(ss.safety_stock_ratio),
          mean_absolute_error: Number(ss.mean_absolute_error),
          last_updated: ss.updated_at,
        }
      : null,
  };
}

export const detail = async (
  fg_id: string,
  month: number,
  year: number,
  horizon = 12,
): Promise<ResponseForecastDTO> => {
  const fg = await prisma.finishGood.findUnique({
    where: { id: fg_id },
    select: { ...FG_SELECT },
  });
  if (!fg) throw new NotFoundError("FG tidak ditemukan / tidak aktif");

  const anchorForecast = await prisma.forecast.findFirst({
    where: { fg_id, month, year },
  });
  if (!anchorForecast)
    throw new NotFoundError("Forecast untuk periode ini belum di-run");

  const monthsWindow = Array.from({ length: horizon }, (_, i) =>
    shiftMonth(year, month, i),
  );
  const [forecasts, ss, currentStockRows] = await Promise.all([
    prisma.forecast.findMany({
      where: {
        fg_id,
        OR: monthsWindow.map((m) => ({ year: m.year, month: m.month })),
      },
    }),
    prisma.fGSafetyStock.findFirst({ where: { fg_id, month, year } }),
    prisma.fGStock.groupBy({
      by: ["fg_id"],
      _sum: { qty: true },
      where: { fg_id, period_month: monthDate(year, month) },
    }),
  ]);

  return buildForecastResponse(
    fg,
    monthsWindow,
    forecasts,
    ss,
    Number(currentStockRows[0]?._sum.qty ?? 0),
  );
};
```

- [ ] **Step 4: Continue immediately to Task 13 before type-checking or committing**

`ResponseForecastDTO` already requires `add_ss_ratio` and three
`sales_history` entries from Task 2. Task 6 and Task 13 therefore form one
atomic read-path batch: the intermediate Task 6 body is intentionally not
compiled or committed until Task 13 completes the required response fields.

---

### Task 13: BE — populate `add_ss_ratio` & `sales_history` (FE Reference-Alignment Addendum)

**REQUIRED SKILL:** `backend-service`, `backend-testing`

**Context:** Per the spec's 2026-07-27 addendum, the reference implementation's
list response carries `add_ss_ratio` (current FG's manual safety-ratio
add-on, used to pre-fill the safety-ratio dialog) and `history_3_months`
(actual sales for the 3 months before the anchor). Task 2 already locked both
required fields on `ResponseForecastSchema` in the
shared contract, including exactly three oldest-first history entries. This task
only populates those existing fields from the BE read path; it must not redefine
or extend the shared schema.

**Files:**

- Modify: `apps/api/src/modules/application/forecast/forecast.service.ts`
- Modify: `apps/api/src/test/forecast/forecast.service.test.ts`

- [ ] **Step 1: Write the failing BE service test**

Append to `apps/api/src/test/forecast/forecast.service.test.ts` (reuses
`createFg`/`createChannel`/`ACTOR`/`FG_PREFIX` from Task 5 and `run`/`detail`
from Tasks 5/6). Task 7 has not run yet, so set the safety-ratio fixture
directly through Prisma rather than calling `upsertSafetyRatio`:

```ts
describe("forecast.service — add_ss_ratio & sales_history", () => {
  test("detail() returns add_ss_ratio from FGSafetyStock and the 3 months before the anchor", async () => {
    const fg = await createFg("HIST1");
    const channel = await createChannel("HIST1");
    // Jan..Dec 2025, qty = 70 + i*5 → Oct=115, Nov=120, Dec=125
    for (let i = 0; i < 12; i++) {
      await prisma.fGIssuance.create({
        data: {
          fg_id: fg.id,
          channel_id: channel.id,
          year: 2025,
          month: i + 1,
          qty: 70 + i * 5,
          created_by: ACTOR,
        },
      });
    }
    await run(
      {
        fg_id: fg.id,
        start_month: 1,
        start_year: 2026,
        horizon: 1,
        model_used: "AUTO",
      },
      ACTOR,
    );
    await prisma.fGSafetyStock.update({
      where: { fg_id_month_year: { fg_id: fg.id, month: 1, year: 2026 } },
      data: { additional_ratio: 7 },
    });

    const result = await detail(fg.id, 1, 2026, 1);
    expect(result.add_ss_ratio).toBe(7);
    expect(result.sales_history).toEqual([
      { month: 10, year: 2025, actual_sales: 115 },
      { month: 11, year: 2025, actual_sales: 120 },
      { month: 12, year: 2025, actual_sales: 125 },
    ]);
  });

  test("add_ss_ratio defaults to 0 when no FGSafetyStock row exists yet", async () => {
    const fg = await createFg("HIST2");
    const channel = await createChannel("HIST2");
    for (let i = 0; i < 12; i++) {
      await prisma.fGIssuance.create({
        data: {
          fg_id: fg.id,
          channel_id: channel.id,
          year: 2025,
          month: i + 1,
          qty: 50,
          created_by: ACTOR,
        },
      });
    }
    await run(
      {
        fg_id: fg.id,
        start_month: 1,
        start_year: 2026,
        horizon: 1,
        model_used: "AUTO",
      },
      ACTOR,
    );
    // run() always creates a FGSafetyStock row too, so delete it to test the null-row path.
    await prisma.fGSafetyStock.deleteMany({ where: { fg_id: fg.id } });

    const result = await detail(fg.id, 1, 2026, 1);
    expect(result.add_ss_ratio).toBe(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/api && bun test src/test/forecast/forecast.service.test.ts`
Expected: FAIL — `result.add_ss_ratio` is `undefined`, `result.sales_history` is `undefined`.

- [ ] **Step 3: Implement — populate the existing contract in `buildForecastResponse`, `get()`, `detail()`**

In `forecast.service.ts`, change `buildForecastResponse`'s signature and body
from (Task 6):

```ts
function buildForecastResponse(
    fg: SelectedFG,
    monthsWindow: { month: number; year: number }[],
    fgForecasts: ForecastRow[],
    ss: SafetyStockRow,
    currentStock: number,
): ResponseForecastDTO {
```

to:

```ts
function buildForecastResponse(
    fg: SelectedFG,
    monthsWindow: { month: number; year: number }[],
    fgForecasts: ForecastRow[],
    ss: SafetyStockRow,
    currentStock: number,
    salesHistory: { month: number; year: number; actual_sales: number }[],
): ResponseForecastDTO {
```

and add `add_ss_ratio`/`sales_history` to the returned object — change:

```ts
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
```

to:

```ts
    return {
        fg_id: fg.id, fg_code: fg.code, fg_name: fg.name,
        z_value: Number(fg.forecast_param?.z_value ?? 1.65),
        lead_time: fg.forecast_param?.lead_time ?? 30,
        current_stock: currentStock,
        need_produce: ss ? Number(ss.need_produce) : 0,
        total_forecast: totalForecast,
        safety_stock: safetyStockQty,
        total_demand: totalForecast + safetyStockQty,
        add_ss_ratio: ss ? Number(ss.additional_ratio) : 0,
        sales_history: salesHistory,
        monthly_data,
```

Add a small helper next to `shiftMonth` (top of the file, Task 5):

```ts
/** The 3 (year, month) periods immediately before the anchor period, oldest first. */
const salesHistoryPeriods = (anchorYear: number, anchorMonth: number) =>
  Array.from({ length: 3 }, (_, i) =>
    shiftMonth(anchorYear, anchorMonth, -3 + i),
  );
```

In `get()`, add a fourth query to the existing `Promise.all` — change:

```ts
const [forecasts, safetyStocks, currentStockRows] = await Promise.all([
  prisma.forecast.findMany({
    where: {
      fg_id: { in: fgIds },
      ...(query.status && { status: query.status }),
      OR: monthsWindow.map((m) => ({ year: m.year, month: m.month })),
    },
  }),
  prisma.fGSafetyStock.findMany({
    where: { fg_id: { in: fgIds }, month: anchorMonth, year: anchorYear },
  }),
  prisma.fGStock.groupBy({
    by: ["fg_id"],
    _sum: { qty: true },
    where: {
      fg_id: { in: fgIds },
      period_month: monthDate(anchorYear, anchorMonth),
    },
  }),
]);
```

to:

```ts
const histPeriods = salesHistoryPeriods(anchorYear, anchorMonth);
const [forecasts, safetyStocks, currentStockRows, issuanceHistoryRows] =
  await Promise.all([
    prisma.forecast.findMany({
      where: {
        fg_id: { in: fgIds },
        ...(query.status && { status: query.status }),
        OR: monthsWindow.map((m) => ({ year: m.year, month: m.month })),
      },
    }),
    prisma.fGSafetyStock.findMany({
      where: { fg_id: { in: fgIds }, month: anchorMonth, year: anchorYear },
    }),
    prisma.fGStock.groupBy({
      by: ["fg_id"],
      _sum: { qty: true },
      where: {
        fg_id: { in: fgIds },
        period_month: monthDate(anchorYear, anchorMonth),
      },
    }),
    prisma.fGIssuance.groupBy({
      by: ["fg_id", "year", "month"],
      _sum: { qty: true },
      where: {
        fg_id: { in: fgIds },
        OR: histPeriods.map((p) => ({ year: p.year, month: p.month })),
      },
    }),
  ]);
const issuanceHistoryMap = new Map<string, number>();
for (const row of issuanceHistoryRows) {
  issuanceHistoryMap.set(
    `${row.fg_id}|${row.year}|${row.month}`,
    Number(row._sum.qty ?? 0),
  );
}
const salesHistoryByFg = (fgId: string) =>
  histPeriods.map((p) => ({
    month: p.month,
    year: p.year,
    actual_sales: issuanceHistoryMap.get(`${fgId}|${p.year}|${p.month}`) ?? 0,
  }));
```

Change the `items` build call — from:

```ts
const items: ResponseForecastDTO[] = orderedFgs.map((fg) =>
  buildForecastResponse(
    fg,
    monthsWindow,
    forecastsByFg.get(fg.id) ?? [],
    ssByFg.get(fg.id) ?? null,
    stockByFg.get(fg.id) ?? 0,
  ),
);
```

to:

```ts
const items: ResponseForecastDTO[] = orderedFgs.map((fg) =>
  buildForecastResponse(
    fg,
    monthsWindow,
    forecastsByFg.get(fg.id) ?? [],
    ssByFg.get(fg.id) ?? null,
    stockByFg.get(fg.id) ?? 0,
    salesHistoryByFg(fg.id),
  ),
);
```

In `detail()`, add the same groupBy — change:

```ts
const monthsWindow = Array.from({ length: horizon }, (_, i) =>
  shiftMonth(year, month, i),
);
const [forecasts, ss, currentStockRows] = await Promise.all([
  prisma.forecast.findMany({
    where: {
      fg_id,
      OR: monthsWindow.map((m) => ({ year: m.year, month: m.month })),
    },
  }),
  prisma.fGSafetyStock.findFirst({ where: { fg_id, month, year } }),
  prisma.fGStock.groupBy({
    by: ["fg_id"],
    _sum: { qty: true },
    where: { fg_id, period_month: monthDate(year, month) },
  }),
]);

return buildForecastResponse(
  fg,
  monthsWindow,
  forecasts,
  ss,
  Number(currentStockRows[0]?._sum.qty ?? 0),
);
```

to:

```ts
const monthsWindow = Array.from({ length: horizon }, (_, i) =>
  shiftMonth(year, month, i),
);
const histPeriods = salesHistoryPeriods(year, month);
const [forecasts, ss, currentStockRows, issuanceHistoryRows] =
  await Promise.all([
    prisma.forecast.findMany({
      where: {
        fg_id,
        OR: monthsWindow.map((m) => ({ year: m.year, month: m.month })),
      },
    }),
    prisma.fGSafetyStock.findFirst({ where: { fg_id, month, year } }),
    prisma.fGStock.groupBy({
      by: ["fg_id"],
      _sum: { qty: true },
      where: { fg_id, period_month: monthDate(year, month) },
    }),
    prisma.fGIssuance.groupBy({
      by: ["year", "month"],
      _sum: { qty: true },
      where: {
        fg_id,
        OR: histPeriods.map((p) => ({ year: p.year, month: p.month })),
      },
    }),
  ]);
const issuanceHistoryMap = new Map<string, number>();
for (const row of issuanceHistoryRows) {
  issuanceHistoryMap.set(`${row.year}|${row.month}`, Number(row._sum.qty ?? 0));
}
const salesHistory = histPeriods.map((p) => ({
  month: p.month,
  year: p.year,
  actual_sales: issuanceHistoryMap.get(`${p.year}|${p.month}`) ?? 0,
}));

return buildForecastResponse(
  fg,
  monthsWindow,
  forecasts,
  ss,
  Number(currentStockRows[0]?._sum.qty ?? 0),
  salesHistory,
);
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd apps/api && bun test src/test/forecast/forecast.service.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/forecast/forecast.service.ts apps/api/src/test/forecast/forecast.service.test.ts
git commit -m "feat(forecast): expose add_ss_ratio + sales_history in response

Reference-alignment addendum — unblocks the FE safety-ratio edit dialog
(Task 18d) and sales-history columns (Task 18c). This commit closes the atomic
Task 6/13 read-path batch against the contract already established in Task 2."
```

---

### Task 7: BE Service — manual override, finalize, delete, reset

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`

**Historical scaffold:** the snippets in Task 7 and Task 7c explain the API
surface and direct-final regression, but must not be committed independently.
Task 7d below replaces their mutation implementation with the executable
locking/ownership contract. Execute 7, 7c, and 7d as one atomic batch and use
7d wherever an earlier snippet conflicts.

**Files:**

- Modify: `apps/api/src/modules/application/forecast/forecast.service.ts`
- Modify: `apps/api/src/test/forecast/forecast.service.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
// append to apps/api/src/test/forecast/forecast.service.test.ts
import {
  updateManual,
  finalize,
  resetByFg,
} from "../../modules/application/forecast/forecast.service.js";

const forecastFor = (year: number, month: number) =>
  new Date(Date.UTC(year, month - 1, 1));

describe("forecast.service.updateManual", () => {
  test("throws ConflictError when the target period is FINALIZED", async () => {
    const fg = await createFg("MU1");
    await prisma.forecast.create({
      data: {
        fg_id: fg.id,
        month: 1,
        year: 2026,
        status: "FINALIZED",
        is_actionable: true,
        base_forecast: 100,
        final_forecast: 100,
        forecast_for: forecastFor(2026, 1),
        generated_in: new Date(),
      },
    });
    await expect(
      updateManual(
        { fg_id: fg.id, month: 1, year: 2026, additional_ratio: 5 },
        ACTOR,
      ),
    ).rejects.toThrow("sudah di-finalize");
  });

  test("throws NotFoundError when no row exists for the period", async () => {
    const fg = await createFg("MU2");
    await expect(
      updateManual(
        { fg_id: fg.id, month: 1, year: 2026, additional_ratio: 5 },
        ACTOR,
      ),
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
          fg_id: fg.id,
          month: 5,
          year: 2026,
          status: "DRAFT",
          base_forecast: 10,
          final_forecast: 10,
          forecast_for: forecastFor(2026, 5),
          generated_in: new Date(),
        },
      });
    }
    const result = await finalize({ month: 5, year: 2026 }, ACTOR);
    expect(result.count).toBe(2);
    const rows = await prisma.forecast.findMany({
      where: { fg_id: { in: [fg1.id, fg2.id] } },
    });
    expect(rows.every((r) => r.status === "FINALIZED")).toBe(true);
    expect(rows.every((r) => r.updated_by === ACTOR)).toBe(true);
  });
});

describe("forecast.service.resetByFg", () => {
  test("deletes forecast + safety stock rows together via $transaction", async () => {
    const fg = await createFg("RST1");
    await prisma.forecast.create({
      data: {
        fg_id: fg.id,
        month: 6,
        year: 2026,
        base_forecast: 1,
        final_forecast: 1,
        forecast_for: forecastFor(2026, 6),
        generated_in: new Date(),
      },
    });
    await prisma.fGSafetyStock.create({
      data: {
        fg_id: fg.id,
        month: 6,
        year: 2026,
        mean_absolute_error: 0,
        safety_stock_quantity: 0,
        safety_stock_ratio: 0,
        z_value_used: 1.65,
      },
    });

    const result = await resetByFg(fg.id, ACTOR);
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

export const updateManual = async (
  body: Required<Pick<RequestForecastDTO, "fg_id" | "month" | "year">> &
    Pick<RequestForecastDTO, "final_forecast" | "additional_ratio">,
  actorEmail: string,
): Promise<ResponseForecastMutationDTO> => {
  const { fg_id, month, year, final_forecast, additional_ratio } = body;

  const existing = await prisma.forecast.findFirst({
    where: { fg_id, month, year },
  });
  if (!existing)
    throw new NotFoundError("Forecast untuk periode ini belum di-run");
  const ss = await prisma.fGSafetyStock.findFirst({
    where: { fg_id, month, year },
  });

  const resolvedBase = final_forecast ?? Number(existing.base_forecast);
  const resolvedRatio =
    additional_ratio ?? Number(existing.additional_ratio ?? 0);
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
        where: { fg_id, month, year, status: { not: "FINALIZED" } },
        data: {
          base_forecast: resolvedBase,
          final_forecast: resolvedFinal,
          additional_ratio: resolvedRatio,
          status: "ADJUSTED",
          trend: trend(resolvedFinal, resolvedBase),
          adjusted_at: new Date(),
          updated_by: actorEmail,
        },
      });
      if (result.count === 0)
        throw new ConflictError(
          `Periode ${month}/${year} sudah di-finalize, reopen dulu`,
        );

      if (existing.is_actionable) {
        await tx.fGSafetyStock.upsert({
          where: { fg_id_month_year: { fg_id, month, year } },
          create: {
            fg_id,
            month,
            year,
            mean_absolute_error: 0,
            safety_stock_quantity: 0,
            safety_stock_ratio: 0,
            z_value_used: 1.65,
            additional_ratio: resolvedRatio,
            need_produce: 0,
          },
          update: { additional_ratio: resolvedRatio },
        });
      }
    });
  } catch (err) {
    if (err instanceof ConflictError) throw err;
    if (isPrismaUniqueError(err))
      throw new ConflictError(
        "Safety stock periode ini sedang diproses request lain, coba lagi",
      );
    throw err;
  }

  return { message: "Forecast berhasil diperbarui secara manual." };
};

export const upsertSafetyRatio = async (
  body: Required<
    Pick<RequestForecastDTO, "fg_id" | "month" | "year" | "add_ss_ratio">
  >,
  actorEmail: string,
): Promise<ResponseForecastMutationDTO> => {
  const { fg_id, month, year, add_ss_ratio } = body;

  const existing = await prisma.forecast.findFirst({
    where: { fg_id, month, year },
  });
  if (!existing)
    throw new NotFoundError("Forecast untuk periode ini belum di-run");
  const resolvedBase = Number(existing.base_forecast);

  // Same R003 reasoning as updateManual — safety-stock upsert + forecast
  // updateMany must be one atomic unit.
  try {
    await prisma.$transaction(async (tx) => {
      const ss = await tx.fGSafetyStock.upsert({
        where: { fg_id_month_year: { fg_id, month, year } },
        create: {
          fg_id,
          month,
          year,
          mean_absolute_error: 0,
          safety_stock_quantity: 0,
          safety_stock_ratio: 0,
          z_value_used: 1.65,
          additional_ratio: add_ss_ratio,
          need_produce: 0,
        },
        update: { additional_ratio: add_ss_ratio },
      });
      const ssRatio = Number(ss.safety_stock_ratio);
      const resolvedFinal = resolvedBase * (1 + (ssRatio + add_ss_ratio) / 100);

      const result = await tx.forecast.updateMany({
        where: { fg_id, month, year, status: { not: "FINALIZED" } },
        data: {
          additional_ratio: add_ss_ratio,
          final_forecast: resolvedFinal,
          status: "ADJUSTED",
          updated_by: actorEmail,
        },
      });
      if (result.count === 0)
        throw new ConflictError(
          `Periode ${month}/${year} sudah di-finalize, reopen dulu`,
        );
    });
  } catch (err) {
    if (err instanceof ConflictError) throw err;
    if (isPrismaUniqueError(err))
      throw new ConflictError(
        "Safety stock periode ini sedang diproses request lain, coba lagi",
      );
    throw err;
  }

  return { message: "Safety ratio berhasil diperbarui." };
};

export const finalize = async (
  data: Required<Pick<RequestForecastDTO, "month" | "year">>,
  actorEmail: string,
): Promise<ResponseForecastCountDTO> => {
  const result = await prisma.forecast.updateMany({
    where: {
      month: data.month,
      year: data.year,
      status: { in: ["DRAFT", "ADJUSTED"] },
    },
    data: { status: "FINALIZED", updated_by: actorEmail },
  });
  return { count: result.count };
};

export const deleteByPeriod = async (
  data: Required<Pick<QueryForecastDTO, "month" | "year">>,
  actorEmail: string,
): Promise<ResponseForecastResetDTO> => {
  void actorEmail; // Deletion audit is persisted by the controller's logActivity call.
  const [forecastResult, safetyStockResult] = await prisma.$transaction([
    prisma.forecast.deleteMany({
      where: { month: data.month, year: data.year },
    }),
    prisma.fGSafetyStock.deleteMany({
      where: { month: data.month, year: data.year },
    }),
  ]);
  return {
    forecast: forecastResult.count,
    safety_stock: safetyStockResult.count,
  };
};

export const resetByFg = async (
  fg_id: string,
  actorEmail: string,
): Promise<ResponseForecastResetDTO> => {
  void actorEmail; // Deletion audit is persisted by the controller's logActivity call.
  // Two mutations across two tables (R003) — batch $transaction form, no
  // branching needed between them.
  const [forecastResult, safetyStockResult] = await prisma.$transaction([
    prisma.forecast.deleteMany({ where: { fg_id } }),
    prisma.fGSafetyStock.deleteMany({ where: { fg_id } }),
  ]);
  return {
    forecast: forecastResult.count,
    safety_stock: safetyStockResult.count,
  };
};

export const getSettingResponse =
  async (): Promise<ResponseForecastSettingDTO> => {
    try {
      const setting = await prisma.forecastSetting.upsert({
        where: { id: 1 },
        create: { id: 1, use_lead_time: false },
        update: {},
      });
      return {
        use_lead_time: setting.use_lead_time,
        updated_by: setting.updated_by,
        updated_at: setting.updated_at,
      };
    } catch (err) {
      if (isPrismaUniqueError(err)) {
        // Lost a concurrent first-seed race — the row exists now, just re-read it.
        const setting = await prisma.forecastSetting.findUniqueOrThrow({
          where: { id: 1 },
        });
        return {
          use_lead_time: setting.use_lead_time,
          updated_by: setting.updated_by,
          updated_at: setting.updated_at,
        };
      }
      throw err;
    }
  };

export const updateSetting = async (
  body: RequestForecastSettingDTO,
  actorEmail: string,
): Promise<ResponseForecastSettingDTO> => {
  try {
    const setting = await prisma.forecastSetting.upsert({
      where: { id: 1 },
      create: {
        id: 1,
        use_lead_time: body.use_lead_time,
        updated_by: actorEmail,
      },
      update: { use_lead_time: body.use_lead_time, updated_by: actorEmail },
    });
    return {
      use_lead_time: setting.use_lead_time,
      updated_by: setting.updated_by,
      updated_at: setting.updated_at,
    };
  } catch (err) {
    if (isPrismaUniqueError(err)) {
      const setting = await prisma.forecastSetting.update({
        where: { id: 1 },
        data: { use_lead_time: body.use_lead_time, updated_by: actorEmail },
      });
      return {
        use_lead_time: setting.use_lead_time,
        updated_by: setting.updated_by,
        updated_at: setting.updated_at,
      };
    }
    throw err;
  }
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/api && bun test src/test/forecast/forecast.service.test.ts`
Expected: PASS.

- [ ] **Step 5: Continue immediately to Task 7d; do not type-check or commit**

Task 7's mutation body is a historical scaffold superseded by Task 7d. Leaving
a commit boundary here would permit the race-unsafe implementation to land.

---

### Task 7c: BE — fix `updateManual`'s mother-formula bug (FE Reference-Alignment Addendum)

**REQUIRED SKILL:** `backend-service`

**Context:** Per the spec addendum, `updateManual` (Task 7) treats a
submitted `final_forecast` as a new `base_forecast` and recomputes
`final = base × (1 + ratio/100)` on top of it — so a PIC submitting
`final_forecast: 120` against an existing `base_forecast: 100` and a 20%
total ratio silently saves `144`, not `120`. This is load-bearing for the
ported `AddRatioPopover` (Task 18c): its preview math
(`base_forecast × (1 + ratio/100)`) must match what actually gets
persisted, or the popover lies to the user. Note `AddRatioPopover` itself
only ever sends `additional_ratio` (never `final_forecast`) — this bug only
fires on the direct-`final_forecast` path, which stays supported for
non-ratio overrides but must store the value as-is instead of recomputing.

**Files:**

- Modify: `apps/api/src/modules/application/forecast/forecast.service.ts`
- Modify: `apps/api/src/test/forecast/forecast.service.test.ts`

- [ ] **Step 1: Write the failing test**

Append to the `describe("forecast.service.updateManual", ...)` block in
`apps/api/src/test/forecast/forecast.service.test.ts` (Task 7):

```ts
test("final_forecast sent directly is stored as-is, not recomputed against additional_ratio", async () => {
  const fg = await createFg("MU3");
  await prisma.forecast.create({
    data: {
      fg_id: fg.id,
      month: 1,
      year: 2026,
      status: "DRAFT",
      is_actionable: true,
      base_forecast: 100,
      final_forecast: 100,
      additional_ratio: 20,
      forecast_for: forecastFor(2026, 1),
      generated_in: new Date(),
    },
  });
  await updateManual(
    { fg_id: fg.id, month: 1, year: 2026, final_forecast: 120 },
    ACTOR,
  );
  const row = await prisma.forecast.findFirst({
    where: { fg_id: fg.id, month: 1, year: 2026 },
  });
  expect(Number(row?.final_forecast)).toBe(120);
  expect(Number(row?.base_forecast)).toBe(100); // untouched — only run() ever sets base_forecast
});

test("additional_ratio-only update still derives final_forecast from the unchanged base", async () => {
  const fg = await createFg("MU4");
  await prisma.forecast.create({
    data: {
      fg_id: fg.id,
      month: 1,
      year: 2026,
      status: "DRAFT",
      is_actionable: false,
      base_forecast: 100,
      final_forecast: 100,
      forecast_for: forecastFor(2026, 1),
      generated_in: new Date(),
    },
  });
  await updateManual(
    { fg_id: fg.id, month: 1, year: 2026, additional_ratio: 10 },
    ACTOR,
  );
  const row = await prisma.forecast.findFirst({
    where: { fg_id: fg.id, month: 1, year: 2026 },
  });
  expect(Number(row?.base_forecast)).toBe(100);
  expect(Number(row?.final_forecast)).toBe(110); // 100 * (1 + 10/100), non-actionable so no ss ratio term
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/api && bun test src/test/forecast/forecast.service.test.ts`
Expected: FAIL — first new test: `row.final_forecast` is `144`, not `120`.

- [ ] **Step 3: Fix `updateManual`**

In `forecast.service.ts`, change (from Task 7):

```ts
const resolvedBase = final_forecast ?? Number(existing.base_forecast);
const resolvedRatio =
  additional_ratio ?? Number(existing.additional_ratio ?? 0);
const ssRatio = ss ? Number(ss.safety_stock_ratio) : 0;
const resolvedFinal = existing.is_actionable
  ? resolvedBase * (1 + (ssRatio + resolvedRatio) / 100)
  : resolvedBase * (1 + resolvedRatio / 100);
```

to:

```ts
// base_forecast is engine-owned (Task 5's run()) — a manual call never
// overwrites it, whether the caller sends a ratio or a direct final value.
const baseForecast = Number(existing.base_forecast);
const resolvedRatio =
  additional_ratio ?? Number(existing.additional_ratio ?? 0);
const ssRatio = ss ? Number(ss.safety_stock_ratio) : 0;
const computedFinal = existing.is_actionable
  ? baseForecast * (1 + (ssRatio + resolvedRatio) / 100)
  : baseForecast * (1 + resolvedRatio / 100);
// A directly-submitted final_forecast IS the resolved value, not a new
// base to recompute from — the earlier version conflated the two, so
// submitting 120 against a 20%-ratio row silently saved 144.
const resolvedFinal = final_forecast ?? computedFinal;
```

Then update the two remaining `resolvedBase` references in the same
function's `tx.forecast.updateMany({ data: { base_forecast: resolvedBase, ... } })`
call — change `base_forecast: resolvedBase` to `base_forecast: baseForecast`.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/api && bun test src/test/forecast/forecast.service.test.ts`
Expected: PASS.

- [ ] **Step 5: Continue immediately to Task 7d; do not type-check or commit**

Task 7c is part of the same atomic service batch as Tasks 7 and 7d. Task 7d's
batch close is the only commit boundary.

---

### Task 7d: BE Service hardening — finalize locks, ownership, cleanup, races

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Depends on:** Tasks 5, 6+13, 7, and 7c. **Must complete before Task 8.**

**Files:**

- Modify: `apps/api/src/modules/application/forecast/forecast.service.ts`
- Modify: `apps/api/src/test/forecast/forecast.service.test.ts`

- [ ] **Step 1: Reuse Task 5's row lock and add period locking**

```ts
const lockForecastPeriod = async (
  tx: Prisma.TransactionClient,
  month: number,
  year: number,
): Promise<LockedForecastRow[]> => tx.$queryRaw<LockedForecastRow[]>`
    SELECT fg_id, month, year, status
    FROM forecasts
    WHERE month = ${month} AND year = ${year}
    ORDER BY fg_id, month, year
    FOR UPDATE
`;
```

Task 5 already defines `LockedForecastRow`, `lockForecastRow`, and
`lockExistingForecastTargets` because a committed `run()` must be race-safe on
its own. The bounded loop there is deliberate lock acquisition, not N+1
response loading. Every query is parameterized and runs through `tx`;
identifiers are fixed.

- [ ] **Step 2: Harden `run` and finalize**

Task 5 already calls `lockExistingForecastTargets(tx, batch)`, re-reads current
manual and added-safety ratios through `tx`, recomputes final values from the
locked state, and keeps `WHERE forecasts.status <> 'FINALIZED'`. Do not remove
that sequence while adding finalize locking. Build safety values only from
Forecast keys returned by `RETURNING`; therefore an existing finalized Forecast
never gets a safety create/update. Concurrent creators serialize on the unique
key. Finalize-on-empty remains `{ count: 0 }` and does not establish a durable
period lock; the run/finalize race fixture below must start with an existing row.

Replace finalize with:

```ts
export const finalize = async (
  data: Required<Pick<RequestForecastDTO, "month" | "year">>,
  actorEmail: string,
): Promise<ResponseForecastCountDTO> =>
  prisma.$transaction(async (tx) => {
    const locked = await lockForecastPeriod(tx, data.month, data.year);
    const mutableIds = locked
      .filter((row) => row.status === "DRAFT" || row.status === "ADJUSTED")
      .map((row) => ({ fg_id: row.fg_id, month: row.month, year: row.year }));
    if (mutableIds.length === 0) return { count: 0 };
    const result = await tx.forecast.updateMany({
      where: {
        month: data.month,
        year: data.year,
        status: { in: ["DRAFT", "ADJUSTED"] },
        fg_id: { in: mutableIds.map((row) => row.fg_id) },
      },
      data: { status: "FINALIZED", updated_by: actorEmail },
    });
    return { count: result.count };
  });
```

- [ ] **Step 3: Replace manual and safety mutations with independent ownership**

```ts
// Safety terms (safety + addSafety) only apply to the actionable (M1) row —
// mirrors the reference implementation and run()'s lockedBatch gate. A
// non-actionable row's final_forecast is manual-ratio only.
const calculatedFinal = (
  base: number,
  safety: number,
  addSafety: number,
  manual: number,
  isActionable: boolean,
): number =>
  isActionable
    ? base * (1 + (safety + addSafety + manual) / 100)
    : base * (1 + manual / 100);

export const updateManual = async (
  body: Required<Pick<RequestForecastDTO, "fg_id" | "month" | "year">> &
    Pick<RequestForecastDTO, "final_forecast" | "additional_ratio">,
  actorEmail: string,
): Promise<ResponseForecastMutationDTO> =>
  prisma.$transaction(async (tx) => {
    const locked = await lockForecastRow(tx, body.fg_id, body.month, body.year);
    if (!locked)
      throw new NotFoundError("Forecast untuk periode ini belum di-run");
    if (locked.status === "FINALIZED")
      throw new ConflictError(
        `Periode ${body.month}/${body.year} sudah di-finalize, reopen dulu`,
      );

    const forecast = await tx.forecast.findUniqueOrThrow({
      where: {
        fg_id_month_year: {
          fg_id: body.fg_id,
          month: body.month,
          year: body.year,
        },
      },
    });
    const ss = await tx.fGSafetyStock.findUnique({
      where: {
        fg_id_month_year: {
          fg_id: body.fg_id,
          month: body.month,
          year: body.year,
        },
      },
    });
    const direct = body.final_forecast;
    const manual =
      body.additional_ratio ?? Number(forecast.additional_ratio ?? 0);
    const final =
      direct ??
      calculatedFinal(
        Number(forecast.base_forecast),
        Number(ss?.safety_stock_ratio ?? 0),
        Number(ss?.additional_ratio ?? 0),
        manual,
        forecast.is_actionable,
      );
    await tx.forecast.update({
      where: { id: forecast.id },
      data: {
        ...(body.additional_ratio !== undefined
          ? { additional_ratio: manual }
          : {}),
        final_forecast: final,
        status: "ADJUSTED",
        adjusted_at: new Date(),
        updated_by: actorEmail,
      },
    });
    return { message: "Forecast berhasil diperbarui secara manual." };
  });

export const upsertSafetyRatio = async (
  body: Required<
    Pick<RequestForecastDTO, "fg_id" | "month" | "year" | "add_ss_ratio">
  >,
  actorEmail: string,
): Promise<ResponseForecastMutationDTO> =>
  prisma.$transaction(async (tx) => {
    const locked = await lockForecastRow(tx, body.fg_id, body.month, body.year);
    if (!locked)
      throw new NotFoundError("Forecast untuk periode ini belum di-run");
    const forecast = await tx.forecast.findUniqueOrThrow({
      where: {
        fg_id_month_year: {
          fg_id: body.fg_id,
          month: body.month,
          year: body.year,
        },
      },
    });
    const ss = await tx.fGSafetyStock.upsert({
      where: {
        fg_id_month_year: {
          fg_id: body.fg_id,
          month: body.month,
          year: body.year,
        },
      },
      create: {
        fg_id: body.fg_id,
        month: body.month,
        year: body.year,
        mean_absolute_error: 0,
        safety_stock_quantity: 0,
        safety_stock_ratio: 0,
        z_value_used: 1.65,
        additional_ratio: body.add_ss_ratio,
        need_produce: 0,
      },
      update: { additional_ratio: body.add_ss_ratio },
    });
    if (locked.status === "FINALIZED") {
      // Deliberately after the safety write: throwing proves transaction rollback.
      throw new ConflictError(
        `Periode ${body.month}/${body.year} sudah di-finalize, reopen dulu`,
      );
    }
    await tx.forecast.update({
      where: { id: forecast.id },
      data: {
        final_forecast: calculatedFinal(
          Number(forecast.base_forecast),
          Number(ss.safety_stock_ratio),
          Number(ss.additional_ratio),
          Number(forecast.additional_ratio ?? 0),
          forecast.is_actionable,
        ),
        status: "ADJUSTED",
        adjusted_at: new Date(),
        updated_by: actorEmail,
      },
    });
    return { message: "Safety ratio berhasil diperbarui." };
  });
```

Direct-final updates omit `base_forecast` and `additional_ratio`; manual-ratio
updates never write safety stock; safety updates never write
`Forecast.additional_ratio`. Neither mutation is itself restricted to the
actionable period — calling either against a non-actionable month is accepted
and still persists the ratio value (for later reference / audit) — but
`calculatedFinal`'s `isActionable` gate means the safety terms never enter
that row's `final_forecast` unless the target row is the actionable one.

> **Correction (post-Task-7d, reference alignment):** the original Task 7d
> `calculatedFinal` applied `safety + addSafety` unconditionally to every
> period. Cross-checking against the reference `PERFORMENCE` codebase and the
> shipped FE preview (`ManualOverrideCell`, actionable month only) showed this
> was wrong — `run()`'s own `lockedBatch` (Task 5, above) already gated safety
> terms to the actionable row, so `updateManual`/`upsertSafetyRatio` computing
> an ungated result was a formula mismatch: editing a non-actionable month
> could silently pull in a safety ratio `run()` never included for that month.
> The gate above is the corrected, currently-shipped behavior.

- [ ] **Step 4: Make both cleanup functions atomic and typed**

`deleteByPeriod` and `resetByFg` each return
`Promise<ResponseForecastResetDTO>` and delete Forecast plus FGSafetyStock in
one `$transaction`, returning exact `{ forecast, safety_stock }` counts. Tests
cover both tables, unaffected rows, and `{0,0}`. Do not add triggers or test-only
production callbacks. Representative rollback is proven by the safety mutation
above; cleanup functions use the same Prisma transaction primitive, while their
tests assert post-transaction state invariants. Both functions take
`actorEmail` as their final argument to obey the uniform mutating-service
contract. Because every affected row is deleted, they do not persist that value;
the controller records the actor and exact returned counts with `logActivity`.

The authoritative signatures in the completed Task 7/7c/7d batch are:

```ts
export const deleteByPeriod = async (
  data: Required<Pick<QueryForecastDTO, "month" | "year">>,
  actorEmail: string,
): Promise<ResponseForecastResetDTO> => {
  void actorEmail;
  // Atomic Forecast + FGSafetyStock deletion and exact counts.
};

export const resetByFg = async (
  fg_id: string,
  actorEmail: string,
): Promise<ResponseForecastResetDTO> => {
  void actorEmail;
  // Atomic Forecast + FGSafetyStock deletion and exact counts.
};
```

The explicit `void actorEmail` documents that the mandatory actor reaches the
service boundary but cannot be stored on deleted rows. Do not remove the
parameter or move `logActivity` into the service.

- [ ] **Step 5: Add real-DB concurrency and fidelity tests**

Use `Promise.allSettled` and assert these allowed outcomes plus final state:

```ts
const outcomes = await Promise.allSettled([
  updateManual({ fg_id, month, year, additional_ratio: 10 }, ACTOR),
  finalize({ month, year }, ACTOR),
]);
expect(outcomes[1]?.status).toBe("fulfilled");
if (outcomes[0]?.status === "rejected") {
  expect(outcomes[0].reason).toBeInstanceOf(ConflictError);
}
expect(
  (
    await prisma.forecast.findUniqueOrThrow({
      where: { fg_id_month_year: { fg_id, month, year } },
    })
  ).status,
).toBe("FINALIZED");
```

Add equivalent fixtures for run/finalize and safety/finalize. The run/finalize
calls both fulfill: if run locks first it persists before finalize; if finalize
locks first, guarded run reports the target as skipped with zero processed rows.
In both orders the final row is `FINALIZED` and no finalized value is
overwritten. Safety/finalize and manual/finalize allow the adjustment to fulfill
before finalize or reject with 409 after finalize. For two concurrent
adjustments, both fulfill after row-lock serialization and final state contains
both independent ratios. For concurrent first `getSettingResponse`, both
fulfill and exactly one `id=1` row exists. For safety/finalize, assert the safety
ratio is unchanged only when safety loses and rejects with 409; if safety commits
first, assert finalize preserves the new ratio. Add a separate deterministic
rollback test against an already `FINALIZED` row: `upsertSafetyRatio` writes
inside the transaction, throws the conflict, and the pre-request
`FGSafetyStock.additional_ratio` remains unchanged.

The run/finalize fixture must first create the mutable Forecast row. Add a
separate semantic boundary test: `finalize()` on an empty period returns
`{ count: 0 }`, and a later `run()` may create a `DRAFT` row because this design
has no durable period-lock record.

Add run/manual and run/safety races after seeding an existing mutable Forecast
row. Both calls may fulfill in either serialization order, but the final
persisted values must satisfy:

```ts
const forecast = await prisma.forecast.findUniqueOrThrow({
  where: { fg_id_month_year: { fg_id, month, year } },
});
const safety = await prisma.fGSafetyStock.findUniqueOrThrow({
  where: { fg_id_month_year: { fg_id, month, year } },
});
const expectedFinal =
  Number(forecast.base_forecast) *
  (1 +
    (Number(safety.safety_stock_ratio) +
      Number(safety.additional_ratio) +
      Number(forecast.additional_ratio ?? 0)) /
      100);
expect(Number(forecast.final_forecast)).toBeCloseTo(expectedFinal, 5);
```

Use `Promise.allSettled([run(request, ACTOR), updateManual({ fg_id, month, year,
additional_ratio: 11 }, ACTOR)])` for the first
case and `Promise.allSettled([run(request, ACTOR), upsertSafetyRatio(...)])` for
the second. Assert both results fulfill and assert the formula invariant above;
do not assert which request commits first. The run/manual race deliberately uses
the ratio path; direct-final updates bypass the Mother Formula and have separate
persisted-final fidelity coverage.

Add persisted-final fidelity tests: seed or mutate direct final to 137 while
base/ratios imply another value, then assert DB, `get`, and `detail` all return
137; repeat after manual-ratio and safety-ratio mutations. Add exact-anchor
tests for mixed eligible/ineligible (`processed_fg_count=1`,
`processed_record_count=horizon`, `skipped_fg_count=1`), all ineligible 400,
single ineligible 400, and January→December. Add channel-sum, missing-history
zero, horizon-independent three-period sales history, `need_produce` clamp and
actionability, lead-time on/off, finalize DRAFT+ADJUSTED count, and unrelated
row isolation.

At fixture boundaries, upsert the canonical singleton state
`{ id: 1, use_lead_time: false, updated_by: null }` before each test and restore
it after each test. Never let a lead-time or first-seed race test leak singleton
state into another case.

- [ ] **Step 6: Close the atomic service batch**

Run `cd apps/api && bunx tsc --noEmit -p .` and
`cd apps/api && bun test src/test/forecast/forecast.service.test.ts`.
Expected: PASS with no failures. Commit Tasks 7/7c/7d together; do not commit
the stale Task 7 implementation first.

```bash
git add apps/api/src/modules/application/forecast/forecast.service.ts apps/api/src/test/forecast/forecast.service.test.ts
git commit -m "feat(forecast): harden forecast mutations and concurrency"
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
  RequestForecastDTO,
  QueryForecastDTO,
  ParamForecastDTO,
  RequestForecastSettingDTO,
} from "./forecast.schema.js";
import type { RequestUser } from "../../../types/index.js";

export const runHandler = async (c: Context) => {
  const body = getValidated<
    Required<Pick<RequestForecastDTO, "start_month" | "start_year">> &
      Pick<RequestForecastDTO, "fg_id" | "horizon" | "model_used">
  >(c, "json");
  const actorEmail = (c.get("user") as RequestUser).email;
  const result = await forecastService.run(body, actorEmail);
  await logActivity(
    c,
    "CREATE",
    `Forecast Run: ${result.processed_fg_count} FG / ${result.processed_record_count} record untuk ${body.start_month}/${body.start_year}`,
  );
  return sendSuccess(c, result, 201);
};

export const listHandler = async (c: Context) => {
  const query = getValidated<QueryForecastDTO>(c, "query");
  return sendSuccess(c, await forecastService.get(query), 200);
};

export const detailHandler = async (c: Context) => {
  const { fg_id } = getValidated<ParamForecastDTO>(c, "param");
  const query = getValidated<
    Required<Pick<QueryForecastDTO, "month" | "year">> &
      Pick<QueryForecastDTO, "horizon">
  >(c, "query");
  const result = await forecastService.detail(
    fg_id,
    Number(query.month),
    Number(query.year),
    query.horizon === undefined ? 12 : Number(query.horizon),
  );
  return sendSuccess(c, result, 200);
};

export const manualUpdateHandler = async (c: Context) => {
  const body = getValidated<
    Required<Pick<RequestForecastDTO, "fg_id" | "month" | "year">> &
      Pick<RequestForecastDTO, "final_forecast" | "additional_ratio">
  >(c, "json");
  const actorEmail = (c.get("user") as RequestUser).email;
  const result = await forecastService.updateManual(body, actorEmail);
  await logActivity(
    c,
    "UPDATE",
    `Forecast Manual Update: FG ${body.fg_id} untuk ${body.month}/${body.year}`,
  );
  return sendSuccess(c, result, 200);
};

export const safetyRatioHandler = async (c: Context) => {
  const body = getValidated<
    Required<
      Pick<RequestForecastDTO, "fg_id" | "month" | "year" | "add_ss_ratio">
    >
  >(c, "json");
  const actorEmail = (c.get("user") as RequestUser).email;
  const result = await forecastService.upsertSafetyRatio(body, actorEmail);
  await logActivity(
    c,
    "UPDATE",
    `Forecast %SAFETY: FG ${body.fg_id} -> ${body.add_ss_ratio}%`,
  );
  return sendSuccess(c, result, 200);
};

export const finalizeHandler = async (c: Context) => {
  const body = getValidated<
    Required<Pick<RequestForecastDTO, "month" | "year">>
  >(c, "json");
  const actorEmail = (c.get("user") as RequestUser).email;
  const result = await forecastService.finalize(body, actorEmail);
  await logActivity(
    c,
    "UPDATE",
    `Forecast Finalize: ${result.count} record(s) untuk ${body.month}/${body.year}`,
  );
  return sendSuccess(c, result, 200);
};

export const deleteByPeriodHandler = async (c: Context) => {
  const query = getValidated<
    Required<Pick<QueryForecastDTO, "month" | "year">>
  >(c, "query");
  const actorEmail = (c.get("user") as RequestUser).email;
  const result = await forecastService.deleteByPeriod(query, actorEmail);
  await logActivity(
    c,
    "DELETE",
    `Forecast Delete Period: ${result.forecast} forecast, ${result.safety_stock} safety stock untuk ${query.month}/${query.year}`,
  );
  return sendSuccess(c, result, 200);
};

export const resetHandler = async (c: Context) => {
  const { fg_id } = getValidated<ParamForecastDTO>(c, "param");
  const actorEmail = (c.get("user") as RequestUser).email;
  const result = await forecastService.resetByFg(fg_id, actorEmail);
  await logActivity(
    c,
    "DELETE",
    `Forecast Reset FG: ${fg_id} — ${result.forecast} forecast, ${result.safety_stock} safety stock removed`,
  );
  return sendSuccess(c, result, 200);
};

export const getSettingHandler = async (c: Context) => {
  return sendSuccess(c, await forecastService.getSettingResponse(), 200);
};

export const updateSettingHandler = async (c: Context) => {
  const body = getValidated<RequestForecastSettingDTO>(c, "json");
  const actorEmail = (c.get("user") as RequestUser).email;
  const result = await forecastService.updateSetting(body, actorEmail);
  await logActivity(
    c,
    "UPDATE",
    `Forecast Setting: use_lead_time -> ${body.use_lead_time}`,
  );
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
  RequestForecastSchema,
  QueryForecastSchema,
  ParamForecastSchema,
  RequestForecastSettingSchema,
} from "./forecast.schema.js";
import {
  runHandler,
  listHandler,
  detailHandler,
  manualUpdateHandler,
  safetyRatioHandler,
  finalizeHandler,
  deleteByPeriodHandler,
  resetHandler,
  getSettingHandler,
  updateSettingHandler,
} from "./forecast.controller.js";
import type { RequestUser } from "../../../types/index.js";

const forecastRoute = new Hono<{ Variables: { user: RequestUser } }>();

const runForecastSchema = RequestForecastSchema.pick({
  fg_id: true,
  start_month: true,
  start_year: true,
  horizon: true,
  model_used: true,
}).required({ start_month: true, start_year: true });
const manualForecastSchema = RequestForecastSchema.pick({
  fg_id: true,
  month: true,
  year: true,
  final_forecast: true,
  additional_ratio: true,
})
  .required({ fg_id: true, month: true, year: true })
  .refine(
    (body) =>
      (body.final_forecast === undefined) !==
      (body.additional_ratio === undefined),
    { message: "Isi tepat satu dari final_forecast atau additional_ratio" },
  );
const safetyRatioSchema = RequestForecastSchema.pick({
  fg_id: true,
  month: true,
  year: true,
  add_ss_ratio: true,
}).required({ fg_id: true, month: true, year: true, add_ss_ratio: true });
const finalizeForecastSchema = RequestForecastSchema.pick({
  month: true,
  year: true,
}).required({ month: true, year: true });
const forecastPeriodQuerySchema = QueryForecastSchema.pick({
  month: true,
  year: true,
}).required({ month: true, year: true });
const forecastDetailQuerySchema = QueryForecastSchema.pick({
  month: true,
  year: true,
  horizon: true,
}).required({ month: true, year: true });

// Static paths — MUST come before /:fg_id
forecastRoute.get("/settings", requirePerm("forecast:read"), getSettingHandler);
forecastRoute.put(
  "/settings",
  requirePerm("forecast:settings"),
  validate("json", RequestForecastSettingSchema),
  updateSettingHandler,
);

forecastRoute.post(
  "/run",
  requirePerm("forecast:run"),
  validate("json", runForecastSchema),
  runHandler,
);
forecastRoute.patch(
  "/manual-update",
  requirePerm("forecast:adjust"),
  validate("json", manualForecastSchema),
  manualUpdateHandler,
);
forecastRoute.patch(
  "/safety-ratio",
  requirePerm("forecast:adjust"),
  validate("json", safetyRatioSchema),
  safetyRatioHandler,
);
forecastRoute.patch(
  "/finalize",
  requirePerm("forecast:finalize"),
  validate("json", finalizeForecastSchema),
  finalizeHandler,
);
forecastRoute.delete(
  "/period",
  requirePerm("forecast:finalize"),
  validate("query", forecastPeriodQuerySchema),
  deleteByPeriodHandler,
);
forecastRoute.delete(
  "/reset/:fg_id",
  requirePerm("forecast:adjust"),
  validate("param", ParamForecastSchema),
  resetHandler,
);

forecastRoute.get(
  "/",
  requirePerm("forecast:read"),
  validate("query", QueryForecastSchema),
  listHandler,
);

// Parameterized routes last
forecastRoute.get(
  "/:fg_id",
  requirePerm("forecast:read"),
  validate("param", ParamForecastSchema),
  validate("query", forecastDetailQuerySchema),
  detailHandler,
);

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

### Task 10: BE Testing — complete business, fidelity, rollback, and race matrix

**REQUIRED SKILL:** `backend-testing`

**Files:**

- Modify: `apps/api/src/test/forecast/forecast.service.test.ts`

- [ ] **Step 1: Write the additional tests**

```ts
// append to apps/api/src/test/forecast/forecast.service.test.ts
describe("forecast.service — Mother Formula", () => {
  test("final = base * (1 + (system safety + added safety + manual)/100)", async () => {
    const fg = await createFg("MF1", { z_value: 1.65, lead_time: 30 });
    const channel = await createChannel("MF1");
    const periods = Array.from({ length: 14 }, (_, i) => {
      const date = new Date(Date.UTC(2026, 1 - 13 + i, 1));
      return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
    });
    for (const [i, period] of periods.entries()) {
      await prisma.fGIssuance.create({
        data: {
          fg_id: fg.id,
          channel_id: channel.id,
          year: period.year,
          month: period.month,
          qty: 100 + i,
          created_by: ACTOR,
        },
      });
    }

    await run(
      {
        fg_id: fg.id,
        start_month: 3,
        start_year: 2026,
        horizon: 1,
        model_used: "SIMPLE_MOVING_AVERAGE",
      },
      ACTOR,
    );

    const row = await prisma.forecast.findFirstOrThrow({
      where: { fg_id: fg.id, month: 3, year: 2026 },
    });
    const ss = await prisma.fGSafetyStock.findFirstOrThrow({
      where: { fg_id: fg.id },
    });
    await prisma.fGSafetyStock.update({
      where: { fg_id_month_year: { fg_id: fg.id, month: 3, year: 2026 } },
      data: { additional_ratio: 7 },
    });
    await updateManual(
      { fg_id: fg.id, month: 3, year: 2026, additional_ratio: 5 },
      ACTOR,
    );
    const persisted = await prisma.forecast.findUniqueOrThrow({
      where: { fg_id_month_year: { fg_id: fg.id, month: 3, year: 2026 } },
    });
    const expectedFinal =
      Number(persisted.base_forecast) *
      (1 + (Number(ss.safety_stock_ratio) + 7 + 5) / 100);
    expect(Number(persisted.final_forecast)).toBeCloseTo(expectedFinal, 5);
  });
});

describe("forecast.service — lead_time toggle", () => {
  test("use_lead_time=false makes the lead_time factor 1 (ss_qty = z * mae)", async () => {
    await prisma.forecastSetting.upsert({
      where: { id: 1 },
      create: { id: 1, use_lead_time: false },
      update: { use_lead_time: false },
    });
    const fg = await createFg("LT1", { z_value: 2, lead_time: 60 });
    const channel = await createChannel("LT1");
    // Non-flat series so mean_absolute_error isn't trivially zero.
    for (let i = 0; i < 3; i++) {
      await prisma.fGIssuance.create({
        data: {
          fg_id: fg.id,
          channel_id: channel.id,
          year: 2025,
          month: i + 10,
          qty: 50 + i * 10,
          created_by: ACTOR,
        },
      });
    }

    await run(
      {
        fg_id: fg.id,
        start_month: 1,
        start_year: 2026,
        horizon: 1,
        model_used: "SIMPLE_MOVING_AVERAGE",
      },
      ACTOR,
    );

    const ss = await prisma.fGSafetyStock.findFirstOrThrow({
      where: { fg_id: fg.id },
    });
    // lead_time factor = 1 → ss_qty = z_value * mae exactly, no sqrt(lead_time/30) term.
    expect(Number(ss.safety_stock_quantity)).toBeCloseTo(
      2 * Number(ss.mean_absolute_error),
      5,
    );
  });
});
```

- [ ] **Step 2: Run the full service test file**

Run: `cd apps/api && bun test src/test/forecast/forecast.service.test.ts`
Expected: PASS with no failures. Task 7d supplies the complete named matrix:
exact-anchor mixed/all/single/year-boundary counts; multi-channel history;
missing-zero/horizon-independent sales history in list/detail; persisted-final
fidelity; ratio ownership; need-produce clamp/actionability; lead time on/off;
finalize DRAFT+ADJUSTED count; unrelated isolation; cleanup counts/zero rows;
representative rollback; and seven real-DB concurrency scenarios. Do not replace
these with structural assertions or mocks.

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

Use separate `FC-ROUTE-` / `FC_ROUTE_` fixture prefixes, clean them in FK
order, and restore `ForecastSetting(id=1)` in `beforeEach` and `afterEach`.
Service tests retain `FC-SVC-` / `FC_SVC_`; the two suites must not delete each
other's rows. Preload requires a real `DATABASE_URL`, real PostgreSQL, and real
Redis. Do not import `mock.module`; `ARCH_ONLY=1` is not valid for this suite.

`signTestToken` does not exist anywhere in this codebase (verified: `grep -rn "signTestToken" apps/api/src` returns nothing) — the real, established pattern (`apps/api/src/test/suppliers/supplier.routes.test.ts`) mints tokens directly via `encryptAccess({ sub, role, perms, is_system, email })` from `../../lib/paseto.js`, in a `beforeAll`.

```ts
// apps/api/src/test/forecast/forecast.routes.test.ts
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../setup.js";
import {
  ResponseForecastSchema,
  ResponseForecastRunSchema,
  ResponseForecastMutationSchema,
  ResponseForecastCountSchema,
  ResponseForecastResetSchema,
  ResponseForecastSettingSchema,
} from "@erp/shared/forecast/forecast.schema";

let superToken: string;
let noPermToken: string;
let readToken: string;
let runToken: string;
let adjustToken: string;
let finalizeToken: string;
let settingsToken: string;

const ROUTE_ACTOR_EMAIL = "forecast-route@test.local";
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({
  ...auth(t),
  "content-type": "application/json",
});

const endpointAuthCases = [
  {
    name: "run",
    path: "/api/app/forecast/run",
    method: "POST",
    body: { start_month: 1, start_year: 2026 },
    deniedToken: () => readToken,
  },
  {
    name: "list",
    path: "/api/app/forecast",
    method: "GET",
    deniedToken: () => noPermToken,
  },
  {
    name: "detail",
    path: "/api/app/forecast/11111111-1111-4111-8111-111111111111?month=1&year=2026",
    method: "GET",
    deniedToken: () => runToken,
  },
  {
    name: "manual update",
    path: "/api/app/forecast/manual-update",
    method: "PATCH",
    body: {
      fg_id: "11111111-1111-4111-8111-111111111111",
      month: 1,
      year: 2026,
      additional_ratio: 5,
    },
    deniedToken: () => readToken,
  },
  {
    name: "safety ratio",
    path: "/api/app/forecast/safety-ratio",
    method: "PATCH",
    body: {
      fg_id: "11111111-1111-4111-8111-111111111111",
      month: 1,
      year: 2026,
      add_ss_ratio: 5,
    },
    deniedToken: () => readToken,
  },
  {
    name: "finalize",
    path: "/api/app/forecast/finalize",
    method: "PATCH",
    body: { month: 1, year: 2026 },
    deniedToken: () => readToken,
  },
  {
    name: "delete period",
    path: "/api/app/forecast/period?month=1&year=2026",
    method: "DELETE",
    deniedToken: () => readToken,
  },
  {
    name: "reset FG",
    path: "/api/app/forecast/reset/11111111-1111-4111-8111-111111111111",
    method: "DELETE",
    deniedToken: () => readToken,
  },
  {
    name: "get settings",
    path: "/api/app/forecast/settings",
    method: "GET",
    deniedToken: () => noPermToken,
  },
  {
    name: "update settings",
    path: "/api/app/forecast/settings",
    method: "PUT",
    body: { use_lead_time: true },
    deniedToken: () => adjustToken,
  },
] as const;

async function cleanupRouteFixtures() {
  await prisma.loggingActivity.deleteMany({
    where: { email: ROUTE_ACTOR_EMAIL },
  });
  await prisma.forecast.deleteMany({
    where: { fg: { code: { startsWith: "FC-ROUTE-" } } },
  });
  await prisma.fGSafetyStock.deleteMany({
    where: { fg: { code: { startsWith: "FC-ROUTE-" } } },
  });
  await prisma.fGIssuance.deleteMany({
    where: { fg: { code: { startsWith: "FC-ROUTE-" } } },
  });
  await prisma.fGStock.deleteMany({
    where: { fg: { code: { startsWith: "FC-ROUTE-" } } },
  });
  await prisma.finishGoodForecastParam.deleteMany({
    where: { fg: { code: { startsWith: "FC-ROUTE-" } } },
  });
  await prisma.finishGood.deleteMany({
    where: { code: { startsWith: "FC-ROUTE-" } },
  });
  await prisma.issuanceChannel.deleteMany({
    where: { code: { startsWith: "FC_ROUTE_" } },
  });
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
  superToken = await encryptAccess({
    sub: TEST_SUPERADMIN_ID,
    role: "superadmin",
    perms: [],
    is_system: true,
    email: "superadmin@test.local",
  });
  noPermToken = await encryptAccess({
    sub: TEST_STAFF_ID,
    role: "staff",
    perms: [],
    is_system: false,
    email: ROUTE_ACTOR_EMAIL,
  });
  readToken = await encryptAccess({
    sub: TEST_STAFF_ID,
    role: "staff",
    perms: ["forecast:read"],
    is_system: false,
    email: ROUTE_ACTOR_EMAIL,
  });
  runToken = await encryptAccess({
    sub: TEST_STAFF_ID,
    role: "staff",
    perms: ["forecast:run"],
    is_system: false,
    email: ROUTE_ACTOR_EMAIL,
  });
  adjustToken = await encryptAccess({
    sub: TEST_STAFF_ID,
    role: "staff",
    perms: ["forecast:adjust"],
    is_system: false,
    email: ROUTE_ACTOR_EMAIL,
  });
  finalizeToken = await encryptAccess({
    sub: TEST_STAFF_ID,
    role: "staff",
    perms: ["forecast:finalize"],
    is_system: false,
    email: ROUTE_ACTOR_EMAIL,
  });
  settingsToken = await encryptAccess({
    sub: TEST_STAFF_ID,
    role: "staff",
    perms: ["forecast:settings"],
    is_system: false,
    email: ROUTE_ACTOR_EMAIL,
  });
});

describe("GET /api/app/forecast", () => {
  test("401 without a token", async () => {
    const res = await app.request("/api/app/forecast");
    expect(res.status).toBe(401);
  });

  test("403 for a staff account without forecast:read (is_system: false)", async () => {
    const res = await app.request("/api/app/forecast", {
      headers: auth(noPermToken),
    });
    expect(res.status).toBe(403);
  });

  test("200 for an account holding forecast:read", async () => {
    const res = await app.request("/api/app/forecast", {
      headers: auth(readToken),
    });
    expect(res.status).toBe(200);
  });

  test("200 for a superadmin (is_system bypass)", async () => {
    const res = await app.request("/api/app/forecast", {
      headers: auth(superToken),
    });
    expect(res.status).toBe(200);
  });
});

describe("POST /api/app/forecast/run", () => {
  test("403 without forecast:run", async () => {
    const res = await app.request("/api/app/forecast/run", {
      method: "POST",
      headers: json(readToken),
      body: JSON.stringify({ start_month: 1, start_year: 2026 }),
    });
    expect(res.status).toBe(403);
  });

  test("422 on invalid horizon", async () => {
    const res = await app.request("/api/app/forecast/run", {
      method: "POST",
      headers: json(runToken),
      body: JSON.stringify({ start_month: 1, start_year: 2026, horizon: 13 }),
    });
    expect(res.status).toBe(422);
  });
});

describe("PATCH /api/app/forecast/manual-update", () => {
  test("404 when no forecast exists for the period", async () => {
    const res = await app.request("/api/app/forecast/manual-update", {
      method: "PATCH",
      headers: json(adjustToken),
      body: JSON.stringify({
        fg_id: "11111111-1111-1111-1111-111111111111",
        month: 1,
        year: 2000,
        additional_ratio: 5,
      }),
    });
    expect(res.status).toBe(404);
  });
});

describe("PUT /api/app/forecast/settings", () => {
  test("403 without forecast:settings even with forecast:adjust", async () => {
    const res = await app.request("/api/app/forecast/settings", {
      method: "PUT",
      headers: json(adjustToken),
      body: JSON.stringify({ use_lead_time: true }),
    });
    expect(res.status).toBe(403);
  });
});

describe("forecast route authentication and authorization matrix", () => {
  for (const endpoint of endpointAuthCases) {
    test(`${endpoint.name}: 401 without a token`, async () => {
      const res = await app.request(endpoint.path, {
        method: endpoint.method,
        headers:
          "body" in endpoint
            ? { "content-type": "application/json" }
            : undefined,
        body: "body" in endpoint ? JSON.stringify(endpoint.body) : undefined,
      });
      expect(res.status).toBe(401);
    });

    test(`${endpoint.name}: 403 without its exact permission`, async () => {
      const res = await app.request(endpoint.path, {
        method: endpoint.method,
        headers:
          "body" in endpoint
            ? json(endpoint.deniedToken())
            : auth(endpoint.deniedToken()),
        body: "body" in endpoint ? JSON.stringify(endpoint.body) : undefined,
      });
      expect(res.status).toBe(403);
    });
  }

  test("system position bypasses permission checks with an empty permission list", async () => {
    const res = await app.request("/api/app/forecast", {
      headers: auth(superToken),
    });
    expect(res.status).toBe(200);
  });
});
```

Expand the executable route file to cover all ten endpoints, not only the
sample blocks above:

| Endpoint                        |                                              Happy status | Required negative coverage                                        |
| ------------------------------- | --------------------------------------------------------: | ----------------------------------------------------------------- |
| `POST /forecast/run`            |                                                       201 | 400 all-ineligible, 404 missing target FG, 422 body, 401, 403 run |
| `GET /forecast`                 |                                                       200 | 422 query, 401, 403 read                                          |
| `GET /forecast/:fg_id`          | 200; `?horizon=3` yields exactly 3 `monthly_data` entries | 404 missing, 422 param/query/horizon, 401, 403 read               |
| `PATCH /forecast/manual-update` |                                                       200 | 404 missing, 409 finalized, 422 exact-one, 401, 403 adjust        |
| `PATCH /forecast/safety-ratio`  |                                                       200 | 404 missing, 409 finalized, 422 body, 401, 403 adjust             |
| `PATCH /forecast/finalize`      |                                                       200 | 422 body, 401, 403 finalize                                       |
| `DELETE /forecast/period`       |                             200 `{forecast,safety_stock}` | 422 query, 401, 403 finalize                                      |
| `DELETE /forecast/reset/:fg_id` |                             200 `{forecast,safety_stock}` | 422 param, 401, 403 adjust                                        |
| `GET /forecast/settings`        |                                                       200 | 401, 403 read                                                     |
| `PUT /forecast/settings`        |                                                       200 | 422 body, 401, 403 settings                                       |

The table-driven authentication block above is mandatory, not illustrative:
every endpoint receives its own 401 and 403 assertion before validation or
business behavior is considered. All denied tokens use `TEST_STAFF_ID` with
`is_system:false` and deliberately hold either no permission or a different
forecast-family permission. Keep exactly one separate `is_system:true`,
`perms:[]` bypass test; do not give that token `ALL_PERMS`, because the test must
prove bypass rather than catalog enumeration. Permission-specific happy tokens
also use `is_system:false` and contain only the exact permission being tested.
Every happy case explicitly asserts `res.status`, parses `body.data` with
the matching canonical schema imported from `@erp/shared`, and verifies relevant
DB state. Use `ResponseForecastRunSchema`, `ResponseForecastSchema`,
`ResponseForecastMutationSchema`, `ResponseForecastCountSchema`,
`ResponseForecastResetSchema`, and `ResponseForecastSettingSchema`; do not
redeclare response interfaces in the route test. For list, assert the standard
`items`/`total`/`page`/`take`/`query` envelope and parse every item with
`ResponseForecastSchema`. Detail must request a non-default horizon and assert
the parsed `monthly_data.length`. Period-delete/reset response checks use
`ResponseForecastResetSchema` and assert both cleanup counts. Mutation happy
paths also query real `prisma.loggingActivity` rows and verify the actor email,
activity enum, and endpoint-specific description written by `logActivity`.
Scope those assertions and cleanup with `ROUTE_ACTOR_EMAIL`; never blanket-delete
the shared activity table. Do not mock `activity-logger.ts` and do not assume a queue because
`logActivity` writes directly to PostgreSQL.

- [ ] **Step 2: Run test to verify it passes**

Run: `cd apps/api && bun test src/test/forecast/forecast.routes.test.ts`
Expected: PASS with no failures across the full ten-endpoint matrix.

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

Invoke `backend-security-review` against `apps/api/src/modules/application/forecast/**`. Focus areas per the spec: typed parameterized row-lock SQL and bulk upsert (never string-interpolated), permission gating on all ten endpoints, and no forecast data exposure without `forecast:read`.

- [ ] **Step 2: Fix any findings inline, re-run affected tests**

Run: `cd apps/api && bun test src/test/forecast`
Expected: PASS after fixes (if any).

- [ ] **Step 3: Commit if changes were made**

```bash
git add apps/api/src/modules/application/forecast
git commit -m "fix(forecast): address backend-security-review findings"
```

---

### Task 13b: Database index verification with EXPLAIN ANALYZE

**REQUIRED SKILL:** `backend-database`

**Context:** Verify that PostgreSQL avoids inappropriate sequential scans and
avoidable sorts for every production-scale query pattern introduced by the
forecast module. Seed representative cardinality first; PostgreSQL may rationally
choose a sequential scan for a tiny table or low-selectivity predicate.

- [ ] **Step 1: Run EXPLAIN ANALYZE for each representative query**

Connect to the development database, replace the sample IDs/search values with
values from the representative seed dataset, and run all eight query shapes:

```sql
-- 1. Default list: code sort without Forecast-only predicates
EXPLAIN ANALYZE
SELECT id FROM "finish_goods"
WHERE deleted_at IS NULL
ORDER BY code ASC
LIMIT 25 OFFSET 0;

-- 2. Status-filtered code sort: Forecast-driven pagination joined to FG
EXPLAIN ANALYZE
SELECT f.fg_id
FROM "forecasts" f
JOIN "finish_goods" fg ON fg.id = f.fg_id
WHERE f.year = 2026 AND f.month = 1 AND f.status = 'DRAFT'
  AND fg.deleted_at IS NULL
ORDER BY fg.code ASC
LIMIT 25 OFFSET 0;

-- 3. Name contains search: GIN trigram eligibility
EXPLAIN ANALYZE
SELECT id FROM "finish_goods"
WHERE deleted_at IS NULL AND name ILIKE '%representative-fragment%'
LIMIT 25;

-- 4. Code prefix search: unique B-tree eligibility
EXPLAIN ANALYZE
SELECT id FROM "finish_goods"
WHERE deleted_at IS NULL AND code ILIKE 'FC-%'
ORDER BY code ASC
LIMIT 25;

-- 5. Need-produce sort without status
EXPLAIN ANALYZE
SELECT fg_id FROM "forecasts"
WHERE year = 2026 AND month = 1
ORDER BY need_produce DESC
LIMIT 25 OFFSET 0;

-- 6. Need-produce sort with status
EXPLAIN ANALYZE
SELECT fg_id FROM "forecasts"
WHERE year = 2026 AND month = 1 AND status = 'DRAFT'
ORDER BY need_produce DESC
LIMIT 25 OFFSET 0;

-- 7. Batch issuance history used by run()
EXPLAIN ANALYZE
SELECT fg_id, year, month, SUM(qty)
FROM "fg_issuances"
WHERE fg_id IN ('<seed-fg-uuid-1>', '<seed-fg-uuid-2>')
  AND year BETWEEN 2025 AND 2026
GROUP BY fg_id, year, month;

-- 8. Period stock aggregation used by list/run
EXPLAIN ANALYZE
SELECT fg_id, SUM(qty)
FROM "fg_stocks"
WHERE fg_id IN ('<seed-fg-uuid-1>', '<seed-fg-uuid-2>')
  AND period_month = DATE '2026-01-01'
GROUP BY fg_id;
```

- [ ] **Step 2: Review planner choices against production-scale evidence**

On representative production-scale data, indexed selective predicates should
show `Index Scan`, `Index Only Scan`, or `Bitmap Heap Scan` backed by an index.
Reject inappropriate large-table `Seq Scan` nodes and avoidable explicit sorts.
A sequential scan on a tiny table or a demonstrably low-selectivity predicate is
acceptable when documented with row count, selectivity, and planner cost.
`SET enable_seqscan = off` may supplement proof that an index is eligible, but
must never be the sole evidence for accepting an index design.

If a representative query shows an inappropriate scan or sort:

1. Check the index definitions match the WHERE/ORDER patterns (especially sort key order).
2. Add the missing `@@index` to `apps/api/prisma/schema.prisma` **only** if the query
   pattern genuinely can't use existing indexes and a new index would benefit the
   production workload.
3. Generate, review, deploy, and regenerate the Prisma client:

   ```bash
   cd apps/api
   bunx prisma migrate dev --create-only --name add_forecast_index_missing
   # Review the generated migration SQL before continuing.
   bunx prisma migrate deploy
   bunx prisma generate
   ```

4. Re-run every affected `EXPLAIN ANALYZE` case and retain the before/after
   planner evidence before committing.

- [ ] **Step 3: Commit if index changes were made**

```bash
git add apps/api/prisma/schema.prisma apps/api/prisma/migrations
git commit -m "fix(forecast): add missing index for forecast query pattern"
```

---

# FE Track (parallel to BE track from Task 2 onward)

### Task 14: FE Contract Imports

**REQUIRED SKILL:** `frontend-schema-dto`

**Files:** no local schema file. Every FE forecast file imports schemas/DTOs
directly from `@erp/shared/forecast/forecast.schema`; pagination imports
`PaginatedResponse` from `@erp/shared`.

- [ ] **Step 1: Verify no local mirror exists**

Run: `test ! -e apps/web/src/features/forecast/forecast.schema.ts`.

- [ ] **Step 2: Verify active imports**

Run a consistency search for `from "./forecast.schema"` and
`from "../forecast.schema"` under `apps/web/src/features/forecast`; expected:
no matches.

---

### Task 14b: FE — enforce direct shared imports (FE Reference-Alignment Addendum)

**REQUIRED SKILL:** `frontend-schema-dto`

**Context:** This is a verification gate, not a superseding implementation.
Task 14 already forbids the local mirror. Every FE file imports directly from
`@erp/shared/forecast/forecast.schema`; pagination comes from `@erp/shared`.

**Files:**

- Modify: `apps/web/src/features/forecast/forecast.service.ts`
- Modify: `apps/web/src/features/forecast/forecast.queries.ts`
- Modify: `apps/web/src/features/forecast/use.forecast.ts`

- [ ] **Step 1: Confirm the local re-export and its test do not exist**

- [ ] **Step 2: Fix imports in `forecast.service.ts`**

Use the Task 15 import block: all forecast DTOs come directly from
`@erp/shared/forecast/forecast.schema`, and `PaginatedResponse` comes from
`@erp/shared`. Do not import operation-specific DTO names.

- [ ] **Step 3: Fix imports in `forecast.queries.ts`**

```ts
import type { QueryForecastDTO } from "@erp/shared/forecast/forecast.schema";
```

- [ ] **Step 4: Fix imports in `use.forecast.ts`**

```ts
import type { QueryForecastDTO } from "@erp/shared/forecast/forecast.schema";
```

Consolidate all other forecast request/response DTOs into that direct shared
import; use inline `Pick<RequestForecastDTO, ...>` for endpoint variables.

- [ ] **Step 5: Type-check**

Run: `cd apps/web && bunx tsc --noEmit 2>&1 | rtk grep forecast`
Expected: no output. No active task intentionally leaves a local
`./forecast.schema` or `../forecast.schema` import.

- [ ] **Step 6: Commit**

```bash
git add -A apps/web/src/features/forecast
git commit -m "refactor(forecast): remove local schema re-export, import @erp/shared directly

frontend-sop-design-rules.md F005 (BLOCKING) forbids re-export-only local
schema files."
```

---

### Task 15: FE Service

**REQUIRED SKILL:** `frontend-service`

**Files:**

- Create: `apps/web/src/features/forecast/forecast.service.ts`
- Test: `apps/web/src/test/forecast/forecast.service.test.ts`

- [ ] **Step 1: Write failing service tests**

Mock `apiFetch` and cover every exported service function. Assert exact path,
HTTP method, body/query forwarding, return propagation, and unmodified
`ApiClientError` propagation. At minimum include `list`, `run`, both valid
manual-update variants, `upsertSafetyRatio`, `finalize`, `deleteByPeriod`,
`resetByFg`, `getSetting`, and `updateSetting`.

Add compile-time assertions for the manual-update variable contract:

```ts
if (false) {
  // @ts-expect-error exactly one override field is required
  const missingOverride: Parameters<typeof forecastService.manualUpdate>[0] = {
    fg_id: FG_ID,
    month: 1,
    year: 2026,
  };

  // @ts-expect-error final_forecast and additional_ratio are mutually exclusive
  const conflictingOverrides: Parameters<
    typeof forecastService.manualUpdate
  >[0] = {
    fg_id: FG_ID,
    month: 1,
    year: 2026,
    final_forecast: 100,
    additional_ratio: 5,
  };

  void missingOverride;
  void conflictingOverrides;
}
```

Representative endpoint tests:

```ts
it("routes safety ratio", async () => {
  apiFetchMock.mockResolvedValueOnce({ message: "updated" });
  await forecastService.upsertSafetyRatio({
    fg_id: FG_ID,
    month: 1,
    year: 2026,
    add_ss_ratio: 5,
  });
  expect(apiFetchMock).toHaveBeenCalledWith("/forecast/safety-ratio", {
    method: "PATCH",
    json: { fg_id: FG_ID, month: 1, year: 2026, add_ss_ratio: 5 },
  });
});

it("propagates ApiClientError without wrapping it", async () => {
  const error = new ApiClientError(409, "Periode sudah di-finalize");
  apiFetchMock.mockRejectedValueOnce(error);
  await expect(forecastService.finalize({ month: 1, year: 2026 })).rejects.toBe(
    error,
  );
});
```

- [ ] **Step 2: Run tests to verify the new cases fail**

Run: `cd apps/web && bunx vitest run src/test/forecast/forecast.service.test.ts`
Expected: FAIL because uncovered endpoint routing and the exactly-one manual
contract have not been implemented yet.

- [ ] **Step 3: Write the service**

```ts
// apps/web/src/features/forecast/forecast.service.ts
import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type {
  RequestForecastDTO,
  QueryForecastDTO,
  RequestForecastSettingDTO,
  ResponseForecastSettingDTO,
  ResponseForecastDTO,
  ResponseForecastRunDTO,
  ResponseForecastMutationDTO,
  ResponseForecastCountDTO,
  ResponseForecastResetDTO,
} from "@erp/shared/forecast/forecast.schema";

const BASE = "/forecast";

type QueryParams = Record<string, string | number | boolean | null | undefined>;
const toParams = (q: QueryForecastDTO = {}): QueryParams => ({
  search: q.search,
  status: q.status,
  sortBy: q.sortBy,
  sortOrder: q.sortOrder,
  page: q.page,
  take: q.take,
  horizon: q.horizon,
  start_month: q.start_month,
  start_year: q.start_year,
});

export const list = (
  params: QueryForecastDTO = {},
): Promise<PaginatedResponse<ResponseForecastDTO, QueryForecastDTO>> =>
  apiFetch(BASE, { searchParams: toParams(params) });

// No detail()/detail drawer in Fase 1 — spec's Frontend section never calls for
// a per-FG drill-down page, the list grid already surfaces every field. The
// BE route (GET /forecast/:fg_id) stays for API completeness / future use;
// nothing on the FE calls it, so no FE service wrapper for it either
// (frontend-dev-flow "No Dead Code" — caught during /frontend-dev-flow review).

export const run = (
  body: Required<Pick<RequestForecastDTO, "start_month" | "start_year">> &
    Pick<RequestForecastDTO, "fg_id" | "horizon" | "model_used">,
): Promise<ResponseForecastRunDTO> =>
  apiFetch(`${BASE}/run`, { method: "POST", json: body });

// Service returns { message } only, not the updated row (see forecast.service.ts
// updateManual/upsertSafetyRatio, Task 7) — the mutation hook must invalidate
// the list/detail query to see the new final_forecast, not read it off this response.
export const manualUpdate = (
  body: Required<Pick<RequestForecastDTO, "fg_id" | "month" | "year">> &
    (
      | {
          final_forecast: NonNullable<RequestForecastDTO["final_forecast"]>;
          additional_ratio?: never;
        }
      | {
          final_forecast?: never;
          additional_ratio: NonNullable<RequestForecastDTO["additional_ratio"]>;
        }
    ),
): Promise<ResponseForecastMutationDTO> =>
  apiFetch(`${BASE}/manual-update`, { method: "PATCH", json: body });

export const upsertSafetyRatio = (
  body: Required<
    Pick<RequestForecastDTO, "fg_id" | "month" | "year" | "add_ss_ratio">
  >,
): Promise<ResponseForecastMutationDTO> =>
  apiFetch(`${BASE}/safety-ratio`, { method: "PATCH", json: body });

export const finalize = (
  body: Required<Pick<RequestForecastDTO, "month" | "year">>,
): Promise<ResponseForecastCountDTO> =>
  apiFetch(`${BASE}/finalize`, { method: "PATCH", json: body });

export const deleteByPeriod = (
  params: Required<Pick<QueryForecastDTO, "month" | "year">>,
): Promise<ResponseForecastResetDTO> =>
  apiFetch(`${BASE}/period`, { method: "DELETE", searchParams: params });

export const resetByFg = (fg_id: string): Promise<ResponseForecastResetDTO> =>
  apiFetch(`${BASE}/reset/${fg_id}`, { method: "DELETE" });

export const getSetting = (): Promise<ResponseForecastSettingDTO> =>
  apiFetch(`${BASE}/settings`);

export const updateSetting = (
  body: RequestForecastSettingDTO,
): Promise<ResponseForecastSettingDTO> =>
  apiFetch(`${BASE}/settings`, { method: "PUT", json: body });
```

Keep this file transport-only: `apiFetch` forwards DTO values, unwraps the API
envelope, and propagates `ApiClientError`. Do not selectively call
`QueryForecastSchema.parse()` or endpoint-specific runtime parsers in only some
service functions. URL search validation belongs to the TanStack route,
form validation uses the shared schema at the form boundary, and backend route
validation remains authoritative for every HTTP request.

- [ ] **Step 4: Run service tests and type-check**

Run: `cd apps/web && bunx vitest run src/test/forecast/forecast.service.test.ts`
Expected: all forecast service tests pass.

Run: `cd apps/web && bunx tsc --noEmit`
Expected: no TypeScript errors.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/forecast/forecast.service.ts apps/web/src/test/forecast/forecast.service.test.ts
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
import type { QueryForecastDTO } from "@erp/shared/forecast/forecast.schema";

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
import {
  useQuery,
  useMutation,
  useQueryClient,
  skipToken,
} from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { forecastQueries } from "./forecast.queries";
import * as forecastService from "./forecast.service";
import type {
  RequestForecastDTO,
  QueryForecastDTO,
  RequestForecastSettingDTO,
  ResponseForecastSettingDTO,
  ResponseForecastRunDTO,
  ResponseForecastMutationDTO,
  ResponseForecastCountDTO,
  ResponseForecastResetDTO,
} from "@erp/shared/forecast/forecast.schema";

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
    (next: Partial<QueryForecastDTO>) =>
      navigate({ search: (prev) => ({ ...prev, ...next }) }),
    [navigate],
  );

  const [searchInput, setSearchInput] = useState(search.search ?? "");
  const debouncedSearch = useDebounce(searchInput, 500);
  useEffect(() => {
    patch({ search: debouncedSearch || undefined, page: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const queryParams: QueryForecastDTO = {
    ...search,
    search: search.search ?? undefined,
  };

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
  return useMutation<
    ResponseForecastRunDTO,
    ApiClientError,
    Required<Pick<RequestForecastDTO, "start_month" | "start_year">> &
      Pick<RequestForecastDTO, "fg_id" | "horizon" | "model_used">
  >({
    mutationKey: ["forecast", "run"],
    mutationFn: (body) => forecastService.run(body),
    onSuccess: (data) => {
      setNotif({
        title: "Run Forecast",
        message: `${data.processed_fg_count} FG diproses, ${data.processed_record_count} record tersimpan`,
      });
      invalidate();
    },
    onError: (err) =>
      setError({ message: err.message || "Gagal menjalankan forecast" }),
  });
}

export function useFormForecastManualUpdate() {
  const setNotif = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const invalidate = useInvalidateForecast();
  return useMutation<
    ResponseForecastMutationDTO,
    ApiClientError,
    Required<Pick<RequestForecastDTO, "fg_id" | "month" | "year">> &
      (
        | {
            final_forecast: NonNullable<RequestForecastDTO["final_forecast"]>;
            additional_ratio?: never;
          }
        | {
            final_forecast?: never;
            additional_ratio: NonNullable<
              RequestForecastDTO["additional_ratio"]
            >;
          }
      )
  >({
    mutationKey: ["forecast", "manual-update"],
    mutationFn: (body) => forecastService.manualUpdate(body),
    onSuccess: () => {
      setNotif({ title: "Manual Override", message: "Forecast diperbarui" });
      invalidate();
    },
    onError: (err) =>
      setError({ message: err.message || "Gagal memperbarui forecast" }),
  });
}

export function useFormForecastSafetyRatio() {
  const setNotif = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const invalidate = useInvalidateForecast();
  return useMutation<
    ResponseForecastMutationDTO,
    ApiClientError,
    Required<
      Pick<RequestForecastDTO, "fg_id" | "month" | "year" | "add_ss_ratio">
    >
  >({
    mutationKey: ["forecast", "safety-ratio"],
    mutationFn: (body) => forecastService.upsertSafetyRatio(body),
    onSuccess: () => {
      setNotif({ title: "%SAFETY", message: "Safety ratio diperbarui" });
      invalidate();
    },
    onError: (err) =>
      setError({ message: err.message || "Gagal memperbarui safety ratio" }),
  });
}

export function useActionFinalizeForecast() {
  const setNotif = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const invalidate = useInvalidateForecast();
  return useMutation<
    ResponseForecastCountDTO,
    ApiClientError,
    Required<Pick<RequestForecastDTO, "month" | "year">>
  >({
    mutationKey: ["forecast", "finalize"],
    mutationFn: (body) => forecastService.finalize(body),
    onSuccess: (data) => {
      setNotif({ title: "Finalize", message: `${data.count} periode di-lock` });
      invalidate();
    },
    onError: (err) =>
      setError({ message: err.message || "Gagal finalize periode" }),
  });
}

export function useActionDeleteForecastPeriod() {
  const setNotif = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const invalidate = useInvalidateForecast();
  return useMutation<
    ResponseForecastResetDTO,
    ApiClientError,
    Required<Pick<QueryForecastDTO, "month" | "year">>
  >({
    mutationKey: ["forecast", "delete-period"],
    mutationFn: (params) => forecastService.deleteByPeriod(params),
    onSuccess: (data) => {
      setNotif({
        title: "Hapus Periode",
        message: `${data.forecast} forecast dan ${data.safety_stock} safety stock dihapus`,
      });
      invalidate();
    },
    onError: (err) =>
      setError({ message: err.message || "Gagal menghapus periode" }),
  });
}

// forecastService.resetByFg existed with no hook wrapping it — an orphaned
// service function, same class of gap as the mutation hooks above having no
// onError. Added here so Task 19b's per-row Reset control has a hook to call.
export function useActionResetForecast() {
  const setNotif = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const invalidate = useInvalidateForecast();
  return useMutation<ResponseForecastResetDTO, ApiClientError, string>({
    mutationKey: ["forecast", "reset"],
    mutationFn: (fg_id) => forecastService.resetByFg(fg_id),
    onSuccess: () => {
      setNotif({
        title: "Reset Forecast",
        message: "Data forecast FG ini direset",
      });
      invalidate();
    },
    onError: (err) =>
      setError({ message: err.message || "Gagal reset forecast" }),
  });
}

export function useFormForecastSettings() {
  const setNotif = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const invalidate = useInvalidateForecast();
  return useMutation<
    ResponseForecastSettingDTO,
    ApiClientError,
    RequestForecastSettingDTO
  >({
    mutationKey: ["forecast", "settings"],
    mutationFn: (body) => forecastService.updateSetting(body),
    onSuccess: () => {
      setNotif({
        title: "Pengaturan Forecast",
        message: "Pengaturan disimpan",
      });
      invalidate();
    },
    onError: (err) =>
      setError({ message: err.message || "Gagal menyimpan pengaturan" }),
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

### Task 17b: FE — extend table state with horizon/period (FE Reference-Alignment Addendum)

**REQUIRED SKILL:** `frontend-query-hooks`

**Historical incremental step:** This records the first period/horizon extension.
Task 17c supersedes its implementation and testing instructions; do not commit
Task 17b independently when executing the final plan.

**Context:** `QueryForecastSchema` already has `horizon`/`start_month`/`start_year`
fields, but `useForecastTableState` (Task 17) never exposes a way to set
them — the reference's toolbar Period + Horizon `Select`s have nothing to
bind to. This task extends the hook the same way `setPage` already works:
read from `useSearch`, write via `navigate`, defaulting to the current
month/year and horizon 12 when absent from the URL.

**Files:**

- Modify: `apps/web/src/features/forecast/use.forecast.ts`

- [ ] **Step 1: Defer implementation to the final Query Hooks task**

Do not use component mocks as a substitute for hook coverage. Task 17c adds the
dedicated failing hook tests and implements period/horizon together with the
complete URL-state contract.

- [ ] **Step 2: Extend `useForecastTableState`**

Change (from Task 17, as already implemented in the current working tree —
`ROUTE_ID`/`ROUTE_PATH` constants, not the `FORECAST_ROUTE_ID` name Task
17's own snippet used):

```ts
export function useForecastTableState() {
  const navigate = useNavigate({ from: ROUTE_PATH });
  const search = useSearch({ from: ROUTE_ID });

  const [searchInput, setSearchInput] = useState(search.search ?? "");
  const debouncedSearch = useDebounce(searchInput, 500);
  useEffect(() => {
    navigate({
      from: ROUTE_PATH,
      search: (prev) => ({
        ...prev,
        search: debouncedSearch || undefined,
        page: 1,
      }),
    });
  }, [debouncedSearch, navigate]);

  return {
    search: searchInput,
    setSearch: setSearchInput,
    queryParams: search,
    setPage: (p: number) =>
      navigate({ from: ROUTE_PATH, search: (prev) => ({ ...prev, page: p }) }),
  };
}
```

to:

```ts
export function useForecastTableState() {
  const navigate = useNavigate({ from: ROUTE_PATH });
  const search = useSearch({ from: ROUTE_ID });

  const [searchInput, setSearchInput] = useState(search.search ?? "");
  const debouncedSearch = useDebounce(searchInput, 500);
  useEffect(() => {
    navigate({
      from: ROUTE_PATH,
      search: (prev) => ({
        ...prev,
        search: debouncedSearch || undefined,
        page: 1,
      }),
    });
  }, [debouncedSearch, navigate]);

  const now = new Date();
  const horizon = search.horizon ?? 12;
  const start_month = search.start_month ?? now.getMonth() + 1;
  const start_year = search.start_year ?? now.getFullYear();

  const setHorizon = (value: number) =>
    navigate({
      from: ROUTE_PATH,
      search: (prev) => ({ ...prev, horizon: value, page: 1 }),
    });

  const setStartPeriod = (month: number, year: number) =>
    navigate({
      from: ROUTE_PATH,
      search: (prev) => ({
        ...prev,
        start_month: month,
        start_year: year,
        page: 1,
      }),
    });

  return {
    search: searchInput,
    setSearch: setSearchInput,
    queryParams: { ...search, horizon, start_month, start_year },
    horizon,
    setHorizon,
    start_month,
    start_year,
    setStartPeriod,
    setPage: (p: number) =>
      navigate({ from: ROUTE_PATH, search: (prev) => ({ ...prev, page: p }) }),
  };
}
```

- [ ] **Step 3: Type-check**

Run: `cd apps/web && bunx tsc --noEmit 2>&1 | rtk grep use.forecast`
Expected: no output.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/features/forecast/use.forecast.ts
git commit -m "feat(forecast): expose horizon/period setters on table state

Closes the dead-query-param gap — QueryForecastSchema already carried
horizon/start_month/start_year but nothing on the FE could set them."
```

---

### Task 17c: FE Query Hooks — SOP hardening and dedicated tests

**REQUIRED SKILL:** `frontend-query-hooks`, `frontend-testing`, `frontend-type-safety`

**Supersedes:** conflicting implementation details in Tasks 16, 17, and 17b.
The earlier snippets default period/horizon only inside the component hook,
which gives the loader and component different query keys and causes a second
fetch after hydration. They also navigate on the debounce effect's initial
emission, resetting a deep-linked page to 1, expose no setters for status/sort/
page-size, omit the required Query-wrapper split, and explicitly skip hook-level
tests. This task is the final Query Hooks contract.

**Files:**

- Modify: `apps/web/src/features/forecast/forecast.queries.ts`
- Modify: `apps/web/src/features/forecast/use.forecast.ts`
- Modify: `apps/web/src/app/(application)/forecast/index.tsx`
- Modify: `apps/web/src/features/forecast/components/index.tsx`
- Create: `apps/web/src/test/forecast/forecast.queries.test.ts`
- Create: `apps/web/src/test/forecast/use.forecast.test.tsx`

- [ ] **Step 1: Write failing query-factory tests**

Create `forecast.queries.test.ts`. Mock `forecast.service.ts`, then assert:

```ts
const params = {
  page: 2,
  take: 50,
  sortBy: "need_produce" as const,
  sortOrder: "desc" as const,
  horizon: 6,
  start_month: 1,
  start_year: 2026,
};

expect(forecastKeys.list(params)).toEqual(["forecast", "list", params]);
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});
await queryClient.fetchQuery(forecastQueries.list(params));
expect(listMock).toHaveBeenCalledWith(params);
expect(forecastQueries.setting().queryKey).toEqual(["forecast", "settings"]);
```

Also test the pure normalizer with a fixed date:

```ts
expect(normalizeForecastQuery({}, new Date("2026-07-15T00:00:00Z"))).toEqual({
  page: 1,
  take: 25,
  sortBy: "code",
  sortOrder: "asc",
  horizon: 12,
  start_month: 7,
  start_year: 2026,
});
```

- [ ] **Step 2: Write failing hook tests**

Create a jsdom `use.forecast.test.tsx` using `renderHook`, a retry-disabled
`QueryClientProvider`, `JotaiProvider`, fake timers for the 500 ms debounce,
and mocked `useSearch`/`useNavigate`. Cover these behaviors explicitly:

1. `useForecast(undefined)` does not call `forecastService.list`, including
   after `refetch()`; this proves `skipToken` guards manual refetch.
2. `useForecast(normalizedParams)` delegates once and reads the same cache entry
   pre-seeded with `forecastQueries.list(normalizedParams)`.
3. `useForecastQuery` returns `data = response.items` and `meta = response`.
4. Mounting with `{ search: "parfum", page: 4 }` does not navigate after timers
   advance while the input remains unchanged.
5. Changing search navigates once after 500 ms with `page: 1`; changing status,
   sort, page size, horizon, or start period also resets page to 1. `setPage`
   changes only page.
6. Every mutation delegates the exact variable object, success invalidates
   `forecastKeys.all`, and failures preserve `ApiClientError` while writing the
   global error notification.

- [ ] **Step 3: Run the focused tests and confirm RED**

Run:

```bash
cd apps/web
bunx vitest run src/test/forecast/forecast.queries.test.ts src/test/forecast/use.forecast.test.tsx
```

Expected: FAIL because the key factory, normalizer, Query-wrapper, complete
table-state API, and dedicated tests do not exist yet.

- [ ] **Step 4: Add canonical forecast keys, normalizer, and query options**

Implement in `forecast.queries.ts`:

```ts
export const forecastKeys = {
  all: ["forecast"] as const,
  list: (params: QueryForecastDTO) =>
    [...forecastKeys.all, "list", params] as const,
  setting: () => [...forecastKeys.all, "settings"] as const,
};

export function normalizeForecastQuery(
  params: QueryForecastDTO,
  now = new Date(),
): QueryForecastDTO {
  return {
    ...params,
    page: params.page ?? 1,
    take: params.take ?? 25,
    sortBy: params.sortBy ?? "code",
    sortOrder: params.sortOrder ?? "asc",
    horizon: params.horizon ?? 12,
    start_month: params.start_month ?? now.getMonth() + 1,
    start_year: params.start_year ?? now.getFullYear(),
  };
}

export const forecastQueries = {
  list: (params: QueryForecastDTO) =>
    queryOptions({
      queryKey: forecastKeys.list(params),
      queryFn: () => forecastService.list(params),
    }),
  setting: () =>
    queryOptions({
      queryKey: forecastKeys.setting(),
      queryFn: () => forecastService.getSetting(),
    }),
};
```

The normalizer is pure and accepts `now` only to make the current-period default
deterministic in tests. It does not mutate the caller's object.

- [ ] **Step 5: Normalize route search before loader deps**

Change the list route to:

```tsx
validateSearch: (search) =>
  normalizeForecastQuery(QueryForecastSchema.parse(search)),
loaderDeps: ({ search }) => ({ search }),
loader: ({ context, deps }) =>
  context.queryClient.ensureQueryData(forecastQueries.list(deps.search)),
```

Import `normalizeForecastQuery` beside `forecastQueries`. The hook must consume
`useSearch` as already normalized route output and must not add defaults again.

- [ ] **Step 6: Complete the five-way hook split**

Keep `useForecast` and `useForecastSetting` as READ hooks. Add:

```ts
export function useForecastQuery(params: QueryForecastDTO) {
  const query = useForecast(params);
  return {
    data: query.forecasts?.items ?? [],
    meta: query.forecasts,
    ...query,
  };
}
```

Update `useForecastTableState` to return `setStatus`, `onSort`, `setPageSize`,
`setHorizon`, and `setStartPeriod`. All except `setPage` reset page to 1. The
debounce effect must compare `debouncedSearch` with `search.search ?? ""` and
return without navigation when equal. Use typed `useSearch({ from: ROUTE_ID })`
directly; do not add `as QueryForecastDTO` or suppress hook dependency lint.
Use `forecastKeys.all` in `useInvalidateForecast`.

Update `ForecastList` to consume `useForecastQuery(table.queryParams)`, pass
`data` to the table, pass `meta?.total`, and wire page-size/sort controls to the
table-state setters instead of no-op handlers. `DataTable` emits raw column IDs,
so map `fg_code` to API `sortBy: "code"` and `need_produce` to
`sortBy: "need_produce"`; mark every other column `enableSorting: false`.
Pass controlled `sorting` back as `{ id: sortBy === "code" ? "fg_code" :
"need_produce", desc: sortOrder === "desc" }`. Add a status filter bound to
`setStatus`; do not expose a dead setter with no UI consumer.

- [ ] **Step 7: Run focused tests and type-check**

Run:

```bash
cd apps/web
bunx vitest run src/test/forecast/forecast.queries.test.ts src/test/forecast/use.forecast.test.tsx
bunx tsc --noEmit
```

Expected: both test files pass and TypeScript reports no errors.

- [ ] **Step 8: Commit**

```bash
git add apps/web/src/features/forecast/forecast.queries.ts \
  apps/web/src/features/forecast/use.forecast.ts \
  "apps/web/src/app/(application)/forecast/index.tsx" \
  apps/web/src/features/forecast/components/index.tsx \
  apps/web/src/test/forecast/forecast.queries.test.ts \
  apps/web/src/test/forecast/use.forecast.test.tsx
git commit -m "fix(forecast): harden FE query hooks and URL state"
```

---

### Task 18: FE UI — List page

**REQUIRED SKILL:** `frontend-ui-design`

**Files:**

- Create: `apps/web/src/features/forecast/components/index.tsx`

**Historical scaffold:** Task 17c supersedes this task's original data-hook and table-state
snippet. Do not use `useForecast` directly, local defaults, or the flat table as the final
implementation. Task 18c/18d provide the active period-grid implementation and Task 17c's
`useForecastQuery`/normalized `queryParams` contract must be preserved.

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
        <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">
          Forecast FG
        </h1>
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
                <tr
                  key={row.fg_id}
                  className="border-t border-zinc-200 dark:border-zinc-800"
                >
                  <td className="p-3">{row.fg_code}</td>
                  <td className="p-3">{row.fg_name}</td>
                  <td className="p-3 text-right">{row.current_stock}</td>
                  <td className="p-3 text-right">
                    {row.total_forecast.toFixed(0)}
                  </td>
                  <td className="p-3 text-right">
                    {row.safety_stock.toFixed(0)}
                  </td>
                  <td className="p-3 text-right font-medium">
                    {row.need_produce.toFixed(0)}
                  </td>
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

**Superseded implementation:** This task documents the originally missing UI consumer only.
Do not create or commit `manual-override-cell.tsx`, and do not use its direct-value input or
`window.confirm()` snippet. Task 18c replaces it with the period-grid and
`AddRatioPopover`; Task 18d replaces reset confirmation with `ResetConfirmDialog`.

- [ ] **Step 1: Write the editable cell**

```tsx
// apps/web/src/features/forecast/components/manual-override-cell.tsx
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import {
  useFormForecastManualUpdate,
  useActionResetForecast,
} from "../use.forecast";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

type Props = {
  fg_id: string;
  month: ResponseForecastDTO["monthly_data"][number];
};

// Editable only for the actionable period, and only while it's still
// DRAFT/ADJUSTED — a FINALIZED period is locked (BE returns 409 on
// manual-update; this disables the control before the round-trip instead
// of letting the user hit that wall).
export function ManualOverrideCell({ fg_id, month }: Props) {
  const manualUpdate = useFormForecastManualUpdate();
  const [value, setValue] = useState(() =>
    String(Math.round(month.final_forecast)),
  );
  const locked = month.status === "FINALIZED";

  if (!month.is_actionable)
    return <span>{month.final_forecast.toFixed(0)}</span>;
  if (locked)
    return (
      <span className="text-zinc-400" title="Periode sudah di-finalize">
        {month.final_forecast.toFixed(0)}
      </span>
    );

  const commit = () => {
    const parsed = Number(value);
    if (
      !Number.isFinite(parsed) ||
      parsed < 0 ||
      Math.round(parsed) === Math.round(month.final_forecast)
    ) {
      setValue(String(Math.round(month.final_forecast)));
      return;
    }
    manualUpdate.mutate({
      fg_id,
      month: month.month,
      year: month.year,
      final_forecast: parsed,
    });
  };

  return (
    <Can
      perm={PERMISSIONS.forecast.adjust}
      fallback={<span>{month.final_forecast.toFixed(0)}</span>}
    >
      <Input
        type="number"
        min={0}
        value={value}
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
        variant="ghost"
        size="sm"
        disabled={reset.isPending}
        onClick={() => {
          if (confirm("Reset seluruh data forecast untuk FG ini?"))
            reset.mutate(fg_id);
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

### Task 18c: FE — period-grid columns (replaces the single actionable-column table) (FE Reference-Alignment Addendum)

**REQUIRED SKILL:** `frontend-ui-design`, `component-refactoring`

**Context:** The reference's list table is an FG × period grid — one
sub-cell per horizon month inside a single dynamic-width column, each cell
clickable to open a ratio-edit popover. The current table (Tasks 18/18b)
only renders one column for the actionable month via `ManualOverrideCell`.
This task replaces that with `columns.tsx` (factory, takes `periods` +
callbacks) + `forecast-month-cell.tsx` (one grid cell) +
`add-ratio-popover.tsx` (the click-to-edit popover) — three files instead
of growing `components/index.tsx` past F003's 400-line guidance.
`manual-override-cell.tsx` (Task 18b) is deleted; its `ResetForecastButton`
moves into `columns.tsx`'s actions column (now backed by
`reset-confirm-dialog.tsx`, Task 18d, instead of `window.confirm()`).

**Files:**

- Delete: `apps/web/src/features/forecast/components/manual-override-cell.tsx`
- Create: `apps/web/src/features/forecast/components/add-ratio-popover.tsx`
- Create: `apps/web/src/features/forecast/components/forecast-month-cell.tsx`
- Create: `apps/web/src/features/forecast/components/columns.tsx`
- Modify: `apps/web/src/features/forecast/components/index.tsx`

- [ ] **Step 1: Delete the superseded file**

```bash
rm apps/web/src/features/forecast/components/manual-override-cell.tsx
```

- [ ] **Step 2: Write `add-ratio-popover.tsx`**

```tsx
// apps/web/src/features/forecast/components/add-ratio-popover.tsx
import { useEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useFormForecastManualUpdate } from "../use.forecast";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

type Props = {
  fg_id: string;
  fg_name: string;
  month: ResponseForecastDTO["monthly_data"][number];
  children: React.ReactNode;
};

// Sends additional_ratio only — never final_forecast — so this never hits
// the direct-final_forecast path fixed in Task 7c. Preview math
// (base_forecast * (1 + ratio/100)) must match what the BE persists via
// the Mother Formula for the same call.
export function AddRatioPopover({ fg_id, fg_name, month, children }: Props) {
  const [open, setOpen] = useState(false);
  const [inputVal, setInputVal] = useState(String(month.additional_ratio));
  const manualUpdate = useFormForecastManualUpdate();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setInputVal(String(month.additional_ratio));
      setTimeout(() => inputRef.current?.select(), 50);
    }
  }, [open, month.additional_ratio]);

  // Correction (reference alignment): safety terms are M1-only. The shipped
  // component adds an early return — `if (!month.is_actionable) return
  // <span>{month.final_forecast}</span>` before this point — so the popover
  // (and this preview math) is only ever reached for the actionable row.
  // Without that guard, a non-actionable month's preview would include
  // safety_stock_ratio/add_ss_ratio that the BE Mother Formula never applies
  // there, and the popover would lie to the user (see Task 7c's note above).
  const ratio = parseFloat(inputVal) || 0;
  const effectiveRatio = month.is_actionable
    ? month.safety_stock_ratio + month.add_ss_ratio + ratio
    : ratio;
  const previewFinal = Math.round(
    month.base_forecast * (1 + effectiveRatio / 100),
  );

  const handleSave = () => {
    manualUpdate.mutate(
      { fg_id, month: month.month, year: month.year, additional_ratio: ratio },
      { onSuccess: () => setOpen(false) },
    );
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleSave();
    if (e.key === "Escape") setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        side="top"
        align="center"
        className="w-64 p-0 rounded-xl"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <div className="px-3 pt-3 pb-2 border-b border-border">
          <p className="text-[10px] font-black uppercase tracking-wider text-primary">
            Add Ratio
          </p>
          <p className="text-[10px] text-muted-foreground font-medium truncate">
            {fg_name} · {String(month.month).padStart(2, "0")}/{month.year}
          </p>
        </div>
        <div className="px-3 py-3 space-y-3">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <input
                ref={inputRef}
                type="number"
                step="0.5"
                value={inputVal}
                onChange={(e) => setInputVal(e.target.value)}
                onKeyDown={handleKeyDown}
                className="w-full h-9 pl-3 pr-8 text-sm font-bold border border-border rounded-lg bg-muted/30 tabular-nums focus:outline-none focus:ring-2 focus:ring-primary/30"
                placeholder="0"
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground text-xs font-bold">
                %
              </span>
            </div>
            {ratio !== 0 && (
              <button
                type="button"
                onClick={() => setInputVal("0")}
                className="text-muted-foreground hover:text-rose-500"
                title="Reset ke 0"
              >
                <RotateCcw className="size-3.5" />
              </button>
            )}
          </div>
          <div className="bg-muted/30 rounded-lg px-3 py-2 space-y-1 border border-border">
            <div className="flex justify-between text-[10px] text-muted-foreground">
              <span>Base Forecast</span>
              <span className="font-mono font-semibold">
                {month.base_forecast.toLocaleString("id-ID")}
              </span>
            </div>
            <div className="flex justify-between text-[10px] text-muted-foreground">
              <span>Add Ratio</span>
              <span
                className={cn(
                  "font-mono font-semibold",
                  ratio > 0
                    ? "text-emerald-600"
                    : ratio < 0
                      ? "text-rose-600"
                      : "text-muted-foreground",
                )}
              >
                {ratio >= 0 ? "+" : ""}
                {ratio}%
              </span>
            </div>
            <div className="flex justify-between text-xs text-primary border-t border-border pt-1 mt-1">
              <span className="font-bold">Final Forecast</span>
              <span className="font-mono font-black">
                {previewFinal.toLocaleString("id-ID")}
              </span>
            </div>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="ghost"
              className="flex-1 h-8 text-xs"
              onClick={() => setOpen(false)}
            >
              Batal
            </Button>
            <Button
              size="sm"
              className="flex-1 h-8 text-xs font-bold"
              onClick={handleSave}
              disabled={manualUpdate.isPending}
            >
              {manualUpdate.isPending ? "..." : "Simpan"}
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
```

- [ ] **Step 3: Write `forecast-month-cell.tsx`**

```tsx
// apps/web/src/features/forecast/components/forecast-month-cell.tsx
import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { AddRatioPopover } from "./add-ratio-popover";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

type Period = { month: number; year: number };

export function ForecastMonthCell({
  period,
  row,
}: {
  period: Period;
  row: ResponseForecastDTO;
}) {
  const found = row.monthly_data.find(
    (m) => m.year === period.year && m.month === period.month,
  );

  if (!found) {
    return (
      <div className="flex items-center justify-center min-w-[64px] h-9 rounded-md border border-transparent bg-muted/20">
        <span className="text-[10px] text-muted-foreground/50 italic">-</span>
      </div>
    );
  }

  const locked = found.status === "FINALIZED";
  const hasAddRatio = found.additional_ratio !== 0;
  const finalFc = found.final_forecast ?? found.base_forecast;
  const TrendIcon =
    found.trend === "UP" ? ArrowUp : found.trend === "DOWN" ? ArrowDown : Minus;
  const trendColor =
    found.trend === "UP"
      ? "text-emerald-600"
      : found.trend === "DOWN"
        ? "text-rose-600"
        : "text-muted-foreground";

  const cell = (
    <div
      className={cn(
        "relative flex items-center justify-center gap-1.5 p-1 rounded-md border min-w-[64px] h-9",
        locked ? "cursor-default" : "cursor-pointer",
        hasAddRatio
          ? "bg-primary/5 border-primary/20"
          : "bg-white border-transparent hover:bg-muted/30",
      )}
    >
      <span
        className={cn(
          "text-[10px] font-bold tabular-nums",
          hasAddRatio ? "text-primary" : "text-slate-900",
        )}
      >
        {Math.round(finalFc).toLocaleString("id-ID")}
      </span>
      <TrendIcon className={cn("size-3", trendColor)} />
      {hasAddRatio && (
        <span
          className={cn(
            "absolute -top-1.5 -right-1.5 text-[8px] font-black px-1 rounded-full text-white",
            found.additional_ratio > 0 ? "bg-emerald-500" : "bg-rose-500",
          )}
        >
          {found.additional_ratio > 0 ? "+" : ""}
          {found.additional_ratio}%
        </span>
      )}
    </div>
  );

  const tooltip = (
    <TooltipContent side="top" className="w-56 p-3 flex flex-col gap-1">
      <p className="text-[10px] uppercase font-bold text-muted-foreground border-b pb-1">
        {String(period.month).padStart(2, "0")}/{period.year}
      </p>
      <div className="flex justify-between text-xs">
        <span>Base Forecast</span>
        <span className="font-mono">
          {found.base_forecast.toLocaleString("id-ID")}
        </span>
      </div>
      {found.actual_sales != null && (
        <div className="flex justify-between text-xs">
          <span>Actual Sales</span>
          <span className="font-mono text-blue-600">
            {found.actual_sales.toLocaleString("id-ID")}
          </span>
        </div>
      )}
      {found.model_used && (
        <div className="flex justify-between text-[10px] text-indigo-600 font-bold">
          <span>Engine</span>
          <span>{found.model_used.replace(/_/g, " ")}</span>
        </div>
      )}
      <div className="flex justify-between text-xs text-primary font-bold border-t pt-1">
        <span>Final Forecast</span>
        <span className="font-mono">
          {Math.round(finalFc).toLocaleString("id-ID")}
        </span>
      </div>
      {!locked && (
        <p className="text-[9px] text-muted-foreground italic text-center">
          Klik untuk set Add Ratio
        </p>
      )}
    </TooltipContent>
  );

  return (
    <TooltipProvider>
      <Tooltip delayDuration={300}>
        {locked ? (
          <TooltipTrigger asChild>
            <div>{cell}</div>
          </TooltipTrigger>
        ) : (
          <AddRatioPopover
            fg_id={row.fg_id}
            fg_name={row.fg_name}
            month={found}
          >
            <TooltipTrigger asChild>
              <div>{cell}</div>
            </TooltipTrigger>
          </AddRatioPopover>
        )}
        {tooltip}
      </Tooltip>
    </TooltipProvider>
  );
}
```

- [ ] **Step 4: Write `columns.tsx`**

```tsx
// apps/web/src/features/forecast/components/columns.tsx
import { useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { TrendingUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { ForecastMonthCell } from "./forecast-month-cell";
import { ResetConfirmDialog } from "./reset-confirm-dialog";
import { RunForecastDialog } from "./run-dialog";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

type Period = { month: number; year: number };

function SkuCell({ row }: { row: ResponseForecastDTO }) {
  const [runOpen, setRunOpen] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <Can perm={PERMISSIONS.forecast.run}>
        <Button
          variant="outline"
          size="icon"
          className="h-7 w-7 bg-primary/5 hover:bg-primary/10 border-primary/20"
          title="Run Forecast FG ini"
          onClick={() => setRunOpen(true)}
        >
          <TrendingUpDown className="size-3.5 text-primary" />
        </Button>
        <RunForecastDialog
          open={runOpen}
          onOpenChange={setRunOpen}
          fg_id={row.fg_id}
          fg_name={row.fg_name}
        />
      </Can>
      <span className="font-mono text-sm font-bold text-slate-800">
        {row.fg_code}
      </span>
    </div>
  );
}

function RowActions({ row }: { row: ResponseForecastDTO }) {
  const [resetOpen, setResetOpen] = useState(false);
  return (
    <Can perm={PERMISSIONS.forecast.adjust}>
      <Button
        variant="outline"
        size="sm"
        className="h-7 text-[10px] py-0 px-2 font-bold text-red-600 hover:bg-red-50 border-red-200"
        onClick={() => setResetOpen(true)}
      >
        Reset
      </Button>
      <ResetConfirmDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        fg_id={row.fg_id}
        fg_name={row.fg_name}
      />
    </Can>
  );
}

export function getForecastColumns({
  periods,
  onEditSafetyRatio,
}: {
  periods: Period[];
  onEditSafetyRatio: (row: ResponseForecastDTO) => void;
}): ColumnDef<ResponseForecastDTO>[] {
  return [
    {
      id: "fg_code",
      enableHiding: false,
      header: () => <span className="text-[9px] uppercase">Kode</span>,
      cell: ({ row }) => <SkuCell row={row.original} />,
    },
    {
      id: "fg_name",
      enableHiding: false,
      header: () => <span className="text-[9px] uppercase">Nama FG</span>,
      cell: ({ row }) => (
        <span className="font-medium text-slate-800">
          {row.original.fg_name}
        </span>
      ),
    },
    {
      id: "sales-history",
      header: () => <span className="text-[9px] uppercase">Sales History</span>,
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          {row.original.sales_history.map((h) => (
            <div
              key={`${h.year}-${h.month}`}
              className="flex items-center justify-center min-w-[64px] h-9 rounded-md border bg-blue-50/30 border-blue-100"
            >
              <span className="text-[10px] font-bold tabular-nums text-blue-700">
                {Math.round(h.actual_sales).toLocaleString("id-ID")}
              </span>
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
          {periods.map((p) => (
            <ForecastMonthCell
              key={`${p.year}-${p.month}`}
              period={p}
              row={row.original}
            />
          ))}
        </div>
      ),
    },
    {
      id: "add_ss_ratio",
      header: () => <span className="text-[9px] uppercase">%Safety</span>,
      cell: ({ row }) => (
        <Can
          perm={PERMISSIONS.forecast.adjust}
          fallback={
            <span className="text-[10px] font-black px-2 py-1 rounded-lg border min-w-10 inline-block text-center tabular-nums bg-slate-50 text-slate-400 border-slate-100">
              {row.original.safety_stock_summary?.safety_stock_ratio != null
                ? `${row.original.safety_stock_summary.safety_stock_ratio.toFixed(1)}%`
                : "-"}
            </span>
          }
        >
          <button
            type="button"
            onClick={() => onEditSafetyRatio(row.original)}
            className="text-[10px] font-black px-2 py-1 rounded-lg border min-w-10 text-center tabular-nums bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100"
          >
            {row.original.safety_stock_summary?.safety_stock_ratio != null
              ? `${row.original.safety_stock_summary.safety_stock_ratio.toFixed(1)}%`
              : "-"}
          </button>
        </Can>
      ),
    },
    {
      id: "total_forecast",
      header: () => <span className="text-[9px] uppercase">Total Fc</span>,
      cell: ({ row }) => (
        <span className="font-mono text-sm tabular-nums">
          {row.original.total_forecast.toFixed(0)}
        </span>
      ),
    },
    {
      id: "safety_stock",
      header: () => <span className="text-[9px] uppercase">Safety Stok</span>,
      cell: ({ row }) => (
        <span className="font-mono text-sm tabular-nums">
          {row.original.safety_stock.toFixed(0)}
        </span>
      ),
    },
    {
      id: "total_demand",
      header: () => <span className="text-[9px] uppercase">Total Demand</span>,
      cell: ({ row }) => (
        <span className="font-mono text-sm font-bold tabular-nums text-rose-700">
          {row.original.total_demand.toFixed(0)}
        </span>
      ),
    },
    {
      id: "current_stock",
      header: () => <span className="text-[9px] uppercase">Stok</span>,
      cell: ({ row }) => (
        <span className="font-mono text-sm tabular-nums">
          {row.original.current_stock.toFixed(0)}
        </span>
      ),
    },
    {
      id: "need_produce",
      header: () => <span className="text-[9px] uppercase">Need Prod.</span>,
      cell: ({ row }) => (
        <span className="font-mono text-sm font-bold tabular-nums text-orange-700">
          {row.original.need_produce > 0
            ? row.original.need_produce.toFixed(0)
            : "-"}
        </span>
      ),
    },
    {
      id: "actions",
      header: "AKSI",
      cell: ({ row }) => <RowActions row={row.original} />,
    },
  ];
}
```

- [ ] **Step 5: Rewrite `components/index.tsx`'s table wiring**

In `apps/web/src/features/forecast/components/index.tsx`, remove the
inline `columns` array and `statusOf`/`STATUS_PILL_CLASS` (per-period status
is now shown via `ForecastMonthCell`'s locked styling, not a dedicated row
column) and the `ManualOverrideCell`/`ResetForecastButton` imports. Replace
with:

```tsx
import { useMemo } from "react";
import { getForecastColumns } from "./columns";
```

and build `columns` from `getForecastColumns` inside the component body
(the periods array and `onEditSafetyRatio` wiring land in Task 18d/19c's
final version of this file — this step only removes the now-dead single-column
code so the file compiles against the new `columns.tsx`; the toolbar
Period/Horizon controls that produce `periods` come in Task 18d together
with the safety-ratio dialog wiring, since both need the same
`safetyRatioRow` state).

- [ ] **Step 6: Type-check**

Run: `cd apps/web && bunx tsc --noEmit 2>&1 | rtk grep "features/forecast"`
Expected: errors referencing `periods`/`onEditSafetyRatio` not yet defined
in `components/index.tsx` — resolved by Task 18d in the same commit
sequence (this step is a checkpoint between 18c and 18d, not a hard gate;
if executing sequentially, proceed directly to 18d before running this
type-check for real).

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/forecast/components/add-ratio-popover.tsx apps/web/src/features/forecast/components/forecast-month-cell.tsx apps/web/src/features/forecast/components/columns.tsx apps/web/src/features/forecast/components/index.tsx
git rm apps/web/src/features/forecast/components/manual-override-cell.tsx
git commit -m "feat(forecast): FG x period grid columns, replacing single actionable column

Mirrors the reference's table/column.tsx structure: columns.tsx (defs) +
forecast-month-cell.tsx (one grid cell) + add-ratio-popover.tsx (click-to-edit),
split to stay under F003's 400-line guidance. manual-override-cell.tsx
(Task 18b) is superseded."
```

---

### Task 18d: FE — safety-ratio dialog + reset-confirm dialog (FE Reference-Alignment Addendum)

**REQUIRED SKILL:** `frontend-ui-design`

**Context:** Two new dialogs, plus the toolbar wiring `columns.tsx` (Task
18c) left unfinished (`periods`, `onEditSafetyRatio`). Safety-ratio editing
was deferred in the original plan ("`safety_stock_summary` doesn't expose
the current value to pre-fill from") — Task 13 closed that gap by adding
`add_ss_ratio` to the response, so this task finally wires
`useFormForecastSafetyRatio` (built in Task 17, unused until now) to a UI.
The reset confirmation also moves off `window.confirm()` onto a proper
`Dialog`, matching the reference's `forecast-reset.dialog.tsx`.

**Files:**

- Create: `apps/web/src/features/forecast/components/safety-ratio-dialog.tsx`
- Create: `apps/web/src/features/forecast/components/reset-confirm-dialog.tsx`
- Modify: `apps/web/src/features/forecast/components/index.tsx`

- [ ] **Step 1: Write `reset-confirm-dialog.tsx`**

```tsx
// apps/web/src/features/forecast/components/reset-confirm-dialog.tsx
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useActionResetForecast } from "../use.forecast";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fg_id: string;
  fg_name: string;
};

export function ResetConfirmDialog({
  open,
  onOpenChange,
  fg_id,
  fg_name,
}: Props) {
  const reset = useActionResetForecast();
  const onConfirm = () =>
    reset.mutate(fg_id, { onSuccess: () => onOpenChange(false) });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-base font-bold text-slate-800">
            Reset Forecast
          </DialogTitle>
        </DialogHeader>
        <p className="text-sm text-slate-500">
          Hapus seluruh data forecast &amp; safety stock untuk{" "}
          <strong>{fg_name}</strong>? Tindakan ini tidak bisa dibatalkan.
        </p>
        <div className="flex gap-2 pt-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-1/4 font-bold text-slate-500"
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <Button
            onClick={onConfirm}
            disabled={reset.isPending}
            variant="destructive"
            size="sm"
            className="w-3/4 font-bold"
          >
            {reset.isPending ? "Menghapus..." : "Reset Forecast"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 2: Write `safety-ratio-dialog.tsx`**

`values` (not `defaultValues`) so the field re-syncs whenever `row` changes
without needing a remount — same pattern as the reference's
`safety-stock-ratio.dialog.tsx`.

```tsx
// apps/web/src/features/forecast/components/safety-ratio-dialog.tsx
import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFormForecastSafetyRatio } from "../use.forecast";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  row: ResponseForecastDTO | null;
  month: number;
  year: number;
};

export function SafetyRatioDialog({
  open,
  onOpenChange,
  row,
  month,
  year,
}: Props) {
  const upsert = useFormForecastSafetyRatio();
  const [value, setValue] = useState("0");

  useEffect(() => {
    if (row) setValue(String(row.add_ss_ratio));
  }, [row]);

  if (!row) return null;

  const onConfirm = () => {
    upsert.mutate(
      { fg_id: row.fg_id, month, year, add_ss_ratio: Number(value) || 0 },
      { onSuccess: () => onOpenChange(false) },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-base font-bold text-slate-800">
            %SAFETY — {row.fg_name}
          </DialogTitle>
        </DialogHeader>
        <div>
          <Label
            htmlFor="add_ss_ratio"
            className="uppercase text-[10px] font-extrabold text-muted-foreground"
          >
            Tambahan Safety Ratio (%)
          </Label>
          <Input
            id="add_ss_ratio"
            type="number"
            step="0.5"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </div>
        <div className="flex gap-2 pt-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-1/4 font-bold text-slate-500"
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <Button
            onClick={onConfirm}
            disabled={upsert.isPending}
            size="sm"
            className="w-3/4 font-bold"
          >
            {upsert.isPending ? "Menyimpan..." : "Simpan"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 3: Rewrite `components/index.tsx`**

Full file (folds in Task 18c Step 5's column wiring, the toolbar Period +
Horizon `Select`s, and the safety-ratio dialog state):

```tsx
// apps/web/src/features/forecast/components/index.tsx
import { useMemo, useState } from "react";
import { Search, Play, Lock } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { useForecast, useForecastTableState } from "../use.forecast";
import { RunForecastDialog } from "./run-dialog";
import { FinalizeForecastDialog } from "./finalize-dialog";
import { SafetyRatioDialog } from "./safety-ratio-dialog";
import { getForecastColumns } from "./columns";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

export function ForecastList() {
  usePageTitle("Forecast FG");
  const table = useForecastTableState();
  const { data, meta, isLoading, isError } = useForecastQuery(
    table.queryParams,
  );
  const [runOpen, setRunOpen] = useState(false);
  const [finalizeOpen, setFinalizeOpen] = useState(false);
  const [safetyRatioRow, setSafetyRatioRow] =
    useState<ResponseForecastDTO | null>(null);
  const now = new Date();

  const periods = useMemo(
    () =>
      Array.from({ length: table.horizon }, (_, i) => {
        const d = new Date(table.start_year, table.start_month - 1 + i, 1);
        return { month: d.getMonth() + 1, year: d.getFullYear() };
      }),
    [table.horizon, table.start_month, table.start_year],
  );

  const columns = useMemo(
    () => getForecastColumns({ periods, onEditSafetyRatio: setSafetyRatioRow }),
    [periods],
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
            Forecast FG
          </h1>
          <p className="text-sm text-muted-foreground font-medium">
            Demand forecasting engine + safety stock + manual override.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Can perm={PERMISSIONS.forecast.finalize}>
            <Button
              size="sm"
              variant="outline"
              className="font-bold text-amber-600 hover:bg-amber-50 border-amber-200"
              onClick={() => setFinalizeOpen(true)}
            >
              <Lock className="h-4 w-4 mr-2" /> Finalize Periode
            </Button>
          </Can>
          <Can perm={PERMISSIONS.forecast.run}>
            <Button
              size="sm"
              className="font-bold"
              onClick={() => setRunOpen(true)}
            >
              <Play className="h-4 w-4 mr-2" /> Run Forecast
            </Button>
          </Can>
        </div>
      </div>

      <Card className="rounded-md border-border shadow-none">
        <CardHeader className="p-4 md:p-6 flex flex-col lg:flex-row gap-3 items-start lg:items-end justify-between">
          <InputGroup className="w-full md:w-72 bg-white">
            <InputGroupAddon>
              <Search className="h-4 w-4 text-slate-400" />
            </InputGroupAddon>
            <InputGroupInput
              placeholder="Cari kode atau nama FG..."
              value={table.search}
              className="h-9 text-xs font-medium"
              onChange={(e) => table.setSearch(e.target.value)}
            />
          </InputGroup>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border bg-muted/30">
              <Label className="text-[10px] font-bold uppercase text-muted-foreground">
                Periode
              </Label>
              <Select
                value={String(table.start_month)}
                onValueChange={(v) =>
                  table.setStartPeriod(Number(v), table.start_year)
                }
              >
                <SelectTrigger className="w-16 border-none bg-transparent h-6 p-0 text-xs font-bold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MONTH_NAMES.map((name, i) => (
                    <SelectItem key={i + 1} value={String(i + 1)}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={String(table.start_year)}
                onValueChange={(v) =>
                  table.setStartPeriod(table.start_month, Number(v))
                }
              >
                <SelectTrigger className="w-16 border-none bg-transparent h-6 p-0 text-xs font-bold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from(
                    { length: 4 },
                    (_, i) => now.getFullYear() - 2 + i,
                  ).map((y) => (
                    <SelectItem key={y} value={String(y)}>
                      {y}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border bg-muted/30">
              <Label className="text-[10px] font-bold uppercase text-muted-foreground">
                Horizon
              </Label>
              <Select
                value={String(table.horizon)}
                onValueChange={(v) => table.setHorizon(Number(v))}
              >
                <SelectTrigger className="w-16 border-none bg-transparent h-6 p-0 text-xs font-bold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
                    <SelectItem key={h} value={String(h)}>
                      {h} Bln
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-6 border-t border-border">
          {isLoading ? (
            <div className="p-6">
              <TableSkeleton />
            </div>
          ) : isError ? (
            <p className="text-sm text-rose-600">Gagal memuat data forecast.</p>
          ) : (
            <DataTable
              tableId="forecast-table"
              columns={columns}
              data={forecasts?.items ?? []}
              page={table.queryParams.page ?? 1}
              pageSize={table.queryParams.take ?? 25}
              total={forecasts?.total ?? 0}
              onPageChange={table.setPage}
              onPageSizeChange={(_s: number) => {}}
              getRowId={(row: ResponseForecastDTO) => row.fg_id}
            />
          )}
        </CardContent>
      </Card>

      <RunForecastDialog open={runOpen} onOpenChange={setRunOpen} />
      <FinalizeForecastDialog
        open={finalizeOpen}
        onOpenChange={setFinalizeOpen}
        defaultMonth={table.start_month}
        defaultYear={table.start_year}
      />
      <SafetyRatioDialog
        open={!!safetyRatioRow}
        onOpenChange={(o) => !o && setSafetyRatioRow(null)}
        row={safetyRatioRow}
        month={table.start_month}
        year={table.start_year}
      />
    </div>
  );
}
```

- [ ] **Step 4: Type-check**

Run: `cd apps/web && bunx tsc --noEmit 2>&1 | rtk grep "features/forecast"`
Expected: no output (Task 19c must land before this passes cleanly if
executing tasks out of order — `run-dialog.tsx`'s `fg_id`/`fg_name` props
used by `columns.tsx`'s `SkuCell` don't exist until Task 19c; if running
18c/18d/19c as one batch, do 19c last and type-check once at the end).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/forecast/components/safety-ratio-dialog.tsx apps/web/src/features/forecast/components/reset-confirm-dialog.tsx apps/web/src/features/forecast/components/index.tsx
git commit -m "feat(forecast): safety-ratio edit dialog + reset confirm dialog, toolbar period/horizon selectors

Closes the safety-ratio deferral from the original plan (Task 13 added
the missing add_ss_ratio field to pre-fill from) and replaces
window.confirm() with a proper Dialog, matching the reference's
forecast-reset.dialog.tsx UX."
```

---

### Task 19: FE UI — Run dialog

**REQUIRED SKILL:** `frontend-ui-design`

**Files:**

- Create: `apps/web/src/features/forecast/components/run-dialog.tsx`

**Historical scaffold:** The Step 1 dialog is superseded by Task 19c. Do not execute or
commit the version without `model_used`, optional `fg_id`/`fg_name`, or the corrected
`handleApiFormError(err, form.setError)` call. Task 19c is the only active run-dialog
implementation and must consume the Task 17c hook contract.

- [ ] **Step 1: Write the dialog**

```tsx
// apps/web/src/features/forecast/components/run-dialog.tsx
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { RequestForecastSchema } from "@erp/shared/forecast/forecast.schema";
import type { RequestForecastDTO } from "@erp/shared/forecast/forecast.schema";
import { useActionRunForecast } from "../use.forecast";
import { handleApiFormError } from "@/lib/utils/error";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Props = { open: boolean; onOpenChange: (open: boolean) => void };

export function RunForecastDialog({ open, onOpenChange }: Props) {
  const now = new Date();
  const runForecast = useActionRunForecast();
  const runForecastSchema = RequestForecastSchema.pick({
    fg_id: true,
    start_month: true,
    start_year: true,
    horizon: true,
    model_used: true,
  }).required({ start_month: true, start_year: true });
  const form = useForm<
    Pick<
      RequestForecastDTO,
      "fg_id" | "start_month" | "start_year" | "horizon" | "model_used"
    >
  >({
    // `as never` matches the existing workaround in
    // features/inventory/rm/components/form/create.tsx — z.input vs
    // z.output diverge on fields with `.default()`, which trips up
    // zodResolver's generic inference.
    resolver: zodResolver(runForecastSchema) as never,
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
              <Input
                id="start_month"
                type="number"
                min={1}
                max={12}
                {...form.register("start_month")}
              />
            </div>
            <div>
              <Label htmlFor="start_year">Tahun Mulai</Label>
              <Input
                id="start_year"
                type="number"
                {...form.register("start_year")}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="horizon">Horizon (bulan)</Label>
            <Input
              id="horizon"
              type="number"
              min={1}
              max={12}
              {...form.register("horizon")}
            />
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

### Task 19c: FE — run dialog: model_used select, per-FG target, fix validation-error crash (FE Reference-Alignment Addendum)

**REQUIRED SKILL:** `frontend-ui-design`

**Context:** The reference's run dialog has a `model_used` select and
an optional FG target — the run-route pick from `RequestForecastSchema` supports both
(`fg_id` optional, `model_used` defaulting `"AUTO"`), but the FE dialog
only exposed `start_month`/`start_year`/`horizon`. This task adds both,
and gives `columns.tsx`'s `SkuCell` (Task 18c) the `fg_id`/`fg_name` props
it already calls `<RunForecastDialog fg_id={...} fg_name={...} />` with.
While the file is open: `onError: (err) => handleApiFormError(err, form)`
passes the whole `form` object where `handleApiFormError` expects a
`setError` callback — a 400 response with field errors throws
`TypeError: setError is not a function` instead of showing the error. Fix
alongside the other changes, not as a separate task, since both touch the
same `onSubmit` handler.

**Files:**

- Modify: `apps/web/src/features/forecast/components/run-dialog.tsx`

- [ ] **Step 1: Rewrite the dialog**

```tsx
// apps/web/src/features/forecast/components/run-dialog.tsx
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Play } from "lucide-react";
import { RequestForecastSchema } from "@erp/shared/forecast/forecast.schema";
import type { RequestForecastDTO } from "@erp/shared/forecast/forecast.schema";
import { FORECAST_MODEL } from "@erp/shared/enums";
import { useActionRunForecast } from "../use.forecast";
import { handleApiFormError } from "@/lib/utils/error";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fg_id?: string;
  fg_name?: string;
};

export function RunForecastDialog({
  open,
  onOpenChange,
  fg_id,
  fg_name,
}: Props) {
  const now = new Date();
  const runForecast = useActionRunForecast();
  const runForecastSchema = RequestForecastSchema.pick({
    fg_id: true,
    start_month: true,
    start_year: true,
    horizon: true,
    model_used: true,
  }).required({ start_month: true, start_year: true });
  type RunForecastForm = Required<
    Pick<RequestForecastDTO, "start_month" | "start_year">
  > &
    Pick<RequestForecastDTO, "fg_id" | "horizon" | "model_used">;
  const defaults = (): RunForecastForm => ({
    start_month: now.getMonth() + 1,
    start_year: now.getFullYear(),
    horizon: 12,
    model_used: "AUTO",
    fg_id,
  });
  const form = useForm<RunForecastForm>({
    resolver: zodResolver(runForecastSchema) as never,
    defaultValues: defaults(),
  });

  // Re-seed the form (including fg_id) every time the dialog opens — the
  // same instance is reused for both the toolbar's global run (no fg_id)
  // and a per-row run (fg_id set), so stale values from a previous open
  // must not leak across uses.
  useEffect(() => {
    if (open) form.reset(defaults());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, fg_id]);

  const onSubmit = form.handleSubmit((values) => {
    runForecast.mutate(values, {
      onSuccess: () => onOpenChange(false),
      onError: (err) => handleApiFormError(err, form.setError),
    });
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader className="flex flex-row items-center gap-3">
          <div className="p-2.5 bg-primary/10 rounded-md">
            <Play className="w-5 h-5 text-primary" />
          </div>
          <div>
            <DialogTitle className="text-base font-bold text-slate-800">
              {fg_id ? `Run Forecast — ${fg_name}` : "Run Forecast"}
            </DialogTitle>
            <p className="text-[11px] text-slate-500">
              {fg_id
                ? "Jalankan forecasting engine untuk FG ini."
                : "Jalankan forecasting engine untuk semua FG aktif."}
            </p>
          </div>
        </DialogHeader>
        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label
                htmlFor="start_month"
                className="uppercase text-[10px] font-extrabold text-muted-foreground"
              >
                Bulan Mulai
              </Label>
              <Input
                id="start_month"
                type="number"
                min={1}
                max={12}
                {...form.register("start_month")}
              />
            </div>
            <div>
              <Label
                htmlFor="start_year"
                className="uppercase text-[10px] font-extrabold text-muted-foreground"
              >
                Tahun Mulai
              </Label>
              <Input
                id="start_year"
                type="number"
                {...form.register("start_year")}
              />
            </div>
          </div>
          <div>
            <Label
              htmlFor="horizon"
              className="uppercase text-[10px] font-extrabold text-muted-foreground"
            >
              Horizon (bulan)
            </Label>
            <Input
              id="horizon"
              type="number"
              min={1}
              max={12}
              {...form.register("horizon")}
            />
          </div>
          <div>
            <Label className="uppercase text-[10px] font-extrabold text-muted-foreground">
              Model
            </Label>
            <Select
              value={form.watch("model_used")}
              onValueChange={(v) =>
                form.setValue("model_used", v as RunForecastForm["model_used"])
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FORECAST_MODEL.map((m) => (
                  <SelectItem key={m} value={m}>
                    {m.replace(/_/g, " ")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex gap-2 pt-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-1/4 font-bold text-slate-500"
              onClick={() => onOpenChange(false)}
            >
              Batal
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={runForecast.isPending}
              className="w-1/2 font-bold"
            >
              {runForecast.isPending ? "Menjalankan..." : "Run"}
            </Button>
          </div>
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
git commit -m "feat(forecast): run dialog — model_used select + per-FG target

Also fixes handleApiFormError(err, form) -> handleApiFormError(err, form.setError):
the former threw TypeError: setError is not a function on any 400 with
field errors, since handleApiFormError calls its second argument as a
function."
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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useActionFinalizeForecast } from "../use.forecast";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultMonth: number;
  defaultYear: number;
};

export function FinalizeForecastDialog({
  open,
  onOpenChange,
  defaultMonth,
  defaultYear,
}: Props) {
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
          Mengunci semua forecast DRAFT/ADJUSTED pada periode ini — tidak bisa
          di-run ulang atau di-adjust manual sampai periode di-reopen (hapus
          periode).
        </p>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label htmlFor="fin-month">Bulan</Label>
            <Input
              id="fin-month"
              type="number"
              min={1}
              max={12}
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
            />
          </div>
          <div>
            <Label htmlFor="fin-year">Tahun</Label>
            <Input
              id="fin-year"
              type="number"
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
            />
          </div>
        </div>
        <Button
          onClick={onConfirm}
          disabled={finalize.isPending}
          variant="destructive"
        >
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

**Active security requirement:** The route guard is only a UX guard. The mutation control
itself must be wrapped in `<Can perm={PERMISSIONS.forecast.settingsManage}>`; unauthorized
users must not receive an enabled settings switch. The component must render loading,
error, and unavailable-setting states without attempting a mutation.

- [ ] **Step 1: Write the settings page**

```tsx
// apps/web/src/features/forecast/components/settings-page.tsx
import { useForecastSetting, useFormForecastSettings } from "../use.forecast";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";

export function ForecastSettingsPage() {
  const { data: setting, isLoading, isError } = useForecastSetting();
  const updateSetting = useFormForecastSettings();

  if (isLoading)
    return <p className="p-6 text-sm text-muted-foreground">Memuat...</p>;
  if (isError)
    return (
      <p className="p-6 text-sm text-destructive">
        Pengaturan forecast gagal dimuat.
      </p>
    );
  if (!setting)
    return (
      <p className="p-6 text-sm text-muted-foreground">
        Pengaturan belum tersedia.
      </p>
    );

  return (
    <div className="flex flex-col gap-4 p-6">
      <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">
        Pengaturan Forecast
      </h1>
      <div className="flex items-center gap-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
        <Can perm={PERMISSIONS.forecast.settingsManage}>
          <Switch
            id="use_lead_time"
            checked={setting.use_lead_time}
            onCheckedChange={(checked) =>
              updateSetting.mutate({ use_lead_time: checked })
            }
            disabled={updateSetting.isPending}
          />
        </Can>
        <Label htmlFor="use_lead_time">
          Masukkan lead_time ke formula safety stock (z_value × MAE ×
          √(lead_time/30))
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

**Final-contract note:** Task 17c owns the list route's search normalization and loader
identity. The original list-route snippet below is historical scaffolding; the active route
must use `normalizeForecastQuery(QueryForecastSchema.parse(search))` before `loaderDeps` and
must pass the normalized `deps.search` to `forecastQueries.list()`. Do not reintroduce the
un-normalized `QueryForecastSchema.parse(search)` implementation.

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
  loader: ({ context, deps }) =>
    context.queryClient.ensureQueryData(forecastQueries.list(deps.search)),
  beforeLoad: ({ context }) =>
    requirePermission(context.store, PERMISSIONS.forecast.read),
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
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(forecastQueries.setting()),
  beforeLoad: ({ context }) =>
    requirePermission(context.store, PERMISSIONS.forecast.settingsManage),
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

### Task 22: FE Testing — period-grid list

**REQUIRED SKILL:** `frontend-testing`

**Files:**

- Create: `apps/web/src/test/forecast/components/forecast-list.test.tsx`

- [ ] **Step 1: Write the component test with the final shared response shape**

```tsx
// apps/web/src/test/forecast/components/forecast-list.test.tsx
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ForecastList } from "@/features/forecast/components";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

const FIXTURE_ROW: ResponseForecastDTO = {
  fg_id: "1",
  fg_code: "FG001",
  fg_name: "Parfum A",
  z_value: 1.65,
  lead_time: 30,
  current_stock: 10,
  need_produce: 5,
  total_forecast: 120,
  safety_stock: 15,
  total_demand: 135,
  add_ss_ratio: 3,
  sales_history: [
    { month: 10, year: 2025, actual_sales: 80 },
    { month: 11, year: 2025, actual_sales: 90 },
    { month: 12, year: 2025, actual_sales: 100 },
  ],
  monthly_data: [
    {
      month: 1,
      year: 2026,
      base_forecast: 100,
      final_forecast: 120,
      trend: "UP",
      status: "DRAFT",
      is_actionable: true,
      additional_ratio: 5,
      safety_stock_ratio: 15,
      add_ss_ratio: 3,
      system_ratio: 25,
      model_used: "ETS",
      actual_sales: null,
    },
  ],
  safety_stock_summary: {
    safety_stock_quantity: 15,
    safety_stock_ratio: 15,
    mean_absolute_error: 5,
    last_updated: new Date("2026-01-01"),
  },
};

vi.mock("@/features/forecast/use.forecast", () => ({
  useForecast: () => ({
    forecasts: {
      items: [FIXTURE_ROW],
      total: 1,
      page: 1,
      take: 25,
    },
    isLoading: false,
    isError: false,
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
  test("renders forecast rows using the complete ResponseForecastDTO shape", () => {
    renderWithClient(<ForecastList />);
    expect(screen.getByText("FG001")).toBeInTheDocument();
    expect(screen.getByText("Parfum A")).toBeInTheDocument();
    expect(screen.getByText("120")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it passes**

Run: `cd apps/web && bunx vitest run src/test/forecast/components/forecast-list.test.tsx`
Expected: PASS. The fixture is typed as `ResponseForecastDTO`, so additive shared
response changes fail at compile time instead of crashing later inside period-grid
rendering. If `Can`/Radix UI primitives need test-environment support, add only the
minimal mock or existing setup polyfill required for rendering.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/test/forecast/components/forecast-list.test.tsx
git commit -m "test(forecast): FE list component render test"
```

---

### Task 22b: FE Testing — period-grid interactions (FE Reference-Alignment Addendum)

**REQUIRED SKILL:** `frontend-testing`

**Context:** Task 22 already uses a complete typed `ResponseForecastDTO` fixture.
This task extends that same test with user-visible assertions and interactions for
the period grid, sales history, safety-ratio trigger, finalized read-only state,
and reset/finalize controls. It must not introduce a second or partial fixture.

**Files:**

- Modify: `apps/web/src/test/forecast/components/forecast-list.test.tsx`

**Required coverage expansion:** The component test is an interaction and permission
test, not only a render smoke test. Keep the typed complete fixture, but add user-visible
assertions for the following behaviors:

- toolbar Period, Horizon, status, search, sort, and page-size controls call the matching
  Task 17c table-state setter and reset page where required;
- clicking an editable period cell opens the add-ratio popover, shows the Mother Formula
  preview using `safety_stock_ratio + add_ss_ratio + additional_ratio`, and submits exactly
  one `additional_ratio` payload;
- a `FINALIZED` period is rendered read-only and does not open the popover;
- `%SAFETY` opens the dialog pre-filled from `row.add_ss_ratio`, and save delegates the
  exact `{ fg_id, month, year, add_ss_ratio }` payload;
- reset and finalize controls open their confirmation dialogs and invoke their hooks only
  after confirmation;
- users without `run`, `adjust`, or `finalize` permission do not see enabled mutation
  controls. The settings component gets a separate permission test for
  `settingsManage`, including the read-only/hidden control state;
- loading, error, and empty list states render stable user-facing text and no mutation
  controls are accidentally enabled while data is unavailable.

Use `userEvent` for interactions, semantic queries (`getByRole`, `getByLabelText`), and
mock only the auth capability and external service boundary. Do not replace the component
with mocks of the period cells/dialogs; the test must exercise their composed behavior.

- [ ] **Step 1: Extend the Task 22 test using its existing typed fixture**

```tsx
// apps/web/src/test/forecast/components/forecast-list.test.tsx
import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ForecastList } from "@/features/forecast/components";

const FIXTURE_ROW = {
  fg_id: "1",
  fg_code: "FG001",
  fg_name: "Parfum A",
  z_value: 1.65,
  lead_time: 30,
  current_stock: 10,
  need_produce: 5,
  total_forecast: 120,
  safety_stock: 15,
  total_demand: 135,
  add_ss_ratio: 3,
  sales_history: [
    { month: 10, year: 2025, actual_sales: 80 },
    { month: 11, year: 2025, actual_sales: 90 },
    { month: 12, year: 2025, actual_sales: 100 },
  ],
  monthly_data: [
    {
      month: 1,
      year: 2026,
      base_forecast: 100,
      final_forecast: 120,
      trend: "UP" as const,
      status: "DRAFT" as const,
      is_actionable: true,
      additional_ratio: 5,
      safety_stock_ratio: 15,
      add_ss_ratio: 3,
      system_ratio: 25,
      model_used: "ETS" as const,
      actual_sales: null,
    },
  ],
  safety_stock_summary: {
    safety_stock_quantity: 15,
    safety_stock_ratio: 15,
    mean_absolute_error: 5,
    last_updated: new Date("2026-01-01"),
  },
};

vi.mock("@/features/forecast/use.forecast", () => ({
  useForecast: () => ({
    forecasts: { items: [FIXTURE_ROW], total: 1, page: 1, take: 25 },
    isLoading: false,
    isError: false,
  }),
  useForecastTableState: () => ({
    search: "",
    setSearch: vi.fn(),
    queryParams: {},
    horizon: 1,
    setHorizon: vi.fn(),
    start_month: 1,
    start_year: 2026,
    setStartPeriod: vi.fn(),
    setPage: vi.fn(),
  }),
  useFormForecastManualUpdate: () => ({ mutate: vi.fn(), isPending: false }),
  useFormForecastSafetyRatio: () => ({ mutate: vi.fn(), isPending: false }),
  useActionResetForecast: () => ({ mutate: vi.fn(), isPending: false }),
  useActionRunForecast: () => ({ mutate: vi.fn(), isPending: false }),
  useActionFinalizeForecast: () => ({ mutate: vi.fn(), isPending: false }),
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

  test("renders the actionable month's final_forecast in the period grid", () => {
    renderWithClient(<ForecastList />);
    expect(screen.getByText("120")).toBeInTheDocument();
  });

  test("renders sales-history cells for the 3 months before the anchor", () => {
    renderWithClient(<ForecastList />);
    expect(screen.getByText("80")).toBeInTheDocument();
    expect(screen.getByText("90")).toBeInTheDocument();
    expect(screen.getByText("100")).toBeInTheDocument();
  });

  test("renders the %SAFETY trigger from safety_stock_summary.safety_stock_ratio", () => {
    renderWithClient(<ForecastList />);
    expect(screen.getByText("15.0%")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it passes**

Run: `cd apps/web && bunx vitest run src/test/forecast/components/forecast-list.test.tsx`
Expected: PASS with no failures. (If `Can`/`Tooltip`/`Popover` primitives need
mocking in this test environment — e.g. a `ResizeObserver` polyfill gap
common with Radix-based popovers in jsdom — add the minimal `vi.mock`
needed; check for an existing jsdom setup file, e.g.
`apps/web/src/test/setup.ts`, before adding a new one.)

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/test/forecast/components/forecast-list.test.tsx
git commit -m "test(forecast): cover period-grid, sales-history, %SAFETY rendering

Task 22's fixture predates the period-grid columns (Task 18c) and would
crash against columns.tsx's unconditional monthly_data/sales_history
access — replaced with a complete ResponseForecastDTO fixture."
```

---

### Task 23: Frontend security review

**REQUIRED SKILL:** `frontend-security-review`

- [ ] **Step 1: Run the skill against the new feature**

Invoke `frontend-security-review` against `apps/web/src/features/forecast/**` and `apps/web/src/app/(application)/forecast/**`. Review and record explicit pass/fail results for:

- every mutation control has a matching `<Can>`: run, per-period add-ratio, `%SAFETY`, reset, finalize, and settings; route `beforeLoad` remains only a UX guard;
- `handleApiFormError(err, form.setError)` is used where field-level errors are possible, and every mutation handles `ApiClientError` through the shared error/notification path;
- no access/refresh token, PASETO, PII, or forecast payload is written to `localStorage`, `sessionStorage`, URL fragments, or `console` logs; horizon and table state remain non-sensitive URL state only;
- no user-controlled value is used as an unchecked redirect, raw HTML, or unsafe URL; no `dangerouslySetInnerHTML` is introduced;
- no new `VITE_*` secret is added; `apiFetch` remains the only auth/refresh boundary and query retry behavior does not retry 401/403/429;
- Zod validation is treated as UX validation only; mutation errors from the backend remain visible to the user.

- [ ] **Step 2: Fix any findings inline, re-run affected tests**

Run: `cd apps/web && bunx vitest run src/test/forecast`
Expected: PASS after fixes (if any).

- [ ] **Step 3: Commit if changes were made**

```bash
git add apps/web/src/features/forecast apps/web/src/app/"(application)"/forecast
git commit -m "fix(forecast): address frontend-security-review findings"
```

---

# Final — verification, whole-branch review & merge

### Task 23b: Final verification gates

**REQUIRED SKILL:** `verification-before-completion`

- [ ] **Step 1: Run architecture tests without infrastructure**

```bash
cd apps/api && ARCH_ONLY=1 bun test src/test/arch/
```

Expected: PASS with no failures. This is the only `ARCH_ONLY` command; it is
structural and does not validate forecast behavior.

- [ ] **Step 2: Run backend conventions**

```bash
cd apps/api && bun run check:conventions
```

Expected: PASS with no failures.

- [ ] **Step 3: Type-check the API**

```bash
cd apps/api && bunx tsc --noEmit -p .
```

Expected: no TypeScript errors.

- [ ] **Step 4: Run the real-infrastructure forecast suite**

```bash
cd apps/api && bun test src/test/forecast
```

Expected: PASS with no failures against real PostgreSQL and Redis.

- [ ] **Step 5: Run the complete API test suite**

```bash
cd apps/api && bun test
```

Expected: PASS with no failures against real PostgreSQL and Redis. This catches
process-wide mock leakage, singleton-state leakage, and regressions between the
forecast tests and other API modules.

- [ ] **Step 6: Run the repository gate from repo root**

```bash
bunx turbo run gate
```

Expected: PASS with no failures. The repository gate does **not** run the API
full behavioral test suite; Steps 4 and 5 are mandatory and cannot be inferred
from this gate.

### Task 23c: Final FE plan/spec consistency review

**REQUIRED SKILL:** `frontend-dev-flow`, `frontend-ui-design`, `frontend-testing`,
`frontend-security-review`, `frontend-type-safety`, `writing-plans`

This is a document gate, not an implementation step. It must be completed after the
FE design/security/test tasks are reviewed and before any claim that the feature is
complete.

- [ ] **Step 1: Verify Task 17c is the final data-layer contract**

Confirm every Task 18+ instruction uses `forecastKeys`, `normalizeForecastQuery`, the
normalized route `validateSearch`/`loaderDeps`, `useForecastQuery`, the complete URL table
state setters, API sort mapping (`fg_code` → `code`), and `forecastKeys.all` invalidation.
Any earlier snippet that uses local defaults inside the hook, direct `useForecast` list
unpacking, an `as QueryForecastDTO` cast, a duplicate query key, or a no-op setter must be
marked **historical/superseded** or removed from the active execution path.

- [ ] **Step 2: Verify final UI coverage**

Check the active task sequence explicitly covers period-grid, toolbar Period/Horizon/status/
sorting/page-size controls, add-ratio popover and Mother Formula preview, `%SAFETY` dialog,
reset confirmation dialog, global/per-FG run dialog, and finalize dialog. Confirm the old
`manual-override-cell.tsx` and `window.confirm()` snippets are historical only and that
Task 18c + 18d + 19c are executed as one FE UI batch.

- [ ] **Step 3: Verify final testing coverage**

Confirm dedicated hook/query tests remain separate from component tests. Component tests
must cover interaction, permission-gated controls, finalized read-only behavior, loading,
error, and empty states. Settings permission behavior must be tested at component level;
route-guard tests alone are insufficient.

- [ ] **Step 4: Verify final security/type-safety instructions**

Confirm the plan requires component-level `<Can>` guards, shared `handleApiFormError` usage,
no token/sensitive-data exposure, no unsafe rendering/redirects/secrets, explicit mutation
generics, and no unchecked casts in production feature code.

- [ ] **Step 5: Record the review result**

The result must state: **design and SSR/data-layer instructions were reviewed and updated;
SSR was not executed**. Do not mark any implementation checkbox complete, do not claim tests
passed, and do not describe source code as implemented unless a separate execution session
actually performed and verified it.

---

### Task 24: Whole-branch review

**REQUIRED SKILL:** `requesting-code-review`

- [ ] **Step 1:** Invoke `requesting-code-review` for the full `feature/fg-forecasting` branch diff against `main`. Confirm both SOP Compliance tables in the spec are satisfied by the actual committed code (not just the plan).

### Task 25: Finish the branch

**REQUIRED SKILL:** `finishing-a-development-branch`

- [ ] **Step 1:** Invoke `finishing-a-development-branch` to open the PR to `main` once Task 24's findings are resolved.

---

## Self-Review Notes (writing-plans checklist, already applied above)

- **Spec coverage:** every spec section has a task — Database Design → Task 1; Shared Contracts → Task 2; API Contract → Tasks 8–9, 15; Business Rules/Formula and concurrency → Tasks 5–7d/10; Error Catalog and all ten endpoints → Task 11; RBAC → Tasks 2, 9, 11, 21; Frontend section → Tasks 14–22; exact final gates → Task 23b.
- **Type consistency verified:** `fg_id` (not `product_id`) is consistent from `RequestForecastSchema` through service/controller/route inline picks and every FE consumer. Shared schemas import canonical enum schemas from `enums.ts`; `ForecastModelKey` matches those values, including ETS/THETA/AUTO. Every exported schema has an `XDTO`, mutation responses use shared response DTOs, and both BE/FE lists use `PaginatedResponse<ResponseForecastDTO, QueryForecastDTO>` directly with the `query` field retained.
- **No known correctness deferral:** Task 7d is the authoritative executable
  service implementation for locking, ownership, cleanup, rollback, and races;
  the historical Task 7/7c snippets cannot be committed independently. Named
  test matrices state exact outcomes even where additive totals are unstable.

### Addendum self-review (2026-07-27, FE Reference-Alignment — Tasks 7c/13/14b/17b/18c/18d/19c/22b)

- **Spec coverage:** every gap in the spec addendum's "Gap analysis vs reference" table has a task — period grid → 18c; safety-ratio edit → 13 (field) + 18d (dialog); toolbar Period/Horizon → 17b (state) + 18d (controls); per-row run + `model_used` → 19c; reset dialog → 18d; sales history → 13 (field) + 18c (`sales-history` column); mother-formula correctness the popover depends on → 7c.
- **Type consistency verified:** `add_ss_ratio`/`sales_history` land on `ResponseForecastSchema` in Task 13 and are consumed with the same names in Task 18c's `columns.tsx`/`SkuCell` and Task 22b's fixture — no renaming across the boundary. `AddRatioPopover` (18c) only ever sends `{fg_id, month, year, additional_ratio}` to `useFormForecastManualUpdate`, never `final_forecast` — consistent with Task 7c's fix being scoped to the direct-`final_forecast` path, not the ratio path.
- **Dependency order verified:** 18c reads `row.sales_history`/`row.add_ss_ratio`, both added in 13 — 13 must land before 18c (stated in Global Constraints #5). 18c and 18d modify `components/index.tsx` in sequence (18c leaves it in a transiently-broken state referencing `periods`/`onEditSafetyRatio`; 18d's Step 3 is the full corrected file) — these two must execute back-to-back, not interleaved with unrelated tasks. 19c adds the `fg_id`/`fg_name` props `columns.tsx`'s `SkuCell` (18c) already calls `<RunForecastDialog>` with — 18c/18d/19c should land as one batch before running any type-check that's meant to pass cleanly.
- **No placeholders:** every addendum step contains complete code, matching the actual current working-tree file contents (not the original Tasks 14–19's now-superseded sketches) as the base for each diff.

### Addendum self-review (2026-07-29, Post-merge code-review fixes)

Branch `bugfix/forecast-review-fixes`, commits `ba6f0f5` (BE) and `532aaf2`
(FE), out-of-band from this plan — triggered by a `backend-code-review` +
`frontend-code-review` pass over the already-merged module, not by a new
task in this plan. Full rationale in the matching spec addendum
(`docs/superpowers/specs/2026-07-24-fg-forecasting-design.md`, "Addendum
(2026-07-29)").

**Superseded snippets in this plan:** every `SkuCell`/`RowActions`
implementation shown above (Task 18c line ~5079, Task 19c line ~5096, and
any intermediate `RunForecastDialog`/`ResetConfirmDialog` mount inside those
cells) reflects the pre-2026-07-29 per-row-mounted-dialog design. The
current `columns.tsx` no longer mounts either dialog inside `SkuCell`/
`RowActions` — both take an `onRun`/`onReset` callback instead, and
`ForecastList` (`components/index.tsx`) owns a single lifted `runRow`/
`resetRow` state pair driving one shared dialog instance each. Do not use
the snippets above as a reference for either component going forward; read
the current working-tree files instead.

No other task in this plan (schema, service, routes, hooks) is affected —
`run()`'s transaction timeout and `get()`'s dead `sortBy` branch are
service-internals not shown as committable snippets in this plan's tasks.

## Addendum (2026-07-30): Current Implementation Reconciliation

This addendum supersedes conflicting task snippets while preserving the plan as
historical execution context.

- Actual engine file: `forecast.engine.ts`; tests live at
  `apps/api/src/test/forecast/forecast.engine.test.ts`.
- Public identifiers: `fg_slug`/`fg_slugs`; `fg_id` is internal database state.
- Default horizon: `4`; maximum: `12`.
- Route surface: 12 endpoints, including async enqueue/status and bulk reset.
- `POST /forecast/run` returns `202` with `ResponseForecastRunEnqueueDTO`.
  Worker completion/failure is read through `ResponseForecastRunStatusDTO`.
- Frontend status polling exists at 1.5-second intervals and clears the job at
  a terminal state, but completion invalidation/result notification,
  failed-job atom propagation, and full-lifecycle pending dialog behavior are
  not implemented.
- Global persistence uses independent 500-FG transactions. Earlier chunks
  remain committed when a later chunk fails; this replaces the old whole-run
  atomicity assumption.
- Status filters select FGs on the anchor period only. Horizon reads include
  all statuses for selected FGs.
- `system_ratio` is bounded to `-99999.99..99999.99`; targeted overflow is
  rejected and global overflow is reported through skipped FGs.
- Bulk reset uses the inline derivative
  `Required<Pick<RequestForecastDTO, "fg_slugs" | "month" | "year">>`.
- Reset operations use exact-key locks and transactional activity logging.
- Reset controllers currently add a second fail-safe activity row after the
  transactional service log; this duplicate is cosmetic, while the service
  transaction remains the durable audit boundary.
- Mutable run rows use the latest engine base while retaining current manual
  ratios; finalized rows remain unchanged.
- Finalized cells are non-interactive. The adjustment popover also blocks
  native submission when directly mounted with a finalized month.

Historical task groups most affected: Tasks 2, 4/4b, 5, 6, 8/9, 11, 15,
17b/17c, 18c, 19/19c, and 22/22b. Read current source and the matching design
addendum instead of copying those old snippets.

Verification captured on 2026-07-30:

- Backend full suite: 1522 passed.
- Frontend full suite: 609 passed.
- Forecast backend targeted suite: 175 passed.
- Shared Forecast schema suite: 37 passed.
- Backend and frontend typecheck/check commands passed.
