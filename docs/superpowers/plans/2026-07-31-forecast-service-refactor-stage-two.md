# Forecast Service Refactor Stage Two Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended) or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn `forecast.service.ts` into a stable Prisma-wiring facade by moving read, mutation, reset, settings, and run orchestration into focused internal use-case modules without changing observable behavior.

**Architecture:** `forecast.service.ts` remains the only Forecast file importing the Prisma singleton and delegates every public operation to an internal use-case function. Each internal module receives a narrow typed database dependency derived from `PrismaClient`; transaction callbacks continue to receive `Prisma.TransactionClient`. Existing real PostgreSQL/Redis tests are the characterization oracle, and every use-case migration is completed and verified before the next begins.

**Tech Stack:** Bun, TypeScript, Hono, Prisma 7, PostgreSQL, Redis, BullMQ, Zod, Bun test, ArchUnitTS, ts-morph convention checks, Turborepo.

---

## Required Context

Read before implementation:

- Spec: `docs/superpowers/specs/2026-07-31-forecast-service-refactor-stage-two-design.md`
- Stage-one spec: `docs/superpowers/specs/2026-07-31-forecast-service-refactor-design.md`
- SOP: `docs/conventions/sop-design-rules.md`
- Gates: `docs/conventions/architecture-tests.md`
- Gates: `docs/conventions/check-conventions.md`
- Current facade: `apps/api/src/modules/application/forecast/forecast.service.ts`
- Current integration oracle: `apps/api/src/test/forecast/forecast.service.test.ts`

## File Map

| File | Action | Final responsibility |
|---|---|---|
| `apps/api/src/modules/application/forecast/forecast.service.ts` | Modify | Public signatures, singleton Prisma wiring, delegation, existing reset-helper re-export. |
| `apps/api/src/modules/application/forecast/internal/forecast.db.shared.ts` | Create | Narrow typed database dependencies shared by Forecast use-cases; types only. |
| `apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts` | Create | List/detail queries, pagination, history loading, grouping, response assembly. |
| `apps/api/src/modules/application/forecast/internal/forecast.mutation.shared.ts` | Create | Manual update, safety ratio, finalize, row locks, transaction/error behavior. |
| `apps/api/src/modules/application/forecast/internal/forecast.reset.shared.ts` | Create | Period delete, FG reset, bulk reset, reset locks, transactional audit logging. |
| `apps/api/src/modules/application/forecast/internal/forecast.settings.shared.ts` | Create | Settings read/upsert and first-write race handling. |
| `apps/api/src/modules/application/forecast/internal/forecast.run.shared.ts` | Modify | Add synchronous run data loading/orchestration to existing candidate/chunk helpers. |
| `apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts` | Keep unless type import needs adjustment | Existing pure mapping. |
| `apps/api/src/modules/application/forecast/internal/forecast.formula.utils.ts` | Keep | Existing pure formulas. |
| `apps/api/src/modules/application/forecast/internal/forecast.period.utils.ts` | Keep | Existing period/reset predicates. |
| `apps/api/src/modules/application/forecast/internal/forecast.types.shared.ts` | Modify only for reused internal types/constants | Existing selected FG, period, history types. |
| `apps/api/src/test/arch/layers.arch.test.ts` | Modify | Enforce singleton Prisma ownership for Forecast internal modules if current D1 does not cover them. |
| `apps/api/src/test/forecast/forecast.service.test.ts` | Keep as behavior oracle; modify only for a missing behavior discovered during extraction | Real-DB service behavior. |

Do not modify:

- `apps/api/src/modules/application/forecast/forecast.controller.ts`
- `apps/api/src/modules/application/forecast/forecast.route.ts`
- `apps/api/src/modules/application/forecast/forecast.schema.ts`
- `apps/api/src/modules/application/forecast/run/**`
- `packages/shared/src/forecast/forecast.schema.ts`
- `apps/api/prisma/schema.prisma`
- Frontend Forecast files

## Refactor Testing Rule

This is a behavior-preserving refactor. Existing integration tests are expected to be green before extraction, so do not manufacture failing business tests merely to satisfy red/green wording. Use this sequence for each task:

1. Run the exact characterization tests and record GREEN.
2. Add a failing architecture/type contract test only when introducing a new enforceable boundary.
3. Move one use-case mechanically.
4. Run the same characterization tests and gates; require GREEN.
5. Commit only that use-case.

## Worktree Safety

The branch already contains committed stage-one refactor work and uncommitted Forecast/run-lock changes. It also contains unrelated package/config changes.

Before every edit:

```bash
git status --short
git diff -- <files-to-edit>
```

Never use reset/checkout to discard changes. Never stage these unrelated files unless separately requested:

```text
bun.lock
package.json
turbo.json
```

Do not modify or stage `forecast/run/**` during stage two.

### Task 0: Baseline And Database Dependency Contract

**Files:**
- Create: `apps/api/src/modules/application/forecast/internal/forecast.db.shared.ts`
- Modify: `apps/api/src/test/arch/layers.arch.test.ts`
- Test: `apps/api/src/test/forecast/forecast.service.test.ts`
- Test: `apps/api/src/test/arch/layers.arch.test.ts`

- [ ] **Step 1: Record the exact baseline**

Run from `apps/api`:

```bash
NODE_ENV=test bun test --serial src/test/forecast/forecast.service.test.ts
bun run check:conventions
bun run check:arch
bun run typecheck
```

Expected: service tests pass, conventions report `0 error, 0 warn`, architecture tests pass, and `tsc --noEmit` exits 0. Stop before production edits if any command fails.

- [ ] **Step 2: Add an architecture assertion for Forecast singleton Prisma ownership**

Extend `apps/api/src/test/arch/layers.arch.test.ts` with a filesystem/source assertion that checks every TypeScript file under `src/modules/application/forecast/internal/` and fails when it contains an import path ending in `config/prisma.js` or `config/prisma.ts`.

Use this complete test shape, adapting only existing helper imports already present in the file:

```ts
test("D1 forecast: internal modules do not import the Prisma singleton", async () => {
    const offenders: string[] = [];
    const glob = new Bun.Glob(
        "src/modules/application/forecast/internal/**/*.ts",
    );

    for await (const path of glob.scan(".")) {
        const source = await Bun.file(path).text();
        if (/from\s+["'][^"']*config\/prisma(?:\.js|\.ts)?["']/.test(source)) {
            offenders.push(path);
        }
    }

    expect(offenders).toEqual([]);
});
```

- [ ] **Step 3: Run the new architecture test**

Run:

```bash
NODE_ENV=test ARCH_ONLY=1 bun test --timeout 60000 src/test/arch/layers.arch.test.ts
```

Expected: PASS against the stage-one baseline. This test locks the boundary before new DB-aware internal modules are introduced.

- [ ] **Step 4: Define concrete database dependency types**

Create `forecast.db.shared.ts` with type-only imports and no runtime code:

```ts
import type { Prisma, PrismaClient } from "@prisma/client";

export type ForecastReadDb = Pick<
    PrismaClient,
    | "finishGood"
    | "forecast"
    | "fGSafetyStock"
    | "fGStock"
    | "fGIssuance"
>;

export type ForecastMutationDb = Pick<
    PrismaClient,
    "finishGood" | "$transaction"
>;

export type ForecastResetDb = Pick<
    PrismaClient,
    "finishGood" | "$transaction"
>;

export type ForecastSettingsDb = Pick<
    PrismaClient,
    "forecastSetting" | "$transaction"
>;

export type ForecastRunDb = Pick<
    PrismaClient,
    | "forecastSetting"
    | "finishGood"
    | "fGIssuance"
    | "fGStock"
    | "forecast"
    | "$transaction"
>;

export type ForecastTransaction = Prisma.TransactionClient;
```

If Prisma 7 rejects a `Pick<PrismaClient, "$transaction">` when passed through a use-case function, replace only that transaction-bearing type with an explicit callback interface:

```ts
export type ForecastTransactionRunner = {
    $transaction<T>(
        operation: (tx: Prisma.TransactionClient) => Promise<T>,
        options?: { timeout?: number; maxWait?: number },
    ): Promise<T>;
};
```

Then intersect it with the delegate picks, for example:

```ts
export type ForecastMutationDb =
    Pick<PrismaClient, "finishGood"> & ForecastTransactionRunner;
```

Do not cast `prisma` to force assignability.

- [ ] **Step 5: Verify dependency types and architecture**

Run:

```bash
bun run typecheck
bun run check:arch
```

Expected: both pass.

- [ ] **Step 6: Commit the boundary contract**

```bash
git add apps/api/src/modules/application/forecast/internal/forecast.db.shared.ts \
    apps/api/src/test/arch/layers.arch.test.ts
git commit -m "refactor(forecast): define internal db boundaries"
```

### Task 1: Extract Read Use Cases

**Files:**
- Create: `apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts`
- Modify: `apps/api/src/modules/application/forecast/forecast.service.ts:97-118,314-561`
- Use: `apps/api/src/modules/application/forecast/internal/forecast.db.shared.ts`
- Use: `apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts`
- Use: `apps/api/src/modules/application/forecast/internal/forecast.period.utils.ts`
- Use: `apps/api/src/modules/application/forecast/internal/forecast.types.shared.ts`
- Test: `apps/api/src/test/forecast/forecast.service.test.ts`
- Test: `apps/api/src/test/forecast/forecast.routes.test.ts`

- [ ] **Step 1: Run read characterization tests**

Run:

```bash
NODE_ENV=test bun test --serial \
    src/test/forecast/forecast.service.test.ts \
    src/test/forecast/forecast.routes.test.ts \
    --test-name-pattern="get|detail|list|status|sort|search|pagination|horizon"
```

Expected: all matching tests pass. If Bun applies the pattern globally and reports no matching tests for a file, run both files without the pattern instead.

- [ ] **Step 2: Create the read module imports and constants**

Create `forecast.read.shared.ts` with these dependencies:

```ts
import { Prisma } from "@prisma/client";
import { NotFoundError } from "../../../../lib/errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import type {
    QueryForecastDTO,
    ResponseForecastDTO,
} from "../forecast.schema.js";
import type { ForecastReadDb } from "./forecast.db.shared.js";
import {
    buildForecastResponse,
    buildSalesHistoryMap,
    type SafetyStockRow,
} from "./forecast.mapper.utils.js";
import { monthDate, shiftMonth } from "./forecast.period.utils.js";
import {
    FG_SELECT,
    FORECAST_ELIGIBLE_FG_STATUSES,
    ZERO_SALES_HISTORY,
    type ForecastPeriod,
    type SalesHistoryTuple,
    type SelectedFG,
} from "./forecast.types.shared.js";

const DEFAULT_FORECAST_HORIZON = 4;
```

The module must not import `config/prisma`.

- [ ] **Step 3: Move `buildFGSearchWhere` without editing predicates**

Move the current function exactly:

```ts
const buildFGSearchWhere = (
    query: QueryForecastDTO,
): Prisma.FinishGoodWhereInput => ({
    deleted_at: null,
    status: { in: [...FORECAST_ELIGIBLE_FG_STATUSES] },
    ...(query.search && {
        OR: [
            { name: { contains: query.search, mode: "insensitive" as const } },
            {
                code: {
                    startsWith: query.search,
                    mode: "insensitive" as const,
                },
            },
        ],
    }),
});
```

Do not convert `startsWith` to `contains` or alter the status predicate.

- [ ] **Step 4: Move sales-history loading with injected DB**

Implement this signature and move the current query unchanged:

```ts
const fetchSalesHistory = async (
    db: ForecastReadDb,
    fgIds: string[],
    startYear: number,
    startMonth: number,
): Promise<Map<string, SalesHistoryTuple>> => {
    const periods: [ForecastPeriod, ForecastPeriod, ForecastPeriod] = [
        shiftMonth(startYear, startMonth, -3),
        shiftMonth(startYear, startMonth, -2),
        shiftMonth(startYear, startMonth, -1),
    ];
    if (fgIds.length === 0) return new Map();
    const rows = await db.fGIssuance.groupBy({
        by: ["fg_id", "year", "month"] as ["fg_id", "year", "month"],
        _sum: { qty: true },
        where: {
            fg_id: { in: fgIds },
            OR: periods.map((period) => ({
                year: period.year,
                month: period.month,
            })),
        },
    });
    return buildSalesHistoryMap(fgIds, periods, rows);
};
```

- [ ] **Step 5: Move list implementation as `getForecast`**

Relocate `forecast.service.ts:332-487` without changing query order or return shape:

```ts
export const getForecast = async (
    db: ForecastReadDb,
    query: QueryForecastDTO,
): Promise<PaginatedResponse<ResponseForecastDTO, QueryForecastDTO>> => {
    // Paste forecast.service.ts lines 332-487, remove the exported wrapper,
    // replace each prisma.* receiver with db.*, and call
    // fetchSalesHistory(db, ...). Make no other token-level query changes.
};
```

The moved body must retain:

```ts
const { skip, take } = GetPagination(
    Number(query.page ?? 1),
    Number(query.take ?? 25),
);
```

It must retain all three selection branches:

```ts
if (query.sortBy === "need_produce") {
    // Forecast anchor query with optional status.
} else if (query.status) {
    // Forecast anchor query ordered through fg.code.
} else {
    // FinishGood query ordered by whitelisted query.sortBy or code.
}
```

It must return:

```ts
return { items, total, page, take, query };
```

- [ ] **Step 6: Move detail implementation as `getForecastDetail`**

Use this public internal signature:

```ts
export const getForecastDetail = async (
    db: ForecastReadDb,
    fgSlug: string,
    month: number,
    year: number,
    horizon = DEFAULT_FORECAST_HORIZON,
): Promise<ResponseForecastDTO> => {
    // Paste forecast.service.ts lines 489-561, remove the exported wrapper,
    // replace each prisma.* receiver with db.*, and call
    // fetchSalesHistory(db, ...). Preserve both NotFoundError branches.
};
```

Keep both exact not-found messages:

```ts
"FG tidak ditemukan / tidak aktif"
"Forecast untuk periode ini belum di-run"
```

- [ ] **Step 7: Replace facade read implementations with delegation**

In `forecast.service.ts`, remove read-only imports/helpers no longer used and add:

```ts
import {
    getForecast,
    getForecastDetail,
} from "./internal/forecast.read.shared.js";
```

Keep facade signatures exactly:

```ts
export const get = async (
    query: QueryForecastDTO,
): Promise<PaginatedResponse<ResponseForecastDTO, QueryForecastDTO>> =>
    getForecast(prisma, query);

export const detail = async (
    fg_slug: string,
    month: number,
    year: number,
    horizon = DEFAULT_FORECAST_HORIZON,
): Promise<ResponseForecastDTO> =>
    getForecastDetail(prisma, fg_slug, month, year, horizon);
```

Keep `DEFAULT_FORECAST_HORIZON = 4` in the facade while it remains part of the public signature. Export an internal default only if required; do not duplicate values that can drift.

- [ ] **Step 8: Run read regression tests and gates**

Run:

```bash
NODE_ENV=test bun test --serial \
    src/test/forecast/forecast.service.test.ts \
    src/test/forecast/forecast.routes.test.ts
bun run check:conventions
bun run check:arch
bun run typecheck
```

Expected: zero failures, conventions `0 error, 0 warn`, architecture pass, typecheck pass.

- [ ] **Step 9: Commit read extraction only**

```bash
git add apps/api/src/modules/application/forecast/forecast.service.ts \
    apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts
git commit -m "refactor(forecast): extract read use cases"
```

### Task 2: Extract Mutation Use Cases

**Files:**
- Create: `apps/api/src/modules/application/forecast/internal/forecast.mutation.shared.ts`
- Modify: `apps/api/src/modules/application/forecast/forecast.service.ts:73-95,563-798`
- Use: `apps/api/src/modules/application/forecast/internal/forecast.db.shared.ts`
- Use: `apps/api/src/modules/application/forecast/internal/forecast.formula.utils.ts`
- Use: `apps/api/src/modules/application/forecast/internal/forecast.period.utils.ts`
- Test: `apps/api/src/test/forecast/forecast.service.test.ts`
- Test: `apps/api/src/test/forecast/forecast.routes.test.ts`

- [ ] **Step 1: Run mutation characterization tests**

Run:

```bash
NODE_ENV=test bun test --serial \
    src/test/forecast/forecast.service.test.ts \
    src/test/forecast/forecast.routes.test.ts \
    --test-name-pattern="manual|safety|finalize|FINALIZED|lock|race"
```

Expected: all matching tests pass. If no tests match due to Bun filtering behavior, run both files without the pattern.

- [ ] **Step 2: Create mutation module imports and request aliases**

Create `forecast.mutation.shared.ts`:

```ts
import { Prisma } from "@prisma/client";
import {
    ConflictError,
    NotFoundError,
} from "../../../../lib/errors.js";
import { isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import type {
    RequestForecastDTO,
    ResponseForecastCountDTO,
    ResponseForecastMutationDTO,
} from "../forecast.schema.js";
import type { ForecastMutationDb } from "./forecast.db.shared.js";
import {
    calculateNeedProduce,
    getTrend,
    resolveFinalForecast,
} from "./forecast.formula.utils.js";
import { monthDate } from "./forecast.period.utils.js";

export type ManualForecastRequest = Required<
    Pick<RequestForecastDTO, "fg_slug" | "month" | "year">
> & Pick<RequestForecastDTO, "final_forecast" | "additional_ratio">;

export type SafetyRatioRequest = Required<
    Pick<
        RequestForecastDTO,
        "fg_slug" | "month" | "year" | "add_ss_ratio"
    >
>;
```

- [ ] **Step 3: Move the typed row-lock helper exactly**

Move `LockedForecastRow` and `lockForecast` unchanged except location:

```ts
type LockedForecastRow = {
    base_forecast: Prisma.Decimal;
    additional_ratio: Prisma.Decimal | null;
    is_actionable: boolean;
    status: "DRAFT" | "ADJUSTED" | "FINALIZED";
};

const lockForecast = async (
    tx: Prisma.TransactionClient,
    fgId: string,
    month: number,
    year: number,
): Promise<LockedForecastRow | null> => {
    const [forecast] = await tx.$queryRaw<LockedForecastRow[]>`
        SELECT base_forecast, additional_ratio, is_actionable, status
        FROM "forecasts"
        WHERE fg_id = ${fgId}
          AND month = ${month}
          AND year = ${year}
        FOR UPDATE
    `;
    return forecast ?? null;
};
```

Only local identifier casing may change; SQL and order must not.

- [ ] **Step 4: Move manual update as `updateManualForecast`**

Use this signature:

```ts
export const updateManualForecast = async (
    db: ForecastMutationDb,
    body: ManualForecastRequest,
    actorEmail: string,
): Promise<ResponseForecastMutationDTO> => {
    // Paste forecast.service.ts lines 563-672, remove the exported wrapper,
    // replace prisma.finishGood with db.finishGood and prisma.$transaction
    // with db.$transaction. Keep the transaction callback body unchanged.
};
```

Replace `prisma.finishGood` with `db.finishGood` and `prisma.$transaction` with `db.$transaction`. Keep transaction content, query order, update shape, error messages, and P2002 mapping unchanged.

- [ ] **Step 5: Move safety-ratio update as `updateSafetyRatio`**

Use this signature:

```ts
export const updateSafetyRatio = async (
    db: ForecastMutationDb,
    body: SafetyRatioRequest,
    actorEmail: string,
): Promise<ResponseForecastMutationDTO> => {
    // Paste forecast.service.ts lines 674-775, remove the exported wrapper,
    // replace prisma.finishGood with db.finishGood and prisma.$transaction
    // with db.$transaction. Keep upsert/update order unchanged.
};
```

Keep safety-stock upsert before guarded Forecast update in the same transaction. Keep all create defaults and exact error messages.

- [ ] **Step 6: Move finalize as `finalizeForecastPeriod`**

Use this signature:

```ts
export const finalizeForecastPeriod = async (
    db: ForecastMutationDb,
    data: Required<Pick<RequestForecastDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastCountDTO> => {
    // Paste forecast.service.ts lines 777-798, remove the exported wrapper,
    // and replace prisma.$transaction with db.$transaction. Preserve the raw
    // lock query and updateMany predicate byte-for-byte.
};
```

Keep the `SELECT ... FOR UPDATE` and update predicate unchanged.

- [ ] **Step 7: Replace facade mutation bodies with delegates**

Import the three functions and request aliases. Preserve facade signatures and names:

```ts
export const updateManual = async (
    body: ManualForecastRequest,
    actorEmail: string,
): Promise<ResponseForecastMutationDTO> =>
    updateManualForecast(prisma, body, actorEmail);

export const upsertSafetyRatio = async (
    body: SafetyRatioRequest,
    actorEmail: string,
): Promise<ResponseForecastMutationDTO> =>
    updateSafetyRatio(prisma, body, actorEmail);

export const finalize = async (
    data: Required<Pick<RequestForecastDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastCountDTO> =>
    finalizeForecastPeriod(prisma, data, actorEmail);
```

- [ ] **Step 8: Run mutation regressions and gates**

Run:

```bash
NODE_ENV=test bun test --serial \
    src/test/forecast/forecast.service.test.ts \
    src/test/forecast/forecast.routes.test.ts
bun run check:conventions
bun run check:arch
bun run typecheck
```

Expected: all pass and conventions report `0 error, 0 warn`.

- [ ] **Step 9: Commit mutation extraction only**

```bash
git add apps/api/src/modules/application/forecast/forecast.service.ts \
    apps/api/src/modules/application/forecast/internal/forecast.mutation.shared.ts
git commit -m "refactor(forecast): extract mutation use cases"
```

### Task 3: Extract Reset Use Cases

**Files:**
- Create: `apps/api/src/modules/application/forecast/internal/forecast.reset.shared.ts`
- Modify: `apps/api/src/modules/application/forecast/forecast.service.ts:800-965`
- Use: `apps/api/src/modules/application/forecast/internal/forecast.db.shared.ts`
- Use: `apps/api/src/modules/application/forecast/internal/forecast.period.utils.ts`
- Use: `apps/api/src/modules/application/forecast/internal/forecast.types.shared.ts`
- Test: `apps/api/src/test/forecast/forecast.service.test.ts`
- Test: `apps/api/src/test/forecast/forecast.routes.test.ts`

- [ ] **Step 1: Run reset characterization tests**

Run:

```bash
NODE_ENV=test bun test --serial \
    src/test/forecast/forecast.service.test.ts \
    src/test/forecast/forecast.routes.test.ts \
    --test-name-pattern="reset|delete|bulk|rollback|audit"
```

Expected: all matching tests pass. Fall back to both whole files if no test matches.

- [ ] **Step 2: Create reset module dependencies**

Create `forecast.reset.shared.ts`:

```ts
import { Prisma } from "@prisma/client";
import { logActivityForTransaction } from "../../../../lib/activity-logger.js";
import { NotFoundError } from "../../../../lib/errors.js";
import type {
    QueryForecastDTO,
    ResponseForecastResetDTO,
} from "../forecast.schema.js";
import type { ForecastResetDb } from "./forecast.db.shared.js";
import {
    buildForecastKeyWhere,
    buildSafetyStockResetWhere,
    periodForward,
    resettablePeriod,
} from "./forecast.period.utils.js";
import type { ForecastPeriodKey } from "./forecast.types.shared.js";
```

- [ ] **Step 3: Move reset row locking unchanged**

Move `lockResetForecasts` with the exact sequence:

1. `tx.forecast.findMany` with existing `where`, select, and order.
2. Empty early return.
3. Parameterized `FOR UPDATE` query with the existing row predicates.
4. `status <> 'FINALIZED'` revalidation.

Keep its signature:

```ts
const lockResetForecasts = async (
    tx: Prisma.TransactionClient,
    where: Prisma.ForecastWhereInput,
): Promise<ForecastPeriodKey[]> => {
    // Paste forecast.service.ts lines 800-827 exactly. This helper remains
    // private to the reset module and receives the transaction client.
};
```

- [ ] **Step 4: Move period delete**

Use:

```ts
export const deleteForecastByPeriod = async (
    db: ForecastResetDb,
    data: Required<Pick<QueryForecastDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastResetDTO> => {
    // Paste forecast.service.ts lines 829-868, remove the exported wrapper,
    // and replace prisma.$transaction with db.$transaction.
};
```

Keep exact audit description and skipped-count arithmetic.

- [ ] **Step 5: Move single-FG reset**

Use:

```ts
export const resetForecastByFg = async (
    db: ForecastResetDb,
    fgSlug: string,
    month: number,
    year: number,
    actorEmail: string,
): Promise<ResponseForecastResetDTO> => {
    // Paste forecast.service.ts lines 870-919, remove the exported wrapper,
    // replace prisma.finishGood with db.finishGood, and replace
    // prisma.$transaction with db.$transaction.
};
```

Keep FG lookup before transaction and exact not-found message.

- [ ] **Step 6: Move bulk reset**

Use:

```ts
export const bulkResetForecast = async (
    db: ForecastResetDb,
    fgSlugs: string[],
    month: number,
    year: number,
    actorEmail: string,
): Promise<ResponseForecastResetDTO> => {
    // Paste forecast.service.ts lines 921-965, remove the exported wrapper,
    // replace prisma.finishGood with db.finishGood, and replace
    // prisma.$transaction with db.$transaction.
};
```

Keep input deduplication and `requestedFgSlugs.length - touchedFgIds.size` exactly.

- [ ] **Step 7: Replace facade reset bodies with delegates**

Keep all existing public signatures:

```ts
export const deleteByPeriod = async (
    data: Required<Pick<QueryForecastDTO, "month" | "year">>,
    actorEmail: string,
): Promise<ResponseForecastResetDTO> =>
    deleteForecastByPeriod(prisma, data, actorEmail);

export const resetByFg = async (
    fg_slug: string,
    month: number,
    year: number,
    actorEmail: string,
): Promise<ResponseForecastResetDTO> =>
    resetForecastByFg(prisma, fg_slug, month, year, actorEmail);

export const bulkReset = async (
    fg_slugs: string[],
    month: number,
    year: number,
    actorEmail: string,
): Promise<ResponseForecastResetDTO> =>
    bulkResetForecast(prisma, fg_slugs, month, year, actorEmail);
```

Retain:

```ts
export { buildSafetyStockResetWhere } from "./internal/forecast.period.utils.js";
```

- [ ] **Step 8: Run reset regressions and gates**

Run:

```bash
NODE_ENV=test bun test --serial \
    src/test/forecast/forecast.service.test.ts \
    src/test/forecast/forecast.routes.test.ts
bun run check:conventions
bun run check:arch
bun run typecheck
```

Expected: all pass.

- [ ] **Step 9: Commit reset extraction only**

```bash
git add apps/api/src/modules/application/forecast/forecast.service.ts \
    apps/api/src/modules/application/forecast/internal/forecast.reset.shared.ts
git commit -m "refactor(forecast): extract reset use cases"
```

### Task 4: Extract Settings Use Cases

**Files:**
- Create: `apps/api/src/modules/application/forecast/internal/forecast.settings.shared.ts`
- Modify: `apps/api/src/modules/application/forecast/forecast.service.ts:967-1044`
- Use: `apps/api/src/modules/application/forecast/internal/forecast.db.shared.ts`
- Test: `apps/api/src/test/forecast/forecast.service.test.ts`
- Test: `apps/api/src/test/forecast/forecast.routes.test.ts`

- [ ] **Step 1: Run settings characterization tests**

Run:

```bash
NODE_ENV=test bun test --serial \
    src/test/forecast/forecast.service.test.ts \
    src/test/forecast/forecast.routes.test.ts \
    --test-name-pattern="setting|lead time|first-write|concurrent"
```

Expected: matching tests pass; otherwise run both files fully.

- [ ] **Step 2: Create settings module types and imports**

Create `forecast.settings.shared.ts`:

```ts
import { isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import type {
    RequestForecastSettingDTO,
    ResponseForecastSettingDTO,
} from "../forecast.schema.js";
import type { ForecastSettingsDb } from "./forecast.db.shared.js";

type ForecastSettingResult = {
    use_lead_time: boolean;
    updated_by: string | null;
    updated_at: Date;
};
```

- [ ] **Step 3: Move settings read as `getForecastSetting`**

Use:

```ts
export const getForecastSetting = async (
    db: ForecastSettingsDb,
): Promise<ResponseForecastSettingDTO> => {
    // Paste forecast.service.ts lines 967-994, remove the exported wrapper,
    // and replace each prisma.forecastSetting receiver with
    // db.forecastSetting.
};
```

Keep ID `1`, default false, P2002 fallback, and response mapping unchanged.

- [ ] **Step 4: Move settings update as `updateForecastSetting`**

Use:

```ts
export const updateForecastSetting = async (
    db: ForecastSettingsDb,
    body: RequestForecastSettingDTO,
    actorEmail: string,
): Promise<ResponseForecastSettingDTO> => {
    // Paste forecast.service.ts lines 996-1044, remove the exported wrapper,
    // and replace each prisma.$transaction receiver with db.$transaction.
};
```

Preserve both transaction calls and the loser-update behavior. Do not simplify the fallback to a read.

- [ ] **Step 5: Replace facade settings bodies with delegates**

```ts
export const getSettingResponse = async (): Promise<ResponseForecastSettingDTO> =>
    getForecastSetting(prisma);

export const updateSetting = async (
    body: RequestForecastSettingDTO,
    actorEmail: string,
): Promise<ResponseForecastSettingDTO> =>
    updateForecastSetting(prisma, body, actorEmail);
```

- [ ] **Step 6: Run settings regressions and gates**

Run:

```bash
NODE_ENV=test bun test --serial \
    src/test/forecast/forecast.service.test.ts \
    src/test/forecast/forecast.routes.test.ts
bun run check:conventions
bun run check:arch
bun run typecheck
```

Expected: all pass.

- [ ] **Step 7: Commit settings extraction only**

```bash
git add apps/api/src/modules/application/forecast/forecast.service.ts \
    apps/api/src/modules/application/forecast/internal/forecast.settings.shared.ts
git commit -m "refactor(forecast): extract settings use cases"
```

### Task 5: Move Run Data Loading And Orchestration

**Files:**
- Modify: `apps/api/src/modules/application/forecast/internal/forecast.run.shared.ts`
- Modify: `apps/api/src/modules/application/forecast/forecast.service.ts:62-71,120-312`
- Use: `apps/api/src/modules/application/forecast/internal/forecast.db.shared.ts`
- Use: `apps/api/src/modules/application/forecast/internal/forecast.types.shared.ts`
- Use: `apps/api/src/modules/application/forecast/internal/forecast.period.utils.ts`
- Test: `apps/api/src/test/forecast/forecast.service.test.ts`
- Test: `apps/api/src/test/forecast/forecast.run.worker.test.ts`

- [ ] **Step 1: Run run-characterization tests**

Run:

```bash
NODE_ENV=test bun test --serial \
    src/test/forecast/forecast.service.test.ts \
    src/test/forecast/forecast.run.worker.test.ts \
    --test-name-pattern="run|chunk|overflow|anchor|PENDING|FINALIZED|race|partial"
```

Expected: matching tests pass; otherwise run both files fully.

- [ ] **Step 2: Add run request type and constants to the run module**

Add imports for the existing request/response DTO and `ForecastRunDb`. Add:

```ts
export type RunForecastRequest = Pick<
    RequestForecastDTO,
    "fg_slug" | "horizon" | "model_used"
> & Required<
    Pick<RequestForecastDTO, "start_month" | "start_year">
>;

const DEFAULT_FORECAST_HORIZON = 4;
const FORECAST_RUN_CHUNK_SIZE = 500;
const FORECAST_RUN_TRANSACTION_TIMEOUT_MS = 120_000;
const FORECAST_HISTORY_MONTHS = 14;
```

Use the same constant values currently in the facade.

- [ ] **Step 3: Move settings loading into run module with injected DB**

```ts
const getRunSetting = async (
    db: ForecastRunDb,
): Promise<{ use_lead_time: boolean }> => {
    const setting = await db.forecastSetting.findUnique({ where: { id: 1 } });
    return setting ?? { use_lead_time: false };
};
```

- [ ] **Step 4: Move run data loading and map assembly mechanically**

Add a public internal function:

```ts
export const runForecast = async (
    db: ForecastRunDb,
    body: RunForecastRequest,
    actorEmail: string,
): Promise<ResponseForecastRunDTO> => {
    // Paste forecast.service.ts lines 120-312, remove the exported wrapper,
    // apply only the receiver substitutions listed below, and call
    // getRunSetting(db) in the existing Promise.all slot.
};
```

Replace only:

```text
prisma.finishGood       -> db.finishGood
prisma.fGIssuance       -> db.fGIssuance
prisma.fGStock          -> db.fGStock
prisma.forecast         -> db.forecast
prisma.$transaction     -> db.$transaction
getSetting()            -> getRunSetting(db)
```

Keep request normalization, candidate query branches, `Promise.all`, map keys, `prepareRunCandidates`, empty-batch error selection, generated date, sorted FG IDs, chunk loop, and return DTO unchanged.

- [ ] **Step 5: Preserve transaction call and partial-commit error exactly**

The moved chunk transaction must remain:

```ts
const chunkResult = await db.$transaction(
    (tx) =>
        processRunChunk({
            tx,
            chunkFgIds: chunk,
            isTargetedRun: Boolean(fgSlug),
            rowsByFg,
            safetyStockSeeds: ssSeed,
            existingAdditionalRatios: addRatioMap,
            monthsRange,
            startMonth,
            startYear,
            generatedIn: generatedInStr,
            actorEmail,
        }),
    { timeout: FORECAST_RUN_TRANSACTION_TIMEOUT_MS },
);
```

Local camelCase renaming is allowed only if every map key, message, and argument value stays identical.

Keep the exact partial error text:

```ts
`Forecast global run gagal pada sebagian FG (sudah tersimpan ${processedRecordCount} record / ${processedFgCount} FG): ${message}`
```

- [ ] **Step 6: Replace facade run body with delegation**

Import `runForecast` and `RunForecastRequest`, then preserve the public signature:

```ts
export const run = async (
    body: RunForecastRequest,
    actorEmail: string,
): Promise<ResponseForecastRunDTO> =>
    runForecast(prisma, body, actorEmail);
```

Remove run-only constants/imports/helpers from the facade after typecheck proves they are unused.

- [ ] **Step 7: Run run regressions and static gates**

Run:

```bash
NODE_ENV=test bun test --serial \
    src/test/forecast/forecast.service.test.ts \
    src/test/forecast/forecast.run.worker.test.ts
bun run check:conventions
bun run check:arch
bun run typecheck
```

Expected: all pass; conventions `0 error, 0 warn`.

- [ ] **Step 8: Commit run orchestration extraction only**

```bash
git add apps/api/src/modules/application/forecast/forecast.service.ts \
    apps/api/src/modules/application/forecast/internal/forecast.run.shared.ts
git commit -m "refactor(forecast): extract run orchestration"
```

### Task 6: Final Facade Cleanup And Contract Audit

**Files:**
- Modify: `apps/api/src/modules/application/forecast/forecast.service.ts`
- Review: all `apps/api/src/modules/application/forecast/internal/*.ts`
- Test: `apps/api/src/test/forecast/`

- [ ] **Step 1: Reduce facade imports to wiring requirements**

The final facade should import:

- Singleton `prisma`.
- Public DTO types used in explicit signatures.
- `PaginatedResponse` if the `get` signature still references it directly.
- Internal use-case functions and request aliases.
- `buildSafetyStockResetWhere` only for public re-export.

It must not contain:

- Prisma raw SQL.
- Prisma query construction.
- Transaction bodies.
- Business formula calculations.
- In-memory grouping.
- Error mapping.
- Activity logging.

- [ ] **Step 2: Audit every public signature against pre-stage-two source**

Run:

```bash
git show HEAD~5:apps/api/src/modules/application/forecast/forecast.service.ts \
    > /tmp/forecast-service-before-stage-two.ts
```

Compare exported names and parameter order manually. Required exports:

```text
run
get
detail
updateManual
upsertSafetyRatio
finalize
deleteByPeriod
resetByFg
bulkReset
getSettingResponse
updateSetting
buildSafetyStockResetWhere
```

- [ ] **Step 3: Verify no internal module imports singleton Prisma**

Run:

```bash
rg -n 'config/prisma' apps/api/src/modules/application/forecast/internal
```

Expected: no output.

- [ ] **Step 4: Verify raw SQL safety and transaction ownership**

Run:

```bash
rg -n '\$queryRawUnsafe|\$executeRawUnsafe|\$queryRaw|\$executeRaw|\$transaction' \
    apps/api/src/modules/application/forecast
```

Expected: no unsafe calls. Raw SQL remains typed/tagged. Cross-table mutations remain inside injected `$transaction` callbacks.

- [ ] **Step 5: Run complete Forecast tests**

Run from `apps/api`:

```bash
NODE_ENV=test bun test --serial src/test/forecast/
```

Expected: zero failures across engine, service, route, run service, and worker files.

- [ ] **Step 6: Run backend gates**

```bash
bun run check:conventions
bun run check:arch
bun run typecheck
```

Expected: `0 error, 0 warn`; architecture and typecheck pass.

- [ ] **Step 7: Commit final facade cleanup**

```bash
git add apps/api/src/modules/application/forecast/forecast.service.ts \
    apps/api/src/modules/application/forecast/internal
git commit -m "refactor(forecast): finalize service facade"
```

### Task 7: Full Monorepo Verification And Review

**Files:**
- Review: all stage-two commits and worktree changes
- Test: monorepo gate

- [ ] **Step 1: Run the full monorepo gate**

From repository root:

```bash
bun run gate
```

Expected:

```text
Tasks: all successful
```

Backend conventions, architecture, and typecheck; shared typecheck/tests; frontend conventions, architecture, typecheck, and tests must all pass. Existing non-fatal React `act(...)` warnings may remain only if unchanged by this backend-only work.

- [ ] **Step 2: Inspect stage-two diff for semantic drift**

Determine the first stage-two commit:

```bash
git log --oneline --decorate -15
```

Then inspect only stage-two changes:

```bash
git diff <stage-two-parent>...HEAD -- \
    apps/api/src/modules/application/forecast \
    apps/api/src/test/arch/layers.arch.test.ts
```

Verify:

- All moves are mechanical.
- No `where`, `select`, `orderBy`, `Promise.all`, raw SQL, or conflict clause changed.
- No formula or fallback changed.
- No lock or mutation order changed.
- No error or activity description changed.
- No public signature changed.
- No `forecast/run/**` file changed in stage two.

- [ ] **Step 3: Check worktree isolation**

```bash
git status --short
git diff --cached --name-only
```

Expected: no unrelated package/config file is staged. Existing unrelated modifications may remain unstaged.

- [ ] **Step 4: Request backend code review**

Run a branch-level backend review focusing on:

```text
- typed database dependency assignability
- only facade importing singleton Prisma
- transaction callback preservation
- raw SQL typing/parameterization
- FINALIZED race protection
- status-anchor horizon semantics
- exact errors and activity logs
- no behavior change in run/Redis/BullMQ
```

- [ ] **Step 5: Resolve findings and rerun verification**

For every accepted finding, make one focused fix, run its affected Forecast test file, then rerun:

```bash
NODE_ENV=test bun test --serial src/test/forecast/
bun run gate
```

Expected: both pass before completion is claimed.

## Final Completion Checklist

- [ ] `forecast.read.shared.ts` owns list/detail and read assembly.
- [ ] `forecast.mutation.shared.ts` owns manual/safety/finalize flows.
- [ ] `forecast.reset.shared.ts` owns reset/delete/bulk reset and transactional logs.
- [ ] `forecast.settings.shared.ts` owns settings and first-write races.
- [ ] `forecast.run.shared.ts` owns synchronous run orchestration and existing chunk helpers.
- [ ] `forecast.service.ts` contains only public signatures, Prisma wiring, delegation, and reset-helper re-export.
- [ ] Only `forecast.service.ts` imports `config/prisma` under the Forecast module.
- [ ] Public exports and signatures are unchanged.
- [ ] Query, formula, lock, transaction, error, log, response, and queue behavior is unchanged.
- [ ] Full Forecast suite passes.
- [ ] Backend conventions report `0 error, 0 warn`.
- [ ] Backend architecture and typecheck pass.
- [ ] `bun run gate` passes.
- [ ] No unrelated changes were reverted or staged.
