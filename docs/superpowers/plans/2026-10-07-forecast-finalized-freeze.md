# Forecast FG Finalized Freeze Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended) or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A finalized Forecast FG period keeps the same FG set, tab, M1 values, Need Produce and %SAFETY regardless of later FG master changes, new FGs, reruns or hard deletes — without new tables or modules.

**Architecture:** One additive nullable column `forecasts.is_others_snapshot`, existing snapshot columns reused for all models, transaction-scoped PostgreSQL advisory locks per month (finalize/unfinalize exclusive, writers shared), and read-path membership conditions keyed on FINALIZED rows. FG hard delete skips FGs with FINALIZED rows.

**Tech Stack:** Bun, Hono, Prisma/PostgreSQL, `@erp/shared` Zod, TanStack Start/Query, Vitest.

**Spec:** `docs/superpowers/specs/2026-10-07-forecast-finalized-freeze-design.md`

---

## Execution Context

- Execution mode: `FULL EXECUTION` (user selected `1`, 2026-10-07).
- Executor: root, inline in the current workspace.
- Scope this session: backend (T1–T7) + BE documentation/regression (T9). Frontend T8 deferred to the FE track.
- Branch: `feature/forecast-finalized-freeze` (from `main` `fe1c2914`).
- Test target: `apps/api/.env.test` → `flamboyan_test` (PostgreSQL 18.4, localhost:5432), Redis DB 2. Root owns the exclusive runner slot.
- Test environment: `apps/api/.env.test` (`flamboyan_test`, Redis DB from `.env.test`). One runner owner at a time; record owner before running DB suites.
- Browser verification: not required (no presentation change beyond toast text).

## Global Constraints

- Backend TDD RED → GREEN per task; shared contract tests in `packages/shared`; FE service/hook logic tests.
- No new table, module, route, permission, env var, JSON snapshot.
- Schemas only in `@erp/shared`; BE re-exports; no `z.coerce`; no `any`/unchecked casts.
- Raw SQL only via tagged templates / `Prisma.join`.
- Multi-write → single `$transaction`. Lock order: advisory → `finish_goods` → `forecasts` → `fg_safety_stocks`.
- Handlers keep `logActivity` after service success and `sendSuccess`.
- Prisma CLI: pass explicit `DATABASE_URL` from `apps/api/.env.test`; never run `migrate reset`.

## File map

| File | Responsibility |
| --- | --- |
| `apps/api/prisma/schema.prisma` | `is_others_snapshot Boolean?` on `Forecast` |
| `apps/api/prisma/migrations/20261007150000_forecast_finalized_freeze/migration.sql` | Add column + backfill FINALIZED rows |
| `apps/api/src/test/migration/forecast-finalized-freeze.test.ts` | Migration backfill test (isolated schema) |
| `apps/api/src/modules/application/forecast/internal/forecast.period-lock.shared.ts` (new) | Advisory lock helpers + frozen-month lookup |
| `apps/api/src/modules/application/forecast/internal/forecast.mutation.shared.ts` | Finalize/unfinalize/Others edit changes |
| `apps/api/src/modules/application/forecast/internal/forecast.run.shared.ts` | Run skips frozen-month inserts |
| `apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts` | Frozen membership, detail, `period_finalized` |
| `apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts` | Safety snapshot for all models |
| `packages/shared/src/inventory/fg/fg.schema.ts` (+ test) | `ResponseFGCleanSchema` |
| `apps/api/src/modules/application/inventory/fg/fg.service.ts`, `fg.controller.ts` | Clean skips FINALIZED |
| `apps/web/src/features/inventory/fg/fg.service.ts`, `use.fg.ts` (+ tests) | Parse response, toast skipped |
| `apps/api/src/test/forecast/forecast.finalized-freeze.test.ts` (new) | Behavior + race tests |
| Docs + `CHANGELOG.md` | Semantics update |

## Dependency graph

```text
T1 database ─► T2 shared contract ─┬─► BE: T3 lock helper ─► T4 finalize/unfinalize ─► T5 run/Others writers ─► T6 read path ─► T7 clean BE
                                   └─► FE: T8 clean service/hook
T9 docs + regression + review (after T7 and T8)
```

T3–T7 edit overlapping forecast internals and share one test file: run sequentially. T8 is independent after T2.

---

### Task 1: Database column + migration backfill

**REQUIRED SKILL:** `backend-database`, `backend-testing`, `backend-type-safety`

**Files:**
- Modify: `apps/api/prisma/schema.prisma` (model `Forecast`, after `safety_percentage_snapshot`)
- Create: `apps/api/prisma/migrations/20261007150000_forecast_finalized_freeze/migration.sql`
- Test: `apps/api/src/test/migration/forecast-finalized-freeze.test.ts`

**Verification:** `cd apps/api && NODE_ENV=test bun test --serial src/test/migration/forecast-finalized-freeze.test.ts` → pass; `bunx prisma validate` → valid.

- [ ] **Step 1: Write failing migration test**

```ts
import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "pg";
import { env } from "../../config/env.js";

const MIGRATION = new URL(
  "../../../prisma/migrations/20261007150000_forecast_finalized_freeze/migration.sql",
  import.meta.url,
);
const schemaName = `test_finalized_freeze_${process.pid}_${Date.now()}`;
const client = new Client({ connectionString: env.DATABASE_URL });

beforeAll(async () => {
  await client.connect();
  await client.query(`CREATE SCHEMA "${schemaName}"`);
  await client.query(`SET search_path TO "${schemaName}"`);
  await client.query(`
    CREATE TYPE "ForecastStatus" AS ENUM ('DRAFT', 'FINALIZED', 'ADJUSTED');
    CREATE TYPE "ForecastModel" AS ENUM ('LINEAR_REGRESSION', 'PERCENTAGE');
    CREATE TABLE "finish_goods" ("id" VARCHAR(36) PRIMARY KEY, "is_others" BOOLEAN NOT NULL DEFAULT false);
    CREATE TABLE "finish_good_forecast_params" ("fg_id" VARCHAR(36) PRIMARY KEY, "safety_percentage" DECIMAL(5,2) NOT NULL DEFAULT 0);
    CREATE TABLE "forecasts" (
      "id" SERIAL PRIMARY KEY, "fg_id" VARCHAR(36) NOT NULL,
      "month" SMALLINT NOT NULL, "year" SMALLINT NOT NULL,
      "status" "ForecastStatus" NOT NULL DEFAULT 'DRAFT',
      "model_used" "ForecastModel" NOT NULL DEFAULT 'LINEAR_REGRESSION',
      "safety_percentage_snapshot" DECIMAL(5,2)
    );
    INSERT INTO "finish_goods" VALUES ('fg-gen', false), ('fg-oth', true), ('fg-pct', false);
    INSERT INTO "finish_good_forecast_params" VALUES ('fg-gen', 12), ('fg-oth', 7), ('fg-pct', 9);
    INSERT INTO "forecasts" ("fg_id","month","year","status","model_used","safety_percentage_snapshot") VALUES
      ('fg-gen', 1, 2026, 'FINALIZED', 'LINEAR_REGRESSION', NULL),
      ('fg-oth', 1, 2026, 'FINALIZED', 'LINEAR_REGRESSION', NULL),
      ('fg-pct', 1, 2026, 'FINALIZED', 'PERCENTAGE', NULL),
      ('fg-gen', 2, 2026, 'DRAFT', 'LINEAR_REGRESSION', NULL);
  `);
  await client.query(await Bun.file(MIGRATION).text());
});

afterAll(async () => {
  await client.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  await client.end();
});

describe("forecast finalized freeze migration", () => {
  it("backfills is_others and MODEL safety snapshot only on FINALIZED rows", async () => {
    const { rows } = await client.query<{
      fg_id: string; month: number; is_others_snapshot: boolean | null; safety: string | null;
    }>(`SELECT fg_id, month, is_others_snapshot, safety_percentage_snapshot::text AS safety
        FROM "forecasts" ORDER BY fg_id, month`);
    expect(rows).toEqual([
      { fg_id: "fg-gen", month: 1, is_others_snapshot: false, safety: "12.00" },
      { fg_id: "fg-gen", month: 2, is_others_snapshot: null, safety: null },
      { fg_id: "fg-oth", month: 1, is_others_snapshot: true, safety: "7.00" },
      { fg_id: "fg-pct", month: 1, is_others_snapshot: false, safety: null },
    ]);
  });
});
```

- [ ] **Step 2: Run, expect FAIL** (migration file missing): `cd apps/api && NODE_ENV=test bun test --serial src/test/migration/forecast-finalized-freeze.test.ts`

- [ ] **Step 3: Write migration**

```sql
ALTER TABLE "forecasts" ADD COLUMN "is_others_snapshot" BOOLEAN;

UPDATE "forecasts" AS f
SET "is_others_snapshot" = fg."is_others"
FROM "finish_goods" AS fg
WHERE fg."id" = f."fg_id" AND f."status" = 'FINALIZED';

UPDATE "forecasts" AS f
SET "safety_percentage_snapshot" = COALESCE(p."safety_percentage", 0)
FROM "finish_goods" AS fg
LEFT JOIN "finish_good_forecast_params" AS p ON p."fg_id" = fg."id"
WHERE fg."id" = f."fg_id"
  AND f."status" = 'FINALIZED'
  AND f."model_used" <> 'PERCENTAGE'
  AND f."safety_percentage_snapshot" IS NULL;
```

Schema (`model Forecast`, below `safety_percentage_snapshot`):

```prisma
  is_others_snapshot                         Boolean?
```

- [ ] **Step 4: Run test → PASS**; `cd apps/api && bunx prisma validate && bunx prisma generate`.
- [ ] **Step 5: Apply to test DB**: `cd apps/api && DATABASE_URL="$(grep ^DATABASE_URL .env.test | cut -d= -f2- | tr -d '"')" bunx prisma migrate deploy` (verify target is `flamboyan_test` first).
- [ ] **Step 6: Commit** `git add apps/api/prisma apps/api/src/test/migration/forecast-finalized-freeze.test.ts && git commit -m "feat(forecast): add finalized is_others snapshot column"`

---

### Task 2: Shared clean response contract

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`

**Files:**
- Modify: `packages/shared/src/inventory/fg/fg.schema.ts` (after `ResponseFGExportRowsSchema`)
- Test: `packages/shared/src/inventory/fg/fg.schema.test.ts`

**Verification:** `cd packages/shared && bun test src/inventory/fg/fg.schema.test.ts` → pass.

- [ ] **Step 1: Failing test** (append):

```ts
import { ResponseFGCleanSchema } from "./fg.schema.js";

describe("ResponseFGCleanSchema", () => {
  test("accepts purge and skipped counts", () => {
    expect(ResponseFGCleanSchema.parse({ count: 3, skipped_count: 1 })).toEqual({ count: 3, skipped_count: 1 });
  });
  test.each([{ count: -1, skipped_count: 0 }, { count: 1 }, { count: 1.5, skipped_count: 0 }, { count: "1", skipped_count: 0 }])(
    "rejects %o", (value) => {
      expect(ResponseFGCleanSchema.safeParse(value).success).toBe(false);
    });
});
```

- [ ] **Step 2: Run → FAIL** (export missing).
- [ ] **Step 3: Implement**

```ts
export const ResponseFGCleanSchema = z.object({
  count: z.number().int().nonnegative(),
  skipped_count: z.number().int().nonnegative(),
});
export type ResponseFGCleanDTO = z.infer<typeof ResponseFGCleanSchema>;
```

- [ ] **Step 4: Run → PASS**; `cd packages/shared && bun run typecheck` (or `bunx tsc --noEmit`).
- [ ] **Step 5: Commit** `feat(shared): add FG clean response contract` — record SHA in this plan as the contract gate for T7/T8.

---

### Task 3: Period lock helper

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Files:**
- Create: `apps/api/src/modules/application/forecast/internal/forecast.period-lock.shared.ts`
- Test: `apps/api/src/test/forecast/forecast.finalized-freeze.test.ts` (new; shared by T3–T7)

**Verification:** `cd apps/api && NODE_ENV=test bun test --serial src/test/forecast/forecast.finalized-freeze.test.ts` → pass.

- [ ] **Step 1: Create test file skeleton with failing lock test**

```ts
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import prisma from "../../config/prisma.js";
import { env } from "../../config/env.js";
import {
    findFrozenMonths, lockForecastMonthsExclusive, lockForecastMonthsShared,
} from "../../modules/application/forecast/internal/forecast.period-lock.shared.js";

const ACTOR = "forecast.freeze@test.local";
const PREFIX = "FC-FRZ-";
const CHANNEL = "FC_FRZ_CH";
const forecastFor = (year: number, month: number) => new Date(Date.UTC(year, month - 1, 1));

async function cleanup() {
    await prisma.forecast.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.fGSafetyStock.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.fGIssuance.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { code: { startsWith: PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: CHANNEL } });
}
beforeEach(cleanup);
afterEach(cleanup);

async function createFg(suffix: string, opts: { is_others?: boolean; safety?: number } = {}) {
    const fg = await prisma.finishGood.create({
        data: {
            code: `${PREFIX}${suffix}`, slug: `${PREFIX}${suffix}`.toLowerCase(),
            name: `Freeze ${suffix}`, is_others: opts.is_others ?? false, updated_by: ACTOR,
        },
    });
    await prisma.finishGoodForecastParam.create({
        data: { fg_id: fg.id, z_value: 1.65, lead_time: 30, safety_percentage: opts.safety ?? 0 },
    });
    return fg;
}

async function seedRow(fgId: string, month: number, year: number, gross: number, status: "DRAFT" | "FINALIZED" = "DRAFT", isOthersSnapshot: boolean | null = null) {
    await prisma.forecast.create({
        data: {
            fg_id: fgId, month, year, status, base_forecast: gross, final_forecast: gross,
            is_actionable: true, is_others_snapshot: isOthersSnapshot,
            forecast_for: forecastFor(year, month), generated_in: forecastFor(year, month),
        },
    });
}

describe("forecast period lock helper", () => {
    test("findFrozenMonths returns months having FINALIZED rows for the scope only", async () => {
        const general = await createFg("LOCK-GEN");
        const others = await createFg("LOCK-OTH", { is_others: true });
        await seedRow(general.id, 3, 2026, 10, "FINALIZED", false);
        await seedRow(others.id, 4, 2026, 10, "FINALIZED", true);
        await seedRow(general.id, 5, 2026, 10, "DRAFT");
        const frozen = await prisma.$transaction((tx) => findFrozenMonths(tx, [
            { month: 3, year: 2026 }, { month: 4, year: 2026 }, { month: 5, year: 2026 },
        ], false));
        expect([...frozen]).toEqual(["2026|3"]);
        const frozenOthers = await prisma.$transaction((tx) => findFrozenMonths(tx, [{ month: 4, year: 2026 }], true));
        expect([...frozenOthers]).toEqual(["2026|4"]);
    });

    test("exclusive lock blocks a shared lock on the same month until commit", async () => {
        const pool = new Pool({ connectionString: env.DATABASE_URL, max: 1 });
        const holder = await pool.connect();
        try {
            await holder.query("BEGIN");
            await holder.query("SELECT pg_advisory_xact_lock(hashtext('forecast_fg_period'), $1)", [2026 * 12 + 2]);
            let done = false;
            const pending = prisma.$transaction(async (tx) => {
                await lockForecastMonthsShared(tx, [{ month: 3, year: 2026 }]);
                done = true;
            });
            await Bun.sleep(200);
            expect(done).toBe(false);
            await holder.query("COMMIT");
            await pending;
            expect(done).toBe(true);
        } finally {
            holder.release();
            await pool.end();
        }
    });

    test("exclusive helper is callable inside a transaction", async () => {
        await prisma.$transaction((tx) => lockForecastMonthsExclusive(tx, { month: 3, year: 2026 }));
    });
});
```

- [ ] **Step 2: Run → FAIL** (module missing).
- [ ] **Step 3: Implement helper**

```ts
import { Prisma } from "@prisma/client";
import type { ForecastPeriod } from "./forecast.types.shared.js";

const LOCK_NAMESPACE = "forecast_fg_period";

const monthKey = (period: ForecastPeriod): number => period.year * 12 + period.month - 1;

const sortedUniqueKeys = (periods: ForecastPeriod[]): number[] =>
    [...new Set(periods.map(monthKey))].sort((a, b) => a - b);

/** Finalize/unfinalize: blocks every writer of this month until commit. */
export const lockForecastMonthsExclusive = async (
    tx: Prisma.TransactionClient,
    period: ForecastPeriod,
): Promise<void> => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${LOCK_NAMESPACE}), ${monthKey(period)}::int)::text AS locked`;
};

/** Writers (run/edit): concurrent with each other, serialized against finalize. Ascending order prevents deadlocks. */
export const lockForecastMonthsShared = async (
    tx: Prisma.TransactionClient,
    periods: ForecastPeriod[],
): Promise<void> => {
    for (const key of sortedUniqueKeys(periods)) {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock_shared(hashtext(${LOCK_NAMESPACE}), ${key}::int)::text AS locked`;
    }
};

/** Months (as `year|month`) with at least one FINALIZED row captured in the given scope. */
export const findFrozenMonths = async (
    tx: Pick<Prisma.TransactionClient, "$queryRaw">,
    periods: ForecastPeriod[],
    isOthers: boolean,
): Promise<Set<string>> => {
    if (periods.length === 0) return new Set();
    const rows = await tx.$queryRaw<Array<{ year: number; month: number }>>`
        SELECT DISTINCT year, month FROM "forecasts"
        WHERE status = 'FINALIZED' AND is_others_snapshot = ${isOthers}
          AND (${Prisma.join(periods.map((p) => Prisma.sql`(year = ${p.year} AND month = ${p.month})`), " OR ")})
    `;
    return new Set(rows.map((row) => `${row.year}|${row.month}`));
};
```

- [ ] **Step 4: Run → PASS.**
- [ ] **Step 5: Commit** `feat(forecast): add per-month finalize advisory lock helper`

---

### Task 4: Finalize/Unfinalize capture and reopen

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/forecast/internal/forecast.mutation.shared.ts` (`finalizeForecastPeriod`, `finalizeOthersForecastPeriod`, `unfinalizeForecastPeriod`, `unfinalizeOthersForecastPeriod`)
- Test: `apps/api/src/test/forecast/forecast.finalized-freeze.test.ts`

**Verification:** freeze test file + `src/test/forecast/forecast.service.test.ts -t "finalize"` + `forecast.percentage.service.test.ts` → pass.

- [ ] **Step 1: Failing tests** (append; add `finalize, finalizeOthers, unfinalize, unfinalizeOthers, get` import from `forecast.service.js`):

```ts
describe("finalize captures freeze snapshot", () => {
    test("General finalize stores is_others/safety snapshot and Need Produce from current stock", async () => {
        const fg = await createFg("CAP-GEN", { safety: 15 });
        await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "WH-1", period_month: forecastFor(2026, 3), qty: 40 } });
        await seedRow(fg.id, 3, 2026, 100);
        await prisma.forecast.update({ where: { fg_id_month_year: { fg_id: fg.id, month: 3, year: 2026 } }, data: { need_produce: 999 } });
        const result = await finalize({ month: 3, year: 2026 }, ACTOR);
        expect(result.count).toBe(1);
        const row = await prisma.forecast.findUniqueOrThrow({ where: { fg_id_month_year: { fg_id: fg.id, month: 3, year: 2026 } } });
        expect(row.status).toBe("FINALIZED");
        expect(row.is_others_snapshot).toBe(false);
        expect(Number(row.safety_percentage_snapshot)).toBe(15);
        expect(Number(row.need_produce)).toBe(60);
    });

    test("Others finalize stores is_others_snapshot = true", async () => {
        const fg = await createFg("CAP-OTH", { is_others: true, safety: 5 });
        await seedRow(fg.id, 3, 2026, 20);
        await finalizeOthers({ month: 3, year: 2026 }, ACTOR);
        const row = await prisma.forecast.findUniqueOrThrow({ where: { fg_id_month_year: { fg_id: fg.id, month: 3, year: 2026 } } });
        expect(row.is_others_snapshot).toBe(true);
        expect(Number(row.safety_percentage_snapshot)).toBe(5);
    });

    test("Unfinalize clears is_others_snapshot; Others unfinalize reopens a PENDING Others FG", async () => {
        const general = await createFg("UNF-GEN");
        const others = await createFg("UNF-OTH", { is_others: true });
        await seedRow(general.id, 3, 2026, 10);
        await seedRow(others.id, 3, 2026, 10);
        await finalizeOthers({ month: 3, year: 2026 }, ACTOR);
        await finalize({ month: 3, year: 2026 }, ACTOR);
        await prisma.finishGood.update({ where: { id: others.id }, data: { status: "PENDING" } });
        expect((await unfinalizeOthers({ month: 3, year: 2026 }, ACTOR)).count).toBe(1);
        const reopened = await prisma.forecast.findUniqueOrThrow({ where: { fg_id_month_year: { fg_id: others.id, month: 3, year: 2026 } } });
        expect(reopened.status).toBe("DRAFT");
        expect(reopened.is_others_snapshot).toBeNull();
        await unfinalize({ month: 3, year: 2026 }, ACTOR);
        const generalRow = await prisma.forecast.findUniqueOrThrow({ where: { fg_id_month_year: { fg_id: general.id, month: 3, year: 2026 } } });
        expect(generalRow.is_others_snapshot).toBeNull();
    });
});
```

- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement.** Add imports `lockForecastMonthsExclusive` from `./forecast.period-lock.shared.js`. Add a shared helper and replace the four functions:

```ts
type FinalizedRow = { fg_id: string; model_used: string; base_forecast: Prisma.Decimal; final_forecast: Prisma.Decimal; is_actionable: boolean };

const syncFinalizedNeedProduce = async (
    tx: Prisma.TransactionClient,
    rows: FinalizedRow[],
    month: number,
    year: number,
): Promise<void> => {
    if (rows.length === 0) return;
    const stock = await loadOpeningFgStock(tx, rows.map((row) => row.fg_id), month, year);
    const values = rows.map((row) => {
        const gross = Number(row.model_used === "PERCENTAGE" ? row.base_forecast : row.final_forecast);
        return Prisma.sql`(${row.fg_id}::text, ${calculateNeedProduce(row.is_actionable, gross, stock.get(row.fg_id) ?? 0)}::numeric)`;
    });
    await tx.$executeRaw`
        UPDATE "forecasts" AS f SET need_produce = v.need_produce
        FROM (VALUES ${Prisma.join(values)}) AS v(fg_id, need_produce)
        WHERE f.fg_id = v.fg_id AND f.month = ${month} AND f.year = ${year}
    `;
    await tx.$executeRaw`
        UPDATE "fg_safety_stocks" AS s SET need_produce = v.need_produce, updated_at = now()
        FROM (VALUES ${Prisma.join(values)}) AS v(fg_id, need_produce)
        WHERE s.fg_id = v.fg_id AND s.month = ${month} AND s.year = ${year}
    `;
};

export const finalizeForecastPeriod = async (db: ForecastMutationDb, data: Required<Pick<RequestForecastDTO, "month" | "year">>, actorEmail: string): Promise<ResponseForecastCountDTO> => {
    const month = Number(data.month);
    const year = Number(data.year);
    const count = await db.$transaction(async (tx) => {
        await lockForecastMonthsExclusive(tx, { month, year });
        await tx.$queryRaw`
            SELECT id FROM "forecasts" WHERE month = ${month} AND year = ${year}
              AND status IN ('DRAFT', 'ADJUSTED') ORDER BY fg_id ASC FOR UPDATE
        `;
        const rows = await tx.$queryRaw<FinalizedRow[]>`
            UPDATE "forecasts" AS f
            SET status = 'FINALIZED', updated_by = ${actorEmail}, updated_at = now(),
                is_others_snapshot = fg.is_others,
                safety_percentage_snapshot = COALESCE(p.safety_percentage, 0),
                distribution_percentage_snapshot = CASE WHEN f.model_used = 'PERCENTAGE' THEN COALESCE(p.distribution_percentage, 0) ELSE f.distribution_percentage_snapshot END,
                reference_distribution_percentage_snapshot = CASE WHEN f.model_used = 'PERCENTAGE' THEN p.reference_distribution_percentage ELSE f.reference_distribution_percentage_snapshot END
            FROM "finish_goods" AS fg
            LEFT JOIN "finish_good_forecast_params" AS p ON p.fg_id = fg.id
            WHERE fg.id = f.fg_id AND f.month = ${month} AND f.year = ${year}
              AND f.status IN ('DRAFT', 'ADJUSTED')
            RETURNING f.fg_id, f.model_used::text AS model_used, f.base_forecast, f.final_forecast, f.is_actionable
        `;
        await syncFinalizedNeedProduce(tx, rows, month, year);
        return rows.length;
    });
    return { count };
};

export const finalizeOthersForecastPeriod = async (db: ForecastMutationDb, data: Required<Pick<RequestForecastDTO, "month" | "year">>, actorEmail: string): Promise<ResponseForecastCountDTO> => {
    const month = Number(data.month);
    const year = Number(data.year);
    const count = await db.$transaction(async (tx) => {
        await lockForecastMonthsExclusive(tx, { month, year });
        await tx.$queryRaw`
            SELECT f.id FROM "forecasts" AS f INNER JOIN "finish_goods" AS fg ON fg.id = f.fg_id
            WHERE f.month = ${month} AND f.year = ${year} AND f.status IN ('DRAFT', 'ADJUSTED')
              AND fg.is_others = TRUE AND fg.deleted_at IS NULL AND fg.status IN ('ACTIVE', 'FAVOURITE')
            ORDER BY f.fg_id ASC FOR UPDATE OF f
        `;
        const rows = await tx.$queryRaw<FinalizedRow[]>`
            UPDATE "forecasts" AS f
            SET status = 'FINALIZED', updated_by = ${actorEmail}, updated_at = now(),
                is_others_snapshot = TRUE,
                safety_percentage_snapshot = COALESCE(p.safety_percentage, 0)
            FROM "finish_goods" AS fg
            LEFT JOIN "finish_good_forecast_params" AS p ON p.fg_id = fg.id
            WHERE fg.id = f.fg_id AND f.month = ${month} AND f.year = ${year}
              AND f.status IN ('DRAFT', 'ADJUSTED')
              AND fg.is_others = TRUE AND fg.deleted_at IS NULL AND fg.status IN ('ACTIVE', 'FAVOURITE')
            RETURNING f.fg_id, f.model_used::text AS model_used, f.base_forecast, f.final_forecast, f.is_actionable
        `;
        await syncFinalizedNeedProduce(tx, rows, month, year);
        return rows.length;
    });
    return { count };
};

export const unfinalizeForecastPeriod = async (db: ForecastMutationDb, data: Required<Pick<RequestForecastDTO, "month" | "year">>, actorEmail: string): Promise<ResponseForecastCountDTO> => {
    const month = Number(data.month);
    const year = Number(data.year);
    const count = await db.$transaction(async (tx) => {
        await lockForecastMonthsExclusive(tx, { month, year });
        await tx.$queryRaw`
            SELECT id FROM "forecasts" WHERE month = ${month} AND year = ${year}
              AND status = 'FINALIZED' ORDER BY fg_id ASC FOR UPDATE
        `;
        return tx.$executeRaw`
            UPDATE "forecasts"
            SET status = CASE WHEN adjusted_at IS NULL THEN 'DRAFT'::"ForecastStatus" ELSE 'ADJUSTED'::"ForecastStatus" END,
                is_others_snapshot = NULL, updated_by = ${actorEmail}, updated_at = now()
            WHERE month = ${month} AND year = ${year} AND status = 'FINALIZED'
        `;
    });
    return { count };
};

export const unfinalizeOthersForecastPeriod = async (db: ForecastMutationDb, data: Required<Pick<RequestForecastDTO, "month" | "year">>, actorEmail: string): Promise<ResponseForecastCountDTO> => {
    const month = Number(data.month);
    const year = Number(data.year);
    const count = await db.$transaction(async (tx) => {
        await lockForecastMonthsExclusive(tx, { month, year });
        await tx.$queryRaw`
            SELECT f.id FROM "forecasts" AS f INNER JOIN "finish_goods" AS fg ON fg.id = f.fg_id
            WHERE f.month = ${month} AND f.year = ${year} AND f.status = 'FINALIZED'
              AND COALESCE(f.is_others_snapshot, fg.is_others) = TRUE
            ORDER BY f.fg_id ASC FOR UPDATE OF f
        `;
        return tx.$executeRaw`
            UPDATE "forecasts" AS f
            SET status = CASE WHEN f.adjusted_at IS NULL THEN 'DRAFT'::"ForecastStatus" ELSE 'ADJUSTED'::"ForecastStatus" END,
                is_others_snapshot = NULL, updated_by = ${actorEmail}, updated_at = now()
            FROM "finish_goods" AS fg
            WHERE fg.id = f.fg_id AND f.month = ${month} AND f.year = ${year}
              AND f.status = 'FINALIZED' AND COALESCE(f.is_others_snapshot, fg.is_others) = TRUE
        `;
    });
    return { count };
};
```

- [ ] **Step 4: Run freeze tests → PASS**, then existing finalize/unfinalize tests: `NODE_ENV=test bun test --serial src/test/forecast/forecast.service.test.ts src/test/forecast/forecast.percentage.service.test.ts src/test/forecast/forecast.routes.test.ts`. Update only assertions that intentionally changed (Others unfinalize scope, need_produce rewrite) and note each in the commit body.
- [ ] **Step 5: Commit** `feat(forecast): capture freeze snapshot on finalize and clear it on reopen`

---

### Task 5: Writers cannot insert into a frozen month

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/forecast/internal/forecast.run.shared.ts` (`processRunChunk`, `runPercentageForecastSnapshot`)
- Modify: `apps/api/src/modules/application/forecast/internal/forecast.mutation.shared.ts` (`updateManualForecast` Others branch, `propagateOthersBaseForward`)
- Test: freeze test file

**Verification:** freeze tests + `forecast.service.test.ts`, `forecast.run.shared.test.ts`, `forecast.percentage.service.test.ts` → pass.

- [ ] **Step 1: Failing tests** (append; import `run`, `updateManual`):

```ts
async function seedIssuance(fgId: string, throughYear: number, throughMonth: number) {
    const channel = await prisma.issuanceChannel.upsert({
        where: { code: CHANNEL }, update: {}, create: { code: CHANNEL, name: "Freeze", created_by: ACTOR },
    });
    for (let offset = 0; offset < 14; offset++) {
        const d = new Date(Date.UTC(throughYear, throughMonth - 1 - offset, 1));
        await prisma.fGIssuance.create({ data: { fg_id: fgId, channel_id: channel.id, year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, qty: 100 + offset, created_by: ACTOR } });
    }
}

describe("frozen month rejects new rows", () => {
    test("run after finalize does not insert a new FG's M1 row but still updates M2", async () => {
        const finalized = await createFg("RUN-FIN");
        await seedIssuance(finalized.id, 2026, 2);
        await run({ fg_slug: finalized.slug, start_month: 3, start_year: 2026, horizon: 2, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);
        await finalize({ month: 3, year: 2026 }, ACTOR);
        const newcomer = await createFg("RUN-NEW");
        await seedIssuance(newcomer.id, 2026, 2);
        await prisma.fGIssuance.updateMany({ where: { fg_id: finalized.id }, data: { qty: 900 } });
        const aprilBefore = await prisma.forecast.findUniqueOrThrow({ where: { fg_id_month_year: { fg_id: finalized.id, month: 4, year: 2026 } } });

        await run({ start_month: 3, start_year: 2026, horizon: 2, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);

        expect(await prisma.forecast.findUnique({ where: { fg_id_month_year: { fg_id: newcomer.id, month: 3, year: 2026 } } })).toBeNull();
        expect(await prisma.forecast.findUnique({ where: { fg_id_month_year: { fg_id: newcomer.id, month: 4, year: 2026 } } })).not.toBeNull();
        const aprilAfter = await prisma.forecast.findUniqueOrThrow({ where: { fg_id_month_year: { fg_id: finalized.id, month: 4, year: 2026 } } });
        expect(Number(aprilAfter.base_forecast)).not.toBe(Number(aprilBefore.base_forecast));
    });

    test("Others manual edit creating a row in a frozen month returns 409; propagation skips frozen months", async () => {
        const frozen = await createFg("OTH-FROZEN", { is_others: true });
        await seedRow(frozen.id, 5, 2026, 10);
        await finalizeOthers({ month: 5, year: 2026 }, ACTOR);
        const editor = await createFg("OTH-EDIT", { is_others: true });
        await expect(updateManual({ fg_slug: editor.slug, month: 5, year: 2026, final_forecast: 50 }, ACTOR))
            .rejects.toThrow("sudah di-finalize");
        await updateManual({ fg_slug: editor.slug, month: 4, year: 2026, final_forecast: 50 }, ACTOR);
        expect(await prisma.forecast.findUnique({ where: { fg_id_month_year: { fg_id: editor.id, month: 5, year: 2026 } } })).toBeNull();
        expect(await prisma.forecast.findUnique({ where: { fg_id_month_year: { fg_id: editor.id, month: 6, year: 2026 } } })).not.toBeNull();
    });

    test("run waiting behind finalize inserts nothing into the finalized month", async () => {
        const finalized = await createFg("RACE-FIN");
        await seedRow(finalized.id, 3, 2026, 10);
        const newcomer = await createFg("RACE-NEW");
        await seedIssuance(newcomer.id, 2026, 2);
        const pool = new Pool({ connectionString: env.DATABASE_URL, max: 1 });
        const holder = await pool.connect();
        try {
            await holder.query("BEGIN");
            await holder.query("SELECT pg_advisory_xact_lock(hashtext('forecast_fg_period'), $1)", [2026 * 12 + 2]);
            await holder.query(`UPDATE "forecasts" SET status = 'FINALIZED', is_others_snapshot = false WHERE fg_id = $1 AND month = 3 AND year = 2026`, [finalized.id]);
            const pending = run({ fg_slug: newcomer.slug, start_month: 3, start_year: 2026, horizon: 1, model_used: "SIMPLE_MOVING_AVERAGE" }, ACTOR);
            await Bun.sleep(300);
            await holder.query("COMMIT");
            await pending.catch(() => undefined);
        } finally {
            holder.release();
            await pool.end();
        }
        expect(await prisma.forecast.findUnique({ where: { fg_id_month_year: { fg_id: newcomer.id, month: 3, year: 2026 } } })).toBeNull();
    });
});
```

Note: a targeted run whose only month is frozen returns a success with `processed_record_count = 0`; the race test accepts either resolution but asserts no row.

- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement run guard** in `processRunChunk`, immediately after the `lockedFgs` query is replaced — insert at the **start** of the function (before `finish_goods` lock) to respect lock order:

```ts
    await lockForecastMonthsShared(tx, monthsRange);
    const frozenMonths = await findFrozenMonths(tx, monthsRange, false);
```

After `lockedByPeriod` is built, filter rows that would be new inserts into a frozen month:

```ts
    const insertableRows = chunkRows.filter((row) =>
        !frozenMonths.has(`${row.year}|${row.month}`) || lockedByPeriod.has(`${row.fg_id}|${row.year}|${row.month}`));
```

Replace `chunkRows` with `insertableRows` in the `resolved` mapping and the `ssValues` source (`chunkRows.filter(...affected...)` → `insertableRows.filter(...)`). Keep `if (insertableRows.length === 0) return { recordCount: 0, fgCount: 0, skippedFgIds: concurrentlySkippedFgIds };` right after filtering. Allocation per FG still uses only the rows present (M1 dropped ⇒ that FG's needProduce for non-actionable rows stays 0, matching current semantics).

Imports: `import { findFrozenMonths, lockForecastMonthsShared } from "./forecast.period-lock.shared.js";`

PERCENTAGE: `runPercentageForecastSnapshot` already runs `processRunChunk` inside its serializable transaction with `tx: db`, so the same guard applies; acquire the shared lock first by adding `await lockForecastMonthsShared(db, monthsRange);` as the first statement of `runPercentageForecastSnapshot` (before the `forecast_groups` lock). The repeated shared lock inside `processRunChunk` is re-entrant for the same session.

- [ ] **Step 4: Implement Others guards** in `forecast.mutation.shared.ts`:

At the top of the `db.$transaction` callback in `updateManualForecast`, before the `finish_goods` lock:

```ts
            const touchedPeriods = fg.is_others && body.final_forecast !== undefined
                ? Array.from({ length: 12 }, (_, index) => shiftMonth(year, month, index))
                : [{ month, year }];
            await lockForecastMonthsShared(tx, touchedPeriods);
```

After `const existing = await lockForecast(...)` and the FINALIZED check, add:

```ts
            if (!existing && lockedOthersFg) {
                const frozen = await findFrozenMonths(tx, [{ month, year }], true);
                if (frozen.size > 0) {
                    throw new ConflictError(`Periode ${month}/${year} sudah di-finalize, reopen dulu`);
                }
            }
```

In `propagateOthersBaseForward`, compute `const frozen = await findFrozenMonths(tx, periods, true);` and skip periods where `frozen.has(\`${period.year}|${period.month}\`)` and the row does not exist (`existing` lookup already loaded; add `existingKeys` set from `existing`).

- [ ] **Step 5: Run freeze tests + existing forecast suites → PASS.**
- [ ] **Step 6: Commit** `feat(forecast): block new rows in finalized months`

---

### Task 6: Read path — frozen membership and safety snapshot

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`, `backend-export-csv`

**Files:**
- Modify: `apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts`
- Modify: `apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts:120-160`
- Test: freeze test file

**Verification:** freeze tests + `forecast.service.test.ts`, `forecast.mapper.test.ts`, `forecast.routes.test.ts` → pass.

- [ ] **Step 1: Failing tests** (append; import `get`, `detail`, `exportCsv`):

```ts
const listQuery = (search: string, isOthers = false) => ({
    search, start_month: 3, start_year: 2026, horizon: 2, page: 1, take: 25, is_others: isOthers,
});

describe("finalized period view is frozen", () => {
    test("master changes after finalize keep FG in the same tab with same M1, Need Produce and safety", async () => {
        const fg = await createFg("VIEW-GEN", { safety: 10 });
        await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "WH-1", period_month: forecastFor(2026, 3), qty: 30 } });
        await seedRow(fg.id, 3, 2026, 100);
        await seedRow(fg.id, 4, 2026, 80);
        await finalize({ month: 3, year: 2026 }, ACTOR);
        const before = (await get(listQuery(fg.code))).items[0]!;

        await prisma.finishGood.update({ where: { id: fg.id }, data: { status: "DISCONTINUE", is_others: true, deleted_at: new Date() } });
        await prisma.finishGoodForecastParam.update({ where: { fg_id: fg.id }, data: { safety_percentage: 99 } });

        const general = await get(listQuery(fg.code));
        expect(general.total).toBe(1);
        const after = general.items[0]!;
        expect(after.monthly_data[0]).toEqual(before.monthly_data[0]);
        expect(after.need_produce).toBe(before.need_produce);
        expect(after.need_produce).toBe(70);
        expect(after.safety_percentage).toBe(10);
        expect((await get(listQuery(fg.code, true))).total).toBe(0);
        expect((await detail(fg.slug, 3, 2026, 2)).need_produce).toBe(70);
        const csv = (await exportCsv({ search: fg.code, start_month: 3, start_year: 2026, horizon: 2 })).toString("utf8");
        expect(csv).toContain(fg.code);
    });

    test("frozen period lists only finalized FGs; new eligible FG is hidden", async () => {
        const fg = await createFg("VIEW-ONLY");
        await seedRow(fg.id, 3, 2026, 10);
        await finalize({ month: 3, year: 2026 }, ACTOR);
        await createFg("VIEW-NEWBIE");
        const result = await get(listQuery(PREFIX + "VIEW-"));
        expect(result.items.map((item) => item.fg_code)).toEqual([fg.code]);
        expect(result.period_finalized).toBe(true);
    });

    test("Others finalized FG made PENDING stays in Others tab", async () => {
        const fg = await createFg("VIEW-OTH", { is_others: true });
        await seedRow(fg.id, 3, 2026, 10);
        await finalizeOthers({ month: 3, year: 2026 }, ACTOR);
        await prisma.finishGood.update({ where: { id: fg.id }, data: { status: "PENDING" } });
        const result = await get(listQuery(fg.code, true));
        expect(result.total).toBe(1);
        expect(result.period_finalized).toBe(true);
    });

    test("after unfinalize the period returns to live membership", async () => {
        const fg = await createFg("VIEW-REOPEN");
        await seedRow(fg.id, 3, 2026, 10);
        await finalize({ month: 3, year: 2026 }, ACTOR);
        await prisma.finishGood.update({ where: { id: fg.id }, data: { status: "PENDING" } });
        await unfinalize({ month: 3, year: 2026 }, ACTOR);
        expect((await get(listQuery(fg.code))).total).toBe(0);
    });
});
```

- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement read path** in `forecast.read.shared.ts`:

Add after `forecastStatusSql`:

```ts
/** FG ids frozen into the anchor month for this tab; empty when the month is not frozen. */
const loadFrozenFgIds = async (db: ForecastReadDb, month: number, year: number, isOthers: boolean): Promise<string[]> => {
    const rows = await db.$queryRaw<Array<{ fg_id: string }>>`
        SELECT fg_id FROM "forecasts"
        WHERE month = ${month} AND year = ${year}
          AND status = 'FINALIZED' AND is_others_snapshot = ${isOthers}
    `;
    return rows.map((row) => row.fg_id);
};

const membershipSql = (frozenFgIds: string[], isOthers: boolean): Prisma.Sql =>
    frozenFgIds.length > 0
        ? Prisma.sql`"fg"."id" IN (${Prisma.join(frozenFgIds)})`
        : Prisma.sql`"fg"."deleted_at" IS NULL AND "fg"."is_others" = ${isOthers} AND "fg"."status" IN ('ACTIVE', 'FAVOURITE')`;
```

In `getForecast`, after computing `isOthers`:

```ts
    const frozenFgIds = await loadFrozenFgIds(db, anchorMonth, anchorYear, isOthers);
    const membership = membershipSql(frozenFgIds, isOthers);
    const fgWhere: Prisma.FinishGoodWhereInput = frozenFgIds.length > 0
        ? { id: { in: frozenFgIds }, ...searchWhere(query) }
        : buildFGSearchWhere(query);
```

Split `buildFGSearchWhere` so the search `OR` is reusable:

```ts
const searchWhere = (query: QueryForecastDTO): Prisma.FinishGoodWhereInput =>
    query.search
        ? { OR: [
            { name: { contains: query.search, mode: "insensitive" as const } },
            { code: { startsWith: query.search, mode: "insensitive" as const } },
        ] }
        : {};

const buildFGSearchWhere = (query: QueryForecastDTO): Prisma.FinishGoodWhereInput => ({
    deleted_at: null,
    is_others: query.is_others ?? false,
    status: { in: [...FORECAST_ELIGIBLE_FG_STATUSES] },
    ...searchWhere(query),
});
```

In all three page queries replace the three lines

```sql
              AND "fg"."deleted_at" IS NULL
              AND "fg"."is_others" = ${isOthers}
              AND "fg"."status" IN ('ACTIVE', 'FAVOURITE')
```

with `AND ${membership}` (the third query starts `WHERE ${membership}` instead of `WHERE "fg"."deleted_at" IS NULL`).

`period_finalized` query: replace the Others filter line with

```sql
          AND (${isOthers} = FALSE OR (
                (f.status = 'FINALIZED' AND COALESCE(f.is_others_snapshot, fg.is_others) = TRUE)
                OR (f.status <> 'FINALIZED' AND fg.is_others = TRUE AND fg.deleted_at IS NULL AND fg.status IN ('ACTIVE', 'FAVOURITE'))))
```

`getForecastDetail`: replace the `findFirst` with:

```ts
    const frozenRow = await db.forecast.findFirst({
        where: { month, year, status: "FINALIZED", is_others_snapshot: false, fg: { slug: fgSlug } },
        select: { fg_id: true },
    });
    const fg = await db.finishGood.findFirst({
        where: frozenRow
            ? { id: frozenRow.fg_id }
            : { slug: fgSlug, deleted_at: null, is_others: false, status: { in: [...FORECAST_ELIGIBLE_FG_STATUSES] } },
        select: { ...FG_SELECT },
    });
```

- [ ] **Step 4: Mapper safety snapshot** (`forecast.mapper.utils.ts`), add after `hasPercentageSnapshot`:

```ts
    const finalizedSafetySnapshot = anchorForecast?.status === "FINALIZED" &&
        anchorForecast.safety_percentage_snapshot != null
        ? Number(anchorForecast.safety_percentage_snapshot)
        : null;
```

and replace the `safety_percentage` property with:

```ts
        safety_percentage: hasPercentageSnapshot
            ? Number(anchorForecast?.safety_percentage_snapshot)
            : finalizedSafetySnapshot ?? Number(fg.forecast_param?.safety_percentage ?? 0),
```

- [ ] **Step 5: Run freeze + forecast suites → PASS.** Update pre-existing tests only where a FINALIZED fixture previously expected live exclusion (record in commit body).
- [ ] **Step 6: Commit** `feat(forecast): serve finalized period membership and safety from snapshot`

---

### Task 7: FG hard delete skips FINALIZED forecasts (backend)

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`

**Files:**
- Modify: `apps/api/src/modules/application/inventory/fg/fg.service.ts` (`clean`)
- Modify: `apps/api/src/modules/application/inventory/fg/fg.controller.ts` (`cleanHandler`)
- Test: `apps/api/src/test/inventory/fg/fg.clean.references.test.ts`

**Verification:** `NODE_ENV=test bun test --serial src/test/inventory/fg/` → pass.

- [ ] **Step 1: Failing test** (append to `fg.clean.references.test.ts`; extend `cleanup()` with `await prisma.forecast.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });` as its first line):

```ts
describe("FG clean preserves finalized forecasts", () => {
    test("skips trashed FG with FINALIZED forecast and reports skipped_count", async () => {
        const kept = await createFixture("FINALIZED");
        const purged = await createFixture("PURGED");
        await prisma.forecast.create({
            data: {
                fg_id: kept.id, month: 1, year: 2026, status: "FINALIZED", is_others_snapshot: false,
                base_forecast: 10, final_forecast: 10,
                forecast_for: new Date(Date.UTC(2026, 0, 1)), generated_in: new Date(Date.UTC(2026, 0, 1)),
            },
        });
        await fgService.softDelete(kept.slug, ACTOR);
        await fgService.softDelete(purged.slug, ACTOR);
        const result = await fgService.clean();
        expect(result.skipped_count).toBeGreaterThanOrEqual(1);
        expect(await prisma.finishGood.findUnique({ where: { id: kept.id } })).not.toBeNull();
        expect(await prisma.forecast.count({ where: { fg_id: kept.id } })).toBe(1);
        expect(await prisma.finishGood.findUnique({ where: { id: purged.id } })).toBeNull();
    });
});
```

- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement** (`fg.service.ts`, import `type ResponseFGCleanDTO` from `./fg.schema.js`):

```ts
export const clean = async (): Promise<ResponseFGCleanDTO> => {
    const { purgedIds, skipped } = await prisma.$transaction(async (tx) => {
        const trashed = await tx.finishGood.findMany({
            where: { deleted_at: { not: null } },
            select: { id: true },
            orderBy: { id: "asc" },
        });
        if (trashed.length === 0) return { purgedIds: [], skipped: 0 };
        const trashedIds = trashed.map((fg) => fg.id);
        // Lock forecast rows so a concurrent finalize cannot slip in before the delete.
        await tx.$queryRaw`
            SELECT id FROM "forecasts" WHERE fg_id IN (${Prisma.join(trashedIds)})
            ORDER BY fg_id, year, month FOR UPDATE
        `;
        const protectedRows = await tx.forecast.findMany({
            where: { fg_id: { in: trashedIds }, status: "FINALIZED" },
            select: { fg_id: true },
            distinct: ["fg_id"],
        });
        const protectedIds = new Set(protectedRows.map((row) => row.fg_id));
        const deletable = trashedIds.filter((id) => !protectedIds.has(id));
        if (deletable.length > 0) {
            await tx.finishGood.deleteMany({ where: { id: { in: deletable }, deleted_at: { not: null } } });
        }
        return { purgedIds: deletable, skipped: protectedIds.size };
    });
    for (const fgId of purgedIds) {
        void enqueueFGSheetSync({ action: "delete", fgId });
    }
    return { count: purgedIds.length, skipped_count: skipped };
};
```

Controller:

```ts
export const cleanHandler = async (c: Context) => {
    const result = await fgService.clean();
    await logActivity(c, "CLEAN", `Cleaned ${result.count} deleted FG records, skipped ${result.skipped_count} with finalized forecast`);
    return sendSuccess(c, result, 200);
};
```

Update the existing `fg.service.test.ts` clean test expectation to `{ count, skipped_count: 0 }` shape if it uses `toEqual`.

- [ ] **Step 4: Run FG suites → PASS.**
- [ ] **Step 5: Commit** `feat(inventory): keep FG with finalized forecast when cleaning trash`

---

### Task 8: Frontend clean service/hook

**REQUIRED SKILL:** `frontend-service`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`

**Files:**
- Modify: `apps/web/src/features/inventory/fg/fg.service.ts:73-75`
- Modify: `apps/web/src/features/inventory/fg/use.fg.ts:146-158`
- Test: `apps/web/src/test/inventory/fg/fg.service.test.ts`

**Verification:** `cd apps/web && bunx vitest run src/test/inventory/fg/fg.service.test.ts` → pass; `bun run typecheck`.

- [ ] **Step 1: Failing test** — replace `describe("fgService.clean")`:

```ts
describe("fgService.clean", () => {
    it("DELETEs /inventory/fg/clean and parses purge + skipped counts", async () => {
        apiFetchMock.mockResolvedValueOnce({ count: 5, skipped_count: 2 } as never);
        const res = await fgService.clean();
        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/clean", { method: "DELETE" });
        expect(res).toEqual({ count: 5, skipped_count: 2 });
    });

    it("rejects a malformed response", async () => {
        apiFetchMock.mockResolvedValueOnce({ count: 5 } as never);
        await expect(fgService.clean()).rejects.toThrow();
    });
});
```

- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement**

`fg.service.ts`:

```ts
import { ResponseFGCleanSchema, type ResponseFGCleanDTO } from "@erp/shared/inventory/fg/fg.schema";

// Permanently delete trashed FG (purge). FG with finalized forecasts are kept. Gated `inventory:fg:delete`.
export const clean = (): Promise<ResponseFGCleanDTO> =>
    apiFetch<ResponseFGCleanDTO>(`${BASE}/clean`, { method: "DELETE" })
        .then((response) => ResponseFGCleanSchema.parse(response));
```

`use.fg.ts`:

```ts
    const clean = useMutation<ResponseFGCleanDTO, ApiClientError, void>({
        mutationFn: () => fgService.clean(),
        onSuccess: (data) => {
            setNotif({
                title: "Bersihkan Trash",
                message: data.skipped_count > 0
                    ? `${data.count} produk dihapus permanen, ${data.skipped_count} dipertahankan karena memiliki forecast Finalized`
                    : `${data.count} produk dihapus permanen`,
            });
            invalidate();
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal membersihkan trash" });
        },
    });
```

(add `import type { ResponseFGCleanDTO } from "@erp/shared/inventory/fg/fg.schema";`)

- [ ] **Step 4: Run → PASS**; `cd apps/web && bun run typecheck && bun run test:logic -- src/test/inventory/fg`.
- [ ] **Step 5: Commit** `feat(web): show FG kept by finalized forecast when cleaning trash`

---

### Task 9: Docs, changelog, regression gates, review

**REQUIRED SKILL:** `backend-security-review`, `backend-code-review`, `frontend-code-review`, `verification-before-completion`

**Files:**
- Modify: `apps/api/docs/application/forecast/README.md` (sections "Finalized periods…", "Finalize snapshot capture…", "Unfinalize")
- Modify: `apps/api/docs/application/forecast/others/README.md`
- Modify: `apps/api/docs/application/inventory/fg/frontend-integration.md` (clean response)
- Modify: `CHANGELOG.md` (remove stale archive/period-gate entries; add freeze entries)
- Modify: `apps/web/src/features/forecast/components/finalize-dialog.tsx:51` text: `Lock forecast M1 DRAFT/ADJUSTED. FG, Need Produce dan %Safety periode ini dibekukan; M2+ tetap mengikuti run berikutnya.`

**Verification:**
- `cd apps/api && bun run gate` → pass
- `cd apps/api && NODE_ENV=test bun test --serial src/test/forecast/ src/test/inventory/fg/` → pass
- `cd apps/api && NODE_ENV=test bun test --serial src/test/migration/forecast-finalized-freeze.test.ts` → pass
- `cd packages/shared && bun test` → pass
- `cd apps/web && bun run gate && bun run test:logic` → pass
- `git diff --check` → clean

- [ ] **Step 1:** Write docs (semantics from spec sections 1–6; note M2–Mn live, stock/issuance assumed immutable until Inventory Transaction module).
- [ ] **Step 2:** Changelog — replace the two stale "immutable period archives"/"Shared period gates" bullets with:
  - `Finalize Forecast FG freezes the period membership (including FGs later discontinued, deleted or moved between General/Others), M1 values, Need Produce and %Safety for all models; new FGs and reruns cannot add M1 rows to a finalized month. Unfinalize reopens to live behavior.`
  - `Cleaning FG trash keeps FGs that own finalized forecasts and reports the skipped count.`
- [ ] **Step 3:** Run gates above; record results in `docs/superpowers/reviews/2026-10-07-forecast-finalized-freeze-verification.md` (commands, exit codes, test counts, DB target).
- [ ] **Step 4:** Security review (raw SQL params, lock ordering, no permission change) and code review; fix findings.
- [ ] **Step 5: Commit** `docs(forecast): document finalized period freeze`

---

## Self-review

- Spec coverage: §1 → T1; §2 → T3/T5; §3 → T4; §4 → T4; §5 → T6; §6 → T2/T7/T8; docs → T9. ✔
- Types: `findFrozenMonths`, `lockForecastMonthsShared`, `lockForecastMonthsExclusive`, `ResponseFGCleanDTO` used consistently. ✔
- Every code task lists REQUIRED SKILL and verification. ✔
