import { describe, expect, test } from "bun:test";
import {
  convertBomAmount,
  convertFgAllocation,
  createBomTotals,
  accumulateBomAllocation,
  bomTotalsToWire,
} from "../../../modules/application/forecast/recipe/recipe-bom.utils.js";

const available = (value: number) => ({ available: true as const, value });
const missing = { available: false as const, value: null };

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
  test("retains fractional BOM demand", () => {
    expect(convertBomAmount(available(100), "0.125", true, 2)).toEqual(available(25));
    expect(convertBomAmount(available(1), "0.000001", false, null)).toEqual(available(0.000001));
    expect(convertBomAmount(missing, "0.125", true, 2)).toEqual(missing);
  });

  test("ignores size when the flag is false and falls back to 1 when size is null", () => {
    expect(convertBomAmount(available(100), "0.125", false, 2)).toEqual(available(12.5));
    expect(convertBomAmount(available(100), "0.125", true, null)).toEqual(available(12.5));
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

describe("convertFgAllocation", () => {
  test("sums repeated lines with decimal arithmetic before any display rounding", () => {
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
    expect(result.monthly[0]?.known.equals(0.3)).toBe(true);
    expect(result.monthly[0]?.known.toFixed(6)).toBe("0.300000");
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
