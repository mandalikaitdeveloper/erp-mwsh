# FG Forecasting Design

## Status

Draft — brainstormed 2026-07-24 on `feature/fg-forecasting` (off `main`). Reference
implementation analyzed: `/Users/mandalika/Documents/PERFORMENCE/api/src/module/application/forecast`
(a prior, working codebase's forecast engine — port + adapt, not reuse directly).

## Goal

Build a demand-forecasting engine for Finish Goods: given historical monthly
issuance (`FGIssuance`, already shipped) and per-FG parameters
(`FinishGoodForecastParam`, already shipped — `z_value`, `lead_time`,
`distribution_percentage`, `safety_percentage`), produce a rolling monthly
forecast + safety stock + reorder ("need produce") number per FG, with manual
PIC override and period lock.

This closes the gap: both input tables already exist and are populated (FG
catalog params, FG issuance history), but no engine anywhere in this repo
reads them together. Nothing here is a scope split by FG/RM — RM is
explicitly out of scope (no BOM/recipe linking FG→RM exists in this repo, so
RM demand cannot be derived; RM's `is_can_forecast` flag stays an orphaned
flag for a future, separate effort).

## Product Decisions

Confirmed with user during brainstorming (2026-07-24):

1. **One module, not FG-forecast/RM-forecast split.** Lives at root level,
   sibling to `inventory`, `warehouse`, etc. — not nested inside
   `inventory/fg/`. FG-only in Fase 1.
2. **History input = `FGIssuance.qty` summed across all channels per month.**
   The reference engine only had a single `type: ALL` dimension; our
   `FGIssuance` is properly per-channel (`IssuanceChannel`). Per-channel
   forecasting was considered and rejected — one number per FG per month.
3. **Full parity with the reference's feature set in Fase 1** — not a
   read-only cut-down. Run engine + manual override (`updateManual`,
   `upsertSafetyRatio`) + finalize/lock + reset, all in one plan.
4. **Drop `ForecastPercentage`** (reference's global month/year annotation
   table) — confirmed unused in any calculation in the reference, display-only
   noise. Not carried over; add later if an actual consumer shows up.
5. **Drop the "Others" product segmentation** (reference's accessory/core
   product split via a `product_type.slug` denylist) — business-specific to
   the old codebase's catalog, no equivalent concept needed here.
6. **`lead_time` unit = days, default 30** (reference default was 14 and the
   unit was ambiguous — confirmed with user as days; this repo's existing
   `FinishGoodForecastParam.lead_time` default of `14` is also being corrected
   to `30` as part of this work).
7. **Safety-stock lead-time term is a global, user-controlled toggle** — a
   new singleton `ForecastSetting.use_lead_time` boolean, not a per-FG field.
   One switch changes the formula for every FG.

## Architecture

### Backend boundary

New module `apps/api/src/modules/application/forecast/` — sibling to
`inventory`, `warehouse`, `outlet`, etc., mounted in `app.routes.ts`:

```ts
appRoutes.route("/forecast", forecastRoute);
```

Files: `forecast.schema.ts` (re-exports `@erp/shared`), `forecast.service.ts`,
`forecast.controller.ts`, `forecast.route.ts`, plus `forecast/engine.ts` for
the pure-math forecasting algorithms (framework-agnostic, no Prisma import —
ported near-verbatim from the reference's `engines.ts`).

Only `forecast.service.ts` imports `config/prisma` / `@prisma/client` (D1).
It reads `FinishGood`, `FinishGoodForecastParam`, `FGIssuance`, `FGStock` —
all owned by the `inventory` module's Prisma models, read-only, no
cross-feature **service** import (S1) — this module never imports
`inventory/fg/fg.service.ts`.

### Frontend boundary

Root-level, not under Inventory in the sidebar:
- Route: `apps/web/src/app/(application)/forecast/index.tsx` (list) +
  `forecast/settings.tsx` (the `use_lead_time` toggle page).
- Feature logic: `apps/web/src/features/forecast/` — `forecast.schema.ts`
  (imports `@erp/shared`), `forecast.service.ts`, `forecast.queries.ts`,
  `use.forecast.ts`, `components/`.
- New sidebar entry `Forecast` sibling to `Inventory` in `sidebar.config.ts`.

### Data flow

```
FGIssuance (per channel, per month)
        │  sum across channels
        ▼
Engine (SMA / WMA / Holt-Linear / Holt-Winters / Linear-Regression / AUTO)
        │  + FinishGoodForecastParam (z_value, lead_time, distribution%, safety%)
        │  + ForecastSetting.use_lead_time
        ▼
Forecast (base_forecast, final_forecast, trend, need_produce)
        │
        ├── FGSafetyStock (mae, ss_qty, ss_ratio, per fg × month × year)
        │
        └── PIC manual override (additional_ratio, final_forecast) → status ADJUSTED
                │
                └── Finalize → status FINALIZED (period lock)
```

`FGStock.qty` (current period stock, already shipped) is read for
`need_produce = max(0, final_forecast_M1 - current_stock)`.

## Database Design

```prisma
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

enum ForecastTrend  { UP DOWN STABLE }
enum ForecastStatus { DRAFT FINALIZED ADJUSTED }
enum ForecastModel  { SIMPLE_MOVING_AVERAGE WEIGHTED_MOVING_AVERAGE EXPONENTIAL_SMOOTHING HOLT_WINTERS LINEAR_REGRESSION AUTO }
```

`ForecastSetting` is a singleton row (`id` pinned to `1`, seeded once,
upsert-only in the service — no generic key/value settings framework; this is
the only global flag the feature needs, YAGNI applies to anything more
general).

### Migration alongside this feature

- `FinishGoodForecastParam.lead_time` default changes `14` → `30` (product
  decision #6). Existing rows keep their stored value; only the column
  default changes for future inserts.

### Index justification (backend-database gate)

- `Forecast`: `@@unique([fg_id, month, year])` is the natural key, the
  upsert conflict target, AND (since `fg_id` leads the composite) already
  serves every per-FG lookup — including batched `fg_id IN (...)` reads with
  trailing `month`/`year` equality (`detail`, the bulk fetch inside `run`,
  reset). A separate `@@index([fg_id, ...])` would be a dead duplicate of
  this unique index, so none is added.
- `@@index([is_latest, status, year, month])` — the list endpoint
  (`QueryForecastSchema`) always filters `is_latest: true` (equality, every
  call) and optionally `status` (equality) within a `year`/`month` period
  window; equality columns lead the composite ahead of the range columns.
- `@@index([year, month, need_produce])` — supports sorting the list by
  reorder urgency (`need_produce` desc) within a period, the one sort the
  Frontend section calls out. **Default sort is by FG `code`/`name`
  (join-side, already indexed by the `inventory/fg` module — no new index
  needed here)**; `need_produce` is the only alternate sort this feature
  introduces, so it gets its own composite rather than being left
  unindexed.
- `FGSafetyStock`: `@@unique([fg_id, month, year])` — same shape, one row per
  FG per period, used both as lookup key (including batched `fg_id IN (...)`
  reads) and upsert conflict target. No additional index needed for the same
  reason as `Forecast` above.

## Shared Contracts (`@erp/shared/src/forecast/forecast.schema.ts`)

Four-pair contract (Request/Response/Query/Param), per `backend-schema-dto` /
`frontend-schema-dto` — BE and FE both import directly from here, no local
mirrors:

```ts
export const RunForecastRequestSchema = z.object({
  fg_id: z.string().uuid().optional(),
  start_month: z.coerce.number().int().min(1).max(12),
  start_year: z.coerce.number().int().min(2000).max(2100),
  horizon: z.coerce.number().int().min(1).max(12).default(12),
  model_used: z.enum([
    "SIMPLE_MOVING_AVERAGE", "WEIGHTED_MOVING_AVERAGE", "EXPONENTIAL_SMOOTHING",
    "HOLT_WINTERS", "LINEAR_REGRESSION", "AUTO",
  ]).default("AUTO"),
});

export const QueryForecastSchema = z.object({
  search: z.string().optional(),
  status: z.enum(["DRAFT", "FINALIZED", "ADJUSTED"]).optional(),
  sortBy: z.enum(["code", "need_produce"]).default("code"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
  page: z.coerce.number().int().positive().default(1),
  take: z.coerce.number().int().positive().max(500).default(25),
  horizon: z.coerce.number().int().min(1).max(12).default(12),
  start_month: z.coerce.number().int().min(1).max(12).optional(),
  start_year: z.coerce.number().int().min(2000).max(2100).optional(),
});

export const ParamForecastSchema = z.object({ fg_id: z.string().uuid() });

export const FinalizeForecastRequestSchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2000).max(2100),
});

export const DeleteForecastByPeriodQuerySchema = FinalizeForecastRequestSchema;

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

export const ForecastSettingRequestSchema = z.object({ use_lead_time: z.boolean() });
export const ForecastSettingResponseSchema = ForecastSettingRequestSchema.extend({
  updated_by: z.string().nullable(),
  updated_at: z.coerce.date(),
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
  monthly_data: z.array(z.object({
    month: z.number(), year: z.number(),
    base_forecast: z.number(), final_forecast: z.number().nullable(),
    trend: z.enum(["UP", "DOWN", "STABLE"]),
    status: z.enum(["DRAFT", "FINALIZED", "ADJUSTED"]).nullable(),
    is_actionable: z.boolean(),
    additional_ratio: z.number(),
    system_ratio: z.number(),
    model_used: z.string().nullable(),
    actual_sales: z.number().nullable(),
  })),
  safety_stock_summary: z.object({
    safety_stock_quantity: z.number().nullable(),
    safety_stock_ratio: z.number().nullable(),
    mean_absolute_error: z.number().nullable(),
    last_updated: z.coerce.date().nullable(),
  }).nullable(),
});
```

Per R005 Iron Law: no derived `RequestCreate*`/`RequestUpdate*` exports.
`DTO` types via `z.input` for Request/Query/Param, `z.infer` for Response,
matching the existing `packages/shared` convention.

## API Contract

| Method | Path | Body/Query | Permission |
|---|---|---|---|
| `POST` | `/forecast/run` | `RunForecastRequestSchema` | `forecast:run` |
| `GET` | `/forecast` | `QueryForecastSchema` | `forecast:read` |
| `GET` | `/forecast/:fg_id` | `ParamForecastSchema` | `forecast:read` |
| `GET` | `/forecast/export` | `QueryForecastSchema` | `forecast:read` |
| `PATCH` | `/forecast/manual-update` | `UpdateManualForecastRequestSchema` | `forecast:adjust` |
| `PATCH` | `/forecast/safety-ratio` | `UpsertSafetyRatioRequestSchema` | `forecast:adjust` |
| `PATCH` | `/forecast/finalize` | `FinalizeForecastRequestSchema` | `forecast:finalize` |
| `DELETE` | `/forecast/period` | `DeleteForecastByPeriodQuerySchema` (query) | `forecast:finalize` |
| `DELETE` | `/forecast/reset/:fg_id` | `ParamForecastSchema` | `forecast:adjust` |
| `GET` | `/forecast/settings` | — | `forecast:read` |
| `PUT` | `/forecast/settings` | `ForecastSettingRequestSchema` | `forecast:settings` |

Status codes: 200 for all reads/updates, 201 for `run` (creates/replaces
Forecast rows), 404 if `fg_id` not found or no `DRAFT`/`ADJUSTED` row exists
for the requested period, 400 if `run` finds zero anchor-month issuance data
across every candidate FG (mirrors reference's guard — nothing to forecast
from).

## Business Rules / Formula

**Engine** (`forecast/engine.ts`, ported from reference `engines.ts`,
unchanged math): `SIMPLE_MOVING_AVERAGE` (3-month window),
`WEIGHTED_MOVING_AVERAGE` (linear recency weighting), `EXPONENTIAL_SMOOTHING`
(Holt-linear, α=0.3, β=0.1), `HOLT_WINTERS` additive (season=12, falls back
to Holt-linear under 12 points), `LINEAR_REGRESSION` (OLS), `AUTO` (picks by
non-zero history count: ≥12 → Holt-Winters, ≥6 → Holt-linear, ≥3 → WMA, else
→ linear regression).

**History input**: `FGIssuance.qty` summed across all `IssuanceChannel`
rows, per FG per month, 14 months back from the anchor (`start_month - 1`).

**Safety stock**:
```
mae = mean absolute error of the engine's own fitted values vs actual history
safety_stock_qty = z_value × mae × (setting.use_lead_time ? sqrt(lead_time_days / 30) : 1)
safety_stock_ratio = first_forecast_value > 0 ? (safety_stock_qty / first_forecast_value) × 100 : 0
```

**Mother Formula** (final forecast, every read and every write funnels
through this):
```
final_forecast = base_forecast × (1 + (safety_stock_ratio + additional_ratio) / 100)
```
`additional_ratio` (the PIC manual add-on) only applies to the first/
"actionable" month of a run; later months in the horizon carry `0` unless a
PIC later runs `manual-update` against that specific future period.

**Need produce** (reorder signal, actionable month only):
```
need_produce = max(0, final_forecast_M1 - FGStock.qty_current_period)
```

**Locking**: `finalize` flips `DRAFT` → `FINALIZED` for every `Forecast` row
in a period; `FINALIZED` rows are not overwritten by a subsequent `run` (the
upsert `ON CONFLICT` only fires for rows still `DRAFT`/`ADJUSTED` — enforced
in the service, not at the DB constraint level, matching the reference's
soft-lock semantics). A manual `manual-update` against a `FINALIZED` period
is rejected with 409 — reopening requires deleting the period first
(`DELETE /forecast/period`), an explicit, audited action.

## Error Catalog

| Scenario | Status | Message shape |
|---|---|---|
| `run` with no active FG found (or single `fg_id` not found) | 404 | "FG tidak ditemukan / tidak aktif" |
| `run` finds zero issuance for anchor month across all candidates | 400 | "Tidak ada data issuance pada bulan anchor {m}/{y}" |
| `manual-update` / `safety-ratio` against a `FINALIZED` period | 409 | "Periode {m}/{y} sudah di-finalize, reopen dulu" |
| `manual-update` targeting a period with no existing `DRAFT`/`ADJUSTED` row | 404 | "Forecast untuk periode ini belum di-run" |
| `finalize` / `reset` / `period` on a period with zero rows | 200, `{ count: 0 }` | no-op, not an error (matches reference) |

## RBAC

New `forecast` group in `packages/shared/src/rbac/permissions.ts`:

```ts
forecast: {
  read:           { key: "forecast:read",     description: "Lihat data forecast FG" },
  run:            { key: "forecast:run",      description: "Jalankan forecast engine" },
  adjust:         { key: "forecast:adjust",   description: "Override manual forecast & safety ratio per FG" },
  finalize:       { key: "forecast:finalize", description: "Finalize/lock periode forecast, reset periode" },
  settingsManage: { key: "forecast:settings", description: "Ubah pengaturan global forecast (lead_time toggle)" },
},
```

FE gating: route `beforeLoad` guard `requirePermission(PERMISSIONS.forecast.read)`
on the list route, `<Can perm={PERMISSIONS.forecast.run}>` on the Run button,
`<Can perm={PERMISSIONS.forecast.adjust}>` on inline edit controls, separate
`<Can perm={PERMISSIONS.forecast.settingsManage}>` gating the settings page —
pattern matches existing `inventory:fg-forecast:*` gating in
`apps/web/src/features/inventory/fg/components/form/edit.tsx`.

## Frontend

- List page: FG × period grid (mirrors reference's `GET /forecast` response
  shape) — `base_forecast`/`final_forecast` per month in the horizon window,
  `safety_stock`, `need_produce`, `current_stock`, sortable/searchable.
- Run dialog: `start_month`/`start_year`/`horizon`/`model_used` (or a single
  FG target via `fg_id`).
- Inline manual override: edit `final_forecast` or `additional_ratio` per FG
  per period (only for the actionable/current period — same restriction as
  BE).
- Settings page: single toggle (`use_lead_time`), gated by
  `forecast:settings`.
- Export button → CSV (same shape as reference's `export`, reusing
  `backend-export-csv` conventions if a dedicated export endpoint is added in
  the plan — otherwise Fase 1 ships without CSV export and it's a follow-up).

## Testing

- **Engine unit tests** (`forecast/engine.test.ts`): each of the 5 algorithms
  against known inputs (empty history, single point, all-zero, a synthetic
  trending series) + the `AUTO` dispatcher's threshold boundaries (2 vs 3 vs
  5 vs 6 vs 11 vs 12 non-zero points).
- **Service unit tests**: Mother Formula correctness (base × (1 + (ss% +
  add%)/100)), `need_produce` clamping at 0, lock rejection on `FINALIZED`
  periods, `lead_time` toggle changing (or not changing, when off) the
  safety-stock number.
- **Route integration tests** (`app.request`): RBAC gating per new permission
  key (401/403 fixtures per `rbac-permissions` skill, `is_system: false`),
  200/404/400/409 status matrix from the Error Catalog above.

## SOP Compliance — Backend (`docs/conventions/sop-design-rules.md`)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | `apps/api/.../forecast.schema.ts` re-exports `@erp/shared/forecast/forecast.schema`; no local `z.object` for wire schemas. |
| Schema 4-pair + Iron Law (R005) | yes | Request/Response/Query/Param exported per endpoint group above; no `RequestCreate*`/`RequestUpdate*` derived exports. |
| Mutation handler logActivity (R002) | yes | `run`, `manual-update`, `safety-ratio`, `finalize`, `period` delete, `reset`, `settings` PUT all call `logActivity`/`logActivityFor`, mirroring reference's `CreateLogger` calls. |
| ≥2 mutations → $transaction (R003) | yes | `run`'s bulk upsert into `Forecast` + `FGSafetyStock` wrapped in one `$transaction`; `finalize`/`deleteByPeriod` are single-table `updateMany`/`deleteMany` (N/A for those). |
| Single mutation try/catch (R007) | yes | `manual-update`/`safety-ratio`/`settings` PUT (single upsert each) map P2025/P2002 via `src/lib/prisma-errors.ts`. |
| ApiResponse not c.json (R004) | yes | All controller handlers return `ApiResponse.sendSuccess`. |
| Route default export (R006) | yes | `forecast.route.ts` exports the Hono instance as default. |
| DB-isolation — only service touches prisma (D1) | yes | Only `forecast.service.ts` imports `@prisma/client`/`config/prisma`; `engine.ts` is pure math, no Prisma import. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | route → controller → service → schema; standard 4-file suffixes; no import of `inventory/**` services (reads via own Prisma queries against shared models only). |
| Index design (backend-database) | yes | See "Index justification" above — `@@unique`/`@@index` named per query pattern; `sortBy`/`sortOrder` added to `QueryForecastSchema` and backed by `@@index([year, month, need_produce])` so the sort column isn't left unindexed (caught during `/backend-database` review). |
| Raw SQL safety (backend-service §B) | yes | Bulk upsert uses parameterized `Prisma.sql` + `Prisma.join` + `$executeRaw` (matching `fg/import/bulk/bulk.upsert.ts`), explicitly NOT the reference's `$executeRawUnsafe` string-interpolation pattern — flagged and rejected during brainstorming. |
| HTTP status codes (backend-controller-routes) | yes | See Error Catalog — 200/201/400/404/409 matrix, no manual 500. |
| Type safety — no any, Record<string, any>, bare Function (R001) | yes | Raw query rows get explicit row types; engine functions are fully typed `number[]` in/out. |
| Testing — unit + integration (backend-testing) | yes | See Testing section above. |
| Import pipeline (backend-import-pipeline) | N/A | No file import in this feature. |
| Export CSV (backend-export-csv) | advisory | CSV export is a Fase-1-optional follow-up per Frontend section; if included in the plan, follows `backend-export-csv` (CSV not XLSX, UTF-8 BOM+CRLF, `EXPORT_MAX_ROWS` cap). |

## SOP Compliance — Frontend (`docs/conventions/frontend-sop-design-rules.md`)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | yes | Standard TS across `features/forecast/**`, enforced at plan/implementation time. |
| Return type `unknown` — use specific DTO (F006) | yes | Service functions return `ResponseForecastDTO`/typed arrays, never bare `unknown`. |
| Mutation-hook naming (F002) | yes | `useFormForecastManualUpdate`, `useActionRunForecast`, `useActionFinalizeForecast`, `useFormForecastSettings` — `useForm*`/`useAction*`, not bare `use[X]`. |
| Component ≤400 lines (F003, advisory) | advisory | List grid component split per `component-refactoring` guidance if it grows past 400 lines (period columns are dynamic width — flagged as a likely split candidate at implementation time). |
| useMutation explicit generic (F004) | yes | Every `useMutation` call given explicit `<ResponseDTO, ApiClientError, RequestDTO>`. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | yes | `features/forecast/forecast.schema.ts` imports directly from `@erp/shared/forecast/forecast.schema`; no local mirror. |
| No cross-feature .service.ts import (FS1) | yes | Forecast FE feature is self-contained; no import of `features/inventory/**/*.service.ts`. |
| Layer direction (FL1-FL3) | yes | `forecast.schema.ts` → `forecast.service.ts` → `forecast.queries.ts` → `use.forecast.ts` → `components/`. |
| Leaf-prefix naming (FN1) | yes | Files live directly under `features/forecast/` (no nested `forecast/forecast/` repeat), matching flat root-module placement. |
