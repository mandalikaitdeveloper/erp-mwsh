# Forecast RM Design

## Status

Design — brainstormed 2026-08-05 on `feature/forecast-rm` (off `main`). Not yet
implemented.

## Background

`2026-07-24-fg-forecasting-design.md` (the original Forecast module design)
explicitly deferred RM: *"RM is explicitly out of scope (no BOM/recipe linking
FG→RM exists in this repo, so RM demand cannot be derived; RM's
`is_can_forecast` flag stays an orphaned flag for a future, separate
effort)."*

That constraint no longer blocks RM forecasting the way it did in July. This
design does **not** derive RM demand from FG demand via BOM (still no
BOM/recipe model exists). Instead it forecasts RM demand directly from RM's
own consumption history, using a data source that mirrors FG's exactly:

| FG (existing) | RM (this design) |
|---|---|
| `FinishGood` | `RawMaterial` (already has `is_can_forecast: Boolean @default(false)`, already wired into the RM create/edit form as a checkbox — the orphaned flag referenced above) |
| `FGIssuance` (monthly qty per channel) | `RMIssuance` (monthly qty per channel) — identical shape |
| `FGStock` (current stock) | `RMStock` — identical shape |
| `FinishGoodForecastParam.lead_time` (manual per-FG field) | **No manual field** — derived live from `SupplierMaterial.lead_time` WHERE `is_preferred = true` (a real, pre-existing per-(supplier, raw_material) field with a preferred-supplier flag) |

## Goal

Build a demand-forecasting workflow for Raw Materials with feature parity to
FG forecasting (run engine, manual override, safety-ratio override, finalize/
lock, reset), reusing the FG engine's pure-math core unchanged, without
carrying over FG's settings/grouping/percentage machinery that RM does not
need.

## Product Decisions

Confirmed with user during brainstorming (2026-08-05):

1. **Feature scope: full mirror of FG forecast minus settings/group/
   percentage.** Run (async, `model_used` stays an open request param — SMA/
   WMA/EXPONENTIAL_SMOOTHING/HOLT_WINTERS/LINEAR_REGRESSION/ETS/THETA/AUTO,
   user picks manually, no MODEL-vs-PERCENTAGE engine toggle), detail view,
   manual `final_forecast` override, `add_ss_ratio` override, finalize period
   (lock), reset per-RM + bulk-reset + delete-by-period. No RM settings page,
   no RM forecast groups, no RM growth percentage grid.
2. **Lead time is derived, not stored as user input.** At run time, join
   `RawMaterial` → `SupplierMaterial` WHERE `is_preferred = true` to get
   `lead_time`. Rejected storing a manual `lead_time` field on
   `RawMaterialForecastParam` (mirroring `FinishGoodForecastParam.lead_time`)
   because it would duplicate `SupplierMaterial.lead_time` and drift when the
   supplier's lead time changes but the forecast param isn't updated. A new RM
   with `is_can_forecast: true` but no preferred supplier is skipped from the
   run (new skip reason `NO_PREFERRED_SUPPLIER`), not defaulted.
3. **`z_value` stays a per-RM override**, stored in a new
   `RawMaterialForecastParam` table (mirrors `FinishGoodForecastParam` minus
   `lead_time`, `distribution_percentage`, `safety_percentage`,
   `forecast_group_id`, `forecast_role`, `mirror_source_fg_id` — the
   grouping/mirroring fields belong to the FG-only Group feature this design
   excludes). Defaults to `1.65` when no override row exists, same default as
   FG.
4. **`use_lead_time` reads the existing shared `ForecastSetting` singleton
   (`id = 1`)** — the same row and same boolean FG's Global & Engine settings
   page controls. Accepted trade-off: there is exactly one global toggle for
   the whole Forecast module (FG + RM), and the `/forecast/settings` page UI
   (which only discusses FG concepts — Global & Engine, FG Grouping, Growth
   Bulanan) does not currently say so. Mitigation: FE adds a one-line caption
   on the Global & Engine panel noting the toggle also applies to Forecast RM
   (Section "Frontend Structure & Navigation" below). Rejected: a second,
   RM-only toggle — user confirmed RM should follow FG's existing switch, not
   fork it.
5. **RBAC: new `forecast:rm:*` namespace**, not reusing `forecast:*` (FG) or
   piggy-backing on `inventory:fg-forecast:read/write` (that pair only gates
   editing `FinishGoodForecastParam` fields on the FG form — narrower than the
   full run/adjust/finalize surface this design needs).
6. **Navigation: new tab inside the Forecast area**, sibling to the existing
   FG forecast list and Settings tabs — not a submenu under Inventory > Raw
   Material. This is a Forecast-module feature that happens to target RM
   entities, not an RM-module feature.
7. **Module path: nested under `forecast/`, not a new top-level module.**
   Mirrors the existing `forecast/run/` and `forecast/settings/` nesting
   convention — `forecast/rm/` sits alongside them.

## Data Model

Three new Prisma models, mirroring `FinishGoodForecastParam` / `Forecast` /
`FGSafetyStock` with `fg_id` → `rm_id` and the Group/mirror/percentage-only
fields dropped (Product Decision 3):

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

`RMSafetyStock.lead_time_used` is a snapshot of the value derived from
`SupplierMaterial` at run time (Product Decision 2) — not user input, but
still stored per-period so historical safety-stock rows stay explainable
after the preferred supplier changes later.

`need_produce` on `RMForecast`/`RMSafetyStock` keeps the FG column name for
schema-pattern consistency even though its business meaning for RM is closer
to "need to purchase" than "need to produce."

## Run Flow & Eligibility

New `runRmForecast()` in `forecast/rm/internal/rm-forecast.run.shared.ts`,
adapted from `forecast.run.shared.ts`'s `runForecast()`:

**Eligibility query** (replaces FG's `status IN (ACTIVE, FAVOURITE)` gate):

```
WHERE deleted_at IS NULL AND is_can_forecast = true
```

**History & current-stock source** — same shape as FG, different Prisma
model:

- `db.rMIssuance.groupBy({ by: ["rm_id", "year", "month"], _sum: { qty: true } })` →
  14-month history array (`FORECAST_HISTORY_MONTHS`, unchanged constant)
- `db.rMStock.groupBy({ by: ["rm_id"], _sum: { qty: true } })` → current stock

**Lead time & z_value** (new — FG doesn't need this join):

```ts
db.supplierMaterial.findMany({
  where: { raw_material_id: { in: rmIds }, is_preferred: true },
}); // → leadTimeMap: rm_id → lead_time

db.rawMaterialForecastParam.findMany({ where: { rm_id: { in: rmIds } } });
// → zValueMap: rm_id → z_value (default 1.65 when no row exists)
```

**Skip reasons** — reuses `NO_ANCHOR_ISSUANCE` and
`SYSTEM_RATIO_OUT_OF_RANGE` from `ForecastSkipReason`, adds one:

```
NO_PREFERRED_SUPPLIER — is_can_forecast: true but no SupplierMaterial row has
  is_preferred: true for this RM. Skipped before entering the batch — no lead
  time means no safety-stock calculation.
```

**`use_lead_time`** — read from the existing `ForecastSetting` singleton
(`id = 1`), same as FG (Product Decision 4). No new setting.

**Engine call** — `runForecastEngine(model, history, horizon)` invoked
unchanged (pure function, no edits needed); `model` comes from the request's
`model_used`, defaulting to `"AUTO"` when omitted (Product Decision 1).

## Module Layout & API Endpoints

Nested under `forecast/`, sibling to `run/` and `settings/`:

```
apps/api/src/modules/application/forecast/rm/
  rm-forecast.schema.ts        # local re-exports from @erp/shared/forecast/rm
  rm-forecast.service.ts
  rm-forecast.controller.ts
  rm-forecast.route.ts
  internal/
    rm-forecast.run.shared.ts
    rm-forecast.read.shared.ts
    rm-forecast.mutation.shared.ts
    rm-forecast.reset.shared.ts
    rm-forecast.mapper.utils.ts
    rm-forecast.types.shared.ts
    rm-forecast.db.shared.ts
  run/
    run.controller.ts
    run.route.ts
    run.schema.ts
    run.service.ts
    queue/
      run.queue.ts
      run.worker.ts            # separate BullMQ queue from FG's — different job payload shape
```

Reused unchanged (pure, already domain-agnostic — imported directly, not
copied): `forecast.engine.ts`, `forecast.formula.utils.ts`,
`forecast.period.utils.ts`.

Mounted in `app.routes.ts` under the existing forecast router:

```ts
forecastRoute.route("/rm", rmForecastRoute);
```

**Endpoints** (paths mirror `forecast.route.ts` / `run.route.ts` exactly,
`fg_slug` → `rm_slug`):

| Method | Path | Function |
|---|---|---|
| POST | `/forecast/rm/run` | enqueue run (BullMQ, async) |
| GET | `/forecast/rm/run/:jobId` | poll run status |
| GET | `/forecast/rm` | list (paginated, search/status filter) |
| GET | `/forecast/rm/:rm_slug` | detail (3-month sales history, monthly_data, safety_stock_summary) |
| PATCH | `/forecast/rm/manual-update` | override `final_forecast` / `additional_ratio` |
| PATCH | `/forecast/rm/safety-ratio` | override `add_ss_ratio` |
| PATCH | `/forecast/rm/finalize` | lock period |
| DELETE | `/forecast/rm/period` | delete by period |
| DELETE | `/forecast/rm/reset/:rm_slug` | reset single RM |
| PATCH | `/forecast/rm/bulk-reset` | bulk reset |

`forecast.mutation.shared.ts` / `forecast.reset.shared.ts` are generic CRUD
patterns with no FG-specific logic beyond the Prisma model name — the RM
versions adapt the model reference only.

## RBAC

**Registry** — `packages/shared/src/rbac/permissions.ts`, new entry sibling to
`forecast`:

```ts
forecastRm: {
  read:     { key: "forecast:rm:read",     description: "Lihat data forecast RM" },
  run:      { key: "forecast:rm:run",      description: "Jalankan forecast engine RM" },
  adjust:   { key: "forecast:rm:adjust",   description: "Override manual forecast & safety ratio per RM" },
  finalize: { key: "forecast:rm:finalize", description: "Finalize/lock periode forecast RM, reset periode" },
},
```

Four keys (not FG's eight) — no `settingsManage` / `acuanManage` /
`edarManage` / `historyClear` equivalents, since those gate the
settings/group/percentage features this design excludes.

**BE — `requirePerm` per route**, exact mirror of `forecast.route.ts` /
`run.route.ts`'s permission assignment:

| Route | Method | Permission |
|---|---|---|
| `/forecast/rm` | GET | `forecast:rm:read` |
| `/forecast/rm/:rm_slug` | GET | `forecast:rm:read` |
| `/forecast/rm/run` | POST | `forecast:rm:run` |
| `/forecast/rm/run/:jobId` | GET | `forecast:rm:run` |
| `/forecast/rm/manual-update` | PATCH | `forecast:rm:adjust` |
| `/forecast/rm/safety-ratio` | PATCH | `forecast:rm:adjust` |
| `/forecast/rm/bulk-reset` | PATCH | `forecast:rm:adjust` |
| `/forecast/rm/reset/:rm_slug` | DELETE | `forecast:rm:adjust` |
| `/forecast/rm/finalize` | PATCH | `forecast:rm:finalize` |
| `/forecast/rm/period` | DELETE | `forecast:rm:finalize` |

**Seed** — `is_system` positions (superadmin/developer) bypass automatically;
still enumerated in `ALL_PERM_KEYS` for the seed convention, per
`rbac-permissions` skill.

**403 tests** — token minted with `is_system: false` and the relevant
`forecast:rm:*` key stripped, one test per key (Checklist C).

## Frontend Structure & Navigation

**Route** — one file, list+detail inline (no `$rm_slug` sub-route), mirroring
`forecast/index.tsx`:

```
apps/web/src/app/(application)/forecast/rm.tsx
```

```tsx
export const Route = createFileRoute("/(application)/forecast/rm")({
    validateSearch: (search) => normalizeForecastRmQuery(QueryForecastRmSchema.parse(search)),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => context.queryClient.ensureQueryData(forecastRmQueries.list(deps.search)),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.forecastRm.read),
    component: ForecastRmListPage,
});
```

**Feature folder** — sub-module under `forecast/`, leaf-prefix `rm.*`:

```
apps/web/src/features/forecast/rm/
  rm.schema.ts          # FE-only extend if needed; DTOs from @erp/shared/forecast/rm
  rm.service.ts          # apiFetch to /forecast/rm/*
  rm.queries.ts           # forecastRmQueries — shared by loader + hooks
  use.rm.ts               # useForecastRm, useForecastRmDetail, useFormForecastRm, useActionForecastRm, useForecastRmTableState
  components/
    index.tsx              # ForecastRmList — table + toolbar
    table/columns.tsx
    run-dialog.tsx          # ported from forecast/components/run-dialog.tsx, fg_slug → rm_slug, model_used stays open
    safety-ratio-dialog.tsx
    finalize-dialog.tsx
    reset-confirm-dialog.tsx
    bulk-reset-confirm-dialog.tsx
    add-ratio-popover.tsx
```

**`<Can>` gating** — Run / Manual Override / Finalize / Reset / Bulk Reset
controls wrapped in `<Can perm={PERMISSIONS.forecastRm.run | .adjust | .finalize}>`.

**Sidebar** — `sidebar.config.ts`, new entry under the Forecast group,
sibling to the FG list and Settings entries:

```ts
{ label: "Forecast RM", path: "/forecast/rm", perm: PERMISSIONS.forecastRm.read }
```

**Shared `use_lead_time` UI note** (Product Decision 4 mitigation) — the
Global & Engine panel (`global-settings-panel.tsx`) gets a one-line caption
under the lead-time toggle: "Berlaku juga untuk Forecast RM." No new query or
state — just a static string, since the toggle already reads the single
shared `ForecastSetting` row.

**Shared schema location** —
`packages/shared/src/forecast/rm/rm-forecast.schema.ts`, mirroring
`packages/shared/src/forecast/forecast.schema.ts`. This is the BE↔FE fork
point per the Contract-First rule in the root `CLAUDE.md` — once committed,
`backend-dev-flow` and `frontend-dev-flow` proceed in parallel.

## Testing Scope

**Backend** (`bun test`, real Postgres + Redis, no mocks — `backend-testing`):

- `rm-forecast.run.shared.test.ts` — eligibility filter, all three skip
  reasons (including the new `NO_PREFERRED_SUPPLIER`), lead time derivation
  from `SupplierMaterial.is_preferred`, `use_lead_time` read from the shared
  `ForecastSetting` row
- `rm-forecast.service.test.ts` — manual override, safety-ratio override,
  finalize lock, reset/bulk-reset
- `rm-forecast.routes.test.ts` — full HTTP flow for every endpoint in the API
  table above
- `rm-forecast.rbac.test.ts` — 401 (no token) + 403 (`is_system: false`, key
  stripped) for each of the four `forecast:rm:*` keys
- `run.worker.test.ts` — queue job progress/state, mirrors the FG worker test

**Frontend** (Vitest + RTL — `frontend-testing`):

- `use.rm.test.ts` — READ/WRITE/ACTION hooks
- `components/index.test.tsx` — list render, `<Can>` gating (write controls
  hidden without the permission)
- `run-dialog.test.tsx`, `safety-ratio-dialog.test.tsx`,
  `finalize-dialog.test.tsx`, `reset-confirm-dialog.test.tsx` — mirrors the
  existing FG dialog tests, `fg_slug` → `rm_slug`
- Route guard test — `beforeLoad` redirects without `forecast:rm:read`

## SOP Compliance

### Backend (`docs/conventions/sop-design-rules.md`)

| Rule | Compliance |
|---|---|
| Layer order DB → Schema → Service → Controller/Route → Testing | Followed as laid out in Module Layout & API Endpoints |
| No repository layer | Service calls Prisma directly, no `.repository.ts` |
| Schema/DTO in `@erp/shared`; service does not import controller/route | Mirrors `forecast.schema.ts`'s existing dependency direction |
| `$transaction` for multi-row writes | `processRmRunChunk` uses `tx.$transaction`, same pattern as `processRunChunk` |
| Actor tracking (`updated_by`, activity log) | `logActivity` called in every mutation handler, same pattern as `forecast.controller.ts` |
| N+1 / TOCTOU guard | `FOR UPDATE` row-lock pattern reused from `processRunChunk` (lock RM + existing `rm_forecasts` rows before upsert) |

### Frontend (`docs/conventions/frontend-sop-design-rules.md`)

| Rule | Compliance |
|---|---|
| Route path mirrors backend module | `forecast/rm.tsx` ↔ `apps/api/.../forecast/rm/` |
| Schema from `@erp/shared`, no mirror | `rm.schema.ts` is FE-only extension, no duplicated Zod shape |
| `queryOptions` factory is single source (loader + hook) | `rm.queries.ts` consumed by both `Route.loader` and `use.rm.ts` |
| `<Can>` wraps every write control | Section "Frontend Structure & Navigation" — Run/Adjust/Finalize/Reset |
| Route guard `beforeLoad` | `requirePermission(..., PERMISSIONS.forecastRm.read)` |
| Component ≤ 400 lines (F003) | List/dialogs split into separate files from the start, avoiding the overrun `global-settings-panel.tsx` (516 lines) hit |
| F005 schema-contract arch test | RM schema must pass `f005-schema-contract.arch.test.ts` — no local Zod schema duplicated from `@erp/shared` |

## Out of Scope

- BOM/recipe linking FG → RM. Still doesn't exist; RM demand is forecast from
  RM's own issuance history, not derived from FG forecast output.
- RM-specific settings page, forecast groups, or growth-percentage grid.
- A second, RM-only `use_lead_time` toggle (Product Decision 4).
- Multi-supplier lead-time blending — only the single `is_preferred: true`
  `SupplierMaterial` row is read; ties or missing preferred-supplier data are
  a skip (`NO_PREFERRED_SUPPLIER`), not an average or fallback.
