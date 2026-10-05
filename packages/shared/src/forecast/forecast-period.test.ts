import { describe, expect, test } from "bun:test";
import { isForecastPeriodRangeValid } from "./forecast-period.js";

describe("full Forecast period range", () => {
  test.each([[2100, 12, 1], [2100, 1, 12], [2026, 10, 12], [2000, 1, 1]])("accepts %s/%s + %s", (year, month, horizon) => {
    expect(isForecastPeriodRangeValid(year, month, horizon)).toBe(true);
  });
  test.each([[2100, 12, 2], [2100, 2, 12], [2101, 1, 1], [1999, 12, 1], [2026, 0, 1], [2026, 13, 1], [2026, 1, 0], [2026, 1, 13], [2026.5, 1, 1], [2026, 1.5, 1]])("rejects %s/%s + %s", (year, month, horizon) => {
    expect(isForecastPeriodRangeValid(year, month, horizon)).toBe(false);
  });
});
