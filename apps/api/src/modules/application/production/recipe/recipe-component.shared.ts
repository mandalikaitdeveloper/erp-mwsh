import type { Prisma } from "@prisma/client";
import type { ResponseProductionRecipeComponentDTO } from "@erp/shared/production/recipe/recipe.schema";
import {
    UNAVAILABLE,
    addSums,
    loadIssuanceSums,
    salesHistory,
    type RecipePeriod,
} from "./recipe-history.shared.js";

// Component detail page (docs/modules/production/recipe/README.md BR28, flow.md → Reads, api.md).
// Stock, requirement, and the monthly amounts have no source yet: they show "Belum tersedia" (S7, S8 open).

/** What the actor may read (hasPerm in the controller): the component type keys and the supplier keys (BR8). */
export type ComponentReadAccess = {
    items: { rm: boolean; fg: boolean };
    supplier: { general: boolean; fragrance: boolean };
};

/**
 * The component detail of one item, or null when the item does not exist. The allocations are the
 * ACTIVE FG items that are live and use the component (flow.md → Reads, D09).
 */
export async function readComponentDetail(
    db: Prisma.TransactionClient,
    componentId: string,
    period: RecipePeriod,
    access: ComponentReadAccess,
): Promise<ResponseProductionRecipeComponentDTO | null> {
    const component = await db.item.findUnique({
        where: { id: componentId },
        include: {
            unit: true,
            category: true,
            suppliers: { where: { is_preferred: true }, include: { supplier: true } },
        },
    });
    if (!component) return null;

    const uses = await db.productionRecipeLine.findMany({
        where: {
            component_item_id: componentId,
            recipe: { item: { type: "FG", deleted_at: null, status: "ACTIVE" } },
        },
        select: { recipe: { select: { item: { select: { id: true, sku: true, name: true } } } } },
    });
    const fgById = new Map(uses.map((use) => [use.recipe.item.id, use.recipe.item]));
    const fgItems = [...fgById.values()].sort((a, b) => a.sku.localeCompare(b.sku) || a.id.localeCompare(b.id));

    const sums = await loadIssuanceSums(db, fgItems.map((fg) => fg.id), period);
    const totalSums = new Map<string, number>();
    for (const fg of fgItems) addSums(totalSums, sums.get(fg.id));
    const allocations = fgItems.map((fg) => ({
        item_id: fg.id,
        sku: fg.sku,
        name: fg.name,
        history: salesHistory(period, sums.get(fg.id), true),
        monthly: UNAVAILABLE,
        safety_stock: UNAVAILABLE,
    }));

    // BR28: the commercial block needs the read key of the component type and, for the preferred row, its supplier key.
    const typeKeyAllowed = component.type === "RM" ? access.items.rm : access.items.fg;
    const preferred = component.suppliers[0];
    const supplierVisible = !preferred
        || (preferred.supplier.is_fragrance ? access.supplier.fragrance : access.supplier.general);
    const commercialAccess = typeKeyAllowed && supplierVisible;

    return {
        component: {
            item_id: component.id,
            sku: component.sku,
            name: component.name,
            unit: component.unit.name,
            type: component.type,
            category: component.category.name,
        },
        period,
        stock: UNAVAILABLE,
        total_requirement: UNAVAILABLE,
        stock_gap: UNAVAILABLE,
        affected_fg_count: allocations.length,
        allocations,
        totals: {
            history: salesHistory(period, totalSums, true),
            monthly: UNAVAILABLE,
            safety_stock: UNAVAILABLE,
        },
        commercial_access: commercialAccess,
        ...(commercialAccess
            ? {
                commercial: {
                    supplier_name: preferred?.supplier.name ?? null,
                    source: preferred?.supplier.source ?? null,
                    price: preferred ? Number(preferred.unit_price) : null,
                    currency: preferred?.currency ?? null,
                    category: component.category.name,
                },
            }
            : {}),
    };
}
