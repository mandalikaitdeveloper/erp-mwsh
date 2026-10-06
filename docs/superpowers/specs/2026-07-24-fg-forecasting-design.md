# FG Forecasting Design

## Status

Implemented — brainstormed 2026-07-24 on `feature/fg-forecasting` (off `main`), amended
2026-07-27 to add **ETS and THETA** and the **FE Reference-Alignment** design.
Reconciled through 2026-07-30. The original body and embedded snippets remain
implementation history. The July 30 addendum describes that dated implementation;
its fixed history length and persisted production-need claims are superseded by
the [current Forecast contract](../../../apps/api/docs/application/forecast/README.md)
and [current Settings contract](../../../apps/api/docs/application/forecast/settings/README.md),
including configurable windows and the October 5 gross-demand/read-projection allocation.
Reference
implementation analyzed: `/Users/mandalika/Documents/PERFORMENCE/api/src/module/application/forecast`
(a prior, working codebase's forecast engine — port + adapt, not reuse directly).

## Goal

Build a demand-forecasting engine for Finish Goods: given historical monthly
issuance (`FGIssuance`, already shipped) and per-FG parameters
(`FinishGoodForecastParam`, already shipped — `z_value`, `lead_time`,
`distribution_percentage`, `safety_percentage`), produce a rolling monthly
forecast + safety stock + reorder ("need produce") number per FG, with manual
PIC override and period lock. As of 2026-07-27, the engine exposes seven
statistical models — `SIMPLE_MOVING_AVERAGE`, `WEIGHTED_MOVING_AVERAGE`,
`EXPONENTIAL_SMOOTHING`, `HOLT_WINTERS`, `LINEAR_REGRESSION`, `ETS`, and
`THETA` — while `AUTO` is a dispatcher across those models, not an eighth
statistical model. The FE Reference-Alignment presents their output as the
period-grid workflow defined in the Frontend section and addendum.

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
- Feature logic: `apps/web/src/features/forecast/` — `forecast.service.ts`,
  `forecast.queries.ts`, `use.forecast.ts`, `components/`. Every FE forecast
  file imports schemas and DTOs directly from
  `@erp/shared/forecast/forecast.schema`; there is no local
  `apps/web/src/features/forecast/forecast.schema.ts` re-export boundary.
- New sidebar entry `Forecast` sibling to `Inventory` in `sidebar.config.ts`.

### Data flow

```
FGIssuance (per channel, per month)
        │  sum across channels
        ▼
Engine (SMA / WMA / Holt-Linear / Holt-Winters / Linear-Regression / ETS / THETA)
        │  AUTO dispatches to a statistical model by non-zero history count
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

### Search strategy

FG search uses `name contains insensitive` (backed by the GIN trigram index
on `finish_goods.name`) **OR** `code startsWith insensitive` (backed by the
existing unique B-tree on `finish_goods.code`). Do not use `code contains` —
it would require a trigram index on code. The client controls which field the
search targets (a single search input matching either field).

### List query strategy (`GET /forecast`, `sortBy` branch)

`need_produce` lives on `Forecast` (per fg × month × year), not on
`FinishGood` — so which table drives pagination must switch with `sortBy`,
or the `@@index([year, month, need_produce])` index below is dead:

Three branches, no `is_latest` (design uses one mutable row per
`(fg_id, month, year)`, no revision columns):

- `sortBy=code` (default), **without** `status`: paginate from `FinishGood`
  (`skip`/`take`/`orderBy` on the catalog table), then batch-fetch
  `Forecast`/`FGSafetyStock`/`FGStock` rows for that page's `fg_id`s. `total` =
  `FinishGood.count(fgWhere)`.
- `sortBy=code` with **`status`**: paginate from `Forecast` for the anchor
  period, **joined to `FinishGood`** for catalog search and `code` ordering —
  not the reverse (paginate FG then join Forecast, which would miss the
  `where` predicate on `Forecast.status`). Use the same predicate for `count`;
  then batch-fetch the horizon data for the ordered `fg_id[]`. This is the
  **explicit active fix** for the pagination bug in the original design (which
  paginated `FinishGood` and sorted in memory — only correct on page 1).
- `sortBy=need_produce`: paginate from `Forecast` directly — `where: { year:
anchorYear, month: anchorMonth, status?, fg: fgWhere }`,
  `orderBy: { need_produce: sortOrder }`, `skip`/`take` — yielding an ordered
  `fg_id[]` page, then batch-fetch catalog + monthly-window data for exactly
  those ids, reassembled in that order (no in-memory re-sort — the DB already
  did it). `total` = `Forecast.count()` on the same `where`.

**Intentional consequence:** the branches have different `total` semantics —
`sortBy=need_produce`'s `total` only counts FGs with a `Forecast` row for the
anchor period (FGs never run drop out of that view entirely, which is
correct — "reorder urgency" is meaningless without a forecast). Likewise,
`sortBy=code` with `status` only counts FGs having that anchor-period status.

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
  base_forecast    Decimal         @db.Decimal(18, 2)
  final_forecast   Decimal         @db.Decimal(18, 2)
  system_ratio     Decimal?        @db.Decimal(7, 2)
  additional_ratio Decimal?        @db.Decimal(7, 2)
  absolute_error   Decimal?        @db.Decimal(18, 2)
  need_produce     Decimal         @default(0) @db.Decimal(18, 2)
  is_actionable    Boolean         @default(false)
  forecast_for     DateTime        @db.Date
  generated_in     DateTime        @db.Date
  adjusted_at      DateTime?
  updated_by       String?         @db.VarChar(100)
  created_at       DateTime        @default(now())
  updated_at       DateTime        @updatedAt

  fg FinishGood @relation(fields: [fg_id], references: [id], onDelete: Cascade)

  @@unique([fg_id, month, year])
  @@index([status, year, month])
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
  additional_ratio      Decimal  @default(0) @db.Decimal(7, 2)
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
  updated_by    String?  @db.VarChar(100)
  updated_at    DateTime @updatedAt

  @@map("forecast_settings")
}

enum ForecastTrend  { UP DOWN STABLE }
enum ForecastStatus { DRAFT FINALIZED ADJUSTED }
enum ForecastModel  { SIMPLE_MOVING_AVERAGE WEIGHTED_MOVING_AVERAGE EXPONENTIAL_SMOOTHING HOLT_WINTERS LINEAR_REGRESSION ETS THETA AUTO }
```

`ForecastSetting` is a singleton row (`id` defaults to `1`, seeded once,
upsert-only in the service). The additive migration enforces this invariant
with a named `CHECK (id = 1)`; the Prisma default alone does not prevent a
second row with another ID.

Final Forecast persistence is deliberately one mutable row per
`(fg_id, month, year)`. The unique key is the complete persistence contract;
this design has no revision columns and does not retain revision history.

### Database CHECK constraints

Prisma does not express these checks, so the additive migration adds named
constraints for both `forecasts` and `fg_safety_stocks`: `month BETWEEN 1 AND
12` and `year BETWEEN 2000 AND 2100`. It also enforces
`forecasts.additional_ratio BETWEEN -100 AND 999.99` when non-null and
`fg_safety_stocks.additional_ratio BETWEEN -100 AND 999.99`.

`system_ratio` is stored in **percentage points**: `25` means 25%, never
`0.25`. It may be negative or greater than 100 because the forecast delta can
have either shape, so there is intentionally no `CHECK (system_ratio BETWEEN 0
AND 100)`. `Decimal(7,2)` supplies DB capacity from `-99999.99` through
`99999.99`, while manual ratios receive the tighter business checks above.

### Migration workflow and corrective migration

- `FinishGoodForecastParam.lead_time` default changes `14` → `30` (product
  decision #6). Existing rows keep their stored value; only the column
  default changes for future inserts.
- The existing applied migration `20260724102552` is immutable. All corrective
  database changes use a new additive migration — never edit the old migration
  or add statements to it.
- Workflow: `bunx prisma migrate dev --create-only --name
harden_forecast_database_contract`, review the full generated SQL to reject
  destructive or out-of-scope statements, apply with `bunx prisma migrate
deploy`, then run `prisma generate`.
- Only the intentional removal of obsolete `version`/`is_latest` columns,
  ratio/`updated_by` type changes (e.g. `Decimal(7,2)`, `VarChar(100)`), and
  the named CHECK / index statements below are allowed. Reject any ALTER that
  touches a table or column outside the forecast module scope.
- The prior accidental `DROP INDEX finish_goods_name_trgm` is corrected
  additively with `CREATE EXTENSION IF NOT EXISTS pg_trgm` and `CREATE INDEX IF
NOT EXISTS finish_goods_name_trgm ON finish_goods USING GIN (name
gin_trgm_ops)`. Apply the reviewed migration, then run `prisma generate`.

### Index justification (backend-database gate)

- `Forecast`: `@@unique([fg_id, month, year])` is the natural key, the
  upsert conflict target, AND (since `fg_id` leads the composite) already
  serves every per-FG lookup — including batched `fg_id IN (...)` reads with
  trailing `month`/`year` equality (`detail`, the bulk fetch inside `run`,
  reset). A separate `@@index([fg_id, ...])` would be a dead duplicate of
  this unique index, so none is added.
- `@@index([status, year, month])` — supports the status-filtered anchor-period
  list that paginates from `Forecast` and joins to `FinishGood` for code sort.
  Status leads because this query always supplies it; period-only queries use
  the natural-key index through `fg_id` when FG-scoped and the separate period
  sort index below for list access.
- `@@index([year, month, need_produce])` — supports sorting the list by
  reorder urgency (`need_produce` desc) within a period, the one sort the
  Frontend section calls out. **Default sort is by FG `code`/`name`
  (join-side, already indexed by the `inventory/fg` module — no new index
  needed here)**; `need_produce` is the only alternate sort this feature
  introduces, so it gets its own composite rather than being left
  unindexed. **This index is only reachable if `sortBy=need_produce`
  paginates from `Forecast` directly** (see "List query strategy" above) —
  an FG-first-paginate-then-sort-in-memory implementation never issues a
  query this index can serve; caught during `/backend-database` review of
  the first plan draft, which had exactly that bug.
- `FGSafetyStock`: `@@unique([fg_id, month, year])` — same shape, one row per
  FG per period, used both as lookup key (including batched `fg_id IN (...)`
  reads) and upsert conflict target. No additional index needed for the same
  reason as `Forecast` above.
- Search uses `FinishGood.name contains insensitive`, backed by the restored
  `finish_goods_name_trgm` GIN trigram index. `FinishGood.code` uses
  `startsWith insensitive`, not `contains`; its existing unique B-tree is the
  index for the anchored prefix predicate.
- Before merge, run `EXPLAIN ANALYZE` with representative seeded cardinality
  for: default list, status filter, name search, code prefix search,
  need-produce sort without status, need-produce sort with status, batch
  issuance history, and period stock. Large-table plans must avoid
  inappropriate sequential scans and sorts. Tiny test tables may rationally
  choose a sequential scan; `SET enable_seqscan = off` may supplement index
  eligibility checks but is never the sole proof. Add a separate
  `(status, year, month, need_produce)` composite only if measured plans show a
  material scan/sort issue for status+need-produce; do not add it speculatively.

## Shared Contracts (`@erp/shared/src/forecast/forecast.schema.ts`)

The shared file exports base schemas only. Every exported `XSchema` has an
`XDTO` pair: Request/Query/Param DTOs use `z.input`, while Response DTOs use
`z.infer`. Endpoint-specific body/query shapes are derived at the route
consumer with `.pick()` and `.required()`/`.refine()`; the shared file contains
no `.partial()`, `.pick()`, `.omit()`, `.merge()`, or `.extend()`, and exports no
operation-specific request aliases. This keeps one useful request base without
letting route defaults or endpoint requirements leak into unrelated consumers.

**Enum source:** `ForecastTrend`/`ForecastStatus`/`ForecastModel` are new
Prisma enums (Database Design above) — per `backend-schema-dto`'s canonical-enum
rule, their value arrays go in `packages/shared/src/enums.ts` (`FORECAST_TREND`,
`FORECAST_STATUS`, `FORECAST_MODEL`, alongside `STATUS`/`SupplierSource`/
`MOVEMENT_TYPE` etc. — same file, same pattern, confirmed live in
`supplier.schema.ts` importing `SupplierSource` from `../enums.js`), not
inline `z.enum([...])` literals inside `forecast.schema.ts` — caught during
`/backend-schema-dto` review of the first draft, which had them inline.

The canonical model array explicitly contains the seven statistical models and
the `AUTO` dispatcher in this order:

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

```ts
import { z } from "zod";
import {
  ForecastModelEnumSchema,
  ForecastStatusEnumSchema,
  ForecastTrendEnumSchema,
} from "../enums.js";

export const RequestForecastSchema = z.object({
  fg_id: z.string().uuid().optional(),
  start_month: z.number().int().min(1).max(12).optional(),
  start_year: z.number().int().min(2000).max(2100).optional(),
  horizon: z.number().int().min(1).max(12).optional(),
  model_used: ForecastModelEnumSchema.optional(),
  month: z.number().int().min(1).max(12).optional(),
  year: z.number().int().min(2000).max(2100).optional(),
  final_forecast: z.number().min(0).optional(),
  additional_ratio: z.number().min(-100).max(999.99).optional(),
  add_ss_ratio: z.number().min(-100).max(999.99).optional(),
});
export type RequestForecastDTO = z.input<typeof RequestForecastSchema>;

export const QueryForecastSchema = z.object({
  search: z.string().optional(),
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
});
export type QueryForecastDTO = z.input<typeof QueryForecastSchema>;

export const ParamForecastSchema = z.object({ fg_id: z.string().uuid() });
export type ParamForecastDTO = z.input<typeof ParamForecastSchema>;

export const RequestForecastSettingSchema = z.object({
  use_lead_time: z.boolean(),
});
export type RequestForecastSettingDTO = z.input<
  typeof RequestForecastSettingSchema
>;
export const ResponseForecastSettingSchema = z.object({
  use_lead_time: z.boolean(),
  updated_by: z.string().nullable(),
  updated_at: z.date(),
});
export type ResponseForecastSettingDTO = z.infer<
  typeof ResponseForecastSettingSchema
>;

const forecastSalesHistorySchema = z.object({
  month: z.number(),
  year: z.number(),
  actual_sales: z.number(),
});

const forecastMonthlyDataSchema = z.object({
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

const forecastSafetyStockSummarySchema = z.object({
  safety_stock_quantity: z.number().nullable(),
  safety_stock_ratio: z.number().nullable(),
  mean_absolute_error: z.number().nullable(),
  last_updated: z.date().nullable(),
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
  add_ss_ratio: z.number(),
  sales_history: z.array(forecastSalesHistorySchema).length(3),
  monthly_data: z.array(forecastMonthlyDataSchema),
  safety_stock_summary: forecastSafetyStockSummarySchema.nullable(),
});
export type ResponseForecastDTO = z.infer<typeof ResponseForecastSchema>;

export const ResponseForecastRunSchema = z.object({
  message: z.string(),
  processed_fg_count: z.number().int().nonnegative(),
  processed_record_count: z.number().int().nonnegative(),
  skipped_fg_count: z.number().int().nonnegative(),
  skipped_fgs: z.array(z.string()),
});
export type ResponseForecastRunDTO = z.infer<typeof ResponseForecastRunSchema>;

export const ResponseForecastMutationSchema = z.object({ message: z.string() });
export type ResponseForecastMutationDTO = z.infer<
  typeof ResponseForecastMutationSchema
>;

export const ResponseForecastCountSchema = z.object({
  count: z.number().int().nonnegative(),
});
export type ResponseForecastCountDTO = z.infer<
  typeof ResponseForecastCountSchema
>;

export const ResponseForecastResetSchema = z.object({
  forecast: z.number().int().nonnegative(),
  safety_stock: z.number().int().nonnegative(),
});
export type ResponseForecastResetDTO = z.infer<
  typeof ResponseForecastResetSchema
>;
```

`RequestForecastSchema` deliberately has no defaults. The run route applies
`.default(12)` and `.default("AUTO")` only after its `.pick()`, or the service
uses `body.horizon ?? 12` / `body.model_used ?? "AUTO"`. List defaults similarly
belong to the list route/service. A default on the shared optional base would
materialize fields in unrelated manual/safety/finalize derivatives and make the
base DTO misleading.

`monthly_data.model_used` validates against the canonical model enum, which
includes `AUTO`. The service normally emits the actual selected statistical
model after AUTO dispatch, but the wire validator intentionally remains the
single canonical enum contract.

`add_ss_ratio` maps from `FGSafetyStock.additional_ratio` for the forecast start
period identified by `start_month`/`start_year`. `sales_history` contains exactly
the three actual issuance periods immediately before that start period, summed
across channels and ordered oldest-first. `monthly_data` is separate and remains
forward-looking for the selected horizon; it does not contain those historical
periods.

Both manual-ratio inputs are inclusive at `-100` and `999.99`;
`final_forecast` independently remains non-negative. `Forecast.additional_ratio`
is the per-month manual forecast adjustment; `FGSafetyStock.additional_ratio`
is independently exposed as `add_ss_ratio`. `monthly_data.safety_stock_ratio`
and `monthly_data.add_ss_ratio` expose the inputs required for an exact FE
preview. Response `system_ratio` uses percentage points (`25` means 25%), but
is descriptive only and is never an input to the Mother Formula.

Per R005 Iron Law, all exported schemas above have matching DTOs and nested
helpers remain non-exported `const`s. No named derivative DTO is exported.

**`GET /forecast` list response = `PaginatedResponse<ResponseForecastDTO,
QueryForecastDTO>`** (`{ items, total, page, take, query }`, from
`@erp/shared/types` — same generic every other list endpoint in this codebase
uses, e.g. `supplier.service.ts`'s `list()`). No feature-local
`ResponseListForecastSchema` or ad-hoc `{ data, total }` wrapper — caught
during `/backend-service` review of the first plan draft, which had exactly
that ad-hoc shape (wrong field name `data` instead of `items`, and dropped
`page`/`take`/`query` entirely).

## API Contract

| Method   | Path                      | Body/Query validation                                                                                                   | Response Schema / DTO                                                                   | Status | Permission          |
| -------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------ | ------------------- |
| `POST`   | `/forecast/run`           | route-derived run pick from `RequestForecastSchema`, required start period; service defaults horizon/model              | `ResponseForecastRunSchema` / `ResponseForecastRunDTO`                                  | `201`  | `forecast:run`      |
| `GET`    | `/forecast`               | `QueryForecastSchema` directly                                                                                          | `PaginatedResponse<ResponseForecastDTO, QueryForecastDTO>`                              | `200`  | `forecast:read`     |
| `GET`    | `/forecast/:fg_id`        | `ParamForecastSchema` + route-derived required `{ month, year }` and optional `horizon` pick from `QueryForecastSchema` | `ResponseForecastSchema` / `ResponseForecastDTO`                                        | `200`  | `forecast:read`     |
| `PATCH`  | `/forecast/manual-update` | route-derived exact-one manual pick from `RequestForecastSchema`                                                        | `ResponseForecastMutationSchema` / `ResponseForecastMutationDTO`                        | `200`  | `forecast:adjust`   |
| `PATCH`  | `/forecast/safety-ratio`  | route-derived required safety pick from `RequestForecastSchema`                                                         | `ResponseForecastMutationSchema` / `ResponseForecastMutationDTO`                        | `200`  | `forecast:adjust`   |
| `PATCH`  | `/forecast/finalize`      | route-derived required `{ month, year }` pick from `RequestForecastSchema`                                              | `ResponseForecastCountSchema` / `ResponseForecastCountDTO`                              | `200`  | `forecast:finalize` |
| `DELETE` | `/forecast/period`        | route-derived required `{ month, year }` pick from `QueryForecastSchema`                                                | `ResponseForecastResetSchema` / `ResponseForecastResetDTO` (`forecast`, `safety_stock`) | `200`  | `forecast:finalize` |
| `DELETE` | `/forecast/reset/:fg_id`  | `ParamForecastSchema`                                                                                                   | `ResponseForecastResetSchema` / `ResponseForecastResetDTO`                              | `200`  | `forecast:adjust`   |
| `GET`    | `/forecast/settings`      | none                                                                                                                    | `ResponseForecastSettingSchema` / `ResponseForecastSettingDTO`                          | `200`  | `forecast:read`     |
| `PUT`    | `/forecast/settings`      | `RequestForecastSettingSchema` directly                                                                                 | `ResponseForecastSettingSchema` / `ResponseForecastSettingDTO`                          | `200`  | `forecast:settings` |

The manual route derives exactly:

```ts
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
```

The FE service and mutation hook mirror this exactly-one contract at the
TypeScript boundary without exporting a named operation-specific DTO. Both
consumers use this inline variable type:

```ts
Required<Pick<RequestForecastDTO, "fg_id" | "month" | "year">> &
  (
    | {
        final_forecast: NonNullable<RequestForecastDTO["final_forecast"]>;
        additional_ratio?: never;
      }
    | {
        final_forecast?: never;
        additional_ratio: NonNullable<RequestForecastDTO["additional_ratio"]>;
      }
  )
```

This prevents FE callers from omitting both override fields or sending both
fields. Runtime validation remains authoritative in the backend route
derivative. The FE service stays a thin `apiFetch` transport and does not
selectively parse only some request payloads.

Run, safety-ratio, finalize, detail, and period-delete schemas follow the same
consumer derivation rule in `forecast.route.ts`; none is exported from the
shared schema. The detail derivative requires `month`/`year`, preserves optional
`horizon`, and defaults the horizon to 12 in the controller/service when absent.
Controllers use inline `Pick<RequestForecastDTO, ...>` /
`Pick<QueryForecastDTO, ...>` types matching those validated route derivatives,
never named derivative DTO exports.

`GET /forecast/export` is **not** part of this table — CSV export is a
Fase-1-optional follow-up (see Frontend section + SOP Compliance
`backend-export-csv` row, marked advisory); an earlier draft of this table
listed it as shipped, which didn't match the plan (no export route/handler
exists there) — caught during `/backend-schema-dto` review.

Status codes: 200 for all reads/updates, 201 for `run` (creates/replaces
Forecast rows), 422 for every Zod body/query/param validation failure through
`validate()` (the project validator default), 404 if `fg_id` is absent or no
forecast row exists for the requested period, 409 for a finalized-row conflict,
and 400 only when `run` finds zero eligible candidates with positive issuance
in the exact anchor month.

Run counts have one meaning across service, controller logs, and FE notices:
`processed_fg_count` is the number of distinct FGs with at least one row
successfully persisted by the guarded upsert; `processed_record_count` is the
number of FG-month rows actually persisted; `skipped_fg_count` always equals
`skipped_fgs.length`. Candidate rows blocked by a FINALIZED conflict are not
counted as processed.

## Business Rules / Formula

**Engine:** all seven statistical models are explicitly selectable. The legacy
five remain available with their existing behavior: `SIMPLE_MOVING_AVERAGE`
(3-month window), `WEIGHTED_MOVING_AVERAGE` (linear recency weighting),
`EXPONENTIAL_SMOOTHING` (Holt-linear, α=0.3, β=0.1), `HOLT_WINTERS` additive
(season=12, falling back to Holt-linear under 12 points), and
`LINEAR_REGRESSION` (OLS). `ETS` performs grid-search parameter selection over
Holt-linear/Holt-Winters candidates and returns the best fitted candidate.
`THETA` implements Theta(0,2) without seasonal decomposition. `AUTO` is not a
statistical model; it dispatches by non-zero history count: fewer than 3 points
→ `LINEAR_REGRESSION`, 3–5 → `WEIGHTED_MOVING_AVERAGE`, 6–11 → `THETA`, and
12 or more → `ETS`.

**Eligibility and history input**: the anchor is exactly one calendar month
before `start_month`/`start_year`, including the January boundary (January 2026
anchors to December 2025). An FG is eligible only when its summed issuance
across all channels in that exact anchor month is greater than zero. Older
non-zero history never makes an FG eligible by itself. A mixed global run skips
ineligible FGs and processes eligible FGs; a single ineligible target or a run
whose candidates are all ineligible returns 400. For eligible FGs, engine input
is `FGIssuance.qty` summed across channels per month for the 14-month lookback
ending at the anchor, with missing months represented as zero.

**Decision (2026-07-28): no M-1+M anchor fallback.** The reference
implementation (`PERFORMENCE/api/.../forecast.service.ts::run`) falls back to
the current month (M) when M-1 has no sales, to admit brand-new products into
their first-ever run. This was evaluated and explicitly **not ported**: M-1 is
the sole anchor by design — the forecast is a comparison against last month's
actual sales, not the still-incomplete current month, so an empty M-1 means
there is nothing meaningful to forecast from yet. The existing skip-in-bulk /
400-on-single-target eligibility behavior above is correct as-is and requires
no change.

**Safety stock**:

```
mae = mean absolute error of the engine's own fitted values vs actual history
safety_stock_qty = z_value × mae × (setting.use_lead_time ? sqrt(lead_time_days / 30) : 1)
safety_stock_ratio = first_forecast_value > 0 ? (safety_stock_qty / first_forecast_value) × 100 : 0
```

**Mother Formula and ratio ownership**:

```
Forecast.additional_ratio = per-month manual forecast adjustment
FGSafetyStock.safety_stock_ratio = system-computed safety ratio
FGSafetyStock.additional_ratio = manual added safety ratio = add_ss_ratio
effective_safety_ratio = safety_stock_ratio + add_ss_ratio
calculated final_forecast = is_actionable
  ? base_forecast × (1 + (effective_safety_ratio + Forecast.additional_ratio) / 100)
  : base_forecast × (1 + Forecast.additional_ratio / 100)
```

The safety-stock terms (`safety_stock_ratio`, `add_ss_ratio`) enter the
calculated `final_forecast` **only for the actionable (M1) row** — the single
`is_actionable = true` period per FG per run. Every non-actionable month
(M2..M-horizon) uses `Forecast.additional_ratio` alone; it never carries a
safety-stock component, in `run`, `updateManual`, and `upsertSafetyRatio`
alike. This mirrors the reference implementation
(`forecast.service.ts::run/get` in the sibling `PERFORMENCE` codebase), which
gates the same way, and matches FE, which only ever renders the safety-ratio
input/preview against the actionable cell. A `FGSafetyStock` row can still
exist for a non-actionable period (persisted by `run` for every month in the
horizon, or written directly by `upsertSafetyRatio` against an arbitrary
period) — its presence is not itself a signal to include the safety terms;
only `Forecast.is_actionable` on the target row decides.
`system_ratio` is the percentage change of the first forecast period vs the
last actual period, computed as `((first_forecast_val - last_actual) /
last_actual) × 100` when `last_actual > 0`, otherwise `0`. Stored as
percentage points: `25` means 25%, never `0.25`. It is descriptive
response/business data, may be negative or greater than 100, and is not part of
the Mother Formula. `run` computes it with the explicit `× 100`; for example,
last actual 100 and first base forecast 125 stores `system_ratio = 25`.
`Forecast.additional_ratio` is independent per month and defaults to zero when
no row exists. `FGSafetyStock` is likewise persisted once per FG/per forecast
period across the generated horizon for audit/data continuity: the run's
computed safety metrics may be the same across those rows, while each row
independently preserves its own `FGSafetyStock.additional_ratio` — but only
the actionable row's terms are ever summed into a `final_forecast`.
`FGSafetyStock.additional_ratio` is never copied to or from
`Forecast.additional_ratio`.
When `manual-update` supplies `final_forecast` directly, that exact value is
stored and returned; the mutation changes only `final_forecast`, status, and
audit fields, preserves `base_forecast` and both ratios, and bypasses formula
recomputation for that mutation.

**Need produce** (reorder signal, actionable month only):

```
need_produce = max(0, final_forecast_M1 - FGStock.qty_current_period)
```

`final_forecast_M1` here is the full Mother Formula output — safety terms and
`Forecast.additional_ratio` both included when the row is actionable. Both
`Forecast.need_produce` and `FGSafetyStock.need_produce` store this same
value; `run` computes it once per period and reuses that single number for
both tables rather than letting `FGSafetyStock` recompute independently from
a narrower ratio subset — the two must never be able to drift apart. The
response's top-level `need_produce` reads `Forecast.need_produce` (falling
back to `FGSafetyStock.need_produce` only if the anchor's `Forecast` row does
not exist yet), since `Forecast` is the authoritative row and `sortBy=
need_produce` pagination already keys off it.

This invariant binds every mutation that can change `final_forecast`, not only
`run`. `updateManual` and `upsertSafetyRatio` each recompute `need_produce`
from their own `resolvedFinal` (including the direct-`final_forecast` path,
where `need_produce` is derived from the stored value as-is, not a re-run
Mother Formula) and write it to `Forecast.need_produce` in the same
transaction as the rest of the mutation. `updateManual` mirrors the value into
`FGSafetyStock.need_produce` only when a row for that period already exists —
an `updateMany`, never an `upsert` — because a manual-ratio edit must not
create a `FGSafetyStock` row (see the "updateManual must not write safety
stock" invariant above). `upsertSafetyRatio` always has a `FGSafetyStock` row
by the time it computes `need_produce` (it upserts one), so it writes the
mirror unconditionally into that same upsert call. Letting either mutation
finish without touching `need_produce` — the earlier implementation's bug — is
a distinct failure from the write-both-tables invariant above: it means
`need_produce` (and any `sortBy=need_produce` ordering built on it) goes stale
the moment a manual or safety-ratio edit lands, and stays stale until the next
`run()` recomputes it from scratch — silently wrong reorder signal in the
meantime, not merely a drift between two tables.

**Locking and transaction ownership**: every state-dependent mutation owns one
interactive Prisma transaction. A typed, parameterized helper executes
`SELECT fg_id, month, year, status FROM forecasts WHERE ... FOR UPDATE`; no
unsafe SQL or interpolated identifier is permitted. `updateManual` and
`upsertSafetyRatio` lock the exact Forecast row, verify it exists and is not
`FINALIZED`, read the relevant `FGSafetyStock` through the same `tx`, calculate
from that latest locked state, and write through `tx`. Manual-ratio updates only
write `Forecast.additional_ratio`; safety updates only write
`FGSafetyStock.additional_ratio`, then recompute `Forecast.final_forecast` from
the same actionable-gated Mother Formula: `safety_stock_ratio + add_ss_ratio +
Forecast.additional_ratio` only when the locked row's `is_actionable` is true,
otherwise `Forecast.additional_ratio` alone. This applies even though neither
mutation is itself restricted to the actionable period — an API call against a
non-actionable month is accepted (e.g. to store an `additional_ratio` or an
`add_ss_ratio` for later reference) but its safety terms are never folded into
that row's `final_forecast`. Two concurrent same-row adjustments therefore
serialize deterministically rather than losing an update.

`finalize` first selects all target Forecast keys, orders them by `fg_id`, locks
every target in that stable order, then changes all `DRAFT` and `ADJUSTED` rows
to `FINALIZED` in the same transaction. `run` computes candidate engine output,
then in one transaction locks all existing target Forecast rows in stable
`fg_id/month/year` order. After acquiring those locks it batch re-reads current
`Forecast.additional_ratio` and per-period `FGSafetyStock.additional_ratio`
across the generated horizon through the same `tx`, recomputes
`final_forecast`/`need_produce` from that locked state, and only then executes
the guarded upsert. **`base_forecast` is not part of this re-read.** It is
engine-owned: every `run()` call — including a rerun of an already-persisted
period — persists _this_ run's fresh candidate from `runForecastEngine()`, not
a prior run's stored value. Only the two independently-owned ratio columns
(`Forecast.additional_ratio`, `FGSafetyStock.additional_ratio`) and the
`FINALIZED` guard are preserved across a rerun; `base_forecast`, `model_used`,
`system_ratio`, `trend`, and `absolute_error` are always this run's candidate,
never a mix of an old base with new metadata. This prevents concurrent manual
or safety-ratio updates from leaving persisted ratios inconsistent with
persisted final values, and prevents a rerun from silently keeping a stale
base_forecast while its safety metrics and metadata move on. It creates
or updates `FGSafetyStock` only for Forecast keys actually returned as
inserted/updated.
The unique-key `ON CONFLICT` update retains `WHERE forecasts.status <>
'FINALIZED'`, which prevents overwrite of an existing finalized row and safely
serializes concurrent creators on the unique key. Finalize-on-empty remains the
documented no-op `{ count: 0 }`: it does not persist a period-level lock and
therefore cannot prohibit a concurrent or later first insert. The
`run`-versus-`finalize` guarantee applies to a pre-existing Forecast row. Real
concurrent transactions test run/finalize, manual/finalize, safety/finalize,
run/manual, and run/safety behavior.

**Atomic reopen/reset cleanup**: `DELETE /forecast/period` deletes both
`Forecast` and `FGSafetyStock` rows for the period in one transaction and
returns `{ forecast, safety_stock }`. `resetByFg` does the same for one FG.
Zero-row cleanup returns both counts as zero. Unrelated periods and FGs remain
untouched.

**Audit (`Forecast.updated_by`)**: every mutating controller reads
`actorEmail` from `c.get("user").email` and passes it as the final argument to
its service call, including `deleteByPeriod` and `resetByFg`, in addition to
calling `logActivity` after service success. `run`, `manual-update`,
`safety-ratio`, and `finalize` write the actor to `Forecast.updated_by` on every
surviving row they touch. Delete/reset accept the actor to preserve the uniform
mutating-service contract, but cannot persist it on rows they remove; their
durable audit record is the subsequent `logActivity` entry containing the exact
cleanup counts. This follows `/backend-controller-routes` without inventing a
second audit table.

## Error Catalog

| Scenario                                                                   | Status                                  | Message shape                                       |
| -------------------------------------------------------------------------- | --------------------------------------- | --------------------------------------------------- |
| `run` with no active FG found (or single `fg_id` not found)                | 404                                     | "FG tidak ditemukan / tidak aktif"                  |
| `run` finds zero issuance for anchor month across all candidates           | 400                                     | "Tidak ada data issuance pada bulan anchor {m}/{y}" |
| `manual-update` / `safety-ratio` against a `FINALIZED` period              | 409                                     | "Periode {m}/{y} sudah di-finalize, reopen dulu"    |
| `manual-update` targeting a period with no existing `DRAFT`/`ADJUSTED` row | 404                                     | "Forecast untuk periode ini belum di-run"           |
| Any route body/query/param fails Zod validation                            | 422                                     | project `validate()` error envelope                 |
| `finalize` on a period with zero rows                                      | 200, `{ count: 0 }`                     | no-op                                               |
| `reset` / `period` cleanup with zero rows                                  | 200, `{ forecast: 0, safety_stock: 0 }` | atomic no-op                                        |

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

The registry is the single source of truth. Shared RBAC tests explicitly assert
all five `PERMISSIONS.forecast.*` leaves and prove that every corresponding raw
key is accepted by `isValidPermissionKey`; route tests alone are insufficient
for this because `encryptAccess()` can mint a token containing an arbitrary
string without validating it against the catalog.

No non-system position receives forecast permissions implicitly. Deployment
keeps the existing `staff` position unchanged; an administrator grants the
required subset explicitly through `PUT /rbac/positions/:id/permissions`.
`superadmin` and `developer` remain covered by the authoritative
`is_system: true` bypass, while the seed's `ALL_PERM_KEYS` enumeration is only
belt-and-braces. Because permissions are embedded in PASETO claims, a changed
position assignment becomes effective after token refresh or a new login; no
real-time permission revocation or propagation is introduced by this feature.

Every backend route is independently protected with `requirePerm`; the mounted
router does not confer authorization on its children. Integration tests exercise
both 401 (no token) and 403 (authenticated non-system token lacking the exact
permission) for each of the ten endpoints. Permission-family tokens contain
only the permission under test, so the suite also proves separation between
read, run, adjust, finalize, and settings access. Exactly one separate test uses
`perms: []` with `is_system: true` to prove the system bypass without depending
on seeded key enumeration.

FE gating: route `beforeLoad` guard `requirePermission(PERMISSIONS.forecast.read)`
on the list route, `<Can perm={PERMISSIONS.forecast.run}>` on the Run button,
`<Can perm={PERMISSIONS.forecast.adjust}>` on inline edit controls, separate
`<Can perm={PERMISSIONS.forecast.settingsManage}>` gating the settings page —
pattern matches existing `inventory:fg-forecast:*` gating in
`apps/web/src/features/inventory/fg/components/form/edit.tsx`.

## Frontend

- List page: FG × period grid driven by `monthly_data`, with three preceding
  actual periods from `sales_history`; `base_forecast`/`final_forecast` per
  forward month; `%SAFETY`, `total_forecast`, `safety_stock`, `total_demand`,
  `current_stock`, and `need_produce`; sortable and searchable.
- Toolbar: month/year period and horizon selectors use validated route search,
  write changes back to the URL, and reset `page` to 1. Horizon is not stored
  in `localStorage`.
- Query state is normalized once at the route boundary before loader prefetch.
  The normalized shape supplies `page=1`, `take=25`, `sortBy=code`,
  `sortOrder=asc`, `horizon=12`, and the current month/year when omitted. Loader
  and component therefore consume the same `forecastQueries.list()` key; the
  table-state hook does not add a second set of defaults after hydration.
- `useForecastTableState` owns every active list control: search, status, sort,
  pagination, page size, horizon, and start period. Search is debounced before
  URL navigation; filter/sort/period/page-size changes reset `page` to 1. The
  initial debounce emission and unchanged values are no-ops so a deep link such
  as `?search=parfum&page=4` is not rewritten to page 1 on mount.
- Only FG code and `need_produce` are server-sortable. The table maps its
  `fg_code` column ID to API `sortBy=code`, passes `need_produce` unchanged, and
  disables sorting for every other header. Status is a URL-backed toolbar
  filter; raw table column IDs are never forwarded to `QueryForecastSchema`.
- Run dialog: `start_month`/`start_year`/`horizon`/`model_used`, with model
  options sourced from `FORECAST_MODEL`; the same dialog supports global runs
  and per-FG runs via optional `fg_id`/`fg_name` props.
- Period edit: each editable forecast-month cell opens an add-ratio popover,
  previews the Mother Formula, and submits `additional_ratio`; finalized cells
  remain read-only. The API continues to accept a direct `final_forecast`
  override and stores it as the final value without applying safety stock or
  adjustment ratios again; the reference-aligned period-grid UI uses the
  add-ratio popover rather than adding a second direct-value control.
- Safety-ratio edit: `%SAFETY` opens a per-FG dialog pre-filled from
  `add_ss_ratio` and submits through `useFormForecastSafetyRatio`; this is an
  active requirement, not deferred work.
- Reset: a design-system confirmation dialog replaces `window.confirm()` for
  per-FG reset.
- Finalize-period control: toolbar button, gated `forecast:finalize`,
  defaults to the currently-viewed period.
- Settings page: single toggle (`use_lead_time`), gated by
  `forecast:settings`.
- Export button → CSV (same shape as reference's `export`, reusing
  `backend-export-csv` conventions if a dedicated export endpoint is added in
  the plan — otherwise Fase 1 ships without CSV export and it's a follow-up).

## Testing

- **Engine unit tests** (`forecast/engine.test.ts`): each of the seven
  statistical algorithms against known inputs (empty history, single point,
  all-zero, and a synthetic trending series). Tests explicitly verify ETS
  grid-search selection across Holt-linear/Holt-Winters candidates and
  THETA's Theta(0,2) behavior without seasonal decomposition. Separate `AUTO`
  dispatcher boundary tests cover exactly 2/3/5/6/11/12 non-zero points and
  assert the mapping to LR/WMA/THETA/ETS.
- **Environment**: service and route tests use real PostgreSQL and real Redis
  through `src/test/preload.ts`; `DATABASE_URL` is required and fails fast.
  They never `mock.module` Prisma or Redis. `ARCH_ONLY=1` is reserved for
  structural tests and must not make behavioral forecast tests pass without
  infrastructure. Service and route prefixes are unique, cleanup follows FK
  order, and `ForecastSetting(id=1)` is restored deterministically in both
  `beforeEach` and `afterEach`.
- **Service and fidelity matrix**: assert percentage-point `system_ratio`
  (`100 → 125 = 25`), exact-anchor eligibility including mixed/all/single and
  December/January cases, channel summation, missing history zeros, horizon
  independence, Mother Formula with all three independent ratio terms, direct
  final preservation, manual and safety ownership, persisted-final fidelity in
  list/detail, `need_produce` clamp/actionability, lead time on/off, finalize
  DRAFT+ADJUSTED exact count, unrelated-row isolation, and atomic cleanup exact
  counts/zero rows. Each list pagination branch obtains count and page via one
  `Promise.all`; all response enrichment is batched with no N+1.
- **Sales-history matrix**: list and detail each return exactly the three
  periods before the selected start, oldest-first, summed across multiple
  channels, with missing months as zero. The history remains independent of
  forward horizon length.
- **Rollback and races**: prove representative cross-table rollback by making a
  finalized conflict occur after the safety write inside the transaction and
  asserting the safety write rolled back; cleanup tests assert both-table state
  invariants without temporary triggers. Real-DB `Promise.allSettled` tests
  cover run/finalize on a pre-existing row, manual/finalize, safety/finalize,
  run/manual, run/safety, two same-row adjustments, and concurrent first setting
  seed. Run/manual and run/safety assert that persisted `final_forecast` matches
  the final persisted manual and safety ratios. All race tests assert exact
  allowed outcomes and final invariants rather than timing. A separate test
  proves finalize-on-empty returns zero without creating a durable period lock.
- **Route integration matrix**: all ten endpoints receive a successful-status
  case; include 400 no-anchor business failure, 422 validation, 404 missing
  resource, and 409 finalized conflict. Every endpoint independently receives
  a 401 no-token case and a 403 wrong/missing-permission case. Tokens use
  `TEST_SUPERADMIN_ID`/`TEST_STAFF_ID`; all 403 assertions use
  `TEST_STAFF_ID` with `is_system: false`, with one separate explicit
  `is_system: true`, `perms: []` system-bypass test. Permission-family happy
  tokens are non-system and contain only their exact forecast permission. Every
  happy response is parsed with its canonical shared response schema; list
  additionally asserts the standard `{ items, total, page, take, query }`
  pagination envelope and parses every item with `ResponseForecastSchema`.
  Detail proves that optional `horizon` controls `monthly_data.length`.
- **Frontend query/hooks matrix** (`apps/web/src/test/forecast/`): query-option
  tests assert stable list/settings keys and service delegation. Hook tests use
  RTL `renderHook` with a retry-disabled `QueryClientProvider` and mocked Router
  navigation to prove list fetch/`skipToken`, loader-hook cache-key identity,
  URL search debounce without mount-time deep-link reset, page reset for every
  filter/sort/period/page-size change, Query-wrapper flattening, mutation
  delegation, success invalidation under the forecast prefix, and
  `ApiClientError` propagation/global error notification.

## SOP Compliance — Backend (`docs/conventions/sop-design-rules.md`)

| Rule (ID)                                                            | Applies? | How the design satisfies it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1)            | yes      | `apps/api/.../forecast.schema.ts` re-exports `@erp/shared/forecast/forecast.schema`; no local `z.object` for wire schemas. The forecast schema imports canonical `ForecastTrendEnumSchema`/`ForecastStatusEnumSchema`/`ForecastModelEnumSchema` from `packages/shared/src/enums.ts`; it does not export duplicate enum wrappers.                                                                                                                                                                                                                                                                                                                          |
| Base schemas + Iron Law (R005)                                       | yes      | Shared exports only independently-defined base schemas and matching DTOs. `RequestForecastSchema` contains all forecast body fields without defaults; endpoint shapes are local route `.pick()`/`.required()`/`.refine()` derivatives. Settings is an independently-defined singleton pair. Nested response helpers are non-exported. No shared derivation utility or named derivative DTO exists.                                                                                                                                                                                                                                                        |
| Mutation handler logActivity (R002)                                  | yes      | `run`, `manual-update`, `safety-ratio`, `finalize`, `period` delete, `reset`, `settings` PUT all call `logActivity`/`logActivityFor`, mirroring reference's `CreateLogger` calls.                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ≥2 mutations → $transaction (R003)                                   | yes      | `run`, safety update, period cleanup, and FG reset use interactive transactions for cross-table/state-dependent writes. `finalize` also uses an interactive transaction because stable ordered locks and its update are one atomic unit.                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Single mutation try/catch (R007)                                     | yes      | Singleton settings upsert maps P2002/P2025 through `src/lib/prisma-errors.ts`. Manual update is transaction-owned because it requires row locking and latest-state reads, so R003 semantics supersede the single-write shortcut.                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ApiResponse not c.json (R004)                                        | yes      | All controller handlers return `sendSuccess(c, data, status)` (named export from `lib/api.response.ts` — same as every other controller in this repo; not a namespaced `ApiResponse.sendSuccess` call).                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Route default export (R006)                                          | yes      | `forecast.route.ts` exports the Hono instance as default.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| DB-isolation — only service touches prisma (D1)                      | yes      | Only `forecast.service.ts` imports `@prisma/client`/`config/prisma`; `engine.ts` is pure math, no Prisma import.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1)     | yes      | route → controller → service → schema; standard 4-file suffixes; no import of `inventory/**` services (reads via own Prisma queries against shared models only).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Index design (backend-database)                                      | yes      | Final design uses `@@unique([fg_id, month, year])`, `@@index([status, year, month])`, and `@@index([year, month, need_produce])`. Default code pagination is FG-driven only without status; status+code and all need-produce sorts are Forecast-driven. Name contains is backed by the restored `finish_goods_name_trgm` GIN trigram index; code uses B-tree-backed prefix search (`startsWith`, never `contains`). Manual ratio bounds (`additional_ratio`/`add_ss_ratio`) enforce `-100..999.99` at the Zod and CHECK levels. Representative `EXPLAIN ANALYZE` evidence is required before merge; add status+need-produce only if evidence warrants it. |
| Migration + DB constraints (backend-database)                        | yes      | Existing migration `20260724102552` is immutable. Create a new `--create-only` additive migration, review all SQL before apply, restore the accidentally dropped name trigram index additively, add singleton/period/manual-ratio named checks, apply, and regenerate Prisma. `Forecast` is one mutable row per FG-period with no revision-history columns; both ratio stores are `Decimal(7,2)` and both audit emails are `VarChar(100)`.                                                                                                                                                                                                                |
| Raw SQL safety (backend-service §B)                                  | yes      | Bulk upsert uses parameterized `Prisma.sql`/`Prisma.join`; lock helpers use typed parameterized `$queryRaw` with fixed identifiers and `Prisma.TransactionClient`. No unsafe SQL, casts, `any`, or string interpolation.                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| HTTP status codes (backend-controller-routes)                        | yes      | API matrix and Error Catalog separate validator 422 from business 400, plus 404/409 and explicit endpoint success statuses; no manual 500.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Type safety — no any, Record<string, any>, bare Function (R001)      | yes      | Raw query rows get explicit row types; engine functions are fully typed `number[]` in/out.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Testing — unit + integration (backend-testing)                       | yes      | Detailed matrix above uses preload-managed real PostgreSQL/Redis, fail-fast `DATABASE_URL`, scoped fixtures, deterministic singleton restoration, behavioral/race/rollback service coverage, and all ten HTTP endpoints. `ARCH_ONLY` remains structural only.                                                                                                                                                                                                                                                                                                                                                                                             |
| RBAC registry, rollout, and route authorization (`rbac-permissions`) | yes      | `packages/shared/src/rbac/permissions.test.ts` explicitly asserts all five `PERMISSIONS.forecast.*` leaves and validates every raw key. No forecast permission is implicitly granted to non-system positions; administrators assign subsets through position permission update, effective after refresh/login. Every one of the ten routes has its own `requirePerm`, 401 test, and non-system 403 test; one isolated empty-permission system token proves bypass.                                                                                                                                                                                        |
| List/Pagination SOP (backend-service)                                | yes      | `get()` returns the standard paginated DTO via `GetPagination`; every branch executes page and count together with `Promise.all`, then batches enrichment with no N+1.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Audit trail — `actorEmail` → `updated_by` (backend-service)          | yes      | Every exported mutation has an explicit DTO return type and receives `actorEmail` as its final argument. `run`, manual, safety, and finalize stamp every surviving Forecast row changed. Delete/reset cannot retain row audit fields after deletion, so their controllers pass the actor consistently and persist the actor plus exact cleanup counts through mandatory `logActivity`.                                                                                                                                                                                                                                                                    |
| Import pipeline (backend-import-pipeline)                            | N/A      | No file import in this feature.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Export CSV (backend-export-csv)                                      | advisory | CSV export is a Fase-1-optional follow-up per Frontend section; if included in the plan, follows `backend-export-csv` (CSV not XLSX, UTF-8 BOM+CRLF, `EXPORT_MAX_ROWS` cap).                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

## SOP Compliance — Frontend (`docs/conventions/frontend-sop-design-rules.md`)

| Rule (ID)                                                                 | Applies? | How the design satisfies it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Type safety — no any, as any, Record<string, any>, bare Function (F001)   | yes      | Standard TS across `features/forecast/**`, enforced at plan/implementation time.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Return type `unknown` — use specific DTO (F006)                           | yes      | Every exported FE service function has an explicit shared return DTO. Period delete and FG reset both return `ResponseForecastResetDTO`; finalize alone returns `ResponseForecastCountDTO`.                                                                                                                                                                                                                                                                                                                                                                                    |
| Mutation-hook naming (F002)                                               | yes      | `useFormForecastManualUpdate`, `useActionRunForecast`, `useActionFinalizeForecast`, `useFormForecastSettings` — `useForm*`/`useAction*`, not bare `use[X]`.                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Component ≤400 lines (F003, advisory)                                     | advisory | List grid component split per `component-refactoring` guidance if it grows past 400 lines (period columns are dynamic width — flagged as a likely split candidate at implementation time).                                                                                                                                                                                                                                                                                                                                                                                     |
| useMutation explicit generic (F004)                                       | yes      | Every `useMutation` has explicit shared response DTO, `ApiClientError`, and request/base-derived variable type. Manual/safety use mutation DTO, finalize uses count DTO, period delete/reset use reset DTO, and run uses run DTO.                                                                                                                                                                                                                                                                                                                                              |
| No schema mirror — import from @erp/shared (F005, BLOCKING)               | yes      | Every file under `features/forecast/**` imports schemas/DTOs directly from `@erp/shared/forecast/forecast.schema`; `features/forecast/forecast.schema.ts` does not exist and no local schema re-export is permitted.                                                                                                                                                                                                                                                                                                                                                           |
| No cross-feature .service.ts import (FS1)                                 | yes      | Forecast FE feature is self-contained; no import of `features/inventory/**/*.service.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Layer direction (FL1-FL3)                                                 | yes      | Shared contract imports terminate directly at `@erp/shared/forecast/forecast.schema`; the local flow is `forecast.service.ts` → `forecast.queries.ts` → `use.forecast.ts` → `components/`, with no local schema/re-export layer.                                                                                                                                                                                                                                                                                                                                               |
| FE service contract parity                                                | yes      | `manualUpdate` and `useFormForecastManualUpdate` use the inline exactly-one union for `final_forecast` versus `additional_ratio`; the service remains transport-only and backend route validation remains authoritative.                                                                                                                                                                                                                                                                                                                                                       |
| Leaf-prefix naming (FN1)                                                  | yes      | Files live directly under `features/forecast/` (no nested `forecast/forecast/` repeat), matching flat root-module placement.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Query factory + loader/cache identity (frontend-query-hooks)              | yes      | `forecastQueries` is the only owner of list/settings `queryKey` and `queryFn`. Route search is parsed and normalized before `loaderDeps`; loader and `useForecast` pass that same normalized object to `forecastQueries.list()`, preventing empty-key/defaulted-key hydration mismatch and duplicate requests. Forecast key helpers are reused for invalidation rather than repeating string literals.                                                                                                                                                                         |
| Hook responsibility split (frontend-query-hooks)                          | yes      | `useForecast`/`useForecastSetting` are READ hooks, `useForm*` are WRITE hooks, `useAction*` are ACTION hooks, `useForecastTableState` owns URL table state, and `useForecastQuery` flattens the paginated result. Table state covers every active query field, uses typed Router output without casts, maps table sort IDs to the API enum, and debounces search without mount-time/no-op navigation.                                                                                                                                                                          |
| List/Pagination SOP + No Dead Code (frontend-service, frontend-dev-flow)  | yes      | BE and FE `list()` use `PaginatedResponse<ResponseForecastDTO, QueryForecastDTO>` directly from `@erp/shared`, including the `query` echo. `useForecastQuery` exposes `items` as `data` and the canonical envelope as `meta`; no local `ForecastListResult` exists. The unused FE detail hook remains omitted while the BE detail endpoint stays available.                                                                                                                                                                                                                    |
| Query/hooks testing (frontend-testing)                                    | yes      | Dedicated `forecast.queries.test.ts` and `use.forecast.test.tsx` cover query factories, `skipToken`, normalized loader/hook key parity, table-state URL transitions/debounce, wrapper output, mutation delegation, notification/error behavior, and cache invalidation. Component tests do not replace these data-layer tests.                                                                                                                                                                                                                                                 |
| Mutation error handling (frontend-security-review §5)                     | yes      | Every mutation hook in `use.forecast.ts` pairs `onSuccess` (`notificationAtom`) with `onError` (`errorAtom`), matching every other ACTION/WRITE hook in this codebase (`use.supplier.ts`, `use.warehouse.ts`, `use.issuance.ts`). An earlier draft had zero `onError` anywhere in the file — a failed settings-toggle PUT, for one, silently did nothing with no feedback — caught during `/frontend-security-review`.                                                                                                                                                         |
| Feature completeness vs Product Decision #3 (frontend-security-review §1) | yes      | Manual-override inline edit (Task 18b) + finalize-period control (Task 19b) added — an earlier draft implemented the BE routes and the `useForm*`/`useAction*` hooks for `manual-update`/`finalize`/`reset` but wired zero UI to any of them, leaving Product Decision #3's "full parity... manual override + finalize/lock + reset, all in one plan" unmet on the FE side despite the BE being complete. Caught while auditing checklist §5 (a missing `onError` cascaded into discovering the hooks it belonged to had no caller at all) during `/frontend-security-review`. |
| Component UI interaction coverage (frontend-ui-design / frontend-testing) | yes      | The active FE UI batch covers the FG × period grid, sales-history cells, toolbar period/horizon/status/sort/page-size controls, add-ratio popover with Mother Formula preview, `%SAFETY` dialog, reset confirmation, global/per-FG run dialog, and finalize dialog. Component tests must exercise these through user-visible interactions, not only assert a static row render.                                                                                                                                                                                                |
| Permission-gated UI (rbac-permissions / frontend-security-review §1)      | yes      | `beforeLoad` guards are UX guards only. Every mutation control is independently wrapped with `<Can>` for `run`, `adjust`, `finalize`, and `settingsManage`; tests cover missing permissions, finalized read-only cells, and settings component-level gating.                                                                                                                                                                                                                                                                                                                   |
| Loading/error/empty states (frontend-testing)                             | yes      | Forecast list and settings render explicit loading, error, and empty/unavailable states; these states do not expose enabled mutation controls. Component tests assert the stable user-facing states.                                                                                                                                                                                                                                                                                                                                                                           |
| Form error handling (frontend-security-review §5)                         | yes      | Run and form dialogs pass `form.setError` to `handleApiFormError`; hooks preserve `ApiClientError` through the shared error atom/notification path, while backend validation remains authoritative.                                                                                                                                                                                                                                                                                                                                                                            |
| Client-side exposure safety (frontend-security-review)                    | yes      | No token, PASETO, credentials, PII, or forecast payload is logged or persisted in Web Storage; no unsafe redirect/raw HTML/new secret `VITE_*` variable is introduced. URL state is limited to non-sensitive table controls, and `apiFetch` remains the auth/refresh boundary.                                                                                                                                                                                                                                                                                                 |
| Final plan consistency                                                    | yes      | Task 17c is the only active query/hooks contract for Task 18 onward. Earlier snippets that use local hook defaults, direct list-hook unpacking, duplicate keys, or `manual-override-cell.tsx` are historical/superseded and must not be executed independently. The review outcome is documentation/design updated, not SSR or implementation executed.                                                                                                                                                                                                                        |

---

## Addendum (2026-07-27): FE Reference-Alignment

**Trigger:** the shipped FE (`apps/web/src/features/forecast/`) technically satisfies
the original spec's endpoint list but reads nothing like the reference's list page
(`/Users/mandalika/Documents/PERFORMENCE/app/src/components/pages/forecast/`) —
one flat table row per FG with a single "final_forecast (aktif)" column, no period
grid, no per-FG safety-ratio edit, no horizon/period toolbar. User asked for FE
parity with the reference's data shape and UI/UX so operators who used the
reference tool aren't relearning the page. This addendum is scoped to FE + the
minimum BE/shared-contract additions needed to feed it — it does **not** revisit
RM/"Others" segmentation (Product Decision #5, still dropped), CSV export (still
Fase-1-optional), or localStorage-persisted horizon (the reference syncs that with
a "Recommendation" page that has no equivalent in this repo — horizon stays
URL-state only, consistent with `search`/`page`).

### Historical gap analysis vs reference (pre-addendum, superseded)

This table records why the addendum was created. It does not define active FE
requirements; the Frontend section above and Frontend redesign below supersede
all pre-addendum behavior in the "This repo" and "Gap" columns.

| Area          | Reference                                                                                              | This repo (pre-addendum)                                                                              | Gap                                                                                                          |
| ------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| List table    | FG × period grid, dynamic columns per `monthly_data` period                                            | One "Final Fc (Aktif)" column                                                                         | No period grid                                                                                               |
| Period cell   | Click → popover: edit `additional_ratio`, live mother-formula preview, tooltip (base/add/actual/model) | `ManualOverrideCell` — bare `<Input>`, actionable month only                                          | No per-period popover, no preview                                                                            |
| Safety ratio  | `%SAFETY` column, click → dialog, pre-filled from `add_ss_ratio`                                       | Not rendered; hooks exist (`useFormForecastSafetyRatio`), zero UI                                     | Deferred in original spec — see schema fix below                                                             |
| Toolbar       | Period (month/year) + Horizon `Select`s, bound to query state                                          | `search` only; horizon/start_month/start_year exist in `QueryForecastSchema` but no control sets them | Dead query params                                                                                            |
| Run           | Global dialog + per-row run button (icon in SKU column), model select, optional FG target              | Global dialog only, no `model_used`, no FG target                                                     | Superseded: active design sources all seven models plus `AUTO` from `FORECAST_MODEL` and supports per-FG run |
| Reset         | `ForecastResetDialog` (confirm dialog)                                                                 | `window.confirm()`                                                                                    | Inconsistent with rest of design system                                                                      |
| Sales history | Separate `history_3_months[]` (actual issuance, backward-looking)                                      | `monthly_data[].actual_sales` hardcoded `null`                                                        | No historical-actuals surface at all                                                                         |

### Shared Contract changes (`packages/shared/src/forecast/forecast.schema.ts`)

The canonical Shared Contracts block above includes the non-exported
`forecastSalesHistorySchema`, `ResponseForecastSchema.add_ss_ratio`, and
`ResponseForecastSchema.sales_history`. The addendum records why those fields
were added; it does not define a second or partial schema. Both fields are
sourced from data the service already computes/stores, so no new DB columns are
required:

- `add_ss_ratio` — the current FG's manually-added safety ratio for the forecast
  start period (`start_month`/`start_year`), read from
  `FGSafetyStock.additional_ratio` (column already exists, written by
  `upsertSafetyRatio` — just never read back into the response).
  Unblocks the `%SAFETY` inline-edit dialog the original Frontend section
  deferred ("`safety_stock_summary` doesn't expose the current value to
  pre-fill from").
- `sales_history` — exactly three actual `FGIssuance.qty` periods (summed across
  channels) immediately before `start_month`/`start_year`, ordered oldest to
  newest. For a January 2026 start, it contains October, November, and December 2025. This is a slice of history data the engine already fetches for the
  14-month lookback (Business Rules section above), so the service exposes the
  relevant three entries instead of recomputing anything new. It is deliberately
  separate from `monthly_data`, which stays forward-looking and horizon-only
  (`actual_sales` per entry can remain `null`), rather than overloading one array
  with two time directions; this matches the reference's own
  `history_3_months` vs `monthly_data` split.

The route-derived detail query/`ResponseForecastSchema` structure otherwise
stays unchanged. The fields are additive for consumers that tolerate extra response
properties, but they are required by the Zod response contract, so producers,
fixtures, and mocks must be updated in the same implementation batch.

### Backend service change (`forecast.service.ts`)

`buildForecastResponse()` (or equivalent) gains two reads, both against data
already in scope at that point in the function:

1. `add_ss_ratio` ← the same `FGSafetyStock` row already fetched for
   `safety_stock_summary`, field `additional_ratio` (already selected or a
   one-field `select` addition).
2. `sales_history` ← exactly the three chronological entries immediately
   before `start_month`/`start_year` from the `rawHistory` data already built
   for engine input, paired with their `month`/`year` and returned oldest-first
   (the history array is currently only carried as bare `number[]` for engine
   consumption — it needs `{month, year, qty}` alongside it, or a second
   lightweight query; implementation detail for the plan, not the contract).

Response assembly itself is read-only; mutation locking, ownership, and atomic
cleanup remain governed by the active Locking section above.

### Frontend redesign

**List table** (`apps/web/src/features/forecast/components/`) — split out of
the current single `components/index.tsx` (mirrors reference's
`table/column.tsx` + `dialogs/` split, and keeps each file under F003's
400-line guidance):

- `columns.tsx` — column defs: `fg_code`+run-icon, `fg_name`, sales-history
  cells (from `sales_history`), the period-grid column (one sub-cell per
  `monthly_data` entry within the current horizon), `%SAFETY` (from
  `add_ss_ratio` + `safety_stock_summary.safety_stock_ratio`), `total_forecast`,
  `safety_stock`, `total_demand`, `current_stock`, `need_produce`. Formula
  tooltips (`Info` icon + popover text) ported as-is from reference — cosmetic,
  no data dependency.
- `forecast-month-cell.tsx` — one period cell: final_forecast + trend icon,
  additional_ratio badge, tooltip (base/add/actual/model_used), click opens
  `AddRatioPopover` (adapted from reference — calls
  `useFormForecastManualUpdate` with `{fg_id, month, year, additional_ratio}`,
  preview computed as `base_forecast × (1 + (safety_stock_ratio +
add_ss_ratio + candidate additional_ratio) / 100)`. It never uses
  `system_ratio`; those safety inputs come from the same monthly response
  contract used by the service. Locked
  (`FINALIZED`) periods render read-only, matching existing
  `ManualOverrideCell` lock behavior.
- `safety-ratio-dialog.tsx` — new. Adapted from reference's
  `safety-stock-ratio.dialog.tsx`: single `add_ss_ratio` field, `values` (not
  `defaultValues`) pre-filled from the row's `add_ss_ratio` so it re-syncs per
  row without remount, calls `useFormForecastSafetyRatio`.
- `reset-confirm-dialog.tsx` — new. Replaces the `window.confirm()` in
  `ResetForecastButton` with a proper `Dialog`, matching reference's
  `forecast-reset.dialog.tsx` UX (confirm-only, no form fields).
- `run-dialog.tsx` — extended, not replaced: add `model_used` select
  (options from `FORECAST_MODEL`, `@erp/shared/enums` — whatever it contains,
  no hardcoded list) and an optional `fg_id`/`fg_name` prop pair so the same
  component serves both the toolbar's global run and a new per-row run
  trigger (icon button in the `fg_code` column cell, matching reference's
  `ForecastRunDialog` usage from `column.tsx`). Also fixes the existing
  `handleApiFormError(err, form as never)` call while the file is open for
  this change — the second argument must be `form.setError`, not the form
  object; the `as never` cast was hiding the mismatch.

**Toolbar** (`components/index.tsx`, now just the page shell) — add Period
(month `Select` + year `Select`) and Horizon `Select`, both writing through
`useForecastTableState`'s existing `navigate({ search: (prev) => ... })`
pattern (URL state, matching `setSearch`/`setPage` already there — not
localStorage).

**`use.forecast.ts`** — `useForecastTableState` gains `horizon`, `setHorizon`,
`start_month`, `start_year`, `setStartPeriod`, all mirroring the existing
`setPage` shape (read from `useSearch`, write via `navigate`). No new hooks
needed for safety-ratio/reset — `useFormForecastSafetyRatio` and
`useActionResetForecast` already exist in this file, unused until now.

The final Query Hooks contract supersedes the earlier hook-only defaulting
approach: defaults are produced by a pure query normalizer at the route
`validateSearch` boundary and are therefore already present in both loader deps
and `useSearch`. `useForecastTableState` exposes setters for `status`, sort,
page-size, horizon, and period in addition to search/page, and does not navigate
when the debounced search still equals the URL value. `ForecastList` consumes
the `useForecastQuery` wrapper rather than unpacking the READ hook directly.

**FE schema file removal** — `apps/web/src/features/forecast/forecast.schema.ts`
(currently a local file that only re-exports `@erp/shared/forecast/forecast.schema`
plus one derived `QueryForecastDTO` type) is deleted; every FE forecast file
imports directly from `@erp/shared/forecast/forecast.schema`. This is required
by this project's `frontend-sop-design-rules.md` (no local re-export-only
schema files) regardless of the reference-alignment work — grouped into this
addendum because every file this addendum touches needs its imports updated
anyway.

### Out of scope (explicitly, per user direction 2026-07-27)

- This design-document correction modifies no implementation source or
  migration files. Locking, atomic cleanup, anchor eligibility, persisted-final
  fidelity, pagination, validation status, and real-infrastructure testing are
  active correctness requirements and are not deferred or out of scope.
- RM/"Others" product segmentation, CSV export/Print, localStorage horizon —
  all previously decided out-of-scope (Product Decision #5, SOP table), not
  re-opened here.
- Exogenous regressors such as promotion, price, and holiday data remain
  explicitly out of scope; all seven statistical models use issuance history
  only.

Direct-final fidelity and preview consistency are part of the active Mother
Formula contract, alongside every backend correctness requirement above.

## Addendum (2026-07-29): Post-merge code-review fixes

**Trigger:** a full `backend-code-review`/`backend-type-safety`/
`backend-security-review` + `frontend-code-review`/`frontend-type-safety`/
`frontend-security-review` pass over the shipped module, on branch
`bugfix/forecast-review-fixes` (commits `ba6f0f5`, `532aaf2`). No SOP
violations found; three implementation-detail fixes landed:

- **`run()` transaction timeout** (`forecast.service.ts`) — the per-FG lock+
  insert loop inside `run()`'s `$transaction` walks the entire active FG
  catalog when `fg_id` is omitted, with no explicit timeout. At realistic
  catalog size this risked exceeding Prisma's 5s default interactive-
  transaction timeout, aborting the whole run (rolling back FGs that had
  already succeeded). Now passes `{ timeout: 120_000 }` explicitly.
- **`get()`'s dead `sortBy` fallback** — the status-filter branch's
  `orderBy: { fg: { [query.sortBy ?? "code"]: ... } }` could only ever
  resolve to `"code"` (the `"need_produce"` case is fully handled by the
  branch above it). Simplified to order directly on `fg.code`; no behavior
  change.
- **`RunForecastDialog`/`ResetConfirmDialog` lifted to list-level state**
  (`components/columns.tsx`/`components/index.tsx`) — `SkuCell` and
  `RowActions` each mounted their own dialog instance (with a full
  `useForm`) per table row, so a `take=500` page mounted up to 500 idle
  dialog trees. Both are now single instances at `ForecastList` level,
  targeting whichever row triggered them — the same pattern already used
  for `SafetyRatioDialog`. The per-row run/reset **behavior** described
  above (§`run-dialog.tsx` extended, §`reset-confirm-dialog.tsx`) is
  unchanged; only the mount strategy changed.

Also see the separate addendum in
`docs/superpowers/specs/2026-07-28-forecast-bulk-reset-design.md` for the
`actorEmail` parameter removal from `resetByFg`/`deleteByPeriod`, found in
the same review pass.

## Addendum (2026-07-30): Implementation Contract at That Date

This addendum supersedes conflicting pre-2026-07-30 architecture, schema,
endpoint, transaction, and frontend lifecycle snippets above. It is retained as
historical evidence, not the current contract; follow the current module docs
linked in Status for later changes.

### Boundaries and identifiers

- Pure forecasting algorithms live in
  `apps/api/src/modules/application/forecast/forecast.engine.ts`; historical
  references to `forecast/engine.ts` are obsolete.
- Public API requests and responses identify an FG with `fg_slug` or
  `fg_slugs`. Internal Prisma relations and lock keys continue to use `fg_id`.
- The shared contract is
  `packages/shared/src/forecast/forecast.schema.ts`. Consumer-specific request
  derivatives are built inline with `.pick(...).required(...)`; there is no
  exported endpoint-specific bulk-reset request schema or DTO.
- The default horizon is `4`; the maximum accepted horizon remains `12`.
- Search is trimmed, limited to 100 characters, and whitespace-only input is
  normalized away before database search.

### Current route surface

| Method   | Path                       | Success | Permission          |
| -------- | -------------------------- | ------: | ------------------- |
| `GET`    | `/forecast`                |   `200` | `forecast:read`     |
| `GET`    | `/forecast/:fg_slug`       |   `200` | `forecast:read`     |
| `POST`   | `/forecast/run`            |   `202` | `forecast:run`      |
| `GET`    | `/forecast/run/:jobId`     |   `200` | `forecast:run`      |
| `PATCH`  | `/forecast/manual-update`  |   `200` | `forecast:adjust`   |
| `PATCH`  | `/forecast/safety-ratio`   |   `200` | `forecast:adjust`   |
| `PATCH`  | `/forecast/finalize`       |   `200` | `forecast:finalize` |
| `DELETE` | `/forecast/period`         |   `200` | `forecast:finalize` |
| `DELETE` | `/forecast/reset/:fg_slug` |   `200` | `forecast:adjust`   |
| `PATCH`  | `/forecast/bulk-reset`     |   `200` | `forecast:adjust`   |
| `GET`    | `/forecast/settings`       |   `200` | `forecast:read`     |
| `PUT`    | `/forecast/settings`       |   `200` | `forecast:settings` |

`POST /forecast/run` returns `ResponseForecastRunEnqueueDTO`. The completed
worker result remains `ResponseForecastRunDTO` and is exposed through
`ResponseForecastRunStatusDTO` when available.

### Run lifecycle and persistence

- `POST /forecast/run` validates and enqueues only. BullMQ execution lives
  under `forecast/run/`; `GET /forecast/run/:jobId` exposes
  `queued | active | completed | failed` to the actor that enqueued the job.
- Global run candidates are computed set-wise, sorted by FG ID, and persisted
  in independent chunks of 500 FGs. Each chunk owns its own interactive
  transaction and lock/revalidation cycle.
- Chunk atomicity is intentional: if a later chunk fails, earlier committed
  chunks remain stored. The thrown service error records committed record/FG
  counts; the public failed status uses a safe generic message.
- Before writing a chunk, the service revalidates `deleted_at` and eligible FG
  status while holding locks. Existing `FINALIZED` rows remain immutable.
- `system_ratio` must remain in `-99999.99..99999.99` for `Decimal(7,2)`.
  Targeted runs reject an overflow; global runs skip that FG and report it via
  `skipped_fgs`. Values are never silently clamped.

### Current frontend async state

- The run mutation stores the enqueue `jobId`; a query polls every 1.5 seconds
  while the state is queued or active and clears the tracked ID at a terminal
  state.
- The dialog closes after enqueue. Completion-driven Forecast invalidation,
  completed-result notification, failed-job `errorAtom` propagation, and a
  full-lifecycle pending dialog are not implemented and must not be inferred
  from older frontend lifecycle text.

### Read and formula invariants

- A status filter selects and paginates FGs using only the anchor-period
  Forecast row. Once selected, all requested horizon rows are fetched without
  reapplying status, so mixed statuses in later months are preserved.
- `need_produce` sorting uses ascending `fg_id` as the deterministic tie-break.
- `sales_history` always contains the exact three periods before the anchor,
  oldest first, zero-filled, with issuance summed across channels.
- Actionable M1 uses safety-system, safety-manual, and forecast-manual ratios.
  M2+ uses only the forecast-manual ratio. `system_ratio` is descriptive and
  never enters the mother formula.
- `Forecast.need_produce` is the source of truth; the safety-stock value is a
  mirror generated from the same calculation.

### Reset, audit, and finalized UI

- Reset operations lock exact Forecast keys, skip `FINALIZED`, delete matching
  `FGSafetyStock` keys, and write durable activity inside the same transaction
  with `logActivityForTransaction`.
- Controllers currently also call the fail-safe `logActivity` after service
  success. This produces duplicate audit rows and is a known cosmetic
  discrepancy, not the transactional source of truth.
- `ForecastMonthCell` does not mount an adjustment popover for finalized rows.
  `AddRatioPopover` also provides defense in depth when mounted directly:
  `Simpan` is hidden and native/Enter submission returns before mutation.

### Verification evidence (2026-07-30)

- Full backend: `1522 pass, 0 fail` across 121 files.
- Full frontend: `609 pass, 0 fail` across 101 files.
- Targeted Forecast backend: `175 pass, 0 fail`.
- Shared Forecast schema: `37 pass, 0 fail`.
- Backend/frontend typecheck and convention/architecture checks passed.
- Coverage includes route list combinations, ETS/THETA edge matrices, exact
  sales-history semantics, async queue/worker behavior, chunk partial commits,
  transport functions, mutation hooks, actual route guards, invalid-model
  isolation, and finalized native-submit prevention.
