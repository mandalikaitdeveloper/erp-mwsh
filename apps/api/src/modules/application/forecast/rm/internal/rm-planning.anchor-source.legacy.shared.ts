import { Prisma } from "@prisma/client";
import { BadRequestError } from "../../../../../lib/errors.js";
import {
    BOM_ELIGIBLE_FG_STATUSES,
    loadBomProjection,
    type BomFgProjectionEntry,
} from "../../recipe/recipe-bom.shared.js";
import {
    accumulateBomAllocation,
    bomDecimalToNumber,
    convertFgAllocation,
    createBomTotals,
    type BomLine,
    type BomProjectionMonth,
    type BomTotals,
} from "../../../../../lib/planning/recipe-bom.utils.js";
import { shiftMonth } from "../../internal/forecast.period.utils.js";
import type { ForecastSafetyContext } from "../../internal/forecast.safety-scope.shared.js";
import { loadOpeningFgStock, loadOperationalRmStock, loadQcFgLotStock } from "../../internal/forecast.stock.shared.js";
import {
    coverMemberNeed,
    convertSheets,
    fgStockEquivalentSheets,
    type FgStockEquivalentInput,
} from "../anchor-group/anchor-group.calc.utils.js";
import {
    loadValidAnchorGroups,
    type AnchorGroupContext,
    type AnchorGroupContextMember,
    type RmPlanningSourceAnchor,
} from "../anchor-group/anchor-group.read.shared.js";
import type { ForecastRmReadDb } from "./rm-forecast.db.shared.js";
import { fetchOpenPoQuantityMap, fetchProdevSupplyMap, prodevSupplyAdjustment } from "./rm-open-po.shared.js";
import {
    loadPairedFgStock,
    loadPairedFgStockPairs,
    recipeLineMultiplier,
    type RmPlanningSourcePairedStock,
} from "./rm-planning.paired-stock.shared.js";

/**
 * LEGACY (S3b-1 T10): the anchor-group source of the old RM key. Only the anchor group feature and its tests still import
 * it; T13 removes both. The item readers use `rm-planning.source.shared.ts`.
 */
const planningKey = (rmId: string, year: number, month: number): string => `${rmId}|${year}|${month}`;

const fetchPlanningOverrideMap = async (
    db: ForecastRmReadDb,
    rmIds: string[],
    periods: Array<{ month: number; year: number }>,
): Promise<Map<string, number>> => {
    if (rmIds.length === 0 || periods.length === 0) return new Map();
    const rows = await db.rMNeedOverride.findMany({
        where: { rm_id: { in: rmIds }, OR: periods.map((period) => ({ year: period.year, month: period.month })) },
        select: { rm_id: true, year: true, month: true, quantity: true },
    });
    return new Map(rows.flatMap((row) => (row.rm_id === null ? [] : [[planningKey(row.rm_id, row.year, row.month), Number(row.quantity)] as const])));
};

export type PlanningSourceOptions = {
    ignoreOverrides?: boolean;
    /**
     * The safety context of the caller's request, loaded on the first call and shared by every batch and every BOM call
     * (percentage-settings N5). Absent, each `loadBomProjection` call reads the settings itself.
     */
    safetyContext?: () => Promise<ForecastSafetyContext>;
    /** Recommendation Sementara: the BOM reads Forecast FG Sementara (no Toko and Gudang, Top 6 safety boost). */
    temporaryView?: boolean;
};

export type RmPlanningSourcePeriod ={ month: number; year: number; horizon: number };

export type RmPlanningSourceEntry = {
    /** Per-month material demand (Decimal, floored per recipe line, then summed). */
    monthly: Prisma.Decimal[];
    /** Material safety stock derived from the FG actual-sales safety. */
    safety: Prisma.Decimal;
    /** Present only for an RM of a valid anchor group. */
    anchor?: RmPlanningSourceAnchor;
    /** Present only where paired-fg-stock PS1 applies; never with `anchor` (PS2). */
    pairedFgStock?: RmPlanningSourcePairedStock;
};

type GroupedRecipeLine = { fg_id: string; rm_id: string; lines: BomLine[] };

const ZERO = new Prisma.Decimal(0);

/**
 * Active-mode material demand: derive RM need from FG production requirements
 * using the same Recipes projection/allocation/conversion semantics. Never
 * recomputes FG allocation or Safety — reuses `loadBomProjection` and the
 * recipe conversion helpers.
 *
 * Anchor groups (BR7, BR9): `rmIds` expands with every RM of each valid group that one of
 * them belongs to. The recipe anchor line of a member FG is dropped, and the anchor need
 * comes from the uncovered member need instead (BR8). The result holds only the requested RM.
 */
export const loadRmPlanningSource = async (
    db: ForecastRmReadDb,
    rmIds: string[],
    period: RmPlanningSourcePeriod,
    outletSafetyStock?: ReadonlyMap<string, number>,
    options: PlanningSourceOptions = {},
): Promise<Map<string, RmPlanningSourceEntry>> => {
    const result = new Map<string, RmPlanningSourceEntry>();
    if (rmIds.length === 0) return result;

    const [anchorGroups, pairs] = await Promise.all([
        loadValidAnchorGroups(db, rmIds),
        loadPairedFgStockPairs(db, rmIds),
    ]);
    const memberAnchorLines = new Set(
        anchorGroups.flatMap((group) => group.members.map((member) => `${member.fg_id}|${group.anchorRmId}`)),
    );
    const loadIds = [...new Set([
        ...rmIds,
        ...anchorGroups.flatMap((group) => [group.anchorRmId, ...group.members.map((member) => member.rm_id)]),
    ])];

    const storedItems = await db.fGRecipeItem.findMany({
        where: {
            rm_id: { in: loadIds },
            recipe: {
                fg: {
                    deleted_at: null,
                    status: { in: [...BOM_ELIGIBLE_FG_STATUSES] },
                },
            },
        },
        select: { fg_id: true, rm_id: true, quantity: true, use_size_calc: true },
    });
    const recipeItems = storedItems.filter((item) => !memberAnchorLines.has(`${item.fg_id}|${item.rm_id}`));
    if (recipeItems.length === 0 && anchorGroups.length === 0 && pairs.size === 0) return result;

    const groups = new Map<string, GroupedRecipeLine>();
    for (const item of recipeItems) {
        const groupKey = `${item.fg_id}|${item.rm_id}`;
        const group =
            groups.get(groupKey) ?? { fg_id: item.fg_id, rm_id: item.rm_id, lines: [] };
        group.lines.push({
            quantity: item.quantity.toString(),
            use_size_calc: item.use_size_calc,
        });
        groups.set(groupKey, group);
    }

    const readHorizon = Math.max(period.horizon, 2);
    const fgIds = [...new Set(recipeItems.map((item) => item.fg_id))];
    // BR7: member FG use the gross forecast; their FG stock moves to the member Stok RM (BR8), so it counts once.
    const memberByFg = new Map(anchorGroups.flatMap((group) => group.members.map((member) => [member.fg_id, { group, member }] as const)));
    const safetyContext = fgIds.length > 0 ? await options.safetyContext?.() : undefined;
    const projection = await loadBomProjection(db, fgIds, {
        start_month: period.month,
        start_year: period.year,
        horizon: readHorizon,
    }, outletSafetyStock, new Set(memberByFg.keys()), new Set([...pairs.values()].map((pair) => pair.fgId)), safetyContext, options.temporaryView === true);
    // BR14: member safety comes from the group percentage.
    for (const [fgId, entry] of projection) {
        const owner = memberByFg.get(fgId);
        if (!owner) continue;
        const horizon = memberCoverHorizon(owner.member, owner.group, period.horizon);
        const safety = guardGroup(owner.group, () => memberFgSafety(entry.projection.forecast, horizon, owner.group.safetyPercentage));
        projection.set(fgId, {
            ...entry,
            projection: { ...entry.projection, safety_stock: { available: true, value: safety } },
        });
    }

    const monthlyPeriods = Array.from({ length: readHorizon }, (_, index) =>
        shiftMonth(period.year, period.month, index),
    );
    const totalsByRm = new Map<string, BomTotals>();

    for (const group of groups.values()) {
        const entry: BomFgProjectionEntry | undefined = projection.get(group.fg_id);
        if (!entry) continue;
        // PS4: only the paired line of a PS1 FG reads the gross forecast; the safety line stays shared (PS4a).
        const grossForecast = pairs.get(group.rm_id)?.fgId === group.fg_id ? entry.grossForecast : undefined;
        const lineProjection = grossForecast ? { ...entry.projection, forecast: grossForecast } : entry.projection;
        const allocation = convertFgAllocation(group.lines, lineProjection, entry.size);
        const totals = totalsByRm.get(group.rm_id) ?? createBomTotals([], monthlyPeriods);
        accumulateBomAllocation(totals, group.fg_id, allocation);
        totalsByRm.set(group.rm_id, totals);
    }

    for (const [rmId, totals] of totalsByRm) {
        result.set(rmId, {
            monthly: totals.monthly.map((month) => month.known),
            safety: totals.safety_stock.known,
        });
    }

    if (anchorGroups.length > 0) {
        await applyAnchorGroups(db, result, anchorGroups, groups, projection, period, monthlyPeriods, options.ignoreOverrides === true);
    }

    if (pairs.size > 0) {
        const pairedStock = await loadPairedFgStock(db, pairs, period, (rmId, fgId) =>
            recipeLineMultiplier(groups.get(`${fgId}|${rmId}`)?.lines ?? [], projection.get(fgId)?.size ?? null));
        for (const [rmId, stock] of pairedStock) {
            const entry = result.get(rmId) ?? { monthly: monthlyPeriods.map(() => ZERO), safety: ZERO };
            entry.pairedFgStock = stock;
            result.set(rmId, entry);
        }
    }

    for (const rmId of [...result.keys()]) {
        if (!rmIds.includes(rmId)) result.delete(rmId);
    }
    return result;
};

/** Runs a guarded computation and names the group in an overflow message, so a planning admin can find it (BR12). */
const guardGroup = <T>(group: AnchorGroupContext, compute: () => T): T => {
    try {
        return compute();
    } catch (error) {
        if (error instanceof BadRequestError) throw new BadRequestError(`Grup anchor ${group.name}: ${error.message}`);
        throw error;
    }
};

/**
 * Effective horizon of a member, as the mapper computes it, capped by the anchor horizon: the anchor
 * sums its need and safety over its own horizon, so a longer member horizon must not inflate it.
 */
const memberOwnHorizon = (member: AnchorGroupContextMember, viewHorizon: number): number =>
    Math.min(member.horizon ?? viewHorizon, Math.max(viewHorizon, 1));

const memberCoverHorizon = (member: AnchorGroupContextMember, group: AnchorGroupContext, viewHorizon: number): number =>
    Math.min(memberOwnHorizon(member, viewHorizon), Math.min(group.anchorHorizon ?? viewHorizon, Math.max(viewHorizon, 1)));

/** BR14: round(mean gross FG forecast over the horizon × percentage ÷ 100), in FG pcs. */
const memberFgSafety = (forecast: BomProjectionMonth[], horizon: number, percentage: Prisma.Decimal): number => {
    const months = forecast.slice(0, horizon);
    if (months.length === 0) return 0;
    const total = months.reduce((sum, month) => sum.add(month.amount.available ? month.amount.value : 0), ZERO);
    return bomDecimalToNumber(total.div(months.length).mul(percentage).div(100).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP));
};

const convertGroupSheets =(sheets: Prisma.Decimal, group: AnchorGroupContext) =>
    guardGroup(group, () => convertSheets(sheets, group));

/**
 * One batched read for every group: member stock, total open PO, FG opening stock, and member
 * overrides. The anchor entry is rebuilt from the uncovered member need plus the recipe need
 * of the FG that are not members (BR8, BR9). A member override changes the anchor need; an anchor
 * override is applied later, on the anchor only (BR10).
 */
const applyAnchorGroups = async (
    db: ForecastRmReadDb,
    result: Map<string, RmPlanningSourceEntry>,
    anchorGroups: AnchorGroupContext[],
    recipeGroups: Map<string, GroupedRecipeLine>,
    projection: Map<string, BomFgProjectionEntry>,
    period: RmPlanningSourcePeriod,
    monthlyPeriods: Array<{ month: number; year: number }>,
    ignoreOverrides: boolean,
): Promise<void> => {
    const memberRmIds = anchorGroups.flatMap((group) => group.members.map((member) => member.rm_id));
    const memberFgIds = anchorGroups.flatMap((group) => group.members.map((member) => member.fg_id));
    const anchorRmIds = anchorGroups.map((group) => group.anchorRmId);
    const [stockByRm, openPoByRm, prodevSupplyByRm, fgStockByFg, overrideMap, qcFgByRm] = await Promise.all([
        loadOperationalRmStock(db, anchorRmIds, period.month, period.year),
        fetchOpenPoQuantityMap(db, memberRmIds),
        // BR8, BR16: the member coverage uses the same supply as the General recommendation.
        fetchProdevSupplyMap(db, memberRmIds),
        loadOpeningFgStock(db, memberFgIds, period.month, period.year),
        ignoreOverrides ? Promise.resolve(new Map<string, number>()) : fetchPlanningOverrideMap(db, memberRmIds, monthlyPeriods),
        // README handover-to-fg BR11: member RM in QC that becomes FG (kind FG) counts like the FG.
        loadQcFgLotStock(db, memberRmIds, period.month, period.year),
    ]);

    for (const group of anchorGroups) {
        const sheetsMonthly = monthlyPeriods.map(() => ZERO);
        let safetySheets = ZERO;
        const equivalents: FgStockEquivalentInput[] = [];

        for (const member of group.members) {
            const own = result.get(member.rm_id);
            // BR12: the source need is sent as `source_need` even when an override replaces it, so guard it first.
            guardGroup(group, () => own?.monthly.forEach((value) => bomDecimalToNumber(value)));
            const monthly = monthlyPeriods.map((month, index) => {
                const override = overrideMap.get(planningKey(member.rm_id, month.year, month.month));
                return override !== undefined ? new Prisma.Decimal(override) : own?.monthly[index] ?? ZERO;
            });
            const safety = own?.safety ?? ZERO;
            // BR12: the member need is converted to a number later, so it needs its own magnitude guard.
            guardGroup(group, () => {
                monthly.forEach((value) => bomDecimalToNumber(value));
                bomDecimalToNumber(safety);
            });
            const horizon = memberCoverHorizon(member, group, period.horizon);
            const fgStock = fgStockByFg.get(member.fg_id) ?? 0;
            const size = projection.get(member.fg_id)?.size ?? null;
            const lines = recipeGroups.get(`${member.fg_id}|${member.rm_id}`)?.lines ?? [];
            const lineMultiplier = recipeLineMultiplier(lines, size);
            // BR8: member stock = paired FG stock × recipe multiplier only. Cut pieces arrive as FG stock,
            // so the member RM stock is not counted. It counts once everywhere.
            const memberStock = new Prisma.Decimal(fgStock).mul(lineMultiplier);
            // README handover-to-fg BR11: member RM in QC of kind FG is FG-to-be, so a handover does not
            // change the cover. It joins the cover order and the coverage, shown apart as "Di QC".
            const memberInQc = new Prisma.Decimal(qcFgByRm.get(member.rm_id) ?? 0).mul(lineMultiplier);
            const stock = guardGroup(group, () => bomDecimalToNumber(memberStock));
            const memberOpenPo = openPoByRm.get(member.rm_id) ?? 0;
            const prodev = prodevSupplyAdjustment(
                prodevSupplyByRm.get(member.rm_id),
                period,
                period.horizon,
                memberStock.add(memberInQc).add(memberOpenPo),
            );
            const covered = coverMemberNeed({
                monthlyNeed: monthly,
                safety,
                available: memberStock.add(memberInQc).add(memberOpenPo).add(prodev.adjustment),
                horizon,
                yieldPerUnit: member.yieldPerUnit,
            });
            covered.sheetsMonthly.forEach((sheets, index) => { sheetsMonthly[index] = sheetsMonthly[index]!.add(sheets); });
            safetySheets = safetySheets.add(covered.safetySheets);
            // BR8: member coverage = member stock ÷ mean member effective need over the member's own
            // effective horizon (the row shows that horizon); null when the mean is 0. The anchor cap
            // above applies to the cover order only (audit review F4).
            const horizonNeed = monthly.slice(0, memberOwnHorizon(member, period.horizon));
            const meanNeed = horizonNeed.length === 0 ? ZERO : horizonNeed.reduce((total, value) => total.add(value), ZERO).div(horizonNeed.length);
            const coverageMonths = meanNeed.lte(0) ? null : guardGroup(group, () => bomDecimalToNumber(memberStock.add(memberInQc).div(meanNeed).toDecimalPlaces(2)));

            equivalents.push({ fgStock: new Prisma.Decimal(fgStock), lineMultiplier, yieldPerUnit: member.yieldPerUnit });

            // C14: a member whose FG is not eligible has no demand entry; it still belongs to the group, so it gets a zero entry.
            const memberEntry = result.get(member.rm_id)
                ?? { monthly: monthlyPeriods.map(() => ZERO), safety: ZERO };
            result.set(member.rm_id, memberEntry);
            memberEntry.anchor = {
                role: "MEMBER",
                groupId: group.id,
                groupName: group.name,
                sheets: covered.sheetsMonthly.map((value) => convertGroupSheets(value, group).sheets),
                packs: covered.sheetsMonthly.map((value) => convertGroupSheets(value, group).packs),
                sheetsExact: covered.sheetsMonthly.map((value) => value.toNumber()),
                packsExact: covered.sheetsMonthly.map((value) => value.div(group.unitsPerPack).toNumber()),
                pairedFgStock: fgStock,
                stock,
                inQc: guardGroup(group, () => bomDecimalToNumber(memberInQc.toDecimalPlaces(2))),
                coverageMonths,
                uncovered: covered.uncoveredMonthly.map((value) => guardGroup(group, () => bomDecimalToNumber(value))),
                minimumOrderPacks: null,
                minimumOrderStockQuantity: null,
                yieldPerUnit: guardGroup(group, () => bomDecimalToNumber(member.yieldPerUnit)),
            };
        }

        const own = result.get(group.anchorRmId);
        const converted = sheetsMonthly.map((sheets) => convertGroupSheets(sheets, group));
        // BR12: guard the safety sheets, packs, and stock unit like every month.
        convertGroupSheets(safetySheets, group);
        // Audit #14, review F5: the stock-unit need comes from the unrounded sheets. Months round to 2
        // for display; totals sum `monthlyExact` and round once.
        const monthlyExact = sheetsMonthly.map((sheets, index) => sheets.mul(group.stockPerAnchorUnit).add(own?.monthly[index] ?? ZERO));
        const monthly = monthlyExact.map((value) => value.toDecimalPlaces(2));
        const safety = safetySheets.mul(group.stockPerAnchorUnit).add(own?.safety ?? ZERO).toDecimalPlaces(2);
        // The sums with the non-member need, the FG stock equivalent, and the coverage are not converted above.
        guardGroup(group, () => {
            monthly.forEach((value) => bomDecimalToNumber(value));
            bomDecimalToNumber(safety);
        });
        const pairedFgStock = guardGroup(group, () => bomDecimalToNumber(fgStockEquivalentSheets(equivalents)));
        result.set(group.anchorRmId, {
            monthly,
            safety,
            anchor: {
                role: "ANCHOR",
                groupId: group.id,
                groupName: group.name,
                sheets: converted.map((value) => value.sheets),
                packs: converted.map((value) => value.packs),
                sheetsExact: sheetsMonthly.map((value) => value.toNumber()),
                packsExact: sheetsMonthly.map((value) => value.div(group.unitsPerPack).toNumber()),
                monthlyExact: monthlyExact.map((value) => value.toNumber()),
                pairedFgStock: new Prisma.Decimal(pairedFgStock).toDecimalPlaces(2).toNumber(),
                // BR9: anchor stock is the anchor RM stock only; the member FG stock reached it through the uncovered need.
                stock: stockByRm.get(group.anchorRmId) ?? 0,
                // Computed on read from the anchor effective need (overrides, non-member need, horizon).
                coverageMonths: null,
                uncovered: [],
                minimumOrderPacks: group.minimumOrderPacks,
                stockPerPack: guardGroup(group, () => bomDecimalToNumber(
                    group.stockPerAnchorUnit.mul(group.unitsPerPack).toDecimalPlaces(9),
                )),
                // BR17: packs × units per pack × stock per sheet, in the stock unit, rounded to 2.
                minimumOrderStockQuantity: group.minimumOrderPacks === null
                    ? null
                    : guardGroup(group, () => bomDecimalToNumber(
                        new Prisma.Decimal(group.minimumOrderPacks!).mul(group.unitsPerPack).mul(group.stockPerAnchorUnit).toDecimalPlaces(2),
                    )),
            },
        });
    }
};
