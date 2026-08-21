# Forecast Bulk Reset Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a user multi-select FG rows in the forecast table and reset their
forecast + safety-stock data for the active period forward in one action, and
retrofit the same "no past periods, no FINALIZED rows" guard onto the two
existing reset paths that currently lack it.

**Architecture:** One shared `resettablePeriod(month, year)` Prisma where-clause
helper in `forecast.service.ts`, applied by three functions (`resetByFg`,
`deleteByPeriod`, new `bulkReset`). One new shared schema pair
(`RequestForecastBulkResetSchema`) plus an extra field on the existing
`ResponseForecastResetSchema`. FE adds row-selection state to the existing
`DataTable` (already supports it), a selection-bar bulk-action button matching
the established pattern in `inventory/rm` and `inventory/fg` list pages, and a
new confirm dialog mirroring the existing `ResetConfirmDialog`.

**Tech Stack:** Hono + Prisma 7 + Bun (`apps/api`), TanStack Start + React 19 +
TanStack Query/Table + react-hook-form (`apps/web`), Zod contract in
`packages/shared`.

> **Historical plan notice (reconciled 2026-07-30):** Preserve the task body
> as implementation history. The Final Execution Reconciliation addendum at
> the end is authoritative. Do not copy old `fg_id`/`fg_ids`, dedicated bulk
> DTO, no-raw-SQL, or controller-only logging snippets into current code.

---

## Global Constraints

- **Branch:** stay on `feature/fg-forecasting` (already active; this is an
  addition to the same in-flight forecast feature, PR #7 still open).
- **Contract-First fork point:** Task 1 (shared schema) is the only real fork
  point. Once it's committed, **BE Track (Tasks 2-6) and FE Track (Tasks 7-11)
  run in parallel** — FE only imports from `@erp/shared`, never waits on the
  BE service/route/controller tasks. Task numbers after the fork are
  sequential _within_ their track for readability, not a global chain.
- **SOP gate rules carried from the spec's compliance tables:**
  - Every BE mutation handler calls `logActivity` (R002).
  - ≥2 DB mutations in one function → `prisma.$transaction` — **the
    interactive `async (tx) => {...}` form**, not the array form, for
    `bulkReset` specifically (see Task 3 — the array form has no ordering
    guarantee for "read the resettable set, then delete it") (R003).
  - No new column/index — reuses `Forecast`'s existing
    `@@unique([fg_id,month,year])` + `@@index([status,year,month])`.
  - No raw SQL introduced — Prisma fluent API only.
  - FE: every `useMutation` has an explicit `<ResponseDTO, ApiClientError, RequestDTO>`
    generic (F004); mutation hooks are named `useAction*`/`useForm*` (F002); no
    local schema mirror — DTOs imported from `@erp/shared` (F005, BLOCKING).
- **No BullMQ/queue** — confirmed with the user: 500 FGs × ≤12-month horizon is
  a bounded, sub-second `deleteMany`, not import-pipeline scale.
- Full spec: `docs/superpowers/specs/2026-07-28-forecast-bulk-reset-design.md`.

---

## File Structure

| File                                                                      | Change                                                                                                                |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `packages/shared/src/forecast/forecast.schema.ts`                         | Add `RequestForecastBulkResetSchema`; add `skipped_count` to `ResponseForecastResetSchema`                            |
| `packages/shared/src/forecast/forecast.schema.test.ts`                    | New tests for the bulk schema; update the existing reset-schema happy-path test                                       |
| `apps/api/src/modules/application/forecast/forecast.service.ts`           | Add `resettablePeriod()`; fix `resetByFg`/`deleteByPeriod`; add `bulkReset()`                                         |
| `apps/api/src/test/forecast/forecast.service.test.ts`                     | Scope-boundary tests for all three functions                                                                          |
| `apps/api/src/modules/application/forecast/forecast.controller.ts`        | Fix `resetHandler`; add `bulkResetHandler`                                                                            |
| `apps/api/src/modules/application/forecast/forecast.route.ts`             | Fix `/reset/:fg_id` query validation; add `PATCH /bulk-reset`                                                         |
| `apps/api/src/test/forecast/forecast.routes.test.ts`                      | Update the "reset FG" auth-matrix entry + its 200 test; add a "bulk reset" auth-matrix entry + its own describe block |
| `apps/web/src/features/forecast/forecast.service.ts`                      | Add `bulkReset()`; update `resetByFg()` to take `month`/`year`                                                        |
| `apps/web/src/features/forecast/use.forecast.ts`                          | Add `useActionBulkResetForecast()`; update `useActionResetForecast()`'s mutation input shape                          |
| `apps/web/src/features/forecast/components/bulk-reset-confirm-dialog.tsx` | **New** — mirrors `reset-confirm-dialog.tsx` for a list of FGs                                                        |
| `apps/web/src/features/forecast/components/reset-confirm-dialog.tsx`      | Add `month`/`year` props                                                                                              |
| `apps/web/src/features/forecast/components/columns.tsx`                   | `RowActions` gains `month`/`year` props, forwards to `ResetConfirmDialog`                                             |
| `apps/web/src/features/forecast/components/index.tsx`                     | Row-selection state + selection bar wired into `DataTable`                                                            |
| `apps/web/src/test/forecast/components/forecast-list.test.tsx`            | Update the existing reset test; add bulk-select → confirm → mutate tests                                              |
| `apps/web/src/test/forecast/components/forecast-components.test.tsx`      | Update `ResetConfirmDialog` test; add `BulkResetConfirmDialog` tests                                                  |

---

### Task 1: Shared contract — bulk-reset schema + skipped_count

**REQUIRED SKILL:** `backend-schema-dto`

**Files:**

- Modify: `packages/shared/src/forecast/forecast.schema.ts`
- Modify: `packages/shared/src/forecast/forecast.schema.test.ts`

- [ ] **Step 1: Write the failing tests**

Add to `packages/shared/src/forecast/forecast.schema.test.ts`, right after the
existing `ResponseForecastResetSchema` test block (the one starting at line
170, `test("ResponseForecastResetSchema validates both counts", ...)`):

```ts
import {
  RequestForecastSchema,
  QueryForecastSchema,
  ParamForecastSchema,
  ResponseForecastSchema,
  RequestForecastSettingSchema,
  ResponseForecastSettingSchema,
  ResponseForecastRunSchema,
  ResponseForecastMutationSchema,
  ResponseForecastCountSchema,
  ResponseForecastResetSchema,
  RequestForecastBulkResetSchema,
} from "./forecast.schema.ts";
```

(add `RequestForecastBulkResetSchema` to the existing import block at the top
of the file — don't duplicate the whole import, just add the one name.)

Replace the existing test:

```ts
test("ResponseForecastResetSchema validates both counts", () => {
  expect(
    ResponseForecastResetSchema.parse({ forecast: 1, safety_stock: 2 })
      .safety_stock,
  ).toBe(2);
  expect(() => ResponseForecastResetSchema.parse({ forecast: 1 })).toThrow();
});
```

with:

```ts
test("ResponseForecastResetSchema validates counts + skipped_count", () => {
  const parsed = ResponseForecastResetSchema.parse({
    forecast: 1,
    safety_stock: 2,
    skipped_count: 0,
  });
  expect(parsed.safety_stock).toBe(2);
  expect(parsed.skipped_count).toBe(0);
  expect(() =>
    ResponseForecastResetSchema.parse({ forecast: 1, safety_stock: 2 }),
  ).toThrow();
});

describe("RequestForecastBulkResetSchema", () => {
  test("accepts a valid fg_ids array with month/year", () => {
    const parsed = RequestForecastBulkResetSchema.parse({
      fg_ids: [UUID, "22222222-2222-4222-8222-222222222222"],
      month: 1,
      year: 2026,
    });
    expect(parsed.fg_ids.length).toBe(2);
    expect(parsed.month).toBe(1);
  });

  test("rejects an empty fg_ids array", () => {
    expect(() =>
      RequestForecastBulkResetSchema.parse({
        fg_ids: [],
        month: 1,
        year: 2026,
      }),
    ).toThrow();
  });

  test("rejects more than 500 fg_ids", () => {
    const fg_ids = Array.from({ length: 501 }, () => UUID);
    expect(() =>
      RequestForecastBulkResetSchema.parse({ fg_ids, month: 1, year: 2026 }),
    ).toThrow();
  });

  test("rejects a non-uuid entry", () => {
    expect(() =>
      RequestForecastBulkResetSchema.parse({
        fg_ids: ["not-a-uuid"],
        month: 1,
        year: 2026,
      }),
    ).toThrow();
  });

  test("rejects month out of range", () => {
    expect(() =>
      RequestForecastBulkResetSchema.parse({
        fg_ids: [UUID],
        month: 13,
        year: 2026,
      }),
    ).toThrow();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd packages/shared && bun test src/forecast/forecast.schema.test.ts`
Expected: FAIL — `RequestForecastBulkResetSchema` is not exported yet, and the
existing reset-schema test now expects `skipped_count` which doesn't exist.

- [ ] **Step 3: Implement the schema changes**

In `packages/shared/src/forecast/forecast.schema.ts`, find:

```ts
export const ResponseForecastResetSchema = z.object({
  forecast: z.number().int().nonnegative(),
  safety_stock: z.number().int().nonnegative(),
});
export type ResponseForecastResetDTO = z.infer<
  typeof ResponseForecastResetSchema
>;
```

Replace with:

```ts
export const ResponseForecastResetSchema = z.object({
  forecast: z.number().int().nonnegative(),
  safety_stock: z.number().int().nonnegative(),
  skipped_count: z.number().int().nonnegative(),
});
export type ResponseForecastResetDTO = z.infer<
  typeof ResponseForecastResetSchema
>;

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

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd packages/shared && bun test src/forecast/forecast.schema.test.ts`
Expected: PASS, all tests green.

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/forecast/forecast.schema.ts packages/shared/src/forecast/forecast.schema.test.ts
git commit -m "feat(forecast): add bulk-reset schema, skipped_count on reset response"
```

---

# BE Track (parallel to FE track from Task 1's commit onward)

### Task 2: Harden `resetByFg` and `deleteByPeriod` with the shared period/status guard

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`

**Files:**

- Modify: `apps/api/src/modules/application/forecast/forecast.service.ts:776-798`
- Modify: `apps/api/src/test/forecast/forecast.service.test.ts`

- [ ] **Step 1: Write the failing tests**

In `apps/api/src/test/forecast/forecast.service.test.ts`, replace the existing
`describe("forecast.service.deleteByPeriod", ...)` block (lines 368-434) with:

```ts
describe("forecast.service.deleteByPeriod", () => {
  test("deletes Forecast and FGSafetyStock rows atomically for a period", async () => {
    const fg = await createFg("DEL-PERIOD");
    await prisma.forecast.create({
      data: {
        fg_id: fg.id,
        month: 1,
        year: 2026,
        base_forecast: 10,
        final_forecast: 10,
        forecast_for: forecastFor(2026, 1),
        generated_in: new Date(),
      },
    });
    await prisma.fGSafetyStock.create({
      data: {
        fg_id: fg.id,
        month: 1,
        year: 2026,
        mean_absolute_error: 1,
        safety_stock_quantity: 1,
        safety_stock_ratio: 1,
        z_value_used: 1.65,
      },
    });

    const result = await deleteByPeriod({ month: 1, year: 2026 }, ACTOR);

    expect(result.skipped_count).toBe(0);
    expect(
      await prisma.forecast.count({
        where: { fg_id: fg.id, month: 1, year: 2026 },
      }),
    ).toBe(0);
    expect(
      await prisma.fGSafetyStock.count({
        where: { fg_id: fg.id, month: 1, year: 2026 },
      }),
    ).toBe(0);
  });

  test("does not delete a FINALIZED row for the same period", async () => {
    const fg = await createFg("DEL-FINAL");
    await prisma.forecast.create({
      data: {
        fg_id: fg.id,
        month: 3,
        year: 2026,
        status: "FINALIZED",
        base_forecast: 10,
        final_forecast: 10,
        forecast_for: forecastFor(2026, 3),
        generated_in: new Date(),
      },
    });

    const result = await deleteByPeriod({ month: 3, year: 2026 }, ACTOR);

    expect(result.forecast).toBe(0);
    expect(result.skipped_count).toBe(1);
    expect(
      await prisma.forecast.count({
        where: { fg_id: fg.id, month: 3, year: 2026 },
      }),
    ).toBe(1);
  });

  test("rolls back Forecast deletion when FGSafetyStock deletion fails", async () => {
    const fg = await createFg("ROLLBACK");
    await prisma.forecast.create({
      data: {
        fg_id: fg.id,
        month: 2,
        year: 2026,
        base_forecast: 10,
        final_forecast: 10,
        forecast_for: forecastFor(2026, 2),
        generated_in: new Date(),
      },
    });
    await prisma.fGSafetyStock.create({
      data: {
        fg_id: fg.id,
        month: 2,
        year: 2026,
        mean_absolute_error: 1,
        safety_stock_quantity: 1,
        safety_stock_ratio: 1,
        z_value_used: 1.65,
      },
    });

    try {
      await cleanupDeleteRollbackTrigger();
      await prisma.$executeRaw`
                CREATE FUNCTION test_block_forecast_safety_delete()
                RETURNS trigger LANGUAGE plpgsql AS $$
                BEGIN
                    IF EXISTS (
                        SELECT 1 FROM "finish_goods"
                        WHERE id = OLD.fg_id AND code LIKE 'FC-SVC-ROLLBACK%'
                    ) THEN
                        RAISE EXCEPTION 'blocked test safety-stock delete';
                    END IF;
                    RETURN OLD;
                END;
                $$
            `;
      await prisma.$executeRaw`
                CREATE TRIGGER test_block_forecast_safety_delete
                BEFORE DELETE ON "fg_safety_stocks"
                FOR EACH ROW EXECUTE FUNCTION test_block_forecast_safety_delete()
            `;

      await expect(
        deleteByPeriod({ month: 2, year: 2026 }, ACTOR),
      ).rejects.toThrow("blocked test safety-stock delete");
      expect(
        await prisma.forecast.count({
          where: { fg_id: fg.id, month: 2, year: 2026 },
        }),
      ).toBe(1);
      expect(
        await prisma.fGSafetyStock.count({
          where: { fg_id: fg.id, month: 2, year: 2026 },
        }),
      ).toBe(1);
    } finally {
      await cleanupDeleteRollbackTrigger();
    }
  });
});
```

Replace the existing `describe("forecast.service.resetByFg", ...)` block
(lines 457-477) with:

```ts
describe("forecast.service.resetByFg", () => {
  test("deletes forecast + safety stock rows for the active period forward", async () => {
    const fg = await createFg("RST1");
    await prisma.forecast.create({
      data: {
        fg_id: fg.id,
        month: 6,
        year: 2026,
        base_forecast: 1,
        final_forecast: 1,
        forecast_for: forecastFor(2026, 6),
        generated_in: new Date(),
      },
    });
    await prisma.fGSafetyStock.create({
      data: {
        fg_id: fg.id,
        month: 6,
        year: 2026,
        mean_absolute_error: 0,
        safety_stock_quantity: 0,
        safety_stock_ratio: 0,
        z_value_used: 1.65,
      },
    });

    const result = await resetByFg(fg.id, 6, 2026, ACTOR);
    expect(result).toEqual({ forecast: 1, safety_stock: 1, skipped_count: 0 });
    expect(await prisma.forecast.count({ where: { fg_id: fg.id } })).toBe(0);
  });

  test("does not delete a past period relative to the given active month/year", async () => {
    const fg = await createFg("RST-PAST");
    await prisma.forecast.create({
      data: {
        fg_id: fg.id,
        month: 1,
        year: 2026,
        base_forecast: 1,
        final_forecast: 1,
        forecast_for: forecastFor(2026, 1),
        generated_in: new Date(),
      },
    });

    const result = await resetByFg(fg.id, 6, 2026, ACTOR);
    expect(result.forecast).toBe(0);
    expect(
      await prisma.forecast.count({
        where: { fg_id: fg.id, month: 1, year: 2026 },
      }),
    ).toBe(1);
  });

  test("does not delete a FINALIZED row even if it's the active period", async () => {
    const fg = await createFg("RST-FINAL");
    await prisma.forecast.create({
      data: {
        fg_id: fg.id,
        month: 6,
        year: 2026,
        status: "FINALIZED",
        base_forecast: 1,
        final_forecast: 1,
        forecast_for: forecastFor(2026, 6),
        generated_in: new Date(),
      },
    });

    const result = await resetByFg(fg.id, 6, 2026, ACTOR);
    expect(result.forecast).toBe(0);
    expect(result.skipped_count).toBe(1);
    expect(await prisma.forecast.count({ where: { fg_id: fg.id } })).toBe(1);
  });

  test("deletes a future period relative to the given active month/year", async () => {
    const fg = await createFg("RST-FUTURE");
    await prisma.forecast.create({
      data: {
        fg_id: fg.id,
        month: 1,
        year: 2027,
        base_forecast: 1,
        final_forecast: 1,
        forecast_for: forecastFor(2027, 1),
        generated_in: new Date(),
      },
    });

    const result = await resetByFg(fg.id, 6, 2026, ACTOR);
    expect(result.forecast).toBe(1);
    expect(await prisma.forecast.count({ where: { fg_id: fg.id } })).toBe(0);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd apps/api && bun test src/test/forecast/forecast.service.test.ts -t "resetByFg|deleteByPeriod"`
Expected: FAIL — `resetByFg` still takes `(fg_id, actorEmail)`, only 2 args;
`skipped_count` doesn't exist on the return value yet; the FINALIZED/past-period
rows are still being deleted today.

- [ ] **Step 3: Implement the service changes**

In `apps/api/src/modules/application/forecast/forecast.service.ts`, replace
lines 776-798 (`export const deleteByPeriod` through the end of
`export const resetByFg`) with:

```ts
const resettablePeriod = (
  month: number,
  year: number,
): Prisma.ForecastWhereInput => ({
  status: { not: "FINALIZED" },
  OR: [{ year: { gt: year } }, { year, month: { gte: month } }],
});

export const deleteByPeriod = async (
  data: Required<Pick<QueryForecastDTO, "month" | "year">>,
  actorEmail: string,
): Promise<ResponseForecastResetDTO> => {
  const month = Number(data.month);
  const year = Number(data.year);
  const where: Prisma.ForecastWhereInput = {
    month,
    year,
    status: { not: "FINALIZED" },
  };
  const total = await prisma.forecast.count({ where: { month, year } });
  const resettable = await prisma.forecast.count({ where });
  const [forecastResult, safetyStockResult] = await prisma.$transaction([
    prisma.forecast.deleteMany({ where }),
    prisma.fGSafetyStock.deleteMany({ where }),
  ]);
  return {
    forecast: forecastResult.count,
    safety_stock: safetyStockResult.count,
    skipped_count: total - resettable,
  };
};

export const resetByFg = async (
  fg_id: string,
  month: number,
  year: number,
  actorEmail: string,
): Promise<ResponseForecastResetDTO> => {
  const where: Prisma.ForecastWhereInput = {
    fg_id,
    ...resettablePeriod(month, year),
  };
  const total = await prisma.forecast.count({ where: { fg_id } });
  const resettable = await prisma.forecast.count({ where });
  const [forecastResult, safetyStockResult] = await prisma.$transaction([
    prisma.forecast.deleteMany({ where }),
    prisma.fGSafetyStock.deleteMany({ where }),
  ]);
  return {
    forecast: forecastResult.count,
    safety_stock: safetyStockResult.count,
    skipped_count: total - resettable,
  };
};
```

`actorEmail` stays an unused parameter on both functions for now — it's kept
for signature parity with every other mutation in this file (all take
`actorEmail` even where the current write doesn't set `updated_by`, matching
`deleteByPeriod`'s pre-existing behavior). Do not remove it; the controller
already passes it.

> **Superseded 2026-07-29:** a `backend-code-review` pass flagged this as a
> dead parameter (the parity argument above doesn't hold — every _other_
> mutation in this file writes `actorEmail` to `updated_by`; these two never
> did). `actorEmail` was removed from both signatures and from the two
> controller call sites in commit `ba6f0f5`. See
> `docs/superpowers/specs/2026-07-28-forecast-bulk-reset-design.md`'s
> matching addendum. Treat the snippet above as historical only.

Note: `deleteByPeriod`'s `skipped_count` counts _all_ FINALIZED rows for that
period (there's no `fg_ids` filter to subtract against, unlike `resetByFg`/
`bulkReset` where `skipped_count` is relative to a requested set of FGs) — this
is `total - resettable` for the whole period, which is the meaningful number
for that endpoint's caller.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd apps/api && bun test src/test/forecast/forecast.service.test.ts -t "resetByFg|deleteByPeriod"`
Expected: PASS, all tests green.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/forecast/forecast.service.ts apps/api/src/test/forecast/forecast.service.test.ts
git commit -m "fix(forecast): resetByFg/deleteByPeriod never touch past or FINALIZED periods"
```

---

### Task 3: Implement `bulkReset` service function

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`

**Files:**

- Modify: `apps/api/src/modules/application/forecast/forecast.service.ts`
- Modify: `apps/api/src/test/forecast/forecast.service.test.ts`

- [ ] **Step 1: Write the failing tests**

Add to `apps/api/src/test/forecast/forecast.service.test.ts`, after the
`resetByFg` describe block from Task 2:

```ts
describe("forecast.service.bulkReset", () => {
  test("deletes resettable rows across multiple FGs and reports skipped_count", async () => {
    const fg1 = await createFg("BULK1");
    const fg2 = await createFg("BULK2");
    const fg3 = await createFg("BULK3");
    await prisma.forecast.create({
      data: {
        fg_id: fg1.id,
        month: 6,
        year: 2026,
        base_forecast: 1,
        final_forecast: 1,
        forecast_for: forecastFor(2026, 6),
        generated_in: new Date(),
      },
    });
    await prisma.forecast.create({
      data: {
        fg_id: fg2.id,
        month: 6,
        year: 2026,
        status: "FINALIZED",
        base_forecast: 1,
        final_forecast: 1,
        forecast_for: forecastFor(2026, 6),
        generated_in: new Date(),
      },
    });
    await prisma.forecast.create({
      data: {
        fg_id: fg3.id,
        month: 1,
        year: 2026,
        base_forecast: 1,
        final_forecast: 1,
        forecast_for: forecastFor(2026, 1),
        generated_in: new Date(),
      },
    });

    const result = await bulkReset([fg1.id, fg2.id, fg3.id], 6, 2026);

    expect(result.forecast).toBe(1);
    expect(result.skipped_count).toBe(2);
    expect(await prisma.forecast.count({ where: { fg_id: fg1.id } })).toBe(0);
    expect(await prisma.forecast.count({ where: { fg_id: fg2.id } })).toBe(1);
    expect(await prisma.forecast.count({ where: { fg_id: fg3.id } })).toBe(1);
  });

  test("deletes matching FGSafetyStock rows alongside Forecast", async () => {
    const fg1 = await createFg("BULKSS1");
    await prisma.forecast.create({
      data: {
        fg_id: fg1.id,
        month: 4,
        year: 2026,
        base_forecast: 1,
        final_forecast: 1,
        forecast_for: forecastFor(2026, 4),
        generated_in: new Date(),
      },
    });
    await prisma.fGSafetyStock.create({
      data: {
        fg_id: fg1.id,
        month: 4,
        year: 2026,
        mean_absolute_error: 0,
        safety_stock_quantity: 0,
        safety_stock_ratio: 0,
        z_value_used: 1.65,
      },
    });

    const result = await bulkReset([fg1.id], 4, 2026);
    expect(result.safety_stock).toBe(1);
    expect(await prisma.fGSafetyStock.count({ where: { fg_id: fg1.id } })).toBe(
      0,
    );
  });

  test("skipped_count is 0 when every FG is resettable", async () => {
    const fg1 = await createFg("BULKOK1");
    const fg2 = await createFg("BULKOK2");
    for (const fg of [fg1, fg2]) {
      await prisma.forecast.create({
        data: {
          fg_id: fg.id,
          month: 8,
          year: 2026,
          base_forecast: 1,
          final_forecast: 1,
          forecast_for: forecastFor(2026, 8),
          generated_in: new Date(),
        },
      });
    }

    const result = await bulkReset([fg1.id, fg2.id], 8, 2026);
    expect(result.skipped_count).toBe(0);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd apps/api && bun test src/test/forecast/forecast.service.test.ts -t "bulkReset"`
Expected: FAIL with "bulkReset is not defined" (not yet imported/exported).

Also add `bulkReset` to the import list at the top of the test file:

```ts
import {
  run,
  get,
  detail,
  updateManual,
  upsertSafetyRatio,
  finalize,
  deleteByPeriod,
  resetByFg,
  bulkReset,
  updateSetting,
  getSettingResponse,
} from "../../modules/application/forecast/forecast.service.js";
```

- [ ] **Step 3: Implement `bulkReset`**

In `apps/api/src/modules/application/forecast/forecast.service.ts`, add after
`resetByFg` (which Task 2 just placed above `getSettingResponse`):

```ts
export const bulkReset = async (
  fg_ids: string[],
  month: number,
  year: number,
): Promise<ResponseForecastResetDTO> => {
  return prisma.$transaction(async (tx) => {
    const where: Prisma.ForecastWhereInput = {
      fg_id: { in: fg_ids },
      ...resettablePeriod(month, year),
    };
    // Read the resettable set BEFORE deleting — deleteMany's return is only
    // a row count, not which fg_ids it touched, so skipped_count needs this
    // pre-read to diff against fg_ids.length. Must run inside this same
    // interactive transaction so nothing else can mutate the rows in between.
    const touched = await tx.forecast.findMany({
      where,
      select: { fg_id: true },
      distinct: ["fg_id"],
    });
    const forecastResult = await tx.forecast.deleteMany({ where });
    const safetyStockResult = await tx.fGSafetyStock.deleteMany({ where });
    return {
      forecast: forecastResult.count,
      safety_stock: safetyStockResult.count,
      skipped_count: fg_ids.length - touched.length,
    };
  });
};
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd apps/api && bun test src/test/forecast/forecast.service.test.ts -t "bulkReset"`
Expected: PASS, all tests green.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/application/forecast/forecast.service.ts apps/api/src/test/forecast/forecast.service.test.ts
git commit -m "feat(forecast): add bulkReset service — multi-FG reset scoped to active period forward"
```

---

### Task 4: Route + controller — `/bulk-reset` endpoint, fix `/reset/:fg_id`

**REQUIRED SKILL:** `backend-controller-routes`

**Files:**

- Modify: `apps/api/src/modules/application/forecast/forecast.controller.ts:87-109`
- Modify: `apps/api/src/modules/application/forecast/forecast.route.ts`

- [ ] **Step 1: Implement the controller changes**

In `apps/api/src/modules/application/forecast/forecast.controller.ts`, add
`RequestForecastBulkResetDTO` to the type-only import block at the top of the
file (find the existing `import type { ... } from "./forecast.schema.js";` and
add the name to it).

Replace `resetHandler` (lines 99-109):

```ts
export const resetHandler = async (c: Context) => {
  const { fg_id } = getValidated<ParamForecastDTO>(c, "param");
  const { month, year } = getValidated<
    Required<Pick<QueryForecastDTO, "month" | "year">>
  >(c, "query");
  const actorEmail = (c.get("user") as RequestUser).email;
  const result = await forecastService.resetByFg(
    fg_id,
    Number(month),
    Number(year),
    actorEmail,
  );
  await logActivity(
    c,
    "DELETE",
    `Forecast Reset FG: ${fg_id} — ${result.forecast} forecast, ${result.safety_stock} safety stock removed, ${result.skipped_count} dilewati`,
  );
  return sendSuccess(c, result, 200);
};

export const bulkResetHandler = async (c: Context) => {
  const body = getValidated<RequestForecastBulkResetDTO>(c, "json");
  const actorEmail = (c.get("user") as RequestUser).email;
  void actorEmail; // bulkReset doesn't set updated_by (rows are deleted, not written) — kept for logActivity's actor context only.
  const result = await forecastService.bulkReset(
    body.fg_ids,
    Number(body.month),
    Number(body.year),
  );
  await logActivity(
    c,
    "DELETE",
    `Forecast Bulk Reset: ${body.fg_ids.length} FG diminta, ${result.forecast} forecast + ${result.safety_stock} safety-stock terhapus, ${result.skipped_count} dilewati (finalized)`,
  );
  return sendSuccess(c, result, 200);
};
```

- [ ] **Step 2: Implement the route changes**

In `apps/api/src/modules/application/forecast/forecast.route.ts`, add
`RequestForecastBulkResetSchema` to the existing import from
`@erp/shared/forecast/forecast.schema`, and add `bulkResetHandler` to the
import from `./forecast.controller.js`.

Replace:

```ts
forecastRoute.delete(
  "/reset/:fg_id",
  requirePerm("forecast:adjust"),
  validate("param", ParamForecastSchema),
  resetHandler,
);
```

with:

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

`/bulk-reset` is placed before `/reset/:fg_id` — both are static-enough paths
(no `:param` collision risk with each other), but keeping the new static route
grouped with the other static paths at the top of the file, before any
`:fg_id`-parameterized route, follows the file's existing "static paths MUST
come before /:fg_id" comment convention.

- [ ] **Step 3: Verify types compile**

Run: `cd apps/api && bunx tsc --noEmit`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add apps/api/src/modules/application/forecast/forecast.controller.ts apps/api/src/modules/application/forecast/forecast.route.ts
git commit -m "feat(forecast): wire bulk-reset route/controller, require month/year on reset/:fg_id"
```

---

### Task 5: BE integration tests — auth matrix + happy/error paths

**REQUIRED SKILL:** `backend-testing`

**Files:**

- Modify: `apps/api/src/test/forecast/forecast.routes.test.ts`

- [ ] **Step 1: Write the failing tests**

In `apps/api/src/test/forecast/forecast.routes.test.ts`, update the
`endpointAuthCases` array (line 30-41): replace the "reset FG" entry and add a
"bulk reset" entry right after it:

```ts
const endpointAuthCases = [
  {
    name: "run",
    path: "/api/app/forecast/run",
    method: "POST" as const,
    body: { start_month: 1, start_year: 2026 },
    deniedToken: () => readToken,
  },
  {
    name: "list",
    path: "/api/app/forecast",
    method: "GET" as const,
    deniedToken: () => noPermToken,
  },
  {
    name: "detail",
    path: "/api/app/forecast/11111111-1111-4111-8111-111111111111?month=1&year=2026",
    method: "GET" as const,
    deniedToken: () => runToken,
  },
  {
    name: "manual update",
    path: "/api/app/forecast/manual-update",
    method: "PATCH" as const,
    body: {
      fg_id: "11111111-1111-4111-8111-111111111111",
      month: 1,
      year: 2026,
      additional_ratio: 5,
    },
    deniedToken: () => readToken,
  },
  {
    name: "safety ratio",
    path: "/api/app/forecast/safety-ratio",
    method: "PATCH" as const,
    body: {
      fg_id: "11111111-1111-4111-8111-111111111111",
      month: 1,
      year: 2026,
      add_ss_ratio: 5,
    },
    deniedToken: () => readToken,
  },
  {
    name: "finalize",
    path: "/api/app/forecast/finalize",
    method: "PATCH" as const,
    body: { month: 1, year: 2026 },
    deniedToken: () => readToken,
  },
  {
    name: "delete period",
    path: "/api/app/forecast/period?month=1&year=2026",
    method: "DELETE" as const,
    deniedToken: () => readToken,
  },
  {
    name: "reset FG",
    path: "/api/app/forecast/reset/11111111-1111-4111-8111-111111111111?month=1&year=2026",
    method: "DELETE" as const,
    deniedToken: () => readToken,
  },
  {
    name: "bulk reset",
    path: "/api/app/forecast/bulk-reset",
    method: "PATCH" as const,
    body: {
      fg_ids: ["11111111-1111-4111-8111-111111111111"],
      month: 1,
      year: 2026,
    },
    deniedToken: () => readToken,
  },
  {
    name: "get settings",
    path: "/api/app/forecast/settings",
    method: "GET" as const,
    deniedToken: () => noPermToken,
  },
  {
    name: "update settings",
    path: "/api/app/forecast/settings",
    method: "PUT" as const,
    body: { use_lead_time: true },
    deniedToken: () => adjustToken,
  },
] as const;
```

Replace the `describe("DELETE /api/app/forecast/reset/:fg_id", ...)` block
(lines 435-462) with:

```ts
describe("DELETE /api/app/forecast/reset/:fg_id", () => {
  test("200 resets a single FG for the active period and logs DELETE", async () => {
    const fg = await seedFgWithHistory("RST");
    await app.request("/api/app/forecast/run", {
      method: "POST",
      headers: json(runToken),
      body: JSON.stringify({
        fg_id: fg.id,
        start_month: 1,
        start_year: 2026,
        horizon: 1,
      }),
    });
    const res = await app.request(
      `/api/app/forecast/reset/${fg.id}?month=1&year=2026`,
      {
        method: "DELETE",
        headers: auth(adjustToken),
      },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as unknown;
    const parsed = ResponseForecastResetSchema.safeParse(
      (body as { data: unknown }).data,
    );
    expect(parsed.success).toBe(true);
    expect(parsed.data!.forecast).toBe(1);
    expect(parsed.data!.safety_stock).toBe(1);
    expect(parsed.data!.skipped_count).toBe(0);
    const remaining = await prisma.forecast.findMany({
      where: { fg_id: fg.id },
    });
    expect(remaining.length).toBe(0);
    await assertActivity("DELETE", "Forecast Reset FG:");
  });

  test("422 when fg_id is not a uuid", async () => {
    const res = await app.request(
      `/api/app/forecast/reset/${TEST_STAFF_ID}?month=1&year=2026`,
      {
        method: "DELETE",
        headers: auth(adjustToken),
      },
    );
    expect(res.status).toBe(422);
  });

  test("422 when month/year query missing", async () => {
    const fg = await seedFgWithHistory("RST-NOQ");
    const res = await app.request(`/api/app/forecast/reset/${fg.id}`, {
      method: "DELETE",
      headers: auth(adjustToken),
    });
    expect(res.status).toBe(422);
  });
});

describe("PATCH /api/app/forecast/bulk-reset", () => {
  test("200 resets multiple FGs for the active period and logs DELETE", async () => {
    const fg1 = await seedFgWithHistory("BULK1");
    const fg2 = await seedFgWithHistory("BULK2");
    for (const fg of [fg1, fg2]) {
      await app.request("/api/app/forecast/run", {
        method: "POST",
        headers: json(runToken),
        body: JSON.stringify({
          fg_id: fg.id,
          start_month: 1,
          start_year: 2026,
          horizon: 1,
        }),
      });
    }
    const res = await app.request("/api/app/forecast/bulk-reset", {
      method: "PATCH",
      headers: json(adjustToken),
      body: JSON.stringify({ fg_ids: [fg1.id, fg2.id], month: 1, year: 2026 }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as unknown;
    const parsed = ResponseForecastResetSchema.safeParse(
      (body as { data: unknown }).data,
    );
    expect(parsed.success).toBe(true);
    expect(parsed.data!.forecast).toBe(2);
    expect(parsed.data!.skipped_count).toBe(0);
    expect(
      await prisma.forecast.count({
        where: { fg_id: { in: [fg1.id, fg2.id] } },
      }),
    ).toBe(0);
    await assertActivity("DELETE", "Forecast Bulk Reset:");
  });

  test("422 when fg_ids is empty", async () => {
    const res = await app.request("/api/app/forecast/bulk-reset", {
      method: "PATCH",
      headers: json(adjustToken),
      body: JSON.stringify({ fg_ids: [], month: 1, year: 2026 }),
    });
    expect(res.status).toBe(422);
  });

  test("422 when fg_ids exceeds 500", async () => {
    const fg_ids = Array.from(
      { length: 501 },
      () => "11111111-1111-4111-8111-111111111111",
    );
    const res = await app.request("/api/app/forecast/bulk-reset", {
      method: "PATCH",
      headers: json(adjustToken),
      body: JSON.stringify({ fg_ids, month: 1, year: 2026 }),
    });
    expect(res.status).toBe(422);
  });
});
```

This task runs after Tasks 2-4 (BE track order), which already implemented
`resetByFg`'s month/year requirement and the `/bulk-reset` route — matching
this codebase's own convention of a separate "test(forecast): route
integration" commit after the implementation commits (see `git log` on this
same module). So there is no red-bar step here: these are regression tests
for already-implemented behavior, not driving new implementation.

- [ ] **Step 2: Run tests to verify they pass**

Run: `cd apps/api && bun test src/test/forecast/forecast.routes.test.ts`
Expected: PASS, all tests green.

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/test/forecast/forecast.routes.test.ts
git commit -m "test(forecast): route coverage for bulk-reset + reset/:fg_id period requirement"
```

---

### Task 6: Backend security review gate

**REQUIRED SKILL:** `backend-security-review`

- [ ] **Step 1: Run the full BE forecast test suite**

Run: `cd apps/api && bun test src/test/forecast`
Expected: PASS, all tests green (service + route + engine).

- [ ] **Step 2: Apply the `backend-security-review` checklist**

Confirm and note in the task checkbox comment (or PR description) once verified:

- `/bulk-reset` and `/reset/:fg_id` both have explicit `requirePerm("forecast:adjust")`.
- No raw SQL introduced — `bulkReset`/`resetByFg`/`deleteByPeriod` are Prisma
  fluent API only (`deleteMany`/`findMany`/`count`), no `$queryRaw`.
- `RequestForecastBulkResetSchema` validates `fg_ids` as `z.string().uuid()`
  array — no unvalidated string concatenation into any query.
- Response DTO (`ResponseForecastResetDTO`) exposes only aggregate counts, no
  row-level data, no PII.

- [ ] **Step 3: Run the BE gate**

Run: `bunx turbo run gate --filter=@erp/api`
Expected: PASS.

---

# FE Track (parallel to BE track from Task 1's commit onward)

### Task 7: FE service — `bulkReset()`, updated `resetByFg()`

**REQUIRED SKILL:** `frontend-service`

**Files:**

- Modify: `apps/web/src/features/forecast/forecast.service.ts`

- [ ] **Step 1: Implement the service changes**

Add `RequestForecastBulkResetDTO` to the type-only import from
`@erp/shared/forecast/forecast.schema` at the top of
`apps/web/src/features/forecast/forecast.service.ts`.

Replace:

```ts
export const resetByFg = (fg_id: string): Promise<ResponseForecastResetDTO> =>
  apiFetch<ResponseForecastResetDTO>(`${BASE}/reset/${fg_id}`, {
    method: "DELETE",
  });
```

with:

```ts
export const resetByFg = (
  fg_id: string,
  params: Required<Pick<QueryForecastDTO, "month" | "year">>,
): Promise<ResponseForecastResetDTO> =>
  apiFetch<ResponseForecastResetDTO>(`${BASE}/reset/${fg_id}`, {
    method: "DELETE",
    searchParams: toParams(params),
  });

export const bulkReset = (
  body: RequestForecastBulkResetDTO,
): Promise<ResponseForecastResetDTO> =>
  apiFetch<ResponseForecastResetDTO>(`${BASE}/bulk-reset`, {
    method: "PATCH",
    json: body,
  });
```

`toParams` already exists in this file and accepts a `QueryForecastDTO`-shaped
object — `params` (just `month`/`year`) is a valid subset, no changes needed
to `toParams` itself.

- [ ] **Step 2: Verify types compile**

Run: `cd apps/web && bunx tsc --noEmit`
Expected: errors in `use.forecast.ts` and any caller of `resetByFg` (expected —
fixed in Task 8; this step is just confirming the service file itself has no
_new_ type error beyond those known downstream call sites).

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/features/forecast/forecast.service.ts
git commit -m "feat(forecast): FE service — bulkReset(), resetByFg() takes month/year"
```

---

### Task 8: FE hook — `useActionBulkResetForecast()`, updated `useActionResetForecast()`

**REQUIRED SKILL:** `frontend-query-hooks`

**Files:**

- Modify: `apps/web/src/features/forecast/use.forecast.ts:204-217`

- [ ] **Step 1: Implement the hook changes**

Add `RequestForecastBulkResetDTO` to the type-only import from
`@erp/shared/forecast/forecast.schema` at the top of
`apps/web/src/features/forecast/use.forecast.ts`.

Replace `useActionResetForecast` (lines 204-217):

```ts
export function useActionResetForecast() {
  const setNotif = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const invalidate = useInvalidateForecast();
  return useMutation<
    ResponseForecastResetDTO,
    ApiClientError,
    { fg_id: string; month: number; year: number }
  >({
    mutationKey: ["forecast", "reset"],
    mutationFn: ({ fg_id, month, year }) =>
      forecastService.resetByFg(fg_id, { month, year }),
    onSuccess: (data) => {
      setNotif({
        title: "Reset Forecast",
        message:
          data.skipped_count > 0
            ? "Periode ini sudah finalized, tidak ada yang direset"
            : "Data forecast FG ini direset",
      });
      invalidate();
    },
    onError: (err) =>
      setError({ message: err.message || "Gagal reset forecast" }),
  });
}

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

- [ ] **Step 2: Verify types compile**

Run: `cd apps/web && bunx tsc --noEmit`
Expected: errors only in `reset-confirm-dialog.tsx` (mutate call now needs
`{fg_id, month, year}` instead of a bare string — fixed in Task 9) and the two
test files (fixed in Task 11).

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/features/forecast/use.forecast.ts
git commit -m "feat(forecast): FE hook — useActionBulkResetForecast, reset mutation takes month/year"
```

---

### Task 9: FE UI — row selection + `BulkResetConfirmDialog`

**REQUIRED SKILL:** `frontend-ui-design`

**Files:**

- Create: `apps/web/src/features/forecast/components/bulk-reset-confirm-dialog.tsx`
- Modify: `apps/web/src/features/forecast/components/index.tsx`

- [ ] **Step 1: Create `BulkResetConfirmDialog`**

```tsx
// apps/web/src/features/forecast/components/bulk-reset-confirm-dialog.tsx
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useActionBulkResetForecast } from "../use.forecast";

type Row = { fg_id: string; fg_code: string };

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rows: Row[];
  month: number;
  year: number;
  onSuccess: () => void;
};

export function BulkResetConfirmDialog({
  open,
  onOpenChange,
  rows,
  month,
  year,
  onSuccess,
}: Props) {
  const bulkReset = useActionBulkResetForecast();
  const onConfirm = () =>
    bulkReset.mutate(
      { fg_ids: rows.map((r) => r.fg_id), month, year },
      {
        onSuccess: () => {
          onOpenChange(false);
          onSuccess();
        },
      },
    );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-base font-bold text-slate-800">
            Bulk Reset ({rows.length} FG)
          </DialogTitle>
        </DialogHeader>
        <div className="text-sm text-slate-500">
          <p>
            Hapus data forecast &amp; safety stock untuk periode berjalan ke
            depan pada FG berikut. Periode lama dan yang sudah{" "}
            <strong>finalized</strong> tidak akan terhapus. Tindakan ini tidak
            bisa dibatalkan.
          </p>
          <div className="mt-3 max-h-32 overflow-y-auto rounded-md border border-border bg-slate-50/50 p-2">
            <div className="flex flex-wrap gap-1.5">
              {rows.map((r) => (
                <span
                  key={r.fg_id}
                  className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700"
                >
                  {r.fg_code}
                </span>
              ))}
            </div>
          </div>
        </div>
        <div className="flex gap-2 pt-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-1/4 font-bold text-slate-500"
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <Button
            onClick={onConfirm}
            disabled={bulkReset.isPending}
            variant="destructive"
            size="sm"
            className="w-3/4 font-bold"
          >
            {bulkReset.isPending ? "Menghapus..." : `Reset ${rows.length} FG`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 2: Wire row selection + the selection bar into `ForecastList`**

In `apps/web/src/features/forecast/components/index.tsx`:

Add imports (alongside the existing ones):

```ts
import type { RowSelectionState } from "@tanstack/react-table";
import { getSelectedIds } from "@/components/ui/table/export";
import { BulkResetConfirmDialog } from "./bulk-reset-confirm-dialog";
```

Add state, right after the existing `const [safetyRatioRow, ...]` line:

```ts
const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
const [bulkResetOpen, setBulkResetOpen] = useState(false);
const selectedIds = getSelectedIds(rowSelection);
const selectedRows = (forecasts ?? []).filter((r) =>
  selectedIds.includes(r.fg_id),
);
```

Reset selection whenever the active period changes (per the spec's "Open
items" note — a stale selection must not span periods). Add this effect right
after the `selectedRows` line above:

```ts
useEffect(() => {
  setRowSelection({});
}, [table.start_month, table.start_year]);
```

This needs `useEffect` added to the existing `import { useMemo, useState } from "react";` line — change it to
`import { useEffect, useMemo, useState } from "react";`.

Pass the new props to `DataTable` — find:

```tsx
<DataTable
  tableId="forecast-table"
  columns={columns}
  data={forecasts}
  page={table.queryParams.page ?? 1}
  pageSize={table.queryParams.take ?? 25}
  total={meta?.total ?? 0}
  onPageChange={table.setPage}
  onPageSizeChange={table.setPageSize}
  getRowId={(row: ResponseForecastDTO) => row.fg_id}
/>
```

replace with:

```tsx
<>
  {selectedIds.length > 0 && (
    <div className="flex items-center justify-between p-3 mb-4 bg-primary/5 border border-primary/20 rounded-md">
      <div className="flex items-center gap-3">
        <span className="text-xs font-bold text-primary px-2 py-1 bg-card border border-primary/30 rounded-md">
          {selectedIds.length} terpilih
        </span>
        <Can perm={PERMISSIONS.forecast.adjust}>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 text-xs font-bold text-red-600 hover:bg-red-50"
            onClick={() => setBulkResetOpen(true)}
          >
            Bulk Reset
          </Button>
        </Can>
      </div>
    </div>
  )}
  <DataTable
    tableId="forecast-table"
    columns={columns}
    data={forecasts}
    page={table.queryParams.page ?? 1}
    pageSize={table.queryParams.take ?? 25}
    total={meta?.total ?? 0}
    onPageChange={table.setPage}
    onPageSizeChange={table.setPageSize}
    getRowId={(row: ResponseForecastDTO) => row.fg_id}
    enableMultiSelect
    rowSelection={rowSelection}
    onRowSelectionChange={setRowSelection}
  />
</>
```

Add the dialog itself alongside the other dialogs at the bottom of the
component (next to `<SafetyRatioDialog .../>`):

```tsx
<BulkResetConfirmDialog
  open={bulkResetOpen}
  onOpenChange={setBulkResetOpen}
  rows={selectedRows.map((r) => ({ fg_id: r.fg_id, fg_code: r.fg_code }))}
  month={table.start_month}
  year={table.start_year}
  onSuccess={() => setRowSelection({})}
/>
```

- [ ] **Step 3: Verify types compile**

Run: `cd apps/web && bunx tsc --noEmit`
Expected: no new errors from this file (the pre-existing errors from Task 7/8
in `reset-confirm-dialog.tsx` are unaffected by this task and fixed in Task 10).

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/features/forecast/components/bulk-reset-confirm-dialog.tsx apps/web/src/features/forecast/components/index.tsx
git commit -m "feat(forecast): row-selection + Bulk Reset selection bar in ForecastList"
```

---

### Task 10: FE UI — thread `month`/`year` into `ResetConfirmDialog`

**REQUIRED SKILL:** `frontend-ui-design`

**Files:**

- Modify: `apps/web/src/features/forecast/components/reset-confirm-dialog.tsx`
- Modify: `apps/web/src/features/forecast/components/columns.tsx`

- [ ] **Step 1: Update `ResetConfirmDialog`**

Replace the full contents of
`apps/web/src/features/forecast/components/reset-confirm-dialog.tsx`:

```tsx
// apps/web/src/features/forecast/components/reset-confirm-dialog.tsx
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useActionResetForecast } from "../use.forecast";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fg_id: string;
  fg_name: string;
  month: number;
  year: number;
};

export function ResetConfirmDialog({
  open,
  onOpenChange,
  fg_id,
  fg_name,
  month,
  year,
}: Props) {
  const reset = useActionResetForecast();
  const onConfirm = () =>
    reset.mutate(
      { fg_id, month, year },
      { onSuccess: () => onOpenChange(false) },
    );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-base font-bold text-slate-800">
            Reset Forecast
          </DialogTitle>
        </DialogHeader>
        <p className="text-sm text-slate-500">
          Hapus data forecast &amp; safety stock periode berjalan ke depan untuk{" "}
          <strong>{fg_name}</strong>? Periode lama dan yang sudah finalized
          tidak akan terhapus. Tindakan ini tidak bisa dibatalkan.
        </p>
        <div className="flex gap-2 pt-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-1/4 font-bold text-slate-500"
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <Button
            onClick={onConfirm}
            disabled={reset.isPending}
            variant="destructive"
            size="sm"
            className="w-3/4 font-bold"
          >
            {reset.isPending ? "Menghapus..." : "Reset Forecast"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 2: Thread `month`/`year` through `RowActions` in `columns.tsx`**

In `apps/web/src/features/forecast/components/columns.tsx`, replace
`RowActions` (lines 34-48):

```tsx
function RowActions({
  row,
  activeMonth,
  activeYear,
}: {
  row: ResponseForecastDTO;
  activeMonth: number;
  activeYear: number;
}) {
  const [resetOpen, setResetOpen] = useState(false);
  return (
    <Can perm={PERMISSIONS.forecast.adjust}>
      <Button
        variant="outline"
        size="sm"
        className="h-7 text-[10px] py-0 px-2 font-bold text-red-600 hover:bg-red-50 border-red-200"
        onClick={() => setResetOpen(true)}
      >
        Reset
      </Button>
      <ResetConfirmDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        fg_id={row.fg_id}
        fg_name={row.fg_name}
        month={activeMonth}
        year={activeYear}
      />
    </Can>
  );
}
```

Replace the "actions" column definition inside `getForecastColumns` (near the
end of the returned array):

```tsx
{
    id: "actions", header: "AKSI",
    cell: ({ row }) => <RowActions row={row.original} activeMonth={periods[0]!.month} activeYear={periods[0]!.year} />,
},
```

`periods[0]` is guaranteed to exist whenever this column renders — `periods`
is only ever built from a `horizon >= 1` array in `index.tsx`
(`Array.from({ length: table.horizon }, ...)`, and `table.horizon` defaults to
12, never 0), so the non-null assertion is safe.

- [ ] **Step 3: Verify types compile**

Run: `cd apps/web && bunx tsc --noEmit`
Expected: no errors anywhere in `apps/web` now — this was the last caller of
the old `ResetConfirmDialog`/`resetByFg` signatures.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/features/forecast/components/reset-confirm-dialog.tsx apps/web/src/features/forecast/components/columns.tsx
git commit -m "fix(forecast): ResetConfirmDialog requires active month/year, matches bulk-reset scope"
```

---

### Task 11: FE tests — update existing, add bulk-reset coverage

**REQUIRED SKILL:** `frontend-testing`

**Files:**

- Modify: `apps/web/src/test/forecast/components/forecast-list.test.tsx`
- Modify: `apps/web/src/test/forecast/components/forecast-components.test.tsx`

- [ ] **Step 1: Write the failing / updated tests**

In `apps/web/src/test/forecast/components/forecast-list.test.tsx`, add
`useActionBulkResetForecast` to the `mutateSpies` hoisted object and the
`vi.mock("@/features/forecast/use.forecast", ...)` factory:

```ts
const mutateSpies = vi.hoisted(() => ({
  manualUpdate: vi.fn(),
  safetyRatio: vi.fn(),
  reset: vi.fn(),
  bulkReset: vi.fn(),
}));

vi.mock("@/features/forecast/use.forecast", () => ({
  useForecastQuery: vi.fn(),
  useForecastTableState: vi.fn(),
  useFormForecastManualUpdate: () => ({
    mutate: mutateSpies.manualUpdate,
    isPending: false,
  }),
  useFormForecastSafetyRatio: () => ({
    mutate: mutateSpies.safetyRatio,
    isPending: false,
  }),
  useActionResetForecast: () => ({
    mutate: mutateSpies.reset,
    isPending: false,
  }),
  useActionBulkResetForecast: () => ({
    mutate: mutateSpies.bulkReset,
    isPending: false,
  }),
}));
```

Replace the last test in the file (the reset test at the bottom of the
`describe("ForecastList", ...)` block):

```ts
    test("reset only calls the mutation after the confirm dialog is accepted, with active month/year", async () => {
        mutateSpies.reset.mockImplementation((_body, opts) => opts?.onSuccess?.());

        renderWithRow();
        fireEvent.click(screen.getByRole("button", { name: /^reset$/i }));

        expect(mutateSpies.reset).not.toHaveBeenCalled();

        const confirmBtn = await screen.findByRole("button", { name: /reset forecast/i });
        fireEvent.click(confirmBtn);

        expect(mutateSpies.reset).toHaveBeenCalledWith(
            { fg_id: FIXTURE_ROW.fg_id, month: 1, year: 2026 },
            expect.anything(),
        );
    });

    test("selecting rows shows the Bulk Reset action, which resets the selected FGs on confirm", async () => {
        mutateSpies.bulkReset.mockImplementation((_body, opts) => opts?.onSuccess?.());

        renderWithRow();

        expect(screen.queryByRole("button", { name: /bulk reset/i })).toBeNull();

        fireEvent.click(screen.getByRole("checkbox", { name: /select row/i }));

        const bulkResetBtn = await screen.findByRole("button", { name: /bulk reset/i });
        fireEvent.click(bulkResetBtn);

        const confirmBtn = await screen.findByRole("button", { name: /reset 1 fg/i });
        fireEvent.click(confirmBtn);

        expect(mutateSpies.bulkReset).toHaveBeenCalledWith(
            { fg_ids: [FIXTURE_ROW.fg_id], month: 1, year: 2026 },
            expect.anything(),
        );
    });

    test("selection clears when the active period changes", () => {
        const { rerender } = render(<ForecastList />, { wrapper });
        fireEvent.click(screen.getByRole("checkbox", { name: /select row/i }));
        expect(screen.getByRole("button", { name: /bulk reset/i })).toBeTruthy();

        vi.mocked(hooks.useForecastTableState).mockReturnValue(mockTableState({ start_month: 2 }) as never);
        rerender(<ForecastList />);

        expect(screen.queryByRole("button", { name: /bulk reset/i })).toBeNull();
    });
});
```

(the closing `});` above is the existing end of the `describe("ForecastList", ...)`
block — these two new tests are added right after the updated reset test,
before that closing brace.)

In `apps/web/src/test/forecast/components/forecast-components.test.tsx`,
replace the `describe("ResetConfirmDialog", ...)` block (the last one in the
file):

```ts
describe("ResetConfirmDialog", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        permissionState.permissions = new Set(["forecast:adjust"]);
    });

    test("opens confirm dialog and submits reset with active month/year", async () => {
        resetMutate.mockImplementation((_body, opts) => opts?.onSuccess?.());
        render(<ResetConfirmDialog open onOpenChange={() => {}} fg_id="fg-1" fg_name="Parfum A" month={1} year={2026} />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: /reset forecast/i }));
        expect(resetMutate).toHaveBeenCalledWith({ fg_id: "fg-1", month: 1, year: 2026 }, expect.anything());
    });
});

describe("BulkResetConfirmDialog", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        permissionState.permissions = new Set(["forecast:adjust"]);
    });

    test("renders selected FG codes and confirms with all fg_ids", async () => {
        bulkResetMutate.mockImplementation((_body, opts) => opts?.onSuccess?.());
        const onSuccess = vi.fn();
        render(
            <BulkResetConfirmDialog
                open onOpenChange={() => {}}
                rows={[{ fg_id: "fg-1", fg_code: "FG001" }, { fg_id: "fg-2", fg_code: "FG002" }]}
                month={1} year={2026}
                onSuccess={onSuccess}
            />,
            { wrapper },
        );
        expect(screen.getByText("FG001")).toBeTruthy();
        expect(screen.getByText("FG002")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: /reset 2 fg/i }));
        expect(bulkResetMutate).toHaveBeenCalledWith(
            { fg_ids: ["fg-1", "fg-2"], month: 1, year: 2026 },
            expect.anything(),
        );
        expect(onSuccess).toHaveBeenCalled();
    });
});
```

Add the new mock spy and mocked hook/component import at the top of the file:
add `bulkResetMutate = vi.fn();` alongside the existing `resetMutate = vi.fn();`
declaration, add `useActionBulkResetForecast: () => ({ mutate: bulkResetMutate, isPending: false }),`
to the existing `vi.mock("@/features/forecast/use.forecast", ...)` factory,
and add `import { BulkResetConfirmDialog } from "@/features/forecast/components/bulk-reset-confirm-dialog";`
to the top-of-file imports alongside the other component imports.

- [ ] **Step 2: Run tests to verify they fail, then pass**

Run: `cd apps/web && bunx vitest run src/test/forecast/components/forecast-list.test.tsx src/test/forecast/components/forecast-components.test.tsx`

First run (before Tasks 7-10 land, if executed out of order) is expected to
FAIL on the updated mutate-call-shape assertions. Once Tasks 7-10 are in place
(normal in-order execution), this run is expected to PASS, all tests green.

- [ ] **Step 3: Run the full FE test suite**

Run: `cd apps/web && bunx vitest run`
Expected: PASS, all files green, no regressions in unrelated forecast tests
(`use.forecast.test.tsx`, `forecast.service.test.ts`, `rbac.test.ts`,
`settings-page.test.tsx`).

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/test/forecast/components/forecast-list.test.tsx apps/web/src/test/forecast/components/forecast-components.test.tsx
git commit -m "test(forecast): bulk-reset selection flow, updated reset mutate-call shapes"
```

---

## Final: Whole-branch review

### Task 12: Review gate + FE/BE full check

**REQUIRED SKILL:** `backend-code-review`, `frontend-code-review`

- [ ] **Step 1: Run the monorepo gate**

Run: `bunx turbo run gate`
Expected: PASS across `@erp/shared`, `@erp/api`, `@erp/web`.

- [ ] **Step 2: Run `backend-code-review` on the BE diff**

Scope: `apps/api/src/modules/application/forecast/**`,
`apps/api/src/test/forecast/**`, `packages/shared/src/forecast/**`. Fix any
findings, re-run the affected tests, commit.

- [ ] **Step 3: Run `frontend-code-review` on the FE diff**

Scope: `apps/web/src/features/forecast/**`, `apps/web/src/test/forecast/**`.
Fix any findings, re-run the affected tests, commit.

- [ ] **Step 4: Push and update PR #7**

```bash
git push
```

PR #7 (`feature/fg-forecasting` → `main`) already exists — this push adds the
Bulk Reset commits to it. No new PR needed.

---

## Self-Review Notes

- **Spec coverage:** shared rule (Task 2/3), bulk endpoint (Task 1/3/4/5),
  FE selection UI (Task 9), FE confirm dialog (Task 9), existing
  `ResetConfirmDialog` scope fix (Task 10), skipped_count feedback (Task 1/3/8),
  no-queue decision (Global Constraints, no task needed — it's an absence of
  work, not a task), selection-clears-on-period-change open item (Task 9 Step 2).
  All spec sections have a corresponding task.
- **Placeholder scan:** no TBD/TODO; every code step has complete, copy-ready
  code; every test step shows full assertions, not "add tests for the above."
- **Type consistency:** `resetByFg(fg_id, month, year, actorEmail)` signature
  is identical across Task 2 (service), Task 4 (controller call site), Task 7
  (FE service — note FE's `resetByFg` keeps a 2-arg shape `(fg_id, params)`,
  intentionally different from BE's 4-arg shape since FE doesn't pass
  `actorEmail`), and Task 8 (hook, which destructures `{fg_id, month, year}`
  before calling the FE service). `ResponseForecastResetDTO`'s `skipped_count`
  field name is identical in Task 1 (schema), Task 2/3 (BE service return),
  Task 8 (FE hook notif message), and Task 9/11 (FE UI/tests) — no drift.
  `RequestForecastBulkResetDTO`'s `fg_ids`/`month`/`year` field names match
  exactly between Task 1 (schema), Task 3/4 (BE consumption), Task 7/8 (FE
  service/hook), and Task 9/11 (FE UI/tests).

## Addendum (2026-07-30): Final Execution Reconciliation

The implementation differs from several original copy-ready tasks:

- Bulk payload is
  `Required<Pick<RequestForecastDTO, "fg_slugs" | "month" | "year">>`;
  there is no named bulk-reset request DTO.
- Public routes and frontend rows use `fg_slug`/`fg_slugs`; internal database
  predicates use resolved `fg_id` values.
- `resetByFg(fg_slug, month, year, actorEmail)`, `deleteByPeriod(...,
actorEmail)`, and `bulkReset(..., actorEmail)` all require the actor for
  transactional audit logging.
- Reset services lock exact Forecast keys with safe tagged raw SQL, then delete
  Forecast and matching `FGSafetyStock` rows and insert activity in one
  transaction.
- The old `resettablePeriod(): Prisma.ForecastWhereInput` snippet must not be
  reused for `FGSafetyStock`. Use `buildSafetyStockResetWhere` from the exact
  locked Forecast keys.
- Controllers still add a second fail-safe activity row. This duplicate entry
  is cosmetic and is not the durable audit boundary.
- Shared contract tests cover empty/over-500 slug arrays and reset response
  counts. Backend tests cover rollback, finalized/past preservation, exact-key
  safety deletion, missing/deleted slugs, and route authorization. Frontend
  tests cover transport, mutation hooks, selection, and dialogs.

Historical Tasks 1-11 remain unchecked because their red/green/commit sequence
was not reconstructed from git history. Their implementation outcome is
verified by current source and the 2026-07-30 test runs: backend 1522 passed,
frontend 609 passed, Forecast backend targeted 175 passed, and shared Forecast
schema 37 passed.
