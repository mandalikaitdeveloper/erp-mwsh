import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { ResponseDiscontinueFgSchema, ResponseDiscontinueLossSchema } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { getLoss, listFg, resetAnchor, saveAnchor } from "../../../modules/application/forecast/discontinue/discontinue.service.js";
import {
  ACTOR, EXCLUDED_SKU, PERIOD, cleanupDiscontinue, createItemConversion, createItemFg, createItemOpenPo, createItemRm, createPrismaCallCounter,
  createRate, createSupplier, lockWaiters, setItemAnchor, setItemPreferredPrice, setItemRecipe, setItemStock, waitUntil,
} from "./discontinue.fixtures.js";
import { createLegacyFg, createLegacyRm } from "../../production/legacy-rows.fixture.js";

beforeEach(cleanupDiscontinue);
afterEach(cleanupDiscontinue);

const query = (extra: Record<string, unknown> = {}) => ({ ...PERIOD, page: 1, take: 20, order: "asc" as const, search: "FDISC", ...extra });
const unitName = (name: string) => `FDISC-IU-${name}`;

/** One Discontinue FG item with an anchor candidate (0.3) and a second component (0.7), both in KG. */
async function seedFg(key: string, options: { name?: string } = {}) {
  const fg = await createItemFg(key, options);
  const anchor = await createItemRm(`${key}-A`);
  const other = await createItemRm(`${key}-B`);
  await setItemRecipe(fg.id, [{ componentId: anchor.id, quantity: "0.3" }, { componentId: other.id, quantity: "0.7" }]);
  return { fg, anchor, other };
}

/** AC3: FG item KTP with KA (stock unit KG, 1 KG = 232 PCS KTP, line 1 KTP) and a bottle (1 PCS). */
async function seedKtp() {
  const { conversionId, units } = await createItemConversion("KA", "KG", [["KG", 1, "KTP", 232]]);
  const fg = await createItemFg("KTP-X", { size: 30 });
  const ka = await createItemRm("KA", { unit: "KG", conversionId });
  const bottle = await createItemRm("BOTTLE", { unit: "PCS" });
  await setItemRecipe(fg.id, [{ componentId: ka.id, quantity: 1, unitId: units.KTP }, { componentId: bottle.id, quantity: 1 }]);
  return { fg, ka, bottle };
}

describe("BR1 Discontinue FG item list", () => {
  test("AC1: only the DISCONTINUE FG item with a counted recipe line shows; ACTIVE, Trash, and no recipe are left out", async () => {
    const bottle = await createItemRm("BOTTLE");
    const itemA = await createItemFg("A");
    const itemB = await createItemFg("B");
    const itemC = await createItemFg("C", { status: "ACTIVE" });
    const itemD = await createItemFg("D", { deleted: true });
    await setItemRecipe(itemA.id, [{ componentId: bottle.id, quantity: 1 }]);
    await setItemRecipe(itemC.id, [{ componentId: bottle.id, quantity: 1 }]);
    await setItemRecipe(itemD.id, [{ componentId: bottle.id, quantity: 1 }]);

    const result = await listFg(query());

    expect(result.total).toBe(1);
    expect(result.items.map((row) => row.sku)).toEqual([itemA.sku]);
    expect([itemB.sku, itemC.sku, itemD.sku].some((sku) => result.items.some((row) => row.sku === sku))).toBe(false);
  });

  test("lists paged and sorted by SKU; the page window and total follow the filter", async () => {
    await seedFg("C");
    await seedFg("A");
    await seedFg("B");

    const first = await listFg(query({ take: 2 }));
    const second = await listFg(query({ take: 2, page: 2 }));

    expect(first.total).toBe(3);
    expect(first.items.map((row) => row.sku)).toEqual(["FDISC-A", "FDISC-B"]);
    expect(second.items.map((row) => row.sku)).toEqual(["FDISC-C"]);
    expect(first.items.every((row) => ResponseDiscontinueFgSchema.safeParse(row).success)).toBe(true);
  });

  test("searches by SKU and by name, and sorts by name descending", async () => {
    await seedFg("X1", { name: "Zeta Discontinue" });
    await seedFg("X2", { name: "Alpha Discontinue" });

    const bySku = await listFg(query({ search: "fdisc-x1" }));
    const byName = await listFg(query({ search: "alpha" }));
    const byNameDesc = await listFg(query({ search: "discontinue", sortBy: "name", order: "desc" }));

    expect(bySku.items.map((row) => row.sku)).toEqual(["FDISC-X1"]);
    expect(byName.items.map((row) => row.sku)).toEqual(["FDISC-X2"]);
    expect(byNameDesc.items.map((row) => row.name)).toEqual(["Zeta Discontinue", "Alpha Discontinue"]);
  });
});

describe("BR2 counted recipe lines", () => {
  test("AC2: an FG item whose only line is the excluded SKU FO-ALK does not show", async () => {
    const fg = await createItemFg("ALK");
    const alcohol = await createItemRm("alk", { sku: EXCLUDED_SKU });
    await setItemRecipe(fg.id, [{ componentId: alcohol.id, quantity: 1 }]);

    expect((await listFg(query())).items).toEqual([]);
  });

  test("an FG item whose only components are Others or in Trash does not show", async () => {
    const othersOnly = await createItemFg("OTH");
    const trashOnly = await createItemFg("TRASH");
    const others = await createItemRm("oth", { isOthers: true });
    const trashed = await createItemRm("trashed", { deleted: true });
    await setItemRecipe(othersOnly.id, [{ componentId: others.id, quantity: 1 }]);
    await setItemRecipe(trashOnly.id, [{ componentId: trashed.id, quantity: 1 }]);

    expect((await listFg(query())).items).toEqual([]);
  });
});

describe("BR3 recipe components of a Discontinue FG item", () => {
  test("applies the FG size, sums two lines of one item, and leaves out FO-ALK, Others, and Trash components", async () => {
    const fg = await createItemFg("R", { size: 30 });
    const sized = await createItemRm("sized");
    const twice = await createItemRm("twice");
    const alcohol = await createItemRm("alk", { sku: EXCLUDED_SKU });
    const others = await createItemRm("oth", { isOthers: true });
    const trashed = await createItemRm("del", { deleted: true });
    await setItemRecipe(fg.id, [
      { componentId: sized.id, quantity: "0.5", useSizeCalc: true },
      { componentId: twice.id, quantity: "0.1" },
      { componentId: twice.id, quantity: "0.2" },
      { componentId: alcohol.id, quantity: "1" },
      { componentId: others.id, quantity: "1" },
      { componentId: trashed.id, quantity: "1" },
    ]);

    const [row] = (await listFg(query())).items;

    const effective = Object.fromEntries((row?.recipe_materials ?? []).map((material) => [material.sku, material.effective_quantity]));
    expect(effective).toEqual({ [sized.sku]: 15, [twice.sku]: 0.3 });
    expect(row?.recipe_materials.find((material) => material.sku === sized.sku)).toEqual({
      item_id: sized.id, sku: sized.sku, name: sized.name, item_type: "RM", uom: unitName("KG"), effective_quantity: 15,
    });
  });

  test("AC3: a line in a conversion unit is converted to the stock unit (1 KTP = 1/232 KG)", async () => {
    const { fg, ka, bottle } = await seedKtp();

    const [row] = (await listFg(query())).items;

    const kaMaterial = row?.recipe_materials.find((material) => material.item_id === ka.id);
    expect(kaMaterial?.uom).toBe(unitName("KG"));
    expect(kaMaterial?.effective_quantity).toBeCloseTo(1 / 232, 12);
    expect(row?.recipe_materials.find((material) => material.item_id === bottle.id)?.effective_quantity).toBe(1);
    expect(row?.item_id).toBe(fg.id);
  });

  test("AC16: a row has item_id, sku, and name and no slug or code field", async () => {
    const { fg } = await seedFg("W");

    const [row] = (await listFg(query())).items;

    expect(row).toMatchObject({ item_id: fg.id, sku: fg.sku, name: fg.name, anchor: null });
    expect(Object.keys(row ?? {}).sort()).toEqual(["anchor", "item_id", "name", "recipe_materials", "sku"]);
    expect(Object.keys(row?.recipe_materials[0] ?? {}).sort()).toEqual(["effective_quantity", "item_id", "item_type", "name", "sku", "uom"]);
  });
});

describe("BR4 anchor save", () => {
  test("AC3: anchor KA 10 KG gives equivalent FG 2,320; the response names the anchor with SKU, name, and unit (AC16)", async () => {
    const { fg, ka } = await seedKtp();

    const saved = await saveAnchor({ fg_item_id: fg.id, ...PERIOD, anchor_item_id: ka.id, quantity: 10 }, ACTOR);

    expect(saved.anchor).toEqual({ item_id: ka.id, sku: ka.sku, name: ka.name, uom: unitName("KG"), quantity: 10, equivalent_fg: 2320, valid: true });
    expect(ResponseDiscontinueFgSchema.safeParse(saved).success).toBe(true);
    const stored = await prisma.discontinueAnchor.findFirstOrThrow({ where: { item_id: fg.id } });
    expect(stored).toMatchObject({ fg_id: null, anchor_rm_id: null, item_type: "FG", anchor_item_id: ka.id, anchor_item_type: "RM", month: PERIOD.month, year: PERIOD.year });
  });

  test("upserts one anchor per FG item and month", async () => {
    const { fg, anchor, other } = await seedFg("S");

    const first = await saveAnchor({ fg_item_id: fg.id, ...PERIOD, anchor_item_id: anchor.id, quantity: 100 }, ACTOR);
    const second = await saveAnchor({ fg_item_id: fg.id, ...PERIOD, anchor_item_id: other.id, quantity: 35 }, "fdisc.other@test.local");

    expect(first.anchor).toMatchObject({ item_id: anchor.id, quantity: 100, equivalent_fg: 333.33333333, valid: true });
    expect(second.anchor).toMatchObject({ item_id: other.id, quantity: 35, equivalent_fg: 50, valid: true });
    const stored = await prisma.discontinueAnchor.findMany({ where: { item_id: fg.id } });
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ anchor_item_id: other.id, created_by: ACTOR, updated_by: "fdisc.other@test.local" });
  });

  test("AC5, AB1: a foreign or excluded component, or an unknown item, as anchor is 400 and nothing is saved", async () => {
    const { fg } = await seedFg("N");
    const stranger = await createItemRm("stranger");
    const alcohol = await createItemRm("alk", { sku: EXCLUDED_SKU });
    await prisma.productionRecipeLine.create({ data: { recipe_item_id: fg.id, component_item_id: alcohol.id, quantity: 1 } });
    const body = (anchorItemId: string) => ({ fg_item_id: fg.id, ...PERIOD, anchor_item_id: anchorItemId, quantity: 1 });

    await expect(saveAnchor(body(stranger.id), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    await expect(saveAnchor(body(alcohol.id), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    await expect(saveAnchor(body(crypto.randomUUID()), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    expect(await prisma.discontinueAnchor.count({ where: { item_id: fg.id } })).toBe(0);
  });

  test("AB1: an unknown, non-FG, or non-DISCONTINUE fg_item_id is 404 and nothing is saved", async () => {
    const active = await createItemFg("ACT", { status: "ACTIVE" });
    const rm = await createItemRm("act");
    await setItemRecipe(active.id, [{ componentId: rm.id, quantity: 1 }]);
    const body = (fgItemId: string) => ({ fg_item_id: fgItemId, ...PERIOD, anchor_item_id: rm.id, quantity: 1 });

    await expect(saveAnchor(body(active.id), ACTOR)).rejects.toMatchObject({ statusCode: 404 });
    await expect(saveAnchor(body(rm.id), ACTOR)).rejects.toMatchObject({ statusCode: 404 });
    await expect(saveAnchor(body(crypto.randomUUID()), ACTOR)).rejects.toMatchObject({ statusCode: 404 });
    expect(await prisma.discontinueAnchor.count({ where: { OR: [{ item_id: active.id }, { item_id: rm.id }] } })).toBe(0);
  });
});

describe("BR4, BR5 anchor on read", () => {
  // Guards the old-row filter (`item_id IS NOT NULL`, kept until S12d): an old anchor (fg_id) never shows.
  test("AC6, AB3: an old anchor (fg_id) does not show and gives no need", async () => {
    const { fg } = await seedFg("OLD");
    const oldFg = await createLegacyFg("OLD");
    const oldRm = await createLegacyRm("old");
    await prisma.discontinueAnchor.create({ data: { fg_id: oldFg.id, anchor_rm_id: oldRm.id, quantity: 100, ...PERIOD, created_by: ACTOR, updated_by: ACTOR } });

    const [row] = (await listFg(query())).items;
    const loss = await getLoss(fg.id, PERIOD);

    expect(row?.anchor).toBeNull();
    expect(loss.anchor_valid).toBe(false);
    expect(loss.rows.every((lossRow) => lossRow.need === 0)).toBe(true);
  });

  test("an anchor whose component left the recipe is invalid: equivalent 0, every need 0, anchor_valid false, and it still names its item", async () => {
    const { fg, anchor, other } = await seedFg("I");
    await setItemAnchor(fg, anchor, 100);
    await prisma.productionRecipeLine.deleteMany({ where: { recipe_item_id: fg.id, component_item_id: anchor.id } });

    const [row] = (await listFg(query())).items;
    const loss = await getLoss(fg.id, PERIOD);

    expect(row?.anchor).toEqual({ item_id: anchor.id, sku: anchor.sku, name: anchor.name, uom: unitName("KG"), quantity: 100, equivalent_fg: 0, valid: false });
    expect(loss.anchor_valid).toBe(false);
    expect(loss.rows.map((lossRow) => [lossRow.item_id, lossRow.need])).toEqual([[other.id, 0]]);
  });
});

describe("BR6, BR7 loss check", () => {
  test("AC3: the bottle need is 2,320 PCS and the KA need 10 KG; a size line of the FG gives 6,960 ML", async () => {
    const { fg, ka, bottle } = await seedKtp();
    const fragrance = await createItemRm("FRAG", { unit: "ML" });
    await prisma.productionRecipeLine.create({ data: { recipe_item_id: fg.id, component_item_id: fragrance.id, quantity: "0.1", use_size_calc: true } });
    await setItemAnchor(fg, ka, 10);

    const loss = ResponseDiscontinueLossSchema.parse(await getLoss(fg.id, PERIOD));

    const needOf = (itemId: string) => loss.rows.find((row) => row.item_id === itemId)?.need;
    expect(needOf(bottle.id)).toBe(2320);
    expect(needOf(ka.id)).toBe(10);
    expect(needOf(fragrance.id)).toBe(6960);
    expect(loss.anchor_valid).toBe(true);
  });

  test("AC7: stock 1,000 (800 main + 200 QC), Open PO 500, price 1,000 gives need to buy 820, remaining 0, and purchase value 820,000", async () => {
    const { fg, ka, bottle } = await seedKtp();
    const supplier = await createSupplier("idr");
    await setItemStock(bottle, 800);
    await setItemStock(bottle, 200, { warehouse: "QC_INCOMING" });
    await setItemStock(bottle, 70, { condition: "HOLD" });
    await createItemOpenPo("a7", bottle, supplier.id, 500);
    await setItemPreferredPrice(bottle.id, supplier.id, "1000");
    await setItemAnchor(fg, ka, 10);

    const loss = ResponseDiscontinueLossSchema.parse(await getLoss(fg.id, PERIOD));

    expect(loss.rows.find((row) => row.item_id === bottle.id)).toEqual({
      item_id: bottle.id, sku: bottle.sku, name: bottle.name, item_type: "RM", uom: unitName("PCS"),
      stock: 1000, open_po: 500, need: 2320, need_to_buy: 820, remaining: 0, unit_price: 1000, remaining_value: 0, purchase_value: 820000,
    });
    expect(loss.rows.every((row) => !("in_qc" in row))).toBe(true);
  });

  test("stock above need leaves a remaining value; the totals add the row values", async () => {
    const { fg, anchor, other } = await seedFg("L");
    const idr = await createSupplier("idr");
    const usd = await createSupplier("usd", "USD");
    await createRate(15000, 0);
    await createRate(16000, 1);
    await setItemPreferredPrice(anchor.id, idr.id, "1000");
    await setItemPreferredPrice(other.id, usd.id, "0.5");
    await setItemStock(anchor, 150);
    await setItemStock(other, 20);
    await createItemOpenPo("l1", other, idr.id, 10);
    await setItemAnchor(fg, anchor, 30);

    const loss = ResponseDiscontinueLossSchema.parse(await getLoss(fg.id, PERIOD));

    // Equivalent FG = 30 ÷ 0.3 = 100; other need = 70. The USD price 0.5 × 16,000 = 8,000 (the latest valid rate).
    expect(loss.rows.map((row) => [row.item_id, row.stock, row.open_po, row.need, row.need_to_buy, row.remaining, row.unit_price])).toEqual([
      [anchor.id, 150, 0, 30, 0, 120, 1000],
      [other.id, 20, 10, 70, 40, 0, 8000],
    ]);
    expect(loss).toMatchObject({ remaining_value: 120000, purchase_value: 320000, missing_prices: 0, anchor_valid: true });
  });

  test("AC8: a USD price without a valid exchange rate gives null values counted in missing_prices", async () => {
    const { fg, anchor, other } = await seedFg("M");
    const usd = await createSupplier("usd", "USD");
    await setItemPreferredPrice(other.id, usd.id, "2");
    await setItemAnchor(fg, anchor, 3);
    const rollback = new Error("rollback");

    // Every snapshot becomes invalid inside a transaction that rolls back, so no real snapshot changes.
    let loss: Awaited<ReturnType<typeof getLoss>> | undefined;
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`UPDATE exchange_rate_history SET jpy_sell = NULL`;
      loss = await getLoss(fg.id, PERIOD, tx);
      throw rollback;
    }).catch((error: unknown) => { if (error !== rollback) throw error; });

    // The anchor has no supplier at all, the other has USD without a rate: both are null.
    expect(loss?.rows.map((row) => [row.item_id, row.unit_price, row.purchase_value])).toEqual([[anchor.id, null, null], [other.id, null, null]]);
    expect(loss).toMatchObject({ missing_prices: 2, remaining_value: 0, purchase_value: 0 });
  });

  test("the price of a non-preferred row is ignored, and a trashed preferred supplier gives no price", async () => {
    const { fg, anchor, other } = await seedFg("P");
    const plain = await createSupplier("plain");
    const trashed = await createSupplier("trashed");
    // A database rule demands one preferred row per item with supplier rows: the preferred row goes first.
    await setItemPreferredPrice(anchor.id, trashed.id, "5");
    await prisma.itemSupplier.create({ data: { item_id: anchor.id, supplier_id: plain.id, unit_price: 7, currency: "IDR", is_preferred: false } });
    await setItemPreferredPrice(other.id, plain.id, "9");
    await prisma.supplier.update({ where: { id: trashed.id }, data: { deleted_at: new Date() } });
    await setItemAnchor(fg, anchor, 3);

    const loss = await getLoss(fg.id, PERIOD);

    expect(loss.rows.map((row) => [row.item_id, row.unit_price])).toEqual([[anchor.id, null], [other.id, 9]]);
    expect(loss.missing_prices).toBe(1);
  });

  test("AB1: an unknown, non-FG, or non-Discontinue item is 404", async () => {
    const active = await createItemFg("ACT", { status: "ACTIVE" });
    const rm = await createItemRm("rm");

    await expect(getLoss(active.id, PERIOD)).rejects.toMatchObject({ statusCode: 404 });
    await expect(getLoss(rm.id, PERIOD)).rejects.toMatchObject({ statusCode: 404 });
    await expect(getLoss(crypto.randomUUID(), PERIOD)).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("anchor reset", () => {
  test("deletes the anchor of the month; a second reset is 404", async () => {
    const { fg, anchor } = await seedFg("D");
    await setItemAnchor(fg, anchor, 10);
    await setItemAnchor(fg, anchor, 10, { month: PERIOD.month + 1, year: PERIOD.year });

    expect(await resetAnchor(fg.id, PERIOD)).toEqual({ reset: true });
    await expect(resetAnchor(fg.id, PERIOD)).rejects.toMatchObject({ statusCode: 404 });
    expect(await prisma.discontinueAnchor.count({ where: { item_id: fg.id } })).toBe(1);
  });

  test("an unknown FG item is 404", async () => {
    await expect(resetAnchor(crypto.randomUUID(), PERIOD)).rejects.toMatchObject({ statusCode: 404 });
  });

  test("S05: an RM item id, an ACTIVE FG item id, and a Trash FG item id are 404 and delete nothing", async () => {
    // Anchor rows are written straight to the table: the guard must hold even for a row that the save path would never write.
    const { fg, anchor } = await seedFg("S05");
    const active = await createItemFg("S05-ACT", { status: "ACTIVE" });
    const trashed = await createItemFg("S05-TRASH", { deleted: true });
    await setItemAnchor(fg, anchor, 10);
    await setItemAnchor(active, anchor, 10);
    await setItemAnchor(trashed, anchor, 10);
    // A CHECK constraint keeps the anchor of an RM item out of the table, so the RM id has no row to lose; the guard still answers 404.

    await expect(resetAnchor(anchor.id, PERIOD)).rejects.toMatchObject({ statusCode: 404 });
    await expect(resetAnchor(active.id, PERIOD)).rejects.toMatchObject({ statusCode: 404 });
    await expect(resetAnchor(trashed.id, PERIOD)).rejects.toMatchObject({ statusCode: 404 });
    await expect(resetAnchor(crypto.randomUUID(), PERIOD)).rejects.toMatchObject({ statusCode: 404 });

    expect(await prisma.discontinueAnchor.count({ where: { item_id: { in: [fg.id, active.id, trashed.id] }, ...PERIOD } })).toBe(3);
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

    const saving = saveAnchor({ fg_item_id: fg.id, ...PERIOD, anchor_item_id: anchor.id, quantity: 5 }, ACTOR);
    await waitUntil(async () => (await lockWaiters()) >= 1);
    expect(await prisma.discontinueAnchor.count({ where: { item_id: fg.id } })).toBe(0);
    release();
    await holder;

    expect((await saving).anchor?.quantity).toBe(5);
  });

  test("anchor reset waits for the month lock", async () => {
    const { fg, anchor } = await seedFg("K2");
    await setItemAnchor(fg, anchor, 5);
    const { release, holder } = await holdMonthLock();

    const resetting = resetAnchor(fg.id, PERIOD);
    await waitUntil(async () => (await lockWaiters()) >= 1);
    expect(await prisma.discontinueAnchor.count({ where: { item_id: fg.id } })).toBe(1);
    release();
    await holder;

    expect(await resetting).toEqual({ reset: true });
  });
});

// The Prisma call count proves batching (D09); a reader that queried inside a loop would grow with the row count.
describe("D09 batched reads", () => {
  test("the FG list Prisma call count is the same for 1 FG item and for 5", async () => {
    await seedFg("Q0");
    const one = createPrismaCallCounter(prisma);
    await listFg(query(), one.db);
    for (const key of ["Q1", "Q2", "Q3", "Q4"]) {
      const { fg, anchor } = await seedFg(key);
      await setItemAnchor(fg, anchor, 1);
    }

    const five = createPrismaCallCounter(prisma);
    const result = await listFg(query(), five.db);

    expect(result.items).toHaveLength(5);
    expect(one.prismaCallCount()).toBeGreaterThan(0);
    expect(five.prismaCallCount()).toBe(one.prismaCallCount());
  });

  test("the loss Prisma call count is the same for 1 component and for 12", async () => {
    const small = await createItemFg("P1");
    const smallRm = await createItemRm("p1");
    await setItemRecipe(small.id, [{ componentId: smallRm.id, quantity: 1 }]);
    await setItemAnchor(small, smallRm, 1);
    const large = await createItemFg("P12");
    const components = await Promise.all(Array.from({ length: 12 }, (_, index) => createItemRm(`p12-${index}`)));
    await setItemRecipe(large.id, components.map((component) => ({ componentId: component.id, quantity: 1 })));
    await setItemAnchor(large, components[0]!, 1);

    const one = createPrismaCallCounter(prisma);
    await getLoss(small.id, PERIOD, one.db);
    const twelve = createPrismaCallCounter(prisma);
    const loss = await getLoss(large.id, PERIOD, twelve.db);

    expect(loss.rows).toHaveLength(12);
    expect(twelve.prismaCallCount()).toBe(one.prismaCallCount());
  });
});
