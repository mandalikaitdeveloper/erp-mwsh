import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import prisma from "../../../../../config/prisma.js";
import { applyFGStockImport } from "../../../../../modules/application/inventory/fg/stock/import/bulk/bulk.upsert.js";
import { lockWaiters, waitUntil } from "../../../../forecast/discontinue/discontinue.fixtures.js";
import { deleteItems, seedItem } from "../../fg-item.fixture.js";

const ACTOR = "bulk-test@test.local";
const ACTOR_USER = { id: "fg-bulk-actor", email: ACTOR };
const periodMonth = new Date(`${currentPeriodMonth()}-01T00:00:00.000Z`);

async function seedFg(codeSuffix: string) {
  return seedItem({ sku: `BULK-FG-${codeSuffix}`, slug: `bulk-fg-${codeSuffix}`, name: "Bulk Test FG", roles: ["FG"] });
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

const stockOf = async (itemId: string, locationId: string, condition: "GOOD" | "REJECT", period: Date = periodMonth) =>
  prisma.itemStock.findUnique({
    where: { item_stock_period_unique: { item_id: itemId, location_id: locationId, stock_condition: condition, period_month: period } },
  });

async function cleanup() {
  await prisma.stockMovement.deleteMany({ where: { created_by: ACTOR } });
  await deleteItems({ sku: { startsWith: "BULK-FG-" } });
}

beforeEach(cleanup);
afterEach(cleanup);

describe("applyFGStockImport", () => {
  test("SET semantics: creates item stock at qty from file (lazy seed)", async () => {
    const fg = await seedFg("1");
    const wh = await seedWh("1");

    const result = await applyFGStockImport(
      [{ item_id: fg.id, location_id: wh.id, stock_condition: "GOOD", qty: 40 }],
      ACTOR,
      periodMonth,
    );

    expect(result.applied).toBe(1);
    expect(result.unchanged).toBe(0);
    const stock = await stockOf(fg.id, wh.id, "GOOD");
    expect(Number(stock!.qty)).toBe(40);
    expect(Number(stock!.qty_before)).toBe(0);
    const mov = await prisma.stockMovement.findFirstOrThrow({ where: { entity_id: fg.id, location_id: wh.id } });
    expect(mov.item_id).toBe(fg.id);
  });

  test("SET semantics: delta=0 counted as unchanged, no movement created", async () => {
    const fg = await seedFg("2");
    const wh = await seedWh("2");
    await prisma.itemStock.create({
      data: {
        item_id: fg.id,
        location_id: wh.id,
        period_month: periodMonth,
        qty: 50,
        qty_before: 0,
        updated_by: ACTOR,
      },
    });

    const result = await applyFGStockImport(
      [{ item_id: fg.id, location_id: wh.id, stock_condition: "GOOD", qty: 50 }],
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
    await prisma.itemStock.create({
      data: {
        item_id: fg.id,
        location_id: wh.id,
        period_month: periodMonth,
        qty: 100,
        qty_before: 0,
        updated_by: ACTOR,
      },
    });

    await applyFGStockImport(
      [{ item_id: fg.id, location_id: wh.id, stock_condition: "GOOD", qty: 30 }],
      ACTOR,
      periodMonth,
    );

    const mov = await prisma.stockMovement.findFirst({
      where: { entity_id: fg.id, location_id: wh.id },
    });
    expect(mov!.type).toBe("OUT");
    expect(Number(mov!.qty)).toBe(70);
    const stock = await stockOf(fg.id, wh.id, "GOOD");
    expect(Number(stock!.qty)).toBe(30);
  });

  test("dedup last-wins within same batch", async () => {
    const fg = await seedFg("4");
    const wh = await seedWh("4");

    const result = await applyFGStockImport(
      [
        { item_id: fg.id, location_id: wh.id, stock_condition: "GOOD", qty: 10 },
        { item_id: fg.id, location_id: wh.id, stock_condition: "GOOD", qty: 99 },
      ],
      ACTOR,
      periodMonth,
    );

    expect(result.applied).toBe(1);
    const stock = await stockOf(fg.id, wh.id, "GOOD");
    expect(Number(stock!.qty)).toBe(99);
  });

  test("multiple location-groups processed independently", async () => {
    const fg = await seedFg("5");
    const wh1 = await seedWh("5a");
    const wh2 = await seedWh("5b");

    const result = await applyFGStockImport(
      [
        { item_id: fg.id, location_id: wh1.id, stock_condition: "GOOD", qty: 15 },
        { item_id: fg.id, location_id: wh2.id, stock_condition: "GOOD", qty: 25 },
      ],
      ACTOR,
      periodMonth,
    );

    expect(result.applied).toBe(2);
    const s1 = await stockOf(fg.id, wh1.id, "GOOD");
    const s2 = await stockOf(fg.id, wh2.id, "GOOD");
    expect(Number(s1!.qty)).toBe(15);
    expect(Number(s2!.qty)).toBe(25);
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

  test("race: bulk import vs concurrent /adjust on same (item_id, location_id) — no lost update", async () => {
    const stockService =
      await import("../../../../../modules/application/inventory/fg/stock/stock.service.js");
    const fg = await seedFg("6");
    const wh = await seedWh("6");
    await prisma.itemStock.create({
      data: {
        item_id: fg.id,
        location_id: wh.id,
        period_month: periodMonth,
        qty: 100,
        qty_before: 0,
        updated_by: ACTOR,
      },
    });

    await Promise.all([
      applyFGStockImport(
        [{ item_id: fg.id, location_id: wh.id, stock_condition: "GOOD", qty: 150 }],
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
          idempotency_key: crypto.randomUUID(),
        },
        ACTOR_USER,
      ),
    ]);

    const stock = await stockOf(fg.id, wh.id, "GOOD");
    expect([150, 160]).toContain(Number(stock!.qty));
  });

  test("concurrent same-row lazy-seed — both succeed via upsert ON CONFLICT", async () => {
    const fg = await seedFg("7");
    const wh = await seedWh("7");

    const [r1, r2] = await Promise.all([
      applyFGStockImport(
        [{ item_id: fg.id, location_id: wh.id, stock_condition: "GOOD", qty: 50 }],
        ACTOR,
        periodMonth,
      ),
      applyFGStockImport(
        [{ item_id: fg.id, location_id: wh.id, stock_condition: "GOOD", qty: 50 }],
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

    const stock = await stockOf(fg.id, wh.id, "GOOD");
    expect(Number(stock!.qty)).toBe(50);
  });
});

describe("applyFGStockImport — item state under the item lock", () => {
  test("a row whose item is in Trash is skipped with a warning; no balance and no movement", async () => {
    const item = await seedItem({ sku: "BULK-FG-T1", slug: "bulk-fg-t1", roles: ["FG"], deleted_at: new Date() });
    const wh = await seedWh("t1");

    const result = await applyFGStockImport([{ item_id: item.id, location_id: wh.id, stock_condition: "GOOD", qty: 5 }], ACTOR, periodMonth);

    expect(result).toMatchObject({ applied: 0, unchanged: 0, skipped: 1 });
    expect(result.warnings.join(" ")).toContain("BULK-FG-T1");
    expect(await prisma.itemStock.count({ where: { item_id: item.id } })).toBe(0);
    expect(await prisma.stockMovement.count({ where: { item_id: item.id } })).toBe(0);
  });

  test("a row whose item lost the FG role is skipped with a warning", async () => {
    const item = await seedFg("T2");
    const wh = await seedWh("t2");
    await prisma.finishGoodDetail.update({ where: { item_id: item.id }, data: { removed_at: new Date() } });

    const result = await applyFGStockImport([{ item_id: item.id, location_id: wh.id, stock_condition: "GOOD", qty: 5 }], ACTOR, periodMonth);

    expect(result).toMatchObject({ applied: 0, unchanged: 0, skipped: 1 });
    expect(result.warnings.join(" ")).toContain("BULK-FG-T2");
    expect(await prisma.itemStock.count({ where: { item_id: item.id } })).toBe(0);
  });
});

describe("applyFGStockImport zero rows", () => {
  test("QTY 0 with no stock history is unchanged: the period row is created (IM8), no movement", async () => {
    const item = await seedFg("8");
    const wh = await seedWh("8");

    const result = await applyFGStockImport([{ item_id: item.id, location_id: wh.id, stock_condition: "GOOD", qty: 0 }], ACTOR, periodMonth);

    expect(result).toMatchObject({ applied: 0, unchanged: 1, skipped: 0 });
    expect(await prisma.itemStock.count({ where: { item_id: item.id } })).toBe(1);
    expect(await prisma.stockMovement.count({ where: { entity_id: item.id } })).toBe(0);
  });

  test("QTY 0 still zeroes stock carried from an earlier month", async () => {
    const item = await seedFg("9");
    const wh = await seedWh("9");
    const previousMonth = new Date(Date.UTC(periodMonth.getUTCFullYear(), periodMonth.getUTCMonth() - 1, 1));
    await prisma.itemStock.create({
      data: { item_id: item.id, location_id: wh.id, period_month: previousMonth, qty: 12, qty_before: 0, updated_by: ACTOR },
    });

    const result = await applyFGStockImport([{ item_id: item.id, location_id: wh.id, stock_condition: "GOOD", qty: 0 }], ACTOR, periodMonth);

    expect(result).toMatchObject({ applied: 1, unchanged: 0 });
    const current = await prisma.itemStock.findFirstOrThrow({
      where: { item_id: item.id, location_id: wh.id, period_month: periodMonth },
    });
    expect(Number(current.qty)).toBe(0);
    expect(Number(current.qty_before)).toBe(12);
  });

  test("non-zero import in a new month records the delta from the carried-forward stock", async () => {
    const item = await seedFg("9");
    const wh = await seedWh("9");
    const previousMonth = new Date(Date.UTC(periodMonth.getUTCFullYear(), periodMonth.getUTCMonth() - 1, 1));
    await prisma.itemStock.create({
      data: { item_id: item.id, location_id: wh.id, period_month: previousMonth, qty: 12, qty_before: 0, updated_by: ACTOR },
    });

    const result = await applyFGStockImport([{ item_id: item.id, location_id: wh.id, stock_condition: "GOOD", qty: 15 }], ACTOR, periodMonth);

    expect(result.applied).toBe(1);
    const mov = await prisma.stockMovement.findFirstOrThrow({ where: { entity_id: item.id, period_month: periodMonth } });
    expect(mov.type).toBe("IN");
    expect(Number(mov.qty)).toBe(3);
    expect(Number(mov.qty_before)).toBe(12);
  });

  test("QTY 0 equal to carried-forward zero is unchanged", async () => {
    const item = await seedFg("9");
    const wh = await seedWh("9");
    const previousMonth = new Date(Date.UTC(periodMonth.getUTCFullYear(), periodMonth.getUTCMonth() - 1, 1));
    await prisma.itemStock.create({
      data: { item_id: item.id, location_id: wh.id, period_month: previousMonth, qty: 0, qty_before: 5, updated_by: ACTOR },
    });

    const result = await applyFGStockImport([{ item_id: item.id, location_id: wh.id, stock_condition: "GOOD", qty: 0 }], ACTOR, periodMonth);

    expect(result).toMatchObject({ applied: 0, unchanged: 1 });
    expect(await prisma.itemStock.count({ where: { item_id: item.id, period_month: periodMonth } })).toBe(1);
  });

  test("mixed batch: no-op zeros are counted unchanged while real rows apply", async () => {
    const zero = await seedFg("8");
    const real = await seedFg("9");
    const wh = await seedWh("8");

    const result = await applyFGStockImport(
      [
        { item_id: zero.id, location_id: wh.id, stock_condition: "GOOD", qty: 0 },
        { item_id: real.id, location_id: wh.id, stock_condition: "GOOD", qty: 7 },
      ],
      ACTOR,
      periodMonth,
    );

    expect(result).toMatchObject({ applied: 1, unchanged: 1 });
  });
});

describe("applyFGStockImport — CONDITION rows (S05, ST-15)", () => {
  const balance = async (itemId: string, locationId: string, condition: "GOOD" | "REJECT"): Promise<number | null> => {
    const row = await stockOf(itemId, locationId, condition);
    return row ? Number(row.qty) : null;
  };

  test("GOOD 90 + REJECT 10, then a GOOD 100 row sets GOOD 100 and keeps REJECT 10", async () => {
    const fg = await seedFg("8");
    const wh = await seedWh("c8");
    await prisma.itemStock.createMany({ data: [
      { item_id: fg.id, location_id: wh.id, stock_condition: "GOOD", period_month: periodMonth, qty: 90 },
      { item_id: fg.id, location_id: wh.id, stock_condition: "REJECT", period_month: periodMonth, qty: 10 },
    ] });
    const result = await applyFGStockImport([{ item_id: fg.id, location_id: wh.id, stock_condition: "GOOD", qty: 100 }], ACTOR, periodMonth);
    expect(result.applied).toBe(1);
    expect(await balance(fg.id, wh.id, "GOOD")).toBe(100);
    expect(await balance(fg.id, wh.id, "REJECT")).toBe(10);
  });

  test("a REJECT 0 row sets REJECT to 0 without touching GOOD; the no-op key includes the condition", async () => {
    const fg = await seedFg("9");
    const wh = await seedWh("c9");
    await prisma.itemStock.createMany({ data: [
      { item_id: fg.id, location_id: wh.id, stock_condition: "GOOD", period_month: periodMonth, qty: 90 },
      { item_id: fg.id, location_id: wh.id, stock_condition: "REJECT", period_month: periodMonth, qty: 10 },
    ] });
    expect(await applyFGStockImport([{ item_id: fg.id, location_id: wh.id, stock_condition: "REJECT", qty: 0 }], ACTOR, periodMonth)).toMatchObject({ applied: 1 });
    expect(await balance(fg.id, wh.id, "REJECT")).toBe(0);
    expect(await balance(fg.id, wh.id, "GOOD")).toBe(90);
    expect(await applyFGStockImport([{ item_id: fg.id, location_id: wh.id, stock_condition: "REJECT", qty: 0 }], ACTOR, periodMonth)).toMatchObject({ applied: 0, unchanged: 1 });
  });
});

describe("applyFGStockImport — target month only (spec §7.1, review r1 F1)", () => {
  test("an import for September sets September only; the October snapshot stays", async () => {
    const fg = await seedFg("7");
    const wh = await seedWh("c7");
    const september = new Date("2026-09-01T00:00:00.000Z");
    const october = new Date("2026-10-01T00:00:00.000Z");
    await prisma.itemStock.createMany({ data: [
      { item_id: fg.id, location_id: wh.id, stock_condition: "GOOD", period_month: september, qty: 10 },
      { item_id: fg.id, location_id: wh.id, stock_condition: "GOOD", period_month: october, qty: 4 },
    ] });
    const result = await applyFGStockImport([{ item_id: fg.id, location_id: wh.id, stock_condition: "GOOD", qty: 12 }], ACTOR, september);
    expect(result.applied).toBe(1);
    const qtyOf = async (period: Date) => Number((await prisma.itemStock.findUniqueOrThrow({
      where: { item_stock_period_unique: { item_id: fg.id, location_id: wh.id, stock_condition: "GOOD", period_month: period } },
    })).qty);
    expect(await qtyOf(september)).toBe(12);
    expect(await qtyOf(october)).toBe(4);
  });
});

describe("applyFGStockImport — unchanged qty in a month without its own row", () => {
  const previousMonth = new Date(Date.UTC(periodMonth.getUTCFullYear(), periodMonth.getUTCMonth() - 1, 1));

  test("writes the period row at the carried qty, with no movement; a second import writes nothing", async () => {
    const item = await seedFg("6");
    const wh = await seedWh("u6");
    await prisma.itemStock.create({
      data: { item_id: item.id, location_id: wh.id, period_month: previousMonth, qty: 12, qty_before: 0, updated_by: ACTOR },
    });
    const rows = [{ item_id: item.id, location_id: wh.id, stock_condition: "GOOD" as const, qty: 12 }];

    const first = await applyFGStockImport(rows, ACTOR, periodMonth);

    expect(first).toMatchObject({ applied: 0, unchanged: 1, skipped: 0 });
    const current = await prisma.itemStock.findUniqueOrThrow({
      where: { item_stock_period_unique: { item_id: item.id, location_id: wh.id, stock_condition: "GOOD", period_month: periodMonth } },
    });
    expect([Number(current.qty), Number(current.qty_before)]).toEqual([12, 12]);
    expect(await prisma.stockMovement.count({ where: { entity_id: item.id } })).toBe(0);

    const second = await applyFGStockImport(rows, ACTOR, periodMonth);

    expect(second).toMatchObject({ applied: 0, unchanged: 1, skipped: 0 });
    expect(await prisma.itemStock.count({ where: { item_id: item.id } })).toBe(2);
  });

  test("IM8, D14: QTY 0 on a carried balance of 0 still creates the period row (a confirmed count), without a movement", async () => {
    const item = await seedFg("5");
    const wh = await seedWh("zfg");
    const lastMonth = new Date(Date.UTC(periodMonth.getUTCFullYear(), periodMonth.getUTCMonth() - 1, 1));
    await prisma.itemStock.create({
      data: { item_id: item.id, location_id: wh.id, period_month: lastMonth, qty: 0, qty_before: 3, updated_by: ACTOR },
    });

    const result = await applyFGStockImport([{ item_id: item.id, location_id: wh.id, stock_condition: "GOOD", qty: 0 }], ACTOR, periodMonth);

    expect(result).toMatchObject({ applied: 0, unchanged: 1, skipped: 0 });
    const created = await stockOf(item.id, wh.id, "GOOD");
    expect([Number(created?.qty), Number(created?.qty_before)]).toEqual([0, 0]);
    expect(await prisma.stockMovement.count({ where: { entity_id: item.id } })).toBe(0);
  });

  test("IM8, D14: a post that commits after the preview cannot leave a nonzero balance when the CSV says 0", async () => {
    const item = await seedFg("6");
    const wh = await seedWh("zfg-race");
    await prisma.itemStock.create({
      data: { item_id: item.id, location_id: wh.id, period_month: periodMonth, qty: 0, qty_before: 0, updated_by: ACTOR },
    });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    const holder = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM items WHERE id = ${item.id} FOR UPDATE`;
      taken();
      await gate;
      await tx.itemStock.updateMany({ where: { item_id: item.id, location_id: wh.id, period_month: periodMonth }, data: { qty: 5 } });
    }, { timeout: 20_000 });
    await lockTaken;

    const importing = applyFGStockImport([{ item_id: item.id, location_id: wh.id, stock_condition: "GOOD", qty: 0 }], ACTOR, periodMonth);
    await Promise.race([importing, waitUntil(async () => (await lockWaiters()) >= 1)]);
    release();
    await holder;
    const result = await importing;

    expect(result).toMatchObject({ applied: 1, skipped: 0 });
    expect(Number((await stockOf(item.id, wh.id, "GOOD"))?.qty)).toBe(0);
  });
});
