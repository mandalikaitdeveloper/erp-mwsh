# Percentage frontend integration

Import DTOs/schemas directly from `@erp/shared/forecast/forecast.schema`, `@erp/shared/forecast/settings/settings.schema` and `@erp/shared/enums`. [Backend scope](README.md) owns endpoint/auth/error details. No FE schema mirror.

## Run request

Verbatim canonical request and DTO (the run route selects its own subset):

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

The existing route selects these fields from the canonical request:

```ts
RequestForecastSchema.pick({
    fg_slug: true, start_month: true, start_year: true, horizon: true, model_used: true,
}).required({ start_month: true, start_year: true }).refine(
    (value) => isForecastPeriodRangeValid(value.start_year, value.start_month, value.horizon ?? 4),
    { message: FORECAST_PERIOD_RANGE_ERROR },
)
```

The range helper/message come from `@erp/shared/forecast/forecast-period` and reject generated months beyond December 2100 before enqueueing.

Percentage submission example:

```json
{ "start_month": 10, "start_year": 2026, "horizon": 3, "fg_slug": "example-fg" }
```

POST `/api/app/forecast/run` returns 202 with `data.jobId` and `data.state="queued"`. Poll GET `/run/:jobId`; completed status contains `data.result`, failed status contains `data.error`. Result contract includes counts, skipped FG identifiers, message and optional skip details. Examples in Postman are contract fixtures, not recorded live responses.

## Field and enum mapping

| Contract | FE behavior |
| --- | --- |
| `FORECAST_RUN_MODEL` | FG/RM statistical choices; never offer Percentage as run `model_used` |
| Saved active Percentage settings | Hide statistical controls, omit `model_used`, explain whole-group recalculation and draft replacement |
| Row `model_used=PERCENTAGE` | Persisted final_forecast retains gross demand; returned period values and Need Produce use selected-period stock projection. Show gross tooltip; do not deduct stock again from returned values. Block final/ratio/additional-safety edits. |
| `distribution_percentage` | Read-only %EDAR column after Nama FG in active Percentage mode |
| `reference_distribution_percentage` | Read-only %ACUAN; null displays —, zero remains 0% |
| `safety_percentage` | Read-only %SAFETY from FG parameters; replaces the computed System/Manual ratio column in active Percentage mode |
| `GROWTH_NOT_CONFIGURED` | Explain missing growth |
| `NO_SALES_HISTORY` | Explain missing history |
| `NO_FORECAST_ROLE` | Explain missing role |
| `NO_POOL_SOURCE` | Explain missing eligible pool source |
| Absent `skipped_details` | Remain compatible with MODEL/RM responses |

Other existing skip reasons remain canonical in the shared enum. Manual edit controls depend on the persisted marker, not current settings. Finalize/reset keep their existing permissions and behavior. RM/Others stock interpretation is unchanged.

These percentage values are already stored as percentage points; display them
without multiplying by 100. In active Percentages, month and Growth appear once
in the Forecast header, with values/trends below. Sales History months also
appear once in its header. `safety_window_months` from Forecast Settings labels
the Safety Horizon and highlights the first visible periods in green, limited
to the displayed horizon. These are current settings; rerun forecasts to apply
changed settings to stored results. MODEL calculations and adjustment gates
remain unchanged. Safety Stock quantity uses green text. Forecast FG suppresses
repeated grouping badges and uses subtle grouping backgrounds; hovering the FG
name still identifies its grouping.
Manual UI checks and browser limitations are recorded in
[`forecast-fg-parameter-columns-fe-uit.md`](../../../../../../docs/testing/forecast-fg-parameter-columns-fe-uit.md).

## Existing services and hooks

Transport implementation: `apps/web/src/features/forecast/forecast.service.ts`; settings transport: `settings/settings.service.ts`. Existing query factories and hooks remain in `forecast.queries.ts`, `use.forecast.ts`, `settings/settings.queries.ts` and `settings/use.settings.ts`. These existing APIs are reused; no new CRUD endpoint/hook family is introduced.

Run dialog uses its scoped settings hook to refresh on every open, even with cached settings. Loading, refresh failure or missing fresh settings blocks submission. Global settings consumers retain their previous cache policy. The backend remains authoritative if settings change after dialog refresh or after enqueue.

Growth drafts belong to the successfully loaded year. Year navigation resets old draft values; pending/error queries disable edits/save. Background refresh for the same year preserves a dirty draft.

```mermaid
sequenceDiagram
  participant UI as Run dialog
  participant API as Existing forecast API
  participant Worker
  UI->>API: Refresh settings on open
  API-->>UI: Current activation and method
  UI->>API: POST /run (omit model_used for Percentage)
  API-->>UI: 202 jobId
  API->>Worker: Existing BullMQ job
  Worker->>Worker: Group snapshot, gross/net, atomic persistence
  UI->>API: GET /run/:jobId
  API-->>UI: Completed result or failed error
```

## UIT and evidence

[UIT checklist](../../../../../../docs/testing/forecast-percentage-fe-uit.md) covers settings, dialog, gross/net rows, guards, print and loading/error states. Browser verification was explicitly declined by the owner; automated checks do not imply browser sign-off. Full regression evidence is recorded in the remediation report.
# Configurable General Forecast reports

General Forecast Print/PDF and CSV follow the table's visible data-column order,
including reordered and pinned columns. Checkbox/action columns are excluded.
History and forecast groups expand to ordered month/year columns. PDF retains
Legacy color cues and the configured Percentage safety-window background.

`GET /forecast/export` accepts optional `export_columns`, a comma-separated,
unique allowlisted list of table column IDs (maximum 500 characters). The
canonical IDs and projection live in `@erp/shared/forecast/forecast-report`.
With this parameter, CSV has one row per FG and only requested data columns;
without it, the detailed monthly export remains unchanged. Both modes export
all rows matching the current filters, not only the current UI page. Print
continues to use the currently loaded rows.

All selected report headers/fields are display-only: General Forecast has no
matching CSV import contract. CSV retains numeric values, UTF-8 BOM, CRLF,
RFC 4180 escaping, `text/csv` response and the existing 50,000 monthly-row cap.
Unsupported/duplicate column IDs return validation status 422; export access
still requires `forecast:read`.
