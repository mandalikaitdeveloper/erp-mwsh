import { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { NotFoundError } from "../../../../../lib/errors.js";
import { shiftMonth } from "../../internal/forecast.period.utils.js";
import { loadForecastSafetyContext } from "../../internal/forecast.safety-scope.shared.js";
import { loadOperationalRmStock } from "../../internal/forecast.stock.shared.js";
import { deriveBomSafetyMode, loadBomProjection, loadBomSafetyMode, BOM_ELIGIBLE_FG_STATUSES } from "../recipe-bom.shared.js";
import {
    accumulateBomAllocation,
    bomDecimalToNumber,
    bomPeriodToAmount,
    bomTotalsToWire,
    bomValueToAmount,
    convertFgAllocation,
    createBomTotals,
    type BomLine,
} from "../../../../../lib/planning/recipe-bom.utils.js";
import type { QueryRecipeMaterialDTO, ResponseRecipeMaterialDTO } from "./materials.schema.js";

const HISTORY_MONTHS = 4;

type MaterialDetailData = Omit<Extract<ResponseRecipeMaterialDTO, { commercial_access: true }>, "commercial_access">;

export const detail = async (
    rmSlug: string,
    query: QueryRecipeMaterialDTO,
): Promise<MaterialDetailData> => {
    query = { ...query, horizon: Math.max(4, query.horizon) };
    return prisma.$transaction(async (tx) => {
        const rm = await tx.rawMaterial.findFirst({
            where: { slug: rmSlug, deleted_at: null },
            select: {
                id: true,
                slug: true,
                barcode: true,
                name: true,
                unit: { select: { name: true } },
                raw_mat_category: { select: { name: true } },
                supplier_materials: {
                    where: { is_preferred: true },
                    orderBy: { id: "asc" },
                    take: 1,
                    select: { unit_price: true, currency: true, supplier: { select: { name: true, source: true } } },
                },
            },
        });
        if (!rm) throw new NotFoundError("RM tidak ditemukan");

        // Every eligible FG using this RM contributes, regardless of the list page
        // the user came from. Duplicate ingredient lines stay separate here and are
        // aggregated into one allocation row per FG.
        const usages = await tx.fGRecipeItem.findMany({
            where: {
                rm_id: rm.id,
                recipe: { fg: { deleted_at: null, status: { in: [...BOM_ELIGIBLE_FG_STATUSES] } } },
            },
            select: {
                fg_id: true,
                quantity: true,
                use_size_calc: true,
                recipe: { select: { fg: { select: { slug: true, code: true, name: true } } } },
            },
        });

        const linesByFg = new Map<string, BomLine[]>();
        const identityByFg = new Map<string, { slug: string; code: string; name: string }>();
        for (const usage of usages) {
            const lines = linesByFg.get(usage.fg_id) ?? [];
            lines.push({ quantity: usage.quantity.toString(), use_size_calc: usage.use_size_calc });
            linesByFg.set(usage.fg_id, lines);
            identityByFg.set(usage.fg_id, usage.recipe.fg);
        }
        const fgIds = [...linesByFg.keys()].sort((a, b) =>
            (identityByFg.get(a)?.code ?? "").localeCompare(identityByFg.get(b)?.code ?? ""));

        // N5: one settings read per request. With FG, the safety context carries it and the mode derives from it;
        // without FG, the detail still shows the mode, so it reads the settings alone.
        const safetyContext = fgIds.length > 0
            ? await loadForecastSafetyContext(tx, { year: query.start_year, month: query.start_month })
            : undefined;
        const projection = await loadBomProjection(tx, fgIds, query, undefined, undefined, undefined, safetyContext);
        const safetyMode = safetyContext ? deriveBomSafetyMode(safetyContext) : await loadBomSafetyMode(tx);

        // Legacy detail uses the selected month only; booking is unavailable in this domain.
        // Only GOOD outside QC warehouses is operational stock (ST-08).
        const stockTotal = await loadOperationalRmStock(tx, [rm.id], query.start_month, query.start_year);
        const stock = Math.max(0, stockTotal.get(rm.id) ?? 0);

        const historyPeriods = Array.from({ length: HISTORY_MONTHS }, (_, index) =>
            shiftMonth(query.start_year, query.start_month, index - HISTORY_MONTHS));
        const monthlyPeriods = Array.from({ length: query.horizon }, (_, index) =>
            shiftMonth(query.start_year, query.start_month, index));
        const totals = createBomTotals(historyPeriods, monthlyPeriods);

        const allocations = fgIds.flatMap((fgId) => {
            const entry = projection.get(fgId);
            const identity = identityByFg.get(fgId);
            if (!entry || !identity) return [];
            const allocation = convertFgAllocation(linesByFg.get(fgId) ?? [], entry.projection, entry.size);
            accumulateBomAllocation(totals, fgId, allocation);
            return [{
                fg_slug: identity.slug,
                fg_code: identity.code,
                fg_name: identity.name,
                history: allocation.history.map((period) => ({
                    month: period.month, year: period.year, amount: bomPeriodToAmount(period),
                })),
                monthly: allocation.monthly.map((period) => ({
                    month: period.month, year: period.year, amount: bomPeriodToAmount(period),
                })),
                safety_stock: bomValueToAmount(allocation.safety_stock),
            }];
        });

        const requirementSum = totals.monthly.reduce((acc, period) => acc.add(period.known), totals.safety_stock.known);
        const totalRequirement = bomDecimalToNumber(requirementSum);
        const preferred = rm.supplier_materials[0];

        return {
            material: {
                slug: rm.slug,
                barcode: rm.barcode,
                name: rm.name,
                unit: rm.unit?.name ?? null,
            },
            period: query,
            stock,
            total_requirement: totalRequirement,
            stock_gap: new Prisma.Decimal(stock).sub(requirementSum).floor().toNumber(),
            complete: totals.monthly.every((period) => period.complete) && totals.safety_stock.complete,
            affected_fg_count: totals.fgIds.size,
            allocations,
            totals: bomTotalsToWire(totals),
            safety_source: safetyMode.source,
            safety_window_months: safetyMode.windowMonths,
            commercial: {
                supplier: preferred?.supplier.name ?? null,
                category: rm.raw_mat_category?.name ?? null,
                source: preferred?.supplier.source ?? null,
                price: preferred ? Number(preferred.unit_price) : null,
                currency: preferred?.currency ?? null,
            },
        };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
};
