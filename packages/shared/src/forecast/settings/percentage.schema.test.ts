import { describe, expect, test } from "bun:test";
import { RequestForecastPercentageSchema } from "./percentage.schema.js";

describe("Growth persisted precision", () => {
  test.each([1.234, -0.001, 999.999, 0.29000000001, 1.23000000001, 1e-11])("rejects excess precision: %s", (value) => {
    expect(RequestForecastPercentageSchema.safeParse({ year: 2026, values: [{ month: 1, value }] }).success).toBe(false);
  });
  test.each([1.23, 0.29, 0, -100, 999.99, null])("accepts database-representable value: %s", (value) => {
    expect(RequestForecastPercentageSchema.safeParse({ year: 2026, values: [{ month: 1, value }] }).success).toBe(true);
  });
  test("duplicate month uses Indonesian validation", () => {
    const result = RequestForecastPercentageSchema.safeParse({ year: 2026, values: [{ month: 1, value: 1 }, { month: 1, value: 2 }] });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toBe("Bulan tidak boleh duplikat");
  });
});
