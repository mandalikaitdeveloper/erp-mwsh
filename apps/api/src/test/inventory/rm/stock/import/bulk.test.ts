import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import prisma from "../../../../../config/prisma.js";
import { applyRMStockImport } from "../../../../../modules/application/inventory/rm/stock/import/bulk/bulk.upsert.js";

const ACTOR = "rm-bulk-test@test.local";
const now = new Date();
const periodMonth = new Date(Date.UTC(now.getFullYear(), now.getMonth(), 1));

async function seedRm(codeSuffix: string) {
  return prisma.rawMaterial.create({
    data: {
      barcode: `RM-BULK-BC-${codeSuffix}`,
      slug: `rm-bulk-slug-${codeSuffix}`,
      name: `RM Bulk Test ${codeSuffix}`,
      unit: { create: { slug: `rm-bulk-uom-${codeSuffix}`, name: "KG" } },
    },
  });
}

async function seedWh(slugSuffix: string) {
  return prisma.warehouse.upsert({
    where: { slug: `rm-bulk-wh-${slugSuffix}` },
    update: {},
    create: {
      slug: `rm-bulk-wh-${slugSuffix}`,
      name: "RM Bulk WH",
      type: ["RAW_MATERIAL"],
      updated_by: ACTOR,
    },
  });
}

beforeEach(async () => {
  await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
  await prisma.rMStock.deleteMany();
  await prisma.rawMaterial.deleteMany({
    where: { name: { startsWith: "RM Bulk Test" } },
  });
  await prisma.unit.deleteMany({
    where: { slug: { startsWith: "rm-bulk-uom-" } },
  });
});

afterEach(async () => {
  await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
  await prisma.rMStock.deleteMany();
  await prisma.rawMaterial.deleteMany({
    where: { name: { startsWith: "RM Bulk Test" } },
  });
  await prisma.unit.deleteMany({
    where: { slug: { startsWith: "rm-bulk-uom-" } },
  });
});

describe("applyRMStockImport", () => {
  test("SET semantics: creates RMStock at qty from file (lazy seed)", async () => {
    const rm = await seedRm("1");
    const wh = await seedWh("1");

    const result = await applyRMStockImport(
      [{ rm_id: rm.id, location_id: wh.id, qty: 40 }],
      ACTOR,
      periodMonth,
    );

    expect(result.applied).toBe(1);
    expect(result.unchanged).toBe(0);
    const stock = await prisma.rMStock.findUnique({
      where: { rm_stock_period_unique: { rm_id: rm.id, location_id: wh.id, period_month: periodMonth } },
    });
    expect(Number(stock!.qty)).toBe(40);
    expect(Number(stock!.qty_before)).toBe(0);
  });

  test("SET semantics: delta=0 counted as unchanged, no movement created", async () => {
    const rm = await seedRm("2");
    const wh = await seedWh("2");
    await prisma.rMStock.create({
      data: {
        rm_id: rm.id,
        location_id: wh.id,
        period_month: periodMonth,
        qty: 50,
        qty_before: 0,
        updated_by: ACTOR,
      },
    });

    const result = await applyRMStockImport(
      [{ rm_id: rm.id, location_id: wh.id, qty: 50 }],
      ACTOR,
      periodMonth,
    );

    expect(result.unchanged).toBe(1);
    expect(result.applied).toBe(0);
    const movements = await prisma.stockMovement.count({
      where: { entity_id: rm.id, location_id: wh.id },
    });
    expect(movements).toBe(0);
  });

  test("SET semantics: negative delta records OUT movement", async () => {
    const rm = await seedRm("3");
    const wh = await seedWh("3");
    await prisma.rMStock.create({
      data: {
        rm_id: rm.id,
        location_id: wh.id,
        period_month: periodMonth,
        qty: 100,
        qty_before: 0,
        updated_by: ACTOR,
      },
    });

    await applyRMStockImport(
      [{ rm_id: rm.id, location_id: wh.id, qty: 30 }],
      ACTOR,
      periodMonth,
    );

    const mov = await prisma.stockMovement.findFirst({
      where: { entity_id: rm.id, location_id: wh.id },
    });
    expect(mov!.type).toBe("OUT");
    expect(Number(mov!.qty)).toBe(70);
    const stock = await prisma.rMStock.findUnique({
      where: { rm_stock_period_unique: { rm_id: rm.id, location_id: wh.id, period_month: periodMonth } },
    });
    expect(Number(stock!.qty)).toBe(30);
  });

  test("dedup last-wins within same batch", async () => {
    const rm = await seedRm("4");
    const wh = await seedWh("4");

    const result = await applyRMStockImport(
      [
        { rm_id: rm.id, location_id: wh.id, qty: 10 },
        { rm_id: rm.id, location_id: wh.id, qty: 99 },
      ],
      ACTOR,
      periodMonth,
    );

    expect(result.applied).toBe(1);
    const stock = await prisma.rMStock.findUnique({
      where: { rm_stock_period_unique: { rm_id: rm.id, location_id: wh.id, period_month: periodMonth } },
    });
    expect(Number(stock!.qty)).toBe(99);
  });

  test("multiple location-groups processed independently", async () => {
    const rm = await seedRm("5");
    const wh1 = await seedWh("5a");
    const wh2 = await seedWh("5b");

    const result = await applyRMStockImport(
      [
        { rm_id: rm.id, location_id: wh1.id, qty: 15 },
        { rm_id: rm.id, location_id: wh2.id, qty: 25 },
      ],
      ACTOR,
      periodMonth,
    );

    expect(result.applied).toBe(2);
    const s1 = await prisma.rMStock.findUnique({
      where: { rm_stock_period_unique: { rm_id: rm.id, location_id: wh1.id, period_month: periodMonth } },
    });
    const s2 = await prisma.rMStock.findUnique({
      where: { rm_stock_period_unique: { rm_id: rm.id, location_id: wh2.id, period_month: periodMonth } },
    });
    expect(Number(s1!.qty)).toBe(15);
    expect(Number(s2!.qty)).toBe(25);
  });

  test("empty input returns zeroed result", async () => {
    const result = await applyRMStockImport([], ACTOR, periodMonth);
    expect(result).toEqual({
      applied: 0,
      unchanged: 0,
      skipped: 0,
      warnings: [],
    });
  });

  test("race: bulk import vs concurrent /adjust on same (rm_id, location_id) — no lost update", async () => {
    const stockService =
      await import("../../../../../modules/application/inventory/rm/stock/stock.service.js");
    const rm = await seedRm("6");
    const wh = await seedWh("6");
    await prisma.rMStock.create({
      data: {
        rm_id: rm.id,
        location_id: wh.id,
        period_month: periodMonth,
        qty: 100,
        qty_before: 0,
        updated_by: ACTOR,
      },
    });

    await Promise.all([
      applyRMStockImport(
        [{ rm_id: rm.id, location_id: wh.id, qty: 150 }],
        ACTOR,
        periodMonth,
      ),
      stockService.adjust(
        {
          rm_slug: rm.slug,
          location_slug: wh.slug,
          mode: "IN",
          qty: 10,
          reason: "Race test",
        },
        ACTOR,
      ),
    ]);

    const stock = await prisma.rMStock.findUnique({
      where: { rm_stock_period_unique: { rm_id: rm.id, location_id: wh.id, period_month: periodMonth } },
    });
    expect([150, 160]).toContain(Number(stock!.qty));
  });

  test("concurrent same-row lazy-seed — both succeed via upsert ON CONFLICT", async () => {
    const rm = await seedRm("7");
    const wh = await seedWh("7");

    const [r1, r2] = await Promise.all([
      applyRMStockImport(
        [{ rm_id: rm.id, location_id: wh.id, qty: 50 }],
        ACTOR,
        periodMonth,
      ),
      applyRMStockImport(
        [{ rm_id: rm.id, location_id: wh.id, qty: 50 }],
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
      where: { entity_id: rm.id, location_id: wh.id },
    });
    expect(movements).toBe(totalApplied);

    const stock = await prisma.rMStock.findUnique({
      where: { rm_stock_period_unique: { rm_id: rm.id, location_id: wh.id, period_month: periodMonth } },
    });
    expect(Number(stock!.qty)).toBe(50);
  });
});
