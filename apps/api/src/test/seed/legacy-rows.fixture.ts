import prisma from "../../config/prisma.js";

// The one place of the seed tests that touches the frozen legacy tables (S12b, ARC decision). It only counts rows.
// Rule it guards: BR16 and AC27, the development seed writes nothing into the legacy tables.
export async function countLegacyRows() {
    const [finishGoods, rawMaterials, fgRecipes, supplierMaterials, fgStocks, rmStocks, fgIssuances] = await Promise.all([
        prisma.finishGood.count(), prisma.rawMaterial.count(), prisma.fGRecipe.count(), prisma.supplierMaterial.count(),
        prisma.fGStock.count(), prisma.rMStock.count(), prisma.fGIssuance.count(),
    ]);
    return { finishGoods, rawMaterials, fgRecipes, supplierMaterials, fgStocks, rmStocks, fgIssuances };
}

export const NO_LEGACY_ROWS = { finishGoods: 0, rawMaterials: 0, fgRecipes: 0, supplierMaterials: 0, fgStocks: 0, rmStocks: 0, fgIssuances: 0 };
