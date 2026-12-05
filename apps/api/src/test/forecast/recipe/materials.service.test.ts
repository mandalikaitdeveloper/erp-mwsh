import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Prisma, PrismaClient } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { detail } from "../../../modules/application/forecast/recipe/materials/materials.service.js";
import { useOutletSales } from "../forecast.outlet-sales.fixture.js";

const ACTOR = "bom.material@test.local";
const FG_PREFIX = "BOM-MS-FG-";
const RM_PREFIX = "bom-ms-rm-";
const SUP_PREFIX = "BOM-MS-SUP-";
const GROUP_PREFIX = "bom-ms-group-";
const UNIT_SLUG = "bom-ms-unit";
const CAT_SLUG = "bom-ms-cat";
const PERIOD = { start_month: 10, start_year: 2026, horizon: 4 };
const anchorDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));

type TransactionCoordinator = {
  _transactionWithCallback: (input: {
    callback: (tx: Prisma.TransactionClient) => Promise<unknown>;
    options?: Parameters<typeof prisma.$transaction>[1];
  }) => Promise<unknown>;
};

function isTransactionCoordinator(value: unknown): value is TransactionCoordinator {
  return value instanceof PrismaClient && "_transactionWithCallback" in value &&
    typeof value._transactionWithCallback === "function";
}

async function cleanup() {
  await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
  await prisma.forecastGroup.deleteMany({ where: { name_key: { startsWith: GROUP_PREFIX } } });
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: RM_PREFIX } } });
  await prisma.supplier.deleteMany({ where: { code: { startsWith: SUP_PREFIX } } });
  await prisma.rawMatCategories.deleteMany({ where: { slug: CAT_SLUG } });
  await prisma.unit.deleteMany({ where: { slug: UNIT_SLUG } });
}
beforeEach(cleanup);
afterEach(cleanup);

async function unitAndCategory() {
  const unit = await prisma.unit.upsert({ where: { slug: UNIT_SLUG }, create: { name: "BOM MS Unit", slug: UNIT_SLUG }, update: {} });
  const category = await prisma.rawMatCategories.upsert({ where: { slug: CAT_SLUG }, create: { name: "BOM MS Category", slug: CAT_SLUG }, update: {} });
  return { unit, category };
}

async function createFG(suffix: string, options: { size?: number; status?: "PENDING" | "ACTIVE" | "FAVOURITE" | "DISCONTINUE" | "NEW_LAUNCHING"; isOthers?: boolean } = {}) {
  let sizeId: number | undefined;
  if (options.size !== undefined) {
    const size = await prisma.finishGoodSize.upsert({ where: { size: options.size }, create: { size: options.size }, update: {} });
    sizeId = size.id;
  }
  return prisma.finishGood.create({
    data: {
      code: `${FG_PREFIX}${suffix}`,
      slug: `${FG_PREFIX}${suffix}`.toLowerCase(),
      name: `BOM MS FG ${suffix}`,
      status: options.status ?? "ACTIVE",
      is_others: options.isOthers ?? false,
      size_id: sizeId,
      updated_by: ACTOR,
    },
  });
}

async function createRM(suffix: string, options: { barcode?: string | null; deleted?: boolean } = {}) {
  const { unit, category } = await unitAndCategory();
  return prisma.rawMaterial.create({
    data: {
      name: `BOM MS RM ${suffix}`,
      slug: `${RM_PREFIX}${suffix}`.toLowerCase(),
      barcode: options.barcode === undefined ? `${RM_PREFIX}${suffix}` : options.barcode,
      unit_id: unit.id,
      raw_mat_categories_id: category.id,
      deleted_at: options.deleted ? new Date() : null,
      updated_by: ACTOR,
    },
  });
}

async function setRecipe(fgId: string, lines: Array<{ rmId: string; quantity: number; useSize?: boolean }>) {
  await prisma.fGRecipe.create({ data: { fg_id: fgId, updated_by: ACTOR } });
  await prisma.fGRecipeItem.createMany({
    data: lines.map((line) => ({ fg_id: fgId, rm_id: line.rmId, quantity: new Prisma.Decimal(line.quantity), use_size_calc: line.useSize ?? false })),
  });
}

async function setForecast(fgId: string, month: number, year: number, value: number) {
  await prisma.forecast.create({
    data: {
      fg_id: fgId, month, year,
      base_forecast: new Prisma.Decimal(value),
      final_forecast: new Prisma.Decimal(value),
      forecast_for: anchorDate(month, year),
      generated_in: anchorDate(month, year),
    },
  });
}

async function setSafety(fgId: string, month: number, year: number, value: number) {
  await prisma.fGSafetyStock.create({
    data: {
      fg_id: fgId, month, year,
      mean_absolute_error: new Prisma.Decimal(0),
      safety_stock_quantity: new Prisma.Decimal(value),
      safety_stock_ratio: new Prisma.Decimal(0),
      z_value_used: new Prisma.Decimal(1.65),
    },
  });
}

async function setStock(rmId: string, locationId: string, month: number, year: number, qty: number) {
  await prisma.rMStock.create({ data: { rm_id: rmId, location_id: locationId, period_month: anchorDate(month, year), qty: new Prisma.Decimal(qty) } });
}

const monthly = (entry: { month: number; year: number; amount: { available: boolean; value: number | null } }) => entry;

describe("materialsService.detail", () => {
  test("checks material deletion in the same snapshot as its allocations", async () => {
    const rm = await createRM("SNAPSHOT");
    const originalClient: unknown = Reflect.get(prisma, "_originalClient");
    if (!isTransactionCoordinator(originalClient)) throw new Error("Prisma transaction coordinator unavailable");
    const runTransaction = originalClient._transactionWithCallback.bind(originalClient);
    // Coordinate a real concurrent write at transaction entry; all reads and
    // writes still execute against PostgreSQL, without substituted DB results.
    const entry = spyOn(originalClient, "_transactionWithCallback").mockImplementationOnce(async (input) => {
      await prisma.rawMaterial.update({ where: { id: rm.id }, data: { deleted_at: new Date() } });
      return runTransaction(input);
    });
    try {
      await expect(detail(rm.slug, PERIOD)).rejects.toThrow("RM tidak ditemukan");
    } finally {
      entry.mockRestore();
    }
  });
  /** Runs `detail` and counts, inside its one transaction, the reads of forecast_settings (N5), the rank queries, and the Toko reads (S22). */
  async function detailWithSettingReads(rmSlug: string) {
    const originalClient: unknown = Reflect.get(prisma, "_originalClient");
    if (!isTransactionCoordinator(originalClient)) throw new Error("Prisma transaction coordinator unavailable");
    const runTransaction = originalClient._transactionWithCallback.bind(originalClient);
    let settingReads = 0;
    let rankQueries = 0;
    let outletReads = 0;
    const countMethods = (value: object, onCall: () => void): object => new Proxy(value, {
      get(delegate, method): unknown {
        const member: unknown = Reflect.get(delegate, method, delegate);
        return typeof member === "function" ? (...args: unknown[]) => { onCall(); return Reflect.apply(member, delegate, args); } : member;
      },
    });
    const counting = (tx: Prisma.TransactionClient) => new Proxy(tx, {
      get(target, property, receiver): unknown {
        const value: unknown = Reflect.get(target, property, receiver);
        if (property === "forecastSetting" && typeof value === "object" && value !== null) return countMethods(value, () => { settingReads += 1; });
        if (property === "outlet" && typeof value === "object" && value !== null) return countMethods(value, () => { outletReads += 1; });
        if (property !== "$queryRaw" || typeof value !== "function") return value;
        return (...args: unknown[]) => {
          if (Array.isArray(args[0]) && args[0].join("").includes('"forecast_groups"')) rankQueries += 1;
          return Reflect.apply(value, target, args);
        };
      },
    });
    const entry = spyOn(originalClient, "_transactionWithCallback").mockImplementationOnce(async (input) =>
      runTransaction({ ...input, callback: (tx) => input.callback(counting(tx)) }));
    try {
      return { result: await detail(rmSlug, PERIOD), settingReads: () => settingReads, rankQueries: () => rankQueries, outletReads: () => outletReads };
    } finally {
      entry.mockRestore();
    }
  }

  /** Runs `body` with the singleton set to AVG_SALES and a 6-month window; restores the stored row (or its absence) after. */
  async function withSafetyMode(body: () => Promise<void>) {
    const before = await prisma.forecastSetting.findUnique({ where: { id: 1 } });
    await prisma.forecastSetting.upsert({
      where: { id: 1 },
      create: { id: 1, fg_forecast_active: false, safety_window_months: 6 },
      update: { fg_forecast_active: false, safety_window_months: 6 },
    });
    try {
      await body();
    } finally {
      if (before) {
        await prisma.forecastSetting.update({
          where: { id: 1 },
          data: { fg_forecast_active: before.fg_forecast_active, safety_window_months: before.safety_window_months },
        });
      } else {
        await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
      }
    }
  }

  test("N5: a detail with FG reads forecast_settings once and keeps the safety mode metadata", async () => {
    const rm = await createRM("N5-FG");
    const fg = await createFG("N5-FG");
    await setRecipe(fg.id, [{ rmId: rm.id, quantity: 1 }]);
    await setForecast(fg.id, 10, 2026, 100);

    await withSafetyMode(async () => {
      const { result, settingReads } = await detailWithSettingReads(rm.slug);

      expect(result.affected_fg_count).toBe(1);
      expect(settingReads()).toBe(1);
      expect(result.safety_source).toBe("AVG_SALES");
      expect(result.safety_window_months).toBe(6);
    });
  });

  test("N5: a detail without FG still reads forecast_settings once and keeps the safety mode metadata", async () => {
    const rm = await createRM("N5-EMPTY");

    await withSafetyMode(async () => {
      const { result, settingReads } = await detailWithSettingReads(rm.slug);

      expect(result.affected_fg_count).toBe(0);
      expect(settingReads()).toBe(1);
      expect(result.safety_source).toBe("AVG_SALES");
      expect(result.safety_window_months).toBe(6);
    });
  });

  test("S22: a detail whose FG have MODEL rows only loads no ranks and no Toko, although a group and an Outlet Sales M−1 file exist", async () => {
    const rm = await createRM("S22-MODEL");
    const fg = await createFG("S22-MODEL");
    // The FG has a forecast group (rank candidate) and the file of M−1 (September 2026) holds its Sales: only the MODEL check keeps both loads off.
    const group = await prisma.forecastGroup.create({ data: { name: "BOM MS Group S22", name_key: `${GROUP_PREFIX}s22-model` } });
    await prisma.finishGoodForecastParam.create({ data: { fg_id: fg.id, forecast_group_id: group.id } });
    await setRecipe(fg.id, [{ rmId: rm.id, quantity: 1 }]);
    await setForecast(fg.id, 10, 2026, 100);
    const outletSales = await useOutletSales({ outletCode: "BOMMS-TOKO", months: [{ year: 2026, month: 9 }] });
    try {
      await outletSales.addProducts([fg.code]);

      const { result, settingReads, rankQueries, outletReads } = await detailWithSettingReads(rm.slug);

      expect(result.affected_fg_count).toBe(1);
      expect(settingReads()).toBe(1);
      expect(rankQueries()).toBe(0);
      expect(outletReads()).toBe(0);
    } finally {
      await outletSales.restore();
    }
  });

  test("throws NotFoundError for a missing or deleted RM", async () => {
    await expect(detail("does-not-exist", PERIOD)).rejects.toThrow("RM tidak ditemukan");
    const deleted = await createRM("DELETED", { deleted: true });
    await expect(detail(deleted.slug, PERIOD)).rejects.toThrow("RM tidak ditemukan");
  });

  test("aggregates all eligible FG and deducts stock once", async () => {
    const rm = await createRM("AGG");
    const fgA = await createFG("A", { size: 2 });
    await setRecipe(fgA.id, [{ rmId: rm.id, quantity: 0.125, useSize: true }]);
    await setForecast(fgA.id, 10, 2026, 100);
    await setSafety(fgA.id, 10, 2026, 8);
    const fgB = await createFG("B");
    await setRecipe(fgB.id, [{ rmId: rm.id, quantity: 0.5 }]);
    await setForecast(fgB.id, 10, 2026, 40);
    await setStock(rm.id, "BOM-MS-LOC", 10, 2026, 15);

    const result = await detail(rm.slug, { ...PERIOD, horizon: 1 });
    expect(result.affected_fg_count).toBe(2);
    expect(result.allocations).toHaveLength(2);
    // FG A is Model and not actionable, so its Safety FC 8 is the safety line: 8 × 0.125 × 2 = 2 (rm-model-safety BR4).
    expect(result.total_requirement).toBe(47);
    expect(result.stock).toBe(15);
    expect(result.stock_gap).toBe(-32);
    expect(result.complete).toBe(true);
    const fgARow = result.allocations.find((row) => row.fg_slug === fgA.slug);
    expect(monthly(fgARow!.monthly[0]!)).toEqual({ month: 10, year: 2026, amount: { available: true, value: 25 } });
    expect(fgARow!.safety_stock).toEqual({ available: true, value: 2 });
  });

  test("counts duplicate lines of one FG as a single allocation and sums their demand", async () => {
    const rm = await createRM("DUP");
    const fg = await createFG("DUP");
    await setRecipe(fg.id, [
      { rmId: rm.id, quantity: 0.5 },
      { rmId: rm.id, quantity: 0.5 },
    ]);
    await setForecast(fg.id, 10, 2026, 100);
    await setStock(rm.id, "BOM-MS-LOC", 10, 2026, 15);

    const result = await detail(rm.slug, { ...PERIOD, horizon: 1 });
    expect(result.affected_fg_count).toBe(1);
    expect(result.allocations).toHaveLength(1);
    expect(result.total_requirement).toBe(100);
    expect(result.stock_gap).toBe(-85);
  });

  test("missing Forecast contributes zero and keeps totals complete", async () => {
    const rm = await createRM("INCOMPLETE");
    const fgA = await createFG("INC-A");
    await setRecipe(fgA.id, [{ rmId: rm.id, quantity: 1 }]);
    await setForecast(fgA.id, 10, 2026, 100);
    const fgB = await createFG("INC-B");
    await setRecipe(fgB.id, [{ rmId: rm.id, quantity: 1 }]);
    await setForecast(fgB.id, 10, 2026, 40);
    await setForecast(fgB.id, 11, 2026, 40);
    await setStock(rm.id, "BOM-MS-LOC", 10, 2026, 15);

    const result = await detail(rm.slug, { ...PERIOD, horizon: 2 });
    const fgARow = result.allocations.find((row) => row.fg_slug === fgA.slug);
    expect(fgARow!.monthly[1]?.amount).toEqual({ available: true, value: 0 });
    expect(result.totals.monthly[0]).toEqual({ month: 10, year: 2026, value: 140, complete: true });
    expect(result.totals.monthly[1]).toEqual({ month: 11, year: 2026, value: 40, complete: true });
    expect(result.complete).toBe(true);
  });

  test("empty usages are complete with zero demand", async () => {
    const rm = await createRM("EMPTY");
    await setStock(rm.id, "BOM-MS-LOC", 10, 2026, 12);

    const result = await detail(rm.slug, PERIOD);
    expect(result.allocations).toEqual([]);
    expect(result.affected_fg_count).toBe(0);
    expect(result.total_requirement).toBe(0);
    expect(result.stock).toBe(12);
    expect(result.stock_gap).toBe(12);
    expect(result.complete).toBe(true);
  });

  test("excludes ineligible and deleted FG usages", async () => {
    const rm = await createRM("ELIG");
    const pending = await createFG("PENDING", { status: "PENDING" });
    await setRecipe(pending.id, [{ rmId: rm.id, quantity: 1 }]);
    await setForecast(pending.id, 10, 2026, 100);
    const deleted = await createFG("DELETED");
    await setRecipe(deleted.id, [{ rmId: rm.id, quantity: 1 }]);
    await prisma.finishGood.update({ where: { id: deleted.id }, data: { deleted_at: new Date() } });

    const result = await detail(rm.slug, PERIOD);
    expect(result.affected_fg_count).toBe(0);
    expect(result.allocations).toEqual([]);
  });

  test("counts a FAVOURITE FG usage like an ACTIVE FG usage", async () => {
    const rm = await createRM("FAV");
    const favourite = await createFG("FAV", { status: "FAVOURITE" });
    await setRecipe(favourite.id, [{ rmId: rm.id, quantity: 2 }]);
    await setForecast(favourite.id, 10, 2026, 50);

    const result = await detail(rm.slug, { ...PERIOD, horizon: 1 });

    expect(result.affected_fg_count).toBe(1);
    expect(result.total_requirement).toBe(100);
  });

  test.each(["PENDING", "DISCONTINUE", "NEW_LAUNCHING"] as const)("excludes a %s FG usage", async (status) => {
    const rm = await createRM(`EX-${status}`);
    const fg = await createFG(`EX-${status}`, { status });
    await setRecipe(fg.id, [{ rmId: rm.id, quantity: 2 }]);
    await setForecast(fg.id, 10, 2026, 50);

    const result = await detail(rm.slug, { ...PERIOD, horizon: 1 });

    expect(result.affected_fg_count).toBe(0);
    expect(result.allocations).toEqual([]);
  });

  test("uses only stock from the selected month", async () => {
    const rm = await createRM("STOCK");
    const fg = await createFG("STOCK");
    await setRecipe(fg.id, [{ rmId: rm.id, quantity: 1 }]);
    await setForecast(fg.id, 10, 2026, 100);
    await setStock(rm.id, "LOC-1", 9, 2026, 5);
    await setStock(rm.id, "LOC-1", 10, 2026, 10);
    await setStock(rm.id, "LOC-2", 8, 2026, 3);
    await setStock(rm.id, "LOC-1", 12, 2026, 999);

    const result = await detail(rm.slug, { ...PERIOD, horizon: 1 });
    expect(result.stock).toBe(10);
    expect(result.stock_gap).toBe(-90);
  });

  test("uses the preferred supplier row and keeps missing price null", async () => {
    const rm = await createRM("SUPPLIER");
    const supplierA = await prisma.supplier.create({ data: { code: `${SUP_PREFIX}A`, name: "Supplier A", slug: `${SUP_PREFIX}a`.toLowerCase(), source: "LOCAL" } });
    const supplierB = await prisma.supplier.create({ data: { code: `${SUP_PREFIX}B`, name: "Supplier B", slug: `${SUP_PREFIX}b`.toLowerCase(), source: "IMPORT", currency: "USD" } });
    await prisma.supplierMaterial.create({ data: { supplier_id: supplierA.id, currency: supplierA.currency, raw_material_id: rm.id, unit_price: new Prisma.Decimal(111), is_preferred: false } });
    await prisma.supplierMaterial.create({ data: { supplier_id: supplierB.id, currency: supplierB.currency, raw_material_id: rm.id, unit_price: new Prisma.Decimal(222), is_preferred: true } });
    const fg = await createFG("SUPPLIER");
    await setRecipe(fg.id, [{ rmId: rm.id, quantity: 1 }]);
    await setForecast(fg.id, 10, 2026, 10);

    const result = await detail(rm.slug, { ...PERIOD, horizon: 1 });
    expect(result.commercial.supplier).toBe("Supplier B");
    expect(result.commercial.source).toBe("IMPORT");
    expect(result.commercial.price).toBe(222);
    expect(result.commercial.currency).toBe("USD");
    expect(result.commercial.category).toBe("BOM MS Category");
  });

  test("AC11: commercial currency is the link currency, not the supplier currency", async () => {
    const rm = await createRM("LINKCUR");
    const supplier = await prisma.supplier.create({ data: { code: `${SUP_PREFIX}C`, name: "Supplier C", slug: `${SUP_PREFIX}c`.toLowerCase(), source: "LOCAL", currency: "IDR" } });
    await prisma.supplierMaterial.create({ data: { supplier_id: supplier.id, raw_material_id: rm.id, unit_price: new Prisma.Decimal(12.5), currency: "USD", is_preferred: true } });
    const fg = await createFG("LINKCUR");
    await setRecipe(fg.id, [{ rmId: rm.id, quantity: 1 }]);
    await setForecast(fg.id, 10, 2026, 10);

    const result = await detail(rm.slug, { ...PERIOD, horizon: 1 });

    expect([result.commercial.currency, result.commercial.price]).toEqual(["USD", 12.5]);
  });

  test("keeps a null barcode identity and null supplier/price when no preferred row exists", async () => {
    const rm = await createRM("NOPREF", { barcode: null });
    const result = await detail(rm.slug, PERIOD);
    expect(result.material.barcode).toBeNull();
    expect(result.commercial).toEqual({ supplier: null, category: "BOM MS Category", source: null, price: null, currency: null });
  });

  test("repeated reads do not mutate RM, Forecast or stock timestamps", async () => {
    const rm = await createRM("READONLY");
    const fg = await createFG("READONLY");
    await setRecipe(fg.id, [{ rmId: rm.id, quantity: 1 }]);
    await setForecast(fg.id, 10, 2026, 100);
    await setStock(rm.id, "BOM-MS-LOC", 10, 2026, 15);

    const before = {
      rm: (await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } })).updated_at,
      forecast: (await prisma.forecast.findFirstOrThrow({ where: { fg_id: fg.id } })).updated_at,
      stock: (await prisma.rMStock.findFirstOrThrow({ where: { rm_id: rm.id } })).updated_at,
    };
    await detail(rm.slug, PERIOD);
    await detail(rm.slug, PERIOD);
    const after = {
      rm: (await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } })).updated_at,
      forecast: (await prisma.forecast.findFirstOrThrow({ where: { fg_id: fg.id } })).updated_at,
      stock: (await prisma.rMStock.findFirstOrThrow({ where: { rm_id: rm.id } })).updated_at,
    };
    expect(after).toEqual(before);
  });

  test("AC9: a whole requirement gives the same gap as before", async () => {
    const rm = await createRM("AC9");
    const fg = await createFG("AC9");
    await setRecipe(fg.id, [{ rmId: rm.id, quantity: 0.13 }]);
    await setForecast(fg.id, 10, 2026, 10);
    await setStock(rm.id, "BOM-MS-LOC", 10, 2026, 1.13);

    const result = await detail(rm.slug, { ...PERIOD, horizon: 1 });
    expect(result.total_requirement).toBe(1);
    expect(result.stock).toBe(1.13);
    expect(result.stock_gap).toBe(0);
  });

  test("AC10: a negative fractional gap floors down", async () => {
    const rm = await createRM("AC10");
    const fg = await createFG("AC10");
    await setRecipe(fg.id, [{ rmId: rm.id, quantity: 0.5 }]);
    await setForecast(fg.id, 10, 2026, 5);
    await setStock(rm.id, "BOM-MS-LOC", 10, 2026, 0.5);

    const result = await detail(rm.slug, { ...PERIOD, horizon: 1 });
    expect(result.total_requirement).toBe(2);
    expect(result.stock_gap).toBe(-2);
  });
});

// rm-model-safety (T9) AC5: the common data, horizon 4. FG X: period 11/2026, M1 row LINEAR_REGRESSION and the first
// month of its run, Base M1 200, Safety FC 70, % sistem 35, % manual 5, Manual Ratio 10, stored Final M1 300, M2 90,
// M3 95, M4 95, FG opening stock 0. RM R uses 2 per FG X; Stok fisik of RM R 1,000. "Before T6" names the value
// before commit 8f48a95c6, when a Model M1 row kept S inside M1 and its safety line was 0.
describe("materialsService.detail Model safety line (rm-model-safety AC5)", () => {
  const NOV_PERIOD = { start_month: 11, start_year: 2026, horizon: 4 };
  const LATER_MONTHS = [{ month: 12, year: 2026, value: 90 }, { month: 1, year: 2027, value: 95 }, { month: 2, year: 2027, value: 95 }];
  let previousFgForecastActive: boolean | undefined;

  beforeEach(async () => {
    previousFgForecastActive = (await prisma.forecastSetting.findUnique({ where: { id: 1 } }))?.fg_forecast_active;
    await prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1, fg_forecast_active: true }, update: { fg_forecast_active: true } });
  });
  afterEach(async () => {
    if (previousFgForecastActive !== undefined) {
      await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: previousFgForecastActive } });
    }
  });

  test("RM R: allocation FG X monthly 440, 180, 190, 190 and safety_stock 160, the same totals, total_requirement 1,160, stock_gap −160 (before T6: 600, 180, 190, 190 and 0; 1,160 and −160)", async () => {
    const rm = await createRM("AC5");
    const fg = await createFG("AC5");
    await setRecipe(fg.id, [{ rmId: rm.id, quantity: 2 }]);
    await prisma.forecast.create({
      data: {
        fg_id: fg.id, month: 11, year: 2026, base_forecast: new Prisma.Decimal(200), final_forecast: new Prisma.Decimal(300),
        additional_ratio: new Prisma.Decimal(10), model_used: "LINEAR_REGRESSION", is_actionable: true,
        forecast_for: anchorDate(11, 2026), generated_in: anchorDate(11, 2026),
      },
    });
    for (const later of LATER_MONTHS) await setForecast(fg.id, later.month, later.year, later.value);
    await prisma.fGSafetyStock.create({
      data: {
        fg_id: fg.id, month: 11, year: 2026, mean_absolute_error: new Prisma.Decimal(0), z_value_used: new Prisma.Decimal(1.65),
        safety_stock_quantity: new Prisma.Decimal(70), safety_stock_ratio: new Prisma.Decimal(35), additional_ratio: new Prisma.Decimal(5),
      },
    });
    await setStock(rm.id, "BOM-MS-LOC", 11, 2026, 1000);

    const result = await detail(rm.slug, NOV_PERIOD);

    expect(result.allocations).toHaveLength(1);
    const allocation = result.allocations[0]!;
    expect(allocation.fg_slug).toBe(fg.slug);
    const monthlyTotals = [
      { month: 11, year: 2026, value: 440, complete: true },
      { month: 12, year: 2026, value: 180, complete: true },
      { month: 1, year: 2027, value: 190, complete: true },
      { month: 2, year: 2027, value: 190, complete: true },
    ];
    expect(allocation.monthly).toEqual(monthlyTotals.map(({ month, year, value }) => ({
      month, year, amount: { available: true as const, value },
    })));
    expect(allocation.safety_stock).toEqual({ available: true, value: 160 });
    expect(result.totals.monthly).toEqual(monthlyTotals);
    expect(result.totals.safety_stock).toEqual({ value: 160, complete: true });
    expect(result.stock).toBe(1000);
    expect(result.total_requirement).toBe(1160);
    // A negative gap is the "Stok tidak cukup" status of the screen.
    expect(result.stock_gap).toBe(-160);
    expect(result.complete).toBe(true);
  });

  // CODE review be r1 BA2: the BOM product keeps every digit until the floor of each line.
  test("BA2: a later-month Model M1 with Safety FC 8,000,000,000,000,001 and recipe 0.999999 gives allocation and total safety_stock 7,999,992,000,000,000 (BR4, BR6)", async () => {
    const rm = await createRM("BA2");
    const fg = await createFG("BA2");
    await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: ACTOR } });
    await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rm.id, quantity: new Prisma.Decimal("0.999999"), use_size_calc: false } });
    await prisma.forecast.create({
      data: {
        fg_id: fg.id, month: 11, year: 2026, base_forecast: new Prisma.Decimal("10"), final_forecast: new Prisma.Decimal("10"),
        model_used: "LINEAR_REGRESSION", is_actionable: false,
        forecast_for: anchorDate(11, 2026), generated_in: anchorDate(10, 2026),
      },
    });
    await prisma.fGSafetyStock.create({
      data: {
        fg_id: fg.id, month: 11, year: 2026, mean_absolute_error: new Prisma.Decimal("0"), z_value_used: new Prisma.Decimal("1.65"),
        safety_stock_quantity: new Prisma.Decimal("8000000000000001"), safety_stock_ratio: new Prisma.Decimal("35"), additional_ratio: new Prisma.Decimal("0"),
      },
    });

    const result = await detail(rm.slug, NOV_PERIOD);

    // 8,000,000,000,000,001 × 0.999999 = 7,999,992,000,000,000.999999; 20 digits round it to …001 before the floor.
    expect(result.allocations[0]?.safety_stock).toEqual({ available: true, value: 7999992000000000 });
    expect(result.totals.safety_stock).toEqual({ value: 7999992000000000, complete: true });
    // Need M1 FLOOR(10 × 0.999999) = 9, M2–M4 0; no RM stock.
    expect(result.total_requirement).toBe(7999992000000009);
    expect(result.stock_gap).toBe(-7999992000000009);
  });
});

// Negative balances are rejected by rm_stocks_qty_nonnegative_check (S01); a zero exact month replaces the -2 fixture.
test("zero exact-month stock wins over an older month and gap floors fractional stock", async () => {
  const rm = await createRM("STOCK-CLAMP");
  await setStock(rm.id, "BOM-MS-CLAMP", 10, 2026, 0);
  await setStock(rm.id, "BOM-MS-OLD", 9, 2026, 999);
  let result = await detail(rm.slug, { ...PERIOD, horizon: 1 });
  expect(result.period.horizon).toBe(4);
  expect(result.stock).toBe(0);
  await prisma.rMStock.updateMany({ where: { rm_id: rm.id, period_month: anchorDate(10, 2026) }, data: { qty: new Prisma.Decimal(2.5) } });
  result = await detail(rm.slug, PERIOD);
  expect(result.stock).toBe(2.5);
  expect(result.stock_gap).toBe(2);
});
