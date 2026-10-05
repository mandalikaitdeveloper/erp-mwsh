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
}).required({ start_month: true, start_year: true })
```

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
| Stored row `model_used=PERCENTAGE` | Gross tooltip for base; net final and Need Produce; block final/ratio/additional-safety edits |
| `GROWTH_NOT_CONFIGURED` | Explain missing growth |
| `NO_SALES_HISTORY` | Explain missing history |
| `NO_FORECAST_ROLE` | Explain missing role |
| `NO_POOL_SOURCE` | Explain missing eligible pool source |
| Absent `skipped_details` | Remain compatible with MODEL/RM responses |

Other existing skip reasons remain canonical in the shared enum. Manual edit controls depend on the persisted marker, not current settings. Finalize/reset keep their existing permissions and behavior. RM/Others stock interpretation is unchanged.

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
