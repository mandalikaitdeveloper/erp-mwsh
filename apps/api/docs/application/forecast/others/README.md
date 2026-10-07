# Forecast FG Others — Backend Scope

- **Base path:** `/api/app/forecast` (Others page uses the dedicated routes below)
- **Source folder:** `apps/api/src/modules/application/forecast/`
- **Tests path:** `apps/api/src/test/forecast/forecast.{service,routes}.test.ts`
- **Prisma models:** `FinishGood`, `FinishGoodForecastParam`, `Forecast`, `FGIssuance`, `FGStock`, `FGSafetyStock`, `ForecastSetting`
- **Description:** The Others forecast is persisted on Finish Good rows marked `is_others=true`. This scope reads, manually updates, sets the safety percentage, and finalizes only eligible Others FG forecast rows; RM Others remains unchanged. Finalize captures `is_others_snapshot=true` and the Safety percentage, freezes the displayed Others membership and %SAFETY, and blocks new rows in the frozen month (see the FG [README](README.md) "Finalized period freeze").

## Scope & Features

| Feature | Endpoint | Permission | Success |
|---|---|---|---|
| List Others FG forecasts | `GET /forecast?is_others=true` | `forecast:read` | 200 |
| Export Others FG forecasts | `GET /forecast/export?is_others=true` | `forecast:read` | 200 CSV |
| Manual edit and propagate | `PATCH /forecast/manual-update` | `forecast:adjust` | 200 |
| Edit FG Others safety percentage | `PATCH /forecast/others/safety-percentage` | `forecast:adjust` | 200 |
| Finalize Others period only | `PATCH /forecast/others/finalize` | `forecast:finalize` | 200 |
| Unfinalize Others period only | `PATCH /forecast/others/unfinalize` | `forecast:unfinalize` | 200 |
| Bulk reset selected Others | `PATCH /forecast/others/bulk-reset` | `forecast:adjust` | 200 |

The regular `PATCH /forecast/finalize` remains unchanged and continues to finalize all eligible FG forecasts in its period. The Others page must call the dedicated endpoint above.

**Out of scope:** RM Others migration/removal, automatic forecast run for Others, database schema/migration changes, editing finalized periods, and changing regular FG forecast behavior.

## Architecture & Flow

```mermaid
flowchart LR
    Page[Forecast Others page] -->|is_others=true| Read[Forecast read service]
    Page -->|manual edit| Manual[Transactional mutation]
    Manual -->|base + safety reserve| Anchor[Edited month]
    Manual -->|up to 11 following DRAFT periods| Propagate[Forward propagation]
    Page -->|safety_percentage| Safety[Transactional recompute]
    Safety -->|skip FINALIZED| Periods[Others periods]
    Page -->|month/year| Finalize[Others-only finalize]
    Finalize -->|eligible Others FG only| Locked[FINALIZED]
```

- The read service scopes rows and CSV exports by the shared `is_others` query flag; regular listing defaults to `false`.
- Bulk reset resolves only non-deleted `is_others=true` FG slugs, removes non-finalized rows from the requested period forward, and preserves historical/finalized rows.
- A manual base edit derives safety reserve from direct FG issuance over the configured safety window (zero months included), updates the selected month, then propagates the base as DRAFT through the following eleven months without overwriting ADJUSTED or FINALIZED rows. Creating a row in a month frozen for Others returns 409; propagation skips missing rows in frozen months but still updates existing DRAFT rows.
- Safety percentage changes recompute non-finalized Others rows in one transaction. FINALIZED rows are preserved.
- Both mutation paths preserve the separation between forecast base and safety reserve. For actionable rows, `need_produce = max(0, final_forecast - opening stock)`; safety reserve remains separate and is not added to this production need. Non-actionable rows retain their guarded behavior.
- Manual propagation validates all twelve generated months against the database year range 2000–2100 before any writes. An Others February 2100 edit cannot silently generate January 2101.
- Finalize locks only DRAFT/ADJUSTED rows joined to non-deleted ACTIVE/FAVOURITE Others FGs; regular FG and PENDING/deleted FG rows are excluded.

## DTO / Schema (SSOT)

The canonical wire schema is `packages/shared/src/forecast/forecast.schema.ts`, imported by the API through `@erp/shared/forecast/forecast.schema`. The request/query and response-count/mutation symbols used here are:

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

export const QueryForecastSchema = z.object({
  search: z
    .string()
    .trim()
    .max(100)
    .transform((value) => value || undefined)
    .optional(),
  status: ForecastStatusEnumSchema.optional(),
  sortBy: z.enum(["code", "need_produce"]).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
  page: zQueryNumber.pipe(z.number().int().positive()).optional(),
  take: zQueryNumber.pipe(z.number().int().positive().max(500)).optional(),
  horizon: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  start_month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  start_year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
  month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
  is_others: zQueryBool.optional(),
});
export type QueryForecastDTO = z.infer<typeof QueryForecastSchema>;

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
```

Endpoint validation narrows `RequestForecastSchema`: manual update requires `fg_slug`, `month`, `year`, and exactly one of `final_forecast` or `additional_ratio`; safety update requires `fg_slug` and `safety_percentage`; finalize requires `month` and `year`. The frontend imports these shared schemas and does not define wire mirrors. Forecast status/model/trend enums are shared from `@erp/shared/enums`.

## Routing

| Method + path | Permission | Status | Request / behavior |
|---|---|---:|---|
| `GET /forecast` | `forecast:read` | 200 | Query: shared `QueryForecastSchema`; Others page sends `is_others=true` |
| `GET /forecast/export` | `forecast:read` | 200 | Same query filters; CSV export |
| `PATCH /forecast/manual-update` | `forecast:adjust` | 200 | `{ fg_slug, month, year, final_forecast }` for Others base edit |
| `PATCH /forecast/others/safety-percentage` | `forecast:adjust` | 200 | `{ fg_slug, safety_percentage }` |
| `PATCH /forecast/others/finalize` | `forecast:finalize` | 200 | `{ month, year }`; Others rows only |
| `PATCH /forecast/others/unfinalize` | `forecast:unfinalize` | 200 | `{ month, year }`; FINALIZED rows whose captured classification is Others → ADJUSTED/DRAFT (a row that later became PENDING/deleted is reopened too) |
| `PATCH /forecast/others/bulk-reset` | `forecast:adjust` | 200 | `{ fg_slugs, month, year }`; selected Others only, forward non-finalized rows |

The controller wraps JSON results in the standard success envelope. Mutations write activity logs after service success. Errors use the standard API error envelope; see [global error handling](../../../ERROR_HANDLING.md) and [authorization](../../../AUTH.md).

## Database / Index

No migration is required. The existing `FinishGood.is_others` flag is indexed with `deleted_at`; forecasts relate to FG by `fg_id` and have a unique `(fg_id, month, year)` key. Safety percentage is stored in the existing `FinishGoodForecastParam.safety_percentage`; issuance history and period stock use the existing `FGIssuance` and `FGStock` models.

```prisma
model FinishGood {
  is_others Boolean  @default(false)
  deleted_at DateTime?
  forecasts Forecast[]
  @@index([is_others, deleted_at])
}

model Forecast {
  fg_id String @db.VarChar(36)
  month Int    @db.SmallInt
  year  Int    @db.SmallInt
  status ForecastStatus @default(DRAFT)
  fg FinishGood @relation(fields: [fg_id], references: [id], onDelete: Cascade)
  @@unique([fg_id, month, year])
}
```

## Error catalog

| HTTP code | Message | Trigger |
|---:|---|---|
| 400 | `% Safety Others hanya berlaku untuk FG Others` | Safety percentage submitted for a regular FG |
| 404 | `FG tidak ditemukan / sudah dihapus` | FG slug does not resolve to a non-deleted FG |
| 404 | `Forecast untuk periode ini belum di-run` | Manual edit targets a regular FG period without a forecast; Others manual edits may create the anchor |
| 409 | `Periode {month}/{year} sudah di-finalize, reopen dulu` | Attempt to manually change a finalized forecast, or create a new Others row in a frozen month |
| 409 | `Forecast FG Others sedang diperbarui, coba lagi` | Concurrent Others safety update hits the uniqueness guard |
| 401 | `UNAUTHORIZED` | Missing/invalid bearer token |
| 403 | `FORBIDDEN` | Caller lacks the route permission |

## Testing

- Integration/service tests: `apps/api/src/test/forecast/forecast.service.test.ts`, `apps/api/src/test/forecast/forecast.routes.test.ts`.
- Run from `apps/api`: `NODE_ENV=test bun test --serial src/test/forecast/forecast.service.test.ts src/test/forecast/forecast.routes.test.ts`.
- Type check from `apps/api`: `bun run typecheck`.

## Add-feature checklist

- [ ] Keep API and frontend on the shared forecast schemas.
- [ ] Add or update a failing integration test before changing endpoint behavior.
- [ ] Preserve Others-only filters and finalized-period guards.
- [ ] Update this contract and Postman when the API contract changes. UI/UAT artifacts are intentionally omitted per user request.
- [ ] Run focused integration tests and `bun run typecheck`.

## Cross-references

- [API conventions](../../../CONVENTIONS.md), [database conventions](../../../DATABASE.md), [auth](../../../AUTH.md), [error handling](../../../ERROR_HANDLING.md)
- [Forecast RM scope](../rm/README.md)
- Shared schema: `packages/shared/src/forecast/forecast.schema.ts`


## Table presentation

### PDF / CSV report consistency

- [x] PDF and CSV use the shared Forecast FG report-column mapper and the visible
  table column order; selection/actions never enter the report.
- [x] Safety Stock uses column ID `safety_stock`; Total Demand exports as `JML FC`.
- [x] PDF uses API `total_forecast` / `total_demand`, the selected horizon (including
  empty periods), combined sales-history periods, and signed-in preparer identity.
- [x] CSV calls existing `GET /api/app/forecast/export` with `is_others=true`,
  current filters, and comma-separated `export_columns`. PURE/DISPLAY retain
  existing semantics; PURE omits Need Produce. CSV exports all filtered rows;
  PDF prints the current page, matching General's existing behavior.

These are display-only report columns. Forecast has no CSV import contract;
export/import round-trip validation does not apply. Existing backend CSV BOM,
CRLF, formula escaping, read permission and 50,000-row cap remain authoritative.
Browser verification and manual Excel opening were skipped; browser was declined.

Forecast Others uses the same Sales History header/value components and monthly
Forecast header as Forecast FG. Dates sit in the header; compact rows use the
same quantity typography, semantic Safety/Total Demand colors and outline Reset.
The column order is forecast, Safety percentage, Total Forecast, Safety Stock,
Total Demand, stock and Need Produce. Total Demand displays the existing API
field; Others does not show statistical Growth, EDAR or ACUAN controls. Existing
Others base-edit callbacks, finalized locks and permission gates remain intact.

- [x] Align table density, header periods and computed quantity styling with FG.
- [x] Reuse FG display components without changing Others calculations or API.

Verification: existing FG columns/Others safety UI regressions and Others column
suite passed (31 tests). Browser verification remains excluded by the existing
user instruction; automated checks do not claim visual browser approval.

Frontend convention/architecture/typecheck and production build passed. Security-quality, workflow and diff checks passed. No full API or unrelated frontend suites were repeated for this presentation change.
