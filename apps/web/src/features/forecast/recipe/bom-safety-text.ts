import type { ResponseFGRecipeBOMDTO } from "@erp/shared/forecast/recipe/recipe.schema";

type SafetySource = ResponseFGRecipeBOMDTO["safety_source"];

/**
 * Source of the FG-level Safety Stock on the Recipe BOM row (before the recipe conversion), by the
 * source the server used on this read: FG Forecast active or not.
 */
export function bomSafetySourceLabel(source: SafetySource, windowMonths: number | undefined): string {
    return source === "AVG_SALES"
        ? `= rata-rata Sales ${windowMonths ?? "N"} bln × %Safety FG`
        : "= Safety Stock FC, atau bagian safety M1 bila FG Model di bulan pertama run. FG Others 0";
}

/** Whole hint of the materials "Total kebutuhan" help text, by Safety Stock source. */
export function bomSafetySummary(source: SafetySource, windowMonths: number | undefined): string {
    const base = "Jumlah kebutuhan material seluruh produk selama horizon Forecast ditambah Safety Stock, dalam satuan material.";
    return source === "AVG_SALES"
        ? `${base} Safety Stock memakai rata-rata pengeluaran FG ${windowMonths ?? "N"} bulan terakhir × %Safety FG ÷ 100 × BOM.`
        : `${base} Safety Stock memakai Safety Stock FC × BOM. FG Model di bulan pertama run memakai bagian safety M1 yang dibulatkan ke unit FG, lalu × BOM. FG Others memberi 0.`;
}
