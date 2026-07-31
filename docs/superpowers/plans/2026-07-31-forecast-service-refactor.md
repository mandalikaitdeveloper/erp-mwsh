# Forecast Service Clean-Code Refactor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended) or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reduce the cognitive load of the Forecast backend services through small, behavior-preserving extractions while preserving every public contract, database flow, formula, lock order, transaction boundary, error, and queue lifecycle.

**Architecture:** Keep `forecast.service.ts` as the public Forecast database facade and the only owner of the Prisma singleton. Move only Forecast-specific internal helpers into `forecast/internal/`; keep the asynchronous queue boundary under `forecast/run/`, including its controller, route, schema, queue, and worker. Execute one extraction phase at a time with the full Forecast test suite as the behavioral oracle.

**Tech Stack:** Bun, TypeScript, Hono, Prisma, PostgreSQL, Redis, BullMQ, Zod, Bun test, ts-morph convention checks.

---

## Source Map And Boundaries

| File | Responsibility after refactor |
|---|---|
| `apps/api/src/modules/application/forecast/forecast.service.ts` | Public DB service facade, Prisma singleton import, orchestration, unchanged exports/signatures. |
| `apps/api/src/modules/application/forecast/internal/forecast.types.ts` | Forecast-specific internal aliases and DTO-adjacent types; no DB access. |
| `apps/api/src/modules/application/forecast/internal/forecast.period.ts` | UTC month/date/key helpers and period predicates; no DB access. |
| `apps/api/src/modules/application/forecast/internal/forecast.formula.ts` | Pure trend, ratio, safety-stock, final forecast, and `need_produce` calculations. |
| `apps/api/src/modules/application/forecast/internal/forecast.mapper.ts` | Pure Forecast response and sales-history mapping. |
| `apps/api/src/modules/application/forecast/internal/forecast.run.ts` | Run candidate preparation, batch value creation, and transaction chunk persistence; receives explicit dependencies/`tx`, never singleton Prisma. |
| `apps/api/src/modules/application/forecast/run/run.service.ts` | Runtime enqueue parsing, Redis lock lifecycle, queue enqueue, actor-owned status serialization. |
| `apps/api/src/modules/application/forecast/run/run.schema.ts` | Internal BullMQ payload/result schemas. |
| `apps/api/src/modules/application/forecast/run/queue/run.queue.ts` | Queue construction, job IDs/options, atomic token-checked lock release. |
| `apps/api/src/modules/application/forecast/run/queue/run.worker.ts` | Worker parsing, Forecast invocation, progress/activity, retry-aware lock release. |
| `apps/api/src/test/forecast/*.test.ts` | Existing behavior oracle; add only focused pure-helper tests where extraction otherwise lacks direct proof. |

No controller, route, shared schema, Prisma schema, migration, or frontend file is in scope.

## Global Constraints

- Preserve the current uncommitted ownership-safe Redis lock changes. Do not reset, overwrite, or reimplement them with unconditional `DEL`.
- Preserve the current `run/` directory outside `internal/`.
- Do not change exported names or signatures from `forecast.service.ts` or `run/run.service.ts`.
- Do not move Prisma singleton ownership into `internal/`.
- Internal DB helpers may accept `Prisma.TransactionClient`; they may not import `config/prisma`.
- Preserve exact query predicates, selected fields, `orderBy`, lock order, transaction boundaries, timeout, chunk size, error classes/messages, logging placement, numeric operations, rounding points, and fallback values.
- Keep tests against real PostgreSQL/Redis/BullMQ infrastructure; do not replace integration tests with mocks.
- Do not stage or modify the pre-existing unrelated changes in `bun.lock`, `package.json`, or `turbo.json`.

## Verification Commands

Run from `apps/api` unless the command says otherwise:

```bash
NODE_ENV=test bun test --serial src/test/forecast/
bun run check:conventions
bun run check:arch
bun run typecheck
```

Expected result for each successful test run: zero failures. Expected convention result: `0 error, 0 warn`. The full suite may require the configured test environment, especially `DATABASE_URL` and Redis.

### Task 0: Record The Baseline

**Files:**
- Read: `apps/api/src/modules/application/forecast/forecast.service.ts`
- Read: `apps/api/src/modules/application/forecast/run/run.service.ts`
- Read: `apps/api/src/modules/application/forecast/run/queue/run.queue.ts`
- Read: `apps/api/src/modules/application/forecast/run/queue/run.worker.ts`
- Test: `apps/api/src/test/forecast/`

- [ ] **Step 1: Confirm the active branch and unrelated worktree changes**

Run from repository root:

```bash
git symbolic-ref HEAD --short
git status --short
```

Expected: branch `feature/forecast-run-progress`; active Forecast lock changes are present; unrelated package/config changes remain untouched.

- [ ] **Step 2: Run the full Forecast suite before edits**

Run:

```bash
NODE_ENV=test bun test --serial src/test/forecast/
```

Expected: all Forecast tests pass. If the environment lacks `DATABASE_URL` or Redis, stop and report the exact missing prerequisite before editing production code.

- [ ] **Step 3: Run current static gates**

Run:

```bash
bun run check:conventions
bun run check:arch
bun run typecheck
```

Expected: convention output `0 error, 0 warn`; architecture tests pass; API typecheck exits successfully.

- [ ] **Step 4: Commit only a baseline note if the workflow requires one**

Do not create a code commit or stage unrelated files. The baseline is command output, not a production change.

### Task 1: Add Internal Types And Period Helpers

**Files:**
- Create: `apps/api/src/modules/application/forecast/internal/forecast.types.ts`
- Create: `apps/api/src/modules/application/forecast/internal/forecast.period.ts`
- Modify: `apps/api/src/modules/application/forecast/forecast.service.ts`
- Test: `apps/api/src/test/forecast/forecast.service.test.ts`

- [ ] **Step 1: Define only the currently used internal types**

Move the exact aliases currently local to `forecast.service.ts`, preserving property names and literal unions. The new type file must not import the Prisma singleton. Use explicit types for:

```ts
export type ForecastPeriod = { month: number; year: number };
export type SalesHistoryEntry = {
    month: number;
    year: number;
    actual_sales: number;
};
export type SalesHistoryTuple = [
    SalesHistoryEntry,
    SalesHistoryEntry,
    SalesHistoryEntry,
];
```

Add the existing `BatchRow`, `SafetyStockSeed`, and reset key types to this file only if they are consumed by more than one extracted helper. Keep single-consumer types local until the relevant run extraction.

- [ ] **Step 2: Define pure period and key helpers with existing semantics**

Move the exact logic of `monthDate`, `shiftMonth`, `periodForward`, `resettablePeriod`, and key grouping/building into `forecast.period.ts`. Preserve UTC construction and the current Prisma `WhereInput` return types. The helper module may import `Prisma` types but must not import `prisma`.

Use the current behavior as the implementation source, including:

```ts
export const monthDate = (year: number, month: number): Date =>
    new Date(Date.UTC(year, month - 1, 1));

export const shiftMonth = (
    year: number,
    month: number,
    delta: number,
): { month: number; year: number } => {
    const d = new Date(Date.UTC(year, month - 1 + delta, 1));
    return { month: d.getUTCMonth() + 1, year: d.getUTCFullYear() };
};
```

Do not change the reset `OR` grouping or period-forward semantics.

- [ ] **Step 3: Rewire imports and delete only duplicated local definitions**

Update `forecast.service.ts` to import the extracted helpers/types. Keep public `buildSafetyStockResetWhere` as a re-exported/wrapped public function if the helper is now internal. Do not alter its return shape.

- [ ] **Step 4: Run the affected service tests and typecheck**

Run:

```bash
NODE_ENV=test bun test --serial src/test/forecast/forecast.service.test.ts
bun run typecheck
```

Expected: all service tests pass and typecheck exits successfully.

- [ ] **Step 5: Commit the isolated extraction**

```bash
git add apps/api/src/modules/application/forecast/internal/forecast.types.ts \
    apps/api/src/modules/application/forecast/internal/forecast.period.ts \
    apps/api/src/modules/application/forecast/forecast.service.ts
 git commit -m "refactor(forecast): extract period helpers"
```

Never include `bun.lock`, `package.json`, or `turbo.json` in this commit.

### Task 2: Extract Pure Formula Helpers

**Files:**
- Create: `apps/api/src/modules/application/forecast/internal/forecast.formula.ts`
- Modify: `apps/api/src/modules/application/forecast/forecast.service.ts`
- Test: `apps/api/src/test/forecast/forecast.service.test.ts`
- Test: `apps/api/src/test/forecast/forecast.engine.test.ts`

- [ ] **Step 1: Identify exact pure blocks before moving them**

Keep the current `runForecastEngine` call and model selection unchanged. Extract only deterministic calculations already present in the service:

- `trend(forecast, input)`.
- `systemRatio` calculation and bounds decision inputs.
- Safety-stock quantity/ratio calculation.
- Effective ratio, `finalForecast`, and actionable `needProduce` calculation.

Do not combine calculations if doing so changes evaluation order or floating-point results.

- [ ] **Step 2: Add explicit pure helper signatures**

Use explicit inputs/outputs, for example:

```ts
export type ForecastTrend = "UP" | "DOWN" | "STABLE";

export const getTrend = (
    forecast: number,
    input: number,
): ForecastTrend => {
    if (forecast > input) return "UP";
    if (forecast < input) return "DOWN";
    return "STABLE";
};

export const calculateNeedProduce = (
    isActionable: boolean,
    finalForecast: number,
    currentStock: number,
): number => isActionable ? Math.max(0, finalForecast - currentStock) : 0;
```

The actual helper set must match the extracted call sites; do not introduce speculative abstractions.

- [ ] **Step 3: Rewire service call sites without changing formulas**

Replace local pure blocks with calls to `forecast.formula.ts`. Keep the same order of:

1. Engine result.
2. Deviation and MAE fallback.
3. Safety-stock values.
4. System ratio validation.
5. Forecast row construction.
6. Need-produce calculation.

- [ ] **Step 4: Run formula and service tests**

Run:

```bash
NODE_ENV=test bun test --serial src/test/forecast/forecast.engine.test.ts src/test/forecast/forecast.service.test.ts
bun run typecheck
```

Expected: zero failures and successful typecheck.

- [ ] **Step 5: Commit the pure formula extraction**

```bash
git add apps/api/src/modules/application/forecast/internal/forecast.formula.ts \
    apps/api/src/modules/application/forecast/forecast.service.ts \
    apps/api/src/test/forecast/forecast.service.test.ts \
    apps/api/src/test/forecast/forecast.engine.test.ts
 git commit -m "refactor(forecast): extract pure calculations"
```

### Task 3: Extract Sales History And Response Mapping

**Files:**
- Create: `apps/api/src/modules/application/forecast/internal/forecast.mapper.ts`
- Modify: `apps/api/src/modules/application/forecast/forecast.service.ts`
- Test: `apps/api/src/test/forecast/forecast.service.test.ts`
- Test: `apps/api/src/test/forecast/forecast.routes.test.ts`

- [ ] **Step 1: Move pure response mapping**

Move `buildForecastResponse` to `forecast.mapper.ts` with its exact input and output behavior. Keep all current null fallbacks, monthly horizon behavior, total calculations, anchor safety-stock selection, and `need_produce` source-of-truth logic.

The mapper must not import the Prisma singleton. Use imported Prisma payload types or explicit local read-row types as currently inferred, without `any` or broad casts.

- [ ] **Step 2: Move sales-history map assembly**

Keep the Prisma `fGIssuance.groupBy` query in `forecast.service.ts` because it owns the singleton Prisma import. Move only the pure conversion from grouped rows to `Map<string, SalesHistoryTuple>` into the mapper module. Preserve the three-period order and zero fallback.

- [ ] **Step 3: Rewire `get()` and `detail()`**

Keep their query selection, Promise.all ordering, pagination, and response assembly intact. Replace only local mapper calls with imports from `forecast.mapper.ts`.

- [ ] **Step 4: Run read and route tests**

Run:

```bash
NODE_ENV=test bun test --serial src/test/forecast/forecast.service.test.ts src/test/forecast/forecast.routes.test.ts
bun run typecheck
```

Expected: zero failures and successful typecheck.

- [ ] **Step 5: Commit the mapper extraction**

```bash
git add apps/api/src/modules/application/forecast/internal/forecast.mapper.ts \
    apps/api/src/modules/application/forecast/forecast.service.ts
 git commit -m "refactor(forecast): extract response mapping"
```

### Task 4: Extract Forecast Run Preparation

**Files:**
- Create: `apps/api/src/modules/application/forecast/internal/forecast.run.ts`
- Modify: `apps/api/src/modules/application/forecast/forecast.service.ts`
- Test: `apps/api/src/test/forecast/forecast.service.test.ts`
- Test: `apps/api/src/test/forecast/forecast.engine.test.ts`

- [ ] **Step 1: Define explicit run preparation types**

Move `BatchRow`, `SafetyStockSeed`, skip reason types, and the prepared-run container into `forecast.run.ts` or `forecast.types.ts`. Keep the literal skip reasons exactly:

```ts
type ForecastSkipReason =
    | "NO_ANCHOR_ISSUANCE"
    | "SYSTEM_RATIO_OUT_OF_RANGE";
```

The prepared result must contain the same batch rows, safety-stock seeds, skipped IDs, and skip reasons currently produced by `run()`.

- [ ] **Step 2: Extract candidate FG loading without moving Prisma ownership**

Keep the `finishGood.findMany`, issuance groupBy, stock groupBy, existing forecast read, and setting read in `forecast.service.ts` or pass a typed data-loading function into the helper. Do not import `config/prisma` in `forecast.run.ts`.

- [ ] **Step 3: Extract per-FG candidate preparation**

Move the loop currently covering raw history, anchor issuance, engine invocation, MAE fallback, safety-stock seed, system-ratio validation, forecast rows, and skip reasons into a helper with explicit data arguments. Preserve targeted overflow error behavior and global skip behavior exactly.

- [ ] **Step 4: Rewire `run()` as orchestration**

Keep these operations in the same sequence:

1. Normalize request values.
2. Calculate anchor and horizon periods.
3. Load eligible FGs.
4. Reject empty FG selection.
5. Load issuance/stock/existing forecast/settings in `Promise.all`.
6. Build maps.
7. Prepare candidate rows and skip reasons.
8. Apply empty-batch error selection.
9. Build generated date and rows-by-FG.
10. Process chunks and accumulate committed counts.
11. Throw the existing partial-commit error when a chunk fails.
12. Return the existing response DTO.

- [ ] **Step 5: Run all run-related service tests**

Run:

```bash
NODE_ENV=test bun test --serial src/test/forecast/forecast.service.test.ts
bun run typecheck
```

Expected: zero failures and successful typecheck.

- [ ] **Step 6: Commit the run-preparation extraction**

```bash
git add apps/api/src/modules/application/forecast/internal/forecast.run.ts \
    apps/api/src/modules/application/forecast/internal/forecast.types.ts \
    apps/api/src/modules/application/forecast/forecast.service.ts
 git commit -m "refactor(forecast): extract run preparation"
```

### Task 5: Extract Transaction Chunk Persistence

**Files:**
- Modify: `apps/api/src/modules/application/forecast/internal/forecast.run.ts`
- Modify: `apps/api/src/modules/application/forecast/forecast.service.ts`
- Test: `apps/api/src/test/forecast/forecast.service.test.ts`

- [ ] **Step 1: Preserve the existing transaction helper contract**

Move `processRunChunk` into `forecast.run.ts` only after giving it all required values explicitly:

```ts
type ProcessRunChunkArgs = {
    tx: Prisma.TransactionClient;
    chunkFgIds: string[];
    rowsByFg: Map<string, BatchRow[]>;
    safetyStockSeeds: Map<string, SafetyStockSeed>;
    existingAdditionalRatios: Map<string, number>;
    monthsRange: ForecastPeriod[];
    startMonth: number;
    startYear: number;
    generatedIn: string;
    actorEmail: string;
};
```

Use the actual type names from Task 4 and keep the fields required by the current SQL payloads.

- [ ] **Step 2: Preserve row-lock and SQL order exactly**

The extracted helper must execute, in order:

1. Lock eligible candidate FGs with `FOR UPDATE`.
2. Revalidate `deleted_at` and eligible status.
3. Reject targeted concurrent ineligibility.
4. Lock existing forecast rows.
5. Lock safety-stock rows.
6. Calculate effective ratios and `need_produce`.
7. Upsert forecasts with the existing `ON CONFLICT` and FINALIZED condition.
8. Upsert safety stocks with the existing fields and conflict behavior.
9. Return the same record/FG/skipped counts.

Use parameterized tagged SQL, `Prisma.join`, and explicit raw row types exactly as before.

- [ ] **Step 3: Keep transaction ownership in `run()`**

`forecast.service.ts` must continue to call:

```ts
await prisma.$transaction(
    (tx) => processRunChunk({ ...args, tx }),
    { timeout: FORECAST_RUN_TRANSACTION_TIMEOUT_MS },
);
```

Do not move `$transaction` into a helper that imports or creates the Prisma singleton. Preserve chunk size `500` and fail-fast partial persistence behavior.

- [ ] **Step 4: Run chunk, race, finalized, overflow, and rollback tests**

Run:

```bash
NODE_ENV=test bun test --serial src/test/forecast/forecast.service.test.ts
bun run check:conventions
bun run typecheck
```

Expected: zero failures, `0 error, 0 warn`, and successful typecheck.

- [ ] **Step 5: Commit the transaction extraction**

```bash
git add apps/api/src/modules/application/forecast/internal/forecast.run.ts \
    apps/api/src/modules/application/forecast/forecast.service.ts
 git commit -m "refactor(forecast): extract chunk persistence"
```

### Task 6: Simplify Mutation And Reset Internals Without Broadening Queries

**Files:**
- Create or modify: `apps/api/src/modules/application/forecast/internal/forecast.formula.ts`
- Create or modify: `apps/api/src/modules/application/forecast/internal/forecast.period.ts`
- Modify: `apps/api/src/modules/application/forecast/forecast.service.ts`
- Test: `apps/api/src/test/forecast/forecast.service.test.ts`

- [ ] **Step 1: Extract only identical mutation calculations**

If the exact calculations are duplicated, create narrow helpers for:

```ts
const resolvedFinalForecast = (
    baseForecast: number,
    safetyStockRatio: number,
    additionalSafetyRatio: number,
    additionalForecastRatio: number,
    isActionable: boolean,
): number => isActionable
    ? baseForecast * (1 + (safetyStockRatio + additionalSafetyRatio + additionalForecastRatio) / 100)
    : baseForecast * (1 + additionalForecastRatio / 100);

const actionableNeedProduce = (
    isActionable: boolean,
    finalForecast: number,
    currentStock: number,
): number => isActionable
    ? Math.max(0, finalForecast - currentStock)
    : 0;
```

Keep the exact existing arithmetic expression and parameter order if the current code differs. Do not normalize or round values beyond current behavior.

- [ ] **Step 2: Keep mutation transaction bodies semantically identical**

`updateManual` and `upsertSafetyRatio` must still:

- Resolve the FG before the transaction.
- Lock the Forecast row first.
- Reject missing and FINALIZED rows with the existing errors.
- Read safety-stock and stock values at the existing points.
- Update Forecast and mirror `need_produce` into an existing safety-stock row only where currently done.
- Catch and map the same Prisma unique errors.

- [ ] **Step 3: Keep settings race handling unchanged**

Do not merge `getSettingResponse` and `updateSetting`. Preserve the current first-create race fallback and the losing caller’s own value update.

- [ ] **Step 4: Keep reset predicates and counts unchanged**

Reuse only pure period/key helpers for `deleteByPeriod`, `resetByFg`, and `bulkReset`. Preserve `lockResetForecasts`, `status <> 'FINALIZED'`, period-forward semantics, grouped safety-stock predicates, and skipped-count calculations.

- [ ] **Step 5: Run mutation, reset, settings, rollback, and race tests**

Run:

```bash
NODE_ENV=test bun test --serial src/test/forecast/forecast.service.test.ts
bun run check:conventions
bun run typecheck
```

Expected: zero failures, `0 error, 0 warn`, and successful typecheck.

- [ ] **Step 6: Commit the narrow cleanup**

```bash
git add apps/api/src/modules/application/forecast/internal/forecast.formula.ts \
    apps/api/src/modules/application/forecast/internal/forecast.period.ts \
    apps/api/src/modules/application/forecast/forecast.service.ts
 git commit -m "refactor(forecast): simplify mutation orchestration"
```

### Task 7: Clean Run Service And Queue Boundaries

**Files:**
- Modify: `apps/api/src/modules/application/forecast/run/run.service.ts`
- Modify: `apps/api/src/modules/application/forecast/run/run.schema.ts`
- Modify: `apps/api/src/modules/application/forecast/run/queue/run.queue.ts`
- Modify: `apps/api/src/modules/application/forecast/run/queue/run.worker.ts`
- Test: `apps/api/src/test/forecast/forecast.run.service.test.ts`
- Test: `apps/api/src/test/forecast/forecast.run.worker.test.ts`

- [ ] **Step 1: Verify current lock implementation before cleanup**

Confirm `run.queue.ts` still contains atomic compare-and-delete behavior:

```ts
if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("del", KEYS[1])
end
```

If not present, stop; do not replace it as part of mechanical cleanup.

- [ ] **Step 2: Remove only dead or redundant code**

Keep runtime Zod parsing, token generation, payload `lockToken`, actor ownership filtering, state mapping, safe progress parsing, and error output unchanged. Remove only imports or local variables proven unused by typecheck.

Do not change queue job ID, attempts, backoff, remove-on-complete/fail, lock TTL, or worker concurrency.

- [ ] **Step 3: Add/retain ownership and retry assertions**

The worker tests must continue asserting:

```ts
expect(await redisClient.get(GLOBAL_FORECAST_RUN_LOCK_KEY)).toBe(lockToken);
expect(await redisClient.get(GLOBAL_FORECAST_RUN_LOCK_KEY)).toBe(otherToken);
```

The run service tests must continue asserting one success/one conflict for concurrent global enqueue.

- [ ] **Step 4: Run queue and worker tests**

Run:

```bash
NODE_ENV=test bun test --serial src/test/forecast/forecast.run.service.test.ts src/test/forecast/forecast.run.worker.test.ts
bun run typecheck
```

Expected: zero failures and successful typecheck.

- [ ] **Step 5: Commit the run-boundary cleanup**

```bash
git add apps/api/src/modules/application/forecast/run/run.service.ts \
    apps/api/src/modules/application/forecast/run/run.schema.ts \
    apps/api/src/modules/application/forecast/run/queue/run.queue.ts \
    apps/api/src/modules/application/forecast/run/queue/run.worker.ts \
    apps/api/src/test/forecast/forecast.run.service.test.ts \
    apps/api/src/test/forecast/forecast.run.worker.test.ts
 git commit -m "refactor(forecast): clean run service boundaries"
```

### Task 8: Full Forecast Verification And Diff Review

**Files:**
- Review only: all Forecast production and test files changed by Tasks 1-7.

- [ ] **Step 1: Run the complete Forecast suite**

From `apps/api`:

```bash
NODE_ENV=test bun test --serial src/test/forecast/
```

Expected: zero failures across all Forecast tests.

- [ ] **Step 2: Run all backend gates**

From repository root:

```bash
bun run --cwd apps/api check:conventions
bun run --cwd apps/api check:arch
bun run --cwd apps/api typecheck
```

Expected: conventions `0 error, 0 warn`; architecture tests pass; typecheck exits successfully.

- [ ] **Step 3: Inspect the final diff for behavior changes**

Run:

```bash
git diff --stat <base-branch>...HEAD
git diff -- apps/api/src/modules/application/forecast apps/api/src/test/forecast
```

Verify manually:

- No changed public export/signature.
- No changed Prisma `where`, `select`, `orderBy`, raw SQL, or `ON CONFLICT` semantics.
- No changed lock/transaction order.
- No changed formula evaluation order or rounding.
- No changed error class/message.
- No unconditional Redis lock deletion.
- No unrelated files staged.

- [ ] **Step 4: Search for forbidden singleton Prisma imports in internal helpers**

Run:

```bash
rg -n 'config/prisma|from "\.\./.*config/prisma' apps/api/src/modules/application/forecast/internal
```

Expected: no matches.

- [ ] **Step 5: Inspect status and commit list**

Run:

```bash
git status --short
git log --oneline --decorate -12
```

Expected: only intended Forecast refactor files are part of the refactor commits; pre-existing unrelated changes remain separate.

- [ ] **Step 6: Request independent code review**

Use the backend review checklist against the uncommitted/branch diff, with special attention to behavior preservation, transaction boundaries, raw SQL typing, and Redis lock ownership.

## Final Completion Checklist

- [ ] `forecast/internal/` exists and contains only Forecast-specific helpers.
- [ ] `forecast/run/` remains outside `internal/`.
- [ ] `forecast.service.ts` remains the only singleton Prisma owner.
- [ ] Public service exports and signatures are unchanged.
- [ ] Formula, query, transaction, lock, error, response, and queue invariants are unchanged.
- [ ] Full Forecast suite passes.
- [ ] Convention check passes with `0 error, 0 warn`.
- [ ] Architecture check passes.
- [ ] API typecheck passes.
- [ ] No unrelated file is included in refactor commits.

Plan complete and saved to `docs/superpowers/plans/2026-07-31-forecast-service-refactor.md`.
