import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import {
  allocateBomForecast,
  calculateBomSafety,
  convertBomAmount,
  convertFgAllocation,
  createBomTotals,
  accumulateBomAllocation,
  bomDecimalToNumber,
  bomTotalsToWire,
  bomValueToAmount,
  decimalProduct,
} from "../../../lib/planning/recipe-bom.utils.js";

const available = (value: number) => ({ available: true as const, value });
const missing = { available: false as const, value: null };
const BOM_BOUND_ERROR = { statusCode: 400, code: "BAD_REQUEST", message: "Hasil perhitungan BOM melebihi batas angka yang didukung" };

const thrownBy = (run: () => unknown): unknown => {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
};

const projection = {
  history: [
    { month: 6, year: 2026, amount: available(10) },
    { month: 7, year: 2026, amount: missing },
    { month: 8, year: 2026, amount: available(0) },
    { month: 9, year: 2026, amount: available(3) },
  ],
  forecast: [
    { month: 10, year: 2026, amount: available(100) },
    { month: 11, year: 2026, amount: missing },
  ],
  safety_stock: available(8),
};

describe("convertBomAmount", () => {
  test("floors demand after rounding Forecast", () => {
    expect(convertBomAmount(available(100), "0.125", true, 2)).toEqual(available(25));
    expect(convertBomAmount(available(1), "0.000001", false, null)).toEqual(available(0));
    expect(convertBomAmount(missing, "0.125", true, 2)).toEqual(missing);
  });

  test("ignores size when the flag is false and uses zero when flagged size is null", () => {
    expect(convertBomAmount(available(100), "0.125", false, 2)).toEqual(available(12));
    expect(convertBomAmount(available(100), "0.125", true, null)).toEqual(available(0));
  });

  test("an explicit size of zero zeroes the requirement", () => {
    expect(convertBomAmount(available(100), "0.125", true, 0)).toEqual(available(0));
  });

  test("a recorded zero stays available zero", () => {
    expect(convertBomAmount(available(0), "0.125", true, 2)).toEqual(available(0));
  });

  test("rejects overflow instead of serializing a non-finite number", () => {
    expect(() => convertBomAmount(available(1e15), "1e15", false, null)).toThrow(
      "Hasil perhitungan BOM melebihi batas angka yang didukung",
    );
  });
});

// rm-model-safety BR11, AB5: the materials allocation guard. The API cannot reach it alone, because the materials
// total adds every allocation and fails first with the same message (plan N6).
describe("bomValueToAmount", () => {
  test("rejects a converted value above Number.MAX_SAFE_INTEGER with 400 and the BOM bound message", () => {
    // AC18 b: safety line 10,350 × recipe 999,999,999,999 = 10,349,999,999,989,650.
    for (const known of ["10349999999989650", "9007199254740992"]) {
      expect(thrownBy(() => bomValueToAmount({ known: new Prisma.Decimal(known), complete: true }))).toMatchObject({
        statusCode: 400, code: "BAD_REQUEST", message: "Hasil perhitungan BOM melebihi batas angka yang didukung",
      });
    }
  });

  test("keeps a complete value at Number.MAX_SAFE_INTEGER", () => {
    expect(bomValueToAmount({ known: new Prisma.Decimal(Number.MAX_SAFE_INTEGER), complete: true })).toEqual(available(Number.MAX_SAFE_INTEGER));
  });
});

// CODE review be r1 BB2: the guard compares the Decimal magnitude with the bound before the number conversion.
// toNumber() turns 9,007,199,254,740,991.01 into 9,007,199,254,740,991, so a guard after it lets the value pass.
describe("bomDecimalToNumber", () => {
  test("keeps Number.MAX_SAFE_INTEGER and rejects Number.MAX_SAFE_INTEGER + 0.01 with 400 and the BOM bound message", () => {
    expect(bomDecimalToNumber(new Prisma.Decimal("9007199254740991"))).toBe(Number.MAX_SAFE_INTEGER);
    expect(bomDecimalToNumber(new Prisma.Decimal("-9007199254740991"))).toBe(-Number.MAX_SAFE_INTEGER);

    for (const value of ["9007199254740991.01", "-9007199254740991.01"]) {
      expect(thrownBy(() => bomDecimalToNumber(new Prisma.Decimal(value)))).toMatchObject(BOM_BOUND_ERROR);
    }
  });
});

// CODE review be r1 BA2: the BOM product keeps every digit until the floor of each line. The default 20 significant
// digits round 7,999,992,000,000,000.999999 up to …001 before the floor.
describe("BOM product precision", () => {
  test("Safety FC 8,000,000,000,000,001 × recipe 0.999999 keeps 7,999,992,000,000,000.999999 and floors to …000", () => {
    expect(decimalProduct(8000000000000001, "0.999999", false, null).toFixed()).toBe("7999992000000000.999999");
    expect(convertBomAmount(available(8000000000000001), "0.999999", false, null)).toEqual(available(7999992000000000));
  });

  test("the materials and RM planning allocation floors each line from the full product", () => {
    const allocation = convertFgAllocation([{ quantity: "0.999999", use_size_calc: false }], {
      history: [], forecast: [], safety_stock: available(8000000000000001),
    }, null);

    expect(allocation.safety_stock.known.toFixed()).toBe("7999992000000000");
    expect(bomValueToAmount(allocation.safety_stock)).toEqual(available(7999992000000000));
  });
});

describe("convertFgAllocation", () => {
  test("floors each repeated line before adding", () => {
    const unit = {
      history: [],
      forecast: [{ month: 10, year: 2026, amount: available(1) }],
      safety_stock: available(1),
    };
    const result = convertFgAllocation(
      [{ quantity: "0.1", use_size_calc: false }, { quantity: "0.2", use_size_calc: false }],
      unit,
      null,
    );
    expect(result.monthly[0]?.known.equals(0)).toBe(true);
    expect(result.monthly[0]?.known.toFixed(6)).toBe("0.000000");
    expect(result.monthly[0]?.complete).toBe(true);
  });

  test("multiplies every line by the FG size when flagged", () => {
    const result = convertFgAllocation([{ quantity: "0.125", use_size_calc: true }], projection, 2);
    expect(result.monthly[0]?.known.equals(25)).toBe(true);
    expect(result.safety_stock.known.equals(2)).toBe(true);
  });

  test("propagates a missing period as incomplete while keeping the known sum", () => {
    const result = convertFgAllocation([{ quantity: "0.5", use_size_calc: false }], projection, null);
    expect(result.monthly[1]?.complete).toBe(false);
    expect(result.monthly[1]?.known.equals(0)).toBe(true);
    expect(result.history[1]?.complete).toBe(false);
    expect(result.history[2]?.complete).toBe(true);
    expect(result.history[2]?.known.equals(0)).toBe(true);
  });

  test("treats an empty recipe as complete zero demand", () => {
    const result = convertFgAllocation([], projection, null);
    expect(result.monthly[0]?.complete).toBe(true);
    expect(result.monthly[0]?.known.equals(0)).toBe(true);
    expect(result.safety_stock.complete).toBe(true);
  });
});

describe("BOM totals accumulation", () => {
  test("rejects a safety total above the safe integer when converting totals to the response", () => {
    const totals = createBomTotals([], []);
    totals.safety_stock.known = new Prisma.Decimal("9007199254740992");

    expect(thrownBy(() => bomTotalsToWire(totals))).toMatchObject(BOM_BOUND_ERROR);
  });

  test("keeps known sums and flags incompleteness, counting distinct FG", () => {
    const totals = createBomTotals(
      projection.history.map(({ month, year }) => ({ month, year })),
      projection.forecast.map(({ month, year }) => ({ month, year })),
    );
    accumulateBomAllocation(totals, "fg-a", convertFgAllocation([{ quantity: "0.5", use_size_calc: false }], projection, null));
    accumulateBomAllocation(totals, "fg-b", convertFgAllocation([{ quantity: "0.25", use_size_calc: false }], projection, null));
    accumulateBomAllocation(totals, "fg-a", convertFgAllocation([{ quantity: "0.25", use_size_calc: false }], projection, null));

    const wire = bomTotalsToWire(totals);
    expect(totals.fgIds.size).toBe(2);
    expect(wire.monthly[0]).toEqual({ month: 10, year: 2026, value: 100, complete: true });
    expect(wire.monthly[1]).toEqual({ month: 11, year: 2026, value: 0, complete: false });
    expect(wire.safety_stock).toEqual({ value: 8, complete: true });
  });
});

test("rounds Forecast before converting each ingredient", () => {
 expect(convertBomAmount(available(112.6), "1", false, null)).toEqual(available(113));
 expect(convertBomAmount(available(112.6), "0.125", true, 2)).toEqual(available(28));
});

test("allocates opening stock chronologically once", () => {
  expect(allocateBomForecast([100, 100], 150)).toEqual([0, 50]);
  expect(allocateBomForecast([112.6, 0], 0)).toEqual([113, 0]);
});
test("AVG_SALES Safety uses the Window Safety Stock months and the Others fallback", () => {
  expect(calculateBomSafety([999, 100, 80, 60], 10, false, 3)).toBe(8);
  expect(calculateBomSafety([999, 100, 80, 60], 0, true, 3)).toBe(20);
  expect(calculateBomSafety([0, 0, 0, 0], 10, false, 3)).toBe(0);
  // Window 4: (650 + 700 + 750 + 800) ÷ 4 × 20% = 145; the old fixed 3 months gave 150.
  expect(calculateBomSafety([650, 700, 750, 800], 20, false, 4)).toBe(145);
  expect(calculateBomSafety([650, 700, 750, 800], 20, false, 3)).toBe(150);
  // A window longer than the issuance still divides by the window: missing months count as 0.
  expect(calculateBomSafety([800], 20, false, 4)).toBe(40);
  expect(calculateBomSafety([650, 700, 750, 800], 20, false, 1)).toBe(160);
});

test("actual material usage floors without rounding actual first", () => {
  const result = convertFgAllocation([{ quantity: "0.6", use_size_calc: false }], {
    history: [{ month: 9, year: 2026, amount: available(1.6) }],
    forecast: [{ month: 10, year: 2026, amount: available(1.6) }], safety_stock: available(0),
  }, null);
  expect(result.history[0]?.known.toNumber()).toBe(0);
  expect(result.monthly[0]?.known.toNumber()).toBe(1);
});


test("Safety Stock converts to RM units once; the allocation and the totals hold no Outlet or Total line", () => {
  const allocation = convertFgAllocation([{ quantity: "0.5", use_size_calc: true }], projection, 2);
  expect(allocation.safety_stock.known.toNumber()).toBe(8);
  expect(allocation).not.toHaveProperty("safety_stock_outlet");
  expect(allocation).not.toHaveProperty("total_safety_stock");
  const totals = createBomTotals([], []);
  accumulateBomAllocation(totals, "fg", allocation);
  expect(bomTotalsToWire(totals).safety_stock).toEqual({ value: 8, complete: true });
  expect(bomTotalsToWire(totals)).not.toHaveProperty("total_safety_stock");
});

test("Safety Stock floors per recipe line", () => {
  const allocation = convertFgAllocation([{ quantity: "0.5", use_size_calc: false }],
    { ...projection, safety_stock: available(1) }, null);
  expect(allocation.safety_stock.known.toNumber()).toBe(0);
});
