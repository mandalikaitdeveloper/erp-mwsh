import type { ResponseFGRecipeBOMDTO } from "@erp/shared/forecast/recipe/recipe.schema";

type SafetySource = ResponseFGRecipeBOMDTO["safety_source"];

/** Formula of the BOM Safety Stock, by the source the server used on this read (FG Forecast active or not). */
export function bomSafetyFormula(source: SafetySource, windowMonths: number | undefined): { formula: string; description: string } {
    if (source === "AVG_SALES") {
        const months = windowMonths ?? "N";
        return {
            formula: `Safety Stock = Σ (ROUND(rata-rata pengeluaran FG ${months} bulan terakhir × %Safety FG ÷ 100) × resep BOM)`,
            description: `FG Forecast nonaktif. ${months} = Window Safety Stock (Pengaturan Forecast); bulan terakhir = M−1. Bulan tanpa pengeluaran dihitung 0. FG Others dengan %Safety 0 memakai 25%. Safety Stock Toko dan Gudang masuk lewat Forecast M1, bukan di sini.`,
        };
    }
    return {
        formula: "Safety Stock = Σ (Safety Stock FC FG × resep BOM)",
        description: "FG Forecast aktif. Safety Stock FC dari Forecast FG periode M1; FG tanpa Safety Stock FC memberi 0. Metode Model sudah memuat Safety Stock FC di Forecast M1, jadi tidak ditambahkan lagi di sini. Safety Stock Toko dan Gudang masuk lewat Forecast M1, bukan di sini. Anggota grup anchor memakai % safety grup.",
    };
}

/** Short sentence for the materials "Total kebutuhan" help text. */
export function bomSafetySummary(source: SafetySource, windowMonths: number | undefined): string {
    return source === "AVG_SALES"
        ? `rata-rata pengeluaran FG ${windowMonths ?? "N"} bulan terakhir × %Safety FG ÷ 100 × BOM`
        : "Safety Stock FC × BOM";
}
