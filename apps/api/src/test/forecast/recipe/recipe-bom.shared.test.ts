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

type PinnedSetting = { fg_forecast_active: boolean; safety_window_months: number; warehouse_safety_stock_percentage: number };
const DEFAULT_SETTING: PinnedSetting = { fg_forecast_active: true, safety_window_months: 4, warehouse_safety_stock_percentage: 0 };
let previousSetting: PinnedSetting | null = null;

/** Every test starts from FG Forecast active, window 4, Gudang off; the previous row comes back afterwards. */
const pinSetting = (values: Partial<PinnedSetting> = {}) => {
  const data = { ...DEFAULT_SETTING, ...values };
  return prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
};

beforeEach(async () => {
  await cleanup();
  previousSetting = await prisma.forecastSetting.findUnique({
    where: { id: 1 },
    select: { fg_forecast_active: true, safety_window_months: true, warehouse_safety_stock_percentage: true },
  });
  await pinSetting();
});
afterEach(async () => {
  await cleanup();
  if (previousSetting) await prisma.forecastSetting.update({ where: { id: 1 }, data: previousSetting });
  else await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
});

async function createIssuance(fgId: string, suffix: string, quantities: number[]) {
  const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL_PREFIX}${suffix}`, name: "BOM actual", created_by: ACTOR } });
  // The last quantity is M−1 of the anchor (September 2026).
  await prisma.fGIssuance.createMany({
    data: quantities.map((qty, index) => ({ fg_id: fgId, channel_id: channel.id, year: 2026, month: 10 - quantities.length + index, qty, created_by: ACTOR })),
  });
}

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

  test("FG Forecast active: the safety line is the FC Safety of the M1 row; no row gives 0 (BR8a)", async () => {
    const withSafety = await createFG("SAFETY-FC");
    await createForecast(withSafety.id, 10, 2026, { base: 1000, model: "PERCENTAGE" });
    await createSafety(withSafety.id, 10, 2026, 150);
    await createSafety(withSafety.id, 11, 2026, 999);
    await createIssuance(withSafety.id, "SAFETY_FC", [100, 100, 100]);
    await prisma.finishGoodForecastParam.create({ data: { fg_id: withSafety.id, z_value: 1.65, lead_time: 30, safety_percentage: 20 } });
    const missingFg = await createFG("SAFETY-MISSING");
    await createForecast(missingFg.id, 10, 2026, { base: 10, model: "PERCENTAGE" });

    const projection = await loadBomProjection(prisma, [withSafety.id, missingFg.id], ANCHOR);

    // 150 is the stored FC Safety of M1. The issuance mean (100 × 20% = 20) and the M2 row (999) are not the source.
    expect(projection.get(withSafety.id)?.projection.safety_stock).toEqual({ available: true, value: 150 });
    expect(projection.get(withSafety.id)?.safety).toEqual({ source: "FORECAST", windowMonths: 4 });
    expect(projection.get(missingFg.id)?.projection.safety_stock).toEqual({ available: true, value: 0 });
    expect(projection.get(withSafety.id)?.projection).not.toHaveProperty("safety_stock_outlet");

    // A stored fraction shows as whole FG units, like the Safety Stock FC cell of Forecast FG.
    await prisma.fGSafetyStock.update({ where: { fg_id_month_year: { fg_id: withSafety.id, month: 10, year: 2026 } }, data: { safety_stock_quantity: 41.67 } });
    expect((await loadBomProjection(prisma, [withSafety.id], ANCHOR)).get(withSafety.id)?.projection.safety_stock).toEqual({ available: true, value: 42 });
  });

  test("FG Forecast active, MODEL: FC Safety is inside Forecast M1, so the safety line is 0 (counted once)", async () => {
    const fg = await createFG("SAFETY-MODEL");
    // The MODEL engine stores final = base × (1 + safety ratio): 1000 base + 150 FC Safety.
    await createForecast(fg.id, 10, 2026, { base: 1000, final: 1150, model: "LINEAR_REGRESSION" });
    await createSafety(fg.id, 10, 2026, 150);

    const entry = (await loadBomProjection(prisma, [fg.id], ANCHOR)).get(fg.id);

    expect(entry?.projection.forecast[0]?.amount).toEqual({ available: true, value: 1150 });
    expect(entry?.projection.safety_stock).toEqual({ available: true, value: 0 });
  });

  test("FG Forecast active, Others: the safety line is 0 even with an FC Safety row (BR4)", async () => {
    const withRow = await createFG("OTHERS-FC", { isOthers: true });
    await createForecast(withRow.id, 10, 2026, { base: 100 });
    await createSafety(withRow.id, 10, 2026, 30);
    const withoutRow = await createFG("OTHERS-NOFC", { isOthers: true });
    await createForecast(withoutRow.id, 10, 2026, { base: 100 });
    await createIssuance(withoutRow.id, "OTHERS_NOFC", [100, 80, 60]);

    const projection = await loadBomProjection(prisma, [withRow.id, withoutRow.id], ANCHOR);

    expect(projection.get(withRow.id)?.projection.safety_stock).toEqual({ available: true, value: 0 });
    expect(projection.get(withoutRow.id)?.projection.safety_stock).toEqual({ available: true, value: 0 });
  });

  test("AC9: FG Forecast inactive, an FG Others has safety line 0: no 25% fallback, no % Safety (BR4)", async () => {
    const zeroPercent = await createFG("OTHERS-ZERO", { isOthers: true });
    await createForecast(zeroPercent.id, 10, 2026, { base: 100 });
    await createIssuance(zeroPercent.id, "OTHERS_ZERO", [100, 80, 60]);
    const withPercent = await createFG("OTHERS-PCT", { isOthers: true });
    await createForecast(withPercent.id, 10, 2026, { base: 100 });
    await createIssuance(withPercent.id, "OTHERS_PCT", [100, 80, 60]);
    await prisma.finishGoodForecastParam.create({ data: { fg_id: withPercent.id, z_value: 1.65, lead_time: 30, safety_percentage: 20 } });
    const regular = await createFG("REGULAR-AVG");
    await createForecast(regular.id, 10, 2026, { base: 100 });
    await createIssuance(regular.id, "REGULAR_AVG", [100, 80, 60]);
    await prisma.finishGoodForecastParam.create({ data: { fg_id: regular.id, z_value: 1.65, lead_time: 30, safety_percentage: 20 } });
    await pinSetting({ fg_forecast_active: false, safety_window_months: 3 });

    const projection = await loadBomProjection(prisma, [zeroPercent.id, withPercent.id, regular.id], ANCHOR);

    expect(projection.get(zeroPercent.id)?.projection.safety_stock).toEqual({ available: true, value: 0 });
    expect(projection.get(withPercent.id)?.projection.safety_stock).toEqual({ available: true, value: 0 });
    // BR6: a regular FG keeps the window formula: ROUND(240 / 3 × 20%) = 16.
    expect(projection.get(regular.id)?.projection.safety_stock).toEqual({ available: true, value: 16 });
  });

  test("FG Forecast inactive: mean issuance of the Window Safety Stock months × FG safety percentage (BR8b)", async () => {
    const fg = await createFG("SAFETY-AVG");
    await createForecast(fg.id, 10, 2026, { base: 1000, model: "PERCENTAGE" });
    await createSafety(fg.id, 10, 2026, 999);
    await createIssuance(fg.id, "SAFETY_AVG", [600, 650, 700, 750, 800]);
    await prisma.finishGoodForecastParam.create({ data: { fg_id: fg.id, z_value: 1.65, lead_time: 30, safety_percentage: 20 } });

    await pinSetting({ fg_forecast_active: false, safety_window_months: 4 });
    let entry = (await loadBomProjection(prisma, [fg.id], ANCHOR)).get(fg.id);
    expect(entry?.projection.safety_stock).toEqual({ available: true, value: 145 });
    expect(entry?.safety).toEqual({ source: "AVG_SALES", windowMonths: 4 });
    // The shown history stays the last 4 months for any window.
    expect(entry?.projection.history.map((row) => row.amount.value)).toEqual([650, 700, 750, 800]);

    await pinSetting({ fg_forecast_active: false, safety_window_months: 3 });
    expect((await loadBomProjection(prisma, [fg.id], ANCHOR)).get(fg.id)?.projection.safety_stock).toEqual({ available: true, value: 150 });

    await pinSetting({ fg_forecast_active: false, safety_window_months: 5 });
    entry = (await loadBomProjection(prisma, [fg.id], ANCHOR)).get(fg.id);
    expect(entry?.projection.safety_stock).toEqual({ available: true, value: 140 });
    expect(entry?.projection.history.map((row) => row.amount.value)).toEqual([650, 700, 750, 800]);
  });

  test("Toko and Gudang go into Forecast M1 before the allocation; anchor group members get none (BR4, BR9)", async () => {
    const regular = await createFG("ADD-REGULAR");
    const member = await createFG("ADD-MEMBER");
    for (const fg of [regular, member]) {
      await createForecast(fg.id, 10, 2026, { base: 1000, model: "PERCENTAGE" });
      await createForecast(fg.id, 11, 2026, { base: 900, model: "PERCENTAGE" });
      await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "BOM-FC-LOC", period_month: anchorDate(10, 2026), qty: 500 } });
    }
    await createIssuance(regular.id, "ADD_REGULAR", [700, 800]);
    await createIssuance(member.id, "ADD_MEMBER", [700, 800]);
    await pinSetting({ warehouse_safety_stock_percentage: 20 });
    const outlet = new Map([[regular.code, 120], [member.code, 120]]);

    const projection = await loadBomProjection(prisma, [regular.id, member.id], ANCHOR, outlet, new Set([member.id]));

    // Regular: 1000 + Toko 120 + Gudang 160 − stock 500 = 780; M2 keeps 900.
    expect(projection.get(regular.id)!.projection.forecast.map((row) => row.amount.value)).toEqual([780, 900, 0, 0]);
    // Member: gross forecast, no Toko, no Gudang.
    expect(projection.get(member.id)!.projection.forecast.map((row) => row.amount.value)).toEqual([1000, 900, 0, 0]);

    await pinSetting({ warehouse_safety_stock_percentage: 0 });
    const off = await loadBomProjection(prisma, [regular.id], ANCHOR, new Map());
    expect(off.get(regular.id)!.projection.forecast.map((row) => row.amount.value)).toEqual([500, 900, 0, 0]);
  });

  test("AC16: Toko and Gudang follow the M1 model: 1,210 for PERCENTAGE, 1,000 for LINEAR_REGRESSION (BR3)", async () => {
    const percentage = await createFG("AC16-PCT");
    const linear = await createFG("AC16-LR");
    await createForecast(percentage.id, 10, 2026, { base: 1000, model: "PERCENTAGE" });
    await createForecast(linear.id, 10, 2026, { base: 1000, model: "LINEAR_REGRESSION" });
    await createIssuance(percentage.id, "AC16_PCT", [700, 800]);
    await createIssuance(linear.id, "AC16_LR", [700, 800]);
    await pinSetting({ warehouse_safety_stock_percentage: 20 });
    const outlet = new Map([[percentage.code, 50], [linear.code, 50]]);

    const projection = await loadBomProjection(prisma, [percentage.id, linear.id], ANCHOR, outlet);

    // Gudang = ROUND(800 × 20 ÷ 100) = 160; Toko 50; opening stock 0.
    expect(projection.get(percentage.id)!.projection.forecast[0]?.amount.value).toBe(1210);
    expect(projection.get(linear.id)!.projection.forecast[0]?.amount.value).toBe(1000);
  });

  test("an FG Others and an FG without an M1 row get no Toko and no Gudang (BR3, BR4)", async () => {
    const others = await createFG("ADD-OTHERS", { isOthers: true });
    const noRow = await createFG("ADD-NOROW");
    await createForecast(others.id, 10, 2026, { base: 1000, model: "PERCENTAGE" });
    await createForecast(noRow.id, 11, 2026, { base: 900, model: "PERCENTAGE" });
    await createIssuance(others.id, "ADD_OTHERS", [700, 800]);
    await createIssuance(noRow.id, "ADD_NOROW", [700, 800]);
    await pinSetting({ warehouse_safety_stock_percentage: 20 });
    const outlet = new Map([[others.code, 120], [noRow.code, 120]]);

    const projection = await loadBomProjection(prisma, [others.id, noRow.id], ANCHOR, outlet);

    expect(projection.get(others.id)!.projection.forecast.map((row) => row.amount.value)).toEqual([1000, 0, 0, 0]);
    expect(projection.get(noRow.id)!.projection.forecast.map((row) => row.amount.value)).toEqual([0, 900, 0, 0]);
  });

  test("uses the stock of the exact anchor month and ignores earlier and later snapshots (rm-stock BR10)", async () => {
    const fg = await createFG("STOCK");
    await createForecast(fg.id, 10, 2026, { base: 100 });
    await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "BOM-FC-LOC", period_month: anchorDate(10, 2026), qty: 30 } });
    await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "BOM-FC-LOC-2", period_month: anchorDate(9, 2026), qty: 40 } });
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

test("AVG_SALES Safety and chronological stock use real persisted rows", async () => {
  const fg = await createFG("LEGACY");
  const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL_PREFIX}LEGACY`, name: "BOM actual", created_by: ACTOR } });
  await prisma.fGIssuance.createMany({ data: [999, 100, 80, 60].map((qty, index) => ({ fg_id: fg.id, channel_id: channel.id, year: 2026, month: 6 + index, qty, created_by: ACTOR })) });
  await pinSetting({ fg_forecast_active: false, safety_window_months: 3 });
  await createForecast(fg.id, 10, 2026, { base: 100 });
  await createForecast(fg.id, 11, 2026, { base: 100 });
  await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "BOM-FC-LEGACY", period_month: anchorDate(10, 2026), qty: 150 } });
  let result = await loadBomProjection(prisma, [fg.id], ANCHOR);
  expect(result.get(fg.id)?.projection.forecast.map(row => row.amount.value)).toEqual([0, 50, 0, 0]);
  // A regular FG at 0 % has no safety; the 25 % fallback belonged to the Others FG and ended (BR4).
  expect(result.get(fg.id)?.projection.safety_stock).toEqual({ available: true, value: 0 });
  await prisma.finishGoodForecastParam.create({ data: { fg_id: fg.id, z_value: 1.65, lead_time: 30, safety_percentage: 10 } });
  result = await loadBomProjection(prisma, [fg.id], ANCHOR);
  expect(result.get(fg.id)?.projection.safety_stock).toEqual({ available: true, value: 8 });
  await prisma.finishGood.update({ where: { id: fg.id }, data: { status: "FAVOURITE" } });
  expect((await loadBomProjection(prisma, [fg.id], ANCHOR)).size).toBe(1);
  await prisma.finishGood.update({ where: { id: fg.id }, data: { status: "NEW_LAUNCHING" } });
  expect((await loadBomProjection(prisma, [fg.id], ANCHOR)).size).toBe(0);
});
