import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import type { PurchaseOrderCategoryDTO } from "@erp/shared/enums";
import {
    resolveFallbackPlanningGroup,
    resolvePlanningGroup,
    type PreferredSupplierGroupRow,
} from "./rm-planning.utils.js";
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

type AnchorCheckItem = {
    rm_id: string;
    rm_name: string;
    role: "ANCHOR" | "MEMBER";
    is_others: boolean;
    rm_deleted: boolean;
    paired_fg_id: string | null;
    paired_fg_deleted: boolean;
};

/**
 * Validity of one stored anchor group, as it was on read (anchor-group BR5, BR5b, BR6, BR18). Read only: the anchor group
 * module is removed (BR12), its tables are untouched. A group is valid when it has an anchor and a member, and each member
 * has a live paired FG whose recipe holds the member RM and no RM besides the anchor; the member RM is in no other recipe.
 */
const isAnchorGroupValid = (items: AnchorCheckItem[], recipeLines: Array<{ fg_id: string; rm_id: string }>): boolean => {
    const anchor = items.find((item) => item.role === "ANCHOR");
    const members = items.filter((item) => item.role === "MEMBER");
    if (!anchor || members.length === 0) return false;
    if (items.some((item) => item.rm_deleted || item.is_others)) return false;
    const rmIdsByFg = new Map<string, Set<string>>();
    const fgIdsByRm = new Map<string, Set<string>>();
    for (const line of recipeLines) {
        (rmIdsByFg.get(line.fg_id) ?? rmIdsByFg.set(line.fg_id, new Set()).get(line.fg_id)!).add(line.rm_id);
        (fgIdsByRm.get(line.rm_id) ?? fgIdsByRm.set(line.rm_id, new Set()).get(line.rm_id)!).add(line.fg_id);
    }
    return members.every((member) => {
        if (!member.paired_fg_id || member.paired_fg_deleted) return false;
        const own = rmIdsByFg.get(member.paired_fg_id) ?? new Set<string>();
        if (!own.has(member.rm_id)) return false;
        if ([...own].some((rmId) => rmId !== member.rm_id && rmId !== anchor.rm_id)) return false;
        return [...(fgIdsByRm.get(member.rm_id) ?? [])].every((fgId) => fgId === member.paired_fg_id);
    });
};

/**
 * LEGACY (BR21): RM ids that are TESTER through a valid anchor group, for old RM rows. The anchor and every member with a
 * paired FG and a yield count. Two batched reads (groups with items, then recipe lines), no read per group (D09).
 */
const loadAnchorTesterRmIds = async (db: ForecastRmReadDb, rmIds: string[]): Promise<Set<string>> => {
    const groups = await db.rmAnchorGroup.findMany({
        where: { items: { some: { rm_id: { in: rmIds } } } },
        orderBy: { id: "asc" },
        include: {
            items: {
                orderBy: [{ role: "asc" }, { id: "asc" }],
                include: { rm: { select: { name: true, is_others: true, deleted_at: true, paired_fg_id: true, paired_fg: { select: { deleted_at: true } } } } },
            },
        },
    });
    if (groups.length === 0) return new Set();
    const checks = groups.map((group) => ({
        group,
        items: group.items.map((item): AnchorCheckItem => ({
            rm_id: item.rm_id,
            rm_name: item.rm.name,
            role: item.role,
            is_others: item.rm.is_others,
            rm_deleted: item.rm.deleted_at !== null,
            paired_fg_id: item.rm.paired_fg_id,
            paired_fg_deleted: item.rm.paired_fg?.deleted_at != null,
        })),
    }));
    const members = checks.flatMap((check) => check.items.filter((item) => item.role === "MEMBER"));
    const memberRmIds = members.map((item) => item.rm_id);
    const memberFgIds = members.flatMap((item) => (item.paired_fg_id ? [item.paired_fg_id] : []));
    const lines = memberRmIds.length === 0
        ? []
        : await db.fGRecipeItem.findMany({
            where: { OR: [{ rm_id: { in: memberRmIds } }, { fg_id: { in: memberFgIds } }] },
            select: { fg_id: true, rm_id: true },
        });
    const result = new Set<string>();
    for (const { group, items } of checks) {
        if (!isAnchorGroupValid(items, lines)) continue;
        for (const item of group.items) {
            if (item.role === "ANCHOR" || (item.rm.paired_fg_id && item.yield_per_anchor_unit)) result.add(item.rm_id);
        }
    }
    return result;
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
    const testerRmIds = await loadAnchorTesterRmIds(db, rmIds);
    for (const rmId of rmIds) {
        const preferred = byRm.get(rmId) ?? [];
        const group = resolvePlanningGroup(preferred);
        const plannedGroup = preferred.length === 0 ? resolveFallbackPlanningGroup(categorySlugByRm.get(rmId)) : group;
        // BR11, BR21: TESTER wins over the supplier group for an old RM in a valid anchor group; the supplier priority flag stays true to the supplier data.
        result.set(rmId, {
            group: testerRmIds.has(rmId) ? "TESTER" : plannedGroup,
            supplierPriorityValid: group !== null,
            purchaseCategory: group === null ? null : PURCHASE_CATEGORY_BY_GROUP[group] ?? null,
        });
    }
    return result;
};
