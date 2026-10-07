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
    type SafetyStockRow,
} from "./forecast.mapper.utils.js";
import { assertForecastPeriodRange, shiftMonth } from "./forecast.period.utils.js";
import { loadOpeningFgStock } from "./forecast.stock.shared.js";
import {
    FG_SELECT,
    FORECAST_ELIGIBLE_FG_STATUSES,
    makeZeroSalesHistory,
    type ForecastPeriod,
    type SalesHistory,
    type SelectedFG,
} from "./forecast.types.shared.js";
import type { ForecastArchiveScopeDTO } from "@erp/shared/forecast/history/history.schema";
import {
    parseHistoryContext,
    findHistoryHeader,
    findScopeHeaders,
    readForecastDetailFromHistory,
    readForecastListFromHistory,
} from "../history/history.read.shared.js";

const DEFAULT_FORECAST_HORIZON = 4;
const DEFAULT_SALES_HISTORY_MONTHS = 3;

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

const forecastSearchSql = (query: QueryForecastDTO): Prisma.Sql =>
    query.search
        ? Prisma.sql`AND (
            "fg"."name" ILIKE ${`%${query.search}%`}
            OR "fg"."code" ILIKE ${`${query.search}%`}
        )`
        : Prisma.empty;

const forecastStatusSql = (query: QueryForecastDTO): Prisma.Sql =>
    query.status
        ? Prisma.sql`AND "f"."status" = CAST(${query.status} AS "ForecastStatus")`
        : Prisma.empty;

const fetchSalesHistoryMonths = async (db: ForecastReadDb): Promise<number> => {
    const setting = await db.forecastSetting.findUnique({ where: { id: 1 } });
    return setting?.sales_history_months ?? DEFAULT_SALES_HISTORY_MONTHS;
};

const buildFGSearchWhere = (
    query: QueryForecastDTO,
): Prisma.FinishGoodWhereInput => ({
    deleted_at: null,
    is_others: query.is_others ?? false,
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

export const getForecastLive = async (
    db: ForecastReadDb,
    query: QueryForecastDTO,
    maxMonthlyRows?: number,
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
    const fgWhere = buildFGSearchWhere(query);
    const isOthers = query.is_others ?? false;
    // Whole-period state follows finalization scope, never pagination/search.
    const periodState = maxMonthlyRows === undefined ? await db.$queryRaw<Array<{ total: number; pending: number }>>`
        SELECT COUNT(*)::integer AS total,
               COUNT(*) FILTER (WHERE f.status IN ('DRAFT', 'ADJUSTED'))::integer AS pending
        FROM "forecasts" AS f
        INNER JOIN "finish_goods" AS fg ON fg.id = f.fg_id
        WHERE f.month = ${anchorMonth} AND f.year = ${anchorYear}
          AND (${isOthers} = FALSE OR (fg.is_others = TRUE AND fg.deleted_at IS NULL AND fg.status IN ('ACTIVE', 'FAVOURITE')))
    ` : [];
    const period_finalized = (periodState[0]?.total ?? 0) > 0 && periodState[0]?.pending === 0;

    const salesJoin = groupSalesJoin(shiftMonth(anchorYear, anchorMonth, -1));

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
              AND "fg"."deleted_at" IS NULL
              AND "fg"."is_others" = ${isOthers}
              AND "fg"."status" IN ('ACTIVE', 'FAVOURITE')
              ${forecastStatusSql(query)}
              ${forecastSearchSql(query)}
            ORDER BY ${groupedOrder(Prisma.sql`"f"."need_produce"`, query.sortOrder)}
            LIMIT ${take} OFFSET ${skip}
        `;
        fgIds = forecastPage.map((p) => p.fg_id);
    } else if (query.status) {
        const forecastWhere: Prisma.ForecastWhereInput = {
            year: anchorYear,
            month: anchorMonth,
            status: query.status,
            fg: fgWhere,
        };
        total = await db.forecast.count({ where: forecastWhere });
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
              AND "fg"."deleted_at" IS NULL
              AND "fg"."is_others" = ${isOthers}
              AND "fg"."status" IN ('ACTIVE', 'FAVOURITE')
              ${forecastStatusSql(query)}
              ${forecastSearchSql(query)}
            ORDER BY ${groupedOrder(Prisma.sql`"fg"."code"`, query.sortOrder)}
            LIMIT ${take} OFFSET ${skip}
        `;
        fgIds = forecastPage.map((p) => p.fg_id);
    } else {
        total = await db.finishGood.count({ where: fgWhere });
        assertExportSize(total, horizon, maxMonthlyRows);
        if (total === 0) return { items: [], total: 0, page, take, query, period_finalized };
        const fgPage = await db.$queryRaw<ForecastPageIdRow[]>`
            SELECT "fg"."id" AS "fg_id"
            FROM "finish_goods" AS "fg"
            LEFT JOIN "finish_good_forecast_params" AS "fp" ON "fp"."fg_id" = "fg"."id"
            LEFT JOIN "forecast_groups" AS "fg_group" ON "fg_group"."id" = "fp"."forecast_group_id"
            ${productMetadataJoin}
            ${salesJoin}
            WHERE "fg"."deleted_at" IS NULL
              AND "fg"."is_others" = ${isOthers}
              AND "fg"."status" IN ('ACTIVE', 'FAVOURITE')
              ${forecastSearchSql(query)}
            ORDER BY ${groupedOrder(Prisma.sql`"fg"."code"`, query.sortOrder)}
            LIMIT ${take} OFFSET ${skip}
        `;
        fgIds = fgPage.map((p) => p.fg_id);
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

    return { items, total, page, take, query, period_finalized };
};

export const getForecastDetailLive = async (
    db: ForecastReadDb,
    fgSlug: string,
    month: number,
    year: number,
    horizon = DEFAULT_FORECAST_HORIZON,
): Promise<ResponseForecastDTO> => {
    assertForecastPeriodRange(year, month, horizon);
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

    return buildForecastResponse(
        fg,
        monthsWindow,
        forecasts,
        ssByPeriod,
        salesHistoryMap.get(fg_id) ?? makeZeroSalesHistory(salesHistoryMonths),
        openingStockByFg.get(fg_id) ?? 0,
    );
};

// Live-only aliases retained until the T5 read selector routes archived
// anchors through history. Capture must call the *Live entry points directly.
const resolveForecastAnchor = (query: QueryForecastDTO): { month: number; year: number } => {
    const now = new Date();
    return {
        month: query.start_month !== undefined ? Number(query.start_month) : now.getUTCMonth() + 1,
        year: query.start_year !== undefined ? Number(query.start_year) : now.getUTCFullYear(),
    };
};

/**
 * History-aware list selector. A finalized anchor is served from its captured
 * snapshot; otherwise the live calculation runs unchanged.
 */
export const getForecast = async (
    db: ForecastReadDb,
    query: QueryForecastDTO,
    maxMonthlyRows?: number,
): Promise<ResponseForecastListDTO> => {
    const anchor = resolveForecastAnchor(query);
    const scope: ForecastArchiveScopeDTO = (query.is_others ?? false) ? "FG_OTHERS" : "FG_GENERAL";
    const header = await findHistoryHeader(db, scope, anchor.year, anchor.month);
    if (!header) {
        const live = await getForecastLive(db, query, maxMonthlyRows);
        return {
            ...live,
            history: { state: "LIVE", scope, month: anchor.month, year: anchor.year },
        };
    }
    const archived = await readForecastListFromHistory(db, header, {
        scope,
        year: anchor.year,
        month: anchor.month,
        search: query.search,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
        page: query.page,
        take: query.take,
    });
    return {
        items: archived.items,
        total: archived.total,
        page: archived.page,
        take: archived.take,
        query,
        period_finalized: true,
        history: archived.context,
    };
};

/**
 * History-aware detail selector. Captured slug resolves before live master
 * existence/status checks; legacy anchors report incomplete history.
 */
export const getForecastDetail = async (
    db: ForecastReadDb,
    fgSlug: string,
    month: number,
    year: number,
    horizon = DEFAULT_FORECAST_HORIZON,
): Promise<ResponseForecastDTO> => {
    const headers = await findScopeHeaders(db, ["FG_GENERAL", "FG_OTHERS"], year, month);
    if (headers.length > 0) {
        const archived = await readForecastDetailFromHistory(db, headers, fgSlug);
        if (archived) return archived;
        const generalHeader = headers.find((header) => header.scope === "FG_GENERAL");
        if (generalHeader) {
            if (parseHistoryContext(generalHeader).state === "LEGACY_INCOMPLETE") {
                throw new ConflictError("Snapshot lengkap untuk periode ini tidak tersedia", "FORECAST_HISTORY_INCOMPLETE");
            }
            throw new NotFoundError("FG tidak ditemukan pada arsip periode ini");
        }
    }
    const live = await getForecastDetailLive(db, fgSlug, month, year, horizon);
    return { ...live, history: { state: "LIVE", scope: "FG_GENERAL", month, year } };
};
