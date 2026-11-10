import type { ResponseFGRecipeBOMDTO } from "@erp/shared/forecast/recipe/recipe.schema";

type SafetySource = ResponseFGRecipeBOMDTO["safety_source"];

/**
 * Source of the FG-level Safety Stock on the Recipe BOM row (before the recipe conversion), by the
 * source the server used on this read: FG Forecast active or not.
 */
export function bomSafetySourceLabel(source: SafetySource, windowMonths: number | undefined): string {
    return source === "AVG_SALES"
        ? `= rata-rata Sales ${windowMonths ?? "N"} bln × %Safety FG`
        : "= Safety Stock FC (Forecast FG)";
}

/** Short sentence for the materials "Total kebutuhan" help text. */
export function bomSafetySummary(source: SafetySource, windowMonths: number | undefined): string {
    return source === "AVG_SALES"
        ? `rata-rata pengeluaran FG ${windowMonths ?? "N"} bulan terakhir × %Safety FG ÷ 100 × BOM`
        : "Safety Stock FC × BOM";
}
