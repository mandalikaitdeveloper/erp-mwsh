import { describe, expect, test } from "bun:test";
import { sanitizeNumber } from "./sanitize-number.js";

describe("sanitizeNumber", () => {
  test("normalizes decimal CSV values and blank cells", () => {
    expect(sanitizeNumber(" 1,250.50 ")).toBe(1250.5);
    expect(sanitizeNumber("-.5")).toBe(-0.5);
    expect(sanitizeNumber(25)).toBe(25);
    expect(sanitizeNumber("")).toBeUndefined();
    expect(sanitizeNumber("   ")).toBeUndefined();
  });

  test("rejects non-decimal numeric notation", () => {
    expect(sanitizeNumber("0x10")).toBeUndefined();
    expect(sanitizeNumber("1e2")).toBeUndefined();
    expect(sanitizeNumber("abc")).toBeUndefined();
  });
});
