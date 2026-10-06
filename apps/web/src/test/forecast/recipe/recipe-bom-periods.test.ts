import { describe, expect, it } from "vitest";
import { bomPeriods, recipeBomColumns } from "@/features/forecast/recipe/components/recipe-bom-columns";

describe("BOM period columns", () => {
  it.each([1, 4, 12])("shows exactly horizon %s and four history months across year rollover", horizon => {
    const period = { start_month: 1, start_year: 2027, horizon };
    expect(bomPeriods(period, true)).toEqual([{ month: 9, year: 2026 }, { month: 10, year: 2026 }, { month: 11, year: 2026 }, { month: 12, year: 2026 }]);
    expect(bomPeriods(period)).toHaveLength(horizon);
    expect(recipeBomColumns(period)).toHaveLength(4 + horizon + 1);
  });
  it("continues forecast into the next year", () => {
    expect(bomPeriods({ start_month: 12, start_year: 2026, horizon: 2 })).toEqual([{ month: 12, year: 2026 }, { month: 1, year: 2027 }]);
  });
});
