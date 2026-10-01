import type { ResponseFGRecipeDTO, ResponseFGRecipeReportDTO, QueryFGRecipeExportDTO } from "@erp/shared/forecast/recipe/recipe.schema";
import { renderCanonicalPrintHtml, type PrintReportIdentity, type PrintReportOptions } from "@/lib/utils/print-report";

export function recipeReportOptions(rows: ResponseFGRecipeReportDTO[], scope: QueryFGRecipeExportDTO["recipe_state"], title: string): PrintReportOptions {
    const columns = [
        { key: "fg_code", label: "Kode FG" }, { key: "fg_name", label: "Nama FG" }, { key: "fg_unit", label: "Satuan FG" },
        { key: "description", label: "Deskripsi" }, { key: "rm_barcode", label: "Barcode RM" }, { key: "rm_name", label: "Nama RM" },
        { key: "rm_unit", label: "Satuan RM" }, { key: "quantity", label: "Quantity" }, { key: "use_size_calc", label: "Gunakan perhitungan ukuran" },
    ];
    return { title, subtitle: scope === "with_recipe" ? "Resep dan seluruh baris bahan" : "Daftar tindak lanjut FG tanpa resep", columns: scope === "with_recipe" ? columns : columns.slice(0, 3), rows: rows.map(row => ({ ...row, use_size_calc: row.use_size_calc === null ? null : row.use_size_calc ? "Ya" : "Tidak" })) };
}

export function singleRecipeReport(recipe: ResponseFGRecipeDTO): ResponseFGRecipeReportDTO[] {
    return recipe.items.map(item => ({ fg_code: recipe.fg_code, fg_name: recipe.fg_name, fg_unit: recipe.fg_unit, description: recipe.description, rm_barcode: item.rm_barcode, rm_name: item.rm_name, rm_unit: item.rm_unit, quantity: item.quantity, use_size_calc: item.use_size_calc }));
}

export function writeRecipePrint(win: Window | null, rows: ResponseFGRecipeReportDTO[], scope: QueryFGRecipeExportDTO["recipe_state"], title: string, preparedBy?: PrintReportIdentity): void {
    if (!win) throw new Error("Popup diblokir. Izinkan popup untuk mencetak laporan.");
    win.document.open();
    win.document.write(renderCanonicalPrintHtml({ ...recipeReportOptions(rows, scope, title), preparedBy }));
    win.document.close();
}
