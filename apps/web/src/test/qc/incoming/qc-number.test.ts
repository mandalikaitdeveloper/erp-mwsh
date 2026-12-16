import { describe, expect, test } from "vitest";
import { parseQCNumber } from "@/features/qc/incoming/qc-number";
import { formatQuantity } from "@/lib/utils";

// docs/modules/qc/lot-inspection/ui.md → Forms: `1.200` and `24,75`; `1.2` is refused.
describe("parseQCNumber", () => {
  test.each([
    ["0", 0],
    ["7", 7],
    ["1200", 1200],
    ["1.200", 1200],
    ["72.000", 72_000],
    ["1.200.000", 1_200_000],
    ["  34 ", 34],
  ])("reads the whole number %j as %d", (text, expected) => {
    expect(parseQCNumber(text)).toBe(expected);
  });

  test.each([
    ["24,75", 24.75],
    ["24,5", 24.5],
    ["0,05", 0.05],
    ["1.200,25", 1200.25],
    ["25", 25],
  ])("reads the weight %j as %d", (text, expected) => {
    expect(parseQCNumber(text, 2)).toBe(expected);
  });

  test.each(["", "  ", "1.2", "1.20", "12.00", "1.2000", "0.200", "1,200.5", "1..200", "-5", "+5", "5 box", "1e3", "Infinity", ",5", "5,"])(
    "refuses %j in a weight field", (text) => {
      expect(parseQCNumber(text, 2)).toBeNull();
    });

  test("refuses more decimals than the field has", () => {
    expect(parseQCNumber("24,75")).toBeNull();
    expect(parseQCNumber("24,755", 2)).toBeNull();
  });

  test.each([0, 10, 1200, 72_000, 24.75, 1200.5])("reads back %d as the screen shows it (D4: the start values of a correction)", (value) => {
    expect(parseQCNumber(formatQuantity(value), 2)).toBe(value);
  });
});
