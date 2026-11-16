import type { Prisma, PrismaClient } from "@prisma/client";
import { FORECAST_ELIGIBLE_ITEM_STATUS } from "../../internal/forecast.types.shared.js";

export type AnchorGroupReadDb = Pick<PrismaClient, "rmAnchorGroup" | "fGRecipeItem">;

export type AnchorGroupCheckItem = {
    rm_id: string;
    rm_name: string;
    role: "ANCHOR" | "MEMBER";
    is_others: boolean;
    rm_deleted: boolean;
    /** The member item holds an active FG role (item master: a member is an item with both roles). */
    fg_role: boolean;
};

export type RecipeLine = { fg_id: string; rm_id: string };

/**
 * BR5, BR5b, and BR6 for one group, as reason texts. An empty list means the
 * group is valid. The same rules run on save (the reasons become a 409) and on
 * read (BR6a: an invalid group is inactive).
 */
export const evaluateGroupItems = (items: AnchorGroupCheckItem[], recipeLines: RecipeLine[]): string[] => {
    const reasons: string[] = [];
    const anchor = items.find((item) => item.role === "ANCHOR");

    for (const item of items) {
        if (item.rm_deleted) reasons.push(`RM ${item.rm_name} sudah dihapus`);
        if (item.is_others) reasons.push(`RM ${item.rm_name} bertipe Others`);
    }

    // Index the lines once: by FG (the RM it holds) and by RM (the FG that use it), so each member costs O(its own lines).
    const rmIdsByFg = new Map<string, Set<string>>();
    const fgIdsByRm = new Map<string, Set<string>>();
    const memberFgIds = new Set(items.filter((item) => item.role === "MEMBER" && item.fg_role).map((item) => item.rm_id));
    const memberRmIds = new Set(items.filter((item) => item.role === "MEMBER").map((item) => item.rm_id));
    for (const line of recipeLines) {
        if (!memberFgIds.has(line.fg_id) && !memberRmIds.has(line.rm_id)) continue;
        (rmIdsByFg.get(line.fg_id) ?? rmIdsByFg.set(line.fg_id, new Set()).get(line.fg_id)!).add(line.rm_id);
        (fgIdsByRm.get(line.rm_id) ?? fgIdsByRm.set(line.rm_id, new Set()).get(line.rm_id)!).add(line.fg_id);
    }

    for (const member of items.filter((item) => item.role === "MEMBER")) {
        if (!member.fg_role) {
            reasons.push(`RM ${member.rm_name} belum memiliki peran FG`);
            continue;
        }

        // The member is its own FG: its recipe holds only the group anchor (BR5b). A line of the item on itself is ignored (IM14).
        const ownRmIds = rmIdsByFg.get(member.rm_id) ?? new Set<string>();
        if ([...ownRmIds].some((rmId) => rmId !== member.rm_id && rmId !== anchor?.rm_id)) {
            reasons.push(`Resep FG RM ${member.rm_name} memuat RM selain anchor grup`);
        }
        if ([...(fgIdsByRm.get(member.rm_id) ?? [])].some((fgId) => fgId !== member.rm_id)) {
            reasons.push(`RM ${member.rm_name} dipakai di resep FG lain`);
        }
    }
    return reasons;
};

/** Recipe lines that touch the member RM or the member FG of the given items, in one query. */
export const loadGroupRecipeLines = async (db: AnchorGroupReadDb, items: AnchorGroupCheckItem[]): Promise<RecipeLine[]> => {
    const memberRmIds = items.filter((item) => item.role === "MEMBER").map((item) => item.rm_id);
    if (memberRmIds.length === 0) return [];
    // A member is its own FG, so its item id is both the RM id and the FG id of its lines.
    return db.fGRecipeItem.findMany({
        where: { OR: [{ rm_id: { in: memberRmIds } }, { fg_id: { in: memberRmIds } }] },
        select: { fg_id: true, rm_id: true },
    });
};

type StoredItem = {
    rm_id: string;
    role: "ANCHOR" | "MEMBER";
    rm: { item: { name: string; is_others: boolean; deleted_at: Date | null; fg_detail: { removed_at: Date | null } | null } };
};

export const toCheckItem = (item: StoredItem): AnchorGroupCheckItem => ({
    rm_id: item.rm_id,
    rm_name: item.rm.item.name,
    role: item.role,
    is_others: item.rm.item.is_others,
    rm_deleted: item.rm.item.deleted_at !== null,
    fg_role: item.rm.item.fg_detail !== null && item.rm.item.fg_detail.removed_at === null,
});

/**
 * BR18 for one stored group, as reason texts. An RM soft delete removes its item, so a stored
 * group can miss its anchor or every member. A save cannot: the request schema requires both (BR1).
 */
export const missingRoleReasons = (items: Array<{ role: "ANCHOR" | "MEMBER" }>): string[] => [
    ...(items.some((item) => item.role === "ANCHOR") ? [] : ["Grup belum punya RM anchor"]),
    ...(items.some((item) => item.role === "MEMBER") ? [] : ["Grup belum punya anggota"]),
];

/** Validity of several stored groups with one batched recipe query (no query per group). */
export const evaluateStoredGroups = async (
    db: AnchorGroupReadDb,
    groups: Array<{ id: number; items: StoredItem[] }>,
): Promise<Map<number, string[]>> => {
    const checks = groups.map((group) => ({ id: group.id, items: group.items.map(toCheckItem) }));
    const lines = await loadGroupRecipeLines(db, checks.flatMap((group) => group.items));
    return new Map(checks.map((group) => [group.id, [...missingRoleReasons(group.items), ...evaluateGroupItems(group.items, lines)]]));
};

/** Anchor group figures of one RM of a valid group, for the planning row `anchor` object. */
export type RmPlanningSourceAnchor = {
    role: "ANCHOR" | "MEMBER";
    groupId: number;
    groupName: string;
    /** Anchor sheets per read month (anchor row: from the uncovered member need; member row: the member's own share). */
    sheets: number[];
    packs: number[];
    /** Anchor row: unrounded stock-unit need per read month; totals sum these and round once (review F5). */
    monthlyExact?: number[];
    /** Unrounded sheets and packs per read month; the row totals sum these and round once (audit #14). */
    sheetsExact?: number[];
    packsExact?: number[];
    /**
     * Stock of the row, in the RM stock unit. Member: its item balance, GOOD outside QC warehouses (BR8, IM13).
     * Anchor: anchor RM stock only (BR9).
     */
    stock: number;
    /** Member only: member RM in QC of kind FG × multiplier ("Di QC", README handover-to-fg BR11). */
    inQc?: number;
    /**
     * Anchor: null here; the read computes it from the anchor effective need in the stock unit, overrides
     * included, over the anchor effective horizon. Member: member stock ÷ mean member effective need over
     * its horizon (BR8). Null when the mean is 0.
     */
    coverageMonths: number | null;
    /** Member only: the member RM need per month that its stock and open PO do not cover (BR8). */
    uncovered: number[];
    /** Anchor row only (BR17, information): minimum order in packs per type and in the stock unit. Null on a member row or when unset. */
    minimumOrderPacks: number | null;
    minimumOrderStockQuantity: number | null;
    /** Anchor row only: stock units per pack (units per pack × stock per anchor unit), 9 decimals. Null on a member row. */
    stockPerPack?: number | null;
    /** Member row only: member RM pieces per anchor unit (`yield_per_anchor_unit`). Unset on the anchor row. */
    yieldPerUnit?: number | null;
};

export type AnchorPreviewSourceEntry = {
    monthly: Prisma.Decimal[];
    anchor?: { sheets: number[]; packs: number[]; uncovered: number[] };
};

export type AnchorPreviewInput = {
    group: { id: number; name: string; anchor_unit_label: string; units_per_pack: number };
    anchor: { slug: string; barcode: string | null; name: string; id: string };
    members: Array<{ id: string; slug: string; barcode: string | null; name: string; yield_per_anchor_unit: number }>;
    month: number;
    year: number;
    source: Map<string, AnchorPreviewSourceEntry>;
    fgNetDemand: Map<string, number>;
};

/** Shapes the preview response from the planning source of the saved group (no override applied). */
export const buildAnchorPreview = (input: AnchorPreviewInput) => {
    const anchorEntry = input.source.get(input.anchor.id);
    return {
        group_id: input.group.id,
        group_name: input.group.name,
        month: input.month,
        year: input.year,
        anchor_unit_label: input.group.anchor_unit_label,
        members: input.members.map((member) => {
            const entry = input.source.get(member.id);
            return {
                rm_slug: member.slug,
                rm_barcode: member.barcode,
                rm_name: member.name,
                fg_net_demand: input.fgNetDemand.get(member.id) ?? 0,
                rm_uncovered_need: entry?.anchor?.uncovered[0] ?? 0,
                yield_per_anchor_unit: member.yield_per_anchor_unit,
                sheets: entry?.anchor?.sheets[0] ?? 0,
            };
        }),
        anchor: {
            rm_slug: input.anchor.slug,
            rm_barcode: input.anchor.barcode,
            rm_name: input.anchor.name,
            sheets: anchorEntry?.anchor?.sheets[0] ?? 0,
            packs: anchorEntry?.anchor?.packs[0] ?? 0,
            stock_unit_need: anchorEntry?.monthly[0]?.toDecimalPlaces(2).toNumber() ?? 0,
        },
    };
};

export type AnchorGroupContextMember = {
    rm_id: string;
    fg_id: string;
    yieldPerUnit: Prisma.Decimal;
    /** Saved `total_need_horizon` of the member RM; null when unset. */
    horizon: number | null;
    /** The member item is ACTIVE with an active FG role (BR11: the anchor is eligible when one member is). */
    fgActive: boolean;
};

export type AnchorGroupContext = {
    id: number;
    name: string;
    unitsPerPack: number;
    stockPerAnchorUnit: Prisma.Decimal;
    /** BR17: information only; null when unset. */
    minimumOrderPacks: number | null;
    /** Member safety as a percentage of the mean gross FG forecast (BR14). */
    safetyPercentage: Prisma.Decimal;
    anchorRmId: string;
    /** Saved `total_need_horizon` of the anchor RM; null when unset. */
    anchorHorizon: number | null;
    members: AnchorGroupContextMember[];
};

/**
 * Valid groups that hold one of `rmIds`, with their items: one query for the groups and one
 * batched recipe query for the validity of all of them. An invalid group is inactive on read
 * (BR6a): it is left out, so its RM follow the plain recipe path.
 */
export const loadValidAnchorGroups = async (db: AnchorGroupReadDb, rmIds: string[] | null): Promise<AnchorGroupContext[]> => {
    if (rmIds !== null && rmIds.length === 0) return [];
    const groups = await db.rmAnchorGroup.findMany({
        where: rmIds === null ? {} : { items: { some: { rm_id: { in: rmIds } } } },
        orderBy: { id: "asc" },
        include: {
            items: {
                orderBy: [{ role: "asc" }, { id: "asc" }],
                include: {
                    rm: {
                        select: {
                            item: {
                                select: {
                                    name: true,
                                    is_others: true,
                                    deleted_at: true,
                                    status: true,
                                    fg_detail: { select: { removed_at: true } },
                                },
                            },
                            forecast_param: { select: { total_need_horizon: true } },
                        },
                    },
                },
            },
        },
    });
    if (groups.length === 0) return [];
    const reasons = await evaluateStoredGroups(db, groups);

    return groups.flatMap((group) => {
        if ((reasons.get(group.id) ?? []).length > 0) return [];
        const anchor = group.items.find((item) => item.role === "ANCHOR");
        if (!anchor) return [];
        const members = group.items.flatMap((item) =>
            item.role === "MEMBER" && item.rm.item.fg_detail && item.yield_per_anchor_unit
                ? [{
                    rm_id: item.rm_id,
                    fg_id: item.rm_id,
                    yieldPerUnit: item.yield_per_anchor_unit,
                    horizon: item.rm.forecast_param?.total_need_horizon ?? null,
                    fgActive: item.rm.item.fg_detail.removed_at === null
                        && item.rm.item.deleted_at === null
                        && item.rm.item.status === FORECAST_ELIGIBLE_ITEM_STATUS,
                }]
                : [],
        );
        return [{
            id: group.id,
            name: group.name,
            unitsPerPack: group.units_per_pack,
            stockPerAnchorUnit: group.stock_per_anchor_unit,
            minimumOrderPacks: group.minimum_order_packs,
            safetyPercentage: group.safety_percentage,
            anchorRmId: anchor.rm_id,
            anchorHorizon: anchor.rm.forecast_param?.total_need_horizon ?? null,
            members,
        }];
    });
};
