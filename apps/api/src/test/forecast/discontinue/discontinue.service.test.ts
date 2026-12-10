import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { ResponseDiscontinueFgSchema, ResponseDiscontinueLossSchema } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { getLoss, listFg, resetAnchor, saveAnchor } from "../../../modules/application/forecast/discontinue/discontinue.service.js";
import {
  ACTOR, PERIOD, cleanupDiscontinue, createAnchorGroup, createFg, createOpenPo, createPrismaCallCounter, createRate, createRm,
  createSupplier, lockWaiters, setAnchor, setPreferredPrice, setQcStock, setRecipe, setStock, waitUntil,
} from "./discontinue.fixtures.js";

beforeEach(cleanupDiscontinue);
afterEach(cleanupDiscontinue);

const query = (extra: Record<string, unknown> = {}) => ({ ...PERIOD, page: 1, take: 20, order: "asc" as const, search: "FDISC", ...extra });

/** One Discontinue FG with an anchor RM (0.3) and a second RM (0.7). */
async function seedFg(key: string, options: { name?: string } = {}) {
  const fg = await createFg(key, options);
  const anchor = await createRm(`${key}-a`);
  const other = await createRm(`${key}-b`);
  await setRecipe(fg.id, [{ rm_id: anchor.id, quantity: "0.3" }, { rm_id: other.id, quantity: "0.7" }]);
  return { fg, anchor, other };
}

describe("BR1 Discontinue FG list", () => {
  test("lists Discontinue FG paged, sorted by code; other statuses, deleted FG, and FG without a counted line are left out", async () => {
    await seedFg("C");
    await seedFg("A");
    await seedFg("B");
    const active = await createFg("ACT", { status: "ACTIVE" });
    const deleted = await createFg("DEL", { deleted: true });
    const othersOnly = await createFg("OTH");
    const others = await createRm("oth", { is_others: true });
    const rm = await createRm("shared");
    await setRecipe(active.id, [{ rm_id: rm.id, quantity: 1 }]);
    await setRecipe(deleted.id, [{ rm_id: rm.id, quantity: 1 }]);
    await setRecipe(othersOnly.id, [{ rm_id: others.id, quantity: 1 }]);

    const first = await listFg(query({ take: 2 }));
    const second = await listFg(query({ take: 2, page: 2 }));

    expect(first.total).toBe(3);
    expect(first.items.map((row) => row.fg_code)).toEqual(["FDISC-A", "FDISC-B"]);
    expect(second.items.map((row) => row.fg_code)).toEqual(["FDISC-C"]);
    expect(first.items.every((row) => ResponseDiscontinueFgSchema.safeParse(row).success)).toBe(true);
  });

  test("searches by code and by name, and sorts by name descending", async () => {
    await seedFg("X1", { name: "Zeta Discontinue" });
    await seedFg("X2", { name: "Alpha Discontinue" });

    const byCode = await listFg(query({ search: "fdisc-x1" }));
    const byName = await listFg(query({ search: "alpha" }));
    const byNameDesc = await listFg(query({ search: "discontinue", sortBy: "name", order: "desc" }));

    expect(byCode.items.map((row) => row.fg_code)).toEqual(["FDISC-X1"]);
    expect(byName.items.map((row) => row.fg_code)).toEqual(["FDISC-X2"]);
    expect(byNameDesc.items.map((row) => row.fg_name)).toEqual(["Zeta Discontinue", "Alpha Discontinue"]);
  });
});

describe("BR2, BR3 recipe RMs of a Discontinue FG", () => {
  test("applies the FG size and the anchor-group factor, sums two lines of one RM, and leaves out FO-ALK, Others, and deleted RM", async () => {
    const fg = await createFg("R", { size: 30 });
    const sized = await createRm("sized");
    const sheet = await createRm("sheet");
    const twice = await createRm("twice");
    const alcohol = await createRm("alk", { barcode: "FO-ALK" });
    const others = await createRm("oth", { is_others: true });
    const deleted = await createRm("del", { deleted: true });
    await createAnchorGroup("KT", sheet.id, "0.25");
    await setRecipe(fg.id, [
      { rm_id: sized.id, quantity: "0.5", use_size_calc: true },
      { rm_id: sheet.id, quantity: "2" },
      { rm_id: twice.id, quantity: "0.1" },
      { rm_id: twice.id, quantity: "0.2" },
      { rm_id: alcohol.id, quantity: "1" },
      { rm_id: others.id, quantity: "1" },
      { rm_id: deleted.id, quantity: "1" },
    ]);

    const [row] = (await listFg(query())).items;

    const effective = Object.fromEntries((row?.recipe_rms ?? []).map((rm) => [rm.rm_slug, rm.effective_quantity]));
    expect(effective).toEqual({ [sized.slug]: 15, [sheet.slug]: 0.5, [twice.slug]: 0.3 });
    expect(row?.recipe_rms.find((rm) => rm.rm_slug === sized.slug)).toMatchObject({ rm_code: sized.barcode, rm_name: sized.name, uom: "KG" });
  });
});

describe("BR4 anchor save", () => {
  test("upserts one anchor per FG and month and returns the FG row with the equivalent FG", async () => {
    const { fg, anchor, other } = await seedFg("S");

    const first = await saveAnchor({ fg_slug: fg.slug, ...PERIOD, anchor_rm_slug: anchor.slug, quantity: 100 }, ACTOR);
    const second = await saveAnchor({ fg_slug: fg.slug, ...PERIOD, anchor_rm_slug: other.slug, quantity: 35 }, "fdisc.other@test.local");

    expect(first.anchor).toEqual({ rm_slug: anchor.slug, rm_name: anchor.name, quantity: 100, equivalent_fg: 333.33333333, valid: true });
    expect(second.anchor).toMatchObject({ rm_slug: other.slug, quantity: 35, equivalent_fg: 50, valid: true });
    const stored = await prisma.discontinueAnchor.findMany({ where: { fg_id: fg.id } });
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ anchor_rm_id: other.id, created_by: ACTOR, updated_by: "fdisc.other@test.local" });
    expect(ResponseDiscontinueFgSchema.safeParse(second).success).toBe(true);
  });

  test("a non-recipe RM or an excluded recipe RM as anchor is 400 and nothing is saved", async () => {
    const { fg } = await seedFg("N");
    const stranger = await createRm("stranger");
    const alcohol = await createRm("alk", { barcode: "FO-ALK" });
    await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: alcohol.id, quantity: 1 } });

    await expect(saveAnchor({ fg_slug: fg.slug, ...PERIOD, anchor_rm_slug: stranger.slug, quantity: 1 }, ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    await expect(saveAnchor({ fg_slug: fg.slug, ...PERIOD, anchor_rm_slug: alcohol.slug, quantity: 1 }, ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    expect(await prisma.discontinueAnchor.count({ where: { fg_id: fg.id } })).toBe(0);
  });

  test("an anchor RM with effective quantity 0 is 400", async () => {
    const fg = await createFg("Z");
    const sized = await createRm("sized");
    await setRecipe(fg.id, [{ rm_id: sized.id, quantity: "1", use_size_calc: true }]);

    await expect(saveAnchor({ fg_slug: fg.slug, ...PERIOD, anchor_rm_slug: sized.slug, quantity: 1 }, ACTOR)).rejects.toMatchObject({ statusCode: 400 });
  });

  test("an FG that is not DISCONTINUE, or unknown, is 404", async () => {
    const active = await createFg("ACT", { status: "ACTIVE" });
    const rm = await createRm("act");
    await setRecipe(active.id, [{ rm_id: rm.id, quantity: 1 }]);

    await expect(saveAnchor({ fg_slug: active.slug, ...PERIOD, anchor_rm_slug: rm.slug, quantity: 1 }, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
    await expect(saveAnchor({ fg_slug: "fdisc-fg-missing", ...PERIOD, anchor_rm_slug: rm.slug, quantity: 1 }, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("BR5 anchor validity on read", () => {
  test("an anchor whose RM left the recipe is invalid: equivalent 0, every need 0, anchor_valid false", async () => {
    const { fg, anchor, other } = await seedFg("I");
    await setAnchor(fg.id, anchor.id, 100);
    await prisma.fGRecipeItem.deleteMany({ where: { fg_id: fg.id, rm_id: anchor.id } });

    const [row] = (await listFg(query())).items;
    const loss = await getLoss(fg.slug, PERIOD);

    expect(row?.anchor).toEqual({ rm_slug: anchor.slug, rm_name: anchor.name, quantity: 100, equivalent_fg: 0, valid: false });
    expect(loss.anchor_valid).toBe(false);
    expect(loss.rows.map((lossRow) => [lossRow.rm_slug, lossRow.need])).toEqual([[other.slug, 0]]);
  });
});

describe("BR6, BR7 loss check", () => {
  test("rows per RM with stock, Open PO, need, need to buy, remaining, IDR and USD prices, and totals", async () => {
    const { fg, anchor, other } = await seedFg("L");
    const idr = await createSupplier("idr");
    const usd = await createSupplier("usd", "USD");
    await createRate(15000, 0);
    await createRate(16000, 1);
    await setPreferredPrice(anchor.id, idr.id, "1000");
    await setPreferredPrice(other.id, usd.id, "0.5");
    await setStock(anchor.id, 150);
    await setStock(other.id, 20);
    await createOpenPo("l1", other.id, idr.id, 10);
    await setAnchor(fg.id, anchor.id, 30);

    const loss = ResponseDiscontinueLossSchema.parse(await getLoss(fg.slug, PERIOD));

    // Equivalent FG = 30 ÷ 0.3 = 100; other need = 70.
    expect(loss.rows).toEqual([
      { rm_slug: anchor.slug, rm_code: anchor.barcode, rm_name: anchor.name, uom: "KG", stock: 150, in_qc: 0, open_po: 0, need: 30, need_to_buy: 0, remaining: 120, unit_price: 1000, remaining_value: 120000, purchase_value: 0 },
      { rm_slug: other.slug, rm_code: other.barcode, rm_name: other.name, uom: "KG", stock: 20, in_qc: 0, open_po: 10, need: 70, need_to_buy: 40, remaining: 0, unit_price: 8000, remaining_value: 0, purchase_value: 320000 },
    ]);
    expect(loss).toMatchObject({ remaining_value: 120000, purchase_value: 320000, missing_prices: 0, anchor_valid: true });
  });

  test("no preferred supplier, or a foreign currency without a valid snapshot, gives null values counted in missing_prices", async () => {
    const { fg, anchor, other } = await seedFg("M");
    const usd = await createSupplier("usd", "USD");
    await setPreferredPrice(other.id, usd.id, "2");
    await createRate(16000);
    await prisma.exchangeRateHistory.create({ data: { usd_sell: 16000, cny_sell: 2000, eur_sell: 17000, jpy_sell: null, fetched_at: new Date("2095-02-01T00:00:00.000Z") } });
    await setAnchor(fg.id, anchor.id, 3);
    const rollback = new Error("rollback");

    // Every snapshot becomes invalid inside a transaction that rolls back, so no real snapshot changes.
    let loss: Awaited<ReturnType<typeof getLoss>> | undefined;
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`UPDATE exchange_rate_history SET jpy_sell = NULL`;
      loss = await getLoss(fg.slug, PERIOD, tx);
      throw rollback;
    }).catch((error: unknown) => { if (error !== rollback) throw error; });

    expect(loss?.rows.map((row) => [row.rm_slug, row.unit_price, row.purchase_value])).toEqual([[anchor.slug, null, null], [other.slug, null, null]]);
    expect(loss).toMatchObject({ missing_prices: 2, remaining_value: 0, purchase_value: 0 });
    expect(await prisma.exchangeRateHistory.count({ where: { fetched_at: { gte: new Date("2095-01-01T00:00:00.000Z") }, jpy_sell: { not: null } } })).toBe(1);
  });

  test("an unknown or non-Discontinue FG is 404", async () => {
    const active = await createFg("ACT", { status: "ACTIVE" });

    await expect(getLoss(active.slug, PERIOD)).rejects.toMatchObject({ statusCode: 404 });
    await expect(getLoss("fdisc-fg-missing", PERIOD)).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("BR8 loss check with Di QC (AC27)", () => {
  /** One Discontinue FG whose only recipe RM is the anchor, so the need equals the anchor quantity. */
  async function seedSingleRm(key: string) {
    const fg = await createFg(key);
    const rm = await createRm(key);
    await setRecipe(fg.id, [{ rm_id: rm.id, quantity: 1 }]);
    const supplier = await createSupplier(key);
    await setStock(rm.id, 50);
    await setQcStock(rm.id, 58);
    await createOpenPo(key, rm.id, supplier.id, 42);
    return { fg, rm };
  }

  test("AC27: need 200 with stock 50, Di QC 58, Open PO 42 gives need to buy 50 and remaining 0", async () => {
    const { fg, rm } = await seedSingleRm("dq1");
    await setAnchor(fg.id, rm.id, 200);

    const loss = ResponseDiscontinueLossSchema.parse(await getLoss(fg.slug, PERIOD));

    expect(loss.rows).toEqual([
      { rm_slug: rm.slug, rm_code: rm.barcode, rm_name: rm.name, uom: "KG", stock: 50, in_qc: 58, open_po: 42, need: 200, need_to_buy: 50, remaining: 0, unit_price: null, remaining_value: null, purchase_value: null },
    ]);
  });

  test("AC27: need 80 with the same supply gives need to buy 0 and remaining 28", async () => {
    const { fg, rm } = await seedSingleRm("dq2");
    await setAnchor(fg.id, rm.id, 80);

    const loss = ResponseDiscontinueLossSchema.parse(await getLoss(fg.slug, PERIOD));

    expect(loss.rows[0]).toMatchObject({ in_qc: 58, need: 80, need_to_buy: 0, remaining: 28 });
  });
});

describe("anchor reset", () => {
  test("deletes the anchor of the month; a second reset is 404", async () => {
    const { fg, anchor } = await seedFg("D");
    await setAnchor(fg.id, anchor.id, 10);
    await setAnchor(fg.id, anchor.id, 10, { month: PERIOD.month + 1, year: PERIOD.year });

    expect(await resetAnchor(fg.slug, PERIOD)).toEqual({ reset: true });
    await expect(resetAnchor(fg.slug, PERIOD)).rejects.toMatchObject({ statusCode: 404 });
    expect(await prisma.discontinueAnchor.count({ where: { fg_id: fg.id } })).toBe(1);
  });

  test("an unknown FG is 404", async () => {
    await expect(resetAnchor("fdisc-fg-missing", PERIOD)).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("N3 month lock", () => {
  async function holdMonthLock() {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    const holder = prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`forecast-discontinue:${PERIOD.year}-${PERIOD.month}`}::text, 0))`;
      taken();
      await gate;
    }, { timeout: 20_000 });
    await lockTaken;
    return { release, holder };
  }

  test("anchor save waits for the month lock", async () => {
    const { fg, anchor } = await seedFg("K");
    const { release, holder } = await holdMonthLock();

    const saving = saveAnchor({ fg_slug: fg.slug, ...PERIOD, anchor_rm_slug: anchor.slug, quantity: 5 }, ACTOR);
    await waitUntil(async () => (await lockWaiters()) >= 1);
    expect(await prisma.discontinueAnchor.count({ where: { fg_id: fg.id } })).toBe(0);
    release();
    await holder;

    expect((await saving).anchor?.quantity).toBe(5);
  });

  test("anchor reset waits for the month lock", async () => {
    const { fg, anchor } = await seedFg("K2");
    await setAnchor(fg.id, anchor.id, 5);
    const { release, holder } = await holdMonthLock();

    const resetting = resetAnchor(fg.slug, PERIOD);
    await waitUntil(async () => (await lockWaiters()) >= 1);
    expect(await prisma.discontinueAnchor.count({ where: { fg_id: fg.id } })).toBe(1);
    release();
    await holder;

    expect(await resetting).toEqual({ reset: true });
  });
});

// The Prisma call count proves batching (T09); the D09 check (no query inside a loop) was done by reading the code.
describe("N5 batched reads", () => {
  test("the FG list Prisma call count is the same for 1 FG and for 5 FG", async () => {
    await seedFg("Q0");
    const one = createPrismaCallCounter(prisma);
    await listFg(query(), one.db);
    for (const key of ["Q1", "Q2", "Q3", "Q4"]) {
      const { fg, anchor } = await seedFg(key);
      await setAnchor(fg.id, anchor.id, 1);
    }

    const five = createPrismaCallCounter(prisma);
    const result = await listFg(query(), five.db);

    expect(result.items).toHaveLength(5);
    expect(one.prismaCallCount()).toBeGreaterThan(0);
    expect(five.prismaCallCount()).toBe(one.prismaCallCount());
  });

  test("the loss Prisma call count is the same for 1 RM and for 12 RM", async () => {
    const small = await createFg("P1");
    const smallRm = await createRm("p1");
    await setRecipe(small.id, [{ rm_id: smallRm.id, quantity: 1 }]);
    await setAnchor(small.id, smallRm.id, 1);
    const large = await createFg("P12");
    const rms = await Promise.all(Array.from({ length: 12 }, (_, index) => createRm(`p12-${index}`)));
    await setRecipe(large.id, rms.map((rm) => ({ rm_id: rm.id, quantity: 1 })));
    await setAnchor(large.id, rms[0]!.id, 1);

    const one = createPrismaCallCounter(prisma);
    await getLoss(small.slug, PERIOD, one.db);
    const twelve = createPrismaCallCounter(prisma);
    const loss = await getLoss(large.slug, PERIOD, twelve.db);

    expect(loss.rows).toHaveLength(12);
    expect(twelve.prismaCallCount()).toBe(one.prismaCallCount());
  });
});
