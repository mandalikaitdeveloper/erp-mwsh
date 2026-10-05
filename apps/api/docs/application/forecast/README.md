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
| `current_stock` | Latest snapshot at or before the anchor period per location, summed across locations; no arbitrary latest-warehouse substitution |

## Routing and authorization

Authenticated active user required; every endpoint has its own permission middleware. Success JSON uses the standard response envelope. CSV is an attachment.

| Method/path | Permission | Input | Success |
| --- | --- | --- | --- |
| GET `/` | `forecast:read` | QueryForecast: pagination/filter/sort/start/horizon | 200 |
| GET `/export` | `forecast:read` | Same filters plus `export_columns` | 200 text/csv |
| GET `/:fg_slug` | `forecast:read` | Param slug; required month/year, optional horizon | 200 |
| POST `/run` | `forecast:run` | Required start month/year; optional slug/horizon/statistical model | 202 |
| GET `/run/:jobId` | `forecast:run` | Validated job ID owned by requesting actor | 200 |
| PATCH `/manual-update` | `forecast:adjust` | Required slug/month/year; exactly one quantity/ratio | 200 |
| PATCH `/safety-ratio` | `forecast:adjust` | Required slug/month/year/add_ss_ratio | 200 |
| PATCH `/others/safety-percentage` | `forecast:adjust` | Required slug/safety_percentage | 200 |
| PATCH `/finalize`, `/others/finalize` | `forecast:finalize` | Required month/year | 200 |
| PATCH `/bulk-reset`, `/others/bulk-reset` | `forecast:adjust` | Required slugs/month/year | 200 |
| DELETE `/reset/:fg_slug` | `forecast:adjust` | Slug param; required month/year query | 200 |
| DELETE `/period` | `forecast:finalize` | Required month/year query | 200 |

FINALIZED rows retain mutation/reset guards. General finalization includes Others by approved behavior; the dedicated Others path limits eligibility to Others. A transport retry of run-status polling is GET only; it never resubmits POST `/run`. Queue acceptance is not completion. Global lock ownership transfers to the worker only after successful enqueue; unsuccessful preflight/enqueue releases only its own token.

CSV export is a display report, not a Forecast import format: no Forecast import endpoint exists. Default and selected-column headers are fixed report identifiers. Numeric values remain numeric, untrusted formula-leading text is neutralized, UTF-8 BOM and CRLF are retained. The synchronous row cap is 50,000 and over-cap requests return 400 with filtering instructions.

## Database and indexes

Prisma `Forecast`/`FGSafetyStock` period uniqueness, history indexes, and group/member relations remain authoritative in `apps/api/prisma/schema.prisma`. Existing database checks constrain period years to 2000–2100. This remediation does not add a table, column, environment variable, or migration. MODEL uses chunk transactions; Percentage uses its serializable run transaction. Others forecast and safety updates remain atomic and guard finalized state under locks.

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
