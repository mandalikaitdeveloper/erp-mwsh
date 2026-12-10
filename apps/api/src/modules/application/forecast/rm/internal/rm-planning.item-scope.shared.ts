import { EXCLUDED_FORECAST_SKUS, KERTAS_TESTER_SKU_PREFIXES } from "@erp/shared/forecast/rm/planning-constants";
import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import type { PurchaseOrderCategoryDTO } from "@erp/shared/enums";
import type { ItemType, Prisma, PrismaClient } from "@prisma/client";
import {
    resolveFallbackPlanningGroup,
    resolvePlanningGroup,
    type PreferredSupplierGroupRow,
} from "./rm-planning.utils.js";

/**
 * Item scope of RM Recommendation (S3b-1, docs/modules/forecast/rm-items BR1, BR10, BR11, BR17). It replaces the
 * RM-keyed scope for the item readers; the legacy exports stay in `rm-planning.legacy.shared.ts`.
 */

export type ItemScopeDb = Pick<PrismaClient, "item" | "itemSupplier">;

export type PlannedItem = {
    id: string;
    sku: string;
    name: string;
    type: ItemType;
    is_others: boolean;
    plan_purchase: boolean;
};

export type ItemPlanningGroupInfo = {
    group: RmPlanningGroupDTO;
    /** Bucket of the single preferred supplier, before the TESTER override and the category fallback. */
    purchaseCategory: PurchaseOrderCategoryDTO | null;
};

type GroupInput = { id: string; sku: string; type: ItemType; plan_purchase: boolean };

const PURCHASE_CATEGORY_BY_GROUP: Partial<Record<RmPlanningGroupDTO, PurchaseOrderCategoryDTO>> = {
    FFO: "FRAGRANCE", FP_IMPORT: "IMPORT", FP_LOCAL: "LOCAL",
};

const EXCLUDED_SKUS: readonly string[] = EXCLUDED_FORECAST_SKUS;

export const PLANNED_ITEM_SELECT = { id: true, sku: true, name: true, type: true, is_others: true, plan_purchase: true } as const;

/** The planned-item filter (BR1, BR17); the RM engine run reads the same scope (S3b-2 BR22). */
export const PLANNED_ITEM_WHERE = {
    deleted_at: null,
    sku: { notIn: [...EXCLUDED_SKUS] },
    OR: [{ type: "RM" }, { type: "FG", plan_purchase: true }],
} satisfies Prisma.ItemWhereInput;

/**
 * Items that RM Recommendation plans (BR1): RM items and FG items with "Rencanakan Pembelian", not in Trash, without
 * the excluded SKUs (BR17). Old RM rows are not items, so they never appear (BR3).
 * `needItemIds` is the need source of FG mode (the keys of `loadItemBomNeeds`): only items in it are kept.
 * Without it (RM_ENGINE mode) every planned item is returned.
 */
export const fetchPlannedItems = async (
    db: Pick<PrismaClient, "item">,
    options: { needItemIds?: ReadonlySet<string> },
): Promise<PlannedItem[]> => {
    const { needItemIds } = options;
    if (needItemIds && needItemIds.size === 0) return [];
    return db.item.findMany({
        where: { ...PLANNED_ITEM_WHERE, ...(needItemIds && { id: { in: [...needItemIds] } }) },
        select: PLANNED_ITEM_SELECT,
        orderBy: { sku: "asc" },
    });
};

/** BR11: flagged FG items with the prefix `KT`, RM items with the prefix `KA-`. */
export const isTesterItem = (item: Pick<GroupInput, "sku" | "type" | "plan_purchase">): boolean =>
    item.type === "FG"
        ? item.plan_purchase && item.sku.startsWith(KERTAS_TESTER_SKU_PREFIXES.FG)
        : item.sku.startsWith(KERTAS_TESTER_SKU_PREFIXES.RM);

/**
 * Planning group of every item (BR10, BR11), in two batched reads. TESTER wins over the supplier group; the purchase
 * bucket stays true to the supplier data. An item without a preferred supplier takes the category default.
 */
export const resolveItemPlanningGroups = async (
    db: ItemScopeDb,
    items: readonly GroupInput[],
): Promise<Map<string, ItemPlanningGroupInfo>> => {
    const result = new Map<string, ItemPlanningGroupInfo>();
    if (items.length === 0) return result;
    const ids = items.map((item) => item.id);

    const [suppliers, categories] = await Promise.all([
        db.itemSupplier.findMany({
            where: { item_id: { in: ids }, is_preferred: true, supplier: { deleted_at: null } },
            select: { item_id: true, supplier: { select: { is_fragrance: true, source: true } } },
            orderBy: { id: "asc" },
        }),
        db.item.findMany({ where: { id: { in: ids } }, select: { id: true, category: { select: { slug: true } } } }),
    ]);
    const categoryByItem = new Map(categories.map((row) => [row.id, row.category.slug]));
    const preferredByItem = new Map<string, PreferredSupplierGroupRow[]>();
    for (const row of suppliers) {
        const list = preferredByItem.get(row.item_id) ?? [];
        list.push({ is_fragrance: row.supplier.is_fragrance, source: row.supplier.source });
        preferredByItem.set(row.item_id, list);
    }

    for (const item of items) {
        const preferred = preferredByItem.get(item.id) ?? [];
        const supplierGroup = resolvePlanningGroup(preferred);
        const plannedGroup = supplierGroup ?? resolveFallbackPlanningGroup(categoryByItem.get(item.id));
        result.set(item.id, {
            group: isTesterItem(item) ? "TESTER" : plannedGroup,
            purchaseCategory: supplierGroup === null ? null : PURCHASE_CATEGORY_BY_GROUP[supplierGroup] ?? null,
        });
    }
    return result;
};
