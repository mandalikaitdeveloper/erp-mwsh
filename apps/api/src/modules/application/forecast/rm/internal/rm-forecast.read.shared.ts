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
import { bufferedStoredFinal, loadRmForecastBufferContext, type RmForecastBufferContext } from "../buffer/buffer.read.shared.js";
import { GENERAL_WORK_ORDER_WHERE } from "./rm-work-order-source.shared.js";
import { applyRmPlanning, fetchPlanningFinalizedKeys, fetchPlanningOverrideMap } from "./rm-planning.read.shared.js";
import { resolveItemPlanningGroups } from "./rm-planning.item-scope.shared.js";
import { EXCLUDED_FORECAST_SKUS } from "@erp/shared/forecast/rm/planning-constants";
import { fetchItemPlanningScope, splitRmCategorySlugs } from "./rm-planning.scope.shared.js";
import { loadItemPlanningSource, needOfMonth, type ItemPlanningNeed } from "./rm-planning.source.shared.js";
import { shiftMonth } from "../../internal/forecast.period.utils.js";
import { loadLiveStockOfItems } from "../../internal/forecast.stock.shared.js";
import { fetchItemOpenPoLines, fetchItemOpenPoMonthlyMap, fetchItemOpenPoQuantityMap, fetchItemWorkOrderPoGapMap, fetchItemWorkOrderUnboughtMap, fetchProdevSupplyMap } from "./rm-open-po.shared.js";
import {
    PLAN_ITEM_SELECT,
    toSelectedPlanItem,
    type ForecastRmPeriod,
    type SalesHistory,
    type SelectedPlanItem,
} from "./rm-forecast.types.shared.js";
import { itemUsageTotal, loadItemUsageMap } from "./rm-usage.shared.js";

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
    /**
     * RM_ENGINE (FG Forecast inactive): the months of the safety window average (BR9). `null` is the FG mode (FG_BOM),
     * where the safety comes from the BOM source and the usage history is not read.
     */
    engineSafetyWindowMonths: number | null;
    /** The safety window of Forecast Settings in every mode: the FG mode reads it for the display average (S12e BR24). */
    safetyWindowMonths: number;
    /** The buffer of the request (BA1, BA2): enabled only in RM_ENGINE (FG Forecast inactive); the FG mode never buffers. */
    buffer: RmForecastBufferContext;
};

/**
 * The usage of the planned items for the history months and the safety window, in one batched read (D09, BR8).
 * `BOM_ONLY` (S12e BR24, the `main` source of the FG mode) counts only the FG item issuance × the item recipe line.
 */
const loadEngineUsage = async (
    db: ForecastRmReadDb,
    ids: string[],
    ctx: RowContext,
    windowMonths: number,
    source: "ISSUANCE_AND_BOM" | "BOM_ONLY" = "ISSUANCE_AND_BOM",
): Promise<{ history: Map<string, SalesHistory>; averages: Map<string, number> }> => {
    const { anchor } = ctx;
    const back = (count: number): ForecastRmPeriod[] =>
        Array.from({ length: count }, (_, index) => shiftMonth(anchor.year, anchor.month, -(count - index)));
    const historyPeriods = back(ctx.salesHistoryMonths);
    const windowPeriods = back(windowMonths);
    const unique = new Map([...historyPeriods, ...windowPeriods].map((period) => [`${period.year}|${period.month}`, period] as const));
    const loaded = await loadItemUsageMap(db, ids, [...unique.values()]);
    const usage = source === "BOM_ONLY"
        ? new Map([...loaded].map(([key, parts]) => [key, { issuance: 0, component_usage: parts.component_usage }] as const))
        : loaded;
    const asParts = new Map([...usage].map(([key, parts]) => [key, { rm_issuance: parts.issuance, bom_usage: parts.component_usage }] as const));
    const averages = new Map(ids.map((id) => [
        id,
        windowPeriods.reduce((sum, period) => sum + itemUsageTotal(usage.get(`${id}|${period.year}|${period.month}`)), 0) / windowMonths,
    ] as const));
    return { history: buildSalesHistoryMap(ids, historyPeriods, asParts), averages };
};

/**
 * One batched read per table for a page of items, then one response row per item (D09, BR3). Every table is read with
 * `item_id`, so old RM rows never match. Open PO of an item is the open quantity of its PO lines in the item unit
 * (po-qc-items BR17, one read per page). The Prodev reservation and finished supply of items come from item Prodev Work
 * Orders (S9a BR13, one read per page).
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

    const [forecasts, safetyStocks, stockById, suppliers, workOrders, corrections, visibilities, notes, overrides, locked, groups, openPoById, prodevSupplyById, openPoMonthlyById, workOrderPoGapsById, workOrderUnboughtById] =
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
                // R22: `_count` joins in the same statement, so a page runs one WO read whatever its rows (D09).
                select: {
                    id: true, item_id: true, status: true, quantity: true, version: true, approved_by: true, approved_at: true, priority: true,
                    _count: { select: { po_allocations: true } },
                },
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
            fetchItemOpenPoQuantityMap(db, ids),
            fetchProdevSupplyMap(db, ids),
            // S12e BR23: the monthly Open PO and the Work Order PO gaps of `main`, on item PO lines (one read each per page).
            fetchItemOpenPoMonthlyMap(db, ids, anchor.year, anchor.month),
            fetchItemWorkOrderPoGapMap(db, ids, anchor.year, anchor.month),
            // PU2 BR25: General WO months before the current business month that are not fully bought (one read per page).
            fetchItemWorkOrderUnboughtMap(db, ids, anchor.year, anchor.month),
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
    // The usage of items (BR23, BR24) is the history and the safety window average of the RM engine mode only; the FG
    // mode reads no usage, so every history period is 0.
    const engineUsage = ctx.engineSafetyWindowMonths === null
        ? null
        : await loadEngineUsage(db, ids, ctx, ctx.engineSafetyWindowMonths);
    // S12e BR24: the FG mode shows the BOM usage (FG item issuance × recipe line) in the history and the recipe safety
    // average, as `main` (BOM_ONLY). Display only: the mapper still gets 0 for the average, so `applyRmPlanning` plans
    // from the BOM need and the stored FG safety, and `engineUsage` stays null as the FG mode flag.
    const displayUsage = engineUsage ?? await loadEngineUsage(db, ids, ctx, ctx.safetyWindowMonths, "BOM_ONLY");
    const historyByItem = displayUsage.history;

    return items.map((item) => {
        const found = workOrderByItem.get(item.id);
        const workOrder = found ? { ...found, allocation_count: found._count.po_allocations } : null;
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
            engineUsage?.averages.get(item.id) ?? 0,
            workOrder,
            engineUsage === null,
            openPoById.get(item.id) ?? 0,
            openPoMonthlyById.get(item.id) ?? [],
            correctionByItem.get(item.id) ?? null,
            ctx.buffer,
            workOrderPoGapsById.get(item.id) ?? [],
            workOrderUnboughtById.get(item.id) ?? [],
        );
        response.note = notes.get(item.id) ?? null;
        if (engineUsage === null) response.recipe_safety_stock_avg = displayUsage.averages.get(item.id) ?? 0;
        const groupInfo = groups.get(item.id);
        applyRmPlanning(response, {
            item,
            monthsWindow: ctx.monthsWindow,
            readMonths: ctx.readMonths,
            // BA6: RM_ENGINE holds the buffered final of every read month, from the stored row, so the buffer applies once
            // (the mapper buffers the same stored row for `monthly_data`). The FG mode keeps the BOM need.
            sourceMonthly: engineUsage === null
                ? ctx.readMonths.map((_, index) => needOfMonth(need, index))
                : ctx.readMonths.map((month) => bufferedStoredFinal(
                    ctx.buffer,
                    forecastsByItem.get(item.id)?.find((row) => row.month === month.month && row.year === month.year),
                )),
            // RM_ENGINE: the BR9 safety (regular = the window average; Others = the average × % Safety) the mapper computed.
            sourceSafety: engineUsage === null ? need?.safety ?? 0 : response.effective_safety_stock,
            overrides,
            locked,
            workOrder: workOrder ? { id: workOrder.id } : null,
            hiddenAt: hiddenAtByItem.get(item.id) ?? null,
            mode: engineUsage === null ? "FG_BOM" : "RM_ENGINE",
            group: groupInfo?.group ?? null,
            // An item has at most one preferred supplier (ID8): the bucket is valid when that row exists.
            supplierPriorityValid: (groupInfo?.purchaseCategory ?? null) !== null,
            purchaseCategory: groupInfo?.purchaseCategory ?? null,
            prodevSupply: prodevSupplyById.get(item.id),
        });
        return response;
    });
};

/**
 * Order keys of the RM_ENGINE default order (issuance-mode BR9): the usage of the month before the read period in the
 * month-0 slot, which the item scope reads as the need of the anchor month. One batched read (D09).
 */
const loadEngineOrderKeys = async (
    db: ForecastRmReadDb,
    itemIds: string[],
    reference: ForecastRmPeriod,
): Promise<Map<string, ItemPlanningNeed>> => {
    const usage = await loadItemUsageMap(db, itemIds, [reference]);
    return new Map(itemIds.map((id) => [
        id,
        { monthly: [{ month: reference.month, year: reference.year, value: itemUsageTotal(usage.get(`${id}|${reference.year}|${reference.month}`)) }], safety: 0 },
    ] as const));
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
    const engine = !settings.fgForecastActive;
    // N2, D09: one buffer read per request; none while FG Forecast is active (BA1).
    const buffer = await loadRmForecastBufferContext(db, settings.fgForecastActive);

    const needs = await loadItemPlanningSource(
        db,
        { month: anchorMonth, year: anchorYear, horizon: readMonths.length },
        { temporaryView: query.temporary_view === true, fgForecastActive: settings.fgForecastActive },
    );
    // RM_ENGINE default order (issuance-mode BR9): the usage of the month before the read period. The `need_produce`
    // sort keeps the stored need of the read month.
    const scopeNeeds = engine && query.sortBy !== "need_produce"
        ? await loadEngineOrderKeys(db, [...needs.keys()], shiftMonth(anchorYear, anchorMonth, -1))
        : needs;
    const scope = await fetchItemPlanningScope(db, {
        search: query.search,
        categorySlugs: splitRmCategorySlugs(query.category_slugs),
        group: query.group,
        visibility: query.visibility ?? "ALL",
        status: query.status,
        workOrderReview: query.work_order_review,
        priority: query.priority,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder ?? "asc",
        anchor: { month: anchorMonth, year: anchorYear },
        others: query.is_others === true,
        needs: scopeNeeds,
        buffer,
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
        engineSafetyWindowMonths: engine ? Math.max(settings.safetyWindowMonths, 1) : null,
        safetyWindowMonths: Math.max(settings.safetyWindowMonths, 1),
        buffer,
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
    const engine = !settings.fgForecastActive;

    const monthsWindow = Array.from({ length: horizon }, (_, i) => shiftMonth(year, month, i));
    const readMonths = Array.from({ length: Math.max(horizon, 2) }, (_, i) => shiftMonth(year, month, i));
    const needs = await loadItemPlanningSource(
        db,
        { month, year, horizon: readMonths.length },
        { temporaryView, fgForecastActive: settings.fgForecastActive, itemIds: [item.id] },
    );
    // BR1: an item outside the need source of the request is not in Recommendation, as in the list. RM_ENGINE: every planned item is in.
    if (!needs.has(item.id)) throw new NotFoundError(ITEM_NOT_FOUND);
    const [row] = await buildItemRows(db, [item], {
        monthsWindow, readMonths, anchor: { month, year }, salesHistoryMonths: DISPLAY_SALES_HISTORY_MONTHS, needs,
        engineSafetyWindowMonths: engine ? Math.max(settings.safetyWindowMonths, 1) : null,
        safetyWindowMonths: Math.max(settings.safetyWindowMonths, 1),
        buffer: await loadRmForecastBufferContext(db, settings.fgForecastActive),
    });
    if (!row) throw new NotFoundError(ITEM_NOT_FOUND);
    return row;
};

/**
 * Open PO drill-down of an item (S12e BR23): the open item PO lines of the POs dated in the queried month, as `main`. The
 * item must be a planned item (404 otherwise), as the detail read.
 */
export const getForecastRmOpenPo = async (
    db: ForecastRmReadDb,
    itemId: string,
    query: QueryForecastRmOpenPoDTO,
): Promise<PaginatedResponse<ResponseForecastRmOpenPoDTO, QueryForecastRmOpenPoDTO>> => {
    await loadPlannedItem(db, itemId);
    const page = Number(query.page ?? 1);
    const { take } = GetPagination(page, Number(query.take ?? 25));
    const { items, total } = await fetchItemOpenPoLines(db, itemId, { year: Number(query.year), month: Number(query.month), page, take });
    return { items, total, page, take, query };
};
