import { describe, expect, test } from "bun:test";
import { conditionDateBounds } from "./condition-date.ts";

describe("conditionDateBounds (api.md → Request rules, README BR15, AC98)", () => {
  test("max is today and min is the first day of the month six months before", () => {
    expect(conditionDateBounds("2026-12-02")).toEqual({ min: "2026-06-01", max: "2026-12-02" });
  });
  test("a January date crosses the year", () => {
    expect(conditionDateBounds("2026-01-31")).toEqual({ min: "2025-07-01", max: "2026-01-31" });
  });
  test("a March date crosses the year", () => {
    expect(conditionDateBounds("2026-03-31")).toEqual({ min: "2025-09-01", max: "2026-03-31" });
  });
  test("the first day of a month and a July date", () => {
    expect(conditionDateBounds("2026-07-01")).toEqual({ min: "2026-01-01", max: "2026-07-01" });
    expect(conditionDateBounds("2026-06-15")).toEqual({ min: "2025-12-01", max: "2026-06-15" });
  });
});
