import prisma from "../../../../config/prisma.js";
import { ResponseOutletSafetyStockSchema, ResponseOutletSafetyStockSummarySchema, SAFETY_STOCK_DETAIL_SORT_KEYS, SAFETY_STOCK_SUMMARY_SORT_KEYS, SAFETY_STOCK_Z_BY_LEVEL, type OutletSafetyStockDetailRowDTO, type OutletSafetyStockSummaryRowDTO, type OutletSafetyStockWeekDTO, type ResponseOutletSafetyStockDTO, type ResponseOutletSafetyStockSummaryDTO, type QueryOutletSafetyStockDTO, type QueryOutletSafetyStockEchoDTO } from "@erp/shared/outlet/safety-stock/safety-stock.schema";
import type { FGStatusEnumDTO } from "@erp/shared/enums";
import { periodStamp, readPeriodSnapshot, type OutletSnapshot } from "../outlet.shared.js";
import { calculateSafetyStock, isWeekIncomplete, jakartaToday, neighborsNeeded, ownedWeeks, summarizeRatio, weeklyTotals, type OwnedWeek } from "./safety-stock.utils.js";

type OutletSalesRow = OutletSnapshot["rows"][number];
type OutletMaster = { name: string };
type ProductMaster = { name: string; status: FGStatusEnumDTO; category_slug: string | null; is_others: boolean };
type Pair = {
    outlet_code: string; outlet_name: string; product_code: string; product_name: string; product_status: FGStatusEnumDTO;
    weeks: number[]; hasRows: boolean;
};
type PeriodWindow = {
    weeks: OwnedWeek[];
    selected: OutletSnapshot;
    rows: OutletSalesRow[];
    revisions: Array<{ period: string; revision: string | null }>;
    missingPrevious: boolean;
    missingNext: boolean;
};

const CHUNK = 1000;
const STATUS_RANK: Record<FGStatusEnumDTO, number> = { ACTIVE: 0, FAVOURITE: 0, NEW_LAUNCHING: 1, DISCONTINUE: 2, PENDING: 2 };

const shiftMonth = (year: number, month: number, delta: number): { year: number; month: number } => {
    const index = new Date(Date.UTC(year, month - 1 + delta, 1));
    return { year: index.getUTCFullYear(), month: index.getUTCMonth() + 1 };
};
const pairKey = (outletCode: string, productCode: string): string => JSON.stringify([outletCode, productCode]);
const compareText = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);

// Loads the selected month, and a neighbor only when an owned week crosses into it. Absent files are reported, never guessed.
const loadWindow = async (query: QueryOutletSafetyStockDTO): Promise<PeriodWindow | null> => {
    const weeks = ownedWeeks(query.year, query.month);
    const selected = await readPeriodSnapshot("SALES", query.year, query.month);
    if (!selected) return null;
    const needed = neighborsNeeded(weeks, query.year, query.month);
    const previousPeriod = shiftMonth(query.year, query.month, -1);
    const nextPeriod = shiftMonth(query.year, query.month, 1);
    const previous = needed.previous ? await readPeriodSnapshot("SALES", previousPeriod.year, previousPeriod.month) : null;
    const next = needed.next ? await readPeriodSnapshot("SALES", nextPeriod.year, nextPeriod.month) : null;
    const windowStart = weeks[0]?.start ?? "";
    const windowEnd = weeks.at(-1)?.end ?? "";
    const rows = [...selected.rows, ...(previous?.rows ?? []), ...(next?.rows ?? [])]
        .filter((row) => row.date >= windowStart && row.date <= windowEnd);
    return {
        weeks,
        selected,
        rows,
        revisions: [
            { period: periodStamp(query.year, query.month), revision: selected.revision },
            ...(needed.previous ? [{ period: periodStamp(previousPeriod.year, previousPeriod.month), revision: previous?.revision ?? null }] : []),
            ...(needed.next ? [{ period: periodStamp(nextPeriod.year, nextPeriod.month), revision: next?.revision ?? null }] : []),
        ],
        missingPrevious: needed.previous && previous === null,
        missingNext: needed.next && next === null,
    };
};

// Batch lookups by business code, 1000 per query, so no per-row database access happens.
const loadMasters = async (outletCodes: string[], productCodes: string[]) => {
    const outlets = new Map<string, OutletMaster>();
    const products = new Map<string, ProductMaster>();
    for (let offset = 0; offset < Math.max(outletCodes.length, productCodes.length); offset += CHUNK) {
        const [outletRows, productRows] = await Promise.all([
            prisma.outlet.findMany({ where: { code: { in: outletCodes.slice(offset, offset + CHUNK) }, deleted_at: null }, select: { code: true, name: true } }),
            prisma.finishGood.findMany({ where: { code: { in: productCodes.slice(offset, offset + CHUNK) }, deleted_at: null }, select: { code: true, name: true, status: true, category: { select: { slug: true } }, is_others: true } }),
        ]);
        for (const row of outletRows) outlets.set(row.code, { name: row.name });
        for (const row of productRows) products.set(row.code, { name: row.name, status: row.status, category_slug: row.category?.slug ?? null, is_others: row.is_others });
    }
    return { outlets, products };
};

const distinct = (values: string[]): string[] => [...new Set(values)];

type Mode = "detail" | "summary";

// Shared pipeline: enrich → scope → weekly totals → per-pair SS. Summary ignores the outlet filter explicitly.
const compute = async (query: QueryOutletSafetyStockDTO, mode: Mode) => {
    const period = await loadWindow(query);
    const today = jakartaToday(new Date());
    const z = SAFETY_STOCK_Z_BY_LEVEL[query.service_level];
    // Unreachable after query validation; a missing level means the shared table and schema drifted.
    if (z === undefined) throw new Error("Tabel Z target layanan tidak sinkron dengan kontrak");
    const outletFilter = mode === "detail" ? query.outlet_code : undefined;
    const needle = query.search?.toLocaleLowerCase("id-ID");
    if (!period) return { period: null, pairs: [], calendarSales: 0, countedSales: 0, excludedProducts: 0, excludedOutlets: 0, z, today };

    const { outlets, products } = await loadMasters(
        distinct(period.rows.map((row) => row.outlet_code)),
        distinct(period.rows.map((row) => row.product_code)),
    );
    const excludedProducts = distinct(period.rows.map((row) => row.product_code)).filter((code) => !products.has(code)).length;
    const excludedOutlets = distinct(period.rows.map((row) => row.outlet_code)).filter((code) => !outlets.has(code)).length;

    const passes = (row: OutletSalesRow): boolean => {
        const outlet = outlets.get(row.outlet_code);
        const product = products.get(row.product_code);
        if (!outlet || !product) return false;
        if (outletFilter && row.outlet_code !== outletFilter) return false;
        if (query.product_code && row.product_code !== query.product_code) return false;
        if (!query.status.includes(product.status)) return false;
        if (query.category_slug && (product.category_slug === null || !query.category_slug.includes(product.category_slug))) return false;
        if (!query.include_others && product.is_others) return false;
        if (needle && ![row.outlet_code, outlet.name, row.product_code, product.name].some((text) => text.toLocaleLowerCase("id-ID").includes(needle))) return false;
        return true;
    };

    const calendarSales = period.selected.rows.filter(passes).reduce((sum, row) => sum + row.quantity, 0);
    const pairMap = new Map<string, Pair>();
    for (const row of period.rows) {
        if (!passes(row)) continue;
        const index = period.weeks.findIndex((week) => row.date >= week.start && row.date <= week.end);
        if (index < 0) continue;
        const outlet = outlets.get(row.outlet_code);
        const product = products.get(row.product_code);
        if (!outlet || !product) continue;
        const key = pairKey(row.outlet_code, row.product_code);
        const pair = pairMap.get(key) ?? {
            outlet_code: row.outlet_code, outlet_name: outlet.name, product_code: row.product_code, product_name: product.name,
            product_status: product.status, weeks: period.weeks.map(() => 0), hasRows: false,
        };
        pair.weeks[index] = (pair.weeks[index] ?? 0) + row.quantity;
        pair.hasRows = true;
        pairMap.set(key, pair);
    }
    const pairs = [...pairMap.values()];
    const countedSales = pairs.reduce((sum, pair) => sum + pair.weeks.reduce((total, value) => total + value, 0), 0);
    return { period, pairs, calendarSales, countedSales, excludedProducts, excludedOutlets, z, today };
};

const compareNullable = (left: string | number | null, right: string | number | null, order: "asc" | "desc"): number => {
    if (left === null && right === null) return 0;
    if (left === null) return 1;
    if (right === null) return -1;
    const diff = typeof left === "string" && typeof right === "string" ? compareText(left, right)
        : typeof left === "number" && typeof right === "number" ? left - right : 0;
    return order === "desc" ? -diff : diff;
};

const detailSortValue = (row: OutletSafetyStockDetailRowDTO, key: string): string | number | null => {
    switch (key) {
        case "outlet_code": return row.outlet_code;
        case "total_sales": return row.total_sales;
        case "weekly_average": return row.weekly_average;
        case "standard_deviation": return row.standard_deviation;
        case "safety_stock": return row.safety_stock;
        case "buffer_weeks": return row.buffer_weeks;
        default: return row.product_code;
    }
};
const summarySortValue = (row: OutletSafetyStockSummaryRowDTO, key: string): string | number | null => {
    switch (key) {
        case "total_sales": return row.total_sales;
        case "safety_stock": return row.safety_stock;
        case "sales_to_stock_ratio": return row.sales_to_stock_ratio;
        case "buffer_percentage": return row.buffer_percentage;
        default: return row.product_code;
    }
};

// Status groups come before any sort key, so the user's chosen sort never mixes Discontinue into active rows.
const sortRows = <T extends { product_status: FGStatusEnumDTO; product_code: string }>(
    rows: T[], key: string, order: "asc" | "desc", value: (row: T, key: string) => string | number | null, tieBreak: (left: T, right: T) => number,
): T[] => rows.sort((left, right) =>
    STATUS_RANK[left.product_status] - STATUS_RANK[right.product_status]
    || compareNullable(value(left, key), value(right, key), order)
    || compareText(left.product_code, right.product_code)
    || tieBreak(left, right));

const emptyReconciliation = { calendar_month_sales: 0, counted_week_sales: 0, delta: 0 };

const toWeeks = (period: PeriodWindow, today: string, query: QueryOutletSafetyStockDTO): OutletSafetyStockWeekDTO[] =>
    period.weeks.map((week) => ({
        start: week.start,
        end: week.end,
        incomplete: isWeekIncomplete(week, { year: query.year, month: query.month, today, missingPrevious: period.missingPrevious, missingNext: period.missingNext }),
    }));

const echoQuery = (query: QueryOutletSafetyStockDTO, mode: Mode): QueryOutletSafetyStockEchoDTO => {
    const { outlet_code, ...rest } = query;
    const allowed: readonly string[] = mode === "summary" ? SAFETY_STOCK_SUMMARY_SORT_KEYS : SAFETY_STOCK_DETAIL_SORT_KEYS;
    const sortBy = query.sortBy && allowed.includes(query.sortBy) ? query.sortBy : undefined;
    return mode === "summary" ? { ...rest, sortBy } : { ...rest, outlet_code, sortBy };
};

export const detail = async (query: QueryOutletSafetyStockDTO): Promise<ResponseOutletSafetyStockDTO> => {
    const result = await compute(query, "detail");
    const base = {
        month: query.month, year: query.year, service_level: query.service_level, z_value: result.z,
        query: echoQuery(query, "detail"),
    };
    if (!result.period) {
        return ResponseOutletSafetyStockSchema.parse({
            ...base, weeks: ownedWeeks(query.year, query.month).map((week) => ({ ...week, incomplete: week.end > jakartaToday(new Date()) })),
            revisions: [{ period: periodStamp(query.year, query.month), revision: null }], has_data: false, data: [],
            total: 0, page: query.page, take: query.take, reconciliation: emptyReconciliation,
            excluded_unknown_products: 0, excluded_unknown_outlets: 0,
        });
    }
    const rows: OutletSafetyStockDetailRowDTO[] = result.pairs.map((pair) => {
        const calculation = calculateSafetyStock(pair.weeks, result.z);
        return {
            outlet_code: pair.outlet_code, outlet_name: pair.outlet_name, product_code: pair.product_code, product_name: pair.product_name,
            product_status: pair.product_status, weeks: pair.weeks, total_sales: calculation.total_sales,
            weekly_average: calculation.weekly_average, standard_deviation: calculation.standard_deviation,
            safety_stock: calculation.safety_stock, buffer_weeks: calculation.buffer_weeks,
            insufficient_history: calculation.insufficient_history,
        };
    });
    const sortKey = query.sortBy && (SAFETY_STOCK_DETAIL_SORT_KEYS as readonly string[]).includes(query.sortBy) ? query.sortBy : "product_code";
    sortRows(rows, sortKey, query.order, detailSortValue, (left, right) => compareText(left.outlet_code, right.outlet_code));
    const start = (query.page - 1) * query.take;
    return ResponseOutletSafetyStockSchema.parse({
        ...base, weeks: toWeeks(result.period, result.today, query), revisions: result.period.revisions, has_data: true,
        data: rows.slice(start, start + query.take), total: rows.length, page: query.page, take: query.take,
        reconciliation: {
            calendar_month_sales: result.calendarSales,
            counted_week_sales: result.countedSales,
            delta: result.countedSales - result.calendarSales,
        },
        excluded_unknown_products: result.excludedProducts, excluded_unknown_outlets: result.excludedOutlets,
    });
};

export const summary = async (query: QueryOutletSafetyStockDTO): Promise<ResponseOutletSafetyStockSummaryDTO> => {
    const result = await compute(query, "summary");
    const base = { month: query.month, year: query.year, service_level: query.service_level, z_value: result.z, query: echoQuery(query, "summary") };
    if (!result.period) {
        return ResponseOutletSafetyStockSummarySchema.parse({
            ...base, weeks: ownedWeeks(query.year, query.month).map((week) => ({ ...week, incomplete: week.end > jakartaToday(new Date()) })),
            revisions: [{ period: periodStamp(query.year, query.month), revision: null }], has_data: false, data: [],
            total: 0, page: query.page, take: query.take, reconciliation: emptyReconciliation, excluded_unknown_products: 0,
        });
    }
    const grouped = new Map<string, OutletSafetyStockSummaryRowDTO & { outlets: number }>();
    for (const pair of result.pairs) {
        const calculation = calculateSafetyStock(pair.weeks, result.z);
        const current = grouped.get(pair.product_code) ?? {
            product_code: pair.product_code, product_name: pair.product_name, product_status: pair.product_status,
            total_sales: 0, safety_stock: 0, outlet_count: 0, sales_to_stock_ratio: null, buffer_percentage: null, outlets: 0,
        };
        current.total_sales += calculation.total_sales;
        current.safety_stock += calculation.safety_stock;
        current.outlets += 1;
        grouped.set(pair.product_code, current);
    }
    const rows: OutletSafetyStockSummaryRowDTO[] = [...grouped.values()].map(({ outlets, ...row }) => ({
        ...row, outlet_count: outlets, ...summarizeRatio(row.total_sales, row.safety_stock),
    }));
    const sortKey = query.sortBy && (SAFETY_STOCK_SUMMARY_SORT_KEYS as readonly string[]).includes(query.sortBy) ? query.sortBy : "product_code";
    sortRows(rows, sortKey, query.order, summarySortValue, () => 0);
    const start = (query.page - 1) * query.take;
    return ResponseOutletSafetyStockSummarySchema.parse({
        ...base, weeks: toWeeks(result.period, result.today, query), revisions: result.period.revisions, has_data: true,
        data: rows.slice(start, start + query.take), total: rows.length, page: query.page, take: query.take,
        reconciliation: {
            calendar_month_sales: result.calendarSales,
            counted_week_sales: result.countedSales,
            delta: result.countedSales - result.calendarSales,
        },
        excluded_unknown_products: result.excludedProducts,
    });
};
