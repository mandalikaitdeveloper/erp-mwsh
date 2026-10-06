import { describe, expect, it } from "vitest";
import { materialQueries } from "@/features/forecast/recipe/materials/materials.queries";
describe("material BOM cache", () => {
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
