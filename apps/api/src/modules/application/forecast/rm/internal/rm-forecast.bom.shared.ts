import { Prisma, type PrismaClient } from "@prisma/client";
import type { ForecastRmPeriod } from "./rm-forecast.types.shared.js";
import { FORECAST_ELIGIBLE_ITEM_STATUS } from "../../internal/forecast.types.shared.js";
import { fetchItemIssuanceMap } from "./rm-forecast.issuance.shared.js";
import { conversionRatios, lineRatio, readLevels } from "../../recipe/recipe-bom.item.shared.js";
import { bomDecimalToNumber, itemBomProduct } from "../../../../../lib/planning/recipe-bom.utils.js";

export type ItemBomUsageDb = Pick<PrismaClient, "productionRecipeLine" | "itemIssuance" | "$queryRaw">;

// Explodes the item issuance of ACTIVE FG items through the item recipe (S3b-2 BR23, BR24). Each line adds
// issuance × line quantity in the unit of the component item (the same `itemBomProduct` as the item BOM of
// S3b-1), × the FG size when the line uses it. Output keys: `component_item_id|year|month`, as the issuance
// map. A FG item in Trash or not ACTIVE adds nothing. Two statements for any number of components (D09).
export const fetchItemBomUsageMap = async (
    db: ItemBomUsageDb,
    componentIds: string[],
    periods: ForecastRmPeriod[],
): Promise<Map<string, number>> => {
    const map = new Map<string, number>();
    if (componentIds.length === 0 || periods.length === 0) return map;

    const lines = await db.productionRecipeLine.findMany({
        where: {
            component_item_id: { in: componentIds },
            recipe: { item: { type: "FG", deleted_at: null, status: FORECAST_ELIGIBLE_ITEM_STATUS } },
        },
        select: {
            recipe_item_id: true,
            component_item_id: true,
            quantity: true,
            use_size_calc: true,
            unit_id: true,
            component: { select: { unit_id: true, unit_conversion_id: true } },
            recipe: { select: { item: { select: { size: { select: { size: true } } } } } },
        },
        orderBy: { id: "asc" },
    });
    if (lines.length === 0) return map;

    const ownerIds = [...new Set(lines.map((line) => line.recipe_item_id))];
    const issuanceByOwner = await fetchItemIssuanceMap(db, ownerIds, periods);

    // The unit ratio step is the one of the item BOM (S3b-1): one level read for every conversion (D09).
    const ratioLines = lines.map((line) => ({
        unit_id: line.unit_id,
        component_unit_id: line.component.unit_id,
        component_conversion_id: line.component.unit_conversion_id,
    }));
    const conversionIds = [...new Set(ratioLines.flatMap((line) => (line.component_conversion_id === null ? [] : [line.component_conversion_id])))];
    const ratios = conversionRatios(ratioLines, conversionIds.length > 0 ? await readLevels(db, conversionIds) : []);

    const sums = new Map<string, Prisma.Decimal>();
    for (const [index, line] of lines.entries()) {
        const ratio = lineRatio(ratioLines[index]!, ratios);
        const size = line.recipe.item.size?.size ?? null;
        for (const period of periods) {
            const issued = issuanceByOwner.get(`${line.recipe_item_id}|${period.year}|${period.month}`) ?? 0;
            if (issued <= 0) continue;
            const key = `${line.component_item_id}|${period.year}|${period.month}`;
            const product = itemBomProduct(issued, line.quantity.toFixed(), ratio, line.use_size_calc, size);
            sums.set(key, (sums.get(key) ?? new Prisma.Decimal(0)).add(product));
        }
    }
    for (const [key, total] of sums) map.set(key, bomDecimalToNumber(total));
    return map;
};
