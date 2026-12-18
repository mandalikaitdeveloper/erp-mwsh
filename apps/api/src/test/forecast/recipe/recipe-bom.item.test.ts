import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { BadRequestError } from "../../../lib/errors.js";
import { loadItemBomNeeds } from "../../../modules/application/forecast/recipe/recipe-bom.item.shared.js";
import { cleanupItemQcPos, seedItemOrderedPo } from "../../purchase/po/po-item-qc.fixture.js";
import { itemPlanningFixture } from "../rm/fixtures/item-planning.fixture.js";

// Item BOM projection (S3b-1 T8, docs/modules/forecast/rm-items BR4–BR7, BR18). Real Postgres; no app import.
const PREFIX = "BOMI-";
const fixture = itemPlanningFixture(PREFIX);
const PERIOD = { start_month: 1, start_year: 2027, horizon: 2 };

const needOf = async (itemId: string, options: { temporaryView?: boolean; horizon?: number } = {}) => {
  const needs = await loadItemBomNeeds(prisma, { ...PERIOD, horizon: options.horizon ?? PERIOD.horizon }, { temporaryView: options.temporaryView ?? false });
  return needs.get(itemId);
};

beforeEach(async () => {
  await fixture.cleanup();
  await fixture.pinSetting();
});
afterEach(async () => {
  await fixture.cleanup();
  await fixture.restoreSetting();
});

describe("loadItemBomNeeds", () => {
  test("AC6: a recipe line in GR converts to the KG item unit (0.4 KG)", async () => {
    const { conversionId, units } = await fixture.createConversion("KG-GR", "KG", [["KG", 1, "GR", 1000]]);
    const r1 = await fixture.createRm({ sku: `${PREFIX}R1`, unit: "KG", conversionId });
    const a = await fixture.createFg({ sku: `${PREFIX}A` });
    await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 4, unitId: units.GR }]);
    await fixture.setForecast(a.id, 1, 2027, { base: 100 });

    const need = await needOf(r1.id);

    expect(need?.monthly[0]).toEqual({ month: 1, year: 2027, value: 0.4 });
  });

  test("AC7: the FG stock allocation runs chronologically before the recipe line", async () => {
    const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
    const a = await fixture.createFg({ sku: `${PREFIX}A` });
    await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 2 }]);
    await fixture.setForecast(a.id, 1, 2027, { base: 100 });
    await fixture.setForecast(a.id, 2, 2027, { base: 100 });
    await fixture.setStock(a.id, "FG", 150);

    const need = await needOf(r1.id);

    expect(need?.monthly.map((month) => month.value)).toEqual([0, 100]);
  });

  test("AC8 and AC9: a flagged FG item needs its own gross forecast plus its use as a component; safety adds both lines", async () => {
    const c = await fixture.createFg({ sku: `${PREFIX}C`, planPurchase: true });
    const a = await fixture.createFg({ sku: `${PREFIX}A` });
    await fixture.setRecipe(a.id, [{ componentId: c.id, quantity: 1 }]);
    await fixture.setForecast(c.id, 1, 2027, { base: 30 });
    await fixture.setForecast(a.id, 1, 2027, { base: 20 });
    await fixture.setStock(c.id, "FG", 10);
    await fixture.setSafety(c.id, 1, 2027, { quantity: 5 });
    await fixture.setSafety(a.id, 1, 2027, { quantity: 4 });

    const need = await needOf(c.id);

    // C's own gross 30 (stock 10 stays for the planning step) + A's 20 × 1 = 50.
    expect(need?.monthly[0]?.value).toBe(50);
    expect(need?.safety).toBe(9);
  });

  test("AC9: an FG item without the flag is a component only when a recipe uses it, and a flagged FG without recipe use needs its own forecast", async () => {
    const c = await fixture.createFg({ sku: `${PREFIX}C`, planPurchase: true });
    await fixture.setForecast(c.id, 1, 2027, { base: 30 });
    await fixture.setSafety(c.id, 1, 2027, { quantity: 5 });

    const need = await needOf(c.id);

    expect(need?.monthly[0]?.value).toBe(30);
    expect(need?.safety).toBe(5);
  });

  test("Model safety on item rows: the first month of a run moves S out of M1 (rm-model-safety BR2)", async () => {
    const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
    const a = await fixture.createFg({ sku: `${PREFIX}A` });
    await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 1 }]);
    // Base 200, % sistem 10: S = 20 leaves M1 (final 220) and becomes the safety line.
    await fixture.setForecast(a.id, 1, 2027, { base: 200, final: 220, actionable: true });
    await fixture.setSafety(a.id, 1, 2027, { quantity: 0, ratio: 10 });

    const need = await needOf(r1.id);

    expect(need?.monthly[0]?.value).toBe(200);
    expect(need?.safety).toBe(20);
  });

  test("Percentage safety on item rows: the stored Safety Stock FC is the line", async () => {
    const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
    const a = await fixture.createFg({ sku: `${PREFIX}A` });
    await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 3 }]);
    await fixture.setForecast(a.id, 1, 2027, { base: 100, model: "PERCENTAGE" });
    await fixture.setSafety(a.id, 1, 2027, { quantity: 7 });

    const need = await needOf(r1.id);

    expect(need?.safety).toBe(21);
  });

  test("AC15: Kertas Tester converts PCS KTP to KG through the item conversion (1 KG)", async () => {
    const { conversionId, units } = await fixture.createConversion("KA", "KG", [["KG", 1, "PCSKTP", 232]]);
    const ka = await fixture.createRm({ sku: `${PREFIX}KA-0.6MM`, unit: "KG", conversionId });
    const ktp = await fixture.createFg({ sku: `${PREFIX}KTP-GOR`, planPurchase: true });
    await fixture.setRecipe(ktp.id, [{ componentId: ka.id, quantity: 1, unitId: units.PCSKTP }]);
    await fixture.setForecast(ktp.id, 1, 2027, { base: 464 });
    await fixture.setStock(ktp.id, "FG", 232);

    const kaNeed = await needOf(ka.id);
    const ktpNeed = await needOf(ktp.id);

    // Net 232 PCS KTP × 1 PCS KTP = 232 / 232 KG, exact: no 6-decimal rounding step.
    expect(kaNeed?.monthly[0]?.value).toBe(1);
    // The own gross forecast stays gross; the planning step subtracts stock 232 for the recommendation.
    expect(ktpNeed?.monthly[0]?.value).toBe(464);
  });

  test("use_size_calc multiplies the line by the FG size", async () => {
    const r1 = await fixture.createRm({ sku: `${PREFIX}R1`, unit: "ML" });
    const a = await fixture.createFg({ sku: `${PREFIX}A`, size: 50 });
    await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 0.5, useSizeCalc: true }]);
    await fixture.setForecast(a.id, 1, 2027, { base: 100 });

    expect((await needOf(r1.id))?.monthly[0]?.value).toBe(2500);
  });

  test("AC23: Sementara reads %Safety + 100 for a Top 6 Main Bottle (safety 10 → 30), the normal read stays 10", async () => {
    const group = await fixture.createGroup("TOP");
    const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
    const a = await fixture.createFg({ sku: `${PREFIX}A`, group: { id: group.id, role: "MAIN_BOTTLE" } });
    await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 1 }]);
    await fixture.setForecast(a.id, 1, 2027, { base: 100, model: "PERCENTAGE" });
    await fixture.setSafety(a.id, 1, 2027, { quantity: 10, avg: 20 });
    // Sales of M−1 rank the group 1.
    await fixture.addIssuance(a.id, { year: 2026, month: 12 }, 500);

    const normal = await needOf(r1.id);
    const temporary = await needOf(r1.id, { temporaryView: true });

    expect(normal?.monthly[0]?.value).toBe(100);
    expect(normal?.safety).toBe(10);
    expect(temporary?.monthly[0]?.value).toBe(100);
    expect(temporary?.safety).toBe(30);
  });

  test("a non-ACTIVE FG item adds no need", async () => {
    const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
    const a = await fixture.createFg({ sku: `${PREFIX}A`, status: "DISCONTINUE" });
    await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 1 }]);
    await fixture.setForecast(a.id, 1, 2027, { base: 100 });

    expect(await needOf(r1.id)).toBeUndefined();
  });

  test("FG Forecast inactive returns no item need (S3b-1 reads FG mode only)", async () => {
    await fixture.pinSetting({ fgForecastActive: false });
    const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
    const a = await fixture.createFg({ sku: `${PREFIX}A` });
    await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 1 }]);
    await fixture.setForecast(a.id, 1, 2027, { base: 100 });

    const needs = await loadItemBomNeeds(prisma, PERIOD, { temporaryView: false });

    expect(needs.size).toBe(0);
  });

  test("BR7: a result above Number.MAX_SAFE_INTEGER is a 400", async () => {
    const r1 = await fixture.createRm({ sku: `${PREFIX}R1` });
    const a = await fixture.createFg({ sku: `${PREFIX}A` });
    await fixture.setRecipe(a.id, [{ componentId: r1.id, quantity: 2 }]);
    await fixture.setForecast(a.id, 1, 2027, { base: 9_000_000_000_000_000 });

    const error = await needOf(r1.id).then(() => undefined, (reason: unknown) => reason);

    expect(error).toBeInstanceOf(BadRequestError);
    expect(error).toMatchObject({ statusCode: 400 });
  });
});

// S12c-1 T8e (README Q31): the need that an FG item with "Rencanakan Pembelian" (a KT tester) passes down to its recipe
// components is its need after its own stock and its own open PO, per month in order, never below 0.
describe("loadItemBomNeeds: need passed down by an FG item with an open PO (Q31)", () => {
  afterEach(cleanupItemQcPos);

  /** An ORDERED item PO line of `quantity` pieces, moved to `itemId` (the PO fixture creates its own item). */
  const orderOpenPo = async (itemId: string, quantity: number): Promise<void> => {
    const po = await seedItemOrderedPo([quantity]);
    await prisma.purchaseOrderItem.update({ where: { id: po.po_item_ids[0]! }, data: { item_id: itemId, item_type: "FG" } });
  };

  const setupKt = async (options: { planPurchase: boolean }) => {
    const ka = await fixture.createRm({ sku: `${PREFIX}KA` });
    const kt = await fixture.createFg({ sku: `${PREFIX}KT`, planPurchase: options.planPurchase });
    await fixture.setRecipe(kt.id, [{ componentId: ka.id, quantity: 1 }]);
    await fixture.setForecast(kt.id, 1, 2027, { base: 100 });
    await fixture.setForecast(kt.id, 2, 2027, { base: 100 });
    return { ka, kt };
  };

  test("the component need is the KT need after its open PO, month by month", async () => {
    const { ka, kt } = await setupKt({ planPurchase: true });
    await orderOpenPo(kt.id, 150);

    const need = await needOf(ka.id);

    expect(need?.monthly.map((month) => month.value)).toEqual([0, 50]);
  });

  test("an open PO above the KT need leaves the component need at 0, never below", async () => {
    const { ka, kt } = await setupKt({ planPurchase: true });
    await orderOpenPo(kt.id, 4_080_000);

    const need = await needOf(ka.id);

    expect(need?.monthly.map((month) => month.value)).toEqual([0, 0]);
  });

  test("the KT stock is used first, then its open PO", async () => {
    const { ka, kt } = await setupKt({ planPurchase: true });
    await fixture.setStock(kt.id, "FG", 120);
    await orderOpenPo(kt.id, 30);

    const need = await needOf(ka.id);

    expect(need?.monthly.map((month) => month.value)).toEqual([0, 50]);
  });

  test("the KT own need as a flagged item stays gross: the open PO is netted in its recommendation", async () => {
    const { kt } = await setupKt({ planPurchase: true });
    await orderOpenPo(kt.id, 150);

    const need = await needOf(kt.id);

    expect(need?.monthly.map((month) => month.value)).toEqual([100, 100]);
  });

  test("an FG item without an open PO keeps its component need", async () => {
    const { ka } = await setupKt({ planPurchase: true });

    const need = await needOf(ka.id);

    expect(need?.monthly.map((month) => month.value)).toEqual([100, 100]);
  });

  test("an FG item without the flag keeps its component need even with an open PO line", async () => {
    const { ka, kt } = await setupKt({ planPurchase: false });
    await orderOpenPo(kt.id, 150);

    const need = await needOf(ka.id);

    expect(need?.monthly.map((month) => month.value)).toEqual([100, 100]);
  });
});
