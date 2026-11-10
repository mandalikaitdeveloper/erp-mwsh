import { expect, test } from "vitest";
import { buildRecipeReportRequest } from "@/features/forecast/recipe/use.recipe-report";

test("includes one computed Safety Stock column only for a BOM-period recipe report", () => {
    const request = buildRecipeReportRequest({ start_month: 10, start_year: 2026, horizon: 4, page: 3, take: 25, recipe_state: "with_recipe" }, "SELECTED", ["a", "a"]);
    expect(request.columns).toContain("bom-safety-stock");
    expect(request.columns).not.toContain("bom-safety-stock-outlet");
    expect(request.columns).not.toContain("bom-total-safety-stock");
    expect(request.query).not.toHaveProperty("page");
    expect(request.query).not.toHaveProperty("take");
    expect(request).toMatchObject({ selected_ids: ["a"] });
    expect(buildRecipeReportRequest({ recipe_state: "with_recipe" }, "ALL", []).columns).toBeUndefined();
    expect(buildRecipeReportRequest({ start_month: 10, start_year: 2026, recipe_state: "without_recipe" }, "ALL", []).columns).toBeUndefined();
});
