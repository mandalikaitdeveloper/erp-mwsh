import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { ResponseRmPlanningDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import type { RmPlanningSourceAnchor } from "../anchor-group/anchor-group.read.shared.js";
import { Prisma } from "@prisma/client";
import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import type { PurchaseOrderCategoryDTO } from "@erp/shared/enums";
import { bomDecimalToNumber } from "../../../../../lib/planning/recipe-bom.utils.js";
import { anchorCoverageMonths, roundUpToWholeAnchorUnits, type WholeAnchorUnits } from "../anchor-group/anchor-group.calc.utils.js";
import { BadRequestError } from "../../../../../lib/errors.js";
import { calculateGroupPlanning, calculatePlanning } from "./rm-planning.utils.js";
import type { ForecastRmReadDb } from "./rm-forecast.db.shared.js";
import { prodevSupplyAdjustment, type ProdevRmSupply } from "./rm-open-po.shared.js";
import type { SelectedRM } from "./rm-forecast.types.shared.js";

export type PlanningPeriod = { month: number; year: number };
export type RmPlanningMode = "FG_BOM" | "RM_ENGINE";
export type RmPlanningWorkOrderInfo = { id: number };

export const planningKey = (rmId: string, year: number, month: number): string =>
    `${rmId}|${year}|${month}`;

const periodFilter = (rmIds: string[], periods: PlanningPeriod[]) => ({
    rm_id: { in: rmIds },
    OR: periods.map((period) => ({ year: period.year, month: period.month })),
});

/** Effective planning overrides, keyed `rm_id|year|month`. */
export const fetchPlanningOverrideMap = async (
    db: ForecastRmReadDb,
    rmIds: string[],
    periods: PlanningPeriod[],
): Promise<Map<string, number>> => {
    if (rmIds.length === 0 || periods.length === 0) return new Map();
    const rows = await db.rMNeedOverride.findMany({
        where: periodFilter(rmIds, periods),
        select: { rm_id: true, year: true, month: true, quantity: true },
    });
    return new Map(
        rows.map((row) => [planningKey(row.rm_id, row.year, row.month), Number(row.quantity)]),
    );
};

/** Keys locked by the existing RM lifecycle: only FINALIZED rows lock a month. */
export const fetchPlanningFinalizedKeys = async (
    db: ForecastRmReadDb,
    rmIds: string[],
    periods: PlanningPeriod[],
): Promise<Set<string>> => {
    if (rmIds.length === 0 || periods.length === 0) return new Set();
    const rows = await db.rMForecast.findMany({
        where: { ...periodFilter(rmIds, periods), status: "FINALIZED" },
        select: { rm_id: true, year: true, month: true },
    });
    return new Set(rows.map((row) => planningKey(row.rm_id, row.year, row.month)));
};

export type ApplyRmPlanningContext = {
    rm: SelectedRM;
    /** Display window (drives the response monthly array). */
    monthsWindow: PlanningPeriod[];
    /** Read window (`>= monthsWindow`, supplies the two-month comparison). */
    readMonths: PlanningPeriod[];
    sourceMonthly: number[];
    sourceSafety: number;
    overrides: Map<string, number>;
    locked: Set<string>;
    workOrder: RmPlanningWorkOrderInfo | null;
    /** Recommendation hide for the anchor period; independent of the Work Order. */
    hiddenAt: Date | null;
    mode: RmPlanningMode;
    group: RmPlanningGroupDTO | null;
    supplierPriorityValid: boolean;
    purchaseCategory: PurchaseOrderCategoryDTO | null;
    /** Anchor group figures from the planning source; present only for an RM of a valid group. */
    anchor?: RmPlanningSourceAnchor;
    /** RM in QC warehouses for the read month (README handover-to-fg BR9). */
    inQc?: number;
    /** Prodev reservation and finished supply of this RM (BR8, BR16); absent without a Prodev Work Order. */
    prodevSupply?: ProdevRmSupply;
};

/**
 * Anchor coverage on read (audit #4): anchor stock ÷ mean effective need over the effective horizon,
 * in the stock unit. The effective need already holds the non-member need and any anchor override.
 */
const withAnchorCoverage = (
    anchor: RmPlanningSourceAnchor,
    effective: number[],
    horizon: number,
    stock: number,
): RmPlanningSourceAnchor => {
    if (anchor.role !== "ANCHOR") return anchor;
    const months = anchorCoverageMonths(
        new Prisma.Decimal(stock),
        effective.slice(0, Math.max(horizon, 1)).map((value) => new Prisma.Decimal(value)),
    );
    if (months === null) return { ...anchor, coverageMonths: null };
    return withGroupName(anchor, () => ({ ...anchor, coverageMonths: bomDecimalToNumber(new Prisma.Decimal(months)) }));
};

/** BR12: name the group in a magnitude error, so a planning admin can find it. */
const withGroupName = <T>(anchor: RmPlanningSourceAnchor, compute: () => T): T => {
    try {
        return compute();
    } catch (error) {
        if (error instanceof BadRequestError) throw new BadRequestError(`Grup anchor ${anchor.groupName}: ${error.message}`);
        throw error;
    }
};

/** BR19: whole anchor units of a member recommendation. Null on the anchor row and on a member without a yield. */
const memberWholeUnits = (anchor: RmPlanningSourceAnchor | undefined, base: number): WholeAnchorUnits | null => {
    if (anchor?.role !== "MEMBER" || !anchor.yieldPerUnit) return null;
    const yieldPerUnit = anchor.yieldPerUnit;
    return withGroupName(anchor, () => roundUpToWholeAnchorUnits(new Prisma.Decimal(base), new Prisma.Decimal(yieldPerUnit)));
};

export const toAnchorRow = (
    anchor: RmPlanningSourceAnchor,
    ctx: ApplyRmPlanningContext,
    horizon: number,
    /** BR19: the member Base and its whole anchor units; null on the anchor row. */
    whole: { base: number; units: WholeAnchorUnits } | null = null,
): NonNullable<ResponseRmPlanningDTO["anchor"]> => {
    // BR12: sum as Decimal and guard the magnitude at the response boundary.
    const sum = (values: number[]) => bomDecimalToNumber(
        values.slice(0, horizon).reduce((total, value) => total.add(value), new Prisma.Decimal(0)).toDecimalPlaces(2),
    );
    return {
        role: anchor.role,
        group_id: anchor.groupId,
        group_name: anchor.groupName,
        sheets: sum(anchor.sheetsExact ?? anchor.sheets),
        packs: sum(anchor.packsExact ?? anchor.packs),
        paired_fg_stock: anchor.pairedFgStock,
        coverage_months: anchor.coverageMonths,
        // BR10: an anchor override replaces the anchor need only.
        anchor_overridden: anchor.role === "ANCHOR"
            && ctx.readMonths.some((month) => ctx.overrides.has(planningKey(ctx.rm.id, month.year, month.month))),
        minimum_order_packs: anchor.minimumOrderPacks,
        minimum_order_stock_quantity: anchor.minimumOrderStockQuantity,
        stock_per_pack: anchor.stockPerPack ?? null,
        yield_per_anchor_unit: anchor.yieldPerUnit ?? null,
        base_recommendation_quantity: whole?.base ?? null,
        recommendation_sheets: whole?.units.sheets ?? null,
    };
};

/**
 * Attach the planning overlay to a regular-RM response and align the top-level
 * planning summary fields with the effective values. Engine monthly rows are
 * overridden only in active (FG_BOM) mode.
 */
export const applyRmPlanning = (
    response: ResponseForecastRmDTO,
    ctx: ApplyRmPlanningContext,
): void => {
    const effectiveHorizon = response.total_need_horizon_effective;
    const overrideArray = ctx.readMonths.map(
        (month) => ctx.overrides.get(planningKey(ctx.rm.id, month.year, month.month)) ?? null,
    );
    // BR8: a member row shows and uses the paired FG stock × multiplier; the anchor row keeps its RM stock (BR9).
    const stock = ctx.anchor?.stock ?? response.current_stock;
    if (ctx.anchor) response.current_stock = stock;
    // README handover-to-fg BR9–BR11: "Di QC" lowers the recommendation like open PO. A member counts
    // its RM in QC of kind FG (FG units); every other row its RM in QC warehouses.
    const inQc = ctx.anchor?.role === "MEMBER" ? ctx.anchor.inQc ?? 0 : ctx.inQc ?? 0;
    response.in_qc_quantity = inQc;
    const openPo = response.open_po_quantity;
    // BR8, BR16: supply = stock + "Di QC" + Open PO − Prodev reservation + finished Prodev supply, never below 0.
    const prodev = prodevSupplyAdjustment(
        ctx.prodevSupply,
        ctx.readMonths[0] ?? ctx.monthsWindow[0] ?? { month: 1, year: 1970 },
        effectiveHorizon,
        new Prisma.Decimal(stock).add(openPo).add(inQc),
    );
    const covering = new Prisma.Decimal(openPo).add(inQc).add(prodev.adjustment).toNumber();
    // BR12: an RM of a valid group answers 400 when the safety of the response is above the BOM
    // magnitude. An RM outside a group is unchanged.
    if (ctx.anchor) bomDecimalToNumber(new Prisma.Decimal(ctx.sourceSafety));
    const totalSafety = ctx.sourceSafety;
    const calc = ctx.anchor
        ? calculateGroupPlanning(ctx.sourceMonthly, overrideArray, effectiveHorizon, totalSafety, stock, covering, ctx.anchor.monthlyExact)
        : calculatePlanning(ctx.sourceMonthly, overrideArray, effectiveHorizon, totalSafety, stock, covering);
    // BR19: a member recommends whole anchor units × yield, rounded up to 2 decimals; the anchor need above is not rounded (BR8, BR9).
    const wholeUnits = memberWholeUnits(ctx.anchor, calc.recommendation);
    const recommendation = wholeUnits?.final ?? calc.recommendation;

    response.planning = {
        source: ctx.mode,
        group: ctx.group,
        supplier_priority_valid: ctx.supplierPriorityValid,
        purchase_category: ctx.purchaseCategory,
        work_order_id: ctx.workOrder?.id ?? null,
        hidden_at: ctx.hiddenAt,
        effective_horizon: effectiveHorizon,
        monthly: ctx.monthsWindow.map((month, index) => ({
            month: month.month,
            year: month.year,
            source_need: ctx.sourceMonthly[index] ?? 0,
            override_need: overrideArray[index] ?? null,
            effective_need: calc.effective[index] ?? 0,
            locked: ctx.locked.has(planningKey(ctx.rm.id, month.year, month.month)),
        })),
        safety_stock: ctx.sourceSafety,
        total_need: calc.totalNeed,
        total_need_two_months: calc.twoMonths,
        recommendation_quantity: recommendation,
        ...(ctx.anchor ? { anchor: toAnchorRow(withAnchorCoverage(ctx.anchor, calc.effective, effectiveHorizon, stock), ctx, effectiveHorizon,
            wholeUnits && { base: calc.recommendation, units: wholeUnits }) } : {}),
    };

    response.total_need = calc.totalNeed;
    response.effective_safety_stock = totalSafety;
    response.net_stock = stock - totalSafety;
    response.available_stock = new Prisma.Decimal(response.net_stock).add(openPo).add(prodev.adjustment).toNumber();
    // H06: additive field, present only when an OPEN Projection holds part of the Open PO or the stock.
    if (prodev.reservation > 0) response.prodev_reservation = prodev.reservation;
    response.recommendation_quantity = recommendation;
    response.total_demand = response.total_forecast + totalSafety;
    if (ctx.mode === "RM_ENGINE") {
        let cumulative = new Prisma.Decimal(0);
        response.monthly_data = response.monthly_data.map(month => {
            cumulative = cumulative.add(month.final_forecast ?? month.base_forecast);
            return { ...month, need_buy: cumulative.gt(stock - totalSafety) };
        });
    }

    if (ctx.mode === "FG_BOM") {
        response.need_produce = calc.effective[0] ?? 0;
        let cumulativeNeed = new Prisma.Decimal(0);
        response.monthly_data = response.monthly_data.map((month, index) => {
            const effectiveNeed = calc.effective[index] ?? 0;
            cumulativeNeed = cumulativeNeed.plus(effectiveNeed);
            return {
                ...month,
                base_forecast: ctx.sourceMonthly[index] ?? 0,
                final_forecast: effectiveNeed,
                need_buy: cumulativeNeed.gt(new Prisma.Decimal(stock).minus(totalSafety)),
            };
        });
        response.total_forecast = response.monthly_data.reduce(
            (sum, month) => sum + (month.final_forecast ?? 0),
            0,
        );
        response.safety_stock = ctx.sourceSafety;
        response.total_demand = response.total_forecast + totalSafety;
    }
};
