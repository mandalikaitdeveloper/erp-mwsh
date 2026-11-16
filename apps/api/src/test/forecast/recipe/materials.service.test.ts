import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Prisma, PrismaClient } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { detail } from "../../../modules/application/forecast/recipe/materials/materials.service.js";
import { cleanupRecipeFixtures, dualItem, fgItem, fixtureUnit, rmItem } from "./recipe-item.fixture.js";

const ACTOR = "bom.material@test.local";
const FG_PREFIX = "BOM-MS-FG-";
const RM_PREFIX = "BOM-MS-RM-";
const SUP_PREFIX = "BOM-MS-SUP-";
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
  // Supplier prices restrict their item; cleanupRecipeFixtures removes them with the items.
  await cleanupRecipeFixtures("BOM-MS-");
  await prisma.supplier.deleteMany({ where: { code: { startsWith: SUP_PREFIX } } });
  await prisma.itemCategory.deleteMany({ where: { slug: CAT_SLUG } });
  await prisma.unit.deleteMany({ where: { slug: UNIT_SLUG } });
}
beforeEach(cleanup);
afterEach(cleanup);

async function createFG(suffix: string, options: { size?: number; status?: "ACTIVE" | "DISCONTINUE" | "NEW_LAUNCHING"; isOthers?: boolean } = {}) {
  const item = await fgItem(`${FG_PREFIX}${suffix}`, { name: `BOM MS FG ${suffix}`, status: options.status ?? "ACTIVE", is_others: options.isOthers ?? false });
  if (options.size !== undefined) {
    const size = await prisma.finishGoodSize.upsert({ where: { size: options.size }, create: { size: options.size }, update: {} });
    await prisma.finishGoodDetail.update({ where: { item_id: item.id }, data: { size_id: size.id } });
  }
  return item;
}

async function createRM(suffix: string, options: { deleted?: boolean } = {}) {
  const unit = await fixtureUnit(UNIT_SLUG, "BOM MS Unit");
  const category = await prisma.itemCategory.upsert({ where: { slug: CAT_SLUG }, create: { name: "BOM MS Category", slug: CAT_SLUG }, update: {} });
  const item = await rmItem(`${RM_PREFIX}${suffix}`, { name: `BOM MS RM ${suffix}`, unit_id: unit, deleted_at: options.deleted ? new Date() : null });
  return prisma.item.update({ where: { id: item.id }, data: { category_id: category.id } });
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
  await prisma.itemStock.create({ data: { item_id: rmId, location_id: locationId, period_month: anchorDate(month, year), qty: new Prisma.Decimal(qty) } });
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
      await prisma.item.update({ where: { id: rm.id }, data: { deleted_at: new Date() } });
      return runTransaction(input);
    });
    try {
      await expect(detail(rm.slug, PERIOD)).rejects.toThrow("RM tidak ditemukan");
    } finally {
      entry.mockRestore();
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
    expect(result.total_requirement).toBe(45);
    expect(result.stock).toBe(15);
    expect(result.stock_gap).toBe(-30);
    expect(result.complete).toBe(true);
    const fgARow = result.allocations.find((row) => row.fg_slug === fgA.slug);
    expect(monthly(fgARow!.monthly[0]!)).toEqual({ month: 10, year: 2026, amount: { available: true, value: 25 } });
    expect(fgARow!.safety_stock).toEqual({ available: true, value: 0 });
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
    const discontinued = await createFG("DISCONTINUED", { status: "DISCONTINUE" });
    await setRecipe(discontinued.id, [{ rmId: rm.id, quantity: 1 }]);
    await setForecast(discontinued.id, 10, 2026, 100);
    const deleted = await createFG("DELETED");
    await setRecipe(deleted.id, [{ rmId: rm.id, quantity: 1 }]);
    await prisma.item.update({ where: { id: deleted.id }, data: { deleted_at: new Date() } });
    const removed = await createFG("ROLE-REMOVED");
    await setRecipe(removed.id, [{ rmId: rm.id, quantity: 1 }]);
    await prisma.finishGoodDetail.update({ where: { item_id: removed.id }, data: { removed_at: new Date() } });

    const result = await detail(rm.slug, PERIOD);
    expect(result.affected_fg_count).toBe(0);
    expect(result.allocations).toEqual([]);
  });

  test("counts an ACTIVE FG usage with the SKU as the FG code", async () => {
    const rm = await createRM("ACTIVE");
    const active = await createFG("ACTIVE");
    await setRecipe(active.id, [{ rmId: rm.id, quantity: 2 }]);
    await setForecast(active.id, 10, 2026, 50);

    const result = await detail(rm.slug, { ...PERIOD, horizon: 1 });

    expect(result.affected_fg_count).toBe(1);
    expect(result.total_requirement).toBe(100);
    expect(result.allocations.map((row) => row.fg_code)).toEqual([active.sku]);
  });

  test("a dual-role item is a material of another FG and ignores a stored line that names its own FG (IM14)", async () => {
    const dual = await dualItem(`${FG_PREFIX}DUAL`, { forecastParam: false });
    const other = await createFG("DUAL-OTHER");
    await setRecipe(other.id, [{ rmId: dual.id, quantity: 2 }]);
    await setForecast(other.id, 10, 2026, 50);
    await setRecipe(dual.id, [{ rmId: dual.id, quantity: 9 }]);
    await setForecast(dual.id, 10, 2026, 1000);

    const result = await detail(dual.slug, { ...PERIOD, horizon: 1 });

    expect(result.material.barcode).toBe(dual.sku);
    expect(result.allocations.map((row) => row.fg_code)).toEqual([other.sku]);
    expect(result.total_requirement).toBe(100);
  });

  test("resolves a legacy RM slug of the RM menu (IM21)", async () => {
    const rm = await createRM("LEGACY");
    await prisma.itemLegacyRef.create({ data: { source_id: "bom-ms-legacy-rm-id", source: "RM", source_slug: "bom-ms-legacy-rm-slug", source_code: rm.sku, item_id: rm.id } });

    const result = await detail("bom-ms-legacy-rm-slug", PERIOD);

    expect(result.material.slug).toBe(rm.slug);
  });

  test("refuses an item whose RM role was removed", async () => {
    const dual = await dualItem(`${RM_PREFIX}ROLE-REMOVED`);
    await prisma.rawMaterialDetail.update({ where: { item_id: dual.id }, data: { removed_at: new Date() } });

    await expect(detail(dual.slug, PERIOD)).rejects.toMatchObject({ statusCode: 404 });
  });

  test.each(["DISCONTINUE", "NEW_LAUNCHING"] as const)("excludes a %s FG usage", async (status) => {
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

  test("shows the SKU as the barcode and null supplier/price when no preferred row exists", async () => {
    const rm = await createRM("NOPREF");
    const result = await detail(rm.slug, PERIOD);
    expect(result.material.barcode).toBe(rm.sku);
    expect(result.commercial).toEqual({ supplier: null, category: "BOM MS Category", source: null, price: null, currency: null });
  });

  test("repeated reads do not mutate RM, Forecast or stock timestamps", async () => {
    const rm = await createRM("READONLY");
    const fg = await createFG("READONLY");
    await setRecipe(fg.id, [{ rmId: rm.id, quantity: 1 }]);
    await setForecast(fg.id, 10, 2026, 100);
    await setStock(rm.id, "BOM-MS-LOC", 10, 2026, 15);

    const before = {
      rm: (await prisma.item.findUniqueOrThrow({ where: { id: rm.id } })).updated_at,
      forecast: (await prisma.forecast.findFirstOrThrow({ where: { fg_id: fg.id } })).updated_at,
      stock: (await prisma.itemStock.findFirstOrThrow({ where: { item_id: rm.id } })).updated_at,
    };
    await detail(rm.slug, PERIOD);
    await detail(rm.slug, PERIOD);
    const after = {
      rm: (await prisma.item.findUniqueOrThrow({ where: { id: rm.id } })).updated_at,
      forecast: (await prisma.forecast.findFirstOrThrow({ where: { fg_id: fg.id } })).updated_at,
      stock: (await prisma.itemStock.findFirstOrThrow({ where: { item_id: rm.id } })).updated_at,
    };
    expect(after).toEqual(before);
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
  await prisma.itemStock.updateMany({ where: { item_id: rm.id, period_month: anchorDate(10, 2026) }, data: { qty: new Prisma.Decimal(2.5) } });
  result = await detail(rm.slug, PERIOD);
  expect(result.stock).toBe(2.5);
  expect(result.stock_gap).toBe(2);
});
