import { Prisma } from "@prisma/client";
import { NotFoundError } from "../../../../../lib/errors.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../../types/index.js";
import type {
    QueryForecastRmDTO,
    ResponseForecastRmDTO,
} from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { ForecastRmReadDb } from "./rm-forecast.db.shared.js";
import {
    buildForecastRmResponse,
    buildSalesHistoryMap,
    type RMSafetyStockRow,
} from "./rm-forecast.mapper.utils.js";
import { monthDate, shiftMonth } from "../../internal/forecast.period.utils.js";
import {
    RM_SELECT,
    ZERO_SALES_HISTORY,
    ZERO_RECIPE_EXPLOSION,
    type ForecastRmPeriod,
    type SalesHistoryTuple,
    type SelectedRM,
    type RecipeExplosionRow,
} from "./rm-forecast.types.shared.js";

const DEFAULT_FORECAST_HORIZON = 4;

export const buildRMSearchWhere = (
    query: QueryForecastRmDTO,
): Prisma.RawMaterialWhereInput => ({
    deleted_at: null,
    is_others: false,
    ...(query.search && {
        OR: [
            { name: { contains: query.search, mode: "insensitive" as const } },
            {
                barcode: { startsWith: query.search, mode: "insensitive" as const },
            },
        ],
    }),
});

const fetchLeadTimeMap = async (
    db: ForecastRmReadDb,
    rmIds: string[],
): Promise<Map<string, number>> => {
    if (rmIds.length === 0) return new Map();
    const preferred = await db.supplierMaterial.findMany({
        where: { raw_material_id: { in: rmIds }, is_preferred: true },
    });
    const map = new Map<string, number>();
    for (const p of preferred) {
        if (p.lead_time != null) map.set(p.raw_material_id, p.lead_time);
    }
    return map;
};

const fetchRecipeExplosion = async (
    db: ForecastRmReadDb,
    rmIds: string[],
    anchorYear: number,
    anchorMonth: number,
    salesMonths: number,
    horizonMonths: number,
): Promise<Map<string, RecipeExplosionRow>> => {
    if (rmIds.length === 0) return new Map();

    const recipeItems = await db.fGRecipeItem.findMany({
        where: {
            rm_id: { in: rmIds },
            recipe: { fg: { deleted_at: null, is_others: false, status: "ACTIVE" } },
        },
        select: {
            rm_id: true,
            fg_id: true,
            quantity: true,
            use_size_calc: true,
            recipe: { select: { fg: { select: { size: { select: { size: true } } } } } },
        },
    });
    if (recipeItems.length === 0) return new Map();

    const fgIds = [...new Set(recipeItems.map((item) => item.fg_id))];
    const salesPeriods = Array.from({ length: salesMonths }, (_, i) =>
        shiftMonth(anchorYear, anchorMonth, -(i + 1)),
    );
    const issuanceRows = await db.fGIssuance.groupBy({
        by: ["fg_id", "year", "month"] as ["fg_id", "year", "month"],
        _sum: { qty: true },
        where: {
            fg_id: { in: fgIds },
            OR: salesPeriods.map((period) => ({ year: period.year, month: period.month })),
        },
    });
    const issuanceSumByFg = new Map<string, number>();
    for (const row of issuanceRows) {
        issuanceSumByFg.set(row.fg_id, (issuanceSumByFg.get(row.fg_id) ?? 0) + Number(row._sum.qty ?? 0));
    }
    const avgFgMonthly = new Map<string, number>();
    for (const fgId of fgIds) {
        avgFgMonthly.set(fgId, (issuanceSumByFg.get(fgId) ?? 0) / salesMonths);
    }

    const result = new Map<string, RecipeExplosionRow>();
    const sourceFgByRm = new Map<string, Set<string>>();
    for (const item of recipeItems) {
        const avgMonthly = avgFgMonthly.get(item.fg_id) ?? 0;
        const sizeMultiplier = item.use_size_calc ? (item.recipe.fg.size?.size ?? 1) : 1;
        const contribution = avgMonthly * Number(item.quantity) * sizeMultiplier * horizonMonths;

        const existing = result.get(item.rm_id) ?? { forecast_needed: 0, source_fg_count: 0 };
        existing.forecast_needed += contribution;
        result.set(item.rm_id, existing);

        const fgSet = sourceFgByRm.get(item.rm_id) ?? new Set<string>();
        fgSet.add(item.fg_id);
        sourceFgByRm.set(item.rm_id, fgSet);
    }
    for (const [rmId, fgSet] of sourceFgByRm) {
        result.get(rmId)!.source_fg_count = fgSet.size;
    }
    return result;
};

const fetchRmAvg4Sales = async (
    db: ForecastRmReadDb,
    rmIds: string[],
    anchorYear: number,
    anchorMonth: number,
): Promise<Map<string, number>> => {
    if (rmIds.length === 0) return new Map();
    const periods = Array.from({ length: 4 }, (_, i) => shiftMonth(anchorYear, anchorMonth, -(i + 1)));
    const rows = await db.rMIssuance.groupBy({
        by: ["rm_id", "year", "month"] as ["rm_id", "year", "month"],
        _sum: { qty: true },
        where: {
            rm_id: { in: rmIds },
            OR: periods.map((period) => ({ year: period.year, month: period.month })),
        },
    });
    const sumByRm = new Map<string, number>();
    for (const row of rows) {
        sumByRm.set(row.rm_id, (sumByRm.get(row.rm_id) ?? 0) + Number(row._sum.qty ?? 0));
    }
    const result = new Map<string, number>();
    for (const rmId of rmIds) {
        result.set(rmId, (sumByRm.get(rmId) ?? 0) / 4);
    }
    return result;
};

const fetchSalesHistory = async (
    db: ForecastRmReadDb,
    rmIds: string[],
    startYear: number,
    startMonth: number,
): Promise<Map<string, SalesHistoryTuple>> => {
    const periods: [ForecastRmPeriod, ForecastRmPeriod, ForecastRmPeriod] = [
        shiftMonth(startYear, startMonth, -3),
        shiftMonth(startYear, startMonth, -2),
        shiftMonth(startYear, startMonth, -1),
    ];
    if (rmIds.length === 0) return new Map();
    const rows = await db.rMIssuance.groupBy({
        by: ["rm_id", "year", "month"] as ["rm_id", "year", "month"],
        _sum: { qty: true },
        where: {
            rm_id: { in: rmIds },
            OR: periods.map((period) => ({
                year: period.year,
                month: period.month,
            })),
        },
    });
    return buildSalesHistoryMap(rmIds, periods, rows);
};

export const getForecastRm = async (
    db: ForecastRmReadDb,
    query: QueryForecastRmDTO,
): Promise<PaginatedResponse<ResponseForecastRmDTO, QueryForecastRmDTO>> => {
    const now = new Date();
    const anchorMonth =
        query.start_month !== undefined
            ? Number(query.start_month)
            : now.getUTCMonth() + 1;
    const anchorYear =
        query.start_year !== undefined
            ? Number(query.start_year)
            : now.getUTCFullYear();
    const horizon = Number(query.horizon ?? DEFAULT_FORECAST_HORIZON);
    const monthsWindow = Array.from({ length: horizon }, (_, i) =>
        shiftMonth(anchorYear, anchorMonth, i),
    );
    const { skip, take } = GetPagination(
        Number(query.page ?? 1),
        Number(query.take ?? 25),
    );
    const page = Number(query.page ?? 1);
    const rmWhere = buildRMSearchWhere(query);

    let rmIds: string[];
    let total: number;

    if (query.sortBy === "need_produce") {
        const forecastWhere: Prisma.RMForecastWhereInput = {
            year: anchorYear,
            month: anchorMonth,
            ...(query.status && { status: query.status }),
            rm: rmWhere,
        };
        total = await db.rMForecast.count({ where: forecastWhere });
        if (total === 0) return { items: [], total: 0, page, take, query };
        const forecastPage = await db.rMForecast.findMany({
            where: forecastWhere,
            skip,
            take,
            orderBy: [
                { need_produce: query.sortOrder ?? "asc" },
                { rm_id: "asc" },
            ],
            select: { rm_id: true },
        });
        rmIds = forecastPage.map((p) => p.rm_id);
    } else if (query.status) {
        const forecastWhere: Prisma.RMForecastWhereInput = {
            year: anchorYear,
            month: anchorMonth,
            status: query.status,
            rm: rmWhere,
        };
        total = await db.rMForecast.count({ where: forecastWhere });
        if (total === 0) return { items: [], total: 0, page, take, query };
        const forecastPage = await db.rMForecast.findMany({
            where: forecastWhere,
            skip,
            take,
            orderBy: { rm: { barcode: query.sortOrder ?? "asc" } },
            select: { rm_id: true },
        });
        rmIds = forecastPage.map((p) => p.rm_id);
    } else {
        total = await db.rawMaterial.count({ where: rmWhere });
        if (total === 0) return { items: [], total: 0, page, take, query };
        const rmPage = await db.rawMaterial.findMany({
            where: rmWhere,
            skip,
            take,
            orderBy: {
                [query.sortBy === "code" ? "barcode" : "updated_at"]:
                    query.sortOrder ?? "asc",
            },
            select: { id: true },
        });
        rmIds = rmPage.map((p) => p.id);
    }

    const rms = await db.rawMaterial.findMany({
        where: { id: { in: rmIds } },
        select: { ...RM_SELECT },
    });
    const rmById = new Map(rms.map((r) => [r.id, r]));
    const orderedRms = rmIds
        .map((id) => rmById.get(id))
        .filter((r): r is SelectedRM => r !== undefined);

    const windowPeriods = monthsWindow.map((m) => ({
        year: m.year,
        month: m.month,
    }));

    const [forecasts, safetyStocks, currentStockRows, salesHistoryMap, leadTimeMap, recipeExplosionMap, recipeAvg4Map] =
        await Promise.all([
            db.rMForecast.findMany({
                where: {
                    rm_id: { in: rmIds },
                    OR: windowPeriods.map((m) => ({
                        year: m.year,
                        month: m.month,
                    })),
                },
            }),
            db.rMSafetyStock.findMany({
                where: {
                    rm_id: { in: rmIds },
                    OR: windowPeriods.map((m) => ({
                        year: m.year,
                        month: m.month,
                    })),
                },
            }),
            db.rMStock.groupBy({
                by: ["rm_id"] as ["rm_id"],
                _sum: { qty: true },
                where: {
                    rm_id: { in: rmIds },
                    period_month: monthDate(anchorYear, anchorMonth),
                },
            }),
            fetchSalesHistory(db, rmIds, anchorYear, anchorMonth),
            fetchLeadTimeMap(db, rmIds),
            fetchRecipeExplosion(db, rmIds, anchorYear, anchorMonth, Number(query.recipe_sales_months ?? 3), Number(query.recipe_horizon_months ?? 1)),
            fetchRmAvg4Sales(db, rmIds, anchorYear, anchorMonth),
        ]);

    const forecastsByRm = new Map<string, typeof forecasts>();
    for (const f of forecasts) {
        const arr = forecastsByRm.get(f.rm_id) ?? [];
        arr.push(f);
        forecastsByRm.set(f.rm_id, arr);
    }
    const ssByRmPeriod = new Map<string, Map<string, RMSafetyStockRow>>();
    for (const s of safetyStocks) {
        const inner = ssByRmPeriod.get(s.rm_id) ?? new Map<string, RMSafetyStockRow>();
        inner.set(`${s.month}|${s.year}`, s);
        ssByRmPeriod.set(s.rm_id, inner);
    }
    const stockByRm = new Map<string, number>(
        currentStockRows.map(
            (r) => [r.rm_id, Number(r._sum.qty ?? 0)] as [string, number],
        ),
    );

    const items: ResponseForecastRmDTO[] = orderedRms.map((rm) =>
        buildForecastRmResponse(
            rm,
            monthsWindow,
            forecastsByRm.get(rm.id) ?? [],
            ssByRmPeriod.get(rm.id) ?? new Map(),
            salesHistoryMap.get(rm.id) ?? ZERO_SALES_HISTORY,
            stockByRm.get(rm.id) ?? 0,
            leadTimeMap.get(rm.id) ?? null,
            recipeExplosionMap.get(rm.id) ?? ZERO_RECIPE_EXPLOSION,
            recipeAvg4Map.get(rm.id) ?? 0,
        ),
    );

    return { items, total, page, take, query };
};

export const getForecastRmDetail = async (
    db: ForecastRmReadDb,
    rmSlug: string,
    month: number,
    year: number,
    horizon = DEFAULT_FORECAST_HORIZON,
): Promise<ResponseForecastRmDTO> => {
    const rm = await db.rawMaterial.findFirst({
        where: { slug: rmSlug, deleted_at: null, is_others: false },
        select: { ...RM_SELECT },
    });
    if (!rm) throw new NotFoundError("RM tidak ditemukan / tidak eligible forecast");

    const rm_id = rm.id;
    const anchorForecast = await db.rMForecast.findFirst({
        where: { rm_id, month, year },
    });
    if (!anchorForecast)
        throw new NotFoundError("Forecast RM untuk periode ini belum di-run");

    const monthsWindow = Array.from({ length: horizon }, (_, i) =>
        shiftMonth(year, month, i),
    );
    const windowPeriods = monthsWindow.map((m) => ({
        year: m.year,
        month: m.month,
    }));

    const [forecasts, safetyStocks, currentStockRows, salesHistoryMap, leadTimeMap, recipeExplosionMap, recipeAvg4Map] =
        await Promise.all([
            db.rMForecast.findMany({
                where: {
                    rm_id,
                    OR: windowPeriods.map((m) => ({
                        year: m.year,
                        month: m.month,
                    })),
                },
            }),
            db.rMSafetyStock.findMany({
                where: {
                    rm_id,
                    OR: windowPeriods.map((m) => ({
                        year: m.year,
                        month: m.month,
                    })),
                },
            }),
            db.rMStock.groupBy({
                by: ["rm_id"] as ["rm_id"],
                _sum: { qty: true },
                where: { rm_id, period_month: monthDate(year, month) },
            }),
            fetchSalesHistory(db, [rm_id], year, month),
            fetchLeadTimeMap(db, [rm_id]),
            fetchRecipeExplosion(db, [rm_id], year, month, 3, 1),
            fetchRmAvg4Sales(db, [rm_id], year, month),
        ]);

    const ssByPeriod = new Map<string, RMSafetyStockRow>();
    for (const s of safetyStocks) {
        ssByPeriod.set(`${s.month}|${s.year}`, s);
    }

    return buildForecastRmResponse(
        rm,
        monthsWindow,
        forecasts,
        ssByPeriod,
        salesHistoryMap.get(rm_id) ?? ZERO_SALES_HISTORY,
        Number(currentStockRows[0]?._sum.qty ?? 0),
        leadTimeMap.get(rm_id) ?? null,
        recipeExplosionMap.get(rm_id) ?? ZERO_RECIPE_EXPLOSION,
        recipeAvg4Map.get(rm_id) ?? 0,
    );
};