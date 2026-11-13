# Forecast FG — current backend contract

## Meta

Base path: `/api/app/forecast`. Source: `apps/api/src/modules/application/forecast/`; tests: `apps/api/src/test/forecast/`. Models: `Forecast`, `FGSafetyStock`, `ForecastSetting`, `FinishGoodForecastParam`, `ForecastGroup`, `ForecastPercentage`, `FGIssuance`, and `FGStock`.

This is the current FG contract. Historical design documents describe their original implementation dates and do not override the shared schemas or current business tests.

## Scope and features

| Feature | Endpoint |
| --- | --- |
| List, detail, CSV report | GET `/`, `/:fg_slug`, `/export` |
| MODEL/PERCENTAGE asynchronous run and actor-owned progress | POST `/run`, GET `/run/:jobId` |
| MODEL/Other manual adjustments and safety | PATCH `/manual-update`, `/safety-ratio`, `/others/safety-percentage` |
| Finalization | PATCH `/finalize`, `/others/finalize` |
| Unfinalization (reopen) | PATCH `/unfinalize`, `/others/unfinalize` |
| Reset non-finalized forecasts | PATCH `/bulk-reset`, `/others/bulk-reset`, DELETE `/reset/:fg_slug` |
| Delete selected period | DELETE `/period` |
| Settings, groups, Growth, history | `/settings`; see [Settings](settings/README.md) |

RM/Recipe have their own [RM](rm/README.md) and [Recipe](recipe/README.md) contracts. FG→RM uses actual FG issuance and recipes; FG forecast rows do not directly become RM demand. Hampers mirroring and automatic EDAR normalization are not implemented by the Percentage engine.

## Architecture and flow

```mermaid
flowchart LR
  Route[Route validation and permission] --> Controller[HTTP adapter]
  Controller --> Service[Service and pure helpers]
  Service --> Queue[Run queue and actor-owned job]
  Queue --> Worker[Worker validates payload]
  Worker --> Engine{Saved method and active mode}
  Engine --> Model[MODEL planner]
  Engine --> Percentage[PERCENTAGE planner]
  Model --> Persist[Transactional gross-demand persistence]
  Percentage --> Persist
  Persist --> Read[Selected-period stock projection]
  Read --> Report[List detail CSV and PDF]
```

The selected history/safety windows are configurable. AUTO uses MAE when FG forecast is active and MAPE when inactive; the stored selection field is synchronized for compatibility. PERCENTAGE requires active FG forecasting; `model_used` in a run request is the statistical model selector, not an engine selector.

General FG returned quantities use the approved legacy allocation: calculate M1 production need as `max(0, gross M1 - opening stock)`, then allocate the remaining surplus chronologically beginning at M1 again. This deliberate M1 sequence is preserved. Stored gross demand and the returned stock projection are distinct; do not subtract stock again from returned `need_produce` or monthly operational forecasts. Other rows use their own manual/base and separate safety-reserve contract.

MODEL safety is `Z × MAE × sqrt(lead_time_days / 30)` when lead time applies, otherwise factor 1. A zero model MAE falls back to deviation from the latest actual quantity. PERCENTAGE safety uses average projected net demand over the configured safety window × FG safety percentage / 100; lead time does not enter that engine's safety formula. See source/test links below for period eligibility and rounding.

## DTO and schema (SSOT)

Canonical source: `packages/shared/src/forecast/forecast.schema.ts`; import `@erp/shared/forecast/forecast.schema`. Enums come from `@erp/shared/enums`. Request DTO uses `z.input`, Query/Param/Response use `z.infer`. Backend schema only re-exports; frontend consumes the same source.

```ts
export const RequestForecastSchema = z.object({
  fg_slug: z.string().trim().min(1).max(150).optional(),
  fg_slugs: z
    .array(z.string().trim().min(1).max(150))
    .min(1)
    .max(500)
    .optional(),
  start_month: z.number().int().min(1).max(12).optional(),
  start_year: z.number().int().min(2000).max(2100).optional(),
  horizon: z.number().int().min(1).max(12).optional(),
  model_used: ForecastRunModelEnumSchema.optional(),
  month: z.number().int().min(1).max(12).optional(),
  year: z.number().int().min(2000).max(2100).optional(),
  final_forecast: Decimal18x2Schema.optional(),
  additional_ratio: z.number().min(-100).max(999.99).optional(),
  add_ss_ratio: z.number().min(-100).max(999.99).optional(),
  safety_percentage: z.number().min(0).max(999.99).optional(),
});
export type RequestForecastDTO = z.input<typeof RequestForecastSchema>;
```

`Decimal18x2Schema` is the nonnegative finite two-decimal numeric boundary defined in the same canonical source. Consumers compose `.pick()`/`.required()` and cross-field validation after this base; the base remains pickable. Whole generated horizons must remain within 2000–2100 using `@erp/shared/forecast/forecast-period`. The existing default horizon is 4 when omitted; the run form may explicitly send its selected 12-month horizon. Others manual propagation validates all twelve generated periods.

| Field | Meaning |
| --- | --- |
| `fg_slug` / `fg_slugs` | Validated target(s), not arbitrary database identifiers |
| `start_month`, `start_year`, `horizon` | Run/list start and generated horizon; validate the final month too |
| `month`, `year` | Selected mutation/detail/reset period |
| `final_forecast` / `additional_ratio` | Manual request provides exactly one; Percentage rejects direct override |
| `gross_forecast` | Returned period gross quantity, distinct from operational stock projection |
| `monthly_data.final_forecast` | Returned operational quantity for selected report context |
| `need_produce`, `stock_surplus`, `stock_covered_until` | Projected General production/coverage results |
| `current_stock` | GOOD rows of the exact anchor month, summed across locations; a month without a row reads 0 (`docs/modules/inventory/rm-stock/README.md` BR10, since 2026-11-13) |

## Routing and authorization

Authenticated active user required; every endpoint has its own permission middleware. Success JSON uses the standard response envelope. CSV is an attachment.

| Method/path | Permission | Input | Success |
| --- | --- | --- | --- |
| GET `/` | `forecast:read` | QueryForecast: pagination/filter/sort/start/horizon | 200 |
| GET `/export` | `forecast:read` | Same filters plus `export_columns`, `export_mode` | 200 text/csv |
| GET `/:fg_slug` | `forecast:read` | Param slug; required month/year, optional horizon | 200 |
| POST `/run` | `forecast:run` | Required start month/year; optional slug/horizon/statistical model | 202 |
| GET `/run/:jobId` | `forecast:run` | Validated job ID owned by requesting actor | 200 |
| PATCH `/manual-update` | `forecast:adjust` | Required slug/month/year; exactly one quantity/ratio | 200 |
| PATCH `/safety-ratio` | `forecast:adjust` | Required slug/month/year/add_ss_ratio | 200 |
| PATCH `/others/safety-percentage` | `forecast:adjust` | Required slug/safety_percentage | 200 |
| PATCH `/finalize`, `/others/finalize` | `forecast:finalize` | Required month/year | 200 |
| PATCH `/unfinalize`, `/others/unfinalize` | `forecast:unfinalize` | Required month/year; FINALIZED rows return to ADJUSTED (if `adjusted_at` set) or DRAFT; `{ count }` | 200 |
| PATCH `/bulk-reset`, `/others/bulk-reset` | `forecast:adjust` | Required slugs/month/year | 200 |
| DELETE `/reset/:fg_slug` | `forecast:adjust` | Slug param; required month/year query | 200 |
| DELETE `/period` | `forecast:finalize` | Required month/year query | 200 |

FINALIZED rows retain mutation/reset guards. General finalization includes Others by approved behavior; the dedicated Others path limits eligibility to Others. A transport retry of run-status polling is GET only; it never resubmits POST `/run`. Queue acceptance is not completion. Global lock ownership transfers to the worker only after successful enqueue; unsuccessful preflight/enqueue releases only its own token.

CSV export is a forecast report, not a Forecast import format: no Forecast import endpoint exists. Default and selected-column headers are fixed report identifiers. Every numeric CSV cell is rounded to the nearest integer with `Math.round`, serialized without decimal or thousands separators; stored/API quantities retain precision. Numeric values remain numeric, untrusted formula-leading text is neutralized, UTF-8 BOM and CRLF are retained. The synchronous row cap is 50,000 and over-cap requests return 400 with filtering instructions.

`export_mode` is optional: `DISPLAY` (default when omitted) or `PURE`. Unknown modes return 422 with Indonesian validation. The existing `forecast:read` permission applies to both modes.

| Value | MODEL | PERCENTAGE |
| --- | --- | --- |
| Persisted `base_forecast` | Raw model output before safety/additional ratios and manual final overrides | Distribution/pool plus chained Growth, before stock |
| Persisted `final_forecast` | Adjusted gross demand before stock | Current runs store gross; historical rows may store net |
| API `gross_forecast` / Pure | Persisted final, including adjustments | Persisted base, including distribution and Growth |
| API `final_forecast` / Display | Gross after opening-stock allocation across the selected horizon | Gross after the same opening-stock allocation |

Pure means **before stock allocation and Need Produce**, not before MODEL adjustments or PERCENTAGE Growth. CSV never derives gross from net values or adds stock back. Both modes preserve filters, periods and selected-column order. Pure report `TOTAL FORECAST` sums monthly gross and `JML FC` adds the existing safety-stock context; safety/current-stock columns remain contextual and are not recalculated. `NEED PRODUCE` is omitted. Selecting only that column in Pure returns 400: choose at least one non-production column.

Default monthly CSV keeps its existing Display headers. Pure replaces `FINAL_FORECAST` with `PURE_FORECAST` and omits `NEED_PRODUCE`, `KETERANGAN_PRODUKSI`, and `RECOMMENDATION_QUANTITY`. BOM, CRLF, escaping, and the 50,000 monthly-row cap apply identically. No import contract or database migration is introduced.

### CSV delivery checklist

- [x] Shared export-mode validation and backward-compatible default.
- [x] Pure source differs correctly between MODEL and PERCENTAGE.
- [x] FG and Others offer both modes with pending/error/retry handling.
- [x] Service, route, transport and existing UI regression tests updated.
- [x] API, frontend contract, Postman examples and changelog updated.
- [ ] Manual Excel macOS opening and browser visual verification (not run).


## Database and indexes

Prisma `Forecast`/`FGSafetyStock` period uniqueness, history indexes, and group/member relations remain authoritative in `apps/api/prisma/schema.prisma`. Existing database checks constrain period years to 2000–2100. The earlier audit remediation added no schema changes. Percentage history now adds three nullable decimal snapshot columns through `20261005163000_add_forecast_percentage_snapshots`; no table or environment variable is added. MODEL uses chunk transactions; Percentage uses its serializable run transaction. Others forecast and safety updates remain atomic and guard finalized state under locks.

```prisma
model Forecast {
  id               Int            @id @default(autoincrement())
  fg_id            String         @db.VarChar(36)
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
  mape             Decimal?       @db.Decimal(12, 4)
  need_produce     Decimal        @default(0) @db.Decimal(18, 2)
  is_actionable    Boolean        @default(false)
  forecast_for     DateTime       @db.Date
  generated_in     DateTime       @db.Date
  adjusted_at      DateTime?
  updated_by       String?        @db.VarChar(100)
  created_at       DateTime       @default(now())
  updated_at       DateTime       @updatedAt

  fg FinishGood @relation(fields: [fg_id], references: [id], onDelete: Cascade)

  @@unique([fg_id, month, year])
  @@index([status, year, month])
  @@index([year, month, need_produce])
  @@map("forecasts")
}
```

## Error catalog

| Status | Message/trigger |
| --- | --- |
| 401 / 403 | Existing authentication, active-user, route and field permission checks |
| 422 VALIDATION_ERROR | `Validasi gagal`; canonical schema issues, including full generated-period boundary |
| 400 | Domain range/eligibility violations or over-cap CSV; never expose database constraint stacks |
| 404 | `Job forecast tidak ditemukan` for absent or other-actor job |
| 409 | `Global forecast run sedang berjalan` |
| 404 | PATCH `/safety-ratio` on an FG outside ACTIVE/FAVOURITE (`FG tidak ditemukan / sudah dihapus`), like `/manual-update` |
| 409 | `Forecast mode Percentage tidak mendukung penyesuaian manual. Ubah growth atau EDAR lalu jalankan ulang.` |

Polling transport failure and worker-reported failure are distinct. UI permits status retry/dismissal after transport failure without claiming that closing cancels the job.

## Testing

From `apps/api`: `bun test --serial --timeout 60000 src/test/forecast/`. Uses guarded isolated PostgreSQL/Redis; do not point destructive test setup at development. Engine, service, route, mutation, allocation, queue, permissions, CSV, and shared-response parse tests cover the contract. Actual gate results belong in [remediation evidence](../../../../../docs/superpowers/reviews/2026-10-05-forecast-fg-settings-audit.md); a command listing is not a pass claim.

## Add-feature checklist

- Change shared schema first and test boundaries; no frontend mirror.
- Preserve layer responsibility, permissions, activity logs, finalized guards and transaction atomicity.
- Test races, repeated saves/retries and bounded query access, not only happy paths.
- Update routing/errors, frontend integration, Postman, UIT and changelog.
- Run fresh typecheck/check/tests/build and security/code review.

## Cross-references

[Frontend integration](frontend-integration.md), [Settings](settings/README.md), [Percentage](percentage/README.md), [Others](others/README.md), [RM](rm/README.md), [Recipe](recipe/README.md), [conventions](../../CONVENTIONS.md), [auth](../../AUTH.md), [errors](../../ERROR_HANDLING.md), [database](../../DATABASE.md).


## Finalized periods and percentage history

Run persists all generated M1–Mn rows. M1 means the selected start month/year,
not necessarily the current calendar month. Finalize locks existing DRAFT or
ADJUSTED rows in the requested month/year only; other periods remain rerunnable.
Existing General/Others eligibility and permissions remain unchanged.

### Finalized period freeze

A finalized month is frozen for its tab. The stored values are already protected
by the FINALIZED status filter; this freeze additionally pins the read view so
later master, run or purge changes cannot alter it:

- `is_others_snapshot` records the FG classification at finalization. A FINALIZED
  FG keeps showing in the tab it was captured in, even if its master status,
  deletion or `is_others` changes later. The opposite live tab excludes that
  captured anchor, so a classification change cannot duplicate the FG across tabs.
- The list shows only FGs captured in the finalized month for that tab. A new
  eligible FG, or one skipped at run time, cannot enter a finalized period: Run
  (MODEL and PERCENTAGE) drops new inserts for frozen months, and an Others manual
  edit that would create a row there returns 409. Existing non-final rows are
  still updatable.
- `safety_percentage_snapshot` is captured for **every** model at finalization
  (MODEL has no EDAR/ACUAN but still owns its Safety percentage). FINALIZED MODEL
  rows now read that snapshot instead of live master; Percentage rows keep their
  existing EDAR/ACUAN snapshot semantics.
- `need_produce` is rewritten at finalization to `max(0, gross M1 − opening
  stock)`, the same value the read projection returns, so the "Need Prod." sort
  matches the display. This also applies when the selected month was originally
  a non-actionable horizon row from an earlier run.
- M2–Mn remain live forecasts: they still change with later runs, and the
  finalized M1 view recomputes M2–Mn net allocation and "cukup s/d" from the
  (unchanging) stock. Opening stock and Sales History are read live by design:
  past-month Stock and Issuance are immutable until a future Inventory
  Transaction module exists, so no snapshot is stored for them.
- Detail (`GET /:fg_slug`) resolves a finalized General FG even after it left
  eligibility or was soft-deleted.
- `DELETE /inventory/fg/clean` keeps any trashed FG that owns a FINALIZED
  forecast (the Forecast FK cascades) and reports `{ count, skipped_count }`.

Concurrency uses transaction-scoped PostgreSQL advisory locks per month, keyed
by `hashtext('forecast_fg_period')` + `year*12+month-1`: finalize/unfinalize take
the exclusive lock, writers (Run chunk, Percentage run, Others manual edit) take
shared locks on every touched month in ascending order. Lock order everywhere is
advisory → `finish_goods` → `forecasts` → `fg_safety_stocks`. No lock table is
added.

Each new Percentage run captures `%ACUAN`, `%EDAR`, and `%SAFETY` in its existing
forecast batch, alongside that period's quantities. Draft reruns refresh those
snapshots. Both MODEL and PERCENTAGE reruns preserve finalized Forecast rows and
their existing Safety Stock. Changing master percentages affects subsequent
unlocked runs; it does not rewrite finalized history. Need Produce retains its
existing selected-period stock projection and safety formula.

GET list/detail responses use Master percentages for DRAFT/ADJUSTED rows.
Only FINALIZED Percentage rows use the selected anchor period's snapshots.
Optional `percentage_snapshot_available` is true for complete finalized snapshots,
false for finalized legacy rows without snapshots, omitted for MODEL and unlocked
rows. A null
ACUAN and explicit zero percentages are valid captured values. For backward
compatibility, legacy numeric API percentage fields retain master fallback;
clients must respect the false flag and show unavailable values. Table, selected
CSV and PDF display blanks/dashes for that case. No historical backfill from
current master is performed for Percentage quantities.

Deploy the additive migration and regenerate Prisma Client before using this
code. The only backfill is the finalized-period freeze: existing FINALIZED rows
get `is_others_snapshot` from the current FG classification and, for
non-Percentage rows with a NULL snapshot, `safety_percentage_snapshot` from the
current master — it freezes what is displayed and rewrites no quantity. Existing
FG/period indexes remain sufficient; the list path adds one finalized-membership
read with no per-row database round trip.

### Delivery checklist

- [x] Capture Percentage parameters per generated period with existing batch SQL.
- [x] Preserve finalized MODEL and PERCENTAGE Forecast/Safety Stock on rerun.
- [x] Distinguish unavailable legacy parameter history from current master values.
- [x] Keep selected-period, horizon persistence and Need Produce behavior intact.


Unfinalized DRAFT/ADJUSTED Percentage rows display current Master percentages,
including legacy rows without snapshots. Only FINALIZED Percentage rows select
stored parameter history and expose snapshot availability. Filtering another
month selects that month's status/history; table, CSV and PDF share this source.


### Finalize snapshot capture and period button state

PATCH `/finalize` copies the displayed Master ACUAN/EDAR/SAFETY for each
DRAFT/ADJUSTED Percentage row into its snapshot in the same transaction that
locks the period. It also captures `is_others_snapshot` and the Safety percentage
for every model (see Finalized period freeze). This covers drafts created before
the snapshot migration. Run snapshots are draft seeds; finalized percentage
history is the Master value captured at finalization. Already FINALIZED rows are
excluded: retry returns count 0 and does not recapture percentages, quantities or
Safety Stock.

GET `/` (including `is_others=true`) exposes optional `period_finalized`
metadata. General scope is true when the period has Forecast rows and no
remaining DRAFT/ADJUSTED row. Others scope counts FINALIZED rows by their
captured `is_others_snapshot` and non-final rows by live eligibility, so an FG
that left the tab after finalization cannot re-open the period. Search, status
filters and pagination do not narrow this aggregate. The page button shows
"Sudah Finalized" and disables when true; it is also disabled while loading.
Existing permissions, requests and error codes remain unchanged. CSV exports
compute the same membership but skip the display-only aggregate.

## Unfinalize (reopen) period

`PATCH /unfinalize` and `PATCH /others/unfinalize` reverse finalize for one
anchor period so it can be manually updated or re-run again. Both take the
exclusive month advisory lock, lock the period's FINALIZED rows (`FOR UPDATE`,
ordered by `fg_id`), set status back to `ADJUSTED` when `adjusted_at` is set,
otherwise `DRAFT`, and clear `is_others_snapshot` so the period reads live again.
`/unfinalize` covers every FINALIZED FG row of the period; `/others/unfinalize`
covers rows whose captured classification is Others
(`COALESCE(is_others_snapshot, fg.is_others)`), so an Others row that later
became PENDING or deleted is reopened too. No previous version is kept;
finalizing again captures fresh values. Percentage snapshots are left in place
(only read while FINALIZED; the next run/finalize overwrites them). Gated by the
dedicated `forecast:unfinalize` permission — holding `forecast:finalize` alone is
not enough. No automatic grant: admins assign the key through the RBAC matrix.
Activity log: `UPDATE` "Forecast Unfinalize:" / "Forecast Others Unfinalize:".

### Safety Stock Outlet (read-only)

Forecast FG list/detail and table CSV/PDF reports expose `safety_stock_outlet`
in whole FG units. The value is `Σ outlet ROUND(sample SD of weekly Sales × Z)`, where Z
comes from `forecast_settings.outlet_service_level` (default 80%), for the month
preceding the Forecast start period (M−1), including year rollover. It uses the
same calculation as the Outlet Safety Stock page and the Outlet Safety Stock
spreadsheet (`ROUND(STDEV(W1:W4) × Z)`): the Outlet Safety Stock owned-week
calendar (Monday–Sunday, month of Thursday, 4 or 5 weeks) and JSON snapshot
reader. All non-deleted outlets are included before Forecast pagination; only
the returned FG codes are projected.

The level is the global Forecast setting, independent of the Outlet page's saved filters or
service-level preference. `forecast:read` authorizes this aggregate; raw Outlet
Sales still requires `outlet:sales:read`. Missing Sales or an unconfigured Outlet
storage returns 0, consistent with the legacy Forecast display. Invalid configured
storage or corrupt JSON remains an error. This is a live display value, including
for finalized periods; it is not a persisted historical snapshot and does not
change FG Forecast safety stock, total demand, or production directly. Recipes
and RM planning consume the reserve through BOM conversion (see their module docs).

Table reports support the column ID `safety_stock_outlet` and header
`SAFETY STOCK OUTLET (UNIT, 80%)`. This is a display/report column, not an import
field. Sales uploads mark cached Forecast queries stale. No schema migration is
required: JSON remains the Sales source and Outlet business code is already unique.
