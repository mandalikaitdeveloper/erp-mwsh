import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { runMonthCarry } from "../../../modules/application/warehouse/transfer/carry/carry.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { ensureSystemWarehouse } from "../../fixtures/system-warehouse.js";
import { cleanupTransferFixtures, seedTransferFixture, type TransferFixture } from "../../fixtures/transfer.js";

// BR27, AC37: at the start of a month the open in-transit balance of each item becomes the balance of the new month,
// with no stock movement. The clock is fixed, so the tests do not depend on the real month.
const NOW = new Date("2027-03-15T03:00:00.000Z"); // 10:00 WIB, 15 March 2027
const MARCH = new Date("2027-03-01T00:00:00.000Z");
const FEB = new Date("2027-02-01T00:00:00.000Z");
const JAN = new Date("2027-01-01T00:00:00.000Z");

let fx: TransferFixture;
let transit: { id: string };
beforeEach(async () => { await cleanupTransferFixtures(); fx = await seedTransferFixture(); transit = await ensureSystemWarehouse(); });
afterEach(cleanupTransferFixtures);

const rmRow = (rmId: string, month: Date, qty: number, condition: "GOOD" | "REJECT" = "GOOD", location = transit.id) =>
    prisma.rMStock.create({ data: { rm_id: rmId, location_id: location, stock_condition: condition, period_month: month, qty, qty_before: 0 } });
const fgRow = (fgId: string, month: Date, qty: number, condition: "GOOD" | "REJECT" = "GOOD") =>
    prisma.fGStock.create({ data: { fg_id: fgId, location_id: transit.id, stock_condition: condition, period_month: month, qty, qty_before: 0 } });
const rmMarch = (rmId: string) => prisma.rMStock.findMany({ where: { rm_id: rmId, location_id: transit.id, period_month: MARCH }, orderBy: { stock_condition: "asc" } });
const movements = () => prisma.stockMovement.count({ where: { location_id: transit.id } });

describe("month carry of the system Warehouse (BR27, AC37)", () => {
  test("the RM pass and the FG pass each write the month row with qty and qty_before equal and no movement", async () => {
    await rmRow(fx.rm.id, FEB, 35);
    await rmRow(fx.rm.id, FEB, 5, "REJECT");
    await fgRow(fx.fg.id, FEB, 12);
    const before = await movements();

    const result = await runMonthCarry({ now: NOW });

    expect(result).toMatchObject({ rm: expect.any(Number), fg: expect.any(Number) });
    const rm = await rmMarch(fx.rm.id);
    expect(rm.map((row) => [row.stock_condition, Number(row.qty), Number(row.qty_before)])).toEqual([["GOOD", 35, 35], ["REJECT", 5, 5]]);
    const fg = await prisma.fGStock.findFirstOrThrow({ where: { fg_id: fx.fg.id, location_id: transit.id, period_month: MARCH } });
    expect(fg).toMatchObject({ qty: 12, qty_before: 12, stock_condition: "GOOD" });
    expect(await movements()).toBe(before);
  });

  test("a second run changes nothing", async () => {
    await rmRow(fx.rm.id, FEB, 35);
    await runMonthCarry({ now: NOW });
    const first = await rmMarch(fx.rm.id);
    const again = await runMonthCarry({ now: NOW });

    expect(again).toEqual({ rm: 0, fg: 0 });
    const second = await rmMarch(fx.rm.id);
    expect(second).toHaveLength(1);
    expect(second[0]?.updated_at.getTime()).toBe(first[0]?.updated_at.getTime());
  });

  test("a balance of 0 gets no row, and the latest earlier balance wins over an older one", async () => {
    await rmRow(fx.rm.id, JAN, 20);
    await rmRow(fx.rm.id, FEB, 0);
    await rmRow(fx.rm2.id, JAN, 10);
    await rmRow(fx.rm2.id, FEB, 35);

    await runMonthCarry({ now: NOW });

    expect(await rmMarch(fx.rm.id)).toHaveLength(0);
    expect((await rmMarch(fx.rm2.id)).map((row) => Number(row.qty))).toEqual([35]);
  });

  test("an item that already has a row for the month is left as it is", async () => {
    await rmRow(fx.rm.id, FEB, 35);
    await rmRow(fx.rm.id, MARCH, 7);

    await runMonthCarry({ now: NOW });

    expect((await rmMarch(fx.rm.id)).map((row) => Number(row.qty))).toEqual([7]);
  });

  test("only the system Warehouse is carried; a standard Warehouse row of the same item is not", async () => {
    await rmRow(fx.rm.id, FEB, 9, "GOOD", fx.source.id);
    await runMonthCarry({ now: NOW });
    expect(await prisma.rMStock.count({ where: { rm_id: fx.rm.id, period_month: MARCH } })).toBe(0);
  });

  test("work runs in chunks of the given size, and every item is carried", async () => {
    const extra = await Promise.all(Array.from({ length: 5 }, (_, index) =>
      prisma.rawMaterial.create({ data: { barcode: `TRFT-CH${index}-${Date.now()}`, slug: `trf-t-chunk-${index}-${Date.now()}`, name: `TRF-T chunk ${index}`, is_others: false }, select: { id: true } })));
    for (const rm of extra) await rmRow(rm.id, FEB, 4);

    const result = await runMonthCarry({ now: NOW, chunkSize: 2 });

    expect(result.rm).toBe(5);
    expect(await prisma.rMStock.count({ where: { rm_id: { in: extra.map((rm) => rm.id) }, period_month: MARCH, qty: 4 } })).toBe(5);
  });

  test("a held item parent lock makes the carry wait for the posting, then it carries the balance the posting left (F3)", async () => {
    await rmRow(fx.rm.id, FEB, 35);
    // A correction posting in flight: it holds the item parent lock and has changed the February balance, not yet committed.
    // The foreign key alone would only delay the insert; the carry must also read the balance after the posting commits.
    const holder = await holdLock(async (tx) => {
      await tx.$queryRaw`SELECT id FROM raw_materials WHERE id = ${fx.rm.id} FOR UPDATE`;
      await tx.rMStock.updateMany({ where: { rm_id: fx.rm.id, location_id: transit.id, period_month: FEB }, data: { qty: 25 } });
    });
    const carry = runMonthCarry({ now: NOW }).then((value) => ({ ok: true as const, value }), (reason: unknown) => ({ ok: false as const, reason }));
    await waitForLockWaiters(1);
    expect(await rmMarch(fx.rm.id)).toHaveLength(0);

    await holder.release();
    expect((await carry).ok).toBe(true);
    expect((await rmMarch(fx.rm.id)).map((row) => Number(row.qty))).toEqual([25]);
  });

  test("B3-F2: an item whose latest balance is 0, or that already has the month row, is not locked", async () => {
    await rmRow(fx.rm.id, JAN, 20);
    await rmRow(fx.rm.id, FEB, 0); // latest balance 0: nothing to carry
    await rmRow(fx.rm2.id, FEB, 35);
    const done = await prisma.rawMaterial.create({ data: { barcode: `TRFT-DONE-${Date.now()}`, slug: `trf-t-done-${Date.now()}`, name: "TRF-T done", is_others: false }, select: { id: true } });
    await rmRow(done.id, FEB, 8);
    await rmRow(done.id, MARCH, 8); // the month row exists already
    const holders = [await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM raw_materials WHERE id = ${fx.rm.id} FOR UPDATE`; }),
      await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM raw_materials WHERE id = ${done.id} FOR UPDATE`; })];
    try {
      // The carry must finish while both rows are locked: it touches only the item that needs a row.
      const result = await Promise.race([runMonthCarry({ now: NOW }), Bun.sleep(5_000).then(() => "waited" as const)]);
      expect(result).toEqual({ rm: 1, fg: 0 });
    } finally {
      for (const holder of holders) await holder.release().catch(() => undefined);
    }
    expect((await rmMarch(fx.rm2.id)).map((row) => Number(row.qty))).toEqual([35]);
    expect(await rmMarch(fx.rm.id)).toHaveLength(0);
  });

  test("two parallel runs do one carry", async () => {
    await rmRow(fx.rm.id, FEB, 35);
    await fgRow(fx.fg.id, FEB, 3);
    const results = await Promise.all([runMonthCarry({ now: NOW }), runMonthCarry({ now: NOW })]);
    expect(results.reduce((sum, result) => sum + result.rm, 0)).toBe(1);
    expect(results.reduce((sum, result) => sum + result.fg, 0)).toBe(1);
    expect(await rmMarch(fx.rm.id)).toHaveLength(1);
  });

  test("the carry never counts as a stock posting: the item total of the month stays the carried balance", async () => {
    await rmRow(fx.rm.id, FEB, 35);
    await runMonthCarry({ now: NOW });
    const sum = await prisma.rMStock.aggregate({ where: { rm_id: fx.rm.id, period_month: MARCH, stock_condition: "GOOD" }, _sum: { qty: true } });
    expect(Number(sum._sum.qty)).toBe(35);
  });

  test("F7: the afterChunk callback runs after each chunk, and a throw stops the run before the next chunk", async () => {
    const extra = await Promise.all(Array.from({ length: 3 }, (_, index) =>
      prisma.rawMaterial.create({ data: { barcode: `TRFT-AC${index}-${Date.now()}`, slug: `trf-t-after-${index}-${Date.now()}`, name: `TRF-T after ${index}`, is_others: false }, select: { id: true } })));
    for (const rm of extra) await rmRow(rm.id, FEB, 4);
    const carried = () => prisma.rMStock.count({ where: { rm_id: { in: extra.map((rm) => rm.id) }, period_month: MARCH } });
    const seen: number[] = [];

    await expect(runMonthCarry({ now: NOW, chunkSize: 1, afterChunk: async () => { seen.push(await carried()); } })).resolves.toMatchObject({ rm: 3 });
    expect(seen).toEqual([1, 2, 3]);

    await prisma.rMStock.deleteMany({ where: { rm_id: { in: extra.map((rm) => rm.id) }, period_month: MARCH } });
    let calls = 0;
    await expect(runMonthCarry({ now: NOW, chunkSize: 1, afterChunk: async () => { calls += 1; if (calls === 2) throw new Error("lock lost"); } })).rejects.toThrow("lock lost");
    expect(calls).toBe(2);
    expect(await carried()).toBe(2);
  });
});
