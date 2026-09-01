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
    type RMSafetyStockRow,
} from "./rm-forecast.mapper.utils.js";
import { fetchBomSalesMap } from "./rm-forecast.bom.shared.js";
import { monthDate, shiftMonth } from "../../internal/forecast.period.utils.js";
import {
    RM_SELECT,
    makeZeroSalesHistory,
    type ForecastRmPeriod,
    type SalesHistory,
    type SelectedRM,
} from "./rm-forecast.types.shared.js";

const DEFAULT_FORECAST_HORIZON = 4;

type OpenPoAggregateRow = {
    rm_id: string;
    open_po_quantity: Prisma.Decimal;
};

const fetchOpenPoQuantityMap = async (
    db: ForecastRmReadDb,
    rmIds: string[],
): Promise<Map<string, number>> => {
    if (rmIds.length === 0) return new Map();

    const rows = await db.$queryRaw<OpenPoAggregateRow[]>(Prisma.sql`
        WITH scoped_items AS (
            SELECT poi.id, poi.rm_id, poi.ordered_qty, poi.cancelled_qty
            FROM purchase_order_items poi
            JOIN purchase_orders po ON po.id = poi.po_id
            WHERE poi.rm_id IN (${Prisma.join(rmIds)})
              AND po.status IN ('ORDERED', 'PARTIALLY_RECEIVED')
        ),
        receipt_totals AS (
            SELECT
                pri.po_item_id,
                COALESCE(SUM(
                    CASE
                        WHEN pri.type = 'RECEIPT' THEN pri.qty
                        WHEN pri.type = 'REVERSAL' THEN -pri.qty
                        ELSE 0
                    END
                ), 0) AS net_received_qty,
                COALESCE(SUM(
                    CASE
                        WHEN pri.type = 'RECEIPT' THEN pri.missing_qty
                        WHEN pri.type = 'REVERSAL' THEN -pri.missing_qty
                        ELSE 0
                    END
                ), 0) AS net_missing_qty
            FROM purchase_receipt_items pri
            JOIN scoped_items si ON si.id = pri.po_item_id
            GROUP BY pri.po_item_id
        )
        SELECT
            si.rm_id,
            COALESCE(SUM(GREATEST(
                si.ordered_qty - si.cancelled_qty - COALESCE(rt.net_received_qty, 0)
                - COALESCE(rt.net_missing_qty, 0),
                0
            )), 0) AS open_po_quantity
        FROM scoped_items si
        LEFT JOIN receipt_totals rt ON rt.po_item_id = si.id
        GROUP BY si.rm_id
    `);

    return new Map(
        rows.map((row) => [row.rm_id, Number(row.open_po_quantity)]),
    );
};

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

type PreferredSupplierInfo = { leadTime: number | null; moq: number };

const fetchPreferredSupplierMap = async (
    db: ForecastRmReadDb,
    rmIds: string[],
): Promise<Map<string, PreferredSupplierInfo>> => {
    if (rmIds.length === 0) return new Map();
    const preferred = await db.supplierMaterial.findMany({
        where: { raw_material_id: { in: rmIds }, is_preferred: true },
        orderBy: { id: "asc" },
    });
    const map = new Map<string, PreferredSupplierInfo>();
    for (const p of preferred) {
        if (!map.has(p.raw_material_id)) {
            map.set(p.raw_material_id, {
                leadTime: p.lead_time,
                moq: Number(p.min_buy ?? 0),
            });
        }
    }
    return map;
};

const DEFAULT_SAFETY_WINDOW_MONTHS = 4;

const fetchSafetyWindowMonths = async (db: ForecastRmReadDb): Promise<number> => {
    const setting = await db.forecastSetting.findUnique({ where: { id: 1 } });
    return setting?.safety_window_months ?? DEFAULT_SAFETY_WINDOW_MONTHS;
};

const DEFAULT_SALES_HISTORY_MONTHS = 3;

const fetchSalesHistoryMonths = async (db: ForecastRmReadDb): Promise<number> => {
    const setting = await db.forecastSetting.findUnique({ where: { id: 1 } });
    return setting?.sales_history_months ?? DEFAULT_SALES_HISTORY_MONTHS;
};

const fetchFgForecastActive = async (db: ForecastRmReadDb): Promise<boolean> => {
    const setting = await db.forecastSetting.findUnique({ where: { id: 1 } });
    return setting?.fg_forecast_active ?? true;
};

const fetchRmAvgSales = async (
    db: ForecastRmReadDb,
    rmIds: string[],
    anchorYear: number,
    anchorMonth: number,
    months: number,
): Promise<Map<string, number>> => {
    if (rmIds.length === 0) return new Map();
    const periods = Array.from({ length: months }, (_, i) => shiftMonth(anchorYear, anchorMonth, -(i + 1)));
    const bomMap = await fetchBomSalesMap(db, rmIds, periods);
    const result = new Map<string, number>();
    for (const rmId of rmIds) {
        const total = periods.reduce(
            (acc, p) => acc + (bomMap.get(`${rmId}|${p.year}|${p.month}`) ?? 0),
            0,
        );
        result.set(rmId, total / months);
    }
    return result;
};

const fetchSalesHistory = async (
    db: ForecastRmReadDb,
    rmIds: string[],
    startYear: number,
    startMonth: number,
    months: number,
): Promise<Map<string, SalesHistory>> => {
    const periods: ForecastRmPeriod[] = Array.from(
        { length: months },
        (_, i) => shiftMonth(startYear, startMonth, -(months - i)),
    );
    if (rmIds.length === 0) return new Map();
    const bomMap = await fetchBomSalesMap(db, rmIds, periods);
    const result = new Map<string, SalesHistory>();
    for (const rmId of rmIds) {
        result.set(
            rmId,
            periods.map((period) => ({
                month: period.month,
                year: period.year,
                actual_sales: bomMap.get(`${rmId}|${period.year}|${period.month}`) ?? 0,
            })),
        );
    }
    return result;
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

    const [safetyWindowMonths, salesHistoryMonths, fgForecastActive] = await Promise.all([
        fetchSafetyWindowMonths(db),
        fetchSalesHistoryMonths(db),
        fetchFgForecastActive(db),
    ]);

    const [forecasts, safetyStocks, currentStockRows, salesHistoryMap, preferredMap, recipeAvgMap, workOrders, openPoByRm] =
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
            fetchSalesHistory(db, rmIds, anchorYear, anchorMonth, salesHistoryMonths),
            fetchPreferredSupplierMap(db, rmIds),
            fetchRmAvgSales(db, rmIds, anchorYear, anchorMonth, safetyWindowMonths),
            db.rMWorkOrder.findMany({
                where: { rm_id: { in: rmIds }, month: anchorMonth, year: anchorYear },
                select: { rm_id: true, status: true, quantity: true },
            }),
            fetchOpenPoQuantityMap(db, rmIds),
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
    const workOrderByRm = new Map(workOrders.map((row) => [row.rm_id, row]));

    const items: ResponseForecastRmDTO[] = orderedRms.map((rm) =>
        buildForecastRmResponse(
            rm,
            monthsWindow,
            forecastsByRm.get(rm.id) ?? [],
            ssByRmPeriod.get(rm.id) ?? new Map(),
            salesHistoryMap.get(rm.id) ?? makeZeroSalesHistory(salesHistoryMonths),
            stockByRm.get(rm.id) ?? 0,
            preferredMap.get(rm.id)?.leadTime ?? null,
            preferredMap.get(rm.id)?.moq ?? 0,
            recipeAvgMap.get(rm.id) ?? 0,
            workOrderByRm.get(rm.id) ?? null,
            fgForecastActive,
            openPoByRm.get(rm.id) ?? 0,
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

    const [safetyWindowMonths, salesHistoryMonths, fgForecastActive] = await Promise.all([
        fetchSafetyWindowMonths(db),
        fetchSalesHistoryMonths(db),
        fetchFgForecastActive(db),
    ]);

    const [forecasts, safetyStocks, currentStockRows, salesHistoryMap, preferredMap, recipeAvgMap, workOrder, openPoByRm] =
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
            fetchSalesHistory(db, [rm_id], year, month, salesHistoryMonths),
            fetchPreferredSupplierMap(db, [rm_id]),
            fetchRmAvgSales(db, [rm_id], year, month, safetyWindowMonths),
            db.rMWorkOrder.findUnique({
                where: { rm_id_month_year: { rm_id, month, year } },
                select: { status: true, quantity: true },
            }),
            fetchOpenPoQuantityMap(db, [rm_id]),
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
        salesHistoryMap.get(rm_id) ?? makeZeroSalesHistory(salesHistoryMonths),
        Number(currentStockRows[0]?._sum.qty ?? 0),
        preferredMap.get(rm_id)?.leadTime ?? null,
        preferredMap.get(rm_id)?.moq ?? 0,
        recipeAvgMap.get(rm_id) ?? 0,
        workOrder,
        fgForecastActive,
        openPoByRm.get(rm_id) ?? 0,
    );
};
