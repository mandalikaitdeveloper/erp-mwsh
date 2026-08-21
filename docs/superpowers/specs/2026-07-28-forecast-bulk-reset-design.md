# Forecast Bulk Reset — Design Spec

Date: 2026-07-28
Branch: `feature/fg-forecasting`
Module: `apps/api/src/modules/application/forecast/`, `apps/web/src/features/forecast/`

> **Historical design notice (reconciled 2026-07-30):** The original body
> records the pre-final implementation proposal. The Final Implementation
> Reconciliation addendum at the end is authoritative. Old `fg_id`/`fg_ids`,
> dedicated bulk request DTO, shared `ForecastWhereInput` delete predicate,
> and controller-only audit snippets are superseded.

## Problem

The forecast list currently has two reset paths, both destructive without any
temporal or status guard:

- `resetByFg(fg_id)` — deletes **every** `Forecast`/`FGSafetyStock` row for one
  FG, including past periods and `FINALIZED` ones.
- `deleteByPeriod(month, year)` — deletes every row for one period across
  **all** FGs, also with no `status` filter.

There is no way to reset a hand-picked set of FGs at once, and both existing
paths can currently destroy locked (`FINALIZED`) or historical data that
should never be touched by a reset action.

## Goal

1. Add **Bulk Reset**: multi-select FG rows in the forecast table, reset
   forecast + safety-stock data for those FGs, scoped to the active period
   (M1) and forward only.
2. Apply the same scope rule to the two existing reset paths, closing the gap
   above. One shared predicate, three call sites.

## Shared rule

A `Forecast`/`FGSafetyStock` row is resettable only if:

```
(year > :active_year OR (year = :active_year AND month >= :active_month))
AND status <> 'FINALIZED'
```

Rows before the active period, or `FINALIZED` regardless of period, are never
deleted by any reset path. `deleteByPeriod` already only ever targets a single
`(month, year)`, so for that path the range condition collapses to `year =
:year AND month = :month` — it never needed the "and forward" half; only the
`status <> 'FINALIZED'` half is new there.

## Monorepo development flow

This module already has a committed shared contract (`@erp/shared/forecast/forecast.schema`)
from the original forecasting feature. The new `RequestForecastBulkResetSchema`
addition to that same file **is** the fork point for this increment — once it's
committed, BE (route/service) and FE (service/hook/UI) proceed as independent
parallel tracks per this repo's Contract-First rule. FE does not wait on the BE
service fix to `resetByFg`/`deleteByPeriod`; it only needs the schema shapes.

## Architecture

```
FE: DataTable row-selection (existing prop, newly wired)
      │
      ▼
  BulkResetConfirmDialog ──mutate──▶ useActionBulkResetForecast()
                                           │
                                           ▼
                              forecastService.bulkReset()
                                           │  PATCH /forecast/bulk-reset
                                           ▼
BE: forecastRoute ─▶ bulkResetHandler ─▶ forecastService.bulkReset()
                                           │
                                           ▼
                         $transaction: deleteMany(Forecast) + deleteMany(FGSafetyStock)
                         both WHERE fg_id IN (...) AND <shared rule>
```

## Backend

### Schema (`packages/shared/src/forecast/forecast.schema.ts`)

```ts
export const RequestForecastBulkResetSchema = z
  .object({
    fg_ids: z.array(z.string().uuid()).min(1).max(500),
    month: z.number().int().min(1).max(12),
    year: z.number().int().min(2000).max(2100),
  })
  .strict();
export type RequestForecastBulkResetDTO = z.input<
  typeof RequestForecastBulkResetSchema
>;
```

Follows the exact precedent of `RequestRMBulkForecastSchema` (array `.min(1).max(500)`,
`.strict()`). This is a new named pair (like `RequestForecastSettingSchema` already
is for the settings sub-resource) — bulk-reset's shape (array of ids + period) is
not a `.pick()`/`.omit()` of the single-resource `RequestForecastSchema`, so a
new schema is warranted, not an Iron-Law violation.

`ResponseForecastResetSchema` (shared by all three reset paths — no divergence):

```ts
export const ResponseForecastResetSchema = z.object({
  forecast: z.number().int().nonnegative(),
  safety_stock: z.number().int().nonnegative(),
  skipped_count: z.number().int().nonnegative(), // FGs whose active-period row was FINALIZED, untouched
});
```

`apps/api/.../forecast.schema.ts` stays a pure re-export — no change needed there.

### Service (`forecast.service.ts`)

```ts
const resettablePeriod = (
  month: number,
  year: number,
): Prisma.ForecastWhereInput => ({
  status: { not: "FINALIZED" },
  OR: [{ year: { gt: year } }, { year, month: { gte: month } }],
});

export const bulkReset = async (
  fg_ids: string[],
  month: number,
  year: number,
): Promise<ResponseForecastResetDTO> => {
  return prisma.$transaction(async (tx) => {
    const where = { fg_id: { in: fg_ids }, ...resettablePeriod(month, year) };
    // Read the resettable set BEFORE deleting — deleteMany's return is only a
    // row count, not which fg_ids it touched, so skipped_count needs this
    // pre-read to diff against fg_ids.length.
    const touched = await tx.forecast.findMany({
      where,
      select: { fg_id: true },
      distinct: ["fg_id"],
    });
    const forecastResult = await tx.forecast.deleteMany({ where });
    const safetyStockResult = await tx.fGSafetyStock.deleteMany({ where });
    const skipped_count = fg_ids.length - touched.length;
    return {
      forecast: forecastResult.count,
      safety_stock: safetyStockResult.count,
      skipped_count,
    };
  });
};
```

**Implementer note:** this must use `prisma.$transaction(async (tx) => {...})`
(interactive form), not the array form `$transaction([op1, op2, op3])` — the
array form runs all statements in one transaction but gives no ordering
guarantee suitable for "read the resettable set, then delete it" as a single
atomic read-then-write. The interactive form above sequences the read before
both deletes explicitly.

`resetByFg` and `deleteByPeriod` both gain the same `resettablePeriod(...)`
guard in their `where`:

```ts
export const resetByFg = async (
  fg_id: string,
  month: number,
  year: number,
  actorEmail: string,
): Promise<ResponseForecastResetDTO> => {
  /* where: { fg_id, ...resettablePeriod(month, year) } */
};

export const deleteByPeriod = async (
  data: Required<Pick<QueryForecastDTO, "month" | "year">>,
  actorEmail: string,
): Promise<ResponseForecastResetDTO> => {
  /* where: { month, year, status: { not: "FINALIZED" } } */
};
```

`resetByFg`'s signature changes (`month`/`year` become required params) — this
is a breaking change to its route/controller/FE call sites, tracked as its own
plan task.

### Route (`forecast.route.ts`)

```ts
forecastRoute.patch(
  "/bulk-reset",
  requirePerm("forecast:adjust"),
  validate("json", RequestForecastBulkResetSchema),
  bulkResetHandler,
);
forecastRoute.delete(
  "/reset/:fg_id",
  requirePerm("forecast:adjust"),
  validate("param", ParamForecastSchema),
  validate(
    "query",
    QueryForecastSchema.pick({ month: true, year: true }).required({
      month: true,
      year: true,
    }),
  ),
  resetHandler,
);
```

`/bulk-reset` is registered before `/:fg_id`-style dynamic routes per the file's
existing "static paths first" convention. `PATCH` (not `DELETE`) because the
request needs a JSON body (up to 500 UUIDs) — mirrors `/forecast-eligibility`'s
precedent for exactly this reason (DELETE-with-body is non-standard and some
clients drop it).

### Controller (`forecast.controller.ts`)

```ts
export const bulkResetHandler = async (c: Context) => {
  const body = getValidated<RequestForecastBulkResetDTO>(c, "json");
  const actorEmail = (c.get("user") as RequestUser).email;
  const result = await forecastService.bulkReset(
    body.fg_ids,
    body.month,
    body.year,
  );
  await logActivity(
    c,
    "DELETE",
    `Forecast Bulk Reset: ${body.fg_ids.length} FG diminta, ${result.forecast} forecast + ${result.safety_stock} safety-stock terhapus, ${result.skipped_count} dilewati (finalized)`,
  );
  return sendSuccess(c, result, 200);
};
```

`resetHandler` gains the `month`/`year` query params (same `getValidated`
pattern used by `detailHandler`).

### Database

No new columns, no new index. The bulk delete's `WHERE fg_id IN (...) AND
(year, month) >= (...) AND status <> 'FINALIZED'` is serviced by the existing
`@@unique([fg_id, month, year])` (covers the `fg_id`+period lookup) and
`@@index([status, year, month])` (covers the status/period filter) — both
already exist on `Forecast` from the original module. Confirmed sufficient by
reasoning from the existing Task 13b EXPLAIN ANALYZE pass (same table, same
column set, bounded `IN` list of ≤500 ids); no new EXPLAIN ANALYZE pass is
warranted since no new index or query shape is introduced beyond what's already
proven.

## Frontend

### Schema

No local file — `RequestForecastBulkResetDTO`/`ResponseForecastResetDTO`
imported directly from `@erp/shared/forecast/forecast.schema`, per F005.

### Service (`forecast.service.ts`)

```ts
export const bulkReset = (
  body: RequestForecastBulkResetDTO,
): Promise<ResponseForecastResetDTO> =>
  apiFetch<ResponseForecastResetDTO>(`${BASE}/bulk-reset`, {
    method: "PATCH",
    json: body,
  });

export const resetByFg = (
  fg_id: string,
  params: Required<Pick<QueryForecastDTO, "month" | "year">>,
): Promise<ResponseForecastResetDTO> =>
  apiFetch<ResponseForecastResetDTO>(`${BASE}/reset/${fg_id}`, {
    method: "DELETE",
    searchParams: toParams(params),
  });
```

### Hook (`use.forecast.ts`)

```ts
export function useActionBulkResetForecast() {
  const setNotif = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const invalidate = useInvalidateForecast();
  return useMutation<
    ResponseForecastResetDTO,
    ApiClientError,
    RequestForecastBulkResetDTO
  >({
    mutationKey: ["forecast", "bulk-reset"],
    mutationFn: (body) => forecastService.bulkReset(body),
    onSuccess: (data) => {
      setNotif({
        title: "Bulk Reset",
        message:
          data.skipped_count > 0
            ? `${data.forecast} forecast direset, ${data.skipped_count} FG dilewati (sudah finalized)`
            : `${data.forecast} forecast direset`,
      });
      invalidate();
    },
    onError: (err) =>
      setError({ message: err.message || "Gagal bulk reset forecast" }),
  });
}
```

`useActionResetForecast` (existing) gains `month`/`year` params in its
`mutationFn` signature to match the fixed `resetByFg`.

### UI

- `ForecastList` (`components/index.tsx`): add `rowSelection`/`onRowSelectionChange`
  state, pass to `DataTable` (props already exist — `enableMultiSelect`,
  `rowSelection`, `onRowSelectionChange`, `getRowId` already wired for
  `row.fg_id`). Toolbar shows a "Bulk Reset (N)" button when selection is
  non-empty, gated `<Can perm={PERMISSIONS.forecast.adjust}>`.
- New `BulkResetConfirmDialog` (mirrors `ResetConfirmDialog`): lists selected
  FG codes (scrollable past ~10), states the active-period-forward /
  non-finalized scope explicitly in the confirm copy, calls
  `useActionBulkResetForecast().mutate({ fg_ids, month: table.start_month, year: table.start_year })`.
  On success, clears `rowSelection` state in `ForecastList`.
- `ResetConfirmDialog` (existing, per-row): gains `month`/`year` props.
  `ResetConfirmDialog` is instantiated inside `RowActions` in `columns.tsx`,
  not directly in `index.tsx`. `getForecastColumns({ periods, ... })` already
  has `periods` in closure (built in `index.tsx` from `table.start_month`/
  `table.start_year`), and `periods[0]` **is** the active period by
  construction (first entry of the horizon array) — the same value the
  forecast-grid cells already key off of. The "actions" column's cell renderer
  passes `periods[0]` down as a new prop on `RowActions` (which doesn't
  receive it today, only `row`); `RowActions` forwards `month`/`year` from it
  into `ResetConfirmDialog`. No new parameter on `getForecastColumns` itself —
  only `RowActions`' own prop signature grows.

## Error handling

- `RequestForecastBulkResetSchema`'s `.max(500)` → 422 via the existing
  `validate("json", ...)` middleware, same as `/forecast-eligibility`.
  `.min(1)` → 422 on an empty array (defensive; the Bulk Reset button is only
  rendered when selection is non-empty, but the BE must not trust that).
- No FG in `fg_ids` matching an existing resettable row → not an error;
  `forecast`/`safety_stock` counts are `0`, `skipped_count` = `fg_ids.length`
  if all were `FINALIZED`, or a smaller number if some simply had no row for
  this period at all (never run). The response doesn't distinguish
  "FINALIZED" from "never run" within `skipped_count` — both are `0`-effect
  outcomes and the UI messaging doesn't need to tell them apart.
- `forecast:adjust` missing → 403 via `requirePerm`, same as today's
  `resetByFg`/`deleteByPeriod`.

## Testing

### Backend

- Unit (`forecast.service.test.ts`): `bulkReset` — active period deleted,
  future period deleted, past period untouched, `FINALIZED` untouched,
  `skipped_count` correct when some FGs are all-finalized; `resetByFg` and
  `deleteByPeriod` — same four scope assertions added to their existing test
  blocks.
- Integration (route test): `PATCH /forecast/bulk-reset` — 200 happy path,
  422 on `fg_ids.length` 0 and 501, 403 without `forecast:adjust`.

### Frontend

- `forecast-list.test.tsx`: select 2 rows → "Bulk Reset (2)" button appears →
  confirm → `useActionBulkResetForecast().mutate` called with the right
  `fg_ids`/`month`/`year`; selection clears after success.
- `forecast-components.test.tsx`: `BulkResetConfirmDialog` unit tests
  (renders selected codes, confirm triggers mutate, cancel doesn't).
- Existing `ResetConfirmDialog` tests updated for the new `month`/`year` props.

## SOP Compliance — Backend

| Rule (ID)                                                        | Applies? | How the design satisfies it                                                                                                                                                                                                     |
| ---------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1)        | yes      | `RequestForecastBulkResetSchema` added to `packages/shared/src/forecast/forecast.schema.ts`; `apps/api/.../forecast.schema.ts` stays a pure re-export, no local `z.object`.                                                     |
| Schema 4-pair + Iron Law (R005)                                  | yes      | New pair follows the existing `RequestForecastSettingSchema` precedent for a sub-action with its own shape (array + period), not a `.pick()` of the base resource — not a "RequestCreateX" derivative, so no Iron Law conflict. |
| Mutation handler logActivity (R002)                              | yes      | `bulkResetHandler` calls `logActivity(c, "DELETE", ...)` with FG count + result counts.                                                                                                                                         |
| ≥2 mutations → $transaction (R003)                               | yes      | `bulkReset` wraps `deleteMany`(Forecast) + `deleteMany`(FGSafetyStock) + the pre-delete `findMany` in one interactive `$transaction`.                                                                                           |
| Single mutation try/catch (R007)                                 | N/A      | `deleteMany` doesn't throw P2025 (unlike `update`/`delete` on a unique key) — no not-found case to map.                                                                                                                         |
| ApiResponse not c.json (R004)                                    | yes      | `bulkResetHandler` returns `sendSuccess(c, result, 200)`.                                                                                                                                                                       |
| Route default export (R006)                                      | yes      | No change to the file's `export default forecastRoute` — new route added to the existing instance.                                                                                                                              |
| DB-isolation — only service touches prisma (D1)                  | yes      | `bulkReset` lives in `forecast.service.ts`; controller/route never import `config/prisma`.                                                                                                                                      |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes      | New code added to existing `forecast.{schema,service,controller,route}.ts` files only — no new files, no new cross-feature import.                                                                                              |
| Index design (backend-database)                                  | yes      | No new column/index needed — existing `@@unique([fg_id,month,year])` + `@@index([status,year,month])` already cover the bulk delete's predicate; reasoned from the already-EXPLAIN-ANALYZE'd Task 13b pass on the same table.   |
| Raw SQL safety (backend-service §B)                              | N/A      | No raw SQL — `deleteMany`/`findMany` via Prisma fluent API only.                                                                                                                                                                |
| HTTP status codes (backend-controller-routes)                    | yes      | 200 (mutation on existing resource, not a create) — matches `resetHandler`/`deleteByPeriodHandler` today; 422 via `validate` middleware on schema violation; 403 via `requirePerm`.                                             |
| Type safety — no any, Record<string, any>, bare Function (R001)  | yes      | `bulkReset` typed `Promise<ResponseForecastResetDTO>`; `resettablePeriod` typed `Prisma.ForecastWhereInput`; no `any`/`unknown` in signatures.                                                                                  |
| Testing — unit + integration (backend-testing)                   | yes      | See Testing section — unit scope-boundary tests + integration route test (200/422/403).                                                                                                                                         |
| Import pipeline (backend-import-pipeline)                        | N/A      | Synchronous bulk delete, not a file import — no BullMQ/Redis lock needed (bounded at 500 ids × ≤12 periods, sub-second `deleteMany`).                                                                                           |
| Export CSV (backend-export-csv)                                  | N/A      | Not an export endpoint.                                                                                                                                                                                                         |

## SOP Compliance — Frontend

| Rule (ID)                                                               | Applies? | How the design satisfies it                                                                                                                                                           |
| ----------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Type safety — no any, as any, Record<string, any>, bare Function (F001) | yes      | `bulkReset`/`useActionBulkResetForecast` fully typed against `RequestForecastBulkResetDTO`/`ResponseForecastResetDTO`; no `any` introduced.                                           |
| Return type `unknown` — use specific DTO (F006)                         | yes      | `forecastService.bulkReset` returns `Promise<ResponseForecastResetDTO>`, not `Promise<unknown>`.                                                                                      |
| Mutation-hook naming (F002)                                             | yes      | `useActionBulkResetForecast` — `useAction*` prefix, matches `useActionResetForecast` sibling.                                                                                         |
| Component ≤400 lines (F003, advisory)                                   | yes      | New `BulkResetConfirmDialog` is a small, single-purpose dialog (~40 lines, mirrors `ResetConfirmDialog`); `ForecastList`/`columns.tsx` additions are a few lines each, not a rewrite. |
| useMutation explicit generic (F004)                                     | yes      | `useMutation<ResponseForecastResetDTO, ApiClientError, RequestForecastBulkResetDTO>({...})`.                                                                                          |
| No schema mirror — import from @erp/shared (F005, BLOCKING)             | yes      | No local `z.object` — `RequestForecastBulkResetDTO`/`ResponseForecastResetDTO` imported directly from `@erp/shared/forecast/forecast.schema`.                                         |
| No cross-feature .service.ts import (FS1)                               | yes      | `bulkReset`/hook stay inside `features/forecast/`; no import from another feature's service.                                                                                          |
| Layer direction (FL1-FL3)                                               | yes      | `forecast.service.ts` (service) → `use.forecast.ts` (hooks) → `components/*` (UI) — no upward import.                                                                                 |
| Leaf-prefix naming (FN1)                                                | yes      | `bulk-reset-confirm-dialog.tsx` under `features/forecast/components/` — no dotted-compound repeating `forecast`.                                                                      |

## Open items for the plan

- Exact wording of the Bulk Reset confirm-dialog copy (destructive-action
  phrasing) — left to the implementer, following `ResetConfirmDialog`'s
  existing tone.
- Whether `rowSelection` state should reset on table filter/period change
  (recommended: yes, to avoid a stale selection spanning periods) — carry into
  the plan as an explicit task note so the executor doesn't skip it.

## Addendum (2026-07-29): `actorEmail` dropped from `resetByFg`/`deleteByPeriod`

**Supersedes:** the `resetByFg`/`deleteByPeriod` signatures shown above (lines
144-150) and the corresponding note in
`docs/superpowers/plans/2026-07-28-forecast-bulk-reset.md` ("`actorEmail`
stays an unused parameter... kept for signature parity... Do not remove it").

A `backend-code-review` pass on the shipped module (commit `ba6f0f5`) flagged
`actorEmail` on both functions as dead — neither body ever reads it, both are
hard deletes with no `updated_by`/audit column to write it to. "Signature
parity with every other mutation in this file" was the original justification,
but every _other_ mutation in `forecast.service.ts` actually writes
`actorEmail` into `updated_by`; these two never did, so the parity argument
doesn't hold up under review. `actorEmail` is now removed from both
signatures; the controller no longer extracts it for these two call sites
(it still does for every mutation that writes `updated_by`, and for
`logActivity`, which reads the actor from `c` directly, not from this param).

## Addendum (2026-07-30): Final Implementation Reconciliation

This addendum supersedes both the original proposal and the 2026-07-29
`actorEmail` removal addendum.

### Contract

- Public single-FG identity is `fg_slug`; bulk identity is `fg_slugs`.
- The base `RequestForecastSchema` owns optional `fg_slug` and `fg_slugs`.
  The bulk route validates an inline derivative:

```ts
RequestForecastSchema.pick({
  fg_slugs: true,
  month: true,
  year: true,
}).required({ fg_slugs: true, month: true, year: true });
```

- There is no exported `RequestForecastBulkResetSchema` or
  `RequestForecastBulkResetDTO`.
- `PATCH /forecast/bulk-reset` accepts up to 500 slugs.
- `DELETE /forecast/reset/:fg_slug` requires `month` and `year` query params.
- `ResponseForecastResetDTO` contains `forecast`, `safety_stock`, and
  `skipped_count`.

### Transaction and deletion semantics

- Services resolve slugs to non-deleted FGs and identify resettable Forecast
  rows from the requested anchor forward. Reset does not require the FG catalog
  status to be `ACTIVE` or `FAVOURITE`.
- Exact Forecast keys are locked with parameterized tagged
  `$queryRaw ... FOR UPDATE` before destructive writes.
- `FINALIZED` Forecast rows remain untouched.
- `FGSafetyStock` has no status column. Its deletion predicate is built from
  the exact resettable Forecast keys through `buildSafetyStockResetWhere`, not
  by applying `Prisma.ForecastWhereInput` to the safety-stock delegate.
- Forecast deletion, matching safety-stock deletion, and durable activity
  insertion execute in one interactive transaction. A safety-stock or audit
  failure rolls back the destructive operation.
- `skipped_count` is the unique requested slug count minus the number of FGs
  with at least one resettable Forecast key. Missing/deleted slugs, no-row
  cases, past-only rows, and finalized-only forward rows are therefore skipped.

### Audit ownership

`actorEmail` is required by `deleteByPeriod`, `resetByFg`, and `bulkReset`
because the service writes `logActivityForTransaction` inside the destructive
transaction. Controllers currently also call fail-safe `logActivity` after
service success, producing a duplicate cosmetic audit row. The transactional
service row is the durability boundary.

### Frontend

- Services and hooks use `fg_slug`/`fg_slugs` throughout.
- DataTable row IDs and dialog payloads use the public slug.
- Successful mutations invalidate Forecast data and clear selection as
  appropriate.

### Verification evidence (2026-07-30)

Coverage verifies active/future deletion, past and finalized preservation,
exact matching safety-stock deletion, duplicate slug handling, transaction
rollback on delete/audit failure, slug route behavior, 200/403/422 route
responses, frontend transport/hook delegation, and selection behavior. The
full backend suite passed 1522 tests, the full frontend suite passed 609, the
targeted Forecast backend suite passed 175, and the shared Forecast schema
suite passed 37.
