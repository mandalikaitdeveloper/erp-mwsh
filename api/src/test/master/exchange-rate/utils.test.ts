import { describe, test, expect } from "bun:test";
import { convertToIdr } from "../../../modules/application/master/exchange-rate/exchange-rate.utils.js";

describe("convertToIdr", () => {
  const rates = { USD: 16000, CNY: 2200, EUR: 17500 };

  test("converts USD to IDR", () => {
    expect(convertToIdr(500, "USD", rates)).toBe(8_000_000);
  });

  test("converts CNY to IDR", () => {
    expect(convertToIdr(1000, "CNY", rates)).toBe(2_200_000);
  });

  test("converts EUR to IDR", () => {
    expect(convertToIdr(100, "EUR", rates)).toBe(1_750_000);
  });

  test("rounds fractional result", () => {
    expect(convertToIdr(1, "USD", { USD: 16250.67, CNY: 0, EUR: 0 })).toBe(16251);
  });

  test("handles zero amount", () => {
    expect(convertToIdr(0, "USD", rates)).toBe(0);
  });
});
