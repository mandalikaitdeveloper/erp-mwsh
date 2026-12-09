import { Prisma } from "@prisma/client";
import { BadRequestError, ConflictError, NotFoundError } from "../../../../lib/errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type {
    QueryForecastDTO,
    ResponseForecastDTO, ResponseForecastListDTO,
} from "../forecast.schema.js";
import type { ForecastReadDb } from "./forecast.db.shared.js";
import {
    buildForecastResponse,
    buildSalesHistoryMap,
    hasPercentageMonthWithin,
    NO_SAFETY_ADDITION,
    resolveScopedSafetyAddition,
    type ForecastRow,
    type SafetyStockRow,
} from "./forecast.mapper.utils.js";
import { assertForecastPeriodRange, shiftMonth } from "./forecast.period.utils.js";
import {
    effectiveIsOthers,
    hasTemporarySafetyBoost,
    itemGroupSalesJoin,
    loadForecastItemSafetyContext,
    loadForecastSafetySettings,
    maxSalesWindow,
    resolveSafetyScope,
    type ForecastSafetySettings,
} from "./forecast.safety-scope.shared.js";
import { loadLiveItemStock } from "./forecast.stock.shared.js";
import {
    FORECAST_ELIGIBLE_ITEM_STATUS,
    ITEM_SELECT,
    makeZeroSalesHistory,
    toSelectedItem,
    type ForecastPeriod,
    type SalesHistory,
} from "./forecast.types.shared.js";

const DEFAULT_FORECAST_HORIZON = 4;
// The screen filters the shown months itself and needs one more month for the first MoM value.
const DISPLAY_SALES_HISTORY_MONTHS = 13;
const NEED_PRODUCE_SORT_MAX_ROWS = 50_000;

// The page query returns the SKU too: the Toko lookup of the page needs it, and the page holds up to 50,000 rows in a report.
type ForecastPageIdRow = { item_id: string; sku: string };

const assertExportSize = (total: number, horizon: number, maxMonthlyRows?: number): void => {
    if (maxMonthlyRows !== undefined && total * horizon > maxMonthlyRows) {
        throw new BadRequestError("Export melebihi batas 50.000 baris bulanan. Persempit filter atau kurangi horizon.");
    }
};

// Category rules read the item category with the same name patterns as the old FG category (BR17).
const productMetadataJoin = Prisma.sql`
    LEFT JOIN "item_categories" AS "fg_category"
      ON "fg_category"."id" = "it"."category_id"
    LEFT JOIN "finish_good_sizes" AS "fg_size"
      ON "fg_size"."id" = "it"."size_id"
`;

const groupedOrder = (
    innerSort: Prisma.Sql,
    sortOrder: "asc" | "desc" | undefined,
): Prisma.Sql => {
    const direction = sortOrder === "desc" ? Prisma.sql`DESC` : Prisma.sql`ASC`;
    return Prisma.sql`
        ("fg_group"."id" IS NULL) ASC,
        COALESCE("group_sales"."total_sales", 0) DESC,
        "fg_group"."name_key" ASC NULLS LAST,
        "fg_group"."id" ASC NULLS LAST,
        CASE
            WHEN "fg_group"."id" IS NULL THEN 0
            WHEN "fg_category"."name" ~* '(display|tester)' THEN 6
            WHEN "fg_category"."name" ~* '^(ext|parfum|perfume)([[:space:]]|$)'
                 AND "fg_size"."size" = 2 THEN 2
            WHEN "fg_category"."name" ~* 'atomizer' THEN 3
            WHEN "fg_size"."size" = 15 THEN 4
            WHEN "fg_category"."name" ~* '^(ext|parfum|perfume)([[:space:]]|$)'
                 AND ("fg_size"."size" IS NULL OR "fg_size"."size" NOT IN (2, 15)) THEN 1
            ELSE 5
        END ASC,
        CASE WHEN "fg_group"."id" IS NOT NULL
             THEN "fg_size"."size" END DESC NULLS LAST,
        CASE
            WHEN "fg_group"."id" IS NULL THEN 0
            WHEN "fg_category"."name" ~* '(parfum|perfume)' THEN 0
            WHEN "fg_category"."name" ~* '(^|[[:space:]])ext([[:space:]]|$)' THEN 1
            ELSE 2
        END ASC,
        ${innerSort} ${direction},
        "it"."sku" ASC,
        "it"."id" ASC
    `;
};

const forecastSearchSql = (query: QueryForecastDTO): Prisma.Sql => Prisma.sql`
    ${query.search
        ? Prisma.sql`AND (
            "it"."name" ILIKE ${`%${query.search}%`}
            OR "it"."sku" ILIKE ${`${query.search}%`}
        )`
        : Prisma.empty}
    ${query.category_slug
        ? Prisma.sql`AND "it"."category_id" IN (SELECT "id" FROM "item_categories" WHERE "slug" = ${query.category_slug})`
        : Prisma.empty}
    ${query.size !== undefined
        ? Prisma.sql`AND "it"."size_id" IN (SELECT "id" FROM "finish_good_sizes" WHERE "size" = ${query.size})`
        : Prisma.empty}
    ${query.gender ? Prisma.sql`AND "it"."gender" = CAST(${query.gender} AS "GENDER")` : Prisma.empty}
`;

const forecastStatusSql = (query: QueryForecastDTO): Prisma.Sql =>
    query.status
        ? Prisma.sql`AND "f"."status" = CAST(${query.status} AS "ForecastStatus")`
        : Prisma.empty;

// Search plus the product filters (category, size, gender); mirrored in forecastSearchSql.
const searchWhere = (query: QueryForecastDTO): Prisma.ItemWhereInput => ({
    ...(query.search
        ? {
              OR: [
                  { name: { contains: query.search, mode: "insensitive" as const } },
                  { sku: { startsWith: query.search, mode: "insensitive" as const } },
              ],
          }
        : {}),
    ...(query.category_slug ? { category: { slug: query.category_slug } } : {}),
    ...(query.size !== undefined ? { size: { size: query.size } } : {}),
    ...(query.gender ? { gender: query.gender } : {}),
});

const buildItemSearchWhere = (
    query: QueryForecastDTO,
    month: number,
    year: number,
): Prisma.ItemWhereInput => ({
    type: "FG",
    deleted_at: null,
    is_others: query.is_others ?? false,
    status: FORECAST_ELIGIBLE_ITEM_STATUS,
    forecasts: { none: { month, year, status: "FINALIZED", is_others_snapshot: !(query.is_others ?? false) } },
    ...searchWhere(query),
});

/**
 * FG items frozen into this anchor month for the tab. A FINALIZED period keeps the
 * captured item set (any master status/delete/classification) so old periods do
 * not change when master data moves on. Empty when the month is not frozen.
 * An old FINALIZED row (`fg_id` only) never freezes the item list (BR5).
 */
const loadFrozenItemIds = async (
    db: ForecastReadDb,
    month: number,
    year: number,
    isOthers: boolean,
): Promise<string[]> => {
    const rows = await db.$queryRaw<Array<{ item_id: string }>>`
        SELECT item_id FROM "forecasts"
        WHERE month = ${month} AND year = ${year}
          AND status = 'FINALIZED' AND is_others_snapshot = ${isOthers}
          AND item_id IS NOT NULL
    `;
    return rows.map((row) => row.item_id);
};

const membershipSql = (frozenItemIds: string[], isOthers: boolean, month: number, year: number): Prisma.Sql =>
    frozenItemIds.length > 0
        ? Prisma.sql`"it"."id" = ANY(${frozenItemIds}::text[])`
        : Prisma.sql`"it"."type" = 'FG' AND "it"."deleted_at" IS NULL AND "it"."is_others" = ${isOthers} AND "it"."status" = 'ACTIVE'
            AND NOT EXISTS (
                SELECT 1 FROM "forecasts" AS captured
                WHERE captured.item_id = "it"."id" AND captured.month = ${month} AND captured.year = ${year}
                  AND captured.status = 'FINALIZED' AND captured.is_others_snapshot = ${!isOthers}
            )`;

export const fetchSalesHistory = async (
    db: ForecastReadDb,
    itemIds: string[],
    startYear: number,
    startMonth: number,
    months: number,
): Promise<Map<string, SalesHistory>> => {
    const periods: ForecastPeriod[] = Array.from(
        { length: months },
        (_, i) => shiftMonth(startYear, startMonth, -(months - i)),
    );
    if (itemIds.length === 0) return new Map();
    // Item issuance summed over every channel (BR2).
    const rows = await db.itemIssuance.groupBy({
        by: ["item_id", "year", "month"] as ["item_id", "year", "month"],
        _sum: { qty: true },
        where: {
            item_id: { in: itemIds },
            item_type: "FG",
            OR: periods.map((period) => ({
                year: period.year,
                month: period.month,
            })),
        },
    });
    return buildSalesHistoryMap(itemIds, periods, rows);
};

/**
 * Shown Need Produce of every scoped FG item of the period: max(0, gross M1 + Toko + Gudang − live stock).
 * Safety Stock Toko comes from the Outlet Sales file, so SQL alone cannot order by it. Batches of
 * 1000 keep the bind count bounded; the caller caps the candidate count.
 * Need Produce is the M1 final only (fg-safety-stock BR24, percentage-settings BR9): M1 is month k = 1 ≤ n, so the
 * addition needs only a PERCENTAGE M1 row, the scope (live group rank), and the sales window of that scope (D09).
 */
const loadShownNeedProduce = async (
    db: ForecastReadDb,
    sourceSql: Prisma.Sql,
    anchor: ForecastPeriod,
    settings: ForecastSafetySettings,
    isOthers: boolean,
    options: { temporaryView?: boolean } = {},
): Promise<{ itemIds: string[]; needProduce: number[] }> => {
    // The live group id and the M1 classification come in the one candidate query; no query per item row.
    const candidates = await db.$queryRaw<Array<{
        item_id: string; sku: string; is_others: boolean; is_others_snapshot: boolean | null; m1_status: ForecastRow["status"];
        group_id: string | null; model_used: ForecastRow["model_used"] | null; gross: number;
    }>>`
        SELECT "it"."id" AS "item_id", "it"."sku" AS "sku", "it"."is_others" AS "is_others",
               "f"."is_others_snapshot" AS "is_others_snapshot", "f"."status"::text AS "m1_status",
               "fp"."forecast_group_id" AS "group_id", "f"."model_used"::text AS "model_used",
               (CASE WHEN "f"."model_used" = 'PERCENTAGE' THEN "f"."base_forecast" ELSE "f"."final_forecast" END)::float8 AS "gross"
        ${sourceSql}
    `;
    // The Others tab gets no addition, so one month (M−1) of sales is enough there; the scope window can be longer elsewhere.
    const context = await loadForecastItemSafetyContext(db, anchor, candidates.map((row) => row.sku), { withRanks: !isOthers, settings });
    const salesMonths = isOthers ? 1 : maxSalesWindow(context);
    const itemIds: string[] = [];
    const needProduce: number[] = [];
    for (let offset = 0; offset < candidates.length; offset += 1000) {
        const batch = candidates.slice(offset, offset + 1000);
        const batchIds = batch.map((row) => row.item_id);
        const [stockByItem, salesByItem] = await Promise.all([
            loadLiveItemStock(db, batchIds),
            fetchSalesHistory(db, batchIds, anchor.year, anchor.month, salesMonths),
        ]);
        for (const row of batch) {
            const addition = options.temporaryView ? NO_SAFETY_ADDITION : resolveScopedSafetyAddition({
                // BR13: a FINALIZED M1 row keeps its captured classification; a later master change does not move the sort.
                gate: { isOthers: effectiveIsOthers(row, { status: row.m1_status, is_others_snapshot: row.is_others_snapshot }), hasPercentageMonth: row.model_used === "PERCENTAGE" },
                scope: resolveSafetyScope(row.group_id, context),
                fgCode: row.sku,
                sales: salesByItem.get(row.item_id)?.map((entry) => entry.actual_sales) ?? [],
                outletSafetyStock: context.outletSafetyStock,
            });
            const gross = Math.max(0, Number(row.gross)) + addition.outlet + addition.warehouse;
            itemIds.push(row.item_id);
            needProduce.push(Math.max(0, gross - Math.max(0, stockByItem.get(row.item_id) ?? 0)));
        }
    }
    return { itemIds, needProduce };
};

export const getForecast = async (
    db: ForecastReadDb,
    query: QueryForecastDTO,
    maxMonthlyRows?: number,
    report?: { selectedIds?: readonly string[]; maxRows: number },
): Promise<ResponseForecastListDTO> => {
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
    assertForecastPeriodRange(anchorYear, anchorMonth, horizon);
    const monthsWindow = Array.from({ length: horizon }, (_, i) =>
        shiftMonth(anchorYear, anchorMonth, i),
    );
    const { skip, take } = GetPagination(
        Number(query.page ?? 1),
        Number(query.take ?? 25),
    );
    const page = Number(query.page ?? 1);
    const isOthers = query.is_others ?? false;
    const frozenItemIds = await loadFrozenItemIds(db, anchorMonth, anchorYear, isOthers);
    const selectedSql = report?.selectedIds ? Prisma.sql`AND "it"."id" = ANY(${[...report.selectedIds]}::text[])` : Prisma.empty;
    const membership = Prisma.sql`${membershipSql(frozenItemIds, isOthers, anchorMonth, anchorYear)} ${selectedSql}`;
    const paginationSql = report ? Prisma.empty : Prisma.sql`LIMIT ${take} OFFSET ${skip}`;
    const itemWhere: Prisma.ItemWhereInput = frozenItemIds.length > 0
        ? { id: { in: frozenItemIds }, type: "FG", ...searchWhere(query) }
        : buildItemSearchWhere(query, anchorMonth, anchorYear);
    // Whole-period state follows finalization scope, never pagination/search.
    // FINALIZED rows count by their captured classification so an item that left
    // the tab after finalization cannot re-open the period. Old FG rows have no item and never count (BR5).
    const periodState = maxMonthlyRows === undefined ? await db.$queryRaw<Array<{ total: number; pending: number }>>`
        SELECT COUNT(*)::integer AS total,
               COUNT(*) FILTER (WHERE f.status IN ('DRAFT', 'ADJUSTED'))::integer AS pending
        FROM "forecasts" AS f
        INNER JOIN "items" AS it ON it.id = f.item_id
        WHERE f.month = ${anchorMonth} AND f.year = ${anchorYear}
          AND (${isOthers} = FALSE OR (
                (f.status = 'FINALIZED' AND COALESCE(f.is_others_snapshot, it.is_others) = TRUE)
                OR (f.status <> 'FINALIZED' AND it.is_others = TRUE AND it.deleted_at IS NULL AND it.status = 'ACTIVE')))
    ` : [];
    const period_finalized = (periodState[0]?.total ?? 0) > 0 && periodState[0]?.pending === 0;

    const sourceSql = query.status || query.sortBy === "need_produce"
        ? Prisma.sql`FROM "forecasts" AS "f" JOIN "items" AS "it" ON "it"."id" = "f"."item_id" LEFT JOIN "finish_good_forecast_params" AS "fp" ON "fp"."item_id" = "it"."id" WHERE "f"."year" = ${anchorYear} AND "f"."month" = ${anchorMonth} AND ${membership} ${forecastStatusSql(query)} ${forecastSearchSql(query)}`
        : Prisma.sql`FROM "items" AS "it" WHERE ${membership} ${forecastSearchSql(query)}`;
    const scopedCount = report ? (await db.$queryRaw<Array<{ count: number }>>`SELECT COUNT(*)::int AS count ${sourceSql}`)[0]?.count ?? 0 : undefined;
    if (report && scopedCount !== undefined) {
        if (report.selectedIds && scopedCount !== report.selectedIds.length) throw new ConflictError("Pilihan data berubah. Refresh dan pilih ulang.");
        if (scopedCount > report.maxRows) throw new BadRequestError("Data terlalu besar. Persempit filter; maksimal 50.000 baris.");
    }
    // The list orders groups by Main Bottle sales M−1; the Top 6 rank keeps the sales of every member.
    const salesJoin = itemGroupSalesJoin(shiftMonth(anchorYear, anchorMonth, -1), true);

    let pageRows: ForecastPageIdRow[];
    let total: number;

    // Loaded once, and only after the size guards: a refused export reads no settings and no Outlet Sales file.
    let loadedSettings: Promise<ForecastSafetySettings> | undefined;
    const loadSettings = () => loadedSettings ??= loadForecastSafetySettings(db);

    if (query.sortBy === "need_produce") {
        const forecastWhere: Prisma.ForecastWhereInput = {
            year: anchorYear,
            month: anchorMonth,
            ...(query.status && { status: query.status }),
            item: itemWhere,
        };
        total = scopedCount ?? await db.forecast.count({ where: forecastWhere });
        assertExportSize(total, horizon, maxMonthlyRows);
        if (total === 0) return { items: [], total: 0, page, take, query, period_finalized };
        if (total > NEED_PRODUCE_SORT_MAX_ROWS) throw new BadRequestError("Data terlalu besar. Persempit filter; maksimal 50.000 baris.");
        // The stored need_produce has no Safety Stock Toko and Gudang. Order by the shown value instead.
        const shown = await loadShownNeedProduce(db, sourceSql, { year: anchorYear, month: anchorMonth }, await loadSettings(), isOthers, { temporaryView: query.temporary_view });
        pageRows = await db.$queryRaw<ForecastPageIdRow[]>`
            SELECT "it"."id" AS "item_id", "it"."sku" AS "sku"
            FROM "forecasts" AS "f"
            JOIN "items" AS "it" ON "it"."id" = "f"."item_id"
            LEFT JOIN "finish_good_forecast_params" AS "fp" ON "fp"."item_id" = "it"."id"
            LEFT JOIN "forecast_groups" AS "fg_group" ON "fg_group"."id" = "fp"."forecast_group_id"
            LEFT JOIN unnest(${shown.itemIds}::text[], ${shown.needProduce}::float8[]) AS "shown"("item_id", "need_produce")
              ON "shown"."item_id" = "it"."id"
            ${productMetadataJoin}
            ${salesJoin}
            WHERE "f"."year" = ${anchorYear}
              AND "f"."month" = ${anchorMonth}
              AND ${membership}
              ${forecastStatusSql(query)}
              ${forecastSearchSql(query)}
            ORDER BY ${groupedOrder(Prisma.sql`COALESCE("shown"."need_produce", 0)`, query.sortOrder)}
            ${paginationSql}
        `;
    } else if (query.status) {
        const forecastWhere: Prisma.ForecastWhereInput = {
            year: anchorYear,
            month: anchorMonth,
            status: query.status,
            item: itemWhere,
        };
        total = scopedCount ?? await db.forecast.count({ where: forecastWhere });
        assertExportSize(total, horizon, maxMonthlyRows);
        if (total === 0) return { items: [], total: 0, page, take, query, period_finalized };
        pageRows = await db.$queryRaw<ForecastPageIdRow[]>`
            SELECT "it"."id" AS "item_id", "it"."sku" AS "sku"
            FROM "forecasts" AS "f"
            JOIN "items" AS "it" ON "it"."id" = "f"."item_id"
            LEFT JOIN "finish_good_forecast_params" AS "fp" ON "fp"."item_id" = "it"."id"
            LEFT JOIN "forecast_groups" AS "fg_group" ON "fg_group"."id" = "fp"."forecast_group_id"
            ${productMetadataJoin}
            ${salesJoin}
            WHERE "f"."year" = ${anchorYear}
              AND "f"."month" = ${anchorMonth}
              AND ${membership}
              ${forecastStatusSql(query)}
              ${forecastSearchSql(query)}
            ORDER BY ${groupedOrder(Prisma.sql`"it"."sku"`, query.sortOrder)}
            ${paginationSql}
        `;
    } else {
        total = scopedCount ?? await db.item.count({ where: itemWhere });
        assertExportSize(total, horizon, maxMonthlyRows);
        if (total === 0) return { items: [], total: 0, page, take, query, period_finalized };
        pageRows = await db.$queryRaw<ForecastPageIdRow[]>`
            SELECT "it"."id" AS "item_id", "it"."sku" AS "sku"
            FROM "items" AS "it"
            LEFT JOIN "finish_good_forecast_params" AS "fp" ON "fp"."item_id" = "it"."id"
            LEFT JOIN "forecast_groups" AS "fg_group" ON "fg_group"."id" = "fp"."forecast_group_id"
            ${productMetadataJoin}
            ${salesJoin}
            WHERE ${membership}
              ${forecastSearchSql(query)}
            ORDER BY ${groupedOrder(Prisma.sql`"it"."sku"`, query.sortOrder)}
            ${paginationSql}
        `;
    }

    const settings = await loadSettings();
    // The Others tab gets no rank (api.md), so its context loads no rank query.
    const safetyScopes = await loadForecastItemSafetyContext(
        db,
        { year: anchorYear, month: anchorMonth },
        pageRows.map((row) => row.sku),
        { withRanks: !isOthers, settings },
    );
    // Reports and exports show the months the screen shows (`sales_history_view`), else the months of
    // Forecast Settings; the screen gets the display window.
    const salesHistoryMonths = report || maxMonthlyRows !== undefined
        ? query.sales_history_view ?? safetyScopes.salesHistoryMonths
        : DISPLAY_SALES_HISTORY_MONTHS;
    // The scope window can be longer than the months shown: load enough months, show `salesHistoryMonths`.
    // The Others tab gets no addition, so it loads only the months it shows.
    const loadedHistoryMonths = isOthers ? salesHistoryMonths : Math.max(salesHistoryMonths, maxSalesWindow(safetyScopes));
    const orderedIds = pageRows.map((row) => row.item_id);
    // The Others tab computes no group sales (api.md), so its rows get no rank (its context loads none).
    const rankOf = (item: { forecast_param: { forecast_group: { id: string } | null } | null }): number | null => {
        const groupId = item.forecast_param?.forecast_group?.id;
        return groupId ? safetyScopes.ranks.get(groupId) ?? null : null;
    };
    const items: ResponseForecastDTO[] = [];
    for (let offset = 0; offset < orderedIds.length; offset += 1000) {
        const itemIds = orderedIds.slice(offset, offset + 1000);
        // `is_others` is read here only: the effective classification of an item gates its addition (BR13, N4).
        const rows = await db.item.findMany({
            where: { id: { in: itemIds } },
            select: { ...ITEM_SELECT, is_others: true },
        });
        const itemById = new Map(rows.map((row) => [row.id, { ...toSelectedItem(row), is_others: row.is_others }]));
        const orderedItems = itemIds
            .map((id) => itemById.get(id))
            .filter((item): item is NonNullable<typeof item> => item !== undefined);

        const windowPeriods = monthsWindow.map((m) => ({
            year: m.year,
            month: m.month,
        }));

        const [forecasts, safetyStocks, stockByItem, salesHistoryMap] =
            await Promise.all([
                db.forecast.findMany({
                    where: {
                        item_id: { in: itemIds },
                        OR: windowPeriods.map((m) => ({
                            year: m.year,
                            month: m.month,
                        })),
                    },
                }),
                db.fGSafetyStock.findMany({
                    where: {
                        item_id: { in: itemIds },
                        OR: windowPeriods.map((m) => ({
                            year: m.year,
                            month: m.month,
                        })),
                    },
                }),
                loadLiveItemStock(db, itemIds),
                fetchSalesHistory(db, itemIds, anchorYear, anchorMonth, loadedHistoryMonths),
            ]);

        const forecastsByItem = new Map<string, typeof forecasts>();
        for (const f of forecasts) {
            if (f.item_id === null) continue;
            const arr = forecastsByItem.get(f.item_id) ?? [];
            arr.push(f);
            forecastsByItem.set(f.item_id, arr);
        }
        const ssByItemPeriod = new Map<string, Map<string, SafetyStockRow>>();
        for (const s of safetyStocks) {
            if (s.item_id === null) continue;
            const inner =
                ssByItemPeriod.get(s.item_id) ?? new Map<string, SafetyStockRow>();
            inner.set(`${s.month}|${s.year}`, s);
            ssByItemPeriod.set(s.item_id, inner);
        }

        const batchItems: ResponseForecastDTO[] = orderedItems.map((item) => {
            const loadedHistory = salesHistoryMap.get(item.id) ?? makeZeroSalesHistory(loadedHistoryMonths);
            const salesHistory = loadedHistory.slice(loadedHistory.length - salesHistoryMonths);
            const itemForecasts = forecastsByItem.get(item.id) ?? [];
            const scope = resolveSafetyScope(item.forecast_param?.forecast_group?.id, safetyScopes);
            const m1Row = itemForecasts.find((row) => row.month === anchorMonth && row.year === anchorYear);
            return buildForecastResponse(
                item,
                monthsWindow,
                itemForecasts,
                ssByItemPeriod.get(item.id) ?? new Map(),
                salesHistory,
                stockByItem.get(item.id) ?? 0,
                query.temporary_view ? NO_SAFETY_ADDITION : resolveScopedSafetyAddition({
                    gate: { isOthers: effectiveIsOthers(item, m1Row), hasPercentageMonth: hasPercentageMonthWithin(monthsWindow, itemForecasts, scope.applicationMonths) },
                    scope,
                    fgCode: item.sku,
                    sales: loadedHistory.map((entry) => entry.actual_sales),
                    outletSafetyStock: safetyScopes.outletSafetyStock,
                }),
                query.is_others ?? false,
                rankOf(item),
                { temporarySafetyBoost: query.temporary_view === true && hasTemporarySafetyBoost(item.forecast_param?.forecast_group?.id, item.forecast_param?.forecast_role, safetyScopes.ranks) },
            );
        });

        items.push(...batchItems);
    }
    return { items, total, page, take, query, period_finalized };
};

export const getForecastDetail = async (
    db: ForecastReadDb,
    itemId: string,
    month: number,
    year: number,
    horizon = DEFAULT_FORECAST_HORIZON,
): Promise<ResponseForecastDTO> => {
    assertForecastPeriodRange(year, month, horizon);
    // A frozen anchor keeps its detail even if the item later left eligibility or
    // was moved to Trash; otherwise the normal live rule applies.
    const frozenRow = await db.forecast.findFirst({
        where: { month, year, status: "FINALIZED", is_others_snapshot: false, item_id: itemId },
        select: { item_id: true },
    });
    const row = await db.item.findFirst({
        where: frozenRow
            ? { id: itemId, type: "FG" }
            : {
                  id: itemId,
                  type: "FG",
                  deleted_at: null,
                  is_others: false,
                  status: FORECAST_ELIGIBLE_ITEM_STATUS,
              },
        // `is_others` is read here only: the effective classification gates the addition (BR13, N4).
        select: { ...ITEM_SELECT, is_others: true },
    });
    if (!row) throw new NotFoundError("FG tidak ditemukan / tidak aktif");
    const item = { ...toSelectedItem(row), is_others: row.is_others };

    const item_id = item.id;
    const anchorForecast = await db.forecast.findFirst({
        where: { item_id, month, year },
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

    const safetyScopes = await loadForecastItemSafetyContext(db, { year, month }, [item.sku]);
    // 13 months cover the longest sales window (12).
    const salesHistoryMonths = DISPLAY_SALES_HISTORY_MONTHS;

    const [forecasts, safetyStocks, stockByItem, salesHistoryMap] =
        await Promise.all([
            db.forecast.findMany({
                where: {
                    item_id,
                    OR: windowPeriods.map((m) => ({
                        year: m.year,
                        month: m.month,
                    })),
                },
            }),
            db.fGSafetyStock.findMany({
                where: {
                    item_id,
                    OR: windowPeriods.map((m) => ({
                        year: m.year,
                        month: m.month,
                    })),
                },
            }),
            loadLiveItemStock(db, [item_id]),
            fetchSalesHistory(db, [item_id], year, month, salesHistoryMonths),
        ]);

    const ssByPeriod = new Map<string, SafetyStockRow>();
    for (const s of safetyStocks) {
        ssByPeriod.set(`${s.month}|${s.year}`, s);
    }

    const salesHistory = salesHistoryMap.get(item_id) ?? makeZeroSalesHistory(salesHistoryMonths);
    const scope = resolveSafetyScope(item.forecast_param?.forecast_group?.id, safetyScopes);
    return buildForecastResponse(
        item,
        monthsWindow,
        forecasts,
        ssByPeriod,
        salesHistory,
        stockByItem.get(item_id) ?? 0,
        resolveScopedSafetyAddition({
            gate: { isOthers: effectiveIsOthers(item, anchorForecast), hasPercentageMonth: hasPercentageMonthWithin(monthsWindow, forecasts, scope.applicationMonths) },
            scope,
            fgCode: item.sku,
            sales: salesHistory.map((entry) => entry.actual_sales),
            outletSafetyStock: safetyScopes.outletSafetyStock,
        }),
    );
};
