import { Prisma } from "@prisma/client";
import { NotFoundError } from "../../../../lib/errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import type {
    QueryForecastDTO,
    ResponseForecastDTO,
} from "../forecast.schema.js";
import type { ForecastReadDb } from "./forecast.db.shared.js";
import {
    buildForecastResponse,
    buildSalesHistoryMap,
    type SafetyStockRow,
} from "./forecast.mapper.utils.js";
import { monthDate, shiftMonth } from "./forecast.period.utils.js";
import {
    FG_SELECT,
    FORECAST_ELIGIBLE_FG_STATUSES,
    makeZeroSalesHistory,
    type ForecastPeriod,
    type SalesHistory,
    type SelectedFG,
} from "./forecast.types.shared.js";

const DEFAULT_FORECAST_HORIZON = 4;
const DEFAULT_SALES_HISTORY_MONTHS = 3;

const fetchSalesHistoryMonths = async (db: ForecastReadDb): Promise<number> => {
    const setting = await db.forecastSetting.findUnique({ where: { id: 1 } });
    return setting?.sales_history_months ?? DEFAULT_SALES_HISTORY_MONTHS;
};

const buildFGSearchWhere = (
    query: QueryForecastDTO,
): Prisma.FinishGoodWhereInput => ({
    deleted_at: null,
    is_others: false,
    status: { in: [...FORECAST_ELIGIBLE_FG_STATUSES] },
    ...(query.search && {
        OR: [
            { name: { contains: query.search, mode: "insensitive" as const } },
            {
                code: {
                    startsWith: query.search,
                    mode: "insensitive" as const,
                },
            },
        ],
    }),
});

const fetchSalesHistory = async (
    db: ForecastReadDb,
    fgIds: string[],
    startYear: number,
    startMonth: number,
    months: number,
): Promise<Map<string, SalesHistory>> => {
    const periods: ForecastPeriod[] = Array.from(
        { length: months },
        (_, i) => shiftMonth(startYear, startMonth, -(months - i)),
    );
    if (fgIds.length === 0) return new Map();
    const rows = await db.fGIssuance.groupBy({
        by: ["fg_id", "year", "month"] as ["fg_id", "year", "month"],
        _sum: { qty: true },
        where: {
            fg_id: { in: fgIds },
            OR: periods.map((period) => ({
                year: period.year,
                month: period.month,
            })),
        },
    });
    return buildSalesHistoryMap(fgIds, periods, rows);
};

export const getForecast = async (
    db: ForecastReadDb,
    query: QueryForecastDTO,
): Promise<PaginatedResponse<ResponseForecastDTO, QueryForecastDTO>> => {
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
    const fgWhere = buildFGSearchWhere(query);

    let fgIds: string[];
    let total: number;

    if (query.sortBy === "need_produce") {
        const forecastWhere: Prisma.ForecastWhereInput = {
            year: anchorYear,
            month: anchorMonth,
            ...(query.status && { status: query.status }),
            fg: fgWhere,
        };
        total = await db.forecast.count({ where: forecastWhere });
        if (total === 0) return { items: [], total: 0, page, take, query };
        const forecastPage = await db.forecast.findMany({
            where: forecastWhere,
            skip,
            take,
            orderBy: [
                { need_produce: query.sortOrder ?? "asc" },
                { fg_id: "asc" },
            ],
            select: { fg_id: true },
        });
        fgIds = forecastPage.map((p) => p.fg_id);
    } else if (query.status) {
        const forecastWhere: Prisma.ForecastWhereInput = {
            year: anchorYear,
            month: anchorMonth,
            status: query.status,
            fg: fgWhere,
        };
        total = await db.forecast.count({ where: forecastWhere });
        if (total === 0) return { items: [], total: 0, page, take, query };
        const forecastPage = await db.forecast.findMany({
            where: forecastWhere,
            skip,
            take,
            orderBy: { fg: { code: query.sortOrder ?? "asc" } },
            select: { fg_id: true },
        });
        fgIds = forecastPage.map((p) => p.fg_id);
    } else {
        total = await db.finishGood.count({ where: fgWhere });
        if (total === 0) return { items: [], total: 0, page, take, query };
        const fgPage = await db.finishGood.findMany({
            where: fgWhere,
            skip,
            take,
            orderBy: { [query.sortBy ?? "code"]: query.sortOrder ?? "asc" },
            select: { id: true },
        });
        fgIds = fgPage.map((p) => p.id);
    }

    const fgs = await db.finishGood.findMany({
        where: { id: { in: fgIds } },
        select: { ...FG_SELECT },
    });
    const fgById = new Map(fgs.map((f) => [f.id, f]));
    const orderedFgs = fgIds
        .map((id) => fgById.get(id))
        .filter((f): f is SelectedFG => f !== undefined);

    const windowPeriods = monthsWindow.map((m) => ({
        year: m.year,
        month: m.month,
    }));

    const salesHistoryMonths = await fetchSalesHistoryMonths(db);

    const [forecasts, safetyStocks, currentStockRows, salesHistoryMap] =
        await Promise.all([
            db.forecast.findMany({
                where: {
                    fg_id: { in: fgIds },
                    OR: windowPeriods.map((m) => ({
                        year: m.year,
                        month: m.month,
                    })),
                },
            }),
            db.fGSafetyStock.findMany({
                where: {
                    fg_id: { in: fgIds },
                    OR: windowPeriods.map((m) => ({
                        year: m.year,
                        month: m.month,
                    })),
                },
            }),
            db.fGStock.groupBy({
                by: ["fg_id"] as ["fg_id"],
                _sum: { qty: true },
                where: {
                    fg_id: { in: fgIds },
                    period_month: monthDate(anchorYear, anchorMonth),
                },
            }),
            fetchSalesHistory(db, fgIds, anchorYear, anchorMonth, salesHistoryMonths),
        ]);

    const forecastsByFg = new Map<string, typeof forecasts>();
    for (const f of forecasts) {
        const arr = forecastsByFg.get(f.fg_id) ?? [];
        arr.push(f);
        forecastsByFg.set(f.fg_id, arr);
    }
    const ssByFgPeriod = new Map<string, Map<string, SafetyStockRow>>();
    for (const s of safetyStocks) {
        const inner =
            ssByFgPeriod.get(s.fg_id) ?? new Map<string, SafetyStockRow>();
        inner.set(`${s.month}|${s.year}`, s);
        ssByFgPeriod.set(s.fg_id, inner);
    }
    const stockByFg = new Map<string, number>(
        currentStockRows.map(
            (r) => [r.fg_id, Number(r._sum.qty ?? 0)] as [string, number],
        ),
    );

    const items: ResponseForecastDTO[] = orderedFgs.map((fg) =>
        buildForecastResponse(
            fg,
            monthsWindow,
            forecastsByFg.get(fg.id) ?? [],
            ssByFgPeriod.get(fg.id) ?? new Map(),
            salesHistoryMap.get(fg.id) ?? makeZeroSalesHistory(salesHistoryMonths),
            stockByFg.get(fg.id) ?? 0,
        ),
    );

    return { items, total, page, take, query };
};

export const getForecastDetail = async (
    db: ForecastReadDb,
    fgSlug: string,
    month: number,
    year: number,
    horizon = DEFAULT_FORECAST_HORIZON,
): Promise<ResponseForecastDTO> => {
    const fg = await db.finishGood.findFirst({
        where: {
            slug: fgSlug,
            deleted_at: null,
            is_others: false,
            status: { in: [...FORECAST_ELIGIBLE_FG_STATUSES] },
        },
        select: { ...FG_SELECT },
    });
    if (!fg) throw new NotFoundError("FG tidak ditemukan / tidak aktif");

    const fg_id = fg.id;
    const anchorForecast = await db.forecast.findFirst({
        where: { fg_id, month, year },
    });
    if (!anchorForecast)
        throw new NotFoundError("Forecast untuk periode ini belum di-run");

    const monthsWindow = Array.from({ length: horizon }, (_, i) =>
        shiftMonth(year, month, i),
    );
    const windowPeriods = monthsWindow.map((m) => ({
        year: m.year,
        month: m.month,
    }));

    const salesHistoryMonths = await fetchSalesHistoryMonths(db);

    const [forecasts, safetyStocks, currentStockRows, salesHistoryMap] =
        await Promise.all([
            db.forecast.findMany({
                where: {
                    fg_id,
                    OR: windowPeriods.map((m) => ({
                        year: m.year,
                        month: m.month,
                    })),
                },
            }),
            db.fGSafetyStock.findMany({
                where: {
                    fg_id,
                    OR: windowPeriods.map((m) => ({
                        year: m.year,
                        month: m.month,
                    })),
                },
            }),
            db.fGStock.groupBy({
                by: ["fg_id"] as ["fg_id"],
                _sum: { qty: true },
                where: { fg_id, period_month: monthDate(year, month) },
            }),
            fetchSalesHistory(db, [fg_id], year, month, salesHistoryMonths),
        ]);

    const ssByPeriod = new Map<string, SafetyStockRow>();
    for (const s of safetyStocks) {
        ssByPeriod.set(`${s.month}|${s.year}`, s);
    }

    return buildForecastResponse(
        fg,
        monthsWindow,
        forecasts,
        ssByPeriod,
        salesHistoryMap.get(fg_id) ?? makeZeroSalesHistory(salesHistoryMonths),
        Number(currentStockRows[0]?._sum.qty ?? 0),
    );
};