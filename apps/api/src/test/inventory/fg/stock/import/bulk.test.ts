import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import prisma from "../../../../../config/prisma.js";
import { applyFGStockImport } from "../../../../../modules/application/inventory/fg/stock/import/bulk/bulk.upsert.js";

const ACTOR = "bulk-test@test.local";
const now = new Date();
const periodMonth = new Date(Date.UTC(now.getFullYear(), now.getMonth(), 1));

async function seedFg(codeSuffix: string) {
  return prisma.finishGood.create({
    data: {
      code: `BULK-FG-${codeSuffix}`,
      slug: `bulk-fg-${codeSuffix}`,
      name: "Bulk Test FG",
      category: {
        create: { slug: `bulk-cat-${codeSuffix}`, name: "Bulk Cat" },
      },
      size: { create: { size: Number(`9${codeSuffix}`) } },
      unit: { create: { slug: `bulk-uom-${codeSuffix}`, name: "PCS" } },
    },
  });
}

async function seedWh(slugSuffix: string) {
  return prisma.warehouse.upsert({
    where: { slug: `bulk-wh-${slugSuffix}` },
    update: {},
    create: {
      slug: `bulk-wh-${slugSuffix}`,
      name: "Bulk WH",
      type: ["FINISH_GOODS"],
      updated_by: ACTOR,
    },
  });
}

const BULK_SIZES = [91, 92, 93, 94, 95, 96, 97];

beforeEach(async () => {
  await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
  await prisma.fGStock.deleteMany();
  await prisma.finishGood.deleteMany({
    where: { code: { startsWith: "BULK-FG-" } },
  });
  await prisma.finishGoodCategory.deleteMany({
    where: { slug: { startsWith: "bulk-cat-" } },
  });
  await prisma.finishGoodSize.deleteMany({
    where: { size: { in: BULK_SIZES } },
  });
  await prisma.unit.deleteMany({
    where: { slug: { startsWith: "bulk-uom-" } },
  });
});

afterEach(async () => {
  await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
  await prisma.fGStock.deleteMany();
  await prisma.finishGood.deleteMany({
    where: { code: { startsWith: "BULK-FG-" } },
  });
  await prisma.finishGoodCategory.deleteMany({
    where: { slug: { startsWith: "bulk-cat-" } },
  });
  await prisma.finishGoodSize.deleteMany({
    where: { size: { in: BULK_SIZES } },
  });
  await prisma.unit.deleteMany({
    where: { slug: { startsWith: "bulk-uom-" } },
  });
});

describe("applyFGStockImport", () => {
  test("SET semantics: creates FGStock at qty from file (lazy seed)", async () => {
    const fg = await seedFg("1");
    const wh = await seedWh("1");

    const result = await applyFGStockImport(
      [{ fg_id: fg.id, location_id: wh.id, qty: 40 }],
      ACTOR,
      periodMonth,
    );

    expect(result.applied).toBe(1);
    expect(result.unchanged).toBe(0);
    const stock = await prisma.fGStock.findUnique({
      where: { fg_stock_period_unique: { fg_id: fg.id, location_id: wh.id, period_month: periodMonth } },
    });
    expect(stock!.qty).toBe(40);
    expect(stock!.qty_before).toBe(0);
  });

  test("SET semantics: delta=0 counted as unchanged, no movement created", async () => {
    const fg = await seedFg("2");
    const wh = await seedWh("2");
    await prisma.fGStock.create({
      data: {
        fg_id: fg.id,
        location_id: wh.id,
        period_month: periodMonth,
        qty: 50,
        qty_before: 0,
        updated_by: ACTOR,
      },
    });

    const result = await applyFGStockImport(
      [{ fg_id: fg.id, location_id: wh.id, qty: 50 }],
      ACTOR,
      periodMonth,
    );

    expect(result.unchanged).toBe(1);
    expect(result.applied).toBe(0);
    const movements = await prisma.stockMovement.count({
      where: { entity_id: fg.id, location_id: wh.id },
    });
    expect(movements).toBe(0);
  });

  test("SET semantics: negative delta records OUT movement", async () => {
    const fg = await seedFg("3");
    const wh = await seedWh("3");
    await prisma.fGStock.create({
      data: {
        fg_id: fg.id,
        location_id: wh.id,
        period_month: periodMonth,
        qty: 100,
        qty_before: 0,
        updated_by: ACTOR,
      },
    });

    await applyFGStockImport(
      [{ fg_id: fg.id, location_id: wh.id, qty: 30 }],
      ACTOR,
      periodMonth,
    );

    const mov = await prisma.stockMovement.findFirst({
      where: { entity_id: fg.id, location_id: wh.id },
    });
    expect(mov!.type).toBe("OUT");
    expect(Number(mov!.qty)).toBe(70);
    const stock = await prisma.fGStock.findUnique({
      where: { fg_stock_period_unique: { fg_id: fg.id, location_id: wh.id, period_month: periodMonth } },
    });
    expect(stock!.qty).toBe(30);
  });

  test("dedup last-wins within same batch", async () => {
    const fg = await seedFg("4");
    const wh = await seedWh("4");

    const result = await applyFGStockImport(
      [
        { fg_id: fg.id, location_id: wh.id, qty: 10 },
        { fg_id: fg.id, location_id: wh.id, qty: 99 },
      ],
      ACTOR,
      periodMonth,
    );

    expect(result.applied).toBe(1);
    const stock = await prisma.fGStock.findUnique({
      where: { fg_stock_period_unique: { fg_id: fg.id, location_id: wh.id, period_month: periodMonth } },
    });
    expect(stock!.qty).toBe(99);
  });

  test("multiple location-groups processed independently", async () => {
    const fg = await seedFg("5");
    const wh1 = await seedWh("5a");
    const wh2 = await seedWh("5b");

    const result = await applyFGStockImport(
      [
        { fg_id: fg.id, location_id: wh1.id, qty: 15 },
        { fg_id: fg.id, location_id: wh2.id, qty: 25 },
      ],
      ACTOR,
      periodMonth,
    );

    expect(result.applied).toBe(2);
    const s1 = await prisma.fGStock.findUnique({
      where: { fg_stock_period_unique: { fg_id: fg.id, location_id: wh1.id, period_month: periodMonth } },
    });
    const s2 = await prisma.fGStock.findUnique({
      where: { fg_stock_period_unique: { fg_id: fg.id, location_id: wh2.id, period_month: periodMonth } },
    });
    expect(s1!.qty).toBe(15);
    expect(s2!.qty).toBe(25);
  });

  test("empty input returns zeroed result", async () => {
    const result = await applyFGStockImport([], ACTOR, periodMonth);
    expect(result).toEqual({
      applied: 0,
      unchanged: 0,
      skipped: 0,
      warnings: [],
    });
  });

  test("race: bulk import vs concurrent /adjust on same (fg_id, location_id) — no lost update", async () => {
    const stockService =
      await import("../../../../../modules/application/inventory/fg/stock/stock.service.js");
    const fg = await seedFg("6");
    const wh = await seedWh("6");
    await prisma.fGStock.create({
      data: {
        fg_id: fg.id,
        location_id: wh.id,
        period_month: periodMonth,
        qty: 100,
        qty_before: 0,
        updated_by: ACTOR,
      },
    });

    await Promise.all([
      applyFGStockImport(
        [{ fg_id: fg.id, location_id: wh.id, qty: 150 }],
        ACTOR,
        periodMonth,
      ),
      stockService.adjust(
        {
          fg_slug: fg.slug,
          location_slug: wh.slug,
          mode: "IN",
          qty: 10,
          reason: "Race test",
        },
        ACTOR,
      ),
    ]);

    const stock = await prisma.fGStock.findUnique({
      where: { fg_stock_period_unique: { fg_id: fg.id, location_id: wh.id, period_month: periodMonth } },
    });
    expect([150, 160]).toContain(stock!.qty);
  });

  test("concurrent same-row lazy-seed — both succeed via upsert ON CONFLICT", async () => {
    const fg = await seedFg("7");
    const wh = await seedWh("7");

    const [r1, r2] = await Promise.all([
      applyFGStockImport(
        [{ fg_id: fg.id, location_id: wh.id, qty: 50 }],
        ACTOR,
        periodMonth,
      ),
      applyFGStockImport(
        [{ fg_id: fg.id, location_id: wh.id, qty: 50 }],
        ACTOR,
        periodMonth,
      ),
    ]);

    const totalApplied = r1.applied + r2.applied;
    const totalUnchanged = r1.unchanged + r2.unchanged;
    const totalSkipped = r1.skipped + r2.skipped;
    expect(totalApplied + totalUnchanged).toBe(2);
    expect(totalSkipped).toBe(0);

    const movements = await prisma.stockMovement.count({
      where: { entity_id: fg.id, location_id: wh.id },
    });
    expect(movements).toBe(totalApplied);

    const stock = await prisma.fGStock.findUnique({
      where: { fg_stock_period_unique: { fg_id: fg.id, location_id: wh.id, period_month: periodMonth } },
    });
    expect(stock!.qty).toBe(50);
  });
});
