# Forecast Settings — current backend contract

## Meta

Base path: `/api/app/forecast/settings`. Source: `apps/api/src/modules/application/forecast/settings/`; tests: `apps/api/src/test/forecast/settings/`. Models: `ForecastSetting`, `ForecastGroup`, `FinishGoodForecastParam`, `ForecastPercentage`, `ForecastConfigHistory`.

Settings controls the saved engine, history/safety windows, groups, ACUAN/EDAR, monthly Growth and configuration history. This current contract supersedes dated implementation-state claims in historical plans.

## Scope and features

| Feature | Endpoint |
| --- | --- |
| Global engine and windows | GET/PUT `/` |
| Groups and versioned members | GET/POST `/groups`, GET/PUT/DELETE `/groups/:id` |
| Candidate bootstrap | POST `/groups/bootstrap-preview`, `/groups/bootstrap-confirm` |
| Eligible FG lookup | GET `/fg-options` |
| Monthly Growth | GET/PUT `/percentages` |
| Configuration history | GET `/history`, POST `/history/clear` |

These configure existing engines; saving settings does not automatically run forecasting. Mirror metadata does not implement Hampers engine mirroring. No tenant model is inferred from deployment names.

## Architecture and flow

```mermaid
flowchart LR
  UI[Settings draft and its baseline] --> Route[Strict shared validation and permissions]
  Route --> Controller[Thin HTTP adapter]
  Controller --> Service[Settings service]
  Service --> Transaction[Atomic guarded writes]
  Transaction --> Data[Singleton groups parameters and Growth]
  Transaction --> History[Before and after persisted values]
  Data --> Response[Shared response DTO and query invalidation]
```

Group drafts retain the version loaded with their name/members. A refreshed server version cannot silently authorize an older draft. Conflicting saves preserve edits and require explicit reload/reconciliation. Global dirty drafts are preserved on background refresh; explicit reload or successful own save replaces their baseline.

## DTO and schema (SSOT)

Source: `packages/shared/src/forecast/settings/`; backend `settings.schema.ts` re-exports these modules, frontend imports directly. Canonical enums live in `@erp/shared/enums`. Request DTOs use `z.input`; responses and validated query/params use `z.infer`.

```ts
export const RequestForecastSettingSchema = z.object({
  forecast_method: ForecastMethodEnumSchema,
  use_lead_time: z.boolean(),
  sales_history_months: z.number().int().min(1).max(12),
  outlet_service_level: OutletServiceLevelSchema.default(80), // 80 | 85 | 90 | 95 | 97.5 | 98 | 99 | 99.5 | 99.9
  safety_window_months: z.number().int().min(1).max(12),
  fg_forecast_active: z.boolean().default(true),
  auto_selection_metric: ForecastAutoMetricEnumSchema.default("MAE"),
  auto_mape_threshold: z.number().min(0).max(999.99).nullable().default(null),
}).superRefine((data, ctx) => {
  if (data.fg_forecast_active && data.auto_mape_threshold !== null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "auto_mape_threshold harus null saat FG forecast aktif",
      path: ["auto_mape_threshold"],
    });
  }
  if (data.forecast_method === "PERCENTAGE" && !data.fg_forecast_active) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Mode Percentage hanya dapat dipakai saat FG Forecast aktif",
      path: ["forecast_method"],
    });
  }
});
export type RequestForecastSettingDTO = z.input<typeof RequestForecastSettingSchema>;
```

| Contract module | Fields and semantics |
| --- | --- |
| `settings.schema` | MODEL/PERCENTAGE, boolean active/lead-time settings, history/safety windows 1–12, MAE/MAPE, nullable MAPE threshold |
| `group.schema` | Name, optional base version (required by PUT consumer), member slugs, role, mirror source, ACUAN/EDAR/safety values, reason; versioned response with diagnostics |
| `percentage.schema` | Year 2000–2100; unique months 1–12; strict number -100..999.99 with at most two decimals or null; null deletes, zero is a configured value |
| `bootstrap.schema` | Non-persisted reviewed candidates, then atomic confirmation result; stale candidates conflict |
| `history.schema` | Typed entity/action filters, actor/date/group filters and paginated before/after history; scoped clear contract |
| `fg-option.schema` | Eligible FG query and response; no locally duplicated wire schema |

Growth changed values and history commit together. Equal persisted value is a no-op. Concurrent first upserts may both succeed but history must chain the actual persisted values; competing changes to initially existing rows retain guarded conflict/rollback behavior. Batch reads/writes and one transaction-scoped Growth/year coordination lock prevent missing-row history races without per-month query loops.

## Routing and authorization

Authenticated active user required. Success status shown below; input validation remains 422.

| Method/path | Permission | Input | Success |
| --- | --- | --- | --- |
| GET `/` | `forecast:read` or `forecast:rm:read` | None | 200 |
| PUT `/` | `forecast:settings` | RequestForecastSetting | 200 |
| GET `/groups` | `forecast:read` | QueryForecastGroup | 200 |
| POST `/groups` | `forecast:settings` | RequestForecastGroup omitting version | 201 |
| GET `/groups/:id` | `forecast:read` | ParamForecastGroup | 200 |
| PUT `/groups/:id` | Any settings/ACUAN/EDAR management permission, then field-specific checks | Required version plus group members/name/reason | 200 |
| DELETE `/groups/:id` | `forecast:settings` | ParamForecastGroup | 200 |
| POST `/groups/bootstrap-preview` | `forecast:read` | RequestForecastBootstrap | 200 |
| POST `/groups/bootstrap-confirm` | `forecast:settings` | RequestForecastBootstrapConfirm | 201 |
| GET `/fg-options` | `forecast:read` | QueryForecastFgOption | 200 |
| GET `/percentages` | `forecast:read` | Required year query | 200 (12 slots) |
| PUT `/percentages` | `forecast:settings` | Required year/values; optional reason | 200 |
| GET `/history` | `forecast:read` | QueryForecastHistory | 200 |
| POST `/history/clear` | `forecast:history-clear` | RequestForecastHistoryClear | 200 |

`forecast:settings` does not substitute for `forecast:acuan-manage` or `forecast:edar-manage` when their fields change. Initializing null ACUAN from EDAR also requires ACUAN management permission. Bootstrap preview does not persist groups; confirmation rechecks eligibility and ownership in its transaction. System-role bypass follows existing permission middleware, not an additional frontend trust rule.

## Database and indexes

`ForecastPercentage.value` is `Decimal(7,2)` with unique `[year, month]`. `ForecastConfigHistory` indexes created_at, entity_type/created_at, group_id/created_at and actor_email/created_at. Groups have optimistic version guards and member relationship constraints. No database migration or environment change is required for this remediation. Current complete model definitions remain in `apps/api/prisma/schema.prisma`.

```prisma
model ForecastPercentage {
  id         Int      @id @default(autoincrement())
  year       Int      @db.SmallInt
  month      Int      @db.SmallInt
  value      Decimal  @db.Decimal(7, 2)
  updated_by String?  @db.VarChar(100)
  created_at DateTime @default(now())
  updated_at DateTime @updatedAt

  @@unique([year, month])
  @@map("forecast_percentages")
}
```

## Error catalog

| Status | Message/trigger |
| --- | --- |
| 401 / 403 | Authentication/active-user/route permissions |
| 422 | `Validasi gagal`; `Growth maksimal 2 angka desimal`, `Bulan tidak boleh duplikat`, other canonical issues |
| 404 | `Forecast group tidak ditemukan` |
| 409 | `Forecast group version sudah berubah` |
| 409 | `Forecast percentage berubah selama penyimpanan` |
| 409 | `Bootstrap sudah tidak berlaku` |
| 403 | `Perubahan struktur tidak diizinkan`, `Perubahan ACUAN tidak diizinkan`, `Perubahan EDAR tidak diizinkan` |
| 400 | `Nama group sudah digunakan`, `Mirror source tidak valid`, `Mirror cycle terdeteksi`, duplicate member/business validation |

## Testing

From `apps/api`: `bun test --serial --timeout 60000 src/test/forecast/settings/`. Tests use real isolated PostgreSQL/Redis. Required coverage includes before/after chain, precision, equal-save/no-op, missing and existing-row concurrency, atomic rollback, group versions, permission-specific writes, bootstrap stale confirmation, route status and shared response parsing. Counts/results belong in implementation evidence rather than being inferred from this command.

## Add-feature checklist

- Canonical shared schema/DTO, strict types and Indonesian validation.
- Batch DB access, deterministic coordination/row locks, atomic data/history and correct no-op behavior.
- Explicit route and field permissions, activity logging and version conflict UX.
- RED/GREEN service/route/state regressions; fresh check/typecheck/tests/build and security review.
- Update current docs, Postman, UIT and changelog together.

## Cross-references

[Frontend integration](frontend-integration.md), [General Forecast](../README.md), [Percentage](../percentage/README.md), [conventions](../../../CONVENTIONS.md), [auth](../../../AUTH.md), [errors](../../../ERROR_HANDLING.md), [database](../../../DATABASE.md).
