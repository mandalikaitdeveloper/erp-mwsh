import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import prisma from "../../../../../config/prisma.js";
import { applyRMStockImport } from "../../../../../modules/application/inventory/rm/stock/import/bulk/bulk.upsert.js";

const ACTOR = "rm-bulk-test@test.local";
const ACTOR_USER = { id: "rm-bulk-actor", email: ACTOR };
const periodMonth = new Date(`${currentPeriodMonth()}-01T00:00:00.000Z`);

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
      [{ rm_id: rm.id, location_id: wh.id, stock_condition: "GOOD", qty: 40 }],
      ACTOR,
      periodMonth,
    );

    expect(result.applied).toBe(1);
    expect(result.unchanged).toBe(0);
    const stock = await prisma.rMStock.findUnique({
      where: { rm_stock_period_unique: { rm_id: rm.id, location_id: wh.id, stock_condition: "GOOD", period_month: periodMonth } },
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
      [{ rm_id: rm.id, location_id: wh.id, stock_condition: "GOOD", qty: 50 }],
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
      [{ rm_id: rm.id, location_id: wh.id, stock_condition: "GOOD", qty: 30 }],
      ACTOR,
      periodMonth,
    );

    const mov = await prisma.stockMovement.findFirst({
      where: { entity_id: rm.id, location_id: wh.id },
    });
    expect(mov!.type).toBe("OUT");
    expect(Number(mov!.qty)).toBe(70);
    const stock = await prisma.rMStock.findUnique({
      where: { rm_stock_period_unique: { rm_id: rm.id, location_id: wh.id, stock_condition: "GOOD", period_month: periodMonth } },
    });
    expect(Number(stock!.qty)).toBe(30);
  });

  test("dedup last-wins within same batch", async () => {
    const rm = await seedRm("4");
    const wh = await seedWh("4");

    const result = await applyRMStockImport(
      [
        { rm_id: rm.id, location_id: wh.id, stock_condition: "GOOD", qty: 10 },
        { rm_id: rm.id, location_id: wh.id, stock_condition: "GOOD", qty: 99 },
      ],
      ACTOR,
      periodMonth,
    );

    expect(result.applied).toBe(1);
    const stock = await prisma.rMStock.findUnique({
      where: { rm_stock_period_unique: { rm_id: rm.id, location_id: wh.id, stock_condition: "GOOD", period_month: periodMonth } },
    });
    expect(Number(stock!.qty)).toBe(99);
  });

  test("multiple location-groups processed independently", async () => {
    const rm = await seedRm("5");
    const wh1 = await seedWh("5a");
    const wh2 = await seedWh("5b");

    const result = await applyRMStockImport(
      [
        { rm_id: rm.id, location_id: wh1.id, stock_condition: "GOOD", qty: 15 },
        { rm_id: rm.id, location_id: wh2.id, stock_condition: "GOOD", qty: 25 },
      ],
      ACTOR,
      periodMonth,
    );

    expect(result.applied).toBe(2);
    const s1 = await prisma.rMStock.findUnique({
      where: { rm_stock_period_unique: { rm_id: rm.id, location_id: wh1.id, stock_condition: "GOOD", period_month: periodMonth } },
    });
    const s2 = await prisma.rMStock.findUnique({
      where: { rm_stock_period_unique: { rm_id: rm.id, location_id: wh2.id, stock_condition: "GOOD", period_month: periodMonth } },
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
        [{ rm_id: rm.id, location_id: wh.id, stock_condition: "GOOD", qty: 150 }],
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
          idempotency_key: crypto.randomUUID(),
        },
        ACTOR_USER,
      ),
    ]);

    const stock = await prisma.rMStock.findUnique({
      where: { rm_stock_period_unique: { rm_id: rm.id, location_id: wh.id, stock_condition: "GOOD", period_month: periodMonth } },
    });
    expect([150, 160]).toContain(Number(stock!.qty));
  });

  test("concurrent same-row lazy-seed — both succeed via upsert ON CONFLICT", async () => {
    const rm = await seedRm("7");
    const wh = await seedWh("7");

    const [r1, r2] = await Promise.all([
      applyRMStockImport(
        [{ rm_id: rm.id, location_id: wh.id, stock_condition: "GOOD", qty: 50 }],
        ACTOR,
        periodMonth,
      ),
      applyRMStockImport(
        [{ rm_id: rm.id, location_id: wh.id, stock_condition: "GOOD", qty: 50 }],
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
      where: { rm_stock_period_unique: { rm_id: rm.id, location_id: wh.id, stock_condition: "GOOD", period_month: periodMonth } },
    });
    expect(Number(stock!.qty)).toBe(50);
  });
});

describe("applyRMStockImport zero rows", () => {
  test("QTY 0 with no stock history is a no-op: unchanged, no row, no movement", async () => {
    const item = await seedRm("8");
    const wh = await seedWh("8");

    const result = await applyRMStockImport([{ rm_id: item.id, location_id: wh.id, stock_condition: "GOOD", qty: 0 }], ACTOR, periodMonth);

    expect(result).toMatchObject({ applied: 0, unchanged: 1, skipped: 0 });
    expect(await prisma.rMStock.count({ where: { rm_id: item.id } })).toBe(0);
    expect(await prisma.stockMovement.count({ where: { entity_id: item.id } })).toBe(0);
  });

  test("QTY 0 still zeroes stock carried from an earlier month", async () => {
    const item = await seedRm("9");
    const wh = await seedWh("9");
    const previousMonth = new Date(Date.UTC(periodMonth.getUTCFullYear(), periodMonth.getUTCMonth() - 1, 1));
    await prisma.rMStock.create({
      data: { rm_id: item.id, location_id: wh.id, period_month: previousMonth, qty: 12, qty_before: 0, updated_by: ACTOR },
    });

    const result = await applyRMStockImport([{ rm_id: item.id, location_id: wh.id, stock_condition: "GOOD", qty: 0 }], ACTOR, periodMonth);

    expect(result).toMatchObject({ applied: 1, unchanged: 0 });
    const current = await prisma.rMStock.findFirstOrThrow({
      where: { rm_id: item.id, location_id: wh.id, period_month: periodMonth },
    });
    expect(Number(current.qty)).toBe(0);
    expect(Number(current.qty_before)).toBe(12);
  });

  test("non-zero import in a new month records the delta from the carried-forward stock", async () => {
    const item = await seedRm("9");
    const wh = await seedWh("9");
    const previousMonth = new Date(Date.UTC(periodMonth.getUTCFullYear(), periodMonth.getUTCMonth() - 1, 1));
    await prisma.rMStock.create({
      data: { rm_id: item.id, location_id: wh.id, period_month: previousMonth, qty: 12, qty_before: 0, updated_by: ACTOR },
    });

    const result = await applyRMStockImport([{ rm_id: item.id, location_id: wh.id, stock_condition: "GOOD", qty: 15 }], ACTOR, periodMonth);

    expect(result.applied).toBe(1);
    const mov = await prisma.stockMovement.findFirstOrThrow({ where: { entity_id: item.id, period_month: periodMonth } });
    expect(mov.type).toBe("IN");
    expect(Number(mov.qty)).toBe(3);
    expect(Number(mov.qty_before)).toBe(12);
  });

  test("QTY 0 equal to carried-forward zero is unchanged", async () => {
    const item = await seedRm("9");
    const wh = await seedWh("9");
    const previousMonth = new Date(Date.UTC(periodMonth.getUTCFullYear(), periodMonth.getUTCMonth() - 1, 1));
    await prisma.rMStock.create({
      data: { rm_id: item.id, location_id: wh.id, period_month: previousMonth, qty: 0, qty_before: 5, updated_by: ACTOR },
    });

    const result = await applyRMStockImport([{ rm_id: item.id, location_id: wh.id, stock_condition: "GOOD", qty: 0 }], ACTOR, periodMonth);

    expect(result).toMatchObject({ applied: 0, unchanged: 1 });
    expect(await prisma.rMStock.count({ where: { rm_id: item.id, period_month: periodMonth } })).toBe(0);
  });

  test("mixed batch: no-op zeros are counted unchanged while real rows apply", async () => {
    const zero = await seedRm("8");
    const real = await seedRm("9");
    const wh = await seedWh("8");

    const result = await applyRMStockImport(
      [
        { rm_id: zero.id, location_id: wh.id, stock_condition: "GOOD", qty: 0 },
        { rm_id: real.id, location_id: wh.id, stock_condition: "GOOD", qty: 7 },
      ],
      ACTOR,
      periodMonth,
    );

    expect(result).toMatchObject({ applied: 1, unchanged: 1 });
  });
});

describe("applyRMStockImport — CONDITION rows (S05, ST-15)", () => {
  const balance = async (rmId: string, locationId: string, condition: "GOOD" | "HOLD" | "REJECT") =>
    Number((await prisma.rMStock.findUnique({ where: { rm_stock_period_unique: { rm_id: rmId, location_id: locationId, stock_condition: condition, period_month: periodMonth } } }))?.qty ?? NaN);

  test("GOOD 90 + REJECT 10, then a GOOD 100 row sets GOOD 100 and keeps REJECT 10", async () => {
    const rm = await seedRm("C1");
    const wh = await seedWh("C1");
    await prisma.rMStock.createMany({ data: [
      { rm_id: rm.id, location_id: wh.id, stock_condition: "GOOD", period_month: periodMonth, qty: 90 },
      { rm_id: rm.id, location_id: wh.id, stock_condition: "REJECT", period_month: periodMonth, qty: 10 },
    ] });
    const result = await applyRMStockImport([{ rm_id: rm.id, location_id: wh.id, stock_condition: "GOOD", qty: 100 }], ACTOR, periodMonth);
    expect(result.applied).toBe(1);
    expect(await balance(rm.id, wh.id, "GOOD")).toBe(100);
    expect(await balance(rm.id, wh.id, "REJECT")).toBe(10);
    const movement = await prisma.stockMovement.findFirstOrThrow({ where: { entity_id: rm.id, created_by: ACTOR } });
    expect(movement).toMatchObject({ stock_condition: "GOOD", type: "IN" });
    expect(Number(movement.qty_before)).toBe(90);
    expect(Number(movement.qty_after)).toBe(100);
  });

  test("a REJECT 0 row sets REJECT to 0 without touching GOOD", async () => {
    const rm = await seedRm("C2");
    const wh = await seedWh("C2");
    await prisma.rMStock.createMany({ data: [
      { rm_id: rm.id, location_id: wh.id, stock_condition: "GOOD", period_month: periodMonth, qty: 90 },
      { rm_id: rm.id, location_id: wh.id, stock_condition: "REJECT", period_month: periodMonth, qty: 10 },
    ] });
    const result = await applyRMStockImport([{ rm_id: rm.id, location_id: wh.id, stock_condition: "REJECT", qty: 0 }], ACTOR, periodMonth);
    expect(result).toMatchObject({ applied: 1, unchanged: 0 });
    expect(await balance(rm.id, wh.id, "REJECT")).toBe(0);
    expect(await balance(rm.id, wh.id, "GOOD")).toBe(90);
  });

  test("the zero-row no-op key includes the condition", async () => {
    const rm = await seedRm("C3");
    const wh = await seedWh("C3");
    await prisma.rMStock.create({ data: { rm_id: rm.id, location_id: wh.id, stock_condition: "GOOD", period_month: periodMonth, qty: 40 } });
    const result = await applyRMStockImport([{ rm_id: rm.id, location_id: wh.id, stock_condition: "HOLD", qty: 0 }], ACTOR, periodMonth);
    expect(result).toMatchObject({ applied: 0, unchanged: 1 });
    expect(await prisma.rMStock.count({ where: { rm_id: rm.id, stock_condition: "HOLD" } })).toBe(0);
    expect(await balance(rm.id, wh.id, "GOOD")).toBe(40);
  });

  test("HOLD and REJECT rows in one batch set their own balances", async () => {
    const rm = await seedRm("C4");
    const wh = await seedWh("C4");
    await applyRMStockImport([
      { rm_id: rm.id, location_id: wh.id, stock_condition: "HOLD", qty: 2.5 },
      { rm_id: rm.id, location_id: wh.id, stock_condition: "REJECT", qty: 1.25 },
    ], ACTOR, periodMonth);
    expect(await balance(rm.id, wh.id, "HOLD")).toBe(2.5);
    expect(await balance(rm.id, wh.id, "REJECT")).toBe(1.25);
    expect(await prisma.rMStock.count({ where: { rm_id: rm.id, stock_condition: "GOOD" } })).toBe(0);
  });
});

describe("applyRMStockImport — target month only (spec §7.1, review r1 F1)", () => {
  test("an import for September sets September only; the October snapshot stays", async () => {
    const rm = await seedRm("C5");
    const wh = await seedWh("C5");
    const september = new Date("2026-09-01T00:00:00.000Z");
    const october = new Date("2026-10-01T00:00:00.000Z");
    await prisma.rMStock.createMany({ data: [
      { rm_id: rm.id, location_id: wh.id, stock_condition: "GOOD", period_month: september, qty: 10 },
      { rm_id: rm.id, location_id: wh.id, stock_condition: "GOOD", period_month: october, qty: 4 },
    ] });
    const result = await applyRMStockImport([{ rm_id: rm.id, location_id: wh.id, stock_condition: "GOOD", qty: 12 }], ACTOR, september);
    expect(result.applied).toBe(1);
    const qtyOf = async (period: Date) => Number((await prisma.rMStock.findUniqueOrThrow({
      where: { rm_stock_period_unique: { rm_id: rm.id, location_id: wh.id, stock_condition: "GOOD", period_month: period } },
    })).qty);
    expect(await qtyOf(september)).toBe(12);
    expect(await qtyOf(october)).toBe(4);
  });
});

describe("applyRMStockImport — unchanged qty in a month without its own row", () => {
  const previousMonth = new Date(Date.UTC(periodMonth.getUTCFullYear(), periodMonth.getUTCMonth() - 1, 1));

  test("writes the period row at the carried qty, with no movement; a second import writes nothing", async () => {
    // The stock list reads the exact period month, so a confirmed count must own a row in that month.
    const item = await seedRm("10");
    const wh = await seedWh("10");
    await prisma.rMStock.create({
      data: { rm_id: item.id, location_id: wh.id, period_month: previousMonth, qty: 12, qty_before: 0, updated_by: ACTOR },
    });
    const rows = [{ rm_id: item.id, location_id: wh.id, stock_condition: "GOOD" as const, qty: 12 }];

    const first = await applyRMStockImport(rows, ACTOR, periodMonth);

    expect(first).toMatchObject({ applied: 0, unchanged: 1, skipped: 0 });
    const current = await prisma.rMStock.findUniqueOrThrow({
      where: { rm_stock_period_unique: { rm_id: item.id, location_id: wh.id, stock_condition: "GOOD", period_month: periodMonth } },
    });
    expect([Number(current.qty), Number(current.qty_before)]).toEqual([12, 12]);
    expect(await prisma.stockMovement.count({ where: { entity_id: item.id } })).toBe(0);

    const second = await applyRMStockImport(rows, ACTOR, periodMonth);

    expect(second).toMatchObject({ applied: 0, unchanged: 1, skipped: 0 });
    expect(await prisma.rMStock.count({ where: { rm_id: item.id } })).toBe(2);
  });

  test("QTY 0 on a carried balance of 0 writes no period row", async () => {
    // A month without a row already reads 0, so the batched no-op shortcut stays (README BR6).
    const item = await seedRm("11");
    const wh = await seedWh("zrm");
    await prisma.rMStock.create({
      data: { rm_id: item.id, location_id: wh.id, period_month: previousMonth, qty: 0, qty_before: 3, updated_by: ACTOR },
    });

    const result = await applyRMStockImport([{ rm_id: item.id, location_id: wh.id, stock_condition: "GOOD", qty: 0 }], ACTOR, periodMonth);

    expect(result).toMatchObject({ applied: 0, unchanged: 1, skipped: 0 });
    expect(await prisma.rMStock.count({ where: { rm_id: item.id, period_month: periodMonth } })).toBe(0);
    expect(await prisma.stockMovement.count({ where: { entity_id: item.id } })).toBe(0);
  });
});
