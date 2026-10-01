import { describe, expect, it } from "vitest";
import { recipeReportOptions, singleRecipeReport, writeRecipePrint } from "@/features/forecast/recipe/recipe-print";
import { renderCanonicalPrintHtml } from "@/lib/utils/print-report";
import type { ResponseFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";
const recipe: ResponseFGRecipeDTO = { fg_slug: "a", fg_code: "A", fg_name: "<script>x</script>", fg_unit: null, description: "a & b", updated_at: new Date(), updated_by: null, item_count: 2, items: [true, false].map(flag => ({ rm_slug: "rm", rm_name: "RM", rm_barcode: null, rm_unit: "KG", quantity: 1, use_size_calc: flag })) };
describe("recipe print", () => {
    it("prints all duplicate material rows in order and escapes external text", () => {
        const rows = singleRecipeReport(recipe); expect(rows).toHaveLength(2);
        const options = recipeReportOptions(rows, "with_recipe", "Recipe <A>");
        expect(options.columns).toHaveLength(9);
        expect(options.rows.map(row => row.use_size_calc)).toEqual(["Ya", "Tidak"]);
        const html = renderCanonicalPrintHtml(options);
        expect(html).toContain("&lt;script&gt;x&lt;/script&gt;"); expect(html).not.toContain("<script>x</script>");
        expect(html).toContain("a &amp; b"); expect(html).toContain("—"); expect(html).toContain("A4 landscape");
        const personalized = renderCanonicalPrintHtml({ ...options, preparedBy: { fullName: "Budi Santoso", position: "PPIC Lead", division: "Production" } });
        expect(personalized).toContain("Budi Santoso");
        expect(personalized).toContain("PPIC Lead — Production");
    });
    it("missing list contains only the three FG columns", () => {
        expect(recipeReportOptions(singleRecipeReport(recipe), "without_recipe", "FG Tanpa Resep").columns.map(column => column.key)).toEqual(["fg_code", "fg_name", "fg_unit"]);
    });
    it("reports a blocked popup without writing", () => {
        expect(() => writeRecipePrint(null, [], "with_recipe", "Resep")).toThrow(/popup/i);
    });
});
