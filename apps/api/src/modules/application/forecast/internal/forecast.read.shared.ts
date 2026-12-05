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
    resolveFgSafetyAddition,
    type ForecastRow,
    type SafetyStockRow,
} from "./forecast.mapper.utils.js";
import { assertForecastPeriodRange, shiftMonth } from "./forecast.period.utils.js";
import { loadForecastOutletSafetyStock } from "./forecast.outlet-safety-stock.shared.js";
import { loadOpeningFgStock } from "./forecast.stock.shared.js";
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
// The screen filters the shown months itself and needs one more month for the first MoM value.
const DISPLAY_SALES_HISTORY_MONTHS = 13;
const NEED_PRODUCE_SORT_MAX_ROWS = 50_000;

type ForecastPageIdRow = { fg_id: string };

const assertExportSize = (total: number, horizon: number, maxMonthlyRows?: number): void => {
    if (maxMonthlyRows !== undefined && total * horizon > maxMonthlyRows) {
        throw new BadRequestError("Export melebihi batas 50.000 baris bulanan. Persempit filter atau kurangi horizon.");
    }
};

const groupSalesJoin = (period: ForecastPeriod): Prisma.Sql => Prisma.sql`
    LEFT JOIN (
        SELECT "sales_param"."forecast_group_id" AS "group_id",
               SUM("sales"."qty") AS "total_sales"
        FROM "fg_issuances" AS "sales"
        JOIN "finish_goods" AS "sales_fg" ON "sales_fg"."id" = "sales"."fg_id"
        JOIN "finish_good_forecast_params" AS "sales_param"
          ON "sales_param"."fg_id" = "sales_fg"."id"
        WHERE "sales"."year" = ${period.year}
          AND "sales"."month" = ${period.month}
          AND "sales_fg"."deleted_at" IS NULL
          AND "sales_fg"."is_others" = FALSE
          AND "sales_fg"."status" IN ('ACTIVE', 'FAVOURITE')
          AND "sales_param"."forecast_group_id" IS NOT NULL
        GROUP BY "sales_param"."forecast_group_id"
    ) AS "group_sales" ON "group_sales"."group_id" = "fg_group"."id"
`;

// Rank of every group with last-month sales above zero (BR1, BR2). It covers all groups, so search, status, sort, and paging do not change it (BR3).
const loadForecastGroupRanks = async (
    db: ForecastReadDb,
    salesJoin: Prisma.Sql,
): Promise<Map<string, number>> => {
    const rows = await db.$queryRaw<Array<{ group_id: string; rank: number }>>`
        SELECT "ranked"."group_id", "ranked"."rank"
        FROM (
            SELECT "fg_group"."id" AS "group_id",
                   CAST(ROW_NUMBER() OVER (
                       ORDER BY "group_sales"."total_sales" DESC, "fg_group"."name_key" ASC, "fg_group"."id" ASC
                   ) AS integer) AS "rank"
            FROM "forecast_groups" AS "fg_group"
            ${salesJoin}
            WHERE COALESCE("group_sales"."total_sales", 0) > 0
        ) AS "ranked"
    `;
    return new Map(rows.map((row) => [row.group_id, Number(row.rank)]));
};

const productMetadataJoin = Prisma.sql`
    LEFT JOIN "finish_good_categories" AS "fg_category"
      ON "fg_category"."id" = "fg"."category_id"
    LEFT JOIN "finish_good_sizes" AS "fg_size"
      ON "fg_size"."id" = "fg"."size_id"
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
        "fg"."code" ASC,
        "fg"."id" ASC
    `;
};

const forecastSearchSql = (query: QueryForecastDTO): Prisma.Sql => Prisma.sql`
    ${query.search
        ? Prisma.sql`AND (
            "fg"."name" ILIKE ${`%${query.search}%`}
            OR "fg"."code" ILIKE ${`${query.search}%`}
        )`
        : Prisma.empty}
    ${query.category_slug
        ? Prisma.sql`AND "fg"."category_id" IN (SELECT "id" FROM "finish_good_categories" WHERE "slug" = ${query.category_slug})`
        : Prisma.empty}
    ${query.size !== undefined
        ? Prisma.sql`AND "fg"."size_id" IN (SELECT "id" FROM "finish_good_sizes" WHERE "size" = ${query.size})`
        : Prisma.empty}
    ${query.gender ? Prisma.sql`AND "fg"."gender" = CAST(${query.gender} AS "GENDER")` : Prisma.empty}
`;

const forecastStatusSql = (query: QueryForecastDTO): Prisma.Sql =>
    query.status
        ? Prisma.sql`AND "f"."status" = CAST(${query.status} AS "ForecastStatus")`
        : Prisma.empty;

const fetchReadSettings = async (db: ForecastReadDb): Promise<{ salesHistoryMonths: number; warehousePercentage: number }> => {
    const setting = await db.forecastSetting.findUnique({
        where: { id: 1 },
        select: { sales_history_months: true, warehouse_safety_stock_percentage: true },
    });
    return {
        salesHistoryMonths: setting?.sales_history_months ?? DEFAULT_SALES_HISTORY_MONTHS,
        warehousePercentage: setting?.warehouse_safety_stock_percentage ?? 0,
    };
};

// Search plus the product filters (category, size, gender); mirrored in forecastSearchSql.
const searchWhere = (query: QueryForecastDTO): Prisma.FinishGoodWhereInput => ({
    ...(query.search
        ? {
              OR: [
                  { name: { contains: query.search, mode: "insensitive" as const } },
                  { code: { startsWith: query.search, mode: "insensitive" as const } },
              ],
          }
        : {}),
    ...(query.category_slug ? { category: { slug: query.category_slug } } : {}),
    ...(query.size !== undefined ? { size: { size: query.size } } : {}),
    ...(query.gender ? { gender: query.gender } : {}),
});

const buildFGSearchWhere = (
    query: QueryForecastDTO,
    month: number,
    year: number,
): Prisma.FinishGoodWhereInput => ({
    deleted_at: null,
    is_others: query.is_others ?? false,
    status: { in: [...FORECAST_ELIGIBLE_FG_STATUSES] },
    forecasts: { none: { month, year, status: "FINALIZED", is_others_snapshot: !(query.is_others ?? false) } },
    ...searchWhere(query),
});

/**
 * FGs frozen into this anchor month for the tab. A FINALIZED period keeps the
 * captured FG set (any master status/delete/classification) so old periods do
 * not change when master data moves on. Empty when the month is not frozen.
 */
const loadFrozenFgIds = async (
    db: ForecastReadDb,
    month: number,
    year: number,
    isOthers: boolean,
): Promise<string[]> => {
    const rows = await db.$queryRaw<Array<{ fg_id: string }>>`
        SELECT fg_id FROM "forecasts"
        WHERE month = ${month} AND year = ${year}
          AND status = 'FINALIZED' AND is_others_snapshot = ${isOthers}
    `;
    return rows.map((row) => row.fg_id);
};

const membershipSql = (frozenFgIds: string[], isOthers: boolean, month: number, year: number): Prisma.Sql =>
    frozenFgIds.length > 0
        ? Prisma.sql`"fg"."id" = ANY(${frozenFgIds}::text[])`
        : Prisma.sql`"fg"."deleted_at" IS NULL AND "fg"."is_others" = ${isOthers} AND "fg"."status" IN ('ACTIVE', 'FAVOURITE')
            AND NOT EXISTS (
                SELECT 1 FROM "forecasts" AS captured
                WHERE captured.fg_id = "fg"."id" AND captured.month = ${month} AND captured.year = ${year}
                  AND captured.status = 'FINALIZED' AND captured.is_others_snapshot = ${!isOthers}
            )`;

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

/**
 * Shown Need Produce of every scoped FG of the period: max(0, gross M1 + Toko + Gudang − opening stock).
 * Safety Stock Toko comes from the Outlet Sales file, so SQL alone cannot order by it. Batches of
 * 1000 keep the bind count bounded; the caller caps the candidate count.
 */
const loadShownNeedProduce = async (
    db: ForecastReadDb,
    sourceSql: Prisma.Sql,
    year: number,
    month: number,
    outletSafetyStock: ReadonlyMap<string, number>,
    warehousePercentage: number,
): Promise<{ fgIds: string[]; needProduce: number[] }> => {
    const candidates = await db.$queryRaw<Array<{ fg_id: string; fg_code: string | null; is_others: boolean; model_used: ForecastRow["model_used"] | null; gross: number }>>`
        SELECT "fg"."id" AS "fg_id", "fg"."code" AS "fg_code", "fg"."is_others" AS "is_others", "f"."model_used"::text AS "model_used",
               (CASE WHEN "f"."model_used" = 'PERCENTAGE' THEN "f"."base_forecast" ELSE "f"."final_forecast" END)::float8 AS "gross"
        ${sourceSql}
    `;
    const fgIds: string[] = [];
    const needProduce: number[] = [];
    for (let offset = 0; offset < candidates.length; offset += 1000) {
        const batch = candidates.slice(offset, offset + 1000);
        const batchIds = batch.map((row) => row.fg_id);
        const [stockByFg, salesByFg] = await Promise.all([
            loadOpeningFgStock(db, batchIds, month, year),
            fetchSalesHistory(db, batchIds, year, month, 1),
        ]);
        for (const row of batch) {
            // Need Produce is the M1 final only (BR24), so the sort reads the M1 row's model_used.
            const addition = resolveFgSafetyAddition({ isOthers: row.is_others, hasPercentageMonth: row.model_used === "PERCENTAGE" }, row.fg_code, salesByFg.get(row.fg_id)?.at(-1)?.actual_sales ?? 0, outletSafetyStock, warehousePercentage);
            const gross = Math.max(0, Number(row.gross)) + addition.outlet + addition.warehouse;
            fgIds.push(row.fg_id);
            needProduce.push(Math.max(0, gross - Math.max(0, stockByFg.get(row.fg_id) ?? 0)));
        }
    }
    return { fgIds, needProduce };
};

export const getForecast = async (
    db: ForecastReadDb,
    query: QueryForecastDTO,
    maxMonthlyRows?: number,
    report?: { selectedSlugs?: readonly string[]; maxRows: number },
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
    const frozenFgIds = await loadFrozenFgIds(db, anchorMonth, anchorYear, isOthers);
    const selectedSql = report?.selectedSlugs ? Prisma.sql`AND "fg"."slug" = ANY(${[...report.selectedSlugs]}::text[])` : Prisma.empty;
    const membership = Prisma.sql`${membershipSql(frozenFgIds, isOthers, anchorMonth, anchorYear)} ${selectedSql}`;
    const paginationSql = report ? Prisma.empty : Prisma.sql`LIMIT ${take} OFFSET ${skip}`;
    const fgWhere: Prisma.FinishGoodWhereInput = frozenFgIds.length > 0
        ? { id: { in: frozenFgIds }, ...searchWhere(query) }
        : buildFGSearchWhere(query, anchorMonth, anchorYear);
    // Whole-period state follows finalization scope, never pagination/search.
    // FINALIZED rows count by their captured classification so an FG that left
    // the tab after finalization cannot re-open the period.
    const periodState = maxMonthlyRows === undefined ? await db.$queryRaw<Array<{ total: number; pending: number }>>`
        SELECT COUNT(*)::integer AS total,
               COUNT(*) FILTER (WHERE f.status IN ('DRAFT', 'ADJUSTED'))::integer AS pending
        FROM "forecasts" AS f
        INNER JOIN "finish_goods" AS fg ON fg.id = f.fg_id
        WHERE f.month = ${anchorMonth} AND f.year = ${anchorYear}
          AND (${isOthers} = FALSE OR (
                (f.status = 'FINALIZED' AND COALESCE(f.is_others_snapshot, fg.is_others) = TRUE)
                OR (f.status <> 'FINALIZED' AND fg.is_others = TRUE AND fg.deleted_at IS NULL AND fg.status IN ('ACTIVE', 'FAVOURITE'))))
    ` : [];
    const period_finalized = (periodState[0]?.total ?? 0) > 0 && periodState[0]?.pending === 0;

    const sourceSql = query.status || query.sortBy === "need_produce"
        ? Prisma.sql`FROM "forecasts" AS "f" JOIN "finish_goods" AS "fg" ON "fg"."id" = "f"."fg_id" WHERE "f"."year" = ${anchorYear} AND "f"."month" = ${anchorMonth} AND ${membership} ${forecastStatusSql(query)} ${forecastSearchSql(query)}`
        : Prisma.sql`FROM "finish_goods" AS "fg" WHERE ${membership} ${forecastSearchSql(query)}`;
    const scopedCount = report ? (await db.$queryRaw<Array<{ count: number }>>`SELECT COUNT(*)::int AS count ${sourceSql}`)[0]?.count ?? 0 : undefined;
    if (report && scopedCount !== undefined) {
        if (report.selectedSlugs && scopedCount !== report.selectedSlugs.length) throw new ConflictError("Pilihan data berubah. Refresh dan pilih ulang.");
        if (scopedCount > report.maxRows) throw new BadRequestError("Data terlalu besar. Persempit filter; maksimal 50.000 baris.");
    }
    const salesJoin = groupSalesJoin(shiftMonth(anchorYear, anchorMonth, -1));

    let fgIds: string[];
    let total: number;

    // Loaded once, and only after the size guards: a refused export reads no settings and no Outlet Sales file.
    let safetyContext: Promise<{ readSettings: Awaited<ReturnType<typeof fetchReadSettings>>; outletSafetyStock: Map<string, number> }> | undefined;
    const loadSafetyContext = () => safetyContext ??= (async () => ({
        readSettings: await fetchReadSettings(db),
        outletSafetyStock: await loadForecastOutletSafetyStock(db, anchorYear, anchorMonth),
    }))();

    if (query.sortBy === "need_produce") {
        const forecastWhere: Prisma.ForecastWhereInput = {
            year: anchorYear,
            month: anchorMonth,
            ...(query.status && { status: query.status }),
            fg: fgWhere,
        };
        total = scopedCount ?? await db.forecast.count({ where: forecastWhere });
        assertExportSize(total, horizon, maxMonthlyRows);
        if (total === 0) return { items: [], total: 0, page, take, query, period_finalized };
        if (total > NEED_PRODUCE_SORT_MAX_ROWS) throw new BadRequestError("Data terlalu besar. Persempit filter; maksimal 50.000 baris.");
        // The stored need_produce has no Safety Stock Toko and Gudang. Order by the shown value instead.
        const sortContext = await loadSafetyContext();
        const shown = await loadShownNeedProduce(db, sourceSql, anchorYear, anchorMonth, sortContext.outletSafetyStock, sortContext.readSettings.warehousePercentage);
        const forecastPage = await db.$queryRaw<ForecastPageIdRow[]>`
            SELECT "fg"."id" AS "fg_id"
            FROM "forecasts" AS "f"
            JOIN "finish_goods" AS "fg" ON "fg"."id" = "f"."fg_id"
            LEFT JOIN "finish_good_forecast_params" AS "fp" ON "fp"."fg_id" = "fg"."id"
            LEFT JOIN "forecast_groups" AS "fg_group" ON "fg_group"."id" = "fp"."forecast_group_id"
            LEFT JOIN unnest(${shown.fgIds}::text[], ${shown.needProduce}::float8[]) AS "shown"("fg_id", "need_produce")
              ON "shown"."fg_id" = "fg"."id"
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
        fgIds = forecastPage.map((p) => p.fg_id);
    } else if (query.status) {
        const forecastWhere: Prisma.ForecastWhereInput = {
            year: anchorYear,
            month: anchorMonth,
            status: query.status,
            fg: fgWhere,
        };
        total = scopedCount ?? await db.forecast.count({ where: forecastWhere });
        assertExportSize(total, horizon, maxMonthlyRows);
        if (total === 0) return { items: [], total: 0, page, take, query, period_finalized };
        const forecastPage = await db.$queryRaw<ForecastPageIdRow[]>`
            SELECT "fg"."id" AS "fg_id"
            FROM "forecasts" AS "f"
            JOIN "finish_goods" AS "fg" ON "fg"."id" = "f"."fg_id"
            LEFT JOIN "finish_good_forecast_params" AS "fp" ON "fp"."fg_id" = "fg"."id"
            LEFT JOIN "forecast_groups" AS "fg_group" ON "fg_group"."id" = "fp"."forecast_group_id"
            ${productMetadataJoin}
            ${salesJoin}
            WHERE "f"."year" = ${anchorYear}
              AND "f"."month" = ${anchorMonth}
              AND ${membership}
              ${forecastStatusSql(query)}
              ${forecastSearchSql(query)}
            ORDER BY ${groupedOrder(Prisma.sql`"fg"."code"`, query.sortOrder)}
            ${paginationSql}
        `;
        fgIds = forecastPage.map((p) => p.fg_id);
    } else {
        total = scopedCount ?? await db.finishGood.count({ where: fgWhere });
        assertExportSize(total, horizon, maxMonthlyRows);
        if (total === 0) return { items: [], total: 0, page, take, query, period_finalized };
        const fgPage = await db.$queryRaw<ForecastPageIdRow[]>`
            SELECT "fg"."id" AS "fg_id"
            FROM "finish_goods" AS "fg"
            LEFT JOIN "finish_good_forecast_params" AS "fp" ON "fp"."fg_id" = "fg"."id"
            LEFT JOIN "forecast_groups" AS "fg_group" ON "fg_group"."id" = "fp"."forecast_group_id"
            ${productMetadataJoin}
            ${salesJoin}
            WHERE ${membership}
              ${forecastSearchSql(query)}
            ORDER BY ${groupedOrder(Prisma.sql`"fg"."code"`, query.sortOrder)}
            ${paginationSql}
        `;
        fgIds = fgPage.map((p) => p.fg_id);
    }

    const { readSettings, outletSafetyStock } = await loadSafetyContext();
    // Reports and exports show the months the screen shows (`sales_history_view`), else the months of
    // Forecast Settings; the screen gets the display window.
    const salesHistoryMonths = report || maxMonthlyRows !== undefined
        ? query.sales_history_view ?? readSettings.salesHistoryMonths
        : DISPLAY_SALES_HISTORY_MONTHS;
    const orderedIds = fgIds;
    // The Others tab computes no group sales (api.md), so its rows get no rank.
    const groupRanks = isOthers ? new Map<string, number>() : await loadForecastGroupRanks(db, salesJoin);
    const rankOf = (fg: SelectedFG): number | null => {
        const groupId = fg.forecast_param?.forecast_group?.id;
        return groupId ? groupRanks.get(groupId) ?? null : null;
    };
    const items: ResponseForecastDTO[] = [];
    for (let offset = 0; offset < orderedIds.length; offset += 1000) {
        const fgIds = orderedIds.slice(offset, offset + 1000);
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

    const [forecasts, safetyStocks, openingStockByFg, salesHistoryMap] =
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
            loadOpeningFgStock(db, fgIds, anchorMonth, anchorYear),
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
    const stockByFg = openingStockByFg;

    const batchItems: ResponseForecastDTO[] = orderedFgs.map((fg) => {
        const salesHistory = salesHistoryMap.get(fg.id) ?? makeZeroSalesHistory(salesHistoryMonths);
        const fgForecasts = forecastsByFg.get(fg.id) ?? [];
        return buildForecastResponse(
            fg,
            monthsWindow,
            fgForecasts,
            ssByFgPeriod.get(fg.id) ?? new Map(),
            salesHistory,
            stockByFg.get(fg.id) ?? 0,
            resolveFgSafetyAddition(
                { isOthers: query.is_others ?? false, hasPercentageMonth: fgForecasts.some((row) => row.model_used === "PERCENTAGE") },
                fg.code, salesHistory.at(-1)?.actual_sales ?? 0, outletSafetyStock, readSettings.warehousePercentage,
            ),
            query.is_others ?? false,
            rankOf(fg),
        );
    });

        items.push(...batchItems);
    }
    return { items, total, page, take, query, period_finalized };
};

export const getForecastDetail = async (
    db: ForecastReadDb,
    fgSlug: string,
    month: number,
    year: number,
    horizon = DEFAULT_FORECAST_HORIZON,
): Promise<ResponseForecastDTO> => {
    assertForecastPeriodRange(year, month, horizon);
    // A frozen anchor keeps its detail even if the FG later left eligibility or
    // was soft-deleted; otherwise the normal live rule applies.
    const frozenRow = await db.forecast.findFirst({
        where: { month, year, status: "FINALIZED", is_others_snapshot: false, fg: { slug: fgSlug } },
        select: { fg_id: true },
    });
    const fg = await db.finishGood.findFirst({
        where: frozenRow
            ? { id: frozenRow.fg_id }
            : {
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

    const readSettings = await fetchReadSettings(db);
    const salesHistoryMonths = DISPLAY_SALES_HISTORY_MONTHS;

    const [forecasts, safetyStocks, openingStockByFg, salesHistoryMap] =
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
            loadOpeningFgStock(db, [fg_id], month, year),
            fetchSalesHistory(db, [fg_id], year, month, salesHistoryMonths),
        ]);

    const ssByPeriod = new Map<string, SafetyStockRow>();
    for (const s of safetyStocks) {
        ssByPeriod.set(`${s.month}|${s.year}`, s);
    }

    const outletSafetyStock = await loadForecastOutletSafetyStock(db, year, month);
    const salesHistory = salesHistoryMap.get(fg_id) ?? makeZeroSalesHistory(salesHistoryMonths);
    return buildForecastResponse(
        fg,
        monthsWindow,
        forecasts,
        ssByPeriod,
        salesHistory,
        openingStockByFg.get(fg_id) ?? 0,
        resolveFgSafetyAddition({ isOthers: false, hasPercentageMonth: forecasts.some((row) => row.model_used === "PERCENTAGE") }, fg.code, salesHistory.at(-1)?.actual_sales ?? 0, outletSafetyStock, readSettings.warehousePercentage),
    );
};
