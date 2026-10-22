# FG Percentage forecast

## Meta

Base path: `/api/app/forecast`. Source: `src/modules/application/forecast/`; tests: `src/test/forecast/`. Uses existing Forecast, FGSafetyStock, ForecastSetting, ForecastPercentage, ForecastGroup and FinishGoodForecastParam models. Percentage is an FG engine selected through settings, not a new endpoint or a statistical run model.

## Scope and features

| Feature | Existing endpoint |
| --- | --- |
| Read/change method and activation | GET/PUT `/settings` |
| Configure growth by year/month | GET/PUT `/settings/percentages` |
| Configure role, EDAR and mirror source | `/settings/groups` |
| Queue/poll a run | POST `/run`, GET `/run/:jobId` |
| Read gross/net results | GET `/`, GET `/:fg_slug`, GET `/export` |
| Finalize/reset | PATCH `/finalize`, PATCH `/bulk-reset`, DELETE `/reset/:fg_slug` |

Out of scope: RM Percentage dispatch, ACUAN calculation, statistical accuracy, Hampers mirroring, automatic EDAR normalization. Existing MODEL and Others behavior remains supported.

## Architecture and flow

Routes validate canonical schemas and permissions; controllers adapt HTTP; run service/worker delegates to the pure Percentage engine and persistence helpers.

```mermaid
flowchart LR
  Settings[Saved FG settings] --> Dispatch{Active Percentage?}
  Dispatch -->|Yes| Snapshot[Serializable transaction and group/input locks]
  Snapshot --> Pools[Independent Main Bottle and Vial pools]
  Pools --> Gross[Growth then EDAR; gross horizon]
  Gross --> Net[Stock projection for Percentage safety]
  Net --> Persist[Chunked SQL; gross demand and separate safety]
  Persist --> Commit[Commit complete run]
  Commit --> Read[Selected-period legacy stock projection for returned results]
  Dispatch -->|No| Model[Existing MODEL path]
```

Percentage uses one SERIALIZABLE transaction across the full selected pool; SQL batches remain 500 FGs. A conflict aborts all Percentage writes and asks the user to rerun. The existing 120-second transaction timeout applies to the complete run. MODEL keeps its existing transactions per chunk. Repair parameters, group assignments and verification also share one transaction.

## DTO and schema (SSOT)

Canonical contracts: `packages/shared/src/forecast/forecast.schema.ts`, `forecast/settings/settings.schema.ts`, `forecast/settings/group.schema.ts` and `enums.ts`; consumed directly from `@erp/shared` by BE/FE. See [frontend contract](frontend-integration.md) for the exact run schema excerpt.

| Field | Meaning |
| --- | --- |
| `forecast_method` | Settings `MODEL` or `PERCENTAGE`; Percentage requires `fg_forecast_active=true` |
| Run `model_used` | Statistical subset only; omit for Percentage; `PERCENTAGE` input returns 422 |
| Result `model_used` | Stored `PERCENTAGE` marker; controls interpretation and manual-edit guards |
| `base_forecast` | Gross demand after growth and EDAR |
| Stored `final_forecast` | Gross demand, retained for selected-period read projection |
| Returned `monthly_data.final_forecast` | Operational quantity after the approved legacy stock projection |
| M1 `need_produce` | `max(0, gross M1 - opening stock)`; surplus is then allocated chronologically starting at M1 again; do not deduct stock a second time from returned need |
| `absolute_error`, `mape` | Null for Percentage; mandatory safety MAE storage remains 0 |
| `skipped_details` | Optional `{ fg, reason }[]`; existing responses remain compatible. The MODEL run also returns it (reasons `NO_ANCHOR_ISSUANCE`, `SYSTEM_RATIO_OUT_OF_RANGE`, `FG_NOT_ELIGIBLE`), and its message says a skipped FG keeps its earlier forecast |

Main Bottle and Vial eligible EDAR totals are each 100%; Atomizer/Single do not contribute to EDAR totals. ACUAN retains its whole-group diagnostic. Missing M1 growth produces a zero-write result; missing later growth truncates the produced horizon without deleting existing later rows. All produced rows are DRAFT; finalized rows are preserved. Growth accepts at most two decimals and records persisted values in transactional history; the entire generated range must remain within 2000–2100.

## Routing and authorization

All endpoints require authenticated active users and explicit existing permissions.

| Method/path | Permission | Body/query | Success |
| --- | --- | --- | --- |
| GET `/settings` | `forecast:read` | None | 200 |
| PUT `/settings` | `forecast:settings` | `RequestForecastSettingSchema` | 200 |
| GET/PUT `/settings/percentages` | `forecast:read` / `forecast:settings` | Canonical year query / percentage request | 200 |
| POST `/run` | `forecast:run` | Start month/year, optional horizon/FG; statistical model optional | 202 queued job |
| GET `/run/:jobId` | `forecast:run` | Job ID; actor-owned job | 200 queued/active/completed/failed |
| GET `/`, `/:fg_slug`, `/export` | `forecast:read` | Existing period/pagination/filter contracts | 200 |
| PATCH `/manual-update`, `/safety-ratio` | `forecast:adjust` | Existing period/FG mutation contract | 200 MODEL; 409 Percentage |
| PATCH `/finalize` | `forecast:finalize` | Month/year | 200 |
| PATCH `/bulk-reset`, DELETE `/reset/:fg_slug` | `forecast:adjust` | Existing FG/period contract | 200 |

Success JSON uses `{ status: "success", data }`; CSV is an attachment. Queue submission is not completion: poll the actor-owned job and inspect its result/error.

## Database and indexes

No new table in this remediation. The existing additive ForecastModel enum migration adds the persisted `PERCENTAGE` marker. Existing FG/period unique keys, grouping relationships and indexes remain canonical in `prisma/schema.prisma`; repair changes values/assignments only, never lifecycle status, growth or forecast results. No environment variable added.

## Error catalog

| Status/code | Message or trigger |
| --- | --- |
| 401/403 | Existing authentication/permission guards |
| 404 | `FG tidak ditemukan / tidak aktif` for an absent/ineligible run target |
| 422 `VALIDATION_ERROR` | `Mode Percentage hanya dapat dipakai saat FG Forecast aktif` for inactive activation |
| 422 `VALIDATION_ERROR` | Statistical run enum rejects `model_used: PERCENTAGE` |
| 409 `CONFLICT` | `Forecast mode Percentage tidak mendukung penyesuaian manual. Ubah growth atau EDAR lalu jalankan ulang.` |

Worker serialization conflict appears as failed job status with an explanatory rerun message; it is not a new enqueue HTTP status. Invalid stored inactive/Percentage settings fall back to MODEL with an explanation, including empty results.

## Testing

From `apps/api`:

```sh
bun test --serial --timeout 60000 src/test/forecast/forecast.percentage.engine.test.ts src/test/forecast/forecast.percentage.service.test.ts
bun test --serial --timeout 60000 src/test/forecast/settings/forecast-percentages.repair.test.ts src/test/forecast/settings/forecast-groups.seed.test.ts
bun test --serial --timeout 60000 src/test/forecast/settings/settings.diagnostics.test.ts src/test/forecast/settings/settings.service.test.ts
```

Service/repair tests use real isolated PostgreSQL/Redis test configuration. See the remediation evidence for actual command results; pure planner tests alone do not prove rollback. Never run repair apply as a test against dev.

## Change checklist

- Change canonical shared schema first when contract changes; keep no FE wire mirrors.
- Add RED/GREEN engine/service/route regressions; preserve MODEL/RM numeric semantics.
- Retain permissions, activity logging, finalization guards and transactions.
- Update this contract, local Postman examples, UIT, changelog and plan evidence.
- Run typecheck, check, tests, build and security review.

## Cross-references

- [Approved design](../../../../../../docs/superpowers/specs/2026-10-04-forecast-percentage-engine-design.md)
- [Frontend integration](frontend-integration.md)
- [Conventions](../../../CONVENTIONS.md), [authentication](../../../AUTH.md), [error handling](../../../ERROR_HANDLING.md)
- [RM](../rm/README.md), [Others](../others/README.md)


## Parameter history and finalization

Each generated period captures nullable ACUAN plus EDAR and SAFETY percentages
at Run time, using the existing atomic batch. Finalize protects the requested
period only. Rerunning either MODEL or PERCENTAGE cannot change that finalized
Forecast row or its Safety Stock. Other draft periods capture current parameters
on rerun. All generated M1–Mn remain persisted; stock projection is unchanged.
Deploy `20261005163000_add_forecast_percentage_snapshots` and regenerate Prisma
Client. Legacy rows have no reconstructed history: list/detail flag
`percentage_snapshot_available: false` tells the UI/report to show unavailable
percentages. See [Forecast contract](../README.md#finalized-periods-and-percentage-history).


Unfinalized DRAFT/ADJUSTED Percentage rows display current Master percentages,
including legacy rows without snapshots. Only FINALIZED Percentage rows select
stored parameter history and expose snapshot availability. Filtering another
month selects that month's status/history; table, CSV and PDF share this source.


### Finalize snapshot capture and period button state

PATCH `/finalize` copies the displayed Master ACUAN/EDAR/SAFETY for each
DRAFT/ADJUSTED Percentage row into its snapshot in the same transaction that
locks the period. This also covers drafts created before the snapshot migration.
Run snapshots are draft seeds; finalized percentage history is the Master value
captured at finalization. Already FINALIZED rows are excluded: retry returns
count 0 and does not recapture percentages, quantities or Safety Stock.

GET `/` (including `is_others=true`) now exposes optional `period_finalized`
metadata. It is true only when the period has Forecast rows and no remaining
DRAFT/ADJUSTED row in its finalization scope. General scope includes Others;
Others scope keeps its existing eligibility checks. Search, status filters and
pagination do not narrow this aggregate. The page button shows "Sudah Finalized"
and disables when true; it is also disabled while loading. Existing permissions,
requests and error codes remain unchanged. A single aggregate read adds one
constant database call; CSV exports skip that display-only aggregate.
