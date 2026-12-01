// Activity log lines of the recipe (BR24, S02). Each names the FG item SKU and the line count.

export const describeRecipeSave = (sku: string, lineCount: number, created: boolean): string =>
    `${created ? "Buat" : "Ubah"} resep ${sku} (${lineCount} bahan baku)`;

export const describeRecipeDelete = (sku: string, lineCount: number): string =>
    `Hapus resep ${sku} (${lineCount} bahan baku)`;
