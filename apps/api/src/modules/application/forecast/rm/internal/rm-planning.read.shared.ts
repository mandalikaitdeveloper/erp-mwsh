import { Prisma } from "@prisma/client";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import type { PurchaseOrderCategoryDTO } from "@erp/shared/enums";
import { calculatePlanning } from "./rm-planning.utils.js";
import type { ForecastRmReadDb } from "./rm-forecast.db.shared.js";
import { prodevSupplyAdjustment, type ProdevItemSupply } from "./rm-open-po.shared.js";

export type PlanningPeriod = { month: number; year: number };
export type RmPlanningMode = "FG_BOM" | "RM_ENGINE";
export type RmPlanningWorkOrderInfo = { id: number };

/** Key of a planning row: `item_id|year|month` (BR3). */
export const planningKey = (itemId: string, year: number, month: number): string =>
    `${itemId}|${year}|${month}`;

const periodFilter = (itemIds: string[], periods: PlanningPeriod[]) => ({
    item_id: { in: itemIds },
    OR: periods.map((period) => ({ year: period.year, month: period.month })),
});

/** Effective planning overrides of items, keyed `item_id|year|month`. Old RM rows have no `item_id`, so they never match. */
export const fetchPlanningOverrideMap = async (
    db: Pick<ForecastRmReadDb, "rMNeedOverride">,
    itemIds: string[],
    periods: PlanningPeriod[],
): Promise<Map<string, number>> => {
    if (itemIds.length === 0 || periods.length === 0) return new Map();
    const rows = await db.rMNeedOverride.findMany({
        where: periodFilter(itemIds, periods),
        select: { item_id: true, year: true, month: true, quantity: true },
    });
    return new Map(
        rows.flatMap((row) => (row.item_id === null ? [] : [[planningKey(row.item_id, row.year, row.month), Number(row.quantity)] as const])),
    );
};

/** Keys locked by the existing RM lifecycle: only FINALIZED item rows lock a month. */
export const fetchPlanningFinalizedKeys = async (
    db: Pick<ForecastRmReadDb, "rMForecast">,
    itemIds: string[],
    periods: PlanningPeriod[],
): Promise<Set<string>> => {
    if (itemIds.length === 0 || periods.length === 0) return new Set();
    const rows = await db.rMForecast.findMany({
        where: { ...periodFilter(itemIds, periods), status: "FINALIZED" },
        select: { item_id: true, year: true, month: true },
    });
    return new Set(rows.flatMap((row) => (row.item_id === null ? [] : [planningKey(row.item_id, row.year, row.month)])));
};

export type ApplyRmPlanningContext = {
    item: { id: string };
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
    /** Prodev reservation and finished supply of this item (BR13); absent without a Prodev Work Order. */
    prodevSupply?: ProdevItemSupply;
};

/**
 * Attach the planning overlay to an item response and align the top-level planning summary fields with the effective
 * values. The supply of an item = live stock + Open PO − the Prodev reservation + the finished Prodev supply, never below
 * 0 (S9a BR13). The anchor group rounding is gone (BR12): every item uses the regular `calculatePlanning`.
 */
export const applyRmPlanning = (
    response: ResponseForecastRmDTO,
    ctx: ApplyRmPlanningContext,
): void => {
    const effectiveHorizon = response.total_need_horizon_effective;
    const overrideArray = ctx.readMonths.map(
        (month) => ctx.overrides.get(planningKey(ctx.item.id, month.year, month.month)) ?? null,
    );
    const stock = response.current_stock;
    const openPo = response.open_po_quantity;
    const totalSafety = ctx.sourceSafety;
    // BR13: supply = stock + Open PO − Prodev reservation + finished Prodev supply; `base + adjustment` is never below 0.
    const prodev = prodevSupplyAdjustment(
        ctx.prodevSupply,
        ctx.readMonths[0] ?? ctx.monthsWindow[0] ?? { month: 1, year: 1970 },
        effectiveHorizon,
        new Prisma.Decimal(stock).add(openPo),
    );
    const covering = new Prisma.Decimal(openPo).add(prodev.adjustment).toNumber();
    const calc = calculatePlanning(ctx.sourceMonthly, overrideArray, effectiveHorizon, totalSafety, stock, covering);
    const recommendation = calc.recommendation;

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
            locked: ctx.locked.has(planningKey(ctx.item.id, month.year, month.month)),
        })),
        safety_stock: ctx.sourceSafety,
        total_need: calc.totalNeed,
        total_need_two_months: calc.twoMonths,
        recommendation_quantity: recommendation,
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
