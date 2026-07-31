# Forecast Service Clean-Code Refactor Design

**Status:** Approved design
**Scope:** Behavior-preserving backend refactor

## Goal

Refactor the Forecast backend service code for clearer responsibilities and lower cognitive load while preserving every existing code flow, business rule, public contract, transaction boundary, lock order, error behavior, and queue lifecycle.

The refactor covers:

- `apps/api/src/modules/application/forecast/forecast.service.ts`
- `apps/api/src/modules/application/forecast/run/run.service.ts`
- Supporting Forecast run/queue files only when required to keep the current run boundary intact.

The active Redis ownership-safe lock implementation is the baseline. It must not be weakened or behaviorally changed.

## Non-Goals

- No new endpoint or DTO.
- No schema or migration change.
- No controller, route, permission, or HTTP status behavior change.
- No formula, rounding, filtering, sorting, pagination, or response shape change.
- No change to Forecast database ownership rules.
- No change to queue retry, progress, actor filtering, or job retention behavior.
- No compatibility layer for removed internal names.
- No unrelated module cleanup.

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
    ├── forecast.types.ts
    ├── forecast.period.ts
    ├── forecast.formula.ts
    ├── forecast.mapper.ts
    └── forecast.run.ts
```

`run/` remains outside `internal/` because it is an application boundary for enqueue, status, controller, route, schema, BullMQ, and worker processing. `internal/` contains only Forecast-specific implementation helpers.

## Architecture Boundaries

### Public service facade

`forecast.service.ts` remains the public Forecast database service and keeps all current exports and signatures:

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

It remains the only file that imports the Prisma singleton from `config/prisma`.

### Internal helpers

Internal modules may contain pure types, date/key builders, calculations, response mapping, candidate preparation, and persistence helpers. Database-aware helpers must receive `Prisma.TransactionClient` explicitly. They must not import the Prisma singleton.

### Run boundary

`run/run.service.ts` remains responsible for:

- Request runtime parsing before enqueue.
- Global Redis lock acquisition.
- Stale global job handling.
- Queue enqueue failure cleanup.
- Actor-owned status lookup.
- Progress/result normalization.

`run/queue/run.queue.ts` remains responsible for queue construction, job IDs, enqueue options, and atomic token-checked global lock release.

`run/queue/run.worker.ts` remains responsible for worker payload parsing, Forecast service invocation, progress publication, activity logging, retry-aware lock release, and rethrowing failures.

## Refactor Sequence

### Phase 0: Baseline

Run and record the full Forecast suite before production refactoring:

```bash
NODE_ENV=test bun test --serial src/test/forecast/
```

Also verify the current branch contains the active ownership-safe Redis lock changes and no unrelated files are modified by the refactor.

### Phase 1: Extract domain types and period/key helpers

Move internal aliases and pure helpers first:

- Forecast period types.
- Sales-history types and zero-history value.
- Forecast period shifting and UTC date construction.
- Forecast/reset key builders.
- Constants that are only used by internal helpers.

The generated keys, ordering, dates, and fallback values must remain byte-for-byte equivalent where observable.

### Phase 2: Extract pure calculations and mapping

Extract pure logic without changing inputs or outputs:

- Trend calculation.
- Forecast candidate calculation.
- Safety-stock seed construction.
- Ratio and `need_produce` calculation.
- Forecast response mapping.
- Sales-history map construction.

Preserve all existing numeric operations, rounding points, fallback values, and null handling. No formula simplification is allowed if it could alter floating-point results.

### Phase 3: Extract run preparation and chunk persistence

Move the large internal portions of `run()` into helpers while keeping `run()` as the orchestration facade:

- Candidate FG/history/stock/setting loading.
- Per-FG candidate preparation and skip reason handling.
- Chunk grouping.
- Transaction chunk processing.
- Forecast and safety-stock batch payload creation.
- Existing row locking and FINALIZED protection.

The following are fixed invariants:

- Candidate reads occur before chunk transactions as today.
- Finish-good rows are locked before eligibility is revalidated.
- Forecast and safety-stock rows are locked in the current order.
- Each chunk uses its own transaction.
- Chunk size remains `500`.
- Transaction timeout remains `120_000 ms`.
- Earlier committed chunks remain committed when a later chunk fails.
- Targeted runs still fail on concurrent ineligibility.
- Global runs still report skipped FG IDs and existing skip reasons.

### Phase 4: Simplify mutation and reset orchestration

Deduplicate only identical structural code across manual update, safety-ratio update, settings, and reset flows. Preserve:

- Lock acquisition order.
- Transaction boundaries.
- FINALIZED checks.
- Stock aggregation timing.
- Safety-stock mirror behavior.
- `P2002`/Prisma error handling.
- Activity logging placement.
- Resettable-period semantics and skipped counts.

No helper may silently broaden or narrow a Prisma `where` clause.

### Phase 5: Clean run service names and boundaries

Apply only mechanical cleanup to `run.service.ts` and queue files:

- Remove dead imports.
- Keep Zod runtime parsing at enqueue and worker boundaries.
- Keep ownership token generation and token-checked release.
- Keep lock release on enqueue failure, stale-job conflict, success, and final worker failure.
- Keep job payload field names and schemas stable.
- Keep wrong-owner status indistinguishable from missing jobs.

## Behavioral Invariants

The following behavior must remain unchanged:

- Eligible FG statuses are `ACTIVE` and `FAVOURITE`.
- Missing/inactive targeted FG returns the same `NotFoundError` message.
- No anchor issuance keeps the existing error behavior.
- System-ratio overflow behavior remains targeted rejection and global skip.
- FINALIZED forecast rows remain unchanged during rerun and mutation.
- `need_produce` remains the Forecast source of truth and the safety-stock value remains a mirror.
- Forecast horizon and period calculations remain unchanged.
- Status filtering applies to the anchor FG selection while the selected FG horizon remains complete.
- Pagination returns `{ items, total, page, take, query }`.
- Sort whitelist and search normalization remain owned by the shared schema.
- Global queue uses the fixed job ID.
- Targeted queue uses unique job IDs.
- Only the lock owner can release the Redis global lock.
- Failed jobs retry according to existing BullMQ options.
- Worker errors are rethrown.

## Testing Strategy

Run after every refactor phase where the affected production path remains compilable, then run the complete suite at the end:

```bash
NODE_ENV=test bun test --serial src/test/forecast/
bun run check:conventions
bun run check:arch
bun run typecheck
```

Existing tests must remain the primary behavioral oracle. New tests are allowed only for pure extracted helpers or coverage needed to prove the existing behavior after extraction. Tests must not replace existing integration coverage with mocks.

Required coverage remains:

- Forecast engine and literal formula oracles.
- Forecast service run, rerun, FINALIZED protection, chunk persistence, skip reasons, and race tests.
- Forecast read, status/horizon, sorting, and pagination tests.
- Mutation, reset, settings, activity, and rollback tests.
- Run service queue ownership and concurrent global enqueue tests.
- Worker success, retry, failure, progress, and ownership-safe lock release tests.
- Route and permission tests already present in the Forecast suite.

## SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | yes | No wire schema is moved or duplicated; existing shared contract remains authoritative. |
| Schema 4-pair + Iron Law (R005) | yes | No new request/response/query/param schema is introduced. |
| Mutation handler logActivity (R002) | yes | Controller/worker logging boundaries remain unchanged. |
| ≥2 mutations → `$transaction` (R003) | yes | Existing transaction boundaries are preserved; extracted helpers receive `tx`. |
| Single mutation try/catch (R007) | yes | Existing Prisma error mapping remains unchanged. |
| ApiResponse not `c.json` (R004) | yes | Controllers/routes are not behaviorally changed. |
| Route default export (R006) | yes | Existing route modules remain intact. |
| DB isolation — only service touches Prisma (D1) | yes | `forecast.service.ts` remains the only singleton Prisma owner; internal DB helpers receive transaction clients. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | yes | Internal helpers remain inside Forecast; `run/` remains its application boundary; no new cross-feature dependency. |
| Index design (backend-database) | N/A | No schema, query predicate, ordering field, or migration is introduced. |
| Raw SQL safety (backend-service §B) | yes | Existing parameterized tagged SQL and typed rows remain unchanged. |
| HTTP status codes (backend-controller-routes) | yes | No endpoint status behavior changes. |
| Type safety — no any, `Record<string, any>`, bare Function (R001) | yes | Extracted functions use explicit domain types and existing typed Prisma rows. |
| Testing — unit + integration (backend-testing) | yes | Full Forecast service, worker, and route suites remain mandatory. |
| Import pipeline (backend-import-pipeline) | N/A | Forecast run queue is not a file import pipeline. |
| Export CSV (backend-export-csv) | N/A | No export endpoint is in scope. |

## Success Criteria

The refactor is complete only when:

1. The target structure is present with `run/` outside `internal/`.
2. Public service and HTTP/queue contracts are unchanged.
3. Full Forecast tests pass with zero failures.
4. Convention, architecture, and API typecheck gates pass.
5. No behavior-changing diff is found in query clauses, formulas, lock ordering, transaction boundaries, messages, or response serialization.
6. The active Redis ownership-safe lock implementation remains intact.
