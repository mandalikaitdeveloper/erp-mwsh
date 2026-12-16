import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import {
  computeAnchorNeeds,
  computeLossRow,
  effectiveQuantityByItem,
  priceInIdr,
  recommendationOf,
  sumLoss,
} from "../../../modules/application/forecast/discontinue/discontinue.calc.utils.js";

const D = (value: number | string) => new Prisma.Decimal(value);
const ONE = { n: "1", d: "1" };
const line = (item_id: string, quantity: string, extra: { use_size_calc?: boolean; fg_size?: number | null; ratio?: { n: string; d: string } } = {}) => ({
  item_id, quantity, use_size_calc: extra.use_size_calc ?? false, fg_size: extra.fg_size ?? null, ratio: extra.ratio ?? ONE,
});
const asText = (map: Map<string, Prisma.Decimal>) => Object.fromEntries([...map].map(([key, value]) => [key, value.toDecimalPlaces(8).toFixed()]));

describe("BR3 effective recipe quantity (ID1)", () => {
  test("multiplies by the FG size when use_size_calc, else by 1", () => {
    const result = effectiveQuantityByItem([line("a", "0.5", { use_size_calc: true, fg_size: 30 }), line("b", "2", { fg_size: 30 })]);

    expect(asText(result)).toEqual({ a: "15", b: "2" });
  });

  test("a size line of an FG without a size counts 0", () => {
    expect(asText(effectiveQuantityByItem([line("a", "0.5", { use_size_calc: true, fg_size: null })]))).toEqual({ a: "0" });
  });

  test("AC3: converts the line unit to the stock unit by the exact ratio (1 PCS KTP = 1/232 KG)", () => {
    const result = effectiveQuantityByItem([line("ka", "1", { ratio: { n: "1", d: "232" } })]);

    // 40 digits are kept, so 232 × the effective quantity is 1 to the 8th decimal.
    expect(result.get("ka")?.mul(232).toDecimalPlaces(8).toFixed()).toBe("1");
  });

  test("a line unit larger than the stock unit scales up (1 BOX = 12 PCS)", () => {
    expect(asText(effectiveQuantityByItem([line("a", "2", { ratio: { n: "12", d: "1" } })]))).toEqual({ a: "24" });
  });

  test("sums two lines of one item, each converted before the sum", () => {
    const result = effectiveQuantityByItem([
      line("a", "0.25"),
      line("a", "0.1", { use_size_calc: true, fg_size: 10 }),
      line("a", "3", { ratio: { n: "1", d: "2" } }),
    ]);

    expect(result.get("a")?.toFixed()).toBe("2.75");
  });

  test("an anchor group factor does not exist any more: the quantity is not multiplied by it", () => {
    expect(asText(effectiveQuantityByItem([line("kt", "3")]))).toEqual({ kt: "3" });
  });
});

describe("BR5 anchor needs", () => {
  test("AC3: anchor 10 KG of KA (1/232 per FG) gives equivalent FG 2,320 and a bottle need of 2,320 PCS", () => {
    const effective = effectiveQuantityByItem([line("ka", "1", { ratio: { n: "1", d: "232" } }), line("bottle", "1")]);

    const result = computeAnchorNeeds({ item_id: "ka", quantity: D("10") }, effective);

    expect(result.valid).toBe(true);
    expect(result.equivalentFg.toDecimalPlaces(8).toFixed()).toBe("2320");
    expect(asText(result.needs)).toEqual({ ka: "10", bottle: "2320" });
  });

  test("AC3: a use_size_calc line of an FG of size 30 (0.1 ML) needs 6,960 ML for 2,320 FG", () => {
    const effective = effectiveQuantityByItem([
      line("ka", "1", { ratio: { n: "1", d: "232" } }),
      line("fragrance", "0.1", { use_size_calc: true, fg_size: 30 }),
    ]);

    const result = computeAnchorNeeds({ item_id: "ka", quantity: D("10") }, effective);

    expect(effective.get("fragrance")?.toFixed()).toBe("3");
    expect(asText(result.needs).fragrance).toBe("6960");
  });

  test("worked example: equivalent FG = anchor ÷ effective anchor; need = equivalent × effective, 8 decimals", () => {
    const effective = new Map([["anchor", D("0.3")], ["other", D("0.7")], ["third", D("0.000001")]]);

    const result = computeAnchorNeeds({ item_id: "anchor", quantity: D("100") }, effective);

    expect(result.valid).toBe(true);
    expect(asText(result.needs)).toEqual({ anchor: "100", other: "233.33333333", third: "0.00033333" });
  });

  test("rounds only the final need half-up to 8 decimals", () => {
    const halfUp = computeAnchorNeeds({ item_id: "anchor", quantity: D("1") }, new Map([["anchor", D("2")], ["other", D("0.00000003")]]));

    expect(halfUp.needs.get("other")?.toFixed()).toBe("0.00000002");
  });

  test("an anchor item that is not a counted recipe item is invalid: every need is 0", () => {
    const result = computeAnchorNeeds({ item_id: "gone", quantity: D("100") }, new Map([["other", D("0.7")]]));

    expect(result.valid).toBe(false);
    expect(result.equivalentFg.toFixed()).toBe("0");
    expect(asText(result.needs)).toEqual({ other: "0" });
  });

  test("an anchor item with effective quantity 0 is invalid", () => {
    const result = computeAnchorNeeds({ item_id: "a", quantity: D("100") }, new Map([["a", D("0")], ["b", D("1")]]));

    expect(result.valid).toBe(false);
    expect(asText(result.needs)).toEqual({ a: "0", b: "0" });
  });

  test("no anchor: invalid with zero needs", () => {
    const result = computeAnchorNeeds(null, new Map([["a", D("1")]]));

    expect(result.valid).toBe(false);
    expect(asText(result.needs)).toEqual({ a: "0" });
  });
});

describe("BR6 loss row and totals (ID2)", () => {
  test("AC7: need 2,320 with stock 1,000 and Open PO 500 gives need to buy 820, remaining 0, purchase value 820,000", () => {
    const row = computeLossRow({ stock: 1000, openPo: 500, need: D("2320"), unitPrice: D("1000") });

    expect(row).toEqual({ stock: 1000, open_po: 500, need: 2320, need_to_buy: 820, remaining: 0, unit_price: 1000, remaining_value: 0, purchase_value: 820000 });
    expect(row).not.toHaveProperty("in_qc");
  });

  test("stock above need leaves a remaining value and no purchase", () => {
    const row = computeLossRow({ stock: 100, openPo: 5, need: D("40.5"), unitPrice: D("2.5") });

    expect(row).toMatchObject({ need_to_buy: 0, remaining: 59.5, remaining_value: 148.75, purchase_value: 0 });
  });

  test("negative stock and Open PO count as 0", () => {
    const row = computeLossRow({ stock: -10, openPo: -3, need: D("4"), unitPrice: D("1") });

    expect(row).toMatchObject({ stock: 0, open_po: 0, need_to_buy: 4, remaining: 0 });
  });

  test("a missing price gives null values; the totals count it in missing_prices", () => {
    const priced = computeLossRow({ stock: 10, openPo: 0, need: D("4"), unitPrice: D("100") });
    const missing = computeLossRow({ stock: 0, openPo: 0, need: D("4"), unitPrice: null });

    expect(missing).toMatchObject({ unit_price: null, remaining_value: null, purchase_value: null });
    expect(sumLoss([priced, missing])).toEqual({ remaining_value: 600, purchase_value: 0, missing_prices: 1 });
  });
});

describe("BR8 recommendation", () => {
  test("AC9: needs 1,200.004 + 1,120.004 with stock 1,000 and Open PO 0 give 1,320.01", () => {
    expect(recommendationOf(D("1200.004").add("1120.004"), 1000, 0).toNumber()).toBe(1320.01);
  });

  test("never goes below 0, and negative supply counts as 0", () => {
    expect(recommendationOf(D("80"), 50, 42).toNumber()).toBe(0);
    expect(recommendationOf(D("80"), -5, -5).toNumber()).toBe(80);
  });
});

describe("BR7 unit price in IDR", () => {
  const rates = { usd_sell: D("16000"), cny_sell: D("2200"), eur_sell: D("17500"), jpy_sell: D("105") };

  test("IDR keeps the price", () => {
    expect(priceInIdr(D("1500.5"), "IDR", null)?.toFixed()).toBe("1500.5");
  });

  test("USD converts with the snapshot rate", () => {
    expect(priceInIdr(D("0.0035"), "USD", rates)?.toFixed()).toBe("56");
  });

  test("a foreign currency without a snapshot has no price", () => {
    expect(priceInIdr(D("1"), "EUR", null)).toBeNull();
  });
});
