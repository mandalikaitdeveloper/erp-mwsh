import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { loadBomProjection } from "../../../modules/application/forecast/recipe/recipe-bom.shared.js";
import type { BomProjectionMonth } from "../../../lib/planning/recipe-bom.utils.js";

// Forecast paired-fg-stock PS4a and plan note N1: a PS1 FG carries the net forecast and a clamped gross
// forecast built from the same projection, with the same safety addition and one safety line.
const ACTOR = "bom.paired-gross@test.local";
const FG_PREFIX = "BOM-PG-";
const CHANNEL_PREFIX = "BOM_PG_";
const ANCHOR = { start_month: 10, start_year: 2026, horizon: 4 };
const anchorDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));

// percentage-settings (T10): the BOM projection reads the scope columns; `warehouse_percentage` sets both scopes (sales window 1, n 12).
type PinnedSetting = {
  fg_forecast_active: boolean;
  safety_window_months: number;
  warehouse_safety_top6_percentage: number;
  warehouse_safety_top6_sales_window_months: number;
  warehouse_safety_top6_application_months: number;
  warehouse_safety_others_percentage: number;
  warehouse_safety_others_sales_window_months: number;
  warehouse_safety_others_application_months: number;
};
const DEFAULT_SETTING: PinnedSetting = {
  fg_forecast_active: true, safety_window_months: 4,
  warehouse_safety_top6_percentage: 0, warehouse_safety_top6_sales_window_months: 1, warehouse_safety_top6_application_months: 12,
  warehouse_safety_others_percentage: 0, warehouse_safety_others_sales_window_months: 1, warehouse_safety_others_application_months: 12,
};
let previousSetting: PinnedSetting | null = null;

const pinSetting = (values: { warehouse_percentage?: number } = {}) => {
  const percentage = values.warehouse_percentage ?? 0;
  const data = { ...DEFAULT_SETTING, warehouse_safety_top6_percentage: percentage, warehouse_safety_others_percentage: percentage };
  return prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
};

async function cleanup() {
  await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
  await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: CHANNEL_PREFIX } } });
}

beforeEach(async () => {
  await cleanup();
  previousSetting = await prisma.forecastSetting.findUnique({
    where: { id: 1 },
    select: {
      fg_forecast_active: true, safety_window_months: true,
      warehouse_safety_top6_percentage: true, warehouse_safety_top6_sales_window_months: true, warehouse_safety_top6_application_months: true,
      warehouse_safety_others_percentage: true, warehouse_safety_others_sales_window_months: true, warehouse_safety_others_application_months: true,
    },
  });
  await pinSetting();
});
afterEach(async () => {
  await cleanup();
  if (previousSetting) await prisma.forecastSetting.update({ where: { id: 1 }, data: previousSetting });
  else await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
});

async function createFG(suffix: string) {
  return prisma.finishGood.create({
    data: { code: `${FG_PREFIX}${suffix}`, slug: `${FG_PREFIX}${suffix}`.toLowerCase(), name: `BOM PG FG ${suffix}`, status: "ACTIVE", updated_by: ACTOR },
  });
}

// PERCENTAGE reads base_forecast; LINEAR_REGRESSION reads final_forecast.
async function createForecast(fgId: string, month: number, base: number, final = base, model: "PERCENTAGE" | "LINEAR_REGRESSION" = "PERCENTAGE") {
  await prisma.forecast.create({
    data: {
      fg_id: fgId,
      month,
      year: 2026,
      base_forecast: new Prisma.Decimal(base),
      final_forecast: new Prisma.Decimal(final),
      model_used: model,
      status: "DRAFT",
      forecast_for: anchorDate(month, 2026),
      generated_in: anchorDate(month, 2026),
    },
  });
}

async function createIssuance(fgId: string, suffix: string, quantities: number[]) {
  const channel = await prisma.issuanceChannel.create({ data: { code: `${CHANNEL_PREFIX}${suffix}`, name: "BOM PG actual", created_by: ACTOR } });
  await prisma.fGIssuance.createMany({
    data: quantities.map((qty, index) => ({ fg_id: fgId, channel_id: channel.id, year: 2026, month: 10 - quantities.length + index, qty, created_by: ACTOR })),
  });
}

async function createStock(fgId: string, qty: number) {
  await prisma.fGStock.create({ data: { fg_id: fgId, location_id: "BOM-PG-LOC", period_month: anchorDate(10, 2026), qty } });
}

const values = (months: BomProjectionMonth[] | undefined) => months?.map((row) => row.amount.value);

describe("loadBomProjection — paired gross forecast (PS4a)", () => {
  test("an FG in the paired set keeps the net forecast and adds a gross forecast with the same safety addition", async () => {
    const fg = await createFG("PAIRED");
    await createForecast(fg.id, 10, 1000);
    await createForecast(fg.id, 11, 900);
    await createStock(fg.id, 500);
    await createIssuance(fg.id, "PAIRED", [700, 800]);
    await prisma.fGSafetyStock.create({
      data: { fg_id: fg.id, month: 10, year: 2026, mean_absolute_error: 0, safety_stock_quantity: 75, safety_stock_ratio: 0, z_value_used: 1.65 },
    });
    await pinSetting({ warehouse_percentage: 20 });
    const outlet = new Map([[fg.code, 120]]);

    const withSetting = (await loadBomProjection(prisma, [fg.id], ANCHOR, outlet, undefined, new Set([fg.id]))).get(fg.id)!;
    const withoutSetting = (await loadBomProjection(prisma, [fg.id], ANCHOR, outlet)).get(fg.id)!;

    // BR24: M1 and M2 are PERCENTAGE rows, so each gets Toko 120 + Gudang 160. M1 gross 1000 + 280 = 1280.
    // M2 gross 900 + 280 = 1180. Stock 500 is used up by M1, so M2 net is 1180 too.
    // Net M1: 1280 − stock 500 = 780. Gross keeps no stock allocation.
    expect(values(withSetting.projection.forecast)).toEqual([780, 1180, 0, 0]);
    expect(values(withSetting.grossForecast)).toEqual([1280, 1180, 0, 0]);
    expect(withSetting.projection).toEqual(withoutSetting.projection);
    expect(withSetting.projection.safety_stock).toEqual({ available: true, value: 75 });
    expect(withoutSetting.grossForecast).toBeUndefined();
  });

  test("the gross forecast clamps a negative stored forecast at 0", async () => {
    const fg = await createFG("NEGATIVE");
    await createForecast(fg.id, 10, 100, -50, "LINEAR_REGRESSION");

    const entry = (await loadBomProjection(prisma, [fg.id], ANCHOR, new Map(), undefined, new Set([fg.id]))).get(fg.id)!;

    expect(values(entry.grossForecast)).toEqual([0, 0, 0, 0]);
  });

  test("a Model FG on the first month of its run: the paired gross and the net forecast both start from the M1 read (rm-model-safety BR3, BR7, N2)", async () => {
    const fg = await createFG("MODEL");
    // The README common data with FG opening stock 250: Base M1 200, % sistem 35, % manual 5, Final M1 300.
    await prisma.forecast.create({
      data: {
        fg_id: fg.id, month: 10, year: 2026, base_forecast: 200, final_forecast: 300, additional_ratio: 10,
        model_used: "LINEAR_REGRESSION", is_actionable: true, status: "DRAFT",
        forecast_for: anchorDate(10, 2026), generated_in: anchorDate(10, 2026),
      },
    });
    await createForecast(fg.id, 11, 90, 90, "LINEAR_REGRESSION");
    await createForecast(fg.id, 12, 95, 95, "LINEAR_REGRESSION");
    await createStock(fg.id, 250);
    await prisma.fGSafetyStock.create({
      data: { fg_id: fg.id, month: 10, year: 2026, mean_absolute_error: 0, safety_stock_quantity: 70, safety_stock_ratio: 35, additional_ratio: 5, z_value_used: 1.65 },
    });

    const entry = (await loadBomProjection(prisma, [fg.id], ANCHOR, new Map(), undefined, new Set([fg.id]))).get(fg.id)!;

    // S = 200 × (35 + 5) ÷ 100 = 80; M1 read 300 − 80 = 220; stock 250 covers 220, then 30 of M2.
    expect(values(entry.grossForecast)).toEqual([220, 90, 95, 0]);
    expect(values(entry.projection.forecast)).toEqual([0, 60, 95, 0]);
    expect(entry.projection.safety_stock).toEqual({ available: true, value: 80 });
  });

  test("grossFgIds keeps its behavior: gross forecast, no Toko and Gudang, no second forecast", async () => {
    const member = await createFG("MEMBER");
    const paired = await createFG("PAIRED-2");
    for (const fg of [member, paired]) {
      await createForecast(fg.id, 10, 1000);
      await createStock(fg.id, 500);
      await createIssuance(fg.id, fg.code.slice(FG_PREFIX.length), [700, 800]);
    }
    await pinSetting({ warehouse_percentage: 20 });
    const outlet = new Map([[member.code, 120], [paired.code, 120]]);

    const projection = await loadBomProjection(prisma, [member.id, paired.id], ANCHOR, outlet, new Set([member.id]), new Set([paired.id]));

    expect(values(projection.get(member.id)!.projection.forecast)).toEqual([1000, 0, 0, 0]);
    expect(projection.get(member.id)!.grossForecast).toBeUndefined();
    expect(values(projection.get(paired.id)!.projection.forecast)).toEqual([780, 0, 0, 0]);
    expect(values(projection.get(paired.id)!.grossForecast)).toEqual([1280, 0, 0, 0]);
  });
});
