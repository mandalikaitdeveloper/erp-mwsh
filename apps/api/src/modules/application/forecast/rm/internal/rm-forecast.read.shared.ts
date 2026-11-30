import { readRmNotes } from "./rm-note.read.shared.js";
import { loadForecastOutletSafetyStock } from "../../internal/forecast.outlet-safety-stock.shared.js";
import { Prisma } from "@prisma/client";
import { NotFoundError, BadRequestError, ConflictError } from "../../../../../lib/errors.js";
import { bomDecimalToNumber } from "../../../../../lib/planning/recipe-bom.utils.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../../types/index.js";
import type {
    QueryForecastRmDTO,
    QueryForecastRmOpenPoDTO,
    ResponseForecastRmDTO,
    ResponseForecastRmOpenPoDTO,
} from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { ForecastRmReadDb } from "./rm-forecast.db.shared.js";
import {
    buildForecastRmResponse,
    type RMSafetyStockRow,
} from "./rm-forecast.mapper.utils.js";
import { fetchBomSalesMap } from "./rm-forecast.bom.shared.js";
import { fetchDirectIssuanceMap } from "./rm-forecast.issuance.shared.js";
import {
    NO_RM_FORECAST_BUFFER,
    bufferedStoredFinal,
    loadRmForecastBufferContext,
    type RmForecastBufferContext,
} from "../buffer/buffer.read.shared.js";

export { fetchDirectIssuanceMap };
import { loadValidAnchorGroups } from "../anchor-group/anchor-group.read.shared.js";
import { OPEN_PO_COVERAGE, OPEN_PO_STATUS, fetchOpenPoQuantityMap, fetchProdevSupplyMap } from "./rm-open-po.shared.js";
import { loadRmPlanningSource } from "./rm-planning.source.shared.js";
import { pairedPlanningStock } from "./rm-planning.paired-stock.shared.js";
import { GENERAL_WORK_ORDER_WHERE, generalWorkOrderSql } from "./rm-work-order-source.shared.js";
import {
    applyRmPlanning,
    fetchPlanningFinalizedKeys,
    fetchPlanningOverrideMap,
} from "./rm-planning.read.shared.js";
import {
    fetchPlanningGroupMap,
    bufferedNeedProduceSql,
    fetchRmPlanningScope,
    rmCategorySql,
    splitRmCategorySlugs,
} from "./rm-planning.scope.shared.js";
import { monthDate, shiftMonth } from "../../internal/forecast.period.utils.js";
import { loadLastOperationalRmStock, loadOperationalRmStock, loadQcRmStock } from "../../internal/forecast.stock.shared.js";
import {
    RM_SELECT,
    makeZeroSalesHistory,
    type ForecastRmPeriod,
    type SalesHistory,
    type SelectedRM,
} from "./rm-forecast.types.shared.js";

const DEFAULT_FORECAST_HORIZON = 4;

const OPEN_PO_HISTORY_MONTHS = 24;

// Escape LIKE wildcards so a search term matches literally (used with ESCAPE '\').
const escapeLike = (value: string): string => value.replace(/[\\%_]/g, (c) => `\\${c}`);
const OPEN_PO_HORIZON_MONTHS = 12;

type OpenPoMonthlyRow = {
    rm_id: string;
    year: number;
    month: number;
    open_po_quantity: Prisma.Decimal;
};

type OpenPoMonthly = ResponseForecastRmDTO["open_po_monthly"];

const fetchOpenPoMonthlyMap = async (
    db: ForecastRmReadDb,
    rmIds: string[],
    anchorYear: number,
    anchorMonth: number,
): Promise<Map<string, OpenPoMonthly>> => {
    if (rmIds.length === 0) return new Map();

    const floor = shiftMonth(anchorYear, anchorMonth, -OPEN_PO_HISTORY_MONTHS);
    const historyFloor = monthDate(floor.year, floor.month);
    const ceiling = shiftMonth(anchorYear, anchorMonth, OPEN_PO_HORIZON_MONTHS);
    const horizonCeiling = monthDate(ceiling.year, ceiling.month);

    const rows = await db.$queryRaw<OpenPoMonthlyRow[]>(Prisma.sql`
        WITH scoped_items AS (
            SELECT
                poi.id,
                poi.rm_id,
                poi.ordered_qty,
                poi.cancelled_qty,
                EXTRACT(YEAR FROM po.po_date)::int AS po_year,
                EXTRACT(MONTH FROM po.po_date)::int AS po_month
            FROM purchase_order_items poi
            JOIN purchase_orders po ON po.id = poi.po_id
            WHERE poi.rm_id = ANY(${rmIds}::text[])
              AND ${OPEN_PO_STATUS}
              AND po.po_date >= ${historyFloor}
              AND po.po_date < ${horizonCeiling}
        ),
        ${OPEN_PO_COVERAGE},
        monthly AS (
            SELECT
                si.rm_id,
                si.po_year AS year,
                si.po_month AS month,
                COALESCE(SUM(sc.open_qty), 0) AS open_po_quantity
            FROM scoped_items si
            JOIN supplier_coverage sc ON sc.po_item_id = si.id
            GROUP BY si.rm_id, si.po_year, si.po_month
        )
        SELECT monthly.rm_id, monthly.year, monthly.month, monthly.open_po_quantity
        FROM monthly
        WHERE monthly.open_po_quantity > 0
        ORDER BY monthly.rm_id, monthly.year, monthly.month
    `);

    const result = new Map<string, OpenPoMonthly>();
    for (const row of rows) {
        const bucket = result.get(row.rm_id) ?? [];
        bucket.push({
            month: Number(row.month),
            year: Number(row.year),
            quantity: Number(row.open_po_quantity),
        });
        result.set(row.rm_id, bucket);
    }
    return result;
};

type WorkOrderPoGapRow = {
    rm_id: string;
    year: number;
    month: number;
    work_order_quantity: Prisma.Decimal;
    po_quantity: Prisma.Decimal;
};

type WorkOrderPoGaps = NonNullable<ResponseForecastRmDTO["work_order_po_gaps"]>;

// Approved General Work Order months (no Prodev Projection) in the Open PO window where the PO quantity (ORDERED, PARTIALLY_RECEIVED,
// RECEIVED allocations minus cancelled) is above 0 and differs from the Work Order quantity.
// One batched query for all RM ids; the comparison runs on decimals in SQL.
const fetchWorkOrderPoGapMap = async (
    db: ForecastRmReadDb,
    rmIds: string[],
    anchorYear: number,
    anchorMonth: number,
): Promise<Map<string, WorkOrderPoGaps>> => {
    if (rmIds.length === 0) return new Map();

    const floor = shiftMonth(anchorYear, anchorMonth, -OPEN_PO_HISTORY_MONTHS);
    const ceiling = shiftMonth(anchorYear, anchorMonth, OPEN_PO_HORIZON_MONTHS);
    const floorKey = floor.year * 12 + floor.month;
    const ceilingKey = ceiling.year * 12 + ceiling.month;

    const rows = await db.$queryRaw<WorkOrderPoGapRow[]>(Prisma.sql`
        SELECT
            wo.rm_id,
            wo.year::int AS year,
            wo.month::int AS month,
            wo.quantity AS work_order_quantity,
            SUM(a.allocated_qty - a.cancelled_qty) AS po_quantity
        FROM rm_work_orders wo
        JOIN po_work_order_allocations a ON a.work_order_id = wo.id
        JOIN purchase_order_items poi ON poi.id = a.po_item_id
        JOIN purchase_orders po ON po.id = poi.po_id
        WHERE wo.rm_id = ANY(${rmIds}::text[])
          AND wo.status = 'APPROVED'
          AND ${generalWorkOrderSql("wo")}
          AND wo.year * 12 + wo.month >= ${floorKey}
          AND wo.year * 12 + wo.month < ${ceilingKey}
          AND po.status IN ('ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED')
        GROUP BY wo.id
        HAVING SUM(a.allocated_qty - a.cancelled_qty) > 0
           AND SUM(a.allocated_qty - a.cancelled_qty) <> wo.quantity
        ORDER BY wo.rm_id, wo.year, wo.month
    `);

    const result = new Map<string, WorkOrderPoGaps>();
    for (const row of rows) {
        const bucket = result.get(row.rm_id) ?? [];
        bucket.push({
            month: Number(row.month),
            year: Number(row.year),
            work_order_quantity: Number(row.work_order_quantity),
            po_quantity: Number(row.po_quantity),
        });
        result.set(row.rm_id, bucket);
    }
    return result;
};

export const buildRMSearchWhere = (
    query: QueryForecastRmDTO,
): Prisma.RawMaterialWhereInput => ({
    deleted_at: null,
    is_others: query.is_others ?? false,
    ...(query.search && {
        OR: [
            { name: { contains: query.search, mode: "insensitive" as const } },
            {
                barcode: { startsWith: query.search, mode: "insensitive" as const },
            },
        ],
    }),
    ...(query.category_slugs && {
        raw_mat_category: { slug: { in: splitRmCategorySlugs(query.category_slugs) } },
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
// The screens filter the shown months themselves (the Forecast FG display filter), like Forecast FG.
const DISPLAY_SALES_HISTORY_MONTHS = 13;

const fetchSalesHistoryMonths = async (db: ForecastRmReadDb): Promise<number> => {
    const setting = await db.forecastSetting.findUnique({ where: { id: 1 } });
    return setting?.sales_history_months ?? DEFAULT_SALES_HISTORY_MONTHS;
};

const fetchFgForecastActive = async (db: ForecastRmReadDb): Promise<boolean> => {
    const setting = await db.forecastSetting.findUnique({ where: { id: 1 } });
    return setting?.fg_forecast_active ?? true;
};

// Mixed page: Others RM read RM issuance, regular RM read FG issuance through the BOM.
const fetchRmUsageSourceMap = async (
    db: ForecastRmReadDb,
    rmIds: string[],
    periods: ForecastRmPeriod[],
    directIssuanceRmIds: ReadonlySet<string>,
): Promise<Map<string, number>> => {
    const [issuanceMap, bomMap] = await Promise.all([
        fetchDirectIssuanceMap(db, rmIds.filter((id) => directIssuanceRmIds.has(id)), periods),
        fetchBomSalesMap(db, rmIds.filter((id) => !directIssuanceRmIds.has(id)), periods),
    ]);
    return new Map([...bomMap, ...issuanceMap]);
};

/** Latest calendar month that has any RM issuance; drives the Others default ordering. */
const fetchLatestRmIssuancePeriod = async (
    db: ForecastRmReadDb,
): Promise<{ year: number; month: number } | null> => {
    const rows = await db.$queryRaw<Array<{ year: number; month: number }>>(
        Prisma.sql`SELECT year, month FROM rm_issuances ORDER BY year DESC, month DESC LIMIT 1`,
    );
    const row = rows[0];
    return row ? { year: Number(row.year), month: Number(row.month) } : null;
};

const fetchRmAvgSales = async (
    db: ForecastRmReadDb,
    rmIds: string[],
    anchorYear: number,
    anchorMonth: number,
    months: number,
    directIssuanceRmIds: ReadonlySet<string>,
): Promise<Map<string, number>> => {
    if (rmIds.length === 0) return new Map();
    const periods = Array.from({ length: months }, (_, i) => shiftMonth(anchorYear, anchorMonth, -(i + 1)));
    const sourceMap = await fetchRmUsageSourceMap(db, rmIds, periods, directIssuanceRmIds);
    const result = new Map<string, number>();
    for (const rmId of rmIds) {
        const total = periods.reduce(
            (acc, p) => acc + (sourceMap.get(`${rmId}|${p.year}|${p.month}`) ?? 0),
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
    directIssuanceRmIds: ReadonlySet<string>,
): Promise<Map<string, SalesHistory>> => {
    const periods: ForecastRmPeriod[] = Array.from(
        { length: months },
        (_, i) => shiftMonth(startYear, startMonth, -(months - i)),
    );
    if (rmIds.length === 0) return new Map();
    const sourceMap = await fetchRmUsageSourceMap(db, rmIds, periods, directIssuanceRmIds);
    const result = new Map<string, SalesHistory>();
    for (const rmId of rmIds) {
        result.set(
            rmId,
            periods.map((period) => ({
                month: period.month,
                year: period.year,
                actual_sales: sourceMap.get(`${rmId}|${period.year}|${period.month}`) ?? 0,
            })),
        );
    }
    return result;
};

export const getForecastRm = async (
    db: ForecastRmReadDb,
    query: QueryForecastRmDTO,
    report?: { selected?: readonly string[]; maxRows: number },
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
    // Regular RM needs the first two months for the comparison even when the
    // displayed horizon (and PIC horizon) is one.
    const readMonths = Array.from({ length: Math.max(horizon, 2) }, (_, i) =>
        shiftMonth(anchorYear, anchorMonth, i),
    );
    const { skip, take } = GetPagination(
        Number(query.page ?? 1),
        Number(query.take ?? 25),
    );
    const page = Number(query.page ?? 1);
    const rmWhere = buildRMSearchWhere(query);
    const categorySlugs = splitRmCategorySlugs(query.category_slugs);
    const categorySql = rmCategorySql(categorySlugs);
    const selectedSql = report?.selected ? Prisma.sql`AND rm.slug = ANY(${[...report.selected]}::text[])` : Prisma.empty;
    const validateCount = (count: number) => { if (report?.selected && count !== report.selected.length) throw new ConflictError("Pilihan data berubah. Refresh dan pilih ulang."); if (report && count > report.maxRows) throw new BadRequestError("Data terlalu besar. Persempit filter; maksimal 50.000 baris."); };
    const pagination = report ? Prisma.empty : Prisma.sql`LIMIT ${take} OFFSET ${skip}`;
    const useDirectIssuance = query.is_others === true;
    const fgForecastActive = await fetchFgForecastActive(db);
    // N2: one buffer query per request, none while FG Forecast is active (BA1).
    const bufferContext = await loadRmForecastBufferContext(db, fgForecastActive);

    let rmIds: string[];
    let total: number;

    // BA10: while the buffer applies, the Others need_produce sort runs in SQL on the buffered value.
    const bufferedOthersSort = useDirectIssuance && query.sortBy === "need_produce" && bufferContext.enabled;
    if ((report || bufferedOthersSort) && useDirectIssuance) {
        const search = query.search ? Prisma.sql`AND (rm.name ILIKE ${`%${escapeLike(query.search)}%`} ESCAPE '\\' OR rm.barcode ILIKE ${`${escapeLike(query.search)}%`} ESCAPE '\\')` : Prisma.empty;
        const usesForecast = query.status !== undefined || query.sortBy === "need_produce";
        const forecastJoin = usesForecast ? Prisma.sql`JOIN rm_forecasts f ON f.rm_id = rm.id AND f.month = ${anchorMonth} AND f.year = ${anchorYear}` : Prisma.empty;
        const status = query.status ? Prisma.sql`AND f.status = ${query.status}::"ForecastStatus"` : Prisma.empty;
        const predicate = Prisma.sql`WHERE rm.deleted_at IS NULL AND rm.is_others = TRUE ${search} ${categorySql} ${status} ${selectedSql}`;
        const counts = await db.$queryRaw<Array<{ total: number }>>`SELECT COUNT(*)::int AS total FROM raw_materials rm ${forecastJoin} ${predicate}`;
        total = counts[0]?.total ?? 0;
        validateCount(total);
        if (total === 0) return { items: [], total, page, take, query };
        const direction = query.sortOrder === "desc" ? Prisma.sql`DESC` : Prisma.sql`ASC`;
        const latest = query.sortBy === "need_produce" ? null : await fetchLatestRmIssuancePeriod(db);
        const issuanceJoin = latest ? Prisma.sql`LEFT JOIN (SELECT rm_id, SUM(qty) AS qty FROM rm_issuances WHERE year=${latest.year} AND month=${latest.month} GROUP BY rm_id) iss ON iss.rm_id=rm.id` : Prisma.empty;
        const buffered = bufferedNeedProduceSql({
            forecast: Prisma.sql`f`,
            rmId: Prisma.sql`rm.id`,
            anchor: { month: anchorMonth, year: anchorYear },
            buffer: bufferContext,
            stored: Prisma.sql`f.need_produce`,
        });
        const order = query.sortBy === "need_produce" ? Prisma.sql`${buffered.expr} ${direction}, rm.id ASC` : latest ? Prisma.sql`COALESCE(iss.qty,0) DESC, rm.id ASC` : query.status || query.sortBy === "code" ? Prisma.sql`rm.barcode ${direction}, rm.id ASC` : Prisma.sql`rm.updated_at ${direction}, rm.id ASC`;
        const ids = await db.$queryRaw<Array<{ id: string }>>`SELECT rm.id FROM raw_materials rm ${forecastJoin} ${buffered.join} ${issuanceJoin} ${predicate} ORDER BY ${order} ${pagination}`;
        rmIds = ids.map(row => row.id);
    } else if (!useDirectIssuance) {
        const scope = await fetchRmPlanningScope(db, {
            search: query.search,
            categorySlugs,
            group: query.group,
            visibility: query.visibility ?? "ALL",
            status: query.status,
            workOrderReview: query.work_order_review,
            sortBy: query.sortBy,
            sortOrder: query.sortOrder ?? "asc",
            anchor: { month: anchorMonth, year: anchorYear },
            activeMode: fgForecastActive,
            buffer: bufferContext,
            report,
            skip,
            take,
        });
        total = scope.total;
        validateCount(total);
        if (total === 0) return { items: [], total: 0, page, take, query };
        rmIds = scope.rmIds;
    } else if (query.sortBy === "need_produce") {
        const forecastWhere: Prisma.RMForecastWhereInput = {
            year: anchorYear,
            month: anchorMonth,
            ...(query.status && { status: query.status }),
            rm: rmWhere,
        };
        total = await db.rMForecast.count({ where: forecastWhere });
        validateCount(total);
        if (total === 0) return { items: [], total: 0, page, take, query };
        const forecastPage = await db.rMForecast.findMany({
            where: forecastWhere,
            ...(report ? {} : { skip, take }),
            orderBy: [
                { need_produce: query.sortOrder ?? "asc" },
                { rm_id: "asc" },
            ],
            select: { rm_id: true },
        });
        rmIds = forecastPage.map((p) => p.rm_id);
    } else {
        // Default ordering for Others: greatest latest-month RM issuance first,
        // applied with or without a status filter. Status selects RMs that have
        // an RM forecast row for the anchor; ordering stays issuance-based.
        const latest = await fetchLatestRmIssuancePeriod(db);
        if (latest) {
            const isOthers = query.is_others ?? false;
            const searchSql = query.search
                ? Prisma.sql`AND (rm.name ILIKE ${`%${escapeLike(query.search)}%`} ESCAPE '\\' OR rm.barcode ILIKE ${`${escapeLike(query.search)}%`} ESCAPE '\\')`
                : Prisma.empty;
            const statusJoin = query.status
                ? Prisma.sql`JOIN rm_forecasts rmf ON rmf.rm_id = rm.id AND rmf.year = ${anchorYear} AND rmf.month = ${anchorMonth} AND rmf.status = ${query.status}::"ForecastStatus"`
                : Prisma.empty;
            const countRows = await db.$queryRaw<Array<{ total: number }>>(Prisma.sql`
                SELECT COUNT(*)::int AS total
                FROM raw_materials rm
                ${statusJoin}
                WHERE rm.deleted_at IS NULL AND rm.is_others = ${isOthers} ${searchSql} ${categorySql} ${selectedSql}
            `);
            total = countRows[0]?.total ?? 0;
            validateCount(total);
        if (total === 0) return { items: [], total: 0, page, take, query };
            const pageRows = await db.$queryRaw<Array<{ id: string }>>(Prisma.sql`
                SELECT rm.id AS id
                FROM raw_materials rm
                ${statusJoin}
                LEFT JOIN (
                    SELECT rm_id, COALESCE(SUM(qty), 0) AS latest_qty
                    FROM rm_issuances
                    WHERE year = ${latest.year} AND month = ${latest.month}
                    GROUP BY rm_id
                ) iss ON iss.rm_id = rm.id
                WHERE rm.deleted_at IS NULL AND rm.is_others = ${isOthers} ${searchSql} ${categorySql} ${selectedSql}
                ORDER BY COALESCE(iss.latest_qty, 0) DESC, rm.id ASC
                ${pagination}
            `);
            rmIds = pageRows.map((row) => row.id);
        } else if (query.status) {
            const forecastWhere: Prisma.RMForecastWhereInput = {
                year: anchorYear,
                month: anchorMonth,
                status: query.status,
                rm: rmWhere,
            };
            total = await db.rMForecast.count({ where: forecastWhere });
            validateCount(total);
        if (total === 0) return { items: [], total: 0, page, take, query };
            const forecastPage = await db.rMForecast.findMany({
                where: forecastWhere,
                ...(report ? {} : { skip, take }),
                orderBy: { rm: { barcode: query.sortOrder ?? "asc" } },
                select: { rm_id: true },
            });
            rmIds = forecastPage.map((p) => p.rm_id);
        } else {
            total = await db.rawMaterial.count({ where: rmWhere });
            validateCount(total);
        if (total === 0) return { items: [], total: 0, page, take, query };
            const rmPage = await db.rawMaterial.findMany({
                where: rmWhere,
                ...(report ? {} : { skip, take }),
                orderBy: {
                    [query.sortBy === "code" ? "barcode" : "updated_at"]:
                        query.sortOrder ?? "asc",
                },
                select: { id: true },
            });
            rmIds = rmPage.map((p) => p.id);
        }
    }

    const outletSafetyStock = !useDirectIssuance ? await loadForecastOutletSafetyStock(db, anchorYear, anchorMonth) : new Map<string, number>();
    const orderedIds = rmIds;
    const items: ResponseForecastRmDTO[] = [];
    for (let offset = 0; offset < orderedIds.length; offset += 1000) {
        const rmIds = orderedIds.slice(offset, offset + 1000);
    const rms = await db.rawMaterial.findMany({
        where: { id: { in: rmIds } },
        select: { ...RM_SELECT },
    });
    const rmById = new Map(rms.map((r) => [r.id, r]));
    const orderedRms = rmIds
        .map((id) => rmById.get(id))
        .filter((r): r is SelectedRM => r !== undefined);

    const readPeriods = readMonths.map((m) => ({
        year: m.year,
        month: m.month,
    }));
    const directIssuanceRmIds = new Set(orderedRms.filter((rm) => rm.is_others).map((rm) => rm.id));

    // Reports and exports show the months the screen shows (`sales_history_view`), else the months
    // of Forecast Settings; the screen gets the display window.
    const [safetyWindowMonths, salesHistoryMonths] = await Promise.all([
        fetchSafetyWindowMonths(db),
        report ? (query.sales_history_view !== undefined ? Promise.resolve(Number(query.sales_history_view)) : fetchSalesHistoryMonths(db)) : Promise.resolve(DISPLAY_SALES_HISTORY_MONTHS),
    ]);

    const [forecasts, safetyStocks, currentStockRows, salesHistoryMap, preferredMap, recipeAvgMap, workOrders, corrections, openPoByRm, openPoMonthlyByRm, workOrderPoGapsByRm, visibilities, notesByRm] =
        await Promise.all([
            db.rMForecast.findMany({
                where: {
                    rm_id: { in: rmIds },
                    OR: readPeriods.map((m) => ({
                        year: m.year,
                        month: m.month,
                    })),
                },
            }),
            db.rMSafetyStock.findMany({
                where: {
                    rm_id: { in: rmIds },
                    OR: readPeriods.map((m) => ({
                        year: m.year,
                        month: m.month,
                    })),
                },
            }),
            loadOperationalRmStock(db, rmIds, anchorMonth, anchorYear),
            fetchSalesHistory(db, rmIds, anchorYear, anchorMonth, salesHistoryMonths, directIssuanceRmIds),
            fetchPreferredSupplierMap(db, rmIds),
            fetchRmAvgSales(db, rmIds, anchorYear, anchorMonth, safetyWindowMonths, directIssuanceRmIds),
            db.rMWorkOrder.findMany({
                where: { rm_id: { in: rmIds }, month: anchorMonth, year: anchorYear, ...GENERAL_WORK_ORDER_WHERE },
                select: { id: true, rm_id: true, status: true, quantity: true, version: true, approved_by: true, approved_at: true },
            }),
            db.rMRecommendationCorrection.findMany({
                where: { rm_id: { in: rmIds }, month: anchorMonth, year: anchorYear },
                select: { rm_id: true, quantity: true, reason: true, version: true, updated_by: true, updated_at: true },
            }),
            fetchOpenPoQuantityMap(db, rmIds),
            fetchOpenPoMonthlyMap(db, rmIds, anchorYear, anchorMonth),
            fetchWorkOrderPoGapMap(db, rmIds, anchorYear, anchorMonth),
            db.rMPlanningVisibility.findMany({
                where: { rm_id: { in: rmIds }, month: anchorMonth, year: anchorYear },
                select: { rm_id: true, hidden_at: true },
            }),
            // rm-notes N3: one note query per batch, for the read month.
            readRmNotes(db, rmIds, anchorMonth, anchorYear),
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
    const stockByRm = currentStockRows;
    const workOrderByRm = new Map(workOrders.map((row) => [row.rm_id, row]));
    const hiddenAtByRm = new Map(visibilities.map((row) => [row.rm_id, row.hidden_at]));
    const correctionByRm = new Map(corrections.map((row) => [row.rm_id, {
        quantity: row.quantity?.toNumber() ?? null, reason: row.reason, version: row.version,
        updated_by: row.updated_by, updated_at: row.updated_at,
    }]));

    // Others consumers keep the engine mapper (no planning overlay). Regular RM gets the planning overlay.
    // The planning inputs load before the mapper: BA2 needs the anchor flag to skip the buffer.
    const planning = !useDirectIssuance
        ? await Promise.all([
              fetchPlanningOverrideMap(db, rmIds, readPeriods),
              fetchPlanningFinalizedKeys(db, rmIds, readPeriods),
              loadRmPlanningSource(db, rmIds, {
                  month: anchorMonth,
                  year: anchorYear,
                  horizon,
              }, outletSafetyStock),
              fetchPlanningGroupMap(db, rmIds),
              loadQcRmStock(db, rmIds, anchorMonth, anchorYear),
              fetchProdevSupplyMap(db, rmIds),
          ])
        : null;
    const bufferFor = (rm: SelectedRM): RmForecastBufferContext =>
        rm.is_others || !planning?.[2].get(rm.id)?.anchor ? bufferContext : NO_RM_FORECAST_BUFFER;

    const batchItems: ResponseForecastRmDTO[] = orderedRms.map((rm) =>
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
            openPoMonthlyByRm.get(rm.id) ?? [],
            correctionByRm.get(rm.id) ?? null,
            bufferFor(rm),
            workOrderPoGapsByRm.get(rm.id) ?? [],
        ),
    );
    const lastStockByRm = await loadLastOperationalRmStock(db, orderedRms.map((rm) => rm.id), anchorMonth, anchorYear);
    orderedRms.forEach((rm, index) => {
        const response = batchItems[index];
        if (!response) return;
        response.note = notesByRm.get(rm.id) ?? null;
        // Paired-fg-stock N3: under PS1 the row stock is RM stock + FG contribution; applyRmPlanning below uses it.
        const stock = pairedPlanningStock(response.current_stock, planning?.[2].get(rm.id)?.pairedFgStock);
        response.current_stock = stock.stock;
        if (stock.paired_fg_stock) response.paired_fg_stock = stock.paired_fg_stock;
        // rm-stock BR9: a Kertas Tester member shows the paired FG stock, so it has no RM last balance.
        response.stock_last_balance = planning?.[2].get(rm.id)?.anchor?.role === "MEMBER" ? null : lastStockByRm.get(rm.id) ?? null;
    });

    if (planning) {
        const [overrideMap, lockedKeys, planningSource, groupMap, qcByRm, prodevSupplyByRm] = planning;
        orderedRms.forEach((rm, index) => {
            const response = batchItems[index];
            if (!response) return;
            const sourceEntry = planningSource.get(rm.id);
            // BR7: the RM of a valid anchor group use the FG forecast path in both modes.
            // Others RM have no BOM, so they always plan from their own RM forecast.
            const mode = !rm.is_others && (fgForecastActive || sourceEntry?.anchor) ? "FG_BOM" : "RM_ENGINE";
            const sourceMonthly =
                mode === "FG_BOM"
                    ? readMonths.map((_, i) => sourceEntry?.monthly[i]?.toNumber() ?? 0)
                    : readMonths.map((period) => {
                          const row = (forecastsByRm.get(rm.id) ?? []).find(
                              (f) => f.month === period.month && f.year === period.year,
                          );
                          return bufferedStoredFinal(bufferFor(rm), row);
                      });
            const groupInfo = groupMap.get(rm.id);
            applyRmPlanning(response, {
                rm,
                monthsWindow,
                readMonths,
                sourceMonthly,
                // rm-model-safety BR11: the RM safety passes the BOM guard, so a value above the bound answers 400.
                sourceSafety:
                    mode === "FG_BOM"
                        ? (sourceEntry ? bomDecimalToNumber(sourceEntry.safety) : 0)
                        : response.effective_safety_stock,
                overrides: overrideMap,
                locked: lockedKeys,
                workOrder: workOrderByRm.get(rm.id) ?? null,
                hiddenAt: hiddenAtByRm.get(rm.id) ?? null,
                mode,
                group: groupInfo?.group ?? null,
                supplierPriorityValid: groupInfo?.supplierPriorityValid ?? false,
                purchaseCategory: groupInfo?.purchaseCategory ?? null,
                anchor: sourceEntry?.anchor,
                inQc: qcByRm.get(rm.id) ?? 0,
                prodevSupply: prodevSupplyByRm.get(rm.id),
            });
        });
    }

        items.push(...batchItems);
    }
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
        where: { slug: rmSlug, deleted_at: null },
        select: { ...RM_SELECT },
    });
    if (!rm) throw new NotFoundError("RM tidak ditemukan / tidak eligible forecast");

    const rm_id = rm.id;
    const salesHistoryMonths = DISPLAY_SALES_HISTORY_MONTHS;
    const [safetyWindowMonths, fgForecastActive] = await Promise.all([
        fetchSafetyWindowMonths(db),
        fetchFgForecastActive(db),
    ]);

    // Active mode projects from the FG BOM and does not require an RMForecast
    // row; nonactive keeps the existing "must be run first" behavior.
    // A group RM follows the FG path in both modes and needs no RM run (AC6b).
    const inValidGroup = fgForecastActive ? false : (await loadValidAnchorGroups(db, [rm_id])).length > 0;
    const usesFgBom = !rm.is_others && (fgForecastActive || inValidGroup);
    // BA2: an anchor group RM never gets the buffer (inValidGroup is false while FG Forecast is active, which BA1 covers).
    const bufferContext = inValidGroup && !rm.is_others
        ? NO_RM_FORECAST_BUFFER
        : await loadRmForecastBufferContext(db, fgForecastActive);
    if (!usesFgBom) {
        const anchorForecast = await db.rMForecast.findFirst({
            where: { rm_id, month, year },
        });
        if (!anchorForecast)
            throw new NotFoundError("Forecast RM untuk periode ini belum di-run");
    }

    const monthsWindow = Array.from({ length: horizon }, (_, i) =>
        shiftMonth(year, month, i),
    );
    const readMonths = Array.from({ length: Math.max(horizon, 2) }, (_, i) =>
        shiftMonth(year, month, i),
    );
    const readPeriods = readMonths.map((m) => ({
        year: m.year,
        month: m.month,
    }));
    const directIssuanceRmIds = new Set(rm.is_others ? [rm_id] : []);

    const [forecasts, safetyStocks, currentStockRows, salesHistoryMap, preferredMap, recipeAvgMap, workOrder, correction, openPoByRm, openPoMonthlyByRm, workOrderPoGapsByRm, visibility] =
        await Promise.all([
            db.rMForecast.findMany({
                where: {
                    rm_id,
                    OR: readPeriods.map((m) => ({
                        year: m.year,
                        month: m.month,
                    })),
                },
            }),
            db.rMSafetyStock.findMany({
                where: {
                    rm_id,
                    OR: readPeriods.map((m) => ({
                        year: m.year,
                        month: m.month,
                    })),
                },
            }),
            loadOperationalRmStock(db, [rm_id], month, year),
            fetchSalesHistory(db, [rm_id], year, month, salesHistoryMonths, directIssuanceRmIds),
            fetchPreferredSupplierMap(db, [rm_id]),
            fetchRmAvgSales(db, [rm_id], year, month, safetyWindowMonths, directIssuanceRmIds),
            db.rMWorkOrder.findFirst({
                where: { rm_id, month, year, ...GENERAL_WORK_ORDER_WHERE },
                select: { id: true, status: true, quantity: true, version: true, approved_by: true, approved_at: true },
            }),
            db.rMRecommendationCorrection.findUnique({
                where: { rm_id_month_year: { rm_id, month, year } },
                select: { quantity: true, reason: true, version: true, updated_by: true, updated_at: true },
            }),
            fetchOpenPoQuantityMap(db, [rm_id]),
            fetchOpenPoMonthlyMap(db, [rm_id], year, month),
            fetchWorkOrderPoGapMap(db, [rm_id], year, month),
            db.rMPlanningVisibility.findUnique({
                where: { rm_id_month_year: { rm_id, month, year } },
                select: { hidden_at: true },
            }),
        ]);

    const ssByPeriod = new Map<string, RMSafetyStockRow>();
    for (const s of safetyStocks) {
        ssByPeriod.set(`${s.month}|${s.year}`, s);
    }

    const response = buildForecastRmResponse(
        rm,
        monthsWindow,
        forecasts,
        ssByPeriod,
        salesHistoryMap.get(rm_id) ?? makeZeroSalesHistory(salesHistoryMonths),
        currentStockRows.get(rm_id) ?? 0,
        preferredMap.get(rm_id)?.leadTime ?? null,
        preferredMap.get(rm_id)?.moq ?? 0,
        recipeAvgMap.get(rm_id) ?? 0,
        workOrder,
        fgForecastActive,
        openPoByRm.get(rm_id) ?? 0,
        openPoMonthlyByRm.get(rm_id) ?? [],
        correction ? {
            quantity: correction.quantity?.toNumber() ?? null, reason: correction.reason,
            version: correction.version, updated_by: correction.updated_by, updated_at: correction.updated_at,
        } : null,
        bufferContext,
        workOrderPoGapsByRm.get(rm_id) ?? [],
    );

    const mode = usesFgBom ? "FG_BOM" : "RM_ENGINE";
    const [overrideMap, lockedKeys, planningSource, groupMap, qcByRm, prodevSupplyByRm] = await Promise.all([
        fetchPlanningOverrideMap(db, [rm_id], readPeriods),
        fetchPlanningFinalizedKeys(db, [rm_id], readPeriods),
        loadRmPlanningSource(db, [rm_id], { month, year, horizon }),
        fetchPlanningGroupMap(db, [rm_id]),
        loadQcRmStock(db, [rm_id], month, year),
        fetchProdevSupplyMap(db, [rm_id]),
    ]);
    const sourceEntry = planningSource.get(rm_id);
    // Paired-fg-stock N3: the same stock as the list row; applyRmPlanning below uses it.
    const stock = pairedPlanningStock(response.current_stock, sourceEntry?.pairedFgStock);
    response.current_stock = stock.stock;
    if (stock.paired_fg_stock) response.paired_fg_stock = stock.paired_fg_stock;
    // rm-stock BR9: the same last balance as the list row.
    response.stock_last_balance = sourceEntry?.anchor?.role === "MEMBER"
        ? null
        : (await loadLastOperationalRmStock(db, [rm_id], month, year)).get(rm_id) ?? null;
    const sourceMonthly =
        mode === "FG_BOM"
            ? readMonths.map((_, i) => sourceEntry?.monthly[i]?.toNumber() ?? 0)
            : readMonths.map((period) => {
                  const row = forecasts.find(
                      (f) => f.month === period.month && f.year === period.year,
                  );
                  return bufferedStoredFinal(bufferContext, row);
              });
    applyRmPlanning(response, {
        rm,
        monthsWindow,
        readMonths,
        sourceMonthly,
        // rm-model-safety BR11: the same BOM guard as the list row.
        sourceSafety:
            mode === "FG_BOM"
                ? (sourceEntry ? bomDecimalToNumber(sourceEntry.safety) : 0)
                : response.effective_safety_stock,
        overrides: overrideMap,
        locked: lockedKeys,
        workOrder: workOrder ? { id: workOrder.id } : null,
        hiddenAt: visibility?.hidden_at ?? null,
        mode,
        group: groupMap.get(rm_id)?.group ?? null,
        supplierPriorityValid: groupMap.get(rm_id)?.supplierPriorityValid ?? false,
        purchaseCategory: groupMap.get(rm_id)?.purchaseCategory ?? null,
        anchor: sourceEntry?.anchor,
        inQc: qcByRm.get(rm_id) ?? 0,
        prodevSupply: prodevSupplyByRm.get(rm_id),
    });
    return response;
};

type OpenPoLineRow = {
    po_slug: string;
    po_number: string | null;
    po_status: "ORDERED" | "PARTIALLY_RECEIVED";
    po_date: Date;
    expected_delivery_date: Date | null;
    supplier_name: string;
    ordered_qty: Prisma.Decimal;
    received_qty: Prisma.Decimal;
    open_qty: Prisma.Decimal;
    uom: string | null;
    total_count: number;
};

export const getForecastRmOpenPo = async (
    db: ForecastRmReadDb,
    rmSlug: string,
    query: QueryForecastRmOpenPoDTO,
): Promise<PaginatedResponse<ResponseForecastRmOpenPoDTO, QueryForecastRmOpenPoDTO>> => {
    const rm = await db.rawMaterial.findFirst({
        where: { slug: rmSlug, deleted_at: null },
        select: { id: true },
    });
    if (!rm) throw new NotFoundError("RM tidak ditemukan / tidak eligible forecast");

    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 25));
    const monthStart = monthDate(query.year, query.month);
    const next = shiftMonth(query.year, query.month, 1);
    const monthEnd = monthDate(next.year, next.month);

    const rows = await db.$queryRaw<OpenPoLineRow[]>(Prisma.sql`
        WITH scoped_items AS (
            SELECT
                poi.id,
                poi.ordered_qty,
                poi.cancelled_qty,
                poi.rm_uom_snapshot,
                po.slug AS po_slug,
                po.po_number,
                po.po_number_sort,
                po.status::text AS po_status,
                po.po_date,
                COALESCE(poi.expected_delivery_date, po.expected_delivery_date)
                    AS expected_delivery_date,
                s.name AS supplier_name
            FROM purchase_order_items poi
            JOIN purchase_orders po ON po.id = poi.po_id
            JOIN suppliers s ON s.id = po.supplier_id
            WHERE poi.rm_id = ${rm.id}
              AND ${OPEN_PO_STATUS}
              AND po.po_date >= ${monthStart}
              AND po.po_date < ${monthEnd}
        ),
        ${OPEN_PO_COVERAGE},
        lines AS (
            SELECT
                si.id AS po_item_id,
                si.po_slug,
                si.po_number,
                si.po_number_sort,
                si.po_status,
                si.po_date,
                si.expected_delivery_date,
                si.supplier_name,
                si.rm_uom_snapshot AS uom,
                si.ordered_qty - si.cancelled_qty AS ordered_qty,
                sc.supplier_received_qty AS received_qty,
                sc.open_qty AS open_qty
            FROM scoped_items si
            JOIN supplier_coverage sc ON sc.po_item_id = si.id
        )
        SELECT
            lines.po_slug,
            lines.po_number,
            lines.po_status,
            lines.po_date,
            lines.expected_delivery_date,
            lines.supplier_name,
            lines.uom,
            lines.ordered_qty,
            lines.received_qty,
            lines.open_qty,
            COUNT(*) OVER()::int AS total_count
        FROM lines
        WHERE lines.open_qty > 0
        ORDER BY lines.po_date ASC, lines.po_number_sort ASC NULLS LAST, lines.po_item_id ASC
        LIMIT ${take} OFFSET ${skip}
    `);

    const items: ResponseForecastRmOpenPoDTO[] = rows.map((row) => ({
        po_slug: row.po_slug,
        po_number: row.po_number,
        po_status: row.po_status,
        po_date: row.po_date,
        expected_delivery_date: row.expected_delivery_date,
        supplier_name: row.supplier_name,
        ordered_qty: Number(row.ordered_qty),
        received_qty: Number(row.received_qty),
        open_qty: Number(row.open_qty),
        uom: row.uom,
    }));

    const firstRow = rows[0];
    if (firstRow) {
        return { items, total: firstRow.total_count, page, take, query };
    }

    const countRows = await db.$queryRaw<Array<{ total_count: number }>>(Prisma.sql`
        WITH scoped_items AS (
            SELECT poi.id, poi.ordered_qty, poi.cancelled_qty
            FROM purchase_order_items poi
            JOIN purchase_orders po ON po.id = poi.po_id
            WHERE poi.rm_id = ${rm.id}
              AND ${OPEN_PO_STATUS}
              AND po.po_date >= ${monthStart}
              AND po.po_date < ${monthEnd}
        ),
        ${OPEN_PO_COVERAGE}
        SELECT COUNT(*)::int AS total_count
        FROM scoped_items si
        JOIN supplier_coverage sc ON sc.po_item_id = si.id
        WHERE sc.open_qty > 0
    `);

    return { items, total: countRows[0]?.total_count ?? 0, page, take, query };
};
