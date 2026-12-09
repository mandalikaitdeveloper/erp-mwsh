import { readItemNotes } from "./rm-note.read.shared.js";
import { loadForecastSafetySettings } from "../../internal/forecast.safety-scope.shared.js";
import { NotFoundError } from "../../../../../lib/errors.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../../types/index.js";
import type {
    QueryForecastRmDTO,
    QueryForecastRmOpenPoDTO,
    ResponseForecastRmDTO,
    ResponseForecastRmOpenPoDTO,
} from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { ForecastRmReadDb } from "./rm-forecast.db.shared.js";
import { buildForecastRmResponse, buildSalesHistoryMap, type RMSafetyStockRow } from "./rm-forecast.mapper.utils.js";
import { NO_RM_FORECAST_BUFFER } from "../buffer/buffer.read.shared.js";
import { GENERAL_WORK_ORDER_WHERE } from "./rm-work-order-source.shared.js";
import { applyRmPlanning, fetchPlanningFinalizedKeys, fetchPlanningOverrideMap } from "./rm-planning.read.shared.js";
import { resolveItemPlanningGroups } from "./rm-planning.item-scope.shared.js";
import { EXCLUDED_FORECAST_SKUS } from "@erp/shared/forecast/rm/planning-constants";
import { fetchItemPlanningScope, splitRmCategorySlugs } from "./rm-planning.scope.shared.js";
import { loadItemPlanningSource, needOfMonth, type ItemPlanningNeed } from "./rm-planning.source.shared.js";
import { shiftMonth } from "../../internal/forecast.period.utils.js";
import { loadLiveStockOfItems } from "../../internal/forecast.stock.shared.js";
import {
    PLAN_ITEM_SELECT,
    toSelectedPlanItem,
    type ForecastRmPeriod,
    type SelectedPlanItem,
} from "./rm-forecast.types.shared.js";

const DEFAULT_FORECAST_HORIZON = 4;

// The screens filter the shown months themselves (the Forecast FG display filter), like Forecast FG.
const DISPLAY_SALES_HISTORY_MONTHS = 13;

const BATCH_SIZE = 1000;

const ITEM_NOT_FOUND = "Item tidak ditemukan / tidak eligible forecast";

type RowContext = {
    monthsWindow: ForecastRmPeriod[];
    readMonths: ForecastRmPeriod[];
    anchor: ForecastRmPeriod;
    salesHistoryMonths: number;
    needs: ReadonlyMap<string, ItemPlanningNeed>;
};

/**
 * One batched read per table for a page of items, then one response row per item (D09, BR3). Every table is read with
 * `item_id`, so old RM rows never match. Open PO and the Prodev supply adjustment are 0 for items until S4 and S9 (BR9),
 * so they are not read.
 */
const buildItemRows = async (
    db: ForecastRmReadDb,
    items: readonly SelectedPlanItem[],
    ctx: RowContext,
): Promise<ResponseForecastRmDTO[]> => {
    if (items.length === 0) return [];
    const ids = items.map((item) => item.id);
    const readPeriods = ctx.readMonths.map((month) => ({ year: month.year, month: month.month }));
    const { anchor } = ctx;
    const anchorPeriod = { month: anchor.month, year: anchor.year };

    const [forecasts, safetyStocks, stockById, suppliers, workOrders, corrections, visibilities, notes, overrides, locked, groups] =
        await Promise.all([
            db.rMForecast.findMany({ where: { item_id: { in: ids }, OR: readPeriods } }),
            db.rMSafetyStock.findMany({ where: { item_id: { in: ids }, OR: readPeriods } }),
            loadLiveStockOfItems(db, ids),
            db.itemSupplier.findMany({
                where: { item_id: { in: ids }, is_preferred: true },
                select: { item_id: true, lead_time: true, min_buy: true },
                orderBy: { id: "asc" },
            }),
            db.rMWorkOrder.findMany({
                where: { item_id: { in: ids }, ...anchorPeriod, ...GENERAL_WORK_ORDER_WHERE },
                select: { id: true, item_id: true, status: true, quantity: true, version: true, approved_by: true, approved_at: true },
            }),
            db.rMRecommendationCorrection.findMany({
                where: { item_id: { in: ids }, ...anchorPeriod },
                select: { item_id: true, quantity: true, reason: true, version: true, updated_by: true, updated_at: true },
            }),
            db.rMPlanningVisibility.findMany({ where: { item_id: { in: ids }, ...anchorPeriod }, select: { item_id: true, hidden_at: true } }),
            // rm-notes N3: one note query per batch, for the read month.
            readItemNotes(db, ids, anchor.month, anchor.year),
            fetchPlanningOverrideMap(db, ids, readPeriods),
            fetchPlanningFinalizedKeys(db, ids, readPeriods),
            resolveItemPlanningGroups(db, items.map((item) => ({ id: item.id, sku: item.sku, type: item.type, plan_purchase: item.plan_purchase }))),
        ]);

    const forecastsByItem = new Map<string, typeof forecasts>();
    for (const forecast of forecasts) {
        if (forecast.item_id === null) continue;
        forecastsByItem.set(forecast.item_id, [...(forecastsByItem.get(forecast.item_id) ?? []), forecast]);
    }
    const safetyByItem = new Map<string, Map<string, RMSafetyStockRow>>();
    for (const stock of safetyStocks) {
        if (stock.item_id === null) continue;
        const inner = safetyByItem.get(stock.item_id) ?? new Map<string, RMSafetyStockRow>();
        inner.set(`${stock.month}|${stock.year}`, stock);
        safetyByItem.set(stock.item_id, inner);
    }
    const supplierByItem = new Map<string, { leadTime: number | null; moq: number }>();
    for (const supplier of suppliers) {
        if (!supplierByItem.has(supplier.item_id)) supplierByItem.set(supplier.item_id, { leadTime: supplier.lead_time, moq: Number(supplier.min_buy ?? 0) });
    }
    const workOrderByItem = new Map(workOrders.flatMap((row) => (row.item_id === null ? [] : [[row.item_id, row] as const])));
    const hiddenAtByItem = new Map(visibilities.flatMap((row) => (row.item_id === null ? [] : [[row.item_id, row.hidden_at] as const])));
    const correctionByItem = new Map(corrections.flatMap((row) => (row.item_id === null ? [] : [[row.item_id, {
        quantity: row.quantity?.toNumber() ?? null, reason: row.reason, version: row.version,
        updated_by: row.updated_by, updated_at: row.updated_at,
    }] as const])));
    // The usage history of items (BR23, BR24) belongs to the RM engine (S3b-2); FG mode reads no usage, so every period is 0.
    const historyPeriods = Array.from({ length: ctx.salesHistoryMonths }, (_, index) =>
        shiftMonth(anchor.year, anchor.month, -(ctx.salesHistoryMonths - index)));
    const historyByItem = buildSalesHistoryMap(ids, historyPeriods, new Map());

    return items.map((item) => {
        const workOrder = workOrderByItem.get(item.id) ?? null;
        const need = ctx.needs.get(item.id);
        const response = buildForecastRmResponse(
            item,
            ctx.monthsWindow,
            forecastsByItem.get(item.id) ?? [],
            safetyByItem.get(item.id) ?? new Map(),
            historyByItem.get(item.id) ?? [],
            stockById.get(item.id) ?? 0,
            supplierByItem.get(item.id)?.leadTime ?? null,
            supplierByItem.get(item.id)?.moq ?? 0,
            0,
            workOrder,
            true,
            0,
            [],
            correctionByItem.get(item.id) ?? null,
            NO_RM_FORECAST_BUFFER,
            [],
        );
        response.note = notes.get(item.id) ?? null;
        const groupInfo = groups.get(item.id);
        applyRmPlanning(response, {
            item,
            monthsWindow: ctx.monthsWindow,
            readMonths: ctx.readMonths,
            sourceMonthly: ctx.readMonths.map((_, index) => needOfMonth(need, index)),
            sourceSafety: need?.safety ?? 0,
            overrides,
            locked,
            workOrder: workOrder ? { id: workOrder.id } : null,
            hiddenAt: hiddenAtByItem.get(item.id) ?? null,
            mode: "FG_BOM",
            group: groupInfo?.group ?? null,
            // An item has at most one preferred supplier (ID8): the bucket is valid when that row exists.
            supplierPriorityValid: (groupInfo?.purchaseCategory ?? null) !== null,
            purchaseCategory: groupInfo?.purchaseCategory ?? null,
        });
        return response;
    });
};

export const getForecastRm = async (
    db: ForecastRmReadDb,
    query: QueryForecastRmDTO,
    /** `safetySettings`: the settings a report already read in its snapshot, so the request reads them once (N5). */
    report?: { selected?: readonly string[]; maxRows: number; safetySettings?: Awaited<ReturnType<typeof loadForecastSafetySettings>> },
): Promise<PaginatedResponse<ResponseForecastRmDTO, QueryForecastRmDTO>> => {
    const now = new Date();
    const anchorMonth = query.start_month !== undefined ? Number(query.start_month) : now.getUTCMonth() + 1;
    const anchorYear = query.start_year !== undefined ? Number(query.start_year) : now.getUTCFullYear();
    const horizon = Number(query.horizon ?? DEFAULT_FORECAST_HORIZON);
    const monthsWindow = Array.from({ length: horizon }, (_, i) => shiftMonth(anchorYear, anchorMonth, i));
    // The planning needs the first two months for the comparison even when the displayed horizon is one.
    const readMonths = Array.from({ length: Math.max(horizon, 2) }, (_, i) => shiftMonth(anchorYear, anchorMonth, i));
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 25));
    const page = Number(query.page ?? 1);
    const settings = report?.safetySettings ?? await loadForecastSafetySettings(db);
    // S3b-1: only the FG mode plans items. With FG Forecast inactive the list is empty (RM_ENGINE is S3b-2).
    if (!settings.fgForecastActive) return { items: [], total: 0, page, take, query };

    const needs = await loadItemPlanningSource(
        db,
        { month: anchorMonth, year: anchorYear, horizon: readMonths.length },
        { temporaryView: query.temporary_view === true },
    );
    const scope = await fetchItemPlanningScope(db, {
        search: query.search,
        categorySlugs: splitRmCategorySlugs(query.category_slugs),
        group: query.group,
        visibility: query.visibility ?? "ALL",
        status: query.status,
        workOrderReview: query.work_order_review,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder ?? "asc",
        anchor: { month: anchorMonth, year: anchorYear },
        others: query.is_others === true,
        needs,
        report,
        skip,
        take,
    });
    if (scope.total === 0) return { items: [], total: 0, page, take, query };

    // Reports and exports show the months the screen shows (`sales_history_view`), else the months of Forecast Settings.
    const salesHistoryMonths = report
        ? (query.sales_history_view !== undefined ? Number(query.sales_history_view) : settings.salesHistoryMonths)
        : DISPLAY_SALES_HISTORY_MONTHS;
    const rowContext: RowContext = {
        monthsWindow, readMonths, anchor: { month: anchorMonth, year: anchorYear }, salesHistoryMonths, needs,
    };
    const items: ResponseForecastRmDTO[] = [];
    for (let offset = 0; offset < scope.items.length; offset += BATCH_SIZE) {
        const batchIds = scope.items.slice(offset, offset + BATCH_SIZE).map((item) => item.id);
        const rows = await db.item.findMany({ where: { id: { in: batchIds } }, select: PLAN_ITEM_SELECT });
        const byId = new Map(rows.map((row) => [row.id, toSelectedPlanItem(row)]));
        const ordered = batchIds.flatMap((id) => { const row = byId.get(id); return row ? [row] : []; });
        items.push(...await buildItemRows(db, ordered, rowContext));
    }
    return { items, total: scope.total, page, take, query };
};

/**
 * The planned item of a detail or drill-down read: live, RM or FG with "Rencanakan Pembelian", not excluded, and (BR1,
 * BR3) FG Forecast active. An unknown id, an item in Trash, and an FG item without the flag answer 404.
 */
const loadPlannedItem = async (db: ForecastRmReadDb, itemId: string): Promise<SelectedPlanItem> => {
    const row = await db.item.findFirst({
        where: {
            id: itemId,
            deleted_at: null,
            sku: { notIn: [...EXCLUDED_FORECAST_SKUS] },
            OR: [{ type: "RM" }, { type: "FG", plan_purchase: true }],
        },
        select: PLAN_ITEM_SELECT,
    });
    if (!row) throw new NotFoundError(ITEM_NOT_FOUND);
    return toSelectedPlanItem(row);
};

export const getForecastRmDetail = async (
    db: ForecastRmReadDb,
    itemId: string,
    month: number,
    year: number,
    horizon = DEFAULT_FORECAST_HORIZON,
    temporaryView = false,
): Promise<ResponseForecastRmDTO> => {
    const item = await loadPlannedItem(db, itemId);
    const settings = await loadForecastSafetySettings(db);
    // S3b-1: the FG mode only. A detail read with FG Forecast inactive finds no planned item.
    if (!settings.fgForecastActive) throw new NotFoundError(ITEM_NOT_FOUND);

    const monthsWindow = Array.from({ length: horizon }, (_, i) => shiftMonth(year, month, i));
    const readMonths = Array.from({ length: Math.max(horizon, 2) }, (_, i) => shiftMonth(year, month, i));
    const needs = await loadItemPlanningSource(db, { month, year, horizon: readMonths.length }, { temporaryView });
    // BR1: an item outside the need source of the request is not in Recommendation, as in the list.
    if (!needs.has(item.id)) throw new NotFoundError(ITEM_NOT_FOUND);
    const [row] = await buildItemRows(db, [item], {
        monthsWindow, readMonths, anchor: { month, year }, salesHistoryMonths: DISPLAY_SALES_HISTORY_MONTHS, needs,
    });
    if (!row) throw new NotFoundError(ITEM_NOT_FOUND);
    return row;
};

/**
 * Open PO drill-down of an item. An item has no Open PO until S4 (BR9), so the page is empty; the item must be a planned
 * item in the need source of the period (404 otherwise), as the detail read.
 */
export const getForecastRmOpenPo = async (
    db: ForecastRmReadDb,
    itemId: string,
    query: QueryForecastRmOpenPoDTO,
): Promise<PaginatedResponse<ResponseForecastRmOpenPoDTO, QueryForecastRmOpenPoDTO>> => {
    const item = await loadPlannedItem(db, itemId);
    const needs = await loadItemPlanningSource(db, { month: query.month, year: query.year, horizon: DEFAULT_FORECAST_HORIZON });
    if (!needs.has(item.id)) throw new NotFoundError(ITEM_NOT_FOUND);
    const page = Number(query.page ?? 1);
    const { take } = GetPagination(page, Number(query.take ?? 25));
    return { items: [], total: 0, page, take, query };
};
