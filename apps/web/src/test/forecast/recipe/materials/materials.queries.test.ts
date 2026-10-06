import { describe, expect, it } from "vitest";
import { materialQueries } from "@/features/forecast/recipe/materials/materials.queries";
import { QueryObserver } from "@tanstack/react-query";
import { MakeQueryClient } from "@/lib/query";
describe("material BOM cache", () => {
  it("refreshes on focus even immediately after a successful cached response", () => {
    const client = MakeQueryClient();
    const options = materialQueries.detail("rm-a", { start_month: 10, start_year: 2026, horizon: 4 });
    client.setQueryData(options.queryKey, {
      commercial_access: false,
      material: { slug: "rm-a", barcode: null, name: "Material A", unit: null },
      period: { start_month: 10, start_year: 2026, horizon: 4 },
      stock: 0, total_requirement: 0, stock_gap: 0, complete: true,
      affected_fg_count: 0, allocations: [],
      totals: { history: [], monthly: [], safety_stock: { value: 0, complete: true } },
    });
    const observer = new QueryObserver(client, options);
    try {
      expect(observer.shouldFetchOnWindowFocus()).toBe(true);
    } finally {
      observer.destroy();
      client.clear();
    }
  });
  it("isolates material and complete period", () => {
    const period = { start_month: 10, start_year: 2026, horizon: 4 };
    const key = materialQueries.detail("rm-a", period).queryKey;
    expect(key).toEqual(["forecast.recipe.bom", "material", "rm-a", period]);
    expect(materialQueries.detail("rm-b", period).queryKey).not.toEqual(key);
    expect(materialQueries.detail("rm-a", { ...period, horizon: 1 }).queryKey).not.toEqual(key);
    expect(materialQueries.detail("rm-a", { ...period, start_month: 11 }).queryKey).not.toEqual(key);
    expect(materialQueries.detail("rm-a", { ...period, start_year: 2027 }).queryKey).not.toEqual(key);
  });
});
