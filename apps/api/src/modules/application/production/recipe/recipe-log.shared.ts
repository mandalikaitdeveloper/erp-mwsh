import { withoutControlChars } from "../../../../lib/log-text.js";

// Activity log lines of the recipe (BR24, S02). Each names the FG item SKU and the line count.
// S26, L139: the SKU is user input, so it loses its control characters before it enters a line.

export const describeRecipeSave = (sku: string, lineCount: number, created: boolean): string =>
    `${created ? "Buat" : "Ubah"} resep ${withoutControlChars(sku)} (${lineCount} bahan baku)`;

export const describeRecipeDelete = (sku: string, lineCount: number): string =>
    `Hapus resep ${withoutControlChars(sku)} (${lineCount} bahan baku)`;
