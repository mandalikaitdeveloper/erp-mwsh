import { expect, test } from "vitest";
import { buildRecipeReportRequest } from "@/features/forecast/recipe/use.recipe-report";
import { FG_RECIPE_TABLE_REPORT_COLUMN_KEYS } from "@erp/shared/forecast/recipe/recipe.schema";

test("sends the FG status filter in the report query for both scopes", () => {
    const params = { recipe_state: "with_recipe" as const, fg_status: "DISCONTINUE" as const, page: 2, take: 25 };
    expect(buildRecipeReportRequest(params, "ALL", []).query).toMatchObject({ fg_status: "DISCONTINUE" });
    expect(buildRecipeReportRequest(params, "SELECTED", ["a"]).query).toMatchObject({ fg_status: "DISCONTINUE" });
    expect(buildRecipeReportRequest({ recipe_state: "with_recipe" }, "ALL", []).query).not.toHaveProperty("fg_status");
});

test("includes one computed Safety Stock column only for a BOM-period recipe report", () => {
    const request = buildRecipeReportRequest({ start_month: 10, start_year: 2026, horizon: 4, page: 3, take: 25, recipe_state: "with_recipe" }, "SELECTED", ["a", "a"]);
    expect(request.columns).toContain("bom-safety-stock");
    expect(request.columns).toEqual([...FG_RECIPE_TABLE_REPORT_COLUMN_KEYS]);
    expect(FG_RECIPE_TABLE_REPORT_COLUMN_KEYS.some((key) => key.includes("outlet") || key.includes("total"))).toBe(false);
    expect(request.query).not.toHaveProperty("page");
    expect(request.query).not.toHaveProperty("take");
    expect(request).toMatchObject({ selected_ids: ["a"] });
    expect(buildRecipeReportRequest({ recipe_state: "with_recipe" }, "ALL", []).columns).toBeUndefined();
    expect(buildRecipeReportRequest({ start_month: 10, start_year: 2026, recipe_state: "without_recipe" }, "ALL", []).columns).toBeUndefined();
});
