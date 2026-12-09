import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { loadBomProjection } from "../../../modules/application/forecast/recipe/recipe-bom.shared.js";
import { loadForecastSafetyContext } from "../../../modules/application/forecast/internal/forecast.safety-scope.shared.js";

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
  // Item rows restrict their item (ADR 0029): delete the S8 forecast rows first, then the item and its lookups.
  await prisma.fGSafetyStock.deleteMany({ where: { item: { sku: { startsWith: FG_PREFIX } } } });
  await prisma.forecast.deleteMany({ where: { item: { sku: { startsWith: FG_PREFIX } } } });
  await prisma.item.deleteMany({ where: { sku: { startsWith: FG_PREFIX } } });
  await prisma.itemCategory.deleteMany({ where: { slug: { startsWith: FG_PREFIX.toLowerCase() } } });
  await prisma.unit.deleteMany({ where: { slug: { startsWith: FG_PREFIX.toLowerCase() } } });
  await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
  await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: CHANNEL_PREFIX } } });
}

// percentage-settings (T10): the BOM projection reads the scope columns. `warehouse_percentage` is a shorthand for both
// scopes (sales window 1, n 12); `top6` and `others` set a scope alone. The old column stays out of these tests.
type ScopeValues = { percentage: number; window: number; months: number };
type PinnedSetting = {
  fg_forecast_active: boolean;
  safety_window_months: number;
  forecast_method: "MODEL" | "PERCENTAGE";
  warehouse_safety_top6_percentage: number;
  warehouse_safety_top6_sales_window_months: number;
  warehouse_safety_top6_application_months: number;
  warehouse_safety_others_percentage: number;
  warehouse_safety_others_sales_window_months: number;
  warehouse_safety_others_application_months: number;
};
const DEFAULT_SETTING: PinnedSetting = {
  fg_forecast_active: true, safety_window_months: 4, forecast_method: "MODEL",
  warehouse_safety_top6_percentage: 0, warehouse_safety_top6_sales_window_months: 1, warehouse_safety_top6_application_months: 12,
  warehouse_safety_others_percentage: 0, warehouse_safety_others_sales_window_months: 1, warehouse_safety_others_application_months: 12,
};
const SETTING_COLUMNS = Object.fromEntries(Object.keys(DEFAULT_SETTING).map((key) => [key, true])) as Record<keyof PinnedSetting, true>;
let previousSetting: PinnedSetting | null = null;

const top6Columns = (values: ScopeValues) => ({
  warehouse_safety_top6_percentage: values.percentage,
  warehouse_safety_top6_sales_window_months: values.window,
  warehouse_safety_top6_application_months: values.months,
});
const othersColumns = (values: ScopeValues) => ({
  warehouse_safety_others_percentage: values.percentage,
  warehouse_safety_others_sales_window_months: values.window,
  warehouse_safety_others_application_months: values.months,
});
/** Every test starts from FG Forecast active, window 4, Gudang off, method MODEL; the previous row comes back afterwards. */
const pinSetting = (values: Partial<Pick<PinnedSetting, "fg_forecast_active" | "safety_window_months" | "forecast_method">> & { warehouse_percentage?: number; top6?: ScopeValues; others?: ScopeValues } = {}) => {
  const { warehouse_percentage, top6, others, ...plain } = values;
  const shared: ScopeValues | undefined = warehouse_percentage === undefined ? undefined : { percentage: warehouse_percentage, window: 1, months: 12 };
  const data = {
    ...DEFAULT_SETTING, ...plain,
    ...(shared ? { ...top6Columns(shared), ...othersColumns(shared) } : {}),
    ...(top6 ? top6Columns(top6) : {}), ...(others ? othersColumns(others) : {}),
  };
  return prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
};

beforeEach(async () => {
  await cleanup();
  previousSetting = await prisma.forecastSetting.findUnique({
    where: { id: 1 },
    select: SETTING_COLUMNS,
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
  test("reads old rows only: forecast and safety rows of an item (item_id set, fg_id NULL) never count (AB3, BR5)", async () => {
    const fg = await createFG("LEGACY");
    await createForecast(fg.id, 10, 2026, { base: 100, final: 100 });
    await createSafety(fg.id, 10, 2026, 8);
    const category = await prisma.itemCategory.create({ data: { slug: `${FG_PREFIX.toLowerCase()}cat`, name: `${FG_PREFIX}Cat` } });
    const unit = await prisma.unit.create({ data: { slug: `${FG_PREFIX.toLowerCase()}pcs`, name: `${FG_PREFIX}PCS` } });
    const size = await prisma.finishGoodSize.upsert({ where: { size: 50 }, create: { size: 50 }, update: {} });
    const item = await prisma.item.create({
      data: { sku: `${FG_PREFIX}ITEM`, type: "FG", name: "BOM FC item", gender: "WOMEN", category_id: category.id, unit_id: unit.id, size_id: size.id },
    });
    await prisma.forecast.create({
      data: {
        item_id: item.id, item_type: "FG", month: 10, year: 2026, base_forecast: new Prisma.Decimal(999), final_forecast: new Prisma.Decimal(999),
        forecast_for: anchorDate(10, 2026), generated_in: anchorDate(10, 2026),
      },
    });
    await prisma.fGSafetyStock.create({
      data: {
        item_id: item.id, item_type: "FG", month: 10, year: 2026, mean_absolute_error: new Prisma.Decimal(0),
        safety_stock_quantity: new Prisma.Decimal(77), safety_stock_ratio: new Prisma.Decimal(0), z_value_used: new Prisma.Decimal(1.65),
      },
    });

    const projection = await loadBomProjection(prisma, [fg.id, item.id], ANCHOR);

    expect([...projection.keys()]).toEqual([fg.id]);
    expect(projection.get(fg.id)?.projection.forecast[0]?.amount).toEqual({ available: true, value: 100 });
    expect(projection.get(fg.id)?.projection.safety_stock).toEqual({ available: true, value: 8 });
  });

  test("uses canonical gross Forecast with legacy allocation; a Model M1 row outside the first month of its run takes the Safety FC (BR4)", async () => {
    const fg = await createFG("GENERAL");
    await createForecast(fg.id, 10, 2026, { base: 100, final: 100 });
    await createForecast(fg.id, 11, 2026, { base: 200, final: 200, status: "FINALIZED" });
    await createForecast(fg.id, 1, 2027, { base: 50, final: 50 });
    await createSafety(fg.id, 10, 2026, 8);
    await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "BOM-FC-LOC", period_month: anchorDate(10, 2026), qty: 30 } });

    const projection = await loadBomProjection(prisma, [fg.id], ANCHOR);
    const entry = projection.get(fg.id);
    expect(entry).toBeDefined();

    // L234: the old lines compared the BOM projection with the Forecast list row of the same old FG. The list reads FG items
    // only (S8 BR5), so an old FG never shows there. The mapper both use is covered by forecast.mapper.test.ts.
    expect(entry!.projection.forecast.map(row => row.amount)).toEqual([70, 200, 0, 50].map(value => ({ available: true, value })));
    expect(entry!.projection.forecast[0]?.amount).toEqual({ available: true, value: 70 });
    expect(entry!.projection.forecast[2]?.amount).toEqual({ available: true, value: 0 });
    // The M1 row is Model and not the first month of its run (is_actionable false): S = 0, the line is ROUND(8).
    expect(entry!.projection.safety_stock).toEqual({ available: true, value: 8 });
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

    // L234: the list comparison (gross 80 on the Forecast list) is gone for the same reason; see the test above.
    expect(entry!.projection.forecast.map(row => row.amount)).toEqual([80, 0, 0, 0].map(value => ({ available: true, value })));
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

  test("FG Forecast active, Model M1 row outside the first month of its run: M1 keeps the stored Final, the safety line is ROUND(Safety FC) (BR2, BR4)", async () => {
    const fg = await createFG("SAFETY-MODEL");
    // is_actionable is false (the fixture default), so S = 0 and the stored Final M1 stays the M1 read.
    await createForecast(fg.id, 10, 2026, { base: 1000, final: 1150, model: "LINEAR_REGRESSION" });
    await createSafety(fg.id, 10, 2026, 150);

    const entry = (await loadBomProjection(prisma, [fg.id], ANCHOR)).get(fg.id);

    expect(entry?.projection.forecast[0]?.amount).toEqual({ available: true, value: 1150 });
    expect(entry?.projection.safety_stock).toEqual({ available: true, value: 150 });
  });

  test("FG Forecast active, Others: the safety line is 0 even with an FC Safety row (BR4)", async () => {
    const withRow = await createModelFg("OTHERS-FC", { ...COMMON, isOthers: true });
    const withoutRow = await createFG("OTHERS-NOFC", { isOthers: true });
    await createForecast(withoutRow.id, 11, 2026, { base: 100 });
    await createIssuance(withoutRow.id, "OTHERS_NOFC", [100, 80, 60]);

    const projection = await loadBomProjection(prisma, [withRow.id, withoutRow.id], NOV, new Map(), undefined, new Set([withRow.id]));

    expect(projection.get(withRow.id)?.grossForecast?.[0]?.amount).toEqual({ available: true, value: 300 });
    expect(projection.get(withRow.id)?.projection.safety_stock).toEqual({ available: true, value: 0 });
    expect(projection.get(withoutRow.id)?.projection.safety_stock).toEqual({ available: true, value: 0 });
  });

  test("method-scope AC9: FG Forecast inactive, an FG Others has safety line 0: no 25% fallback, no % Safety (BR4)", async () => {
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

  test("Toko and Gudang go into every PERCENTAGE month before the allocation; anchor group members get none (BR4, BR9, BR24)", async () => {
    const regular = await createFG("ADD-REGULAR");
    const member = await createFG("ADD-MEMBER");
    for (const fg of [regular, member]) {
      await createForecast(fg.id, 10, 2026, { base: 1000, model: "PERCENTAGE" });
      await createForecast(fg.id, 11, 2026, { base: 900, model: "PERCENTAGE" });
      await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "BOM-FC-LOC", period_month: anchorDate(10, 2026), qty: 500 } });
    }
    await createIssuance(regular.id, "ADD_REGULAR", [700, 800]);
    await createIssuance(member.id, "ADD_MEMBER", [700, 800]);
    await pinSetting({ warehouse_percentage: 20 });
    const outlet = new Map([[regular.code, 120], [member.code, 120]]);

    const projection = await loadBomProjection(prisma, [regular.id, member.id], ANCHOR, outlet, new Set([member.id]));

    // Regular: 1000 + Toko 120 + Gudang 160 − stock 500 = 780. M2 is PERCENTAGE, so it gets 900 + 280 = 1180 (BR24).
    expect(projection.get(regular.id)!.projection.forecast.map((row) => row.amount.value)).toEqual([780, 1180, 0, 0]);
    // Member: gross forecast, no Toko, no Gudang.
    expect(projection.get(member.id)!.projection.forecast.map((row) => row.amount.value)).toEqual([1000, 900, 0, 0]);

    await pinSetting({ warehouse_percentage: 0 });
    const off = await loadBomProjection(prisma, [regular.id], ANCHOR, new Map());
    expect(off.get(regular.id)!.projection.forecast.map((row) => row.amount.value)).toEqual([500, 900, 0, 0]);
  });

  test("method-scope AC16: Toko and Gudang follow the M1 model: 1,210 for PERCENTAGE, 1,000 for LINEAR_REGRESSION (BR3)", async () => {
    const percentage = await createFG("AC16-PCT");
    const linear = await createFG("AC16-LR");
    await createForecast(percentage.id, 10, 2026, { base: 1000, model: "PERCENTAGE" });
    await createForecast(linear.id, 10, 2026, { base: 1000, model: "LINEAR_REGRESSION" });
    await createIssuance(percentage.id, "AC16_PCT", [700, 800]);
    await createIssuance(linear.id, "AC16_LR", [700, 800]);
    await pinSetting({ warehouse_percentage: 20 });
    const outlet = new Map([[percentage.code, 50], [linear.code, 50]]);

    const projection = await loadBomProjection(prisma, [percentage.id, linear.id], ANCHOR, outlet);

    // Gudang = ROUND(800 × 20 ÷ 100) = 160; Toko 50; opening stock 0.
    expect(projection.get(percentage.id)!.projection.forecast[0]?.amount.value).toBe(1210);
    expect(projection.get(linear.id)!.projection.forecast[0]?.amount.value).toBe(1000);
  });

  test("an FG Others gets no Toko and no Gudang; a PERCENTAGE M2 of an FG without an M1 row gets 280 (BR3, BR4, BR24)", async () => {
    const others = await createFG("ADD-OTHERS", { isOthers: true });
    const noRow = await createFG("ADD-NOROW");
    await createForecast(others.id, 10, 2026, { base: 1000, model: "PERCENTAGE" });
    await createForecast(noRow.id, 11, 2026, { base: 900, model: "PERCENTAGE" });
    await createIssuance(others.id, "ADD_OTHERS", [700, 800]);
    await createIssuance(noRow.id, "ADD_NOROW", [700, 800]);
    await pinSetting({ warehouse_percentage: 20 });
    const outlet = new Map([[others.code, 120], [noRow.code, 120]]);

    const projection = await loadBomProjection(prisma, [others.id, noRow.id], ANCHOR, outlet);

    expect(projection.get(others.id)!.projection.forecast.map((row) => row.amount.value)).toEqual([1000, 0, 0, 0]);
    // noRow has no M1 row, so M1 gets 0. Its M2 is PERCENTAGE: 900 + Toko 120 + Gudang 160 = 1180 (BR24).
    expect(projection.get(noRow.id)!.projection.forecast.map((row) => row.amount.value)).toEqual([0, 1180, 0, 0]);
  });

  test("fg-safety-stock AC29: a Model M1 gets no Toko and Gudang; a PERCENTAGE M2 gets 280 before the opening stock runs (BR24, BR26)", async () => {
    const fg = await createFG("AC29");
    await createForecast(fg.id, 10, 2026, { base: 1000, final: 1000, model: "LINEAR_REGRESSION" });
    await createForecast(fg.id, 11, 2026, { base: 900, model: "PERCENTAGE" });
    // Sales M−1 (September) is 800, so Gudang = ROUND(800 × 20 ÷ 100) = 160. Toko 120 comes from the outlet map.
    await createIssuance(fg.id, "AC29", [700, 800]);
    await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "BOM-FC-LOC", period_month: anchorDate(10, 2026), qty: 500 } });
    await pinSetting({ warehouse_percentage: 20 });
    const outlet = new Map([[fg.code, 120]]);

    const entry = (await loadBomProjection(prisma, [fg.id], ANCHOR, outlet, undefined, new Set([fg.id]))).get(fg.id)!;

    expect(entry.grossForecast!.map((row) => row.amount.value)).toEqual([1000, 1180, 0, 0]);
    expect(entry.projection.forecast.map((row) => row.amount.value)).toEqual([500, 1180, 0, 0]);
  });

  test("fg-safety-stock AC30: a window that starts in January 2027 takes Gudang 180 from the December 2026 issuance; both PERCENTAGE months get it (BR2, BR24, BR26)", async () => {
    const fg = await createFG("AC30");
    await createForecast(fg.id, 1, 2027, { base: 900, model: "PERCENTAGE" });
    await createForecast(fg.id, 2, 2027, { base: 950, model: "PERCENTAGE" });
    const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL_PREFIX}AC30`, name: "BOM actual", created_by: ACTOR } });
    await prisma.fGIssuance.create({ data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 12, qty: 900, created_by: ACTOR } });
    await pinSetting({ warehouse_percentage: 20 });

    const projection = await loadBomProjection(prisma, [fg.id], { start_month: 1, start_year: 2027, horizon: 2 }, new Map());

    // Gudang = ROUND(900 × 20 ÷ 100) = 180; Toko 0 (no Outlet Sales file for December); opening stock 0.
    expect(projection.get(fg.id)!.projection.forecast.map((row) => row.amount.value)).toEqual([1080, 1130]);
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

// percentage-settings (T10): the BOM projection reads the Top 6 and Lainnya scopes and gates Toko and Gudang with the
// effective classification, like the Forecast FG list and detail (BR8, BR13).
describe("loadBomProjection — Safety Stock Gudang per scope (percentage-settings)", () => {
  const GROUP_PREFIX = "bom-fc-group-";
  const values = (months: { amount: { value: number | null } }[] | undefined) => months?.map((row) => row.amount.value);
  afterEach(async () => {
    await cleanup();
    await prisma.forecastGroup.deleteMany({ where: { name_key: { startsWith: GROUP_PREFIX } } });
  });

  async function createGroupFg(suffix: string, label: string, salesSeptember: number) {
    const group = await prisma.forecastGroup.create({ data: { name: `Group ${label}`, name_key: `${GROUP_PREFIX}${label}` } });
    const fg = await createFG(suffix);
    await prisma.finishGoodForecastParam.create({ data: { fg_id: fg.id, forecast_group_id: group.id } });
    await createIssuance(fg.id, suffix.replaceAll("-", "_"), [salesSeptember]);
    return fg;
  }

  async function createPercentageWindow(fgId: string, bases: number[], status: "DRAFT" | "FINALIZED" = "DRAFT") {
    for (const [index, base] of bases.entries()) {
      await createForecast(fgId, ((9 + index) % 12) + 1, 2026 + Math.floor((9 + index) / 12), { base, model: "PERCENTAGE", status });
    }
  }

  test("Recommendation Sementara: no Toko and Gudang; a Top 6 MAIN_BOTTLE FG takes Safety FC + avg (%Safety + 100), a SINGLE FG keeps it", async () => {
    const main = await createGroupFg("TMP-MB", "tmp", 800);
    const single = await createFG("TMP-SGL");
    const group = await prisma.forecastGroup.findFirstOrThrow({ where: { name_key: `${GROUP_PREFIX}tmp` } });
    await prisma.finishGoodForecastParam.update({ where: { fg_id: main.id }, data: { forecast_role: "MAIN_BOTTLE", safety_percentage: 200 } });
    await prisma.finishGoodForecastParam.create({ data: { fg_id: single.id, forecast_group_id: group.id, forecast_role: "SINGLE", safety_percentage: 200 } });
    for (const fg of [main, single]) {
      await createPercentageWindow(fg.id, [1000, 1000, 1000, 1000]);
      await prisma.fGSafetyStock.create({ data: {
        fg_id: fg.id, month: ANCHOR.start_month, year: ANCHOR.start_year, mean_absolute_error: 0, safety_stock_quantity: 800,
        safety_stock_ratio: 0, z_value_used: 0, avg_forecast: 400,
      } });
    }
    await pinSetting({ top6: { percentage: 20, window: 1, months: 6 } });
    const toko = new Map([[main.code, 120], [single.code, 120]]);

    const plain = await loadBomProjection(prisma, [main.id, single.id], ANCHOR, toko);
    const temporary = await loadBomProjection(prisma, [main.id, single.id], ANCHOR, toko, undefined, undefined, undefined, true);

    // Forecast FG: Toko 120 + Gudang 20 % of 800 = 280 in every month; the stored Safety FC is 800.
    expect(values(plain.get(main.id)!.projection.forecast)).toEqual([1280, 1280, 1280, 1280]);
    expect(plain.get(main.id)!.projection.safety_stock.value).toBe(800);
    // Sementara: the stored forecast, and 800 + 400 = 400 × (200 + 100) ÷ 100 for the Top 6 Main Bottle.
    expect(values(temporary.get(main.id)!.projection.forecast)).toEqual([1000, 1000, 1000, 1000]);
    expect(temporary.get(main.id)!.projection.safety_stock.value).toBe(1200);
    expect(values(temporary.get(single.id)!.projection.forecast)).toEqual([1000, 1000, 1000, 1000]);
    expect(temporary.get(single.id)!.projection.safety_stock.value).toBe(800);
  });

  test("AC8: a Lainnya FG with n 3 and a window of 4 months projects 780, 1,280, 1,280, 1,000; the paired gross is 1,280, 1,280, 1,280, 1,000", async () => {
    const fg = await createFG("AC8");
    await createPercentageWindow(fg.id, [1000, 1000, 1000, 1000]);
    await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "BOM-FC-LOC", period_month: anchorDate(10, 2026), qty: 500 } });
    // Gudang = 20 % of the mean of the 4 months (800 each) = 160; Toko 120 from the outlet map; Sales M−1 is the last month.
    await createIssuance(fg.id, "AC8", [800, 800, 800, 800]);
    await pinSetting({ others: { percentage: 20, window: 4, months: 3 } });

    const entry = (await loadBomProjection(prisma, [fg.id], ANCHOR, new Map([[fg.code, 120]]), undefined, new Set([fg.id]))).get(fg.id)!;

    // The gross forecast of a paired FG keeps no stock allocation; the net forecast starts from the same gross (BR8).
    expect(values(entry.grossForecast)).toEqual([1280, 1280, 1280, 1000]);
    expect(values(entry.projection.forecast)).toEqual([780, 1280, 1280, 1000]);
    // The shown history stays at 4 months.
    expect(entry.projection.history.map((row) => row.amount.value)).toEqual([800, 800, 800, 800]);
  });

  test("a Top 6 group FG and a Lainnya FG take their own scope: n 6 gives 4 months of 160, n 1 gives M1 only (BR1, BR8)", async () => {
    const top = await createGroupFg("SCOPE-TOP", "top", 800);
    const other = await createFG("SCOPE-OTHER");
    await createIssuance(other.id, "SCOPE_OTHER", [500]);
    await createPercentageWindow(top.id, [1000, 1000, 1000, 1000]);
    await createPercentageWindow(other.id, [1000, 1000, 1000, 1000]);
    await pinSetting({ top6: { percentage: 20, window: 1, months: 6 }, others: { percentage: 10, window: 1, months: 1 } });

    const projection = await loadBomProjection(prisma, [top.id, other.id], ANCHOR, new Map());

    // The group is the only one with Sales M−1 above 0, so it has rank 1. The FG without a group takes Lainnya: 10 % of 500 = 50, M1 only.
    expect(values(projection.get(top.id)!.projection.forecast)).toEqual([1160, 1160, 1160, 1160]);
    expect(values(projection.get(other.id)!.projection.forecast)).toEqual([1050, 1000, 1000, 1000]);
  });

  test("AC17 (percentage-settings): the AC8 FG in a FINALIZED period that moved to Others since the snapshot keeps 780, 1,280, 1,280, 1,000 in the BOM projection (BR13, n 3)", async () => {
    // The AC8 fixture: four PERCENTAGE rows, Lainnya p 20 and n 3 with a window of 4 months, stock 500, Toko 120, Sales 800 each month.
    const fg = await createFG("AC17-FWD");
    await createPercentageWindow(fg.id, [1000, 1000, 1000, 1000], "FINALIZED");
    await prisma.forecast.updateMany({ where: { fg_id: fg.id }, data: { is_others_snapshot: false } });
    await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "BOM-FC-LOC", period_month: anchorDate(10, 2026), qty: 500 } });
    await createIssuance(fg.id, "AC17_FWD", [800, 800, 800, 800]);
    await pinSetting({ others: { percentage: 20, window: 4, months: 3 } });
    const read = async () => (await loadBomProjection(prisma, [fg.id], ANCHOR, new Map([[fg.code, 120]]))).get(fg.id)!;
    expect(values((await read()).projection.forecast)).toEqual([780, 1280, 1280, 1000]);

    // The master flag moves after the FINALIZED snapshot: the projection keeps addition 280 (Toko 120 + Gudang 160) and Need Produce 780.
    await prisma.finishGood.update({ where: { id: fg.id }, data: { is_others: true } });
    const entry = await read();

    expect(values(entry.projection.forecast)).toEqual([780, 1280, 1280, 1000]);
  });

  test("C1: a sales window of 5 months averages the five months: Gudang 136, not 120 from Sales M−1 or from a 4-month load (BR4, BR8)", async () => {
    const fg = await createFG("WIN5");
    await createPercentageWindow(fg.id, [1000, 1000, 1000, 1000]);
    // Months May–Sep 2026: 1,000, 600, 600, 600, 600 → 3,400 × 20 ÷ (5 × 100) = 136. Sales M−1 alone gives 120; the last 4 months give 120.
    await createIssuance(fg.id, "WIN5", [1000, 600, 600, 600, 600]);
    await pinSetting({ others: { percentage: 20, window: 5, months: 3 } });

    const entry = (await loadBomProjection(prisma, [fg.id], ANCHOR, new Map())).get(fg.id)!;

    // Toko 0 (empty map); n 3 gives the addition to M1–M3 only.
    expect(values(entry.projection.forecast)).toEqual([1136, 1136, 1136, 1000]);
    // The display window stays at four months.
    expect(entry.projection.history.map((row) => row.amount.value)).toEqual([600, 600, 600, 600]);
  });

  test("AC17 reverse: a FINALIZED Others FG that moved to regular gets no addition (BR13)", async () => {
    const fg = await createFG("AC17-REV", { isOthers: false });
    await createPercentageWindow(fg.id, [1000, 1000], "FINALIZED");
    await prisma.forecast.updateMany({ where: { fg_id: fg.id }, data: { is_others_snapshot: true } });
    await createIssuance(fg.id, "AC17_REV", [800]);
    await pinSetting({ warehouse_percentage: 20 });

    const entry = (await loadBomProjection(prisma, [fg.id], ANCHOR, new Map([[fg.code, 120]]))).get(fg.id)!;

    expect(values(entry.projection.forecast)).toEqual([1000, 1000, 0, 0]);
  });

  /** The real database; `ranks()` counts the rank queries of the projection (S22). */
  const countRankQueries = () => {
    let ranks = 0;
    const db = new Proxy(prisma, {
      get(target, property): unknown {
        const value: unknown = Reflect.get(target, property, target);
        if (property !== "$queryRaw" || typeof value !== "function") return typeof value === "function" ? value.bind(target) : value;
        return (...args: unknown[]) => {
          if (Array.isArray(args[0]) && args[0].join("").includes('"ranked"')) ranks += 1;
          return Reflect.apply(value, target, args);
        };
      },
    });
    return { db, ranks: () => ranks };
  };

  test("S22: a batch whose effective classification is Others runs no rank query and gets no addition (BR13)", async () => {
    // Live flag regular, FINALIZED M1 snapshot Others, and a forecast group: only the effective classification keeps the rank query away.
    const fg = await createGroupFg("S22-OTH", "s22oth", 800);
    await createPercentageWindow(fg.id, [1000, 1000], "FINALIZED");
    await prisma.forecast.updateMany({ where: { fg_id: fg.id }, data: { is_others_snapshot: true } });
    await pinSetting({ warehouse_percentage: 20 });
    const probe = countRankQueries();

    const entry = (await loadBomProjection(probe.db, [fg.id], ANCHOR, new Map())).get(fg.id)!;

    expect(values(entry.projection.forecast)).toEqual([1000, 1000, 0, 0]);
    expect(probe.ranks()).toBe(0);
  });

  test("S22: a batch of FG without a forecast group runs no rank query and still gets the Lainnya addition", async () => {
    const fg = await createFG("S22-UNG");
    await createPercentageWindow(fg.id, [1000, 1000]);
    await createIssuance(fg.id, "S22_UNG", [800]);
    await pinSetting({ warehouse_percentage: 20 });
    const probe = countRankQueries();

    const entry = (await loadBomProjection(probe.db, [fg.id], ANCHOR, new Map())).get(fg.id)!;

    expect(values(entry.projection.forecast)).toEqual([1160, 1160, 0, 0]);
    expect(probe.ranks()).toBe(0);
  });

  test("S22: a batch with one grouped candidate runs one rank query", async () => {
    const top = await createGroupFg("S22-GRP", "s22", 800);
    await createPercentageWindow(top.id, [1000, 1000]);
    await pinSetting({ warehouse_percentage: 20 });
    const probe = countRankQueries();

    await loadBomProjection(probe.db, [top.id], ANCHOR, new Map());

    expect(probe.ranks()).toBe(1);
  });

  test("AC23: the BOM safety line stays 145 for any scope setting while FG Forecast is inactive (AVG_SALES)", async () => {
    const fg = await createFG("AC23");
    await createForecast(fg.id, 10, 2026, { base: 1000, model: "PERCENTAGE" });
    await createIssuance(fg.id, "AC23", [600, 650, 700, 750, 800]);
    await prisma.finishGoodForecastParam.create({ data: { fg_id: fg.id, z_value: 1.65, lead_time: 30, safety_percentage: 20 } });
    await pinSetting({ fg_forecast_active: false, safety_window_months: 4, top6: { percentage: 50, window: 4, months: 6 }, others: { percentage: 50, window: 4, months: 6 } });

    const entry = (await loadBomProjection(prisma, [fg.id], ANCHOR, new Map())).get(fg.id);

    expect(entry?.projection.safety_stock).toEqual({ available: true, value: 145 });
  });

  test("the safety context carries FG Forecast state and the safety window, and the BOM safety mode follows from it", async () => {
    const { deriveBomSafetyMode } = await import("../../../modules/application/forecast/recipe/recipe-bom.shared.js");
    await pinSetting({ fg_forecast_active: false, safety_window_months: 6 });

    const context = await loadForecastSafetyContext(prisma, { year: 2026, month: 10 });

    expect(context).toMatchObject({ fgForecastActive: false, safetyWindowMonths: 6 });
    expect(deriveBomSafetyMode(context)).toEqual({ source: "AVG_SALES", windowMonths: 6 });
    await pinSetting({ fg_forecast_active: true, safety_window_months: 4 });
    expect(deriveBomSafetyMode(await loadForecastSafetyContext(prisma, { year: 2026, month: 10 }))).toEqual({ source: "FORECAST", windowMonths: 4 });
  });

  test("a given safetyContext wins over the map and costs no settings read (N5)", async () => {
    const fg = await createFG("CONTEXT");
    await createPercentageWindow(fg.id, [1000, 1000]);
    await createIssuance(fg.id, "CONTEXT", [800]);
    await pinSetting({ warehouse_percentage: 20 });
    const context = await loadForecastSafetyContext(prisma, { year: 2026, month: 10 });
    let settingReads = 0;
    const counting = new Proxy(prisma, {
      get(target, property): unknown {
        const value: unknown = Reflect.get(target, property, target);
        if (property === "forecastSetting") {
          return new Proxy(value as object, {
            get(delegate, method): unknown {
              const member: unknown = Reflect.get(delegate, method, delegate);
              return typeof member === "function" ? (...args: unknown[]) => { settingReads += 1; return Reflect.apply(member, delegate, args); } : member;
            },
          });
        }
        return typeof value === "function" ? value.bind(target) : value;
      },
    });

    const entry = (await loadBomProjection(counting, [fg.id], ANCHOR, new Map([[fg.code, 999]]), undefined, undefined, context)).get(fg.id)!;

    // The context holds Toko 0 (no Outlet Sales file), so the map value 999 is ignored: 1,000 + Gudang 160 in M1 and M2.
    expect(values(entry.projection.forecast)).toEqual([1160, 1160, 0, 0]);
    expect(settingReads).toBe(0);
  });
});

// rm-model-safety: the common data of the README acceptance criteria. FG X, period 11/2026, M1 row
// LINEAR_REGRESSION and the first month of its run, Base M1 200, Safety FC 70, % sistem 35, % manual 5,
// Manual Ratio 10, stored Final M1 300, M2 90, M3 95, M4 95, FG opening stock 0.
const NOV = { start_month: 11, start_year: 2026, horizon: 4 };
const LATER_MONTHS = [{ month: 12, year: 2026 }, { month: 1, year: 2027 }, { month: 2, year: 2027 }];
const BOM_BOUND_MESSAGE = "Hasil perhitungan BOM melebihi batas angka yang didukung";

type ModelFgInput = {
  base: string;
  final: string;
  actionable: boolean;
  manualRatio?: string;
  later?: number[];
  safety?: { quantity: string; ratio: string; additional: string } | null;
  stock?: number;
  isOthers?: boolean;
};

const COMMON: ModelFgInput = {
  base: "200",
  final: "300",
  actionable: true,
  manualRatio: "10",
  later: [90, 95, 95],
  safety: { quantity: "70", ratio: "35", additional: "5" },
  stock: 0,
};

async function createModelFg(suffix: string, input: ModelFgInput) {
  const fg = await createFG(suffix, { isOthers: input.isOthers });
  await prisma.forecast.create({
    data: {
      fg_id: fg.id,
      month: 11,
      year: 2026,
      base_forecast: new Prisma.Decimal(input.base),
      final_forecast: new Prisma.Decimal(input.final),
      additional_ratio: new Prisma.Decimal(input.manualRatio ?? "0"),
      model_used: "LINEAR_REGRESSION",
      is_actionable: input.actionable,
      status: "DRAFT",
      forecast_for: anchorDate(11, 2026),
      generated_in: anchorDate(11, 2026),
    },
  });
  for (const [index, final] of (input.later ?? []).entries()) {
    const { month, year } = LATER_MONTHS[index]!;
    await createForecast(fg.id, month, year, { base: final, final });
  }
  if (input.safety) {
    await prisma.fGSafetyStock.create({
      data: {
        fg_id: fg.id,
        month: 11,
        year: 2026,
        mean_absolute_error: new Prisma.Decimal(0),
        safety_stock_quantity: new Prisma.Decimal(input.safety.quantity),
        safety_stock_ratio: new Prisma.Decimal(input.safety.ratio),
        additional_ratio: new Prisma.Decimal(input.safety.additional),
        z_value_used: new Prisma.Decimal(1.65),
      },
    });
  }
  if (input.stock) {
    await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: "BOM-FC-LOC", period_month: anchorDate(11, 2026), qty: input.stock } });
  }
  return fg;
}

/** Reads one FG through the PS1 path, so `m1Read` is the unrounded M1 read before the stock allocation (N2). */
async function readModelFg(fgId: string) {
  const entry = (await loadBomProjection(prisma, [fgId], NOV, new Map(), undefined, new Set([fgId]))).get(fgId);
  if (!entry) throw new Error("the FG has no projection");
  return {
    m1Read: entry.grossForecast?.[0]?.amount.value,
    net: entry.projection.forecast.map((row) => row.amount.value),
    safety: entry.projection.safety_stock.value,
  };
}

/** Counts `fGSafetyStock.findMany` calls; every other call goes to the real client unchanged. */
const countSafetyQueries = (database: typeof prisma): { db: typeof prisma; calls: () => number } => {
  let calls = 0;
  const db = new Proxy(database, {
    get(target, property): unknown {
      const value: unknown = Reflect.get(target, property, target);
      if (property !== "fGSafetyStock" || typeof value !== "object" || value === null) {
        return typeof value === "function" ? value.bind(target) : value;
      }
      return new Proxy(value, {
        get(delegate, method): unknown {
          const member: unknown = Reflect.get(delegate, method, delegate);
          if (method !== "findMany" || typeof member !== "function") return member;
          return (...args: unknown[]) => {
            calls += 1;
            return Reflect.apply(member, delegate, args);
          };
        },
      });
    },
  });
  return { db, calls: () => calls };
};

describe("loadBomProjection — Model safety line (rm-model-safety)", () => {
  test("AC1: S = 80 leaves M1: M1 read 220, net 220, 90, 95, 95, safety line 80 (BR2, BR3, BR4)", async () => {
    const fg = await createModelFg("AC1", COMMON);

    const values = await readModelFg(fg.id);

    expect(values).toEqual({ m1Read: 220, net: [220, 90, 95, 95], safety: 80 });
  });

  test("AC3: a planner Final M1 of 400 reads 320; the safety line stays 80 (BR3)", async () => {
    const fg = await createModelFg("AC3", { ...COMMON, final: "400" });

    const values = await readModelFg(fg.id);

    expect(values).toEqual({ m1Read: 320, net: [320, 90, 95, 95], safety: 80 });
  });

  test.each(["50", "0"])("AC4: a planner Final M1 of %s reads 0; the safety line keeps the full 80 (BR3, BR4)", async (final) => {
    const fg = await createModelFg(`AC4-${final}`, { ...COMMON, final });

    const values = await readModelFg(fg.id);

    expect(values).toEqual({ m1Read: 0, net: [0, 90, 95, 95], safety: 80 });
  });

  test("AC6: an M1 row outside the first month of its run keeps M1 150 and takes ROUND(Safety FC) 70 (BR2, BR4)", async () => {
    const fg = await createModelFg("AC6", { base: "150", final: "150", actionable: false, safety: { quantity: "70", ratio: "35", additional: "0" } });

    const values = await readModelFg(fg.id);

    expect(values).toEqual({ m1Read: 150, net: [150, 0, 0, 0], safety: 70 });
  });

  test("AC7: FG opening stock 1,000 covers every month but does not reduce the safety line 70 (BR5)", async () => {
    const fg = await createModelFg("AC7", {
      base: "200",
      final: "270",
      actionable: true,
      later: [100, 100, 100],
      safety: { quantity: "50", ratio: "35", additional: "0" },
      stock: 1000,
    });

    const values = await readModelFg(fg.id);

    expect(values).toEqual({ m1Read: 200, net: [0, 0, 0, 0], safety: 70 });
  });

  test.each([
    { manual: "-50", final: "170", m1Read: 170 },
    { manual: "-100", final: "70", m1Read: 70 },
  ])("AC8: % manual $manual gives S = 0: M1 read equals Final $final, safety line 0 (BR2, AB2)", async ({ manual, final, m1Read }) => {
    const fg = await createModelFg(`AC8${manual}`, { base: "200", final, actionable: true, safety: { quantity: "70", ratio: "35", additional: manual } });

    const values = await readModelFg(fg.id);

    expect(values).toEqual({ m1Read, net: [m1Read, 0, 0, 0], safety: 0 });
  });

  test("AC9 d: the global method PERCENTAGE does not change the rule; the M1 row model decides (BR1)", async () => {
    const fg = await createModelFg("AC9D", COMMON);
    await pinSetting({ forecast_method: "PERCENTAGE" });

    const values = await readModelFg(fg.id);

    expect(values).toEqual({ m1Read: 220, net: [220, 90, 95, 95], safety: 80 });
  });

  test("AC10 a: FG Forecast inactive keeps BR8b: safety line 145 and M1 read 300 (BR8)", async () => {
    const fg = await createModelFg("AC10A", COMMON);
    const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL_PREFIX}AC10A`, name: "BOM actual", created_by: ACTOR } });
    await prisma.fGIssuance.createMany({
      data: [650, 700, 750, 800].map((qty, index) => ({ fg_id: fg.id, channel_id: channel.id, year: 2026, month: 7 + index, qty, created_by: ACTOR })),
    });
    await prisma.finishGoodForecastParam.create({ data: { fg_id: fg.id, z_value: 1.65, lead_time: 30, safety_percentage: 20 } });
    await pinSetting({ fg_forecast_active: false, safety_window_months: 4 });

    const values = await readModelFg(fg.id);

    // ROUND((650 + 700 + 750 + 800) ÷ 4 × 20 ÷ 100) = ROUND(145) = 145.
    expect(values).toEqual({ m1Read: 300, net: [300, 90, 95, 95], safety: 145 });
  });

  test("AC14: FG opening stock 250 runs on the M1 read: net 0, 60, 95, 95, safety line 80 (BR3, BR5)", async () => {
    const fg = await createModelFg("AC14", { ...COMMON, stock: 250 });

    const values = await readModelFg(fg.id);

    expect(values).toEqual({ m1Read: 220, net: [0, 60, 95, 95], safety: 80 });
  });

  test("AC17 a: S = 0.5 gives M1 read 9.5, net M1 ROUND(9.5) = 10, safety line ROUND(0.5) = 1 (BR3, BR4)", async () => {
    const fg = await createModelFg("AC17A", { base: "10", final: "10", actionable: true, safety: { quantity: "3", ratio: "5", additional: "0" } });

    const values = await readModelFg(fg.id);

    expect(values).toEqual({ m1Read: 9.5, net: [10, 0, 0, 0], safety: 1 });
  });

  test("AC17 b: S = 125 × 0.40 ÷ 100 = 0.5 exactly in Decimal rounds half up to 1; M1 read 125 (BR4, D07)", async () => {
    const fg = await createModelFg("AC17B", { base: "125", final: "125.5", actionable: true, safety: { quantity: "3", ratio: "0.04", additional: "0.36" } });

    const values = await readModelFg(fg.id);

    expect(values).toEqual({ m1Read: 125, net: [125, 0, 0, 0], safety: 1 });
  });

  test("AC17 c: a Safety FC of 4,503,599,627,370,495.49 rounds to …495 before any number conversion (BR4, D07)", async () => {
    const fg = await createModelFg("AC17C", { base: "10", final: "10", actionable: false, safety: { quantity: "4503599627370495.49", ratio: "35", additional: "0" } });

    const values = await readModelFg(fg.id);

    expect(values).toEqual({ m1Read: 10, net: [10, 0, 0, 0], safety: 4503599627370495 });
  });

  test("AC18 a: a legacy Final M1 of −5 reads 0; the safety line is 35 (BR3, BR4)", async () => {
    const fg = await createModelFg("AC18A", { base: "100", final: "-5", actionable: true, safety: { quantity: "1", ratio: "35", additional: "0" } });

    const values = await readModelFg(fg.id);

    expect(values).toEqual({ m1Read: 0, net: [0, 0, 0, 0], safety: 35 });
  });

  test("AC18 b: % manual 999.99 gives S = 10,349.9: M1 read 0, safety line 10,350 (BR2, BR4)", async () => {
    const fg = await createModelFg("AC18B", { base: "1000", final: "1", actionable: true, safety: { quantity: "1", ratio: "35", additional: "999.99" } });

    const values = await readModelFg(fg.id);

    expect(values).toEqual({ m1Read: 0, net: [0, 0, 0, 0], safety: 10350 });
  });

  test("AC18 c: without an fg_safety_stocks row S = 0: M1 read 300, safety line 0 (BR2, BR4)", async () => {
    const fg = await createModelFg("AC18C", { ...COMMON, safety: null });

    const values = await readModelFg(fg.id);

    expect(values).toEqual({ m1Read: 300, net: [300, 90, 95, 95], safety: 0 });
  });

  test("AC18 d: S = 9,007,199,254,740,995 is above the safe integer and answers 400 (BR11)", async () => {
    const fg = await createModelFg("AC18D", { base: "900719925474099.50", final: "1000", actionable: true, safety: { quantity: "1", ratio: "35", additional: "965" } });

    const read = loadBomProjection(prisma, [fg.id], NOV, new Map());

    await expect(read).rejects.toMatchObject({ statusCode: 400, code: "BAD_REQUEST", message: BOM_BOUND_MESSAGE });
  });

  test("AC18 e: a rounded Safety FC of 9,007,199,254,740,992 is above the safe integer and answers 400 (BR11)", async () => {
    const fg = await createModelFg("AC18E", { base: "150", final: "150", actionable: false, safety: { quantity: "9007199254740992.00", ratio: "35", additional: "0" } });

    const read = loadBomProjection(prisma, [fg.id], NOV, new Map());

    await expect(read).rejects.toMatchObject({ statusCode: 400, code: "BAD_REQUEST", message: BOM_BOUND_MESSAGE });
  });

  // CODE review be r1 BA1: S needs more than the default 20 significant digits of Prisma.Decimal (D07).
  test("BA1: S = 964,017,301,489,927.81 × 934.34 ÷ 100 = 9,007,199,254,740,991.499954 rounds to the safe integer, not 400 (BR2, BR4, BR11)", async () => {
    // With 20 digits S becomes …991.5, the half-up line …992 is above the bound, and the read answers 400.
    const fg = await createModelFg("BA1", { base: "964017301489927.81", final: "1", actionable: true, safety: { quantity: "1", ratio: "35", additional: "899.34" } });

    const values = await readModelFg(fg.id);

    expect(values).toEqual({ m1Read: 0, net: [0, 0, 0, 0], safety: 9007199254740991 });
  });

  test("BA1: the M1 read keeps every digit of S: 999,900,000,000,000 − 999,899,999,999,999.990001 = 0.009999 (BR3)", async () => {
    // S = 999,999,999,999,999.99 × 99.99 ÷ 100 has 21 significant digits; 20 digits give …999.99 and an M1 read of 0.01.
    const fg = await createModelFg("BA1-M1", { base: "999999999999999.99", final: "999900000000000.00", actionable: true, safety: { quantity: "1", ratio: "35", additional: "64.99" } });

    const values = await readModelFg(fg.id);

    expect(values).toEqual({ m1Read: 0.009999, net: [0, 0, 0, 0], safety: 999900000000000 });
  });

  test("a member FG (grossFgIds) keeps the gross M1 300 and the safety line 0 (BR1, BR8)", async () => {
    const fg = await createModelFg("MEMBER", COMMON);

    const entry = (await loadBomProjection(prisma, [fg.id], NOV, new Map(), new Set([fg.id]))).get(fg.id);

    expect(entry?.projection.forecast.map((row) => row.amount.value)).toEqual([300, 90, 95, 95]);
    expect(entry?.projection.safety_stock).toEqual({ available: true, value: 0 });
  });

  test("reads fg_safety_stocks once per call for 1 FG and for 3 FG (D09, T09)", async () => {
    const fgs = await Promise.all(["COUNT-A", "COUNT-B", "COUNT-C"].map((suffix) => createModelFg(`SS-${suffix}`, COMMON)));

    const one = countSafetyQueries(prisma);
    const single = await loadBomProjection(one.db, [fgs[0]!.id], NOV, new Map());
    const three = countSafetyQueries(prisma);
    const many = await loadBomProjection(three.db, fgs.map((fg) => fg.id), NOV, new Map());

    expect(one.calls()).toBe(1);
    expect(three.calls()).toBe(1);
    expect(single.get(fgs[0]!.id)?.projection.safety_stock.value).toBe(80);
    expect(fgs.map((fg) => many.get(fg.id)?.projection.safety_stock.value)).toEqual([80, 80, 80]);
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
