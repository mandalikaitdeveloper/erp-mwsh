import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import {
  acquireHistoryGates,
  assertHistoryWritable,
  sortHistoryKeys,
  withHistoryTransaction,
  type HistoryPeriodKey,
} from "../../../modules/application/forecast/history/history.transaction.shared.js";

const YEAR = 2099;

const cleanup = async () => {
  await prisma.forecastArchive.deleteMany({ where: { year: YEAR } });
  await prisma.forecastPeriodGate.deleteMany({ where: { year: YEAR } });
};

const key = (scope: HistoryPeriodKey["scope"], month: number): HistoryPeriodKey => ({
  scope,
  year: YEAR,
  month,
});

const insertCompleteHeader = (periodKey: HistoryPeriodKey) =>
  prisma.forecastArchive.create({
    data: {
      scope: periodKey.scope,
      year: periodKey.year,
      month: periodKey.month,
      completeness: "COMPLETE",
      horizon: 4,
      schema_version: 1,
      calculation_version: "v1",
      context: {},
      finalized_at: new Date(),
      finalized_by: "history-test@test.local",
    },
  });

beforeEach(cleanup);
afterEach(cleanup);

describe("history transaction gate", () => {
  test("sorts and deduplicates keys before acquisition", () => {
    const sorted = sortHistoryKeys([key("RM", 2), key("FG_GENERAL", 3), key("RM", 2), key("FG_GENERAL", 1)]);
    expect(sorted).toEqual([
      { scope: "FG_GENERAL", year: YEAR, month: 1 },
      { scope: "FG_GENERAL", year: YEAR, month: 3 },
      { scope: "RM", year: YEAR, month: 2 },
    ]);
  });

  test("creates a gate even when no engine forecast rows exist", async () => {
    await withHistoryTransaction(prisma, [key("FG_GENERAL", 1)], async () => undefined);
    const gate = await prisma.forecastPeriodGate.findUnique({
      where: { scope_year_month: { scope: "FG_GENERAL", year: YEAR, month: 1 } },
    });
    expect(gate).not.toBeNull();
  });

  test("two concurrent finalize calls produce one header", async () => {
    const periodKey = key("FG_GENERAL", 2);
    const finalize = () =>
      withHistoryTransaction(prisma, [periodKey], async (tx) => {
        await assertHistoryWritable(tx, [periodKey]);
        return insertCompleteHeader(periodKey);
      });

    const results = await Promise.allSettled([finalize(), finalize()]);
    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const code = (rejected[0]!.reason as { code?: string }).code;
    expect(code === "FORECAST_PERIOD_FINALIZED" || code === "FORECAST_CAPTURE_CONFLICT").toBe(true);
    expect(
      await prisma.forecastArchive.count({
        where: { scope: "FG_GENERAL", year: YEAR, month: 2 },
      }),
    ).toBe(1);
  });

  test("reversed multi-period input does not deadlock", async () => {
    const keys = [key("FG_GENERAL", 3), key("RM", 3)];
    const run = (input: HistoryPeriodKey[]) =>
      withHistoryTransaction(prisma, input, async (tx) => {
        await tx.$queryRaw`SELECT 1`;
        return "ok";
      });
    const results = await Promise.all([run(keys), run([...keys].reverse())]);
    expect(results).toEqual(["ok", "ok"]);
  });

  test("assertHistoryWritable rejects an existing legacy header", async () => {
    const periodKey = key("RM", 4);
    await prisma.forecastArchive.create({
      data: {
        scope: "RM",
        year: YEAR,
        month: 4,
        completeness: "LEGACY_INCOMPLETE",
        schema_version: 0,
        context: { classification_basis: "CURRENT_MASTER_AT_MIGRATION" },
      },
    });
    await expect(
      prisma.$transaction((tx) => assertHistoryWritable(tx, [periodKey])),
    ).rejects.toMatchObject({ code: "FORECAST_PERIOD_FINALIZED" });
  });

  test("non-serialization failures propagate and roll back the gate", async () => {
    const periodKey = key("FG_OTHERS", 5);
    let attempts = 0;
    await expect(
      withHistoryTransaction(prisma, [periodKey], async () => {
        attempts += 1;
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(attempts).toBe(1);
    expect(
      await prisma.forecastPeriodGate.findUnique({
        where: { scope_year_month: { scope: "FG_OTHERS", year: YEAR, month: 5 } },
      }),
    ).toBeNull();
  });

  test("acquireHistoryGates increments revision on repeat", async () => {
    const periodKey = key("RM", 6);
    await prisma.$transaction((tx) => acquireHistoryGates(tx, [periodKey]));
    await prisma.$transaction((tx) => acquireHistoryGates(tx, [periodKey]));
    const gate = await prisma.forecastPeriodGate.findUnique({
      where: { scope_year_month: { scope: "RM", year: YEAR, month: 6 } },
    });
    expect(Number(gate!.revision)).toBe(2);
  });
});
