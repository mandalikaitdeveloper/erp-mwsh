import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import type { PurchaseOrderCategoryDTO } from "@erp/shared/enums";
import {
    resolveFallbackPlanningGroup,
    resolvePlanningGroup,
    type PreferredSupplierGroupRow,
} from "./rm-planning.utils.js";
import { loadValidAnchorGroups } from "../anchor-group/anchor-group.read.shared.js";
import type { ForecastRmReadDb } from "./rm-forecast.db.shared.js";

/**
 * Legacy helpers of the old RM key (`raw_materials`). Discontinue, Prodev, and Purchase keep using them
 * until S9 and S4 (BR21, ADR 0029, `docs/modules/forecast/rm-items/flow.md` → Legacy helpers).
 * The item readers of S3b never import this file (arch test T14).
 */

/**
 * RM barcodes intentionally excluded from the Forecast RM / Rekomendasi list.
 * Kept as an explicit code-level exclusion (no master column exists for a
 * forecast-specific hide) so it is reviewable and single-sourced.
 */
export const EXCLUDED_FORECAST_RM_BARCODES: readonly string[] = ["FO-ALK"];

export type RmPlanningGroupInfo = {
    group: RmPlanningGroupDTO | null;
    supplierPriorityValid: boolean;
    /** Bucket of the single preferred supplier, before the TESTER override and the category fallback. */
    purchaseCategory: PurchaseOrderCategoryDTO | null;
};

const PURCHASE_CATEGORY_BY_GROUP: Partial<Record<RmPlanningGroupDTO, PurchaseOrderCategoryDTO>> = {
    FFO: "FRAGRANCE", FP_IMPORT: "IMPORT", FP_LOCAL: "LOCAL",
};

/** Preferred-supplier grouping for a page of RMs (All/invalid ⇒ null). */
export const fetchPlanningGroupMap = async (
    db: ForecastRmReadDb,
    rmIds: string[],
): Promise<Map<string, RmPlanningGroupInfo>> => {
    const result = new Map<string, RmPlanningGroupInfo>();
    if (rmIds.length === 0) return result;

    const rows = await db.supplierMaterial.findMany({
        where: {
            raw_material_id: { in: rmIds },
            is_preferred: true,
            supplier: { deleted_at: null },
        },
        select: {
            raw_material_id: true,
            supplier: { select: { is_fragrance: true, source: true } },
        },
        orderBy: { id: "asc" },
    });

    const categories = await db.rawMaterial.findMany({
        where: { id: { in: rmIds } },
        select: { id: true, raw_mat_category: { select: { slug: true } } },
    });
    const categorySlugByRm = new Map(categories.map((row) => [row.id, row.raw_mat_category?.slug ?? null]));

    const byRm = new Map<string, PreferredSupplierGroupRow[]>();
    for (const row of rows) {
        const list = byRm.get(row.raw_material_id) ?? [];
        list.push({ is_fragrance: row.supplier.is_fragrance, source: row.supplier.source });
        byRm.set(row.raw_material_id, list);
    }
    const testerRmIds = new Set(
        (await loadValidAnchorGroups(db, rmIds)).flatMap((group) => [group.anchorRmId, ...group.members.map((member) => member.rm_id)]),
    );
    for (const rmId of rmIds) {
        const preferred = byRm.get(rmId) ?? [];
        const group = resolvePlanningGroup(preferred);
        const plannedGroup = preferred.length === 0 ? resolveFallbackPlanningGroup(categorySlugByRm.get(rmId)) : group;
        // BR11: TESTER wins over the supplier group; the supplier priority flag stays true to the supplier data.
        result.set(rmId, {
            group: testerRmIds.has(rmId) ? "TESTER" : plannedGroup,
            supplierPriorityValid: group !== null,
            purchaseCategory: group === null ? null : PURCHASE_CATEGORY_BY_GROUP[group] ?? null,
        });
    }
    return result;
};
