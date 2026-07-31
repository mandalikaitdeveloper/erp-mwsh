# Forecast Service Refactor Stage Two Design

**Status:** Approved design
**Scope:** Behavior-preserving backend service decomposition
**Depends on:** `2026-07-31-forecast-service-refactor-design.md`

## Goal

Complete the Forecast service cleanup by decomposing the remaining database-heavy facade into focused internal use-case modules. Preserve every existing public contract, query, formula, transaction boundary, lock order, error, activity log, queue lifecycle, and business rule.

The first refactor stage extracted formulas, period helpers, response mapping, run candidate preparation, and run chunk persistence. This second stage moves the remaining use-case orchestration out of `forecast.service.ts` through typed database dependency injection.

No fixed line-count target applies. Success is measured by clear ownership and focused modules, not by compressing code.

## Current Baseline

The stage-one implementation is the baseline:

```text
apps/api/src/modules/application/forecast/
├── forecast.service.ts
├── forecast.controller.ts
├── forecast.route.ts
├── forecast.schema.ts
├── run/
└── internal/
    ├── forecast.types.shared.ts
    ├── forecast.period.utils.ts
    ├── forecast.formula.utils.ts
    ├── forecast.mapper.utils.ts
    └── forecast.run.shared.ts
```

The current ownership-safe Redis global lock implementation and all active worktree changes are part of the baseline. Stage two must not reset, overwrite, or silently reimplement them.

## Non-Goals

- No endpoint, DTO, schema, or migration change.
- No controller, route, permission, HTTP status, or response change.
- No frontend change.
- No queue, worker, Redis lock, retry, progress, retention, or actor-filtering change.
- No formula, rounding, fallback, filter, sort, pagination, or date behavior change.
- No repository layer.
- No shared generic database abstraction under `src/lib/`.
- No backward-compatibility wrapper for internal helper names.
- No unrelated formatting or dependency changes.
- No forced line-count target.

## Target Structure

```text
apps/api/src/modules/application/forecast/
├── forecast.service.ts
├── forecast.controller.ts
├── forecast.route.ts
├── forecast.schema.ts
├── run/
│   ├── run.service.ts
│   ├── run.controller.ts
│   ├── run.route.ts
│   ├── run.schema.ts
│   └── queue/
│       ├── run.queue.ts
│       └── run.worker.ts
└── internal/
    ├── forecast.read.shared.ts
    ├── forecast.mutation.shared.ts
    ├── forecast.reset.shared.ts
    ├── forecast.settings.shared.ts
    ├── forecast.run.shared.ts
    ├── forecast.mapper.utils.ts
    ├── forecast.formula.utils.ts
    ├── forecast.period.utils.ts
    └── forecast.types.shared.ts
```

`run/` remains outside `internal/` because it is the asynchronous application boundary. The new `*.shared.ts` files are Forecast service implementation units, not cross-feature shared libraries.

## Public Facade

`forecast.service.ts` remains the only public Forecast database service imported by controllers and workers. It keeps the existing exports and signatures:

- `run`
- `get`
- `detail`
- `updateManual`
- `upsertSafetyRatio`
- `finalize`
- `deleteByPeriod`
- `resetByFg`
- `bulkReset`
- `getSettingResponse`
- `updateSetting`
- `buildSafetyStockResetWhere`

It remains the only file under the Forecast module that imports the Prisma singleton from `config/prisma`.

After decomposition, the facade owns only:

- Prisma singleton wiring.
- Stable public function signatures.
- Delegation to focused internal use-case functions.
- Re-export of the existing reset helper required by tests.

The facade does not retain business orchestration merely to satisfy an arbitrary line target.

## Typed Database Dependencies

Each internal use-case receives an explicit narrow database dependency. Internal modules may import Prisma types but must not import `config/prisma`.

The preferred pattern is a per-use-case type derived from `Prisma.TransactionClient`:

```ts
export type ForecastReadDb = Pick<
    Prisma.TransactionClient,
    | "finishGood"
    | "forecast"
    | "fGSafetyStock"
    | "fGStock"
    | "fGIssuance"
>;
```

Use-case functions accept the database dependency as the first argument:

```ts
export const getForecast = async (
    db: ForecastReadDb,
    query: QueryForecastDTO,
): Promise<PaginatedResponse<ResponseForecastDTO, QueryForecastDTO>> => {
    // Existing implementation, moved without semantic change.
};
```

The facade delegates with the singleton:

```ts
export const get = (
    query: QueryForecastDTO,
): Promise<PaginatedResponse<ResponseForecastDTO, QueryForecastDTO>> =>
    getForecast(prisma, query);
```

For use-cases that open transactions, the injected dependency must expose `$transaction` with a concrete compatible signature. Do not use `any`, double assertions, generic delegates, or an untyped service locator.

If a narrow `Pick` cannot represent `$transaction` safely, use an explicit interface matching only the callback transaction overload needed by that use-case. The callback receives `Prisma.TransactionClient`.

## Use-Case Boundaries

### Read module

`forecast.read.shared.ts` owns:

- `get` implementation.
- `detail` implementation.
- Forecast FG search predicate.
- Sales-history database loading.
- Anchor period and horizon calculation.
- Pagination and ordered FG selection.
- Batched Forecast, safety-stock, stock, and issuance reads.
- In-memory grouping and response assembly through the existing mapper.

The read module must preserve:

- `GetPagination` usage.
- Default page, take, horizon, and current UTC period behavior.
- Anchor-only status filtering.
- Full selected-FG horizon retrieval without status filtering.
- `need_produce` sorting and FG-ID tie-break ordering.
- Code sorting behavior.
- Search predicate semantics.
- Empty-page response shape.
- Ordered reconstruction after `id IN (...)` queries.
- Three-month sales-history order and zero fallback.
- Existing detail not-found messages.
- `{ items, total, page, take, query }` response shape.

### Mutation module

`forecast.mutation.shared.ts` owns:

- `updateManual` implementation.
- `upsertSafetyRatio` implementation.
- `finalize` implementation.
- Forecast row lock helper.
- FINALIZED protection.
- Current-stock aggregation.
- Forecast/safety-stock mutation coordination.
- Existing Prisma unique-error mapping.

The mutation module must preserve:

- FG lookup before transaction.
- Forecast `FOR UPDATE` as the first row lock in manual and safety-ratio transactions.
- Exact missing and FINALIZED error classes/messages.
- Safety-stock read timing.
- Stock aggregation timing.
- Manual final-forecast versus ratio behavior.
- `need_produce` recomputation and safety-stock mirror semantics.
- No safety-stock creation during manual-ratio update.
- Safety-ratio upsert before guarded Forecast update, within the same transaction.
- `adjusted_at`, `updated_by`, status, and trend behavior.
- Finalize lock and update predicates.
- P2002 handling and all transaction rollback behavior.

### Reset module

`forecast.reset.shared.ts` owns:

- `deleteByPeriod` implementation.
- `resetByFg` implementation.
- `bulkReset` implementation.
- Reset row locking.
- Forecast and safety-stock deletion.
- Transactional activity logging.
- Reset count and skipped-count calculation.

The reset module must preserve:

- Period-forward and non-FINALIZED predicates.
- Ordered candidate reads.
- Typed parameterized `FOR UPDATE` query.
- Revalidation of non-FINALIZED state after locking.
- Forecast and matching safety-stock deletion in one transaction.
- Existing `buildForecastKeyWhere` and `buildSafetyStockResetWhere` semantics.
- Exact `skipped_count` behavior for each operation.
- Duplicate requested FG slug handling.
- Existing activity type and descriptions.
- Existing not-found behavior for `resetByFg`.

### Settings module

`forecast.settings.shared.ts` owns:

- `getSettingResponse` implementation.
- `updateSetting` implementation.
- Default-row first-create behavior.
- Concurrent first-write race handling.

The settings module must preserve:

- Singleton settings ID `1`.
- Default `use_lead_time: false`.
- Existing P2002 fallback for concurrent `getSettingResponse`.
- Losing `updateSetting` caller writing its own value and actor email.
- Existing response shape and timestamps.

### Run module

`forecast.run.shared.ts` continues to own stage-one candidate preparation and chunk persistence. Stage two additionally moves the remaining synchronous Forecast run orchestration from the facade:

- Settings load for engine behavior.
- Eligible FG loading.
- Issuance, stock, and existing-ratio loading.
- Input map assembly.
- Empty-batch error selection.
- Generated-date creation.
- Chunk iteration and transaction creation.
- Committed-count accumulation.
- Concurrent ineligibility skip mapping.
- Partial-commit error construction.
- Final run response construction.

The run module must preserve:

- Eligible statuses `ACTIVE` and `FAVOURITE`.
- Targeted and global FG selection semantics.
- Four-month default horizon where currently applicable.
- Fourteen-month history window.
- Anchor issuance rule.
- Targeted overflow rejection and global overflow skip.
- Chunk size `500`.
- Transaction timeout `120_000 ms`.
- One transaction per chunk.
- Lock order: finish goods, forecasts, safety stocks.
- Current raw SQL, parameterization, row types, conflict clauses, and FINALIZED protection.
- Earlier committed chunks surviving later failure.
- Existing processed/skipped counts and message text.

The asynchronous `forecast/run/` application boundary remains unchanged and continues calling the public facade `run()` export.

## Migration Sequence

Implement one use-case module at a time:

1. Read.
2. Mutation.
3. Reset.
4. Settings.
5. Run orchestration.
6. Final facade cleanup.

Each step must compile and pass its affected tests before moving to the next. Do not create all modules in one large edit.

## Error Handling

- Preserve all existing `BadRequestError`, `NotFoundError`, and `ConflictError` classes.
- Preserve exact user-visible messages.
- Preserve P2002 mapping via `isPrismaUniqueError`.
- Preserve raw unexpected error propagation.
- Preserve partial-run wrapping and committed counts.
- Do not catch errors merely to rethrow them without mapping or cleanup.
- Do not translate DB errors into generic manual 500 errors.

## Type Safety

- No explicit or implicit `any`.
- No `as any` or `as unknown as`.
- No broad `Record<string, unknown>` where a concrete type is known.
- No generic Prisma delegate escape hatch.
- All transaction callbacks receive `Prisma.TransactionClient`.
- All raw query results retain concrete row types.
- Public exported functions retain explicit DTO return types.
- Database dependency interfaces expose only operations needed by their use-case.
- Nullable Prisma fields remain nullable in dependency and mapper types.

## Testing Strategy

Existing real PostgreSQL and Redis tests remain the behavioral oracle. Do not replace them with mocks.

After each use-case extraction, run the focused service test and static gates:

```bash
NODE_ENV=test bun test --serial src/test/forecast/forecast.service.test.ts
bun run check:conventions
bun run check:arch
bun run typecheck
```

After run orchestration and final facade cleanup, run:

```bash
NODE_ENV=test bun test --serial src/test/forecast/
```

Then run the full monorepo gate from repository root:

```bash
bun run gate
```

Required behavioral coverage remains:

- List pagination, search, anchor status filtering, horizon completeness, and both sort modes.
- Detail success and not-found behavior.
- Manual and safety-ratio mutations, FINALIZED protection, formula consistency, rollback, and races.
- Finalize locking and period scope.
- Delete/reset/bulk-reset counts, rollback, race protection, and activity logging.
- Settings default and concurrent first-write handling.
- Run engine behavior, overflow handling, chunking, partial persistence, lock ordering, concurrent eligibility changes, and output counts.
- Queue ownership, worker retry, and Redis lock behavior through the unchanged public facade.

New tests are required only when extraction exposes a type or dependency contract not already proven by current integration tests. Do not add tests that merely restate implementation details.

## Security

- Authorization and route validation remain unchanged.
- Internal use-case functions are not HTTP boundaries and do not re-parse already validated wire DTOs.
- Dynamic sort fields remain restricted by the shared Zod schema.
- Raw SQL remains parameterized tagged SQL.
- Redis keys and queue payloads are outside stage-two scope.
- No sensitive fields are added to responses or logs.

## SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | No wire schema or DTO changes; existing shared contracts remain authoritative. |
| Schema 4-pair + Iron Law (R005) | yes | No derived request schema/DTO export is introduced. |
| Mutation handler logActivity (R002) | yes | Controller logging and reset transactional logging remain unchanged. |
| ≥2 mutations → `$transaction` (R003) | yes | Mutation/reset/run transaction boundaries move intact with typed DB dependencies. |
| Single mutation try/catch (R007) | yes | Existing settings and mutation Prisma error mapping remains intact. |
| ApiResponse not `c.json` (R004) | yes | Controllers are outside the change scope. |
| Route default export (R006) | yes | Routes are outside the change scope. |
| DB isolation — only service touches Prisma (D1) | yes | Only `forecast.service.ts` imports the singleton; internal modules receive typed dependencies. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | Use-case modules remain inside Forecast with approved `.shared.ts` suffix; no repository or cross-feature imports. |
| Index design (backend-database) | N/A | No query predicate, sort field, schema, or migration is introduced. |
| Raw SQL safety (backend-service §B) | yes | Existing tagged SQL, `Prisma.join`, row types, and transaction placement remain unchanged. |
| HTTP status codes (backend-controller-routes) | yes | Endpoints and controllers are unchanged. |
| Type safety — no any, `Record<string, any>`, bare Function (R001) | yes | Narrow DB dependency interfaces and concrete Prisma/DTO types are required. |
| Testing — unit + integration (backend-testing) | yes | Existing real DB/Redis service, route, queue, and worker tests remain mandatory. |
| Import pipeline (backend-import-pipeline) | N/A | Forecast run is not a file import pipeline. |
| Export CSV (backend-export-csv) | N/A | No export behavior is in scope. |

## Worktree Safety

The worktree contains active Forecast stage-one and run-lock changes plus unrelated package/config changes. During stage two:

- Do not reset or revert any existing modification.
- Re-read files before editing to incorporate concurrent changes.
- Stage only files belonging to the current extraction step.
- Never include `bun.lock`, `package.json`, or `turbo.json` unless independently required and explicitly approved.
- Keep design/plan documents separate from production refactor commits unless the workflow explicitly groups documentation.

## Success Criteria

Stage two is complete only when:

1. Read, mutation, reset, settings, and run orchestration live in focused internal modules.
2. `forecast.service.ts` is a stable wiring facade rather than a business-logic container.
3. Only `forecast.service.ts` imports the Prisma singleton.
4. Every public export and signature remains unchanged.
5. Query predicates, ordering, formulas, locks, transactions, errors, logs, and response serialization remain behaviorally identical.
6. `forecast/run/` and its Redis/BullMQ behavior remain unchanged.
7. Full Forecast tests pass with zero failures.
8. Backend convention, architecture, and typecheck gates pass.
9. `bun run gate` passes for the monorepo.
10. No unrelated worktree change is reverted or included in stage-two commits.
