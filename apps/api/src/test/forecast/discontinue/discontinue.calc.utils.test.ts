import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import {
  computeAnchorNeeds,
  computeLossRow,
  effectiveQuantityByRm,
  priceInIdr,
  recommendationOf,
  sumLoss,
} from "../../../modules/application/forecast/discontinue/discontinue.calc.utils.js";

const D = (value: number | string) => new Prisma.Decimal(value);
const line = (rm_id: string, quantity: string, extra: { use_size_calc?: boolean; fg_size?: number | null; stock_per_anchor_unit?: string | null } = {}) => ({
  rm_id, quantity: D(quantity), use_size_calc: extra.use_size_calc ?? false, fg_size: extra.fg_size ?? null,
  stock_per_anchor_unit: extra.stock_per_anchor_unit == null ? null : D(extra.stock_per_anchor_unit),
});
const asText = (map: Map<string, Prisma.Decimal>) => Object.fromEntries([...map].map(([key, value]) => [key, value.toFixed()]));

describe("BR2 effective recipe quantity", () => {
  test("multiplies by the FG size when use_size_calc, else by 1", () => {
    const result = effectiveQuantityByRm([line("a", "0.5", { use_size_calc: true, fg_size: 30 }), line("b", "2", { fg_size: 30 })]);

    expect(asText(result)).toEqual({ a: "15", b: "2" });
  });

  test("a size line of an FG without a size counts 0", () => {
    expect(asText(effectiveQuantityByRm([line("a", "0.5", { use_size_calc: true, fg_size: null })]))).toEqual({ a: "0" });
  });

  test("multiplies by stock_per_anchor_unit for the ANCHOR item of an anchor group", () => {
    const result = effectiveQuantityByRm([line("kt", "3", { stock_per_anchor_unit: "0.004166667" })]);

    expect(result.get("kt")?.toFixed()).toBe("0.012500001");
  });

  test("sums two lines of one RM in one FG", () => {
    const result = effectiveQuantityByRm([line("a", "0.25"), line("a", "0.1", { use_size_calc: true, fg_size: 10 })]);

    expect(result.get("a")?.toFixed()).toBe("1.25");
  });
});

describe("BR5 anchor needs", () => {
  test("worked example: equivalent FG = anchor ÷ effective anchor; need = equivalent × effective, 8 decimals", () => {
    const effective = new Map([["anchor", D("0.3")], ["other", D("0.7")], ["third", D("0.000001")]]);

    const result = computeAnchorNeeds({ rm_id: "anchor", quantity: D("100") }, effective);

    expect(result.valid).toBe(true);
    expect(result.equivalentFg.eq(D("100").div(D("0.3")))).toBe(true);
    expect(asText(result.needs)).toEqual({ anchor: "100", other: "233.33333333", third: "0.00033333" });
  });

  test("keeps the equivalent FG unrounded, so a need from it keeps its 8th decimal", () => {
    const result = computeAnchorNeeds({ rm_id: "anchor", quantity: D("1") }, new Map([["anchor", D("3")], ["other", D("1000")]]));

    // A rounded equivalent (0.33333333 × 1000 = 333.33333) changes the 8th decimal of the need.
    const needFromEquivalent = result.equivalentFg.mul(D("1000")).toDecimalPlaces(8, Prisma.Decimal.ROUND_HALF_UP);
    expect(needFromEquivalent.toFixed()).toBe("333.33333333");
    expect(result.needs.get("other")?.toFixed()).toBe("333.33333333");
  });

  test("rounds only the final need half-up to 8 decimals", () => {
    const effective = new Map([["anchor", D("3")], ["other", D("0.00000005")]]);

    const result = computeAnchorNeeds({ rm_id: "anchor", quantity: D("3") }, effective);

    // 1 FG × 0.00000005 = 0.00000005 exactly; 2/3 FG × ... would round. Here: 3 ÷ 3 = 1.
    expect(result.needs.get("other")?.toFixed()).toBe("0.00000005");
    const third = computeAnchorNeeds({ rm_id: "anchor", quantity: D("2") }, new Map([["anchor", D("3")], ["other", D("0.000000075")]]));
    // 2 ÷ 3 × 0.000000075 = 0.00000005 exactly; 0.000000015 → half-up.
    expect(third.needs.get("other")?.toFixed()).toBe("0.00000005");
    const halfUp = computeAnchorNeeds({ rm_id: "anchor", quantity: D("1") }, new Map([["anchor", D("2")], ["other", D("0.00000003")]]));
    expect(halfUp.needs.get("other")?.toFixed()).toBe("0.00000002");
  });

  test("an anchor RM that is not a counted recipe RM is invalid: every need is 0", () => {
    const result = computeAnchorNeeds({ rm_id: "gone", quantity: D("100") }, new Map([["other", D("0.7")]]));

    expect(result.valid).toBe(false);
    expect(result.equivalentFg.toFixed()).toBe("0");
    expect(asText(result.needs)).toEqual({ other: "0" });
  });

  test("an anchor RM with effective quantity 0 is invalid", () => {
    const result = computeAnchorNeeds({ rm_id: "a", quantity: D("100") }, new Map([["a", D("0")], ["b", D("1")]]));

    expect(result.valid).toBe(false);
    expect(asText(result.needs)).toEqual({ a: "0", b: "0" });
  });

  test("no anchor: invalid with zero needs", () => {
    const result = computeAnchorNeeds(null, new Map([["a", D("1")]]));

    expect(result.valid).toBe(false);
    expect(asText(result.needs)).toEqual({ a: "0" });
  });
});

describe("BR6 loss row and totals", () => {
  test("need to buy, remaining, and values", () => {
    const row = computeLossRow({ stock: 30, openPo: 20, inQc: 0, need: D("80"), unitPrice: D("1500") });

    expect(row).toEqual({ stock: 30, open_po: 20, in_qc: 0, need: 80, need_to_buy: 30, remaining: 0, unit_price: 1500, remaining_value: 0, purchase_value: 45000 });
  });

  test("stock above need leaves a remaining value and no purchase", () => {
    const row = computeLossRow({ stock: 100, openPo: 5, inQc: 0, need: D("40.5"), unitPrice: D("2.5") });

    expect(row).toMatchObject({ need_to_buy: 0, remaining: 59.5, remaining_value: 148.75, purchase_value: 0 });
  });

  test("negative stock and Open PO count as 0", () => {
    const row = computeLossRow({ stock: -10, openPo: -3, inQc: 0, need: D("4"), unitPrice: D("1") });

    expect(row).toMatchObject({ stock: 0, open_po: 0, need_to_buy: 4, remaining: 0 });
  });

  test("a missing price gives null values; the totals count it in missing_prices", () => {
    const priced = computeLossRow({ stock: 10, openPo: 0, inQc: 0, need: D("4"), unitPrice: D("100") });
    const missing = computeLossRow({ stock: 0, openPo: 0, inQc: 0, need: D("4"), unitPrice: null });

    expect(missing).toMatchObject({ unit_price: null, remaining_value: null, purchase_value: null });
    expect(sumLoss([priced, missing])).toEqual({ remaining_value: 600, purchase_value: 0, missing_prices: 1 });
  });
});

describe("BR8 Di QC in the Discontinue supply", () => {
  test("AC27: need 200 with stock 50, Di QC 58, Open PO 42 gives need to buy 50 and remaining 0", () => {
    const row = computeLossRow({ stock: 50, inQc: 58, openPo: 42, need: D("200"), unitPrice: null });

    expect(row).toMatchObject({ stock: 50, in_qc: 58, open_po: 42, need_to_buy: 50, remaining: 0 });
  });

  test("AC27: need 80 with the same supply gives need to buy 0 and remaining 28", () => {
    const row = computeLossRow({ stock: 50, inQc: 58, openPo: 42, need: D("80"), unitPrice: null });

    expect(row).toMatchObject({ need_to_buy: 0, remaining: 28 });
  });

  test("AC20: the material Recommendation of need 200 with stock 50, Di QC 58, Open PO 42 is 50", () => {
    expect(recommendationOf(D("200"), 50, 58, 42).toNumber()).toBe(50);
  });

  test("AC20: the Recommendation counts Di QC once and never goes below 0", () => {
    expect(recommendationOf(D("80"), 50, 58, 42).toNumber()).toBe(0);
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
