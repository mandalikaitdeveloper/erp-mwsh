import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { loadBomProjection } from "../../../modules/application/forecast/recipe/recipe-bom.shared.js";
import { getForecast } from "../../../modules/application/forecast/internal/forecast.read.shared.js";

const ACTOR = "bom.shared@test.local";
const FG_PREFIX = "BOM-FC-";
const CHANNEL_PREFIX = "BOM_FC_";
const ANCHOR = { start_month: 10, start_year: 2026, horizon: 4 };
const anchorDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));

const createCountingDatabase = <T extends object>(database: T): { db: T; callCount: () => number } => {
  let calls = 0;
  const wrap = <U extends object>(target: U): U =>
    new Proxy(target, {
      get(current, property, receiver): unknown {
        const value: unknown = Reflect.get(current, property, receiver);
        if (typeof value === "function") {
          return (...args: unknown[]) => {
            calls += 1;
            return Reflect.apply(value, current, args);
          };
        }
        return typeof value === "object" && value !== null ? wrap(value) : value;
      },
    });
  return { db: wrap(database), callCount: () => calls };
};

type FgStatus = "PENDING" | "ACTIVE" | "FAVOURITE" | "DISCONTINUE" | "NEW_LAUNCHING";

async function cleanup() {
  await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
  await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: CHANNEL_PREFIX } } });
}
beforeEach(cleanup);
afterEach(cleanup);

async function createFG(suffix: string, options: { isOthers?: boolean; status?: FgStatus; size?: number; deleted?: boolean } = {}) {
  let sizeId: number | undefined;
  if (options.size !== undefined) {
    const size = await prisma.finishGoodSize.upsert({ where: { size: options.size }, create: { size: options.size }, update: {} });
    sizeId = size.id;
  }
  return prisma.finishGood.create({
    data: {
      code: `${FG_PREFIX}${suffix}`,
      slug: `${FG_PREFIX}${suffix}`.toLowerCase(),
      name: `BOM FC FG ${suffix}`,
      is_others: options.isOthers ?? false,
      status: options.status ?? "ACTIVE",
      size_id: sizeId,
      deleted_at: options.deleted ? new Date() : null,
      updated_by: ACTOR,
    },
  });
}

async function createForecast(fgId: string, month: number, year: number, options: { base: number; final?: number; model?: "LINEAR_REGRESSION" | "PERCENTAGE"; status?: "DRAFT" | "FINALIZED" }) {
  return prisma.forecast.create({
    data: {
      fg_id: fgId,
      month,
      year,
      base_forecast: new Prisma.Decimal(options.base),
      final_forecast: new Prisma.Decimal(options.final ?? options.base),
      model_used: options.model ?? "LINEAR_REGRESSION",
      status: options.status ?? "DRAFT",
      forecast_for: anchorDate(month, year),
      generated_in: anchorDate(month, year),
    },
  });
}

async function createSafety(fgId: string, month: number, year: number, qty: number) {
  return prisma.fGSafetyStock.create({
    data: {
      fg_id: fgId,
      month,
      year,
      mean_absolute_error: new Prisma.Decimal(0),
      safety_stock_quantity: new Prisma.Decimal(qty),
      safety_stock_ratio: new Prisma.Decimal(0),
      z_value_used: new Prisma.Decimal(1.65),
    },
  });
}

describe("loadBomProjection", () => {
  test("uses canonical gross Forecast with legacy allocation and zero defaults", async () => {
    const fg = await createFG("GENERAL");
    await createForecast(fg.id, 10, 2026, { base: 100, final: 100 });
    await createForecast(fg.id, 11, 2026, { base: 200, final: 200, status: "FINALIZED" });
    await createForecast(fg.id, 1, 2027, { base: 50, final: 50 });
    await createSafety(fg.id, 10, 2026, 8);
    await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "BOM-FC-LOC", period_month: anchorDate(10, 2026), qty: 30 } });

    const projection = await loadBomProjection(prisma, [fg.id], ANCHOR);
    const entry = projection.get(fg.id);
    expect(entry).toBeDefined();

    const list = await getForecast(prisma, { start_month: 10, start_year: 2026, horizon: 4, is_others: false, search: fg.code });
    const item = list.items.find((row) => row.fg_slug === fg.slug);
    expect(item).toBeDefined();

    expect(entry!.projection.forecast.map(row => row.amount)).toEqual([70, 200, 0, 50].map(value => ({ available: true, value })));
    expect(entry!.projection.forecast[0]?.amount).toEqual({ available: true, value: 70 });
    expect(entry!.projection.forecast[2]?.amount).toEqual({ available: true, value: 0 });
    expect(entry!.projection.safety_stock).toEqual({ available: true, value: 0 });
  });

  test("grossFgIds returns the gross forecast for those FG only; other FG keep the net forecast (BR7)", async () => {
    const gross = await createFG("GROSS");
    const net = await createFG("NET");
    for (const fg of [gross, net]) {
      await createForecast(fg.id, 10, 2026, { base: 100 });
      await createForecast(fg.id, 11, 2026, { base: 200 });
      await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "BOM-FC-LOC", period_month: anchorDate(10, 2026), qty: 130 } });
    }

    const projection = await loadBomProjection(prisma, [gross.id, net.id], ANCHOR, undefined, new Set([gross.id]));

    expect(projection.get(gross.id)!.projection.forecast.map(row => row.amount)).toEqual([100, 200, 0, 0].map(value => ({ available: true, value })));
    expect(projection.get(net.id)!.projection.forecast.map(row => row.amount)).toEqual([0, 170, 0, 0].map(value => ({ available: true, value })));
  });

  test("grossFgIds clamps a negative stored forecast to 0, like the net path", async () => {
    const gross = await createFG("NEGGROSS");
    await createForecast(gross.id, 10, 2026, { base: 100, final: -50 });

    const projection = await loadBomProjection(prisma, [gross.id], ANCHOR, undefined, new Set([gross.id]));

    expect(projection.get(gross.id)!.projection.forecast[0]?.amount).toEqual({ available: true, value: 0 });
  });

  test("projects Others FG and PERCENTAGE-model demand through the canonical mapper", async () => {
    const fg = await createFG("OTHERS", { isOthers: true, size: 2 });
    await createForecast(fg.id, 10, 2026, { base: 80, final: 5, model: "PERCENTAGE", status: "FINALIZED" });

    const projection = await loadBomProjection(prisma, [fg.id], ANCHOR);
    const entry = projection.get(fg.id);
    expect(entry).toBeDefined();
    expect(entry!.size).toBe(2);
    expect(entry!.projection.forecast[0]?.amount).toEqual({ available: true, value: 80 });

    const list = await getForecast(prisma, { start_month: 10, start_year: 2026, horizon: 4, is_others: true, search: fg.code });
    expect(entry!.projection.forecast.map(row => row.amount)).toEqual([80, 0, 0, 0].map(value => ({ available: true, value })));
    expect(list.items[0]?.monthly_data[0]?.gross_forecast).toBe(80);
  });

  test("ignores Forecast Safety and derives zero from absent actual history", async () => {
    const missingFg = await createFG("SAFETY-MISSING");
    await createForecast(missingFg.id, 10, 2026, { base: 10 });
    const zeroFg = await createFG("SAFETY-ZERO");
    await createForecast(zeroFg.id, 10, 2026, { base: 10 });
    await createSafety(zeroFg.id, 10, 2026, 0);

    const projection = await loadBomProjection(prisma, [missingFg.id, zeroFg.id], ANCHOR);
    expect(projection.get(missingFg.id)?.projection.safety_stock).toEqual({ available: true, value: 0 });
    expect(projection.get(zeroFg.id)?.projection.safety_stock).toEqual({ available: true, value: 0 });
  });

  test("uses the latest stock at or before the anchor and ignores later snapshots", async () => {
    const fg = await createFG("STOCK");
    await createForecast(fg.id, 10, 2026, { base: 100 });
    await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "BOM-FC-LOC", period_month: anchorDate(9, 2026), qty: 30 } });
    await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "BOM-FC-LOC", period_month: anchorDate(12, 2026), qty: 999 } });

    const projection = await loadBomProjection(prisma, [fg.id], ANCHOR);
    expect(projection.get(fg.id)?.projection.forecast[0]?.amount).toEqual({ available: true, value: 70 });
  });

  test("excludes ineligible and deleted FG", async () => {
    const pending = await createFG("PENDING", { status: "PENDING" });
    const deleted = await createFG("DELETED", { deleted: true });
    const projection = await loadBomProjection(prisma, [pending.id, deleted.id], ANCHOR);
    expect(projection.size).toBe(0);
  });

  test("projects a FAVOURITE FG like an ACTIVE FG", async () => {
    const favourite = await createFG("FAVOURITE", { status: "FAVOURITE" });
    await createForecast(favourite.id, 10, 2026, { base: 100 });

    const projection = await loadBomProjection(prisma, [favourite.id], ANCHOR);

    expect(projection.get(favourite.id)?.projection.forecast[0]?.amount).toEqual({ available: true, value: 100 });
  });

  test.each(["PENDING", "DISCONTINUE", "NEW_LAUNCHING"] as const)("excludes a %s FG from the projection", async (status) => {
    const fg = await createFG(status, { status });
    await createForecast(fg.id, 10, 2026, { base: 100 });

    const projection = await loadBomProjection(prisma, [fg.id], ANCHOR);

    expect(projection.has(fg.id)).toBe(false);
  });

  test("empty input performs no database calls", async () => {
    const counting = createCountingDatabase(prisma);
    const projection = await loadBomProjection(counting.db, [], ANCHOR);
    expect(projection.size).toBe(0);
    expect(counting.callCount()).toBe(0);
  });

  test("batch query count does not grow with the number of FG", async () => {
    const single = await createFG("COUNT-1");
    const many = await Promise.all(Array.from({ length: 20 }, (_, index) => createFG(`COUNT-MANY-${index}`)));

    const oneCounter = createCountingDatabase(prisma);
    await loadBomProjection(oneCounter.db, [single.id], ANCHOR);

    const manyCounter = createCountingDatabase(prisma);
    await loadBomProjection(manyCounter.db, many.map((fg) => fg.id), ANCHOR);

    expect(oneCounter.callCount()).toBeGreaterThan(0);
    expect(manyCounter.callCount()).toBe(oneCounter.callCount());
  });
});

test("legacy Safety and chronological stock use real persisted rows", async () => {
  const fg = await createFG("LEGACY", { isOthers: true });
  const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL_PREFIX}LEGACY`, name: "BOM actual", created_by: ACTOR } });
  await prisma.fGIssuance.createMany({ data: [999, 100, 80, 60].map((qty, index) => ({ fg_id: fg.id, channel_id: channel.id, year: 2026, month: 6 + index, qty, created_by: ACTOR })) });
  await createForecast(fg.id, 10, 2026, { base: 100 });
  await createForecast(fg.id, 11, 2026, { base: 100 });
  await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "BOM-FC-LEGACY", period_month: anchorDate(10, 2026), qty: 150 } });
  let result = await loadBomProjection(prisma, [fg.id], ANCHOR);
  expect(result.get(fg.id)?.projection.forecast.map(row => row.amount.value)).toEqual([0, 50, 0, 0]);
  expect(result.get(fg.id)?.projection.safety_stock).toEqual({ available: true, value: 20 });
  await prisma.finishGoodForecastParam.create({ data: { fg_id: fg.id, z_value: 1.65, lead_time: 30, safety_percentage: 10 } });
  result = await loadBomProjection(prisma, [fg.id], ANCHOR);
  expect(result.get(fg.id)?.projection.safety_stock).toEqual({ available: true, value: 8 });
  await prisma.finishGood.update({ where: { id: fg.id }, data: { status: "FAVOURITE" } });
  expect((await loadBomProjection(prisma, [fg.id], ANCHOR)).size).toBe(1);
  await prisma.finishGood.update({ where: { id: fg.id }, data: { status: "NEW_LAUNCHING" } });
  expect((await loadBomProjection(prisma, [fg.id], ANCHOR)).size).toBe(0);
});
