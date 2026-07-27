# FG Forecasting Design

## Status

Draft — brainstormed 2026-07-24 on `feature/fg-forecasting` (off `main`), amended
2026-07-27 with a **FE Reference-Alignment Addendum** (see bottom of this doc) —
the FE built from the original spec diverged from the reference's list-page UX
(single actionable column instead of a period grid, no per-FG safety-ratio edit,
no horizon/period toolbar controls). The addendum is the authoritative FE spec
going forward; sections above it are unchanged/still-valid unless the addendum
says otherwise. Reference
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

### List query strategy (`GET /forecast`, `sortBy` branch)

`need_produce` lives on `Forecast` (per fg × month × year), not on
`FinishGood` — so which table drives pagination must switch with `sortBy`,
or the `@@index([year, month, need_produce])` index below is dead:

- `sortBy=code` (default): paginate from `FinishGood` (`skip`/`take`/`orderBy`
  on the catalog table), then batch-fetch `Forecast`/`FGSafetyStock`/`FGStock`
  rows for that page's `fg_id`s. `total` = `FinishGood.count(fgWhere)`.
- `sortBy=need_produce`: paginate from `Forecast` directly — `where: { year:
  anchorYear, month: anchorMonth, is_latest: true, status?, fg: fgWhere }`,
  `orderBy: { need_produce: sortOrder }`, `skip`/`take` — yielding an ordered
  `fg_id[]` page, then batch-fetch catalog + monthly-window data for exactly
  those ids, reassembled in that order (no in-memory re-sort — the DB already
  did it). `total` = `Forecast.count()` on the same `where`.

**Known consequence:** the two branches have different `total` semantics —
`sortBy=need_produce`'s `total` only counts FGs with a `Forecast` row for the
anchor period (FGs never run drop out of that view entirely, which is
correct — "reorder urgency" is meaningless without a forecast). The
`sortBy=code` branch's `total` does **not** filter by `status` at all
(`FinishGood.count` has no `Forecast` join) — that's a separate, still-open
bug (pagination count wrong when `status` filter is active on the default
sort) — tracked for the `backend-service` review pass, not fixed here.
Do not paginate the already-fetched `FinishGood` page and sort it in memory
afterward — that was the original (wrong) design: it never touches the
index, and is only correct on page 1.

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
  unindexed. **This index is only reachable if `sortBy=need_produce`
  paginates from `Forecast` directly** (see "List query strategy" above) —
  an FG-first-paginate-then-sort-in-memory implementation never issues a
  query this index can serve; caught during `/backend-database` review of
  the first plan draft, which had exactly that bug.
- `FGSafetyStock`: `@@unique([fg_id, month, year])` — same shape, one row per
  FG per period, used both as lookup key (including batched `fg_id IN (...)`
  reads) and upsert conflict target. No additional index needed for the same
  reason as `Forecast` above.

## Shared Contracts (`@erp/shared/src/forecast/forecast.schema.ts`)

Four-pair contract (Request/Response/Query/Param), per `backend-schema-dto` /
`frontend-schema-dto` — BE and FE both import directly from here, no local
mirrors.

**Enum source:** `ForecastTrend`/`ForecastStatus`/`ForecastModel` are new
Prisma enums (Database Design above) — per `backend-schema-dto`'s canonical-enum
rule, their value arrays go in `packages/shared/src/enums.ts` (`FORECAST_TREND`,
`FORECAST_STATUS`, `FORECAST_MODEL`, alongside `STATUS`/`SupplierSource`/
`MOVEMENT_TYPE` etc. — same file, same pattern, confirmed live in
`supplier.schema.ts` importing `SupplierSource` from `../enums.js`), not
inline `z.enum([...])` literals inside `forecast.schema.ts` — caught during
`/backend-schema-dto` review of the first draft, which had them inline.

```ts
import { FORECAST_MODEL, FORECAST_STATUS, FORECAST_TREND } from "../enums.js";

export const ForecastModelKeySchema = z.enum(FORECAST_MODEL);
export const ForecastStatusSchema = z.enum(FORECAST_STATUS);
export const ForecastTrendSchema = z.enum(FORECAST_TREND);

export const RunForecastRequestSchema = z.object({
  fg_id: z.string().uuid().optional(),
  start_month: z.coerce.number().int().min(1).max(12),
  start_year: z.coerce.number().int().min(2000).max(2100),
  horizon: z.coerce.number().int().min(1).max(12).default(12),
  model_used: ForecastModelKeySchema.default("AUTO"),
});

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

export const FinalizeForecastRequestSchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2000).max(2100),
});

export const DeleteForecastByPeriodQuerySchema = FinalizeForecastRequestSchema;

// Same (month, year) shape, reused for GET /forecast/:fg_id's query string —
// that route needs a target period and stays on the same validate("query", …)
// path as every other route instead of hand-parsing c.req.query().
export const DetailForecastQuerySchema = FinalizeForecastRequestSchema;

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
    trend: ForecastTrendSchema,
    status: ForecastStatusSchema.nullable(),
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

**`GET /forecast` list response = `PaginatedResponse<ResponseForecastDTO,
QueryForecastDTO>`** (`{ items, total, page, take, query }`, from
`@erp/shared/types` — same generic every other list endpoint in this codebase
uses, e.g. `supplier.service.ts`'s `list()`). No feature-local
`ResponseListForecastSchema` or ad-hoc `{ data, total }` wrapper — caught
during `/backend-service` review of the first plan draft, which had exactly
that ad-hoc shape (wrong field name `data` instead of `items`, and dropped
`page`/`take`/`query` entirely).

## API Contract

| Method | Path | Body/Query | Permission |
|---|---|---|---|
| `POST` | `/forecast/run` | `RunForecastRequestSchema` | `forecast:run` |
| `GET` | `/forecast` | `QueryForecastSchema` | `forecast:read` |
| `GET` | `/forecast/:fg_id` | `ParamForecastSchema` (path) + `DetailForecastQuerySchema` (query — month/year required) | `forecast:read` |
| `PATCH` | `/forecast/manual-update` | `UpdateManualForecastRequestSchema` | `forecast:adjust` |
| `PATCH` | `/forecast/safety-ratio` | `UpsertSafetyRatioRequestSchema` | `forecast:adjust` |
| `PATCH` | `/forecast/finalize` | `FinalizeForecastRequestSchema` | `forecast:finalize` |
| `DELETE` | `/forecast/period` | `DeleteForecastByPeriodQuerySchema` (query) | `forecast:finalize` |
| `DELETE` | `/forecast/reset/:fg_id` | `ParamForecastSchema` | `forecast:adjust` |
| `GET` | `/forecast/settings` | — | `forecast:read` |
| `PUT` | `/forecast/settings` | `ForecastSettingRequestSchema` | `forecast:settings` |

`GET /forecast/export` is **not** part of this table — CSV export is a
Fase-1-optional follow-up (see Frontend section + SOP Compliance
`backend-export-csv` row, marked advisory); an earlier draft of this table
listed it as shipped, which didn't match the plan (no export route/handler
exists there) — caught during `/backend-schema-dto` review.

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

**Audit (`Forecast.updated_by`)**: `run`, `manual-update`, `safety-ratio`,
and `finalize` all take `actorEmail` (sourced from `c.get("user").email`,
same pattern as `updateSetting`) and write it to `Forecast.updated_by` on
every row they touch, in addition to `logActivity`'s system-wide event log —
per `backend-service`'s "mutating functions take `actorEmail` as last param,
pass to `updated_by`" rule. `deleteByPeriod`/`resetByFg` don't (the rows are
gone, nothing to stamp) — `logActivity` alone covers those. Caught during
`/backend-service` review of the first plan draft, which left `updated_by`
permanently `NULL` despite the schema defining it — a real gap for a
feature whose core pitch is PIC-driven manual override and "audited"
finalize/reset.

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
- Inline manual override: edit `final_forecast` per FG for the actionable
  period only (same restriction as BE), gated `forecast:adjust`, plus a
  per-FG Reset control. An earlier plan draft built the BE + `useForm*`/
  `useAction*` hooks for this but never wired any UI to them — caught during
  `/frontend-security-review` (checklist §1, hooks with zero consumers are
  Product Decision #3 unimplemented, not just dead code). Safety-ratio
  (`add_ss_ratio`) inline editing is deferred — `safety_stock_summary`
  doesn't expose the current value to pre-fill from; that's a schema
  addition, tracked separately.
- Finalize-period control: toolbar button, gated `forecast:finalize`,
  defaults to the currently-viewed period. Same "built the hook, never
  wired it" gap as above, same review pass.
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
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | `apps/api/.../forecast.schema.ts` re-exports `@erp/shared/forecast/forecast.schema`; no local `z.object` for wire schemas. `ForecastTrend`/`ForecastStatus`/`ForecastModel` enum arrays live in `packages/shared/src/enums.ts` (`FORECAST_TREND`/`FORECAST_STATUS`/`FORECAST_MODEL`), imported into the schema file rather than hardcoded inline `z.enum([...])` — matches `SupplierSource`/`MOVEMENT_TYPE` precedent (caught during `/backend-schema-dto` review, first draft had them inline). |
| Schema 4-pair + Iron Law (R005) | yes | Request/Response/Query/Param exported per endpoint group above; no `RequestCreate*`/`RequestUpdate*` derived exports. `DetailForecastQuerySchema` added for `GET /forecast/:fg_id`'s month/year query (was undocumented in an earlier draft — see API Contract). |
| Mutation handler logActivity (R002) | yes | `run`, `manual-update`, `safety-ratio`, `finalize`, `period` delete, `reset`, `settings` PUT all call `logActivity`/`logActivityFor`, mirroring reference's `CreateLogger` calls. |
| ≥2 mutations → $transaction (R003) | yes | `run`'s bulk upsert into `Forecast` + `FGSafetyStock` wrapped in one `$transaction`; `finalize`/`deleteByPeriod` are single-table `updateMany`/`deleteMany` (N/A for those). |
| Single mutation try/catch (R007) | yes | `manual-update`/`safety-ratio`/`settings` PUT (single upsert each) map P2025/P2002 via `src/lib/prisma-errors.ts`. |
| ApiResponse not c.json (R004) | yes | All controller handlers return `sendSuccess(c, data, status)` (named export from `lib/api.response.ts` — same as every other controller in this repo; not a namespaced `ApiResponse.sendSuccess` call). |
| Route default export (R006) | yes | `forecast.route.ts` exports the Hono instance as default. |
| DB-isolation — only service touches prisma (D1) | yes | Only `forecast.service.ts` imports `@prisma/client`/`config/prisma`; `engine.ts` is pure math, no Prisma import. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | route → controller → service → schema; standard 4-file suffixes; no import of `inventory/**` services (reads via own Prisma queries against shared models only). |
| Index design (backend-database) | yes | See "Index justification" + "List query strategy" above — `@@unique`/`@@index` named per query pattern. `@@index([year, month, need_produce])` is only reachable because `sortBy=need_produce` paginates from `Forecast` directly (Forecast-first branch); an earlier draft paginated `FinishGood` first and sorted the page in memory, which never issued a query the index could serve — caught during `/backend-database` review. |
| Raw SQL safety (backend-service §B) | yes | Bulk upsert uses parameterized `Prisma.sql` + `Prisma.join` + `$executeRaw` (matching `fg/import/bulk/bulk.upsert.ts`), explicitly NOT the reference's `$executeRawUnsafe` string-interpolation pattern — flagged and rejected during brainstorming. |
| HTTP status codes (backend-controller-routes) | yes | See Error Catalog — 200/201/400/404/409 matrix, no manual 500. `run()` now actually `throw`s `BadRequestError` (400) when every candidate FG has zero anchor-month issuance — an earlier draft silently returned 201 with `processed_records: 0` instead, contradicting this same Error Catalog row (caught during `/backend-controller-routes` review). |
| Type safety — no any, Record<string, any>, bare Function (R001) | yes | Raw query rows get explicit row types; engine functions are fully typed `number[]` in/out. |
| Testing — unit + integration (backend-testing) | yes | See Testing section above. Service unit tests use the **real test Postgres DB** (prefix-scoped fixtures, `beforeEach`/`afterEach` cleanup) matching every other `*.service.test.ts` in this repo — an earlier draft built the whole suite on `mock.module` faking `config/prisma.js` wholesale, a pattern with zero precedent in this codebase (see `apps/api/src/test/me/me.service.test.ts`'s own comment on why `mock.module` is avoided) and would have broken `forecast.routes.test.ts` if both files ran in the same `bun test` process. Route tests mint tokens via `encryptAccess()` (`lib/paseto.ts`), not a nonexistent `signTestToken` helper an earlier draft imported. Both caught during `/backend-testing` review. |
| List/Pagination SOP (backend-service) | yes | `get()` returns `PaginatedResponse<ResponseForecastDTO, QueryForecastDTO>` (`{ items, total, page, take, query }`) via `GetPagination`, matching every list endpoint in this repo (e.g. `supplier.service.ts`'s `list()`). An earlier draft returned an ad-hoc `{ data, total }` — wrong field name, no `page`/`take`/`query` — caught during `/backend-service` review. |
| Audit trail — `actorEmail` → `updated_by` (backend-service) | yes | `run`, `manual-update`, `safety-ratio`, `finalize` all take `actorEmail` (from `c.get("user").email`, same pattern as `updateSetting`) and stamp `Forecast.updated_by` on every row touched, on top of `logActivity`'s system-wide log. An earlier draft left `updated_by` permanently `NULL` despite the schema defining it — a real gap for a PIC-override / "audited" finalize feature — caught during `/backend-service` review. `deleteByPeriod`/`resetByFg` don't (rows are gone, nothing to stamp). |
| Import pipeline (backend-import-pipeline) | N/A | No file import in this feature. |
| Export CSV (backend-export-csv) | advisory | CSV export is a Fase-1-optional follow-up per Frontend section; if included in the plan, follows `backend-export-csv` (CSV not XLSX, UTF-8 BOM+CRLF, `EXPORT_MAX_ROWS` cap). |

## SOP Compliance — Frontend (`docs/conventions/frontend-sop-design-rules.md`)

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | yes | Standard TS across `features/forecast/**`, enforced at plan/implementation time. |
| Return type `unknown` — use specific DTO (F006) | yes | Every exported service function has an explicit `Promise<...>` return type (`ResponseForecastDTO`, `ForecastListResult`, or the `{ message }`/`{ count }` shape the BE actually returns). An earlier draft left `detail`/`run`/`manualUpdate`/`upsertSafetyRatio` without an annotation — with no argument to infer the generic from, `apiFetch<T>` silently resolves to `Promise<unknown>` — caught during `/frontend-schema-dto` review. |
| Mutation-hook naming (F002) | yes | `useFormForecastManualUpdate`, `useActionRunForecast`, `useActionFinalizeForecast`, `useFormForecastSettings` — `useForm*`/`useAction*`, not bare `use[X]`. |
| Component ≤400 lines (F003, advisory) | advisory | List grid component split per `component-refactoring` guidance if it grows past 400 lines (period columns are dynamic width — flagged as a likely split candidate at implementation time). |
| useMutation explicit generic (F004) | yes | Every `useMutation` call given explicit `<ResponseDTO, ApiClientError, RequestDTO>` — including `manualUpdate`/`upsertSafetyRatio`, which correctly type as `{ message: string }` (the BE's actual return), not the richer DTO an earlier draft assumed. |
| No schema mirror — import from @erp/shared (F005, BLOCKING) | yes | `features/forecast/forecast.schema.ts` imports directly from `@erp/shared/forecast/forecast.schema`; no local mirror. |
| No cross-feature .service.ts import (FS1) | yes | Forecast FE feature is self-contained; no import of `features/inventory/**/*.service.ts`. |
| Layer direction (FL1-FL3) | yes | `forecast.schema.ts` → `forecast.service.ts` → `forecast.queries.ts` → `use.forecast.ts` → `components/`. |
| Leaf-prefix naming (FN1) | yes | Files live directly under `features/forecast/` (no nested `forecast/forecast/` repeat), matching flat root-module placement. |
| Hook responsibility split (frontend-query-hooks) | yes | `useForecast`/`useForecastSetting` (READ), `useForm*` (WRITE), `useAction*` (ACTION), `useForecastTableState` (TableState). An earlier draft had `ForecastList` call `useSearch`/`navigate` directly with no debounce — every keystroke fired a full navigation + refetch. `useForecastTableState` (matching `master/unit/use.unit.ts`'s canonical pattern: local `searchInput` state + `useDebounce` 500ms, committed to the URL after) fixes both the missing split and the missing debounce — caught during `/frontend-dev-flow` review. |
| List/Pagination SOP + No Dead Code (frontend-service, frontend-dev-flow) | yes | FE `list()` returns `ForecastListResult` (`items`/`total`/`page`/`take`, mirroring `PaginatedResponse<T,Q>` minus the `query` echo — same simplification as `SupplierListResult`). `forecastQueries.detail()`/FE `forecastService.detail()` were removed — the BE route stays (API completeness / possible future use) but nothing on the FE called it, since Fase 1's spec never calls for a per-FG drill-down page and the list grid already surfaces every field — caught during `/frontend-dev-flow` review. |
| Mutation error handling (frontend-security-review §5) | yes | Every mutation hook in `use.forecast.ts` pairs `onSuccess` (`notificationAtom`) with `onError` (`errorAtom`), matching every other ACTION/WRITE hook in this codebase (`use.supplier.ts`, `use.warehouse.ts`, `use.issuance.ts`). An earlier draft had zero `onError` anywhere in the file — a failed settings-toggle PUT, for one, silently did nothing with no feedback — caught during `/frontend-security-review`. |
| Feature completeness vs Product Decision #3 (frontend-security-review §1) | yes | Manual-override inline edit (Task 18b) + finalize-period control (Task 19b) added — an earlier draft implemented the BE routes and the `useForm*`/`useAction*` hooks for `manual-update`/`finalize`/`reset` but wired zero UI to any of them, leaving Product Decision #3's "full parity... manual override + finalize/lock + reset, all in one plan" unmet on the FE side despite the BE being complete. Caught while auditing checklist §5 (a missing `onError` cascaded into discovering the hooks it belonged to had no caller at all) during `/frontend-security-review`. |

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

### Gap analysis vs reference

| Area | Reference | This repo (pre-addendum) | Gap |
|---|---|---|---|
| List table | FG × period grid, dynamic columns per `monthly_data` period | One "Final Fc (Aktif)" column | No period grid |
| Period cell | Click → popover: edit `additional_ratio`, live mother-formula preview, tooltip (base/add/actual/model) | `ManualOverrideCell` — bare `<Input>`, actionable month only | No per-period popover, no preview |
| Safety ratio | `%SAFETY` column, click → dialog, pre-filled from `add_ss_ratio` | Not rendered; hooks exist (`useFormForecastSafetyRatio`), zero UI | Deferred in original spec — see schema fix below |
| Toolbar | Period (month/year) + Horizon `Select`s, bound to query state | `search` only; horizon/start_month/start_year exist in `QueryForecastSchema` but no control sets them | Dead query params |
| Run | Global dialog + per-row run button (icon in SKU column), `model_used` 6-way select, optional FG target | Global dialog only, no `model_used`, no FG target | Matches known gap already called out in Frontend section above (single-FG run) |
| Reset | `ForecastResetDialog` (confirm dialog) | `window.confirm()` | Inconsistent with rest of design system |
| Sales history | Separate `history_3_months[]` (actual issuance, backward-looking) | `monthly_data[].actual_sales` hardcoded `null` | No historical-actuals surface at all |

### Shared Contract changes (`packages/shared/src/forecast/forecast.schema.ts`)

Two additive fields on `ResponseForecastSchema` — both sourced from data the
service already computes/stores, no new DB columns:

```ts
export const ForecastSalesHistorySchema = z.object({
  month: z.number(),
  year: z.number(),
  actual_sales: z.number(),
});

export const ResponseForecastSchema = z.object({
  // ...existing fields unchanged...
  add_ss_ratio: z.number(),                                  // NEW
  sales_history: z.array(ForecastSalesHistorySchema),         // NEW
});
```

- `add_ss_ratio` — the current FG's manually-added safety ratio for the anchor
  period, read from `FGSafetyStock.additional_ratio` (column already exists,
  written by `upsertSafetyRatio` — just never read back into the response).
  Unblocks the `%SAFETY` inline-edit dialog the original Frontend section
  deferred ("`safety_stock_summary` doesn't expose the current value to
  pre-fill from").
- `sales_history` — last 3 months of actual `FGIssuance.qty` (summed across
  channels), ending at the anchor month. This is a slice of history data the
  engine already fetches for the 14-month lookback (Business Rules section
  above) — the service exposes the tail 3 instead of recomputing anything new.
  Deliberately a separate field from `monthly_data` (which stays
  forward/horizon-only, `actual_sales` per entry still legitimately `null`
  there) rather than overloading one array with two different time directions
  — matches the reference's own `history_3_months` vs `monthly_data` split.

`DetailForecastQuerySchema`/`ResponseForecastSchema` structure otherwise
unchanged — this is additive, no breaking change to existing consumers.

### Backend service change (`forecast.service.ts`)

`buildForecastResponse()` (or equivalent) gains two reads, both against data
already in scope at that point in the function:
1. `add_ss_ratio` ← the same `FGSafetyStock` row already fetched for
   `safety_stock_summary`, field `additional_ratio` (already selected or a
   one-field `select` addition).
2. `sales_history` ← the tail 3 entries of the `rawHistory` array already
   built for the engine input, paired with their `month`/`year` (the history
   array is chronological but currently only carried as bare `number[]` for
   engine consumption — needs `{month, year, qty}` alongside it, or a second
   lightweight query; implementation detail for the plan, not the contract).

No lock/transaction change — this is a read-path addition only.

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
  preview computed as `base_forecast × (1 + (system_ratio + ratio) / 100)`,
  the same mother formula as the Business Rules section above). Locked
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

**FE schema file removal** — `apps/web/src/features/forecast/forecast.schema.ts`
(currently a local file that only re-exports `@erp/shared/forecast/forecast.schema`
plus one derived `QueryForecastDTO` type) is deleted; every FE forecast file
imports directly from `@erp/shared/forecast/forecast.schema`. This is required
by this project's `frontend-sop-design-rules.md` (no local re-export-only
schema files) regardless of the reference-alignment work — grouped into this
addendum because every file this addendum touches needs its imports updated
anyway.

### Out of scope (explicitly, per user direction 2026-07-27)

- Any BE bug not load-bearing for this addendum's own correctness (lock
  bypass on `FGSafetyStock` during `FINALIZED`, `deleteByPeriod` leaving
  stale `FGSafetyStock` rows, migration-file editing, anchor-month validation,
  `sortBy=code` pagination count, Task 2b/4b ETS+THETA). Tracked separately,
  not part of this plan.
- RM/"Others" product segmentation, CSV export/Print, localStorage horizon —
  all previously decided out-of-scope (Product Decision #5, SOP table), not
  re-opened here.

**One exception, in scope because it's load-bearing:** the manual-override
mother-formula bug (BE recomputes `final_forecast` as if the input were
`base_forecast`, instead of storing the submitted `final_forecast` directly)
directly breaks the ported `AddRatioPopover`'s preview-vs-saved-value
consistency — the popover's live preview and the value actually persisted
would diverge. Fixing `manual-update`'s handling of `final_forecast` is
in scope for this addendum's plan tasks; every other cataloged BE bug is not.
