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
    type BomTotals,
} from "../../recipe/recipe-bom.utils.js";
import { shiftMonth } from "../../internal/forecast.period.utils.js";
import { loadOpeningFgStock, loadOperationalRmStock } from "../../internal/forecast.stock.shared.js";
import {
    anchorCoverageMonths,
    coverMemberNeed,
    convertSheets,
    fgStockEquivalentSheets,
    type FgStockEquivalentInput,
} from "../anchor-group/anchor-group.calc.utils.js";
import {
    loadValidAnchorGroups,
    type AnchorGroupContext,
    type RmPlanningSourceAnchor,
} from "../anchor-group/anchor-group.read.shared.js";
import type { ForecastRmReadDb } from "./rm-forecast.db.shared.js";
import { fetchOpenPoQuantityMap } from "./rm-open-po.shared.js";
import { fetchPlanningOverrideMap, planningKey } from "./rm-planning.read.shared.js";

export type PlanningSourceOptions = { ignoreOverrides?: boolean };

export type RmPlanningSourcePeriod ={ month: number; year: number; horizon: number };

export type RmPlanningSourceEntry = {
    /** Per-month material demand (Decimal, floored per recipe line, then summed). */
    monthly: Prisma.Decimal[];
    /** Material safety stock derived from the FG actual-sales safety. */
    safety: Prisma.Decimal;
    outletSafety: Prisma.Decimal;
    /** Present only for an RM of a valid anchor group. */
    anchor?: RmPlanningSourceAnchor;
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

    const anchorGroups = await loadValidAnchorGroups(db, rmIds);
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
    if (recipeItems.length === 0 && anchorGroups.length === 0) return result;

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
    const projection = await loadBomProjection(db, fgIds, {
        start_month: period.month,
        start_year: period.year,
        horizon: readHorizon,
    }, outletSafetyStock);

    const monthlyPeriods = Array.from({ length: readHorizon }, (_, index) =>
        shiftMonth(period.year, period.month, index),
    );
    const totalsByRm = new Map<string, BomTotals>();

    for (const group of groups.values()) {
        const entry: BomFgProjectionEntry | undefined = projection.get(group.fg_id);
        if (!entry) continue;
        const allocation = convertFgAllocation(group.lines, entry.projection, entry.size);
        const totals = totalsByRm.get(group.rm_id) ?? createBomTotals([], monthlyPeriods);
        accumulateBomAllocation(totals, group.fg_id, allocation);
        totalsByRm.set(group.rm_id, totals);
    }

    for (const [rmId, totals] of totalsByRm) {
        result.set(rmId, {
            monthly: totals.monthly.map((month) => month.known),
            safety: totals.safety_stock.known,
            outletSafety: totals.safety_stock_outlet.known,
        });
    }

    if (anchorGroups.length > 0) {
        await applyAnchorGroups(db, result, anchorGroups, groups, projection, period, monthlyPeriods, options.ignoreOverrides === true);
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

const convertGroupSheets = (sheets: Prisma.Decimal, group: AnchorGroupContext) =>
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
    const [stockByRm, openPoByRm, fgStockByFg, overrideMap] = await Promise.all([
        loadOperationalRmStock(db, [...memberRmIds, ...anchorRmIds], period.month, period.year),
        fetchOpenPoQuantityMap(db, memberRmIds),
        loadOpeningFgStock(db, memberFgIds, period.month, period.year),
        ignoreOverrides ? Promise.resolve(new Map<string, number>()) : fetchPlanningOverrideMap(db, memberRmIds, monthlyPeriods),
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
            const safety = (own?.safety ?? ZERO).add(own?.outletSafety ?? ZERO);
            // BR12: the member need is converted to a number later, so it needs its own magnitude guard.
            guardGroup(group, () => {
                monthly.forEach((value) => bomDecimalToNumber(value));
                bomDecimalToNumber(safety);
            });
            const horizon = Math.min(member.horizon ?? period.horizon, Math.max(period.horizon, 1));
            const covered = coverMemberNeed({
                monthlyNeed: monthly,
                safety,
                available: new Prisma.Decimal(stockByRm.get(member.rm_id) ?? 0).add(openPoByRm.get(member.rm_id) ?? 0),
                horizon,
                yieldPerUnit: member.yieldPerUnit,
            });
            covered.sheetsMonthly.forEach((sheets, index) => { sheetsMonthly[index] = sheetsMonthly[index]!.add(sheets); });
            safetySheets = safetySheets.add(covered.safetySheets);

            const fgStock = fgStockByFg.get(member.fg_id) ?? 0;
            const size = projection.get(member.fg_id)?.size ?? null;
            const lines = recipeGroups.get(`${member.fg_id}|${member.rm_id}`)?.lines ?? [];
            const lineMultiplier = lines.reduce(
                (total, line) => total.add(new Prisma.Decimal(line.quantity).mul(line.use_size_calc ? size ?? 0 : 1)),
                ZERO,
            );
            equivalents.push({ fgStock: new Prisma.Decimal(fgStock), lineMultiplier, yieldPerUnit: member.yieldPerUnit });

            // C14: a member whose FG is not eligible has no demand entry; it still belongs to the group, so it gets a zero entry.
            const memberEntry = result.get(member.rm_id)
                ?? { monthly: monthlyPeriods.map(() => ZERO), safety: ZERO, outletSafety: ZERO };
            result.set(member.rm_id, memberEntry);
            memberEntry.anchor = {
                role: "MEMBER",
                groupId: group.id,
                groupName: group.name,
                sheets: covered.sheetsMonthly.map((value) => convertGroupSheets(value, group).sheets),
                packs: covered.sheetsMonthly.map((value) => convertGroupSheets(value, group).packs),
                pairedFgStock: fgStock,
                coverageMonths: null,
                uncovered: covered.uncoveredMonthly.map((value) => guardGroup(group, () => bomDecimalToNumber(value))),
            };
        }

        const own = result.get(group.anchorRmId);
        const converted = sheetsMonthly.map((sheets) => convertGroupSheets(sheets, group));
        const convertedSafety = convertGroupSheets(safetySheets, group);
        const monthly = converted.map((value, index) => new Prisma.Decimal(value.stockUnit).add(own?.monthly[index] ?? ZERO));
        const safety = new Prisma.Decimal(convertedSafety.stockUnit).add(own?.safety ?? ZERO);
        // The sums with the non-member need, the FG stock equivalent, and the coverage are not converted above.
        guardGroup(group, () => {
            monthly.forEach((value) => bomDecimalToNumber(value));
            bomDecimalToNumber(safety);
        });
        const pairedFgStock = guardGroup(group, () => bomDecimalToNumber(fgStockEquivalentSheets(equivalents)));
        const coverageMonths = guardGroup(group, () => {
            const months = anchorCoverageMonths(
                new Prisma.Decimal(stockByRm.get(group.anchorRmId) ?? 0).div(group.stockPerAnchorUnit),
                sheetsMonthly,
            );
            return months === null ? null : bomDecimalToNumber(new Prisma.Decimal(months));
        });
        result.set(group.anchorRmId, {
            monthly,
            safety,
            outletSafety: own?.outletSafety ?? ZERO,
            anchor: {
                role: "ANCHOR",
                groupId: group.id,
                groupName: group.name,
                sheets: converted.map((value) => value.sheets),
                packs: converted.map((value) => value.packs),
                pairedFgStock: new Prisma.Decimal(pairedFgStock).toDecimalPlaces(2).toNumber(),
                coverageMonths,
                uncovered: [],
            },
        });
    }
};
