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
    groupSalesJoin,
    hasTemporarySafetyBoost,
    loadForecastSafetyContext,
    maxSalesWindow,
    resolveSafetyScope,
    type ForecastSafetyContext,
} from "./forecast.safety-scope.shared.js";
import { loadOpeningFgStock } from "./forecast.stock.shared.js";
import {
    FG_SELECT,
    FORECAST_ELIGIBLE_FG_STATUSES,
    makeZeroSalesHistory,
    type ForecastPeriod,
    type SalesHistory,
} from "./forecast.types.shared.js";

const DEFAULT_FORECAST_HORIZON = 4;
// The screen filters the shown months itself and needs one more month for the first MoM value.
const DISPLAY_SALES_HISTORY_MONTHS = 13;
const NEED_PRODUCE_SORT_MAX_ROWS = 50_000;

type ForecastPageIdRow = { fg_id: string };

const assertExportSize = (total: number, horizon: number, maxMonthlyRows?: number): void => {
    if (maxMonthlyRows !== undefined && total * horizon > maxMonthlyRows) {
        throw new BadRequestError("Export melebihi batas 50.000 baris bulanan. Persempit filter atau kurangi horizon.");
    }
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
 * Need Produce is the M1 final only (fg-safety-stock BR24, percentage-settings BR9): M1 is month k = 1 ≤ n, so the
 * addition needs only a PERCENTAGE M1 row, the scope (live group rank), and the sales window of that scope (D09).
 */
const loadShownNeedProduce = async (
    db: ForecastReadDb,
    sourceSql: Prisma.Sql,
    anchor: ForecastPeriod,
    context: ForecastSafetyContext,
    salesMonths: number,
    temporaryView = false,
): Promise<{ fgIds: string[]; needProduce: number[] }> => {
    // The live group id and the M1 classification come in the one candidate query; no query per FG row.
    const candidates = await db.$queryRaw<Array<{
        fg_id: string; fg_code: string | null; is_others: boolean; is_others_snapshot: boolean | null; m1_status: ForecastRow["status"];
        group_id: string | null; model_used: ForecastRow["model_used"] | null; gross: number;
    }>>`
        SELECT "fg"."id" AS "fg_id", "fg"."code" AS "fg_code", "fg"."is_others" AS "is_others",
               "f"."is_others_snapshot" AS "is_others_snapshot", "f"."status"::text AS "m1_status",
               "fp"."forecast_group_id" AS "group_id", "f"."model_used"::text AS "model_used",
               (CASE WHEN "f"."model_used" = 'PERCENTAGE' THEN "f"."base_forecast" ELSE "f"."final_forecast" END)::float8 AS "gross"
        ${sourceSql}
    `;
    const fgIds: string[] = [];
    const needProduce: number[] = [];
    for (let offset = 0; offset < candidates.length; offset += 1000) {
        const batch = candidates.slice(offset, offset + 1000);
        const batchIds = batch.map((row) => row.fg_id);
        const [stockByFg, salesByFg] = await Promise.all([
            loadOpeningFgStock(db, batchIds, anchor.month, anchor.year),
            fetchSalesHistory(db, batchIds, anchor.year, anchor.month, salesMonths),
        ]);
        for (const row of batch) {
            const addition = temporaryView ? NO_SAFETY_ADDITION : resolveScopedSafetyAddition({
                // BR13: a FINALIZED M1 row keeps its captured classification; a later master change does not move the sort.
                gate: { isOthers: effectiveIsOthers(row, { status: row.m1_status, is_others_snapshot: row.is_others_snapshot }), hasPercentageMonth: row.model_used === "PERCENTAGE" },
                scope: resolveSafetyScope(row.group_id, context),
                fgCode: row.fg_code,
                sales: salesByFg.get(row.fg_id)?.map((entry) => entry.actual_sales) ?? [],
                outletSafetyStock: context.outletSafetyStock,
            });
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
        ? Prisma.sql`FROM "forecasts" AS "f" JOIN "finish_goods" AS "fg" ON "fg"."id" = "f"."fg_id" LEFT JOIN "finish_good_forecast_params" AS "fp" ON "fp"."fg_id" = "fg"."id" WHERE "f"."year" = ${anchorYear} AND "f"."month" = ${anchorMonth} AND ${membership} ${forecastStatusSql(query)} ${forecastSearchSql(query)}`
        : Prisma.sql`FROM "finish_goods" AS "fg" WHERE ${membership} ${forecastSearchSql(query)}`;
    const scopedCount = report ? (await db.$queryRaw<Array<{ count: number }>>`SELECT COUNT(*)::int AS count ${sourceSql}`)[0]?.count ?? 0 : undefined;
    if (report && scopedCount !== undefined) {
        if (report.selectedSlugs && scopedCount !== report.selectedSlugs.length) throw new ConflictError("Pilihan data berubah. Refresh dan pilih ulang.");
        if (scopedCount > report.maxRows) throw new BadRequestError("Data terlalu besar. Persempit filter; maksimal 50.000 baris.");
    }
    // The list orders groups by Main Bottle sales M−1; the Top 6 rank keeps the sales of every member.
    const salesJoin = groupSalesJoin(shiftMonth(anchorYear, anchorMonth, -1), true);

    let fgIds: string[];
    let total: number;

    // Loaded once, and only after the size guards: a refused export reads no settings and no Outlet Sales file.
    // The Others tab gets no addition and no rank, so it loads no rank query.
    let safetyContext: ReturnType<typeof loadForecastSafetyContext> | undefined;
    const loadSafetyContext = () => safetyContext ??= loadForecastSafetyContext(db, { year: anchorYear, month: anchorMonth }, { withRanks: !isOthers });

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
        // The scope window can be longer than one month: one issuance read per batch covers every scope.
        // The Others tab gets no addition, so one month (M−1) is enough there.
        const shown = await loadShownNeedProduce(db, sourceSql, { year: anchorYear, month: anchorMonth }, sortContext, isOthers ? 1 : maxSalesWindow(sortContext), query.temporary_view);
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

    const safetyScopes = await loadSafetyContext();
    // Reports and exports show the months the screen shows (`sales_history_view`), else the months of
    // Forecast Settings; the screen gets the display window.
    const salesHistoryMonths = report || maxMonthlyRows !== undefined
        ? query.sales_history_view ?? safetyScopes.salesHistoryMonths
        : DISPLAY_SALES_HISTORY_MONTHS;
    // The scope window can be longer than the months shown: load enough months, show `salesHistoryMonths`.
    // The Others tab gets no addition, so it loads only the months it shows.
    const loadedHistoryMonths = isOthers ? salesHistoryMonths : Math.max(salesHistoryMonths, maxSalesWindow(safetyScopes));
    const orderedIds = fgIds;
    // The Others tab computes no group sales (api.md), so its rows get no rank (its context loads none).
    const rankOf = (fg: { forecast_param: { forecast_group: { id: string } | null } | null }): number | null => {
        const groupId = fg.forecast_param?.forecast_group?.id;
        return groupId ? safetyScopes.ranks.get(groupId) ?? null : null;
    };
    const items: ResponseForecastDTO[] = [];
    for (let offset = 0; offset < orderedIds.length; offset += 1000) {
        const fgIds = orderedIds.slice(offset, offset + 1000);
    // `is_others` is read here only: the effective classification of an FG gates its addition (BR13, N4).
    const fgs = await db.finishGood.findMany({
        where: { id: { in: fgIds } },
        select: { ...FG_SELECT, is_others: true },
    });
    const fgById = new Map(fgs.map((f) => [f.id, f]));
    const orderedFgs = fgIds
        .map((id) => fgById.get(id))
        .filter((f): f is NonNullable<typeof f> => f !== undefined);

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
            fetchSalesHistory(db, fgIds, anchorYear, anchorMonth, loadedHistoryMonths),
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
        const loadedHistory = salesHistoryMap.get(fg.id) ?? makeZeroSalesHistory(loadedHistoryMonths);
        const salesHistory = loadedHistory.slice(loadedHistory.length - salesHistoryMonths);
        const fgForecasts = forecastsByFg.get(fg.id) ?? [];
        const scope = resolveSafetyScope(fg.forecast_param?.forecast_group?.id, safetyScopes);
        const m1Row = fgForecasts.find((row) => row.month === anchorMonth && row.year === anchorYear);
        return buildForecastResponse(
            fg,
            monthsWindow,
            fgForecasts,
            ssByFgPeriod.get(fg.id) ?? new Map(),
            salesHistory,
            stockByFg.get(fg.id) ?? 0,
            query.temporary_view ? NO_SAFETY_ADDITION : resolveScopedSafetyAddition({
                gate: { isOthers: effectiveIsOthers(fg, m1Row), hasPercentageMonth: hasPercentageMonthWithin(monthsWindow, fgForecasts, scope.applicationMonths) },
                scope,
                fgCode: fg.code,
                sales: loadedHistory.map((entry) => entry.actual_sales),
                outletSafetyStock: safetyScopes.outletSafetyStock,
            }),
            query.is_others ?? false,
            rankOf(fg),
            query.temporary_view === true && hasTemporarySafetyBoost(fg.forecast_param?.forecast_group?.id, fg.forecast_param?.forecast_role, safetyScopes.ranks),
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
        // `is_others` is read here only: the effective classification gates the addition (BR13, N4).
        select: { ...FG_SELECT, is_others: true },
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

    const safetyScopes = await loadForecastSafetyContext(db, { year, month });
    // 13 months cover the longest sales window (12).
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

    const salesHistory = salesHistoryMap.get(fg_id) ?? makeZeroSalesHistory(salesHistoryMonths);
    const scope = resolveSafetyScope(fg.forecast_param?.forecast_group?.id, safetyScopes);
    return buildForecastResponse(
        fg,
        monthsWindow,
        forecasts,
        ssByPeriod,
        salesHistory,
        openingStockByFg.get(fg_id) ?? 0,
        resolveScopedSafetyAddition({
            gate: { isOthers: effectiveIsOthers(fg, anchorForecast), hasPercentageMonth: hasPercentageMonthWithin(monthsWindow, forecasts, scope.applicationMonths) },
            scope,
            fgCode: fg.code,
            sales: salesHistory.map((entry) => entry.actual_sales),
            outletSafetyStock: safetyScopes.outletSafetyStock,
        }),
    );
};
